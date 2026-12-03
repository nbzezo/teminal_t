(() => {
  const system = matchMedia('(prefers-color-scheme: light)');
  const root = window.parent;
  function apply() {
    const stored = localStorage.getItem('appTheme');
    const choice = ['light', 'dark', 'system'].includes(stored) ? stored : 'system';
    document.documentElement.dataset.appearance = choice === 'system' ? (system.matches ? 'light' : 'dark') : choice;
    const selector = document.querySelector('[aria-label="Giao diện ứng dụng"]');
    if (selector) selector.value = choice;
  }
  root.addEventListener('appearance-changed', apply);
  system.addEventListener('change', apply);
  const storage = event => { if (event.key === 'appTheme' || event.key === null) apply(); };
  window.addEventListener('storage', storage);
  window.addEventListener('unload', () => { root.removeEventListener('appearance-changed', apply); system.removeEventListener('change', apply); window.removeEventListener('storage', storage); });
  window.AppAppearance = { apply };
  apply();
})();
