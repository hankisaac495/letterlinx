// Builds the 16:9 promo video (1920x1080, 30 fps) from promo/scenes.json, the gameplay clips in promo/clips/
// (clips.js) and the voiceover. Gameplay sits in a phone frame on the right; the headline and the narration line
// are on the left as captions, so the video also works muted. Title cards open "Meet LetterLinx", the literacy line
// and the ending. Scenes cross-fade.
//
//   node promo/build.js <out.mp4> [--format=9:16] [--frames=10,30,45]   (--frames: also save still frames at those seconds)
//
// --format=9:16 makes the vertical version (1080x1920) for Reels, Shorts and TikTok: captions at the top, the phone
// below them, and the top ~170 px and bottom ~250 px kept clear, where those apps put their buttons and captions.
//
// To re-time for a new voiceover: replace promo/voice.mp3, set each scene's from/to in scenes.json to the pause
// before its line (ffmpeg -i voice.mp3 -af silencedetect=noise=-35dB:d=0.35 -f null - lists the pauses), rebuild.
const { chromium } = require("playwright");
const fs = require("fs"), os = require("os"), path = require("path"), { execFileSync } = require("child_process");

// --scenes=promo/scenes-es.json builds another version (the Spanish one) from its own scene file
const SCENES = (process.argv.find((a) => a.startsWith("--scenes=")) || "").split("=")[1];
const HERE = __dirname, CFG = JSON.parse(fs.readFileSync(SCENES ? path.resolve(HERE, "..", SCENES) : path.join(HERE, "scenes.json"), "utf8"));
const BRAND = CFG.brand || "LetterLinx", SUFFIX = CFG.clipSuffix || "", LAPTOP = CFG.laptop || "clips/laptop.png", PHONE_STILL = CFG.phone || "clips/phone.png";
const V = process.argv.includes("--format=9:16");                               // vertical
const FPS = 30, XF = 0.4, W = V ? 1080 : 1920, H = V ? 1920 : 1080;
// the phone's screen, 9:16 like the clips
const PHONE = V ? { x: 259, y: 668, w: 562, h: 1000, r: 46, bezel: 14 } : { x: 1206, y: 66, w: 532, h: 946, r: 44, bezel: 14 };
const font = (w) => "data:font/woff2;base64," + fs.readFileSync(require.resolve("@fontsource/nunito/files/nunito-latin-" + w + "-normal.woff2")).toString("base64");
const img = (f) => "data:image/" + (f.endsWith(".svg") ? "svg+xml" : "png") + ";base64," + fs.readFileSync(f).toString("base64");
const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
const C = { bg1: "#0C6B7A", bg2: "#07434D", gold: "#FFBE2E", goldEdge: "#99721C", goldInk: "#2B1E00", white: "#FFFFFF", soft: "#D6ECEF", ink: "#10303B", tile: "#FFFFFF", edge: "#9CC3CB" };

