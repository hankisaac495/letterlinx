// Database checks for the WordFinder recap archive. They need an EMPTY throwaway Postgres database:
//   TEST_DATABASE_URL=postgres://user:pass@localhost/llx_test npm test
// Without TEST_DATABASE_URL they are skipped (npm test still passes).
const test = require("node:test");
const assert = require("node:assert/strict");

const URL_ = process.env.TEST_DATABASE_URL;
const skip = !URL_ && "set TEST_DATABASE_URL to run the database checks";
if (URL_) process.env.DATABASE_URL = URL_;

test("a backup-pool puzzle is used once: each day takes a different one, and none goes back to the pool", { skip }, async () => {
  const L = require("../api/_lib.js"), F = require("../api/_wf.js"), W = require("../wordfinder.js");
  const p = L.db(); await L.schema();
  await p.query("delete from wf_plays; delete from wf_puzzles");
  const words = ["ARGENTINA", "PERU", "GERMANY", "FRANCE", "CHINA", "SPAIN"].map((w) => ({ word: w, hint: "A country" }));
  for (const topic of ["Backup one", "Backup two"]) {
    const b = W.generateBoard(words, "en", topic);
    await p.query(`insert into wf_puzzles (lang, topic, words, grid, paths, seed, status, source) values ('en', $1, $2, $3, $4, $5, 'backup', 'ai')`,
      [topic, JSON.stringify(F.storedWords(words)), JSON.stringify(b.grid), JSON.stringify(b.paths), b.seed]);
  }
  const a = await F.puzzleFor(p, "en", "2026-12-10"), b = await F.puzzleFor(p, "en", "2026-12-11");
  assert.equal(a.topic, "Backup one"); assert.equal(b.topic, "Backup two");
  assert.equal((await F.puzzleFor(p, "en", "2026-12-10")).id, a.id);                // the day keeps its puzzle
  const left = (await p.query("select count(*)::int as n from wf_puzzles where status = 'backup'")).rows[0].n;
  assert.equal(left, 0);
  // with the pool empty the next day falls back to a sample, which never gets a recap
  const c = await F.puzzleFor(p, "en", "2026-12-12");
  assert.equal(c.source, "sample");
  assert.equal(require("../api/_recap.js").blockedReason(c, Date.parse("2027-01-01T00:00:00Z")), "sample");
  await p.query("delete from wf_puzzles");
  await p.end();
});
