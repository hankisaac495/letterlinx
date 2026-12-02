// GET /api/stats?mode=classic&tz=America/New_York
// The signed-in player's Brain Booster stats for one language: rounds played, top score, day streaks, longest word.
// Days are counted in the player's own time zone.
const L = require("./_lib.js");

// POST /api/stats { e, h, p, g, l }   (from embed.js and the game in embed mode; no sign-in, any website)
// Counts one event of an embedded game: e = view (the card was seen), open (the pop-up opened), start (a round started)
// or finish (a round ended); h = the publisher's website, p = their partner ID (optional), g = game, l = language.
const EMBED_EVENTS = { view: "views", open: "opens", start: "starts", finish: "finishes" };
const EMBED_GAMES = ["daily", "booster", "wordfinder", "menu"];
async function embedEvent(req, res, p) {
  const b = L.body(req), col = EMBED_EVENTS[b.e];
  if (!col) return res.status(400).json({ error: "bad_event" });
  const host = String(b.h || "").toLowerCase().replace(/^www\./, "").replace(/[^a-z0-9.:-]/g, "").slice(0, 100) || "unknown";
  const partner = String(b.p || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40);
  const game = EMBED_GAMES.includes(b.g) ? b.g : "menu", lang = b.l === "es" ? "es" : "en";
  await p.query(`insert into embed_stats (day, partner, host, game, lang, ${col}) values (current_date, $1, $2, $3, $4, 1)
                 on conflict (day, partner, host, game, lang) do update set ${col} = embed_stats.${col} + 1`, [partner, host, game, lang]);
  return res.status(204).end();
}

const validZone = (tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } };

module.exports = L.route(async (req, res, p) => {
  if (req.method === "OPTIONS" || req.method === "POST") {                 // embed events come from other websites
    res.setHeader("access-control-allow-origin", "*");
    res.setHeader("access-control-allow-methods", "POST");
    res.setHeader("access-control-allow-headers", "content-type");
    return req.method === "OPTIONS" ? res.status(204).end() : embedEvent(req, res, p);
  }
  if (req.method !== "GET") return res.status(405).json({ error: "method_not_allowed" });
  const me = await L.currentPlayer(req, p);
  if (!me) return res.status(401).json({ error: "signed_out" });
  const q = req.query || {};
  const mode = L.modes[q.mode] ? q.mode : "classic";
  const tz = typeof q.tz === "string" && q.tz.length < 64 && validZone(q.tz) ? q.tz : "UTC";

  const [sum, days, word] = await Promise.all([
    p.query("select count(*)::int as played, coalesce(max(score), 0)::int as top from games where player_id = $1 and mode = $2 and game is null", [me.id, mode]),
    p.query(`select distinct to_char(played_at at time zone $3, 'YYYY-MM-DD') as d from games
              where player_id = $1 and mode = $2 and game is null order by d`, [me.id, mode, tz]),
    p.query(`select w from games g, jsonb_array_elements_text(g.words) w
              where g.player_id = $1 and g.mode = $2 and g.game is null order by length(w) desc, g.played_at asc limit 1`, [me.id, mode]),
  ]);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return res.status(200).json({ mode, played: sum.rows[0].played, top: sum.rows[0].top, days: days.rows.map((x) => x.d), today,
    longest: word.rows[0] ? word.rows[0].w : "" });
});
