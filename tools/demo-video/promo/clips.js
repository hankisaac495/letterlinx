// Records the real-gameplay clips for the promo video (tools/demo-video/promo/), 1080x1920 at 30 fps each.
//
//   node promo/clips.js [name ...] [--lang=es]   (from tools/demo-video; no names = all clips; --lang=es films Letra Linx)
//
// Needs the game running locally against a database with the demo players from tools/learn-shots/leaderboards.js
// (BASE_URL, default http://localhost:3201), because the leaderboard clip signs in as the demo player WordNerd.
// Clips are saved in promo/clips/ (not in Git). Filmed in real time, so each take differs a little.
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const W = require("wordlist-english");

const BASE = process.env.BASE_URL || "http://localhost:3201", OUT = path.join(__dirname, "clips");
const SAMPLES = require("../../../api/_wf_samples.js");
const BLOCK = require("../../../wordfinder-blocklist.js").en.map((w) => w.toLowerCase());
const SKIP = new Set(["heroin", "drug", "drugs", "kill", "kills", "dead", "die", "died", "dies", "damn", "hell", "sexy", "gun", "guns", "beer", "wine", "pantie", "death", "blood", "bloody"]);
const LANG = (process.argv.find((a) => a.startsWith("--lang=")) || "--lang=en").split("=")[1];      // en, or es for Letra Linx
const COMMON_EN = [...W["english/10"], ...W["english/20"]].filter((x) => /^[a-z]{4,7}$/.test(x) && !SKIP.has(x) && !BLOCK.some((b) => b.length >= 3 ? x.includes(b) : x === b));
// everyday Spanish words (no accents, as the game uses; Ñ kept); only those in the game's dictionary get played
const COMMON_ES = ("casa casas perro perros gato gatos mesa mesas silla libro libros agua fuego tierra cielo luna mundo ciudad pueblo calle " +
  "camino puerta ventana campo monte playa arena piedra arbol flor flores hoja rama fruta pera limon naranja fresa leche queso carne pollo arroz " +
  "sopa azucar cafe mano manos cara boca nariz pelo dedo brazo pierna padre madre hijo hija amigo amiga nombre tiempo noche tarde semana hora " +
  "verde rojo azul negro blanco grande bueno nuevo viejo joven alto bajo largo corto feliz rapido lento fuerte claro oscuro frio calor bonito lindo " +
  "comer beber jugar leer cantar bailar correr saltar nadar mirar hablar pensar sentir vivir amar querer poder saber tener hacer decir venir salir " +
  "entrar abrir cerrar ganar perder buscar contar sumar letra letras palabra juego juegos tablero reloj punto puntos premio premios reto retos tema " +
  "temas pista pistas mente idea ideas color numero lago isla pais tren coche barco avion nube nubes lluvia nieve viento plata mapa carta papel lapiz " +
  "clase escuela nota notas dato sonido musica canto cuento risa vida salud fiesta regalo caja cama plato vaso taza olla horno llave lado centro norte " +
  "rato total final inicio parte grupo equipo lobo toro vaca cerdo oveja cabra burro raton conejo pato gallo leon tigre mono zorro rana ranas nido " +
  "nino nina ninos sueño sueños montaña baño señor señal pequeño año años dueño otoño mañana diente dientes gente tarea trabajo dinero precio " +
  "camisa zapato sombrero ropa verano invierno arena orilla barrio parque jardin cocina sala techo pared suelo piso mundo tienda mercado").split(" ");
const ESBLOCK = require("../../../wordfinder-blocklist.js").es.map((w) => w.toLowerCase());
const COMMON = LANG === "es" ? [...new Set(COMMON_ES)].filter((x) => /^[a-zñ]{4,7}$/.test(x) && !ESBLOCK.some((b) => b.length >= 3 ? x.includes(b) : x === b)) : COMMON_EN;
const DICT_GLOBAL = LANG === "es" ? "LLX_WORDS_ES" : "LLX_WORDS", PRE = LANG === "es" ? "/es" : "";

