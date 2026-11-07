# Zarin Cloths

Mobile-first ecommerce storefront for Pakistan, with a private owner dashboard, independent stock, COD and EasyPaisa.

## Architecture

- Cloudflare Worker in `backend/worker.js` serves the API and static files.
- Supabase stores products, colour options, stock, orders and uploaded photos. `backend/schema.sql` is the initial schema; `backend/independent-store.sql` is the live-store migration.
- Supabase Auth signs in the sole store owner. The Worker validates the signed-in user ID and verified email before any management action.
- Zarin has its own stock. Shopify is not connected. The six starting quantities were confirmed by the owner.

The four product categories are Men's Clothing, Women's Clothing, Shawls, and Home & Accessories. The Men's Clothing database category keeps its earlier name, `Men's Unstitched`. **On Sale** lists products with a sale price. Men's Clothing also has brand filters based on the brand field.

## Delivery

COD and manual EasyPaisa throughout Pakistan. Shipping is Rs 250 for the first item plus Rs 50 for each additional item. The database calculates prices and delivery charges and reserves available stock when an order is placed. COD orders start **Confirmed**; EasyPaisa orders start **Awaiting payment** until the owner verifies payment to `03489695139`.

## Daily order handling

Open **Store management → Orders** regularly. Check EasyPaisa receipts in the payment account before marking those orders Confirmed. Save the courier and tracking link, then use the prefilled WhatsApp message to send the customer's private order status link and tracking link. Cancelling an order restores its reserved stock. Each order has a `ZC-` number. The database accepts at most three orders per phone number per hour.

## Live setup

- The private GitHub repository deploys `backend/worker.js` and the storefront assets to Cloudflare. `.assetsignore` excludes server-only files.
- Cloudflare holds `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ADMIN_USER_ID`, and the encrypted `SUPABASE_SECRET_KEY`. Never commit the secret key or send it to the browser.
- The Supabase Auth site URL and redirect allowlist include the Worker URL. The owner signs in with `officialnumanzarin@gmail.com`.
- Checkout is enabled with `CHECKOUT_ENABLED=true`. Six products are published with owner-confirmed starting stock.
- Automated owner and customer emails are not configured. The owner has no verified sending domain yet, so checkout shows an order number and status link immediately. Store management is the current notification channel.

Do not point an existing Shopify domain at this Worker unless the owner explicitly chooses to migrate it.
