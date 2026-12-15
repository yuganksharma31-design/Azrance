import hashlib
import hmac
import json
import secrets
from decimal import Decimal
from typing import Any, Dict, Optional
import httpx

from app.core.config import get_settings
from app.core.logging import logger


class RazorpayService:
    """Official Razorpay API v1 integration supporting mock, sandbox (test keys), and production modes."""

    BASE_URL = "https://api.razorpay.com/v1"

    def __init__(self) -> None:
        self.settings = get_settings()

    @property
    def mode(self) -> str:
        if self.settings.INTEGRATION_MODE == "mock":
            return "mock"
        if not self.settings.RAZORPAY_KEY_ID or not self.settings.RAZORPAY_KEY_SECRET:
            return "mock"
        if self.settings.RAZORPAY_KEY_ID.startswith("rzp_test_"):
            return "sandbox"
        return self.settings.INTEGRATION_MODE

    def _auth(self) -> tuple[str, str]:
        return (self.settings.RAZORPAY_KEY_ID, self.settings.RAZORPAY_KEY_SECRET)

    async def create_order(
        self,
        amount_inr: Decimal,
        receipt: str,
        notes: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        amount_paise = int((amount_inr * 100).quantize(Decimal("1")))
        if self.mode == "mock":
            return {
                "id": f"order_mock_{secrets.token_hex(8)}",
                "entity": "order",
                "amount": amount_paise,
                "amount_paid": 0,
                "amount_due": amount_paise,
                "currency": "INR",
                "receipt": receipt,
                "status": "created",
                "notes": notes or {},
                "mode": "mock",
            }

        payload = {
            "amount": amount_paise,
            "currency": "INR",
            "receipt": receipt[:40],
            "notes": notes or {},
            "payment_capture": 1,
        }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.BASE_URL}/orders",
                auth=self._auth(),
                json=payload,
            )
            resp.raise_for_status()
            data = resp.json()
            data["mode"] = self.mode
            return data

    def verify_checkout_signature(
        self,
        razorpay_order_id: str,
        razorpay_payment_id: str,
        razorpay_signature: str,
    ) -> bool:
        secret = self.settings.RAZORPAY_KEY_SECRET or "mock_razorpay_secret_for_testing"
        msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        expected = hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, razorpay_signature)

    def verify_webhook_signature(self, raw_body: bytes, signature: str) -> bool:
        secret = self.settings.RAZORPAY_WEBHOOK_SECRET or "mock_razorpay_webhook_secret"
        if not signature:
            return False
        expected = hmac.new(secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature)

    async def fetch_payment(self, razorpay_payment_id: str) -> Dict[str, Any]:
        if self.mode == "mock" or razorpay_payment_id.startswith("pay_mock_"):
            return {
                "id": razorpay_payment_id,
                "entity": "payment",
                "status": "captured",
                "captured": True,
                "method": "upi",
                "mode": "mock",
            }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{self.BASE_URL}/payments/{razorpay_payment_id}",
                auth=self._auth(),
            )
            resp.raise_for_status()
            return resp.json()

    async def capture_payment(self, razorpay_payment_id: str, amount_inr: Decimal) -> Dict[str, Any]:
        amount_paise = int((amount_inr * 100).quantize(Decimal("1")))
        if self.mode == "mock" or razorpay_payment_id.startswith("pay_mock_"):
            return {
                "id": razorpay_payment_id,
                "entity": "payment",
                "amount": amount_paise,
                "currency": "INR",
                "status": "captured",
                "captured": True,
                "mode": "mock",
            }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.BASE_URL}/payments/{razorpay_payment_id}/capture",
                auth=self._auth(),
                json={"amount": amount_paise, "currency": "INR"},
            )
            resp.raise_for_status()
            return resp.json()

    async def create_refund(
        self,
        razorpay_payment_id: str,
        amount_inr: Decimal,
        notes: Optional[Dict[str, str]] = None,
    ) -> Dict[str, Any]:
        amount_paise = int((amount_inr * 100).quantize(Decimal("1")))
        if self.mode == "mock" or razorpay_payment_id.startswith("pay_mock_"):
            return {
                "id": f"rfnd_mock_{secrets.token_hex(8)}",
                "entity": "refund",
                "amount": amount_paise,
                "currency": "INR",
                "payment_id": razorpay_payment_id,
                "status": "processed",
                "notes": notes or {},
                "mode": "mock",
            }
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.BASE_URL}/payments/{razorpay_payment_id}/refund",
                auth=self._auth(),
                json={"amount": amount_paise, "notes": notes or {}},
            )
            resp.raise_for_status()
            data = resp.json()
            data["mode"] = self.mode
            return data

    def generate_mock_signature(self, razorpay_order_id: str, razorpay_payment_id: str) -> str:
        """Helper strictly for mock-mode test verification."""
        if self.mode != "mock":
            raise RuntimeError("Mock signature generation is forbidden outside mock mode")
        secret = self.settings.RAZORPAY_KEY_SECRET or "mock_razorpay_secret_for_testing"
        msg = f"{razorpay_order_id}|{razorpay_payment_id}".encode("utf-8")
        return hmac.new(secret.encode("utf-8"), msg, hashlib.sha256).hexdigest()


razorpay_service = RazorpayService()
