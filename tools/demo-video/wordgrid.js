// Draws (doesn't film) a 1920x1080 LetterLinx-style video: a full screen of letter tiles with words being found,
// faster and faster, in the game's colours, font, tile shape and scoring. Needs no running game.
//   node wordgrid.js <out.mp4> [--seed=20261129]          the video
//   node wordgrid.js <out.mp4> 1.2 4.5 8                   still frames at those seconds instead (out-1.2.png ...)
const fs = require("fs"), path = require("path"), { spawn } = require("child_process");
const { chromium } = require("playwright");
const REPO = path.resolve(__dirname, "../..");
global.window = global; require(REPO + "/words.js"); const DICT = new Set(global.LLX_WORDS.split("|"));
const M = require(REPO + "/modes.js"), MODE = M.modes.classic;
const W = 1920, H = 1080, COLS = 16, ROWS = 9, CELL = 120, FPS = 60, DUR = 9.5;

// seeded random numbers, so the video is the same every run
const seedArg = process.argv.find((a) => a.startsWith("--seed="));
let seed = seedArg ? +seedArg.split("=")[1] : 20261129; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
const pick = (a) => a[Math.floor(rnd() * a.length)];

const WORDS = ("brain boost words found quick smart clever genius bright spark score bonus combo chain trace puzzle swift rapid solve think focus " +
  "master winner trophy medal star magic power super great jumbo glory happy smile laugh play game timer clock race dash zoom flash blaze vivid " +
  "quest brave lucky prize crown jewel dream shine light energy rocket planet comet orbit nimble agile dazzle sparkle wonder marvel triumph victory " +
  "streak record legend hero spell reader writer novel story fable riddle letter link links read learn mind sharp wise golden champ cheer bravo " +
  "smash crush blast speed sprint spin twist burst glow beam ace top best wow yes win wins")
  .split(" ").filter((w) => w.length >= 3 && w.length <= 7 && DICT.has(w)).map((w) => w.toUpperCase());

// --- plan the words: when each starts, its path, and which letter each tile shows when ---
const tiles = Array.from({ length: COLS * ROWS }, () => ({ epochs: [{ start: -1, letter: null }], busy: -1 }));
const N8 = [[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1]];
function walks(word, s, active) {
  const ok = (i, ch) => tiles[i].busy <= s - 0.04 && (tiles[i].epochs.at(-1).letter == null || tiles[i].epochs.at(-1).letter === ch);
  const found = [];
  for (let tries = 0; tries < 400 && found.length < 30; tries++) {
    const start = Math.floor(rnd() * tiles.length); if (!ok(start, word[0])) continue;
    const p = [start];
    const go = () => {
      if (p.length === word.length) return true;
      const cur = p.at(-1), x = cur % COLS, y = Math.floor(cur / COLS);
      const dirs = N8.slice().sort(() => rnd() - 0.5);
      for (const [dx, dy] of dirs) {
        const nx = x + dx, ny = y + dy, n = ny * COLS + nx;
        if (nx < 0 || ny < 0 || nx >= COLS || ny >= ROWS || p.includes(n) || !ok(n, word[p.length])) continue;
        // keep the line clean: no crossing diagonals within the word
        p.push(n); if (go()) return true; p.pop();
      }
      return false;
    };
    if (go()) found.push(p.slice());
  }
  if (!found.length) return null;
  // spread out: prefer paths far from the words on screen right now
  const cx = (q) => q.reduce((a, i) => a + (i % COLS), 0) / q.length, cy = (q) => q.reduce((a, i) => a + Math.floor(i / COLS), 0) / q.length;
  const score = (q) => active.length ? Math.min(...active.map((e) => Math.hypot(cx(q) - cx(e.path), (cy(q) - cy(e.path)) * 1.3))) + rnd() * 1.5 : rnd();
  return found.sort((a, b) => score(b) - score(a))[0];
}
const events = []; let t = 0.35, used = new Set();
while (t < DUR - 1.25) {
  const k = Math.min(1, t / 5.2);                       // 0 → 1 over the first five seconds: everything speeds up
  const per = 0.085 - 0.033 * k, gap = 0.55 - 0.41 * k;
  const active = events.filter((e) => e.end > t);
  let done = false;
  for (const word of WORDS.slice().sort(() => rnd() - 0.5)) {
    if (used.has(word)) continue;
    const pth = walks(word, t, active); if (!pth) continue;
    const traced = t + per * (word.length - 1) + 0.06, good = traced + 0.36, flip = good + 0.3;
    const e = { word, path: pth, start: t, per, traced, good, flip, end: flip, pts: M.pointsFor("classic", word.length) };
    pth.forEach((i, n) => { const tl = tiles[i]; tl.epochs.at(-1).letter = word[n]; tl.busy = flip; tl.epochs.push({ start: good + 0.15, letter: null }); });
    events.push(e); used.add(word); done = true; break;
  }
  if (used.size > WORDS.length - 5) used = new Set();
  t += gap * (0.8 + rnd() * 0.4) * (done ? 1 : 0.5);
}
// letters nobody planned: random, weighted like the game's letter bag
const bag = Object.entries(MODE.letters), total = bag.reduce((a, [, w]) => a + w, 0);
const randLetter = () => { let x = rnd() * total; for (const [l, w] of bag) { x -= w; if (x < 0) return l; } return "E"; };
for (const tl of tiles) for (const ep of tl.epochs) if (!ep.letter) ep.letter = randLetter();
const plan = { COLS, ROWS, CELL, W, H, events, tiles: tiles.map((t) => t.epochs) };
if (0) console.error(events.length + " words, last ends at " + events.at(-1).end.toFixed(2) + "s; max at once: " +
  Math.max(...events.map((e) => events.filter((f) => f.start < e.end && f.end > e.start).length)));

