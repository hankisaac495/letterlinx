# Demo video recorder

Records clips of the real LetterLinx game being played, for videos and tutorials: vertical 1080×1920 MP4,
30 fps, with a finger marker showing each tap and drag. The clips have no sound; add audio in an editor.

It plays Brain Booster, so clips show no game number or date. A seed fixes the board, so the same seed
films the same game every time.

## Requirements

- Node.js, [Playwright](https://playwright.dev) with Chromium, and `ffmpeg` on the PATH.
- In this folder: `npm install` (installs the common-words list used to pick recognisable words).

## Use

1. Start the game locally from the repository root: `npm run dev` (no database needed).
2. Find a good board: `node record.js plan 1 12` lists the words each seed would play.
3. Film it: `node record.js film 5 --out=how-to-play.mp4`

Options for `film`:

- `--skip=word,word` avoids words you don't want in the clip.
- `--words=3` sets how many words are played (up to 5). Lengths build to a long final word.
- `--out=name.mp4` names the file. Clips are saved in `media/videos/`.

### Countdown clips

`node countdown.js 11 --out=brain-booster-countdown.mp4` films the end of a round instead: the finger plays words as
fast as it can while the clock counts down from 0:06 (red and pulsing), then the clip holds on the results screen.
The whole round plays in real time (about 70 seconds per take); the first ~50 seconds build up a score off camera.
It signs in a local demo account (`DemoPlayer`) so the results show no sign-in prompt; `--guest` films signed out.
Words are picked live from the board, so each take differs even with the same seed: film a few and keep the best.
Unsuitable words are skipped (the WordFinder blocklist plus a short list; add more with `--skip=word,word`).

`BASE_URL=https://www.letterlinx.com node record.js film 5` films the live site instead, but leaves the
round in that browser only; nothing is saved to any account.

## Clips made so far

| File | Seed | Words |
|---|---|---|
| `media/videos/how-to-play.mp4` | 5 | VALET, STOOLS, EDUCATOR (60 points) |
| `media/videos/brain-booster-countdown.mp4` | 11 | Countdown from 0:06: BEDS, HURL, TAILSPIN, THEN, PALS (290 → 345), then results |
