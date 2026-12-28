# Smart Finance

A personal budgeting and spending-analysis web app for people who hold money in several currencies —
Uzbek sum, US dollar, euro and Russian rouble — with manual exchange rates, monthly budgets, goals,
subscriptions, a payment calendar, CSV bank-statement import, exports and AI-assisted analytics via
OpenRouter. The interface is in Russian.

> **Scope.** Smart Finance never moves money and never executes investments. AI features provide
> informational analytics only and do not guarantee financial outcomes.

## Features

- **Dashboard** — bento grid with total balance across wallets, month income/expense/net, savings rate,
  wallet cards, 6-month cash flow, spending by category, budgets, upcoming payments, goals, anomalies.
- **Transactions** — income/expense CRUD, search, filters, sorting, pagination, bulk delete/categorise.
- **Categories** — custom names, icons and colours for income and expense.
- **Multiple wallets** — card, cash, bank account, savings; each in UZS, USD, EUR or RUB; archive/restore.
- **Manual exchange rates with dates** — "how many UZS is one unit", valid from a chosen day. Each transaction is
  converted with the rates valid on its date, so editing a rate never changes past months; balances use today's rates.
- **Transfers between own wallets** — one action moves money (also between currencies, with the amount that actually
  arrived); both balances change, and the transfer is neither income nor expense in analytics and budgets.
- **Monthly budgets** — overall and per category, with a month-end projection (recurring payments counted once,
  everyday spending extrapolated) and "copy from last month".
- **Financial goals** — target, deadline, contributions/withdrawals, required monthly amount.
- **Recurring operations & subscriptions** — daily/weekly/monthly/yearly with interval; auto-posting
  (idempotent) or manual "mark as paid"; monthly/yearly subscription cost.
- **Payment calendar** — month grid of planned, posted and overdue payments.
- **Interactive charts** (Recharts) — cash flow, category donut, cumulative daily spend vs budget, month comparison.
- **CSV import** — UTF-8/Windows-1251, `;` `,` tab delimiters, `1 234,56` / `1,234.56` / `(12.50)` amounts,
  single amount or debit/credit columns, preview with per-row errors, duplicate-safe re-import,
  categories learned from your own history.
- **Exports** — transactions CSV (Excel-friendly BOM, formula-injection safe), monthly summary CSV,
  printable monthly report (save as PDF).
- **AI (OpenRouter)** — automatic categorisation, spending-structure analysis, explanation of unusual budget
  changes, monthly reports, plain-language metric explanations, budget-planning help. Reports are stored.
- **Statistical anomaly detection** (no AI) — category spikes, new spending categories, unusually large
  transactions, income drops, budget overrun risk.
- **Demo mode** — one click creates an isolated sandbox with six months of clearly labelled demo data.
- **UX** — light/dark/system theme, ⌘K command menu, toasts, skeletons, empty and error states,
  responsive 320–2560 px, keyboard accessible, `prefers-reduced-motion` respected.

## Tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 16 (App Router), React 19, TypeScript (strict), Tailwind CSS v4, shadcn/ui patterns on Radix UI, TanStack Query, React Hook Form + Zod, Recharts, cmdk, sonner, next-themes, Lucide |
| Visual effects | ShaderGradient (`@shadergradient/react` + three.js / R3F), Liquid Glass JS (vendored), Liquid Logo shader (ported) — all lazy-loaded with fallbacks |
| Backend | FastAPI, SQLAlchemy 2, Alembic, Pydantic v2, PostgreSQL 16, Argon2id, PyJWT, httpx |
| AI | OpenRouter chat-completions API (model configurable, default `openrouter/auto`) |
| Tests | pytest (unit + integration on real PostgreSQL), Vitest + Testing Library, Playwright |
| Tooling | ESLint, Ruff, mypy, Docker, Docker Compose, GitHub Actions |

## Architecture

