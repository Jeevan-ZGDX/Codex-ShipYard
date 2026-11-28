<<<<<<< HEAD
# Tamil Digital Khata

Offline-first, Tamil-first digital credit ledger for Kirana and general-store owners.

## Current MVP slice

- Next.js App Router frontend in `frontend/` with responsive Tamil/English dashboard.
- Dexie IndexedDB tables for customers, append-only ledger events and durable outbox records.
- Credit and payment entry writes locally first, stores money as integer paise and shows pending sync state.
- PWA manifest and service-worker shell caching.
- FastAPI development API in `backend/` with store-scoped idempotent sync push/pull service.
- Native mobile client in `mobile/` using Expo React Native with the same Tamil-first dashboard and local-first ledger flow.

## Run locally

1. Copy `.env.example` to `.env.local` for the frontend and set `NEXT_PUBLIC_API_BASE_URL` if the API is not on port 8000.
2. Install frontend dependencies with `cd frontend && npm install && npm run dev`.
3. In another terminal, create a Python environment, install `backend/requirements.txt`, and run `uvicorn app.main:app --reload --app-dir backend`.
4. Open `http://localhost:3000` once online so the service worker can cache the app shell.

The API currently uses an in-memory development store. PostgreSQL/SQLAlchemy/Alembic wiring is intentionally the next backend slice; no production authentication or persistent server storage is claimed yet.

## Checks

- Frontend: `npm run typecheck`, `npm test`, `npm run build`
- Backend: `pytest` from `backend/`

## Run the mobile app

1. Install dependencies with `cd mobile && npm install`.
2. Set `EXPO_PUBLIC_API_BASE_URL` to a host reachable from the phone or emulator. For Android emulator development, use `http://10.0.2.2:8000/api/v1` instead of `localhost`.
3. Start Expo with `npm start`, then open it in Expo Go or run `npm run android` / `npm run ios`.

The mobile app mirrors the web demo data and stores changes in AsyncStorage. It is currently a development/demo client; production authentication and persistent backend storage are not yet included.
=======
# Codex-ShipYard
>>>>>>> 404a6d3e3c631da1832f7a7dcd8e3cc088c35c25
