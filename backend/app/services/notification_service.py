from email.message import EmailMessage
import smtplib
import secrets
from typing import Optional
import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.logging import logger
from app.models import Notification, Order


EMAIL_TEMPLATES = {
    "order_confirmation": ("AZRANCE — Order Confirmed ({order_number})", "Thank you for your order {order_number}. Total: Rs. {total}. Our Mumbai atelier is preparing your fragrance."),
    "payment_success": ("AZRANCE — Payment Received ({order_number})", "Your payment for order {order_number} (Rs. {total}) has been verified."),
    "payment_failure": ("AZRANCE — Payment Failed ({order_number})", "Your payment attempt for order {order_number} could not be completed. You may retry securely from your order page."),
    "order_processing": ("AZRANCE — Order Processing ({order_number})", "Your order {order_number} is now being packed in signature AZRANCE presentation."),
    "shipment_created": ("AZRANCE — Shipment Created ({order_number})", "Shipment created for order {order_number}. AWB: {awb}. Courier: {courier}."),
    "order_shipped": ("AZRANCE — Dispatched ({order_number})", "Your AZRANCE order {order_number} has been picked up and is on its way. Track: {tracking_url}"),
    "tracking_update": ("AZRANCE — Tracking Update ({order_number})", "Order {order_number} status update: {status}. Track: {tracking_url}"),
    "out_for_delivery": ("AZRANCE — Out for Delivery ({order_number})", "Your AZRANCE fragrance ({order_number}) is out for delivery today."),
    "delivered": ("AZRANCE — Delivered ({order_number})", "Order {order_number} has been delivered. Some fragrances are worn. Some are remembered."),
    "cancelled": ("AZRANCE — Order Cancelled ({order_number})", "Order {order_number} has been cancelled as requested."),
    "refund_initiated": ("AZRANCE — Refund Initiated ({order_number})", "A refund of Rs. {refund_amount} has been initiated for order {order_number}. Please allow 10-15 business days."),
    "refund_completed": ("AZRANCE — Refund Completed ({order_number})", "Your refund of Rs. {refund_amount} for order {order_number} has been processed."),
}


