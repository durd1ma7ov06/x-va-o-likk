import type { ReactNode } from 'react';
import { Doodle } from './Hash.tsx';
import { Mark } from './Mark.tsx';

const TZ = 5 * 3600_000; // Toshkent
/** 1-dekabrdan 14-yanvargacha yangi yil tabrigi chiqadi. left: yangi yilgacha qolgan vaqt (ms), 0 = keldi. */
export function season(now = Date.now()): { on: boolean; left: number } {
  const d = new Date(now + TZ), m = d.getUTCMonth();
  if (m === 11) return { on: true, left: Date.UTC(d.getUTCFullYear() + 1, 0, 1) - TZ - now };
  return { on: m === 0 && d.getUTCDate() <= 14, left: 0 };
}
/** Sahifa boshi: daftar varag'ining tepasi, hoshiya chizig'i bilan. */
export const Sheet = ({ children, className = '' }: { children: ReactNode; className?: string }) => <header className={`sheet ${className}`}><div className="sheet-in">{children}</div></header>;
export const Hero = ({ title, greet }: { title: string; greet: string }) => (
  <Sheet className="hero"><div className="hero-t"><h1>{title}</h1>{season().on && <p className="greet">{greet}</p>}</div><Doodle /></Sheet>
);
/** Forma qadamlari: o'tilgan har bir katakka navbat bilan X va O qo'yiladi. */
export const Steps = ({ at, total }: { at: number; total: number }) => (
  <div className="steps" role="img" aria-label={`${at} / ${total}`}>{Array.from({ length: total }, (_, i) => <span key={i} className={i === at - 1 ? 'now' : ''}>{i < at && <Mark c={i % 2 ? 'b' : 'w'} />}</span>)}</div>
);
