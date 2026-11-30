// Screenshots of the leaderboards and reactions for the Learn guide, with demo players and scores.
//
//   SHOTS_DATABASE_URL=postgres://user:pass@localhost:5432/llx_shots  node tools/learn-shots/leaderboards.js
//
// Needs an EMPTY throwaway database (it fills it with demo players, scores and reactions); it refuses one that
// already has players. It starts its own copy of the game on port 3200 against that database.
// Uses the common-words list from tools/demo-video (run npm install there once).
const { chromium } = require("playwright");
const path = require("path"), { spawn } = require("child_process");
const { Client } = require("pg");
const W = require("../demo-video/node_modules/wordlist-english");
const M = require("../../modes.js"), WF = require("../../wordfinder.js");
const DB = process.env.SHOTS_DATABASE_URL, PORT = 3200, U = "http://localhost:" + PORT, OUT = path.join(__dirname, "../../learn/img");
if (!DB) { console.log("Set SHOTS_DATABASE_URL to an empty throwaway database."); process.exit(1); }

global.window = global; require("../../words.js"); const DICT = new Set(global.LLX_WORDS.split("|"));
const BLOCK = require("../../wordfinder-blocklist.js").en.map((w) => w.toLowerCase());
const COMMON = [...W["english/10"], ...W["english/20"]].filter((x) => /^[a-z]{3,7}$/.test(x) && DICT.has(x) && !BLOCK.some((b) => x.includes(b)));
let seed = 99; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pts = (w) => M.pointsFor("classic", w.length);
// a round's words adding up to exactly `target` points
function round(target) {
  const out = []; let left = target;
  while (left > 0) {
    const pool = left < 3 ? ["at", "in", "on", "to", "go", "we", "up", "so"] : COMMON;      // 2-letter words (1 point) for the last point or two
    const fits = pool.filter((w) => pts(w) <= left && pts(w) >= Math.min(left, left < 3 ? 1 : 3) && !out.includes(w));
    const w = fits[Math.floor(rnd() * fits.length)]; out.push(w); left -= pts(w);
  }
  return out;
}

