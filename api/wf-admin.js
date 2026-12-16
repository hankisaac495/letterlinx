// Linx WordFinder puzzle admin. Only for admins (confirmed emails listed in ADMIN_EMAILS).
// GET  /api/wf-admin?month=YYYY-MM  -> each day's puzzles (both languages), the backup pool and alerts for the next 7 days
// GET  /api/wf-admin?id=N           -> one puzzle in full
// POST /api/wf-admin { action, ... }:
//   save      { id?, lang, day? | pool: true, topic, difficulty, words: [{ word, hint }], seed } -> creates or updates (as a draft, or in the pool)
//   approve   { id }        -> a draft goes live on its day      unapprove { id } -> back to draft
//   reject    { id }        -> set aside                         backup    { id } -> into the backup pool
//   assign    { id, day }   -> a pool puzzle takes a day (approved)
//   swap      { a, b }      -> two days trade puzzles (both languages)
// Writing puzzles with Claude (needs ANTHROPIC_API_KEY; each request is one short call to stay inside the time limit):
//   ai_plan   { month }     -> a topic for every empty day of the month from today on
//   ai_day    { day, en, es, difficulty, fix?, save? } -> words and hints for one day in both languages;
//                              save: true stores them as drafts (source "ai"), otherwise they're returned for the editor
//   ai_item   { lang, topic, words, index, part: "word" | "hint" } -> a replacement word, or a new hint
// The archive recap (an intro and a note on each word, published the day after; see api/_recap.js):
//   GET ?recaps=1 -> the review queue: every past puzzle with its recap's state
//   save { ..., intro, notes, noteFor }   -> the recap text is saved with the puzzle (a note is cleared if its word changed)
//   approve / assign need the intro and all six notes, and approve the recap with the puzzle
//   recap_save { id, intro, notes }       -> recap text only; allowed on live and past puzzles too (the words stay locked)
//   recap_approve { id } / recap_unapprove { id } / recap_hide { id, hidden }
//   ai_recap  { id, save: true } | { lang, topic, words } -> Claude writes the intro and notes for ONE language
//   ai_note   { lang, topic, words, part: "intro" | 0-5, intro, notes } -> a new intro, or a new note for one word
const L = require("./_lib.js");
const R = require("./_recap.js");
const F = require("./_wf.js");
const W = F.W;
const AI = require("./_wf_ai.js");

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const validDay = (d) => DAY.test(d || "") && !isNaN(Date.parse(d + "T00:00:00Z"));
const addDays = (d, n) => new Date(Date.parse(d + "T00:00:00Z") + n * 86400000).toISOString().slice(0, 10);
const dayText = (d) => d ? (d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10)) : null;
// live somewhere in the world (a player's local date can be a day ahead of UTC), or already played: no more changes
const isLocked = (row, plays) => plays > 0 || (row.status === "approved" && row.day && dayText(row.day) <= addDays(F.utcToday(), 1));

const SELECT = `select z.*, to_char(z.day, 'YYYY-MM-DD') as dayk, (select count(*)::int from wf_plays w where w.puzzle_id = z.id) as plays from wf_puzzles z`;
// a recap's state for the Admin: none (not written), written (waiting for review), approved, hidden
function recapState(r) {
  const x = R.recapOf(r);
  return x.hidden ? "hidden" : !R.recapComplete(r) ? "none" : x.approved ? "approved" : "written";
}
function summary(r) {
  return { id: Number(r.id), lang: r.lang, day: r.dayk, number: r.dayk ? W.numberOf(r.dayk) : null, topic: r.topic, difficulty: r.difficulty,
    status: r.status, source: r.source, plays: r.plays, locked: isLocked(r, r.plays), updated: new Date(r.updated_at).getTime(),
    problems: r.notes && Array.isArray(r.notes.errors) ? r.notes.errors : [],
    recap: recapState(r), released: !!r.dayk && R.released(r.dayk, Date.now()), public: R.isPublic(r, Date.now()) };
}
const full = (r) => {
  const x = R.recapOf(r), words = r.words.map((w) => ({ word: w.word, hint: w.hint }));
  return { ...summary(r), words, grid: r.grid, paths: r.paths, seed: r.seed,
    recapText: { intro: x.intro, notes: x.notes, approvedAt: x.approvedAt, editedAt: x.editedAt, hidden: x.hidden, approved: x.approved,
      releaseAt: r.dayk ? new Date(R.releaseAt(r.dayk)).toISOString() : null, warnings: R.textWarnings(x, r.words, r.lang) } };
};
const cleanWords = (ws) => (Array.isArray(ws) ? ws : []).slice(0, 6).map((w) => ({ word: String((w && w.word) || "").trim().toUpperCase().slice(0, 20), hint: String((w && w.hint) || "").trim().slice(0, 120) }));
const recapJson = (r, change) => JSON.stringify({ ...((r && r.recap) || {}), ...change });
async function get(p, id) { return (await p.query(SELECT + " where z.id = $1", [id])).rows[0] || null; }

