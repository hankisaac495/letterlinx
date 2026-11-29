// Films the end of a real Brain Booster round: rapid words as the clock counts down from 0:06, then the results.
//
//   node countdown.js <seed> [--out=name.mp4] [--start=75] [--maxlen=6] [--skip=word,word] [--guest]
//
//   --start=75   build up about this score before filming (default: 16 words, usually 200-300 points)
//   --maxlen=6   longest word played on camera (default 8); with --start, sets roughly where the score ends
//
// The game must be running locally (repo root: npm run dev). The round plays in real time: the first ~50 seconds
// build up a score off camera, filming starts at about 0:07, and the finger plays
// words as fast as it can until time runs out. Signs in a local demo account first so the results screen shows
// no sign-in prompt (--guest to film as a signed-out player). Output: out/ (not in Git), 1080x1920, 30 fps.
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");
const W = require("wordlist-english");

const args = process.argv.slice(2), seed = +args[0];
const opt = (k, d) => { const a = args.find((x) => x.startsWith("--" + k + "=")); return a ? a.split("=")[1] : d; };
const BASE = process.env.BASE_URL || "http://localhost:3000";
// common English words only, minus anything unsuitable (the WordFinder blocklist, words containing one, and a few more)
const BLOCK = require("../../wordfinder-blocklist.js").en.map((w) => w.toLowerCase());
const SKIP = new Set(["pantie", "panties", "mads", "geed", "teed", "damn", "damned", "hell", "sexy", "sexes", "drug", "drugs", "kill", "kills", "dead", "died", "dies", "gun", "guns", ...opt("skip", "").split(",").filter(Boolean)]);
const COMMON = [...W["english/10"], ...W["english/20"], ...W["english/35"]].filter((x) => /^[a-z]{4,8}$/.test(x) && !SKIP.has(x) &&
  !BLOCK.some((b) => b.length >= 3 ? x.includes(b) : x === b));

const init = (seed) => `
  (() => { let a = ${seed} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();
  if (!localStorage.getItem("letterlinx.v1")) localStorage.setItem("letterlinx.v1", JSON.stringify({ tourSeen: true, variant: "booster", audio: false, theme: "light" }));
  addEventListener("DOMContentLoaded", () => {
    const f = document.createElement("div");
    f.style.cssText = "position:fixed;left:0;top:0;width:46px;height:46px;margin:-23px 0 0 -23px;border-radius:50%;z-index:99999;pointer-events:none;" +
      "background:rgba(255,255,255,.55);border:3px solid rgba(16,48,59,.75);box-shadow:0 4px 14px rgba(0,0,0,.25);opacity:0;transition:opacity .25s, transform .1s;";
    document.body.appendChild(f);
    const mv = (e) => { f.style.left = e.clientX + "px"; f.style.top = e.clientY + "px"; };
    document.addEventListener("pointermove", mv, true);
    document.addEventListener("pointerdown", (e) => { mv(e); f.style.transform = "scale(.78)"; f.style.background = "rgba(255,255,255,.8)"; }, true);
    document.addEventListener("pointerup", () => { f.style.transform = ""; f.style.background = "rgba(255,255,255,.55)"; }, true);
    window.__finger = (on) => { f.style.opacity = on ? "1" : "0"; };
    // when time's up: no finger, and a drag still in progress doesn't highlight text on the results
    const over = () => { const bw = document.getElementById("boardwrap"); return bw && bw.hidden; };
    setInterval(() => { if (over()) { f.style.opacity = "0"; getSelection().removeAllRanges(); } }, 10);
    document.addEventListener("selectstart", (e) => { if (over()) e.preventDefault(); }, true);
  });`;

