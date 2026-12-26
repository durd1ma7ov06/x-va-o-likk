import { existsSync } from 'node:fs';
import { Bot, GrammyError, InlineKeyboard, InputFile, Keyboard, type Context } from 'grammy';
import { run as runBot, sequentialize } from '@grammyjs/runner';
import { AppError, faculties, getSetting, getUser, run, setSetting, upsertTg, userByTg, type User } from './db.ts';
import { config, isAdminId } from './config.ts';
import { issue } from './auth.ts';
import { webForm, wire, type Art, type Button, type Message } from './hub.ts';
import { LANGS, esc, fmtDate, roundName, tr, type Lang } from './texts.ts';
import { NO_LIMIT, addAll, cancelTournament, confirmPlay, createTournament, describe, getT, leaveTournament, listTournaments, openCheckin, reschedule, startTournament, tournamentView } from './tournaments.ts';
import { playerStats } from './app.ts';
import { closeAt, closeLabel, regClosed, setCloseAt } from './deadline.ts';
import { studentsXlsx } from './excel.ts';
import { answerQuestion, askQuestion, getQuestion, listQuestions } from './questions.ts';
import { firstName, leftText } from '../shared/left.ts';
import { broadcast, listUsers, setBlocked, stats } from './admin.ts';
import { FIELDS, directionsOf, finish, nextStep, setField, type Draft, type Field } from './registration.ts';

const LANG_NAMES: Record<Lang, string> = { uz: "🇺🇿 O'zbekcha", ru: '🇷🇺 Русский', en: '🇬🇧 English' };
const HTML = { parse_mode: 'HTML' as const, link_preview_options: { is_disabled: true } };
const setStep = (id: number, step: string | null, draft?: unknown) =>
  (draft === undefined ? run('UPDATE users SET step = ? WHERE id = ?', step, id)
    : run('UPDATE users SET step = ?, draft = ? WHERE id = ?', step, draft === null ? null : JSON.stringify(draft), id));
const draftOf = (u: User) => JSON.parse(u.draft ?? '{}') as Record<string, any>;
const clean = (s: string) => s.trim().replace(/\s+/g, ' ');

/** HTTPS bo'lsa Mini App tugmasi, lokalda esa bir martalik brauzer havolasi. */
async function appLink(u: User, b: Button, kb = new InlineKeyboard()): Promise<{ text: string; kb?: InlineKeyboard }> {
  if (config.https) return { text: '', kb: kb.row().webApp(b.label, config.publicUrl + b.path) };
  return { kb: kb.inline_keyboard.some((r) => r.length) ? kb : undefined, text: `\n\n${tr(u.lang).localLink}\n${config.publicUrl}${b.path}#login=${await issue('link', u.id, 3600_000)}` };
}

/** Username keyin boshqaga o'tib ketsa ham admin huquqi o'tmaydi: faqat birinchi yozgan raqam biriktiriladi. */
async function bindAdmin(u: User): Promise<boolean> {
  const name = u.username?.toLowerCase();
  if (!name || !u.tg_id || !config.adminNames.includes(name) || getSetting(`admin:${name}`)) return false;
  await setSetting(`admin:${name}`, String(u.tg_id));
  config.adminIds.push(u.tg_id);
  return true;
}

