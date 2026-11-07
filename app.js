const ADMIN_EMAIL = 'officialnumanzarin@gmail.com';
const CATEGORY_IMAGES = {
  "Men's Unstitched": 'assets/mens-category.png',
  'Women\'s Clothing': 'assets/womens-category.png',
  Shawls: 'assets/shawls-category.png',
  'Home & Accessories': 'assets/home-category.png',
  'On Sale': 'assets/womens-category.png'
};
const seedProducts = [
  { id: 'm-01', name: 'The Everyday Edit', category: "Men's Unstitched", price: 3950, stock: 12, description: 'A refined fabric selection for everyday wear.', image: CATEGORY_IMAGES["Men's Unstitched"] },
  { id: 'm-02', name: 'Classic Olive Weave', category: "Men's Unstitched", price: 4250, stock: 8, description: 'Soft textured fabric in a timeless olive tone.', image: CATEGORY_IMAGES["Men's Unstitched"] },
  { id: 'w-01', name: 'Rose Garden Suit', category: "Women's Clothing", price: 6250, stock: 6, description: 'An embroidered ensemble in warm rose and cream.', image: CATEGORY_IMAGES["Women's Clothing"] },
  { id: 'w-02', name: 'Soft Petal Edit', category: "Women's Clothing", price: 4950, stock: 9, description: 'A graceful, easy-to-style seasonal favourite.', image: CATEGORY_IMAGES["Women's Clothing"] },
  { id: 's-01', name: 'Heritage Woven Shawl', category: 'Shawls', price: 3250, stock: 7, description: 'A soft woven layer in earthy, versatile shades.', image: CATEGORY_IMAGES.Shawls },
  { id: 'h-01', name: 'Quiet Bloom Cushion', category: 'Home & Accessories', price: 1850, stock: 14, description: 'A considered embroidered accent for your home.', image: CATEGORY_IMAGES['Home & Accessories'] },
  { id: 'sale-01', name: 'Last Season Find', category: 'On Sale', price: 4600, salePrice: 3450, stock: 4, description: 'A special price on a limited seasonal selection.', image: CATEGORY_IMAGES['On Sale'] }
];
const readStore = (key, fallback) => {
  try { const value = JSON.parse(localStorage.getItem(key)); return value ?? fallback; } catch { return fallback; }
};
let products = readStore('zarin-preview-products', seedProducts);
let cart = readStore('zarin-preview-cart', []);
let orders = readStore('zarin-preview-orders', []);
let activeCategory = '';
const money = n => `Rs ${Number(n || 0).toLocaleString('en-PK')}`;
const persist = () => {
  localStorage.setItem('zarin-preview-products', JSON.stringify(products));
  localStorage.setItem('zarin-preview-cart', JSON.stringify(cart));
  localStorage.setItem('zarin-preview-orders', JSON.stringify(orders));
};
const toast = message => {
  const el = document.querySelector('#toast'); el.textContent = message; el.classList.add('show');
  clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2400);
};
const itemCount = () => cart.reduce((sum, item) => sum + item.quantity, 0);
const subtotal = () => cart.reduce((sum, item) => sum + (item.price * item.quantity), 0);
const deliveryFee = () => itemCount() ? 250 + (itemCount() - 1) * 50 : 0;
const actualPrice = product => Number(product.salePrice || product.price);

