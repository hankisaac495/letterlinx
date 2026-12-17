# Linx WordFinder Daily Recap Archive: plan (phase 1)

> Built in phases 2–7 on branch `wf-archive`. How it works now, settings and the acceptance checklist: see the
> "Linx WordFinder archive" section of the README.

## What exists and gets reused

| Piece | Where | Used for |
|---|---|---|
| Puzzle rows, one per language per day, with the locked board (`grid`, `paths`, `seed`) | `wf_puzzles` (`api/_lib.js`) | Recap words, hints and the solved-board SVG, exactly as players saw them |
| Puzzle numbers and dates (`numberOf`, `dayOf`, launch 2026-11-22) | `wordfinder.js` | `/wordfinder/archive/142` → date redirect, headings |
| Plays (`wf_plays`: outcome, `total_ms`, hints, flagged) | `api/_wf.js` | Aggregate day stats |
| Backup pool: a backup that fills a day becomes `approved` with that day | `puzzleFor` in `api/_wf.js` | Already "used once": it can never be served again |
| Lock rule: no edits once a puzzle is live anywhere or has plays | `isLocked` in `api/wf-admin.js` | Recap words never change after release |
| Claude puzzle writer (server-only key, guidelines, schema-checked JSON, 60-second calls) | `api/_wf_ai.js` | Topic intros and word notes, same content rules |
| Admin month calendar and side-by-side EN/ES editor | `wf-admin.js`, `api/wf-admin.js` | Notes editing, Regenerate, approval rule, backfill queue, Hide |
| Word colours (6 colour-blind-safe colours with readable ink) | `--wf1`…`--wf6` in `index.html` | Same colours on recap pages |
| Content-page template and stylesheet (header, footer, `pages.css`) | `about/`, `learn/`, `build-learn.js` | Recap and archive pages look like the rest of the site and don't load the game |
| Learn page for the game | `/learn/wordfinder/` | "How to play" link on recaps |
| Tests (`node:test`, `npm test`) | `test/` | Release-time tests, no-leak test |

## What's new

### Serving (no new Vercel function)
The Hobby plan allows 12 functions and all 12 are in use, so the archive is served by the existing
`api/wordfinder.js`, reached through rewrites in `vercel.json`:

| URL | Page |
|---|---|
| `/wordfinder/archive/` | Index: months newest first, paginated (`?page=2`) |
| `/wordfinder/archive/2026/12` | Month page |
| `/wordfinder/archive/2026-12-15` | Recap |
| `/wordfinder/archive/25` | 301 → the date URL |
| `/es/wordfinder/archive/…` | The same in Spanish |
| `/wordfinder/archive/sitemap.xml` | Released recaps and month pages, both languages with `hreflang` (listed in `robots.txt` beside the existing sitemap) |

Pages are rendered on the server as complete HTML (no JavaScript needed) and cached at Vercel's edge
(`s-maxage` with `stale-while-revalidate`), so most visits never reach the function. A 404 before release is cached
only until the release moment. Static generation isn't possible: the site has no build step that knows about
puzzles, and recaps appear daily.

### Data (`wf_puzzles`, per language row)
- `recap jsonb`: `{ intro, notes: [6], approved: bool, approved_at, hidden: bool, edited_at }`. The existing
  `notes` column already holds AI validation problems, so the new field gets a different name.
- No backup "used" flag is needed (see the table above).

### Release logic (pure, tested)
- `releaseAt(day) = day + 1 at 12:00 UTC`. A recap is public when `now >= releaseAt`, the row is approved, its
  recap is approved and not hidden, and its source isn't a sample (below).
- **Fix needed:** the game API currently accepts a date while it's within one day of today's UTC date, which
  keeps date D playable until D+1 23:59 UTC, 12 hours after its recap would go public. I'll tighten it to the
  real window: D is playable from D−1 10:00 UTC (D starts in UTC+14) until D+1 12:00 UTC (D ends in UTC−12).

### Pages
Recap content as specified in section 3. The board is an inline SVG drawn from the stored `grid` and `paths`.
Stats come from `wf_plays` (solved, unflagged games), hidden below 20 finishers. English and Spanish page text
lives in a small strings table in the new module, not in the game's `i18n.js`.

### Links into the archive
Footer and header navigation on content pages ("WordFinder Archive"), the WordFinder start screen, and the end
screen ("See yesterday's answers", shown only once yesterday's recap is released).

## Questions before phase 3

1. **Sample puzzles.** When there's no approved puzzle and the backup pool is empty, the game falls back to 4
   built-in samples, which repeat every 4 days. A published recap would give away a future day's answers. I'd
   **never publish recaps for sample days**. The alternative is retiring each sample after use, but the fallback
   would then run out.
2. **Approval per language.** Puzzles are approved one language at a time today. I'd require that row's intro and
   6 notes before it can be approved, and publish each language's recap on its own.
3. **Month generation.** Writing words, hints, an intro and 6 notes for two languages in one Claude call risks
   Vercel's 60-second limit. I'd generate the intro and notes as a separate call per language, run automatically
   right after each day's words. It's the same Admin flow, just one more step.
4. **AdSense script.** It already loads on every page, game screens included (with ads paused only in publisher
   embeds), and `ads.txt` exists. `AdSlot` stays off behind its flag as asked. Should recap pages load the same
   site-wide script as the other content pages, or none until approval?
5. **OG image.** Most social sites don't accept SVG. Phase 5 uses the existing WordFinder share image. A PNG of each
   solved board would need an image-rendering library in the function, so I'd add that later if wanted.
6. **Open decisions in the brief.** My recommendations:
   - **Release time:** D+1 12:00 UTC, with the play-window fix above.
   - **Stats threshold:** 20, but expect stats to be hidden on most days at current traffic.
   - **Notes:** 40–80 words, and a 60–120 word intro.
   - **Unranked replay:** not included.
   - **Backfill:** every past puzzle. Only about 25 days × 2 languages have run since launch on 2026-11-22.
