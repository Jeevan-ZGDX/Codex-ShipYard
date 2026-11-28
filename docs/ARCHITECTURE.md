# Architecture — Tamil Digital Khata

## 1. System overview

```text
Android Browser / Installed PWA
        |
        +-- Next.js UI (Tamil / English)
        |
        +-- Application services / repositories
        |       |
        |       +-- Dexie / IndexedDB
        |               +-- customers
        |               +-- ledgerTransactions
        |               +-- outbox
        |               +-- syncMetadata
        |
        +-- Sync coordinator
                |
                | HTTPS when online
                v
           FastAPI backend
                +-- Auth / store scope
                +-- Customer API
                +-- Ledger API
                +-- Sync push / pull
                |
                v
           PostgreSQL
```

Local IndexedDB is the immediate write/read path for the current device. PostgreSQL is the central synchronised record store. The UI must not wait for a cloud response to show a local transaction.

## 2. Suggested data model

### User
- `id UUID PRIMARY KEY`
- `display_name`
- `phone` (unique when production auth is enabled)
- timestamps

### Store
- `id UUID PRIMARY KEY`
- `owner_user_id UUID REFERENCES users(id)`
- `name`
- `preferred_language` (`ta` or `en`)
- timestamps

### Store membership (add when staff access is enabled)
- `id UUID PRIMARY KEY`
- `store_id`
- `user_id`
- `role`

### Customer
- `id UUID PRIMARY KEY` (client-generated for offline creation)
- `store_id UUID`
- `name`
- `phone NULLABLE`
- `archived_at NULLABLE`
- `created_at`, `updated_at`

### Ledger transaction
- `id UUID PRIMARY KEY` (client-generated idempotency key)
- `store_id UUID`
- `customer_id UUID`
- `type` (`CREDIT` or `PAYMENT` in MVP)
- `amount_minor BIGINT CHECK (amount_minor > 0)`
- `note NULLABLE`
- `occurred_at TIMESTAMPTZ` (client event time; informational)
- `received_at TIMESTAMPTZ` (server time)
- `device_id UUID`
- `server_seq BIGINT` (monotonically increasing server sequence for pull sync)

Add foreign keys and indexes on store/customer and server sequence. Enforce store ownership in every backend query. The server must not trust a client-supplied store ID without checking the authenticated principal's access.

### Local Dexie tables
- `customers`: cached customer records and local metadata.
- `ledgerTransactions`: immutable event records and sync state.
- `outbox`: durable mutations awaiting server acknowledgement.
- `syncMetadata`: device ID, last pull cursor, last successful sync time.

Use IndexedDB transactions to atomically create a local event and its outbox record.

## 3. API contracts

### `POST /api/v1/sync/push`
Submit a batch of outbox events. Every event contains a UUID, event type, store/customer references, integer paise amount where relevant, device ID and client timestamp. Authenticate the caller and validate store ownership. Persist each event idempotently. Return a per-event result such as `accepted`, `duplicate` or `rejected`. A duplicate ID with the same payload is acknowledged as already processed; an ID reused with a different payload must be rejected and logged.

### `GET /api/v1/sync/pull?after_seq=<cursor>`
Return server events after the supplied server sequence, ordered by `server_seq`, plus the next cursor. Use a server-generated sequence rather than relying on client clocks.

### Other MVP endpoints
- `GET/POST /api/v1/customers`
- `GET /api/v1/customers/{customer_id}`
- `GET/POST /api/v1/ledger`
- `GET /api/v1/ledger/customers/{customer_id}`
- `GET /api/v1/dashboard/summary`
- Development-only auth endpoints, isolated from production auth.

## 4. Sync state machine

`PENDING -> SYNCING -> SYNCED`

On retryable failures: `SYNCING -> PENDING` with retry metadata. On validation or payload conflicts: `SYNCING -> NEEDS_REVIEW` (retain the event and explain the reason). Do not delete a local event merely because a request timed out; the server may have committed it. Retry with the same UUID so idempotency resolves uncertainty.

## 5. Conflict policy

Ledger events are append-only. Two devices adding independent events should both be retained. Do not use last-write-wins for financial records. Customer profile edits can use a simpler explicit conflict policy in the MVP; document it. Corrections should be represented as reversal/adjustment events in a later increment.

## 6. PWA constraints

Cache the application shell and static assets. Do not assume background sync is available in every browser. Trigger sync on app launch, `online` events and manual retry. The user must open the app online at least once so the service worker and app shell can be installed/cached before an offline demonstration.

## 7. Security

- HTTPS outside local development.
- Server-side authentication and store-level authorisation.
- Validate all payloads with Pydantic.
- Never expose database credentials to the browser.
- Rate-limit production authentication.
- Treat browser storage as device-local, not inherently encrypted.
- Development OTP must never be active in production.

## 8. Recommended modules

Frontend: `app/`, `components/`, `features/customers/`, `features/ledger/`, `lib/db/`, `lib/sync/`, `lib/api/`, `lib/i18n/`.

Backend: `api/`, `core/`, `models/`, `schemas/`, `repositories/`, `services/`, `database/`, `tests/`.
