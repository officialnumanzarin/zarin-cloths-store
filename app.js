const CATEGORY_IMAGES = {
  "Men's Unstitched": 'assets/mens-category.png',
  "Women's Clothing": 'assets/womens-category.png',
  Shawls: 'assets/shawls-category.png',
  'Home & Accessories': 'assets/home-category.png'
};
const CATEGORIES = Object.keys(CATEGORY_IMAGES);
const $ = selector => document.querySelector(selector);
const money = value => `Rs ${Number(value || 0).toLocaleString('en-PK')}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const imageFor = product => product.image_url || CATEGORY_IMAGES[product.category] || CATEGORY_IMAGES.Shawls;
const priceFor = product => product.sale_price_pkr ?? product.price_pkr;
let products = [];
let adminProducts = [];
let orders = [];
let cart = [];
let category = '';
let adminToken = '';
let invitationToken = '';
let authConfig = null;
const notify = message => {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(notify.timer);
  notify.timer = setTimeout(() => el.classList.remove('show'), 4000);
};
const count = () => cart.reduce((sum, item) => sum + item.quantity, 0);
const subtotal = () => cart.reduce((sum, item) => sum + item.quantity * item.price, 0);
const delivery = () => count() ? 250 + 50 * (count() - 1) : 0;
async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (adminToken) headers.authorization = `Bearer ${adminToken}`;
  if (options.body && !(options.body instanceof FormData)) headers['content-type'] = 'application/json';
  const response = await fetch(path, { ...options, headers, cache: 'no-store' });
  let data;
  try { data = await response.json(); } catch { data = null; }
  if (!response.ok) throw new Error(data?.error || 'The store could not complete that request.');
  return data;
}
function renderCategories() {
  const captions = ['A considered classic','Soft details, lovely layers','A little warmth','Thoughtful finishing touches'];
  $('#categoryGrid').innerHTML = [...CATEGORIES, 'On Sale'].map((name, index) => `
    <button class="category-card ${name === 'On Sale' ? 'sale-card' : ''}" data-category="${escapeHtml(name)}">
      ${name === 'On Sale' ? '<span class="sale-art"></span>' : `<img src="${CATEGORY_IMAGES[name]}" alt="" loading="lazy">`}
      <span class="category-overlay"><strong>${escapeHtml(name)}</strong><small>${name === 'On Sale' ? 'Special finds, special prices' : captions[index]}</small></span>
    </button>`).join('');
}
function filteredProducts() {
  const query = $('#searchInput').value.trim().toLowerCase();
  const list = products.filter(product =>
    (!category || (category === 'On Sale' ? product.sale_price_pkr !== null : product.category === category)) &&
    (!query || `${product.name} ${product.category} ${product.description}`.toLowerCase().includes(query)));
  if ($('#sortSelect').value === 'price-low') list.sort((a,b) => priceFor(a) - priceFor(b));
  if ($('#sortSelect').value === 'price-high') list.sort((a,b) => priceFor(b) - priceFor(a));
  return list;
}
function renderProducts() {
  $('#collectionTitle').textContent = category || 'Shop the collection';
  const list = filteredProducts();
  $('#productGrid').innerHTML = list.map(product => `
    <article class="product-card">
      <div class="product-image"><img src="${escapeHtml(imageFor(product))}" alt="${escapeHtml(product.name)}" loading="lazy">
      ${product.sale_price_pkr !== null ? '<span class="product-badge">Special price</span>' : ''}
      <button class="quick-add" data-add="${product.id}">Add to bag +</button></div>
      <div class="product-details"><span class="product-category">${escapeHtml(product.category)}</span>
      <h3 class="product-title">${escapeHtml(product.name)}</h3>
      <div class="product-price">${money(priceFor(product))}${product.sale_price_pkr !== null ? `<span class="old-price">${money(product.price_pkr)}</span>` : ''}</div>
      <p class="muted">Availability confirmed after your order request</p><button class="product-details-link" data-view="${product.id}">View details</button></div>
    </article>`).join('');
  $('#emptyState').hidden = list.length > 0;
}
function setCategory(value) {
  category = value;
  $('#searchInput').value = '';
  $('#mainNav').classList.remove('open');
  renderProducts();
  $('#shop').scrollIntoView({behavior:'smooth'});
}
function addToCart(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  const existing = cart.find(item => item.id === id);
  if (existing) existing.quantity += 1;
  else cart.push({id, name:product.name, image:imageFor(product), price:priceFor(product), quantity:1});
  renderCart();
  notify('Added to your bag. Stock will be confirmed after checkout.');
}
function showProduct(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  $('#detailImage').src = imageFor(product);
  $('#detailImage').alt = product.name;
  $('#detailCategory').textContent = product.category;
  $('#detailName').textContent = product.name;
  $('#detailPrice').textContent = product.sale_price_pkr === null
    ? money(product.price_pkr) : `${money(product.sale_price_pkr)}  ·  Was ${money(product.price_pkr)}`;
  $('#detailDescription').textContent = product.description || 'Contact us for more details about this item.';
  $('#detailAdd').dataset.add = product.id;
  openOverlay('productOverlay');
}
function renderCart() {
  $('#cartCount').textContent = count();
  $('#drawerCount').textContent = `(${count()})`;
  $('#cartItems').innerHTML = cart.length ? cart.map(item => `
    <div class="cart-row"><img src="${escapeHtml(item.image)}" alt=""><div><h3>${escapeHtml(item.name)}</h3>
    <p>${money(item.price)} each</p><div class="quantity-control">
    <button data-qty="-1" data-id="${item.id}" aria-label="Remove one">−</button><span>${item.quantity}</span>
    <button data-qty="1" data-id="${item.id}" aria-label="Add one">+</button></div></div>
    <button class="remove-link" data-remove="${item.id}">Remove</button></div>`).join('') :
    '<div class="empty-state">Your bag is waiting for something lovely.</div>';
  $('#cartSubtotal').textContent = money(subtotal());
  $('#cartShipping').textContent = money(delivery());
  $('#cartTotal').textContent = money(subtotal() + delivery());
  $('#shippingNote').textContent = count() ? `Delivery: Rs 250 for the first item, plus Rs 50 for each additional item. Stock is confirmed before we accept your request.` : 'Nationwide delivery across Pakistan.';
}
function openOverlay(id) { $('#' + id).hidden = false; document.body.style.overflow = 'hidden'; }
function closeOverlay(id) {
  $('#' + id).hidden = true;
  if (!document.querySelector('.overlay:not([hidden])')) document.body.style.overflow = '';
}
function showAdminSignedIn(signedIn) {
  $('#adminLogin').hidden = signedIn;
  $('#adminSetup').hidden = true;
  $('#adminContent').hidden = !signedIn;
}
async function finishInvitation(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const password = form.elements.password.value;
  if (password !== form.elements.confirmPassword.value) return notify('Passwords do not match.');
  if (!invitationToken) return notify('The invitation link is missing or has expired.');
  try {
    authConfig ||= await api('/api/config');
    const response = await fetch(`${authConfig.supabase_url}/auth/v1/user`, {
      method:'PUT', headers:{
        'content-type':'application/json', apikey:authConfig.supabase_publishable_key,
        authorization:`Bearer ${invitationToken}`
      }, body:JSON.stringify({password})
    });
    form.reset();
    if (!response.ok) throw new Error('Could not set the password. Please request a fresh invitation.');
    invitationToken = '';
    history.replaceState(null, '', location.pathname + location.search);
    showAdminSignedIn(false);
    notify('Password set. Sign in with your owner email.');
  } catch (error) { form.reset(); notify(error.message); }
}
async function loadAdmin() {
  [adminProducts, orders] = await Promise.all([api('/api/admin/products'), api('/api/admin/orders')]);
  showAdminSignedIn(true);
  renderAdmin();
}
function renderAdmin() {
  $('#adminProductCount').textContent = adminProducts.length;
  $('#adminLowStock').textContent = adminProducts.filter(p => p.stock <= 5).length;
  $('#orderBadge').textContent = orders.filter(o => o.status === 'Pending stock confirmation').length;
  $('#adminProductList').innerHTML = adminProducts.map(product => `
    <div class="admin-item"><img src="${escapeHtml(imageFor(product))}" alt="">
    <div><h4>${escapeHtml(product.name)}</h4><p>${escapeHtml(product.category)} · ${money(priceFor(product))} · Shopify stock snapshot: ${product.stock} · ${product.published ? 'Visible' : 'Hidden'}</p></div>
    <div class="admin-item-actions"><button data-edit="${product.id}">Edit</button></div></div>`).join('') || '<p class="muted">No products yet.</p>';
  $('#adminOrderList').innerHTML = orders.length ? orders.map(order => `
    <div class="order-card"><h4>${escapeHtml(order.customer_name)} · ${money(order.total_pkr)}</h4>
    <p>${new Date(order.created_at).toLocaleString('en-PK')} · ${escapeHtml(order.phone)}<br>
    ${escapeHtml(order.address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.region)}<br>
    ${order.order_items.map(item => `${escapeHtml(item.product_name)} × ${item.quantity}`).join(' · ')}<br>
    Delivery ${money(order.delivery_pkr)} · Cash on delivery</p>
    <label>Status <select data-order-status="${order.id}">${['Pending stock confirmation','Confirmed','Packed','Dispatched','Delivered','Cancelled'].map(status =>
      `<option ${order.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></label>
    <p class="muted">Check current Shopify stock before selecting Confirmed.</p></div>`).join('') :
    '<div class="empty-state">Order requests will appear here.</div>';
}
async function login(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const email = form.elements.email.value.trim().toLowerCase();
  if (email !== 'officialnumanzarin@gmail.com') return notify('Use the store owner email.');
  try {
    authConfig ||= await api('/api/config');
    const response = await fetch(`${authConfig.supabase_url}/auth/v1/token?grant_type=password`, {
      method:'POST', headers:{'content-type':'application/json',apikey:authConfig.supabase_publishable_key},
      body:JSON.stringify({email,password:form.elements.password.value})
    });
    const session = await response.json();
    form.elements.password.value = '';
    if (!response.ok || !session.access_token) throw new Error('Sign-in failed. Accept the Supabase invitation and set your password first.');
    adminToken = session.access_token;
    await loadAdmin();
  } catch (error) { adminToken = ''; notify(error.message); }
}
async function saveProduct(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    let image_url = form.elements.imageUrl.value.trim() || null;
    const file = form.elements.image.files[0];
    if (file) {
      const body = new FormData(); body.append('image',file);
      image_url = (await api('/api/admin/images',{method:'POST',body})).image_url;
    }
    const product = {
      name:form.elements.name.value.trim(), category:form.elements.category.value,
      description:form.elements.description.value.trim(), price_pkr:Number(form.elements.price.value),
      sale_price_pkr:form.elements.salePrice.value ? Number(form.elements.salePrice.value) : null,
      stock:Number(form.elements.stock.value), image_url, published:form.elements.published.checked
    };
    const id = form.elements.productId.value;
    await api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
      method:id ? 'PATCH' : 'POST', body:JSON.stringify(product)
    });
    form.reset(); form.elements.productId.value = ''; $('#productFormTitle').textContent = 'Add a product';
    await loadAdmin(); await loadProducts(); notify('Product saved.');
  } catch (error) { notify(error.message); } finally { button.disabled = false; }
}
async function loadProducts() {
  products = await api('/api/products');
  cart = cart.filter(item => products.some(product => product.id === item.id));
  for (const item of cart) {
    const product = products.find(p => p.id === item.id);
    item.price = priceFor(product); item.name = product.name; item.image = imageFor(product);
  }
  renderProducts(); renderCart();
}
document.addEventListener('click', async event => {
  const target = event.target.closest('button, a');
  if (!target) return;
  if (target.dataset.category) setCategory(target.dataset.category);
  if (target.dataset.view) showProduct(target.dataset.view);
  if (target.dataset.add) addToCart(target.dataset.add);
  if (target.dataset.close) closeOverlay(target.dataset.close);
  if (target.dataset.remove) { cart = cart.filter(item => item.id !== target.dataset.remove); renderCart(); }
  if (target.dataset.qty) {
    const item = cart.find(row => row.id === target.dataset.id);
    if (item) { item.quantity += Number(target.dataset.qty); if (item.quantity < 1) cart = cart.filter(row => row.id !== item.id); renderCart(); }
  }
  if (target.dataset.edit) {
    const product = adminProducts.find(row => row.id === target.dataset.edit);
    const form = $('#productForm');
    for (const [key,value] of Object.entries({
      productId:product.id,name:product.name,category:product.category,price:product.price_pkr,
      stock:product.stock,salePrice:product.sale_price_pkr ?? '',description:product.description,
      imageUrl:product.image_url ?? ''
    })) form.elements[key].value = value;
    form.elements.published.checked = product.published;
    $('#productFormTitle').textContent = 'Edit product';
    form.scrollIntoView({behavior:'smooth'});
  }
});
document.addEventListener('change', async event => {
  if (!event.target.dataset.orderStatus) return;
  const select = event.target;
  const order = orders.find(item => item.id === select.dataset.orderStatus);
  if (select.value === 'Confirmed' && order.status === 'Pending stock confirmation' &&
      !confirm('Have you checked current Shopify stock for every item in this order?')) {
    select.value = order.status; return;
  }
  try {
    await api(`/api/admin/orders/${order.id}`,{method:'PATCH',body:JSON.stringify({status:select.value})});
    order.status = select.value; renderAdmin(); notify('Order status updated.');
  } catch (error) { select.value = order.status; notify(error.message); }
});
document.querySelectorAll('.overlay').forEach(overlay =>
  overlay.addEventListener('click', event => { if (event.target === overlay) closeOverlay(overlay.id); }));
