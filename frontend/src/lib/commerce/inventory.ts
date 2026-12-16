import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getCommerceConfig } from "@/lib/env";

export interface InventorySnapshot {
  variant_id: number;
  quantity_on_hand: number;
  quantity_reserved: number;
  available: number;
  low_stock_threshold?: number;
}

function isMissingRpcError(err: { code?: string; message?: string } | null): boolean {
  if (!err) return false;
  return (
    err.code === "PGRST202" ||
    err.code === "42883" ||
    (err.message || "").includes("Could not find the function")
  );
}

async function fetchInventoryRow(variantId: number) {
  const db = getSupabaseAdmin();
  const { data, error } = await db
    .from("inventory")
    .select("id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold, allow_backorder")
    .eq("variant_id", variantId)
    .maybeSingle();

  if (error) throw new Error(`Inventory read failed: ${error.message}`);
  if (!data) throw new Error(`Inventory record not found for variant ${variantId}`);
  return data;
}

async function logMovement(params: {
  inventoryId: number;
  movementType: string;
  quantityDelta: number;
  balanceAfter: number;
  referenceType: string;
  referenceId: string;
  note: string;
  createdBy: string;
}) {
  const db = getSupabaseAdmin();
  await db.from("inventory_movements").insert({
    inventory_id: params.inventoryId,
    movement_type: params.movementType,
    quantity_delta: params.quantityDelta,
    balance_after: params.balanceAfter,
    reference_type: params.referenceType,
    reference_id: params.referenceId,
    note: params.note,
    created_by: params.createdBy,
  });
}

