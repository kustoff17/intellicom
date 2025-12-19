// products.js

const API_BASE = window.API_BASE;

const LS_CART  = 'cart';
const LS_QTY   = 'product_qty';
const LS_TOKEN = 'auth_token';
const LS_AFTER_LOGIN = 'after_login_redirect';

/* ---------- ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ---------- */

function money(cents) {
  const rub = (Number(cents) || 0) / 100;
  return rub.toLocaleString('ru-RU', { style: 'currency', currency: 'RUB' });
}

const readCart  = () => JSON.parse(localStorage.getItem(LS_CART) || '[]');
const writeCart = (a) => localStorage.setItem(LS_CART, JSON.stringify(a));

function readQtyState() {
  try { return JSON.parse(localStorage.getItem(LS_QTY) || '{}'); }
  catch { return {}; }
}
function writeQtyState(state) {
  localStorage.setItem(LS_QTY, JSON.stringify(state));
}

/**
 * Синхронизация product.html ↔ корзина.
 * qty = 0 => товар удаляем из корзины.
 */
function setCartQtyFromProduct(p, qty) {
  const cart = readCart();
  const i = cart.findIndex(x => x.id === p.id);

  if (qty <= 0) {
    if (i > -1) cart.splice(i, 1);
  } else if (i > -1) {
    cart[i].qty = qty;
  } else {
    cart.push({
      id: p.id,
      name: p.name,
      price: p.price,
      image: p.image_url,
      qty
    });
  }
  writeCart(cart);
}

/* ---------- КАРТОЧКА ТОВАРА ---------- */

function card(p) {
  const el = document.createElement('div');
  el.className = 'product-card';

  const stock = Number(p.stock ?? 0);

  // начальное количество:
  // 1) из product_qty
  // 2) если там нет – из корзины
  let qtyState = readQtyState();
  let savedQty = Number(qtyState[p.id] || 0);

  if (!savedQty) {
    const fromCart = readCart().find(i => i.id === p.id);
    if (fromCart) savedQty = Number(fromCart.qty) || 0;
  }

  // если есть сохранённое – не больше стока, иначе 1
  const initialQty = savedQty > 0
    ? Math.min(savedQty, stock || savedQty)
    : 1;

  el.innerHTML = `
    <img src="${p.image_url}" alt="${p.name}">
    <h3>${p.name}</h3>
    <p>${p.description || ''}</p>
    <p class="price">${money(p.price)}</p>
    <p class="stock">В наличии: <span class="stock-value">${stock}</span> шт.</p>

    <div class="card-actions">
      <button class="btn add-btn"${stock <= 0 ? ' disabled' : ''}>
        ${stock > 0 ? 'Заказать' : 'Нет в наличии'}
      </button>

      <div class="qty-panel">
        <div class="qty-controls">
          <button class="qty-btn" data-a="dec">−</button>
          <input class="qty-input" type="number" min="0" max="${stock}" value="${initialQty}">
          <button class="qty-btn" data-a="inc">+</button>
        </div>
        <button class="btn to-cart">В корзину</button>
      </div>
    </div>
  `;

  const actions   = el.querySelector('.card-actions');
  const addBtn    = el.querySelector('.add-btn');
  const qtyInput  = el.querySelector('.qty-input');
  const toCart    = el.querySelector('.to-cart');
  const decBtn    = el.querySelector('[data-a="dec"]');
  const incBtn    = el.querySelector('[data-a="inc"]');

  // Если товара нет – только надпись "Нет в наличии"
  if (stock <= 0) {
    actions.classList.add('is-disabled');
    return el;
  }

  // переключение режима UI (Заказать / счётчик)
  const applyUiStateByQty = (val) => {
    if (val > 0) {
      actions.classList.remove('is-closed');
      actions.classList.add('is-open');
    } else {
      actions.classList.remove('is-open');
      actions.classList.add('is-closed');
    }
  };

  // сохранить количество в localStorage + корзина + UI
  const saveQty = (valRaw) => {
    let val = Number(valRaw);
    if (!Number.isFinite(val) || val < 0) val = 0;
    if (stock > 0 && val > stock) val = stock;

    qtyInput.value = String(val);

    const state = readQtyState();
    if (val > 0) state[p.id] = val;
    else delete state[p.id];
    writeQtyState(state);

    setCartQtyFromProduct(p, val);
    applyUiStateByQty(val);
  };

  // стартовое состояние
  if (savedQty > 0) {
    saveQty(savedQty);
  } else {
    applyUiStateByQty(0);   // закрыта, кнопка "Заказать"
    qtyInput.value = '0';
  }

  // "Заказать" -> сразу 1 шт
  addBtn.addEventListener('click', () => {
    saveQty(1);
  });

  // минус: можно уйти в 0 => удаление из корзины
  decBtn.addEventListener('click', () => {
    const current = Number(qtyInput.value || '0');
    saveQty(current - 1);
  });

  // плюс
  incBtn.addEventListener('click', () => {
    const current = Number(qtyInput.value || '0');
    saveQty(current + 1);
  });

  // ручной ввод
  qtyInput.addEventListener('change', (e) => {
    saveQty(e.target.value);
  });

  // "В корзину" просто ведёт в cart.html — данные уже в localStorage
  toCart.addEventListener('click', (e) => {
    e.preventDefault();
    window.location.href = 'cart.html';
  });

  return el;
}

