// Linx WordFinder daily recaps: when a past puzzle's answers may be shown in public, and which puzzles qualify.
// Pure functions of the stored row and the SERVER's clock (never the browser's), so they can be tested without a
// database.
//
// Players get the puzzle for their own local date. Date D starts first in UTC+14 (D-1 10:00 UTC) and ends last in
// UTC-12 (D+1 12:00 UTC). It can be played only inside that window, and its recap goes public when it closes, so
// nobody anywhere can still play D once its answers are published.
const W = require("../wordfinder.js");

const HOUR = 3600000;
const dayStart = (day) => Date.parse(day + "T00:00:00Z");     // D 00:00 UTC, in ms
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d || "") && !isNaN(Date.parse(d + "T00:00:00Z"))
  && new Date(Date.parse(d + "T00:00:00Z")).toISOString().slice(0, 10) === d;   // rejects 2026-02-30

// the window in which date D can be played anywhere in the world: [opens, closes)
const playOpens = (day) => dayStart(day) - 14 * HOUR;          // D starts in UTC+14
const playCloses = (day) => dayStart(day) + 36 * HOUR;         // D ends in UTC-12 (D+1 12:00 UTC)
// the moment D's recap may go public: the first moment no player anywhere can still play D
const releaseAt = (day) => playCloses(day);

// true while date D is playable somewhere (and not before launch)
function playable(day, now) {
  if (!isDay(day) || day < W.LAUNCH) return false;
  const t = now == null ? Date.now() : +now;
  return t >= playOpens(day) && t < playCloses(day);
}
// a NEW game may start only if its 10-minute clock runs out before the window closes, so no game of D is still
// running when D's answers go public
const canStart = (day, now) => playable(day, now) && (now == null ? Date.now() : +now) <= playCloses(day) - W.LIMITS.timeLimitMs;
const released = (day, now) => isDay(day) && (now == null ? Date.now() : +now) >= releaseAt(day);

// a puzzle row as stored: its day as "YYYY-MM-DD" whether pg returned a Date or text
function dayOfRow(row) {
  const d = row && (row.dayk || row.day);
  if (!d) return null;
  return d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
}
// the built-in samples repeat every few days when nothing else is scheduled, so their answers are never published
const isSample = (row) => /^sample/.test(String((row && row.source) || ""));

// the recap stored on a row, with every field present
function recapOf(row) {
  const r = (row && row.recap) || {};
  const notes = Array.isArray(r.notes) ? r.notes.slice(0, W.LIMITS.words).map((n) => String(n || "")) : [];
  while (notes.length < W.LIMITS.words) notes.push("");
  return { intro: String(r.intro || ""), notes, approved: !!r.approved, approvedAt: r.approvedAt || null, hidden: !!r.hidden, editedAt: r.editedAt || null };
}
// an intro and all six notes written
const recapComplete = (row) => { const r = recapOf(row); return !!r.intro.trim() && r.notes.every((n) => n.trim()); };

// why a row's recap isn't public (null when it is); every public page, index and sitemap goes through this
function blockedReason(row, now) {
  const day = dayOfRow(row);
  if (!row || !day) return "no_puzzle";
  if (row.status !== "approved") return "not_live";
  if (isSample(row)) return "sample";
  if (!released(day, now)) return "not_released";
  const r = recapOf(row);
  if (r.hidden) return "hidden";
  if (!r.approved || !recapComplete(row)) return "not_approved";
  return null;
}
const isPublic = (row, now) => blockedReason(row, now) === null;

// ---- writing and editing recaps (the Admin) ----
// lengths the writer aims for; outside them the Admin shows a warning, but only an empty intro or note blocks approval
const TEXT = { introMin: 60, introMax: 120, noteMin: 40, noteMax: 80, introChars: 1500, noteChars: 1000 };
const countWords = (s) => (String(s || "").trim().match(/\S+/g) || []).length;
const clean = (s, max) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, max);
// an intro and six notes as typed or written by Claude: one paragraph each, trimmed, within the length caps
function cleanText(input) {
  const notes = (Array.isArray(input && input.notes) ? input.notes : []).slice(0, W.LIMITS.words).map((n) => clean(n, TEXT.noteChars));
  while (notes.length < W.LIMITS.words) notes.push("");
  return { intro: clean(input && input.intro, TEXT.introChars), notes };
}
// plain-language warnings for the Admin
function textWarnings(t, words, lang) {
  const es = lang === "es", out = [], name = (i) => (words && words[i] && (words[i].display || words[i].word)) || (es ? "palabra " : "word ") + (i + 1);
  const n = countWords(t.intro);
  if (!n) out.push("The intro is empty.");
  else if (n < TEXT.introMin || n > TEXT.introMax) out.push(`The intro has ${n} words (aim for ${TEXT.introMin}–${TEXT.introMax}).`);
  t.notes.forEach((x, i) => {
    const k = countWords(x);
    if (!k) out.push(`The note for ${name(i)} is empty.`);
    else if (k < TEXT.noteMin || k > TEXT.noteMax) out.push(`The note for ${name(i)} has ${k} words (aim for ${TEXT.noteMin}–${TEXT.noteMax}).`);
  });
  return out;
}
// a note belongs to the word it was written for: when a word is changed, its note is cleared. `noteFor` lists the word
// each note was written for (the editor sends it); without it the stored words are assumed.
function keepNotes(notes, oldWords, newWords, noteFor) {
  const key = (w) => W.normalizeWord(String((w && (w.word || w.display)) || w || "")).key;
  return notes.map((n, i) => {
    const was = noteFor && noteFor[i] != null ? noteFor[i] : oldWords && oldWords[i];
    return key(was) && key(was) === key(newWords[i]) ? n : "";
  });
}

// the newest date whose recap may be public at `now` (later dates are never even looked up)
function latestReleasedDay(now) {
  const t = now == null ? Date.now() : +now;
  const d = new Date(t - 36 * HOUR).toISOString().slice(0, 10);     // releaseAt(d) <= t  <=>  d <= t - 36h (by day)
  return released(d, t) ? d : W.dayOf(W.numberOf(d) - 1);
}

module.exports = { HOUR, isDay, playOpens, playCloses, releaseAt, playable, canStart, released, dayOfRow, isSample, recapOf, recapComplete,
  blockedReason, isPublic, latestReleasedDay, TEXT, countWords, cleanText, textWarnings, keepNotes };
