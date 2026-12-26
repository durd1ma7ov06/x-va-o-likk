import { useEffect, useRef } from 'react';
import { inTelegram, tg } from './net.ts';
import { t } from './i18n.ts';

/** Telegram ichida yuqoridagi asl "Orqaga" tugmasi, brauzerda esa oddiy tugma. */
export function Back({ go }: { go: () => void }) {
  const f = useRef(go); f.current = go;
  const native = inTelegram('6.1');
  useEffect(() => {
    if (!native) return;
    const on = () => f.current();
    tg.BackButton.onClick(on); tg.BackButton.show();
    return () => { tg.BackButton.offClick(on); tg.BackButton.hide(); };
  }, []);
  return native ? null : <button className="btn" onClick={go}>← {t('back')}</button>;
}
