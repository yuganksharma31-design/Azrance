import "server-only";
import crypto from "node:crypto";
import { getShiprocketConfig } from "../env";

let cachedToken: { token: string; expiresAt: number } | null = null;

export function getShiprocketMode() {
  return getShiprocketConfig().mode;
}

export function verifyShiprocketWebhookToken(headerToken: string): boolean {
  const shiprocket = getShiprocketConfig();
  if (!shiprocket.webhookToken) {
    // Allow when no webhook token is configured ONLY in mock mode
    return shiprocket.mode === "mock";
  }
  if (!headerToken) return false;
  const a = Buffer.from(shiprocket.webhookToken, "utf8");
  const b = Buffer.from(headerToken, "utf8");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

async function authenticateShiprocket(forceRefresh = false): Promise<string> {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return `mock_${crypto.randomBytes(8).toString("hex")}`;
  }

  if (!forceRefresh && cachedToken && Date.now() < cachedToken.expiresAt) {
    return cachedToken.token;
  }

  const res = await fetch(`${shiprocket.baseUrl}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      email: shiprocket.email,
      password: shiprocket.password,
    }),
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Shiprocket auth failed (${res.status}): ${errText}`);
  }
  const data = await res.json();
  cachedToken = {
    token: data.token,
    expiresAt: Date.now() + 9 * 24 * 60 * 60 * 1000,
  };
  return data.token;
}