$('#cartButton').addEventListener('click', () => { renderCart(); openOverlay('cartOverlay'); });
$('#checkoutButton').addEventListener('click', () => {
  if (!cart.length) return notify('Add an item first.');
  closeOverlay('cartOverlay');
  $('#checkoutSummary').innerHTML = `${count()} item(s) · ${money(subtotal())} subtotal<br>
    Delivery: ${money(delivery())}<br><b>Estimated total due on delivery: ${money(subtotal()+delivery())}</b>`;
  openOverlay('checkoutOverlay');
});
$('#checkoutForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const fields = Object.fromEntries(new FormData(form));
    const result = await api('/api/orders',{method:'POST',body:JSON.stringify({...fields,items:cart.map(item => ({id:item.id,quantity:item.quantity}))})});
    cart = []; renderCart(); form.reset(); closeOverlay('checkoutOverlay');
    $('#confirmationReference').textContent = result.order_id.slice(0,8).toUpperCase();
    openOverlay('confirmationOverlay');
  } catch (error) { notify(error.message); } finally { button.disabled = false; }
});
$('#adminButton').addEventListener('click', async () => {
  openOverlay('adminOverlay');
  if (adminToken) try { await loadAdmin(); } catch { adminToken = ''; showAdminSignedIn(false); }
});
$('#adminLoginForm').addEventListener('submit', login);
$('#adminSetupForm').addEventListener('submit', finishInvitation);
$('#adminSignOut').addEventListener('click', () => {
  adminToken = ''; adminProducts = []; orders = []; showAdminSignedIn(false); notify('Signed out.');
});
$('#productForm').addEventListener('submit', saveProduct);
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab === button));
  $('#adminProducts').hidden = button.dataset.tab !== 'products';
  $('#adminOrders').hidden = button.dataset.tab !== 'orders';
}));
document.querySelectorAll('[data-category-link]').forEach(link =>
  link.addEventListener('click', () => setCategory(link.dataset.categoryLink)));
$('#searchInput').addEventListener('input',renderProducts);
$('#sortSelect').addEventListener('change',renderProducts);
$('#searchButton').addEventListener('click', () => { $('#shop').scrollIntoView({behavior:'smooth'}); $('#searchInput').focus({preventScroll:true}); });
$('#menuToggle').addEventListener('click', () => $('#mainNav').classList.toggle('open'));
$('#year').textContent = new Date().getFullYear();
renderCategories();
renderCart();
const inviteParams = new URLSearchParams(location.hash.slice(1));
if (inviteParams.get('type') === 'invite' && inviteParams.get('access_token')) {
  invitationToken = inviteParams.get('access_token');
  $('#adminLogin').hidden = true;
  $('#adminSetup').hidden = false;
  openOverlay('adminOverlay');
}
loadProducts().catch(() => {
  $('#productGrid').innerHTML = '<p class="muted">The collection is temporarily unavailable. Please try again later.</p>';
});
