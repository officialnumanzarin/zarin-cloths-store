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

## Deployment checklist

1. Accept the Supabase owner invitation sent to `officialnumanzarin@gmail.com` and set a password there.
2. Keep the storefront files and `backend/worker.js` in the private GitHub repository.
3. Deploy a Cloudflare Worker from the repository using `backend/worker.js` as its entry point and the repository root as the static asset directory. `.assetsignore` excludes server-only files.
4. Set `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ADMIN_USER_ID`, and `SUPABASE_SECRET_KEY` as Cloudflare Worker settings. The Supabase secret key must be a **Cloudflare secret**, never committed or sent to the browser.
5. Set the Supabase Auth site URL and redirect allowlist to the Worker URL.
6. Test owner sign-in, catalogue loading, image upload, product editing, and order workflow on the Worker URL.
7. Add order abuse protection and a reliable owner notification path before enabling checkout. Set `CHECKOUT_ENABLED=true` only after verification.
8. Publish the imported Shopify products only after the store is ready. They were imported unpublished; Shopify stock is not automatically synchronized.

Do not point an existing Shopify domain at this Worker unless the owner explicitly chooses to migrate it.
