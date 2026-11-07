# Zarin Cloths — local storefront preview

This is the first, local-only interface preview for Zarin Cloths. Open `index.html` in a browser to explore it.

## Included in this preview

- Mobile-first storefront with four collections and a separate **On Sale** collection.
- Generated collection cover imagery and a code-drawn Zarin Cloths mark.
- Search, price sorting, bag, sample cash-on-delivery checkout and a local admin dashboard.
- Configured delivery rule: **Rs 250 for the first item, then Rs 50 for each additional item**.
- Owner/admin identity shown as `officialnumanzarin@gmail.com`; customer contact shown as `zarincloths@gmail.com` and `0348 9695139`.

## Preview limitations

Products, preview orders, and uploaded photos are saved only in the current browser's local storage. The admin view is **not protected by sign-in**, and checkout does not submit real orders or contact the store. The sample products and prices are placeholders. Do not use this preview to accept customer information or live orders.

Before launch, connect a real database and image storage, add server-enforced administrator sign-in for `officialnumanzarin@gmail.com`, configure backups and order notifications, replace the sample products with approved inventory, and review the final shipping policy. Hosting/domain work is intentionally deferred. This build does not access or change Shopify or any domain.

## Production preparation

`backend/schema.sql` contains the proposed product, order, and stock schema, including an atomic COD order function. `backend/worker.js` contains a Cloudflare Worker API for catalogue access, order placement, and admin management. These files are **prepared source only**; they have not been applied to a Supabase project or deployed. The local `index.html` still uses browser storage and is not wired to the API.

Before a real launch, the owner must finish Supabase sign-in, select or create a dedicated project, create a verified Auth user for `officialnumanzarin@gmail.com`, and provide account access through official authorization. The Worker then needs `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `ADMIN_USER_ID`, and the secret `SUPABASE_SERVICE_ROLE_KEY` in Cloudflare's secret settings. `CHECKOUT_ENABLED` must stay unset until the production storefront, admin login, order notifications, abuse protection, and order flow have been checked end to end. Never put the service role key in browser code, GitHub, or chat.

## Next steps

When ready, create accounts under your own control for the chosen code host, database/storage service, and hosting provider. We can then connect the project through their official authorization screens—never by sending passwords or private API keys in chat—and implement secure product management and real COD orders.
