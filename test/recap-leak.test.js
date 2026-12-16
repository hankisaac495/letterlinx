// No-spoiler checks for the WordFinder recap archive: a puzzle's words must not reach anything public before its
// recap is released. Each later phase adds its outputs here (recap pages, archive index, sitemap, OG tags).  Run: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs"), path = require("path"), { execSync } = require("child_process");
const R = require("../api/_recap.js");
const W = require("../wordfinder.js");
const SAMPLES = require("../api/_wf_samples.js");

const ROOT = path.join(__dirname, "..");
// files the site serves to browsers: everything in Git except the server code, tests, tools and sources
const PUBLIC = execSync("git ls-files", { cwd: ROOT }).toString().split("\n")
  .filter((f) => f && !/^(api|test|tools|android|docs|content)\//.test(f) && !/^(dev-server|build-pages|build-learn)\.js$/.test(f) && /\.(js|html|json|xml|txt|css)$/.test(f));

test("the browser files carry no puzzle answers: no hint text and no word list from the server's puzzles", () => {
  assert.ok(PUBLIC.includes("index.html") && PUBLIC.includes("wordfinder.js"));
  const files = PUBLIC.map((f) => [f, fs.readFileSync(path.join(ROOT, f), "utf8")]);
  for (const s of SAMPLES) for (const lang of ["en", "es"]) {
    const words = s[lang].words;
    // the Learn guide quotes one sample hint as an example of a hint (samples never get a recap); nothing else may
    for (const w of words) for (const [f, text] of files) if (!f.startsWith("learn/"))
      assert.ok(!text.includes(w.hint), `${f} contains the hint for ${w.word} (${s.id}, ${lang})`);
    // all six answers of one puzzle together in a file would give it away
    for (const [f, text] of files) {
      const upper = text.toUpperCase();
      assert.ok(!words.every((w) => upper.includes('"' + w.word.toUpperCase() + '"')), `${f} lists the answers of ${s.id} (${lang})`);
    }
  }
});

test("the game API sends a day's words only to a player whose own game is over", () => {
  const F = require("../api/_wf.js");
  const puzzle = { words: F.storedWords([{ word: "ARGENTINA", hint: "h1" }, { word: "PERU", hint: "h2" }, { word: "GERMANY", hint: "h3" },
    { word: "FRANCE", hint: "h4" }, { word: "CHINA", hint: "h5" }, { word: "SPAIN", hint: "h6" }]) };
  const playing = { found: [{ i: 1, path: [0, 1, 2, 3], ms: 1000 }], hints: [2], finished_at: null, elapsed: 5000, since_hint: 20000 };
  const json = JSON.stringify(F.playView(playing, puzzle));
  for (const w of ["ARGENTINA", "GERMANY", "FRANCE", "CHINA", "SPAIN"]) assert.ok(!json.includes(w), w + " sent before it was found");
  assert.ok(json.includes("PERU"));                                        // found words are the player's own
  const done = JSON.stringify(F.playView({ ...playing, finished_at: new Date(), outcome: "solved" }, puzzle));
  assert.ok(done.includes("SPAIN"));
});

test("nothing unreleased, hidden, unapproved or sample passes the public gate, at any moment before release", () => {
  const base = { lang: "en", day: "2026-12-15", status: "approved", source: "ai", recap: { intro: "i", notes: ["1", "2", "3", "4", "5", "6"], approved: true } };
  const t0 = R.releaseAt("2026-12-15");
  for (let t = t0 - 3 * 86400000; t < t0; t += 17 * 60000) assert.equal(R.isPublic(base, t), false);
  assert.equal(R.isPublic(base, t0), true);
  assert.equal(R.isPublic({ ...base, recap: { ...base.recap, hidden: true } }, t0 + 86400000), false);
  assert.equal(R.isPublic({ ...base, recap: { ...base.recap, approved: false } }, t0 + 86400000), false);
  assert.equal(R.isPublic({ ...base, source: "sample" }, t0 + 86400000), false);
});

// ---- phase 3: the recap page and its 404 ----
const A = require("../api/_archive.js");
const P = require("../api/_recap_page.js");
const F = require("../api/_wf.js");
const WORDS = ["ZEBRAFISH", "QUOKKA", "AXOLOTL", "NARWHAL", "PANGOLIN", "OKAPI"];   // words found nowhere else in the site
function fakeRow(day, lang, recap) {
  const b = W.generateBoard(WORDS.map((w) => ({ word: w })), lang, "leak-" + day);
  return { id: 7, lang, day, dayk: day, topic: "Odd animals", difficulty: "medium", status: "approved", source: "ai",
    words: F.storedWords(WORDS.map((w, i) => ({ word: w, hint: "clue " + i }))), grid: b.grid, paths: b.paths,
    recap: recap === undefined ? { intro: "An intro.", notes: WORDS.map((w) => "A note."), approved: true } : recap };
}
// a pool that knows one day's row; the stats query gets a day with too few finishers
const pool = (row) => ({ query: async (sql, args) => /wf_plays/.test(sql) ? { rows: [{ players: 3, finishers: 2 }] }
  : { rows: row && args[0] === row.lang && args[1] === row.day ? [row] : [] } });
function fakeRes() {
  const r = { headers: {}, body: "" };
  r.status = (s) => { r.code = s; return r; };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.end = (b) => { r.body = b || ""; };
  return r;
}
async function get(row, slug, now, lang = "en") { const res = fakeRes(); await A.handle({ method: "GET" }, res, pool(row), { archive: slug, lang }, now); return res; }

test("a recap page is served only once released, and an unpublished one is the same 404 as a page that never existed", async () => {
  const day = "2026-12-15", t0 = R.releaseAt(day);
  const missing = await get(null, "nonsense", t0);
  assert.equal(missing.code, 404);
  const cases = [
    ["not released", fakeRow(day, "en"), t0 - 1],
    ["hidden", fakeRow(day, "en", { intro: "i", notes: WORDS, approved: true, hidden: true }), t0 + 86400000],
    ["not approved", fakeRow(day, "en", { intro: "i", notes: WORDS, approved: false }), t0 + 86400000],
    ["no notes", fakeRow(day, "en", null), t0 + 86400000],
    ["sample", { ...fakeRow(day, "en"), source: "sample" }, t0 + 86400000],
  ];
  for (const [why, row, now] of cases) {
    const res = await get(row, day, now);
    assert.equal(res.code, 404, why);
    assert.equal(res.body, missing.body, why + ": the 404 differs from a page that never existed");
    assert.equal(res.headers["cache-control"], missing.headers["cache-control"], why);
    for (const w of WORDS) assert.ok(!res.body.toUpperCase().includes(w), `${why}: ${w} in the 404`);
  }
  const live = await get(fakeRow(day, "en"), day, t0);
  assert.equal(live.code, 200);
  for (const w of WORDS) assert.ok(live.body.includes(w), w + " missing from the released page");
  assert.ok(!/How the day went/.test(live.body), "stats shown below 20 finishers");
  assert.ok(!/<script[^>]*\bsrc=/i.test(live.body), "the recap page loads no script file (no game bundle, no ads, no tags)");
});

test("the recap page never mixes languages and escapes what it prints", () => {
  const s = SAMPLES[0].es, b = W.generateBoard(s.words, "es", "leak-es");
  const html = P.recapPage({ lang: "es", day: "2026-12-15", number: 24, topic: "Países <b>", difficulty: "medium",
    words: s.words.map((w) => ({ display: w.display || w.word, hint: w.hint })), intro: "Intro & más", notes: s.words.map(() => "Nota"),
    grid: b.grid, paths: b.paths, stats: null, prev: null, next: null, otherLang: null });
  assert.ok(html.includes('lang="es"') && html.includes("Las seis palabras") && !html.includes("The six words"));
  assert.ok(html.includes("Países &lt;b&gt;") && html.includes("Intro &amp; más"));
  for (const w of s.words) assert.ok(html.includes(w.display || w.word));
});

// ---- phase 4: the archive index and month pages ----
// a pool holding `n` days of puzzles ending on `last`, the newest of them `unpublished` in various ways
function listPool(last, n, tweak = () => {}) {
  const rows = [];
  for (let k = 0; k < n; k++) {
    const day = W.dayOf(W.numberOf(last) - k);
    if (day < W.LAUNCH) break;
    const row = { id: k, lang: "en", status: "approved", source: "ai", topic: "Topic " + day, dayk: day,
      recap: { intro: "i", notes: ["1", "2", "3", "4", "5", "6"], approved: true } };
    tweak(row);
    rows.push(row);
  }
  return { query: async (sql, args) => /order by day desc/.test(sql) ? { rows: rows.filter((r) => r.lang === args[0] && r.dayk >= args[1] && r.dayk <= args[2]) } : { rows: [] } };
}
async function page(pool, slug, now, extra = {}) { const res = fakeRes(); await A.handle({ method: "GET" }, res, pool, { archive: slug, lang: "en", ...extra }, now); return res; }

test("the index lists only public recaps, never an unreleased, hidden, unapproved or sample day", async () => {
  const now = Date.parse("2026-12-16T13:00:00Z");                 // 12-15 released an hour ago, 12-16 still being played
  const pool = listPool("2026-12-17", 30, (r) => {
    if (r.dayk === "2026-12-14") r.recap.hidden = true;
    if (r.dayk === "2026-12-13") r.recap.approved = false;
    if (r.dayk === "2026-12-12") r.source = "sample";
    if (r.dayk === "2026-12-11") r.recap.notes[5] = "";
  });
  const res = await page(pool, "index", now);
  assert.equal(res.code, 200);
  for (const d of ["2026-12-17", "2026-12-16", "2026-12-14", "2026-12-13", "2026-12-12", "2026-12-11"]) assert.ok(!res.body.includes(d), d + " listed");
  for (const d of ["2026-12-15", "2026-12-10"]) assert.ok(res.body.includes(d), d + " missing");
  const month = await page(pool, "2026/12", now);
  assert.equal(month.code, 200);
  assert.ok(!month.body.includes("2026-12-16") && month.body.includes("2026-12-15"));
  assert.ok(!/<script[^>]*\bsrc=/i.test(res.body + month.body));
});

test("the index pages through every recap, newest first, and months link to their neighbours", async () => {
  const now = Date.parse("2027-03-10T13:00:00Z"), latest = "2027-03-09";
  const pool = listPool(latest, 1000);
  const total = W.numberOf(latest);                                 // every day since launch
  const pages = Math.ceil(total / 60);
  let seen = [];
  for (let n = 1; n <= pages; n++) {
    const res = await page(pool, "index", now, n > 1 ? { page: String(n) } : {});
    assert.equal(res.code, 200, "page " + n);
    seen = seen.concat([...res.body.matchAll(/<time datetime="([\d-]+)"/g)].map((m) => m[1]));
    if (n < pages) assert.ok(res.body.includes(`?page=${n + 1}" rel="next"`));
    if (n > 1) assert.ok(res.body.includes('rel="prev"'));
  }
  assert.equal(seen.length, total);
  assert.deepEqual(seen, [...seen].sort().reverse());
  assert.equal(seen[0], latest);
  assert.equal(seen[seen.length - 1], W.LAUNCH);
  assert.equal((await page(pool, "index", now, { page: String(pages + 1) })).code, 404);
  assert.equal((await page(pool, "index", now, { page: "0" })).code, 404);
  assert.equal((await page(pool, "index", now, { page: "x" })).code, 404);
  assert.equal((await page(pool, "index", now, { page: "1" })).code, 301);
  const jan = await page(pool, "2027/01", now);
  assert.equal(jan.code, 200);
  assert.ok(jan.body.includes('href="/wordfinder/archive/2026/12" rel="prev"') && jan.body.includes('href="/wordfinder/archive/2027/02" rel="next"'));
  assert.equal([...jan.body.matchAll(/<time datetime=/g)].length, 31);
  for (const bad of ["2027/04", "2027/13", "2027/00", "2020/01"]) assert.equal((await page(pool, bad, now)).code, 404, bad);
});

test("before any recap is public the index says so and is kept out of search", async () => {
  const res = await page(listPool("2026-12-17", 3), "index", Date.parse("2026-12-16T13:00:00Z") - 7 * 86400000);
  assert.equal(res.code, 200);
  assert.ok(res.body.includes('name="robots" content="noindex"'));
});
