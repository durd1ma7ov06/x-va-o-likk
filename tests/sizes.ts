// Har xil ishtirokchilar sonida musobaqani boshidan oxirigacha o'tkazadi.
import assert from 'node:assert/strict';
process.env.DATA_DIR = ':memory:'; process.env.DATABASE_URL = '';
const { run, all } = await import('../server/db.ts');
const G = await import('../server/games.ts');
const T = await import('../server/tournaments.ts');
export async function play(n: number) {
  await run('UPDATE users SET blocked = 1');
  await run("INSERT INTO users (name, registered_at, created_at) SELECT 'T ' || i, 1, 1 FROM generate_series(1, ?::int) i", n);
  const id = (await T.createTournament({ title: 'Sinov', minutes: 5, startsAt: Date.now() + 1e6, maxPlayers: T.NO_LIMIT, joinMinutes: 5 })).id;
  assert.equal((await T.tournamentView(id)).players.length, n); // hamma o'zi yozilgan
  await T.startTournament(id);
  let games = 0;
  for (let l: any[]; (l = await all("SELECT * FROM games WHERE status <> 'finished' ORDER BY id")).length;) for (const g of l) {
    await G.joinGame(g.id, g.white_id); await G.joinGame(g.id, g.black_id); await G.resign(g.id, g.black_id); games++;
  }
  const v = await T.tournamentView(id), rounds = Math.max(...v.matches.map((m) => m.round));
  assert.deepEqual([n, games, v.status, v.players.filter((p) => p.status === 'winner').length, rounds], [n, n - 1 + v.matches.filter((m) => m.third).length, 'finished', 1, Math.ceil(Math.log2(n))]);
  assert.deepEqual(v.players.filter((p) => p.place).map((p) => p.place), n > 2 ? [1, 2, 3] : [1, 2]);
  const byes = v.matches.filter((m) => m.note === 'bye');
  assert.equal(new Set(byes.map((m) => m.round)).size, byes.length, 'bosqichda bittadan ortiq raqibsiz');
  // Yangi odam bor ekan, ikkinchi marta raqibsiz o'tkazilmaydi.
  for (const b of byes) {
    const past = byes.filter((x) => x.round < b.round).map((x) => x.winner);
    const here = v.matches.filter((m) => m.round === b.round).flatMap((m) => [m.p1?.id, m.p2?.id]).filter((x) => x);
    if (here.some((u) => !past.includes(u!))) assert.ok(!past.includes(b.winner));
  }
}
