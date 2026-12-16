// Builds the Learn section (guides and articles) from Markdown files in content/learn/.
//
//   node build-learn.js        (or: npm run learn)
//
// Each file starts with a few settings between --- lines, then the text in Markdown:
//
//   ---
//   title: How to Play LetterLinx           (page heading and browser title)
//   description: One or two sentences ...   (search results and link previews)
//   slug: how-to-play                       (the address: /learn/how-to-play/)
//   order: 1                                (position on the Learn page; lower comes first)
//   kind: guide                             (guide or article: which list it appears in on the Learn page)
//   updated: 2026-11-30
//   author: The LetterLinx team             (optional)
//   ---
//
// Markdown supported: # headings (## and ###), paragraphs, - and 1. lists, **bold**, *italic*, [links](/url),
// ![images](/learn/img/x.jpg "caption"), tables (| a | b |), and "> " for a tip box. Straight quotes and
// apostrophes become curly ones. Output: learn/index.html, learn/<slug>/index.html, and the sitemap entries.
const fs = require("fs"), path = require("path");
const ROOT = __dirname, SRC = path.join(ROOT, "content/learn"), OUT = path.join(ROOT, "learn"), SITE = "https://www.letterlinx.com";

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
// curly quotes and apostrophes in the page's text (never in tags, attributes or the page's scripts: only the main content goes through this)
const curly = (html) => (">" + html).replace(/>([^<]+)</g, (m, t) => ">" + t
  .replace(/(\w)'(\w)/g, "$1’$2").replace(/(^|[\s(\[—–-])'/g, "$1‘").replace(/'/g, "’")
  .replace(/(^|[\s(\[—–-])"/g, "$1“").replace(/"/g, "”") + "<").slice(1);

function inline(s) {
  s = esc(s);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;([^&]*)&quot;)?\)/g, (m, alt, src) => `<img src="${src}" alt="${alt}" loading="lazy">`);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (m, text, href) => `<a href="${href}"${/^https?:/.test(href) && !href.startsWith(SITE) ? ' target="_blank" rel="noopener"' : ""}>${text}</a>`);
  s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>").replace(/\*([^*]+)\*/g, "<em>$1</em>");
  return s;
}

