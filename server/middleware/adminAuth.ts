import type { NextFunction, Request, Response } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { db } from '../../src/db/index.ts';
import { administrators, adminRoles, adminSessions, auditLogs } from '../../src/db/schema.ts';
import { sha256Hex } from '../security/crypto.ts';

export interface AuthenticatedAdmin {
  id: number;
  username: string;
  email: string | null;
  roleCode: string;
  roleName: string;
  isOwner: boolean;
  permissions: string[];
  twoFactorEnabled: boolean;
  sessionId: number;
}

export interface AdminRequest extends Request {
  adminUser?: AuthenticatedAdmin;
}

export async function requireAdminAuth(req: AdminRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token.startsWith('adm_')) {
    return res.status(401).json({ error: 'Invalid administrator session token.' });
  }

  try {
    const tokenHash = sha256Hex(token);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: adminSessions.id,
        admin: administrators,
        role: adminRoles,
      })
      .from(adminSessions)
      .innerJoin(administrators, eq(adminSessions.adminId, administrators.id))
      .leftJoin(adminRoles, eq(administrators.roleCode, adminRoles.roleCode))
      .where(
        and(
          eq(adminSessions.tokenHash, tokenHash),
          isNull(adminSessions.revokedAt),
          gt(adminSessions.expiresAt, now)
        )
      )
      .limit(1);

    if (rows.length === 0) {
      return res.status(401).json({ error: 'Administrator session expired or revoked.' });
    }

    const row = rows[0];
    if (row.admin.status !== 'active') {
      return res.status(403).json({ error: 'Administrator account is disabled.' });
    }

    let permissions: string[] = [];
    try {
      permissions = row.role ? JSON.parse(row.role.permissionsJson) : [];
    } catch {
      permissions = [];
    }

    req.adminUser = {
      id: row.admin.id,
      username: row.admin.username,
      email: row.admin.email,
      roleCode: row.admin.roleCode,
      roleName: row.role?.name || row.admin.roleCode,
      isOwner: Boolean(row.admin.isOwner),
      permissions,
      twoFactorEnabled: row.admin.twoFactorEnabled,
      sessionId: row.sessionId,
    };
    next();
  } catch (err) {
    console.error('Admin auth verification error:', err);
    return res.status(500).json({ error: 'Failed to verify administrator session.' });
  }
}

export function requirePermission(permission: string) {
  return (req: AdminRequest, res: Response, next: NextFunction) => {
    const admin = req.adminUser;
    if (!admin) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }
    if (admin.permissions.includes('*') || admin.permissions.includes(permission)) {
      return next();
    }
    return res.status(403).json({
      error: `Permission denied. Required permission: ${permission}`,
    });
  };
}

export function requireAnyPermission(permissions: string[]) {
  return (req: AdminRequest, res: Response, next: NextFunction) => {
    const admin = req.adminUser;
    if (!admin) {
      return res.status(401).json({ error: 'Administrator authentication required.' });
    }
    if (
      admin.permissions.includes('*') ||
      permissions.some((p) => admin.permissions.includes(p))
    ) {
      return next();
    }
    return res.status(403).json({
      error: `Permission denied. Required one of: ${permissions.join(', ')}`,
    });
  };
}

export async function recordAdminAudit(params: {
  adminId: number;
  action: string;
  resourceType: string;
  resourceId?: string;
  previousValue?: unknown;
  newValue?: unknown;
  reason?: string;
  approvalStatus?: string;
}) {
  await db.insert(auditLogs).values({
    adminId: params.adminId,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId || '',
    previousValueJson: JSON.stringify(params.previousValue ?? {}),
    newValueJson: JSON.stringify(params.newValue ?? {}),
    reason: params.reason || '',
    approvalStatus: params.approvalStatus || 'approved',
    detailsJson: JSON.stringify({
      adminId: params.adminId,
      reason: params.reason || '',
    }),
  });
}
