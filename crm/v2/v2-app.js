/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · App — shell, routeur, login, accueil réel, recherche ⌘K
   Architecture modulaire : chaque pilier = fichier séparé (V2.pages.xxx)
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2;
  // 26/11/2026 — lecteur du réglage de groupement, posé par v2-boot.js ; même définition si ce fichier est chargé
  // sans lui (bancs d'essai tests/*.test.mjs).
  V2.enGroupement = V2.enGroupement || function () { return !!(window.V2_GROUPEMENT || (window.V2_BRAND && window.V2_BRAND.opso)); };
  V2.pages = V2.pages || {};   // registry des piliers : { home, pharma, catalogue, fiches, pilotage }
  V2.route = { name: 'home', param: null };

  var $app = function () { return document.getElementById('v2-root'); };

  // Symbole de la touche modificatrice selon l'OS (⌘ sur Mac, Ctrl ailleurs)
  var MOD = (/Mac|iPhone|iPad|iPod/.test((navigator.platform || '') + ' ' + (navigator.userAgent || ''))) ? '⌘' : 'Ctrl';

  // ── TOAST ─────────────────────────────────────
  // 26/11/2026 — planche « 22 changements », sujet 12 : 3e argument facultatif { action: 'Annuler', faire: fn, duree: ms } = un bouton de 44 px dans le message ;
  // le message reste alors 6 secondes (le temps de viser), et un toucher sur le bouton le ferme aussitôt. Sans ce 3e argument : comme avant (2,8 s, sans bouton).
  V2.toast = function (msg, variant, opt) {
    var host = document.getElementById('v2-toast-host');
    if (!host) { host = document.createElement('div'); host.id = 'v2-toast-host'; host.className = 'v2-toast-host'; document.body.appendChild(host); }
    var t = document.createElement('div');
    t.className = 'v2-toast' + (opt && opt.action ? ' v2-toast-a' : '');
    var col = variant === 'error' ? 'var(--c-rose)' : variant === 'warn' ? 'var(--c-amber)' : 'var(--c-mint)';
    t.innerHTML = '<span class="dot" style="background:' + col + '"></span><span>' + msg + '</span>';
    var fini = false, fermer = function () { if (fini) return; fini = true; t.classList.remove('show'); setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 350); };
    if (opt && opt.action) {
      var b = document.createElement('button'); b.type = 'button'; b.className = 'v2-toast-b'; b.textContent = opt.action;
      b.addEventListener('click', function () { fermer(); try { if (opt.faire) opt.faire(); } catch (e) {} });
      t.appendChild(b);
    }
    host.appendChild(t);
    requestAnimationFrame(function () { requestAnimationFrame(function () { t.classList.add('show'); }); });
    setTimeout(fermer, (opt && opt.duree) || (opt && opt.action ? 6000 : 2800));
  };

  // ── Fond de carte commun ──────────────────────
  // CARTO (light_all) exige une clé d'API depuis août 2026 : chaque tuile affiche « API KEY REQUIRED ».
  // Corrigé le 27/08/2026 sur la grande carte seule (v2-carte.js, addBaseLayer) ; le 03/10/2026 les quatre
  // autres cartes (secteur, groupements ×2, carte des groupements) le portaient encore. Même fond ici :
  // Esri « Light Gray » (gratuit, sans clé, attribution obligatoire), et si 3 tuiles échouent, le Plan IGN
  // de la Géoplateforme (service public, sans clé).
  V2.fondCarte = function (map) {
    var E = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_';
    var base = window.L.tileLayer(E + 'Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19, attribution: 'Fond : Esri, HERE, Garmin, © OpenStreetMap' }).addTo(map);
    var ref = window.L.tileLayer(E + 'Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }).addTo(map);
    var fails = 0, swapped = false;
    base.on('tileerror', function () {
      if (swapped || ++fails < 3) return;
      swapped = true;
      try { map.removeLayer(base); map.removeLayer(ref); } catch (e) {}
      window.L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png',
        { maxNativeZoom: 18, maxZoom: 19, attribution: 'Fond : IGN — Géoplateforme' }).addTo(map);
    });
  };

  // ── Bandeau « des chiffres manquent » ─────────
  // ⚠️ 14/08/2026 — Will : « ya plus aucune données sur jarvis ».
  // Depuis le 13/08 les chiffres viennent d'un espace fermé. Quand un de ces
  // fichiers ne se charge pas, l'app s'affichait ENTIÈRE avec des zéros et des
  // listes vides — rien ne disait que c'était un échec de téléchargement. Des
  // zéros muets sur un CA, c'est pire que pas d'écran du tout : on les croit.
  // `wml` a déjà son écran plein (« Données non chargées ») ; ce bandeau couvre
  // les deux autres, qui échouaient sans un mot.
  // 22/11/2026 (audit V3, D11) — le bandeau ne traduisait que 3 noms : pour les 46 autres fichiers il écrivait
  // « (pharmafrca) », « (margeclients) »… au commercial. Chaque fichier a maintenant son nom en mots simples,
  // y compris les fichiers des robots lus en direct (« prix.json »…, garde commune de v2-boot.js, D10).
  // Un nom absent de la liste ne s'affiche JAMAIS tel quel : « d’autres informations ».
  // tests/bandeau-donnees-mots-simples.test.mjs vérifie que chaque fichier connu a son nom ici.
  var LIB_PROTEGE = {
    wml: 'les officines et leurs ventes', wmlca: 'le chiffre d’affaires des officines',
    establishments: 'le chiffre d’affaires par établissement', etabventes: 'les ventes par établissement',
    grpagregats: 'les totaux par groupement', margeclients: 'notre marge par client', margeproduits: 'notre marge par produit',
    margeprive: 'les règles de marge', clientscond: 'les conditions des clientes', clientsactifs: 'les clientes actives',
    clients: 'les officines du secteur', grplogos: 'les logos des groupements', tournees: 'les tournées des établissements', horaires: 'les heures d’ouverture des officines',
    ppht: 'les prix du catalogue', tarifage: 'la date des prix', prodstats: 'les ventes par produit',
    prodstatscond: 'les conditions par produit', catcomplet: 'le catalogue complet', catgroupe: 'le catalogue du groupe',
    mktrayons: 'les rayons du catalogue', mktipprix: 'les prix Intégral du marketing', mktnr: 'les produits non remboursables du marketing',
    biosimcomplet: 'les biosimilaires', officinesinfos: 'les fiches des officines (adresse, SIREN)', ugacontours: 'les contours des UGA',
    pharmafrca: 'le chiffre d’affaires des officines de France', pharmafrseg: 'le classement des officines de France',
    pharmafrcomm: 'les commerciaux des officines de France', pharmafrcontacts: 'les contacts des officines de France', mailscomplement: 'les mails retrouvés des officines', grpprospects: 'les fiches des groupements', grpinfo: 'l\'annuaire des groupements', secteursajoutes: 'les secteurs ajoutés',
    bench: 'la comparaison des prix', benchcond: 'les conditions de la comparaison des prix',
    sagitta: 'la sélection Sagitta', sagittaprix: 'les prix Sagitta', ocpprix: 'les prix OCP', pharmazonprix: 'les prix Pharmazon', pharmazon: 'les prix Pharmazon',
    offilog: 'le catalogue Offilog', offilogcond: 'les conditions Offilog', offilogbestprix: 'les prix Offilog',
    offilogopp: 'les opportunités Offilog', offilogprixcat: 'les prix du catalogue Offilog', offilogcatopso: 'le catalogue Offilog d’OPSO',
    offilogcatalogue: 'les prix du catalogue Offilog', offilogexclus: 'les exclusions Offilog', offilognouv: 'les nouveautés Offilog',
    offilogcats: 'les rayons Offilog', offiloglive: 'le catalogue Offilog en ligne', offiloglivprix: 'les prix Offilog en ligne',
    offilogmarche: 'les ventes Offilog du marché', opsooffilogacces: 'l’accès Offilog',
    concsagitta: 'la fiche concurrent Sagitta', concocp: 'la fiche concurrent OCP', concetudes: 'les études concurrents',
    conccooper: 'la fiche concurrent Cooper', concfarmaline: 'la fiche concurrent Farmaline', concetradi: 'la fiche concurrent e-Tradi',
    concalliance: 'la fiche concurrent Alliance', concpharmafit: 'la fiche concurrent Pharmafit', conccerp: 'la fiche concurrent CERP',
    concd2p: 'la fiche concurrent D2P', concfaceocp: 'le face-à-face OCP', concepsilon: 'la fiche concurrent Epsilon', concgroupements: 'les groupements concurrents',
    drakkars: 'les prix Drakkars', cap3000: 'les prix Cap 3000', leclercpub: 'les prix publics Leclerc', drakkarspub: 'les prix publics Drakkars',
    farmalinepub: 'les prix publics Farmaline', maxiparapub: 'les prix publics Maxipara', cap3000pub: 'les prix publics Cap 3000',
    citypharmapub: 'les prix publics Citypharma',
    opsostats: 'les chiffres OPSO', opsolisting: 'les adhérents OPSO', opsoprevision: 'le plan OPSO 2027', opsocontrat: 'le suivi OPSO',
    'ansm-causes.json': 'les causes de rupture (ANSM)', 'ansm-dispo.json': 'les ruptures du jour (ANSM)', 'ansm-histo.json': 'l’historique des ruptures (ANSM)',
    'appro-source.json': 'les fournisseurs des produits', 'labo-cip.json': 'les laboratoires des produits',
    'bodacc-secteur.json': 'les annonces légales du secteur', 'brief-archive.json': 'les éditions précédentes du matin', 'brief-jour.json': 'l’édition du matin',
    'calendrier-officine.json': 'le calendrier de l’officine', 'concurrents-implantations.json': 'les implantations des concurrents',
    'correspondance-cles.json': 'la correspondance des codes', 'departements-contours.json': 'la carte des départements',
    'ema-generiques.json': 'les génériques à venir (Europe)', 'ema-penuries.json': 'les pénuries européennes', 'epidemio.json': 'les épidémies en cours',
    'generiques-bdpm.json': 'les nouveaux génériques', 'grossistes-actu.json': 'l’actualité des grossistes', 'grossistes-liens.json': 'les liens entre grossistes',
    'grossistes-points.json': 'la carte des grossistes', 'grossistes-verifie.json': 'les fiches des grossistes', 'has-avis.json': 'les avis de la HAS',
    'infos-jour.json': 'les infos du jour', 'marche-dm.json': 'le marché des dispositifs médicaux', 'marche-regional.json': 'le marché régional',
    'mitm.json': 'les médicaments d’intérêt majeur', 'national.json': 'le marché France', 'odisse.json': 'les chiffres de santé publique',
    'oimg-cut/liste.json': 'les photos de la vitrine', 'openmedic.json': 'les remboursements par produit', 'parc-officines.json': 'les ouvertures et fermetures d’officines',
    'points.json': 'la carte des groupements', 'previsions.json': 'les prévisions du marché', 'prix-futurs-archive.json': 'les baisses de prix passées',
    'prix-futurs.json': 'les baisses de prix à venir', 'prix.json': 'les baisses de prix', 'rappels-lots.json': 'les rappels de lots', 'rappels.json': 'les rappels de produits',
    'reprises.json': 'les reprises d’officines', 'saison-cip.json': 'la saison des produits'
  };
  V2.LIB_DONNEES = LIB_PROTEGE;
  // Fichier lu par la garde commune des .json (v2-boot.js) : « Réessayer » ne sait pas le relancer.
  function estJson(k) { return /\.json$/.test(k); }
  V2.bandeauDonneesManquantes = function () {
    ensureAppbarCss();
    var ex = document.getElementById('v2-databar');
    var ko = (V2.donneesProtegeesKO && V2.donneesProtegeesKO()) || [];
    if (!ko.length) { if (ex) ex.classList.remove('show'); return; }
    if (!ex) {
      ex = document.createElement('div');
      ex.id = 'v2-databar';
      ex.className = 'v2-appbar v2-appbar-data';
      document.body.appendChild(ex);
    }
    var noms = [], inconnus = 0;
    ko.forEach(function (k) {
      var n = LIB_PROTEGE[k];
      if (!n) { inconnus++; return; }
      if (noms.indexOf(n) < 0) noms.push(n);
    });
    // Au plus 3 noms : au-delà, la phrase ne se lit plus.
    var reste = Math.max(0, noms.length - 3) + inconnus;
    var tete = noms.slice(0, 3);
    if (reste) tete.push(noms.length ? 'd’autres informations' : 'une partie des informations');
    var quoi = tete.length > 1 ? tete.slice(0, -1).join(', ') + ' et ' + tete[tete.length - 1] : tete[0];
    var relancable = ko.some(function (k) { return !estJson(k); });
    ex.innerHTML =
      '<div class="v2-appbar-in">' +
        '<span class="v2-appbar-lbl">Pas pu être téléchargé : ' + quoi +
        '. Ce qui s’affiche est incomplet.</span>' +
        (relancable ? '<button class="v2-btn v2-btn-primary v2-appbar-go" onclick="V2.rechargerDonneesProtegees()">Réessayer</button>' : '') +
      '</div>';
    ex.classList.add('show');
  };
  V2.rechargerDonneesProtegees = function () {
    var ko = ((V2.donneesProtegeesKO && V2.donneesProtegeesKO()) || []).filter(function (k) { return !estJson(k); });
    if (!ko.length || !V2.loadFiles) return;
    V2.toast('Nouvelle tentative…');
    V2.loadFiles(ko).then(function () {
      var reste = ((V2.donneesProtegeesKO && V2.donneesProtegeesKO()) || []).filter(function (k) { return ko.indexOf(k) >= 0; });
      if (reste.length) V2.toast('Toujours indisponible — vérifiez votre connexion', 'error');
      else V2.toast('Chiffres récupérés');
      V2.render();
    });
  };

  // ── NAVIGATION ────────────────────────────────
  /* ── MESURE D'USAGE ────────────────────────────────────────────────
     Ajoutée le 24/08/2026. Avant, RIEN ne mesurait quel écran servait :
     aucune librairie d'audience, aucun journal de connexion, et le trafic
     de GitHub Pages ne laisse aucune trace. Compter les écritures en base
     ne mesure que ce qu'on SAISIT, pas ce qu'on CONSULTE — or l'usage
     principal du CRM est la consultation. Toute refonte se décidait donc
     à l'aveugle.

     Une ligne par ouverture d'écran, jamais deux fois le même en moins de
     5 minutes : faire des allers-retours entre deux onglets ne doit pas
     gonfler le compte.

     Nominatif — décision de Will du 24/08 : « on peut identifier qui, c'est
     pas dérangeant, au contraire ». À annoncer à l'équipe (information CNIL).

     La mesure ne doit JAMAIS casser ni ralentir l'app : pas d'await, échec
     silencieux. Une statistique perdue n'est rien ; un écran qui plante, si. */
  /* ⚠️ L'anti-doublon DOIT survivre au rechargement de page.
     Mesuré en prod le 24/08 dès les premières lignes : « home » a été compté
     deux fois à 6 secondes d'intervalle, dans la MÊME session. Cause : la
     mémoire vive (un simple objet JS) repart à vide à chaque rechargement,
     alors que la session, elle, tient dans sessionStorage.
     Conséquence, et c'est ce qui rendait la mesure trompeuse : tout
     rechargement retombe sur l'ACCUEIL, donc « home » était systématiquement
     sur-compté par rapport aux autres écrans — précisément le classement
     qu'on cherche à lire. L'état de l'anti-doublon vit donc au même endroit
     que la session. */
  function _vusLire() {
    try { return JSON.parse(sessionStorage.getItem('jarvis_vus') || '{}') || {}; }
    catch (e) { return {}; }
  }
  function _vusEcrire(m) {
    try { sessionStorage.setItem('jarvis_vus', JSON.stringify(m)); } catch (e) {}
  }
  // 27/10/2026 — chaque = true : un GESTE (pas un écran), compté à chaque fois, sans l'anti-doublon de 5 min.
  V2.mesurer = function (ecran, chaque) {
    try {
      if (!ecran || !V2.user || ecran === 'documents') return;   // 16/10/2026 : l'écran privé ne laisse aucune trace d'usage
      if (!chaque) {
        var t = Date.now();
        var vus = _vusLire();
        if (vus[ecran] && t - vus[ecran] < 5 * 60 * 1000) return;
        vus[ecran] = t;
        _vusEcrire(vus);
      }
      var c = V2.sb && V2.sb();
      if (!c) return;
      var s = '';
      try {
        s = sessionStorage.getItem('jarvis_session') || '';
        if (!s) { s = Math.random().toString(36).slice(2, 10); sessionStorage.setItem('jarvis_session', s); }
      } catch (e) { s = 'sans-stockage'; }
      c.from('usage_ecran').insert({
        ecran: ecran,
        session: s,
        user_id: V2.user.id,
        user_name: V2.user.name
      }).then(function () {}, function () {});
    } catch (e) { /* silence : la mesure ne casse jamais l'app */ }
  };

  // Le bandeau rouge de diagnostic (index.html, #__err) est posé en position:fixed
  // sur <body>, HORS de #v2-root : il ne survivait PAS au re-rendu de l'écran, mais
  // il survivait à la NAVIGATION (constaté au banc de nuit 25/09/2026, ex. l'erreur
  // d'un écran quitté restait affichée avec « [écran : X] » par-dessus l'écran
  // suivant — un diagnostic devient un mensonge dès qu'il désigne le mauvais écran).
  // On l'efface au moment où on QUITTE réellement un écran pour un autre (pas à
  // chaque re-rendu du même écran, qui doit pouvoir garder son erreur visible).
  function __clearStaleErrBanner() {
    try { var b = document.getElementById('__err'); if (b && b.parentNode) b.parentNode.removeChild(b); } catch (e) {}
  }

  V2._navStack = V2._navStack || ['home'];
  V2.go = function (name, param) {
    __clearStaleErrBanner();
    // sens de navigation (pour la transition) : si on revient sur l'écran
    // précédent de la pile → 'back', sinon → 'fwd'
    try {
      var key = name + (param ? '/' + param : '');
      var st = V2._navStack;
      if (st.length >= 2 && st[st.length - 2] === key) { st.pop(); window.__navDir = 'back'; }
      else { st.push(key); if (st.length > 30) st.shift(); window.__navDir = 'fwd'; }
    } catch (e) { window.__navDir = 'fwd'; }
    V2.route = { name: name, param: param || null };
    V2.mesurer(name);   // 24/08/2026 — mesure d'usage, silencieuse et sans await
    try { location.hash = '#' + name + (param ? '/' + encodeURIComponent(param) : ''); } catch (e) {}
    // 11/09/2026 — perf : le clic est ACCUSÉ dans cette frame (classe v2-nav →
    // curseur + filet de progression, voir v2.css), et le rendu lourd part à la
    // frame suivante : le navigateur peint d'abord, l'écran se construit ensuite.
    // Aucun appelant JS de V2.go ne lit le DOM rendu juste après (vérifié le 11/09).
    try { document.documentElement.classList.add('v2-nav'); } catch (e) {}
    var raf = window.requestAnimationFrame || function (f) { return setTimeout(f, 0); };
    raf(function () { setTimeout(function () {
      try { V2.render(); }
      finally {
        try { document.documentElement.classList.remove('v2-nav'); } catch (e) {}
        try { document.querySelector('.v2-wrap, .v2-content')?.scrollTo?.({ top: 0 }); window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) {}
      }
    }, 0); });
  };

  // Retour = UN pas en arrière dans l'historique NATIF du navigateur (incassable,
  // gère correctement A→B→A). Chaque V2.go pose un hash → une entrée d'historique ;
  // le handler 'hashchange' re-rend l'écran précédent. Repli accueil si pas d'historique.
  V2.goBack = function () {
    try {
      if (window.history && window.history.length > 1) { window.history.back(); return; }
    } catch (e) {}
    V2.go('home');
  };

  function parseHash() {
    var h = (location.hash || '').replace(/^#/, '');
    if (!h) return { name: 'home', param: null };
    var parts = h.split('/');
    // 02/10/2026 — L'Argument, la Présentation Intégral, l'Audit marge et Fiches PDF sont retirés (demande de Will) : leur ancienne adresse ramène à l'accueil.
    if (parts[0] === 'argument' || parts[0] === 'presentation' || parts[0] === 'audit' || parts[0] === 'fiches') {
      try { history.replaceState(null, '', location.pathname + location.search); } catch (e) {}
      return { name: 'home', param: null };
    }
    var param = null;
    // 14/10/2026 — #concurrents/g/<id> (fiche d'un grossiste) : le paramètre porte un « / ».
    var reste = parts[0] === 'concurrents' ? parts.slice(1).join('/') : parts[1];
    if (reste) { try { param = decodeURIComponent(reste); } catch (e) { param = reste; } }  // lien malformé → pas de crash/spinner figé
    return { name: parts[0] || 'home', param: param };
  }

  // ── SHELL (topbar) ────────────────────────────
  function topbar(opts) {
    opts = opts || {};
    var back = opts.back
      ? '<button class="v2-back" onclick="V2.goBack()">' + ICO('back', 16) + 'Retour</button>'
      : '';
    // 27/11/2026 — apps de groupement (OPSO, Essentiels) : les onglets en haut, comme JARVIS (groupements/v2/groupement-onglets.js).
    // Un écran d'onglet n'a plus de « Retour » (on change d'onglet) ; un sous-écran (fiche, paramètre, catalogue à imprimer) le garde.
    var gxO = (V2.enGroupement() && V2.groupementOnglets) ? V2.groupementOnglets : null;
    var gxIci = gxO ? gxO.ou() : null;
    if (back && gxIci && !gxIci.vue.cache && !(V2.route && V2.route.param)) back = '';
    var initials = (V2.user && V2.user.name ? V2.user.name.split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('') : 'WM').toUpperCase();
    // Le logo Intégral Pharma est TOUJOURS présent et cliquable → accueil (depuis n'importe où).
    // Sur une page interne, on l'affiche en version compacte (logo seul) à côté du bouton retour.
    var brand = '<a class="v2-brand' + (back ? ' v2-brand-compact' : '') + '" onclick="V2.go(\'home\')" title="Accueil" aria-label="Accueil">' +
      // 02/10/2026 — sur un écran interne, le chemin vers l'accueil est une maison sur fond blanc : le logo
      // (carré bleu à croix) se confondait avec le « + » de la barre. OPSO n'a pas de « + » et garde son logo.
      ((back && !V2.enGroupement())
        ? '<span class="tp-accueil"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 11.2 12 4l8.5 7.2"/><path d="M5.8 9.6V19a1 1 0 0 0 1 1h3.4v-5.2h3.6V20h3.4a1 1 0 0 0 1-1V9.6"/></svg></span>'
        : '<span class="v2-logo">' + ((V2.route && V2.route.name === 'home' && !V2.enGroupement())
          ? '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6v5h5v6h-5v5H9v-5H4V9h5z"/></svg>'
          : ICO('logo', 22)) + '</span>') +
      (back ? '' : '<span><span class="v2-brand-t">' + ((window.V2_BRAND && window.V2_BRAND.name) || 'Intégral Pharma') + '<span class="v2-brand-dot" aria-hidden="true"></span></span><br><span class="v2-brand-s">' + ((window.V2_BRAND && window.V2_BRAND.sub) || 'Espace commercial') + '</span></span>') +
      '</a>';
    // Nom de l'écran (02/10/2026) : donné par l'appelant, sinon lu dans la liste d'outils de
    // l'accueil (G4_PORTES, une seule source). Route inconnue ou sous-écran : pas de nom.
    var nom = '';
    if (back) {
      var nm = opts.nom || nomEcran(V2.route && V2.route.name);
      if (nm) nom = '<div class="tp-nom">' + esc(nm) + '</div>';
    }
    // La bascule Intégral ↔ Escale a quitté la barre : elle est la rubrique « Espace » du rail de l'accueil
    // (panneau « Mon espace » sous 1100 px), dans les deux sens (u2BlocEspace, V2.basculeEspace).
    var plus = plusItems().length
      ? '<button type="button" class="tp-plus" aria-label="Actions rapides" aria-haspopup="menu" aria-expanded="false" onclick="V2.plusMenu(this)">' + ICO('plus', 22, 2.2) + '</button>'
      : '';
    // 13/10/2026 — raccourci « Faire une remontée » de retour dans la barre (demande de Will) : une ampoule, un clic,
    // le formulaire s'ouvre. Même picto que la porte « Remontées » de l'accueil (U2_IC, une seule source). Jamais côté OPSO.
    var idee = (!V2.enGroupement() && V2.remonteeOpen)
      ? '<button type="button" class="tp-idee" title="Faire une remontée" aria-label="Faire une remontée" aria-haspopup="dialog" onclick="V2.remonteeOpen()"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + U2_IC.remontees + '</svg></button>'
      : '';
    // 18/11/2026 — coup de neuf, temps 2 (Will : « la barre de menu en haut […] qui permet de passer d'une feature à l'autre ») : sur un écran
    // interne, les outils de l'accueil en pastilles, dans l'ordre de l'accueil (V2.accueilCinq.barre). Mêmes écrans, aucun lien nouveau.
    // Jamais côté OPSO. Affichée sur ordinateur seulement, dans tous les habillages (v2.css, blocs « temps 2 » et « douze habillages ») : ailleurs, rien ne change.
    var menu = '';
    if (back && !V2.enGroupement() && V2.accueilCinq && V2.accueilCinq.barre) {
      try {
        // 20/11/2026 — l'écran Officines efface « groupements » de V2.route.param dès l'arrivée (v2-pharma.js, render) : on lit aussi la vue ouverte (V2.pharmaVueOuverte),
        // sinon la barre allumait « Officines » sur Groupements.
        var rt = V2.route || {}, grp = rt.name === 'pharma' && (rt.param === 'groupements' || (!rt.param && !!V2.pharmaVueOuverte && V2.pharmaVueOuverte() === 'groupements'));
        var lm = V2.accueilCinq.barre().map(function (t) {
          var on = t.k === 'groupements' ? grp : (rt.name === t.k && !(t.k === 'pharma' && grp));
          return '<a class="tp-m' + (on ? ' on' : '') + '" href="' + esc(t.href) + '" data-tp-act="' + esc(t.act) + '"' + (on ? ' aria-current="page"' : '') + ' onclick="return V2.topAller(event,this)">' + esc(t.nom) + '</a>';
        });
        if (lm.length) menu = '<nav class="tp-menu" aria-label="Outils">' + lm.join('') + '</nav>';
      } catch (e) { menu = ''; }
    }
    // 19/11/2026 — l'accueil à l'ordinateur : les sept premières rubriques + « Autres outils » (le rail et les widgets sont cachés par v2.css, bloc « accueil sobre »).
    // Toujours rendue ; seul le CSS décide (> 1000 px, tous les habillages). Aucune pastille `.on` : on est à l'accueil. Jamais côté OPSO.
    if (!back && !V2.enGroupement() && V2.route && V2.route.name === 'home' && V2.accueilCinq && V2.accueilCinq.barre) {
      try {
        var la = V2.accueilCinq.barre(); la = la.slice(0, nAcc(la)).map(function (t) {
          return '<a class="tp-m" href="' + esc(t.href) + '" data-tp-act="' + esc(t.act) + '" onclick="return V2.topAller(event,this)">' + esc(t.nom) + '</a>';
        });
        if (la.length) menu = '<nav class="tp-menu tp-menu-acc" aria-label="Outils">' + la.join('') +
          '<button type="button" class="tp-autres" aria-haspopup="menu" aria-expanded="false" onclick="V2.autresOutils(this)">Autres outils' + u2Ic('chev', 16, 'car') + '</button></nav>';
      } catch (e) { menu = ''; }
    }
    if (gxO) { try { menu = gxO.barre(); } catch (e) { menu = ''; } }
    return '' +
      '<div class="v2-top' + (menu ? ' tp-avec-menu' : '') + (gxO ? ' gx-top' : '') + '">' +
        '<div class="tp-g">' + back + brand + nom + '</div>' + menu +
        '<div class="tp-d">' +
          ((V2.route && V2.route.name === 'home' && V2.enGroupement()) ? '' : '<button type="button" class="v2-top-search' + ((V2.route && V2.route.name === 'home') ? ' tp-srch-acc' + ((window.V2_BRAND && window.V2_BRAND.portes) ? '' : ' tp-srch-sans') : '') + '" aria-label="Rechercher" aria-haspopup="dialog" onclick="V2.onTopSearch()">' + ICO('search', 18, 2) + '<span class="txt">Rechercher</span><kbd>' + MOD + 'K</kbd></button>') +
          idee + plus +
          '<button type="button" class="tp-avb" aria-label="Mon compte" aria-haspopup="menu" aria-expanded="false" title="' + esc(V2.user ? V2.user.name : '') + '" onclick="V2.userMenu(this)"><span class="v2-av">' + esc(initials) + '</span></button>' +
        '</div>' +
      '</div>' + (gxO ? gxO.vues() : '');
  }
  V2.topbar = topbar;

  // 19/10/2026 — au téléphone, la barre du haut part quand on descend et revient dès qu'on remonte un peu
  // (classe `v2-top-part` sur <html>, le style est dans v2-pieces.css). En haut de page elle est toujours là.
  (function () {
    if (!window.matchMedia || !window.addEventListener) return;   // fenêtre des tests (tests/*.test.mjs) : pas d'écran
    var tel = window.matchMedia('(max-width:760px)'), y0 = window.scrollY || 0, prevu = false;
    window.addEventListener('scroll', function () {
      if (prevu) return; prevu = true;
      requestAnimationFrame(function () {
        prevu = false;
        var y = window.scrollY, d = y - y0, part;
        if (!tel.matches || y < 80) part = false;
        else if (Math.abs(d) < 8 || y + window.innerHeight >= document.documentElement.scrollHeight - 2) return;   // rebond du bas de page
        else part = d > 0;
        y0 = y;
        document.documentElement.classList.toggle('v2-top-part', part);
      });
    }, { passive: true });
  })();

  // Nom de l'écran affiché dans la barre : on le lit dans G4_PORTES (la liste d'outils de l'accueil),
  // jamais recopié ici. Les portes qui ne sont qu'un raccourci (champ `js`) ne nomment pas l'écran.
  function nomEcran(route) {
    if (!route) return '';
    for (var k in G4_PORTES) {
      var d = G4_PORTES[k];
      if (d.page === route && !d.js) return d.nom;
    }
    return '';
  }
  V2.nomEcran = nomEcran;

  // Le menu « + » de la barre : deux gestes, dans cet ordre, seulement si la fonction existe dans l'espace courant.
  // 13/10/2026 — « Proposer une amélioration » en est sorti (choix de Will) : même formulaire que l'ampoule voisine.
  function plusItems() {
    // Dans le Marketing, les créations de l'espace passent en tête (v2-mkt-socle.js).
    var it = (V2.mktSocle && V2.mktSocle.plusItems) ? V2.mktSocle.plusItems() : [];
    // 26/11/2026 (Will, planche ordinateur B3) : le « + » ne propose que des créations, avec les noms de To do : « Ajouter une tâche » (le même formulaire que To do) puis « Noter un rendez-vous ».
    // « Voir les idées de l'équipe » quitte le « + » (elle ne créait rien : on la retrouve dans Le QG, menu « Autres outils »). Phirst (V2_BRAND.portes) garde ses entrées.
    if (window.V2_BRAND && window.V2_BRAND.portes) {
      if (V2.rdvGeste && V2.rdvGeste.ouvrir) it.push({ ic: 'cal', t: 'Noter un rendez-vous', f: function () { V2.rdvGeste.ouvrir(); } });
      if (V2.pages && V2.pages.remontees) it.push({ ic: 'plus', t: 'Voir les idées de l’équipe', f: function () { V2.go('remontees'); } });
      return it;
    }
    if (V2.todo && V2.todo.ajouterDepuisBarre) it.push({ ic: 'check', t: 'Ajouter une tâche', f: function () { V2.todo.ajouterDepuisBarre(); } });
    if (V2.rdvGeste && V2.rdvGeste.ouvrir) it.push({ ic: 'cal', t: 'Noter un rendez-vous', f: function () { V2.rdvGeste.ouvrir(); } });
    return it;
  }

  // Menu flottant ancré sous un bouton de la barre : Échap et clic dehors le ferment, Échap rend le focus au bouton.
  function menuBarre(id, btn, html) {
    var ex = document.getElementById(id);
    if (ex) { ex.parentNode.removeChild(ex); if (btn) btn.setAttribute('aria-expanded', 'false'); return null; }
    var m = document.createElement('div');
    m.id = id;
    m.className = 'v2-usermenu';
    m.setAttribute('role', 'menu');
    m.innerHTML = html;
    document.body.appendChild(m);
    if (btn) {
      var r = btn.getBoundingClientRect();
      m.style.top = Math.round(r.bottom + 8) + 'px';
      m.style.right = Math.max(12, Math.round(window.innerWidth - r.right)) + 'px';
      btn.setAttribute('aria-expanded', 'true');
      var f = m.querySelector('[role=menuitem]'); if (f) { try { f.focus(); } catch (e) {} }
    }
    requestAnimationFrame(function () { m.classList.add('open'); });
    setTimeout(function () {
      function close(e) {
        if (e.type === 'keydown' && e.key !== 'Escape') return;
        if (e.type === 'click' && (m.contains(e.target) || (btn && btn.contains(e.target)) || (e.target.closest && e.target.closest('.v2-av')))) return;
        if (m.parentNode) m.parentNode.removeChild(m);
        // le bouton a pu être redessiné pendant que le menu était ouvert (l'écran se repeint) : on rend le focus à son remplaçant
        var cible = btn && (btn.isConnected ? btn : document.querySelector('.v2-top .' + String(btn.className).split(' ')[0]));
        if (cible) { cible.setAttribute('aria-expanded', 'false'); if (e.type === 'keydown') { try { cible.focus(); } catch (x) {} } }
        document.removeEventListener('click', close, true);
        document.removeEventListener('keydown', close, true);
      }
      m._off = function () { document.removeEventListener('click', close, true); document.removeEventListener('keydown', close, true); };
      document.addEventListener('click', close, true);
      document.addEventListener('keydown', close, true);
    }, 0);
    return m;
  }

  V2.plusMenu = function (btn) {
    var it = plusItems();
    if (!it.length) return;
    var m = menuBarre('v2-plusmenu', btn,
      it.map(function (x, i) {
        return '<button type="button" class="v2-pm-it" role="menuitem" data-i="' + i + '">' + (x.svg || ICO(x.ic, 18, 2)) + '<span>' + x.t + '</span></button>';
      }).join(''));
    if (!m) return;
    m.addEventListener('click', function (e) {
      var b = e.target.closest && e.target.closest('.v2-pm-it');
      if (!b) return;
      var x = it[+b.getAttribute('data-i')];
      if (m._off) m._off();
      if (m.parentNode) m.parentNode.removeChild(m);
      if (btn) btn.setAttribute('aria-expanded', 'false');
      if (x) x.f();
    });
  };

  // Bascule Intégral ↔ Escale (bouton de la topbar, 15/09/2026). Le choix est
  // gardé (localStorage, en échec silencieux) pour un usage futur ; la navigation
  // elle-même se fait par l'URL, qui suffit à rester dans l'espace choisi après
  // un rechargement — pas de session cassée, `V2.user` est rechargé par l'autre app.
  // 24/09/2026 — l'espace Escale est le MÊME CRM (?espace=escale, lu dans index.html
  // avant le démarrage) : mêmes modules, données bornées à Escale. escale/v2 redirige ici.
  V2.goSpace = function (dest) {
    try { localStorage.setItem('v2-space', dest); } catch (e) {}
    location.href = dest === 'escale' ? '../../crm/v2/index.html?espace=escale' : '../../crm/v2/index.html';
  };
  // Qui a la bascule, et vers où (topbar + barre du Marketing, v2-mkt-socle.js) :
  // - un commercial Escale nommé (V2.ESCALE_COMMS) : dans les deux sens ;
  // - un compte @escalepharma.fr : vers Escale toujours, vers Intégral seulement
  //   s'il a l'accès total (`voitTousReel`) — pas le compte générique 'Escale'.
  V2.basculeEspace = function () {
    var u = V2.user || {};
    var inEscale = !!(window.V2_BRAND && window.V2_BRAND.escale);
    var ok = u.commEscale === true ||
      (/@escalepharma\.fr$/i.test(u.email || '') && (!inEscale || u.voitTousReel === true));
    if (!ok) return null;
    return { to: inEscale ? 'crm' : 'escale', label: inEscale ? 'Intégral' : 'Escale' };
  };

  // ── Sous-onglets des espaces fusionnés (Catalogue & prix / Fiches & présentation) ──
  function subnav(items, active) {
    return '<div class="v2-subnav">' + items.map(function (it) {
      return '<a class="v2-subtab' + (it[0] === active ? ' on' : '') + '" onclick="V2.go(\'' + it[0] + '\')">' + it[1] + '</a>';
    }).join('') + '</div>';
  }
  V2.priceTabs = function (active) {
    // Catalogue unifié = une seule page (pages.molecules) — plus d'onglets.
    return '';
  };
  // 23/10/2026 — « Factures OPS » (app de démonstration, données fictives) : ligne du menu du compte posée seulement si
  // la base répond oui (jarvis_acces_factures_ops, crm/v2/_sql/factures-ops-acces.sql). Aucun nom écrit ici.
  var FOPS_URL = 'https://factures-ops-demo.vercel.app/', fopsOk = null, fopsP = null;
  function fopsAcces() {
    if (fopsOk !== null) return Promise.resolve(fopsOk);
    if (fopsP) return fopsP;
    var c = V2.sb && V2.sb();
    if (!c || !V2.user || !V2.user.id) return Promise.resolve(false);
    fopsP = c.rpc('jarvis_acces_factures_ops').then(function (r) {
      fopsP = null;
      if (r && !r.error) { fopsOk = (r.data === true); return fopsOk; }
      return false;                   // échec de lecture : on redemandera, on ne conclut rien
    }).catch(function () { fopsP = null; return false; });
    return fopsP;
  }
  function fopsMenu(m) {
    fopsAcces().then(function (ok) {
      if (!ok || !m || !m.parentNode || m.querySelector('.fops-um')) return;
      var b = document.createElement('button');
      b.className = 'v2-um-item fops-um';
      b.innerHTML = ICO('list', 16, 2) + 'Factures OPS (démo à tester)';
      b.onclick = function () {
        if (m.parentNode && m.classList.contains('v2-usermenu')) m.parentNode.removeChild(m);
        window.open(FOPS_URL, '_blank', 'noopener');
      };
      var prem = m.querySelector('.v2-um-item'); if (prem) m.insertBefore(b, prem); else m.appendChild(b);
    }).catch(function () {});
  }
  // 26/11/2026 — « Groupements » : entrée du menu du compte pour le suivi des apps de groupement (Will : « pascale et moi on doit pouvoir avoir ça
  // pour les suivis groupement genre essentiel, opso etc. »). Posée seulement pour les comptes de V2.CONTACTS_GROUPEMENT (v2-comptes.js) : la liste
  // décide de l'affichage, le vrai verrou reste celui de chaque app côté serveur (jarvis_acces_essentiels, jarvis_acces_opso).
  // Un groupement de plus = une ligne dans ce tableau. Chemins relatifs : même origine, donc même session. Escale et Phirst n'en sont pas.
  // 26/11/2026 — option B, étape 9 : Essentiels Pharma passe sur la nouvelle app (même code que JARVIS, essentiels/v2/). L'ancienne
  // (essentiels-pharma/) reste servie, sans plus aucun lien depuis JARVIS : revenir en arrière = remettre cette adresse.
  // 27/11/2026 — chaque lien porte la liste d'accès de son app (clé de v2-comptes.js) et ne s'affiche que si l'adresse du compte y figure : Pauline G. ne voit que OPSO.
  var GROUPEMENTS_APPS = [
    { nom: 'Essentiels Pharma', url: '../../essentiels/v2/index.html', acces: 'essentiels' },
    { nom: 'OPSO', url: '../../opso/v2/index.html', acces: 'opso' },
    { nom: 'Aporega', url: '../../aporega/v2/index.html', acces: 'aporega' }   // 01/12/2026
  ];
  function groupementsVisibles(mail) {
    var C = window.V2_COMPTES || {};
    return GROUPEMENTS_APPS.filter(function (g) { return (C[g.acces] || []).indexOf(mail) >= 0; });
  }
  function groupementsMenu(m) {
    var mail = String((V2.user && V2.user.email) || '').toLowerCase();
    // 26/11/2026 — chez Essentiels, aucun « OPSO » à l'écran (demande de Will) : le suivi des apps se fait depuis JARVIS, pas depuis une app de groupement.
    if (V2.groupement && V2.groupement.menuGroupements === false) return;
    var apps = groupementsVisibles(mail);
    if (!m || !mail || (V2.CONTACTS_GROUPEMENT || []).indexOf(mail) < 0 || !apps.length || m.querySelector('.grp-um')) return;
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'v2-um-item grp-um'; b.setAttribute('role', 'menuitem'); b.setAttribute('aria-expanded', 'false');
    b.innerHTML = ICO('list', 16, 2) + 'Suivi des groupements';
    var l = document.createElement('div'); l.className = 'grp-um-liste'; l.hidden = true;
    l.innerHTML = apps.map(function (g) {
      return '<a class="v2-um-item" role="menuitem" style="text-decoration:none;padding-left:42px" href="' + g.url + '" target="_blank" rel="noopener">' + esc(g.nom) +
        '<span class="u2-sr">, s\'ouvre dans un nouvel onglet</span></a>';
    }).join('');
    b.onclick = function () { l.hidden = !l.hidden; b.setAttribute('aria-expanded', String(!l.hidden)); };
    var sortie = m.querySelector('.v2-um-item[onclick*="signOut"]');
    if (sortie) { m.insertBefore(b, sortie); m.insertBefore(l, sortie); } else { m.appendChild(b); m.appendChild(l); }
  }
  V2.userMenu = function (btn) {
    if (u2PanneauAvatar(btn)) return;   // accueil u2 sous 1100 px : le panneau « Mon espace » remplace ce menu
    var installed = false;
    try { installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) {}
    var m = menuBarre('v2-usermenu', btn && btn.getBoundingClientRect ? btn : null,
      '<div class="v2-um-head">' +
        '<div class="v2-um-name">' + esc(V2.user ? V2.user.name : 'Utilisateur') + '</div>' +
        (V2.user && V2.user.email ? '<div class="v2-um-mail">' + esc(V2.user.email) + '</div>' : '') +
      '</div>' +
      (installed ? '' : '<button class="v2-um-item" role="menuitem" onclick="V2.installApp()">' + ICO('plus', 16, 2) + 'Installer l\'app</button>') +
      (window.V2HAB && !V2HAB.seulBleu && !(window.V2_BRAND && window.V2_BRAND.escale) ? '<button class="v2-um-item" role="menuitem" onclick="V2HAB.menu()">' + u2Ic('palette', 16) + 'Mon habillage</button>' : '') +
      // 19/11/2026 — le rail (qui portait « Espace ») disparaît de l'accueil à l'ordinateur : la bascule Intégral ↔ Escale passe par ce menu (au-delà de 600 px ; en dessous, le panneau « Mon espace » la porte)
      ((V2.basculeEspace && V2.basculeEspace() && window.innerWidth > 600) ? '<button class="v2-um-item" role="menuitem" onclick="V2.goSpace(\'' + V2.basculeEspace().to + '\')">' + u2Ic('espace', 16) + 'Passer à l\'espace ' + esc(V2.basculeEspace().label) + '</button>' : '') +
      // 26/11/2026 — sujet 3 : à l'ordinateur (pas de « Mon espace » au-delà de 1100 px), le menu du compte pose la même question avant de déconnecter
      '<button class="v2-um-item" role="menuitem" onclick="V2.deconnexionDemander ? V2.deconnexionDemander() : V2.signOut()">' + ICO('logout', 16, 2) + 'Se déconnecter</button>' +
      // 24/08/2026 — information de l'équipe sur la mesure d'usage (obligation
      // CNIL dès lors qu'elle est nominative). Volontairement factuelle et
      // sans jargon : on dit ce qui est enregistré et à quoi ça sert, rien de plus.
      '<div class="v2-um-note">' + NOTE_USAGE + '</div>');
    // 02/10/2026 — « Rapport d'étonnement » : la ligne n'est posée que pour les comptes admis (v2-etonnement.js).
    if (m && V2.etonnement && V2.etonnement.menu) V2.etonnement.menu(m);
    // 21/10/2026 — « Listing produits 2027 » : ligne posée seulement si la base répond oui (v2-listings2027.js).
    // 22/10/2026 — « Notre marge par produit » y est fusionnée (onglets) : plus de ligne à part.
    if (m && V2.listings2027 && V2.listings2027.menu) V2.listings2027.menu(m);
    // 24/10/2026 — « Sécurité » : ligne posée seulement si la base répond oui (v2-securite.js).
    if (m && V2.securite && V2.securite.menu) V2.securite.menu(m);
    // 30/11/2026 — « Admin » (équipe, accès, santé) : ligne posée seulement si la base répond oui (v2-admin.js).
    if (m && V2.admin && V2.admin.menu) V2.admin.menu(m);
    if (m) fopsMenu(m);
    if (m) groupementsMenu(m);
  };

  // ── Partage d'un PDF (mail/WhatsApp sur mobile, sinon téléchargement) ──
  V2.canShareFiles = function () {
    try { return !!(navigator.share && navigator.canShare && navigator.canShare({ files: [new File([new Blob(['x'])], 'x.pdf', { type: 'application/pdf' })] })); } catch (e) { return false; }
  };
  V2.shareOrSaveBlob = function (blob, filename, title) {
    try {
      if (navigator.share && navigator.canShare) {
        var file = new File([blob], filename, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          // 26/11/2026 — Safari REFUSE la feuille de partage ouverte plusieurs secondes après le clic (le temps de fabriquer
          // le PDF : NotAllowedError, mesuré sous WebKit) et ce refus était avalé : « Partager » ne faisait rien.
          // Refus = encadré « Le PDF est prêt » : le partage part au clic suivant, dans le geste.
          return navigator.share({ files: [file], title: title || filename }).catch(function (e) {
            if (e && e.name === 'AbortError') return;   // feuille fermée par l'utilisateur
            V2.pdfPret(file, title || filename);
          });
        }
      }
    } catch (e) {}
    // repli : téléchargement classique
    var u = URL.createObjectURL(blob); var a = document.createElement('a');
    a.href = u; a.download = filename; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(u); }, 2000);
    return Promise.resolve();
  };
  // L'encadré « Le PDF est prêt » (posé sur <body>, en haut de l'écran : les messages de l'app et la barre du bas restent visibles)
  V2.pdfPret = function (file, title) {
    var ex = document.getElementById('v2-pdf-pret'); if (ex && ex.parentNode) ex.parentNode.removeChild(ex);
    var b = document.createElement('div'); b.id = 'v2-pdf-pret';
    b.setAttribute('role', 'dialog'); b.setAttribute('aria-labelledby', 'v2-pdf-pret-t');
    b.style.cssText = 'position:fixed;left:50%;top:max(16px,env(safe-area-inset-top));transform:translateX(-50%);z-index:250;display:flex;align-items:center;flex-wrap:wrap;gap:12px 16px;width:max-content;max-width:calc(100vw - 24px);box-sizing:border-box;padding:14px 16px 14px 20px;border-radius:16px;background:#fff;border:1px solid #BFCDE8;box-shadow:0 18px 44px -12px rgba(0,26,104,.38),0 2px 6px rgba(0,26,104,.1);color:#1A2030;font-family:var(--font,system-ui,sans-serif)';
    var bt = 'min-height:44px;padding:0 16px;font-size:15px;font-weight:700;white-space:nowrap;justify-content:center;';
    b.innerHTML = '<div style="display:flex;flex-direction:column;gap:2px;min-width:0;flex:1 1 160px"><b id="v2-pdf-pret-t" style="font-size:16px;font-weight:800">Le PDF est prêt</b><span data-nom style="font-size:14px;color:#3D4960;overflow-wrap:anywhere"></span></div>' +
      '<div style="display:flex;gap:8px;flex:1 1 auto">' +
        '<button type="button" class="v2-btn v2-btn-primary" data-pret="envoyer" style="' + bt + 'flex:1">' + ICO('spark', 15, 2) + ' Envoyer</button>' +
        '<button type="button" class="v2-btn v2-btn-ghost" data-pret="pdf" style="' + bt + 'flex:1">' + ICO('download', 15, 2) + ' Télécharger</button>' +
        '<button type="button" class="v2-btn v2-btn-ghost" data-pret="x" aria-label="Fermer" style="' + bt + 'padding:0;width:44px">' + ICO('close', 15, 2) + '</button></div>';
    b.querySelector('[data-nom]').textContent = file.name;
    var fermer = function () { if (b.parentNode) b.parentNode.removeChild(b); };
    var enregistrer = function () {
      var u = URL.createObjectURL(file), a = document.createElement('a');
      a.href = u; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
      fermer(); V2.toast('PDF enregistré dans vos téléchargements');
    };
    b.addEventListener('click', function (e) {
      var t = e.target && e.target.closest ? e.target.closest('[data-pret]') : null; if (!t) return;
      var q = t.getAttribute('data-pret');
      if (q === 'x') fermer();
      else if (q === 'pdf') enregistrer();
      else navigator.share({ files: [file], title: title || file.name }).then(fermer, function (e2) {
        if (e2 && e2.name === 'AbortError') return;
        console.error('partage du PDF', e2); enregistrer();
      });
    });
    document.body.appendChild(b);
    try { b.querySelector('[data-pret="envoyer"]').focus(); } catch (e) {}
  };

  // ── Installation PWA (écran d'accueil) ────────
  V2.installApp = function () {
    var ex = document.getElementById('v2-usermenu'); if (ex && ex.parentNode) ex.parentNode.removeChild(ex);
    var dp = window.__deferredInstall;
    if (dp && dp.prompt) { try { dp.prompt(); } catch (e) {} window.__deferredInstall = null; return; }
    var ua = navigator.userAgent || '';
    var isIOS = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
    var isWin = /Windows/i.test(ua);
    var isEdge = /Edg\//i.test(ua);
    var isFirefox = /Firefox/i.test(ua);
    // 25/11/2026 — une marque qui a sa carte (Phirst) montre la même carte sur iPhone, à la place des anciennes étapes « Installer JARVIS ».
    if (isIOS && window.V2_BRAND && window.V2_BRAND.installer) {
      var oi = document.createElement('div');
      oi.className = 'v2-inst-place';
      oi.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(16,19,28,0.55);';
      oi.innerHTML = V2.installerCarte('<button type="button" data-inst-fermer>Compris</button>');
      oi.addEventListener('click', function (e) { if (e.target === oi || (e.target.closest && e.target.closest('[data-inst-fermer]'))) oi.remove(); });
      document.body.appendChild(oi);
      return;
    }
    var steps;
    if (isIOS) {
      steps = '1. Touchez le bouton <b>Partager</b> (le carré avec une flèche ⬆) en bas de Safari<br>2. Choisissez <b>« Sur l\'écran d\'accueil »</b><br>3. Validez avec <b>Ajouter</b>';
    } else if (isFirefox) {
      steps = 'Firefox n\'installe pas les applis web sur ordinateur. Ouvrez le CRM dans <b>Microsoft Edge</b> ou <b>Google Chrome</b>, puis cliquez sur l\'icône d\'installation à droite de la barre d\'adresse.';
    } else if (isWin && isEdge) {
      steps = '1. Cliquez sur l\'icône <b>d\'installation</b> à droite de la barre d\'adresse (un écran avec une flèche)<br>2. <i>Ou</i> menu <b>···</b> (en haut à droite) → <b>Applications</b> → <b>Installer ce site en tant qu\'application</b><br>3. Confirmez avec <b>Installer</b>';
    } else if (isWin) {
      steps = '1. Cliquez sur l\'icône <b>d\'installation</b> à droite de la barre d\'adresse (un écran avec une flèche ⬇)<br>2. <i>Ou</i> menu <b>⋮</b> (en haut à droite) → <b>Caster, enregistrer et partager</b> → <b>Installer la page en tant qu\'application…</b><br>3. Confirmez avec <b>Installer</b>';
    } else {
      steps = '1. Ouvrez le menu du navigateur (<b>⋮</b> en haut à droite)<br>2. Choisissez <b>« Installer l\'application »</b> ou <b>« Ajouter à l\'écran d\'accueil »</b>';
    }
    var o = document.createElement('div');
    o.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;padding:24px;background:rgba(16,19,28,0.55);';
    o.innerHTML =
      '<div style="background:#fff;border-radius:22px;max-width:380px;width:100%;padding:26px 26px 22px;box-shadow:0 24px 60px rgba(16,19,28,.3);font-family:var(--font,system-ui)">' +
        '<img src="icons/icon-192.png" alt="" style="width:56px;height:56px;border-radius:14px;box-shadow:0 4px 12px rgba(0,80,230,.3)" />' +
        '<div style="font-size:18px;font-weight:800;letter-spacing:-.02em;margin:14px 0 6px;color:#10131C">Installer JARVIS</div>' +
        '<div style="font-size:13.5px;line-height:1.6;color:#46506A;margin-bottom:18px">' + steps + '</div>' +
        '<button class="v2-btn" style="width:100%" onclick="var p=this.closest(\'div[style]\').parentNode;p&&p.remove&&p.remove()">Compris</button>' +
      '</div>';
    o.addEventListener('click', function (e) { if (e.target === o) o.remove(); });
    document.body.appendChild(o);
  };

  // ── Barres flottantes « app » : installation (PWA) + mise à jour dispo ──
  function ensureAppbarCss() {
    if (document.getElementById('v2-appbar-css')) return;
    var s = document.createElement('style'); s.id = 'v2-appbar-css';
    s.textContent = [
      '.v2-appbar{position:fixed;left:50%;bottom:20px;transform:translate(-50%,150%);z-index:9500;width:max-content;max-width:min(560px,calc(100vw - 32px));opacity:0;transition:transform .34s cubic-bezier(.2,.8,.2,1),opacity .34s}',
      '.v2-appbar.show{transform:translate(-50%,0);opacity:1}',
      '.v2-appbar-update{bottom:20px;z-index:9600}',
      // Chiffres manquants : liseré ambre — c'est un avertissement, pas une panne.
      '.v2-appbar-data{z-index:9700}',
      '.v2-appbar-data .v2-appbar-in{border-color:var(--c-amber,#D98324)}',
      // 44 px minimum : mesuré à 43 px au premier essai, sous la cible tactile.
      '.v2-appbar-data .v2-appbar-go{min-height:44px}',
      '.v2-appbar-in{display:flex;align-items:center;gap:12px;padding:11px 12px 11px 15px;background:var(--card,#fff);border:1px solid var(--line,#E4E8F0);border-radius:16px;box-shadow:0 14px 40px rgba(16,19,28,.22)}',
      '.v2-appbar-ic{flex:none;width:34px;height:34px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:color-mix(in srgb,var(--ip-blue,#0050E6) 12%,var(--card,#fff));color:var(--ip-blue,#0050E6)}',
      '.v2-appbar-update .v2-appbar-ic{background:color-mix(in srgb,var(--c-opp,#12A150) 15%,#fff);color:var(--c-opp,#0f7a52)}',
      '.v2-appbar-lbl{flex:1;min-width:0;font-size:13px;font-weight:500;color:var(--ip-ink,#10131C);line-height:1.35}',
      '.v2-appbar-go{flex:none;white-space:nowrap}',
      '.v2-appbar-x{flex:none;border:none;background:none;cursor:pointer;color:var(--muted,#737A8C);width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center}',
      '.v2-appbar-x:hover{background:var(--card-2,#F2F5FA);color:var(--ip-ink,#10131C)}'
    ].join('');
    document.head.appendChild(s);
  }
  var SVG_REFRESH = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6"/></svg>';
  var SVG_X = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg>';

  // ── 25/11/2026 — la carte « Mettez … sur votre écran d'accueil » (Phirst, iPhone de Yann) ──
  // Activée par V2_BRAND.installer (posé dans phirst/v2/index.html seulement) : sans ce réglage, rien ne change (JARVIS).
  // Apple n'offre aucun bouton « Installer » sur iPhone : la carte montre le geste (iOS 26 : « ··· » à côté de l'adresse,
  // puis Partager). Visible sous la connexion ET en haut de l'accueil (choix cliqué de Will, 25/11/2026), sur iPhone dans
  // Safari seulement, jamais une fois l'icône posée ; « Plus tard » la range pour sept jours.
  var INST_CLE = 'v2-installer-plus-tard', INST_JOURS = 7;
  function instInstallee() {
    try { return window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches; } catch (e) { return false; }
  }
  function instSafariIphone() {
    var ua = navigator.userAgent || '';
    // Safari seulement : Chrome (CriOS), Firefox (FxiOS), Edge (EdgiOS), Opera, l'appli Google et les navigateurs intégrés n'ont pas ces étapes
    return /iPhone|iPod/.test(ua) && /Safari\//.test(ua) && !/CriOS|FxiOS|EdgiOS|OPiOS|OPT\/|GSA\/|FBAN|FBAV|Instagram|Line\//.test(ua);
  }
  function instRangee() {
    var t = 0; try { t = +localStorage.getItem(INST_CLE) || 0; } catch (e) {}
    return t > 0 && (Date.now() - t) < INST_JOURS * 86400000;
  }
  V2.installerVisible = function () {
    return !!(window.V2_BRAND && window.V2_BRAND.installer) && instSafariIphone() && !instInstallee() && !instRangee();
  };
  function instCss() {
    if (document.getElementById('v2-inst-css')) return;
    var s = document.createElement('style'); s.id = 'v2-inst-css';
    s.textContent = [
      '.v2-inst{position:relative;box-sizing:border-box;width:100%;max-width:380px;margin:0 auto;border-radius:20px;padding:18px 18px 10px;text-align:left;',
        'background:linear-gradient(180deg,#FFFFFF,var(--au-carte-b,#F7FAF8));border:1px solid var(--au-fil,#D8E7DD);',
        'box-shadow:inset 0 1px 0 #fff,0 10px 26px rgba(18,40,31,.12);overflow:hidden;color:var(--au-ink,#16281E)}',
      // L'astre de l'aube, en coin : la carte a sa source de lumière (dégradés opaques, aucun flou)
      '.v2-inst::before{content:"";position:absolute;right:-46px;top:-46px;width:130px;height:130px;border-radius:50%;pointer-events:none;',
        'background:radial-gradient(circle at 42% 30%,#FFFFFF,var(--au-astre-b,#EAF5EE) 55%,var(--au-astre-c,#C4E0CE));',
        'box-shadow:0 0 0 14px rgba(194,219,203,.35),0 0 0 30px rgba(220,233,224,.3)}',
      '.v2-inst h2{position:relative;margin:0 0 4px;font:800 19px/1.15 Archivo,var(--font,system-ui);letter-spacing:-.02em;max-width:250px;color:inherit}',
      '.v2-login .v2-inst p,.v2-inst p{position:relative;margin:0 0 12px;font-family:var(--font,system-ui);text-transform:none;letter-spacing:0;font-size:14px;line-height:1.45;color:var(--au-ink2,#3B4F43);max-width:270px}',
      '.v2-inst ol{position:relative;margin:0 0 10px;padding:0;list-style:none;counter-reset:e}',
      '.v2-inst li{counter-increment:e;display:flex;gap:10px;align-items:flex-start;font-size:15px;line-height:1.35;margin:0 0 9px}',
      '.v2-inst li::before{content:counter(e);flex:none;width:24px;height:24px;border-radius:50%;background:var(--au-pastille,#E4F1E8);color:var(--au-accent,#1A3A2E);font:800 13px/24px Archivo,var(--font,system-ui);text-align:center}',
      '.v2-inst .pic{display:inline-flex;align-items:center;justify-content:center;vertical-align:-5px;width:24px;height:22px;border-radius:6px;background:#EEF2F0;color:#0a64d8;margin:0 1px;font-weight:700}',
      '.v2-inst small{display:block;margin-top:3px;font-size:13.5px;color:var(--au-ink3,#4A5D51)}',
      '.v2-login .v2-inst p.v2-inst-note,.v2-inst p.v2-inst-note{margin:2px 0 4px;font-size:13.5px;color:var(--au-ink3,#4A5D51)}',
      '.v2-inst-pied{position:relative;display:flex;justify-content:flex-end}',
      '.v2-inst-pied button{min-height:44px;padding:0 8px;border:0;background:none;font:600 15px var(--font,system-ui);color:var(--au-accent,#1A3A2E);cursor:pointer}',
      '.v2-login.v2-login-inst{flex-direction:column;gap:16px}',
      '.v2-inst-acc{padding:12px 16px 0}',
      '@media (prefers-reduced-motion:no-preference){.v2-inst{animation:v2-inst-in 320ms cubic-bezier(.32,.72,0,1) 120ms both}',
        '@keyframes v2-inst-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}}'
    ].join('');
    document.head.appendChild(s);
  }
  // Le texte de la carte (une seule source pour la connexion, l'accueil et le menu « Installer l'app »).
  V2.installerCarte = function (pied) {
    instCss();
    var nom = esc((window.V2_BRAND && window.V2_BRAND.name) || 'JARVIS');
    var partager = '<span class="pic" aria-hidden="true"><svg width="14" height="16" viewBox="0 0 14 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M7 1v9M3.5 4.2 7 1l3.5 3.2"/><path d="M4.5 7H2.5v8h9V7h-2"/></svg></span>';
    return '<section class="v2-inst" aria-labelledby="v2-inst-t">' +
      '<h2 id="v2-inst-t">Mettez ' + nom + ' sur votre écran d’accueil</h2>' +
      '<p>Elle s’ouvrira comme une vraie application, en plein écran.</p>' +
      '<ol>' +
        '<li><span>Touchez <span class="pic" aria-hidden="true">···</span> en bas, à côté de l’adresse. <small>Pas de « ··· » ? Le bouton Partager est déjà en bas : passez à l’étape 2.</small></span></li>' +
        '<li><span>Touchez ' + partager + ' Partager, puis « Sur l’écran d’accueil ».</span></li>' +
        '<li><span>Laissez « app web » allumé, puis touchez « Ajouter ».</span></li>' +
      '</ol>' +
      '<p class="v2-inst-note">Ensuite, ouvrez ' + nom + ' depuis l’icône : il faudra vous connecter une seule fois.</p>' +
      '<div class="v2-inst-pied">' + (pied || '<button type="button" data-inst-plus-tard>Plus tard</button>') + '</div>' +
    '</section>';
  };
  V2.installerPlusTard = function () {
    try { localStorage.setItem(INST_CLE, String(Date.now())); } catch (e) {}
    var n = document.querySelectorAll('.v2-inst-place');
    for (var i = 0; i < n.length; i++) if (n[i].parentNode) n[i].parentNode.removeChild(n[i]);
    var l = document.querySelector('.v2-login-inst'); if (l) l.classList.remove('v2-login-inst');
  };
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest && e.target.closest('[data-inst-plus-tard]');
    if (b) { e.preventDefault(); V2.installerPlusTard(); }
  });

  // Proposée uniquement sur l'accueil, si installable et pas déjà installée/refusée.
  V2.installBanner = function () {
    ensureAppbarCss();
    var ex = document.getElementById('v2-installbar');
    // Une marque qui a sa carte (V2_BRAND.installer) ne montre pas aussi la barre « Installez JARVIS » : une seule invitation.
    if (window.V2_BRAND && window.V2_BRAND.installer) { if (ex) ex.classList.remove('show'); return; }
    var installed = false;
    try { installed = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) {}
    var dismissed = false; try { dismissed = localStorage.getItem('v2-install-dismissed') === '1'; } catch (e) {}
    var isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent || '');
    var canPrompt = !!window.__deferredInstall || isIOS;
    var onHome = V2.route && V2.route.name === 'home';
    var upd = document.getElementById('v2-updatebar');
    var updShowing = !!(upd && upd.classList.contains('show'));
    if (installed || dismissed || !canPrompt || !onHome || updShowing) { if (ex) ex.classList.remove('show'); return; }
    if (!ex) { ex = document.createElement('div'); ex.id = 'v2-installbar'; ex.className = 'v2-appbar v2-appbar-install'; document.body.appendChild(ex); }
    ex.innerHTML =
      '<div class="v2-appbar-in">' +
        '<span class="v2-appbar-ic">' + ICO('plus', 17, 2.2) + '</span>' +
        '<span class="v2-appbar-lbl">Installez JARVIS sur votre écran d\'accueil — comme une appli, accès direct</span>' +
        '<button class="v2-btn v2-btn-primary v2-appbar-go" onclick="V2.installApp()">Installer</button>' +
        '<button class="v2-appbar-x" title="Plus tard" aria-label="Plus tard" onclick="V2.dismissInstall()">' + SVG_X + '</button>' +
      '</div>';
    requestAnimationFrame(function () { ex.classList.add('show'); });
  };
  V2.dismissInstall = function () {
    try { localStorage.setItem('v2-install-dismissed', '1'); } catch (e) {}
    var ex = document.getElementById('v2-installbar'); if (ex) ex.classList.remove('show');
  };

  // Affichée quand un nouveau service worker a pris la main (nouvelle version déployée).
  V2.showUpdateBanner = function () {
    ensureAppbarCss();
    window.__swUpdateReady = false;
    var ib = document.getElementById('v2-installbar'); if (ib) ib.classList.remove('show'); // la MAJ prime
    var ex = document.getElementById('v2-updatebar');
    if (!ex) { ex = document.createElement('div'); ex.id = 'v2-updatebar'; ex.className = 'v2-appbar v2-appbar-update'; document.body.appendChild(ex); }
    ex.innerHTML =
      '<div class="v2-appbar-in">' +
        '<span class="v2-appbar-ic">' + SVG_REFRESH + '</span>' +
        '<span class="v2-appbar-lbl">Une nouvelle version de JARVIS est disponible</span>' +
        '<button class="v2-btn v2-btn-primary v2-appbar-go" onclick="location.reload()">Actualiser</button>' +
      '</div>';
    requestAnimationFrame(function () { ex.classList.add('show'); });
  };

  // Accent de PILIER courant : chaque écran a SA lumière (halo de tête + liserés).
  // Mappe la route vers le token var(--pil-*) correspondant ; défaut = bleu marque.
  var ROUTE_ACCENT = {
    home: 'var(--accent)', pharma: 'var(--pil-opp)',
    catalogue: 'var(--pil-cat)', pilotage: 'var(--pil-pilo)', offilog: 'var(--pil-froid)',
    groupements: 'var(--pil-fiche)', molecules: '#7C3AED',
    infos: 'var(--c-amber)', marketing: 'var(--c-rose)', sagitta: 'var(--pil-froid)',
    produits: 'var(--ip-blue)',
    // 14/10/2026 — même teal que la tuile d'accueil (halo de tête de la carte des grossistes)
    concurrents: '#0E7C86',
    // 29/09/2026 — écrans OPSO « Pharmacies » et « Meilleurs achats » (opso-pharmacies.js)
    opsopharmacies: 'var(--pil-opp)', opsoachats: 'var(--pil-cat)', opsobord: 'var(--pil-pilo)', opsoprix: 'var(--pil-fiche)', opsoprevision: 'var(--pil-fiche)'
  };
  function accentFor(name) {
    if (name === 'marketing') return V2.enGroupement() ? 'var(--pil-fiche)' : 'var(--pil-rose)';
    return ROUTE_ACCENT[name] || 'var(--accent)';
  }

  // Les données réseau n'ont pas pu être téléchargées. On le DIT, avec un
  // bouton — au lieu de retenter sans fin en silence. Un écran qui explique
  // vaut mieux qu'une app qui tourne en rond.
  function ecranDonneesIndisponibles(root) {
    root.innerHTML =
      '<div class="v2-wrap"><div class="v2-empty">' +
        '<div class="v2-empty-t">Données non chargées</div>' +
        '<div class="v2-empty-d">Les données du réseau n’ont pas pu être téléchargées ' +
        '(17 Mo). Vérifiez votre connexion — le Wi-Fi si vous pouvez — puis réessayez.</div>' +
        '<button class="v2-btn v2-btn-primary" style="min-height:48px" ' +
          'onclick="V2.render()">Réessayer</button>' +
      '</div></div>';
  }

  // Ce que le boot attendait AVANT la phase 2, pour tout écran : c'est le jeu
  // reçu par tout écran qui ne déclare pas `needs`. (wmlca est déjà attaché à wml.)
  // 28/09/2026 — `pharmafrseg` (segmentation Client A/B/C, 32 Ko) et `mktipprix`
  // (154 prix nets des offres marketing, 3,6 Ko) ont quitté le dépôt public : ils
  // rejoignent le jeu attendu par tout écran, comme le CA (`pharmafrca`). Sans la
  // segmentation, la base nationale ne dit plus qui est client — les filtres de La
  // carte et la cible des campagnes rendraient vide.
  V2.NEEDS_DEFAUT = ['bench', 'sagitta', 'prodstatscond', 'pharmafrca', 'pharmafrseg', 'pharmafrcomm', 'pharmafrcontacts', 'mailscomplement', 'grpinfo', 'mktipprix', 'wmlca', 'biosimcomplet'];
  // 30/09/2026 — Will : « [le client OPSO] doit voir uniquement ce qui concerne OPSO ». L'espace OPSO
  // ne demande que ce que ses écrans lisent (carte-opso-donnees.md) ; le reste lui est refusé
  // côté Supabase (jarvis_peut_lire_protege) : le demander afficherait « chiffres non téléchargés ».
  if (V2.enGroupement()) V2.NEEDS_DEFAUT = ['bench', 'sagitta', 'wmlca'];
  // ════ L'attente du premier lancement : « La jauge » (20/10/2026) ════
  // Mesure du 20/10 (iPhone simulé, vue « Tous », 45 tranches de ventes) : 111 s d'écran « Chargement… »
  // sans le moindre signe de vie. Will a choisi la jauge : une barre n / total, le compte « Ventes du
  // réseau : 12 sur 45 », une estimation « environ N s » dès 3 tranches, et la raison pour laquelle cette
  // attente ne revient pas à chaque ouverture. Mise à jour SANS redessiner l'écran (c1Maj).
  var C1_PHRASE = 'Vos ventes sont ensuite rangées sur cet appareil : cette attente ne revient qu’après une mise à jour des ventes.';
  function c1Style() {
    if (document.getElementById('v2c-style')) return;
    var st = document.createElement('style'); st.id = 'v2c-style';
    st.textContent = [
      'html .v2c-jauge{width:min(340px,calc(100vw - 48px));text-align:left}',
      'html .v2c-piste{position:relative;height:14px;border-radius:99px;background:var(--line-strong);overflow:hidden}',
      'html .v2c-rempli{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:99px;background:linear-gradient(90deg,var(--ip-blue-d),var(--ip-blue));transition:width .35s ease}',
      'html .v2c-piste.indet .v2c-rempli{width:38%;animation:v2cglisse 1.3s ease-in-out infinite alternate;transition:none}',
      '@keyframes v2cglisse{from{transform:translateX(0)}to{transform:translateX(163%)}}',
      '@media (prefers-reduced-motion:reduce){html .v2c-piste.indet .v2c-rempli{animation:none;width:100%}}',
      'html .v2c-ligne{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin-top:10px;font-size:15px;color:var(--ip-ink)}',
      'html .v2c-compte b{font-weight:800;color:var(--ip-blue)}',
      'html .v2c-reste{font-size:14px;color:var(--muted);white-space:nowrap}',
      'html .v2c-note{margin:12px 0 0;font-size:14px;line-height:1.45;color:var(--muted)}',
      'html .v2-boot-splash.v2c-lanc{padding:24px}',
      'html .v2-boot-splash.v2c-lanc .v2-boot-msg{font-size:15px}'
    ].join('');
    document.head.appendChild(st);
  }
  function c1Reste(n, total) {
    if (!V2._c1t0 || n < 3 || n >= total) return '';
    var par = (Date.now() - V2._c1t0) / n, s = par * (total - n) / 1000;
    if (s >= 90) return 'environ ' + Math.round(s / 60) + ' min';
    return 'environ ' + Math.max(5, Math.round(s / 5) * 5) + ' s';
  }
  function c1JaugeHtml() {
    var pr = V2.ventesProgres, indet = !pr || !pr.total;
    var n = indet ? 0 : pr.n, t = indet ? 0 : pr.total;
    return '<div class="v2c-jauge" role="progressbar" aria-label="Chargement des ventes du réseau" aria-valuemin="0" aria-valuemax="' + t + '" aria-valuenow="' + n + '">' +
      '<div class="v2c-piste' + (indet ? ' indet' : '') + '"><div class="v2c-rempli" style="' + (indet ? '' : 'width:' + Math.round(100 * n / t) + '%') + '"></div></div>' +
      '<div class="v2c-ligne"><span class="v2c-compte">' + (indet ? 'Préparation…' : 'Ventes du réseau : <b>' + n + '</b> sur ' + t) + '</span><span class="v2c-reste">' + (indet ? '' : c1Reste(n, t)) + '</span></div>' +
      '<p class="v2c-note">' + C1_PHRASE + '</p></div>';
  }
  // Met la jauge à jour SANS redessiner l'écran.
  function c1Maj() {
    var js = document.querySelectorAll('.v2c-jauge'); if (!js.length) return;
    var pr = V2.ventesProgres, indet = !pr || !pr.total;
    for (var i = 0; i < js.length; i++) {
      var j = js[i], pi = j.querySelector('.v2c-piste'), rp = j.querySelector('.v2c-rempli');
      pi.classList.toggle('indet', indet);
      if (indet) { rp.style.width = ''; continue; }
      rp.style.width = Math.round(100 * pr.n / pr.total) + '%';
      j.querySelector('.v2c-compte').innerHTML = 'Ventes du réseau : <b>' + pr.n + '</b> sur ' + pr.total;
      j.querySelector('.v2c-reste').textContent = c1Reste(pr.n, pr.total);
      j.setAttribute('aria-valuemax', pr.total); j.setAttribute('aria-valuenow', pr.n);
    }
  }
  // L'écran d'attente de l'écran demandé (premier lancement, route autre que l'accueil).
  function splashHtml() {
    var marque = ((window.V2_BRAND && window.V2_BRAND.name) || 'Intégral Pharma');
    c1Style();
    return '<div class="v2-boot-splash v2c-lanc"><div class="v2-boot-brand">' + marque + '</div>'
      + '<div class="v2-spinner"></div>'
      + '<div class="v2-boot-msg">Chargement des données réseau…</div>' + c1JaugeHtml() + '</div>';
  }
  // ── RENDER (routeur) ──────────────────────────
  V2.render = function () {
    var root = $app(); if (!root) return;
    // Pas connecté = on ne rend RIEN. V2.boot() a déjà affiché l'écran de connexion et
    // s'est arrêté là, sans jamais brancher l'écouteur `hashchange`. Or plusieurs modules
    // (profil, données réseau) rappellent V2.render() en différé : sans cette garde, ils
    // écrasaient l'écran de connexion par l'accueil. L'utilisateur voyait une app d'apparence
    // normale dont AUCUN onglet ne répondait — le clic changeait le #hash, et personne
    // n'écoutait. Même garde que V2.openCmdk plus bas.
    if (!V2.user) return;
    if (V2.route.name !== 'home' && V2.pages.home && V2.pages.home.quitter) V2.pages.home.quitter();
    injectShellStyles();
    // Les données réseau (27 Mo) ne sont plus chargées au boot : on les charge ici,
    // UNE fois, au premier rendu, derrière un écran de lancement — l'app apparaît
    // instantanément au lieu d'un écran blanc figé. loadData() (dans le .then) mappe
    // ensuite V2.pharmacies/V2.sales, donc AUCUNE page ne s'affiche sans ses données.
    if (V2.loadFiles && !V2.dataLoaded('wml') && !V2._wmlAsked) {
      V2._wmlAsked = true;
      root.innerHTML = splashHtml();
      V2.loadFiles(['wml'])
        .then(function () { return V2.loadData ? V2.loadData() : null; })
        .then(function () {
          V2._wmlAsked = false;
          // ⚠️ 13/08/2026 — la boucle infinie de l'iPhone de Will.
          // V2.loadFiles RÉSOUT sa promesse même quand le téléchargement
          // échoue, sans marquer le fichier comme chargé. Sans le contrôle
          // ci-dessous, on repartait aussitôt pour un tour ; et comme la
          // tentative ratée restait mémorisée « déjà terminée », le tour
          // suivant était instantané. Résultat : un rendu qui se rappelle
          // lui-même sans fin, et « RangeError: Maximum call stack size
          // exceeded » en bandeau rouge. Une connexion imparfaite suffisait —
          // et l'app installée y était plus exposée, son service worker ayant
          // vidé les caches au changement de version.
          // ⚠️ 14/08/2026 — `V2.donneesSecours` compte autant que `dataLoaded`.
          // Le fichier pouvait être marqué « chargé » alors qu'il était vide :
          // `loadData()` retombait sur les anciennes tables Supabase et l'app
          // affichait 22 officines au lieu de 690, sans rien dire.
          V2.ventesEnCours = false;
          if (!V2.dataLoaded('wml') || V2.donneesSecours) { ecranDonneesIndisponibles(root); return; }
          V2.render();
        });
      return;
    }
    if (V2.loadFiles && !V2.dataLoaded('wml')) {   // chargement en cours
      // 11/09/2026 (phase 5) — l'accueil n'attend plus les ventes : dès que
      // l'en-tête (officines) est là, il se dessine avec ses tuiles, et le
      // chiffre du Pilotage arrive quand les tranches sont finies (le .then
      // ci-dessus re-rend). SEUL l'accueil se rend ainsi ; tout autre écran
      // lit les ventes et attend la fin : on lui montre l'écran d'attente —
      // sans quoi un clic depuis l'accueil partiel ne montrerait rien.
      // Pas pour OPSO (son accueil met le CA groupement en tête).
      var partiel = V2.route.name === 'home' && window.WML_OFFICINES && !V2.donneesSecours
        && !V2.enGroupement();
      if (!partiel) {
        if (!root.querySelector('.v2-boot-splash')) {
          root.innerHTML = splashHtml();
        }
        return;
      }
      V2.ventesEnCours = true;
      if (!V2.pharmacies || !V2.pharmacies.length) V2.pharmacies = V2.mapOfficines ? V2.mapOfficines() : [];
    }
    // 11/09/2026 — perf : les modules différés (index.html : V2_MODULES) ne sont
    // peut-être pas tous exécutés : V2.pages serait incomplet (tuiles de l'accueil,
    // ⌘K, lien profond #rdv → accueil). On attend la fin du manifeste, puis on rend.
    if (V2._modulesEnCours) {
      if (!V2._modulesAttente) {
        V2._modulesAttente = true;
        root.innerHTML = '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement…</div></div>';
        V2.modulesPrets.then(function () { V2._modulesAttente = false; V2.render(); });
      }
      return;
    }
    // 27/11/2026 — apps de groupement : plus d'accueil à tuiles, l'app s'ouvre sur le premier onglet (groupements/v2/groupement-onglets.js).
    // Un écran fusionné (Suivi groupement → Tableau de bord, choix de Will du 27/11) : son ancienne adresse ouvre l'écran qui l'a absorbé.
    if (V2.enGroupement() && V2.groupementOnglets && V2.groupementOnglets.remplace(V2.route.name)) {
      V2.route = { name: V2.groupementOnglets.remplace(V2.route.name), param: null };
      try { history.replaceState(null, '', location.pathname + location.search + '#' + V2.route.name); } catch (e) {}
    }
    if (V2.route.name === 'home' && V2.enGroupement() && V2.groupementOnglets) {
      var gxOuv = V2.groupementOnglets.ouverture();
      if (gxOuv) {
        V2.route = { name: gxOuv, param: null };
        try { history.replaceState(null, '', location.pathname + location.search + '#' + gxOuv); } catch (e) {}
      }
    }
    var page = V2.pages[V2.route.name];
    if (!page) { V2.route.name = 'home'; page = V2.pages.home; }
    if (!page) { root.innerHTML = '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement…</div></div>'; return; }
    // 11/09/2026 (phase 2) — les données lourdes (catalogue, tables protégées)
    // ne sont plus attendues au boot. Un écran qui ne déclare rien reçoit le jeu
    // COMPLET d'avant (V2.NEEDS_DEFAUT) : aucun écran ne peut se rendre avec
    // moins de données qu'hier. Seuls les écrans audités déclarent `needs: []`.
    // Un fichier en échec (protegeEchec) ne bloque pas : l'écran se rend comme
    // avant, avec ses propres garde-fous et le bandeau « données manquantes ».
    var needs = (page.needs === undefined) ? V2.NEEDS_DEFAUT : page.needs, manque = [];
    for (var ni = 0; ni < needs.length; ni++) {
      if (!V2.dataLoaded(needs[ni]) && !(V2.protegeEchec && V2.protegeEchec[needs[ni]])) manque.push(needs[ni]);
    }
    if (manque.length) {
      if (!V2._needsAttente) {
        V2._needsAttente = true;
        root.innerHTML = '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement du catalogue…</div></div>';
        // On re-rend l'écran COURANT à l'arrivée (V2.route peut avoir changé
        // entre-temps : V2.render le relit, et redemandera ce qui manque).
        V2.loadFiles(manque).then(function () { V2._needsAttente = false; V2.render(); });
      }
      return;
    }
    // Pose la lumière du pilier courant à la racine : le halo de tête (.v2-halo,
    // frère de .v2) et tous les liserés contextuels de l'écran lisent var(--accent).
    try {
      document.documentElement.style.setProperty('--accent', V2.route.name === 'home' ? 'var(--info)' : accentFor(V2.route.name));
    } catch (e) {}
    try {
      page.render(root, V2.route.param);
    } catch (e) {
      console.error('[V2 render ' + V2.route.name + ']', e);
      root.innerHTML = topbar({ back: true }) + '<div class="v2-wrap"><div class="v2-empty"><div class="v2-empty-t">Une erreur est survenue</div><div class="v2-empty-d">' + (e && e.message ? e.message : '') + '</div><button class="v2-btn v2-btn-primary" onclick="V2.go(\'home\')">Retour à l\'accueil</button></div></div>';
    }
    if (V2.bandeauDonneesManquantes) V2.bandeauDonneesManquantes();
    if (V2.installBanner) V2.installBanner();
    // Le bouton « noter un rendez-vous » vit sur TOUS les écrans : on le
    // repose après chaque rendu, car il doit s'effacer quand une barre
    // flottante occupe déjà le bas, et sur les écrans où il ferait doublon.
    if (V2.rdvGeste) V2.rdvGeste.poser();
    if (V2.tbMaj) V2.tbMaj();   // 22/11/2026 : la barre du bas du téléphone (v2-tel.css)
    if (window.__swUpdateReady && V2.showUpdateBanner) V2.showUpdateBanner();
  };

  // ════════════════════════════════════════════
  // PAGE HOME (accueil réel B-signature)
  // ════════════════════════════════════════════
  // ── Accueil : styles premium injectés (bento + spotlight au survol) ──
  // Tout est portée sous .v2-home-x pour ne rien casser ailleurs (login, shell, OPSO).
  function injectHomeStyles() {
    if (document.getElementById('v2-home-style')) return;
    var st = document.createElement('style'); st.id = 'v2-home-style';
    st.textContent = [
      // Hero : plus d'air, halo dégradé sobre bleu→orange derrière le titre
      '.v2-home-x .v2-hero{position:relative;margin-bottom:34px;padding-top:8px}',
      // Halo hero : bleu IP (devient vert en OPSO via --ip-blue) + touche orange sobre côté droit
      '.v2-home-x .v2-hero::before{content:"";position:absolute;left:50%;top:-30px;width:min(620px,86%);height:210px;transform:translateX(-50%);pointer-events:none;z-index:-1;background:radial-gradient(60% 100% at 30% 0%,color-mix(in srgb,var(--ip-blue) 11%,transparent),transparent 78%),radial-gradient(55% 100% at 78% 10%,color-mix(in srgb,var(--c-pilo) 9%,transparent),transparent 80%)}',
      /* halo : dégradés radiaux seuls. Le filter:blur(6px) qui les adoucissait portait
         sur 620×210 px — « flou sur une grande surface », interdit (le Mac de Will plante).
         Les arrêts de dégradé ont été étirés (70→78 %, 72→80 %) pour retrouver la douceur. */
      '.v2-home-x .v2-eyebrow{background:linear-gradient(180deg,var(--card),var(--card-2));border:1px solid var(--line);padding:6px 13px;border-radius:var(--r-pill);box-shadow:var(--sh-1)}',
      '.v2-home-x .v2-hero h1{background:none}',
      '.v2-home-x .v2-hero .ac{color:var(--ip-blue)}',
      // Recherche : accent dégradé sur l\'icône, kbd plus net
      '.v2-home-x .v2-search{background:linear-gradient(180deg,var(--card),var(--card-2))}',
      '.v2-home-x .v2-search .srch-ic{width:30px;height:30px;border-radius:9px;display:flex;align-items:center;justify-content:center;background:linear-gradient(150deg,color-mix(in srgb,var(--ip-blue) 14%,var(--card)),color-mix(in srgb,var(--c-pilo) 10%,var(--card)));color:var(--ip-blue);flex-shrink:0}',
      '.v2-home-x .v2-search .srch-ic svg{color:var(--ip-blue)}',
      // Sections « moment » : filet dégradé sous le titre
      '.v2-home-x .v2-moment-h::after{background:linear-gradient(90deg,color-mix(in srgb,var(--mc,var(--line)) 40%,transparent),transparent)}',
      // Tuiles bento : spotlight qui suit la souris + liseré dégradé au survol
      '.v2-home-x .v2-pil{background:linear-gradient(180deg,var(--card),var(--card-2));transition:transform .28s var(--mo-ease-soft),box-shadow .28s var(--mo-ease-soft),border-color .28s var(--mo-ease-soft)}',
      '.v2-home-x .v2-pil::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;opacity:0;transition:opacity .3s var(--mo-ease-soft);background:radial-gradient(240px circle at var(--mx,50%) var(--my,0%),color-mix(in srgb,var(--accent) 16%,transparent),transparent 62%)}',
      '.v2-home-x .v2-pil:hover::after{opacity:1}',
      '.v2-home-x .v2-pil::before{height:100%;width:3px;top:0;left:0;right:auto;background:linear-gradient(180deg,var(--accent),color-mix(in srgb,var(--accent) 45%,transparent));transform:scaleY(1) scaleX(0);transform-origin:left center;transition:transform .3s var(--mo-ease-soft)}',
      '.v2-home-x .v2-pil:hover::before{transform:scaleY(1) scaleX(1)}',
      '.v2-home-x .v2-pil:hover{transform:translateY(-4px)}',
      // Icône : fond dégradé teinté de l\'accent de la tuile
      '.v2-home-x .v2-pil-ico{background:linear-gradient(150deg,color-mix(in srgb,var(--accent) 16%,var(--card)),color-mix(in srgb,var(--accent) 6%,var(--card)));color:var(--accent);box-shadow:0 1px 0 rgba(255,255,255,.7) inset}',
      '.v2-home-x .v2-pil-num{background:color-mix(in srgb,var(--accent) 10%,transparent);padding:3px 9px;border-radius:var(--r-pill);border:1px solid color-mix(in srgb,var(--accent) 20%,transparent)}',
      // CTA « aller » : la flèche glisse au survol
      '.v2-home-x .v2-pil-go{color:var(--accent);font-weight:700}',
      '.v2-home-x .v2-pil-go .arrow{display:inline-block;transition:transform .28s var(--mo-ease-soft)}',
      '.v2-home-x .v2-pil:hover .v2-pil-go .arrow{transform:translateX(4px)}',
      // Apparition douce en cascade
      '.v2-home-x .v2-moment,.v2-home-x .v2-hero,.v2-home-x .v2-search,.v2-home-x .v2-recent{animation:v2homeIn .5s var(--mo-ease-in) both}',
      '.v2-home-x .v2-search{animation-delay:.04s}.v2-home-x .v2-recent{animation-delay:.08s}',
      '.v2-home-x .v2-moment:nth-of-type(1){animation-delay:.10s}.v2-home-x .v2-moment:nth-of-type(2){animation-delay:.16s}.v2-home-x .v2-moment:nth-of-type(3){animation-delay:.22s}.v2-home-x .v2-moment:nth-of-type(4){animation-delay:.28s}',
      '@keyframes v2homeIn{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}',
      // Accessibilité : on coupe animations + spotlight si mouvement réduit
      '@media(prefers-reduced-motion:reduce){.v2-home-x .v2-moment,.v2-home-x .v2-hero,.v2-home-x .v2-search,.v2-home-x .v2-recent{animation:none}.v2-home-x .v2-pil,.v2-home-x .v2-pil-go .arrow{transition:none}.v2-home-x .v2-pil::after{display:none}}',
      // ─── Accueil « Launcher » (choix Will) : hero calme centré + grande recherche + 4 grandes entrées + « Autres outils » discret
      '.v2-home-x .v2-hero{text-align:center}',
      '.v2-home-x .v2-hero h1{font-size:clamp(28px,5vw,40px);font-weight:700;letter-spacing:-.02em;margin:0 0 9px}',
      '.v2-home-x .v2-hero .ac{color:var(--ip-blue)}',
      '.v2-home-x .v2-hero-sub{color:var(--muted);font-size:15px;margin:0}',
      '.v2-home-x .v2-hero-sub b{color:var(--ip-ink);font-weight:600}',
      '.v2-home-x .v2-search{height:62px;border-radius:16px}',
      '.v2-home-x .v2-search input{font-size:16px}',
      '.v2-home-x .v2-recent{justify-content:center}'
    ].join('');
    document.head.appendChild(st);
  }
  // Relances dues (demande Manon, 10/09/2026) : date saisie fiche par fiche
  // (« Prochaine relance », V2.profil scope 'client') — carte sur l'accueil
  // listant les officines en retard / à relancer aujourd'hui / bientôt.
  // Chargée une fois (cache module), l'accueil se réaffiche dès qu'elle arrive.
  var _relances = null;
  var _relancesPret = false;   // vrai dès que la lecture des relances a répondu (même vide)
  // 22/09/2026 — cascade d'entrée du « tableau vivant » : posée une seule fois
  // par session. V2.render() est rappelé quand les relances arrivent et quand
  // les ventes finissent (voir V2.onOfficinesPretes/onVentesProgres) : la
  // cascade ne doit pas se rejouer à chaque retour sur l'accueil, sinon
  // chaque re-rendu ferait clignoter la page.
  var _homeAnimJoue = false;
  // 19/09/2026 — chacun ne voit que SES relances (demande de Will : « tout le monde voit
  // celles des autres commerciaux »). Dans l'ordre : qui a posé la date (`relance_par`,
  // retenu depuis ce jour) ; pour les dates plus anciennes, le commercial de l'officine
  // (`comms`, même critère que la liste des officines) ; à défaut, le dernier auteur de
  // la fiche. `by` absent = repli local de cet appareil, donc les siennes.
  function relanceEstAMoi(o, ph) {
    var u = V2.user || {}, par = o.data.relance_par;
    if (par) return par === u.id;
    var comms = ph.comms || [];
    if (comms.length) return !!u.commercial && comms.indexOf(String(u.commercial)) >= 0;
    return o.by === undefined || o.by === u.id;
  }
  function loadRelances() {
    if (_relances || !V2.profil || !V2.profil.loadScope) return;
    _relances = [];
    V2.profil.loadScope('client').then(function (all) {
      var byId = {}; (V2.pharmacies || []).forEach(function (p) { byId[String(p.id)] = p; });
      var today0 = new Date(); today0.setHours(0, 0, 0, 0);
      var out = [];
      (all || []).forEach(function (o) {
        var d = o && o.data && o.data.relance_date; if (!d) return;
        var ph = byId[String(o.sid)]; if (!ph) return;
        if (!relanceEstAMoi(o, ph)) return;
        var dt = new Date(d + 'T00:00:00'); if (isNaN(dt.getTime())) return;
        var diff = Math.round((dt - today0) / 86400000);
        out.push({ pid: o.sid, name: ph.name || '', ville: ph.ville || '', diff: diff });
      });
      out.sort(function (a, b) { return a.diff - b.diff; });
      _relances = out; _relancesPret = true;
      // 29/10/2026 — même règle que les corrections de fiches (v2-boot.js) : l'écran Documents ne se redessine pas pour les relances.
      if (V2.render && !(V2.route && V2.route.name === 'documents')) V2.render();
    }).catch(function () { _relances = []; _relancesPret = true; });
  }
  function relancesCardHtml() {
    if (_relances == null) { loadRelances(); return ''; }
    var dus = _relances.filter(function (r) { return r.diff <= 2; }).slice(0, 8);
    if (!dus.length) return '';
    function badge(diff) {
      if (diff < 0) return { c: 'var(--c-rose)', t: diff === -1 ? 'Retard : hier' : 'Retard : J' + diff };
      if (diff === 0) return { c: 'var(--c-amber)', t: 'Aujourd\'hui' };
      return { c: 'var(--c-mint)', t: 'Dans ' + diff + 'j' };
    }
    return '<div class="v2-card" style="margin-bottom:16px;padding:16px 18px">' +
      '<div style="font-size:13px;font-weight:800;letter-spacing:-.01em;color:var(--ip-ink);margin-bottom:10px">À relancer</div>' +
      dus.map(function (r) {
        var b = badge(r.diff);
        return '<a onclick="V2.go(\'pharma\',\'' + esc(String(r.pid)) + '\')" style="display:flex;align-items:center;gap:10px;padding:8px 0;text-decoration:none;color:inherit;cursor:pointer;border-top:1px solid var(--line);font-size:13.5px">' +
          '<span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc(r.name) + '</span>' +
          '<span style="flex:none;font-size:11px;font-weight:700;color:' + b.c + '">' + b.t + '</span></a>';
      }).join('') +
      '</div>';
  }
  // ════════════════════════════════════════════
  // ACCUEIL u2 « le rail » (choisi par Will le 02/10/2026 ; remplace q1, lui-même venu de g4 validé le 30/09/2026)
  // Même accueil pour tous : les outils sont rangés selon le nombre total
  // d'ouvertures de l'équipe (table usage_ecran, lue par la fonction Supabase
  // accueil_ouvertures, qui ne rend que des totaux). Le RANG seul est affiché :
  // jamais de chiffre d'ouvertures ni de nom de personne. Hors OPSO uniquement.
  // ════════════════════════════════════════════
  // Ordre de repli (mesure du 30/09/2026), utilisé tant que le vrai classement n'est pas là.
  // 16/10/2026 — « Documents » : 1 232 documents des grossistes, groupements et laboratoires, visibles par le compte de Will SEUL.
  // La porte et l'entrée ⌘K n'existent que si la fonction Supabase documents_acces_ok() a rendu true (liée à son identifiant, pas au rôle admin).
  // Réponse gardée en mémoire et en sessionStorage (clé par utilisateur), jamais en localStorage. Par défaut : cachée, donc aucun clignotement pour les autres.
  var _docAcc = { uid: null, ok: false, vu: false, p: null };
  function docCle() { return 'jarvis_doc_acces:' + ((V2.user && V2.user.id) || ''); }
  function docOk() {
    if (!V2.user || !V2.user.id || V2.enGroupement()) return false;
    if (_docAcc.uid !== V2.user.id) {
      _docAcc = { uid: V2.user.id, ok: false, vu: false, p: null };
      try { var m = sessionStorage.getItem(docCle()); if (m === '1' || m === '0') { _docAcc.ok = (m === '1'); _docAcc.vu = true; } } catch (e) {}
    }
    return _docAcc.ok;
  }
  // Rend une promesse { true | false | null } ; une seule question par utilisateur et par session. Un échec (réseau, réponse illisible) rend null SANS le mémoriser : nouvelle tentative au prochain appel.
  V2.documentsVerifier = function () {
    docOk();
    if (!V2.user || !V2.user.id || V2.enGroupement()) return Promise.resolve(false);
    if (_docAcc.vu) return Promise.resolve(_docAcc.ok);
    if (_docAcc.p) return _docAcc.p;
    var uid = _docAcc.uid, c = V2.sb && V2.sb();
    if (!c || !c.rpc) return Promise.resolve(null);
    var acc = _docAcc;
    acc.p = Promise.resolve(c.rpc('documents_acces_ok')).then(function (r) {
      acc.p = null;
      if (!r || r.error || typeof r.data !== 'boolean') return null;
      acc.vu = true; acc.ok = (r.data === true);
      try { sessionStorage.setItem('jarvis_doc_acces:' + uid, acc.ok ? '1' : '0'); } catch (e) {}
      if (acc.ok && _docAcc === acc) {
        cmdkIdx = null;   // l'index ⌘K se refait avec l'entrée « Documents »
        if (_u2.monte && V2.route && V2.route.name === 'home') u2Redessiner();   // l'accueil se redessine si on y est encore
      }
      return acc.ok;
    }, function () { acc.p = null; return null; });
    return acc.p;
  };
  V2.documentsAcces = docOk;
  // 16/10/2026 — Will : « il faut leur faire comprendre qu'ils ont une version upgrade dès qu'ils se connecteront ».
  // Le groupe restreint (Documents ouvert par documents_acces_ok()) voit UNE fois par appareil, à l'accueil, ce qui s'est ouvert pour lui.
  // Aucun nom écrit ici : chaque ligne n'apparaît que si la base dit oui (Documents, voit_tous_commerciaux, jarvis_acces_marge_produits()).
  // Will, qui a ouvert ces accès, ne le voit pas. Toute fermeture le range (clé locale par utilisateur).
  // 30/10/2026 — la direction régionale (DR) non plus : Documents s'ouvre pour elle, mais elle voit déjà tout, et « Will vous a ouvert… » serait faux.
  var BV_CLE = 'jarvis_bienvenue_groupe_20261016:';
  var BV_SANS = '68143788-cd36-4b56-a827-09a0820e04c6';
  var _bvEnCours = false;
  function bvGroupe() {
    var u = V2.user;
    if (_bvEnCours || !u || !u.id || u.commercial === 'Will' || u.id === BV_SANS || V2.enGroupement()) return;
    try { if (localStorage.getItem(BV_CLE + u.id) === '1') return; } catch (e) {}
    _bvEnCours = true;
    V2.documentsVerifier().then(function (doc) {
      if (doc !== true || !V2.user || V2.user.id !== u.id) { _bvEnCours = false; return; }
      var c = V2.sb && V2.sb();
      var marge = (c && c.rpc) ? Promise.resolve(c.rpc('jarvis_acces_marge_produits')).then(function (r) { return !!(r && !r.error && r.data === true); }, function () { return false; }) : Promise.resolve(false);
      return marge.then(function (mp) {
        if (V2.user && V2.user.id === u.id && V2.route && V2.route.name === 'home') bvOuvrir(V2.user, mp); else _bvEnCours = false;
      });
    }, function () { _bvEnCours = false; });
  }
  function bvOuvrir(u, marge) {
    var items = [];
    if (u.voitTousReel) items.push({ ic: u2Ic('pilotage', 22), t: 'Les ventes de toute l\'équipe', d: 'Le Pilotage vous montre maintenant les ventes de chaque commercial, plus seulement les vôtres.', ou: 'Accueil › Pilotage', go: 'pilotage', b: 'Ouvrir le Pilotage' });
    items.push({ ic: u2Ic('documents', 22), t: 'Documents', d: 'Les tarifs, conditions et catalogues, rangés en deux familles : grossistes et parapharmacie.', ou: 'Accueil › Documents', go: 'documents', b: 'Ouvrir Documents' });
    if (marge) items.push({ ic: ICO('euro', 22, 1.75), t: 'Listing produits 2027', d: 'Les listings à proposer en janvier 2027, ce que chaque produit nous rapporte et la vue par officine.', ou: 'le menu à votre nom, en haut à droite', go: 'listings2027', b: 'Ouvrir le listing' });
    var nb = ['', 'un outil', 'deux outils', 'trois outils'][items.length] || (items.length + ' outils');
    var prenom = String(u.name || '').trim().split(/\s+/)[0];
    bvStyle();
    var avant = document.activeElement;
    var fond = document.createElement('div'); fond.className = 'bv-fond'; fond.id = 'bv-fond';
    fond.innerHTML = '<div class="bv" role="dialog" aria-modal="true" aria-labelledby="bv-t" aria-describedby="bv-s">' +
      '<span class="bv-badge">Accès élargi</span>' +
      '<h2 class="bv-t" id="bv-t">' + (prenom ? esc(prenom) + ', votre' : 'Votre') + ' JARVIS passe en accès complet</h2>' +
      '<p class="bv-s" id="bv-s">Will vous a ouvert ' + nb + ', réservés à un petit groupe. Voici où les trouver.</p>' +
      '<ul class="bv-liste">' + items.map(function (it) {
        return '<li class="bv-it"><span class="bv-ic">' + it.ic + '</span><div class="bv-tx"><b>' + it.t + '</b><p>' + it.d + '</p><span class="bv-ou">Où : ' + it.ou + '</span></div>' +
          '<button type="button" class="v2-btn v2-btn-ghost bv-go" data-bv-go="' + it.go + '">' + it.b + '</button></li>';
      }).join('') + '</ul>' +
      '<div class="bv-pied"><button type="button" class="v2-btn v2-btn-primary" data-bv-ok>C\'est noté</button></div>' +
      '</div>';
    function fermer(vers) {
      try { localStorage.setItem(BV_CLE + u.id, '1'); } catch (e) {}
      document.removeEventListener('keydown', touche, true);
      if (fond.parentNode) fond.parentNode.removeChild(fond);
      _bvEnCours = false;
      if (vers) V2.go(vers);
      else if (avant && avant.focus && document.contains(avant)) { try { avant.focus(); } catch (e) {} }
    }
    function touche(e) {
      if (e.key === 'Escape') { e.preventDefault(); fermer(); return; }
      if (e.key !== 'Tab') return;
      var f = fond.querySelectorAll('button'); if (!f.length) return;
      var a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    fond.addEventListener('click', function (e) {
      var g = e.target.closest && e.target.closest('[data-bv-go]');
      if (g) { fermer(g.getAttribute('data-bv-go')); return; }
      if (e.target === fond || (e.target.closest && e.target.closest('[data-bv-ok]'))) fermer();
    });
    document.addEventListener('keydown', touche, true);
    document.body.appendChild(fond);   // sur <body> : la racine de l'app porte une transformation qui collerait un « fixed » à la page (voir u2-hors)
    var ok = fond.querySelector('[data-bv-ok]'); if (ok) { try { ok.focus({ preventScroll: true }); } catch (e) { ok.focus(); } }
  }
  function bvStyle() {
    if (document.getElementById('bv-style')) return;
    var s = document.createElement('style'); s.id = 'bv-style';
    s.textContent = [
      '.bv-fond{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;overflow:auto;background:rgba(16,19,28,.46)}',
      // la lumière vient d'en haut à gauche : halo bleu pâle sur le blanc de la carte, liseré clair en haut
      '.bv{position:relative;box-sizing:border-box;width:min(580px,100%);max-height:calc(100vh - 32px);overflow:auto;margin:auto;padding:30px 30px 24px;border-radius:24px;font-family:var(--font);color:var(--ip-ink);' +
        'background:radial-gradient(130% 75% at 0% 0%,var(--halo) 0%,rgba(233,240,255,0) 62%),var(--card);box-shadow:inset 0 1px 0 #fff,var(--sh-pop);animation:bv-in .34s cubic-bezier(.2,.8,.2,1) both}',
      '@keyframes bv-in{from{transform:translateY(14px) scale(.985)}to{transform:none}}',
      '.bv-badge{display:inline-flex;align-items:center;padding:6px 11px;border-radius:999px;background:var(--card);border:1px solid rgba(0,80,230,.2);color:var(--ip-blue-d);font-size:12px;font-weight:700;letter-spacing:.06em;text-transform:uppercase}',
      '.bv-t{margin:16px 0 8px;font-size:27px;line-height:1.15;font-weight:800;letter-spacing:-.02em;color:var(--ip-ink)}',
      '.bv-s{margin:0 0 20px;font-size:15.5px;line-height:1.5;color:var(--ip-ink-2)}',
      '.bv-liste{list-style:none;margin:0;padding:0;display:grid;gap:10px}',
      '.bv-it{display:grid;grid-template-columns:46px minmax(0,1fr) auto;gap:14px;align-items:center;padding:14px 14px 14px 16px;border-radius:16px;background:var(--card);border:1px solid var(--line-strong);box-shadow:0 1px 2px rgba(16,19,28,.05)}',
      '.bv-ic{display:grid;place-items:center;width:46px;height:46px;border-radius:13px;background:var(--halo);color:var(--ip-blue)}',
      '.bv-ic svg{width:22px;height:22px;fill:none;stroke:currentColor}',
      '.bv-tx b{display:block;font-size:16px;font-weight:700;color:var(--ip-ink)}',
      '.bv-tx p{margin:3px 0 5px;font-size:14px;line-height:1.45;color:var(--ip-ink-2)}',
      '.bv-ou{display:block;font-size:12.5px;line-height:1.4;font-weight:600;color:var(--muted)}',
      '.bv .v2-btn{min-height:44px;white-space:nowrap}',
      '.bv-pied{display:flex;justify-content:flex-end;margin-top:18px}',
      '@media (max-width:560px){.bv{padding:22px 18px 18px;border-radius:20px}.bv-t{font-size:23px}.bv-it{grid-template-columns:42px minmax(0,1fr);align-items:start;gap:12px;padding:14px}.bv-ic{width:42px;height:42px}.bv-go{grid-column:1/-1;width:100%}.bv-pied .v2-btn{width:100%}}',
      '@media (prefers-reduced-motion:reduce){.bv{animation:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }
  var G4_REPLI = ['pharma', 'produits', 'pilotage', 'marketing', 'mallette', 'infos', 'rdv', 'carte', 'tournees', 'appro', 'todo', 'blocnotes', 'biosimilaires', 'offilog', 'concurrents', 'remontees', 'discussion', 'marchefr', 'carteGrp', 'lgo', 'documents', 'doccom', 'academy'];
  // 02/10/2026 — Will : « supprimer audit, fiches pdf, l'argument, audit marge, réforme 2027, présentation intégral » : ces six outils
  // n'existent plus nulle part (ni porte, ni écran). Un réglage enregistré qui les cite encore est écarté par u2Net.
  // k = nom de la route mesurée par V2.mesurer (= `ecran` côté base) ; page = écran qui doit exister.
  var G4_PORTES = {
    pharma: { fam: 'accueil', ico: 'officines', nom: 'Officines', ph: 'La fiche de chaque client et prospect', page: 'pharma' },
    produits: { fam: 'accueil', ico: 'catalogue', nom: 'Catalogue produits', ph: 'Prix et stock des 7 établissements', page: 'produits' },
    pilotage: { fam: 'accueil', ico: 'pilotage', nom: 'Pilotage', ph: 'CA, marge et objectifs', page: 'pilotage' },
    marketing: { fam: 'accueil', ico: 'marketing', nom: 'Marketing', ph: 'Supports, sélections, LinkedIn', page: 'marketing' },
    infos: { fam: 'accueil', ico: 'infos', nom: 'Infos du matin', ph: 'Le brief du jour', page: 'infos' },
    rdv: { fam: 'direct', ico: 'rdv', nom: 'Rendez-vous', ph: 'Demander et suivre vos rendez-vous', page: 'rdv' },
    carte: { fam: 'accueil', ico: 'carte', nom: 'La carte', ph: 'Clients, prospects et votre tournée', page: 'carte' },
    appro: { fam: 'dev', ico: 'appro', nom: 'Appro Intégral', ph: 'Couverture de stock et ruptures', page: 'appro' },
    todo: { fam: 'accueil', ico: 'todo', nom: 'To do list', ph: 'Rendez-vous à demander, remerciements, ouvertures', page: 'todo' },
    // 16/10/2026 — Bloc-notes : notes écrites ou vocales au fil de la journée ; le robot du soir propose les mises à jour du CRM. Privé à chacun, jamais côté OPSO (voir u2Cles).
    blocnotes: { fam: 'dev', ico: 'blocnotes', nom: 'Bloc-notes', ph: 'Écrire ou dicter au fil de la journée ; le robot met le CRM à jour le soir', page: 'blocnotes' },
    biosimilaires: { fam: 'direct', ico: 'biosim', nom: 'Biosimilaires', ph: 'Les biosimilaires et leurs références', page: 'biosimilaires' },
    offilog: { fam: 'accueil', ico: 'offilog', nom: 'Offilog', ph: 'La centrale parapharmacie', page: 'offilog' },
    concurrents: { fam: 'direct', ico: 'concurrents', nom: 'Concurrents', ph: 'Ce que font les autres', page: 'concurrents' },
    remontees: { fam: 'dev', ico: 'remontees', nom: 'Le QG', ph: 'Messages, sujets et remontées de l\'équipe', page: 'remontees' },
    // 14/10/2026 — fil de discussion de l'équipe (idée d'une commerciale). L'écran n'est chargé que hors espace OPSO : sans lui, pas de porte.
    discussion: { fam: 'dev', ico: 'discussion', nom: 'Le QG', ph: 'Messages, sujets et remontées de l\'équipe', page: 'discussion' },
    marchefr: { fam: 'dev', ico: 'marche', nom: 'Le marché', ph: 'Le marché français d\'une référence, région par région', page: 'marchefr' },
    carteGrp: { fam: 'dev', ico: 'carte-grp', nom: 'Carte des groupements', ph: 'Où sont les adhérents de chaque groupement', page: 'carteGrp' },
    // 16/10/2026 — La Mallette : les documents à envoyer (catalogues, fiches, pas-à-pas, listings), en un seul PDF ou séparés, avec le mail. Choix de Will (maquette m1).
    mallette: { fam: 'dev', ico: 'mallette', nom: 'La Mallette', ph: 'Les documents à envoyer, en un seul PDF ou séparés', page: 'mallette' },
    // 16/10/2026 — Documents : le classement des grossistes, groupements et laboratoires, consultable depuis l'iPhone. Porte visible seulement si documents_acces_ok() = true (voir docOk).
    documents: { fam: 'accueil', ico: 'documents', nom: 'Documents', ph: 'Tarifs, conditions et catalogues, rangés par dossier', page: 'documents' },
    // 22/11/2026 — Documents commerciaux (v2-doccom.js) : les PDF à montrer ou envoyer aux pharmacies. Menu principal juste après Offilog (V2.accueilCinq.barre), en tête du « Menu » au téléphone. Jamais OPSO ni Escale (u2Cles).
    doccom: { fam: 'accueil', ico: 'doccom', nom: 'Documents commerciaux', ph: 'Les PDF à montrer ou à envoyer aux pharmacies', page: 'doccom' },
    lgo: { fam: 'direct', ico: 'lgo', nom: 'Logiciels officine', ph: 'Importer le catalogue dans chaque logiciel', page: 'lgo' },
    // JARVIS Academy : lien externe (Q_ACADEMY), dans « Communiquer et progresser » ; pas d'écran de l'app (page: null).
    academy: { fam: 'dev', ico: 'academy', nom: 'JARVIS Academy', ph: 'Se former à l\'outil, pas à pas', page: null },
    // 10/11/2026 — Tournées : le classement des tournées de livraison (v2-tournees.js). Le groupe (`fam`) dépend de la personne : l'équipe OPS l'a sur l'accueil, tous les autres comptes (hors rôle opso) dans « En développement ».
    tournees: { fam: 'dev', ico: 'tournees', nom: 'Tournées', ph: 'Quelle tournée de livraison travailler en premier', page: 'tournees' }
  };
  // 20/11/2026 — Phirst (phirst/v2) donne ses propres portes par window.V2_BRAND.portes ; sans ce réglage (JARVIS, Escale, OPSO), rien ne change.
  if (window.V2_BRAND && window.V2_BRAND.portes) { G4_PORTES = window.V2_BRAND.portes; G4_REPLI = Object.keys(G4_PORTES); }
  // 10/11/2026 (Will) — équipe OPS : liste dans v2-comptes.js depuis le 20/11/2026 (absente sous Phirst : liste vide). Écran ouvert à tout compte connecté hors rôle opso ; ceci ne décide QUE de l'endroit de l'entrée.
  var TOURN_EQUIPE = (window.V2_COMPTES && window.V2_COMPTES.tournees) || [];
  V2.tourneesEquipe = function () { return !!(V2.user && TOURN_EQUIPE.indexOf(String(V2.user.email || '').toLowerCase()) >= 0); };
  // 27/11/2026 — équipe CPR : l'écran Tournées s'ouvre sur CPR (liste tourneesCpr de v2-comptes.js) ; les autres comptes sur OPS.
  var TOURN_CPR = (window.V2_COMPTES && window.V2_COMPTES.tourneesCpr) || [];
  V2.tourneesCpr = function () { return !!(V2.user && TOURN_CPR.indexOf(String(V2.user.email || '').toLowerCase()) >= 0); };
  function tournInterdit() { return !!(V2.enGroupement() || (V2.user && (V2.user.opsoOnly || V2.user.role === 'opso'))); }
  if (G4_PORTES.tournees) Object.defineProperty(G4_PORTES.tournees, 'fam', { enumerable: true, get: function () { return V2.tourneesEquipe() ? 'accueil' : 'dev'; } });
  var G4_CLE_ORDRE = 'jarvis_accueil_ordre2';
  var _g4Ordre = null;        // [{e, o, p}] : écran, ouvertures, personnes (jamais affichés)
  var _g4Demande = false;     // un seul appel réseau par chargement de page
  var _g4Esc = {};            // textes Escale des portes Officines et Pilotage
  function g4OrdreNormalise(rows) {
    // Anciens noms d'un même écran : « marche » avant « marchefr », « grossistes »
    // redirige vers Concurrents, « molecules » (Catalogue & prix par produit,
    // sans porte) compte pour Catalogue produits. Ouvertures additionnées ; personnes = le plus
    // grand des deux (deux listes de personnes ne s'additionnent pas).
    var ALIAS = { marche: 'marchefr', grossistes: 'concurrents', molecules: 'produits' };
    var par = {}, out = [];
    (rows || []).forEach(function (r) {
      if (!r || !r.ecran || r.ecran === 'home') return;
      var e = ALIAS[r.ecran] || String(r.ecran);
      var o = Number(r.ouvertures) || 0, p = Number(r.personnes) || 0;
      if (par[e]) { par[e].o += o; par[e].p = Math.max(par[e].p, p); }
      else { par[e] = { e: e, o: o, p: p }; out.push(par[e]); }
    });
    return out;
  }
  // Le classement vient d'abord du cache de la session ; sinon l'ordre de repli
  // s'affiche tout de suite et la demande part sans bloquer. Toute erreur reste
  // silencieuse : l'accueil n'est jamais vide et n'affiche jamais d'erreur.
  function g4ChargerOrdre() {
    if (_g4Ordre) return;
    try {
      var c = sessionStorage.getItem(G4_CLE_ORDRE);
      if (c) { var a = JSON.parse(c); if (a && a.length) { _g4Ordre = a; return; } }
    } catch (e) {}
    if (_g4Demande || !V2.user) return;
    _g4Demande = true;
    try {
      var sb = V2.sb && V2.sb();
      if (!sb || !sb.rpc) return;
      sb.rpc('accueil_ouvertures').then(function (r) {
        try {
          var rows = g4OrdreNormalise(r && r.data);
          if (!rows.length) return;
          _g4Ordre = rows;
          try { sessionStorage.setItem(G4_CLE_ORDRE, JSON.stringify(rows)); } catch (e) {}
          g4Rafraichir();
        } catch (e) {}
      }, function () {});
    } catch (e) {}
  }
  // Nombre d'ouvertures décroissant, puis nombre de personnes ; une porte absente
  // du classement passe après celles qui y sont, dans l'ordre de repli.
  function g4Classer(cles) {
    var info = {};
    (_g4Ordre || []).forEach(function (r) { info[r.e] = r; });
    return cles.slice().sort(function (a, b) {
      var ia = info[a], ib = info[b];
      if (ia && ib) {
        if (ib.o !== ia.o) return ib.o - ia.o;
        if (ib.p !== ia.p) return ib.p - ia.p;
      } else if (ia) { return -1; } else if (ib) { return 1; }
      return G4_REPLI.indexOf(a) - G4_REPLI.indexOf(b);
    });
  }
  // 01/10/2026 — « À la une » : UNE nouveauté annoncée au-dessus de « Vos outils », hors
  // classement (décision de Will). Temporaire : après `fin`, le bandeau disparaît tout seul
  // et l'outil ne garde que son rang dans la liste. Jamais en Escale ni en OPSO.
  // 22/10/2026 (Will) : « Listing produits 2027 » à la place du QG, peu utilisé. Ce n'est pas un outil de la liste :
  // son lien est ici, et c'est la base (jarvis_acces_marge_produits) qui dit qui voit le bandeau (v2-accueil-cinq.js).
  var G4_UNE = { page: 'listings2027', fin: '2027-01-31', href: '#listings2027', act: 'go:listings2027',
    nom: 'Listing produits 2027',
    ph: 'Les listings à proposer en janvier 2027, ce que chaque produit nous rapporte et la vue par officine.' };

  // ── Accueil u2 : les pictos (une seule famille, trait 1,75, tirés de la maquette validée) ──
  var U2_IC = {
    tel: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',   // 22/11/2026 (Feather, MIT) : l'écran Appels de Phirst
    officines: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9a2.5 2.5 0 005 0 2.5 2.5 0 005 0 2.5 2.5 0 005 0"/><path d="M5 12v8h14v-8"/><path d="M10 20v-4h4v4"/>',
    carte: '<path d="M12 21s7-6.2 7-11.5A7 7 0 005 9.5C5 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
    rdv: '<rect x="4" y="5" width="16" height="15" rx="3"/><path d="M8 3v4M16 3v4M4 10h16"/>',
    blocnotes: '<path d="M6 3.5h12v17H6z"/><path d="M9.5 8.5h5M9.5 12h5M9.5 15.5h3"/>',
    todo: '<path d="M10 6h10M10 12h10M10 18h10"/><path d="M3.5 6l1.3 1.3L7 5M3.5 12l1.3 1.3L7 11M3.5 18l1.3 1.3L7 17"/>',
    clients: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19c0-3.2 2.7-5.5 6-5.5s6 2.3 6 5.5"/><path d="M16 5.6a3 3 0 010 5.8M18 14c1.8.7 3 2.3 3 5"/>',
    produits: '<path d="M12 3l8 4.2v9.6L12 21l-8-4.2V7.2z"/><path d="M4 7.2l8 4.3 8-4.3M12 11.5V21"/>',
    offilog: '<path d="M3 4h2.5l2 11h10l2-8H7"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
    biosimilaires: '<circle cx="7" cy="7" r="3"/><circle cx="17" cy="9" r="3"/><circle cx="10" cy="17" r="3"/><path d="M9.8 7.6l4.4.8M8.6 9.8l.9 4.2M14.8 11.6l-3.2 3.4"/>',
    pilotage: '<path d="M4.5 17a8.5 8.5 0 1115 0"/><path d="M12 14l3.5-4.5"/><circle cx="12" cy="14.2" r="1.2"/>',
    appro: '<rect x="3.5" y="12" width="7" height="7" rx="1.5"/><rect x="13.5" y="12" width="7" height="7" rx="1.5"/><rect x="8.5" y="4" width="7" height="7" rx="1.5"/>',
    infos: '<circle cx="12" cy="12" r="3.8"/><path d="M12 3v2.2M12 18.8V21M3 12h2.2M18.8 12H21M5.6 5.6l1.6 1.6M16.8 16.8l1.6 1.6M18.4 5.6l-1.6 1.6M7.2 16.8l-1.6 1.6"/>',
    concurrents: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    marchefr: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17M12 3.5c2.5 2.6 3.5 5.5 3.5 8.5s-1 5.9-3.5 8.5c-2.5-2.6-3.5-5.5-3.5-8.5s1-5.9 3.5-8.5z"/>',
    carteGrp: '<path d="M9 4L3.5 6v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
    marketing: '<path d="M4 10v4h3l8 4V6L7 10z"/><path d="M18.5 9.5a3.5 3.5 0 010 5"/>',
    lgo: '<rect x="3.5" y="5" width="17" height="12" rx="2"/><path d="M8 21h8M12 17v4M9.5 10.5l2.5 2.5 2.5-2.5M12 8v5"/>',
    remontees: '<path d="M9 18h6M10 21h4M12 3a6 6 0 00-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0012 3z"/>',
    discussion: '<path d="M4 5.5h16v10H12l-4.5 3.5v-3.5H4z"/><path d="M8 9.5h8M8 12.5h5"/>',
    academy: '<path d="M2.5 9.5L12 5l9.5 4.5L12 14z"/><path d="M6.5 11.8V16c0 1.2 2.5 2.5 5.5 2.5s5.5-1.3 5.5-2.5v-4.2M21.5 9.5V14"/>',
    palette: '<path d="M12 3.5a8.5 8.5 0 100 17c1.2 0 1.8-.8 1.8-1.7 0-1.5-1.3-1.6-1.3-2.9 0-.9.7-1.4 1.6-1.4H17a3.5 3.5 0 003.5-3.5C20.5 7 16.8 3.5 12 3.5z"/><circle cx="7.8" cy="11.5" r="1"/><circle cx="10.5" cy="7.7" r="1"/><circle cx="15.2" cy="8" r="1"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    oeil: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    oeilbarre: '<path d="M2.5 12S6 5.5 12 5.5c1.6 0 3 .5 4.2 1.2M21.5 12S18 18.5 12 18.5c-1.6 0-3-.5-4.2-1.2"/><path d="M4 4l16 16"/>',
    croix: '<path d="M6.5 6.5l11 11M17.5 6.5l-11 11"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    grip: '<circle cx="9" cy="6" r="1.2"/><circle cx="15" cy="6" r="1.2"/><circle cx="9" cy="12" r="1.2"/><circle cx="15" cy="12" r="1.2"/><circle cx="9" cy="18" r="1.2"/><circle cx="15" cy="18" r="1.2"/>',
    points: '<circle cx="5.5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="18.5" cy="12" r="1.4"/>',
    chev: '<path d="M9 5l7 7-7 7"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    pin: '<path d="M12 16v5.5M8 3h8l-1 6 3 4.5H6L9 9z"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    user: '<circle cx="12" cy="8.5" r="3.7"/><path d="M4.5 20c0-4 3.3-6.3 7.5-6.3s7.5 2.3 7.5 6.3"/>',
    download: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5M5 20h14"/>',
    logout: '<path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9"/>',
    espace: '<path d="M7 8h13l-3-3.5M17 16H4l3 3.5"/>',
    grille: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
    widgets: '<rect x="4" y="4" width="16" height="7" rx="2"/><rect x="4" y="14" width="7" height="6" rx="2"/><rect x="14" y="14" width="6" height="6" rx="2"/>',
    doc: '<path d="M7 3h7l5 5v13H7z"/><path d="M14 3v5h5"/>',
    mallette: '<path d="M3.5 8h17v11.5h-17z"/><path d="M9 8V5.5h6V8"/><path d="M3.5 13.2h17M11 13.2h2"/>',
    documents: '<path d="M3.5 7.5V19h17V9H11L9.2 6.5H3.5z"/><path d="M3.5 11h17"/>',
    doccom: '<path d="M8 3h7l4 4v11H8z"/><path d="M15 3v4h4"/><path d="M5 7v14h11"/>',
    maison: '<path d="M3.5 11L12 3.5l8.5 7.5"/><path d="M5.5 9.5V20h13V9.5"/><path d="M10 20v-5.5h4V20"/>',
    tournees: '<path d="M3 6.5h11v9H3z"/><path d="M14 9.5h3.8l2.7 3v3H14z"/><circle cx="7.5" cy="17.5" r="1.8"/><circle cx="17" cy="17.5" r="1.8"/>'
  };
  U2_IC.pharma = U2_IC.officines;
  function u2Ic(n, s, cls) {
    return '<svg class="u2-ic' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false"' + (s ? ' style="width:' + s + 'px;height:' + s + 'px"' : '') + '>' + (U2_IC[n] || U2_IC.doc) + '</svg>';
  }
  // 10/11/2026 (Will) — rangement : « Outils » (accès direct) et « En développement » (replié) sont les deux seuls groupes de la barre ; « accueil » regroupe
  // les outils posés au centre de l'accueil (jamais dans la barre : pas de redite). Anciennement quatre groupes (clients, produits, piloter, communiquer).
  // Les quatre groupes de la maquette « les grandes portes » (02/10/2026), dans cet ordre : [clé, nom, picto]. Le rattachement d'un outil est le champ `fam` de G4_PORTES.
  // Avant, six familles (clients, produits, piloter, veille, communiquer, aide) : U2_ANCIENNES sert à relire les réglages déjà enregistrés (voir u2Net).
  var U2_FAMS = [['direct', 'Outils', 'grille'], ['dev', 'En développement', 'palette'], ['accueil', 'Sur la page d’accueil', 'officines']];
  var U2_ANCIENNES = ['clients', 'produits', 'piloter', 'veille', 'communiquer', 'aide', 'direct', 'dev', 'accueil'];
  // L'outil principal de chaque groupe, mis en avant dans sa rangée.
  var U2_LOURD = { pharma: 1, produits: 1, pilotage: 1, marketing: 1 };
  var U2_WIDGETS = { infos: { nom: 'Infos du matin', page: 'infos' }, todo: { nom: 'To do list', page: 'todo' }, relance: { nom: 'À relancer', page: 'rdv' }, semaine: { nom: 'Ma semaine', page: 'rdv' } };
  var U2_WORDRE = ['infos', 'todo', 'relance', 'semaine'];
  // 02/10/2026 — Couleurs : sept teintes d'accent, fond toujours clair. Chaque ligne est calculée une fois (ton foncé, halo clair, ombres) :
  // c = accent, d = ton foncé, h = halo, ci / cg / cd = les trois nappes de la lumière de tête (.v2-halo), o / ol = ombre portée forte / légère, sh / shh = ombres des boutons pleins.
  // Contrastes calculés : blanc sur c ≥ 5,3:1, d sur h ≥ 8:1, c sur h ≥ 4,7:1. La première est le bleu d'origine : sans réglage, rien ne change.
  // m (facultatif) = un motif posé PAR-DESSUS l'accent sur les surfaces pleines (variable CSS de v2-accueil.css) : le léopard, taches plus sombres que c, donc le blanc y reste lisible.
  var U2_TEINTES = [
    { k: 'bleu', nom: 'Bleu JARVIS', c: '#0050E6', d: '#0034A0', ci: '#E4EDFC', cg: '#CFDFFC', cd: '#DCE7FC', h: '#E9F0FF', o: 'rgba(0,80,230,.28)', ol: 'rgba(0,80,230,.10)', sh: '0 4px 12px rgba(0,80,230,.26), 0 8px 24px rgba(0,52,160,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(0,80,230,.34), 0 14px 34px rgba(0,52,160,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'indigo', nom: 'Indigo', c: '#4B3FD0', d: '#322A89', ci: '#EBEAFA', cg: '#DDDBF6', cd: '#E6E5F9', h: '#EFEEFB', o: 'rgba(75,63,208,.28)', ol: 'rgba(75,63,208,.10)', sh: '0 4px 12px rgba(75,63,208,.26), 0 8px 24px rgba(50,42,137,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(75,63,208,.34), 0 14px 34px rgba(50,42,137,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'emeraude', nom: 'Émeraude', c: '#0A7A55', d: '#075138', ci: '#E4F0EC', cg: '#D0E6DF', cd: '#DDEDE8', h: '#E9F3F0', o: 'rgba(10,122,85,.28)', ol: 'rgba(10,122,85,.10)', sh: '0 4px 12px rgba(10,122,85,.26), 0 8px 24px rgba(7,81,56,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(10,122,85,.34), 0 14px 34px rgba(7,81,56,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'canard', nom: 'Canard', c: '#0B7285', d: '#074C58', ci: '#E4EFF2', cg: '#D1E4E8', cd: '#DDEBEE', h: '#E9F2F4', o: 'rgba(11,114,133,.28)', ol: 'rgba(11,114,133,.10)', sh: '0 4px 12px rgba(11,114,133,.26), 0 8px 24px rgba(7,76,88,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(11,114,133,.34), 0 14px 34px rgba(7,76,88,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'ambre', nom: 'Ambre', c: '#9C5700', d: '#673900', ci: '#F4EDE3', cg: '#ECDFCF', cd: '#F1E8DC', h: '#F6F0E8', o: 'rgba(156,87,0,.28)', ol: 'rgba(156,87,0,.10)', sh: '0 4px 12px rgba(156,87,0,.26), 0 8px 24px rgba(103,57,0,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(156,87,0,.34), 0 14px 34px rgba(103,57,0,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'prune', nom: 'Prune', c: '#8E2A7A', d: '#5E1C51', ci: '#F3E8F0', cg: '#EAD7E6', cd: '#F0E2ED', h: '#F5ECF3', o: 'rgba(142,42,122,.28)', ol: 'rgba(142,42,122,.10)', sh: '0 4px 12px rgba(142,42,122,.26), 0 8px 24px rgba(94,28,81,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(142,42,122,.34), 0 14px 34px rgba(94,28,81,.20), 0 1px 0 rgba(255,255,255,.28) inset' },
    { k: 'leopard', nom: 'Léopard', c: '#94561A', d: '#5F370E', ci: '#F6EEE2', cg: '#EFE2CE', cd: '#F3E9DB', h: '#F8F1E7', o: 'rgba(148,86,26,.28)', ol: 'rgba(148,86,26,.10)', sh: '0 4px 12px rgba(148,86,26,.26), 0 8px 24px rgba(95,55,14,.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(148,86,26,.34), 0 14px 34px rgba(95,55,14,.20), 0 1px 0 rgba(255,255,255,.28) inset' }
  ];
  // 16/10/2026 — « La garde-robe » : les six habillages complets sont aussi des clés valides de `couleur` (ligne `profils`). Leur accent est celui de v2-hab.css ;
  // la matière, la lumière et la police viennent de V2HAB (v2-hab.js), pas d'ici.
  (function () {
    function rgb(x) { return [1, 3, 5].map(function (i) { return parseInt(x.substr(i, 2), 16); }).join(','); }
    function hab(k, nom, c, d, h) { var r = rgb(c), r2 = rgb(d); return { k: k, nom: nom, c: c, d: d, ci: h, cg: h, cd: h, h: h, o: 'rgba(' + r + ',.28)', ol: 'rgba(' + r + ',.10)',
      sh: '0 4px 12px rgba(' + r + ',.26), 0 8px 24px rgba(' + r2 + ',.14), 0 1px 0 rgba(255,255,255,.22) inset', shh: '0 6px 16px rgba(' + r + ',.34), 0 14px 34px rgba(' + r2 + ',.20), 0 1px 0 rgba(255,255,255,.28) inset' }; }
    [hab('marbre', 'Marbre noir', '#8A5E14', '#5A3C0A', '#F1E9D8'), hab('nacre', 'Nacre', '#8C3F5F', '#5B2640', '#F6E6EE'), hab('foret', 'Forêt profonde', '#2D6A3E', '#1B4328', '#DDE8D2'),
     hab('terracotta', 'Terracotta', '#A9441F', '#74290F', '#FBE0C4'), hab('glacier', 'Glacier', '#0E5A78', '#083D54', '#E3F1F9'), hab('velours', 'Velours bordeaux', '#8E1F3F', '#5E1228', '#F3DAD4')]
      .forEach(function (t) { U2_TEINTES.push(t); });
  })();
  var U2_FAMILLES = U2_FAMS.map(function (f) { return f[0]; });
  var Q_ACADEMY = 'https://jarvis-academy-fr.vercel.app/';
  var NOTE_USAGE = 'Les écrans que vous ouvrez sont enregistrés (votre nom et l\'heure), pour savoir lesquels améliorer en priorité.';
  // ── Dates ──
  function qDateTxt(d) {
    var s = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/\b1 /, '1er ');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
  function qSemaine() {
    var now = new Date(), dow = (now.getDay() + 6) % 7, lun = new Date(now.getFullYear(), now.getMonth(), now.getDate() - dow), noms = ['Lu', 'Ma', 'Me', 'Je', 'Ve', 'Sa', 'Di'], j = [];
    for (var i = 0; i < 7; i++) { var d = new Date(lun.getFullYear(), lun.getMonth(), lun.getDate() + i); j.push({ n: noms[i], j: d.getDate(), passe: i < dow, lib: d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric' }).replace(/\b1$/, '1er') }); }
    var mois = now.toLocaleDateString('fr-FR', { month: 'long' });
    return { dow: dow, jours: j, mois: mois.charAt(0).toUpperCase() + mois.slice(1) };
  }
  function qQuand(diff) {
    if (diff < 0) return { t: diff === -1 ? 'Retard : hier' : 'Retard : ' + (-diff) + ' j', c: 'q-tard' };
    if (diff === 0) return { t: 'Aujourd\'hui', c: 'q-jour-j' };
    return { t: 'Dans ' + diff + ' j', c: '' };
  }
  // Relances dues (mêmes données que l'ancien accueil : `_relances`, retard et jusqu'à J+2, huit au plus).
  function qRelances() {
    if (_relances == null) { loadRelances(); return { l: [], pret: false }; }
    return { l: _relances.filter(function (r) { return r.diff <= 2; }).slice(0, 8), pret: _relancesPret };
  }
  // Relance de chaque jour de la semaine (un point sous le jour) : seules celles de la liste affichée comptent.
  function qParJour(rel, dow) {
    var pj = {};
    rel.forEach(function (r, i) { var k = dow + r.diff; if (k < 0 || k > 6) return; (pj[k] = pj[k] || []).push(i); });
    return pj;
  }
  // ── Infos du matin : infos-jour.json, même adresse et même cache que les autres écrans ──
  var _qInfos = { data: null, t: 0, enCours: false };
  function qInfosCharger() {
    // 24/11/2026 — Phirst n'a pas d'Infos du matin : /phirst/v2/infos-jour.json n'existe pas (404 à chaque ouverture, vu en production).
    if (window.V2_BRAND && window.V2_BRAND.phirst) { _qInfos.fini = true; return; }
    if (_qInfos.enCours || (_qInfos.data && Date.now() - _qInfos.t < 900000)) return;
    _qInfos.enCours = true;
    function fin(j) {
      _qInfos.enCours = false;
      if (j && typeof j === 'object') { _qInfos.data = j; _qInfos.t = Date.now(); }
      _qInfos.fini = true;
      if (_u2.monte) u2MajWidgets();
    }
    try {
      var day = new Date().toISOString().slice(0, 10);
      fetch('infos-jour.json?d=' + day, { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : null; }).then(fin, function () { fin(null); });
    } catch (e) { fin(null); }
  }
  // La date du jour se lit à Paris : l'édition arrive entre 9 h 56 et 11 h 46, avant elle le fichier est celui d'hier.
  function qJourParis(d) {
    try {
      var p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
      if (/^\d{4}-\d{2}-\d{2}$/.test(p)) return p;
    } catch (e) {}
    return d.toISOString().slice(0, 10);
  }
  function qJourMoins(iso, n) { var t = iso.split('-'); return new Date(Date.UTC(+t[0], +t[1] - 1, +t[2] - n)).toISOString().slice(0, 10); }
  function qDateLongue(iso) {
    try { var t = iso.split('-'), s = new Date(+t[0], +t[1] - 1, +t[2]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }); return s.replace(/^1 /, '1er '); } catch (e) { return iso; }
  }
  function qDateCourte(iso) {
    try { var t = iso.split('-'); return new Date(+t[0], +t[1] - 1, +t[2]).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace(/^1 /, '1er '); } catch (e) { return iso; }
  }
  function qInfosModele() {
    var d = _qInfos.data;
    if (!d) return { etat: _qInfos.fini ? 'echec' : 'charge' };
    var jour = String(d.day || ''), auj = qJourParis(new Date()), quand = jour === auj ? 'auj' : jour === qJourMoins(auj, 1) ? 'hier' : 'ancien';
    var items = d.items || [], t = (d.recap && d.recap.une) || (items[0] && items[0].titre) || '';
    var nb = typeof d.count_today === 'number' ? d.count_today : null;
    var titre = !t ? 'Le brief du jour est prêt à lire.' : quand === 'auj' ? t : quand === 'hier' ? 'Hier · ' + t : 'Édition du ' + qDateLongue(jour) + ' · ' + t;
    return { etat: 'ok', quand: quand, titre: titre, nb: nb, rupt: typeof d.ruptures_total === 'number' ? d.ruptures_total : null, rapp: Array.isArray(d.rappels) ? d.rappels.length : null,
      puce: quand === 'auj' ? 'Aujourd\'hui' : quand === 'hier' ? 'Hier' : qDateCourte(jour) };
  }

  // ═════════════════════════════════════════════════════════════════
  // ACCUEIL u2 « le rail » : les outils, les réglages gardés par personne, les quatre widgets.
  // Trois zones : à gauche les réglages de son espace (rail + tiroir, jamais d'outil à ouvrir),
  // au centre le seul choix de l'outil, à droite l'aperçu de la journée. Tout ce qui arrive en
  // retard (relances, classement, brief, fin des ventes, réglages de la base) met à jour son
  // morceau EN PLACE : l'accueil ne se redessine pas en entier et ne rejoue aucune entrée.
  // Réglages : table `profils` (scope 'groupement', scope_id '__accueil_<id>__'), comme la To do list.
  // ═════════════════════════════════════════════════════════════════
  var _u2 = { S: null, id: null, dist: false, modifie: false, timer: 0, entree: false, sec: null, ouvert: false, opener: null,
    monte: false, mode: null, todoPret: false, lie: null, sig: {}, sigW: {}, m: null, cascade: false };

  function u2Id() { return (V2.user && V2.user.id) || 'local'; }
  function u2Cle() { return 'jarvis_accueil_u2_v1:' + u2Id(); }
  function u2ScopeId() { return '__accueil_' + u2Id() + '__'; }
  function u2Mode() { try { return window.matchMedia('(max-width:600px)').matches; } catch (e) { return false; } }   // 30/10/2026 (maquette 1) : barre en bas et tiroir sous 600 px ; au-delà, le rail de 60 px
  function u2Escale() { return !!(window.V2_BRAND && window.V2_BRAND.escale); }
  function u2Installee() { try { return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true; } catch (e) { return false; } }
  function u2Nb(n) { try { return (Number(n) || 0).toLocaleString('fr-FR'); } catch (e) { return String(n); } }

  // ── Réglages : forme { v:1, epingles:[…]|null, ordre:{famille:[…]}, widgets:{…}, wordre:[…], couleur:'bleu', masques:[…], fordre:[…] } ──
  // epingles null = « rien réglé » : les quatre premiers du classement réel. [] = tout désépinglé.
  // couleur = clé d'une teinte de U2_TEINTES ; masques = outils cachés (restent dans les réglages) ; fordre = ordre des familles.
  function u2Def() { return { v: 1, epingles: null, ordre: {}, widgets: { infos: true, todo: true, relance: true, semaine: true }, wordre: U2_WORDRE.slice(),
    couleur: U2_TEINTES[0].k, masques: [], fordre: U2_FAMILLES.slice(),
    wid: V2.accueilWidgets ? V2.accueilWidgets.defaut() : null }; }   // wid = les widgets posés dans l'atelier (v2-accueil-widgets.js) ; null = le module n'est pas chargé
  // Nettoyage à la lecture : clés inconnues ignorées, outils disparus retirés, doublons retirés.
  function u2Net(raw) {
    var S = u2Def();
    if (!raw || typeof raw !== 'object') return S;
    function connu(k, i, a) { return typeof k === 'string' && !!G4_PORTES[k] && a.indexOf(k) === i; }
    if (Array.isArray(raw.epingles)) S.epingles = raw.epingles.filter(connu);
    // L'ordre des outils était rangé par ancienne famille : on lit les six listes l'une après l'autre (ordre de U2_ANCIENNES), puis chaque outil
    // retrouve son nouveau groupe en gardant sa place relative. Un réglage déjà au format à quatre groupes se relit de la même façon.
    if (raw.ordre && typeof raw.ordre === 'object' && !Array.isArray(raw.ordre)) {
      var suite = [];
      U2_ANCIENNES.forEach(function (fa) { if (Array.isArray(raw.ordre[fa])) raw.ordre[fa].forEach(function (k) { if (typeof k === 'string' && G4_PORTES[k] && suite.indexOf(k) < 0) suite.push(k); }); });
      U2_FAMS.forEach(function (f) { var l = suite.filter(function (k) { return G4_PORTES[k].fam === f[0]; }); if (l.length) S.ordre[f[0]] = l; });
    }
    if (raw.widgets && typeof raw.widgets === 'object') U2_WORDRE.forEach(function (k) { if (typeof raw.widgets[k] === 'boolean') S.widgets[k] = raw.widgets[k]; });
    if (Array.isArray(raw.wordre) && raw.wordre.length === U2_WORDRE.length && raw.wordre.every(function (k, i, a) { return !!U2_WIDGETS[k] && a.indexOf(k) === i; })) S.wordre = raw.wordre.slice();
    // 04/10/2026 — atelier de widgets : le champ `wid` est lu et nettoyé par v2-accueil-widgets.js ; absent, il est CONVERTI depuis les anciennes cases cochées (widgets / wordre)
    if (V2.accueilWidgets) S.wid = V2.accueilWidgets.net(raw);
    if (typeof raw.couleur === 'string' && U2_TEINTES.some(function (t) { return t.k === raw.couleur; })) S.couleur = raw.couleur;
    if (Array.isArray(raw.masques)) S.masques = raw.masques.filter(connu);
    if (Array.isArray(raw.fordre)) {
      var fo = raw.fordre.filter(function (k, i, a) { return U2_FAMILLES.indexOf(k) >= 0 && a.indexOf(k) === i; });
      S.fordre = fo.concat(U2_FAMILLES.filter(function (k) { return fo.indexOf(k) < 0; }));   // les anciennes clés (veille, aide…) sont écartées ; un groupe oublié se range à la fin
    }
    return S;
  }
  // ── La couleur : posée sur .u2-page et .u2-hors (le tiroir vit sur <body>), lue dans le navigateur AVANT le premier dessin ──
  // Jamais en Escale (son thème impose ses couleurs) ; le bleu d'origine ne pose aucune surcharge.
  function u2Teinte() {
    if (u2Escale() || (window.V2HAB && V2HAB.seulBleu)) return U2_TEINTES[0];   // 20/11/2026 : seul le Bleu reste (v2-hab.js)
    var k = u2S().couleur;
    return U2_TEINTES.filter(function (t) { return t.k === k; })[0] || U2_TEINTES[0];
  }
  function u2Vars(t) {
    return { '--ip-blue': t.c, '--ip-blue-d': t.d, '--halo': t.h, '--sh-blue': t.sh, '--sh-blue-h': t.shh, '--accent': t.c, '--u2-o': t.o, '--u2-ol': t.ol, '--u2-motif': t.m || 'none' };
  }
  function u2StyleAttr() {
    var t = u2Teinte();
    if (t === U2_TEINTES[0]) return '';
    var v = u2Vars(t);
    return ' style="' + Object.keys(v).map(function (n) { return n + ':' + v[n]; }).join(';') + '"';
  }
  function u2PoserTeinte() {
    var t = u2Teinte(), v = u2Vars(t), d = t === U2_TEINTES[0];
    [document.querySelector('.u2-page'), document.getElementById('u2-hors')].forEach(function (el) {
      if (!el) return;
      Object.keys(v).forEach(function (n) { if (d) el.style.removeProperty(n); else el.style.setProperty(n, v[n]); });
    });
    // le halo de tête (.v2-halo, frère de l'accueil, fixé sur la fenêtre) lit --accent et --halo : on les pose sur lui seul
    if (window.V2HAB) V2HAB.sync(t.k);   // 16/10/2026 : l'habillage de TOUTE l'app suit la même clé
    var hl = document.querySelector('.v2-halo');
    if (hl) {
      var hv = { '--accent': t.c, '--halo': t.h, '--vr-ciel': t.ci, '--vr-ciel-g': t.cg, '--vr-ciel-d': t.cd };
      Object.keys(hv).forEach(function (n) { if (d) hl.style.removeProperty(n); else hl.style.setProperty(n, hv[n]); });
    }
  }
  // Le navigateur d'abord (premier dessin immédiat), la ligne Supabase ensuite.
  function u2S() {
    if (!_u2.S || _u2.id !== u2Id()) {
      _u2.id = u2Id(); _u2.dist = false; _u2.modifie = false;
      var raw = null;
      try { raw = JSON.parse(localStorage.getItem(u2Cle()) || 'null'); } catch (e) { raw = null; }
      _u2.S = u2Net(raw);
    }
    return _u2.S;
  }
  // Écriture : navigateur tout de suite, base après 800 ms de calme (un seul envoi pour une rafale), échec silencieux.
  function u2Garder() {
    _u2.modifie = true;
    try { localStorage.setItem(u2Cle(), JSON.stringify(_u2.S)); localStorage.setItem(u2Cle() + ':attente', '1'); } catch (e) {}
    clearTimeout(_u2.timer); _u2.timer = setTimeout(u2Envoyer, 800);
  }
  function u2Envoyer() {
    try {
      var c = V2.sb && V2.sb(); if (!c || !V2.user) return;
      var cle = u2Cle();
      c.from('profils').upsert({ scope_type: 'groupement', scope_id: u2ScopeId(), data: _u2.S, updated_by: V2.user.id,
        updated_by_name: V2.user.name || '', updated_at: new Date().toISOString() }, { onConflict: 'scope_type,scope_id' })
        .then(function (u) { if (!(u && u.error)) { try { localStorage.removeItem(cle + ':attente'); } catch (e) {} } }, function () {});
    } catch (e) {}
  }
  // La ligne de la base n'est lue qu'une fois par chargement de page ; si le navigateur a du neuf
  // (changement fait avant la réponse, ou envoi resté en attente), c'est lui qui part vers la base.
  function u2Distant() {
    if (_u2.dist || !V2.user) return;
    var c = V2.sb && V2.sb(); if (!c) return;
    _u2.dist = true;
    var id = u2Id();
    try {
      c.from('profils').select('data').eq('scope_type', 'groupement').eq('scope_id', u2ScopeId()).maybeSingle().then(function (r) {
        if (u2Id() !== id || !r || r.error) return;
        var attente = false; try { attente = localStorage.getItem(u2Cle() + ':attente') === '1'; } catch (e) {}
        if (attente || _u2.modifie) { u2Envoyer(); return; }
        if (!r.data || !r.data.data) return;
        _u2.S = u2Net(r.data.data);
        try { localStorage.setItem(u2Cle(), JSON.stringify(_u2.S)); } catch (e) {}
        if (_u2.monte) u2Redessiner();
      }, function () {});
    } catch (e) {}
  }

  // ── Les outils disponibles dans l'espace courant (mêmes filtres que l'ancien accueil), dans l'ordre réel des ouvertures ──
  function u2Cles() {
    var escale = u2Escale();
    return g4Classer(G4_REPLI.filter(function (k) {
      var d = G4_PORTES[k];
      if (!d) return false;
      if (k === 'lgo' && escale) return false;       // pas de « Logiciels officine » en Escale
      if (k === 'blocnotes' && V2.enGroupement()) return false;   // 16/10/2026 : pas de Bloc-notes côté OPSO
      if (k === 'tournees' && tournInterdit()) return false;   // 10/11/2026 : jamais pour le rôle opso
      if (k === 'documents' && !docOk()) return false;   // 16/10/2026 : cachée tant que documents_acces_ok() n'a pas rendu true
      if (k === 'doccom' && (escale || V2.enGroupement())) return false;   // 22/11/2026 : documents à l'en-tête Intégral
      if (k === 'remontees' && V2.pages.discussion) return false;   // 15/10/2026 (Will) : les remontées vivent dans Le QG
      return k === 'academy' || !!V2.pages[d.page];  // un outil dont l'écran n'est pas chargé n'apparaît pas
    }));
  }
  function u2Outil(k) {
    var d = G4_PORTES[k] || { nom: '', ph: '', page: k };   // 20/11/2026 : une porte absente de V2_BRAND.portes (Phirst) ne fait plus planter l'accueil
    var o = { k: k, nom: d.nom, ph: (u2Escale() && _g4Esc[k]) ? _g4Esc[k] : d.ph, act: 'go:' + k, href: '#' + k };
    if (k === 'academy') { o.act = ''; o.href = Q_ACADEMY; o.ext = true; }
    // 20/11/2026 (Will : « officine faut que ça ouvre officines et pas groupement ») : l'écran Officines garde en mémoire sa dernière vue ;
    // le lien Officines (accueil, barre du haut, menus) demande donc toujours la vue Officines, jamais celle laissée ouverte (Groupements).
    if (k === 'pharma') { o.act = 'go:pharma/officines'; o.href = '#pharma/officines'; }
    return o;
  }
  function u2Fam(f, cles) {
    var l = cles.filter(function (k) { return G4_PORTES[k].fam === f; }), o = (u2S().ordre || {})[f] || [];
    var tete = o.filter(function (k) { return l.indexOf(k) >= 0; });
    return tete.concat(l.filter(function (k) { return tete.indexOf(k) < 0; }));
  }
  function u2Epingles(cles) {
    var l = u2S().epingles;
    if (l === null) return cles.slice(0, 4);
    return l.filter(function (k) { return cles.indexOf(k) >= 0; });
  }
  // Les outils réellement montrés : ceux de l'espace, moins ceux que la personne a masqués (ils restent dans ses réglages).
  function u2Vis() { var m = u2S().masques || []; return u2Cles().filter(function (k) { return m.indexOf(k) < 0; }); }
  function u2FamsOrdre() {
    var o = u2S().fordre || U2_FAMILLES;
    return o.map(function (k) { return U2_FAMS.filter(function (f) { return f[0] === k; })[0]; }).filter(Boolean);
  }
  function u2Etat() {
    var cles = u2Cles(), vis = u2Vis();
    var tous = u2FamsOrdre().map(function (f) { return { k: f[0], nom: f[1], ico: f[2], cles: u2Fam(f[0], cles) }; }).filter(function (f) { return f.cles.length; });
    var fams = tous.map(function (f) { return { k: f.k, nom: f.nom, cles: f.cles.filter(function (k) { return vis.indexOf(k) >= 0; }) }; }).filter(function (f) { return f.cles.length; });
    return { cles: cles, vis: vis, tous: tous, fams: fams, ep: u2Epingles(vis) };
  }
  // « Nouveau » (G4_UNE, décision de Will du 01/10) : lu dans G4_UNE, date de fin comprise ; jamais en Escale ni en OPSO.
  function u2Nouveau(k) {
    var u = G4_UNE, b = window.V2_BRAND || {}, d = new Date();
    var jour = d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    return !!(u && u.page === k && !b.escale && !V2.enGroupement() && V2.pages[u.page] && jour <= u.fin);
  }

  // ── Le centre : « les grandes portes » (maquette 2 choisie par Will, 02/10/2026) ──
  // Les outils épinglés en grandes portes, puis une carte de quatre rangées (un groupe par rangée, chaque outil en pastille).
  function u2LienAttr(t, k) {
    return ' href="' + esc(t.href) + '"' + (t.ext ? ' target="_blank" rel="noopener"' : ' data-u2-act="' + esc(t.act) + '"') + ' data-tool="' + esc(k) + '"';
  }
  function u2PorteHtml(k, i) {
    var t = u2Outil(k);
    return '<a class="u2-porte u2-in" style="--i:' + i + '"' + u2LienAttr(t, k) + ' data-porte="' + esc(k) + '">' +
      '<span class="u2-gl">' + u2Ic(k) + '</span>' + (u2Nouveau(k) ? '<span class="u2-nv">Nouveau</span>' : '') +
      '<span class="u2-nm">' + esc(t.nom) + '</span><span class="u2-ds">' + esc(t.ph) + '</span>' +
      '<span class="u2-go">' + u2Ic('arrow') + '</span>' +
      (t.ext ? '<span class="u2-sr">, s\'ouvre dans un nouvel onglet</span>' : '') + '</a>';
  }
  function u2PastilleHtml(k, ep) {
    var t = u2Outil(k);
    return '<a class="u2-chp' + (U2_LOURD[k] ? ' u2-chp--lourd' : '') + '"' + u2LienAttr(t, k) + ' title="' + esc(t.ph) + '">' + u2Ic(k) + esc(t.nom) +
      (u2Nouveau(k) ? '<span class="u2-nv">Nouveau</span>' : '') +
      (ep ? u2Ic('pin', 14, 'u2-chp-pin') + '<span class="u2-sr">Épinglé</span>' : '') +
      (t.ext ? '<span class="u2-sr">, s\'ouvre dans un nouvel onglet</span>' : '') + '</a>';
  }
  function u2PortesHtml(etat) {
    if (!etat.ep.length) {
      return '<p class="u2-ep-vide">Aucun outil épinglé. ' + (u2Mode()
        ? 'Ouvrez « Mon espace » avec votre avatar, en haut à droite, pour en épingler.'
        : 'Ouvrez « Outils » dans le rail à gauche pour en épingler.') + '</p>';
    }
    var n = 2;
    return '<div class="u2-portes">' + etat.ep.map(function (k) { return u2PorteHtml(k, n++); }).join('') + '</div>';
  }
  function u2RangsHtml(etat) {
    if (!etat.vis.length) {
      return '<p class="u2-rang-tout">Tous vos outils sont masqués. ' + (u2Mode()
        ? 'Ouvrez « Mon espace » avec votre avatar, en haut à droite, puis, dans « Tous les outils », allumez l\'interrupteur de chaque outil à réafficher, ou choisissez « Revenir aux réglages d\'origine ».'
        : 'Ouvrez « Outils » dans le rail à gauche, puis, dans « Tous les outils », allumez l\'interrupteur de chaque outil à réafficher, ou choisissez « Revenir aux réglages d\'origine ».') + '</p>';
    }
    var n = 2 + etat.ep.length;
    return etat.tous.map(function (f) {
      var l = f.cles.filter(function (k) { return etat.vis.indexOf(k) >= 0; });
      return '<section class="u2-rang u2-in" style="--i:' + (n++) + '" aria-label="' + esc(f.nom) + '"><div class="u2-rang-h"><span class="u2-gi">' + u2Ic(f.ico) + '</span><h2>' + esc(f.nom) + '</h2></div><div class="u2-rang-t">' +
        (l.length ? l.map(function (k) { return u2PastilleHtml(k, etat.ep.indexOf(k) >= 0); }).join('') : '<p class="u2-rang-vide">Tous les outils de ce groupe sont masqués.</p>') + '</div></section>';
    }).join('');
  }
  function u2CompteHtml(m) {
    if (m.partiel) return '<span id="v2-ventes-etat">Chargement des ventes… <b>' + ((V2.ventesProgres && V2.ventesProgres.n) || 0) + '</b> / ' + ((V2.ventesProgres && V2.ventesProgres.total) || '?') + '</span>';
    return '<b>' + u2Nb(m.nb) + '</b> ' + (m.nb > 1 ? 'officines actives' : 'officine active') + (m.mes != null ? ' · vos officines : <b>' + u2Nb(m.mes) + '</b>' : '');
  }
  function u2Salut(m) { return m.salut + (m.prenom ? ' ' + m.prenom : ''); }
  function u2CentreHtml(m, etat) {
    _u2.m = m;
    // 04/10/2026 — le centre « cinq cartes » (v2-accueil-cinq.js). 30/10/2026 (maquette 1 « plus clair ») : le même fichier porte aussi l'en-tête
    // (date, bonjour, UNE phrase, « Reprendre »), la grille de cinq cases et son halo. Le nombre d'officines et l'avancement des ventes sont dans la case Officines.
    if (V2.accueilCinq && V2.accueilPont) return V2.accueilCinq.html(etat, _u2.cascade);
    var po = u2PortesHtml(etat), ra = u2RangsHtml(etat), co = u2CompteHtml(m);
    _u2.sig.portes = po; _u2.sig.rangs = ra; _u2.sig.compte = co;
    return '<div class="u2-salut u2-in" style="--i:0"><h1 class="v2-titre" id="u2-salut">' + esc(u2Salut(m)) + '</h1>' +
        '<p class="v2-sous">' + esc(qDateTxt(new Date())) + '</p><p class="v2-sous" id="u2-compte">' + co + '</p></div>' +
      '<section aria-label="Mes épinglés"><h2 class="u2-sr">Mes épinglés</h2><div id="u2-portes">' + po + '</div></section>' +
      '<div class="u2-rangs" id="u2-rangs">' + ra + '</div>';
  }

  // ── La droite : quatre widgets, chacun sur de vraies données ──
  function u2WInfos() {
    var info = qInfosModele();
    if (info.etat === 'charge') return '<p class="u2-vide">Chargement du brief du jour…</p>';
    var cases = [];
    if (info.etat === 'ok') {
      if (info.nb != null) cases.push('<div><b>' + info.nb + '</b><span>' + (info.nb > 1 ? 'nouvelles' : 'nouvelle') + '</span>' + (info.quand === 'auj' ? '' : '<small>' + esc(info.puce) + '</small>') + '</div>');
      if (info.rupt != null) cases.push('<div><b>' + info.rupt + '</b><span>' + (info.rupt > 1 ? 'ruptures en cours' : 'rupture en cours') + '</span></div>');
      if (info.rapp != null) cases.push('<div><b>' + info.rapp + '</b><span>' + (info.rapp > 1 ? 'rappels de produits' : 'rappel de produit') + '</span></div>');
    }
    if (!cases.length) return '<p class="u2-vide">Le brief du jour n\'est pas encore arrivé.</p>';
    return '<div class="u2-cpt" style="--n:' + cases.length + '">' + cases.join('') + '</div>' +
      (V2.pages.infos ? '<a class="u2-lien" href="#infos" data-u2-act="go:infos">Lire le brief du jour' + u2Ic('arrow') + '</a>' : '');
  }
  function u2WTodo() {
    if (!V2.todo || !V2.todo.ouverts) return '<p class="u2-vide">Rien à faire pour l\'instant.</p>';
    if (!_u2.todoPret) return '<p class="u2-vide">Chargement de votre liste…</p>';
    var tous = V2.todo.urgents ? V2.todo.urgents() : V2.todo.ouverts();
    if (!tous.length) return '<p class="u2-vide">Rien à faire pour l\'instant.</p>';
    var h = tous.slice(0, 3).map(function (it) {
      return '<button type="button" class="u2-chk" role="checkbox" aria-checked="false" data-u2-a="todo" data-v="' + esc(it.id) + '">' +
        '<span class="u2-bx"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.2 3.2L13 4.8"/></svg></span>' +
        '<span class="u2-t">' + esc(V2.todo.libelle ? V2.todo.libelle(it) : (it.nom || it.note || '')) + '</span></button>';
    }).join('');
    if (tous.length > 3) h += '<a class="u2-lien" href="#todo" data-u2-act="go:todo">+ ' + (tous.length - 3) + (tous.length - 3 > 1 ? ' autres à faire' : ' autre à faire') + u2Ic('arrow') + '</a>';
    return h;
  }
  function u2WRelance() {
    var r = qRelances();
    if (!r.pret) return '<p class="u2-vide">Chargement des relances…</p>';
    if (!r.l.length) return '<p class="u2-vide">' + ((window.V2_BRAND && window.V2_BRAND.vides && window.V2_BRAND.vides.relances) || 'Aucune relance à faire.') + '</p>';
    var h = r.l.slice(0, 3).map(function (x) {
      var q = qQuand(x.diff), pid = encodeURIComponent(String(x.pid));
      return '<a class="u2-rel" href="#pharma/' + pid + '" data-u2-act="rel:' + pid + '"><span class="u2-pt2' + (x.diff < 0 ? ' u2-tard' : x.diff === 0 ? ' u2-jour' : '') + '"></span>' +
        '<span class="u2-tx"><b>' + esc(x.name) + '</b><span class="' + (x.diff < 0 ? 'u2-tard-t' : '') + '">' + esc(q.t) + '</span></span></a>';
    }).join('');
    var tot = (_relances || []).filter(function (x) { return x.diff <= 2; }).length;   // le vrai nombre dû, pas seulement les huit gardés
    if (tot > 3) h += '<p class="u2-reste">+ ' + (tot - 3) + (tot - 3 > 1 ? ' autres relances' : ' autre relance') + '</p>';
    return h;
  }
  function u2WSemaine() {
    qRelances();   // lance la lecture des relances si elle n'est pas faite (un point sous chaque jour qui en porte)
    var sem = qSemaine(), pj = qParJour(_relances || [], sem.dow);
    var h = '<div class="u2-sem-m">' + esc(sem.mois + ' ' + new Date().getFullYear()) + '</div><div class="u2-sem" role="list">';
    sem.jours.forEach(function (j, k) {
      var n = pj[k] ? pj[k].length : 0, auj = k === sem.dow;
      var lib = j.lib.charAt(0).toUpperCase() + j.lib.slice(1) + (n ? ' : ' + n + (n > 1 ? ' relances' : ' relance') : '');
      h += '<div role="listitem" class="' + (auj ? 'u2-auj' : '') + '" aria-label="' + esc(lib) + '"' + (auj ? ' aria-current="date"' : '') + '>' + j.n + '<b>' + j.j + '</b><i class="u2-pt' + (n ? ' u2-on' : '') + '"></i></div>';
    });
    return h + '</div>';
  }
  function u2WCorps(k) { return k === 'infos' ? u2WInfos() : k === 'todo' ? u2WTodo() : k === 'relance' ? u2WRelance() : u2WSemaine(); }
  function u2DroiteHtml() {
    if (V2.accueilWidgets && V2.accueilPont) return V2.accueilWidgets.droiteHtml();   // 04/10/2026 : colonne et atelier de widgets (v2-accueil-widgets.js)
    var S = u2S(), n = 3, h = '';
    _u2.sigW = {};
    S.wordre.forEach(function (k) {
      if (!S.widgets[k]) return;
      var w = U2_WIDGETS[k], corps = u2WCorps(k);
      _u2.sigW[k] = corps;
      h += '<section class="u2-wid u2-in" data-u2-w="' + k + '" aria-labelledby="u2-wt-' + k + '" style="--i:' + (n++) + '"><div class="u2-wid-h"><h2 id="u2-wt-' + k + '">' + esc(w.nom) + '</h2>' +
        (V2.pages[w.page] ? '<a class="u2-lien" href="#' + w.page + '" data-u2-act="go:' + w.page + '">Ouvrir' + u2Ic('arrow') + '</a>' : '') +
        '</div><div class="u2-wid-c">' + corps + '</div></section>';
    });
    if (!h) h = '<div class="u2-wid u2-in" style="--i:3"><p class="u2-vide">Aucun widget affiché. Réactivez-en dans « Mon espace ».</p></div>';
    _u2.sig.droite = S.wordre.map(function (k) { return k + (S.widgets[k] ? '1' : '0'); }).join(',');
    return h;
  }
  // Remplace le contenu d'un morceau seulement s'il a changé ; le focus revient sur le même élément.
  function u2Poser(id, h, cle) {
    var el = document.getElementById(id);
    if (!el || _u2.sig[cle] === h) return;
    var a = document.activeElement, rep = null;
    if (a && el.contains(a)) rep = a.getAttribute('data-tool') ? '[data-tool="' + a.getAttribute('data-tool') + '"]' : a.id ? '#' + a.id : a.getAttribute('data-u2-act') ? '[data-u2-act="' + a.getAttribute('data-u2-act') + '"]' : null;
    el.innerHTML = h; _u2.sig[cle] = h;
    if (rep) { var n = el.querySelector(rep); if (n) { try { n.focus(); } catch (e) {} } }
  }
  function u2MajWidgets() {
    if (!_u2.monte) return;
    if (V2.accueilWidgets && V2.accueilPont) { V2.accueilWidgets.maj(); if (V2.accueilCinq) V2.accueilCinq.maj(); return; }
    var S = u2S(), dr = document.getElementById('u2-droite');
    if (!dr) return;
    var struct = S.wordre.map(function (k) { return k + (S.widgets[k] ? '1' : '0'); }).join(',');
    if (struct !== _u2.sig.droite) { dr.innerHTML = u2DroiteHtml(); return; }
    S.wordre.forEach(function (k) {
      if (!S.widgets[k]) return;
      var el = dr.querySelector('[data-u2-w="' + k + '"] .u2-wid-c'); if (!el) return;
      var h = u2WCorps(k);
      if (_u2.sigW[k] === h) return;
      el.innerHTML = h; _u2.sigW[k] = h;
    });
  }
  function u2MajCentre() {
    var etat = u2Etat();
    u2Poser('u2-portes', u2PortesHtml(etat), 'portes');
    u2Poser('u2-rangs', u2RangsHtml(etat), 'rangs');
    if (V2.accueilCinq && V2.accueilPont) V2.accueilCinq.maj();   // les cartes : seules les zones de texte dont la donnée a changé sont remplacées
    u2MajRail();
  }

  // ── Le rail (≥ 1100 px) et le tiroir : seulement des réglages ──
  function u2Rubriques() {
    var l = [];
    if (V2.basculeEspace && V2.basculeEspace()) l.push(['espace', 'Espace', 'espace']);
    // 30/10/2026 (maquette 1) : « Outils » ouvre le rail (le tiroir plein écran sur téléphone) ; Personnaliser et Compte restent
    l.push(['outils', 'Outils', 'grille'], ['perso', 'Personnaliser', 'palette'], ['compte', 'Compte', 'user']);
    return l;
  }
  // Les familles d'outils du rail et du tiroir : les mêmes liens que les anciennes pastilles « Autres outils », rangés par groupe.
  // Hors mode réglage, un outil masqué n'y figure pas (c'est le choix de la personne) ; en mode réglage on les voit tous, avec leur œil sur la page.
  function u2OutilsHtml(ouverts) {
    var etat = u2Etat(), reg = !!(V2.accueilWidgets && V2.accueilWidgets.regle && V2.accueilWidgets.regle()), n = 0;
    // 10/11/2026 : les outils posés sur l'accueil (groupe « accueil ») ne figurent jamais dans la barre ; « Outils » est ouvert, « En développement » replié
    var liste = (reg ? etat.tous : etat.fams).filter(function (f) { return f.k !== 'accueil'; });
    return liste.map(function (f) {
      var on = ouverts ? ouverts.indexOf(f.k) >= 0 : f.k === 'direct';
      return '<div class="fam"><button type="button" class="fam-h" data-u2-fam="' + esc(f.k) + '" aria-expanded="' + on + '">' + u2Ic('chev', 16, 'car') + '<span>' + esc(f.nom) + '</span><span class="n">' + f.cles.length + '</span></button>' +
        '<div class="fam-l' + (on ? ' on' : '') + '">' + (f.k === 'dev' ? '<p class="fam-s">Ces outils marchent, mais ils ne sont pas encore au point.</p>' : '') + f.cles.map(function (k) {
          var t = u2Outil(k); n++;
          return '<a class="ol"' + u2LienAttr(t, k) + '>' + u2Ic(k, 20) + '<span>' + esc(t.nom) + '</span>' + (t.ext ? '<span class="u2-sr">, s\'ouvre dans un nouvel onglet</span>' : '') + '</a>';
        }).join('') + '</div></div>';
    }).join('');
  }
  function u2RailHtml() {
    return u2Rubriques().map(function (r) {
      var lbl = '<span class="lbl">' + r[1] + '</span>';
      if (r[0] === 'perso') return '<button type="button" class="u2-rb" data-u2-rail="perso" aria-pressed="false">' + u2Ic(r[2]) + lbl + '</button>';
      if (r[0] === 'outils') return '<button type="button" class="u2-rb" data-u2-rail="outils" aria-expanded="false" aria-controls="u2-rtools">' + u2Ic(r[2]) + lbl + u2Ic('chev', 16, 'car') + '</button>';
      return '<button type="button" class="u2-rb" data-u2-rail="' + r[0] + '" aria-haspopup="dialog" aria-expanded="false" aria-controls="u2-volet">' + u2Ic(r[2]) + lbl + '</button>';
    }).join('') + '<div class="rtools" id="u2-rtools"><h6>Mes outils</h6><div id="u2-rt">' + u2OutilsHtml() + '</div></div>';
  }
  // Remet à jour les deux listes (rail et tiroir) si les outils ont changé, en gardant les groupes ouverts.
  function u2MajRail() {
    var sig = u2OutilsHtml([]);
    if (_u2.sig.rtools === sig) return;
    _u2.sig.rtools = sig;
    ['u2-rt', 'u2-st'].forEach(function (id) {
      var el = document.getElementById(id); if (!el) return;
      var ouv = [].slice.call(el.querySelectorAll('.fam-h[aria-expanded="true"]')).map(function (b) { return b.getAttribute('data-u2-fam'); });
      var a = document.activeElement, rep = a && el.contains(a) && a.getAttribute('data-tool') ? '[data-tool="' + a.getAttribute('data-tool') + '"]' : null;
      el.innerHTML = u2OutilsHtml(ouv);
      if (rep) { var n = el.querySelector(rep); if (n) { try { n.focus(); } catch (e) {} } }
    });
  }
  function u2BlocEspace() {
    if (!(V2.basculeEspace && V2.basculeEspace())) return '';
    var e = u2Escale();
    return '<section class="u2-mon-b"><h3>Espace</h3><div class="v2-tabs u2-plein" role="radiogroup" aria-label="Espace">' +
      '<button type="button" class="v2-tab" role="radio" aria-checked="' + !e + '" data-u2-a="esp" data-v="integral">Intégral</button>' +
      '<button type="button" class="v2-tab" role="radio" aria-checked="' + e + '" data-u2-a="esp" data-v="escale">Escale</button></div>' +
      '<p class="u2-note">Vous travaillez dans l\'espace ' + (e ? 'Escale' : 'Intégral') + '.</p></section>';
  }
  // Téléphone : le panneau « Mon espace » mène au même geste que le rail — un seul bouton, qui ouvre le mode réglage sur l'accueil
  function u2BlocPerso() {
    return '<section class="u2-mon-b"><h3>Mon accueil</h3><p class="u2-note u2-note-h">Couleur, widgets et outils se règlent directement sur l\'accueil. C\'est gardé pour vous.</p>' +
      // 26/11/2026 — planche « 22 changements », sujet 4, version 1 (choix de Will) : en contour, comme « Mon habillage » (réglage rare, plus de bleu plein ici)
      '<button type="button" class="v2-btn pb-ouv" data-pb="ouvrir">' + u2Ic('palette') + 'Personnaliser mon accueil</button>' +
      (window.V2HAB && !V2HAB.seulBleu && !u2Escale() ? '<button type="button" class="v2-btn pb-ouv" style="margin-top:8px" onclick="V2.accueilPont.fermer();V2HAB.ouvrir()">' + u2Ic('palette') + 'Mon habillage</button>' : '') + '</section>';
  }
  // Les mêmes gestes que le menu du compte de la barre (V2.userMenu), et seulement ceux qui existent sur cet appareil.
  function u2BlocCompte() {
    var nom = (V2.user && V2.user.name) || '', br = window.V2_BRAND || {};
    var ini = nom ? nom.split(' ').map(function (w) { return w[0]; }).slice(0, 2).join('').toUpperCase() : '';
    return '<section class="u2-mon-b"><h3>Mon compte</h3><div class="u2-mon-compte"><span class="v2-av">' + esc(ini) + '</span><div><b>' + esc(nom || 'Utilisateur') + '</b><span>' + esc(br.sub || 'Espace commercial') + '</span></div></div>' +
      (u2Installee() ? '' : '<button type="button" class="u2-mon-act" data-u2-a="install">' + u2Ic('download') + 'Installer l\'application</button>') +
      '<div class="u2-eto" id="u2-eto"></div>' +
      '<button type="button" class="u2-mon-act u2-danger" data-u2-a="logout">' + u2Ic('logout') + 'Se déconnecter</button>' +
      '<p class="u2-note">' + esc(NOTE_USAGE) + '</p></section>';
  }
  function u2VoletRendre() {
    var v = document.getElementById('u2-volet'); if (!v) return;
    var t, h;
    if (u2Mode()) { t = 'Mon espace'; h = u2BlocEspace() + u2BlocPerso() + u2BlocCompte(); }
    else {
      var s = _u2.sec || 'compte';
      if (s === 'espace' && !(V2.basculeEspace && V2.basculeEspace())) s = 'compte';
      if (s !== 'espace') s = 'compte';
      _u2.sec = s;
      t = s === 'espace' ? 'Espace' : 'Compte';
      h = s === 'espace' ? u2BlocEspace() : u2BlocCompte();
    }
    document.getElementById('u2-vt').textContent = t;
    document.getElementById('u2-mon').innerHTML = h;
    var e = document.getElementById('u2-eto');
    if (e && V2.etonnement && V2.etonnement.menu) { try { V2.etonnement.menu(e); } catch (x) {} }
    if (e && V2.listings2027 && V2.listings2027.menu) { try { V2.listings2027.menu(e); } catch (x) {} }
    if (e && V2.securite && V2.securite.menu) { try { V2.securite.menu(e); } catch (x) {} }
    if (e && V2.admin && V2.admin.menu) { try { V2.admin.menu(e); } catch (x) {} }
    if (e) { try { fopsMenu(e); } catch (x) {} }
    if (e) { try { groupementsMenu(e); } catch (x) {} }
  }
  function u2Rail() {
    var mode = u2Mode();
    [].slice.call(document.querySelectorAll('[data-u2-rail]')).forEach(function (b) {
      if (b.getAttribute('data-u2-rail') === 'outils') return;
      b.setAttribute('aria-expanded', String(!!(_u2.ouvert && !mode && _u2.sec === b.getAttribute('data-u2-rail'))));
    });
    var av = document.querySelector('.u2-page .tp-avb');
    if (av) av.setAttribute('aria-expanded', String(!!(_u2.ouvert && mode)));
  }
  // « Outils » : ordinateur ou tablette = le rail se déplie (il se déplie aussi au survol) ; téléphone = le tiroir plein écran, par-dessus le contenu
  function u2Outils(forcer) {
    var mode = u2Mode(), rail = document.getElementById('u2-rail'), f = document.getElementById('u2-feuille'), b = document.querySelector('[data-u2-rail="outils"]');
    if (mode) {
      var on = typeof forcer === 'boolean' ? forcer : !(f && f.classList.contains('on'));
      if (_u2.ouvert) u2Fermer(false);
      if (f) { f.classList.toggle('on', on); f.setAttribute('aria-hidden', String(!on)); }
      u2Verrou(on);
      if (b) b.setAttribute('aria-expanded', String(on));
      if (on) setTimeout(function () { var x = f && f.querySelector('.fam-h, a'); if (x) { try { x.focus({ preventScroll: true }); } catch (e) {} } }, 40);
    } else if (rail) {
      var o = typeof forcer === 'boolean' ? forcer : !rail.classList.contains('open');
      rail.classList.toggle('open', o);
      if (b) b.setAttribute('aria-expanded', String(o));
    }
  }
  function u2Verrou(on) { try { document.body.style.overflow = on ? 'hidden' : ''; } catch (e) {} }
  function u2PremierFocus() {
    var v = document.getElementById('u2-volet'); if (!v) return;
    var l = [].slice.call(v.querySelectorAll('button:not([disabled]),a[href],select')).filter(function (x) { return x.getClientRects().length; });
    if (l[0]) { try { l[0].focus(); } catch (e) {} }
  }
  function u2Ouvrir(sec, btn) {
    var v = document.getElementById('u2-volet'), f = document.getElementById('u2-fond');
    if (!v) return;
    var mode = u2Mode();
    var fe = document.getElementById('u2-feuille'); if (fe && fe.classList.contains('on')) u2Outils(false);   // le tiroir des outils se referme avant le panneau « Mon espace »
    if (_u2.ouvert && (mode || sec === _u2.sec)) { u2Fermer(true); return; }
    _u2.sec = mode ? null : sec; _u2.opener = btn || null;
    _u2.ouvert = true; _u2.confirmer = false;
    u2VoletRendre();
    // ni `visibility` ni transition de visibilité : WebKit laissait « hidden » sur une partie du contenu (le menu « Épingler un outil »)
    clearTimeout(_u2.tFerme);
    v.classList.add('u2-vu'); void v.offsetWidth; v.classList.add('on');
    if (f) f.classList.add('on');
    if (mode) u2Verrou(true);
    u2Rail();
    setTimeout(u2PremierFocus, 30);
  }
  function u2Fermer(rendre) {
    if (!_u2.ouvert) return;
    var v = document.getElementById('u2-volet'), f = document.getElementById('u2-fond');
    _u2.ouvert = false; _u2.confirmer = false;
    if (v) { v.classList.remove('on'); clearTimeout(_u2.tFerme); _u2.tFerme = setTimeout(function () { if (!_u2.ouvert) v.classList.remove('u2-vu'); }, 320); }
    if (f) f.classList.remove('on');
    u2Verrou(false); u2Rail();
    var o = _u2.opener; _u2.opener = null;
    if (rendre !== false && o && document.contains(o)) { try { o.focus(); } catch (e) {} }
  }
  // Le bouton « avatar » de la barre : sous 1100 px il ouvre le panneau « Mon espace » (appelé par V2.userMenu).
  function u2PanneauAvatar(btn) {
    if (!_u2.monte || !(V2.route && V2.route.name === 'home') || !u2Mode() || !document.getElementById('u2-volet')) return false;
    u2Ouvrir(null, btn);
    return true;
  }

  // 26/11/2026 — planche « 22 changements », sujet 3, version 1 (choix de Will) : « Se déconnecter » de « Mon espace » demande d'abord.
  // La déconnexion efface la session et le rangement local des fichiers protégés de l'appareil (V2.signOut, v2-boot.js) : seul geste
  // de « Mon espace » qu'un toucher ne rattrape pas. La demande des saisies hors ligne (v2-hors-ligne.js) reste, après celle-ci.
  // Fenêtre posée sur <body> (un écran garde une transform : un élément fixe y serait piégé). Échap et « Annuler » ferment sans rien faire.
  function u2DecoDemander() {
    var d = document.getElementById('u2-deco');
    if (!d) {
      d = document.createElement('dialog'); d.id = 'u2-deco'; d.className = 'u2-deco'; d.setAttribute('aria-labelledby', 'u2-deco-t');
      d.innerHTML = '<h2 id="u2-deco-t">Se déconnecter ?</h2>' +
        '<p>La session s’arrête sur cet appareil et les fichiers protégés qui y sont rangés sont effacés. Ils se retéléchargent à la prochaine connexion.</p>' +
        '<div class="u2-deco-b"><button type="button" class="v2-btn" data-deco="non">Annuler</button>' +
        '<button type="button" class="v2-btn u2-deco-oui" data-deco="oui">Se déconnecter</button></div>';
      d.addEventListener('click', function (e) {
        var b = e.target.closest && e.target.closest('[data-deco]');
        if (!b) { if (e.target === d) d.close(); return; }   // un toucher sur le fond ferme, comme Annuler
        d.close();
        if (b.getAttribute('data-deco') === 'oui') { u2Fermer(false); V2.signOut(); }
      });
      document.body.appendChild(d);
    }
    if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
    var non = d.querySelector('[data-deco="non"]'); if (non) { try { non.focus(); } catch (e) {} }
  }
  V2.deconnexionDemander = u2DecoDemander;
  // ── Les gestes des réglages : agir, garder, redessiner, rendre le focus ──
  function u2Agir(a, v, el) {
    if (a === 'install') { u2Fermer(false); V2.installApp(); return; }
    if (a === 'logout') { u2DecoDemander(); return; }
    if (a === 'esp') { if ((v === 'escale') !== u2Escale()) V2.goSpace(v === 'escale' ? 'escale' : 'crm'); return; }
    if (a === 'todo') {
      var fait = el.getAttribute('aria-checked') !== 'true';
      el.setAttribute('aria-checked', String(fait));
      if (V2.accueilCinq && V2.accueilCinq.coche) V2.accueilCinq.coche(v, fait);   // 30/10/2026 : la ligne reste là, rayée, et les compteurs suivent
      if (V2.todo && V2.todo.cocher) V2.todo.cocher(v, fait);
      return;
    }
  }
  function u2Redessiner(a, v) {
    u2PoserTeinte(); u2MajCentre(); u2MajWidgets(); u2VoletRendre();
  }

  // 18/11/2026 — un clic dans le menu de la barre du haut : même chemin que les liens de l'accueil ; avec un modificateur, le navigateur ouvre un onglet
  V2.topAller = function (e, a) {
    if (!e || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return true;
    e.preventDefault(); qAgir(a.getAttribute('data-tp-act') || ''); return false;
  };
  // 19/11/2026 — « Autres outils » (barre de l'accueil à l'ordinateur) : menu ancré sous le bouton. D'abord les entrées de la barre au-delà des sept premières,
  // puis le groupe « Outils » (direct), puis « En développement » replié. Mêmes filtres que le rail (u2OutilsHtml) : hors mode réglage, un outil masqué n'y figure pas.
  function aoLien(t, k, cls, ic) {
    return '<a class="v2-um-item tp-ao-it' + (cls ? ' ' + cls : '') + '" role="menuitem" href="' + esc(t.href) + '"' + (t.ext ? ' target="_blank" rel="noopener"' : ' data-tp-act="' + esc(t.act) + '"') + ' data-tool="' + esc(k) + '" onclick="return V2.autresAller(event,this)">' +
      u2Ic(ic || k, 18) + '<span>' + esc(t.nom) + '</span>' + (t.ext ? '<span class="u2-sr">, s\'ouvre dans un nouvel onglet</span>' : '') + '</a>';
  }
  V2.autresAller = function (e, a) {
    var m = document.getElementById('v2-autresmenu');
    if (m) { if (m._off) m._off(); if (m.parentNode) m.parentNode.removeChild(m); }
    var b = document.querySelector('.tp-autres'); if (b) b.setAttribute('aria-expanded', 'false');
    return a.hasAttribute('data-tp-act') ? V2.topAller(e, a) : true;
  };
  // 26/11/2026 (Will, planche ordinateur B2) : la barre de l'accueil montre les sept premières rubriques, et « Pilotage » en huitième quand il vient juste après
  // (JARVIS : 154 ouvertures en 30 jours, l'outil le plus ouvert de « Autres outils »). Ailleurs (Escale, Phirst, Pilotage masqué) : sept, comme avant.
  function nAcc(l) { return l[7] && l[7].k === 'pilotage' ? 8 : 7; }
  // 22/11/2026 — la liste de « Autres outils » est fabriquée ICI, une seule fois, à partir d'un indice de départ : 7 à l'ordinateur (les sept premières rubriques sont dans la barre
  // du haut), 3 au téléphone (la barre du bas porte Accueil + les trois premières rubriques ; « Menu » montre la suite). `lien` fabrique chaque ligne (aoLien par défaut).
  // `tete` (22/11/2026, Will) : la rubrique à remonter en premier (au téléphone, « Documents commerciaux » ouvre le Menu).
  function autresListe(debut, lien, liste, tete) {
    var etat = u2Etat(), reg = !!(V2.accueilWidgets && V2.accueilWidgets.regle && V2.accueilWidgets.regle());
    var fams = reg ? etat.tous : etat.fams, h = '';
    lien = lien || aoLien;
    var lb = (liste || (V2.accueilCinq && V2.accueilCinq.barre ? V2.accueilCinq.barre() : [])).slice(debut);
    if (tete) { for (var ti = 1; ti < lb.length; ti++) if (lb[ti].k === tete) { lb.unshift(lb.splice(ti, 1)[0]); break; } }
    lb.forEach(function (t) {
      h += lien({ href: t.href, act: t.act, nom: t.nom }, t.k);
    });
    fams.forEach(function (f) {
      if (f.k !== 'direct') return;
      h += f.cles.map(function (k) { return lien(u2Outil(k), k); }).join('');
    });
    fams.forEach(function (f) {
      if (f.k !== 'dev') return;
      h += '<button type="button" class="v2-um-item tp-ao-dev" aria-expanded="false" data-ao-dev>' + u2Ic('chev', 16, 'car') + '<span>' + esc(f.nom) + '</span><span class="n">' + f.cles.length + '</span></button>' +
        '<div class="tp-ao-l" hidden><p class="tp-ao-s">Ces outils marchent, mais ils ne sont pas encore au point.</p>' + f.cles.map(function (k) { return lien(u2Outil(k), k); }).join('') + '</div>';
    });
    return h;
  }
  // le dépliage « En développement » : le même à l'ordinateur (menu déroulant) et au téléphone (feuille du bas)
  function aoDepli(m) {
    m.addEventListener('click', function (e) {
      var d = e.target.closest && e.target.closest('[data-ao-dev]'); if (!d) return;
      var ouvert = d.getAttribute('aria-expanded') !== 'true';
      d.setAttribute('aria-expanded', String(ouvert)); d.nextElementSibling.hidden = !ouvert;
    });
  }
  V2.autresOutils = function (btn) {
    var h = autresListe(nAcc(V2.accueilCinq && V2.accueilCinq.barre ? V2.accueilCinq.barre() : []));
    if (!h) return;
    var m = menuBarre('v2-autresmenu', btn, h);
    if (!m) return;
    m.classList.add('tp-ao');
    var r = btn.getBoundingClientRect();
    m.style.right = 'auto'; m.style.left = Math.max(12, Math.round(Math.min(r.left, window.innerWidth - 300))) + 'px';
    aoDepli(m);
  };

  // 22/11/2026 — la barre du bas, au téléphone (≤ 640 px ; le CSS v2-tel.css décide, le HTML est toujours posé quand on est connecté, jamais côté OPSO).
  // Elle reprend le menu du haut de l'ordinateur : Accueil, les trois premières rubriques de V2.accueilCinq.barre(), puis « Menu » (la suite + les outils directs + « En développement »).
  var TB_COURT = { todo: 'To do', infos: 'Infos', produits: 'Catalogue' };   // libellés courts : cinq cases tiennent sur 360 px
  function tbCase(cls, nom, ic, on, attrs, tag) {
    return '<' + tag + ' class="bnav-c' + (on ? ' on' : '') + (cls ? ' ' + cls : '') + '"' + (on ? ' aria-current="page"' : '') + attrs + '>' +
      '<span class="bnav-i">' + u2Ic(ic, 24) + '</span><span class="bnav-n">' + esc(nom) + '</span></' + tag + '>';
  }
  // rt = la route, grp = « on est sur Groupements », l = les trois rubriques ; rend le HTML des cinq cases
  function tbHtml(rt, grp, l) {
    var autre = false, h = tbCase('bnav-acc', 'Accueil', 'maison', rt.name === 'home', ' href="#home" onclick="return V2.tbAccueil(event)"', 'a');
    l.slice(0, 3).forEach(function (t) {
      var on = t.k === 'groupements' ? grp : (rt.name === t.k && !(t.k === 'pharma' && grp));
      if (on) autre = true;
      h += tbCase('', TB_COURT[t.k] || t.nom, t.k === 'groupements' ? 'carteGrp' : ((window.V2_BRAND && window.V2_BRAND.portes && window.V2_BRAND.portes[t.k] && window.V2_BRAND.portes[t.k].ico) || t.k), on, ' href="' + esc(t.href) + '" data-tp-act="' + esc(t.act) + '" onclick="return V2.topAller(event,this)"', 'a');
    });
    return h + tbCase('bnav-men', 'Menu', 'grille', rt.name !== 'home' && !autre, ' type="button" aria-haspopup="dialog" onclick="V2.tbMenu(this)"', 'button');
  }
  V2.tbAccueil = function (e) {
    if (e && (e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)) return true;
    if (e) e.preventDefault();
    V2.go('home'); return false;
  };
  V2.tbMaj = function () {
    var b = document.body, n = document.getElementById('tb-bas');
    // sans v2-tel.css (Phirst charge ce fichier sans cette feuille), la barre s'afficherait sans style, même à l'ordinateur : on ne la pose pas
    if (!V2.user || V2.enGroupement() || !V2.accueilCinq || !V2.accueilCinq.barre || !document.querySelector('link[href*="v2-tel.css"]')) {
      if (n && n.parentNode) n.parentNode.removeChild(n);
      b.classList.remove('bnav-on'); return;
    }
    var rt = V2.route || {}, l = [], grp = rt.name === 'pharma' && (rt.param === 'groupements' || (!rt.param && !!V2.pharmaVueOuverte && V2.pharmaVueOuverte() === 'groupements'));
    try { l = V2.tbRubriques ? V2.tbRubriques() : V2.accueilCinq.barre(); } catch (e) { l = []; }
    var h = tbHtml(rt, grp, l);
    if (!n) {
      n = document.createElement('nav'); n.id = 'tb-bas'; n.className = 'bnav'; n.setAttribute('aria-label', 'Navigation principale');
      document.body.appendChild(n);
    }
    if (n.getAttribute('data-h') !== h) { n.innerHTML = h; n.setAttribute('data-h', h); }
    b.classList.add('bnav-on');
  };
  // 22/11/2026 — une marque (Phirst) choisit les trois rubriques de la barre du bas (V2_BRAND.barreBas : des clés) et le pictogramme de chaque porte (V2_BRAND.portes[k].ico) ;
  // sans ces réglages (JARVIS, Escale), la barre garde l'ordre de la barre du haut et le pictogramme de la clé : rien ne change.
  V2.tbRubriques = function () {
    var l = V2.accueilCinq.barre(), pref = window.V2_BRAND && window.V2_BRAND.barreBas;
    if (!pref || !pref.length) return l;
    var tete = [], reste = l.slice();
    pref.forEach(function (k) { for (var i = 0; i < reste.length; i++) if (reste[i].k === k) { tete.push(reste.splice(i, 1)[0]); break; } });
    return tete.concat(reste);
  };
  function tbIco(k) { var p = window.V2_BRAND && window.V2_BRAND.portes; return (p && p[k] && p[k].ico) || k; }
  // « Menu » : la feuille du bas de la fiche (v2-pharma.js, chargée en différé) ; tant qu'elle n'est pas là, le menu déroulant de l'ordinateur
  V2.tbMenu = function (btn) {
    var h = autresListe(3, function (t, k) { return aoLien(t, k, 'bnav-li', k === 'groupements' ? 'carteGrp' : tbIco(k)); }, V2.tbRubriques(), 'doccom');
    if (!h) return;
    if (!V2.feuille) {
      var m = menuBarre('v2-autresmenu', btn, h);
      if (!m) return;
      m.classList.add('tp-ao');
      var r = btn.getBoundingClientRect();
      m.style.top = 'auto'; m.style.bottom = Math.round(window.innerHeight - r.top + 8) + 'px'; m.style.left = '12px'; m.style.right = '12px';
      aoDepli(m);
      return;
    }
    V2.feuille({ t: 'Menu', s: 'Tous les outils', ic: 'grille', h: '<div class="tp-ao bnav-menu">' + h + '</div>' }, btn);
    var z = document.querySelector('#fbs .bnav-menu'); if (!z) return;
    aoDepli(z);
    z.addEventListener('click', function (e) { if (e.target.closest && e.target.closest('a.tp-ao-it') && V2.fbFerme) V2.fbFerme(); });
  };
  function qAgir(act) {
    var i = act.indexOf(':'), t = act.slice(0, i), v = act.slice(i + 1);
    if (t === 'go') { var p = v.split('/'); if (p[1]) V2.go(p[0], p[1]); else V2.go(p[0]); }
    else if (t === 'rel') V2.go('pharma', decodeURIComponent(v));
    else if (t === 'space') V2.goSpace(v);
    else if (t === 'rap') { if (V2.oflOuvrirRap) V2.oflOuvrirRap(); else V2.go('pharma', v); }   // 26/11/2026 — phrase de l'accueil : « N officines à rappeler » ouvre Mes officines filtré
  }

  // ── Les écouteurs : posés une fois sur la racine, ils ignorent tout ce qui n'est pas dans l'accueil ──
  function u2Clic(e) {
    var t = e.target; if (!t || !t.closest || !t.closest('.u2-page, .u2-hors')) return;
    var b;
    if ((b = t.closest('[data-u2-fam]'))) {   // un groupe d'outils s'ouvre ou se ferme, sur place
      var fo = b.getAttribute('aria-expanded') !== 'true';
      b.setAttribute('aria-expanded', String(fo)); if (b.nextElementSibling) b.nextElementSibling.classList.toggle('on', fo);
      return;
    }
    if ((b = t.closest('[data-u2-rail="outils"]'))) { u2Outils(); return; }
    if ((b = t.closest('[data-u2-rail]'))) {
      // le rail « Personnaliser » met l'accueil lui-même en mode réglage (et n'ouvre pas le tiroir)
      if (b.getAttribute('data-u2-rail') === 'perso') { if (V2.accueilWidgets && V2.accueilWidgets.basculer) V2.accueilWidgets.basculer(b); return; }
      u2Ouvrir(b.getAttribute('data-u2-rail'), b); return;
    }
    if (t.closest('[data-u2-outils-f]')) { u2Outils(false); var bo2 = document.querySelector('[data-u2-rail="outils"]'); if (bo2) { try { bo2.focus(); } catch (x) {} } return; }
    if (t.closest('[data-u2-fermer]') || t.closest('#u2-fond')) { u2Fermer(true); return; }
    if ((b = t.closest('[data-u2-a]'))) { u2Agir(b.getAttribute('data-u2-a'), b.getAttribute('data-v'), b); return; }
    if ((b = t.closest('[data-u2-act]'))) {
      // un vrai lien : clic avec modificateur = nouvel onglet, laissé au navigateur ; sinon l'écran change tout de suite
      if (e.defaultPrevented || e.button > 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault(); qAgir(b.getAttribute('data-u2-act')); return;
    }
    if (t.closest('[data-u2-skip]')) { var c = document.getElementById('u2-centre'); if (c) c.focus(); }
  }
  function u2Touche(e) {
    var t = e.target; if (!t || !t.closest || !t.closest('.u2-page, .u2-hors')) return;
    if (e.key === 'Escape' && _u2.ouvert) { e.preventDefault(); u2Fermer(true); return; }
    if (e.key === 'Escape') {
      var fe = document.getElementById('u2-feuille'), ra = document.getElementById('u2-rail');
      if ((fe && fe.classList.contains('on')) || (ra && ra.classList.contains('open'))) { e.preventDefault(); u2Outils(false); var bo = document.querySelector('[data-u2-rail="outils"]'); if (bo) { try { bo.focus(); } catch (x) {} } }
    }
  }
  function u2Redim() {
    if (!_u2.monte) return;
    var m = u2Mode(); if (m === _u2.mode) return;
    _u2.mode = m;
    if (_u2.ouvert) u2Fermer(false);
    u2Outils(false); u2Verrou(false);
    u2VoletRendre(); u2MajCentre(); u2Rail();
  }
  function u2Lier(root) {
    if (_u2.lie === root) return;
    _u2.lie = root;
    root.addEventListener('click', u2Clic);
        root.addEventListener('keydown', u2Touche);
    window.addEventListener('resize', u2Redim);
  }

  // Le classement des ouvertures arrive après le premier dessin : les outils se rangent en place, sans rejouer l'entrée.
  function g4Rafraichir() {
    if (_u2.monte && V2.route && V2.route.name === 'home') { u2MajCentre(); if (_u2.ouvert) u2VoletRendre(); }
  }
  function u2Demonter() {
    if (V2.accueilWidgets && V2.accueilWidgets.finir) V2.accueilWidgets.finir(true);   // quitter l'accueil = fin du mode réglage
    if (_u2.ouvert) u2Fermer(false);
    u2Verrou(false);
    _u2.monte = false;
    var hl = document.querySelector('.v2-halo'); if (hl) hl.removeAttribute('style');   // le halo des autres écrans reprend ses valeurs
    var h = document.getElementById('u2-hors'); if (h && h.parentNode) h.parentNode.removeChild(h);
  }
  // Monte l'accueil, ou met ses données à jour en place s'il est déjà à l'écran.
  // V2.render() est rappelé quand les relances arrivent et quand les ventes finissent : rien ne se redessine en entier.
  function u2Maj(m) {
    _u2.m = m;
    u2PoserTeinte();   // V2.render() remet --accent à la racine à chaque passage
    var h = document.getElementById('u2-salut');
    if (h && h.textContent !== u2Salut(m)) h.textContent = u2Salut(m);
    u2Poser('u2-compte', u2CompteHtml(m), 'compte');
    u2MajCentre(); u2MajWidgets();
  }
  // 19/11/2026 — la citation du jour : même texte pour toute l'équipe le même jour (jours écoulés depuis le 01/01/1970 de la date LOCALE, modulo la longueur), change à minuit.
  // Visible seulement à l'ordinateur, dans tous les habillages (v2.css, « accueil sobre » et « douze habillages ») ; jamais côté OPSO.
  function u2Citation() {
    var L = window.V2_CITATIONS;
    if (!L || !L.length || V2.enGroupement()) return '';
    var d = new Date(), j = Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000), c = L[((j % L.length) + L.length) % L.length];
    // 23/11/2026 — une marque peut remplacer la signature « Écrit pour JARVIS » (réglage citationMaison ; '' = sans signature, choix de Will pour Phirst).
    // Sans ce réglage (JARVIS, Escale), rien ne change : les 365 citations ont toutes un auteur.
    var a = c.a, maison = window.V2_BRAND && window.V2_BRAND.citationMaison;
    if (typeof maison === 'string' && a === 'Écrit pour JARVIS') a = maison;
    return '<figure class="u2-cit" id="u2-citation"><blockquote><p>«\u00a0' + esc(c.t) + '\u00a0»</p></blockquote>' + (a ? '<figcaption>' + esc(a) + '</figcaption>' : '') + '</figure>';
  }
  function u2Accueil(root, m) {
    if (_u2.monte && root.querySelector('.u2-page')) { u2Maj(m); return; }
    u2S(); g4ChargerOrdre(); qInfosCharger();
    var cascade = !_u2.entree;   // la courte entrée ne joue qu'une fois par chargement de page
    _u2.cascade = cascade;
    _u2.entree = true; _u2.ouvert = false; _u2.opener = null; _u2.sec = null; _u2.sig = {}; _u2.mode = u2Mode(); _u2.sig.rtools = u2OutilsHtml([]);
    u2Verrou(false);
    var etat = u2Etat();
    var barreAcc = !V2.enGroupement();   // marqueur de l'accueil sobre (v2.css) ; OPSO strictement inchangé
    root.innerHTML = '<div class="u2-page' + (cascade ? ' u2-cascade' : '') + (barreAcc ? ' u2-barre' : '') + '"' + u2StyleAttr() + '>' +
      '<button type="button" class="u2-skip" data-u2-skip>Aller aux outils</button>' + topbar() +
      '<div class="pb-band" id="pb-band" role="region" aria-label="Personnaliser mon accueil" hidden></div>' +
      (V2.installerVisible() ? '<div class="v2-inst-place v2-inst-acc">' + V2.installerCarte() + '</div>' : '') +   // 25/11/2026 — Yann déjà connecté dans Safari (choix cliqué de Will)
      '<div class="u2-grille">' +
        '<main class="u2-centre" id="u2-centre" tabindex="-1">' + u2CentreHtml(m, etat) + '</main>' +
        u2Citation() +
        '<aside class="u2-droite" id="u2-droite" aria-label="Mes widgets">' + u2DroiteHtml() + '</aside>' +
        (V2.accueilCinq && V2.accueilCinq.autresBloc ? V2.accueilCinq.autresBloc(etat) : '') +
      '</div>' +
      '</div>';
    // Le fond et le tiroir vivent sur <body> : la racine de l'app porte une transformation d'entrée (v2-motion.js, mo-view-in)
    // qui ferait de chaque élément « fixed » un élément collé à la PAGE entière, et non à la fenêtre.
    var vieux = document.getElementById('u2-hors'); if (vieux && vieux.parentNode) vieux.parentNode.removeChild(vieux);
    var hors = document.createElement('div'); hors.id = 'u2-hors'; hors.className = 'u2-hors' + (barreAcc ? ' u2-barre' : '');
    var sty = u2StyleAttr(); if (sty) hors.setAttribute('style', sty.replace(/^ style="|"$/g, ''));
    // 30/10/2026 — le rail vit lui aussi sur <body> (comme le tiroir) : la racine de l'écran garde une transformation d'entrée, qui collerait un rail « fixe » à la page entière
    hors.innerHTML = '<nav class="u2-rail" aria-label="Mon espace" id="u2-rail">' + u2RailHtml() + '</nav><div class="u2-fond" id="u2-fond"></div>' +
      '<div class="u2-feuille" id="u2-feuille" role="dialog" aria-label="Mes outils" aria-hidden="true"><div class="u2-feuille-t"><h2>Mes outils</h2><button type="button" class="v2-btn" data-u2-outils-f>Fermer</button></div><div class="rtools"><div id="u2-st">' + u2OutilsHtml() + '</div></div></div>' +
      '<aside class="u2-volet" id="u2-volet" role="dialog" aria-labelledby="u2-vt"><div class="u2-volet-t"><h2 id="u2-vt">Mon espace</h2><button type="button" class="v2-btn v2-btn-ghost" data-u2-fermer>Fermer</button></div><div class="u2-mon" id="u2-mon"></div></aside>';
    document.body.appendChild(hors);
    if (V2.accueilCinq && V2.accueilPont) V2.accueilCinq.apres(cascade);
    if (V2.accueilWidgets && V2.accueilWidgets.apres) V2.accueilWidgets.apres();   // le mode réglage, s'il était ouvert, se retrouve
    hors.addEventListener('click', u2Clic); hors.addEventListener('keydown', u2Touche);
    _u2.monte = true;
    u2PoserTeinte();
    u2VoletRendre();
    u2Lier(root);
    if (cascade) setTimeout(function () { var p = document.querySelector('.u2-cascade'); if (p) p.classList.remove('u2-cascade'); }, 900);
    u2Distant();
    if (!docOk()) V2.documentsVerifier();   // 16/10/2026 : une seule question par session ; l'accueil se redessine si la réponse est oui
    bvGroupe();   // 16/10/2026 : mot d'accueil du groupe restreint, une fois par appareil
    if (V2.todo && V2.todo.charger && !_u2.todoPret) V2.todo.charger().then(function () { _u2.todoPret = true; u2MajWidgets(); }, function () {});
  }

  // 04/10/2026 — le PONT entre cet accueil et ses deux modules (v2-accueil-cinq.js : le centre ; v2-accueil-widgets.js : la colonne de droite et l'atelier).
  // Les modules ne connaissent pas les internes de ce fichier : ils ne lisent que ce qui est listé ici (tout est déjà chargé, aucune requête nouvelle).
  V2.accueilPont = {
    userId: u2Id, m: function () { return _u2.m; }, salut: function () { return u2Salut(_u2.m || {}); }, railMaj: u2MajRail, etat: u2Etat, vis: u2Vis, cles: u2Cles,
    outil: u2Outil, lien: u2LienAttr, ic: u2Ic, page: function (k) { return !!(V2.pages && V2.pages[k]); },
    une: function () { return u2Nouveau(G4_UNE.page) ? G4_UNE : null; },
    infos: qInfosModele, infosData: function () { return _qInfos.data; },
    relances: qRelances, relancesAll: function () { return _relances || []; }, semaine: qSemaine, parJour: qParJour, quand: qQuand,
    // la To do list : null tant qu'elle n'est pas chargée (jamais un « 0 » qui ressemblerait à un vrai zéro)
    todoItems: function () {
      if (!V2.todo || !V2.todo.ouverts) return [];
      if (!_u2.todoPret) return null;
      var t = V2.todo.urgents ? V2.todo.urgents() : V2.todo.ouverts();
      return t.map(function (it) { return { id: it.id, lib: V2.todo.libelle ? V2.todo.libelle(it) : (it.nom || it.note || '') }; });
    },
    todo: function () { var l = V2.accueilPont.todoItems(); return l ? l.map(function (x) { return x.lib; }) : null; },
    S: u2S, garder: u2Garder, vars: function () { return u2Vars(u2Teinte()); }, fermer: function () { u2Fermer(false); },
    // 16/10/2026 — le mode réglage sur place : chaque geste est gardé tout de suite (u2Garder) et appliqué sans redessiner les scènes du centre
    teintes: U2_TEINTES, teinte: function () { return u2Teinte().k; }, escale: u2Escale, mode: u2Mode, tous: function () { return u2Etat().tous; },
    couleur: function (k) { if (u2Escale() || !U2_TEINTES.some(function (t) { return t.k === k; })) return; u2S().couleur = k; u2Garder(); u2PoserTeinte(); },
    masquer: function (k) {
      if (!G4_PORTES[k]) return;
      var S = u2S(), i = S.masques.indexOf(k); if (i < 0) S.masques.push(k); else S.masques.splice(i, 1);
      u2Garder(); if (V2.accueilCinq) V2.accueilCinq.maj();
    },
    reset: function () { _u2.S = u2Def(); u2Garder(); u2PoserTeinte(); u2MajCentre(); u2MajWidgets(); },
    rail: function (on) { var b = document.querySelector('[data-u2-rail="perso"]'); if (b) b.setAttribute('aria-pressed', String(!!on)); }
  };

  // Spotlight : la souris met à jour --mx/--my sur la tuile survolée
  V2.homeSpot = function (e, el) {
    try {
      var r = el.getBoundingClientRect();
      el.style.setProperty('--mx', ((e.clientX - r.left) / r.width * 100) + '%');
      el.style.setProperty('--my', ((e.clientY - r.top) / r.height * 100) + '%');
    } catch (err) {}
  };

  // 11/09/2026 — perf : CA par officine calculé en UNE passe sur les ventes et
  // mémorisé sur la référence de V2.sales. Avant : 690 × filter() sur ~600 000
  // ventes à CHAQUE retour à l'accueil (≈ 1 s sur Mac, plusieurs sur iPhone).
  // 24/09/2026 — confidentialité : un commercial restreint n'additionne que SES officines.
  var _caByPid = null, _caRef = null, _caUser = null;
  V2.caByPharma = function () {
    if (_caByPid && _caRef === V2.sales && _caUser === V2.user) return _caByPid;
    _caUser = V2.user;
    var m = {}, S = V2.ventesVisibles ? V2.ventesVisibles(V2.sales || []) : (V2.sales || []);
    for (var i = 0; i < S.length; i++) { var s = S[i]; m[s.pharmacyId] = (m[s.pharmacyId] || 0) + (s.mntNetHt || 0); }
    _caByPid = m; _caRef = V2.sales; return m;
  };
  // 14/11/2026 — officines qui ont au moins une ligne de vente, sur toutes les ventes
  // (une passe, mémorisée sur la référence de V2.sales) : le nombre d'« actives » de l'Accueil.
  var _actIds = null, _actRef = null;
  V2.officinesAvecVentes = function () {
    if (_actIds && _actRef === V2.sales) return _actIds;
    var m = {}, S = V2.sales || [];
    for (var i = 0; i < S.length; i++) m[S[i].pharmacyId] = 1;
    _actIds = m; _actRef = V2.sales; return m;
  };
  // 11/09/2026 (phase 5) — appelé par v2-boot.js quand l'en-tête des officines
  // est exécuté et que les tranches de ventes commencent : on rend l'accueil
  // tout de suite (V2.render sait qu'il est partiel), et on tient à jour le
  // compteur « Chargement des ventes… n / 28 » sans re-rendre.
  V2.onOfficinesPretes = function () {
    V2._c1t0 = Date.now();   // 20/10/2026 : départ du chronomètre de « environ N s »
    if (!V2.user) return;
    if (V2.route.name !== 'home') { c1Maj(); return; }   // la jauge se met à jour sans redessiner l'écran
    V2.render();
  };
  V2.onVentesProgres = function (n, total) {
    var el = document.getElementById('v2-ventes-etat');
    if (el) el.innerHTML = 'Chargement des ventes… <b>' + n + '</b> / ' + total;
    c1Maj();   // 20/10/2026 : jauge de l'écran de lancement (rien à faire si elle n'est pas à l'écran)
  };
  V2.pages.home = {
    needs: [],   // audité 11/09/2026 : l'accueil ne lit ni BENCHMARK ni PROD_STATS
    render: function (root) {
      injectHomeStyles();
      var phs = V2.pharmacies || [];
      // Phase 5 : accueil dessiné avant la fin des ventes — les chiffres qui en
      // dépendent (officines actives, CA du Pilotage) s'affichent en attente,
      // jamais à « 0 » : un zéro ressemblerait à un vrai zéro.
      var partiel = !!V2.ventesEnCours;
      // pharmacies récentes : par CA décroissant (proxy d'activité)
      var caOf = V2.caByPharma();
      var withCa = phs.map(function (p) {
        return { p: p, ca: caOf[p.id] || 0 };
      }).filter(function (x) { return x.ca > 0; }).sort(function (a, b) { return b.ca - a.ca; });
      // 14/11/2026 — « officines actives » = au moins une ligne de vente, même règle que
      // Groupements (aDesVentes, v2-pharma.js) : le CA > 0 écartait l'officine dont les
      // retours dépassent les achats (Accueil 2 098 contre Groupements 2 099, le 13/11).
      // Sur TOUTES les ventes, commercial restreint compris : actif ou non n'est pas un
      // chiffre de vente, et l'Accueil l'écrit « dans tout le réseau » (13970603).
      var actIds = V2.officinesAvecVentes();
      var nbPharma = phs.filter(function (p) { return actIds[p.id]; }).length;
      var caTotal = withCa.reduce(function (s, x) { return s + x.ca; }, 0);
      var today = new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
      // Personnalisation par compte connecté (22/09/2026) : « ses » officines,
      // jamais de prénom en dur ailleurs que via V2.user.name. Même critère
      // que le reste de l'app (relanceEstAMoi, v2-pilotage.js) : un commercial
      // renseigné ET qui ne voit pas tout le monde.
      var isBrandApart = V2.enGroupement();
      var uComm = (V2.user && V2.user.commercial) ? String(V2.user.commercial) : '';
      var voitTous = !!(V2.user && V2.user.voitTous);
      var mesOfficines = (!isBrandApart && uComm && !voitTous)
        ? phs.filter(function (p) { return (p.comms || []).indexOf(uComm) >= 0; }).length : null;
      function hxNum(n) { try { return n.toLocaleString('fr-FR'); } catch (e) { return String(n); } }

      var P = [
        { k: 'pharma', cls: 'p1', ico: 'opp', tag: 'RDV', t: 'Officines', d: 'Arrivez sur une officine et voyez directement quoi proposer : ses best, ce qu\'elle ne commande pas — classé par catégorie et tranche de prix.', go: 'Choisir une pharmacie' },
        { k: 'produits', cls: 'p3', ico: 'cat', tag: 'Catalogue', t: 'Produits', d: 'Le catalogue des 7 établissements : stock de chaque site, nos ventes face à la France, et les officines à qui proposer chaque produit.', go: 'Ouvrir les produits' },
        // Entrée UNIQUE des produits (11/08/2026). Remplace la tuile Catalogue ;
        // les tuiles « Par molécule » et « Appro » sont retirées plus bas. Les
        // trois écrans restent atteignables depuis Produits et depuis ⌘K.
        { k: 'offilog', cls: 'p5', accent: '#345DA0', ico: 'spark', tag: 'Parapharmacie', t: 'Offilog', d: 'La centrale parapharmacie d\'Intégral, rayon par rayon : votre prix d\'achat, la photo produit, et où un concurrent casse les prix.', go: 'Ouvrir Offilog' },
        { k: 'pilotage', cls: 'p4', ico: 'pilo', tag: partiel ? '…' : V2.fmtK(caTotal) + ' €', t: 'Pilotage', d: 'Votre chiffre d\'affaires, votre marge pharmacien, vos objectifs et qui commande quoi. Le tableau de bord de votre tournée.', go: 'Voir mon pilotage' },
      ];
      // Infos du matin (brief quotidien) — app JARVIS
      if (!V2.enGroupement() && V2.pages.infos) {
        P.push({ k: 'infos', cls: 'p6', accent: 'var(--c-amber)', ico: 'spark', tag: 'Quotidien', t: 'Infos du matin', d: 'Le mur du matin : échéances de marge, sanctions, concurrents au registre, officines en difficulté — puis l\'essentiel en 30 secondes et 30 sources gratuites résumées.', go: 'Lire le matin' });
      }
      // LA CARTE (ex-« Copilote », renommée le 27/08/2026 à la demande de Will).
      // L'ancien nom reste une route valide (#copilote → carte) pour les favoris.
      if (!V2.enGroupement() && V2.pages.carte) {
        P.push({ k: 'carte', cls: 'p1', accent: 'var(--ip-blue)', ico: 'pharma', tag: 'Terrain', t: 'La carte', d: 'Toutes les officines de France : vos clients, les prospects autour, un clic pour la fiche, un autre pour la tournée du jour.', go: 'Ouvrir la carte' });
      }
      // Tuile « Par molécule » retirée le 11/08/2026 : l'écran existe toujours,
      // il est atteignable depuis Produits (lien de bas de page) et depuis ⌘K.
      // Base Biosimilaires (marché FR × réseau IP) — app JARVIS
      if (!V2.enGroupement() && V2.pages.biosimilaires) {
        P.push({ k: 'biosimilaires', cls: 'p3', accent: '#6D4FC4', ico: 'cat', tag: 'Marché FR', t: 'Biosimilaires', d: 'La base complète des biosimilaires France : substituables en officine et labos partenaires (Zentiva, EG, Teva) en tête, croisés à vos ventes et stocks réseau.', go: 'Ouvrir la base' });
      }
      // Appro Intégral : tuile retirée le 11/08/2026, rétablie le 02/09/2026 à la demande
      // de Will. Motif du retour : l'écran a reçu « La courbe » (prévision du marché à
      // 3/6/12 mois) et ⌘K seul ne suffit pas — une feature sans porte visible reste
      // introuvable, y compris pour le reste de l'équipe.
      // ⚠️ Bloc à part, conditionné sur V2.pages.appro.
      if (!V2.enGroupement() && V2.pages.appro) {
        P.push({ k: 'appro', cls: 'p5', accent: '#6D5AE6', ico: 'spark', tag: 'Achats', t: 'Appro Intégral', d: 'Ce qu\'il faut acheter et quand : couverture de stock par référence, ruptures à sécuriser, et la courbe du marché à 3, 6 et 12 mois avec sa fourchette — pour pré-acheter au bon moment et négocier avec les laboratoires.', go: 'Ouvrir l\'appro' });
      }
      // Concurrents — UNE entrée depuis le 14/09/2026 (demande de Will) : grossistes,
      // leurs prix et l'actualité du secteur. L'ex-tuile « Grossistes concurrents »
      // est fondue dedans (#grossistes redirige). Conditions de tiers : jamais côté OPSO.
      if (!V2.enGroupement() && V2.pages.concurrents) {
        P.push({ k: 'concurrents', cls: 'p5', accent: '#0E7C86', ico: 'spark', tag: 'Veille', t: 'Concurrents', d: 'La carte de tous les grossistes de France : cliquez sur un point, la fiche s\'ouvre avec ses chiffres, ses prix face à notre net et son actualité.', go: 'Ouvrir les concurrents' });
      }
      // Remontées équipe (mur d'idées interne) — app JARVIS
      if (!V2.enGroupement() && V2.pages.remontees) {
        P.push({ k: V2.pages.discussion ? 'discussion' : 'remontees', cls: 'p6', accent: '#7C3AED', ico: 'spark', tag: 'Équipe', t: V2.pages.discussion ? 'Le QG' : 'Remontées', d: V2.pages.discussion ? 'Le QG de l\'équipe : écrivez à tous, partagez photos et documents, proposez une idée et suivez les remontées, au même endroit.' : 'Le mur d\'idées de l\'équipe : proposez une amélioration de l\'appli, votez pour celles des autres, suivez leur avancement.', go: V2.pages.discussion ? 'Ouvrir Le QG' : 'Voir les remontées' });
      }
      // Prise de RDV par mailing — app JARVIS
      if (!V2.enGroupement() && V2.pages.rdv) {
        P.push({ k: 'rdv', cls: 'p1', accent: '#0050E6', ico: 'cal', tag: 'Terrain', t: 'Rendez-vous', d: 'Envoyez un lien de réservation à une officine : elle choisit son créneau elle-même, calé sur la géographie de votre journée. L\'invitation part dans votre agenda.', go: 'Voir mes rendez-vous' });
      }
      // Pilier marketing : uniquement en mode OPSO (module v2-marketing chargé)
      if (V2.enGroupement() && V2.pages.marketing) {
        P.splice(2, 0, { k: 'marketing', cls: 'p2', ico: 'fiche', tag: 'A4', t: 'Fiches marketing OPSO', d: 'Le catalogue : les produits classés par nombre de pharmacies qui les commandent, avec PPHT et prix net, prêt à imprimer.', go: 'Ouvrir le catalogue' });
      } else if (V2.pages.marketing) {
        // App JARVIS : espace Marketing de Pauline & Will (supports + sélections à pousser)
        P.splice(3, 0, { k: 'marketing', cls: 'p6', accent: '#E0556E', ico: 'spark', tag: 'Pauline & Will', t: 'Marketing', d: 'Fabriquez vos supports (flyers produits avec photos et prix) et vos sélections à pousser aux pharmacies. À deux, au même endroit.', go: 'Ouvrir le marketing' });
      }
      // Groupements : fusionné dans le Copilote (carte unique + outils terrain). Plus de carte séparée.
      // Mode OPSO : le suivi groupement passe en tête (1ʳᵉ tuile de l'accueil)
      if (V2.enGroupement()) {
        var piIdx = P.map(function (x) { return x.k; }).indexOf('pilotage');
        if (piIdx >= 0) {
          var pil = P.splice(piIdx, 1)[0];
          pil.t = 'Suivi groupement';
          pil.d = 'Le tableau de bord ' + ((V2.groupement && V2.groupement.nom) || 'OPSO Santé') + ' : taux d\'activation des adhérents, CA du groupement, répartition par périmètre et détail par officine.';
          pil.go = 'Voir le suivi';
          // 29/09/2026 — le bloc « le cap » (V2.opsoGroupement) affiche déjà ce
          // même cumul HT en gros au-dessus des tuiles : le tag CA de cette
          // tuile ferait doublon visuel. Retiré uniquement quand ce bloc existe.
          pil.tag = V2.opsoGroupement ? '' : (V2.fmtK(caTotal) + ' €');
          P.unshift(pil);
        }
        // 01/10/2026 — le tableau de bord OPSO (V2.opsoGroupement) n'est plus
        // posé sur l'accueil : il devient une porte, la première.
        if (V2.pages.opsobord) {
          P.unshift({ k: 'opsobord', cls: 'p1', accent: 'var(--pil-pilo)', ico: 'grid', tag: '', t: 'Tableau de bord', d: ((V2.groupement && V2.groupement.textes && V2.groupement.textes.bordTuileLong) || 'Le chiffre du groupement, le mois, la rémunération, ce que les adhérentes achètent et la trajectoire de l\'année.'), go: 'Voir le tableau de bord' });
        }
        // 29/09/2026 — deux nouveaux écrans OPSO (opso-pharmacies.js) : l'évolution
        // par pharmacie, et la liste produits classée par nombre de pharmacies.
        if (V2.pages.opsopharmacies) {
          P.push({ k: 'opsopharmacies', cls: 'p1', accent: 'var(--pil-opp)', ico: 'pharma', tag: 'Par officine', t: 'Pharmacies', d: 'Chaque officine du réseau ' + ((V2.groupement && V2.groupement.nom) || 'OPSO Santé') + ' : son évolution d\'achats mois par mois chez Intégral Pharma, ses produits phares, et les adhérentes sans achat à relancer.', go: 'Voir les pharmacies' });
        }
        if (V2.pages.opsoachats) {
          P.push({ k: 'opsoachats', cls: 'p3', accent: 'var(--pil-cat)', ico: 'cat', tag: 'Classement', t: 'Meilleurs achats', d: 'Les produits que les pharmacies ' + ((V2.groupement && V2.groupement.court) || 'OPSO') + ' commandent chez nous, classés par nombre de pharmacies clientes — la liste de référence à montrer aux adhérents.', go: 'Voir les meilleurs achats' });
        }
        // 15/10/2026 — listing à part : PFHT, prix Intégral habituel et prix négocié OPSO Santé (opso-prix.js, OPSO uniquement).
        if (V2.pages.opsoprix) {
          P.push({ k: 'opsoprix', cls: 'p2', accent: 'var(--pil-fiche)', ico: 'cat', tag: 'À part', t: 'Offre Privilège OPSO Santé', d: 'Pour chaque produit : le prix fabricant (PFHT), notre prix habituel sur facture et le prix négocié pour OPSO Santé. Mounjaro, Hélicidine, offre Sanofi et UPSA, Wegovy comprimés à venir.', go: 'Voir les prix' });
        }
        // 26/11/2026 — écran « Documents » (groupements/v2/groupement-documents.js) : seulement si le réglage du groupement
        // en porte (Essentiels Pharma ; OPSO n'en a pas). Textes lus dans le réglage.
        if (V2.groupementDocs && V2.pages[V2.groupementDocs.route]) {
          P.push({ k: V2.groupementDocs.route, cls: 'p2', accent: 'var(--pil-fiche)', ico: 'fiche', tag: '', t: 'Documents', d: V2.groupementDocs.tuile, go: 'Ouvrir les documents' });
        }
        // 26/11/2026 — page « Vos produits et nos prix nets » (groupements/v2/groupement-produits.js, étape 7) : même règle, réglage du groupement.
        if (V2.groupementProduits && V2.pages[V2.groupementProduits.route]) {
          P.push({ k: V2.groupementProduits.route, cls: 'p3', accent: 'var(--pil-cat)', ico: 'euro', tag: '', t: V2.groupementProduits.titre, d: V2.groupementProduits.tuile, go: 'Voir les produits' });
        }
        // 26/11/2026 — fiche « Le groupement » et page « Reco produits » (étape 8) : même règle, réglage du groupement (OPSO : aucun des deux).
        if (V2.groupementFiche && V2.pages[V2.groupementFiche.route]) {
          P.push({ k: V2.groupementFiche.route, cls: 'p2', accent: 'var(--pil-fiche)', ico: 'fiche', tag: '', t: V2.groupementFiche.titre, d: V2.groupementFiche.tuile, go: 'Voir la fiche' });
        }
        if (V2.groupementReco && V2.pages[V2.groupementReco.route]) {
          P.push({ k: V2.groupementReco.route, cls: 'p3', accent: 'var(--pil-cat)', ico: 'cat', tag: '', t: V2.groupementReco.titre, d: V2.groupementReco.tuile, go: 'Voir la reco' });
        }
        // 26/11/2026 — carte « Nos tournées et les adhérentes » (étape 8b) : réglage du groupement ; ABSENTE pour le rôle opso (visible()).
        if (V2.groupementTournees && V2.pages[V2.groupementTournees.route] && V2.groupementTournees.visible()) {
          P.push({ k: V2.groupementTournees.route, cls: 'p1', accent: 'var(--pil-opp)', ico: 'opp', tag: '', t: V2.groupementTournees.titre, d: V2.groupementTournees.tuile, go: 'Voir la carte' });
        }
      }
      // 11/09/2026 — espace ESCALE PHARMA. 24/09/2026 — Will : « features communes,
      // pas de distinctions » : même accueil, mêmes portes que le CRM ; seules les
      // données (bornées à Escale) et ces deux textes changent.
      if (window.V2_BRAND && window.V2_BRAND.escale) {
        var pmE = {}; P.forEach(function (x) { pmE[x.k] = x; });
        if (pmE.pharma) { pmE.pharma.d = 'Les officines clientes d\'Escale Pharma : coordonnées, groupement, chiffre d\'affaires, et ce qu\'elles commandent ou pas encore.'; }
        if (pmE.pilotage) { pmE.pilotage.d = 'Le chiffre d\'affaires d\'Escale Pharma par commercial, par mois et par groupement, avec la marge et les familles produits.'; }
      }
      // 17/11/2026 — plan du contrat OPSO 2027 (PDF interne) : une tuile, visible seulement pour les comptes de
      // V2.PLAN_OPSO_ACCES (sinon absente de la page, pas cachée). Le verrou réel est côté serveur.
      if (window.V2_BRAND && window.V2_BRAND.opso && V2.PLAN_OPSO_ACCES && V2.docsProteges && V2.docsProteges.planOpso2027
          && V2.PLAN_OPSO_ACCES.indexOf(String((V2.user && V2.user.email) || '').toLowerCase()) >= 0) {
        P.push({ k: 'planOpso2027', doc: 'planOpso2027', cls: 'p2', accent: 'var(--pil-fiche)', ico: 'fiche', tag: 'Interne', t: 'Plan du contrat 2027', d: 'Le document interne : le barème de RFA proposé, ce qu\'il rend à OPSO et ce qu\'il nous reste, palier par palier.', go: 'Ouvrir le document' });
      }
      // 19/11/2026 — écran « Prévision du contrat » : même public que le plan (V2.PLAN_OPSO_ACCES), tuile à côté de lui.
      if (window.V2_BRAND && window.V2_BRAND.opso && V2.pages.opsoprevision && V2.opsoPrevisionOk && V2.opsoPrevisionOk()) {
        P.push({ k: 'opsoprevision', cls: 'p2', accent: 'var(--pil-fiche)', ico: 'grid', tag: 'Interne', t: 'Prévision du contrat 2027', d: 'Les curseurs de négociation, les simulations par palier et le suivi réel mois par mois.', go: 'Ouvrir la prévision' });
      }
      function tile(p) {
        var nav = p.doc ? ('V2.ouvrirDocProtege(\'' + p.doc + '\')') : p.route ? ('V2.go(\'' + p.route.name + '\'' + (p.route.param ? ',\'' + p.route.param + '\'' : '') + ')') : ('V2.go(\'' + p.k + '\')');
        return '<a class="v2-pil ' + p.cls + '"' + (p.accent ? ' style="--accent:' + p.accent + '"' : '') + ' onmousemove="V2.homeSpot(event,this)" onclick="' + nav + '">' +
          '<div class="v2-pil-head"><div class="v2-pil-ico">' + ICO(p.ico, 26) + '</div>' + (p.tag ? '<span class="v2-pil-num">' + p.tag + '</span>' : '') + '</div>' +
          '<div class="v2-pil-t">' + p.t + '</div><div class="v2-pil-d">' + p.d + '</div>' +
          '<div class="v2-pil-go">' + p.go + ' <span class="arrow">→</span></div></a>';
      }
      // Une tuile dont l'écran n'est pas chargé (app OPSO allégée, module
      // optionnel absent) ne s'affiche pas : un clic vers rien n'existe pas.
      P = P.filter(function (p) { return p.doc ? true : p.route ? !!V2.pages[p.route.name] : !!V2.pages[p.k]; });
      // Accueil regroupé "par moment d'usage" (hors OPSO qui garde son ordre suivi-groupement)
      var pilHtml, todoTuile = false, g4Mode = false;
      if (V2.enGroupement()) {
        // 01/10/2026 — Will : « l'accueil doit être les différentes features,
        // pas directement le pilotage » → l'accueil ne montre plus que les
        // espaces ; le tableau de bord est l'écran « opsobord ».
        pilHtml = '<div class="v2-piliers oa-espaces">' + P.map(tile).join('') + '</div>';
      } else {
        // Accueil g4 (30/09/2026, validé par Will) : voir G4_PORTES / g4OutilsHtml plus haut.
        // La To do list a sa propre porte : la petite carte V2.todo.cardHtml() ferait doublon.
        g4Mode = true;
        todoTuile = !!V2.pages.todo;
        // Textes propres à l'espace Escale (24/09/2026) : ils remplacent ceux de ces deux portes.
        _g4Esc = {};
        if (window.V2_BRAND && window.V2_BRAND.escale) {
          P.forEach(function (x) { if (x.k === 'pharma' || x.k === 'pilotage') _g4Esc[x.k] = x.d; });
        }
      }

      var firstName = (V2.user && V2.user.name ? V2.user.name.split(' ')[0] : 'Will');
      // Salutation par moment de la journée : réservée à l'app JARVIS pour ne
      // rien changer au rendu OPSO/Escale (contrôle : « Bonjour » fixe).
      var salut = (!isBrandApart && new Date().getHours() >= 18) ? 'Bonsoir' : 'Bonjour';
      var tiennesTxt = (!isBrandApart && mesOfficines != null) ? ' · <b>vos officines : ' + hxNum(mesOfficines) + '</b>' : '';


      // La cascade d'entrée ne joue qu'une fois par session : V2.render() est
      // rappelé quand les relances arrivent et quand les ventes finissent, ce
      // deuxième rendu doit arriver déjà visible (v2-home-still), pas rejouer
      // la poussée depuis le centre.
      var jouerAnim = !_homeAnimJoue;
      _homeAnimJoue = true; // posée dès le tout premier rendu : jamais rejouée ensuite (relances, ventes)
      var homeAnimCls = jouerAnim ? 'js-anim' : 'v2-home-still';

      if (g4Mode) {
        u2Accueil(root, { nb: nbPharma, partiel: partiel, mes: mesOfficines, salut: salut, prenom: String((V2.user && V2.user.name) || '').split(' ')[0] });
        return;
      }
      root.innerHTML = topbar() +
        '<div class="v2-wrap narrow v2-home-x ' + homeAnimCls + '">' +
          '<div class="v2-hero">' +
            '<h1>' + salut + ' <span class="ac">' + esc(firstName) + '</span></h1>' +
            '<p class="v2-hero-sub">' + cap(today) + ' · ' + (partiel
              ? '<span id="v2-ventes-etat">Chargement des ventes… <b>' + ((V2.ventesProgres && V2.ventesProgres.n) || 0) + '</b> / ' + ((V2.ventesProgres && V2.ventesProgres.total) || '?') + '</span>'
              : '<b>' + nbPharma + '</b> officines actives') + tiennesTxt + '</p>' +
          '</div>' +
          '<div class="v2-search" role="button" tabindex="0" aria-label="Rechercher une pharmacie, un produit" onclick="V2.onTopSearch()"><span class="srch-ic">' + ICO('search', 18, 2) + '</span>' +
            '<input readonly aria-hidden="true" tabindex="-1" placeholder="' + (V2.enGroupement() ? 'Chercher' : 'Cherchez') + ' une pharmacie, un produit…" style="cursor:pointer"><kbd>' + MOD + 'K</kbd></div>' +
          relancesCardHtml() +
          // Accueil « objets bien rangés » : la grande tuile To do list suffit, la petite carte faisait doublon.
          (V2.todo && !todoTuile ? V2.todo.cardHtml() : '') +
          pilHtml +
        '</div>';
      if (V2.enGroupement() && V2.opsoGroupement) { V2.opsoGroupement.espaces(root); }
    },
    // appelé par V2.render() dès qu'on quitte l'accueil : boucles arrêtées, écouteurs retirés
    quitter: function () { u2Demonter(); }
  };

  // ════════════════════════════════════════════
  // COMMAND PALETTE ⌘K
  // ════════════════════════════════════════════
  var cmdkIdx = null, cmdkSel = 0, cmdkResults = [], cmdkProd = null, cmdkMols = null;
  function buildCmdkIndex() {
    var idx = [];
    // Pages
    var PAGES = [['home', 'Accueil', 'opp'], ['pharma', 'Opportunités pharmacie', 'opp'], ['offilog', 'Offilog · parapharmacie & prix concurrents', 'spark'], ['pilotage', 'Pilotage CA & marge', 'pilo']];
    if (!V2.enGroupement() && V2.pages.concurrents) PAGES.splice(3, 0, ['concurrents', 'Concurrents · la carte des grossistes, leurs prix, actualité', 'spark']);
    // 04/09/2026 — l'app OPSO redevient un simple visu groupement : plus de
    // fiches commerciales chez elle (v2-fiches n'y est plus chargé).
    if (V2.enGroupement() && V2.pages.marketing) PAGES.splice(2, 0, ['marketing', (V2.groupementOnglets ? 'Imprimer le catalogue · les plus commandés, en fiches A4' : 'Fiches marketing OPSO'), 'fiche']);
    else if (V2.pages.marketing) PAGES.splice(2, 0, ['marketing', 'Marketing', 'spark']);
    // 29/09/2026 — écrans OPSO Pharmacies / Meilleurs achats, atteignables au clavier.
    if (V2.enGroupement() && V2.pages.opsobord) PAGES.push(['opsobord', ((V2.groupement && V2.groupement.textes && V2.groupement.textes.bordPalette) || 'Tableau de bord · chiffre, rémunération, trajectoire'), 'grid']);
    if (V2.enGroupement() && V2.pages.opsopharmacies) PAGES.push(['opsopharmacies', 'Pharmacies · évolution par officine', 'pharma']);
    if (V2.enGroupement() && V2.pages.opsoachats) PAGES.push(['opsoachats', (V2.groupementOnglets ? 'Les plus commandés' : 'Meilleurs achats') + ' · classement par nombre de pharmacies', 'cat']);
    if (V2.enGroupement() && V2.groupementDocs && V2.pages[V2.groupementDocs.route]) PAGES.push([V2.groupementDocs.route, V2.groupementDocs.palette, 'fiche']);
    if (V2.enGroupement() && V2.groupementProduits && V2.pages[V2.groupementProduits.route]) PAGES.push([V2.groupementProduits.route, V2.groupementProduits.palette, 'cat']);
    if (V2.enGroupement() && V2.groupementFiche && V2.pages[V2.groupementFiche.route]) PAGES.push([V2.groupementFiche.route, V2.groupementFiche.palette, 'fiche']);
    if (V2.enGroupement() && V2.groupementReco && V2.pages[V2.groupementReco.route]) PAGES.push([V2.groupementReco.route, V2.groupementReco.palette, 'cat']);
    if (V2.enGroupement() && V2.groupementTournees && V2.pages[V2.groupementTournees.route] && V2.groupementTournees.visible()) PAGES.push([V2.groupementTournees.route, V2.groupementTournees.palette, 'opp']);
    if (window.V2_BRAND && window.V2_BRAND.opso && V2.pages.opsoprix) PAGES.push(['opsoprix', 'Offre Privilège OPSO Santé · PFHT, prix habituel, prix négocié', 'cat']);
    // 19/11/2026 — Prévision du contrat : absente de la palette pour tout compte hors V2.PLAN_OPSO_ACCES
    if (window.V2_BRAND && window.V2_BRAND.opso && V2.pages.opsoprevision && V2.opsoPrevisionOk && V2.opsoPrevisionOk()) PAGES.push(['opsoprevision', 'Prévision du contrat · curseurs, simulations et suivi réel', 'grid']);
    // Une seule entrée « La carte » (l'entrée « Copilote » en doublon est retirée le 27/08/2026).
    if (!V2.enGroupement() && V2.pages.carte) PAGES.splice(1, 0, ['carte', 'La carte · officines, clients, prospects, tournée', 'pharma']);
    if (!V2.enGroupement() && V2.pages.infos) PAGES.splice(1, 0, ['infos', 'Infos du matin', 'spark']);
    if (!V2.enGroupement() && V2.pages.produits) PAGES.splice(1, 0, ['produits', 'Produits · catalogue des 7 établissements', 'cat']);
    // molecules / catalogue / appro restent dans ⌘K : c'est le chemin de secours
    // depuis qu'ils ont quitté les tuiles de l'accueil.
    if (!V2.enGroupement() && V2.pages.molecules) PAGES.splice(4, 0, ['molecules', 'Catalogue & prix (par produit)', 'cat']);
    if (!V2.enGroupement() && V2.pages.appro) PAGES.push(['appro', 'Appro Intégral · vue achats détaillée', 'spark']);
    if (!V2.enGroupement() && V2.pages.marchefr) PAGES.push(['marchefr', 'Le marché · le marché français d’une référence, région par région', 'cat']);
    if (!V2.enGroupement() && V2.pages.biosimilaires) PAGES.splice(4, 0, ['biosimilaires', 'Base Biosimilaires (marché FR)', 'cat']);
    if (!V2.enGroupement() && V2.pages.blocnotes) PAGES.push(['blocnotes', 'Bloc-notes · écrire ou dicter ; le robot met le CRM à jour le soir', 'fiche']);   // 16/10/2026
    if (!tournInterdit() && V2.pages.tournees) PAGES.push(['tournees', 'Tournées · quelle tournée de livraison travailler en premier', 'pharma']);   // 10/11/2026
    if (docOk() && V2.pages.documents) PAGES.push(['documents', 'Documents · tarifs, conditions et catalogues, rangés par dossier', 'fiche']);   // 16/10/2026 : seulement si documents_acces_ok() = true
    if (!V2.enGroupement() && V2.pages.mallette) PAGES.push(['mallette', 'La Mallette · les documents à envoyer, en un seul PDF ou séparés', 'fiche']);   // 16/10/2026
    if (!(V2.enGroupement() || (window.V2_BRAND && window.V2_BRAND.escale)) && V2.pages.lgo) PAGES.push(['lgo', 'Logiciels officine · importer le catalogue (LGPI, Winpharma, LEO…)', 'list']);
    // Le module Rendez-vous n'était atteignable que par sa tuile. Mis en avant
    // le 17/08, il doit aussi se trouver au clavier — c'est le chemin de ceux
    // qui l'utiliseront tous les jours.
    if (!V2.enGroupement() && V2.pages.rdv) {
      PAGES.splice(1, 0, ['rdv', 'Rendez-vous · prise de RDV & campagnes', 'cal']);
      if (V2.pages.campagne) PAGES.push(['campagne', 'Campagne de rendez-vous · un par un ou groupé en copie cachée', 'cal']);
      if (V2.pages.rdvradar) PAGES.push(['rdvradar', 'Qui inviter · les officines à relancer en priorité', 'cal']);
      if (V2.pages.rdvappels) PAGES.push(['rdvappels', 'Qui appeler · les officines sans adresse mail', 'cal']);
      if (V2.pages.rdvmodeles) PAGES.push(['rdvmodeles', 'Mes modèles de mail de rendez-vous', 'cal']);
      if (V2.pages.rdvsuivi) PAGES.push(['rdvsuivi', 'Suivi & contrôle des rendez-vous', 'cal']);
      if (V2.pages.rdvdispo) PAGES.push(['rdvdispo', 'Mes disponibilités & mon lien de réservation', 'cal']);
    }
    // Une page non chargée (app OPSO allégée) ne se propose pas au clavier.
    // 27/11/2026 — apps de groupement à onglets : ni « Accueil » (l'app s'ouvre sur le Tableau de bord), ni écran fusionné (Suivi groupement).
    if (V2.enGroupement() && V2.groupementOnglets) PAGES = PAGES.filter(function (p) { return p[0] !== 'home' && !V2.groupementOnglets.remplace(p[0]); });
    PAGES = PAGES.filter(function (p) { return p[0] === 'home' || !!V2.pages[p[0]]; });
    PAGES.forEach(function (p) { idx.push({ grp: 'Pages', label: p[1], ico: p[2], action: function () { V2.go(p[0]); } }); });
    // 14/10/2026 — chaque grossiste est trouvable au clavier (« Sagitta », « Giphar »…) et ouvre sa fiche.
    // La base se charge à la demande : au premier ⌘K on la demande, l'index se reconstruit à son arrivée.
    if (!V2.enGroupement() && V2.pages.concurrents) {
      if (window.GROSSISTES_DATA && window.GROSSISTES_DATA.grossistes) {
        window.GROSSISTES_DATA.grossistes.forEach(function (g) {
          if (g.fusionne_dans) return;
          idx.push({ grp: 'Grossistes', label: String(g.nom).split('(')[0].split(' — ')[0].trim(), ico: 'spark', meta: String(g.id).toLowerCase(), action: function () { V2.go('concurrents', 'g/' + g.id); try { history.replaceState(null, '', '#concurrents/g/' + encodeURIComponent(g.id)); } catch (e) {} } });
        });
      } else if (V2.grossistesPret && !V2._grossistesCmdk) {
        V2._grossistesCmdk = true;
        V2.grossistesPret(function () { cmdkIdx = null; });
      }
    }
    // Espace Groupements (sous-vue de pharma avec param) — recherchable dans ⌘K
    if (!V2.enGroupement() && V2.pages.pharma) {
      idx.push({ grp: 'Pages', label: 'Groupements · listes & listings produits', ico: 'list', action: function () { V2.go('pharma', 'groupements'); } });
    }
    if (!V2.enGroupement() && V2.pages.carteGrp) {
      idx.push({ grp: 'Pages', label: 'Carte groupements · clients & prospects par groupement', ico: 'pharma', action: function () { V2.go('carteGrp'); } });
    }
    // Tournée prospect : intégrée au Copilote (Organisateur de tournée) — recherchable via l'entrée « Copilote ».
    // Pharmacies
    (V2.pharmacies || []).forEach(function (p) {
      idx.push({ grp: 'Pharmacies', label: p.name, ico: 'pharma', meta: '', pid: String(p.id), lieu: (p.ville || '') + (p.cp ? ' · ' + p.cp : ''), vil: p.ville || '', cp: p.cp || '', action: function () { V2.go('pharma', p.id); } });
    });
    // Produits — 21/10/2026 : TOUT le catalogue (et non plus le top 300 par rotation), sur désignation, CIP,
    // molécule et laboratoire. Textes normalisés UNE fois ici (pas à chaque touche). Le catalogue complet
    // arrive à la demande : au premier ⌘K on le demande, l'index se reconstruit à son arrivée ; en attendant,
    // l'ancien comportement (top 300 par rotation, désignation + CIP).
    cmdkProd = null; cmdkMols = null;
    var CAT = (V2.produits && V2.produits.catalogueIndex && (V2.pages.produits || V2.pages.molecules)) ? V2.produits.catalogueIndex() : null;
    // 22/10/2026 — produits sans molécule : la DCI de la base nationale (table du Comptoir, même fichier,
    // une seule demande). Demandée au premier ⌘K ; l'index se reconstruit à son arrivée, comme le catalogue.
    var RM = (V2.comptoir && V2.comptoir.repliMol && V2.pages.produits) ? V2.comptoir.repliMol() : null;
    if (!RM && V2.comptoir && V2.comptoir.chargerNational && V2.pages.produits && !V2._natCmdk) {
      V2._natCmdk = true;
      try { V2.comptoir.chargerNational().then(cmdkRelancer, function () {}); } catch (e) {}
    }
    RM = RM || {};
    if (CAT) {
      var vend = {}; (window.PROD_STATS || []).forEach(function (r) { vend[String(r.c)] = r.n || 1; });
      cmdkProd = []; var mm = {};
      for (var ck in CAT) {
        if (!Object.prototype.hasOwnProperty.call(CAT, ck)) continue;
        var o = CAT[ck], rm = RM[ck], mol = o.mol || (rm && rm.mol) || '', nm = deaccLower(mol);
        cmdkProd.push({ cip: String(o.cip), d: o.d, mol: mol, nd: deaccLower(o.d),
          hay: deaccLower(o.d + ' ' + o.cip + ' ' + mol + ' ' + (o.labo || '') + (rm ? ' ' + rm.dci : '')), v: vend[String(o.cip)] || 0 });
        if (nm) { var e = mm[nm] || (mm[nm] = { lib: mol, nm: nm, nb: 0 }); e.nb++; }
      }
      cmdkMols = Object.keys(mm).map(function (k) { return mm[k]; });
    } else {
      var PS = window.PROD_STATS || [];
      PS.slice(0, 300).forEach(function (r) {
        idx.push({ grp: 'Produits', label: r.d, ico: 'pill', meta: r.c, action: function () { V2.go('molecules', r.c); } });
      });
      if (V2.produits && V2.produits.catalogueIndex && V2.loadFiles && V2.pages.produits && !V2._catCmdk) {
        V2._catCmdk = true;
        try {
          var pr = V2.loadFiles(['catcomplet']);
          if (pr && pr.then) pr.then(cmdkRelancer, function () {});
        } catch (e) {}
      }
    }
    return idx;
  }
  // Un fichier attendu par l'index vient d'arriver : index à refaire, recherche en cours relancée.
  function cmdkRelancer() {
    cmdkIdx = null;
    var bd = document.getElementById('v2-cmdk'), inp = document.getElementById('v2-cmdk-input');
    if (bd && bd.classList.contains('open') && inp && inp.value) { cmdkResults = cmdkSearch(inp.value); renderCmdkResults(); }
  }
  // 21/10/2026 — clic sur un produit / une molécule : le Comptoir, recherche remplie, filtres remis à zéro, panneau ouvert.
  // Sans Comptoir (app OPSO, autres marques) : l'ancien chemin ; sans cette page non plus, rien.
  function cmdkOuvrirProduit(cip, d, mol) {
    if (V2.comptoir && V2.comptoir.depuisRecherche && V2.pages.produits) { V2.comptoir.depuisRecherche({ cip: cip, q: mol || d, mol: cip ? null : mol }); return; }
    if (cip && V2.pages.molecules) V2.go('molecules', cip);
  }
  function deaccLower(s) {
    s = String(s == null ? '' : s).toLowerCase();
    return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s;
  }
  // 26/11/2026 — Will : une officine se présente par son nom, puis son titulaire, puis sa ville et son code postal
  // (v2-pharma.js) ; sans cet écran (autres applis), la ville et le code postal comme avant.
  function sousOfficine(pid, tit, ville, cp) {
    if (V2.officineSous && V2.titulaireDe) return V2.officineSous(V2.titulaireDe(pid, tit), ville, cp);
    return (ville || '') + (cp ? ' · ' + cp : '');
  }
  function cmdkSearch(q) {
    if (!cmdkIdx) cmdkIdx = buildCmdkIndex();
    q = (q || '').trim().toLowerCase();
    if (!q) return cmdkIdx.filter(function (x) { return x.grp === 'Pages'; });
    var scored = [];
    for (var i = 0; i < cmdkIdx.length; i++) {
      var x = cmdkIdx[i], l = x.label.toLowerCase();
      var pos = l.indexOf(q);
      if (pos < 0 && (x.meta || '').indexOf(q) < 0) continue;
      scored.push({ x: x, s: (pos === 0 ? 0 : pos < 0 ? 50 : 10) + l.length / 200 });
    }
    scored.sort(function (a, b) { return a.s - b.s; });
    var out = scored.slice(0, 24).map(function (o) { return o.x; });
    // 21/10/2026 — Molécules (3 au plus) puis Produits (8 au plus) : tout le catalogue, sans accents ni casse,
    // dès 3 caractères. Classement : le nom qui commence par la saisie d'abord, puis ce que nous vendons.
    if (q.length >= 3 && cmdkProd) {
      var nq3 = deaccLower(q), tk = nq3.split(/\s+/).filter(Boolean);
      var tous = function (h) { for (var t = 0; t < tk.length; t++) if (h.indexOf(tk[t]) < 0) return false; return true; };
      var mols = cmdkMols.filter(function (m) { return tous(m.nm); });
      mols.sort(function (a, b) { return ((a.nm.indexOf(nq3) === 0 ? 0 : 1) - (b.nm.indexOf(nq3) === 0 ? 0 : 1)) || (b.nb - a.nb); });
      mols.slice(0, 3).forEach(function (m) {
        out.push({ grp: 'Molécules', label: m.lib.charAt(0) + m.lib.slice(1).toLowerCase(), ico: 'pill', meta: m.nb + ' produit' + (m.nb > 1 ? 's' : ''),
          action: function () { cmdkOuvrirProduit(null, m.lib, m.lib); } });
      });
      var prods = [];
      for (var pi = 0; pi < cmdkProd.length; pi++) { if (tous(cmdkProd[pi].hay)) prods.push(cmdkProd[pi]); }
      prods.sort(function (a, b) {
        return ((a.nd.indexOf(nq3) === 0 ? 0 : 1) - (b.nd.indexOf(nq3) === 0 ? 0 : 1)) || ((b.v > 0) - (a.v > 0)) || (b.v - a.v);
      });
      prods.slice(0, 8).forEach(function (r) {
        out.push({ grp: 'Produits', label: r.d, ico: 'pill', meta: r.mol ? r.mol + ' · ' + r.cip : r.cip,
          action: function () { cmdkOuvrirProduit(r.cip, r.d, r.mol); } });
      });
    }
    // Toutes les officines de France (base nationale) : trouver PAR NOM / VILLE / CP / TITULAIRE,
    // prospects compris. Clic -> fiche pharmacie (éditable même si non cliente).
    if (q.length >= 2 && window.PHARMA_FR && window.PHARMA_FR.p) {
      var shown = {}; out.forEach(function (x) { if (x.pid != null) shown[String(x.pid)] = 1; });
      var D = window.PHARMA_FR, P = D.p, nq = deaccLower(q), extra = [];
      // 11/09/2026 — perf : noms/villes/titulaires normalisés UNE fois (et non
      // 3 × 18 000 normalisations Unicode à chaque touche).
      if (!D.__norm || D.__norm.length !== P.length) {
        D.__norm = new Array(P.length);
        for (var z = 0; z < P.length; z++) { var pz = P[z]; D.__norm[z] = [deaccLower(pz[6]), deaccLower(pz[7]), String(pz[8] || ''), deaccLower(pz[10])]; }
      }
      var NP = D.__norm;
      for (var k = 0; k < P.length && extra.length < 20; k++) {
        var p = P[k], id = String(p[13] || ''), np = NP[k];
        if (!id || shown[id]) continue;
        if (np[0].indexOf(nq) >= 0 || np[1].indexOf(nq) >= 0 ||
            np[2].indexOf(q) >= 0 || np[3].indexOf(nq) >= 0) {
          shown[id] = 1;
          extra.push({ grp: 'Officines (France entière)', label: (p[6] || p[10] || 'Pharmacie'), ico: 'pharma',
            meta: sousOfficine(id, p[10], p[7], p[8]), pid: id,
            action: (function (pid) { return function () { V2.go('pharma', pid); }; })(id) });
        }
      }
      out = out.concat(extra);
    }
    // Prospects déjà créés à la main (Supabase 'newpharma')
    if (q.length >= 2 && V2._newph && V2._newph.length) {
      var nq2 = deaccLower(q), seen2 = {};
      out.forEach(function (x) { if (x.pid != null) seen2[String(x.pid)] = 1; });
      V2._newph.forEach(function (o) {
        var d = o.data || {}, id = String(o.sid); if (seen2[id]) return;
        var hay = deaccLower((d.nom || '') + ' ' + (d.ville || '') + ' ' + (d.cp || '') + ' ' + (d.titulaire || ''));
        if (hay.indexOf(nq2) >= 0) out.push({ grp: 'Fiches créées', label: (d.nom || 'Prospect'), ico: 'pharma',
          meta: sousOfficine(id, d.titulaire, d.ville, d.cp), pid: id,
          action: (function (pid) { return function () { V2.go('pharma', pid); }; })(id) });
      });
    }
    // 16/10/2026 — homonymes (« PHARMACIE DE LA TOUR » à Saint-Amand ET à Gruissan) : une cliente
    // n'affichait que son nom, deux lignes identiques. Dès qu'un nom revient dans la liste, la cliente
    // reçoit sa ville et son code postal, au format des autres rubriques. Copie : l'index n'est pas
    // touché (son `meta` sert aussi à la recherche).
    // 19/10/2026 — étendu à TOUTES les clientes : au téléphone, « on ne sait pas laquelle c'est » avec le nom
    // seul ; la ville et le code postal s'affichent comme pour les officines de France entière.
    out = out.map(function (x) {
      if (x.pid == null || x.meta || !x.lieu) return x;
      var y = {}; for (var c in x) y[c] = x[c]; y.meta = x.vil != null ? sousOfficine(x.pid, '', x.vil, x.cp) : x.lieu; return y;
    });
    // Toujours proposer de CRÉER une fiche prospect si on ne trouve pas (ou pour ajouter)
    if (q.length >= 2) {
      out.push({ grp: 'Créer', label: '➕ Créer une fiche prospect « ' + q + ' »', ico: 'pharma',
        action: (function (name) { return function () { if (V2.createProspect) V2.createProspect(name); }; })(q.trim()) });
    }
    return out;
  }
  function loadNewProspects() {
    if (!V2.profil || !V2.profil.loadScope) return;
    // Les fiches créées à la main sont des enregistrements 'client' d'id « px_… » portant un nom.
    V2.profil.loadScope('client').then(function (all) {
      V2._newph = (all || []).filter(function (o) { return String(o.sid).indexOf('px_') === 0 && o.data && o.data.nom && !o.data.archive; });
      var bd = document.getElementById('v2-cmdk'), inp = document.getElementById('v2-cmdk-input');
      if (bd && bd.classList.contains('open') && inp && inp.value) { cmdkResults = cmdkSearch(inp.value); renderCmdkResults(); }
    }).catch(function () {});
  }
  // Chargeur partagé de la base nationale (2,7 Mo, lazy) — pour la recherche d'accueil et les fiches prospect.
  // ── OFFICINES FERMÉES (27/11/2026, choix de Will « Retirer de la carte ») — fermeture prouvée à l'annuaire des entreprises
  // (nom de la pharmacie + titulaire, tous les établissements fermés) : absentes de TOUTES les cartes, mais la fiche reste et la
  // recherche la trouve toujours. Liste : PHARMA_FR.meta.fermees (fichier versionné fermetures_carte.json, recopié à chaque
  // fabrication). Seul juge, appelé par chaque carte avant de poser un point. Une cliente n'est jamais retirée.
  V2.pfFermee = function (p, D) {
    D = D || window.PHARMA_FR;
    var m = D && D.meta, f = m && m.fermees;
    if (!p || !f || !f.length) return false;
    if (!m._fermeesSet || m._fermeesSrc !== f) { var s = {}; for (var i = 0; i < f.length; i++) s[String(f[i])] = 1; m._fermeesSet = s; m._fermeesSrc = f; }
    if (!m._fermeesSet[String(p[13])]) return false;
    return String((D.seg && D.seg[p[4]]) || '').indexOf('Client') !== 0;
  };
  // ── VÉRITÉ CLIENT (canonique, partagée) — un client = officine dont l'id est dans WML_OFFICINES.
  // Le seg BRUT de PHARMA_FR est FAUX (gonflé). MÊME règle que le Copilote (reconcileWithWml).
  // Idempotent (flag D._wmlRecon). À appeler dès que PHARMA_FR est chargé, avant tout affichage de client.
  // 21/09/2026 — c'est le SEUL réconciliateur : La carte et la carte des groupements en portaient chacune
  // une copie, avec un palier calculé sur le seul CA national (ancien, 603 officines) — ouvrir Pharmacies
  // après La carte écrasait les bons paliers. Le palier se lit d'abord dans le CA du CRM (o.ca).
  // `force` = repasser malgré le flag (le CA protégé ou WML sont arrivés après le premier passage).
  // Nom canonique d'un groupement (fusionne les variantes via window.GRP_ALIAS, produit par les agents)
  V2.canonGrp = function (name) { var A = window.GRP_ALIAS || {}; return A[String(name || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || name; };
  // Seuils du palier client A/B/C — décision Will du 21/09/2026 : le palier se lit au CA MOYEN PAR
  // MOIS (5 000 €/mois pour A, 1 500 €/mois pour B), jamais en dur sur le total. Le nombre de mois
  // couverts vient de window.WML_MOIS (wml-officines-data.js) ; repli à 8 si absent — c'est le nombre
  // de mois du jeu de données du 21/09/2026, ça retombe donc exactement sur les anciens seuils fixes
  // (40 000 € / 12 000 €).
  V2.seuilsPalier = function () {
    var m = (window.WML_MOIS && window.WML_MOIS.length) ? window.WML_MOIS.length : 8;
    return { a: 5000 * m, b: 1500 * m, mois: m };
  };
  // 06/11/2026 — JUMEAUX (décision de Will, liste écrite) : 47 pharmacies (46 + Porte d'Azur) que l'annuaire national (12/2024) connaît sous un
  // AUTRE code que la cliente (reprise, compte neuf, n° FINESS à la place du CIP). La carte montrait deux points : la cliente
  // (ajoutée par ajouterClientsSansPoint) et sa ligne annuaire restée « Prospect, 0 € ». Clé = code annuaire, valeur = code
  // cliente (WML_OFFICINES). Chaque paire relue : même nom, même code postal, un seul candidat (~/tournees-ops/enquete-doublons-
  // 2026-11-06.md §3). Pas de rapprochement automatique par le nom (voisines homonymes) ; les 6 paires douteuses n'y sont PAS.
  V2.JUMEAUX = {
    '2014950': '2002055', '2006609': '2003792', '2014924': '2006238', '2005316': '2006479', '2005020': '2006793', '2116473': '2009672',
    '2212004': '2009715', '2114544': '2009866', '2116562': '2009921', '2230987': '2009992', '2105257': '2010082', '2212732': '2010106',
    '2229861': '2010264', '2262626': '2010406', '380009332': '2010810', '2200910': '2010838', '2028450': '2010851', '130057458': '2010853',
    '440014009': '2011018', '2000805': '2011239', '2015294': '2020399', '2008604': '2021104', '2002869': '2021261', '2013862': '2023211',
    '2009552': '2037046', '2015045': '2059583', '2006543': '2062711', '2014325': '2063411', '2000671': '2069209', '2012635': '2070874',
    '2001189': '2071443', '2014459': '2074072', '2009353': '2099783', '2014705': '2101949', '2009535': '2114476', '2013501': '2117079',
    '2015300': '2119317', '2009403': '2126722', '2015223': '2131313', '2014928': '2184564', '830009254': '2212266', '2014582': '2213605',
    '2008814': '2218797', '2006487': '2243933', '2014431': '2254180', '2007475': '2281502',
    '830004446': '2211215'   // Pharmacie Porte d'Azur, Bandol : la cliente n'avait aucune adresse, c'est celle-ci (Will, 06/11/2026)
  };
  // Ancien code annuaire d'une cliente jumelle (les infos publiques OFFICINES_INFOS y sont rangées), '' sinon.
  V2.codeAnnuaire = function (pid) {
    var J = V2.JUMEAUX, c = String(pid == null ? '' : pid).replace(/[^0-9]/g, '');
    if (!V2._jumInv) { V2._jumInv = {}; for (var a in J) V2._jumInv[J[a]] = a; }
    return V2._jumInv[c] || '';
  };
  // 06/11/2026 — point de l'ANNUAIRE d'une cliente (décision de Will : la petite carte du secteur suit la grande carte).
  // Les lat/lng de WML_OFFICINES sont le CENTRE DE LA COMMUNE (generate_wml_v2.py géocode « code postal + ville ») : 1 142
  // clientes s'y empilaient. L'annuaire (PHARMA_FR, colonnes 0/1) place l'officine : même code, sinon le code annuaire de la
  // jumelle (V2.JUMEAUX), comme la grande carte. Garde-fou : deux codes postaux CONNUS de départements différents → pas de
  // point (Persan 95 / Chambly 60, mis de côté par Will). Rend [lat, lng], ou null : l'appelant garde alors le point WML.
  function deptCp(cp) {
    cp = String(cp == null ? '' : cp).replace(/[^0-9]/g, ''); if (!cp) return '';
    while (cp.length < 5) cp = '0' + cp;
    if (/^9[78]/.test(cp)) return cp.slice(0, 3);
    if (/^20/.test(cp)) return +cp >= 20200 ? '2B' : '2A';
    return cp.slice(0, 2);
  }
  V2.pointAnnuaire = function (pid, cp) {
    var D = window.PHARMA_FR; if (!D || !D.p) return null;
    if (V2._ptAnnD !== D || V2._ptAnnN !== D.p.length) {   // index refait si la base change ou grandit
      var I = {};
      D.p.forEach(function (p) {
        if (p._wml) return;   // ligne ajoutée par la grande carte AVEC le point WML : ce n'est pas l'annuaire
        [p[13], p._ann].forEach(function (k) { k = String(k == null ? '' : k).replace(/[^0-9]/g, ''); if (k && !I[k]) I[k] = p; });
      });
      V2._ptAnnI = I; V2._ptAnnD = D; V2._ptAnnN = D.p.length;
    }
    var c = String(pid == null ? '' : pid).replace(/[^0-9]/g, ''); if (!c) return null;
    var p = V2._ptAnnI[c] || V2._ptAnnI[V2.codeAnnuaire(c)];
    if (!p || typeof p[0] !== 'number' || typeof p[1] !== 'number' || (!p[0] && !p[1])) return null;
    var a = deptCp(p[8]), b = deptCp(cp);
    return (a && b && a !== b) ? null : [p[0], p[1]];
  };
  V2.reconcilePharma = function (force) {
    var D = window.PHARMA_FR, W = window.WML_OFFICINES;
    if (!D || !D.p || !D.seg || (D._wmlRecon && !force) || !W || !W.length) return;
    var segIdx = {}; for (var s = 0; s < D.seg.length; s++) segIdx[D.seg[s]] = s;
    function ensureSeg(l) { if (segIdx[l] == null) { D.seg.push(l); segIdx[l] = D.seg.length - 1; } return segIdx[l]; }
    var iA = ensureSeg('Client A'), iB = ensureSeg('Client B'), iC = ensureSeg('Client C'), iPro = ensureSeg('Prospect');
    var canon = function (x) { return String(x || '').normalize ? String(x || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '') : String(x || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); };
    var grpIdx = {}; for (var g = 0; g < D.grp.length; g++) grpIdx[canon(D.grp[g])] = g;
    function ensureGrp(nm) { var k = canon(nm); if (grpIdx[k] == null) { D.grp.push(nm); grpIdx[k] = D.grp.length - 1; } return grpIdx[k]; }
    var wml = {}; W.forEach(function (o) { if (o && o.id) wml[String(o.id).replace(/[^0-9]/g, '')] = o; });
    // Jumeau : la ligne annuaire prend le code de la cliente (UNE fiche, au point de l'annuaire) ; l'ancien code reste dans p._ann.
    var J = V2.JUMEAUX;
    D.p.forEach(function (p) { var c = J[String(p[13] || '').replace(/[^0-9]/g, '')]; if (c && wml[c]) { p._ann = String(p[13]); p[13] = String(wml[c].id); } });
    var seuils = V2.seuilsPalier();
    var nC = 0;
    D.p.forEach(function (p) {
      var o = wml[String(p[13] || '').replace(/[^0-9]/g, '')];
      if (o) { var ca = o.ca || p[12] || 0; p[4] = ca >= seuils.a ? iA : (ca >= seuils.b ? iB : iC); var gr = o.groupement && String(o.groupement).trim(); if (gr && gr !== '—') p[3] = ensureGrp(V2.canonGrp(gr)); nC++; }
      else if (D.seg[p[4]] !== 'Prospect') { p[4] = iPro; }
    });
    // Canonicalise TOUS les groupements (fusionne les doublons partout dans l'appli)
    if (window.GRP_ALIAS) D.p.forEach(function (p) { var g = D.grp[p[3]]; if (g && g !== '—') { var cg = V2.canonGrp(g); if (cg !== g) p[3] = ensureGrp(cg); } });
    var OV = window.GRP_OVR;   // corrections manuelles de groupement (propagation)
    // 16/10/2026 — correction retirée : le groupement de la base revient tout de suite (V2.pfPoser l'a noté avant de le changer)
    if (OV) D.p.forEach(function (p) { var id = String(p[13] || ''), g = OV[id.replace(/[^0-9]/g, '')]; if (g) V2.pfPoser(p, 3, ensureGrp(V2.canonGrp(g)));   // 30/11/2026 : la saisie de l'équipe passe aussi par la table (« Lafayette » = « Pharmacie Lafayette »)
       else if (D._base && D._base[id] && D._base[id].hasOwnProperty(3)) p[3] = D._base[id][3]; });
    // 16/10/2026 — ville et code postal corrigés sur une fiche : listes, recherche et carte lisent p[7] / p[8]
    var LO = V2.lieuOvr;
    if (LO) D.p.forEach(function (p) { var l = LO[String(p[13] || '')]; if (l) { if (l.ville) V2.pfPoser(p, 7, l.ville); if (l.cp) V2.pfPoser(p, 8, l.cp); } });
    D._wmlRecon = true; if (D.meta) D.meta.clients = nC;
    D._reconN = (D._reconN || 0) + 1;   // 22/11/2026 : les calculs gardés en mémoire (part des groupements) savent qu'ils doivent se refaire
  };
  // 16/10/2026 — pose une correction dans la base nationale en mémoire (p = ligne de PHARMA_FR, col = colonne) en notant d'abord,
  // une seule fois, la valeur de la base : une correction vidée (v vide) la remet aussitôt, sans attendre un rechargement.
  V2.pfPoser = function (p, col, v) {
    var D = window.PHARMA_FR; if (!D || !p) return;
    var id = String(p[13] || ''), B = D._base || (D._base = {}), b = B[id] || (B[id] = {});
    if (!b.hasOwnProperty(col)) b[col] = p[col];
    var nv = (v != null && v !== '') ? v : b[col];
    if (p[col] !== nv) { p[col] = nv; D.__norm = null; D._reconN = (D._reconN || 0) + 1; }   // la recherche relit noms / villes / CP / titulaires normalisés
  };
  // 01/12/2026 — les tables protégées de la base nationale (CA, segmentation, commercial, CONTACTS mails/tél.) : UNE seule promesse, partagée
  // par tous les appels. Des écrans bâtissent leur index des mails une seule fois (relances, ciblage de campagne, bloc-notes) : leur rappel
  // ne doit partir qu'après l'arrivée de la table. Délai maximal 8 s, échec ou délai = on rend la main quand même (jamais d'attente infinie).
  // Côté groupement, la table n'est pas demandée : rien à attendre (null).
  // La liste des tables à demander : les CONTACTS jamais côté groupement (rôle opso = liste blanche du seau, la demande serait refusée).
  V2.clesTablesPharmaFr = function () {
    var k = ['pharmafrca', 'pharmafrseg', 'pharmafrcomm'];
    if (!V2.enGroupement()) k.push('pharmafrcontacts', 'mailscomplement', 'grpinfo');   // 01/12/2026 : les mails retrouvés (MAILS_COMPLEMENT) et l'annuaire des groupements (GRP_INFO) arrivent avec les contacts
    return k;
  };
  V2.tablesPharmaFr = function () {
    if (!window.PHARMA_FR || !V2.loadFiles || V2.enGroupement()) return null;
    if (V2._pfrTables) return V2._pfrTables;
    V2._pfrTables = new Promise(function (ok) {
      var t = setTimeout(ok, 8000), fin = function () { clearTimeout(t); ok(); };
      try { V2.loadFiles(V2.clesTablesPharmaFr()).then(fin, fin); } catch (e) { fin(); }
    }).then(function () { V2._pfrTablesFin = true; });
    return V2._pfrTables;
  };
  // Appelle cb tout de suite s'il n'y a rien à attendre, sinon à la fin de la promesse ci-dessus.
  V2.apresTablesPharmaFr = function (cb) {
    var pr = V2.tablesPharmaFr();
    if (!pr || V2._pfrTablesFin) { cb(); return; }
    pr.then(function () { cb(); });
  };
  V2.ensurePharmaFr = function (cb) {
    if (window.PHARMA_FR) {
      try { V2.reconcilePharma(); } catch (e) {}
      if (!cb) { V2.tablesPharmaFr(); return; }
      V2.apresTablesPharmaFr(function () { try { V2.reconcilePharma(); } catch (e) {} cb(); });
      return;
    }
    V2._pfrCbs = V2._pfrCbs || []; if (cb) V2._pfrCbs.push(cb);
    if (V2._pfrLoading) return;
    V2._pfrLoading = true;
    var s = document.createElement('script'); s.src = (window.V2_DATA_BASE || '../') + 'v2/pharma-fr-data.js?v=' + (window.V2_DATAV || '');
    s.onload = s.onerror = function () {
      V2._pfrLoading = false;
      // la colonne CA protégée se recolle dès que la carte publique est là
      // (jamais côté OPSO : segmentation et commercial affecté du réseau Intégral, 30/09/2026)
      // 01/12/2026 — les rappels attendent les tables protégées (contacts compris), délai maximal 8 s.
      var suite = function () {
        try { V2.reconcilePharma(); } catch (e) {}
        var cbs = V2._pfrCbs || []; V2._pfrCbs = [];
        cbs.forEach(function (f) { try { f(); } catch (e) {} });
      };
      if (window.PHARMA_FR) { try { V2.apresTablesPharmaFr(suite); } catch (e) { suite(); } } else suite();
    };
    document.head.appendChild(s);
  };
  function renderCmdkResults() {
    var box = document.getElementById('v2-cmdk-results'); if (!box) return;
    if (!cmdkResults.length) { box.innerHTML = '<div class="v2-cmdk-grp">Aucun résultat</div>'; return; }
    var html = '', lastGrp = null;
    cmdkResults.forEach(function (x, i) {
      if (x.grp !== lastGrp) { html += '<div class="v2-cmdk-grp">' + x.grp + '</div>'; lastGrp = x.grp; }
      html += '<div class="v2-cmdk-item' + (i === cmdkSel ? ' sel' : '') + '" data-i="' + i + '">' +
        '<span class="ico">' + ICO(x.ico || 'chev', 17) + '</span><span class="lbl">' + esc(x.label) + '</span>' +
        (x.meta ? '<span class="meta">' + esc(x.meta) + '</span>' : '') + '</div>';
    });
    box.innerHTML = html;
    Array.prototype.forEach.call(box.querySelectorAll('.v2-cmdk-item'), function (el) {
      el.onclick = function () { var i = +el.dataset.i; if (cmdkResults[i]) { V2.closeCmdk(); cmdkResults[i].action(); } };
    });
  }
  function preloadPharmaFrForSearch() {
    loadNewProspects();   // recharge les fiches créées (petite table) à chaque ouverture
    if (window.PHARMA_FR || !V2.ensurePharmaFr) return;
    V2.ensurePharmaFr(function () {   // dès que la base est là, on relance la recherche courante
      var bd = document.getElementById('v2-cmdk'), inp = document.getElementById('v2-cmdk-input');
      if (bd && bd.classList.contains('open') && inp && inp.value) { cmdkResults = cmdkSearch(inp.value); renderCmdkResults(); }
    });
  }
  // 21/10/2026 — le panneau produit du Comptoir (z-index 900) recouvrait la recherche (z-index 200) : ⌘K ouvert
  // depuis le panneau restait invisible. On referme le panneau, la recherche passe devant.
  function cmdkFermerPanneau() { try { if (V2.comptoir && V2.comptoir.fermerPanneau) V2.comptoir.fermerPanneau(); } catch (e) {} }
  V2.openCmdk = function () {
    if (!V2.user) return;   // pas de recherche/navigation tant qu'on n'est pas connecté (écran login)
    var bd = document.getElementById('v2-cmdk'); if (!bd) return;
    cmdkFermerPanneau();
    bd.classList.add('open');
    preloadPharmaFrForSearch();
    var inp = document.getElementById('v2-cmdk-input');
    inp.value = ''; cmdkSel = 0; cmdkResults = cmdkSearch(''); renderCmdkResults();
    setTimeout(function () { inp.focus(); }, 60);
  };
  // Détection terrain : sur mobile (tactile), on ouvre la recherche et on focus
  // l'input DANS le geste tactile (les navigateurs mobiles bloquent un focus
  // différé hors interaction → le clavier ne montait pas). Desktop garde le ⌘K.
  function isMobileField() {
    try { return window.matchMedia && window.matchMedia('(max-width:640px), (pointer:coarse)').matches; } catch (e) { return false; }
  }
  V2.onTopSearch = function () {
    if (isMobileField()) {
      var bd = document.getElementById('v2-cmdk');
      var inp = document.getElementById('v2-cmdk-input');
      if (bd && inp) {
        cmdkFermerPanneau();
        bd.classList.add('open');
        preloadPharmaFrForSearch();
        inp.value = ''; cmdkSel = 0; cmdkResults = cmdkSearch(''); renderCmdkResults();
        try { inp.focus(); } catch (e) {}   // focus synchrone = clavier mobile garanti
        return;
      }
    }
    V2.openCmdk();
  };
  V2.closeCmdk = function () { var bd = document.getElementById('v2-cmdk'); if (bd) bd.classList.remove('open'); };
  function mountCmdk() {
    if (document.getElementById('v2-cmdk')) return;
    var bd = document.createElement('div');
    bd.id = 'v2-cmdk'; bd.className = 'v2-cmdk-bd';
    bd.innerHTML = '<div class="v2-cmdk" onclick="event.stopPropagation()">' +
      '<div class="v2-cmdk-search">' + ICO('search', 22, 2) + '<input id="v2-cmdk-input" placeholder="Une pharmacie (nom, ville, CP), un produit, une page…" autocomplete="off" autocorrect="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><kbd style="font-family:var(--mono);font-size:11px;background:#F1F3F8;padding:4px 8px;border-radius:7px;color:var(--ip-ink-2);font-variant-numeric:tabular-nums">Esc</kbd>' +
      // 19/10/2026 — au téléphone il n'y a pas de touche Échap : un « Annuler » à portée de pouce (caché sur ordinateur).
      '<button type="button" class="v2-cmdk-x" onclick="V2.closeCmdk()">Annuler</button></div>' +
      '<div id="v2-cmdk-results" class="v2-cmdk-results"></div>' +
      '<div class="v2-cmdk-foot"><span>↑↓ naviguer</span><span>↵ ouvrir</span><span>Esc fermer</span></div>' +
      '</div>';
    bd.onclick = function () { V2.closeCmdk(); };
    document.body.appendChild(bd);
    var inp = bd.querySelector('#v2-cmdk-input');
    var cmdkTimer = null;   // 11/09/2026 — perf : on cherche 80 ms après la dernière touche
    inp.addEventListener('input', function () {
      clearTimeout(cmdkTimer);
      cmdkTimer = setTimeout(function () { cmdkSel = 0; cmdkResults = cmdkSearch(inp.value); renderCmdkResults(); }, 80);
    });
    inp.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') { e.preventDefault(); cmdkSel = Math.min(cmdkSel + 1, cmdkResults.length - 1); renderCmdkResults(); scrollSel(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); cmdkSel = Math.max(cmdkSel - 1, 0); renderCmdkResults(); scrollSel(); }
      else if (e.key === 'Enter') { e.preventDefault(); var x = cmdkResults[cmdkSel]; if (x) { V2.closeCmdk(); x.action(); } }
      else if (e.key === 'Escape') { V2.closeCmdk(); }
    });
    function scrollSel() { var s = bd.querySelector('.v2-cmdk-item.sel'); if (s) s.scrollIntoView({ block: 'nearest' }); }
  }
  V2.invalidateCmdk = function () { cmdkIdx = null; };
  // 19/11/2026 (l'aube) — l'accueil pose sa propre zone de recherche : mêmes résultats et mêmes gestes que le ⌘K (rien de dupliqué)
  V2.cmdkChercher = function (q) {
    if (!V2.user) return [];
    return cmdkSearch(q).map(function (x) { return { grp: x.grp, label: x.label, meta: x.meta || '', ico: ICO(x.ico || 'chev', 17), action: x.action }; });
  };
  V2.cmdkPreparer = function (suite) {
    loadNewProspects();
    if (window.PHARMA_FR || !V2.ensurePharmaFr) return;
    V2.ensurePharmaFr(function () { if (suite) suite(); });
  };

  // raccourci clavier global ⌘K / Ctrl+K
  document.addEventListener('keydown', function (e) {
    if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); V2.openCmdk(); }
    else if (e.key === 'Escape') { V2.closeCmdk(); }
  });

  // ── Photo de produit cassée (404 chez un tiers : cdn.pharma-gdd.com, weserv→offilog.fr…) ──
  // Un seul gestionnaire, jamais un onerror recopié par écran. `error` ne remonte pas sur
  // <img> : on l'intercepte en phase de CAPTURE au niveau du document (ça marche quand même,
  // la capture descend vers la cible avant que l'événement n'ait besoin de remonter).
  // Limité aux <img data-imgprod> (photo de produit) : jamais les autres images de l'app.
  // Se retire après le premier remplacement — ne boucle jamais, même si le data: échouait.
  var IMGPROD_SECOURS = 'data:image/svg+xml;utf8,' + encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24">' +
    '<rect width="24" height="24" fill="#EEF2FA"/>' +
    '<g fill="none" stroke="#AEB8CE" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">' +
    '<rect x="3" y="8" width="18" height="8" rx="4" transform="rotate(-30 12 12)"/><path d="M8.8 7.2 14 16.4"/>' +
    '</g></svg>');
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.hasAttribute('data-imgprod') || t.dataset.imgprodSecouru) return;
    t.dataset.imgprodSecouru = '1';
    t.removeAttribute('crossorigin');
    t.src = IMGPROD_SECOURS;
  }, true);

  // ── helpers ───────────────────────────────────
  // 03/09/2026 — échappe AUSSI l'apostrophe. Le pattern onclick="V2.x('+esc(d)+')"
  // est partout : sans ', une donnée avec apostrophe refermait la chaîne JS et
  // permettait d'exécuter du script. `&#39;` s'affiche exactement comme ' —
  // aucun changement visible.
  function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  V2.esc = esc; V2.cap = cap;

  // ── SIGNATURE SHELL (styles injectés localement, idempotent) ──────────
  // Trois gestes invariants posés ici pour le chrome global : (1) la donnée a
  // sa voix mono ; (2) le wordmark devient marque-outil ; (3) le login est un
  // manifeste sobre. On ne touche ni structure ni classes : on raffine.
  function injectShellStyles() {
    if (document.getElementById('v2-shell-styles')) return;
    // --v2-spark : étincelle chaude de marque (orange IP). Neutralisée en vert
    // sous OPSO pour ne JAMAIS faire fuiter l\'orange dans l\'autre marque.
    var isOpso = V2.enGroupement();
    var SPARK = isOpso ? 'var(--info)' : '#F39A1B';
    var css =
      // Variable locale d\'étincelle, posée sur la racine du shell.
      '.v2-top,.v2-login{--v2-spark:' + SPARK + '}' +

      // ══ TOP BAR — raffinée ═══════════════════════════════════════════
      // (2) Wordmark signature : la baseline banale devient marque-outil mono.
      // 25/09/2026 — 9,5px/9px étaient sous le plancher de lecture (12px) : cette
      // règle (injectée après v2.css) gagnait sur le fichier et rendait "ESPACE
      // COMMERCIAL" illisible. Remonté à 12px, desktop et mobile.
      '.v2-brand-s{font-family:var(--mono);text-transform:uppercase;letter-spacing:.1em;' +
        'font-size:12px;font-weight:500;color:var(--muted);line-height:1;font-variant-numeric:tabular-nums}' +
      '@media(max-width:640px){.v2-brand-s{letter-spacing:.08em}}' +
      // Point-étincelle après le wordmark : signature de marque minuscule.
      '.v2-brand-dot{display:inline-block;width:5px;height:5px;border-radius:50%;margin-left:5px;' +
        'vertical-align:middle;background:var(--v2-spark);' +
        'box-shadow:0 0 0 2px color-mix(in srgb,var(--v2-spark) 20%,transparent)}' +
      // Le wordmark respire au survol : lift signature + le logo prend sa lumière.
      '.v2-brand{transition:transform .22s var(--mo-ease-soft,ease)}' +
      '.v2-brand:hover{transform:translateY(-1px)}' +
      '.v2-brand .v2-logo{transition:box-shadow .22s var(--mo-ease-soft,ease),transform .22s var(--mo-ease-soft,ease)}' +
      '.v2-brand:hover .v2-logo{box-shadow:0 6px 18px color-mix(in srgb,var(--info) 34%,transparent);transform:translateY(-1px)}' +
      // Liseré de tête sur la topbar : seule grammaire d\'appartenance, teintée
      // par la lumière du pilier courant, prolongée d\'une pointe chaude à droite.
      '.v2-top{position:relative}' +
      '.v2-top::after{content:"";position:absolute;left:0;right:0;bottom:0;height:1px;pointer-events:none;' +
        'background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 34%,transparent),transparent 55%,' +
        'transparent 88%,color-mix(in srgb,var(--v2-spark) 22%,transparent))}' +
      // Pastille recherche ⌘K : kbd raffiné. La taille, l'avatar, « + » et les menus de la barre sont dans v2-pieces.css.
      '.v2-top-search kbd{border:1px solid var(--line);box-shadow:0 1px 0 rgba(16,19,28,.04)}' +

      // ══ LOGIN — première impression de marque ════════════════════════
      // Scène : dégradé de marque sobre (double halo info) + trame de points
      // très légère + pointe chaude en bas. Pas de backdrop-filter (Safari).
      '.v2-login{overflow:hidden}' +
      '.v2-login::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:0;' +
        'background:' +
          'radial-gradient(ellipse 72% 58% at 50% -6%,color-mix(in srgb,var(--info) 16%,var(--halo)),transparent 60%),' +
          'radial-gradient(ellipse 46% 40% at 92% 104%,color-mix(in srgb,var(--v2-spark) 9%,transparent),transparent 62%),' +
          'radial-gradient(circle at center,var(--card-2) 0.8px,transparent 0.9px);' +
        'background-size:auto,auto,22px 22px;' +
        'background-position:center top,center,center;' +
        'opacity:1;-webkit-mask-image:radial-gradient(ellipse 90% 90% at 50% 30%,#000 55%,transparent 100%);' +
        'mask-image:radial-gradient(ellipse 90% 90% at 50% 30%,#000 55%,transparent 100%)}' +
      // Carte : bord premium (double liseré interne clair) + entrée en douceur.
      '.v2-login-card{position:relative;z-index:1;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,' +
        '0 0 0 1px var(--line),var(--sh-3);' +
        'animation:v2-login-card var(--mo-dur,320ms) var(--mo-ease-in,cubic-bezier(.32,.72,0,1)) both}' +
      '@keyframes v2-login-card{from{opacity:0;transform:translateY(10px) scale(.985)}to{opacity:1;transform:none}}' +
      // Le monogramme arrive en pop discret, jamais clinquant.
      '.v2-login-logo{position:relative;box-shadow:0 8px 22px color-mix(in srgb,var(--info) 30%,transparent),' +
        '0 1px 0 rgba(255,255,255,.35) inset;' +
        'animation:v2-login-mono var(--mo-dur,320ms) var(--mo-ease-in,cubic-bezier(.32,.72,0,1)) both}' +
      '@keyframes v2-login-mono{from{opacity:0;transform:translateY(6px) scale(.92)}to{opacity:1;transform:none}}' +
      // Titre net, baseline login en mono uppercase = même voix que le wordmark.
      '.v2-login h1{margin-bottom:5px}' +
      // 25/09/2026 — 10,5px sous le plancher de lecture (12px).
      '.v2-login p{font-family:var(--mono);text-transform:uppercase;letter-spacing:.09em;font-size:12px;' +
        'color:var(--muted-2);margin-bottom:24px;font-variant-numeric:tabular-nums}' +
      // Micro-séparateur d\'étincelle sous la baseline : signe de marque discret.
      '.v2-login-spark{width:34px;height:2.5px;border-radius:2px;margin:0 auto 22px;' +
        'background:linear-gradient(90deg,var(--info),var(--v2-spark));opacity:.9}' +
      // Champs : les inputs de login gagnent en assise (padding, animation d\'entrée).
      '.v2-login .v2-field{font-size:15px;margin-bottom:12px}' +
      '.v2-login-fields{animation:v2-login-rise var(--mo-dur,320ms) var(--mo-ease-in,cubic-bezier(.32,.72,0,1)) 60ms both}' +
      '@keyframes v2-login-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}' +
      // Bouton « Afficher » : plus lisible au survol.
      '#v2-eye{border-radius:8px;transition:color .15s var(--ease-soft),background .15s var(--ease-soft)}' +
      '@media(max-width:640px){#v2-eye{min-height:44px;display:flex;align-items:center}}' +
      '#v2-eye:hover{color:var(--ip-ink-2);background:var(--card-2)}' +
      // Pied de carte : réassurance sobre en mono.
      // 25/09/2026 — 9px sous le plancher de lecture (12px).
      '.v2-login-foot{margin-top:22px;font-family:var(--mono);text-transform:uppercase;letter-spacing:.08em;' +
        'font-size:12px;color:var(--muted-2);display:flex;align-items:center;justify-content:center;gap:7px;line-height:1;font-variant-numeric:tabular-nums}' +
      '.v2-login-foot::before{content:"";width:5px;height:5px;border-radius:50%;flex:0 0 auto;' +
        'background:var(--c-mint);box-shadow:0 0 0 3px color-mix(in srgb,var(--c-mint) 20%,transparent)}' +

      // 14/10/2026 — page de maintenance : même scène que la connexion, point ambre.
      '.v2-maint-t{font-size:17px;font-weight:700;letter-spacing:-.01em;color:var(--ip-ink-2);margin:0 0 8px}' +
      '.v2-maint-s{font-size:14px;line-height:1.5;color:var(--muted);margin:0 0 18px}' +
      '.v2-maint .v2-login-foot::before{background:var(--c-amber);box-shadow:0 0 0 3px color-mix(in srgb,var(--c-amber) 20%,transparent)}' +
      '@media (prefers-reduced-motion:reduce){.v2-login-card,.v2-login-logo,.v2-login-fields{animation:none}' +
        '.v2-brand,.v2-brand .v2-logo,.v2-top-search{transition:none}}';
    var st = document.createElement('style');
    st.id = 'v2-shell-styles';
    st.textContent = css;
    document.head.appendChild(st);
  }
  V2.injectShellStyles = injectShellStyles;

  // ════════════════════════════════════════════
  // BOOT
  // ════════════════════════════════════════════
  V2.boot = async function () {
    var root = $app();
    root.innerHTML = '<div class="v2-loading"><div class="v2-spinner"></div><div>Connexion…</div></div>';
    mountCmdk();
    // 11/09/2026 — perf : les modules différés partent dès maintenant, pendant
    // l'authentification (et pendant que l'utilisateur tape son mot de passe).
    if (V2.lancerModules) V2.lancerModules();
    var logged = await V2.loadUserProfile();
    if (!logged) { if (V2.enMaintenance || maintenanceVue()) V2.renderMaintenance(); else V2.renderLogin(); return; }
    try { localStorage.removeItem('v2-maintenance'); } catch (e) {}
    root.innerHTML = '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement de vos données…</div></div>';
    var opso = V2.enGroupement();   // mode groupement (OPSO, Essentiels) : chargement allégé
    // PPHT et PROD_STATS ne sont plus des balises d'index.html (CRM) : ils doivent
    // être en mémoire AVANT bench (applyPPHT, déclenché à l'arrivée de bench, en a
    // besoin — sinon les nets princeps sont figés faux, sans erreur). OPSO les a
    // encore en balises : on ne recharge que ce qui manque.
    var prealables = [];
    if (typeof window.PPHT === 'undefined') prealables.push('ppht');
    if (typeof window.PROD_STATS === 'undefined') prealables.push('prodstats');
    // charge données Supabase + fichiers essentiels en parallèle
    await Promise.all([
      // OPSO : les achats par officine (protégés) doivent être en mémoire
      // AVANT que loadData ne fabrique les fiches — c'est lui qui les répartit.
      // CRM : loadData() sans WML_OFFICINES ne faisait que 3 requêtes Supabase de
      // repli (1 000 ventes tronquées) aussitôt écrasées par le vrai loadData()
      // du premier rendu — retirées le 11/09/2026.
      // OPSO : même chose, retirées le 16/10/2026 (décision de Will). `wml` n'est pas
      // encore demandé ici : ce loadData() tombait à CHAQUE ouverture sur le repli
      // (≈ 480 Ko, jamais affiché). Le vrai loadData() du premier rendu vient après
      // cette attente : les achats par officine sont donc bien déjà en mémoire.
      ((window.V2_BRAND && window.V2_BRAND.opso) ? V2.loadFiles(['opsostats', 'opsolisting']) : Promise.resolve()),   // fichiers propres à OPSO
      // le léger d'abord (bench public + colonnes protégées, petites tables) ;
      // establishments (4,3 Mo protégé) part EN FOND après le premier rendu :
      // l'attendre bloquerait la première connexion le temps du téléchargement.
      // 11/09/2026 (phase 2) — CRM : le catalogue (bench 2,9 Mo + prodstats
      // 0,7 Mo + tables protégées) N'EST PLUS attendu ici : l'accueil ne le lit
      // pas. Chaque écran déclare ce qu'il lit (`needs`, voir V2.render) et le
      // charge s'il manque ; le tout part EN FOND juste après le premier rendu.
      // OPSO garde l'ancien enchaînement (PPHT/PROD_STATS en balises).
      (opso
        ? (prealables.length ? V2.loadFiles(prealables) : Promise.resolve()).then(function () { return V2.loadFiles(V2.NEEDS_DEFAUT); })
        : Promise.resolve())
    ]);
    if (!opso) V2.loadFiles(['establishments']);   // aucun écran OPSO ne le lit (30/09/2026)
    // 05/11/2026 — âge du tarif des NR (écran Produits) : petit fichier, la mention apparaît dès qu'il arrive.
    if (!opso) V2.loadFiles(['tarifage']).then(function () { if (V2.route && V2.route.name === 'produits') V2.render(); });
    V2.invalidateCmdk();
    V2.route = parseHash();
    V2.render();
    if (!opso) {
      setTimeout(function () {
        // loadFiles enchaîne ppht + prodstats AVANT bench (v2-boot.js).
        V2.loadFiles(V2.NEEDS_DEFAUT).then(function () { V2.invalidateCmdk(); });
      }, 250);
    }
    // 14/10/2026 — un compte bloqué pendant que l'app reste ouverte bascule sur la
    // page de maintenance au retour sur l'écran (relu au plus toutes les 5 min).
    if (!V2._veilleBlocage) {
      V2._veilleBlocage = true; var vuBlocage = 0;
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible' || !V2.user || Date.now() - vuBlocage < 300000) return;
        vuBlocage = Date.now(); V2.verifierBlocage();
      });
    }
    window.addEventListener('hashchange', function () {
      var r = parseHash();
      if (r.name !== V2.route.name || r.param !== V2.route.param) { __clearStaleErrBanner(); V2.route = r; V2.render(); }
    });
  };

  // ── MAINTENANCE ───────────────────────────────
  // 14/10/2026 — Will coupe provisoirement l'accès de certains comptes (ban Supabase).
  // Ils voient cette page, jamais une erreur. Le repère local la réaffiche à la
  // réouverture même si Supabase a retiré la session ; « Réessayer » rouvre la connexion.
  function maintenanceVue() { try { return localStorage.getItem('v2-maintenance') === '1'; } catch (e) { return false; } }
  V2.renderMaintenance = function () {
    var root = $app();
    injectShellStyles();
    try { document.documentElement.style.setProperty('--accent', 'var(--info)'); } catch (e) {}
    try { localStorage.setItem('v2-maintenance', '1'); } catch (e) {}
    // Rangement local des fichiers protégés vidé, comme à la déconnexion.
    try { caches.keys().then(function (ks) { ks.forEach(function (k) { if (k.indexOf('v2-protege-') === 0) caches.delete(k); }); }); } catch (e) {}
    root.innerHTML = '<div class="v2-login v2-maint"><div class="v2-login-card">' +
      '<div class="v2-login-logo">' + ICO('logo', 30) + '</div>' +
      '<h1>' + ((window.V2_BRAND && window.V2_BRAND.name) || 'Intégral Pharma') + '</h1>' +
      '<p>' + ((window.V2_BRAND && window.V2_BRAND.sub) || 'Espace commercial · CRM') + '</p>' +
      '<div class="v2-login-spark" aria-hidden="true"></div>' +
      '<div class="v2-login-fields">' +
        '<h2 class="v2-maint-t">Maintenance en cours</h2>' +
        '<div class="v2-maint-s">L’application est momentanément indisponible. Merci de réessayer un peu plus tard.</div>' +
        '<button type="button" class="v2-btn v2-btn-primary" id="v2-maint-btn">Réessayer</button>' +
      '</div>' +
      '<div class="v2-login-foot">Mise à jour en cours</div>' +
      '</div></div>';
    document.getElementById('v2-maint-btn').onclick = function () {
      try { localStorage.removeItem('v2-maintenance'); } catch (e) {}
      V2.enMaintenance = false; V2.renderLogin();
    };
  };

  // ── LOGIN ─────────────────────────────────────
  V2.renderLogin = function () {
    var root = $app();
    injectShellStyles();
    // Login = scène marque : la lumière neutre/info (bleu marque) pour le halo signature.
    try { document.documentElement.style.setProperty('--accent', 'var(--info)'); } catch (e) {}
    var inst = V2.installerVisible();   // 25/11/2026 — la carte d'installation sous la connexion (Phirst, iPhone dans Safari)
    root.innerHTML = '<div class="v2-login' + (inst ? ' v2-login-inst' : '') + '"><div class="v2-login-card">' +
      '<div class="v2-login-logo">' + ICO('logo', 30) + '</div>' +
      '<h1>' + ((window.V2_BRAND && window.V2_BRAND.name) || 'Intégral Pharma') + '</h1>' +
      '<p>' + ((window.V2_BRAND && window.V2_BRAND.sub) || 'Espace commercial · CRM') + '</p>' +
      '<div class="v2-login-spark" aria-hidden="true"></div>' +
      '<form class="v2-login-fields" onsubmit="return false">' +
        '<input class="v2-field" id="v2-email" type="email" inputmode="email" aria-label="Adresse email" placeholder="Email" autocomplete="username">' +
        '<div style="position:relative">' +
          '<input class="v2-field" id="v2-pass" type="password" aria-label="Mot de passe" placeholder="Mot de passe" autocomplete="current-password" style="padding-right:82px">' +
          '<button type="button" id="v2-eye" aria-label="Afficher le mot de passe" style="position:absolute;right:6px;top:50%;transform:translateY(-50%);background:none;border:0;color:var(--muted);font-family:inherit;font-size:12.5px;font-weight:600;line-height:1;cursor:pointer;padding:10px">Afficher</button>' +
        '</div>' +
        '<button type="submit" class="v2-btn v2-btn-primary" id="v2-login-btn">Se connecter</button>' +
        '<div class="v2-login-err" id="v2-login-err" role="alert"></div>' +
      '</form>' +
      '<div class="v2-login-foot">Connexion sécurisée</div>' +
      '</div>' + (inst ? '<div class="v2-inst-place" style="width:100%;max-width:380px">' + V2.installerCarte() + '</div>' : '') + '</div>';
    var btn = document.getElementById('v2-login-btn');
    var err = document.getElementById('v2-login-err');
    function submit() {
      var em = document.getElementById('v2-email').value.trim();
      var pw = document.getElementById('v2-pass').value;
      if (!em || !pw) { err.textContent = 'Email et mot de passe requis'; return; }
      btn.textContent = 'Connexion…'; btn.disabled = true; err.textContent = '';
      V2.signIn(em, pw).then(function (r) {
        if (r.ok) { V2.boot(); }
        else if (r.maintenance) { V2.renderMaintenance(); }
        else { err.textContent = r.msg || 'Identifiants incorrects'; btn.textContent = 'Se connecter'; btn.disabled = false; document.getElementById('v2-email').focus(); }
      }).catch(function () {
        err.textContent = 'Connexion impossible — vérifiez votre connexion internet.';
        btn.textContent = 'Se connecter'; btn.disabled = false;
      });
    }
    // le <form> capte le clic sur le bouton submit ET la touche Entrée : un
    // SEUL déclencheur, sinon le login partait deux fois (double V2.boot, double
    // listener hashchange). Pas de btn.onclick en plus.
    var frm = btn.form;
    if (frm) { frm.addEventListener('submit', function (e) { e.preventDefault(); submit(); }); }
    else { btn.onclick = submit; }
    var eye = document.getElementById('v2-eye');
    if (eye) eye.onclick = function () { var p = document.getElementById('v2-pass'); var show = p.type === 'password'; p.type = show ? 'text' : 'password'; this.textContent = show ? 'Masquer' : 'Afficher'; this.setAttribute('aria-label', (show ? 'Masquer' : 'Afficher') + ' le mot de passe'); };
    document.getElementById('v2-email').focus();
  };

  // démarrage
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { setTimeout(V2.boot, 60); });
  else setTimeout(V2.boot, 60);
})();
