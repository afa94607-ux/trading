# Aurex Exchange — Multi-Asset Paper Trading Platform

Aurex Exchange is a full-stack, mobile-first and desktop-responsive paper-trading platform built with React, TypeScript, Tailwind CSS, Express.js, WebSockets, TradingView Lightweight Charts, Firebase Auth, and Cloud SQL (PostgreSQL + Drizzle ORM).

> **Paper-Trading Notice:** Aurex Exchange operates strictly in transparent paper-trading mode with virtual simulation credits (`100,000.00 USDT` per independent user account). Real-money deposits, withdrawals, and real loan issuance are disabled until authorized custody, payment, and lending providers are integrated.

## Local Development (Windows / macOS / Linux / VS Code)

1. Copy `.env.example` to `.env` and populate your PostgreSQL runtime variables (`SQL_HOST`, `SQL_DB_NAME`, `SQL_USER`, `SQL_PASSWORD`, `SQL_ADMIN_USER`, `SQL_ADMIN_PASSWORD`).
2. Install dependencies:
   ```bash
   npm install
   ```
3. Push schema migrations to PostgreSQL:
   ```bash
   npm run db:push
   ```
4. Start the full-stack dev server (Express + WebSockets + Vite on `http://localhost:3000`):
   ```bash
   npm run dev
   ```
5. Run typecheck, unit tests, and production build:
   ```bash
   npm run typecheck
   npm run test
   npm run build
   ```

## GitHub & Cloudflare Workers Deployment

- **GitHub Repository:** `https://github.com/afa94607-ux/trading.git` (branch: `main`)
- **Cloudflare Worker Name:** `trading`
- **Build Command:** `npm run build`
- **Deploy Command:** `npx wrangler deploy`
- **Root Directory:** `/`

Configure `API_ORIGIN` in Cloudflare Worker environment variables (or `wrangler.jsonc`) to point to your deployed Node.js/PostgreSQL Trading API origin, and set `ADMIN_API_ORIGIN` + `PLATFORM_SYNC_SECRET` on the backend to synchronize published configuration with the standalone Admin Panel (`admintading`).

```bash
npm run build
npx wrangler deploy
```

## Key API Endpoints

- **Auth:** `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/verify-email`, `POST /api/auth/forgot-password`, `POST /api/auth/reset-password`, `POST /api/auth/2fa/setup`
- **Markets:** `GET /api/markets`, `GET /api/markets/:symbol`, `GET /api/markets/:symbol/orderbook`, `GET /api/markets/:symbol/candles`, `WS /ws/markets`
- **Paper Trading:** `POST /api/practice/orders`, `GET /api/practice/orders`, `GET /api/practice/positions`, `POST /api/practice/positions/:id/close`, `GET /api/practice/history`
- **Account & Services:** `GET /api/account/profile`, `GET /api/account/balance`, `GET /api/account/transactions`, `GET /api/account/security`, `POST /api/finance/loan-calculator`, `POST /api/finance/conversion-preview`, `POST /api/finance/conversion-execute`, `GET/POST /api/support/tickets`
