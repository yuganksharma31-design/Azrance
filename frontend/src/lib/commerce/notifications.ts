import "server-only";
import crypto from "node:crypto";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { getEmailConfig, getSiteUrl, getWhatsappConfig } from "@/lib/env";

const EMAIL_TEMPLATES: Record<string, [string, string]> = {
  account_registration: [
    "Welcome to AZRANCE — Taha'if of Love",
    "Welcome {customer_name}. Your AZRANCE private member account is ready.",
  ],
  order_confirmation: [
    "AZRANCE — Order Confirmed ({order_number})",
    "Thank you for your order {order_number}. Total: Rs. {total}. Our Mumbai atelier is preparing your fragrance.",
  ],
  payment_success: [
    "AZRANCE — Payment Received ({order_number})",
    "Your payment for order {order_number} (Rs. {total}) has been verified.",
  ],
  payment_failure: [
    "AZRANCE — Payment Failed ({order_number})",
    "Your payment attempt for order {order_number} could not be completed. You may retry securely from your order page.",
  ],
  order_processing: [
    "AZRANCE — Order Processing ({order_number})",
    "Your order {order_number} is now being packed in signature AZRANCE presentation.",
  ],
  shipment_created: [
    "AZRANCE — Shipment Created ({order_number})",
    "Shipment created for order {order_number}. AWB: {awb}. Courier: {courier}. Track: {tracking_url}",
  ],
  order_shipped: [
    "AZRANCE — Dispatched ({order_number})",
    "Your AZRANCE order {order_number} has been picked up and is on its way. Track: {tracking_url}",
  ],
  tracking_update: [
    "AZRANCE — Tracking Update ({order_number})",
    "Order {order_number} status update: {status}. Track: {tracking_url}",
  ],
  out_for_delivery: [
    "AZRANCE — Out for Delivery ({order_number})",
    "Your AZRANCE fragrance ({order_number}) is out for delivery today.",
  ],
  delivered: [
    "AZRANCE — Delivered ({order_number})",
    "Order {order_number} has been delivered. Some fragrances are worn. Some are remembered.",
  ],
  cancelled: [
    "AZRANCE — Order Cancelled ({order_number})",
    "Order {order_number} has been cancelled as requested.",
  ],
  return_requested: [
    "AZRANCE — Return Request Received ({order_number})",
    "Return request {rma_number} for order {order_number} has been logged for review.",
  ],
  return_approved: [
    "AZRANCE — Return Approved ({order_number})",
    "Return {rma_number} for order {order_number} is approved. Reverse pickup has been scheduled.",
  ],
  refund_initiated: [
    "AZRANCE — Refund Initiated ({order_number})",
    "A refund of Rs. {refund_amount} has been initiated for order {order_number}. Please allow 10-15 business days.",
  ],
  refund_completed: [
    "AZRANCE — Refund Completed ({order_number})",
    "Your refund of Rs. {refund_amount} for order {order_number} has been processed.",
  ],
};

function interpolate(tpl: string, ctx: Record<string, string>): string {
  return tpl.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => ctx[k] ?? "");
}

export async function sendEmailNotification(params: {
  orderId?: number | null;
  recipient: string;
  eventType: string;
  context: Record<string, string>;
}) {
  const emailCfg = getEmailConfig();
  const db = getSupabaseAdmin();
  const [subjTpl, bodyTpl] = EMAIL_TEMPLATES[params.eventType] ?? [
    "AZRANCE Update ({order_number})",
    "Order {order_number} update.",
  ];
  const subject = interpolate(subjTpl, params.context);
  const body = interpolate(bodyTpl, params.context);

  const { data: notif } = await db
    .from("notifications")
    .insert({
      order_id: params.orderId ?? null,
      channel: "email",
      event_type: params.eventType,
      recipient: params.recipient,
      subject,
      body_preview: body,
      template_name: params.eventType,
      status: "queued",
    })
    .select("id")
    .single();

  const notifId = notif?.id;

  if (emailCfg.provider === "resend" && emailCfg.resendApiKey) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${emailCfg.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: `${emailCfg.fromName} <${emailCfg.fromAddress}>`,
          to: [params.recipient],
          subject,
          text: body,
        }),
      });
      if (!res.ok) {
        const errText = await res.text();
        if (notifId) {
          await db
            .from("notifications")
            .update({ status: "failed", error_message: errText })
            .eq("id", notifId);
        }
        return;
      }
      const data = await res.json();
      if (notifId) {
        await db
          .from("notifications")
          .update({ status: "sent", provider_message_id: data.id || `resend_${crypto.randomBytes(4).toString("hex")}` })
          .eq("id", notifId);
      }
      return;
    } catch (err) {
      if (notifId) {
        await db
          .from("notifications")
          .update({
            status: "failed",
            error_message: err instanceof Error ? err.message : "Email dispatch error",
          })
          .eq("id", notifId);
      }
      return;
    }
  }

  // Fallback when email provider credentials (RESEND_API_KEY) are not configured for serverless
  if (notifId) {
    await db
      .from("notifications")
      .update({
        status: "mock_sent",
        provider_message_id: `mock_email_${crypto.randomBytes(4).toString("hex")}`,
        error_message:
          emailCfg.provider === "smtp"
            ? "SMTP configured without RESEND_API_KEY; recorded in notification log (configure RESEND_API_KEY for Netlify serverless email)."
            : "Email provider not configured; logged in notifications table.",
      })
      .eq("id", notifId);
  }
}

