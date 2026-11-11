// Cloudflare Worker for Zarin Cloths. Deploy only after the Supabase schema,
// admin user ID, and Worker secrets are configured.
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
const noStore = { 'cache-control': 'no-store' };

async function supabase(env, path, options = {}) {
  const response = await fetch(`${env.SUPABASE_URL}${path}`, {
    ...options,
    headers: {
      apikey: env.SUPABASE_SECRET_KEY,
      ...(options.headers || {})
    }
  });
  const body = await response.text();
  if (!response.ok) {
    let message;
    try { message = JSON.parse(body)?.message; } catch { /* The database did not return JSON. */ }
    throw new Error(message || `Database request failed (${response.status})`);
  }
  return body ? JSON.parse(body) : null;
}

async function requireAdmin(request, env) {
  const token = request.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];
  if (!token || !env.ADMIN_USER_ID || !env.SUPABASE_PUBLISHABLE_KEY) return false;
  const response = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, authorization: `Bearer ${token}` },
    cache: 'no-store'
  });
  if (!response.ok) return false;
  const user = await response.json();
  return user.id === env.ADMIN_USER_ID && !!user.email_confirmed_at && user.email?.toLowerCase() === 'officialnumanzarin@gmail.com';
}

function validateProduct(input, env) {
  const p = {
    name: String(input.name || '').trim(),
    brand: String(input.brand || '').trim(),
    category: String(input.category || ''),
    description: String(input.description || '').trim(),
    price_pkr: Number(input.price_pkr),
    cost_pkr: Number(input.cost_pkr),
    sale_price_pkr: input.sale_price_pkr == null || input.sale_price_pkr === '' ? null : Number(input.sale_price_pkr),
    stock: Number(input.stock),
    image_url: input.image_url ? String(input.image_url) : null,
    gallery_urls: input.gallery_urls === undefined ? (input.image_url ? [String(input.image_url)] : []) : input.gallery_urls,
    published: input.published === true,
    updated_at: new Date().toISOString()
  };
  if (p.name.length < 2 || p.name.length > 160) throw new Error('Invalid product name: use 2 to 160 characters.');
  if (p.brand.length > 80) throw new Error('Invalid brand: use 80 characters or fewer.');
  if (!p.category || p.category.length > 80) throw new Error('Invalid collection: choose a collection in Store Management.');
  if (p.description.length > 3000) throw new Error('Invalid description: use 3,000 characters or fewer.');
  if (!Number.isSafeInteger(p.price_pkr) || p.price_pkr <= 0) throw new Error('Invalid regular price: enter a whole PKR amount above zero.');
  if (!Number.isSafeInteger(p.cost_pkr) || p.cost_pkr < 0 || input.cost_pkr === null || input.cost_pkr === '') throw new Error('Invalid product cost: enter what you paid for one item in whole PKR, zero or more.');
  if (!Number.isSafeInteger(p.stock) || p.stock < 0) throw new Error('Invalid stock: enter a whole number of items, zero or more.');
  if (p.sale_price_pkr !== null && (!Number.isSafeInteger(p.sale_price_pkr) || p.sale_price_pkr <= 0 || p.sale_price_pkr >= p.price_pkr)) throw new Error('Invalid sale price: enter a whole PKR amount below the regular price, or leave it blank.');
  const imagePrefix = `${env.SUPABASE_URL}/storage/v1/object/public/product-images/`;
  if (!Array.isArray(p.gallery_urls) || p.gallery_urls.length > 12 || p.gallery_urls.some(url => typeof url !== 'string' || !url.startsWith(imagePrefix) || url.length > 1000) || new Set(p.gallery_urls).size !== p.gallery_urls.length) throw new Error('Invalid product photos: keep up to 12 uploaded images.');
  p.image_url = p.gallery_urls[0] || null;
  return p;
}
function validateVariant(input, env) {
  const variant = {
    product_id: String(input.product_id || ''), color_name: String(input.color_name || '').trim(),
    stock: Number(input.stock), image_url: input.image_url ? String(input.image_url) : null,
    active: input.active === true
  };
  if (!/^[0-9a-f-]{36}$/i.test(variant.product_id) || !variant.color_name || variant.color_name.length > 80 || !Number.isSafeInteger(variant.stock) || variant.stock < 0) throw new Error('Invalid colour details');
  if (variant.image_url && (!variant.image_url.startsWith(`${env.SUPABASE_URL}/storage/v1/object/public/product-images/`) || variant.image_url.length > 1000)) throw new Error('Invalid colour image');
  return variant;
}
function validateStock(input) {
  if (!Number.isSafeInteger(input?.stock) || input.stock < 0) throw new Error('Invalid stock: enter a whole number of items, zero or more.');
  return input.stock;
}

