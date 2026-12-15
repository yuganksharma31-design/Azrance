from datetime import datetime, timedelta, timezone
from decimal import Decimal
import re
import secrets
from typing import Any, Dict, List, Optional
import httpx

from app.core.config import get_settings
from app.core.logging import logger


class ShiprocketService:
    """Shiprocket API v2 service with perfume alcohol / dangerous-goods carrier eligibility enforcement."""

    def __init__(self) -> None:
        self.settings = get_settings()
        self._token: Optional[str] = None
        self._token_expires_at: Optional[datetime] = None

    @property
    def mode(self) -> str:
        if self.settings.INTEGRATION_MODE == "mock":
            return "mock"
        if not self.settings.SHIPROCKET_EMAIL or not self.settings.SHIPROCKET_PASSWORD:
            return "mock"
        return self.settings.INTEGRATION_MODE

    async def authenticate(self) -> str:
        if self.mode == "mock":
            return "mock_shiprocket_jwt_token"

        now = datetime.now(timezone.utc)
        if self._token and self._token_expires_at and now < self._token_expires_at:
            return self._token

        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/auth/login",
                json={
                    "email": self.settings.SHIPROCKET_EMAIL,
                    "password": self.settings.SHIPROCKET_PASSWORD,
                },
            )
            resp.raise_for_status()
            data = resp.json()
            self._token = data["token"]
            self._token_expires_at = now + timedelta(days=9)
            return self._token

    async def _headers(self) -> Dict[str, str]:
        token = await self.authenticate()
        return {"Authorization": f"Bearer {token}", "Content-Type": "application/json"}

    def filter_perfume_eligible_couriers(
        self,
        couriers: List[Dict[str, Any]],
        contains_alcohol: bool = True,
    ) -> List[Dict[str, Any]]:
        """Perfumes with alcohol must use approved surface / DG-eligible couriers; never bypass restrictions."""
        if not contains_alcohol:
            return couriers

        allowed_names = {c.lower() for c in self.settings.allowed_dg_couriers_list}
        eligible: List[Dict[str, Any]] = []
        for c in couriers:
            name = (c.get("courier_name") or "").strip()
            is_surface = bool(c.get("is_surface")) or ("surface" in name.lower())
            explicitly_allowed = any(allow in name.lower() for allow in allowed_names)
            # Reject pure air express carriers when alcohol DG is flagged unless explicitly allowlisted
            if is_surface or explicitly_allowed:
                c["dg_eligible"] = True
                eligible.append(c)
        return eligible

    async def check_serviceability(
        self,
        delivery_pincode: str,
        weight_kg: float = 0.3,
        cod: bool = False,
        contains_alcohol: bool = True,
    ) -> Dict[str, Any]:
        pin = (delivery_pincode or "").strip()
        if not re.fullmatch(r"\d{6}", pin):
            return {
                "serviceable": False,
                "cod_available": False,
                "reason": "Please enter a valid 6-digit Indian pincode.",
                "couriers": [],
                "mode": self.mode,
            }

        if self.mode == "mock":
            # Deterministic unserviceable test prefixes (e.g. 999xxx or 000xxx)
            if pin.startswith(("000", "999")):
                return {
                    "serviceable": False,
                    "cod_available": False,
                    "reason": f"Pincode {pin} is currently unserviceable by DG-approved perfume couriers.",
                    "couriers": [],
                    "mode": "mock",
                }
            # Remote regions (e.g. 79xxxx) serviceable prepaid only in mock
            cod_ok = not pin.startswith(("79", "194"))
            raw_couriers = [
                {
                    "courier_company_id": 101,
                    "courier_name": "Delhivery Surface",
                    "rate": 69.0,
                    "cod_charges": 35.0 if cod else 0.0,
                    "estimated_delivery_days": "3-5 days",
                    "etd": (datetime.now(timezone.utc) + timedelta(days=4)).strftime("%Y-%m-%d"),
                    "is_surface": True,
                    "cod": 1 if cod_ok else 0,
                    "rating": 4.6,
                },
                {
                    "courier_company_id": 102,
                    "courier_name": "Blue Dart Surface",
                    "rate": 89.0,
                    "cod_charges": 40.0 if cod else 0.0,
                    "estimated_delivery_days": "2-4 days",
                    "etd": (datetime.now(timezone.utc) + timedelta(days=3)).strftime("%Y-%m-%d"),
                    "is_surface": True,
                    "cod": 1 if cod_ok else 0,
                    "rating": 4.8,
                },
                {
                    "courier_company_id": 103,
                    "courier_name": "Air Express Cargo",
                    "rate": 149.0,
                    "cod_charges": 0.0,
                    "estimated_delivery_days": "1-2 days",
                    "etd": (datetime.now(timezone.utc) + timedelta(days=2)).strftime("%Y-%m-%d"),
                    "is_surface": False,
                    "cod": 0,
                    "rating": 4.5,
                },
            ]
            eligible = self.filter_perfume_eligible_couriers(raw_couriers, contains_alcohol)
            if cod:
                eligible = [c for c in eligible if c.get("cod") == 1]
            return {
                "serviceable": len(eligible) > 0,
                "cod_available": cod_ok,
                "pickup_pincode": self.settings.SHIPROCKET_PICKUP_PINCODE,
                "delivery_pincode": pin,
                "dg_policy_applied": contains_alcohol,
                "couriers": eligible,
                "mode": "mock",
            }

        params = {
            "pickup_postcode": self.settings.SHIPROCKET_PICKUP_PINCODE,
            "delivery_postcode": pin,
            "weight": max(0.25, weight_kg),
            "cod": 1 if cod else 0,
        }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{self.settings.SHIPROCKET_BASE_URL}/courier/serviceability/",
                params=params,
                headers=headers,
            )
            resp.raise_for_status()
            data = resp.json()
        available = data.get("data", {}).get("available_courier_companies", [])
        eligible = self.filter_perfume_eligible_couriers(available, contains_alcohol)
        cod_ok = any(int(c.get("cod", 0)) == 1 for c in eligible)
        return {
            "serviceable": len(eligible) > 0,
            "cod_available": cod_ok,
            "pickup_pincode": self.settings.SHIPROCKET_PICKUP_PINCODE,
            "delivery_pincode": pin,
            "dg_policy_applied": contains_alcohol,
            "couriers": [
                {
                    "courier_company_id": c.get("courier_company_id"),
                    "courier_name": c.get("courier_name"),
                    "rate": float(c.get("rate", 79.0)),
                    "cod_charges": float(c.get("cod_charges", 0.0)),
                    "estimated_delivery_days": c.get("estimated_delivery_days", "3-5 days"),
                    "etd": c.get("etd"),
                    "is_surface": bool(c.get("is_surface")),
                    "cod": int(c.get("cod", 0)),
                    "rating": c.get("rating", 4.5),
                    "dg_eligible": True,
                }
                for c in eligible
            ],
            "mode": self.mode,
        }

    async def create_adhoc_order(self, order_payload: Dict[str, Any]) -> Dict[str, Any]:
        if self.mode == "mock":
            sr_order_id = f"SR_ORD_{secrets.randbelow(900000) + 100000}"
            sr_ship_id = f"SR_SHP_{secrets.randbelow(900000) + 100000}"
            return {
                "order_id": sr_order_id,
                "shipment_id": sr_ship_id,
                "status": "NEW",
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/orders/create/adhoc",
                json=order_payload,
                headers=headers,
            )
            resp.raise_for_status()
            data = resp.json()
            data["mode"] = self.mode
            return data

    async def assign_awb(self, shipment_id: str, courier_id: Optional[int] = None) -> Dict[str, Any]:
        if self.mode == "mock":
            return {
                "awb_assign_status": 1,
                "response": {
                    "data": {
                        "awb_code": f"AZR{secrets.randbelow(90000000) + 10000000}",
                        "courier_company_id": courier_id or 101,
                        "courier_name": "Delhivery Surface" if (courier_id or 101) == 101 else "Blue Dart Surface",
                    }
                },
                "mode": "mock",
            }
        headers = await self._headers()
        payload: Dict[str, Any] = {"shipment_id": shipment_id}
        if courier_id:
            payload["courier_id"] = courier_id
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/courier/assign/awb",
                json=payload,
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def generate_label(self, shipment_id: str) -> Dict[str, Any]:
        if self.mode == "mock":
            return {
                "label_created": 1,
                "label_url": f"https://mock-shiprocket.azrance.local/labels/{shipment_id}.pdf",
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/courier/generate/label",
                json={"shipment_id": [int(shipment_id)]},
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def generate_invoice(self, shiprocket_order_id: str) -> Dict[str, Any]:
        if self.mode == "mock":
            return {
                "is_invoice_created": True,
                "invoice_url": f"https://mock-shiprocket.azrance.local/invoices/{shiprocket_order_id}.pdf",
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/orders/print/invoice",
                json={"ids": [int(shiprocket_order_id)]},
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def schedule_pickup(self, shipment_id: str) -> Dict[str, Any]:
        if self.mode == "mock":
            pickup_date = (datetime.now(timezone.utc) + timedelta(days=1)).strftime("%Y-%m-%d")
            return {
                "pickup_status": 1,
                "response": {"pickup_scheduled_date": pickup_date, "status": "Pickup Scheduled"},
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/courier/generate/pickup",
                json={"shipment_id": [int(shipment_id)]},
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def track_by_awb(self, awb_code: str) -> Dict[str, Any]:
        if self.mode == "mock":
            now = datetime.now(timezone.utc)
            return {
                "tracking_data": {
                    "track_status": 1,
                    "shipment_status": 6,
                    "track_url": f"https://shiprocket.co/tracking/{awb_code}",
                    "shipment_track_activities": [
                        {
                            "date": now.strftime("%Y-%m-%d %H:%M:%S"),
                            "status": "In Transit",
                            "activity": "Dispatched from Mumbai Malad West Hub (Surface DG Lane)",
                            "location": "Mumbai, MH",
                        },
                        {
                            "date": (now - timedelta(hours=6)).strftime("%Y-%m-%d %H:%M:%S"),
                            "status": "Picked Up",
                            "activity": "Shipment picked up from AZRANCE Malad West Warehouse",
                            "location": "Malad West, Mumbai",
                        },
                    ],
                },
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{self.settings.SHIPROCKET_BASE_URL}/courier/track/awb/{awb_code}",
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def cancel_shipment(self, awbs: List[str]) -> Dict[str, Any]:
        if self.mode == "mock":
            return {"status": 200, "message": "Shipment cancelled in mock mode", "awbs": awbs, "mode": "mock"}
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/orders/cancel/shipment/awbs",
                json={"awbs": awbs},
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def create_return_order(self, payload: Dict[str, Any]) -> Dict[str, Any]:
        if self.mode == "mock":
            return {
                "order_id": f"SR_RET_{secrets.randbelow(900000) + 100000}",
                "shipment_id": f"SR_RSHP_{secrets.randbelow(900000) + 100000}",
                "status": "RETURN_PICKUP_SCHEDULED",
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.post(
                f"{self.settings.SHIPROCKET_BASE_URL}/orders/create/return",
                json=payload,
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()

    async def list_pickup_locations(self) -> Dict[str, Any]:
        if self.mode == "mock":
            return {
                "data": {
                    "shipping_address": [
                        {
                            "pickup_location": self.settings.SHIPROCKET_PICKUP_LOCATION,
                            "address": "Malad West, Mumbai",
                            "city": "Mumbai",
                            "state": "Maharashtra",
                            "pin_code": self.settings.SHIPROCKET_PICKUP_PINCODE,
                            "phone": "+91 7208381956",
                        }
                    ]
                },
                "mode": "mock",
            }
        headers = await self._headers()
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(
                f"{self.settings.SHIPROCKET_BASE_URL}/settings/company/pickup",
                headers=headers,
            )
            resp.raise_for_status()
            return resp.json()


shiprocket_service = ShiprocketService()
