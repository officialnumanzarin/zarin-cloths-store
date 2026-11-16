const $ = selector => document.querySelector(selector);
const money = value => `Rs ${Number(value || 0).toLocaleString('en-PK')}`;
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const collectionFor = key => [...adminCollections, ...collections].find(item => item.key === key);
const collectionName = key => collectionFor(key)?.name || key;
const imageFor = product => product.image_url || collectionFor(product.category)?.image_url || 'assets/shawls-category.png';
const galleryFor = product => product.gallery_urls?.length ? product.gallery_urls : (product.image_url ? [product.image_url] : []);
const priceFor = product => product.sale_price_pkr ?? product.price_pkr;
let products = [];
let collections = [];
let adminCollections = [];
let adminProducts = [];
let archivedProducts = [];
let orders = [];
let subscribers = [];
let cart = [];
let category = '';
let brand = '';
let selectedVariant = null;
let selectedGalleryIndex = 0;
let editingGalleryUrls = [];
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
const heroCaptions = ['A season of soft details', 'Three ways to wear a classic', 'Thoughtful touches for home'];
let heroIndex = 0;
let heroPaused = false;
function showHeroSlide(index) {
  heroIndex = (index + heroCaptions.length) % heroCaptions.length;
  $('#heroTrack').style.transform = `translateX(-${heroIndex * 100}%)`;
  $('#heroCaption').textContent = heroCaptions[heroIndex];
  $('#heroPosition').textContent = `${String(heroIndex + 1).padStart(2, '0')} / 03`;
  document.querySelectorAll('[data-hero-slide]').forEach((button, i) => {
    button.classList.toggle('active', i === heroIndex);
    if (i === heroIndex) button.setAttribute('aria-current', 'true');
    else button.removeAttribute('aria-current');
  });
}
const heroCarousel = $('#heroCarousel');
heroCarousel.addEventListener('mouseenter', () => { heroPaused = true; });
heroCarousel.addEventListener('mouseleave', () => { heroPaused = false; });
heroCarousel.addEventListener('focusin', () => { heroPaused = true; });
heroCarousel.addEventListener('focusout', event => { if (!heroCarousel.contains(event.relatedTarget)) heroPaused = false; });
$('#heroPrev').addEventListener('click', () => showHeroSlide(heroIndex - 1));
$('#heroNext').addEventListener('click', () => showHeroSlide(heroIndex + 1));
document.querySelectorAll('[data-hero-slide]').forEach(button => button.addEventListener('click', () => showHeroSlide(Number(button.dataset.heroSlide))));
let heroTouchStart = null;
heroCarousel.addEventListener('touchstart', event => {
  if (event.touches.length === 1) heroTouchStart = { x:event.touches[0].clientX, y:event.touches[0].clientY };
}, { passive:true });
heroCarousel.addEventListener('touchend', event => {
  if (!heroTouchStart || !event.changedTouches.length) return;
  const dx = event.changedTouches[0].clientX - heroTouchStart.x;
  const dy = event.changedTouches[0].clientY - heroTouchStart.y;
  heroTouchStart = null;
  if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.25) showHeroSlide(heroIndex + (dx < 0 ? 1 : -1));
}, { passive:true });
heroCarousel.addEventListener('touchcancel', () => { heroTouchStart = null; });
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  setInterval(() => { if (!heroPaused && !document.hidden) showHeroSlide(heroIndex + 1); }, 5500);
}
const count = () => cart.reduce((sum, item) => sum + item.quantity, 0);
const subtotal = () => cart.reduce((sum, item) => sum + item.quantity * item.price, 0);
const delivery = () => count() ? 250 + 50 * (count() - 1) : 0;
const brandFor = product => product.brand || (/^J[.\s]/i.test(product.name) ? 'J.' : /^Pasha\b/i.test(product.name) ? 'Pasha' : /^Libas-e-yousuf\b/i.test(product.name) ? 'Libas-e-yousuf' : 'Other');
const variantsFor = product => (product.product_variants || []).filter(variant => variant.active);
const stockFor = product => (product.product_variants || []).length ? variantsFor(product).reduce((sum, variant) => sum + variant.stock, 0) : product.stock;
const orderNumber = number => `ZC-${String(number).padStart(6, '0')}`;
const orderLink = token => `${location.origin}${location.pathname}?order=${encodeURIComponent(token)}`;
const whatsAppLink = (phone, message) => `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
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
  $('#categoryGrid').innerHTML = collections.map(item => `
    <button class="category-card" data-category="${escapeHtml(item.key)}">
      ${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="" loading="lazy">` : '<span class="collection-art"></span>'}
      <span class="category-overlay"><strong>${escapeHtml(item.name)}</strong><small>${escapeHtml(item.caption || 'Explore the collection')}</small></span>
    </button>`).join('') + '<button class="category-card sale-card" data-category="On Sale"><span class="sale-art"></span><span class="category-overlay"><strong>On Sale</strong><small>Special finds, special prices</small></span></button>';
  $('#collectionNav').innerHTML = collections.map(item => `<a href="#shop" data-category-link="${escapeHtml(item.key)}">${escapeHtml(item.name)}</a>`).join('');
}
function filteredProducts() {
  const query = $('#searchInput').value.trim().toLowerCase();
  const list = products.filter(product =>
    (!category || (category === 'On Sale' ? product.sale_price_pkr !== null : product.category === category)) &&
    (!brand || brandFor(product) === brand) &&
    (!query || `${product.name} ${brandFor(product)} ${collectionName(product.category)} ${product.description}`.toLowerCase().includes(query)));
  if ($('#sortSelect').value === 'price-low') list.sort((a,b) => priceFor(a) - priceFor(b));
  if ($('#sortSelect').value === 'price-high') list.sort((a,b) => priceFor(b) - priceFor(a));
  if ($('#sortSelect').value === 'featured') list.sort((a,b) =>
    (category === 'On Sale' ? a.sale_sort_order - b.sale_sort_order : a.sort_order - b.sort_order) ||
    new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return list;
}
function renderBrandFilters() {
  const filters = $('#brandFilters');
  filters.hidden = category !== "Men's Unstitched";
  if (filters.hidden) return;
  const brands = [...new Set(products.filter(product => product.category === "Men's Unstitched").map(brandFor))].sort();
  filters.innerHTML = `<span>Shop by brand</span><button class="${brand ? '' : 'active'}" data-brand="">All</button>${brands.map(name => `<button class="${brand === name ? 'active' : ''}" data-brand="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('')}`;
}
function renderProducts() {
  $('#collectionTitle').textContent = brand || collectionName(category) || 'Shop the collection';
  renderBrandFilters();
  const list = filteredProducts();
  $('#productGrid').innerHTML = list.map(product => `
    <article class="product-card">
      <div class="product-image"><button type="button" class="product-image-link" data-view="${product.id}" aria-label="View ${escapeHtml(product.name)} details"><img src="${escapeHtml(imageFor(product))}" alt="${escapeHtml(product.name)}" loading="lazy"></button>
      ${product.sale_price_pkr !== null ? '<span class="product-badge">Special price</span>' : ''}
      <button class="quick-add" data-add="${product.id}" ${stockFor(product) < 1 ? 'disabled' : ''}>${stockFor(product) < 1 ? 'Sold out' : variantsFor(product).length ? 'Choose colour +' : 'Add to bag +'}</button></div>
      <div class="product-details" data-view="${product.id}"><span class="product-category">${escapeHtml(collectionName(product.category))}</span>
      <h3 class="product-title"><button type="button" class="product-title-button" data-view="${product.id}">${escapeHtml(product.name)}</button></h3>
      <div class="product-price">${money(priceFor(product))}${product.sale_price_pkr !== null ? `<span class="old-price">${money(product.price_pkr)}</span>` : ''}</div>
      <p class="muted">${stockFor(product) > 0 ? 'Available for delivery' : 'Currently sold out'}</p><button class="product-details-link" data-view="${product.id}">View details</button></div>
    </article>`).join('');
  $('#emptyState').hidden = list.length > 0;
}
function setCategory(value) {
  category = value;
  brand = '';
  $('#searchInput').value = '';
  $('#mainNav').classList.remove('open');
  renderProducts();
  $('#shop').scrollIntoView({behavior:'smooth'});
}
function addToCart(id, variantId = null) {
  const product = products.find(item => item.id === id);
  if (!product) return false;
  const variants = variantsFor(product);
  const variant = variants.length ? variants.find(item => item.id === variantId) : null;
  if ((product.product_variants || []).length && !variant) { showProduct(id); notify('Choose an available colour first.'); return false; }
  const available = variant ? variant.stock : product.stock;
  const existing = cart.find(item => item.id === id && item.variant_id === (variant?.id || null));
  if (available < (existing?.quantity || 0) + 1) { notify('That item is sold out or you have selected all available pieces.'); return false; }
  if (existing) existing.quantity += 1;
  else cart.push({id, variant_id:variant?.id || null, variant_name:variant?.color_name || '', name:product.name, image:variant?.image_url || imageFor(product), price:priceFor(product), quantity:1});
  renderCart();
  notify('Added to your bag.');
  return true;
}
function showProduct(id) {
  const product = products.find(item => item.id === id);
  if (!product) return;
  selectedVariant = null;
  selectedGalleryIndex = 0;
  $('#detailMedia').dataset.product = product.id;
  $('#detailImage').src = imageFor(product);
  $('#detailImage').alt = product.name;
  renderDetailGallery(product);
  $('#detailCategory').textContent = collectionName(product.category);
  $('#detailName').textContent = product.name;
  $('#detailPrice').textContent = product.sale_price_pkr === null
    ? money(product.price_pkr) : `${money(product.sale_price_pkr)}  ·  Was ${money(product.price_pkr)}`;
  $('#detailDescription').textContent = product.description || 'Contact us for more details about this item.';
  $('#detailAdd').dataset.add = product.id;
  $('#detailBuy').dataset.buy = product.id;
  delete $('#detailAdd').dataset.variant;
  delete $('#detailBuy').dataset.variant;
  const variants = variantsFor(product);
  $('#detailColors').hidden = !variants.length;
  $('#detailColors').innerHTML = variants.length ? `<strong>Choose a colour</strong><div>${variants.map(variant => `<button type="button" data-select-color="${variant.id}" data-product="${product.id}">${variant.image_url ? `<img src="${escapeHtml(variant.image_url)}" alt="">` : ''}<span>${escapeHtml(variant.color_name)}${variant.stock < 1 ? ' · Sold out' : ''}</span></button>`).join('')}</div>` : '';
  const mediaCount = variants.length || galleryFor(product).length;
  $('#detailPrevColor').hidden = mediaCount < 2;
  $('#detailNextColor').hidden = mediaCount < 2;
  $('#detailColorPosition').hidden = mediaCount < 2;
  $('#detailColorPosition').textContent = variants.length > 1 ? `Swipe to view ${variants.length} colours` : mediaCount > 1 ? `1 of ${mediaCount} photos` : '';
  $('#detailAvailability').textContent = stockFor(product) > 0 ? (variants.length ? 'Select an available colour to order.' : 'Available for delivery.') : 'Currently sold out.';
  $('#detailAdd').disabled = stockFor(product) < 1;
  $('#detailBuy').disabled = stockFor(product) < 1;
  openOverlay('productOverlay');
}
function renderDetailGallery(product) {
  const gallery = galleryFor(product);
  $('#detailGallery').hidden = gallery.length < 2;
  $('#detailGallery').innerHTML = gallery.map((url, index) => `<button type="button" data-gallery-photo="${index}" data-product="${product.id}" class="${!selectedVariant && selectedGalleryIndex === index ? 'active' : ''}" aria-label="View photo ${index + 1}"><img src="${escapeHtml(url)}" alt=""></button>`).join('');
}
function selectGalleryPhoto(product, index) {
  const gallery = galleryFor(product);
  if (!gallery[index]) return;
  selectedVariant = null;
  selectedGalleryIndex = index;
  $('#detailImage').src = gallery[index];
  $('#detailImage').alt = `${product.name}, photo ${index + 1}`;
  delete $('#detailAdd').dataset.variant;
  delete $('#detailBuy').dataset.variant;
  $('#detailAdd').disabled = stockFor(product) < 1;
  $('#detailBuy').disabled = stockFor(product) < 1;
  $('#detailAvailability').textContent = stockFor(product) > 0 ? (variantsFor(product).length ? 'Select an available colour to order.' : 'Available for delivery.') : 'Currently sold out.';
  if (!variantsFor(product).length) $('#detailColorPosition').textContent = `${index + 1} of ${gallery.length} photos`;
  else $('#detailColorPosition').textContent = `Swipe to view ${variantsFor(product).length} colours`;
  document.querySelectorAll('[data-select-color]').forEach(button => button.classList.remove('active'));
  renderDetailGallery(product);
}
function selectColor(product, variant) {
  if (!product || !variant) return;
  selectedVariant = variant;
  renderDetailGallery(product);
  $('#detailImage').src = variant.image_url || imageFor(product);
  $('#detailImage').alt = `${product.name} in ${variant.color_name}`;
  $('#detailAdd').dataset.variant = variant.id;
  $('#detailBuy').dataset.variant = variant.id;
  $('#detailAdd').disabled = variant.stock < 1;
  $('#detailBuy').disabled = variant.stock < 1;
  $('#detailAvailability').textContent = variant.stock > 0 ? `${variant.color_name} · ${variant.stock} available for delivery` : `${variant.color_name} · Sold out`;
  const variants = variantsFor(product);
  const index = variants.findIndex(item => item.id === variant.id);
  $('#detailColorPosition').textContent = `${index + 1} of ${variants.length} · ${variant.color_name}`;
  document.querySelectorAll('[data-select-color]').forEach(button => button.classList.toggle('active', button.dataset.selectColor === variant.id));
}
function cycleColor(direction) {
  const product = products.find(item => item.id === $('#detailMedia').dataset.product);
  const variants = product ? variantsFor(product) : [];
  if (!product) return;
  if (!variants.length) {
    const gallery = galleryFor(product);
    if (gallery.length > 1) selectGalleryPhoto(product, (selectedGalleryIndex + direction + gallery.length) % gallery.length);
    return;
  }
  if (variants.length < 2) return;
  const current = variants.findIndex(item => item.id === selectedVariant?.id);
  const next = current < 0 ? (direction > 0 ? 0 : variants.length - 1) : (current + direction + variants.length) % variants.length;
  selectColor(product, variants[next]);
}
function renderProductPhotos() {
  $('#productPhotoList').innerHTML = editingGalleryUrls.map((url, index) => `<div class="product-photo-tile"><img src="${escapeHtml(url)}" alt="Saved product photo ${index + 1}"><div>${index === 0 ? '<b>Cover photo</b>' : `<button type="button" data-photo-cover="${index}">Make cover</button>`}<button type="button" data-photo-remove="${index}">Remove</button></div></div>`).join('');
  const files = [...$('#productForm').elements.images.files];
  $('#productPhotoStatus').textContent = files.length ? `${files.length} new photo${files.length === 1 ? '' : 's'} selected. ${editingGalleryUrls.length + files.length} of 12 total.` : editingGalleryUrls.length ? `${editingGalleryUrls.length} saved photo${editingGalleryUrls.length === 1 ? '' : 's'}.` : 'No photos yet.';
}
function renderCart() {
  $('#cartCount').textContent = count();
  $('#drawerCount').textContent = `(${count()})`;
  $('#cartItems').innerHTML = cart.length ? cart.map(item => `
    <div class="cart-row"><img src="${escapeHtml(item.image)}" alt=""><div><h3>${escapeHtml(item.name)}${item.variant_name ? ` · ${escapeHtml(item.variant_name)}` : ''}</h3>
    <p>${money(item.price)} each</p><div class="quantity-control">
    <button data-qty="-1" data-key="${item.id}:${item.variant_id || ''}" aria-label="Remove one">−</button><span>${item.quantity}</span>
    <button data-qty="1" data-key="${item.id}:${item.variant_id || ''}" aria-label="Add one">+</button></div></div>
    <button class="remove-link" data-remove="${item.id}:${item.variant_id || ''}">Remove</button></div>`).join('') :
    '<div class="empty-state">Your bag is waiting for something lovely.</div>';
  $('#cartSubtotal').textContent = money(subtotal());
  $('#cartShipping').textContent = money(delivery());
  $('#cartTotal').textContent = money(subtotal() + delivery());
  $('#shippingNote').textContent = count() ? `Delivery: Rs 250 for the first item, plus Rs 50 for each additional item. Available stock is reserved when you place the order.` : 'Nationwide delivery across Pakistan.';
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
  [adminProducts, archivedProducts, orders, subscribers, adminCollections] = await Promise.all([api('/api/admin/products'), api('/api/admin/archived-products'), api('/api/admin/orders'), api('/api/admin/subscribers'), api('/api/admin/collections')]);
  showAdminSignedIn(true);
  renderCollectionControls();
  renderAdmin();
}
function renderCollectionControls() {
  const productSelect = $('#productForm').elements.category;
  const arrangeSelect = $('#arrangeCollection');
  const selectedProduct = productSelect.value;
  const selectedArrange = arrangeSelect.value;
  productSelect.innerHTML = adminCollections.map(item => `<option value="${escapeHtml(item.key)}">${escapeHtml(item.name)}${item.visible ? '' : ' (hidden)'}</option>`).join('');
  arrangeSelect.innerHTML = adminCollections.map(item => `<option value="${escapeHtml(item.key)}">${escapeHtml(item.name)}</option>`).join('') + '<option value="On Sale">On Sale</option>';
  if (adminCollections.some(item => item.key === selectedProduct)) productSelect.value = selectedProduct;
  if (adminCollections.some(item => item.key === selectedArrange) || selectedArrange === 'On Sale') arrangeSelect.value = selectedArrange;
  $('#adminCollectionList').innerHTML = adminCollections.map(item => {
    const count = [...adminProducts, ...archivedProducts].filter(product => product.category === item.key).length;
    return `<div class="admin-item"><div class="collection-admin-cover">${item.image_url ? `<img src="${escapeHtml(item.image_url)}" alt="">` : ''}</div><div><h4>${escapeHtml(item.name)}</h4><p>${escapeHtml(item.caption || 'No caption')} · ${count} product${count === 1 ? '' : 's'} · ${item.visible ? 'Visible' : 'Hidden'} · Position ${item.sort_order}</p></div><div class="admin-item-actions"><button type="button" data-edit-collection="${escapeHtml(item.key)}">Edit</button><button type="button" class="delete-button" data-delete-collection="${escapeHtml(item.key)}">Delete</button></div></div>`;
  }).join('') || '<p class="muted">No collections yet. Add one below.</p>';
}
function resetCollectionForm() {
  const form = $('#collectionForm');
  form.reset(); form.elements.key.value = ''; form.elements.imageUrl.value = '';
  form.elements.sortOrder.value = adminCollections.length;
  form.elements.visible.checked = true;
  $('#collectionFormTitle').textContent = 'Add a collection';
  $('#cancelCollectionEdit').hidden = true;
}
async function saveCollection(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('[type="submit"]');
  button.disabled = true;
  try {
    let image_url = form.elements.imageUrl.value || null;
    const file = form.elements.image.files[0];
    if (file) { const body = new FormData(); body.append('image', file); image_url = (await api('/api/admin/images', {method:'POST', body})).image_url; }
    const key = form.elements.key.value;
    await api(key ? `/api/admin/collections/${encodeURIComponent(key)}` : '/api/admin/collections', {method:key ? 'PATCH' : 'POST', body:JSON.stringify({
      name:form.elements.name.value, caption:form.elements.caption.value, image_url,
      sort_order:Number(form.elements.sortOrder.value), visible:form.elements.visible.checked
    })});
    await loadAdmin(); await loadProducts();
    resetCollectionForm();
    notify('Collection saved.');
  } catch (error) { notify(error.message); } finally { button.disabled = false; }
}
function renderAdmin() {
  $('#adminProductCount').textContent = adminProducts.length;
  $('#adminLowStock').textContent = adminProducts.filter(p => stockFor(p) <= 5).length;
  $('#orderBadge').textContent = orders.filter(o => ['Pending stock confirmation','Awaiting payment'].includes(o.status)).length;
  $('#subscriberBadge').textContent = subscribers.length;
  $('#adminSubscriberList').innerHTML = subscribers.length ? subscribers.map(person => `<div class="admin-item"><div><h4>${escapeHtml(person.email)}</h4><p>Joined ${new Date(person.consented_at).toLocaleDateString('en-PK')}</p></div></div>`).join('') : '<p class="muted">No one has joined the news list yet.</p>';
  $('#adminProductList').innerHTML = adminProducts.map(product => `
    <div class="admin-item"><img src="${escapeHtml(imageFor(product))}" alt="">
    <div class="admin-product-info"><h4>${escapeHtml(product.name)}</h4><p>${escapeHtml(collectionName(product.category))}${product.brand ? ` · ${escapeHtml(product.brand)}` : ''} · ${money(priceFor(product))} · Cost: ${product.cost_pkr == null ? 'Add cost' : money(product.cost_pkr)} · Stock: ${stockFor(product)} · ${product.published ? 'Visible' : 'Hidden'}${product.sale_price_pkr != null ? ' · On Sale' : ''}</p>
    <div class="inventory-controls">${(product.product_variants || []).length ? product.product_variants.map(variant => `<div class="inventory-row"><label>${escapeHtml(variant.color_name)} stock<input type="number" min="0" step="1" value="${variant.stock}" data-inventory-stock></label><button type="button" data-save-variant-stock="${variant.id}">Save stock</button></div>`).join('') : `<div class="inventory-row"><label>Stock on hand<input type="number" min="0" step="1" value="${product.stock}" data-inventory-stock></label><button type="button" data-save-product-stock="${product.id}">Save stock</button></div>`}</div></div>
    <div class="admin-item-actions"><button data-edit="${product.id}">Edit</button><button data-manage-colors="${product.id}">Colours</button><button data-archive-product="${product.id}">Remove</button><button class="delete-button" data-delete-product="${product.id}">Delete permanently</button></div></div>`).join('') || '<p class="muted">No products yet.</p>';
  $('#adminArchivedList').innerHTML = archivedProducts.map(product => `<div class="admin-item"><img src="${escapeHtml(imageFor(product))}" alt=""><div><h4>${escapeHtml(product.name)}</h4><p>${escapeHtml(collectionName(product.category))} · Hidden from shoppers</p></div><div class="admin-item-actions"><button type="button" data-restore-product="${product.id}">Restore</button><button type="button" class="delete-button" data-delete-product="${product.id}">Delete permanently</button></div></div>`).join('') || '<p class="muted">No removed products.</p>';
  renderArrange();
  $('#adminOrderList').innerHTML = orders.length ? orders.map(order => `
    <div class="order-card" data-order-card="${order.id}"><h4>${orderNumber(order.order_number)} · ${escapeHtml(order.customer_name)} · ${money(order.total_pkr)}</h4>
    <p>${new Date(order.created_at).toLocaleString('en-PK')} · ${escapeHtml(order.phone)} · ${escapeHtml(order.email || 'No email')}<br>
    ${escapeHtml(order.address)}, ${escapeHtml(order.city)}, ${escapeHtml(order.region)}<br>
    ${order.order_items.map(item => `${escapeHtml(item.product_name)}${item.variant_name ? ` (${escapeHtml(item.variant_name)})` : ''} × ${item.quantity}`).join(' · ')}<br>
    Delivery ${money(order.delivery_pkr)} · ${escapeHtml(order.payment_method)} · ${escapeHtml(order.payment_status)}${order.note ? `<br>Delivery note: ${escapeHtml(order.note)}` : ''}</p>
    <label>Status <select data-order-status="${order.id}">${['Pending stock confirmation','Awaiting payment','Confirmed','Packed','Dispatched','Delivered','Cancelled'].map(status =>
      `<option ${order.status === status ? 'selected' : ''}>${status}</option>`).join('')}</select></label>
    <div class="tracking-fields"><label>Courier<input data-courier-name value="${escapeHtml(order.courier_name || '')}" maxlength="120" placeholder="Courier name"></label><label>Tracking link<input data-tracking-url value="${escapeHtml(order.tracking_url || '')}" type="url" placeholder="https://..."></label><button type="button" data-save-tracking="${order.id}">Save tracking</button></div>
    <div class="order-actions"><a href="${escapeHtml(orderLink(order.public_token))}" target="_blank" rel="noopener noreferrer">Customer order link</a><a href="${escapeHtml(whatsAppLink(`92${order.phone.slice(1)}`, `Hello ${order.customer_name}, your Zarin Cloths order ${orderNumber(order.order_number)} is ${order.status.toLowerCase()}. View your order: ${orderLink(order.public_token)}${order.tracking_url ? `\nCourier tracking: ${order.tracking_url}` : ''}`))}" target="_blank" rel="noopener noreferrer">Message customer on WhatsApp</a></div>
    ${order.payment_method === 'EasyPaisa' && order.status === 'Awaiting payment' ? '<p class="muted">Check the EasyPaisa payment in your account before changing this order to Confirmed.</p>' : ''}</div>`).join('') :
    '<div class="empty-state">Order requests will appear here.</div>';
  renderAnalytics();
}
function renderArrange() {
  const collection = $('#arrangeCollection').value;
  const list = adminProducts.filter(product => collection === 'On Sale' ? product.sale_price_pkr != null : product.category === collection);
  list.sort((a,b) => (collection === 'On Sale' ? a.sale_sort_order - b.sale_sort_order : a.sort_order - b.sort_order) || new Date(b.created_at) - new Date(a.created_at));
  $('#arrangeList').innerHTML = list.map(product => `<div class="arrange-item" data-arrange-id="${product.id}"><button type="button" class="arrange-handle" data-arrange-handle aria-label="Drag ${escapeHtml(product.name)} to reorder" title="Drag to reorder">⋮⋮</button><img src="${escapeHtml(imageFor(product))}" alt=""><div><b>${escapeHtml(product.name)}</b><small>${product.published ? 'Visible' : 'Hidden'}${product.sale_price_pkr != null ? ' · On Sale' : ''}</small></div><div class="arrange-move"><button type="button" data-order-move="up" aria-label="Move ${escapeHtml(product.name)} up">↑</button><button type="button" data-order-move="down" aria-label="Move ${escapeHtml(product.name)} down">↓</button></div></div>`).join('') || '<p class="muted">No products in this collection yet.</p>';
  $('#saveCollectionOrder').disabled = true;
  $('#arrangeStatus').textContent = list.length ? 'Drag a handle or use the arrows, then save.' : 'Add a product to this collection to arrange it.';
}
function markArrangeChanged() {
  $('#saveCollectionOrder').disabled = false;
  $('#arrangeStatus').textContent = 'Order changed. Save to update the store.';
}
function analyticsData() {
  const period = $('#analyticsPeriod').value;
  const cutoff = period === 'all' ? 0 : Date.now() - Number(period) * 24 * 60 * 60 * 1000;
  const recent = orders.filter(order => new Date(order.created_at).getTime() >= cutoff);
  const delivered = recent.filter(order => order.status === 'Delivered');
  const open = recent.filter(order => !['Delivered','Cancelled'].includes(order.status));
  const lines = delivered.flatMap(order => (order.order_items || []).map(item => ({ order, item })));
  const revenue = lines.reduce((sum, {item}) => sum + item.unit_price_pkr * item.quantity, 0);
  const knownCogs = lines.reduce((sum, {item}) => sum + (item.unit_cost_pkr ?? 0) * item.quantity, 0);
  const missing = lines.filter(({item}) => item.unit_cost_pkr == null);
  const byProduct = new Map();
  for (const {item} of lines) {
    const entry = byProduct.get(item.product_name) || { name:item.product_name, units:0, revenue_pkr:0 };
    entry.units += item.quantity;
    entry.revenue_pkr += item.unit_price_pkr * item.quantity;
    byProduct.set(item.product_name, entry);
  }
  const topProducts = [...byProduct.values()].sort((a,b) => b.units - a.units || b.revenue_pkr - a.revenue_pkr).slice(0, 5);
  const lowStock = adminProducts.filter(product => product.published && stockFor(product) <= 5);
  return { delivered, open, revenue, knownCogs, missing, topProducts, lowStock,
    deliveryFees:delivered.reduce((sum, order) => sum + order.delivery_pkr, 0),
    openValue:open.reduce((sum, order) => sum + order.subtotal_pkr, 0) };
}
function renderAnalytics() {
  const data = analyticsData();
  const profit = data.missing.length ? null : data.revenue - data.knownCogs;
  const margin = profit === null || !data.revenue ? null : Math.round(profit / data.revenue * 100);
  const metric = (label, value, note='') => `<div><small>${label}</small><b>${value}</b>${note ? `<span>${note}</span>` : ''}</div>`;
  $('#analyticsMetrics').innerHTML = [
    metric('Delivered orders', data.delivered.length),
    metric('Product revenue', money(data.revenue)),
    metric('Recorded product cost', money(data.knownCogs)),
    metric('Gross profit', profit === null ? 'Add costs' : money(profit), profit === null ? 'Incomplete' : ''),
    metric('Gross margin', margin === null ? '—' : `${margin}%`),
    metric('Delivery fees collected', money(data.deliveryFees), 'Courier cost not deducted'),
    metric('Open orders', data.open.length, `${money(data.openValue)} product value`)
  ].join('');
  $('#analyticsCaution').textContent = data.missing.length ? `${data.missing.length} sold item${data.missing.length === 1 ? '' : 's'} need a historical cost before gross profit can be shown accurately.` : '';
  const maxUnits = data.topProducts[0]?.units || 1;
  $('#analyticsTopProducts').innerHTML = data.topProducts.length ? data.topProducts.map(product => `<div class="analytics-product"><div><strong>${escapeHtml(product.name)}</strong><span>${product.units} sold · ${money(product.revenue_pkr)}</span></div><div class="analytics-bar"><span style="width:${Math.round(product.units / maxUnits * 100)}%"></span></div></div>`).join('') : '<p class="muted">Delivered products will appear here.</p>';
  const signals = [];
  if (data.missing.length) signals.push('Add the missing historical purchase costs to see accurate gross profit.');
  if (data.lowStock.length) signals.push(`${data.lowStock.length} visible product${data.lowStock.length === 1 ? ' has' : 's have'} five or fewer items in stock.`);
  if (data.open.length) signals.push(`${data.open.length} order${data.open.length === 1 ? ' is' : 's are'} still in progress.`);
  if (data.topProducts.length) signals.push(`${data.topProducts[0].name} has the most delivered units in this period.`);
  if (!signals.length) signals.push('Store signals will appear as sales and stock data grow.');
  $('#analyticsSignals').innerHTML = `<ul>${signals.map(signal => `<li>${escapeHtml(signal)}</li>`).join('')}</ul>`;
  $('#analyticsMissingCost').hidden = !data.missing.length;
  $('#analyticsMissingList').innerHTML = data.missing.map(({order,item}) => `<div class="analytics-cost-row"><span>${escapeHtml(orderNumber(order.order_number))} · ${escapeHtml(item.product_name)} · ${item.quantity} sold</span><label>Cost per item (PKR)<input type="number" min="0" step="1" data-historical-cost="${item.id}" /></label><button type="button" class="button button-dark" data-save-cost="${item.id}">Save cost</button></div>`).join('');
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
    const regularPrice = Number(form.elements.price.value);
    const cost = Number(form.elements.cost.value);
    const onSale = form.elements.onSale.checked;
    const salePrice = onSale && form.elements.salePrice.value.trim() ? Number(form.elements.salePrice.value) : null;
    const stock = Number(form.elements.stock.value);
    if (!Number.isSafeInteger(regularPrice) || regularPrice <= 0) throw new Error('Enter a whole regular price above zero.');
    if (!form.elements.cost.value.trim() || !Number.isSafeInteger(cost) || cost < 0) throw new Error('Enter what you paid for one item in whole PKR, zero or more.');
    if (!Number.isSafeInteger(stock) || stock < 0) throw new Error('Enter a whole stock quantity, zero or more.');
    if (onSale && (salePrice === null || !Number.isSafeInteger(salePrice) || salePrice <= 0 || salePrice >= regularPrice)) throw new Error('Enter a sale price below the regular price to add this product to On Sale.');
    const files = [...form.elements.images.files];
    if (editingGalleryUrls.length + files.length > 12) throw new Error('A product can have up to 12 photos. Remove some before saving.');
    for (const file of files) {
      if (!['image/jpeg','image/png','image/webp'].includes(file.type) || !file.size || file.size > 5_000_000) throw new Error('Each photo must be a JPG, PNG, or WebP image under 5 MB.');
    }
    for (let index = 0; index < files.length; index++) {
      $('#productPhotoStatus').textContent = `Uploading photo ${index + 1} of ${files.length}…`;
      try {
        const body = new FormData(); body.append('image',files[index]);
        editingGalleryUrls.push((await api('/api/admin/images',{method:'POST',body})).image_url);
      } catch (error) {
        form.elements.images.value = '';
        renderProductPhotos();
        throw new Error(`Photo ${index + 1} could not upload. Saved uploads are kept here; select the remaining photos and try again. ${error.message}`);
      }
    }
    form.elements.images.value = '';
    renderProductPhotos();
    const product = {
      name:form.elements.name.value.trim(), brand:form.elements.brand.value.trim(), category:form.elements.category.value,
      description:form.elements.description.value.trim(), price_pkr:regularPrice, cost_pkr:cost,
      sale_price_pkr:salePrice,
      stock, image_url:editingGalleryUrls[0] || null, gallery_urls:editingGalleryUrls, published:form.elements.published.checked
    };
    const id = form.elements.productId.value;
    await api(id ? `/api/admin/products/${id}` : '/api/admin/products', {
      method:id ? 'PATCH' : 'POST', body:JSON.stringify(product)
    });
    form.reset(); form.elements.productId.value = ''; editingGalleryUrls = []; renderProductPhotos(); syncSaleInput(); $('#productFormTitle').textContent = 'Add a product';
    await loadAdmin(); await loadProducts(); notify('Product saved.');
  } catch (error) { notify(error.message); } finally { button.disabled = false; }
}
function showVariantEditor(productId) {
  const product = adminProducts.find(item => item.id === productId);
  if (!product) return;
  const form = $('#variantForm');
  form.hidden = false;
  form.reset();
  form.elements.productId.value = productId;
  form.elements.variantId.value = '';
  form.elements.imageUrl.value = '';
  form.elements.active.checked = true;
  $('#variantFormTitle').textContent = `Colours for ${product.name}`;
  renderVariantEditor();
  form.scrollIntoView({ behavior:'smooth' });
}
function renderVariantEditor() {
  const form = $('#variantForm');
  const product = adminProducts.find(item => item.id === form.elements.productId.value);
  $('#variantList').innerHTML = (product?.product_variants || []).map(variant => `
    <div class="admin-item"><img src="${escapeHtml(variant.image_url || imageFor(product))}" alt="">
    <div><h4>${escapeHtml(variant.color_name)}</h4><p>Stock: ${variant.stock} · ${variant.active ? 'Available' : 'Hidden'}</p></div>
    <div class="admin-item-actions"><button type="button" data-edit-color="${variant.id}" data-product="${product.id}">Edit colour</button></div></div>`).join('') || '<p class="muted">No colours added. Shoppers can order this product without choosing a colour.</p>';
}
async function saveVariant(event) {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    let image_url = form.elements.imageUrl.value.trim() || null;
    const file = form.elements.image.files[0];
    if (file) { const body = new FormData(); body.append('image',file); image_url = (await api('/api/admin/images',{method:'POST',body})).image_url; }
    const variant = { product_id:form.elements.productId.value, color_name:form.elements.colorName.value.trim(),
      stock:Number(form.elements.stock.value), image_url, active:form.elements.active.checked };
    const id = form.elements.variantId.value;
    await api(id ? `/api/admin/variants/${id}` : '/api/admin/variants', { method:id ? 'PATCH' : 'POST', body:JSON.stringify(variant) });
    const productId = variant.product_id;
    await loadAdmin(); await loadProducts();
    showVariantEditor(productId);
    notify('Colour saved.');
  } catch (error) { notify(error.message); } finally { button.disabled = false; }
}
async function loadProducts() {
  [collections, products] = await Promise.all([api('/api/collections'), api('/api/products')]);
  if (category && category !== 'On Sale' && !collections.some(item => item.key === category)) category = '';
  renderCategories();
  cart = cart.filter(item => products.some(product => product.id === item.id && (!item.variant_id || variantsFor(product).some(v => v.id === item.variant_id))));
  for (const item of cart) {
    const product = products.find(p => p.id === item.id);
    const variant = item.variant_id ? variantsFor(product).find(v => v.id === item.variant_id) : null;
    item.price = priceFor(product); item.name = product.name; item.image = variant?.image_url || imageFor(product);
    item.variant_name = variant?.color_name || '';
  }
  renderProducts(); renderCart();
}
document.addEventListener('click', async event => {
  const target = event.target.closest('button, a');
  if (!target) {
    const details = event.target.closest('.product-details[data-view]');
    if (details) showProduct(details.dataset.view);
    return;
  }
  if (target.dataset.category) setCategory(target.dataset.category);
  if (target.dataset.categoryLink !== undefined) setCategory(target.dataset.categoryLink);
  if (target.dataset.editCollection) {
    const item = adminCollections.find(row => row.key === target.dataset.editCollection);
    if (item) {
      const form = $('#collectionForm');
      form.elements.key.value = item.key; form.elements.name.value = item.name;
      form.elements.caption.value = item.caption; form.elements.imageUrl.value = item.image_url || '';
      form.elements.sortOrder.value = item.sort_order; form.elements.visible.checked = item.visible;
      form.elements.image.value = '';
      $('#collectionFormTitle').textContent = `Edit ${item.name}`;
      $('#cancelCollectionEdit').hidden = false;
      form.scrollIntoView({behavior:'smooth'});
    }
  }
  if (target.dataset.deleteCollection) {
    const item = adminCollections.find(row => row.key === target.dataset.deleteCollection);
    if (item && confirm(`Delete “${item.name}” collection? Move its products to another collection first. This cannot be undone.`)) {
      target.disabled = true;
      try { await api(`/api/admin/collections/${encodeURIComponent(item.key)}`, {method:'DELETE'}); await loadAdmin(); await loadProducts(); notify('Collection deleted.'); }
      catch (error) { target.disabled = false; notify(error.message); }
    }
  }
  if (target.dataset.view) showProduct(target.dataset.view);
  if (target.dataset.add) addToCart(target.dataset.add, target.dataset.variant || null);
  if (target.dataset.buy && addToCart(target.dataset.buy, target.dataset.variant || null)) { closeOverlay('productOverlay'); startCheckout(); }
  if (target.dataset.selectColor) {
    const product = products.find(item => item.id === target.dataset.product);
    selectColor(product, variantsFor(product).find(item => item.id === target.dataset.selectColor));
  }
  if (target.dataset.galleryPhoto !== undefined) {
    const product = products.find(item => item.id === target.dataset.product);
    if (product) selectGalleryPhoto(product, Number(target.dataset.galleryPhoto));
  }
  if (target.dataset.photoCover !== undefined) {
    editingGalleryUrls.unshift(editingGalleryUrls.splice(Number(target.dataset.photoCover), 1)[0]);
    renderProductPhotos();
  }
  if (target.dataset.photoRemove !== undefined) {
    editingGalleryUrls.splice(Number(target.dataset.photoRemove), 1);
    renderProductPhotos();
  }
  if (target.dataset.brand !== undefined) { brand = target.dataset.brand; renderProducts(); }
  if (target.dataset.orderMove) {
    const row = target.closest('.arrange-item');
    const other = target.dataset.orderMove === 'up' ? row.previousElementSibling : row.nextElementSibling;
    if (other?.classList.contains('arrange-item')) {
      if (target.dataset.orderMove === 'up') $('#arrangeList').insertBefore(row, other);
      else $('#arrangeList').insertBefore(other, row);
      markArrangeChanged();
    }
  }
  if (target.dataset.close) closeOverlay(target.dataset.close);
  if (target.dataset.remove) { cart = cart.filter(item => `${item.id}:${item.variant_id || ''}` !== target.dataset.remove); renderCart(); }
  if (target.dataset.qty) {
    const item = cart.find(row => `${row.id}:${row.variant_id || ''}` === target.dataset.key);
    if (item) {
      const product = products.find(row => row.id === item.id);
      const variant = item.variant_id ? variantsFor(product).find(row => row.id === item.variant_id) : null;
      if (Number(target.dataset.qty) > 0 && item.quantity >= (variant?.stock ?? product.stock)) return notify('No more stock is available.');
      item.quantity += Number(target.dataset.qty);
      if (item.quantity < 1) cart = cart.filter(row => row !== item);
      renderCart();
    }
  }
  if (target.dataset.edit) {
    const product = adminProducts.find(row => row.id === target.dataset.edit);
    const form = $('#productForm');
    for (const [key,value] of Object.entries({
      productId:product.id,name:product.name,brand:product.brand || '',category:product.category,price:product.price_pkr,cost:product.cost_pkr ?? '',
      stock:product.stock,salePrice:product.sale_price_pkr ?? '',description:product.description
    })) form.elements[key].value = value;
    form.elements.images.value = '';
    editingGalleryUrls = [...galleryFor(product)];
    renderProductPhotos();
    form.elements.published.checked = product.published;
    form.elements.onSale.checked = product.sale_price_pkr != null;
    syncSaleInput();
    $('#productFormTitle').textContent = 'Edit product';
    form.scrollIntoView({behavior:'smooth'});
  }
  if (target.dataset.manageColors) showVariantEditor(target.dataset.manageColors);
  if (target.dataset.saveProductStock || target.dataset.saveVariantStock) {
    const stockInput = target.closest('.inventory-row').querySelector('[data-inventory-stock]');
    const stock = Number(stockInput.value);
    if (!stockInput.value.trim() || !Number.isSafeInteger(stock) || stock < 0) return notify('Enter a whole stock quantity, zero or more.');
    const path = target.dataset.saveProductStock ? `/api/admin/products/${target.dataset.saveProductStock}/stock` : `/api/admin/variants/${target.dataset.saveVariantStock}/stock`;
    target.disabled = true;
    try { await api(path, {method:'PATCH', body:JSON.stringify({stock})}); await loadAdmin(); await loadProducts(); notify('Stock updated.'); }
    catch (error) { target.disabled = false; notify(error.message); }
  }
  if (target.dataset.archiveProduct) {
    const product = adminProducts.find(item => item.id === target.dataset.archiveProduct);
    if (product && confirm(`Remove ${product.name} from the store? You can restore it later.`)) {
      target.disabled = true;
      try { await api(`/api/admin/products/${product.id}/archive`, {method:'PATCH'}); await loadAdmin(); await loadProducts(); notify('Product removed.'); }
      catch (error) { target.disabled = false; notify(error.message); }
    }
  }
  if (target.dataset.deleteProduct) {
    const id = target.dataset.deleteProduct;
    const product = [...adminProducts, ...archivedProducts].find(item => item.id === id);
    if (product && confirm(`Permanently delete “${product.name}”? This removes the product, its colours and uploaded photos. It cannot be restored. Past order details will remain.`)) {
      target.disabled = true;
      try {
        const result = await api(`/api/admin/products/${id}`, {method:'DELETE'});
        if ($('#productForm').elements.productId.value === id) {
          $('#productForm').reset(); editingGalleryUrls = []; renderProductPhotos(); syncSaleInput(); $('#productFormTitle').textContent = 'Add a product';
        }
        await loadAdmin(); await loadProducts();
        notify(result.photos_not_deleted ? `Product deleted. ${result.photos_not_deleted} photo file(s) could not be removed from storage.` : 'Product and photos permanently deleted.');
      } catch (error) { target.disabled = false; notify(error.message); }
    }
  }
  if (target.dataset.restoreProduct) {
    target.disabled = true;
    try { await api(`/api/admin/products/${target.dataset.restoreProduct}/restore`, {method:'PATCH'}); await loadAdmin(); notify('Product restored. Edit it to make it visible to shoppers.'); }
    catch (error) { target.disabled = false; notify(error.message); }
  }
  if (target.dataset.editColor) {
    showVariantEditor(target.dataset.product);
    const variant = adminProducts.find(item => item.id === target.dataset.product)?.product_variants.find(item => item.id === target.dataset.editColor);
    const form = $('#variantForm');
    if (variant) {
      form.elements.variantId.value = variant.id;
      form.elements.colorName.value = variant.color_name;
      form.elements.stock.value = variant.stock;
      form.elements.imageUrl.value = variant.image_url || '';
      form.elements.active.checked = variant.active;
      $('#variantFormTitle').textContent = `Edit ${variant.color_name}`;
    }
  }
  if (target.dataset.saveTracking) {
    const card = target.closest('[data-order-card]');
    const order = orders.find(item => item.id === target.dataset.saveTracking);
    const tracking_url = card.querySelector('[data-tracking-url]').value.trim();
    const courier_name = card.querySelector('[data-courier-name]').value.trim();
    try {
      const updated = await api(`/api/admin/orders/${order.id}`, {method:'PATCH',body:JSON.stringify({status:order.status,tracking_url,courier_name})});
      Object.assign(order,updated); renderAdmin(); notify('Tracking saved.');
    } catch (error) { notify(error.message); }
  }
});
document.addEventListener('change', async event => {
  if (event.target.id === 'arrangeCollection') renderArrange();
  if (event.target === $('#productForm').elements.images) renderProductPhotos();
  if (!event.target.dataset.orderStatus) return;
  const select = event.target;
  const order = orders.find(item => item.id === select.dataset.orderStatus);
  if (select.value === 'Confirmed' && order.payment_method === 'EasyPaisa' && order.payment_status !== 'Verified' &&
      !confirm('Have you verified this order payment in your EasyPaisa account?')) {
    select.value = order.status; return;
  }
  try {
    const updated = await api(`/api/admin/orders/${order.id}`,{method:'PATCH',body:JSON.stringify({status:select.value,tracking_url:order.tracking_url || '',courier_name:order.courier_name || ''})});
    Object.assign(order,updated); renderAdmin(); notify('Order status updated.');
  } catch (error) { select.value = order.status; notify(error.message); }
});
$('#saveCollectionOrder').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  $('#arrangeStatus').textContent = 'Saving product order…';
  try {
    await api('/api/admin/collection-order', {method:'POST', body:JSON.stringify({
      collection:$('#arrangeCollection').value,
      product_ids:[...document.querySelectorAll('#arrangeList [data-arrange-id]')].map(row => row.dataset.arrangeId)
    })});
    await loadAdmin(); await loadProducts(); notify('Product order saved.');
  } catch (error) { button.disabled = false; $('#arrangeStatus').textContent = 'Could not save. Try again or refresh products.'; notify(error.message); }
});
let draggingArrangeRow = null;
$('#arrangeList').addEventListener('pointerdown', event => {
  const handle = event.target.closest('[data-arrange-handle]');
  if (!handle) return;
  draggingArrangeRow = handle.closest('.arrange-item');
  draggingArrangeRow.classList.add('dragging');
  handle.setPointerCapture(event.pointerId);
});
$('#arrangeList').addEventListener('pointermove', event => {
  if (!draggingArrangeRow) return;
  const list = $('#arrangeList');
  const target = document.elementFromPoint(event.clientX, event.clientY)?.closest('.arrange-item');
  if (!target || target === draggingArrangeRow || target.parentElement !== list) return;
  const after = event.clientY > target.getBoundingClientRect().top + target.getBoundingClientRect().height / 2;
  list.insertBefore(draggingArrangeRow, after ? target.nextElementSibling : target);
  markArrangeChanged();
});
const finishArrangeDrag = () => { draggingArrangeRow?.classList.remove('dragging'); draggingArrangeRow = null; };
$('#arrangeList').addEventListener('pointerup', finishArrangeDrag);
$('#arrangeList').addEventListener('pointercancel', finishArrangeDrag);
$('#arrangeList').addEventListener('keydown', event => {
  if (!event.target.matches('[data-arrange-handle]') || !['ArrowUp','ArrowDown'].includes(event.key)) return;
  event.preventDefault();
  const row = event.target.closest('.arrange-item');
  const other = event.key === 'ArrowUp' ? row.previousElementSibling : row.nextElementSibling;
  if (!other?.classList.contains('arrange-item')) return;
  if (event.key === 'ArrowUp') $('#arrangeList').insertBefore(row, other);
  else $('#arrangeList').insertBefore(other, row);
  event.target.focus(); markArrangeChanged();
});
document.querySelectorAll('.overlay').forEach(overlay =>
  overlay.addEventListener('click', event => { if (event.target === overlay) closeOverlay(overlay.id); }));
