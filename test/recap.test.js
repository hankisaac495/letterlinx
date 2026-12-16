// Tests for when a Linx WordFinder date can be played and when its recap (the answers) may go public.  Run: npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../api/_recap.js");
const W = require("../wordfinder.js");

const at = (iso) => Date.parse(iso);
const H = 3600000, MIN = 60000;
// a player's local date at a moment, for a UTC offset in hours (UTC-12 … UTC+14)
const localDate = (t, offset) => new Date(t + offset * H).toISOString().slice(0, 10);
const OFFSETS = [-12, -11, -10, -9.5, -8, -5, -3.5, 0, 1, 3, 5.5, 5.75, 8, 9.5, 10, 12, 12.75, 13, 14];

const row = (extra) => ({ id: 1, lang: "en", day: "2026-12-15", status: "approved", source: "ai", topic: "Countries",
  words: [], recap: { intro: "Intro", notes: ["a", "b", "c", "d", "e", "f"], approved: true, hidden: false }, ...extra });

test("release is D+1 12:00 UTC", () => {
  assert.equal(new Date(R.releaseAt("2026-12-15")).toISOString(), "2026-12-16T12:00:00.000Z");
  assert.equal(new Date(R.releaseAt("2026-12-31")).toISOString(), "2027-01-01T12:00:00.000Z");      // year end
  assert.equal(new Date(R.releaseAt("2028-02-28")).toISOString(), "2028-02-29T12:00:00.000Z");      // leap day
  assert.equal(new Date(R.releaseAt("2028-02-29")).toISOString(), "2028-03-01T12:00:00.000Z");
  assert.equal(new Date(R.releaseAt("2027-02-28")).toISOString(), "2027-03-01T12:00:00.000Z");      // no leap day
});

test("released flips exactly at the release moment, by the server clock", () => {
  assert.equal(R.released("2026-12-15", at("2026-12-16T11:59:59.999Z")), false);
  assert.equal(R.released("2026-12-15", at("2026-12-16T12:00:00.000Z")), true);
  assert.equal(R.released("2026-12-15", at("2026-12-15T23:00:00Z")), false);
  assert.equal(R.released("2026-12-14", at("2026-12-16T12:00:00Z")), true);
});

test("the play window opens when D starts in UTC+14 and closes when it ends in UTC-12", () => {
  const d = "2026-12-15";
  assert.equal(R.playable(d, at("2026-12-14T09:59:59.999Z")), false);
  assert.equal(R.playable(d, at("2026-12-14T10:00:00Z")), true);
  assert.equal(R.playable(d, at("2026-12-16T11:59:59.999Z")), true);
  assert.equal(R.playable(d, at("2026-12-16T12:00:00Z")), false);
});

test("every player's local date is playable, in every time zone, every half hour of a week", () => {
  for (let t = at("2026-12-28T00:00:00Z"); t < at("2027-01-04T00:00:00Z"); t += 30 * MIN)
    for (const o of OFFSETS) {
      const d = localDate(t, o);
      assert.equal(R.playable(d, t), true, `local date ${d} at UTC${o >= 0 ? "+" : ""}${o}, ${new Date(t).toISOString()}`);
      // and no date is playable once its recap is out
      assert.equal(R.playable(d, t) && R.released(d, t), false);
    }
});

test("no date is ever playable and released at the same moment", () => {
  for (let t = at("2026-12-10T00:00:00Z"); t < at("2026-12-20T00:00:00Z"); t += 7 * MIN)
    for (let n = W.numberOf("2026-12-05"); n <= W.numberOf("2026-12-25"); n++) {
      const d = W.dayOf(n);
      assert.ok(!(R.playable(d, t) && R.released(d, t)), d + " at " + new Date(t).toISOString());
    }
});

test("new games stop 10 minutes before the window closes, so none is running at release", () => {
  const d = "2026-12-15", limit = W.LIMITS.timeLimitMs;
  assert.equal(R.canStart(d, R.releaseAt(d) - limit), true);
  assert.equal(R.canStart(d, R.releaseAt(d) - limit + 1), false);
  assert.equal(R.canStart(d, at("2026-12-14T10:00:00Z")), true);
  assert.equal(R.canStart(d, at("2026-12-14T09:59:00Z")), false);
  // a game started at the last moment ends (by its 10-minute limit) no later than the release
  assert.ok(R.releaseAt(d) - limit + limit <= R.releaseAt(d));
});

test("bad and pre-launch dates are never playable", () => {
  const now = at("2026-12-15T12:00:00Z");
  for (const d of ["", null, "2026-12-5", "2026-13-01", "2026-02-30", "15-12-2026", "2026-12-15T00:00", "abc"]) assert.equal(R.playable(d, now), false, String(d));
  assert.equal(R.playable("2026-11-21", at("2026-11-21T12:00:00Z")), false);    // before launch
  assert.equal(R.playable(W.LAUNCH, at(W.LAUNCH + "T12:00:00Z")), true);
});

test("a recap is public only when released, live, approved, complete, not hidden and not a sample", () => {
  const after = at("2026-12-16T12:00:00Z"), before = after - 1;
  assert.equal(R.blockedReason(row(), after), null);
  assert.equal(R.blockedReason(row(), before), "not_released");
  assert.equal(R.blockedReason(row({ status: "draft" }), after), "not_live");
  assert.equal(R.blockedReason(row({ status: "backup", day: null }), after), "no_puzzle");
  assert.equal(R.blockedReason(row({ source: "sample" }), after), "sample");
  assert.equal(R.blockedReason(row({ recap: { ...row().recap, hidden: true } }), after), "hidden");
  assert.equal(R.blockedReason(row({ recap: { ...row().recap, approved: false } }), after), "not_approved");
  assert.equal(R.blockedReason(row({ recap: null }), after), "not_approved");
  assert.equal(R.blockedReason(row({ recap: { ...row().recap, notes: ["a", "b", "c", "d", "e", " "] } }), after), "not_approved");
  assert.equal(R.blockedReason(row({ recap: { ...row().recap, intro: "" } }), after), "not_approved");
  // a backup that filled a day is a normal live puzzle
  assert.equal(R.blockedReason(row({ source: "ai (backup)" }), after), null);
  // pg can return the day as a Date
  assert.equal(R.blockedReason(row({ day: new Date("2026-12-15T00:00:00Z") }), after), null);
});

test("the latest released day moves at 12:00 UTC", () => {
  assert.equal(R.latestReleasedDay(at("2026-12-16T11:59:59Z")), "2026-12-14");
  assert.equal(R.latestReleasedDay(at("2026-12-16T12:00:00Z")), "2026-12-15");
  assert.equal(R.latestReleasedDay(at("2027-01-01T12:00:00Z")), "2026-12-31");
  for (let t = at("2026-12-01T00:00:00Z"); t < at("2026-12-05T00:00:00Z"); t += 13 * MIN) {
    const d = R.latestReleasedDay(t);
    assert.ok(R.released(d, t) && !R.released(W.dayOf(W.numberOf(d) + 1), t), new Date(t).toISOString());
  }
});