// every common word on the board that the game accepts and hasn't been played yet, with its tile path
// `busy`: the last word's tiles and everything above them, which drop when the board refills, so they're not used yet
const finder = ([common, played, busy]) => {
  const C = 6, R = 10, L = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent.toLowerCase());
  const D = new Set(window.LLX_WORDS.split("|")), words = new Set(common.filter((w) => D.has(w) && !played.includes(w))), pre = new Set();
  for (const w of words) for (let i = 1; i <= w.length; i++) pre.add(w.slice(0, i));
  const adj = (i) => { const o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const r = Math.floor(i / C) + dr, c = i % C + dc; if ((dr || dc) && r >= 0 && r < R && c >= 0 && c < C) o.push(r * C + c); } return o; };
  const found = new Map();
  const go = (p, s) => { if (!pre.has(s)) return; if (s.length >= 4 && words.has(s) && !found.has(s)) found.set(s, p.slice());
    if (s.length >= 8) return; for (const n of adj(p[p.length - 1])) if (!p.includes(n) && !busy.includes(n)) { p.push(n); go(p, s + L[n]); p.pop(); } };
  for (let i = 0; i < C * R; i++) if (!busy.includes(i)) go([i], L[i]);
  return [...found.entries()].map(([w, p]) => ({ w, p }));
};

