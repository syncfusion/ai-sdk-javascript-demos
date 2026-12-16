const KEY = 'sb-theme';
const query = window.matchMedia('(prefers-color-scheme: dark)');
const listeners = new Set();
let choice = (() => {
  try {
    const saved = localStorage.getItem(KEY);
    if (saved === 'light' || saved === 'dark' || saved === 'system') return saved;
  } catch {
    /* storage blocked: the default applies */
  }
  return 'system';
})();
export const themeChoice = () => choice;
export const resolvedTheme = () => (choice === 'system' ? (query.matches ? 'dark' : 'light') : choice);
function apply() {
  const dark = resolvedTheme() === 'dark';
  const root = document.documentElement;
  root.dataset.theme = dark ? 'dark' : 'light';
  root.classList.toggle('e-dark-mode', dark);
  listeners.forEach((l) => l());
}
export function setTheme(next) {
  choice = next;
  try {
    localStorage.setItem(KEY, next);
  } catch {
    /* storage blocked: applies for this visit only */
  }
  apply();
}
export const onThemeChange = (l) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
/** Call once at startup, before the first paint. System follows the operating system while it is chosen. */
export function initTheme() {
  apply();
  query.addEventListener('change', () => {
    if (choice === 'system') apply();
  });
}
