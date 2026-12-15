from typing import Optional
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Inventory, InventoryMovement, ProductVariant


async def _lock_inventory(session: AsyncSession, variant_id: int) -> Inventory:
    """Fetch inventory row with SELECT FOR UPDATE on PostgreSQL (serialized in SQLite)."""
    stmt = select(Inventory).where(Inventory.variant_id == variant_id).with_for_update()
    inv = await session.scalar(stmt)
    if not inv:
        raise ValueError(f"Inventory record not found for variant {variant_id}")
    return inv


async def reserve_stock(
    session: AsyncSession,
    variant_id: int,
    quantity: int,
    reference_id: str,
    actor: str = "checkout",
) -> Inventory:
    if quantity <= 0:
        raise ValueError("Quantity must be positive")
    inv = await _lock_inventory(session, variant_id)
    if not inv.allow_backorder and inv.available_quantity < quantity:
        variant = await session.scalar(select(ProductVariant).where(ProductVariant.id == variant_id))
        label = variant.sku if variant else str(variant_id)
        raise ValueError(f"Insufficient stock for {label}: available={inv.available_quantity}, requested={quantity}")

    inv.quantity_reserved += quantity
    session.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="reserve",
            quantity_delta=-quantity,
            balance_after=inv.available_quantity,
            reference_type="order",
            reference_id=reference_id,
            note=f"Reserved {quantity} units for order {reference_id}",
            created_by=actor,
        )
    )
    await session.flush()
    return inv


async def confirm_deduction(
    session: AsyncSession,
    variant_id: int,
    quantity: int,
    reference_id: str,
    was_reserved: bool = True,
    actor: str = "payment_confirmation",
) -> Inventory:
    inv = await _lock_inventory(session, variant_id)
    if was_reserved:
        release_qty = min(inv.quantity_reserved, quantity)
        inv.quantity_reserved -= release_qty
    if inv.quantity_on_hand < quantity and not inv.allow_backorder:
        raise ValueError(f"Insufficient on-hand stock for variant {variant_id}")
    inv.quantity_on_hand = max(0, inv.quantity_on_hand - quantity)
    session.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="deduct",
            quantity_delta=-quantity,
            balance_after=inv.quantity_on_hand,
            reference_type="order",
            reference_id=reference_id,
            note=f"Deducted {quantity} units upon order confirmation {reference_id}",
            created_by=actor,
        )
    )
    await session.flush()
    return inv


async def release_reservation(
    session: AsyncSession,
    variant_id: int,
    quantity: int,
    reference_id: str,
    actor: str = "order_release",
) -> Inventory:
    inv = await _lock_inventory(session, variant_id)
    release_qty = min(inv.quantity_reserved, quantity)
    inv.quantity_reserved -= release_qty
    session.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="release",
            quantity_delta=release_qty,
            balance_after=inv.available_quantity,
            reference_type="order",
            reference_id=reference_id,
            note=f"Released {release_qty} reserved units for {reference_id}",
            created_by=actor,
        )
    )
    await session.flush()
    return inv


async def restore_stock(
    session: AsyncSession,
    variant_id: int,
    quantity: int,
    reference_id: str,
    reason: str = "Order cancelled",
    actor: str = "system",
) -> Inventory:
    inv = await _lock_inventory(session, variant_id)
    inv.quantity_on_hand += quantity
    session.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="restore",
            quantity_delta=quantity,
            balance_after=inv.quantity_on_hand,
            reference_type="order",
            reference_id=reference_id,
            note=f"{reason} ({reference_id})",
            created_by=actor,
        )
    )
    await session.flush()
    return inv


async def manual_adjust_stock(
    session: AsyncSession,
    variant_id: int,
    delta: int,
    note: str,
    actor: str,
    low_stock_threshold: Optional[int] = None,
) -> Inventory:
    inv = await _lock_inventory(session, variant_id)
    new_qty = inv.quantity_on_hand + delta
    if new_qty < inv.quantity_reserved:
        raise ValueError("Cannot reduce on-hand stock below currently reserved quantity")
    inv.quantity_on_hand = new_qty
    if low_stock_threshold is not None:
        inv.low_stock_threshold = low_stock_threshold
    session.add(
        InventoryMovement(
            inventory_id=inv.id,
            movement_type="manual_adjustment",
            quantity_delta=delta,
            balance_after=inv.quantity_on_hand,
            reference_type="admin",
            reference_id=actor,
            note=note,
            created_by=actor,
        )
    )
    await session.flush()
    return inv
