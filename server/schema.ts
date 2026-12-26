import { FACULTIES } from './faculties.ts';
/** Baza tuzilishi. Yangi o'zgarish faqat oxiriga qo'shiladi, eskisi tahrirlanmaydi. Vaqtlar millisekundda. */
export const MIGRATIONS = [`
CREATE TABLE users (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tg_id BIGINT UNIQUE, username TEXT, lang TEXT CHECK (lang IN ('uz', 'ru', 'en')),
  name TEXT, faculty TEXT, direction TEXT, grp TEXT, course INTEGER CHECK (course BETWEEN 1 AND 6), phone TEXT,
  registered_at BIGINT, blocked INTEGER NOT NULL DEFAULT 0, step TEXT, draft TEXT, start_param TEXT, created_at BIGINT NOT NULL
);
CREATE INDEX users_registered ON users (registered_at DESC) WHERE registered_at IS NOT NULL;
CREATE TABLE tournaments (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  title TEXT NOT NULL, game TEXT NOT NULL CHECK (game IN ('classic')), minutes INTEGER NOT NULL,
  starts_at BIGINT NOT NULL, max_players INTEGER NOT NULL, join_minutes INTEGER NOT NULL DEFAULT 5,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'running', 'finished', 'cancelled')),
  winner_id INTEGER REFERENCES users, reminded INTEGER NOT NULL DEFAULT 0, auto_start INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL, ended_at BIGINT
);
CREATE TABLE participants (
  tournament_id INTEGER NOT NULL REFERENCES tournaments, user_id INTEGER NOT NULL REFERENCES users,
  joined_at BIGINT NOT NULL, status TEXT NOT NULL DEFAULT 'in' CHECK (status IN ('in', 'out', 'winner')),
  out_round INTEGER, place INTEGER CHECK (place BETWEEN 1 AND 3),
  PRIMARY KEY (tournament_id, user_id)
);
CREATE INDEX participants_user ON participants (user_id);
CREATE UNIQUE INDEX participants_place ON participants (tournament_id, place) WHERE place IS NOT NULL;
CREATE TABLE matches (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  tournament_id INTEGER NOT NULL REFERENCES tournaments, round INTEGER NOT NULL, slot INTEGER NOT NULL,
  p1 INTEGER REFERENCES users, p2 INTEGER REFERENCES users, winner_id INTEGER REFERENCES users,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'live', 'done')), note TEXT, third INTEGER NOT NULL DEFAULT 0,
  UNIQUE (tournament_id, round, slot), CHECK (p1 <> p2), CHECK (winner_id IS NULL OR winner_id = p1 OR winner_id = p2)
);
CREATE TABLE games (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  game TEXT NOT NULL CHECK (game IN ('classic')), kind TEXT NOT NULL CHECK (kind IN ('casual', 'friend', 'tournament')), minutes INTEGER NOT NULL,
  white_id INTEGER NOT NULL REFERENCES users, black_id INTEGER NOT NULL REFERENCES users,
  status TEXT NOT NULL CHECK (status IN ('waiting', 'active', 'finished')), moves TEXT NOT NULL DEFAULT '',
  white_ms INTEGER NOT NULL, black_ms INTEGER NOT NULL, winner TEXT CHECK (winner IN ('w', 'b')), reason TEXT,
  match_id INTEGER REFERENCES matches, armageddon INTEGER NOT NULL DEFAULT 0, created_at BIGINT NOT NULL, ended_at BIGINT,
  CHECK (white_id <> black_id)
);
CREATE INDEX games_white ON games (white_id, id DESC);
CREATE INDEX games_black ON games (black_id, id DESC);
CREATE INDEX games_match ON games (match_id) WHERE match_id IS NOT NULL;
CREATE INDEX games_ended ON games (ended_at DESC) WHERE status = 'finished';
-- Bitta juftlikda bir vaqtda faqat bitta o'yin bo'ladi.
CREATE UNIQUE INDEX games_open_match ON games (match_id) WHERE match_id IS NOT NULL AND status <> 'finished';
CREATE TABLE sessions (token TEXT PRIMARY KEY, kind TEXT NOT NULL, user_id INTEGER REFERENCES users, expires_at BIGINT NOT NULL);
CREATE INDEX sessions_user ON sessions (user_id);
CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`, `
-- Qatnashishni tasdiqlash: 0 so'ralmagan, 1 so'ralgan, 2 qayta eslatilgan.
ALTER TABLE tournaments ADD COLUMN checkin INTEGER NOT NULL DEFAULT 0;
ALTER TABLE participants ADD COLUMN confirmed INTEGER NOT NULL DEFAULT 0;
CREATE TABLE questions (
  id INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users,
  text TEXT NOT NULL, answer TEXT, created_at BIGINT NOT NULL, answered_at BIGINT
);
CREATE INDEX questions_open ON questions (user_id) WHERE answered_at IS NULL;
`, `
-- Fakultetlar tanlanadigan bo'ladi; admin o'zi kiritgan ro'yxat bo'lsa, tegilmaydi.
INSERT INTO settings VALUES ('faculties', '${FACULTIES.replace(/'/g, "''")}') ON CONFLICT (key) DO UPDATE SET value = excluded.value WHERE settings.value = '';
`, `
-- Dastlabki setka: slot = o'rin (0-1, 2-3 juft), told = e'lon qilingan raqib (0: raqibsiz), published = talabalarga ochilgan.
ALTER TABLE participants ADD COLUMN slot INTEGER, ADD COLUMN told INTEGER;
ALTER TABLE tournaments ADD COLUMN published INTEGER NOT NULL DEFAULT 0, ADD COLUMN checkin_at BIGINT;
UPDATE participants p SET slot = x.n FROM (SELECT tournament_id t, user_id u, row_number() OVER (PARTITION BY tournament_id ORDER BY random()) - 1 n
  FROM participants WHERE tournament_id IN (SELECT id FROM tournaments WHERE status = 'open')) x WHERE p.tournament_id = x.t AND p.user_id = x.u;
`];
