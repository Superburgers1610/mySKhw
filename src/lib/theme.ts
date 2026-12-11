import { STORAGE_KEY } from './brand';
import {
  DEFAULT_DARK,
  DEFAULT_LIGHT,
  FROM_ACCENT,
  type DarkTheme,
  type LightTheme,
} from './themes';

export type ThemeSetting = 'light' | 'dark' | 'system';

/**
 * Sets data-theme (the mode), data-palette (that mode's theme) and data-density (compact) on <html>.
 * Returns a cleanup that stops following the OS theme.
 */
export function applyTheme(
  theme: ThemeSetting,
  light: LightTheme,
  dark: DarkTheme,
  compact = false,
): () => void {
  const root = document.documentElement;
  root.dataset.density = compact ? 'compact' : 'comfortable';
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const apply = () => {
    const mode = theme === 'system' ? (media.matches ? 'dark' : 'light') : theme;
    root.dataset.theme = mode;
    root.dataset.palette = mode === 'dark' ? dark : light;
  };
  apply();
  if (theme !== 'system') return () => {};
  media.addEventListener('change', apply);
  return () => media.removeEventListener('change', apply);
}

/**
 * Inline <head> script: applies the saved theme before first paint and marks a saved session
 * (`data-session="in"`, which hides signed-out screens). A saved session on /login is forwarded
 * before paint, to `?next=` if safe. Read-only: writes go through `persist`; OS-theme changes use `applyTheme`.
 */
export const themeBootstrapScript = `(function(){try{var p=JSON.parse(localStorage.getItem(${JSON.stringify(
  STORAGE_KEY,
)})||'{}').state||{};var s=p.settings||{};var t=s.theme||'system';var r=document.documentElement;var a=${JSON.stringify(FROM_ACCENT)}[s.accent]||[];var m=t==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):t;r.dataset.theme=m;r.dataset.palette=m==='dark'?s.darkTheme||a[1]||'${DEFAULT_DARK}':s.lightTheme||a[0]||'${DEFAULT_LIGHT}';r.dataset.density=s.compact?'compact':'comfortable';r.dataset.session=p.session&&p.session.userId?'in':'out';if(r.dataset.session==='in'&&location.pathname==='/login'){var n=new URLSearchParams(location.search).get('next')||'';var u=new URL(n[0]==='/'?n:'/dashboard',location.origin);location.replace(u.origin===location.origin?u.href:'/dashboard')}}catch(e){}})()`;
