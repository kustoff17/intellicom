// old-frontend/config.js
// Единая точка настройки API.
// Локально -> http://localhost:4000
// На Render -> https://<your-backend>.onrender.com

(function () {
  const isLocal =
    location.hostname === 'localhost' || location.hostname === '127.0.0.1';

  // !!! ПОСЛЕ ДЕПЛОЯ backend на Render замени на свой URL !!!
  // Пример: https://intellicom-backend.onrender.com
  const PROD_API_BASE = 'https://REPLACE_WITH_YOUR_BACKEND_URL';

  window.API_BASE = isLocal ? 'http://localhost:4000' : PROD_API_BASE;
})();