const mark = (size) => `<span class="mark" style="--m:${size}px"><i>L</i><i>I</i><i>N</i><i>X</i></span>`;
const page = (body, transparent) => `<!doctype html><html><head><style>
@font-face { font-family: Nunito; font-weight: 700; src: url(${font(700)}) format("woff2"); }
@font-face { font-family: Nunito; font-weight: 800; src: url(${font(800)}) format("woff2"); }
@font-face { font-family: Nunito; font-weight: 900; src: url(${font(900)}) format("woff2"); }
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; }
body { font-family: Nunito, sans-serif; color: ${C.white}; position: relative; background: ${transparent ? "transparent" : `radial-gradient(130% 120% at 30% 40%, ${C.bg1} 0%, ${C.bg1} 40%, ${C.bg2} 100%)`}; }
.a { opacity: 0; will-change: transform, opacity; }
.mark { display: inline-grid; grid-template-columns: repeat(2, var(--m)); gap: calc(var(--m) * .1); vertical-align: middle; }
.mark i { display: grid; place-items: center; width: var(--m); height: var(--m); border-radius: calc(var(--m) * .25); background: ${C.gold}; color: ${C.goldInk};
  font-style: normal; font-weight: 900; font-size: calc(var(--m) * .62); box-shadow: 0 calc(var(--m) * .07) 0 ${C.goldEdge}; }
.copy { position: absolute; left: 150px; top: 0; bottom: 0; width: 900px; display: flex; flex-direction: column; justify-content: center; gap: 22px; }
.eyebrow { font-weight: 900; font-size: 30px; letter-spacing: .14em; text-transform: uppercase; color: ${C.gold}; }
.headline { font-weight: 900; font-size: 96px; line-height: 1.02; letter-spacing: -.5px; }
.text { font-weight: 800; font-size: 46px; line-height: 1.28; color: ${C.white}; text-wrap: pretty; }
.text.big { font-size: 62px; line-height: 1.2; }
.fine { font-weight: 700; font-size: 26px; color: ${C.soft}; }
.bezel { position: absolute; left: ${PHONE.x - PHONE.bezel}px; top: ${PHONE.y - PHONE.bezel}px; width: ${PHONE.w + 2 * PHONE.bezel}px; height: ${PHONE.h + 2 * PHONE.bezel}px;
  box-sizing: border-box; border: ${PHONE.bezel}px solid #0B1C22; border-radius: ${PHONE.r + PHONE.bezel}px; }
.tiles { display: flex; gap: 18px; }
.tiles b { display: grid; place-items: center; width: 132px; height: 132px; border-radius: 28px; background: ${C.tile}; color: ${C.ink}; font-weight: 900; font-size: 84px; box-shadow: 0 9px 0 ${C.edge}; }
.tiles b.on { background: ${C.gold}; color: ${C.goldInk}; box-shadow: 0 9px 0 ${C.goldEdge}; }
.center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 34px; text-align: center; }
${V ? `/* vertical: captions centred above the phone */
.copy { left: 70px; right: 70px; width: auto; top: 160px; bottom: auto; height: 470px; justify-content: flex-end; align-items: center; text-align: center; gap: 16px; }
.eyebrow { font-size: 28px; } .headline { font-size: 84px; } .text { font-size: 40px; line-height: 1.3; } .text.big { font-size: 56px; } .fine { font-size: 25px; }
.center { padding: 0 70px; gap: 40px; }` : ""}
</style></head><body>${body}
<script>
// every element with data-in fades and rises in at that second (data-d: how far it rises; data-s: starting scale)
(() => { const els = [...document.querySelectorAll("[data-in]")];
window.set = (t) => { for (const el of els) { const a = Math.min(1, Math.max(0, (t - +el.dataset.in) / (+el.dataset.dur || .55))), e = 1 - Math.pow(1 - a, 3);
  el.style.opacity = e; el.style.transform = "translateY(" + (1 - e) * (+el.dataset.d || 26) + "px) scale(" + ((+el.dataset.s || 1) + (1 - (+el.dataset.s || 1)) * e) + ")"; } };
window.set(0); })();
</script></body></html>`;

// the layer over a gameplay scene: captions on the left, the phone's bezel on the right (the screen area is transparent)
const overlay = (s) => page(`<div class="bezel"></div><div class="copy">
  ${s.eyebrow ? `<div class="a eyebrow" data-in=".05">${esc(s.eyebrow)}</div>` : ""}
  ${s.headline ? `<div class="a headline" data-in=".1">${esc(s.headline)}</div>` : ""}
  <div class="a text${s.headline ? "" : " big"}" data-in="${s.headline ? .3 : .1}">${esc(s.text)}</div>
  ${s.fine ? `<div class="a fine" data-in=".6">${esc(s.fine)}</div>` : ""}</div>`, true);

