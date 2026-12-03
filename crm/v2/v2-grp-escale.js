/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Groupements de l'espace ESCALE (V2.pages.grpEscale) — 03/12/2026
   Décision de Will (03/12) : V1 « classement » + V2 « carte » des maquettes Groupements Escale réunies en UN écran :
   à gauche le poids de chaque groupement dans le CA Escale (barre découpée par commercial),
   à droite la carte des officines Escale, une couleur par groupement. Toucher un groupement
   l'isole sur la carte et déplie ses officines ; toucher une officine ouvre sa fiche.
   Branché par v2-pharma.js (sous-vue « groupements ») quand V2_BRAND.escale ; ailleurs, rien ne change.
   Données : V2.pharmacies et V2.sales déjà bornés au périmètre Escale par v2-boot (applyEscalePerimeter).
   Fond de carte : departements-contours.json (IGN Admin Express, Licence ouverte), même projection
   que v2-infos-concurrents.js. Préfixe CSS : ges-.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  V2.pages = V2.pages || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var NOG = 'Sans groupement', DORM = '__dorm';
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  var MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var COUL = { Guy: '#0B6E8F', Tiffany: '#6B5BD2', Philippe: '#1E9E78', Germain: '#7B8CAA' };
  var PAL = ['#0B6E8F', '#4F46E5', '#1E9E78', '#0EA5E9', '#8B5CF6', '#2F5DA8', '#5CCBA0', '#B7791F'];
  var IDF = { '75': 1, '77': 1, '78': 1, '91': 1, '92': 1, '93': 1, '94': 1, '95': 1 };
  var st = { c: '', g: null, zoom: 'tout', plus: false, tout: false };
  var CONT = null, contEtat = '';

  function fr(n, d) { return Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function eur(v) { var a = Math.abs(v); if (a >= 1e6) return fr(v / 1e6, 2) + ' M€'; if (a >= 1e3) return fr(Math.round(v / 1e3)) + ' k€'; return fr(Math.round(v)) + ' €'; }
  function somme(a) { var s = 0; for (var i = 0; i < a.length; i++) s += a[i]; return s; }
  function sansGrp(g) { g = String(g || '').trim(); return !g || g === '—' || g === '-' || /PAS un groupement/i.test(g); }

  // ── Données : une ligne par officine Escale (CA par mois, par commercial) ──
  function donnees() {
    var comms = (V2.ESCALE_COMMS || []).slice(), an = 0, ph = V2.pharmacies || [], ventes = V2.sales || [];
    ventes.forEach(function (s) { if (s.year > an) an = s.year; });
    var parId = {}, mois = {};
    ph.forEach(function (p) {
      parId[String(p.id)] = { id: String(p.id), n: p.name || '', v: p.ville || '', cp: String(p.cp || ''), g: sansGrp(p.groupement) ? '' : String(p.groupement).trim(),
        lat: p.lat, lng: p.lng, comms: (p.comms || []).filter(function (c) { return comms.indexOf(c) >= 0; }), ser: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], cc: {}, T: 0 };
    });
    ventes.forEach(function (s) {
      if (s.year !== an) return;
      var o = parId[String(s.pharmacyId)], m = +s.month, v = +s.mntNetHt || 0; if (!o || !(m >= 1 && m <= 12)) return;
      o.ser[m - 1] += v; o.T += v; o.cc[s.commercial] = (o.cc[s.commercial] || 0) + v; mois[m] = 1;
    });
    var ms = Object.keys(mois).map(Number).sort(function (a, b) { return a - b; }), dern = ms.length ? ms[ms.length - 1] : 0;
    var offs = Object.keys(parId).map(function (k) {
      var o = parId[k], best = '', bv = -Infinity;
      Object.keys(o.cc).forEach(function (c) { if (o.cc[c] > bv) { bv = o.cc[c]; best = c; } });
      o.p = best || o.comms[0] || '';
      o.L = 0; o.P = 0;
      for (var i = 0; i < 3; i++) { if (dern - 1 - i >= 0) o.L += o.ser[dern - 1 - i]; if (dern - 4 - i >= 0) o.P += o.ser[dern - 4 - i]; }
      o.dorm = o.T > 0 && o.L <= 0;
      return o;
    });
    var cs = comms.filter(function (c) { return offs.some(function (o) { return o.p === c; }); });
    return { offs: offs, an: an, mois: ms, dern: dern, comms: cs };
  }
  function regrouper(list, comms) {
    var G = {};
    list.forEach(function (o) {
      var k = o.g || NOG, g = G[k];
      if (!g) { g = G[k] = { name: k, nog: !o.g, n: 0, ca: 0, L: 0, P: 0, bc: {}, offs: [], dorm: 0 }; comms.forEach(function (c) { g.bc[c] = 0; }); }
      g.n++; g.ca += o.T; g.L += o.L; g.P += o.P; g.offs.push(o); if (o.p) g.bc[o.p] = (g.bc[o.p] || 0) + o.T; if (o.dorm) g.dorm++;
    });
    return Object.keys(G).map(function (k) { var g = G[k]; g.evo = g.P > 0 ? g.L / g.P - 1 : null; g.offs.sort(function (a, b) { return b.T - a.T; }); return g; });
  }

  // ── Fond de carte (chargé une fois) ──
  function chargerFond() {
    if (contEtat) return; contEtat = 'charge';
    fetch('departements-contours.json?v=' + (window.V2_VER || ''), { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw 0; return r.json(); })
      .then(function (j) { CONT = j; contEtat = 'pret'; }).catch(function () { contEtat = 'rate'; })
      .then(function () { if (V2.route && V2.route.name === 'pharma' && document.getElementById('ges-root')) dessiner(); });
  }
  function proj(o) { return [(o.lng - CONT.lon0) * CONT.c * CONT.k, (CONT.lat0 - o.lat) * CONT.k]; }
  function cadre(pts) {
    // Cadre tiré des officines elles-mêmes : on écarte 1 % de chaque bord pour qu'une officine isolée n'écrase pas la carte.
    if (!pts.length) return null;
    var xs = pts.map(function (q) { return q[0]; }).sort(function (a, b) { return a - b; }), ys = pts.map(function (q) { return q[1]; }).sort(function (a, b) { return a - b; });
    var cut = pts.length > 60 ? Math.floor(pts.length * 0.01) : 0;
    var x0 = xs[cut], x1 = xs[xs.length - 1 - cut], y0 = ys[cut], y1 = ys[ys.length - 1 - cut];
    var w = Math.max(x1 - x0, 20), h = Math.max(y1 - y0, 20), m = Math.max(w, h) * 0.08;
    // proportions de la boîte : 4/3 au plus large
    w += 2 * m; h += 2 * m; x0 -= m; y0 -= m;
    if (w / h < 1) { var dx = (h - w) / 2; x0 -= dx; w = h; } else if (w / h > 1.5) { var dy = (w / 1.5 - h) / 2; y0 -= dy; h = w / 1.5; }
    return [x0, y0, w, h];
  }

  function chip(e, lib) {
    if (e === null || !isFinite(e)) return '<span class="ges-chip">—</span>';
    var up = e >= 0; return '<span class="ges-chip' + (up ? ' up' : ' dn') + '" title="' + esc(lib) + '">' + (up ? '▲ +' : '▼ −') + fr(Math.abs(e * 100)) + ' %</span>';
  }

  function corps() {
    var D = donnees(), comms = D.comms;
    if (st.c && comms.indexOf(st.c) < 0) st.c = '';
    var L = st.c ? D.offs.filter(function (o) { return o.p === st.c; }) : D.offs;
    var A = regrouper(L, comms), R = A.filter(function (g) { return !g.nog; }).sort(function (a, b) { return b.ca - a.ca; }), ng = A.filter(function (g) { return g.nog; })[0];
    var total = somme(L.map(function (o) { return o.T; })), mx = R.length ? R[0].ca : 1, top5 = somme(R.slice(0, 5).map(function (g) { return g.ca; }));
    var dorm = L.filter(function (o) { return o.dorm; });
    var per = D.mois.length ? (D.mois[0] === D.dern ? MOIS[D.dern - 1] : MOIS[D.mois[0] - 1] + ' à ' + MOIS[D.dern - 1]) + ' ' + D.an : '';
    var evoLib = D.dern >= 6 ? MC[D.dern - 3] + ' à ' + MC[D.dern - 1] + ' comparé à ' + MC[D.dern - 6] + ' à ' + MC[D.dern - 4] : '';
    var sel = st.g, couleur = {}; R.slice(0, 8).forEach(function (g, i) { couleur[g.name] = PAL[i]; });
    var gSel = sel === DORM ? { name: 'Sans achat récent', n: dorm.length, ca: somme(dorm.map(function (o) { return o.T; })), offs: dorm.slice().sort(function (a, b) { return b.T - a.T; }), evo: null, dorm: dorm.length, nog: true } :
      (sel ? A.filter(function (g) { return g.name === sel; })[0] : null);
    if (sel && !gSel) { st.g = sel = null; }
    var dans = function (o) { return !sel || (sel === DORM ? o.dorm : (o.g || NOG) === sel); };

    // Filtre commercial (seulement s'il y a plusieurs commerciaux dans les données)
    var filtre = comms.length > 1 ? '<div class="ges-seg" role="group" aria-label="Commercial">' + ['', ].concat(comms).map(function (c) {
      return '<button type="button" data-ges-c="' + esc(c) + '" aria-pressed="' + (st.c === c) + '" onclick="V2.gesAct(this)">' + (c ? '<i style="background:' + (COUL[c] || '#94A3B8') + '"></i>' + esc(c) : 'Tous') + '</button>';
    }).join('') + '</div>' : '';

    var kpis = '<div class="ges-kpis">' + [
      [fr(L.length), 'officines clientes' + (st.c ? ' suivies par ' + st.c : '')],
      [eur(total), 'CA Escale, ' + per],
      [fr(R.length), 'groupements d\'achat'],
      [fr(total ? top5 / total * 100 : 0) + ' %', 'du CA dans les 5 premiers groupements']
    ].map(function (k) { return '<div class="ges-kpi"><b>' + k[0] + '</b><span>' + esc(k[1]) + '</span></div>'; }).join('') + '</div>';

    function barres(g) { return comms.map(function (c) { var w = g.ca > 0 ? Math.max(0, g.bc[c] || 0) / g.ca * 100 : 0; return w > 0 ? '<i style="width:' + w.toFixed(2) + '%;background:' + (COUL[c] || '#94A3B8') + '" title="' + esc(c) + '"></i>' : ''; }).join(''); }
    function listeOff(g) {
      var lst = st.tout ? g.offs : g.offs.slice(0, 8);
      return '<div class="ges-offs">' + lst.map(function (o) {
        return '<button type="button" class="ges-of" data-ges-o="' + esc(o.id) + '" onclick="V2.gesAct(this)"><span class="ges-of-n">' + esc(o.n) + '<small>' + esc(o.v) + (o.cp ? ' · ' + esc(o.cp) : '') + (o.p ? ' · ' + esc(o.p) : '') + (o.dorm ? ' · <em>aucun achat sur 3 mois</em>' : '') + '</small></span><b>' + eur(o.T) + '</b></button>';
      }).join('') + (g.offs.length > 8 ? '<button type="button" class="ges-plus" data-ges-tout="1" onclick="V2.gesAct(this)">' + (st.tout ? 'Réduire' : 'Voir les ' + g.offs.length + ' officines') + '</button>' : '') + '</div>';
    }
    function ligne(g, rk) {
      var on = sel === g.name;
      return '<div class="ges-it' + (on ? ' on' : '') + (sel && !on ? ' off' : '') + '"><button type="button" class="ges-rang' + (g.nog ? ' nog' : '') + (on ? ' sel' : '') + '" data-ges-g="' + esc(g.name) + '" aria-expanded="' + on + '" onclick="V2.gesAct(this)">' +
        '<span class="ges-rk">' + (couleur[g.name] ? '<i style="background:' + couleur[g.name] + '"></i>' : '') + rk + '</span>' +
        '<span class="ges-nm">' + esc(g.name) + '<small>' + g.n + ' officine' + (g.n > 1 ? 's' : '') + (g.dorm ? ' · ' + g.dorm + ' sans achat récent' : '') + '</small></span>' +
        (g.name === DORM ? '<span class="ges-bar ges-bar-vide"></span>' : '<span class="ges-bar"><span class="ges-fill" style="width:' + (mx > 0 ? Math.max(0, g.ca) / mx * 100 : 0).toFixed(2) + '%">' + barres(g) + '</span></span>') +
        '<span class="ges-val">' + eur(g.ca) + '</span><span class="ges-ev">' + chip(g.evo, evoLib) + '</span></button>' + (on ? listeOff(g) : '') + '</div>';
    }
    var vus = st.plus ? R : R.slice(0, 12);
    if (sel && sel !== NOG && sel !== DORM && vus.indexOf(gSel) < 0) vus = vus.concat([gSel]);
    var leg = comms.length > 1 ? '<div class="ges-leg">' + comms.map(function (c) { return '<span><i style="background:' + (COUL[c] || '#94A3B8') + '"></i>' + esc(c) + '</span>'; }).join('') + '</div>' : '';
    var classement = '<section class="ges-card ges-cl" aria-label="Classement des groupements"><div class="ges-cl-hd"><h2>Poids des groupements</h2>' + leg + '</div>' +
      vus.map(function (g) { return ligne(g, R.indexOf(g) + 1); }).join('') +
      (R.length > 12 ? '<button type="button" class="ges-plus" data-ges-plus="1" onclick="V2.gesAct(this)">' + (st.plus ? 'Réduire la liste' : 'Voir les ' + (R.length - 12) + ' autres groupements') + '</button>' : '') +
      '<h3 class="ges-trous">Où sont les trous</h3>' +
      (ng ? ligne(ng, '·') : '') +
      (dorm.length ? ligne({ name: DORM, nog: true, n: dorm.length, ca: somme(dorm.map(function (o) { return o.T; })), offs: gSel && sel === DORM ? gSel.offs : [], evo: null, dorm: 0, bc: {} }, '·').replace('>' + DORM + '<small>', '>Sans achat sur les 3 derniers mois<small>') : '') +
      '</section>';

    // Carte
    var carte;
    if (contEtat === 'rate') carte = '<div class="ges-vide">Le fond de carte n\'a pas pu se charger. Le classement reste juste.</div>';
    else if (!CONT) carte = '<div class="ges-vide"><div class="v2-spinner"></div>Chargement de la carte…</div>';
    else {
      var pts = L.filter(function (o) { return typeof o.lat === 'number' && typeof o.lng === 'number'; });
      var base = st.zoom === 'idf' ? pts.filter(function (o) { return IDF[o.cp.slice(0, 2)]; }) : pts;
      var bx = cadre(base.map(proj)) || [0, 0, 600, 600];
      var hors = pts.filter(function (o) { var q = proj(o); return q[0] < bx[0] || q[0] > bx[0] + bx[2] || q[1] < bx[1] || q[1] > bx[1] + bx[3]; }).length;
      var mxT = Math.max.apply(null, pts.map(function (o) { return o.T; }).concat([1])), k = bx[2] / 600;
      var deps = Object.keys(CONT.deps || {}).map(function (d) { return '<path class="ges-dep" d="' + CONT.deps[d].d + '"/>'; }).join('');
      var tri = pts.slice().sort(function (a, b) { return (dans(a) ? 1 : 0) - (dans(b) ? 1 : 0) || b.T - a.T; });
      var pt = tri.map(function (o) {
        var q = proj(o), r = (4.5 + Math.sqrt(Math.max(o.T, 0) / mxT) * 8) * k, on = dans(o), c = couleur[o.g || NOG] || '#B6C0CF';
        return '<circle class="ges-pt ' + (on ? 'on' : 'eteint') + (o.g ? '' : ' nog') + '" data-ges-o="' + esc(o.id) + '" cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + r.toFixed(2) + '"' + (o.g ? ' fill="' + c + '"' : '') + ' vector-effect="non-scaling-stroke" onclick="V2.gesAct(this)"><title>' + esc(o.n + ' · ' + o.v + ' · ' + (o.g || NOG) + ' · ' + eur(o.T)) + '</title></circle>';
      }).join('');
      carte = '<svg class="ges-svg" viewBox="' + bx.map(function (x) { return x.toFixed(1); }).join(' ') + '" role="img" aria-label="Carte des officines Escale">' + deps + pt + '</svg>' +
        (hors ? '<div class="ges-hors">' + hors + ' officine' + (hors > 1 ? 's' : '') + ' hors du cadre</div>' : '');
    }
    var titreCarte = gSel ? '<b>' + esc(gSel.name === DORM ? 'Sans achat sur les 3 derniers mois' : gSel.name) + '</b> : ' + gSel.n + ' officine' + (gSel.n > 1 ? 's' : '') + ', ' + eur(gSel.ca) + '. <button type="button" class="ges-clr" data-ges-clr="1" onclick="V2.gesAct(this)">Tout afficher</button>' :
      'Une couleur par groupement (les 8 premiers), gris pour les autres, cercle vide sans groupement. La taille suit le CA.';
    var blocCarte = '<section class="ges-card ges-map" aria-label="Carte"><div class="ges-map-hd"><div><h2>Sur la carte</h2><p class="ges-mut">' + titreCarte + '</p></div>' +
      '<div class="ges-seg ges-zoom" role="group" aria-label="Cadre"><button type="button" data-ges-z="tout" aria-pressed="' + (st.zoom === 'tout') + '" onclick="V2.gesAct(this)">Tout</button><button type="button" data-ges-z="idf" aria-pressed="' + (st.zoom === 'idf') + '" onclick="V2.gesAct(this)">Île-de-France</button></div></div>' +
      '<div class="ges-map-c">' + carte + '</div></section>';

    var note = '<p class="ges-note">Ventes Escale ' + esc(per) + (comms.length ? ' (' + esc(comms.join(', ')) + ')' : '') + '. Une officine est comptée chez le commercial qui y fait le plus de CA. Évolution : ' + esc(evoLib || '—') + '.</p>';
    return '<div class="ges-tete">' + kpis + '</div>' + (filtre ? '<div class="ges-filtre">' + filtre + '</div>' : '') + '<div class="ges-grille">' + blocCarte + classement + '</div>' + note;
  }

  function dessiner() { var r = document.getElementById('ges-root'); if (r) r.innerHTML = corps(); }

  V2.gesAct = function (b) {
    var d = b.dataset || {};
    if (d.gesO) { V2.go('pharma', d.gesO); return; }
    if (d.gesC !== undefined) { st.c = d.gesC; st.g = null; st.tout = false; }
    else if (d.gesG !== undefined) { st.g = st.g === d.gesG ? null : d.gesG; st.tout = false; }
    else if (d.gesZ) st.zoom = d.gesZ;
    else if (d.gesPlus) st.plus = !st.plus;
    else if (d.gesTout) st.tout = !st.tout;
    else if (d.gesClr) { st.g = null; st.tout = false; }
    dessiner();
  };

  V2.pages.grpEscale = {
    render: function (root) {
      chargerFond(); styles();
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-wrap v2-u ges">' +
          '<header class="ges-hd"><p class="ges-eye">Escale Pharma</p><h1 class="ges-h1">Groupements</h1>' +
          '<p class="ges-phrase">Le poids de chaque groupement dans le CA Escale, et où sont ses officines. Touchez un groupement pour l\'isoler sur la carte.</p></header>' +
          '<div id="ges-root">' + corps() + '</div></div>';
    }
  };

  function styles() {
    if (document.getElementById('v2-ges-style')) return;
    var s = document.createElement('style'); s.id = 'v2-ges-style';
    s.textContent = [
      '.ges{padding-bottom:40px}',
      '.ges-hd{position:relative;margin:14px 0 12px;padding:16px 22px;border-radius:22px;background:linear-gradient(120deg,#E3F1F6 0%,#F4FAFC 38%,#FFFFFF 70%);border:1px solid var(--line-strong);box-shadow:0 1px 2px rgba(16,19,28,.04),0 12px 32px -18px rgba(11,110,143,.35)}',
      '.ges-eye{margin:0;font-size:12.5px;font-weight:700;letter-spacing:.06em;text-transform:uppercase;color:var(--ip-blue)}',
      '.ges-h1{margin:2px 0 4px;font-size:30px;line-height:1.1;letter-spacing:-.02em;color:var(--ip-ink)}',
      '.ges-phrase{margin:0;max-width:62ch;color:var(--muted);font-size:15px;line-height:1.45}',
      '.ges-tete{margin-bottom:10px}','.ges-filtre{margin-bottom:12px}',
      '.ges-kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}',
      '.ges-kpi{background:var(--card);border:1px solid var(--line-strong);border-radius:16px;padding:10px 14px}',
      '.ges-kpi b{display:block;font-size:22px;font-variant-numeric:tabular-nums;color:var(--ip-ink);letter-spacing:-.01em}',
      '.ges-kpi span{display:block;margin-top:2px;font-size:13px;color:var(--muted);line-height:1.3}',
      '.ges-seg{display:inline-flex;flex-wrap:wrap;gap:4px;padding:4px;border-radius:999px;background:var(--card-2);border:1px solid var(--line-strong)}',
      '.ges-seg button{min-height:36px;padding:0 14px;border:0;border-radius:999px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--ip-ink-2);cursor:pointer;display:inline-flex;align-items:center;gap:6px}',
      '.ges-seg button i{width:9px;height:9px;border-radius:50%;display:inline-block}',
      '.ges-seg button[aria-pressed="true"]{background:var(--ip-blue);color:#fff}',
      '.ges-grille{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,6fr);gap:16px;align-items:start}',
      '.ges-grille .ges-cl{order:1}.ges-grille .ges-map{order:2;position:sticky;top:80px}',
      '.ges-card{background:var(--card);border:1px solid var(--line-strong);border-radius:20px;padding:14px;box-shadow:0 1px 2px rgba(16,19,28,.04)}',
      '.ges-card h2{margin:0;font-size:17px;color:var(--ip-ink)}',
      '.ges-cl-hd{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:center;gap:8px;padding:4px 6px 10px}',
      '.ges-leg{display:flex;flex-wrap:wrap;gap:10px;font-size:13px;color:var(--muted)}.ges-leg i{display:inline-block;width:9px;height:9px;border-radius:3px;margin-right:5px}',
      '.ges-it{border-radius:14px;transition:opacity .2s}.ges-it.off{opacity:.55}.ges-it.on{background:var(--card-2);box-shadow:inset 0 0 0 1px var(--line-strong)}',
      '.ges-rang{width:100%;display:grid;grid-template-columns:34px minmax(0,1.3fr) minmax(0,1fr) auto 76px;gap:10px;align-items:center;min-height:52px;padding:6px 8px;border:0;border-radius:14px;background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--ip-ink)}',
      '.ges-rang:hover{background:var(--card-2)}',
      '.ges-rk{font-size:13px;color:var(--muted);font-variant-numeric:tabular-nums;display:flex;align-items:center;gap:5px}.ges-rk i{width:8px;height:8px;border-radius:50%}',
      '.ges-nm{font-weight:650;font-size:14.5px;line-height:1.25;min-width:0;overflow-wrap:anywhere}.ges-nm small{display:block;font-weight:400;font-size:12.5px;color:var(--muted)}',
      '.ges-bar{height:12px;border-radius:6px;background:var(--card-2);overflow:hidden}.ges-bar-vide{background:transparent}',
      '.ges-fill{display:flex;height:100%;border-radius:6px;overflow:hidden}.ges-fill i{display:block;height:100%}',
      '.ges-val{font-weight:700;font-variant-numeric:tabular-nums;font-size:14.5px;text-align:right;white-space:nowrap}',
      '.ges-ev{text-align:right}',
      '.ges-chip{display:inline-block;padding:3px 8px;border-radius:999px;font-size:12.5px;font-weight:650;background:var(--card-2);color:var(--muted);white-space:nowrap}',
      '.ges-chip.up{background:#E3F4EC;color:#0F7A52}.ges-chip.dn{background:#FBE7EA;color:#C7283D}',
      '.ges-rang.nog .ges-nm{color:var(--ip-ink-2)}',
      '.ges-offs{padding:0 8px 10px 52px;display:grid;gap:2px}',
      '.ges-of{display:flex;justify-content:space-between;gap:10px;align-items:center;min-height:44px;padding:6px 10px;border:0;border-radius:10px;background:var(--card);font:inherit;text-align:left;cursor:pointer;color:var(--ip-ink)}',
      '.ges-of:hover{box-shadow:inset 0 0 0 1px var(--line-strong)}',
      '.ges-of-n{font-size:14px;font-weight:600;min-width:0;overflow-wrap:anywhere}.ges-of-n small{display:block;font-weight:400;font-size:12.5px;color:var(--muted)}.ges-of-n em{font-style:normal;color:#C7283D}',
      '.ges-of b{font-variant-numeric:tabular-nums;font-size:14px;white-space:nowrap}',
      '.ges-plus{display:block;width:100%;min-height:44px;margin-top:6px;border:1px dashed var(--line-strong);border-radius:12px;background:transparent;font:inherit;font-size:14px;font-weight:600;color:var(--ip-blue);cursor:pointer}',
      '.ges-trous{margin:18px 6px 6px;font-size:13px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted)}',
      '.ges-map-hd{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:flex-start;gap:10px;padding:4px 6px 10px}',
      '.ges-mut{margin:4px 0 0;font-size:13.5px;color:var(--muted);line-height:1.4;max-width:52ch}.ges-mut b{color:var(--ip-ink)}',
      '.ges-clr{border:0;background:#E3F1F6;color:var(--ip-blue);font:inherit;font-size:13px;font-weight:650;border-radius:999px;padding:4px 10px;min-height:32px;cursor:pointer}',
      '.ges-map-c{position:relative;border-radius:14px;background:linear-gradient(180deg,#F4F8FB,#EAF1F6);overflow:hidden}',
      '.ges-svg{display:block;width:100%;height:auto;max-height:calc(100vh - 190px)}',
      '.ges-dep{fill:#DFE8F1;stroke:#fff;stroke-width:1.2;vector-effect:non-scaling-stroke}',
      '.ges-pt{stroke:#fff;stroke-width:1.2;cursor:pointer;transition:fill-opacity .2s,stroke-opacity .2s}',
      '.ges-pt.nog{fill:#fff;stroke:#6F7E98;stroke-width:1.5}',
      '.ges-pt.eteint{fill-opacity:.12;stroke-opacity:.35}.ges-pt:hover{stroke:#10131C;stroke-width:2}',
      '.ges-hors{position:absolute;left:12px;bottom:10px;font-size:12.5px;color:var(--muted);background:rgba(255,255,255,.85);padding:3px 8px;border-radius:8px}',
      '.ges-vide{display:flex;gap:10px;align-items:center;justify-content:center;min-height:320px;color:var(--muted);font-size:14px;padding:20px;text-align:center}',
      '.ges-note{margin:14px 4px 0;font-size:13px;color:var(--muted);line-height:1.45}',
      '@media (max-width:980px){.ges-grille{grid-template-columns:minmax(0,1fr)}.ges-grille .ges-map{position:static;order:0}.ges-svg{max-height:none}}',
      '@media (max-width:640px){.ges-hd{padding:18px}.ges-h1{font-size:28px}.ges-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}.ges-kpi b{font-size:19px}',
      '.ges-rang{grid-template-columns:28px minmax(0,1fr) auto;grid-template-areas:"rk nm val" "rk bar ev";row-gap:6px}.ges-rk{grid-area:rk}.ges-nm{grid-area:nm}.ges-val{grid-area:val}.ges-bar{grid-area:bar}.ges-ev{grid-area:ev}',
      '.ges-offs{padding-left:8px}.ges-seg{width:100%;border-radius:20px}.ges-seg button{flex:1 1 auto;justify-content:center;padding:0 10px}}'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
