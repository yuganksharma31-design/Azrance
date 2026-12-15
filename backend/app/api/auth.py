from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.api.deps import get_current_admin, get_current_user, record_audit
from app.core.config import get_settings
from app.core.database import get_db
from app.core.security import create_access_token, hash_password, sanitize_text, verify_password
from app.models import AdminUser, Customer, CustomerAddress, Order, User
from app.schemas import AddressCreate, LoginRequest, RegisterRequest

router = APIRouter(tags=["auth"])


@router.post("/auth/register", status_code=status.HTTP_201_CREATED)
async def register_customer(payload: RegisterRequest, db: AsyncSession = Depends(get_db)):
    email_clean = payload.email.lower().strip()
    existing = await db.scalar(select(User).where(User.email == email_clean))
    if existing:
        raise HTTPException(status_code=400, detail="An account with this email already exists")

    user = User(
        email=email_clean,
        password_hash=hash_password(payload.password),
        full_name=sanitize_text(payload.full_name),
        phone=sanitize_text(payload.phone) or None,
        is_active=True,
    )
    db.add(user)
    await db.flush()

    customer = await db.scalar(select(Customer).where(Customer.email == email_clean))
    if customer:
        customer.user_id = user.id
        customer.full_name = user.full_name
        if user.phone:
            customer.phone = user.phone
    else:
        customer = Customer(
            user_id=user.id,
            email=email_clean,
            full_name=user.full_name,
            phone=user.phone,
        )
        db.add(customer)

    await db.commit()
    token = create_access_token(subject=str(user.id), role="customer", extra={"email": user.email})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "phone": user.phone},
    }


@router.post("/auth/login")
async def login_customer(payload: LoginRequest, db: AsyncSession = Depends(get_db)):
    email_clean = payload.email.lower().strip()
    user = await db.scalar(select(User).where(User.email == email_clean))
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid email or password")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account disabled")

    token = create_access_token(subject=str(user.id), role="customer", extra={"email": user.email})
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": {"id": user.id, "email": user.email, "full_name": user.full_name, "phone": user.phone},
    }


@router.get("/auth/me")
async def get_profile(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    customer = await db.scalar(
        select(Customer).options(selectinload(Customer.addresses)).where(Customer.user_id == user.id)
    )
    return {
        "id": user.id,
        "email": user.email,
        "full_name": user.full_name,
        "phone": user.phone,
        "addresses": [
            {
                "id": a.id,
                "full_name": a.full_name,
                "phone": a.phone,
                "house_building": a.house_building,
                "street": a.street,
                "landmark": a.landmark,
                "city": a.city,
                "state": a.state,
                "pincode": a.pincode,
                "country": a.country,
                "is_default": a.is_default,
            }
            for a in (customer.addresses if customer else [])
        ],
    }


@router.post("/auth/addresses", status_code=status.HTTP_201_CREATED)
async def add_address(
    payload: AddressCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    customer = await db.scalar(select(Customer).where(Customer.user_id == user.id))
    if not customer:
        customer = Customer(user_id=user.id, email=user.email, full_name=user.full_name, phone=user.phone)
        db.add(customer)
        await db.flush()

    addr = CustomerAddress(
        customer_id=customer.id,
        full_name=sanitize_text(payload.full_name),
        phone=sanitize_text(payload.phone),
        house_building=sanitize_text(payload.house_building),
        street=sanitize_text(payload.street),
        landmark=sanitize_text(payload.landmark) or None,
        city=sanitize_text(payload.city),
        state=sanitize_text(payload.state),
        pincode=sanitize_text(payload.pincode),
        country=sanitize_text(payload.country) or "India",
        is_default=payload.is_default,
    )
    db.add(addr)
    await db.commit()
    await db.refresh(addr)
    return addr


@router.get("/auth/orders")
async def my_orders(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    customer = await db.scalar(select(Customer).where(Customer.user_id == user.id))
    if not customer:
        return {"orders": []}
    orders = (
        await db.scalars(
            select(Order)
            .options(selectinload(Order.items), selectinload(Order.shipments))
            .where(Order.customer_id == customer.id)
            .order_by(Order.created_at.desc())
        )
    ).all()
    return {
        "orders": [
            {
                "order_number": o.order_number,
                "order_status": o.order_status,
                "payment_status": o.payment_status,
                "shipping_status": o.shipping_status,
                "payment_method": o.payment_method,
                "total_amount": float(o.total_amount),
                "created_at": o.created_at.isoformat(),
                "items_count": sum(i.quantity for i in o.items),
                "awb_code": o.shipments[0].awb_code if o.shipments else None,
            }
            for o in orders
        ]
    }


@router.post("/admin/auth/login")
async def admin_login(payload: LoginRequest, request: Request, db: AsyncSession = Depends(get_db)):
    settings = get_settings()
    email_clean = payload.email.lower().strip()
    admin = await db.scalar(select(AdminUser).where(AdminUser.email == email_clean))
    if not admin or not verify_password(payload.password, admin.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid admin credentials")
    if not admin.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin account disabled")

    token = create_access_token(
        subject=str(admin.id),
        role=f"admin:{admin.role}",
        expires_minutes=settings.ADMIN_TOKEN_EXPIRE_MINUTES,
        extra={"email": admin.email},
    )
    await record_audit(db, "admin", str(admin.id), admin.email, "admin_login", "admin_user", str(admin.id), request=request)
    await db.commit()
    return {
        "access_token": token,
        "token_type": "bearer",
        "admin": {"id": admin.id, "email": admin.email, "full_name": admin.full_name, "role": admin.role},
    }


@router.get("/admin/auth/me")
async def admin_me(admin: AdminUser = Depends(get_current_admin)):
    return {"id": admin.id, "email": admin.email, "full_name": admin.full_name, "role": admin.role}
