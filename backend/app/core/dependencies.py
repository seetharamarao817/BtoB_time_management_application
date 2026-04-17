from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy import select
from app.database import get_db
from app.models.user import User, UserRole, AccountStatus
from app.services.auth0 import Auth0Service
from app.config import get_settings

settings = get_settings()

oauth2_scheme = OAuth2PasswordBearer(
    tokenUrl=f"https://{settings.AUTH0_DOMAIN}/oauth/token",
    auto_error=False,
)


async def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: AsyncSession = Depends(get_db),
) -> User:
    """
    Validates Bearer token — supports both Auth0 RS256 JWTs and locally-issued HS256 JWTs
    (used after email+password login).
    """
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Not authenticated",
            headers={"WWW-Authenticate": "Bearer"},
        )

    user = None

    # ── Try local HS256 JWT first (fast path for email/password users) ──
    try:
        from jose import jwt as jose_jwt
        from jose.exceptions import JWTError
        payload = jose_jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=["HS256"],
            options={"verify_aud": False},
        )
        if payload.get("iss") == "local":
            user_id = payload.get("sub")
            if user_id:
                import uuid as _uuid
                user = await db.get(User, _uuid.UUID(user_id))
    except Exception:
        pass  # not a local JWT — fall through to Auth0

    # ── Try Auth0 RS256 JWT ──
    if user is None:
        try:
            payload = await Auth0Service.validate_token(token)
            auth0_id = payload.get("sub")
            email = payload.get("email") or ""

            result = await db.execute(select(User).where(User.auth0_id == auth0_id))
            user = result.scalars().first()

            if not user and email:
                result = await db.execute(select(User).where(User.email == email.lower()))
                user = result.scalars().first()
                if user:
                    user.auth0_id = auth0_id
                    await db.commit()
                    await db.refresh(user)
        except Exception:
            pass

    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if user.account_status == AccountStatus.pending:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="PENDING_APPROVAL")
    if user.account_status == AccountStatus.rejected:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account rejected.")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled.")

    return user
