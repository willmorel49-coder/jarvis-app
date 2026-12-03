/* ══════════════════════════════════════════════════════════════════════════
   03/12/2026 — Le tiroir « Côté Intégral » (maquette v5, « Go, on code » de Will).
   Une seule vue partout : la page est ce qu'on peut montrer au pharmacien ; NOTRE marge, les notes et « Comparer »
   vivent dans ce tiroir, fermé au départ, refermé à chaque changement d'écran ou d'officine.
   Son contenu n'existe dans la page QUE tiroir ouvert : il est fabriqué à l'ouverture (fonction de l'écran) et retiré à la fermeture.

   Usage par un écran (fiche, Mes clients, Produits, Étude) :
     · poser dans son HTML un repère  <i class="tir-hote" data-tir="CLE" hidden></i>   (data-barre="page" : l'écran a sa propre barre du bas)
     · appeler V2.tiroir.poser('CLE', function () { return '<html interne>'; })
   La languette (ordinateur) ou le bouton « Côté Intégral » (téléphone) n'apparaissent que si le repère est dans la page.
   V2.tiroir.ouvrir(bouton) · V2.tiroir.fermer() · V2.tiroir.ouvert() · V2.tiroir.rafraichir().
   Le tiroir est posé sur <body> ; un écran enveloppe son contenu dans ses propres classes pour garder ses styles.
   ══════════════════════════════════════════════════════════════════════════ */
