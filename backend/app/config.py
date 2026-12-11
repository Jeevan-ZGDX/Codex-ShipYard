import os


def _normalize_database_url(url: str) -> str:
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url.removeprefix("postgres://")
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url.removeprefix("postgresql://")
    return url


APP_ENV = os.getenv("APP_ENV", "development")
DEMO_AUTH_ENABLED = os.getenv("DEMO_AUTH_ENABLED", "true").lower() == "true"
DATABASE_URL = _normalize_database_url(os.getenv("DATABASE_URL", "sqlite:///./khata-dev.db"))
DEMO_TOKEN = os.getenv("DEMO_AUTH_TOKEN", "demo-development-token")
FRONTEND_ORIGIN = os.getenv("FRONTEND_ORIGIN", "http://localhost:3000")
GOOGLE_CLIENT_ID = os.getenv("GOOGLE_CLIENT_ID", "")
FIREBASE_PROJECT_ID = os.getenv("FIREBASE_PROJECT_ID", "")
FIREBASE_CREDENTIALS_PATH = os.getenv("FIREBASE_CREDENTIALS_PATH", "")
FIREBASE_CREDENTIALS_JSON = os.getenv("FIREBASE_CREDENTIALS_JSON", "")
STORAGE_BACKEND = os.getenv(
    "STORAGE_BACKEND",
    "firestore" if (FIREBASE_CREDENTIALS_PATH or FIREBASE_CREDENTIALS_JSON) else "sqlalchemy",
)
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "development-only-change-me")
ACCESS_TOKEN_TTL_SECONDS = int(os.getenv("ACCESS_TOKEN_TTL_SECONDS", "3600"))
DEMO_STORE_ID = "11111111-1111-4111-8111-111111111111"
DEMO_OWNER_ID = "44444444-4444-4444-8444-444444444444"


def assert_safe_auth_config() -> None:
    if APP_ENV == "production" and DEMO_AUTH_ENABLED:
        raise RuntimeError("DEMO_AUTH_ENABLED must be false in production")
    has_auth = bool(FIREBASE_PROJECT_ID or FIREBASE_CREDENTIALS_PATH or FIREBASE_CREDENTIALS_JSON or GOOGLE_CLIENT_ID)
    if APP_ENV == "production" and (not has_auth or JWT_SECRET_KEY == "development-only-change-me"):
        raise RuntimeError("Production auth requires Firebase (or Google) config and a non-default JWT_SECRET_KEY")
