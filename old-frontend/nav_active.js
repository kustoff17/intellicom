// nav_active.js
document.addEventListener('DOMContentLoaded', () => {
  const path = location.pathname.split('/').pop() || 'index.html';

  document.querySelectorAll('nav a[href]').forEach(a => {
    const href = a.getAttribute('href');
    if (!href) return;

    const file = href.split('/').pop();

    // Совпадает имя файла — эта ссылка активная
    if (file === path) {
      a.classList.add('active');
    }
  });
});
