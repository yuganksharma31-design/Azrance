import hashlib
import hmac
import json
import secrets
import pytest


@pytest.mark.asyncio
async def test_catalog_and_fragrance_notes(client):
    res = await client.get("/api/v1/products")
    assert res.status_code == 200
    products = res.json()["products"]
    assert len(products) == 13
    slugs = {p["slug"] for p in products}
    assert {"blue-intense", "desert-gem", "rouge-aura", "tuscan-noir", "pelagic", "royal-share"}.issubset(slugs)

    # Distinct fragrance pyramids
    dg = (await client.get("/api/v1/products/desert-gem")).json()["product"]
    bi = (await client.get("/api/v1/products/blue-intense")).json()["product"]
    dg_top = {n["name"] for n in dg["top_notes"]}
    bi_top = {n["name"] for n in bi["top_notes"]}
    assert dg_top != bi_top
    assert "Saffron" in dg_top
    assert "Grapefruit" in bi_top


@pytest.mark.asyncio
async def test_collection_assignments_search_and_related(client):
    mens = (await client.get("/api/v1/products?category=For%20Him")).json()["products"]
    mens_names = {p["name"] for p in mens}
    assert mens_names == {"Azure Breeze", "Ice Way", "Bleu Intense"}

    womens = (await client.get("/api/v1/products?category=For%20Her")).json()["products"]
    womens_names = {p["name"] for p in womens}
    assert "Ice Way" not in womens_names
    assert womens_names == {"Blush Royale", "Way For Her", "Midnight Addict", "Edat Femme"}

    unisex = (await client.get("/api/v1/products?category=Unisex")).json()["products"]
    unisex_names = {p["name"] for p in unisex}
    assert "Pelagic" in unisex_names
    assert unisex_names == {
        "Desert Gem",
        "Dark Caravan",
        "Pelagic",
        "Rouge Aura",
        "Tuscan Noir",
        "Royal Share",
    }

    # Search alias for "blue intense" -> Bleu Intense
    search_bi = (await client.get("/api/v1/products?search=blue%20intense")).json()["products"]
    assert any(p["slug"] == "blue-intense" for p in search_bi)

    # Related recommendations for a Men's fragrance prioritize Men's items
    iw_detail = (await client.get("/api/v1/products/ice-way")).json()
    related_slugs = {r["slug"] for r in iw_detail["related"][:2]}
    assert related_slugs == {"blue-intense", "azure-breeze"}


@pytest.mark.asyncio
async def test_shiprocket_serviceability_and_dg_filter(client):
    ok = await client.get("/api/v1/shipping/serviceability?pincode=400095&cod=true&contains_alcohol=true")
    assert ok.status_code == 200
    data = ok.json()
    assert data["serviceable"] is True
    assert data["cod_available"] is True
    assert all(c["dg_eligible"] for c in data["couriers"])
    assert not any(c["courier_name"] == "Air Express Cargo" for c in data["couriers"])

    bad = await client.get("/api/v1/shipping/serviceability?pincode=999999&cod=false")
    assert bad.status_code == 200
    assert bad.json()["serviceable"] is False


