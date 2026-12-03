/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Concurrents · dossier « Face à OCP »
   #concurrents/ocp          : le face-à-face du réseau (écran INTERNE)
   #concurrents/ocp/<code>   : la vue d'une pharmacie, à montrer en rendez-vous
   Tous les chiffres viennent de window.OCP_DATA (fichier protégé, Supabase) : ce module ne contient AUCUNE condition chiffrée.
   Jamais côté OPSO ni Escale. Aucun export : les conditions se montrent à l'écran, elles ne s'impriment pas.
   Vanilla · zéro lib · zéro emoji.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };
  var ICO = function (n, s, w) { return V2.ICO ? V2.ICO(n, s, w) : (window.ICO ? window.ICO(n, s, w) : ''); };
  var SANS = !!(window.V2_BRAND && (window.V2_BRAND.opso || window.V2_BRAND.escale));
  var essaye = false;

  function fr(n, d) { if (typeof n !== 'number' || !isFinite(n)) return '—'; return n.toLocaleString('fr-FR', { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 }); }
  function eur(n, d) { return fr(n, d == null ? 2 : d) + ' €'; }
  var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  // ── Le calcul (pur, testable) ────────────────────────────────────────
  // lignes : [{ cip, q, mois, net }] (une par ligne de vente ; net = montant net HT de la ligne, facultatif).
  // Mêmes règles que le calcul de référence : ligne à quantité <= 0 ignorée ; quantités sommées par (produit, mois) ;
  // le palier OCP s'applique au mois (hypothèse favorable à OCP : le palier s'entend par commande chez OCP).
  function auPalier(pal, q) { var b = null; pal.forEach(function (x) { if (q >= x[0] && (b === null || x[1] > b)) b = x[1]; }); return b; }
  function auPalierNet(pal, q) { var b = null; pal.forEach(function (x) { if (q >= x[0] && (b === null || x[1] < b)) b = x[1]; }); return b; }
  V2.ocpCalcul = function (lignes, D) {
    var P = D.produits || {}, F = D.fixe || {}, N = D.nr || {}, N0 = D.noms || {};
    var qm = {}, nq = {}, nm = {}, ms = {};
    lignes.forEach(function (l) {
      var q = +l.q; if (!(q > 0)) return;
      var c = String(l.cip); if (!(c in P) && !(c in F) && !(c in N)) return;
      var o = qm[c] || (qm[c] = {}); o[l.mois] = (o[l.mois] || 0) + q; ms[l.mois] = 1;
      if ((c in F) && +l.net > 0) { nq[c] = (nq[c] || 0) + q; nm[c] = (nm[c] || 0) + (+l.net); }
    });
    var T = { boites: 0, ip: 0, best: 0, mois: 0, qPal: 0, qSous: 0, ipPal: 0, gapMois: 0 };
    var TF = { boites: 0, nous: 0, best: 0, mois: 0, nousPal: 0 };
    var TN = { boites: 0, notre: 0, best: 0, mois: 0, notrePal: 0 };
    var prods = [], fixe = [], nr = [];
    Object.keys(qm).forEach(function (c) {
      var mm = qm[c], q = 0, k;
      Object.keys(mm).forEach(function (m) { q += mm[m]; });
      if (c in P) {
        var p = P[c], x = { cip: c, nom: N0[c] || c, q: q, ppht: p[0], ip: p[1], ocp: p[2], pal: p[3], mois: 0, qPal: 0, ipPal: 0, gapMois: 0 };
        Object.keys(mm).forEach(function (m) {
          var r = auPalier(p[4], mm[m]);
          if (r === null) return;
          x.mois += mm[m] * r; x.qPal += mm[m]; x.ipPal += mm[m] * p[1];
          if (r > p[1] + 1e-9) x.gapMois += mm[m] * (r - p[1]);
        });
        x.totIp = q * x.ip; x.totBest = q * x.ocp; x.gain = x.totIp - x.totBest;
        x.devantBest = x.ocp > x.ip + 1e-9; x.devantMois = x.gapMois > 0;
        T.boites += q; T.ip += x.totIp; T.best += x.totBest; T.mois += x.mois; T.qPal += x.qPal; T.qSous += q - x.qPal; T.ipPal += x.ipPal; T.gapMois += x.gapMois;
        prods.push(x);
      } else if (c in F) {
        var f = F[c], nous = nq[c] > 0 ? f[0] - nm[c] / nq[c] : f[1], reel = nq[c] > 0;
        if (nous === null || nous === undefined) return;       // pas de net vérifié : hors comparatif, comme dans le calcul du réseau
        if (nous < -0.005) nous = 0;
        var y = { cip: c, nom: N0[c] || c, q: q, ppht: f[0], nous: nous, ocp: f[2], pal: f[3], reel: reel, mois: 0, nousPal: 0 };
        Object.keys(mm).forEach(function (m) { var r = auPalier(f[4], mm[m]); if (r === null) return; y.mois += mm[m] * r; y.nousPal += mm[m] * nous; });
        y.totNous = q * nous; y.totBest = q * y.ocp; y.gain = y.totNous - y.totBest; y.devant = y.ocp > nous + 0.005;
        TF.boites += q; TF.nous += y.totNous; TF.best += y.totBest; TF.mois += y.mois; TF.nousPal += y.nousPal;
        fixe.push(y);
      } else {
        var n = N[c], z = { cip: c, nom: N0[c] || c, q: q, notre: n[0], best: null, mois: 0, qPal: 0, notrePal: 0 };
        n[1].forEach(function (x) { if (z.best === null || x[1] < z.best) z.best = x[1]; });
        Object.keys(mm).forEach(function (m) { var r = auPalierNet(n[1], mm[m]); if (r === null) return; z.mois += mm[m] * r; z.qPal += mm[m]; z.notrePal += mm[m] * n[0]; });
        z.totNotre = q * z.notre; z.totBest = q * z.best; z.gain = z.totBest - z.totNotre;   // > 0 : nous moins chers
        TN.boites += q; TN.notre += z.totNotre; TN.best += z.totBest; TN.mois += z.mois; TN.notrePal += z.notrePal;
        nr.push(z);
      }
    });
    return { T: T, TF: TF, TN: TN, prods: prods, fixe: fixe, nr: nr, nbMois: Object.keys(ms).length };
  };

  // Les ventes d'une pharmacie, telles que la fiche les lit (déjà bornées au secteur du commercial connecté).
  function ventesDe(pid) {
    var b = V2.pharmaVentesDe ? V2.pharmaVentesDe(pid) : [];
    if (V2.commFilter) b = b.filter(function (s) { return s.commercial === V2.commFilter; });
    var esc_ = V2.ESCALE_COMMS || [];
    return b.filter(function (s) { return esc_.indexOf(s.commercial) < 0; }).map(function (s) {
      return { cip: s.artCode, q: s.qte, mois: (+s.year || 0) * 12 + (s.month || 0), net: s.mntNetHt };
    });
  }
  function periodeDe(lignes) {
    var ks = {}; lignes.forEach(function (l) { ks[l.mois] = 1; });
    var a = Object.keys(ks).map(Number).sort(function (x, y) { return x - y; });
    if (!a.length) return '';
    function lib(k) { return MOIS[(k - 1) % 12] + ' ' + Math.floor((k - 1) / 12); }
    return a.length === 1 ? lib(a[0]) : lib(a[0]) + ' → ' + lib(a[a.length - 1]);
  }

  // ── Style ────────────────────────────────────────────────────────────
  function injectCss() {
    if (document.getElementById('v2-ocp-css')) return;
    var s = document.createElement('style'); s.id = 'v2-ocp-css';
    s.textContent = [
      '.ocp-sec{margin:26px 0 8px}.ocp-sec h2{font-size:20px;font-weight:800;letter-spacing:-.025em;color:var(--titre,#0B1F4D);margin:0 0 4px}.ocp-sec p{font-size:13.5px;color:var(--muted);margin:0 0 10px;line-height:1.5;max-width:820px}',
      '.ocp-note{font-size:13px;color:var(--muted);line-height:1.5;margin:8px 4px 0}',
      '.ocp-alerte{border:1px solid rgba(199,121,26,.35);background:#FFF7EA;border-radius:12px;padding:10px 14px;font-size:13px;color:#7A4A0B;margin:0 0 14px;line-height:1.5}',
      '.ocp-choix{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:0 0 18px}.ocp-choix label{font-size:13px;font-weight:700;color:var(--ip-ink-2)}',
      '.ocp-choix select{min-height:48px;min-width:0;max-width:100%;flex:1 1 260px;overflow:hidden;text-overflow:ellipsis;border:1px solid var(--line);border-radius:var(--r-md);background:var(--card);padding:0 12px;font:inherit;font-size:16px;color:var(--ip-ink)}',
      '.ocp-tot td{font-weight:800;background:#F4F7FD}',
      '.ocp-win{color:#10915E;font-weight:700}.ocp-lose{color:#C8385A;font-weight:700}',
      '@media (max-width:700px){.ocp-sec h2{font-size:18px}.cc-table td.ocp-vide{display:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  // ── Pièces d'écran ───────────────────────────────────────────────────
  function table(cols, lignes, tot, txt) {
    txt = txt || [0];
    var cl = function (i, v) { var k = [txt.indexOf(i) < 0 ? 'num' : '', v === '' ? 'ocp-vide' : ''].filter(Boolean).join(' '); return k ? ' class="' + k + '"' : ''; };
    var h = cols.map(function (c) { return '<th>' + esc(c) + '</th>'; }).join('');
    var row = function (r, c) { return '<tr' + (c ? ' class="' + c + '"' : '') + '>' + r.map(function (v, i) { return '<td data-label="' + esc(cols[i]) + '"' + cl(i, v) + '>' + v + '</td>'; }).join('') + '</tr>'; };
    var b = lignes.map(function (r) { return row(r); }).join('') + (tot ? row(tot, 'ocp-tot') : '');
    return '<div class="cc-tablewrap"><table class="v2-table cc-table"><thead><tr>' + h + '</tr></thead><tbody>' + b + '</tbody></table></div>';
  }
  function etat(titre, texte, bouton) {
    return '<div class="v2-empty"><div class="v2-empty-ico">' + ICO('alert', 64, 1.4) + '</div><div class="v2-empty-t">' + esc(titre) + '</div><div class="v2-empty-d">' + esc(texte) + '</div>' + (bouton || '') + '</div>';
  }
  function somme(l, f) { return l.reduce(function (a, x) { return a + f(x); }, 0); }
  function pharmaciesAvecVentes() {
    var vus = {};
    (V2.pharmacies || []).forEach(function (p) { if (V2.voitVentesDe && !V2.voitVentesDe(p.id)) return; vus[String(p.id)] = p; });
    return Object.keys(vus).map(function (k) { return vus[k]; }).filter(function (p) { return V2.pharmaVentesDe && V2.pharmaVentesDe(p.id).length; })
      .sort(function (a, b) { return String(a.name).localeCompare(String(b.name), 'fr'); });
  }
  function selecteur(code) {
    var l = pharmaciesAvecVentes();
    return '<div class="ocp-choix"><label for="ocp-sel">Pharmacie</label><select id="ocp-sel" onchange="V2.ocpChoisir(this.value)"><option value="">Choisir une pharmacie…</option>' +
      l.map(function (p) { return '<option value="' + esc(p.id) + '"' + (String(p.id) === String(code) ? ' selected' : '') + '>' + esc(p.name) + (p.ville ? ' · ' + esc(p.ville) : '') + '</option>'; }).join('') + '</select></div>';
  }
  V2.ocpChoisir = function (id) { V2.go('concurrents', id ? 'ocp/' + id : 'ocp'); };

  // ── Écran réseau (interne) ───────────────────────────────────────────
  function reseauHtml(D) {
    var R = D.reseau, A = R.remb, F = R.fixe, N = R.nr;
    var h = '<section class="cc-fiche"><div class="cc-head"><div><span class="cc-eyebrow"><i class="dot"></i>Grossiste concurrent</span><h1 class="v2-page-title">OCP face à Intégral</h1>' +
      '<p class="v2-page-sub">Ce que la pharmacie récupère sur chaque boîte, chez OCP et chez nous. Chiffres de nos ventes de ' + esc(D.periode.libelle) + '.</p></div>' +
      '<div class="cc-meta"><span>Relevé du <b class="num">' + esc(D.maj.split('-').reverse().join('/')) + '</b></span><span><b class="num">' + fr(R.nb_officines) + '</b> pharmacies</span></div></div>' +
      '<div class="ocp-alerte">Écran interne. Les conditions d\'OCP sont celles d\'un tiers : elles ne se remettent à aucune pharmacie, ne s\'impriment pas et ne se recopient sur aucun support.</div>';
    h += selecteur('');
    h += '<div class="ocp-sec"><h2>Princeps et biosimilaires remboursés</h2><p>' + fr(A.q_r) + ' boîtes en ' + R.nb_mois + ' mois. Ce que chacun retire du prix grossiste : OCP selon son palier, Intégral selon son abandon de marge.</p></div>';
    h += table(['Ce que la pharmacie récupère', 'Montant', 'Détail'], [
      ['Rendu par Intégral', '<span class="ocp-win">' + eur(A.ip, 0) + '</span>', fr(A.q_r) + ' boîtes'],
      ['OCP, meilleur palier (pire cas pour nous)', eur(A.ocp_best, 0), 'chaque boîte au palier le plus avantageux'],
      ['OCP, palier atteint dans le mois', eur(A.ocp_mois, 0), 'rien sous le premier palier : ' + fr(A.q_sous) + ' boîtes, où Intégral rend ' + eur(A.ip_sous, 0)]], null, [0, 2]);
    h += '<p class="ocp-note">' + esc(D.palier_note) + '</p>';
    h += '<div class="ocp-sec"><h2>Sur nos ventes, par prix grossiste</h2><p>Là où OCP se rapproche : les petits prix.</p></div>';
    var t = { q: 0, ip: 0, best: 0, mois: 0 };
    h += table(['Prix grossiste', 'Boîtes', 'Rendu par Intégral', 'OCP, meilleur palier', 'OCP, palier du mois'], R.bandes.map(function (b) {
      t.q += b.q; t.ip += b.ip; t.best += b.best; t.mois += b.mois; return [esc(b.lib), fr(b.q), eur(b.ip, 0), eur(b.best, 0), eur(b.mois, 0)]; }),
      ['Total', fr(t.q), eur(t.ip, 0), eur(t.best, 0), eur(t.mois, 0)]);
    h += '<div class="ocp-sec"><h2>Les ' + R.nb_devant + ' produits où OCP rend plus</h2><p>Au meilleur palier : ' + fr(A.q_ocp_dev_best) + ' boîtes, ' + eur(A.gap_best, 0) + ' d\'écart en faveur d\'OCP. Au palier atteint dans le mois : ' + eur(A.gap_mois, 0) + '. Les 40 premiers.</p></div>';
    h += table(['Produit', 'Prix grossiste', 'Boîtes', 'Intégral / boîte', 'OCP / boîte', 'Palier (boîtes)', 'Écart pour OCP'],
      R.produits_devant.slice(0, 40).map(function (p) { return [esc(p.nom), eur(p.ppht), fr(p.q), eur(p.ip), eur(p.ocp), fr(p.pal), '<span class="ocp-lose">' + eur(p.ecart, 0) + '</span>']; }),
      ['Total des ' + fr(R.produits_devant.length) + ' produits', '', fr(somme(R.produits_devant, function (p) { return p.q; })), '', '', '', eur(somme(R.produits_devant, function (p) { return p.ecart; }), 0)]);
    h += '<div class="ocp-sec"><h2>Spécialités Sanofi et UPSA</h2><p>Intégral retire le prix grossiste moins le net réellement facturé. ' + fr(F.q_fx) + ' boîtes : Intégral ' + eur(F.fx_nous, 0) + ', OCP ' + eur(F.fx_ocp_best, 0) + ' au meilleur palier (' + eur(F.fx_ocp_mois, 0) + ' au palier du mois). OCP rend plus sur ' + fr(F.q_fx_ocp_dev) + ' boîtes seulement, ' + eur(F.gap_fx_best, 0) + '.</p></div>';
    if (R.fixe_devant.length) h += table(['Produit', 'Prix grossiste', 'Boîtes', 'Intégral / boîte', 'OCP / boîte', 'Écart pour OCP'],
      R.fixe_devant.map(function (p) { return [esc(p.nom), eur(p.ppht), fr(p.q), eur(p.nous), eur(p.ocp), '<span class="ocp-lose">' + eur(p.ecart, 0) + '</span>']; }));
    h += '<div class="ocp-sec"><h2>Non remboursables : prix nets comparés</h2><p>' + fr(N.q_nr) + ' boîtes seulement. Notre prix net : ' + eur(N.nr_notre, 0) + ' ; OCP au meilleur palier : ' + eur(N.nr_ocp_best, 0) + '. Les génériques sont hors comparatif.</p></div>';
    h += '<div class="ocp-sec"><h2>Les conditions</h2></div>' + table(['', 'OCP', 'Intégral'], D.conditions.map(function (c) { return ['<b>' + esc(c[0]) + '</b>', esc(c[1]), esc(c[2])]; }), null, [0, 1, 2]);
    return h + '<p class="ocp-note">' + esc(D.source) + '.</p></section>';
  }

  // ── Vue d'une pharmacie (à montrer en rendez-vous) ───────────────────
  function officineHtml(D, code) {
    var ph = (V2.pharmacies || []).filter(function (p) { return String(p.id) === String(code); })[0];
    var nom = ph ? ph.name : 'Pharmacie ' + code;
    var voit = !V2.voitVentesDe || V2.voitVentesDe(code);
    var lignes = voit ? ventesDe(code) : [];
    var h = '<section class="cc-fiche"><div class="cc-head"><div><span class="cc-eyebrow"><i class="dot"></i>Face à OCP</span><h1 class="v2-page-title">' + esc(nom) + '</h1>' +
      '<p class="v2-page-sub">Ce que vos achats vous ont rendu chez Intégral, et ce qu\'OCP vous aurait rendu sur les mêmes boîtes.</p></div></div>';
    // 03/12/2026 : la rangée « Comparer à » de la fiche (D2P · OCP · Alliance…), OCP allumé ; à défaut, le seul lien vers D2P.
    var choix = V2.d2pChoixHtml ? V2.d2pChoixHtml('ocp', code) : '';
    h += choix + selecteur(code);
    if (!choix && V2.d2pRender && V2.d2pDisponible && V2.d2pDisponible()) h += '<p class="ocp-note" style="margin:-8px 0 14px"><a href="javascript:void(0)" onclick="V2.go(\'concurrents\',\'d2p/' + esc(String(code).replace(/[\\\'"<>&]/g, '')) + '\')">Voir aussi : face à D2P Pharma</a></p>';
    if (!voit || !lignes.length) return h + etat('Aucune vente à montrer', voit ? 'Aucun achat n\'est chargé pour cette pharmacie.' : 'Cette pharmacie n\'est pas dans votre secteur.') + '</section>';
    var C = V2.ocpCalcul(lignes, D), T = C.T, TF = C.TF, TN = C.TN, per = periodeDe(lignes);
    h += '<p class="ocp-note" style="margin:0 0 14px">Période : <b>' + esc(per) + '</b> (' + C.nbMois + ' mois) · ' + fr(T.boites + TF.boites) + ' boîtes remboursables comparées.</p>';
    var lg = [['Princeps et biosimilaires remboursés', '<span class="ocp-win">' + eur(T.ip) + '</span>', eur(T.best), eur(T.mois)]];
    if (TF.boites) lg.push(['Spécialités Sanofi et UPSA', '<span class="ocp-win">' + eur(TF.nous) + '</span>', eur(TF.best), eur(TF.mois)]);
    h += table(['Ce que vos achats vous ont rendu', 'Intégral', 'OCP, meilleur palier', 'OCP, palier du mois'], lg,
      TF.boites ? ['Total', eur(T.ip + TF.nous), eur(T.best + TF.best), eur(T.mois + TF.mois)] : null);
    h += '<p class="ocp-note">Meilleur palier : chaque boîte au prix le plus avantageux d\'OCP (le pire cas pour Intégral). Palier du mois : le palier atteint par vos quantités du mois ; sous le premier palier OCP ne rend rien (' + fr(T.qSous) + ' boîtes). ' + esc(D.palier_note) + '</p>';

    var avec = C.prods.filter(function (x) { return !x.devantBest; }).sort(function (a, b) { return b.gain - a.gain; });
    var avecOcp = C.prods.filter(function (x) { return x.devantBest; }).sort(function (a, b) { return a.gain - b.gain; });
    var cols = ['Produit', 'Prix grossiste', 'Intégral / boîte', 'OCP / boîte', 'Boîtes', 'Rendu par Intégral', 'Rendu par OCP'];
    h += '<div class="ocp-sec"><h2>À faire avec Intégral (' + fr(avec.length) + ' produits)</h2><p>Chez Intégral, ces produits vous rendent autant ou plus que chez OCP, même à son meilleur palier. Classés par gain.</p></div>' +
      table(cols.concat(['Gain avec Intégral']), avec.slice(0, 40).map(function (x) { return [esc(x.nom), eur(x.ppht), eur(x.ip), eur(x.ocp), fr(x.q), eur(x.totIp), eur(x.totBest), '<span class="ocp-win">' + eur(x.gain) + '</span>']; }),
        avec.length > 40 ? ['Total des ' + fr(avec.length) + ' produits', '', '', '', fr(somme(avec, function (x) { return x.q; })), eur(somme(avec, function (x) { return x.totIp; })), eur(somme(avec, function (x) { return x.totBest; })), eur(somme(avec, function (x) { return x.gain; }))] : null);
    if (avec.length > 40) h += '<p class="ocp-note">40 premiers produits sur ' + fr(avec.length) + '.</p>';

    h += '<div class="ocp-sec"><h2>Là où OCP rend plus</h2><p>' + (avecOcp.length ? 'Au meilleur palier d\'OCP, pour des commandes assez grosses. Le palier du mois dit si vos quantités l\'atteignent.' : 'Aucun de vos produits : sur vos achats, Intégral rend autant ou plus, même au meilleur palier d\'OCP.') + '</p></div>';
    if (avecOcp.length) h += table(cols.concat(['Écart pour OCP', 'Condition']), avecOcp.map(function (x) {
      return [esc(x.nom), eur(x.ppht), eur(x.ip), eur(x.ocp), fr(x.q), eur(x.totIp), eur(x.totBest), '<span class="ocp-lose">' + eur(-x.gain) + '</span>',
        'à partir de ' + fr(x.pal) + ' boîtes par commande · ' + (x.devantMois ? 'atteint sur vos quantités du mois' : 'pas atteint sur vos quantités du mois')]; }), null, [0, 8]);

    if (C.fixe.length) {
      var fx = C.fixe.slice().sort(function (a, b) { return b.q - a.q; }).slice(0, 20);
      h += '<div class="ocp-sec"><h2>Spécialités Sanofi et UPSA</h2><p>Intégral retire le prix grossiste moins le net réellement facturé' + (C.fixe.some(function (x) { return !x.reel; }) ? ' (pour un produit sans achat net lu ici, la moyenne du réseau)' : '') + '. Les 20 plus achetés.</p></div>' +
        table(cols.concat(['Écart pour OCP']), fx.map(function (x) { return [esc(x.nom), eur(x.ppht), eur(x.nous), eur(x.ocp), fr(x.q), eur(x.totNous), eur(x.totBest),
          x.devant ? '<span class="ocp-lose">' + eur(-x.gain) + '</span>' : '<span class="ocp-win">' + eur(x.gain) + ' pour Intégral</span>']; }),
          C.fixe.length > 20 ? ['Total des ' + fr(C.fixe.length) + ' produits', '', '', '', fr(TF.boites), eur(TF.nous), eur(TF.best), ''] : null);
    }
    if (C.nr.length) {
      var nr = C.nr.slice().sort(function (a, b) { return b.totNotre - a.totNotre; }).slice(0, 20);
      h += '<div class="ocp-sec"><h2>Non remboursables : prix nets comparés</h2><p>Notre prix net face au prix net d\'OCP à son meilleur palier. Les 20 premiers.</p></div>' +
        table(['Produit', 'Boîtes', 'Notre prix / boîte', 'OCP / boîte', 'Total chez Intégral', 'Total chez OCP'], nr.map(function (x) { return [esc(x.nom), fr(x.q), eur(x.notre), eur(x.best), eur(x.totNotre), eur(x.totBest)]; }),
          C.nr.length > 20 ? ['Total des ' + fr(C.nr.length) + ' produits', fr(TN.boites), '', '', eur(TN.notre), eur(TN.best)] : null);
    }
    return h + '</section>';
  }

  // ── Point d'entrée, appelé par v2-concurrents.js ─────────────────────
  V2.ocpRender = function (root, param, nav) {
    injectCss();
    var code = String(param || '').replace(/^ocp\/?/, '');
    if (code) { try { var propre = '#concurrents/ocp/' + encodeURIComponent(code); if (location.hash !== propre) history.replaceState(null, '', propre); } catch (e) {} }
    var corps;
    if (SANS) corps = etat('Indisponible', 'Ce dossier n\'existe pas dans cet espace.');
    else if (!window.OCP_DATA) {
      var ko = V2.donneesProtegeesKO && V2.donneesProtegeesKO().indexOf('concfaceocp') >= 0;
      if (!essaye && V2.loadFiles) { essaye = true; try { V2.loadFiles(['concfaceocp']).then(function () { if (V2.route && V2.route.name === 'concurrents') V2.render(); }); } catch (e) {} }
      corps = ko ? etat('Données protégées non chargées', 'Il faut être connecté et en ligne. Réessayez dans un instant.', '<button class="v2-btn v2-btn-primary" onclick="V2.ocpRetry()">Réessayer</button>')
        : '<div class="cc-sk" aria-busy="true"><div class="cc-sk-l" style="width:38%"></div><div class="cc-sk-l" style="width:92%"></div><div class="cc-sk-l" style="width:84%"></div></div>';
    } else corps = code ? officineHtml(window.OCP_DATA, code) : reseauHtml(window.OCP_DATA);
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Retour' }) +
      '<div class="v2-wrap v2-u cc-wrap">' + (code ? '' : (nav || '')) + corps + '</div>';
  };
  V2.ocpRetry = function () { essaye = false; if (V2.protegeEchec) delete V2.protegeEchec.concfaceocp; V2.render(); };
  V2.ocpDisponible = function () { return !SANS; };
})();