export async function sendWhatsappNotification(params: {
  orderId?: number | null;
  phone: string;
  eventType: string;
  hasConsent: boolean;
  templateParams: string[];
}) {
  const waCfg = getWhatsappConfig();
  const db = getSupabaseAdmin();
  const templateName =
    params.eventType === "order_confirmation" || params.eventType === "payment_success"
      ? waCfg.orderTemplate
      : waCfg.shippingTemplate;

  const { data: notif } = await db
    .from("notifications")
    .insert({
      order_id: params.orderId ?? null,
      channel: "whatsapp",
      event_type: params.eventType,
      recipient: params.phone,
      subject: null,
      body_preview: `[${templateName}] params=${JSON.stringify(params.templateParams)}`,
      template_name: templateName,
      status: "queued",
    })
    .select("id")
    .single();

  const notifId = notif?.id;

  if (!params.hasConsent) {
    if (notifId) {
      await db.from("notifications").update({ status: "skipped_no_consent" }).eq("id", notifId);
    }
    return;
  }

  if (!waCfg.configured) {
    if (notifId) {
      await db
        .from("notifications")
        .update({
          status: "mock_sent",
          provider_message_id: `mock_wa_${crypto.randomBytes(4).toString("hex")}`,
        })
        .eq("id", notifId);
    }
    return;
  }

  let digits = params.phone.replace(/\D/g, "");
  if (digits.length === 10) digits = `91${digits}`;

  try {
    const url = `https://graph.facebook.com/${waCfg.apiVersion}/${waCfg.phoneNumberId}/messages`;
    const res = await fetch(url, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${waCfg.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: digits,
        type: "template",
        template: {
          name: templateName,
          language: { code: "en" },
          components: [
            {
              type: "body",
              parameters: params.templateParams.map((p) => ({ type: "text", text: String(p) })),
            },
          ],
        },
      }),
    });
    if (!res.ok) {
      const errText = await res.text();
      if (notifId) {
        await db
          .from("notifications")
          .update({ status: "failed", error_message: errText })
          .eq("id", notifId);
      }
      return;
    }
    const data = await res.json();
    if (notifId) {
      await db
        .from("notifications")
        .update({
          status: "sent",
          provider_message_id: data.messages?.[0]?.id || null,
        })
        .eq("id", notifId);
    }
  } catch (err) {
    if (notifId) {
      await db
        .from("notifications")
        .update({
          status: "failed",
          error_message: err instanceof Error ? err.message : "WhatsApp dispatch error",
        })
        .eq("id", notifId);
    }
  }
}

export async function dispatchOrderNotification(
  order: {
    id: number;
    order_number: string;
    customer_email: string;
    customer_phone: string;
    customer_name: string;
    whatsapp_opt_in?: boolean;
    total_amount: number | string;
    selected_courier_name?: string | null;
    order_status: string;
  },
  eventType: string,
  extra?: Record<string, string>
) {
  const siteUrl = getSiteUrl();
  const ctx: Record<string, string> = {
    order_number: order.order_number,
    customer_name: order.customer_name,
    total: String(order.total_amount),
    awb: extra?.awb || "Pending",
    courier: extra?.courier || order.selected_courier_name || "Surface Courier",
    tracking_url: extra?.tracking_url || `${siteUrl}/orders/${order.order_number}`,
    status: extra?.status || order.order_status,
    refund_amount: extra?.refund_amount || String(order.total_amount),
    rma_number: extra?.rma_number || "",
  };

  await sendEmailNotification({
    orderId: order.id,
    recipient: order.customer_email,
    eventType,
    context: ctx,
  });

  if (
    [
      "order_confirmation",
      "shipment_created",
      "order_shipped",
      "tracking_update",
      "out_for_delivery",
      "delivered",
    ].includes(eventType)
  ) {
    await sendWhatsappNotification({
      orderId: order.id,
      phone: order.customer_phone,
      eventType,
      hasConsent: Boolean(order.whatsapp_opt_in),
      templateParams: [order.customer_name, order.order_number, ctx.status],
    });
  }
}