// a finger marker that follows the pointer, as in the other recorded clips
const FINGER = `addEventListener("DOMContentLoaded", () => {
  const f = document.createElement("div");
  f.style.cssText = "position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;z-index:99999;pointer-events:none;" +
    "background:rgba(255,255,255,.55);border:3px solid rgba(16,48,59,.75);box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:0;transition:opacity .25s, transform .1s;";
  document.body.appendChild(f);
  const mv = (e) => { f.style.left = e.clientX + "px"; f.style.top = e.clientY + "px"; };
  document.addEventListener("pointermove", mv, true);
  document.addEventListener("pointerdown", (e) => { mv(e); f.style.transform = "scale(.78)"; f.style.background = "rgba(255,255,255,.8)"; }, true);
  document.addEventListener("pointerup", () => { f.style.transform = ""; f.style.background = "rgba(255,255,255,.55)"; }, true);
  window.__finger = (on) => { f.style.opacity = on ? "1" : "0"; };
});`;

// common words on the board, with their tile paths
const finder = ([common, busy, dict]) => {
  const C = 6, R = 10, L = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent.toLowerCase());
  const D = new Set(window[dict].split("|")), words = new Set(common.filter((w) => D.has(w))), pre = new Set();
  for (const w of words) for (let i = 1; i <= w.length; i++) pre.add(w.slice(0, i));
  const adj = (i) => { const o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const r = Math.floor(i / C) + dr, c = i % C + dc; if ((dr || dc) && r >= 0 && r < R && c >= 0 && c < C) o.push(r * C + c); } return o; };
  const found = new Map();
  const go = (p, s) => { if (!pre.has(s)) return; if (s.length >= 4 && words.has(s) && !found.has(s)) found.set(s, p.slice());
    if (s.length >= 7) return; for (const n of adj(p[p.length - 1])) if (!p.includes(n) && !busy.includes(n)) { p.push(n); go(p, s + L[n]); p.pop(); } };
  for (let i = 0; i < C * R; i++) if (!busy.includes(i)) go([i], L[i]);
  return [...found.entries()].map(([w, p]) => ({ w, p }));
};

async function film(b, name, variant, script, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 432, height: 768 }, deviceScaleFactor: 2.5, colorScheme: opts.theme || "light" });
  await ctx.addInitScript((s) => localStorage.setItem("letterlinx.v1", JSON.stringify(s)), { tourSeen: true, variant, audio: false, theme: opts.theme || "light", ...(LANG === "es" ? { mode: "es" } : {}) });
  await ctx.addInitScript(FINGER);
  if (opts.copyShare) { await ctx.grantPermissions(["clipboard-read", "clipboard-write"], { origin: BASE });
    await ctx.addInitScript(() => { Object.defineProperty(Navigator.prototype, "share", { value: undefined, configurable: true }); }); }
  const page = await ctx.newPage();
  if (opts.date) await page.clock.install({ time: new Date(opts.date) });   // the game's day (and so its number and letters) follows the device's date
  if (opts.signIn) {
    await page.goto(BASE + PRE + "/");
    await page.evaluate((a) => fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "login", ...a }) }), opts.signIn);
  }
  await page.goto(BASE + PRE + (opts.path || "/")); await page.waitForFunction((g) => window[g] && document.querySelector("#go"), DICT_GLOBAL); await page.waitForTimeout(900);
  let pos = [300, 560];
  const h = {
    page, wait: (ms) => page.waitForTimeout(ms),
    centre: (i) => page.evaluate((i) => { const r = document.querySelectorAll("#board .tile")[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i),
    at: (sel) => page.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel),
    glide: async (x, y, ms) => { const n = Math.max(1, Math.round(ms / 16)), [x0, y0] = pos;
      for (let k = 1; k <= n; k++) { const e = k / n, s = e < .5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2; await page.mouse.move(x0 + (x - x0) * s, y0 + (y - y0) * s); await page.waitForTimeout(16); }
      pos = [x, y]; },
    tap: async (x, y) => { await h.glide(x, y, 380); await page.mouse.down(); await page.waitForTimeout(110); await page.mouse.up(); },
    finger: (on) => page.evaluate((on) => window.__finger(on), on),
    // trace one word along its tiles (per: ms per letter)
    trace: async (tiles, per) => { const pts = []; for (const i of tiles) pts.push(await h.centre(i));
      await h.glide(pts[0][0], pts[0][1], 260); await page.mouse.down(); await page.waitForTimeout(60);
      for (const q of pts.slice(1)) await h.glide(q[0], q[1], per); await page.waitForTimeout(70); await page.mouse.up(); },
    words: (busy = []) => page.evaluate(finder, [COMMON, busy, DICT_GLOBAL]),
    // tap the first visible element matching a selector
    press: async (sel) => { const el = await page.waitForSelector(sel, { state: "visible" }); const r = await el.boundingBox(); await h.tap(r.x + r.width / 2, r.y + r.height / 2); },
    // play up to n words, longest first (only those passing ok), at the given pace
    play: async (n, per = 110, ok = () => true, played = []) => {
      for (let k = 0; k < n; k++) { const w = (await h.words()).filter((x) => !played.includes(x.w) && ok(x.w)).sort((a, b) => b.w.length - a.w.length)[0];
        if (!w) break; played.push(w.w); await h.trace(w.p, per); await h.wait(560); }
      return played; },
    // move the clock forward (ms), as if that much of the round had passed
    skip: (ms) => page.clock.fastForward(ms),
  };
  // record: screencast frames with their timestamps
  const frames = [], cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", async (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch (e) {} });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  await page.waitForTimeout(300);
  let markT = null; h.mark = async () => { markT = Date.now() / 1000; };    // notes where the useful part of a clip starts
  const note = await script(h);
  const stopAt = Date.now() / 1000; await page.waitForTimeout(100);
  await cdp.send("Page.stopScreencast"); await ctx.close();
  // encode: each frame shown for as long as it really was, at a steady 30 fps
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llx-clip-"));
  let list = "ffconcat version 1.0\n";
  frames.forEach((f, i) => { const n = String(i).padStart(5, "0") + ".jpg"; fs.writeFileSync(path.join(dir, n), Buffer.from(f.data, "base64"));
    list += `file '${n}'\nduration ${((frames[i + 1] ? frames[i + 1].t : Math.max(stopAt, f.t + 0.1)) - f.t).toFixed(4)}\n`; });
  list += `file '${String(frames.length - 1).padStart(5, "0")}.jpg'\n`;
  fs.writeFileSync(path.join(dir, "list.txt"), list);
  const out = path.join(OUT, name + ".mp4");
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"),
    "-vf", "fps=30,scale=1080:1920:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "16", out]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`${name}: ${(stopAt - frames[0].t).toFixed(1)}s${markT ? ` (mark at ${(markT - frames[0].t).toFixed(2)}s)` : ""} ${note || ""}`);
}