// the title cards
const cards = {
  meet: (s) => V ? page(`<div class="center" style="justify-content:flex-start;padding-top:300px;gap:34px">
      <div class="a" data-in=".05" data-s=".85" style="display:flex;align-items:center;gap:26px">${mark(66)}<span class="headline" style="font-size:112px">${esc(BRAND)}</span></div>
      <div class="a text" data-in=".45" style="font-size:46px">${esc(s.text)}</div></div>
    <div class="a" data-in=".9" data-d="40" style="position:absolute;left:90px;top:960px;width:820px">
      <div style="background:#0B1C22;border-radius:26px 26px 8px 8px;padding:16px 16px 22px"><img src="${img(path.join(HERE, LAPTOP))}" style="display:block;width:100%;border-radius:10px"></div>
      <div style="height:22px;margin:0 -50px;background:#C9D6DB;border-radius:0 0 22px 22px"></div></div>
    <div class="a" data-in="1.3" data-d="50" style="position:absolute;left:760px;top:1150px;width:250px;background:#0B1C22;border-radius:34px;padding:10px;box-shadow:0 24px 50px rgba(0,0,0,.35)">
      <img src="${img(path.join(HERE, PHONE_STILL))}" style="display:block;width:100%;border-radius:26px"></div>`) : page(`<div class="copy" style="width:820px">
      <div class="a" data-in=".05" data-s=".85" style="display:flex;align-items:center;gap:26px">${mark(62)}<span class="headline" style="font-size:104px">${esc(BRAND)}</span></div>
      <div class="a text" data-in=".45">${esc(s.text)}</div></div>
    <div class="a" data-in=".9" data-d="40" style="position:absolute;left:1000px;top:250px;width:760px">
      <div style="background:#0B1C22;border-radius:26px 26px 8px 8px;padding:16px 16px 22px"><img src="${img(path.join(HERE, LAPTOP))}" style="display:block;width:100%;border-radius:10px"></div>
      <div style="height:22px;margin:0 -60px;background:#C9D6DB;border-radius:0 0 22px 22px"></div></div>
    <div class="a" data-in="1.3" data-d="50" style="position:absolute;left:1560px;top:470px;width:232px;background:#0B1C22;border-radius:34px;padding:10px;box-shadow:0 24px 50px rgba(0,0,0,.35)">
      <img src="${img(path.join(HERE, PHONE_STILL))}" style="display:block;width:100%;border-radius:26px"></div>`),
  literacy: (s) => page(`<div class="center">
      <div class="tiles">${(s.tiles || "PLAY").split("").map((l, i) => `<b class="a on" data-in="${.1 + i * .12}" data-s=".6" data-d="0">${l}</b>`).join("")}</div>
      <div class="a text big" data-in=".8" style="max-width:${V ? 940 : 1380}px">${esc(s.text)}</div></div>`),
  // the ending: tagline, call to action, and Google's official "Get it on Google Play" badge (the file named by "badge", PNG or SVG)
  end: (s) => { const badge = s.badge && fs.existsSync(path.resolve(HERE, "..", s.badge)) ? path.resolve(HERE, "..", s.badge) : null;
    return page(`<div class="center" style="gap:34px">
      <div class="a" data-in=".1" data-s=".85" style="display:flex;align-items:center;gap:30px">${mark(78)}<span class="headline" style="font-size:136px">${esc(BRAND)}</span></div>
      <div class="a text big" data-in=".55" style="color:${C.gold};max-width:${V ? 900 : 1700}px">${esc(s.tagline)}</div>
      <div class="a" data-in="${s.ctaAt || 3.2}" style="font-weight:900;font-size:${V ? 46 : 58}px;background:${C.gold};color:${C.goldInk};padding:20px ${V ? 34 : 46}px;border-radius:26px;box-shadow:0 8px 0 ${C.goldEdge}">${esc(s.cta)}</div>
      <div class="a" data-in="${(s.ctaAt || 3.2) + .5}" style="display:flex;flex-direction:${V ? "column" : "row"};align-items:center;gap:${V ? 22 : 28}px;font-weight:800;font-size:44px">${esc(s.sub)}${badge ? `<img src="${img(badge)}" style="height:${V ? 110 : 96}px">` : ""}</div></div>`); },
};

const ff = (args) => execFileSync("ffmpeg", ["-y", "-loglevel", "error", ...args]);
async function frames(p, html, dir, n, transparent) {
  if (!p.__log) { p.__log = 1; p.on("pageerror", (e) => console.log("pageerror:", e.message)); }
  await p.setContent(html); await p.evaluate(() => document.fonts.ready);
  for (let f = 0; f < n; f++) { await p.evaluate((t) => window.set(t), f / FPS);
    await p.screenshot({ path: path.join(dir, String(f).padStart(5, "0") + ".png"), omitBackground: transparent }); }
}

