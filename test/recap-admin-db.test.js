// Database checks for the recap parts of the WordFinder Admin (api/wf-admin.js): the approval rule, notes following
// their words, editing after release, hiding, the review queue. Claude is replaced by a stub. Needs TEST_DATABASE_URL.
const test = require("node:test");
const assert = require("node:assert/strict");
const crypto = require("crypto");

const URL_ = process.env.TEST_DATABASE_URL;
const skip = !URL_ && "set TEST_DATABASE_URL to run the database checks";
if (URL_) process.env.DATABASE_URL = URL_;
process.env.ADMIN_EMAILS = "admin@example.test";
delete process.env.RESEND_API_KEY;

test("recaps in the Admin: notes before approval, notes follow their words, edits after release, hiding, the queue", { skip }, async () => {
  const L = require("../api/_lib.js"), F = require("../api/_wf.js"), W = require("../wordfinder.js"), R = require("../api/_recap.js");
  const AI = require("../api/_wf_ai.js"), admin = require("../api/wf-admin.js");
  const p = L.db(); await L.schema();
  await p.query("delete from wf_plays; delete from wf_puzzles; delete from players where email = 'admin@example.test'");
  const pl = (await p.query("insert into players (email, screen_name, password_hash) values ('admin@example.test', 'Admin', 'x') returning id")).rows[0];
  const tok = crypto.randomBytes(16).toString("hex");
  await p.query("insert into sessions (token_hash, player_id, expires_at) values ($1, $2, now() + interval '1 day')",
    [crypto.createHash("sha256").update(tok).digest("hex"), pl.id]);

  let calls = 0;
  AI.writeRecap = async ({ words }) => { calls++; return { intro: "An intro about the topic.", notes: words.map((w) => "A note about " + w.word + "."), warnings: [], usage: {} }; };
  async function api(method, body, query) {
    const res = { code: 0, data: null, headers: {} };
    res.status = (c) => { res.code = c; return res; };
    res.json = (d) => { res.data = d; return res; };
    res.setHeader = (k, v) => { res.headers[k] = v; };
    await admin({ method, body: body || {}, query: query || {}, headers: { cookie: "llx_session=" + tok } }, res);
    return res;
  }
  const words = ["ARGENTINA", "PERU", "GERMANY", "FRANCE", "CHINA", "SPAIN"].map((w) => ({ word: w, hint: "A country." }));
  const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
  const today = F.utcToday(), future = addDays(today, 10);

  // a new draft can't be approved without its intro and notes
  let r = await api("POST", { action: "save", lang: "en", day: future, topic: "Countries", difficulty: "easy", words, seed: "s1" });
  assert.equal(r.code, 200); const id = r.data.id;
  assert.equal(r.data.recap, "none");
  r = await api("POST", { action: "approve", id });
  assert.equal(r.code, 400); assert.equal(r.data.error, "no_recap");

  // Claude writes them (saved, not yet approved); approving the puzzle approves the recap with it
  r = await api("POST", { action: "ai_recap", id, save: true });
  assert.equal(r.code, 200); assert.equal(r.data.recap, "written"); assert.equal(calls, 1);
  r = await api("POST", { action: "ai_recap", id, save: true });               // written notes are never overwritten
  assert.ok(r.data.skipped); assert.equal(calls, 1);
  r = await api("POST", { action: "approve", id });
  assert.equal(r.code, 200); assert.equal(r.data.status, "approved"); assert.equal(r.data.recap, "approved");
  assert.ok(r.data.recapText.approvedAt);

  // changing a word clears that word's note only, and editing takes it back to draft with the recap unapproved
  const t = r.data.recapText, changed = words.map((w, i) => (i === 1 ? { word: "CHILE", hint: "A long, thin country." } : w));
  r = await api("POST", { action: "save", id, lang: "en", day: future, topic: "Countries", difficulty: "easy", words: changed, seed: "s1",
    intro: t.intro, notes: t.notes, noteFor: words.map((w) => w.word) });
  assert.equal(r.code, 200); assert.equal(r.data.status, "draft"); assert.equal(r.data.recap, "none");
  assert.equal(r.data.recapText.notes[1], ""); assert.equal(r.data.recapText.notes[0], "A note about ARGENTINA.");
  // a note typed for the new word is kept
  r = await api("POST", { action: "save", id, lang: "en", day: future, topic: "Countries", difficulty: "easy", words: changed, seed: "s1",
    intro: t.intro, notes: t.notes.map((n, i) => (i === 1 ? "Chile is long." : n)), noteFor: changed.map((w) => w.word) });
  assert.equal(r.data.recapText.notes[1], "Chile is long."); assert.equal(r.data.recap, "written");

  // a past puzzle: words locked, notes still editable, approval and hiding decide what's public
  const past = addDays(today, -3), b = W.generateBoard(words, "en", "p");
  const pastId = (await p.query(`insert into wf_puzzles (lang, day, topic, difficulty, words, grid, paths, seed, status, source)
    values ('en', $1, 'Old countries', 'easy', $2, $3, $4, 'p', 'approved', 'ai') returning id`,
    [past, JSON.stringify(F.storedWords(words)), JSON.stringify(b.grid), JSON.stringify(b.paths)])).rows[0].id;
  const row = async () => (await p.query("select *, to_char(day, 'YYYY-MM-DD') as dayk from wf_puzzles where id = $1", [pastId])).rows[0];
  r = await api("GET", null, { recaps: "1" });
  assert.equal(r.code, 200);
  assert.ok(r.data.past.some((x) => x.id === Number(pastId) && x.recap === "none"));
  assert.equal(r.data.counts.missing, 1);
  assert.ok(!r.data.past.some((x) => x.id === Number(id)));                  // a future day isn't in the backfill queue
  r = await api("POST", { action: "save", id: pastId, lang: "en", day: past, topic: "X", difficulty: "easy", words: changed, seed: "p" });
  assert.equal(r.code, 409);                                                 // words locked
  r = await api("POST", { action: "recap_approve", id: pastId });
  assert.equal(r.code, 400);                                                 // nothing written yet
  r = await api("POST", { action: "recap_save", id: pastId, intro: "Intro.", notes: words.map((w) => "Note " + w.word) });
  assert.equal(r.code, 200); assert.equal(r.data.recap, "written");
  assert.equal(R.isPublic(await row(), Date.now()), false);                  // written but not approved: not public
  r = await api("POST", { action: "recap_approve", id: pastId });
  assert.equal(r.data.recap, "approved");
  assert.equal(R.isPublic(await row(), Date.now()), true);
  assert.deepEqual((await row()).words.map((w) => w.word), words.map((w) => w.word));
  r = await api("POST", { action: "recap_save", id: pastId, intro: "A better intro.", notes: words.map((w) => "Note " + w.word) });
  assert.ok(r.data.recapText.editedAt); assert.equal(r.data.recap, "approved");
  r = await api("POST", { action: "recap_save", id: pastId, intro: "", notes: words.map((w) => "Note " + w.word) });
  assert.equal(r.code, 400);                                                 // a published recap can't lose its intro
  r = await api("POST", { action: "recap_hide", id: pastId, hidden: true });
  assert.equal(r.data.recap, "hidden"); assert.equal(R.isPublic(await row(), Date.now()), false);
  r = await api("POST", { action: "recap_hide", id: pastId, hidden: false });
  assert.equal(R.isPublic(await row(), Date.now()), true);
  r = await api("POST", { action: "recap_unapprove", id: pastId });
  assert.equal(R.isPublic(await row(), Date.now()), false);

  // a backup puzzle needs its notes before it can be given a day
  r = await api("POST", { action: "save", pool: true, lang: "es", topic: "Países", difficulty: "easy", words, seed: "b" });
  const pool = r.data.id;
  r = await api("POST", { action: "assign", id: pool, day: addDays(today, 20) });
  assert.equal(r.code, 400); assert.equal(r.data.error, "no_recap");

  await p.query("delete from wf_puzzles; delete from players where email = 'admin@example.test'");
  await p.end();
});
