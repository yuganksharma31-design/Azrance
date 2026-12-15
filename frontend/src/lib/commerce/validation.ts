export function sanitizeText(value: unknown, maxLen = 2000): string {
  if (typeof value !== "string") return "";
  return value.replace(/[<>]/g, "").trim().slice(0, maxLen);
}

export function cleanEmail(value: unknown): string {
  return typeof value === "string" ? value.trim().toLowerCase() : "";
}

export function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isValidIndianPincode(pincode: string): boolean {
  return /^\d{6}$/.test(pincode.trim());
}

export function cleanPhoneDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

export function isValidPhone(phone: string): boolean {
  const digits = cleanPhoneDigits(phone);
  return digits.length >= 10 && digits.length <= 13;
}

export const ORDER_STATUSES = [
  "Pending Payment",
  "Authorized",
  "Confirmed",
  "Processing",
  "Ready to Ship",
  "Pickup Scheduled",
  "Shipped",
  "In Transit",
  "Out for Delivery",
  "Delivered",
  "Cancellation Requested",
  "Cancelled",
  "Return Requested",
  "Returned",
  "Refunded",
  "Payment Failed",
  "RTO Initiated",
  "RTO Delivered",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

// State transition allowlist to prevent arbitrary inconsistent status changes
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  "Pending Payment": ["Authorized", "Confirmed", "Payment Failed", "Cancelled"],
  Authorized: ["Confirmed", "Payment Failed", "Cancelled"],
  "Payment Failed": ["Pending Payment", "Authorized", "Confirmed", "Cancelled"],
  Confirmed: ["Processing", "Ready to Ship", "Pickup Scheduled", "Cancellation Requested", "Cancelled"],
  Processing: ["Ready to Ship", "Pickup Scheduled", "Shipped", "Cancellation Requested", "Cancelled"],
  "Ready to Ship": ["Pickup Scheduled", "Shipped", "Cancellation Requested", "Cancelled"],
  "Pickup Scheduled": ["Shipped", "In Transit", "Cancellation Requested", "Cancelled"],
  Shipped: ["In Transit", "Out for Delivery", "Delivered", "RTO Initiated"],
  "In Transit": ["Out for Delivery", "Delivered", "RTO Initiated"],
  "Out for Delivery": ["Delivered", "RTO Initiated"],
  Delivered: ["Return Requested", "Refunded"],
  "Cancellation Requested": ["Cancelled", "Processing", "Confirmed"],
  "Return Requested": ["Returned", "Delivered", "Refunded"],
  Returned: ["Refunded"],
  "RTO Initiated": ["RTO Delivered", "Cancelled"],
  "RTO Delivered": ["Refunded", "Cancelled"],
  Cancelled: ["Refunded"],
  Refunded: [],
};

export function canTransitionOrderStatus(from: string, to: string): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_TRANSITIONS[from];
  if (!allowed) return true;
  return allowed.includes(to);
}

export interface RiskAssessment {
  level: "low" | "medium" | "high";
  flags: string[];
}

export function assessOrderRisk(params: {
  paymentMethod: string;
  totalAmount: number;
  itemCount: number;
  pincode: string;
  priorCustomerOrdersCount: number;
  priorCodFailures?: number;
}): RiskAssessment {
  const flags: string[] = [];

  if (params.paymentMethod === "cod" && params.totalAmount >= 5000) {
    flags.push("High-value COD order (>= ₹5,000)");
  }
  if (params.itemCount >= 6) {
    flags.push(`Large unit quantity (${params.itemCount} bottles)`);
  }
  if (params.paymentMethod === "cod" && params.priorCustomerOrdersCount === 0 && params.totalAmount >= 3000) {
    flags.push("First-time customer high COD value");
  }
  if ((params.priorCodFailures ?? 0) > 0) {
    flags.push(`Customer has ${params.priorCodFailures} prior failed/cancelled order(s)`);
  }
  if (params.pincode.startsWith("000") || params.pincode.startsWith("999")) {
    flags.push("Suspicious pincode prefix");
  }

  const level: "low" | "medium" | "high" =
    flags.length >= 2 ? "high" : flags.length === 1 ? "medium" : "low";
  return { level, flags };
}

// Simple in-memory sliding-window rate limiter per serverless instance (defense-in-depth)
const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key);
  if (!bucket || now > bucket.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (bucket.count >= maxRequests) {
    return false;
  }
  bucket.count += 1;
  return true;
}
