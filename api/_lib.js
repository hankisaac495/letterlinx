// Shared helpers for the LetterLinx API: database, schema, passwords, sessions.
const { Pool } = require("pg");
const crypto = require("crypto");
const { modes, pointsFor, gameNumberUTC, daily } = require("../modes.js");

const URL_ = process.env.DATABASE_URL || process.env.POSTGRES_URL;
const COOKIE = "llx_session";
const SESSION_DAYS = 60;

const SCHEMA = `
create table if not exists players (
  id uuid primary key default gen_random_uuid(),
  first_name text not null default '',
  last_name text not null default '',
  email text not null,
  screen_name text not null,
  password_hash text not null,
  created_at timestamptz not null default now()
);
create unique index if not exists players_email_key on players (lower(email));
create unique index if not exists players_screen_name_key on players (lower(screen_name));
create table if not exists sessions (
  token_hash text primary key,
  player_id uuid not null references players (id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists games (
  id bigserial primary key,
  player_id uuid not null references players (id) on delete cascade,
  mode text not null default 'classic',
  score integer not null,
  words jsonb not null,
  played_at timestamptz not null default now(),
  unique (player_id, played_at)
);
create index if not exists games_mode_score_idx on games (mode, score desc);
create index if not exists games_player_idx on games (player_id, mode, score desc);
alter table games add column if not exists game integer;
alter table players add column if not exists email_opt_in boolean not null default false;
alter table players add column if not exists opt_in_at timestamptz;
alter table players add column if not exists lang text not null default 'en';
alter table players add column if not exists unsub_token text;
update players set unsub_token = replace(gen_random_uuid()::text, '-', '') where unsub_token is null;
create table if not exists weekly_sent (
  player_id uuid not null references players (id) on delete cascade,
  week text not null,
  sent_at timestamptz not null default now(),
  primary key (player_id, week)
);
create index if not exists games_daily_idx on games (mode, game, score desc);
alter table players add column if not exists email_verified boolean not null default false;
create table if not exists email_codes (
  player_id uuid not null references players (id) on delete cascade,
  purpose text not null,              -- 'verify' or 'reset'
  code_hash text not null,
  attempts integer not null default 0,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  primary key (player_id, purpose)
);
-- Linx WordFinder: one puzzle per language per day once approved; puzzles with no day wait in the backup pool
create table if not exists wf_puzzles (
  id bigserial primary key,
  lang text not null,
  day date,
  topic text not null,
  difficulty text not null default 'medium',
  words jsonb not null,               -- [{ word, hint, display, key }]
  grid jsonb not null,                -- the board's letters, row by row
  paths jsonb not null,               -- one tile path per word, as placed by the generator
  seed text not null,
  status text not null default 'draft', -- draft, approved, backup or rejected
  source text not null default 'manual',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index if not exists wf_puzzles_live_key on wf_puzzles (lang, day) where status = 'approved';
alter table wf_puzzles add column if not exists notes jsonb;  -- problems found when Claude wrote it: { errors, warnings }
-- the daily recap page shown once the day is over everywhere (api/_recap.js): { intro, notes: [6], approved, approvedAt, hidden }
alter table wf_puzzles add column if not exists recap jsonb;
create unique index if not exists wf_puzzles_draft_key on wf_puzzles (lang, day) where status = 'draft';
create index if not exists wf_puzzles_backup_idx on wf_puzzles (lang, created_at) where status = 'backup';
-- one ranked attempt per account (or per device for guests) per language per day; times come from the database clock
create table if not exists wf_plays (
  id bigserial primary key,
  puzzle_id bigint not null references wf_puzzles (id) on delete cascade,
  lang text not null,
  day date not null,
  player_id uuid references players (id) on delete cascade,
  device text not null,               -- hash of a random cookie, never anything personal
  nickname text,                      -- guests only
  started_at timestamptz not null default now(),
  found jsonb not null default '[]',  -- [{ i, path, ms }]
  hints jsonb not null default '[]',  -- word indexes whose hint was shown
  finished_at timestamptz,
  base_ms integer,
  total_ms integer,
  flagged boolean not null default false  -- solved faster than a person could; kept off the leaderboard
);
alter table wf_plays add column if not exists flagged boolean not null default false;
-- Brain Booster monthly prize: the prize shown for each month (title and image), and winner review
create table if not exists prizes (
  month text primary key,             -- YYYY-MM (US Eastern)
  title text not null default '',
  image text,                         -- a small image as a data: URL, uploaded in the admin dashboard
  updated_at timestamptz not null default now()
);
create table if not exists prize_results (
  month text not null,
  mode text not null,                 -- classic (English) or es (Spanish): each language has its own winner
  player_id uuid not null references players (id) on delete cascade,
  status text not null,               -- winner (locked in once the month ends), notified (winner email sent), claimed, or disqualified
  updated_at timestamptz not null default now(),
  primary key (month, mode, player_id)
);
alter table prize_results add column if not exists game_id bigint;       -- the winning round
alter table prize_results add column if not exists address text;         -- the winner's mailing address, deleted two months after the prize month
create unique index if not exists prize_results_one_winner on prize_results (month, mode) where status <> 'disqualified';
-- preset reactions between registered players: one per sender, receiver and score; deleted after 48 hours
alter table players add column if not exists reactions_on boolean not null default true;
-- optional US mailing address: only needed to receive a Brain Booster prize
alter table players add column if not exists address jsonb;
create table if not exists reactions (
  id bigserial primary key,
  from_id uuid not null references players (id) on delete cascade,
  to_id uuid not null references players (id) on delete cascade,
  kind text not null,                 -- one of the preset reactions
  subject text not null,              -- the score it's about, e.g. daily:classic:109, booster:classic:120, wf:en:2026-11-24
  label jsonb not null,               -- what the receiver sees about that score: game, number, score or time
  created_at timestamptz not null default now(),
  seen_at timestamptz,
  unique (from_id, to_id, subject)
);
create index if not exists reactions_to_idx on reactions (to_id, created_at desc);
create index if not exists reactions_from_idx on reactions (from_id, created_at);
alter table reactions add column if not exists removed_at timestamptz;   -- removed by the receiver: hidden, and blocks a repeat until deleted
create index if not exists reactions_created_idx on reactions (created_at);
-- how many of each reaction a player received per day (no senders), for the weekly email and the admin count
create table if not exists reaction_counts (
  player_id uuid not null references players (id) on delete cascade,
  day date not null,
  kind text not null,
  n integer not null default 0,
  primary key (player_id, day, kind)
);
create table if not exists reaction_mutes (
  player_id uuid not null references players (id) on delete cascade,
  muted_id uuid not null references players (id) on delete cascade,
  primary key (player_id, muted_id)
);
-- embedded games on other websites (embed.js): daily counts per publisher site, partner ID, game and language
create table if not exists embed_stats (
  day date not null,
  partner text not null default '',
  host text not null,
  game text not null,
  lang text not null,
  views integer not null default 0,
  opens integer not null default 0,
  starts integer not null default 0,
  finishes integer not null default 0,
  primary key (day, partner, host, game, lang)
);
-- publishers: accounts that may embed the games on their website (the Publishers page, /embed/). partner_id tags their plays.
alter table players add column if not exists publisher boolean not null default false;
alter table players add column if not exists publisher_site text;
alter table players add column if not exists partner_id text;
create unique index if not exists players_partner_key on players (partner_id) where partner_id is not null;
alter table wf_plays add column if not exists outcome text;            -- null while playing; solved, surrender or timeout once over
alter table wf_plays add column if not exists last_hint_at timestamptz;
update wf_plays set outcome = 'solved' where finished_at is not null and outcome is null;
create unique index if not exists wf_plays_player_key on wf_plays (lang, day, player_id) where player_id is not null;
create unique index if not exists wf_plays_guest_key on wf_plays (lang, day, device) where player_id is null;
create index if not exists wf_plays_device_idx on wf_plays (device, lang, day);
create index if not exists wf_plays_rank_idx on wf_plays (lang, day, total_ms) where finished_at is not null;
`;

