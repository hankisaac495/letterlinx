/*! LetterLinx embed: free word games for your website. Get the code at https://www.letterlinx.com/embed/
 *
 *   <div class="letterlinx" data-game="daily" data-lang="en"></div>
 *   <script async src="https://www.letterlinx.com/embed.js"></script>
 *
 * data-game     daily | booster | wordfinder | menu (the Games screen)          default: menu
 * data-lang     en (LetterLinx) | es (Letra Linx)                                default: en
 * data-theme    light | dark | auto (follows the player's device)                default: auto
 * data-style    card | button | inline (the game right on the page, no pop-up)   default: card
 * data-label    the button's text                                                default: depends on the game
 * data-partner  your partner ID from LetterLinx, so your plays are counted for you (letters, numbers, - and _)
 * data-height   inline only: the frame's height in pixels                        default: 720
 *
 * The card or button opens the game in a pop-up over the page. It closes with the X button, the Esc key, or a tap
 * outside it. Players play as guests; signing in to save scores opens LetterLinx.com in a new tab.
 */
(function () {
  "use strict";
  if (window.LetterLinxEmbed) { window.LetterLinxEmbed.scan(); return; }

  var script = document.currentScript || (function () { var s = document.querySelectorAll('script[src*="embed.js"]'); return s[s.length - 1]; })();
  var ORIGIN = "https://www.letterlinx.com";
  try { if (script && script.src) ORIGIN = new URL(script.src).origin; } catch (e) {}
  var HOST = (location.hostname || "").replace(/^www\./, "");

  var T = {
    en: { brand: "LetterLinx", open: "Open LetterLinx.com", close: "Close", free: "Free · no sign-up needed",
      daily: ["Linx Daily", "Same letters for everyone. A new game every day.", "Play today's game"],
      booster: ["Brain Booster", "A fresh board every round. Beat the clock.", "Play Brain Booster"],
      wordfinder: ["Linx WordFinder", "Six hidden words on one topic, every day.", "Play today's puzzle"],
      menu: ["LetterLinx", "Three free word games. Link letters, find words.", "Play LetterLinx"] },
    es: { brand: "Letra Linx", open: "Abrir LetterLinx.com", close: "Cerrar", free: "Gratis · sin registro",
      daily: ["Linx Diario", "Las mismas letras para todos. Un juego nuevo cada día.", "Jugar el juego de hoy"],
      booster: ["Brain Booster", "Un tablero nuevo en cada ronda. Gánale al reloj.", "Jugar Brain Booster"],
      wordfinder: ["Linx WordFinder", "Seis palabras ocultas sobre un tema, cada día.", "Jugar el reto de hoy"],
      menu: ["Letra Linx", "Tres juegos de palabras gratis. Une letras, encuentra palabras.", "Jugar a Letra Linx"] }
  };

  function config(el) {
    var d = el.dataset || {}, pick = function (v, list, def) { return list.indexOf(v) >= 0 ? v : def; };
    var lang = pick(d.lang, ["en", "es"], "en");
    return {
      game: pick(d.game, ["daily", "booster", "wordfinder", "menu"], "menu"), lang: lang,
      theme: pick(d.theme, ["light", "dark", "auto"], "auto"), style: pick(d.style, ["card", "button", "inline"], "card"),
      label: d.label || "", height: Math.max(480, Math.min(1200, parseInt(d.height, 10) || 720)),
      partner: String(d.partner || "").toLowerCase().replace(/[^a-z0-9_-]/g, "").slice(0, 40)
    };
  }

  // counts an event for the publisher report (view, open; rounds are counted by the game itself)
  function count(e, c) {
    try { navigator.sendBeacon(ORIGIN + "/api/stats", JSON.stringify({ e: e, h: HOST, p: c.partner, g: c.game, l: c.lang })); } catch (x) {}
  }
  function gameUrl(c) {
    var q = new URLSearchParams({ embed: "1", game: c.game, host: HOST });
    if (c.theme !== "auto") q.set("theme", c.theme);
    if (c.partner) q.set("partner", c.partner);
    return ORIGIN + (c.lang === "es" ? "/es" : "") + (c.game === "wordfinder" ? "/wordfinder/" : "/") + "?" + q.toString();
  }
  function siteUrl(c) {
    var q = new URLSearchParams({ utm_source: c.partner || HOST || "embed", utm_medium: "embed", utm_campaign: c.game });
    return ORIGIN + (c.lang === "es" ? "/es/" : "/") + "?" + q.toString();
  }
  function esc(s) { return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;"); }

  var FONT = 'font-family: Nunito, ui-rounded, "Segoe UI", system-ui, -apple-system, sans-serif;';
  var MARK = '<span class="mark" aria-hidden="true"><i>L</i><i>I</i><i>N</i><i>X</i></span>';
  var BASE_CSS =
    ':host { all: initial; display: block; ' + FONT + ' }' +
    '.mark { display: inline-grid; grid-template-columns: repeat(2, var(--m, 22px)); gap: calc(var(--m, 22px) * .12); flex: none; }' +
    '.mark i { display: grid; place-items: center; width: var(--m, 22px); height: var(--m, 22px); border-radius: calc(var(--m, 22px) * .26); background: #F2A900; color: #2B1E00;' +
    '  font-style: normal; font-weight: 900; font-size: calc(var(--m, 22px) * .6); line-height: 1; box-shadow: 0 2px 0 #916500; }' +
    'button { font: inherit; cursor: pointer; }';

  // --- the card, the button, or the game inline ---
  function render(el) {
    if (el.__llx) return; el.__llx = true;
    var c = config(el), t = T[c.lang], g = t[c.game], label = c.label || g[2];
    var root = el.attachShadow ? el.attachShadow({ mode: "open" }) : el;
    if (c.style === "inline") {
      root.innerHTML = '<style>' + BASE_CSS + ':host { max-width: 460px; margin: 0 auto; }' +
        'iframe { display: block; width: 100%; height: ' + c.height + 'px; border: 0; border-radius: 18px; background: #E7EFF2; box-shadow: 0 6px 24px rgba(11,28,34,.18); }</style>' +
        '<iframe title="' + esc(g[0]) + '" src="' + esc(gameUrl(c)) + '" loading="lazy" allow="clipboard-write; web-share; autoplay"></iframe>';
      seen(el, c); return;
    }
    var css = '<style>' + BASE_CSS +
      '.card { display: flex; align-items: center; gap: 16px; max-width: 520px; box-sizing: border-box; padding: 18px 20px; border-radius: 20px; color: #fff;' +
      '  background: radial-gradient(130% 140% at 15% 20%, #0F7C8C 0%, #0C6B7A 45%, #07434D 100%); box-shadow: 0 6px 22px rgba(11,28,34,.22); }' +
      '.card .mark { --m: 26px; }' +
      ':host { container-type: inline-size; }' +
      '.txt { flex: 1 1 160px; min-width: 0; } .name { font-weight: 900; font-size: 22px; line-height: 1.15; } .line { font-size: 15px; line-height: 1.35; color: #D6ECEF; margin-top: 3px; }' +
      '.free { font-size: 12px; letter-spacing: .04em; color: #FFBE2E; font-weight: 800; margin-top: 6px; text-transform: uppercase; }' +
      '.play { flex: none; border: 0; border-radius: 14px; padding: 12px 18px; background: #FFBE2E; color: #2B1E00; font-weight: 900; font-size: 16px; box-shadow: 0 4px 0 #99721C; }' +
      '.play:hover { filter: brightness(1.05); } .play:active { transform: translateY(2px); box-shadow: 0 2px 0 #99721C; }' +
      '.play:focus-visible, .solo:focus-visible { outline: 3px solid #5CC7D6; outline-offset: 3px; }' +
      '.solo { display: inline-flex; align-items: center; gap: 10px; border: 0; border-radius: 14px; padding: 11px 18px 11px 12px; background: #0C6B7A; color: #fff;' +
      '  font-weight: 900; font-size: 16px; box-shadow: 0 4px 0 #07434D; } .solo .mark { --m: 15px; }' +
      '@container (max-width: 440px) { .card { flex-wrap: wrap; } .play { width: 100%; } }' +
      '</style>';
    if (c.style === "button") root.innerHTML = css + '<button class="solo" type="button">' + MARK + esc(label) + '</button>';
    else root.innerHTML = css + '<div class="card">' + MARK + '<div class="txt"><div class="name">' + esc(g[0]) + '</div><div class="line">' + esc(g[1]) +
      '</div><div class="free">' + esc(t.free) + '</div></div><button class="play" type="button">' + esc(label) + '</button></div>';
    root.querySelector("button").addEventListener("click", function (e) { open(c, e.currentTarget); });
    seen(el, c);
  }
  // a view is counted once, when at least half the card is on screen
  function seen(el, c) {
    if (!("IntersectionObserver" in window)) return count("view", c);
    var io = new IntersectionObserver(function (es) { if (es.some(function (x) { return x.isIntersecting; })) { io.disconnect(); count("view", c); } }, { threshold: 0.5 });
    io.observe(el);
  }

  // --- the pop-up ---
  var current = null;
  function open(c, from) {
    if (current) return;
    var t = T[c.lang], g = t[c.game];
    var host = document.createElement("div");
    host.setAttribute("data-letterlinx-popup", "");
    host.style.cssText = "position:fixed;inset:0;z-index:2147483646;";
    var root = host.attachShadow ? host.attachShadow({ mode: "open" }) : host;
    root.innerHTML = '<style>' + BASE_CSS +
      ':host { position: fixed; inset: 0; }' +
      '.back { position: absolute; inset: 0; background: rgba(7,20,25,.62); opacity: 0; transition: opacity .2s; }' +
      '.box { position: absolute; left: 50%; top: 50%; width: min(440px, calc(100vw - 32px)); height: min(860px, calc(100vh - 32px)); transform: translate(-50%, -48%); opacity: 0;' +
      '  transition: opacity .2s, transform .2s; display: flex; flex-direction: column; border-radius: 22px; overflow: hidden; background: #0C6B7A; box-shadow: 0 24px 70px rgba(0,0,0,.45); }' +
      ':host(.on) .back { opacity: 1; } :host(.on) .box { opacity: 1; transform: translate(-50%, -50%); }' +
      '.bar { display: flex; align-items: center; gap: 10px; padding: 8px 8px 8px 14px; color: #fff; flex: none; }' +
      '.bar .mark { --m: 13px; } .ttl { flex: 1; font-weight: 900; font-size: 16px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }' +
      '.ext { color: #D6ECEF; font-size: 13px; font-weight: 700; text-decoration: none; padding: 6px 8px; border-radius: 8px; white-space: nowrap; } .ext:hover { background: rgba(255,255,255,.12); }' +
      '.x { width: 36px; height: 36px; border: 0; border-radius: 50%; background: rgba(255,255,255,.14); color: #fff; font-size: 22px; line-height: 1; display: grid; place-items: center; }' +
      '.x:hover { background: rgba(255,255,255,.24); } .x:focus-visible, .ext:focus-visible { outline: 3px solid #FFBE2E; outline-offset: 2px; }' +
      'iframe { flex: 1; width: 100%; border: 0; background: #E7EFF2; }' +
      '@media (max-width: 420px) { .verb { display: none; } }' +
      '@media (max-width: 600px), (max-height: 560px) { .box { width: 100vw; height: 100vh; height: 100dvh; border-radius: 0; } }' +
      '@media (prefers-reduced-motion: reduce) { .back, .box { transition: none; } }' +
      '</style>' +
      '<div class="back"></div>' +
      '<div class="box" role="dialog" aria-modal="true" aria-label="' + esc(g[0]) + '">' +
      '  <div class="bar">' + MARK + '<span class="ttl">' + esc(g[0]) + '</span>' +
      '    <a class="ext" href="' + esc(siteUrl(c)) + '" target="_blank" rel="noopener"><span class="verb">' + esc(t.open.replace(/LetterLinx\.com$/, "")) + '</span>LetterLinx.com ↗</a>' +
      '    <button class="x" type="button" aria-label="' + esc(t.close) + '">×</button></div>' +
      '  <iframe title="' + esc(g[0]) + '" src="' + esc(gameUrl(c)) + '" allow="clipboard-write; web-share; autoplay"></iframe>' +
      '</div>';
    document.body.appendChild(host);
    var overflow = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";                 // the page behind doesn't scroll
    var x = root.querySelector(".x");
    function close() {
      if (!current) return; current = null;
      document.removeEventListener("keydown", key, true);
      document.documentElement.style.overflow = overflow;
      host.remove();
      if (from && from.focus) from.focus();
    }
    function key(e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "Tab") {                                     // keep the keyboard inside the pop-up
        var f = [root.querySelector(".ext"), root.querySelector("iframe"), x], i = f.indexOf(root.activeElement || document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); x.focus(); } else if (!e.shiftKey && i === f.length - 1) { e.preventDefault(); f[0].focus(); }
      }
    }
    x.addEventListener("click", close);
    root.querySelector(".back").addEventListener("click", close);
    document.addEventListener("keydown", key, true);
    current = { close: close };
    requestAnimationFrame(function () { requestAnimationFrame(function () { host.classList.add("on"); x.focus(); }); });   // fade in
    count("open", c);
  }

  function scan() {
    var els = document.querySelectorAll(".letterlinx:not([data-letterlinx-ready])");
    for (var i = 0; i < els.length; i++) { els[i].setAttribute("data-letterlinx-ready", ""); render(els[i]); }
  }
  window.LetterLinxEmbed = {
    scan: scan,
    // open a game from your own button: LetterLinxEmbed.open({ game: "daily", lang: "en", partner: "yourid" })
    open: function (o) { var d = document.createElement("div"); for (var k in (o || {})) d.dataset[k] = o[k]; open(config(d)); },
    close: function () { if (current) current.close(); }
  };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
})();