// the clips, in the order the video uses them
const CLIPS = {
  // the hook: words found fast in Brain Booster
  "booster-fast": ["booster", async (h) => {
    await h.finger(true); await h.wait(500);
    await h.tap(...(await h.at("#go"))); await h.wait(700); const played = [];
    for (let k = 0; k < 6; k++) { const w = (await h.words()).filter((x) => !played.includes(x.w) && x.w.length >= 5).sort((a, b) => b.w.length - a.w.length)[0];
      if (!w) break; played.push(w.w); await h.trace(w.p, 70); await h.wait(480); }
    return played.join(", ");
  }],
  // Linx Daily: words in any direction, the score climbing
  "daily": ["daily", async (h) => {
    await h.finger(true); await h.wait(500);
    await h.tap(...(await h.at("#go"))); await h.wait(900); const played = [];
    for (let k = 0; k < 5; k++) {
      const all = (await h.words()).filter((x) => !played.includes(x.w) && x.w.length >= 4);
      // favour words whose path turns or goes diagonally, to show "any direction"
      const bent = (p) => p.slice(1).filter((t, i) => Math.abs((t % 6) - (p[i] % 6)) === 1 && Math.abs(Math.floor(t / 6) - Math.floor(p[i] / 6)) === 1).length;
      const w = all.sort((a, b) => (bent(b.p) + b.w.length) - (bent(a.p) + a.w.length))[0]; if (!w) break;
      played.push(w.w); await h.trace(w.p, 120); await h.wait(650);
    }
    return played.join(", ");
  }],
  // Brain Booster: the start screen with This Month's Prize, then a fresh board
  "booster-prize": ["booster", async (h) => {
    await h.finger(true); await h.wait(1600);
    const [px, py] = await h.at("#goPrize"); await h.glide(px, py, 500); await h.wait(900);
    await h.tap(...(await h.at("#go"))); await h.wait(800); const played = [];
    for (let k = 0; k < 2; k++) { const w = (await h.words()).filter((x) => x.w.length >= 5 && !played.includes(x.w)).sort((a, b) => b.w.length - a.w.length)[0];
      if (!w) break; played.push(w.w); await h.trace(w.p, 90); await h.wait(550); }
    return played.join(", ");
  }],
  // Linx WordFinder: the topic, two words found, a hint
  "wordfinder": ["wordfinder", async (h) => {
    await h.finger(true); await h.wait(1500);
    await h.tap(...(await h.at("#go"))); await h.wait(1600);
    const all = SAMPLES.flatMap((s) => s[LANG === "es" ? "es" : "en"].words.map((x) => x.word));
    const paths = await h.page.evaluate((all) => { const g = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent);
      return all.map((x) => window.LLX_WF.findPath(g, window.LLX_WF.normalizeWord(x).key)).filter(Boolean); }, all);
    for (const p of paths.slice(0, 2)) { await h.trace(p, 140); await h.wait(800); }
    await h.tap(...(await h.at("#wfHintBtn"))); await h.wait(2600);
    return paths.length + " words on the board";
  }, { path: "/wordfinder/" }],
  // the leaderboards: today's top 10, Yesterday's Winners, a reaction sent
  "leaderboard": ["daily", async (h) => {
    await h.finger(true);
    await h.tap(...(await h.at('nav button[data-go="leaderboard"]'))); await h.wait(1500);
    await h.page.evaluate(() => { const el = document.querySelector("#lbTabs"); el.scrollIntoView({ block: "start" }); });
    await h.wait(1300);
    for (let k = 0; k < 14; k++) { await h.page.mouse.wheel(0, 40); await h.wait(40); }
    await h.wait(900);
    const name = await h.page.$('#players button.namebtn:text-is("QuickFox")');
    const r = await name.boundingBox(); await h.tap(r.x + r.width / 2, r.y + r.height / 2); await h.wait(1100);
    const g = await (await h.page.$("#reactGrid button >> nth=0")).boundingBox();      // the first reaction: Great game! / ¡Genial!
    await h.tap(g.x + g.width / 2, g.y + g.height / 2); await h.wait(1700);
  }, { signIn: { email: "wordnerd@demo.test", password: "demo-password-1" } }],
};

