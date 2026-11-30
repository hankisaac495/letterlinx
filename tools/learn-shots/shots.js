// Takes the screenshots used in the Learn guides (learn/img/), from the game running locally.
//   npm run dev   (in the repository root, in another terminal)
//   node tools/learn-shots/shots.js
// Plays a seeded Brain Booster round, but the board can still differ between runs, so check the pictures and their
// captions in content/learn/ afterwards (how-to-play.md and scoring.md mention the words shown).
// Uses the common-words list from tools/demo-video (run npm install there once).
const { chromium } = require("playwright");
const path = require("path");
const W = require("../demo-video/node_modules/wordlist-english");
const SAMPLES = require("../../api/_wf_samples.js");
const BASE = process.env.BASE_URL || "http://localhost:3000", OUT = path.join(__dirname, "../../learn/img");
// common words only, minus anything unsuitable for a family site (the WordFinder blocklist and a few more)
const BLOCK = require("../../wordfinder-blocklist.js").en.map((w) => w.toLowerCase());
const SKIP = new Set(["heroin", "heroine", "drug", "drugs", "kill", "dead", "die", "dies", "died", "damn", "hell", "sex", "sexy", "gun", "guns", "beer", "wine"]);
const COMMON = [...W["english/10"], ...W["english/20"]].filter((x) => /^[a-z]{3,7}$/.test(x) && !SKIP.has(x) && !BLOCK.some((b) => b.length >= 3 ? x.includes(b) : x === b));
const seedScript = (seed) => `(() => { let a = ${seed} >>> 0; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; })();`;

const finder = (common) => {   // common words on the board, with their tile paths
  const C = 6, R = 10, L = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent.toLowerCase());
  const D = new Set(window.LLX_WORDS.split("|")), words = new Set(common.filter((w) => D.has(w))), pre = new Set();
  for (const w of words) for (let i = 1; i <= w.length; i++) pre.add(w.slice(0, i));
  const adj = (i) => { const o = []; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const r = Math.floor(i / C) + dr, c = i % C + dc; if ((dr || dc) && r >= 0 && r < R && c >= 0 && c < C) o.push(r * C + c); } return o; };
  const found = new Map();
  const go = (p, s) => { if (!pre.has(s)) return; if (s.length >= 3 && words.has(s) && !found.has(s)) found.set(s, p.slice());
    if (s.length >= 7) return; for (const n of adj(p[p.length - 1])) if (!p.includes(n)) { p.push(n); go(p, s + L[n]); p.pop(); } };
  for (let i = 0; i < C * R; i++) go([i], L[i]);
  return [...found.entries()].map(([w, p]) => ({ w, p }));
};

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
  const shot = async (p, name, clip) => { await p.screenshot({ path: path.join(OUT, name + ".jpg"), type: "jpeg", quality: 82, clip }); console.log("  " + name); };
  const centre = (p, i) => p.evaluate((i) => { const r = document.querySelectorAll("#board .tile")[i].getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, i);
  const drag = async (p, tiles, release = true, upTo = tiles.length) => {
    const pts = []; for (const i of tiles) pts.push(await centre(p, i));
    await p.mouse.move(...pts[0]); await p.mouse.down();
    for (const q of pts.slice(1, upTo)) { await p.mouse.move(...q, { steps: 4 }); await p.waitForTimeout(40); }
    if (release) await p.mouse.up();
  };
  const screen = { x: 0, y: 0, width: 390, height: 760 };

  // Brain Booster: the GO screen, tracing a word, a word accepted
  const p = await ctx.newPage();
  await p.clock.install();
  await p.addInitScript(seedScript(7) + `localStorage.setItem("letterlinx.v1", JSON.stringify({ tourSeen: true, variant: "booster", audio: false, theme: "light" }));`);
  await p.goto(BASE + "/"); await p.waitForFunction(() => window.LLX_WORDS && document.querySelector("#go")); await p.clock.runFor(800);
  await shot(p, "booster-go", screen);
  await p.click("#go"); await p.clock.runFor(1200);
  await p.waitForTimeout(1200);                                       // the tiles' deal-in animation runs on real time
  await shot(p, "board", screen);
  const words = (await p.evaluate(finder, COMMON)).filter((x) => x.w.length >= 5 && x.w.length <= 6).sort((a, b) => b.w.length - a.w.length);
  const big = words[0]; console.log("tracing " + big.w);
  await drag(p, big.p, false, big.p.length - 1); await p.clock.runFor(200);
  await shot(p, "tracing", screen);
  const last = await centre(p, big.p[big.p.length - 1]); await p.mouse.move(...last, { steps: 4 }); await p.mouse.up(); await p.clock.runFor(120);
  await shot(p, "word-found", screen);
  await p.clock.runFor(700);
  // a not-a-word attempt: three tiles that don't spell a word
  const nonWord = await p.evaluate(() => { const L = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent.toLowerCase()), D = new Set(window.LLX_WORDS.split("|"));
    for (let i = 0; i < 54; i++) { const path = [i, i + 1, i + 7].filter((j) => j < 60 && Math.floor(j / 6) - Math.floor(i / 6) <= 1); if (path.length === 3 && i % 6 < 5 && !D.has(path.map((j) => L[j]).join(""))) return path; } return null; });
  if (nonWord) { await drag(p, nonWord); await p.clock.runFor(100); await shot(p, "not-a-word", screen); await p.clock.runFor(700); }
  // more words, then the last ten seconds and the results
  for (const x of (await p.evaluate(finder, COMMON)).filter((x) => x.w.length >= 4).slice(0, 3)) { await drag(p, x.p); await p.clock.runFor(700); }
  await p.clock.runFor(48000);
  await shot(p, "last-seconds", screen);
  await p.clock.runFor(10000); await p.waitForTimeout(300);
  await shot(p, "results", screen);
  // the Games tab
  await p.click('nav button[data-go="games"]'); await p.clock.runFor(400);
  await shot(p, "games", screen);
  await p.close();

  // Linx WordFinder: find two of the hidden words, then open a hint
  const w = await ctx.newPage();
  await w.addInitScript(`localStorage.setItem("letterlinx.v1", JSON.stringify({ tourSeen: true, variant: "wordfinder", audio: false, theme: "light" }));`);
  await w.goto(BASE + "/wordfinder/"); await w.waitForTimeout(1500);
  await shot(w, "wordfinder-go", screen);
  await w.click("#go"); await w.waitForTimeout(2000);
  const all = SAMPLES.flatMap((s) => s.en.words.map((x) => x.word));
  const paths = await w.evaluate((all) => { const g = [...document.querySelectorAll("#board .tile span")].map((s) => s.textContent);
    return all.map((x) => window.LLX_WF.findPath(g, window.LLX_WF.normalizeWord(x).key)).filter(Boolean); }, all);
  for (const pth of paths.slice(0, 2)) { await drag(w, pth); await w.waitForTimeout(900); }
  await shot(w, "wordfinder-found", screen);
  await w.click("#wfHintBtn"); await w.waitForTimeout(1500);
  await shot(w, "wordfinder-hint", screen);
  await b.close();
})();
