import json
from functools import lru_cache

from fastapi import HTTPException, status

from .config import (
    FIREBASE_CREDENTIALS_JSON,
    FIREBASE_CREDENTIALS_PATH,
    FIREBASE_PROJECT_ID,
    STORAGE_BACKEND,
)


@lru_cache(maxsize=1)
def get_firebase_app():
    try:
        import firebase_admin
        from firebase_admin import credentials
        from google.auth.credentials import AnonymousCredentials
    except ImportError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="firebase-admin dependency is not installed",
        ) from exc

    if firebase_admin._apps:
        return firebase_admin.get_app()

    options = {"projectId": FIREBASE_PROJECT_ID} if FIREBASE_PROJECT_ID else None
    if FIREBASE_CREDENTIALS_JSON:
        cred = credentials.Certificate(json.loads(FIREBASE_CREDENTIALS_JSON))
        return firebase_admin.initialize_app(cred, options=options)
    if FIREBASE_CREDENTIALS_PATH:
        cred = credentials.Certificate(FIREBASE_CREDENTIALS_PATH)
        return firebase_admin.initialize_app(cred, options=options)
    if FIREBASE_PROJECT_ID:
        if STORAGE_BACKEND == "sqlalchemy":
            # ID token verification uses Firebase's public signing certificates.
            return firebase_admin.initialize_app(AnonymousCredentials(), options=options)
        return firebase_admin.initialize_app(options=options)
    raise HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail="Firebase is not configured (set FIREBASE_CREDENTIALS_PATH, FIREBASE_CREDENTIALS_JSON, or FIREBASE_PROJECT_ID)",
    )


def get_firestore_client():
    from firebase_admin import firestore

    app = get_firebase_app()
    return firestore.client(app=app)


def verify_firebase_id_token(id_token: str) -> dict[str, str]:
    from firebase_admin import auth as firebase_auth

    app = get_firebase_app()
    try:
        claims = firebase_auth.verify_id_token(id_token, app=app)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired Firebase ID token",
        ) from exc

    uid = claims.get("uid") or claims.get("sub")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Firebase token missing user ID",
        )
    email = str(claims.get("email") or f"{uid}@firebase.local")
    name = str(claims.get("name") or claims.get("phone_number") or email)
    return {"uid": str(uid), "email": email, "name": name}