$('#detailPrevColor').addEventListener('click', () => cycleColor(-1));
$('#detailNextColor').addEventListener('click', () => cycleColor(1));
let colorTouchStart = null;
$('#detailMedia').addEventListener('touchstart', event => {
  if (event.touches.length === 1) colorTouchStart = { x:event.touches[0].clientX, y:event.touches[0].clientY };
}, { passive:true });
$('#detailMedia').addEventListener('touchend', event => {
  if (!colorTouchStart || !event.changedTouches.length) return;
  const dx = event.changedTouches[0].clientX - colorTouchStart.x;
  const dy = event.changedTouches[0].clientY - colorTouchStart.y;
  colorTouchStart = null;
  if (Math.abs(dx) >= 45 && Math.abs(dx) > Math.abs(dy) * 1.25) cycleColor(dx < 0 ? 1 : -1);
}, { passive:true });
$('#detailMedia').addEventListener('touchcancel', () => { colorTouchStart = null; });
$('#cartButton').addEventListener('click', () => { renderCart(); openOverlay('cartOverlay'); });
function startCheckout() {
  if (!cart.length) return notify('Add an item first.');
  closeOverlay('cartOverlay');
  renderCheckoutSummary();
  openOverlay('checkoutOverlay');
}
function renderCheckoutSummary() {
  const easypaisa = $('#checkoutForm').elements.payment_method.value === 'EasyPaisa';
  $('#checkoutSummary').innerHTML = `${count()} item(s) · ${money(subtotal())} subtotal<br>
    Delivery: ${money(delivery())}<br><b>Total ${easypaisa ? 'to pay by EasyPaisa' : 'due on delivery'}: ${money(subtotal()+delivery())}</b>`;
}
$('#checkoutButton').addEventListener('click', startCheckout);
$('#checkoutForm').addEventListener('change', event => { if (event.target.name === 'payment_method') renderCheckoutSummary(); });
$('#checkoutForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  try {
    const fields = Object.fromEntries(new FormData(form));
    const result = await api('/api/orders',{method:'POST',body:JSON.stringify({...fields,items:cart.map(item => ({id:item.id,variant_id:item.variant_id,quantity:item.quantity}))})});
    let orderTotal = null;
    try { orderTotal = (await api(`/api/order/${result.public_token}`)).total_pkr; } catch { /* The order is saved; its status link can be opened later. */ }
    cart = []; renderCart(); form.reset(); closeOverlay('checkoutOverlay');
    $('#confirmationReference').textContent = orderNumber(result.order_number);
    $('#confirmationMessage').textContent = result.payment_method === 'EasyPaisa'
      ? `Your items are reserved. Pay ${orderTotal === null ? 'the total shown at checkout' : money(orderTotal)} to EasyPaisa 0348 9695139, then send a payment receipt on WhatsApp. We will verify it before dispatch.`
      : 'Your available items are reserved. We will arrange delivery and collect payment on delivery.';
    $('#confirmationLink').href = orderLink(result.public_token);
    $('#receiptWhatsApp').hidden = result.payment_method !== 'EasyPaisa';
    $('#receiptWhatsApp').href = whatsAppLink('923489695139', `Hello Zarin Cloths, I paid for order ${orderNumber(result.order_number)}. I will attach the EasyPaisa receipt here.`);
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
  adminToken = ''; adminProducts = []; archivedProducts = []; orders = []; subscribers = []; showAdminSignedIn(false); notify('Signed out.');
});
$('#newsletterForm').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button[type="submit"]');
  const message = $('#newsletterMessage');
  if (!form.reportValidity()) return;
  button.disabled = true;
  try {
    await api('/api/newsletter', { method:'POST', body:JSON.stringify({ email:form.elements.email.value, consent:form.elements.consent.checked, website:form.elements.website.value }) });
    form.reset();
    message.textContent = 'You’re on the list. Thanks for joining!';
    message.classList.add('success');
  } catch (error) {
    message.textContent = error.message;
    message.classList.remove('success');
  } finally { button.disabled = false; }
});
$('#exportSubscribers').addEventListener('click', () => {
  if (!subscribers.length) return notify('No email addresses to download yet.');
  const csvCell = value => `"${String(value).replace(/"/g, '""')}"`;
  const csv = 'Email,Joined\r\n' + subscribers.map(person => `${csvCell(/^[=+\-@]/.test(person.email) ? `'${person.email}` : person.email)},${csvCell(person.consented_at)}`).join('\r\n');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
  link.download = 'zarin-cloths-news-list.csv';
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
});
$('#analyticsPeriod').addEventListener('change', () => { renderAnalytics(); $('#aiInsights').textContent = ''; });
$('#analyticsMissingList').addEventListener('click', async event => {
  const button = event.target.closest('[data-save-cost]');
  if (!button) return;
  const input = button.closest('.analytics-cost-row').querySelector('[data-historical-cost]');
  const cost = Number(input.value);
  if (!input.value.trim() || !Number.isSafeInteger(cost) || cost < 0) return notify('Enter a whole cost amount, zero or more.');
  button.disabled = true;
  try {
    await api(`/api/admin/order-items/${button.dataset.saveCost}/cost`, {method:'PATCH',body:JSON.stringify({unit_cost_pkr:cost})});
    await loadAdmin();
    notify('Historical product cost saved.');
  } catch (error) { notify(error.message); button.disabled = false; }
});
$('#generateInsights').addEventListener('click', async event => {
  const button = event.currentTarget;
  const output = $('#aiInsights');
  const data = analyticsData();
  button.disabled = true;
  output.textContent = 'Generating insights…';
  try {
    const summary = {
      delivered_orders:data.delivered.length, revenue_pkr:data.revenue, known_cogs_pkr:data.knownCogs,
      missing_cost_lines:data.missing.length, open_orders:data.open.length, open_value_pkr:data.openValue,
      low_stock_products:data.lowStock.length, top_products:data.topProducts
    };
    const result = await api('/api/admin/ai-insights', {method:'POST',body:JSON.stringify(summary)});
    output.textContent = result.advice;
  } catch (error) { output.textContent = error.message; } finally { button.disabled = false; }
});
$('#productForm').addEventListener('submit', saveProduct);
$('#collectionForm').addEventListener('submit', saveCollection);
$('#cancelCollectionEdit').addEventListener('click', resetCollectionForm);
function syncSaleInput() {
  const form = $('#productForm');
  const enabled = form.elements.onSale.checked;
  form.elements.salePrice.disabled = !enabled;
  form.elements.salePrice.required = enabled;
  if (!enabled) form.elements.salePrice.value = '';
}
$('#productForm').elements.onSale.addEventListener('change', syncSaleInput);
$('#variantForm').addEventListener('submit', saveVariant);
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => {
  document.querySelectorAll('.tab').forEach(tab => tab.classList.toggle('active', tab === button));
  $('#adminProducts').hidden = button.dataset.tab !== 'products';
  $('#adminOrders').hidden = button.dataset.tab !== 'orders';
  $('#adminSubscribers').hidden = button.dataset.tab !== 'subscribers';
  $('#adminAnalytics').hidden = button.dataset.tab !== 'analytics';
}));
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
const orderToken = new URLSearchParams(location.search).get('order');
if (orderToken && /^[0-9a-f-]{36}$/i.test(orderToken)) {
  api(`/api/order/${orderToken}`).then(order => {
    $('#statusOrderNumber').textContent = orderNumber(order.order_number);
    $('#statusOrderDetails').innerHTML = `<p><b>Status:</b> ${escapeHtml(order.status)}</p><p><b>Payment:</b> ${escapeHtml(order.payment_method)} · ${escapeHtml(order.payment_status)}</p><p>${order.order_items.map(item => `${escapeHtml(item.product_name)}${item.variant_name ? ` (${escapeHtml(item.variant_name)})` : ''} × ${item.quantity}`).join('<br>')}</p><p><b>Total:</b> ${money(order.total_pkr)}</p>${order.courier_name ? `<p><b>Courier:</b> ${escapeHtml(order.courier_name)}</p>` : ''}`;
    $('#statusTrackingLink').hidden = !order.tracking_url;
    if (order.tracking_url) $('#statusTrackingLink').href = order.tracking_url;
    openOverlay('orderStatusOverlay');
  }).catch(() => notify('This order link is not available.'));
}

