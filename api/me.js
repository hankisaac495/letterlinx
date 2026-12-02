// GET /api/me     -> signed-in player's profile and top rounds
// PATCH /api/me   -> update first name, last name, email, mailing address (and publisher: true/false, site)
// PATCH /api/me { partnerId } -> a publisher changes their partner ID (the Publishers page)
// DELETE /api/me  -> delete the account and every saved round
const L = require("./_lib.js");

module.exports = L.route(async (req, res, p) => {
  const player = await L.currentPlayer(req, p);
  if (!player) return res.status(401).json({ error: "signed_out" });

  if (req.method === "GET") return res.status(200).json(await L.profile(p, player));

  if (req.method === "PATCH" && "partnerId" in L.body(req) && !("email" in L.body(req))) {
    if (!player.publisher) return res.status(403).json({ error: "not_publisher" });
    const id = L.partnerSlug(L.body(req).partnerId);
    if (id.length < 3) return res.status(400).json({ error: "bad_partner" });
    try { const r = await p.query("update players set partner_id = $2 where id = $1 returning *", [player.id, id]); return res.status(200).json(await L.profile(p, r.rows[0])); }
    catch (e) { if (e.code === "23505") return res.status(409).json({ error: "partner_taken" }); throw e; }
  }

  if (req.method === "PATCH") {
    const b = L.body(req), email = L.clean(b.email, 120);
    const pub = b.publisher === true ? L.readSite(b.site) : null;
    if (pub && pub.error) return res.status(400).json({ error: pub.error });
    if (!L.EMAIL.test(email)) return res.status(400).json({ error: "bad_email" });
    const addr = "address" in b ? L.readAddress(b.address) : null;     // left out: keep the saved address
    if (addr && addr.error) return res.status(400).json({ error: addr.error });
    try {
      // a changed email has to be confirmed again
      const changed = email.toLowerCase() !== player.email.toLowerCase();
      const r = await p.query(
        `update players set first_name = $1, last_name = $2, email = $3, email_verified = email_verified and not $5,
           email_opt_in = coalesce($6, email_opt_in),
           opt_in_at = case when $6 is true and not email_opt_in then now() when $6 is false then null else opt_in_at end,
           lang = coalesce($7, lang),
           address = case when $8 then $9::jsonb else address end
         where id = $4 returning *`,
        [L.clean(b.first, 40), L.clean(b.last, 40), email, player.id, changed, typeof b.optIn === "boolean" ? b.optIn : null, b.lang ? L.langOf(b.lang) : null,
         !!addr, addr && addr.address ? JSON.stringify(addr.address) : null]);
      let row = r.rows[0];
      if (pub) row = await L.makePublisher(p, row, pub.site);
      else if (b.publisher === false && row.publisher) row = (await p.query("update players set publisher = false where id = $1 returning *", [player.id])).rows[0];
      r.rows[0] = row;
      let emailSent = true;
      if (changed && L.MAIL_ON) {
        await p.query("delete from email_codes where player_id = $1", [player.id]);
        emailSent = (await L.sendCode(p, r.rows[0], "verify", b.lang)) === "sent";
      }
      return res.status(200).json({ ...(await L.profile(p, r.rows[0])), emailSent });
    } catch (e) {
      if (e.code === "23505") return res.status(409).json({ error: "email_taken" });
      throw e;
    }
  }

  if (req.method === "DELETE") {
    await p.query("delete from players where id = $1", [player.id]); // sessions and games go with it
    await L.endSession(req, res, p);
    return res.status(200).json({ ok: true });
  }
  return res.status(405).json({ error: "method_not_allowed" });
});
