// auth-ui.js

(function () {
  const LS_TOKEN = 'auth_token';
  const LS_USER  = 'auth_user';

  const PROFILE_PAGE = 'account.html';  // страница личного кабинета
  const LOGIN_PAGE   = 'order.html';    // страница входа

  try {
    const li = document.querySelector('header nav .nav-cta');
    if (!li) return;

    const rawToken = localStorage.getItem(LS_TOKEN);
    const rawUser  = localStorage.getItem(LS_USER);

    // НЕ ВОШЁЛ
    if (!rawToken || !rawUser) {
      li.innerHTML = `<a class="btn-login" href="${LOGIN_PAGE}">Войти</a>`;
      return;
    }

    let user;
    try {
      user = JSON.parse(rawUser);
    } catch (e) {
      console.error('[auth_ui] ошибка JSON.parse(auth_user):', e);
      li.innerHTML = `<a class="btn-login" href="${LOGIN_PAGE}">Войти</a>`;
      return;
    }

    const fullNameRaw = String(user.full_name || user.name || '').trim();
    const parts     = fullNameRaw.split(/\s+/);
    const firstName = parts[0] || 'Профиль';
    const lastName  = parts[1] || '';

    let shortName = firstName;
    if (lastName) {
      shortName += ' ' + lastName[0].toUpperCase() + '.';
    }

    li.innerHTML = `
      <a href="${PROFILE_PAGE}" class="user-mini">
        <span class="user-mini__avatar">👤</span>
        <span class="user-mini__name">${shortName}</span>
      </a>
    `;
  } catch (e) {
    console.error('[auth_ui] общая ошибка:', e);
  }
})();