(async () => {
  if (!Number.isFinite(seed)) { console.log("usage: node countdown.js <seed> [--out=name.mp4] [--start=75] [--maxlen=6] [--skip=word,word] [--guest]"); process.exit(1); }
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 360, height: 640 }, deviceScaleFactor: 3 });   // 1080x1920 frames
  const page = await ctx.newPage();
  await page.addInitScript(init(seed));
  await page.goto(BASE + "/");
  await page.waitForFunction(() => window.LLX_WORDS && document.querySelector("#go"));
  if (!args.includes("--guest")) {
    const acct = { email: "demo-video@letterlinx.test", password: "demo-video-1", screenName: "DemoPlayer" };
    await page.evaluate(async (a) => { const post = (b) => fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
      // a fresh account every take, so the results show this round as the best score, not an earlier take's
      if ((await post({ action: "login", ...a })).status === 200) await fetch("/api/me", { method: "DELETE" });
      await post({ action: "register", ...a }); }, acct);
    await page.reload(); await page.waitForFunction(() => window.LLX_WORDS && document.querySelector("#go"));
  }
  await page.waitForTimeout(600);
  const centre = (i) => page.evaluate((i) => { const r = document.querySelectorAll("#board .tile")[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i);
  const left = () => page.evaluate(() => { const [m, s] = document.getElementById("time").textContent.split(":").map(Number); return m * 60 + s; });
  let pos = [300, 600];
  const glide = async (x, y, ms) => { const n = Math.max(1, Math.round(ms / 16)), [x0, y0] = pos;
    for (let k = 1; k <= n; k++) { const e = k / n, s = e < .5 ? 2 * e * e : 1 - Math.pow(-2 * e + 2, 2) / 2; await page.mouse.move(x0 + (x - x0) * s, y0 + (y - y0) * s); await page.waitForTimeout(16); }
    pos = [x, y]; };
  const played = []; let busy = [];
  const above = (p) => { const out = new Set(p); for (const i of p) for (let j = i - 6; j >= 0; j -= 6) out.add(j); return [...out]; };
  // one word: shortish words keep the pace up; now and then a longer one for the bigger score
  const MAXLEN = +opt("maxlen", 8);
  async function playWord(fast, longer, cap = MAXLEN) {
    const all = (await page.evaluate(finder, [COMMON, played, busy])).filter((x) => x.w.length <= cap);
    const fit = all.filter((x) => longer ? x.w.length >= Math.min(6, cap) : x.w.length <= Math.min(6, cap)).sort((a, b) => longer ? b.w.length - a.w.length : a.w.length - b.w.length);
    const pick = fit[0] || all[0]; if (!pick) return null;
    played.push(pick.w);
    const pts = []; for (const i of pick.p) pts.push(await centre(i));
    await glide(pts[0][0], pts[0][1], fast ? 150 : 200);
    await page.mouse.down(); await page.waitForTimeout(fast ? 35 : 40);
    for (const q of pts.slice(1)) await glide(q[0], q[1], fast ? 65 : 70);
    await page.waitForTimeout(fast ? 45 : 50); await page.mouse.up();
    const mine = above(pick.p), at = Date.now(); busy = mine;
    setTimeout(() => { if (busy === mine) busy = []; }, 520);          // the board has refilled (the game waits 420 ms)
    return pick.w;
  }

  // start the round and build up a score off camera
  await page.click("#go"); await page.waitForTimeout(900);
  const start = opt("start") ? +opt("start") : null, score = async () => +(await page.textContent("#score"));
  if (start == null) for (let k = 0; k < 16 && (await left()) > 12; k++) { await playWord(false, k % 2 === 1); await page.waitForTimeout(250); }
  else while ((await left()) > 12) {                                 // up to about --start: 4-letter words (5 points) for the last stretch
    const need = start - (await score()); if (need < 3) break;
    await playWord(false, need >= 30, need >= 30 ? 6 : need >= 13 ? 5 : 4); await page.waitForTimeout(250);
  }
  pos = [250, 560]; await page.mouse.move(...pos);
  await page.waitForFunction(() => document.getElementById("time").textContent === "0:07", null, { timeout: 70000, polling: 20 });
  await page.waitForTimeout(600);                                    // film from about 0:06.4: 0:07 shows briefly, then 0:06

  const frames = [], cdp = await ctx.newCDPSession(page);
  cdp.on("Page.screencastFrame", async (f) => { frames.push({ t: f.metadata.timestamp, data: f.data }); try { await cdp.send("Page.screencastFrameAck", { sessionId: f.sessionId }); } catch (e) {} });
  await cdp.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: 1080, maxHeight: 1920, everyNthFrame: 1 });
  const scoreAt = await page.textContent("#score");
  await page.evaluate(() => window.__finger(true));
  const filmed = [];
  for (let k = 0; ; k++) {
    if (await page.evaluate(() => document.getElementById("boardwrap").hidden)) break;      // time's up
    const w = await playWord(true, k % 3 === 2); if (!w) break; filmed.push(w);
    await page.waitForTimeout(90);
  }
  await page.mouse.up().catch(() => {});
  await page.waitForFunction(() => document.getElementById("boardwrap").hidden, null, { timeout: 10000 });
  await page.evaluate(() => window.__finger(false));
  await page.waitForTimeout(2600);                                   // hold on the results
  const stopAt = Date.now() / 1000;                                  // the screen doesn't change at the end: hold the last frame until here
  await cdp.send("Page.stopScreencast");
  const final = await page.textContent("#finalScore");
  await b.close();

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "llx-frames-"));
  let list = "ffconcat version 1.0\n";
  frames.forEach((f, i) => { const name = String(i).padStart(5, "0") + ".jpg"; fs.writeFileSync(path.join(dir, name), Buffer.from(f.data, "base64"));
    list += `file '${name}'\nduration ${((frames[i + 1] ? frames[i + 1].t : Math.max(stopAt, f.t + 0.5)) - f.t).toFixed(4)}\n`; });
  list += `file '${String(frames.length - 1).padStart(5, "0")}.jpg'\n`;
  fs.writeFileSync(path.join(dir, "list.txt"), list);
  const out = path.resolve(__dirname, "out", opt("out", "countdown-seed-" + seed + ".mp4"));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  execFileSync("ffmpeg", ["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", path.join(dir, "list.txt"),
    "-vf", "fps=30,scale=1080:1920:flags=lanczos,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-movflags", "+faststart", out]);
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(`seed ${seed}: score ${scoreAt} at 0:07 → ${final}; filmed words: ${filmed.join(", ")}; before: ${played.slice(0, played.length - filmed.length).join(", ")}; ${(frames.at(-1).t - frames[0].t).toFixed(1)}s, ${frames.length} frames → ${out}`);
})();
