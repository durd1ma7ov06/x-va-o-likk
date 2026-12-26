import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer } from 'node:http';
import { existsSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { Server } from 'socket.io';
import { AppError, all, faculties, getSetting, getUser, insert, one, run, setSetting, upsertTg, type User } from './db.ts';
import { checkAdmin, checkInitData, consume, issue, revoke, userOf, verify } from './auth.ts';
import { config, isAdminId } from './config.ts';
import { webForm, wire } from './hub.ts';
import { FIELDS, draftOf, finish, nextStep, phoneByContact, setFields, type Field } from './registration.ts';
import * as G from './games.ts';
import * as T from './tournaments.ts';
import * as A from './admin.ts';
import { answerQuestion, listQuestions } from './questions.ts';
import { closeAt, regClosed, setCloseAt } from './deadline.ts';
import { sheet, studentsXlsx } from './excel.ts';
import { esc, LANGS } from './texts.ts';

const DAY = 86400_000;
/** Musobaqada tugagan o'yinlar hisobi (mashqlar kirmaydi): jami, g'alaba, durang. */
export const playerStats = async (id: number) => (await one<{ n: number; w: number; d: number }>(`SELECT count(*) n, count(*) FILTER (WHERE winner = CASE WHEN white_id = ? THEN 'w' ELSE 'b' END) w, count(*) FILTER (WHERE winner IS NULL) d
  FROM games WHERE (white_id = ? OR black_id = ?) AND kind = 'tournament' AND status = 'finished' AND reason NOT IN ('aborted', 'admin') AND NOT (reason = 'noshow' AND winner IS NULL)`, id, id, id))!;
export function createApp() {
  const app = express();
  const http = createServer(app);
  const io = new Server(http, { serveClient: false, maxHttpBufferSize: 1e5 });
  if (config.https) app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use((_q, s, next) => { s.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' }); next(); });
  app.use(express.json({ limit: '50kb' }));

  wire.emit = (room, ev, data) => void io.to(room).emit(ev, data);
  wire.disconnect = (uid) => void io.in(`u:${uid}`).disconnectSockets(true);

  // --- Talaba API
  const meOf = (q: Request) => (q as any).me as User;
  const uidOf = (q: Request) => meOf(q).id;
  const profile = (u: User) => ({ id: u.id, name: u.name, lang: u.lang ?? 'uz', faculty: u.faculty, direction: u.direction, grp: u.grp, course: u.course, phone: u.phone, since: u.registered_at });
  app.post('/api/auth', async (q, s) => {
    const b = q.body ?? {};
    let id: number | null = null;
    if (typeof b.initData === 'string' && b.initData) {
      const tg = checkInitData(b.initData, config.botToken);
      if (!tg) throw new AppError('auth');
      id = (await upsertTg(tg.id, tg.username ?? null)).id;
    } else if (b.link) id = (await consume('link', b.link))?.userId ?? null;
    else if (b.dev && config.devLogin) id = await demoUser(String(b.dev));
    const u = id && await getUser(id);
    if (!u) throw new AppError('auth');
    if (u.blocked) throw new AppError('blocked');
    s.json({ token: await issue('user', u.id, 7 * DAY) });
  });
  app.get('/api/config', (_q, s) => void s.json({ bot: wire.botUsername, dev: config.devLogin, v: build() }));

  // Sayt yangilansa, ochiq turgan ilovalar buni bilib, o'zini qayta yuklaydi.
  const build = () => { try { return String(statSync('dist/index.html').mtimeMs); } catch { return ''; } };

  const api = express.Router();
  api.use(async (q, _s, next) => {
    const u = await userOf(q.get('authorization')?.replace(/^Bearer /, ''));
    if (!u) throw new AppError('auth');
    if (u.blocked) throw new AppError('blocked');
    (q as any).me = u;
    next();
  });
  // Ro'yxatdan o'tish formasi
  api.get('/reg', async (q, s) => {
    const u = meOf(q), d = draftOf(u);
    webForm.touch(u.id);
    s.json({ lang: u.lang, draft: d, next: nextStep(d), faculties: faculties(), contact: phoneByContact(u), done: !!u.registered_at, closeAt: closeAt(), closed: regClosed(), now: Date.now(),
      tours: (await T.listTournaments()).filter((t) => t.status === 'open').map((t) => ({ title: t.title, game: t.game, starts_at: t.starts_at })) });
  });
  api.post('/reg', async (q, s) => {
    const u = meOf(q), b = q.body ?? {};
    if (u.registered_at) throw new AppError('bad_request');
    webForm.touch(u.id);
    if (b.lang !== undefined) { if (!LANGS.includes(b.lang)) throw new AppError('bad_request'); await run('UPDATE users SET lang = ? WHERE id = ?', b.lang, u.id); }
    if (regClosed() && Object.keys(b).some((k) => k !== 'lang')) throw new AppError('reg_closed');
    if (b.phone !== undefined && phoneByContact(u)) throw new AppError('bad_phone');
    const answers: Partial<Record<Field, unknown>> = {};
    for (const f of FIELDS) if (b[f] !== undefined) answers[f] = b[f];
    if (Object.keys(answers).length) await setFields(u.id, answers);
    if (b.finish) await finish(u.id);
    s.json({});
  });
  api.use((q, _s, next) => { if (!meOf(q).registered_at) throw new AppError('not_registered'); next(); });
  api.get('/me', async (q, s) => {
    const id = uidOf(q);
    const st = await playerStats(id);
    s.json({ user: profile(meOf(q)), admin: isAdminId(meOf(q).tg_id), stats: st, active: G.activeGames(id), waiting: G.waiting(), online: new Set([...io.sockets.sockets.values()].map((x) => x.data.uid)).size });
  });
  api.post('/lang', async (q, s) => {
    if (!LANGS.includes(q.body?.lang)) throw new AppError('bad_request');
    await run('UPDATE users SET lang = ? WHERE id = ?', q.body.lang, uidOf(q));
    s.json({});
  });
  api.get('/history', async (q, s) => {
    const id = uidOf(q);
    s.json(await all(`SELECT g.id, g.game, g.kind, g.reason, g.ended_at at, o.name opponent,
      CASE WHEN g.winner IS NULL THEN 'd' WHEN (g.winner = 'w') = (g.white_id = ?) THEN 'w' ELSE 'l' END result
      FROM games g JOIN users o ON o.id = CASE WHEN g.white_id = ? THEN g.black_id ELSE g.white_id END
      WHERE (g.white_id = ? OR g.black_id = ?) AND g.status = 'finished' AND g.reason NOT IN ('aborted', 'admin') AND NOT (g.reason = 'noshow' AND g.winner IS NULL)
      ORDER BY g.id DESC LIMIT 30`, id, id, id, id));
  });
  api.get('/tournaments', async (q, s) => void s.json(await T.listTournaments(uidOf(q))));
  api.get('/tournaments/:id', async (q, s) => void s.json(await T.tournamentView(Number(q.params.id), uidOf(q))));
  api.post('/tournaments/:id/join', async (q, s) => { await T.joinTournament(Number(q.params.id), uidOf(q)); s.json({}); });
  api.post('/tournaments/:id/leave', async (q, s) => { await T.leaveTournament(Number(q.params.id), uidOf(q)); s.json({}); });

  api.post('/tournaments/:id/confirm', async (q, s) => { await T.confirmPlay(Number(q.params.id), uidOf(q)); s.json({}); });

  // --- Admin API
  const cookie = (q: Request) => /(?:^|;\s*)adm=([\w-]+)/.exec(q.headers.cookie ?? '')?.[1];
  const tokenOf = (q: Request) => q.get('authorization')?.replace(/^Bearer /, '') ?? cookie(q);
  const setCookie = (s: Response, v: string, age: number) =>
    void s.set('Set-Cookie', `adm=${v}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${config.https ? '; Secure' : ''}`);
  const fails = new Map<string, { n: number; at: number }>();
  const adm = express.Router();
  adm.post('/login', async (q, s) => {
    // Mini App: Telegram imzosi yetarli. Token sahifa xotirasida turadi, cookie kerak emas.
    if (typeof q.body?.initData === 'string') {
      const tg = checkInitData(q.body.initData, config.botToken);
      if (!tg || !isAdminId(tg.id)) throw new AppError('not_admin');
      return void s.json({ token: await issue('admin', (await upsertTg(tg.id, tg.username ?? null)).id, DAY) });
    }
    const ip = q.ip ?? '';
    const f = fails.get(ip);
    if (f && Date.now() - f.at > 15 * 60_000) fails.delete(ip);
    else if (f && f.n >= 8) throw new AppError('too_many');
    const ok = q.body?.link ? await consume('adminlink', q.body.link) : checkAdmin(q.body?.user, q.body?.password);
    if (!ok) { fails.set(ip, { n: (fails.get(ip)?.n ?? 0) + 1, at: Date.now() }); throw new AppError('bad_login'); }
    fails.delete(ip);
    setCookie(s, await issue('admin', null, DAY), DAY / 1000);
    s.json({});
  });
  adm.use(async (q, _s, next) => { const a = await verify('admin', tokenOf(q)); if (!a) throw new AppError('auth'); (q as any).adminUser = a.userId; next(); });
  adm.post('/logout', async (q, s) => { await revoke(tokenOf(q)!); setCookie(s, '', 0); s.json({}); });
  adm.get('/stats', async (_q, s) => void s.json({ ...await A.stats(), bot: wire.botUsername, closeAt: closeAt(), recent: (await A.listUsers({ limit: 8 })).rows, tours: (await T.listTournaments()).filter((t) => t.status === 'open' || t.status === 'running') }));
  const filt = (q: Request) => ({ q: String(q.query.q ?? ''), faculty: String(q.query.faculty ?? ''), course: Number(q.query.course) || 0 });
  adm.get('/users', async (q, s) => void s.json({ ...await A.listUsers({ ...filt(q), limit: 50, offset: Math.max(0, Number(q.query.page) || 0) * 50 }), faculties: (await all<{ faculty: string }>('SELECT DISTINCT faculty FROM users WHERE registered_at IS NOT NULL ORDER BY faculty')).map((x) => x.faculty) }));
  adm.put('/users/:id', async (q, s) => { await A.editUser(Number(q.params.id), q.body ?? {}); s.json({}); });
  adm.post('/users/:id/block', async (q, s) => { await A.setBlocked(Number(q.params.id), !!q.body?.blocked); s.json({}); });
  const file = (s: Response, name: string, data: Buffer) => void s.set({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Disposition': `attachment; filename="${name}.xlsx"` }).end(data);
  // Telegram ichida fayl yuklab bo'lmaydi: Excel adminning bot chatiga yuboriladi.
  const toChat = (q: Request, s: Response, name: string, data: Buffer) => {
    const to = (q as any).adminUser as number | null;
    if (!to || !wire.botUsername) throw new AppError('no_bot');
    wire.userFile(to, `${name}.xlsx`, data); s.json({});
  };
  adm.get('/users.xlsx', async (q, s) => file(s, 'talabalar', await studentsXlsx(filt(q))));
  adm.post('/users.xlsx', async (q, s) => toChat(q, s, 'talabalar', await studentsXlsx(filt(q))));
  adm.get('/tournaments', async (_q, s) => void s.json(await T.listTournaments()));
  adm.post('/tournaments', async (q, s) => {
    const b = q.body ?? {};
    s.json({ id: (await T.createTournament({ title: b.title, minutes: Number(b.minutes), startsAt: Date.parse(`${b.starts}:00+05:00`), maxPlayers: b.maxPlayers ? Number(b.maxPlayers) : T.NO_LIMIT, joinMinutes: Number(b.joinMinutes), autoStart: b.autoStart === true }, b.announce !== false)).id });
  });
  adm.get('/tournaments/:id', async (q, s) => void s.json(await T.tournamentView(Number(q.params.id), 0, true)));
  adm.post('/tournaments/:id/start', async (q, s) => { await T.startTournament(Number(q.params.id), q.body?.everyone === true); s.json({}); });
  adm.post('/tournaments/:id/time', async (q, s) => { await T.reschedule(Number(q.params.id), Date.parse(`${q.body?.starts}:00+05:00`)); s.json({}); });
  adm.post('/tournaments/:id/checkin', async (q, s) => { s.json({ asked: await T.openCheckin(Number(q.params.id)) }); });
  adm.get('/questions', async (_q, s) => void s.json(await listQuestions()));
  adm.post('/questions/:id', async (q, s) => { await answerQuestion(Number(q.params.id), String(q.body?.text ?? '')); s.json({}); });
  adm.post('/tournaments/:id/all', async (q, s) => { s.json({ added: await T.addAll(Number(q.params.id)) }); });
  adm.post('/tournaments/:id/cancel', async (q, s) => { await T.cancelTournament(Number(q.params.id)); s.json({}); });
  adm.post('/tournaments/:id/remove', async (q, s) => { await T.leaveTournament(Number(q.params.id), Number(q.body?.user)); s.json({}); });
  const tourXlsx = async (q: Request) => {
    const t = await T.tournamentView(Number(q.params.id));
    const st: Record<string, string> = { winner: "G'olib", in: 'Davom etmoqda', out: 'Chiqqan' };
    return sheet([["O'rin", 'place', 8], ['Ism familiya', 'name', 30], ['Fakultet', 'faculty', 28], ['Guruh', 'grp', 12], ['Kurs', 'course', 8], ['Holat', 'st', 16], ['Chiqqan bosqich', 'out_round', 16]], t.players.map((p) => ({ ...p, st: p.out_round === 0 ? 'Tasdiqlamagan' : st[p.status] })));
  };
  adm.get('/tournaments/:id/export.xlsx', async (q, s) => file(s, `musobaqa-${Number(q.params.id)}`, await tourXlsx(q)));
  adm.post('/tournaments/:id/export.xlsx', async (q, s) => toChat(q, s, `musobaqa-${Number(q.params.id)}`, await tourXlsx(q)));
  adm.post('/matches/:id/winner', async (q, s) => { await T.adminSetWinner(Number(q.params.id), Number(q.body?.user)); s.json({}); });
  adm.get('/games', async (_q, s) => void s.json({
    live: G.liveList(),
    recent: await all(`SELECT g.id, g.game, g.kind, g.winner, g.reason, g.ended_at, w.name white, b.name black FROM games g JOIN users w ON w.id = g.white_id JOIN users b ON b.id = g.black_id WHERE g.status = 'finished' AND g.reason <> 'aborted' ORDER BY g.ended_at DESC LIMIT 40`),
  }));
  adm.post('/games/:id/stop', async (q, s) => { await G.adminStop(Number(q.params.id)); s.json({}); });
  adm.post('/broadcast', async (q, s) => {
    const t = String(q.body?.text ?? '').trim();
    if (!t || t.length > 3500) throw new AppError('bad_request');
    if (!wire.botUsername) throw new AppError('no_bot');
    s.json({ sent: await A.broadcast(esc(t)) });
  });
  adm.get('/settings', (_q, s) => void s.json({ faculties: getSetting('faculties'), notify: getSetting('notify_admins', '1') === '1', closeAt: closeAt() }));
  adm.put('/settings', async (q, s) => {
    // Kiritilgan daqiqaning oxirida yopiladi: 23:59 yozilsa, 00:00 da.
    if (q.body?.close !== undefined) {
      const at = q.body.close ? Date.parse(`${q.body.close}:00+05:00`) + 60_000 : 0;
      if (at !== Math.floor(closeAt() / 60_000) * 60_000) await setCloseAt(at);
    }
    await setSetting('faculties', String(q.body?.faculties ?? '').slice(0, 20000));
    await setSetting('notify_admins', q.body?.notify ? '1' : '0');
    s.json({});
  });
  app.use('/api/admin', adm);
  app.use('/api', api);
  app.use('/api', () => { throw new AppError('not_found'); });

  // --- Sahifalar
  const dist = resolve('dist');
  app.get('/admin', (_q, s) => s.sendFile(resolve(dist, 'admin.html')));
  app.use(express.static(dist, { setHeaders: (s, p) => void s.setHeader('Cache-Control', /[\\/]assets[\\/]/.test(p) ? 'public, max-age=31536000, immutable' : 'no-cache') }));
  if (!existsSync(dist)) app.get('/', (_q, s) => void s.send('Avval "npm run build" ni bajaring.'));

  app.use((e: any, _q: Request, s: Response, _n: NextFunction) => {
    if (e instanceof AppError) return void s.status(e.code === 'auth' || e.code === 'bad_login' ? 401 : e.code === 'not_found' ? 404 : 400).json({ error: e.code });
    if (e?.status && e.status < 500) return void s.status(e.status).json({ error: 'bad_request' });
    console.error(e);
    s.status(500).json({ error: 'server' });
  });

  // --- Jonli o'yin
  io.use((sock, next) => {
    userOf(sock.handshake.auth?.token).then((u) => {
      if (!u?.registered_at || u.blocked) return next(new Error('auth'));
      sock.data.uid = u.id;
      next();
    }, () => next(new Error('server')));
  });
  io.on('connection', (sock) => {
    const uid: number = sock.data.uid;
    void sock.join([`u:${uid}`, 'tours']);
    let budget = 30;
    const refill = setInterval(() => { budget = 30; }, 2000);
    const on = (ev: string, f: (d: any) => unknown) => sock.on(ev, async (d: any, ack: any) => {
      if (typeof ack !== 'function') return;
      try {
        if (--budget < 0) throw new AppError('too_many');
        ack({ ok: true, data: (await f(d ?? {})) ?? null });
      } catch (e) {
        if (!(e instanceof AppError)) console.error(e);
        ack({ ok: false, error: e instanceof AppError ? e.code : 'server' });
      }
    });
    on('queue:join', (d) => G.joinQueue(uid, d.game, d.minutes));
    on('queue:leave', () => G.leaveQueue(uid));
    on('game:join', (d) => { void sock.join(`g:${Number(d.id)}`); return G.joinGame(Number(d.id), uid); });
    on('game:leave', (d) => void sock.leave(`g:${Number(d.id)}`));
    on('game:move', (d) => G.playMove(Number(d.id), uid, String(d.move)));
    on('game:resign', (d) => G.resign(Number(d.id), uid));
    on('game:draw', (d) => {
      if (!['offer', 'accept', 'decline'].includes(d.action)) throw new AppError('bad_request');
      return G.draw(Number(d.id), uid, d.action);
    });
    sock.on('disconnect', () => {
      clearInterval(refill);
      if (!io.sockets.adapter.rooms.has(`u:${uid}`)) G.leaveQueue(uid);
    });
  });
  return { app, http, io };
}

/** Sinov rejimi uchun namunaviy talabalar. */
async function demoUser(key: string) {
  // "new": hali ro'yxatdan o'tmagan talaba, formani sinash uchun.
  if (key === 'new') return insert("INSERT INTO users (username, created_at) VALUES ('yangi', ?)", Date.now());
  const i = Number(key);
  if (!(i >= 1 && i <= 8)) throw new AppError('bad_request');
  const names = ['Karimov Aziz', 'Rahimova Dilnoza', 'Toshmatov Jasur', 'Yusupova Malika', 'Aliyev Bekzod', 'Saidova Nilufar', 'Qodirov Sardor', 'Umarova Zarina'];
  const tag = `demo${i}`;
  const f = await one<{ id: number }>('SELECT id FROM users WHERE tg_id IS NULL AND username = ?', tag);
  if (f) return f.id;
  return insert(`INSERT INTO users (username, lang, name, faculty, direction, grp, course, phone, registered_at, created_at) VALUES (?, 'uz', ?, ?, ?, ?, ?, ?, ?, ?)`,
    tag, names[i - 1], i % 2 ? 'Intellektual ilmlar va texnologiyalar' : 'Iqtisodiyot', i % 2 ? 'Dasturiy injiniring' : 'Buxgalteriya hisobi va audit', `21${i}-22`, (i % 4) + 1, `+99890000000${i}`, Date.now(), Date.now());
}
