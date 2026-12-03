/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Pilier "Offilog & concurrents" (pages.offilog)
   Catalogue PARAPHARMA = meilleures ventes Offilog (live, connecté),
   classées par ventes décroissantes, AVEC PHOTOS + prix Offilog.
   Enrichi par EAN avec la veille prix (achat IP vs prix public
   E.Leclerc) depuis OFFILOG. + axe pro Offilog vs Pharmazon vs Sagitta.
   ── Même DA que le catalogue grossiste · vanilla · zéro emoji ──
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  // 26/11/2026 — thème d'un groupement : un bleu du socle JARVIS écrit dans ce module se lit dans une variable CSS posée par le thème
  // (essentiels-theme.css) ; sans elle (JARVIS, OPSO), repli = la valeur d'avant, à l'octet.
  function cvg(nom, repli) { try { var v = getComputedStyle(document.documentElement).getPropertyValue(nom).trim(); return v || repli; } catch (e) { return repli; } }

  // 19/10/2026 — micro posé DANS le champ (V2.notes.champ, v2-notes.js) ; le champ reste tel quel si ce module n'est pas encore chargé ou si l'appareil n'a pas de dictée.
  function micChamp(h, t) { return (V2.notes && V2.notes.champ) ? V2.notes.champ(h, t) : h; }
  V2.pages = V2.pages || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };

  // Dossier de CE module (crm/v2/) — pour charger ses fichiers data même quand
  // la page hôte est ailleurs (ex : app OPSO opso/v2/ qui charge depuis ../../crm/v2/).
  var MOD_BASE = (function () {
    try { var s = document.currentScript; if (s && s.src) return s.src.replace(/[?#].*$/, '').replace(/[^/]+$/, ''); } catch (e) {}
    return '';
  })();

  // Côté OPSO : jamais nos conditions internes, jamais un prix concurrent
  // moins cher que nous — brief Will du 29/09/2026 (« Il faut aussi les mêmes
  // stats avancées mais absolument pas les prix qui sont moins cher que nous »).
  var OPSO = !!(window.V2_BRAND && window.V2_BRAND.opso);
  // Le tarif Sagitta (conditions d'un tiers, réservé à l'interne Intégral) ne
  // se montre PAS dans l'app OPSO — décision Will du 04/09/2026.
  var SANS_SAGITTA = OPSO;
  // Même règle pour le catalogue OCP « Les Incontournables » (10/09/2026).
  var SANS_OCP = OPSO;
  // CERP (offres mensuelles) et Paraph (catalogue de la centrale) : conditions de tiers, jamais côté OPSO,
  // et les deux fichiers protégés n'y sont même pas demandés (29/10/2026).
  var SANS_CERP = OPSO;
  var SANS_PARAPH = OPSO;
  // Prix catalogue des laboratoires (tarifs de tiers) : jamais côté OPSO, le fichier n'y est même pas demandé.
  var SANS_PCAT = OPSO;
  // Côté OPSO, à la place : le prix catalogue SEUL (fichier `offilogcatopso`, code 13 → prix HT), sans source ni année ; jamais « à vérifier ».
  // Même règle pour Pharmazon : conditions négociées d'un TIERS, jamais côté
  // OPSO — brief Will du 29/09/2026 (« pharmazon tu vire ça »).
  var SANS_PHARMAZON = OPSO;
  // Opportunités Offilog (prix d'achat de concurrents, photo du 17/11/2026) : conditions de tiers, jamais côté OPSO, fichier jamais demandé.
  var SANS_OPP = OPSO;

  var S = { chip: 'all', q: '', page: 0, nShow: 0, sel: null, sort: 'ventes', adv: false, sous: '', cmp: '', sens: 'tous', porte: '' };
  // porte = onglet ouvert de l'écran du CRM (M1) : 'trouver' (par défaut, '' veut dire 'trouver') | 'comparer' | 'catalogue'. nShow = nombre de cartes montrées (0 = un lot, voir lot()).
  // Plancher du mouvement de rang, en places. Voir buildIndex : le seuil relatif
  // (20 %) ne suffit pas tout en haut du classement, où une place vaut 25 %.
  var SEUIL_PLACES = 5;
  var firstPaint = true; // cascade d'entrée réservée au 1er affichage de la grille
  var M1 = !OPSO;     // côté OPSO l'écran d'aujourd'hui reste ; le CRM a les trois onglets (renderV3)
  var PER_PAGE = 60;

  // Sélection pour la fiche marketing parapharma
  var mktSel = new Set();
  var mktTitle = '';

  var CHIPS = [
    { k: 'all',         label: 'Tout',           sc: 'var(--grp-bleu-0050e6,#0050E6)' },
    { k: 'alerte',      label: 'Concurrent moins cher', sc: '#6D4FC4' },
    { k: 'avecpcat',    label: 'Avec prix catalogue', sc: 'var(--ip-blue-d)' },
    { k: 'leclercpub',  label: 'Vendu chez E.Leclerc', sc: '#0066B3' },
    { k: 'farmalinepub', label: 'Vendu chez Farmaline', sc: '#0F7A55' },
    { k: 'citypharmapub', label: 'Vendu chez Citypharma', sc: '#5F7A0A' },
    // LE MARCHÉ : seuil RELATIF, voir `mvtPct` dans buildIndex. L'ambre du logo
    // Offilog, seule couleur d'accent de l'écran.
    { k: 'monte',       label: 'Ça monte fort',  sc: '#F8A808' },
    { k: 'sante',       label: 'Santé',          sc: '#1E9E6A' },
    { k: 'beaute-et-soins', label: 'Beauté & soins', sc: '#6D4FC4' },
    { k: 'hygiene',     label: 'Hygiène',        sc: 'var(--c-froid)' },
    { k: 'bebe',        label: 'Bébé',           sc: '#C7791A' },
    { k: 'solaires',    label: 'Solaires',       sc: '#C7791A' },
    { k: 'veterinaire', label: 'Vétérinaire',    sc: '#737A8C' },
  ];
  var CHIP_BY_KEY = {}; CHIPS.forEach(function (c) { CHIP_BY_KEY[c.k] = c; });

  var CONC = [
    // Concurrence EN LIGNE grand public (TTC). Drakkars/Cap3000 (enseignes de niche)
    // retirés le 06/08/2026 sur décision de Will : on ne garde que la vraie concurrence
    // en ligne. Pharma-GDD à ajouter ici dès que ses prix seront scrapés (aujourd'hui
    // le repo n'a que ses images, pas ses prix). L'axe PRO Offilog vs Pharmazon vit
    // plus bas (pzIndex/inspector), inchangé.
    // ⚠️ Remise en ligne le 11/08/2026 : la décision du 06/08 n'était jamais arrivée
    // en production, elle dormait sur une branche abandonnée.
    { key: 'prix_leclerc',  label: 'E.Leclerc', color: '#0066B3' },
  ];

  // Plateformes à prix PUBLIC (TTC) ajoutées le 29/10/2026 : même montage que Drakkars
  // (fichier léger ean -> prix, pastille sur la carte, ligne dans le volet de détail).
  // Côté OPSO, comme Leclerc et Drakkars : un prix n'apparaît QUE s'il est au moins égal
  // au prix Offilog (voir buildIndex).
  var PUBS = [
    { k: 'farmaline', g: 'FARMALINE_PUB', label: 'Farmaline', long: 'Farmaline (public TTC, TVA belge)', color: '#0F7A55',
      tip: 'Prix de vente au public chez Farmaline, pharmacie en ligne belge (TTC, TVA belge)' },
    { k: 'maxipara', g: 'MAXIPARA_PUB', label: 'Maxi Para', long: 'Maxi Parapharmacie (public TTC)', color: '#A8420C',
      tip: 'Prix de vente au public chez Maxi Parapharmacie (TTC)' },
    { k: 'cap3000', g: 'CAP3000_PUB', label: 'Cap 3000', long: 'Pharmacie Cap 3000 (public TTC)', color: '#7A3FB0',
      tip: 'Prix de vente au public chez Pharmacie Cap 3000 (TTC)' },
    { k: 'citypharma', g: 'CITYPHARMA_PUB', label: 'Citypharma', long: 'Citypharma (public TTC)', color: '#5F7A0A',
      tip: 'Prix de vente au public sur la boutique en ligne Citypharma, pharmacie parisienne (TTC)' }
  ];

  // ── La marque OFFILOG ─────────────────────────
  // Le dégradé est RELEVÉ SUR LE LOGO lui-même (logos/offilog.png, 444×70) :
  // les trois barres vont du bleu (52,93,160) à l'ambre (255,175,15).
  // C'est la seule signature colorée de l'écran — tout le reste reste sobre,
  // pour que la photo produit porte la page. Registre parapharmacie.
  var OFF_BLEU = cvg('--grp-bleu-345da0', '#345DA0'), OFF_AMBRE = '#F8A808';

  // Les rayons, dans l'ordre d'un linéaire de parapharmacie : le visage et le
  // corps d'abord, le bébé et le solaire ensuite, le vétérinaire en bout.
  // La clé est celle de `cat` porté par OFFILOG_BEST — aucun recalcul.
  var RAYONS = [
    { k: 'beaute-et-soins', label: 'Beauté & soins', sub: 'Visage, corps, cheveux' },
    { k: 'sante',           label: 'Santé',          sub: 'Compléments, petits maux' },
    { k: 'hygiene',         label: 'Hygiène',        sub: 'Corps, bouche, mains' },
    { k: 'bebe',            label: 'Bébé',           sub: 'Change, toilette, repas' },
    { k: 'solaires',        label: 'Solaires',       sub: 'Protection, après-soleil' },
    { k: 'veterinaire',     label: 'Vétérinaire',    sub: 'Chien, chat, antiparasitaire' },
  ];

  // Table de correspondance rayon du catalogue COMPLET (opso/offilog-live-data.js,
  // `cat` en clair) → clé de rayon des meilleures ventes (RAYONS/CHIPS ci-dessus).
  // Mesurée le 29/09/2026 sur les 7 valeurs réelles de OFFILOG_LIVE. « Coffrets &
  // Cadeaux » n'a pas d'équivalent : reste hors rayon (compté dans « Tout le rayon »).
  var LIVE_CAT_MAP = {
    'Santé': 'sante', 'Beauté & Soins': 'beaute-et-soins', 'Hygiène': 'hygiene',
    'Bébé': 'bebe', 'Vétérinaire': 'veterinaire', 'Solaire': 'solaires',
    'Coffrets & Cadeaux': ''
  };

  // ── Index ─────────────────────────────────────
  var idxBuilt = false, items = null, byEan = null, itemsById = null;
  function norm(s) { return String(s == null ? '' : s).toLowerCase(); }
  function numOr0(v) { return (typeof v === 'number' && isFinite(v) && v > 0) ? v : 0; }
  // EAN normalisé sur 13 chiffres (UPC-A à 12 chiffres → préfixé d'un 0) pour
  // rapprocher le catalogue Drakkars, dont les EAN ne sont pas tous à 13
  // chiffres (brief 29/09/2026).
  function ean13(v) {
    var s = String(v == null ? '' : v).replace(/\D/g, '');
    if (!s) return '';
    if (s.length === 12) s = '0' + s;
    return s.length === 13 ? s : '';
  }

  function offIndex() {
    var m = new Map();
    (window.OFFILOG || []).forEach(function (o) { if (o.ean != null) m.set(String(o.ean), o); });
    return m;
  }
  function minConc(o) {
    var mm = 0;
    for (var i = 0; i < CONC.length; i++) {
      var v = numOr0(o[CONC[i].key]);
      if (v > 0 && (mm === 0 || v < mm)) mm = v;
    }
    return mm;
  }

  // index Pharmazon par EAN (prix d'achat sur l'autre plateforme)
  // — jamais côté OPSO : conditions négociées d'un tiers (SANS_PHARMAZON).
  function pzIndex() {
    var m = new Map(), parCip = [];
    if (SANS_PHARMAZON) return m;
    (window.PHARMAZON || []).forEach(function (p) {
      if (p.ean && p.prix_final != null) {
        var e = String(p.ean), v = { price: numOr0(p.prix_final), cat: numOr0(p.prix_catalogue), labo: p.labo || '', name: p.name || '' };
        if (!m.has(e)) m.set(e, v);
        // Une fiche Pharmazon porte souvent un EAN ET un CIP13 (`cip`, relevé seulement s'il diffère) ; Offilog code une partie
        // de la parapharmacie par le CIP13 : le prix se rattache aussi par lui, l'EAN passant toujours avant (18/11/2026).
        if (p.cip) parCip.push([String(p.cip), v]);
      }
    });
    parCip.forEach(function (x) { if (!m.has(x[0])) m.set(x[0], x[1]); });
    return m;
  }

  // date du relevé Sagitta (portée par le fichier protégé), au format français
  function sgMajLabel() { return majLabel(window.SAGITTA_PRIX_MAJ); }
  // ── CERP : offres mensuelles « Central Prom / Flash / Lab » (fichier protégé `conccerp`) ──
  // Plusieurs offres par code (une par mois et par famille). On garde la plus RÉCENTE, et seulement si elle est
  // récente : période qui commence au plus tôt 2 mois avant le mois de la date de mise à jour portée par le
  // fichier, ou « tarif AAAA » de l'année de cette date. À période égale : le net le plus bas.
  // Aucune date écrite en dur : tout se calcule depuis `maj`. Le libellé CERP (qui commence par le CIP7) n'est jamais lu.
  var MOIS_FR = { janvier: 0, 'février': 1, mars: 2, avril: 3, mai: 4, juin: 5, juillet: 6, 'août': 7, septembre: 8, octobre: 9, novembre: 10, 'décembre': 11 };
  // « octobre 2026 » → mois absolu ; « juillet-août 2026 » → son premier mois ; « tarif 2026 » → janvier + indicateur.
  function cerpPeriode(txt) {
    var p = String(txt || '').trim().toLowerCase();
    var t = /^tarif (\d{4})$/.exec(p);
    if (t) return { m: +t[1] * 12, tarif: true };
    var m = /^(?:([^\s-]+)-)?([^\s-]+) (\d{4})$/.exec(p);
    if (!m) return null;
    var mo = MOIS_FR[m[1] || m[2]];
    return mo == null ? null : { m: +m[3] * 12 + mo, tarif: false };
  }
  var cerpMemo = null, cerpMemoSrc = null;
  function cerpIndex() {
    var src = window.CONCURRENTS_CERP;
    var out = new Map();
    if (SANS_CERP || !src || !src.rows || !src.cols) return out;
    if (cerpMemoSrc === src) return cerpMemo;
    var c = {}; src.cols.forEach(function (n, i) { c[n] = i; });
    var md = /^(\d{4})-(\d{2})/.exec(String(src.maj || ''));
    if (!md) { cerpMemoSrc = src; cerpMemo = out; return out; }
    var maj = +md[1] * 12 + (+md[2] - 1), plancher = maj - 2;
    var best = new Map();
    src.rows.forEach(function (r) {
      var code = ean13(r[c.code13]);
      var per = cerpPeriode(r[c.periode]);
      var net = numOr0(r[c.net]);
      if (!code || !per || net <= 0) return;
      if (!(per.tarif ? (per.m === +md[1] * 12) : per.m >= plancher)) return;
      var cur = best.get(code);
      if (!cur || per.m > cur.m || (per.m === cur.m && net < cur.price)) {
        var q = String(r[c.qtes] || '').match(/\d+/g);
        best.set(code, { m: per.m, price: net, ppht: numOr0(r[c.ppht]), qte: q ? +q[q.length - 1] : 0, periode: String(r[c.periode] || '') });
      }
    });
    cerpMemoSrc = src; cerpMemo = best;
    return best;
  }
  // ── Paraph : net HT de la centrale Paraph, catalogue 2025 (fichier protégé `concgroupements`) ──
  var paraphMemo = null, paraphMemoSrc = null;
  function paraphIndex() {
    var src = window.CONCURRENTS_GROUPEMENTS;
    var out = new Map();
    if (SANS_PARAPH || !src || !src.rows || !src.cols) return out;
    if (paraphMemoSrc === src) return paraphMemo;
    var c = {}; src.cols.forEach(function (n, i) { c[n] = i; });
    src.rows.forEach(function (r) {
      if (r[c.groupement] !== 'Paraph' || !/CATALOGUE-CENTRALE-PARAPH/.test(String(r[c.document] || ''))) return;
      var code = ean13(String(r[c.code]).replace(/\D/g, '').padStart(13, '0'));
      var net = numOr0(r[c.net]);
      if (!code || net <= 0) return;
      var cur = out.get(code);
      if (!cur || net < cur.price) out.set(code, { price: net, ppht: numOr0(r[c.prix]), annee: +r[c.annee] || 0 });
    });
    paraphMemoSrc = src; paraphMemo = out;
    return out;
  }
  // 09/11/2026 : V2.fmtEur met une espace ordinaire avant « € » ; à 390 px, une pastille cassait « 123,45 » / « € ». Dans les pastilles, le montant et son euro restent collés.
  function colleEuro(h) { return String(h).replace(/(\d) €/g, '$1\u00a0€'); }
  function cerpLabel(x) { return 'CERP ' + V2.fmtEur(x.price) + (x.qte > 0 ? ' dès ' + x.qte : ''); }
  function cerpTip(x) {
    return 'Offre CERP de ' + x.periode + (x.qte > 0 ? ', à partir de ' + x.qte + ' unité' + (x.qte > 1 ? 's' : '') : '') +
      ' · prix tarif ' + V2.fmtEur(x.ppht) + ' · net HT ' + V2.fmtEur(x.price);
  }
  function paraphLabel(x) { return 'Paraph' + (x.annee ? ' ' + x.annee : '') + ' ' + V2.fmtEur(x.price); }
  // date du relevé du catalogue OCP (portée par le fichier protégé)
  function majLabel(d) {
    if (!d) return '';
    if (M1 && dateMots(d)) return dateMots(d);   // CRM : une seule façon d'écrire les dates (« 5 juin »)
    var p = String(d).split('-');
    return p.length === 3 ? p[2] + '/' + p[1] + '/' + p[0] : String(d);
  }

  // 22/11/2026 (V3, lot dates) : « 5 juin » quand le relevé a plus de 30 jours, '' sinon. La date vient du fichier du relevé (…_MAJ).
  function vieilleDate(d) { var t = V2.dateDonneeVieille ? V2.dateDonneeVieille(d) : ''; return typeof t === 'string' ? t : ''; }

  // 12/11/2026 (clarté, façon 1) : dates écrites en français, lues dans le fichier du marché — jamais en dur.
  function cl1Date(d) {
    if (!d || String(d).length < 10) return '';
    if (M1 && dateMots(d)) return dateMots(d);
    var MOIS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    return String(+String(d).slice(8, 10)).replace(/^1$/, '1er') + ' ' + (MOIS[+String(d).slice(5, 7) - 1] || '') + ' ' + String(d).slice(0, 4);
  }
  function cl1Releves() { var M = window.OFFILOG_MARCHE, r = (M && M.releves) || []; return { der: r.length ? r[r.length - 1] : (M && M.maj) || '', prec: r.length > 1 ? r[r.length - 2] : '' }; }
  // Les prix d'achat Intégral sont-ils chargés ? Sans eux, un « 0 » serait une donnée absente, pas un « aucun ».
  function cl1AchatsChargés() { return !!(window.OFFILOG_COND || (V2.offilogConditions > 0)) && !condKO(); }

  // ── LE MARCHÉ ───────────────────────────────────────────────
  // offilog-marche-data.js : pour chaque EAN, un rang par relevé mensuel, dans l'ordre
  // de `releves`. null = le produit n'était pas au classement ce mois-là.
  // ⚠️ Offilog ne publie AUCUN volume, seulement un ordre : pas de part de marché en
  // pourcentage ici, jamais. Des rangs, des places, des écarts de rang.
  function marcheDe(ean) {
    var M = window.OFFILOG_MARCHE;
    if (!M || !M.rangs || !ean) return null;
    var serie = M.rangs[String(ean)];
    if (!serie || !serie.length) return null;
    var rang = 0, prec = 0, iDer = -1;
    for (var i = serie.length - 1; i >= 0; i--) {
      if (serie[i] > 0) { if (!rang) { rang = serie[i]; iDer = i; } else { prec = serie[i]; break; } }
    }
    if (!rang) return null;
    var dates = M.releves || [];
    return {
      serie: serie, dates: dates, rang: rang, prec: prec,
      dateRang: dates[iDer] || '', datePrec: (prec && iDer > 0) ? dates[iDer - 1] : '',
      sorti: iDer !== serie.length - 1,            // absent du dernier relevé : on le DIT
      n: M.n || 0, top: !!(M.top && M.top.indexOf(String(ean)) >= 0)
    };
  }

  // Le podium du rayon fin du produit + sa place dans ce rayon. Calculé sur le rang du
  // dernier relevé, donc sur les mêmes chiffres que le reste de l'écran.
  function podiumRayon(it) {
    if (!it.sousRayon) return null;
    var l = items.filter(function (x) { return x.sousRayon === it.sousRayon && x.rank > 0; });
    if (l.length < 2) return null;
    l.sort(function (a, b) { return a.rank - b.rank; });
    var place = 0;
    for (var i = 0; i < l.length; i++) { if (l[i].id === it.id) { place = i + 1; break; } }
    return { rayon: it.sousRayon, total: l.length, place: place, trois: l.slice(0, 3) };
  }

  function jourMois(d) {
    if (!d || d.length < 10) return '';
    var MOIS = ['janv.', 'févr.', 'mars', 'avril', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    return String(+d.slice(8, 10)) + ' ' + (MOIS[+d.slice(5, 7) - 1] || '');
  }

  // Courbe du rang, axe INVERSÉ : le rang 1 est en haut. Sans cette inversion, une
  // montée dans le classement descendrait sur le dessin.
  function courbeRang(serie) {
    var pts = [], i;
    for (i = 0; i < serie.length; i++) if (serie[i] > 0) pts.push([i, serie[i]]);
    if (pts.length < 3) return '';
    var W = 132, H = 34, mn = pts[0][1], mx = pts[0][1];
    for (i = 1; i < pts.length; i++) { if (pts[i][1] < mn) mn = pts[i][1]; if (pts[i][1] > mx) mx = pts[i][1]; }
    var amp = (mx - mn) || 1, nx = serie.length - 1 || 1, d = '';
    for (i = 0; i < pts.length; i++) {
      var x = 2 + (pts[i][0] / nx) * (W - 4);
      var y = 3 + ((pts[i][1] - mn) / amp) * (H - 6);   // rang faible = haut
      d += (i ? ' L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1);
    }
    var der = pts[pts.length - 1];
    return '<svg class="off-mkt-spark" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
      '<path d="' + d + '" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>' +
      '<circle cx="' + (2 + (der[0] / nx) * (W - 4)).toFixed(1) + '" cy="' + (3 + ((der[1] - mn) / amp) * (H - 6)).toFixed(1) + '" r="2.8" fill="currentColor"/>' +
    '</svg>';
  }

  // ── LE MARCHÉ PAR MARQUE ───────────────────────────────────
  // 26/09/2026. Une part de RÉFÉRENCES, jamais de volume — Offilog publie un ordre,
  // pas des quantités. « 22 références sur 263 » = 8,4 % du rayon : exact. Appeler ça
  // une « part de marché » serait faux, et le libellé à l'écran le dit.
  // ⚠️ Les vraies parts de marché chiffrées sont IMPOSSIBLES ici : mesuré le 26/09/2026,
  // le catalogue Offilog (6 648 EAN, 100 % parapharmacie) ne recoupe national.json /
  // openmedic.json (remboursés) sur AUCUN code. Ne pas rouvrir cette piste.
  function marqueRayon(it) {
    var marque = (it.brand || '').trim();
    if (!it.sousRayon || !marque) return null;
    var rayon = items.filter(function (x) { return x.sousRayon === it.sousRayon; });
    // Un rayon de 5 références ne dit rien d'une marque : 20 % du rayon pour une seule
    // référence ferait un chiffre spectaculaire et vide.
    if (rayon.length < 8) return null;
    var par = {}, ordre = [], i;
    rayon.forEach(function (x) {
      var m = (x.brand || '').trim();
      if (!m) return;                        // « sans marque » n'est pas une marque
      if (!par[m]) { par[m] = { m: m, n: 0, best: 0, som: 0, nmv: 0 }; ordre.push(par[m]); }
      var s = par[m];
      s.n++;
      if (x.rank > 0 && (s.best === 0 || x.rank < s.best)) s.best = x.rank;
      if (x.mkt && x.mkt.prec > 0 && x.mkt.rang > 0) { s.som += (x.mkt.prec - x.mkt.rang); s.nmv++; }
    });
    if (!par[marque] || ordre.length < 2) return null;
    ordre.sort(function (a, b) { return (b.n - a.n) || (a.best - b.best); });
    var place = 0;
    for (i = 0; i < ordre.length; i++) { if (ordre[i].m === marque) { place = i + 1; break; } }
    return {
      rayon: it.sousRayon, marque: marque, total: rayon.length, marques: ordre.length,
      place: place, moi: par[marque], tete: ordre.slice(0, 5),
      // HORS TOP 5 : 48,4 % des fiches (2 888 sur 5 973, mesuré le 27/09/2026) — sans
      // ça, une fiche sur deux n'a aucune barre en surbrillance. On la sort à part
      // plutôt que de l'allonger dans `tete` : la 6e ligne n'est PAS la 6e place.
      hors: place > 5 ? par[marque] : null,
      mvt: par[marque].nmv ? Math.round(par[marque].som / par[marque].nmv) : null
    };
  }

  // Un chiffre du bloc « Le marché ». CRM : une LIGNE au dessin de « Les concurrents »
  // (olm-f-r : nom + précision à gauche, valeur à droite) — une seule mise en forme dans
  // la fiche (Will, 02/12/2026). OPSO garde ses tuiles.
  function mktChiffre(nom, val, sous, sens) {
    if (M1) return '<div class="olm-f-r' + (sens ? ' ' + sens : '') + '"><span class="olm-f-n"><b>' + nom + '</b>' +
      (sous ? '<i>' + sous + '</i>' : '') + '</span><span class="olm-f-p mono">' + val + '</span></div>';
    return '<div class="off-mkt-t' + (sens ? ' ' + sens : '') + '"><span>' + nom + '</span><b class="mono">' + val + '</b>' +
      (sous ? '<i>' + sous + '</i>' : '') + '</div>';
  }
  function mktChiffres(html) { return '<div class="' + (M1 ? 'off-mkt-lignes' : 'off-mkt-grid') + '">' + html + '</div>'; }

  function marqueBlock(it, datePrec) {
    var q = marqueRayon(it);
    if (!q) return '';
    var pctRef = q.moi.n / q.total * 100;
    var pctTxt = (pctRef < 10 ? pctRef.toFixed(1) : String(Math.round(pctRef))).replace('.', ',');
    var t = mktChiffre('Part du rayon', pctTxt + ' %', q.moi.n + ' r\u00e9f\u00e9rence' + (q.moi.n > 1 ? 's' : '') + ' sur ' + q.total);
    t += mktChiffre('Poids de la marque', 'n\u00b0' + q.place, 'sur ' + q.marques + ' marque' + (q.marques > 1 ? 's' : '') + ' du rayon');
    if (q.moi.best) {
      t += mktChiffre('Sa meilleure vente', 'n\u00b0' + q.moi.best, 'tous rayons confondus');
    }
    if (q.mvt !== null && datePrec) {
      var cls = q.mvt > 0 ? 'up' : (q.mvt < 0 ? 'down' : '');
      var fl = q.mvt > 0 ? '\u25b2 ' : (q.mvt < 0 ? '\u25bc ' : '');
      t += mktChiffre('Depuis le ' + jourMois(datePrec), fl + (q.mvt === 0 ? 'stable' : Math.abs(q.mvt) + ' place' + (Math.abs(q.mvt) > 1 ? 's' : '')),
        'en moyenne sur ' + q.moi.nmv + ' r\u00e9f\u00e9rence' + (q.moi.nmv > 1 ? 's' : ''), cls);
    }
    var mx = q.tete[0].n || 1;
    var bars = q.tete.map(function (s) {
      var w = Math.max(4, Math.round(s.n / mx * 100));
      return '<div class="off-mkt-mqr' + (s.m === q.marque ? ' moi' : '') + '">' +
        '<span class="off-mkt-mqn">' + esc(s.m) + '</span>' +
        '<span class="off-mkt-mqb"><i style="width:' + w + '%"></i></span>' +
        '<span class="off-mkt-mqv mono">' + s.n + '</span>' +
      '</div>';
    }).join('');
    if (q.hors) {
      var wh = Math.max(4, Math.round(q.hors.n / mx * 100));
      bars += '<div class="off-mkt-mqsep" aria-hidden="true"></div>' +
        '<div class="off-mkt-mqr moi">' +
          '<span class="off-mkt-mqn">' + esc(q.hors.m) +
            ' <b class="off-mkt-mqp mono">n\u00b0' + q.place + '</b></span>' +
          '<span class="off-mkt-mqb"><i style="width:' + wh + '%"></i></span>' +
          '<span class="off-mkt-mqv mono">' + q.hors.n + '</span>' +
        '</div>';
    }
    return '<div class="off-mkt-mq">' +
      '<div class="off-mkt-mq-l">' + esc(q.marque) + ' dans le rayon ' + esc(q.rayon) + '</div>' +
      mktChiffres(t) +
      '<div class="off-mkt-mq-bars"><div class="off-mkt-mq-bl">Les marques qui tiennent le rayon</div>' + bars + '</div>' +
      '<div class="off-mkt-note">Une part de <b>r\u00e9f\u00e9rences</b> dans ce rayon, pas un pourcentage de ventes : ' +
        'Offilog publie un classement, jamais des quantit\u00e9s. Un mouvement moyen peut aussi refl\u00e9ter la ' +
        '<b>saison</b> \u2014 un rayon solaire recule en bloc \u00e0 l\u0027automne.</div>' +
    '</div>';
  }

  function marcheBlock(it) {
    var m = it.mkt;
    if (!m) return '';
    var pod = podiumRayon(it);
    // Percentile : mesuré (rang / nombre de produits classés), pas estimé.
    var pct = m.n > 0 ? Math.max(1, Math.round(m.rang / m.n * 100)) : 0;
    var tuiles = mktChiffre('Rang de vente', 'n°' + m.rang, m.n ? 'sur ' + V2.fmtNum(m.n) + ' produits' : '');
    if (pod && pod.place) {
      tuiles += mktChiffre('Dans son rayon', 'n°' + pod.place, esc(pod.rayon) + ' · ' + pod.total + ' produits');
    } else if (M1 && it.sousRayon) {
      // ex-tuile « Rayon » du haut de la fiche : son nom n'est écrit nulle part ailleurs ici
      tuiles += mktChiffre('Rayon', esc(it.sousRayon), '');
    }
    if (m.prec) {
      var d = m.prec - m.rang;                       // > 0 = il MONTE (rang plus petit)
      var cls = d > 0 ? 'up' : (d < 0 ? 'down' : '');
      var fl = d > 0 ? '▲ ' : (d < 0 ? '▼ ' : '');
      tuiles += mktChiffre('Depuis le ' + jourMois(m.datePrec), fl + (d === 0 ? 'stable' : Math.abs(d) + ' place' + (Math.abs(d) > 1 ? 's' : '')),
        'n°' + m.prec + ' → n°' + m.rang, cls);
    }
    if (pct) {
      tuiles += mktChiffre('Position', 'top ' + pct + ' %', 'du classement des ventes');
    }
    var podHtml = '';
    if (pod && pod.trois.length >= 2) {
      podHtml = '<div class="off-mkt-pod"><div class="off-mkt-pod-l">Podium du rayon ' + esc(pod.rayon) + '</div>' +
        pod.trois.map(function (p, i) {
          var moi = p.id === it.id;
          return '<div class="off-mkt-pod-r' + (moi ? ' moi' : '') + '"' +
            (moi ? '' : ' onclick="V2.offSelect(\'' + esc(p.id) + '\')"') + '>' +
            '<span class="off-mkt-pod-n">n°' + (i + 1) + '</span>' +
            '<span class="off-mkt-pod-b">' + esc(p.brand || '—') + '</span>' +
            '<span class="off-mkt-pod-t">' + esc(p.name) + '</span>' +
            '<span class="off-mkt-pod-g mono">n°' + p.rank + '</span>' +
          '</div>';
        }).join('') +
      '</div>';
    }
    var spark = courbeRang(m.serie);
    var top = m.top
      ? '<div class="off-mkt-top">' + ICO('check', 14, 2.4) + ' <b>Top vente du marché</b> — ce produit est aussi repéré comme meilleure vente sur un tarif laboratoire, source indépendante du classement Offilog.</div>'
      : '';
    var sorti = m.sorti
      ? '<div class="off-mkt-note">Absent du relevé du ' + jourMois(m.dates[m.dates.length - 1]) + ' — dernier rang connu le ' + jourMois(m.dateRang) + '.</div>'
      : '';
    return '<div class="off-mkt">' +
      '<div class="off-mkt-h"><span class="off-mkt-l">Le marché</span>' +
        (spark ? '<span class="off-mkt-sp">' + spark + '</span>' : '') + '</div>' +
      mktChiffres(tuiles) +
      podHtml + marqueBlock(it, m.datePrec) + top + sorti +
      '<div class="off-mkt-note">Ventes réelles du réseau de pharmacies clientes d\'Offilog, relevé le ' +
        jourMois(m.dateRang) + '. Ce n\'est pas la France entière, et Offilog ne publie aucun volume : ' +
        'l\'écran donne des rangs et des écarts de rang, jamais un pourcentage de part de marché.</div>' +
    '</div>';
  }


  // ── COMPARER À : un seul bloc (concurrent × sens) — 30/10/2026, demande de Will ──
  // Remplace les pastilles « Moins cher chez X ». Base de calcul = celle du volet de détail :
  //  · prix d'ACHAT (Pharmazon, Sagitta, OCP, Paraph, HT) face au prix Offilog ;
  //  · prix PUBLICS (TTC) face à notre prix d'achat (Achat IP côté CRM ; côté OPSO, où ce prix n'existe pas,
  //    face au prix Offilog — la règle « aucun prix public sous le prix Offilog » y reste appliquée en amont).
  // CERP n'y figure pas : repère neutre. Les sources masquées sur OPSO (SANS_*) n'y figurent pas non plus.
  var cmpListe = null;
  function cmpSources() {
    if (cmpListe) return cmpListe;
    var L = [];
    if (!SANS_PHARMAZON) L.push({ k: 'pz', label: 'Pharmazon', kind: 'achat', color: 'var(--ip-blue-d)', get: function (it) { return it.pz && it.pz.price > 0 ? it.pz.price : 0; } });
    if (!SANS_SAGITTA) L.push({ k: 'sg', label: 'Sagitta', kind: 'achat', color: 'var(--ip-blue-d)', get: function (it) { return it.sg && it.sg.price > 0 ? it.sg.price : 0; } });
    if (!SANS_OCP) L.push({ k: 'ocp', label: 'OCP', kind: 'achat', color: 'var(--ip-blue-d)', get: function (it) { return it.ocp && it.ocp.price > 0 ? it.ocp.price : 0; } });
    if (!SANS_PARAPH) L.push({ k: 'paraph', label: 'Paraph', kind: 'achat', color: 'var(--ip-blue-d)', get: function (it) { return it.paraph && it.paraph.price > 0 ? it.paraph.price : 0; } });
    L.push({ k: 'leclerc', label: 'E.Leclerc', kind: 'public', color: '#0066B3', get: function (it) { return it.leclerc > 0 ? it.leclerc : numOr0(it.conc['prix_leclerc']); } });
    L.push({ k: 'drakkars', label: 'Drakkars', kind: 'public', color: '#5E6673', maj: function () { return window.DRAKKARS_PUB_MAJ; }, get: function (it) { return it.drakkars > 0 ? it.drakkars : 0; } });
    PUBS.forEach(function (P) {
      L.push({ k: P.k, label: P.label, kind: 'public', color: P.color, maj: function () { return window[P.g + '_MAJ']; }, get: function (it) { return it.pub[P.k] > 0 ? it.pub[P.k] : 0; } });
    });
    cmpListe = L;
    return L;
  }
  function cmpRef(it, src) { return (src.kind === 'achat' || OPSO) ? it.price : it.achat; }
  function cmpSrc(k) { var L = cmpSources(); for (var i = 0; i < L.length; i++) if (L[i].k === k) return L[i]; return null; }
  // Écart d'un produit face à une source : { v, ref, d (€), pct (entier arrondi comme le volet) } ou null.
  function cmpEcart(it, src) {
    var v = src.get(it), ref = cmpRef(it, src);
    if (!(v > 0) || !(ref > 0)) return null;
    var d = v - ref;
    return { v: v, ref: ref, d: d, pct: Math.round(d / ref * 100) };
  }
  // Un produit passe-t-il le sens choisi, pour UNE source ? (Tous = toute présence du prix.)
  function cmpSens(it, src, sens) {
    if (!(src.get(it) > 0)) return false;
    if (sens === 'tous') return true;
    var e = cmpEcart(it, src);
    if (!e) return false;
    return sens === 'moins' ? e.d < 0 : e.d > 0;
  }
  // Sans concurrent choisi : au moins une source répond (« moins cher chez au moins un concurrent »).
  function cmpPasse(it, srcK, sens) {
    if (srcK) { var src = cmpSrc(srcK); return !!src && cmpSens(it, src, sens); }
    if (sens === 'tous') return true;
    var L = cmpSources();
    for (var i = 0; i < L.length; i++) if (cmpSens(it, L[i], sens)) return true;
    return false;
  }
  function cmpEcartLabel(e) {
    return (e.d >= 0 ? '+' : '−') + V2.fmtEur(Math.abs(e.d)) + ' · ' + (e.d >= 0 ? '+' : '−') + Math.abs(e.pct) + ' %';
  }
  // Ligne affichée sur chaque carte quand un concurrent est choisi : son prix (étiqueté) et l'écart avec nous.
  function cmpLine(it) {
    if (!S.cmp) return '';
    var src = cmpSrc(S.cmp);
    if (!src) return '';
    var e = cmpEcart(it, src);
    if (!e) return '';
    var eti = src.label + (src.kind === 'public' ? ' public TTC' : ' achat HT');
    return '<div class="off-card-cmp mono" data-cmp="' + esc(src.k) + '" title="' + esc(eti + ' ' + V2.fmtEur(e.v) + ' face à ' + V2.fmtEur(e.ref) + (src.kind === 'public' && !OPSO ? ' (notre prix d\'achat)' : ' (prix Offilog)')) + '">' +
      '<span class="off-card-cmp-v">' + esc(eti) + ' ' + V2.fmtEur(e.v) + (src.maj && vieilleDate(src.maj()) ? ' · relevé le ' + esc(vieilleDate(src.maj())) : '') + '</span>' +
      '<span class="off-pcat-pill">' + cmpEcartLabel(e) + '</span></div>';
  }
  V2.offCmpSrc = function (k) { S.cmp = (S.cmp === k) ? '' : k; S.page = 0; S.nShow = 0; V2.render(); };
  V2.offCmpSens = function (v) { S.sens = v; S.sensChoisi = true; S.page = 0; S.nShow = 0; V2.render(); };
  // Le bloc : concurrents (avec leur nombre de produits communs) puis sens (avec leurs nombres).
  function cmpBlock(list) {
    var L = cmpSources(), i, j;
    var common = {}; L.forEach(function (x) { common[x.k] = 0; });
    var avail = {}; L.forEach(function (x) { avail[x.k] = false; });
    for (i = 0; i < items.length; i++) for (j = 0; j < L.length; j++) if (L[j].get(items[i]) > 0) avail[L[j].k] = true;
    for (i = 0; i < list.length; i++) for (j = 0; j < L.length; j++) if (L[j].get(list[i]) > 0) common[L[j].k]++;
    var vis = L.filter(function (x) { return avail[x.k]; });
    if (S.cmp && !vis.some(function (x) { return x.k === S.cmp; })) S.cmp = '';
    if (OPSO && S.sens === 'moins') S.sens = 'tous';   // OPSO : jamais « moins cher que nous »
    var nSens = { tous: 0, moins: 0, plus: 0 };
    for (i = 0; i < list.length; i++) {
      nSens.tous += cmpPasse(list[i], S.cmp, 'tous') ? 1 : 0;
      nSens.moins += cmpPasse(list[i], S.cmp, 'moins') ? 1 : 0;
      nSens.plus += cmpPasse(list[i], S.cmp, 'plus') ? 1 : 0;
    }
    if (!S.cmp) nSens.tous = list.length;
    function seg(on, click, label, n, color, extra) {
      return '<button type="button" class="v2-seg' + (on ? ' on' : '') + '" style="--sc:' + (color || 'var(--ip-blue-d)') + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="' + click + '"' + (extra || '') + '>' +
        (color ? '<span class="sw"></span>' : '') + esc(label) + '<span class="cnt">' + V2.fmtNum(n) + '</span></button>';
    }
    var srcSegs = seg(!S.cmp, "V2.offCmpSrc('" + (S.cmp || '') + "')", 'Tous', list.length, null, ' data-cmp-src="tous"') +
      vis.map(function (x) {
        return seg(S.cmp === x.k, "V2.offCmpSrc('" + x.k + "')", x.label, common[x.k], x.color, ' data-cmp-src="' + x.k + '" title="' + esc(x.label + (x.kind === 'public' ? ' · prix public TTC' : ' · prix d\'achat HT')) + '"');
      }).join('');
    var sensL = [['tous', 'Tous']];
    if (!OPSO) sensL.push(['moins', 'Moins cher que nous']);
    sensL.push(['plus', 'Plus cher que nous']);
    var sensSegs = sensL.map(function (x) { return seg(S.sens === x[0], "V2.offCmpSens('" + x[0] + "')", x[1], nSens[x[0]], null, ' data-cmp-sens="' + x[0] + '"'); }).join('');
    var aide = S.cmp ? 'Chaque carte montre le prix du concurrent et l\'écart avec nous, du plus gros écart (en €) au plus petit. Les prix publics sont en TTC, les prix d\'achat en HT.' : '';
    var csel = S.cmp ? cmpSrc(S.cmp) : null, cdate = csel && csel.maj ? vieilleDate(csel.maj()) : '';
    if (aide && cdate) aide += ' Les prix de ' + csel.label + ' ont été relevés le ' + cdate + '.';
    return '<div class="off-cmpbar" id="off-cmpbar">' +
      '<div class="off-adv-l">Comparer à (nombre de produits avec un prix)</div><div class="v2-segs off-adv-segs">' + srcSegs + '</div>' +
      '<div class="off-adv-l">Sens</div><div class="v2-segs off-adv-segs">' + sensSegs + '</div>' +
      (aide ? '<div class="off-cmpbar-note">' + esc(aide) + '</div>' : '') + '</div>';
  }

  function buildIndex() {
    if (idxBuilt) return;
    var offByEan = offIndex();
    var pzByEan = pzIndex();
    // Prix Offilog (id → prix) du catalogue COMPLET — même nature que
    // OFFILOG_BEST_PRIX (le tarif de la plateforme, pas une condition
    // Intégral) : protégé côté chargement (connexion Offilog requise), mais
    // affiché aux deux marques, comme b.price pour les meilleures ventes.
    var livePrix = window.OFFILOG_LIVE_PRIX || null;

    function mapItem(b) {
      var o = b.ean ? offByEan.get(String(b.ean)) : null;
      // Prix d'achat Intégral (condition interne) : JAMAIS côté OPSO — brief
      // Will 29/09/2026. `offilogcond` n'est même plus demandé pour OPSO
      // (v2-boot.js loadFiles), donc `o.prix_offilog` y est de toute façon
      // absent ; ce garde-fou est la seconde ligne de défense.
      var achat = (!OPSO && o) ? numOr0(o.prix_offilog) : 0;
      // Côté OPSO, le prix du relevé COMPLET (même identifiant produit Offilog)
      // passe avant celui des meilleures ventes : c'est le relevé le plus
      // complet et le plus récent. Mesuré le 30/09/2026 : sans ça, les 6 715
      // meilleures ventes restaient sans prix (2 214 prix affichés sur 8 933).
      var lv = (OPSO && livePrix && b.id != null) ? numOr0(livePrix[String(b.id).replace(/^live-/, '')]) : 0;
      var price = lv > 0 ? lv : numOr0(b.price);
      var conc = {};
      var mc = 0, hasC = false;
      if (o) {
        CONC.forEach(function (c) {
          var v = numOr0(o[c.key]);
          if (v <= 0) return;
          // Côté OPSO : un concurrent ne s'affiche QUE s'il n'est pas moins
          // cher que le prix Offilog payé par le pharmacien (`price`). Prix
          // Offilog inconnu → on ne montre pas le concurrent (brief §4).
          if (OPSO && !(price > 0 && v >= price)) return;
          conc[c.key] = v; hasC = true; if (mc === 0 || v < mc) mc = v;
        });
      }
      var pz = b.ean ? pzByEan.get(String(b.ean)) : null;
      // comparaison achat Offilog vs Pharmazon — pz est toujours null côté
      // OPSO (pzIndex() retourne une Map vide quand SANS_PHARMAZON).
      var pzCheaper = !!(pz && pz.price > 0 && price > 0 && pz.price < price);
      // tarif d'achat Sagitta (grossiste) par EAN : {ean: [net] ou [net, tarif, remise %]}
      // — fichier protégé (conditions d'un tiers), chargé par adresse signée.
      var sgv = (!SANS_SAGITTA && window.SAGITTA_PRIX && b.ean) ? window.SAGITTA_PRIX[String(b.ean)] : null;
      // Sagitta référence une partie de la parapharmacie par son seul CIP13 (souvent égal au code-barres) : 108 produits
      // du catalogue du 18/11 n'étaient trouvés que là (mesuré sous WebKit le 18/11/2026). Ce repli n'a que le prix net.
      if (!sgv && !SANS_SAGITTA && window.SAGITTA_PRIX_CIP && b.ean) { var sgc = numOr0(window.SAGITTA_PRIX_CIP[ean13(b.ean)]); if (sgc > 0) sgv = [sgc]; }
      var sg = sgv ? { price: numOr0(sgv[0]), tarif: numOr0(sgv[1]), remise: numOr0(sgv[2]) } : null;
      var sgCheaper = !!(sg && sg.price > 0 && price > 0 && sg.price < price);
      // catalogue OCP « Les Incontournables » par code 13 : {code: [net, ppht, remise %]}
      // — fichier protégé (conditions d'un tiers), jamais chargé côté OPSO.
      var ocv = (!SANS_OCP && window.OCP_PRIX && b.ean) ? window.OCP_PRIX[String(b.ean)] : null;
      var ocp = ocv ? { price: numOr0(ocv[0]), ppht: numOr0(ocv[1]), remise: numOr0(ocv[2]) } : null;
      var ocpCheaper = !!(ocp && ocp.price > 0 && price > 0 && ocp.price < price);
      // CERP (offre mensuelle récente, repère NEUTRE : jamais « moins cher », décision Will 30/10/2026) et Paraph (catalogue de la centrale) par code 13 : fichiers protégés, jamais côté OPSO.
      var cerp = (!SANS_CERP && b.ean) ? (cerpIndex().get(ean13(b.ean)) || null) : null;
      var paraph = (!SANS_PARAPH && b.ean) ? (paraphIndex().get(ean13(b.ean)) || null) : null;
      var paraphCheaper = !!(paraph && paraph.price > 0 && price > 0 && paraph.price < price);
      // prix catalogue du laboratoire (HT, avant réduction) par code 13 :
      // {code: [prix, année (0 = sans date), niveau, index source, nb sources]} — fichier protégé
      // (tarifs de tiers), jamais chargé côté OPSO. Le pourcentage se calcule ICI, avec le prix
      // Offilog déjà en mémoire : le fichier ne porte aucun prix Offilog.
      var pcv = (!SANS_PCAT && window.OFFILOG_PRIX_CAT && b.ean) ? window.OFFILOG_PRIX_CAT[String(b.ean)] : null;
      var pcat = (pcv && pcv[0] > 0) ? { prix: pcv[0], annee: pcv[1] || 0, niveau: pcv[2], src: (window.OFFILOG_PRIX_CAT_SRC || [])[pcv[3]] || '', nb: pcv[4] || 1 } : null;
      var pcatRatio = (pcat && price > 0) ? (pcat.prix - price) / pcat.prix : null;
      // Espace OPSO : prix catalogue seul (fichier sans source ni année) ; le pourcentage se calcule ICI, avec le prix affiché sur la carte.
      // Rien si pas de prix affiché, si Offilog n'est pas sous le catalogue, ou si l'écart dépasse 65 % ; jamais « à vérifier ».
      var cov = (OPSO && price > 0 && window.OFFILOG_CAT_OPSO && b.ean) ? window.OFFILOG_CAT_OPSO[String(b.ean)] : null;
      var catOpso = null;
      if (typeof cov === 'number' && cov > 0) { var cr = (cov - price) / cov; if (cr > 0 && cr <= 0.65 && Math.round(cr * 100) >= 1) catOpso = { prix: cov, ratio: cr }; }
      // « à vérifier » : sources en désaccord, Offilog au-dessus du catalogue, ou écart suspect (> 65 %)
      var pcatVerif = !!(pcat && (pcat.niveau === 'conteste' || (pcatRatio != null && (pcatRatio < 0 || pcatRatio > 0.65))));
      // prix PUBLIC E.Leclerc (TTC), relevé par l'API du site sur tout le
      // catalogue — bien plus large que l'ancien prix_leclerc porté par
      // OFFILOG (918 réf. contre 3 754).
      var lp = (window.LECLERC_PUB && b.ean) ? window.LECLERC_PUB[String(b.ean)] : null;
      var leclercRaw = (lp && lp[0] > 0) ? lp[0] : 0;
      var leclerc = (OPSO && !(price > 0 && leclercRaw >= price)) ? 0 : leclercRaw;
      if (leclerc > 0) { if (mc === 0 || leclerc < mc) mc = leclerc; hasC = true; }
      // Prix PUBLIC Pharmacie des Drakkars (TTC), même règle « jamais moins
      // cher que nous » côté OPSO — brief 29/09/2026.
      var e13 = ean13(b.ean);
      var dkRaw = (window.DRAKKARS_PUB && e13 && window.DRAKKARS_PUB[e13] > 0) ? window.DRAKKARS_PUB[e13] : 0;
      var drakkars = (OPSO && !(price > 0 && dkRaw >= price)) ? 0 : dkRaw;
      if (drakkars > 0) { if (mc === 0 || drakkars < mc) mc = drakkars; hasC = true; }
      // Farmaline, Maxi Para, Cap 3000 (public TTC) : même règle, même prise en compte dans « concurrent le moins cher ».
      var pub = {};
      PUBS.forEach(function (P) {
        var raw = (window[P.g] && e13 && window[P.g][e13] > 0) ? window[P.g][e13] : 0;
        var v = (OPSO && !(price > 0 && raw >= price)) ? 0 : raw;
        if (v > 0) { if (mc === 0 || v < mc) mc = v; hasC = true; }
        pub[P.k] = v;
      });
      var sousRayon = (window.OFFILOG_CATS && b.id != null) ? (window.OFFILOG_CATS[String(b.id)] || '') : '';
      // LE MARCHÉ : rang de vente relevé mois par mois (offilog-marche-data.js).
      // Le dernier relevé fait foi partout — carte, tri, bloc marché — sinon l'écran
      // afficherait deux rangs différents pour le même produit.
      var mkt = marcheDe(b.ean);
      // MOUVEMENT du rang depuis le relevé précédent. Le seuil est RELATIF (part du
      // rang précédent) : 10 places ne veulent rien dire au rang 6 000 et tout dire
      // au rang 20. Mesuré le 26/09/2026 sur les 2 relevés réels : 183 produits
      // gagnent 20 % ou plus de leur rang, 2 en perdent autant.
      // ⚠️ Pas de repère « nouveau au classement », mais le cas EXISTE : au 26/09/2026,
      // 192 EAN sont classés au dernier relevé et absents du précédent (et 6 l'inverse),
      // sur 6 839 EAN suivis. Ces produits n'ont pas de `prec`, donc aucun mouvement ne
      // leur est affiché — volontaire : arriver dans un relevé n'est pas monter.
      // Les deux conditions ensemble : sans le plancher en places, « n°4 vers n°5 »
      // passait pour un mouvement fort (25 % pour une seule place).
      var mvt = 0, mvtPct = 0;
      if (mkt && mkt.rang > 0 && mkt.prec > 0) {
        mvt = mkt.prec - mkt.rang;                    // > 0 = il MONTE
        mvtPct = Math.round(mvt / mkt.prec * 100);
      }
      // Alerte / écart : concept CRM (« un concurrent passe sous NOTRE achat »)
      // — toujours faux côté OPSO puisque `achat` y vaut 0 (brief §4 : chip,
      // tri et badge rouge disparaissent). Zéro se propage tout seul.
      var alert = achat > 0 && mc > 0 && mc < achat;
      var ecart = alert ? (achat - mc) : 0;
      // rang de vente réel : 0 = ce produit n'a AUCUN rang connu (produit du
      // catalogue complet, absent des meilleures ventes ET du marché) —
      // l'écran ne doit alors afficher ni « n°0 » ni « n°undefined ».
      var rank = (mkt && mkt.rang) ? mkt.rang : numOr0(b.rank);
      return {
        rank: rank, hasRank: rank > 0, mkt: mkt, id: b.id, name: b.name, brand: b.brand || '',
        price: price, ean: b.ean || '', img: b.img || '', cat: b.cat || '',
        url: b.url || '', univers: o ? (o.univers || '') : '',
        achat: achat, conc: conc, hasConc: hasC, minConc: mc, alert: alert, matched: !!o,
        pz: pz || null, pzCheaper: pzCheaper, sg: sg, sgCheaper: sgCheaper, ocp: ocp, ocpCheaper: ocpCheaper,
        cerp: cerp, paraph: paraph, paraphCheaper: paraphCheaper,
        pcat: pcat, pcatRatio: pcatRatio, pcatVerif: pcatVerif, catOpso: catOpso,
        leclerc: leclerc, drakkars: drakkars, pub: pub, sousRayon: sousRayon,
        mvt: mvt, mvtPct: mvtPct, monte: mvtPct >= 20 && mvt >= SEUIL_PLACES, ecart: ecart
      };
    }

    items = (window.OFFILOG_BEST || []).map(mapItem);

    // ── Tout le catalogue (OPSO uniquement, brief 29/09/2026) ──────────────
    // Union avec OFFILOG_LIVE (8 498 produits) : on ajoute les EAN absents des
    // meilleures ventes, avec leur prix live, leur rayon (table LIVE_CAT_MAP),
    // leur photo, leur marque. Sans rang de vente → en fin de tri « ventes ».
    if (OPSO && window.OFFILOG_LIVE && window.OFFILOG_LIVE.length) {
      var bestEans = new Set();
      items.forEach(function (it) { if (it.ean) bestEans.add(String(it.ean)); });
      // Une meilleure vente absente du relevé complet n'est plus vendue sur
      // Offilog (767 au relevé du 30/09/2026) : on ne la montre pas à OPSO avec
      // un prix d'un autre mois.
      var liveIds = new Set();
      window.OFFILOG_LIVE.forEach(function (p) { liveIds.add(String(p.id)); });
      items = items.filter(function (it) { return liveIds.has(String(it.id)); });
      bestEans = new Set();
      var bestIds = new Set();
      items.forEach(function (it) { if (it.ean) bestEans.add(String(it.ean)); bestIds.add(String(it.id)); });
      var extra = [];
      window.OFFILOG_LIVE.forEach(function (p) {
        if (p.ean && bestEans.has(String(p.ean))) return; // déjà dans les meilleures ventes
        if (bestIds.has(String(p.id))) return;           // idem, EAN changé entre deux relevés
        var b2 = {
          id: 'live-' + p.id, name: p.nom, brand: p.marque, ean: p.ean, img: p.img,
          cat: LIVE_CAT_MAP[p.cat] != null ? LIVE_CAT_MAP[p.cat] : '', url: p.url,
          price: livePrix ? numOr0(livePrix[p.id]) : 0, rank: 0
        };
        extra.push(mapItem(b2));
      });
      items = items.concat(extra);
    }

    byEan = new Map();
    itemsById = new Map();
    items.forEach(function (it) { if (it.ean) byEan.set(String(it.ean), it); itemsById.set(String(it.id), it); });
    idxBuilt = true;
  }
  // Accès en LECTURE aux produits de l'écran (même classement, mêmes prix, mêmes tarifs labo) : lu par le catalogue
  // « Le catalogue Offilog » (v2-offilog-vitrine.js). Ne change aucun calcul ; sans meilleures ventes chargées : liste vide.
  V2.offilogItems = function (frais) {
    if (frais) idxBuilt = false;   // des fichiers viennent d'arriver : on reconstruit, comme le fait l'écran lui-même
    if (!idxBuilt && window.OFFILOG_BEST) { try { buildIndex(); } catch (e) {} }
    return items || [];
  };

  function matchChip(it, k) {
    if (k === 'all') return true;
    if (k === 'alerte') return !OPSO && it.alert;         // chip retirée côté OPSO
    if (k === 'avecpcat') return !!it.pcat;
    if (k === 'leclercpub') return it.leclerc > 0;
    if (k === 'farmalinepub') return it.pub.farmaline > 0;
    if (k === 'citypharmapub') return it.pub.citypharma > 0;
    if (k === 'monte') return it.monte;
    return it.cat === k;
  }
  function filteredBase() {
    var q = S.q.trim().toLowerCase();
    var base = items;
    if (q) base = base.filter(function (it) {
      return norm(it.name).indexOf(q) >= 0 || norm(it.brand).indexOf(q) >= 0 || norm(it.ean).indexOf(q) >= 0;
    });
    return base;
  }
  function kPcat(it) { return (it.pcat && !it.pcatVerif && it.pcatRatio != null) ? it.pcatRatio : -1e9; }
  function kMvt(it) { return (it.mkt && it.mkt.prec > 0) ? it.mvt : -1e9; }
  function sorted(list) {
    var a = list.slice();
    var cs = S.cmp ? cmpSrc(S.cmp) : null;
    if (cs) {
      // Un concurrent est choisi : le plus gros écart (en euros, quel que soit le sens) d'abord ; sans écart calculable, à la fin.
      a.sort(function (x, y) { var ex = cmpEcart(x, cs), ey = cmpEcart(y, cs); return (ey ? Math.abs(ey.d) : -1) - (ex ? Math.abs(ex.d) : -1) || (x.rank || 1e9) - (y.rank || 1e9); });
      return a;
    }
    if (S.sort === 'prix_asc') a.sort(function (x, y) { return (x.price || 1e9) - (y.price || 1e9); });
    else if (S.sort === 'prix_desc') a.sort(function (x, y) { return (y.price || 0) - (x.price || 0); });
    // Progression : le plus fort gain d'abord, compté en PLACES — c'est ce que la
    // pastille de la carte affiche. Trier sur le pourcentage donnait une grille qui
    // semblait mal triée (4 333 places au-dessus de 1 524, puis 3 318). Un produit sans relevé
    // précédent n'a PAS un mouvement de 0 — il n'en a pas : il part en fin de liste
    // au lieu de se mêler aux produits réellement stables.
    else if (S.sort === 'mvt') a.sort(function (x, y) { return kMvt(y) - kMvt(x) || (x.rank || 1e9) - (y.rank || 1e9); });
    // Écart concurrent : l'alerte la plus grave d'abord (en euros sous ton achat).
    // Jamais côté OPSO — la chip/tri/badge disparaissent avec elle (brief §4).
    else if (!OPSO && S.sort === 'ecart') a.sort(function (x, y) { return (y.ecart || 0) - (x.ecart || 0) || x.rank - y.rank; });
    // Plus fort écart au prix catalogue : le plus grand pourcentage sous le prix catalogue d'abord ;
    // les produits « à vérifier » ou sans prix catalogue partent en fin de liste (on ne les cache pas).
    else if (!SANS_PCAT && S.sort === 'pcat') a.sort(function (x, y) { return kPcat(y) - kPcat(x) || (x.rank || 1e9) - (y.rank || 1e9); });
    // ventes : sans rang connu (catalogue complet OPSO, brief §1), le produit
    // passe APRÈS les classés — jamais « avant le n°1 » comme le ferait un rang 0.
    else a.sort(function (x, y) { return (x.rank || 1e9) - (y.rank || 1e9); });
    return a;
  }
  function counts(base) {
    var c = { all: base.length, alerte: 0, avecpcat: 0, leclercpub: 0, farmalinepub: 0, citypharmapub: 0, monte: 0 };
    CHIPS.forEach(function (ch) { if (c[ch.k] == null) c[ch.k] = 0; });
    for (var i = 0; i < base.length; i++) {
      var it = base[i];
      // Compteurs de chips : ne comptent que ce qui est réellement affiché —
      // it.leclerc/it.drakkars sont déjà à 0 côté OPSO quand le prix ne
      // qualifie pas (voir buildIndex), et pzCheaper/alert n'existent pas
      // côté OPSO (SANS_PHARMAZON, achat toujours à 0).
      if (!OPSO && it.alert) c.alerte++;
      if (it.pcat) c.avecpcat++;
      if (it.leclerc > 0) c.leclercpub++;
      if (it.pub.farmaline > 0) c.farmalinepub++;
      if (it.pub.citypharma > 0) c.citypharmapub++;
      if (it.monte) c.monte++;
      if (c[it.cat] != null) c[it.cat]++;
    }
    return c;
  }

  // ── Les chiffres de la tête de page ───────────
  // ⚠️ TOUT est compté sur les données réellement chargées. Aucun chiffre
  // marketing recopié du site offilog.fr : un nombre affiché ici doit pouvoir
  // se retrouver en comptant les objets à l'écran.
  function brandStats() {
    var marques = Object.create(null), nm = 0;
    var nOff = 0, nPhoto = 0, nPrix = 0;
    for (var i = 0; i < items.length; i++) {
      var it = items[i];
      if (it.brand && !marques[it.brand]) { marques[it.brand] = 1; nm++; }
      if (it.achat > 0) nOff++;
      if (it.price > 0) nPrix++;
      if (it.img) nPhoto++;
    }
    // pourcentage médian sous le prix catalogue : COMPTÉ sur les produits chargés, hors « à vérifier »
    var pr = [];
    for (var j = 0; j < items.length; j++) { var q = items[j]; if (q.pcat && !q.pcatVerif && q.pcatRatio != null) pr.push(q.pcatRatio); }
    pr.sort(function (a, b) { return a - b; });
    var med = pr.length ? (pr.length % 2 ? pr[(pr.length - 1) / 2] : (pr[pr.length / 2 - 1] + pr[pr.length / 2]) / 2) : null;
    return { nProd: items.length, nMarques: nm, nOff: nOff, nPrix: nPrix, nPhoto: nPhoto, pcMed: med, pcN: pr.length };
  }

  // La tête de marque : le logo, le dégradé relevé dessus, et ce que la
  // sélection contient vraiment. Pas de baratin — trois nombres et une phrase.
  // Les conditions commerciales (prix d'achat, marge) vivent dans un fichier
  // protégé, hors dépôt public. Si la session ne permet pas de le lire, l'écran
  // le DIT : un « 0 » silencieux passerait pour un vrai résultat.
  function condKO() {
    try {
      var ko = V2.donneesProtegeesKO ? V2.donneesProtegeesKO() : [];
      if (OPSO) return ko.indexOf('offilogbestprix') >= 0 || ko.indexOf('offiloglivprix') >= 0;
      return ko.indexOf('offilogcond') >= 0 || ko.indexOf('offilogbestprix') >= 0;
    } catch (e) { return false; }
  }
  function bandeauCond() {
    if (!condKO()) return '';
    // Côté OPSO il n'existe pas de « prix d'achat » : le message parle du
    // prix Offilog lui-même, pas d'une condition Intégral.
    if (OPSO) {
      return '<div class="off-cond-ko">' + ICO('alert', 18, 2) +
        '<span><b>Les prix Offilog ne sont pas chargés.</b> Le catalogue et son rayon ' +
        's\'affichent, mais les prix sont indisponibles pour l\'instant. Reconnectez-vous si ça persiste.</span></div>';
    }
    return '<div class="off-cond-ko">' + ICO('alert', 18, 2) +
      '<span><b>Vos prix d\'achat ne sont pas chargés.</b> Le catalogue et les prix ' +
      'publics s\'affichent, mais la comparaison avec votre prix Offilog est indisponible ' +
      'pour l\'instant. Reconnecte-toi si ça persiste.</span></div>';
  }

  // Accès de TEST au site Offilog — côté OPSO seulement (V2_BRAND.opso).
  // L'identifiant et le mot de passe vivent dans un réglage PROTÉGÉ
  // (opso-offilog-acces.js, seau donnees-protegees, clé opsooffilogacces) :
  // jamais dans le dépôt public, et lisibles seulement une fois connecté.
  // Réglage absent ou refusé → le bloc ne s'affiche pas, sans erreur.
  function accesTest() {
    var A = OPSO ? window.OPSO_OFFILOG_ACCES : null;
    if (!A || !A.url || !A.identifiant || !A.mdp) return '';
    function ligne(k, l, v) {
      return '<div class="offa-l"><span>' + l + '</span><b class="mono">' + esc(v) + '</b>' +
        '<button type="button" class="offa-cp" onclick="V2.offCopieAcces(\'' + k + '\', this)">Copier</button></div>';
    }
    return '<div class="offa">' +
      '<div class="offa-t"><b>Accès de test Offilog</b><span>Pour découvrir la plateforme avec ses vrais prix.</span></div>' +
      ligne('identifiant', 'Identifiant', A.identifiant) +
      ligne('mdp', 'Mot de passe', A.mdp) +
      '<a class="offa-go" href="' + esc(A.url) + '" target="_blank" rel="noopener">Ouvrir Offilog ' + ICO('chev', 16, 2) + '</a>' +
    '</div>';
  }
  V2.offCopieAcces = function (k, btn) {
    var A = window.OPSO_OFFILOG_ACCES, v = A && A[k];
    if (!v || !navigator.clipboard) return;
    navigator.clipboard.writeText(String(v)).then(function () {
      btn.textContent = 'Copié';
      setTimeout(function () { btn.textContent = 'Copier'; }, 1600);
    }, function () {});
  };

  function brandHead() {
    var st = brandStats();
    function n(v, l, d) {
      return '<div class="offb-n"><b class="mono">' + V2.fmtNum(v) + '</b>' +
        '<span>' + l + '</span>' + (d ? '<em>' + d + '</em>' : '') + '</div>';
    }
    return '<div class="offb">' +
        '<div class="offb-bar" aria-hidden="true"></div>' +
        '<div class="offb-in">' +
          '<div class="offb-id">' +
            '<img class="offb-logo" src="' + MOD_BASE + 'logos/offilog.png" width="444" height="70" ' +
              'alt="Offilog" decoding="async">' +
            '<div class="offb-bl">La centrale parapharmacie d\'Intégral</div>' +
          '</div>' +
          '<div class="offb-ns">' +
            (OPSO
              ? n(st.nProd, 'produits', 'catalogue complet')
              : n(st.nProd, 'produits suivis', 'les meilleures ventes')) +
            (OPSO
              ? n(st.nPrix, 'à prix Offilog connu', 'prix affiché')
              : n(st.nOff, 'à votre prix d\'achat', 'prix Offilog connu')) +
            n(st.nMarques, 'marques', 'dans la sélection') +
            (st.pcN > 0 ? '<div class="offb-n"><b class="mono">' + Math.round(st.pcMed * 100) + ' %</b>' +
              '<span>sous le prix catalogue</span><em>médiane sur ' + V2.fmtNum(st.pcN) + ' produits</em></div>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
  }

  // Les SOUS-RAYONS du rayon sélectionné : pastilles fines, triées par
  // volume. Elles n'apparaissent qu'un rayon choisi — 41 pastilles d'un coup
  // seraient un menu, pas un linéaire.
  function sousRayons(dispo) {
    var libs = Object.keys(dispo);
    if (libs.length < 2) return '';
    libs.sort(function (a, b) { return dispo[b] - dispo[a]; });
    var out = '';
    for (var i = 0; i < libs.length; i++) {
      var l = libs[i], on = (S.sous === l) ? ' on' : '';
      out += '<button type="button" class="offsr' + on + '" onclick="V2.offSous(\'' + esc(l).replace(/'/g, "\\'") + '\')">' +
        esc(l) + '<i class="mono">' + V2.fmtNum(dispo[l]) + '</i></button>';
    }
    return '<div class="offsr-w">' + out + '</div>';
  }

  // Les rayons : on entre dans Offilog par le linéaire, pas par un menu de
  // filtres replié. Un rayon vide ne s'affiche pas.
  function rayons(c) {
    var out = '', tot = c.all || 0;
    var onAll = (S.chip === 'all') ? ' on' : '';
    out += '<button type="button" class="offr offr-all' + onAll + '" onclick="V2.offFilter(\'all\')">' +
      '<span class="offr-l">Tout le rayon</span>' +
      '<span class="offr-n mono">' + V2.fmtNum(tot) + '</span></button>';
    for (var i = 0; i < RAYONS.length; i++) {
      var r = RAYONS[i], n = c[r.k] || 0;
      if (!n) continue;
      var on = (S.chip === r.k) ? ' on' : '';
      out += '<button type="button" class="offr' + on + '" onclick="V2.offFilter(\'' + r.k + '\')">' +
        '<span class="offr-l">' + esc(r.label) + '</span>' +
        '<span class="offr-s">' + esc(r.sub) + '</span>' +
        '<span class="offr-n mono">' + V2.fmtNum(n) + '</span></button>';
    }
    return '<div class="offr-w">' + out + '</div>';
  }

  // ── Verdict band ──────────────────────────────
  // Message limpide : « où suis-je battu / où suis-je bon ». On mène avec l'alerte
  // (concurrent public sous ton prix d'achat IP — rouge SACRÉ), puis « bien placé »
  // (vert). Les autres chiffres (total / prix moyen / réf. croisées) passent en
  // petit, discrets, sous les deux tuiles-verdict.
  function verdictBand(list) {
    var n = list.length, nAlert = 0, nMatch = 0, nGood = 0, pSum = 0, pN = 0;
    for (var i = 0; i < list.length; i++) {
      var it = list[i];
      if (it.alert) nAlert++;
      if (it.matched) nMatch++;
      if (it.achat > 0 && it.minConc > 0 && !it.alert) nGood++;   // « bien placé » = produit réellement comparé (achat + prix concurrent) où ton achat tient (avant : comptait des produits jamais comparés)
      if (it.price > 0) { pSum += it.price; pN++; }
    }
    // Tuile ALERTE (rouge) — cliquable : filtre direct sur les produits battus.
    var alertActive = S.chip === 'alerte', nonCalc = !OPSO && !cl1AchatsChargés();   // sans prix d'achat, 0 voudrait dire « non calculé »
    var alertTile = '<button type="button" class="off-verdict off-verdict-bad' + (nAlert > 0 ? ' hot' : ' cold') + (alertActive ? ' active' : '') +
        '" onclick="V2.offFilter(\'' + (alertActive ? 'all' : 'alerte') + '\')" ' +
        'title="Produits où un prix public concurrent passe sous votre prix d\'achat IP">' +
        '<span class="off-verdict-ic">' + ICO('alert', 20, 2) + '</span>' +
        '<span class="off-verdict-txt">' +
          '<span class="off-verdict-v mono" data-count>' + (nonCalc ? '—' : V2.fmtNum(nAlert)) + '</span>' +
          '<span class="off-verdict-l">' + (nonCalc ? 'non calculé : nos prix d\'achat ne sont pas chargés' : (nAlert > 1 ? 'produits où un concurrent est moins cher que notre prix d\'achat' : 'produit où un concurrent est moins cher que notre prix d\'achat')) + '</span>' +
        '</span>' +
        '<span class="off-verdict-go">' + (alertActive ? 'Tout revoir' : 'Les voir') + ' ' + ICO('chev', 15, 2.2) + '</span>' +
      '</button>';
    // Tuile BIEN PLACÉ (vert) — calme, informative.
    var goodTile = '<div class="off-verdict off-verdict-ok">' +
        '<span class="off-verdict-ic">' + ICO('check', 20, 2.4) + '</span>' +
        '<span class="off-verdict-txt">' +
          '<span class="off-verdict-v mono" data-count>' + (nonCalc ? '—' : V2.fmtNum(nGood)) + '</span>' +
          '<span class="off-verdict-l">' + (nonCalc ? 'non calculé : nos prix d\'achat ne sont pas chargés' : 'produits comparés où notre prix d\'achat tient face aux prix publics') + '</span>' +
        '</span>' +
      '</div>';
    // Ligne secondaire discrète : total, prix moyen, réf. croisées.
    var meta = '<div class="off-verdict-meta">' +
        '<span><b class="mono">' + V2.fmtNum(n) + '</b> produits suivis</span>' +
        '<span class="off-dot">·</span>' +
        '<span>prix Offilog moyen <b class="mono">' + (pN ? V2.fmtEur(pSum / pN) : '—') + '</b></span>' +
        '<span class="off-dot">·</span>' +
        '<span><b class="mono">' + V2.fmtNum(nMatch) + '</b> produits comparés aux concurrents (prix publics au dernier relevé)</span>' +
      '</div>';
    return '<div class="off-verdict-wrap">' + alertTile + goodTile + '</div>' + meta;
  }

  // ── Squelette de grille (forme des futures cartes) ──
  // Remplace le spinner sur la surface lourde ; shimmer global (.mo-skeleton)
  function skeletonGrid(n) {
    var one =
      '<div class="off-sk-card">' +
        '<div class="off-sk-media mo-skeleton"></div>' +
        '<div class="off-sk-body">' +
          '<div class="off-sk-line mo-skeleton" style="width:42%"></div>' +
          '<div class="off-sk-line mo-skeleton" style="width:88%"></div>' +
          '<div class="off-sk-line mo-skeleton" style="width:64%"></div>' +
          '<div class="off-sk-price mo-skeleton"></div>' +
        '</div>' +
      '</div>';
    var out = '';
    for (var i = 0; i < (n || 12); i++) out += one;
    return '<div class="off-grid" aria-busy="true">' + out + '</div>';
  }

  // ── Carte produit (grille, avec photo) ────────
  function card(it) {
    var sel = (S.sel != null && String(it.id) === String(S.sel)) ? ' sel' : '';
    var img = it.img
      ? '<img class="off-card-img" data-imgprod src="' + esc(it.img) + '" loading="lazy" alt="">'
      : '<div class="off-card-noimg">' + ICO('pill', 30, 1.4) + '</div>';
    var onMkt = mktSel.has(String(it.id));
    var alertCls = it.alert ? ' alert' : '';
    // alerte prix (rouge SACRÉ) : un concurrent public passe SOUS ton prix d'achat IP.
    // pastille dédiée dans le coin média + rappel chiffré sous le prix.
    // Mouvement visible dans la grille, au même seuil relatif que le filtre.
    var mvtFlag = '';
    if (Math.abs(it.mvt) >= SEUIL_PLACES && (it.mvtPct >= 20 || it.mvtPct <= -20)) {
      var up = it.mvtPct > 0, nb = Math.abs(it.mvt);
      mvtFlag = '<span class="off-mvt' + (up ? ' up' : ' down') + ' mono" title="' +
        (up ? 'Gagne ' : 'Perd ') + nb + ' place' + (nb > 1 ? 's' : '') +
        ' au classement des ventes depuis le relevé précédent (n°' + it.mkt.prec + ' vers n°' + it.rank + ')">' +
        (up ? '\u25B2' : '\u25BC') + ' ' + V2.fmtNum(nb) + '</span>';
    }
    var alertFlag = it.alert
      ? '<span class="off-card-flag" title="Un concurrent est moins cher que votre prix d\'achat">' + ICO('alert', 13, 2.2) + ' Alerte prix</span>' : '';
    var concBelow = it.alert && it.minConc > 0
      ? '<span class="off-card-conc mono" title="Un concurrent public passe sous votre prix d\'achat Intégral">conc. ' + V2.fmtEur(it.minConc) + (it.achat > 0 ? ' &lt; achat ' + V2.fmtEur(it.achat) : '') + '</span>' : '';
    // Pas de rang de vente (catalogue complet OPSO, brief §1) : aucune pastille
    // « #0 » — la ligne rang/mouvement reste vide plutôt que fausse.
    var rankHtml = it.hasRank ? '<span class="off-rank mono">#' + it.rank + '</span>' : '';
    return '<div class="off-card' + sel + alertCls + '" data-id="' + esc(it.id) + '" onclick="V2.offSelect(\'' + esc(it.id) + '\')">' +
      '<div class="off-card-media">' +
        (rankHtml || mvtFlag ? '<span class="off-rankrow">' + rankHtml + mvtFlag + '</span>' : '') +
        '<button class="off-mkt-add' + (onMkt ? ' on' : '') + '" aria-pressed="' + (onMkt ? 'true' : 'false') + '" onclick="event.stopPropagation();V2.offMktToggle(\'' + esc(it.id) + '\',this)" title="' + (onMkt ? 'Retirer de la fiche marketing' : 'Ajouter à la fiche marketing') + '">' + ICO(onMkt ? 'check' : 'plus', 15) + '</button>' +
        img +
        alertFlag +
      '</div>' +
      '<div class="off-card-body">' +
        (it.brand ? '<div class="off-card-brand">' + esc(it.brand) + '</div>' : '<div class="off-card-brand">&nbsp;</div>') +
        '<div class="off-card-name">' + esc(it.name) + '</div>' +
        '<div class="off-card-price mono">' + colleEuro((it.price > 0 ? V2.fmtEur(it.price) + '<span class="cl1-lb">prix Offilog</span>' : '<span class="cl1-lb">prix Offilog non connu</span>') +
          (it.pz && it.pz.price > 0 ? '<span class="off-card-pz' + (it.pzCheaper ? ' win' : '') + '">Pharmazon ' + V2.fmtEur(it.pz.price) + '</span>' : '') +
          (it.sg && it.sg.price > 0 ? '<span class="off-card-pz' + (it.sgCheaper ? ' win' : '') + '" title="Tarif d\'achat Sagitta (HT)">Sagitta ' + V2.fmtEur(it.sg.price) + '</span>' : '') +
          (it.ocp && it.ocp.price > 0 ? '<span class="off-card-pz' + (it.ocpCheaper ? ' win' : '') + '" title="Prix net OCP, catalogue Les Incontournables (HT)">OCP ' + V2.fmtEur(it.ocp.price) + '</span>' : '') +
          (it.cerp && it.cerp.price > 0 ? '<span class="off-card-pz" title="' + esc(cerpTip(it.cerp)) + '">' + esc(cerpLabel(it.cerp)) + '</span>' : '') +
          (it.paraph && it.paraph.price > 0 ? '<span class="off-card-pz' + (it.paraphCheaper ? ' win' : '') + '" title="Net HT de la centrale Paraph, catalogue ' + (it.paraph.annee || '') + ' · prix tarif ' + V2.fmtEur(it.paraph.ppht) + ' · net HT ' + V2.fmtEur(it.paraph.price) + '">' + esc(paraphLabel(it.paraph)) + '</span>' : '') +
          (it.leclerc > 0 ? '<span class="off-card-lec' + (it.achat > 0 && it.leclerc < it.achat ? ' bad' : '') + '" title="Prix de vente au public chez E.Leclerc (TTC)">prix public E.Leclerc ' + V2.fmtEur(it.leclerc) + '</span>' : '') +
          (it.drakkars > 0 ? '<span class="off-card-drk" title="Prix de vente au public chez Pharmacie des Drakkars (TTC) · relevé du ' + esc(majLabel(window.DRAKKARS_PUB_MAJ)) + '">Drakkars ' + V2.fmtEur(it.drakkars) + (vieilleDate(window.DRAKKARS_PUB_MAJ) ? ' · relevé le ' + esc(vieilleDate(window.DRAKKARS_PUB_MAJ)) : '') + '</span>' : '') +
          PUBS.map(function (P) {
            return it.pub[P.k] > 0 ? '<span class="off-card-pub" style="--c:' + P.color + '" title="' + P.tip + ' · relevé du ' + esc(majLabel(window[P.g + '_MAJ'])) + '">' + P.label + ' ' + V2.fmtEur(it.pub[P.k]) + (vieilleDate(window[P.g + '_MAJ']) ? ' · relevé le ' + esc(vieilleDate(window[P.g + '_MAJ'])) : '') + '</span>' : '';
          }).join('') +
          concBelow) + '</div>' + cmpLine(it) + pcatLine(it) +
      '</div>' +
    '</div>';
  }

  // Prix catalogue du laboratoire + écart : une ligne sous le prix Offilog. Sans prix
  // catalogue : rien (ni tiret ni case vide). « à vérifier » : pastille neutre, pas de couleur de victoire.
  function pcatPill(it) {
    if (it.pcatRatio == null) return '';
    var pct = Math.round(it.pcatRatio * 100);
    var txt = (pct > 0 ? '\u2212' : (pct < 0 ? '+' : '')) + Math.abs(pct) + ' %';
    if (it.pcatVerif) return '<span class="off-pcat-pill chk" title="Écart de ' + txt + ' à vérifier : sources en désaccord ou écart inhabituel">à vérifier</span>';
    return '<span class="off-pcat-pill" title="Le prix Offilog est ' + txt.replace('\u2212', '') + ' sous le prix catalogue du laboratoire">' + txt + '</span>';
  }
  function pcatLine(it) {
    if (it.catOpso) return '<div class="off-card-cat mono"><span title="Prix catalogue du laboratoire (HT)">Catalogue ' + V2.fmtEur(it.catOpso.prix) + '</span><span class="off-pcat-pill" title="Écart entre le prix Offilog et le prix catalogue du laboratoire">\u2212' + Math.round(it.catOpso.ratio * 100) + ' %</span></div>';
    if (!it.pcat) return '';
    return '<div class="off-card-cat mono"><span title="Prix catalogue du laboratoire (HT)">' + (it.pcatVerif ? 'Cat.' : 'Catalogue') + ' ' + V2.fmtEur(it.pcat.prix) + '</span>' + pcatPill(it) + '</div>';
  }
  // Volet de détail : prix HT, année du tarif, recoupement, source retenue, pourcentage.
  function pcatBlock(it) {
    var c = it.pcat;
    if (!c) return '';
    var sub = [c.annee ? 'tarif ' + c.annee : 'tarif sans date',
      c.nb > 1 ? 'recoupé par ' + c.nb + ' sources' : 'une seule source'];
    if (c.src) sub.push('source retenue : ' + esc(c.src));
    var maj = majLabel(window.OFFILOG_PRIX_CAT_MAJ);
    if (maj) sub.push('relevé du ' + esc(maj));
    return '<div class="off-pcat">' +
      '<div class="off-pcat-l">Prix catalogue</div>' +
      '<div class="off-pcat-row"><b class="mono">' + V2.fmtEur(c.prix) + '</b><span class="mono">HT</span>' + pcatPill(it) + '</div>' +
      '<div class="off-pcat-sub">' + sub.join(' · ') + '</div>' +
      (c.niveau === 'conteste' ? '<div class="off-pcat-sub">Les tarifs reçus ne s\'accordent pas : prix à vérifier.</div>' : '') +
    '</div>';
  }

  // ── Inspecteur DÉTAIL ─────────────────────────
  // Lignes du volet de détail pour Farmaline, Maxi Para, Cap 3000 (public TTC), avec la date du relevé.
  function pubRows(it) {
    return PUBS.map(function (P) {
      var v = it.pub[P.k];
      if (!(v > 0)) return '';
      var bel = it.achat > 0 && v < it.achat;
      var dl = it.achat > 0 ? (v - it.achat) : 0;
      var mj = majLabel(window[P.g + '_MAJ']);
      return '<div class="off-cmp-row' + (bel ? ' below' : '') + '">' +
        '<span class="off-cmp-src"><span class="dot" style="background:' + P.color + '"></span>' + P.long +
          (mj ? ' <i style="font-weight:500">· relevé du ' + esc(mj) + '</i>' : '') + '</span>' +
        '<span class="off-cmp-price ' + (bel ? 'bad' : '') + ' mono">' + V2.fmtEur(v) + '</span>' +
        (it.achat > 0 ? '<span class="off-cmp-delta ' + (bel ? 'bad' : 'ok') + '">' + (dl >= 0 ? '+' : '') + V2.fmtEur(dl) + '</span>' : '<span class="off-cmp-delta"></span>') +
      '</div>';
    }).join('');
  }
  function priceCmpRows(it) {
    if (!it.matched) {
      return '<div class="off-cmp-row muted"><span class="off-cmp-na">Pas de données concurrents pour ce produit (hors périmètre veille).</span></div>' + pubRows(it);
    }
    // ligne de référence : le prix d'achat IP sert de seuil — tout ce qui passe dessous est en rouge
    var ref = it.achat > 0
      ? '<div class="off-cmp-ref"><span class="off-cmp-src"><span class="dot" style="background:var(--ip-blue)"></span>Votre achat IP (HT)</span>' +
          '<span class="off-cmp-price mono">' + V2.fmtEur(it.achat) + '</span><span class="off-cmp-delta"></span></div>' : '';
    var rows = CONC.map(function (src) {
      var v = numOr0(it.conc[src.key]);
      if (v <= 0) return '<div class="off-cmp-row muted"><span class="off-cmp-src"><span class="dot" style="background:' + src.color + '"></span>' + src.label + '</span><span class="off-cmp-na">prix non connu</span><span class="off-cmp-delta"></span></div>';
      var below = it.achat > 0 && v < it.achat;
      var delta = it.achat > 0 ? (v - it.achat) : 0;
      return '<div class="off-cmp-row' + (below ? ' below' : '') + '">' +
        '<span class="off-cmp-src"><span class="dot" style="background:' + src.color + '"></span>' + src.label + '</span>' +
        '<span class="off-cmp-price ' + (below ? 'bad' : '') + ' mono">' + V2.fmtEur(v) + '</span>' +
        (it.achat > 0 ? '<span class="off-cmp-delta ' + (below ? 'bad' : 'ok') + '">' + (delta >= 0 ? '+' : '') + V2.fmtEur(delta) + '</span>' : '<span class="off-cmp-delta"></span>') +
      '</div>';
    }).join('');
    // le relevé FRAIS de l'API e.leclerc (3 754 EAN) prime sur l'ancien
    // prix_leclerc porté par OFFILOG (918 EAN, juin) — on n'affiche pas deux
    // lignes Leclerc qui se contrediraient.
    var lec = '';
    if (it.leclerc > 0 && numOr0(it.conc['prix_leclerc']) <= 0) {
      var below = it.achat > 0 && it.leclerc < it.achat;
      var d = it.achat > 0 ? (it.leclerc - it.achat) : 0;
      lec = '<div class="off-cmp-row' + (below ? ' below' : '') + '">' +
        '<span class="off-cmp-src"><span class="dot" style="background:#0066B3"></span>E.Leclerc (public TTC)</span>' +
        '<span class="off-cmp-price ' + (below ? 'bad' : '') + ' mono">' + V2.fmtEur(it.leclerc) + '</span>' +
        (it.achat > 0 ? '<span class="off-cmp-delta ' + (below ? 'bad' : 'ok') + '">' + (d >= 0 ? '+' : '') + V2.fmtEur(d) + '</span>' : '<span class="off-cmp-delta"></span>') +
      '</div>';
    }
    // Pharmacie des Drakkars (public TTC), avec la date du relevé — brief §2.
    var drk = '';
    if (it.drakkars > 0) {
      var belowD = it.achat > 0 && it.drakkars < it.achat;
      var dD = it.achat > 0 ? (it.drakkars - it.achat) : 0;
      var majD = majLabel(window.DRAKKARS_PUB_MAJ);
      drk = '<div class="off-cmp-row' + (belowD ? ' below' : '') + '">' +
        '<span class="off-cmp-src"><span class="dot" style="background:#5E6673"></span>Pharmacie des Drakkars (public TTC)' +
          (majD ? ' <i style="font-weight:500">· relevé du ' + esc(majD) + '</i>' : '') + '</span>' +
        '<span class="off-cmp-price ' + (belowD ? 'bad' : '') + ' mono">' + V2.fmtEur(it.drakkars) + '</span>' +
        (it.achat > 0 ? '<span class="off-cmp-delta ' + (belowD ? 'bad' : 'ok') + '">' + (dD >= 0 ? '+' : '') + V2.fmtEur(dD) + '</span>' : '<span class="off-cmp-delta"></span>') +
      '</div>';
    }
    return ref + rows + lec + drk + pubRows(it);
  }
  // Lignes du bloc « Prix d'achat » : triées du moins cher au plus cher (à prix égal, Offilog d'abord).
  function achatLignes(it) {
    var L = [];
    if (it.price > 0) L.push({ n: 'Offilog', p: it.price, ref: true, sub: 'prix en ligne' });
    if (it.pz && it.pz.price > 0) L.push({ n: 'Pharmazon', p: it.pz.price, sub: it.pz.labo ? esc(it.pz.labo) : 'tarif B2B' });
    if (it.sg && it.sg.price > 0) L.push({ n: 'Sagitta', p: it.sg.price, sub: sgMajLabel() ? 'tarif du ' + sgMajLabel() : 'tarif' });
    if (it.ocp && it.ocp.price > 0) L.push({ n: 'OCP', p: it.ocp.price, sub: 'sept-déc 2026' });
    if (it.cerp && it.cerp.price > 0) L.push({ n: 'CERP', neutre: true, p: it.cerp.price, sub: esc(it.cerp.periode) + (it.cerp.qte > 0 ? ' · dès ' + it.cerp.qte : '') + ' · prix tarif ' + V2.fmtEur(it.cerp.ppht) + ' · net HT' });
    if (it.paraph && it.paraph.price > 0) L.push({ n: 'Paraph', p: it.paraph.price, sub: 'catalogue ' + (it.paraph.annee || '') + ' · prix tarif ' + V2.fmtEur(it.paraph.ppht) + ' · net HT' });
    // CERP : repère neutre (offre du mois, quantité minimale) — toujours en dernier, sans écart ni couleur.
    return L.sort(function (x, y) { return ((x.neutre ? 1 : 0) - (y.neutre ? 1 : 0)) || (x.p - y.p) || ((y.ref ? 1 : 0) - (x.ref ? 1 : 0)); });
  }
  function achatBlock(it) {
    var L = achatLignes(it);
    if (L.length < 2) return '';
    var rows = L.map(function (x) {
      var d = x.p - it.price, pct = it.price > 0 ? Math.round(d / it.price * 100) : 0;
      var below = !x.ref && !x.neutre && it.price > 0 && x.p < it.price;
      var delta = x.ref || x.neutre || !(it.price > 0) ? '<span class="off-cmp-delta"></span>' :
        '<span class="off-cmp-delta ' + (below ? 'bad' : 'ok') + '" style="white-space:nowrap">' + (d >= 0 ? '+' : '−') + V2.fmtEur(Math.abs(d)) + ' · ' + (d >= 0 ? '+' : '−') + Math.abs(pct) + ' %</span>';
      return '<div class="' + (x.ref ? 'off-cmp-ref' : 'off-cmp-row' + (below ? ' below' : '')) + '" data-achat="' + x.n + '">' +
        '<span class="off-cmp-src">' + x.n + ' <i style="font-weight:500">· ' + x.sub + '</i></span>' +
        '<span class="off-cmp-price ' + (below ? 'bad' : '') + ' mono">' + V2.fmtEur(x.p) + '</span>' + delta + '</div>';
    }).join('');
    return '<div class="off-cmp" id="off-achat"><div class="off-cmp-l">Prix d\'achat <span>(HT, écart à Offilog)</span></div>' + rows + '</div>';
  }
  function inspector(it) {
    var img = it.img ? '<div class="off-insp-img"><img data-imgprod src="' + esc(it.img) + '" loading="lazy" alt=""></div>' : '';
    function kpi(l, v, col) { return '<div class="off-kpi"><div class="off-kpi-l">' + l + '</div><div class="off-kpi-v"' + (col ? ' style="color:' + col + '"' : '') + '>' + v + '</div></div>'; }
    // Bloc « Prix d'achat » : une ligne par plateforme qui porte un prix pour CE produit, du moins cher au plus cher.
    // Offilog = référence (mise en évidence), l'écart se lit contre lui. Classes du volet existantes, aucune couleur nouvelle.
    var pzBlock = achatBlock(it);
    var rkDate = (!it.mkt && it.hasRank) ? vieilleDate(window.OFFILOG_BEST_MAJ) : '';   // rang pris dans le classement d'origine (sans relevé du marché) : il porte sa date
    var bc = function (c) { return M1 ? 'var(--ip-blue-d)' : c; };   // CRM : un seul accent, aucun badge chaud ni violet
    var badges = (it.hasRank ? '<span class="off-badge" style="--bc:var(--pil-froid)">#' + it.rank + ' ventes' + (rkDate ? ' <i style="font-weight:500">· classement du ' + esc(rkDate) + '</i>' : '') + '</span>' : '') +
      (it.cat && CHIP_BY_KEY[it.cat] ? '<span class="off-badge" style="--bc:' + bc(CHIP_BY_KEY[it.cat].sc) + '">' + esc(CHIP_BY_KEY[it.cat].label) + '</span>' : '') +
      (it.univers && it.univers !== 'Non classé' ? '<span class="off-badge" style="--bc:' + bc('#6D4FC4') + '">' + esc(it.univers) + '</span>' : '');
    return '<div class="off-insp' + (S.sel != null ? ' open' : '') + '">' +
      '<div class="off-insp-head">' +
        '<div style="min-width:0"><div class="off-insp-name">' + esc(it.name) + '</div>' +
          '<div class="off-insp-sub">' + esc(it.brand || '') + '</div>' +
          '<div class="off-insp-cip mono">EAN ' + esc(it.ean || '—') + '</div></div>' +
        '<button class="off-insp-x" onclick="V2.offSelect(null)" title="Fermer">' + ICO('close', 18, 2) + '</button>' +
      '</div>' +
      '<div class="off-insp-body">' +
        img +
        '<div class="off-badges">' + badges + '</div>' +
        // CRM : plus de tuiles ici (03/12/2026). Prix Offilog, notre prix d'achat et chaque
        // concurrent sont déjà des lignes de « Les concurrents » (concFiche) ; le rayon passe en
        // ligne du bloc « Le marché », ou seul ci-dessous si le produit n'a pas de relevé.
        (M1 ? (!it.mkt && it.sousRayon ? '<div class="off-cmp olm-f off-rayon">' + mktChiffre('Rayon', esc(it.sousRayon), '') + '</div>' : '') :
        '<div class="off-kpi-grid">' +
          kpi('Prix Offilog', it.price > 0 ? V2.fmtEur(it.price) : '—', 'color-mix(in srgb,var(--pil-froid) 70%,black)') +
          kpi('Rayon', it.sousRayon ? esc(it.sousRayon) : '—') +
          // « Achat IP » = notre condition interne : jamais côté OPSO (brief §4).
          (OPSO ? '' : kpi('Achat IP (HT)', it.achat > 0 ? V2.fmtEur(it.achat) : '—', it.achat > 0 ? 'var(--ok)' : 'var(--muted-2)')) +
          kpi('Concurrent le moins cher', it.minConc > 0 ? V2.fmtEur(it.minConc) : '—', '') +
        '</div>') +
        marcheBlock(it) +
        pcatBlock(it) +
        (M1 ? concFiche(it) : pzBlock +
        '<div class="off-cmp"><div class="off-cmp-l">Prix public concurrents <span>(TTC)</span></div>' + priceCmpRows(it) + '</div>') +
        '<div class="off-insp-cta">' +
          (it.url ? '<a class="v2-btn v2-btn-ghost" href="' + esc(it.url) + '" target="_blank" rel="noopener" style="margin-top:8px">Voir sur Offilog</a>' : '') + '</div>' +
      '</div>' +
    '</div>';
  }

  // ── Handlers ──────────────────────────────────
  // photo cassée → gestionnaire unique dans v2-app.js (délégation `error` sur [data-imgprod])

  // FLIP par famille/alertes : on mémorise la position des cartes AVANT le re-render,
  // le passage motion post-render (voir fin de render) rejoue le repositionnement.
  var lecTried = false;
  var flipRects = null;
  function captureCardRects() {
    if (!V2.motion || V2.motion.reduced()) { flipRects = null; return; }
    var grid = document.querySelector('.off-grid');
    if (!grid) { flipRects = null; return; }
    flipRects = new Map();
    var cards = grid.querySelectorAll('.off-card');
    for (var i = 0; i < cards.length; i++) {
      var id = cards[i].getAttribute('data-id');
      if (id != null) flipRects.set(String(id), cards[i].getBoundingClientRect());
    }
  }

  V2.offSous = function (label) {
    S.sous = (S.sous === label) ? '' : label;   // re-cliquer désélectionne
    S.page = 0; S.nShow = 0;
    V2.render();
  };
  V2.offFilter = function (k) {
    S.sous = '';
    captureCardRects(); // repositionnement fluide des cartes qui restent visibles
    S.chip = k; S.page = 0; S.nShow = 0;
    // si on choisit une catégorie (hors verdicts), on ouvre les filtres avancés pour rester cohérent
    if (k !== 'all' && k !== 'alerte') S.adv = true;
    V2.render();
  };
  V2.offToggleAdv = function () { S.adv = !S.adv; V2.render(); };
  // Écran d'arrivée : « Trouver », « Comparer » et « Le catalogue Offilog » ouvrent leur choix sous les portes.
  V2.offPorte = function (k) {
    S.porte = (k === 'comparer' || k === 'catalogue') ? k : 'trouver'; S.nShow = 0;
    if (S.porte === 'comparer' && S.sens === 'tous' && !S.sensChoisi) S.sens = 'moins';   // « Comparer » s'ouvre sur ce qui compte : où un concurrent est moins cher
    if (S.porte !== 'comparer') { S.cmp = ''; if (!S.sensChoisi) S.sens = 'tous'; }
    V2.render();
  };
  // Retour aux trois portes : on efface ce qui avait été choisi (recherche, rayon, tri, comparaison).
  V2.offAccueil = function () {
    S.chip = 'all'; S.q = ''; S.page = 0; S.nShow = 0; S.sort = 'ventes'; S.sous = ''; S.cmp = ''; S.sens = 'tous'; S.adv = false; S.porte = ''; S.sensChoisi = false;
    V2.render();
    try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) {}
  };
  var _offSearchTimer = null;   // 11/09/2026 — perf : re-rendu 120 ms après la dernière touche
  V2.offSearch = function (val) {
    S.q = val || ''; S.page = 0; S.nShow = 0;
    // 26/11/2026 — sujet 20 : au téléphone le champ est aussi au-dessus de « Comparer » et du « catalogue » ; y taper ouvre « Trouver un produit »
    if (S.q && S.porte !== 'trouver') { S.porte = 'trouver'; S.cmp = ''; if (!S.sensChoisi) S.sens = 'tous'; }
    clearTimeout(_offSearchTimer);
    _offSearchTimer = setTimeout(rerenderKeepFocus, 120);
  };
  V2.offSort = function (v) { S.sort = v; S.page = 0; S.nShow = 0; V2.render(); };
  V2.offPage = function (p) { S.page = p; V2.render(); try { window.scrollTo({ top: 0, behavior: 'instant' }); } catch (e) {} };
  V2.offSelect = function (id) {
    // Onglet « Opportunités » : la ligne cliquée (ou celle dont on ferme la fiche) reste à sa place à l'écran. Le volet resserre
    // la page au-dessus de 1100 px, le haut s'allonge et la liste glissait de ~400 px (mesuré sous WebKit à 1429 px le 18/11/2026).
    var a = id != null ? id : S.sel, q = a == null ? null : '.olo-r[data-opp="' + (window.CSS && CSS.escape ? CSS.escape(String(a)) : String(a)) + '"]';
    var el = q && document.querySelector(q), y0 = el ? el.getBoundingClientRect().top : null;
    S.sel = (id == null || (S.sel != null && String(S.sel) === String(id))) ? null : id;
    V2.render();
    var el2 = y0 != null && document.querySelector(q);
    if (el2) { try { window.scrollBy(0, el2.getBoundingClientRect().top - y0); } catch (e) {} }
  };
  function rerenderKeepFocus() {
    V2.render();
    var inp = document.getElementById('off-search-input');
    if (inp) { inp.focus(); var v = inp.value; try { inp.setSelectionRange(v.length, v.length); } catch (e) {} }
  }

  // ── Fiche marketing parapharma (sélection + PDF peps) ──
  function updateMktBar() {
    var bar = document.getElementById('off-mktbar');
    if (!bar) return;
    var n = mktSel.size;
    bar.classList.toggle('hidden', n === 0);
    var ns = document.getElementById('off-mkt-n');
    if (ns) ns.textContent = n + ' produit' + (n > 1 ? 's' : '');
  }
  V2.offMktToggle = function (id, btn) {
    id = String(id);
    // 26/11/2026 : le nom du bouton suit son état (un second toucher RETIRE le produit)
    var nom = function (on) { if (!btn) return; btn.setAttribute('aria-pressed', on ? 'true' : 'false'); btn.title = on ? 'Retirer de la fiche marketing' : 'Ajouter à la fiche marketing'; if (btn.hasAttribute('aria-label')) btn.setAttribute('aria-label', btn.title); };
    if (mktSel.has(id)) { mktSel.delete(id); if (btn) { btn.classList.remove('on'); btn.innerHTML = ICO('plus', 15); nom(false); } }
    else { mktSel.add(id); if (btn) { btn.classList.add('on'); btn.innerHTML = ICO('check', 15); nom(true); } }
    updateMktBar();
  };
  V2.offMktTitle = function (v) { mktTitle = v; };
  // 26/11/2026 : la croix vidait toute la sélection sans rien dire ; à partir de 3 produits elle demande, et elle dit toujours ce qu'elle a fait
  V2.offMktClear = function () {
    var n = mktSel.size; if (n > 2 && !window.confirm('Retirer les ' + n + ' produits de la fiche marketing ?')) return;
    mktSel.clear(); V2.render();
    if (n && V2.toast) V2.toast(n > 1 ? n + ' produits retirés de la fiche marketing' : '1 produit retiré de la fiche marketing');
  };

  // proxy CORS (weserv) pour que les photos s'affichent dans le PDF/canvas
  function proxImg(u) {
    if (!u) return '';
    return 'https://images.weserv.nl/?url=ssl:' + encodeURIComponent(u.replace(/^https?:\/\//, '')) + '&w=420&output=jpg';
  }
  function mktSelection() {
    var sel = [];
    mktSel.forEach(function (id) { var it = itemsById && itemsById.get(String(id)); if (it) sel.push(it); });
    return sel;
  }
  function mktTitleVal() { return (mktTitle && mktTitle.trim()) ? mktTitle.trim() : 'Notre sélection bien-être'; }

  // HTML du document (partagé aperçu + PDF) — feuille 794px
  function buildMarketingHtml() {
    var sel = mktSelection();
    var title = mktTitleVal();
    var dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    // la mention des prix ne vaut que si au moins une carte en montre un (20/10/2026)
    var avecPrix = sel.some(function (it) { return it.price > 0; });
    var cards = sel.map(function (it) {
      // dataURL local (offilog-img-data.js) si dispo → marche dans le PDF ;
      // sinon URL brute Offilog (affichage écran OK, mais absente du PDF)
      var img = (window.OFFILOG_IMG && window.OFFILOG_IMG[it.id]) ? window.OFFILOG_IMG[it.id] : it.img;
      var price = it.price > 0 ? V2.fmtEur(it.price) : '';
      return '<div style="break-inside:avoid;page-break-inside:avoid;border:1px solid #ECEFF5;border-radius:16px;overflow:hidden;background:#fff;box-shadow:0 2px 8px rgba(16,19,28,.05)">' +
        '<div style="height:148px;background:#FBFCFE;display:flex;align-items:center;justify-content:center;padding:12px">' +
          (img ? '<img crossorigin="anonymous" src="' + esc(img) + '" style="max-width:100%;max-height:100%;object-fit:contain">' : '') +
        '</div>' +
        '<div style="padding:11px 13px 13px">' +
          (it.brand ? '<div style="font-size:8.5px;text-transform:uppercase;letter-spacing:.05em;color:#9AA1B2;font-weight:800">' + esc(it.brand) + '</div>' : '') +
          '<div style="font-size:11.5px;font-weight:700;color:#10131C;line-height:1.32;min-height:30px;margin-top:2px">' + esc((it.name || '').slice(0, 70)) + '</div>' +
          '<div style="display:flex;align-items:baseline;justify-content:space-between;gap:6px;margin-top:8px">' +
            '<span style="font-size:19px;font-weight:800;color:#E0556E;letter-spacing:-.02em">' + esc(price) + '</span>' +
            (it.ean ? '<span style="font-size:8px;color:#9AA1B2;font-family:monospace">' + esc(it.ean) + '</span>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    }).join('');
    return '<div style="font-family:Satoshi,Inter,Arial,sans-serif;width:794px;box-sizing:border-box;padding:36px 38px;background:#fff;color:#10131C">' +
        '<div style="background:linear-gradient(120deg,var(--grp-bleu-6d4fc4,#6D4FC4) 0%,var(--grp-bleu-0050e6,#0050E6) 45%,var(--grp-bleu-00b5d8,#00B5D8) 100%);border-radius:18px;padding:26px 30px;color:#fff;margin-bottom:22px;position:relative;overflow:hidden">' +
          '<div style="position:absolute;right:-30px;top:-30px;width:160px;height:160px;border-radius:50%;background:rgba(255,255,255,.12)"></div>' +
          '<div style="font-size:11px;text-transform:uppercase;letter-spacing:.12em;font-weight:800;opacity:.9">Intégral Pharma · Parapharmacie</div>' +
          '<div style="font-size:30px;font-weight:800;letter-spacing:-.02em;margin-top:8px;line-height:1.05">' + esc(title) + '</div>' +
          '<div style="font-size:13px;opacity:.92;margin-top:8px">' + sel.length + ' produit' + (sel.length > 1 ? 's' : '') + ' sélectionné' + (sel.length > 1 ? 's' : '') + ' · ' + esc(dateStr) + '</div>' +
        '</div>' +
        '<div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px">' + cards + '</div>' +
        '<div style="margin-top:26px;padding-top:14px;border-top:1px solid #ECEFF5;display:flex;justify-content:space-between;font-size:9px;color:#9AA1B2;text-transform:uppercase;letter-spacing:.05em">' +
          '<span>Intégral Pharma · Sélection parapharmacie</span>' +
          '<span>' + (avecPrix ? 'Prix indicatifs HT · ' : '') + esc(dateStr) + '</span>' +
        '</div>' +
      '</div>';
  }

  // attend que toutes les <img> du noeud soient chargées (ou timeout)
  function waitImages(node, timeout) {
    var imgs = Array.prototype.slice.call(node.querySelectorAll('img'));
    if (!imgs.length) return Promise.resolve();
    return new Promise(function (resolve) {
      var left = imgs.length, done = false;
      function fin() { if (!done) { done = true; resolve(); } }
      var to = setTimeout(fin, timeout || 9000);
      function tick() { if (--left <= 0) { clearTimeout(to); fin(); } }
      imgs.forEach(function (im) {
        if (im.complete && im.naturalWidth > 0) { tick(); return; }
        im.addEventListener('load', tick);
        im.addEventListener('error', tick);
      });
    });
  }

  // charge le fichier de vignettes base64 (pour photos dans le PDF) si présent
  // 11/09/2026 (phase 2) — un JPEG par produit (v2/oimg/), lu pour la sélection
  // seulement, au lieu de 33 Mo de base64 d'un coup. Échec = repli URL brute.
  function ensureImg(cb) {
    var ids = mktSelection().map(function (it) { return it.id; });
    V2.offilogImgs(ids).then(cb, cb);
  }
  var pzLoading = false;
  function ensurePz(cb) {
    if (window.PHARMAZON) { cb(); return; }
    if (pzLoading) return;
    pzLoading = true;
    function inject(src, onfail) {
      var sc = document.createElement('script'); sc.src = src;
      sc.onload = function () { pzLoading = false; cb(); }; sc.onerror = onfail;
      document.head.appendChild(sc);
    }
    // Les prix négociés Pharmazon (conditions d'un TIERS) ne sont plus dans ce
    // fichier : ils arrivent par adresse signée, en parallèle. Jeton bumpé.
    if (V2.loadFiles) { try { V2.loadFiles(['pharmazonprix']).then(function () { if (V2.fusionnerPrixPharmazon) V2.fusionnerPrixPharmazon(); idxBuilt = false; V2.render(); }); } catch (e) {} }
    inject(MOD_BASE + 'pharmazon-data.js?v=20261118pz', function () {
      inject('pharmazon-data.js?v=20261118pz', function () { pzLoading = false; cb(); });
    });
  }

  // ── Aperçu (modal) avant génération ──
  function fitMktSheet() {
    var scroll = document.getElementById('off-mkt-scroll');
    var holder = document.getElementById('off-mkt-holder');
    var sheet = document.getElementById('off-mkt-sheet');
    if (!scroll || !holder || !sheet) return;
    var avail = scroll.clientWidth - 48;
    if (avail <= 0) return;
    var scale = Math.min(1, avail / 794);
    sheet.style.transform = 'scale(' + scale + ')';
    var h = sheet.firstChild ? sheet.firstChild.offsetHeight : sheet.offsetHeight;
    holder.style.width = (794 * scale) + 'px';
    holder.style.height = (h * scale) + 'px';
  }
  function ensureMktModal() {
    var bd = document.getElementById('off-mkt-modal');
    if (bd) return bd;
    bd = document.createElement('div');
    bd.id = 'off-mkt-modal'; bd.className = 'off-mkt-modal';
    bd.innerHTML =
      '<div class="off-mkt-dialog" onclick="event.stopPropagation()">' +
        '<div class="off-mkt-top">' +
          '<div class="t">' + ICO('spark', 17, 2) + ' Aperçu de la fiche marketing</div>' +
          '<button class="v2-btn v2-btn-primary" onclick="V2.offMktGenerate()">' + ICO('download', 16, 2) + ' Télécharger le PDF</button>' +
          '<button class="off-mkt-x" onclick="V2.offMktClosePreview()" title="Fermer">' + ICO('close', 18, 2) + '</button>' +
        '</div>' +
        '<div class="off-mkt-scroll" id="off-mkt-scroll"><div class="off-mkt-holder" id="off-mkt-holder"><div class="off-mkt-sheet" id="off-mkt-sheet"></div></div></div>' +
      '</div>';
    bd.onclick = function () { V2.offMktClosePreview(); };
    document.body.appendChild(bd);
    return bd;
  }
  V2.offMktPreview = function () {
    if (!mktSel.size) { V2.toast('Sélectionnez au moins un produit', 'warn'); return; }
    ensureImg(function () {
      var bd = ensureMktModal();
      var sheet = bd.querySelector('#off-mkt-sheet');
      sheet.innerHTML = buildMarketingHtml();
      bd.classList.add('open');
      requestAnimationFrame(function () { requestAnimationFrame(fitMktSheet); });
      waitImages(sheet, 9000).then(fitMktSheet);
      if (!V2._mktResize) { window.addEventListener('resize', fitMktSheet); V2._mktResize = true; }
    });
  };
  V2.offMktClosePreview = function () {
    var bd = document.getElementById('off-mkt-modal'); if (bd) bd.classList.remove('open');
  };

  V2.offMktGenerate = function () {
    if (!mktSel.size) { V2.toast('Sélectionnez au moins un produit', 'warn'); return; }
    if (typeof window.ensureHtml2Pdf !== 'function') { V2.toast('Module PDF indisponible', 'error'); return; }
    var title = mktTitleVal();
    V2.toast('Génération du PDF…');
    ensureImg(function () { doGeneratePdf(title); });
  };
  function doGeneratePdf(title) {
    var html = buildMarketingHtml();
    window.ensureHtml2Pdf().then(function () {
      return (document.fonts && document.fonts.ready) ? document.fonts.ready : null;
    }).then(function () {
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:fixed;left:-10000px;top:0;width:794px;background:#fff';
      wrap.innerHTML = html;
      document.body.appendChild(wrap);
      // IMPORTANT : attendre le chargement des photos (proxy CORS) avant le rendu
      return waitImages(wrap, 12000).then(function () {
        var fn = 'Fiche-marketing-' + (title.replace(/[^A-Za-z0-9-]/g, '_')).slice(0, 40) + '-' + new Date().toISOString().slice(0, 10) + '.pdf';
        return window.html2pdf().from(wrap.firstChild).set({
          // margin 0 : la fiche fait 794 px et porte son padding ; des marges en plus la rognaient à droite (mesuré 25/09/2026, WebKit).
          filename: fn, margin: 0, image: { type: 'jpeg', quality: 0.95 },
          // ignoreElements : html2canvas recopie toute la page ; les ~60 photos offilog.fr de la liste étaient
          // rechargées dans la copie, et une seule qui traîne bloquait le PDF pour toujours (≈ 1 fois sur 8, WebKit, 25/09/2026).
          // On ne recopie que la fiche (calque html2pdf) et les styles.
          // scrollX/scrollY à 0 : l'aperçu fait défiler la page ; html2canvas décalait alors la capture et le PDF sortait vierge (20/10/2026, WebKit et Chromium).
          html2canvas: { scale: 2, useCORS: true, allowTaint: false, backgroundColor: '#ffffff', logging: false, scrollX: 0, scrollY: 0,
            ignoreElements: function (el) { return el.parentNode === document.body && !el.classList.contains('html2pdf__overlay') && el.tagName !== 'STYLE' && el.tagName !== 'LINK'; } },
          jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
          pagebreak: { mode: ['css', 'legacy'] }
        }).save().then(function () {
          if (wrap.parentNode) document.body.removeChild(wrap);
          V2.toast('Fiche marketing téléchargée');
        });
      }).catch(function (e) { console.error(e); if (wrap.parentNode) document.body.removeChild(wrap); V2.toast('Erreur PDF', 'error'); });
    });
  };

  function pager(total, pages) {
    if (pages <= 1) return '';
    var from = S.page * PER_PAGE + 1, to = Math.min(total, (S.page + 1) * PER_PAGE);
    return '<div class="off-pager">' +
      '<button class="v2-btn v2-btn-ghost off-pg"' + (S.page <= 0 ? ' disabled style="opacity:.4;pointer-events:none"' : '') + ' onclick="V2.offPage(' + (S.page - 1) + ')">' + ICO('back', 15) + ' Précédent</button>' +
      '<span class="off-pg-info mono">' + from + '–' + to + ' sur ' + V2.fmtNum(total) + ' · page ' + (S.page + 1) + '/' + pages + '</span>' +
      '<button class="v2-btn v2-btn-ghost off-pg"' + (S.page >= pages - 1 ? ' disabled style="opacity:.4;pointer-events:none"' : '') + ' onclick="V2.offPage(' + (S.page + 1) + ')">Suivant ' + ICO('chev', 15) + '</button>' +
    '</div>';
  }

  // ── Chargement du fichier best-sellers (lazy, dans crm/v2/) ──
  var bestLoading = false, bestFail = false, offTried = false, pzTried = false, sgTried = false, ocpTried = false, pcatTried = false, catOpsoTried = false, cerpTried = false, paraphTried = false;
  // Catalogue complet + prix Drakkars (OPSO uniquement) — 29/09/2026.
  var liveTried = false, dkPubTried = false, accesTried = false, pubsTried = false;
  function ensureBest(cb) {
    if (window.OFFILOG_BEST) { cb(); return; }
    if (bestLoading) return;
    bestLoading = true;
    function inject(src, onfail) {
      var sc = document.createElement('script');
      sc.src = src;
      sc.onload = function () { bestLoading = false; cb(); };
      sc.onerror = onfail;
      document.head.appendChild(sc);
    }
    // Les PRIX B2B ne sont plus dans ce fichier : ils viennent d'un fichier
    // protégé, en parallèle. Le catalogue s'affiche même s'ils manquent — mais
    // alors sans prix, et l'écran le dit (bandeauCond).
    // Arrivés APRÈS le dernier rendu, les prix n'entraient jamais dans l'index
    // déjà construit : on redessine à leur arrivée.
    if (V2.loadFiles) { try { V2.loadFiles(['offilogbestprix']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
    // 1) chemin du module (MOD_BASE) → 2) repli chemin relatif → 3) échec
    // ⚠️ jeton bumpé : le fichier a changé de forme (prix retirés). Sans ça,
    // un navigateur resservirait l'ancien, prix compris.
    inject(MOD_BASE + 'offilog-bestsellers-data.js?v=20261019pt', function () {
      inject('offilog-bestsellers-data.js?v=20261019pt', function () {
        bestLoading = false; bestFail = true; cb();
      });
    });
  }
  V2.offRetry = function () { bestFail = false; offTried = false; V2.render(); };
  // 06/11/2026 — pour « Transmettre » (catalogue 500 meilleures ventes) : charge les meilleures ventes SANS ouvrir l'écran Offilog.
  // Rend true une fois window.OFFILOG_BEST posé, false après 30 s ou échec.
  V2.offilogChargerMeilleures = function () {
    return new Promise(function (ok) {
      if (window.OFFILOG_BEST) { ok(true); return; }
      var fini = false, t0 = Date.now();
      ensureBest(function () { fini = true; });
      (function att() {
        if (window.OFFILOG_BEST) ok(true);
        else if (fini || Date.now() - t0 > 30000) ok(false);
        else setTimeout(att, 150);
      })();
    });
  };

  // ── CSS ───────────────────────────────────────
  function injectCss() {
    if (document.getElementById('v2-off-css')) return;
    var s = document.createElement('style'); s.id = 'v2-off-css';
    s.textContent = [
      // grande recherche calme (esprit Launcher)
      '.off-search{display:flex;align-items:center;gap:13px;background:linear-gradient(180deg,var(--card),var(--card-2));border:1px solid var(--line);border-radius:16px;padding:0 18px;height:60px;margin-bottom:var(--sp-6);box-shadow:var(--sh-2);transition:.22s var(--mo-ease-soft)}',
      '.off-search:focus-within{border-color:color-mix(in srgb,var(--pil-froid) 42%,transparent);box-shadow:0 0 0 4px color-mix(in srgb,var(--pil-froid) 16%,transparent),var(--sh-2)}',
      '.off-search svg{color:var(--pil-froid);flex-shrink:0}',
      '.off-search input{border:none;outline:none;background:none;font-family:var(--font);font-size:16px;flex:1;color:var(--ip-ink)}',
      '.off-search .clr{border:none;background:none;cursor:pointer;color:var(--muted);display:flex;padding:2px}',
      // ── Bande VERDICT : où suis-je battu / où suis-je bon ──
      '.off-verdict-wrap{display:grid;grid-template-columns:1fr 1fr;gap:var(--sp-4);margin-bottom:var(--sp-3)}',
      '@media(max-width:640px){.off-verdict-wrap{grid-template-columns:1fr;gap:var(--sp-3)}}',
      '.off-verdict{display:flex;align-items:center;gap:14px;text-align:left;width:100%;padding:18px 20px;border-radius:var(--r-card);border:1px solid var(--line);background:linear-gradient(180deg,var(--card),var(--card-2));box-shadow:var(--sh-1);font-family:var(--font)}',
      '.off-verdict-ic{width:42px;height:42px;border-radius:13px;display:flex;align-items:center;justify-content:center;flex-shrink:0}',
      '.off-verdict-txt{display:flex;flex-direction:column;gap:2px;min-width:0;flex:1}',
      '.off-verdict-v{font-size:26px;font-weight:800;line-height:1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}',
      '.off-verdict-l{font-size:12.5px;color:var(--muted);line-height:1.3}',
      '.off-verdict-go{display:inline-flex;align-items:center;gap:3px;font-size:12.5px;font-weight:700;flex-shrink:0;white-space:nowrap}',
      // tuile ALERTE (rouge SACRÉ) — cliquable, la plus forte
      '.off-verdict-bad{cursor:pointer;transition:transform .2s var(--mo-ease-soft),box-shadow .2s var(--mo-ease-soft),border-color .2s var(--mo-ease-soft)}',
      '.off-verdict-bad.hot{border-color:color-mix(in srgb,var(--bad) 40%,transparent);background:linear-gradient(180deg,color-mix(in srgb,var(--bad) 7%,#fff),color-mix(in srgb,var(--bad) 3%,#fff))}',
      '.off-verdict-bad.hot .off-verdict-ic{background:var(--bad);color:#fff;box-shadow:0 4px 12px color-mix(in srgb,var(--bad) 40%,transparent)}',
      '.off-verdict-bad.hot .off-verdict-v{color:var(--bad)}',
      '.off-verdict-bad.hot .off-verdict-go{color:var(--bad)}',
      '.off-verdict-bad.cold{opacity:.9}',
      '.off-verdict-bad.cold .off-verdict-ic{background:var(--card-2);color:var(--muted-2)}',
      '.off-verdict-bad.cold .off-verdict-v{color:var(--ip-ink)}',
      '.off-verdict-bad.cold .off-verdict-go{color:var(--muted)}',
      // tuile ALERTE magnétique : offsets --mo-mx/--mo-my posés en JS (V2.motion),
      // combinés au lift de survol -2px. Au repos les deux valent 0 → aucun décalage.
      '.off-verdict-bad{--mo-mx:0px;--mo-my:0px}',
      '.off-verdict-bad:hover{transform:translate3d(var(--mo-mx),calc(var(--mo-my) - 2px),0);box-shadow:var(--sh-2)}',
      '.off-verdict-bad.hot:hover{border-color:color-mix(in srgb,var(--bad) 58%,transparent)}',
      '.off-verdict-bad.active{box-shadow:0 0 0 3px color-mix(in srgb,var(--bad) 22%,transparent),var(--sh-2);border-color:var(--bad)}',
      // tuile BIEN PLACÉ (vert) — calme
      '.off-verdict-ok .off-verdict-ic{background:color-mix(in srgb,var(--ok) 13%,#fff);color:var(--ok)}',
      '.off-verdict-ok .off-verdict-v{color:var(--ok)}',
      // ligne secondaire discrète
      '.off-verdict-meta{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:12.5px;color:var(--muted);margin-bottom:var(--sp-5);padding:0 2px}',
      '.off-verdict-meta b{color:var(--ip-ink);font-weight:700}',
      '.off-verdict-meta .off-dot{color:var(--muted-2);opacity:.6}',
      // barre de contexte + filtres (calme)
      '.off-toolbar{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:var(--sp-4)}',
      '.off-count{font-size:13px;color:var(--muted)}',
      '.off-count b{color:var(--ip-ink)}',
      // bouton « Filtres » (progressive disclosure)
      '.off-advbtn{display:inline-flex;align-items:center;gap:7px;min-height:var(--tap-min);border:1px solid var(--line);background:var(--card);color:var(--ip-ink-2);border-radius:var(--r-md);padding:8px 13px;font-family:var(--font);font-size:13px;font-weight:600;cursor:pointer;box-shadow:var(--sh-1);transition:.16s var(--mo-ease-soft)}',
      '.off-advbtn svg{color:var(--muted)}',
      '.off-advbtn:hover{border-color:color-mix(in srgb,var(--pil-froid) 32%,var(--line));color:var(--ip-ink)}',
      '.off-advbtn.open{border-color:color-mix(in srgb,var(--pil-froid) 40%,var(--line));background:var(--card-2)}',
      '.off-advbtn-tag{background:color-mix(in srgb,var(--pil-froid) 12%,#fff);color:var(--pil-froid);border-radius:var(--r-pill);padding:2px 9px;font-size:12px;font-weight:700}',
      '.off-advbtn-chev{display:inline-flex;color:var(--muted-2);transition:transform .2s var(--mo-ease-soft)}',
      '.off-advbtn.open .off-advbtn-chev{transform:rotate(90deg)}',
      // panneau avancé déplié
      '.off-adv{background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-card);padding:16px 18px;margin-bottom:var(--sp-5);box-shadow:var(--sh-1)}',
      '.off-adv-l{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:700;margin:0 0 10px}',
      '.off-adv-segs{margin-bottom:16px}',
      '.off-adv-segs .v2-seg .sw{width:9px;height:9px;border-radius:50%;background:var(--sc,var(--muted-2));flex-shrink:0}',
      '.off-adv-segs .v2-seg.on .sw{background:#fff}',
      '.off-adv .off-sort{display:inline-flex;flex-wrap:wrap;max-width:100%;gap:3px;background:var(--card);border:1px solid var(--line);border-radius:11px;padding:3px;box-shadow:var(--sh-1)}',
      // flex-wrap : la rangée est passée de 3 à 5 tris, elle débordait de l'écran
      // à 390 px (mesuré en prod le 26/09/2026 : page à 502 px pour 390 visibles).
      '.off-sortbtn{border:none;background:transparent;border-radius:8px;padding:6px 11px;font-family:var(--font);font-size:12.5px;font-weight:600;color:var(--muted);cursor:pointer;transition:.16s var(--ease);white-space:nowrap}',
      '.off-sortbtn:hover:not(.on){color:var(--ip-ink);background:var(--card-2)}',
      '.off-sortbtn:active{transform:scale(.97)}',
      '.off-sortbtn.on{background:var(--pil-froid);color:#fff;box-shadow:0 1px 4px color-mix(in srgb,var(--pil-froid) 34%,transparent)}',
      '@media(prefers-reduced-motion:reduce){.off-search,.off-verdict-bad,.off-advbtn,.off-advbtn-chev{transition:none}.off-verdict-bad:hover{transform:none}.off-verdict-bad{--mo-mx:0px!important;--mo-my:0px!important}}',
      // grille de cartes photo
      '.off-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(168px,1fr));gap:16px}',
      '.off-card{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;cursor:pointer;box-shadow:var(--sh-1);transition:.18s var(--ease);display:flex;flex-direction:column}',
      '.off-card{will-change:transform}',
      '.off-card:hover{transform:translateY(var(--mo-lift));box-shadow:var(--sh-3);border-color:color-mix(in srgb,var(--pil-froid) 22%,transparent)}',
      '.off-card:active{transform:scale(.99)}',
      '.off-card.sel{border-color:var(--pil-froid);box-shadow:0 0 0 3px color-mix(in srgb,var(--pil-froid) 16%,transparent),var(--sh-2)}',
      // signature pilier : liseré 3px var(--bad) sur la carte en alerte (concurrent < achat IP) — seul usage du rouge
      '.off-card.alert{position:relative}',
      '.off-card.alert::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--bad);border-radius:3px 0 0 3px;z-index:3}',
      '.off-card.alert{border-color:color-mix(in srgb,var(--bad) 30%,transparent)}',
      '.off-card.alert:hover{border-color:color-mix(in srgb,var(--bad) 46%,transparent)}',
      // pastille "Alerte prix" en pied de média — hiérarchie forte du signal rouge
      '.off-card-flag{position:absolute;left:8px;bottom:8px;z-index:3;display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:800;letter-spacing:.01em;color:#fff;background:var(--bad);padding:3px 8px 3px 6px;border-radius:8px;box-shadow:0 2px 7px color-mix(in srgb,var(--bad) 42%,transparent)}',
      '.off-card-flag svg{flex:none}',
      '.off-card-conc{font-size:12px;font-weight:800;color:var(--bad);font-variant-numeric:tabular-nums}',
      '.off-card-media{position:relative;height:150px;background:var(--surf-sunken);display:flex;align-items:center;justify-content:center;border-bottom:1px solid var(--line-2);padding:10px}',
      '.off-card-img{max-width:100%;max-height:100%;object-fit:contain}',
      '.off-card-noimg{color:var(--muted-2)}',
      // squelette de chargement (forme des cartes à venir)
      '.off-sk-card{background:var(--card);border:1px solid var(--line);border-radius:16px;overflow:hidden;box-shadow:var(--sh-1);display:flex;flex-direction:column}',
      '.off-sk-media{height:150px;border-radius:0}',
      '.off-sk-body{padding:11px 13px 14px;display:flex;flex-direction:column;gap:8px}',
      '.off-sk-line{height:10px;border-radius:var(--r-control)}',
      '.off-sk-price{height:16px;width:52px;border-radius:var(--r-control);margin-top:4px}',
      '.off-rank{position:absolute;top:8px;left:8px;background:rgba(16,19,28,0.66);color:#fff;font-size:12px;font-weight:700;padding:3px 8px;border-radius:8px;}',
      // rang + mouvement côte à côte : le rang repasse en flux DANS la rangée,
      // sinon les deux pastilles se superposent au même coin.
      '.off-rankrow{position:absolute;top:8px;left:8px;display:flex;gap:4px;align-items:center;z-index:2}',
      '.off-rankrow .off-rank{position:static;top:auto;left:auto}',
      '.off-mvt{font-size:11px;font-weight:700;padding:3px 7px;border-radius:8px;color:#fff;background:rgba(16,19,28,0.6)}',
      '.off-mvt.up{background:color-mix(in srgb,var(--ok) 84%,black)}',
      '.off-mvt.down{background:rgba(16,19,28,0.5);color:rgba(255,255,255,.82)}',
      '.off-card-alert{position:absolute;bottom:8px;left:8px;width:24px;height:24px;border-radius:8px;background:var(--c-rose);color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 2px 6px color-mix(in srgb,var(--c-rose) 45%,transparent)}',
      '.off-mkt-add{position:absolute;top:8px;right:8px;width:28px;height:28px;border-radius:9px;border:1px solid var(--line);background:rgba(255,255,255,.94);color:var(--muted);display:flex;align-items:center;justify-content:center;cursor:pointer;box-shadow:var(--sh-1);transition:transform .14s var(--ease),color .14s var(--ease),border-color .14s var(--ease),background .14s var(--ease);z-index:2}',
      '.off-mkt-add:hover{color:var(--c-opp);border-color:var(--c-opp)}',
      '.off-mkt-add:active{transform:scale(.97)}',
      '.off-mkt-add.on{background:var(--c-opp);border-color:var(--c-opp);color:#fff;box-shadow:0 2px 7px color-mix(in srgb,var(--c-opp) 45%,transparent)}',
      // hit-area terrain : on étend la cible tactile sans grossir le glyphe (pseudo-élément invisible)
      '@media(max-width:640px){.off-mkt-add::before,.off-insp-x::before{content:"";position:absolute;top:50%;left:50%;transform:translate(-50%,-50%);width:var(--tap-min);height:var(--tap-min)}}',
      // barre flottante fiche marketing
      '.off-mktbar{position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:70;display:flex;align-items:center;gap:13px;background:var(--ip-ink);color:#fff;border-radius:16px;padding:10px 12px 10px 18px;box-shadow:0 16px 42px rgba(16,19,28,.36);max-width:94vw}',
      '.off-mktbar.hidden{display:none}',
      '.off-mktbar .ic{color:var(--grp-bleu-79a8ff,#79A8FF);display:flex;flex-shrink:0}',
      '.off-mktbar .n{font-weight:700;font-size:14px;white-space:nowrap}',
      '.off-mktbar .ttl{border:none;outline:none;background:rgba(255,255,255,.12);color:#fff;border-radius:10px;padding:9px 13px;font-family:var(--font);font-size:13px;width:230px}',
      '.off-mktbar .ttl::placeholder{color:rgba(255,255,255,.5)}',
      '.off-mktbar .v2-btn{white-space:nowrap}',
      '.off-mktbar .clr{background:none;border:none;color:rgba(255,255,255,.6);cursor:pointer;display:flex;padding:4px}',
      '.off-mktbar .clr:hover{color:#fff}',
      // 19/10/2026 — micro posé dans le titre (V2.notes.champ) : l'enveloppe prend la place du champ, la barre ne change pas de forme
      '.off-mktbar .v2-mic-wrap{flex:none;width:230px}.off-mktbar .v2-mic-wrap .ttl{width:100%}.off-mktbar .v2-mic-wrap>.v2-notes-mic:not(.rec){background:rgba(255,255,255,.16);border-color:transparent;color:#fff}',
      '@media(max-width:680px){.off-mktbar .ttl{width:130px}.off-mktbar .v2-mic-wrap{width:170px}}',
      // Mobile : la barre flottante se replie (elle est centrée en position:fixed → débordait des 2 côtés). Titre sur sa propre ligne, boutons pleine largeur.
      '@media(max-width:560px){.off-mktbar{flex-wrap:wrap;justify-content:center;left:10px;right:10px;max-width:none;transform:none;bottom:calc(14px + env(safe-area-inset-bottom));padding:12px 14px}.off-mktbar .ttl{order:5;flex:1 1 100%;width:auto}.off-mktbar .v2-mic-wrap{order:5;flex:1 1 100%;width:auto}.off-mktbar .v2-mic-wrap .ttl{flex:none}.off-mktbar .v2-btn{flex:1 1 auto}.off-mktbar .clr{margin-left:auto}}',
      // modal aperçu fiche marketing
      '.off-mkt-modal{position:fixed;inset:0;z-index:120;background:rgba(16,19,28,0.55);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;opacity:0;pointer-events:none;transition:opacity .2s var(--ease)}',
      '.off-mkt-modal.open{opacity:1;pointer-events:auto}',
      '.off-mkt-dialog{width:min(900px,96vw);max-height:92vh;background:var(--card);border-radius:20px;box-shadow:var(--sh-pop);display:flex;flex-direction:column;overflow:hidden;transform:scale(.97);transition:transform .24s var(--ease)}',
      '.off-mkt-modal.open .off-mkt-dialog{transform:scale(1)}',
      '.off-mkt-top{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--line);background:rgba(251,252,254,0.96);}',
      '.off-mkt-top .t{display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;letter-spacing:-.01em;flex:1}',
      '.off-mkt-top .t svg{color:var(--pil-froid)}',
      '.off-mkt-x{width:34px;height:34px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:.16s var(--ease)}',
      '.off-mkt-x:hover{color:var(--ip-ink);transform:rotate(90deg)}',
      '.off-mkt-scroll{overflow-y:auto;overflow-x:hidden;padding:24px;background:#EBEEF4;flex:1}',
      '.off-mkt-holder{margin:0 auto;overflow:hidden;border-radius:8px;box-shadow:0 14px 44px rgba(16,19,28,.2)}',
      '.off-mkt-sheet{width:794px;transform-origin:top left;background:#fff}',
      '@media(max-width:560px){.off-mkt-top{flex-wrap:wrap}.off-mkt-top .v2-btn{order:3;width:100%}}',
      '.off-card-body{padding:11px 13px 14px;display:flex;flex-direction:column;gap:3px;flex:1}',
      '.off-card-brand{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}',
      '.off-card-name{font-size:12.5px;font-weight:600;line-height:1.35;color:var(--ip-ink);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:34px}',
      '.off-card-price{font-size:16px;font-weight:800;color:color-mix(in srgb,var(--pil-froid) 70%,black);margin-top:5px;display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.off-card-pz{font-size:12px;font-weight:700;color:var(--muted);background:var(--card-2);border:1px solid var(--line);border-radius:7px;padding:1px 6px;font-variant-numeric:tabular-nums}',
      '@media(max-width:640px){.off-grid{grid-template-columns:repeat(2,1fr);gap:10px}.off-card-media{height:118px}.off-card-name{font-size:12px}' +
        '.off-rankrow{top:6px;left:6px;gap:3px}.off-rank{font-size:11px;padding:2px 6px}.off-mvt{font-size:10px;padding:2px 5px}}',
      '.off-card-pz.win{color:var(--ip-blue-d);background:color-mix(in srgb,var(--ip-blue-d) 10%,#fff);border-color:color-mix(in srgb,var(--ip-blue-d) 28%,transparent)}',
      // prix catalogue du laboratoire (carte + inspecteur)
      '.off-cmpbar{background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-card);padding:14px 16px 2px;margin-bottom:var(--sp-5);box-shadow:var(--sh-1)}',
      '.off-cmpbar .v2-seg{min-height:var(--tap-min)}',
      '.off-cmpbar .off-adv-segs .v2-seg .sw{width:9px;height:9px;border-radius:50%;background:var(--sc,var(--muted-2));flex-shrink:0}',
      '.off-cmpbar .off-adv-segs .v2-seg.on .sw{background:#fff}',
      '.off-cmpbar-note{font-size:12.5px;color:var(--muted);margin:-6px 0 12px;line-height:1.4}',
      '.off-card-cmp{display:flex;align-items:center;justify-content:space-between;gap:6px;flex-wrap:wrap;margin:4px 0 0;font-size:11px;font-weight:700;color:var(--ip-ink-2);font-variant-numeric:tabular-nums}',
      '.off-card-cat{display:flex;align-items:center;gap:5px;flex-wrap:nowrap;margin:0 -5px;font-size:11px;font-weight:600;color:var(--muted);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.off-pcat-pill{font-size:11px;font-weight:800;color:var(--ip-blue-d);background:color-mix(in srgb,var(--ip-blue-d) 10%,#fff);border:1px solid color-mix(in srgb,var(--ip-blue-d) 28%,transparent);border-radius:7px;padding:0 5px;line-height:17px;font-variant-numeric:tabular-nums}',
      '@media(max-width:640px){.off-card-cat,.off-card-cat .off-pcat-pill{font-size:10.5px}}',
      '.off-pcat-pill.chk{color:var(--muted);background:var(--card-2);border-color:var(--line);font-weight:700}',
      '.off-pcat{margin-top:18px;padding:13px 15px;background:var(--card-2);border:1px solid var(--line);border-radius:13px}',
      '.off-pcat-l{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:800;margin-bottom:8px}',
      '.off-pcat-row{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap}',
      '.off-pcat-row b{font-size:20px;font-weight:800;color:var(--ip-ink)}',
      '.off-pcat-row span.mono{font-size:12px;color:var(--muted)}',
      '.off-pcat-sub{font-size:12.5px;color:var(--ip-ink-2);margin-top:6px;font-weight:600;line-height:1.4}',
      // comparatif Offilog vs Pharmazon (inspecteur)
      '.off-pz{margin-top:18px;padding:15px;background:color-mix(in srgb,var(--ip-blue-d) 5%,#fff);border:1px solid color-mix(in srgb,var(--ip-blue-d) 22%,transparent);border-radius:13px}',
      '.off-pz-l{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--ip-blue-d);font-weight:800;margin-bottom:11px}',
      '.off-pz-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '.off-pz-cell{border:1px solid var(--line);border-radius:11px;padding:11px 13px;background:var(--card);display:flex;flex-direction:column;gap:3px}',
      '.off-pz-cell span{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700}',
      '.off-pz-cell b{font-size:18px;color:var(--ip-ink)}',
      '.off-pz-cell.win{border-color:var(--ip-blue-d);background:color-mix(in srgb,var(--ip-blue-d) 8%,#fff);box-shadow:0 0 0 2px color-mix(in srgb,var(--ip-blue-d) 18%,transparent)}',
      '.off-pz-cell.win b{color:var(--ip-blue-d)}',
      '.off-pz-note{font-size:12.5px;color:var(--ip-ink-2);margin-top:10px;font-weight:600}',
      '.off-pz-note b{color:var(--ip-blue-d)}',
      // ── LE MARCHÉ : rang de vente, podium du rayon, évolution ──
      // Même famille visuelle que le comparatif d'achat, un ton plus chaud pour
      // qu'on distingue « ce que vaut le produit » de « où l'acheter ».
      '.off-mkt{margin-top:18px;padding:15px;background:linear-gradient(180deg,color-mix(in srgb,var(--pil-froid) 7%,#fff),#fff);border:1px solid color-mix(in srgb,var(--pil-froid) 26%,transparent);border-radius:13px}',
      '.off-mkt-h{display:flex;align-items:center;justify-content:space-between;gap:12px;margin-bottom:11px}',
      '.off-mkt-l{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:color-mix(in srgb,var(--pil-froid) 78%,black);font-weight:800}',
      '.off-mkt-sp{color:color-mix(in srgb,var(--pil-froid) 72%,black);display:flex;align-items:center}',
      '.off-mkt-spark{display:block}',
      '.off-mkt-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(132px,1fr));gap:10px}',
      '.off-mkt-t{border:1px solid var(--line);border-radius:11px;padding:10px 12px;background:var(--card);display:flex;flex-direction:column;gap:2px}',
      '.off-mkt-t span{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700}',
      '.off-mkt-t b{font-size:19px;color:var(--ip-ink);line-height:1.15}',
      '.off-mkt-t i{font-size:12px;font-style:normal;color:var(--ip-ink-2);font-weight:600}',
      '.off-mkt-t.up b{color:var(--ok)}',
      '.off-mkt-t.down b{color:var(--ip-red,#C0392B)}',
      '.off-mkt-pod{margin-top:11px;border:1px solid var(--line);border-radius:11px;background:var(--card);overflow:hidden}',
      '.off-mkt-pod-l{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;padding:10px 12px 8px}',
      '.off-mkt-pod-r{display:grid;grid-template-columns:38px 1fr auto;grid-template-areas:"n b g" "n t g";align-items:center;gap:0 10px;padding:9px 12px;border-top:1px solid var(--line);cursor:pointer}',
      '.off-mkt-pod-r:hover{background:color-mix(in srgb,var(--pil-froid) 6%,#fff)}',
      '.off-mkt-pod-r.moi{background:color-mix(in srgb,var(--pil-froid) 12%,#fff);cursor:default}',
      '.off-mkt-pod-n{grid-area:n;font-size:13px;font-weight:800;color:color-mix(in srgb,var(--pil-froid) 78%,black)}',
      '.off-mkt-pod-b{grid-area:b;font-size:11.5px;text-transform:uppercase;letter-spacing:.03em;color:var(--muted);font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.off-mkt-pod-t{grid-area:t;font-size:13px;color:var(--ip-ink);font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.off-mkt-pod-g{grid-area:g;font-size:12.5px;color:var(--ip-ink-2);font-weight:700}',
      '.off-mkt-pod-r.moi .off-mkt-pod-t{font-weight:800}',
      // Le marché par marque : même grille de tuiles que le bloc parent, plus des barres
      // de poids. Largeur en % d'un parent en grid — pas de position:absolute, qui
      // pousserait la page (piège déjà payé).
      '.off-mkt-mq{margin-top:11px;padding:12px;border:1px solid var(--line);border-radius:11px;background:var(--card)}',
      '.off-mkt-mq-l{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:color-mix(in srgb,var(--pil-froid) 78%,black);font-weight:800;margin-bottom:10px}',
      '.off-mkt-mq-bars{margin-top:11px;display:flex;flex-direction:column;gap:6px}',
      '.off-mkt-mq-bl{font-size:11.5px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted);font-weight:700;margin-bottom:2px}',
      '.off-mkt-mqr{display:grid;grid-template-columns:minmax(0,1fr) 34% auto;align-items:center;gap:10px}',
      '@media(max-width:420px){.off-mkt-mqr{grid-template-columns:minmax(0,1fr) 26% auto;gap:8px}}',
      '.off-mkt-mqn{font-size:12.5px;font-weight:700;color:var(--ip-ink-2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.off-mkt-mqb{display:block;height:8px;border-radius:5px;background:color-mix(in srgb,var(--pil-froid) 12%,transparent);overflow:hidden}',
      '.off-mkt-mqb i{display:block;height:100%;border-radius:5px;background:color-mix(in srgb,var(--pil-froid) 52%,transparent)}',
      '.off-mkt-mqv{font-size:12.5px;font-weight:700;color:var(--ip-ink-2);min-width:22px;text-align:right}',
      '.off-mkt-mqr.moi .off-mkt-mqn{color:var(--ip-ink);font-weight:800}',
      '.off-mkt-mqr.moi .off-mkt-mqb i{background:color-mix(in srgb,var(--pil-froid) 86%,transparent)}',
      '.off-mkt-mqr.moi .off-mkt-mqv{color:var(--ip-ink)}',
      // Séparateur avant la marque hors top 5 : elle est dans le graphique sans faire
      // croire qu'elle suit le n°5. Bordure en pointillés — aucun filtre, aucun blur.
      // --line (7 % d'encre) était INVISIBLE à l'œil sur la capture du 27/09/2026 alors
      // que la sonde le voyait bien : dessiné ≠ vu. Trait franc + respiration.
      '.off-mkt-mqsep{height:0;border-top:1px dashed color-mix(in srgb,var(--pil-froid) 55%,transparent);margin:7px 0 5px}',
      '.off-mkt-mqp{font-size:11.5px;font-weight:800;color:color-mix(in srgb,var(--pil-froid) 78%,black)}',
      '.off-mkt-top{display:flex;align-items:flex-start;gap:8px;margin-top:11px;padding:10px 12px;border-radius:11px;background:color-mix(in srgb,var(--ok) 10%,#fff);border:1px solid color-mix(in srgb,var(--ok) 32%,transparent);font-size:12.5px;color:var(--ip-ink);font-weight:600;line-height:1.45}',
      '.off-mkt-top svg{color:var(--ok);flex-shrink:0;margin-top:2px}',
      '.off-mkt-top b{color:color-mix(in srgb,var(--ok) 72%,black)}',
      '.off-mkt-note{font-size:12px;color:var(--ip-ink-2);margin-top:10px;font-weight:600;line-height:1.5}',
      '@media(max-width:430px){.off-mkt-grid{grid-template-columns:1fr 1fr;gap:8px}.off-mkt-t b{font-size:17px}}',
      '.off-pager{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:18px 0 0;flex-wrap:wrap}',
      '.off-pg{padding:8px 14px;font-size:13px}',
      '.off-pg-info{font-size:12px;color:var(--muted)}',
      // inspecteur latéral
      '.off-insp{position:fixed;top:0;right:0;width:392px;max-width:92vw;height:100vh;background:var(--card);border-left:1px solid var(--line);box-shadow:var(--sh-3);transform:translateX(100%);transition:transform .32s var(--ease);z-index:50;overflow-y:auto;display:flex;flex-direction:column}',
      '.off-insp.open{transform:translateX(0)}',
      '.off-insp-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;padding:20px;border-bottom:1px solid var(--line);background:rgba(251,252,254,0.96);position:sticky;top:0;z-index:1}',
      '.off-insp-name{font-size:16px;font-weight:800;letter-spacing:-.02em;line-height:1.25}',
      '.off-insp-sub{font-size:12.5px;color:var(--ip-ink-2);font-weight:600;margin-top:4px;text-transform:uppercase;letter-spacing:.03em}',
      '.off-insp-cip{font-size:12px;color:var(--muted);margin-top:3px}',
      '.off-insp-x{position:relative;width:32px;height:32px;border-radius:9px;border:1px solid var(--line);background:var(--card);cursor:pointer;display:flex;align-items:center;justify-content:center;color:var(--muted);flex-shrink:0;transition:.18s var(--ease)}',
      '.off-insp-x:hover{color:var(--ip-ink);transform:rotate(90deg)}',
      '.off-insp-x:active{transform:scale(.97)}',
      '.off-insp-body{padding:20px}',
      '.off-insp-img{width:100%;height:180px;border-radius:13px;overflow:hidden;background:var(--surf-sunken);border:1px solid var(--line);margin-bottom:16px;display:flex;align-items:center;justify-content:center;padding:12px}',
      '.off-insp-img img{max-width:100%;max-height:100%;object-fit:contain}',
      '.off-badges{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:14px}',
      '.off-badge{display:inline-block;padding:3px 9px;border-radius:8px;font-size:12px;font-weight:700;background:color-mix(in srgb,var(--bc) 13%,#fff);color:var(--bc)}',
      '.off-kpi-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px}',
      '.off-kpi{background:var(--card-2);border:1px solid var(--line);border-radius:12px;padding:13px 14px}',
      '.off-kpi-l{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700;margin-bottom:5px}',
      '.off-kpi-v{font-family:var(--mono);font-size:17px;font-weight:700;font-variant-numeric:tabular-nums}',
      '.off-cmp{margin-top:18px;padding:15px;background:var(--card-2);border:1px solid var(--line);border-radius:13px}',
      '.off-cmp-l{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);font-weight:700;margin-bottom:11px}',
      '.off-cmp-l span{text-transform:none;letter-spacing:0;font-weight:500}',
      '.off-cmp-row,.off-cmp-ref{display:grid;grid-template-columns:1fr auto 78px;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid var(--line-2)}',
      '.off-cmp-row:last-child{border-bottom:none}',
      '.off-cmp-row.muted{opacity:.65}',
      // ligne de référence (achat IP) : le seuil, mis en avant en tête du comparatif
      '.off-cmp-ref{margin:-4px -8px 4px;padding:9px 10px;background:var(--halo);border-radius:10px;border-bottom:none}',
      '.off-cmp-ref .off-cmp-src{color:var(--ip-blue);font-weight:800}',
      '.off-cmp-ref .off-cmp-price{color:var(--ip-blue)}',
      // ligne concurrent sous le seuil : fond rouge léger = signal fort mais mesuré
      '.off-cmp-row.below{background:color-mix(in srgb,var(--bad) 7%,transparent);margin:0 -8px;padding-left:10px;padding-right:10px;border-radius:9px;border-bottom-color:transparent}',
      '.off-cmp-src{display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;min-width:0}',
      '.off-cmp-src .dot{width:8px;height:8px;border-radius:50%;flex-shrink:0}',
      '.off-cmp-price{font-size:14px;font-weight:700;text-align:right;white-space:nowrap}',
      '.off-cmp-price.bad{color:var(--bad)}',
      '.off-cmp-na{font-size:12px;color:var(--muted);font-style:italic;text-align:right;white-space:nowrap}',
      '.off-cmp-delta{font-size:12px;font-weight:700;font-family:var(--mono);text-align:right;font-variant-numeric:tabular-nums}',
      '.off-cmp-delta.bad{color:var(--bad)}.off-cmp-delta.ok{color:var(--ok)}',
      '.off-insp-cta{margin-top:20px;display:flex;flex-direction:column}',
      '.off-insp-cta .v2-btn{width:100%}',
      '@media(max-width:1100px){.off-insp{width:350px}}',
      '@media(max-width:640px){.off-insp{height:100dvh;padding-bottom:env(safe-area-inset-bottom)}}',
      // ══════════ LA MARQUE OFFILOG ══════════
      // Registre parapharmacie : beaucoup de blanc, une seule ligne de couleur
      // (le dégradé du logo), la photo produit comme seule matière. Aucun
      // aucun des effets qui font planter Safari.
      '.offb{position:relative;background:linear-gradient(180deg,var(--card),var(--card-2));border:1px solid var(--line);border-radius:22px;overflow:hidden;box-shadow:var(--sh-2);margin-bottom:var(--sp-5)}',
      // relevé sur logos/offilog.png colonne par colonne (x=10→110) : le bleu
      // TIENT jusqu'à 26 %, la bascule est brève, l'ambre occupe la moitié droite.
      // Un dégradé linéaire bleu→ambre traverserait un gris terne — pas le logo.
      '.offb-bar{height:5px;background:linear-gradient(90deg,var(--grp-bleu-3d62a0,#3D62A0) 0%,var(--grp-bleu-4165a1,#4165A1) 24%,#AF8F4D 35%,#D29D33 43%,#F0A81C 52%,#FFAF0F 60%,#FFAF0F 100%)}',
      '.offb-in{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--sp-6);flex-wrap:wrap;padding:26px 28px 24px}',
      '.offb-id{min-width:0}',
      // hauteur imposée, largeur libre : le logo garde son ratio 444/70 quel
      // que soit le zoom. Jamais de width fixe, il s'écraserait sur mobile.
      '.offb-logo{display:block;height:38px;width:auto;max-width:100%}',
      '.offb-bl{margin-top:13px;font-size:15px;font-weight:600;color:var(--ip-ink-2);letter-spacing:-.01em}',
      '.offb-ns{display:flex;gap:34px;flex-wrap:wrap}',
      '.offb-n b{display:block;font-size:29px;font-weight:800;letter-spacing:-.03em;color:var(--ip-ink);font-variant-numeric:tabular-nums;line-height:1}',
      '.offb-n span{display:block;margin-top:7px;font-size:12.5px;font-weight:700;color:var(--ip-ink-2)}',
      '.offb-n em{display:block;margin-top:3px;font-size:12px;font-style:normal;color:var(--muted)}',
      '@media(max-width:720px){.offb-in{padding:20px 18px 18px;gap:var(--sp-4)}.offb-logo{height:30px}.offb-ns{gap:22px}.offb-n b{font-size:23px}}',

      '.off-cond-ko{display:flex;gap:12px;align-items:flex-start;background:var(--c-warm-bg,#FFF7E8);border:1px solid var(--c-warm,#E8A33D);border-radius:14px;padding:14px 16px;margin-bottom:var(--sp-4);font-size:13.5px;line-height:1.5;color:var(--ip-ink-2)}',
      '.off-cond-ko svg{color:#C7791A;flex-shrink:0;margin-top:1px}',
      '.offa{display:flex;flex-wrap:wrap;align-items:center;gap:10px 22px;background:var(--card);border:1px solid var(--line);border-radius:18px;padding:16px 20px;margin-bottom:var(--sp-5);box-shadow:var(--sh-1)}',
      '.offa-t{flex:1 1 100%;display:flex;flex-wrap:wrap;gap:4px 12px;align-items:baseline}',
      '.offa-t b{font-size:15px;font-weight:800;color:var(--ip-ink)}',
      '.offa-t span{font-size:13px;color:var(--muted)}',
      '.offa-l{display:flex;align-items:center;gap:10px;min-width:0}',
      '.offa-l span{font-size:13px;font-weight:700;color:var(--ip-ink-2)}',
      '.offa-l b{font-size:14px;color:var(--ip-ink);overflow-wrap:anywhere}',
      '.offa-cp{min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:12px;background:var(--card-2);font:inherit;font-size:13px;font-weight:700;color:var(--ip-ink-2);cursor:pointer}',
      '.offa-go{margin-left:auto;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 18px;border-radius:12px;background:var(--grp-bleu-345da0,#345DA0);color:#fff;font-size:14px;font-weight:800;text-decoration:none}',
      '@media(max-width:720px){.offa{padding:14px 16px}.offa-go{margin-left:0;width:100%;justify-content:center}}',

      // ══════════ LES RAYONS ══════════
      // Une bande qui défile horizontalement plutôt qu'un menu replié : on entre
      // dans Offilog par le linéaire. Cible tactile 44px garantie par le padding.
      '.offr-w{display:flex;gap:12px;overflow-x:auto;padding:2px 2px 14px;margin-bottom:var(--sp-4);scrollbar-width:thin;-webkit-overflow-scrolling:touch}',
      '.offr{flex:0 0 auto;min-width:150px;min-height:64px;text-align:left;cursor:pointer;padding:12px 16px;border-radius:14px;border:1.5px solid var(--line-strong);background:var(--card);box-shadow:var(--sh-1);transition:.18s var(--ease);position:relative;overflow:hidden}',
      '.offr::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:linear-gradient(180deg,var(--grp-bleu-4165a1,#4165A1),#FFAF0F);opacity:0;transition:opacity .18s var(--ease)}',
      '.offr:hover{transform:translateY(-2px);box-shadow:var(--sh-2);border-color:color-mix(in srgb,var(--grp-bleu-345da0,#345DA0) 38%,transparent)}',
      '.offr:hover::before,.offr.on::before{opacity:1}',
      '.offr.on{border-color:var(--ip-ink);background:var(--ip-ink)}',
      '.offr.on .offr-l{color:#fff}.offr.on .offr-s{color:rgba(255,255,255,.62)}.offr.on .offr-n{color:#FFAF0F}',
      '.offr-l{display:block;font-size:13.5px;font-weight:700;color:var(--ip-ink);letter-spacing:-.01em}',
      '.offr-s{display:block;margin-top:3px;font-size:12px;color:var(--muted);white-space:nowrap}',
      '.offr-n{display:block;margin-top:6px;font-size:13px;font-weight:800;color:var(--ip-ink-2);font-variant-numeric:tabular-nums}',
      '.offr-all{min-width:126px}.offr-all .offr-n{margin-top:8px}',
      // Sur ordinateur : une GRILLE, pas un flex qui se plie. Avec flex-wrap,
      // la dernière ligne (2 rayons sur 7) s'étirait sur toute la largeur et
      // Solaires devenait cinq fois plus gros que Bébé.
      '@media(min-width:900px){.offr-w{display:grid;grid-template-columns:repeat(auto-fill,minmax(172px,1fr));overflow-x:visible;padding-bottom:0}.offr{min-width:0}}',
      '@media(max-width:640px){.offr{min-width:132px}}',

      // ══════════ LES SOUS-RAYONS ══════════
      '.offsr-w{display:flex;gap:8px;overflow-x:auto;padding:0 2px 12px;margin:-4px 0 var(--sp-3);scrollbar-width:thin;-webkit-overflow-scrolling:touch}',
      '.offsr{flex:0 0 auto;display:inline-flex;align-items:center;gap:7px;min-height:var(--tap-min);padding:0 14px;border-radius:var(--r-pill);border:1.5px solid var(--line-strong);background:var(--card);font-size:12.5px;font-weight:650;color:var(--ip-ink-2);cursor:pointer;transition:all .18s var(--ease)}',
      '.offsr i{font-style:normal;font-size:12px;font-weight:700;color:var(--muted-2);font-variant-numeric:tabular-nums}',
      '.offsr:hover{border-color:color-mix(in srgb,var(--grp-bleu-345da0,#345DA0) 40%,transparent)}',
      '.offsr.on{background:var(--ip-ink);border-color:var(--ip-ink);color:#fff}',
      '.offsr.on i{color:#FFAF0F}',

      '.off-card-lec{font-size:12px;font-weight:700;color:#0066B3;background:color-mix(in srgb,#0066B3 8%,#fff);border:1px solid color-mix(in srgb,#0066B3 24%,transparent);border-radius:7px;padding:1px 6px;font-variant-numeric:tabular-nums}',
      '.off-card-lec.bad{color:var(--c-rose-txt,#C2263F);background:color-mix(in srgb,#C2263F 8%,#fff);border-color:color-mix(in srgb,#C2263F 26%,transparent)}',
      '.off-card-pub{font-size:12px;font-weight:700;color:var(--c);background:color-mix(in srgb,var(--c) 8%,#fff);border:1px solid color-mix(in srgb,var(--c) 24%,transparent);border-radius:7px;padding:1px 6px;font-variant-numeric:tabular-nums}',
      '.off-card-drk{font-size:12px;font-weight:700;color:#5E6673;background:color-mix(in srgb,#5E6673 8%,#fff);border:1px solid color-mix(in srgb,#5E6673 24%,transparent);border-radius:7px;padding:1px 6px;font-variant-numeric:tabular-nums}',

      // ══════════ LA CARTE, REGISTRE PARA ══════════
      // La photo prend la moitié de la carte et vit sur du blanc franc : un
      // flacon de dermo ne se lit pas sur un fond gris.
      '.off-card-media{background:#fff}',
      '.off-card:hover{border-color:color-mix(in srgb,var(--grp-bleu-345da0,#345DA0) 34%,transparent)}',
    ].join('');
    document.head.appendChild(s);
  }

  // Magnétique sur la tuile-verdict rouge (délégué, câblé une seule fois).
  // Même physique que V2.motion.magnetic (amplitude 5px), mais ciblée sur
  // .off-verdict-bad (qui n'est pas un .v2-btn) via ses vars --mo-mx/--mo-my.
  var verdictMagBound = false;
  function bindVerdictMagnetic(mo) {
    if (verdictMagBound || !mo || mo.reduced()) return;
    try { if (window.matchMedia && window.matchMedia('(hover: none)').matches) return; } catch (e) {}
    verdictMagBound = true;
    var MAX = 5, cur = null;
    function reset(el) { if (el) { el.style.setProperty('--mo-mx', '0px'); el.style.setProperty('--mo-my', '0px'); } }
    document.addEventListener('pointermove', function (ev) {
      if (mo.reduced() || ev.pointerType === 'touch') return;
      var t = ev.target && ev.target.closest ? ev.target.closest('.off-verdict-bad') : null;
      if (t !== cur) { if (cur) reset(cur); cur = t; }
      if (!cur) return;
      try {
        var r = cur.getBoundingClientRect();
        var dx = ev.clientX - (r.left + r.width / 2), dy = ev.clientY - (r.top + r.height / 2);
        cur.style.setProperty('--mo-mx', Math.max(-MAX, Math.min(MAX, dx * 0.35)).toFixed(2) + 'px');
        cur.style.setProperty('--mo-my', Math.max(-MAX, Math.min(MAX, dy * 0.35)).toFixed(2) + 'px');
      } catch (e) {}
    }, true);
    document.addEventListener('pointerleave', function () { if (cur) { reset(cur); cur = null; } }, true);
    document.addEventListener('pointerup', function () { if (cur) { reset(cur); cur = null; } }, true);
  }

  // ── 04/11/2026 — « plus clair » : l'écran dans la veine de l'accueil (en-tête bleu, une phrase calculée, cases à tache de lumière) ──
  // Aucun calcul nouveau : on lit la liste que la page montre. Rien de tout cela ne sert côté OPSO (M1 faux).
  var olmVu = false, olmQuit = 0, olmObs = null;
  window.addEventListener('hashchange', function () { if ((location.hash || '').split('/')[0] !== '#offilog') { olmVu = false; olmQuit = Date.now(); } });
  document.addEventListener('visibilitychange', function () { var h = document.querySelector('.olm-hd'); if (h) h.classList.toggle('olm-pause', document.hidden); });
  // L'arrivée est « vue » quand son animation démarre vraiment : un dessin refait aussitôt (arrivée des fichiers) ne la perd pas, et plus aucun dessin ne la rejoue.
  document.addEventListener('animationstart', function (e) { if (e.animationName === 'olm-monte') { olmVu = true; } }, true);
  function olmArrivee() {
    if (olmVu) return false;
    if (Date.now() - olmQuit < 8000) { olmVu = true; return false; }   // retour sur l'écran en moins de 8 s : rien ne rejoue
    return true;
  }
  function olmJoue(root) {
    var w = root.querySelector('.olm'); if (!w) return;
    var mo = V2.motion;
    if (mo && mo.countUp) [].slice.call(w.querySelectorAll('.olm-num,.offr-n')).forEach(function (e) { mo.countUp(e); });
    setTimeout(function () { w.classList.remove('olm-ent'); }, 900);
  }
  // La lumière du bleu s'arrête quand il sort de l'écran et quand l'onglet est caché.
  function olmVeille(root) {
    var h = root.querySelector('.olm-hd'); if (!h || !window.IntersectionObserver) return;
    if (olmObs) olmObs.disconnect();
    olmObs = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('olm-hors', !e.isIntersecting); }); });
    olmObs.observe(h);
  }
  function olmNum(n) { return '<span class="olm-num">' + V2.fmtNum(n) + '</span>'; }
  // ── 22/11/2026 · V3 « Les trois onglets » (écran Offilog du CRM ; l'app OPSO garde son écran, voir M1) ──
  // Plus d'écran d'arrivée : le bandeau de l'aube (titre « Offilog » + UNE phrase), trois onglets, et le contenu du premier onglet tout de suite.
  // Aucun calcul nouveau : on relit les données que l'écran a déjà (items, cmpSources, cmpEcart). Les dates se LISENT dans les fichiers (V2.dateEnMots), jamais écrites ici.
  var SORTS = [['ventes', 'Meilleures ventes'], ['mvt', 'Plus forte hausse au classement'], ['prix_asc', 'Prix croissant'], ['prix_desc', 'Prix décroissant'], ['ecart', 'Concurrent moins cher d\'abord'], ['pcat', 'Plus fort écart au prix catalogue']];
  function sortLabel(v) { for (var i = 0; i < SORTS.length; i++) if (SORTS[i][0] === v) return SORTS[i][1]; return SORTS[0][1]; }
  function dateMots(iso) { return V2.dateEnMots ? V2.dateEnMots(iso) : ''; }
  function petitEcran() { try { return !!(window.matchMedia && window.matchMedia('(max-width:760px)').matches); } catch (e) { return false; } }
  // Combien de produits d'un coup : un téléphone ne montre que 12 cartes (2 colonnes), la liste continue par « Voir plus ».
  function lot() { return petitEcran() ? 12 : 30; }
  function lotTable() { return petitEcran() ? 20 : 50; }

  // Date du relevé de chaque concurrent, lue dans son fichier (ISO « 2026-06-05 »). Leclerc n'en porte pas : on le dit plutôt que de l'inventer.
  var MAJ_SOURCE = {
    pz: function () { return window.PHARMAZON_MAJ; }, sg: function () { return window.SAGITTA_PRIX_MAJ; }, ocp: function () { return window.OCP_PRIX_MAJ; },
    drakkars: function () { return window.DRAKKARS_PUB_MAJ; }, farmaline: function () { return window.FARMALINE_PUB_MAJ; }, maxipara: function () { return window.MAXIPARA_PUB_MAJ; },
    cap3000: function () { return window.CAP3000_PUB_MAJ; }, citypharma: function () { return window.CITYPHARMA_PUB_MAJ; }
  };
  function majSrc(k) { var f = MAJ_SOURCE[k]; var d = f ? f() : ''; return /^\d{4}-\d{2}-\d{2}/.test(String(d || '')) ? String(d) : ''; }

  // Le meilleur prix concurrent d'un produit : la source dont l'écart relatif est le plus favorable au concurrent ; sans écart calculable, le prix le plus bas.
  function concDe(it, src) {
    var v = src.get(it);
    return v > 0 ? { src: src, v: v, e: cmpEcart(it, src) } : null;
  }
  function concMeilleur(it) {
    var L = cmpSources(), best = null, i, c;
    for (i = 0; i < L.length; i++) {
      c = concDe(it, L[i]);
      if (!c) continue;
      if (!best) { best = c; continue; }
      if (c.e && best.e) { if (c.e.pct < best.e.pct || (c.e.pct === best.e.pct && c.e.d < best.e.d)) best = c; }
      else if (c.e && !best.e) best = c;
      else if (!c.e && !best.e && c.v < best.v) best = c;
    }
    return best;
  }
  function pctTxt(e) { return (e.d < 0 ? '−' : '+') + Math.abs(e.pct) + ' %'; }
  // UNE seule ligne concurrent par carte : nom, prix, écart. L'écart se lit face à notre prix d'achat (prix publics) ou au prix Offilog (prix d'achat des plateformes) ; la couleur d'alerte ne sert que pour « concurrent moins cher ».
  function concLigne(c, double) {
    if (!c) return '<div class="olm-c-conc olm-c-aucun">Aucun prix concurrent relevé</div>';
    var s = c.src, e = c.e, bas = !!(e && e.d < 0), maj = majSrc(s.k);
    var tip = s.label + ' : ' + (s.kind === 'public' ? 'prix public TTC ' : 'prix d\'achat HT ') + V2.fmtEur(c.v) +
      (e ? ', face à ' + V2.fmtEur(e.ref) + (s.kind === 'public' && !OPSO ? ' (notre prix d\'achat)' : ' (prix Offilog)') : '') + (maj ? ', relevé du ' + dateMots(maj) : '');
    return '<div class="olm-c-conc mono' + (e ? (bas ? ' bas' : ' haut') : '') + '" data-cmp="' + esc(s.k) + '" title="' + esc(tip) + '">' +
      '<span class="olm-c-cn">' + esc(s.label) + '</span><span class="olm-c-cv">' + colleEuro(V2.fmtEur(c.v)) + '</span>' +
      // Règle des 30 jours (22/11/2026) : un prix relevé il y a plus de 30 jours dit sa date SUR la carte (le survol ne se voit pas au téléphone).
      (vieilleDate(maj) ? '<span class="olm-c-cd">relevé le ' + esc(vieilleDate(maj)) + '</span>' : '') +
      (e ? '<span class="olm-c-ce">' + pctTxt(e) + (double ? ' · ' + (e.d < 0 ? '−' : '+') + V2.fmtEur(Math.abs(e.d)) : '') + '</span>' : '') + '</div>';
  }

  // Photo introuvable (le gestionnaire commun de v2-app.js pose une icône grise) : même repère sobre qu'une carte sans photo, jamais un trou ni une icône de gélule.
  document.addEventListener('error', function (e) {
    var t = e.target;
    if (!t || t.tagName !== 'IMG' || !t.classList || !t.classList.contains('off-card-img')) return;
    var m = t.closest ? t.closest('.olm-c-media') : null; if (!m || !m.parentNode) return;
    var b = m.parentNode.querySelector('.off-card-brand') || m.parentNode.querySelector('.off-card-name');
    var ph = document.createElement('span'); ph.className = 'olm-ph'; ph.setAttribute('aria-hidden', 'true');
    ph.innerHTML = '<b>' + esc(String((b && b.textContent) || '?').trim().charAt(0).toUpperCase()) + '</b>';
    t.parentNode.replaceChild(ph, t);
  }, true);

  // La carte amincie : photo (ou repère sobre = initiale de la marque), rang, nom, marque, prix Offilog, une ligne concurrent. Tout le reste est dans la fiche du produit.
  function carteV3(it) {
    var id = esc(it.id), sel = (S.sel != null && String(it.id) === String(S.sel)) ? ' sel' : '', onMkt = mktSel.has(String(it.id));
    var ini = String(it.brand || it.name || '?').trim().charAt(0).toUpperCase();
    var media = it.img ? '<img class="off-card-img" data-imgprod src="' + esc(it.img) + '" loading="lazy" alt="">'
      : '<span class="olm-ph" aria-hidden="true"><b>' + esc(ini) + '</b></span>';
    var ens = (S.porte === 'comparer'), c = null;
    if (ens && S.cmp) { var sc = cmpSrc(S.cmp); c = sc ? concDe(it, sc) : null; } else c = concMeilleur(it);
    return '<div class="off-card olm-c' + sel + '" data-id="' + id + '" role="button" tabindex="0" onclick="V2.offSelect(\'' + id + '\')" onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();V2.offSelect(\'' + id + '\')}">' +
      '<div class="olm-c-media">' +
        (it.hasRank ? '<span class="olm-c-rang mono" title="Rang au classement des ventes">#' + it.rank + '</span>' : '') +
        '<button type="button" class="off-mkt-add' + (onMkt ? ' on' : '') + '" aria-pressed="' + (onMkt ? 'true' : 'false') + '" onclick="event.stopPropagation();V2.offMktToggle(\'' + id + '\',this)" title="' + (onMkt ? 'Retirer de la fiche marketing' : 'Ajouter à la fiche marketing') + '" aria-label="' + (onMkt ? 'Retirer de la fiche marketing' : 'Ajouter à la fiche marketing') + '">' + ICO(onMkt ? 'check' : 'plus', 15) + '</button>' +
        media +
      '</div>' +
      '<div class="olm-c-body">' +
        (it.brand ? '<div class="off-card-brand">' + esc(it.brand) + '</div>' : '') +
        '<div class="off-card-name">' + esc(it.name) + '</div>' +
        '<div class="off-card-price mono">' + colleEuro(it.price > 0 ? V2.fmtEur(it.price) + '<span class="cl1-lb">prix Offilog</span>' : '<span class="cl1-lb">prix Offilog non connu</span>') + '</div>' +
        concLigne(c, ens) +
      '</div></div>';
  }

  // Le bandeau commun de l'aube : « Offilog » en texte (40 px à l'ordinateur, 35,1 px au téléphone, comme les écrans refaits), UNE phrase, le logo OFFILOG en petit à droite.
  // .olm-h1 est dans la liste TITRES de v2-aube.js : le titre entre lettre par lettre, comme les autres écrans.
  function v3Phrase() {
    var st = brandStats(), r = cl1Releves(), d = r.der ? dateMots(r.der) : '';
    return '<b>' + olmNum(st.nProd) + '</b> produits suivis, <b>' + olmNum(st.nMarques) + '</b> marques' + (d ? ' ; classement des ventes du ' + esc(d) : '') + '.';
  }
  function v3Entete() {
    return '<header class="olm-hd"><div class="olm-hd-t"><p class="olm-eye">La centrale parapharmacie d\'Intégral</p>' +
      '<h1 class="olm-h1">Offilog</h1>' +
      '<p class="olm-phrase" id="olm-phrase">' + v3Phrase() + '</p></div>' +
      '<img class="olm-logo" src="' + MOD_BASE + 'logos/offilog.png" width="444" height="70" alt="" aria-hidden="true" decoding="async"></header>';
  }
  // 26/11/2026 — planche « 22 changements », sujet 20, version 1 (choix de Will) : AU TÉLÉPHONE, la recherche passe juste sous le titre et les trois portes
  // deviennent des onglets d'une ligne de 44 px (CSS). La recherche y reste à la même place dans les trois onglets (rien ne saute d'un onglet à l'autre) ;
  // c'est une recherche de produits : taper depuis « Comparer » ou « Le catalogue » ouvre « Trouver un produit » (V2.offSearch). L'ordinateur ne change pas.
  function olmTel() { try { return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches); } catch (e) { return false; } }
  function v3Recherche() {
    return '<div class="off-search">' + ICO('search', 19, 2) + '<input id="off-search-input" type="search" autocomplete="off" aria-label="Rechercher un produit, une marque ou un code EAN" placeholder="Produit, marque ou code EAN…" value="' + S.q.replace(/"/g, '&quot;') + '" oninput="V2.offSearch(this.value)">' +
      (S.q ? '<button type="button" class="clr" onclick="V2.offSearch(\'\')" aria-label="Effacer la recherche">' + ICO('close', 16, 2) + '</button>' : '') + '</div>';
  }
  var ONGLETS = [['trouver', 'search', 'Trouver un produit'], ['comparer', 'pilo', 'Comparer nos prix'], ['catalogue', 'fiche', 'Catalogue à envoyer']];   // 26/11/2026 (Will, planche ordinateur C2) : « Le catalogue » devient « Catalogue à envoyer »
  // Les trois onglets (data-porte : même attribut que les anciennes portes, lu par les contrôles du banc).
  function v3Onglets(tab) {
    return '<div class="olm-portes" role="tablist" aria-label="Ce que vous voulez faire">' + ONGLETS.map(function (o) {
      var on = o[0] === tab;
      return '<button type="button" class="olm-onglet' + (on ? ' on' : '') + '" role="tab" id="olm-t-' + o[0] + '" data-porte="' + o[0] + '" aria-selected="' + on + '" aria-controls="olm-corps" onclick="V2.offPorte(\'' + o[0] + '\')">' +
        '<span class="olm-o-ic">' + ICO(o[1], 22, 1.9) + '</span><span class="olm-o-t">' + o[2] + '</span></button>';
    }).join('') + '</div>';
  }
  function rayonsV3(c) {
    function chip(k, l, n, on, extra) {
      return '<button type="button" class="offr' + extra + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="V2.offFilter(\'' + k + '\')"><span class="offr-l">' + esc(l) + '</span><span class="offr-n mono">' + V2.fmtNum(n) + '</span></button>';
    }
    var out = chip('all', 'Tout le rayon', c.all || 0, S.chip === 'all', ' offr-all');
    RAYONS.forEach(function (r) { var n = c[r.k] || 0; if (n) out += chip(r.k, r.label, n, S.chip === r.k, ''); });
    return '<div class="olm-rail"><div class="offr-w" role="group" aria-label="Rayons (nombre de produits)">' + out + '</div></div>';
  }
  function barreV3(total, ctx, c) {
    var opts = SORTS.filter(function (o) { return !(o[0] === 'pcat' && (SANS_PCAT || !(c.avecpcat > 0))); }).map(function (o) {
      return '<option value="' + o[0] + '"' + (S.sort === o[0] ? ' selected' : '') + '>' + esc(o[1]) + '</option>';
    }).join('');
    return '<div class="olm-bar"><p class="olm-nb" role="status"><b class="mono">' + V2.fmtNum(total) + '</b> produit' + (total > 1 ? 's' : '') + (ctx ? ' · ' + esc(ctx) : '') + ' · <span>trié par ' + esc(sortLabel(S.sort).toLowerCase()) + '</span></p>' +
      '<label class="olm-tri"><span>Trier par</span><select id="olm-tri" onchange="V2.offSort(this.value)">' + opts + '</select></label></div>' +
      // 26/11/2026 (Will, planche ordinateur B16) : ce que disent les pastilles « +22 % / −11 % » des cartes, une fois pour toutes (écart = prix du concurrent − notre prix ; voir cmpEcart).
      '<p class="olm-pastilles">Les pastilles donnent l’écart du prix d’un concurrent face à notre prix : + s’il est plus cher que nous, − s’il est moins cher.</p>';
  }
  function grilleV3(liste, total) {
    if (!total) return '<div class="v2-empty"><div class="v2-empty-ico">' + ICO('search', 64, 1.4) + '</div><div class="v2-empty-t">Aucun produit</div><div class="v2-empty-d">Rien ne correspond à cette recherche ni à ce choix.</div></div>';
    var reste = total - liste.length;
    return '<div class="off-grid olm-grid">' + liste.map(carteV3).join('') + '</div>' +
      '<div class="olm-pl"><span class="olm-pl-i mono">' + V2.fmtNum(liste.length) + ' affichés sur ' + V2.fmtNum(total) + '</span>' +
      (reste > 0 ? '<button type="button" class="olm-pl-b" onclick="V2.offPlus()">' + (reste <= lot() ? 'Voir les ' + V2.fmtNum(reste) + ' autres' : 'Voir les ' + V2.fmtNum(lot()) + ' suivants') + '</button>' : '') + '</div>';
  }
  V2.offPlus = function () {
    var y = window.pageYOffset || 0;
    S.nShow = (S.nShow || lot()) + lot();
    V2.render();
    try { window.scrollTo(0, y); } catch (e) {}
  };

  // ── Comparer : un concurrent (une rangée sobre), la phrase qui dit ce qu'on voit et à quelle date, puis les cartes triées par écart ──
  function concurrentsV3() {
    var L = cmpSources(), i, j, avail = {};
    L.forEach(function (x) { avail[x.k] = false; });
    for (i = 0; i < items.length; i++) for (j = 0; j < L.length; j++) if (!avail[L[j].k] && L[j].get(items[i]) > 0) avail[L[j].k] = true;
    return L.filter(function (x) { return avail[x.k]; });
  }
  function comparerV3(vis) {
    if (S.cmp && !vis.some(function (x) { return x.k === S.cmp; })) S.cmp = '';
    var n = {}, nTous = 0, i, j;
    vis.forEach(function (x) { n[x.k] = 0; });
    for (i = 0; i < items.length; i++) {
      for (j = 0; j < vis.length; j++) if (cmpSens(items[i], vis[j], S.sens)) n[vis[j].k]++;
      if (cmpPasse(items[i], '', S.sens) && (S.sens !== 'tous' || concMeilleur(items[i]))) nTous++;
    }
    var liste = items.filter(function (it) { return S.cmp ? cmpPasse(it, S.cmp, S.sens) : (cmpPasse(it, '', S.sens) && (S.sens !== 'tous' || !!concMeilleur(it))); });
    return { n: n, nTous: nTous, liste: liste };
  }
  function triComparer(liste) {
    var s = S.cmp ? cmpSrc(S.cmp) : null, cle = new Map();
    liste.forEach(function (it) { var c = s ? concDe(it, s) : concMeilleur(it); cle.set(it, c && c.e ? c.e.pct : null); });
    var signe = S.sens === 'plus' ? -1 : 1;
    return liste.slice().sort(function (a, b) {
      var x = cle.get(a), y = cle.get(b);
      if (x === null && y === null) return (a.rank || 1e9) - (b.rank || 1e9);
      if (x === null) return 1; if (y === null) return -1;
      return (x - y) * signe || (a.rank || 1e9) - (b.rank || 1e9);
    });
  }
  // « N produits moins chers chez <concurrent> que notre prix d'achat (relevé du …) »
  function phraseCmp(n, vis) {
    var s = S.cmp ? cmpSrc(S.cmp) : null;
    var qui = s ? '<b>' + esc(s.label) + '</b>' : 'au moins un concurrent';
    var base = s ? (s.kind === 'public' && !OPSO ? 'notre prix d\'achat' : 'le prix Offilog') : 'notre prix d\'achat ou le prix Offilog';
    var d = '';
    if (s) { var m = majSrc(s.k); d = m ? 'relevé du ' + dateMots(m) : (s.k === 'leclerc' ? 'date de relevé non indiquée' : ''); }
    else {
      var ds = vis.map(function (x) { return majSrc(x.k); }).filter(Boolean).sort();
      if (ds.length > 1 && ds[0] !== ds[ds.length - 1]) d = 'relevés du ' + dateMots(ds[0]) + ' au ' + dateMots(ds[ds.length - 1]) + ', selon le concurrent';
    }
    var txt = S.sens === 'tous'
      ? '<b>' + olmNum(n) + '</b> produit' + (n > 1 ? 's' : '') + ' avec un prix relevé chez ' + qui
      : '<b>' + olmNum(n) + '</b> produit' + (n > 1 ? 's' : '') + (S.sens === 'moins' ? ' moins chers' : ' plus chers') + ' chez ' + qui + ' que ' + base;
    return txt + (d ? ' (' + esc(d) + ')' : '') + '.';
  }
  function comparerHtml() {
    var vis = concurrentsV3(), r = comparerV3(vis), liste = triComparer(r.liste), total = liste.length, k = Math.min(S.nShow || lot(), total);
    function btn(on, click, label, nb, data) {
      return '<button type="button" class="olm-conc' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="' + click + '" ' + data + '><span>' + esc(label) + '</span><span class="cnt mono">' + V2.fmtNum(nb) + '</span></button>';
    }
    var rang = '<div class="olm-rail"><div class="olm-concs" role="group" aria-label="Comparer à (nombre de produits)">' + btn(!S.cmp, "V2.offCmpSrc('')", 'Tous les concurrents', r.nTous, 'data-cmp-src="tous"') +
      vis.map(function (x) { return btn(S.cmp === x.k, "V2.offCmpSrc('" + x.k + "')", x.label, r.n[x.k], 'data-cmp-src="' + x.k + '" title="' + esc(x.label + (x.kind === 'public' ? ' · prix public TTC' : ' · prix d\'achat HT')) + '"'); }).join('') + '</div></div>';
    var sens = '<div class="olm-sens" role="group" aria-label="Sens de la comparaison">' + [['moins', 'Moins chers'], ['plus', 'Plus chers'], ['tous', 'Tous']].map(function (o) {
      return '<button type="button" class="olm-sens-b' + (S.sens === o[0] ? ' on' : '') + '" aria-pressed="' + (S.sens === o[0]) + '" data-cmp-sens="' + o[0] + '" onclick="V2.offCmpSens(\'' + o[0] + '\')">' + o[1] + '</button>';
    }).join('') + '</div>';
    return rang + '<div class="olm-cmp"><p class="olm-cmp-p" role="status" aria-live="polite">' + phraseCmp(total, vis) + '</p>' + sens + '</div>' +
      '<p class="olm-leg">Chaque carte montre le prix du concurrent et l\'écart avec nous, du plus favorable au concurrent au moins favorable. Prix publics en TTC, prix d\'achat des plateformes en HT.</p>' +
      grilleV3(liste.slice(0, k), total);
  }

  // ── La fiche d'un produit : tous les concurrents, une seule grammaire, chacun avec la date de son relevé ──
  function concFiche(it) {
    var rows = [], L = cmpSources();
    L.forEach(function (s) { var c = concDe(it, s); if (c) rows.push(c); });
    rows.sort(function (a, b) {
      if (a.e && b.e) return a.e.pct - b.e.pct;
      if (a.e) return -1; if (b.e) return 1; return a.v - b.v;
    });
    function sous(c) {
      var s = c.src, t = s.kind === 'public' ? 'prix public TTC' : 'prix d\'achat HT', m = majSrc(s.k);
      if (s.k === 'paraph' && it.paraph) t = 'centrale d\'achat · catalogue ' + (it.paraph.annee || 'sans année') + ' · net HT';
      if (m) t += ' · relevé du ' + dateMots(m);
      else if (s.k === 'leclerc') t += ' · date de relevé non indiquée';
      return t;
    }
    var lignes = rows.map(function (c) {
      var e = c.e, bas = !!(e && e.d < 0);
      return '<div class="olm-f-r' + (bas ? ' bas' : '') + '" data-achat="' + esc(c.src.label) + '"><span class="olm-f-n"><b>' + esc(c.src.label) + '</b><i>' + esc(sous(c)) + '</i></span>' +
        '<span class="olm-f-p mono">' + colleEuro(V2.fmtEur(c.v)) + '</span>' +
        '<span class="olm-f-e mono' + (e ? (bas ? ' bas' : ' haut') : '') + '">' + (e ? pctTxt(e) + ' · ' + (e.d < 0 ? '−' : '+') + colleEuro(V2.fmtEur(Math.abs(e.d))) : '') + '</span></div>';
    }).join('');
    if (it.cerp && it.cerp.price > 0) {
      lignes += '<div class="olm-f-r neutre" data-achat="CERP"><span class="olm-f-n"><b>CERP</b><i>offre ' + esc(it.cerp.periode) + (it.cerp.qte > 0 ? ' dès ' + it.cerp.qte + ' unités' : '') + ' · net HT (repère, sans écart)</i></span><span class="olm-f-p mono">' + colleEuro(V2.fmtEur(it.cerp.price)) + '</span><span class="olm-f-e"></span></div>';
    }
    if (!lignes) lignes = '<p class="olm-f-vide">Aucun prix concurrent relevé pour ce produit.</p>';
    var refs = (it.price > 0 ? '<div class="olm-f-r ref"><span class="olm-f-n"><b>Prix Offilog</b><i>prix en ligne HT</i></span><span class="olm-f-p mono">' + colleEuro(V2.fmtEur(it.price)) + '</span><span class="olm-f-e"></span></div>' : '') +
      (!OPSO && it.achat > 0 ? '<div class="olm-f-r ref"><span class="olm-f-n"><b>Notre prix d\'achat</b><i>Intégral, HT</i></span><span class="olm-f-p mono">' + colleEuro(V2.fmtEur(it.achat)) + '</span><span class="olm-f-e"></span></div>' : '');
    return '<div class="off-cmp olm-f" id="off-achat"><div class="off-cmp-l">Les concurrents <span>(écart face à notre prix d\'achat pour les prix publics, au prix Offilog pour les prix d\'achat)</span></div>' + refs + lignes + '</div>';
  }

  // ── L'écran : bandeau, onglets, contenu de l'onglet ouvert ──
  function mktBarHtml() {
    return '<div class="off-mktbar' + (mktSel.size ? '' : ' hidden') + '" id="off-mktbar">' +
      '<span class="ic">' + ICO('spark', 18, 2) + '</span>' +
      '<span class="n" id="off-mkt-n">' + mktSel.size + ' produit' + (mktSel.size > 1 ? 's' : '') + '</span>' +
      micChamp('<input class="ttl" id="off-mkt-title" placeholder="Titre de la fiche marketing…" value="' + esc(mktTitle) + '" oninput="V2.offMktTitle(this.value)">', 'Dicter le titre à la voix') +
      '<button class="v2-btn v2-btn-primary" onclick="V2.offMktPreview()">' + ICO('grid', 16, 2) + ' Aperçu de la fiche</button>' +
      '<button class="clr" onclick="V2.offMktClear()" title="Vider" aria-label="Vider la sélection">' + ICO('close', 16, 2) + '</button>' +
    '</div>';
  }
  function renderV3(root) {
    var tab = (S.porte === 'comparer' || S.porte === 'catalogue') ? S.porte : 'trouver';
    S.porte = tab;
    var olTel = olmTel();
    var arr = olmArrivee(), corps = '', insHtml = '';
    if (S.sel != null) {
      var sp = byEan.get(String(S.sel)) || items.filter(function (x) { return String(x.id) === String(S.sel); })[0];
      if (sp) insHtml = inspector(sp); else S.sel = null;
    }
    if (tab === 'trouver') {
      var base = filteredBase(), c = counts(base), RAYON_K = {}; RAYONS.forEach(function (r) { RAYON_K[r.k] = 1; });
      var filtered = (S.chip === 'all') ? base : base.filter(function (it) { return matchChip(it, S.chip); });
      var sousDispo = {};
      if (RAYON_K[S.chip]) {
        filtered.forEach(function (it) { if (it.sousRayon) sousDispo[it.sousRayon] = (sousDispo[it.sousRayon] || 0) + 1; });
        if (S.sous && !sousDispo[S.sous]) S.sous = '';
        if (S.sous) filtered = filtered.filter(function (it) { return it.sousRayon === S.sous; });
      } else if (S.sous) S.sous = '';
      filtered = sorted(filtered);
      var total = filtered.length, k = Math.min(S.nShow || lot(), total);
      var ray = S.chip === 'all' ? '' : ((RAYONS.filter(function (r) { return r.k === S.chip; })[0] || CHIP_BY_KEY[S.chip] || {}).label || '');
      var ctx = (S.q ? 'pour « ' + (S.q.length > 24 ? S.q.slice(0, 23) + '…' : S.q) + ' »' : '') + (ray ? (S.q ? ' · ' : '') + ray + (S.sous ? ' · ' + S.sous : '') : '');
      corps = (olTel ? '' : v3Recherche()) +
        rayonsV3(c) + (RAYON_K[S.chip] && Object.keys(sousDispo).length > 1 ? '<div class="olm-rail">' + sousRayons(sousDispo) + '</div>' : '') +
        barreV3(total, ctx, c) + grilleV3(filtered.slice(0, k), total);
    } else if (tab === 'comparer') {
      // Conditions de tiers : jamais côté OPSO (SANS_OPP), même si cet écran lui était un jour donné (garde reprise de l'ancien écran).
      corps = SANS_OPP ? comparerHtml() : oppOnglets() + (S.oppTab === 'opp' ? oppHtml() : S.oppTab === 'plc' ? plcHtml() : comparerHtml());
    } else {
      corps = V2.offVitrinePanneau ? V2.offVitrinePanneau() : '';
    }
    root.innerHTML = V2.topbar({ back: true }) + '<div class="v2-wrap olm' + (arr ? ' olm-ent' : '') + (S.sel != null ? ' v2-detail-shift" style="--detw:392px"' : '"') + '>' +
        (V2.priceTabs ? V2.priceTabs('offilog') : '') + v3Entete() + (olTel ? '<div class="olm-rech-h">' + v3Recherche() + '</div>' : '') + v3Onglets(tab) + bandeauCond() +
        '<section class="olm-corps" id="olm-corps" role="tabpanel" aria-labelledby="olm-t-' + tab + '">' + corps + '</section>' +
      '</div>' + insHtml + mktBarHtml();
    // La barre de sélection et le volet vivent sous <body> : #v2-root garde la transformation de son animation d'entrée, qui décalerait un élément fixe.
    var barVieille = document.body.querySelector(':scope > #off-mktbar'); if (barVieille) document.body.removeChild(barVieille);
    var barNeuve = root.querySelector('#off-mktbar'); if (barNeuve) document.body.appendChild(barNeuve);
    var voletVieux = document.body.querySelector(':scope > .off-insp'); if (voletVieux) document.body.removeChild(voletVieux);
    var voletNeuf = root.querySelector('.off-insp'); if (voletNeuf) document.body.appendChild(voletNeuf);
    olmVeille(root); if (arr) olmJoue(root);
    if (tab === 'catalogue' && V2.offVitrineVignette) V2.offVitrineVignette();
  }

  // ── 18/11/2026 — onglet « Opportunités » dans la porte « Comparer nos prix » ──
  // Photo datée du tableau unique des opportunités (fichier protégé `offilogopp`, window.OFFILOG_OPPORTUNITES).
  // Aucun recalcul : tout compte vient des données. Chargé seulement à l'ouverture de l'onglet.
  var OPP_F = [
    { k: 'solides', label: 'Opportunités solides', aide: 'Offilog est moins cher que le meilleur concurrent, le prix d\'achat concurrent reste sous le prix public, et la marge est confortable.' },
    { k: 'sanspublic', label: 'Moins cher, sans prix public', aide: 'Offilog est moins cher, mais aucun prix public n\'a été relevé : on ne peut pas juger si le prix du concurrent est tenable.' },
    { k: 'margecourte', label: 'Moins cher, marge courte', aide: 'Offilog est moins cher, mais la marge du pharmacien à la revente est courte.' },
    { k: 'pluscher', label: 'À ne pas pousser sur le prix', aide: 'Offilog est plus cher que le meilleur concurrent. Quand la source moins chère est une promotion Pharmazon, on dit ce que donne la comparaison sans elle.' }
  ];
  var oppCache = null, oppEtat = '';   // oppEtat : '' | 'charge' | 'echec'
  function oppD() { return window.OFFILOG_OPPORTUNITES || null; }
  function oppLignes(k) {
    var d = oppD(); if (!d || !d[k]) return [];
    if (oppCache && oppCache.d === d && oppCache[k]) return oppCache[k];
    if (!oppCache || oppCache.d !== d) oppCache = { d: d };
    var ix = {}; d.cols.forEach(function (c, i) { ix[c] = i; });
    oppCache[k] = d[k].map(function (r) { var o = {}; for (var c in ix) o[c] = r[ix[c]]; return o; });
    return oppCache[k];
  }
  function oppNb(x, dec) { return Number(x).toFixed(dec == null ? 1 : dec).replace('.', ',').replace('-', '−'); }
  function oppDate(iso) { return dateMots(iso) || (iso || ''); }
  // Date du prix concurrent, en français : « 2026-06-04 » → « 04/06/2026 » ; « 2026-09-03/05-14 » (relevé Pharmazon complété
  // par son catalogue) → « 03/09 ou 14/05/2026 » ; « 2025 » ou toute autre forme : telle quelle.
  function oppDateC(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})(?:\/(\d{2})-(\d{2}))?$/.exec(s || '');
    if (!m) return /^\d{4}$/.test(s || '') ? 'catalogue ' + s : (s || '');   // « 2025 » seul voulait dire « catalogue 2025 » sans le dire
    var a = dateMots(m[1] + '-' + m[2] + '-' + m[3]);
    return m[4] ? a + ' ou ' + dateMots(m[1] + '-' + m[4] + '-' + m[5]) : a;
  }
  function oppNorm(t) { return String(t || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, ''); }
  // Recherche « mot par mot » (choix de Will, 18/11/2026) : chaque mot tapé doit se trouver quelque part dans le texte,
  // dans n'importe quel ordre (« neutraderm baby » trouve « NEUTRADERM · Neutraderm – Baby liniment »). q est déjà normalisé.
  function oppTrouve(texte, q) { var t = oppNorm(texte); return q.split(/\s+/).every(function (m) { return t.indexOf(m) >= 0; }); }
  function oppLigne(r, sec) {
    var existe = !!(itemsById && itemsById.get(String(r.id)));
    var ecart = r.ecart_pct == null ? '' : '<span class="olo-ecart ' + (r.ecart_pct <= 0 ? 'bon' : 'mauvais') + '">' + (r.ecart_pct > 0 ? '+' : '') + oppNb(r.ecart_pct) + ' %</span>' +
      '<span class="olo-sous">' + (r.ecart_pct <= 0 ? 'Offilog moins cher' : 'Offilog plus cher') + '</span>';
    var promo = (sec === 'pluscher' && r.promo_pz) ? '<p class="olo-promo"><b>Promotion Pharmazon.</b>' + (r.sans_promo ? ' Sans la promotion Pharmazon : ' + esc(r.sans_promo) + '.' : '') + '</p>' : '';
    var pub = r.public_min != null ? '<b class="olo-v">' + V2.fmtEur(r.public_min) + '</b>' + (r.public_min_ou ? '<span class="olo-sous">' + esc(r.public_min_ou) + '</span>' : '') : '<span class="olo-nd">Aucun prix public relevé</span>';
    var marge = r.marge_pct != null ? '<b class="olo-v">' + oppNb(r.marge_pct) + ' %</b>' : '<span class="olo-nd">Non calculée</span>';
    return '<div class="olo-r' + (existe ? ' cl' : '') + '"' + (existe ? ' data-opp="' + esc(r.id) + '" role="button" tabindex="0" onclick="V2.offSelect(\'' + esc(r.id) + '\')" onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();V2.offSelect(\'' + esc(r.id) + '\')}"' : '') + '>' +
      '<div class="olo-c olo-prod"><span class="olo-marque">' + esc(r.marque || '') + '</span><span class="olo-nom">' + esc(r.produit) + '</span></div>' +
      '<div class="olo-c" data-l="Prix Offilog HT"><b class="olo-v">' + V2.fmtEur(r.prix_offilog) + '</b></div>' +
      '<div class="olo-c" data-l="Meilleur concurrent"><b class="olo-v">' + V2.fmtEur(r.prix_concurrent) + '</b><span class="olo-sous">' + esc(r.concurrent || '') + (r.date_concurrent ? ' · ' + esc(oppDateC(r.date_concurrent)) : '') + '</span></div>' +
      '<div class="olo-c" data-l="Écart">' + ecart + '</div>' +
      '<div class="olo-c" data-l="Prix public le plus bas">' + pub + '</div>' +
      '<div class="olo-c" data-l="Marge">' + marge + '</div>' + promo + '</div>';
  }
  function oppHtml() {
    var d = oppD();
    if (!d) {
      return '<p class="olo-etat" role="status">' + (oppEtat === 'echec' ? 'Les opportunités ne sont pas disponibles pour le moment. Rouvrez l\'écran dans un instant.' : 'Chargement des opportunités…') + '</p>';
    }
    var k = S.oppF || 'solides';
    var q = oppNorm(S.oppQ || '').trim();
    var tout = oppLignes(k);
    var lignes = q ? tout.filter(function (r) { return oppTrouve((r.marque || '') + ' ' + r.produit, q); }) : tout;
    var n = S.oppN || lotTable();
    var segs = OPP_F.map(function (f) {
      return '<button type="button" class="v2-seg olo-seg' + (f.k === k ? ' on' : '') + '" role="tab" aria-selected="' + (f.k === k) + '" onclick="V2.offOppFiltre(\'' + f.k + '\')">' + esc(f.label) + '<span class="cnt">' + V2.fmtNum((d[f.k] || []).length) + '</span></button>';
    }).join('');
    var aide = OPP_F.filter(function (f) { return f.k === k; })[0].aide;
    var tete = '<div class="olo-photo"><p class="olo-date"><b>Photo du ' + esc(oppDate(d.date)) + '</b> : ' + esc((d.periodes && d.periodes.prix_offilog) || '') + ', ' + esc((d.periodes && d.periodes.prix_concurrents) || '') + '. Elle ne se met pas à jour toute seule.</p>' +
      '<p class="olo-frag">' + V2.fmtNum(d.fragiles_exclus || 0) + ' produits « fragiles » sont écartés : le prix d\'achat du concurrent dépasse le prix public le plus bas relevé.</p></div>';
    var recherche = '<div class="off-search olo-search">' + ICO('search', 19, 2) + '<input id="olo-q" autocomplete="off" aria-label="Chercher une marque ou un produit" placeholder="Chercher une marque ou un produit…" value="' + esc(S.oppQ || '') + '" oninput="V2.offOppSearch(this.value)"></div>';
    var corps = lignes.slice(0, n).map(function (r) { return oppLigne(r, k); }).join('');
    var plus = lignes.length > n ? '<button type="button" class="v2-btn olo-plus" onclick="V2.offOppPlus()">Voir 50 de plus (' + V2.fmtNum(lignes.length - n) + ' restants)</button>' : '';
    return tete + '<div class="v2-segs olo-segs" role="tablist" aria-label="Type d\'opportunité">' + segs + '</div>' +
      '<p class="olo-aide">' + esc(aide) + '</p>' + recherche +
      '<p class="olo-nb" role="status"><b>' + V2.fmtNum(lignes.length) + '</b> produit' + (lignes.length > 1 ? 's' : '') + (q ? ' pour « ' + esc(S.oppQ) + ' »' : '') + '</p>' +
      (lignes.length ? '<div class="olo-l" role="list"><div class="olo-h" aria-hidden="true"><span>Produit</span><span>Prix Offilog HT</span><span>Meilleur concurrent</span><span>Écart</span><span>Prix public le plus bas</span><span>Marge</span></div>' + corps + '</div>' + plus : '<p class="olo-etat">Aucun produit ne correspond.</p>');
  }
  function oppOnglets() {
    var on = S.oppTab === 'opp', plc = S.oppTab === 'plc';
    return '<div class="v2-segs olo-onglets" role="tablist" aria-label="Que comparer ?">' +
      '<button type="button" class="v2-seg' + (on || plc ? '' : ' on') + '" role="tab" aria-selected="' + (!on && !plc) + '" data-onglet="plateformes" onclick="V2.offOppOnglet(\'plateformes\')">Face aux plateformes</button>' +
      '<button type="button" class="v2-seg' + (on ? ' on' : '') + '" role="tab" aria-selected="' + on + '" data-onglet="opp" onclick="V2.offOppOnglet(\'opp\')">Opportunités</button>' +
      '<button type="button" class="v2-seg' + (plc ? ' on' : '') + '" role="tab" aria-selected="' + plc + '" data-onglet="plc" onclick="V2.offOppOnglet(\'plc\')">Très bien placés</button></div>';
  }
  V2.offOppOnglet = function (k) {
    S.oppTab = (k === 'opp' || k === 'plc') ? k : 'plateformes';
    if (S.oppTab === 'plc') plcCharger();
    if (S.oppTab === 'opp' && !oppD() && oppEtat !== 'charge') {
      oppEtat = 'charge';
      var fin = function () { oppEtat = oppD() ? '' : 'echec'; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); };
      try { V2.loadFiles(['offilogopp']).then(fin, fin); } catch (e) { fin(); }
    }
    V2.render();
  };
  // ── 18/11/2026 — onglet « Très bien placés » : où Offilog bat NETTEMENT Sagitta ET Pharmazon (demande de Will du 18/11) ──
  // Calculé EN DIRECT avec ce que l'écran a en mémoire (prix Offilog du robot du lundi, classement du dernier relevé, Sagitta,
  // Pharmazon) : il suit chaque mise à jour des prix, sans fichier à refaire. Mêmes règles que le catalogue interne du 18/11 :
  // les deux prix connus, chacun entre 0,5 et 2 fois le prix Offilog (au-delà, conditionnement probablement différent),
  // marques exclues retirées par la liste privée (via la vitrine), promotion Pharmazon = prix final ≤ 70 % du prix catalogue.
  // Conditions de tiers : jamais côté OPSO (SANS_OPP).
  var PLC_SEUILS = [
    { k: '10', min: 0.10, label: '10 % moins cher ou plus' },
    { k: '20', min: 0.20, label: '20 % ou plus' },
    { k: 'tous', min: 0, label: 'Moins cher que les deux' }
  ];
  var PLC_LO = 0.5, PLC_HI = 2, PLC_PROMO = 0.70;
  var PLC_TR = [[1, 100], [101, 500], [501, 1000], [1001, Infinity]];
  var plcCache = null, plcTente = false;
  function plcPret() { return !!(window.SAGITTA_PRIX && window.PHARMAZON && window.PHARMAZON_PRIX); }
  function plcCharger() {
    if (plcTente) return;
    plcTente = true;
    var cles = [];
    if (!window.OFFILOG_EXCLUS) cles.push('offilogexclus');
    if (!window.OFFILOG_MARCHE) cles.push('offilogmarche');
    if (!window.SAGITTA_PRIX) cles.push('sagittaprix');
    var fin = function () { idxBuilt = false; plcCache = null; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); };
    if (cles.length && V2.loadFiles) { try { V2.loadFiles(cles).then(fin, fin); } catch (e) {} }
    if (!window.PHARMAZON || !window.PHARMAZON_PRIX) { try { ensurePz(fin); } catch (e) {} }
  }
  function plcToutes() {
    var sig = [items, items && items.length, !!window.SAGITTA_PRIX, !!window.PHARMAZON_PRIX, window.OFFILOG_EXCLUS].join('|');
    if (plcCache && plcCache.items === items && plcCache.sig === sig) return plcCache.out;
    var L = V2.offVitrineClasses ? V2.offVitrineClasses() : null;
    var out = null;
    if (L) {
      out = [];
      L.forEach(function (x) {
        // it.sg porte aussi le prix Sagitta trouvé par CIP13 (repli de buildIndex, 18/11/2026).
        var it = x.it, p = it.price, s = it.sg && it.sg.price > 0 ? it.sg.price : 0, z = it.pz && it.pz.price > 0 ? it.pz.price : 0;
        if (!(p > 0) || !s || !z || s / p < PLC_LO || s / p > PLC_HI || z / p < PLC_LO || z / p > PLC_HI) return;
        var m = Math.min(s, z), e = (p - m) / m;
        if (!(e < 0)) return;
        out.push({ it: it, pos: x.pos, marque: x.marque, nom: x.nom, s: s, z: z, e: e, promo: !!(it.pz.cat > 0 && z <= PLC_PROMO * it.pz.cat) });
      });
    }
    plcCache = { items: items, sig: sig, out: out };
    return out;
  }
  function plcSeuil(k) { return PLC_SEUILS.filter(function (f) { return f.k === k; })[0] || PLC_SEUILS[0]; }
  function plcGarde(L, f) { return L.filter(function (x) { return f.min ? x.e <= -f.min + 1e-9 : true; }); }
  function plcPct(e) { var v = Math.round(Math.abs(e) * 100); return '−' + v + ' %'; }
  function plcMediane(L) {
    if (!L.length) return 0;
    var a = L.map(function (x) { return x.e; }).sort(function (u, v) { return u - v; }), m = a.length >> 1;
    return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
  }
  function plcTranche(pos) { for (var i = 0; i < PLC_TR.length; i++) if (pos >= PLC_TR[i][0] && pos <= PLC_TR[i][1]) return i; return PLC_TR.length - 1; }
  function plcTrLib(i) { var t = PLC_TR[i]; return t[1] === Infinity ? 'Ventes n° ' + V2.fmtNum(t[0]) + ' et au-delà' : 'Ventes n° ' + V2.fmtNum(t[0]) + ' à ' + V2.fmtNum(t[1]); }
  function plcLigne(x) {
    var it = x.it, id = esc(it.id);
    var img = it.img ? '<img class="olp-img" data-imgprod src="' + esc(it.img) + '" loading="lazy" alt="">' : '<span class="olp-img olp-noimg" aria-hidden="true">' + esc((x.marque || '').slice(0, 14)) + '</span>';
    return '<div class="olo-r olp-r cl" role="button" tabindex="0" data-opp="' + id + '" onclick="V2.offSelect(\'' + id + '\')" onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();V2.offSelect(\'' + id + '\')}">' +
      '<div class="olo-c olp-n" data-l="Ventes"><b class="olo-v">n° ' + V2.fmtNum(x.pos) + '</b></div>' +
      '<div class="olo-c olp-ph">' + img + '</div>' +
      '<div class="olo-c olo-prod"><span class="olo-marque">' + esc(x.marque || '') + '</span><span class="olo-nom">' + esc(x.nom || it.name || '') + '</span></div>' +
      '<div class="olo-c" data-l="Offilog HT"><b class="olo-v olp-prix">' + V2.fmtEur(it.price) + '</b></div>' +
      '<div class="olo-c" data-l="Sagitta net HT"><span class="olo-v">' + V2.fmtEur(x.s) + '</span></div>' +
      '<div class="olo-c" data-l="Pharmazon HT"><span class="olo-v">' + V2.fmtEur(x.z) + '</span>' + (x.promo ? '<span class="olp-promo">promotion</span>' : '') + '</div>' +
      '<div class="olo-c" data-l="Écart"><span class="olo-ecart bon">' + plcPct(x.e) + '</span><span class="olo-sous">sous le moins cher</span></div></div>';
  }
  function plcHtml() {
    var tout = plcPret() ? plcToutes() : null;
    if (tout === null) {
      var ferme = plcPret() && window.OFFILOG_EXCLUS && !(V2.offVitrineClasses && V2.offVitrineClasses());
      return '<p class="olo-etat" role="status">' + (ferme ? 'La liste des marques à retirer n\'est pas disponible : rien n\'est montré. Rouvrez l\'écran dans un instant.' : 'Chargement des prix Sagitta et Pharmazon…') + '</p>';
    }
    var f = plcSeuil(S.plcF || '10');
    var garde = plcGarde(tout, f);
    var q = oppNorm(S.plcQ || '').trim();
    var lignes = q ? garde.filter(function (x) { return oppTrouve((x.marque || '') + ' ' + (x.nom || '') + ' ' + (x.it.name || ''), q); }) : garde;
    var n = S.plcN || lotTable();
    var M = window.OFFILOG_MARCHE || {}, rel = M.releves || [], der = rel.length ? rel[rel.length - 1] : (M.maj || '');
    var C = window.OFFILOG_CATALOGUE;
    var tete = '<div class="olo-photo"><p class="olo-date"><b>Usage interne</b> : prix d\'achat de tiers, ne se remet pas à un pharmacien.</p>' +
      '<p>Classement des ventes du ' + esc(oppDate(der)) + (C && C.maj ? ', prix Offilog du ' + esc(oppDate(String(C.maj))) : '') +
      (window.SAGITTA_PRIX_MAJ ? ', Sagitta relevé du ' + esc(oppDate(window.SAGITTA_PRIX_MAJ)) : '') + '. Se recalcule à chaque mise à jour des prix. Marques exclues retirées ; Sagitta et Pharmazon tous deux connus.</p></div>';
    var segs = PLC_SEUILS.map(function (s) {
      return '<button type="button" class="v2-seg olo-seg' + (s.k === f.k ? ' on' : '') + '" role="tab" aria-selected="' + (s.k === f.k) + '" onclick="V2.offPlcFiltre(\'' + s.k + '\')">' + esc(s.label) + '<span class="cnt">' + V2.fmtNum(plcGarde(tout, s).length) + '</span></button>';
    }).join('');
    var nPromo = garde.filter(function (x) { return x.promo; }).length;
    var parTr = PLC_TR.map(function (t, i) { return garde.filter(function (x) { return plcTranche(x.pos) === i; }).length; });
    var synth = '<div class="olp-synth">' +
      '<div><b class="olo-v">' + V2.fmtNum(garde.length) + '</b><span class="olo-sous">produits</span></div>' +
      '<div><b class="olo-v">' + (garde.length ? plcPct(plcMediane(garde)) : '—') + '</b><span class="olo-sous">écart médian</span></div>' +
      '<div><b class="olo-v">' + V2.fmtNum(nPromo) + '</b><span class="olo-sous">face à une promotion Pharmazon</span></div>' +
      '<div><b class="olo-v">' + parTr.map(function (v) { return V2.fmtNum(v); }).join(' · ') + '</b><span class="olo-sous">ventes 1-100 · 101-500 · 501-1 000 · au-delà</span></div></div>';
    var recherche = '<div class="off-search olo-search">' + ICO('search', 19, 2) + '<input id="olp-q" autocomplete="off" aria-label="Chercher une marque ou un produit" placeholder="Chercher une marque ou un produit…" value="' + esc(S.plcQ || '') + '" oninput="V2.offPlcSearch(this.value)"></div>';
    var corps = '', trPrec = -1;
    lignes.slice(0, n).forEach(function (x) {
      var t = plcTranche(x.pos);
      if (t !== trPrec) { corps += '<div class="olp-tr" role="presentation">' + esc(plcTrLib(t)) + '</div>'; trPrec = t; }
      corps += plcLigne(x);
    });
    var plus = lignes.length > n ? '<button type="button" class="v2-btn olo-plus" onclick="V2.offPlcPlus()">Voir 50 de plus (' + V2.fmtNum(lignes.length - n) + ' restants)</button>' : '';
    return tete + '<div class="v2-segs olo-segs" role="tablist" aria-label="Écart avec le moins cher des deux">' + segs + '</div>' + synth + recherche +
      '<p class="olo-nb" role="status"><b>' + V2.fmtNum(lignes.length) + '</b> produit' + (lignes.length > 1 ? 's' : '') + (q ? ' pour « ' + esc(S.plcQ) + ' »' : '') + ', dans l\'ordre des ventes</p>' +
      (lignes.length ? '<div class="olo-l olp-l" role="list"><div class="olo-h olp-h" aria-hidden="true"><span>Ventes</span><span></span><span>Produit</span><span>Offilog HT</span><span>Sagitta net HT</span><span>Pharmazon HT</span><span>Écart</span></div>' + corps + '</div>' + plus : '<p class="olo-etat">Aucun produit ne correspond.</p>');
  }
  V2.offPlcFiltre = function (k) { S.plcF = k; S.plcN = 0; V2.render(); };
  V2.offPlcPlus = function () { S.plcN = (S.plcN || lotTable()) + 50; V2.render(); };
  var _plcTimer = null;
  V2.offPlcSearch = function (v) {
    S.plcQ = v || ''; S.plcN = 0;
    clearTimeout(_plcTimer);
    _plcTimer = setTimeout(function () {
      V2.render();
      var inp = document.getElementById('olp-q');
      if (inp) { inp.focus(); var l = inp.value.length; try { inp.setSelectionRange(l, l); } catch (e) {} }
    }, 120);
  };
  V2.offOppFiltre = function (k) { S.oppF = k; S.oppN = 0; V2.render(); };
  V2.offOppPlus = function () { S.oppN = (S.oppN || lotTable()) + 50; V2.render(); };
  var _oppTimer = null;
  V2.offOppSearch = function (v) {
    S.oppQ = v || ''; S.oppN = 0;
    clearTimeout(_oppTimer);
    _oppTimer = setTimeout(function () {
      V2.render();
      var inp = document.getElementById('olo-q');
      if (inp) { inp.focus(); var l = inp.value.length; try { inp.setSelectionRange(l, l); } catch (e) {} }
    }, 120);
  };

  // ── PAGE ──────────────────────────────────────
  // La barre de sélection et le volet de la fiche sont posés sur <body> (voir la fin de render) : ils partent avec l'écran.
  window.addEventListener('hashchange', function () {
    if (/^#offilog(\/|$)/.test(location.hash || '')) return;
    var b = document.body.querySelector(':scope > #off-mktbar'); if (b) document.body.removeChild(b);
    var v = document.body.querySelector(':scope > .off-insp'); if (v) document.body.removeChild(v);
  });
  V2.pages.offilog = {
    render: function (root, param) {
      injectCss();
      // consommer le param de deep-link UNE fois (avant : re-forçait S.sel à chaque render → inspecteur inrefermable)
      if (param != null && param !== '' && String(param) !== String(S._lastParam)) { S.sel = param; }   // lien direct vers un produit : la liste reste derrière le volet
      S._lastParam = param;

      // Données : meilleures ventes (requis) + OFFILOG (veille, optionnel, en fond)
      if (!window.OFFILOG_BEST) {
        if (bestFail) {
          root.innerHTML = V2.topbar({ back: true }) +
            '<div class="v2-wrap"><div class="v2-empty">' +
              '<div class="v2-empty-ico">' + ICO('alert', 64, 1.4) + '</div>' +
              '<div class="v2-empty-t">Chargement impossible</div>' +
              '<div class="v2-empty-d">Les meilleures ventes Offilog n\'ont pas pu être chargées (connexion ?).</div>' +
              '<button class="v2-btn v2-btn-primary" onclick="V2.offRetry()">' + ICO('back', 16, 2) + ' Réessayer</button>' +
            '</div></div>';
          return;
        }
        // squelette (forme des futures cartes) au lieu du spinner sur la grille lourde
        // Le squelette porte DÉJÀ la marque : sans ça, l'écran s'ouvre sur un
        // titre générique puis saute sur le logo — un clignotement d'identité.
        root.innerHTML = V2.topbar({ back: true }) +
          '<div class="v2-wrap' + (M1 ? ' olm' : '') + '">' +
            (M1 ? '<header class="olm-hd"><div class="olm-hd-t"><p class="olm-eye">La centrale parapharmacie d\'Intégral</p><h1 class="olm-h1">Offilog</h1></div></header>'
              : '<div class="offb"><div class="offb-bar"></div><div class="offb-in">' +
              '<div class="offb-id">' +
                '<img class="offb-logo" src="' + MOD_BASE + 'logos/offilog.png" width="444" height="70" alt="Offilog" decoding="async">' +
                '<div class="offb-bl">La centrale parapharmacie d\'Intégral</div>' +
              '</div>' +
            '</div></div>') +
            '<div class="v2-page-sub">Chargement du rayon…</div>' +
            skeletonGrid(12) +
          '</div>';
        ensureBest(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); }); // on rend dès que les ventes sont là
        return;
      }
      // Veille concurrents : chargée UNE SEULE FOIS en tâche de fond (n'empêche pas l'affichage)
      if (!window.OFFILOG && !offTried) {
        offTried = true;
        V2.loadFiles(['offilog']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      }
      // Prix publics Leclerc + rayons fins : publics, légers, en tâche de fond
      if (!window.LECLERC_PUB && !lecTried) {
        lecTried = true;
        V2.loadFiles(['leclercpub', 'offilogcats', 'offilogmarche']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      }
      // Prix Pharmazon (comparaison achat) : chargés UNE SEULE FOIS en tâche de fond
      // — jamais côté OPSO (SANS_PHARMAZON, conditions d'un tiers, brief 29/09/2026).
      if (!SANS_PHARMAZON && !window.PHARMAZON && !pzTried) {
        pzTried = true;
        ensurePz(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      }
      // Tarif d'achat Sagitta (conditions d'un tiers) : adresse signée, une fois
      if (!SANS_SAGITTA && !window.SAGITTA_PRIX && !sgTried) {
        sgTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['sagittaprix']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); }); } catch (e) {} }
      }
      // Catalogue OCP (conditions d'un tiers) : adresse signée, une fois, jamais côté OPSO
      if (!SANS_OCP && !window.OCP_PRIX && !ocpTried) {
        ocpTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['ocpprix']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); }); } catch (e) {} }
      }
      // CERP (offres mensuelles) et Paraph (catalogue 2025) : fichiers protégés `conccerp` et `concgroupements`,
      // adresse signée, une fois chacun, jamais demandés côté OPSO.
      if (!SANS_CERP && !window.CONCURRENTS_CERP && !cerpTried) {
        cerpTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['conccerp']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      if (!SANS_PARAPH && !window.CONCURRENTS_GROUPEMENTS && !paraphTried) {
        paraphTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['concgroupements']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // Prix catalogue des laboratoires (tarifs de tiers) : adresse signée, une fois, jamais côté OPSO.
      // Fichier absent ou en échec : l'écran reste tel quel (aucun prix catalogue, aucune erreur).
      if (OPSO && !window.OFFILOG_CAT_OPSO && !catOpsoTried) {
        catOpsoTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['offilogcatopso']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      if (!SANS_PCAT && !window.OFFILOG_PRIX_CAT && !pcatTried) {
        pcatTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['offilogprixcat']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // ── Tout le catalogue (OPSO uniquement) : catalogue complet (8 498 réf.,
      // public) + son prix Offilog (protégé), en tâche de fond — brief 29/09/2026.
      if (OPSO && !window.OFFILOG_LIVE && !liveTried) {
        liveTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['offiloglive', 'offiloglivprix']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // Accès de test Offilog (réglage protégé) : OPSO seul, une fois.
      if (OPSO && !window.OPSO_OFFILOG_ACCES && !accesTried) {
        accesTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['opsooffilogacces']).then(function () { if (!window.OPSO_OFFILOG_ACCES) return; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // Prix publics Pharmacie des Drakkars (léger, généré) — jamais côté CRM
      // (Drakkars n'a de sens que pour la comparaison OPSO « jamais moins cher »).
      if (OPSO && !window.DRAKKARS_PUB && !dkPubTried) {
        dkPubTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['drakkarspub']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // Prix publics Farmaline, Maxi Para, Cap 3000 (légers, générés) — CRM et OPSO, en tâche de fond.
      if (!pubsTried) {
        pubsTried = true;
        if (V2.loadFiles) { try { V2.loadFiles(['farmalinepub', 'maxiparapub', 'cap3000pub', 'citypharmapub']).then(function () { idxBuilt = false; if (V2.route && V2.route.name !== 'offilog') return; V2.render(); }); } catch (e) {} }
      }
      // les deux morceaux (catalogue, prix protégés) arrivent dans un ordre
      // quelconque : on retente la fusion à chaque rendu, c'est idempotent.
      if (V2.fusionnerPrixBest) { try { V2.fusionnerPrixBest(); } catch (e) {} }
      if (!SANS_PHARMAZON && V2.fusionnerPrixPharmazon) { try { V2.fusionnerPrixPharmazon(); } catch (e) {} }
      buildIndex();
      if (M1) { renderV3(root); return; }   // l'écran du CRM : trois onglets (voir renderV3) ; ce qui suit est l'écran de l'app OPSO

      var base = filteredBase();
      var c = counts(base);
      var RAYON_K = {}; RAYONS.forEach(function (r) { RAYON_K[r.k] = 1; });
      var filtered = (S.chip === 'all') ? base : base.filter(function (it) { return matchChip(it, S.chip); });
      // les sous-rayons portés par le rayon sélectionné (avant le filtre fin,
      // pour que les pastilles gardent leurs comptes)
      var sousDispo = {};
      if (RAYON_K[S.chip]) {
        for (var si = 0; si < filtered.length; si++) {
          var sr = filtered[si].sousRayon;
          if (sr) sousDispo[sr] = (sousDispo[sr] || 0) + 1;
        }
        if (S.sous && !sousDispo[S.sous]) S.sous = '';
        if (S.sous) filtered = filtered.filter(function (it) { return it.sousRayon === S.sous; });
      } else if (S.sous) { S.sous = ''; }
      var cmpHtml = cmpBlock(filtered);   // d'abord : il corrige l'état (source absente, sens interdit sur OPSO)
      filtered = filtered.filter(function (it) { return cmpPasse(it, S.cmp, S.sens); });
      filtered = sorted(filtered);
      var total = filtered.length;
      var pages = Math.max(1, Math.ceil(total / PER_PAGE));
      if (S.page >= pages) S.page = pages - 1;
      if (S.page < 0) S.page = 0; S.nShow = 0;
      var pageItems = filtered.slice(S.page * PER_PAGE, (S.page + 1) * PER_PAGE);
      var nbTotal = (window.OFFILOG_BEST || []).length;
      var gridItems = pageItems;

      // Chips de CATÉGORIE uniquement (Santé, Beauté, Hygiène…) — repliés dans les
      // filtres avancés. Les « verdicts » (alerte / bien placé) vivent dans la
      // bande du haut ; le raccourci Pharmazon reste ici, discret.
      var advChips = CHIPS.map(function (f) {
        if (f.k === 'alerte') return '';   // porté par la tuile-verdict rouge
        if (f.k === 'monte') return '';    // porté par le groupe « Le marché »
        if (f.k === 'all') return '';      // porté par « Tout le rayon »
        if (RAYON_K[f.k]) return '';       // porté par la bande des rayons
        var n = c[f.k] || 0;
        if (f.k === 'avecpcat' && (SANS_PCAT || n === 0)) return '';
        if (n === 0) return '';
        var on = S.chip === f.k ? ' on' : '';
        return '<button class="v2-seg' + on + '" style="--sc:' + f.sc + '" onclick="V2.offFilter(\'' + f.k + '\')">' +
          (f.k === 'all' ? '' : '<span class="sw"></span>') + esc(f.label) + '<span class="cnt">' + V2.fmtNum(n) + '</span></button>';
      }).join('');

      // Groupe « Le marché » : n'apparaît que si le relevé porte vraiment un
      // mouvement. Un bouton à 0 produit ferait croire à une panne de données.
      var mktChips = '';
      if ((c.monte || 0) > 0) {
        var mOn = S.chip === 'monte' ? ' on' : '';
        mktChips = '<button class="v2-seg' + mOn + '" style="--sc:' + CHIP_BY_KEY.monte.sc + '" ' +
          'title="Produits qui gagnent au moins 20 % de leur rang depuis le relevé précédent" ' +
          'onclick="V2.offFilter(\'monte\')"><span class="sw"></span>' + esc(CHIP_BY_KEY.monte.label) +
          '<span class="cnt">' + V2.fmtNum(c.monte) + '</span></button>';
      }

      var insHtml = '';
      if (S.sel != null) {
        var sp = byEan.get(String(S.sel)) || items.filter(function (x) { return String(x.id) === String(S.sel); })[0];
        if (sp) insHtml = inspector(sp); else S.sel = null;
      }

      var gridHtml = total
        ? '<div class="off-grid">' + gridItems.map(card).join('') + '</div>' + pager(total, pages)
        : '<div class="v2-empty"><div class="v2-empty-ico">' + ICO('search', 64, 1.4) + '</div>' +
          '<div class="v2-empty-t">Aucun produit</div><div class="v2-empty-d">Rien ne correspond à ce filtre et cette recherche.</div></div>';

      function sortBtn(v, l) { return '<button class="off-sortbtn' + (S.sort === v ? ' on' : '') + '" onclick="V2.offSort(\'' + v + '\')">' + l + '</button>'; }

      var qVal = S.q.replace(/"/g, '&quot;');
      var clrBtn = S.q ? '<button class="clr" onclick="V2.offSearch(\'\')">' + ICO('close', 16, 2) + '</button>' : '';

      // Contexte de la sélection courante (calme, une ligne) : ce qu'on regarde.
      var ctxLabel = (S.chip === 'all')
        ? (S.q ? 'Résultats pour « ' + esc(S.q) + ' »' : 'Meilleures ventes')
        : esc((CHIP_BY_KEY[S.chip] && CHIP_BY_KEY[S.chip].label) || 'Sélection');

      // Bloc « Filtres » : progressive disclosure. Fermé par défaut = page calme.
      var advOpen = S.adv;
      var advBtn = '<button type="button" class="off-advbtn' + (advOpen ? ' open' : '') + '" onclick="V2.offToggleAdv()">' +
          ICO('grid', 15, 2) + ' Filtres' +
          (S.chip === 'avecpcat' || S.chip === 'monte' ? '<span class="off-advbtn-tag">' + esc(CHIP_BY_KEY[S.chip].label) + '</span>' : '') +
          '<span class="off-advbtn-chev">' + ICO('chev', 14, 2.2) + '</span></button>';
      var advPanel = advOpen
        ? '<div class="off-adv">' +
            (advChips ? '<div class="off-adv-l">Repères concurrence</div>' +
              '<div class="v2-segs off-adv-segs">' + advChips + '</div>' : '') +
            (mktChips ? '<div class="off-adv-l">Le marché</div>' +
              '<div class="v2-segs off-adv-segs">' + mktChips + '</div>' : '') +
            '<div class="off-adv-l">Trier</div>' +
            // « Écart concurrent » disparaît côté OPSO avec la chip et le badge
            // rouge qu'il sert (brief §4) — la comparaison à « notre achat » n'y
            // a pas de sens.
            '<div class="off-sort">' + sortBtn('ventes', 'Meilleures ventes') + sortBtn('mvt', 'Progression') +
              (OPSO ? '' : sortBtn('ecart', 'Écart concurrent')) + sortBtn('prix_asc', 'Prix ↑') + sortBtn('prix_desc', 'Prix ↓') +
              (!SANS_PCAT && (c.avecpcat || 0) > 0 ? sortBtn('pcat', 'Plus fort écart au prix catalogue') : '') + '</div>' +
          '</div>'
        : '';

      var searchHtml = '<div class="off-search">' + ICO('search', 19, 2) +
            '<input id="off-search-input" autocomplete="off" placeholder="Rechercher par produit, marque ou EAN…" value="' + qVal + '" oninput="V2.offSearch(this.value)">' + clrBtn + '</div>';
      root.innerHTML = V2.topbar({ back: true }) + '<div class="v2-wrap' + (S.sel != null ? ' v2-detail-shift" style="--detw:392px"' : '"') + '>' +
          (V2.priceTabs ? V2.priceTabs('offilog') : '') +
          brandHead() +
          accesTest() +
          bandeauCond() +
          rayons(c) +
          (RAYON_K[S.chip] ? sousRayons(sousDispo) : '') +
          searchHtml +
          // La bande verdict (alerte/bien placé) compare au prix d'achat Intégral :
          // aucun sens côté OPSO, où ce prix n'existe pas — brief §4.
          (OPSO ? '' : verdictBand(filtered)) +
          cmpHtml +
          '<div class="off-toolbar">' +
            '<div class="off-count"><b class="mono">' + V2.fmtNum(total) + '</b> produit' + (total > 1 ? 's' : '') + ' · ' + ctxLabel + '</div>' +
            (V2.offVitrine ? '<button type="button" class="v2-btn v2-btn-primary" onclick="V2.offVitrine()">' + ICO('download', 15, 2) + ' Catalogue client</button>' : '') +
            advBtn +
          '</div>' +
          advPanel +
          gridHtml +
        '</div>' + insHtml +
        mktBarHtml();
      // La barre vit sous <body> : #v2-root garde la transformation de son animation d'entrée (mo-view-in),
      // et un position:fixed placé dedans se cale sur la page au lieu de l'écran — mesuré sous WebKit le
      // 20/10/2026 : barre à 4 059 px du haut d'une fenêtre de 900, bouton « Aperçu » hors de vue.
      var barVieille = document.body.querySelector(':scope > #off-mktbar');
      if (barVieille) document.body.removeChild(barVieille);
      var barNeuve = root.querySelector('#off-mktbar');
      if (barNeuve) document.body.appendChild(barNeuve);
      // Le volet de la fiche produit suit la même règle, pour la même raison — mesuré sous WebKit le 18/11/2026 :
      // fiche ouverte depuis le bas de la liste « Opportunités », volet resté en haut de la page, hors de vue.
      var voletVieux = document.body.querySelector(':scope > .off-insp');
      if (voletVieux) document.body.removeChild(voletVieux);
      var voletNeuf = root.querySelector('.off-insp');
      if (voletNeuf) document.body.appendChild(voletNeuf);

      // ── Motion « façon Framer Motion » (discret, 150–300ms, RM-safe via l'API) ──
      var mo = V2.motion;
      if (mo) {
        var grid = root.querySelector('.off-grid');
        var isFirst = firstPaint;
        // 1) FLIP : les cartes qui restent affichées glissent de leur ancienne
        //    position vers la nouvelle quand on filtre par famille ou « alertes ».
        var didFlip = false;
        if (grid && flipRects && !mo.reduced()) {
          var cards = grid.querySelectorAll('.off-card');
          for (var fi = 0; fi < cards.length; fi++) {
            var c = cards[fi];
            var prev = flipRects.get(String(c.getAttribute('data-id')));
            if (!prev) continue;
            var now = c.getBoundingClientRect();
            var dx = prev.left - now.left, dy = prev.top - now.top;
            if (!dx && !dy) continue;
            try {
              c.animate(
                [{ transform: 'translate(' + dx + 'px,' + dy + 'px)' }, { transform: 'none' }],
                { duration: 300, easing: 'cubic-bezier(.22,.61,.36,1)' }
              );
              didFlip = true;
            } catch (e) {}
          }
        }
        flipRects = null;
        // 2) Cascade d'entrée sur les premières cartes — seulement au 1er affichage
        //    (pas à chaque frappe de recherche / tri / pagination), et jamais pendant un FLIP.
        if (grid && isFirst && !didFlip) {
          mo.stagger(grid.querySelectorAll('.off-card'), { step: 34, cap: 10, y: 8 });
        }
        // 3) Count-up des 2 chiffres verdict quand la bande arrive à l'écran —
        //    au 1er affichage seulement (pas à chaque frappe de recherche).
        var vwrap = root.querySelector('.off-verdict-wrap');
        if (vwrap && isFirst) {
          mo.inView(vwrap, function (el) {
            var cs = el.querySelectorAll('[data-count]');
            for (var i = 0; i < cs.length; i++) mo.countUp(cs[i]);
          });
        }
        firstPaint = false;
        // 4) Tuile verdict rouge (le signal fort) rendue magnétique : elle « penche »
        //    de quelques px vers le curseur (physique alignée sur V2.motion, RM/touch-safe).
        bindVerdictMagnetic(mo);
      }
    }
  };
})();
