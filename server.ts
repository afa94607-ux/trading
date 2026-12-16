import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

import authRoutes from './server/routes/auth.ts';
import marketRoutes from './server/routes/markets.ts';
import tradingRoutes from './server/routes/trading.ts';
import accountRoutes from './server/routes/account.ts';
import serviceRoutes from './server/routes/services.ts';
import adminRoutes from './server/routes/admin.ts';
import { refreshAllMarkets } from './server/services/marketData.ts';
import { ensurePlatformReferenceData } from './server/services/platformBootstrap.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  const allowedOrigins = new Set<string>(
    [
      process.env.APP_URL || '',
      process.env.TRADING_PAGE_ORIGIN || '',
      process.env.ADMIN_PANEL_ORIGIN || '',
      ...(process.env.ALLOWED_ORIGINS || '').split(','),
    ]
      .map((s) => s.trim().replace(/\/+$/, ''))
      .filter(Boolean)
  );

  // Security headers (iframe-compatible; avoids X-Frame-Options blocking preview)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');

    // Restricted CORS — never wildcard on authenticated APIs
    const origin = req.headers.origin;
    const isAllowed =
      Boolean(origin) &&
      (allowedOrigins.has(origin!) ||
        (!isProduction && origin!.startsWith('http://localhost:')) ||
        origin!.endsWith('.run.app'));
    if (isAllowed && origin) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Requested-With');
    }
    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    next();
  });

  app.use(express.json({ limit: '10mb' }));

  // Health endpoint (verifies database availability cleanly)
  app.get('/api/health', async (_req, res) => {
    let dbConnected = false;
    try {
      const { createPool } = await import('./src/db/index.ts');
      await createPool().query('SELECT 1');
      dbConnected = true;
    } catch {
      dbConnected = false;
    }
    res.json({
      ok: true,
      mode: 'paper_trading',
      databaseConnected: dbConnected,
      timestamp: new Date().toISOString(),
    });
  });

  app.get('/api/ready', async (_req, res) => {
    try {
      const { createPool } = await import('./src/db/index.ts');
      await createPool().query('SELECT 1');
      return res.json({ ready: true, databaseConnected: true, timestamp: new Date().toISOString() });
    } catch {
      return res.status(503).json({ ready: false, databaseConnected: false, timestamp: new Date().toISOString() });
    }
  });

  // Read-only platform configuration sync (reads published Admin Panel configuration from shared DB)
  app.get('/api/platform/config', async (_req, res) => {
    try {
      const { createPool } = await import('./src/db/index.ts');
      const pool = createPool();
      const [announcementsRes, riskRes, settingsRes, productsRes] = await Promise.all([
        pool.query(
          `SELECT id, title, content, category, priority, published_at FROM announcements WHERE status = 'published' ORDER BY published_at DESC LIMIT 20`
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT id, control_code, scope, target_symbol, control_type, rule_value, reason FROM risk_controls WHERE status = 'active' AND approval_status = 'approved' ORDER BY created_at DESC LIMIT 50`
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT category, setting_key, value_json, effective_date FROM platform_settings WHERE is_secret = false AND category <> 'email_sms' ORDER BY category, setting_key`
        ).catch(() => ({ rows: [] })),
        pool.query(
          `SELECT symbol, display_name, category, homepage_visible, trading_enabled, min_order_amount, max_order_amount, fee_rate, display_order FROM products ORDER BY display_order ASC`
        ).catch(() => ({ rows: [] })),
      ]);

      return res.json({
        source: 'shared_database',
        syncedAt: new Date().toISOString(),
        publishedAnnouncements: announcementsRes.rows,
        activeRiskControls: riskRes.rows,
        products: productsRes.rows,
        settings: settingsRes.rows.map((r: { category: string; setting_key: string; value_json: string; effective_date: string | null }) => ({
          category: r.category,
          key: r.setting_key,
          value: JSON.parse(r.value_json),
          effectiveDate: r.effective_date,
        })),
      });
    } catch {
      return res.json({
        source: 'default_paper_mode',
        syncedAt: new Date().toISOString(),
        publishedAnnouncements: [],
        activeRiskControls: [],
        products: [],
        settings: [],
      });
    }
  });

  // Permanent public QR image serving (stored in PostgreSQL payment_qr_images)
  app.get('/api/public/qr-images/:id', async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).end();
    }
    try {
      const { createPool } = await import('./src/db/index.ts');
      const result = await createPool().query(
        'SELECT mime_type, data_base64 FROM payment_qr_images WHERE id = $1 LIMIT 1',
        [id]
      );
      if (result.rows.length === 0) {
        return res.status(404).end();
      }
      const row = result.rows[0];
      const buf = Buffer.from(row.data_base64, 'base64');
      res.setHeader('Content-Type', row.mime_type);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      return res.send(buf);
    } catch {
      return res.status(500).end();
    }
  });

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/markets', marketRoutes);
  app.use('/api/practice', tradingRoutes);
  app.use('/api/account', accountRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api', serviceRoutes);

  // Unknown API routes return clean JSON 404
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler so unhandled route errors never crash the Node process (prevents 502)
  app.use((err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled server error:', err instanceof Error ? err.message : err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
    }
  });

  // Block HTTP access to private export archives, separate admin-panel source, and internal files
  app.use((req, res, next) => {
    const normalizedPath = req.path.toLowerCase();
    if (
      normalizedPath === '/exports' ||
      normalizedPath.startsWith('/exports/') ||
      normalizedPath === '/admin-panel' ||
      normalizedPath.startsWith('/admin-panel/') ||
      normalizedPath.startsWith('/.aistudio') ||
      normalizedPath.endsWith('.zip')
    ) {
      return res.status(404).end();
    }
    next();
  });

  // Frontend mounting: Vite middleware in dev, dist/ static in production
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const server = http.createServer(app);

  // WebSocket server for real-time market snapshots (/ws/markets)
  const wss = new WebSocketServer({ server, path: '/ws/markets' });

  wss.on('connection', async (ws: WebSocket) => {
    try {
      const markets = await refreshAllMarkets(false);
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'markets_snapshot', markets, timestamp: new Date().toISOString() }));
      }
    } catch {
      // Ignore transient initial push error
    }
  });

  // Periodic live market broadcast only when WebSocket clients are actively connected
  setInterval(async () => {
    if (wss.clients.size === 0) return;
    try {
      const markets = await refreshAllMarkets(true);
      const payload = JSON.stringify({
        type: 'markets_snapshot',
        markets,
        timestamp: new Date().toISOString(),
      });
      for (const client of wss.clients) {
        if (client.readyState === WebSocket.OPEN) {
          client.send(payload);
        }
      }
    } catch {
      // Non-fatal broadcast tick error
    }
  }, 8000);

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Aurex Exchange shared backend API running at http://localhost:${PORT}`);
    ensurePlatformReferenceData().catch(() => {});
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
