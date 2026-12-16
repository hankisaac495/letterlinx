// Linx WordFinder recap archive: reads what a page needs and answers with HTML. Served by api/wordfinder.js
// (the Vercel plan's 12 functions are all in use) through the rewrites in vercel.json:
//   /wordfinder/archive/2026-12-15    -> ?archive=2026-12-15&lang=en      (and /es/wordfinder/archive/… with lang=es)
//   /wordfinder/archive/25            -> 301 to that puzzle's date
// Anything not public (not released yet, hidden, notes not approved, a sample day, never existed) gets the same 404.
const W = require("../wordfinder.js");
const R = require("./_recap.js");
const P = require("./_recap_page.js");

const LIVE = "public, max-age=300, s-maxage=600, stale-while-revalidate=86400";   // edits and hiding show within ~10 minutes
const MISS = "public, max-age=60, s-maxage=60";                                     // a 404 is rechecked every minute

// development and previews only: show recaps whose notes aren't written yet, with placeholder text
const placeholders = () => process.env.WF_RECAP_PLACEHOLDERS === "1" && process.env.VERCEL_ENV !== "production";
function withPlaceholders(row) {
  if (!row || !placeholders() || R.recapComplete(row)) return row;
  const r = R.recapOf(row), es = row.lang === "es";
  return { ...row, recap: { ...r, approved: true,
    intro: r.intro || (es ? "Texto provisional: aquí irá una breve introducción al tema." : "Placeholder: a short introduction to the topic goes here."),
    notes: r.notes.map((n, i) => n || (es ? `Texto provisional: aquí irá una nota sobre la palabra ${row.words[i].display}.` : `Placeholder: a note about ${row.words[i].display} goes here.`)) } };
}

const ROW = "select *, to_char(day, 'YYYY-MM-DD') as dayk from wf_puzzles where status = 'approved' and lang = $1 and day = $2";
// a day's puzzle if its recap is public right now, else null (released is checked first, so nothing unreleased is read)
async function publicRow(p, lang, day, now) {
  if (!R.isDay(day) || !R.released(day, now)) return null;
  const row = withPlaceholders((await p.query(ROW, [lang, day])).rows[0]);
  return row && R.isPublic(row, now) ? row : null;
}

// aggregates only, never names or single results; shown from 20 finishers
async function dayStats(p, puzzleId) {
  const ok = "outcome = 'solved' and not flagged";
  const r = (await p.query(
    `select count(*)::int as players, count(*) filter (where ${ok})::int as finishers,
            (percentile_cont(0.5) within group (order by total_ms) filter (where ${ok}))::int as median,
            min(total_ms) filter (where ${ok}) as fastest,
            count(*) filter (where ${ok} and jsonb_array_length(hints) = 0)::int as nohint
       from wf_plays where puzzle_id = $1`, [puzzleId])).rows[0];
  if (!r || r.finishers < 20) return null;
  return { players: r.players, finishers: r.finishers, medianMs: r.median, fastestMs: Number(r.fastest), noHintPct: Math.round(100 * r.nohint / r.finishers) };
}

function send(res, status, cache, html, extra) {
  res.status(status);
  res.setHeader("content-type", "text/html; charset=utf-8");
  res.setHeader("cache-control", cache);
  for (const k in extra || {}) res.setHeader(k, extra[k]);
  res.end(html);
}
const notFound = (res, lang) => send(res, 404, MISS, P.notFoundPage(lang));

async function recap(p, lang, day, now) {
  const row = await publicRow(p, lang, day, now);
  if (!row) return null;
  const other = lang === "es" ? "en" : "es";
  const [prev, next, alt, stats] = await Promise.all([
    publicRow(p, lang, W.dayOf(W.numberOf(day) - 1), now), publicRow(p, lang, W.dayOf(W.numberOf(day) + 1), now),
    publicRow(p, other, day, now), dayStats(p, row.id)]);
  const r = R.recapOf(row);
  return P.recapPage({ lang, day, number: W.numberOf(day), topic: row.topic, difficulty: row.difficulty,
    words: row.words.map((w) => ({ display: w.display, hint: w.hint })), intro: r.intro, notes: r.notes,
    grid: row.grid, paths: row.paths, stats, prev: prev && day > W.LAUNCH ? prev.dayk : null, next: next ? next.dayk : null, otherLang: alt ? day : null });
}

async function handle(req, res, p, q, now = Date.now()) {
  const lang = q.lang === "es" ? "es" : "en", slug = String(q.archive || "").replace(/\/+$/, "");
  if (/^\d{1,5}$/.test(slug)) {                                   // a puzzle number: 301 to its date (the arithmetic is public)
    const n = Number(slug);
    if (n < 1) return notFound(res, lang);
    return send(res, 301, "public, max-age=86400, s-maxage=86400", "", { location: P.recapUrl(lang, W.dayOf(n)) });
  }
  if (R.isDay(slug)) {
    const html = await recap(p, lang, slug, now);
    return html ? send(res, 200, LIVE, html) : notFound(res, lang);
  }
  return notFound(res, lang);
}

module.exports = { handle, publicRow, dayStats, recap, withPlaceholders };