// --- draw ---
const font = (w) => "data:font/woff2;base64," + fs.readFileSync(require.resolve("@fontsource/nunito/files/nunito-latin-" + w + "-normal.woff2")).toString("base64");
const html = `<!doctype html><html><head><style>
@font-face { font-family: Nunito; font-weight: 800; src: url(${font(800)}) format("woff2"); }
@font-face { font-family: Nunito; font-weight: 900; src: url(${font(900)}) format("woff2"); }
html, body { margin: 0; background: #E7EFF2; } canvas { display: block; }
</style></head><body><canvas id="c" width="${W}" height="${H}"></canvas><script>
const P = ${JSON.stringify(plan)};
const C = { bg: "#E7EFF2", tile: "#FFFFFF", edge: "#BCCDD4", ink: "#10303B", accent: "#F2A900", accentEdge: "#916500", accentInk: "#2B1E00",
  good: "#128A58", goodLine: "#0D6140", brand: "#0C6B7A", white: "#FFFFFF" };
const ctx = document.getElementById("c").getContext("2d");
const ease = (x) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const center = (i) => [(i % P.COLS + 0.5) * P.CELL, (Math.floor(i / P.COLS) + 0.5) * P.CELL];
function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }
function letterAt(i, t) { const ep = P.tiles[i]; let l = ep[0].letter; for (const e of ep) if (e.start <= t) l = e.letter; return l; }
function draw(t) {
  ctx.fillStyle = C.bg; ctx.fillRect(0, 0, P.W, P.H);
  const state = new Array(P.COLS * P.ROWS).fill(null);       // per tile: { kind, at, flip }
  const live = P.events.filter((e) => e.start <= t && e.end > t);
  for (const e of live) e.path.forEach((i, n) => {
    const reach = e.start + n * e.per;
    if (t >= e.good) state[i] = { kind: "flip", at: e.good, e };
    else if (t >= e.traced) state[i] = { kind: "good", at: e.traced, e };
    else if (t >= reach) state[i] = { kind: "sel", at: reach, e };
  });
  const inset = P.CELL * 0.05, size = P.CELL - inset * 2, rad = size * 0.18, edge = 4;
  const letters = [];
  for (let i = 0; i < state.length; i++) {
    const [x, y] = center(i), s = state[i];
    let sy = 1, sc = 1, fill = C.tile, ed = C.edge, ink = C.ink;
    if (s && s.kind === "sel") { const a = (t - s.at) / 0.16; sc = a < 1 ? 1 + 0.1 * Math.sin(Math.PI * a) : 1; fill = C.accent; ed = C.accentEdge; ink = C.accentInk; }
    if (s && s.kind === "good") { const a = (t - s.at) / 0.25; sc = a < 1 ? 1 + 0.12 * Math.sin(Math.PI * a) : 1; fill = C.good; ed = null; ink = C.white; }
    if (s && s.kind === "flip") { const a = (t - s.at) / 0.3; sy = Math.abs(Math.cos(Math.PI * Math.min(1, a))); if (a < 0.5) { fill = C.good; ed = null; ink = C.white; } }
    if (sy < 0.06) continue;                                  // edge-on in the middle of a flip
    ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc * sy);
    if (ed) { ctx.fillStyle = ed; rr(-size / 2, -size / 2 + edge, size, size, rad); ctx.fill(); }
    ctx.fillStyle = fill; rr(-size / 2, -size / 2, size, size, rad); ctx.fill();
    ctx.restore();
    letters.push([x, y, sc, sy, ink, letterAt(i, t)]);
  }
  // the traced lines, like the game's trail
  for (const e of live) {
    if (t >= e.good) continue;
    const pts = [];
    e.path.forEach((i, n) => { const reach = e.start + n * e.per; if (t >= reach) pts.push(center(i));
      else if (n > 0 && t > e.start + (n - 1) * e.per) { const a = (t - e.start - (n - 1) * e.per) / e.per, [x0, y0] = center(e.path[n - 1]), [x1, y1] = center(i); pts.push([x0 + (x1 - x0) * a, y0 + (y1 - y0) * a]); } });
    if (pts.length < 2) continue;
    ctx.save(); ctx.globalAlpha = 0.85; ctx.lineCap = ctx.lineJoin = "round"; ctx.lineWidth = P.CELL * 0.16;
    ctx.strokeStyle = t >= e.traced ? C.goodLine : C.brand;
    ctx.beginPath(); pts.forEach(([x, y], n) => n ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke(); ctx.restore();
  }
  // letters on top of the lines, as in the game
  ctx.font = "800 " + Math.round(P.CELL * 0.52) + "px Nunito"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  for (const [x, y, sc, sy, ink, l] of letters) { ctx.save(); ctx.translate(x, y); ctx.scale(sc, sc * sy); ctx.fillStyle = ink; ctx.fillText(l, 0, P.CELL * 0.035); ctx.restore(); }
  // "WORD +N" pills
  for (const e of P.events) {
    const a = (t - e.traced) / 0.7; if (a < 0 || a > 1) continue;
    const xs = e.path.map((i) => center(i)[0]), ys = e.path.map((i) => center(i)[1]);
    let x = (Math.min(...xs) + Math.max(...xs)) / 2, y = Math.min(...ys) - P.CELL * 0.55 - 40 * ease(a);
    const label = e.word + "  +" + e.pts;
    ctx.save(); ctx.font = "900 40px Nunito"; const w = ctx.measureText(label).width + 44, h = 66;
    x = Math.max(w / 2 + 12, Math.min(P.W - w / 2 - 12, x)); y = Math.max(h / 2 + 12, y);
    ctx.globalAlpha = a < 0.12 ? a / 0.12 : a > 0.75 ? (1 - a) / 0.25 : 1;
    const pop = a < 0.12 ? 0.8 + 0.2 * ease(a / 0.12) : 1; ctx.translate(x, y); ctx.scale(pop, pop);
    ctx.shadowColor = "rgba(16,48,59,.28)"; ctx.shadowBlur = 18; ctx.shadowOffsetY = 6;
    ctx.fillStyle = C.ink; rr(-w / 2, -h / 2, w, h, h / 2); ctx.fill(); ctx.shadowColor = "transparent";
    ctx.fillStyle = C.white; ctx.textAlign = "center"; ctx.textBaseline = "middle"; ctx.fillText(e.word, -ctx.measureText("  +" + e.pts).width / 2, 3);
    ctx.fillStyle = C.accent; ctx.fillText("+" + e.pts, (w - 44) / 2 - ctx.measureText("+" + e.pts).width / 2, 3);
    ctx.restore();
  }
}
window.frame = (t) => { draw(t); return document.getElementById("c").toDataURL("image/png"); };
</script></body></html>`;