function renderCategories() {
  const categories = [
    ["Men's Unstitched", 'A considered classic'],
    ["Women's Clothing", 'Soft details, lovely layers'],
    ['Shawls', 'A little warmth'],
    ['Home & Accessories', 'Thoughtful finishing touches'],
    ['On Sale', 'Special finds, special prices']
  ];
  document.querySelector('#categoryGrid').innerHTML = categories.map(([name, caption]) => `
    <button class="category-card ${name === 'On Sale' ? 'sale-card' : ''}" data-category="${name}">
      ${name === 'On Sale' ? '<span class="sale-art"></span>' : `<img src="${CATEGORY_IMAGES[name]}" alt="${name}" loading="lazy">`}
      <span class="category-overlay"><strong>${name}</strong><small>${caption}</small></span>
    </button>`).join('');
  document.querySelectorAll('.category-card').forEach(button => button.addEventListener('click', () => setCategory(button.dataset.category)));
}
function visibleProducts() {
  const query = document.querySelector('#searchInput').value.trim().toLowerCase();
  let list = products.filter(p => (!activeCategory || p.category === activeCategory) && (!query || `${p.name} ${p.category} ${p.description}`.toLowerCase().includes(query)));
  const sort = document.querySelector('#sortSelect').value;
  if (sort === 'price-low') list.sort((a,b) => actualPrice(a) - actualPrice(b));
  if (sort === 'price-high') list.sort((a,b) => actualPrice(b) - actualPrice(a));
  return list;
}
function renderProducts() {
  const list = visibleProducts();
  document.querySelector('#collectionTitle').textContent = activeCategory || 'A few favourites';
  document.querySelector('#productGrid').innerHTML = list.map(p => `
    <article class="product-card"><div class="product-image"><img src="${p.image || CATEGORY_IMAGES[p.category]}" alt="${p.name}" loading="lazy">${p.salePrice ? '<span class="product-badge">Special price</span>' : ''}${p.stock < 1 ? '<span class="product-badge">Sold out</span>' : ''}<button class="quick-add" data-add="${p.id}" ${p.stock < 1 ? 'disabled' : ''}>${p.stock < 1 ? 'Currently unavailable' : 'Add to bag +'}</button></div><div class="product-details"><span class="product-category">${p.category}</span><h3 class="product-title">${p.name}</h3><div class="product-price">${money(actualPrice(p))}${p.salePrice ? `<span class="old-price">${money(p.price)}</span>` : ''}</div></div></article>`).join('');
  document.querySelector('#emptyState').hidden = list.length > 0;
  document.querySelectorAll('[data-add]').forEach(button => button.addEventListener('click', () => addToCart(button.dataset.add)));
}
function setCategory(category) {
  activeCategory = category;
  document.querySelector('#searchInput').value = '';
  document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' });
  document.querySelector('#mainNav').classList.remove('open');
  renderProducts();
}
function addToCart(id) {
  const product = products.find(p => p.id === id); if (!product || product.stock < 1) return;
  const existing = cart.find(item => item.id === id);
  if (existing) { if (existing.quantity >= product.stock) return toast('That is all the available preview stock.'); existing.quantity += 1; }
  else cart.push({ id, quantity: 1, name: product.name, category: product.category, image: product.image || CATEGORY_IMAGES[product.category], price: actualPrice(product) });
  persist(); renderCart(); toast(`${product.name} added to your bag.`);
}
function changeQuantity(id, delta) {
  const row = cart.find(item => item.id === id); const product = products.find(p => p.id === id); if (!row) return;
  row.quantity += delta;
  if (row.quantity < 1) cart = cart.filter(item => item.id !== id);
  else if (product && row.quantity > product.stock) { row.quantity = product.stock; toast('Preview stock limit reached.'); }
  persist(); renderCart();
}
function renderCart() {
  const count = itemCount();
  document.querySelector('#cartCount').textContent = count;
  document.querySelector('#drawerCount').textContent = `(${count})`;
  document.querySelector('#cartItems').innerHTML = cart.length ? cart.map(item => `<div class="cart-row"><img src="${item.image}" alt=""><div><h3>${item.name}</h3><p>${money(item.price)} each</p><div class="quantity-control"><button data-qty="-1" data-id="${item.id}" aria-label="Remove one">−</button><span>${item.quantity}</span><button data-qty="1" data-id="${item.id}" aria-label="Add one">+</button></div></div><button class="remove-link" data-remove="${item.id}">Remove</button></div>`).join('') : '<div class="empty-state">Your bag is waiting for something lovely.</div>';
  document.querySelector('#cartSubtotal').textContent = money(subtotal());
  document.querySelector('#cartShipping').textContent = money(deliveryFee());
  document.querySelector('#cartTotal').textContent = money(subtotal() + deliveryFee());
  document.querySelector('#shippingNote').textContent = count ? `Delivery: Rs 250 for the first item, then Rs 50 for each additional item (${count} ${count === 1 ? 'item' : 'items'}).` : 'Nationwide delivery across Pakistan.';
  document.querySelectorAll('[data-qty]').forEach(b => b.addEventListener('click', () => changeQuantity(b.dataset.id, Number(b.dataset.qty))));
  document.querySelectorAll('[data-remove]').forEach(b => b.addEventListener('click', () => { cart = cart.filter(item => item.id !== b.dataset.remove); persist(); renderCart(); }));
}
function openOverlay(id) { document.querySelector(`#${id}`).hidden = false; document.body.style.overflow = 'hidden'; }
function closeOverlay(id) { document.querySelector(`#${id}`).hidden = true; if (!document.querySelector('.overlay:not([hidden])')) document.body.style.overflow = ''; }
function renderAdmin() {
  document.querySelector('#adminProductCount').textContent = products.length;
  document.querySelector('#adminLowStock').textContent = products.filter(p => p.stock <= 5).length;
  document.querySelector('#orderBadge').textContent = orders.length;
  document.querySelector('#adminProductList').innerHTML = products.map(p => `<div class="admin-item"><img src="${p.image || CATEGORY_IMAGES[p.category]}" alt=""><div><h4>${p.name}</h4><p>${p.category} · ${money(actualPrice(p))} · Stock: ${p.stock}</p></div><div class="admin-item-actions"><button data-stock="-1" data-id="${p.id}">− stock</button><button data-stock="1" data-id="${p.id}">+ stock</button><button class="delete-button" data-delete="${p.id}">Remove</button></div></div>`).join('') || '<p class="muted">No products yet.</p>';
  document.querySelector('#adminOrderList').innerHTML = orders.length ? [...orders].reverse().map(o => `<div class="order-card"><h4>${o.name} · ${money(o.total)}</h4><p>${o.date} · ${o.phone}<br>${o.address}, ${o.city}, ${o.region}<br>${o.items.map(i => `${i.name} × ${i.quantity}`).join(' · ')}<br>Payment: Cash on delivery · Status: ${o.status}</p><select data-order-status="${o.id}"><option ${o.status === 'New' ? 'selected' : ''}>New</option><option ${o.status === 'Confirmed' ? 'selected' : ''}>Confirmed</option><option ${o.status === 'Packed' ? 'selected' : ''}>Packed</option><option ${o.status === 'Dispatched' ? 'selected' : ''}>Dispatched</option><option ${o.status === 'Delivered' ? 'selected' : ''}>Delivered</option><option ${o.status === 'Cancelled' ? 'selected' : ''}>Cancelled</option></select></div>`).join('') : '<div class="empty-state">Preview orders will appear here.</div>';
  document.querySelectorAll('[data-stock]').forEach(b => b.addEventListener('click', () => { const p = products.find(x => x.id === b.dataset.id); if (!p) return; p.stock = Math.max(0, p.stock + Number(b.dataset.stock)); persist(); renderAdmin(); renderProducts(); }));
  document.querySelectorAll('[data-delete]').forEach(b => b.addEventListener('click', () => { products = products.filter(p => p.id !== b.dataset.delete); cart = cart.filter(i => i.id !== b.dataset.delete); persist(); renderAdmin(); renderProducts(); renderCart(); }));
  document.querySelectorAll('[data-order-status]').forEach(s => s.addEventListener('change', () => { const order = orders.find(o => o.id === s.dataset.orderStatus); if (order) { order.status = s.value; persist(); } }));
}
document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeOverlay(b.dataset.close)));
document.querySelectorAll('.overlay').forEach(o => o.addEventListener('click', e => { if (e.target === o) closeOverlay(o.id); }));
document.querySelector('#cartButton').addEventListener('click', () => { renderCart(); openOverlay('cartOverlay'); });
document.querySelector('#checkoutButton').addEventListener('click', () => { if (!cart.length) return toast('Add a piece to your bag first.'); closeOverlay('cartOverlay'); document.querySelector('#checkoutSummary').innerHTML = `${itemCount()} item(s) · ${money(subtotal())} subtotal<br>Delivery: ${money(deliveryFee())}<br><b>Total due on delivery: ${money(subtotal() + deliveryFee())}</b>`; openOverlay('checkoutOverlay'); });
document.querySelector('#checkoutForm').addEventListener('submit', e => {
  e.preventDefault(); if (!cart.length) return;
  const data = Object.fromEntries(new FormData(e.currentTarget));
  for (const item of cart) { const product = products.find(p => p.id === item.id); if (product) product.stock = Math.max(0, product.stock - item.quantity); }
  orders.push({ id: crypto.randomUUID ? crypto.randomUUID() : String(Date.now()), date: new Date().toLocaleString(), ...data, items: [...cart], subtotal: subtotal(), delivery: deliveryFee(), total: subtotal() + deliveryFee(), status: 'New' });
  cart = []; persist(); e.currentTarget.reset(); renderCart(); renderProducts(); renderAdmin(); closeOverlay('checkoutOverlay'); toast('Preview order saved in this browser only.');
});
document.querySelector('#adminButton').addEventListener('click', () => { renderAdmin(); openOverlay('adminOverlay'); });
document.querySelectorAll('.tab').forEach(button => button.addEventListener('click', () => { document.querySelectorAll('.tab').forEach(t => t.classList.toggle('active', t === button)); document.querySelector('#adminProducts').hidden = button.dataset.tab !== 'products'; document.querySelector('#adminOrders').hidden = button.dataset.tab !== 'orders'; }));
document.querySelector('#productForm').addEventListener('submit', e => {
  e.preventDefault(); const form = e.currentTarget; const values = Object.fromEntries(new FormData(form)); const file = form.elements.image.files[0];
  const save = image => { products.unshift({ id: `new-${Date.now()}`, name: values.name.trim(), category: values.category, price: Number(values.price), salePrice: values.salePrice ? Number(values.salePrice) : null, stock: Number(values.stock), description: values.description.trim(), image: image || CATEGORY_IMAGES[values.category] }); persist(); renderAdmin(); renderProducts(); form.reset(); toast('Product added to this browser preview.'); };
  if (file) { const reader = new FileReader(); reader.onload = () => save(reader.result); reader.readAsDataURL(file); } else save('');
});
document.querySelector('#searchInput').addEventListener('input', renderProducts);
document.querySelector('#sortSelect').addEventListener('change', renderProducts);
document.querySelectorAll('[data-category-link]').forEach(link => link.addEventListener('click', () => setCategory(link.dataset.categoryLink)));
document.querySelector('#searchButton').addEventListener('click', () => { document.querySelector('#shop').scrollIntoView({ behavior: 'smooth' }); document.querySelector('#searchInput').focus({ preventScroll: true }); });
document.querySelector('#menuToggle').addEventListener('click', () => document.querySelector('#mainNav').classList.toggle('open'));
document.querySelector('#newsletterForm').addEventListener('submit', e => { e.preventDefault(); e.currentTarget.reset(); toast('Thanks for your interest in Zarin Cloths.'); });
document.querySelector('#year').textContent = new Date().getFullYear();
renderCategories(); renderProducts(); renderCart();