export async function reserveStock(
  variantId: number,
  quantity: number,
  referenceId: string,
  actor = "checkout"
): Promise<InventorySnapshot> {
  if (quantity <= 0) throw new Error("Quantity must be positive");
  const db = getSupabaseAdmin();

  const { data: rpcData, error: rpcErr } = await db.rpc("azrance_reserve_inventory", {
    p_variant_id: variantId,
    p_qty: quantity,
    p_reference_id: referenceId,
    p_actor: actor,
  });

  if (!rpcErr && rpcData) {
    return rpcData as InventorySnapshot;
  }
  if (rpcErr && !isMissingRpcError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  // Optimistic concurrency fallback when RPC migration has not yet been applied
  for (let attempt = 0; attempt < 5; attempt++) {
    const inv = await fetchInventoryRow(variantId);
    const avail = Math.max(0, inv.quantity_on_hand - inv.quantity_reserved);
    if (!inv.allow_backorder && avail < quantity) {
      throw new Error(`Insufficient stock for variant ${variantId} (available=${avail}, requested=${quantity})`);
    }

    const nextReserved = inv.quantity_reserved + quantity;
    const { data: updated, error: updErr } = await db
      .from("inventory")
      .update({ quantity_reserved: nextReserved, updated_at: new Date().toISOString() })
      .eq("id", inv.id)
      .eq("quantity_on_hand", inv.quantity_on_hand)
      .eq("quantity_reserved", inv.quantity_reserved)
      .select("id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold")
      .maybeSingle();

    if (updErr) throw new Error(updErr.message);
    if (updated) {
      const nextAvail = Math.max(0, updated.quantity_on_hand - updated.quantity_reserved);
      await logMovement({
        inventoryId: inv.id,
        movementType: "reserve",
        quantityDelta: -quantity,
        balanceAfter: nextAvail,
        referenceType: "order",
        referenceId,
        note: `Reserved ${quantity} units for order ${referenceId}`,
        createdBy: actor,
      });
      return {
        variant_id: updated.variant_id,
        quantity_on_hand: updated.quantity_on_hand,
        quantity_reserved: updated.quantity_reserved,
        available: nextAvail,
      };
    }
  }
  throw new Error("Concurrent inventory update conflict; please retry.");
}

export async function confirmDeduction(
  variantId: number,
  quantity: number,
  referenceId: string,
  wasReserved: boolean,
  actor = "payment_confirmation"
): Promise<InventorySnapshot> {
  if (quantity <= 0) throw new Error("Quantity must be positive");
  const db = getSupabaseAdmin();

  const { data: rpcData, error: rpcErr } = await db.rpc("azrance_deduct_inventory", {
    p_variant_id: variantId,
    p_qty: quantity,
    p_was_reserved: wasReserved,
    p_reference_id: referenceId,
    p_actor: actor,
  });

  if (!rpcErr && rpcData) {
    return rpcData as InventorySnapshot;
  }
  if (rpcErr && !isMissingRpcError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const inv = await fetchInventoryRow(variantId);
    if (!inv.allow_backorder && inv.quantity_on_hand < quantity) {
      throw new Error(`Insufficient on-hand stock for variant ${variantId}`);
    }
    const releaseQty = wasReserved ? Math.min(inv.quantity_reserved, quantity) : 0;
    const nextReserved = Math.max(0, inv.quantity_reserved - releaseQty);
    const nextOnHand = Math.max(0, inv.quantity_on_hand - quantity);

    const { data: updated, error: updErr } = await db
      .from("inventory")
      .update({
        quantity_on_hand: nextOnHand,
        quantity_reserved: nextReserved,
        updated_at: new Date().toISOString(),
      })
      .eq("id", inv.id)
      .eq("quantity_on_hand", inv.quantity_on_hand)
      .eq("quantity_reserved", inv.quantity_reserved)
      .select("id, variant_id, quantity_on_hand, quantity_reserved")
      .maybeSingle();

    if (updErr) throw new Error(updErr.message);
    if (updated) {
      await logMovement({
        inventoryId: inv.id,
        movementType: "deduct",
        quantityDelta: -quantity,
        balanceAfter: updated.quantity_on_hand,
        referenceType: "order",
        referenceId,
        note: `Deducted ${quantity} units upon confirmation ${referenceId}`,
        createdBy: actor,
      });
      return {
        variant_id: updated.variant_id,
        quantity_on_hand: updated.quantity_on_hand,
        quantity_reserved: updated.quantity_reserved,
        available: Math.max(0, updated.quantity_on_hand - updated.quantity_reserved),
      };
    }
  }
  throw new Error("Concurrent inventory deduction conflict; please retry.");
}

export async function releaseReservation(
  variantId: number,
  quantity: number,
  referenceId: string,
  actor = "order_release"
): Promise<InventorySnapshot> {
  const db = getSupabaseAdmin();

  const { data: rpcData, error: rpcErr } = await db.rpc("azrance_release_inventory", {
    p_variant_id: variantId,
    p_qty: quantity,
    p_reference_id: referenceId,
    p_actor: actor,
  });

  if (!rpcErr && rpcData) {
    return rpcData as InventorySnapshot;
  }
  if (rpcErr && !isMissingRpcError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const inv = await fetchInventoryRow(variantId);
    const releaseQty = Math.min(inv.quantity_reserved, Math.max(0, quantity));
    const nextReserved = Math.max(0, inv.quantity_reserved - releaseQty);

    const { data: updated, error: updErr } = await db
      .from("inventory")
      .update({ quantity_reserved: nextReserved, updated_at: new Date().toISOString() })
      .eq("id", inv.id)
      .eq("quantity_reserved", inv.quantity_reserved)
      .select("id, variant_id, quantity_on_hand, quantity_reserved")
      .maybeSingle();

    if (updErr) throw new Error(updErr.message);
    if (updated) {
      const avail = Math.max(0, updated.quantity_on_hand - updated.quantity_reserved);
      await logMovement({
        inventoryId: inv.id,
        movementType: "release",
        quantityDelta: releaseQty,
        balanceAfter: avail,
        referenceType: "order",
        referenceId,
        note: `Released ${releaseQty} reserved units for ${referenceId}`,
        createdBy: actor,
      });
      return {
        variant_id: updated.variant_id,
        quantity_on_hand: updated.quantity_on_hand,
        quantity_reserved: updated.quantity_reserved,
        available: avail,
      };
    }
  }
  throw new Error("Concurrent reservation release conflict");
}

export async function restoreStock(
  variantId: number,
  quantity: number,
  referenceId: string,
  reason = "Order cancelled",
  actor = "system"
): Promise<InventorySnapshot> {
  if (quantity <= 0) throw new Error("Quantity must be positive");
  const db = getSupabaseAdmin();

  const { data: rpcData, error: rpcErr } = await db.rpc("azrance_restore_inventory", {
    p_variant_id: variantId,
    p_qty: quantity,
    p_reference_id: referenceId,
    p_reason: reason,
    p_actor: actor,
  });

  if (!rpcErr && rpcData) {
    return rpcData as InventorySnapshot;
  }
  if (rpcErr && !isMissingRpcError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const inv = await fetchInventoryRow(variantId);
    const nextOnHand = inv.quantity_on_hand + quantity;

    const { data: updated, error: updErr } = await db
      .from("inventory")
      .update({ quantity_on_hand: nextOnHand, updated_at: new Date().toISOString() })
      .eq("id", inv.id)
      .eq("quantity_on_hand", inv.quantity_on_hand)
      .select("id, variant_id, quantity_on_hand, quantity_reserved")
      .maybeSingle();

    if (updErr) throw new Error(updErr.message);
    if (updated) {
      await logMovement({
        inventoryId: inv.id,
        movementType: "restore",
        quantityDelta: quantity,
        balanceAfter: updated.quantity_on_hand,
        referenceType: "order",
        referenceId,
        note: `${reason} (${referenceId})`,
        createdBy: actor,
      });
      return {
        variant_id: updated.variant_id,
        quantity_on_hand: updated.quantity_on_hand,
        quantity_reserved: updated.quantity_reserved,
        available: Math.max(0, updated.quantity_on_hand - updated.quantity_reserved),
      };
    }
  }
  throw new Error("Concurrent stock restore conflict");
}

export async function manualAdjustStock(
  variantId: number,
  delta: number,
  note: string,
  actor: string,
  lowStockThreshold?: number
): Promise<InventorySnapshot> {
  const db = getSupabaseAdmin();

  const { data: rpcData, error: rpcErr } = await db.rpc("azrance_adjust_inventory", {
    p_variant_id: variantId,
    p_delta: delta,
    p_note: note,
    p_actor: actor,
    p_low_stock_threshold: lowStockThreshold ?? null,
  });

  if (!rpcErr && rpcData) {
    return rpcData as InventorySnapshot;
  }
  if (rpcErr && !isMissingRpcError(rpcErr)) {
    throw new Error(rpcErr.message);
  }

  for (let attempt = 0; attempt < 5; attempt++) {
    const inv = await fetchInventoryRow(variantId);
    const newQty = inv.quantity_on_hand + delta;
    if (newQty < inv.quantity_reserved) {
      throw new Error(`Cannot reduce on-hand stock below currently reserved quantity (${inv.quantity_reserved})`);
    }
    const patch: Record<string, unknown> = {
      quantity_on_hand: newQty,
      updated_at: new Date().toISOString(),
    };
    if (lowStockThreshold !== undefined && lowStockThreshold >= 0) {
      patch.low_stock_threshold = lowStockThreshold;
    }

    const { data: updated, error: updErr } = await db
      .from("inventory")
      .update(patch)
      .eq("id", inv.id)
      .eq("quantity_on_hand", inv.quantity_on_hand)
      .select("id, variant_id, quantity_on_hand, quantity_reserved, low_stock_threshold")
      .maybeSingle();

    if (updErr) throw new Error(updErr.message);
    if (updated) {
      await logMovement({
        inventoryId: inv.id,
        movementType: "manual_adjustment",
        quantityDelta: delta,
        balanceAfter: updated.quantity_on_hand,
        referenceType: "admin",
        referenceId: actor,
        note: note || "Manual admin adjustment",
        createdBy: actor,
      });
      return {
        variant_id: updated.variant_id,
        quantity_on_hand: updated.quantity_on_hand,
        quantity_reserved: updated.quantity_reserved,
        low_stock_threshold: updated.low_stock_threshold,
        available: Math.max(0, updated.quantity_on_hand - updated.quantity_reserved),
      };
    }
  }
  throw new Error("Concurrent stock adjustment conflict");
}

export async function expireStaleReservations(expiryMinutes?: number): Promise<number> {
  const commerce = getCommerceConfig();
  const mins = expiryMinutes ?? commerce.reservationExpiryMinutes;
  const db = getSupabaseAdmin();

  const { data: rpcCount, error: rpcErr } = await db.rpc("azrance_expire_reservations", {
    p_expiry_minutes: mins,
  });

  if (!rpcErr && typeof rpcCount === "number") {
    return rpcCount;
  }

  // Fallback for pre-RPC databases
  const cutoffIso = new Date(Date.now() - mins * 60_000).toISOString();
  const { data: staleOrders } = await db
    .from("orders")
    .select("id, order_number, order_status, payment_status, shipping_status, order_items(variant_id, quantity)")
    .eq("stock_reserved", true)
    .eq("stock_deducted", false)
    .in("order_status", ["Pending Payment", "Payment Failed"])
    .lt("created_at", cutoffIso)
    .limit(50);

  let releasedCount = 0;
  for (const ord of staleOrders ?? []) {
    const items = (ord.order_items ?? []) as Array<{ variant_id: number | null; quantity: number }>;
    for (const item of items) {
      if (item.variant_id) {
        await releaseReservation(item.variant_id, item.quantity, ord.order_number, "reservation_expiry");
      }
    }
    const nextOrderStatus = ord.order_status === "Pending Payment" ? "Cancelled" : ord.order_status;
    const nextPayStatus = ord.payment_status === "pending" ? "expired" : ord.payment_status;

    await db
      .from("orders")
      .update({
        stock_reserved: false,
        order_status: nextOrderStatus,
        payment_status: nextPayStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", ord.id)
      .eq("stock_reserved", true);

    await db.from("order_status_history").insert({
      order_id: ord.id,
      order_status: nextOrderStatus,
      payment_status: nextPayStatus,
      shipping_status: ord.shipping_status,
      note: "Inventory reservation expired automatically due to incomplete payment.",
      actor: "system:reservation_expiry",
    });

    releasedCount += 1;
  }

  return releasedCount;
}