class NotificationService:
    def __init__(self) -> None:
        self.settings = get_settings()

    async def send_email(
        self,
        session: AsyncSession,
        order: Optional[Order],
        recipient: str,
        event_type: str,
        context: dict,
    ) -> Notification:
        subject_tpl, body_tpl = EMAIL_TEMPLATES.get(
            event_type,
            ("AZRANCE Update ({order_number})", "Order {order_number} update."),
        )
        subject = subject_tpl.format(**context)
        body = body_tpl.format(**context)

        notif = Notification(
            order_id=order.id if order else None,
            channel="email",
            event_type=event_type,
            recipient=recipient,
            subject=subject,
            body_preview=body,
            template_name=event_type,
            status="queued",
        )
        session.add(notif)
        await session.flush()

        if self.settings.INTEGRATION_MODE == "mock" or not self.settings.EMAIL_USERNAME or not self.settings.EMAIL_PASSWORD:
            notif.status = "mock_sent"
            notif.provider_message_id = f"mock_email_{secrets.token_hex(6)}"
            await session.flush()
            return notif

        try:
            msg = EmailMessage()
            msg["Subject"] = subject
            msg["From"] = f"{self.settings.EMAIL_FROM_NAME} <{self.settings.EMAIL_FROM_ADDRESS}>"
            msg["To"] = recipient
            msg.set_content(body)
            with smtplib.SMTP(self.settings.EMAIL_HOST, self.settings.EMAIL_PORT, timeout=15) as server:
                if self.settings.EMAIL_USE_TLS:
                    server.starttls()
                server.login(self.settings.EMAIL_USERNAME, self.settings.EMAIL_PASSWORD)
                server.send_message(msg)
            notif.status = "sent"
            notif.provider_message_id = f"smtp_{secrets.token_hex(6)}"
        except Exception as exc:
            logger.warning("Email send failed for %s: %s", recipient, exc)
            notif.status = "failed"
            notif.error_message = str(exc)

        await session.flush()
        return notif

    async def send_whatsapp(
        self,
        session: AsyncSession,
        order: Optional[Order],
        phone: str,
        event_type: str,
        has_consent: bool,
        template_params: list[str],
    ) -> Notification:
        template_name = (
            self.settings.WHATSAPP_ORDER_TEMPLATE
            if event_type in ("order_confirmation", "payment_success")
            else self.settings.WHATSAPP_SHIPPING_TEMPLATE
        )
        preview = f"[{template_name}] params={template_params}"
        notif = Notification(
            order_id=order.id if order else None,
            channel="whatsapp",
            event_type=event_type,
            recipient=phone,
            subject=None,
            body_preview=preview,
            template_name=template_name,
            status="queued",
        )
        session.add(notif)
        await session.flush()

        if not has_consent:
            notif.status = "skipped_no_consent"
            await session.flush()
            return notif

        if (
            self.settings.INTEGRATION_MODE == "mock"
            or not self.settings.WHATSAPP_ACCESS_TOKEN
            or not self.settings.WHATSAPP_PHONE_NUMBER_ID
        ):
            notif.status = "mock_sent"
            notif.provider_message_id = f"mock_wa_{secrets.token_hex(6)}"
            await session.flush()
            return notif

        digits = "".join(ch for ch in phone if ch.isdigit())
        if len(digits) == 10:
            digits = f"91{digits}"

        url = (
            f"https://graph.facebook.com/{self.settings.WHATSAPP_API_VERSION}/"
            f"{self.settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
        )
        payload = {
            "messaging_product": "whatsapp",
            "to": digits,
            "type": "template",
            "template": {
                "name": template_name,
                "language": {"code": "en"},
                "components": [
                    {
                        "type": "body",
                        "parameters": [{"type": "text", "text": str(p)} for p in template_params],
                    }
                ],
            },
        }
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.post(
                    url,
                    headers={"Authorization": f"Bearer {self.settings.WHATSAPP_ACCESS_TOKEN}"},
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
                notif.status = "sent"
                notif.provider_message_id = data.get("messages", [{}])[0].get("id")
        except Exception as exc:
            logger.warning("WhatsApp send failed for %s: %s", phone, exc)
            notif.status = "failed"
            notif.error_message = str(exc)

        await session.flush()
        return notif

    async def dispatch_order_event(
        self,
        session: AsyncSession,
        order: Order,
        event_type: str,
        extra_context: Optional[dict] = None,
    ) -> None:
        ctx = {
            "order_number": order.order_number,
            "total": str(order.total_amount),
            "awb": extra_context.get("awb", "Pending") if extra_context else "Pending",
            "courier": extra_context.get("courier", order.selected_courier_name or "Surface Courier") if extra_context else (order.selected_courier_name or "Surface Courier"),
            "tracking_url": extra_context.get("tracking_url", f"{self.settings.effective_frontend_url}/orders/{order.order_number}") if extra_context else f"{self.settings.effective_frontend_url}/orders/{order.order_number}",
            "status": extra_context.get("status", order.order_status) if extra_context else order.order_status,
            "refund_amount": extra_context.get("refund_amount", str(order.total_amount)) if extra_context else str(order.total_amount),
        }
        await self.send_email(session, order, order.customer_email, event_type, ctx)
        if event_type in ("order_confirmation", "shipment_created", "order_shipped", "tracking_update", "out_for_delivery", "delivered"):
            await self.send_whatsapp(
                session,
                order,
                order.customer_phone,
                event_type,
                has_consent=order.whatsapp_opt_in,
                template_params=[order.customer_name, order.order_number, ctx["status"]],
            )


notification_service = NotificationService()
