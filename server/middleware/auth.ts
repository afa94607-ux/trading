import type { Request, Response, NextFunction } from 'express';
import { and, eq, gt, isNull } from 'drizzle-orm';
import { adminAuth } from '../../src/lib/firebase-admin.ts';
import { db } from '../../src/db/index.ts';
import { sessions, users } from '../../src/db/schema.ts';
import { sha256Hex } from '../security/crypto.ts';
import { getOrCreateFirebaseUser } from '../database/users.ts';

export interface AuthenticatedUser {
  id: number;
  uid: string;
  accountNumber: string;
  email: string;
  phone: string | null;
  emailVerified: boolean;
  twoFactorEnabled: boolean;
  country: string;
  language: string;
  theme: string;
  role: string;
  sessionId?: number;
  authMethod: 'firebase' | 'session';
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

async function resolveBearerUser(token: string): Promise<AuthenticatedUser | null> {
  // 1. Check server-issued session token (prefixed with 'ax_')
  if (token.startsWith('ax_')) {
    const tokenHash = sha256Hex(token);
    const now = new Date();
    const rows = await db
      .select({
        sessionId: sessions.id,
        user: users,
      })
      .from(sessions)
      .innerJoin(users, eq(sessions.userId, users.id))
      .where(
        and(
          eq(sessions.tokenHash, tokenHash),
          isNull(sessions.revokedAt),
          gt(sessions.expiresAt, now)
        )
      )
      .limit(1);

    if (rows.length === 0) return null;
    const u = rows[0].user;
    return {
      id: u.id,
      uid: u.uid,
      accountNumber: u.accountNumber,
      email: u.email,
      phone: u.phone,
      emailVerified: u.emailVerified,
      twoFactorEnabled: u.twoFactorEnabled,
      country: u.country,
      language: u.language,
      theme: u.theme,
      role: u.role,
      sessionId: rows[0].sessionId,
      authMethod: 'session',
    };
  }

  // 2. Otherwise verify Firebase Auth ID Token
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = decoded.email || `${decoded.uid}@firebase.local`;
    const userRow = await getOrCreateFirebaseUser(decoded.uid, email, decoded.name);
    return {
      id: userRow.id,
      uid: userRow.uid,
      accountNumber: userRow.accountNumber,
      email: userRow.email,
      phone: userRow.phone,
      emailVerified: userRow.emailVerified,
      twoFactorEnabled: userRow.twoFactorEnabled,
      country: userRow.country,
      language: userRow.language,
      theme: userRow.theme,
      role: userRow.role,
      authMethod: 'firebase',
    };
  } catch {
    return null;
  }
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }
  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  try {
    const user = await resolveBearerUser(token);
    if (!user) {
      return res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Auth verification failed:', error);
    return res.status(401).json({ error: 'Authentication verification failed.' });
  }
}

export async function optionalAuth(req: AuthRequest, _res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice('Bearer '.length).trim();
    if (token) {
      try {
        const user = await resolveBearerUser(token);
        if (user) req.authUser = user;
      } catch {
        // Ignore invalid optional token
      }
    }
  }
  next();
}
