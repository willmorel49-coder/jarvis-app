/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · CA par génériqueur (helper partagé)
   window.GENERIQUEURS = { "<cip13>": "Biogaran", ... } (table BDPM).
   Agrège un jeu de ventes (s.artCode = cip13, s.mntNetHt = CA net) par
   génériqueur. Rendu = carte à barres. Utilisé fiche client + Pilotage.
   Défensif : si la table n'est pas chargée / aucun générique → rien.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };

  // Palette barres : tons froids seulement (21/11/2026, choix de Will : plus de jaune, orange, rouge ni rose, comme l'aube de l'accueil).
  // Du 7e au 11e : clair et foncé alternés, chaque teinte écartée de ses voisines (contrôle de palette : vue normale ΔE ≥ 15, daltonisme ≥ 8).
  // 2e et 3e (21/11/2026, choix de Will « trois bleus écartés ») : bleu ciel et bleu azur, au lieu de deux bleus presque pareils au 1er (ΔE 7,6 et 6,9).
  var BAR = ['#0050E6', '#63B9FE', '#0486F4', '#00A9B5', '#0F9E6A', '#5BA83C',
    '#21539C', '#3FC0C0', '#006C98', '#9793E6', '#00734D', '#7C4FC4'];

  // Euros entiers partout dans la carte (21/11/2026) : V2.fmtEur écrit les centimes sous 1 000 €, d'où « 424,00 € » à côté de « 12 345 € ».
  function eur(n) { return (typeof n === 'number' && isFinite(n)) ? Math.round(n).toLocaleString('fr-FR') + ' €' : '—'; }

  // Nettoyage AFFICHAGE des noms de labos (certains titulaires BDPM sont longs/moches).
  // Uniquement cosmétique : ne change pas l'agrégation.
  var LAB_FIX = { 'Glaxosmithkline': 'GSK', 'Reddy': "Dr. Reddy's", 'Pierre Fabre Medicament': 'Pierre Fabre', 'Bouchara-recordati': 'Bouchara-Recordati', 'Stragen-france': 'Stragen', 'Ratiopharm': 'Ratiopharm (Teva)', 'Eg Labo': 'EG Labo' };
  function cleanLab(name) {
    var n = String(name || '').trim();
    if (LAB_FIX[n]) return LAB_FIX[n];
    n = n.replace(/^Laboratoires?\s+/i, '');                          // « Laboratoire(s) Machin » → « Machin »
    n = n.replace(/\s+(Holding|Deutschland|Gesellschaft.*|FUR.*|SA|SAS)$/i, '');
    n = n.replace(/-france$/i, '');
    return n || String(name || '');
  }

  // 27/10/2026 — génériques et biosimilaires séparés (fiche officine, demande de Will).
  // Biosimilaire = CIP de la base officielle window.BIOSIMILAIRES ; son labo = le distributeur en France,
  // sinon le labo partenaire, sinon celui de la table BDPM, sinon le titulaire du référentiel.
  var _bsSrc = null, _bsLab = null;
  function biosimLabos() {
    var B = window.BIOSIMILAIRES, G = window.GENERIQUEURS || {};
    if (!B || !B.molecules) return null;
    if (_bsSrc === B) return _bsLab;            // la base protégée peut remplacer la publique en cours de route
    _bsSrc = B; _bsLab = {};
    B.molecules.forEach(function (m) {
      (m.biosimilaires || []).forEach(function (b) {
        (b.cips || []).forEach(function (c) { c = String(c); _bsLab[c] = b.distrib || b.partenaire_labo || G[c] || b.labo || 'Autre'; });
      });
    });
    return _bsLab;
  }

  // 27/10/2026 — la table garde les marques et princeps des labos génériqueurs (Kardegic, Spasfon…)
  // pour donner leur labo à Appro et Produits ; window.GENERIQUEURS_MARQUES les liste : hors des cartes.
  var _mqSrc = null, _mq = null;
  function marques() {
    var M = window.GENERIQUEURS_MARQUES;
    if (!M) return null;
    if (_mqSrc === M) return _mq;
    _mqSrc = M; _mq = {};
    M.forEach(function (c) { _mq[String(c)] = 1; });
    return _mq;
  }
  // Marque ou princeps d'un labo génériqueur, hors biosimilaires (ils gardent leur labo) : négo labos d'Appro.
  V2.estMarqueGeneriqueur = function (cip) {
    var MQ = marques(), BS = biosimLabos(); cip = String(cip);
    return !!(MQ && MQ[cip] && !(BS && BS[cip]));
  };
  // 27/10/2026 — même périmètre que la carte « Génériques par génériqueur » (type 'gen') : la famille
  // « Génériques » du Pilotage le reprend (choix de Will). null tant que la table n'est pas chargée.
  V2.estGeneriqueOfficiel = function (cip) {
    var G = window.GENERIQUEURS;
    if (!G) return null;
    var MQ = marques(), BS = biosimLabos(); cip = String(cip);
    return !!(G[cip] && !(MQ && MQ[cip]) && !(BS && BS[cip]));
  };

  // Agrège les ventes par génériqueur. Renvoie { rows:[{lab,ca,n}], total }.
  // type : absent = comme avant (table BDPM telle quelle) · 'gen' = génériques sans les biosimilaires ·
  // 'biosim' = biosimilaires seuls, par laboratoire.
  V2.caParGeneriqueur = function (sales, type) {
    var G = window.GENERIQUEURS || null;
    var BS = type ? biosimLabos() : null;
    var MQ = type === 'biosim' ? null : marques();
    if (type === 'biosim') G = BS;
    if (!G || !sales) return { rows: [], total: 0, loaded: !!G };
    var by = {}, total = 0;
    for (var i = 0; i < sales.length; i++) {
      var s = sales[i], cip = s.artCode != null ? String(s.artCode) : '';
      var lab = cip && G[cip];
      if (!lab) continue;                       // pas un générique référencé BDPM
      if (MQ && MQ[cip]) continue;              // marque ou princeps d'un labo génériqueur
      if (type === 'gen' && BS && BS[cip]) continue;   // biosimilaire : compté à part
      var ca = s.mntNetHt || 0;
      var e = by[lab] || (by[lab] = { lab: lab, ca: 0, n: 0 });
      e.ca += ca; e.n += 1; total += ca;
    }
    var rows = Object.keys(by).map(function (k) { return by[k]; });
    rows.sort(function (a, b) { return b.ca - a.ca; });
    return { rows: rows, total: total, loaded: true };
  };

  function injectCss() {
    if (document.getElementById('v2-gnq-css')) return;
    var st = document.createElement('style'); st.id = 'v2-gnq-css';
    st.textContent =
      '.gnq-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-md,14px);padding:16px 18px}' +
      '.gnq-card + .gnq-card{margin-top:12px}' +
      '.gnq-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:12px}' +
      '.gnq-t{font-size:14.5px;font-weight:800;color:var(--ip-ink);letter-spacing:-.01em}' +
      '.gnq-tot{font-size:13px;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}' +
      '.gnq-row{display:grid;grid-template-columns:112px 1fr auto;align-items:center;gap:10px;padding:5px 0}' +
      '.gnq-lab{font-size:13px;font-weight:700;color:var(--ip-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
      '.gnq-bar{height:9px;border-radius:6px;background:var(--card-2,#eef1f6);overflow:hidden}' +
      '.gnq-bar > i{display:block;height:100%;border-radius:6px}' +
      // 11/11/2026 — Façon 1 « L'étiquette » : un seul chiffre principal par ligne (les ventes réelles), la part et l'estimation annuelle dessous,
      // plus petites et dites en mots ; plus de police à chasse fixe pour les montants, rien sous 13 px.
      '.gnq-val{display:flex;flex-direction:column;align-items:flex-end;font-size:14px;font-weight:800;color:var(--ip-ink);white-space:nowrap;font-variant-numeric:tabular-nums;text-align:right}' +
      '.gnq-val small{font-size:13px;color:var(--muted);font-weight:600}' +
      '.gnq-an{display:block;font-size:13px;font-weight:500;color:var(--muted)}' +
      '.gnq-per{font-size:13px;color:var(--muted);margin:-8px 0 10px}' +
      '.gnq-note{font-size:13px;color:var(--muted);margin:-4px 0 10px}' +
      '.gnq-note b{white-space:nowrap;font-weight:700}.gnq-12 .gnq-val{min-width:14ch}' +
      '.gnq-empty{font-size:13px;color:var(--muted);padding:6px 0}' +
      // téléphone : la barre passe sous le nom (sinon les deux lignes de chiffres l'écrasaient à zéro), les chiffres restent à droite, rien sous 13 px
      'html .gnq-card .gnq-val small{font-size:13px}' +
      '@media(max-width:560px){.gnq-row{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"l v" "b v";row-gap:4px}.gnq-lab{grid-area:l}.gnq-bar{grid-area:b}.gnq-val{grid-area:v}.gnq-an{white-space:normal;max-width:170px}}';
    document.head.appendChild(st);
  }

  // Carte visuelle « CA par génériqueur ». opts: { title, max } . Renvoie '' si rien.
  V2.generiqueurCard = function (sales, opts) {
    opts = opts || {};
    var r = V2.caParGeneriqueur(sales, opts.type);
    if (!r.loaded || !r.rows.length) return '';   // table absente ou zéro générique
    var qui = opts.type === 'biosim' ? 'laboratoire' : 'génériqueur';
    injectCss();
    // 26/10/2026 — CA ramené à 12 mois (fiche officine seulement, option opts.annuel = { mois, ventes }) :
    // sans l'option, le HTML est identique. Moins de 3 mois : pas de chiffre sur 12 mois.
    var an = null, anBy = {}, anTot = 0;
    if (opts.annuel && opts.annuel.mois >= 3) {
      var ra = V2.caParGeneriqueur(opts.annuel.ventes || [], opts.type);
      var k12 = 12 / opts.annuel.mois;
      ra.rows.forEach(function (o) { anBy[o.lab] = o.ca * k12; });
      anTot = ra.total * k12; an = opts.annuel;
    }
    var maxRows = opts.max || 12;
    // 20/11/2026 — fiche « Le rendez-vous » (opts.fdr) : un montant par ligne, sa part du total en barre (la part s'écrit au survol et pour les lecteurs d'écran),
    // les génériqueurs sous 1 % du total regroupés en « Autres », noms entiers, estimation annuelle écrite une seule fois.
    // 03/12/2026 — « une seule mise en forme » : dans la fiche, le tableau de la fiche (fdr-tbl, comme « Comparaison à nos clients ») au lieu des barres ;
    // la part du total, que la barre montrait, s'écrit dans sa colonne ; le total passe en dernière ligne. Mêmes calculs.
    if (opts.fdr) {
      var gros = [], petits = [], pSom = 0;
      r.rows.forEach(function (o) { if (r.total && o.ca / r.total >= 0.01 && gros.length < maxRows) gros.push(o); else { petits.push(o); pSom += o.ca; } });
      var ligneF = function (nom, ca, titre, tot) {
        var part = r.total ? Math.round(ca / r.total * 100) : 0;
        return '<tr' + (tot ? ' class="fdr-tot"' : '') + '><th scope="row"' + (titre ? ' title="' + esc(titre) + '"' : '') + '>' + esc(nom) + '</th><td class="num"><b>' + eur(ca) + '</b></td><td class="num fdr-moy">' + part + ' %</td></tr>';
      };
      var corpsF = gros.map(function (o) { return ligneF(cleanLab(o.lab), o.ca, o.lab); }).join('') +
        (petits.length ? ligneF('Autres ' + qui + 's (' + petits.length + ')', pSom, petits.map(function (o) { return o.lab; }).join(', ')) : '') +
        (r.rows.length > 1 ? ligneF('Total · ' + r.rows.length + ' ' + qui + 's', r.total, '', true) : '');
      return '<div class="fdr-bloc gnq-card-fdr' + (an ? ' gnq-12' : '') + '"><h3>' + esc(opts.title || 'Chiffre d’affaires par génériqueur') + '</h3>' +
        (opts.periode ? '<p class="fdr-leg">' + esc(opts.periode) + '</p>' : '') +
        '<div class="fdr-tw"><table class="fdr-tbl"><thead><tr><th scope="col">' + (qui === 'laboratoire' ? 'Laboratoire' : 'Génériqueur') + '</th><th scope="col" class="num">Chiffre d’affaires</th><th scope="col" class="num">Part</th></tr></thead><tbody>' + corpsF + '</tbody></table></div>' +
        (an ? '<p class="fdr-leg gnq-note-fdr">Estimation sur 12 mois : moyenne des ' + an.mois + ' mois × 12, soit <b>≈ ' + eur(anTot) + ' sur l’année</b>.</p>' : '') +
      '</div>';
    }
    var shown = r.rows.slice(0, maxRows);
    var maxCa = shown[0].ca || 1;
    var body = shown.map(function (o, i) {
      var pct = r.total ? Math.round(o.ca / r.total * 100) : 0;
      var w = Math.max(3, Math.round(o.ca / maxCa * 100));
      var col = BAR[i % BAR.length];
      return '<div class="gnq-row">' +
        '<span class="gnq-lab" title="' + esc(o.lab) + '">' + esc(cleanLab(o.lab)) + '</span>' +
        '<span class="gnq-bar"><i style="width:' + w + '%;background:' + col + '"></i></span>' +
        '<span class="gnq-val">' + eur(o.ca) + '<small>' + pct + ' % du total</small>' +
          (an ? '<span class="gnq-an">≈ ' + eur(anBy[o.lab] || 0) + ' sur l’année (estimation)</span>' : '') + '</span>' +
      '</div>';
    }).join('');
    var extra = r.rows.length > maxRows ? ('<div class="gnq-empty">+ ' + (r.rows.length - maxRows) + ' autres ' + qui + 's</div>') : '';
    return '<div class="gnq-card' + (an ? ' gnq-12' : '') + '">' +
      '<div class="gnq-h"><span class="gnq-t">' + (opts.titlePh ? '<span class="vi-int">' + esc(opts.title) + '</span><span class="vi-ph">' + esc(opts.titlePh) + '</span>' : esc(opts.title || 'Chiffre d’affaires par génériqueur')) + '</span>' +
        '<span class="gnq-tot">' + eur(r.total) + ' au total · ' + r.rows.length + ' ' + qui + (r.rows.length > 1 ? 's' : '') + '</span></div>' +
      (opts.periode ? '<div class="gnq-per">' + esc(opts.periode) + '</div>' : '') +
      (an ? '<div class="gnq-note">Sur 12 mois : moyenne de <span class="vi-int">ses</span><span class="vi-ph">vos</span> ' + an.mois + ' mois × 12, soit <b>≈ ' + eur(anTot) + ' sur l’année</b> (estimation).</div>' : '') +
      body + extra +
    '</div>';
  };
})();
