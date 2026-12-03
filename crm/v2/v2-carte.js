/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · LA CARTE — toutes les officines de France (ex-« Copilote »)
   ~19 500 officines actives (hors Corse) : nos clients par commercial,
   prospects, UGA, groupements. Leaflet + clustering. Popup court
   (fiche · tournée · itinéraire) ; la fiche complète porte le reste.
   Refonte 27/08/2026 (Will : « beaucoup plus simple ») : une seule barre
   d'outils, plus de colonnes latérales, tout le secondaire sous
   « Plus de filtres ». Fond Esri Light Gray (CARTO exige une clé).
   Données : pharma-fr-data.js (lazy). Point = [lat,lng,uga,grp,seg,comm,
   nom,ville,cp,tel,titulaire,email].
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  V2.pages = V2.pages || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };

  var CB = '?v=20261203za';
  var map = null, cluster = null, markers = null, D = null, canvas = null;
  var displayMode = 'points';    // points | bulles (taille = CA)
  var tourLayer = null;          // tracé de la tournée (polyline + n° d'arrêts)
  // Routage routier réel (OSRM gratuit) : temps/distances/tracé réels de la tournée courante.
  var routeInfo = null;          // { legsSec, legsM, totalSec, totalM, geometry, source } ou null
  var routeSig = '';             // signature (dépôt+arrêts) à laquelle routeInfo correspond
  var _routeFetching = '';       // signature en cours de récupération (anti-doublon)
  var _routeTO = null;           // debounce du fetch OSRM
  var zoneLayer = null, zonesOn = false, zoneMetric = 'part';   // choroplèthe par département
  var depot = null;              // { n, lat, lng } point de départ/retour (optionnel)
  var pickDepotMode = false;     // clic carte suivant = définir le dépôt
  // (temps de trajet : travelMin() · durée de visite : serviceMin() — modèles dédiés plus bas)
  // Établissements Intégral (source : site vitrine map-component) — points de départ/retour
  var DEPOTS = [
    { s: 'OPS', n: 'Ouest Pharma Services', city: 'St-Étienne-de-Montluc', lat: 47.2789, lng: -1.7806 },
    { s: 'CPR', n: 'Comptoir Pharmaceutique du Rhône', city: "Saint-Maurice-l'Exil", lat: 45.3936, lng: 4.7806 },
    { s: 'SOP', n: 'Sud Ouest Pharma', city: 'Montayral', lat: 44.4783, lng: 0.9389 },
    { s: 'POS', n: "Pharm'Occitanie Services", city: 'Villeneuve-lès-Béziers', lat: 43.3206, lng: 3.2542 },
    { s: 'HP', n: 'Hyères Pharma', city: 'Hyères', lat: 43.1206, lng: 6.1286 },
    { s: 'SEP', n: 'Sud Est Pharma', city: 'Le Cannet-des-Maures', lat: 43.3925, lng: 6.3406 },
    { s: 'MSP', n: 'Mistral Santé Pharma', city: 'Flassans-sur-Issole', lat: 43.3614, lng: 6.1828 },
    { s: 'ESC', n: 'Escale Pharma', city: 'Chilly-Mazarin', lat: 48.7028, lng: 2.3119 },
    { s: 'PME', n: 'Pharmest', city: 'Metz', lat: 49.1193, lng: 6.1757 }
  ];
  var colorMode = 'type';        // défaut : Client/Prospect (voir d'emblée les ~2200 clientes ET les ~17000 prospects sur toute la France) · comm | type | uga | grp | ca
  var commFocus = [], grpFocus = [], typeFocus = 'all';   // comm/grp = multi-sélection (tableaux) · statut = all | clients | prospects
  // 26/11/2026 — « Ma carte » (v2-carte-secteur.js) : à l'ouverture La carte montre le SECTEUR du commercial ; « Toute la France » reste à un clic.
  // secteurPass : posée par ce module (officine du secteur affiché ?) ; null = Toute la France, comportement d'avant, intact.
  var secteurPass = null;
  var searchTerm = '';   // recherche nom / ville / cp / titulaire
  var listSort = 'nom';  // tri de la liste : nom | ca
  var LIST_STEP = 500, listShown = LIST_STEP;   // liste : rendu par paquets (toutes dispo, DOM borné)
  var deptFocus = [];    // filtre département multi (2 chiffres, 3 pour DOM)
  var caMin = 0;         // filtre CA minimum (€)
  var potMin = 0, POT_HI = 0, repOnly = false;   // 21/09/2026 (lot 2) — potentiel minimum (€) · reprises récentes seulement
  var caMax = 0;         // filtre CA maximum (€) — 0 = pas de plafond (plage de CA)
  var ugaFocus = [];     // filtre UGA multi (secteur)
  var villeFocus = '';   // filtre ville (contient)
  var titFocus = '';     // filtre titulaire (contient)
  // ── Barre de filtres « Direction 2 » (boutons + menus + pastilles + compteur) ──
  var COMMS = [], GRPS = [], DEPTS = [], UGAS = [], CA_HI = 0;   // valeurs de menus (remplies au boot)
  var fbOpen = '', fbFilter = '';        // menu ouvert · recherche dans le menu
  var fbMenuOpts = [], fbMenuSetter = ''; // options courantes du menu (choix par index → zéro échappement)
  var fbChipRm = [];     // pastilles retirables (index → {k, v}) pour les filtres multi
  // Ajoute/retire une valeur d'un filtre multi ('' = tout effacer). Renvoie le nouveau tableau.
  function fbToggleArr(arr, v) { if (!v) return []; var i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); return arr; }
  var DEPT_NAMES = { '01': 'Ain', '02': 'Aisne', '03': 'Allier', '04': 'Alpes-de-Hte-Provence', '05': 'Hautes-Alpes', '06': 'Alpes-Maritimes', '07': 'Ardèche', '08': 'Ardennes', '09': 'Ariège', '10': 'Aube', '11': 'Aude', '12': 'Aveyron', '13': 'Bouches-du-Rhône', '14': 'Calvados', '15': 'Cantal', '16': 'Charente', '17': 'Charente-Maritime', '18': 'Cher', '19': 'Corrèze', '21': "Côte-d'Or", '22': "Côtes-d'Armor", '23': 'Creuse', '24': 'Dordogne', '25': 'Doubs', '26': 'Drôme', '27': 'Eure', '28': 'Eure-et-Loir', '29': 'Finistère', '30': 'Gard', '31': 'Haute-Garonne', '32': 'Gers', '33': 'Gironde', '34': 'Hérault', '35': 'Ille-et-Vilaine', '36': 'Indre', '37': 'Indre-et-Loire', '38': 'Isère', '39': 'Jura', '40': 'Landes', '41': 'Loir-et-Cher', '42': 'Loire', '43': 'Haute-Loire', '44': 'Loire-Atlantique', '45': 'Loiret', '46': 'Lot', '47': 'Lot-et-Garonne', '48': 'Lozère', '49': 'Maine-et-Loire', '50': 'Manche', '51': 'Marne', '52': 'Haute-Marne', '53': 'Mayenne', '54': 'Meurthe-et-Moselle', '55': 'Meuse', '56': 'Morbihan', '57': 'Moselle', '58': 'Nièvre', '59': 'Nord', '60': 'Oise', '61': 'Orne', '62': 'Pas-de-Calais', '63': 'Puy-de-Dôme', '64': 'Pyrénées-Atlantiques', '65': 'Hautes-Pyrénées', '66': 'Pyrénées-Orientales', '67': 'Bas-Rhin', '68': 'Haut-Rhin', '69': 'Rhône', '70': 'Haute-Saône', '71': 'Saône-et-Loire', '72': 'Sarthe', '73': 'Savoie', '74': 'Haute-Savoie', '75': 'Paris', '76': 'Seine-Maritime', '77': 'Seine-et-Marne', '78': 'Yvelines', '79': 'Deux-Sèvres', '80': 'Somme', '81': 'Tarn', '82': 'Tarn-et-Garonne', '83': 'Var', '84': 'Vaucluse', '85': 'Vendée', '86': 'Vienne', '87': 'Haute-Vienne', '88': 'Vosges', '89': 'Yonne', '90': 'Belfort', '91': 'Essonne', '92': 'Hauts-de-Seine', '93': 'Seine-St-Denis', '94': 'Val-de-Marne', '95': "Val-d'Oise", '971': 'Guadeloupe', '972': 'Martinique', '973': 'Guyane', '974': 'La Réunion', '976': 'Mayotte' };
  var COMM_COL = {}, GRP_COL = {};
  var PALETTE = ['#0050E6', '#EA580C', '#0F7A52', '#7C3AED', '#C7283D', '#00B5D8', '#C7791A',
    '#DB2777', '#2563EB', '#16A34A', '#9333EA', '#DC2626', '#0891B2', '#CA8A04'];
  // Segmentation (client/prospect) — LA CARTE, 27/08/2026 : UNE couleur, celle
  // d'Intégral, pour les clients (le point grossit avec le palier) ; les prospects
  // en gris neutre. Avant : trois verts + un bleu + un ambre — Will : « le bordel ».
  var SEG_COL = { 'Client A': '#0034A0', 'Client B': '#0050E6', 'Client C': '#4D86F0', 'Prospect': '#A3ABBD', 'Non défini': '#C9CFD9' };
  // 26/10/2026 — couleur « Suivi des prospects » (Pauline S., 4 états choisis par Will). Priorité rouge > vert > gris > bleu ;
  // les clientes restent pâles : ce mode sert à choisir où prospecter.
  var SUIVI_COL = { rouge: '#D92D20', vert: '#12A150', gris: '#8B93A3', bleu: '#2563EB', client: '#E1E5EC', attente: '#C9CFD9' };
  // 19/11/2026 — le mode « Prospection » a déménagé dans l'écran Tournées (v2-tournees-carte.js) : il lui faut seulement ces couleurs.
  V2.carteSuiviCol = SUIVI_COL;
  var suivi = null;   // { pret, vu, rdv: { cip: date } | null, rouge: { cip: 1 } | null } — lu au choix du mode
  function suiviEtat(p) {
    if (isClient(p)) return 'client';
    if (!suivi || !suivi.pret) return 'attente';
    var k = String(p[13] || '');
    if (suivi.rouge && suivi.rouge[k]) return 'rouge';
    if (suivi.rdv && suivi.rdv[k]) return 'vert';
    if (V2.rdvVuLe && V2.rdvVuLe(k)) return 'gris';
    return 'bleu';
  }
  function chargerSuivi() {
    suivi = { pret: false };
    Promise.all([
      V2.rdvVuCharger ? V2.rdvVuCharger() : Promise.resolve(false),
      V2.rdvProchainsCharger ? V2.rdvProchainsCharger() : Promise.resolve(null),
      (V2.profil && V2.profil.nePasRetourner) ? V2.profil.nePasRetourner() : Promise.resolve(null)
    ]).then(function (r) {
      suivi = { pret: true, vu: r[0] === true, rdv: r[1], rouge: r[2] };
      if (colorMode !== 'suivi' || displayMode !== 'points' || zonesOn) return;
      var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml();
      recolor();
    });
  }
  // Appelé par le Profil commercial (v2-profil.js) après un enregistrement : l'officine change de couleur sans recharger.
  V2.carteProfilChange = function (st, sid, data) {
    if (st !== 'client' || !suivi || !suivi.rouge) return;
    if (data && data.ne_pas_retourner) suivi.rouge[String(sid)] = 1; else delete suivi.rouge[String(sid)];
    if (colorMode === 'suivi') recolor();
  };

  function css(href) { var l = document.createElement('link'); l.rel = 'stylesheet'; l.href = href; document.head.appendChild(l); }
  function js(src, cb) { var s = document.createElement('script'); s.src = src; s.onload = cb; s.onerror = function () { cb('err'); }; document.head.appendChild(s); }
  function ensureLeaflet(cb) {
    var V = 'vendor/leaflet/';
    // clustering OPTIONNEL : on tente le plugin mais on n'échoue jamais dessus
    function afterL() { if (window.L.markerClusterGroup) { cb(); return; } js(V + 'leaflet.markercluster.js' + CB, function () { cb(); }); }
    if (window.L) { afterL(); return; }
    css(V + 'leaflet.css' + CB); css(V + 'MarkerCluster.css' + CB); css(V + 'MarkerCluster.Default.css' + CB);
    js(V + 'leaflet.js' + CB, function () {});
    var t0 = Date.now(), iv = setInterval(function () {
      if (window.L) { clearInterval(iv); afterL(); }
      else if (Date.now() - t0 > 15000) { clearInterval(iv); cb('err'); }
    }, 100);
  }
  // 21/09/2026 — la base passe par le chargeur COMMUN (V2.ensurePharmaFr). La carte posait son propre
  // <script> : quand l'accueil avait déjà lancé le sien, le fichier s'exécutait deux fois et la seconde
  // copie, brute, remplaçait window.PHARMA_FR — la carte corrigeait un objet, le reste de l'appli lisait l'autre.
  function ensureData(cb) {
    if (window.PHARMA_FR) { cb(); return; }
    V2.ensurePharmaFr(function () {
      var suite = function () { cb(window.PHARMA_FR ? null : 'err'); };
      var pr = (window.PHARMA_FR && V2.loadFiles) ? V2.loadFiles(V2.clesTablesPharmaFr ? V2.clesTablesPharmaFr() : ['pharmafrca', 'pharmafrseg', 'pharmafrcomm']) : null;   // CA ET segmentation protégés, attendus avant de dessiner
      if (pr && pr.then) pr.then(suite, suite); else suite();
    });
  }

  var PROSPECT_COL = '#A3ABBD';   // prospect = gris neutre (mode « par commercial » aussi)
  function hsl(str) { var h = 0, i; str = String(str || ''); for (i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360; return 'hsl(' + h + ',62%,48%)'; }
  function isClient(p) { return (D.seg[p[4]] || '').indexOf('Client') === 0; }
  function isProspect(p) { return D.seg[p[4]] === 'Prospect'; }

  // ── Filtre « Commercial » : le portefeuille réel + les prospects du secteur ──
  // La base nationale ne tague un commercial que sur ~600 officines sur 19 671 :
  // « Prospects + Commercial » rendait toujours 0 officine (aucun prospect n'a de
  // commercial, nulle part). La règle devient celle de l'écran Pharmacies
  // (ugaCommMap de v2-pharma.js) : une officine compte pour un commercial si
  // c'est SON client (champ `comms` de WML_OFFICINES), sinon si elle est dans
  // une UGA où ce commercial a au moins un client — ses prospects de secteur.
  // Sans WML (dégradé), on retombe sur l'ancien tag de la base nationale.
  var commById = null, commByUga = null, caById = null, potById = null;
  function buildCommMaps() {
    commById = {}; commByUga = null; caById = {}; potById = {};
    var W = window.WML_OFFICINES; if (!W || !W.length || !D || !D.p) return;
    W.forEach(function (o) {
      var k = String((o && o.id) || '').replace(/[^0-9]/g, '');
      if (k && o.comms && o.comms.length) commById[k] = o.comms;
      if (k && o.ca > 0) caById[k] = o.ca;
      if (k && o.potentiel > 0) potById[k] = o.potentiel;
    });
    // 25/09/2026 (choix de Will) : une UGA est à TOUS les commerciaux qui y ont au moins un
    // client, tous les noms de `comms` comptés ; plus de clients d'abord (couleur = le premier).
    var count = {};
    D.p.forEach(function (p) {
      var cs = commById[String(p[13] || '').replace(/[^0-9]/g, '')]; if (!cs) return;
      var uga = p[2]; if (uga == null) return;
      var m = count[uga] || (count[uga] = {});
      cs.forEach(function (c) { if (c) m[c] = (m[c] || 0) + 1; });
    });
    commByUga = {};
    Object.keys(count).forEach(function (uga) {
      commByUga[uga] = Object.keys(count[uga]).sort(function (a, b) { return count[uga][b] - count[uga][a] || (a < b ? -1 : 1); });
    });
    if (Object.keys(commByUga).length && V2.ajouterSecteursAjoutes) V2.ajouterSecteursAjoutes(commByUga, D.uga);   // 14/10/2026 : secteurs ajoutés (table protégée), jumelle de ugaCommMap
  }
  function commsOf(p) {
    var cs = commById && commById[String(p[13] || '').replace(/[^0-9]/g, '')];
    if (cs && cs.length) return cs;
    if (commByUga) { var c = commByUga[p[2]]; if (c && c.length) return c; }
    return p[5] ? [D.comm[p[5]]] : [];
  }
  // CA d'une officine : celui du CRM (WML_OFFICINES, mois de WML_MOIS) quand il existe. Mesuré en
  // vraie session le 21/09/2026 : la base nationale n'en porte que 603, anciens ; le CRM 1 829 sur 1 830 clients.
  function commLbl(p) { return commsOf(p).join(', '); }
  // 24/09/2026 — confidentialité : un commercial restreint ne voit aucun chiffre d'une officine
  // qui n'est pas la sienne (bulle, couleur, tri, liste, fiche, KML, Excel passent tous par ici).
  function voitCa(p) { return !V2.voitVentesDe || V2.voitVentesDe(p[13]); }
  // Le palier (Client A/B/C) est une tranche de CA : « Client » tout court pour la cliente d'un collègue.
  function segOf(p) { var s = D.seg[p[4]] || ''; return (s.indexOf('Client') === 0 && !voitCa(p)) ? 'Client' : s; }
  function caOf(p) { if (!p || !voitCa(p)) return 0; var c = caById && caById[String(p[13] || '').replace(/[^0-9]/g, '')]; return c || p[12] || 0; }
  function potLbl(v) { return POT_HI <= 100 ? String(v) : eurK(v); }   // une note s'écrit telle quelle, jamais en euros
  function potOf(p) { return (p && voitCa(p) && potById && potById[String(p[13] || '').replace(/[^0-9]/g, '')]) || 0; }
  function hasReprises() { var R = window.REPRISES; if (!R) return false; for (var k in R) return true; return false; }
  function isReprise(p) { return !!(window.REPRISES && p[13] && window.REPRISES[String(p[13])]); }
  // Coordonnées d'une officine : la règle de la fiche officine (V2.rdvInfo : base clients > CRM > base nationale >
  // e-mails retrouvés) pour un client ; base nationale puis e-mails retrouvés (MAILS_COMPLEMENT) pour un prospect.
  function coordOf(p, complet) {
    if (p[13] && V2.rdvInfo && (complet || isClient(p))) { var r = V2.rdvInfo(p[13]); return { tel: r.tel || p[9] || '', email: r.email || p[11] || '', info: r }; }
    var xt = (window.MAILS_COMPLEMENT || {})[String(p[13])] || {};
    return { tel: p[9] || xt.tel || '', email: p[11] || xt.email || '', info: null };
  }
  function eurK(n) { n = n || 0; return n >= 1000 ? (Math.round(n / 100) / 10).toLocaleString('fr') + ' k€' : Math.round(n) + ' €'; }
  function colorFor(p) {
    if (colorMode === 'comm') {
      if (isProspect(p)) return PROSPECT_COL;              // prospect libre → ambre visible
      var _cs = commsOf(p); if (_cs.length) return COMM_COL[_cs[0]] || '#94A3B8';   // dans un portefeuille commercial (CRM)
      return '#D4DAE3';
    }
    if (colorMode === 'type') return SEG_COL[segOf(p)] || (isClient(p) ? '#7C93C9' : '#AEB6C4');
    if (colorMode === 'suivi') return SUIVI_COL[suiviEtat(p)];
    if (colorMode === 'grp') return GRP_COL[p[3]] || '#CBD2DD';
    if (colorMode === 'ca') { var c = caOf(p); if (!c) return '#E2E6EC'; if (c >= 50000) return '#7A0C2E'; if (c >= 20000) return '#C7283D'; if (c >= 8000) return '#EA580C'; if (c >= 2000) return '#F59E0B'; return '#FCD34D'; }
    return hsl(D.uga[p[2]] || '');
  }

  // Commerciaux connus : ceux de la base nationale (même ordre, mêmes couleurs qu'avant) puis ceux du CRM seul.
  function commNames() {
    var vu = {}, out = [];
    D.comm.slice(1).forEach(function (c) { if (c && !vu[c]) { vu[c] = 1; out.push(c); } });
    if (commById) Object.keys(commById).forEach(function (k) { commById[k].forEach(function (c) { if (c && !vu[c]) { vu[c] = 1; out.push(c); } }); });
    return out;
  }
  function computeColors() {
    COMM_COL = {};
    commNames().forEach(function (c, k) { COMM_COL[c] = PALETTE[k % PALETTE.length]; });
    var cnt = {};
    D.p.forEach(function (p) { cnt[p[3]] = (cnt[p[3]] || 0) + 1; });
    var top = Object.keys(cnt).filter(function (g) { return D.grp[g] && D.grp[g] !== '—'; })
      .sort(function (a, b) { return cnt[b] - cnt[a]; }).slice(0, PALETTE.length);
    GRP_COL = {}; top.forEach(function (g, i) { GRP_COL[g] = PALETTE[i]; });
  }

  // Bulle de survol : lecture rapide sans cliquer (nom + titulaire + ville + statut + groupement + commercial + CA)
  function tipHtml(p) {
    if (!p) return '';
    var grp = (D.grp[p[3]] && D.grp[p[3]] !== '—') ? D.grp[p[3]] : '';
    var comm = commLbl(p), st = segOf(p);
    var bits = [];
    if (st) bits.push(st);
    if (grp) bits.push(grp);
    if (comm) bits.push(comm);
    if (caOf(p) > 0) bits.push('CA ' + eurK(caOf(p)));
    return '<b>' + esc(p[6] || p[10] || 'Pharmacie') + '</b>' +
      (p[10] && p[6] ? '<i>' + esc(p[10]) + '</i>' : '') +
      '<span>' + esc(p[7] || '') + (p[8] ? ' · ' + esc(p[8]) : '') + '</span>' +
      (bits.length ? '<em>' + esc(bits.join(' · ')) + '</em>' : '');
  }
  function deptOf(cp) { cp = String(cp || '').replace(/\s/g, ''); if (cp.length < 2) return ''; return /^97/.test(cp) ? cp.slice(0, 3) : cp.slice(0, 2); }
  function pass(p) {
    if (V2.pfFermee && V2.pfFermee(p, D)) return false;   // 27/11/2026 : officine fermée (annuaire) → hors des cartes, fiche et recherche gardées
    if (secteurPass && !secteurPass(p)) return false;   // « Mon secteur » : seulement les officines des UGA du secteur affiché
    if (typeFocus === 'clients' && !isClient(p)) return false;
    if (typeFocus === 'prospects' && D.seg[p[4]] !== 'Prospect') return false;
    if (commFocus.length) {
      var _cc = commsOf(p), _ok = false;
      for (var _ci = 0; _ci < _cc.length; _ci++) if (commFocus.indexOf(_cc[_ci]) >= 0) { _ok = true; break; }
      if (!_ok) return false;
    }
    if (grpFocus.length && grpFocus.indexOf(D.grp[p[3]]) < 0) return false;
    if (deptFocus.length && deptFocus.indexOf(deptOf(p[8])) < 0) return false;
    if (ugaFocus.length && ugaFocus.indexOf(D.uga[p[2]]) < 0) return false;
    if (caMin && caOf(p) < caMin) return false;
    if (caMax && caOf(p) > caMax) return false;
    if (potMin && potOf(p) < potMin) return false;
    if (repOnly && !isReprise(p)) return false;
    if (villeFocus && norm(p[7]).indexOf(norm(villeFocus)) < 0) return false;
    if (titFocus && norm(p[10]).indexOf(norm(titFocus)) < 0) return false;
    if (searchTerm && !matchTxt(p)) return false;
    return true;
  }
  function norm(s) { s = String(s || '').toLowerCase(); return s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s; }
  function matchTxt(p) {
    var q = norm(searchTerm);
    return norm(p[6]).indexOf(q) >= 0 || norm(p[7]).indexOf(q) >= 0 || norm(p[8]).indexOf(q) >= 0 || norm(p[10]).indexOf(q) >= 0;
  }

  // taille du point : uniforme, sauf en mode « CA » où le rayon grandit avec le CA (grosses cibles = gros points)
  function caRadius(c) { if (!c || c <= 0) return 4; return Math.min(13, 4.5 + Math.sqrt(c / 1000) * 1.15); }
  // Client/Prospect (défaut) : le point grossit avec le palier client (A > B > C > prospect)
  function tierRadius(p) { var s = segOf(p); return s === 'Client A' ? 7.5 : s === 'Client B' ? 6 : s.indexOf('Client') === 0 ? 5 : 4.2; }
  function markerStyle(p, i) {
    var t = inTour(i);
    var r = t ? 7 : (colorMode === 'ca' ? caRadius(caOf(p)) : colorMode === 'type' ? tierRadius(p) : (colorMode === 'suivi' && isClient(p)) ? 4 : 5.5);
    return { renderer: canvas, radius: r, color: t ? '#10131C' : '#fff', weight: t ? 2 : 0.9, fillColor: colorFor(p), fillOpacity: 0.95 };
  }
  // Mode « Bulles CA » : un seul bleu, translucide, rayon = CA (les grosses cibles ressortent)
  function bubbleStyle(p, i) {
    var t = inTour(i);
    return { renderer: canvas, radius: t ? 8 : caRadius(caOf(p)), color: t ? '#10131C' : '#0050E6', weight: t ? 2 : 0.6, fillColor: '#0050E6', fillOpacity: 0.32 };
  }
  function rebuild() {
    if (!map) return;
    if (zonesOn) {   // zones affichées : pas de marqueurs sur la carte, on tient juste le compteur à jour
      if (cluster) { map.removeLayer(cluster); cluster = null; }
      var n0 = 0;
      for (var q = 0; q < D.p.length; q++) if (pass(D.p[q])) n0++;
      renderFbChips(n0);
      return;
    }
    if (cluster) { map.removeLayer(cluster); cluster = null; }
    markers = [];
    var pts = D.p;
    // indices filtrés
    var idx = []; for (var i = 0; i < pts.length; i++) if (pass(pts[i])) idx.push(i);

    // ── POINTS (marqueurs, cluster) ou BULLES CA (taille = CA, sans cluster, seulement le CA>0) ──
    var bulles = (displayMode === 'bulles');
    // 26/11/2026 — « Mon secteur » : quelques centaines d'officines, chacune visible (maquette choisie par Will) ; les paquets restent pour Toute la France.
    var useCluster = !bulles && !secteurPass && !!window.L.markerClusterGroup;
    // Will, 27/08/2026 : « quand on clique sur un point il faut qu'on voie l'officine et toutes
    // les données » → plus de petite bulle : le clic ouvre directement la fiche, à côté de la carte.
    function openPop(e) { var l = e.layer || e.target, i = l && l._pi; if (i != null && D.p[i]) { V2.carteFiche(i); garderVisible(i); } }   // e.layer : clic reçu par le paquet ; e.target : clic reçu par le point lui-même (sans paquets)
    if (useCluster) {
      // Paquets : un seul style (blanc, filet bleu Intégral) au lieu des ronds vert/jaune/orange du plugin.
      // ⚠️ 27/08/2026 (Will : « quand je clique sur un point ça ne fait rien ») : au zoom
      // d'ouverture, un « point » est souvent un paquet ; avec `spiderfyOnMaxZoom` le clic le
      // déployait en étoile au lieu de zoomer, et le plugin restait dans un état où PLUS AUCUN
      // clic sur un point n'ouvrait la fiche (reproduit dans Chrome et WebKit). Un paquet
      // cliqué ZOOME, point. Et un filet indépendant du plugin ouvre la fiche (voir boot()).
      cluster = window.L.markerClusterGroup({ chunkedLoading: true, maxClusterRadius: 52, disableClusteringAtZoom: 8, removeOutsideVisibleBounds: true, spiderfyOnMaxZoom: false, zoomToBoundsOnClick: true,
        iconCreateFunction: function (c) { var n = c.getChildCount(); return window.L.divIcon({ html: '<div class="cn-cl' + (n >= 1000 ? ' big' : '') + '">' + (n >= 1000 ? (Math.round(n / 100) / 10).toLocaleString('fr') + ' k' : n) + '</div>', className: 'cn-clw', iconSize: [34, 34] }); } });
      cluster.on('click', openPop);
      cluster.on('clustermouseover', function (a) {   // survol d'un paquet : dire combien de pharmacies et comment les voir
        var n = a.layer.getChildCount();
        a.layer.bindTooltip(n.toLocaleString('fr') + ' pharmacies — cliquez ou zoomez pour les voir une par une', { direction: 'top', className: 'cn-tip', sticky: true }).openTooltip();
      });
    } else {
      cluster = window.L.layerGroup();
    }
    var arr = [];
    for (var k = 0; k < idx.length; k++) {
      var ii = idx[k], p = pts[ii];
      if (bulles && caOf(p) <= 0) continue;   // bulles = uniquement les officines avec du CA
      var m = window.L.circleMarker([p[0], p[1]], bulles ? bubbleStyle(p, ii) : markerStyle(p, ii));
      m._pi = ii; if (!useCluster) m.on('click', openPop);
      // Survol = l'officine s'affiche (info-bulle) ET le point grossit, comme un repère Google Maps.
      m.on('mouseover', function () {
        if (!this._ntt) { this._ntt = 1; this.bindTooltip(tipHtml(D.p[this._pi]), { direction: 'top', offset: [0, -6], className: 'cn-tip' }); }
        var st = bulles ? bubbleStyle(D.p[this._pi], this._pi) : markerStyle(D.p[this._pi], this._pi);
        this.setStyle({ radius: st.radius + 3, weight: 2.5, color: '#fff', fillOpacity: 1 }); this.bringToFront();
        this.openTooltip();
      });
      m.on('mouseout', function () { this.setStyle(bulles ? bubbleStyle(D.p[this._pi], this._pi) : markerStyle(D.p[this._pi], this._pi)); });
      markers.push(m); arr.push(m);
    }
    if (useCluster) cluster.addLayers(arr); else for (var a = 0; a < arr.length; a++) cluster.addLayer(arr[a]);
    map.addLayer(cluster);
    renderFbChips(idx.length);   // barre de filtres : compteur live = officines qui passent pass()
  }
  function recolor() { if (zonesOn || !markers) return; for (var k = 0; k < markers.length; k++) markers[k].setStyle(markerStyle(D.p[markers[k]._pi], markers[k]._pi)); }

  // ── ZONES PAR DÉPARTEMENT (choroplèthe sur la vraie carte de France) ──
  function ensureDeps(cb) {
    if (window.DEPARTEMENTS_GEO) { cb(); return; }
    var s = document.createElement('script'); s.src = 'departements-data.js' + CB;
    s.onload = function () { cb(); }; s.onerror = function () { cb('err'); };
    document.head.appendChild(s);
  }
  function depCode(c) { return (c === '2A' || c === '2B') ? '20' : c; }   // Corse : carte 2A/2B ↔ officines 20
  // Population légale par département (INSEE via decoupage-administratif etalab, hors arrondissements ; Corse 2A+2B → 20).
  var DEP_POP={"01":657417,"02":528994,"03":335628,"04":165451,"05":140605,"06":1097410,"07":329325,"08":269701,"09":153913,"10":311435,"11":375217,"12":279554,"13":2048070,"14":697547,"15":144379,"16":351282,"17":655709,"18":300933,"19":239190,"20":343701,"21":535078,"22":603640,"23":115995,"24":412807,"25":545209,"26":517709,"27":599668,"28":431443,"29":917179,"30":751457,"31":1415757,"32":191819,"33":1636391,"34":1188973,"35":1088855,"36":218707,"37":612119,"38":1277513,"39":258798,"40":418122,"41":329357,"42":768508,"43":227489,"44":1445171,"45":682304,"46":174670,"47":330844,"48":76633,"49":820713,"50":494452,"51":566283,"52":171798,"53":306538,"54":732590,"55":183001,"56":764161,"57":1049155,"58":202670,"59":2607746,"60":829699,"61":278475,"62":1462167,"63":661852,"64":687240,"65":229788,"66":482765,"67":1148073,"68":767842,"69":1883437,"70":234601,"71":550936,"72":566993,"73":439750,"74":835206,"75":2145906,"76":1254739,"77":1428636,"78":1449723,"79":374481,"80":568748,"81":391066,"82":262316,"83":1085189,"84":561941,"85":691867,"86":439332,"87":372123,"88":362397,"89":334156,"90":140120,"91":1306118,"92":1626213,"93":1655422,"94":1407972,"95":1251804};
  function habParOfficine(code) {   // habitants pour 1 officine (tension d'accès) ; 0 si inconnu
    var s = (window.DEPARTEMENTS_STATS || {})[depCode(code)] || {};
    var pp = DEP_POP[depCode(code)] || 0, tt = s.tot || 0;
    return tt > 0 && pp > 0 ? Math.round(pp / tt) : 0;
  }
  function zoneColor(code) {
    var s = (window.DEPARTEMENTS_STATS || {})[depCode(code)] || { cli: 0, pro: 0, tot: 0, part: 0 };
    if (zoneMetric === 'part') { var p = s.part; return p >= 25 ? '#0B6E43' : p >= 15 ? '#2E9E66' : p >= 7 ? '#5CC98A' : p >= 1 ? '#BFE6CF' : '#EDEFF3'; }
    if (zoneMetric === 'densite') { var t = s.tot; return t >= 400 ? '#08306B' : t >= 250 ? '#2171B5' : t >= 120 ? '#6BAED6' : t >= 40 ? '#BDD7E7' : '#EDEFF3'; }
    if (zoneMetric === 'tension') {   // habitants/officine : rouge = sous-doté (opportunité), vert = bien doté. Moyenne nationale ~3400.
      var h = habParOfficine(code);
      return h >= 4200 ? '#B01532' : h >= 3400 ? '#E8546A' : h >= 2800 ? '#FBD08A' : h >= 2200 ? '#9FD9B5' : h > 0 ? '#2E9E66' : '#EDEFF3';
    }
    var pr = s.pro; return pr >= 500 ? '#7A2E0E' : pr >= 300 ? '#C2410C' : pr >= 150 ? '#EA580C' : pr >= 40 ? '#FDBA74' : '#EDEFF3';
  }
  function drawZones() {
    if (!map) return;
    if (zoneLayer) { map.removeLayer(zoneLayer); zoneLayer = null; }
    if (qLayer) { map.removeLayer(qLayer); qLayer = null; qLayers = {}; }
    if (!zonesOn) return;
    if (zoneMetric === 'quartiers') { ensureQuartiers(drawQuartiers); return; }   // quartiers INSEE (pas de couche département)
    ensureDeps(function () {
      if (!window.DEPARTEMENTS_GEO || !zonesOn || zoneMetric === 'quartiers') return;   // choix changé pendant le chargement : pas de couche département par-dessus les quartiers
      zoneLayer = window.L.geoJSON(window.DEPARTEMENTS_GEO, {
        style: function (f) { return { fillColor: zoneColor(f.properties.code), fillOpacity: 0.72, color: '#fff', weight: 1 }; },
        onEachFeature: function (f, layer) {
          var s = (window.DEPARTEMENTS_STATS || {})[depCode(f.properties.code)] || {};
          var hpo = habParOfficine(f.properties.code);
          layer.bindTooltip('<b>' + esc(f.properties.code + ' · ' + f.properties.nom) + '</b><span>' + (s.cli || 0) + ' clients · ' + (s.pro || 0) + ' prospects' + (s.part != null ? ' · ' + s.part + '% clients' : '') + (hpo ? ' · ' + hpo.toLocaleString('fr-FR') + ' hab./officine' : '') + '</span>', { sticky: true, className: 'cn-tip' });
          layer.on('mouseover', function () { layer.setStyle({ weight: 2.5, color: '#0B131C' }); layer.bringToFront(); });
          layer.on('mouseout', function () { layer.setStyle({ weight: 1, color: '#fff' }); });
          layer.on('click', function () {   // drill-down : filtre + liste du département
            deptFocus = [depCode(f.properties.code)];
            renderFbRow(); renderFbChips();
            V2.carteListOpen();   // la liste du département s'ouvre (plus de dock latéral depuis LA CARTE)
            try { map.fitBounds(layer.getBounds().pad(0.1)); } catch (e) {}
          });
        }
      }).addTo(map);
    });
  }
  V2.carteZones = function (on) {
    zonesOn = (on === undefined ? !zonesOn : !!on);
    var btn = document.getElementById('cn-zonebtn'); if (btn) { btn.classList.toggle('on', zonesOn); btn.textContent = zonesOn ? '✓ Zones par département' : 'Zones par département'; }
    var sel = document.getElementById('cn-zonemetric'); if (sel) sel.style.display = zonesOn ? 'block' : 'none';
    if (!zonesOn) V2.carteQuartierClose();
    if (zonesOn) { if (cluster) map.removeLayer(cluster); drawZones(); }
    else { drawZones(); rebuild(); }
    var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml();
    qSyncUi();
  };
  V2.carteZoneMetric = function (m) { zoneMetric = m; if (m !== 'quartiers') V2.carteQuartierClose(); drawZones(); var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml(); qSyncUi(); };

  // ── 30/10/2026 · POTENTIEL D'UN SECTEUR — « Quartiers INSEE » (idée 11, version 1 choisie par Will) ──
  // Les 3 676 quartiers des 8 départements, colorés par habitants par officine DANS LE RAYON. Le calcul vient du module
  // partagé V2.potentielSecteur (jamais refait ici) ; ce bloc ne fait que colorer, survoler et ouvrir le panneau.
  var qRayon = 5, qLayer = null, qCache = {}, qSel = null, qLayers = {}, qMs = 0;
  function qPS() { return V2.potentielSecteur && window.POTENTIEL_SECTEUR && window.POTENTIEL_SECTEUR.iris ? V2.potentielSecteur : null; }
  // Les 3,8 Mo des quartiers (données publiques, 1,1 Mo compressés) et leur calcul ne partent qu'à la première
  // demande, jamais au démarrage. QV ne bouge que si le fichier de données change (scripts/potentiel-secteur/).
  var QV = '?v=rp2023b', qAttente = null;
  function ensureQuartiers(cb) {
    if (qPS()) { cb(); return; }
    if (qAttente) { qAttente.push(cb); return; }
    qAttente = [cb];
    var fin = function () { var a = qAttente; qAttente = null; a.forEach(function (f) { f(); }); };
    var s = document.createElement('script'); s.src = 'potentiel-secteur-data.js' + QV;
    s.onload = function () { V2.chargerScripts(['v2-potentiel-secteur.js']).then(fin, fin); };
    s.onerror = fin;
    document.head.appendChild(s);
  }
  // Clients du CRM ajoutés ou segmentation arrivée APRÈS le premier calcul (recaler) : le rattachement est à refaire.
  function qDonneesChangees() {
    if (!V2.potentielSecteur) return;
    V2.potentielSecteur.reset(); qCache = {};
    if (qLayer) qRecolor();
    if (qSel && document.getElementById('cn-pot')) qPanneau(qSel);
  }
  function qCalc(r) {   // une seule passe par rayon (cache) : couleur + chiffres de chaque quartier
    if (qCache[r]) return qCache[r];
    var PS = qPS(), t0 = (window.performance || Date).now(), out = {}, iris = window.POTENTIEL_SECTEUR.iris;
    for (var i = 0; i < iris.length; i++) {
      var z = PS.quartier(iris[i][0], r);
      out[iris[i][0]] = z ? { h: z.habParOff, c: z.echelle.couleur, l: z.echelle.libelle, n: z.nbOff } : null;
    }
    qMs = Math.round(((window.performance || Date).now() - t0) * 10) / 10;
    V2._qMs = qMs;
    return (qCache[r] = out);
  }
  var qIdx = null;
  function qLigne(code) { if (!qIdx) { qIdx = {}; window.POTENTIEL_SECTEUR.iris.forEach(function (r) { qIdx[r[0]] = r; }); } return qIdx[code] || null; }
  function qNum(n) { return Math.round(n).toLocaleString('fr-FR'); }
  function qEuro(v) {   // « environ … » : ordre de grandeur, jamais une vente
    if (v == null || isNaN(v)) return '—';
    if (v >= 1e6) return (Math.round(v / 1e5) / 10).toLocaleString('fr-FR') + ' M€';
    if (v >= 1e4) return Math.round(v / 1e3).toLocaleString('fr-FR') + ' 000 €';
    return qNum(Math.round(v / 100) * 100) + ' €';
  }
  function qStyle(f) {
    var cd = f.properties.code_iris, c = qCalc(qRayon)[cd], sel = cd === qSel;
    return { fillColor: c ? c.c : '#EDEFF3', fillOpacity: 0.78, color: sel ? '#0B131C' : '#fff', weight: sel ? 2.5 : 0.6 };
  }
  function qTip(code) {
    var c = qCalc(qRayon)[code], q = qLigne(code);
    if (!q) return '';
    return '<b>' + esc(q[1]) + '</b><i>' + esc(q[2]) + ' · ' + qNum(q[6]) + ' habitants</i><span>' +
      (c && c.n ? qNum(c.h) + ' hab. par officine · ' + c.n + ' officine' + (c.n > 1 ? 's' : '') : 'Aucune officine') + ' dans ' + qRayon + ' km</span>';
  }
  function drawQuartiers() {
    if (qLayer) { map.removeLayer(qLayer); qLayer = null; }
    qLayers = {};
    if (!zonesOn || zoneMetric !== 'quartiers') return;
    var G = window.POTENTIEL_SECTEUR && window.POTENTIEL_SECTEUR.geo;
    if (!qPS() || !G) { var lg0 = document.getElementById('carte-legend'); if (lg0) lg0.innerHTML = legendHtml(); return; }
    qCalc(qRayon);
    qLayer = window.L.geoJSON(G, {
      renderer: canvas || undefined,
      style: qStyle,
      onEachFeature: function (f, layer) {
        var code = f.properties.code_iris; qLayers[code] = layer;
        layer.bindTooltip(function () { return qTip(code); }, { sticky: true, className: 'cn-tip' });
        layer.on('mouseover', function () { layer.setStyle({ weight: 2.5, color: '#0B131C' }); layer.bringToFront(); });
        layer.on('mouseout', function () { layer.setStyle(qStyle(f)); });
        layer.on('click', function () { V2.carteQuartier(code); });
      }
    }).addTo(map);
    try { if (!map.getBounds().intersects(qLayer.getBounds())) map.fitBounds(qLayer.getBounds()); } catch (e) {}   // activé loin de l'Ouest : sinon rien ne se verrait
    qSyncUi();
  }
  function qRecolor() { if (!qLayer) return; qLayer.eachLayer(function (l) { l.setStyle(qStyle(l.feature)); }); }
  function qSyncUi() {
    var sel = document.getElementById('cn-zonerayon'); if (sel) { sel.style.display = (zonesOn && zoneMetric === 'quartiers') ? 'block' : 'none'; sel.value = String(qRayon); }
    var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml();
  }
  V2.carteZoneRayon = function (r) {
    qRayon = +r || 5; qRecolor(); qSyncUi();
    if (qSel && document.getElementById('cn-pot')) qPanneau(qSel);
  };
  V2.carteQuartierClose = function () {
    var el = document.getElementById('cn-pot'); if (el) el.remove();
    var old = qSel; qSel = null; if (old && qLayers[old]) qLayers[old].setStyle(qStyle(qLayers[old].feature));
  };
  // Ouvre le panneau sur un quartier (active la mesure au besoin) et cadre la carte dessus.
  V2.carteQuartier = function (code) {
    if (!qPS()) { ensureQuartiers(function () { if (qPS()) V2.carteQuartier(code); }); return; }
    if (!zonesOn || zoneMetric !== 'quartiers') { zonesOn = true; zoneMetric = 'quartiers'; var b = document.getElementById('cn-zonebtn'); if (b) { b.classList.add('on'); b.textContent = '✓ Zones par département'; } var s = document.getElementById('cn-zonemetric'); if (s) { s.style.display = 'block'; s.value = 'quartiers'; } if (cluster) map.removeLayer(cluster); drawQuartiers(); qSyncUi(); }
    var old = qSel; qSel = code;
    if (old && qLayers[old]) qLayers[old].setStyle(qStyle(qLayers[old].feature));
    var ly = qLayers[code];
    if (ly) {
      ly.setStyle(qStyle(ly.feature)); ly.bringToFront();
      var mh = document.querySelector('.cn-maparea'), etr = window.innerWidth <= 760;   // le quartier reste visible À CÔTÉ du panneau
      try { map.fitBounds(ly.getBounds().pad(1.2), { maxZoom: 13, paddingBottomRight: etr ? [0, Math.round((mh ? mh.clientHeight : 600) * 0.52)] : [Math.min(400, Math.round((mh ? mh.clientWidth : 1000) * 0.4)) + 12, 0] }); } catch (e) {}
    }
    var f = document.getElementById('cn-fiche'); if (f) V2.carteFicheClose();
    qPanneau(code);
  };
  function qPanneau(code) {
    var PS = qPS(), z = PS && PS.quartier(code, qRayon); if (!z) return;
    var host = document.querySelector('.cn-maparea'); if (!host) return;
    var el = document.getElementById('cn-pot');
    if (!el) { el = document.createElement('div'); el.id = 'cn-pot'; el.className = 'cn-fiche cn-pot'; host.appendChild(el); }
    var q = qLigne(code);
    var moy = PS.moyenneSecteur(qRayon), offs = PS.officinesSecteur();
    var segPret = offs.some(function (o) { return o.seg !== 'autre'; });   // sans segmentation chargée : rien plutôt qu'un 0 trompeur
    var ec = z.echelle, aucune = z.aucuneOfficine;
    var cmp = '';
    if (!aucune && moy && moy.marcheParOff) {
      var pct = Math.round((z.marcheParOff / moy.marcheParOff - 1) * 100);
      cmp = Math.abs(pct) < 3 ? 'Au niveau de la moyenne' : (Math.abs(pct) + ' % ' + (pct > 0 ? 'au-dessus' : 'en dessous') + ' de la moyenne');
      cmp += ' des 8 départements (' + qEuro(moy.marcheParOff) + ' par officine)';
    }
    var prox = '';
    if (segPret) {
      var cand = offs.filter(function (o) { return o.seg === 'prospect'; }).map(function (o) {
        var kl = 111.19 * Math.cos(z.centre.lat * Math.PI / 180), dx = (o.lng - z.centre.lng) * kl, dy = (o.lat - z.centre.lat) * 111.19;
        o.d = Math.sqrt(dx * dx + dy * dy); return o;
      }).sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
      prox = '<div class="cn-fsec"><h4>Prospects les plus proches</h4>' + (cand.length ? cand.map(function (o) {
        var p = D.p[o.i], dd = o.d < 10 ? (Math.round(o.d * 10) / 10).toLocaleString('fr-FR') : Math.round(o.d);
        return '<button type="button" class="cn-potrow" onclick="V2.carteQuartierClose();V2.carteFiche(' + o.i + ')"><span><b>' + esc(p[6] || 'Pharmacie') + '</b><small>' + esc(p[7] || '') + '</small></span><em>' + dd + ' km</em></button>';
      }).join('') : '<div class="cn-tempty" style="padding:10px 0">Aucun prospect dans le secteur.</div>') + '</div>';
    }
    var ray = [2, 5, 10].map(function (r) { return '<button type="button" class="' + (r === qRayon ? 'on' : '') + '" aria-pressed="' + (r === qRayon) + '" onclick="V2.carteZoneRayon(' + r + ')">' + r + ' km</button>'; }).join('');
    el.innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>Potentiel du secteur</b><small>' + esc(q ? q[1] : z.nom) + ' · ' + esc(z.commune) + '</small></div><button class="cn-px" aria-label="Fermer" onclick="V2.carteQuartierClose()">✕</button></div>' +
      '<div class="cn-plist" style="padding:0">' +
        '<div class="cn-potray" role="group" aria-label="Rayon autour du quartier"><span>Rayon</span>' + ray + '</div>' +
        '<div class="cn-pothero"><div class="cn-potkey" style="border-color:' + ec.couleur + '"><i style="background:' + ec.couleur + '"></i>' +
            '<b>' + (aucune ? 'Aucune officine' : qNum(z.habParOff)) + '</b><span>' + (aucune ? 'dans ' + qRayon + ' km' : 'habitants par officine') + '</span><small>' + esc(ec.libelle) + '</small></div>' +
          '<div class="cn-potkey cn-potkey2"><b>environ ' + qEuro(z.marche) + '</b><span>de marché par an</span><small>' + (aucune ? 'pas d’officine pour le partager' : 'soit ' + qEuro(z.marcheParOff) + ' par officine') + '</small></div></div>' +
        '<div class="cn-fkpis"><div class="cn-fkpi"><b>' + qNum(z.pop) + '</b><span>habitants dans ' + qRayon + ' km</span></div>' +
          '<div class="cn-fkpi"><b>' + (Math.round(z.part80 * 1000) / 10).toLocaleString('fr-FR') + ' %</b><span>ont 80 ans et +</span></div>' +
          '<div class="cn-fkpi"><b>' + z.nbOff + '</b><span>officine' + (z.nbOff > 1 ? 's' : '') + ' dans ' + qRayon + ' km</span></div></div>' +
        '<div class="cn-fsec"><h4>Dans ce secteur</h4>' +
          '<div class="cn-ftrow"><span>Ce quartier</span><b>' + qNum(q ? q[6] : 0) + ' habitants</b></div>' +
          (cmp ? '<div class="cn-ftrow"><span>Comparaison</span><b>' + esc(cmp) + '</b></div>' : '') +
          (segPret ? '<div class="cn-ftrow"><span>Prospects</span><b>' + z.nbProspects + '</b></div><div class="cn-ftrow"><span>Clients</span><b>' + z.nbClients + '</b></div>' : '') +
        '</div>' + prox +
      '</div>' +
      '<div class="cn-potsrc">INSEE, recensement 2023 · Assurance maladie, Open Medic 2024 · ordre de grandeur</div></div>';
    var ph = el.querySelector('.cn-phead'); if (ph && ph.offsetHeight) el.style.setProperty('--cn-bandeau', ph.offsetHeight + 'px');
  }

  function refreshMarkerStyle(i) { if (!markers) return; for (var k = 0; k < markers.length; k++) if (markers[k]._pi === i) { markers[k].setStyle(markerStyle(D.p[i], i)); break; } }

  // ── PLAN DE TOURNÉE (sélection de pharmacies → journée de prospection) ──
  var TOUR_KEY = 'jarvis_tour_v1', tour = [];
  var TOURS_KEY = 'jarvis_tours_v2';   // tournées enregistrées (nommées)
  function loadTours() { try { var a = JSON.parse(localStorage.getItem(TOURS_KEY) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; } }
  function writeTours(a) { try { localStorage.setItem(TOURS_KEY, JSON.stringify(a)); } catch (e) {} }
  function keyOf(p) { return (p[6] || '') + '|' + (p[8] || ''); }
  // 30/10/2026 — un arrêt gardé sans coordonnées faisait sortir le bandeau « Invalid LatLng » à chaque ouverture de la carte :
  // sa position est reprise dans la base si on le retrouve, sinon il sort de la tournée (et on le dit).
  function arretsValides(a) {
    var perdus = 0, ok = (Array.isArray(a) ? a : []).filter(function (s) {
      if (s && typeof s.lat === 'number' && typeof s.lng === 'number') return true;
      for (var i = 0; s && s.id != null && D && D.p && i < D.p.length; i++) if (String(D.p[i][13]) === String(s.id) && typeof D.p[i][0] === 'number') { s.lat = D.p[i][0]; s.lng = D.p[i][1]; return true; }
      perdus++; return false;
    });
    if (perdus && V2.toast) V2.toast(perdus + (perdus > 1 ? ' arrêts sans position retirés' : ' arrêt sans position retiré') + ' de la tournée');
    return ok;
  }
  function loadTour() {
    try {
      var t = JSON.parse(localStorage.getItem(TOUR_KEY) || '[]'), av = JSON.stringify(t);
      tour = arretsValides(t);
      if (JSON.stringify(tour) !== av) saveTour();   // réparée une fois pour toutes : le message ne revient pas à chaque ouverture
    } catch (e) { tour = []; }
  }
  function saveTour() { try { localStorage.setItem(TOUR_KEY, JSON.stringify(tour)); } catch (e) {} }
  function tourPos(k) { for (var j = 0; j < tour.length; j++) if (tour[j].k === k) return j; return -1; }
  function inTour(i) { return D && D.p[i] ? tourPos(keyOf(D.p[i])) >= 0 : false; }
  function updateTourBar() {
    var b = document.getElementById('cn-tourbar'); if (!b) return;
    b.classList.toggle('on', tour.length > 0);
    var n = document.getElementById('cn-tourbar-n'); if (n) n.textContent = 'Ma tournée · ' + tour.length + ' arrêt' + (tour.length > 1 ? 's' : '');
    var t = document.getElementById('cn-fb-tourn'); if (t) { t.textContent = String(tour.length); t.style.display = tour.length ? '' : 'none'; if (t.parentNode) t.parentNode.setAttribute('aria-label', tourNom()); }
  }
  // CARTE-3 (26/11/2026) : le nom lu par VoiceOver du bouton « Ma tournée » garde le nombre d'arrêts (au téléphone le libellé est masqué, il ne reste que la pastille)
  function tourNom() { return 'Ma tournée' + (tour.length ? ', ' + tour.length + ' arrêt' + (tour.length > 1 ? 's' : '') : ''); }
  function haversine(a, b) {
    var R = 6371, r = Math.PI / 180;
    var s = Math.sin((b.lat - a.lat) * r / 2) * Math.sin((b.lat - a.lat) * r / 2) +
      Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) * Math.sin((b.lng - a.lng) * r / 2);
    return 2 * R * Math.asin(Math.sqrt(s));
  }
  // Suite ordonnée des points = dépôt (si défini) + arrêts (+ retour au dépôt)
  function routeStops() { var a = []; if (depot) a.push(depot); for (var j = 0; j < tour.length; j++) a.push(tour[j]); if (depot && tour.length) a.push(depot); return a; }
  function routeKm() { var real = routeReal(); if (real) return real.totalM / 1000; var pts = routeStops(), d = 0; for (var j = 1; j < pts.length; j++) d += roadKm(pts[j - 1], pts[j]); return d; }
  function tourDistance() { return routeKm(); }
  function estMinutes() {   // cohérent avec l'agenda : dernière arrivée - départ + durée du dernier arrêt
    var s = computeSchedule(); if (!s.length) return 0;
    var t0 = parseHM(_startTime); if (t0 == null) t0 = 540;
    return Math.round(s[s.length - 1].arr - t0 + serviceMin(tour[tour.length - 1]));
  }
  function fmtDur(min) { var h = Math.floor(min / 60), m = min % 60; return h ? (h + ' h ' + (m < 10 ? '0' : '') + m) : (m + ' min'); }

  V2.carteTour = function (i) {
    var p = D.p[i], k = keyOf(p), pos = tourPos(k);
    if (pos >= 0) tour.splice(pos, 1);
    else tour.push({ k: k, n: p[6], v: p[7], c: p[8], t: p[9], lat: p[0], lng: p[1], id: p[13], sg: p[4], gp: p[3] });
    saveTour(); updateTourBar(); refreshMarkerStyle(i); drawTourLine();
    var b = document.getElementById('cn-tour-' + i);
    if (b) { var inT = tourPos(k) >= 0; b.classList.toggle('in', inT); b.textContent = inT ? '✓ Dans ma tournée' : '+ Ajouter à ma tournée'; }
    if (document.getElementById('cn-tourpanel')) renderTourPanel();
  };
  // Optimisation : plus proche voisin (depuis le dépôt si défini) puis amélioration 2-opt
  function nearestOrder(pts, startRef) {
    var rest = pts.slice(), out = [], cur = startRef || rest.shift();
    if (!startRef) out.push(cur);
    while (rest.length) {
      var bi = 0, bd = Infinity;
      for (var j = 0; j < rest.length; j++) { var d = haversine(cur, rest[j]); if (d < bd) { bd = d; bi = j; } }
      cur = rest.splice(bi, 1)[0]; out.push(cur);
    }
    return out;
  }
  function pathLen(seq, head, tail) {
    var d = 0, prev = head || seq[0], s = head ? 0 : 1;
    for (var j = s; j < seq.length; j++) { d += haversine(prev, seq[j]); prev = seq[j]; }
    if (tail) d += haversine(prev, tail);
    return d;
  }
  function twoOpt(seq, head, tail) {
    var improved = true, n = seq.length, guard = 0;
    while (improved && guard++ < 60) {
      improved = false;
      for (var a = 0; a < n - 1; a++) {
        for (var b = a + 1; b < n; b++) {
          var A = a === 0 ? head : seq[a - 1]; if (!A) continue;
          var B = seq[a], C = seq[b], Dd = (b + 1 < n) ? seq[b + 1] : tail; if (!Dd) continue;
          var delta = (haversine(A, C) + haversine(B, Dd)) - (haversine(A, B) + haversine(C, Dd));
          if (delta < -1e-6) { for (var lo = a, hi = b; lo < hi; lo++, hi--) { var tmp = seq[lo]; seq[lo] = seq[hi]; seq[hi] = tmp; } improved = true; }
        }
      }
    }
    return seq;
  }
  V2.carteTourOptimize = function () {
    if (tour.length < 2) return;
    var seq = nearestOrder(tour, depot || null);  // depot = point de départ (non inclus dans seq)
    seq = twoOpt(seq, depot || null, depot || null);
    tour = seq; saveTour(); renderTourPanel(); drawTourLine();
    if (V2.toast) V2.toast('Tournée optimisée · ' + Math.round(routeKm()) + ' km');
  };

  // ── GÉNÉRATEUR DE TOURNÉE ──────────────────────────────────────────
  // Départ = ton adresse perso (géocodée) et/ou une ville/pharmacie à prospecter.
  // Compose N pharmacies (6–10) proches, ordre optimisé, avec heure de RDV par arrêt.
  var _startTime = '09:00';            // heure de départ de la journée
  var _geoCache = {};                  // adresse -> {lat,lng,label}
  function geocodeAddress(q, cb) {     // Géoplateforme IGN (gratuit, sans clé — remplace la BAN décommissionnée)
    q = (q || '').trim(); if (!q) { cb(null); return; }
    if (_geoCache[q]) { cb(_geoCache[q]); return; }
    try {
      fetch('https://data.geopf.fr/geocodage/search?limit=1&q=' + encodeURIComponent(q))
        .then(function (r) { return r.json(); })
        .then(function (j) {
          var f = j && j.features && j.features[0];
          if (f && f.geometry && f.geometry.coordinates) { var c = { lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], label: (f.properties && f.properties.label) || q }; _geoCache[q] = c; cb(c); }
          else cb(null);
        }).catch(function () { cb(null); });
    } catch (e) { cb(null); }
  }
  function parseHM(s) { var m = /^(\d{1,2}):(\d{2})$/.exec(s || ''); return m ? (+m[1] * 60 + +m[2]) : null; }
  function fmtHM(mins) { mins = Math.round(mins); var h = Math.floor(mins / 60) % 24, m = ((mins % 60) + 60) % 60; return (h < 10 ? '0' : '') + h + ':' + (m < 10 ? '0' : '') + m; }
  // Catégorie de segment STABLE (indépendante de l'ordre des labels dans D.seg, qui n'est PAS [A,B,C,P]).
  // Corrige un décalage historique : durées & priorités étaient indexées par l'index brut → prospect traité comme gros client, Client A ignoré.
  function segCat(idx) { var s = D.seg[idx] || ''; if (s === 'Client A') return 'A'; if (s === 'Client B') return 'B'; if (s.indexOf('Client') === 0) return 'C'; return 'P'; }
  // Durée de visite (min) selon segment : Client A=30, B/C=20, Prospect/autre=12 ; RDV titulaire=45.
  var TP_SERV = { A: 30, B: 20, C: 20, P: 12 };
  function serviceMin(s) { if (parseHM(s.rdv) != null) return 45; return TP_SERV[segCat(s.sg)] || 12; }
  // Temps de trajet estimé (min) — vitesse effective CROISSANTE avec la distance
  // (rues en ville lentes → nationale → autoroute) + facteur de détour route/vol d'oiseau
  // plus fort sur les courtes distances. Sans serveur de routage, colle au réel à ~10 %.
  function travelMin(a, b) {
    var straight = haversine(a, b);
    var detour = straight < 3 ? 1.45 : straight < 15 ? 1.35 : 1.25;   // rues sinueuses vs grands axes
    var km = straight * detour;
    var kmh = km < 2 ? 22 : km < 6 ? 32 : km < 20 ? 55 : km < 60 ? 72 : 82;
    return km / kmh * 60 + 1.5;   // +1,5 min : stationnement / approche
  }
  // Distance ROUTIÈRE estimée (km) — même facteur de détour que travelMin (cohérence agenda ↔ métriques).
  function roadKm(a, b) { var s = haversine(a, b); return s * (s < 3 ? 1.45 : s < 15 ? 1.35 : 1.25); }

  // ── Routage routier RÉEL (OSRM gratuit) : signature + récupération + repli estimation ──
  // Signature de la tournée courante (dépôt + arrêts, coords arrondies) : identifie à quoi routeInfo se rapporte.
  function tourSig() {
    var r = function (n) { return (Math.round(n * 1e4) / 1e4); };
    var s = depot ? ('D' + r(depot.lat) + ',' + r(depot.lng) + '|') : '';
    for (var j = 0; j < tour.length; j++) s += r(tour[j].lat) + ',' + r(tour[j].lng) + ';';
    return s;
  }
  // routeInfo est-il à jour pour la tournée affichée ?
  function routeReal() { return (routeInfo && routeSig === tourSig() && routeInfo.source === 'osrm') ? routeInfo : null; }
  // Index du trajet OSRM qui ARRIVE à l'arrêt tour[j] (dépôt → arrêts → retour dépôt).
  function legIndexFor(j) { return depot ? j : (j - 1); }
  // Temps de trajet (min) vers l'arrêt j : réel OSRM si dispo, sinon estimation travelMin.
  function legMinFor(j, prev, s) {
    var real = routeReal();
    if (real) { var li = legIndexFor(j); if (li >= 0 && real.legsSec[li] != null) return real.legsSec[li] / 60; }
    return prev ? travelMin(prev, s) : 0;
  }
  // Distance de trajet (km) vers l'arrêt j : réelle OSRM si dispo, sinon estimation roadKm.
  function legKmFor(j, prev, s) {
    var real = routeReal();
    if (real) { var li = legIndexFor(j); if (li >= 0 && real.legsM[li] != null) return real.legsM[li] / 1000; }
    return prev ? roadKm(prev, s) : 0;
  }
  // Récupère la vraie route OSRM si la tournée a changé, puis re-render (debounce + anti-doublon).
  function maybeRefreshRoute() {
    if (!tour.length || !V2.osrmRoute) return;
    var sig = tourSig();
    if (routeInfo && routeSig === sig) return;   // déjà à jour
    if (_routeFetching === sig) return;           // déjà en cours pour cette tournée
    if (_routeTO) clearTimeout(_routeTO);
    _routeTO = setTimeout(function () {
      var sig2 = tourSig(); _routeFetching = sig2;
      var pts = routeStops().map(function (s) { return [s.lat, s.lng]; });
      V2.osrmRoute(pts, function (res) {
        _routeFetching = '';
        if (tourSig() !== sig2) return;   // la tournée a encore changé entre-temps → on ignore
        routeInfo = res; routeSig = sig2;
        drawTourLine(); renderTourPanel();
      });
    }, 220);
  }
  // Agenda : heure d'arrivée à chaque arrêt (départ + trajets RÉELS + visites), en attendant les RDV fixes.
  function computeSchedule() {
    var t = parseHM(_startTime); if (t == null) t = 9 * 60;
    var out = [], prev = depot ? depot : (tour[0] || null), cur = t;
    for (var j = 0; j < tour.length; j++) {
      var s = tour[j];
      if (j === 0 && !depot) { out.push({ arr: cur, rdv: s.rdv || '' }); prev = s; cur += serviceMin(s); continue; }
      cur += legMinFor(j, prev, s);
      var rdv = parseHM(s.rdv), wait = false;
      if (rdv != null && rdv > cur) { cur = rdv; wait = true; }
      out.push({ arr: cur, rdv: s.rdv || '', wait: wait, late: (rdv != null && cur - rdv > 10) });
      cur += serviceMin(s); prev = s;
    }
    return out;
  }
  V2.carteTourStartTime = function (v) { _startTime = v || '09:00'; renderTourPanel(); };
  V2.carteTourRdv = function (j, v) { if (tour[j]) { tour[j].rdv = v || ''; saveTour(); renderTourPanel(); } };
  function mkStop(p) { return { k: keyOf(p), n: p[6], v: p[7], c: p[8], t: p[9], lat: p[0], lng: p[1], id: p[13], sg: p[4], gp: p[3] }; }
  function resolveStart(q) {   // -> {center:{lat,lng,name?}, startIdx} ou null
    if (q) {
      var nq = norm(q), idx = -1, i;
      for (i = 0; i < D.p.length; i++) if (D.p[i][6] && norm(D.p[i][6]) === nq) { idx = i; break; }
      if (idx < 0) for (i = 0; i < D.p.length; i++) if (D.p[i][6] && norm(D.p[i][6]).indexOf(nq) >= 0) { idx = i; break; }
      if (idx >= 0) return { center: { lat: D.p[idx][0], lng: D.p[idx][1] }, startIdx: idx };
      var sx = 0, sy = 0, n = 0;
      for (i = 0; i < D.p.length; i++) { var v = norm(D.p[i][7]); if (v && (v === nq || v.indexOf(nq) >= 0)) { sx += D.p[i][0]; sy += D.p[i][1]; n++; } }
      if (n) return { center: { lat: sx / n, lng: sy / n, name: q }, startIdx: -1 };
      return null;
    }
    if (map) { var c = map.getCenter(); return { center: { lat: c.lat, lng: c.lng, name: 'centre de la carte' }, startIdx: -1 }; }
    return null;
  }
  // ══ MOTEUR D'OPTIMISATION (corridor "sur l'axe" + priorités + groupements + RDV) ══
  // Conçu par orchestration multi-agents (VRP + terrain + impl) puis passé au crible d'une critique adverse.
  var TP = {
    NEAR_VILLE: 30, CORRIDOR_MAX: 20, BBOX_PAD: 0.55, T_LO: -0.15, T_HI: 1.15, K_SHORT: 120,
    DAY_MIN: 10 * 60, SAFETY: 30, RDV_MARGIN: 12,
    W: { villeMin: 0.5, detourMin: 0.4, latKm: 0.8, grpTarget: 15, grpCover: 5, clientProx: 6,
         // mixte (tournée existante + prospection) : les CLIENTS sont les ancres (tu les visites/livres déjà),
         // les prospects proches d'un client se glissent dedans. prospection : que des prospects, classés par proximité client.
         seg: { prospection: { A: 2, B: 3, C: 3, P: 8 }, mixte: { A: 15, B: 10, C: 8, P: 5 } },
         densHi: 12, densLo: 4, isol: -10, caTop: 6 },
    DELIV_RADIUS: 15   // km : un prospect n'est « logique » à livrer que si un client Intégral est à ≤ ce rayon
  };
  function llOK(p) { return isFinite(p[0]) && isFinite(p[1]) && (p[0] !== 0 || p[1] !== 0) && !(V2.pfFermee && V2.pfFermee(p, D)); }   // fermée (27/11/2026) : jamais candidate de tournée
  // ── GRILLE DE LIVRAISON : tous les clients Intégral (là où on livre déjà). Un prospect n'est « logique »
  //    à prospecter que s'il tombe dans le rayon de livraison d'un client. Hash spatial (cellules ~0,2°) pour la vitesse.
  var _clientCells = null, _clientCount = 0;
  function buildClientGrid() {
    _clientCells = {}; _clientCount = 0;
    if (!D || !D.p) return;
    for (var i = 0; i < D.p.length; i++) {
      var p = D.p[i]; if (!llOK(p)) continue;
      if ((D.seg[p[4]] || '').indexOf('Client') !== 0) continue;   // clients Intégral uniquement
      var key = Math.round(p[0] * 5) + '_' + Math.round(p[1] * 5);
      (_clientCells[key] = _clientCells[key] || []).push([p[0], p[1]]);
      _clientCount++;
    }
  }
  // Distance (km) au client Intégral le plus proche. Cellules ±1 (~±22 km) : couvre tout rayon utile ≤ 15 km.
  function nearestClientKm(c) {
    if (_clientCells == null) buildClientGrid();
    if (!_clientCount) return Infinity;
    var gx = Math.round(c.lat * 5), gy = Math.round(c.lng * 5), m = Infinity;
    for (var dx = -1; dx <= 1; dx++) for (var dy = -1; dy <= 1; dy++) {
      var cell = _clientCells[(gx + dx) + '_' + (gy + dy)]; if (!cell) continue;
      for (var k = 0; k < cell.length; k++) { var d = haversine(c, { lat: cell[k][0], lng: cell[k][1] }); if (d < m) m = d; }
    }
    return m;   // si aucune cellule voisine peuplée → Infinity (zone sans client = illogique à livrer)
  }
  function LL(p) { return { lat: p[0], lng: p[1] }; }
  function detourKm(A, c, B, dAB) { return haversine(A, c) + haversine(c, B) - dAB; }
  function projT(A, c, B) {   // position projetée le long de A->B (équirectangulaire local) : <0 derrière, >1 au-delà
    var lat0 = (A.lat + B.lat) / 2 * Math.PI / 180, kx = 111.320 * Math.cos(lat0), ky = 110.574;
    var ax = A.lng * kx, ay = A.lat * ky, bx = B.lng * kx, by = B.lat * ky, cx = c.lng * kx, cy = c.lat * ky;
    var dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy || 1e-9;
    return ((cx - ax) * dx + (cy - ay) * dy) / L2;
  }
  function segLatKm(A, c, B) {   // écart latéral (km) au corridor A->B
    var t = Math.max(0, Math.min(1, projT(A, c, B)));
    return haversine(c, { lat: A.lat + t * (B.lat - A.lat), lng: A.lng + t * (B.lng - A.lng) });
  }
  function tpSelect(plan, corridorMax) {   // une passe O(n) : bbox O(1) puis corridor/zone-ville
    var A = plan.origin, B = plan.ville, dAB = haversine(A, B), out = [];
    plan._excluded = 0;   // prospects écartés (hors zone de livraison) — recompté à chaque passe (bbox constant)
    var minLat = Math.min(A.lat, B.lat) - TP.BBOX_PAD, maxLat = Math.max(A.lat, B.lat) + TP.BBOX_PAD;
    var minLng = Math.min(A.lng, B.lng) - TP.BBOX_PAD, maxLng = Math.max(A.lng, B.lng) + TP.BBOX_PAD;
    for (var i = 0; i < D.p.length; i++) {
      var p = D.p[i]; if (!llOK(p) || plan.pinnedIds[p[13]]) continue;
      if (p[0] < minLat || p[0] > maxLat || p[1] < minLng || p[1] > maxLng) continue;
      if (plan.commFocus && commsOf(p).indexOf(plan.commFocus) < 0) continue;
      var estClient = (D.seg[p[4]] || '').indexOf('Client') === 0;
      if (estClient && !plan.incClients) continue;
      var c = LL(p);
      // ZONE DE LIVRAISON : un prospect n'est retenu que s'il a un client Intégral à ≤ DELIV_RADIUS (sinon illogique à livrer).
      var dClient = estClient ? 0 : nearestClientKm(c);
      if (!estClient && dClient > TP.DELIV_RADIUS) { plan._excluded = (plan._excluded || 0) + 1; continue; }
      var dVille = haversine(c, B), det = detourKm(A, c, B, dAB), nearV = dVille <= TP.NEAR_VILLE;
      if (!nearV && det > corridorMax) continue;
      if (!nearV) { var t = projT(A, c, B); if (t < TP.T_LO || t > TP.T_HI) continue; }
      out.push({ ref: c, grp: p[3], seg: p[4], id: p[13], ca: caOf(p), detour: det, latKm: segLatKm(A, c, B), dVille: dVille, dClient: dClient, dens: 0, name: p[6], ville: p[7], cp: p[8], tel: p[9] });
    }
    return out;
  }
  function tpDensity(cand) {
    for (var a = 0; a < cand.length; a++) { var n4 = 0, n6 = 0;
      for (var b = 0; b < cand.length; b++) { if (a === b) continue; var d = haversine(cand[a].ref, cand[b].ref); if (d < 4) n4++; if (d < 6) n6++; }
      cand[a].dens = n4 >= 3 ? TP.W.densHi : (n4 >= 1 ? TP.W.densLo : (n6 === 0 ? TP.W.isol : 0));
    }
  }
  function tpScore(c, plan, caMax, firstOfGrp) {   // minutes-équivalent, + haut = mieux
    // Priorité DOMINANTE (choix métier) : PROXIMITÉ D'UN CLIENT Intégral pour les prospects — on prospecte là où on
    // livre déjà (coût de livraison mini). La ville reste un simple repère de zone (poids réduit). Détour = secondaire.
    var s = -TP.W.villeMin * (c.dVille * 1.30 * (60 / 38)) - TP.W.detourMin * (c.detour * 1.30 * (60 / 38)) - TP.W.latKm * c.latKm;
    var isCli = (D.seg[c.seg] || '').indexOf('Client') === 0;
    if (!isCli) s += TP.W.clientProx * (1 - Math.min(c.dClient != null ? c.dClient : TP.DELIV_RADIUS, TP.DELIV_RADIUS) / TP.DELIV_RADIUS);   // prospect collé à un client = max
    if (plan.grpTargets[c.grp]) { s += TP.W.grpTarget; if (!firstOfGrp[c.grp]) s += TP.W.grpCover; }
    s += (TP.W.seg[plan.segMode] || TP.W.seg.mixte)[segCat(c.seg)] || 0;
    s += c.dens;
    if (caMax > 0 && c.ca >= 0.75 * caMax) s += TP.W.caTop;
    return s;
  }
  function tpStop(c) { return { ref: c.ref, id: c.id, seg: c.seg, grp: c.grp, rdv: null, rdvStr: '', name: c.name, ville: c.ville, cp: c.cp, tel: c.tel }; }
  function tpInsert(seq, stop) {   // insertion la moins chère (jamais entre 2 ancres RDV) ; à coût égal, position la + basse
    var best = -1, bestCost = Infinity;
    for (var k = 0; k < seq.length - 1; k++) {
      var a = seq[k], b = seq[k + 1]; if (a.rdv != null && b.rdv != null) continue;
      var cost = travelMin(a.ref, stop.ref) + travelMin(stop.ref, b.ref) - travelMin(a.ref, b.ref);
      if (cost < bestCost - 1e-9) { bestCost = cost; best = k + 1; }
    }
    // route ouverte : ajouter en fin (coût = dernière étape) — gère aussi la séquence [origine] seule
    var last = seq[seq.length - 1], endCost = travelMin(last.ref, stop.ref);
    if (endCost < bestCost - 1e-9) { bestCost = endCost; best = seq.length; }
    if (best < 0) return null;
    var out = seq.slice(); out.splice(best, 0, stop); return out;
  }
  function tpSvc(s) { return s.rdv != null ? 45 : (TP_SERV[segCat(s.seg)] || 12); }
  function tpSimulate(seq, plan) {   // horaires + retards (fenêtres RDV)
    var t = plan.t0, lateness = 0, timeline = [];
    for (var k = 0; k < seq.length; k++) {
      if (k > 0) t += travelMin(seq[k - 1].ref, seq[k].ref);
      var s = seq[k];
      if (s.rdv != null) { if (t > s.rdvEnd) lateness += (t - s.rdvEnd); if (t < s.rdv - TP.RDV_MARGIN) t = s.rdv - TP.RDV_MARGIN; }
      timeline.push({ arr: t, s: s });
      if (!s.isOrigin) t += tpSvc(s);
    }
    var dur = t - plan.t0;
    return { ok: lateness === 0 && dur <= TP.DAY_MIN - TP.SAFETY, lateness: lateness, endT: t, dur: dur, timeline: timeline };
  }
  function tpCost(seq, plan) { var s = tpSimulate(seq, plan); return s.dur + 60000 * s.lateness; }   // retard >> durée
  function tpGreedy(seq, cand, plan) {
    var caMax = 0, i; for (i = 0; i < cand.length; i++) if (cand[i].ca > caMax) caMax = cand[i].ca;
    tpDensity(cand);
    var count = {}, firstOfGrp = {}, chosen = {};
    for (i = 0; i < seq.length; i++) { var s = seq[i]; if (s.isOrigin) continue; chosen[s.id] = 1; if (s.grp != null) { count[s.grp] = (count[s.grp] || 0) + 1; firstOfGrp[s.grp] = 1; } }
    function nVisits() { var n = 0; for (var x = 0; x < seq.length; x++) if (!seq[x].isOrigin) n++; return n; }
    // (a) quota minimal par groupement ciblé (en tenant compte des imposés déjà présents)
    for (var g in plan.grpTargets) { g = +g;
      var need = (plan.grpQuota[g] ? plan.grpQuota[g].min : 1) - (count[g] || 0); if (need <= 0) continue;
      var pool = cand.filter(function (c) { return c.grp === g && !chosen[c.id]; })
        .sort(function (x, y) { return tpScore(y, plan, caMax, firstOfGrp) - tpScore(x, plan, caMax, firstOfGrp) || x.id - y.id; });
      for (var j = 0; j < need && j < pool.length; j++) {
        var c0 = pool[j]; chosen[c0.id] = 1; var tr0 = tpInsert(seq, tpStop(c0));
        if (tr0 && tpSimulate(tr0, plan).ok) { seq = tr0; count[g] = (count[g] || 0) + 1; firstOfGrp[g] = 1; }
      }
    }
    // (b) complétion : meilleur (score - coût réel d'insertion en minutes) jusqu'à nWanted
    var guard = cand.length + 5;
    while (nVisits() < plan.nWanted && guard-- > 0) {
      var best = null, bestSc = -Infinity, baseCost = tpCost(seq, plan);
      for (i = 0; i < cand.length; i++) { var c = cand[i]; if (chosen[c.id]) continue;
        var qmax = (plan.grpQuota[c.grp] ? plan.grpQuota[c.grp].max : Infinity); if ((count[c.grp] || 0) >= qmax) continue;
        var trial = tpInsert(seq, tpStop(c)); if (!trial) continue;
        var sc = tpScore(c, plan, caMax, firstOfGrp) - (tpCost(trial, plan) - baseCost);
        if (sc > bestSc || (sc === bestSc && best && c.id < best.id)) { bestSc = sc; best = c; }
      }
      if (!best) break;
      chosen[best.id] = 1; var tr = tpInsert(seq, tpStop(best));
      if (tr && tpSimulate(tr, plan).ok) { seq = tr; count[best.grp] = (count[best.grp] || 0) + 1; firstOfGrp[best.grp] = 1; }
    }
    return seq;
  }
  function tpReorder(stops, ordRefs) {   // remap refs ordonnées -> objets stop (par identité de ref)
    var used = new Array(stops.length), res = [], r, i;
    for (r = 0; r < ordRefs.length; r++) { var rf = ordRefs[r], bi = -1;
      for (i = 0; i < stops.length; i++) { if (used[i]) continue; if (stops[i].ref === rf || (stops[i].ref.lat === rf.lat && stops[i].ref.lng === rf.lng)) { bi = i; break; } }
      if (bi >= 0) { used[bi] = 1; res.push(stops[bi]); }
    }
    for (i = 0; i < stops.length; i++) if (!used[i]) res.push(stops[i]);
    return res;
  }
  function tpOptimize(seq, plan) {
    var fixed = {}, i; for (i = 0; i < seq.length; i++) if (seq[i].isOrigin || seq[i].rdv != null) fixed[i] = 1;
    var a = 0;   // 2-opt par tronçon libre entre ancres, accepté seulement si le coût ne se dégrade pas
    for (i = 1; i < seq.length; i++) {
      if (fixed[i]) {
        if (i - a > 2) {
          var mid = seq.slice(a + 1, i), head = seq[a].ref, tail = seq[i].ref;
          var ordRefs = twoOpt(nearestOrder(mid.map(function (s) { return s.ref; }), head), head, tail);
          var trial = seq.slice(0, a + 1).concat(tpReorder(mid, ordRefs), seq.slice(i));
          if (tpCost(trial, plan) <= tpCost(seq, plan) + 1e-6) seq = trial;
        }
        a = i;
      }
    }
    if (seq.length - a > 2) {   // tronçon final libre (route ouverte, pas d'ancre en fin)
      var midF = seq.slice(a + 1), headF = seq[a].ref;
      var ordF = twoOpt(nearestOrder(midF.map(function (s) { return s.ref; }), headF), headF, null);
      var trialF = seq.slice(0, a + 1).concat(tpReorder(midF, ordF));
      if (tpCost(trialF, plan) <= tpCost(seq, plan) + 1e-6) seq = trialF;
    }
    for (var len = 1; len <= 2; len++) {   // or-opt : déplacer 1-2 arrêts libres si le coût baisse
      for (i = 1; i < seq.length - len; i++) {
        var slc = seq.slice(i, i + len), anyFixed = false, z;
        for (z = 0; z < slc.length; z++) if (slc[z].isOrigin || slc[z].rdv != null) anyFixed = true;
        if (anyFixed) continue;
        var rest = seq.slice(0, i).concat(seq.slice(i + len)), bestSeq = seq, bestC = tpCost(seq, plan);
        for (var jj = 1; jj < rest.length; jj++) {
          if (rest[jj - 1].rdv != null && rest[jj].rdv != null) continue;
          var tr2 = rest.slice(0, jj).concat(slc, rest.slice(jj)), cc = tpCost(tr2, plan);
          if (cc < bestC - 1e-6) { bestC = cc; bestSeq = tr2; }
        }
        seq = bestSeq;
      }
    }
    return seq;
  }
  function tpRepair(seq, plan) {   // si RDV raté / journée trop longue : retirer l'optionnel le plus coûteux
    var sim = tpSimulate(seq, plan), guard = seq.length + 1;
    while (!sim.ok && guard-- > 0) {
      var at = -1, k; for (k = 0; k < sim.timeline.length; k++) { var it = sim.timeline[k]; if (it.s.rdv != null && it.arr > it.s.rdvEnd) { at = k; break; } }
      var upto = at < 0 ? seq.length : at, victim = -1, worst = -1;
      for (k = 1; k < upto && k + 1 < seq.length; k++) { var s = seq[k]; if (s.isOrigin || s.rdv != null || s.pinned) continue;
        var cc2 = travelMin(seq[k - 1].ref, s.ref) + travelMin(s.ref, seq[k + 1].ref) - travelMin(seq[k - 1].ref, seq[k + 1].ref);
        if (cc2 > worst) { worst = cc2; victim = k; }
      }
      if (victim < 0) { for (k = seq.length - 2; k >= 1; k--) { if (!seq[k].isOrigin && seq[k].rdv == null && !seq[k].pinned) { victim = k; break; } } }
      if (victim < 0) break;
      seq.splice(victim, 1); sim = tpSimulate(seq, plan);
    }
    return { seq: seq, sim: sim };
  }
  function tpPlan(plan) {
    var corridorMax = TP.CORRIDOR_MAX, cand = tpSelect(plan, corridorMax);
    while (cand.length < Math.max(plan.nWanted * 3, 12) && corridorMax < 60) { corridorMax *= 1.6; cand = tpSelect(plan, corridorMax); }
    if (!cand.length) {   // repli radial autour de la ville (désert / home≈ville)
      var B = plan.ville, all = [], i;
      for (i = 0; i < D.p.length; i++) { var p = D.p[i]; if (!llOK(p) || plan.pinnedIds[p[13]]) continue;
        if (plan.commFocus && commsOf(p).indexOf(plan.commFocus) < 0) continue;
        var estCli = (D.seg[p[4]] || '').indexOf('Client') === 0;
        if (estCli && !plan.incClients) continue;
        var c = LL(p), dCl = estCli ? 0 : nearestClientKm(c);
        if (!estCli && dCl > TP.DELIV_RADIUS) continue;   // même règle : pas de prospect hors zone de livraison
        all.push({ ref: c, grp: p[3], seg: p[4], id: p[13], ca: caOf(p), detour: 2 * haversine(c, B), latKm: 0, dVille: haversine(c, B), dClient: dCl, dens: 0, name: p[6], ville: p[7], cp: p[8], tel: p[9] }); }
      all.sort(function (x, y) { return x.dVille - y.dVille || x.id - y.id; }); cand = all.slice(0, TP.K_SHORT);
    } else {   // shortlist double : proches de la ville + faibles détours (prospecter la ville ET rester sur l'axe)
      var byDet = cand.slice().sort(function (x, y) { return x.detour - y.detour || x.id - y.id; });
      var byVil = cand.slice().sort(function (x, y) { return x.dVille - y.dVille || x.id - y.id; });
      var seen = {}, merged = [], q;
      for (q = 0; merged.length < TP.K_SHORT && (q < byDet.length || q < byVil.length); q++) {
        if (q < byVil.length && !seen[byVil[q].id]) { seen[byVil[q].id] = 1; merged.push(byVil[q]); }
        if (merged.length < TP.K_SHORT && q < byDet.length && !seen[byDet[q].id]) { seen[byDet[q].id] = 1; merged.push(byDet[q]); }
      }
      cand = merged;
    }
    var origin = { isOrigin: true, ref: { lat: plan.origin.lat, lng: plan.origin.lng }, id: -1 };
    var anchors = plan.pinned.filter(function (s) { return s.rdv != null; }).sort(function (x, y) { return x.rdv - y.rdv || (x.id > y.id ? 1 : -1); });
    var freePin = plan.pinned.filter(function (s) { return s.rdv == null; });
    var seq = [origin].concat(anchors);
    for (var f = 0; f < freePin.length; f++) { var tr = tpInsert(seq, freePin[f]); if (tr) seq = tr; }
    seq = tpGreedy(seq, cand, plan);
    seq = tpOptimize(seq, plan);
    return tpRepair(seq, plan);
  }
  function parseGrpTargets(str) {   // "Giphar, Aprium" -> { grpIdx: true }
    var set = {}; if (!str) return set;
    str.split(',').forEach(function (tk) { tk = norm(tk); if (!tk) return;
      for (var g = 0; g < D.grp.length; g++) { var gn = norm(D.grp[g]); if (gn && gn !== '—' && (gn === tk || gn.indexOf(tk) >= 0)) set[g] = true; }
    });
    return set;
  }

  V2.carteBuildTour = function () {
    if (!D || !D.p) return;
    var addr = ((document.getElementById('cn-tgen-addr') || {}).value || '').trim();
    var zone = ((document.getElementById('cn-tgen-start') || {}).value || '').trim();
    var count = parseInt((document.getElementById('cn-tgen-n') || {}).value, 10) || 8; count = Math.max(2, Math.min(12, count));
    var incClients = true; var cb = document.getElementById('cn-tgen-cli'); if (cb) incClients = cb.checked;
    var grpTargets = parseGrpTargets(((document.getElementById('cn-tgen-grp') || {}).value || '').trim());
    var tv = (document.getElementById('cn-tgen-time') || {}).value; if (tv) _startTime = tv;

    var run = function (originPt) {
      var villeCenter = null, zoneName = '';
      if (zone) { var r = resolveStart(zone); if (!r) { if (V2.toast) V2.toast('« ' + zone + ' » introuvable (ville ou pharmacie)'); return; } villeCenter = r.center; zoneName = zone; }
      if (!originPt && !villeCenter && map) { var c = map.getCenter(); originPt = { n: 'centre de la carte', lat: c.lat, lng: c.lng }; }
      var origin = originPt || villeCenter, ville = villeCenter || origin;
      if (!origin || !ville) { if (V2.toast) V2.toast('Indiquez une adresse, une ville ou une pharmacie'); return; }
      var pinned = tour.map(function (s) { var rm = parseHM(s.rdv);
        return { ref: { lat: s.lat, lng: s.lng }, id: (s.id != null ? s.id : s.k), seg: (s.sg != null ? s.sg : 3), grp: (s.gp != null ? s.gp : null),
          rdv: rm, rdvEnd: rm != null ? rm + 10 : null, pinned: true, rdvStr: s.rdv || '', name: s.n, ville: s.v, cp: s.c, tel: s.t }; });
      var pinnedIds = {}; pinned.forEach(function (s) { if (s.id != null) pinnedIds[s.id] = 1; });
      var t0 = parseHM(_startTime); if (t0 == null) t0 = 540;
      var plan = { origin: { lat: origin.lat, lng: origin.lng }, ville: { lat: ville.lat, lng: ville.lng }, t0: t0,
        pinned: pinned, pinnedIds: pinnedIds, grpTargets: grpTargets, grpQuota: {}, segMode: incClients ? 'mixte' : 'prospection',
        nWanted: count, incClients: incClients, commFocus: commFocus.length === 1 ? commFocus[0] : '' };
      var res = tpPlan(plan), stops = res.seq.filter(function (s) { return !s.isOrigin; });
      if (stops.length < 1) { if (V2.toast) V2.toast('Pas assez de pharmacies — élargissez la zone ou changez de ville'); return; }
      tour = stops.map(function (s) { return { k: (s.name || '') + '|' + (s.cp || ''), n: s.name, v: s.ville, c: s.cp, t: s.tel, lat: s.ref.lat, lng: s.ref.lng, id: s.id, sg: s.seg, gp: s.grp, rdv: s.rdvStr || '' }; });
      depot = { n: (originPt ? (originPt.n || 'Mon départ') : ('Départ · ' + (zoneName || 'zone'))), lat: origin.lat, lng: origin.lng };
      try { localStorage.setItem('jarvis_depot_v1', JSON.stringify(depot)); } catch (e) {}
      // pas de rebuild() ici : re-rendre les 19 000 marqueurs peut figer le navigateur.
      // La tournée s'affiche via drawTourLine (ligne + pastilles) ; on rafraîchit juste les styles des arrêts.
      saveTour(); updateTourBar(); drawTourLine(); renderTourPanel(); V2.carteTourFit();
      tour.forEach(function (s) { for (var m = 0; markers && m < markers.length; m++) { if (D.p[markers[m]._pi] && D.p[markers[m]._pi][13] === s.id) { refreshMarkerStyle(markers[m]._pi); break; } } });
      var nCli = tour.filter(function (s) { return (D.seg[s.sg] || '').indexOf('Client') === 0; }).length;
      var nPro = tour.length - nCli;
      if (V2.toast) V2.toast(tour.length + ' arrêts (' + nCli + ' clients · ' + nPro + ' prospects) · ' + Math.round(routeKm()) + ' km'
        + (plan._excluded ? ' · ' + plan._excluded + ' prospects hors zone écartés' : '')
        + (res.sim && !res.sim.ok ? ' · ⚠ RDV serré' : ''));
    };

    if (addr) {
      if (V2.toast) V2.toast('Localisation de « ' + addr + ' »…');
      geocodeAddress(addr, function (pt) { if (!pt) { if (V2.toast) V2.toast('Adresse « ' + addr + ' » introuvable'); return; } run({ n: pt.label || addr, lat: pt.lat, lng: pt.lng }); });
    } else run(null);
  };
  // Depuis le popup d'une pharmacie : « partir d'ici » compose la tournée autour d'elle.
  // Tracé de la tournée sur la carte (ligne + pastilles numérotées)
  function drawTourLine() {
    if (!map || !window.L) return;
    if (tourLayer) { map.removeLayer(tourLayer); tourLayer = null; }
    var pts = routeStops(); if (pts.length < 2) return;
    tourLayer = window.L.layerGroup();
    // Vraie route (géométrie OSRM) si dispo, sinon lignes droites entre arrêts.
    var real = routeReal();
    var line = (real && real.geometry && real.geometry.length > pts.length) ? real.geometry : pts.map(function (s) { return [s.lat, s.lng]; });
    window.L.polyline(line, { color: '#0050E6', weight: 3, opacity: 0.85, dashArray: '1,0' }).addTo(tourLayer);
    if (depot) window.L.marker([depot.lat, depot.lng]) && window.L.circleMarker([depot.lat, depot.lng], { radius: 9, color: '#fff', weight: 2, fillColor: '#10131C', fillOpacity: 1 }).bindTooltip('Dépôt : ' + esc(depot.n || ''), { direction: 'top' }).addTo(tourLayer);
    tour.forEach(function (s, j) {
      window.L.circleMarker([s.lat, s.lng], { radius: 11, color: '#fff', weight: 2, fillColor: '#0050E6', fillOpacity: 1 })
        .bindTooltip(String(j + 1) + '. ' + esc(s.n || ''), { direction: 'top' })
        .bindPopup('<b>' + (j + 1) + '. ' + esc(s.n || '') + '</b><br>' + esc(s.v || '') + ' ' + esc(s.c || ''))
        .addTo(tourLayer);
    });
    tourLayer.addTo(map);
  }
  V2.carteTourFit = function () {
    if (!map || !window.L) return; var pts = routeStops(); if (!pts.length) return;
    map.fitBounds(window.L.latLngBounds(pts.map(function (s) { return [s.lat, s.lng]; })).pad(0.15));
  };

  // ── PROSPECTION / densification : prospects proches de la tournée, classés par km ajoutés ──
  var PROSPECT_RADIUS = 8;   // km autour du trajet
  function routeKmFor(arr) { var pts = []; if (depot) pts.push(depot); for (var j = 0; j < arr.length; j++) pts.push(arr[j]); if (depot && arr.length) pts.push(depot); var d = 0; for (var k = 1; k < pts.length; k++) d += roadKm(pts[k - 1], pts[k]); return d; }
  function nearRoute(P) { var pts = routeStops(), m = Infinity; for (var j = 0; j < pts.length; j++) { var d = haversine(pts[j], P); if (d < m) m = d; } return m; }
  function bestInsert(P) { var base = routeKmFor(tour), best = { pos: tour.length, add: Infinity }; for (var k = 0; k <= tour.length; k++) { var tmp = tour.slice(); tmp.splice(k, 0, P); var add = routeKmFor(tmp) - base; if (add < best.add) { best.add = add; best.pos = k; } } return best; }
  function computeProspects() {
    if (!D || !tour.length) return [];
    var out = [];
    for (var i = 0; i < D.p.length; i++) {
      var p = D.p[i]; if (!isProspect(p)) continue;
      if (V2.pfFermee && V2.pfFermee(p, D)) continue;   // fermée : pas proposée
      if (tourPos(keyOf(p)) >= 0) continue;
      var P = { lat: p[0], lng: p[1] };
      if (nearestClientKm(P) > TP.DELIV_RADIUS) continue;   // hors zone de livraison → pas proposé
      var nr = nearRoute(P); if (nr > PROSPECT_RADIUS) continue;
      var bi = bestInsert(P);
      out.push({ i: i, n: p[6], v: p[7], c: p[8], t: p[9], near: nr, add: bi.add, pos: bi.pos });
    }
    out.sort(function (a, b) { return a.add - b.add; });
    return out.slice(0, 30);
  }
  V2.carteProsRadius = function (v) { PROSPECT_RADIUS = parseInt(v, 10) || 8; renderProsPanel(); };
  V2.carteProspects = function () {
    if (!tour.length) { if (V2.toast) V2.toast('Composez d\'abord une tournée'); return; }
    if (!document.getElementById('cn-prospanel')) {
      var el = document.createElement('div'); el.id = 'cn-prospanel'; el.className = 'cn-panel';
      el.onclick = function (e) { if (e.target === el) V2.carteProsClose(); };
      document.body.appendChild(el);
    }
    renderProsPanel();
  };
  V2.carteProsClose = function () { var el = document.getElementById('cn-prospanel'); if (el) el.remove(); };
  V2.carteProsAdd = function (i) {
    var p = D.p[i]; if (!p) return; var P = { k: keyOf(p), n: p[6], v: p[7], c: p[8], t: p[9], lat: p[0], lng: p[1] };
    var bi = bestInsert({ lat: p[0], lng: p[1] });
    tour.splice(bi.pos, 0, P); saveTour(); updateTourBar(); refreshMarkerStyle(i); drawTourLine();
    renderProsPanel(); if (document.getElementById('cn-tourpanel')) renderTourPanel();
    if (V2.toast) V2.toast('Prospect ajouté (+' + (Math.round(bi.add * 10) / 10) + ' km)');
  };
  function renderProsPanel() {
    var el = document.getElementById('cn-prospanel'); if (!el) return;
    var list = computeProspects();
    var rows = list.map(function (r) {
      return '<div class="cn-prow"><div class="cn-tmain"><b>' + esc(r.n) + '</b><span>' + esc(r.v) + ' · ' + esc(r.c) + ' · à ' + (Math.round(r.near * 10) / 10) + ' km du trajet</span></div>' +
        '<div class="cn-padd">+' + (Math.round(r.add * 10) / 10) + ' km</div>' +
        '<button class="v2-btn v2-btn-primary cn-paddbtn" onclick="V2.carteProsAdd(' + r.i + ')">+ Ajouter</button></div>';
    }).join('') || '<div class="cn-tempty">Aucun prospect dans un rayon de ' + PROSPECT_RADIUS + ' km du trajet.<br>Élargissez le rayon ci-dessus.</div>';
    el.innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>Prospects sur ma tournée</b><small>' + list.length + ' prospect' + (list.length > 1 ? 's' : '') + ' · classés par km ajoutés</small></div>' +
        '<button class="cn-px" onclick="V2.carteProsClose()">✕</button></div>' +
      '<div class="cn-prosbar">Rayon autour du trajet : <b>' + PROSPECT_RADIUS + ' km</b>' +
        '<input type="range" min="2" max="25" step="1" value="' + PROSPECT_RADIUS + '" oninput="V2.carteProsRadius(this.value)"></div>' +
      '<div class="cn-plist">' + rows + '</div></div>';
  }
  // Dépôt : définir par clic sur la carte
  V2.carteDepotPick = function () {
    pickDepotMode = true;
    if (V2.toast) V2.toast('Cliquez sur un point de la carte pour définir le dépôt');
    var mp = document.getElementById('carte-map'); if (mp) mp.style.cursor = 'crosshair';
  };
  V2.carteDepotClear = function () { depot = null; try { localStorage.removeItem('jarvis_depot_v1'); } catch (e) {} drawTourLine(); renderTourPanel(); };
  function setDepot(d) { depot = d; try { localStorage.setItem('jarvis_depot_v1', JSON.stringify(depot)); } catch (e) {} drawTourLine(); if (document.getElementById('cn-tourpanel')) renderTourPanel(); }
  V2.carteDepotSet = function (v) {
    var i = parseInt(v, 10); if (isNaN(i) || !DEPOTS[i]) return;
    var d = DEPOTS[i]; setDepot({ n: (d.s ? d.s + ' — ' : '') + d.city, lat: d.lat, lng: d.lng, di: i });
  };
  V2.carteDepotAuto = function () {
    if (!tour.length) { if (V2.toast) V2.toast('Ajoutez d\'abord des arrêts'); return; }
    var cx = 0, cy = 0; tour.forEach(function (s) { cx += s.lat; cy += s.lng; }); cx /= tour.length; cy /= tour.length;
    var bi = 0, bd = Infinity;
    DEPOTS.forEach(function (d, i) { var dd = haversine({ lat: cx, lng: cy }, d); if (dd < bd) { bd = dd; bi = i; } });
    V2.carteDepotSet(bi);
    if (V2.toast) V2.toast('Dépôt le plus proche : ' + DEPOTS[bi].city);
  };
  V2.carteTourItinerary = function () {
    if (!tour.length) return;
    var stops = routeStops();   // inclut le dépôt en départ/retour si défini
    var coords = stops.map(function (s) { return s.lat + ',' + s.lng; });
    var MAX = 10;   // Google Maps ~10 points max par itinéraire
    // Navigation GPS turn-by-turn : origin/destination/waypoints + dir_action=navigate
    function gmapsUrl(seg) {
      var origin = seg[0], dest = seg[seg.length - 1], way = seg.slice(1, -1);
      var u = 'https://www.google.com/maps/dir/?api=1&travelmode=driving&dir_action=navigate&origin=' + origin + '&destination=' + dest;
      if (way.length) u += '&waypoints=' + way.join('%7C');
      return u;
    }
    if (coords.length <= MAX) { window.open(gmapsUrl(coords), '_blank'); return; }
    // tournée longue → découpe en itinéraires qui s'enchaînent (fin d'un = départ du suivant)
    var parts = []; for (var i = 0; i < coords.length - 1; i += MAX - 1) parts.push(coords.slice(i, i + MAX));
    parts.forEach(function (c) { window.open(gmapsUrl(c), '_blank'); });
    if (V2.toast) V2.toast('Tournée longue : GPS ouvert en ' + parts.length + ' itinéraires enchaînés');
  };

  // Export KML de toutes les officines → à importer dans Google My Maps (1 icône/couleur par groupement)
  V2.carteExportKml = function () {
    if (!D || !D.p || !D.p.length) { if (V2.toast) V2.toast('Carte pas encore chargée'); return; }
    var xe = function (s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;'); };
    var kmlColor = function (hex) {   // #rrggbb -> aabbggrr (ordre KML)
      var h = (hex || '#8894a8').replace('#', '');
      if (h.length === 3) h = h.charAt(0) + h.charAt(0) + h.charAt(1) + h.charAt(1) + h.charAt(2) + h.charAt(2);
      return 'ff' + h.slice(4, 6) + h.slice(2, 4) + h.slice(0, 2);
    };
    var byGrp = {}, nExp = 0;
    D.p.forEach(function (p) {
      if (!(p[0] && p[1])) return;   // pas de coordonnées -> on saute
      if (!pass(p)) return;          // seulement le set filtré/visible à l'écran (pas les 19 000 pharmacies de France)
      var g = p[3] || '';
      (byGrp[g] = byGrp[g] || []).push(p); nExp++;
    });
    if (!nExp) { if (V2.toast) V2.toast('Aucune officine dans le filtre courant'); return; }
    if (nExp > 9000) { if (V2.toast) V2.toast('Trop d\'officines (' + nExp + ') pour Google My Maps — filtrez d\'abord par commercial ou département'); return; }
    var styles = '', folders = '', gi = 0;
    Object.keys(byGrp).forEach(function (g) {
      var gname = (D.grp[g] && D.grp[g] !== '—') ? D.grp[g] : 'Sans groupement';
      var sid = 'grp' + (gi++);
      styles += '<Style id="' + sid + '"><IconStyle><color>' + kmlColor(GRP_COL[g]) + '</color><scale>1.1</scale>' +
        '<Icon><href>http://maps.google.com/mapfiles/kml/shapes/placemark_circle.png</href></Icon></IconStyle></Style>';
      var pms = byGrp[g].map(function (p) {
        var ca = caOf(p), seg = segOf(p), comm = commLbl(p), uga = D.uga[p[2]] || '';
        var desc = [
          xe((p[7] || '') + (p[8] ? ', ' + p[8] : '')),
          p[10] ? 'Titulaire : ' + xe(p[10]) : '',
          p[9] ? 'Tél : ' + xe(p[9]) : '',
          p[11] ? 'Email : ' + xe(p[11]) : '',
          seg ? 'Statut : ' + xe(seg) : '',
          gname !== 'Sans groupement' ? 'Groupement : ' + xe(gname) : '',
          comm ? 'Commercial : ' + xe(comm) : '',
          uga ? 'UGA : ' + xe(uga) : '',
          ca ? 'CA : ' + Math.round(ca).toLocaleString('fr') + ' €' : ''
        ].filter(Boolean).join('\n');
        return '<Placemark><name>' + xe(p[6] || 'Pharmacie') + '</name><description>' + desc + '</description>' +
          '<styleUrl>#' + sid + '</styleUrl><Point><coordinates>' + p[1] + ',' + p[0] + ',0</coordinates></Point></Placemark>';
      }).join('');
      folders += '<Folder><name>' + xe(gname) + ' (' + byGrp[g].length + ')</name>' + pms + '</Folder>';
    });
    var kml = '<?xml version="1.0" encoding="UTF-8"?>\n<kml xmlns="http://www.opengis.net/kml/2.2"><Document>' +
      '<name>Officines Intégral Pharma</name>' + styles + folders + '</Document></kml>';
    try {
      var blob = new Blob([kml], { type: 'application/vnd.google-earth.kml+xml' });
      var url = URL.createObjectURL(blob), a = document.createElement('a');
      a.href = url; a.download = 'officines-integral-' + new Date().toISOString().slice(0, 10) + '.kml';
      document.body.appendChild(a); a.click();
      setTimeout(function () { if (a.parentNode) document.body.removeChild(a); URL.revokeObjectURL(url); }, 200);
      if (V2.toast) V2.toast(nExp + ' officines exportées — importez le .kml dans Google My Maps');
    } catch (e) { if (V2.toast) V2.toast('Export impossible sur ce navigateur', 'error'); }
  };
  // Export Excel des officines du filtre courant (Will, 21/09/2026 : « quand on filtre sur la
  // carte, pouvoir extraire une base de données en excel »). Même SheetJS que la liste d'achats
  // des groupements (v2-pharma.js), chargé à la demande.
  var xlsxLoading = false;
  function ensureXLSX(cb) {
    if (window.XLSX) { cb(true); return; }
    if (xlsxLoading) { setTimeout(function () { ensureXLSX(cb); }, 250); return; }
    xlsxLoading = true;
    js('https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js', function () { xlsxLoading = false; cb(!!window.XLSX); });
  }
  V2.carteExportXlsx = function () {
    if (!D || !D.p || !D.p.length) { if (V2.toast) V2.toast('Carte pas encore chargée'); return; }
    if (V2.toast) V2.toast('Préparation du fichier Excel…');
    // Le CA et les vrais clients arrivent par des fichiers protégés, parfois APRÈS l'ouverture de la
    // carte (vu en vraie session : fichier sorti sans aucun CA). On les attend, on recale, puis on écrit.
    var pret = (V2.loadFiles ? V2.loadFiles(['wml'].concat(V2.clesTablesPharmaFr ? V2.clesTablesPharmaFr() : ['pharmafrca', 'pharmafrseg', 'pharmafrcomm'])) : null);
    if (!pret || !pret.then) pret = { then: function (f) { f(); } };
    var suite = function () {
      recaler(); applyFilters();
      ensureXLSX(function (ok) { if (!ok || !window.XLSX) { if (V2.toast) V2.toast('Export Excel indisponible (hors ligne ?)', 'error'); return; } ecrireXlsx(); });
    };
    pret.then(suite, suite);
  };
  function ecrireXlsx() {
    var rows = [];
    D.p.forEach(function (p) { if (pass(p)) rows.push(p); });
    if (!rows.length) { if (V2.toast) V2.toast('Aucune officine dans le filtre courant'); return; }
    // clients d'abord (plus gros CA en tête), puis prospects par code postal
    rows.sort(function (a, b) {
      var ca = isClient(a) ? 0 : 1, cb = isClient(b) ? 0 : 1; if (ca !== cb) return ca - cb;
      if (!ca && caOf(a) !== caOf(b)) return caOf(b) - caOf(a);
      return String(a[8] || '').localeCompare(String(b[8] || '')) || String(a[6] || '').localeCompare(String(b[6] || ''));
    });
    try {
      var wm = window.WML_MOIS || [], lm = moisLbls();
      // 14/10/2026 — année 2027 : sur deux années, chaque mois porte la sienne (moisLbls) et l'année finale n'est plus ajoutée.
      var plusieursAns = wm.length && wm[0].split('-')[0] !== wm[wm.length - 1].split('-')[0];
      var caTitre = 'CA' + (wm.length ? ' ' + lm[0] + '–' + lm[lm.length - 1] + (plusieursAns ? '' : ' ' + wm[wm.length - 1].split('-')[0]) : '') + ' (€)';
      var aoa = [['Client / Prospect', 'Palier', 'Officine', 'Titulaire', 'Ville', 'Code postal', 'Département', 'Téléphone', 'E-mail', caTitre, 'Potentiel', 'Groupement', 'Commercial', 'UGA', 'N° officine', 'Latitude', 'Longitude']];
      var avecRep = hasReprises(); if (avecRep) aoa[0].push('Reprise récente');
      var nCli = 0;
      rows.forEach(function (p) {
        var dep = deptOf(p[8]), grp = (D.grp[p[3]] && D.grp[p[3]] !== '—') ? D.grp[p[3]] : '', cli = isClient(p), seg = segOf(p), co = coordOf(p);
        if (cli) nCli++;
        aoa.push([cli ? 'Client' : 'Prospect', cli ? seg.replace(/^Client ?/, '') : '', p[6] || '', p[10] || '', p[7] || '', String(p[8] || ''), dep ? dep + (DEPT_NAMES[dep] ? ' · ' + DEPT_NAMES[dep] : '') : '', String(co.tel || ''), co.email || '',
          caOf(p) ? Math.round(caOf(p)) : '', potOf(p) || '', grp, commsOf(p).join(', '), D.uga[p[2]] || '', String(p[13] || ''), p[0] || '', p[1] || ''].concat(avecRep ? [isReprise(p) ? 'Oui' : ''] : []));
      });
      var X = window.XLSX, wb = X.utils.book_new(), ws = X.utils.aoa_to_sheet(aoa);
      ws['!cols'] = [15, 7, 34, 28, 22, 11, 24, 15, 30, 18, 14, 24, 18, 9, 12, 10, 10, 14].map(function (w) { return { wch: w }; });
      ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: aoa[0].length - 1 } }) };
      X.utils.book_append_sheet(wb, ws, 'Officines');
      // 2e feuille : le filtre qui a produit cette liste — le fichier se comprend tout seul
      var f = [['Extraction de La carte', new Date().toLocaleString('fr-FR')], ['Officines', rows.length], ['dont clients', nCli], ['dont prospects', rows.length - nCli],
        ['Statut', typeFocus === 'clients' ? 'Clients' : typeFocus === 'prospects' ? 'Prospects' : 'Tout']];
      if (commFocus.length) f.push(['Commercial', commFocus.join(', ')]);
      if (grpFocus.length) f.push(['Groupement', grpFocus.join(', ')]);
      if (deptFocus.length) f.push(['Département', deptFocus.join(', ')]);
      if (ugaFocus.length) f.push(['UGA', ugaFocus.join(', ')]);
      if (caMin || caMax) f.push(['Tranche de CA', caLabel()]);
      if (potMin) f.push(['Potentiel minimum', potMin]);
      if (repOnly) f.push(['Reprise récente', 'Oui']);
      if (villeFocus) f.push(['Ville', villeFocus]);
      if (titFocus) f.push(['Titulaire', titFocus]);
      if (searchTerm) f.push(['Recherche', searchTerm]);
      var wf = X.utils.aoa_to_sheet(f); wf['!cols'] = [{ wch: 24 }, { wch: 60 }];
      X.utils.book_append_sheet(wb, wf, 'Filtre');
      X.writeFile(wb, 'officines-carte-' + new Date().toISOString().slice(0, 10) + '.xlsx');
      if (V2.toast) V2.toast(nCli.toLocaleString('fr') + ' client' + (nCli > 1 ? 's' : '') + ' et ' + (rows.length - nCli).toLocaleString('fr') + ' prospect' + (rows.length - nCli > 1 ? 's' : '') + ' dans le fichier Excel');
    } catch (e) { if (V2.toast) V2.toast('Export impossible sur ce navigateur', 'error'); }
  }
  V2.carteTourAgenda = function () {
    if (!tour.length) return;
    var d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
    var end = new Date(d.getTime() + 8 * 3600 * 1000);
    var pad = function (x) { return (x < 10 ? '0' : '') + x; };
    var fmt = function (t) { return t.getFullYear() + pad(t.getMonth() + 1) + pad(t.getDate()) + 'T' + pad(t.getHours()) + pad(t.getMinutes()) + '00'; };
    var details = 'Tournée de prospection Intégral (' + tour.length + ' pharmacies) :%0A' +
      tour.map(function (s, j) { return (j + 1) + '. ' + s.n + ' — ' + s.v + ' ' + s.c + (s.t ? ' — ' + s.t : ''); }).join('%0A') +
      '%0A%0AItinéraire : https://www.google.com/maps/dir/' + tour.map(function (s) { return s.lat + ',' + s.lng; }).join('/');
    var url = 'https://calendar.google.com/calendar/render?action=TEMPLATE' +
      '&text=' + encodeURIComponent('Tournée prospection — ' + tour.length + ' pharmacies') +
      '&dates=' + fmt(d) + '/' + fmt(end) + '&details=' + details +
      '&location=' + encodeURIComponent(tour[0].n + ' ' + tour[0].v + ' ' + tour[0].c);
    window.open(url, '_blank');
  };
  V2.carteTourRemove = function (j) { if (tour[j]) { tour.splice(j, 1); saveTour(); updateTourBar(); renderTourPanel(); rebuild(); drawTourLine(); } };
  V2.carteTourClear = function () { tour = []; saveTour(); updateTourBar(); renderTourPanel(); rebuild(); drawTourLine(); };
  V2.carteTourClose = function () { var el = document.getElementById('cn-tourpanel'); if (el) el.remove(); };

  // Compose la tournée à partir d'officines déjà choisies ailleurs — les rendez-vous
  // confirmés d'une journée, côté Prise de RDV. La carte se monte en plusieurs temps
  // (Leaflet, puis la base nationale) : on attend que les points soient là avant de
  // remplir, sinon la tournée sortirait vide. cb reçoit le nombre d'arrêts retrouvés.
  V2.carteTourFromIds = function (ids, cb) {
    var voulus = {}, k;
    for (k = 0; k < (ids || []).length; k++) voulus[String(ids[k])] = 1;
    var essais = 0;
    (function attendre() {
      if (!D || !D.p) {
        if (++essais > 150) { if (cb) cb(0); return; }   // 15 s d'attente, puis on renonce
        setTimeout(attendre, 100); return;
      }
      tour = [];
      for (var j = 0; j < D.p.length; j++) {
        var p = D.p[j];
        if (!voulus[String(p[13])] || !p[0] || !p[1]) continue;   // sans coordonnées, rien à tracer
        tour.push({ k: keyOf(p), n: p[6], v: p[7], c: p[8], t: p[9], lat: p[0], lng: p[1], id: p[13], sg: p[4], gp: p[3] });
      }
      saveTour(); updateTourBar();
      if (map) { rebuild(); drawTourLine(); }
      if (cb) cb(tour.length);
    })();
  };

  // ── Tournées enregistrées (nommées) ──
  V2.carteTourSaveAs = function () {
    if (!tour.length) return;
    var nm = window.prompt('Nom de la tournée :', 'Tournée du ' + new Date().toLocaleDateString('fr'));
    if (nm == null) return;
    var all = loadTours();
    all.unshift({ id: 't' + Date.now(), name: (nm || 'Tournée').slice(0, 60), ts: Date.now(), depot: depot, tour: tour.slice() });
    writeTours(all.slice(0, 60));
    renderTourPanel();
    if (V2.toast) V2.toast('Tournée enregistrée : ' + (nm || 'Tournée'));
  };
  V2.carteToursOpen = function () {
    if (!document.getElementById('cn-savedpanel')) {
      var el = document.createElement('div'); el.id = 'cn-savedpanel'; el.className = 'cn-panel';
      el.onclick = function (e) { if (e.target === el) V2.carteToursClose(); };
      document.body.appendChild(el);
    }
    renderSavedPanel();
  };
  V2.carteToursClose = function () { var el = document.getElementById('cn-savedpanel'); if (el) el.remove(); };
  V2.carteTourLoad = function (id) {
    var all = loadTours(), t = null;
    for (var i = 0; i < all.length; i++) if (all[i].id === id) t = all[i];
    if (!t) return;
    tour = arretsValides(t.tour); depot = t.depot || null;
    try { depot ? localStorage.setItem('jarvis_depot_v1', JSON.stringify(depot)) : localStorage.removeItem('jarvis_depot_v1'); } catch (e) {}
    saveTour(); updateTourBar(); rebuild(); drawTourLine();
    V2.carteToursClose(); V2.carteTourOpen(); V2.carteTourFit();
  };
  V2.carteTourDelete = function (id) {
    var all = loadTours().filter(function (t) { return t.id !== id; });
    writeTours(all); renderSavedPanel();
  };
  function renderSavedPanel() {
    var el = document.getElementById('cn-savedpanel'); if (!el) return;
    var all = loadTours();
    var rows = all.map(function (t) {
      var km = 0; var pts = []; if (t.depot) pts.push(t.depot); (t.tour || []).forEach(function (s) { pts.push(s); }); if (t.depot && (t.tour || []).length) pts.push(t.depot);
      for (var j = 1; j < pts.length; j++) km += haversine(pts[j - 1], pts[j]);
      return '<div class="cn-lrow"><div class="cn-lmain" onclick="V2.carteTourLoad(\'' + t.id + '\')">' +
        '<b>' + esc(t.name) + '</b>' +
        '<span class="cn-lsub">' + (t.tour || []).length + ' arrêt' + ((t.tour || []).length > 1 ? 's' : '') + ' · ~' + Math.round(km) + ' km' + (t.depot ? ' · ' + esc(t.depot.n || 'dépôt') : '') + '</span></div>' +
        '<button class="cn-trm" onclick="V2.carteTourDelete(\'' + t.id + '\')" title="Supprimer">✕</button></div>';
    }).join('') || '<div class="cn-tempty">Aucune tournée enregistrée.<br>Composez une tournée puis « Enregistrer ».</div>';
    el.innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>Mes tournées</b><small>' + all.length + ' enregistrée' + (all.length > 1 ? 's' : '') + '</small></div>' +
        '<button class="cn-px" onclick="V2.carteToursClose()">✕</button></div>' +
      '<div class="cn-plist">' + rows + '</div></div>';
  }
  V2.carteTourOpen = function () {
    if (!document.getElementById('cn-tourpanel')) {
      var el = document.createElement('div'); el.id = 'cn-tourpanel'; el.className = 'cn-panel';
      el.onclick = function (e) { if (e.target === el) V2.carteTourClose(); };
      document.body.appendChild(el);
    }
    renderTourPanel();
  };
  function tgenHtml() {
    var opts = ''; for (var n = 6; n <= 12; n++) opts += '<option value="' + n + '"' + (n === 8 ? ' selected' : '') + '>' + n + '</option>';
    var _gud = {}; if (D && D.p) D.p.forEach(function (p) { var g = D.grp[p[3]]; if (g && g !== '—') _gud[g] = 1; });
    var grpDl = '<datalist id="cn-grp-datalist">' + Object.keys(_gud).map(function (g) { return '<option value="' + esc(g) + '">'; }).join('') + '</datalist>';
    return grpDl + '<div class="cn-tgen">' +
      '<div class="cn-tgen-t">🧭 Composer ma tournée du jour</div>' +
      '<label class="cn-tgen-fld"><span>Je pars de (mon adresse)</span>' +
        '<div class="cn-tgen-2"><input id="cn-tgen-addr" class="cn-tgen-in" type="search" placeholder="ex. 12 rue Nationale, Nantes" onkeydown="if(event.key===\'Enter\'){event.preventDefault();V2.carteBuildTour();}">' +
        '<input id="cn-tgen-time" class="cn-tgen-time" type="time" value="' + esc(_startTime) + '" title="Heure de départ"></div></label>' +
      '<label class="cn-tgen-fld"><span>Zone à couvrir (ville ou pharmacie, optionnel)</span>' +
        '<input id="cn-tgen-start" class="cn-tgen-in" type="search" placeholder="ex. Angers — vide = autour de mon départ" onkeydown="if(event.key===\'Enter\'){event.preventDefault();V2.carteBuildTour();}"></label>' +
      '<label class="cn-tgen-fld"><span>Groupements à cibler (optionnel)</span>' +
        '<input id="cn-tgen-grp" class="cn-tgen-in" list="cn-grp-datalist" placeholder="ex. Giphar, Aprium, Mediprix" onkeydown="if(event.key===\'Enter\'){event.preventDefault();V2.carteBuildTour();}"></label>' +
      '<div class="cn-tgen-row">' +
        '<label class="cn-tgen-lb">Visites&nbsp;<select id="cn-tgen-n" class="cn-tgen-sel">' + opts + '</select></label>' +
        '<label class="cn-tgen-chk"><input type="checkbox" id="cn-tgen-cli" checked> Inclure mes clients</label>' +
      '</div>' +
      '<button class="v2-btn v2-btn-primary cn-tgen-go" onclick="V2.carteBuildTour()">Générer la tournée</button>' +
      '<div class="cn-tgen-h"><b>Prospection sur votre zone de livraison :</b> on ne propose QUE des prospects à moins de ' + TP.DELIV_RADIUS + ' km d\'un client Intégral (là où vous livrez déjà) — pour limiter les coûts de livraison. Les prospects isolés sont écartés. Optimise <b>sur les axes</b> et respecte les RDV. Astuce : « + Ajouter à ma tournée » sur une pharmacie → arrêt imposé.</div>' +
    '</div>';
  }
  function renderTourPanel() {
    var el = document.getElementById('cn-tourpanel'); if (!el) return;
    var sched = tour.length ? computeSchedule() : [];
    // ── FRISE HORAIRE (agenda) : heure d'arrivée + trajet entre chaque arrêt ──
    var timeline = tour.map(function (s, j) {
      var sc = sched[j] || {};
      var a = (j === 0) ? (depot || null) : { lat: tour[j - 1].lat, lng: tour[j - 1].lng };
      var legHtml = '';
      if (a && isFinite(s.lat) && isFinite(s.lng)) {
        var dm = Math.round(legMinFor(j, a, { lat: s.lat, lng: s.lng }));
        var dk = Math.round(legKmFor(j, a, { lat: s.lat, lng: s.lng }));
        legHtml = '<div class="cn-tlleg"><span class="cn-tllegtxt">🚗 ' + fmtDur(dm) + ' · ' + dk + ' km</span></div>';
      }
      var arr = sc.arr != null ? fmtHM(sc.arr) : '';
      var gq = encodeURIComponent((s.n || '') + ' ' + (s.v || '') + ' ' + (s.c || ''));
      var stopHtml = '<div class="cn-tlstop' + (sc.late ? ' late' : '') + '">' +
        '<span class="cn-tltime' + (sc.late ? ' late' : '') + '">' + arr + '</span>' +
        '<span class="cn-tlnum">' + (j + 1) + '</span>' +
        '<div class="cn-tlbody"><b>' + esc(s.n) + '</b><span class="cn-tlsub">' + esc(s.v) + ' · ' + esc(s.c) + (s.t ? ' · ' + esc(s.t) : '') + '</span>' +
          '<div class="cn-trdvrow"><label class="cn-trdvl">RDV <input type="time" class="cn-trdv" value="' + esc(s.rdv || '') + '" onchange="V2.carteTourRdv(' + j + ',this.value)"></label>' +
            (sc.wait ? '<span class="cn-twait">attente RDV</span>' : '') +
            (sc.late ? '<span class="cn-tlate">en retard</span>' : '') +
            '<a class="cn-tmaps" href="https://www.google.com/maps/search/?api=1&query=' + gq + '" target="_blank" rel="noopener" title="Ouvrir dans Google Maps">Maps ↗</a></div>' +
        '</div>' +
        '<button class="cn-trm" onclick="V2.carteTourRemove(' + j + ')" title="Retirer">✕</button></div>';
      return legHtml + stopHtml;
    }).join('');
    var depHead = tour.length ? '<div class="cn-tldep"><span class="cn-tltime">' + esc(_startTime) + '</span><span class="cn-tldeplbl">Départ' + (depot && depot.n ? ' · ' + esc(depot.n) : '') + '</span></div>' : '';
    var rows = tour.length ? '<div class="cn-tl">' + depHead + timeline + '</div>'
      : '<div class="cn-tempty">Votre tournée est vide.<br>Utilisez « Composer ma tournée » ci-dessus, ou cliquez sur une pharmacie → « Partir d\'ici ».</div>';
    var kmTot = Math.round(routeKm());
    var perStop = tour.length ? (Math.round(kmTot / tour.length * 10) / 10) : 0;
    var isReal = !!routeReal();   // temps/distances issus du vrai réseau routier OSRM ?
    var srcBadge = tour.length ? '<div class="cn-tsrc' + (isReal ? ' real' : '') + '">' +
      (isReal ? '🛰️ Temps réels par la route' : (_routeFetching ? '⏳ Calcul des vrais temps…' : '≈ Estimation')) + '</div>' : '';
    var metrics = tour.length ? '<div class="cn-tmetrics">' +
      '<div class="cn-tmetric"><b>' + tour.length + '</b><span>arrêt' + (tour.length > 1 ? 's' : '') + '</span></div>' +
      '<div class="cn-tmetric"><b>' + kmTot + ' km</b><span>total' + (depot ? ' (dépôt inclus)' : '') + '</span></div>' +
      '<div class="cn-tmetric"><b>' + fmtDur(estMinutes()) + '</b><span>temps' + (isReal ? ' réel' : ' estimé') + '</span></div>' +
      '<div class="cn-tmetric"><b>' + perStop + '</b><span>km / arrêt</span></div>' +
      '</div>' + srcBadge : '';
    var pinSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 21s7-5.5 7-11a7 7 0 0 0-14 0c0 5.5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
    var depOpts = '<option value="">— Dépôt de départ —</option>' + DEPOTS.map(function (d, i) {
      return '<option value="' + i + '"' + (depot && depot.di === i ? ' selected' : '') + '>' + esc((d.s ? d.s + ' · ' : '') + d.city) + '</option>';
    }).join('');
    var depotRow = '<div class="cn-tdepot">' + pinSvg +
      '<select class="cn-depsel" onchange="V2.carteDepotSet(this.value)">' + depOpts + '</select>' +
      '<button class="cn-tlink" onclick="V2.carteDepotAuto()">le plus proche</button>' +
      '<button class="cn-tlink" onclick="V2.carteDepotPick()">clic carte</button>' +
      (depot ? '<button class="cn-tlink" onclick="V2.carteDepotClear()">retirer</button>' : '') +
      '</div>';
    el.innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>Ma tournée</b><small>' + tour.length + ' arrêt' + (tour.length > 1 ? 's' : '') + (tour.length > 1 ? ' · ~' + kmTot + ' km' : '') + '</small></div>' +
        '<button class="cn-px" onclick="V2.carteTourClose()">✕</button></div>' +
      // Le générateur (adresse, zone, groupements) s'ouvre seul quand la tournée est vide ;
      // dès qu'il y a des arrêts, il se replie pour laisser la place au listing et au GPS.
      '<details class="cn-tgen-det"' + (tour.length ? '' : ' open') + '><summary class="cn-tgen-sum">' + ICO('pharma', 15) + '<span>Composer ma tournée du jour</span><small>adresse de départ · zone · groupements</small></summary>' +
      tgenHtml() + '</details>' +
      metrics + depotRow +
      '<div class="cn-plist">' + rows + '</div>' +
      (tour.length >= 1 ? '<div class="cn-gps-wrap"><button class="v2-btn v2-btn-primary cn-gps-btn" onclick="V2.carteTourItinerary()">' + ICO('pharma', 17) + 'Ouvrir dans Google Maps (GPS)</button></div>' : '') +
      '<div class="cn-pacts">' +
        (tour.length >= 2 ? '<button class="v2-btn v2-btn-ghost" onclick="V2.carteTourOptimize()">Ré-optimiser</button>' : '') +
        (tour.length >= 1 ? '<button class="v2-btn v2-btn-ghost" onclick="V2.carteTourSaveAs()">Enregistrer</button>' : '') +
        '<button class="v2-btn v2-btn-ghost" onclick="V2.carteToursOpen()">Mes tournées</button>' +
        (tour.length >= 1 ? '<button class="v2-btn v2-btn-ghost" onclick="V2.carteProspects()">Prospects proches</button>' : '') +
        (tour.length >= 1 ? '<button class="v2-btn v2-btn-ghost" onclick="V2.carteTourClear()">Vider</button>' : '') +
        '</div>' +
      '</div>';
    maybeRefreshRoute();   // si les vrais temps ne sont pas à jour, on les récupère puis on re-render
  }

  function legendHtml() {
    var lg = function (c, t) { return '<span class="cn-lg"><i style="background:' + c + '"></i>' + esc(t) + '</span>'; };
    if (zonesOn) {
      if (zoneMetric === 'quartiers' && !qPS()) return '<span class="cn-lg-txt">' + (qAttente ? 'Chargement des quartiers…' : 'Données des quartiers non chargées. Réessayez.') + '</span>';
      if (zoneMetric === 'quartiers') return '<span class="cn-lg-txt cn-lg-tete">Quartiers INSEE · rayon de ' + qRayon + ' km</span>' + lg('#B01532', '≥ 4 200 hab./officine') + lg('#E8546A', '3 400–4 200 · sous-doté') + lg('#FBD08A', '2 800–3 400') + lg('#9FD9B5', '2 200–2 800') + lg('#2E9E66', '< 2 200 · bien doté');
      if (zoneMetric === 'part') return lg('#0B6E43', '≥ 25 % clients') + lg('#2E9E66', '15–25 %') + lg('#5CC98A', '7–15 %') + lg('#BFE6CF', '1–7 %') + lg('#EDEFF3', '0 %');
      if (zoneMetric === 'densite') return lg('#08306B', '≥ 400 officines') + lg('#2171B5', '250–400') + lg('#6BAED6', '120–250') + lg('#BDD7E7', '40–120') + lg('#EDEFF3', '< 40');
      if (zoneMetric === 'tension') return lg('#B01532', '≥ 4 200 hab./officine') + lg('#E8546A', '3 400–4 200 · sous-doté') + lg('#FBD08A', '2 800–3 400') + lg('#9FD9B5', '2 200–2 800') + lg('#2E9E66', '< 2 200 · bien doté');
      return lg('#7A2E0E', '≥ 500 prospects') + lg('#C2410C', '300–500') + lg('#EA580C', '150–300') + lg('#FDBA74', '40–150') + lg('#EDEFF3', '< 40');
    }
    if (colorMode === 'comm') {
      var out = '';
      commNames().forEach(function (c) { out += lg(COMM_COL[c], c); });
      return out + lg(PROSPECT_COL, 'Prospect (à conquérir)') + lg('#D4DAE3', 'Hors réseau');
    }
    if (colorMode === 'suivi') {
      if (!suivi || !suivi.pret) return '<span class="cn-lg-txt">Lecture du suivi…</span>';
      var manque = [];
      if (!suivi.rouge) manque.push('« ne pas y retourner »');
      if (!suivi.rdv) manque.push('rendez-vous');
      if (!suivi.vu) manque.push('visites');
      return lg(SUIVI_COL.rouge, 'Ne pas y retourner') + lg(SUIVI_COL.vert, 'Rendez-vous pris') + lg(SUIVI_COL.gris, 'Déjà vue') + lg(SUIVI_COL.bleu, 'Jamais vue') + lg(SUIVI_COL.client, 'Cliente') +
        (manque.length ? '<span class="cn-lg-txt">Non lu : ' + manque.join(', ') + ' — rechoisir la couleur pour réessayer</span>' : '');
    }
    if (colorMode === 'type') return lg(SEG_COL['Client A'], 'Client A · 5 000 €/mois et plus') + lg(SEG_COL['Client B'], 'Client B · 1 500 à 5 000 €/mois') + lg(SEG_COL['Client C'], 'Client C · moins de 1 500 €/mois') + lg(SEG_COL.Prospect, 'Prospect');
    if (colorMode === 'grp') return Object.keys(GRP_COL).map(function (g) { return lg(GRP_COL[g], D.grp[g]); }).join('') + lg('#CBD2DD', 'Autres');
    if (colorMode === 'ca') return lg('#FCD34D', '< 2 k€') + lg('#F59E0B', '2–8 k€') + lg('#EA580C', '8–20 k€') + lg('#C7283D', '20–50 k€') + lg('#7A0C2E', '≥ 50 k€') + lg('#E2E6EC', 'Pas de CA');
    return '<span class="cn-lg-txt">' + (D ? D.uga.length : 0) + ' UGA · une couleur par secteur</span>';
  }

  function injectCss() {
    if (document.getElementById('v2-carte-css')) return;
    var s = document.createElement('style'); s.id = 'v2-carte-css';
    s.textContent = [
      '.cn-shell{display:flex;flex-direction:column;height:calc(100vh - var(--topbar-h,60px));height:calc(100dvh - var(--topbar-h,60px));min-height:480px}',
      // ── LA CARTE : une barre d'outils, éclairée par le haut (arête blanche), ombre vers le bas ──
      '.cn-fb{position:relative;z-index:700;flex:none;background:var(--card);box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 1px 0 var(--line),0 8px 24px -14px rgba(11,31,77,.25);padding:10px 16px 9px;display:flex;flex-direction:column;gap:8px}',
      '.cn-fbtop{display:flex;align-items:center;gap:12px}',
      '.cn-h1{margin:0;font-size:19px;font-weight:800;letter-spacing:-.02em;color:var(--ip-ink);white-space:nowrap}',
      '.cn-searchwrap{position:relative;flex:1;min-width:0;max-width:460px;display:flex;align-items:center;color:var(--muted-2)}',
      '.cn-searchwrap svg{position:absolute;left:12px;pointer-events:none}',
      // (sélecteur composé : gagne sur .cn-search déclaré plus bas — même liste, même feuille)
      '.cn-searchwrap .cn-fbsearch{width:100%;min-width:0;padding:8px 12px 8px 38px;min-height:44px;font-size:16px;border-radius:12px}',
      '.cn-fbcount{margin-left:auto;font-size:13px;font-weight:800;color:var(--ip-blue,#0057FF);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.cn-fbacts{display:inline-flex;align-items:center;gap:8px;flex:none}',
      '.cn-fbrow{display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.cn-fbrow2{padding-top:8px;border-top:1px solid var(--line-2,rgba(16,19,28,.04))}',
      '.cn-fbsep{width:1px;height:22px;background:var(--line);margin:0 2px}',
      '.cn-statut button{min-height:36px;padding:6px 14px;font-size:13px}',
      '.cn-fb-btn{min-height:40px}',
      '.cn-fb-btn svg{flex:none}',
      '.cn-fb-act{background:var(--card);border-color:var(--line-strong,rgba(16,19,28,.12))}',
      '.cn-fb-tour b{min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--ip-blue,#0057FF);color:#fff;font-size:11.5px;font-weight:800;display:inline-flex;align-items:center;justify-content:center}',
      '.cn-fb-ghost{background:none;border-color:transparent;color:var(--muted)}',
      '.cn-fb-lbl{display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:700;color:var(--muted)}',
      '.cn-fb-sel{min-height:40px;max-width:230px}',
      '.cn-fb-item{position:relative}',
      '.cn-fb-btn{display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:12.5px;font-weight:700;color:var(--ip-ink);background:var(--card-2,#F4F6FB);border:1px solid var(--line);border-radius:999px;padding:7px 13px;cursor:pointer;transition:border-color .14s var(--ease,ease),background .14s var(--ease,ease)}',
      '.cn-fb-btn:hover{border-color:var(--ip-blue,#0057FF)}',
      '.cn-fb-btn.on{background:color-mix(in srgb,var(--ip-blue,#0057FF) 12%,var(--card));border-color:var(--ip-blue,#0057FF);color:var(--ip-blue,#0057FF)}',
      '.cn-fb-btn.open{border-color:var(--ip-blue,#0057FF)}',
      '.cn-fb-car{font-style:normal;font-size:10px;opacity:.6;margin-left:1px}',
      '.cn-fb-menu{position:absolute;top:calc(100% + 6px);left:0;z-index:1200;min-width:230px;max-width:min(320px,86vw);background:var(--card,#fff);border:1px solid var(--line);border-radius:12px;box-shadow:0 12px 34px rgba(11,19,28,.22);padding:8px;display:flex;flex-direction:column;gap:6px}',
      '.cn-fb-msearch .cn-fb-tin,.cn-fb-txt .cn-fb-tin{width:100%}',
      '.cn-fb-tin{font:inherit;font-size:13px;color:var(--ip-ink);background:var(--card);border:1px solid var(--line);border-radius:9px;padding:8px 11px}',
      '.cn-fb-tin:focus{outline:none;border-color:var(--ip-blue,#0057FF);box-shadow:0 0 0 3px color-mix(in srgb,var(--ip-blue,#0057FF) 14%,transparent)}',
      '.cn-fb-mlist{display:flex;flex-direction:column;gap:2px;max-height:300px;overflow-y:auto}',
      '.cn-fb-opt{flex:none;text-align:left;font:inherit;font-size:12.5px;font-weight:600;line-height:1.35;color:var(--ip-ink);background:none;border:none;border-radius:8px;padding:8px 10px;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:7px}',
      '.cn-fb-opt::before{content:"";flex:none;width:15px;height:15px;border:1.5px solid var(--line-strong,#c3c9d4);border-radius:5px;background:var(--card)}',
      '.cn-fb-opt.on::before{background:var(--ip-blue,#0057FF);border-color:var(--ip-blue,#0057FF);box-shadow:inset 0 0 0 2px var(--card)}',
      '.cn-fb-opt.on{color:var(--ip-blue,#0057FF);font-weight:800}',
      '.cn-fb-opt.cn-fb-optall::before{border-radius:999px}',
      '.cn-fb-opt:hover{background:var(--card-2,#F4F6FB)}',
      '.cn-fb-opt.on{background:color-mix(in srgb,var(--ip-blue,#0057FF) 12%,transparent);color:var(--ip-blue,#0057FF);font-weight:800}',
      '.cn-fb-mempty{padding:12px 10px;font-size:12.5px;color:var(--muted);text-align:center}',
      '.cn-fb-ca{display:flex;flex-direction:column;gap:9px;padding:4px 4px 2px;min-width:220px}',
      '.cn-fb-ca-lbl{font-size:13px;font-weight:800;color:var(--ip-blue,#0057FF);text-align:center;font-variant-numeric:tabular-nums}',
      '.cn-fb-ca-row{display:flex;align-items:center;gap:9px;font-size:11.5px;font-weight:700;color:var(--muted)}',
      '.cn-fb-ca-row span{flex:none;width:30px}',
      '.cn-fb-ca-row input[type=range]{flex:1;accent-color:var(--ip-blue,#0057FF)}',
      '.cn-fb-ca-clr{font:inherit;font-size:12px;font-weight:700;color:var(--muted);background:var(--card-2,#F4F6FB);border:1px solid var(--line);border-radius:8px;padding:7px;cursor:pointer}',
      '.cn-fb-ca-clr:hover{border-color:var(--ip-blue,#0057FF);color:var(--ip-blue,#0057FF)}',
      '.cn-fbchips{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
      '.cn-fbchips:empty{display:none}',
      '.cn-fb-chip{display:inline-flex;align-items:center;gap:4px;font-size:11.5px;font-weight:700;color:var(--ip-blue,#0057FF);background:color-mix(in srgb,var(--ip-blue,#0057FF) 10%,transparent);border:1px solid color-mix(in srgb,var(--ip-blue,#0057FF) 22%,transparent);border-radius:999px;padding:3px 6px 3px 10px}',
      '.cn-fb-x{border:none;background:none;color:var(--ip-blue,#0057FF);font:inherit;font-size:12px;line-height:1;cursor:pointer;padding:2px 3px;border-radius:50%}',
      '.cn-fb-x:hover{background:color-mix(in srgb,var(--ip-blue,#0057FF) 18%,transparent)}',
      '.cn-fb-clear{border:none;background:none;color:var(--muted);font:inherit;font-size:11.5px;font-weight:700;cursor:pointer;text-decoration:underline;padding:3px 4px}',
      '.cn-fb-clear:hover{color:var(--ip-blue,#0057FF)}',
      // Téléphone : titre et compteur laissent toute la place à la recherche ; les boutons d'action gardent leur icône seule.
      '@media(max-width:760px){.cn-fb{padding:8px 12px}.cn-h1{display:none}.cn-fbcount{display:none}.cn-searchwrap{max-width:none}.cn-fbacts{margin-left:auto;gap:6px}.cn-fbrow{gap:6px}.cn-fb-btn{min-height:44px}.cn-statut button{min-height:44px;padding:6px 10px;font-size:12.5px}.cn-fb-more{padding:7px 10px}.cn-fb-act span{display:none}.cn-fb-act{padding:7px 12px}.cn-fb-menu{min-width:200px;max-width:min(300px,80vw);right:auto}.cn-fb-sel{max-width:170px;height:44px}.cn-tourbar button{min-height:40px}}',
      '@media(prefers-reduced-motion:reduce){.cn-fb-btn,.cn-fiche{transition:none}}',
      // Bulle de survol enrichie (multi-lignes)
      '.cn-tip{padding:7px 10px!important;border:none!important;border-radius:9px!important;box-shadow:0 6px 20px rgba(11,19,28,.22)!important;max-width:230px!important}',
      '.cn-tip b{display:block;font-size:12.5px;font-weight:700;color:#0B131C;line-height:1.25}',
      '.cn-tip i{display:block;font-style:normal;font-size:11px;color:#5A6472;margin-top:1px}',
      '.cn-tip span{display:block;font-size:11px;color:#5A6472;margin-top:2px}',
      '.cn-tip em{display:block;font-style:normal;font-size:10.5px;font-weight:600;color:#0057FF;margin-top:3px}',
      '.cn-lg-note{font-size:11.5px;color:var(--muted);font-weight:600;line-height:1.4}',
      // Générateur de tournée (dans le panneau « Ma tournée »)
      '.cn-tgen-det{border-bottom:1px solid var(--line)}',
      '.cn-tgen-sum{list-style:none;display:flex;align-items:center;gap:8px;min-height:48px;padding:0 16px;cursor:pointer;font-size:13.5px;font-weight:800;color:var(--ip-ink)}',
      '.cn-tgen-sum::-webkit-details-marker{display:none}',
      '.cn-tgen-sum svg{color:var(--ip-blue,#0057FF);flex:none}',
      '.cn-tgen-sum small{margin-left:auto;font-size:11.5px;font-weight:600;color:var(--muted);white-space:nowrap}',
      '.cn-tgen-det[open] .cn-tgen-sum small{display:none}',
      '.cn-tgen{padding:4px 16px 14px;display:flex;flex-direction:column;gap:9px;background:color-mix(in srgb,var(--blue) 4%,var(--card))}',
      '.cn-tgen-t{font-size:13px;font-weight:800;letter-spacing:-.01em;color:var(--ip-ink)}',
      '.cn-tgen-in{width:100%;padding:10px 12px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:13.5px;background:var(--card);color:var(--ip-ink)}',
      '.cn-tgen-in:focus{outline:none;border-color:var(--blue);box-shadow:0 0 0 3px color-mix(in srgb,var(--blue) 14%,transparent)}',
      '.cn-tgen-row{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap}',
      '.cn-tgen-lb{font-size:12.5px;font-weight:600;color:var(--ip-ink);display:inline-flex;align-items:center}',
      '.cn-tgen-sel{padding:5px 8px;border:1px solid var(--line);border-radius:8px;font:inherit;font-size:13px;background:var(--card);color:var(--ip-ink)}',
      '.cn-tgen-chk{font-size:12.5px;font-weight:600;color:var(--ip-ink);display:inline-flex;align-items:center;gap:6px;cursor:pointer}',
      '.cn-tgen-go{width:100%;justify-content:center}',
      '.cn-tgen-h{font-size:11px;line-height:1.45;color:var(--muted)}',
      '.cn-tgen-fld{display:flex;flex-direction:column;gap:4px;font-size:11.5px;font-weight:600;color:var(--muted)}',
      '.cn-tgen-2{display:flex;gap:7px}',
      '.cn-tgen-2 .cn-tgen-in{flex:1}',
      '.cn-tgen-time{padding:9px 8px;border:1px solid var(--line);border-radius:10px;font:inherit;font-size:13px;background:var(--card);color:var(--ip-ink)}',
      '.cn-trdvrow{display:flex;align-items:center;gap:8px;margin-top:4px}',
      '.cn-tarr{font-size:11px;font-weight:700;color:var(--blue);font-variant-numeric:tabular-nums}',
      '.cn-tarr.late{color:#C7283D}',
      '.cn-trdvl{font-size:10.5px;font-weight:600;color:var(--muted);display:inline-flex;align-items:center;gap:4px}',
      '.cn-trdv{padding:2px 5px;border:1px solid var(--line);border-radius:6px;font:inherit;font-size:11px;background:var(--card);color:var(--ip-ink)}',
      '.cn-tmaps{margin-left:auto;font-size:10.5px;font-weight:700;color:var(--blue);text-decoration:none;white-space:nowrap}',
      '.cn-tmaps:hover{text-decoration:underline}',
      // Bouton GPS Google Maps : plein largeur, bien visible sous le listing
      '.cn-gps-wrap{padding:12px 16px 0}',
      '.cn-gps-btn{width:100%;justify-content:center;gap:8px;font-size:15px;font-weight:800;padding:13px}',
      '.cn-listmore{display:block;width:calc(100% - 24px);margin:8px 12px 14px;padding:11px;border:1px solid var(--line);border-radius:10px;background:var(--card);color:var(--blue);font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
      '.cn-listmore:hover{background:color-mix(in srgb,var(--blue) 8%,var(--card))}',
      '.cn-seg{display:inline-flex;background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-pill);padding:2px;gap:2px}',
      '.cn-seg button{border:none;background:transparent;font:inherit;font-size:12px;font-weight:700;color:var(--muted);padding:6px 11px;border-radius:var(--r-pill);cursor:pointer}',
      '.cn-seg button.on{background:var(--ip-blue);color:#fff}',
      '.cn-sel{font:inherit;font-size:13px;font-weight:600;color:var(--ip-ink);background:var(--card);border:1px solid var(--line);border-radius:var(--r-control,10px);padding:7px 10px;max-width:190px}',
      // Points / Bulles (sous « Plus de filtres »)
      '.cn-disp{display:inline-flex;background:var(--card-2,#F4F6FB);border:1px solid var(--line);border-radius:var(--r-pill);padding:2px;gap:2px}',
      '.cn-disp button{border:none;background:transparent;font:inherit;font-size:12px;font-weight:700;color:var(--muted);padding:6px 12px;min-height:34px;border-radius:var(--r-pill);cursor:pointer}',
      '.cn-disp button.on{background:var(--ip-blue,#0057FF);color:#fff}',
      // Légende : flotte en bas à gauche de la carte, éclairée comme une carte Verrière
      '.cn-legend{position:absolute;left:12px;bottom:26px;z-index:600;display:flex;flex-wrap:wrap;gap:5px 12px;max-width:min(360px,calc(100% - 24px));padding:8px 12px;border-radius:12px;background:rgba(255,255,255,.94);box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 6px 18px -8px rgba(11,31,77,.35);pointer-events:none}',
      '.cn-legend:empty{display:none}',
      '.cn-lg{display:inline-flex;align-items:center;gap:5px;font-size:12px;font-weight:600;color:var(--ip-ink-2,#2A2F3C)}',
      '.cn-lg i{width:11px;height:11px;border-radius:50%;display:inline-block}',
      '.cn-lg-txt{font-size:12px;color:var(--muted);font-weight:600}',
      '.cn-body{display:flex;flex:1 1 auto;min-height:0}',
      '.cn-body>.cn-maparea{flex:1 1 auto;min-width:0}',
      '.cn-maparea{position:relative;flex:1 1 auto;min-height:0}',
      '#carte-map{position:absolute;inset:0;background:#F2F3F5}',
      '.leaflet-container .leaflet-control-attribution{font-size:12px;color:#6b7280;background:rgba(255,255,255,.7)}',
      // Paquets : blanc, filet Intégral, compte en encre — un seul style quelle que soit la taille
      '.cn-clw{background:none;border:none}',
      '.cn-cl{width:34px;height:34px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:rgba(255,255,255,.94);border:1.5px solid var(--ip-blue,#0050E6);color:var(--ip-blue-d,#0034A0);font:800 12px/1 var(--font,system-ui);font-variant-numeric:tabular-nums;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 5px 14px -6px rgba(0,52,160,.45)}',
      '.cn-cl.big{background:var(--ip-blue,#0050E6);color:#fff}',
      '@media(max-width:760px){.cn-legend{bottom:20px;left:8px;gap:4px 9px;padding:6px 9px;max-width:calc(100% - 16px)}.cn-lg{font-size:12px}.cn-fb-act{padding:7px 14px}}',
      '.cn-load{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;flex-direction:column;gap:12px;color:var(--muted);z-index:5;background:var(--card)}',
      '.leaflet-popup-content{margin:12px 14px}',
      '.cn-pop{font-family:var(--font,system-ui);min-width:200px;max-width:250px}',
      '.cn-pop-n{font-size:14px;font-weight:800;color:#10131C;display:block;line-height:1.25}',
      '.cn-pop-tit{font-size:12px;color:#3A4150;font-weight:600;margin-top:1px}',
      '.cn-pop-a{font-size:12px;color:#737A8C;margin-top:2px}',
      '.cn-pop-tags{display:flex;flex-wrap:wrap;gap:4px;margin-top:7px}',
      '.cn-tag{font-size:10.5px;font-weight:700;padding:2px 7px;border-radius:999px;background:#EEF1F6;color:#3A4150}',
      '.cn-tag.cl{background:#E3F3EB;color:#0B6E43}.cn-tag.pr{background:#E7EFFE;color:#1E5FD0}.cn-tag.co{background:#FFF0E6;color:#C2410C}',
      '.cn-tag.ca{background:#0A0E1A;color:#fff}',
      // ── Potentiel du secteur : panneau ancré à la carte, mêmes variables que la fiche ──
      '.cn-pot{z-index:655}',
      '.cn-pot .cn-pdialog{max-width:none;max-height:none;height:100%;border-radius:16px;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 18px 44px -18px rgba(11,31,77,.45),0 0 0 1px var(--line)}',
      '@media(max-width:760px){.cn-pot .cn-phead{padding-top:14px;touch-action:auto;cursor:default}.cn-pot .cn-phead::before{display:none}}',
      '.cn-pot .cn-phead{padding:14px 16px}.cn-pot .cn-phead small{overflow-wrap:anywhere}',
      '.cn-potray{display:flex;align-items:center;gap:6px;padding:12px 16px 4px}.cn-potray>span{font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted-2);margin-right:4px}',
      '.cn-potray button{flex:1;min-height:40px;border:1px solid var(--line);background:var(--card-2,#F4F6FB);color:var(--ip-ink);font:inherit;font-weight:700;font-size:13px;border-radius:10px;cursor:pointer}',
      '.cn-potray button.on{background:var(--ip-blue,#0057FF);border-color:var(--ip-blue,#0057FF);color:#fff}',
      '.cn-pothero{display:grid;grid-template-columns:1fr 1fr;gap:8px;padding:10px 16px 6px}',
      // 03/12/2026 — Will : une seule tuile chiffrée dans La carte, celle de « Ma carte » (sx-chiffre, v2-carte-secteur.js) : fond éclairé, chiffre bleu, légende, précision. Le bord garde la couleur de l'écart.
      '.cn-potkey{position:relative;background-color:#fff;background-image:radial-gradient(120% 90% at 0 0,#EEF4FF 0,#fff 65%);box-shadow:0 12px 24px -20px rgba(0,50,160,.5);border:2px solid #E1E8F5;border-radius:14px;padding:10px 12px 9px;min-width:0}',
      '.cn-potkey i{position:absolute;top:10px;right:10px;width:12px;height:12px;border-radius:50%}',
      '.cn-potkey b{display:block;font-size:21px;line-height:1.1;font-weight:800;letter-spacing:-.03em;color:#0050E6;font-variant-numeric:tabular-nums;overflow-wrap:anywhere;padding-right:16px}',
      '.cn-potkey2{border-color:var(--ip-blue,#0057FF)}.cn-potkey2 b{font-size:17px;padding-right:0}',
      '.cn-potkey span{display:block;font-size:12.5px;line-height:1.3;color:#3A4459;margin-top:3px}',
      '.cn-potkey small{display:block;font-size:12px;color:#5B667D;margin-top:2px;line-height:1.3}',
      '.cn-potrow{display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%;min-height:48px;padding:6px 0;border:none;border-bottom:1px solid var(--line);background:transparent;font:inherit;text-align:left;cursor:pointer;color:var(--ip-ink)}',
      '.cn-potrow span{min-width:0}.cn-potrow b{display:block;font-size:13px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.cn-potrow small{display:block;font-size:11.5px;color:var(--muted)}',
      '.cn-potrow em{flex:none;font-style:normal;font-size:12.5px;font-weight:800;color:var(--ip-blue,#0057FF)}',
      '.cn-potsrc{flex:none;padding:9px 16px;border-top:1px solid var(--line);font-size:11px;line-height:1.35;color:var(--muted)}',
      '.cn-lg-tete{flex:1 0 100%;color:var(--ip-ink)}',
      '.cn-pot .cn-px{width:44px;height:44px}.cn-potray button{min-height:44px}',   // cibles >= 44 px aussi sur ordinateur
      '@media(max-width:760px){.cn-pot{top:auto;left:0;right:0;bottom:0;width:100%;height:52%}.cn-pot .cn-pdialog{border-radius:18px 18px 0 0}.cn-pot .cn-px{width:44px;height:44px}.cn-potray button{min-height:44px}.cn-potkey b{font-size:19px}.cn-potkey2 b{font-size:15px}.cn-potrow{min-height:48px}.cn-maparea .leaflet-bottom{z-index:640}}',
      '.cn-fkpis{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:6px 16px 12px}',
      '.cn-fkpi{min-width:0;padding:9px 10px 8px;border-radius:14px;border:1px solid #E1E8F5;background-color:#fff;background-image:radial-gradient(120% 90% at 0 0,#EEF4FF 0,#fff 65%);box-shadow:0 12px 24px -20px rgba(0,50,160,.5)}',
      '.cn-fkpi b{display:block;font-size:19px;line-height:1.1;font-weight:800;letter-spacing:-.03em;color:#0050E6;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.cn-fkpi span{display:block;font-size:12px;line-height:1.3;color:#3A4459;margin-top:3px}',
      '.cn-fsec{padding:6px 16px 12px}.cn-fsec h4{margin:0 0 8px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.04em;color:var(--muted-2)}',
      '.cn-fspark{display:flex;align-items:flex-end;gap:8px;height:64px}',
      '.cn-fbar{flex:1;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;gap:4px}',
      '.cn-fbar i{width:100%;max-width:26px;background:linear-gradient(180deg,#3B82F6,var(--ip-blue));border-radius:4px 4px 0 0;display:block}',
      '.cn-fbar span{font-size:10px;color:var(--muted)}',
      '.cn-ftrow{display:flex;justify-content:space-between;gap:10px;padding:6px 0;border-bottom:1px solid var(--line);font-size:12.5px}',
      '.cn-ftrow span{color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;flex:0 0 auto}',
      // 23/09/2026 — l'adresse et le grossiste principal (valeurs longues, ajoutées à la
      // fiche) débordaient à 390 px avec `white-space:nowrap` : la valeur peut revenir
      // à la ligne et se couper n'importe où plutôt que pousser la carte hors écran.
      '.cn-ftrow b{color:var(--ip-ink);text-align:right;overflow-wrap:anywhere;min-width:0}',
      // Estimation « probable » (jamais une donnée connue) : italique, teinte ambre.
      '.cn-ftrow-probable span,.cn-ftrow-probable b{font-style:italic;color:var(--c-amber-txt)}',
      '.cn-sortlbl{font-size:11.5px;font-weight:700;color:var(--muted);margin-left:4px}',
      '.cn-sortseg button{font-size:12px;padding:5px 10px}',
      '.cn-pop-contact{display:flex;flex-direction:column;gap:2px;margin-top:8px}',
      '.cn-pop-contact a{font-size:12.5px;font-weight:700;color:#0050E6;text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      // barre tournée flottante
      // Rappel de tournée : n'apparaît que si la tournée a au moins un arrêt
      '.cn-tourbar{position:absolute;left:50%;bottom:26px;transform:translateX(-50%) translateY(140%);z-index:600;display:flex;align-items:center;gap:8px;padding:6px 6px 6px 16px;background:var(--ip-ink,#10131C);color:#fff;border-radius:999px;box-shadow:0 12px 30px rgba(16,19,28,.35);transition:transform .22s var(--ease,ease);white-space:nowrap;max-width:calc(100% - 24px)}',
      '.cn-tourbar.on{transform:translateX(-50%) translateY(0)}',
      '.cn-tourbar b{font-weight:700;font-size:13.5px}',
      '.cn-tourbar button{border:none;background:rgba(255,255,255,.14);color:#fff;font:inherit;font-weight:800;font-size:13px;min-height:36px;padding:0 14px;border-radius:999px;cursor:pointer}',
      '.cn-tourbar button.cn-tourbar-gps{background:var(--ip-blue,#0050E6)}',
      '@media(max-width:760px){.cn-tourbar{bottom:20px;padding-left:12px}.cn-tourbar b{font-size:12.5px}.cn-tourbar button{min-height:44px}}',
      // panneau tournée
      '.cn-panel{position:fixed;inset:0;z-index:3000;background:rgba(16,19,28,.48);display:flex;align-items:flex-end;justify-content:center}',
      // Bloc éditable (Infos officine + notes) dans le panneau fiche
      '.cn-fedit{padding:2px 14px 10px}',
      '.cn-fedit .v2-profil-box,.cn-fedit .v2-notes-box{margin-top:12px}',
      '.cn-fedit .v2-profil-grid{grid-template-columns:1fr}',
      '@media(min-width:640px){.cn-panel{align-items:center}}',
      '.cn-pdialog{width:100%;max-width:460px;max-height:82vh;display:flex;flex-direction:column;background:var(--card,#fff);border-radius:18px 18px 0 0;overflow:hidden}',
      // ── Fiche ancrée à la carte (clic sur un point) ──
      '.cn-fiche{position:absolute;z-index:650;top:12px;right:12px;bottom:12px;width:min(400px,calc(100% - 24px));display:flex}',
      '.cn-fiche .cn-pdialog{max-width:none;max-height:none;height:100%;border-radius:16px;box-shadow:0 1px 0 rgba(255,255,255,.9) inset,0 18px 44px -18px rgba(11,31,77,.45),0 0 0 1px var(--line)}',
      '.cn-fiche .cn-phead{padding:14px 16px}',
      // 26/11/2026 : sur une seule colonne, SANS retour à la ligne. Avec « wrap », WebKit (Safari) recalculait la largeur des boutons
      // pendant l'effet d'appui (mo-press + ripple) : 368 px → 127 px, le relâché tombait à côté et le clic n'arrivait jamais au bouton.
      '.cn-fiche .cn-pacts{flex-direction:column;flex-wrap:nowrap;gap:8px}',
      '.cn-fiche .cn-pact-full{gap:8px;justify-content:center}',
      // Téléphone : tiroir bas, hauteur fixée par le cran → le contenu défile dedans, les boutons restent visibles.
      // 27/10/2026 (Will) : 3 crans — s'ouvre à mi-hauteur, se tire vers le haut (88 %) ou vers le bas (bandeau = en-tête seul)
      '@media(max-width:760px){.cn-fiche{top:auto;left:0;right:0;bottom:0;width:100%;height:50%;transition:height .26s cubic-bezier(.2,.8,.2,1)}.cn-fiche.cn-cran-haut{height:88%}.cn-fiche.cn-cran-bas{height:var(--cn-bandeau,76px)}.cn-fiche.cn-tire{transition:none}.cn-fiche .cn-phead{position:relative;padding-top:20px;touch-action:none;cursor:grab;-webkit-user-select:none;user-select:none;-webkit-touch-callout:none}.cn-fiche .cn-phead::before{content:"";position:absolute;top:7px;left:50%;width:38px;height:5px;margin-left:-19px;border-radius:3px;background:rgba(11,31,77,.22)}.cn-maparea .leaflet-bottom{z-index:640}.cn-fiche .cn-pdialog{border-radius:18px 18px 0 0}.cn-fiche .cn-pacts{padding:10px 12px;flex-direction:row;flex-wrap:wrap}.cn-fiche .cn-pacts .v2-btn{min-height:44px}.cn-fiche .cn-pact-full{flex-basis:100%}}',   // .leaflet-bottom (z 1000 par défaut) passe sous la fiche (z 650) : « Fond : Esri… » chevauchait « Itinéraire »
      '@media(min-width:640px){.cn-pdialog{border-radius:18px}}',
      '.cn-phead{display:flex;align-items:center;justify-content:space-between;padding:16px 18px;border-bottom:1px solid var(--line)}',
      '.cn-phead b{font-size:16px;font-weight:800;color:var(--ip-ink)}.cn-phead small{display:block;font-size:12px;color:var(--muted);margin-top:2px}',
      '.cn-px{border:none;background:var(--card-2);width:32px;height:32px;border-radius:50%;font-size:16px;cursor:pointer;color:var(--muted)}',
      '.cn-plist{flex:1;overflow-y:auto;padding:8px 12px}',
      '.cn-trow{display:flex;align-items:center;gap:11px;padding:9px 6px;border-bottom:1px solid var(--line)}',
      '.cn-tnum{flex:none;width:24px;height:24px;border-radius:50%;background:var(--ip-blue);color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center}',
      '.cn-tmain{flex:1;min-width:0}.cn-tmain b{display:block;font-size:13.5px;font-weight:700;color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cn-tmain span{font-size:12px;color:var(--muted)}',
      '.cn-trm{flex:none;border:none;background:transparent;color:var(--muted-2);font-size:15px;cursor:pointer;padding:4px 8px}',
      '.cn-tempty{padding:32px 20px;text-align:center;color:var(--muted);font-size:13.5px;line-height:1.5}',
      // ── Frise horaire (agenda tournée) ──
      '.cn-tl{padding:6px 2px 4px}',
      '.cn-tldep{display:flex;align-items:center;gap:10px;padding:4px 14px 8px}',
      '.cn-tltime{flex:none;width:44px;text-align:right;font:700 12.5px/1 var(--font);color:var(--ip-blue,#0057FF);font-variant-numeric:tabular-nums}',
      '.cn-tltime.late{color:#DC2626}',
      '.cn-tldeplbl{font-size:12.5px;font-weight:800;color:var(--muted);text-transform:uppercase;letter-spacing:.03em}',
      '.cn-tlleg{padding:1px 14px 1px 66px}',
      '.cn-tllegtxt{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;color:var(--muted);padding:3px 0 3px 12px;border-left:2px dotted var(--line)}',
      '.cn-tlstop{display:flex;align-items:flex-start;gap:10px;padding:7px 14px;border-radius:10px}',
      '.cn-tlstop.late{background:rgba(220,38,38,.05)}',
      '.cn-tlnum{flex:none;width:24px;height:24px;margin-top:1px;border-radius:50%;background:var(--ip-blue,#0057FF);color:#fff;font-size:12px;font-weight:800;display:flex;align-items:center;justify-content:center}',
      '.cn-tlstop.late .cn-tlnum{background:#DC2626}',
      '.cn-tlbody{flex:1;min-width:0}',
      '.cn-tlbody b{display:block;font-size:13.5px;font-weight:700;color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cn-tlsub{display:block;font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-top:1px}',
      '.cn-twait{font-size:10.5px;font-weight:800;color:#B45309;background:#FEF3C7;padding:2px 6px;border-radius:6px}',
      '.cn-tlate{font-size:10.5px;font-weight:800;color:#fff;background:#DC2626;padding:2px 6px;border-radius:6px}',
      '.cn-tmetrics{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;padding:12px 16px;border-bottom:1px solid var(--line)}',
      '.cn-tmetric{min-width:0;padding:9px 10px 8px;border-radius:14px;border:1px solid #E1E8F5;background-color:#fff;background-image:radial-gradient(120% 90% at 0 0,#EEF4FF 0,#fff 65%);box-shadow:0 12px 24px -20px rgba(0,50,160,.5)}',
      '.cn-tmetric b{display:block;font-size:19px;line-height:1.1;font-weight:800;letter-spacing:-.03em;color:#0050E6;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}',
      '.cn-tmetric span{display:block;font-size:12px;line-height:1.3;color:#3A4459;margin-top:3px}',
      '.cn-tsrc{padding:6px 16px 10px;font-size:11px;font-weight:700;color:var(--muted)}',
      '.cn-tsrc.real{color:#0B6E43}',
      '.cn-tdepot{display:flex;align-items:center;gap:7px;padding:10px 16px;border-bottom:1px solid var(--line);font-size:12.5px;color:var(--ip-ink)}',
      '.cn-tdepot svg{color:var(--muted);flex-shrink:0}',
      '.cn-tlink{background:none;border:none;color:var(--ip-blue,#0057FF);font:inherit;font-size:12px;font-weight:700;cursor:pointer;padding:2px 4px}',
      '.cn-depsel{flex:1;min-width:0;font:inherit;font-size:12.5px;font-weight:600;color:var(--ip-ink);background:var(--card);border:1px solid var(--line);border-radius:8px;padding:6px 8px}',
      '.cn-prosbar{display:flex;align-items:center;gap:10px;padding:10px 16px;border-bottom:1px solid var(--line);font-size:12.5px;color:var(--ip-ink)}',
      '.cn-prosbar input{flex:1}',
      '.cn-prow{display:flex;align-items:center;gap:10px;padding:11px 16px;border-bottom:1px solid var(--line)}',
      '.cn-prow .cn-tmain{flex:1;min-width:0;display:flex;flex-direction:column}',
      '.cn-prow .cn-tmain b{font-size:13.5px;font-weight:700}',
      '.cn-prow .cn-tmain span{font-size:11.5px;color:var(--muted)}',
      '.cn-padd{font-size:12.5px;font-weight:800;color:#C2410C;white-space:nowrap}',
      '.cn-paddbtn{flex:0 0 auto;padding:7px 11px;font-size:12px}',
      '.cn-search{font:inherit;font-size:13px;color:var(--ip-ink);background:var(--card);border:1px solid var(--line);border-radius:var(--r-control,10px);padding:7px 11px;min-width:220px}',
      '.cn-tools{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 16px;border-bottom:1px solid var(--line);background:var(--card)}',
      '.cn-tools button{font:inherit;font-size:12px;font-weight:700;color:var(--ip-ink);background:var(--card-2,#F4F6FB);border:1px solid var(--line);border-radius:999px;padding:5px 12px;cursor:pointer}',
      '.cn-tools button:hover{border-color:var(--ip-blue,#0057FF);color:var(--ip-blue,#0057FF)}',
      '.cn-listdlg{max-width:520px}',
      '.cn-lrow{display:flex;align-items:center;gap:10px;padding:9px 16px;border-bottom:1px solid var(--line)}',
      '.cn-lmain{flex:1;min-width:0;cursor:pointer}',
      '.cn-lmain b{display:block;font-size:13.5px;font-weight:700;color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cn-lsub{display:block;font-size:12px;color:var(--muted);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cn-ltags{display:flex;flex-wrap:wrap;gap:4px;margin-top:4px}',
      '.cn-ladd{flex:none;width:30px;height:30px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--ip-blue,#0057FF);font-size:16px;font-weight:800;cursor:pointer}',
      '.cn-ladd.in{background:var(--ip-blue,#0057FF);color:#fff;border-color:var(--ip-blue,#0057FF)}',
      '.cn-lloc{flex:none;width:30px;height:30px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--muted);font-size:14px;cursor:pointer}',
      '.cn-lloc:hover{border-color:var(--ip-blue,#0057FF);color:var(--ip-blue,#0057FF)}',
      '.cn-pacts{display:flex;flex-wrap:wrap;gap:8px;padding:14px 16px;border-top:1px solid var(--line)}',
      '.cn-pacts .v2-btn{flex:1 1 auto}',
    ].join('\n');
    document.head.appendChild(s);
  }

  // Réconciliation avec WML_OFFICINES (source de vérité clients) : UNE seule règle pour toute l'appli,
  // V2.reconcilePharma (v2-app.js). `true` = repasser même si un autre écran l'a déjà fait sans le CA du CRM.
  function reconcileWithWml() { if (V2.reconcilePharma) V2.reconcilePharma(true); }

  // Tout ce qui dépend de WML / du CA protégé, en UN point rappelable : à l'ouverture, avant l'export
  // Excel, et quand ces fichiers arrivent APRÈS l'ouverture (v2-boot.js, fusionsProtegees). Sans lui,
  // une carte ouverte trop tôt gardait 0 CA et 2 223 faux clients jusqu'au clic « Excel ».
  // 21/09/2026 (lot 2) — des clients du CRM n'existent pas dans la base nationale (12/2024) : ils n'avaient
  // aucun point. Ils ont pourtant leurs coordonnées dans WML_OFFICINES → on leur ajoute une ligne, une seule
  // fois ; le réconciliateur commun pose ensuite palier et groupement comme pour les autres.
  function ajouterClientsSansPoint() {
    var W = window.WML_OFFICINES; if (!W || !W.length || !D || !D.p) return;
    // 06/11/2026 — une cliente jumelle (V2.JUMEAUX) a déjà sa ligne : celle de l'annuaire, que V2.reconcilePharma renomme
    var J = V2.JUMEAUX || {};
    var vu = {}; D.p.forEach(function (p) { var k = String(p[13] || '').replace(/[^0-9]/g, ''); if (k) { vu[k] = 1; if (J[k]) vu[J[k]] = 1; } });
    var iU = D.uga.indexOf(''); if (iU < 0) { D.uga.push(''); iU = D.uga.length - 1; }
    var iG = D.grp.indexOf('—'); if (iG < 0) { D.grp.push('—'); iG = D.grp.length - 1; }
    var iS = D.seg.indexOf('Client C'); if (iS < 0) { D.seg.push('Client C'); iS = D.seg.length - 1; }
    W.forEach(function (o) {
      var k = String((o && o.id) || '').replace(/[^0-9]/g, '');
      if (!k || vu[k] || typeof o.lat !== 'number' || typeof o.lng !== 'number' || (!o.lat && !o.lng)) return;
      vu[k] = 1;
      var row = [o.lat, o.lng, iU, iG, iS, 0, o.name || '', o.ville || '', String(o.cp || ''), o.tel || '', '', '', 0, o.id];
      row._wml = true; D.p.push(row);
    });
  }
  function recaler() {
    ajouterClientsSansPoint();
    reconcileWithWml();   // WML = vérité clients : corrige statut + groupement AVANT tout calcul de couleur
    buildCommMaps();      // portefeuilles réels + secteurs UGA pour le filtre Commercial
    computeColors();
    qDonneesChangees();
    // Valeurs des menus de la barre de filtres (calculées sur les données réellement présentes)
    COMMS = commNames().sort(function (a, b) { return a.localeCompare(b, 'fr', { sensitivity: 'base' }); });
    var _gu = {}; D.p.forEach(function (p) { var g = D.grp[p[3]]; if (g && g !== '—') _gu[g] = 1; });
    GRPS = Object.keys(_gu).sort(function (a, b) { return a.localeCompare(b, 'fr', { sensitivity: 'base' }); });
    var _du = {}; D.p.forEach(function (p) { var d = deptOf(p[8]); if (d) _du[d] = 1; });
    DEPTS = Object.keys(_du).sort();
    var _uu = {}; D.p.forEach(function (p) { var u = D.uga[p[2]]; if (u) _uu[u] = 1; });
    UGAS = Object.keys(_uu).sort(function (a, b) { return a.localeCompare(b, 'fr', { sensitivity: 'base' }); });
    var _cm = 0; D.p.forEach(function (p) { var c = caOf(p); if (c > _cm) _cm = c; });
    CA_HI = Math.max(10000, Math.ceil(_cm / 10000) * 10000);
    var _pm = 0; if (potById) for (var _pk in potById) if (potById[_pk] > _pm) _pm = potById[_pk];
    // Mesuré en vraie session le 21/09/2026 : le potentiel du CRM est une NOTE (1 à 8, 168 clients), pas des euros.
    POT_HI = _pm ? (_pm <= 100 ? Math.ceil(_pm) : Math.ceil(_pm / 10000) * 10000) : 0;   // 0 = pas (encore) arrivé → filtre masqué
  }
  V2.carteRecalage = function () {
    if (!D || !D.p || !map || !document.getElementById('carte-map')) return;   // carte fermée : le prochain boot() recalera
    recaler();
    var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml();
    if (V2.carteSecteur) V2.carteSecteur.donneesChangees();   // « Ma carte » : le secteur et ses chiffres se relisent sur les données arrivées
    applyFilters();
  };

  function boot(root) {
    D = window.PHARMA_FR;
    recaler();
    if (V2.carteSecteur) V2.carteSecteur.preparer(V2._carteApi);   // « Ma carte » : décide secteur ou France AVANT de dessiner la barre et la carte
    loadTour();
    try { var dp = JSON.parse(localStorage.getItem('jarvis_depot_v1') || 'null'); if (dp && dp.lat) depot = dp; } catch (e) {}
    root.querySelector('#carte-legend').innerHTML = legendHtml();
    renderFbRow(); renderFbChips();   // barre de filtres Direction 2
    // Nettoie une éventuelle carte précédente (évite l'accumulation d'instances Leaflet au fil des visites).
    if (map) { try { map.remove(); } catch (e) {} map = null; cluster = null; markers = null; }
    qLayer = null; qLayers = {}; qSel = null;
    map = window.L.map(root.querySelector('#carte-map'), { preferCanvas: true, zoomControl: true, attributionControl: true }).setView([46.6, 2.4], 6);
    try { map.attributionControl.setPrefix(false); } catch (e) {}
    // tolerance : la souris « attrape » un point jusqu'à 7 px autour (Will, 27/08 : « quand on passe
    // sur un point que ça affiche l'officine, comme sur Google Maps » — un point fait 4 à 5 px, il fallait viser au pixel).
    // CARTE-2 (26/11/2026) : au doigt (pointer:coarse), 16 px autour du point, soit une zone d'environ 43 px ; la souris garde ses 7 px.
    canvas = window.L.canvas({ padding: 0.5, tolerance: (window.matchMedia && window.matchMedia('(pointer:coarse)').matches) ? 16 : 7 });
    addBaseLayer();
    // Filet : quel que soit l'état du plugin de paquets, un clic à ≤ 10 px d'un point ouvre sa fiche.
    // (Le clic « officiel » du marqueur passe par openPop ; s'il a déjà ouvert la même fiche, ceci ne fait que la re-rendre.)
    map.on('click', function (e) {
      if (pickDepotMode || zonesOn || !markers || !markers.length || !e.containerPoint) return;
      var best = null, bd = Infinity;
      for (var k = 0; k < markers.length; k++) {
        var m = markers[k], ll = m.getLatLng && m.getLatLng(); if (!ll) continue;
        var d = map.latLngToContainerPoint(ll).distanceTo(e.containerPoint);
        if (d < bd) { bd = d; best = m; }
      }
      if (best && bd <= 10 && D.p[best._pi]) { V2.carteFiche(best._pi); garderVisible(best._pi); }
    });
    map.on('click', function (e) {
      if (!pickDepotMode) return;
      pickDepotMode = false; var mp = document.getElementById('carte-map'); if (mp) mp.style.cursor = '';
      depot = { n: 'Dépôt', lat: e.latlng.lat, lng: e.latlng.lng };
      try { localStorage.setItem('jarvis_depot_v1', JSON.stringify(depot)); } catch (er) {}
      drawTourLine(); if (document.getElementById('cn-tourpanel')) renderTourPanel();
      if (V2.toast) V2.toast('Dépôt défini');
    });
    // Garde route+conteneur : si on a déjà quitté « La carte » quand ce délai se déclenche
    // (navigation rapide), `map` pointe encore vers une instance Leaflet dont le conteneur
    // DOM a été retiré par le routeur — l'appeler faisait planter la console de l'écran
    // suivant avec « Map container not found » (constaté par le lot 0, cause non identifiée
    // alors). Même garde que le écouteur resize juste en dessous.
    setTimeout(function () { if (map && surCarte() && document.getElementById('carte-map')) { map.invalidateSize(); rebuild(); if (zonesOn) drawZones(); updateTourBar(); drawTourLine(); if (V2.carteSecteur) V2.carteSecteur.monter(); homeView(); } }, 60);
    setTimeout(function () { if (map && surCarte() && document.getElementById('carte-map')) map.invalidateSize(); }, 420);
    if (!V2._carteResize) { V2._carteResize = true; window.addEventListener('resize', function () { if (map && surCarte()) { map.invalidateSize(); renderFbRow(); } }); }
  }
  // Fond de carte. CARTO (light_all) exige une clé d'API depuis août 2026 : chaque
  // tuile affichait « API KEY REQUIRED » en travers de la France (constaté le 27/08/2026).
  // → Esri « Light Gray » (gratuit, sans clé, attribution obligatoire) : fond très calme,
  // les points ressortent. Filet : si 3 tuiles échouent, on bascule sur le Plan IGN de la
  // Géoplateforme (service public, sans clé — celui qui géocode déjà les adresses ici).
  function addBaseLayer() {
    var E = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Light_Gray_';
    var esriAttr = 'Fond : Esri, HERE, Garmin, © OpenStreetMap';
    var base = window.L.tileLayer(E + 'Base/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18, attribution: esriAttr }).addTo(map);
    var ref = window.L.tileLayer(E + 'Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 18 }).addTo(map);
    var fails = 0, swapped = false;
    base.on('tileerror', function () {
      if (swapped || ++fails < 3) return;
      swapped = true;
      try { map.removeLayer(base); map.removeLayer(ref); } catch (e) {}
      window.L.tileLayer('https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/png',
        { maxZoom: 18, attribution: 'Fond : IGN — Géoplateforme' }).addTo(map);
    });
  }
  // Vue d'ouverture : SES clients (le commercial connecté), pas la France entière.
  // Le profil porte un prénom (« Will », « Pauline G. ») ; PHARMA_FR indexe le même.
  // Le nom du commercial connecté tel que La carte le connaît (« Pauline G. » du profil = celui de PHARMA_FR) ; '' pour la direction.
  function monNomCommercial() {
    var me = (V2.user && V2.user.commercial) ? norm(String(V2.user.commercial)).replace(/\./g, '').trim() : '';
    var noms = commNames();
    // 03/12/2026 — Pauline S. voyait le secteur de Pauline G. : le prénom seul (« pauline ») désigne trois commerciales et la
    // première de la liste l'emportait. Nom exact d'abord ; le prénom seul ne sert que s'il n'y a qu'une personne qui le porte.
    var cle = function (n) { return norm(n || '').replace(/\./g, '').trim(); };
    if (!me) return '';
    for (var k = 0; k < noms.length; k++) if (cle(noms[k]) === me) return noms[k];
    var memes = noms.filter(function (n) { var c = cle(n); return c && c.split(' ')[0] === me.split(' ')[0]; });
    return memes.length === 1 ? memes[0] : '';
  }
  function homeView() {
    if (!map || !D) return;
    if (V2.carteSecteur && V2.carteSecteur.cadrer()) return;   // « Mon secteur » : la vue est cadrée sur le secteur
    var idx = monNomCommercial();
    if (!idx) return;   // direction / profil sans commercial : la France
    var pts = [];
    for (var i = 0; i < D.p.length; i++) { var p = D.p[i]; if (isClient(p) && commsOf(p).indexOf(idx) >= 0 && isFinite(p[0]) && isFinite(p[1]) && (p[0] || p[1])) pts.push([p[0], p[1]]); }
    if (pts.length < 3) return;
    try { map.fitBounds(pts, { padding: [40, 40], maxZoom: 10 }); } catch (e) {}
  }

  // ══ BARRE DE FILTRES « Direction 2 » ══════════════════════════════════
  // Un bouton par critère → petit menu de valeurs · pastilles retirables · compteur live.
  // Tout passe par les mêmes variables d'état + pass() : filtres 100 % cumulables.
  function caLabel() { if (!caMin && !caMax) return 'Tranche de CA'; return (caMin ? eurK(caMin) : '0') + ' – ' + (caMax ? eurK(caMax) : 'max'); }
  // Menus « liste » (choix par index → aucun échappement de guillemet dans le onclick)
  function fbMenuData(key) {
    if (key === 'statut') return { setter: 'carteType', cur: typeFocus, multi: false, search: false, opts: [['all', 'Toutes les officines'], ['clients', 'Clients'], ['prospects', 'Prospects']] };
    if (key === 'comm') return { setter: 'carteComm', cur: commFocus, multi: true, search: COMMS.length > 10, opts: [['', 'Tous les commerciaux']].concat(COMMS.map(function (c) { return [c, c]; })) };
    if (key === 'uga') return { setter: 'carteUga', cur: ugaFocus, multi: true, search: true, opts: [['', 'Toutes les UGA']].concat(UGAS.map(function (u) { return [u, u]; })) };
    if (key === 'grp') return { setter: 'carteGrp', cur: grpFocus, multi: true, search: true, opts: [['', 'Tous les groupements']].concat(GRPS.map(function (g) { return [g, g]; })) };
    if (key === 'dept') return { setter: 'carteDept', cur: deptFocus, multi: true, search: true, opts: [['', 'Tous les départements']].concat(DEPTS.map(function (d) { return [d, d + ' · ' + (DEPT_NAMES[d] || '')]; })) };
    return null;
  }
  function fbRenderMenuList() {
    var d = fbMenuData(fbOpen); if (!d) return '';
    var q = norm(fbFilter);
    var opts = d.opts.filter(function (o) { return !q || o[0] === '' || norm(o[1]).indexOf(q) >= 0; });
    fbMenuOpts = opts; fbMenuSetter = d.setter;
    return opts.map(function (o, i) {
      var on = d.multi ? (o[0] === '' ? d.cur.length === 0 : d.cur.indexOf(o[0]) >= 0) : (d.cur === o[0]);
      return '<button class="cn-fb-opt' + (on ? ' on' : '') + (o[0] === '' ? ' cn-fb-optall' : '') + '" onclick="V2.carteFbPickIdx(' + i + ')">' + esc(o[1]) + '</button>';
    }).join('') || '<div class="cn-fb-mempty">Aucun résultat</div>';
  }
  function fbMenuHtml(key) {
    if (key === 'ca') {
      return '<div class="cn-fb-ca">' +
        '<div class="cn-fb-ca-lbl" id="cn-ca-lbl">' + esc(caLabel()) + '</div>' +
        '<label class="cn-fb-ca-row"><span>Mini</span><input type="range" id="cn-ca-min" min="0" max="' + CA_HI + '" step="1000" value="' + caMin + '" oninput="V2.carteCARange(\'min\',this.value)"></label>' +
        '<label class="cn-fb-ca-row"><span>Maxi</span><input type="range" id="cn-ca-max" min="0" max="' + CA_HI + '" step="1000" value="' + (caMax || CA_HI) + '" oninput="V2.carteCARange(\'max\',this.value)"></label>' +
        '<button class="cn-fb-ca-clr" onclick="V2.carteFilterRemove(\'ca\')">Réinitialiser</button>' +
        '</div>';
    }
    if (key === 'pot') {
      return '<div class="cn-fb-ca">' +
        '<div class="cn-fb-ca-lbl" id="cn-pot-lbl">' + esc(potMin ? 'Potentiel ≥ ' + potLbl(potMin) : 'Tous les potentiels') + '</div>' +
        '<label class="cn-fb-ca-row"><span>Mini</span><input type="range" id="cn-pot-min" min="0" max="' + POT_HI + '" step="' + (POT_HI <= 100 ? 1 : 1000) + '" value="' + potMin + '" oninput="V2.cartePotMin(this.value)"></label>' +
        '<button class="cn-fb-ca-clr" onclick="V2.carteFilterRemove(\'pot\')">Réinitialiser</button>' +
        '</div>';
    }
    if (key === 'ville' || key === 'tit') {
      var cur = key === 'ville' ? villeFocus : titFocus, setter = key === 'ville' ? 'carteVille' : 'carteTit';
      var ph = key === 'ville' ? 'ex. Nantes' : 'ex. Dupont';
      return '<div class="cn-fb-txt"><input type="search" class="cn-fb-tin" autofocus placeholder="' + ph + '" value="' + esc(cur) + '" oninput="V2.' + setter + '(this.value)"></div>';
    }
    var d = fbMenuData(key); if (!d) return '';
    return (d.search ? '<div class="cn-fb-msearch"><input type="search" class="cn-fb-tin" autofocus placeholder="Filtrer…" value="' + esc(fbFilter) + '" oninput="V2.carteFbMenuFilter(this.value)"></div>' : '') +
      '<div class="cn-fb-mlist" id="cn-fbmlist">' + fbRenderMenuList() + '</div>';
  }
  function fbItem(key, label, active) {
    return '<div class="cn-fb-item">' +
      '<button id="cn-fbb-' + key + '" class="cn-fb-btn' + (active ? ' on' : '') + (fbOpen === key ? ' open' : '') + '" onclick="V2.carteFbToggle(\'' + key + '\')">' + esc(label) + '<i class="cn-fb-car">▾</i></button>' +
      (fbOpen === key ? '<div class="cn-fb-menu">' + fbMenuHtml(key) + '</div>' : '') +
      '</div>';
  }
  // ── LA CARTE (27/08/2026) : une ligne, trois choses ──
  // Tout | Clients | Prospects · Commercial · Groupement · « Plus de filtres ».
  // Le reste (département, UGA, tranche de CA, ville, titulaire, couleur des points,
  // bulles, zones, export) vit sous « Plus de filtres » : toujours là, jamais en travers.
  var fbMore = false;
  function fbSecondaryActive() { return !!(deptFocus.length || ugaFocus.length || caMin || caMax || potMin || repOnly || villeFocus || titFocus || zonesOn || displayMode !== 'points' || colorMode !== 'type'); }
  // 24/10/2026 — Pauline S. (Android) : au téléphone, le panneau ouvert écrasait la fiche de l'officine, et un
  // filtre posé l'empêchait de se refermer. Sur petit écran, les filtres actifs restent visibles en puces :
  // le panneau ne s'ouvre plus que sur demande, et la fiche le referme en s'ouvrant (V2.carteFiche).
  function fbEtroit() { return !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches); }
  function fbIsOpen() { return fbMore || (!fbEtroit() && fbSecondaryActive()); }
  function renderFbRow() {
    var el = document.getElementById('cn-fbrow'); if (!el) return;
    var narrow = window.matchMedia && window.matchMedia('(max-width:760px)').matches;
    var commItem = fbItem('comm', commFocus.length === 1 ? commFocus[0] : commFocus.length ? commFocus.length + ' commerciaux' : 'Commercial', commFocus.length > 0);
    var grpItem = fbItem('grp', grpFocus.length === 1 ? grpFocus[0] : grpFocus.length ? grpFocus.length + ' groupements' : 'Groupement', grpFocus.length > 0);
    var more = fbIsOpen();
    el.innerHTML = (V2.carteSecteur ? V2.carteSecteur.barreHtml() : '') +
      '<div class="cn-seg cn-statut" role="group" aria-label="Statut">' + typeBtn('all', 'Tout') + typeBtn('clients', 'Clients') + typeBtn('prospects', 'Prospects') + '</div>' +
      (narrow ? '' : commItem + grpItem) +
      '<button class="cn-fb-btn cn-fb-more' + (more || fbSecondaryActive() ? ' on' : '') + '" aria-expanded="' + (more ? 'true' : 'false') + '" onclick="V2.carteFbMore()">' + (narrow ? 'Filtres' : 'Plus de filtres') + '<i class="cn-fb-car">' + (more ? '▴' : '▾') + '</i></button>';
    // Les deux actions vivent sur la ligne de recherche (à droite) : elles ne bougent jamais,
    // et sur téléphone la ligne des filtres ne passe pas à la ligne.
    var acts = document.getElementById('cn-fbacts');
    if (acts) acts.innerHTML =
      '<button class="cn-fb-btn cn-fb-act" aria-label="Liste" onclick="V2.carteListOpen()">' + ICO('list', 14) + '<span>Liste</span></button>' +
      '<button class="cn-fb-btn cn-fb-act" title="Extraire les officines du filtre dans un fichier Excel" aria-label="Extraire en Excel" onclick="V2.carteExportXlsx()">' + ICO('download', 14) + '<span>Excel</span></button>' +
      '<button class="cn-fb-btn cn-fb-act cn-fb-tour" aria-label="' + tourNom() + '" onclick="V2.carteTourOpen()">' + ICO('pharma', 14) + '<span>Ma tournée</span><b id="cn-fb-tourn"' + (tour.length ? '' : ' style="display:none"') + '>' + tour.length + '</b></button>';
    var el2 = document.getElementById('cn-fbrow2'); if (!el2) return;
    el2.style.display = more ? '' : 'none';
    el2.innerHTML = !more ? '' :
      (narrow ? commItem + grpItem : '') +
      fbItem('dept', deptFocus.length === 1 ? 'Dépt ' + deptFocus[0] : deptFocus.length ? deptFocus.length + ' départements' : 'Département', deptFocus.length > 0) +
      fbItem('uga', ugaFocus.length === 1 ? 'UGA ' + ugaFocus[0] : ugaFocus.length ? ugaFocus.length + ' UGA' : 'UGA', ugaFocus.length > 0) +
      fbItem('ca', caLabel(), !!(caMin || caMax)) +
      (POT_HI ? fbItem('pot', potMin ? 'Potentiel ≥ ' + potLbl(potMin) : 'Potentiel', !!potMin) : '') +
      (hasReprises() ? '<button class="cn-fb-btn' + (repOnly ? ' on' : '') + '" onclick="V2.carteReprise()">' + (repOnly ? '✓ ' : '') + 'Reprise récente</button>' : '') +
      fbItem('ville', villeFocus ? 'Ville : ' + villeFocus : 'Ville', !!villeFocus) +
      fbItem('tit', titFocus ? 'Titulaire : ' + titFocus : 'Titulaire', !!titFocus) +
      '<span class="cn-fbsep" aria-hidden="true"></span>' +
      '<label class="cn-fb-lbl">Couleur <select class="cn-sel cn-fb-sel" onchange="V2.carteColor(this.value)">' +
        [['type', 'Client / Prospect'], ['suivi', 'Suivi des prospects'], ['comm', 'Commercial'], ['ca', 'Tranche de CA'], ['grp', 'Groupement'], ['uga', 'UGA']]
          .map(function (o) { return '<option value="' + o[0] + '"' + (colorMode === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select></label>' +
      '<div class="cn-disp">' + dispBtn('points', 'Points') + dispBtn('bulles', 'Bulles = CA') + '</div>' +
      '<button id="cn-zonebtn" class="cn-fb-btn' + (zonesOn ? ' on' : '') + '" onclick="V2.carteZones()">' + (zonesOn ? '✓ Zones par département' : 'Zones par département') + '</button>' +
      '<select id="cn-zonemetric" class="cn-sel cn-fb-sel" style="' + (zonesOn ? '' : 'display:none') + '" onchange="V2.carteZoneMetric(this.value)">' +
        [['part', 'Colorer : part de clients'], ['densite', 'Colorer : densité d\'officines'], ['tension', 'Colorer : zone sous-dotée (hab./officine)'], ['quartiers', 'Colorer : quartiers INSEE (hab./officine)'], ['potentiel', 'Colorer : potentiel (prospects)']]
          .map(function (o) { return '<option value="' + o[0] + '"' + (zoneMetric === o[0] ? ' selected' : '') + '>' + o[1] + '</option>'; }).join('') +
      '</select>' +
      '<select id="cn-zonerayon" class="cn-sel cn-fb-sel" aria-label="Rayon" style="' + (zonesOn && zoneMetric === 'quartiers' ? '' : 'display:none') + '" onchange="V2.carteZoneRayon(this.value)">' +
        [2, 5, 10].map(function (r) { return '<option value="' + r + '"' + (qRayon === r ? ' selected' : '') + '>Rayon : ' + r + ' km</option>'; }).join('') +
      '</select>' +
      '<button class="cn-fb-btn cn-fb-ghost" onclick="V2.carteExportKml()">' + ICO('download', 13) + '<span>Exporter vers Google My Maps</span></button>';
  }
  V2.carteFbMore = function () { fbMore = !fbIsOpen(); if (!fbMore) fbOpen = ''; renderFbRow(); };
  function renderFbChips(n) {
    var cel = document.getElementById('cn-fbcount');
    if (cel) { if (n == null) { n = 0; if (D) for (var i = 0; i < D.p.length; i++) if (pass(D.p[i])) n++; } cel.textContent = n.toLocaleString('fr') + ' officine' + (n > 1 ? 's' : ''); }
    var el = document.getElementById('cn-fbchips'); if (!el) return;
    var chips = []; fbChipRm = [];
    function ch(k, l) { chips.push('<span class="cn-fb-chip">' + esc(l) + '<button class="cn-fb-x" onclick="V2.carteFilterRemove(\'' + k + '\')" aria-label="Retirer le filtre">✕</button></span>'); }
    function chv(k, l, v) { var idx = fbChipRm.length; fbChipRm.push({ k: k, v: v }); chips.push('<span class="cn-fb-chip">' + esc(l) + '<button class="cn-fb-x" onclick="V2.carteFbChipRm(' + idx + ')" aria-label="Retirer">✕</button></span>'); }
    if (typeFocus === 'clients') ch('statut', 'Clients'); else if (typeFocus === 'prospects') ch('statut', 'Prospects');
    commFocus.forEach(function (v) { chv('comm', v, v); });
    ugaFocus.forEach(function (v) { chv('uga', 'UGA ' + v, v); });
    grpFocus.forEach(function (v) { chv('grp', v, v); });
    deptFocus.forEach(function (v) { chv('dept', 'Dépt ' + v + (DEPT_NAMES[v] ? ' · ' + DEPT_NAMES[v] : ''), v); });
    if (caMin || caMax) ch('ca', 'CA ' + caLabel());
    if (potMin) ch('pot', 'Potentiel ≥ ' + potLbl(potMin));
    if (repOnly) ch('rep', 'Reprise récente');
    if (villeFocus) ch('ville', 'Ville : ' + villeFocus);
    if (titFocus) ch('tit', 'Titulaire : ' + titFocus);
    if (searchTerm) ch('search', '« ' + searchTerm + ' »');
    el.innerHTML = chips.length ? (chips.join('') + '<button class="cn-fb-clear" onclick="V2.carteClearFilters()">Tout effacer</button>') : '';
  }
  function applyFilters() { rebuild(); renderFbRow(); renderListPanel(); }   // changement discret → re-render complet de la barre
  var _fbTO = null;
  function fbApplyLight() { if (_fbTO) clearTimeout(_fbTO); _fbTO = setTimeout(function () { rebuild(); renderListPanel(); }, 180); }   // texte/curseur → garde le focus, pas de re-render de la barre

  V2.carteFbToggle = function (key) { fbOpen = (fbOpen === key) ? '' : key; fbFilter = ''; renderFbRow(); };
  V2.carteFbPickIdx = function (i) {
    var o = fbMenuOpts[i]; if (!o) return;
    var setter = fbMenuSetter, multi = (fbOpen === 'comm' || fbOpen === 'uga' || fbOpen === 'grp' || fbOpen === 'dept');
    if (!multi) { fbOpen = ''; fbFilter = ''; }   // choix unique (statut) → ferme ; multi → reste ouvert pour cumuler
    if (V2[setter]) V2[setter](o[0]); else renderFbRow();
    if (multi) { var si = document.querySelector('.cn-fb-menu .cn-fb-msearch .cn-fb-tin'); if (si) { si.focus(); var vl = si.value.length; try { si.setSelectionRange(vl, vl); } catch (e) {} } }
  };
  V2.carteFbMenuFilter = function (v) { fbFilter = v || ''; var l = document.getElementById('cn-fbmlist'); if (l) l.innerHTML = fbRenderMenuList(); };
  V2.carteUga = function (v) { ugaFocus = fbToggleArr(ugaFocus, v); applyFilters(); };
  V2.carteVille = function (v) { villeFocus = v || ''; var b = document.getElementById('cn-fbb-ville'); if (b) b.classList.toggle('on', !!villeFocus); fbApplyLight(); };
  V2.carteTit = function (v) { titFocus = v || ''; var b = document.getElementById('cn-fbb-tit'); if (b) b.classList.toggle('on', !!titFocus); fbApplyLight(); };
  V2.carteCARange = function (which, val) {
    val = parseInt(val, 10) || 0;
    if (which === 'min') { caMin = val; if (caMax && caMin > caMax) caMax = caMin; }
    else { caMax = (val >= CA_HI) ? 0 : val; if (caMax && caMax < caMin) caMin = caMax; }
    var lbl = document.getElementById('cn-ca-lbl'); if (lbl) lbl.textContent = caLabel();
    var mn = document.getElementById('cn-ca-min'); if (mn && +mn.value !== caMin) mn.value = caMin;
    var mx = document.getElementById('cn-ca-max'); if (mx) { var mv = caMax || CA_HI; if (+mx.value !== mv) mx.value = mv; }
    var b = document.getElementById('cn-fbb-ca'); if (b) b.classList.toggle('on', !!(caMin || caMax));
    fbApplyLight();
  };
  V2.cartePotMin = function (val) {
    potMin = Math.max(0, Math.min(POT_HI, parseInt(val, 10) || 0));
    var lbl = document.getElementById('cn-pot-lbl'); if (lbl) lbl.textContent = potMin ? 'Potentiel ≥ ' + potLbl(potMin) : 'Tous les potentiels';
    var b = document.getElementById('cn-fbb-pot'); if (b) b.classList.toggle('on', !!potMin);
    fbApplyLight();
  };
  V2.carteReprise = function () { repOnly = !repOnly; applyFilters(); };
  V2.carteFilterRemove = function (key) {
    if (key === 'statut') typeFocus = 'all';
    else if (key === 'comm') commFocus = [];
    else if (key === 'uga') ugaFocus = [];
    else if (key === 'grp') grpFocus = [];
    else if (key === 'dept') deptFocus = [];
    else if (key === 'ca') { caMin = 0; caMax = 0; }
    else if (key === 'pot') potMin = 0;
    else if (key === 'rep') repOnly = false;
    else if (key === 'ville') villeFocus = '';
    else if (key === 'tit') titFocus = '';
    else if (key === 'search') { searchTerm = ''; var s = document.getElementById('cn-search'); if (s) s.value = ''; var s2 = document.getElementById('cn-search2'); if (s2) s2.value = ''; }
    applyFilters();
  };

  // « groupements », « copilote » et « sagitta » sont d'anciennes adresses qui affichent cette même carte :
  // tant que la garde ne connaissait que « carte », on y arrivait sur un fond sans aucun point (08/10/2026).
  function surCarte() { var n = V2.route && V2.route.name; return n === 'carte' || n === 'groupements' || n === 'copilote' || n === 'sagitta'; }

  function segBtn(k, lbl) { return '<button id="cb-' + k + '"' + (colorMode === k ? ' class="on"' : '') + ' onclick="V2.carteColor(\'' + k + '\')">' + lbl + '</button>'; }
  function typeBtn(k, lbl) { return '<button id="ct-' + k + '"' + (typeFocus === k ? ' class="on"' : '') + ' onclick="V2.carteType(\'' + k + '\')">' + lbl + '</button>'; }
  function dispBtn(k, lbl) { return '<button id="cd-' + k + '"' + (displayMode === k ? ' class="on"' : '') + ' onclick="V2.carteDisplay(\'' + k + '\')">' + lbl + '</button>'; }

  V2.pages.carte = {
    render: function (root) {
      injectCss();
      if (V2.carteSecteur && !document.getElementById('carte-map')) V2.carteSecteur.nouvelleOuverture();   // « Ma carte » : une vraie ouverture (pas un redessin de la même page) repart du secteur
      // ══ LA CARTE (27/08/2026, Will : « beaucoup plus simple, là c'est le bordel ») ══
      // Avant : barre de 8 filtres + colonne de réglages à gauche + liste de 19 671
      // officines à droite + deux boutons « Organisateur de tournée » + un bandeau.
      // Maintenant : UNE ligne (recherche · Tout/Clients/Prospects · Commercial ·
      // Groupement · Plus de filtres · Liste · Ma tournée) et la carte, plein cadre.
      // La légende flotte sur la carte ; la tournée se rappelle par une pastille.
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="cn-shell">' +
        '<div class="cn-fb" id="cn-fb">' +
          '<div class="cn-fbtop">' +
            '<h1 class="cn-h1">La carte</h1>' +
            '<label class="cn-searchwrap">' + ICO('search', 15, 2) +
              '<input id="cn-search" class="cn-search cn-fbsearch" type="search" placeholder="' + ((window.matchMedia && window.matchMedia('(max-width:640px)').matches) ? 'Nom, ville ou CP…' : 'Une pharmacie, une ville, un code postal…') + '" aria-label="Chercher une officine" oninput="V2.carteSearch(this.value)">' +
            '</label>' +
            '<span class="cn-fbcount" id="cn-fbcount">chargement…</span>' +
            '<span class="cn-fbacts" id="cn-fbacts"></span>' +
          '</div>' +
          '<div class="cn-fbrow" id="cn-fbrow"></div>' +
          '<div class="cn-fbrow cn-fbrow2" id="cn-fbrow2" style="display:none"></div>' +
          '<div class="cn-fbchips" id="cn-fbchips"></div>' +
        '</div>' +
        '<div class="cn-body"><div class="cn-maparea"><div id="carte-map"></div>' +
          '<div class="cn-legend" id="carte-legend"></div>' +
          '<div class="cn-tourbar" id="cn-tourbar"><b id="cn-tourbar-n">Ma tournée</b>' +
            '<button onclick="V2.carteTourOpen()">Voir</button>' +
            '<button class="cn-tourbar-gps" onclick="V2.carteTourItinerary()">Google Maps</button></div>' +
          '<div class="cn-load" id="carte-load"><div class="v2-spinner"></div><div>Chargement de la carte…</div></div>' +
        '</div></div>' +
        '</div>';
      // Fermer le menu ouvert au clic hors de la barre (une seule fois par session de page)
      if (!V2._fbDocClick) {
        V2._fbDocClick = true;
        document.addEventListener('click', function (e) {
          if (!fbOpen) return;
          if (e.target && e.target.closest && e.target.closest('.cn-fb-item')) return;
          fbOpen = ''; fbFilter = ''; renderFbRow();
        });
      }
      var load = document.getElementById('carte-load');
      ensureLeaflet(function (e) {
        if (e) { if (load) load.innerHTML = 'Carte indisponible (connexion requise).'; return; }
        ensureData(function (e2) {
          if (e2) { if (load) load.innerHTML = 'Données indisponibles.'; return; }
          if (load) load.style.display = 'none';
          boot(root);
        });
      });
    }
  };

  V2.carteColor = function (m) {
    colorMode = m;
    if (m === 'suivi') chargerSuivi();   // relu à chaque choix : un RDV pris ou une officine marquée entre-temps s'y voit
    ['comm', 'type', 'ca', 'uga', 'grp'].forEach(function (k) { var b = document.getElementById('cb-' + k); if (b) b.classList.toggle('on', k === m); });
    // Choisir une couleur n'a de sens qu'en mode Points : si on est en Bulles, on y revient pour que le clic ait un effet visible.
    if (displayMode !== 'points') { V2.carteDisplay('points'); return; }
    var lg = document.getElementById('carte-legend'); if (lg) lg.innerHTML = legendHtml(); recolor();
  };
  // Mode d'affichage : Points (marqueurs) · Bulles CA (taille = CA)
  V2.carteDisplay = function (m) {
    displayMode = m;
    ['points', 'bulles'].forEach(function (k) { var b = document.getElementById('cd-' + k); if (b) b.classList.toggle('on', k === m); });
    var lg = document.getElementById('carte-legend');
    if (lg) lg.innerHTML = (m === 'bulles') ? '<span class="cn-lg-note">Taille du point = chiffre d\'affaires</span>'
      : legendHtml();
    rebuild();
  };
  V2.carteType = function (t) { typeFocus = t || 'all'; applyFilters(); };
  V2.carteComm = function (v) { commFocus = fbToggleArr(commFocus, v); applyFilters(); };
  V2.carteGrp = function (v) { grpFocus = fbToggleArr(grpFocus, v); applyFilters(); };
  V2.carteDept = function (v) { deptFocus = fbToggleArr(deptFocus, v); applyFilters(); };
  V2.carteFbChipRm = function (idx) {
    var c = fbChipRm[idx]; if (!c) return;
    var arr = c.k === 'comm' ? commFocus : c.k === 'uga' ? ugaFocus : c.k === 'grp' ? grpFocus : c.k === 'dept' ? deptFocus : null;
    if (!arr) return;
    var i = arr.indexOf(c.v); if (i >= 0) arr.splice(i, 1);
    applyFilters();
  };
  var _searchTO = null;
  V2.carteSearch = function (v) {
    searchTerm = v || '';
    if (_searchTO) clearTimeout(_searchTO);
    _searchTO = setTimeout(function () { rebuild(); renderFbRow(); renderListPanel(); }, 220);
  };
  // ── LISTE-DONNÉES : voir précisément noms + infos, filtrable, cliquable ──
  function filtered() { var out = []; if (!D) return out; for (var i = 0; i < D.p.length; i++) if (pass(D.p[i])) out.push(i); return out; }
  V2.carteListOpen = function () {
    listShown = LIST_STEP;
    if (!document.getElementById('cn-listpanel')) {
      var el = document.createElement('div'); el.id = 'cn-listpanel'; el.className = 'cn-panel';
      el.onclick = function (e) { if (e.target === el) V2.carteListClose(); };
      document.body.appendChild(el);
    }
    renderListPanel();
  };
  V2.carteListClose = function () { var el = document.getElementById('cn-listpanel'); if (el) el.remove(); };
  // 26/10/2026 (Will) : ouvrir une officine depuis la Liste centre et zoome la carte sur elle — avant, la vue ne bougeait
  // pas (Perpignan ouverte, carte restée sur le nord). Centrée dans la partie VISIBLE, pas sous la fiche : à gauche du
  // volet sur ordinateur, au-dessus du tiroir sur téléphone (fitBounds + paddingBottomRight, prévu par Leaflet pour ça).
  V2.carteLocate = function (i) {
    var p = D && D.p[i]; if (!p) return;
    V2.carteFiche(i);   // ferme la Liste et pose la fiche : sa place est connue avant de centrer
    setTimeout(function () { if (map) centrerVisible(p, 15); }, 0);   // après le invalidateSize de carteFiche (téléphone : les filtres se replient)
  };
  // zoom : 15 depuis la Liste ; zoom courant après un changement de cran de la fiche (téléphone).
  function centrerVisible(p, zoom) {
    map.invalidateSize({ pan: false });   // la pastille de recherche réduit la carte sans la prévenir : centre décalé de 16 px mesuré
    var c = map.getContainer().getBoundingClientRect(), f = document.getElementById('cn-fiche'), r = f && f.getBoundingClientRect();
    var bas = !!(r && r.width && r.left <= c.left + 1 && r.top > c.top);
    var gauche = !!(r && r.width && !bas && (r.left - c.left) < (c.right - r.right));   // « Ma carte » : la fiche est posée à GAUCHE, à la place du panneau du secteur
    var droite = !!(r && r.width && !bas && !gauche && r.left > c.left);
    map.fitBounds(window.L.latLngBounds([[p[0], p[1]], [p[0], p[1]]]), { maxZoom: zoom, animate: true,
      paddingTopLeft: [gauche ? r.right - c.left : 0, 0],
      paddingBottomRight: [droite ? c.right - r.left : 0, bas ? c.bottom - r.top : 0] });
  }
  // 27/10/2026 (Will) : au téléphone, la fiche s'ouvre à MI-HAUTEUR (avant 88 % : 76 px de carte au-dessus) et se tire au
  // doigt par son en-tête — vers le haut : 88 % ; vers le bas : bandeau (nom + ✕, toute la carte visible, l'officine reste
  // choisie). Un appui sur l'en-tête change de cran (bandeau → mi-hauteur → haut → mi-hauteur). Après chaque cran, le point
  // est recentré dans la partie visible, au zoom courant.
  var CRANS = ['bas', 'mi', 'haut'];
  function cranDe(el) { for (var k = 0; k < CRANS.length; k++) if (el.classList.contains('cn-cran-' + CRANS[k])) return CRANS[k]; return 'mi'; }
  function poserCran(el, c) { CRANS.forEach(function (k) { el.classList.toggle('cn-cran-' + k, k === c); }); }
  function apresCran() { setTimeout(function () { if (map && ficheIdx != null && D && D.p[ficheIdx] && document.getElementById('cn-fiche')) centrerVisible(D.p[ficheIdx], map.getZoom()); }, 300); }   // fin de la transition (.26 s)
  function tirerFiche(el) {
    var g = null;
    el.addEventListener('pointerdown', function (e) {
      if (!fbEtroit() || g || !e.target.closest || !e.target.closest('.cn-phead') || e.target.closest('button,a')) return;
      g = { id: e.pointerId, y0: e.clientY, h0: el.getBoundingClientRect().height, hh: el.parentNode.getBoundingClientRect().height, y: e.clientY, t: e.timeStamp, v: 0, bouge: false };
      try { el.setPointerCapture(e.pointerId); } catch (er) {}
      if (e.pointerType === 'mouse') e.preventDefault();   // à la souris, tirer sélectionnait le texte de la fiche et la carte (WebKit, 27/10)
    });
    el.addEventListener('selectstart', function (e) { if (g) e.preventDefault(); });
    el.addEventListener('pointermove', function (e) {
      if (!g || e.pointerId !== g.id) return;
      if (!g.bouge && Math.abs(e.clientY - g.y0) < 6) return;
      if (!g.bouge) { g.bouge = true; el.classList.add('cn-tire'); }
      if (e.timeStamp > g.t) g.v = (g.y - e.clientY) / (e.timeStamp - g.t);   // px/ms, > 0 vers le haut
      g.y = e.clientY; g.t = e.timeStamp;
      var ph = el.querySelector('.cn-phead'), mini = ph ? ph.offsetHeight : 76;
      el.style.height = Math.max(mini, Math.min(g.hh * 0.88, g.h0 + g.y0 - e.clientY)) + 'px';
    });
    function lacher(e) {
      if (!g || e.pointerId !== g.id) return;
      var c = cranDe(el);
      if (!g.bouge) c = e.type === 'pointerup' ? (c === 'mi' ? 'haut' : 'mi') : c;   // appui simple
      else {
        var ph = el.querySelector('.cn-phead'), vise = el.getBoundingClientRect().height + g.v * 180, best = Infinity;
        [['bas', ph ? ph.offsetHeight : 76], ['mi', g.hh * 0.5], ['haut', g.hh * 0.88]].forEach(function (x) { var d = Math.abs(x[1] - vise); if (d < best) { best = d; c = x[0]; } });
      }
      g = null;
      el.classList.remove('cn-tire'); el.style.height = '';
      poserCran(el, c); apresCran();
    }
    el.addEventListener('pointerup', lacher);
    el.addEventListener('pointercancel', lacher);
  }
  // Clic sur un point (téléphone) : si la fiche à mi-hauteur le recouvre, la carte glisse pour le montrer au-dessus.
  function garderVisible(i) {
    if (!fbEtroit()) return;
    setTimeout(function () {
      var f = document.getElementById('cn-fiche'), p = D && D.p[i]; if (!map || !f || !p || ficheIdx !== i && ficheIdx != null) return;
      var c = map.getContainer().getBoundingClientRect(), y = map.latLngToContainerPoint([p[0], p[1]]).y;
      if (y > f.getBoundingClientRect().top - c.top - 24) centrerVisible(p, map.getZoom());
    }, 120);
  }
  function statusLabel(p) { return segOf(p) || '—'; }
  // ── Cœur partagé : calcule la liste filtrée + triée (utilisé par le dock ET la modale) ──
  function listComputed() {
    var ids = filtered(), total = ids.length;
    if (listSort === 'ca') ids.sort(function (a, b) { return caOf(D.p[b]) - caOf(D.p[a]); });
    else ids.sort(function (a, b) {   // par nom, mais les officines sans nom en base passent à la fin
      var na = norm(D.p[a][6] || ''), nb = norm(D.p[b][6] || '');
      if (!na !== !nb) return na ? -1 : 1;
      return na < nb ? -1 : (na > nb ? 1 : 0);
    });
    if (listShown > total) listShown = Math.max(LIST_STEP, total);
    var shown = ids.slice(0, listShown), remaining = total - shown.length;
    var rows = shown.map(function (i) {
      var p = D.p[i], cl = isClient(p), pr = D.seg[p[4]] === 'Prospect', inT = tourPos(keyOf(p)) >= 0;
      var comm = commLbl(p);
      return '<div class="cn-lrow">' +
        '<div class="cn-lmain" onclick="V2.carteLocate(' + i + ')">' +
          '<b>' + esc(p[6] || p[10] || ('Pharmacie' + (p[7] ? ' · ' + p[7] : ''))) + '</b>' +
          '<span class="cn-lsub">' + esc(p[7]) + (p[8] ? ' · ' + esc(p[8]) : '') + (p[10] && p[6] ? ' · ' + esc(p[10]) : '') + '</span>' +
          '<span class="cn-ltags">' +
            '<span class="cn-tag ' + (cl ? 'cl' : (pr ? 'pr' : '')) + '">' + esc(statusLabel(p)) + '</span>' +
            (caOf(p) > 0 ? '<span class="cn-tag ca">CA ' + eurK(caOf(p)) + '</span>' : '') +
            (comm ? '<span class="cn-tag co">' + esc(comm) + '</span>' : '') +
            (D.grp[p[3]] && D.grp[p[3]] !== '—' ? '<span class="cn-tag">' + esc(D.grp[p[3]]) + '</span>' : '') +
            (p[9] ? '<span class="cn-tag">' + esc(p[9]) + '</span>' : '') +
          '</span>' +
        '</div>' +
        '<button class="cn-lloc" onclick="V2.carteLocate(' + i + ')" title="Voir sur la carte">◎</button>' +
        '<button class="cn-ladd' + (inT ? ' in' : '') + '" onclick="V2.carteTour(' + i + ');V2.carteListRefreshRow(' + i + ')" title="Tournée">' + (inT ? '✓' : '+') + '</button>' +
      '</div>';
    }).join('') || '<div class="cn-tempty">Aucune pharmacie ne correspond.<br>Changez les filtres ou la recherche.</div>';
    var more = remaining > 0 ? '<button class="cn-listmore" onclick="V2.carteListMore()">Afficher plus (' + remaining.toLocaleString('fr') + ' restantes)</button>' : '';
    return { total: total, shown: shown, remaining: remaining, rows: rows, more: more };
  }
  function sortSegHtml() {
    return '<span class="cn-sortlbl">Trier :</span><div class="cn-seg cn-sortseg"><button' + (listSort === 'nom' ? ' class="on"' : '') + ' onclick="V2.carteListSort(\'nom\')">Nom</button><button' + (listSort === 'ca' ? ' class="on"' : '') + ' onclick="V2.carteListSort(\'ca\')">CA</button></div>';
  }
  V2.carteClearFilters = function () {
    typeFocus = 'all'; commFocus = []; grpFocus = []; deptFocus = []; searchTerm = '';
    ugaFocus = []; caMin = 0; caMax = 0; potMin = 0; repOnly = false; villeFocus = ''; titFocus = ''; fbOpen = ''; fbFilter = '';
    ['cn-search', 'cn-search2'].forEach(function (id) { var e = document.getElementById(id); if (e) e.value = ''; });
    applyFilters();
  };
  function renderListPanel() {
    var el = document.getElementById('cn-listpanel'); if (!el) return;
    var c = listComputed();
    el.innerHTML = '<div class="cn-pdialog cn-listdlg" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>Liste des pharmacies</b><small>' + c.total.toLocaleString('fr') + ' pharmacie' + (c.total > 1 ? 's' : '') + (c.remaining > 0 ? ' · ' + c.shown.length.toLocaleString('fr') + ' affichées' : '') + '</small></div>' +
        '<button class="cn-px" onclick="V2.carteListClose()">✕</button></div>' +
      '<div class="cn-prosbar"><input id="cn-search2" type="search" class="cn-search" style="flex:1" placeholder="Rechercher un nom, une ville, un CP…" value="' + esc(searchTerm) + '" oninput="V2.carteSearch(this.value);document.getElementById(\'cn-search\')&&(document.getElementById(\'cn-search\').value=this.value)">' +
        sortSegHtml() + '</div>' +
      '<div class="cn-plist">' + c.rows + c.more + '</div></div>';
  }
  function renderLists() { renderListPanel(); }   // (no-op si la modale liste est fermée)
  V2.carteListSort = function (s) { listSort = s; renderLists(); };
  V2.carteListMore = function () {
    var el = document.getElementById('cn-listpanel'), sc = el && el.querySelector('.cn-plist');
    var y = sc ? sc.scrollTop : 0;
    listShown += LIST_STEP; renderLists();
    var sc2 = el && el.querySelector('.cn-plist'); if (sc2) sc2.scrollTop = y;   // garder la position de lecture
  };
  V2.carteListRefreshRow = function () { renderLists(); };

  // ── FICHE OFFICINE : détail complet (CA mensuel, top produits, potentiel) ──
  var DETAIL = null;
  function ensureDetail(cb) {
    if (DETAIL) { cb(); return; }
    if (window.CARTE_DETAIL) { DETAIL = window.CARTE_DETAIL; cb(); return; }
    V2.chargerScriptProtege('carte-detail.js', function () {});   // protégé depuis le 10/09/2026
    var t0 = Date.now(), iv = setInterval(function () {
      if (window.CARTE_DETAIL) { clearInterval(iv); DETAIL = window.CARTE_DETAIL; cb(); }
      else if (Date.now() - t0 > 12000) { clearInterval(iv); cb(); }
    }, 120);
  }
  V2.carteFiche = function (i) {
    if (!D || !D.p[i]) return;
    // ⚠️ Bug du 27/08/2026 (Will : « le clic sur une pharmacie ne fonctionne pas ») : depuis la
    // « Liste », la fiche s'ouvrait DERRIÈRE le panneau de liste (z 3000) — invisible. Une fiche
    // ancrée à la carte n'a de sens que carte visible : on ferme la liste avant de l'ouvrir.
    V2.carteListClose();
    if (V2.carteSecteur) V2.carteSecteur.avantFiche();   // « Ma carte » : la fiche remplace le panneau du secteur
    if (fbEtroit() && (fbMore || fbOpen)) { fbMore = false; fbOpen = ''; renderFbRow(); if (map) setTimeout(function () { if (map) map.invalidateSize(); }, 0); }   // 24/10/2026 : la fiche prend la place des filtres
    if (!document.getElementById('cn-fiche')) {
      // Fiche ANCRÉE à la carte (volet à droite sur ordinateur, tiroir bas sur téléphone) :
      // la carte reste visible et cliquable, un autre point remplace simplement la fiche.
      var host = document.querySelector('.cn-maparea');
      var el = document.createElement('div'); el.id = 'cn-fiche'; el.className = host ? 'cn-fiche cn-cran-mi' : 'cn-panel';
      if (!host) el.onclick = function (e) { if (e.target === el) V2.carteFicheClose(); };
      else tirerFiche(el);
      (host || document.body).appendChild(el);
    } else if (ficheIdx !== i) poserCran(document.getElementById('cn-fiche'), 'mi');   // autre officine : retour à mi-hauteur (même officine re-rendue : cran gardé)
    document.getElementById('cn-fiche').innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()"><div class="cn-tempty">Chargement de la fiche…</div></div>';
    // La base clients (portable, interlocuteur, logiciel, livraison) est protégée et peut arriver après : on l'attend.
    // officinesinfos (public, FINESS) complète adresse/SIREN pour les PROSPECTS aussi.
    var pr = V2.loadFiles ? V2.loadFiles(['clientsactifs', 'officinesinfos']) : null, fin = function () { ensureDetail(function () { renderFiche(i); }); };
    if (pr && pr.then) pr.then(fin, fin); else fin();
  };
  V2.carteFicheClose = function () { ficheIdx = null; var el = document.getElementById('cn-fiche'); if (el) el.remove(); if (V2.carteSecteur) V2.carteSecteur.apresFermetureFiche(); };
  // Libellés des mois RÉELLEMENT couverts par les exports (WML_MOIS, écrit par le
  // générateur). Écrits en dur, un mois ajouté à la base sortait une barre sans étiquette.
  var _MAB = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
  function moisLbls() {
    var m = window.WML_MOIS || [];
    var deuxAns = m.length && m[0].split('-')[0] !== m[m.length - 1].split('-')[0];   // 14/10/2026 : 2026 ET 2027 → l'année suit chaque mois
    return m.length ? m.map(function (ym) { return _MAB[+ym.split('-')[1] - 1] + (deuxAns ? ' ' + ym.split('-')[0] : ''); })
                    : ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin'];
  }
  var ficheIdx = null;
  // 26/10/2026 — appelé par v2-probable.js quand l'estimation « probable » arrive : sur La carte on ne redessine PAS la
  // page (la fiche ouverte se refermait ~2 s après), on rafraîchit seulement la fiche. true = cas géré, pas de V2.render().
  V2.carteFicheMaj = function () {
    if (!surCarte() || !map || !document.getElementById('carte-map')) return false;
    var el = document.getElementById('cn-fiche');
    if (el && ficheIdx != null && D && D.p[ficheIdx]) { var sc = el.querySelector('.cn-plist'), y = sc ? sc.scrollTop : 0; renderFiche(ficheIdx); sc = el.querySelector('.cn-plist'); if (sc) sc.scrollTop = y; }
    return true;
  };
  function renderFiche(i) {
    var el = document.getElementById('cn-fiche'); if (!el) return;
    ficheIdx = i;
    var FMO = moisLbls();
    var p = D.p[i], det = (DETAIL && p[13] && voitCa(p)) ? DETAIL[p[13]] : null;
    var caCache = !voitCa(p) && isClient(p);   // cliente d'un collègue : aucun chiffre
    var comm = commLbl(p), inT = inTour(i);
    var inWml = !!(p[13] && (V2.pharmacies || []).some(function (x) { return String(x.id) === String(p[13]); }));   // une de tes 630 officines → lien fiche complète
    var spark = '';
    if (det && det.m) { var mx = Math.max.apply(null, det.m.concat([1])); spark = '<div class="cn-fspark">' + det.m.map(function (v, j) { var h = Math.round((v / mx) * 46) + 2; return '<div class="cn-fbar" title="' + FMO[j] + ' : ' + eurK(v) + '"><i style="height:' + h + 'px"></i><span>' + FMO[j].split(' ')[0] + '</span></div>'; }).join('') + '</div>'; }
    var top = (det && det.top && det.top.length) ? '<div class="cn-fsec"><h4>Top produits (CA)</h4>' + det.top.map(function (t) { return '<div class="cn-ftrow"><span>' + esc(t[0]) + '</span><b>' + eurK(t[1]) + '</b></div>'; }).join('') + '</div>' : '';
    var q = encodeURIComponent((p[6] || '') + ' ' + (p[7] || '') + ' ' + (p[8] || ''));
    // Lot 2 — mêmes coordonnées que la fiche officine (V2.rdvInfo), plus ce que la base clients sait de l'officine.
    var co = coordOf(p, true), inf = co.info || {}, lignes = [];
    if (inf.contact && inf.contact !== p[10]) lignes.push(['Interlocuteur', inf.contact + (inf.fonction ? ' · ' + inf.fonction : '')]);
    if (inf.portable) lignes.push(['Portable', inf.portable]);
    if (inf.logiciel) lignes.push(['Logiciel', inf.logiciel]);
    if (inf.livraison) lignes.push(['Livraison', inf.livraison]);
    // 23/09/2026 — adresse, grossiste principal, SIREN : lus directement dans la base
    // clients (pas dans V2.rdvInfo). Jamais l'encours ni une condition commerciale.
    var caB = (p[13] && (window.CLIENTS_ACTIFS || {}).d) ? window.CLIENTS_ACTIFS.d[String(p[13])] : null;
    // Officine PROSPECT (pas de caB) ou trou dans la base clients : FINESS du jour (public).
    var oi = (p[13] && window.OFFICINES_INFOS) ? (window.OFFICINES_INFOS[String(p[13])] || (p._ann && window.OFFICINES_INFOS[p._ann]) || null) : null;   // jumelle : rangées sous l'ancien code
    var adrCaB = caB && caB[11] ? caB[11] + (caB[12] || caB[13] ? ' · ' + [caB[12], caB[13]].filter(function (x) { return x; }).join(' ') : '') : '';
    var adrOi = oi && oi[0] ? oi[0] + ((p[7] || p[8]) ? ' · ' + [p[8], p[7]].filter(function (x) { return x; }).join(' ') : '') : '';
    if (adrCaB || adrOi) lignes.push(['Adresse', adrCaB || adrOi]);
    var grosCa = caB ? (V2.normFournisseur ? V2.normFournisseur(caB[18]) : caB[18]) : '';   // même libellé que la fiche
    if (grosCa) lignes.push(['Grossiste principal', grosCa]);
    var siren = (caB && caB[14]) || (oi && oi[3]) || '';
    if (siren) lignes.push(['SIREN', siren]);
    // 23/09/2026 — annuaire des entreprises : dirigeants déclarés, société cessée (reprise ou fermeture à vérifier).
    if (oi && oi[5] && oi[6] !== 'C' && !(p[10] && String(oi[5]).toUpperCase().indexOf(String(p[10]).toUpperCase().split(/\s+/).pop()) >= 0)) lignes.push(['Dirigeant(s) déclaré(s)', oi[5]]);
    if (oi && oi[6] === 'C') {   // même règle que la fiche (v2-pharma.js, cessation) : cliente ou réouverture FINESS = reprise probable
      var repr = isClient(p) || (oi[4] && oi[7] && (new Date(oi[4]) - new Date(oi[7])) / 864e5 > -62);
      lignes.push(['Société', 'cessée' + (oi[7] ? ' le ' + oi[7].split('-').reverse().join('/') : '') + (repr ? ' — reprise probable' : ' — reprise ou fermeture à vérifier')]);
    }
    var equip = lignes.length ? '<div class="cn-fsec"><h4>Interlocuteur et équipement</h4>' + lignes.map(function (l) {
      var v = (l[0] === 'SIREN') ? '<a href="https://annuaire-entreprises.data.gouv.fr/entreprise/' + esc(l[1]) + '" target="_blank" rel="noopener">' + esc(l[1]) + '</a>' : esc(l[1]);
      return '<div class="cn-ftrow"><span>' + esc(l[0]) + '</span><b>' + v + '</b></div>';
    }).join('') + '</div>' : '';
    // 23/09/2026 — demande Will : grossiste/génériqueur estimés d'après le groupement
    // quand ni la base clients ni une saisie de l'équipe ne les connaît (jamais devant
    // une donnée connue — caB[18]/caB[10] ci-dessus — ni écrit en base).
    var probable = (p[13] && V2.probableParGroupement) ? V2.probableParGroupement(p[13]) : null;
    var probEquip = (probable && (probable.grossiste || probable.generiqueur)) ?
      '<div class="cn-fsec"><h4>Estimation probable</h4>' +
        (probable.grossiste ? '<div class="cn-ftrow cn-ftrow-probable"><span>Grossiste probable</span><b>' + esc(V2.probableTexte(probable.grossiste, probable.groupement)) + '</b></div>' : '') +
        (probable.generiqueur ? '<div class="cn-ftrow cn-ftrow-probable"><span>Génériqueur probable</span><b>' + esc(V2.probableTexte(probable.generiqueur, probable.groupement)) + '</b></div>' : '') +
      '</div>' : '';
    el.innerHTML = '<div class="cn-pdialog" onclick="event.stopPropagation()">' +
      '<div class="cn-phead"><div><b>' + esc(p[6] || 'Pharmacie') + '</b>' + (p[10] ? '<small>' + esc(p[10]) + '</small>' : '') + '</div><button class="cn-px" onclick="V2.carteFicheClose()">✕</button></div>' +
      '<div class="cn-plist" style="padding:0">' +
        '<div class="cn-pop-a" style="padding:12px 16px 0">' + esc(p[7]) + (p[8] ? ' · ' + esc(p[8]) : '') + '</div>' +
        '<div class="cn-pop-tags" style="padding:8px 16px">' +
          '<span class="cn-tag ' + (isClient(p) ? 'cl' : (isProspect(p) ? 'pr' : '')) + '">' + esc(segOf(p)) + '</span>' +
          (window.REPRISES && REPRISES[String(p[13])] ? '<span class="cn-tag" style="background:#FFF1DB;color:#8a4b00;border:1px solid #F0C98A">🔄 Reprise</span>' : '') +
          (comm ? '<span class="cn-tag co">' + esc(comm) + '</span>' : '') +
          '<span class="cn-tag">UGA ' + esc(D.uga[p[2]] || '—') + '</span>' +
          (D.grp[p[3]] && D.grp[p[3]] !== '—' ? '<span class="cn-tag">' + esc(D.grp[p[3]]) + '</span>' : '') +
          (p[13] ? '<span class="cn-tag" title="Identifiant officine">n° ' + esc(String(p[13])) + '</span>' : '') +
        '</div>' +
        (caCache ? '<div class="cn-tempty" style="padding:18px 16px">Chiffres de vente réservés au commercial de cette officine.</div>' :
        '<div class="cn-fkpis">' +
          '<div class="cn-fkpi"><b>' + eurK(caOf(p)) + '</b><span>CA (' + FMO.length + ' mois)</span></div>' +
          (det ? '<div class="cn-fkpi"><b>' + (det.np || 0) + '</b><span>références</span></div>' : '') +
          (det && det.pot ? '<div class="cn-fkpi"><b>' + (det.pot <= 100 ? esc(String(det.pot)) : eurK(det.pot)) + '</b><span>potentiel</span></div>' : '') +
        '</div>' +
        (spark ? '<div class="cn-fsec"><h4>CA par mois</h4>' + spark + '</div>' : (caOf(p) ? '' : '<div class="cn-tempty" style="padding:18px 16px">Pas encore de ventes réseau pour cette officine.</div>'))) +
        top +
        ((co.tel || co.email) ? '<div class="cn-pop-contact" style="padding:10px 16px 14px">' + (co.tel ? '<a href="tel:' + esc(String(co.tel).replace(/[^0-9+]/g, '')) + '">' + esc(co.tel) + '</a>' : '') + (co.email ? '<a href="mailto:' + esc(co.email) + '">' + esc(co.email) + '</a>' : '') + '</div>' : '') +
        equip +
        probEquip +
        '<div id="cn-fsuivi"></div>' +
        // Infos client ÉDITABLES + notes — même id (p[13]) que l'onglet Pharmacies → même fiche, même sauvegarde
        (p[13] ? '<div class="cn-fedit">' + (V2.profil && V2.profil.coordSection ? V2.profil.coordSection(p[13], {}, ['relance_date'], 'Relance') : '') + (V2.profil ? V2.profil.section('client', p[13]) : '') + (V2.notes ? V2.notes.section('client', p[13]) : '') + '</div>' : '') +
      '</div>' +
      // Actions : la fiche CRM complète d'abord (quand l'officine est dans tes clients), la tournée, l'itinéraire.
      '<div class="cn-pacts">' +
        (inWml ? '<button class="v2-btn v2-btn-primary cn-pact-full" onclick="V2.carteFicheClose();V2.go(\'pharma\',\'' + esc(String(p[13])) + '\')">' + ICO('pharma', 15) + 'Ouvrir la fiche complète</button>' : '') +
        '<button class="v2-btn ' + (inT ? 'v2-btn-ghost' : (inWml ? 'v2-btn-ghost' : 'v2-btn-primary')) + '" onclick="V2.carteTour(' + i + ');V2.carteFiche(' + i + ')">' + (inT ? '✓ Dans ma tournée' : '+ Ajouter à ma tournée') + '</button>' +
        '<a class="v2-btn v2-btn-ghost" href="https://www.google.com/maps/dir/?api=1&destination=' + q + '" target="_blank" rel="noopener">Itinéraire</a>' +
      '</div></div>';
    var ph = el.querySelector('.cn-phead'); if (ph && ph.offsetHeight) el.style.setProperty('--cn-bandeau', ph.offsetHeight + 'px');   // cran « bandeau » = en-tête seul
    if (V2.carteSecteur) V2.carteSecteur.apresFiche(i);   // « Ma carte » : bouton « Étude de zone » quand l'officine a une étude
    if (V2.profil) V2.profil.hydrate();   // charge/sauve les infos officine (Supabase profils), comme l'onglet Pharmacies
    if (V2.notes) V2.notes.hydrate();
    // Suivi : dernière visite (3 sources réunies par V2.rdvVuLe) et prochain rendez-vous — lus à l'ouverture de la fiche.
    if (p[13] && V2.rdvVuCharger) {
      var pid = String(p[13]), fr = function (d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; };
      var pProch = V2.rdvProchainDe ? V2.rdvProchainDe(pid) : null;
      Promise.all([V2.rdvVuCharger(), pProch]).then(function (r) {
        var box = document.getElementById('cn-fsuivi'); if (!box || !D.p[i] || String(D.p[i][13]) !== pid) return;
        var vu = V2.rdvVuLe ? V2.rdvVuLe(pid) : null, pr = r[1], l = [];
        if (vu) l.push(['Dernière visite', fr(vu)]);
        if (pr && pr.date) l.push(['Prochain rendez-vous', fr(pr.date) + (pr.heure ? ' à ' + String(pr.heure).slice(0, 5).replace(':', ' h ') : '')]);
        if (l.length) box.innerHTML = '<div class="cn-fsec"><h4>Suivi</h4>' + l.map(function (x) { return '<div class="cn-ftrow"><span>' + esc(x[0]) + '</span><b>' + esc(x[1]) + '</b></div>'; }).join('') + '</div>';
      }, function () {});
    }
  }
  // ── 26/11/2026 · « Ma carte » : la petite interface que v2-carte-secteur.js lit (jamais l'inverse : ce fichier ne dépend de lui que par des gardes `if (V2.carteSecteur)`).
  // Tout est lu en direct (la carte et les données sont recréées à chaque ouverture) : aucune valeur n'est copiée ici.
  function nomsAvecSecteur() {
    var o = {}; if (commByUga) Object.keys(commByUga).forEach(function (u) { (commByUga[u] || []).forEach(function (c) { if (c) o[c] = 1; }); });
    return Object.keys(o).sort(function (a, b) { return a.localeCompare(b, 'fr', { sensitivity: 'base' }); });
  }
  V2._carteApi = {
    CB: CB,
    donnees: function () { return D; }, carte: function () { return map; },
    commsOf: function (p) { return commsOf(p); }, isClient: function (p) { return isClient(p); }, segOf: function (p) { return segOf(p); },
    caOf: function (p) { return caOf(p); }, voitCa: function (p) { return voitCa(p); },
    monNom: monNomCommercial, nomsAvecSecteur: nomsAvecSecteur,
    detail: ensureDetail, detailPret: function () { return DETAIL; }, moisLbls: moisLbls,
    ficheIdx: function () { return ficheIdx; }, ouvrirFiche: function (i) { V2.carteFiche(i); },
    centrer: function (i, zoom) { var p = D && D.p[i]; if (map && p) centrerVisible(p, zoom || 15); },
    poserFiltre: function (fn) { secteurPass = fn || null; },
    rafraichir: function () { applyFilters(); },
    redessinerBarre: function () { renderFbRow(); },
    surCarte: surCarte, etroit: fbEtroit,
    choixDepot: function () { return pickDepotMode; },
    tourDe: function () { return tour; },
    // 28/11/2026 — bouton « Étude de zone » des fiches cliente et prospect (v2-pharma.js) : les données de la carte sans la carte, comme boot()
    // avant de dessiner (base nationale, puis recalage sur les clients), refait à chaque étude pour lire aussi ce qui est arrivé depuis.
    sansCarte: function (cb) {
      ensureData(function (err) {
        if (err || !window.PHARMA_FR) { cb(false); return; }
        D = window.PHARMA_FR; recaler(); cb(true);
      });
    }
  };
})();
