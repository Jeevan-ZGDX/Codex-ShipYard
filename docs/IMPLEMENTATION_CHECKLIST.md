# MVP delivery checklist

## Prerequisite research

- [x] Public review scan started for OkCredit and Khatabook.
- [ ] 20 individually verified 1–3 star reviews. `docs/REVIEW_EVIDENCE.md` records the accessible evidence; public pages exposed fewer than 20 clearly rated 1–3-star bodies without authenticated/manual pagination. Do not invent the remainder.
- [ ] Interview 10–20 shopkeepers. Protocol ready in `docs/RESEARCH_PROTOCOL.md`; requires user-led interviews.
- [ ] Recruit 2–3 pilot shops near Sriperumbudur. Outreach and tracker ready in `docs/PILOT_RECRUITMENT.md`; requires user-led recruitment.

Observed competitor risks from public reviews: data disappearing after updates/device changes, cross-device sync failures, slow/crashing entry screens, subscription/access friction, and support loops. These informed local-first writes, durable outbox records, PIN protection, CSV export and explicit sync status.

Public sources reviewed: [OkCredit Google Play reviews](https://play.google.com/store/apps/details?id=in.okcredit.merchant), [OkCredit App Store reviews](https://apps.apple.com/in/app/okcredit-udhar-bahi-khata/id1488748286?platform=watch&see-all=reviews), [Khatabook Google Play reviews](https://play.google.com/store/apps/details?id=com.vaibhavkalpe.android.khatabook), and [Khatabook review analysis](https://appstanding.in/app/com.vaibhavkalpe.android.khatabook/).

## Product checklist

- [x] React/Next.js PWA project and Git repository.
- [x] Shop, customer and append-only transaction models.
- [x] Dexie IndexedDB local database with customers, transactions, outbox, sync metadata and products.
- [x] Transaction sync status.
- [x] Shop setup with name, owner, language and optional PIN.
- [x] Customer list sorted by derived balance.
- [x] Add customer with normalized country-code phone.
- [x] Customer detail and transaction history.
- [x] Credit and payment entries with amount, note and date.
- [x] Balance derived from transactions.
- [x] Tamil/English string file.
- [x] PIN lock using PBKDF2 hash in local storage.
- [x] WhatsApp reminder link with Tamil/English templates.
- [x] Online/offline events and retry queue with backoff.
- [x] Web manifest and service worker shell cache.
- [x] Bundle and cache a dedicated Tamil webfont (`frontend/public/fonts/NotoSansTamil-Regular.ttf`).
- [x] Persistent storage request.
- [x] Supabase schema and RLS artifact in `supabase/schema.sql`.
- [x] CSV export, settings, reset confirmation and privacy notice.
- [x] Bilingual privacy notice in `docs/PRIVACY.md`.
- [x] Backend tests and Alembic upgrade/rollback verified in the local Python environment.
- [ ] Full airplane-mode test on a physical Android device.
- [ ] Reconnect test against deployed backend/Supabase.
- [ ] Render deployment. `render.yaml` and `scripts/smoke-sync.sh` are ready; applying the Blueprint requires Render/Git credentials.
- [ ] Pilot feedback collection.

Financial ledger sync remains idempotent and append-only. Last-write-wins is not used for financial events; it is appropriate only for customer/shop metadata.