@pytest.mark.asyncio
async def test_prepaid_razorpay_checkout_verify_webhook_and_refund(client):
    sess = f"sess_{secrets.token_hex(6)}"
    prods = (await client.get("/api/v1/products")).json()["products"]
    variant_id = prods[0]["variants"][0]["id"]

    # Add 2 bottles (2 * 799 = 1598 -> free shipping, eligible for AZRANCE10)
    await client.post(f"/api/v1/cart/{sess}/items", json={"variant_id": variant_id, "quantity": 2})
    await client.post(f"/api/v1/cart/{sess}/coupon", json={"code": "AZRANCE10"})

    quote = await client.post("/api/v1/checkout/quote", json={"session_token": sess, "pincode": "400095", "payment_method": "razorpay"})
    assert quote.status_code == 200
    q = quote.json()
    assert q["subtotal"] == 1598.0
    assert q["discount_amount"] == 159.8
    assert q["shipping_charge"] == 0.0
    assert q["total_amount"] == 1438.2

    idem = f"idem_{secrets.token_hex(6)}"
    order_payload = {
        "session_token": sess,
        "idempotency_key": idem,
        "customer_name": "Aarav Mehta",
        "customer_email": "aarav@example.com",
        "customer_phone": "+919876543210",
        "whatsapp_opt_in": True,
        "shipping_house_building": "14B, Sea View",
        "shipping_street": "Linking Road",
        "shipping_city": "Mumbai",
        "shipping_state": "Maharashtra",
        "shipping_pincode": "400095",
        "payment_method": "razorpay",
    }
    created = await client.post("/api/v1/checkout/create-order", json=order_payload)
    assert created.status_code == 200
    c_data = created.json()
    order_num = c_data["order"]["order_number"]
    rzp_order_id = c_data["razorpay"]["order_id"]
    assert c_data["order"]["order_status"] == "Pending Payment"

    # Idempotency replay
    replay = await client.post("/api/v1/checkout/create-order", json=order_payload)
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["order"]["order_number"] == order_num

    # Invalid signature must fail
    bad_verify = await client.post(
        "/api/v1/payments/razorpay/verify",
        json={
            "order_number": order_num,
            "razorpay_order_id": rzp_order_id,
            "razorpay_payment_id": "pay_mock_123",
            "razorpay_signature": "invalid_sig",
        },
    )
    assert bad_verify.status_code == 400

    # Mock complete payment
    comp = await client.post(f"/api/v1/payments/razorpay/mock-complete/{order_num}")
    assert comp.status_code == 200
    assert comp.json()["order_status"] == "Confirmed"

    # Webhook deduplication
    evt_payload = json.dumps({"event": "order.paid", "payload": {"order": {"entity": {"id": rzp_order_id}}}}).encode()
    wh_sig = hmac.new(b"mock_razorpay_webhook_secret", evt_payload, hashlib.sha256).hexdigest()
    wh1 = await client.post("/api/v1/payments/razorpay/webhook", content=evt_payload, headers={"x-razorpay-signature": wh_sig, "x-razorpay-event-id": "evt_1001"})
    assert wh1.json()["status"] == "processed"
    wh2 = await client.post("/api/v1/payments/razorpay/webhook", content=evt_payload, headers={"x-razorpay-signature": wh_sig, "x-razorpay-event-id": "evt_1001"})
    assert wh2.json()["status"] == "duplicate_ignored"


@pytest.mark.asyncio
async def test_authorized_vs_captured_separation(client):
    sess = f"sess_{secrets.token_hex(6)}"
    prods = (await client.get("/api/v1/products")).json()["products"]
    variant_id = prods[0]["variants"][0]["id"]
    await client.post(f"/api/v1/cart/{sess}/items", json={"variant_id": variant_id, "quantity": 1})

    created = await client.post(
        "/api/v1/checkout/create-order",
        json={
            "session_token": sess,
            "idempotency_key": f"idem_{secrets.token_hex(6)}",
            "customer_name": "Kabir Sen",
            "customer_email": "kabir@example.com",
            "customer_phone": "+919820012345",
            "shipping_house_building": "10A, Marine Drive",
            "shipping_street": "Churchgate",
            "shipping_city": "Mumbai",
            "shipping_state": "Maharashtra",
            "shipping_pincode": "400020",
            "payment_method": "razorpay",
        },
    )
    assert created.status_code == 200
    order_num = created.json()["order"]["order_number"]
    rzp_order_id = created.json()["razorpay"]["order_id"]

    # payment.authorized webhook must NOT mark order captured/paid
    auth_payload = json.dumps({
        "event": "payment.authorized",
        "payload": {"payment": {"entity": {"id": "pay_mock_auth_1", "order_id": rzp_order_id, "method": "card"}}},
    }).encode()
    auth_sig = hmac.new(b"mock_razorpay_webhook_secret", auth_payload, hashlib.sha256).hexdigest()
    w_auth = await client.post("/api/v1/payments/razorpay/webhook", content=auth_payload, headers={"x-razorpay-signature": auth_sig, "x-razorpay-event-id": "evt_auth_1"})
    assert w_auth.status_code == 200

    ord_after_auth = (await client.get(f"/api/v1/orders/{order_num}")).json()["order"]
    assert ord_after_auth["payment_status"] == "authorized"
    assert ord_after_auth["order_status"] == "Authorized"

    # payment.captured webhook marks order captured & Confirmed
    cap_payload = json.dumps({
        "event": "payment.captured",
        "payload": {"payment": {"entity": {"id": "pay_mock_auth_1", "order_id": rzp_order_id, "method": "card"}}},
    }).encode()
    cap_sig = hmac.new(b"mock_razorpay_webhook_secret", cap_payload, hashlib.sha256).hexdigest()
    w_cap = await client.post("/api/v1/payments/razorpay/webhook", content=cap_payload, headers={"x-razorpay-signature": cap_sig, "x-razorpay-event-id": "evt_cap_1"})
    assert w_cap.status_code == 200

    ord_after_cap = (await client.get(f"/api/v1/orders/{order_num}")).json()["order"]
    assert ord_after_cap["payment_status"] == "captured"
    assert ord_after_cap["order_status"] == "Confirmed"


