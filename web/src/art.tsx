// Botdagi rasmlar manbai. Saytga kirmaydi: `npm run art` shu sahifani suratga olib, web/public/bot ga yozadi.
import { createRoot } from 'react-dom/client';
import './base.css';
import './art.css';
import type { Color } from '../../shared/engine.ts';
import { Doodle } from './Hash.tsx';
import { Mark } from './Mark.tsx';

const M = ({ c, x, y, s, r = 0 }: { c: Color; x: number; y: number; s: number; r?: number }) => <Mark c={c} className="at" style={{ left: x, bottom: y, width: s, rotate: `${r}deg` }} />;
const Game = ({ x, y, s, r = 0, cells }: { x: number; y: number; s: number; r?: number; cells: string }) => <div className="at" style={{ left: x, bottom: y, width: s, rotate: `${r}deg` }}><Doodle cells={cells} /></div>;
/** Ko'k ruchka: uchi pastda chapda. */
const Pen = ({ x, y, h, r }: { x: number; y: number; h: number; r: number }) => (
  <svg className="at" style={{ left: x, bottom: y, height: h, rotate: `${r}deg`, transformOrigin: '50% 100%' }} viewBox="0 0 60 420" strokeLinejoin="round" stroke="#18224f" strokeWidth="5">
    <path d="M30 416l-9-34h18z" fill="#18224f" /><path d="M13 326h34l-9 58H22z" fill="#fff" /><path d="M10 96h40v232H10z" fill="#ffd92e" /><path d="M10 268h40v34H10z" fill="#fff" /><path d="M12 22c0-14 36-14 36 0v76H12z" fill="#2747d1" /><path d="M48 34h9v96" fill="none" strokeLinecap="round" />
  </svg>
);
const Lock = () => (
  <svg className="at" style={{ left: 470, bottom: 110, width: 340 }} viewBox="0 0 170 200" fill="none" stroke="#18224f" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round">
    <path d="M47 92C45 72 43 60 47 47C54 12 115 10 123 46C126 60 124 74 124 91" strokeWidth="13" /><path d="M20 92C62 88 108 94 151 90C154 122 150 156 153 188C110 192 62 186 18 190C21 156 16 124 20 92Z" fill="#ffd92e" />
    <path d="M85 120c14 0 18 18 7 25l5 22H74l5-22c-12-7-8-25 6-25z" fill="#18224f" strokeWidth="3" />
  </svg>
);
const Step = ({ x, w, h, n, c }: { x: number; w: number; h: number; n: number; c: string }) => <div className="at step" style={{ left: x, width: w, height: h, bottom: 60, background: c }}>{n}</div>;
const ART = {
  home: <><Game x={400} y={110} s={480} r={-2} cells="xo.oxo..x" /><M c="w" x={82} y={330} s={250} r={-8} /><M c="b" x={960} y={330} s={250} r={6} /><M c="b" x={150} y={76} s={130} r={-10} /><Pen x={985} y={60} h={420} r={38} /></>,
  done: <><Game x={120} y={110} s={480} r={-3} cells="oxxxooxxo" /><svg className="at" style={{ left: 700, bottom: 150, width: 440 }} viewBox="0 0 200 180" fill="none" stroke="#0f9a56" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round"><path d="M18 98C36 112 52 134 66 160C96 100 134 52 184 18" /></svg></>,
  closed: <><Lock /><M c="w" x={130} y={210} s={260} r={-8} /><M c="b" x={890} y={210} s={260} r={8} /></>,
  winners: <><Step x={250} w={250} h={150} n={2} c="#a9bdff" /><Step x={780} w={250} h={104} n={3} c="#ffb0cd" /><Step x={496} w={288} h={214} n={1} c="#ffd92e" /><M c="b" x={290} y={232} s={170} r={-6} /><M c="w" x={520} y={298} s={240} /><M c="b" x={835} y={186} s={140} r={8} /></>,
  avatar: <><div className="at sheet3" /><div className="at sheet2" /><div className="at sheet1"></div><M c="w" x={408} y={330} s={262} r={-6} /><M c="b" x={618} y={136} s={248} r={4} /></>,
};
const k = new URLSearchParams(location.search).get('k') as keyof typeof ART;
createRoot(document.getElementById('root')!).render(<div className={`page art-${k}`}>{ART[k]}</div>);