const safeError = error => {
  const msg = String(error?.message || 'Request failed');
  return /Invalid|unavailable|Too many|Choose a colour|Verify payment|Cancelled orders|Move its products/.test(msg) ? msg : 'The request could not be completed.';
};

const legacyCollectionKeys = new Set(["Men's Unstitched", "Women's Clothing", 'Shawls', 'Home & Accessories']);
const validCollectionKey = key => typeof key === 'string' && (legacyCollectionKeys.has(key) || /^[0-9a-f-]{36}$/i.test(key));
async function collectionExists(env, key) {
  if (!validCollectionKey(key)) return false;
  const rows = await supabase(env, `/rest/v1/collections?key=eq.${encodeURIComponent(key)}&select=key&limit=1`);
  return rows.length > 0;
}

function validateCollection(input, env) {
  const collection = {
    name: String(input?.name || '').trim(),
    caption: String(input?.caption || '').trim(),
    image_url: input?.image_url ? String(input.image_url) : null,
    visible: input?.visible === true,
    sort_order: Number(input?.sort_order)
  };
  if (collection.name.length < 2 || collection.name.length > 80 || collection.name === 'On Sale') throw new Error('Invalid collection name: use 2 to 80 characters.');
  if (collection.caption.length > 160) throw new Error('Invalid collection caption: use 160 characters or fewer.');
  const imagePrefix = `${env.SUPABASE_URL}/storage/v1/object/public/product-images/`;
  if (collection.image_url && !collection.image_url.startsWith(imagePrefix) && !/^assets\/(mens|womens|shawls|home)-category\.png$/.test(collection.image_url)) throw new Error('Invalid collection photo.');
  if (!Number.isSafeInteger(collection.sort_order) || collection.sort_order < 0 || collection.sort_order > 9999) throw new Error('Invalid collection position: use 0 to 9999.');
  return collection;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.SUPABASE_PUBLISHABLE_KEY || !env.ADMIN_USER_ID) return json({ error: 'Store setup is incomplete.' }, 503);
    try {
      if (url.pathname === '/api/config' && request.method === 'GET') {
        return json({ supabase_url: env.SUPABASE_URL, supabase_publishable_key: env.SUPABASE_PUBLISHABLE_KEY });
      }
      if (url.pathname === '/api/collections' && request.method === 'GET') {
        return json(await supabase(env, '/rest/v1/collections?select=key,name,caption,image_url,sort_order&visible=eq.true&order=sort_order.asc,created_at.asc', { headers:noStore }));
      }
      if (url.pathname === '/api/products' && request.method === 'GET') {
        const [data, visible] = await Promise.all([
          supabase(env, '/rest/v1/products?select=id,name,brand,category,description,price_pkr,sale_price_pkr,stock,image_url,gallery_urls,sort_order,sale_sort_order,created_at,product_variants(id,color_name,stock,image_url,active)&published=eq.true&archived_at=is.null&order=created_at.desc', { headers: noStore }),
          supabase(env, '/rest/v1/collections?select=key&visible=eq.true', { headers:noStore })
        ]);
        const visibleKeys = new Set(visible.map(row => row.key));
        return json(data.filter(product => visibleKeys.has(product.category)));
      }
      if (url.pathname === '/api/newsletter' && request.method === 'POST') {
        if (request.headers.get('origin') !== url.origin) return json({ error: 'Invalid signup request.' }, 403);
        const body = await request.text();
        if (body.length > 1000) return json({ error: 'Invalid signup request.' }, 413);
        let input;
        try { input = JSON.parse(body); } catch { return json({ error: 'Invalid signup request.' }, 400); }
        if (input?.website) return json({ joined: true });
        const email = String(input?.email || '').trim().toLowerCase();
        if (input?.consent !== true || email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ error: 'Enter a valid email and agree to receive updates.' }, 400);
        await supabase(env, '/rest/v1/newsletter_subscribers?on_conflict=email', {
          method: 'POST', headers: { 'content-type': 'application/json', prefer: 'resolution=ignore-duplicates,return=minimal' },
          body: JSON.stringify({ email })
        });
        return json({ joined: true }, 201);
      }
      const publicOrderMatch = url.pathname.match(/^\/api\/order\/([0-9a-f-]{36})$/i);
      if (publicOrderMatch && request.method === 'GET') {
        const rows = await supabase(env, `/rest/v1/orders?public_token=eq.${publicOrderMatch[1]}&select=order_number,status,payment_method,payment_status,total_pkr,tracking_url,courier_name,order_items(product_name,variant_name,quantity,unit_price_pkr)&limit=1`, { headers: noStore });
        return rows?.length ? json(rows[0]) : json({ error: 'Order not found' }, 404);
      }
      if (url.pathname === '/api/orders' && request.method === 'POST') {
        if (env.CHECKOUT_ENABLED !== 'true') return json({ error: 'Checkout is not open yet.' }, 503);
        if (Number(request.headers.get('content-length') || 0) > 12000) return json({ error: 'Invalid cart' }, 413);
        const input = await request.json();
        if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 20) return json({ error: 'Invalid cart' }, 400);
        const rows = input.items.map(i => ({ id: String(i.id), variant_id: i.variant_id || null, quantity: Number(i.quantity) }));
        if (rows.some(item => !/^[0-9a-f-]{36}$/i.test(item.id) || (item.variant_id && !/^[0-9a-f-]{36}$/i.test(item.variant_id)) || !Number.isSafeInteger(item.quantity) || item.quantity < 1 || item.quantity > 50)) return json({error:'Invalid cart'}, 400);
        const visible = await supabase(env, '/rest/v1/collections?select=key&visible=eq.true');
        const visibleKeys = new Set(visible.map(item => item.key));
        const requested = await supabase(env, `/rest/v1/products?select=id,category,published,archived_at&id=in.(${rows.map(item => item.id).join(',')})`);
        if (requested.length !== new Set(rows.map(item => item.id)).size || requested.some(item => !item.published || item.archived_at || !visibleKeys.has(item.category))) return json({error:'One item is unavailable. Refresh your bag and try again.'}, 409);
        const result = await supabase(env, '/rest/v1/rpc/place_store_order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_name: input.name, p_phone: input.phone, p_email: input.email, p_address: input.address, p_city: input.city, p_region: input.region, p_note: input.note || '', p_payment_method: input.payment_method, p_items: rows }) });
        return json(result, 201);
      }
      if (url.pathname.startsWith('/api/admin/')) {
        if (!await requireAdmin(request, env)) return json({ error: 'Admin sign-in required.' }, 401);
        if (url.pathname === '/api/admin/products' && request.method === 'GET') return json(await supabase(env, '/rest/v1/products?select=*,product_variants(*)&archived_at=is.null&order=created_at.desc'));
        if (url.pathname === '/api/admin/collections' && request.method === 'GET') return json(await supabase(env, '/rest/v1/collections?select=*&order=sort_order.asc,created_at.asc'));
        if (url.pathname === '/api/admin/collections' && request.method === 'POST') {
          const collection = validateCollection(await request.json(), env);
          collection.key = crypto.randomUUID();
          const rows = await supabase(env, '/rest/v1/collections?select=*', { method:'POST', headers:{'content-type':'application/json', prefer:'return=representation'}, body:JSON.stringify(collection) });
          return json(rows[0], 201);
        }
        const collectionMatch = url.pathname.match(/^\/api\/admin\/collections\/([^/]+)$/i);
        const collectionKey = collectionMatch ? decodeURIComponent(collectionMatch[1]) : null;
        if (collectionMatch && !validCollectionKey(collectionKey)) return json({error:'Invalid collection.'}, 400);
        if (collectionMatch && request.method === 'PATCH') {
          const collection = validateCollection(await request.json(), env);
          const rows = await supabase(env, `/rest/v1/collections?key=eq.${encodeURIComponent(collectionKey)}&select=*`, { method:'PATCH', headers:{'content-type':'application/json', prefer:'return=representation'}, body:JSON.stringify(collection) });
          return rows?.length ? json(rows[0]) : json({error:'Collection not found.'}, 404);
        }
        if (collectionMatch && request.method === 'DELETE') {
          const used = await supabase(env, `/rest/v1/products?category=eq.${encodeURIComponent(collectionKey)}&select=id&limit=1`);
          if (used.length) return json({error:'Move its products to another collection before deleting it.'}, 409);
          const rows = await supabase(env, `/rest/v1/collections?key=eq.${encodeURIComponent(collectionKey)}&select=key`, {method:'DELETE', headers:{prefer:'return=representation'}});
          return rows?.length ? json({deleted:true}) : json({error:'Collection not found.'}, 404);
        }
        if (url.pathname === '/api/admin/archived-products' && request.method === 'GET') return json(await supabase(env, '/rest/v1/products?select=id,name,category,image_url,archived_at&archived_at=not.is.null&order=archived_at.desc'));
        if (url.pathname === '/api/admin/orders' && request.method === 'GET') return json(await supabase(env, '/rest/v1/orders?select=*,order_items(*)&order=created_at.desc'));
        if (url.pathname === '/api/admin/ai-insights' && request.method === 'POST') {
          if (!env.AI?.run) return json({ error: 'AI insights are not connected yet.' }, 503);
          const body = await request.text();
          if (body.length > 4000) return json({ error: 'Invalid analytics summary.' }, 400);
          let input;
          try { input = JSON.parse(body); } catch { return json({ error: 'Invalid analytics summary.' }, 400); }
          const numericKeys = ['delivered_orders','revenue_pkr','known_cogs_pkr','missing_cost_lines','open_orders','open_value_pkr','low_stock_products'];
          if (!input || numericKeys.some(key => !Number.isSafeInteger(input[key]) || input[key] < 0)) return json({ error: 'Invalid analytics summary.' }, 400);
          const topProducts = Array.isArray(input.top_products) ? input.top_products.slice(0, 5).map(item => ({
            name: String(item.name || '').slice(0, 100), units: Number(item.units) || 0, revenue_pkr: Number(item.revenue_pkr) || 0
          })) : [];
          const summary = Object.fromEntries(numericKeys.map(key => [key, input[key]]));
          summary.top_products = topProducts;
          const answer = await env.AI.run('@cf/zai-org/glm-4.7-flash', {
            messages: [
              { role:'system', content:'You advise a small Pakistani clothing store. Give exactly 3 concise, practical business observations based only on the supplied aggregates. Do not invent data or imply profit is known when missing_cost_lines > 0. Product revenue excludes delivery fees. Avoid claims about customers or demand trends without evidence. Plain text only.' },
              { role:'user', content:JSON.stringify(summary) }
            ], max_completion_tokens:260, temperature:0.2
          });
          const advice = String(answer?.choices?.[0]?.message?.content || answer?.response || '').trim().slice(0, 1800);
          return advice ? json({ advice }) : json({ error:'AI could not produce an insight. Try again later.' }, 503);
        }
        if (url.pathname === '/api/admin/subscribers' && request.method === 'GET') return json(await supabase(env, '/rest/v1/newsletter_subscribers?select=email,consented_at&order=consented_at.desc&limit=1000'));
        const costMatch = url.pathname.match(/^\/api\/admin\/order-items\/([0-9]+)\/cost$/);
        if (costMatch && request.method === 'PATCH') {
          const { unit_cost_pkr } = await request.json();
          if (!Number.isSafeInteger(unit_cost_pkr) || unit_cost_pkr < 0) return json({ error:'Invalid unit cost.' }, 400);
          const rows = await supabase(env, `/rest/v1/order_items?id=eq.${costMatch[1]}&select=id,unit_cost_pkr`, {
            method:'PATCH', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify({unit_cost_pkr})
          });
          return rows?.length ? json(rows[0]) : json({ error:'Order item not found.' }, 404);
        }
        if (url.pathname === '/api/admin/images' && request.method === 'POST') {
          const file = (await request.formData()).get('image');
          if (!(file instanceof File) || file.size < 1 || file.size > 5_000_000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) return json({ error: 'Choose a JPG, PNG, or WebP image under 5 MB.' }, 400);
          const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
          const filename = `${crypto.randomUUID()}.${extension}`;
          await supabase(env, `/storage/v1/object/product-images/${filename}`, { method: 'POST', headers: { 'content-type': file.type, 'x-upsert': 'false' }, body: file.stream(), duplex: 'half' });
          return json({ image_url: `${env.SUPABASE_URL}/storage/v1/object/public/product-images/${filename}` }, 201);
        }
        if (url.pathname === '/api/admin/collection-order' && request.method === 'POST') {
          const input = await request.json();
          const ids = input?.product_ids;
          if (!(input?.collection === 'On Sale' || await collectionExists(env, input?.collection)) || !Array.isArray(ids) || ids.length > 500 || ids.some(id => !/^[0-9a-f-]{36}$/i.test(id)) || new Set(ids).size !== ids.length) throw new Error('Invalid collection order');
          await supabase(env, '/rest/v1/rpc/reorder_store_products', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ p_collection:input.collection, p_product_ids:ids }) });
          return json({ saved:true });
        }
        if (url.pathname === '/api/admin/products' && request.method === 'POST') {
          const input = await request.json();
          const product = validateProduct(input, env);
          if (!await collectionExists(env, product.category)) throw new Error('Invalid collection: choose an existing collection.');
          const data = await supabase(env, '/rest/v1/products?select=*', { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(product) });
          return json(data?.[0], 201);
        }
        if (url.pathname === '/api/admin/variants' && request.method === 'POST') {
          const variant = validateVariant(await request.json(), env);
          const data = await supabase(env, '/rest/v1/product_variants?select=*', { method:'POST', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify(variant) });
          return json(data?.[0], 201);
        }
        const variantMatch = url.pathname.match(/^\/api\/admin\/variants\/([0-9a-f-]{36})$/i);
        if (variantMatch && request.method === 'PATCH') {
          const variant = validateVariant(await request.json(), env);
          const data = await supabase(env, `/rest/v1/product_variants?id=eq.${variantMatch[1]}&product_id=eq.${variant.product_id}&select=*`, { method:'PATCH', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify(variant) });
          return data?.length ? json(data[0]) : json({ error:'Colour not found' }, 404);
        }
        const variantStockMatch = url.pathname.match(/^\/api\/admin\/variants\/([0-9a-f-]{36})\/stock$/i);
        if (variantStockMatch && request.method === 'PATCH') {
          const stock = validateStock(await request.json());
          const data = await supabase(env, `/rest/v1/product_variants?id=eq.${variantStockMatch[1]}&select=id,stock`, { method:'PATCH', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify({stock}) });
          return data?.length ? json(data[0]) : json({ error:'Colour not found' }, 404);
        }
        const productStockMatch = url.pathname.match(/^\/api\/admin\/products\/([0-9a-f-]{36})\/stock$/i);
        if (productStockMatch && request.method === 'PATCH') {
          const stock = validateStock(await request.json());
          const data = await supabase(env, `/rest/v1/products?id=eq.${productStockMatch[1]}&archived_at=is.null&select=id,stock`, { method:'PATCH', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify({stock,updated_at:new Date().toISOString()}) });
          return data?.length ? json(data[0]) : json({ error:'Product not found' }, 404);
        }
        const productArchiveMatch = url.pathname.match(/^\/api\/admin\/products\/([0-9a-f-]{36})\/(archive|restore)$/i);
        if (productArchiveMatch && request.method === 'PATCH') {
          const archived_at = productArchiveMatch[2] === 'archive' ? new Date().toISOString() : null;
          const data = await supabase(env, `/rest/v1/products?id=eq.${productArchiveMatch[1]}&select=id,archived_at,published`, { method:'PATCH', headers:{ 'content-type':'application/json', prefer:'return=representation' }, body:JSON.stringify({archived_at,published:false,updated_at:new Date().toISOString()}) });
          return data?.length ? json(data[0]) : json({ error:'Product not found' }, 404);
        }
        const productMatch = url.pathname.match(/^\/api\/admin\/products\/([0-9a-f-]{36})$/i);
        if (productMatch && request.method === 'DELETE') {
          const id = productMatch[1];
          const rows = await supabase(env, `/rest/v1/products?id=eq.${id}&select=id,name,image_url,gallery_urls,product_variants(image_url)`);
          const product = rows?.[0];
          if (!product) return json({ error:'Product not found' }, 404);
          const removed = await supabase(env, `/rest/v1/products?id=eq.${id}&select=id`, { method:'DELETE', headers:{ prefer:'return=representation' } });
          if (!removed?.length) return json({ error:'Product not found' }, 404);
          const prefix = `${env.SUPABASE_URL}/storage/v1/object/public/product-images/`;
          const urls = new Set([product.image_url, ...(product.gallery_urls || []), ...(product.product_variants || []).map(variant => variant.image_url)]);
          const files = [...urls].filter(imageUrl => typeof imageUrl === 'string' && imageUrl.startsWith(prefix))
            .map(imageUrl => imageUrl.slice(prefix.length)).filter(filename => /^[0-9a-f-]{36}\.(jpg|png|webp)$/i.test(filename));
          let photosNotDeleted = 0;
          for (const filename of files) {
            try { await supabase(env, `/storage/v1/object/product-images/${filename}`, { method:'DELETE' }); }
            catch { photosNotDeleted += 1; }
          }
          return json({ deleted:true, photos_not_deleted:photosNotDeleted });
        }
        if (productMatch && request.method === 'PATCH') {
          const input = await request.json();
          const product = validateProduct(input, env);
          if (!await collectionExists(env, product.category)) throw new Error('Invalid collection: choose an existing collection.');
          const data = await supabase(env, `/rest/v1/products?id=eq.${productMatch[1]}&archived_at=is.null&select=*`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(product) });
          return data?.length ? json(data[0]) : json({ error: 'Product not found' }, 404);
        }
        const orderMatch = url.pathname.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})$/i);
        if (orderMatch && request.method === 'PATCH') {
          const { status, tracking_url, courier_name } = await request.json();
          if (!['Pending stock confirmation','Awaiting payment','Confirmed','Packed','Dispatched','Delivered','Cancelled'].includes(status)) return json({ error: 'Invalid order status' }, 400);
          return json(await supabase(env, '/rest/v1/rpc/update_store_order', { method:'POST', headers:{ 'content-type':'application/json' }, body:JSON.stringify({ p_order_id:orderMatch[1], p_status:status, p_tracking_url:tracking_url || '', p_courier_name:courier_name || '' }) }));
        }
      }
      return json({ error: 'Not found' }, 404);
    } catch (error) {
      return json({ error: safeError(error) }, /Invalid|unavailable|Too many|Choose a colour|Verify payment|Cancelled orders/.test(String(error.message)) ? 400 : 500);
    }
  }
};
