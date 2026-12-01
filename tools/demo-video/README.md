# Demo, tutorial and marketing videos

Scripts that make LetterLinx videos. Only the scripts live in Git; the videos themselves don't. Each video is
saved in `out/` here (ignored by Git), and the versions worth keeping go in the **LetterLinx Videos** folder on
Google Drive.

## The videos

Listed in `videos.json`. Run `node video.js` to see them with how many versions are saved.

| Video | Size | What it is |
|---|---|---|
| `how-to-play` | 1080×1920 vertical, 30 fps | Tutorial: a finger taps GO and traces three words of growing length on a real board |
| `countdown` | 1080×1920 vertical, 30 fps | The last six seconds of a real Brain Booster round as the red clock runs out, then the results |
| `promo` | 1920×1080 landscape, 30 fps, with sound | The 60-second promo: your voiceover, real gameplay in a phone frame, captions, title cards |
| `word-grid` | 1920×1080 landscape, 60 fps | A full screen of letter tiles with words found faster and faster (drawn, not filmed) |

## Making a new version

1. Once: `npm install` in this folder, and have Playwright with Chromium and `ffmpeg` installed.
2. For filmed videos (`how-to-play`, `countdown`), start the game: `npm run dev` in the repository root.
3. Make it: `node video.js countdown`

It saves `out/countdown/countdown-<date>-v<N>.mp4` and a `.txt` beside it with the command, the words played,
the score and the commit it was made from. Version numbers keep counting, so nothing is overwritten.

- `--takes=3` makes three versions in a row. Filmed videos pick words live from the board, so every take is
  different: make a few and keep the best.
- `--seed=7` tries a different board (or, for `word-grid`, a different set of words and paths).
- Other options go to the video's script. For `countdown`, `--start=75 --maxlen=6` builds up about 75 points
  before filming and plays words of up to 6 letters on camera, ending around 110 (realistic for today's
  leaderboard); without them a take ends around 250–350.

Then upload the keepers to Drive and delete the rest. Claude can upload a version for you (ask it to), but only
files up to about 3 MB; drag bigger ones into the Drive folder yourself. The vertical clips are usually 1–2 MB.

## Drive folder

**LetterLinx Videos** has one folder per video, holding each kept version with its notes file. Name files as
they come out of `video.js` (`countdown-2026-11-29-v1.mp4`), so the date and version tell them apart.

## The promo video

1. Record the gameplay clips: `node promo/clips.js` (the game must be running against the demo-player database from
   `tools/learn-shots/leaderboards.js`; `BASE_URL` sets its address). They're saved in `promo/clips/`, not in Git.
2. Put the voiceover in `promo/voice.mp3` (also kept out of Git).
3. Time the scenes in `promo/scenes.json`: each scene starts in the pause before its line. To list the pauses:
   `ffmpeg -i promo/voice.mp3 -af silencedetect=noise=-35dB:d=0.35 -f null -`
4. Build: `node video.js promo`. Captions, headlines and title cards are in `promo/build.js` and `scenes.json`.

## New High Score replays (Linx Daily)

When a day's winning Linx Daily score beats every earlier day's, `replay/daily.js` makes a vertical video of that round:
an intro card (Linx Daily · New High Score · game number and date · Watch the game!), the winner's words played in the
order they played them on that day's real board, the results, and a closing card.

- `node replay/daily.js --list` lists every game's winning score and marks the new all-time highs.
- `node replay/daily.js 115` makes the video for game #115 (`--mode=es` for Letra Linx, `--out=name.mp4`).
- It won't make a video for a game that isn't a new all-time high (`--force` overrides), and it stops if the winner
  played a word on the blocklist or a few others (`--allow` goes ahead).
- Scores come from the live site; the round is filmed on the local game (`npm run dev`), as a guest, so nothing is saved.
- The replay checks the board against its plan before every word, and warns if the final score differs from the real one.

## Adding a new kind of video

Add an entry to `videos.json`: what it is, its size, whether it needs the game running, and the script to run.
Scripts take `--out=<file>` (or, for `wordgrid.js`, the file as the first argument) and print a one-line summary
last, which `video.js` saves in the notes.

## The scripts

- `video.js`: makes versions from `videos.json` and files them.
- `record.js`: films tutorial clips of the real game. `node record.js plan 1 12` lists the words each seed
  would play, to pick a good board. Options: `--words=3` (up to 5), `--skip=word,word`.
- `countdown.js`: films the end of a round. The round plays in real time (about 70 seconds a take); the first
  ~50 seconds build up a score off camera. Signs in a local demo account (`DemoPlayer`) so the results show no
  sign-in prompt; `--guest` films signed out. Skips unsuitable words (the WordFinder blocklist and a short list;
  add more with `--skip=word,word`).
- `wordgrid.js`: draws the landscape word-grid animation with the game's colours, font, tiles and scoring.
  Needs no running game; the same seed always gives the same video. `node wordgrid.js x.mp4 1.2 4.5` saves
  still frames at those seconds instead, for a quick look.

Filmed videos use a fixed random seed, so the board is the same each time a take starts.
`BASE_URL=https://www.letterlinx.com` films the live site instead; nothing is saved to any account.
