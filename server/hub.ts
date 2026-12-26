// Modullar orasidagi bog'lovchi: server va bot o'z jo'natuvchilarini "wire" ga ulaydi, qolganlar "hub" orqali yuboradi.
// Tranzaksiya ichida yuborilgan xabar faqat u saqlangandan keyin ketadi.
import { after, type User } from './db.ts';
import type { Lang } from './texts.ts';

export type Button = { label: string; path: string };
export type Art = 'home' | 'done' | 'closed' | 'winners';
export type Message = (lang: Lang) => { text: string; button?: Button; actions?: { label: string; data: string }[]; art?: Art };
export const wire = {
  emit: (_room: string, _event: string, _data: unknown) => {},
  notify: (_userId: number, _msg: Message) => {},
  notifyAdmins: (_text: string, _action?: { label: string; data: string }) => {},
  adminFile: (_name: string, _data: Buffer, _caption: string) => {},
  userFile: (_userId: number, _name: string, _data: Buffer) => {},
  registered: (_user: User) => {},
  disconnect: (_userId: number) => {},
  botUsername: '',
};
export const hub = {
  emit: (room: string, event: string, data: unknown) => after(() => wire.emit(room, event, data)),
  notify: (userId: number, msg: Message) => after(() => wire.notify(userId, msg)),
  notifyAdmins: (text: string, action?: { label: string; data: string }) => after(() => wire.notifyAdmins(text, action)),
  registered: (user: User) => after(() => wire.registered(user)),
  disconnect: (userId: number) => after(() => wire.disconnect(userId)),
};
/** Ilovadagi formani hozir to'ldirayotganlar: ular yuborgan raqamga bot chatda savol bilan javob bermaydi. */
const seen = new Map<number, number>();
export const webForm = {
  touch: (uid: number) => { seen.set(uid, Date.now()); if (seen.size > 5000) for (const [k, at] of seen) if (Date.now() - at > 120_000) seen.delete(k); },
  active: (uid: number) => Date.now() - (seen.get(uid) ?? 0) < 120_000,
};
