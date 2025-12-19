// shop.js — логика корзины

const API_BASE        = window.API_BASE;
const LS_CART         = 'cart';
const LS_TOKEN        = 'auth_token';
const LS_AFTER_LOGIN  = 'after_login_redirect';
const LS_QTY          = 'product_qty';   // состояние счётчиков на product.html

const messageBox = document.getElementById('cartMessage');

/** Показ сообщения над корзиной */
function showCartMessage(text, type = 'info') {
  if (!messageBox) return;

  messageBox.textContent = text || '';

  messageBox.classList.remove('cart-message--success', 'cart-message--error');

  if (!text) return;

  if (type === 'success') {
    messageBox.classList.add('cart-message--success');
  } else if (type === 'error') {
    messageBox.classList.add('cart-message--error');
  }
}

/** форматирование цены (копейки → ₽) */
function money(cents) {
  const rub = (Number(cents) || 0) / 100;
  return rub.toLocaleString('ru-RU', { style: 'currency', currency: 'RUB' });
}

const readCart  = () => JSON.parse(localStorage.getItem(LS_CART) || '[]');
const writeCart = (a) => localStorage.setItem(LS_CART, JSON.stringify(a));

const readQtyMap  = () => JSON.parse(localStorage.getItem(LS_QTY) || '{}');
const writeQtyMap = (m) => localStorage.setItem(LS_QTY, JSON.stringify(m));

/** Установить количество товара в корзине */
function setQty(id, val) {
  const arr = readCart();
  const i   = arr.findIndex(x => x.id === id);
  if (i === -1) return;

  const m = readQtyMap();
  const n = parseInt(val || '0', 10);

  // 0 или меньше — удаляем товар
  if (!Number.isFinite(n) || n <= 0) {
    arr.splice(i, 1);
    delete m[id];
    writeCart(arr);
    writeQtyMap(m);
    render();
    return;
  }

  arr[i].qty = n;
  m[id]      = n;

  writeCart(arr);
  writeQtyMap(m);
  render();
}

/** Отрисовка корзины */
function render() {
  const items      = readCart();
  const list       = document.getElementById('cartItems');
  const empty      = document.getElementById('emptyState');
  const checkout   = document.getElementById('checkoutBtn');
  const clearBtn   = document.getElementById('clearBtn');
  const summaryBox = document.getElementById('cartSummary');
  const cartWrap   = document.getElementById('cartSection');

  if (!list) return;

  list.innerHTML = '';
  let total = 0;
  let count = 0;

  // ===== КОРЗИНА ПУСТА =====
  if (!items.length) {
    if (cartWrap) {
      cartWrap.classList.add('is-empty');
      cartWrap.classList.remove('has-items', 'has-one');
    }

    if (empty)      empty.style.display = 'flex';
    if (summaryBox) summaryBox.style.display = 'none';
    if (checkout)   checkout.disabled = true;
    if (clearBtn)   clearBtn.disabled = true;

    const cEl = document.getElementById('summaryCount');
    const tEl = document.getElementById('summaryTotal');
    if (cEl) cEl.textContent = '0';
    if (tEl) tEl.textContent = money(0);

    return;
  }

  // ===== ЕСТЬ ТОВАРЫ =====
  if (cartWrap) {
    cartWrap.classList.add('has-items');
    cartWrap.classList.remove('is-empty');

    if (items.length === 1) cartWrap.classList.add('has-one');
    else                    cartWrap.classList.remove('has-one');
  }

  if (empty)      empty.style.display = 'none';
  if (summaryBox) summaryBox.style.display = 'block';
  if (checkout)   checkout.disabled = false;
  if (clearBtn)   clearBtn.disabled = false;

  items.forEach(it => {
    const qty  = Math.max(1, Number(it.qty || 1));
    const line = (Number(it.price) || 0) * qty;
    total += line;
    count += qty;

    const row = document.createElement('article');
    row.className = 'cart-item';
    row.innerHTML = `
      <img class="thumb" src="${it.image || ''}" alt="${it.name}">
      <div class="info">
        <h3 class="title">${it.name}</h3>
        <div class="meta"><span class="price">${money(it.price)}</span></div>
        <div class="qty">
          <button class="qty-btn" data-a="dec">−</button>
          <input class="qty-input" type="number" min="0" value="${qty}">
          <button class="qty-btn" data-a="inc">+</button>
        </div>
      </div>
      <div class="line-total">${money(line)}</div>
      <button class="remove">×</button>
    `;

    const input = row.querySelector('.qty-input');

    row.querySelector('[data-a="inc"]').onclick = () => {
      const newVal = Number(input.value || '0') + 1;
      input.value  = newVal;
      setQty(it.id, newVal);
    };

    row.querySelector('[data-a="dec"]').onclick = () => {
      const newVal = Number(input.value || '1') - 1;
      setQty(it.id, newVal);
    };

    input.onchange = (e) => {
      const newVal = Number(e.target.value || '0');
      setQty(it.id, newVal);
    };

    row.querySelector('.remove').onclick = () => {
      const arr = readCart().filter(x => x.id !== it.id);
      const m   = readQtyMap();
      delete m[it.id];
      writeCart(arr);
      writeQtyMap(m);
      render();
    };

    list.appendChild(row);
  });

  const cEl = document.getElementById('summaryCount');
  const tEl = document.getElementById('summaryTotal');
  if (cEl) cEl.textContent = String(count);
  if (tEl) tEl.textContent = money(total);
}

/* Очистка корзины */
const clearBtn = document.getElementById('clearBtn');
if (clearBtn) {
  clearBtn.onclick = () => {
    localStorage.removeItem(LS_CART);
    localStorage.removeItem(LS_QTY);
    render();
    showCartMessage('Корзина очищена.', 'success');
  };
}

/* Оформить заказ */
const checkoutBtn = document.getElementById('checkoutBtn');
if (checkoutBtn) {
  checkoutBtn.onclick = async () => {
    const token = localStorage.getItem(LS_TOKEN);

    if (!token) {
      localStorage.setItem(LS_AFTER_LOGIN, 'cart.html');
      window.location.href = 'order.html';
      return;
    }

    const items = readCart().map(i => ({ id: i.id, qty: i.qty }));
    if (!items.length) {
      showCartMessage('В корзине нет товаров.', 'error');
      return;
    }

    showCartMessage('Отправляем заказ...', 'info');

    try {
      const res = await fetch(`${API_BASE}/api/orders`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, items })
      });

      const data = await res.json();

      if (!res.ok || !data.ok) {
        showCartMessage('Не удалось оформить заказ. Попробуйте позже.', 'error');
        return;
      }

      localStorage.removeItem(LS_CART);
      localStorage.removeItem(LS_QTY);
      render();

      showCartMessage(
        `Заказ №${data.orderId} оформлен. Сумма: ${money(data.total)}.`,
        'success'
      );
    } catch (e) {
      console.error(e);
      showCartMessage('Сервер недоступен. Попробуйте позже.', 'error');
    }
  };
}

render();
