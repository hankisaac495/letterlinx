# LetterLinx

A one-minute word hunt for phones and desktops. Drag across neighbouring tiles to spell words.

## Files

- `index.html` – the game (markup, styles, script)
- `modes.js` – the game versions: grid size, timer, scoring. Shared by the page and the API
- `build-pages.js` – generates the search tags and `es/index.html`
- `i18n.js` – interface text in English and Spanish
- `about/`, `contact/`, `privacy/` – the About, Contact and Privacy Policy pages, styled by `pages.css`
- `words.js` – English dictionary (about 270,000 words, 2–15 letters)
  - Words added on request (not in the original list): `indian`, `indians`. To add more, put them in this
    list and in `test/dictionary.test.js`; the words in `words.js` stay lowercase, sorted and separated by `|`.
- `words-es.js` – Spanish dictionary (about 366,000 words, 2–10 letters, no accents, Ñ kept)
- `api/` – Vercel functions: accounts, score history, leaderboard (Postgres)
- `content/learn/` – the Learn section's guides and articles, one Markdown file each; `npm run learn` (build-learn.js)
  turns them into `learn/` pages and adds them to the sitemap. Settings at the top of each file are explained in
  build-learn.js. `tools/learn-shots/shots.js` retakes the screenshots in `learn/img/` from the local game.
- `tools/demo-video/` – makes demo, tutorial and marketing videos (see its README); the videos are kept out of Git, on Google Drive
- `dev-server.js` – runs the site and the API locally

## Installing as an app

`manifest.webmanifest` and `sw.js` let players add the game to their home screen, where it opens full screen
without browser bars. The service worker caches nothing, so every visit loads the latest version. Settings shows
a "Get the app" box: an Install button where the browser offers one (Android, desktop Chrome), or Add to Home
Screen instructions on iPhone and iPad. It is hidden once the game is running as an installed app.

## Search engines and analytics

- The search tags in `index.html` (title, description, canonical, Open Graph, structured data) and the whole
  Spanish page `es/index.html` are generated. After changing `index.html` or `i18n.js`, run `npm run pages`
  and commit the result.
- The official address is `https://www.letterlinx.com/` (English) and `/es/` (Spanish). Change `SITE` in
  `build-pages.js` if that moves.
- `robots.txt`, `sitemap.xml` and `llms.txt` describe the site to crawlers.
- Google AdSense (`ca-pub-2508666501518811`) is loaded in the head of every page except the WordFinder archive
  (see below), and `ads.txt` authorises it.
- Google Tag Manager (`GTM-N3VRM45M`) is loaded in the page head. The game pushes these events to the data
  layer: `round_start`, `round_end` (score, words_found, new_high_score), `language_change`, `sign_up`, `login`.

## Linx WordFinder archive

Every past Linx WordFinder puzzle gets a public page with its six words, hints, a short intro, a note on each word,
the solved board and (from 20 finishers) the day's aggregate stats. Plan and decisions: `docs/wordfinder-archive-plan.md`.

