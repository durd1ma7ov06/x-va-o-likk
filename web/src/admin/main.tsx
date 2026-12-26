import { createRoot } from 'react-dom/client';
import '../base.css';
import './admin.css';
import { Admin } from './Admin.tsx';
const mq = matchMedia('(prefers-color-scheme: dark)');
const tg = (window as any).Telegram?.WebApp;
const theme = () => {
  const root = document.documentElement, v = (k: string) => getComputedStyle(root).getPropertyValue(k).trim();
  root.dataset.theme = (tg?.initData ? tg.colorScheme === 'dark' : mq.matches) ? 'dark' : 'light';
  if (tg?.initData && tg.isVersionAtLeast('6.9')) { tg.setHeaderColor('#1c2f9e'); tg.setBackgroundColor(v('--bg')); }
};
theme(); mq.addEventListener('change', theme); tg?.onEvent?.('themeChanged', theme);
if (tg?.initData) { tg.ready(); tg.expand(); try { tg.disableVerticalSwipes(); } catch { /* eski versiya */ } }
createRoot(document.getElementById('root')!).render(<Admin />);