```
 Browser ──► Next.js (web, :3000)
              ├─ pages: client components, TanStack Query
              ├─ src/proxy.ts           optimistic auth redirect (no cookie → /login)
              └─ /api/[...path] route  BFF proxy ──► FastAPI (api, :8000) ──► PostgreSQL
                                                     └─► OpenRouter (AI, optional)
```

- **Same-origin BFF.** The browser only talks to the Next.js origin; `/api/*` is forwarded to FastAPI at
  request time (`BACKEND_URL`), so the session cookie is first-party and one image works everywhere.
- **Sessions.** JWT in an `httpOnly`, `SameSite=Lax` cookie (`Secure` in production). A per-user
  `token_version` revokes every session on password change.
- **CSRF.** Every state-changing request must send `X-Requested-With: smart-finance`, which cross-site forms
  cannot add and cross-origin scripts cannot send without a CORS pre-flight (never allowed).
- **Authorisation.** Every query is scoped by `user_id`; single objects are loaded via `get_owned()`, and a
  foreign object returns 404.
- **Rate limiting.** Sliding window per IP for auth and demo creation, per user for AI and general API use,
  plus limits that do not depend on the client IP: login attempts per account and a global cap on demo sandboxes.
  Limiter memory is bounded (LRU).
- **Content-Security-Policy.** Same-origin only; images limited to `self`/`data:`/`blob:`. AI Markdown never renders
  images and shows links as plain text, so a prompt-injected image cannot exfiltrate data.
- **Money.** `NUMERIC(18,2)`/`Decimal` on the server; amounts are always positive with an `income`/`expense`
  kind; a transaction's currency is its wallet's currency. Rates are stored against UZS as pivot.
- **AI data minimisation.** Report prompts contain aggregates only (totals per category/month, budgets,
  goals). Transaction descriptions are sent only for categorisation, and every model answer is
  re-validated (ownership, income/expense kind, confidence threshold) before it is applied. Without an
  API key the AI endpoints return `503 ai_not_configured` and the UI says so — nothing is simulated.

### Database schema

