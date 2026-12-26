/** Qolgan vaqt: "2 kun 4 soat", "3 soat 20 daqiqa", "12 daqiqa". */
const UNITS = { uz: [' kun', ' soat', ' daqiqa'], ru: [' дн.', ' ч', ' мин'], en: [' d', ' h', ' min'] } as const;
export function leftText(ms: number, lang: 'uz' | 'ru' | 'en'): string {
  const m = Math.max(1, Math.ceil(ms / 60_000)), [d, h, min] = UNITS[lang];
  const parts = m >= 1440 ? [[Math.floor(m / 1440), d], [Math.floor((m % 1440) / 60), h]] : [[Math.floor(m / 60), h], [m % 60, min]];
  return parts.filter(([n]) => n).map(([n, u]) => `${n}${u}`).join(' ');
}
/** Ism "Familiya Ism" tartibida saqlanadi: salomlashishda ismning o'zi ishlatiladi. */
export const firstName = (n: string | null | undefined) => { const p = (n ?? '').split(' '); return p[1] ?? p[0]; };