(async () => {
  const out = path.resolve(process.argv[2]), previews = process.argv.slice(3).filter((a) => !a.startsWith("--")).map(Number);
  const b = await chromium.launch(); const p = await (await b.newContext({ viewport: { width: W, height: H } })).newPage();
  await p.setContent(html); await p.evaluate(() => document.fonts.ready); await p.evaluate(() => Promise.all([document.fonts.load("800 60px Nunito"), document.fonts.load("900 40px Nunito")]));
  if (previews.length) {
    for (const s of previews) { const d = await p.evaluate((s) => window.frame(s), s); fs.writeFileSync(out.replace(/\.mp4$/, "") + "-" + s + ".png", Buffer.from(d.split(",")[1], "base64")); }
    await b.close(); return;
  }
  const ff = spawn("ffmpeg", ["-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", String(FPS), "-c:v", "png", "-i", "-",
    "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-r", String(FPS), out], { stdio: ["pipe", "inherit", "inherit"] });
  const n = Math.round(DUR * FPS);
  for (let f = 0; f < n; f++) {
    const d = await p.evaluate((s) => window.frame(s), f / FPS);
    if (!ff.stdin.write(Buffer.from(d.split(",")[1], "base64"))) await new Promise((ok) => ff.stdin.once("drain", ok));
  }
  ff.stdin.end(); await new Promise((ok) => ff.on("close", ok)); await b.close();
  console.log(`words: ${events.map((e) => e.word).join(", ")} (${events.length}); ${DUR}s, ${n} frames → ${out}`);
})();