// Keep return navigation inside the store, even for visitors arriving from another website.
function returnToStoreHome() {
  document.querySelectorAll('.overlay:not([hidden])').forEach(overlay => closeOverlay(overlay.id));
  category = '';
  brand = '';
  $('#searchInput').value = '';
  $('#mainNav').classList.remove('open');
  renderProducts();
  const homeUrl = new URL(location.href);
  homeUrl.searchParams.delete('order');
  homeUrl.hash = 'top';
  history.replaceState(null, '', homeUrl);
  $('#top').scrollIntoView({behavior: 'smooth'});
  const homeLink = document.querySelector('a[aria-label="Zarin Cloths home"]');
  homeLink?.focus({preventScroll: true});
}
function addStoreBackButton(container, label, onClick) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'store-back-button';
  button.textContent = '\u2190 ' + label;
  button.addEventListener('click', onClick);
  container.prepend(button);
}
const backButtonStyle = document.createElement('style');
backButtonStyle.textContent = '.store-back-button{display:block;width:fit-content;min-height:44px;padding:10px 14px;margin:0 48px 18px 0;border:1px solid currentColor;border-radius:6px;background:transparent;color:inherit;font:inherit;font-size:14px;cursor:pointer;text-align:left;grid-column:1/-1}.store-back-button:hover{background:#f1e9df}.store-back-button:focus-visible{outline:3px solid #956b43;outline-offset:3px}';
document.head.append(backButtonStyle);
addStoreBackButton($('#shop'), 'Back to home', returnToStoreHome);
[
  ['productOverlay', 'Back to collection'],
  ['cartOverlay', 'Continue shopping'],
  ['checkoutOverlay', 'Back to bag'],
  ['confirmationOverlay', 'Back to home'],
  ['orderStatusOverlay', 'Back to home'],
  ['adminOverlay', 'Back to store']
].forEach(([id, label]) => {
  const overlay = $('#' + id);
  addStoreBackButton(overlay.firstElementChild, label, () => {
    if (['confirmationOverlay', 'orderStatusOverlay', 'adminOverlay'].includes(id)) {
      returnToStoreHome();
    } else {
      closeOverlay(id);
      if (id === 'checkoutOverlay') { renderCart(); openOverlay('cartOverlay'); }
    }
  });
});