(function () {
  var V2 = window.V2 = window.V2 || {};
  var S = { cle: null, fn: null, ouvert: false, opener: null, route: null, minuteur: 0 };
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var ICO_CADENAS = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  var ICO_X = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';

  function css() {
    if (document.getElementById('tir-css')) return;
    var st = document.createElement('style'); st.id = 'tir-css';
    st.textContent = [
      /* languette (ordinateur) : une seule porte, collée au bord droit */
      '.tir-lang{position:fixed;right:0;top:50%;z-index:120;width:52px;min-height:176px;margin-top:-88px;padding:16px 0;border:0;border-radius:18px 0 0 18px;display:flex;align-items:center;justify-content:center;cursor:pointer;',
      'background:radial-gradient(60px 90px at 0 0,#33406A 0,#1A2030 100%) #1A2030;color:#FFFFFF;font:800 15px/1 Inter,system-ui,sans-serif;letter-spacing:.02em;',
      'box-shadow:-12px 14px 32px rgba(26,32,48,.26),inset 1px 0 0 rgba(255,255,255,.16);transition:transform .35s cubic-bezier(.22,1,.36,1),visibility 0s}',
      '.tir-lang span{writing-mode:vertical-rl;transform:rotate(180deg);white-space:nowrap}',
      '.tir-lang:hover{transform:translateX(-5px)}',
      '.tir-lang:focus-visible,.tir-tel:focus-visible,.tir-x:focus-visible{outline:3px solid #8FB2F5;outline-offset:2px}',
      '.tir-lang[hidden],.tir-tel[hidden]{display:none}',
      'body.tir-on .tir-lang{transform:translateX(80px);visibility:hidden;transition:transform .35s cubic-bezier(.22,1,.36,1),visibility 0s .35s}',
      /* téléphone : bouton « Côté Intégral » au-dessus de la barre d'onglets (les écrans à barre propre, comme la fiche, le posent eux-mêmes) */
      '.tir-tel{display:none}',
      '@media (max-width:640px){.tir-lang{display:none}',
      '.tir-tel{display:inline-flex;align-items:center;gap:8px;position:fixed;right:12px;bottom:calc(var(--bnav-h,0px) + 12px);z-index:105;min-height:48px;padding:0 18px;border:0;border-radius:999px;cursor:pointer;',
      'background:radial-gradient(80px 40px at 20% 0,#33406A 0,#1A2030 100%) #1A2030;color:#FFFFFF;font:800 15px/1 Inter,system-ui,sans-serif;box-shadow:0 10px 26px rgba(26,32,48,.30)}',
      'body.tir-on .tir-tel{visibility:hidden}}',
      /* le tiroir */
      '.tir{position:fixed;z-index:1000;top:0;right:0;bottom:0;width:min(470px,100%);display:flex;flex-direction:column;box-sizing:border-box;border-radius:26px 0 0 26px;overflow:hidden;',
      'background:radial-gradient(300px 200px at 90% 0,#F4F8FF 0,#FFFFFF 100%) #FFFFFF;box-shadow:-24px 0 64px rgba(26,32,48,.26);visibility:hidden;transform:translateX(104%);',
      'transition:transform .55s cubic-bezier(.22,1,.36,1),visibility 0s .55s;text-align:left}',
      '.tir.on{visibility:visible;transform:none;transition:transform .55s cubic-bezier(.22,1,.36,1),visibility 0s}',
      '.tir-h{display:flex;align-items:center;gap:10px;padding:14px 14px 12px 22px;border-bottom:1px solid #E3EAF6}',
      '.tir-h h2{flex:1;min-width:0;margin:0;font:800 22px/1.15 Inter,system-ui,sans-serif;letter-spacing:-.02em;color:#1A2030}',
      '.tir-act{display:flex;gap:8px}',
      '.tir-act .tir-b,.tir-b{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 16px;border:1px solid #D5E0F6;border-radius:999px;background:#FFFFFF;color:#0B1B3F;font:700 15px/1 Inter,system-ui,sans-serif;cursor:pointer;text-decoration:none}',
      '.tir-b:hover{border-color:#0050E6;color:#0050E6}',
      '.tir-x{display:grid;place-items:center;width:48px;height:48px;border:1px solid #D5E0F6;border-radius:50%;background:#FFFFFF;color:#1A2030;cursor:pointer}',
      '.tir-c{flex:1;overflow:auto;padding:16px 18px 32px;display:grid;gap:14px;align-content:start;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}',
      '.tir-c > *{min-width:0}',
      '.tir .pha-wrap{max-width:none;margin:0;padding:0}',
      '.tir-carte{background:#FFFFFF;border:1px solid #E3EAF6;border-radius:18px;padding:16px;box-shadow:0 8px 22px rgba(26,32,48,.06)}',
      '.tir-carte > h3{margin:0 0 8px;font:800 18px/1.2 Inter,system-ui,sans-serif;letter-spacing:-.01em;color:#1A2030}',
      '.tir-vide{margin:0;color:#4A5672;font-size:15px}',
      '.tir-voile{position:fixed;inset:0;z-index:995;background:rgba(26,32,48,0);visibility:hidden;transition:background .45s ease,visibility 0s .45s}',
      '.tir-voile.on{background:rgba(26,32,48,.38);visibility:visible;transition:background .45s ease,visibility 0s}',
      '@media (min-width:641px){.tir-voile.on{background:rgba(26,32,48,.16)}}',
      '@media (max-width:640px){.tir{width:100%;border-radius:0}.tir-h{padding:10px 10px 10px 16px}.tir-c{padding:14px 12px calc(28px + env(safe-area-inset-bottom))}}',
      '@media (prefers-reduced-motion:reduce){.tir,.tir.on,.tir-lang,.tir-voile,.tir-voile.on{transition-duration:.00001s!important;transition-delay:0s!important}}'
    ].join('\n');
    document.head.appendChild(st);
  }

  function hote() { return S.cle ? document.querySelector('.tir-hote[data-tir="' + S.cle + '"]') : null; }
  function el(id) { return document.getElementById(id); }

  // La languette et le bouton du téléphone : un seul exemplaire chacun, sur <body>
  function portes() {
    css();
    var h = hote(), l = el('tir-lang'), t = el('tir-tel');
    if (!l) {
      l = document.createElement('button'); l.type = 'button'; l.id = 'tir-lang'; l.className = 'tir-lang';
      l.setAttribute('aria-expanded', 'false'); l.setAttribute('aria-controls', 'tir'); l.setAttribute('aria-label', 'Ouvrir le côté Intégral');
      l.innerHTML = '<span>Côté Intégral</span>';
      l.addEventListener('click', function () { V2.tiroir.ouvrir(l); });
      document.body.appendChild(l);
    }
    if (!t) {
      t = document.createElement('button'); t.type = 'button'; t.id = 'tir-tel'; t.className = 'tir-tel';
      t.setAttribute('aria-expanded', 'false'); t.setAttribute('aria-controls', 'tir');
      t.innerHTML = ICO_CADENAS + '<span>Côté Intégral</span>';
      t.addEventListener('click', function () { V2.tiroir.ouvrir(t); });
      document.body.appendChild(t);
    }
    l.hidden = !h;
    t.hidden = !h || h.getAttribute('data-barre') === 'page';
    if (!h && S.ouvert) V2.tiroir.fermer(true);
  }

  // Le tiroir lui-même, sur <body> : #v2-root garde une transform, un élément fixe placé dedans se calerait sur la page (même parade que Pilotage).
  // Les styles d'un écran s'appliquent en enveloppant son contenu (la fiche pose son .pha-wrap.fdr-on autour du sien).
  function coquille() {
    var d = el('tir');
    if (!d) {
      var v = document.createElement('div'); v.id = 'tir-voile'; v.className = 'tir-voile';
      v.addEventListener('click', function () { V2.tiroir.fermer(); });
      d = document.createElement('aside'); d.id = 'tir'; d.className = 'tir';
      d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'false'); d.setAttribute('aria-labelledby', 'tir-t');
      d.innerHTML = '<div class="tir-h"><h2 id="tir-t">Côté Intégral</h2><span class="tir-act" id="tir-act"></span>' +
        '<button type="button" class="tir-x" aria-label="Fermer le côté Intégral" onclick="V2.tiroir.fermer()">' + ICO_X + '</button></div><div class="tir-c" id="tir-c"></div>';
      d.setAttribute('inert', '');
      document.body.appendChild(v); document.body.appendChild(d);
    }
    return d;
  }

  function remplir() {
    var c = el('tir-c'), a = el('tir-act'); if (!c) return;
    var r = '';
    try { r = S.fn ? S.fn() : ''; } catch (e) { r = ''; if (window.console && console.warn) console.warn('[tiroir]', e); }
    if (typeof r === 'string') r = { html: r, actions: '' };
    c.innerHTML = (r && r.html) || '<div class="tir-carte"><p class="tir-vide">Rien d’interne sur cet écran.</p></div>';
    if (a) a.innerHTML = (r && r.actions) || '';
    if (r && typeof r.apres === 'function') { try { r.apres(c); } catch (e) {} }
  }

  function routeCle() { var r = V2.route || {}; return (r.name || '') + '|' + (r.param == null ? '' : r.param); }

  V2.tiroir = {
    // L'écran déclare son contenu interne (fn rend une chaîne HTML, ou { html, actions, apres })
    poser: function (cle, fn) {
      S.cle = String(cle); S.fn = fn;
      S.route = routeCle();
      // le repère est souvent inséré juste après l'appel : on regarde au tour suivant
      setTimeout(portes, 0);
      if (S.ouvert) setTimeout(remplir, 0);
    },
    ouvrir: function (depuis) {
      var h = hote(); if (!h) return;
      var d = coquille(), v = el('tir-voile');
      S.opener = depuis || document.activeElement;
      remplir();
      d.removeAttribute('inert'); d.classList.add('on'); if (v) v.classList.add('on');
      S.ouvert = true; document.body.classList.add('tir-on');
      ['tir-lang', 'tir-tel'].forEach(function (id) { var b = el(id); if (b) b.setAttribute('aria-expanded', 'true'); });
      [].forEach.call(document.querySelectorAll('[data-tir-porte]'), function (b) { b.setAttribute('aria-expanded', 'true'); });
      clearTimeout(S.minuteur);
      setTimeout(function () { var x = d.querySelector('.tir-x'); if (x && S.ouvert) { try { x.focus({ preventScroll: true }); } catch (e) { x.focus(); } } }, 80);
    },
    // vite = sans rendre le focus (changement d'écran)
    fermer: function (vite) {
      var d = el('tir'), v = el('tir-voile');
      var etait = S.ouvert;
      S.ouvert = false; document.body.classList.remove('tir-on');
      ['tir-lang', 'tir-tel'].forEach(function (id) { var b = el(id); if (b) b.setAttribute('aria-expanded', 'false'); });
      [].forEach.call(document.querySelectorAll('[data-tir-porte]'), function (b) { b.setAttribute('aria-expanded', 'false'); });
      if (d) { d.classList.remove('on'); d.setAttribute('inert', ''); }
      if (v) v.classList.remove('on');
      // le contenu interne quitte la page : tout de suite si on change d'écran, après le glissement sinon
      var vider = function () { if (S.ouvert) return; var c = el('tir-c'), a = el('tir-act'); if (c) c.innerHTML = ''; if (a) a.innerHTML = ''; };
      clearTimeout(S.minuteur);
      if (vite) vider(); else S.minuteur = setTimeout(vider, 600);
      if (etait && !vite && S.opener && S.opener.isConnected && S.opener.focus) {
        var o = S.opener;
        if (o.id === 'tir-lang' || o.id === 'tir-tel') portes();
        try { o.focus({ preventScroll: true }); } catch (e) { try { o.focus(); } catch (e2) {} }
      }
    },
    ouvert: function () { return S.ouvert; },
    rafraichir: function () { if (S.ouvert) remplir(); },
    basculer: function (depuis) { if (S.ouvert) V2.tiroir.fermer(); else V2.tiroir.ouvrir(depuis); },
    // pour les tests : la clé de l'écran et la présence du repère
    etat: function () { return { cle: S.cle, hote: !!hote(), ouvert: S.ouvert }; }
  };

  // Échap : le tiroir se ferme (les fenêtres <dialog> ouvertes par-dessus gèrent leur propre Échap)
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape' || !S.ouvert) return;
    if (document.querySelector('dialog[open]')) return;
    e.preventDefault(); V2.tiroir.fermer();
  });

  // Changement d'écran ou d'officine : le tiroir se referme et son contenu disparaît ; la languette suit le repère
  function surveiller() {
    var root = document.getElementById('v2-root');
    if (!root || !window.MutationObserver) { setTimeout(surveiller, 400); return; }
    new MutationObserver(function () {
      if (S.ouvert && routeCle() !== S.route) V2.tiroir.fermer(true);
      portes();
    }).observe(root, { childList: true });
  }
  window.addEventListener('hashchange', function () { if (S.ouvert) V2.tiroir.fermer(true); setTimeout(portes, 0); });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', surveiller); else surveiller();

  if (typeof module !== 'undefined' && module.exports) module.exports = V2.tiroir;
})();