// --- clips for the "Linx Daily" guide video (promo/scenes-guide-daily.json) ---
// Filmed on Nov 30, 2026 (game #115): the demo database has that day's leaderboard and the day before's winners.
const GUIDE_DAY = "2026-11-30T15:00:00Z", WORDNERD = { email: "wordnerd@demo.test", password: "demo-password-1" };
const SEEN = ["clothed", "renamed", "deleted"], fresh = (min) => (w) => w.length >= min && !SEEN.includes(w);
const toResults = async (h) => { await h.skip(61000); await h.page.waitForSelector("#again", { state: "visible", timeout: 15000 }); };
Object.assign(CLIPS, {
  // the Games tab: tap Games, the three cards, choose Linx Daily
  "guide-games": ["booster", async (h) => {
    await h.finger(true); await h.wait(3000);
    await h.press('nav button[data-go="games"]'); await h.wait(3000);
    await h.press(`#variantList button.variant:has(.vname:text-is("${LANG === "es" ? "Linx Diario" : "Linx Daily"}"))`); await h.wait(2600);
  }, { date: GUIDE_DAY }],
  // the board: GO, then words in any direction
  "guide-play": ["daily", async (h) => {
    await h.finger(true); await h.wait(900);
    await h.press("#go"); await h.wait(900);
    return (await h.play(4, 120, fresh(4))).join(", ");
  }, { date: GUIDE_DAY }],
  // Settings: theme light/dark, the languages, audio on/off, then back to Play
  "guide-settings": ["daily", async (h) => {
    await h.finger(true); await h.wait(2600);
    await h.press('nav button[data-go="settings"]'); await h.wait(1300);
    await h.press('#themeSeg button[data-v="dark"]'); await h.wait(1300);
    await h.press('#themeSeg button[data-v="light"]'); await h.wait(500);
    const langs = await h.page.$$("#s-settings .langSeg button");
    for (const b of langs) { const r = await b.boundingBox(); await h.glide(r.x + r.width / 2, r.y + r.height / 2, 450); await h.wait(450); }
    await h.press('#audioSeg button[data-v="on"]'); await h.wait(700);
    await h.press('#audioSeg button[data-v="off"]'); await h.wait(900);
    await h.press('nav button[data-go="game"]'); await h.wait(1800);
  }, { date: GUIDE_DAY }],
  // the day's numbered game, GO, and new letters dropping into the gaps
  "guide-number": ["daily", async (h) => {
    await h.finger(true); await h.wait(500);
    const [x, y] = await h.at("#goTitle"); await h.glide(x, y + 30, 600); await h.wait(1700);
    await h.press("#go"); await h.wait(800);
    return (await h.play(3, 130, (w) => fresh(4)(w) && w.length <= 5)).join(", ");
  }, { date: GUIDE_DAY }],
  // a round's results, then Play Again
  "guide-again": ["daily", async (h) => {
    await h.finger(true); await h.press("#go"); await h.wait(600);
    const played = await h.play(3, 70, (w) => w.length >= (LANG === "es" ? 4 : 5));
    await h.finger(false); await toResults(h); await h.wait(300); await h.finger(true);
    await h.mark(); await h.wait(2200);
    await h.press("#again"); await h.wait(2000);
    return played.join(", ");
  }, { date: GUIDE_DAY, signIn: WORDNERD }],
  // open with the longest word on the board
  "guide-long": ["daily", async (h) => {
    await h.finger(true); await h.wait(700);
    await h.press("#go"); await h.wait(1300);
    const w = (await h.words()).sort((a, b) => b.w.length - a.w.length)[0];
    await h.trace(w.p, 230); await h.wait(1400);
    return w.w;
  }, { date: GUIDE_DAY }],
  // a word with a scoring ending, then the red clock and quick short words
  "guide-endings": ["daily", async (h) => {
    await h.finger(true); await h.wait(500);
    await h.press("#go"); await h.wait(700);
    const played = await h.play(1, 150, (w) => (LANG === "es" || /(ing|est|ed|er)$/.test(w)) && fresh(5)(w));
    await h.wait(700); await h.finger(false); await h.skip(47500); await h.wait(500); await h.finger(true);
    await h.mark();
    await h.play(5, 60, (w) => w.length <= 5, played);
    return played.join(", ");
  }, { date: GUIDE_DAY }],
  // Leaderboard > Daily: today's top 10, then Yesterday's Winners and a winner's words
  "guide-leaderboard": ["daily", async (h) => {
    await h.finger(true); await h.wait(400);
    await h.press('nav button[data-go="leaderboard"]'); await h.wait(1500);
    await h.page.waitForSelector("#lbWins button.winbtn", { state: "attached" });
    await h.glide(300, 420, 400); await h.wait(200);
    for (let k = 0; k < 60; k++) { const done = await h.page.evaluate(() => document.getElementById("lbWinBox").getBoundingClientRect().top < 200);
      if (done) break; await h.page.mouse.wheel(0, 40); await h.wait(35); }
    await h.wait(700);
    await h.press("#lbWins button.winbtn"); await h.wait(2400);
  }, { date: GUIDE_DAY, signIn: WORDNERD }],
  // the results screen's Share button
  "guide-share": ["daily", async (h) => {
    await h.finger(true); await h.press("#go"); await h.wait(600);
    await h.play(2, 70, (w) => w.length >= (LANG === "es" ? 4 : 5));
    await h.finger(false); await toResults(h); await h.wait(300); await h.finger(true);
    await h.mark(); await h.wait(1300);
    await h.press("#shareBtn"); await h.wait(2200);
  }, { date: GUIDE_DAY, signIn: WORDNERD, copyShare: true }],
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const want = process.argv.slice(2).filter((a) => !a.startsWith("--")), theme = (process.argv.find((a) => a.startsWith("--theme=")) || "").split("=")[1];
  const b = await chromium.launch();
  for (const [name, [variant, script, opts]] of Object.entries(CLIPS)) {
    if (want.length && !want.includes(name)) continue;
    await film(b, name + (LANG === "es" ? "-es" : "") + (theme ? "-" + theme : ""), variant, script, { ...(opts || {}), theme });
  }
  await b.close();
})().catch((e) => { console.error(e); process.exit(1); });
