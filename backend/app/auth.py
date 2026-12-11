import base64
import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from uuid import NAMESPACE_URL, uuid5

from fastapi import Header, HTTPException, status
from sqlalchemy.orm import Session

from . import models
from .config import ACCESS_TOKEN_TTL_SECONDS, APP_ENV, DEMO_AUTH_ENABLED, DEMO_OWNER_ID, DEMO_STORE_ID, DEMO_TOKEN, GOOGLE_CLIENT_ID, JWT_SECRET_KEY
from .firebase_client import verify_firebase_id_token


@dataclass(frozen=True)
class Principal:
    user_id: str
    store_id: str
    demo: bool = False


def _encode_segment(value: object) -> str:
    return base64.urlsafe_b64encode(json.dumps(value, separators=(",", ":")).encode()).rstrip(b"=").decode()


def _decode_segment(value: str) -> dict:
    return json.loads(base64.urlsafe_b64decode(value + "=" * (-len(value) % 4)))


def create_session_token(user_id: str, store_id: str, email: str) -> str:
    payload = {"sub": user_id, "store_id": store_id, "email": email, "exp": int(time.time()) + ACCESS_TOKEN_TTL_SECONDS}
    body = _encode_segment(payload)
    signature = hmac.new(JWT_SECRET_KEY.encode(), body.encode(), hashlib.sha256).digest()
    return f"khata.{body}.{base64.urlsafe_b64encode(signature).rstrip(b'=').decode()}"


def decode_session_token(token: str) -> Principal:
    try:
        prefix, body, encoded_signature = token.split(".", 2)
        if prefix != "khata":
            raise ValueError
        expected = hmac.new(JWT_SECRET_KEY.encode(), body.encode(), hashlib.sha256).digest()
        actual = base64.urlsafe_b64decode(encoded_signature + "=" * (-len(encoded_signature) % 4))
        if not hmac.compare_digest(expected, actual):
            raise ValueError
        payload = _decode_segment(body)
        if int(payload["exp"]) <= int(time.time()):
            raise ValueError
        return Principal(str(payload["sub"]), str(payload["store_id"]), demo=False)
    except (KeyError, TypeError, ValueError, json.JSONDecodeError):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired access token") from None


def verify_google_credential(credential: str) -> dict[str, str]:
    if not GOOGLE_CLIENT_ID:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google authentication is not configured")
    try:
        from google.oauth2 import id_token
        from google.auth.transport import requests

        claims = id_token.verify_oauth2_token(credential, requests.Request(), GOOGLE_CLIENT_ID)
    except ImportError:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail="Google authentication dependency is not installed") from None
    except ValueError:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid Google credential") from None
    if not claims.get("sub") or not claims.get("email") or not claims.get("email_verified"):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Google account is not verified")
    return {"sub": str(claims["sub"]), "email": str(claims["email"]), "name": str(claims.get("name") or claims["email"])}


def google_principal(db: Session, credential: str) -> tuple[Principal, str]:
    claims = verify_google_credential(credential)
    owner_id = str(uuid5(NAMESPACE_URL, f"google:{claims['sub']}"))
    store_id = str(uuid5(NAMESPACE_URL, f"tamil-khata-store:{claims['sub']}"))
    if db.get(models.Store, store_id) is None:
        db.add(models.Store(id=store_id, owner_user_id=owner_id, name=f"{claims['name']}'s Store", preferred_language="ta"))
        db.flush()
    return Principal(owner_id, store_id), claims["email"]


def firebase_principal(id_token: str) -> tuple[Principal, str, str]:
    claims = verify_firebase_id_token(id_token)
    owner_id = str(uuid5(NAMESPACE_URL, f"firebase:{claims['uid']}"))
    store_id = str(uuid5(NAMESPACE_URL, f"tamil-khata-store:{claims['uid']}"))
    return Principal(owner_id, store_id), claims["email"], f"{claims['name']}'s Store"


def demo_login() -> dict[str, str]:
    if APP_ENV == "production" or not DEMO_AUTH_ENABLED:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Demo authentication is disabled")
    return {"access_token": DEMO_TOKEN, "token_type": "bearer", "user_id": DEMO_OWNER_ID, "store_id": DEMO_STORE_ID}


async def current_principal(authorization: str | None = Header(default=None)) -> Principal:
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token")
    token = authorization.removeprefix("Bearer ")
    if token.startswith("khata."):
        return decode_session_token(token)
    if APP_ENV == "production" or not DEMO_AUTH_ENABLED or token != DEMO_TOKEN:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid access token")
    return Principal(DEMO_OWNER_ID, DEMO_STORE_ID, demo=True)
