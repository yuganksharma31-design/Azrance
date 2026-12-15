# Shopify Migration & Asset Extraction Notes

## 1. Extracted Live Storefront Inventory (`azrance.com`)
All 13 live products, 3 collections (`Beyond The Boundaries`, `Men's Perfumes`, `Women's Perfumes`), bottle photography, brand logo, and official policies were extracted directly from `https://azrance.com/`.

### Catalog Observations & Documented Placeholders
1. **Product Volume & Variants**: Every live product on `azrance.com` is sold as a single `50 ml` Eau De Parfum flacon at **Rs. 799.00** (compare-at **Rs. 1,299.00**). The Refund Policy references `8ml perfumes, which are paid testers, are non-returnable`, though no 8 ml SKUs are published on Shopify yet. The database schema and `/admin` product manager support adding `8 ml` tester variants (automatically flagged `is_tester=True`, `is_returnable=False`) at any time.
2. **Shopify Handle Discrepancy (`hawas-ice` / `Ice Way`)**: On Shopify, `/products/hawas-ice` is listed under Men's Perfumes while its bottle image, title, and copy are **Ice Way** (Fresh Floral for Women, inspired by Armani My Way). The independent catalog preserves this entry cleanly under slug `ice-way` (`shopify_handle="hawas-ice"`).
3. **Policies**:
   - `/policies/refund-policy` and `/policies/privacy-policy` were extracted verbatim from `azrance.com`.
   - `/policies/shipping-policy` and `/policies/terms-of-service` returned `404 Not Found` on Shopify; editable placeholders have been created in `store_settings` and `/policies/shipping` + `/policies/terms`.
4. **Customer Testimonials**: `azrance.com` had zero published reviews. No testimonials were fabricated; genuine reviews submitted by customers enter `pending` moderation in `/admin` and display `Verified Purchase` only when matched against confirmed orders.

## 2. Independent CSV Migration (`Admin -> Shopify Import`)
Export CSV files from Shopify Admin (`Products`, `Customers`, `Orders`) and upload them directly via `/admin` (`Shopify Import` tab) or `POST /api/v1/admin/import/shopify/{products|customers|orders}`.