// Floating announcements and the shopping bag share the store's green and gold palette.
const announcement = $('.announcement');
const announcementMessage = 'Welcome to Zarin Cloths • Buy one extra item and save 80% on delivery for that additional item — just Rs 50 instead of Rs 250 • First-item delivery Rs 250 •';
announcement.innerHTML = `<div class="announcement-window"><div class="announcement-track"><span>${announcementMessage}</span><span aria-hidden="true">${announcementMessage}</span></div></div><button type="button" class="announcement-pause" aria-label="Pause announcement" aria-pressed="false">Ⅱ</button>`;
announcement.setAttribute('aria-label', 'Store welcome and delivery offer');
$('.announcement-pause').addEventListener('click', event => {
  const paused = announcement.classList.toggle('announcement-paused');
  event.currentTarget.setAttribute('aria-pressed', String(paused));
  event.currentTarget.setAttribute('aria-label', paused ? 'Play announcement' : 'Pause announcement');
  event.currentTarget.textContent = paused ? '▶' : 'Ⅱ';
});
$('#cartButton').innerHTML = '<svg width="23" height="25" viewBox="0 0 24 26" fill="none" aria-hidden="true"><path d="M4 8h16l1 16H3L4 8Z" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/><path d="M8 10V6a4 4 0 0 1 8 0v4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg><b class="bag-label">My bag</b><span id="cartCount">0</span>';
renderCart();
const shoppingStyle = document.createElement('style');
shoppingStyle.textContent = `
.announcement{position:sticky;top:8px;z-index:25;margin:8px 12px;height:44px;border:1px solid #c6a76d66;border-radius:24px;box-shadow:0 5px 18px #18352a22;justify-content:initial;gap:0;letter-spacing:.03em;text-transform:none;font-size:12px}
.announcement-window{flex:1;min-width:0;overflow:hidden;border-radius:24px}
.announcement-track{display:flex;width:max-content;animation:zarin-announcement 38s linear infinite}
.announcement-track>span{display:block;flex-shrink:0;white-space:nowrap;padding-right:36px;color:#fff7e7}
.announcement-pause{flex-shrink:0;width:44px;height:42px;border:0;border-left:1px solid #ffffff30;border-radius:0 24px 24px 0;background:transparent;color:white;font-size:15px}
.announcement:hover .announcement-track,.announcement:focus-within .announcement-track,.announcement-paused .announcement-track{animation-play-state:paused}
@keyframes zarin-announcement{to{transform:translateX(-50%)}}
.site-header{top:60px}
.bag-button{display:flex;align-items:center;gap:9px;border:1px solid var(--line);border-radius:28px;padding:9px 12px;min-height:44px;color:var(--green);background:var(--paper)}
.bag-button .bag-label{font-size:10px;font-weight:600;letter-spacing:.07em}.bag-button span{margin:0;background:var(--green);color:white;border:0;min-width:22px;width:auto;padding:0 5px;height:22px}
#cartOverlay .drawer{width:min(100%,480px);background:#f7f4ee;box-shadow:-18px 0 60px #18352a22;padding:24px;display:flex;flex-direction:column;overflow-y:auto}
#cartOverlay .drawer-head{padding:6px 0 20px;border-bottom:1px solid var(--line)}
#cartOverlay .drawer-head h2{font-family:var(--serif);font-size:32px;color:var(--green);margin:0}
#cartOverlay .drawer-head .eyebrow{margin-bottom:8px}
#cartOverlay .cart-items{flex:1;padding:18px 0;overflow:visible}
#cartOverlay .cart-row{background:var(--white);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px;gap:14px}
#cartOverlay .cart-row img{border-radius:9px;object-fit:cover}
#cartOverlay .quantity-control{border-radius:20px;overflow:hidden;background:var(--paper)}
#cartOverlay .quantity-control button{min-width:36px;min-height:36px}
#cartOverlay .remove-link{color:var(--rose);min-height:36px}
#cartOverlay .cart-bottom{background:var(--white);border:1px solid var(--line);border-radius:16px;padding:20px;flex-shrink:0}
#cartOverlay .shipping-note{background:#eaf0e9;color:var(--green);border-radius:10px;padding:12px;font-size:12px;line-height:1.6;margin-bottom:16px}
#cartOverlay .checkout-button{border-radius:10px;min-height:50px;width:100%;margin-top:14px}
#cartOverlay .empty-state{padding:45px 20px;font-family:var(--serif);font-size:23px;color:var(--green);line-height:1.5}
@media(max-width:680px){.announcement{margin:6px 8px;top:6px;font-size:11px}.site-header{top:56px}.bag-button{padding:8px;gap:6px}.bag-label{display:none}#cartOverlay .drawer{padding:18px}#cartOverlay .cart-bottom{padding:16px}}
@media(prefers-reduced-motion:reduce){.announcement-track{animation:none;width:auto}.announcement-track>span{white-space:normal;padding:8px 12px;line-height:1.5}.announcement-track>span[aria-hidden]{display:none}.announcement{height:auto;position:relative;top:0}.announcement-pause{display:none}.site-header{top:0}}
`;
document.head.append(shoppingStyle);

// Hide the welcome strip after leaving the top of the page.
function updateAnnouncementVisibility() {
  document.body.classList.toggle('announcement-scrolled', window.scrollY > 60);
}
const announcementScrollStyle = document.createElement('style');
announcementScrollStyle.textContent = '.announcement{transition:transform .2s ease,opacity .2s ease}.announcement-scrolled .announcement{transform:translateY(-130%);opacity:0;pointer-events:none;visibility:hidden}.announcement-scrolled .site-header{top:0}';
document.head.append(announcementScrollStyle);
window.addEventListener('scroll', updateAnnouncementVisibility, {passive:true});
updateAnnouncementVisibility();