function markdown(md) {
  const lines = md.replace(/\r/g, "").split("\n"), out = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i];
    if (!l.trim()) { i++; continue; }
    let m;
    if ((m = /^(#{2,3})\s+(.*)$/.exec(l))) {
      const id = m[2].toLowerCase().replace(/<[^>]+>|[^a-z0-9 ]/g, "").trim().replace(/\s+/g, "-");
      out.push(`<h${m[1].length} id="${id}">${inline(m[2])}</h${m[1].length}>`); i++; continue;
    }
    // a picture on a line of its own: a figure, with the title as its caption
    if ((m = /^!\[([^\]]*)\]\(([^)\s]+)(?:\s+"([^"]*)")?\)\s*$/.exec(l))) {
      out.push(`<figure><img src="${m[2]}" alt="${esc(m[1])}" loading="lazy">${m[3] ? `<figcaption>${inline(m[3])}</figcaption>` : ""}</figure>`); i++; continue;
    }
    if (/^>\s?/.test(l)) {
      const buf = []; while (i < lines.length && /^>\s?/.test(lines[i])) buf.push(lines[i++].replace(/^>\s?/, ""));
      out.push(`<aside class="tip">${markdown(buf.join("\n"))}</aside>`); continue;
    }
    if (/^\|/.test(l)) {
      const rows = []; while (i < lines.length && /^\|/.test(lines[i])) rows.push(lines[i++]);
      const cells = (r) => r.replace(/^\||\|\s*$/g, "").split("|").map((c) => c.trim());
      const head = cells(rows[0]), body = rows.slice(2).map(cells);
      const num = head.map((h, k) => body.every((r) => /^[\d.,+–-]*$/.test(r[k] || "")));
      out.push(`<div class="tablewrap"><table><thead><tr>${head.map((h, k) => `<th${num[k] ? ' class="n"' : ""}>${inline(h)}</th>`).join("")}</tr></thead><tbody>` +
        body.map((r) => `<tr>${r.map((c, k) => `<td${num[k] ? ' class="n"' : ""}>${inline(c)}</td>`).join("")}</tr>`).join("") + "</tbody></table></div>");
      continue;
    }
    if (/^(-|\d+\.)\s/.test(l)) {
      const ordered = /^\d+\./.test(l), items = [];
      while (i < lines.length && /^(-|\d+\.)\s|^\s{2,}\S/.test(lines[i])) {
        if (/^(-|\d+\.)\s/.test(lines[i])) items.push(lines[i].replace(/^(-|\d+\.)\s+/, "")); else items[items.length - 1] += " " + lines[i].trim();
        i++;
      }
      out.push(`<${ordered ? "ol" : "ul"}>${items.map((x) => `<li>${inline(x)}</li>`).join("")}</${ordered ? "ol" : "ul"}>`); continue;
    }
    const buf = []; while (i < lines.length && lines[i].trim() && !/^(#{2,3}\s|>|\||-\s|\d+\.\s|!\[)/.test(lines[i])) buf.push(lines[i++].trim());
    if (buf.length) out.push(`<p>${inline(buf.join(" "))}</p>`); else out.push(`<p>${inline(lines[i++])}</p>`);
  }
  return out.join("\n");
}

function read(file) {
  const raw = fs.readFileSync(file, "utf8"), m = /^---\n([\s\S]*?)\n---\n([\s\S]*)$/.exec(raw.replace(/\r/g, ""));
  if (!m) throw new Error(file + ": missing the --- settings block at the top");
  const meta = {}; for (const line of m[1].split("\n")) { const k = line.indexOf(":"); if (k > 0) meta[line.slice(0, k).trim()] = line.slice(k + 1).trim(); }
  for (const need of ["title", "description", "slug"]) if (!meta[need]) throw new Error(file + ": missing " + need);
  if (!/^[a-z0-9-]+$/.test(meta.slug)) throw new Error(file + ": the slug may only use a-z, 0-9 and -");
  const lead = /^([^\n#>|!-][^\n]*(?:\n[^\n#>|!-][^\n]*)*)\n/.exec(m[2].trim() + "\n");
  return { ...meta, order: +(meta.order || 99), kind: meta.kind || "guide", body: m[2], words: m[2].split(/\s+/).filter(Boolean).length, lead: lead ? lead[1] : "" };
}

const date = (d) => new Date(d + "T12:00:00Z").toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });
function page({ title, description, url, body, current, type = "article", jsonld }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<!-- Google Tag Manager -->
<script>
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src='https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);})(window,document,'script','dataLayer','GTM-N3VRM45M');
</script>
<!-- End Google Tag Manager -->
<!-- Google AdSense -->
<script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2508666501518811"
     crossorigin="anonymous"></script>
<title>${esc(title)} | LetterLinx</title>
<meta name="description" content="${esc(description)}">
<link rel="canonical" href="${SITE}${url}">
<meta property="og:type" content="${type}">
<meta property="og:site_name" content="LetterLinx">
<meta property="og:title" content="${esc(title)} | LetterLinx">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${SITE}${url}">
<meta property="og:image" content="${SITE}/og-image.jpg">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0C6B7A">
<link rel="icon" type="image/png" href="/favicon.png">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Nunito:wght@400;700;800;900&display=swap">
<link rel="stylesheet" href="/pages.css">
<script>
/* use the theme chosen in the game's Settings, if any */
try { var t = JSON.parse(localStorage.getItem("letterlinx.v1") || "{}").theme; if (t) document.documentElement.dataset.theme = t; } catch (e) {}
</script>
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld)}</script>\n` : ""}</head>
<body>
<noscript><iframe src="https://www.googletagmanager.com/ns.html?id=GTM-N3VRM45M" height="0" width="0" style="display:none;visibility:hidden"></iframe></noscript>
<header class="top">
  <div class="wrap">
    <a class="brand" href="/" aria-label="LetterLinx home"><span class="mark" aria-hidden="true"><i>L</i><i>I</i><i>N</i><i>X</i></span><span>LetterLinx</span></a>
    <div class="topbtns">
      <a class="play" href="/"><span class="long">Play the game</span><span class="short">Play Now</span></a>
      <a class="play donate" href="https://www.paypal.com/donate/?hosted_button_id=K7ZZF7ZZA3WDS" target="_blank" rel="noopener">Donate</a>
    </div>
  </div>
  <nav class="subnav" aria-label="Site pages">
    <div class="wrap">
      <a href="/learn/"${current ? ' aria-current="page"' : ""}>Learn</a>
      <a href="/wordfinder/archive/">WordFinder Archive</a>
      <a href="/about/">About</a>
      <a href="/contact/">Contact</a>
      <a href="/privacy/">Privacy Policy</a>
      <a href="/prizes/">Prizes</a>
      <a href="/#admin" id="adminLink" hidden>Admin</a>
    </div>
  </nav>
</header>
<main class="wrap">
${body}
</main>
<footer>
  <div class="wrap">
    <nav aria-label="Site">
      <a href="/">Play the game</a>
      <a href="/learn/">Learn</a>
      <a href="/wordfinder/archive/">WordFinder Archive</a>
      <a href="/about/">About</a>
      <a href="/contact/">Contact</a>
      <a href="/privacy/">Privacy Policy</a>
      <a href="/prizes/">Prizes</a>
      <a href="/embed/">Publishers</a>
    </nav>
    <a class="playbadge" href="https://play.google.com/store/apps/details?id=com.letterlinx.app&amp;referrer=utm_source%3Dletterlinx.com%26utm_medium%3Dfooter" target="_blank" rel="noopener"><img src="/brand/google-play-badge.svg" width="135" height="40" alt="Get it on Google Play"></a>
    <p>&copy; 2026 LetterLinx</p>
  </div>
</footer>
<script>
try { var acct = JSON.parse(localStorage.getItem("letterlinx.v1") || "{}").account; if (acct && acct.admin) document.getElementById("adminLink").hidden = false; } catch (e) {}
</script>
</body>
</html>
`;
}