- **Addresses:** `/wordfinder/archive/` (newest first, 60 per page, `?page=2`…), `/wordfinder/archive/2026/12` (a month),
  `/wordfinder/archive/2026-12-15` (a day), `/wordfinder/archive/25` (301 to that puzzle's date), and the same under
  `/es/`. `/wordfinder/archive/sitemap.xml` lists every public page in both languages and is named in `robots.txt`.
- **Served by** `api/wordfinder.js` through the rewrites in `vercel.json` (the plan's 12 functions are all used).
  The pages are complete server-rendered HTML (`api/_recap_page.js`, data in `api/_archive.js`): they read the same
  with JavaScript off, load no game code, and are cached for 10 minutes at the edge.
- **No spoilers:** date D is playable from D−1 10:00 UTC to D+1 12:00 UTC, and its page can go public only at
  D+1 12:00 UTC, by the server's clock (`api/_recap.js`). New games stop 10 minutes before that so none is still
  running. Before release, and for any recap that is hidden, not approved, or from a built-in sample day, every
  address answers with the same 404, and nothing (index, month, sitemap, tags) mentions the day.
- **Notes and approval (per language):** Claude writes the intro (60–120 words) and six notes (40–80 words) after the
  day's words when a month is written, or from the editor; one request per language, on the server only. A puzzle
  can't be approved without them, and approving it approves them. The Admin's "Archive recaps" list shows past
  puzzles that need notes or review (with a button to have Claude draft all missing notes). After release the
  words stay locked; notes can still be edited, unpublished or hidden.
- **Environment settings:**
  - `WF_ARCHIVE_ADS=1` turns on the ad slots (off by default). They appear only on public archive pages (a recap, the
    index, a month), never on the game, its start and end screens, the Admin or a 404, and keep their space while loading.
    `WF_ARCHIVE_AD_SLOT` can name an AdSense ad unit for them.
  - `WF_RECAP_PLACEHOLDERS=1` (previews and local only, never production) shows recaps whose notes aren't written
    yet, with placeholder text, for checking layouts.
- **AdSense on archive pages:** these pages don't load the AdSense script (the rest of the site does). To load it,
  set `ADSENSE_SCRIPT` in `api/_recap_page.js` to the script tag shown in the comment next to it: one line. It is then
  included only on pages that have ad slots. `ads.txt` already covers the site.
- **Privacy:** the archive adds no cookies, tags or tracking, and the pages load no analytics or ads by default.
  Stats are aggregates of games already stored: number of players, median and fastest solved time, and the share
  solved without hints, shown only when at least 20 players finished, with no names or individual results. The
  Privacy page hasn't been changed. Suggested additions when it is next updated:
  - under "Linx WordFinder": "The day after each puzzle, its archive page shows how the day went: how many people
    played, the median and fastest times, and the share solved without hints. These are totals for everyone who
    played; no names or individual results are shown, and nothing is shown for days with fewer than 20 finishers."
  - if `ADSENSE_SCRIPT` is set: "The WordFinder archive pages also show Google AdSense ads" (the cookies section
    already covers AdSense).
- **Tests:** `npm test`. With `TEST_DATABASE_URL` set, the database checks and a browser end-to-end check
  (`test/archive-e2e.test.js`, Playwright) also run.

### Acceptance checklist

| Check | Where it's tested |
|---|---|
| A day's recap is public only from D+1 12:00 UTC, by the server's clock, in every time zone | `test/recap.test.js` |
| No new game of D starts in the last 10 minutes, so none runs past release | `test/recap.test.js` |
| Before release: a 404, and the words appear in no HTML, JSON, sitemap, tags or browser file | `test/recap-leak.test.js`, `test/archive-e2e.test.js` |
| Hidden, unapproved, incomplete and sample days give the same 404 and are never listed | `test/recap-leak.test.js`, `test/archive-e2e.test.js` |
| A backup puzzle is used for one day only | `test/recap-db.test.js` |
| Date URLs, numbered 301s, index pages, month pages, both languages | `test/recap-leak.test.js`, `test/archive-e2e.test.js` |
| Page order: heading, intro, words with hints and notes, board with text alternative, stats (20+ finishers), links | `test/recap-leak.test.js`, `test/archive-e2e.test.js` |
| One language per page; Spanish accents and Ñ | `test/recap-leak.test.js` |
| Title, description without words, canonical, hreflang only between public pages, OG, Article and breadcrumb JSON-LD | `test/recap-leak.test.js` |
| Sitemap lists only public pages, with lastmod; robots.txt names it | `test/recap-leak.test.js` |
| Can't approve a puzzle without its intro and notes; notes follow their words; edits after release; hide | `test/recap-admin-db.test.js` |
| Start-screen link; end-screen "See yesterday's answers" only once that recap is public | `test/archive-e2e.test.js` |
| Ad slots off by default; only on public archive pages; space reserved; no AdSense script | `test/recap-leak.test.js` |
| No game bundle, analytics or ad script on archive pages | `test/recap-leak.test.js` |
| Accessibility (axe: no WCAG 2.1 AA issues, light and dark) and Lighthouse mobile 90+ | checked by hand: performance 99, accessibility 100, best practices 100, SEO 100 |

## Deploy on Vercel

1. Import this repository in Vercel and deploy. No build settings are needed.
2. In the project's **Storage** tab add **Neon** (Postgres), connect it to the project, then redeploy.
   This sets `DATABASE_URL`, which the API reads. The tables are created on the first request.

Without a database the game still plays; scores stay on each player's device and accounts are unavailable.

3. For email confirmation and password reset, add a `RESEND_API_KEY` environment variable (from resend.com) and
   verify the sending domain in Resend. Emails are sent from `LetterLinx <no-reply@letterlinx.com>`; set `EMAIL_FROM`
   to change that. Each new sign-up also sends a notice to `info@letterlinx.com`; set `SIGNUP_NOTIFY_EMAIL`
   to change the address. Without the key, accounts work but emails are never confirmed and passwords can't be reset.

## Run locally

```bash
npm install
```

```bash
DATABASE_URL=postgres://user:password@localhost:5432/letterlinx npm run dev
```

Open http://localhost:3000.

## Weekly stats email

Players who tick "Email me my weekly stats…" when registering (or later on the Account screen) get an email every
Monday at 15:00 UTC (10am Eastern in winter, 11am in summer): their rounds, days played, best scores and longest word for the week, the week's top scores,
and a Play now button. It's sent in the language they play in, and only to confirmed email addresses.

- Vercel Cron calls `GET /api/weekly-email` on the schedule in `vercel.json`. It only runs with a `CRON_SECRET`
  environment variable set in Vercel, which Vercel sends with the request.
- Each player gets at most one email per week, even if the job runs twice.
- Every email has an unsubscribe link (`/api/unsubscribe`) and one-click unsubscribe headers.
- The footer includes the mailing address US law requires in emails with offers (350 Beverly Road, Suite 115-450,
  McLean, VA 22101). Set `EMAIL_POSTAL_ADDRESS` in Vercel to change it.
- Admins can preview their own email or send themselves a test from the admin dashboard.
- The email itself is built in `api/_weekly.js`.

## Admin dashboard

Set `ADMIN_EMAILS` in Vercel to a comma-separated list of email addresses. A player who registers with one of
those addresses and confirms it gets an "Admin dashboard" button on the Account screen. It shows this month's
top scorer in each language (the month runs on US Eastern time), totals, and every player, with actions to
remove a player's scores or delete their account. All checks happen in `api/admin.js`.

## Database

| Table | Holds |
|---|---|
| `players` | first name, last name, email, screen name, password hash, created date |
| `games` | player, game version (`mode`), score, words found, date played |
| `sessions` | hashed sign-in tokens with an expiry |
| `email_codes` | hashed 6-digit codes for confirming an email or resetting a password |

Emails and screen names are unique, ignoring case. Passwords are hashed with scrypt.
Deleting a player removes their games and sessions.

Codes last 15 minutes, stop working after 5 wrong guesses, and can be requested once a minute.
Players appear on the leaderboard only after confirming their email.

## API

- `POST /api/auth` – `{ action: "register" | "login" | "logout" | "verify" | "resend" | "forgot" | "reset", ... }`
- `GET | PATCH | DELETE /api/me` – read, update or delete the signed-in player
- `POST /api/games` – save a finished round `{ mode, game, words, at }`; the score is recomputed on the server
- `GET | POST /api/admin` – dashboard data and actions, admins only
- `GET /api/leaderboard?mode=classic&game=101` – Linx Daily: confirmed players' best scores in that day's game
- `GET /api/leaderboard?mode=classic&variant=booster` – Brain Booster: the all-time top 10
- `GET /api/stats?mode=classic&tz=America/New_York` – the signed-in player's Brain Booster stats (played, top score, day streaks, longest word)

## Game variations

Players choose a variation on the Games screen:

- **Linx Daily** (default): the daily game described below.
- **Brain Booster**: a new random board every round. Its rounds are saved with no game number, and its
  leaderboard ranks confirmed players' all-time best.

The Leaderboard screen has a tab for each. Variations and languages are independent: each language has its
own Linx Daily and its own Brain Booster.

## Daily games

Every player gets the same letters on the same calendar day. `daily` in `modes.js` sets the first game number
(101) and the date it is played on; the number goes up by one at midnight on the player's device.

- Each column has its own repeatable letter sequence, seeded by language, game number and column. Its first
  letters fill the column top to bottom; the rest arrive in order as tiles are used.
- Players can replay a day's game. Their best score in that game is what the day's leaderboard ranks.
- `games.game` stores the game number. Rounds saved before daily games have no number and are not ranked.
- On a wide screen the same board is drawn turned on its side, so it is identical in both orientations.

## Game versions and languages

Each entry in `modes` in `modes.js` is a game version with its own top 5, leaderboard and score
history (stored under its key in `games.mode`). Today there are two, one per word language:
`classic` (English) and `es` (Español). Players choose on the first tour slide and in Settings.

A version sets the grid, round length, minimum word length, points table, word list file,
alphabet and how often each letter is dealt. To add a language, add a word list file that sets a
global variable (see `words-es.js`) and a new entry in `modes.js`. Word lists are downloaded only
when their language is chosen. Rules beyond those settings need new code in `index.html`.

The interface text, including the confirmation and reset emails, follows the word language. All of it
lives in `i18n.js`; a new language needs a matching block there. In Spanish the game is named
"Letra Linx".

## Word lists

Both lists come from MIT-licensed packages by Zeke Sikelianos, each described as derived from the
Letterpress word list: `an-array-of-english-words` and `an-array-of-spanish-words`. Their licence
text is in `THIRD-PARTY-NOTICES.md`.