/* ---------- КАТЕГОРИИ, СОРТ, ФИЛЬТР ЦЕН ---------- */

let allProducts = [];
let currentSort = 'popular'; // popular | priceAsc | priceDesc

// диапазон в КОПЕЙКАХ
let priceFilter = {
  min: 0,
  max: Infinity,
  currentMin: 0,
  currentMax: Infinity,
};

function normalizeCategory(catRaw) {
  const s = String(catRaw || '').toLowerCase();
  if (s.includes('видео') || s.includes('камера')) return 'video';
  if (s.includes('пожар') || s.includes('дым'))    return 'fire';
  if (s.includes('охран') || s.includes('сигнал')) return 'security';
  return 'other';
}

function sortList(list) {
  const arr = [...list];

  switch (currentSort) {
    case 'priceAsc':
      arr.sort((a, b) => (a.price || 0) - (b.price || 0));
      break;
    case 'priceDesc':
      arr.sort((a, b) => (b.price || 0) - (a.price || 0));
      break;
    case 'popular':
    default: {
      const getPop = (x) =>
        Number(x.popularity ?? x.popular ?? x.sold ?? 0) || 0;
      arr.sort((a, b) => getPop(b) - getPop(a) || (b.id || 0) - (a.id || 0));
      break;
    }
  }
  return arr;
}

function renderProducts() {
  const container = document.getElementById('productContainer');
  if (!container) return;

  container.innerHTML = '';

  const filtered = allProducts.filter(p => {
    const price = Number(p.price) || 0;
    return price >= priceFilter.currentMin && price <= priceFilter.currentMax;
  });

  const groups = { video: [], fire: [], security: [], other: [] };

  filtered.forEach(p => {
    const key = normalizeCategory(p.category);
    if (groups[key]) groups[key].push(p);
    else groups.other.push(p);
  });

  const order = [
    { key: 'video',    title: 'Видеонаблюдение' },
    { key: 'fire',     title: 'Пожарная безопасность' },
    { key: 'security', title: 'Охранная сигнализация' },
    { key: 'other',    title: 'Другое оборудование' },
  ];

  order.forEach(({ key, title }) => {
    const list = groups[key];
    if (!list || !list.length) return;

    const section = document.createElement('section');
    section.className = 'category-block';

    const h = document.createElement('h3');
    h.className = 'category-title';
    h.textContent = title;
    section.appendChild(h);

    const grid = document.createElement('div');
    grid.className = 'product-grid';

    sortList(list).forEach(p => grid.appendChild(card(p)));

    section.appendChild(grid);
    container.appendChild(section);
  });

  if (!container.children.length) {
    const msg = document.createElement('p');
    msg.style.textAlign = 'center';
    msg.style.marginTop = '20px';
    msg.textContent = 'Нет товаров в выбранном ценовом диапазоне.';
    container.appendChild(msg);
  }
}

