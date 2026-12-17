// Linx WordFinder recap and archive pages, rendered on the server as complete HTML: every word, hint, note and
// link is in the page itself, so it reads the same with JavaScript off and search engines see all of it. No game
// code is loaded. Pure functions: the data comes in (api/_archive.js reads it), a string goes out.
const W = require("../wordfinder.js");

const SITE = "https://www.letterlinx.com";
const COLORS = ["#0072B2", "#E69F00", "#009E73", "#CC79A7", "#D55E00", "#56B4E9"];     // the game's word colours
const INKS = ["#FFFFFF", "#2B1E00", "#0B1C22", "#2B1E00", "#1A0A00", "#10303B"];       // readable letters on each

const esc = (s) => String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const T = {
  en: {
    locale: "en-US", game: "Linx WordFinder", num: (n) => "#" + n, archive: "Linx WordFinder Archive",
    words: "The six words", hint: "Hint", board: "The solved board", stats: "How the day went",
    boardAlt: (topic, list) => `The solved Linx WordFinder board for ${topic}. The six words are ${list}.`,
    players: "Players", median: "Median time", fastest: "Fastest time", noHints: "Solved without hints",
    statsNote: "Times include hint penalties. Only solved games count.",
    prev: "Previous day", next: "Next day", index: "All past puzzles", today: "Play today's Linx WordFinder",
    other: "Ver en español", learn: "How to play Linx WordFinder", wordN: (i) => "Word " + i,
    notFound: "Page not found", notFoundText: "We couldn't find that page. Past puzzles appear in the archive the day after they're played everywhere.",
    nav: { play: "Play the game", learn: "Learn", about: "About", contact: "Contact", privacy: "Privacy Policy", prizes: "Prizes", publishers: "Publishers", archive: "WordFinder Archive", donate: "Donate", playNow: "Play Now" },
    gp: "Get it on Google Play", home: "LetterLinx home",
    indexTitle: "Linx WordFinder Archive: past puzzles and answers",
    indexLead: "Every past Linx WordFinder puzzle with its six words, hints and a short note on each word. A day's answers appear here once it has finished everywhere in the world.",
    empty: "The first recaps will appear here soon. Come back after today's puzzle has finished everywhere.",
    months: "Browse by month", newer: "Newer puzzles", older: "Older puzzles", pageOf: (n, m) => `Page ${n} of ${m}`,
    monthLead: (m) => `Every Linx WordFinder puzzle from ${m}, with its answers, hints and notes.`,
    prevMonth: "Previous month", nextMonth: "Next month", count: (n) => n === 1 ? "1 puzzle" : n + " puzzles",
    site: "LetterLinx", crumbs: "Breadcrumb", og: "en_US", ogAlt: "es_ES", image: "/og-wordfinder.png",
    recapDesc: (n, topic, date) => `The answers to Linx WordFinder #${n} (${topic}), played on ${date}: all six words with their hints and a short note on each, plus the solved board.`,
    indexDesc: "Answers to every past Linx WordFinder puzzle: the six words, their hints and a short note on each, by day and by month.",
    monthDesc: (m) => `Answers to every Linx WordFinder puzzle from ${m}: the six words, hints and notes for each day.`,
  },
  es: {
    locale: "es-ES", game: "Linx WordFinder", num: (n) => "n.º\u00a0" + n, archive: "Archivo de Linx WordFinder",
    words: "Las seis palabras", hint: "Pista", board: "El tablero resuelto", stats: "Así fue el día",
    boardAlt: (topic, list) => `El tablero resuelto de Linx WordFinder sobre ${topic}. Las seis palabras son ${list}.`,
    players: "Jugadores", median: "Tiempo mediano", fastest: "Mejor tiempo", noHints: "Resuelto sin pistas",
    statsNote: "Los tiempos incluyen las penalizaciones por pistas. Solo cuentan las partidas resueltas.",
    prev: "Día anterior", next: "Día siguiente", index: "Todos los retos anteriores", today: "Juega al Linx WordFinder de hoy",
    other: "View in English", learn: "Cómo se juega a Linx WordFinder (en inglés)", wordN: (i) => "Palabra " + i,
    notFound: "Página no encontrada", notFoundText: "No encontramos esa página. Los retos anteriores aparecen en el archivo el día después de jugarse en todo el mundo.",
    nav: { play: "Jugar", learn: "Aprende", about: "Quiénes somos", contact: "Contacto", privacy: "Privacidad", prizes: "Premios", publishers: "Editores", archive: "Archivo de WordFinder", donate: "Donar", playNow: "Jugar" },
    gp: "Disponible en Google Play", home: "Inicio de LetterLinx",
    indexTitle: "Archivo de Linx WordFinder: retos anteriores y soluciones",
    indexLead: "Todos los retos anteriores de Linx WordFinder con sus seis palabras, sus pistas y una breve nota sobre cada palabra. Las soluciones de un día aparecen aquí cuando ese día ha terminado en todo el mundo.",
    empty: "Las primeras soluciones aparecerán aquí pronto. Vuelve cuando el reto de hoy haya terminado en todo el mundo.",
    months: "Por meses", newer: "Retos más recientes", older: "Retos más antiguos", pageOf: (n, m) => `Página ${n} de ${m}`,
    monthLead: (m) => `Todos los retos de Linx WordFinder de ${m}, con sus soluciones, pistas y notas.`,
    prevMonth: "Mes anterior", nextMonth: "Mes siguiente", count: (n) => n === 1 ? "1 reto" : n + " retos",
    site: "LetterLinx", crumbs: "Ruta de navegación", og: "es_ES", ogAlt: "en_US", image: "/og-wordfinder-es.png",
    recapDesc: (n, topic, date) => `Las soluciones de Linx WordFinder n.º ${n} (${topic}), jugado el ${date}: las seis palabras con sus pistas y una breve nota sobre cada una, y el tablero resuelto.`,
    indexDesc: "Las soluciones de todos los retos anteriores de Linx WordFinder: las seis palabras, sus pistas y una breve nota sobre cada una, por días y por meses.",
    monthDesc: (m) => `Las soluciones de todos los retos de Linx WordFinder de ${m}: las seis palabras, pistas y notas de cada día.`,
  },
};
const tr = (lang) => T[lang === "es" ? "es" : "en"];
const base = (lang) => (lang === "es" ? "/es" : "") + "/wordfinder/archive";
const recapUrl = (lang, day) => base(lang) + "/" + day;
const monthUrl = (lang, ym) => base(lang) + "/" + ym.replace("-", "/");        // "2026-12" -> /wordfinder/archive/2026/12
const indexUrl = (lang, page) => base(lang) + "/" + (page > 1 ? "?page=" + page : "");
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const fmtMonth = (lang, ym) => cap(new Date(ym + "-15T12:00:00Z").toLocaleDateString(tr(lang).locale, { month: "long", year: "numeric", timeZone: "UTC" }));
const fmtDate = (lang, day) => new Date(day + "T12:00:00Z").toLocaleDateString(tr(lang).locale, { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
const fmtTime = (ms) => { const s = Math.round(ms / 1000); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
const listText = (lang, words) => { const w = words.map((x) => x.display); return w.slice(0, -1).join(", ") + (lang === "es" ? " y " : " and ") + w[w.length - 1]; };

/* the solved board, drawn from the stored (locked) grid and paths: each word's path in its colour, numbered at its start */
function boardSvg(lang, { grid, paths, words, topic }) {
  const cols = W.LIMITS.cols, rows = Math.ceil(grid.length / cols), S = 50, P = 4, w = cols * S, h = rows * S;
  const c = (i) => [(i % cols) * S + S / 2, Math.floor(i / cols) * S + S / 2];
  const owner = grid.map(() => -1); paths.forEach((p, n) => p.forEach((i) => { if (owner[i] < 0) owner[i] = n; }));
  let out = `<svg class="board" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="boardTitle boardDesc" xmlns="http://www.w3.org/2000/svg">`
    + `<title id="boardTitle">${esc(tr(lang).board)}</title><desc id="boardDesc">${esc(tr(lang).boardAlt(topic, listText(lang, words)))}</desc>`;
  grid.forEach((l, i) => {
    const [x, y] = c(i), n = owner[i];
    out += `<rect x="${x - S / 2 + P}" y="${y - S / 2 + P}" width="${S - 2 * P}" height="${S - 2 * P}" rx="9" fill="${n >= 0 ? COLORS[n] : "var(--tile)"}"${n >= 0 ? "" : ' stroke="var(--line)"'}/>`;
  });
  paths.forEach((p, n) => {
    out += `<polyline points="${p.map((i) => c(i).join(",")).join(" ")}" fill="none" stroke="${INKS[n] === "#FFFFFF" ? "#FFFFFF" : "#0B1C22"}" stroke-opacity=".55" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>`;
  });
  grid.forEach((l, i) => {
    const [x, y] = c(i), n = owner[i];
    out += `<text x="${x}" y="${y + 8}" text-anchor="middle" font-size="22" font-weight="800" fill="${n >= 0 ? INKS[n] : "var(--ink)"}">${esc(l)}</text>`;
  });
  paths.forEach((p, n) => {      // the word's number at its first letter, so colour isn't the only way to tell words apart
    const [x, y] = c(p[0]);
    out += `<circle cx="${x - S / 2 + 11}" cy="${y - S / 2 + 11}" r="9" fill="var(--surface)" stroke="${COLORS[n]}" stroke-width="2"/><text x="${x - S / 2 + 11}" y="${y - S / 2 + 15}" text-anchor="middle" font-size="12" font-weight="900" fill="var(--ink)">${n + 1}</text>`;
  });
  return out + "</svg>";
}

const CSS = `
.recap h1 { font-size: clamp(1.5rem, 4.5vw, 2.1rem); line-height: 1.2; margin-bottom: .3em; }
.crumbs ol { list-style: none; padding: 0; margin: 0 0 6px; display: flex; flex-wrap: wrap; gap: 4px; font-size: .9rem; font-weight: 700; color: var(--muted); }
.crumbs li + li::before { content: "›"; margin-right: 4px; }
.recap .eyebrow { text-transform: uppercase; letter-spacing: .08em; font-weight: 800; font-size: .85rem; color: var(--muted); margin: 0; }
.wlist { list-style: none; padding: 0; margin: 0; display: grid; gap: 14px; }
.wlist li { background: var(--surface); border-radius: 16px; padding: 16px 18px; border-left: 8px solid var(--wc); }
.wlist h3 { margin: 0 0 6px; display: flex; align-items: center; gap: 10px; flex-wrap: wrap; font-size: 1.3rem; letter-spacing: .04em; }
.wlist .n { display: inline-grid; place-items: center; min-width: 28px; height: 28px; border-radius: 50%; background: var(--wc); color: var(--wi); font-size: .95rem; letter-spacing: 0; }
.wlist .hint { margin: 0 0 6px; color: var(--muted); font-size: .97rem; }
.wlist .note { margin: 0; }
.boardwrap { display: flex; justify-content: center; }
svg.board { width: 100%; max-width: 330px; height: auto; --tile: var(--surface); }
.stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin: 0; }
.stats div { background: var(--surface); border-radius: 14px; padding: 12px 14px; }
.stats dt { color: var(--muted); font-size: .9rem; font-weight: 700; }
.stats dd { margin: 0; font-size: 1.4rem; font-weight: 900; }
.pager { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin: 26px 0 8px; }
.links { list-style: none; padding: 0; display: grid; gap: 6px; }
.pager .meta { align-self: center; color: var(--muted); }
.daylist { list-style: none; padding: 0; margin: 0; display: grid; gap: 8px; }
.daylist li { background: var(--surface); border-radius: 12px; padding: 10px 14px; display: flex; flex-wrap: wrap; justify-content: space-between; gap: 2px 12px; align-items: baseline; }
.daylist a { font-weight: 800; }
.daylist .dn { color: var(--muted); }
.daylist time { color: var(--muted); font-size: .92rem; }
.months { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(190px, 1fr)); gap: 6px 16px; }
.months .meta { color: var(--muted); font-size: .9rem; }
.adslot { display: flex; flex-direction: column; gap: 4px; margin: 24px 0; min-height: 280px; }
.adslot .adlabel { font-size: .72rem; letter-spacing: .08em; text-transform: uppercase; color: var(--muted); }
.adslot ins { display: block; flex: 1; min-height: 250px; background: var(--surface); border-radius: 12px; }
.sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
`;

/* ---- ad slots ----
   Off unless WF_ARCHIVE_ADS=1. They exist only on public archive pages (a recap, the index with recaps in it, a month);
   never on the game, its start and end screens, the Admin, or any page that isn't public (those are all the 404).
   Each slot keeps its space while it loads, so the page doesn't jump. These pages don't load the AdSense script: to
   load it, put the script tag in ADSENSE_SCRIPT (the one line below; see the README). WF_ARCHIVE_AD_SLOT names an
   AdSense ad unit for the slots; without it the slots stay empty, reserved boxes. */
const ADSENSE_SCRIPT = "";   // e.g. '<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2508666501518811" crossorigin="anonymous"></script>'
const ADSENSE_CLIENT = "ca-pub-2508666501518811";
const adsOn = () => process.env.WF_ARCHIVE_ADS === "1";
function adSlot(lang, name) {
  if (!adsOn()) return "";
  const unit = /^\d{4,20}$/.test(process.env.WF_ARCHIVE_AD_SLOT || "") ? process.env.WF_ARCHIVE_AD_SLOT : "";
  return `<aside class="adslot" data-slot="${name}" aria-label="${lang === "es" ? "Publicidad" : "Advertisement"}"><span class="adlabel" aria-hidden="true">${lang === "es" ? "Publicidad" : "Advertisement"}</span>` +
    `<ins class="adsbygoogle" data-ad-client="${ADSENSE_CLIENT}"${unit ? ` data-ad-slot="${unit}"` : ""} data-ad-format="auto" data-full-width-responsive="true"></ins>` +
    (ADSENSE_SCRIPT && unit ? "<script>(window.adsbygoogle = window.adsbygoogle || []).push({});</script>" : "") + `</aside>`;
}
const adHead = (body) => (adsOn() && ADSENSE_SCRIPT && body.includes('class="adslot"') ? ADSENSE_SCRIPT + "\n" : "");

/* search and sharing tags. o = { lang, url, title, description, alternates: { en, es } (urls of the pages in each
   language that are public, or null), type: "article" | "website", crumbs: [[name, url], ...], article: {...} | null } */
const jsonld = (x) => `<script type="application/ld+json">${JSON.stringify(x).replace(/</g, "\\u003c")}</script>\n`;
function seoHead(o) {
  const t = tr(o.lang), alts = o.alternates || {}, abs = (u) => SITE + u;
  let h = "";
  if (alts.en && alts.es) {
    h += `<link rel="alternate" hreflang="en" href="${abs(alts.en)}">\n<link rel="alternate" hreflang="es" href="${abs(alts.es)}">\n`;
    h += `<link rel="alternate" hreflang="x-default" href="${abs(alts.en)}">\n`;
  }
  h += `<meta property="og:type" content="${o.type || "website"}">
<meta property="og:site_name" content="LetterLinx">
<meta property="og:title" content="${esc(o.ogTitle || o.title)}">
<meta property="og:description" content="${esc(o.description)}">
<meta property="og:url" content="${abs(o.url)}">
<meta property="og:image" content="${SITE}${t.image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${t.og}">
${alts.en && alts.es ? `<meta property="og:locale:alternate" content="${t.ogAlt}">\n` : ""}<meta name="twitter:card" content="summary_large_image">
`;
  if (o.article) h += `<meta property="article:published_time" content="${o.article.published}">\n<meta property="article:modified_time" content="${o.article.modified}">\n`;
  const crumbs = { "@context": "https://schema.org", "@type": "BreadcrumbList",
    itemListElement: o.crumbs.map(([name, url], i) => ({ "@type": "ListItem", position: i + 1, name, item: abs(url) })) };
  h += jsonld(crumbs);
  if (o.article) h += jsonld({ "@context": "https://schema.org", "@type": "Article", headline: o.article.headline, description: o.description,
    inLanguage: o.lang, url: abs(o.url), mainEntityOfPage: abs(o.url), image: SITE + t.image,
    datePublished: o.article.published, dateModified: o.article.modified,
    author: { "@type": "Organization", name: "LetterLinx", url: SITE + "/" },
    publisher: { "@type": "Organization", name: "LetterLinx", url: SITE + "/", logo: { "@type": "ImageObject", url: SITE + "/icon-512.png" } },
    isPartOf: { "@type": "CollectionPage", name: t.archive, url: abs(base(o.lang) + "/") } });
  return h;
}
const homeUrl = (lang) => (lang === "es" ? "/es/" : "/");
// the visible trail matching the BreadcrumbList (the last step is the page itself, not a link)
const crumbNav = (lang, crumbs) => `<nav class="crumbs" aria-label="${esc(tr(lang).crumbs)}"><ol>${crumbs.map(([name, url], i) =>
  i === crumbs.length - 1 ? `<li><span aria-current="page">${esc(name)}</span></li>` : `<li><a href="${url}">${esc(name)}</a></li>`).join("")}</ol></nav>`;

/* the page around the content: the site's header and footer, in the page's language */
function shell({ lang, title, description, url, body, head = "", status, noindex }) {
  const t = tr(lang), n = t.nav;
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(title)}</title>
${description ? `<meta name="description" content="${esc(description)}">\n` : ""}${status === 404 || noindex ? '<meta name="robots" content="noindex">\n' : ""}${url ? `<link rel="canonical" href="${SITE}${url}">\n` : ""}${head}${adHead(body)}<meta name="theme-color" content="#0C6B7A">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;700;800;900&display=swap">
<link rel="stylesheet" href="/pages.css">
<style>${CSS}</style>
<script>
/* use the theme chosen in the game's Settings, if any */
try { var t = JSON.parse(localStorage.getItem("letterlinx.v1") || "{}").theme; if (t) document.documentElement.dataset.theme = t; } catch (e) {}
</script>
</head>
<body>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/" aria-label="${esc(t.home)}"><span class="mark" aria-hidden="true"><i>L</i><i>I</i><i>N</i><i>X</i></span><span>LetterLinx</span></a>
    <div class="topbtns">
      <a class="play" href="${lang === "es" ? "/es/" : "/"}"><span class="long">${esc(n.play)}</span><span class="short">${esc(n.playNow)}</span></a>
      <a class="play donate" href="https://www.paypal.com/donate/?hosted_button_id=K7ZZF7ZZA3WDS" target="_blank" rel="noopener">${esc(n.donate)}</a>
    </div>
  </div>
  <nav class="subnav" aria-label="${lang === "es" ? "Páginas del sitio" : "Site pages"}">
    <div class="wrap">
      <a href="${base(lang)}/" aria-current="page">${esc(n.archive)}</a>
      <a href="/learn/">${esc(n.learn)}</a>
      <a href="/about/">${esc(n.about)}</a>
      <a href="/contact/">${esc(n.contact)}</a>
      <a href="/privacy/">${esc(n.privacy)}</a>
      <a href="/prizes/">${esc(n.prizes)}</a>
    </div>
  </nav>
</header>
<main class="wrap recap">
${body}
</main>
<footer>
  <div class="wrap">
    <nav aria-label="${lang === "es" ? "Sitio" : "Site"}">
      <a href="${lang === "es" ? "/es/" : "/"}">${esc(n.play)}</a>
      <a href="${base(lang)}/">${esc(n.archive)}</a>
      <a href="/learn/">${esc(n.learn)}</a>
      <a href="/about/">${esc(n.about)}</a>
      <a href="/contact/">${esc(n.contact)}</a>
      <a href="/privacy/">${esc(n.privacy)}</a>
      <a href="/prizes/">${esc(n.prizes)}</a>
      <a href="/embed/">${esc(n.publishers)}</a>
    </nav>
    <p>&copy; 2026 LetterLinx</p>
  </div>
</footer>
</body>
</html>
`;
}

/* one day's recap. d = { lang, day, number, topic, difficulty, words: [{ display, hint }], intro, notes: [6], grid, paths,
   stats: { players, finishers, medianMs, fastestMs, noHintPct } | null, prev, next (days or null), otherLang: day|null } */
function recapPage(d) {
  const t = tr(d.lang), date = fmtDate(d.lang, d.day);
  const heading = `${t.game} ${t.num(d.number)} · ${d.topic} · ${date}`;
  const words = d.words.map((w, i) => `<li style="--wc:${COLORS[i]};--wi:${INKS[i]}">
  <h3><span class="n" aria-hidden="true">${i + 1}</span><span lang="${d.lang}">${esc(w.display)}</span><span class="sr">(${esc(t.wordN(i + 1))})</span></h3>
  <p class="hint"><strong>${esc(t.hint)}:</strong> ${esc(w.hint)}</p>
  <p class="note">${esc(d.notes[i])}</p>
</li>`).join("\n");
  const st = d.stats && d.stats.finishers >= 20 ? `
<h2>${esc(t.stats)}</h2>
<dl class="stats">
  <div><dt>${esc(t.players)}</dt><dd>${d.stats.players.toLocaleString(t.locale)}</dd></div>
  <div><dt>${esc(t.median)}</dt><dd>${fmtTime(d.stats.medianMs)}</dd></div>
  <div><dt>${esc(t.fastest)}</dt><dd>${fmtTime(d.stats.fastestMs)}</dd></div>
  <div><dt>${esc(t.noHints)}</dt><dd>${d.stats.noHintPct}%</dd></div>
</dl>
<p class="meta">${esc(t.statsNote)}</p>` : "";
  const other = d.lang === "es" ? "en" : "es", url = recapUrl(d.lang, d.day), ym = d.day.slice(0, 7);
  const crumbs = [[t.site, homeUrl(d.lang)], [t.archive, base(d.lang) + "/"], [fmtMonth(d.lang, ym), monthUrl(d.lang, ym)], [`${t.num(d.number)} · ${d.topic}`, url]];
  const title = `${t.game} ${t.num(d.number)}: ${d.topic} (${date}) | LetterLinx`, description = t.recapDesc(d.number, d.topic, date);
  const head = seoHead({ lang: d.lang, url, title, ogTitle: heading, description, type: "article", crumbs,
    alternates: d.otherLang ? { [d.lang]: url, [other]: recapUrl(other, d.otherLang) } : null,
    article: { headline: heading, published: d.published, modified: d.modified || d.published } });
  const body = `${crumbNav(d.lang, crumbs)}
<h1>${esc(heading)}</h1>
<p class="lead">${esc(d.intro)}</p>
${adSlot(d.lang, "recap-intro")}
<h2>${esc(t.words)}</h2>
<ol class="wlist">
${words}
</ol>
${adSlot(d.lang, "recap-words")}
<h2>${esc(t.board)}</h2>
<div class="boardwrap">${boardSvg(d.lang, d)}</div>
${st}
<nav class="pager" aria-label="${d.lang === "es" ? "Días" : "Days"}">
  ${d.prev ? `<a href="${recapUrl(d.lang, d.prev)}" rel="prev">← ${esc(t.prev)}</a>` : "<span></span>"}
  ${d.next ? `<a href="${recapUrl(d.lang, d.next)}" rel="next">${esc(t.next)} →</a>` : "<span></span>"}
</nav>
<ul class="links">
  <li><a href="${d.lang === "es" ? "/es/wordfinder/" : "/wordfinder/"}">${esc(t.today)}</a></li>
  <li><a href="${base(d.lang)}/">${esc(t.index)}</a></li>
  ${d.otherLang ? `<li><a href="${recapUrl(other, d.otherLang)}" hreflang="${other}" lang="${other}">${esc(t.other)}</a></li>` : ""}
  <li><a href="/learn/wordfinder/">${esc(t.learn)}</a></li>
</ul>`;
  return shell({ lang: d.lang, title, description, url, head, body });
}

/* a list of days, newest first: "#23 · Sea creatures" with the date */
function dayList(lang, items) {
  const t = tr(lang);
  return `<ul class="daylist">
${items.map((it) => `  <li><a href="${recapUrl(lang, it.day)}"><span class="dn">${esc(t.num(it.number))}</span> <span class="dt">${esc(it.topic)}</span></a> <time datetime="${it.day}">${esc(fmtDate(lang, it.day))}</time></li>`).join("\n")}
</ul>`;
}
const groupByMonth = (items) => items.reduce((acc, it) => {
  const ym = it.day.slice(0, 7), last = acc[acc.length - 1];
  if (last && last.ym === ym) last.items.push(it); else acc.push({ ym, items: [it] });
  return acc;
}, []);

/* the archive's front page. d = { lang, items: [{ day, number, topic }] (this page, newest first), page, pages,
   months: [{ ym, count }] (every month with a public recap, newest first) } */
function indexPage(d) {
  const t = tr(d.lang), other = d.lang === "es" ? "en" : "es";
  const groups = groupByMonth(d.items).map((g) => `<section class="month">
<h2><a href="${monthUrl(d.lang, g.ym)}">${esc(fmtMonth(d.lang, g.ym))}</a></h2>
${dayList(d.lang, g.items)}
</section>`).join("\n");
  const pager = d.pages > 1 ? `<nav class="pager" aria-label="${esc(t.pageOf(d.page, d.pages))}">
  ${d.page > 1 ? `<a href="${indexUrl(d.lang, d.page - 1)}" rel="prev">← ${esc(t.newer)}</a>` : "<span></span>"}
  <span class="meta">${esc(t.pageOf(d.page, d.pages))}</span>
  ${d.page < d.pages ? `<a href="${indexUrl(d.lang, d.page + 1)}" rel="next">${esc(t.older)} →</a>` : "<span></span>"}
</nav>` : "";
  const months = d.months.length ? `<h2>${esc(t.months)}</h2>
<ul class="months">
${d.months.map((m) => `  <li><a href="${monthUrl(d.lang, m.ym)}">${esc(fmtMonth(d.lang, m.ym))}</a> <span class="meta">${esc(t.count(m.count))}</span></li>`).join("\n")}
</ul>` : "";
  const body = `<h1>${esc(t.archive)}</h1>
<p class="lead">${esc(t.indexLead)}</p>
${d.items.length ? adSlot(d.lang, "index-top") : ""}
${d.items.length ? groups : `<p>${esc(t.empty)}</p>`}
${pager}
${months}
<ul class="links">
  <li><a href="${d.lang === "es" ? "/es/wordfinder/" : "/wordfinder/"}">${esc(t.today)}</a></li>
  <li><a href="${base(other)}/" hreflang="${other}" lang="${other}">${esc(t.other)}</a></li>
  <li><a href="/learn/wordfinder/">${esc(t.learn)}</a></li>
</ul>`;
  const title = (d.page > 1 ? t.pageOf(d.page, d.pages) + " · " : "") + t.indexTitle + " | LetterLinx", url = indexUrl(d.lang, d.page);
  const head = seoHead({ lang: d.lang, url, title, description: t.indexDesc, crumbs: [[t.site, homeUrl(d.lang)], [t.archive, base(d.lang) + "/"]],
    alternates: d.page === 1 && d.items.length && d.otherHas ? { [d.lang]: url, [other]: base(other) + "/" } : null });
  return shell({ lang: d.lang, title, description: t.indexDesc, url, head, body, noindex: !d.items.length });
}

/* one month. d = { lang, ym: "2026-12", items (newest first), prev, next: "YYYY-MM" | null (months with public recaps) } */
function monthPage(d) {
  const t = tr(d.lang), m = fmtMonth(d.lang, d.ym);
  const body = `${crumbNav(d.lang, [[t.site, homeUrl(d.lang)], [t.archive, base(d.lang) + "/"], [m, monthUrl(d.lang, d.ym)]])}
<h1>${esc(t.game)} · ${esc(m)}</h1>
<p class="lead">${esc(t.monthLead(m))}</p>
${adSlot(d.lang, "month-top")}
${dayList(d.lang, d.items)}
<nav class="pager" aria-label="${d.lang === "es" ? "Meses" : "Months"}">
  ${d.prev ? `<a href="${monthUrl(d.lang, d.prev)}" rel="prev">← ${esc(t.prevMonth)}</a>` : "<span></span>"}
  ${d.next ? `<a href="${monthUrl(d.lang, d.next)}" rel="next">${esc(t.nextMonth)} →</a>` : "<span></span>"}
</nav>
<ul class="links">
  <li><a href="${base(d.lang)}/">${esc(t.index)}</a></li>
  <li><a href="${d.lang === "es" ? "/es/wordfinder/" : "/wordfinder/"}">${esc(t.today)}</a></li>
</ul>`;
  const other = d.lang === "es" ? "en" : "es", url = monthUrl(d.lang, d.ym), title = `${t.game} · ${m} | LetterLinx`;
  const crumbs = [[t.site, homeUrl(d.lang)], [t.archive, base(d.lang) + "/"], [m, url]];
  const head = seoHead({ lang: d.lang, url, title, description: t.monthDesc(m), crumbs,
    alternates: d.otherHas ? { [d.lang]: url, [other]: monthUrl(other, d.ym) } : null });
  return shell({ lang: d.lang, title, description: t.monthDesc(m), url, head, body });
}

// the same page for every archive address that isn't public (unreleased, hidden, unapproved, never existed), so a 404
// says nothing about whether a puzzle exists
function notFoundPage(lang) {
  const t = tr(lang);
  return shell({ lang, title: t.notFound + " | LetterLinx", status: 404, body: `<h1>${esc(t.notFound)}</h1>
<p>${esc(t.notFoundText)}</p>
<ul class="links"><li><a href="${lang === "es" ? "/es/wordfinder/" : "/wordfinder/"}">${esc(t.today)}</a></li><li><a href="${base(lang)}/">${esc(t.index)}</a></li></ul>` });
}

module.exports = { adSlot, seoHead, SITE, COLORS, INKS, T, tr, esc, base, recapUrl, monthUrl, indexUrl, fmtMonth, groupByMonth, indexPage, monthPage, fmtDate, fmtTime, boardSvg, shell, recapPage, notFoundPage };
