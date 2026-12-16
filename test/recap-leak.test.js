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
