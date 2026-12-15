from decimal import Decimal
from typing import List, Optional
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.base import TimestampMixin


class Product(Base, TimestampMixin):
    __tablename__ = "products"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(200), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    subtitle: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    inspired_by: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    shopify_handle: Mapped[Optional[str]] = mapped_column(String(200), nullable=True, index=True)
    shopify_product_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True, index=True)

    # Category & curation flags
    category: Mapped[str] = mapped_column(
        String(80), index=True, nullable=False
    )  # "For Him" | "For Her" | "Unisex"
    collection_name: Mapped[str] = mapped_column(
        String(120), index=True, nullable=False
    )  # "Beyond The Boundaries" | "Men's Perfumes" | "Women's Perfumes"
    scent_family: Mapped[str] = mapped_column(
        String(120), index=True, nullable=False
    )  # "Amber & Oud" | "Aquatic Citrus" | "Spicy Woody" | "Floral Musk" | etc.
    concentration: Mapped[str] = mapped_column(String(80), default="Eau De Parfum", nullable=False)
    occasions: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    atmosphere_theme: Mapped[str] = mapped_column(
        String(60), default="amber", nullable=False
    )  # oud | aquatic | floral | amber | woody | gourmand
    liquid_color_hex: Mapped[str] = mapped_column(String(16), default="#C6A66B", nullable=False)

    short_description: Mapped[str] = mapped_column(Text, nullable=False)
    fragrance_story: Mapped[str] = mapped_column(Text, nullable=False)

    is_bestseller: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_new_arrival: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_signature: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # Perfume shipping & return compliance
    contains_alcohol: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_dangerous_goods: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    hsn_code: Mapped[str] = mapped_column(String(32), default="33030050", nullable=False)
    is_returnable_default: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)

    # SEO
    meta_title: Mapped[Optional[str]] = mapped_column(String(255), nullable=True)
    meta_description: Mapped[Optional[str]] = mapped_column(Text, nullable=True)

    images: Mapped[List["ProductImage"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductImage.sort_order"
    )
    variants: Mapped[List["ProductVariant"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductVariant.sort_order"
    )
    note_links: Mapped[List["ProductFragranceNote"]] = relationship(
        back_populates="product", cascade="all, delete-orphan", order_by="ProductFragranceNote.sort_order"
    )
    reviews: Mapped[List["Review"]] = relationship(back_populates="product")


class ProductImage(Base, TimestampMixin):
    __tablename__ = "product_images"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )
    image_url: Mapped[str] = mapped_column(String(500), nullable=False)
    alt_text: Mapped[str] = mapped_column(String(255), nullable=False)
    is_primary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    product: Mapped["Product"] = relationship(back_populates="images")


class ProductVariant(Base, TimestampMixin):
    __tablename__ = "product_variants"
    __table_args__ = (
        CheckConstraint("price >= 0", name="ck_variant_price_non_negative"),
        CheckConstraint("weight_grams > 0", name="ck_variant_weight_positive"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )
    sku: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    size_label: Mapped[str] = mapped_column(String(64), nullable=False)  # e.g. "50 ml", "8 ml"
    volume_ml: Mapped[int] = mapped_column(Integer, nullable=False)
    price: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    compare_at_price: Mapped[Optional[Decimal]] = mapped_column(Numeric(10, 2), nullable=True)
    weight_grams: Mapped[int] = mapped_column(Integer, default=280, nullable=False)
    is_tester: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_returnable: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    shopify_variant_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)

    product: Mapped["Product"] = relationship(back_populates="variants")
    inventory: Mapped[Optional["Inventory"]] = relationship(
        back_populates="variant", uselist=False, cascade="all, delete-orphan"
    )


class FragranceNote(Base, TimestampMixin):
    __tablename__ = "fragrance_notes"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    slug: Mapped[str] = mapped_column(String(100), unique=True, index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)  # Citrus | Floral | Spice | Wood | Resin | Musk | Gourmand | Aquatic
    description: Mapped[str] = mapped_column(Text, nullable=False)
    color_hex: Mapped[str] = mapped_column(String(16), default="#C6A66B", nullable=False)
    visual_shape: Mapped[str] = mapped_column(String(50), default="orb", nullable=False)  # citrus | petal | crystal | wood | droplet | spice

    product_links: Mapped[List["ProductFragranceNote"]] = relationship(back_populates="note")


class ProductFragranceNote(Base):
    __tablename__ = "product_fragrance_notes"
    __table_args__ = (
        UniqueConstraint("product_id", "note_id", "layer", name="uq_product_note_layer"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"), index=True, nullable=False
    )
    note_id: Mapped[int] = mapped_column(
        ForeignKey("fragrance_notes.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # top | heart | base
    layer: Mapped[str] = mapped_column(String(20), index=True, nullable=False)
    intensity: Mapped[int] = mapped_column(Integer, default=80, nullable=False)
    sort_order: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    product: Mapped["Product"] = relationship(back_populates="note_links")
    note: Mapped["FragranceNote"] = relationship(back_populates="product_links")


class Inventory(Base, TimestampMixin):
    __tablename__ = "inventory"
    __table_args__ = (
        CheckConstraint("quantity_on_hand >= 0", name="ck_inv_on_hand_non_negative"),
        CheckConstraint("quantity_reserved >= 0", name="ck_inv_reserved_non_negative"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    variant_id: Mapped[int] = mapped_column(
        ForeignKey("product_variants.id", ondelete="CASCADE"), unique=True, index=True, nullable=False
    )
    quantity_on_hand: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    quantity_reserved: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    low_stock_threshold: Mapped[int] = mapped_column(Integer, default=10, nullable=False)
    allow_backorder: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    variant: Mapped["ProductVariant"] = relationship(back_populates="inventory")
    movements: Mapped[List["InventoryMovement"]] = relationship(
        back_populates="inventory", cascade="all, delete-orphan", order_by="InventoryMovement.created_at.desc()"
    )

    @property
    def available_quantity(self) -> int:
        return max(0, self.quantity_on_hand - self.quantity_reserved)


class InventoryMovement(Base, TimestampMixin):
    __tablename__ = "inventory_movements"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    inventory_id: Mapped[int] = mapped_column(
        ForeignKey("inventory.id", ondelete="CASCADE"), index=True, nullable=False
    )
    # reserve | release | deduct | restore | manual_adjustment | initial_seed
    movement_type: Mapped[str] = mapped_column(String(50), index=True, nullable=False)
    quantity_delta: Mapped[int] = mapped_column(Integer, nullable=False)
    balance_after: Mapped[int] = mapped_column(Integer, nullable=False)
    reference_type: Mapped[Optional[str]] = mapped_column(String(50), nullable=True)  # order | return | admin
    reference_id: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_by: Mapped[Optional[str]] = mapped_column(String(180), nullable=True)

    inventory: Mapped["Inventory"] = relationship(back_populates="movements")