/* ---------- ПРИЖАТЬ / ОТЦЕНТРОВАТЬ КАРТОЧКИ ПРИ ФИЛЬТРАЦИИ ---------- */

function applyFilteredLayout(isFiltered) {
  const page = document.querySelector('body.page-products');
  if (!page) return;

  if (isFiltered) page.classList.add('products-tight');
  else page.classList.remove('products-tight');
}

/* ---------- ДВА ПОЛЗУНКА ЦЕНЫ (ОДНА ЛИНИЯ) ---------- */

function initPriceFilter() {
  const sliderMin = document.getElementById('priceMin');
  const sliderMax = document.getElementById('priceMax');
  const rangeText = document.getElementById('priceRangeText');
  const trackFill = document.querySelector('.price-filter__fill');

  if (!sliderMin || !sliderMax || !allProducts.length) {
    renderProducts();
    return;
  }

  const prices = allProducts.map(p => Number(p.price) || 0);
  const minC = Math.min(...prices);
  const maxC = Math.max(...prices);

  priceFilter.min = minC;
  priceFilter.max = maxC;

  const minRub = Math.floor(minC / 100);
  const maxRub = Math.ceil(maxC / 100);

  sliderMin.min = sliderMax.min = minRub;
  sliderMin.max = sliderMax.max = maxRub;
  sliderMin.value = minRub;
  sliderMax.value = maxRub;

  const fmt = (r) =>
    r.toLocaleString('ru-RU', { style: 'currency', currency: 'RUB' });

  const update = (from) => {
    let vMin = Number(sliderMin.value);
    let vMax = Number(sliderMax.value);

    if (!Number.isFinite(vMin)) vMin = minRub;
    if (!Number.isFinite(vMax)) vMax = maxRub;

    if (vMin > vMax) {
      if (from === sliderMin) vMax = vMin;
      else vMin = vMax;
    }

    sliderMin.value = vMin;
    sliderMax.value = vMax;

    priceFilter.currentMin = vMin * 100;
    priceFilter.currentMax = vMax * 100;

    if (rangeText) {
      rangeText.textContent = `от ${fmt(vMin)} до ${fmt(vMax)}`;
    }

    if (trackFill) {
      const range = maxRub - minRub || 1;
      const percentMin = ((vMin - minRub) / range) * 100;
      const percentMax = ((vMax - minRub) / range) * 100;

      trackFill.style.left  = percentMin + '%';
      trackFill.style.right = (100 - percentMax) + '%';
    }

    const isFiltered = (vMin > minRub) || (vMax < maxRub);
    applyFilteredLayout(isFiltered);

    renderProducts();
  };

  sliderMin.oninput = () => update(sliderMin);
  sliderMax.oninput = () => update(sliderMax);

  update();
}

/* ---------- ЗАГРУЗКА ТОВАРОВ ---------- */

async function loadProducts() {
  const sortSelect = document.getElementById('sortSelect');
  if (sortSelect) {
    sortSelect.value = currentSort;
    sortSelect.addEventListener('change', (e) => {
      currentSort = e.target.value;
      renderProducts();
    });
  }

  const container = document.getElementById('productContainer');
  if (!container) return;

  container.textContent = 'Загрузка...';

  try {
    const res = await fetch(`${API_BASE}/api/products`);
    const data = await res.json();

    allProducts = Array.isArray(data) ? data : [];

    initPriceFilter();
  } catch (e) {
    console.error('products.js: ошибка при загрузке товаров', e);
    container.textContent = 'Не удалось загрузить товары';
  } finally {
    document.body.classList.remove('loading');
  }
}

loadProducts();
