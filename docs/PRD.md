# Product Requirements Document — Tamil Digital Khata

**Version:** 1.0  
**Status:** Hackathon MVP  
**Initial pilot:** Sriperumbudur, Tamil Nadu  
**Platforms:** Installable Android-focused PWA; responsive browser UI  
**Languages:** Tamil and English

## 1. Product summary
Tamil Digital Khata replaces paper-based customer credit notebooks with a simple digital ledger. Shopkeepers can create customers, record credit purchases and repayments, see outstanding balances and continue working without continuous internet access. Local records synchronise with a central PostgreSQL database when connectivity returns.

## 2. Problem
Independent retailers often record customer credit in paper notebooks. Manual calculations can be slow and error-prone; notebooks can be lost or damaged; and cloud-dependent applications may be unreliable during connectivity interruptions. Some shopkeepers also need a familiar Tamil interface.

## 3. Target users
- **Primary:** Independent Kirana/general-store owner using an Android smartphone, maintaining regular customer credit accounts.
- **Secondary:** Authorised store employee who records transactions.
- **Customer:** Person whose credit and repayment history is maintained by the shop.

## 4. Product goals
- Make credit and repayment entry quick and understandable.
- Keep core ledger operations usable offline.
- Preserve all valid transaction events.
- Synchronise safely after reconnection.
- Support Tamil and English.
- Keep the MVP simple enough to pilot with 5–10 stores.

## 5. Functional requirements

### FR-01 — Owner access and store setup
Provide a development demo login for the hackathon and a store setup flow with store name, owner name and preferred language. Demo authentication must be clearly separated from production OTP authentication.

### FR-02 — Customer management
Create, list, search, view and archive customers. A customer belongs to one store. Historical ledger records remain available after archiving.

### FR-03 — Digital ledger
Record `CREDIT` and `PAYMENT` events with a unique UUID, customer, store, amount in integer paise, optional note, device ID and event timestamp. Events are append-only. Corrections use explicit reversal/adjustment events in a later increment, not silent edits.

Balance formula: outstanding balance = sum(CREDIT amounts) − sum(PAYMENT amounts), calculated from ledger events.

### FR-04 — Dashboard
Show total outstanding, today's collections, customer count, recent transactions and sync status. Values must be based on locally available data so the dashboard remains useful offline.

### FR-05 — Offline operation
Cache the application shell. Store customer records and ledger events in IndexedDB using Dexie.js. Local writes must not wait for network calls. Pending writes must survive reloads and application restarts. Show an explicit offline and pending-sync state.

### FR-06 — Synchronisation
Provide push and pull APIs. Push batches of pending events, validate authorisation and payloads, process idempotently and return per-event acknowledgements. Pull changes using a server-issued sequence/cursor. Retry safely with backoff. Do not mark records synced until acknowledged.

### FR-07 — Language
Provide a working Tamil/English switcher for navigation, labels, actions and status messages. Language preference must persist locally.

### FR-08 — PWA
Provide an installable PWA and cache the app shell. Do not assume the browser will always support background sync; also sync on app launch, reconnection and manual retry.

## 6. Non-functional requirements
- Mobile-first; optimise for common Android browsers.
- Touch targets at least 44px.
- Validate amounts and ownership on the backend.
- Store money as integer paise.
- Use HTTPS in deployed environments.
- Keep secrets in environment variables.
- Provide database migrations and automated tests.
- Clearly communicate whether a transaction is local-only, pending, syncing, synced or needs attention.

## 7. MVP acceptance criteria
1. Owner can open the app and access a demo store.
2. Owner can create and search customers.
3. Owner can add credit and repayment events.
4. Outstanding balance equals the sum of credit minus repayments.
5. A transaction created offline appears immediately in the ledger.
6. Pending events persist after reload while offline.
7. Reconnection causes the outbox to retry.
8. Repeated sync requests do not create duplicate server events.
9. An event becomes synced only after server acknowledgement.
10. Tamil and English labels are usable on the core screens.
11. The app shell can be installed and reopened on a supported Android browser.

## 8. Explicitly out of scope
Inventory, product catalogue, POS, GST billing, supplier management, WhatsApp automation, AI/voice entry, UPI/payment gateway integration, lending, credit scoring and advanced analytics.

## 9. Pilot
Run a controlled pilot with 5–10 independent stores near Sriperumbudur. Compare app balances against the store's existing records, observe transaction-entry time, test poor-connectivity scenarios and collect weekly owner feedback. Do not claim market-wide performance from a small pilot.
