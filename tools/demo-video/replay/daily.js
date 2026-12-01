// "New High Score" replay videos for Linx Daily: when a day's winning score beats every earlier day's, this replays
// the winner's words, in the order they played them, on that day's real board in the real game, and makes a vertical
// video (1080x1920): an intro card, the 60-second round, the result, and a closing card.
//
//   node replay/daily.js --list                 every game's winning score, with the new all-time highs marked
//   node replay/daily.js [game] [--mode=es]     make the video for that game (default: the latest finished game)
//
// Options: --out=file.mp4   --force (make it even if it isn't a new high)   --allow (even if a word is flagged as unsuitable)
//          --full (the round fills the screen instead of sitting in a phone on a gold background)
//
// Winning scores and words come from the live site (SITE_URL, default https://www.letterlinx.com). The round is
// filmed against a local copy of the game (BASE_URL, default http://localhost:3000; any database), as a guest, so
// nothing is saved anywhere. Each day's board is worked out from the game number, exactly as the game does, so the
// replay deals the same letters the winner saw; only the exact tiles of each word aren't stored, so where a word could
// be traced more than one way, the path chosen is one that keeps all of the winner's later words on the board.
// behind an HTTPS proxy, Node's fetch needs proxy support switched on: start again with it
if ((process.env.HTTPS_PROXY || process.env.https_proxy) && !process.env.NODE_USE_ENV_PROXY) {
  const r = require("child_process").spawnSync(process.execPath, process.argv.slice(1), { stdio: "inherit", env: { ...process.env, NODE_USE_ENV_PROXY: "1", NODE_NO_WARNINGS: "1" } });
  process.exit(r.status == null ? 1 : r.status);
}
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const M = require("../../../modes.js");

const args = process.argv.slice(2), opt = (k) => { const a = args.find((x) => x.startsWith("--" + k + "=")); return a && a.split("=").slice(1).join("="); };
const MODE = opt("mode") === "es" ? "es" : "classic", ES = MODE === "es";
const SITE = process.env.SITE_URL || "https://www.letterlinx.com", BASE = process.env.BASE_URL || "http://localhost:3000";
const COLS = 6, ROWS = 10, FPS = 30;
const T = ES
  ? { brand: "Letra Linx", game: "Linx Diario", high: "¡Nuevo récord!", watch: "¡Mira la partida!", num: "Juego", pts: "puntos", beat: "¿Puedes superarlo?", cta: "Juega gratis en LetterLinx.com/es", locale: "es" }
  : { brand: "LetterLinx", game: "Linx Daily", high: "New High Score", watch: "Watch the game!", num: "Game", pts: "points", beat: "Can you beat it?", cta: "Play free at LetterLinx.com", locale: "en-US" };
