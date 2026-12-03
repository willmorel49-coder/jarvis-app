/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Boot — auth Supabase + chargement données (réutilise l'infra
   existante : mêmes tables pharmacies/imports/sales + fichiers data .js)
   État global : window.V2 = { user, pharmacies, sales, imports, ... }
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';

  var V2 = window.V2 = window.V2 || {};

  // ── Garde commune des fichiers .json des robots (audit V3 du 22/11/2026, D10) ──
  // 32 lectures se faisaient par un fetch direct, hors du chargeur : un fichier absent (404), une coupure ou une
  // réponse tronquée donnait « aucune baisse », « aucune actualité »… indiscernable d'un vrai zéro, sans bandeau.
  // Toute lecture GET d'un .json de crm/v2 passe désormais par ici : l'écran garde son comportement d'avant,
  // mais l'échec est NOTÉ (V2.protegeEchec, clé = nom du fichier, ex. « prix.json ») et le bandeau le dit.
  // Une coupure ou une erreur du serveur est réessayée une fois, en silence, avant d'être signalée.
  // La lecture réussie d'un fichier efface son échec. Rien d'autre n'est touché (Supabase, autres sites, .js).
  V2.protegeEchec = V2.protegeEchec || {};
  (function () {
    var natif = window.fetch;
    if (typeof natif !== 'function' || natif.v2Garde) return;
    function cleJson(entree, init) {
      try {
        var m = String((init && init.method) || (entree && entree.method) || 'GET').toUpperCase();
        if (m !== 'GET') return null;
        var u = new URL(typeof entree === 'string' ? entree : (entree && entree.url) || String(entree), location.href);
        var i = u.pathname.indexOf('/crm/v2/');
        if (u.origin !== location.origin || i < 0 || !/\.json$/.test(u.pathname)) return null;
        return u.pathname.slice(i + 8);
      } catch (e) { return null; }
    }
    function dire() { try { if (V2.bandeauDonneesManquantes) V2.bandeauDonneesManquantes(); } catch (e) { /* rien */ } }
    function echec(cle) { V2.protegeEchec[cle] = true; dire(); }
    function reussite(cle) { if (V2.protegeEchec[cle]) { delete V2.protegeEchec[cle]; dire(); } }
    function garder(cle, r) {
      if (!r || !r.ok) { echec(cle); return r; }
      var lire = r.json;
      try {
        r.json = function () {
          return lire.call(r).then(function (j) { reussite(cle); return j; }, function (e) { echec(cle); throw e; });
        };
      } catch (e) { reussite(cle); }
      return r;
    }
    function garde(entree, init) {
      var cle = cleJson(entree, init);
      if (!cle) return natif.apply(window, arguments);
      var args = arguments;
      function essai(n) {
        return natif.apply(window, args).then(function (r) {
          if (n === 0 && r && r.status >= 500) return new Promise(function (ok) { setTimeout(ok, 1000); }).then(function () { return essai(1); });
          return garder(cle, r);
        }, function (err) {
          if (err && err.name === 'AbortError') throw err;
          if (n === 0) return new Promise(function (ok) { setTimeout(ok, 1000); }).then(function () { return essai(1); });
          echec(cle);
          throw err;
        });
      }
      return essai(0);
    }
    garde.v2Garde = true;
    window.fetch = garde;
  })();

  // Officines en « reprise récente » (changement d'entité juridique FINESS+) — robot mensuel.
  // JSON fetché frais (cache-buster + no-store, comme infos-jour) → auto-actualisé sans re-déploiement.
  window.REPRISES = window.REPRISES || {};
  (function () {
    // 24/11/2026 — Phirst ne lit jamais les fichiers de données d'Intégral (phirst/v2/index.html) : sans cette garde, chaque
    // ouverture demandait /phirst/v2/reprises.json, absent partout (404). Ses reprises à lui viennent de sa Veille (BODACC).
    if (window.V2_BRAND && window.V2_BRAND.phirst) return;
    var day = new Date().toISOString().slice(0, 10);
    // Chemin relatif à crm/v2 : depuis un univers séparé (opso/v2, escale/v2), on passe par V2_DATA_BASE.
    fetch((window.V2_DATA_BASE || '../') + 'v2/reprises.json?d=' + day, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      // 29/10/2026 — l'écran Documents ne se redessine plus à l'arrivée de ces données (il ne les affiche pas).
      .then(function (j) { window.REPRISES = j || {}; if (V2.render && V2.route && V2.route.name !== 'documents') V2.render(); })
      .catch(function () {});
  })();

  V2.user = null;
  V2.pharmacies = [];
  V2.imports = [];
  V2.sales = [];
  V2.ready = false;
  V2.commFilter = '';   // '' = tous | 'Will' | 'Pauline'
  // 20/11/2026 — les comptes nommés (commerciaux d'Escale, accès à l'espace OPSO, plan OPSO 2027) sont
  // dans v2-comptes.js, chargé avant ce fichier par JARVIS, Escale et OPSO, jamais par Phirst.
  // Sans lui, listes vides : personne n'entre dans OPSO, aucun commercial Escale reconnu.
  var COMPTES = window.V2_COMPTES || {};
  V2.ESCALE_COMMS = COMPTES.escale || [];
  V2.OPSO_ACCES = COMPTES.opso || [];
  V2.PLAN_OPSO_ACCES = COMPTES.planOpso || [];
  V2.CONTACTS_GROUPEMENT = COMPTES.contactsGroupement || [];
  // 26/11/2026 — couche « groupement » commune (option B, choix de Will) : OPSO et Essentiels Pharma sont
  // deux habillages du même code. Chaque habillage pose window.V2_GROUPEMENT (groupements/config/<id>.js)
  // avant ce fichier. Absent = JARVIS, Escale, Phirst. Filet : l'habillage OPSO sans son réglage reste
  // en mode groupement, conditions cachées et liste d'accès OPSO (son comportement d'avant).
  V2.groupement = window.V2_GROUPEMENT || null;
  V2.enGroupement = function () { return !!(window.V2_GROUPEMENT || (window.V2_BRAND && window.V2_BRAND.opso)); };
  // Conditions commerciales (marges, abandons, clients actifs…) cachées, sauf réglage explicite conditionsVisibles:true.
  V2.conditionsCachees = function () { return V2.enGroupement() && !(window.V2_GROUPEMENT && window.V2_GROUPEMENT.conditionsVisibles === true); };
  // Comptes admis à l'écran dans l'espace du groupement. Liste absente = personne (jamais la liste d'un autre groupement).
  V2.accesGroupement = function () { var g = window.V2_GROUPEMENT; return g ? (COMPTES[g.acces] || []) : V2.OPSO_ACCES; };
  V2.estCommEscale = function (c) { c = String(c || ''); return c === 'Escale' || V2.ESCALE_COMMS.indexOf(c) >= 0; };

  // 30/11/2026 (Will) — dans l'espace Escale, les commerciaux se comparent à la moyenne d'ESCALE, plus à celle du réseau Intégral.
  // moyNom() = le mot à mettre dans tout libellé de ces moyennes ; moyTxt(texte) = ce texte, « Intégral » devenant « Escale » dans
  // l'espace Escale (espace Intégral : le texte, inchangé au caractère près).
  // 30/11/2026 nuit — moyTxt ne sert plus qu'aux moyennes du FICHIER DE MARGE (MARGE_CLIENTS : livraison.moy, pilotageMoy, produitsMoy).
  // Elles sont celles d'Escale dans l'espace Escale, ET dans l'espace Intégral pour un compte qui reçoit un jeu Escale (Guy, Tiffany,
  // Philippe, Germain, qui peuvent basculer) : moyEscale(). Les moyennes tirées des VENTES (part moyenne, molécules par secteur,
  // bloc Produits) restent celles du réseau dans l'espace Intégral (lignes « 0 », bloc T) : elles passent par moyTxtVentes (espace seul).
  // jeuEscale(commercial) = même règle que decouper_par_commercial.py (comms_du_jeu, puis `mes <= ESCALE_COMMS`) : « Escale », ou les
  // prénoms du champ commercial, coupés sur « + », tous dans ESCALE_COMMS. Un compte qui voit tout reçoit le fichier complet (jamais un jeu).
  V2.jeuEscale = function (commercial) {
    var c = String(commercial || '');
    if (c === 'Escale') return true;
    var p = c.split('+').map(function (s) { return s.trim(); }).filter(Boolean);
    return p.length > 0 && p.every(function (x) { return (V2.ESCALE_COMMS || []).indexOf(x) >= 0; });
  };
  V2.moyEscale = function () { return !!((window.V2_BRAND && window.V2_BRAND.escale) || (V2.user && V2.user.jeuEscale)); };
  V2.moyNom = function () { return V2.moyEscale() ? 'Escale' : 'Intégral'; };
  V2.moyTxt = function (t) { return V2.moyEscale() ? String(t).replace(/Intégral/g, 'Escale') : t; };
  V2.moyTxtVentes = function (t) { return (window.V2_BRAND && window.V2_BRAND.escale) ? String(t).replace(/Intégral/g, 'Escale') : t; };
  // Fichier de marge COMPLET lu dans l'espace Escale (compte qui voit tout) : les moyennes du réseau Intégral cèdent la place à celles d'Escale
  // (`escaleMoy`, écrites par generate_marge_clients.py). escaleMoy absent (ou une partie) = moyenne retirée, jamais affichée sous un libellé
  // Escale. Un jeu déjà découpé pour Escale (decouper_par_commercial.py : seulement des prénoms Escale) porte déjà ces valeurs : on n'y touche pas.
  // Appelée une seule fois, juste après le chargement de `margeclients` ; sans effet hors de l'espace Escale.
  V2.moyenneEscaleAppliquer = function () {
    var MC = window.MARGE_CLIENTS;
    if (!(window.V2_BRAND && window.V2_BRAND.escale) || !MC || MC._moyEscale || !MC.c) return;
    var esc = V2.ESCALE_COMMS || [];
    if (!MC.c.some(function (c) { return esc.indexOf(c) < 0; })) { MC._moyEscale = true; return; }
    var E = MC.escaleMoy || {};
    if (MC.livraison) {
      if (E.livraison && E.livraison.moy) MC.livraison = { cout: MC.livraison.cout, moy: E.livraison.moy };
      else delete MC.livraison.moy;
    }
    if (E.pilotageMoy) MC.pilotageMoy = E.pilotageMoy; else delete MC.pilotageMoy;
    if (E.produitsMoy) MC.produitsMoy = E.produitsMoy; else delete MC.produitsMoy;
    delete MC.escaleMoy;
    MC._moyEscale = true;
  };
  // ventes du commercial filtré (ou toutes)
  // 11/09/2026 — perf : mémorisé sur (V2.sales, V2.commFilter). Le Pilotage
  // l'appelle à chaque rendu (5 rendus par clic) : une passe complète à chaque fois.
  // 20/11/2026 — responsable d'établissement (V2.user.equipe, plus bas) : sans filtre, c'est SON équipe
  // (les commerciaux ouverts sur son profil, additionnés), jamais le reste du réseau que porte son jeu.
  V2.commSales = function () {
    var eq = !V2.commFilter && V2.user && V2.user.equipe ? V2.user.voitAussi : null;
    if (!V2.commFilter && !eq) return V2.sales;
    var f = eq ? '+' + eq.join('+') : V2.commFilter;
    var m = V2.commSales._m;
    if (m && m.ref === V2.sales && m.f === f) return m.val;
    var val = V2.sales.filter(eq ? function (s) { return eq.indexOf(s.commercial) >= 0; } : function (s) { return s.commercial === V2.commFilter; });
    V2.commSales._m = { ref: V2.sales, f: f, val: val };
    return val;
  };
  // y a-t-il plusieurs commerciaux dans les données ?
  V2.commercials = function () {
    var set = {}; (V2.sales || []).forEach(function (s) { if (s.commercial) set[s.commercial] = 1; });
    return Object.keys(set).sort();
  };

  // ── Confidentialité des ventes entre commerciaux (24/09/2026, demande de la DR) ──
  // Un commercial « restreint » ne voit AUCUN chiffre de vente (CA, marge, quantités,
  // top produits, potentiel) d'une officine qui n'est pas la sienne. Même règle que le
  // Pilotage : restreint = `commercial` renseigné et pas `voit_tous_commerciaux`
  // (`role` ne discrimine rien : toute l'équipe est en admin). « Sienne » = ses `comms`
  // (WML_OFFICINES) contiennent son prénom ou un collègue ouvert (`voitAussi`).
  // UNE seule fonction pour tous les écrans — ne pas en réécrire une locale.
  // ⚠️ TEMPS 1 = masquage à l'écran : les ventes sont encore téléchargées en entier.
  V2.ventesRestreintes = function () {
    var u = V2.user;
    return !!(u && u.commercial && !(u.voitTous || u.voitTousReel));
  };
  V2.mesComms = function () {
    var u = V2.user; if (!u || !u.commercial) return [];
    return [String(u.commercial)].concat(u.voitAussi || []);
  };
  function cleOfficine(x) { return String(x == null ? '' : x).replace(/[^0-9]/g, ''); }
  // x = identifiant d'officine (id/code WML, CIP de la carte) OU objet portant `comms`/`id`
  V2.estMonOfficine = function (x) {
    var mes = V2.mesComms(); if (!mes.length) return false;
    var comms = (x && typeof x === 'object' && x.comms) ? x.comms : null;
    if (!comms) {
      var W = window.WML_OFFICINES || [];
      var m = V2.estMonOfficine._m;
      if (!m || m.ref !== W || m.n !== W.length) {
        var idx = {};
        W.forEach(function (o) { if (!o) return; var cs = o.comms || []; [o.id, o.code].forEach(function (k) { k = cleOfficine(k); if (k) idx[k] = cs; }); });
        m = V2.estMonOfficine._m = { ref: W, n: W.length, idx: idx };
      }
      comms = m.idx[cleOfficine(x && typeof x === 'object' ? (x.id || x.code) : x)] || [];
    }
    return comms.some(function (c) { return mes.indexOf(c) >= 0; });
  };
  V2.voitVentesDe = function (x) { return !V2.ventesRestreintes() || V2.estMonOfficine(x); };
  // ventes (V2.sales ou tableau équivalent) réduites aux officines visibles
  V2.ventesVisibles = function (rows) {
    rows = rows || V2.sales || [];
    if (!V2.ventesRestreintes()) return rows;
    var m = V2.ventesVisibles._m;
    if (m && m.ref === rows && m.u === V2.user) return m.val;
    var ok = {};
    var val = rows.filter(function (s) {
      var k = String(s.pharmacyId);
      if (!(k in ok)) ok[k] = V2.estMonOfficine(k);
      return ok[k];
    });
    V2.ventesVisibles._m = { ref: rows, u: V2.user, val: val };
    return val;
  };

  // ── 14/10/2026 : « NOTRE MARGE » par client (ce que les ventes rapportent à l'entreprise) ──
  // Source : window.MARGE_CLIENTS (fichier protégé `marge-clients.js`, estimation de la direction
  // calculée avec les vrais prix d'achat). Lignes [ci, oi, AAAAMM, ca, tot, p, p1, p2, i, c, fr, nr, caGen, jours, caP, caP1, caP2, caI, caC, caFr, caNr] (CA net HT par famille : 17/11/2026, absent des anciens fichiers).
  // Un commercial restreint reçoit le même format réduit à SES prénoms : une officine de collègue
  // n'y figure pas → somme nulle, sans erreur. ⚠️ Ce n'est PAS la « marge nette » de la pharmacie
  // (margeNettePharma, mdl) : deux libellés, deux chiffres, ne jamais les confondre.
  // Aucun prix d'achat ni aucune marge par produit ici : totaux et répartition par familles seulement.
  V2.notreMarge = (function () {
    var FAM = ['p', 'p1', 'p2', 'i', 'c', 'fr', 'nr'];
    var LIBELLES = {
      p: 'Petits prix (moins de 4,33 €)', p1: 'Petits prix (moins de 3,17 €)', p2: 'De 3,17 à 4,33 €',
      i: 'De 4,33 à 468 €', c: 'Plus de 468 €', fr: 'Chaîne du froid', nr: 'Non remboursés'
    };
    var MOIS_LONGS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    var memo = { d: null, parOff: null, parCom: null };
    function donnees() {
      var d = window.MARGE_CLIENTS;
      return (d && d.r && d.c && d.o) ? d : null;
    }
    // index construit une seule fois par jeu de données : lignes rangées par officine et par prénom
    function index() {
      var d = donnees();
      if (!d) return null;
      if (memo.d === d) return memo;
      var parOff = {}, parCom = {};
      for (var i = 0; i < d.r.length; i++) {
        var l = d.r[i];
        var po = String(d.o[l[1]]);
        (parOff[po] || (parOff[po] = [])).push(l);
        (parCom[l[0]] || (parCom[l[0]] = [])).push(l);
      }
      memo = { d: d, parOff: parOff, parCom: parCom };
      return memo;
    }
    function ymDe(cle, defaut) {
      var m = /^(\d{4})-(\d{2})$/.exec(cle || '');
      return m ? +(m[1] + m[2]) : defaut;
    }
    function cleDe(ym) { var t = String(ym); return t.slice(0, 4) + '-' + t.slice(4, 6); }
    function arrondi(x) { return Math.round(x * 100) / 100; }
    // opts : { pid: string|Set, comms: array|null (null = tous), du: 'AAAA-MM', au: 'AAAA-MM' }
    function somme(opts) {
      opts = opts || {};
      var r = { tot: 0, fam: { p: 0, p1: 0, p2: 0, i: 0, c: 0, fr: 0, nr: 0 }, ca: 0, caGen: 0, caFam: null, moisCouverts: [], n: 0 }, nAvecCaFam = 0, caFam = { p: 0, p1: 0, p2: 0, i: 0, c: 0, fr: 0, nr: 0 };
      var ix = index();
      if (!ix) return r;
      var d = ix.d;
      var du = ymDe(opts.du, 0), au = ymDe(opts.au, 999999);
      d.mois.forEach(function (m) { var y = ymDe(m, 0); if (y >= du && y <= au) r.moisCouverts.push(m); });
      var ok = null;   // prénoms autorisés → indices dans d.c
      if (opts.comms) {
        ok = {};
        opts.comms.forEach(function (nom) { var k = d.c.indexOf(nom); if (k >= 0) ok[k] = 1; });
      }
      function ajoute(l) {
        if (l[2] < du || l[2] > au) return;
        if (ok && !ok[l[0]]) return;
        r.n++; r.ca += l[3]; r.tot += l[4];
        for (var f = 0; f < 7; f++) r.fam[FAM[f]] += l[5 + f];
        r.caGen += l[12] || 0;
        // 17/11/2026 — l[14..20] = CA net HT des lignes de chaque famille (mêmes lignes que la marge de la famille ; génériques exclus). Fichier d'avant : absent.
        if (l.length >= 21) { nAvecCaFam++; for (var g = 0; g < 7; g++) caFam[FAM[g]] += l[14 + g] || 0; }
      }
      if (opts.pid != null) {
        var pids = (typeof opts.pid === 'string' || typeof opts.pid === 'number') ? [String(opts.pid)] : Array.from(opts.pid).map(String);
        pids.forEach(function (pid) { (ix.parOff[pid] || []).forEach(ajoute); });
      } else if (ok) {
        Object.keys(ok).forEach(function (k) { (ix.parCom[k] || []).forEach(ajoute); });
      } else {
        d.r.forEach(ajoute);
      }
      r.tot = arrondi(r.tot); r.ca = arrondi(r.ca); r.caGen = arrondi(r.caGen);
      // caFam seulement si TOUTES les lignes retenues le portent (un mélange ferait des taux faux) ; sinon null = pas de taux affiché
      if (r.n > 0 && nAvecCaFam === r.n) { r.caFam = {}; FAM.forEach(function (f) { r.caFam[f] = arrondi(caFam[f]); }); }
      FAM.forEach(function (f) { r.fam[f] = arrondi(r.fam[f]); });
      return r;
    }
    // 28/10/2026 — livraisons (factures FC distinctes) d'une officine sur [du, au] : 14e valeur des lignes (l[13]), la MÊME sur chaque ligne de
    // l'officine-mois → max par mois, jamais la somme ; SANS filtre commercial (officine partagée = ses dates distinctes).
    function jours(pid, du, au) {
      var r = { jours: 0, nm: 0 }, ix = index();
      if (!ix) return r;
      var a = ymDe(du, 0), b = ymDe(au, 999999), parMois = {};
      (ix.parOff[String(pid)] || []).forEach(function (l) {
        var n = +l[13] || 0;
        if (l[2] >= a && l[2] <= b && n > (parMois[l[2]] || 0)) parMois[l[2]] = n;
      });
      Object.keys(parMois).forEach(function (m) { r.jours += parMois[m]; r.nm++; });
      return r;
    }
    // Espace Escale : « à jour jusqu'à » = dernier mois des ventes d'Escale, qui peuvent avoir un mois de retard
    // sur le CRM (14/10/2026 : août contre septembre). Calculé une fois par jeu de données.
    var memoJ = { d: null, v: '' };
    function jusquaDe(d) {
      if (!(window.V2_BRAND && window.V2_BRAND.escale)) return d.jusqua || '';
      if (memoJ.d === d) return memoJ.v;
      var ok = {}, max = 0;
      (V2.ESCALE_COMMS || []).forEach(function (nom) { var k = d.c.indexOf(nom); if (k >= 0) ok[k] = 1; });
      for (var i = 0; i < d.r.length; i++) { var l = d.r[i]; if (ok[l[0]] && l[2] > max) max = l[2]; }
      memoJ = { d: d, v: max ? cleDe(max) : (d.jusqua || '') };
      return memoJ.v;
    }
    function nomMoisLong(cle) {
      var m = /^(\d{4})-(\d{2})$/.exec(cle || '');
      return m ? MOIS_LONGS[+m[2] - 1] + ' ' + m[1] : '';
    }
    return {
      LIBELLES: LIBELLES,
      FAMILLES: FAM,
      dispo: function () { return !!donnees(); },
      jusqua: function () { var d = donnees(); return d ? jusquaDe(d) : ''; },
      // à qui « rapportent » les ventes : le nom de l'espace (Escale Pharma) ou Intégral
      marque: function () { return (window.V2_BRAND && window.V2_BRAND.escale) ? 'Escale Pharma' : 'Intégral'; },
      mois: function () { var d = donnees(); return d ? d.mois.slice() : []; },
      reserve: function (cleMois) { var d = donnees(); return (d && d.reserves && d.reserves[cleMois]) || ''; },
      somme: somme,
      jours: jours,
      // coût d'une livraison (réglage privé) + officine moyenne de TOUS les clients, écrits par le générateur ; absent = pas de bloc
      livraison: function () { var d = donnees(), L = d && d.livraison; return (L && +L.cout > 0 && L.moy) ? L : null; },
      cleDe: cleDe,
      nomMoisLong: nomMoisLong,
      // « estimation, à jour jusqu'à septembre 2026 »
      libelleDate: function () { var d = donnees(); return d ? 'estimation, à jour jusqu’à ' + nomMoisLong(jusquaDe(d)) : ''; },
      // lignes de répartition : seulement les familles non nulles (à 0 € = masquées)
      familles: function (res) {
        return FAM.filter(function (f) { return Math.round((res.fam[f] || 0) * 100) !== 0; })
          .map(function (f) { return { k: f, l: LIBELLES[f], v: res.fam[f] }; });
      },
      noteGen: function (res) { return res && res.caGen > 0 ? 'Génériques : comptés à zéro' : ''; }
    };
  })();

  // ── TEMPS 2 (24/09/2026) : le jeu de ventes d'un commercial restreint ──
  // Le reste du réseau n'y est qu'en total par (mois, produit), sur une officine fictive
  // « 0 » ou « 0E » : les sommes par produit restent exactes, mais rien ne s'y COMPTE par
  // officine. Les repères qu'on ne peut plus compter (officines actives par mois, rang de
  // ses officines) arrivent tout faits dans l'index du jeu (decouper_par_commercial.py).
  V2.estReste = function (pid) { pid = String(pid); return pid === '0' || pid === '0E'; };

  // ── 14/10/2026 : ANNÉE 2027 — le mois d'une ligne de ventes est un COMPTEUR, pas un numéro de mois.
  // Ligne compacte de WML_SALES : [officine, moisCompacte, commercial, cip13, qte, puNet, mntNetHt] avec
  // moisCompacte = (année − AN0) × 12 + mois : 1..12 = 2026, 13 = janvier 2027, 24 = décembre 2027.
  // Pour 1..12 le résultat est exactement celui d'avant (année 2026, mois = le compteur).
  V2.AN0 = 2026;   // origine du compteur de mois
  V2.moisCompact = function (annee, mois) { return (annee - V2.AN0) * 12 + mois; };
  V2.anneeDeMois = function (c) { return V2.AN0 + Math.floor((c - 1) / 12); };
  V2.moisDeMois = function (c) { return (((c - 1) % 12) + 12) % 12 + 1; };
  // Une ligne compacte (déjà remise en valeurs par le décodage des rangs) → la vente telle que l'app la lit.
  V2.decoderVente = function (s) {
    return { id: null, importId: null, pharmacyId: String(s[0]), month: V2.moisDeMois(s[1]), year: V2.anneeDeMois(s[1]),
             commercial: s[2] || '', artDesignation: '', artCode: s[3], artFamille: null,
             qte: s[4] || 0, puBrut: 0, puNet: s[5] || 0, mntNetHt: s[6] || 0 };
  };
  // null = ventes complètes (accès total) : compter comme avant.
  V2.reperesReseau = function () {
    var j = V2._dossierVentes && window.WML_TRANCHES_JEU; if (!j) return null;
    return (window.V2_BRAND && window.V2_BRAND.escale) ? j.E : j.T;
  };

  // ── Prix le plus bas (offre labo Sanofi/UPSA… via offre_ip) ─────
  // Renvoie { ip, ht, remise, offre } : on prend l'offre labo si elle existe
  // et est inférieure au prix net standard. La remise est recalculée sur ce
  // prix le plus bas. Utilisé partout où on affiche un prix IP.
  // ── Âge du tarif d'un produit NON remboursable (05/11/2026) ──
  // Un NR a un prix libre : seul un export de Will fait foi. La date d'un CIP est la clé de
  // TARIF_AGE.autres qui le contient, sinon TARIF_AGE.defaut. Renvoie {date:'AAAA-MM-JJ', jours, vieux} ou null
  // (produit remboursable, fichier absent, date illisible) : alors rien ne s'affiche.
  // `maintenant` (facultatif, une Date) sert aux tests.
  V2.TARIF_VIEUX_JOURS = 30;
  V2.ageTarif = function (cip, maintenant) {
    var T = window.TARIF_AGE, c = cip == null ? '' : String(cip);
    if (!T || !T.defaut || !c || !(window.PPHT_NR || {})[c]) return null;
    if (V2._tarifIdxSrc !== T.autres || !V2._tarifIdx) {
      var idx = {}, d, l, i;
      for (d in (T.autres || {})) {
        if (!Object.prototype.hasOwnProperty.call(T.autres, d)) continue;
        l = T.autres[d] || [];
        for (i = 0; i < l.length; i++) idx[String(l[i])] = d;
      }
      V2._tarifIdx = idx; V2._tarifIdxSrc = T.autres;
    }
    var date = V2._tarifIdx[c] || T.defaut;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
    if (!m) return null;
    var n = maintenant || new Date();
    var j = Math.floor((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
    return { date: date, jours: j < 0 ? 0 : j, vieux: j > V2.TARIF_VIEUX_JOURS };
  };
  // Mention « Tarif du 21/09/2026 » (orange + « à rafraîchir » au-delà de 30 jours). '' pour un remboursable.
  V2.tarifAgeHtml = function (cip, maintenant) {
    var a = V2.ageTarif(cip, maintenant);
    if (!a) return '';
    var d = a.date.split('-');
    return '<span class="v2-tarifage' + (a.vieux ? ' vieux' : '') + '">Tarif du ' + d[2] + '/' + d[1] + '/' + d[0] +
      (a.vieux ? ' · à rafraîchir' : '') + '</span>';
  };

  // ── Date d'une donnée qui vieillit (22/11/2026, V3 « socle des données ») ──
  // Une donnée de plus de 30 jours (V2.TARIF_VIEUX_JOURS) porte sa date en clair, en mots simples : « 5 juin ».
  // La date se LIT dans le fichier de la donnée (jamais écrite ici) ; illisible ou récente : '' et rien ne s'affiche.
  // `maintenant` (facultatif, une Date) sert aux tests.
  V2.dateEnMots = function (iso, maintenant) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso == null ? '' : iso));
    if (!m) return '';
    var n = maintenant || new Date();
    var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    return (+m[3] === 1 ? '1er' : String(+m[3])) + ' ' + (MOIS[+m[2] - 1] || '') + (+m[1] !== n.getFullYear() ? ' ' + m[1] : '');
  };
  V2.dateDonneeVieille = function (iso, maintenant) {
    var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso == null ? '' : iso));
    if (!m) return '';
    var n = maintenant || new Date();
    var j = Math.floor((Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) - Date.UTC(+m[1], +m[2] - 1, +m[3])) / 86400000);
    return j > V2.TARIF_VIEUX_JOURS ? V2.dateEnMots(iso, n) : '';
  };
  // « stock du 15 septembre » ou « stock du 15 septembre au 5 novembre » (sites relevés à des dates différentes).
  // Lit les dates de chaque établissement (STOCK_IP.meta.siteDates, sinon ETAB_PRICES.siteDates, sinon STOCK_IP.meta.gen).
  // '' si le plus ancien est récent ou si aucune date n'est lisible : un seul site périmé suffit à fausser la somme « en stock ».
  V2.stockDateTxt = function (maintenant) {
    var meta = window.STOCK_IP && window.STOCK_IP.meta;
    var SD = (meta && meta.siteDates) || (window.ETAB_PRICES && window.ETAB_PRICES.siteDates) || null;
    var ds = [], k;
    if (SD) for (k in SD) if (Object.prototype.hasOwnProperty.call(SD, k) && /^\d{4}-\d{2}-\d{2}/.test(String(SD[k]))) ds.push(String(SD[k]).slice(0, 10));
    if (!ds.length && meta && /^\d{4}-\d{2}-\d{2}/.test(String(meta.gen || ''))) ds.push(String(meta.gen).slice(0, 10));
    if (!ds.length) return '';
    ds.sort();
    if (!V2.dateDonneeVieille(ds[0], maintenant)) return '';
    var z = ds[ds.length - 1];
    return 'stock du ' + V2.dateEnMots(ds[0], maintenant) + (z !== ds[0] ? ' au ' + V2.dateEnMots(z, maintenant) : '');
  };

  // ── L'offre d'un labo vaut-elle pour CETTE officine ? (23/11/2026, remontée d'Inès du 18/11) ──
  // « il met l'offre Sanofi sur toutes les fiches même s'ils ne sont pas encodés » : le prix d'offre
  // partait chez toutes les officines. Le produit appartient à l'offre Sanofi ou UPSA si son CIP7 figure
  // dans la liste de l'offre (crm/marketing-offers.js, CIP13 approché « 3400 » + CIP7 + « 0 » = 12
  // chiffres : on compare le CIP7). L'inscription se lit dans WML_OFF_CA.off.b (colonne TIRBRANCHE :
  // 0 aucune · 1 Sanofi · 2 UPSA · 3 les deux). Choix de Will (23/11/2026, question cliquée) : l'offre
  // ne s'écarte QUE pour une officine cliente PRÉSENTE au fichier et non inscrite à ce labo. Sans
  // officine, officine absente du fichier, prospect, ou produit d'une autre offre : l'offre reste.
  function cip7De(c) {
    c = String(c == null ? '' : c);
    return c.length === 13 ? c.slice(5, 12) : c.length === 12 ? c.slice(4, 11) : c.length === 7 ? c : '';
  }
  var _labosOffre = null, _labosOffreSrc = null;
  function laboOffre(cip) {
    var L = window.MARKETING_IP_OFFERS;
    if (!L || !L.length) return '';
    if (_labosOffreSrc !== L || !_labosOffre) {
      var idx = {}, BIT = { ip_sanofi: 1, ip_upsa: 2 };
      L.forEach(function (o) {
        if (!o || !BIT[o.id]) return;
        (o.products || []).forEach(function (p) { var k = cip7De(p.cip13 || p.ean); if (k) idx[k] = BIT[o.id]; });
      });
      _labosOffre = idx; _labosOffreSrc = L;
    }
    return _labosOffre[cip7De(cip)] || 0;
  }
  V2.offreAdmise = function (b, pid) {
    if (pid == null || pid === '' || !b) return true;
    var bit = laboOffre(b.cip13);
    if (!bit) return true;                                   // produit hors offres Sanofi / UPSA
    var off = (window.WML_OFF_CA || {}).off, v = off && off.b && off.b[String(pid)];
    if (!v) return true;                                     // absente du fichier : on ne sait pas
    var client = (V2.pharmacies || []).some(function (p) { return String(p.id) === String(pid); });
    if (!client) return true;                                // prospect : l'offre reste (Will, 23/11/2026)
    return (v[0] & bit) === bit;
  };

  // Nom du labo dont l'offre dépend de l'inscription (« Sanofi » · « UPSA »), '' pour tout autre produit.
  V2.laboOffre = function (b) {
    var bit = b ? laboOffre(b.cip13) : 0;
    return bit === 1 ? 'Sanofi' : bit === 2 ? 'UPSA' : '';
  };

  // `pid` (facultatif) : l'officine à qui le prix est montré ou envoyé. Sans lui, le prix du catalogue.
  // `sansOffre` (facultatif) : le prix normal, offre labo écartée (listes sans officine, Will 23/11/2026).
  V2.bestPrice = function (b, pid, sansOffre) {
    if (!b) return { ip: null, ht: null, remise: 0, offre: false };
    var ht = (b.prix_ht != null && b.prix_ht > 0) ? b.prix_ht : 0;   // PPHT / tarif grossiste
    var ip0 = (b.prix_ip != null && b.prix_ip > 0) ? b.prix_ip : 0;  // prix net IP
    var off = (b.offre_ip != null && b.offre_ip > 0) ? b.offre_ip : 0;
    // Offre labo valide UNIQUEMENT par rapport au PPHT : sous le tarif + remise réaliste
    // (≤ 50% du PPHT). Sans PPHT (prix_ht=0, ex vaccins à offre_ip aberrante 2,86 vs 73€)
    // → offre ignorée d'office. La remise se calcule TOUJOURS sur le PPHT.
    var offre = !sansOffre && off > 0 && ht > 0 && off < ht && off >= ht * 0.5 && V2.offreAdmise(b, pid);
    var ip = (offre && (!ip0 || off < ip0)) ? off : ip0;             // prix le plus bas : l'offre seulement si elle bat le net standard
    var remise = (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0;
    return { ip: ip > 0 ? ip : null, ht: ht > 0 ? ht : null, remise: remise, offre: offre && (!ip0 || off < ip0) };
  };

  // ── Couleur « bon / à surveiller / faible » selon des seuils ───
  // v >= good → vert (mint) · v >= mid → ambre · sinon → rose
  V2.tint = function (v, mid, good) {
    if (v >= good) return 'var(--c-mint)';
    if (v >= mid) return 'var(--c-amber)';
    return 'var(--c-rose)';
  };

  var sb = null;
  function getSb() {
    if (!sb && window.supabase && window.SUPABASE_URL) {
      // 28/10/2026 — V2.hl.fetch (v2-hors-ligne.js) range les lectures et les resert sans réseau.
      sb = window.supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY,
        V2.hl ? { global: { fetch: V2.hl.fetch } } : undefined);
    }
    return sb;
  }
  V2.sb = getSb;

  // Dossier du jeu de ventes = 16 premiers caractères hexa du SHA-256 de `commercial`
  // (identique côté Python et côté SQL). En cas d'échec, un dossier qui n'existe pas :
  // le chargement échoue et l'écran le DIT — jamais de repli sur les fichiers complets.
  function dossierVentes(commercial) {
    var fini = function (d) { V2._dossierVentes = d; V2._dossierVentesConnu = true; };
    try {
      return crypto.subtle.digest('SHA-256', new TextEncoder().encode(commercial)).then(function (b) {
        fini(Array.prototype.map.call(new Uint8Array(b), function (x) { return (x < 16 ? '0' : '') + x.toString(16); }).join('').slice(0, 16));
      }, function () { fini('indisponible'); });
    } catch (e) { fini('indisponible'); return Promise.resolve(); }
  }
  V2._dossierVentesPret = Promise.resolve();
  var FICHIERS_VENTES = { 'wml-officines-ca.js': 1, 'carte-detail.js': 1, 'wml-ventes-index.js': 1, 'grp-agregats.js': 1, 'marge-clients.js': 1 };
  // Nom dans le seau d'un fichier de ventes : celui du jeu du commercial s'il est restreint.
  V2.cheminVentes = function (nom) {
    return (V2._dossierVentes && (FICHIERS_VENTES[nom] || /^wml-ventes-\d+\.js$/.test(nom)))
      ? 'ventes/' + V2._dossierVentes + '/' + nom : nom;
  };

  // ── AUTH ──────────────────────────────────────
  // 30/11/2026 — les accès que seule l'app décide (entrée OPSO, Essentiels, plan OPSO, Tournées, suivi des groupements) suivent
  // la base : jarvis_mes_droits() rend les droits du compte connecté. Les listes de v2-comptes.js sont modifiées SUR PLACE, pour
  // l'adresse du compte seulement (V2.OPSO_ACCES, la liste des Tournées… gardent la même liste).
  // 01/12/2026 — les listes du fichier sont VIDES (dépôt public, plus aucune adresse) : base muette ou hors ligne, on resservit la
  // dernière réponse de la base gardée sur l'appareil 3 jours (V2.hl.droitsGardes) ; sans elle, aucun de ces accès.
  var DROITS_LISTES = { opso: 'opso', plan_opso: 'planOpso', essentiels: 'essentiels', tournees: 'tournees', tournees_cpr: 'tourneesCpr', contacts_groupement: 'contactsGroupement',
    // 01/12/2026 — l'espace Aporega : la base décide aussi (droit « aporega »). ⚠️ Poser le droit EN BASE (aporega-externe-2026-12-01.sql) AVANT de mettre ce code en ligne :
    // une base qui répond sans ce droit retire l'adresse de la liste.
    aporega: 'aporega' };
  function lireMesDroits(c) {
    var lecture = Promise.resolve().then(function () { return c.rpc('jarvis_mes_droits'); })
      .then(function (r) { return r && !r.error && Array.isArray(r.data) ? r.data : null; }, function () { return null; });
    var delai = new Promise(function (ok) { setTimeout(function () { ok(null); }, 4000); });
    return Promise.race([lecture, delai]);
  }
  function alignerComptes(email, droits) {
    var C = window.V2_COMPTES, mail = String(email || '').toLowerCase();
    if (!C || !mail || !Array.isArray(droits)) return;
    Object.keys(DROITS_LISTES).forEach(function (d) {
      var l = C[DROITS_LISTES[d]]; if (!Array.isArray(l)) return;
      var a = droits.indexOf(d) >= 0, i;
      if (a && l.indexOf(mail) < 0) l.push(mail);
      if (!a) while ((i = l.indexOf(mail)) >= 0) l.splice(i, 1);
    });
  }
  V2.alignerComptes = alignerComptes;
  // 01/12/2026 — dernière réponse de jarvis_mes_droits, pour CE compte, 3 jours au plus (règle de l'ouverture sans réseau, 28/10).
  // Ici et non dans V2.hl : OPSO, Essentiels et Aporega ne chargent pas v2-hors-ligne.js, et une base lente les viderait aussi.
  // Effacée à la déconnexion (V2.signOut).
  var LS_DROITS = 'v2-hl-droits', DROITS_3J = 3 * 24 * 3600 * 1000;
  function garderDroits(id, droits) {
    if (!id || !Array.isArray(droits)) return;
    try { localStorage.setItem(LS_DROITS, JSON.stringify({ t: Date.now(), id: id, droits: droits })); } catch (e) {}
  }
  function droitsGardes(id) {
    var m = null; try { m = JSON.parse(localStorage.getItem(LS_DROITS) || 'null'); } catch (e) {}
    if (!m || !id || m.id !== id || !Array.isArray(m.droits)) return null;
    var age = Date.now() - m.t;
    return age > -3600000 && age < DROITS_3J ? m.droits.slice() : null;
  }
  V2.droitsGardes = droitsGardes;
  V2.loadUserProfile = async function () {
    try {
      var c = getSb(); if (!c) return false;
      var u = await c.auth.getUser();
      // 14/10/2026 — compte bloqué par Will (ban Supabase, provisoire) : page de
      // maintenance au lieu de l'écran de connexion. Aucune liste dans ce dépôt public.
      if (u && u.error && compteBloque(u.error)) { V2.enMaintenance = true; return false; }
      var user = u && u.data && u.data.user;
      // 28/10/2026 — sans réseau, le compte ne peut pas être revérifié : on ouvre sur la
      // dernière vérification en ligne, 3 jours au plus (Will). Le profil vient alors du
      // rangement des lectures (V2.hl.fetch).
      var enLigne = !!user;
      if (!user && V2.hl && V2.hl.coupure(u && u.error)) user = V2.hl.ouvrirSansReseau();
      if (!user) return false;
      // 30/11/2026 — droits EN BASE (table jarvis_droits, modifiée depuis l'écran Admin) : lus en même temps que le profil.
      var droitsP = window.V2_COMPTES ? (enLigne ? lireMesDroits(c) : Promise.resolve(null)) : null;
      var pr = await c.from('user_profiles').select('*').eq('id', user.id).single();
      if ((pr.error || !pr.data) && pr.status === 0) return false;   // coupure : surtout pas de signOut
      if (pr.error || !pr.data) { await c.auth.signOut(); return false; }
      if (droitsP) {
        var droits = await droitsP;
        if (droits) garderDroits(user.id, droits); else droits = droitsGardes(user.id);
        alignerComptes(user.email, droits);
      }
      if (enLigne && V2.hl) { V2.hl.memoriser(user); setTimeout(V2.hl.envoyer, 1500); V2.hl.rangerPlusTard(); }
      // Utilisateur « OPSO seulement » (ex. Normandie Pharma) : n'a pas accès au CRM Intégral.
      // S'il ouvre l'app Intégral (brand non-opso), on le renvoie vers son espace OPSO.
      // 30/09/2026 — la colonne `opso_only` n'existe pas en base : c'est le rôle
      // 'opso' (le compte du client OPSO) qui dit « OPSO seulement ».
      var opsoSeul = pr.data.opso_only || pr.data.role === 'opso';
      if (opsoSeul && !(window.V2_BRAND && window.V2_BRAND.opso)) {
        try { location.replace('../../opso/v2/index.html'); } catch (e) {}
        return false;
      }
      // 30/09/2026 — Will : l'espace OPSO, « il doit y avoir que [le compte du client OPSO]
      // et moi qui y ont accès ». Les autres comptes repartent vers le CRM.
      // Même liste côté Supabase : jarvis_acces_opso() (_sql/opso-acces-restreint.sql).
      if (V2.enGroupement() && V2.accesGroupement().indexOf(String(user.email || '').toLowerCase()) < 0) {
        try { location.replace('../../crm/v2/index.html'); } catch (e) {}
        return false;
      }
      // 11/09/2026 — Escale Pharma : un commercial NON Escale qui ouvre l'espace Escale
      // est renvoyé vers le CRM. Un compte sans `commercial` (direction) va partout.
      // 24/09/2026 — Will : les commerciaux Escale ont « accès à toute l'app comme les
      // commerciaux Intégral », en voyant soit Intégral soit Escale, « features
      // communes, pas de distinctions ». Ils ne sont donc plus renvoyés : l'espace
      // Escale est le MÊME CRM (crm/v2/index.html?espace=escale), borné à leurs
      // officines. Seul le compte générique (commercial='Escale', aucun prénom)
      // reste confiné à l'espace Escale.
      var appEscale = !!(window.V2_BRAND && window.V2_BRAND.escale);
      var commProfil = String(pr.data.commercial || '');
      if (commProfil === 'Escale' && !appEscale && !V2.enGroupement()) {
        try { location.replace('../../crm/v2/index.html?espace=escale'); } catch (e) {}
        return false;
      }
      if (appEscale && commProfil && !V2.estCommEscale(commProfil)) {
        try { location.replace('../../crm/v2/index.html'); } catch (e) {}
        return false;
      }
      // `commercial` (nom exact dans les données de ventes) = périmètre du Pilotage.
      // Vide/NULL = super-admin (voit tous les commerciaux). Sinon = restreint à SON CA + le global.
      // `voit_tous_commerciaux` ouvre le Pilotage complet SANS vider `commercial` : ce champ sert
      // aussi aux campagnes et au planning RDV, le vider ferait perdre le repère « moi ».
      // ⚠️ `role` ne peut pas servir à ça : toute l'équipe commerciale est en `admin`.
      // 11/09/2026 — `commercial` peut valoir « Guillaume+Nicolas » : le premier nom reste
      // « moi » (campagnes, RDV, carte), les suivants sont des collègues dont il voit aussi
      // le Pilotage (pas de colonne dédiée : l'API de gestion Supabase ne répond plus).
      var commParts = String(pr.data.commercial || '').split('+').map(function (s) { return s.trim(); }).filter(Boolean);
      V2.user = { id: user.id, email: user.email, name: pr.data.name, role: pr.data.role, pharmacyIds: pr.data.pharmacy_ids, commercial: commParts[0] || '', voitAussi: commParts.slice(1), opsoOnly: !!opsoSeul, voitTous: pr.data.voit_tous_commerciaux === true };
      // 15/09/2026 — bascule Intégral ↔ Escale (topbar) : `voitTous` est écrasé
      // juste en dessous pour le cas « Escale » (voir commentaire suivant), donc
      // il ne dit plus « accès total au CRM ». `voitTousReel` garde la valeur
      // BRUTE du profil : seul le compte Escale à accès total l'a à `true` (14/09) ; le compte
      // générique (commercial='Escale') ne l'a pas — il ne doit pas voir le
      // bouton « Intégral » alors que son V2.user ressemble sinon au premier.
      V2.user.voitTousReel = pr.data.voit_tous_commerciaux === true;
      // 24/09/2026 — TEMPS 2, le vrai verrou : un compte restreint ne reçoit plus que SON
      // jeu de ventes (ventes/<dossier>/ sur Supabase, decouper_par_commercial.py). La règle
      // d'accès (docs/supabase/ventes-par-commercial.sql) lui refuse les fichiers complets.
      // Même critère que cette règle : `commercial` BRUT non vide et pas voit_tous_commerciaux.
      V2._dossierVentes = null; V2._dossierVentesConnu = false;
      // 13/10/2026 — Will : dans l'espace OPSO, [un commercial de V2.OPSO_ACCES] voit « tout, comme [le client OPSO] ». Un commercial
      // restreint y charge donc le jeu OPSO (les adhérents), pas le sien ; dans le CRM, rien ne change.
      // Même règle côté Supabase : jarvis_peut_lire_protege (_sql/opso-liste-blanche.sql).
      var commJeu = (window.V2_GROUPEMENT && window.V2_GROUPEMENT.jeuVentes) || ((window.V2_BRAND && window.V2_BRAND.opso) ? 'OPSO' : commProfil);
      V2._dossierVentesPret = (commProfil.trim() && !V2.user.voitTousReel)
        ? dossierVentes(commJeu) : Promise.resolve().then(function () { V2._dossierVentesConnu = true; });
      // 30/11/2026 nuit — le jeu reçu est-il un jeu Escale (moyennes du fichier de marge = celles d'Escale) ? Voir V2.moyEscale, plus haut.
      V2.user.jeuEscale = !!(commProfil.trim() && !V2.user.voitTousReel && V2.jeuEscale(commJeu));
      // 24/09/2026 — `commercial` BRUT du profil : ouvre la bascule Intégral ↔ Escale
      // aux quatre commerciaux Escale (adresses @integralpharma.fr), dans les deux sens.
      V2.user.commEscale = V2.ESCALE_COMMS.indexOf(commProfil) >= 0;
      // 'Escale' n'est le prénom d'aucun commercial : dans l'espace Escale, ce
      // compte voit tout le périmètre (les données y sont déjà bornées aux quatre).
      if (appEscale && commProfil === 'Escale') { V2.user.commercial = ''; V2.user.voitTous = true; }
      // 30/09/2026 — compte OPSO (commercial='OPSO') : 'OPSO' ne sert qu'au dossier de son jeu de
      // ventes (déjà borné aux adhérents). Ce n'est le prénom d'aucun commercial : gardé, il viderait
      // le Pilotage et l'accueil (« 0 officines actives »). Dans l'espace OPSO il voit tout le périmètre.
      if (V2.enGroupement()) { V2.user.commercial = ''; V2.user.voitAussi = []; }
      // 20/11/2026 — Will, pour Aurélie (CPR) : « elle a pas de pilotage a elle cest pas une commercial elle est
      // responsable de l'établissement ». Profil « Prénom (ÉTAB)+A+B… » : le premier nom reste « moi » (RDV,
      // campagnes, carte) mais n'a aucune vente ; ÉTAB = son équipe, les noms suivants. Le Pilotage s'ouvre
      // sur l'équipe entière (pas de « Mon secteur »). Le jeu de ventes ne change pas (même `commercial`).
      var mEtab = /\(([^()]+)\)$/.exec(V2.user.commercial);
      V2.user.equipe = (mEtab && V2.user.voitAussi.length && !V2.user.voitTous) ? mEtab[1].trim() : '';
      // 24/08/2026 — l'écran de DÉPART ne passe pas par V2.go() : sans cette
      // ligne, l'accueil (l'écran le plus ouvert de tous) serait le seul
      // à n'être jamais mesuré.
      try { if (V2.mesurer && V2.route) V2.mesurer(V2.route.name); } catch (e) {}
      try { if (V2.hl) V2.hl.afficher(); } catch (e) {}   // compte connu : ses saisies en attente au bandeau
      return true;
    } catch (e) { return false; }
  };

  V2.signIn = async function (email, password) {
    var c = getSb(); if (!c) return { ok: false, msg: 'Connexion indisponible' };
    var r = await c.auth.signInWithPassword({ email: email, password: password });
    if (r.error) {
      if (compteBloque(r.error)) { V2.enMaintenance = true; return { ok: false, maintenance: true }; }
      // message maîtrisé : on n'expose pas le texte brut de Supabase (anglais,
      // parfois « rate limit »…) et on ne dit jamais si l'email existe.
      var m = /invalid|credential/i.test(r.error.message || '')
        ? 'Email ou mot de passe incorrect.'
        : 'Connexion impossible — réessayez dans un instant.';
      return { ok: false, msg: m };
    }
    var ok = await V2.loadUserProfile();
    return { ok: ok, msg: ok ? '' : 'Profil introuvable' };
  };

  // Supabase répond `user_banned` (connexion, renouvellement, GET /user) — même avec
  // un mauvais mot de passe, et dès la réouverture d'une session déjà ouverte (éprouvé le 14/10).
  function compteBloque(e) { return !!e && (e.code === 'user_banned' || /banned/i.test(e.message || '')); }

  // App restée ouverte (iPhone) : relu au retour sur l'écran, voir V2.boot.
  V2.verifierBlocage = function () {
    var c = getSb(); if (!c) return Promise.resolve(false);
    return Promise.resolve(c.auth.getUser()).then(function (u) {
      if (!(u && u.error && compteBloque(u.error))) return false;
      V2.enMaintenance = true; V2.user = null; V2.renderMaintenance(); return true;
    }).catch(function () { return false; });
  };

  V2.signOut = async function () {
    // 28/10/2026 — saisies hors ligne pas encore parties : envoi tenté, puis confirmation avant de les effacer.
    try { if (V2.hl && !(await V2.hl.avantDeconnexion())) return; } catch (e) {}
    var c = getSb(); if (c) { try { await c.auth.signOut(); } catch (e) {} }
    try { if (V2.hl) V2.hl.oublier(); } catch (e) {}   // plus d'ouverture sans réseau après déconnexion
    try { localStorage.removeItem(LS_DROITS); } catch (e) {}   // 01/12/2026 — ni les droits gardés
    V2.user = null; V2.ready = false;
    // 03/09/2026 — le rangement local des fichiers protégés est VIDÉ à la
    // déconnexion : sur un poste partagé, il resterait sinon lisible sans
    // session. Au prochain login, texteProtege retélécharge — chemin déjà
    // prévu et éprouvé, jamais pire qu'avant.
    try {
      var ks = await caches.keys();
      await Promise.all(ks.filter(function (k) { return k.indexOf('v2-protege-') === 0; })
        .map(function (k) { return caches.delete(k); }));
    } catch (e) {}
    location.reload();
  };

  // ── Périmètre OPSO Santé (mode multi-marque) ────
  // Si window.OPSO_LISTING_2026 est chargé (app opso/v2/), on restreint le
  // périmètre aux officines du listing officiel (par CODE CIP) et on
  // marque celles présentes dans les données (inDb = "commande déjà").
  // 26/11/2026 — couche « groupement » commune : la fonction porte désormais un nom général
  // (V2.appliquerPerimetreGroupement) ; V2.applyOpsoPerimeter reste un ALIAS de la même fonction.
  // Réglage `perimetre.source === 'alias'` (Essentiels Pharma) → V2.perimetreParAlias ; sinon le code
  // OPSO ci-dessous, INCHANGÉ (même ordre, mêmes champs).
  V2.appliquerPerimetreGroupement = function () {
    var gr = window.V2_GROUPEMENT;
    if (gr && gr.perimetre && gr.perimetre.source === 'alias') { V2.perimetreParAlias(gr); return; }
    var listing = (typeof OPSO_LISTING_2026 !== 'undefined' && OPSO_LISTING_2026) ? OPSO_LISTING_2026
      : (typeof window !== 'undefined' && window.OPSO_LISTING_2026) ? window.OPSO_LISTING_2026 : null;
    if (!listing || !listing.length) return;
    var norm = function (c) { return String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, ''); };
    var byCip = {}, byName = {};
    (V2.pharmacies || []).forEach(function (p) {
      var c = norm(p.code || p.id); if (c && !byCip[c]) byCip[c] = p;
      var n = (p.name || '').trim().toUpperCase(); if (n && !byName[n]) byName[n] = p;
    });

    // Achats par officine déposés dans opso/STATISTIQUES (opso-stats-data.js)
    var statsRows = (typeof window !== 'undefined' && window.OPSO_STATS_SALES) ? window.OPSO_STATS_SALES : [];
    var statsByCip = {};
    statsRows.forEach(function (r) {
      var c = norm(r.cip); if (!c) return;
      (statsByCip[c] = statsByCip[c] || []).push(r);
    });
    // Mois présents dans les ventes WML : on répartit les achats cumulés des
    // fichiers STATISTIQUES sur TOUS ces mois (1 fichier = cumul de la période),
    // pour que le CA soit juste en vue mois / 3 mois / année.
    var seenK = {}, refMonths = [];
    (V2.sales || []).forEach(function (s) {
      if (s.month && s.year) { var k = s.year * 12 + s.month; if (!seenK[k]) { seenK[k] = 1; refMonths.push({ year: s.year, month: s.month }); } }
    });
    if (!refMonths.length) refMonths = [{ year: V2.AN0, month: 1 }];
    var nMonths = refMonths.length;

    V2.pharmacies = listing.map(function (a) {
      var cip = norm(a.cip || a.code);
      var db = byCip[cip];
      if (!db) {   // fallback par NOM : uniquement si la ville concorde (sinon on rattache un homonyme d'une autre région)
        var dbN = byName[(a.nom || a.name || '').trim().toUpperCase()];
        var vA = (a.ville || '').trim().toUpperCase(), vN = (dbN && dbN.ville || '').trim().toUpperCase();
        if (dbN && vA && vN && vA === vN) db = dbN;
      }
      var hasStats = !!statsByCip[cip];
      return {
        id: db ? db.id : ('LST-' + (cip || (a.nom || a.name || '').trim())),
        name: (db && db.name) || a.nom || a.name || '',
        code: cip || (db && db.code) || '',
        color: (db && db.color) || '#11a63c',
        ville: a.ville || (db && db.ville) || '', cp: a.cp || (db && db.cp) || '',
        tel: a.tel || (db && db.tel) || '', perimetre: a.perimetre || '',
        groupement: 'OPSO SANTE', potentiel: (db && db.potentiel) || 0,
        inDb: !!db || hasStats, hasStats: hasStats,
        debut: a.debut || '',   // « AAAA-MM » : mois d'adhésion (17/11/2026, Will : un achat ne compte pour OPSO qu'à partir de ce mois)
      };
    });

    // Injecte les ventes "stats officine" sur la bonne pharmacie (par CIP)
    var phByCip = {}; V2.pharmacies.forEach(function (p) { var c = norm(p.code); if (c) phByCip[c] = p; });
    // pharmacies ayant déjà des ventes WML → ne PAS ré-injecter leurs stats (sinon CA doublé : les stats sont les mêmes commandes)
    var hasWmlSales = {}; V2.sales.forEach(function (s) { hasWmlSales[String(s.pharmacyId)] = 1; });
    Object.keys(statsByCip).forEach(function (c) {
      var ph = phByCip[c]; if (!ph) return;
      if (hasWmlSales[String(ph.id)]) return;   // déjà des ventes WML → skip (les stats ne servent qu'aux officines absentes de WML)
      statsByCip[c].forEach(function (r) {
        // réparti à parts égales sur chaque mois de la période
        refMonths.forEach(function (m) {
          V2.sales.push({
            id: null, importId: null, pharmacyId: String(ph.id), month: m.month, year: m.year,
            artDesignation: r.artDesignation, artCode: r.artCode, artFamille: null,
            qte: (r.qte || 0) / nMonths, puBrut: r.puBrut || 0, puNet: r.puNet || 0,
            mntNetHt: (r.mntNetHt || 0) / nMonths,
          });
        });
      });
    });

    var ids = {}, debutDe = {};
    V2.pharmacies.forEach(function (p) {
      ids[String(p.id)] = 1;
      var m = /^(\d{4})-(\d{1,2})$/.exec(p.debut || '');
      if (m) debutDe[String(p.id)] = (+m[1]) * 12 + (+m[2]);   // sans début : rien n'est retiré
    });
    V2.sales = (V2.sales || []).filter(function (s) {
      if (!ids[String(s.pharmacyId)]) return false;
      var d = debutDe[String(s.pharmacyId)];
      return !(d && s.year && s.month && s.year * 12 + s.month < d);   // achat d'avant le mois d'adhésion : hors OPSO
    });
  };

  V2.applyOpsoPerimeter = V2.appliquerPerimetreGroupement;

  // ── Périmètre « alias » (Essentiels Pharma, 26/11/2026) ────
  // Pas de listing du groupement : le périmètre = les CIP que la table de départ GRP_DEPART
  // (crm/v2/groupement-alias.js, publique) range sous perimetre.valeur. On ne lit PAS GRP_OVR
  // (liste officielle reçue le 27/11/2026 : 31 adhérents ; GRP_RETIREES, hors GRP_DEPART, écarte Bouchemaine). Clientes = présentes dans V2.pharmacies (WML) ;
  // non clientes = nom/ville/CP/tél lus dans la base nationale publique PHARMA_FR (chargée à la demande).
  // Mise en forme du nom : copie locale de joli() de v2-tournees-essentiels.js (pas d'import croisé).
  function nomJoli(s) {
    return String(s || '').toLowerCase().replace(/(^|\s)l (?=[a-zà-ÿ])/g, '$1l’').replace(/(^|[\s\-'’(])([a-zà-ÿ])/g, function (m, a, b) { return a + b.toUpperCase(); })
      .replace(/\b(De|Du|Des|La|Le|Les|Et|Sur|En|Aux|Au|Sous|L)\b/g, function (m, w) { return w.toLowerCase(); }).replace(/^./, function (c) { return c.toUpperCase(); })
      .replace(/\bSt\b/g, 'Saint').replace(/\bSte\b/g, 'Sainte').replace(/\bPhie\b/g, 'Pharmacie').replace(/l’([a-zà-ÿ])/g, function (m, c) { return 'l’' + c.toUpperCase(); });
  }
  // Complète nom/ville/CP/tél des lignes non clientes encore provisoires (« CIP … ») depuis PHARMA_FR. Renvoie le nombre complété.
  V2.perimetreCompleterNoms = function () {
    var D = window.PHARMA_FR; if (!D || !D.p) return 0;
    var norm = function (c) { return String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, ''); };
    var pf = {};
    D.p.forEach(function (p) { var a = norm(p[13]); if (a) pf[a] = p; var b = norm(p._ann); if (b && !pf[b]) pf[b] = p; });
    var n = 0;
    (V2.pharmacies || []).forEach(function (l) {
      if (!l.nomProvisoire) return;
      var p = pf[norm(l.code)]; if (!p) return;   // introuvable : on garde « CIP … », jamais de nom inventé
      l.name = nomJoli(p[6]) || l.name; l.ville = nomJoli(p[7]); l.cp = p[8] || ''; l.tel = p[9] || '';
      l.nomProvisoire = false; n++;
    });
    return n;
  };
  V2.perimetreParAlias = function (gr) {
    var norm = function (c) { return String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, ''); };
    var dep = window.GRP_DEPART || {}, vu = {}, cips = [];
    Object.keys(dep).forEach(function (k) { if (dep[k] === gr.perimetre.valeur) { var c = norm(k); if (c && !vu[c]) { vu[c] = 1; cips.push(c); } } });
    if (!cips.length) console.warn('[V2] périmètre « alias » : aucune officine pour « ' + gr.perimetre.valeur + ' » (GRP_DEPART absent ?) — périmètre vide');
    var byCip = {};
    (V2.pharmacies || []).forEach(function (p) { var c = norm(p.code || p.id); if (c && !byCip[c]) byCip[c] = p; });
    V2.pharmacies = cips.map(function (cip) {
      var db = byCip[cip];
      return {
        id: db ? db.id : ('LST-' + cip),
        name: db ? db.name : ('CIP ' + cip),
        code: cip,
        color: (db && db.color) || '#11a63c',
        ville: (db && db.ville) || '', cp: (db && db.cp) || '',
        tel: (db && db.tel) || '', perimetre: '',
        groupement: gr.libelle, potentiel: (db && db.potentiel) || 0,
        inDb: !!db, hasStats: false,
        debut: '',
        nomProvisoire: !db   // drapeau : le nom vient de PHARMA_FR dès qu'elle est chargée
      };
    });
    var ids = {}; V2.pharmacies.forEach(function (p) { ids[String(p.id)] = 1; });
    V2.sales = (V2.sales || []).filter(function (s) { return !!ids[String(s.pharmacyId)]; });
    if (V2.pharmacies.some(function (l) { return l.nomProvisoire; })) {
      if (window.PHARMA_FR) V2.perimetreCompleterNoms();
      else if (V2.ensurePharmaFr && !V2._perimPfrAttente) {
        V2._perimPfrAttente = true;
        V2.ensurePharmaFr(function () {
          V2._perimPfrAttente = false;
          if (V2.perimetreCompleterNoms() && V2.render) V2.render();
        });
      }
    }
  };

  // 11/09/2026 (phase 5) — le mappage des officines est à part : l'accueil se
  // dessine dès l'en-tête (WML_OFFICINES), pendant que les 28 tranches de ventes
  // arrivent encore (voir V2.onOfficinesPretes dans v2-app.js). loadData()
  // fait EXACTEMENT le même mappage une fois les ventes complètes.
  V2.mapOfficines = function () {
    var phs = (window.WML_OFFICINES || []).map(function (p) {
      return { id: String(p.id), name: p.name, code: p.code, color: p.color,
               ville: p.ville, cp: p.cp, tel: p.tel,
               groupement: (window.GRP_DEPART && window.GRP_DEPART[String(p.id).replace(/[^0-9]/g, '')]) || (p.groupement && V2.canonGrp ? V2.canonGrp(p.groupement) : p.groupement), potentiel: p.potentiel,   // 30/11/2026 : nom canonique
               lat: (typeof p.lat === 'number' ? p.lat : null), lng: (typeof p.lng === 'number' ? p.lng : null),
               comms: p.comms || [] };
    });
    // Espace Escale : borné ici aussi, pour que l'accueil dessiné AVANT les ventes
    // ne compte jamais une officine Intégral.
    if (window.V2_BRAND && window.V2_BRAND.escale) phs = phs.filter(V2.estOfficineEscale);
    // 26/11/2026 — Essentiels (périmètre « alias ») : jamais les 691 clientes du CRM, même avant les ventes.
    // On ne garde que les clientes dont le CIP est dans le périmètre. JARVIS, Escale et OPSO : rien ne change.
    var gr = window.V2_GROUPEMENT;
    if (gr && gr.perimetre && gr.perimetre.source === 'alias') {
      var nz = function (c) { return String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, ''); }, dp = window.GRP_DEPART || {}, ok = {};
      Object.keys(dp).forEach(function (k) { if (dp[k] === gr.perimetre.valeur) ok[nz(k)] = 1; });
      phs = phs.filter(function (p) { return !!ok[nz(p.code || p.id)]; });
    }
    return phs;
  };

  // ── Périmètre ESCALE PHARMA (crm/v2/index.html?espace=escale) ─────────────────────────────
  // Même mécanique que l'OPSO : V2.pharmacies réduit aux officines suivies par
  // les commerciaux de V2.ESCALE_COMMS, puis V2.sales aux ventes de CES officines
  // faites par CES commerciaux. Hors app Escale : ne touche à rien.
  V2.estOfficineEscale = function (p) {
    return (p && p.comms || []).some(function (c) { return V2.ESCALE_COMMS.indexOf(c) >= 0; });
  };
  V2.applyEscalePerimeter = function () {
    if (!(window.V2_BRAND && window.V2_BRAND.escale)) return;
    V2.pharmacies = (V2.pharmacies || []).filter(V2.estOfficineEscale);
    // 24/09/2026 — l'espace Escale charge désormais TOUS les modules (carte, audit,
    // RDV…), dont plusieurs lisent window.WML_OFFICINES en direct : bornée ici aussi,
    // sinon une officine Intégral y passerait pour une cliente Escale.
    if (window.WML_OFFICINES) window.WML_OFFICINES = window.WML_OFFICINES.filter(V2.estOfficineEscale);
    var ids = {}; V2.pharmacies.forEach(function (p) { ids[String(p.id)] = 1; });
    V2.sales = (V2.sales || []).filter(function (s) {
      // « 0E » = part Escale du reste du réseau (jeu d'un commercial restreint)
      return (ids[String(s.pharmacyId)] || String(s.pharmacyId) === '0E') && (!s.commercial || V2.ESCALE_COMMS.indexOf(s.commercial) >= 0);
    });
  };

  // ── DONNÉES : WML (source de vérité) sinon Supabase ────
  // 20/11/2026 — une app SANS ventes réseau (Phirst : `V2_BRAND.ventes === false`) ne demande
  // aucun fichier de données d'Intégral et ne lit pas les anciennes tables (`sales`…) : rien à
  // charger, rien à attendre. JARVIS, Escale et OPSO n'ont pas ce réglage : inchangés.
  V2.sansVentes = function () { return !!(window.V2_BRAND && window.V2_BRAND.ventes === false); };
  V2.loadData = async function () {
    if (V2.sansVentes()) { V2.pharmacies = []; V2.imports = []; V2.sales = []; V2.donneesSecours = false; V2.ready = true; return; }
    // Source de vérité = fichiers WML (officines + ventes, 5 mois) générés
    // depuis WML_pharmacies + WML_01..05. Chargés en statique avant le boot.
    if (window.WML_OFFICINES && window.WML_SALES) {
      V2.pharmacies = V2.mapOfficines();
      // ── Format compacté (13/08/2026) ────────────────────────────────
      // Les trois colonnes répétées 437 848 fois — code officine, nom du
      // commercial, code produit — ne sont plus écrites en toutes lettres dans
      // le fichier, mais remplacées par un NUMÉRO DE RANG dans trois listes
      // livrées en tête. 27 Mo -> 16,6 Mo au téléchargement, sans qu'un seul
      // chiffre bouge. C'est ce fichier qui figeait le premier écran.
      //
      // ⚠️ ON REDONNE À window.WML_SALES SA FORME D'ORIGINE, ICI ET UNE SEULE
      // FOIS. Deux modules — Audit Marge (v2-audit.js) et Appro (v2-appro.js) —
      // lisent ce tableau EN DIRECT en supposant l'ancien format, à une
      // vingtaine d'endroits. Les corriger un par un, c'était prendre le risque
      // d'en oublier un : le sous-agent gardien-deploiement a mesuré que sans
      // ce décodage, 0 ligne sur 437 848 retrouvait son produit — Audit Marge
      // serait tombé à zéro partout et Appro serait resté vide, SANS la moindre
      // erreur à l'écran. Un défaut silencieux, que personne n'aurait vu venir.
      //
      // Le gain visé était le POIDS DU TÉLÉCHARGEMENT, pas la mémoire : après
      // décodage on occupe exactement ce qu'on occupait avant. Aucune régression.
      var dOff = window.WML_D_OFFICINES, dCom = window.WML_D_COMMERCIAUX, dPro = window.WML_D_PRODUITS;
      // ⚠️ 15/08/2026 — décodage SUR PLACE, et non plus par `.map()`.
      // `.map()` fabriquait un SECOND tableau de 437 848 lignes pendant que le
      // premier était encore en mémoire : le pic doublait, au pire moment, sur
      // l'appareil qui a le moins de mémoire. Une boucle qui réécrit les trois
      // cases concernées donne exactement le même résultat sans rien allouer.
      if (dOff && dCom && dPro && window.WML_SALES.length &&
          typeof window.WML_SALES[0][0] === 'number') {
        var W = window.WML_SALES;
        for (var iw = 0; iw < W.length; iw++) {
          var s = W[iw];
          // rang -1/-2 = total du reste du réseau (jeu d'un commercial) : officine « 0 » (hors
          // Escale) ou « 0E » (part Escale), sans commercial — voir V2.estReste
          s[0] = s[0] < 0 ? (s[0] === -2 ? '0E' : '0') : dOff[s[0]]; s[2] = s[2] < 0 ? '' : dCom[s[2]]; s[3] = dPro[s[3]];
        }
      }
      // format tableau : [pharmacyId, mois, commercial, cip13, qte, puNet, mntNetHt]
      V2.sales = window.WML_SALES.map(V2.decoderVente);
      V2.imports = [];
      V2.applyOpsoPerimeter();
      V2.applyEscalePerimeter();
      V2.donneesSecours = false;   // les vraies données ont pris la place du repli
      V2.ready = true;
      // Corrections manuelles (ex. groupement changé depuis une fiche) — appliquées en arrière-plan.
      // 29/10/2026 — mesuré en production : c'était le seul redessin non demandé de l'écran Documents (0,75 s après son
      // affichage, la grille et ses aperçus repartaient de zéro). Documents n'affiche aucune fiche : il ne se redessine plus ici.
      try { if (V2.profil && V2.profil.applyOverrides) V2.profil.applyOverrides(function () { if (V2.render && !(V2.route && V2.route.name === 'documents')) V2.render(); }); } catch (e) {}
      return;
    }

    // ── Repli sur les anciennes tables Supabase ─────────────────────────────
    // ⚠️ 14/08/2026 — c'est CE repli qui a fait dire à l'app « 22 officines
    // actives » sur l'iPhone de Will, au lieu de 690. Ces tables datent de la
    // V1 : dernier import le 19/05/2026, ventes arrêtées à avril. Et l'API
    // Supabase plafonne une requête à 1 000 lignes (`max_rows`) : les 20 001
    // ventes reviennent tronquées aux 1 000 premières, qui ne touchent que
    // **22 officines**. Le compte affiché correspondait exactement.
    //
    // Rien ne signalait la substitution. On la marque désormais : `V2.donneesSecours`
    // est lu par l'écran, qui doit prévenir plutôt que servir ces chiffres comme
    // s'ils étaient ceux du jour. Des chiffres périmés qu'on croit sont pires
    // que pas de chiffres du tout.
    var c = getSb(); if (!c) return;
    var res = await Promise.all([
      c.from('pharmacies').select('*').order('name'),
      c.from('imports').select('*').order('imported_at', { ascending: false }),
      c.from('sales').select('*'),
    ]);
    var pharmacies = res[0].data || [], imports = res[1].data || [], sales = res[2].data || [];
    V2.pharmacies = pharmacies.map(function (p) { return { id: p.id, name: p.name, code: p.code, color: p.color }; });
    V2.imports = imports.map(function (i) { return { id: i.id, pharmacyId: i.pharmacy_id, month: i.month, year: i.year, filename: i.filename, importedAt: i.imported_at }; });
    V2.sales = sales.map(function (s) {
      return {
        id: s.id, importId: s.import_id, pharmacyId: s.pharmacy_id, month: s.month, year: s.year,
        artDesignation: s.art_designation, artCode: s.art_code, artFamille: s.art_famille || null,
        qte: parseFloat(s.qte) || 0, puBrut: parseFloat(s.pu_brut) || 0,
        puNet: parseFloat(s.pu_net) || 0, mntNetHt: parseFloat(s.mnt_net_ht) || 0,
      };
    });
    // Filtre rôle commercial
    if (V2.user && V2.user.role === 'commercial' && V2.user.pharmacyIds && V2.user.pharmacyIds.length) {
      var allowed = new Set(V2.user.pharmacyIds.map(String));
      V2.sales = V2.sales.filter(function (s) { return allowed.has(String(s.pharmacyId)); });
    }
    V2.applyOpsoPerimeter();
    V2.applyEscalePerimeter();
    V2.donneesSecours = true;
    console.warn('[V2] données de SECOURS (anciennes tables) : ' + V2.pharmacies.length
      + ' officines, ' + V2.sales.length + ' ventes'
      + (sales.length >= 1000 ? ' — TRONQUÉ à 1 000 lignes par l’API' : ''));
    V2.ready = true;
  };

  // ── Chargement lazy des gros fichiers data (.js globaux) ──
  var DATA_FILES = {
    ppht: 'v2/ppht-data.js',            // 393 Ko — sorti d'index.html le 11/09/2026 (perf)
    // 05/11/2026 — âge du tarif des produits NR (publié par le robot prix-a-jour). Petit (29 Ko), sans prix : public.
    tarifage: 'v2/tarif-age-data.js',
    prodstats: 'v2/prod-stats-data.js', // 715 Ko — idem ; lu par 12 modules + applyPPHT
    bench: 'benchmark-data.js',
    establishments: 'establishments-aggregate.js',
    offilog: 'offilog-data.js',
    // 03/09/2026 — nos conditions commerciales Offilog (prix d'achat, écart,
    // taux de marge) ont quitté offilog-data.js, qui part dans un dépôt PUBLIC.
    // 77 Ko, chargé par adresse signée en même temps que le catalogue.
    offilogcond: 'offilog-conditions.js',
    // Les prix B2B des meilleures ventes : même raison, même traitement.
    // L'en-tête du fichier public disait « connecté, prix B2B » — 6 192
    // prix de vente aux pharmacies, téléchargeables sans mot de passe.
    offilogbestprix: 'v2/offilog-best-prix.js',
    // Prix NÉGOCIÉS Pharmazon : conditions d'un TIERS — jamais publiques (§8).
    pharmazonprix: 'v2/pharmazon-prix.js',
    // Tarif d'achat Sagitta (grossiste) par EAN : même raison, même traitement.
    sagittaprix: 'v2/sagitta-prix.js',
    // 18/11/2026 — opportunités Offilog (prix d'achat de concurrents, photo du 17/11) : même raison, même traitement.
    offilogopp: 'v2/offilog-opportunites.js',
    // Catalogue OCP « Les Incontournables » (meilleur net par code 13) : même raison, même traitement.
    ocpprix: 'v2/ocp-prix.js',
    // 12/10/2026 — prix catalogue des laboratoires (tarifs de tiers) : même raison, même traitement.
    offilogprixcat: 'v2/offilog-prix-catalogue.js',
    // 12/10/2026 — prix catalogue SEUL (espace OPSO), sans source ni année : même raison, même traitement.
    offilogcatopso: 'v2/offilog-cat-opso.js',
    // 25/09/2026 — catalogue client Offilog : tarif labo + prix Offilog (v2-offilog-catalogue.js).
    offilogcatalogue: 'v2/offilog-catalogue-prix.js',
    // 16/11/2026 — marques à retirer du catalogue client Offilog (liste privée) : protégé, même traitement. Absente = catalogue fermé.
    offilogexclus: 'v2/offilog-exclus.js',
    // 16/11/2026 — nouveautés du classement (fiches avec prix), déposées chaque lundi par le robot des prix : protégé. Absent = pas de nouveautés.
    offilognouv: 'v2/offilog-nouveautes.js',
    // 10/09/2026 — écran « Ressources concurrents » : catalogues COMPLETS Sagitta
    // (3 exports fusionnés, 2 Mo) et OCP (tous paliers + Marque Conseil, 125 Ko).
    // Conditions de tiers : protégés, jamais côté OPSO. generate_concurrents.py.
    concsagitta: 'v2/concurrents-sagitta-data.js',
    concocp: 'v2/concurrents-ocp-data.js',
    // 11/09/2026 — onglet « Études » du même écran : 827 avantages commerciaux
    // observés (recherche sept. 2026). Décision Will : dataset seul, protégé.
    concetudes: 'v2/concurrents-etudes-data.js',
    // 11/09/2026 — onglet « Cooper » : catalogue préparatoire 2023 (PDF public
    // cooper.fr, 964 références, prix HT). Même traitement que les autres sources.
    conccooper: 'v2/concurrents-cooper-data.js',
    // 12/09/2026 — onglet « Farmaline » : prix publics belges sur les EAN connus + codes FR.
    concfarmaline: 'v2/concurrents-farmaline-data.js',
    // 29/09/2026 — onglets « eTradi » (catalogue OCP juil.-déc. 2026) et « Alliance »
    // (shortlist févr.-avr. 2025) : documents DPGS, même traitement.
    concetradi: 'v2/concurrents-etradi-data.js',
    concalliance: 'v2/concurrents-alliance-data.js',
    concpharmafit: 'v2/concurrents-pharmafit-data.js',
    conccerp: 'v2/concurrents-cerp-data.js',
    concd2p: 'v2/concurrents-d2p-data.js',
    concfaceocp: 'v2/concurrents-face-ocp-data.js',
    concepsilon: 'v2/concurrents-epsilon-data.js',
    concgroupements: 'v2/concurrents-groupements-data.js',
    // Prix PUBLICS E.Leclerc (TTC) et rayons fins Offilog : données publiques.
    leclercpub: 'v2/leclerc-pub-data.js',
    offilogcats: 'v2/offilog-cats-data.js',
    // 29/09/2026 — catalogue COMPLET Offilog (8 498 produits, opso/), pour l'écran
    // OPSO « tout le catalogue » (union avec les meilleures ventes par EAN).
    // Fichier PUBLIC (aucun prix B2B) : vit hors de crm/, chemin relatif à crm/.
    offiloglive: '../opso/offilog-live-data.js',
    // Prix B2B du catalogue complet : conditions Intégral, protégé (Supabase).
    offiloglivprix: 'v2/offilog-live-prix.js',
    // 30/09/2026 — accès de test au site Offilog (identifiant + mot de passe), OPSO seul :
    // réglage PROTÉGÉ, jamais dans le dépôt public (le chemin ici ne sert que de clé).
    opsooffilogacces: 'v2/opso-offilog-acces.js',
    // Prix PUBLICS Pharmacie des Drakkars (TTC), léger — voir generate_drakkars_pub.js.
    drakkarspub: 'v2/drakkars-pub-data.js',
    // 29/10/2026 — prix PUBLICS Farmaline (Belgique, TVA belge), Maxi Parapharmacie et Cap 3000 (TTC) : mêmes fichiers légers.
    farmalinepub: 'v2/farmaline-pub-data.js',
    maxiparapub: 'v2/maxipara-pub-data.js',
    cap3000pub: 'v2/cap3000-pub-data.js',
    // 30/10/2026 — prix PUBLICS Citypharma (boutique en ligne, TTC) : même fichier léger.
    citypharmapub: 'v2/citypharma-pub-data.js',
    // 26/09/2026 — bloc « Le marché » de l'écran Offilog : rang de vente relevé
    // chaque mois (robot ~/offilog-marche/) + repère top vente. Aucun prix : public.
    offilogmarche: 'v2/offilog-marche-data.js',
    // 03/09/2026 — la grande passe « conditions commerciales » : les colonnes
    // sensibles (prix nets, remises, CA) vivent sur Supabase et sont RECOLLÉES
    // en mémoire après connexion. Les fichiers publics gardent l'identité.
    benchcond: 'bench-conditions.js',
    prodstatscond: 'prod-stats-conditions.js',
    pharmafrca: 'pharma-fr-ca.js',
    wmlca: 'wml-officines-ca.js',
    // 14/10/2026 — « Notre marge » par client et par mois (estimation direction), même chemin que wmlca ; protégé
    margeclients: 'marge-clients.js',
    // 14/10/2026 — « Notre marge par produit » (écran Will seul) : UN fichier à la racine du seau, lisible par jarvis_acces_marge_produits() ;
    // PAS dans FICHIERS_VENTES (ce n'est pas un jeu par commercial). Ne jamais le coupler à 'wml' : l'écran le demande lui-même après le contrôle d'accès.
    margeproduits: 'marge-produits.js',
    // 10/11/2026 — écran Tournées (v2-tournees.js) : fichier à la RACINE du seau, nom SANS « connexions-jarvis » : lisible par tout compte connecté hors rôle opso (jarvis_peut_lire_protege, dernière branche). Demandé par l'écran lui-même, jamais au démarrage.
    tournees: 'tournees-etablissements.js',
    // 01/12/2026 — horaires d'ouverture des officines des tournées (écran Tournées, bloc « Sur la route ») : fichier PRIVÉ à la RACINE du seau, même droit que `tournees`. Demandé par l'écran lui-même à l'ouverture d'un tableau de bord, jamais au démarrage.
    horaires: 'horaires-officines.js',
    // 23/10/2026 — ventes par ÉTABLISSEMENT (France / export) depuis janvier : chiffres par établissement, protégés. Demandées à l'ouverture
    // du panneau produit en vue interne (V2.loadFiles(['etabventes']) dans v2-comptoir.js), jamais au démarrage, jamais en vue pharmacien.
    etabventes: 'v2/etab-ventes-data.js',
    // 05/10/2026 — totaux par groupement du jeu d'un commercial restreint (v2-pharma.js, agregatGroupement)
    grpagregats: 'grp-agregats.js',
    biosimcomplet: 'biosimilaires-complet.js',
    // 28/09/2026 — la SEGMENTATION commerciale (Client A/B/C) a quitté
    // pharma-fr-data.js : sur un dépôt PUBLIC, elle disait qui sont nos clients
    // et à quel palier. 32 Ko, recollée par id dans fusionsProtegees().
    pharmafrseg: 'pharma-fr-seg.js',
    // 28/09/2026 — le COMMERCIAL AFFECTÉ (indice 5 de chaque point) : 604
    // officines nommées avec le prénom de qui les suit. Sur un dépôt public,
    // c'est notre couverture terrain lisible département par département.
    pharmafrcomm: 'pharma-fr-comm.js',
    // 01/12/2026 — les MAILS et les téléphones enrichis des officines de France ont quitté pharma-fr-data.js (dépôt public) : table protégée {n, m:{id:[tel, mail]}}, recollée dans fusionsProtegees().
    pharmafrcontacts: 'pharma-fr-contacts.js',
    // 14/10/2026 — secteurs ajoutés (UGA -> commercial) : donnée de couverture terrain, protégée comme le commercial affecté.
    secteursajoutes: 'secteurs-ajoutes.js',
    // 28/09/2026 — les 154 prix nets IP des 8 offres marketing officielles.
    mktipprix: 'mkt-ip-prix.js',
    mktnr: 'v2/mkt-nr-data.js',
    // Achats par officine OPSO (prix nets facturés + CA) : protégé.
    opsostats: 'opso-stats-data.js',
    // 30/09/2026 — liste des 129 adhérents OPSO (titulaire, e-mail, tél.) : sortie du dépôt public.
    opsolisting: 'opso-listing-2026.js',
    // 19/11/2026 — plan du contrat 2027 (écran Prévision, comptes de V2.PLAN_OPSO_ACCES seulement) : fichier protégé, jamais dans le dépôt.
    opsoprevision: 'opso-prevision-2027-data.js',
    // potentiel commercial + CA par pharmacie (fiches clients)
    clientscond: 'clients-cond.js',
    // 10/09/2026 — base clients (export « clients actifs ») : tel, mail, contact,
    // logiciel, enseigne, commercial. Notre liste de clients → protégé.
    clientsactifs: 'v2/clients-actifs.js',
    // 11/10/2026 — règle de marge PRIVÉE du Pilotage (montant, libellés, liste de produits) :
    // protégé, 6 Ko, chargé avec les ventes (v2-pilotage.js, reglePrivee).
    margeprive: 'v2/marge-regles-prive.js',
    drakkars: 'drakkars-data.js',
    cap3000: 'cap3000-data.js',
    sagitta: 'sagitta-shortlist-data.js',
    clients: 'clients-data.js',
    // 01/12/2026 — compléments d'annuaire (mails et tél. retrouvés) et fiches des groupements : protégés, chargés par le chargeur protégé (jamais côté groupement).
    mailscomplement: 'v2/mails-complement-data.js',
    grpprospects: 'groupements-data.js',
    // 01/12/2026 (étape 3) — annuaire des groupements (GRP_INFO : site, description, mails et téléphones de contact) : protégé, jamais côté groupement.
    grpinfo: 'v2/groupement-info.js',
    // wml (27 Mo : officines + ventes réseau) — chargé À LA DEMANDE au 1er rendu,
    // plus au boot (sortait 27 Mo du chargement initial = écran blanc figé 30 s).
    // ⚠️ dans crm/v2/, pas crm/ → chemin préfixé v2/ (base loadFiles = '../').
    wml: 'v2/wml-officines-data.js',
    // Les logos de groupements (3,6 Mo d'images) ont quitte le fichier de
    // ventes le 15/08/2026 : charges a la demande par le premier ecran qui
    // en affiche, jamais au demarrage.
    grplogos: 'v2/grp-logos-wml.js',
    // Le catalogue Intégral EN ENTIER (16 305 références, 1,3 Mo). Il ne sert
    // qu'à l'onglet « Catalogue » de l'écran Produits : chargé à l'ouverture de
    // cet onglet, jamais au démarrage (règle de poids, ROBOT.md §11.6).
    catcomplet: 'v2/catalogue-complet-data.js',
    // Catalogue du groupe (7 établissements, remboursables et NR mêlés, sans Offilog) : 2 Mo,
    // chargé à la demande par la création de fiche Marketing, jamais au démarrage.
    // Du rangement, le tarif PPHT et des états de stock : aucun prix d'achat.
    catgroupe: 'v2/catalogue-groupe-data.js',
    // Rayon lisible par CIP (47 rayons, 11 817 CIP) : sert au sélecteur de
    // produits de l'éditeur marketing, chargé avec le catalogue complet.
    // Du rangement, pas du tarif : public.
    mktrayons: 'v2/mkt-rayons-data.js',
    // 23/09/2026 — adresse, tel, fax, SIREN, date d'ouverture pour 17 967/19 770
    // officines (FINESS du jour, data.gouv.fr, gratuit). AUCUNE donnée interne
    // (commercial, grossiste, CA, potentiel) : fichier PUBLIC, 1,5 Mo → chargé
    // à l'ouverture d'une fiche (client ou prospect), jamais au démarrage.
    officinesinfos: 'v2/officines-infos-data.js',
    // 26/11/2026 — « Ma carte » (La carte, v2-carte-secteur.js) : contours simplifiés des UGA (800 Ko, public : code, nom et contour, AUCUNE donnée
    // commerciale ; fabriqué par scripts/fabriquer_uga_contours.py). Chargé à l'ouverture de « Mon secteur », jamais au démarrage.
    ugacontours: 'v2/uga-contours-data.js',
  };

  // ── Les fichiers de données reviennent dans le dépôt (15/08/2026) ────
  // Le 13/08, `wml-officines-data.js`, `establishments-aggregate.js` et
  // `sagitta-shortlist-data.js` sont partis dans un espace Supabase fermé,
  // chargés par adresse signée. Intention correcte, effet non mesuré : ces
  // fichiers étaient servis par le service worker et RESTAIENT sur l'appareil.
  // En les déplaçant, l'app s'est mise à retélécharger 17 Mo À CHAQUE
  // OUVERTURE. Sur l'iPhone de Will, ça ne passait pas : app inutilisable
  // deux jours, et — avant qu'on s'en aperçoive — de FAUX chiffres affichés.
  //
  // Will a tranché le 15/08 en connaissance de cause (« oui refait comme
  // avant ») : les fichiers reviennent dans le dépôt et repassent par le
  // service worker, comme tous les autres. `PROTEGES` reste, VIDE, parce que
  // tout le mécanisme de garde autour (témoin de chargement, signalement des
  // échecs) sert encore et ne dépend pas de Supabase.
  //
  // ⚠️ NE PAS reprotéger ces fichiers sans traiter d'abord leur POIDS :
  // 13,4 Mo de ventes sur une seule ligne + 3,6 Mo de logos en base64 logés
  // dans le fichier de ventes. Reprotéger sans découper referait la panne.
  // ⚠️ N'y remettre QUE des fichiers légers. Une adresse signée n'est pas mise
  // en cache par le service worker : le fichier repart à chaque ouverture.
  // C'est ce qui avait rendu l'app inutilisable en août avec 17 Mo. 77 Ko, oui.
  var PROTEGES = {
    offilogcond: 'offilog-conditions.js',
    offilogbestprix: 'offilog-best-prix.js',
    pharmazonprix: 'pharmazon-prix.js',
    sagittaprix: 'sagitta-prix.js',
    offilogopp: 'offilog-opportunites.js',
    ocpprix: 'ocp-prix.js',
    offilogprixcat: 'offilog-prix-catalogue.js',
    offilogcatopso: 'offilog-cat-opso.js',
    offilogcatalogue: 'offilog-catalogue-prix.js',
    offilogexclus: 'offilog-exclus.js',
    offilognouv: 'offilog-nouveautes.js',
    concsagitta: 'concurrents-sagitta-data.js',
    concocp: 'concurrents-ocp-data.js',
    concetudes: 'concurrents-etudes-data.js',
    conccooper: 'concurrents-cooper-data.js',
    concfarmaline: 'concurrents-farmaline-data.js',
    concetradi: 'concurrents-etradi-data.js',
    concalliance: 'concurrents-alliance-data.js',
    concpharmafit: 'concurrents-pharmafit-data.js',
    conccerp: 'concurrents-cerp-data.js',
    concd2p: 'concurrents-d2p-data.js',
    concfaceocp: 'concurrents-face-ocp-data.js',
    concepsilon: 'concurrents-epsilon-data.js',
    concgroupements: 'concurrents-groupements-data.js',
    // 29/09/2026 — prix B2B du catalogue Offilog complet (id: prix), conditions
    // Intégral : protégé, comme offilogbestprix.
    offiloglivprix: 'offilog-live-prix.js',
    // La grande passe du 03/09/2026. Le POIDS, cause de la panne du 15/08,
    // est traité par le rangement local (texteProtege) : téléchargé une fois
    // par version, servi depuis l'appareil ensuite.
    benchcond: 'bench-conditions.js',
    prodstatscond: 'prod-stats-conditions.js',
    pharmafrca: 'pharma-fr-ca.js',
    wmlca: 'wml-officines-ca.js',
    // 14/10/2026 — « Notre marge » par client et par mois (estimation direction), même chemin que wmlca ; protégé
    margeclients: 'marge-clients.js',
    // 14/10/2026 — « Notre marge par produit » (écran Will seul) : UN fichier à la racine du seau, lisible par jarvis_acces_marge_produits() ;
    // PAS dans FICHIERS_VENTES (ce n'est pas un jeu par commercial). Ne jamais le coupler à 'wml' : l'écran le demande lui-même après le contrôle d'accès.
    margeproduits: 'marge-produits.js',
    // 10/11/2026 — écran Tournées (v2-tournees.js) : fichier à la RACINE du seau, nom SANS « connexions-jarvis » : lisible par tout compte connecté hors rôle opso (jarvis_peut_lire_protege, dernière branche). Demandé par l'écran lui-même, jamais au démarrage.
    tournees: 'tournees-etablissements.js',
    // 01/12/2026 — horaires d'ouverture des officines des tournées (écran Tournées, bloc « Sur la route ») : fichier PRIVÉ à la RACINE du seau, même droit que `tournees`. Demandé par l'écran lui-même à l'ouverture d'un tableau de bord, jamais au démarrage.
    horaires: 'horaires-officines.js',
    // 23/10/2026 — ventes par ÉTABLISSEMENT (France / export) depuis janvier : chiffres par établissement, protégés. Demandées à l'ouverture
    // du panneau produit en vue interne (V2.loadFiles(['etabventes']) dans v2-comptoir.js), jamais au démarrage, jamais en vue pharmacien.
    etabventes: 'etab-ventes-data.js',
    // 05/10/2026 — totaux par groupement du jeu d'un commercial restreint (v2-pharma.js, agregatGroupement)
    grpagregats: 'grp-agregats.js',
    biosimcomplet: 'biosimilaires-complet.js',
    pharmafrseg: 'pharma-fr-seg.js',
    pharmafrcomm: 'pharma-fr-comm.js',
    pharmafrcontacts: 'pharma-fr-contacts.js',
    secteursajoutes: 'secteurs-ajoutes.js',
    mktipprix: 'mkt-ip-prix.js',
    mktnr: 'mkt-nr-data.js',
    opsostats: 'opso-stats-data.js',
    establishments: 'establishments-aggregate.js',
    sagitta: 'sagitta-shortlist-data.js',
    clientscond: 'clients-cond.js',
    clientsactifs: 'clients-actifs.js',
    // 01/12/2026 — base clients saisie (clients-data.js), compléments d'annuaire, fiches des groupements : sortis du dépôt public.
    clients: 'clients-data.js',
    mailscomplement: 'mails-complement-data.js',
    grpprospects: 'groupements-data.js',
    grpinfo: 'groupement-info.js',   // 01/12/2026 (étape 3) : GRP_INFO, racine du seau
    margeprive: 'marge-regles-prive.js',
    // 30/09/2026 — réglage du suivi de rémunération OPSO (confidentiel) : chargé par opso/v2 seul.
    opsocontrat: 'opso-contrat-data.js',
    // 30/09/2026 — accès de test Offilog affiché sur l'écran Offilog d'OPSO (window.OPSO_OFFILOG_ACCES).
    opsooffilogacces: 'opso-offilog-acces.js',
    // 30/09/2026 — liste des 129 adhérents OPSO : lisible par les comptes de l'espace OPSO seuls.
    opsolisting: 'opso-listing-2026.js',
    // 19/11/2026 — plan du contrat 2027 : lisible par jarvis_acces_plan_opso() seul (comptes de V2.PLAN_OPSO_ACCES), chargé à l'ouverture de l'écran Prévision.
    opsoprevision: 'opso-prevision-2027-data.js'
  };
  // 30/09/2026 — espace OPSO : versions réduites (prix IP sans nos ventes nationales ; CIP
  // Sagitta sans prix). Ce sont les seules que le rôle opso peut lire (jarvis_peut_lire_protege).
  if (V2.conditionsCachees()) { PROTEGES.benchcond = 'opso-bench-conditions.js'; PROTEGES.sagitta = 'opso-sagitta-cip.js'; }
  var SEAU_PROTEGE = 'donnees-protegees';   // sert encore aux DOCUMENTS privés

  // Fichiers protégés dont l'adresse a été refusée pour de bon. Lu par l'écran
  // pour PRÉVENIR au lieu d'afficher des zéros. Vidé dès qu'un essai réussit.
  // (créé plus haut par la garde des .json : ne pas l'écraser)
  V2.protegeEchec = V2.protegeEchec || {};
  V2.donneesProtegeesKO = function () { return Object.keys(V2.protegeEchec); };

  function attendre(ms) {
    return new Promise(function (r) { setTimeout(r, ms); });
  }

  // ── Adresse signée d'un fichier protégé ─────────────────────────────────
  // ⚠️ 14/08/2026 — Will : « ya plus aucune données sur jarvis ». Cette fonction
  // ne réessayait RIEN et avalait toute erreur (`.catch(-> null)`). Un seul
  // refus — jeton pas encore renouvelé au réveil de l'app installée, réseau
  // absent une seconde sur l'iPhone, rotation du jeton côté Supabase — et le
  // fichier ne se chargeait jamais, SANS message. L'app s'affichait entière et
  // vide. Depuis le 13/08 ces fichiers portent TOUS les chiffres (officines, CA,
  // pilotage) : un échec silencieux ici, c'est une app sans données.
  //
  // Trois essais, avec renouvellement FORCÉ de la session entre chaque : la
  // cause la plus fréquente est un jeton expiré que le client n'a pas encore
  // rafraîchi. Si les trois échouent, on le NOTE — l'appelant doit le dire.
  function adresseProtegee(cle, essai) {
    essai = essai || 1;
    var c = (V2.sb && V2.sb()) || null;
    if (!c || !c.storage) return Promise.resolve(null);

    function echouer() {
      if (essai >= 3) {
        V2.protegeEchec[cle] = true;
        console.warn('[V2] adresse protégée refusée pour ' + cle + ' après 3 essais');
        return Promise.resolve(null);
      }
      // Renouvellement forcé : sans ça, les 3 essais échouent pour la MÊME
      // raison et la répétition ne sert à rien.
      return rafraichirSession(c)
        .then(function () { return attendre(essai * 400); })
        .then(function () { return adresseProtegee(cle, essai + 1); });
    }

    try {
      // `cle` est une clé de PROTEGES, ou directement un nom de fichier du
      // seau (les tranches de ventes n'ont pas d'entrée une par une).
      return c.storage.from(SEAU_PROTEGE).createSignedUrl(PROTEGES[cle] || cle, 3600)
        .then(function (r) {
          var url = (r && r.data && r.data.signedUrl) || null;
          if (!url) return echouer();
          delete V2.protegeEchec[cle];
          return url;
        })
        .catch(echouer);
    } catch (e) { return echouer(); }
  }

  // ── Rangement local des fichiers protégés ───────────────────────────────
  // ⚠️ C'est LA pièce qui manquait le 15/08/2026. Une adresse signée change à
  // chaque fois : le service worker ne peut pas la mettre en cache, et l'app
  // retéléchargeait 17 Mo à CHAQUE ouverture — inutilisable sur l'iPhone de
  // Will, d'où le retour de tout dans le dépôt public. Ici, le TEXTE du
  // fichier est rangé sous une clé FIXE (son nom + la version des données) :
  // téléchargé une fois par version, servi depuis l'appareil ensuite. Si le
  // rangement est vidé par le navigateur, on retélécharge — jamais pire
  // qu'avant. Et si Supabase est injoignable mais que le rangement a la
  // version, l'app marche quand même.
  var CACHE_PROTEGE = 'v2-protege-';   // + version des données (V), voir loadFiles

  // 11/09/2026 — les tranches de ventes ont leur propre tiroir (CACHE_VENTES,
  // versionné par l'empreinte des tranches) : chaque famille ne nettoie que la
  // sienne, sinon les prix Offilog/Sagitta effaceraient les ventes et inversement.
  var CACHE_VENTES = CACHE_PROTEGE + 'ventes-';
  function nettoyerVieuxRangements(courant) {
    var ventes = courant.indexOf(CACHE_VENTES) === 0;
    try {
      caches.keys().then(function (ks) {
        ks.forEach(function (k) {
          // 28/10/2026 — le rangement des lectures (hors ligne, v2-hors-ligne.js) n'est pas
          // une version de fichiers protégés : il les effaçait juste après leur rangement.
          if (k.indexOf(CACHE_PROTEGE) === 0 && k !== courant && k !== 'v2-protege-lectures' &&
              (k.indexOf(CACHE_VENTES) === 0) === ventes) caches.delete(k);
        });
      });
    } catch (e) {}
  }

  // 30/09/2026 — Supabase coupé ce jour-là (quota de trafic sortant dépassé).
  // Ces fichiers étaient rangés sous le jeton V, changé 118 fois en septembre,
  // et le service worker vidait leur tiroir à chaque mise en ligne (290 en
  // septembre) : chaque appareil retéléchargeait ~12 Mo après chaque commit.
  // Désormais, comme les ventes : rangés sous l'EMPREINTE du fichier dans le
  // seau (eTag, lue en UNE liste par dossier et par session), dans un tiroir
  // que le service worker épargne. Empreinte illisible : repli sur le jeton.
  var CACHE_EMPREINTES = CACHE_PROTEGE + 'empreintes';
  // 27/11/2026 (soir) — l'empreinte se lit FICHIER PAR FICHIER (`info`), plus par une liste du dossier.
  // Mesuré dans le Safari de Will avec sa session : la liste du seau (racine comme ventes/…) échouait au bout
  // de 32 s (544 « DatabaseTimeout ») depuis le dépôt de 11 793 etudes-enrichies/ (25 242 fichiers dans le seau,
  // la liste relit les droits de chacun) ; ratée, elle était relancée par le fichier suivant : ~63 s avant
  // le classement des Tournées. `info` d'un fichier : 0,1 s (10 en parallèle : 0,45 s), même empreinte que
  // la liste (md5 du fichier), donc les copies déjà rangées sur les appareils restent bonnes.
  // Au-delà de DELAI_EMPREINTE, repli sur le jeton de version, comme quand la liste ratait.
  var DELAI_EMPREINTE = 4000;
  var _empreintes = {};
  function empreinteProtegee(fichier) {
    var c = (V2.sb && V2.sb()) || null;
    if (!c || !c.storage) return Promise.resolve(null);
    if (_empreintes[fichier]) return _empreintes[fichier];
    var b = c.storage.from(SEAU_PROTEGE);
    if (!b || typeof b.info !== 'function') return Promise.resolve(null);
    var p = new Promise(function (resolve) {
      var fini = false;
      function rendre(e) {
        if (fini) return; fini = true; clearTimeout(minuteur);
        if (!e) delete _empreintes[fichier];   // réessayé à la prochaine demande de ce fichier
        resolve(e ? String(e).replace(/[^\w-]/g, '') : null);
      }
      var minuteur = setTimeout(function () { rendre(null); }, DELAI_EMPREINTE);
      try {
        b.info(fichier).then(function (r) {
          var d = r && r.data;
          rendre(d && (d.etag || d.eTag || (d.metadata && d.metadata.eTag)) || null);
        }, function () { rendre(null); });
      } catch (e) { rendre(null); }
    });
    _empreintes[fichier] = p;
    return p;
  }

  // Rend le TEXTE du fichier protégé `fichier` (nom dans le seau), par le
  // rangement local d'abord, par adresse signée sinon. cb(texte) / ko().
  function texteProtege(fichier, version, cb, ko) {
    fichier = V2.cheminVentes(fichier);
    empreinteProtegee(fichier).then(function (e) {
      texteProtegeRange(fichier, e ? 'e' + e : 'v' + version, cb, ko);
    });
  }
  function texteProtegeRange(fichier, version, cb, ko) {
    var nomCache = CACHE_EMPREINTES;
    var base = 'https://protege.local/' + fichier + '?v=';   // « ? » et non « # » : le rangement ignore ce qui suit un #
    var cle = base + version;   // clé synthétique STABLE tant que le fichier ne change pas
    function oublierAnciennes(c) {
      try {
        c.keys().then(function (ks) {
          ks.forEach(function (r) { if (r.url.indexOf(base) === 0 && r.url !== cle) c.delete(r); });
        });
      } catch (e) {}
    }
    function telecharger(c) {
      adresseProtegee(fichier).then(function (url) {
        if (!url) { ko(); return; }
        fetch(url).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }).then(function (t) {
          if (!t || t.length < 10) throw new Error('réponse vide');
          try { if (c) c.put(cle, new Response(t, { headers: { 'Content-Type': 'text/javascript' } })).then(function () { oublierAnciennes(c); }); } catch (e) {}
          cb(t);
        }).catch(function () { ko(); });
      });
    }
    // 28/10/2026 — sans réseau, l'empreinte n'a pas pu être lue (la clé ne correspond
    // plus) : on sert la dernière copie rangée de ce fichier, quelle que soit sa version.
    function repli(c, sinon) {
      if (!c) { sinon(); return; }
      c.keys().then(function (ks) {
        var r = null;
        ks.forEach(function (q) { if (q.url.indexOf(base) === 0) r = q; });
        if (!r) { sinon(); return; }
        c.match(r).then(function (h) { return h ? h.text() : ''; }).then(function (t) {
          if (t && t.length >= 10) cb(t); else sinon();
        }, sinon);
      }, sinon);
    }
    var horsLigne = !!(V2.hl && V2.hl.sansReseau());
    try {
      caches.open(nomCache).then(function (c) {
        nettoyerVieuxRangements(nomCache);
        var manque = horsLigne ? function () { repli(c, function () { telecharger(c); }); } : function () { telecharger(c); };
        c.match(cle).then(function (hit) {
          if (hit) { hit.text().then(cb, manque); return; }
          manque();
        }, manque);
      }, function () { telecharger(null); });
    } catch (e) { telecharger(null); }
  }

  // ── Adresses signées EN LOT (11/09/2026, perf, phase 3) ──────────────────
  // Même contrat qu'adresseProtegee (3 essais, session renouvelée entre deux),
  // mais UNE requête pour toute la liste : les 28 tranches de ventes coûtaient
  // 28 signatures à ~130 ms chacune, l'une après l'autre. Rend un tableau
  // d'adresses (null pour un fichier refusé), dans l'ordre demandé.
  function adressesProtegees(fichiers, essai) {
    essai = essai || 1;
    var c = (V2.sb && V2.sb()) || null;
    var vide = fichiers.map(function () { return null; });
    if (!c || !c.storage || !fichiers.length) return Promise.resolve(vide);
    function echouer() {
      if (essai >= 3) {
        fichiers.forEach(function (f) { V2.protegeEchec[f] = true; });
        console.warn('[V2] adresses protégées refusées pour ' + fichiers.length + ' fichier(s) après 3 essais');
        return Promise.resolve(vide);
      }
      return rafraichirSession(c)
        .then(function () { return attendre(essai * 400); })
        .then(function () { return adressesProtegees(fichiers, essai + 1); });
    }
    try {
      return c.storage.from(SEAU_PROTEGE).createSignedUrls(fichiers, 3600)
        .then(function (r) {
          var l = (r && r.data) || null;
          if (!l || !l.length) return echouer();
          var parChemin = {};
          l.forEach(function (x) { if (x && (x.signedUrl || x.signedURL)) parChemin[x.path] = x.signedUrl || x.signedURL; });
          var urls = fichiers.map(function (f) { return parChemin[f] || null; });
          // Un seul refus dans le lot = on refait le lot entier (même cause
          // probable : jeton pas encore renouvelé).
          if (urls.some(function (u) { return !u; })) return echouer();
          fichiers.forEach(function (f) { delete V2.protegeEchec[f]; });
          return urls;
        })
        .catch(echouer);
    } catch (e) { return echouer(); }
  }

  // Rend, DANS L'ORDRE, les textes des fichiers protégés `fichiers` :
  // rangement local d'abord (lu pour tous d'un coup), UNE signature pour tout
  // ce qui manque, puis au plus `enVol` téléchargements à la fois. Chaque texte
  // est remis par onTexte(texte, suite) : le suivant n'est remis qu'après
  // l'appel de suite(), donc jamais plus de `enVol` + 1 textes en mémoire —
  // c'est la garde contre la panne mémoire du 13/08 (iPhone). ko(nom) sinon.
  function textesProteges(fichiers, version, enVol, onTexte, ko) {
    fichiers = fichiers.map(V2.cheminVentes);
    var nomCache = CACHE_PROTEGE + version;
    var cle = function (f) { return 'https://protege.local/' + f; };
    var n = fichiers.length, textes = {}, urls = null, cache = null;
    var prochainRemis = 0, prochainLance = 0, remiseEnCours = false, fini = false;
    // 18/09/2026 — si une tranche est EN COURS d'exécution au moment de l'échec,
    // on attend qu'elle ait fini avant de prévenir : sinon un nouvel essai lancé
    // aussitôt la voyait s'ajouter à ses propres ventes (comptée deux fois —
    // vu au banc sous WebKit, une passe sur quatre).
    var echecEnAttente = null;
    function rater(nom) {
      if (fini) return; fini = true;
      if (remiseEnCours) { echecEnAttente = nom; return; }
      ko(nom);
    }
    function remettre() {
      if (fini || remiseEnCours || prochainRemis >= n) return;
      var t = textes[prochainRemis];
      if (t === undefined) return;
      delete textes[prochainRemis];
      remiseEnCours = true;
      var i = prochainRemis++;
      onTexte(t, function () {
        remiseEnCours = false;
        if (echecEnAttente !== null) { var ne = echecEnAttente; echecEnAttente = null; ko(ne); return; }
        if (prochainRemis >= n) { fini = true; return; }
        lancer(); remettre();
      });
    }
    // 20/10/2026 — requête de secours. Mesure : au premier lancement d'un téléphone neuf, UNE tranche
    // (la 7e sur 45) est restée sans réponse ~100 s ; les tranches s'exécutant dans l'ordre, elle a
    // retenu toutes les suivantes (111 s au total, dont ~100 s d'attente sur elle seule). Si la
    // tranche n'est pas arrivée au bout de 12 s, on lance UNE seconde requête sur la même adresse :
    // la première réponse valide gagne, l'autre est ignorée (et annulée). La tranche n'échoue que si
    // les DEUX ont échoué (ou l'unique, si aucune relance n'a eu lieu). Pas de relance d'une relance.
    // ⚠️ textes[i] n'est posé qu'UNE fois (drapeau `pose`) : deux dépôts feraient compter les ventes
    // deux fois (piège du 18/09 ci-dessus).
    var DELAI_SECOURS = 12000;
    function telecharger(i) {
      var f = fichiers[i];
      var pose = false, relance = false, echecs = 0, minuteur = null, ctrls = [];
      function stop() { if (minuteur) { clearTimeout(minuteur); minuteur = null; } }
      function annuler(sauf) { ctrls.forEach(function (c, k) { if (k !== sauf && c) { try { c.abort(); } catch (e) {} } }); }
      function lancerRequete(k) {
        var ctrl = null; try { ctrl = new AbortController(); } catch (e) {}
        ctrls[k] = ctrl;
        fetch(urls[i], ctrl ? { signal: ctrl.signal } : undefined).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        }).then(function (t) {
          if (!t || t.length < 10) throw new Error('réponse vide');
          if (pose || fini) return;
          pose = true; stop(); annuler(k);
          try { if (cache) cache.put(cle(f), new Response(t, { headers: { 'Content-Type': 'text/javascript' } })); } catch (e) {}
          textes[i] = t; remettre();
        }).catch(function () {
          if (pose) return;
          echecs++;
          if (!relance) { stop(); rater(f); return; }      // aucune relance lancée : l'unique requête a échoué
          if (echecs >= 2) rater(f);                        // les deux ont échoué
        });
      }
      lancerRequete(0);
      minuteur = setTimeout(function () {
        minuteur = null;
        if (pose || fini || echecs) return;
        relance = true; lancerRequete(1);
      }, DELAI_SECOURS);
    }
    // Lance les téléchargements manquants, sans dépasser `enVol` en vol.
    function lancer() {
      while (!fini && prochainLance < n && prochainLance - prochainRemis < enVol) {
        var i = prochainLance++;
        if (textes[i] !== undefined) continue;      // déjà dans le rangement local
        if (!urls || !urls[i]) { rater(fichiers[i]); return; }
        telecharger(i);
      }
    }
    function demarrer(hits) {
      var manquants = [];
      fichiers.forEach(function (f, i) { if (hits[i] !== undefined) textes[i] = hits[i]; else manquants.push(i); });
      if (!manquants.length) { urls = []; lancer(); remettre(); return; }
      adressesProtegees(manquants.map(function (i) { return fichiers[i]; })).then(function (l) {
        urls = [];
        manquants.forEach(function (i, j) { urls[i] = l[j]; });
        lancer(); remettre();
      });
    }
    function lireRangement(c) {
      cache = c;
      if (!c) { demarrer([]); return; }
      Promise.all(fichiers.map(function (f) {
        return c.match(cle(f)).then(function (hit) { return hit ? hit.text() : undefined; })
          .catch(function () { return undefined; });
      })).then(demarrer, function () { demarrer([]); });
    }
    try {
      caches.open(nomCache).then(function (c) { nettoyerVieuxRangements(nomCache); lireRangement(c); },
                                 function () { lireRangement(null); });
    } catch (e) { lireRangement(null); }
  }

  // Exécute un texte de fichier de données comme un VRAI <script> classique
  // (adresse blob) : un `const X` y crée la même liaison globale qu'un script
  // ordinaire — bridge() la recopie ensuite sur window, comme d'habitude.
  function poserTexte(texte, onload) {
    var u = URL.createObjectURL(new Blob([texte], { type: 'text/javascript' }));
    var sc = document.createElement('script');
    sc.src = u; sc.async = false;
    sc.onload = function () { URL.revokeObjectURL(u); onload(true); };
    sc.onerror = function () { URL.revokeObjectURL(u); onload(false); };
    document.head.appendChild(sc);
  }

  // 10/09/2026 — carte-detail.js (CA mensuel par officine, top produits) est
  // protégé comme les tranches de ventes : plus dans le dépôt public, chargé à
  // la demande par la fiche de la carte (v2-carte.js), avec le rangement local.
  V2.chargerScriptProtege = function (nom, cb) {
    if (!V2._dossierVentesConnu) { V2._dossierVentesPret.then(function () { V2.chargerScriptProtege(nom, cb); }); return; }
    texteProtege(nom, V2.versionDonnees || '', function (texte) { poserTexte(texte, cb); },
                 function () { console.warn('[V2] fichier protégé manquant : ' + nom); cb(false); });
  };

  // 01/12/2026 — lit le TEXTE d'un fichier du seau (points.json de la carte des groupements) : même chemin que les scripts
  // protégés (rangement local d'abord, adresse signée sinon), sans l'exécuter. cb(texte) ; ko() si refusé ou introuvable.
  V2.lireTexteProtege = function (nom, cb, ko) {
    texteProtege(nom, V2.versionDonnees || '', cb, ko || function () {});
  };

  // 27/11/2026 — étude de zone enrichie (etudes-enrichies/<version>/<finess>.json.gz) : des OCTETS compressés, pas un script.
  // Le dossier est daté et ses fichiers ne sont jamais remplacés : la copie rangée sur l'appareil se garde sous le seul nom
  // du fichier (même tiroir que les autres fichiers protégés). cb(ArrayBuffer), ou cb(null) si le fichier manque ou est refusé :
  // l'appelant affiche alors l'ancienne étude. Un fichier absent n'est PAS une panne des données protégées : il ne reste pas
  // noté dans V2.protegeEchec (qui fait prévenir l'écran).
  // 28/11/2026 — exception : les fichiers de la version 2026-11-27 ont été remplacés sur place (sources sans chemin de fichier
  // interne, choix de Will du 27/11). Nouveau nom de copie (r2) : chaque appareil reprend une fois l'étude déjà ouverte ;
  // l'ancienne copie est effacée au passage. Tout futur remplacement sur place devra changer ce suffixe.
  // 28/11/2026, 6 h — r3 : correctifs de vérité (transfert, synthèse, périmètres, PDA sans accueil de jour ni EHPAD à pharmacie
  // interne, transmission), même version remplacée sur place ; les copies r2 et plus anciennes sont effacées au passage.
  V2.binaireProtege = function (fichier, cb) {
    var cle = 'https://protege.local/' + fichier + '?v=fige-r7';   // 01/12 soir : 34 études retenues refaites + 47 (centre de santé fermé) redéposées sur place ; fige-r6 = 01/12, version 2026-12-01 ; fige-r5 = 28/11 soir
    try { caches.open(CACHE_EMPREINTES).then(function (c) { ['fige', 'fige-r2', 'fige-r3', 'fige-r4', 'fige-r5', 'fige-r6'].forEach(function (v) { c.delete('https://protege.local/' + fichier + '?v=' + v); }); }, function () {}); } catch (e) {}
    function rien() { delete V2.protegeEchec[fichier]; cb(null); }
    function telecharger(c) {
      adresseProtegee(fichier).then(function (url) {
        if (!url) { rien(); return; }
        fetch(url).then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.arrayBuffer();
        }).then(function (b) {
          if (!b || b.byteLength < 20) throw new Error('réponse vide');
          try { if (c) c.put(cle, new Response(b.slice(0), { headers: { 'Content-Type': 'application/gzip' } })); } catch (e) {}
          cb(b);
        }).catch(rien);
      });
    }
    try {
      caches.open(CACHE_EMPREINTES).then(function (c) {
        c.match(cle).then(function (hit) {
          if (hit) { hit.arrayBuffer().then(cb, function () { telecharger(c); }); return; }
          telecharger(c);
        }, function () { telecharger(c); });
      }, function () { telecharger(null); });
    } catch (e) { telecharger(null); }
  };

  function rafraichirSession(c) {
    try {
      if (!c.auth || !c.auth.refreshSession) return Promise.resolve();
      return Promise.resolve(c.auth.refreshSession()).catch(function () {});
    } catch (e) { return Promise.resolve(); }
  }

  // ── Documents privés ────────────────────────────────────────────────────
  // Des pages entières (analyses, notes chiffrées) déposées dans le même seau
  // protégé. Volontairement SÉPARÉ de PROTEGES : ces fichiers ne sont pas des
  // données chargées au démarrage, ils s'ouvrent à la demande dans un onglet.
  // Les mettre dans PROTEGES ferait tenter au chargeur d'exécuter du HTML.
  // Aucun chiffre ne vit dans ce dépôt : seulement le nom du fichier.
  var DOCS_PROTEGES = {
    // 28/08/2026 — fiches biosimilaires INTERNES (PPHT + net IP + abandon).
    // Elles ne passent jamais par le dépôt public (.gitignore) : seules les
    // versions « pharmacien », sans net IP, y sont. `type: 'pdf'` → on rend
    // le fichier tel quel dans l'onglet, sans passer par le texte.
    biosimSynthese: {
      fichier: 'biosim-poster-synthese-interne.pdf',
      titre: 'Biosimilaires · synthèse (interne)', type: 'pdf'
    },
    biosimDetail: {
      fichier: 'biosim-poster-detail-interne.pdf',
      titre: 'Biosimilaires · toutes présentations (interne)', type: 'pdf'
    },
    // 28/08/2026 — Will : PPHT + net IP aussi sur la fiche remise au pharmacien.
    // Elle porte donc des prix nets → sortie du dépôt public, servie ici.
    biosimSynthesePharma: {
      fichier: 'biosim-poster-synthese-pharmacien.pdf',
      titre: 'Biosimilaires · synthèse (pharmacien)', type: 'pdf'
    },
    biosimDetailPharma: {
      fichier: 'biosim-poster-detail-pharmacien.pdf',
      titre: 'Biosimilaires · toutes présentations (pharmacien)', type: 'pdf'
    },
    // 29/08/2026 — l'Excel complet (3 onglets, prix nets) sort lui aussi du dépôt.
    biosimExcel: {
      fichier: 'base-biosimilaires.xlsx',
      titre: 'Base Biosimilaires · Excel', type: 'fichier'
    },
    // 17/11/2026 — plan du contrat OPSO 2027, document INTERNE (comptes de V2.PLAN_OPSO_ACCES seulement : verrou serveur
    // jarvis_acces_plan_opso). Aucun chiffre du plan dans le dépôt, seulement le nom du fichier.
    planOpso2027: {
      fichier: 'opso-plan-contrat-2027-interne.pdf',
      titre: 'Plan du contrat OPSO 2027 · interne', type: 'pdf'
    },
    // 01/12/2026 — les deux catalogues chiffrés (prix) sortent du dépôt public (décision de Will du 01/12) :
    // Mallette, Marketing › Catalogues et Transmettre les prennent ici.
    catalogueIntegral: {
      fichier: 'catalogue-integral.pdf', nom: 'catalogue-integral.pdf',
      titre: 'Catalogue L\'Intégral', type: 'pdf'
    },
    catalogueItp: {
      fichier: 'catalogue-itp.pdf', nom: 'catalogue-itp.pdf',
      titre: 'Catalogue ITP', type: 'pdf'
    }
  };
  V2.docsProteges = DOCS_PROTEGES;
  // 01/12/2026 — les 48 tableaux des logiciels (TOP 200/300/500 × 8 logiciels × CSV/Excel, prix nets) vivent
  // sous lgo/ dans le seau. Pas une entrée chacun : la clé « lgo:<nom> », limitée à ce motif.
  var LGO_PROTEGE = /^integral-top\d{3}-[a-z]+\.(csv|xlsx)$/;
  function docProtege(cle) {
    if (Object.prototype.hasOwnProperty.call(DOCS_PROTEGES, cle)) return DOCS_PROTEGES[cle];
    var m = /^lgo:(.+)$/.exec(cle || '');
    return m && LGO_PROTEGE.test(m[1]) ? { fichier: 'lgo/' + m[1], nom: m[1], titre: m[1], type: 'fichier' } : null;
  }
  // 25/09/2026 — To do list : un document privé en FICHIER, pour le joindre à un mail (session requise).
  V2.docProtegeFichier = function (cle) {
    var d = docProtege(cle), c = (V2.sb && V2.sb()) || null;
    if (!d || !c || !c.storage) return Promise.resolve(null);
    return c.storage.from(SEAU_PROTEGE).download(d.fichier).then(function (r) {
      return (r && r.data && !r.error) ? new File([r.data], d.nom || d.fichier, { type: d.type === 'pdf' ? 'application/pdf' : (r.data.type || 'application/octet-stream') }) : null;
    });
  };

  V2.ouvrirDocProtege = function (cle) {
    var d = docProtege(cle);
    if (!d) return;
    var c = (V2.sb && V2.sb()) || null;
    if (!c || !c.storage) {
      alert('Connecte-toi pour ouvrir ce document.');
      return;
    }
    // L'onglet est ouvert AVANT l'appel réseau : ouvrir après une promesse
    // fait bloquer le navigateur, qui n'y voit plus un geste de l'utilisateur.
    // 29/08/2026 — un `fichier` (Excel…) ne s'affiche pas : le navigateur le
    // télécharge et l'onglet restait blanc sur « Ouverture… » (mesuré). Pour lui,
    // pas d'onglet : le téléchargement part d'une iframe invisible.
    var onglet = d.type === 'fichier' ? null : window.open('', '_blank');
    if (onglet && onglet.document && onglet.document.body) {
      onglet.document.title = d.titre;
      var att = onglet.document.createElement('p');
      att.textContent = 'Ouverture du document privé…';
      att.setAttribute('style', 'margin:0;font:15px system-ui;color:#414E63;text-align:center;padding-top:40vh');
      onglet.document.body.setAttribute('style', 'margin:0;background:#F4F6FA');
      onglet.document.body.appendChild(att);
    }
    // ⚠️ Supabase Storage sert TOUJOURS un .html en `text/plain` — sécurité de leur
    // côté, pour qu'on ne puisse pas héberger de page exécutable sur leur domaine.
    // Mesuré le 14/08/2026 : l'adresse signée renvoie bien 33 097 octets, mais le
    // navigateur affiche le code source. On récupère donc le texte et on le rend
    // nous-mêmes via un blob : la page s'affiche, et elle n'a jamais transité par
    // le dépôt public.
    // 01/12/2026 — un tableau LGO (CSV) s'afficherait dans l'iframe invisible au lieu de se télécharger : l'adresse
    // signée porte donc « download=<nom> » (le seau répond en pièce jointe, sous le nom attendu par le pharmacien).
    c.storage.from(SEAU_PROTEGE).createSignedUrl(d.fichier, 3600, d.type === 'fichier' && d.nom ? { download: d.nom } : undefined)
      .then(function (r) {
        var url = r && r.data && r.data.signedUrl;
        if (!url) throw new Error('adresse refusée');
        // 29/08/2026 — PDF et fichiers : Supabase les sert avec leur vrai type
        // (mesuré : `content-type: application/pdf`). L'onglet va donc DIRECTEMENT
        // sur l'adresse signée — pas de fetch ni de blob, qui échouaient sur
        // certains navigateurs (« les boutons font n'importe quoi », Will, 28/08).
        // Seul le .html garde le détour par le blob (servi en text/plain).
        if (d.type === 'fichier') {
          var cadre = document.createElement('iframe');
          cadre.setAttribute('style', 'display:none');
          cadre.src = url;
          document.body.appendChild(cadre);
          setTimeout(function () { if (cadre.parentNode) cadre.parentNode.removeChild(cadre); }, 120000);
          return null;
        }
        if (d.type === 'pdf') {
          if (onglet) onglet.location.replace(url); else window.location.href = url;
          return null;
        }
        return fetch(url);
      })
      .then(function (rep) {
        if (rep === null) return null;            // PDF / fichier : déjà ouvert
        if (!rep.ok) throw new Error('HTTP ' + rep.status);
        return rep.text();
      })
      .then(function (contenu) {
        if (contenu === null) return;
        var blob = new Blob([contenu], { type: 'text/html;charset=utf-8' });
        var burl = URL.createObjectURL(blob);
        if (onglet) onglet.location.replace(burl); else window.location.href = burl;
        // Laisser le temps à l'onglet de charger avant de libérer la mémoire.
        setTimeout(function () { URL.revokeObjectURL(burl); }, 60000);
      })
      .catch(function () {
        if (onglet) onglet.close();
        alert('Document indisponible. Vérifiez que votre session est ouverte.');
      });
  };

  var loaded = {}, pending = {};

  // ── Modules différés (11/09/2026, perf) ───────────────────────────────
  // index.html ne garde que le socle ; le reste (window.V2_MODULES, même ordre
  // qu'avant) est posé ici en scripts `async = false` : téléchargés en
  // parallèle, EXÉCUTÉS DANS L'ORDRE — exactement comme des balises <script>.
  // Un fichier en échec ne bloque pas les suivants : il est noté dans modulesKO.
  // Sans V2_MODULES (app OPSO), la promesse est déjà tenue : rien ne change.
  V2.modulesKO = [];
  V2.chargerScripts = function (urls) {
    urls = urls || [];
    if (!urls.length) return Promise.resolve();
    // Bumpé 29/09/2026 : v2-offilog.js change (union catalogue OPSO, retrait
    // Pharmazon/achat côté OPSO) — sans ce bump, un appareil ayant déjà l'app
    // ouverte continuerait de servir l'ancien fichier depuis le cache.
    var V = '?v=20261203zc' + (window.V2_VER || '20260915g');
    return Promise.all(urls.map(function (u) {
      return new Promise(function (resolve) {
        var s = document.createElement('script');
        s.src = u + V; s.async = false;
        s.onload = resolve;
        s.onerror = function () { V2.modulesKO.push(u); console.warn('[V2] module manquant : ' + u); resolve(); };
        document.head.appendChild(s);
      });
    }));
  };
  V2._modulesEnCours = false;
  V2.modulesPrets = Promise.resolve();
  V2.lancerModules = function () {
    if (V2._modulesLances) return V2.modulesPrets;
    V2._modulesLances = true;
    if (!(window.V2_MODULES && window.V2_MODULES.length)) return V2.modulesPrets;
    V2._modulesEnCours = true;
    V2.modulesPrets = V2.chargerScripts(window.V2_MODULES).then(function () {
      V2._modulesEnCours = false;
      if (V2.invalidateCmdk) V2.invalidateCmdk();   // ⌘K construit son index à l'ouverture : il doit voir les pages
    });
    return V2.modulesPrets;
  };
  // Corrige le prix NR au tarif officiel PPHT (window.PPHT) directement dans le
  // benchmark : impacte partout (groupements, fiches, catalogue, listes).
  // Abandon de marge Intégral sur un princeps = barème par tranche sur le PPHT :
  // 0,18€ (≤4,33€) · 3,89% (≤468€) · 19,50€ (>468€). Net = PPHT − abandon.
  function abandonBareme(pp) {
    if (pp <= 4.33) return 0.18;
    if (pp <= 468) return Math.round(pp * 0.0389 * 100) / 100;
    return 19.50;
  }
  V2.abandonBareme = abandonBareme;   // lu par horsBenchmark (v2-pharma) : même barème partout
  V2.applyPPHT = function () {
    if (V2._pphtDone) return;
    var P = window.PPHT, NR = window.PPHT_NR || {}, B = window.BENCHMARK;
    if (!P || !B || !B.length) return;
    // Set des princeps (famille pr_*) d'après PROD_STATS : seuls eux ont l'abandon
    // de marge (les génériques/NR gardent net = PPHT). Vide si non chargé → dégrade proprement.
    var PR = {}, BIOSIM = {};
    var PS = window.PROD_STATS;
    if (PS && PS.length) {
      for (var k = 0; k < PS.length; k++) {
        var r = PS[k]; if (!r || !r.c || !r.f) continue;
        if (r.f.indexOf('pr_') === 0) PR[String(r.c)] = 1;
        else if (r.f === 'biosim') BIOSIM[String(r.c)] = 1;
      }
    }
    var n = 0, fixedAband = 0;
    for (var i = 0; i < B.length; i++) {
      var b = B[i], c = b && b.cip13 ? String(b.cip13) : '';
      if (!c || !(P[c] > 0)) continue;          // ignore PPHT absent ou ≤ 0 (ex Shingrix=0) → jamais de prix à 0
      var pp = P[c];
      b.prix_ht = pp;                           // tarif grossiste officiel (HT) — corrige les prix_ht=0
      // 25/09/2026 — la tranche princeps (pp/mi/ch) venait du BENCHMARK du 07/05, souvent
      // calculée sur un prix à 0 ou périmé : 348 produits dans la mauvaise tranche, dont
      // Eylea (302,95 €) listé en « Chers > 468 € » (signalé par Will). Elle suit le tarif du jour.
      if (b.categorie === 'pp' || b.categorie === 'mi' || b.categorie === 'ch') b.categorie = pp <= 4.33 ? 'pp' : (pp <= 468 ? 'mi' : 'ch');
      // Le champ NR (afmcode du fichier stock) peut être faux/périmé sur des princeps
      // pourtant bien remboursés au vu d'Ameli (ex Plavix, Telfast : stock dit NR, Ameli
      // dit remboursé avec des vraies boîtes vendues) → on fait confiance à Ameli
      // (has_ameli, alimenté par les vraies stats de remboursement) plutôt qu'au stock
      // dès que la désignation n'est pas un générique (artnature vide, "referent", ou
      // "biosimilaire" — les biosim reçoivent le même barème que les princeps, cf. plus
      // bas ; sans ça, un biosimilaire jamais vendu — absent de PROD_STATS, donc pas dans
      // l'ensemble BIOSIM — retombait sur "aucun abandon", ex Amgevita 40mg).
      var natOk = !b.artnature || b.artnature === 'referent' || b.artnature === 'biosimilaire';
      var vraimentRemb = b.has_ameli === true && natOk &&
        (b.categorie === 'pp' || b.categorie === 'mi' || b.categorie === 'ch');
      var estNR = NR[c] && !vraimentRemb;
      // Princeps ET biosimilaires reçoivent le même barème (vérifié 10/09/2026 sur la
      // base Biosimilaires interne, déjà correcte : Remsima 292,11€ → 280,75€, 3,9% —
      // même taux que les princeps, pas un cas à part).
      var estPrinceps = !estNR && (PR[c] || vraimentRemb || BIOSIM[c]);
      var dejaUnPrixNet = b.prix_ip > 0 && b.prix_ip < pp;
      if (estNR) {
        // NR : marge libre PLM -> on aligne le prix IP sur le PPHT et on neutralise
        // l'offre labo (pas de tag OFFRE sur un NR). Remboursable : on garde le prix_ip réel.
        // 14/10/2026 — NR : toujours le PPHT du jour, même si la table protégée a déjà posé un net
        // plus bas (fusion arrivée avant : Slinda 26,04 pour un tarif de 26,16).
        b.prix_ip = pp;
        b.offre_ip = 0;
      } else if (estPrinceps) {
        // Princeps/biosim sans abandon dans les données (net = PPHT, ex prix_ht manquant
        // à l'origine, OU prix_ip carrément absent — cas des produits froid/vaccins, ex
        // Bexsero, Shingrix : `b.prix_ip > 0` valait false sur un champ absent, donc
        // jamais corrigé) → on applique le barème pour révéler le vrai prix net. Les
        // princeps déjà remisés (prix_ip < pp) et les offres Sanofi/UPSA sont laissés intacts.
        if (!dejaUnPrixNet) {
          b.prix_ip = Math.round((pp - abandonBareme(pp)) * 100) / 100;
          fixedAband++;
        }
      } else if (!(b.prix_ip > 0 && b.prix_ip <= pp)) {
        // Génériques, génériques partenaires, et tout produit non classé (has_ameli
        // manquant côté PROD_STATS, etc.) : ni abandon barème connu, ni marge libre NR
        // — mais un PPHT est là. Sans ce filet, ces produits restaient à "—" nulle part
        // dans l'app (ex Permixon, Clopidogrel ZEN, Deslo ZEN — signalé 10/09/2026).
        // Aucun abandon inventé : on affiche au moins le tarif grossiste. La fusion du
        // fichier protégé, juste après, peut ensuite remplacer par un vrai net négocié.
        b.prix_ip = pp;
      }
      // recalcule la remise (évite les % aberrants pré-calculés quand prix_ht était 0)
      b.remise_pct = (b.prix_ht > 0 && b.prix_ip > 0 && b.prix_ip <= b.prix_ht)
        ? Math.round((1 - b.prix_ip / b.prix_ht) * 1000) / 10 : 0;
      n++;
    }
    V2._pphtDone = true;
    try { console.log('[V2] PPHT appliqué à ' + n + ' produits · abandon barème reconstitué sur ' + fixedAband + ' princeps'); } catch (e) {}
  };
  // Témoin de chargement : le nom que CHAQUE fichier doit avoir posé sur `window`
  // une fois lu. Sert à distinguer « le navigateur a fini de télécharger » de
  // « les données sont là » — voir le commentaire de `s.onload`.
  var TEMOIN = {
    ppht: 'PPHT',
    prodstats: 'PROD_STATS',
    bench: 'BENCHMARK',
    establishments: 'ESTABLISHMENTS',
    offilog: 'OFFILOG',
    offilogcond: 'OFFILOG_COND',
    offilogbestprix: 'OFFILOG_BEST_PRIX',
    pharmazonprix: 'PHARMAZON_PRIX',
    sagittaprix: 'SAGITTA_PRIX',
    offilogopp: 'OFFILOG_OPPORTUNITES',
    ocpprix: 'OCP_PRIX',
    offilogprixcat: 'OFFILOG_PRIX_CAT',
    offilogcatopso: 'OFFILOG_CAT_OPSO',
    offilogcatalogue: 'OFFILOG_CATALOGUE',
    offilogexclus: 'OFFILOG_EXCLUS',
    offilognouv: 'OFFILOG_NOUVEAUTES',
    concsagitta: 'CONCURRENTS_SAGITTA',
    concocp: 'CONCURRENTS_OCP',
    concetudes: 'CONCURRENTS_ETUDES',
    conccooper: 'CONCURRENTS_COOPER',
    concfarmaline: 'CONCURRENTS_FARMALINE',
    concetradi: 'CONCURRENTS_ETRADI',
    concalliance: 'CONCURRENTS_ALLIANCE',
    concpharmafit: 'CONCURRENTS_PHARMAFIT',
    conccerp: 'CONCURRENTS_CERP',
    concd2p: 'D2P_DATA',
    concfaceocp: 'OCP_DATA',
    concepsilon: 'CONCURRENTS_EPSILON',
    concgroupements: 'CONCURRENTS_GROUPEMENTS',
    leclercpub: 'LECLERC_PUB',
    offilogcats: 'OFFILOG_CATS',
    offiloglive: 'OFFILOG_LIVE',
    offiloglivprix: 'OFFILOG_LIVE_PRIX',
    drakkarspub: 'DRAKKARS_PUB',
    farmalinepub: 'FARMALINE_PUB',
    maxiparapub: 'MAXIPARA_PUB',
    cap3000pub: 'CAP3000_PUB',
    citypharmapub: 'CITYPHARMA_PUB',
    offilogmarche: 'OFFILOG_MARCHE',
    benchcond: 'BENCH_COND',
    prodstatscond: 'PROD_COND',
    pharmafrca: 'PHARMA_FR_CA',
    pharmafrseg: 'PHARMA_FR_SEG',
    pharmafrcomm: 'PHARMA_FR_COMM',
    pharmafrcontacts: 'PHARMA_FR_CONTACTS',
    secteursajoutes: 'SECTEURS_AJOUTES',
    mktipprix: 'MKT_IP_PRIX',
    wmlca: 'WML_OFF_CA',
    margeclients: 'MARGE_CLIENTS',
    margeproduits: 'MARGE_PRODUITS',
    tournees: 'TOURNEES_ECRAN',
    horaires: 'HORAIRES_OFFICINES',
    etabventes: 'ETAB_VENTES',
    grpagregats: 'GRP_AGREGATS',
    biosimcomplet: 'BIOSIMILAIRES_COMPLET',
    mktnr: 'MKT_NR',
    opsostats: 'OPSO_STATS_SALES',
    opsoprevision: 'OPSO_PREVISION',
    clientscond: 'CLIENTS_COND',
    clientsactifs: 'CLIENTS_ACTIFS',
    margeprive: 'MARGE_REGLES_PRIVE',
    drakkars: 'DRAKKARS',
    cap3000: 'CAP3000',
    sagitta: 'SAGITTA_SHORTLIST',
    clients: 'CLIENTS',
    mailscomplement: 'MAILS_COMPLEMENT',
    grpprospects: 'GRP_PROSPECTS',
    grpinfo: 'GRP_INFO',
    wml: 'WML_OFFICINES',
    grplogos: 'GRP_LOGOS',
    catcomplet: 'CATALOGUE_COMPLET',
    catgroupe: 'CATALOGUE_GROUPE',
    mktrayons: 'MKT_RAYONS'
  };

  // ── Les conditions commerciales reviennent sur le catalogue ──────────────
  // Elles vivent dans un fichier séparé et protégé, mais l'app entière lit
  // `o.prix_offilog` depuis toujours — dans v2-offilog.js et une quinzaine
  // d'autres endroits. Plutôt que de
  // réécrire chacun, on RECOLLE les trois champs sur les objets en mémoire :
  // tout ce qui marchait continue de marcher, sans une ligne de plus ailleurs.
  var _condFaites = false;
  function fusionnerConditionsOffilog() {
    if (_condFaites) return;
    var cat = window.OFFILOG, cond = window.OFFILOG_COND;
    if (!cat || !cond) return;          // l'un des deux manque encore : on repassera
    var n = 0;
    for (var i = 0; i < cat.length; i++) {
      var o = cat[i];
      var v = o && o.ean != null ? cond[String(o.ean)] : null;
      if (!v) continue;
      o.prix_offilog = v[0]; o.ecart = v[1]; o.marge_pct = v[2];
      n++;
    }
    _condFaites = true;
    V2.offilogConditions = n;   // lu par l'écran pour dire la vérité s'il n'a rien
  }

  // Même principe pour les meilleures ventes : le prix B2B revient sur les
  // objets, et v2-offilog.js / v2-mkt.js continuent de lire `b.price`.
  var _prixFaits = false;
  V2.fusionnerPrixBest = fusionnerPrixBest;
  function fusionnerPrixBest() {
    if (_prixFaits) return;
    var best = window.OFFILOG_BEST, prix = window.OFFILOG_BEST_PRIX;
    if (!best || !prix) return;
    var n = 0;
    for (var i = 0; i < best.length; i++) {
      var b = best[i];
      var v = b && b.id != null ? prix[String(b.id)] : null;
      if (v == null) continue;
      b.price = v; n++;
    }
    _prixFaits = true;
    V2.offilogPrixBest = n;
  }

  // Prix négociés Pharmazon recollés sur le catalogue : pzIndex() et tous les
  // lecteurs continuent de lire p.prix_final sans une ligne de changement.
  var _pzPrixFaits = false;
  V2.fusionnerPrixPharmazon = fusionnerPrixPharmazon;
  function fusionnerPrixPharmazon() {
    if (_pzPrixFaits) return;
    var cat = window.PHARMAZON, t = window.PHARMAZON_PRIX;
    if (!cat || !t) return;
    var n = 0;
    for (var i = 0; i < cat.length; i++) {
      var o = cat[i];
      var v = o && o.ean != null ? t[String(o.ean)] : null;
      if (!v) continue;
      o.prix_final = v[0]; o.prix_catalogue = v[1] || null; o.remise = v[2] || null;
      n++;
    }
    _pzPrixFaits = true;
    V2.pharmazonPrix = n;
  }

  // ── Recoller les colonnes protégées sur les fichiers publics ────────────
  // Chaque table protégée porte `n` : le nombre d'enregistrements du fichier
  // public au moment du découpage. Si ça ne correspond plus (fichier public
  // régénéré sans re-découpage), on NE fusionne PAS : des prix décalés d'une
  // ligne seraient pires que des prix absents — et on le dit en console.
  var _fusionsFaites = {};
  // 30/11/2026 — même règle que V2.canonGrp (v2-app.js, chargé après ce fichier) : clé = minuscules sans ponctuation, table window.GRP_ALIAS.
  var _wmlGrpFait = null;
  function grpCanonBoot(g) { var A = window.GRP_ALIAS || {}; return A[String(g || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || g; }
  // 30/11/2026 (suite) — appelé aussi dès que l'en-tête des clientes est exécuté (poserSuite, AVANT V2.onOfficinesPretes) :
  // bridge() n'arrive qu'après la dernière tranche de ventes, et pendant ce temps 910 clientes sur 2 113 gardaient leur nom brut
  // (UPP, Lafayette, MYLAN…) pour les écrans qui lisent window.WML_OFFICINES en direct.
  function canonWmlGrp() {
    if (window.WML_OFFICINES && window.GRP_ALIAS && _wmlGrpFait !== window.WML_OFFICINES) {
      window.WML_OFFICINES.forEach(function (o) { if (o && o.groupement) o.groupement = grpCanonBoot(o.groupement); });
      (V2.pharmacies || []).forEach(function (o) { if (o && o.groupement) o.groupement = grpCanonBoot(o.groupement); });
      _wmlGrpFait = window.WML_OFFICINES;
    }
  }
  function fusionParIndex(nom, publicArr, cond, applique) {
    if (_fusionsFaites[nom] || !publicArr || !cond) return;
    if (cond.n !== publicArr.length) {
      console.warn('[V2] ' + nom + ' : ' + cond.n + ' conditions pour ' +
        publicArr.length + ' enregistrements — fichier public régénéré sans re-découpage, fusion REFUSÉE');
      return;
    }
    for (var i = 0; i < publicArr.length; i++) applique(publicArr[i], cond.rows[i]);
    _fusionsFaites[nom] = true;
  }
  function fusionsProtegees() {
    fusionParIndex('bench', window.BENCHMARK, window.BENCH_COND, function (o, r) {
      // Sur ~31% des lignes (457/1472, princeps ET froid, ex Boostrixtetra, Priorix,
      // Estreva, Loxen, Permixon — signalé par Will le 10/09/2026), ce couple
      // [prix_ip, remise_pct] du fichier protégé est incohérent entre eux : prix_ip
      // vaut le PPHT (donc "plus aucune remise") alors que remise_pct contient en
      // réalité le vrai prix net — vestige d'une génération passée, figé dans ce
      // fichier protégé. On ne l'accepte QUE si remise_pct correspond bien à l'écart
      // réel entre prix_ip et le PPHT.
      // Et même cohérent avec lui-même, un couple qui dit "0% de remise" (ex
      // Rhinofluimucil, Mag 2 : même piège que la branche NR plus haut, figé ici
      // aussi) ne doit JAMAIS effacer un abandon qu'applyPPHT() avait déjà établi —
      // sinon on retombe exactement sur le bug signalé.
      // Un prix net qui DÉPASSE le PPHT n'est jamais crédible (ex Doliprane 1,36€ pour
      // un PPHT de 1,09€, Hylo Confort à +0,003€ du PPHT — arrondis ou données figées
      // erronées) : on l'exclut d'office, même si le couple paraît "cohérent" avec lui.
      var ip = r[0], pct = r[1], ht = o.prix_ht;
      var attendu = (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0;
      var coherent = ht > 0 && ip > 0 && ip <= ht && Math.abs(attendu - pct) <= 0.5;
      var dejaAbandon = ht > 0 && o.prix_ip > 0 && o.prix_ip < ht;
      // 14/10/2026 — NR : la règle est « net = PPHT » (applyPPHT). Un prix_ip de la table protégée
      // est un net MOYEN FACTURÉ d'une génération passée (Slinda 26,04 pour un tarif de 26,16) :
      // il ne doit pas écraser le PPHT du jour. Même définition de « NR » qu'applyPPHT (estNR).
      var cNR = o.cip13 ? String(o.cip13) : '';
      var natNR = !o.artnature || o.artnature === 'referent' || o.artnature === 'biosimilaire';
      var rembNR = o.has_ameli === true && natNR && (o.categorie === 'pp' || o.categorie === 'mi' || o.categorie === 'ch');
      var estNR = !!(cNR && window.PPHT && window.PPHT[cNR] > 0 && (window.PPHT_NR || {})[cNR] && !rembNR);
      if (!estNR && coherent && (ip < ht || !dejaAbandon)) {
        o.prix_ip = ip; o.remise_pct = pct;
      }
      o.offre_ip = r[2]; o.ip_qty = r[3]; o.ip_ca = r[4];
    });
    fusionParIndex('prodstats', window.PROD_STATS, window.PROD_COND, function (o, r) {
      o.net = r[0]; o.rpct = r[1]; o.rota = r[2]; o.marge = r[3]; o.remise = r[4]; o.ca = r[5];
    });
    if (!_fusionsFaites.pharmafr && window.PHARMA_FR && window.PHARMA_FR.p && window.PHARMA_FR_CA) {
      var mca = window.PHARMA_FR_CA.m, pts = window.PHARMA_FR.p;
      for (var i = 0; i < pts.length; i++) { var v = mca[String(pts[i][13])]; if (v) pts[i][12] = v; }
      _fusionsFaites.pharmafr = true;
    }
    // 28/09/2026 — la segmentation commerciale revient sur la base nationale.
    // Le fichier public met TOUS les points sur « Non défini » ; dans la table
    // protégée, un id ABSENT vaut « Prospect ». On pose donc les deux, sinon les
    // 17 396 prospects resteraient « Non défini » et les filtres rendraient vide.
    if (!_fusionsFaites.pharmafrseg && window.PHARMA_FR && window.PHARMA_FR.p && window.PHARMA_FR_SEG) {
      var Dp = window.PHARMA_FR, PS = window.PHARMA_FR_SEG, memo = {};
      var idxDe = function (lib) {
        if (memo[lib] == null) {
          var k = Dp.seg.indexOf(lib);
          if (k < 0) { Dp.seg.push(lib); k = Dp.seg.length - 1; }
          memo[lib] = k;
        }
        return memo[lib];
      };
      var iPro = idxDe('Prospect'), pS = Dp.p, nS = 0;
      for (var si = 0; si < pS.length; si++) {
        var vs = PS.m[String(pS[si][13])];
        if (vs == null) pS[si][4] = iPro;
        else { pS[si][4] = idxDe(PS.l[vs]); nS++; }
      }
      // La réconciliation WML (V2.reconcilePharma) est bâtie sur ce champ et
      // se garde de repasser : elle DOIT repasser maintenant.
      Dp._wmlRecon = false;
      _fusionsFaites.pharmafrseg = true;
      if (nS < PS.n) console.warn('[V2] segmentation : ' + nS + ' points rattachés pour ' + PS.n + ' officines protégées');
    }
    // 28/09/2026 — le commercial affecté revient sur la base nationale. Le
    // fichier public n'a plus qu'un libellé vide : un id ABSENT de la table
    // protégée vaut « aucun commercial », donc l'indice 0.
    if (!_fusionsFaites.pharmafrcomm && window.PHARMA_FR && window.PHARMA_FR.p && window.PHARMA_FR_COMM) {
      var Dc = window.PHARMA_FR, PC = window.PHARMA_FR_COMM, memoC = {};
      if (!Dc.comm || !Dc.comm.length) Dc.comm = [''];
      var idxCom = function (lib) {
        if (memoC[lib] == null) {
          var kc = Dc.comm.indexOf(lib);
          if (kc < 0) { Dc.comm.push(lib); kc = Dc.comm.length - 1; }
          memoC[lib] = kc;
        }
        return memoC[lib];
      };
      var pC = Dc.p, nC = 0;
      for (var ci = 0; ci < pC.length; ci++) {
        var vc = PC.m[String(pC[ci][13])];
        if (vc == null) pC[ci][5] = 0;
        else { pC[ci][5] = idxCom(PC.l[vc]); nC++; }
      }
      _fusionsFaites.pharmafrcomm = true;
      if (nC < PC.n) console.warn('[V2] commerciaux : ' + nC + ' points rattachés pour ' + PC.n + ' officines protégées');
    }
    // 01/12/2026 — les contacts (téléphone = case 9, mail = case 11) reviennent sur la base nationale. Le fichier public n'a plus aucun
    // mail et seulement les téléphones FINESS : une valeur VIDE de la table ne remplace jamais la case publique, un id absent = rien à recoller.
    if (!_fusionsFaites.pharmafrcontacts && window.PHARMA_FR && window.PHARMA_FR.p && window.PHARMA_FR_CONTACTS && window.PHARMA_FR_CONTACTS.m) {
      var PK = window.PHARMA_FR_CONTACTS, pK = window.PHARMA_FR.p, nK = 0;
      for (var ki = 0; ki < pK.length; ki++) {
        // Jumelle déjà rapprochée par V2.reconcilePharma : p[13] = code de la cliente, l'id de la table est dans p._ann (vu en prod le 01/12).
        var ck = (pK[ki]._ann != null && PK.m[String(pK[ki]._ann)]) || PK.m[String(pK[ki][13])];
        if (!ck) continue;
        if (ck[0]) pK[ki][9] = ck[0];
        if (ck[1]) pK[ki][11] = ck[1];
        nK++;
      }
      _fusionsFaites.pharmafrcontacts = true;
      if (nK < PK.n) console.warn('[V2] contacts : ' + nK + ' points rattachés pour ' + PK.n + ' officines protégées');
    }
    // 14/10/2026 — secteurs ajoutés : à l'arrivée de la table, la liste « Prospects » (déjà rendue sans elle) se redessine une fois.
    if (!_fusionsFaites.secteursajoutes && window.SECTEURS_AJOUTES) {
      _fusionsFaites.secteursajoutes = true;
      try { if (V2.route && V2.route.name === 'pharma' && !V2.route.param && V2.render) V2.render(); } catch (e) {}
    }
    // Les prix nets des offres marketing : le tableau MARKETING_IP_OFFERS a été
    // construit au chargement de marketing-offers.js, avant cette table.
    if (!_fusionsFaites.mktipprix && window.MKT_IP_PRIX && window.MARKETING_IP_APPLY_PRIX) {
      var nMk = window.MARKETING_IP_APPLY_PRIX();
      _fusionsFaites.mktipprix = true;
      if (nMk !== window.MKT_IP_PRIX.n) console.warn('[V2] prix IP marketing : ' + nMk + ' recollés pour ' + window.MKT_IP_PRIX.n + ' attendus');
    }
    if (!_fusionsFaites.wmlca && window.WML_OFFICINES && window.WML_OFF_CA) {
      var mo = window.WML_OFF_CA.m;
      for (var w = 0; w < window.WML_OFFICINES.length; w++) {
        var of = window.WML_OFFICINES[w], vv = mo[String(of.id)];
        if (vv) { of.ca = vv[0]; of.potentiel = vv[1]; }
      }
      _fusionsFaites.wmlca = true;
    }
    if (!_fusionsFaites.biosim && window.BIOSIMILAIRES_COMPLET) {
      // le fichier protégé porte la base ENTIÈRE (avec nos prix facturés) :
      // il remplace la version publique allégée.
      window.BIOSIMILAIRES = window.BIOSIMILAIRES_COMPLET;
      _fusionsFaites.biosim = true;
    }
    if (!_fusionsFaites.clientscond && window.CLIENTS && window.CLIENTS_COND) {
      var cc = window.CLIENTS_COND;
      for (var ci = 0; ci < window.CLIENTS.length; ci++) {
        var cl = window.CLIENTS[ci], v = cc[String(cl.cip)];
        if (v) { cl.potentielGx = v[0]; cl.ca2023 = v[1]; }
      }
      _fusionsFaites.clientscond = true;
    }
    // 30/11/2026 — noms de groupements nettoyés UNE fois à l'arrivée des clientes (Lafayette/LAFAYETTE/LAF SANTE → « Pharmacie Lafayette »,
    // Aelia → Co&Pharm, laboratoires → « — ») : ~105 écrans lisent o.groupement brut, on ne les patche pas un par un. Idempotent ; jamais de vide.
    canonWmlGrp();
    // 10/09/2026 — la base clients (export du 07/09) est la source OFFICIELLE de
    // l'enseigne (colonne TIRENSEIGNE, celle-là même que generate_wml_v2.py lit
    // dans les fichiers géoloc, plus anciens et partiels) et du téléphone.
    // Elle complète WML : téléphone posé s'il manque, groupement remplacé si la
    // base clients en déclare un autre (canonisé par la table d'alias). Le
    // rendu passe par V2.pharmacies, copie faite au boot : on met les deux.
    if (!_fusionsFaites.clientsactifs && window.WML_OFFICINES && window.CLIENTS_ACTIFS && window.CLIENTS_ACTIFS.d) {
      var cad = window.CLIENTS_ACTIFS.d, canon = V2.canonGrp || function (g) { return g; };
      // Seuls les noms CONNUS de la table d'alias remplacent : la colonne porte
      // aussi des laboratoires (Sanofi, Biogaran, Sandoz…) et des libellés jamais
      // vérifiés — ceux-là ne touchent pas au groupement.
      var connus = {}, AL = window.GRP_ALIAS || {};
      Object.keys(AL).forEach(function (k) { connus[AL[k]] = 1; });
      var appliquer = function (of) {
        var e = cad[String(of.id)]; if (!e) return;
        if (!of.tel && e[0]) of.tel = e[0];
        var ens = e[6] && canon(e[6]);
        if (ens && ens !== '—' && connus[ens] && canon(of.groupement || '') !== ens) of.groupement = ens;
      };
      window.WML_OFFICINES.forEach(appliquer);
      (V2.pharmacies || []).forEach(appliquer);
      _fusionsFaites.clientsactifs = true;
    }
    if (V2.applyPPHT && (_fusionsFaites.bench)) { try { V2.applyPPHT(); } catch (e) {} }
    // 21/09/2026 — WML, son CA protégé ou le CA national viennent d'arriver : les paliers client de la
    // base nationale se recalculent (V2.reconcilePharma, la seule règle), et La carte, si elle est
    // ouverte, se recale. Vu en vraie session : une carte ouverte avant eux restait à 0 CA. Même filet
    // que REPRISES en tête de fichier. Une seule fois par arrivée (_etatCarte), pas à chaque bridge().
    var etat = (window.WML_OFFICINES ? 'w' : '') + (_fusionsFaites.wmlca ? 'c' : '') + (_fusionsFaites.pharmafr ? 'p' : '') + (_fusionsFaites.pharmafrseg ? 's' : '') + (_fusionsFaites.pharmafrcomm ? 'm' : '') + (_fusionsFaites.pharmafrcontacts ? 'k' : '') + (_fusionsFaites.secteursajoutes ? 'u' : '') + (_fusionsFaites.clientsactifs ? 'a' : '');
    if (etat !== _etatCarte) {
      _etatCarte = etat;
      if (window.PHARMA_FR) {
        try { if (V2.reconcilePharma) V2.reconcilePharma(true); } catch (e) {}
        try { if (V2.carteRecalage) V2.carteRecalage(); } catch (e) {}
      }
    }
  }
  var _etatCarte = '';
  // 14/10/2026 — « secteurs ajoutés » : table protégée SECTEURS_AJOUTES = {uga:{'XXXXX':['Prénom N.'],...}}. Elle s'ajoute, sans rien retirer,
  // à la règle « une UGA appartient aux commerciaux qui y ont un client ». Table absente = `map` rendue telle quelle.
  // `map` est indexée par numéro d'UGA (celui de PHARMA_FR.p[i][2]) ; `uga` = PHARMA_FR.uga. Utilisée par ugaCommMap (v2-pharma.js) ET buildCommMaps (v2-carte.js).
  V2.ajouterSecteursAjoutes = function (map, uga) {
    var T = window.SECTEURS_AJOUTES && window.SECTEURS_AJOUTES.uga;
    if (!T || !map || !uga) return map;
    Object.keys(T).forEach(function (lib) {
      var i = uga.indexOf(lib); if (i < 0) return;
      [].concat(T[lib] || []).forEach(function (c) {
        if (!c) return;
        var l = map[i] || (map[i] = []);
        if (l.indexOf(c) < 0) l.push(c);
      });
    });
    return map;
  };
  V2.fusionsProtegees = fusionsProtegees;

  function bridge() {
    try { if (typeof BENCHMARK !== 'undefined') window.BENCHMARK = BENCHMARK; } catch (e) {}
    try { if (typeof OFFILOG !== 'undefined') window.OFFILOG = OFFILOG; } catch (e) {}
    try { if (typeof OFFILOG_COND !== 'undefined') window.OFFILOG_COND = OFFILOG_COND; } catch (e) {}
    try { if (typeof OFFILOG_BEST_PRIX !== 'undefined') window.OFFILOG_BEST_PRIX = OFFILOG_BEST_PRIX; } catch (e) {}
    try { if (typeof PHARMAZON_PRIX !== 'undefined') window.PHARMAZON_PRIX = PHARMAZON_PRIX; } catch (e) {}
    try { if (typeof PHARMAZON !== 'undefined') window.PHARMAZON = PHARMAZON; } catch (e) {}
    try { if (typeof LECLERC_PUB !== 'undefined') window.LECLERC_PUB = LECLERC_PUB; } catch (e) {}
    try { if (typeof OFFILOG_CATS !== 'undefined') window.OFFILOG_CATS = OFFILOG_CATS; } catch (e) {}
    try { if (typeof OFFILOG_LIVE !== 'undefined') window.OFFILOG_LIVE = OFFILOG_LIVE; } catch (e) {}
    try { if (typeof OFFILOG_LIVE_PRIX !== 'undefined') window.OFFILOG_LIVE_PRIX = OFFILOG_LIVE_PRIX; } catch (e) {}
    try { if (typeof DRAKKARS_PUB !== 'undefined') window.DRAKKARS_PUB = DRAKKARS_PUB; } catch (e) {}
    try { if (typeof DRAKKARS_PUB_MAJ !== 'undefined') window.DRAKKARS_PUB_MAJ = DRAKKARS_PUB_MAJ; } catch (e) {}
    try { if (typeof FARMALINE_PUB !== 'undefined') window.FARMALINE_PUB = FARMALINE_PUB; } catch (e) {}
    try { if (typeof FARMALINE_PUB_MAJ !== 'undefined') window.FARMALINE_PUB_MAJ = FARMALINE_PUB_MAJ; } catch (e) {}
    try { if (typeof MAXIPARA_PUB !== 'undefined') window.MAXIPARA_PUB = MAXIPARA_PUB; } catch (e) {}
    try { if (typeof MAXIPARA_PUB_MAJ !== 'undefined') window.MAXIPARA_PUB_MAJ = MAXIPARA_PUB_MAJ; } catch (e) {}
    try { if (typeof CAP3000_PUB !== 'undefined') window.CAP3000_PUB = CAP3000_PUB; } catch (e) {}
    try { if (typeof CAP3000_PUB_MAJ !== 'undefined') window.CAP3000_PUB_MAJ = CAP3000_PUB_MAJ; } catch (e) {}
    try { if (typeof CITYPHARMA_PUB !== 'undefined') window.CITYPHARMA_PUB = CITYPHARMA_PUB; } catch (e) {}
    try { if (typeof CITYPHARMA_PUB_MAJ !== 'undefined') window.CITYPHARMA_PUB_MAJ = CITYPHARMA_PUB_MAJ; } catch (e) {}
    fusionnerPrixPharmazon();
    try { if (typeof OFFILOG_BEST !== 'undefined') window.OFFILOG_BEST = OFFILOG_BEST; } catch (e) {}
    fusionnerPrixBest();
    fusionnerConditionsOffilog();
    try { if (typeof DRAKKARS !== 'undefined') window.DRAKKARS = DRAKKARS; } catch (e) {}
    try { if (typeof CAP3000 !== 'undefined') window.CAP3000 = CAP3000; } catch (e) {}
    try { if (typeof CLIENTS !== 'undefined') window.CLIENTS = CLIENTS; } catch (e) {}
    try { if (typeof SAGITTA_SHORTLIST !== 'undefined') window.SAGITTA_SHORTLIST = SAGITTA_SHORTLIST; } catch (e) {}
    try { if (typeof ESTABLISHMENTS !== 'undefined') window.ESTABLISHMENTS = ESTABLISHMENTS; } catch (e) {}
    try { if (typeof OPS_AGGREGATE !== 'undefined') window.OPS_AGGREGATE = OPS_AGGREGATE; } catch (e) {}
    try { if (typeof CPR_AGGREGATE !== 'undefined') window.CPR_AGGREGATE = CPR_AGGREGATE; } catch (e) {}
    try { if (typeof HP_AGGREGATE !== 'undefined') window.HP_AGGREGATE = HP_AGGREGATE; } catch (e) {}
    V2.applyPPHT();
    fusionsProtegees();
  }
  // ── Les ventes arrivent en TRANCHES (15/08/2026) ────────────────────────
  // ⚠️ Mesuré sur l'iPhone de Will : un fichier de 13,4 Mo de ventes sur une
  // seule ligne **n'est pas lu jusqu'au bout** par Safari. Le fichier arrive
  // entier, la lecture s'arrête en route, et comme les données n'étaient
  // publiées qu'à la dernière ligne, il ne restait RIEN.
  //
  // `decouper_wml.py` produit donc 9 tranches d'environ 1,5 Mo. Elles se
  // chargent l'une APRÈS l'autre : le pic mémoire vaut une tranche, et le
  // ramasse-miettes respire entre deux.
  //
  // ⚠️ Le nombre de tranches n'est PAS écrit ici. C'est `decouper_wml.py`, le
  // script qui les fabrique, qui le pose dans `window.WML_TRANCHES` — donc il
  // ne peut pas se désaligner. Un nombre recopié à la main, c'est une tranche
  // oubliée un jour, et des ventes manquantes SANS erreur visible : exactement
  // le genre de panne muette qui a coûté deux jours les 13 et 14/08.
  // Ce repli ne sert que si l'en-tête est d'une version antérieure au 15/08.
  var WML_TRANCHES_REPLI = 11;   // 11 tranches depuis le 03/09/2026
  // Téléchargements de tranches en vol au plus (phase 3). 3 = ~4,5 Mo de texte
  // en attente au pire, loin des 17 Mo d'un seul fichier qui avaient tué
  // l'iPhone le 13/08. À ne pas monter sans remesurer sur téléphone.
  var TRANCHES_EN_VOL = 3;

  function urlsTranches(V) {
    var base = (window.V2_DATA_BASE || '../');
    var n = window.WML_TRANCHES || WML_TRANCHES_REPLI;
    var l = [];
    for (var i = 1; i <= n; i++) {
      l.push(base + 'v2/wml-ventes-' + (i < 10 ? '0' + i : i) + '.js' + V);
    }
    return l;
  }

  V2.loadFiles = function (keys) {
    if (V2.sansVentes && V2.sansVentes()) return Promise.resolve();   // app sans ventes : aucun fichier demandé
    // Le catalogue Offilog et ses conditions commerciales ne se demandent
    // jamais l'un sans l'autre : sinon un écran afficherait un catalogue
    // complet avec des prix d'achat vides, sans que personne comprenne.
    // ⚠️ 29/09/2026 — SAUF côté OPSO : `offilog-conditions.js` porte notre prix
    // d'achat interne (condition Intégral). Le coupler ici le faisait partir
    // en mémoire même pour l'app OPSO, qui ne doit jamais le voir (§8 CLAUDE.md).
    if (keys && keys.indexOf('offilog') >= 0 && keys.indexOf('offilogcond') < 0 && !V2.conditionsCachees()) {
      keys = keys.concat(['offilogcond']);
    }
    // Même règle pour la grande passe : un catalogue sans ses conditions
    // afficherait des colonnes vides sans que personne comprenne pourquoi.
    if (keys && keys.indexOf('bench') >= 0 && keys.indexOf('benchcond') < 0) {
      keys = keys.concat(['benchcond']);
    }
    // 11/09/2026 (phase 2) — bench n'est plus chargé au boot mais par l'écran qui
    // le lit. applyPPHT, déclenché à l'arrivée de bench, a besoin de PPHT et de
    // PROD_STATS DÉJÀ en mémoire (sinon les nets princeps sont figés faux, sans
    // erreur, et `_pphtDone` verrouille l'erreur). La dépendance vit donc ICI,
    // pas chez les 12 appelants. OPSO les a en balises : rien à recharger.
    // Un préalable en échec (protegeEchec) n'est pas redemandé : pas de boucle.
    if (keys && keys.indexOf('bench') >= 0) {
      var pre = [];
      if (typeof window.PPHT === 'undefined' && !V2.dataLoaded('ppht') && !V2.protegeEchec.ppht) pre.push('ppht');
      if (typeof window.PROD_STATS === 'undefined' && !V2.dataLoaded('prodstats') && !V2.protegeEchec.prodstats) pre.push('prodstats');
      if (pre.length) {
        var apres = keys;
        return V2.loadFiles(pre).then(function () { return V2.loadFiles(apres); });
      }
    }
    // 14/10/2026 — les secteurs ajoutés (UGA -> commercial) se chargent avec le commercial affecté, jamais côté OPSO.
    if (keys && keys.indexOf('pharmafrcomm') >= 0 && keys.indexOf('secteursajoutes') < 0 && !V2.conditionsCachees()) {
      keys = keys.concat(['secteursajoutes']);
    }
    if (keys && keys.indexOf('wml') >= 0 && keys.indexOf('wmlca') < 0) {
      keys = keys.concat(['wmlca']);
    }
    // TEMPS 2 : savoir QUEL jeu de ventes lire avant d'en demander un seul fichier.
    if (keys && (keys.indexOf('wmlca') >= 0 || keys.indexOf('margeclients') >= 0) && !V2._dossierVentesConnu) {
      var ensuite = keys;
      return V2._dossierVentesPret.then(function () { V2._dossierVentesConnu = true; return V2.loadFiles(ensuite); });
    }
    if (keys && keys.indexOf('clients') >= 0 && keys.indexOf('clientscond') < 0) {
      keys = keys.concat(['clientscond']);
    }
    // (pas côté OPSO : base clients Intégral, aucun écran OPSO ne l'affiche — 30/09/2026)
    if (keys && keys.indexOf('wml') >= 0 && keys.indexOf('clientsactifs') < 0 && !V2.conditionsCachees()) {
      keys = keys.concat(['clientsactifs']);
    }
    // Règle de marge privée du Pilotage : jamais les ventes sans elle (pas côté OPSO, qui n'a pas cet écran)
    if (keys && keys.indexOf('wml') >= 0 && keys.indexOf('margeprive') < 0 && !V2.conditionsCachees()) {
      keys = keys.concat(['margeprive']);
    }
    // 14/10/2026 — « Notre marge » par client : chargée avec les ventes (jeu du commercial, ou fichier complet pour la direction), jamais côté OPSO.
    // (l'attente du jeu de ventes ci-dessus la couvre : 'wmlca' accompagne toujours 'wml')
    if (keys && keys.indexOf('wml') >= 0 && keys.indexOf('margeclients') < 0 && !V2.conditionsCachees()) {
      keys = keys.concat(['margeclients']);
    }
    // OPSO : le périmètre (les adhérents) doit être en mémoire avant loadData (applyOpsoPerimeter)
    if (keys && keys.indexOf('wml') >= 0 && keys.indexOf('opsolisting') < 0 && window.V2_BRAND && window.V2_BRAND.opso) {
      keys = keys.concat(['opsolisting']);
    }
    // chemins relatifs au dossier parent crm/ (les data files sont dans crm/)
    // Jeton PROPRE aux fichiers de données, distinct du ?v= global.
    // ⚠️ Le bumper quand les DONNÉES changent — et elles viennent de changer :
    // wml-officines-data.js est passé de 27 à 16,6 Mo le 13/08/2026. Sans ce
    // bump, les téléphones qui ont déjà l'ancien fichier en cache continueraient
    // de le servir, et le lecteur compacté ne trouverait pas ses dictionnaires.
    // Pas besoin de le suivre à chaque déploiement en revanche : quand `VER` de
    // sw.js change, l'activation du service worker efface tous les caches.
    var V = '?v=20261203zc';
    V2.versionDonnees = V;   // lu par chargerScriptProtege (fiche carte)
    var promises = keys.map(function (k) {
      var src = (window.V2_DATA_BASE || '../') + DATA_FILES[k];
      if (loaded[src]) return Promise.resolve();
      if (pending[src]) return pending[src];
      var p = new Promise(function (resolve) {
        // Tous les fichiers de données vivent de nouveau dans le dépôt et
        // passent par le service worker : une seule adresse, versionnée, mise
        // en cache et servie depuis l'appareil aux ouvertures suivantes.
        // `PROTEGES` est vide depuis le 15/08 — le détour par l'adresse signée
        // n'existe plus que pour les DOCUMENTS privés (V2.ouvrirDocProtege).
        if (!PROTEGES[k]) { poserSuite([src + V], resolve); return; }

        // Fichier protégé : rangement local d'abord (clé fixe = nom + version
        // des données), adresse signée sinon. Voir texteProtege() plus haut —
        // c'est ce qui évite de retélécharger à chaque ouverture (panne 15/08).
        texteProtege(PROTEGES[k], V, function (texte) {
          poserTexte(texte, function () {
            bridge();
            // 30/11/2026 soir — marge-clients.js est PROTÉGÉ : c'est CE chemin qui le charge en production (l'appel de poser() ne le voyait pas ;
            // preuve WebKit m1 : MARGE_CLIENTS._moyEscale absent). Sans lui, un compte qui voit tout lirait dans l'espace Escale les moyennes du réseau.
            if (k === 'margeclients') V2.moyenneEscaleAppliquer();
            if (TEMOIN[k] && typeof window[TEMOIN[k]] === 'undefined') {
              console.warn('[V2] ' + PROTEGES[k] + ' chargé mais ' + TEMOIN[k] + ' absent');
              V2.protegeEchec[k] = true;
              delete pending[src];
              resolve();
              return;
            }
            delete V2.protegeEchec[k];
            loaded[src] = true;
            resolve();
          });
        }, function () {
          // texteProtege a déjà réessayé et noté l'échec — l'écran doit le
          // DIRE, pas afficher des zéros.
          V2.protegeEchec[k] = true;
          delete pending[src];
          resolve();
        });
      });
      pending[src] = p;
      return p;

      // Enchaîne les adresses UNE PAR UNE, jamais en parallèle : c'est tout
      // l'intérêt du découpage. Deux tranches lues en même temps, et le pic
      // mémoire double — on retomberait sur la panne qu'on vient de corriger.
      // Le contrôle « la donnée est-elle là ? » n'a lieu qu'à la fin.
      function poserSuite(urls, resolve) {
        var i = 0, tranchesFaites = false;
        // 18/09/2026 — NOUVEL ESSAI après une coupure pendant les tranches.
        // L'en-tête est déjà exécuté : le reposer ne fait que lever « duplicate
        // variable WML_OFFICINES » (un `const` ne se redéclare pas). On passe
        // donc directement aux tranches.
        if (k === 'wml' && window.WML_OFFICINES && window.WML_TRANCHES) i = urls.length;
        (function suivant() {
          if (i >= urls.length) {
            // Les ventes arrivent APRÈS l'en-tête, qui vient de nous dire
            // combien de tranches l'attendre. On les enchaîne à la suite.
            if (k === 'wml' && !tranchesFaites) {
              tranchesFaites = true;
              // 03/09/2026 — les tranches portent les VENTES par officine :
              // des chiffres par pharmacie, protégés. Elles ne sont plus dans
              // le dépôt : elles arrivent par adresse signée, une par une
              // (pic mémoire = une tranche), avec le rangement local.
              // 11/09/2026 (phase 3) — 28 tranches, mesurées une par une :
              // signature ~130 ms + téléchargement ~400 ms chacune = 22 s.
              // Maintenant : UNE signature pour toutes, TRANCHES_EN_VOL
              // téléchargements à la fois, mais toujours EXÉCUTÉES une par
              // une et dans l'ordre (le pic mémoire reste celui d'une tranche
              // en cours d'exécution + quelques textes en attente).
              // TEMPS 2 : un compte restreint lit d'abord l'index de SON jeu (nombre de
              // tranches + empreinte), puis ses tranches — jamais le découpage complet.
              if (V2._dossierVentes && !window.WML_TRANCHES_JEU) {
                texteProtege('wml-ventes-index.js', V, function (t) {
                  poserTexte(t, function () {
                    if (!window.WML_TRANCHES_JEU) { V2.protegeEchec[k] = true; delete pending[src]; resolve(); return; }
                    tranchesFaites = false; suivant();
                  });
                }, function () { V2.protegeEchec[k] = true; delete pending[src]; resolve(); });
                return;
              }
              var jeu = V2._dossierVentes ? window.WML_TRANCHES_JEU : null;
              var n = jeu ? jeu.n : (window.WML_TRANCHES || WML_TRANCHES_REPLI);
              var noms = [];
              for (var ti = 1; ti <= n; ti++) noms.push('wml-ventes-' + (ti < 10 ? '0' + ti : ti) + '.js');
              var rang = 0;
              // 11/09/2026 (phase 5) — l'en-tête est là (officines, dictionnaires) :
              // on le dit à l'app, qui peut dessiner l'accueil sans attendre les
              // ventes. Puis on lui donne l'avancement, tranche par tranche.
              V2.ventesProgres = { n: 0, total: n };
              canonWmlGrp();   // 30/11/2026 : noms de groupement propres AVANT le premier dessin (voir canonWmlGrp)
              if (V2.onOfficinesPretes) { try { V2.onOfficinesPretes(); } catch (e) { console.warn('[V2] onOfficinesPretes', e); } }
              // 11/09/2026 — rangées sous l'EMPREINTE des tranches (posée par
              // decouper_wml.py dans l'en-tête), pas sous le jeton de mise en
              // ligne : une mise en ligne sans nouvelles ventes ne retélécharge
              // plus rien, et de nouvelles ventes changent l'empreinte d'elles-
              // mêmes. En-tête sans empreinte (ancien découpage) : jeton V.
              var versionVentes = 'ventes-' + ((jeu && jeu.e) || window.WML_TRANCHES_EMPREINTE || V);
              // ⚠️ 18/09/2026 — on repart d'un tableau VIDE. Les tranches font
              // `push` : après un essai coupé en route, celles déjà exécutées
              // étaient comptées DEUX FOIS au nouvel essai. Prouvé au banc sous
              // WebKit : 60 ventes et 6 000 € pour 50 et 5 000 € attendus.
              window.WML_SALES = [];
              textesProteges(noms, versionVentes, TRANCHES_EN_VOL, function (texte, suite) {
                rang++;
                V2.ventesProgres = { n: rang, total: n };
                if (V2.onVentesProgres) { try { V2.onVentesProgres(rang, n); } catch (e) {} }
                poserTexte(texte, function () { if (rang >= n) finir(); else suite(); });
              }, function (nom) {
                console.warn('[V2] tranche protégée manquante : ' + nom);
                V2.protegeEchec[k] = true;
                delete pending[src];
                resolve();
              });
              return;
            }
            finir();
            return;
          }
          var url = urls[i++];
          var s = document.createElement('script');
          s.src = url; s.async = false;
          s.onload = suivant;
          s.onerror = function () {
            console.warn('[V2] échec ' + url);
            V2.protegeEchec[k] = true;
            delete pending[src];
            resolve();
          };
          document.head.appendChild(s);
        })();

        function finir() {
          bridge();   // recopie les `const` sur window (voir poser())
          var manque = TEMOIN[k] && typeof window[TEMOIN[k]] === 'undefined';
          // Pour les ventes, la présence du tableau ne suffit pas : il est créé
          // VIDE par le premier fichier et rempli par les tranches. Un tableau
          // vide ici veut dire qu'aucune tranche n'a été lue jusqu'au bout.
          if (!manque && k === 'wml') {
            manque = !(window.WML_SALES && window.WML_SALES.length);
          }
          if (manque) {
            console.warn('[V2] ' + src + ' : données absentes après ' + urls.length + ' fichier(s)');
            V2.protegeEchec[k] = true;
            delete pending[src];
            resolve();
            return;
          }
          // Un nouvel essai RÉUSSI efface l'échec noté au premier : sinon le
          // bandeau « chiffres non téléchargés » restait affiché pour rien.
          delete V2.protegeEchec[k];
          loaded[src] = true;
          resolve();
        }
      }

      // `secours` : que faire si CETTE adresse ne donne rien. Sert au rangement
      // local — une entrée de cache abîmée ne doit pas condamner le chargement,
      // on repart alors sur le téléchargement.
      function poser(url, resolve, secours) {
        var s = document.createElement('script');
        s.src = url; s.async = false;
        s.onload = function () {
          // ⚠️ 14/08/2026 — « 22 officines actives » sur l'iPhone de Will.
          // `onload` dit seulement que le navigateur a fini de lire la réponse,
          // PAS qu'elle contenait les données. Une réponse vide, tronquée, ou un
          // message d'erreur servi en HTTP 200 déclenche `onload` exactement
          // comme un fichier valide. On marquait alors le fichier « chargé »,
          // `loadData()` ne trouvait pas `WML_OFFICINES`, tombait sur les
          // vieilles tables Supabase — et l'app affichait ces données périmées
          // comme si c'était la vérité, sans un mot.
          // On vérifie donc que la donnée attendue est VRAIMENT là.
          //
          // ⚠️ ET ON APPELLE `bridge()` D'ABORD. La plupart de ces fichiers
          // déclarent `const BENCHMARK = …` / `const SAGITTA_SHORTLIST = …` :
          // une liaison lexicale, qui ne devient PAS une propriété de `window`.
          // C'est `bridge()` qui l'y recopie. Vérifier avant lui, c'est déclarer
          // en échec des fichiers parfaitement chargés — constaté le 14/08/2026
          // sur `sagitta`, qui se retéléchargeait à chaque ouverture.
          bridge();
          if (k === 'margeclients') V2.moyenneEscaleAppliquer();   // 30/11/2026 : moyennes d'Escale dans l'espace Escale (fichier complet)
          if (TEMOIN[k] && typeof window[TEMOIN[k]] === 'undefined') {
            console.warn('[V2] ' + src + ' chargé mais ' + TEMOIN[k] + ' absent — réponse vide ou tronquée');
            if (secours) { secours(); return; }
            V2.protegeEchec[k] = true;   // tout fichier de donnees, plus seulement les proteges
            delete pending[src];
            resolve();
            return;
          }
          loaded[src] = true; resolve();   // bridge() a déjà été appelé ci-dessus
        };
        s.onerror = function () {
          if (secours) { console.warn('[V2] rangement local illisible — on retélécharge'); secours(); return; }
          // Adresse obtenue mais téléchargement échoué (réseau coupé en cours,
          // adresse signée périmée) : pour un fichier protégé, c'est le même
          // résultat qu'un refus — l'écran doit le dire.
          V2.protegeEchec[k] = true;   // tout fichier de donnees, plus seulement les proteges
          // On résout SANS marquer le fichier comme chargé : c'est à l'appelant
          // de constater l'échec (V2.dataLoaded reste faux).
          // ⚠️ Et on RETIRE la promesse en attente. Sans ça, une nouvelle
          // tentative recevait cet échec déjà résolu — instantanément — au lieu
          // de relancer un vrai téléchargement. C'est ce qui transformait une
          // simple coupure réseau en boucle infinie côté écran d'accueil.
          console.warn('[V2] échec ' + src);
          delete pending[src];
          resolve();
        };
        document.head.appendChild(s);
      }
    });
    return Promise.all(promises).then(bridge);
  };
  // ── Vignettes Offilog À LA DEMANDE (11/09/2026, perf, phase 2) ────────
  // Avant : 33 Mo de base64 dans un seul fichier (offilog-img-data.js), lu en
  // entier au premier PDF. Maintenant : un JPEG par produit dans v2/oimg/,
  // lu seulement pour les produits du document en cours. Le résultat est posé
  // dans window.OFFILOG_IMG[id] (dataURL) — là où le PDF le lisait déjà.
  // Absent ou en échec → null : le rendu retombe sur l'adresse Offilog brute.
  V2.offilogImgs = function (ids) {
    var M = window.OFFILOG_IMG || (window.OFFILOG_IMG = {});
    var base = (window.V2_DATA_BASE || '../') + 'v2/oimg/';
    return Promise.all((ids || []).map(function (id) {
      id = String(id == null ? '' : id);
      if (!id || M[id] !== undefined) return Promise.resolve();
      return fetch(base + id + '.jpg').then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.blob(); })
        .then(function (b) {
          return new Promise(function (res) {
            var fr = new FileReader();
            fr.onload = function () { M[id] = fr.result; res(); };
            fr.onerror = function () { M[id] = null; res(); };
            fr.readAsDataURL(b);
          });
        })
        .catch(function () { M[id] = null; });
    }));
  };
  V2.dataLoaded = function (key) {
    if (V2.sansVentes && V2.sansVentes()) return true;   // app sans ventes : rien à attendre (sinon l'écran attendrait sans fin)
    // ⚠️ La base doit être la MÊME que celle utilisée pour charger le fichier.
    // Elle était écrite en dur ('../'), or l'app OPSO charge depuis
    // '../../crm/' : la clé cherchée ne correspondait à rien, `dataLoaded`
    // répondait toujours faux, et OPSO affichait « Données non chargées »
    // alors que les 691 officines étaient bien en mémoire.
    return loaded[(window.V2_DATA_BASE || '../') + DATA_FILES[key]] === true;
  };

  // ── Helpers métier partagés ───────────────────
  V2.sumCA = function (sales) { return sales.reduce(function (a, s) { return a + (s.mntNetHt || 0); }, 0); };
  V2.fmtEur = function (n) {
    if (typeof n !== 'number' || !isFinite(n)) return '—';   // prix inconnu → tiret (pas "0 €" trompeur)
    if (n === 0) return '0 €';
    if (Math.abs(n) >= 1000) return Math.round(n).toLocaleString('fr-FR') + ' €';
    return n.toFixed(2).replace('.', ',') + ' €';
  };
  V2.fmtK = function (n) {
    if (!isFinite(n) || !n) return '0';
    if (n >= 1e6) return (n / 1e6).toFixed(1).replace('.0', '').replace('.', ',') + ' M';
    if (n >= 1e3) return (n / 1e3).toFixed(0) + ' k';
    return Math.round(n).toLocaleString('fr-FR');
  };
  V2.fmtNum = function (n) { return (Math.round(n) || 0).toLocaleString('fr-FR'); };

  // ── MARGE NETTE OFFICINE ───────────────────────────────────────
  // Ce que la pharmacie gagne grâce à Intégral. Barème arrêté par Will le 14/09/2026,
  // sur le prix NET payé par l'officine. Vocabulaire maison : « marge nette »,
  // jamais « marge MDL » (la MDL est la marge réglementaire de l'officine, autre chose).
  //   Remboursés ≤ 4,33 € → 0,18 €/boîte · 4,33→468 € → 4,2 % · > 468 € → 19,50 €/boîte
  //   Princeps (Will, 25/09/2026) et biosimilaires (Will, 06/11/2026) remboursés : même barème.
  //   Génériques et NR (marge libre, incalculable) non calculés — la branche NR ci-dessous ne sert plus.
  V2.MARGE_NETTE = { mi: 0.042, nr: 0.15, pp: 0.18, ch: 19.50, seuilPP: 4.33, seuilCH: 468 };
  V2.margeNetteBoite = function (prixNet, remboursable) {
    var p = +prixNet || 0;
    if (!(p > 0)) return 0;
    var T = V2.MARGE_NETTE;
    if (!remboursable) return p * T.nr;
    if (p <= T.seuilPP) return T.pp;
    if (p <= T.seuilCH) return p * T.mi;
    return T.ch;
  };

  // Barème MDL France (validé mémoire) — REMBOURSABLES uniquement
  V2.margeMDLboite = function (prixNet) {
    if (!(prixNet > 0)) return 0;
    if (prixNet <= 4.33) return 0.18;
    if (prixNet <= 468) return prixNet * 0.039;
    return 19.50;
  };
})();
