# Tamil Digital Khata — Codex Project Instructions

## Product objective
Build an offline-first, Tamil-first digital credit ledger for independent Kirana and general-store owners. Read `docs/PRD.md` and `docs/ARCHITECTURE.md` before implementing features.

## Approved UI reference
https://canva.link/0qkni06pvceofkn

Use the reference for visual direction: warm off-white `#F7F4ED`, forest green `#123F32`, muted emerald `#3F7D68`, charcoal `#252A28`, muted gray `#69716D`. Prioritise legible Tamil, English fallback, clear monetary hierarchy, simple controls and touch targets of at least 44px.

## Technology choices
- Frontend: Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui.
- Offline storage: IndexedDB through Dexie.js.
- PWA: installable app shell with service-worker asset caching.
- Backend: Python FastAPI, Pydantic, SQLAlchemy 2.
- Database: PostgreSQL, migrations through Alembic.
- Tests: Vitest for frontend logic; Pytest for backend and integration tests.

## Non-negotiable engineering rules
1. Save customer and ledger mutations locally before making network requests.
2. Use UUIDs generated on the client for offline-created records.
3. Store money as integer paise (`amount_minor`), never binary floating-point rupees.
4. Model credit and repayment as append-only ledger events. Do not overwrite transaction history or maintain a separately editable balance.
5. Derive balances from ledger events: credits increase outstanding; repayments decrease it.
6. Use an outbox for pending local mutations. Pending events must survive reloads and restarts.
7. Backend sync processing must be idempotent with a unique constraint on event/transaction ID.
8. Mark an event `SYNCED` only after the backend has committed it and acknowledged it.
9. Preserve pending events after timeouts, network loss, server errors or partial batch failures.
10. Enforce store-level data isolation on the server. Never trust a client-supplied `store_id` without checking authorisation.
11. Separate development demo authentication from production authentication. Never ship a fixed OTP or demo secret in production.
12. Keep business logic in service/repository modules, not UI components.
13. Add tests for ledger arithmetic, offline persistence, idempotency and sync retry behaviour.
14. Do not claim a feature works until it has been tested.

## MVP scope only
Implement owner login/demo authentication, store setup, customer create/list/search/detail, credit entry, repayment entry, customer ledger, dashboard totals, Tamil/English labels, offline persistence, sync outbox, push/pull sync, status indicators and PWA installation.

Do not implement inventory, product catalogue, GST billing, supplier management, WhatsApp reminders, AI/voice entry, payment gateway, lending, credit scoring or advanced analytics in the hackathon MVP.

## Codex workflow
- Inspect the repository before editing.
- Read the relevant docs and existing code before each task.
- Work in small vertical slices; do not attempt the whole product in one change.
- State the files to be changed and the acceptance criteria before implementation.
- Run relevant lint, type checks and tests after each slice.
- Report commands run, test results, known limitations and next steps.
- Avoid adding dependencies unless they directly support a requirement.
- Never commit secrets, `.env` files or personal customer data.
