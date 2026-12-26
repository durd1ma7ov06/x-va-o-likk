// Ro'yxatdan o'tish: bot va ilova bitta qoralama (users.draft) ustida ishlaydi, shuning uchun birida boshlab ikkinchisida tugatsa bo'ladi.
import { AppError, faculties, getUser, one, run, serial, tx, type User } from './db.ts';
import { config } from './config.ts';
import { hub } from './hub.ts';
import { validName } from './admin.ts';
import { regClosed } from './deadline.ts';
import { enroll } from './tournaments.ts';

export const FIELDS = ['name', 'faculty', 'direction', 'grp', 'course', 'phone'] as const;
export type Field = (typeof FIELDS)[number];
export type Draft = Partial<{ name: string; faculty: string; direction: string; grp: string; course: number; phone: string }>;

export const draftOf = (u: User) => JSON.parse(u.draft ?? '{}') as Draft;
export const directionsOf = (d: Draft) => faculties().find((f) => f.name === d.faculty)?.directions ?? [];
/** To'ldirilmagan birinchi savol; hammasi tayyor bo'lsa "confirm". */
export const nextStep = (d: Draft): Field | 'confirm' => FIELDS.find((f) => d[f] === undefined) ?? 'confirm';
/** Telegramdan kirganlar raqamni faqat "raqamni yuborish" tugmasi bilan beradi: birovning raqamini yozib bo'lmaydi. */
export const phoneByContact = (u: User) => !!u.tg_id && config.https;

/** Javoblarni tekshirib, qoralamaga yozadi. Xato bo'lsa bad_<maydon> va hech narsa saqlanmaydi. */
export const setFields = (uid: number, answers: Partial<Record<Field, unknown>>) => tx(async () => {
  if (regClosed()) throw new AppError('reg_closed');
  const d = draftOf((await one<User>('SELECT * FROM users WHERE id = ? FOR UPDATE', uid))!);
  for (const f of FIELDS) if (answers[f] !== undefined) apply(d, f, answers[f]);
  await run('UPDATE users SET draft = ?, step = ? WHERE id = ? AND registered_at IS NULL', JSON.stringify(d), nextStep(d), uid);
  return d;
});
export const setField = (uid: number, field: Field, raw: unknown) => setFields(uid, { [field]: raw ?? '' });
function apply(d: Draft, field: Field, raw: unknown) {
  const s = String(raw ?? '').trim().replace(/\s+/g, ' ');
  const bad = (): never => { throw new AppError(`bad_${field}`); };
  if (field === 'name') { if (!validName(s)) bad(); d.name = s; }
  else if (field === 'course') { if (!/^[1-6]$/.test(s)) bad(); d.course = Number(s); }
  else if (field === 'phone') { const n = s.replace(/\D/g, ''); if (n.length < 9 || n.length > 15) bad(); d.phone = '+' + n; }
  else {
    // Fakultet faqat ro'yxatdan. Yo'nalish ro'yxatda bo'lmasa ("Boshqa yo'nalish"), o'zi yozadi.
    const list = field === 'faculty' ? faculties().map((f) => f.name) : [];
    if (field === 'direction' && !directionsOf(d).includes(s) && !/\p{L}{3}/u.test(s)) bad();
    if (list.length ? !list.includes(s) : s.length < 2 || s.length > 80 || s.startsWith('/')) bad();
    d[field] = s;
    if (field === 'faculty' && d.direction && directionsOf(d).length && !directionsOf(d).includes(d.direction)) delete d.direction;
  }
}

/** Hamma javob to'liq bo'lsa ro'yxatga oladi va ochiq musobaqalarga yozadi. */
export const finish = (uid: number): Promise<User> => serial(() => tx(async () => {
  const u = (await getUser(uid))!;
  if (u.registered_at) return u;
  if (regClosed()) throw new AppError('reg_closed');
  const d = draftOf(u), miss = nextStep(d);
  if (miss !== 'confirm') throw new AppError(`bad_${miss}`);
  await run('UPDATE users SET name = ?, faculty = ?, direction = ?, grp = ?, course = ?, phone = ?, registered_at = ?, step = NULL, draft = NULL WHERE id = ?',
      d.name!, d.faculty!, d.direction!, d.grp!, d.course!, d.phone!, Date.now(), uid);
  await enroll(uid);
  const fresh = (await getUser(uid))!;
  hub.registered(fresh);
  return fresh;
}));
