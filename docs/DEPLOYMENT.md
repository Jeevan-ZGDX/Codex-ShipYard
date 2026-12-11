# Deployment runbook

## Supabase

1. Create a Supabase project.
2. Run `supabase/schema.sql` in the SQL editor.
3. Confirm RLS is enabled on `shops`, `customers` and `transactions`.
4. Set the backend `DATABASE_URL` to the Supabase Postgres connection string.
5. Set `APP_ENV=production`, `DEMO_AUTH_ENABLED=false`, and provide production authentication settings.
6. Run `cd backend && alembic upgrade head`.

## Render

The repository includes `render.yaml`, which creates a demo/staging Next.js web service, a FastAPI web service and a managed Postgres database. It intentionally does not create a production authentication system: `APP_ENV=staging` and a dashboard-supplied `DEMO_AUTH_TOKEN` are used only for pilot validation. Before production, replace demo authentication with the planned authenticated/session-backed provider and set `APP_ENV=production` and `DEMO_AUTH_ENABLED=false`.

1. Push this repository to a Git provider.
2. In Render, choose **New > Blueprint**, select the repository and apply `render.yaml`.
3. Provide the prompted `DEMO_AUTH_TOKEN`, `FRONTEND_ORIGIN` and `NEXT_PUBLIC_API_BASE_URL` values after Render assigns service URLs. Use a long random token for the staging demo.
4. Confirm the API deploy runs `alembic upgrade head` before starting and that `/health` returns `status: ok`.
5. Run `scripts/smoke-sync.sh https://<api-service>.onrender.com <demo-token>` from a trusted machine.
6. Open the frontend URL, create a customer and ledger entry, then confirm the sync status changes from pending to synced.

Render’s Blueprint references and service commands are documented in the [Render Blueprint reference](https://render.com/docs/blueprint-spec), [Next.js deployment guide](https://render.com/docs/deploy-nextjs-app), and [deployment lifecycle documentation](https://render.com/docs/deploys).

## Google authentication setup

1. In Google Cloud Console, create an OAuth 2.0 **Web application** client.
2. Add `http://localhost:3000` to **Authorized JavaScript origins** for local development.
3. Add the deployed frontend origin to the same list when deployed.
4. Set the same client ID in backend `GOOGLE_CLIENT_ID` and frontend `NEXT_PUBLIC_GOOGLE_CLIENT_ID`.
5. Install backend dependencies with `pip install -r requirements.txt` so `google-auth` is available.
6. The frontend Google Identity Services button sends the Google ID token to `/api/v1/auth/google`; the backend verifies its audience and email verification status before issuing a short-lived app session.

The development demo token is not accepted when `APP_ENV=production`. Production startup also fails if `GOOGLE_CLIENT_ID` is missing or `JWT_SECRET_KEY` still has its development default.

## Vercel or Netlify

1. Deploy `frontend/` as the Next.js application.
2. Set `NEXT_PUBLIC_API_BASE_URL` to the HTTPS API URL.
3. Set `BACKEND_INTERNAL_URL` only when using the Next.js rewrite to proxy the API.
4. Serve the backend separately with HTTPS and configure the exact frontend origin in CORS.
5. Verify installability, offline reload, sync acknowledgement and CSV export on an Android device.

This repository does not contain deployment credentials and does not claim that an external Render, Supabase, Vercel or Netlify project has been created. The Blueprint is prepared, but applying it requires access to a Render account and a Git provider.
