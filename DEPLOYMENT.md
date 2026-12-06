# Trading Page (`trading`) — Deployment & Integration Guide

## 1. Repository & Cloudflare Worker Settings
- **Project Name:** `trading`
- **GitHub Repository:** `https://github.com/afa94607-ux/trading.git`
- **Branch:** `main`
- **Cloudflare Worker Name:** `trading`
- **Root Directory:** `/`
- **Build Command:** `npm run build`
- **Deploy Command:** `npx wrangler deploy`
- **Static Assets Directory:** `./dist` (SPA fallback enabled via `wrangler.jsonc`)

## 2. Shared Authoritative Backend & Database Architecture
The Trading Page (`trading`) and the standalone Admin Panel (`admintading`) are deployed as **two separate websites**, but both connect to the **same authoritative PostgreSQL database** and synchronize published configuration through the backend API:

- **Shared Database:** One PostgreSQL instance (`SQL_HOST`, `SQL_PORT`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_SSL`). Never create a second independent customer database.
- **Included Backend Source Code:** This project includes the complete Express.js + WebSocket trading API (`server.ts`, `server/`, `src/db/`, `migrations/0001_initial_schema.sql`).
- **Admin Configuration Synchronization:**
  - The Trading Page backend exposes `GET /api/platform/config`, which reads published announcements, active operational risk controls, and published platform settings from the shared database (or from the Admin Panel's `GET /api/platform-sync/config` when `ADMIN_API_ORIGIN` and `PLATFORM_SYNC_SECRET` are set).
  - Customer routes (`/api/account/*`, `/api/practice/*`) strictly enforce customer authentication and scope every query to the authenticated user's own records.

## 3. Deploying the Node.js + PostgreSQL Backend
Because Express.js, WebSockets (`/ws/markets`), and PostgreSQL connection pooling run in Node.js, host the backend (`npm run start`) on a Node.js runtime (such as Google Cloud Run, Railway, Render, Fly.io, or a VPS) connected to your PostgreSQL database:

1. Provision PostgreSQL (e.g., Google Cloud SQL, Neon, Supabase, or self-managed PostgreSQL).
2. Configure backend environment variables from `.env.example` (never commit `.env`):
   - `NODE_ENV=production`
   - `APP_URL=https://<your-trading-domain>`
   - `ALLOWED_ORIGINS=https://<your-trading-domain>`
   - `SQL_HOST`, `SQL_PORT`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_SSL=true`
   - `ADMIN_API_ORIGIN=https://<your-admin-api-domain>` (optional; direct shared DB fallback works automatically)
   - `PLATFORM_SYNC_SECRET=<shared-random-secret-matching-admin-panel>`
3. Initialize the database schema once using a database role with DDL privileges:
   ```bash
   npm install
   npm run db:push
   ```
4. Build and start the backend:
   ```bash
   npm run build
   npm run start
   ```

## 4. Configuring Cloudflare Workers (`trading`)
1. Push the extracted contents of `trading.zip` to the `main` branch of `https://github.com/afa94607-ux/trading.git`.
2. In Cloudflare Workers, connect the repository `afa94607-ux/trading` (`main` branch) with build command `npm run build`, deploy command `npx wrangler deploy`, and root `/`.
3. In Cloudflare Worker **Settings → Variables and Secrets**, set:
   - `API_ORIGIN` = `https://<your-deployed-trading-node-backend-origin>` (no trailing slash)
   - `APP_MODE` = `paper_trading`
4. The Worker (`cloudflare/worker.ts`) serves `./dist` with SPA fallback and proxies `/api/*` and `/ws/*` to `API_ORIGIN`.

## 5. Local Development & Validation (VS Code)
```bash
npm install
cp .env.example .env
npm run typecheck
npm run test
npm run build
npm run dev
```

## 6. External Providers (Disabled Until Configured)
- **SMTP Email (`SMTP_*`)**: Required for live verification and password-reset emails in production.
- **SMS (`SMS_PROVIDER_KEY`)**: Required before enabling phone SMS verification.
- **Real-Money Custody / Payments / Lending**: Intentionally disabled; the platform operates strictly in transparent paper-trading mode until authorized providers and compliance approvals are integrated.