const dateOf = (n) => { const [y, m, d] = M.daily.start.split("-").map(Number); return new Date(Date.UTC(y, m - 1, d + (n - M.daily.first), 12)); };
const longDate = (n) => dateOf(n).toLocaleDateString(T.locale, { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" });

// --- the winners, from the live site ---
async function winner(n) {
  const r = await fetch(`${SITE}/api/leaderboard?mode=${MODE}&winner=${n}`); if (!r.ok) throw new Error("couldn't read game " + n + " (" + r.status + ")");
  const w = (await r.json()).winners || []; return w[0] || null;
}
async function history(upTo) {
  const out = [];
  for (let n = M.daily.first; n <= upTo; n++) { const w = await winner(n); out.push({ n, score: w ? w.score : 0, who: w ? w.screenName : "" }); }
  let best = 0; for (const x of out) { x.record = x.score > best && x.score > 0; best = Math.max(best, x.score); }
  return out;
}

// --- the board, worked out exactly as the game does it ---
function deal(n) {
  const streams = Array.from({ length: COLS }, (_, c) => { const next = M.letterStream(MODE, n, c), seq = []; for (let i = 0; i < 400; i++) seq.push(next()); return seq; });
  const pos = new Array(COLS).fill(0), letters = new Array(COLS * ROWS);
  for (let c = 0; c < COLS; c++) for (let r = 0; r < ROWS; r++) letters[r * COLS + c] = streams[c][pos[c]++];
  return { streams, pos, letters };
}
function collapse(st, used) {                                         // the game's collapse(): used tiles go, the rest fall, new letters drop in
  const letters = st.letters.slice(), pos = st.pos.slice(), byCol = new Map();
  for (const i of used) { const c = i % COLS; if (!byCol.has(c)) byCol.set(c, new Set()); byCol.get(c).add(Math.floor(i / COLS)); }
  for (const [c, gone] of byCol) {
    const keep = []; for (let r = 0; r < ROWS; r++) if (!gone.has(r)) keep.push(letters[r * COLS + c]);
    const n = gone.size, drawn = Array.from({ length: n }, () => st.streams[c][pos[c]++]);
    const col = [...drawn.map((_, j) => drawn[n - 1 - j]), ...keep];
    for (let r = 0; r < ROWS; r++) letters[r * COLS + c] = col[r];
  }
  return { streams: st.streams, pos, letters };
}
function paths(letters, word) {                                       // every way to trace the word on the board
  const W = word.toUpperCase(), out = [];
  const go = (p) => { if (p.length === W.length) { out.push(p.slice()); return; } const i = p[p.length - 1], r = Math.floor(i / COLS), c = i % COLS;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const nr = r + dr, nc = c + dc, j = nr * COLS + nc;
      if ((dr || dc) && nr >= 0 && nr < ROWS && nc >= 0 && nc < COLS && !p.includes(j) && letters[j] === W[p.length]) { p.push(j); go(p); p.pop(); } } };
  for (let i = 0; i < letters.length; i++) if (letters[i] === W[0]) go([i]);
  return out;
}
function plan(n, words) {                                             // a path for every word, in order, that keeps the later words possible
  let tries = 0;
  const solve = (st, k) => { if (k === words.length) return []; if (++tries > 200000) return null;
    for (const p of paths(st.letters, words[k])) { const rest = solve(collapse(st, p), k + 1); if (rest) return [{ word: words[k], path: p, board: st.letters }, ...rest]; }
    return null; };
  return solve(deal(n), 0);
}

// --- the cards ---
const font = (w) => "data:font/woff2;base64," + fs.readFileSync(require.resolve("@fontsource/nunito/files/nunito-latin-" + w + "-normal.woff2")).toString("base64");
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");
const card = (body) => `<!doctype html><html><head><style>
@font-face { font-family: Nunito; font-weight: 700; src: url(${font(700)}) format("woff2"); }
@font-face { font-family: Nunito; font-weight: 900; src: url(${font(900)}) format("woff2"); }
html, body { margin: 0; width: 1080px; height: 1920px; overflow: hidden; }
body { font-family: Nunito, sans-serif; color: #fff; background: radial-gradient(130% 110% at 50% 35%, #0C6B7A 0%, #0C6B7A 40%, #07434D 100%);
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; text-align: center; }
.a { opacity: 0; }
.mark { display: inline-grid; grid-template-columns: repeat(2, 78px); gap: 8px; }
.mark i { display: grid; place-items: center; width: 78px; height: 78px; border-radius: 20px; background: #FFBE2E; color: #2B1E00; font-style: normal; font-weight: 900; font-size: 48px; box-shadow: 0 6px 0 #99721C; }
.logo { display: flex; align-items: center; gap: 28px; font-weight: 900; font-size: 120px; margin-bottom: 40px; }
.h1 { font-weight: 900; font-size: 118px; line-height: 1; }
.h2 { font-weight: 900; font-size: 84px; color: #FFBE2E; }
.meta { font-weight: 700; font-size: 46px; color: #D6ECEF; }
.cta { margin-top: 60px; font-weight: 900; font-size: 60px; background: #FFBE2E; color: #2B1E00; padding: 24px 56px; border-radius: 30px; box-shadow: 0 9px 0 #99721C; }
.big { font-weight: 900; font-size: 260px; line-height: .9; color: #FFBE2E; }
</style></head><body>${body}<script>
(() => { const els = [...document.querySelectorAll("[data-in]")];
window.set = (t) => { for (const el of els) { const a = Math.min(1, Math.max(0, (t - +el.dataset.in) / .5)), e = 1 - Math.pow(1 - a, 3);
  el.style.opacity = e; el.style.transform = "translateY(" + (1 - e) * 30 + "px)"; } }; window.set(0); })();
</script></body></html>`;
const logo = (still) => `<div class="logo${still ? "" : " a"}"${still ? "" : ' data-in=".05"'}><span class="mark"><i>L</i><i>I</i><i>N</i><i>X</i></span>${esc(T.brand)}</div>`;
// the title card is still (no animation): it shows for 3 seconds, then fades into the game
const intro = (n, score) => card(`${logo(true)}<div class="h1">${esc(T.game)}</div><div class="h2">${esc(T.high)}</div><div class="big" style="font-size:220px">${score}</div>
  <div class="meta">${esc(T.num)} #${n} · ${esc(longDate(n))}</div><div class="cta">${esc(T.watch)}</div>`);
const outro = (n, score) => card(`${logo(false)}<div class="h2 a" data-in=".2">${esc(T.high)}</div><div class="big a" data-in=".4">${score}</div>
  <div class="meta a" data-in=".7">${esc(T.game)} #${n} · ${esc(longDate(n))}</div><div class="h1 a" data-in="1.2" style="font-size:96px;margin-top:40px">${esc(T.beat)}</div>
  <div class="cta a" data-in="1.6">${esc(T.cta)}</div>`);
const ff = (a) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...a]);
async function renderCard(p, html, secs, file, tmp) {
  const dir = fs.mkdtempSync(path.join(tmp, "card-")); await p.setContent(html); await p.evaluate(() => document.fonts.ready);
  for (let f = 0; f < secs * FPS; f++) { await p.evaluate((t) => window.set(t), f / FPS); await p.screenshot({ path: path.join(dir, String(f).padStart(5, "0") + ".png") }); }
  ff(["-framerate", String(FPS), "-i", path.join(dir, "%05d.png"), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", file]);
}

// --- the round in a phone, with gold all round it, so apps that crop or cover the edges (YouTube Shorts) don't cut the game ---
const PHONE = { w: 792, h: 1408, bezel: 18, r: 76 };                 // the screen, 9:16 like the recording, centred
PHONE.x = (1080 - PHONE.w) / 2; PHONE.y = (1920 - PHONE.h) / 2;
async function phoneFrame(p, round, file, tmp) {
  const { w, h, x, y, bezel: z, r } = PHONE;
  await p.setContent(`<body style="margin:0;width:1080px;height:1920px;background:radial-gradient(120% 90% at 50% 40%, #FFCB4F 0%, #FFBE2E 55%, #F0AA12 100%)">
    <div style="position:absolute;left:${x - z}px;top:${y - z}px;width:${w + 2 * z}px;height:${h + 2 * z}px;border-radius:${r + z}px;background:#111;
      box-shadow:0 0 0 4px #3a3a3a, 0 40px 80px rgba(80,50,0,.35)"></div>
    ${[[250, 70], [350, 120], [500, 120]].map(([t, hh], i) => `<div style="position:absolute;${i ? "left" : "right"}:${x - z - 9}px;top:${y + t}px;width:9px;height:${hh}px;border-radius:4px;background:#222"></div>`).join("")}
  </body>`);
  await p.screenshot({ path: path.join(tmp, "phone-bg.png") });
  await p.setContent(`<body style="margin:0;background:transparent"><div style="width:${w}px;height:${h}px;border-radius:${r}px;background:#fff"></div></body>`);
  await p.screenshot({ path: path.join(tmp, "phone-mask.png"), clip: { x: 0, y: 0, width: w, height: h }, omitBackground: true });
  const len = String(+execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", round]).toString());
  ff(["-loop", "1", "-t", len, "-i", path.join(tmp, "phone-bg.png"), "-i", round, "-loop", "1", "-t", len, "-i", path.join(tmp, "phone-mask.png"), "-filter_complex",
    `[1:v]scale=${w}:${h}:flags=lanczos,format=rgba[c];[2:v]format=rgba,alphaextract[m];[c][m]alphamerge[cm];[0:v][cm]overlay=${x}:${y}:shortest=1,fps=${FPS},format=yuv420p[v]`,
    "-map", "[v]", "-t", len, "-c:v", "libx264", "-preset", "medium", "-crf", "17", file]);
}

// --- filming the round ---
async function film(b, n, steps, file, tmp) {
  const ctx = await b.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, timezoneId: "UTC" });
  const page = await ctx.newPage();
  await page.clock.install({ time: dateOf(n) });                     // the game's calendar day decides its number, and so its letters
  await page.addInitScript((s) => localStorage.setItem("letterlinx.v1", JSON.stringify(s)), { tourSeen: true, variant: "daily", audio: false, theme: "light", mode: MODE });
  await page.goto(BASE + (ES ? "/es/" : "/")); const g = M.modes[MODE].dict.global;
  await page.waitForFunction((g) => window[g] && document.querySelector("#go"), g); await page.waitForTimeout(800);
  const frames = [], cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", async (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch (e) {} });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  const centre = (i) => page.evaluate((i) => { const r = document.querySelectorAll("#board .tile")[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i);
  const go = await page.evaluate(() => { const r = document.getElementById("go").getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
  await page.waitForTimeout(500); await page.mouse.click(...go); await page.waitForTimeout(700);
  // spread the words over about 55 seconds of the 60
  const start = Date.now(), budget = 54000 / steps.length;
  for (const [k, s] of steps.entries()) {
    const board = await page.$$eval("#board .tile span", (x) => x.map((e) => e.textContent));
    if (board.join("") !== s.board.join("")) throw new Error(`the board doesn't match the plan before ${s.word.toUpperCase()} (word ${k + 1})`);
    const per = Math.max(45, Math.min(140, (budget - 500) / (s.path.length + 1)));
    const pts = []; for (const i of s.path) pts.push(await centre(i));
    await page.mouse.move(...pts[0]); await page.mouse.down();
    for (const q of pts.slice(1)) { await page.mouse.move(...q, { steps: 4 }); await page.waitForTimeout(per); }
    await page.mouse.up();
    const wait = start + budget * (k + 1) - Date.now(); await page.waitForTimeout(Math.max(480, wait));   // the board refills after 420 ms
  }
  await page.waitForFunction(() => document.getElementById("boardwrap").hidden, null, { timeout: 70000 });   // time's up
  await page.waitForTimeout(2500);
  const final = await page.textContent("#finalScore");
  const stopAt = Date.now() / 1000; await cdp.send("Page.stopScreencast"); await ctx.close();
  const dir = fs.mkdtempSync(path.join(tmp, "round-")); let list = "ffconcat version 1.0\n";
  frames.forEach((f, i) => { const nm = String(i).padStart(5, "0") + ".jpg"; fs.writeFileSync(path.join(dir, nm), Buffer.from(f.data, "base64"));
    list += `file '${nm}'\nduration ${((frames[i + 1] ? frames[i + 1].t : Math.max(stopAt, f.t + .1)) - f.t).toFixed(4)}\n`; });
  list += `file '${String(frames.length - 1).padStart(5, "0")}.jpg'\n`; fs.writeFileSync(path.join(dir, "list.txt"), list);
  ff(["-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"), "-vf", "fps=30,scale=1080:1920:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "17", file]);
  return +final;
}

(async () => {
  const today = M.gameNumberUTC(Date.now()), latest = today - 1;
  if (args.includes("--list")) {
    for (const x of await history(latest)) console.log(`#${x.n}  ${String(x.score).padStart(4)}  ${x.who}${x.record ? "   ← new all-time high" : ""}`);
    return;
  }
  const n = +(args.find((a) => /^\d+$/.test(a)) || latest);
  if (n >= today) throw new Error(`game #${n} isn't finished yet; the latest finished game is #${latest}`);
  const h = await history(n), me = h[h.length - 1];
  if (!me.score) throw new Error(`nobody scored in game #${n}`);
  if (!me.record && !args.includes("--force")) {
    const best = Math.max(...h.slice(0, -1).map((x) => x.score));
    console.log(`Game #${n}'s winning score, ${me.score}, isn't a new all-time high (the record is ${best}), so there's no video. --force makes one anyway.`); process.exit(2);
  }
  const w = await winner(n), words = w.words;
  // words that shouldn't be in a video: the WordFinder blocklist (and words containing one of its longer entries), and a few more
  const BLOCK = require("../../../wordfinder-blocklist.js")[ES ? "es" : "en"].map((x) => x.toLowerCase());
  const EXTRA = new Set(["hooker", "hookers", "booger", "boogers", "damn", "hell", "sexy", "drug", "drugs", "kill", "kills", "dead", "heroin"]);
  const flagged = words.filter((x) => EXTRA.has(x) || BLOCK.some((b) => b.length >= 4 ? x.includes(b) : x === b));
  console.log(`Game #${n} (${longDate(n)}): ${w.score} points, ${words.length} words${me.record ? ", a new all-time high" : ""}.`);
  if (flagged.length && !args.includes("--allow")) { console.log(`Flagged as unsuitable for a video: ${flagged.join(", ")}. Check them; --allow makes the video anyway.`); process.exit(3); }
  const steps = plan(n, words);
  if (!steps) throw new Error("couldn't find a way to play these words in this order on this board");
  console.log("Planned a path for every word. Filming…");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "llx-replay-")), out = path.resolve(opt("out") || `daily-${MODE === "es" ? "es-" : ""}${n}.mp4`);
  const b = await chromium.launch(), round = path.join(tmp, "round.mp4");
  const final = await film(b, n, steps, round, tmp);
  if (final !== w.score) console.log(`Warning: the replay scored ${final}, not ${w.score}.`);
  const p = await (await b.newContext({ viewport: { width: 1080, height: 1920 } })).newPage();
  if (!args.includes("--full")) { const framed = path.join(tmp, "round-phone.mp4"); await phoneFrame(p, round, framed, tmp); fs.renameSync(framed, round); }
  await renderCard(p, intro(n, w.score), 3.4, path.join(tmp, "intro.mp4"), tmp); await renderCard(p, outro(n, w.score), 4.5, path.join(tmp, "outro.mp4"), tmp);
  await b.close();
  const d = (f) => +execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", f]).toString();
  const a = d(path.join(tmp, "intro.mp4")), r = d(round);
  ff(["-i", path.join(tmp, "intro.mp4"), "-i", round, "-i", path.join(tmp, "outro.mp4"), "-filter_complex",
    `[0:v][1:v]xfade=transition=fade:duration=0.4:offset=${(a - .4).toFixed(3)}[x];[x][2:v]xfade=transition=fade:duration=0.4:offset=${(a + r - .8).toFixed(3)},format=yuv420p[v]`,
    "-map", "[v]", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-movflags", "+faststart", out]);
  fs.rmSync(tmp, { recursive: true, force: true });
  console.log(`replay: game #${n}, ${words.length} words, ${final} points → ${out}`);
})().catch((e) => { console.error("Error: " + e.message); process.exit(1); });
