from datetime import datetime
from decimal import Decimal
from typing import Any, List, Optional
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class NoteSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    slug: str
    name: str
    category: str
    description: str
    color_hex: str
    visual_shape: str
    layer: Optional[str] = None
    intensity: Optional[int] = None


class ProductImageSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    image_url: str
    alt_text: str
    is_primary: bool
    sort_order: int


class ProductVariantSchema(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    sku: str
    size_label: str
    volume_ml: int
    price: Decimal
    compare_at_price: Optional[Decimal] = None
    weight_grams: int
    is_tester: bool
    is_returnable: bool
    is_active: bool
    available_stock: int = 0
    low_stock: bool = False


class ProductOut(BaseModel):
    id: int
    slug: str
    name: str
    subtitle: Optional[str] = None
    inspired_by: Optional[str] = None
    category: str
    collection_name: str
    scent_family: str
    concentration: str
    occasions: Optional[str] = None
    atmosphere_theme: str
    liquid_color_hex: str
    short_description: str
    fragrance_story: str
    is_bestseller: bool
    is_new_arrival: bool
    is_signature: bool
    contains_alcohol: bool
    is_dangerous_goods: bool
    hsn_code: str
    images: List[ProductImageSchema]
    variants: List[ProductVariantSchema]
    top_notes: List[NoteSchema]
    heart_notes: List[NoteSchema]
    base_notes: List[NoteSchema]
    average_rating: float = 0.0
    review_count: int = 0


class RegisterRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, max_length=128)
    full_name: str = Field(min_length=2, max_length=180)
    phone: Optional[str] = Field(default=None, max_length=32)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)


class AddressCreate(BaseModel):
    full_name: str = Field(min_length=2, max_length=180)
    phone: str = Field(min_length=8, max_length=32)
    house_building: str = Field(min_length=1, max_length=255)
    street: str = Field(min_length=2, max_length=255)
    landmark: Optional[str] = Field(default=None, max_length=255)
    city: str = Field(min_length=2, max_length=120)
    state: str = Field(min_length=2, max_length=120)
    pincode: str = Field(min_length=4, max_length=20)
    country: str = Field(default="India", max_length=100)
    is_default: bool = False


class AddressOut(AddressCreate):
    model_config = ConfigDict(from_attributes=True)
    id: int


class CartItemAdd(BaseModel):
    variant_id: int
    quantity: int = Field(default=1, ge=1, le=20)


class CartItemUpdate(BaseModel):
    quantity: Optional[int] = Field(default=None, ge=0, le=20)
    new_variant_id: Optional[int] = None


class ApplyCouponRequest(BaseModel):
    code: str = Field(min_length=2, max_length=64)


class CheckoutQuoteRequest(BaseModel):
    session_token: str
    pincode: Optional[str] = None
    payment_method: str = Field(default="razorpay", pattern="^(razorpay|cod)$")
    courier_id: Optional[int] = None
    coupon_code: Optional[str] = None


class CheckoutCreateOrderRequest(BaseModel):
    session_token: str
    idempotency_key: str = Field(min_length=8, max_length=128)
    customer_name: str = Field(min_length=2, max_length=180)
    customer_email: EmailStr
    customer_phone: str = Field(min_length=8, max_length=32)
    whatsapp_opt_in: bool = False
    save_address: bool = False
    shipping_house_building: str = Field(min_length=1, max_length=255)
    shipping_street: str = Field(min_length=2, max_length=255)
    shipping_landmark: Optional[str] = Field(default=None, max_length=255)
    shipping_city: str = Field(min_length=2, max_length=120)
    shipping_state: str = Field(min_length=2, max_length=120)
    shipping_pincode: str = Field(min_length=4, max_length=20)
    shipping_country: str = Field(default="India", max_length=100)
    payment_method: str = Field(pattern="^(razorpay|cod)$")
    selected_courier_id: Optional[int] = None
    selected_courier_name: Optional[str] = None
    coupon_code: Optional[str] = None


class RazorpayVerifyRequest(BaseModel):
    order_number: str
    razorpay_order_id: str
    razorpay_payment_id: str
    razorpay_signature: str
    payment_method: Optional[str] = None


class RazorpayFailureRequest(BaseModel):
    order_number: str
    razorpay_order_id: str
    razorpay_payment_id: Optional[str] = None
    reason: str = "Payment cancelled or failed"


class ReviewCreate(BaseModel):
    author_name: str = Field(min_length=2, max_length=120)
    author_email: EmailStr
    rating: int = Field(ge=1, le=5)
    title: str = Field(min_length=2, max_length=180)
    body: str = Field(min_length=10, max_length=2000)


class NewsletterSubscribeRequest(BaseModel):
    email: EmailStr
    source: str = Field(default="homepage", max_length=60)


class ContactRequest(BaseModel):
    name: str = Field(min_length=2, max_length=180)
    email: EmailStr
    phone: Optional[str] = Field(default=None, max_length=32)
    message: str = Field(min_length=5, max_length=3000)


class ReturnCreateRequest(BaseModel):
    order_number: str
    email: EmailStr
    reason: str = Field(min_length=5, max_length=1000)
    items: List[dict[str, Any]]
