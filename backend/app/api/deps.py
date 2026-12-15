import json
from typing import Optional
from fastapi import Depends, HTTPException, Request, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import decode_token
from app.models import AdminUser, AuditLog, User

bearer_scheme = HTTPBearer(auto_error=False)


async def get_optional_user(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> Optional[User]:
    if not creds:
        return None
    try:
        payload = decode_token(creds.credentials)
        if payload.get("role") != "customer":
            return None
        user_id = int(payload["sub"])
    except Exception:
        return None
    return await db.scalar(select(User).where(User.id == user_id, User.is_active == True))


async def get_current_user(
    user: Optional[User] = Depends(get_optional_user),
) -> User:
    if not user:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Authentication required")
    return user


async def get_current_admin(
    creds: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> AdminUser:
    if not creds:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Admin authentication required")
    try:
        payload = decode_token(creds.credentials)
        if not str(payload.get("role", "")).startswith("admin:"):
            raise ValueError("Not an admin token")
        admin_id = int(payload["sub"])
    except Exception:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid or expired admin token")

    admin = await db.scalar(select(AdminUser).where(AdminUser.id == admin_id, AdminUser.is_active == True))
    if not admin:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin access denied")
    return admin


def require_roles(*allowed_roles: str):
    async def _guard(admin: AdminUser = Depends(get_current_admin)) -> AdminUser:
        if admin.role != "super_admin" and admin.role not in allowed_roles:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Insufficient permissions")
        return admin
    return _guard


async def record_audit(
    db: AsyncSession,
    actor_type: str,
    actor_id: Optional[str],
    actor_email: Optional[str],
    action: str,
    entity_type: str,
    entity_id: Optional[str] = None,
    details: Optional[dict] = None,
    request: Optional[Request] = None,
) -> None:
    ip = request.client.host if request and request.client else None
    db.add(
        AuditLog(
            actor_type=actor_type,
            actor_id=actor_id,
            actor_email=actor_email,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            details_json=json.dumps(details) if details else None,
            ip_address=ip,
        )
    )
    await db.flush()