const docs = fs.readdirSync(SRC).filter((f) => f.endsWith(".md")).map((f) => read(path.join(SRC, f))).sort((a, b) => a.order - b.order || a.title.localeCompare(b.title));
const dup = docs.find((d, k) => docs.findIndex((e) => e.slug === d.slug) !== k); if (dup) throw new Error("two pages use the slug " + dup.slug);
const known = new Set(docs.map((d) => "/learn/" + d.slug + "/"));
fs.mkdirSync(OUT, { recursive: true });

for (const d of docs) {
  const url = "/learn/" + d.slug + "/", others = docs.filter((x) => x !== d && x.kind === d.kind).slice(0, 4);
  let html = markdown(d.body);
  for (const [, href] of html.matchAll(/href="(\/learn\/[^"#]*)/g)) if (href !== "/learn/" && !known.has(href)) throw new Error(d.slug + ": link to a page that doesn't exist: " + href);
  for (const [, src] of html.matchAll(/src="(\/[^"]+)"/g)) if (!fs.existsSync(path.join(ROOT, src))) throw new Error(d.slug + ": missing image " + src);
  const body = `<p class="crumbs"><a href="/learn/">Learn</a> › ${d.kind === "article" ? "Articles" : "Guides"}</p>
<h1>${inline(d.title)}</h1>
<p class="meta">${d.author ? esc(d.author) + " · " : ""}Updated ${date(d.updated)} · ${Math.max(1, Math.round(d.words / 220))} min read</p>
${html}
<div class="cta"><p><strong>Ready to try it?</strong> LetterLinx is free, with no download needed.</p><a class="play" href="/">Play LetterLinx</a></div>
${others.length ? `<h2>More ${d.kind === "article" ? "articles" : "guides"}</h2>\n<ul class="more">${others.map((o) => `<li><a href="/learn/${o.slug}/">${inline(o.title)}</a></li>`).join("")}</ul>` : ""}`;
  const jsonld = { "@context": "https://schema.org", "@type": "Article", headline: d.title, description: d.description, dateModified: d.updated,
    author: { "@type": "Organization", name: d.author || "LetterLinx" }, publisher: { "@type": "Organization", name: "LetterLinx", url: SITE + "/" }, mainEntityOfPage: SITE + url };
  fs.mkdirSync(path.join(OUT, d.slug), { recursive: true });
  fs.writeFileSync(path.join(OUT, d.slug, "index.html"), page({ title: d.title, description: d.description, url, body: curly(body), current: true, jsonld }));
}

// the Learn page: guides first, then articles
const card = (d) => `<li><a href="/learn/${d.slug}/"><strong>${inline(d.title)}</strong><span>${esc(d.description)}</span></a></li>`;
const guides = docs.filter((d) => d.kind === "guide"), articles = docs.filter((d) => d.kind === "article");
const hub = `<h1>Learn LetterLinx</h1>
<p class="lead">Guides to every LetterLinx game, how scoring works, and tips from players who've spent far too long staring at letter grids.</p>
<h2>Game guides</h2>
<ul class="cards">${guides.map(card).join("")}</ul>
${articles.length ? `<h2>Articles</h2>\n<ul class="cards">${articles.map(card).join("")}</ul>` : ""}`;
fs.writeFileSync(path.join(OUT, "index.html"), page({ title: "Learn LetterLinx: Guides and Tips", url: "/learn/", body: curly(hub), current: true, type: "website",
  description: "Guides to Linx Daily, Brain Booster and Linx WordFinder: how to play, how scoring works, and strategy tips to find more and longer words." }));

// sitemap: the Learn pages go between the markers
const sm = path.join(ROOT, "sitemap.xml"), urls = ["/learn/", ...docs.map((d) => "/learn/" + d.slug + "/")];
let xml = fs.readFileSync(sm, "utf8").replace(/\s*<!-- learn:start -->[\s\S]*?<!-- learn:end -->/, "");
xml = xml.replace("</urlset>", `  <!-- learn:start -->\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}\n  <!-- learn:end -->\n</urlset>`);
fs.writeFileSync(sm, xml);
console.log(`Learn: ${docs.length} pages (${docs.reduce((a, d) => a + d.words, 0)} words) → learn/`);
