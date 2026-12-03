// Apariencia: automática (la del móvil), clara u oscura. Se guarda por dispositivo.
const KEY = 'piso-theme';
const BG = { light: '#f6f2e9', dark: '#14130f' };

export const getTheme = () => localStorage.getItem(KEY) ?? 'auto';

export function applyTheme(theme = getTheme()) {
  const root = document.documentElement;
  if (theme === 'auto') root.removeAttribute('data-theme');
  else root.setAttribute('data-theme', theme);
  const shown = theme === 'auto' ? (matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : theme;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BG[shown]);
}

export function setTheme(theme) {
  if (theme === 'auto') localStorage.removeItem(KEY);
  else localStorage.setItem(KEY, theme);
  applyTheme(theme);
}