async function srRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const shiprocket = getShiprocketConfig();
  let token = await authenticateShiprocket(false);

  const doFetch = (tok: string) =>
    fetch(`${shiprocket.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${tok}`,
        "Content-Type": "application/json",
        ...(init.headers || {}),
      },
    });

  let res = await doFetch(token);
  if (res.status === 401) {
    token = await authenticateShiprocket(true);
    res = await doFetch(token);
  }
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Shiprocket API ${path} failed (${res.status}): ${errText}`);
  }
  return res.json();
}

export interface RawCourier {
  courier_company_id: number;
  courier_name: string;
  rate: number;
  cod_charges: number;
  estimated_delivery_days: string;
  etd: string | null;
  is_surface: boolean;
  cod: number;
  rating: number;
  dg_eligible?: boolean;
}

export function filterPerfumeEligibleCouriers(
  couriers: Array<Record<string, unknown>>,
  containsAlcohol = true
): RawCourier[] {
  const shiprocket = getShiprocketConfig();
  const allowedLower = shiprocket.allowedDgCouriers.map((c) => c.toLowerCase());

  const out: RawCourier[] = [];
  for (const c of couriers) {
    const name = String(c.courier_name || "").trim();
    const isSurface = Boolean(c.is_surface) || name.toLowerCase().includes("surface");
    const allowlisted = allowedLower.some((allow) => name.toLowerCase().includes(allow));

    if (!containsAlcohol || isSurface || allowlisted) {
      out.push({
        courier_company_id: Number(c.courier_company_id),
        courier_name: name,
        rate: Number(c.rate ?? 79),
        cod_charges: Number(c.cod_charges ?? 0),
        estimated_delivery_days: String(c.estimated_delivery_days ?? "3-5 days"),
        etd: c.etd ? String(c.etd) : null,
        is_surface: isSurface,
        cod: Number(c.cod ?? 0),
        rating: Number(c.rating ?? 4.5),
        dg_eligible: true,
      });
    }
  }
  return out;
}

export async function checkServiceability(params: {
  deliveryPincode: string;
  weightKg?: number;
  cod?: boolean;
  containsAlcohol?: boolean;
}) {
  const shiprocket = getShiprocketConfig();
  const pin = (params.deliveryPincode || "").trim();
  const containsAlcohol = params.containsAlcohol ?? true;
  const cod = Boolean(params.cod);
  const weightKg = Math.max(0.25, params.weightKg ?? 0.3);

  if (!/^\d{6}$/.test(pin)) {
    return {
      serviceable: false,
      cod_available: false,
      reason: "Please enter a valid 6-digit Indian pincode.",
      couriers: [] as RawCourier[],
      mode: shiprocket.mode,
    };
  }

  if (shiprocket.mode === "mock") {
    if (pin.startsWith("000") || pin.startsWith("999")) {
      return {
        serviceable: false,
        cod_available: false,
        reason: `Pincode ${pin} is currently unserviceable by DG-approved perfume couriers.`,
        couriers: [] as RawCourier[],
        mode: "mock" as const,
      };
    }

    const codOk = !pin.startsWith("79") && !pin.startsWith("194");
    const etd4 = new Date(Date.now() + 4 * 86400_000).toISOString().slice(0, 10);
    const etd3 = new Date(Date.now() + 3 * 86400_000).toISOString().slice(0, 10);
    const etd2 = new Date(Date.now() + 2 * 86400_000).toISOString().slice(0, 10);

    const raw = [
      {
        courier_company_id: 101,
        courier_name: "Delhivery Surface",
        rate: 69,
        cod_charges: cod ? 35 : 0,
        estimated_delivery_days: "3-5 days",
        etd: etd4,
        is_surface: true,
        cod: codOk ? 1 : 0,
        rating: 4.6,
      },
      {
        courier_company_id: 102,
        courier_name: "Blue Dart Surface",
        rate: 89,
        cod_charges: cod ? 40 : 0,
        estimated_delivery_days: "2-4 days",
        etd: etd3,
        is_surface: true,
        cod: codOk ? 1 : 0,
        rating: 4.8,
      },
      {
        courier_company_id: 103,
        courier_name: "Air Express Cargo",
        rate: 149,
        cod_charges: 0,
        estimated_delivery_days: "1-2 days",
        etd: etd2,
        is_surface: false,
        cod: 0,
        rating: 4.5,
      },
    ];
    let eligible = filterPerfumeEligibleCouriers(raw, containsAlcohol);
    if (cod) {
      eligible = eligible.filter((c) => c.cod === 1);
    }
    return {
      serviceable: eligible.length > 0,
      cod_available: codOk,
      pickup_pincode: shiprocket.pickupPincode,
      delivery_pincode: pin,
      dg_policy_applied: containsAlcohol,
      couriers: eligible,
      mode: "mock" as const,
    };
  }

  const query = new URLSearchParams({
    pickup_postcode: shiprocket.pickupPincode,
    delivery_postcode: pin,
    weight: String(weightKg),
    cod: cod ? "1" : "0",
  });
  const data = await srRequest<{ data?: { available_courier_companies?: Array<Record<string, unknown>> } }>(
    `/courier/serviceability/?${query.toString()}`
  );
  const available = data.data?.available_courier_companies ?? [];
  const eligible = filterPerfumeEligibleCouriers(available, containsAlcohol);
  const codOk = eligible.some((c) => c.cod === 1);

  return {
    serviceable: eligible.length > 0,
    cod_available: codOk,
    pickup_pincode: shiprocket.pickupPincode,
    delivery_pincode: pin,
    dg_policy_applied: containsAlcohol,
    couriers: eligible,
    mode: shiprocket.mode,
  };
}

export async function findShiprocketOrderByNumber(orderNumber: string) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") return null;

  try {
    const res = await srRequest<{ data?: Array<Record<string, unknown>> }>(
      `/orders?search=${encodeURIComponent(orderNumber)}`
    );
    const list = res.data ?? [];
    const match = list.find(
      (o) =>
        String(o.channel_order_id || "").trim() === orderNumber ||
        String(o.id || "").trim() === orderNumber
    );
    if (!match) return null;
    const shipments = Array.isArray(match.shipments)
      ? (match.shipments as Array<Record<string, unknown>>)
      : [];
    const firstShip = shipments[0] ?? {};
    return {
      order_id: match.id ? String(match.id) : "",
      shipment_id: firstShip.id ? String(firstShip.id) : "",
      status: match.status ? String(match.status) : "NEW",
      awb_code: firstShip.awb ? String(firstShip.awb) : null,
      courier_name: firstShip.courier ? String(firstShip.courier) : null,
      raw: match,
    };
  } catch {
    return null;
  }
}

export interface ShiprocketPickupAddress {
  id: number;
  pickup_location: string;
  pin_code: string;
  status: number;
  phone_verified: number;
  is_primary_location?: number;
}

export async function getPickupLocations(): Promise<ShiprocketPickupAddress[]> {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") return [];
  try {
    const res = await srRequest<{ data?: { shipping_address?: Array<Record<string, unknown>> } }>(
      "/settings/company/pickup"
    );
    const list = res.data?.shipping_address ?? [];
    return list
      .map((a) => ({
        id: Number(a.id ?? 0),
        pickup_location: String(a.pickup_location || "").trim(),
        pin_code: String(a.pin_code || "").trim(),
        status: Number(a.status ?? 0),
        phone_verified: Number(a.phone_verified ?? 0),
        is_primary_location: Number(a.is_primary_location ?? 0),
      }))
      .filter((a) => Boolean(a.pickup_location));
  } catch {
    return [];
  }
}

function extractAdhocIds(res: Record<string, unknown>) {
  const payloadObj =
    res.payload && typeof res.payload === "object"
      ? (res.payload as Record<string, unknown>)
      : {};
  return {
    rawOrderId: res.order_id ?? payloadObj.order_id,
    rawShipId: res.shipment_id ?? payloadObj.shipment_id,
  };
}

export async function createAdhocOrder(orderPayload: Record<string, unknown>) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return {
      order_id: `SR_ORD_${crypto.randomInt(100000, 999999)}`,
      shipment_id: `SR_SHP_${crypto.randomInt(100000, 999999)}`,
      status: "NEW",
      mode: "mock",
    };
  }

  const orderNumber = String(orderPayload.order_id || "").trim();
  let res = await srRequest<Record<string, unknown>>("/orders/create/adhoc", {
    method: "POST",
    body: JSON.stringify(orderPayload),
  });

  let { rawOrderId, rawShipId } = extractAdhocIds(res);
  if (rawOrderId && rawShipId) {
    return {
      ...res,
      order_id: String(rawOrderId),
      shipment_id: String(rawShipId),
      mode: shiprocket.mode,
    };
  }

  // If pickup_location nickname didn't match Shiprocket's exact nickname, resolve from Shiprocket pickup list
  const msgLower = String(res.message || "").toLowerCase();
  if (msgLower.includes("pickup location")) {
    const addresses = await getPickupLocations();
    const active = addresses.filter((a) => a.status === 1 && a.phone_verified === 1);
    const candidates = active.length > 0 ? active : addresses;

    const match =
      candidates.find(
        (a) => a.pickup_location.toLowerCase() === shiprocket.pickupLocation.toLowerCase()
      ) ||
      candidates.find((a) => a.pin_code === shiprocket.pickupPincode) ||
      candidates.find((a) => a.is_primary_location === 1) ||
      (candidates.length === 1 ? candidates[0] : undefined);

    if (match && match.pickup_location !== String(orderPayload.pickup_location || "")) {
      res = await srRequest<Record<string, unknown>>("/orders/create/adhoc", {
        method: "POST",
        body: JSON.stringify({ ...orderPayload, pickup_location: match.pickup_location }),
      });
      ({ rawOrderId, rawShipId } = extractAdhocIds(res));
      if (rawOrderId && rawShipId) {
        return {
          ...res,
          order_id: String(rawOrderId),
          shipment_id: String(rawShipId),
          resolved_pickup_location: match.pickup_location,
          mode: shiprocket.mode,
        };
      }
    }

    if (addresses.length === 0) {
      throw new Error(
        "No pickup address exists in your Shiprocket account yet. Go to Shiprocket → Settings → Pickup Addresses, add your warehouse address, and verify its phone OTP."
      );
    }

    const availableList = addresses
      .map(
        (a) =>
          `"${a.pickup_location}" (${a.pin_code}, ${
            a.status === 1 && a.phone_verified === 1 ? "Verified" : "Unverified/Inactive"
          })`
      )
      .join(", ");
    throw new Error(
      `Shiprocket pickup location mismatch (configured="${shiprocket.pickupLocation}"). Available in Shiprocket: ${availableList}`
    );
  }

  // Shiprocket sometimes returns 200 without shipment_id when an order already exists
  if (orderNumber) {
    const existing = await findShiprocketOrderByNumber(orderNumber);
    if (existing?.order_id && existing?.shipment_id) {
      return {
        ...res,
        order_id: existing.order_id,
        shipment_id: existing.shipment_id,
        status: existing.status,
        reused_existing: true,
        mode: shiprocket.mode,
      };
    }
  }

  const detail =
    res.message || res.error || (res.errors ? JSON.stringify(res.errors) : JSON.stringify(res));
  throw new Error(
    `Shiprocket did not return a shipment_id from /orders/create/adhoc (pickup_location="${shiprocket.pickupLocation}"): ${String(detail)}`
  );
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function assignAwb(shipmentId: string, courierId?: number | null) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    const cid = courierId || 101;
    return {
      awb_assign_status: 1,
      response: {
        data: {
          awb_code: `AZR${crypto.randomInt(10000000, 99999999)}`,
          courier_company_id: cid,
          courier_name: cid === 101 ? "Delhivery Surface" : "Blue Dart Surface",
        },
      },
      mode: "mock",
    };
  }

  const cleanShipId = String(shipmentId || "").trim();
  if (!cleanShipId || cleanShipId === "undefined" || cleanShipId === "null") {
    throw new Error("Cannot assign AWB: missing Shiprocket shipment_id");
  }

  const numericShipId = /^\d+$/.test(cleanShipId) ? Number(cleanShipId) : cleanShipId;
  const payload: Record<string, unknown> = { shipment_id: numericShipId };
  if (courierId) payload.courier_id = Number(courierId);

  let lastErr: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) await sleep(1500 * attempt);
    try {
      const res = await srRequest<Record<string, unknown>>("/courier/assign/awb", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      if (Number(res.awb_assign_status) === 0 && payload.courier_id) {
        // Retry once without pinned courier_id so Shiprocket picks the best eligible courier
        const fallbackPayload = { shipment_id: numericShipId };
        return await srRequest<Record<string, unknown>>("/courier/assign/awb", {
          method: "POST",
          body: JSON.stringify(fallbackPayload),
        });
      }
      return res;
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : "";
      if (msg.includes("404") || msg.toLowerCase().includes("shipment not found")) {
        continue;
      }
      // If a pinned courier_id was rejected (e.g. not eligible/active), retry once letting Shiprocket auto-select
      if (payload.courier_id && attempt === 0) {
        delete payload.courier_id;
        continue;
      }
      throw err;
    }
  }
  throw lastErr instanceof Error ? lastErr : new Error("Shiprocket AWB assignment failed");
}

export async function generateLabel(shipmentId: string) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return {
      label_created: 1,
      label_url: `https://mock-shiprocket.azrance.local/labels/${shipmentId}.pdf`,
      mode: "mock",
    };
  }
  return srRequest<Record<string, unknown>>("/courier/generate/label", {
    method: "POST",
    body: JSON.stringify({ shipment_id: [Number(shipmentId)] }),
  });
}

