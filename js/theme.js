// Runs before the page is drawn. Not a module, so nothing is shown in the wrong colours first.
// Apply the saved theme before first paint so there is no flash of the wrong colours.
try {
  const s = (JSON.parse(localStorage.getItem('nexus:data')) || {}).settings || {};
  const dark = s.theme === 'light' ? false : s.theme === 'system' ? matchMedia('(prefers-color-scheme: dark)').matches : true;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.documentElement.dataset.accent = s.accent || 'violet';
} catch (e) { /* first visit */ }