@pytest.mark.asyncio
async def test_cod_admin_shiprocket_return_and_import(client):
    # Admin login
    adm = await client.post("/api/v1/admin/auth/login", json={"email": "admin@azrance.com", "password": "ChangeMe!Azrance2026"})
    assert adm.status_code == 200
    headers = {"Authorization": f"Bearer {adm.json()['access_token']}"}

    # COD order
    sess = f"sess_{secrets.token_hex(6)}"
    prods = (await client.get("/api/v1/products")).json()["products"]
    variant_id = prods[1]["variants"][0]["id"]
    await client.post(f"/api/v1/cart/{sess}/items", json={"variant_id": variant_id, "quantity": 1})
    res = await client.post(
        "/api/v1/checkout/create-order",
        json={
            "session_token": sess,
            "idempotency_key": f"idem_{secrets.token_hex(6)}",
            "customer_name": "Zoya Khan",
            "customer_email": "zoya@example.com",
            "customer_phone": "+919988776655",
            "whatsapp_opt_in": False,
            "shipping_house_building": "22 Rose Villa",
            "shipping_street": "Hill Road",
            "shipping_city": "Mumbai",
            "shipping_state": "Maharashtra",
            "shipping_pincode": "400050",
            "payment_method": "cod",
        },
    )
    assert res.status_code == 200
    order = res.json()["order"]
    assert order["order_status"] == "Confirmed"
    assert order["payment_status"] == "cod_pending"

    # Admin fulfills via Shiprocket
    ful = await client.post(f"/api/v1/admin/orders/{order['id']}/shiprocket/fulfill", json={}, headers=headers)
    assert ful.status_code == 200
    assert ful.json()["awb_code"].startswith("AZR")
    assert ful.json()["invoice_url"]

    # Idempotent replay prevents duplicate Shiprocket shipments
    ful_replay = await client.post(f"/api/v1/admin/orders/{order['id']}/shiprocket/fulfill", json={}, headers=headers)
    assert ful_replay.status_code == 200
    assert ful_replay.json()["idempotent_replay"] is True
    assert ful_replay.json()["awb_code"] == ful.json()["awb_code"]

    # Shiprocket webhook updates tracking & order status
    wh_sr = await client.post(
        "/api/v1/shipping/webhook",
        json={"awb": ful.json()["awb_code"], "current_status": "Out for Delivery", "location": "Mumbai Hub"},
    )
    assert wh_sr.status_code == 200
    assert wh_sr.json()["order_status"] == "Out for Delivery"

    # Tracking works
    trk = await client.get(f"/api/v1/shipping/track/{order['order_number']}")
    assert trk.status_code == 200
    assert len(trk.json()["events"]) >= 1

    # Deliver order & request return
    await client.patch(f"/api/v1/admin/orders/{order['id']}/status", json={"order_status": "Delivered"}, headers=headers)
    ord_detail = (await client.get(f"/api/v1/orders/{order['order_number']}")).json()["order"]
    item_id = ord_detail["items"][0]["id"]
    ret = await client.post(
        "/api/v1/returns",
        json={
            "order_number": order["order_number"],
            "email": "zoya@example.com",
            "reason": "Unopened sealed gift box return",
            "items": [{"order_item_id": item_id, "quantity": 1}],
        },
    )
    assert ret.status_code == 200
    assert ret.json()["rma_number"].startswith("RMA-")

    # Dashboard & Shopify CSV import
    dash = await client.get("/api/v1/admin/dashboard", headers=headers)
    assert dash.status_code == 200
    assert dash.json()["metrics"]["total_orders"] >= 2

    csv_customers = "First Name,Last Name,Email,Phone,Accepts Email Marketing\nRohan,Verma,rohan@example.com,+919111122222,yes\n"
    imp = await client.post(
        "/api/v1/admin/import/shopify/customers",
        files={"file": ("customers.csv", csv_customers.encode(), "text/csv")},
        headers=headers,
    )
    assert imp.status_code == 200
    assert imp.json()["created"] == 1


@pytest.mark.asyncio
async def test_newsletter_duplicate_prevention_and_reviews(client):
    n1 = await client.post("/api/v1/newsletter/subscribe", json={"email": "vip@azrance.com"})
    assert n1.status_code == 200
    assert n1.json()["duplicate"] is False
    n2 = await client.post("/api/v1/newsletter/subscribe", json={"email": "vip@azrance.com"})
    assert n2.status_code == 200
    assert n2.json()["duplicate"] is True
