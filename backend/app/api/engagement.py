from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.security import sanitize_text
from app.models import (
    ContactInquiry,
    NewsletterSubscriber,
    Order,
    OrderItem,
    Product,
    Review,
)
from app.schemas import ContactRequest, NewsletterSubscribeRequest, ReviewCreate

router = APIRouter(tags=["engagement"])


@router.get("/products/{slug}/reviews")
async def list_product_reviews(slug: str, db: AsyncSession = Depends(get_db)):
    product = await db.scalar(select(Product).where(Product.slug == slug))
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    reviews = (
        await db.scalars(
            select(Review)
            .where(Review.product_id == product.id, Review.moderation_status == "approved")
            .order_by(Review.created_at.desc())
        )
    ).all()
    return {
        "reviews": [
            {
                "id": r.id,
                "author_name": r.author_name,
                "rating": r.rating,
                "title": r.title,
                "body": r.body,
                "is_verified_purchase": r.is_verified_purchase,
                "created_at": r.created_at.isoformat(),
            }
            for r in reviews
        ]
    }


@router.post("/products/{slug}/reviews", status_code=status.HTTP_201_CREATED)
async def submit_product_review(slug: str, payload: ReviewCreate, db: AsyncSession = Depends(get_db)):
    product = await db.scalar(select(Product).where(Product.slug == slug))
    if not product:
        raise HTTPException(status_code=404, detail="Product not found")

    email_clean = payload.author_email.lower().strip()
    # Genuine verified purchase check against real delivered/confirmed orders
    verified_row = await db.scalar(
        select(Order.id)
        .join(OrderItem, OrderItem.order_id == Order.id)
        .where(
            Order.customer_email == email_clean,
            OrderItem.product_id == product.id,
            Order.order_status.in_(["Confirmed", "Processing", "Shipped", "Delivered"]),
        )
    )

    review = Review(
        product_id=product.id,
        author_name=sanitize_text(payload.author_name),
        author_email=email_clean,
        rating=payload.rating,
        title=sanitize_text(payload.title),
        body=sanitize_text(payload.body),
        is_verified_purchase=bool(verified_row),
        moderation_status="pending",  # Requires admin moderation before public display
    )
    db.add(review)
    await db.commit()
    return {
        "id": review.id,
        "moderation_status": review.moderation_status,
        "is_verified_purchase": review.is_verified_purchase,
        "message": "Thank you. Your review has been submitted for moderation.",
    }


@router.get("/reviews/featured")
async def featured_reviews(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Review, Product.name, Product.slug)
            .join(Product, Product.id == Review.product_id)
            .where(Review.moderation_status == "approved")
            .order_by(Review.created_at.desc())
            .limit(12)
        )
    ).all()
    return {
        "reviews": [
            {
                "id": r.id,
                "product_name": pname,
                "product_slug": pslug,
                "author_name": r.author_name,
                "rating": r.rating,
                "title": r.title,
                "body": r.body,
                "is_verified_purchase": r.is_verified_purchase,
                "created_at": r.created_at.isoformat(),
            }
            for r, pname, pslug in rows
        ]
    }


@router.post("/newsletter/subscribe")
async def subscribe_newsletter(payload: NewsletterSubscribeRequest, db: AsyncSession = Depends(get_db)):
    email_clean = payload.email.lower().strip()
    existing = await db.scalar(
        select(NewsletterSubscriber).where(NewsletterSubscriber.email == email_clean)
    )
    if existing:
        if not existing.is_active:
            existing.is_active = True
            await db.commit()
            return {"subscribed": True, "duplicate": False, "message": "Welcome back to AZRANCE."}
        return {"subscribed": True, "duplicate": True, "message": "This email is already subscribed to AZRANCE."}

    db.add(NewsletterSubscriber(email=email_clean, source=sanitize_text(payload.source) or "homepage"))
    await db.commit()
    return {"subscribed": True, "duplicate": False, "message": "You are now on the AZRANCE private list."}


@router.post("/contact", status_code=status.HTTP_201_CREATED)
async def submit_contact_inquiry(payload: ContactRequest, db: AsyncSession = Depends(get_db)):
    inquiry = ContactInquiry(
        name=sanitize_text(payload.name),
        email=payload.email.lower().strip(),
        phone=sanitize_text(payload.phone) or None,
        message=sanitize_text(payload.message),
    )
    db.add(inquiry)
    await db.commit()
    return {"received": True, "id": inquiry.id, "message": "Our Mumbai concierge will reply within 24 hours."}
