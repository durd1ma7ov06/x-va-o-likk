import { createRoot } from 'react-dom/client';
import '../base.css';
import './app.css';
import { App } from './App.tsx';
import { inTelegram, tg } from './net.ts';
const mq = matchMedia('(prefers-color-scheme: dark)');
const theme = () => {
  const root = document.documentElement;
  root.dataset.theme = (tg?.initData ? tg.colorScheme === 'dark' : mq.matches) ? 'dark' : 'light';
  // Telegram oynasining tepasi va pasti ham daftar rangida bo'ladi.
  const v = (k: string) => getComputedStyle(root).getPropertyValue(k).trim();
  if (inTelegram('6.9')) tg.setHeaderColor(v('--bg'));
  if (inTelegram('6.1')) tg.setBackgroundColor(v('--bg'));
  if (inTelegram('7.10')) tg.setBottomBarColor(v('--card'));
};
theme(); mq.addEventListener('change', theme); tg?.onEvent?.('themeChanged', theme);
createRoot(document.getElementById('root')!).render(<App />);
