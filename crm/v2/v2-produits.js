/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Pilier « Produits » (pages.produits)
   L'entrée UNIQUE des produits, découpée par PUBLIC :
     · Client     — une officine qui nous achète déjà : ce que ses confrères
                    du même groupement prennent et qu'elle ne prend pas.
     · Groupement — un groupement entier : sur quoi ses adhérents sont en
                    retard chez nous, pour le travailler en bloc.
     · Prospect   — aucun historique : on part du catalogue.
     · Achats     — la même matière pour l'équipe achats (couverture de stock).
   Le même composeur (N meilleurs produits par catégorie, laboratoires,
   exclusivités) s'applique aux trois publics commerciaux.
   Le calcul vit dans v2-produits-moteur.js (module pur, testé).
   Cet écran ne fait que du rendu.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  V2.pages = V2.pages || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };
  // Valeur destinée à un onclick="…('ICI')" : elle traverse HTML puis JS.
  var escAttr = function (s) { return esc(String(s == null ? '' : s).replace(/[\\'"<>&]/g, '')); };
  var ICO = function (n, s, w) { return window.ICO ? window.ICO(n, s, w) : ''; };
  var eur = function (n) { return V2.fmtEur ? V2.fmtEur(n) : Math.round(+n || 0) + ' €'; };
  var num = function (n) { return V2.fmtNum ? V2.fmtNum(n) : String(Math.round(+n || 0)); };

  var FAM = {
    pr_low:  { l: 'Princeps < 4,33 €',    c: 'var(--ip-blue)' },
    pr_mid:  { l: 'Princeps 4,33–468 €',  c: 'var(--ip-blue)' },
    pr_high: { l: 'Princeps > 468 €',     c: 'var(--ip-blue)' },
    nr:      { l: 'Non remboursable',     c: 'var(--c-amber)' },
    gen:     { l: 'Générique',            c: 'var(--c-mint)' },
    biosim:  { l: 'Biosimilaire',         c: '#6D4FC4' }
  };
  var FAM_ORDRE = ['pr_low', 'pr_mid', 'pr_high', 'nr', 'gen', 'biosim'];
  var FAM_COURT = {
    pr_low: 'petits prix', pr_mid: 'moyens', pr_high: 'chers',
    nr: 'NR', gen: 'génér.', biosim: 'biosim.'
  };
  // Seules les familles princeps portent un abandon de marge. Génériques,
  // NR et biosimilaires : net = PPHT, aucun abandon (règle métier stricte).
  function porteAbandon(f) { return String(f || '').indexOf('pr_') === 0; }

  // Le réglage d'abandon n'a de sens QUE sur les petits prix : l'abandon y est
  // un forfait de 0,18 €, donc un taux qui va de 4,2 % à 60 % selon le tarif.
  // Ailleurs il ne discrimine rien — 3,89 % sur toute la tranche médiane, et
  // sur les produits chers le forfait de 19,50 € donne un taux qui s'effondre.
  var REGLE_ABANDON = { pr_low: 1 };
  var PALIERS_ABANDON = [0, 4, 6, 8, 10, 15];
  var LABOS_FAM = { gen: 1, biosim: 1 };
  var NB_LABOS_AFFICHES = 8;
  // Génériqueurs partenaires d'Intégral (confirmé par Will le 04/08/2026).
  var PARTENAIRES = ['EG Labo', 'Zentiva', 'Zydus', 'Teva'];

  var PUBLICS = [
    ['client', 'Client'], ['groupement', 'Groupement'],
    ['prospect', 'Prospect'], ['catalogue', 'Catalogue'], ['achats', 'Achats']
  ];
  // Les trois publics commerciaux partagent le composeur par catégorie.
  var AVEC_COMPOSEUR = { client: 1, groupement: 1, prospect: 1 };

  var S = {
    mode: 'comptoir', ph: null, grp: null, toutGrp: false, fam: 'all', q: '', sansRupture: false,
    page: 0, horsStock: false,
    sm: null,  // composition par catégorie, chargée au 1er rendu
    catStock: false, catLabo: '',   // filtres propres à l'onglet Catalogue
    sel: null,  // { cip: 1 } — produits retenus pour le document
    doc: null,  // retouches du document (titre, ordre, lignes retirees, champs)
    apercu: false
  };
  var PAR_PAGE = 40;

  V2.produits = V2.produits || {};
  V2.produits.S = S;

  // ── Données ────────────────────────────────────────────────────
  V2.produits.index = function () {
    var M = window.V2PRODUITS;
    if (!M) return null;
    var sig = (V2.sales || []).length + ':' + (V2.pharmacies || []).length;
    if (V2.produits._idx && V2.produits._sig === sig) return V2.produits._idx;
    // Groupements canonisés AVANT indexation : sinon les variantes d'un même
    // groupement sont comptées comme des groupes différents.
    var offs = (V2.pharmacies || []).map(function (p) {
      return { id: p.id, name: p.name, cp: p.cp, ca: p.ca, ville: p.ville,
               groupement: canonGrp(p.groupement) };
    });
    V2.produits._idx = M.indexer(offs, V2.sales || []);
    V2.produits._sig = sig;
    return V2.produits._idx;
  };
  // ── Le catalogue Intégral EN ENTIER ────────────────────────────
  // PROD_STATS ne connaît que ce que le réseau achète : 6 292 références sur
  // les 16 305 du catalogue. Les 10 013 autres — tout ce qu'Intégral référence
  // sans encore le vendre — n'existaient nulle part dans l'app. Ce fichier
  // arrive à la demande (1,3 Mo), uniquement quand on ouvre l'onglet Catalogue.
  V2.produits.catalogueIndex = function () {
    if (V2.produits._cat) return V2.produits._cat;
    var C = window.CATALOGUE_COMPLET;
    if (!C || !C.rows || !C.rows.length) return null;
    var m = {}, L = C.labos || [], MO = C.mols || [], r, i;
    for (i = 0; i < C.rows.length; i++) {
      r = C.rows[i];
      m[r[0]] = {
        c: r[0], cip: r[0], d: r[1],
        labo: r[2] >= 0 ? (L[r[2]] || '') : '', mol: r[3] >= 0 ? (MO[r[3]] || '') : '',
        f: r[4], ppht: r[5], net: r[6], stock: r[7], mitm: !!r[8], n: r[9]
      };
    }
    V2.produits._cat = m;
    return m;
  };
  function fiche(cip) {
    if (!V2.produits._ps) {
      var m = {}, PS = window.PROD_STATS || [], i;
      for (i = 0; i < PS.length; i++) m[String(PS[i].c)] = PS[i];
      V2.produits._ps = m;
    }
    var f = V2.produits._ps[String(cip)];
    if (f) return f;
    // Hors du périmètre du réseau : le catalogue prend le relais. Même forme
    // (d, f, ppht, net) — tout ce qui suit, document et PDF compris, marche
    // sans rien savoir de la provenance.
    var C = V2.produits.catalogueIndex();
    return (C && C[String(cip)]) || null;
  }
  function famDe(cip) { var f = fiche(cip); return f ? f.f : ''; }
  // 08/11/2026 — Le badge « rupture ANSM » lisait ruptures-data.js, figé au 06/07/2026
  // (signalements 2024-2025) : 3 866 produits marqués, pour 23 vraiment en rupture au relevé
  // ANSM du jour. Il lit désormais ansm-dispo.json (robot quotidien), statut « Rupture de stock »
  // seulement (les tensions restent dans le panneau produit). Rien tant que le relevé n'est pas là.
  var RUPT = { etat: 0, cips: null };
  function rupturesDe(j) {
    var out = {}, i, k, it, cs;
    for (i = 0; j && j.items && i < j.items.length; i++) {
      it = j.items[i]; cs = it.cips || [];
      if (!/Rupture/.test(it.st || '')) continue;
      for (k = 0; k < cs.length; k++) out[String(cs[k])] = 1;
    }
    return out;
  }
  function rupturesAnsm() {
    if (RUPT.etat === 0 && typeof fetch === 'function') {
      var route = V2.route && V2.route.name;
      RUPT.etat = 1;
      fetch('ansm-dispo.json?v=' + new Date().toISOString().slice(0, 10), { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) {
          if (!j) { RUPT.etat = 3; return; }
          RUPT.cips = rupturesDe(j); RUPT.etat = 2; V2.produits._catListe = null;
          if (V2.route && V2.route.name === route && V2.render) V2.render();
        }, function () { RUPT.etat = 3; });
    }
    return RUPT.cips;
  }
  function enRupture(cip) {
    var R = rupturesAnsm();
    return !!(R && R[String(cip)]);
  }
  V2.produits.enRupture = enRupture;
  V2.produits.rupturesEtat = function () { return RUPT.etat; };
  V2.produits._rupturesDe = rupturesDe;
  function stockIP() { return (window.STOCK_IP && window.STOCK_IP.data) || {}; }

  // ── Groupements : nom canonique et logo ────────────────────────
  // L'app fusionne les variantes de noms via GRP_ALIAS. Sans ça, « UPP » (73
  // officines), « Pharm-Upp » (4) et « UPP ULTRA » (3) apparaissent comme trois
  // groupements distincts — et le logo, indexé sur « Pharm-Upp », ne sort jamais.
  function normCle(x) {
    var v = String(x == null ? '' : x).toLowerCase();
    if (v.normalize) v = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return v.replace(/[^a-z0-9]/g, '');
  }
  function canonGrp(nom) {
    nom = String(nom == null ? '' : nom).trim();
    if (!nom) return '';
    if (V2.canonGrp) { try { return V2.canonGrp(nom) || nom; } catch (e) {} }
    var A = window.GRP_ALIAS || {};
    return A[normCle(nom)] || nom;
  }
  // Logos embarqués en local (base64) dans wml-officines-data.js. Indexés sur
  // le nom BRUT : on les réindexe sur le nom canonique normalisé.
  function logos() {
    if (V2.produits._logos) return V2.produits._logos;
    // Deux sources : les logos historiques de wml-officines-data.js et le
    // complément de grp-logos-plus.js (récupéré depuis les sites des
    // groupements, puis filtré à l'œil — un mauvais logo est pire que rien).
    var out = {}, k, srcs = [window.GRP_LOGOS || {}, window.GRP_LOGOS_PLUS || {}], si;
    for (si = 0; si < srcs.length; si++) {
      var src = srcs[si];
      for (k in src) {
        if (!Object.prototype.hasOwnProperty.call(src, k)) continue;
        var c = normCle(canonGrp(k));
        if (c && !out[c]) out[c] = src[k];
        var b = normCle(k);
        if (b && !out[b]) out[b] = src[k];
      }
    }
    V2.produits._logos = out;
    return out;
  }
  // Image si on l'a, sinon pastille d'initiales — jamais de trou dans la mise
  // en page. Même principe que grpLogo() de v2-pharma.js.
  function logoGrp(nom, grand) {
    var cls = 'pr-logo' + (grand ? ' pr-logo-g' : '');
    var l = logos()[normCle(canonGrp(nom))];
    if (l) return '<span class="' + cls + '"><img src="' + esc(l) + '" alt=""></span>';
    var ini = String(nom || '?').replace(/[^A-Za-zÀ-ÿ0-9]+/g, ' ').trim().split(/\s+/)
      .slice(0, 2).map(function (w) { return w.charAt(0); }).join('').toUpperCase() || '?';
    return '<span class="' + cls + ' pr-logo-x">' + esc(ini) + '</span>';
  }
  // Sous ce seuil, « 2 pharmacies le prennent » dessert l'argument : on se tait.
  var SEUIL_PREUVE = 10;

  // ── Recherche : une seule barre pour les officines ET les groupements ──
  // Taper ne doit JAMAIS relancer V2.render() : le champ perdrait le focus et
  // le clavier se refermerait sur iPhone. On ne rafraîchit que la liste.
  var MAX_OFF = 12, MAX_GRP = 4;
  var suggCourantes = [], suggSel = -1;

  function sansAccent(x) {
    var v = String(x == null ? '' : x).toLowerCase();
    if (v.normalize) v = v.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    return v;
  }
  function suggestions(q) {
    q = sansAccent(q).trim();
    if (!q) return [];
    var out = [], i;
    // Groupements d'abord : ils mènent à une liste entière, pas à une officine.
    var G = groupements();
    for (i = 0; i < G.noms.length && out.length < MAX_GRP; i++) {
      var n = G.noms[i];
      if (sansAccent(n).indexOf(q) < 0) continue;
      out.push({ type: 'grp', cle: n, titre: n, sous: G.n[n] + ' officines', logo: logoGrp(n) });
    }
    var phs = (V2.pharmacies || []).filter(function (p) { return !V2.voitVentesDe || V2.voitVentesDe(p.id); }), nOff = 0;   // 24/09/2026 — ses officines seulement
    for (i = 0; i < phs.length && nOff < MAX_OFF; i++) {
      var p = phs[i];
      // ⚠️ ville et cp sont vides pour une partie du parc : on ne se repose
      // jamais dessus seul, le nom suffit toujours à retrouver une officine.
      var foin = sansAccent((p.name || '') + ' ' + (p.ville || '') + ' ' + (p.cp || ''));
      if (foin.indexOf(q) < 0) continue;
      var g = canonGrp(p.groupement);
      var sous = [p.ville || '', p.cp || '', g].filter(Boolean).join(' · ');
      out.push({ type: 'off', cle: String(p.id), titre: p.name || ('Officine ' + p.id),
                 sous: sous || 'officine', logo: g ? logoGrp(g) : '' });
      nOff++;
    }
    return out;
  }
  function suggHtml(liste) {
    if (!liste.length) return '';
    var h = '', i;
    for (i = 0; i < liste.length; i++) {
      var x = liste[i];
      h += '<button class="pr-sug' + (i === suggSel ? ' on' : '') +
        '" onmousedown="event.preventDefault()" onclick="V2.produits.rechChoisir(' + i + ')">' +
        (x.logo || '') +
        '<span class="pr-sug-m"><span class="pr-sug-t">' + esc(x.titre) + '</span>' +
        '<span class="pr-sug-s">' + esc(x.sous) + '</span></span>' +
        '<span class="pr-sug-k">' + (x.type === 'grp' ? 'groupement' : 'officine') + '</span></button>';
    }
    return h;
  }
  function rafraichirSugg() {
    var box = document.getElementById('pr-sugg');
    if (!box) return;
    box.innerHTML = suggHtml(suggCourantes);
    box.style.display = suggCourantes.length ? 'block' : 'none';
  }
  var tr = null;
  V2.produits.rechSaisie = function (v) {
    if (tr) clearTimeout(tr);
    tr = setTimeout(function () {
      suggCourantes = suggestions(v);
      suggSel = suggCourantes.length ? 0 : -1;
      rafraichirSugg();
    }, 180);
  };
  V2.produits.rechChoisir = function (i) {
    var x = suggCourantes[i];
    if (!x) return;
    suggCourantes = []; suggSel = -1;
    // Choisir un groupement bascule sur l'onglet Groupement, choisir une
    // officine sur l'onglet Client : la recherche pilote le mode.
    if (x.type === 'grp') { S.mode = 'groupement'; S.grp = x.cle; V2.produits._grpCle = null; }
    else { S.mode = 'client'; S.ph = x.cle; }
    S.page = 0;
    V2.render();
  };
  V2.produits.rechTouche = function (e) {
    if (!e) return;
    var k = e.key;
    if (k === 'Escape') { suggCourantes = []; suggSel = -1; rafraichirSugg(); return; }
    if (!suggCourantes.length) return;
    if (k === 'ArrowDown' || k === 'ArrowUp') {
      e.preventDefault();
      suggSel = (suggSel + (k === 'ArrowDown' ? 1 : -1) + suggCourantes.length) % suggCourantes.length;
      rafraichirSugg();
    } else if (k === 'Enter') {
      e.preventDefault();
      V2.produits.rechChoisir(suggSel < 0 ? 0 : suggSel);
    }
  };
  V2.produits.rechFermer = function () {
    setTimeout(function () { suggCourantes = []; suggSel = -1; rafraichirSugg(); }, 120);
  };

  // La barre, posée en tête des modes Client et Groupement.
  function barreRecherche(place) {
    return '<div class="pr-rech">' +
      '<div class="pr-search pr-rech-in">' + ICO('search', 16, 2) +
        '<input type="search" autocomplete="off" placeholder="' + escAttr(place) + '"' +
        ' oninput="V2.produits.rechSaisie(this.value)"' +
        ' onkeydown="V2.produits.rechTouche(event)"' +
        ' onblur="V2.produits.rechFermer()">' +
      '</div>' +
      '<div class="pr-sugg" id="pr-sugg" style="display:none"></div>' +
      '</div>';
  }

  // CIP de nos listes négociées : « OFFRE IP Générique » et « Offres
  // Privilèges IP » (crm/marketing-offers.js). 41 références, 35 en stock.
  function cipsExclusifs() {
    if (V2.produits._excl) return V2.produits._excl;
    var set = {}, O = window.MARKETING_IP_OFFERS || [], i, j;
    for (i = 0; i < O.length; i++) {
      if (!/Générique|Privilèges/i.test(String(O[i].title || ''))) continue;
      var pr = O[i].products || [];
      for (j = 0; j < pr.length; j++) {
        var c = String(pr[j].cip13 || pr[j].ean || '').replace(/\D/g, '');
        if (c) set[c] = 1;
      }
    }
    V2.produits._excl = set;
    return set;
  }
  // CIP → laboratoire. Génériques : GENERIQUEURS. Biosimilaires : la base
  // BIOSIMILAIRES, où chaque produit porte ses CIP.
  function laboParCip() {
    if (V2.produits._labo) return V2.produits._labo;
    var m = {}, G = window.GENERIQUEURS, c;
    if (G) {
      var d = G.data || G;
      for (c in d) {
        if (!Object.prototype.hasOwnProperty.call(d, c)) continue;
        var v = d[c];
        m[String(c)] = typeof v === 'string' ? v : (v && (v.labo || v.g)) || null;
      }
    }
    var BS = window.BIOSIMILAIRES, i, j, k;
    if (BS && BS.molecules) {
      for (i = 0; i < BS.molecules.length; i++) {
        var lst = BS.molecules[i].biosimilaires || [];
        for (j = 0; j < lst.length; j++) {
          var cips = lst[j].cips || [];
          for (k = 0; k < cips.length; k++) if (lst[j].labo) m[String(cips[k])] = lst[j].labo;
        }
      }
    }
    V2.produits._labo = m;
    return m;
  }
  function catalogue() {
    // ⚠️ Pas `_cat` : c'est la table du catalogue complet (catalogueIndex).
    // Partager la clé rendait l'une ou l'autre illisible selon l'onglet ouvert en premier.
    if (V2.produits._catListe) return V2.produits._catListe;
    var PS = window.PROD_STATS || [], ST = stockIP();
    var EX = cipsExclusifs(), LB = laboParCip();
    var out = [], i;
    for (i = 0; i < PS.length; i++) {
      var r = PS[i], c = String(r.c);
      out.push({ cip: c, fam: r.f, n: +r.n || 0, ppht: +r.ppht || 0,
                 stock: +ST[c] || 0, rupture: enRupture(c),
                 labo: LB[c] || null, exclusif: !!EX[c] });
    }
    V2.produits._catListe = out;
    return out;
  }

  // ── Composition par catégorie ──────────────────────────────────
  var PRESETS = {
    decouverte: { l: 'Découverte', q: { pr_low: 50, pr_mid: 20, pr_high: 5, nr: 10, gen: 20, biosim: 0 }, a: { pr_low: 8 } },
    petitsprix: { l: 'Petits prix', q: { pr_low: 80, pr_mid: 0, pr_high: 0, nr: 0, gen: 0, biosim: 0 }, a: { pr_low: 8 } },
    large:      { l: 'Large', q: { pr_low: 40, pr_mid: 40, pr_high: 10, nr: 30, gen: 40, biosim: 10 }, a: {} }
  };
  function smDefaut() {
    var p = PRESETS.decouverte;
    return {
      quotas: JSON.parse(JSON.stringify(p.q)), abandonMin: JSON.parse(JSON.stringify(p.a)),
      labos: {}, exclusifs: {}, nom: '', plie: false
    };
  }
  // Toute composition qui entre ici est normalisée : un réglage tronqué ne
  // doit JAMAIS produire un écran blanc en rendez-vous.
  function smNormaliser(b) {
    var d = smDefaut(), i, k;
    if (!b || typeof b !== 'object') return d;
    if (!b.quotas || typeof b.quotas !== 'object') b.quotas = d.quotas;
    if (!b.abandonMin || typeof b.abandonMin !== 'object') b.abandonMin = {};
    if (!b.labos || typeof b.labos !== 'object') b.labos = {};
    if (!b.exclusifs || typeof b.exclusifs !== 'object') b.exclusifs = {};
    for (k in b.labos) {
      if (Object.prototype.hasOwnProperty.call(b.labos, k) && !Array.isArray(b.labos[k])) b.labos[k] = [];
    }
    for (i = 0; i < FAM_ORDRE.length; i++) {
      k = FAM_ORDRE[i];
      b.quotas[k] = Math.max(0, Math.min(300, parseInt(b.quotas[k], 10) || 0));
    }
    b.nom = typeof b.nom === 'string' ? b.nom : '';
    b.plie = !!b.plie;
    return b;
  }
  function smCharger() {
    try { return smNormaliser(JSON.parse(localStorage.getItem('produits.surmesure'))); }
    catch (e) { return smDefaut(); }
  }
  function smSauver() {
    try { localStorage.setItem('produits.surmesure', JSON.stringify(S.sm)); } catch (e) {}
  }

  // ── Sélection : quels produits partent dans le document ────────
  // Pas de quantité : ce qui se règle, c'est le NOMBRE de meilleurs produits
  // par catégorie (le composeur). Ici on ne fait qu'inclure ou exclure.
  function selCharger() {
    try {
      var b = JSON.parse(localStorage.getItem('produits.selection')), out = {}, c;
      if (b && typeof b === 'object' && !Array.isArray(b)) {
        for (c in b) if (Object.prototype.hasOwnProperty.call(b, c)) out[String(c)] = 1;
      }
      return out;
    } catch (e) { return {}; }
  }
  function selSauver() {
    try { localStorage.setItem('produits.selection', JSON.stringify(S.sel)); } catch (e) {}
  }
  function selNb() {
    var n = 0, c;
    for (c in S.sel) if (Object.prototype.hasOwnProperty.call(S.sel, c)) n++;
    return n;
  }

  // ── Commandes appelées depuis le HTML ──────────────────────────
  V2.produits.setMode = function (m) {
    S.mode = m; S.page = 0;
    // P-2 : revenir au comptoir ramène à l'accueil de l'écran, jamais à « Parcourir tout ».
    if (m === 'comptoir' && V2.comptoir && V2.comptoir.reinit) V2.comptoir.reinit();
    // Arrivé par #produits/<officine> : tant que l'adresse porte l'officine,
    // chaque rendu repasse en mode Client — changer de vue serait impossible.
    if (V2.route && V2.route.param) {
      V2.route.param = null;
      try { history.replaceState(null, '', '#produits'); } catch (e) {}
    }
    V2.render();
  };
  V2.produits.setPh = function (id) { S.ph = id || null; S.page = 0; V2.render(); };
  V2.produits.setToutGrp = function (v) {
    S.toutGrp = !!v; S.page = 0; V2.produits._grpCle = null; V2.render();
  };
  V2.produits.setGrp = function (g) { S.grp = g || null; S.page = 0; V2.produits._ach = null; V2.render(); };
  V2.produits.setFam = function (k) { S.fam = k; S.page = 0; V2.render(); };
  V2.produits.setRupt = function () { S.sansRupture = !S.sansRupture; S.page = 0; V2.render(); };
  V2.produits.setHorsStock = function () { S.horsStock = !S.horsStock; S.page = 0; V2.produits._ach = null; V2.render(); };
  V2.produits.plus = function () { S.page += 1; V2.render(); };
  var tq = null;
  V2.produits.setQ = function (v) {
    S.q = v || '';
    if (tq) clearTimeout(tq);
    tq = setTimeout(function () { S.page = 0; V2.render(); }, 220);
  };
  V2.produits.smQuota = function (fam, delta) {
    S.sm.quotas[fam] = Math.max(0, Math.min(300, (+S.sm.quotas[fam] || 0) + delta));
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smQuotaSet = function (fam, v) {
    var n = parseInt(String(v).replace(/\D/g, ''), 10);
    S.sm.quotas[fam] = isNaN(n) ? 0 : Math.max(0, Math.min(300, n));
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smAbandon = function (fam, v) {
    var n = parseFloat(v);
    if (!n) delete S.sm.abandonMin[fam]; else S.sm.abandonMin[fam] = n;
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smLabo = function (fam, nom) {
    var l = S.sm.labos[fam] || (S.sm.labos[fam] = []);
    var i = l.indexOf(nom);
    if (i >= 0) l.splice(i, 1); else l.push(nom);
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smLabosTous = function (fam) { S.sm.labos[fam] = []; S.page = 0; smSauver(); V2.render(); };
  V2.produits.smPartenaires = function (fam) {
    var l = S.sm.labos[fam] || [];
    var memes = l.length === PARTENAIRES.length &&
      PARTENAIRES.every(function (p) { return l.indexOf(p) >= 0; });
    S.sm.labos[fam] = memes ? [] : PARTENAIRES.slice();
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smExclusif = function (fam) {
    S.sm.exclusifs[fam] = !S.sm.exclusifs[fam];
    S.page = 0; smSauver(); V2.render();
  };
  V2.produits.smPlier = function () { S.sm.plie = !S.sm.plie; smSauver(); V2.render(); };
  V2.produits.smPreset = function (k) {
    var p = PRESETS[k]; if (!p) return;
    S.sm.quotas = JSON.parse(JSON.stringify(p.q));
    S.sm.abandonMin = JSON.parse(JSON.stringify(p.a));
    S.sm.labos = {}; S.sm.exclusifs = {};
    S.page = 0; smSauver(); V2.render();
  };
  var tn = null;
  V2.produits.smNom = function (v) {
    S.sm.nom = v || '';
    if (tn) clearTimeout(tn);
    tn = setTimeout(smSauver, 400);
  };
  V2.produits.selBascule = function (cip) {
    cip = String(cip);
    if (S.sel[cip]) delete S.sel[cip]; else S.sel[cip] = 1;
    selSauver(); V2.render();
  };
  V2.produits.selVider = function () { S.sel = {}; selSauver(); V2.render(); };
  V2.produits.selSauver = selSauver;   // le panier du comptoir (v2-comptoir.js) écrit dans la même sélection
  V2.produits.setCatStock = function () { S.catStock = !S.catStock; S.page = 0; V2.render(); };
  V2.produits.setCatLabo = function (v) { S.catLabo = v || ''; S.page = 0; V2.render(); };

  // ── Filtres d'affichage ────────────────────────────────────────
  function filtrer(lignes) {
    var q = S.q.trim().toLowerCase(), out = [], i;
    for (i = 0; i < lignes.length; i++) {
      var l = lignes[i], f = fiche(l.cip);
      if (S.fam !== 'all' && (!f || f.f !== S.fam)) continue;
      if (S.sansRupture && enRupture(l.cip)) continue;
      if (q) {
        var lib = (f && f.d ? f.d : '').toLowerCase();
        if (lib.indexOf(q) < 0 && String(l.cip).indexOf(q) < 0) continue;
      }
      out.push(l);
    }
    return out;
  }
  // Les listes « trou vs confrères » ne portent pas la famille : on l'ajoute
  // pour pouvoir leur appliquer le composeur comme à un prospect.
  function avecFamille(lignes) {
    var out = [], i;
    for (i = 0; i < lignes.length; i++) {
      var l = lignes[i];
      if (l.fam) { out.push(l); continue; }
      // ⚠️ On RECOPIE tous les champs. Une liste figée perdait en silence les
      // champs des nouvelles listes (statut, adhérents, clients IP) : le
      // groupement affichait « 0 à pousser » alors qu'il y en avait 340.
      var c = {}, k;
      for (k in l) if (Object.prototype.hasOwnProperty.call(l, k)) c[k] = l[k];
      c.fam = famDe(l.cip);
      out.push(c);
    }
    return out;
  }

  // ── Briques de rendu ───────────────────────────────────────────
  // 22/11/2026 : « du 15 septembre au 5 novembre » sous « en stock » quand le stock a plus de 30 jours (dates lues dans les fichiers de stock).
  function stockMention() {
    var t = V2.stockDateTxt ? V2.stockDateTxt() : '';
    return typeof t === 'string' && t ? ' <small style="font-weight:500">' + esc(t.replace(/^stock /, '')) + '</small>' : '';
  }
  function vide(t, d) {
    return '<div class="v2-empty"><div class="v2-empty-t">' + esc(t) + '</div>' +
      '<div class="v2-empty-d">' + esc(d) + '</div></div>';
  }
  /* CONTINGENTEMENT DE VENTE (appro-source.json, colonnes contmode/contqte).
     Ce que CHAQUE officine peut nous commander par période — pas un plafond
     d'achat (sens tranché par Will le 28/09/2026, voir quotaDe dans v2-appro.js).
     Sur 72 références seulement : Gardasil 9, Shingrix, Eliquis, Trulicity…
     Il est ici pour qu'un commercial ne promette pas une quantité qu'on ne
     servira pas. Le flux arrive en différé : tant qu'il n'est pas là, rien ne
     s'affiche (jamais « 0 », qui se lirait comme « interdit à la vente »). */
  var PERIODE = { Semaine: 'semaine', Quinzaine: 'quinzaine', Mois: 'mois' };
  function badgeCont(cip) {
    var C = V2.approCtx, q = C && C.quota ? C.quota(cip) : null;
    if (!q || !(+q.qte > 0)) return '';
    var per = PERIODE[q.mode] || String(q.mode || '').toLowerCase();
    return '<span class="pr-cont" title="Contingenté : chaque officine peut en commander ' +
      esc(q.qte + ' par ' + per) + ' (relevé du ' + esc(C.fdate ? C.fdate(q.asof) : q.asof) +
      ')">' + esc(q.qte + ' / ' + per + ' par officine') + '</span>';
  }
  function enTeteProduit(l) {
    var f = fiche(l.cip);
    var lib = f && f.d ? f.d : ('CIP ' + l.cip);
    var fam = f && FAM[f.f] ? FAM[f.f] : null;
    return '<div class="pr-t-d">' + esc(lib) +
      (fam ? '<span class="pr-fam" style="--fc:' + fam.c + '">' + esc(fam.l) + '</span>' : '') +
      (enRupture(l.cip) ? '<span class="pr-rupt">rupture ANSM</span>' : '') + badgeCont(l.cip) +
      '</div>';
  }
  function boutonSel(cip) {
    var c = escAttr(cip), pris = !!S.sel[String(cip)];
    return '<td class="n pr-t-act"><button class="pr-t-add' + (pris ? ' on' : '') +
      '" title="' + (pris ? '✓ Dans le document' : '+ Ajouter au document') +
      '" aria-label="' + (pris ? 'Retirer du document' : 'Ajouter au document') +
      '" onclick="V2.produits.selBascule(\'' + c + '\')">' + (pris ? '✓' : '+') + '</button></td>';
  }
  // 03/12/2026 — « une seule mise en forme par onglet » (choix cliqué de Will :
  // « Tableau partout ») : Client, Prospect et Achats prennent le tableau dense
  // de Groupement et Catalogue (demandé par Will le 12/08, bf3002aff). La phrase
  // d'argument passe en 2e ligne sous le nom ; aucun chiffre n'est retiré.
  function celProduit(l) { return '<td class="pr-t-l">' + enTeteProduit(l) + '</td>'; }
  // La phrase d'argument : une 2e ligne sur toute la largeur (à 390 px, coincée
  // sous le nom, elle triplait la hauteur de chaque ligne — mesuré sous WebKit).
  function ligneArg(arg, n) {
    return '<tr class="pr-tr-arg"><td colspan="' + n + '"><div class="pr-t-arg">' + arg + '</div></td></tr>';
  }
  function cel(v, k, cls) {
    return '<td class="n' + (cls ? ' ' + cls : '') + '" data-k="' + k + '">' + v + '</td>';
  }
  function tableLignes(cls, entetes, corps) {
    var th = '', i;
    for (i = 0; i < entetes.length; i++) th += '<th' + (i ? ' class="n"' : '') + '>' + entetes[i] + '</th>';
    return '<div class="pr-t-wrap"><table class="pr-t pr-tl ' + cls + '"><thead><tr>' + th +
      '</tr></thead><tbody>' + corps + '</tbody></table></div>';
  }
  function liste(lignes, visibles, table) {
    if (!lignes.length) {
      return vide('Aucun produit avec ces filtres', 'Élargissez la recherche ou changez de catégorie.');
    }
    return table +
      (visibles.length < lignes.length
        ? '<button class="v2-btn pr-plus" onclick="V2.produits.plus()">Voir 40 produits de plus</button>'
        : '');
  }
  function rendreLignes(lignes, fn) {
    // Le document reprend TOUTE la liste filtree, pas seulement la page visible.
    V2.produits._affichees = lignes;
    var visibles = lignes.slice(0, (S.page + 1) * PAR_PAGE), corps = '', i;
    for (i = 0; i < visibles.length; i++) corps += fn(visibles[i]);
    return { visibles: visibles, corps: corps };
  }

  // ── Le composeur, partagé par les trois publics ────────────────
  function ligneLabos(fam) {
    if (!LABOS_FAM[fam] || !(+S.sm.quotas[fam] > 0)) return '';
    var M = window.V2PRODUITS;
    var choisis = S.sm.labos[fam] || [];
    var dispo = M.labosDisponibles(catalogue(), fam).slice(0, NB_LABOS_AFFICHES);
    if (!dispo.length) return '';
    var q = function (v) { return String(v).replace(/[\\'"<>&]/g, ''); };
    var c = '<span class="pr-chip sm-lab' + (choisis.length ? '' : ' on') +
      '" onclick="V2.produits.smLabosTous(\'' + fam + '\')">Tous</span>';
    if (fam === 'gen') {
      var memes = choisis.length === PARTENAIRES.length &&
        PARTENAIRES.every(function (p) { return choisis.indexOf(p) >= 0; });
      c += '<span class="pr-chip sm-lab' + (memes ? ' on' : '') +
        '" onclick="V2.produits.smPartenaires(\'gen\')">Partenaires</span>' +
        '<span class="pr-chip sm-lab sm-excl' + (S.sm.exclusifs.gen ? ' on' : '') +
        '" onclick="V2.produits.smExclusif(\'gen\')">Exclusivités</span>';
    }
    for (var i = 0; i < dispo.length; i++) {
      c += '<span class="pr-chip sm-lab' + (choisis.indexOf(dispo[i].nom) >= 0 ? ' on' : '') +
        '" onclick="V2.produits.smLabo(\'' + fam + '\',\'' + q(dispo[i].nom) + '\')">' +
        esc(dispo[i].nom) + ' <em>' + dispo[i].n + '</em></span>';
    }
    return '<div class="pr-chips pr-defile sm-labos">' + c + '</div>';
  }
  function ligneComposeur(fam, dispo) {
    var q = +S.sm.quotas[fam] || 0;
    // Rouge UNIQUEMENT si la categorie est demandee et qu'il n'y a rien du
    // tout : demander 50 quand il en existe 5 n'est pas une erreur, on prend
    // les 5. Tout peindre en rouge rendrait l'alerte invisible.
    var manque = dispo != null && q > 0 && dispo === 0;
    var sel;
    if (REGLE_ABANDON[fam]) {
      var cur = S.sm.abandonMin[fam] || 0, i;
      sel = '<select class="sm-ab" aria-label="Abandon de marge minimum" onchange="V2.produits.smAbandon(\'' + fam + '\',this.value)">';
      for (i = 0; i < PALIERS_ABANDON.length; i++) {
        var p = PALIERS_ABANDON[i];
        sel += '<option value="' + p + '"' + (cur === p ? ' selected' : '') + '>' +
               (p === 0 ? 'tous' : '≥ ' + p + ' %') + '</option>';
      }
      sel += '</select>';
    } else {
      sel = '<span class="sm-ab-non">—</span>';
    }
    return '<div class="sm-row">' +
      '<div class="sm-fam"><span class="sm-dot" style="background:' + FAM[fam].c + '"></span>' +
        esc(FAM[fam].l) +
        (dispo != null ? '<em class="' + (manque ? 'sm-manque' : '') + '">' + num(dispo) + ' dispo</em>' : '') +
      '</div>' +
      '<div class="sm-ctl">' +
        '<button class="sm-b" aria-label="Moins" onclick="V2.produits.smQuota(\'' + fam + '\',-5)">–</button>' +
        '<input class="sm-n" inputmode="numeric" value="' + q + '" onchange="V2.produits.smQuotaSet(\'' + fam + '\',this.value)">' +
        '<button class="sm-b" aria-label="Plus" onclick="V2.produits.smQuota(\'' + fam + '\',5)">+</button>' +
        sel +
      '</div>' +
      ligneLabos(fam) +
      '</div>';
  }
  // `dispo` : nombre de références éligibles par catégorie. Connu pour un
  // prospect (le moteur le rend) ; pour un client ou un groupement on compte
  // les lignes de sa propre liste avant limitation.
  function composeurHtml(dispo) {
    var M = window.V2PRODUITS, i, k;
    var resume = [];
    for (i = 0; i < FAM_ORDRE.length; i++) {
      k = FAM_ORDRE[i];
      if (+S.sm.quotas[k] > 0) resume.push(S.sm.quotas[k] + ' ' + FAM_COURT[k]);
    }
    var entete = '<button class="sm-plier" onclick="V2.produits.smPlier()">' +
      (S.sm.plie ? '▸ Régler la liste' : '▾ Replier le réglage') +
      '<em>' + esc(resume.length ? resume.join(' · ') : 'aucune catégorie') + '</em></button>';
    if (S.sm.plie) return entete;
    var comp = '';
    for (i = 0; i < M.FAMILLES.length; i++) {
      comp += ligneComposeur(M.FAMILLES[i], dispo ? (dispo[M.FAMILLES[i]] || 0) : null);
    }
    var presets = '';
    for (k in PRESETS) {
      if (!Object.prototype.hasOwnProperty.call(PRESETS, k)) continue;
      presets += '<span class="pr-chip" onclick="V2.produits.smPreset(\'' + k + '\')">' + esc(PRESETS[k].l) + '</span>';
    }
    return entete + '<div class="pr-chips sm-presets">' + presets + '</div>' +
      '<div class="sm-grille">' + comp + '</div>';
  }
  function compterParFamille(lignes) {
    var d = {}, i;
    for (i = 0; i < FAM_ORDRE.length; i++) d[FAM_ORDRE[i]] = 0;
    for (i = 0; i < lignes.length; i++) if (d[lignes[i].fam] !== undefined) d[lignes[i].fam]++;
    return d;
  }

  function filtresHtml() {
    // Les catégories se choisissent déjà dans le composeur : des puces de
    // famille en dessous seraient redondantes et contradictoires.
    var fams = '';
    if (!AVEC_COMPOSEUR[S.mode]) {
      var chips = '<span class="pr-chip' + (S.fam === 'all' ? ' on' : '') +
        '" onclick="V2.produits.setFam(\'all\')">Toutes familles</span>', i, k;
      for (i = 0; i < FAM_ORDRE.length; i++) {
        k = FAM_ORDRE[i];
        chips += '<span class="pr-chip' + (S.fam === k ? ' on' : '') +
          '" onclick="V2.produits.setFam(\'' + k + '\')">' + esc(FAM[k].l) + '</span>';
      }
      fams = '<div class="pr-chips pr-defile">' + chips + '</div>';
    }
    return '<div class="pr-filtres">' +
      '<div class="pr-search">' + ICO('search', 16, 2) +
        '<input placeholder="Produit ou CIP…" value="' + escAttr(S.q) +
        '" oninput="V2.produits.setQ(this.value)">' +
      '</div>' + fams +
      '<div class="pr-chips">' +
        '<span class="pr-chip' + (S.sansRupture ? ' on' : '') +
        '" onclick="V2.produits.setRupt()">Masquer les ruptures ANSM</span>' +
      '</div></div>';
  }

  // 14/10/2026 — « ventes réseau <période> » lu dans WML_MOIS (écrit par le générateur, format 'AAAA-MM', une ou
  // deux années), jamais écrit en dur : le texte « jan.–juin 2026 » était déjà faux (les ventes vont plus loin).
  // Même forme que periodLabel (v2-pharma.js) : « janv.–sept. 2026 » ; sur deux années « déc. 2026–janv. 2027 ».
  function sourceVentes() {
    var MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    var ms = window.WML_MOIS;
    if (!ms || !ms.length) return 'ventes réseau';
    var f = String(ms[0]).split('-'), l = String(ms[ms.length - 1]).split('-');
    if (!MN[f[1] - 1] || !MN[l[1] - 1]) return 'ventes réseau';
    return 'ventes réseau ' + (f[0] === l[0]
      ? MN[f[1] - 1] + '–' + MN[l[1] - 1] + ' ' + l[0]
      : MN[f[1] - 1] + ' ' + f[0] + '–' + MN[l[1] - 1] + ' ' + l[0]);
  }

  function actionsHtml(sousTitre) {
    return '<button class="v2-btn v2-btn-primary pr-pdf" onclick="V2.produits.apercu(true)">Voir et retoucher le document</button>' +
      '<button class="v2-btn pr-mail" onclick="V2.produits.selFicheMarketing()">Fiche marketing</button>' +
      '<button class="v2-btn pr-mail" onclick="V2.produits.documentPdf()">Sortir le PDF</button>' +
      '<button class="v2-btn pr-mail" onclick="V2.produits.documentMail()">Par mail</button>' +
      '<div class="pr-source">' + esc(sousTitre) + '</div>';
  }

  // Part des pharmacies qui prennent le produit (« 40 % », « < 1 % ») — même arrondi que les listes à proposer (remontée de Karine, 19/10/2026).
  function part(n, total) { var p = total > 0 ? Math.min(100, Math.round(n / total * 100)) : 0; return (n > 0 && p < 1) ? '< 1\u00a0%' : p + '\u00a0%'; }

  // ── Mode Client ────────────────────────────────────────────────
  function ligneClient(l) {
    var f = fiche(l.cip);
    var abandon = (f && porteAbandon(f.f) && f.ppht > 0 && f.net > 0) ? eur(f.ppht - f.net) : '—';
    return '<tr class="pr-tr">' + celProduit(l) +
      cel(eur(l.potentiel), 'potentiel', 'pr-t-pot') +
      cel((f && f.net > 0 ? eur(f.net) : '—') + V2.tarifAgeHtml(l.cip), 'prix net', 'pr-t-prix') +
      cel(abandon, 'abandon de marge', 'pr-t-ab') +
      cel(stockCase(l.stock), 'en stock') +
      boutonSel(l.cip) + '</tr>' +
      ligneArg((l._logo || '') +
        '<strong>' + part(l.peers, l._nbConf) + '</strong> des ' + num(l._nbConf) + ' ' + esc(l._grp) +
        ' le prennent' +
        (l._ip ? ' · <strong>' + part(l._ip.n, l._ip.total) + '</strong> des ' + num(l._ip.total) + ' clients IP' : '') +
        ' · <strong>' + eur(l.caMoyen) + '</strong> en moyenne', 6);
  }
  function stockCase(n) {
    return n > 0 ? '<b class="pr-t-stk">' + num(n) + '</b>' : '<span class="pr-t-nostk">0</span>';
  }
  function enteteStock() { return 'Stock' + stockMention(); }
  function rendreClient() {
    var M = window.V2PRODUITS, idx = V2.produits.index();
    if (!M || !idx) return vide('Moteur indisponible', 'Le fichier v2-produits-moteur.js n\'est pas chargé.');
    // 24/09/2026 — confidentialité : un commercial restreint ne choisit que ses officines
    var phs = (V2.pharmacies || []).filter(function (p) { return !V2.voitVentesDe || V2.voitVentesDe(p.id); }).sort(function (a, b) {
      return String(a.name || '').localeCompare(String(b.name || ''), 'fr');
    });
    if (!phs.length) return vide('Aucune officine', 'Les données réseau ne sont pas chargées.');
    if (!S.ph || (V2.voitVentesDe && !V2.voitVentesDe(S.ph))) S.ph = String(phs[0].id);

    var i;
    var r = M.listingOfficine(idx, S.ph, { stock: stockIP() });
    var libGrp = r.groupe ? r.groupe.libelle : 'confrères';
    var brutes = filtrer(avecFamille(r.lignes));
    var dispo = compterParFamille(brutes);
    var lignes = M.limiterParCategorie(brutes, S.sm.quotas);
    // Le logo n'a de sens que pour un vrai groupement : sur le chemin de repli
    // (« officines comparables »), il n'y a pas de marque à montrer.
    var nomGrp = (idx.officines[String(S.ph)] || {}).groupement || '';
    var estGrp = !!(r.groupe && r.groupe.type === 'groupement' && nomGrp);
    var logoH = estGrp ? logoGrp(nomGrp) : '';
    for (i = 0; i < lignes.length; i++) {
      lignes[i]._grp = libGrp; lignes[i]._nbConf = r.nbConfreres; lignes[i]._logo = logoH;
      // Le second compteur demande par Will : combien de clients Integral, au
      // total, prennent ce produit.
      lignes[i]._ip = M.penetration(idx, lignes[i].cip);
    }
    var pot = 0;
    for (i = 0; i < lignes.length; i++) pot += lignes[i].potentiel;

    var noteSeuil = (r.seuil != null && r.seuil < M.SEUIL_PEERS)
      ? '<div class="pr-note">Comparaison élargie : cette officine a peu de confrères actifs, ' +
        'le seuil est descendu à ' + Math.round(r.seuil * 100) + ' %.</div>' : '';
    var rl = rendreLignes(lignes, ligneClient);
    rl.corps = tableLignes('pr-tl-cli', ['Produit', 'Potentiel', 'Prix net', '<span title="Abandon de marge">Abandon</span>', enteteStock(), ''], rl.corps);

    return '<div class="pr-bandeau">' +
      barreRecherche('Officine ou groupement — nom, ville, code postal…') +
      '<div class="pr-cible">' + esc(nomCible() || '—') + '</div>' +
      '<div class="pr-ctx">' +
        '<span class="pr-ctx-grp">' + (estGrp ? logoGrp(nomGrp) : '') +
          num(r.nbConfreres) + ' ' + esc(libGrp) + '</span>' +
        '<span class="pr-ctx-pot">' + eur(pot) + ' de potentiel</span>' +
        '<span class="pr-ctx-n">' + num(lignes.length) + ' produits</span>' +
      '</div>' + noteSeuil + suiviHtml() + composeurHtml(dispo) +
      actionsHtml(sourceVentes()) +
      '</div>' + filtresHtml() + liste(lignes, rl.visibles, rl.corps) + panierHtml();
  }

  // ── Le listing : un TABLEAU dense, pas des cartes ──────────────
  // C'est la presentation de l'ancien Espace Groupements : une ligne = une
  // ligne, avec « 48/77 » et sa barre de diffusion. Les cartes a 4 tuiles
  // prenaient six fois plus de hauteur pour la meme information.
  function ligneTableau(l) {
    var f = fiche(l.cip);
    var lib = f && f.d ? f.d : ('CIP ' + l.cip);
    var net = f && f.net > 0 ? f.net : null;
    var ab = (f && porteAbandon(f.f) && f.ppht > 0 && f.net > 0) ? eur(f.ppht - f.net) : '—';
    var pct = l.taille ? Math.round(l.adherents / l.taille * 100) : 0;
    var pris = !!S.sel[String(l.cip)];
    return '<tr class="' + (l.statut === 'pousser' ? 'pr-t-gap' : '') + '">' +
      '<td class="pr-t-l">' +
        '<div class="pr-t-d">' + esc(lib) +
          (enRupture(l.cip) ? '<span class="pr-rupt">rupture ANSM</span>' : '') + badgeCont(l.cip) + '</div>' +
        '<div class="pr-t-cip">' + esc(l.cip) +
          (l.statut === 'pousser' ? '<span class="pr-t-mini">À pousser</span>' : '') + '</div>' +
      '</td>' +
      '<td>' + (l.statut === 'pousser'
        ? '<span class="pr-mk pr-mk-gap">À pousser</span>'
        : '<span class="pr-mk pr-mk-own">✓ Commande</span>') + '</td>' +
      '<td class="n pr-t-prix">' + (net > 0 ? eur(net) : '—') + '</td>' +
      '<td class="n pr-t-ab">' + ab + '</td>' +
      '<td class="n">' +
        '<div class="pr-t-diff"><b>' + num(l.adherents) + '</b><i>/' + num(l.taille) + '</i></div>' +
        '<div class="pr-t-bar"><span style="width:' + pct + '%"></span></div>' +
      '</td>' +
      '<td class="n pr-t-ip">' + num(l.clientsIP) + '<i>/' + num(l.reseauTotal) + '</i></td>' +
      '<td class="n"><button class="pr-t-add' + (pris ? ' on' : '') +
        '" onclick="V2.produits.selBascule(\'' + escAttr(l.cip) + '\')">' +
        (pris ? '✓' : '+') + '</button></td>' +
      '</tr>';
  }
  function tableauHtml(lignes) {
    var corps = '', i;
    for (i = 0; i < lignes.length; i++) corps += ligneTableau(lignes[i]);
    return '<div class="pr-t-wrap"><table class="pr-t">' +
      '<thead><tr><th>Produit</th><th>Statut</th><th class="n">Prix net</th>' +
      '<th class="n" title="Abandon de marge">Abandon</th>' +
      '<th class="n">Adhérents</th><th class="n">Clients IP</th><th></th></tr></thead>' +
      '<tbody>' + corps + '</tbody></table></div>';
  }

  // ── Mode Groupement ────────────────────────────────────────────
  function groupements() {
    var vus = {}, phs = V2.pharmacies || [], i, g;
    for (i = 0; i < phs.length; i++) {
      g = canonGrp(phs[i].groupement);
      if (g) vus[g] = (vus[g] || 0) + 1;
    }
    var noms = Object.keys(vus).sort(function (a, b) { return vus[b] - vus[a]; });
    return { noms: noms, n: vus };
  }
  function rendreGroupement() {
    var M = window.V2PRODUITS, idx = V2.produits.index();
    if (!M || !idx) return vide('Moteur indisponible', 'Le fichier v2-produits-moteur.js n\'est pas chargé.');
    var G = groupements();
    if (!G.noms.length) return vide('Aucun groupement', 'Les données réseau ne sont pas chargées.');
    if (!S.grp || G.n[S.grp] === undefined) S.grp = G.noms[0];

    // Menu déroulant EN PLUS de la recherche : la recherche sert quand on sait
    // ce qu'on cherche, le déroulant quand on veut parcourir. Ordonnés par
    // taille — 44 des 109 groupements n'ont qu'une seule officine.
    var opts = '', i, petits = false;
    for (i = 0; i < G.noms.length; i++) {
      var n = G.noms[i], nb = G.n[n];
      if (nb < 5 && !petits) { opts += '<option disabled>─────── plus petits ───────</option>'; petits = true; }
      opts += '<option value="' + escAttr(n) + '"' + (n === S.grp ? ' selected' : '') + '>' +
        esc(n) + ' · ' + nb + ' officine' + (nb > 1 ? 's' : '') + '</option>';
    }

    var cle = 'g:' + S.grp + '|' + (S.toutGrp ? 'tout' : 'trous');
    if (V2.produits._grpCle !== cle) {
      var tout = M.listingGroupementComplet(idx, S.grp, { stock: stockIP() });
      V2.produits._grpLignes = S.toutGrp
        ? tout
        : tout.filter(function (l) { return l.statut === 'pousser'; });
      V2.produits._grpCle = cle;
    }
    var brutes = filtrer(avecFamille(V2.produits._grpLignes));
    var dispo = compterParFamille(brutes);
    // « Toute la data » ne se laisse pas tronquer par le composeur : c'est
    // justement ce qu'on veut voir en entier.
    var lignes = S.toutGrp ? brutes : M.limiterParCategorie(brutes, S.sm.quotas);
    V2.produits._affichees = lignes;
    var taille = G.n[S.grp] || 0, nPris = 0, nPousser = 0;
    for (i = 0; i < lignes.length; i++) {
      if (lignes[i].statut === 'pousser') nPousser++; else nPris++;
    }
    var visibles = lignes.slice(0, (S.page + 1) * PAR_PAGE);

    return '<div class="pr-bandeau">' +
      barreRecherche('Groupement ou officine — nom, ville, code postal…') +
      '<select class="pr-select pr-grp-sel" aria-label="Choisir un groupement"' +
        ' onchange="V2.produits.setGrp(this.value)">' + opts + '</select>' +
      '<div class="pr-cible">' + logoGrp(S.grp, true) + esc(S.grp) + '</div>' +
      '<div class="pr-ctx">' +
        '<span class="pr-ctx-grp">' + num(taille) + ' adhérents</span>' +
        '<span class="pr-ctx-n">' + num(lignes.length) + ' références</span>' +
        (S.toutGrp ? '<span class="pr-ctx-pot">' + num(nPris) + ' commandées · ' +
          num(nPousser) + ' à pousser</span>' : '') +
      '</div>' +
      '<div class="pr-chips">' +
        '<span class="pr-chip' + (S.toutGrp ? '' : ' on') +
        '" onclick="V2.produits.setToutGrp(false)">Ce qu\'ils ne prennent pas</span>' +
        '<span class="pr-chip' + (S.toutGrp ? ' on' : '') +
        '" onclick="V2.produits.setToutGrp(true)">Toute la data</span>' +
      '</div>' +
      (S.toutGrp ? '' : composeurHtml(dispo)) +
      actionsHtml(sourceVentes()) +
      '</div>' + filtresHtml() +
      (lignes.length ? tableauHtml(visibles) +
        (visibles.length < lignes.length
          ? '<button class="v2-btn pr-plus" onclick="V2.produits.plus()">Voir 40 références de plus</button>'
          : '')
        : vide('Aucune référence', 'Élargissez la recherche ou changez de filtre.')) +
      panierHtml();
  }

  // ── Mode Prospect ──────────────────────────────────────────────
  function ligneProspect(l) {
    var fam = FAM[l.fam];
    var ab = l.abandon == null ? null : l.abandon;
    return '<tr class="pr-tr"><td class="pr-t-l">' +
      '<div class="pr-t-d">' + esc((fiche(l.cip) || {}).d || ('CIP ' + l.cip)) +
        (fam ? '<span class="pr-fam" style="--fc:' + fam.c + '">' + esc(fam.l) + '</span>' : '') +
        (l.rupture ? '<span class="pr-rupt">rupture ANSM</span>' : '') + badgeCont(l.cip) +
      '</div></td>' +
      cel(eur(l.net), 'prix net', 'pr-t-prix') +
      cel(ab == null ? '—' : '+' + eur(ab), 'abandon de marge', 'pr-t-ab') +
      cel(eur(l.ppht), 'tarif', 'pr-t-tarif') +
      cel(stockCase(l.stock), 'en stock') +
      boutonSel(l.cip) + '</tr>' +
      ligneArg(
        (l.n >= SEUIL_PREUVE
          ? '<strong>' + part(l.n, l._reseau) + '</strong> des ' + num(l._reseau) + ' officines du réseau nous le prennent'
          : 'Référence de niche') +
        (ab != null ? ' · <strong>+' + eur(ab) + ' par boîte</strong> pour le pharmacien (' +
          (Math.round(l.abandonPct * 10) / 10).toString().replace('.', ',') + ' %)' : ''), 6);
  }
  function rendreProspect() {
    var M = window.V2PRODUITS;
    if (!M || !M.listeSurMesure) return vide('Moteur indisponible', 'Le fichier v2-produits-moteur.js n\'est pas à jour.');
    if (!(window.PROD_STATS || []).length) return vide('Catalogue indisponible', 'Les données produits ne sont pas chargées.');
    var r = M.listeSurMesure(catalogue(), {
      quotas: S.sm.quotas, abandonMin: S.sm.abandonMin, sansRupture: S.sansRupture,
      labos: S.sm.labos, exclusifs: S.sm.exclusifs
    });
    var lignes = filtrer(r.lignes), reseau = (V2.pharmacies || []).length, i;
    for (i = 0; i < lignes.length; i++) lignes[i]._reseau = reseau;
    var rl = rendreLignes(lignes, ligneProspect);
    rl.corps = tableLignes('pr-tl-pro', ['Produit', 'Prix net', '<span title="Abandon de marge">Abandon</span>', 'Tarif', enteteStock(), ''], rl.corps);
    return '<div class="pr-bandeau">' +
      '<input class="pr-select sm-nom" placeholder="Nom de l\'officine (pour le PDF)" value="' +
        escAttr(S.sm.nom) + '" oninput="V2.produits.smNom(this.value)">' +
      composeurHtml(r.dispo) +
      '<div class="pr-ctx"><span class="pr-ctx-pot">' + num(lignes.length) + ' produits dans la liste</span></div>' +
      actionsHtml('catalogue Intégral · uniquement ce qui est en stock' + (V2.stockDateTxt && V2.stockDateTxt() ? ' (' + V2.stockDateTxt() + ')' : '')) +
      '</div>' + filtresHtml() + liste(lignes, rl.visibles, rl.corps) + panierHtml();
  }

  // ── Mode Achats (équipe achats, pas un public client) ──────────
  function generiqueur(cip) {
    var G = window.GENERIQUEURS;
    if (!G) return '';
    var d = G.data || G, e = d[String(cip)];
    if (!e) return '';
    return typeof e === 'string' ? e : (e.labo || e.g || '');
  }
  function ligneAchat(l) {
    var f = fiche(l.cip), g = generiqueur(l.cip);
    var couv = l.couverture == null ? '—'
      : (l.couverture >= 24 ? '> 24 mois'
        : (Math.round(l.couverture * 10) / 10).toString().replace('.', ',') + ' mois');
    return '<tr class="pr-tr">' + celProduit(l) +
      cel(eur(l.potentiel), 'potentiel réseau', 'pr-t-pot') +
      cel(stockCase(l.stock), 'en stock') +
      cel(esc(couv), 'couverture') +
      cel(f && f.net > 0 ? eur(f.net) : '—', 'prix net', 'pr-t-prix') + '</tr>' +
      ligneArg('<strong>' + num(l.officines) + ' officines</strong> ne nous le prennent pas' + (g ? ' · ' + esc(g) : ''), 5);
  }
  function rendreAchats() {
    var M = window.V2PRODUITS, idx = V2.produits.index();
    if (!M || !idx) return vide('Moteur indisponible', 'Le fichier v2-produits-moteur.js n\'est pas chargé.');
    // 691 listings coûtent ~600 ms : on mémorise tant que le filtre de fond
    // ne bouge pas (la recherche et les familles filtrent en aval).
    var cle = (S.horsStock ? 'hs' : 'st');
    if (V2.produits._achCle !== cle || !V2.produits._ach) {
      var l = M.listingProduits(idx, { stock: stockIP(), exigerStock: !S.horsStock });
      if (S.horsStock) l = l.filter(function (x) { return !(x.stock > 0); });
      V2.produits._ach = l;
      V2.produits._achCle = cle;
    }
    var lignes = filtrer(V2.produits._ach), i, total = 0;
    for (i = 0; i < lignes.length; i++) total += lignes[i].potentiel;
    var rl = rendreLignes(lignes, ligneAchat);
    rl.corps = tableLignes('pr-tl-ach', ['Produit', 'Potentiel réseau', enteteStock(), 'Couverture', 'Prix net'], rl.corps);
    return '<div class="pr-bandeau">' +
      '<div class="pr-ctx">' +
        '<span class="pr-ctx-n">' + num(lignes.length) + ' produits</span>' +
        '<span class="pr-ctx-pot">' + eur(total) + ' de potentiel réseau</span>' +
      '</div>' +
      '<div class="pr-chips"><span class="pr-chip' + (S.horsStock ? ' on' : '') +
        '" onclick="V2.produits.setHorsStock()">Uniquement ce qu\'on n\'a pas</span></div>' +
      '<div class="pr-source">' + esc(sourceVentes()) + '</div>' +
      '</div>' + filtresHtml() + liste(lignes, rl.visibles, rl.corps);
  }

  // ── Onglet Catalogue : tout ce qu'Intégral référence ───────────
  // Les autres onglets répondent à « quoi proposer à QUI ». Celui-ci répond à
  // « est-ce qu'on l'a ? » — la question qu'un commercial se pose au téléphone,
  // et à laquelle l'app ne savait pas répondre pour 10 013 références.
  var CAT_PAR_PAGE = 60;

  function catalogueLignes() {
    var C = V2.produits.catalogueIndex();
    if (!C) return null;
    var q = S.q.trim().toLowerCase(), out = [], c, o;
    for (c in C) {
      if (!Object.prototype.hasOwnProperty.call(C, c)) continue;
      o = C[c];
      if (S.fam !== 'all' && o.f !== S.fam) continue;
      if (S.catStock && !(o.stock > 0)) continue;
      if (S.catLabo && o.labo !== S.catLabo) continue;
      if (S.sansRupture && enRupture(c)) continue;
      if (q &&
          o.d.toLowerCase().indexOf(q) < 0 &&
          c.indexOf(q) < 0 &&
          o.mol.toLowerCase().indexOf(q) < 0 &&
          o.labo.toLowerCase().indexOf(q) < 0) continue;
      out.push(o);
    }
    // Ce que le réseau achète déjà remonte en tête : c'est ce dont on sait
    // parler. Le reste suit, du plus disponible au moins disponible.
    out.sort(function (a, b) {
      return (b.n - a.n) || (b.stock - a.stock) ||
        String(a.d).localeCompare(String(b.d), 'fr');
    });
    return out;
  }

  function catalogueLabos() {
    var C = V2.produits.catalogueIndex(), n = {}, c;
    if (!C) return [];
    for (c in C) {
      if (!Object.prototype.hasOwnProperty.call(C, c)) continue;
      if (C[c].labo) n[C[c].labo] = (n[C[c].labo] || 0) + 1;
    }
    return Object.keys(n).sort(function (a, b) { return n[b] - n[a]; })
      .map(function (l) { return { nom: l, n: n[l] }; });
  }

  function ligneCatalogue(oc) {
    // fiche() d'abord : c'est elle qui sert au document, au PDF et à la fiche
    // marketing. Lire le prix ailleurs, c'est risquer deux chiffres différents
    // pour le même produit sur le même écran.
    var o = fiche(oc.cip) || oc;
    o = { cip: oc.cip, d: o.d || oc.d, f: o.f || oc.f,
          ppht: +o.ppht || 0, net: +o.net || 0,
          labo: oc.labo, mol: oc.mol, stock: oc.stock, mitm: oc.mitm, n: oc.n };
    var pris = !!S.sel[String(o.cip)];
    var q = escAttr(o.cip);
    // Règle métier stricte : l'abandon de marge n'existe que sur un princeps
    // remboursable. Sur un générique, un biosimilaire ou un NR, on n'affiche
    // QUE le prix net — l'écart vient du laboratoire, pas d'Intégral.
    var ab = (porteAbandon(o.f) && o.ppht > 0 && o.net > 0 && o.net < o.ppht)
      ? eur(o.ppht - o.net) : '—';
    var fam = FAM[o.f];
    var sous = [o.labo, o.mol].filter(Boolean).join(' · ');
    return '<tr>' +
      '<td class="pr-t-l">' +
        '<div class="pr-t-d">' + esc(o.d) +
          (fam ? '<span class="pr-fam" style="--fc:' + fam.c + '">' +
            esc(FAM_COURT[o.f] || fam.l) + '</span>' : '') +
          (o.mitm ? '<span class="pr-t-mitm" title="Médicament d\'intérêt thérapeutique majeur">MITM</span>' : '') +
          (enRupture(o.cip) ? '<span class="pr-rupt">rupture ANSM</span>' : '') + badgeCont(o.cip) + '</div>' +
        '<div class="pr-t-cip">' + esc(o.cip) + (sous ? ' · ' + esc(sous) : '') + '</div>' +
      '</td>' +
      '<td class="n pr-t-prix">' + (o.net > 0 ? eur(o.net) : '—') + V2.tarifAgeHtml(o.cip) + '</td>' +
      '<td class="n pr-t-ab">' + ab + '</td>' +
      '<td class="n">' + (o.stock > 0
        ? '<b class="pr-t-stk">' + num(o.stock) + '</b>'
        : '<span class="pr-t-nostk">0</span>') + '</td>' +
      '<td class="n">' + (o.n > 0
        ? '<b>' + num(o.n) + '</b>'
        : '<span class="pr-t-nostk">—</span>') + '</td>' +
      '<td class="n pr-t-act">' +
        '<button class="pr-t-add' + (pris ? ' on' : '') +
          '" title="' + (pris ? 'Retirer du document' : 'Ajouter au document') +
          '" onclick="V2.produits.selBascule(\'' + q + '\')">' + (pris ? '✓' : '+') + '</button>' +
        '<button class="pr-t-fiche" title="Fiche marketing de ce produit"' +
          ' onclick="V2.produits.ficheMarketing(\'' + q + '\')">Fiche</button>' +
      '</td></tr>';
  }

  function rendreCatalogue() {
    var C = V2.produits.catalogueIndex();
    if (!C) {
      // Le fichier arrive à la demande : on le dit, et on rerend dès qu'il est là.
      if (V2.protegeEchec && V2.protegeEchec.catcomplet) {
        return vide('Le catalogue n\'a pas pu être chargé',
          'Vérifiez la connexion, puis revenez sur cet onglet.');
      }
      if (!V2.produits._catEnCours && V2.loadFiles) {
        V2.produits._catEnCours = true;
        V2.loadFiles(['catcomplet']).then(function () {
          V2.produits._catEnCours = false;
          if (V2.route && V2.route.name === 'produits') V2.render();
        });
      }
      return vide('Chargement du catalogue…',
        'Les ' + (window.CATALOGUE_COMPLET && window.CATALOGUE_COMPLET.meta && window.CATALOGUE_COMPLET.meta.n
          ? V2.fmtNum(window.CATALOGUE_COMPLET.meta.n) + ' ' : '') +
        'références d\'Intégral Pharma arrivent (1,3 Mo, une seule fois).');
    }
    var meta = (window.CATALOGUE_COMPLET && window.CATALOGUE_COMPLET.meta) || {};
    var lignes = catalogueLignes();
    var visibles = lignes.slice(0, (S.page + 1) * CAT_PAR_PAGE);
    V2.produits._affichees = lignes;
    var corps = '', i;
    for (i = 0; i < visibles.length; i++) corps += ligneCatalogue(visibles[i]);

    var labos = catalogueLabos(), opts = '<option value="">Tous les laboratoires</option>', j;
    for (j = 0; j < labos.length; j++) {
      opts += '<option value="' + escAttr(labos[j].nom) + '"' +
        (S.catLabo === labos[j].nom ? ' selected' : '') + '>' +
        esc(labos[j].nom) + ' (' + labos[j].n + ')</option>';
    }
    var enStock = 0;
    for (i = 0; i < lignes.length; i++) if (lignes[i].stock > 0) enStock++;

    var tableau = lignes.length
      ? '<div class="pr-t-wrap"><table class="pr-t pr-tc">' +
          '<thead><tr><th>Produit</th><th class="n">Prix net</th>' +
          '<th class="n" title="Abandon de marge — princeps remboursables uniquement">Abandon</th>' +
          '<th class="n">Stock</th><th class="n" title="Pharmacies du réseau qui le commandent">Réseau</th>' +
          '<th class="n"></th></tr></thead><tbody>' + corps + '</tbody></table></div>' +
        (visibles.length < lignes.length
          ? '<button class="v2-btn pr-plus" onclick="V2.produits.plus()">Voir ' +
            CAT_PAR_PAGE + ' produits de plus</button>' : '')
      : vide('Aucune référence avec ces filtres', 'Élargissez la recherche ou changez de famille.');

    return '<div class="pr-bandeau">' +
      '<div class="pr-cible">Tout le catalogue Intégral Pharma</div>' +
      '<div class="pr-ctx">' +
        '<span class="pr-ctx-n">' + num(lignes.length) + ' référence' +
          (lignes.length > 1 ? 's' : '') + ' sur ' + num(meta.n || 0) + '</span>' +
        '<span class="pr-ctx-pot">' + num(enStock) + ' en stock</span>' +
      '</div>' +
      '<select class="pr-select pr-catlabo" aria-label="Laboratoire"' +
        ' onchange="V2.produits.setCatLabo(this.value)">' + opts + '</select>' +
      actionsHtml('tarifs au ' + esc(dateFr(meta.arrete)) +
        (meta.stockArrete ? ' · stock des établissements au ' + esc(dateFr(meta.stockArrete)) : '') +
        ' · prix nets réseau, sinon barème') +
      '</div>' +
      filtresHtml() +
      '<div class="pr-chips"><span class="pr-chip' + (S.catStock ? ' on' : '') +
        '" onclick="V2.produits.setCatStock()">Seulement ce qu\'on a en stock</span></div>' +
      tableau + panierHtml();
  }

  function dateFr(iso) {
    var p = String(iso || '').split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(iso || '—');
  }

  // ── Mémoire des propositions et suivi d'effet ──────────────────
  // On n'enregistre PAS une date mais le dernier mois présent dans les
  // données au moment de la proposition : le fichier mensuel arrive avec du
  // retard, c'est son avancement qui dit si un produit est entré depuis.
  function propsCharger() {
    try {
      var b = JSON.parse(localStorage.getItem('produits.propositions'));
      return Array.isArray(b) ? b : [];
    } catch (e) { return []; }
  }
  function propsEnregistrer(cips) {
    if (S.mode !== 'client' || !S.ph || !cips.length) return;   // prospect : rien à suivre
    var idx = V2.produits.index();
    if (!idx) return;
    var liste = propsCharger();
    liste.unshift({
      ph: String(S.ph), nom: nomCible(), cips: cips.slice(),
      moisBase: idx.moisMax || 0, date: new Date().toISOString().slice(0, 10)
    });
    try { localStorage.setItem('produits.propositions', JSON.stringify(liste.slice(0, 50))); } catch (e) {}
  }
  function jourCourt(iso) {
    var p = String(iso || '').split('-');
    return p.length === 3 ? p[2] + '/' + p[1] : String(iso || '');
  }
  function suiviHtml() {
    if (S.mode !== 'client' || !S.ph) return '';
    var M = window.V2PRODUITS, idx = V2.produits.index();
    if (!M || !idx || !M.suiviProposition) return '';
    var liste = propsCharger(), i, out = '';
    for (i = 0; i < liste.length && out.length < 3000; i++) {
      var p = liste[i];
      if (String(p.ph) !== String(S.ph)) continue;
      var r = M.suiviProposition(idx, S.ph, p.cips, p.moisBase);
      var phrase = r.moisRecus <= 0
        ? 'en attente du prochain fichier de ventes'
        : '<strong>' + num(r.entres.length) + ' produit' + (r.entres.length > 1 ? 's' : '') +
          '</strong> sur ' + num(r.total) + ' sont entrés en commande depuis';
      out += '<div class="pr-suivi"><b>Proposition du ' + esc(jourCourt(p.date)) + '</b> · ' + phrase +
        (r.dejaPris.length ? ' <em>(' + num(r.dejaPris.length) + ' déjà pris avant)</em>' : '') + '</div>';
    }
    return out;
  }

  // ── Le document laissé au pharmacien ───────────────────────────
  function nomCible() {
    if (S.mode === 'catalogue') return '';   // le catalogue n'est adressé à personne
    if (S.mode === 'prospect') return (S.sm && S.sm.nom) || '';
    if (S.mode === 'groupement') return S.grp || '';
    var phs = V2.pharmacies || [], i;
    for (i = 0; i < phs.length; i++) if (String(phs[i].id) === String(S.ph)) return phs[i].name || '';
    return '';
  }
  // Les CIP du document : la sélection si elle existe, sinon toute la liste
  // affichée. Aucune quantité — ce qui se règle, c'est le nombre de meilleurs
  // produits par catégorie.
  function documentBase() {
    var n = selNb(), out = [], c, i;
    if (n) {
      for (c in S.sel) if (Object.prototype.hasOwnProperty.call(S.sel, c)) out.push(String(c));
      return out;
    }
    var l = V2.produits._affichees || [];
    for (i = 0; i < l.length; i++) out.push(String(l[i].cip));
    return out;
  }

  // ── Retouches du document ──────────────────────────────────────
  // Le commercial peut réécrire un libellé, corriger un prix, retirer ou
  // déplacer une ligne, changer le titre. Ces retouches vivent à part de la
  // liste calculée : on peut toujours « repartir de la liste » sans rien perdre.
  function docDefaut() { return { titre: null, ordre: null, retires: {}, champs: {} }; }
  function docCharger() {
    try {
      var b = JSON.parse(localStorage.getItem('produits.document'));
      if (!b || typeof b !== 'object') return docDefaut();
      return {
        titre: typeof b.titre === 'string' ? b.titre : null,
        ordre: Array.isArray(b.ordre) ? b.ordre.map(String) : null,
        retires: (b.retires && typeof b.retires === 'object') ? b.retires : {},
        champs: (b.champs && typeof b.champs === 'object') ? b.champs : {}
      };
    } catch (e) { return docDefaut(); }
  }
  function docSauver() {
    try { localStorage.setItem('produits.document', JSON.stringify(S.doc)); } catch (e) {}
  }

  // Les CIP du document : la sélection si elle existe, sinon toute la liste
  // affichée — puis les retouches (lignes retirées, ordre imposé).
  function documentCips() {
    var base = documentBase(), vus = {}, out = [], i, c;
    for (i = 0; i < base.length; i++) vus[base[i]] = 1;
    if (S.doc.ordre) {
      // On garde l'ordre choisi pour ce qui est encore dans la liste, puis on
      // ajoute à la fin ce qui est apparu depuis.
      for (i = 0; i < S.doc.ordre.length; i++) {
        c = S.doc.ordre[i];
        if (vus[c] && !S.doc.retires[c] && out.indexOf(c) < 0) out.push(c);
      }
      for (i = 0; i < base.length; i++) {
        if (!S.doc.retires[base[i]] && out.indexOf(base[i]) < 0) out.push(base[i]);
      }
      return out;
    }
    for (i = 0; i < base.length; i++) if (!S.doc.retires[base[i]]) out.push(base[i]);
    return out;
  }
  function docLibelle(cip) {
    var r = S.doc.champs[cip];
    if (r && typeof r.d === 'string' && r.d.trim()) return r.d;
    var f = fiche(cip);
    return f && f.d ? f.d : ('CIP ' + cip);
  }
  function docNet(cip) {
    var r = S.doc.champs[cip];
    if (r && typeof r.net === 'number' && isFinite(r.net) && r.net >= 0) return r.net;
    var M = window.V2PRODUITS, f = fiche(cip), ppht = f ? +f.ppht || 0 : 0;
    // Prospect : le net vient du BARÈME, ce à quoi il a droit. Client et
    // groupement : le net réel du réseau, déjà négocié.
    if (S.mode === 'prospect') {
      return (M && M.porteAbandon(f && f.f) && ppht > 0)
        ? Math.round((ppht - M.bareme(ppht)) * 100) / 100 : ppht;
    }
    return (f && f.net > 0) ? f.net : null;
  }
  function docTitre() {
    if (typeof S.doc.titre === 'string' && S.doc.titre.trim()) return S.doc.titre;
    return nomCible() || 'Sélection Intégral Pharma';
  }

  V2.produits.docTitreSet = function (v) {
    S.doc.titre = String(v || '').trim() || null; docSauver(); V2.render();
  };
  V2.produits.docChamp = function (cip, champ, valeur) {
    cip = String(cip);
    var r = S.doc.champs[cip] || (S.doc.champs[cip] = {});
    if (champ === 'net') {
      // « 1,25 € » → 1.25 ; vide ou illisible → on reprend la valeur calculée.
      var n = parseFloat(String(valeur).replace(/[^0-9,.-]/g, '').replace(',', '.'));
      if (isFinite(n) && n >= 0) r.net = Math.round(n * 100) / 100; else delete r.net;
    } else {
      var t = String(valeur || '').trim();
      if (t) r.d = t.slice(0, 90); else delete r.d;
    }
    if (!r.d && r.net === undefined) delete S.doc.champs[cip];
    docSauver(); V2.render();
  };
  V2.produits.docRetirer = function (cip) {
    S.doc.retires[String(cip)] = 1; docSauver(); V2.render();
  };
  V2.produits.docDeplacer = function (cip, sens) {
    var l = documentCips(), i = l.indexOf(String(cip)), j = i + sens;
    if (i < 0 || j < 0 || j >= l.length) return;
    var t = l[i]; l[i] = l[j]; l[j] = t;
    S.doc.ordre = l; docSauver(); V2.render();
  };
  V2.produits.docReset = function () {
    S.doc = docDefaut(); docSauver(); V2.render();
  };
  V2.produits.docRetouche = function () {
    var d = S.doc, n = 0, c;
    for (c in d.retires) if (Object.prototype.hasOwnProperty.call(d.retires, c)) n++;
    for (c in d.champs) if (Object.prototype.hasOwnProperty.call(d.champs, c)) n++;
    if (d.titre) n++;
    if (d.ordre) n++;
    return n;
  };
  // Saisie directe dans l'aperçu : on lit l'élément au moment où il perd le
  // focus. Pas de double-clic — il n'existe pas au doigt.
  V2.produits.docSaisie = function (el) {
    if (!el) return;
    var cip = el.getAttribute('data-cip'), champ = el.getAttribute('data-champ');
    var v = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (champ === 'titre') V2.produits.docTitreSet(v);
    else if (cip) V2.produits.docChamp(cip, champ, v);
  };
  V2.produits.apercu = function (on) { S.apercu = !!on; V2.render(); };
  // Le corps du document : les mêmes lignes à l'écran et au PDF. `edit` ajoute
  // la saisie directe et les boutons de retouche — le PDF n'en porte jamais.
  function docLignes(edit) {
    var cips = documentCips();
    if (!cips.length) return null;
    // Regroupé dans le vocabulaire du PHARMACIEN : nos trois tranches de
    // princeps n'ont de sens que pour nous.
    var BLOCS = [
      { t: 'Médicaments remboursables', f: ['pr_low', 'pr_mid', 'pr_high'] },
      { t: 'Non remboursables', f: ['nr'] },
      { t: 'Génériques', f: ['gen'] },
      { t: 'Biosimilaires', f: ['biosim'] }
    ];
    var rows = '', b, i, n = 0, cols = edit ? 4 : 3;
    for (b = 0; b < BLOCS.length; b++) {
      var dedans = [];
      for (i = 0; i < cips.length; i++) if (BLOCS[b].f.indexOf(famDe(cips[i])) >= 0) dedans.push(cips[i]);
      if (!dedans.length) continue;
      rows += '<tr class="bloc"><td colspan="' + cols + '">' + esc(BLOCS[b].t) +
        ' <span>' + dedans.length + '</span></td></tr>';
      for (i = 0; i < dedans.length; i++) {
        var c = dedans[i], net = docNet(c), q = escAttr(c);
        var lib = edit
          ? '<span class="ed" contenteditable="true" data-cip="' + q + '" data-champ="d"' +
            ' onblur="V2.produits.docSaisie(this)">' + esc(docLibelle(c)) + '</span>'
          : esc(docLibelle(c));
        var prix = edit
          ? '<span class="ed" contenteditable="true" data-cip="' + q + '" data-champ="net"' +
            ' onblur="V2.produits.docSaisie(this)">' + (net > 0 ? eur(net) : '—') + '</span>'
          : (net > 0 ? eur(net) : '—');
        rows += '<tr><td>' + lib + '</td>' +
          '<td class="n">' + esc(c) + '</td>' +
          '<td class="n">' + prix + '</td>' +
          (edit ? '<td class="act">' +
            '<button title="Monter" onclick="V2.produits.docDeplacer(\'' + q + '\',-1)">↑</button>' +
            '<button title="Descendre" onclick="V2.produits.docDeplacer(\'' + q + '\',1)">↓</button>' +
            '<button title="Retirer" onclick="V2.produits.docRetirer(\'' + q + '\')">✕</button>' +
            '</td>' : '') +
          '</tr>';
        n++;
      }
    }
    return { rows: rows, n: n, cips: cips };
  }

  function docStyle() {
    return '@page{size:A4;margin:14mm}' +
      'body{font:12px/1.45 Inter,system-ui,sans-serif;color:#10131C;margin:0}' +
      'h1{font-size:19px;margin:0 0 2px;color:#0050E6}' +
      '.sub{color:#5A6478;font-size:12px;margin-bottom:14px}' +
      'table{width:100%;border-collapse:collapse}' +
      'th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#5A6478;' +
      'border-bottom:1.5px solid #0050E6;padding:6px 4px}' +
      'td{padding:6px 4px;border-bottom:1px solid #E6E9F0}' +
      'td.n,th.n{text-align:right;font-variant-numeric:tabular-nums}' +
      'tr.bloc td{padding:14px 4px 5px;font-size:11px;font-weight:700;text-transform:uppercase;' +
      'letter-spacing:.05em;color:#0050E6;border-bottom:1px solid #0050E6}' +
      'tr.bloc span{color:#8A93A6;font-weight:500}' +
      '.pied{margin-top:16px;font-size:10px;color:#8A93A6}';
  }
  function docPied() {
    return 'Prix nets hors taxes. Tous les produits de cette sélection sont ' +
      'disponibles au jour de l\'édition, sous réserve des stocks.';
  }

  V2.produits.documentHtml = function () {
    var d = docLignes(false);
    if (!d) return { erreur: 'Aucun produit à mettre dans le document' };
    var titre = docTitre();
    var jour = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var html = '<!doctype html><html lang="fr"><head><meta charset="utf-8">' +
      '<title>Sélection produits — ' + esc(titre) + '</title><style>' + docStyle() +
      '</style></head><body>' +
      '<h1>Sélection produits — ' + esc(titre) + '</h1>' +
      '<div class="sub">Établie le ' + esc(jour) + ' · Intégral Pharma</div>' +
      '<table><thead><tr><th>Produit</th><th class="n">CIP</th><th class="n">Prix net</th></tr></thead>' +
      '<tbody>' + d.rows + '</tbody></table>' +
      '<div class="pied">' + docPied() + '</div>' +
      '</body></html>';
    return { html: html, titre: titre, lignes: d.n, cips: d.cips };
  };

  function ouvrirImpression(html) {
    var url = URL.createObjectURL(new Blob([html], { type: 'text/html' }));
    var w = window.open(url, '_blank');
    if (!w) { URL.revokeObjectURL(url); if (V2.toast) V2.toast('Autorise les fenêtres pour sortir le document'); return; }
    w.focus();
    setTimeout(function () {
      try { w.print(); } catch (e) {}
      setTimeout(function () { URL.revokeObjectURL(url); }, 60000);
    }, 400);
  }
  V2.produits.documentPdf = function () {
    var r = V2.produits.documentHtml();
    if (r.erreur) { if (V2.toast) V2.toast(r.erreur); return; }
    propsEnregistrer(r.cips);
    ouvrirImpression(r.html);
  };
  // Le mail part de la boîte du commercial (mailto:), jamais d'un service
  // d'envoi : zéro clé, zéro coût, et un expéditeur que le pharmacien connaît.
  V2.produits.documentMail = function () {
    var cips = documentCips();
    if (!cips.length) { if (V2.toast) V2.toast('Aucun produit à envoyer'); return; }
    var corps = 'Bonjour,\n\nComme convenu, voici la sélection dont nous avons parlé :\n\n', i;
    for (i = 0; i < cips.length && i < 60; i++) {
      var f = fiche(cips[i]);
      corps += '- ' + (f && f.d ? f.d : ('CIP ' + cips[i])) + ' (CIP ' + cips[i] + ')\n';
    }
    corps += '\nProduits disponibles ce jour, sous réserve des stocks.\n\nBien à vous,\n';
    var nom = nomCible();
    propsEnregistrer(cips);
    window.location.href = 'mailto:?subject=' +
      encodeURIComponent('Sélection Intégral Pharma' + (nom ? ' — ' + nom : '')) +
      '&body=' + encodeURIComponent(corps);
  };

  // ── La fiche marketing ─────────────────────────────────────────
  // Le document ci-dessus est une LISTE : du texte, un prix, un CIP. La fiche
  // marketing est l'autre besoin — un support avec photo, couleur et accroche,
  // celui que fabrique déjà l'écran Marketing. Elle marche pour UN produit
  // comme pour toute une sélection : c'est le même bouton.
  // `repli` : la ligne du catalogue du groupe ({d, f, ppht, net, labo}). Elle PRIME : son tarif est le PPHT de l'export POS
  // (décision de Will), alors que fiche() lit ppht-data.js. Mêmes règles d'affichage, même forme d'objet.
  function produitMkt(cip, repli) {
    var f = repli || fiche(cip);
    if (!f) return null;
    // PROD_STATS ne porte pas le laboratoire : il vient du catalogue quand
    // celui-ci est chargé. Sans lui la fiche sort avec un produit anonyme.
    var C = V2.produits.catalogueIndex();
    var ext = (C && C[String(cip)]) || null;
    var fam = FAM[f.f];
    var net = +f.net || 0, ppht = +f.ppht || 0;
    // Le PPHT barré et le pourcentage ne sortent que sur un princeps
    // remboursable. Sur un générique, un biosimilaire ou un NR, l'écart de prix
    // vient du laboratoire : l'afficher comme un abandon de marge Intégral
    // serait faux, et c'est écrit noir sur blanc dans les règles métier.
    var porte = porteAbandon(f.f) && ppht > 0 && net > 0 && net < ppht;
    return {
      src: 'produits', key: 'p' + cip, id: '',
      name: f.d || ('CIP ' + cip),
      brand: f.labo || (ext && ext.labo) || '',
      ean: '', cip: String(cip),
      price: net || ppht,
      remise: 0,
      ppht: porte ? ppht : 0,
      img: (window.MKT_IMG && window.MKT_IMG[String(cip)]) || '',
      froid: false,
      // C'est `cat` qui groupe les produits sur la fiche : le rayon lisible
      // (Douleur & fièvre, Peau & dermatologie…) quand il est connu, la
      // famille tarifaire sinon.
      cat: rayonMkt(cip) || (fam ? fam.l : '')
    };
  }
  function rayonMkt(cip) {
    var R = window.MKT_RAYONS;
    if (!R || !R.cip || !R.rayons) return '';
    var i = R.cip[String(cip)];
    return (typeof i === 'number' && R.rayons[i]) ? R.rayons[i] : '';
  }
  // Exposés pour le sélecteur de produits de l'éditeur marketing (v2-mkt.js) :
  // même objet fiche, mêmes règles de prix, mêmes libellés de famille.
  V2.produits.produitMkt = produitMkt;
  V2.produits.rayonMkt = rayonMkt;
  V2.produits.FAM = FAM;
  function ouvrirFiche(cips, titre, accroche) {
    if (!S.sel) S.sel = selCharger();
    if (!S.doc) S.doc = docCharger();
    if (!V2.mkt || !V2.mkt.newSelection) {
      if (V2.toast) V2.toast('L\'écran Marketing n\'est pas chargé');
      return;
    }
    var produits = [], i, p;
    for (i = 0; i < cips.length; i++) {
      p = produitMkt(cips[i]);
      if (p) produits.push(p);
    }
    if (!produits.length) { if (V2.toast) V2.toast('Aucun produit connu dans cette sélection'); return; }
    V2.mkt.newSelection(titre, accroche, produits);
  }
  // Un seul produit : sa fiche, tout de suite.
  V2.produits.ficheMarketing = function (cip) {
    var f = fiche(cip);
    ouvrirFiche([String(cip)], (f && f.d) ? f.d : ('CIP ' + cip),
      'Disponible chez Intégral Pharma.');
  };
  // Toute la sélection (ou, à défaut, la liste affichée) : une fiche à N produits.
  V2.produits.selFicheMarketing = function () {
    if (!S.sel) S.sel = selCharger();
    if (!S.doc) S.doc = docCharger();
    var cips = documentCips();
    if (!cips.length) { if (V2.toast) V2.toast('Aucun produit à mettre sur la fiche'); return; }
    var nom = nomCible();
    ouvrirFiche(cips, nom ? ('Sélection — ' + nom) : 'Sélection Intégral Pharma',
      cips.length + ' produits sélectionnés par Intégral Pharma.');
  };

  // Le panier du comptoir : tous les produits retenus, dans l'ordre où ils ont été ajoutés.
  V2.produits.ficheDuPanier = function () {
    if (!S.sel) S.sel = selCharger();
    var cips = Object.keys(S.sel);
    if (!cips.length) { if (V2.toast) V2.toast('Le panier est vide'); return; }
    ouvrirFiche(cips, 'Sélection Intégral Pharma',
      cips.length + ' produit' + (cips.length > 1 ? 's' : '') + ' sélectionné' + (cips.length > 1 ? 's' : '') + ' par Intégral Pharma.');
  };

  // ── L'aperçu : le document tel qu'il sortira, modifiable ───────
  function rendreApercu() {
    // L'aperçu se sert de la liste affichée. Si on arrive ici sans que la liste
    // ait été rendue (rechargement, lien direct), on la calcule d'abord —
    // sinon le document paraît vide alors qu'il ne l'est pas.
    if (!V2.produits._affichees || !V2.produits._affichees.length) {
      try {
        if (S.mode === 'groupement') rendreGroupement();
        else if (S.mode === 'prospect') rendreProspect();
        else if (S.mode === 'catalogue') rendreCatalogue();
        else if (S.mode === 'achats') rendreAchats();
        else rendreClient();
      } catch (e) {}
    }
    var d = docLignes(true);
    var titre = docTitre();
    var jour = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    var nRet = V2.produits.docRetouche();
    if (!d) {
      return '<div class="pr-apx-bar">' +
        '<button class="v2-btn" onclick="V2.produits.apercu(false)">← Revenir à la liste</button></div>' +
        vide('Le document est vide', 'Vous avez retiré toutes les lignes. Reprenez la liste pour repartir.') +
        (nRet ? '<button class="v2-btn pr-plus" onclick="V2.produits.docReset()">Repartir de la liste</button>' : '');
    }
    return '' +
      '<div class="pr-apx-bar">' +
        '<button class="v2-btn" onclick="V2.produits.apercu(false)">← Liste</button>' +
        '<span class="pr-apx-n">' + num(d.n) + ' produits</span>' +
        (nRet ? '<button class="v2-btn pr-apx-raz" onclick="V2.produits.docReset()">Repartir de la liste</button>' : '') +
        '<button class="v2-btn v2-btn-primary" onclick="V2.produits.documentPdf()">PDF</button>' +
        '<button class="v2-btn" onclick="V2.produits.documentMail()">Mail</button>' +
      '</div>' +
      '<div class="pr-apx-aide">Touche un libellé ou un prix pour le corriger. ↑ ↓ pour déplacer, ✕ pour retirer.</div>' +
      '<div class="pr-apx-feuille"><div class="pr-apx-a4">' +
        '<h1>Sélection produits — <span class="ed" contenteditable="true" data-champ="titre"' +
          ' onblur="V2.produits.docSaisie(this)">' + esc(titre) + '</span></h1>' +
        '<div class="sub">Établie le ' + esc(jour) + ' · Intégral Pharma</div>' +
        '<table><thead><tr><th>Produit</th><th class="n">CIP</th><th class="n">Prix net</th>' +
        '<th class="n"></th></tr></thead><tbody>' + d.rows + '</tbody></table>' +
        '<div class="pied">' + docPied() + '</div>' +
      '</div></div>';
  }

  function panierHtml() {
    var n = selNb();
    if (!n) return '';
    return '<div class="pr-panier">' +
      '<b>' + num(n) + ' produit' + (n > 1 ? 's' : '') + ' retenu' + (n > 1 ? 's' : '') + '</b>' +
      '<em>le document ne contiendra que ceux-là</em>' +
      '<button class="vider" onclick="V2.produits.selVider()">Tout reprendre</button>' +
      '</div>';
  }

  // ── Page ───────────────────────────────────────────────────────
  V2.pages.produits = {
    render: function (root, param) {
      if (param) { S.ph = String(param); S.mode = 'client'; }
      injectStyles();
      // Le contingentement vient d'appro-source.json, chargé à la demande : sans
      // ce réveil l'écran resterait figé sans badge jusqu'au prochain rendu.
      // UNE seule inscription : quotaPret rappelle tout de suite quand le flux est
      // déjà là, et ce rappel relance le rendu — sans drapeau, boucle sans fin.
      if (V2.approCtx && V2.approCtx.quotaPret && !V2.produits._quotaDemande) {
        V2.produits._quotaDemande = true;
        V2.approCtx.quotaPret(function () {
          if (V2.route && V2.route.name === 'produits' && V2.render) V2.render();
        });
      }
      // Anciens noms de mode encore en mémoire d'une version précédente.
      if (S.mode === 'vendeur') S.mode = 'client';
      if (S.mode === 'surmesure') S.mode = 'prospect';
      S.sm = S.sm ? smNormaliser(S.sm) : smCharger();
      if (!S.sel) S.sel = selCharger();
      if (!S.doc) S.doc = docCharger();

      // « Le comptoir » (v2-comptoir.js, choix de Will du 15/09/2026) est la
      // vue d'entrée. Les vues par public restent, avec un retour vers lui.
      if (S.mode === 'comptoir' && !S.apercu && V2.comptoir) {
        root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
          '<div class="v2-wrap pr-wrap"><div class="v2-page-title">Produits</div>' +
          V2.comptoir.rendre() + liensBas() + '</div>';
        return;
      }
      if (V2.comptoir && V2.comptoir.fermerPanneau) V2.comptoir.fermerPanneau();
      if (S.mode === 'comptoir') S.mode = 'client';
      var onglets = '<div class="pr-modes pr-defile">', i;
      if (V2.comptoir) {
        onglets += '<button class="pr-mode" onclick="V2.produits.setMode(\'comptoir\')">← Le comptoir</button>';
      }
      for (i = 0; i < PUBLICS.length; i++) {
        onglets += '<button class="pr-mode' + (S.mode === PUBLICS[i][0] ? ' on' : '') +
          '" onclick="V2.produits.setMode(\'' + PUBLICS[i][0] + '\')">' + PUBLICS[i][1] + '</button>';
      }
      onglets += '</div>';

      if (S.apercu) {
        root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
          '<div class="v2-wrap pr-wrap">' + rendreApercu() + '</div>';
        return;
      }
      var corps = S.mode === 'groupement' ? rendreGroupement()
        : S.mode === 'prospect' ? rendreProspect()
        : S.mode === 'catalogue' ? rendreCatalogue()
        : S.mode === 'achats' ? rendreAchats()
        : rendreClient();

      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-wrap pr-wrap"><div class="v2-page-title">Produits</div>' +
        onglets + corps + liensBas() + '</div>';
    }
  };

  function liensBas() {
    var l = [];
    if (S.mode === 'comptoir') return '';   // v1 : les entrées vivent dans l'écran Catalogue (bloc des autres vues)
    if (V2.pages.catalogue) l.push('<a onclick="V2.go(\'catalogue\')">Catalogue complet</a>');
    if (V2.pages.molecules) l.push('<a onclick="V2.go(\'molecules\')">Prix par produit</a>');
    if (V2.pages.appro) l.push('<a onclick="V2.go(\'appro\')">Appro Intégral</a>');
    return l.length ? '<div class="pr-liens">' + l.join('') + '</div>' : '';
  }

  function injectStyles() {
    if (document.getElementById('pr-styles')) return;
    var s = document.createElement('style');
    s.id = 'pr-styles';
    s.textContent = [
      '.pr-wrap{padding-bottom:64px}',
      '.pr-modes{display:flex;gap:8px;margin:12px 0}',
      '.pr-mode{flex:none;min-height:44px;padding:0 18px;border-radius:10px;border:1px solid var(--line);background:var(--card);font:600 15px/1 var(--font);color:var(--ip-ink);cursor:pointer}',
      '.pr-mode.on{background:var(--ip-blue);color:#fff;border-color:var(--ip-blue)}',
      '.pr-bandeau{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}',
      '.pr-select{width:100%;min-height:44px;font-size:16px;border-radius:10px;border:1px solid var(--line);padding:0 10px;background:var(--paper);color:var(--ip-ink)}',
      '.pr-ctx{display:flex;flex-wrap:wrap;gap:10px;margin-top:10px;font:600 14px/1.3 var(--font)}',
      '.pr-ctx-pot{color:var(--ip-blue)}',
      '.pr-ctx-n,.pr-ctx-grp{color:var(--muted)}',
      '.pr-note{margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(199,121,26,.10);border:1px solid rgba(199,121,26,.30);font:500 13px/1.4 var(--font);color:var(--ip-ink)}',
      '.pr-suivi{margin-top:8px;padding:8px 10px;border-radius:8px;background:rgba(30,158,106,.10);border:1px solid rgba(30,158,106,.30);font:400 13px/1.4 var(--font);color:var(--ip-ink)}',
      '.pr-suivi b{font-weight:700}',
      '.pr-suivi em{font-style:normal;color:var(--muted)}',
      '.pr-pdf{margin-top:12px;width:100%;min-height:44px}',
      '.pr-mail{margin-top:8px;width:100%;min-height:44px}',
      '@media (min-width:760px){.pr-pdf,.pr-mail{width:auto;padding:0 28px}.pr-mail{margin-left:8px}}',
      '.pr-source{margin-top:10px;font:400 12px/1 var(--font);color:var(--muted)}',
      '.pr-filtres{margin-bottom:12px}',
      '.pr-search{display:flex;align-items:center;gap:8px;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:0 12px;min-height:44px}',
      '.pr-search input{flex:1;border:0;background:transparent;font-size:16px;color:var(--ip-ink);outline:none}',
      '.pr-chips{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px}',
      '.pr-defile{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch}',
      '.pr-defile::-webkit-scrollbar{display:none}',
      '.pr-defile .pr-chip{flex:none}',
      '.pr-chip{min-height:36px;display:inline-flex;align-items:center;padding:0 12px;border-radius:999px;border:1px solid var(--line);background:var(--card);font:600 13px/1 var(--font);color:var(--ip-ink);cursor:pointer}',
      '.pr-chip.on{background:var(--ip-blue);color:#fff;border-color:var(--ip-blue)}',
      '.pr-fam{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;font:600 11px/1.6 var(--font);color:var(--fc);border:1px solid var(--fc)}',
      '.pr-rupt{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:var(--c-rose);color:#fff;font:600 11px/1.6 var(--font)}',
      '.pr-cont{display:inline-block;margin-left:8px;padding:2px 8px;border-radius:999px;background:var(--c-amber);color:#1a1205;font:600 11px/1.6 var(--font)}',
      // Largeur libre : la plupart des logos de groupements sont horizontaux et
      // deviennent illisibles dans un carre.
      '.pr-logo{display:inline-flex;align-items:center;justify-content:center;min-width:22px;max-width:52px;height:22px;padding:0 3px;margin-right:6px;border-radius:5px;background:#fff;border:1px solid var(--line);overflow:hidden;vertical-align:-6px;flex:none}',
      '.pr-logo img{max-width:100%;max-height:100%;object-fit:contain;display:block}',
      '.pr-logo-x{font:700 9px/1 var(--font);color:var(--muted);background:var(--paper)}',
      '.pr-logo-g{min-width:34px;max-width:78px;height:34px;border-radius:8px;vertical-align:-11px}',
      '.pr-logo-g.pr-logo-x{font-size:13px}',
      // 05/11/2026 — âge du tarif d'un NR : texte plein (jamais d'opacity), orange foncé au-delà de 30 jours.
      '.pr-t-prix .v2-tarifage{display:block;font:400 11px/1.3 var(--font);color:#5B6472;font-style:normal;white-space:normal;margin-top:2px}',
      '.pr-t-prix .v2-tarifage.vieux{color:#9A5B12;font-weight:600}',
      '.pr-panier{position:sticky;bottom:8px;z-index:40;display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-top:12px;padding:12px;border-radius:14px;background:var(--ip-blue);color:#fff;box-shadow:0 6px 22px rgba(0,80,230,.28)}',
      '.pr-panier b{font:700 15px/1.2 var(--font)}',
      '.pr-panier em{font:400 12px/1.3 var(--font);font-style:normal;opacity:.85;flex:1;min-width:110px}',
      '.pr-panier button{min-height:44px;padding:0 14px;border-radius:10px;border:1px solid rgba(255,255,255,.5);background:transparent;color:#fff;font:600 14px/1 var(--font);cursor:pointer}',
      '.pr-plus{width:100%;min-height:44px;margin-top:8px}',
      '.pr-grp-sel{margin-bottom:10px}',
      '.pr-t-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;background:var(--card);border:1px solid var(--line);border-radius:12px}',
      '.pr-t{width:100%;border-collapse:collapse;font:400 13px/1.35 var(--font)}',
      '.pr-t th{position:sticky;top:0;z-index:2;background:var(--card);text-align:left;font:700 10.5px/1 var(--font);text-transform:uppercase;letter-spacing:.04em;color:var(--muted);padding:10px 8px;border-bottom:1.5px solid var(--ip-blue);white-space:nowrap}',
      '.pr-t td{padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:middle}',
      '.pr-t td.n,.pr-t th.n{text-align:right;font-variant-numeric:tabular-nums}',
      '.pr-t tr:last-child td{border-bottom:0}',
      // Ligne « a pousser » teintee : c est elle qui fait de la liste un
      // outil de rendez-vous et pas un catalogue.
      '.pr-t-gap td{background:rgba(199,121,26,.06)}',
      '.pr-t-gap td.pr-t-l{box-shadow:inset 3px 0 0 var(--c-amber)}',
      '.pr-t-l{min-width:190px}',
      '.pr-t-d{font:600 13px/1.3 var(--font);color:var(--ip-ink)}',
      '.pr-t-cip{font:400 11px/1.3 var(--font);font-variant-numeric:tabular-nums;color:var(--muted)}',
      '.pr-t-prix{font:700 13px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--ip-blue);white-space:nowrap}',
      '.pr-t-ab{font:600 12px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--c-mint);white-space:nowrap}',
      '.pr-mk{display:inline-block;padding:2px 7px;border-radius:999px;font:700 10.5px/1.6 var(--font);white-space:nowrap}',
      '.pr-mk-own{background:rgba(30,158,106,.14);color:#0F7A52}',
      '.pr-mk-gap{background:rgba(199,121,26,.16);color:#8A5310}',
      '.pr-t-diff{font:400 12px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--muted);white-space:nowrap}',
      '.pr-t-diff b{font-weight:700;font-size:13px;color:var(--ip-ink)}',
      '.pr-t-diff i{font-style:normal;opacity:.6}',
      '.pr-t-bar{width:46px;height:6px;margin:4px 0 0 auto;border-radius:3px;background:var(--line);overflow:hidden}',
      '.pr-t-bar span{display:block;height:100%;background:var(--ip-blue)}',
      '.pr-t-ip{font:400 12px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--muted);white-space:nowrap}',
      '.pr-t-ip i{font-style:normal;opacity:.6}',
      '.pr-t-add{width:34px;height:34px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ip-blue);font:700 16px/1 var(--font);cursor:pointer}',
      '.pr-t-add.on{background:var(--c-mint);border-color:var(--c-mint);color:#fff}',
      '.pr-t-mini{display:none;margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(199,121,26,.16);color:#8A5310;font:700 9.5px/1.6 var(--font)}',
      // ── Onglet Catalogue ──
      '.pr-t-mitm{display:inline-block;margin-left:6px;padding:1px 6px;border-radius:999px;background:rgba(0,80,230,.12);color:var(--ip-blue);font:700 9.5px/1.6 var(--font);vertical-align:middle}',
      '.pr-t-stk{font:700 13px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--c-mint)}',
      '.pr-t-nostk{font:400 12px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--muted);opacity:.7}',
      '.pr-t-act{white-space:nowrap}',
      // Client, Prospect, Achats (03/12/2026) : même tableau, la phrase d'argument en 2e ligne.
      '.pr-tl tr.pr-tr td{border-bottom:0;padding-bottom:3px}',
      '.pr-tl tr.pr-tr-arg td{padding-top:0}',
      '.pr-t-arg{font:400 12px/1.4 var(--font);color:var(--muted)}',
      '.pr-t-arg strong{font-weight:700;color:var(--ip-ink)}',
      '.pr-t-pot{font:700 13px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--ip-ink);white-space:nowrap}',
      '.pr-t-tarif{font:400 12px/1 var(--font);font-variant-numeric:tabular-nums;color:var(--muted);white-space:nowrap}',
      '.pr-tl th small{display:block;font:400 10px/1.3 var(--font);text-transform:none;letter-spacing:0;white-space:normal}',
      '.pr-t-fiche{margin-left:6px;height:34px;padding:0 12px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ip-ink);font:600 12.5px/1 var(--font);cursor:pointer}',
      '.pr-t-fiche:hover{border-color:var(--ip-blue);color:var(--ip-blue)}',
      '.pr-catlabo{margin-top:10px}',
      // Le catalogue montre le PRIX avant tout : sur mobile ce sont l'abandon
      // et le compteur réseau qui sortent, jamais le prix ni le stock.
      '@media (max-width:620px){',
      '  .pr-tc th:nth-child(3),.pr-tc td:nth-child(3),',
      '  .pr-tc th:nth-child(5),.pr-tc td:nth-child(5){display:none}',
      // Mesuré sous WebKit à 390 px : la sous-ligne « CIP · labo · molécule »
      // fait 197 px et refusait de se couper, ce qui poussait le bouton Fiche
      // hors de l'écran (381 px de tableau pour 360 disponibles). On la laisse
      // passer à la ligne et on compacte la colonne d'action.
      '  .pr-tc .pr-t-l{max-width:150px}',
      '  .pr-tc .pr-t-cip{white-space:normal;overflow-wrap:anywhere}',
      '  .pr-t-act{white-space:normal;width:52px}',
      '  .pr-t-fiche{margin:6px 0 0;display:block;width:44px;padding:0;height:44px;font-size:12px}',
      '}',
      // Sous 620 px, la colonne Statut et la colonne Abandon sortent — mais
      // JAMAIS les deux compteurs : c est eux qu on montre au pharmacien.
      // Le statut se replie en pastille sous le nom du produit.
      '@media (max-width:620px){',
      '  .pr-t:not(.pr-tc):not(.pr-tl) th:nth-child(2),.pr-t:not(.pr-tc):not(.pr-tl) td:nth-child(2),',
      '  .pr-t:not(.pr-tc):not(.pr-tl) th:nth-child(4),.pr-t:not(.pr-tc):not(.pr-tl) td:nth-child(4){display:none}',
      '  .pr-t-mini{display:inline-block}',
      '  .pr-tl-cli th:nth-child(4),.pr-tl-cli td:nth-child(4),',
      '  .pr-tl-pro th:nth-child(3),.pr-tl-pro td:nth-child(3),.pr-tl-pro th:nth-child(4),.pr-tl-pro td:nth-child(4),',
      '  .pr-tl-ach th:nth-child(5),.pr-tl-ach td:nth-child(5){display:none}',
      '  .pr-tl th{white-space:normal}',
      '  .pr-t-l{min-width:112px}',
      '  .pr-t th,.pr-t td{padding:8px 4px;font-size:12px}',
      '  .pr-t th{font-size:12px;letter-spacing:0}',
      '  .pr-t-d{font-size:12.5px}',
      '  .pr-t-prix{font-size:12px}',
      '  .pr-t-bar{width:38px}',
      '  .pr-t-add{width:40px;height:44px}',
      '}',
      '.pr-rech{position:relative;margin-bottom:10px}',
      '.pr-rech-in{background:var(--paper)}',
      // La liste est ancree SOUS le champ, pas en plein ecran : on garde le
      // contexte de la page derriere, contrairement a la palette Cmd+K.
      '.pr-sugg{position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:60;max-height:56vh;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--card);border:1px solid var(--line);border-radius:12px;box-shadow:0 10px 30px rgba(16,19,28,.14)}',
      '.pr-sug{display:flex;align-items:center;gap:8px;width:100%;min-height:52px;padding:8px 10px;border:0;border-bottom:1px solid var(--line);background:transparent;text-align:left;cursor:pointer}',
      '.pr-sug:last-child{border-bottom:0}',
      '.pr-sug.on{background:rgba(0,80,230,.07)}',
      '.pr-sug-m{flex:1;min-width:0}',
      '.pr-sug-t{display:block;font:600 14px/1.25 var(--font);color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pr-sug-s{display:block;font:400 12px/1.3 var(--font);color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pr-sug-k{font:600 10px/1 var(--font);color:var(--muted);text-transform:uppercase;letter-spacing:.04em;flex:none}',
      '.pr-cible{display:flex;align-items:center;gap:8px;font:700 17px/1.3 var(--font);color:var(--ip-ink);margin-bottom:2px}',
      '.pr-apx-bar{position:sticky;top:0;z-index:30;display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:10px 0;margin-bottom:6px;background:var(--paper)}',
      '.pr-apx-bar .v2-btn{min-height:44px;padding:0 14px}',
      '.pr-apx-n{font:600 14px/1 var(--font);color:var(--muted);flex:1;min-width:70px}',
      '.pr-apx-raz{color:var(--c-rose)}',
      '.pr-apx-aide{font:400 13px/1.4 var(--font);color:var(--muted);margin-bottom:10px}',
      // La feuille garde la largeur A4 (794 px) et se met a l echelle de
      // l ecran : ce qu on voit est exactement ce qui sortira.
      '.pr-apx-feuille{overflow-x:auto;-webkit-overflow-scrolling:touch;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:16px}',
      '.pr-apx-a4{width:794px;max-width:100%;font:12px/1.45 Inter,system-ui,sans-serif;color:#10131C}',
      '.pr-apx-a4 h1{font-size:19px;margin:0 0 2px;color:#0050E6}',
      '.pr-apx-a4 .sub{color:#5A6478;font-size:12px;margin-bottom:14px}',
      '.pr-apx-a4 table{width:100%;border-collapse:collapse}',
      '.pr-apx-a4 th{text-align:left;font-size:11px;text-transform:uppercase;letter-spacing:.04em;color:#5A6478;border-bottom:1.5px solid #0050E6;padding:6px 4px}',
      '.pr-apx-a4 td{padding:6px 4px;border-bottom:1px solid #E6E9F0}',
      '.pr-apx-a4 td.n,.pr-apx-a4 th.n{text-align:right;font-variant-numeric:tabular-nums}',
      '.pr-apx-a4 tr.bloc td{padding:14px 4px 5px;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:#0050E6;border-bottom:1px solid #0050E6}',
      '.pr-apx-a4 tr.bloc span{color:#8A93A6;font-weight:500}',
      '.pr-apx-a4 .pied{margin-top:16px;font-size:10px;color:#8A93A6}',
      // Ce qui se touche se voit : pointille discret, fond au focus.
      '.pr-apx-a4 .ed{border-bottom:1px dashed rgba(0,80,230,.45);outline:none;display:inline-block;min-width:28px;padding:1px 2px;border-radius:3px}',
      '.pr-apx-a4 .ed:focus{background:rgba(0,80,230,.08);border-bottom-style:solid}',
      '.pr-apx-a4 td.act{white-space:nowrap;text-align:right;width:1%}',
      '.pr-apx-a4 td.act button{min-width:34px;min-height:34px;margin-left:2px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ip-ink);font-size:14px;cursor:pointer}',
      // Sous 700 px, on n'essaie plus de reproduire une A4 : elle serait
      // ecrasee et illisible. L'apercu redevient une surface d'EDITION
      // fluide — le PDF, lui, reste en A4. Le CIP sort de l'ecran : il ne
      // sert a rien pour retoucher, et il mange la largeur du libelle.
      '@media (max-width:700px){',
      '  .pr-apx-feuille{padding:12px}',
      '  .pr-apx-a4{width:100%}',
      '  .pr-apx-a4 th:nth-child(2),.pr-apx-a4 td:nth-child(2){display:none}',
      '  .pr-apx-a4 td.act{white-space:normal;width:auto}',
      '  .pr-apx-a4 td.act button{min-width:40px;min-height:44px}',
      '}',
      '.pr-liens{display:flex;flex-wrap:wrap;gap:14px;margin-top:24px;padding-top:16px;border-top:1px solid var(--line)}',
      '.pr-liens a{font:500 13px/1 var(--font);color:var(--muted);cursor:pointer;text-decoration:underline}',
      '.sm-plier{display:flex;flex-direction:column;align-items:flex-start;gap:3px;width:100%;min-height:44px;margin:10px 0;padding:8px 10px;border:1px solid var(--line);border-radius:10px;background:var(--paper);font:600 14px/1.2 var(--font);color:var(--ip-blue);cursor:pointer;text-align:left}',
      '.sm-plier em{font:400 12px/1.3 var(--font);color:var(--muted);font-style:normal}',
      '.sm-labos{margin-top:8px}',
      '.sm-lab{min-height:38px;font-size:12.5px}',
      '.sm-lab em{font-style:normal;opacity:.55;margin-left:3px}',
      '.sm-excl.on{background:var(--c-mint);border-color:var(--c-mint)}',
      '.sm-nom{margin-bottom:10px}',
      '.sm-presets{margin-bottom:12px}',
      '.sm-grille{display:flex;flex-direction:column;gap:8px}',
      '.sm-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:8px 0;border-top:1px solid var(--line)}',
      '.sm-fam{display:flex;align-items:center;gap:7px;font:600 14px/1.3 var(--font);color:var(--ip-ink);flex:1;min-width:150px}',
      '.sm-dot{width:9px;height:9px;border-radius:50%;flex:none}',
      '.sm-fam em{font:400 12px/1 var(--font);color:var(--muted);font-style:normal;white-space:nowrap}',
      '.sm-fam em.sm-manque{color:var(--c-rose);font-weight:600}',
      '.sm-ctl{display:flex;align-items:center;gap:6px}',
      '.sm-b{width:44px;min-height:44px;border-radius:10px;border:1px solid var(--line);background:var(--card);font:600 20px/1 var(--font);color:var(--ip-ink);cursor:pointer}',
      '.sm-n{width:56px;min-height:44px;text-align:center;font:600 16px/1 var(--font);font-variant-numeric:tabular-nums;border:1px solid var(--line);border-radius:10px;background:var(--paper);color:var(--ip-ink)}',
      '.sm-ab{min-height:44px;font-size:16px;border-radius:10px;border:1px solid var(--line);background:var(--paper);color:var(--ip-ink);padding:0 6px}',
      '.sm-ab-non{width:70px;text-align:center;color:var(--muted);font:400 13px/1 var(--font)}',
      '@media (prefers-reduced-motion: reduce){.pr-chip,.pr-mode{transition:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
