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
