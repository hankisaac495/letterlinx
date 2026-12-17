// End-to-end check of the WordFinder recap archive in a real browser against the dev server (dev-server.js):
// the pages with JavaScript off, the no-spoiler rule, the index, sitemap and numbered URLs, and the game's end-screen
// link. Needs TEST_DATABASE_URL (an empty throwaway database) and Playwright with a Chromium; skipped otherwise.
//   TEST_DATABASE_URL=postgres://user:pass@localhost/llx_test npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("path"), { spawn } = require("child_process");

const URL_ = process.env.TEST_DATABASE_URL;
let chromium = null;
try { ({ chromium } = require("playwright")); } catch (e) {}
const skip = !URL_ ? "set TEST_DATABASE_URL to run the end-to-end check" : !chromium ? "Playwright isn't installed" : false;
if (URL_) process.env.DATABASE_URL = URL_;

const PORT = 3000 + Math.floor(Math.random() * 900) + 100, BASE = "http://localhost:" + PORT;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("the archive end to end: public pages, no spoilers, index, sitemap, numbered URLs and the end-screen link", { skip, timeout: 120000 }, async () => {
  const L = require("../api/_lib.js"), F = require("../api/_wf.js"), W = require("../wordfinder.js"), R = require("../api/_recap.js");
  const SAMPLES = require("../api/_wf_samples.js");
  const p = L.db(); await L.schema();
  await p.query("delete from wf_plays; delete from wf_puzzles");
  const addDays = (d, n) => W.dayOf(W.numberOf(d) + n);
  const now = Date.now(), latest = R.latestReleasedDay(now), today = F.utcToday();
  const notes = (words) => ({ intro: "An introduction to the topic.", notes: words.map((w) => "A note about " + w.word + "."), approved: true, approvedAt: new Date().toISOString() });
  // released and public; hidden; unapproved; approved but not released yet; and yesterday (UTC) for the end screen
  const plan = [[latest, notes], [addDays(latest, -1), (w) => ({ ...notes(w), hidden: true })], [addDays(latest, -2), (w) => ({ ...notes(w), approved: false })],
    [addDays(latest, 1), notes], [addDays(today, -1), notes]];
  const seeded = {};
  for (const [k, [day, recap]] of plan.entries()) {
    if (seeded[day]) continue;
    const s = SAMPLES[k % SAMPLES.length].en, b = W.generateBoard(s.words, "en", "e2e" + day);
    await p.query(`insert into wf_puzzles (lang, day, topic, difficulty, words, grid, paths, seed, status, source, recap)
      values ('en', $1, $2, 'easy', $3, $4, $5, $6, 'approved', 'ai', $7)`,
      [day, s.topic + " " + k, JSON.stringify(F.storedWords(s.words)), JSON.stringify(b.grid), JSON.stringify(b.paths), b.seed, JSON.stringify(recap(s.words))]);
    seeded[day] = s.words.map((w) => w.word);
  }
  const [pub, hidden, unapproved, upcoming] = plan.map((x) => x[0]);

  const server = spawn(process.execPath, [path.join(__dirname, "..", "dev-server.js")], { env: { ...process.env, PORT: String(PORT), DATABASE_URL: URL_ }, stdio: "ignore" });
  const browser = await chromium.launch();
  try {
    for (let i = 0; i < 50; i++) { try { await fetch(BASE + "/robots.txt"); break; } catch (e) { await wait(100); } }

    // JavaScript off: the recap reads fully from the server's HTML
    const off = await browser.newContext({ javaScriptEnabled: false });
    const page = await off.newPage();
    let r = await page.goto(BASE + "/wordfinder/archive/" + pub);
    assert.equal(r.status(), 200);
    const text = await page.textContent("main");
    for (const w of seeded[pub]) assert.ok(text.includes(w), w + " not on the released page");
    assert.match(await page.textContent("h1"), new RegExp("#" + W.numberOf(pub)));
    assert.equal(await page.locator("svg.board title").count(), 1);
    // not public: the same 404, without the words
    for (const d of [hidden, unapproved, upcoming]) {
      r = await page.goto(BASE + "/wordfinder/archive/" + d);
      assert.equal(r.status(), 404, d);
      const html = await page.content();
      for (const w of seeded[d]) if (!seeded[pub].includes(w)) assert.ok(!html.includes(w), w + " leaked on " + d);
    }
    // index and month list only the public day
    r = await page.goto(BASE + "/wordfinder/archive/");
    assert.equal(r.status(), 200);
    const idx = await page.content();
    assert.ok(idx.includes(pub) && ![hidden, unapproved, upcoming].some((d) => idx.includes('datetime="' + d)));
    r = await page.goto(BASE + "/wordfinder/archive/" + pub.slice(0, 4) + "/" + pub.slice(5, 7));
    assert.equal(r.status(), 200);
    // the sitemap names only public pages
    const sm = await (await fetch(BASE + "/wordfinder/archive/sitemap.xml")).text();
    assert.ok(sm.includes("/wordfinder/archive/" + pub + "<") && ![hidden, unapproved, upcoming].some((d) => sm.includes("/archive/" + d + "<")));
    // a puzzle number goes to its date
    const n = await fetch(BASE + "/wordfinder/archive/" + W.numberOf(pub), { redirect: "manual" });
    assert.equal(n.status, 301); assert.equal(n.headers.get("location"), "/wordfinder/archive/" + pub);
    await off.close();

    // the game: the start screen links to the archive; after the game, "See yesterday's answers" only once it's public
    const ctx = await browser.newContext({ timezoneId: "UTC", viewport: { width: 390, height: 844 } });
    await ctx.addInitScript(() => localStorage.setItem("letterlinx.v1", JSON.stringify({ tourSeen: true, mode: "en" })));
    await ctx.route(/googlesyndication|googletagmanager|google-analytics|fonts\.(googleapis|gstatic)/, (route) => route.abort());
    const g = await ctx.newPage();
    await g.goto(BASE + "/wordfinder/");
    await g.waitForSelector("#wfArchLink", { state: "visible" });
    assert.equal(await g.getAttribute("#wfArchLink", "href"), "/wordfinder/archive/");
    await g.waitForFunction(() => !document.getElementById("go").disabled);
    await g.click("#go");
    await g.waitForSelector("#wfStopBtn", { state: "visible" });
    await g.click("#wfStopBtn"); await g.click("#wfGiveUpYes");
    await g.waitForSelector("#wfResults", { state: "visible" });
    const y = addDays(today, -1), shown = R.released(y, Date.now());
    assert.equal(await g.isVisible("#wfDoneArch"), shown, "end-screen link shown = yesterday released (" + y + ")");
    if (shown) assert.equal(await g.getAttribute("#wfDoneArchLink", "href"), "/wordfinder/archive/" + y);
    await ctx.close();
  } finally {
    await browser.close(); server.kill();
    await p.query("delete from wf_plays; delete from wf_puzzles"); await p.end();
  }
});