(async () => {
  const out = path.resolve(process.argv[2] || "promo.mp4"), stills = (process.argv.find((a) => a.startsWith("--frames=")) || "").split("=")[1];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "llx-promo-"));
  const b = await chromium.launch(), p = await (await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
  // a phone still for the "any device" card: the first frame of the Daily clip after GO
  if (!fs.existsSync(path.join(HERE, PHONE_STILL))) ff(["-ss", "3", "-i", path.join(HERE, "clips/daily" + SUFFIX + ".mp4"), "-frames:v", "1", "-vf", "scale=540:-1", path.join(HERE, PHONE_STILL)]);
  // background (gradient) and the phone screen's rounded-corner mask
  await p.setContent(page("")); await p.screenshot({ path: path.join(tmp, "bg.png") });
  await p.setContent(`<body style="margin:0;background:transparent"><div style="position:absolute;left:0;top:0;width:${PHONE.w}px;height:${PHONE.h}px;border-radius:${PHONE.r}px;background:#fff"></div></body>`);
  await p.screenshot({ path: path.join(tmp, "mask.png"), clip: { x: 0, y: 0, width: PHONE.w, height: PHONE.h }, omitBackground: true });

  const S = CFG.scenes, parts = [];
  for (const [k, s] of S.entries()) {
    const dur = +(s.to - s.from + (k < S.length - 1 ? XF : 0)).toFixed(3), dir = path.join(tmp, s.id), file = path.join(tmp, s.id + ".mp4");
    fs.mkdirSync(dir);
    if (s.card) {
      await frames(p, cards[s.card](s), dir, Math.round(dur * FPS), false);
      ff(["-framerate", String(FPS), "-i", path.join(dir, "%05d.png"), "-c:v", "libx264", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", file]);
    } else {
      await frames(p, overlay(s), dir, Math.round(1.2 * FPS), true);         // the captions animate in over 1.2 s, then hold
      const speed = s.speed || 1;
      ff(["-loop", "1", "-t", String(dur), "-i", path.join(tmp, "bg.png"), "-ss", String(s.clipFrom || 0), "-i", path.join(HERE, "clips", s.clip + SUFFIX + ".mp4"),
        "-loop", "1", "-t", String(dur), "-i", path.join(tmp, "mask.png"), "-framerate", String(FPS), "-i", path.join(dir, "%05d.png"),
        "-filter_complex",
        `[1:v]setpts=(PTS-STARTPTS)/${speed},fps=${FPS},scale=${PHONE.w}:${PHONE.h},tpad=stop_mode=clone:stop_duration=30,format=rgba[c];` +
        `[2:v]format=rgba,alphaextract[m];[c][m]alphamerge[cm];` +
        `[0:v][cm]overlay=${PHONE.x}:${PHONE.y}:shortest=1[b];[b][3:v]overlay=0:0:eof_action=repeat,format=yuv420p[v]`,
        "-map", "[v]", "-t", String(dur), "-r", String(FPS), "-c:v", "libx264", "-preset", "medium", "-crf", "18", file]);
    }
    parts.push({ file, dur }); console.log(`  ${s.id}: ${dur}s`);
  }
  await b.close();

  // join with cross-fades, then add the voiceover
  const inputs = parts.flatMap((x) => ["-i", x.file]); let f = "", acc = parts[0].dur, last = "0:v";
  for (let k = 1; k < parts.length; k++) { const o = (acc - XF).toFixed(3), lab = "x" + k;
    f += `[${last}][${k}:v]xfade=transition=fade:duration=${XF}:offset=${o}[${lab}];`; last = lab; acc = acc - XF + parts[k].dur; }
  const silent = path.join(tmp, "video.mp4");
  ff([...inputs, "-filter_complex", f.slice(0, -1), "-map", `[${last}]`, "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p", silent]);
  const voice = path.resolve(HERE, "..", CFG.voice);
  ff(["-i", silent, "-i", voice, "-filter_complex", "[1:a]apad,loudnorm=I=-16:TP=-1.5:LRA=11[a]", "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k",
    "-t", String(CFG.length), "-movflags", "+faststart", out]);
  if (stills) for (const t of stills.split(",")) ff(["-ss", t, "-i", out, "-frames:v", "1", out.replace(/\.mp4$/, "") + "-" + t + "s.png"]);
  if (!process.env.KEEP) fs.rmSync(tmp, { recursive: true, force: true }); else console.log('kept ' + tmp);
  console.log(`promo: ${CFG.length}s, ${parts.length} scenes → ${out}`);
})().catch((e) => { console.error(e); process.exit(1); });