function reuseDay(reuse, difficulty) {
  const out = {};
  for (const lang of ["en", "es"]) {
    const x = reuse[lang] || {}, p = x.puzzle || {};
    const puzzle = { topic: String(p.topic || "").trim().slice(0, 60), difficulty,
      words: (Array.isArray(p.words) ? p.words : []).slice(0, 8).map((w) => ({ word: String((w && w.word) || "").trim().toUpperCase().slice(0, 20), hint: String((w && w.hint) || "").trim().slice(0, 120) })) };
    const seed = String(x.seed || "").slice(0, 40) || Math.random().toString(36).slice(2, 10);
    out[lang] = { puzzle, seed, ...AI.check(puzzle, lang, seed) };
  }
  return out;
}

const NEED_NOTES = "Write the archive intro and all six notes first (✨ Write notes with Claude can draft them).";
const approvedRecap = (cur) => recapJson(cur, { approved: true, approvedAt: new Date().toISOString() });

module.exports = L.route(async (req, res, p) => {
  const me = await L.currentPlayer(req, p);
  if (!me) return res.status(401).json({ error: "signed_out" });
  if (!L.isAdmin(me)) return res.status(403).json({ error: "forbidden", reason: L.adminProblem(me) });
  const today = F.utcToday();

  if (req.method === "GET") {
    const q = req.query || {};
    if (q.id) {
      const r = await get(p, Number(q.id) || 0);
      return r ? res.status(200).json(full(r)) : res.status(404).json({ error: "not_found" });
    }
    if (q.recaps) {
      // every puzzle that was played as a day's puzzle (samples never get a recap), newest first, plus the coming
      // approved days still without notes
      const rows = (await p.query(SELECT + ` where z.status = 'approved' and z.day >= $1 and coalesce(z.source, '') !~ '^sample'
        order by z.day desc, z.lang`, [W.LAUNCH])).rows.map(summary);
      const past = rows.filter((x) => x.released), coming = rows.filter((x) => !x.released);
      const count = (st) => past.filter((x) => x.recap === st).length;
      return res.status(200).json({ ai: AI.enabled(), past, comingWithoutNotes: coming.filter((x) => x.recap === "none").reverse(),
        counts: { published: past.filter((x) => x.public).length, review: count("written"), missing: count("none"), hidden: count("hidden") } });
    }
    const month = /^\d{4}-\d{2}$/.test(q.month || "") ? q.month : today.slice(0, 7);
    const first = month + "-01", last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
    const [rows, pool, soon] = await Promise.all([
      p.query(SELECT + " where z.day between $1 and $2 and z.status in ('draft', 'approved') order by z.day, z.lang", [first, last]),
      p.query(SELECT + " where z.status = 'backup' order by z.lang, z.created_at, z.id"),
      p.query("select lang, to_char(day, 'YYYY-MM-DD') as dayk, status from wf_puzzles where day between $1 and $2 and status in ('draft', 'approved')", [today, addDays(today, 6)]),
    ]);
    // alerts: each of the next 7 days (from today, UTC) needs an approved puzzle in each language
    const poolCount = { en: 0, es: 0 }; pool.rows.forEach((r) => poolCount[r.lang]++);
    const alerts = [];
    for (const lang of ["en", "es"]) {
      let left = poolCount[lang];
      for (let i = 0; i < 7; i++) {
        const d = addDays(today, i);
        if (d < W.LAUNCH) continue;
        const here = soon.rows.filter((r) => r.lang === lang && r.dayk === d);
        if (here.some((r) => r.status === "approved")) continue;
        const draft = here.some((r) => r.status === "draft");
        alerts.push({ lang, day: d, number: W.numberOf(d), draft, cover: left > 0 ? "backup" : "sample" });
        if (left > 0) left--;
      }
    }
    return res.status(200).json({ month, today, launch: W.LAUNCH, ai: AI.enabled(), model: AI.MODEL, puzzles: rows.rows.map(summary), pool: pool.rows.map(summary), poolCount, alerts });
  }

  if (req.method !== "POST") return res.status(405).json({ error: "method_not_allowed" });
  const b = L.body(req);
  const fail = (status, error, extra) => res.status(status).json({ error, ...(extra || {}) });

  if (b.action === "save") {
    const lang = L.langOf(b.lang), pool = !!b.pool, day = pool ? null : String(b.day || "");
    if (!pool && (!validDay(day) || day < W.LAUNCH)) return fail(400, "bad_day", { message: "Pick a day on or after the launch date." });
    const input = { topic: String(b.topic || "").trim(), difficulty: W.DIFFICULTIES.includes(b.difficulty) ? b.difficulty : "medium",
      words: (Array.isArray(b.words) ? b.words : []).slice(0, 12).map((w) => ({ word: String((w && w.word) || "").trim(), hint: String((w && w.hint) || "").trim() })) };
    const v = W.validatePuzzle(input, lang);
    if (!v.ok) return fail(400, "invalid", { errors: v.errors, message: v.errors[0].message });
    const seed = String(b.seed || "").slice(0, 80) || Math.random().toString(36).slice(2, 10);
    const board = W.generateBoard(input.words, lang, seed);
    if (!board.ok) return fail(400, "no_board", { message: board.error });
    const vals = [input.topic, input.difficulty, JSON.stringify(F.storedWords(input.words)), JSON.stringify(board.grid), JSON.stringify(board.paths), seed];
    // the recap text typed in the editor (or what's stored), with any note whose word changed cleared; never approved by a save
    const recapFor = (cur) => {
      const given = b.intro != null || b.notes != null, old = R.recapOf(cur);
      const t = given ? R.cleanText({ intro: b.intro, notes: b.notes }) : { intro: old.intro, notes: old.notes };
      const noteFor = given ? (Array.isArray(b.noteFor) ? b.noteFor.slice(0, 6).map(String) : input.words) : cur && cur.words;
      return recapJson(cur, { intro: t.intro, notes: R.keepNotes(t.notes, cur && cur.words, input.words, noteFor), approved: false, approvedAt: null });
    };
    try {
      if (b.id) {
        const cur = await get(p, Number(b.id) || 0);
        if (!cur) return fail(404, "not_found");
        if (isLocked(cur, cur.plays)) return fail(409, "locked", { message: "This puzzle is live or has been played, so it can't be changed." });
        // editing an approved puzzle takes it back to draft: it has to be approved again
        const status = cur.status === "backup" ? "backup" : cur.status === "rejected" ? "rejected" : "draft";
        await p.query(`update wf_puzzles set topic = $2, difficulty = $3, words = $4, grid = $5, paths = $6, seed = $7, status = $8, notes = null, recap = $9,
                        updated_at = now() where id = $1`, [cur.id, ...vals, status, recapFor(cur)]);
        return res.status(200).json(full(await get(p, cur.id)));
      }
      const r = await p.query(
        `insert into wf_puzzles (lang, day, topic, difficulty, words, grid, paths, seed, status, source, recap)
         values ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'manual', $10) returning id`, [lang, day, ...vals, pool ? "backup" : "draft", recapFor(null)]);
      return res.status(200).json(full(await get(p, r.rows[0].id)));
    } catch (e) {
      if (e.code === "23505") return fail(409, "taken", { message: "That day already has a draft in this language. Edit that one instead." });
      throw e;
    }
  }

  if (String(b.action || "").startsWith("ai_")) {
    try {
      if (b.action === "ai_plan") {
        const month = /^\d{4}-\d{2}$/.test(b.month || "") ? b.month : today.slice(0, 7);
        const first = month + "-01", last = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5, 7), 0)).toISOString().slice(0, 10);
        const from = [first, today, W.LAUNCH].sort().pop();
        if (from > last) return fail(400, "past", { message: "That month has already passed." });
        const taken = (await p.query("select to_char(day, 'YYYY-MM-DD') as d, lang from wf_puzzles where day between $1 and $2 and status in ('draft', 'approved')", [from, last])).rows;
        const days = [], partial = [];
        for (let d = from; d <= last; d = addDays(d, 1)) {
          const n = taken.filter((x) => x.d === d).length;
          if (!n) days.push(d); else if (n === 1) partial.push(d);
        }
        if (!days.length) return res.status(200).json({ topics: [], partial });
        // topics from the last 90 days, the coming months and the backup pool, so nothing repeats
        const avoid = (await p.query(
          `select distinct topic from wf_puzzles where lang = 'en' and status <> 'rejected' and (status = 'backup' or day between $1 and $2)`,
          [addDays(today, -90), addDays(today, 150)])).rows.map((x) => x.topic);
        const plan = await AI.planMonth(days, avoid);
        return res.status(200).json({ topics: plan.topics, partial, usage: plan.usage });
      }
      if (b.action === "ai_day") {
        const day = b.day ? String(b.day) : null;
        if (day && (!validDay(day) || day < W.LAUNCH)) return fail(400, "bad_day");
        const save = !!b.save && !!day;
        const have = save ? (await p.query("select lang from wf_puzzles where day = $1 and status in ('draft', 'approved')", [day])).rows.map((x) => x.lang) : [];
        if (save && have.length === 2) return res.status(200).json({ skipped: true });
        const difficulty = W.DIFFICULTIES.includes(b.difficulty) ? b.difficulty : "medium";
        // reuse: a result this admin page already got from Claude (and checked) is saved without asking again; it's re-checked here
        const out = b.reuse && typeof b.reuse === "object" ? reuseDay(b.reuse, difficulty)
          : await AI.writeDay({ day, en: String(b.en || "").slice(0, 60), es: String(b.es || "").slice(0, 60),
            difficulty, fix: Array.isArray(b.fix) ? b.fix.slice(0, 12).map(String) : null });
        const result = { usage: out.usage };
        for (const lang of ["en", "es"]) {
          const x = out[lang];
          result[lang] = { ok: x.ok, errors: x.errors, warnings: x.warnings, puzzle: x.puzzle, seed: x.seed };
          if (!save || have.includes(lang)) continue;
          // saved as a draft either way; one with problems has no board and can't be approved until fixed
          const r = await p.query(
            `insert into wf_puzzles (lang, day, topic, difficulty, words, grid, paths, seed, status, source, notes)
             values ($1, $2, $3, $4, $5, $6, $7, $8, 'draft', 'ai', $9) on conflict do nothing returning id`,
            [lang, day, x.puzzle.topic || "(no topic)", x.puzzle.difficulty, JSON.stringify(F.storedWords(x.puzzle.words)),
              JSON.stringify(x.ok ? x.board.grid : []), JSON.stringify(x.ok ? x.board.paths : []), x.seed,
              JSON.stringify({ errors: x.errors, warnings: x.warnings, model: AI.MODEL })]);
          result[lang].id = r.rows[0] ? Number(r.rows[0].id) : null;
        }
        return res.status(200).json(result);
      }
      if (b.action === "ai_recap") {
        let lang = L.langOf(b.lang), topic = String(b.topic || "").slice(0, 60), words = cleanWords(b.words), cur = null;
        if (b.id) {
          cur = await get(p, Number(b.id) || 0);
          if (!cur) return fail(404, "not_found");
          if (R.isSample(cur)) return fail(400, "sample", { message: "Sample puzzles never get a recap." });
          lang = cur.lang; topic = cur.topic; words = cur.words.map((w) => ({ word: w.word, display: w.display, hint: w.hint }));
          // saving for the month writer and the backfill: never over notes already written
          if (b.save && R.recapComplete(cur)) return res.status(200).json({ skipped: true, ...full(cur) });
        }
        if (words.length !== 6 || words.some((w) => !w.word)) return fail(400, "no_words", { message: "Fill in all six words first." });
        const out = await AI.writeRecap({ lang, topic, words });
        if (b.save && cur) {
          await p.query("update wf_puzzles set recap = $2, updated_at = now() where id = $1",
            [cur.id, recapJson(cur, { intro: out.intro, notes: out.notes, approved: false, approvedAt: null, model: AI.MODEL, generatedAt: new Date().toISOString() })]);
          return res.status(200).json({ saved: true, usage: out.usage, ...full(await get(p, cur.id)) });
        }
        return res.status(200).json({ intro: out.intro, notes: out.notes, noteFor: words.map((w) => w.word), warnings: out.warnings, usage: out.usage });
      }
      if (b.action === "ai_note") {
        const words = cleanWords(b.words), part = b.part === "intro" ? "intro" : Number(b.part);
        if (part !== "intro" && !(Number.isInteger(part) && part >= 0 && part < 6)) return fail(400, "bad_index");
        if (words.length !== 6 || words.some((w) => !w.word)) return fail(400, "no_words", { message: "Fill in all six words first." });
        const t = R.cleanText({ intro: b.intro, notes: b.notes });
        const r = await AI.rewriteRecapPart({ lang: L.langOf(b.lang), topic: String(b.topic || "").slice(0, 60), words, part, intro: t.intro, notes: t.notes });
        return res.status(200).json({ text: r.text, word: part === "intro" ? null : words[part].word, usage: r.usage });
      }
      if (b.action === "ai_item") {
        const words = (Array.isArray(b.words) ? b.words : []).slice(0, 6).map((w) => ({ word: String((w && w.word) || "").slice(0, 20), hint: String((w && w.hint) || "").slice(0, 120) }));
        const index = Number(b.index);
        if (!Number.isInteger(index) || index < 0 || index >= 6) return fail(400, "bad_index");
        const r = await AI.rewriteItem({ lang: L.langOf(b.lang), topic: String(b.topic || "").slice(0, 60), words, index, part: b.part === "hint" ? "hint" : "word" });
        return res.status(200).json(r);
      }
      return fail(400, "bad_action");
    } catch (e) {
      if (e instanceof AI.AiError) return fail(e.code === "no_key" ? 503 : 502, e.code, { message: e.message });
      throw e;
    }
  }

  if (b.action === "swap") {
    const a = String(b.a || ""), c = String(b.b || "");
    if (!validDay(a) || !validDay(c) || a === c) return fail(400, "bad_day", { message: "Pick two different days." });
    const rows = (await p.query(SELECT + " where z.day in ($1, $2) and z.status in ('draft', 'approved')", [a, c])).rows;
    if (rows.some((r) => isLocked(r, r.plays)) || [a, c].some((d) => d <= addDays(today, 1)))
      return fail(409, "locked", { message: "Only days that haven't started anywhere yet can be swapped." });
    const client = await p.connect();
    try {
      await client.query("begin");
      // through a parking date, so the one-puzzle-per-day rule holds at every step
      await client.query("update wf_puzzles set day = '1900-01-01', updated_at = now() where day = $1 and status in ('draft', 'approved')", [a]);
      await client.query("update wf_puzzles set day = $1, updated_at = now() where day = $2 and status in ('draft', 'approved')", [a, c]);
      await client.query("update wf_puzzles set day = $1, updated_at = now() where day = '1900-01-01' and status in ('draft', 'approved')", [c]);
      await client.query("commit");
    } catch (e) { await client.query("rollback"); throw e; } finally { client.release(); }
    return res.status(200).json({ ok: true });
  }

  const cur = await get(p, Number(b.id) || 0);
  if (!cur) return fail(404, "not_found");
  const locked = isLocked(cur, cur.plays);
  const done = async () => res.status(200).json(full(await get(p, cur.id)));

  // the recap's text and publication: allowed whatever the puzzle's state, because the words never change here
  if (String(b.action || "").startsWith("recap_")) {
    if (R.isSample(cur)) return fail(400, "sample", { message: "Sample puzzles never get a recap." });
    const x = R.recapOf(cur), now = new Date().toISOString();
    if (b.action === "recap_save") {
      const t = R.cleanText({ intro: b.intro, notes: b.notes });
      const complete = t.intro && t.notes.every(Boolean);
      if (x.approved && !complete) return fail(400, "no_recap", { message: "A published recap needs its intro and all six notes. Unpublish it first to clear one." });
      await p.query("update wf_puzzles set recap = $2, updated_at = now() where id = $1",
        [cur.id, recapJson(cur, { intro: t.intro, notes: t.notes, ...(x.approved ? { editedAt: now } : {}) })]);
      return done();
    }
    if (b.action === "recap_approve") {
      if (!R.recapComplete(cur)) return fail(400, "no_recap", { message: NEED_NOTES });
      await p.query("update wf_puzzles set recap = $2, updated_at = now() where id = $1", [cur.id, approvedRecap(cur)]);
      return done();
    }
    if (b.action === "recap_unapprove") {
      await p.query("update wf_puzzles set recap = $2, updated_at = now() where id = $1", [cur.id, recapJson(cur, { approved: false })]);
      return done();
    }
    if (b.action === "recap_hide") {
      await p.query("update wf_puzzles set recap = $2, updated_at = now() where id = $1", [cur.id, recapJson(cur, { hidden: !!b.hidden })]);
      return done();
    }
    return fail(400, "bad_action");
  }
  try {
    if (b.action === "approve") {
      if (cur.status !== "draft" || !cur.dayk) return fail(400, "bad_state", { message: "Only a draft with a day can be approved." });
      const v = W.validatePuzzle({ topic: cur.topic, difficulty: cur.difficulty, words: cur.words }, cur.lang);
      if (!v.ok) return fail(400, "invalid", { errors: v.errors, message: v.errors[0].message });
      if (cur.dayk < today) return fail(400, "past", { message: "That day has already passed." });
      if (!Array.isArray(cur.grid) || cur.grid.length !== W.LIMITS.cols * W.LIMITS.rows) return fail(400, "no_board", { message: "This puzzle has no board yet. Open it, fix any problems and save it first." });
      if (!R.recapComplete(cur)) return fail(400, "no_recap", { message: NEED_NOTES });
      await p.query("update wf_puzzles set status = 'approved', recap = $2, updated_at = now() where id = $1", [cur.id, approvedRecap(cur)]);
      return done();
    }
    if (locked) return fail(409, "locked", { message: "This puzzle is live or has been played, so it can't be changed." });
    if (b.action === "unapprove") {
      if (cur.status !== "approved") return fail(400, "bad_state", { message: "This puzzle isn't approved." });
      await p.query("update wf_puzzles set status = 'draft', recap = $2, updated_at = now() where id = $1", [cur.id, recapJson(cur, { approved: false })]);
      return done();
    }
    if (b.action === "reject") { await p.query("update wf_puzzles set status = 'rejected', updated_at = now() where id = $1", [cur.id]); return done(); }
    if (b.action === "backup") { await p.query("update wf_puzzles set status = 'backup', day = null, recap = $2, updated_at = now() where id = $1", [cur.id, recapJson(cur, { approved: false })]); return done(); }
    if (b.action === "assign") {
      const d = String(b.day || "");
      if (cur.status !== "backup") return fail(400, "bad_state", { message: "Only puzzles in the backup pool can be assigned." });
      if (!validDay(d) || d < today || d < W.LAUNCH) return fail(400, "bad_day", { message: "Pick today or a later day." });
      if (!R.recapComplete(cur)) return fail(400, "no_recap", { message: NEED_NOTES });
      await p.query("update wf_puzzles set status = 'approved', day = $2, recap = $3, updated_at = now() where id = $1", [cur.id, d, approvedRecap(cur)]);
      return done();
    }
  } catch (e) {
    if (e.code === "23505") return fail(409, "taken", { message: "That day already has an approved puzzle in this language (perhaps one taken from the backup pool). Move it out first." });
    throw e;
  }
  return fail(400, "bad_action");
});
