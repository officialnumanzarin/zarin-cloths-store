// Cloudflare Worker for Zarin Cloths. Deploy only after the Supabase schema,
// admin user ID, and Worker secrets are configured.
const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
});
const allowedCategories = new Set(["Men's Unstitched", "Women's Clothing", 'Shawls', 'Home & Accessories']);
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
  if (!response.ok) throw new Error(`Database request failed (${response.status}): ${body.slice(0, 250)}`);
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
    category: String(input.category || ''),
    description: String(input.description || '').trim(),
    price_pkr: Number(input.price_pkr),
    sale_price_pkr: input.sale_price_pkr == null || input.sale_price_pkr === '' ? null : Number(input.sale_price_pkr),
    stock: Number(input.stock),
    image_url: input.image_url ? String(input.image_url) : null,
    published: input.published === true,
    updated_at: new Date().toISOString()
  };
  if (p.name.length < 2 || p.name.length > 160 || !allowedCategories.has(p.category) || p.description.length > 3000 || !Number.isSafeInteger(p.price_pkr) || p.price_pkr <= 0 || !Number.isSafeInteger(p.stock) || p.stock < 0 || (p.sale_price_pkr !== null && (!Number.isSafeInteger(p.sale_price_pkr) || p.sale_price_pkr <= 0 || p.sale_price_pkr >= p.price_pkr))) throw new Error('Invalid product details');
  if (p.image_url && (!(
    p.image_url.startsWith(`${env.SUPABASE_URL}/storage/v1/object/public/product-images/`) ||
    p.image_url.startsWith('https://cdn.shopify.com/')
  ) || p.image_url.length > 1000)) throw new Error('Invalid product image');
  return p;
}

const safeError = error => {
  const msg = String(error?.message || 'Request failed');
  return /Invalid|unavailable|Too many/.test(msg) ? msg : 'The request could not be completed.';
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS ? env.ASSETS.fetch(request) : new Response('Not found', { status: 404 });
    if (!env.SUPABASE_URL || !env.SUPABASE_SECRET_KEY || !env.SUPABASE_PUBLISHABLE_KEY || !env.ADMIN_USER_ID) return json({ error: 'Store setup is incomplete.' }, 503);
    try {
      if (url.pathname === '/api/config' && request.method === 'GET') {
        return json({ supabase_url: env.SUPABASE_URL, supabase_publishable_key: env.SUPABASE_PUBLISHABLE_KEY });
      }
      if (url.pathname === '/api/products' && request.method === 'GET') {
        const data = await supabase(env, '/rest/v1/products?select=id,name,category,description,price_pkr,sale_price_pkr,stock,image_url&published=eq.true&order=created_at.desc', { headers: noStore });
        return json(data);
      }
      if (url.pathname === '/api/orders' && request.method === 'POST') {
        if (env.CHECKOUT_ENABLED !== 'true') return json({ error: 'Checkout is not open yet.' }, 503);
        if (Number(request.headers.get('content-length') || 0) > 12000) return json({ error: 'Invalid cart' }, 413);
        const input = await request.json();
        if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 20) return json({ error: 'Invalid cart' }, 400);
        const rows = input.items.map(i => ({ id: String(i.id), quantity: Number(i.quantity) }));
        const result = await supabase(env, '/rest/v1/rpc/place_cod_order', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ p_name: input.name, p_phone: input.phone, p_address: input.address, p_city: input.city, p_region: input.region, p_note: input.note || '', p_items: rows }) });
        return json({ order_id: result }, 201);
      }
      if (url.pathname.startsWith('/api/admin/')) {
        if (!await requireAdmin(request, env)) return json({ error: 'Admin sign-in required.' }, 401);
        if (url.pathname === '/api/admin/products' && request.method === 'GET') return json(await supabase(env, '/rest/v1/products?select=*&order=created_at.desc'));
        if (url.pathname === '/api/admin/orders' && request.method === 'GET') return json(await supabase(env, '/rest/v1/orders?select=*,order_items(*)&order=created_at.desc'));
        if (url.pathname === '/api/admin/images' && request.method === 'POST') {
          const file = (await request.formData()).get('image');
          if (!(file instanceof File) || file.size < 1 || file.size > 5_000_000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) return json({ error: 'Choose a JPG, PNG, or WebP image under 5 MB.' }, 400);
          const extension = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' }[file.type];
          const filename = `${crypto.randomUUID()}.${extension}`;
          await supabase(env, `/storage/v1/object/product-images/${filename}`, { method: 'POST', headers: { 'content-type': file.type, 'x-upsert': 'false' }, body: file.stream(), duplex: 'half' });
          return json({ image_url: `${env.SUPABASE_URL}/storage/v1/object/public/product-images/${filename}` }, 201);
        }
        if (url.pathname === '/api/admin/products' && request.method === 'POST') {
          const input = await request.json();
          const product = validateProduct(input, env);
          const data = await supabase(env, '/rest/v1/products?select=*', { method: 'POST', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(product) });
          return json(data?.[0], 201);
        }
        const productMatch = url.pathname.match(/^\/api\/admin\/products\/([0-9a-f-]{36})$/i);
        if (productMatch && request.method === 'PATCH') {
          const input = await request.json();
          const product = validateProduct(input, env);
          const data = await supabase(env, `/rest/v1/products?id=eq.${productMatch[1]}&select=*`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify(product) });
          return data?.length ? json(data[0]) : json({ error: 'Product not found' }, 404);
        }
        const orderMatch = url.pathname.match(/^\/api\/admin\/orders\/([0-9a-f-]{36})$/i);
        if (orderMatch && request.method === 'PATCH') {
          const { status } = await request.json();
          if (!['Pending stock confirmation','Confirmed','Packed','Dispatched','Delivered','Cancelled'].includes(status)) return json({ error: 'Invalid order status' }, 400);
          const data = await supabase(env, `/rest/v1/orders?id=eq.${orderMatch[1]}&select=id,status`, { method: 'PATCH', headers: { 'content-type': 'application/json', prefer: 'return=representation' }, body: JSON.stringify({ status }) });
          return data?.length ? json(data[0]) : json({ error: 'Order not found' }, 404);
        }
      }
      return json({ error: 'Not found' }, 404);
    } catch (error) {
      return json({ error: safeError(error) }, /Invalid|unavailable|Too many/.test(String(error.message)) ? 400 : 500);
    }
  }
};
