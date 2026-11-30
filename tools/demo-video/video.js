// Makes a new version of a demo or tutorial video listed in videos.json.
//
//   node video.js                     list the videos
//   node video.js countdown           make a new version of one
//   node video.js countdown --takes=3 make several versions to choose from (filmed clips differ every take)
//   node video.js countdown --seed=7  override the recipe's seed for this run
//   node video.js countdown --start=75 --maxlen=6   other --options go to the video's script (see its header)
//
// Videos are saved outside Git, in out/<video>/<video>-<date>-v<N>.mp4, with a notes file beside each one (the
// recipe, the words played, the score, and the commit it was made from). Keep the versions you like in the
// "LetterLinx Videos" folder on Google Drive (ask Claude to upload them), and delete the rest.
const fs = require("fs"), path = require("path"), { execFileSync } = require("child_process");
const CATALOG = require("./videos.json"), OUT = path.join(__dirname, "out");
const args = process.argv.slice(2), name = args.find((a) => !a.startsWith("--"));
const opt = (k) => { const a = args.find((x) => x.startsWith("--" + k + "=")); return a && a.split("=")[1]; };

if (!name || !CATALOG[name]) {
  if (name) console.log(`No video called "${name}".\n`);
  console.log("Videos (node video.js <name>):\n");
  for (const [n, v] of Object.entries(CATALOG)) {
    const dir = path.join(OUT, n), have = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(".mp4")).length : 0;
    console.log(`  ${n.padEnd(12)} ${v.size}${v.needs_game ? ", films the local game" : ""}  (${have} saved)\n  ${"".padEnd(12)} ${v.about}\n`);
  }
  process.exit(name ? 1 : 0);
}

const v = CATALOG[name], dir = path.join(OUT, name), today = new Date().toISOString().slice(0, 10);
fs.mkdirSync(dir, { recursive: true });
if (v.needs_game) {
  try { execFileSync("curl", ["-s", "-o", "/dev/null", "--max-time", "3", process.env.BASE_URL || "http://localhost:3000/"]); }
  catch (e) { console.log("Start the game first: in the repository root, npm run dev (then try again)."); process.exit(1); }
}
const commit = (() => { try { return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: __dirname }).toString().trim(); } catch (e) { return "?"; } })();
const takes = Math.max(1, +(opt("takes") || 1));
for (let k = 0; k < takes; k++) {
  const n = Math.max(0, ...fs.readdirSync(dir).map((f) => +(f.match(/-v(\d+)\.mp4$/) || [0, 0])[1])) + 1;
  const file = path.join(dir, `${name}-${today}-v${n}.mp4`);
  let run = v.run.slice();
  if (opt("seed")) run = run[0] === "wordgrid.js" ? [...run, "--seed=" + opt("seed")] : run.map((a, i) => (i === (run[0] === "record.js" ? 2 : 1) ? opt("seed") : a));
  // any other --options are passed to the script (e.g. node video.js countdown --start=75 --maxlen=6)
  const extra = args.filter((a) => a.startsWith("--") && !/^--(takes|seed)=/.test(a));
  run = run[0] === "wordgrid.js" || v.outFirst ? [run[0], file, ...run.slice(1), ...extra] : [...run, ...extra, "--out=" + file];
  console.log(`Making ${path.relative(process.cwd(), file)} …`);
  const log = execFileSync(process.execPath, run, { cwd: __dirname, stdio: ["ignore", "pipe", "inherit"] }).toString().trim();
  console.log("  " + log.split("\n").pop());
  fs.writeFileSync(file.replace(/\.mp4$/, ".txt"), [`${name} — ${v.about}`, `Size: ${v.size}`, `Made: ${new Date().toISOString()} from commit ${commit}`,
    `Command: node ${run.join(" ").replace(file, path.basename(file))}`, `Result: ${log.split("\n").pop()}`, ""].join("\n"));
}
console.log(`\nSaved in ${path.relative(process.cwd(), dir) || "."}/ (not in Git).`);
