# Tamil Digital Khata

Offline-first, Tamil-first digital credit ledger for Kirana and general-store owners.

## MVP slice

- Next.js App Router dashboard with Tamil/English labels.
- Dexie local persistence for customers, append-only ledger events and durable outbox mutations.
- Credit, payment, customer creation and customer archive mutations save locally first.
- Development-only demo-token authentication with a per-installation device UUID.
- FastAPI + SQLAlchemy persistence with Alembic migrations and store-scoped queries.
- Idempotent ledger/customer push and server-sequence pull sync with retry backoff.
- Installable PWA shell and offline status indicators.
- Optional Supabase schema/RLS is provided in `supabase/schema.sql` for a hosted deployment.

Inventory is intentionally isolated from this MVP and is not exposed as a route or sync API.
The full implementation checklist, including external research and pilot blockers, is in `docs/IMPLEMENTATION_CHECKLIST.md`.

## Local setup

### Backend

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload
```

The default development database is `backend/khata-dev.db`. Set `DATABASE_URL` to a PostgreSQL SQLAlchemy URL for PostgreSQL. Run migrations with `alembic upgrade head` before starting a deployed instance.

Demo authentication is available only when `APP_ENV=development` and `DEMO_AUTH_ENABLED=true`. The demo token is configured through `DEMO_AUTH_TOKEN`; no production authentication is implemented yet.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` once online so the service worker can cache the app shell. Set `NEXT_PUBLIC_API_BASE_URL` only when the API is not reachable through the Next.js rewrite.

## Verification

```bash
cd frontend && npm run typecheck && npm test -- --run && npm run build
cd backend && .venv/bin/pytest -q
cd backend && .venv/bin/alembic downgrade base && .venv/bin/alembic upgrade head
```

The frontend checks pass. The backend suite covers API authentication, persistence, store isolation, idempotency, archive behavior and server cursors. Deployment guidance is in `docs/DEPLOYMENT.md`; the bilingual privacy notice is in `docs/PRIVACY.md`.

## Known boundaries

- Demo authentication is deliberately development-only and must be replaced by production OTP/session authentication before deployment.
- Browser storage is device-local and not encrypted.
- Customer profile conflict resolution is limited to idempotent create and explicit archive mutations.
