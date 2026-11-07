# Zarin Cloths

Mobile-first ecommerce storefront for Pakistan, with a private owner dashboard and cash-on-delivery order requests.

## Architecture

- Cloudflare Worker in `backend/worker.js` serves the API and static files.
- Supabase stores products, order requests and uploaded product photos. `backend/schema.sql` describes a new project schema.
- Supabase Auth signs in the sole store owner. The Worker validates the signed-in user ID and verified email before any management action.
- Shopify remains an independent store. Zarin order requests start as **Pending stock confirmation**; the owner checks Shopify stock before confirming.

The four product categories are Men's Unstitched, Women's Clothing, Shawls, and Home & Accessories. **On Sale** is a collection filter for products that have a sale price.

## Delivery

Cash on delivery throughout Pakistan. Shipping is Rs 250 for the first item plus Rs 50 for each additional item. The database calculates order prices and delivery charges; browser totals are estimates until submission.

## Daily order handling

Open **Store management → Orders** each day. New requests stay **Pending stock confirmation**. Check the current Shopify stock, call the customer to confirm any colour or size, then mark the request Confirmed, Packed, Dispatched, Delivered, or Cancelled. Zarin Cloths does not automatically reserve Shopify stock. The database accepts at most three order requests per customer phone number per hour.

## Live setup

- The private GitHub repository deploys `backend/worker.js` and the storefront assets to Cloudflare. `.assetsignore` excludes server-only files.
- Cloudflare holds `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ADMIN_USER_ID`, and the encrypted `SUPABASE_SECRET_KEY`. Never commit the secret key or send it to the browser.
- The Supabase Auth site URL and redirect allowlist include the Worker URL. The owner signs in with `officialnumanzarin@gmail.com`.
- Checkout is enabled with `CHECKOUT_ENABLED=true`. The six imported Shopify products are published. Shopify stock is checked manually before confirming each request.
- Check **Store management → Orders** regularly for new requests. Automatic owner email alerts are not configured yet.

Do not point an existing Shopify domain at this Worker unless the owner explicitly chooses to migrate it.