(async () => {
  const db = new Client({ connectionString: DB }); await db.connect();
  const server = spawn(process.execPath, [path.join(__dirname, "../../dev-server.js")], { env: { ...process.env, PORT: String(PORT), DATABASE_URL: DB, RESEND_API_KEY: "" }, stdio: "ignore" });
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(U + "/api/leaderboard"); break; } catch (e) { await new Promise((ok) => setTimeout(ok, 200)); } }
    if ((await db.query("select count(*)::int n from players")).rows[0].n) throw new Error("This database already has players. Use an empty one.");
    const b = await chromium.launch();
    const ctx = async () => { const c = await b.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
      await c.addInitScript(() => localStorage.setItem("letterlinx.v1", JSON.stringify({ tourSeen: true, variant: "daily", audio: false, theme: "light" }))); return c; };
    const signUp = async (c, screenName) => { const p = await c.newPage(); await p.goto(U + "/");
      await p.evaluate(async (n) => fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "register", email: n.toLowerCase() + "@demo.test", screenName: n, password: "demo-password-1" }) }), screenName); return p; };
    const me = await ctx(), friend = await ctx();
    const mp = await signUp(me, "WordNerd"), fp = await signUp(friend, "SpellCaster");

    // demo players and their scores: today's and yesterday's Linx Daily, this month's Brain Booster, WordFinder
    const names = ["QuickFox", "LetterLover", "PuzzlePro", "VowelPlay", "TileTamer", "BookishBea", "AlphaAce", "ZestyZed"];
    for (const n of names) await db.query("insert into players (first_name, email, screen_name, password_hash, email_verified) values ($1, $2, $1, 'x', true)", [n, n.toLowerCase() + "@demo.test"]);
    const id = async (n) => (await db.query("select id from players where screen_name = $1", [n])).rows[0].id;
    const game = M.gameNumber(new Date()), ago = (h) => new Date(Date.now() - h * 3600e3);
    const play = async (n, score, g, when) => { const w = round(score); await db.query("insert into games (player_id, mode, score, words, game, played_at) values ($1, 'classic', $2, $3, $4, $5)",
      [await id(n), w.reduce((a, x) => a + pts(x), 0), JSON.stringify(w), g, when]); };
    const today = [["QuickFox", 118], ["PuzzlePro", 104], ["SpellCaster", 96], ["WordNerd", 88], ["LetterLover", 81], ["VowelPlay", 73], ["TileTamer", 65], ["BookishBea", 52], ["AlphaAce", 47]];
    for (const [k, [n, s]] of today.entries()) await play(n, s, game, ago(0.2 + k * 0.4));
    await play("WordNerd", 61, game, ago(5));
    for (const [n, s] of [["LetterLover", 121], ["QuickFox", 109], ["WordNerd", 97], ["PuzzlePro", 90], ["ZestyZed", 77]]) await play(n, s, game - 1, ago(30));
    for (const [n, s] of [["PuzzlePro", 125], ["WordNerd", 117], ["QuickFox", 112], ["SpellCaster", 103], ["TileTamer", 99], ["LetterLover", 92], ["ZestyZed", 86], ["AlphaAce", 78], ["VowelPlay", 70], ["BookishBea", 64]]) await play(n, s, null, ago(20));
    for (const [g, s] of [[game - 2, 84], [game - 3, 92], [game - 5, 76]]) await play("WordNerd", s, g, ago(24 * (game - g)));
    const day = WF.dayOf(WF.numberOf(new Date().toISOString().slice(0, 10))), yday = WF.dayOf(WF.numberOf(day) - 1);
    for (const d of [day, yday]) await fetch(U + "/api/wordfinder?lang=en&day=" + d);
    const wf = async (d, n, ms, hints) => { const pz = (await db.query("select id from wf_puzzles where lang = 'en' and day = $1", [d])).rows[0].id;
      await db.query(`insert into wf_plays (puzzle_id, lang, day, player_id, device, started_at, finished_at, base_ms, total_ms, hints, outcome)
        values ($1, 'en', $2, $3, 'demo', now() - interval '2 hours', now() - interval '2 hours' + make_interval(secs => $4::int / 1000.0), $4::int, $4::int + 30000 * $5::int, $6, 'solved')`,
        [pz, d, await id(n), ms, hints, JSON.stringify([...Array(hints).keys()])]); };
    for (const [n, ms, h] of [["BookishBea", 84000, 0], ["QuickFox", 97000, 0], ["WordNerd", 91000, 1], ["PuzzlePro", 128000, 1], ["VowelPlay", 151000, 2]]) await wf(day, n, ms, h);
    for (const [n, ms, h] of [["PuzzlePro", 72000, 0], ["BookishBea", 88000, 0], ["TileTamer", 103000, 0]]) await wf(yday, n, ms, h);

    const shot = async (p, name, clip) => { await p.screenshot({ path: path.join(OUT, name + ".jpg"), type: "jpeg", quality: 82, clip: clip || { x: 0, y: 0, width: 390, height: 760 } }); console.log("  " + name); };
    const tab = async (p, v) => { await p.click('nav button[data-go="leaderboard"]'); await p.click(`#lbTabs button[data-v="${v}"]`); await p.waitForTimeout(1500); };
    const at = (p, sel) => p.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "start" }), sel);

    // reactions sent to WordNerd by other players (SpellCaster's one is sent in the browser, below)
    const label = { v: "daily", mode: "classic", n: game, score: 88 };
    for (const [n, kind, h] of [["QuickFox", "fire", 0.5], ["PuzzlePro", "rematch", 1.5], ["LetterLover", "brainiac", 3]])
      await db.query("insert into reactions (from_id, to_id, kind, subject, label, created_at) values ($1, $2, $3, $4, $5, now() - ($6 || ' hours')::interval)",
        [await id(n), await id("WordNerd"), kind, "daily:classic:" + game, JSON.stringify(label), h]);

    // SpellCaster reacts to WordNerd's score on today's leaderboard
    await fp.reload(); await tab(fp, "daily");
    await fp.click('#players button.namebtn:text-is("WordNerd")'); await fp.waitForTimeout(500);
    await shot(fp, "react-picker");
    await fp.click('#reactGrid button:has-text("Great game!")'); await fp.waitForTimeout(400);
    await shot(fp, "react-sent");

    // WordNerd's view
    await mp.reload(); await mp.waitForTimeout(1200);
    await tab(mp, "daily"); await at(mp, "#lbTabs"); await shot(mp, "lb-daily");
    await at(mp, "#lbTodayBox"); await shot(mp, "lb-daily-more");
    await mp.click("#lbWins button"); await mp.waitForTimeout(500); await shot(mp, "lb-winner-words"); await mp.click("#modalClose");
    await tab(mp, "booster"); await at(mp, "#lbTabs"); await shot(mp, "lb-booster");
    await tab(mp, "wordfinder"); await at(mp, "#lbTabs"); await shot(mp, "lb-wordfinder");
    await mp.click('nav button[data-go="account"]'); await mp.waitForTimeout(800); await at(mp, "#reactBox"); await shot(mp, "react-list");
    await b.close();
  } finally { server.kill(); await db.end(); }
})().catch((e) => { console.error(e); process.exit(1); });