let pool = null, ready = null;
function db() {
  if (!URL_) return null;
  if (!pool) pool = new Pool({ connectionString: URL_, max: 3 });
  return pool;
}
function schema() {
  if (!ready) ready = db().query(SCHEMA).catch((e) => { ready = null; throw e; });
  return ready;
}

// Wraps a handler: 503 when no database is configured, tables created on first use.
const route = (fn) => async (req, res) => {
  res.setHeader("cache-control", "no-store");
  const p = db();
  if (!p) return res.status(503).json({ error: "not_configured" });
  try { await schema(); await fn(req, res, p); }
  catch (e) { console.error(e); if (!res.headersSent) res.status(500).json({ error: "server_error" }); }
};

const body = (req) => {
  if (req.body && typeof req.body === "object") return req.body;
  try { return JSON.parse(req.body || "{}") || {}; } catch (e) { return {}; }
};
const sha = (s) => crypto.createHash("sha256").update(String(s)).digest("hex");

/* passwords: scrypt with a per-player salt, stored as "salt:hash" */
const scrypt = (pw, salt) => new Promise((ok, no) => crypto.scrypt(String(pw), salt, 64, (e, k) => (e ? no(e) : ok(k))));
async function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  return salt.toString("hex") + ":" + (await scrypt(pw, salt)).toString("hex");
}
async function checkPassword(pw, stored) {
  const [salt, hash] = String(stored).split(":");
  if (!salt || !hash) return false;
  const a = await scrypt(pw, Buffer.from(salt, "hex")), b = Buffer.from(hash, "hex");
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

/* sessions: random token in an httpOnly cookie, only its hash is stored */
function setCookie(res, value, maxAge) {
  res.setHeader("set-cookie", `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`);
}
function token(req) {
  if (req.cookies && req.cookies[COOKIE]) return req.cookies[COOKIE];
  const m = /(?:^|;\s*)llx_session=([^;]+)/.exec(req.headers.cookie || "");
  return m ? m[1] : null;
}
async function startSession(res, p, playerId) {
  const t = crypto.randomBytes(32).toString("hex");
  await p.query("delete from sessions where expires_at < now()");
  await p.query(`insert into sessions (token_hash, player_id, expires_at) values ($1, $2, now() + interval '${SESSION_DAYS} days')`, [sha(t), playerId]);
  setCookie(res, t, SESSION_DAYS * 86400);
}
async function endSession(req, res, p) {
  const t = token(req);
  if (t) await p.query("delete from sessions where token_hash = $1", [sha(t)]);
  setCookie(res, "", 0);
}
async function currentPlayer(req, p) {
  const t = token(req);
  if (!t) return null;
  const r = await p.query(
    "select pl.* from sessions s join players pl on pl.id = s.player_id where s.token_hash = $1 and s.expires_at > now()", [sha(t)]);
  return r.rows[0] || null;
}

/* email: 6-digit codes sent through Resend. Without RESEND_API_KEY, verification is switched off. */
const MAIL_ON = !!process.env.RESEND_API_KEY;
const MAIL_FROM = process.env.EMAIL_FROM || "LetterLinx <no-reply@letterlinx.com>";
const MAIL_URL = process.env.RESEND_API_URL || "https://api.resend.com/emails";
const CODE_MINUTES = 15, CODE_TRIES = 5;

async function sendMail(to, subject, text, extra) {
  try {
    const r = await fetch(MAIL_URL, {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify({ from: MAIL_FROM, to: [to], subject, text, ...(extra || {}) }),
    });
    if (!r.ok) console.error("mail failed", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error("mail failed", e.message); return false; }
}

// Up to 100 emails in one request to the email service's batch endpoint.
async function sendBatch(list) {
  try {
    const r = await fetch(MAIL_URL.replace(/\/emails$/, "/emails/batch"), {
      method: "POST",
      headers: { Authorization: "Bearer " + process.env.RESEND_API_KEY, "content-type": "application/json" },
      body: JSON.stringify(list.map((m) => ({ from: MAIL_FROM, to: [m.to], subject: m.subject, text: m.text, html: m.html, headers: m.headers }))),
    });
    if (!r.ok) console.error("batch mail failed", r.status, (await r.text()).slice(0, 300));
    return r.ok;
  } catch (e) { console.error("batch mail failed", e.message); return false; }
}

// Tells the team inbox that someone registered. Never blocks or fails the sign-up.
const NOTIFY_TO = process.env.SIGNUP_NOTIFY_EMAIL || "info@letterlinx.com";
async function notifySignup(player, lang) {
  if (!MAIL_ON || !NOTIFY_TO) return false;
  const name = [player.first_name, player.last_name].filter(Boolean).join(" ") || "(not given)";
  return sendMail(NOTIFY_TO, `New LetterLinx sign-up: ${player.screen_name}`,
    `A new player registered on LetterLinx.\n\nScreen name: ${player.screen_name}\nName: ${name}\nEmail: ${player.email}\nLanguage: ${lang === "es" ? "Spanish" : "English"}\nTime: ${new Date().toUTCString()}\n\nTheir email address is not confirmed yet; they appear on the leaderboard once they enter their code.\n`);
}

// Creates and emails a code. Returns "sent", "too_soon" (one was sent under a minute ago) or "failed".
async function sendCode(p, player, purpose, lang) {
  if (!MAIL_ON) return "failed";
  const recent = await p.query(
    "select 1 from email_codes where player_id = $1 and purpose = $2 and created_at > now() - interval '60 seconds'", [player.id, purpose]);
  if (recent.rows.length) return "too_soon";
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await p.query(
    `insert into email_codes (player_id, purpose, code_hash, expires_at) values ($1, $2, $3, now() + interval '${CODE_MINUTES} minutes')
     on conflict (player_id, purpose) do update set code_hash = excluded.code_hash, attempts = 0, created_at = now(), expires_at = excluded.expires_at`,
    [player.id, purpose, sha(player.id + ":" + code)]);
  const name = player.first_name || player.screen_name;
  const mail = lang === "es"
    ? { subject: `${code} es tu código de Letra Linx`,
        text: `Hola ${name}:\n\nTu código para ${purpose === "reset" ? "restablecer tu contraseña de Letra Linx" : "confirmar tu correo en Letra Linx"} es:\n\n${code}\n\nVence en ${CODE_MINUTES} minutos. Si no lo solicitaste, puedes ignorar este correo.\n` }
    : { subject: `${code} is your LetterLinx code`,
        text: `Hi ${name},\n\nYour code to ${purpose === "reset" ? "reset your LetterLinx password" : "confirm your email for LetterLinx"} is:\n\n${code}\n\nIt expires in ${CODE_MINUTES} minutes. If you didn't ask for this, you can ignore this email.\n` };
  const ok = await sendMail(player.email, mail.subject, mail.text);
  if (!ok) await p.query("delete from email_codes where player_id = $1 and purpose = $2", [player.id, purpose]);
  return ok ? "sent" : "failed";
}

// True when the code matches; a code is used up on success and dies after CODE_TRIES wrong guesses.
async function useCode(p, playerId, purpose, code) {
  const r = await p.query(
    "update email_codes set attempts = attempts + 1 where player_id = $1 and purpose = $2 and expires_at > now() and attempts < $3 returning code_hash",
    [playerId, purpose, CODE_TRIES]);
  const row = r.rows[0];
  if (!row || row.code_hash !== sha(playerId + ":" + String(code || "").trim())) return false;
  await p.query("delete from email_codes where player_id = $1 and purpose = $2", [playerId, purpose]);
  return true;
}

/* admins: comma-separated emails in ADMIN_EMAILS. The address must be confirmed before the powers apply. */
const ADMINS = new Set((process.env.ADMIN_EMAILS || "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean));
const isAdminEmail = (email) => ADMINS.has(String(email || "").toLowerCase());
// why a signed-in player is not an admin, to make setup problems easy to spot
const adminProblem = (player) => !ADMINS.size ? "ADMIN_EMAILS is not set on this deployment"
  : !isAdminEmail(player.email) ? "this account's email is not in ADMIN_EMAILS"
  : "this account's email has not been confirmed with its 6-digit code";
const langOf = (x) => (x === "es" ? "es" : "en");
const isAdmin = (player) => !!player && isAdminEmail(player.email) && (player.email_verified || !MAIL_ON);

/* what the page gets about the signed-in player: profile + top 5 rounds per game version */
async function profile(p, player) {
  // the player's best round in each daily game, newest games first (30 per language)
  const r = await p.query(
    `select distinct on (mode, game) mode, game, score, words, played_at from games
      where player_id = $1 and game is not null order by mode, game desc, score desc, played_at asc`, [player.id]);
  const tops = {};
  for (const g of r.rows) {
    const list = tops[g.mode] = tops[g.mode] || [];
    if (list.length < 30) list.push({ game: g.game, score: g.score, words: g.words, at: new Date(g.played_at).getTime() });
  }
  // Brain Booster (random boards, no game number): the player's five best rounds per language
  const rb = await p.query(
    `select mode, score, words, played_at from (
       select *, row_number() over (partition by mode order by score desc, played_at desc) n from games where player_id = $1 and game is null
     ) g where n <= 5 order by mode, n`, [player.id]);
  const boost = {};
  for (const g of rb.rows) (boost[g.mode] = boost[g.mode] || []).push({ score: g.score, words: g.words, at: new Date(g.played_at).getTime() });
  return {
    boost,
    account: { first: player.first_name, last: player.last_name, email: player.email, screenName: player.screen_name,
      verified: player.email_verified || !MAIL_ON, admin: isAdmin(player), address: player.address || null, emailOptIn: !!player.email_opt_in, reactionsOn: player.reactions_on !== false,
      publisher: !!player.publisher, publisherSite: player.publisher_site || "", partnerId: player.partner_id || "" },
    tops,
  };
}

/* Publishers. The website is checked loosely (a domain, with or without https://); the partner ID tags the plays from
   their embeds and defaults to their screen name (letters, numbers, - and _). */
function readSite(v) {
  const s = clean(v, 200).replace(/\s+/g, "");
  if (!s) return { error: "bad_site" };
  const url = /^https?:\/\//i.test(s) ? s : "https://" + s;
  try { const u = new URL(url); if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return { error: "bad_site" }; return { site: u.href.replace(/\/$/, "") }; }
  catch (e) { return { error: "bad_site" }; }
}
const partnerSlug = (v) => String(v || "").toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
// turns publisher access on (with their website); a partner ID is given the first time, from the screen name
async function makePublisher(p, player, site) {
  let r = await p.query("update players set publisher = true, publisher_site = $2 where id = $1 returning *", [player.id, site]);
  if (r.rows[0].partner_id) return r.rows[0];
  const base = partnerSlug(player.screen_name) || "publisher";
  for (let n = 0; n < 50; n++) {
    try { r = await p.query("update players set partner_id = $2 where id = $1 returning *", [player.id, n ? base.slice(0, 36) + "-" + (n + 1) : base]); return r.rows[0]; }
    catch (e) { if (e.code !== "23505") throw e; }
  }
  return r.rows[0];
}

/* Save finished rounds. The score is recomputed here from the words, never taken from the browser. */
async function saveGames(p, playerId, list) {
  if (!Array.isArray(list)) return;
  for (const g of list.slice(0, 25)) {
    if (!g || !modes[g.mode] || !Array.isArray(g.words) || g.words.length > 300) continue;
    const min = modes[g.mode].minLength, max = modes[g.mode].cols * modes[g.mode].rows;
    const words = [...new Set(g.words.map((w) => String(w).toLowerCase()))];
    const abc = modes[g.mode].alphabet;
    if (!words.length || words.some((w) => w.length < min || w.length > max || [...w].some((ch) => !abc.includes(ch)))) continue;
    const score = words.reduce((s, w) => s + pointsFor(g.mode, w.length), 0);
    const now = Date.now(), at = Number(g.at) > 0 && Number(g.at) <= now + 60000 ? Number(g.at) : now;
    // the daily game number comes from the player's local date, so it may differ by one from the UTC date
    // and a Brain Booster round (random board) has none
    let game = null;
    if (g.game != null) {
      game = Number(g.game);
      if (!Number.isInteger(game) || game < daily.first || Math.abs(game - gameNumberUTC(at)) > 1) continue;
    }
    await p.query(
      "insert into games (player_id, mode, score, words, played_at, game) values ($1, $2, $3, $4, to_timestamp($5 / 1000.0), $6) on conflict do nothing",
      [playerId, g.mode, score, JSON.stringify(words), at, game]);
  }
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const clean = (s, n) => String(s == null ? "" : s).trim().slice(0, n);
// The optional US mailing address from a form: { street, line2, city, state, zip }. Returns { address } (null when every field
// is blank) or { error: "bad_address" } when it's only partly filled in or the state or ZIP code isn't valid.
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
function readAddress(a) {
  a = a && typeof a === "object" ? a : {};
  const x = { street: clean(a.street, 100), line2: clean(a.line2, 60), city: clean(a.city, 60), state: clean(a.state, 2).toUpperCase(), zip: clean(a.zip, 10) };
  if (!x.street && !x.line2 && !x.city && !a.zip) return { address: null };     // the state menu alone doesn't count
  if (!x.street || !x.city || !STATES.includes(x.state) || !/^\d{5}(-?\d{4})?$/.test(x.zip)) return { error: "bad_address" };
  return { address: x };
}
const addressText = (a) => a ? [a.street, a.line2, a.city + ", " + a.state + " " + a.zip].filter(Boolean).join("\n") : "";

module.exports = { db, schema, readSite, partnerSlug, makePublisher, route, body, sha, token, hashPassword, checkPassword, startSession, endSession, currentPlayer, profile, saveGames, EMAIL, clean, readAddress, addressText, STATES, modes, gameNumberUTC, MAIL_ON, sendMail, sendBatch, langOf, sendCode, useCode, notifySignup, isAdmin, isAdminEmail, adminProblem };
