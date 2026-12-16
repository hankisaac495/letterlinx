// Linx WordFinder recap archive: reads what a page needs and answers with HTML. Served by api/wordfinder.js
// (the Vercel plan's 12 functions are all in use) through the rewrites in vercel.json:
//   /wordfinder/archive/2026-12-15    -> ?archive=2026-12-15&lang=en      (and /es/wordfinder/archive/… with lang=es)
//   /wordfinder/archive/25            -> 301 to that puzzle's date
//   /wordfinder/archive/              -> ?archive=index (the front page, ?page=2 and on for older puzzles)
//   /wordfinder/archive/2026/12       -> ?archive=2026/12 (one month)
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
    notes: r.notes.map((n, i) => { const w = row.words && row.words[i] ? " " + row.words[i].display : "";
      return n || (es ? `Texto provisional: aquí irá una nota sobre la palabra${w}.` : `Placeholder: a note about the word${w} goes here.`); }) } };
}

const ROW = "select *, to_char(day, 'YYYY-MM-DD') as dayk from wf_puzzles where status = 'approved' and lang = $1 and day = $2";
// a day's puzzle if its recap is public right now, else null (released is checked first, so nothing unreleased is read)
async function publicRow(p, lang, day, now) {
  if (!R.isDay(day) || !R.released(day, now)) return null;
  const row = withPlaceholders((await p.query(ROW, [lang, day])).rows[0]);
  return row && R.isPublic(row, now) ? row : null;
}

// every public recap in one language, newest first, as { day, number, topic } (no words: lists only link to the pages)
const LIST = `select id, lang, status, source, topic, recap, to_char(day, 'YYYY-MM-DD') as dayk from wf_puzzles
  where status = 'approved' and lang = $1 and day >= $2 and day <= $3 order by day desc`;
async function listPublic(p, lang, now) {
  const latest = R.latestReleasedDay(now);
  if (latest < W.LAUNCH) return [];
  const rows = (await p.query(LIST, [lang, W.LAUNCH, latest])).rows;
  return rows.map(withPlaceholders).filter((r) => R.isPublic(r, now)).map((r) => ({ day: r.dayk, number: W.numberOf(r.dayk), topic: r.topic, modified: dates(r).modified }));
}
const PAGE = 60;                                                   // days per index page (about two months)
const monthsOf = (items) => P.groupByMonth(items).map((g) => ({ ym: g.ym, count: g.items.length }));

async function index(p, lang, page, now) {
  const items = await listPublic(p, lang, now), pages = Math.max(1, Math.ceil(items.length / PAGE));
  if (page < 1 || page > pages) return null;
  const otherHas = page === 1 && items.length > 0 && (await listPublic(p, lang === "es" ? "en" : "es", now)).length > 0;
  return P.indexPage({ lang, items: items.slice((page - 1) * PAGE, page * PAGE), page, pages, months: monthsOf(items), otherHas });
}
async function month(p, lang, ym, now) {
  const items = await listPublic(p, lang, now), months = monthsOf(items).map((m) => m.ym);
  const i = months.indexOf(ym);
  if (i < 0) return null;                                          // no public recap that month: the same 404 as anything else
  const otherHas = (await listPublic(p, lang === "es" ? "en" : "es", now)).some((it) => it.day.startsWith(ym));
  return P.monthPage({ lang, ym, items: items.filter((it) => it.day.startsWith(ym)), prev: months[i + 1] || null, next: months[i - 1] || null, otherHas });
}

// published = the release moment; modified = the latest edit after that (an approval or a later change to the notes)
function dates(row) {
  const day = R.dayOfRow(row), pub = R.releaseAt(day), r = (row && row.recap) || {};
  const edits = [r.approvedAt, r.editedAt].map((x) => Date.parse(x || "")).filter((x) => !isNaN(x));
  return { published: new Date(pub).toISOString(), modified: new Date(Math.max(pub, ...edits)).toISOString() };
}

// the archive's sitemap: both languages' index and month pages and every public recap, with alternates and lastmod.
// Built from the same public list as the pages, so it never names a day before its recap is public.
async function sitemap(p, now) {
  const other = { en: "es", es: "en" }, lists = {}, byDay = {};
  for (const lang of ["en", "es"]) {
    lists[lang] = await listPublic(p, lang, now);
    byDay[lang] = new Map(lists[lang].map((it) => [it.day, it]));
  }
  const abs = (u) => P.SITE + u, out = [];
  const entry = (url, lastmod, alts) => out.push(`  <url>\n    <loc>${abs(url)}</loc>${lastmod ? `\n    <lastmod>${lastmod}</lastmod>` : ""}` +
    (alts ? `\n    <xhtml:link rel="alternate" hreflang="en" href="${abs(alts.en)}"/>\n    <xhtml:link rel="alternate" hreflang="es" href="${abs(alts.es)}"/>\n    <xhtml:link rel="alternate" hreflang="x-default" href="${abs(alts.en)}"/>` : "") + `\n  </url>`);
  for (const lang of ["en", "es"]) {
    const items = lists[lang], o = other[lang];
    if (!items.length) continue;
    const newest = (xs) => xs.reduce((m, it) => (it.modified > m ? it.modified : m), "");
    entry(P.base(lang) + "/", newest(items), lists[o].length ? { [lang]: P.base(lang) + "/", [o]: P.base(o) + "/" } : null);
    for (const g of P.groupByMonth(items)) {
      const otherHas = lists[o].some((it) => it.day.startsWith(g.ym));
      entry(P.monthUrl(lang, g.ym), newest(g.items), otherHas ? { [lang]: P.monthUrl(lang, g.ym), [o]: P.monthUrl(o, g.ym) } : null);
    }
    for (const it of items) entry(P.recapUrl(lang, it.day), it.modified,
      byDay[o].has(it.day) ? { [lang]: P.recapUrl(lang, it.day), [o]: P.recapUrl(o, it.day) } : null);
  }
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${out.join("\n")}\n</urlset>\n`;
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
  return P.recapPage({ lang, day, ...dates(row), number: W.numberOf(day), topic: row.topic, difficulty: row.difficulty,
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
  if (slug === "sitemap.xml" && lang === "en") {                  // /wordfinder/archive/sitemap.xml, both languages
    res.status(200); res.setHeader("content-type", "application/xml; charset=utf-8"); res.setHeader("cache-control", LIVE);
    return res.end(await sitemap(p, now));
  }
  if (slug === "index") {
    const page = q.page == null ? 1 : /^[1-9]\d{0,3}$/.test(String(q.page)) ? Number(q.page) : 0;
    if (String(q.page) === "1") return send(res, 301, "public, max-age=86400, s-maxage=86400", "", { location: P.indexUrl(lang, 1) });
    const html = await index(p, lang, page, now);
    return html ? send(res, 200, LIVE, html) : notFound(res, lang);
  }
  const ym = /^(\d{4})\/(\d{2})$/.exec(slug);                       // a month: /wordfinder/archive/2026/12
  if (ym) {
    const html = +ym[2] >= 1 && +ym[2] <= 12 ? await month(p, lang, ym[1] + "-" + ym[2], now) : null;
    return html ? send(res, 200, LIVE, html) : notFound(res, lang);
  }
  if (R.isDay(slug)) {
    const html = await recap(p, lang, slug, now);
    return html ? send(res, 200, LIVE, html) : notFound(res, lang);
  }
  return notFound(res, lang);
}

module.exports = { handle, sitemap, dates, publicRow, listPublic, dayStats, recap, index, month, withPlaceholders };