`users` · `wallets` · `categories` · `transactions` (partial unique index on `(user_id, import_hash)` for
idempotent imports; `transfer_id` links the two legs of a transfer) · `exchange_rates` (today's rate) ·
`rate_history` (rates by `valid_from`) · `budgets` (one overall budget per month enforced by a partial
unique index) · `goals` · `recurring_rules` · `ai_reports`. All user-owned tables cascade on user deletion.
See `backend/app/models/__init__.py` and `backend/alembic/versions/`.

## Folder structure

```
smart-finance/
├── backend/
│   ├── app/
│   │   ├── main.py                 app factory, CSRF + security-header middleware
│   │   ├── core/                   settings, security (Argon2id/JWT), rate limiter
│   │   ├── api/deps.py, api/routes/  auth, wallets, categories, transactions, planning,
│   │   │                             recurring (+calendar), analytics, data_io, ai
│   │   ├── services/               analytics, anomalies, currency, recurring, csv_import,
│   │   │                             demo, defaults, ai/{openrouter,service}
│   │   ├── models/, schemas/       ORM models, Pydantic schemas
│   │   └── seed.py                 demo account CLI
│   ├── alembic/                    migrations
│   └── tests/                      test_unit.py, test_api.py
├── frontend/
│   ├── src/app/(auth)/             login, register
│   ├── src/app/(app)/              dashboard, transactions, wallets, budgets, goals, calendar,
│   │                                 subscriptions, analytics, assistant, reports, import,
│   │                                 categories, settings
│   ├── src/app/api/[...path]/      BFF proxy to FastAPI
│   ├── src/components/             ui/, layout/, shared/, charts/, forms/, dashboard/, ai/,
│   │                                 effects/, brand/
│   ├── src/hooks/use-api.ts        all data hooks
│   ├── src/lib/                    api client, types, formatting, zod schemas
│   ├── src/vendor/liquid-glass/    vendored MIT code (generated, see scripts/)
│   ├── e2e/                        Playwright specs
│   └── scripts/                    vendoring scripts for third-party effects
├── docker-compose.yml
├── .github/workflows/ci.yml
├── .claude/                        agent roles + permissions for Claude Code
└── CLAUDE.md                       developer rulebook (architecture, design system, effects rules)
```

## Getting started

Prerequisites: Python 3.12+ (3.13 recommended), Node.js 20.9+ (22 recommended), PostgreSQL 16.

```bash
# 1. Database
createdb smart_finance

# 2. Backend
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements-dev.txt
cp .env.example .env               # set JWT_SECRET; optionally OPENROUTER_API_KEY
alembic upgrade head
python -m app.seed                 # optional: demo@smartfinance.app / DemoFinance2026
uvicorn app.main:app --reload --port 8000   # Swagger UI: http://localhost:8000/api/docs

# 3. Frontend (new terminal)
cd frontend
npm ci
cp .env.example .env.local         # BACKEND_URL=http://localhost:8000
npm run dev                        # http://localhost:3000
```

On the login screen, **"Открыть демо с примерами данных"** creates a private sandbox account with demo data
(rate-limited per IP). Purge old sandboxes with `python -m app.seed --purge-sandboxes 24`.

## Environment variables

**Backend** (`backend/.env`)

| Variable | Default | Purpose |
| --- | --- | --- |
| `DATABASE_URL` | `postgresql+psycopg://postgres:postgres@localhost:5432/smart_finance` | SQLAlchemy URL |
| `ENVIRONMENT` | `development` | `production` refuses the default `JWT_SECRET` |
| `JWT_SECRET` | dev-only value | ≥ 32 chars, signs session tokens |
| `SESSION_TTL_MINUTES` | `10080` | session lifetime (7 days) |
| `COOKIE_SECURE` | `false` | set `true` behind HTTPS |
| `TRUST_PROXY` | `true` | trust `X-Forwarded-For` (API reachable only via the web proxy/LB) |
| `RATE_LIMIT_AUTH_PER_MINUTE` / `_AI_PER_MINUTE` / `_DEFAULT_PER_MINUTE` / `_DEMO_PER_HOUR` | 10 / 15 / 300 / 10 | rate limits |
| `RATE_LIMIT_LOGIN_PER_ACCOUNT_PER_MINUTE` / `RATE_LIMIT_DEMO_GLOBAL_PER_HOUR` | 5 / 300 | IP-independent limits |
| `OPENROUTER_API_KEY` | empty | enables AI features |
| `OPENROUTER_MODEL` | `openrouter/auto` | any OpenRouter model id |
| `APP_PUBLIC_URL` | `http://localhost:3000` | sent to OpenRouter as `HTTP-Referer` |

**Frontend** (`frontend/.env.local`): `BACKEND_URL` — FastAPI base URL, read at request time (server-side only).

**Compose** (`.env` at repo root): `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `JWT_SECRET`,
`COOKIE_SECURE`, `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `APP_PUBLIC_URL`.

## API

Interactive docs: `GET /api/docs` (OpenAPI at `/api/openapi.json`). All routes are under `/api`; all but
`auth/register`, `auth/login`, `auth/demo` and `health` require a session. State-changing requests require
the `X-Requested-With: smart-finance` header (or an `Authorization: Bearer` token for API clients).

| Area | Endpoints |
| --- | --- |
| Auth | `POST auth/register`, `POST auth/login`, `POST auth/demo`, `POST auth/logout`, `GET/PATCH/DELETE auth/me`, `POST auth/password` |
| Wallets | `GET/POST wallets`, `PATCH/DELETE wallets/{id}` (`?force=true` deletes with transactions) |
| Categories | `GET/POST categories`, `PATCH/DELETE categories/{id}` |
| Transactions | `GET transactions` (filters: `date_from`, `date_to`, `wallet_id`, `category_id`, `kind`, `q`, `uncategorized`, `sort`, `page`, `page_size`), `POST`, `GET/PATCH/DELETE transactions/{id}`, `POST transactions/bulk-delete`, `POST transactions/bulk-category` |
| Rates | `GET rates`, `PUT rates` |
| Budgets | `GET budgets?month=YYYY-MM`, `PUT budgets` (upsert), `DELETE budgets/{id}`, `POST budgets/copy` |
| Goals | `GET/POST goals`, `PATCH/DELETE goals/{id}`, `POST goals/{id}/contribute` |
| Recurring | `GET/POST recurring`, `PATCH/DELETE recurring/{id}`, `POST recurring/process`, `POST recurring/{id}/post`, `GET calendar?month=` |
| Analytics | `GET analytics/summary`, `by-category`, `monthly`, `daily`, `compare`, `anomalies` |
| Import/export | `POST imports/csv/preview`, `POST imports/csv/commit` (multipart), `GET reports/transactions.csv`, `GET reports/monthly.csv` |
| AI | `GET ai/status`, `POST ai/categorize`, `ai/spending-analysis`, `ai/anomalies`, `ai/monthly-report`, `ai/explain`, `ai/budget-plan`, `GET ai/reports`, `DELETE ai/reports/{id}` |
| System | `GET health` |

Errors are JSON `{"detail": "...", "code"?: "..."}`; validation errors are `422` with a compact `errors` list.

## Tests

```bash
# Backend: unit + integration against a real PostgreSQL database (migrated with Alembic)
cd backend
createdb smart_finance_test        # or set TEST_DATABASE_URL
pytest
ruff check . && ruff format --check . && mypy app

# Frontend: lint, types, unit/component tests
cd frontend
npm run lint && npm run typecheck && npm test

# End-to-end (backend on :8000 and frontend on :3000 must be running)
npx playwright install chromium
npm run build && npm start &
npm run test:e2e
```

Backend: 61 tests (unit + integration), including regression tests for the issues found in the independent
security review (CSRF with non-Bearer `Authorization`, per-account login throttling, CSV export cells, LIKE escaping,
recurring date bounds, AI data minimisation). Frontend: 44 Vitest tests (formatting, validation, safe redirects,
API client, components, snapshot sanitiser).

E2E covers registration, wallet and transaction creation, client-side validation, CSV import idempotency,
every screen of the demo account without console errors, the command menu, the "AI not configured" state,
marking a payment as paid, and horizontal-overflow checks at 320, 375, 768, 1024, 1440, 1920 and 2560 px.
AI tests mock OpenRouter at the HTTP-transport level; no real model is called in tests.

## Deployment

```bash
cp .env.example .env          # set POSTGRES_PASSWORD, JWT_SECRET (and OPENROUTER_API_KEY for AI)
docker compose up --build -d  # web on http://localhost:3000; the API is not published
docker compose exec api python -m app.seed   # optional demo account
```

- The API container runs `alembic upgrade head` on start, then uvicorn with 2 workers, as a non-root user.
- The web image is a Next.js `standalone` build; `BACKEND_URL` is read at runtime.
- Put the web container behind a reverse proxy/load balancer with HTTPS that **overwrites or appends**
  `X-Forwarded-For` with the real client address, and set `COOKIE_SECURE=true`. Next.js only sets that header when
  the client did not, so without such a proxy per-IP limits can be spoofed (per-account and global limits still apply).
- CI (`.github/workflows/ci.yml`): Ruff, mypy and pytest on PostgreSQL; ESLint, tsc, Vitest and the production
  build; Playwright E2E against the built app; Docker image builds.

### Vercel (Services, beta)

`vercel.json` deploys both apps as one Vercel project: `frontend` (Next.js) is public, `backend` (FastAPI, `app/main.py`)
is private and reachable only through the `BACKEND_URL` service binding used by the `/api` proxy.
Connect a Neon Postgres database to the project (it provides `DATABASE_URL` / `DATABASE_URL_UNPOOLED`) and set
`JWT_SECRET`, `ENVIRONMENT=production`, `COOKIE_SECURE=true`, `AUTO_MIGRATE=true` (and optionally `OPENROUTER_API_KEY`).
With `AUTO_MIGRATE=true` the first cold start of each deployment runs `alembic upgrade head` under a PostgreSQL
advisory lock. Migration 0003 stops on a database that has data until a checked backup is confirmed with
`MIGRATION_CONFIRMED=0003` ([docs/MIGRATION_0003.md](docs/MIGRATION_0003.md)). Note: on serverless instances the in-process rate limiter is per instance.

## Visual effects and third-party code

Effects are optional enhancements, lazy-loaded, paused off-screen and in hidden tabs, and replaced by static
fallbacks on weak devices, without WebGL, with `prefers-reduced-motion`, or when the user picks "Статичные"
in Settings → Оформление.

| Source | License | How it is used |
| --- | --- | --- |
| [ruucm/shadergradient](https://github.com/ruucm/shadergradient) | MIT | npm `@shadergradient/react`; auth-screen background and a subtle dashboard accent in brand colours. `three` is pinned to **0.186.0**: 0.187 removed the `cube_uv_reflection_fragment` shader chunk the library uses. |
| [dashersw/liquid-glass-js](https://github.com/dashersw/liquid-glass-js) | MIT, © 2025 Armagan Amcalar | Not published to npm (the npm package `liquid-glass-js` is a different project). Vendored in `frontend/src/vendor/liquid-glass/` via `scripts/vendor-liquid-glass.py` with marked patches; React wrapper adds teardown and snapshot sanitising. Used only over static content (auth screen) because the library refracts a single page snapshot. |
| [collidingScopes/liquid-logo](https://github.com/collidingScopes/liquid-logo) | MIT, © 2025 Alan Ang | Standalone app; its fragment shader is ported (`scripts/vendor-liquid-logo.py`) to animate the star of the Smart Finance mark (auth screen, slow-loading screen, sidebar logo on hover). |
| [ruvnet/ruflo](https://github.com/ruvnet/ruflo) | MIT | Development tool only, not a dependency. See `CLAUDE.md` §6.4. |
| html2canvas 1.4.1 | MIT | Required by Liquid Glass JS for its page snapshot. |

UI patterns (bento grid, border beam, command menu) are our own implementations in the spirit of shadcn/ui and
Magic UI; no third-party component source was copied.

## Known limitations

- **Exchange rates are manual**: they are not loaded from the internet. The rate from before migration 0003 is
  used for all earlier dates, so old totals stay what they were, and is marked as approximate; see `docs/MIGRATION_0003.md`.
- **Rate limiter is in-process**: with several API instances, move it to Redis.
- **Logout is stateless**: it clears the cookie; the JWT itself stays valid until expiry unless the password is
  changed (which revokes all sessions).
- **Resuming a paused recurring operation skips** the occurrences that fell inside the pause (by design).
- **Recurring operations post on app load** (`POST recurring/process`); for posting without visits, call it from a
  scheduler.
- **AI output quality depends on the chosen OpenRouter model**; the app validates structure (categorisation) but
  cannot verify every sentence of a text report.
- **Liquid glass** refracts a snapshot taken when it mounts (re-taken on resize/theme change), so it is used only
  where the content underneath is static.
- **Bank CSV formats vary**: the importer auto-detects common layouts; unusual files may need manual column mapping.
- The interface is Russian-only.

## License

No license file is included for the application code yet — choose one before publishing. Third-party code keeps
its original MIT notices (`frontend/src/vendor/liquid-glass/LICENSE`, `frontend/src/components/brand/LIQUID-LOGO-LICENSE.txt`).