export async function generateInvoice(shiprocketOrderId: string) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return {
      is_invoice_created: true,
      invoice_url: `https://mock-shiprocket.azrance.local/invoices/${shiprocketOrderId}.pdf`,
      mode: "mock",
    };
  }
  return srRequest<Record<string, unknown>>("/orders/print/invoice", {
    method: "POST",
    body: JSON.stringify({ ids: [Number(shiprocketOrderId)] }),
  });
}

export async function schedulePickup(shipmentId: string) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    const pickupDate = new Date(Date.now() + 86400_000).toISOString().slice(0, 10);
    return {
      pickup_status: 1,
      response: { pickup_scheduled_date: pickupDate, status: "Pickup Scheduled" },
      mode: "mock",
    };
  }
  return srRequest<Record<string, unknown>>("/courier/generate/pickup", {
    method: "POST",
    body: JSON.stringify({ shipment_id: [Number(shipmentId)] }),
  });
}

export async function trackByAwb(awbCode: string) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    const now = new Date();
    const earlier = new Date(now.getTime() - 6 * 3600_000);
    const fmt = (d: Date) => d.toISOString().replace("T", " ").slice(0, 19);
    return {
      tracking_data: {
        track_status: 1,
        shipment_status: 6,
        track_url: `https://shiprocket.co/tracking/${awbCode}`,
        shipment_track_activities: [
          {
            date: fmt(now),
            status: "In Transit",
            activity: "Dispatched from Mumbai Malad West Hub (Surface DG Lane)",
            location: "Mumbai, MH",
          },
          {
            date: fmt(earlier),
            status: "Picked Up",
            activity: "Shipment picked up from AZRANCE Malad West Warehouse",
            location: "Malad West, Mumbai",
          },
        ],
      },
      mode: "mock",
    };
  }
  return srRequest<Record<string, unknown>>(`/courier/track/awb/${encodeURIComponent(awbCode)}`);
}

export async function cancelShipment(awbs: string[]) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return { status: 200, message: "Shipment cancelled in mock mode", awbs, mode: "mock" };
  }
  return srRequest<Record<string, unknown>>("/orders/cancel/shipment/awbs", {
    method: "POST",
    body: JSON.stringify({ awbs }),
  });
}

export async function createReturnOrder(payload: Record<string, unknown>) {
  const shiprocket = getShiprocketConfig();
  if (shiprocket.mode === "mock") {
    return {
      order_id: `SR_RET_${crypto.randomInt(100000, 999999)}`,
      shipment_id: `SR_RSHP_${crypto.randomInt(100000, 999999)}`,
      status: "RETURN_PICKUP_SCHEDULED",
      mode: "mock",
    };
  }
  return srRequest<Record<string, unknown>>("/orders/create/return", {
    method: "POST",
    body: JSON.stringify(payload),
  });
}
