# Codex Build Plan

Use one task at a time. Ask Codex to inspect, plan, implement, test and report before moving to the next task.

## Task 0 — Inspect and plan (no code changes)

```text
Read AGENTS.md, docs/PRD.md and docs/ARCHITECTURE.md. Inspect the repository and installed toolchain. Do not modify files yet. Return: proposed repository structure, implementation sequence, required environment variables, database setup, API contracts, risks, and exact commands for local development. Keep the MVP scope unchanged.
```

## Task 1 — Foundation

```text
Implement the monorepo foundation for Tamil Digital Khata. Set up Next.js App Router + TypeScript + Tailwind in frontend/ and FastAPI + SQLAlchemy + Alembic in backend/. Configure environment variables, PostgreSQL connectivity, migrations, health checks, lint/type checks and basic tests. Add the visual tokens from AGENTS.md and a responsive app shell. Use development-only demo authentication, clearly isolated from production. Do not implement out-of-scope features. Run tests and document setup.
```

## Task 2 — Customer and ledger vertical slice

```text
Implement customer creation/list/search/detail and ledger credit/payment entry. Store amounts as integer paise. Generate UUIDs for events. Keep ledger events append-only and derive balances from events. Add server-side store ownership checks. Add tests for credit, repayment, zero/negative amounts, customer isolation and balance calculations. Do not start offline sync until these tests pass.
```

## Task 3 — Local-first functionality

```text
Add Dexie.js IndexedDB repositories for customers, ledger transactions, outbox and sync metadata. A credit/payment action must atomically save the event and outbox item locally, update the visible ledger immediately and survive refresh/restart. Add online/offline status and honest local-save/pending-sync labels. Configure PWA shell caching. Test with network disabled and after application restart.
```

## Task 4 — Sync push/pull

```text
Implement POST /api/v1/sync/push and GET /api/v1/sync/pull using the contracts in docs/ARCHITECTURE.md. Enforce event UUID uniqueness and idempotency. Return per-event acknowledgements. Use a server-issued monotonically increasing sequence for pull. Preserve outbox events after timeout and retry using the same UUID. Mark local events synced only after acknowledgement. Add retry/backoff and integration tests for duplicate submissions, timeout-after-commit, partial batch failure, reconnect and concurrent events.
```

## Task 5 — MVP polish and demo

```text
Complete the dashboard, Tamil/English switcher, onboarding/store setup, customer ledger and sync status screens. Seed fictional demo data only. Verify mobile responsiveness, PWA installation, offline reload, ledger accuracy and sync acknowledgement. Run the full test suite and provide test evidence, setup instructions, known limitations and a 3-minute demo script. Do not claim untested functionality.
```

## Hackathon demo script
1. Open the app online once and install/cache the PWA.
2. Log in to the demo store and open Ravi's ledger.
3. Turn on airplane mode.
4. Add ₹300 credit and show the immediate local balance update.
5. Reload while offline and prove the event remains.
6. Restore internet and show the event moving from Pending to Synced only after backend acknowledgement.
7. Show the matching transaction in the central database or a small admin/debug view.