export async function startBot() {
  for (const n of config.adminNames) { const id = Number(getSetting(`admin:${n}`)); if (id && !config.adminIds.includes(id)) config.adminIds.push(id); }
  const bot = new Bot(config.botToken, { client: { apiRoot: config.botApi } });

  // Klaviaturadagi bo'sh qatorlarni olib tashlaydi.
  bot.api.config.use((prev, method, payload, signal) => {
    const k = (payload as any)?.reply_markup;
    for (const f of ['keyboard', 'inline_keyboard']) if (k?.[f]) k[f] = k[f].filter((r: unknown[]) => r.length);
    return prev(method, payload, signal);
  });

  // Telegram cheklovidan (soniyasiga ~30 xabar) oshmaslik uchun xabarlar navbat bilan ketadi.
  const outbox: (() => Promise<unknown>)[] = [];
  let pumping = false;
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  async function pump() {
    if (pumping) return;
    pumping = true;
    for (let job; (job = outbox.shift());) {
      for (let tries = 0; ; tries++) {
        try { await job(); break; } catch (e) {
          if (e instanceof GrammyError && e.error_code === 429) { await wait(((e.parameters.retry_after ?? 5) + 1) * 1000); continue; }
          // Internet uzilishi yoki Telegramdagi nosozlik: yana uch marta urinadi.
          if (!(e instanceof GrammyError && e.error_code < 500) && tries < 3) { await wait(1000 * 2 ** tries); continue; }
          if (!(e instanceof GrammyError && [400, 403].includes(e.error_code))) console.error('Xabar yuborilmadi:', (e as Error).message);
          break;
        }
      }
      await wait(36);
    }
    pumping = false;
  }
  // Rasm bir marta yuklanadi, keyin Telegramdagi nusxasi (file_id) ishlatiladi.
  const uploaded = new Map<Art, string>();
  async function sendCard(chat: number, art: Art | undefined, text: string, kb?: InlineKeyboard | Keyboard) {
    const path = `web/public/bot/${art}.jpg`;
    // Rasm ostidagi matn 1024 belgidan oshmasligi kerak.
    if (!art || text.length > 1000 || !existsSync(path)) return bot.api.sendMessage(chat, text, { ...HTML, reply_markup: kb });
    const m = await bot.api.sendPhoto(chat, uploaded.get(art) ?? new InputFile(path), { caption: text, parse_mode: 'HTML', reply_markup: kb });
    uploaded.set(art, m.photo.at(-1)!.file_id);
    return m;
  }
  const enqueue = (job: () => Promise<unknown>) => { outbox.push(job); void pump(); };
  const send = (chat: number, text: string, kb?: InlineKeyboard | Keyboard) => enqueue(() => bot.api.sendMessage(chat, text, { ...HTML, reply_markup: kb }));
  wire.notify = (uid: number, msg: Message) => enqueue(async () => {
    const u = await getUser(uid);
    if (!u?.tg_id || u.blocked) return;
    const m = msg((u.lang ?? 'uz') as Lang);
    const kb = m.actions && new InlineKeyboard();
    for (const a of m.actions ?? []) kb!.text(a.label, a.data);
    const l = m.button ? await appLink(u, m.button, kb) : { text: '', kb };
    await sendCard(u.tg_id, m.art, m.text + l.text, l.kb);
  });
  wire.adminFile = (name, data, caption) => { for (const id of config.adminIds) enqueue(() => bot.api.sendDocument(id, new InputFile(data, name), { caption, parse_mode: 'HTML' })); };
  wire.userFile = (uid, name, data) => enqueue(async () => { const u = await getUser(uid); if (u?.tg_id) await bot.api.sendDocument(u.tg_id, new InputFile(data, name)); });
  wire.notifyAdmins = (text, a) => { if (a || getSetting('notify_admins', '1') === '1') for (const id of config.adminIds) send(id, text, a && new InlineKeyboard().text(a.label, a.data)); };

  const mainMenu = (u: User) => {
    const t = tr(u.lang);
    const kb = new Keyboard().text(t.tours).row().text(t.play).text(t.profile).row().text(t.askUs).text(t.language).row();
    if (isAdminId(u.tg_id)) kb.text('🛠 Admin');
    return kb.resized().persistent();
  };
  const reply = (ctx: Context, text: string, kb?: any) => ctx.reply(text, { ...HTML, reply_markup: kb });
  const options = (items: string[], cols: number) => {
    const kb = new Keyboard();
    items.forEach((x, i) => { kb.text(x); if ((i + 1) % cols === 0) kb.row(); });
    return kb.resized().oneTime();
  };
  const HIDE = { remove_keyboard: true as const };

  // --- Ro'yxatdan o'tish: ism -> fakultet -> yo'nalish -> guruh -> kurs -> telefon -> tasdiq
  const COURSES = ['1', '2', '3', '4', '5', '6'];
  const contactKb = (u: User) => new Keyboard().requestContact(tr(u.lang).sharePhone).resized().oneTime();
  /** Fakultet va yo'nalish xabar ostidagi tugmalardan tanlanadi. */
  const pickKb = (u: User, f: 'faculty' | 'direction', d: Draft) => {
    const kb = new InlineKeyboard();
    (f === 'faculty' ? faculties().map((x) => x.name) : directionsOf(d)).forEach((x, i) => { kb.text(x, `pick:${f}:${i}`).row(); });
    return f === 'direction' ? kb.text(tr(u.lang).otherDir, 'pick:direction:other') : kb;
  };
  async function ask(ctx: Context, u: User, step: string): Promise<unknown> {
    const t = tr(u.lang), d = draftOf(u) as Draft;
    await setStep(u.id, step);
    if (step === 'name') return reply(ctx, t.askName, HIDE);
    if (step === 'faculty') return reply(ctx, t.askFaculty, faculties().length ? pickKb(u, 'faculty', d) : HIDE);
    if (step === 'direction') return reply(ctx, t.askDirection, directionsOf(d).length ? pickKb(u, 'direction', d) : HIDE);
    if (step === 'direction_other') return reply(ctx, t.askOther, HIDE);
    if (step === 'grp') return reply(ctx, t.askGroup, HIDE);
    if (step === 'course') return reply(ctx, t.askCourse, options(COURSES, 3));
    if (step === 'phone') return reply(ctx, t.askPhone, contactKb(u));
    await reply(ctx, card(u, d), HIDE);
    return reply(ctx, t.confirm, new InlineKeyboard().text(t.ok, 'reg:ok').text(t.redo, 'reg:redo'));
  }
  const card = (u: Pick<User, 'lang'>, d: Record<string, any>) => {
    const t = tr(u.lang);
    return [[t.fName, d.name], [t.fFaculty, d.faculty], [t.fDirection, d.direction], [t.fGroup, d.grp], [t.fCourse, d.course], [t.fPhone, d.phone]]
      .map(([k, v]) => `${k}: <b>${esc(v)}</b>`).join('\n');
  };
  async function registerStep(ctx: Context, u: User) {
    const t = tr(u.lang), c = ctx.message?.contact;
    // Faqat o'z raqami: birovning kontaktini yuborib bo'lmaydi.
    const own = c && c.user_id === ctx.from!.id;
    if (own && webForm.active(u.id)) return void (await setField(u.id, 'phone', c.phone_number));
    const other = u.step === 'direction_other', step = (u.step === 'ask' ? nextStep(draftOf(u)) : other ? 'direction' : u.step) as Field;
    if (!FIELDS.includes(step)) return ask(ctx, u, 'confirm');
    if (step === 'phone' && !own) return reply(ctx, t.badPhone, contactKb(u));
    if ((step === 'faculty' && faculties().length) || (step === 'direction' && !other && directionsOf(draftOf(u)).length)) return reply(ctx, t.useButtons, pickKb(u, step, draftOf(u) as Draft));
    try { await setField(u.id, step, own && step === 'phone' ? c.phone_number : ctx.message?.text); } catch (e) {
      if (!(e instanceof AppError)) throw e;
      if (step === 'course') return reply(ctx, t.useButtons, options(COURSES, 3));
      return reply(ctx, step === 'name' ? t.badName : t.badText);
    }
    const fresh = (await getUser(u.id))!;
    return ask(ctx, fresh, nextStep(draftOf(fresh)));
  }
  wire.registered = (u) => {
    wire.notifyAdmins(`🆕 Yangi talaba\n${card({ lang: 'uz' }, u)}`);
    if (u.tg_id) enqueue(() => sendCard(u.tg_id!, 'done', tr(u.lang).done, mainMenu(u)));
  };

  const langKb = () => { const k = new InlineKeyboard(); for (const l of LANGS) k.text(LANG_NAMES[l], `lang:${l}`).row(); return k; };
  const askLang = (ctx: Context) => reply(ctx, 'Tilni tanlang / Выберите язык / Choose a language', langKb());

  async function openApp(ctx: Context, u: User, path = '/', text?: string, label?: string) {
    const t = tr(u.lang), l = await appLink(u, { label: label ?? t.open, path });
    await reply(ctx, (text ?? t.openGame) + l.text, l.kb);
  }
  async function deepLink(ctx: Context, u: User, p: string) {
    if (p === 'savol') return startAsk(ctx, u);
    if (/^t_\d+$/.test(p)) return openApp(ctx, u, `/?tour=${p.slice(2)}`);
  }

  /** Ro'yxatdan o'tmaganlar uchun birinchi oyna: rasm, muddat va ikki yo'l. */
  async function welcome(ctx: Context, u: User) {
    const t = tr(u.lang), at = closeAt(), help = new InlineKeyboard().text(t.askUs, 'q:ask');
    if (regClosed()) return void (await sendCard(ctx.chat!.id, 'closed', t.closed(closeLabel()), help));
    const until = at ? `\n\n${t.until(closeLabel(), leftText(at - Date.now(), (u.lang ?? 'uz') as Lang))}` : '';
    const l = await appLink(u, { label: t.form, path: '/' });
    const kb = l.kb ?? new InlineKeyboard();
    kb.row().text(t.chatForm, 'reg:chat').row().text(t.askUs, 'q:ask');
    await sendCard(ctx.chat!.id, 'home', t.welcome + until + l.text, kb);
  }
  /** Musobaqalar holati va keyingi qadam tugmasi. */
  async function mine(ctx: Context, u: User) {
    const t = tr(u.lang), lang = (u.lang ?? 'uz') as Lang, kb = new InlineKeyboard();
    const l = (await listTournaments(u.id)).filter((x) => x.status === 'open' || x.status === 'running').sort((a, b) => Number(b.joined) - Number(a.joined)).slice(0, 5);
    if (!l.length) return openApp(ctx, u, '/', t.noTours);
    const body = l.map((x) => {
      const ask = x.status === 'open' && x.joined && !!x.checkin && !x.confirmed, left = x.starts_at - Date.now();
      if (ask) kb.text(l.length > 1 ? `${t.willPlay}: ${t[x.game]}` : t.willPlay, `cf:yes:${x.id}`).row();
      const st = x.status === 'running' ? t.stRunning : ask ? t.stConfirm : x.confirmed && x.published ? t.stSetka : x.confirmed ? t.stConfirmed : x.joined ? t.stIn : t.stOpen;
      return `<b>${esc(x.title)}</b>\n${describe(lang, x)}\n${fmtDate(x.starts_at)}${x.status === 'open' && left > 0 ? `, ${t.startsIn(leftText(left, lang))}` : ''}\n${t.people}: ${x.players}${x.max_players < NO_LIMIT ? ` / ${x.max_players}` : ''}\n${st}`;
    }).join('\n\n');
    const a = await appLink(u, { label: t.open, path: l.length === 1 ? `/?tour=${l[0].id}` : '/?tab=tours' }, kb);
    await reply(ctx, body + a.text, a.kb);
  }

  // --- Umumiy tekshiruv
  // Har xil odamlar bir vaqtda, bitta odamning xabarlari esa tartib bilan ishlanadi.
  bot.use(sequentialize((ctx) => String(ctx.from?.id ?? ctx.chat?.id ?? '')));
  bot.use(async (ctx, next) => {
    if (!ctx.from || ctx.chat?.type !== 'private') return;
    const u = await upsertTg(ctx.from.id, ctx.from.username ?? null);
    if (await bindAdmin(u)) await reply(ctx, '🛠 Siz adminsiz. Boshqarish uchun pastdagi "🛠 Admin" tugmasini yoki /admin ni bosing.', mainMenu(u));
    if (u.blocked && !isAdminId(u.tg_id)) return void (await reply(ctx, tr(u.lang).blocked));
    try { await next(); } catch (e) {
      if (!(e instanceof AppError)) throw e;
      await reply(ctx, `⚠️ ${ERR[e.code] ?? e.code}`);
    }
  });
  const me = async (ctx: Context) => (await userByTg(ctx.from!.id))!;

  bot.command('id', (ctx) => reply(ctx, `Telegram ID: <code>${ctx.from!.id}</code>`));
  bot.command('start', async (ctx) => {
    const u = await me(ctx), p = ctx.match.trim();
    if (u.registered_at) {
      if (u.step) await setStep(u.id, null, null);
      await sendCard(ctx.chat.id, 'home', tr(u.lang).hi(esc(firstName(u.name))), mainMenu(u));
      return void (p === 'savol' || /^t_/.test(p) ? await deepLink(ctx, u, p) : await mine(ctx, u));
    }
    if (p) await run('UPDATE users SET start_param = ? WHERE id = ?', p.slice(0, 64), u.id);
    if (!u.lang) return void (await askLang(ctx));
    // Chatda boshlagan bo'lsa, qolgan joyidan davom etadi.
    if (regClosed() || ![...FIELDS, 'direction_other', 'confirm'].includes(u.step ?? '')) return void (await welcome(ctx, u));
    await ask(ctx, u, u.step!);
  });
  bot.command('savol', async (ctx) => startAsk(ctx, await me(ctx)));
  bot.command('admin', (ctx) => (isAdminId(ctx.from!.id) ? adminHome(ctx) : undefined));

  bot.callbackQuery(/^lang:(uz|ru|en)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    await ctx.deleteMessage().catch(() => {});
    await run('UPDATE users SET lang = ? WHERE id = ?', ctx.match[1], (await me(ctx)).id);
    const u = await me(ctx), t = tr(u.lang);
    if (u.registered_at) return void (await reply(ctx, t.menu, mainMenu(u)));
    await welcome(ctx, u);
  });
  bot.callbackQuery('reg:chat', async (ctx) => {
    await ctx.answerCallbackQuery();
    const u = await me(ctx);
    if (u.registered_at) return void (await mine(ctx, u));
    if (regClosed()) return void (await welcome(ctx, u));
    await ask(ctx, u, nextStep(draftOf(u) as Draft));
  });
  bot.callbackQuery(/^pick:(faculty|direction):(\d+|other)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const u = await me(ctx), f = ctx.match[1] as 'faculty' | 'direction', t = tr(u.lang);
    if (u.registered_at) return;
    if (regClosed()) return void (await welcome(ctx, u));
    // Eski xabardagi tugma: javob allaqachon berilgan.
    if (u.step !== f && !(f === 'direction' && u.step === 'direction_other')) return;
    if (ctx.match[2] === 'other') return void (await ask(ctx, u, 'direction_other'));
    const v = (f === 'faculty' ? faculties().map((x) => x.name) : directionsOf(draftOf(u) as Draft))[Number(ctx.match[2])];
    if (!v) return void (await ask(ctx, u, f));
    await setField(u.id, f, v);
    await ctx.editMessageText(`${f === 'faculty' ? t.fFaculty : t.fDirection}: <b>${esc(v)}</b>`, HTML).catch(() => {});
    const fresh = await me(ctx);
    await ask(ctx, fresh, nextStep(draftOf(fresh)));
  });
  // Savol: ro'yxatdan o'tolmayotgan talaba ham yozishi mumkin.
  bot.callbackQuery('q:ask', async (ctx) => { await ctx.answerCallbackQuery(); return startAsk(ctx, await me(ctx)); });
  const startAsk = async (ctx: Context, u: User) => { await setStep(u.id, 'ask'); return void (await reply(ctx, tr(u.lang).askQuestion)); };
  bot.callbackQuery(/^cf:(yes|no):(\d+)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const u = await me(ctx), id = Number(ctx.match[2]), yes = ctx.match[1] === 'yes', t = tr(u.lang);
    if (!u.registered_at) return;
    const x = await getT(id);
    if (yes) await confirmPlay(id, u.id); else await leaveTournament(id, u.id);
    // Fikri o'zgarsa bosishi uchun ikkinchi tugma qoladi.
    await ctx.editMessageText(yes ? t.confirmed(esc(x.title), fmtDate(x.starts_at)) : t.declined(esc(x.title)), { ...HTML, reply_markup: new InlineKeyboard().text(yes ? t.wontPlay : t.willPlay, `cf:${yes ? 'no' : 'yes'}:${id}`) }).catch(() => {});
  });
  bot.callbackQuery(/^reg:(ok|redo)$/, async (ctx) => {
    await ctx.answerCallbackQuery();
    const u = await me(ctx);
    if (u.registered_at || u.step !== 'confirm') return;
    if (regClosed()) return void (await welcome(ctx, u));
    await ctx.editMessageReplyMarkup().catch(() => {});
    if (ctx.match[1] === 'redo') { await setStep(u.id, 'name', {}); return void (await ask(ctx, await me(ctx), 'name')); }
    const fresh = await finish(u.id);
    const deep = u.start_param;
    if (deep) await deepLink(ctx, fresh, deep); else await openApp(ctx, fresh);
  });

  // --- Admin bo'limi
  const adminOnly = bot.filter((ctx) => isAdminId(ctx.from?.id));
  const show = async (ctx: Context, text: string, kb: InlineKeyboard) => {
    if (!ctx.callbackQuery) return void (await reply(ctx, text, kb));
    await ctx.editMessageText(text, { ...HTML, reply_markup: kb }).catch((e) => {
      if (!(e instanceof GrammyError) || !e.description.includes('not modified')) throw e;
    });
  };
  const back = (kb = new InlineKeyboard(), to = 'a:home') => kb.row().text('⬅️ Orqaga', to);
  async function adminHome(ctx: Context) {
    const s = await stats(), at = closeAt(), on = getSetting('notify_admins', '1') === '1';
    await show(ctx, `<b>Admin bo'limi</b>\n\n${!at ? "Ro'yxat muddatsiz ochiq" : regClosed() ? `🔒 Ro'yxat yopilgan (${closeLabel()})` : `⏳ Ro'yxat ${closeLabel()} gacha, ${leftText(at - Date.now(), 'uz')} qoldi`}\n\nRo'yxatdan o'tgan: <b>${s.students}</b> (24 soatda +${s.today})\nTugatmagan: ${s.unfinished}\nHozir o'ynalayotgan: <b>${s.live}</b>\nJami o'yinlar: ${s.games}\nFaol musobaqalar: ${s.tournaments}`,
      new InlineKeyboard().text("👥 Kimlar o'tdi", 'a:users:0').text('🏆 Musobaqalar', 'a:tours').row()
        .text('⏳ Muddat', 'a:dl').text('📄 Excel', 'a:xls').row()
        .text(`✉️ Murojaatlar${s.questions ? ` (${s.questions})` : ''}`, 'a:qs').row()
        .text('➕ Musobaqa ochish', 'a:new').text('📣 Hammaga xabar', 'a:bc').row()
        .text(on ? '🔔 Xabarnoma: yoqilgan' : "🔕 Xabarnoma: o'chirilgan", 'a:notify').row().add(config.https ? InlineKeyboard.webApp('🖥 Admin panelni ochish', `${config.publicUrl}/admin`) : InlineKeyboard.text('🖥 Veb panelga kirish', 'a:web')));
  }
  bot.on('callback_query:data', async (ctx, next) => {
    if (ctx.callbackQuery.data.startsWith('a:') && !isAdminId(ctx.from.id)) return void (await ctx.answerCallbackQuery());
    if (ctx.callbackQuery.data.startsWith('a:')) await ctx.answerCallbackQuery().catch(() => {});
    await next();
  });
  adminOnly.callbackQuery('a:home', async (ctx) => { await setStep((await me(ctx)).id, null); return adminHome(ctx); });
  adminOnly.callbackQuery('a:notify', async (ctx) => { await setSetting('notify_admins', getSetting('notify_admins', '1') === '1' ? '0' : '1'); return adminHome(ctx); });
  adminOnly.callbackQuery('a:web', async (ctx) => {
    if (config.https) return void (await reply(ctx, 'Admin panel Telegram ichida ochiladi.', new InlineKeyboard().webApp('🖥 Admin panelni ochish', `${config.publicUrl}/admin`)));
    const url = `${config.publicUrl}/admin#login=${await issue('adminlink', null, 10 * 60_000)}`;
    await reply(ctx, `Havola 10 daqiqa va bir marta ishlaydi. Uni hech kimga yubormang.\n${url}`);
  });
  adminOnly.callbackQuery('a:xls', async (ctx) => { await ctx.replyWithDocument(new InputFile(await studentsXlsx(), 'talabalar.xlsx')); });
  // Ro'yxat muddati
  const deadlineCard = async (ctx: Context) => {
    const at = closeAt(), closed = regClosed(), kb = new InlineKeyboard();
    kb.text(closed ? "🔓 Yana 1 kun ochish" : "➕ 1 kun uzaytirish", 'a:dl:day').row();
    if (!closed) kb.text('🔒 Hozir yopish', 'a:dl:ask').row();
    if (at) kb.text('Muddatsiz qilish', 'a:dl:off').row();
    await setStep((await me(ctx)).id, 'adm:dl');
    await show(ctx, `<b>Ro'yxatdan o'tish muddati</b>\n${!at ? "Muddat qo'yilmagan." : `${closeLabel()}${closed ? ' (yopilgan)' : `, ${leftText(at - Date.now(), 'uz')} qoldi`}`}\n\nBoshqa vaqt kerak bo'lsa, sanani yozing. Masalan: <code>${fmtDate(closeAt() > Date.now() ? closeAt() - 60_000 : Date.now() + 86400_000)}</code>`, back(kb));
  };
  adminOnly.callbackQuery('a:dl', deadlineCard);
  adminOnly.callbackQuery('a:dl:ask', (ctx) => show(ctx, "Ro'yxat hozir yopilsinmi? Yangi talabalar o'ta olmaydi. Keyin qayta ochsa bo'ladi.", new InlineKeyboard().text('Ha, yopish', 'a:dl:now').text("Yo'q", 'a:dl')));
  adminOnly.callbackQuery(/^a:dl:(day|now|off)$/, async (ctx) => {
    await setCloseAt(ctx.match[1] === 'off' ? 0 : ctx.match[1] === 'now' ? Date.now() : Math.max(Date.now(), closeAt()) + 86400_000);
    return deadlineCard(ctx);
  });
  // Murojaatlar
  adminOnly.callbackQuery('a:qs', async (ctx) => {
    const l = await listQuestions(true, 10), kb = new InlineKeyboard();
    l.forEach((q, i) => { kb.text(`↩️ ${i + 1}`, `a:qr:${q.id}`); if (i % 5 === 4) kb.row(); });
    await show(ctx, l.length ? cut(`<b>Javob kutayotganlar</b>\n\n${l.map((q, i) => `${i + 1}. <b>${esc(q.name ?? "Ro'yxatdan o'tmagan")}</b>${q.grp ? `, ${esc(q.grp)}` : ''}\n${esc(q.text.length > 300 ? q.text.slice(0, 300) + '…' : q.text)}`).join('\n\n')}\n\nJavob berish uchun raqamni bosing.`) : 'Javobsiz murojaat yo\'q.', back(kb));
  });
  adminOnly.callbackQuery(/^a:qr:(\d+)$/, async (ctx) => {
    const q = await getQuestion(Number(ctx.match[1]));
    if (!q) return;
    await setStep((await me(ctx)).id, 'adm:ans', { q: q.id });
    await reply(ctx, `<b>${esc(q.name ?? "Ro'yxatdan o'tmagan")}</b>: ${esc(q.text)}\n${q.answer ? `\nAvvalgi javob: ${esc(q.answer)}\n` : ''}\nJavobingizni yozing.`, back(undefined, 'a:qs'));
  });
  const PAGE = 10;
  adminOnly.callbackQuery(/^a:users:(\d+)$/, async (ctx) => {
    const p = Number(ctx.match[1]), { total, rows } = await listUsers({ limit: PAGE, offset: p * PAGE });
    const kb = new InlineKeyboard();
    rows.forEach((u, i) => { kb.text(String(p * PAGE + i + 1), `a:user:${u.id}`); if (i % 5 === 4) kb.row(); });
    kb.row();
    if (p) kb.text('◀️', `a:users:${p - 1}`);
    if ((p + 1) * PAGE < total) kb.text('▶️', `a:users:${p + 1}`);
    await show(ctx, `<b>Ro'yxatdan o'tganlar: ${total}</b>\n\n` + (rows.map((u, i) =>
      `${p * PAGE + i + 1}. ${u.blocked ? '🚫 ' : ''}<b>${esc(u.name)}</b>\n${esc(u.faculty)}, ${u.course}-kurs, ${esc(u.grp)}`).join('\n') || "Hali hech kim yo'q.")
      + (total ? "\n\nTo'liq ma'lumot uchun raqamni bosing. Qidirish: ism yoki telefonni shunchaki yozing." : ''), back(kb));
  });
  async function userCard(ctx: Context, id: number) {
    const u = await getUser(id);
    if (!u) return;
    await show(ctx, `${card({ ...u, lang: 'uz' }, u)}\nTelegram: ${u.username ? '@' + esc(u.username) : u.tg_id ?? '—'}\nRo'yxatdan o'tgan: ${u.registered_at ? fmtDate(u.registered_at) : '—'}${u.blocked ? '\n🚫 Bloklangan' : ''}`,
      back(new InlineKeyboard().text(u.blocked ? '✅ Blokdan chiqarish' : '🚫 Bloklash', `a:block:${u.id}:${u.blocked ? 0 : 1}`), 'a:users:0'));
  }
  adminOnly.callbackQuery(/^a:user:(\d+)$/, (ctx) => userCard(ctx, Number(ctx.match[1])));
  adminOnly.callbackQuery(/^a:block:(\d+):([01])$/, async (ctx) => { await setBlocked(Number(ctx.match[1]), ctx.match[2] === '1'); return userCard(ctx, Number(ctx.match[1])); });

  const ST = { open: '🟢 Ochiq', running: "⚔️ O'ynalmoqda", finished: '🏁 Tugagan', cancelled: '❌ Bekor' };
  adminOnly.callbackQuery('a:tours', async (ctx) => {
    const kb = new InlineKeyboard();
    const l = (await listTournaments()).slice(0, 12);
    for (const t of l) kb.text(`${ST[t.status].split(' ')[0]} ${t.title} (${t.players})`, `a:t:${t.id}`).row();
    await show(ctx, l.length ? '<b>Musobaqalar</b>' : "Hali musobaqa yo'q.", back(kb.text('➕ Musobaqa ochish', 'a:new')));
  });
  async function tourCard(ctx: Context, id: number) {
    const t = await tournamentView(id), kb = new InlineKeyboard();
    kb.text(`👥 Ishtirokchilar`, `a:tp:${id}`).text('📋 Setka', `a:tb:${id}`).row();
    if (t.status === 'open') kb.text("➕ Hammani qo'shish", `a:q:all:${id}`).row().text("🙋 Tasdiq so'rash", `a:q:check:${id}`).text('▶️ Boshlash', `a:q:start:${id}`).row().text("🕒 Vaqtni o'zgartirish", `a:tm:${id}`).row();
    if (t.status === 'open' || t.status === 'running') kb.text('❌ Bekor qilish', `a:q:cancel:${id}`);
    await show(ctx, `<b>${esc(t.title)}</b>\n${describe('uz', t)}\n${ST[t.status]}\nBoshlanishi: ${fmtDate(t.starts_at)}\nIshtirokchilar: ${t.players.length}${t.max_players < NO_LIMIT ? ` / ${t.max_players}` : ''}${t.status === 'open' && t.checkin ? `\nTasdiqlagan: <b>${t.yes}</b>` : ''}${t.players.filter((p) => p.place).map((p) => `\n${['🥇', '🥈', '🥉'][p.place! - 1]} <b>${esc(p.name)}</b>`).join('')}`, back(kb, 'a:tours'));
  }
  adminOnly.callbackQuery(/^a:t:(\d+)$/, (ctx) => tourCard(ctx, Number(ctx.match[1])));
  const cut = (s: string) => (s.length < 3900 ? s : s.slice(0, s.lastIndexOf('\n', 3900)) + "\n…\nTo'liq ro'yxat veb panelda.");
  adminOnly.callbackQuery(/^a:tp:(\d+)$/, async (ctx) => {
    const t = await tournamentView(Number(ctx.match[1]));
    const ic = { winner: '🏆', in: t.status === 'open' ? '•' : '✅', out: '❌' } as Record<string, string>;
    await show(ctx, cut(`<b>${esc(t.title)}</b>\n${t.status === 'open' ? '' : "✅ davom etmoqda, ❌ chiqib ketgan\n"}\n` +
      (t.players.map((p) => `${p.place ? ['🥇', '🥈', '🥉'][p.place - 1] : t.status === 'open' && p.confirmed ? '✅' : ic[p.status]} ${esc(p.name)} (${esc(p.grp)})`).join('\n') || "Hali hech kim yozilmagan.")), back(undefined, `a:t:${t.id}`));
  });
  adminOnly.callbackQuery(/^a:tb:(\d+)$/, async (ctx) => {
    const t = await tournamentView(Number(ctx.match[1]), 0, true), draft = t.status === 'open';
    const total = Math.max(0, ...t.matches.map((m) => m.round));
    let s = `<b>${esc(t.title)}</b>\n${!draft ? '' : t.published ? '✅ Talabalarga ochilgan\n' : `🔒 Dastlabki setka: faqat adminlar ko'radi. Talabalarga ${fmtDate(t.opensAt)} da ochiladi.\n`}`;
    for (let r = total; r >= 1; r--) {
      const all_ = t.matches.filter((m) => m.round === r), ms = all_.filter((m) => !m.third);
      s += `\n<b>${roundName('uz', r, ms.length)}</b>\n` + all_.map((m) => {
        if (m.note === 'bye') return `🍀 <b>${esc(m.p1!.name)}</b> (${draft ? 'hozircha juftsiz' : "raqibsiz o'tdi"})`;
        const n = (p: typeof m.p1) => (p ? (m.winner === p.id ? `✅ <b>${esc(p.name)}</b>` : esc(p.name)) : '—');
        return `${m.third ? '🥉 3-o\'rin uchun: ' : ''}${n(m.p1)} – ${n(m.p2)}${m.status === 'live' ? " (o'ynalmoqda)" : m.note === 'noshow' ? ' (kelmagan)' : ''}`;
      }).join('\n') + '\n';
    }
    await show(ctx, total ? cut(s) : "Hali hech kim yozilmagan. Talabalar ro'yxatdan o'tgan sari setka shakllanadi.", back(new InlineKeyboard().text('🔄 Yangilash', `a:tb:${t.id}`), `a:t:${t.id}`));
  });
  const busyNote = (n: number) => (n ? `\n\n⚠️ ${n} kishi hozir boshqa musobaqada o'ynayapti. U tugaguncha kutgan yaxshi.` : '');
  adminOnly.callbackQuery(/^a:q:(start|cancel|all|check):(\d+)$/, async (ctx) => {
    const [, act, id] = ctx.match;
    const t = await getT(Number(id));
    if (act === 'start' && t.checkin) {
      const v = await tournamentView(t.id);
      return show(ctx, `<b>${esc(t.title)}</b> hozir boshlansinmi?\n\nIshtirokchilar: ${v.players.length}\nTasdiqlagan: <b>${v.yes}</b>${busyNote(v.busy)}`,
        back(new InlineKeyboard().text(`Tasdiqlaganlar bilan (${v.yes})`, `a:do:start:${id}`).row().text(`Hammasi bilan (${v.players.length})`, `a:do:every:${id}`), `a:t:${id}`));
    }
    const over = act === 'start' ? (await tournamentView(t.id)).busy : 0;
    await show(ctx, act === 'check' ? `<b>${esc(t.title)}</b>: hali tasdiqlamagan ishtirokchilarga "Qatnashasizmi?" degan xabar yuborilsinmi? Tasdiqlamaganlar qur'aga tushmaydi.` : act === 'start' ? `<b>${esc(t.title)}</b> hozir boshlansinmi? Shundan keyin yangi ishtirokchi qo'shilmaydi.${busyNote(over)}`
      : act === 'all' ? `Ro'yxatdan o'tgan barcha talabalar <b>${esc(t.title)}</b> ga qo'shilsinmi? Boshlanganda kelmaganlar yutqazgan hisoblanadi.` : `<b>${esc(t.title)}</b> bekor qilinsinmi? Buni qaytarib bo'lmaydi.`,
      new InlineKeyboard().text('Ha', `a:do:${act}:${id}`).text("Yo'q", `a:t:${id}`));
  });
  adminOnly.callbackQuery(/^a:do:(start|every|cancel|all|check):(\d+)$/, async (ctx) => {
    const id = Number(ctx.match[2]);
    if (ctx.match[1] === 'start' || ctx.match[1] === 'every') await startTournament(id, ctx.match[1] === 'every'); else if (ctx.match[1] === 'check') await openCheckin(id); else if (ctx.match[1] === 'all') await addAll(id); else await cancelTournament(id);
    await tourCard(ctx, id);
  });

  adminOnly.callbackQuery(/^a:tm:(\d+)$/, async (ctx) => {
    const t = await getT(Number(ctx.match[1]));
    await setStep((await me(ctx)).id, 'adm:time', { t: t.id });
    await show(ctx, `<b>${esc(t.title)}</b>\nHozirgi vaqti: ${fmtDate(t.starts_at)}\n\nYangi sana va vaqtni yozing (Toshkent). Ishtirokchilarga xabar boradi.\nMasalan: <code>${fmtDate(t.starts_at)}</code>`, back(undefined, `a:t:${t.id}`));
  });
  // Musobaqa yaratish
  adminOnly.callbackQuery('a:new', async (ctx) => { await setStep((await me(ctx)).id, 'adm:title', {}); return show(ctx, 'Musobaqa nomini yozing.', back()); });
  adminOnly.callbackQuery(/^a:nm:(\d+)$/, async (ctx) => {
    const u = await me(ctx); if (u.step !== 'adm:min') return;
    await setStep(u.id, 'adm:date', { ...draftOf(u), minutes: Number(ctx.match[1]) });
    await show(ctx, `Boshlanish sanasi va vaqtini yozing (Toshkent vaqti).\nMasalan: <code>${fmtDate(Date.now() + 86400_000)}</code>`, back());
  });
  adminOnly.callbackQuery(/^a:nx:(\d+)$/, async (ctx) => {
    const u = await me(ctx); if (u.step !== 'adm:max') return;
    const d = { ...draftOf(u), maxPlayers: Number(ctx.match[1]) } as any;
    await setStep(u.id, 'adm:ok', d);
    await show(ctx, `<b>${esc(d.title)}</b>\n${tr('uz').classic}, ${d.minutes} daqiqa\nBoshlanishi: ${fmtDate(d.startsAt)} ("Boshlash"ni o'zingiz bosasiz)\nIshtirokchilar: ${d.maxPlayers < NO_LIMIT ? `ko'pi bilan ${d.maxPlayers}` : 'cheklanmagan'}\n\nE'lon qilinsinmi? Barcha talabalarga xabar boradi.`,
      new InlineKeyboard().text("✅ E'lon qilish", 'a:nok').text('Bekor', 'a:home'));
  });
  adminOnly.callbackQuery('a:nok', async (ctx) => {
    const u = await me(ctx); if (u.step !== 'adm:ok') return;
    const d = draftOf(u) as any;
    await setStep(u.id, null, null);
    await tourCard(ctx, (await createTournament({ ...d, joinMinutes: 5 })).id);
  });
  adminOnly.callbackQuery('a:bc', async (ctx) => { await setStep((await me(ctx)).id, 'adm:bc', {}); return show(ctx, 'Barcha talabalarga yuboriladigan xabarni yozing.', back()); });
  adminOnly.callbackQuery('a:bcok', async (ctx) => {
    const u = await me(ctx); if (u.step !== 'adm:bcok') return;
    const text = draftOf(u).text;
    await setStep(u.id, null, null);
    await show(ctx, `📣 Xabar ${await broadcast(text)} kishiga yuborilmoqda.`, back());
  });
  /** "28.12.2026 23:59" (Toshkent) -> ms; noto'g'ri yoki o'tib ketgan bo'lsa null. */
  const parseDate = (text: string) => {
    const m = text.match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})\s+(\d{1,2}):(\d{2})$/);
    if (!m) return null;
    const at = Date.UTC(+m[3], +m[2] - 1, +m[1], +m[4] - 5, +m[5]);
    return at > Date.now() && fmtDate(at) === `${m[1].padStart(2, '0')}.${m[2].padStart(2, '0')}.${m[3]} ${m[4].padStart(2, '0')}:${m[5]}` ? at : null;
  };
  async function adminStep(ctx: Context, u: User) {
    const text = (ctx.message?.text ?? '').trim();
    if (u.step === 'adm:dl') {
      const at = parseDate(text);
      if (!at) return reply(ctx, `Sana noto'g'ri yoki o'tib ketgan. Masalan: <code>${fmtDate(Date.now() + 86400_000)}</code>`);
      await setCloseAt(at + 60_000);
      return deadlineCard(ctx);
    }
    if (u.step === 'adm:time') {
      const at = parseDate(text), id = draftOf(u).t;
      if (!at) return reply(ctx, `Sana noto'g'ri yoki o'tib ketgan. Masalan: <code>${fmtDate(Date.now() + 86400_000)}</code>`);
      await reschedule(id, at);
      await setStep(u.id, null, null);
      return tourCard(ctx, id);
    }
    if (u.step === 'adm:ans') {
      if (!text || text.length > 2000) return reply(ctx, 'Javobni matn qilib yozing (2000 belgigacha).');
      await answerQuestion(draftOf(u).q, text);
      await setStep(u.id, null, null);
      return reply(ctx, '✅ Javob yuborildi.', back(new InlineKeyboard().text('✉️ Murojaatlar', 'a:qs')));
    }
    if (u.step === 'adm:title') {
      if (text.length < 3 || text.length > 80) return reply(ctx, 'Nom 3 tadan 80 tagacha belgi bo\'lsin.');
      await setStep(u.id, 'adm:min', { title: text });
      const kb = new InlineKeyboard(); for (const m of [1, 3, 5, 10]) kb.text(`${m} daqiqa`, `a:nm:${m}`);
      return reply(ctx, "Har bir o'yinchiga necha daqiqa? 3×3 uchun 3 daqiqa yetarli.", back(kb));
    }
    if (u.step === 'adm:date') {
      const at = parseDate(text);
      if (!at) {
        return reply(ctx, `Sana noto'g'ri yoki o'tib ketgan. Masalan: <code>${fmtDate(Date.now() + 86400_000)}</code>`);
      }
      await setStep(u.id, 'adm:max', { ...draftOf(u), startsAt: at });
      const kb = new InlineKeyboard(); [8, 16, 32, 64, 128, 256].forEach((n, i) => { kb.text(String(n), `a:nx:${n}`); if (i === 2) kb.row(); });
      kb.row().text('Cheklanmagan (tavsiya)', `a:nx:${NO_LIMIT}`);
      return reply(ctx, "Ko'pi bilan necha kishi qatnashadi?", back(kb));
    }
    if (u.step === 'adm:bc') {
      if (!text || text.length > 3500) return reply(ctx, 'Matn yozing (3500 belgigacha).');
      await setStep(u.id, 'adm:bcok', { text: esc(text) });
      return reply(ctx, `${esc(text)}\n\n<b>Shu xabar ${(await stats()).students} talabaga yuborilsinmi?</b>`, new InlineKeyboard().text('✅ Yuborish', 'a:bcok').text('Bekor', 'a:home'));
    }
    return reply(ctx, 'Yuqoridagi tugmalardan birini tanlang.');
  }

  // --- Asosiy menyu
  const menuKey = (s: string) => {
    for (const l of LANGS) for (const k of ['play', 'tours', 'profile', 'language', 'askUs'] as const) if (tr(l)[k] === s) return k;
    return s === '🛠 Admin' ? 'admin' : null;
  };
  bot.on('message', async (ctx) => {
    const u = await me(ctx), t = tr(u.lang), text = ctx.message.text ?? '';
    const key = menuKey(text);
    if (key === 'admin' && isAdminId(u.tg_id)) { await setStep(u.id, u.registered_at ? null : u.step); return adminHome(ctx); }
    if (u.step?.startsWith('adm:') && isAdminId(u.tg_id) && !key) return void (await adminStep(ctx, u));
    if (u.step === 'ask' && !key && !text.startsWith('/')) {
      try { await askQuestion(u, text); } catch (e) {
        if (!(e instanceof AppError)) throw e;
        if (e.code === 'bad_question') return void (await reply(ctx, t.badQuestion));
        await setStep(u.id, null);
        return void (await reply(ctx, t.manyQuestions));
      }
      await setStep(u.id, null);
      await reply(ctx, t.questionSent);
      if (!u.registered_at && !regClosed()) await welcome(ctx, u);
      return;
    }
    if (key === 'askUs') return startAsk(ctx, u);
    if (!u.registered_at) {
      if (!u.lang) return void (await askLang(ctx));
      if (regClosed()) return void (await welcome(ctx, u));
      if (!u.step || u.step.startsWith('adm:')) return void (await ask(ctx, u, nextStep(draftOf(u) as Draft)));
      return void (await registerStep(ctx, u));
    }
    if (u.step) await setStep(u.id, null, null);
    if (key === 'play') return openApp(ctx, u);
    if (key === 'language') return void (await askLang(ctx));
    if (key === 'tours') return mine(ctx, u);
    if (key === 'profile') {
      const g = await playerStats(u.id);
      return void (await reply(ctx, `${card(u, u)}\n\n${t.games}: ${g.n}, ${t.wins}: ${g.w}`));
    }
    if (isAdminId(u.tg_id) && text.length > 1 && !text.startsWith('/')) {
      const f = await listUsers({ q: text, limit: 10 }), kb = new InlineKeyboard();
      for (const x of f.rows) kb.text(`${x.name} (${x.grp})`, `a:user:${x.id}`).row();
      if (f.total) return void (await reply(ctx, `Topildi: ${f.total}`, kb));
    }
    await reply(ctx, t.menu, mainMenu(u));
  });
  bot.catch((e) => console.error('Bot xatosi:', e.error));

  await bot.init();
  const hook = (await bot.api.getWebhookInfo()).url;
  if (hook && !config.takeOver) {
    throw new Error(`@${bot.botInfo.username} boshqa serverga ulangan (${new URL(hook).host}). Uni uzib shu dasturga o'tkazish uchun .env ga BOT_TAKE_OVER=1 yozing.`);
  }
  wire.botUsername = bot.botInfo.username ?? '';
  if (config.https) await bot.api.setChatMenuButton({ menu_button: { type: 'web_app', text: "O'yin", web_app: { url: config.publicUrl } } }).catch(() => {});
  await bot.api.setMyCommands([{ command: 'start', description: 'Menyu / Меню / Menu' }, { command: 'savol', description: 'Savol berish / Вопрос / Question' }, { command: 'id', description: 'Telegram ID' }]);
  if (hook) await bot.api.deleteWebhook();
  /** Bot profilidagi matn: muddat va musobaqa vaqtlari o'zgarsa, o'zi yangilanadi. */
  const syncBio = async () => {
    const open = (await listTournaments()).filter((x) => x.status === 'open').sort((a, b) => a.starts_at - b.starts_at).slice(0, 4), at = closeAt();
    for (const l of LANGS) {
      const t = tr(l), reg = !at ? '' : regClosed() ? t.bioClosed : `${t.bioUntil} ${closeLabel()} ${t.bioTill}`.trim();
      const lines = [reg, ...open.map((x) => `🏁 ${x.title}: ${fmtDate(x.starts_at)}`)].filter(Boolean).join('\n');
      const text = [t.bioHead, lines, t.bioEnd].filter(Boolean).join('\n\n').slice(0, 512), key = `bio:${l}`;
      if (getSetting(key) === text + t.bioShort) continue;
      // O'zbekcha matn tili boshqa hamma foydalanuvchiga ham ko'rinadi.
      const other = l === 'uz' ? undefined : { language_code: l } as const;
      await bot.api.setMyDescription(text, other);
      await bot.api.setMyShortDescription(t.bioShort.slice(0, 120), other);
      await setSetting(key, text + t.bioShort);
    }
  };
  const bio = () => void syncBio().catch((e) => console.error('Bio yangilanmadi:', e.message));
  bio();
  const bioTimer = setInterval(bio, 5 * 60_000);
  const runner = runBot(bot);
  return { info: bot.botInfo, stop: () => { clearInterval(bioTimer); return (runner.isRunning() ? runner.stop() : Promise.resolve()); } };
}
export const ERR: Record<string, string> = {
  tour_full: "Joy yetmaydi: ishtirokchilar chegarasi kichik.",
  few_players: 'Kamida 2 ishtirokchi kerak.', few_confirmed: "Hali 2 kishi ham tasdiqlamagan. Hammasi bilan boshlashingiz mumkin.", reg_closed: "Ro'yxat yopilgan.", tour_closed: "Bu musobaqada endi bu amalni bajarib bo'lmaydi.", bad_date: "Boshlanish vaqti o'tib ketgan.",
  not_found: 'Topilmadi.', bad_request: "Ma'lumot noto'g'ri.",
};
