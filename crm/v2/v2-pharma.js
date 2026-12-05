/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Pilier "Opportunités pharmacie" (pages.pharma)
   Vue A : liste des officines (CA du mois + marge nette générée)
   Vue B : fiche opportunités — top marché OPS+CPR+HP que la pharma
           ne commande PAS, classé en 8 catégories.
   ── Vanilla JS pur · IIFE · zéro dépendance · zéro emoji ──
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  V2.pages = V2.pages || {}; // ce fichier charge AVANT v2-app.js → on garantit le registry

  // helpers locaux (V2.esc/V2.cap définis dans v2-app.js, chargé APRÈS → on défère)
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }

  // ── State local module (toggle cartes catégories + recherche) ──
  // collapsed[catKey] === true → carte repliée. Par défaut : 1ère ouverte.
  var collapsed = {};
  // Repli des sections secondaires de la fiche (Top 5, Best-sellers IP).
  // true = repliée. Par défaut repliées (cf. sectionOpen()).
  // 30/10/2026 (Will) : « CA par génériqueur » s'ouvre déplié, dans les deux vues ; un clic le replie.
  var sectionCollapsed = { gnq: false };
  function sectionOpen(key) { return (key in sectionCollapsed) ? !sectionCollapsed[key] : false; }
  var searchQuery = '';

  // 19/10/2026 — « Mes officines » au téléphone, vue Tous : 2 391 lignes d'un coup = page de 178 000 px. On n'en montre que 50 à la fois.
  // Actif seulement : téléphone + JARVIS + aucun commercial choisi + pas un commercial restreint + plus de 50 lignes. Sinon rendu inchangé.
  // 30/10/2026 — « plus clair » : sur « Mes officines » (hors OPSO), des cartes : 30 à la fois, à toutes les largeurs
  var OF_PAR = 50, ofVues = OF_PAR, ofCle = '', ofRedessine = null;
  // ── 20/11/2026 — « Le répertoire » : l'écran Officines devient un tableau (une ligne par officine) ──
  // État du tableau : tournée choisie (code, « » = toutes), seulement les officines à rappeler, colonne de tri et son sens (1 croissant, -1 décroissant).
  var ofl = { tourn: '', rap: false, tri: 'ca', sens: -1, trnDemande: false, moi: true };   // moi : « Mon secteur » au menu (ofNoms)
  // 03/12/2026 — v5 : plus de tri sur notre marge ni sur « À rappeler » (l'ordre de la liste les trahirait) : les deux sont dans le tiroir « Côté Intégral »
  var OFL_TRIS = { ca: ['Chiffre d’affaires', -1], nom: ['Nom', 1], marge: ['Marge du pharmacien', -1], tourn: ['Tournée', 1] };
  // 26/11/2026 — planche « JARVIS au téléphone : 11 choix » (choix de Will) : l'écran est-il dessiné pour le téléphone (640 px et moins) ?
  // Même condition que viArrivee et rv2Glisse. Sans écran (tests) ou à l'ordinateur : false, et le HTML produit ne change pas d'un caractère.
  function telEcran() { try { return !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches); } catch (e) { return false; } }
  // Tournée de livraison de chaque officine : même règle que « ficheDe » de v2-tournees.js (son code, sinon la fiche reliée). Recalculée quand le fichier arrive.
  var _trnRef = null, _trnIdx = null;
  function trnIdx() {
    var T = window.TOURNEES_ECRAN; if (!T || !T.tournees) return null;
    if (_trnRef === T) return _trnIdx;
    var m = {};
    Object.keys(T.tournees).forEach(function (k) {
      (T.tournees[k].arrets || []).forEach(function (a) {
        [a.id, a.fi].forEach(function (id) { if (id == null || id === '') return; var l = m[String(id)] || (m[String(id)] = []); if (l.indexOf(k) < 0) l.push(k); });
      });
    });
    _trnRef = T; _trnIdx = m; return m;
  }
  function trnDe(p) { var m = trnIdx(); return (m && m[String(p.id)]) || []; }
  function ofActif(n) { return n > OF_PAR && !isOpso(); }
  function ofRaz() {   // la clé change (commercial, onglet, recherche, tournée, filtre, tri) → retour aux 50 premières
    var cle = (V2.commFilter || '') + '|' + ofl.moi + '|' + secteurTab + '|' + searchQuery + '|' + ofl.tourn + '|' + ofl.rap + '|' + ofl.tri + '|' + ofl.sens;
    if (cle !== ofCle) { ofCle = cle; ofVues = OF_PAR; }
  }
  // 50 lignes, puis un bouton « Voir les 50 suivantes » ; chaque appui en ajoute 50.
  function ofCarte(filtered, masc) {
    ofRaz();
    var vues = Math.min(ofVues, filtered.length), reste = filtered.length - vues;
    return {
      n: V2.fmtNum(filtered.length) + ' officines · ' + V2.fmtNum(vues) + ' affichées',
      html: filtered.slice(0, vues).map(ligneOuCarte).join('') +
        (reste > 0 ? '<div class="of-suite"><button type="button" class="v2-btn v2-btn-ghost" onclick="V2.pharmaOfPlus()">Voir les ' + Math.min(reste, OF_PAR) +
          (masc ? ' suivants' : ' suivantes') + '</button><span class="of-reste">(' + V2.fmtNum(reste) + (masc ? ' restants)' : ' restantes)') + '</span></div>' : '')
    };
  }
  var _chartBind = null;   // bind du chart 13 mois (homogénéisé avec Pilotage), appelé après render
  // Sélection de produits cochés (bouton +) pour le PDF RDV — propre à une pharma
  var selCips = null;   // Set des CIP cochés
  var selPid = null;    // pharma à laquelle appartient la sélection courante
  // Filtre segment OPSO : 'all' | 'cliente' | 'prospect'
  var opsoFilter = 'all';
  var secteurTab = 'clients';   // JARVIS : bascule Clients / Prospects (par UGA) dans l'onglet Officines
  // Sous-onglet Opportunités : 'officines' | 'groupements' | 'listes'
  var pharmaView = 'officines';
  var selGroup = null;        // groupement ouvert
  var netScope = 'reseau';    // réf. de la reco fiche : 'reseau' (réseau IP) | 'groupement' (son groupement)
  var recoFam = null;         // famille active dans la fiche officine (master-détail)
  var recoInitKey = null;     // (pid|scope) déjà pré-sélectionné ? — tout coché par défaut
  var grpListFilter = 'all';  // listing best rotations groupement : 'all' | 'gap' (ce qu'elle ne commande pas)
  var grpRotExpanded = false; // demande Pauline G. (10/09/2026) : la fiche montre trop de lignes d'un coup — repliée par défaut, 15 lignes visibles, bouton « Voir tout »
  var selList = null;         // liste personnalisée ouverte (id)
  var grpCollapsed = {};      // repli des catégories en vue groupement / liste

  // ── Listes personnalisées (Big pharma, PDA, NR…) — localStorage ──
  var LISTS_KEY = 'v2_pharma_lists';
  function listsGet() { try { return JSON.parse(localStorage.getItem(LISTS_KEY) || '[]'); } catch (e) { return []; } }
  function listsSave(a) { try { localStorage.setItem(LISTS_KEY, JSON.stringify(a)); } catch (e) {} }
  function listGet(id) { var a = listsGet(); for (var i = 0; i < a.length; i++) if (a[i].id === id) return a[i]; return null; }
  function listUpsert(l) { var a = listsGet(), f = false; for (var i = 0; i < a.length; i++) { if (a[i].id === l.id) { a[i] = l; f = true; } } if (!f) a.push(l); listsSave(a); }
  function listIdsObj(l) { var o = {}; (l && l.ids || []).forEach(function (id) { o[String(id)] = 1; }); return o; }
  // état temporaire du sélecteur d'ajout de pharmacies
  var plPick = { q: '', grp: '', set: null };

  // ── Helpers OPSO ──────────────────────────────────────────────
  function isOpso() { return !!(window.V2_BRAND && window.V2_BRAND.opso); }
  // 11/09/2026 — espace Escale Pharma (escale/v2) : même écran, libellés à son nom.
  function isEscale() { return !!(window.V2_BRAND && window.V2_BRAND.escale); }
  // 30/11/2026 nuit — taux par tranche « national » : lu dans livraison.moy du fichier de marge, celle d'Escale aussi dans l'espace Intégral
  // pour un compte qui reçoit un jeu Escale (V2.moyEscale, v2-boot.js). reseauLbl, lui, parle des VENTES : il suit l'espace seul.
  function moyEscale() { return V2.moyEscale ? V2.moyEscale() : isEscale(); }
  function reseauLbl(court) { return isEscale() ? (court ? 'Réseau Escale' : 'Réseau Escale Pharma') : (court ? 'Réseau Intégral' : 'Réseau Intégral Pharma'); }

  // Badge HTML cliente / prospect (OPSO uniquement)
  function opsoBadge(p) {
    if (!isOpso()) return '';
    if (p.inDb) {
      return '<span class="opso-badge opso-badge-cliente">Cliente</span>';
    }
    return '<span class="opso-badge opso-badge-prospect">Prospect</span>';
  }

  // ── Définition des 8 catégories (ordre EXACT du brief) ─────────
  var CATS = [
    { key: 'pp',     label: 'Princeps · Petits prix',    sub: '0 – 4,33 €',      color: '#1E9E6A', cap: 30 },
    { key: 'mi',     label: 'Princeps · Intermédiaires', sub: '4,33 – 468 €',    color: '#0050E6', cap: 30 },
    { key: 'ch',     label: 'Princeps · Chers',          sub: '> 468 €',         color: '#63B9FE', cap: 20 },
    { key: 'froid',  label: 'Froid',                     sub: 'chaîne du froid', color: '#00B5D8', cap: 30 },
    { key: 'gen',    label: 'Génériques',                sub: '',                color: '#737A8C', cap: 30 },
    { key: 'genp',   label: 'Génériques partenaires',    sub: '',                color: '#1E9E6A', cap: 30 },
    { key: 'biosim', label: 'Biosimilaires',             sub: '',                color: '#6D4FC4', cap: 20 },
    { key: 'nr',     label: 'Non remboursés',            sub: 'marge libre',     color: '#4A5878', cap: 30 }
  ];

  // ── Index BENCHMARK (Map cip13 → bench) — construit une seule fois ──
  var _benchIdx = null;
  var _nrIdx = null; // Set des CIP NR (Sagitta shortlist)
  function benchIndex() {
    if (_benchIdx) return _benchIdx;
    _benchIdx = new Map();
    var B = window.BENCHMARK || [];
    for (var i = 0; i < B.length; i++) {
      var b = B[i];
      if (b.cip13) _benchIdx.set(String(b.cip13), b);
    }
    return _benchIdx;
  }
  function nrIndex() {
    if (_nrIdx) return _nrIdx;
    _nrIdx = new Set();
    var S = window.SAGITTA_SHORTLIST || [];
    for (var i = 0; i < S.length; i++) {
      var c = String(S[i].cip13 || S[i].cip || '');
      if (c) _nrIdx.add(c);
    }
    return _nrIdx;
  }

  // Mounjaro et Wegovy : remboursés depuis le 15/06/2026, mais sans marché Ameli dans
  // le BENCHMARK (has_ameli=false) → ils tombaient en « Non remboursés » à 15 %.
  // Décision Will 14/09/2026 : barème des remboursés. Tous dosages, par désignation.
  function rembourseForce(b) {
    return !!(b && /^(MOUNJARO|WEGOVY)\b/i.test(String(b.designation || '')));
  }

  // Remboursable = présent en BENCHMARK avec has_ameli ET pas NR Sagitta
  function isRemboursable(cip) {
    var c = String(cip || '');
    if (!c) return false;
    var b = benchIndex().get(c);
    if (rembourseForce(b)) return true;
    if (nrIndex().has(c)) return false;
    return !!(b && b.has_ameli === true);
  }
  // 06/11/2026 — Le panneau produit (v2-comptoir.js) lit la MÊME règle pour les biosimilaires.
  // null tant que BENCHMARK ou Sagitta manquent : l'index, construit une seule fois, resterait vide.
  V2.estRemboursable = function (cip) {
    return (window.BENCHMARK && window.BENCHMARK.length && window.SAGITTA_SHORTLIST) ? isRemboursable(cip) : null;
  };

  // ── Marge nette officine — ce que la pharmacie gagne grâce à Intégral ──
  // Barème V2.margeNetteBoite (v2-boot.js). 25/09/2026 — Will : calculable sur le PRINCEPS
  // remboursé (tranches pp/mi/ch + froid). 06/11/2026 — Will : « sur les biosimilaires c'est
  // possible de calculer, c'est uniquement sur NR et générique que c'est pas possible » :
  // les biosimilaires remboursés suivent le même barème (contrôle isRemboursable conservé).
  // Génériques et NR (marge libre, incalculable) → hors calcul, jamais 0 € déguisé en marge.
  // Produit inconnu du BENCHMARK : on ne compte rien (jamais de fausse marge).
  function margeNettePrinceps(cat) { return cat === 'pp' || cat === 'mi' || cat === 'ch' || cat === 'froid' || cat === 'biosim'; }
  function margeNetteCat(cip) {
    var b = cip ? benchIndex().get(cip) : null;
    return b ? classifyNature(b, cip) : null;
  }
  function margeNetteLigne(s) {
    var cip = String(s.artCode || '');
    var cat = margeNetteCat(cip);
    if (!margeNettePrinceps(cat) || !isRemboursable(cip)) return 0;
    return V2.margeNetteBoite(s.puNet || 0, true) * (s.qte || 0);
  }
  function margeNettePharma(sales) {
    var total = 0;
    for (var i = 0; i < sales.length; i++) total += margeNetteLigne(sales[i]);
    return total;
  }

  // ── Ventes d'une pharma ────────────────────────────────────────
  // Index ventes par pharmacie (construit 1× par jeu de données) — évite N×filter(325k)
  var _salesIdx = null, _salesIdxRef = null;
  function salesIndex() {
    if (_salesIdx && _salesIdxRef === V2.sales) return _salesIdx;
    _salesIdx = {}; var S = V2.sales || [];
    for (var i = 0; i < S.length; i++) { var k = String(S[i].pharmacyId); (_salesIdx[k] || (_salesIdx[k] = [])).push(S[i]); }
    _salesIdxRef = V2.sales; return _salesIdx;
  }
  // toutes ventes d'une pharma, TOUS commerciaux (vue groupements = vue d'équipe)
  // 24/09/2026 — confidentialité : rien pour l'officine d'un collègue (V2.voitVentesDe, v2-boot.js)
  function pharmaSalesAll(pid) { if (V2.voitVentesDe && !V2.voitVentesDe(pid)) return []; return salesIndex()[String(pid)] || []; }
  V2.pharmaVentesDe = pharmaSalesAll;   // 28/10/2026 — « À rappeler » (v2-decrochage.js) : les habitudes interrompues des seules lignes affichées
  // cliente ou non — pas un chiffre de vente : reste vrai pour l'officine d'un collègue
  function aDesVentes(pid) { return (salesIndex()[String(pid)] || []).length > 0; }
  function pharmaSales(pid) {
    var base = pharmaSalesAll(pid);
    return V2.commFilter ? base.filter(function (s) { return s.commercial === V2.commFilter; }) : base;
  }
  // ── 14/10/2026 : « Notre marge » (ce que les ventes rapportent à l'entreprise) — PAS la « marge nette » ci-dessus,
  // qui est celle de la pharmacie. Source : V2.notreMarge (v2-boot.js), estimation de la direction.
  // Mêmes mois et même périmètre que le CA de la fiche et de la liste : tous les mois des ventes chargées,
  // filtrés par le commercial affiché. Rien (null) si le fichier est absent ou si l'officine est celle d'un collègue ;
  // aucun repli sur la règle forfaitaire ici (trop approximative à l'échelle d'un client).
  var _moisVentes = null;
  function moisVentes() {
    var m = _moisVentes, S = V2.sales || [];
    if (m && m.ref === S && m.n === S.length) return m;
    var lo = 1e9, hi = -1;
    for (var i = 0; i < S.length; i++) { var k = (+S[i].year || 0) * 12 + (+S[i].month || 1) - 1; if (k < lo) lo = k; if (k > hi) hi = k; }
    var cl = function (k) { var mm = k % 12 + 1; return Math.floor(k / 12) + '-' + (mm < 10 ? '0' : '') + mm; };
    return (_moisVentes = { ref: S, n: S.length, du: hi >= 0 ? cl(lo) : '', au: hi >= 0 ? cl(hi) : '' });
  }
  function notreMargeDe(pid) {
    var NM = V2.notreMarge;
    if (!NM || !NM.dispo() || (V2.voitVentesDe && !V2.voitVentesDe(pid))) return null;
    var mv = moisVentes(); if (!mv.du) return null;
    return NM.somme({ pid: String(pid), comms: V2.commFilter ? [V2.commFilter] : null, du: mv.du, au: mv.au });
  }
  // libellé période couverte par les données (ex. "cumul 5 mois · janv.–mai 2026")
  function periodLabel() {
    var MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    var ms = {}, parCom = {};
    // 11/09/2026 — perf : mémorisé sur la référence de V2.sales (passe complète sinon)
    if (periodLabel._ref === V2.sales && periodLabel._val != null) return periodLabel._val;
    (V2.sales || []).forEach(function (s) {
      if (!s.month) return;
      // 14/10/2026 — année 2027 : un mois = année × 12 + mois − 1 (comme mkey du Pilotage), jamais le seul numéro de mois
      // (janvier 2027 était pris pour janvier 2026). Les mois consécutifs restent consécutifs, y compris d'une année à l'autre.
      var k = (+s.year || 0) * 12 + s.month - 1;
      ms[k] = 1;
      if (s.commercial) (parCom[s.commercial] || (parCom[s.commercial] = {}))[k] = 1;
    });
    var ks = Object.keys(ms).map(Number).sort(function (a, b) { return a - b; });
    periodLabel._ref = V2.sales;
    if (!ks.length) return (periodLabel._val = '');
    var der = ks[ks.length - 1];
    var moisDe = function (k) { return MN[k % 12]; }, anDe = function (k) { return Math.floor(k / 12); };
    var span = anDe(ks[0]) === anDe(der) || !anDe(ks[0])
      ? moisDe(ks[0]) + '–' + moisDe(der) + (anDe(der) ? ' ' + anDe(der) : '')
      : moisDe(ks[0]) + ' ' + anDe(ks[0]) + '–' + moisDe(der) + ' ' + anDe(der);
    // 25/09/2026 — garde « mois incomplet » (reference_dernier_mois_incomplet) : chaque secteur
    // a son fichier, qui ne s'arrête pas forcément au même mois. Les listes sont des cumuls
    // (rien n'est écarté ni comparé), mais l'étiquette le DIT quand le dernier mois manque à un
    // secteur actif dans les 3 mois d'avant (un secteur parti plus tôt ne compte pas).
    var actifs = 0, courts = 0;
    Object.keys(parCom).forEach(function (c) {
      var m = parCom[c]; if (!(m[der - 1] || m[der - 2] || m[der - 3] || m[der])) return;
      actifs++; if (!m[der]) courts++;
    });
    var note = courts ? ' (' + moisDe(der) + ' incomplet : ' + courts + ' secteur' + (courts > 1 ? 's' : '') + ' sur ' + actifs + ' s\'arrête' + (courts > 1 ? 'nt' : '') + ' avant)' : '';
    return (periodLabel._val = 'cumul ' + ks.length + ' mois · ' + span + note);
  }

  // ══ 11/11/2026 — Façon 1 « L'étiquette » (préfixe cl1-) : sous chaque chiffre clé, une ligne « quoi · période », puis un MOT
  // face à la moyenne de nos clients. Seuils fixes (consigne § 2.3) : écart de 10 % au plus = « dans la moyenne ». La moyenne est
  // toujours celle que l'app a déjà (générateur, benchmark) : sans elle, pas de mot. La couleur double le mot, ne le remplace jamais.
  var CL1_MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var CL1_ML = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  // -1 / 0 / 1 (en dessous / dans / au-dessus de la moyenne) ; null = pas de repère
  function cl1Ecart(v, moy) {
    if (v == null || moy == null || !isFinite(v) || !isFinite(moy) || !moy) return null;
    var e = (v - moy) / Math.abs(moy);
    return Math.abs(e) <= 0.1 ? 0 : (e > 0 ? 1 : -1);
  }
  // o.sens : 1 = plus, c'est mieux (défaut) · -1 = plus, c'est moins bien · 0 = ni l'un ni l'autre ; o.mots = [au-dessus, en dessous] quand le mot doit dire le sens
  V2.cl1Ecart = V2.cl1Ecart || cl1Ecart;
  V2.cl1Mot = V2.cl1Mot || function (v, moy, o) {
    o = o || {};
    var k = cl1Ecart(v, moy); if (k == null) return '';
    var sens = o.sens == null ? 1 : o.sens, mots = o.mots || ['au-dessus de la moyenne', 'en dessous de la moyenne'];
    var t = k === 0 ? 'dans la moyenne' : (k > 0 ? mots[0] : mots[1]);
    var c = (k === 0 || !sens) ? 'm1-info' : ((k > 0) === (sens > 0) ? 'm1-ok' : 'm1-bad');
    return '<span class="m1-pill cl1-mot ' + c + '">' + t + '</span>';
  };
  function cl1Cle(cle) { var m = /^(\d{4})-(\d{2})$/.exec(cle || ''); return m ? { a: m[1], m: +m[2] - 1 } : null; }
  // « janv.–août 2026 » (ou « août 2026 » pour un seul mois)
  function cl1Per(du, au) {
    var a = cl1Cle(du), b = cl1Cle(au); if (!a || !b) return '';
    if (du === au) return CL1_ML[b.m] + ' ' + b.a;
    return a.a === b.a ? CL1_MC[a.m] + '–' + CL1_MC[b.m] + ' ' + b.a : CL1_MC[a.m] + ' ' + a.a + '–' + CL1_MC[b.m] + ' ' + b.a;
  }
  // « de janv. à août 2026 »
  function cl1PerDe(du, au) {
    var a = cl1Cle(du), b = cl1Cle(au); if (!a || !b) return '';
    if (du === au) return 'en ' + CL1_ML[b.m] + ' ' + b.a;
    return 'de ' + CL1_MC[a.m] + (a.a === b.a ? '' : ' ' + a.a) + ' à ' + CL1_MC[b.m] + ' ' + b.a;
  }
  // période des ventes chargées (celle de tous les cumuls de l'écran : liste, fiche)
  function cl1PerV() { var mv = moisVentes(); return cl1Per(mv.du, mv.au); }
  function cl1PerVDe() { var mv = moisVentes(); return cl1PerDe(mv.du, mv.au); }
  // période d'UNE officine : du premier mois chargé au dernier mois des fichiers qui portent ses ventes (un secteur peut s'arrêter avant les autres) ;
  // marge = true : bornée aussi au dernier mois du fichier de notre marge (estimation, souvent un mois de retard)
  function cl1PerOff(pid, marge) {
    var mv = moisVentes(); if (!mv.du) return '';
    var der = dernierMkParCommercial(), S = pharmaSales(pid), fin = null, au = mv.au;
    for (var i = 0; i < S.length; i++) { var d = der[S[i].commercial || '']; if (d != null && (fin == null || d > fin)) fin = d; }
    if (fin != null && cl1CleK(fin) < au) au = cl1CleK(fin);
    var j = marge && V2.notreMarge && V2.notreMarge.jusqua ? V2.notreMarge.jusqua() : '';
    if (j && j < au) au = j;
    return cl1Per(mv.du, au);
  }

  // ── Classement d'un produit benchmark dans une des 8 catégories ──
  // Priorité : NR (sauf froid) > biosim > gen.part > gen > froid > princeps(pp/mi/ch)
  // 25/09/2026 — le BENCHMARK du 07/05 ne marque que 54 produits froids : Eylea, les vaccins,
  // Mounjaro… (491 CIP) sortaient hors « Froid » ici alors que Pilotage les y range. Même source
  // que Pilotage : FROID_CIPS (froid-data.js, sous-famille Froid du grossiste, corrigée le 19/09).
  var _froidSrc = null, _froidSet = {};
  function estFroid(b, cip) {
    if (b && b.is_froid === true) return true;
    var F = window.FROID_CIPS; if (!F) return false;
    if (_froidSrc !== F) { _froidSrc = F; _froidSet = {}; F.forEach(function (c) { _froidSet[String(c).replace(/\D/g, '')] = 1; }); }
    return !!_froidSet[String(cip || (b && b.cip13) || '')];
  }
  function classifyNature(b, cip) {
    if (!b) return null;
    var nat = String(b.artnature || '').toLowerCase();
    // 8. Non remboursés : dans Sagitta OU has_ameli=false
    // 25/09/2026 — un NR de la chaîne du froid (vaccins TICOVAC, RABIPUR…) va en « Froid »,
    // comme dans Pilotage (familyOf : froid avant NR). Sa marge reste hors calcul (isRemboursable).
    if (!rembourseForce(b) && (nrIndex().has(cip) || b.has_ameli === false)) return estFroid(b, cip) ? 'froid' : 'nr';
    // 7. Biosimilaires
    if (nat === 'biosimilaire') return 'biosim';
    // 6. Génériques partenaires — 25/09/2026, décision de Will : seuls EG · Zentiva · Zydus · Teva
    // (liste du 04/08). Le BENCHMARK du 07/05 y rangeait aussi Accord, KRKA, Viatris GE, Cooper (210) :
    // labo lu dans le catalogue complet ; labo inconnu (catalogue pas encore arrivé) → on garde le BENCHMARK.
    if (nat === 'generique_partenaire') {
      var ci = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null, cr = ci && ci[cip];
      return (cr && cr.labo && !/^(EG|ZENTIVA|ZYDUS|TEVA)\b/i.test(cr.labo)) ? 'gen' : 'genp';
    }
    // 5. Génériques
    if (nat === 'generique') return 'gen';
    // 4. Froid
    if (estFroid(b, cip)) return 'froid';
    // 1-3. Princeps par tranche prix (champ categorie : pp/mi/ch)
    if (b.categorie === 'pp' || b.categorie === 'mi' || b.categorie === 'ch') return b.categorie;
    return null; // hors périmètre des 8 catégories
  }
  // 27/10/2026 — choix de Will (question cliquée) : la fiche range les génériques comme le Pilotage et la
  // carte « Génériques par génériqueur » : liste officielle (V2.estGeneriqueOfficiel), froid et non
  // remboursés compris. Partenaire = labo EG · Zentiva · Zydus · Teva (catalogue, sinon table BDPM).
  // Un « générique » du grossiste hors liste (Permixon, Spagulax…) rejoint le froid ou les princeps.
  // La marge nette garde la nature du grossiste (classifyNature) : c'est elle qui donne l'abandon de marge.
  // Table pas encore chargée (off === null) → l'ancien classement.
  // 27/10/2026 (nuit) — choix de Will : un produit absent du référentiel n'entre dans une famille que
  // s'il est sur la liste officielle (Génériques ou Génériques partenaires, ~249 k€ sur 9 mois) ; les
  // autres absents (~5,2 M€, princeps, para…) restent « Hors catégories ».
  function classify(b, cip) {
    var off = V2.estGeneriqueOfficiel ? V2.estGeneriqueOfficiel(cip) : null;
    if (!b && !off) return null;
    if (off == null) return classifyNature(b, cip);
    var nat = String((b && b.artnature) || '').toLowerCase();
    if (off && nat !== 'biosimilaire') {
      var ci = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null, cr = ci && ci[cip];
      var lab = (cr && cr.labo) || (window.GENERIQUEURS && window.GENERIQUEURS[cip]) || '';
      return (lab ? /^(EG|ZENTIVA|ZYDUS|TEVA)\b/i.test(lab) : nat === 'generique_partenaire') ? 'genp' : 'gen';
    }
    var cat = classifyNature(b, cip);
    if (cat !== 'gen' && cat !== 'genp') return cat;
    if (estFroid(b, cip)) return 'froid';
    if (b.categorie === 'pp' || b.categorie === 'mi' || b.categorie === 'ch') return b.categorie;
    var pp = (window.PPHT && window.PPHT[cip] > 0) ? window.PPHT[cip] : (b.prix_ht > 0 ? b.prix_ht : 0);
    return pp > 0 ? (pp <= 4.33 ? 'pp' : (pp <= 468 ? 'mi' : 'ch')) : null;
  }

  // ── Fusion OPS + CPR + HP par CIP (cumul qte/ca + détail par source) ──
  // Clé commune : ean (= CIP13, identique à BENCHMARK.cip13 et sales.artCode)
  // Retourne Map cip13 → { cip, qte, ca, ops, cpr, hp, designation }
  var _marketCache = null;
  function mergeMarket() {
    if (_marketCache) return _marketCache;
    var out = new Map();
    var sources = [
      { agg: window.OPS_AGGREGATE, k: 'ops' },
      { agg: window.CPR_AGGREGATE, k: 'cpr' },
      { agg: window.HP_AGGREGATE,  k: 'hp' }
    ];
    for (var si = 0; si < sources.length; si++) {
      var agg = sources[si].agg, k = sources[si].k;
      if (!agg) continue;
      for (var code in agg) {
        if (!Object.prototype.hasOwnProperty.call(agg, code)) continue;
        var row = agg[code];
        var cip = String(row.ean || ''); // ean = CIP13
        if (!cip) continue;
        var cur = out.get(cip);
        if (!cur) { cur = { cip: cip, qte: 0, ca: 0, ops: 0, cpr: 0, hp: 0, designation: row.designation || '' }; out.set(cip, cur); }
        var q = row.qte || 0;
        cur.qte += q;
        cur.ca += row.ca || 0;
        cur[k] += q;
        if (!cur.designation && row.designation) cur.designation = row.designation;
      }
    }
    _marketCache = out;
    return out;
  }

  // 11/09/2026 — perf : compteur d'opportunités SANS reconstruire les 8 seaux
  // pour chacune des 690 officines. Même définition que buildOpportunities :
  // CIP du marché présents au catalogue IP et classés, que l'officine ne
  // commande pas. La part indépendante de l'officine est calculée une fois.
  var _mkClassified = null;
  function marketClassified() {
    if (_mkClassified) return _mkClassified;
    var bIdx = benchIndex(), out = new Set();
    mergeMarket().forEach(function (m, cip) {
      var b = bIdx.get(cip); if (!b) return;
      var cat = classify(b, cip);
      if (cat && cat !== 'gen' && CATS.some(function (c) { return c.key === cat; })) out.add(cip);
    });
    return (_mkClassified = out);
  }
  // 05/10/2026 — le compteur portait sur tout le marché classé : 5 320 à 6 001 sur chaque ligne, donc
  // aucun repère entre deux officines. Il porte sur les OPP_TOP meilleures ventes du secteur (en unités).
  var OPP_TOP = 100, _mkTop = null;
  function marketTop() {
    if (_mkTop) return _mkTop;
    var market = mergeMarket(), arr = Array.from(marketClassified());
    arr.sort(function (a, b) { return market.get(b).qte - market.get(a).qte; });
    return (_mkTop = new Set(arr.slice(0, OPP_TOP)));
  }
  function oppCount(pid) {
    var mk = marketTop(), sales = pharmaSales(pid), seen = new Set(), n = mk.size;
    for (var i = 0; i < sales.length; i++) {
      var c = String(sales[i].artCode || '');
      if (c.length >= 7 && mk.has(c) && !seen.has(c)) { seen.add(c); n--; }
    }
    return n;
  }

  // ── Construit les opportunités par catégorie pour une pharma ────
  function buildOpportunities(pid) {
    var sales = pharmaSales(pid);
    // CIP déjà commandés par cette pharma
    var owned = new Set();
    sales.forEach(function (s) {
      var c = String(s.artCode || '');
      if (c.length >= 7) owned.add(c);
    });

    var bIdx = benchIndex();
    var market = mergeMarket();

    // buckets par catégorie
    var buckets = {};
    CATS.forEach(function (c) { buckets[c.key] = []; });

    market.forEach(function (m, cip) {
      if (owned.has(cip)) return;            // déjà commandé → pas une opp
      var b = bIdx.get(cip);
      if (!b) return;                        // pas dans le catalogue IP → on ignore
      var cat = classify(b, cip);
      if (!cat || !buckets[cat] || cat === 'gen') return;   // génériques non partenaires : jamais une opportunité
      var bp = V2.bestPrice(b, pid);
      buckets[cat].push({
        cip: cip,
        designation: b.designation || m.designation || '',
        prix_ip: bp.ip,
        offre: bp.offre,
        marketQte: m.qte,
        ops: m.ops, cpr: m.cpr, hp: m.hp
      });
    });

    // tri par qté marché desc + cap par catégorie
    // 23/09/2026 — remontée de Pauline S. : « tu marques le générique de Spasfon Lyoc
    // mais en général cela nous échappe quand ça passe générique (Viatris, Biogaran) ».
    // Les génériques NON partenaires ne sont plus des opportunités ; les génériques
    // partenaires (EG · Zentiva · Zydus · Teva) le restent (seau 'genp').
    return CATS.filter(function (c) { return c.key !== 'gen'; }).map(function (c) {
      var rows = buckets[c.key];
      rows.sort(function (a, b) { return b.marketQte - a.marketQte; });
      var totalQte = rows.reduce(function (s, r) { return s + r.marketQte; }, 0);
      return { cat: c, rows: rows.slice(0, c.cap), oppCount: rows.length, totalQte: totalQte };
    });
  }

  // ─────────────────────────────────────────────────────────────
  // ── Analyse VOLUMES IP : best-sellers IP (par volume) que la pharma ne prend pas
  function buildIpVolumeReco(pid, limit) {
    var B = window.BENCHMARK || [];
    if (!B.length) return null;
    var bought = {};
    pharmaSales(pid).forEach(function (s) {
      var c = String(s.artCode == null ? '' : s.artCode).trim();
      if (c) bought[c] = (bought[c] || 0) + (s.qte || 0);
    });
    var top = B.filter(function (b) { return (+b.ip_qty || 0) > 0; })
      .sort(function (a, b) { return (+b.ip_qty || 0) - (+a.ip_qty || 0); });
    var manque = [];
    for (var i = 0; i < top.length && manque.length < (limit || 40); i++) {
      var b = top[i];
      var q = bought[String(b.cip13 == null ? '' : b.cip13).trim()] || 0;
      if (q === 0) manque.push(b);
    }
    return { manque: manque, total: top.length };
  }

  function ipVolumeSection(pid) {
    var reco = buildIpVolumeReco(pid, 40);
    if (!reco || !reco.manque.length) return '';
    var rows = reco.manque.map(function (b) {
      var rank = b.ip_rank_qty ? ('#' + b.ip_rank_qty) : '';
      var cip = String(b.cip13 == null ? '' : b.cip13).trim();
      var on = selCips && selCips.has(cip);
      return '<div class="ipv-row">' +
        '<span class="ipv-rank">' + rank + '</span>' +
        '<span class="ipv-name">' + esc(cap((b.designation || '').toLowerCase())) + '</span>' +
        '<span class="ipv-vol">' + V2.fmtNum(+b.ip_qty || 0) + ' u<small>/an IP</small></span>' +
        '<button type="button" class="opp-add' + (on ? ' on' : '') + '" data-cip="' + esc(cip) +
          '" onclick="V2.pharmaToggleSel(this)" aria-label="Ajouter au PDF RDV">' + (on ? '✓' : '+') + '</button>' +
        '</div>';
    }).join('');
    var open = sectionOpen('ipv');
    return '<div class="ph-section">' +
      sectionHead('Best-sellers IP à pousser',
        'les produits qui sortent le plus chez Intégral Pharma (volume) que cette officine ne commande pas',
        'ipv', open) +
      (open ? '<div class="v2-card" style="padding:6px 0">' + rows + '</div>' : '') +
      '</div>';
  }

  // ── Réseau : par CIP, nb de pharmacies qui le commandent + volume total (rotation) ──
  // Statistiques CIP → {ph:Set des pharmacies, qte}. Calculées sur tout le réseau,
  // ou restreintes à un sous-ensemble de pharmacies (pidSet) pour la vue groupement.
  var _statsCache = {};
  // 05/10/2026 — Will, depuis la fiche d'une officine : « il y a que 4 pharmacies de
  // référence alors qu'on en a bcp plus » dans son groupement. Le jeu d'un commercial restreint ne détaille que SES
  // officines : « son groupement » se comptait donc sur les siennes seules. Les totaux par
  // groupement d'au moins 5 officines (officines actives, nombre d'officines par produit —
  // aucun montant) arrivent tout faits dans son jeu (decouper_par_commercial.py, grp-agregats.js).
  // Rend { panel, nb:{cip:n} } ; null = accès total, groupement trop petit, ou fichier pas encore là.
  var _grpAgDemande = false, _grpAgMemo = {};
  function agregatGroupement(nom) {
    if (!V2._dossierVentes || !V2.loadFiles) return null;
    var A = window.GRP_AGREGATS;
    if (!A) {
      if (!_grpAgDemande) {
        _grpAgDemande = true;
        V2.loadFiles(['grpagregats']).then(function () {
          if (!window.GRP_AGREGATS) return;
          Object.keys(_statsCache).forEach(function (k) { if (k.indexOf('grp:') === 0) delete _statsCache[k]; });
          if (V2.route && V2.route.name === 'pharma') V2.render();
        });
      }
      return null;
    }
    var cle = (isEscale() ? 'E:' : 'T:') + nom;
    if (_grpAgMemo[cle] !== undefined) return _grpAgMemo[cle];
    var a = (isEscale() ? A.E : A.T) || {}, g = a[nom], out = null;
    if (g) {
      out = { panel: g[0], nb: {} };
      for (var i = 0; i < g[1].length; i += 2) out.nb[A.P[g[1][i]]] = g[1][i + 1];
    }
    return (_grpAgMemo[cle] = out);
  }
  function computeStats(key, pidSet) {
    if (_statsCache[key]) return _statsCache[key];
    var ag = key.indexOf('grp:') === 0 ? agregatGroupement(key.slice(4)) : null;
    var m = new Map(), phies = {}, months = {};
    (V2.sales || []).forEach(function (s) {
      var pid = String(s.pharmacyId);
      if (pidSet && !pidSet.has(pid)) return;
      var c = String(s.artCode || ''); if (c.length < 7) return;
      phies[pid] = 1;
      if (s.month) months[(s.year || '') + '-' + s.month] = 1;
      var e = m.get(c); if (!e) { e = { ph: new Set(), qte: 0 }; m.set(c, e); }
      e.ph.add(pid); e.qte += (s.qte || 0);
    });
    var st = { map: m, total: Object.keys(phies).length, months: Object.keys(months).length || 5 };
    if (ag) {
      // tout le groupement : le nombre d'officines vient du total, pas de ses seules officines
      Object.keys(ag.nb).forEach(function (c) {
        var e = m.get(c); if (!e) { e = { ph: null, qte: 0 }; m.set(c, e); }
        e.ph = { size: ag.nb[c] };
      });
      st.total = ag.panel;
    }
    // total pas encore arrivé (commercial restreint) : on ne fige pas le compte partiel
    if (ag || key.indexOf('grp:') !== 0 || !V2._dossierVentes || window.GRP_AGREGATS) _statsCache[key] = st;
    return st;
  }
  var _netTotal = 0, _statsMonths = 5;
  function cipStats() {
    var st = computeStats('__net__', null);
    _netTotal = st.total; _statsMonths = st.months;
    return st.map;
  }
  // Nom de groupement CANONIQUE (table GRP_ALIAS via V2.canonGrp) : sans elle,
  // « UPP » / « Pharm-UPP » ou « SRA via IP » / « SRA via SRA » comptent comme
  // des groupements différents — la carte fusionne, le listing doit fusionner pareil.
  function canonG(g) { return (V2.canonGrp ? V2.canonGrp(g) : g) || g; }
  // Pharmacies du même groupement que `pid` (selon pharma.groupement, canonisé).
  function groupementPids(pid) {
    var p = (V2.pharmacies || []).filter(function (x) { return String(x.id) === String(pid); })[0];
    var g = p && p.groupement ? String(p.groupement).trim() : '';
    if (!g) return { name: '', set: null };
    var cg = canonG(g);
    var set = new Set();
    (V2.pharmacies || []).forEach(function (x) {
      var xg = String(x.groupement || '').trim();
      if (xg && canonG(xg) === cg) set.add(String(x.id));
    });
    return { name: cg, set: set };
  }
  // Rotation moyenne = boîtes/an pour une pharmacie qui le commande (moyenne réseau).
  function rotationYear(cip) {
    var e = cipStats().get(String(cip)); if (!e || !e.ph.size) return 0;
    return Math.round(e.qte / e.ph.size / _statsMonths * 12);
  }
  // Gain estimé = remise (PPHT - prix net) × rotation moyenne annuelle.
  function gainYear(b, pid) {   // pid facultatif : le gain suit le prix que voit CETTE officine (offre Sanofi / UPSA)
    if (!b) return 0;
    var bp = V2.bestPrice(b, pid), ht = bp.ht || 0, ip = bp.ip || 0;
    if (!(ht > 0 && ip > 0 && ip < ht)) return 0;
    return Math.round((ht - ip) * rotationYear(b.cip13));
  }
  V2.rotationYear = rotationYear; V2.gainYear = gainYear;   // réutilisable (marketing, prépa)

  // Produits que cette officine NE commande PAS, classés par nb de pharmacies (de la
  // référence choisie) qui les prennent. scope = 'reseau' (réseau IP) | 'groupement'.
  function buildNetworkReco(pid, limit, scope) {
    cipStats(); // initialise _netTotal/_statsMonths (réseau)
    var st, total;
    if (scope === 'groupement') {
      var g = groupementPids(pid);
      if (!g.set || g.set.size < 2) return { rows: [], total: 0, name: g.name };
      st = computeStats('grp:' + g.name, g.set); total = st.total;
    } else {
      st = computeStats('__net__', null); total = st.total;
    }
    var stats = st.map, bIdx = benchIndex();
    var owned = new Set();
    pharmaSales(pid).forEach(function (s) { var c = String(s.artCode || ''); if (c.length >= 7) owned.add(c); });
    var rows = [];
    stats.forEach(function (e, cip) {
      if (owned.has(cip)) return;
      var b = bIdx.get(cip); if (!b) return;          // doit être au catalogue IP pour être proposable
      var bp = V2.bestPrice(b, pid);
      rows.push({ cip: cip, designation: b.designation || '', nb: e.ph.size, prix: bp.ip, offre: bp.offre,
                  froid: !!b.is_froid, rota: rotationYear(cip), gain: gainYear(b, pid) });
    });
    rows.sort(function (a, b) { return b.nb - a.nb; });
    return { rows: rows.slice(0, limit || 40), total: total };
  }
  V2.setNetScope = function (s) { netScope = s; V2.render(); };
  function networkRecoSection(pid) {
    var g = groupementPids(pid);
    var scope = (netScope === 'groupement' && g.set && g.set.size >= 2) ? 'groupement' : 'reseau';
    var built = buildNetworkReco(pid, 40, scope);
    var reco = built.rows;
    var tot = built.total || _netTotal || (V2.pharmacies || []).length || 0;
    // Sélecteur de référence (réseau IP / son groupement)
    var toggle = '<div class="net-scope">' +
      '<button type="button" class="net-scope-b' + (scope === 'reseau' ? ' on' : '') + '" onclick="V2.setNetScope(\'reseau\')">' + reseauLbl() + '</button>' +
      (g.name
        ? '<button type="button" class="net-scope-b' + (scope === 'groupement' ? ' on' : '') + '" onclick="V2.setNetScope(\'groupement\')">Son groupement · ' + esc(g.name) + '</button>'
        : '') +
      '</div>';
    var titre = scope === 'groupement'
      ? 'À pousser : son groupement le prend, pas elle'
      : 'À pousser : tout le réseau le prend, pas elle';
    var soustitre = scope === 'groupement'
      ? 'produits que le plus de pharmacies de ' + esc(g.name) + ' commandent et que cette officine n\'a pas — gain estimé = rotation moyenne × votre abandon de marge'
      : 'produits que le plus de pharmacies du réseau commandent et que cette officine n\'a pas — gain estimé = rotation moyenne × votre abandon de marge';
    var open = sectionOpen('netreco');
    if (!reco.length) {
      // groupement sélectionné mais trop peu de pharmacies / aucune reco → on garde le sélecteur
      if (scope === 'reseau') return '';
      return '<div class="ph-section">' +
        sectionHead(titre, soustitre, 'netreco', open) +
        (open ? '<div class="v2-card" style="padding:14px">' + toggle +
          '<div style="color:var(--muted);font-size:13px;padding:8px 4px">Pas assez de pharmacies de ce groupement dans vos données pour comparer. Basculez sur « ' + reseauLbl() + ' ».</div></div>' : '') +
        '</div>';
    }
    var totalGain = reco.reduce(function (s, r) { return s + (r.gain || 0); }, 0);
    var rows = reco.map(function (r, i) {
      var on = selCips && selCips.has(r.cip);
      var pct = tot ? Math.min(100, Math.round(r.nb / tot * 100)) : 0;
      return '<div class="ipv-row">' +
        '<span class="ipv-rank">#' + (i + 1) + '</span>' +
        '<span class="ipv-name">' + esc(cap((r.designation || '').toLowerCase())) + (r.froid ? ' <span class="ph-froid">FROID</span>' : '') +
          '<small style="display:block;color:var(--muted);font-family:var(--mono);font-variant-numeric:tabular-nums">' + V2.fmtNum(r.nb) + '/' + V2.fmtNum(tot) + ' phies (' + pct + '%)' + (r.rota > 0 ? ' · rotation ~' + V2.fmtNum(r.rota) + '/an' : '') + (r.prix > 0 ? ' · ' + V2.fmtEur(r.prix) + (r.offre ? ' <span class="ph-offre">offre</span>' : '') : '') + '</small></span>' +
        '<span class="ipv-vol" style="color:var(--c-opp);font-weight:800" title="rotation moyenne × abandon de marge PPHT→net">' + (r.gain > 0 ? '+' + V2.fmtEur(r.gain) + '<small>/an</small>' : '—') + '</span>' +
        '<button type="button" class="opp-add' + (on ? ' on' : '') + '" data-cip="' + esc(r.cip) +
          '" onclick="V2.pharmaToggleSel(this)" aria-label="Ajouter au PDF RDV">' + (on ? '✓' : '+') + '</button>' +
        '</div>';
    }).join('');
    return '<div class="ph-section">' +
      sectionHead(titre, soustitre, 'netreco', open) +
      (open ? '<div class="v2-card" style="padding:6px 0">' +
        '<div style="padding:10px 12px 4px">' + toggle + '</div>' +
        '<div class="ipv-row" style="background:var(--card-2)"><span class="ipv-rank"></span><span class="ipv-name" style="font-weight:700">Potentiel total de cette liste</span><span class="ipv-vol" style="color:var(--c-opp);font-weight:800">+' + V2.fmtEur(totalGain) + '<small>/an</small></span><span style="width:30px"></span></div>' +
        rows + '</div>' : '') +
      '</div>';
  }

  // Liste catégorisée (même moule que l'onglet groupement) : produits que la
  // référence (réseau IP ou son groupement) commande et que cette officine n'a PAS.
  // pidOffre (facultatif) : l'officine à qui la liste est ENVOYÉE, quand ce n'est pas `pid` (mallette, 23/11/2026) —
  // seul le prix d'offre Sanofi / UPSA la suit ; le choix des produits reste celui de `pid`.
  // ── 24/11/2026 — Will : « ajoute également en opportunités les nouveautés qui explosent en volume, les produits comme
  // les aiguilles EasyDrip ». Mesuré sur les ventes du réseau (V2.sales), mois par mois, période de 9 mois au moins :
  //  · quasi absente au début (ses 3 premiers mois ≤ 5 % des 3 derniers) ;
  //  · au moins 2 fois plus de boîtes sur les 3 derniers mois que sur les 3 d'avant, et au moins 50 boîtes ;
  //  · commandée par au moins 8 pharmacies sur un même des 3 derniers mois (une ligne « reste du réseau » vaut preuve).
  // Écartés : les génériques (un changement de laboratoire, pas une nouveauté) et les produits de campagne (vaccins grippe, anti-VRS, autotests Covid / grippe) — même courbe chaque automne
  // sans être nouveaux. Réglé le 24/11/2026 sur janv.→oct. 2026 : EasyDrip 4 mm (4 → 289 boîtes/mois), 5 mm et 8 mm y sont.
  var NOUV = { key: 'nouv', label: 'Nouveautés', sub: 'en forte hausse dans le réseau', color: '#B45309' };
  var NOUV_GRP = { key: 'nouv', label: 'Nouveautés', sub: 'en forte hausse · part des pharmacies du réseau Intégral', color: '#B45309' };   // listing du groupement
  var NOUV_MAX = 30;
  var NOUV_SAISON = /AUTO.?TEST|ANTIGEN|COVID|GRIPPE|VACCIN|INFLUVAC|EFLUELDA|VAXIGRIP|FLUARIX|INFLUSPLIT|SUPEMTEK|BEYFORTUS|ENFLONSIA|SYNAGIS|ABRYSVO|AREXVY|MRESVIA|COMIRNATY|KOSTAIVE|NUVAXOVID|SPIKEVAX/i;
  var _nouv = null, _nouvSig = '';
  function nouveautesReseau() {
    var S = V2.sales || [], cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null, bIdx = benchIndex();
    var sig = S.length + '|' + (cc ? 1 : 0) + '|' + bIdx.size;
    if (_nouv && _nouvSig === sig) return _nouv;
    var i, s, k, mn = Infinity, mx = -Infinity;
    for (i = 0; i < S.length; i++) { s = S[i]; if (!s.month || !s.year) continue; k = s.year * 12 + s.month; if (k < mn) mn = k; if (k > mx) mx = k; }
    var out = [];
    if (mx - mn + 1 >= 9) {
      var by = new Map();
      for (i = 0; i < S.length; i++) {
        s = S[i]; var c = String(s.artCode || ''); if (c.length < 7 || !s.month || !s.year) continue;
        k = s.year * 12 + s.month;
        var e = by.get(c); if (!e) { e = { E: 0, P: 0, A: 0, ph: [{}, {}, {}], nph: [0, 0, 0], reste: false }; by.set(c, e); }
        var q = s.qte || 0;
        if (k <= mn + 2) e.E += q;
        if (k >= mx - 5 && k <= mx - 3) e.P += q;
        if (k >= mx - 2) {
          e.A += q;
          var pidv = String(s.pharmacyId), j = k - (mx - 2);
          if (V2.estReste && V2.estReste(pidv)) e.reste = true;
          else if (!e.ph[j][pidv]) { e.ph[j][pidv] = 1; e.nph[j]++; }
        }
      }
      by.forEach(function (e, c) {
        if (e.A < 50 || e.A < 2 * e.P || e.E > 0.05 * e.A) return;
        if (!e.reste && Math.max(e.nph[0], e.nph[1], e.nph[2]) < 8) return;
        var b = bIdx.get(c), cr = cc && cc[c], d = (b && b.designation) || (cr && cr.d) || '';
        if (!d || NOUV_SAISON.test(d)) return;
        // génériques écartés : leur hausse vient d'un changement de laboratoire chez quelques officines, pas d'une nouveauté à proposer
        if ((V2.estGeneriqueOfficiel && V2.estGeneriqueOfficiel(c)) || /^generique/.test(String((b && b.artnature) || '').toLowerCase()) || (cr && /^gen/.test(cr.f || ''))) return;
        out.push({ cip: c, A: e.A, P: e.P });
      });
      out.sort(function (a, b) { return b.A - a.A; });
    }
    _nouv = out; _nouvSig = sig;
    return out;
  }
  function buildRecoCats(pid, scope, pidOffre, grpForce) {   // grpForce { name, set } : le groupement d'un PROSPECT (absent de V2.pharmacies)
    cipStats();
    var st, total;
    if (scope === 'groupement') {
      var g = grpForce || groupementPids(pid);
      if (!g.set || g.set.size < 2) return { cats: [], panel: 0, total: 0 };
      st = computeStats('grp:' + g.name, g.set); total = st.total;
    } else { st = computeStats('__net__', null); total = st.total; }
    var stats = st.map, bIdx = benchIndex();
    var grpScope = (scope === 'groupement');
    var owned = new Set();
    pharmaSales(pid).forEach(function (s) { var c = String(s.artCode || ''); if (c.length >= 7) owned.add(c); });
    // RÉSEAU : seuil de pénétration par famille (bas, pour avoir BEAUCOUP de produits et
    // bien répartis) + plafond par famille (équilibre, aucune famille n'écrase les autres).
    // GROUPEMENT : ce que le groupement commande et qu'elle n'a pas, commandé par au moins
    // 10 % de ses pharmacies (Will, 24/09/2026 : 38 pages et 1 à 2 min de PDF sans seuil).
    var PEN_GRP = 0.10;
    var PEN = { pp: 0.20, mi: 0.08, gen: 0.08, genp: 0.08, nr: 0.08, ch: 0.04, froid: 0.04, biosim: 0.02 };
    var penFor = function (k) { return PEN[k] != null ? PEN[k] : 0.08; };
    var CAP = grpScope ? 200 : 40;   // plafond par famille
    // nouveautés en tête (24/11/2026) : mesurées sur le réseau, même pour le listing du groupement. Hors BENCHMARK (EasyDrip) :
    // nom et prix lus dans le catalogue complet. Listing du groupement : leur part est celle du RÉSEAU (Will, 24/11/2026 :
    // 15 nouveautés sur 21 affichaient « 0 % » sous « commandés par les 8 pharmacies de son groupement ») — `sur` = ce total.
    var netSt = grpScope ? computeStats('__net__', null) : st, surNouv = grpScope ? netSt.total : 0;
    var cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null, nouv = [], enNouv = {};
    nouveautesReseau().forEach(function (n) {
      if (owned.has(n.cip) || nouv.length >= NOUV_MAX) return;
      var b = bIdx.get(n.cip), cr = cc ? cc[n.cip] : null;
      if (!b && !cr) return;
      var bp = V2.bestPrice(b || { prix_ht: cr.ppht, prix_ip: cr.net }, pidOffre != null && pidOffre !== '' ? pidOffre : pid), ht = bp.ht || 0, ip = bp.ip || 0;
      if (!ip && cr && cr.net > 0) { ht = cr.ppht > 0 ? cr.ppht : 0; ip = cr.net; }   // connu du BENCHMARK sans prix (Lamaline, Roactemra…) : le catalogue a le sien
      var e = netSt.map.get(n.cip);
      nouv.push({ cip: n.cip, designation: (b && b.designation) || (cr && cr.d) || '', prix_ht: ht, prix_ip: ip, offre: bp.offre,
                  remise: (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0, froid: !!(b && b.is_froid),
                  sortie: e && e.ph ? e.ph.size : 0, qte: e ? e.qte : 0, nouv: true, sur: surNouv });
      enNouv[n.cip] = 1;
    });
    var buckets = {}; CATS.forEach(function (c) { buckets[c.key] = []; });
    stats.forEach(function (e, cip) {
      if (owned.has(cip) || enNouv[cip]) return;
      var b = bIdx.get(cip); if (!b) return;
      var cat = classify(b, cip); if (!cat || !buckets[cat]) return;
      if (!grpScope && total >= 2 && e.ph.size < Math.max(2, Math.ceil(total * penFor(cat)))) return;  // réseau : seuil
      if (grpScope && e.ph.size < Math.max(2, Math.ceil(total * PEN_GRP))) return;  // groupement : seuil 10 %
      var bp = V2.bestPrice(b, pidOffre != null && pidOffre !== '' ? pidOffre : pid), ht = bp.ht || 0, ip = bp.ip || 0;
      var rem = (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0;
      buckets[cat].push({ cip: cip, designation: b.designation || '', prix_ht: ht, prix_ip: ip, offre: bp.offre,
                          remise: rem, froid: !!b.is_froid, sortie: e.ph.size, qte: e.qte });
    });
    return {
      panel: total, total: total,
      cats: (nouv.length ? [{ cat: surNouv ? NOUV_GRP : NOUV, rows: nouv, sur: surNouv }] : []).concat(CATS.map(function (c) {
        return { cat: c, rows: buckets[c.key].sort(function (a, b) { return b.sortie - a.sortie || b.qte - a.qte; }).slice(0, CAP) };
      }).filter(function (o) { return o.rows.length; }))
    };
  }
  // ── 03/12/2026 — Will, retour des commerciaux : « on devrait pouvoir choisir les produits qu'on supprime ou qu'on ajoute de la liste
  // opportunités Intégral et groupement ». Le listing calculé reste la base ; le commercial en RETIRE ou en AJOUTE, officine par officine
  // et listing par listing. Rangé dans la fiche partagée de l'officine (table profils, scope 'client', champ `listings`
  // = { reseau: { out: [cip], add: [cip] }, groupement: {…} }) : la même liste au téléphone et à l'ordinateur, et dans l'écran,
  // le PDF, l'Excel et l'envoi au pharmacien (tous passent par buildRecoCats). Copie en mémoire pour rester synchrone.
  var LP = {};
  function lpPid(pid) { return String(pid == null ? '' : pid); }
  function lpDe(pid, scope) { var m = LP[lpPid(pid)]; var x = m && m[scope]; return { out: (x && x.out) || [], add: (x && x.add) || [] }; }
  function lpVide(pid, scope) { var x = lpDe(pid, scope); return !x.out.length && !x.add.length; }
  // relit l'adaptation partagée à chaque ouverture de la fiche (faite au téléphone, elle se retrouve à l'ordinateur) ; cb(true) si elle a changé
  function lpCharger(pid, cb) {
    var k = lpPid(pid); if (!k || !(V2.profil && V2.profil.charger)) { if (cb) cb(false); return; }
    V2.profil.charger('client', k).then(function (d) {
      var v = (d && d.listings && typeof d.listings === 'object') ? d.listings : {};
      var avant = JSON.stringify(LP[k] || {}); LP[k] = v;
      if (cb) cb(JSON.stringify(v) !== avant);
    }, function () { if (cb) cb(false); });
  }
  function lpEcrire(pid, scope, x) {
    var k = lpPid(pid), m = LP[k] = LP[k] || {};
    if (!x.out.length && !x.add.length) delete m[scope]; else m[scope] = { out: x.out.slice(), add: x.add.slice() };
    var v = Object.keys(m).length ? m : '';
    if (V2.profil && V2.profil.poser) V2.profil.poser('client', k, 'listings', v).then(function () {}, function () { V2.toast('Non enregistré : réessayez dans un instant', 'error'); });
  }
  // une ligne du listing pour un produit ajouté à la main : mêmes champs que les lignes calculées
  function lpLigne(cip, st, pid) {
    var b = benchIndex().get(cip), cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null, cr = cc ? cc[cip] : null;
    if (!b && !cr) return null;
    var bp = V2.bestPrice(b || { prix_ht: cr.ppht, prix_ip: cr.net }, pid), ht = bp.ht || 0, ip = bp.ip || 0;
    if (!ip && cr && cr.net > 0) { ht = cr.ppht > 0 ? cr.ppht : 0; ip = cr.net; }
    var e = st && st.map.get(cip);
    return { cip: cip, designation: (b && b.designation) || (cr && cr.d) || cip, prix_ht: ht, prix_ip: ip, offre: bp.offre,
             remise: (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0, froid: !!(b && b.is_froid),
             sortie: e && e.ph ? e.ph.size : 0, qte: e ? e.qte : 0, ajout: true, _cat: b ? classify(b, cip) : '' };
  }
  function lpAppliquer(pid, scope, data) {
    var x = lpDe(pid, scope); if (!x.out.length && !x.add.length) return data;
    var out = {}; x.out.forEach(function (c) { out[c] = 1; });
    var deja = {}, cats = (data.cats || []).map(function (o) {
      var rows = o.rows.filter(function (r) { deja[r.cip] = 1; return !out[r.cip]; });
      return { cat: o.cat, rows: rows, sur: o.sur };
    });
    if (x.add.length) {
      var st = null;
      if (scope === 'groupement') { var g = groupementPids(pid); if (g.set && g.set.size >= 2) st = computeStats('grp:' + g.name, g.set); }
      else st = computeStats('__net__', null);
      x.add.forEach(function (c) {
        if (deja[c] || out[c]) return;
        var r = lpLigne(c, st, pid); if (!r) return;
        deja[c] = 1;
        var o = cats.filter(function (q) { return q.cat && q.cat.key === r._cat; })[0];
        if (!o) {
          var ct = CATS.filter(function (q) { return q.key === r._cat; })[0] || CATS[CATS.length - 1];
          o = cats.filter(function (q) { return q.cat === ct; })[0];
          if (!o) { o = { cat: ct, rows: [] }; cats.push(o); }
        }
        o.rows.unshift(r);   // en tête de sa famille : c'est le choix du commercial
      });
    }
    return { panel: data.panel, total: data.total, cats: cats.filter(function (o) { return o.rows.length; }), perso: true };
  }
  // Les listings d'une officine CLIENTE (fiche, PDF, Excel, envoi) passent par ici ; prospects, diaporama et Mallette gardent buildRecoCats seul
  function recoListe(pid, scope) {
    var d = buildRecoCats(pid, scope);
    if (pid === '__mallette__' || !LP[lpPid(pid)]) return d;
    return lpAppliquer(pid, scope === 'groupement' ? 'groupement' : 'reseau', d);
  }
  // 30/11/2026 — diaporama de premier RDV (Will seul, v2-diapo-rdv.js) : le listing montré à un PROSPECT. Celui de son groupement
  // (nom canonique) s'il compte au moins `seuil` pharmacies clientes, sinon celui du réseau Intégral. Mêmes calculs que les listings
  // de la fiche (buildRecoCats) ; un prospect ne commande rien chez nous, donc rien n'est retiré.
  V2.diapoListing = function (pid, grp, seuil) {
    // index du catalogue figé VIDE s'il a été construit avant l'arrivée de BENCHMARK (piège du 21/09 et du 06/11) : on le refait
    if (_benchIdx && !_benchIdx.size && (window.BENCHMARK || []).length) _benchIdx = null;
    var cg = grp ? canonG(String(grp).trim()) : '', set = new Set();
    if (cg) (V2.pharmacies || []).forEach(function (x) { var xg = String(x.groupement || '').trim(); if (xg && canonG(xg) === cg) set.add(String(x.id)); });
    var parGrp = !!cg && set.size >= (seuil || 5);
    var r = parGrp ? buildRecoCats(pid, 'groupement', null, { name: cg, set: set }) : buildRecoCats(pid, 'reseau');
    // la période des ventes comptées (« janvier à octobre 2026 ») : les mêmes mois que computeStats
    var ks = {}, MO = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    (V2.sales || []).forEach(function (s) { if (s.month && s.year) ks[s.year * 12 + s.month - 1] = 1; });
    var km = Object.keys(ks).map(Number).sort(function (a, b) { return a - b; }), periode = '';
    if (km.length) {
      var a0 = Math.floor(km[0] / 12), a1 = Math.floor(km[km.length - 1] / 12), m0 = MO[km[0] % 12], m1 = MO[km[km.length - 1] % 12];
      periode = km.length === 1 ? m1 + ' ' + a1 : (a0 === a1 ? m0 + ' à ' + m1 + ' ' + a1 : m0 + ' ' + a0 + ' à ' + m1 + ' ' + a1);
    }
    return { grp: parGrp ? cg : '', nClientesGrp: set.size, mois: _statsMonths || 0, periode: periode, cats: r.cats || [] };
  };
  // Best rotations du groupement (ou réseau si pas de groupement), avec marqueur
  // "commande / ne commande pas" pour CETTE officine. Pour cibler en RDV.
  function grpBestRotations(pid, limit) {
    cipStats();
    var g = groupementPids(pid), st, total, isGrp = !!(g.set && g.set.size >= 2);
    if (isGrp) { st = computeStats('grp:' + g.name, g.set); total = st.total; }
    else { st = computeStats('__net__', null); total = st.total; }
    var stats = st.map, bIdx = benchIndex();
    var owned = new Set();
    pharmaSales(pid).forEach(function (s) { var c = String(s.artCode || ''); if (c.length >= 7) owned.add(c); });
    var rows = [];
    stats.forEach(function (e, cip) {
      var b = bIdx.get(cip); if (!b) return;
      var bp = V2.bestPrice(b, pid), ht = bp.ht || 0, ip = bp.ip || 0;
      var rem = (ht > 0 && ip > 0 && ip <= ht) ? Math.round((1 - ip / ht) * 1000) / 10 : 0;
      rows.push({ cip: cip, designation: b.designation || '', prix_ip: ip, remise: rem, froid: !!b.is_froid, sortie: e.ph.size, qte: e.qte, owned: owned.has(cip) });
    });
    rows.sort(function (a, b) { return b.sortie - a.sortie || b.qte - a.qte; });
    return { rows: rows.slice(0, limit || 50), total: total, name: g.name, isGrp: isGrp };
  }
  V2.pharmaGrpFilter = function (f) { grpListFilter = f; V2.render(); };
  V2.pharmaRotExpand = function () { grpRotExpanded = true; V2.render(); };
  // 27/11/2026 — Will : « un popup bleu de produits à pousser, genre 20 produits hyper pertinents parmi les meilleures ventes ».
  // Les meilleures ventes qu'elle ne commande pas : au catalogue Intégral avec un prix net, hors génériques (aucun abandon de marge dessus),
  // classées par la part des officines qui les commandent — moyenne de son groupement et du réseau quand elle en a un (un produit fort des deux côtés passe
  // devant un produit fort d'un seul), le réseau seul sinon. Ventes vues par ce commercial, comme les listings.
  function aPousser(pid, n) {
    cipStats();
    var g = groupementPids(pid), net = computeStats('__net__', null);
    var grp = (g.set && g.set.size >= 2) ? computeStats('grp:' + g.name, g.set) : null;
    var bIdx = benchIndex(), owned = new Set(), rows = [];
    pharmaSales(pid).forEach(function (s) { var c = String(s.artCode || ''); if (c.length >= 7) owned.add(c); });
    net.map.forEach(function (e, cip) {
      if (owned.has(cip)) return;
      var b = bIdx.get(cip); if (!b) return;
      var cat = classify(b, cip); if (!cat || cat === 'gen' || cat === 'genp') return;
      var ip = V2.bestPrice(b, pid).ip; if (!(ip > 0)) return;   // 03/12/2026 : le net est gardé sur la ligne pour le repère « nous gardons » (lpGardeTxt)
      var pn = net.total ? e.ph.size / net.total : 0, eg = grp ? grp.map.get(cip) : null;
      var pg = grp && grp.total ? (eg ? eg.ph.size : 0) / grp.total : 0;
      rows.push({ cip: cip, designation: b.designation || '', cat: cat, pn: pn, pg: pg, score: grp ? (pg + pn) / 2 : pn, qte: e.qte, prix_ip: ip });
    });
    rows.sort(function (a, b) { return b.score - a.score || b.qte - a.qte; });
    // 27/11/2026 — choix de Will (« remettre dans l'ordre ») : les mêmes produits, montrés du plus grand pourcentage affiché (part de son groupement) au plus petit
    var top = rows.slice(0, n || 20);
    if (grp) top.sort(function (a, b) { return b.pg - a.pg || b.score - a.score || b.qte - a.qte; });
    return { rows: top, grp: grp ? g.name : '', nGrp: grp ? grp.total : 0, nNet: net.total };
  }

  // Sélecteur de référence réutilisé (réseau IP / son groupement)
  function recoScopeToggle(pid) {
    var g = groupementPids(pid);
    var scope = (netScope === 'groupement' && g.set && g.set.size >= 2) ? 'groupement' : 'reseau';
    var html = '<div class="net-scope">' +
      '<button type="button" class="net-scope-b' + (scope === 'reseau' ? ' on' : '') + '" onclick="V2.setNetScope(\'reseau\')">' + reseauLbl() + '</button>' +
      (g.name ? '<button type="button" class="net-scope-b' + (scope === 'groupement' ? ' on' : '') + '" onclick="V2.setNetScope(\'groupement\')">Son groupement · ' + esc(g.name) + '</button>' : '') +
      '</div>';
    return { scope: scope, name: g.name, html: html };
  }

  // Résumé "par molécule" (réseau) sur la fiche : ce qu'une molécule rapporte.
  function molSummarySection() {
    var M = window.PROD_STATS; if (!M || !M.length) return '';
    var top = M.slice().sort(function (a, b) { return (b.marge || 0) - (a.marge || 0); }).slice(0, 8);
    var rows = top.map(function (r, i) {
      return '<div class="ipv-row">' +
        '<span class="ipv-rank">#' + (i + 1) + '</span>' +
        '<span class="ipv-name">' + esc(cap((r.d || '').toLowerCase())) +
          '<small style="display:block;white-space:normal;color:var(--muted);font-family:var(--mono);font-variant-numeric:tabular-nums">rotation ~' + V2.fmtNum(r.rota) + '/an · ' + r.n + ' phies · votre abandon de marge ' + V2.fmtEur(r.remise) + '/an</small></span>' +
        '<span class="ipv-vol" style="color:var(--c-opp);font-weight:800" title="marge nette gagnée par l\'officine / an">' + V2.fmtEur(r.marge) + '<small>/an</small></span>' +
        '</div>';
    }).join('');
    var open = sectionOpen('molsum');
    return '<div class="ph-section">' +
      sectionHead('Ce qu\'un produit rapporte (réseau)',
        'rotation moyenne par pharmacie & marge nette de l\'officine —l\'argument chiffré à montrer au comptoir',
        'molsum', open) +
      (open ? '<div class="v2-card" style="padding:6px 0">' + rows +
        '<div style="text-align:right;padding:8px 14px"><a class="v2-cat-link" style="cursor:pointer" onclick="V2.go(\'molecules\')">Tous les produits →</a></div></div>' : '') +
      '</div>';
  }

  // VUE A — Liste des officines
  // ─────────────────────────────────────────────────────────────
  // 05/10/2026 — demande de Will : le code postal s'affiche après le nom et se cherche.
  // Un code saisi sans son zéro de tête (« 1000 » pour 01000) est remis sur 5 chiffres.
  function cpDe(p) { var c = String(p.cp == null ? '' : p.cp).trim(); return /^\d{4}$/.test(c) ? '0' + c : c; }
  // Recherche de la liste : le nom, ou le DÉBUT du code postal quand on ne tape que des chiffres
  // (« 14 » = tout le Calvados, « 14000 » = Caen), ou la ville — sans tenir compte des accents ni
  // des traits d'union (« saint lo » trouve Saint-Lô).
  function villeCle(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[-'’]/g, ' ').replace(/\s+/g, ' ').trim(); }
  function correspond(p, q) {
    if ((p.name || '').toLowerCase().indexOf(q) >= 0) return true;
    var n = q.replace(/\s/g, '');
    if (/^\d+$/.test(n)) return cpDe(p).indexOf(n) === 0;
    var v = villeCle(q);
    if (!v) return false;
    if (villeCle(p.ville).indexOf(v) >= 0) return true;
    // 05/10/2026 — remontée de Karine (« ma phie Blin à Issé ») : l'équipe cherche aussi une officine
    // par le nom de son titulaire (base clients, colonne contact).
    var e = ((window.CLIENTS_ACTIFS || {}).d || {})[String(p.id)];
    if (e && e[3] && villeCle(e[3]).indexOf(v) >= 0) return true;
    return !!(p.tit && villeCle(p.tit).indexOf(v) >= 0);   // 26/11/2026 — prospects : le titulaire de l'annuaire, affiché sur la ligne
  }
  function listRowHtml(x) {
    var color = x.p.color || 'var(--ip-blue)';
    var oppPill = (x.opp == null)
      ? '<span class="v2-row-opp v2-row-opp-pending mono">…</span>'
      // 05/10/2026 — officine d'un collègue : ses ventes ne sont pas lues, le compteur affichait
      // tout le catalogue sur chaque ligne. « — », comme la marge et le CA à côté.
      : !V2.voitVentesDe(x.p.id)
        ? '<span class="v2-row-opp mono" title="Compteur réservé à son commercial">—</span>'
        : '<span class="v2-row-opp mono" title="' + x.opp + ' des ' + marketTop().size + ' meilleures ventes du secteur ne sont pas commandées par cette officine">' + x.opp + ' / ' + marketTop().size + ' opp</span>';
    var badge = opsoBadge(x.p);
    var nmL = notreMargeDe(x.p.id);   // null : fichier absent, ou officine d'un collègue
    return '<a class="v2-row' + (isOpso() && x.p.inDb ? ' opso-row-cliente' : '') + '" onclick="V2.pharmaNav.va(\'' + V2.esc(String(x.p.id)) + '\',1)">' +   /* 26/10/2026 — v2 : le clic garde l'ordre de la liste vue à cet instant */
      '<span class="v2-row-dot" style="background:' + V2.esc(color) + '"></span>' +
      '<span class="v2-row-name">' + V2.esc(x.p.name) + (cpDe(x.p) ? ' <span style="color:var(--muted);font-weight:500">· ' + V2.esc(cpDe(x.p)) + '</span>' : '') + '</span>' +
      badge + (x.p._cree ? '<span class="v2-row-meta">' + (x.p._archive ? 'archivée' : 'créé à la main') + '</span>' : '') +
      (x.p._sansVente ? '<span class="v2-row-meta">aucune vente sur la période</span>' : '') +
      oppPill +
      // 14/10/2026 — « notre marge » (ce que l'officine rapporte à Intégral), à côté de la « marge nette » de la pharmacie
      (V2.notreMarge && V2.notreMarge.dispo()
        ? '<span class="v2-row-meta mono pha-nm-row" title="Notre marge, ' + V2.esc(V2.notreMarge.libelleDate()) + '">notre marge ' +
          (nmL ? V2.fmtEur(nmL.tot) : '—') + '</span>' : '') +
      '<span class="v2-row-meta">marge nette</span>' +
      // 24/09/2026 — officine d'un collègue : « — » plutôt qu'un faux « 0 € »
      '<span class="v2-row-val mono" style="color:var(--c-opp)">' + (V2.voitVentesDe(x.p.id) ? V2.fmtEur(x.marge) : '—') + '</span>' +
      '<span class="v2-row-val mono" style="min-width:84px;text-align:right">' + (V2.voitVentesDe(x.p.id) ? V2.fmtEur(x.ca) : '—') + '</span>' +
      '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
      '</a>';
  }

  // ── 30/10/2026 — « plus clair » : l'écran Officines dans la veine de l'accueil (maquette 1). Hors OPSO. Aucun calcul nouveau : on ne fait que lire ce que l'app calcule déjà.
  var _rap = {};   // officines « à rappeler » (v2-decrochage.js) : pid → { pct }
  function ligneOuCarte(x) { return (!isOpso()) ? ligneOfl(x) : listRowHtml(x); }
  // Période de la colonne « Notre marge Intégral » : celle des ventes, bornée au dernier mois du fichier de notre marge (estimation).
  function oflPerMarge() {
    var mv = moisVentes(), j = V2.notreMarge && V2.notreMarge.jusqua ? V2.notreMarge.jusqua() : '', au = mv.au;
    if (j && j < au) au = j;
    return cl1Per(mv.du, au);
  }
  // 20/11/2026 — une ligne du tableau. Les explications (période, estimation) sont dites une fois, dans l'en-tête de colonne ;
  // seule une période DIFFÉRENTE de celle de l'en-tête s'écrit sous le chiffre (un secteur dont les fichiers s'arrêtent plus tôt).
  // 26/11/2026 (Will, planche ordinateur B5) : la liste partage la bascule « Vue pharmacien / Vue Intégral » de la fiche (même préférence, viLire) ;
  // en vue pharmacien, « Notre marge Intégral » n'est PAS écrite dans la page (comme la fiche : rien d'interne à l'écran). À l'ordinateur seulement :
  // au téléphone la fiche s'ouvre toujours en vue Intégral (22/11/2026), la liste du téléphone ne change pas.
  // 03/12/2026 — v5 : une seule vue ; la liste n'écrit plus jamais notre marge ni « À rappeler » (ils sont dans le tiroir, oflTiroir)
  function oflVuePh() { return !isOpso(); }
  // 03/12/2026 — v5 : le tiroir « Côté Intégral » de Mes clients (fabriqué à l'ouverture seulement) :
  // « Notre marge par pharmacie » (les officines de la liste affichée, classées, avec le total) et « À rappeler » (achats en baisse sur 3 mois).
  var oflVus = [];
  function oflTiroir() {
    if (!V2.tiroir) return;
    V2.tiroir.poser('clients', function () {
      var l = (oflVus || []).filter(function (x) { return !x.p._prospect; }), h = '';
      var nmOk = V2.notreMarge && V2.notreMarge.dispo(), perM = oflPerMarge();
      if (nmOk) {
        var r = l.map(function (x) { var nm = notreMargeDe(x.p.id); return { x: x, v: nm ? nm.tot : null }; }).filter(function (o) { return o.v != null; })
          .sort(function (a, b) { return b.v - a.v; });
        var tot = r.reduce(function (t, o) { return t + o.v; }, 0);
        h += '<section class="tir-carte" aria-labelledby="tir-nm-t"><h3 id="tir-nm-t">Notre marge par pharmacie</h3>' +
          '<p class="tir-leg">Estimation · ' + perM + ' · ' + V2.fmtNum(r.length) + ' officine' + (r.length > 1 ? 's' : '') + ' de la liste affichée</p>' +
          (r.length ? '<ol class="tir-l">' + r.slice(0, 200).map(function (o) {
            return '<li><button type="button" class="tir-li" onclick="V2.pharmaNav.va(\'' + V2.esc(String(o.x.p.id).replace(/[^0-9A-Za-z_-]/g, '')) + '\',1)"><span>' + V2.esc(String(o.x.p.name || '')) + '</span><b>' + V2.fmtEur(o.v) + '</b></button></li>';
          }).join('') + '</ol><p class="tir-tot"><span>Total</span><b>' + V2.fmtEur(tot) + '</b></p>' : '<p class="tir-vide">Aucune marge estimée pour ces officines.</p>') + '</section>';
      }
      var rp = l.filter(function (x) { return _rap[String(x.p.id)] && !x.p._sansVente; });
      var calc = V2.decrochageUI && V2.decrochageUI.compte() == null;
      h += '<section class="tir-carte" aria-labelledby="tir-rap-t"><h3 id="tir-rap-t">À rappeler</h3><p class="tir-leg">Achats en baisse sur 3 mois</p>' +
        (rp.length ? '<ol class="tir-l">' + rp.map(function (x) {
          var ev = _rap[String(x.p.id)], pc = ev && ev.pct != null ? Math.round(ev.pct * 100) : null;
          return '<li><button type="button" class="tir-li" onclick="V2.pharmaNav.va(\'' + V2.esc(String(x.p.id).replace(/[^0-9A-Za-z_-]/g, '')) + '\',1)"><span>' + V2.esc(String(x.p.name || '')) + '</span><b>' + (pc ? '−' + pc + '&nbsp;%' : '') + '</b></button></li>';
        }).join('') + '</ol>' : '<p class="tir-vide">' + (calc ? 'Choisissez un commercial pour voir ses officines à rappeler.' : 'Aucune officine à rappeler en ce moment.') + '</p>') + '</section>';
      return h;
    });
  }
  function ligneOfl(x) {
    var p = x.p, pid = String(p.id), voit = V2.voitVentesDe(p.id), ev = _rap[pid], pros = !!p._prospect;
    var nom = V2.esc(String(p.name || '').toLocaleUpperCase('fr-FR'));
    // 26/11/2026 — sous le nom : le titulaire, puis la ville et le code postal (Will). Le titulaire se coupe avant la ville.
    // 26/11/2026 (soir) — planche « 22 changements », sujet 6 : au téléphone, le titulaire sur une ligne, la ville et le code postal sur la suivante
    // (choix de Will à 21 h 10, « Deux lignes », après mesure de la version 3 sans code postal). Le code postal garde sa propre balise (ofl-cp).
    var tit = V2.titulaireDe(pid, p.tit), vNom = String(p.ville || '').toLocaleUpperCase('fr-FR'), vCp = cpDe(p);
    var ville = (tit ? '<span class="ofl-tit">' + V2.esc(tit) + '</span><span class="ofl-pt" aria-hidden="true">·</span>' : '') +
      '<span class="ofl-ville">' + V2.esc(vNom) + (vCp ? '<span class="ofl-cp">' + (vNom ? ' ' : '') + V2.esc(vCp) + '</span>' : '') + '</span>';
    var trn = trnDe(p), t = trn.length ? '<span class="ofl-t">' + V2.esc(trn.join(', ')) + '</span>' : '';
    var onclick = 'onclick="V2.pharmaNav.va(\'' + V2.esc(pid) + '\',1)" onkeydown="if(event.key===\'Enter\')this.click()"';
    if (pros) {
      var st = p._cree ? (p._archive ? 'archivée' : 'créé à la main') : 'Prospect';
      return '<a class="ofl-r ofl-r-pros" role="row" tabindex="0" ' + onclick + '>' +
        '<span class="ofl-c-nom"><b class="ofl-nom">' + nom + '</b><span class="ofl-sous">' + ville + t + '</span></span>' +
        '<span class="ofl-c-t">' + t + '</span><span class="ofl-c-rap"><span class="ofl-pill ofl-pill-p">' + st + '</span></span></a>';
    }
    var sv = !!p._sansVente, nm = (V2.notreMarge && V2.notreMarge.dispo()) ? notreMargeDe(p.id) : undefined;
    var perV = cl1PerV(), perM = oflPerMarge();
    var cell = function (txt, per, ref, cls) {
      return '<span class="ofl-c-n ' + cls + '"><b>' + txt + '</b>' + (per && per !== ref ? '<small>' + per + '</small>' : '') + '</span>';
    };
    var pOff = voit ? cl1PerOff(p.id) : '', pOffM = voit ? cl1PerOff(p.id, true) : '';
    var pct = ev && ev.pct != null && !sv ? Math.round(ev.pct * 100) : null;
    var rap = ev && !sv ? '<span class="ofl-pill ofl-pill-w" title="Achats en baisse sur trois mois">À rappeler</span>' + (pct ? '<small>−' + pct + ' % en 3 mois</small>' : '')
      : sv ? '<span class="ofl-pill ofl-pill-p">Aucune vente</span>' : '';
    var vuePh = oflVuePh();
    // 03/12/2026 — v5 : « À rappeler » et notre marge quittent la ligne (tiroir « Côté Intégral ») ; « Aucune vente » reste, sous le nom
    if (vuePh) {
      return '<a class="ofl-r" role="row" tabindex="0" ' + onclick + '>' +
        '<span class="ofl-c-nom"><b class="ofl-nom">' + nom + '</b><span class="ofl-sous">' + ville + t +
          (sv ? '<span class="ofl-m-rap ofl-m-sv"><span class="ofl-pill ofl-pill-p">Aucune vente</span></span>' : '') + '</span></span>' +
        '<span class="ofl-c-t">' + t + '</span>' +
        cell(voit ? V2.fmtEur(x.ca) : '—', pOff, perV, 'ofl-c-ca') +
        cell(voit ? V2.fmtEur(x.marge) : '—', pOff, perV, 'ofl-c-mg') + '</a>';
    }
    var caTxt = voit ? V2.fmtEur(x.ca) : '—', nmTxt = nm ? V2.fmtEur(nm.tot) : '—', mgTxt = voit ? V2.fmtEur(x.marge) : '—';
    return '<a class="ofl-r" role="row" tabindex="0" ' + onclick + '>' +
      '<span class="ofl-c-nom"><b class="ofl-nom">' + nom + '</b><span class="ofl-sous">' + ville + t +
        (rap && !vuePh ? '<span class="ofl-m-rap">' + (ev && !sv ? '<span class="ofl-pill ofl-pill-w">À rappeler</span>' : '<span class="ofl-pill ofl-pill-p">Aucune vente</span>') + '</span>' : '') +
        (nm !== undefined && !vuePh ? '<span class="ofl-m-nm">marge ' + nmTxt + '</span>' : '') + '</span></span>' +
      '<span class="ofl-c-t">' + t + '</span>' +
      cell(caTxt, pOff, perV, 'ofl-c-ca') +
      (nm !== undefined ? (vuePh ? '<span class="ofl-c-n ofl-c-nm"><b class="ofl-masque">masquée</b></span>' : cell(nmTxt, pOffM, perM, 'ofl-c-nm')) : '') +
      cell(mgTxt, pOff, perV, 'ofl-c-mg') +
      '<span class="ofl-c-rap">' + rap + '</span></a>';
  }

  // ── Secteur : UGA -> commerciaux (25/09/2026, choix de Will) ──
  // Une UGA appartient à TOUS les commerciaux qui y ont au moins un client (tous les noms
  // de `comms`, pas seulement le premier) : avant, le seul « plus de clients » laissait
  // Guillaume ou Pauline A. sans aucun prospect. Ordre = plus de clients d'abord.
  var _ugaComm = null, _ugaCommT = false;
  function ugaCommMap() {
    if (_ugaComm && _ugaCommT === !!window.SECTEURS_AJOUTES) return _ugaComm;   // table arrivée depuis : on refait
    var D = window.PHARMA_FR; if (!D || !D.p) return {};   // pas de cache tant que PHARMA_FR absent
    var idComm = {};
    (V2.pharmacies || []).forEach(function (p) {
      var k = String(p.id).replace(/[^0-9]/g, '');
      if (k && p.comms && p.comms.length) idComm[k] = p.comms;
    });
    var count = {};
    D.p.forEach(function (p) {
      var cs = idComm[String(p[13] || '').replace(/[^0-9]/g, '')]; if (!cs) return;
      var uga = p[2]; if (uga == null) return;
      var m = count[uga] || (count[uga] = {});
      cs.forEach(function (c) { if (c) m[c] = (m[c] || 0) + 1; });
    });
    var map = {};
    Object.keys(count).forEach(function (uga) {
      map[uga] = Object.keys(count[uga]).sort(function (a, b) { return count[uga][b] - count[uga][a] || (a < b ? -1 : 1); });
    });
    // 14/10/2026 — secteurs ajoutés (table protégée) : seulement une fois les clients chargés, sinon la map ne serait plus « vide » et serait cachée trop tôt
    if (Object.keys(map).length && V2.ajouterSecteursAjoutes) V2.ajouterSecteursAjoutes(map, D.uga);
    if (Object.keys(map).length) { _ugaComm = map; _ugaCommT = !!window.SECTEURS_AJOUTES; }   // ne pas cacher une map vide (clients pas encore chargés)
    return map;
  }
  // pseudo-ligne de liste pour un point PHARMA_FR (prospect ou promu) — réutilise listRowHtml
  function prospectPseudoX(p) {
    return { p: { id: p[13], name: nameOf(p[13], p[6] || p[10] || 'Pharmacie'), color: '#9AA1B2', inDb: false, comms: [], _prospect: true, cp: p[8], ville: p[7], tit: p[10] || '' }, ca: 0, marge: 0, opp: 0 };
  }
  // Fiches prospect créées à la main (ids « px_… », table `profils`) : elles n'existaient que dans
  // la recherche générale. 05/10/2026 — elles entrent dans l'onglet Prospects. Rien n'est jamais
  // supprimé : une fiche marquée `archive` est seulement masquée.
  // 05/10/2026 — `voirArchives` : la liste des fiches archivées, seul chemin pour en rétablir une sans son lien.
  var _crees = [], _creesAt = 0, voirArchives = false;
  function chargerCrees() {
    if (!V2.profil || !V2.profil.loadCrees || Date.now() - _creesAt < 3000) return;
    _creesAt = Date.now();
    V2.profil.loadCrees().then(function (l) {
      var avant = JSON.stringify(_crees); _crees = l || [];
      if (JSON.stringify(_crees) !== avant && secteurTab === 'prospects' && V2.route && V2.route.name === 'pharma' && !V2.route.param) V2.render();
    }).catch(function () {});
  }
  function creesRows(q, arch) {
    return _crees.filter(function (o) { return o.data && o.data.nom && !o.data.archive === !arch; }).map(function (o) {
      return { p: { id: o.sid, name: o.data.nom, cp: o.data.cp, ville: o.data.ville, color: '#9AA1B2', inDb: false, comms: [], _prospect: true, _cree: true, _archive: !!arch, tit: o.data.titulaire || '' }, ca: 0, marge: 0, opp: 0 };
    }).filter(function (x) { return !q || correspond(x.p, q); });
  }
  // 13/10/2026 — « client Offilog » (remontée de Karine) : colonne OFFILOG des fichiers de géolocalisation,
  // portée par la table protégée WML_OFF_CA.off = {d:[dates des fichiers], m:{code:[1|0, rang de la date]}}.
  // Une pharmacie absente de la table = on ne sait pas : rien ne s'affiche, jamais « non » par défaut.
  function offilogDe(pid) {
    var o = (window.WML_OFF_CA || {}).off, v = o && o.m && o.m[String(pid)];
    if (!v) return null;
    var d = String((o.d || [])[v[1]] || '');
    return { oui: v[0] === 1, date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '' };
  }
  function offilogTexte(pid) {
    // 20/11/2026 — les montants par mois vivent au chapitre 1 (bloc « Offilog, mois par mois », fdrOffilog) : ici le statut seul, sans doublon.
    // Notée cliente sans achat : « Aucun achat en <période> · notée cliente au … » (texteFiche) ; sinon le statut du fichier de géolocalisation.
    var off = (window.WML_OFF_CA || {}).off, OV = V2.offVentes, o = offilogDe(pid);
    if (OV && OV.moisFiche && OV.moisFiche(pid, off)) return 'Cliente' + (o && o.oui && o.date ? ' · au ' + o.date : '');
    var sans = OV && off && !(off.v && off.v[String(pid)]) ? OV.texteFiche(pid, off) : '';
    if (sans) return sans;
    return o ? (o.oui ? 'Cliente' : 'Non cliente') + (o.date ? ' · au ' + o.date : '') : '';
  }
  // 16/10/2026 — offre Sanofi / UPSA (colonne TIRBRANCHE), même table protégée : off.b = {code:[0 aucun|1 Sanofi|2 UPSA|3 les deux, rang de la date]},
  // off.bd = dates des fichiers. Pharmacie absente de off.b = on ne sait pas : aucune des deux lignes.
  function offreDe(pid) {
    var o = (window.WML_OFF_CA || {}).off, v = o && o.b && o.b[String(pid)];
    if (!v) return null;
    var d = String((o.bd || [])[v[1]] || '');
    return { sanofi: (v[0] & 1) === 1, upsa: (v[0] & 2) === 2, date: /^\d{4}-\d{2}-\d{2}$/.test(d) ? d.slice(8) + '/' + d.slice(5, 7) + '/' + d.slice(0, 4) : '' };
  }
  function offreTexte(oui, date) { return (oui ? 'Oui' : 'Non') + (date ? ' · fichier du ' + date : ''); }
  function isClientSeg(p) { var s = window.PHARMA_FR && window.PHARMA_FR.seg[p[4]]; return s && s.indexOf('Client') === 0; }
  // Prospects (non-clients) des UGA d'un ou plusieurs commerciaux. Plafonné à `cap`.
  // `q` : la recherche se fait AVANT le plafond, sinon un code postal hors des 300 premiers reste introuvable.
  function commercialProspects(comm, cap, q) {
    var D = window.PHARMA_FR, cms = [].concat(comm || []); if (!D || !D.p || !cms.length) return { rows: [], total: 0 };
    var uc = ugaCommMap(), out = [];
    for (var i = 0; i < D.p.length; i++) {
      var p = D.p[i];
      if (!(uc[p[2]] || []).some(function (c) { return cms.indexOf(c) >= 0; }) || isClientSeg(p) || (V2.promoted && V2.promoted[String(p[13])])) continue;
      out.push(p);
    }
    if (q) { out = out.map(prospectPseudoX).filter(function (x) { return correspond(x.p, q); }); return { rows: out.slice(0, cap || 200), total: out.length }; }
    var total = out.length;
    return { rows: out.slice(0, cap || 200).map(prospectPseudoX), total: total };
  }
  // Prospects explicitement passés en client (V2.promoted) -> pseudo-clients pour la liste.
  function promotedRows() {
    var D = window.PHARMA_FR, prom = V2.promoted || {}, out = [];
    if (!D || !D.p) return out;
    var byId = {}; D.p.forEach(function (p) { byId[String(p[13])] = p; });
    Object.keys(prom).forEach(function (pid) {
      if (!prom[pid]) return;
      if ((V2.pharmacies || []).some(function (c) { return String(c.id) === String(pid); })) return; // déjà client réel
      var p = byId[String(pid)]; if (p) { var x = prospectPseudoX(p); x.p._promu = true; x.p._uga = p[2]; out.push(x); }
    });
    return out;
  }

  // 05/10/2026 — remontée de Karine (« je ne trouve pas ma phie Blin à Issé ») : la liste ne portait
  // que les officines ayant une vente sur la période. Un client de la base clients sans vente
  // (361 sur 2 341 ce jour-là) n'était ni dans Clients ni dans Prospects : introuvable.
  // Il entre dans Clients, marqué « aucune vente sur la période ». Même règle de portefeuille que
  // l'export « Mes clients » : la colonne commercial de la base (en code : KV, ALH…) fait foi, et le
  // code d'un prénom est celui qu'il porte le plus souvent. Prénoms retenus : ofNoms() (vide = tous).
  // `deja` = lignes déjà dans la liste (ventes + promus), pour ne doubler personne.
  function sansVenteRows(deja) {
    var CA = (window.CLIENTS_ACTIFS || {}).d, D = window.PHARMA_FR; if (!CA || !D || !D.p) return [];
    var noms = ofNoms();
    var vu = {}, compte = {}, codes = {}, out = [];
    deja.forEach(function (x) { vu[String(x.p.id)] = 1; });
    (V2.pharmacies || []).forEach(function (p) {
      var cd = (CA[String(p.id)] || [])[7]; if (!cd) return;
      (p.comms || []).forEach(function (n) { var m = compte[n] || (compte[n] = {}); m[cd] = (m[cd] || 0) + 1; });
    });
    noms.forEach(function (n) { var m = compte[n] || {}, best = ''; Object.keys(m).forEach(function (k) { if (!best || m[k] > m[best]) best = k; }); if (best) codes[best] = 1; });
    D.p.forEach(function (p) {
      var id = String(p[13] || ''), e = CA[id];
      if (!e || vu[id] || (noms.length && !codes[e[7]])) return;
      vu[id] = 1;
      var x = prospectPseudoX(p); x.p._prospect = false; x.p._sansVente = true; out.push(x);
    });
    return out;
  }

  // 23/11/2026 — Will : « dans mes pharma je vois des pharma du 91, du 07 elles n'ont rien à faire là, il faut vraiment que
  // chaque commercial voie son secteur et ses pharma ». Sans commercial choisi au menu, la liste portait les 2 114 officines du
  // réseau : un commercial limité n'a pas de menu (une seule personne dans ses ventes), l'accès complet ouvrait sur « Tous ».
  // ofNoms() = les prénoms dont « Mes officines » montre les officines (liste, capsules, « À rappeler », Excel « Mes clients ») ;
  // [] = tout le réseau. Menu choisi → ce prénom. Commercial limité → toujours les siens (V2.mesComms : lui + les collègues
  // ouverts sur son profil), menu ou pas. Accès complet avec un prénom → « Mon secteur » d'office, « Tous » et chaque collègue
  // restent au menu. Compte sans prénom (direction) → tout le réseau, comme avant. Le filtre commun (Pilotage) n'est pas touché.
  function ofNoms() {
    if (V2.commFilter) return [V2.commFilter];
    var mes = V2.mesComms ? V2.mesComms() : [];
    if (V2.ventesRestreintes && V2.ventesRestreintes()) return mes;
    return ofl.moi ? mes : [];
  }
  // Une ligne est-elle dans ce périmètre ? Client sans vente : déjà trié par le code commercial de la base (sansVenteRows).
  // Prospect passé en client (fiche partagée par toute l'équipe) : par son UGA, la règle des « Prospects de mon secteur ».
  function ofDansSecteur(x, noms) {
    if (!noms.length || x.p._sansVente) return true;
    var aMoi = function (c) { return noms.indexOf(c) >= 0; };
    if (x.p._promu) return (ugaCommMap()[x.p._uga] || []).some(aMoi);
    return (x.p.comms || []).some(aMoi);
  }

  function renderList(root) {
    document.body.classList.remove('l8-vp');   // 29/10/2026 : liste = application normale (la vue « écran tourné » ne vit que sur une fiche)
    var marketReady = !!window.OPS_AGGREGATE;
    var m1 = !isOpso();   // 30/10/2026 — « plus clair » : tout passe par !isOpso()
    if (m1) { _rap = {}; try { ((V2.decrochageUI && V2.decrochageUI.liste && V2.decrochageUI.liste(500)) || []).forEach(function (o) { _rap[o.pid] = o; }); } catch (e) {} }
    var phs = (V2.pharmacies || []).map(function (p) {
      var sales = pharmaSales(p.id);
      var x = { p: p, ca: V2.sumCA(sales), marge: margeNettePharma(sales), opp: null };
      if (marketReady) x.opp = oppCount(p.id);
      return x;
    });

    // JARVIS : PHARMA_FR sert aux promus (dans Clients) et aux prospects par UGA. Charge puis rafraîchit.
    if (!isOpso() && !window.PHARMA_FR && V2.ensurePharmaFr) {
      V2.ensurePharmaFr(function () { _ugaComm = null; if (V2.route && V2.route.name === 'pharma' && !V2.route.param) V2.render(); });
    }
    if (!isOpso() && window.PHARMA_FR) { try { phs = phs.concat(promotedRows()); } catch (e) {} }
    if (!isOpso() && window.PHARMA_FR) { try { phs = phs.concat(sansVenteRows(phs)); } catch (e) {} }
    if (!isOpso()) chargerCrees();
    var nomsOf = ofNoms();

    // ── Tri OPSO : clientes d'abord, puis par CA desc ──
    if (isOpso()) {
      phs.sort(function (a, b) {
        var ac = a.p.inDb ? 1 : 0;
        var bc = b.p.inDb ? 1 : 0;
        if (bc !== ac) return bc - ac;   // clientes (1) avant prospects (0)
        return b.ca - a.ca;
      });
    } else {
      phs.sort(function (a, b) { return b.ca - a.ca; });
    }

    // Marché sectoriel pas encore chargé → on charge en tâche de fond puis on
    // rafraîchit la liste pour afficher le compteur d'opportunités par officine.
    if (!marketReady) {
      V2.loadFiles(['establishments']).then(function () {
        if (!window.OPS_AGGREGATE) return;   // fichier non arrivé : ne pas redessiner (sinon le dessin relance le chargement en boucle)
        _marketCache = null; _mkClassified = null; _mkTop = null;
        if (V2.route && V2.route.name === 'pharma' && !V2.route.param) V2.render();
      });
    }

    // ── Compteurs OPSO ──
    var nbClientes = 0, nbProspects = 0;
    if (isOpso()) {
      phs.forEach(function (x) { if (x.p.inDb) nbClientes++; else nbProspects++; });
    }

    // 20/11/2026 — le fichier des tournées n'est pas chargé au démarrage : on le demande UNE fois, puis on redessine (jamais en boucle s'il n'arrive pas).
    if (m1 && !window.TOURNEES_ECRAN && !ofl.trnDemande && V2.loadFiles) {
      ofl.trnDemande = true;
      Promise.resolve(V2.loadFiles(['tournees'])).then(function () {
        if (window.TOURNEES_ECRAN && V2.route && V2.route.name === 'pharma' && !V2.route.param) V2.render();
      }).catch(function () {});
    }
    var tournOk = function (x) { return !ofl.tourn || trnDe(x.p).indexOf(ofl.tourn) >= 0; };
    // Tri du tableau. Prospects : seuls le nom et la tournée trient, sinon l'ordre du secteur est gardé.
    function trier(list, pros) {
      var k = ofl.tri, d = ofl.sens;
      if (pros && k !== 'nom' && k !== 'tourn') return list;
      // clé de tri « annuaire » : sans « PHARMACIE », « SELARL »… ni article au début (« PHARMACIE DU FICTIVE C » se range à F)
      var nom = function (x) {
        var n = String(x.p.name || '').toLocaleUpperCase('fr-FR').replace(/[’']/g, ' ').trim(), avant;
        do { avant = n; n = n.replace(/^(SELARL|SELAS|SELURL|SARL|EURL|SNC|GRANDE|PHARMACIE|PHARMACEUTIQUE|PHIE|DE LA|DE L|DES|DU|DE|D|LA|LE|LES|L|AUX|AU|ET)\s+/, ''); } while (n !== avant && n);
        return n || String(x.p.name || '');
      };
      var cmpNom = function (a, b) { return nom(a).localeCompare(nom(b), 'fr'); };
      var val = {
        ca: function (x) { return x.ca; },
        marge: function (x) { return x.marge; },
        nm: function (x) { var n = notreMargeDe(x.p.id); return n ? n.tot : -Infinity; },
        rap: function (x) { var e = _rap[String(x.p.id)]; return e && !x.p._sansVente ? 1 + (e.pct || 0) : 0; }
      };
      return list.slice().sort(function (a, b) {
        if (k === 'nom') return d * cmpNom(a, b);
        if (k === 'tourn') {
          var ta = trnDe(a.p)[0] || '', tb = trnDe(b.p)[0] || '';
          if (!ta !== !tb) return ta ? -1 : 1;   // sans tournée : toujours en dernier
          return d * (ta < tb ? -1 : ta > tb ? 1 : 0) || cmpNom(a, b);
        }
        var f = val[k] || val.ca;
        return d * (f(a) - f(b)) || (b.ca - a.ca) || cmpNom(a, b);
      });
    }
    function applyFilters(list) {
      var q = searchQuery.trim().toLowerCase();
      return trier(list.filter(function (x) {
        if (!ofDansSecteur(x, nomsOf)) return false;
        if (q && !correspond(x.p, q)) return false;
        if (isOpso() && opsoFilter === 'cliente' && !x.p.inDb) return false;
        if (isOpso() && opsoFilter === 'prospect' && x.p.inDb) return false;
        if (m1 && !tournOk(x)) return false;
        if (m1 && ofl.rap && !(_rap[String(x.p.id)] && !x.p._sansVente)) return false;
        return true;
      }));
    }

    var commBar = commSelect(true);
    var oflTel = m1 && telEcran();   // 26/11/2026 — téléphone : la rangée de filtres se replie derrière un bouton « Filtres » (voir oflFiltres)
    var nAff = '';   // « 128 officines » : le compte de ce qui est affiché, écrit par listBody()
    var oflNb = null, oflMot = 'officine';   // 26/11/2026 — le même compte en nombre (et son mot), pour « Voir les N officines » de la feuille « Filtres » du téléphone ; null = pas de compte
    var pl = function (n, mot) { return V2.fmtNum(n) + ' ' + mot + (n > 1 ? 's' : ''); };

    // Une seule ligne de compte, au-dessus du tableau : le nombre affiché, le tri en clair, et de quoi effacer les filtres.
    var OFL_TXT = { ca: 'chiffre d’affaires', nom: 'nom', nm: 'notre marge Intégral', marge: 'marge du pharmacien', rap: 'à rappeler en premier', tourn: 'tournée' };
    function oflCompte(n, mot) {
      var pros = secteurTab === 'prospects', k = ofl.tri;
      var tri = pros ? ((k === 'nom' || k === 'tourn') ? 'trié par ' + OFL_TXT[k] : '') : 'trié par ' + (OFL_TXT[k] || OFL_TXT.ca);
      oflNb = n; oflMot = mot;
      // 03/12/2026 — v5 : la bascule « Vue pharmacien » (planche B5, 26/11) n'existe plus dans cette ligne.
      // 26/11/2026 (planche ordinateur B14) : sans le menu « Tri » à l'ordinateur, l'ordre du secteur des prospects n'a pas de titre de colonne : on y revient d'ici.
      if (pros && tri && !oflTel) tri += ' · <button type="button" class="ofl-raz" onclick="V2.oflTri(\'\')">Revenir à l’ordre du secteur</button>';
      return '<b>' + V2.fmtNum(n) + '</b> ' + mot + (n > 1 ? 's' : '') + (tri ? ' · ' + tri : '') +
        (ofl.tourn || ofl.rap || searchQuery.trim() ? ' · <button type="button" class="ofl-raz" onclick="V2.oflRaz()">Effacer les filtres</button>' : '');
    }
    function cardHtml(filtered) {
      nAff = m1 ? oflCompte(filtered.length, 'officine') : pl(filtered.length, 'officine');   // le nombre s'écrit UNE fois, au-dessus du tableau
      V2._ordreMesOff = filtered.map(function (x) { return String(x.p.id); });
      oflVus = filtered;   // 03/12/2026 — v5 : le tiroir « Côté Intégral » de la liste lit les mêmes officines   // 26/10/2026 — v2 : l'ordre de la liste d'où l'on vient (« Précédente / Suivante » de la fiche)
      // 19/10/2026 — téléphone, vue Tous : 50 lignes à la fois (voir ofActif)
      ofRaz();   // la clé change même quand la règle ne s'applique pas (recherche à 0 résultat) : effacer la recherche repart bien de 50
      if (ofActif(filtered.length)) { var o = ofCarte(filtered); if (!m1) nAff = nAff + ' · ' + V2.fmtNum(Math.min(ofVues, filtered.length)) + ' affichées'; return o.html; }
      // 20/11/2026 — « À rappeler » sans relevé (aucun commercial choisi, ou ventes encore en chargement) : on le dit, comme l'ancien bloc, au lieu d'une liste vide.
      var rapSans = m1 && ofl.rap && V2.decrochageUI && V2.decrochageUI.compte() == null;
      var quiRap = V2.commFilter || (V2.user && V2.user.commercial);
      return filtered.length
        ? filtered.map(ligneOuCarte).join('')
        : '<div class="v2-empty"><div class="v2-empty-t">Aucune officine</div><div class="v2-empty-d">' +
          (rapSans ? (quiRap ? 'Les officines à rappeler sont en cours de calcul.' : oflTel ? 'Choisissez un commercial dans « Filtres » pour voir ses officines à rappeler.' : 'Choisissez un commercial dans le menu ci-dessus pour voir ses officines à rappeler.') : searchQuery ?'Aucun résultat pour « ' + V2.esc(searchQuery) + ' ».' : (m1 && (ofl.tourn || ofl.rap) ? 'Aucune officine ne correspond à ces filtres.' : 'Aucune pharmacie chargée.')) +
          '</div></div>';
    }

    // ── Barre de filtres OPSO (segment clientes / prospects) ──
    var opsoFilterBar = '', counterHtml = '';
    if (isOpso()) {
      function segBtn(val, label, count) {
        var on = (opsoFilter === val) ? ' on' : '';
        var sc = val === 'cliente' ? 'var(--ip-blue)' : (val === 'prospect' ? 'var(--muted)' : 'var(--ip-blue)');
        return '<button type="button" class="v2-seg' + on + '" aria-pressed="' + (opsoFilter === val) + '" style="--sc:' + sc + '" ' +
          'onclick="V2.pharmaOpsoFilter(\'' + val + '\')">' +
          label + '<span class="cnt">' + count + '</span></button>';
      }
      opsoFilterBar =
        '<div class="v2-segs">' +
          segBtn('all',      'Toutes',    phs.length) +
          segBtn('cliente',  'Clientes',  nbClientes) +
          segBtn('prospect', 'Prospects', nbProspects) +
        '</div>';

      counterHtml =
        '<div class="opso-counter">' +
          '<span class="opso-counter-item opso-counter-cliente">' + nbClientes + ' cliente' + (nbClientes > 1 ? 's' : '') + '</span>' +
          '<span class="opso-counter-sep">·</span>' +
          '<span class="opso-counter-item opso-counter-prospect">' + nbProspects + ' prospect' + (nbProspects > 1 ? 's' : '') + '</span>' +
        '</div>';
    }

    // ── Bascule Clients / Prospects (JARVIS uniquement) ──
    var secteurBar = '', nbCli = 0, nbSect = null, nbProsp = null;
    if (!isOpso()) {
      // 30/10/2026 — « plus clair » : les deux capsules portent leur compteur (le même compte que la liste, sans la recherche)
      var restreint = !!(V2.ventesRestreintes && V2.ventesRestreintes());
      nbCli = phs.filter(function (x) { return ofDansSecteur(x, nomsOf); }).length;   // = ce que la liste affichera : la capsule annonce ce qu'on obtient en cliquant
      // commercial limité : la PHRASE parle de son secteur (ses officines), la liste reste celle d'avant
      if (restreint) nbSect = phs.filter(function (x) { return ofDansSecteur(x, nomsOf) && V2.voitVentesDe(x.p.id); }).length;
      try { var qui0 = V2.commFilter || (V2.mesComms ? V2.mesComms() : []); if (window.PHARMA_FR && [].concat(qui0).length) nbProsp = commercialProspects(qui0, 1, '').total + creesRows('').length; } catch (e) {}
      var sTab = function (val, label, n) {
        return '<button type="button" class="v2-seg' + (secteurTab === val ? ' on' : '') + '" aria-pressed="' + (secteurTab === val) + '" style="--sc:var(--ip-blue)" onclick="V2.pharmaSecteurTab(\'' + val + '\')">' + label + (n != null ? '<span class="of-cnt">' + V2.fmtNum(n) + '</span>' : '') + '</button>';
      };
      // 26/11/2026 (Will, planche ordinateur B4) : « Clients » / « Prospects de mon secteur » deviennent « Mes clients » / « Mes prospects » (le mot « secteur » était dit deux fois ; même nom au téléphone, c'est la même bascule).
      secteurBar = '<div class="v2-segs"><span class="v2-past-l">Afficher :</span>' + sTab('clients', 'Mes clients', nbCli) + sTab('prospects', 'Mes prospects', nbProsp) + '</div>';
    }

    // Contenu de la liste selon la bascule (Clients par défaut, sinon Prospects par UGA du commercial).
    function listBody() {
      oflNb = null;
      try {
        if (!isOpso() && secteurTab === 'prospects') {
          V2._ordreMesOff = null;   // 26/10/2026 — v2 : pas de « n sur N » pour les prospects
          nAff = '';
          var q = searchQuery.trim().toLowerCase();
          var lienArch = function (txt, on) { return '<a class="v2-row" id="of-archives" style="justify-content:center;color:var(--muted);cursor:pointer" onclick="V2.pharmaVoirArchives(' + on + ')">' + txt + '</a>'; };
          var archs = creesRows(voirArchives ? q : '', true);
          if (voirArchives) {
            nAff = pl(archs.length, 'fiche') + ' archivée' + (archs.length > 1 ? 's' : '');
            return (archs.length ? archs.map(ligneOuCarte).join('')
              : '<div class="v2-empty"><div class="v2-empty-t">Aucune fiche archivée</div><div class="v2-empty-d">' + (q ? 'Aucun résultat.' : 'Les fiches archivées apparaissent ici ; ouvrez-en une pour la rétablir.') + '</div></div>') +
              lienArch('Revenir aux prospects', 'false');
          }
          var archLien = archs.length ? lienArch('Voir ' + (archs.length > 1 ? 'les ' + V2.fmtNum(archs.length) + ' fiches archivées' : 'la fiche archivée'), 'true') : '';
          var crees = creesRows(q).filter(tournOk), creesHtml = crees.map(ligneOuCarte).join('');
          if (crees.length) nAff = pl(crees.length, 'prospect');
          // 25/09/2026 — un commercial n'a pas de barre de choix (un seul nom dans ses ventes) : ses UGA d'office.
          var qui = V2.commFilter || (V2.mesComms ? V2.mesComms() : []);
          if (!qui.length) return creesHtml + '<div class="v2-empty"><div class="v2-empty-t">Choisissez un commercial</div><div class="v2-empty-d">' + (oflTel ? 'Touchez « Filtres », puis choisissez un commercial pour voir les prospects de son secteur (UGA).' : 'Sélectionnez un commercial dans le menu au-dessus pour voir les prospects de son secteur (UGA).') + '</div></div>' + archLien;   // 26/11/2026 — au téléphone, le menu Commercial est dans la feuille « Filtres »
          if (!window.PHARMA_FR) return creesHtml + '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement des prospects…</div></div>' + archLien;
          // 20/11/2026 — tous les prospects du secteur sont lus (plus de plafond à 300 ni de lien vers la carte) : « Voir les suivants » les affiche 50 par 50.
          var pr = commercialProspects(qui, 1000000, q);
          var rows = trier(crees.concat(pr.rows.filter(tournOk)), true);
          nAff = oflCompte(rows.length, 'prospect');
          if (!rows.length) return '<div class="v2-empty"><div class="v2-empty-t">Aucun prospect</div><div class="v2-empty-d">' + (q ? 'Aucun résultat.' : 'Aucun prospect dans les UGA de ce commercial.') + '</div></div>' + archLien;
          var oc = ofCarte(rows, true); return oc.html + archLien;
        }
      } catch (e) { return '<div class="v2-empty"><div class="v2-empty-t">Prospects indisponibles</div><div class="v2-empty-d">Réessayez plus tard.</div></div>'; }
      return cardHtml(applyFilters(phs));
    }

    var corps = listBody();
    var rech = '<label class="v2-champ of-recherche">' + ICO('search', 20, 2) +
      '<input id="v2-pharma-search" type="text" placeholder="Nom, titulaire, ville ou code postal…" aria-label="Rechercher une officine par son nom, son titulaire, sa ville ou son code postal" autocomplete="off" value="' +
      V2.esc(searchQuery) + '"></label>';

    // ── 20/11/2026 — « Le répertoire » : recherche, une ligne de filtres en capsules, puis le tableau (hors OPSO) ──
    var chev = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
    var JOURS = ['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi', 'dimanche'];
    // Menu des tournées, groupé par jours de livraison (les jours viennent du fichier des tournées).
    function oflTournSelect() {
      var T = window.TOURNEES_ECRAN, cl = 'ofl-sel' + (ofl.tourn ? ' ofl-on' : '');
      if (!T || !T.tournees) return '<label class="' + cl + ' ofl-off"><select disabled aria-label="Tournée de livraison"><option>Tournées en chargement…</option></select>' + chev + '</label>';
      // 27/11/2026 — plusieurs établissements ont leurs tournées (OPS, CPR) : groupes rangés par établissement (ordre du fichier), puis par jours ;
      // l'établissement est écrit devant les jours dès qu'il y en a plus d'un. Les établissements encore sans tournées sont nommés, lus dans le fichier.
      var g = {}, ET = (T.etablissements || []), actifs = ET.filter(function (e) { return e.tournees === true; }).map(function (e) { return e.s; });
      var plusieurs = actifs.length > 1, rangE = function (s) { var i = actifs.indexOf(s); return i < 0 ? 99 : i; };
      Object.keys(T.tournees).sort().forEach(function (k) {
        var t = T.tournees[k], j = (t.jours || []).slice().sort(function (a, b) { return JOURS.indexOf(a) - JOURS.indexOf(b); });
        var e = t.etab || 'OPS', cle = (plusieurs ? rangE(e) + '|' : '') + j.map(function (d) { return JOURS.indexOf(d); }).join(',');
        (g[cle] || (g[cle] = { j: j, e: e, l: [] })).l.push(t);
      });
      var groupes = Object.keys(g).sort(function (a, b) {
        if (plusieurs) { var ea = Number(a.split('|')[0]), eb = Number(b.split('|')[0]); if (ea !== eb) return ea - eb; a = a.split('|')[1]; b = b.split('|')[1]; }
        var A = a ? a.split(',').map(Number) : [99], B = b ? b.split(',').map(Number) : [99];
        for (var i = 0; i < Math.max(A.length, B.length); i++) { if (A[i] == null) return 1; if (B[i] == null) return -1; if (A[i] !== B[i]) return A[i] - B[i]; }
        return 0;
      });
      return '<label class="' + cl + '"><select aria-label="Tournée de livraison" onchange="V2.oflTourn(this.value)">' +
        '<option value="">Tournée : toutes</option>' +
        groupes.map(function (cle) {
          var j = g[cle].j, lib = (plusieurs ? g[cle].e + ' · ' : '') + (!j.length ? 'Jours à préciser' : 'Livrées ' + j.join(' · '));
          return '<optgroup label="' + V2.esc(lib) + '">' + g[cle].l.map(function (t) {
            return '<option value="' + V2.esc(t.code) + '"' + (ofl.tourn === t.code ? ' selected' : '') + '>' + V2.esc(t.code + ' · ' + t.nom) + '</option>';
          }).join('') + '</optgroup>';
        }).join('') +
        (function () {
          var att = ET.length ? ET.filter(function (e) { return e.tournees !== true; }).map(function (e) { return e.nom || e.s; }) : null;
          if (att && !att.length) return '';
          return '<optgroup label="Autres établissements"><option disabled>' + (att ? V2.esc('Tournées pas encore reçues : ' + att.join(', ')) : 'Tournées des autres établissements : pas encore reçues') + '</option></optgroup>';
        })() +
        '</select>' + chev + '</label>';
    }
    var OFL_OPT = { ca: 'chiffre d’affaires', nom: 'nom', nm: 'notre marge Intégral', marge: 'marge du pharmacien', rap: 'à rappeler d’abord', tourn: 'tournée' };
    function oflTriSelect() {
      var pros = secteurTab === 'prospects';
      // 03/12/2026 — v5 : plus de tri sur notre marge ni sur « À rappeler » (retirés d'OFL_TRIS) : le menu ne les propose plus
      var ks = pros ? ['nom', 'tourn'] : ['ca', 'nom', 'marge', 'tourn'];
      var cur = ks.indexOf(ofl.tri) >= 0 ? ofl.tri : (pros ? '' : 'ca');
      return '<label class="ofl-sel"><select aria-label="Trier les officines" onchange="V2.oflTri(this.value)">' +
        (pros ? '<option value=""' + (cur === '' ? ' selected' : '') + '>Tri : ordre du secteur</option>' : '') +
        ks.map(function (k) { return '<option value="' + k + '"' + (cur === k ? ' selected' : '') + '>Tri : ' + OFL_OPT[k] + '</option>'; }).join('') +
        '</select>' + chev + '</label>';
    }
    // Les commandes de la rangée, une par une : l'ordinateur les aligne (oflFiltres) ; au téléphone, la feuille « Filtres » reprend les mêmes (oflfHtml).
    function oflPieces() {
      var nbRap = null;
      if (secteurTab === 'clients' && V2.decrochageUI && V2.decrochageUI.compte() != null) {
        nbRap = phs.filter(function (x) { return _rap[String(x.p.id)] && !x.p._sansVente && ofDansSecteur(x, nomsOf); }).length;
      }
      return {
        // La bascule Clients / Prospects garde ses libellés, sans les compteurs : le nombre s'écrit une seule fois, au-dessus du tableau.
        bascule: secteurBar.replace('<span class="v2-past-l">Afficher :</span>', '').replace(/<span class="of-cnt">[^<]*<\/span>/g, '').replace(/v2-segs/g, 'ofl-segs').replace(/v2-seg\b/g, 'ofl-seg'),
        // 26/11/2026 — planche « 22 changements », sujet 7 (mesuré sur le banc : « (0) » pour 4 choix de commercial sur 9) : à 0, le bouton est grisé
        // et la raison s'écrit dessous dans la feuille, au lieu d'inviter à un filtre qui vide la liste. S'il est déjà allumé, il reste touchable (pour l'éteindre).
        rap: (secteurTab === 'clients' && !oflVuePh()) ? '<button type="button" class="ofl-chip' + (ofl.rap ? ' ofl-on' : '') + (nbRap === 0 && !ofl.rap ? ' ofl-chip-0" disabled title="Aucune officine à rappeler en ce moment' : '') + '" aria-pressed="' + ofl.rap + '" onclick="V2.oflRap()">À rappeler' + (nbRap != null ? ' (' + V2.fmtNum(nbRap) + ')' : '') + '</button>' : '',
        rap0: secteurTab === 'clients' && !oflVuePh() && nbRap === 0 && !ofl.rap ? '<p class="ofl-rap0">Aucune officine à rappeler en ce moment.</p>' : '',
        excel: secteurTab === 'clients' ? '<button type="button" class="ofl-btn ofl-btn-x" title="Exporter mes clients en Excel" aria-label="Exporter mes clients en Excel" onclick="V2.pharmaClientsXlsx()">' + ICO('download', 16) + '<span>Excel</span></button>' : '',
        creer: '<button type="button" class="ofl-btn" id="of-creer" title="Créer un prospect" aria-label="Créer un prospect" onclick="V2.pharmaCreerProspect()">' + ICO('plus', 16) + '<span>Créer un prospect</span></button>'
      };
    }
    function oflFiltres() {
      var p = oflPieces();
      // 26/11/2026 — TÉLÉPHONE, planche « 11 choix », sujet 1, version 1 « Filtres repliés » (choix de Will) : la rangée ne garde que la bascule,
      // un bouton « Filtres » et « Créer un prospect » ; Commercial, Tournée, À rappeler, Tri et Excel passent dans la feuille du bas (V2.oflFeuille).
      // Le bouton dit combien de filtres de la feuille ne sont pas à leur valeur de départ (« Filtres · 2 ») : Commercial, Tournée, À rappeler.
      // Le tri n'est pas compté : il est déjà écrit en clair au-dessus de la liste (« trié par… »).
      if (oflTel) {
        var n = (commBar && !/<select[^>]*><option[^>]* selected>/.test(commBar) ? 1 : 0) + (ofl.tourn ? 1 : 0) + (ofl.rap && secteurTab === 'clients' ? 1 : 0);
        return p.bascule + '<span class="ofl-act"><button type="button" class="ofl-btn oflf-b' + (n ? ' oflf-on' : '') + '" id="oflf-b" aria-haspopup="dialog" aria-label="Filtres' + (n ? ' : ' + n + ' en cours' : '') + '" onclick="V2.oflFeuille(this)">' +
          fbIc('filtres', 16) + '<span>Filtres' + (n ? ' · ' + n : '') + '</span></button>' + p.creer + '</span>';
      }
      // 26/11/2026 (Will, planche ordinateur B14, version 2) : le menu « Tri » est retiré à l'ordinateur (les titres de colonnes trient déjà, au-dessus de 640 px,
      // là où .ofl-ent s'affiche) ; il reste dans le code pour le téléphone (feuille « Filtres ») et pour les écrans de 640 px et moins, où il n'y a pas de titres.
      return p.bascule + commBar + oflTournSelect() + p.rap + oflTriSelect().replace('class="ofl-sel"', 'class="ofl-sel ofl-tri-bureau"') + '<span class="ofl-act">' + p.excel + p.creer + '</span>';
    }
    // Le contenu de la feuille « Filtres » du téléphone : les mêmes commandes, avec les mêmes fonctions, puis Excel et « Voir les N officines » (N = le compte de la liste).
    function oflfHtml() {
      var p = oflPieces(), pr = oflMot === 'prospect';
      var voir = oflNb == null ? 'Voir la liste' : !oflNb ? (pr ? 'Aucun prospect' : 'Aucune officine') : oflNb === 1 ? (pr ? 'Voir le prospect' : 'Voir l’officine') : 'Voir les ' + V2.fmtNum(oflNb) + ' ' + oflMot + 's';
      return commBar + '<div class="oflf-l">' + oflTournSelect() + p.rap + '</div>' + p.rap0 + oflTriSelect() +
        '<div class="oflf-fin">' + p.excel.replace('onclick="V2.pharmaClientsXlsx()"', 'onclick="V2.fbFerme();V2.pharmaClientsXlsx()"') +   // la feuille se ferme avant l'export (comme V2.fbPdf), sinon son message reste dessous
        '<button type="button" class="oflf-voir" onclick="V2.fbFerme()">' + voir + '</button></div>';
    }
    // En-tête du tableau : l'explication de chaque chiffre (période, estimation) est écrite ICI, une seule fois.
    function oflEntete() {
      var pros = secteurTab === 'prospects', perV = cl1PerV(), perM = oflPerMarge();
      var th = function (k, lib, sous, cls, off) {
        var cur = ofl.tri === k, fl = cur ? '<svg class="ofl-fl" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (ofl.sens > 0 ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6') + '"/></svg>' : '';
        return '<span class="ofl-th ' + cls + '" role="columnheader"' + (cur ? ' aria-sort="' + (ofl.sens > 0 ? 'ascending' : 'descending') + '"' : '') + '>' +
          '<button type="button"' + (off ? ' disabled' : ' onclick="V2.oflTrier(\'' + k + '\')"') + '><span class="ofl-th-l">' + lib + fl + '</span>' + (sous ? '<small>' + sous + '</small>' : '') + '</button></span>';
      };
      if (pros) return th('nom', 'Nom', 'titulaire · ville, code postal', 'ofl-th-nom') + th('tourn', 'Tournée', '', 'ofl-th-t') + '<span class="ofl-th ofl-th-rap" role="columnheader"><span class="ofl-th-l">Statut</span></span>';
      var nmOk = V2.notreMarge && V2.notreMarge.dispo();
      if (oflVuePh()) return th('nom', 'Nom', 'titulaire · ville, code postal', 'ofl-th-nom') + th('tourn', 'Tournée', '', 'ofl-th-t') +
        th('ca', 'Chiffre d’affaires', perV, 'ofl-th-ca') + th('marge', 'Marge du pharmacien', perV, 'ofl-th-mg');   // 03/12/2026 — v5
      // 26/11/2026 (Will, planche ordinateur B5) : en vue pharmacien, la colonne « Notre marge Intégral » n'est plus un bouton (on ne trie pas sur une colonne masquée).
      return th('nom', 'Nom', 'titulaire · ville, code postal', 'ofl-th-nom') + th('tourn', 'Tournée', '', 'ofl-th-t') +
        th('ca', 'Chiffre d’affaires', perV, 'ofl-th-ca') +
        (nmOk ? th('nm', 'Notre marge Intégral', 'estimation · ' + perM, 'ofl-th-nm', oflVuePh()) : '') +
        th('marge', 'Marge du pharmacien', perV, 'ofl-th-mg') +
        th('rap', 'À rappeler', 'achats en baisse sur 3 mois', 'ofl-th-rap', oflVuePh());
    }
    // Rappel unique pour le téléphone, où il n'y a pas d'en-tête de colonnes.
    function oflLegende() {
      if (secteurTab !== 'clients') return '';
      var nmOk = V2.notreMarge && V2.notreMarge.dispo() && !oflVuePh();
      return '<p class="ofl-leg">Chiffre d’affaires ' + cl1PerV() + (nmOk ? ' · marge : notre marge Intégral, estimation ' + oflPerMarge() : '') + '</p>';
    }
    if (m1) {
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-wrap v2-u ofl" id="ofl">' +
          '<h1 class="ofl-h1">Mes officines</h1>' + rech.replace('of-recherche', 'ofl-rech') +
          '<div class="ofl-filtres" id="ofl-filtres">' + oflFiltres() + '</div>' +
          '<div class="ofl-tab' + (secteurTab === 'prospects' ? ' ofl-pros' : (oflVuePh() ? ' ofl-v5' : '')) + (V2.notreMarge && V2.notreMarge.dispo() ? '' : ' ofl-sansnm') + '" id="ofl-tab">' +
            '<p class="ofl-n" id="v2-pharma-n" aria-live="polite">' + nAff + '</p>' + oflLegende() +
            '<div class="ofl-grille" role="table" aria-label="Officines"><div class="ofl-ent" id="ofl-ent" role="row">' + oflEntete() + '</div>' +
              '<div class="ofl-body" id="v2-pharma-card" role="rowgroup">' + corps + '</div></div>' +
          '</div>' + (secteurTab === 'clients' && !isOpso() ? '<i class="tir-hote" data-tir="clients" hidden></i>' : '') +
        '</div>';
      if (secteurTab === 'clients' && !isOpso()) oflTiroir();
    } else {
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-wrap v2-u">' +
          teteOfficines('Les officines de votre secteur et leurs opportunités.', '') +
          counterHtml +
          '<div class="of-bar">' + commBar + opsoFilterBar + '</div>' +
          rech +
          '<p class="of-n" id="v2-pharma-n" aria-live="polite">' + nAff + '</p>' +
          '<div class="v2-card" id="v2-pharma-card">' + corps + '</div>' +
        '</div>';
    }

    // Recherche live : on ne re-render QUE la liste pour préserver le focus
    var inp = document.getElementById('v2-pharma-search');
    if (inp) {
      inp.addEventListener('input', function () {
        searchQuery = inp.value;
        var card = document.getElementById('v2-pharma-card');
        if (!card) return;
        card.innerHTML = listBody();
        var n = document.getElementById('v2-pharma-n'); if (n) n.innerHTML = nAff;
      });
    }
    // 19/10/2026 — redessin de la carte seule (comme la recherche), appelé par V2.pharmaOfPlus
    ofRedessine = function () {
      var card = document.getElementById('v2-pharma-card');
      if (!card) return;
      card.innerHTML = listBody();
      var n = document.getElementById('v2-pharma-n'); if (n) n.innerHTML = nAff;
    };
    // Filtres, en-tête et liste redessinés ensemble (la recherche, elle, n'est jamais touchée : son focus reste).
    oflMaj = function () {
      var f = document.getElementById('ofl-filtres'), e = document.getElementById('ofl-ent');
      if (f) f.innerHTML = oflFiltres();
      if (e) e.innerHTML = oflEntete();
      ofRedessine();
      oflfMaj();
    };
    // 26/11/2026 — téléphone : la feuille « Filtres » lit ses commandes ici ; si elle est ouverte pendant un nouveau dessin (changement de commercial), elle se met à jour.
    oflfCorps = oflTel ? oflfHtml : null;
    oflfMaj();
  }

  // ─────────────────────────────────────────────────────────────
  // VUE B — Fiche opportunités d'une pharma
  // ─────────────────────────────────────────────────────────────
  function stat(label, value, color) {
    return '<div class="v2-pharma-stat" style="--sc:' + color + '">' +
      '<div class="v2-pharma-stat-l">' + label + '</div>' +
      '<div class="v2-pharma-stat-v mono">' + value + '</div></div>';
  }

  // En-tête de section unifié — réutilise le composant partagé v2.css (.v2-section-head
  // + .v2-sh-t / .v2-sh-s / .v2-sh-end) au lieu des 5 blocs flex inline recopiés.
  // toggleKey/open → section repliable (Top 5, Best-sellers IP repliés par défaut).
  function sectionHead(title, desc, toggleKey, open) {
    var tog = toggleKey != null;
    return '<div class="v2-section-head' + (tog ? ' ph-sh-toggle' : '') + '"' +
      (tog ? ' data-sec="' + esc(toggleKey) + '" onclick="V2.pharmaToggleSection(\'' + toggleKey + '\')"' : '') + '>' +
      '<h2 class="v2-sh-t">' + esc(title) + '</h2>' +
      (desc ? '<span class="v2-sh-s">' + esc(desc) + '</span>' : '') +
      (tog ? '<span class="v2-sh-end v2-section-chev' + (open ? ' open' : '') + '">' + ICO('chev', 16) + '</span>' : '') +
      '</div>';
  }

  function renderCatCard(o, idx) {
    var c = o.cat;
    var key = c.key;
    // par défaut : première catégorie ouverte, le reste replié
    var isCollapsed = (key in collapsed) ? collapsed[key] : (idx !== 0);
    var hasRows = o.rows.length > 0;

    var head =
      '<div class="v2-cat-head" onclick="V2.pharmaToggleCat(\'' + key + '\')">' +
        '<span class="v2-cat-accent" style="background:' + c.color + '"></span>' +
        '<div class="v2-cat-titles">' +
          '<div class="v2-cat-t">' + c.label +
            (c.sub ? '<span class="v2-cat-sub">' + c.sub + '</span>' : '') + '</div>' +
          '<div class="v2-cat-meta mono">' + o.oppCount + ' opp · ' + V2.fmtNum(o.totalQte) + ' u marché</div>' +
        '</div>' +
        '<span class="v2-cat-chev' + (isCollapsed ? '' : ' open') + '">' + ICO('chev', 18) + '</span>' +
      '</div>';

    if (isCollapsed) return '<div class="v2-card v2-cat">' + head + '</div>';

    var body;
    if (!hasRows) {
      body = '<div class="v2-cat-empty">Aucune opportunité — cette officine couvre déjà cette catégorie.</div>';
    } else {
      var trs = o.rows.map(function (r, i) {
        var on = !!(selCips && selCips.has(r.cip));
        var addBtn = '<button type="button" class="opp-add' + (on ? ' on' : '') + '" data-cip="' +
          V2.esc(r.cip) + '" onclick="V2.pharmaToggleSel(this)" aria-label="Ajouter au PDF RDV">' +
          ICO(on ? 'check' : 'plus', 15) + '</button>';
        return '<tr>' +
          '<td class="num" style="color:var(--muted-2);width:34px;text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums">' + (i + 1) + '</td>' +
          '<td><span class="v2-cat-prod">' + V2.esc(r.designation) + '</span></td>' +
          '<td class="mono" style="color:var(--muted);font-size:12px">' + V2.esc(r.cip) + '</td>' +
          '<td class="num">' + (r.prix_ip != null && r.prix_ip > 0 ? V2.fmtEur(r.prix_ip) + (r.offre ? ' <span class="ph-offre">offre</span>' : '') : '—') + '</td>' +
          '<td class="num" style="font-weight:700">' + V2.fmtNum(r.marketQte) + '</td>' +
          '<td class="num">' + (r.ops ? V2.fmtNum(r.ops) : '·') + '</td>' +
          '<td class="num">' + (r.cpr ? V2.fmtNum(r.cpr) : '·') + '</td>' +
          '<td class="num">' + (r.hp ? V2.fmtNum(r.hp) : '·') + '</td>' +
          '<td style="width:46px;text-align:center">' + addBtn + '</td>' +
          '</tr>';
      }).join('');
      body = '<div class="v2-cat-table-wrap ph-opp-tbl"><table class="v2-table">' +
        '<thead><tr>' +
          '<th class="num">#</th><th>Produit</th><th>CIP</th>' +
          '<th class="num">Prix IP</th><th class="num">Vol. marché</th>' +
          '<th class="num">OPS</th><th class="num">CPR</th><th class="num">HP</th>' +
          '<th></th>' +
        '</tr></thead><tbody>' + trs + '</tbody></table></div>';
    }

    return '<div class="v2-card v2-cat open">' + head + body + '</div>';
  }

  // ── CA par mois (officine) ────────────────────
  var MN_SHORT = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function monthlyCA(sales) {
    var by = {};
    sales.forEach(function (s) {
      if (!s.month || !s.year) return;
      var k = s.year * 12 + (s.month - 1);
      if (!by[k]) by[k] = { k: k, year: s.year, month: s.month, ca: 0 };
      by[k].ca += s.mntNetHt || 0;
    });
    return Object.keys(by).map(function (k) { return by[k]; })
      .sort(function (a, b) { return a.k - b.k; });
  }

  // ── Ce que l'officine commande déjà, ventilé par tranche/catégorie ──
  function ownedByCat(sales) {
    var bIdx = benchIndex();
    var buckets = {};
    CATS.forEach(function (c) { buckets[c.key] = { ca: 0, qte: 0, mdl: 0, refs: new Set() }; });
    var other = { ca: 0, qte: 0, refs: new Set() };
    sales.forEach(function (s) {
      var cip = String(s.artCode || '');
      var b = cip ? bIdx.get(cip) : null;
      var cat = classify(b, cip);
      var bk = (cat && buckets[cat]) ? buckets[cat] : other;
      bk.ca += s.mntNetHt || 0;
      bk.qte += s.qte || 0;
      if (cip.length >= 7) bk.refs.add(cip);
      if (cat && buckets[cat]) buckets[cat].mdl += margeNetteLigne(s);
    });
    return { buckets: buckets, other: other };
  }

  // ── Top N produits commandés (en valeur/CA) par catégorie ──
  function ownedTopByCat(sales, n) {
    var bIdx = benchIndex();
    var byCat = {}; CATS.forEach(function (c) { byCat[c.key] = {}; });
    sales.forEach(function (s) {
      var cip = String(s.artCode || ''); if (cip.length < 7) return;
      var b = bIdx.get(cip); var cat = classify(b, cip);
      if (!cat || !byCat[cat]) return;
      var m = byCat[cat], e = m[cip];
      if (!e) { e = m[cip] = { cip: cip, designation: (b && b.designation) || s.artDesignation || cip, ca: 0, qte: 0 }; }
      e.ca += s.mntNetHt || 0;
      e.qte += s.qte || 0;
    });
    return CATS.map(function (c) {
      var arr = Object.keys(byCat[c.key]).map(function (k) { return byCat[c.key][k]; })
        .sort(function (a, b) { return b.ca - a.ca; });
      return { cat: c, rows: arr.slice(0, n || 5), total: arr.length };
    }).filter(function (o) { return o.rows.length; });
  }

  // ── Rangée d'actions natives (44px) sous le nom : appeler / mailer / itinéraire ──
  // Friction terrain n°1 levée : un commercial debout en pharmacie appelle/route d'un pouce.
  // Chaque lien n'apparaît que si la donnée existe au modèle (tel/email/ville/cp).
  // Glyphes inline (stroke 1.7, bouts arrondis = même grammaire que v2-icons.js).
  function actIco(d) {
    return '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
      'stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
  }
  var ACT_GLYPH = {
    phone: '<path d="M6.5 3.5h3l1.4 4-2 1.3a11 11 0 0 0 5.3 5.3l1.3-2 4 1.4v3a2 2 0 0 1-2.2 2A15.5 15.5 0 0 1 4.5 5.7 2 2 0 0 1 6.5 3.5z"/>',
    mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7 7.5 5.5L19.5 7"/>',
    map: '<path d="M12 21s6.5-5.4 6.5-10.5a6.5 6.5 0 0 0-13 0C5.5 15.6 12 21 12 21z"/><circle cx="12" cy="10.5" r="2.4"/>'
  };
  function contactActions(p) {
    var tel = (p.tel == null ? '' : String(p.tel)).trim();
    var email = (p.email == null ? '' : String(p.email)).trim();
    var locParts = [p.name, p.adresse, p.cp, p.ville].filter(function (x) { return x; });
    var loc = locParts.join(' ').trim();
    var links = [];
    if (tel) {
      links.push('<a class="v2-btn v2-btn-ghost ph-act-link" href="tel:' + esc(tel.replace(/[^+0-9]/g, '')) +
        '">' + actIco(ACT_GLYPH.phone) + 'Appeler</a>');
    }
    if (email) {
      links.push('<a class="v2-btn v2-btn-ghost ph-act-link" href="mailto:' + esc(email) +
        '">' + actIco(ACT_GLYPH.mail) + 'E-mail</a>');
    }
    if (loc) {
      links.push('<a class="v2-btn v2-btn-ghost ph-act-link" href="https://www.google.com/maps/search/?api=1&query=' +
        encodeURIComponent(loc) + '" target="_blank" rel="noopener">' + actIco(ACT_GLYPH.map) + 'Itinéraire</a>');
    }
    if (!links.length) return '';
    return '<div class="ph-contact-row">' + links.join('') + '</div>';
  }

  // Fiche prospect créée à la main (introuvable en base) : id « px_… ».
  var _newProspectSeed = null;
  V2.createProspect = function (name) {
    var id = 'px_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    _newProspectSeed = { id: id, nom: name || '' };
    V2.go('pharma', id);
  };
  // 05/10/2026 — bouton « Créer un prospect » de l'écran Officines : au retour, la liste s'ouvre sur les prospects.
  V2.pharmaCreerProspect = function () { secteurTab = 'prospects'; V2.createProspect(''); };
  function renderCreatedProspect(root, pid) {
    var seed = (_newProspectSeed && _newProspectSeed.id === pid) ? { nom: _newProspectSeed.nom } : {};
    // 16/10/2026 — la saisie de l'équipe (tout vit dans le scope `client` pour ces fiches) est lue une fois, gardée en mémoire, puis la fiche se redessine
    if (_coordSaisie[pid] === undefined && V2.profil && V2.profil.charger) {
      _coordSaisie[pid] = null;
      V2.profil.charger('client', pid).then(function (d) {
        _coordSaisie[pid] = d || {};
        if (V2.route && String(V2.route.param) === String(pid)) V2.render();
      }).catch(function () { _coordSaisie[pid] = {}; });
    }
    var sa = _coordSaisie[pid] || {}, sv = function (k) { return String(sa[k] == null ? '' : sa[k]).trim(); };
    var nomA = sv('nom') || seed.nom || '', cpA = cpDe({ cp: sv('cp') });
    var fe = feMarkup({ kind: 'cree', pid: pid, v: {
      nom: nomA, titulaire: sv('titulaire'), groupement: sv('groupement'), adresse: sv('adresse'), cp: sv('cp'), ville: sv('ville'), tel: sv('tel'), portable: sv('portable'),
      fax: sv('fax'), email: sv('email'), interlocuteur: sv('interlocuteur'), siren: sv('siren'), relance_date: sv('relance_date')
    } });
    var kvC = feKv('Ville', esc([cpA, sv('ville')].filter(function (x) { return x; }).join(' '))) + feKv('Adresse', sv('adresse') ? esc(sv('adresse')) : '') + feKv('Titulaire', esc(sv('titulaire'))) +
      (sv('interlocuteur') ? feKv('Interlocuteur', esc(sv('interlocuteur'))) : '') + feKv('Groupement', esc(sv('groupement'))) +
      feKv('Téléphone', sv('tel') ? esc(sv('tel')) : '') + (sv('portable') ? feKv('Portable', esc(sv('portable'))) : '') + feKv('E-mail', sv('email') ? esc(sv('email')) : '');
    var notesC = (V2.rdvPrepa ? V2.rdvPrepa.section(pid) : '') + (V2.notes ? V2.notes.section('client', pid) : '');
    root.innerHTML = V2.topbar({ back: true, backTo: 'pharma', backLabel: 'Officines' }) +
      '<div class="v2-wrap v2-prospect pha-wrap fdr-on">' + fdrProspect({
        eye: 'Prospect créé à la main', nom: nomA || 'Nouvelle fiche prospect', tel: sv('tel'), mail: sv('email'), notes: notesC, notesA: 1,
        sous: [titLisible(sv('titulaire')), V2.officineSous('', sv('ville'), cpA), sv('groupement')],   // 26/11/2026 — titulaire, puis ville et code postal
        ch: [
          ['Coordonnées et informations', 'Coordonnées', fdrProInfos(kvC, fe.panneau + (V2.profil ? V2.profil.newProspectSection(pid, seed) + V2.profil.section('client', pid) : ''), !nomA),
            'Chaque champ est enregistré dès que vous le quittez et partagé avec l’équipe ; la fiche se retrouve dans Officines, onglet Prospects.'],
          ['Actions', 'Actions', '<div class="fdr-bloc fdr-act"><div class="fdr-pro-acts">' + txProspectBtn(pid) +
            '<button type="button" class="v2-btn v2-btn-ghost" id="of-archiver" onclick="V2.pharmaArchiverProspect(\'' + esc(String(pid).replace(/[^0-9A-Za-z_-]/g, '')) + '\')" title="La fiche sort des listes, rien n\'est effacé">Archiver cette fiche</button></div></div>']
        ] }) +
      '</div>';
    if (V2.profil) V2.profil.hydrate();
    if (V2.notes) V2.notes.hydrate();
    if (V2.rdvPrepa) V2.rdvPrepa.hydrate();
    V2.pharmaFiche.apres(pid);
    fdrInit(root);
    // Fiche déjà remplie : son nom en titre, pas « Nouvelle fiche prospect ».
    if (V2.profil && V2.profil.charger) V2.profil.charger('client', pid).then(function (d) {
      if (!V2.route || String(V2.route.param) !== String(pid)) return;
      var b = root.querySelector('#of-archiver');
      if (b && d.archive) b.textContent = 'Rétablir cette fiche';
      if (!d.nom) return;
      var n = root.querySelector('#fdr-haut .pha-name'), a = root.querySelector('.v2-prospect-a');
      if (n) n.textContent = d.nom;
      if (a) a.textContent = [cpDe(d), d.ville].filter(function (x) { return x; }).join(' ') || 'Fiche créée à la main';
    });
  }
  // 05/10/2026 — demande de Will : archiver une fiche prospect créée à la main (erreur, doublon).
  // Rien n'est effacé : `archive` la sort de la liste et de la recherche générale, le même bouton la rétablit.
  V2.pharmaArchiverProspect = function (pid) {
    if (!/^px_[A-Za-z0-9_-]+$/.test(String(pid)) || !V2.profil || !V2.profil.charger || !V2.profil.poser) return;
    V2.profil.charger('client', pid).then(function (d) {
      var arch = !d.archive;
      if (arch && !window.confirm('Archiver la fiche ' + (d.nom || 'de ce prospect') + ' ?\n\nElle sort de la liste des prospects et de la recherche, pour toute l\'équipe. Rien n\'est effacé : elle peut être rétablie.')) return;
      return V2.profil.poser('client', pid, 'archive', arch).then(function () {
        // L'enregistrement part en tâche de fond : les listes déjà chargées sont mises à jour tout de suite.
        _crees.forEach(function (o) { if (String(o.sid) === String(pid)) { if (arch) o.data.archive = true; else delete o.data.archive; } });
        _creesAt = arch ? Date.now() : 0;
        if (arch && V2._newph) V2._newph = V2._newph.filter(function (o) { return String(o.sid) !== String(pid); });
        if (V2.toast) V2.toast(arch ? 'Fiche archivée' : 'Fiche rétablie');
        if (arch) { secteurTab = 'prospects'; voirArchives = false; V2.go('pharma'); } else V2.render();
      });
    }).catch(function () {});
  };
  // 21/09/2026 — demande de Will : on transmet aussi des documents depuis une fiche prospect.
  function txProspectBtn(pid) {
    return '<button class="v2-btn v2-btn-ghost" onclick="V2.pharmaTransmettre(\'' + esc(String(pid)) + '\')" title="catalogues, documents de l\'équipe — en pièces jointes">' +
      (V2.ICO ? V2.ICO('fiche', 15, 2) : '') + 'Choisir quoi lui transmettre</button>' +
      (V2.todo ? '<button class="v2-btn v2-btn-ghost" onclick="V2.todo.menu(\'' + esc(String(pid).replace(/[^0-9A-Za-z_-]/g, '')) + '\')" title="demande de rendez-vous, suite de rendez-vous, ouverture de compte…">' +
        (window.ICO ? window.ICO('check', 15, 2) : '') + 'Ajouter une tâche</button>' : '');   // 26/11/2026 — sujet 16 : le même nom partout
  }

  // Officine trouvée dans la base nationale (prospect / non-cliente) par son id.
  function pharmaFrById(pid) {
    var D = window.PHARMA_FR; if (!D || !D.p) return null;
    for (var i = 0; i < D.p.length; i++) if (String(D.p[i][13]) === String(pid)) return D.p[i];
    return null;
  }
  // Fiche d'une officine NON cliente (prospect) : coordonnées + infos + notes éditables,
  // sauvegardées comme pour un futur client (Supabase, même id que la carte).
  // ── Nom d'officine corrigé à la main (bouton Valider) — appliqué partout via V2.nameOvr ──
  function nameOf(pid, orig) { return (V2.nameOvr && V2.nameOvr[String(pid)]) || orig || ''; }
  function nameEditor(pid, currentName) {
    var idp = 'nm-' + String(pid).replace(/[^a-zA-Z0-9]/g, '');
    return '<div class="phf-nmedit"><span class="phf-nmedit-l">Corriger le nom de la pharmacie</span>' +
      '<div class="phf-nmedit-row"><input id="' + idp + '" class="phf-nmedit-in" type="text" value="' + esc(currentName || '') + '" placeholder="Nom de la pharmacie"></input>' +
      '<button class="phf-nmedit-btn" onclick="V2.saveOfficineName(\'' + esc(String(pid)) + '\',\'' + idp + '\')">Valider</button></div></div>';
  }
  V2.saveOfficineName = function (pid, inputId) {
    var el = document.getElementById(inputId); if (!el) return;
    if (!V2.user) { if (V2.toast) V2.toast('Connecte-toi pour modifier le nom'); return; }
    var val = (el.value || '').trim();
    V2.nameOvr = V2.nameOvr || {};
    if (val) V2.nameOvr[String(pid)] = val; else delete V2.nameOvr[String(pid)];
    var ph = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    feMemoire(String(pid), ph, 'name', 6, val);
    if (V2.profil && V2.profil.saveOverride) V2.profil.saveOverride(pid, { nom: val });
    if (V2.toast) V2.toast(val ? 'Nom mis à jour ✓' : 'Nom réinitialisé');
    V2.render();
  };

  // ── Titulaire(s) de l'officine (affiché + corrigeable) — via V2.titOvr, sinon base nationale ──
  function titulaireOf(pid, orig) { return (V2.titOvr && V2.titOvr[String(pid)]) || orig || ''; }
  function clientTitulaire(pid) {   // titulaire connu (override, sinon base clients, sinon PHARMA_FR p[10])
    var base = '';
    var ca = ((window.CLIENTS_ACTIFS || {}).d || {})[String(pid)];
    if (ca && ca[3]) base = ca[3];
    if (!base && window.PHARMA_FR) { var pt = pharmaFrById(pid); if (pt && pt[10]) base = pt[10]; }
    return titulaireOf(pid, base);
  }
  // 26/11/2026 — Will : « souvent on connaît une pharmacie par son nom sur Google Maps, pas tout le temps le nom du titulaire » :
  // partout où une officine est nommée, son NOM, puis son TITULAIRE, puis sa VILLE et son CODE POSTAL.
  // L'annuaire national écrit « DUPONT Marie (Madame) » : la civilité passe devant, abrégée, comme dans la base clients
  // (« Mme Marie DUPONT ») ; une mention qui n'est pas une civilité (« Sans appellation ») est retirée.
  var CIVILITE = { 'madame': 'Mme', 'monsieur': 'M.', 'mademoiselle': 'Mlle', 'mr et mme': 'M. et Mme', 'mesdames': 'Mmes', 'messieurs': 'MM.', 'mesdemoiselles': 'Mlles' };
  function titLisible(t) {
    return String(t || '').split('/').map(function (s) {
      var civ = '';
      s = s.replace(/\(([^)]*)\)/g, function (m, x) { if (!civ) civ = CIVILITE[x.trim().toLowerCase()] || ''; return ' '; }).replace(/\s+/g, ' ').trim();
      return s ? (civ ? civ + ' ' : '') + s : '';
    }).filter(Boolean).join(' / ');
  }
  // Ligne de l'annuaire national par code, sans parcourir les 19 700 lignes à chaque ligne de liste (index refait si l'annuaire change).
  var _frIdx = null;
  function frLigne(pid) {
    var D = window.PHARMA_FR; if (!D || !D.p) return null;
    if (!_frIdx || _frIdx.p !== D.p || _frIdx.n !== D.p.length) {
      var m = {}; for (var i = 0; i < D.p.length; i++) { var k = D.p[i][13]; if (k != null && !m[k]) m[k] = D.p[i]; }
      _frIdx = { p: D.p, n: D.p.length, m: m };
    }
    return _frIdx.m[String(pid)] || null;
  }
  // Titulaire affichable d'une officine : correction de l'équipe, sinon base clients, sinon `repli` (prospect), sinon annuaire.
  V2.titulaireDe = function (pid, repli) {
    var ca = ((window.CLIENTS_ACTIFS || {}).d || {})[String(pid)], t = (ca && ca[3]) || repli || '';
    if (!t && !(V2.titOvr && V2.titOvr[String(pid)])) { var r = frLigne(pid); t = (r && r[10]) || ''; }
    return titLisible(titulaireOf(pid, t));
  };
  V2.titulaireLisible = titLisible;
  // Ce qui suit le nom : « Mme Marie DUPONT · ANGERS 49000 » (titulaire, puis ville et code postal). Texte brut, à échapper.
  V2.officineSous = function (tit, ville, cp) {
    var c = String(cp == null ? '' : cp).trim(); if (/^\d{4}$/.test(c)) c = '0' + c;
    var lieu = [String(ville || '').trim(), c].filter(Boolean).join(' ');
    return [String(tit || '').trim(), lieu].filter(Boolean).join(' · ');
  };
  function titEditor(pid, currentTit) {
    var idp = 'tit-' + String(pid).replace(/[^a-zA-Z0-9]/g, '');
    return '<div class="phf-nmedit"><span class="phf-nmedit-l">Titulaire(s) de la pharmacie</span>' +
      '<div class="phf-nmedit-row"><input id="' + idp + '" class="phf-nmedit-in" type="text" value="' + esc(currentTit || '') + '" placeholder="Nom du/des titulaire(s)"></input>' +
      '<button class="phf-nmedit-btn" onclick="V2.saveOfficineTit(\'' + esc(String(pid)) + '\',\'' + idp + '\')">Valider</button></div></div>';
  }
  V2.saveOfficineTit = function (pid, inputId) {
    var el = document.getElementById(inputId); if (!el) return;
    if (!V2.user) { if (V2.toast) V2.toast('Connecte-toi pour modifier le titulaire'); return; }
    var val = (el.value || '').trim();
    V2.titOvr = V2.titOvr || {};
    if (val) V2.titOvr[String(pid)] = val; else delete V2.titOvr[String(pid)];
    feMemoire(String(pid), null, null, 10, val);
    if (V2.profil && V2.profil.saveOverride) V2.profil.saveOverride(pid, { titulaire: val });
    if (V2.toast) V2.toast(val ? 'Titulaire mis à jour ✓' : 'Titulaire réinitialisé');
    V2.render();
  };

  // ══ 16/10/2026 — « Modifier » depuis la barre de gauche : UN composant pour la fiche cliente, le prospect de la base
  // nationale et le prospect créé à la main (demande de Will : « tout modifier et actualiser les infos dans la barre de gauche »).
  // Le crayon de la carte bleue ouvre un panneau juste sous elle. Au clic sur « Enregistrer », seuls les champs RÉELLEMENT
  // changés sont écrits (sinon une donnée importée deviendrait une « saisie de l'équipe », qui fait foi et n'est jamais écrasée
  // par un import). Un champ vidé supprime la saisie : la valeur de la base revient. Les valeurs sont posées en mémoire AVANT
  // le nouvel affichage : on ne dépend d'aucune relecture de la base.
  // Où chaque champ vit (les mêmes endroits que les anciens formulaires, pour que tous les écrans restent d'accord) :
  //   nom / titulaire / groupement  → correction « override » + V2.nameOvr / V2.titOvr / GRP_OVR  (fiche cliente et prospect de la base)
  //   le reste                       → saisie de l'équipe, scope `client` (en UNE écriture : V2.profil.poserPlusieurs)
  //   prospect de la base : titulaire et groupement vont AUSSI dans le scope `client` (c'est là que le formulaire du bas les lit)
  //   prospect créé à la main (px_…) : tout dans le scope `client`, pas de correction.
  var FE_GROUPES = [
    ['Identité', [['nom', 'Nom de la pharmacie', 'text'], ['titulaire', 'Titulaire(s)', 'text'], ['groupement', 'Groupement', 'grp']]],
    ['Coordonnées', [['adresse', 'Adresse', 'text'], ['cp', 'Code postal', 'text'], ['ville', 'Ville', 'text'], ['tel', 'Téléphone', 'tel'], ['portable', 'Portable', 'tel'], ['fax', 'Fax', 'tel'], ['email', 'E-mail', 'email']]],
    ['Contact et société', [['interlocuteur', 'Interlocuteur', 'text'], ['siren', 'SIREN', 'text']]],
    ['Suivi', [['relance_date', 'Prochaine relance', 'date']]]
  ];
  // 16/10/2026 — pose une correction (v) ou la retire (v vide) dans la mémoire que lisent les listes : V2.pharmacies (copie de
  // WML_OFFICINES, déjà corrigée au démarrage : la valeur de la base se relit donc dans WML_OFFICINES) et la base nationale
  // (V2.pfPoser note la valeur d'origine avant de la changer). Vider un champ remet la valeur de la base aussitôt, sans rechargement.
  var _phBase = {};   // pid -> { champ: valeur de la base } pour V2.pharmacies
  function feMemoire(pid, ph, champ, col, v) {
    if (ph && champ) {
      var b = _phBase[pid] || (_phBase[pid] = {});
      if (!b.hasOwnProperty(champ)) { var w = (window.WML_OFFICINES || []).find(function (o) { return String(o.id) === String(pid); }); b[champ] = w ? w[champ] : ph[champ];
        if (champ === 'groupement' && window.GRP_DEPART && window.GRP_DEPART[String(pid).replace(/[^0-9]/g, '')]) b[champ] = window.GRP_DEPART[String(pid).replace(/[^0-9]/g, '')];
        else if (champ === 'groupement' && window.GRP_RETIREES && window.GRP_RETIREES[String(pid).replace(/[^0-9]/g, '')]) b[champ] = window.GRP_RETIREES[String(pid).replace(/[^0-9]/g, '')]; }   // 27/11/2026 : retirée de la liste officielle (Bouchemaine)
      ph[champ] = v || b[champ];
    }
    if (col != null && window.PHARMA_FR && V2.pfPoser) V2.pfPoser(pharmaFrById(pid), col, v);
  }
  var _feCtx = {};     // pid -> { kind, v } : ce que la fiche affichait au dernier rendu (sert à ne garder que ce qui a changé)
  var _feEtat = {};    // pid -> { vals, foc } : panneau ouvert, avec ce qui a été tapé (un rendu déclenché pendant la saisie ne le perd pas)
  function feNomsGroupements(courant) {
    var set = {};
    (V2.pharmacies || []).forEach(function (p) { var g = String(p.groupement || '').trim(); if (g && g !== '—') set[g] = 1; });
    var D = window.PHARMA_FR; if (D && D.grp) D.grp.forEach(function (g) { g = String(g || '').trim(); if (g && g !== '—') set[g] = 1; });
    if (courant) set[courant] = 1;
    return Object.keys(set).sort(function (x, y) { return x.localeCompare(y, 'fr'); });
  }
  // Une ligne « libellé / valeur » de la carte bleue (valeur absente : « à compléter »)
  function feKv(l, v, empty) { return '<span>' + l + '</span><span' + (v ? '' : ' class="pha-empty"') + '>' + (v ? v : (empty || 'à compléter')) + '</span>'; }
  // ctx = { kind: 'client' | 'prospect' | 'cree', pid, v: { champ: valeur affichée } }  →  { bouton, panneau }
  function feMarkup(ctx) {
    var pid = String(ctx.pid), v = ctx.v || {};
    _feCtx[pid] = { kind: ctx.kind, v: v };
    var champ = function (f) {
      var k = f[0], val = String(v[k] == null ? '' : v[k]), id = 'pha-fe-' + k;
      var ctrl = f[2] === 'grp'
        ? '<select id="' + id + '" data-fe="' + k + '" data-orig="' + esc(val) + '" onchange="V2.pharmaFiche.grp(this)"><option value="">—</option>' +
            feNomsGroupements(val).map(function (g) { return '<option' + (g === val ? ' selected' : '') + '>' + esc(g) + '</option>'; }).join('') +
            '<option value="__add__">➕ préciser…</option></select>'
        : '<input id="' + id + '" type="' + f[2] + '" data-fe="' + k + '" data-orig="' + esc(val) + '" value="' + esc(val) + '" autocomplete="off" placeholder="—">';
      return '<div class="pha-fe-f pha-fe-f-' + k + '"><label for="' + id + '">' + esc(f[1]) + '</label>' + ctrl + '</div>';
    };
    var groupes = FE_GROUPES.map(function (g) {
      var champs = g[1], h = '';
      for (var i = 0; i < champs.length; i++) {
        if (champs[i][0] === 'cp') { h += '<div class="pha-fe-duo">' + champ(champs[i]) + champ(champs[i + 1]) + '</div>'; i++; }
        else h += champ(champs[i]);
      }
      return '<fieldset class="pha-fe-g"><legend>' + esc(g[0]) + '</legend>' + h + '</fieldset>';
    }).join('');
    var bouton = '<button type="button" class="pha-edit l8-interne" id="pha-edit" aria-expanded="false" aria-controls="pha-fe" title="Modifier les infos de cette officine" onclick="V2.pharmaFiche.ouvrir()">' +
      '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17z"/><path d="m14.5 7.5 3 3"/></svg>Modifier</button>';
    var panneau = '<div class="pha-fe v2-card l8-interne" id="pha-fe" data-pid="' + esc(pid) + '" hidden role="group" aria-label="Modifier les infos de l’officine" onkeydown="V2.pharmaFiche.touche(event)" oninput="V2.pharmaFiche.saisie(event)" onfocusin="V2.pharmaFiche.foc(event)">' +
      '<div class="pha-fe-t">Modifier la fiche</div>' + groupes +
      '<a class="pha-fe-lien" href="#" onclick="V2.pharmaFiche.profil();return false">Logiciel, grossistes, génériqueurs →</a>' +
      '<div class="pha-fe-btns"><button type="button" class="pha-fe-ok" onclick="V2.pharmaFiche.enregistrer()">Enregistrer</button><button type="button" class="pha-fe-no" onclick="V2.pharmaFiche.annuler()">Annuler</button></div></div>';
    return { bouton: bouton, panneau: panneau };
  }
  function feFermer() {
    var b = document.getElementById('pha-fe'), e = document.getElementById('pha-edit'), p = document.querySelector('.pha');
    if (b) { b.hidden = true; delete _feEtat[b.getAttribute('data-pid')]; }
    if (e) { e.setAttribute('aria-expanded', 'false'); }
    if (p) p.removeAttribute('data-fe');
    return e;
  }
  V2.pharmaFiche = {
    ouvrir: function (rest) {
      var b = document.getElementById('pha-fe'), e = document.getElementById('pha-edit'), p = document.querySelector('.pha'); if (!b) return;
      if (!rest && !b.hidden) { V2.pharmaFiche.annuler(); return; }   // le crayon rebascule : un deuxième clic referme
      var pid = b.getAttribute('data-pid'), et = _feEtat[pid] || (_feEtat[pid] = { vals: {}, foc: '' });
      Array.prototype.forEach.call(b.querySelectorAll('[data-fe]'), function (f) {
        var k = f.getAttribute('data-fe'), v = et.vals[k] != null ? et.vals[k] : f.getAttribute('data-orig');
        if (f.tagName === 'SELECT' && v && !Array.prototype.some.call(f.options, function (o) { return o.value === v; })) { var o = document.createElement('option'); o.textContent = o.value = v; f.insertBefore(o, f.querySelector('option[value="__add__"]')); }
        f.value = v;
      });
      b.hidden = false; if (e) e.setAttribute('aria-expanded', 'true'); if (p) p.setAttribute('data-fe', '1');
      var cible = (et.foc && document.getElementById('pha-fe-' + et.foc)) || document.getElementById('pha-fe-nom');
      if (cible && (!rest || et.foc)) { try { cible.focus({ preventScroll: true }); } catch (x) { cible.focus(); } }
      if (!rest) { try { b.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch (x) {} }
    },
    annuler: function () {
      var e = feFermer(); if (e) { try { e.focus({ preventScroll: true }); } catch (x) {} }
    },
    // Retient ce qui est tapé (champs qui diffèrent de l'affiché) pour le retrouver si la fiche est redessinée pendant la saisie
    saisie: function (ev) {
      var f = ev.target, b = document.getElementById('pha-fe'); if (!f || !b || !f.getAttribute || !f.getAttribute('data-fe')) return;
      var et = _feEtat[b.getAttribute('data-pid')]; if (!et) return;
      var k = f.getAttribute('data-fe'); if (f.value !== f.getAttribute('data-orig')) et.vals[k] = f.value; else delete et.vals[k];
    },
    foc: function (ev) {
      var f = ev.target, b = document.getElementById('pha-fe'); if (!f || !b || !f.getAttribute || !f.getAttribute('data-fe')) return;
      var et = _feEtat[b.getAttribute('data-pid')]; if (et) et.foc = f.getAttribute('data-fe');
    },
    touche: function (ev) {
      if (ev.key === 'Escape') { ev.preventDefault(); V2.pharmaFiche.annuler(); return; }
      if (ev.key === 'Enter' && ev.target && ev.target.tagName === 'INPUT') { ev.preventDefault(); V2.pharmaFiche.enregistrer(); }
    },
    // « ➕ préciser… » comme le select des anciens formulaires
    grp: function (sel) {
      if (sel.value !== '__add__') return;
      var v = (window.prompt('Nom du groupement :', '') || '').trim();
      if (!v) { sel.value = sel.getAttribute('data-orig') || ''; return; }
      var o = document.createElement('option'); o.textContent = o.value = v; sel.insertBefore(o, sel.querySelector('option[value="__add__"]')); sel.value = v;
      V2.pharmaFiche.saisie({ target: sel });
    },
    // Les réglages « Logiciel, grossistes, génériqueurs… » restent dans le Profil commercial (une seule boîte, pas deux qui se contredisent)
    profil: function () {
      var box = document.querySelector('.pha-infos .v2-profil-box[data-st="client"] [data-fk="lgo"]') || document.querySelector('.v2-profil-box [data-fk="lgo"]');
      box = box && box.closest('.v2-profil-box'); if (!box) return;
      V2.pharmaFiche.annuler();
      try { box.scrollIntoView({ block: 'start', behavior: 'auto' }); } catch (x) { box.scrollIntoView(true); }
    },
    // Après chaque rendu de fiche : si le panneau était ouvert (rendu déclenché pendant la saisie), il se rouvre avec ce qui était tapé
    apres: function (pid) {
      if (_feEtat[String(pid)] && document.getElementById('pha-fe')) V2.pharmaFiche.ouvrir(true);
    },
    enregistrer: function () {
      var b = document.getElementById('pha-fe'); if (!b) return;
      var pid = b.getAttribute('data-pid'), ctx = _feCtx[pid]; if (!ctx) return;
      var chg = {};
      Array.prototype.forEach.call(b.querySelectorAll('[data-fe]'), function (f) {
        var k = f.getAttribute('data-fe'), v = (f.value || '').trim();
        if (v === '__add__') return;
        if (v !== String(f.getAttribute('data-orig') || '').trim()) chg[k] = v;
      });
      if (!V2.user) { if (V2.toast) V2.toast('Connecte-toi pour modifier'); return; }
      if (!Object.keys(chg).length) { V2.pharmaFiche.annuler(); if (V2.toast) V2.toast('Aucun changement'); return; }
      var kind = ctx.kind, ov = {}, pro = {}, recon = false;
      var ph = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
      Object.keys(chg).forEach(function (k) {
        var v = chg[k];
        if (kind === 'cree') { pro[k] = v; return; }
        if (k === 'nom') {
          V2.nameOvr = V2.nameOvr || {};
          if (v) V2.nameOvr[pid] = v; else delete V2.nameOvr[pid];
          feMemoire(pid, ph, 'name', 6, v);
          ov.nom = v;
        } else if (k === 'titulaire') {
          V2.titOvr = V2.titOvr || {};
          if (v) V2.titOvr[pid] = v; else delete V2.titOvr[pid];
          feMemoire(pid, null, null, 10, v);
          ov.titulaire = v; if (kind === 'prospect') pro.titulaire = v;
        } else if (k === 'groupement') {
          feMemoire(pid, ph, 'groupement', null, v);
          window.GRP_OVR = window.GRP_OVR || {};
          var _gid = pid.replace(/[^0-9]/g, '');
          if (v) window.GRP_OVR[_gid] = v; else if (window.GRP_DEPART && window.GRP_DEPART[_gid]) window.GRP_OVR[_gid] = window.GRP_DEPART[_gid];
          else if (window.GRP_RETIREES && window.GRP_RETIREES[_gid]) window.GRP_OVR[_gid] = window.GRP_RETIREES[_gid]; else delete window.GRP_OVR[_gid];   // 27/11/2026 : correction effacée → retirée reste « — »
          ov.groupement = v; recon = true; if (kind === 'prospect') pro.groupement = v;
        } else if (k === 'ville' || k === 'cp') {
          // 16/10/2026 — aussi en correction (lue au démarrage pour toutes les officines) : listes, recherche et carte la reprennent
          V2.lieuOvr = V2.lieuOvr || {};
          var lo = V2.lieuOvr[pid] || (V2.lieuOvr[pid] = { ville: '', cp: '' }); lo[k] = v;
          feMemoire(pid, ph, k, k === 'ville' ? 7 : 8, v);
          ov[k] = v; pro[k] = v;
        } else pro[k] = v;
      });
      // la saisie de l'équipe est mise à jour en mémoire tout de suite : l'affichage ne dépend pas d'une relecture
      if (Object.keys(pro).length) {
        var loc = Object.assign({}, _coordSaisie[pid] || {});
        Object.keys(pro).forEach(function (k) { if (pro[k]) loc[k] = pro[k]; else delete loc[k]; });
        if (pro.hasOwnProperty('relance_date')) { if (pro.relance_date) loc.relance_par = V2.user.id; else delete loc.relance_par; }
        _coordSaisie[pid] = loc;
      }
      if (recon) {   // même repasse que chargerOverrides : l'annuaire national relit le groupement corrigé
        var D = window.PHARMA_FR;
        if (D && D.p && window.GRP_OVR && V2.reconcilePharma) { D._wmlRecon = false; try { V2.reconcilePharma(); } catch (x) {} try { if (V2.carteRecalage) V2.carteRecalage(); } catch (x) {} }
      }
      var travaux = [];
      if (Object.keys(ov).length && V2.profil && V2.profil.saveOverride) travaux.push(new Promise(function (ok) { V2.profil.saveOverride(pid, ov, ok); setTimeout(ok, 4000); }));
      var echec = false;
      if (Object.keys(pro).length && V2.profil && V2.profil.poserPlusieurs) travaux.push(V2.profil.poserPlusieurs('client', pid, pro).catch(function () { echec = true; }));
      feFermer();
      if (V2.toast) V2.toast('Fiche mise à jour');
      V2.render();
      // l'envoi terminé : les anciens formulaires du bas se relisent (leur lecture, partie avec le rendu, a pu précéder l'écriture)
      Promise.all(travaux).then(function () {
        if (!V2.route || String(V2.route.param) !== pid) return;
        if (echec) { _coordSaisie[pid] = undefined; V2.render(); return; }   // rien n'est parti : on ne laisse pas croire le contraire
        Array.prototype.forEach.call(document.querySelectorAll('.v2-profil-box[data-done]'), function (x) { x.removeAttribute('data-done'); });
        if (V2.profil) V2.profil.hydrate();
      });
    }
  };

  function renderProspectFiche(root, pid) {
    if (!window.PHARMA_FR) {   // base nationale pas encore chargée → lazy-load puis re-rendu
      root.innerHTML = V2.topbar({ back: true, backTo: 'pharma', backLabel: 'Officines' }) +
        '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement de la fiche…</div></div>';
      if (V2.ensurePharmaFr) V2.ensurePharmaFr(function () { V2.render(); });
      else renderList(root);
      return;
    }
    if (V2.reconcilePharma) V2.reconcilePharma();   // vérité client (seg brut PHARMA_FR faux)
    var p = pharmaFrById(pid);
    if (!p) { renderList(root); return; }
    var D = window.PHARMA_FR;
    var ville = p[7] || '', cp = p[8] || '', seg = D.seg[p[4]] || 'Prospect';
    var grp = (D.grp[p[3]] && D.grp[p[3]] !== '—') ? D.grp[p[3]] : '', uga = D.uga[p[2]] || '';
    var q = encodeURIComponent((p[6] || '') + ' ' + ville + ' ' + cp);
    // 23/09/2026 — FINESS du jour (officinesinfos, public, 90 % des officines) : adresse,
    // tel, fax, SIREN, date d'ouverture. Chargé en tâche de fond, jamais au démarrage
    // (poids). Ne remplace jamais une saisie de l'équipe (coordSection gère la priorité).
    if (!window.OFFICINES_INFOS && V2.loadFiles) {
      if (!_oiAsked) { _oiAsked = true; V2.loadFiles(['officinesinfos']).then(function () { if (V2.route && V2.route.param) V2.render(); }); }
    }
    var oi = (window.OFFICINES_INFOS || {})[String(pid)] || null;
    var oiAdresse = oi ? (oi[0] || '') : '', oiTel = oi ? (oi[1] || '') : '', oiFax = oi ? (oi[2] || '') : '', oiSiren = oi ? (oi[3] || '') : '', oiDateouv = oi ? (oi[4] || '') : '';
    // 05/10/2026 — client de la base sans vente sur la période (ouvert depuis la liste Clients) :
    // son titulaire est celui de la base clients, l'annuaire national pouvant porter l'ancien.
    var caSV = ((window.CLIENTS_ACTIFS || {}).d || {})[String(pid)] || null;
    var seed = { nom: p[6] || '', groupement: grp || '', titulaire: (caSV && caSV[3]) || p[10] || dirigeantsDe(oi), tel: p[9] || oiTel, email: p[11] || '', adresse: oiAdresse };
    // 16/10/2026 — la saisie de l'équipe (scope `client`) n'était jamais relue dans l'en-tête : un téléphone, un titulaire ou un
    // groupement corrigé n'apparaissait pas en haut. Une lecture par fiche, gardée en mémoire (comme la fiche cliente), puis un re-rendu.
    if (_coordSaisie[pid] === undefined && V2.profil && V2.profil.charger) {
      _coordSaisie[pid] = null;
      V2.profil.charger('client', pid).then(function (d) {
        _coordSaisie[pid] = d || {};
        if (V2.route && String(V2.route.param) === String(pid)) V2.render();
      }).catch(function () { _coordSaisie[pid] = {}; });
    }
    var sa = _coordSaisie[pid] || {}, sv = function (k) { return String(sa[k] == null ? '' : sa[k]).trim(); };
    var villeA = sv('ville') || ville, cpA = sv('cp') || cp, grpA = sv('groupement') || grp;
    var titA = sv('titulaire') || titulaireOf(pid, seed.titulaire), telA = sv('tel') || seed.tel, mailA = sv('email') || seed.email, adrA = sv('adresse') || seed.adresse;
    var faxA = sv('fax') || oiFax, sirenA = sv('siren') || oiSiren;
    var fe = feMarkup({ kind: 'prospect', pid: pid, v: {
      nom: nameOf(pid, p[6] || p[10]), titulaire: titA, groupement: grpA, adresse: adrA, cp: cpA, ville: villeA, tel: telA, portable: sv('portable'), fax: faxA, email: mailA,
      interlocuteur: sv('interlocuteur'), siren: sirenA, relance_date: sv('relance_date')
    } });
    var kvP = feKv('Ville', esc([cpA, villeA].filter(function (x) { return x; }).join(' '))) + feKv('Adresse', adrA ? esc(adrA) : '') + feKv('Titulaire', esc(titA)) +
      (sv('interlocuteur') ? feKv('Interlocuteur', esc(sv('interlocuteur'))) : '') + feKv('Groupement', esc(grpA)) +
      feKv('Téléphone', telA ? esc(telA) : '') + (sv('portable') ? feKv('Portable', esc(sv('portable'))) : '') + feKv('E-mail', mailA ? esc(mailA) : '');
    var secteurDe = (ugaCommMap()[p[2]] || []).join(', ');   // commerciaux présents dans son UGA
    var badge = function (t, cls) { return t ? '<span class="v2-chip' + (cls ? ' ' + cls : '') + '">' + esc(t) + '</span>' : ''; };
    // 23/09/2026 — un prospect n'a jamais de grossiste/génériqueur connu (base clients
    // = clientes seulement) : estimation d'après son groupement, jamais écrite en base.
    var probable = V2.probableParGroupement ? V2.probableParGroupement(pid) : null;
    var probableLignes = (probable && (probable.grossiste || probable.generiqueur)) ?
      '<div class="v2-prospect-probable">' +
        (probable.grossiste ? '<span>Grossiste probable</span><b>' + esc(V2.probableTexte(probable.grossiste, probable.groupement)) + '</b>' : '') +
        (probable.generiqueur ? '<span>Génériqueur probable</span><b>' + esc(V2.probableTexte(probable.generiqueur, probable.groupement)) + '</b>' : '') +
      '</div>' : '';
    var saitP = '<div class="fdr-bloc v2-prospect-hd">' +
          '<div class="v2-prospect-top">' +
            '<div style="flex:1;min-width:0">' +
              '<div class="v2-prospect-badges">' + badge(caSV ? 'Client' : seg, 'pr') + badge(offilogDe(pid) && offilogDe(pid).oui ? 'Client Offilog' : '') + badge(grpA) + badge(uga ? 'UGA ' + uga : '') + badge(secteurDe ? 'Secteur de ' + secteurDe : '') + '</div>' +
              ((sirenA || faxA || oiDateouv) ? '<div class="v2-prospect-extra">' +
                (sirenA ? '<a href="https://annuaire-entreprises.data.gouv.fr/entreprise/' + esc(sirenA) + '" target="_blank" rel="noopener">SIREN ' + esc(sirenA) + '</a>' : '') +
                (faxA ? (sirenA ? ' · ' : '') + 'Fax ' + esc(faxA) : '') +
                (oiDateouv ? ((sirenA || faxA) ? ' · ' : '') + 'Ouverte le ' + esc(oiDateouv) : '') +
              '</div>' : '') +
              ((dirigeantsDe(oi) && !memesNoms(p[10], dirigeantsDe(oi))) ? '<div class="v2-prospect-extra">Dirigeant(s) déclaré(s) : ' + esc(dirigeantsDe(oi)) + '</div>' : '') +
              (equipeDe(oi) ? '<div class="v2-prospect-extra">Pharmaciens : ' + esc(equipeDe(oi)) + '</div>' : '') +
              (cessation(oi) ? '<div class="v2-prospect-extra v2-cessee">' + esc(cessation(oi)) + '</div>' : '') +
              (retraiteDe(oi) ? '<div class="v2-prospect-extra v2-retraite">Titulaire proche de la retraite (62 ans ou plus)</div>' : '') +
              (autresOfficinesHtml(oi) ? '<div class="v2-prospect-extra">Dirige aussi : ' + autresOfficinesHtml(oi) + '</div>' : '') +
              (venteFondsHtml(oi) ? '<div class="v2-prospect-extra">' + venteFondsHtml(oi) + '</div>' : '') +
              (procedureHtml(oi) ? '<div class="v2-prospect-extra v2-retraite">Procédure collective : ' + procedureHtml(oi) + '</div>' : '') +
              probableLignes +
            '</div>' +
          '</div>' +
          (caSV ? '<p class="v2-prospect-note">Cliente de la base clients' + (caSV[3] ? ' (' + esc(caSV[3]) + ')' : '') + ' — aucune vente sur la période. Ses coordonnées, infos et notes se complètent ici. Tout est sauvegardé.</p>'
                : '<p class="v2-prospect-note">Officine non cliente — complétez ses coordonnées, infos et notes pour la suivre comme un futur client. Tout est sauvegardé.</p>') +
        '</div>';
    var notesP = (V2.rdvPrepa ? V2.rdvPrepa.section(pid) : '') + (V2.notes ? V2.notes.section('client', pid) : '');
    var formsP = fe.panneau + '<div class="v2-card" style="padding:12px 16px 14px">' + nameEditor(pid, p[6] || '') + '</div>' +
        (V2.profil ? V2.profil.coordSection(pid, seed) + V2.profil.section('client', pid) : '');
    var actsP = '<div class="fdr-bloc fdr-act"><div class="fdr-pro-acts">' +
          ((V2.promoted && V2.promoted[String(pid)])
            ? '<span class="v2-btn v2-btn-ghost" style="cursor:default;color:var(--c-opp);border-color:var(--c-opp)">✓ Passé en client</span>'
            : '<button class="v2-btn v2-btn-primary" onclick="V2.promoteToClient(\'' + esc(String(pid)) + '\')">➕ Passer en client</button>') +
          txProspectBtn(pid) +
          (V2.diapoRdv ? V2.diapoRdv.bouton(pid) : '') +   // 30/11/2026 — diaporama de premier RDV, Will seul (v2-diapo-rdv.js)
          '<a class="v2-btn v2-btn-ghost" href="https://www.google.com/maps/search/?api=1&query=' + q + '" target="_blank" rel="noopener">Voir sur Google Maps</a>' +
        '</div></div>';
    root.innerHTML = V2.topbar({ back: true, backTo: 'pharma', backLabel: 'Officines' }) +
      '<div class="v2-wrap v2-prospect pha-wrap fdr-on">' + fdrProspect({
        eye: String(caSV ? 'Client' : seg).toUpperCase() + (uga ? ' · UGA ' + uga : ''), nom: nameOf(pid, p[6] || p[10]) || 'Pharmacie', tel: telA, mail: mailA,
        outils: etudeFiche(pid, 'fdr-outil', nameOf(pid, p[6] || p[10])), notes: notesP, notesA: 1,
        sous: [titLisible(titA), V2.officineSous('', villeA, cpA), grpA],   // 26/11/2026 — titulaire, puis ville et code postal
        ch: [
          ['Ce que l’on sait de cette officine', 'Ce qu’on sait', saitP],
          ['Coordonnées et informations', 'Coordonnées', fdrProInfos(kvP, formsP, false), 'Tout est enregistré dès que vous quittez un champ, et partagé avec l’équipe.'],
          ['Actions', 'Actions', actsP]
        ] }) +
      '</div>';
    if (V2.profil) V2.profil.hydrate();
    if (V2.notes) V2.notes.hydrate();
    if (V2.rdvPrepa) V2.rdvPrepa.hydrate();
    V2.pharmaFiche.apres(pid);
    fdrInit(root);
  }

  var _clientsAsked = false;   // évite de redemander clients-data.js à chaque rendu
  var _oiAsked = false;        // évite de redemander officines-infos-data.js à chaque rendu
  // 23/09/2026 — annuaire des entreprises (colonnes 5-8 d'OFFICINES_INFOS) : dirigeants déclarés,
  // société cessée. « Cessée » ne veut PAS dire pharmacie fermée : une vente ferme souvent
  // l'ancienne société et en ouvre une nouvelle — d'où « reprise ou fermeture à vérifier ».
  function dateFr(d) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : ''; }
  function memesNoms(a, b) {   // au moins un nom de famille commun → même personne, pas de doublon
    var mots = function (s) { return String(s || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^A-Z]+/).filter(function (x) { return x.length > 2 && ['MME', 'MLLE'].indexOf(x) < 0; }); };
    var A = mots(a); return mots(b).some(function (x) { return A.indexOf(x) >= 0; });
  }
  // Reprise probable quand l'établissement a été (ré)ouvert au FINESS au plus 2 mois avant la
  // cessation ou après, ou quand l'officine nous commande encore (cliente) ; sinon « à vérifier ».
  // Dirigeants déclarés — JAMAIS ceux d'une société cessée (anciens propriétaires), même si le fichier en portait.
  function dirigeantsDe(oi) { return (oi && oi[6] !== 'C' && oi[5]) || ''; }
  // 24/09/2026 — colonnes 9-10 (robot ~/fiches-officines) : 'R' = un dirigeant a 62 ans ou plus
  // (l'année de naissance n'est jamais publiée), et les officines dirigées par la même personne
  // (nom + prénoms + mois de naissance identiques à l'annuaire des entreprises).
  function retraiteDe(oi) { return !!(oi && oi[6] !== 'C' && oi[9] === 'R'); }
  // 24/09/2026 — colonnes 11-12 (robot ~/fiches-officines, BODACC) : dernière vente du fonds publiée
  // depuis 2019 ('A|V|date|prix|id' — A = cette société a racheté, V = elle a vendu) et dernière
  // procédure collective publiée depuis 2021 ('date|libellé|id'). Date = parution au BODACC.
  function bodaccLien(id) {
    return id ? ' · <a href="https://www.bodacc.fr/pages/annonces-commerciales-detail/?q.id=id:' + encodeURIComponent(id) +
      '" target="_blank" rel="noopener">voir l\'annonce</a>' : '';
  }
  function venteFondsHtml(oi) {
    var v = oi && oi[11] ? String(oi[11]).split('|') : null;
    if (!v || !v[1]) return '';
    return (v[0] === 'V' ? 'Vente' : 'Rachat') + ' du fonds publié' + (v[0] === 'V' ? 'e' : '') + ' le ' + esc(dateFr(v[1])) +
      (v[2] ? ' · prix annoncé ' + esc(Number(v[2]).toLocaleString('fr-FR')) + ' €' : '') + bodaccLien(v[3]);
  }
  function procedureHtml(oi) {
    var v = oi && oi[12] ? String(oi[12]).split('|') : null;
    if (!v || !v[0]) return '';
    return esc(v[1] || 'Procédure collective') + ' — publié le ' + esc(dateFr(v[0])) + bodaccLien(v[2]);
  }
  // 24/09/2026 — colonne 13 (robot ~/fiches-officines, Annuaire Santé RPPS) : 'titulaires|adjoints',
  // pharmaciens déclarés sur le FINESS de l'officine. Des comptes seulement, jamais de nom.
  function equipeDe(oi) {
    var v = oi && oi[13] ? String(oi[13]).split('|') : null;
    if (!v) return '';
    var t = +v[0] || 0, a = +v[1] || 0;
    return (t ? t + ' titulaire' + (t > 1 ? 's' : '') : 'titulaire non déclaré') +
      (a ? ' + ' + a + ' adjoint' + (a > 1 ? 's' : '') : ', sans adjoint déclaré');
  }
  var _nomsPf = null;
  function officineLabel(id) {
    var D = window.PHARMA_FR;
    if (!_nomsPf && D && D.p) { _nomsPf = {}; D.p.forEach(function (r) { _nomsPf[String(r[13])] = (r[6] || '') + (r[7] ? ' (' + r[7] + ')' : ''); }); }
    return (_nomsPf && _nomsPf[id]) || 'Officine ' + id;
  }
  function autresOfficinesHtml(oi) {
    if (!oi || oi[6] === 'C' || !oi[10]) return '';
    return String(oi[10]).split(',').map(function (id) {
      return '<a href="#" onclick="V2.go(\'pharma\',\'' + esc(id) + '\');return false">' + esc(officineLabel(id)) + '</a>';
    }).join(' · ');
  }
  function cessation(oi, cliente) {
    if (!oi || oi[6] !== 'C') return '';
    var reprise = cliente || (oi[4] && oi[7] && (new Date(oi[4]) - new Date(oi[7])) / 864e5 > -62);
    return 'Société cessée' + (oi[7] ? ' le ' + dateFr(oi[7]) : '') + (reprise ? ' — reprise probable' : ' — reprise ou fermeture à vérifier');
  }
  // Coordonnées SAISIES par l'équipe sur la fiche (table `profils`, scope 'client').
  // Elles étaient enregistrées mais jamais relues : le commercial corrigeait un
  // numéro, le rechargement le faisait disparaître de l'en-tête. Une lecture par
  // officine, gardée en mémoire, puis un re-rendu.
  var _coordSaisie = {};       // pid -> { tel, email, adresse } | null tant qu'on lit

  // ══ Fiche d'ANALYSE (27/08/2026) — disposition « Cockpit » (ordinateur : l'humain à gauche,
  // les chiffres à droite) et « Terrain » (téléphone : notes et infos d'abord, chiffres ensuite).
  // Demande Will : CA par mois et évolution · CA par tranche + top 5 · détail par tranche face à
  // l'officine moyenne du réseau et son évolution · TOUTES les infos officine et les notes.
  // Plus de ruptures ni de « ce qu'Intégral peut lui rendre » : c'est une fiche d'analyse.
  var _netCache = null, _netRef = null;
  function networkByCat() {   // réseau entier (tous commerciaux), 1 passe sur V2.sales, mise en cache
    if (_netCache && _netRef === V2.sales) return _netCache;
    var bIdx = benchIndex(), S = V2.sales || [];
    var months = {}, act = {}, caByPid = {};
    for (var i = 0; i < S.length; i++) {
      var s = S[i]; if (!s.month || !s.year) continue;
      var mk = s.year * 12 + (s.month - 1);
      var m = months[mk] || (months[mk] = { mk: mk, year: s.year, month: s.month, total: 0, byCat: {} });
      var cip = String(s.artCode || ''); var b = cip ? bIdx.get(cip) : null;
      var cat = classify(b, cip) || 'other';
      var v = s.mntNetHt || 0, pk = String(s.pharmacyId);
      m.byCat[cat] = (m.byCat[cat] || 0) + v; m.total += v;
      if (V2.estReste(pk)) continue;   // total du reste du réseau : compté en €, pas comme officine
      (act[mk] || (act[mk] = {}))[pk] = 1;
      caByPid[pk] = (caByPid[pk] || 0) + v;
    }
    var R = V2.reperesReseau();   // commercial restreint : repères réseau tout faits
    var list = Object.keys(months).map(function (k) { return months[k]; }).sort(function (x, y) { return x.mk - y.mk; });
    list.forEach(function (m) {
      m.n = (R && R.act[V2.moisCompact(m.year, m.month)]) || Object.keys(act[m.mk] || {}).length || 1;   // officines actives ce mois-là
      m.avg = m.total / m.n; m.avgByCat = {};
      Object.keys(m.byCat).forEach(function (c) { m.avgByCat[c] = m.byCat[c] / m.n; });
    });
    var ranking = Object.keys(caByPid).sort(function (x, y) { return caByPid[y] - caByPid[x]; });
    _netCache = { months: list, caByPid: caByPid, ranking: ranking, R: R }; _netRef = V2.sales;
    return _netCache;
  }
  function pctOf(a, b) { return (b > 0) ? Math.round((a - b) / b * 100) : null; }
  function evoHtml(p, suffix) {
    if (p == null) return '<span class="pha-flat">—</span>';
    var c = p > 2 ? 'pha-up' : (p < -2 ? 'pha-dn' : 'pha-flat');
    return '<span class="' + c + ' mono">' + (p > 0 ? '+' : '') + p + ' %' + (suffix || '') + '</span>';
  }
  function monthLabel(m) { return MN_SHORT[m.month - 1]; }

  var top5Cat = null;   // catégorie ouverte dans « Top 10 par catégorie »
  V2.pharmaTop5Cat = function (key) { top5Cat = key; if (!l1MajTout()) V2.render(); };

  // 09/10/2026 — règle de Will : « chaque officine est lue jusqu'au dernier mois chargé pour SON commercial ».
  // Chaque secteur (fichier d'un commercial) s'arrête à son mois (cf. reference_dernier_mois_incomplet, même façon
  // de faire que moisCouverts() du brief) ; l'officine s'arrête au PLUS PETIT des derniers mois de ses secteurs.
  var _derCom = null, _derComRef = null;
  function dernierMkParCommercial() {
    if (_derCom && _derComRef === V2.sales) return _derCom;
    _derCom = {}; var S = V2.sales || [];
    for (var i = 0; i < S.length; i++) {
      if (!S[i].month || !S[i].year) continue;
      var c = S[i].commercial || '', mk = S[i].year * 12 + (S[i].month - 1);
      if (_derCom[c] == null || mk > _derCom[c]) _derCom[c] = mk;
    }
    _derComRef = V2.sales; return _derCom;
  }
  function finOfficine(sales) {
    var der = dernierMkParCommercial(), fin = null;
    for (var i = 0; i < sales.length; i++) {
      var s = sales[i]; if (!s.month || !s.year) continue;
      var d = der[s.commercial || '']; if (d != null && (fin == null || d < fin)) fin = d;
    }
    return fin;
  }

  // Tout ce que la fiche d'analyse calcule, en un seul objet (partagé ordinateur / téléphone).
  function analyseData(pid, sales) {
    var net = networkByCat();
    var netMonths = net.months;
    var fin = finOfficine(sales);   // dernier mois de SON secteur : au-delà, on ne lit rien (ni mois, ni lignes, ni moyenne)
    if (fin != null) {
      netMonths = netMonths.filter(function (m) { return m.mk <= fin; });
      sales = sales.filter(function (s) { return !s.month || !s.year || s.year * 12 + (s.month - 1) <= fin; });
    }
    var byM = {}, cntM = {}; sales.forEach(function (s) { if (s.month && s.year) { var k = s.year * 12 + (s.month - 1); byM[k] = (byM[k] || 0) + (s.mntNetHt || 0); cntM[k] = (cntM[k] || 0) + 1; } });
    var pts = netMonths.map(function (m) { return { mk: m.mk, label: monthLabel(m), year: m.year, ca: byM[m.mk] || 0, net: m.avg }; });
    var qTotM = {}; sales.forEach(function (s) { if (s.month && s.year) { var k = s.year * 12 + (s.month - 1); qTotM[k] = (qTotM[k] || 0) + (s.qte || 0); } });   // 03/12/2026 — boîtes de tout le mois (chapitre 3)
    var n = pts.length, last = pts[n - 1] || null, prev = pts[n - 2] || null;
    // 08/10/2026 — la moyenne par mois se compte DEPUIS LA PREMIÈRE COMMANDE de l'officine
    // (une officine arrivée en juin est comparée sur ses mois d'activité, pas sur toute la
    // période), et le repère se prend sur la MÊME fenêtre. Le cumul, lui, ne change pas.
    // i0 = rang du premier mois où elle a au moins une ligne de vente ; nAct = n - i0.
    var i0 = n; for (var q0 = 0; q0 < n; q0++) { if (cntM[pts[q0].mk]) { i0 = q0; break; } }
    var nAct = n - i0;
    var caTot = pts.reduce(function (a, p) { return a + p.ca; }, 0);
    var netTot = pts.reduce(function (a, p, i) { return a + (i >= i0 ? p.net : 0); }, 0);
    var oc = ownedByCat(sales);
    var topAll = ownedTopByCat(sales, 10);
    var cats = CATS.map(function (c) {
      var bk = oc.buckets[c.key];
      var netByM = netMonths.map(function (m) { return m.avgByCat[c.key] || 0; });
      var t = topAll.filter(function (o) { return o.cat.key === c.key; })[0];
      return { key: c.key, label: c.label, sub: c.sub, color: c.color, refs: bk.refs.size, qte: bk.qte, ca: bk.ca, mdl: bk.mdl,
        netMoy: nAct ? netByM.reduce(function (a, v, i) { return a + (i >= i0 ? v : 0); }, 0) / nAct : 0, netByM: netByM, top: t ? t.rows : [], nbRefs: t ? t.total : 0 };
    });
    // CA par mois et par catégorie de l'officine (pour l'évolution du dernier mois)
    var bIdx = benchIndex();
    var mine = {}, mineQ = {}; sales.forEach(function (s) {
      if (!s.month || !s.year) return; var k = s.year * 12 + (s.month - 1);
      var cip = String(s.artCode || ''); var b = cip ? bIdx.get(cip) : null; var cat = classify(b, cip) || 'other';
      var mm = mine[cat] || (mine[cat] = {}); mm[k] = (mm[k] || 0) + (s.mntNetHt || 0);
      var mq = mineQ[cat] || (mineQ[cat] = {}); mq[k] = (mq[k] || 0) + (s.qte || 0);
    });
    cats.forEach(function (c) {
      var mm = mine[c.key] || {};
      c.moy = nAct ? c.ca / nAct : 0;
      c.part = caTot > 0 ? c.ca / caTot * 100 : 0;
      c.gap = pctOf(c.moy, c.netMoy);
      c.evo = (last && prev) ? pctOf(mm[last.mk] || 0, mm[prev.mk] || 0) : null;
      c.netEvo = (last && prev) ? pctOf(netMonths[n - 1].avgByCat[c.key] || 0, netMonths[n - 2].avgByCat[c.key] || 0) : null;
      // Part de la catégorie dans le CA de CHAQUE mois (null = officine inactive ce mois-là),
      // face à la part de la même catégorie dans le CA réseau du même mois.
      c.partByM = netMonths.map(function (m) { var t = byM[m.mk] || 0; return t > 0 ? (mm[m.mk] || 0) / t * 100 : null; });
      c.netPartByM = netMonths.map(function (m) { return m.total > 0 ? (m.byCat[c.key] || 0) / m.total * 100 : 0; });
      var act = c.partByM.filter(function (v) { return v != null; });
      c.partLast = act.length ? act[act.length - 1] : null;
      c.partEvo = act.length >= 2 ? act[act.length - 1] - act[act.length - 2] : null;
      // et les mêmes mois en VALEUR (€) et en VOLUME (boîtes) — null = mois sans commande
      var mq = mineQ[c.key] || {};
      c.caByM = netMonths.map(function (m) { return (byM[m.mk] || 0) > 0 ? (mm[m.mk] || 0) : null; });
      c.qByM = netMonths.map(function (m) { return (byM[m.mk] || 0) > 0 ? (mq[m.mk] || 0) : null; });
    });
    // 12/10/2026 — « Autres produits » : ce que l'officine achète hors des huit catégories (produits absents de la liste de référence), mois par mois,
    // pour que la somme des tuiles retombe sur son CA du mois. Reste = CA du mois moins les huit catégories ; jamais de ligne négative (avoirs) :
    // si le total du reste est inférieur à 1 €, rien n'est affiché. Pas de repère réseau (sansReseau).
    var autres = null;
    if (oc.other.ca >= 1 && nAct) {
      var byQ = {}; sales.forEach(function (s) { if (s.month && s.year) { var k = s.year * 12 + (s.month - 1); byQ[k] = (byQ[k] || 0) + (s.qte || 0); } });
      var reste = function (tot, par, m) { var t = tot[m.mk] || 0; CATS.forEach(function (c) { t -= (par[c.key] || {})[m.mk] || 0; }); return t; };
      autres = { key: 'autres', label: 'Autres produits', color: '#9AA1B2', sansReseau: true, netPartByM: [] };
      autres.caByM = netMonths.map(function (m) { return (byM[m.mk] || 0) > 0 ? reste(byM, mine, m) : null; });
      autres.qByM = netMonths.map(function (m) { return (byM[m.mk] || 0) > 0 ? reste(byQ, mineQ, m) : null; });
      autres.partByM = netMonths.map(function (m, i) { var t = byM[m.mk] || 0; return t > 0 ? autres.caByM[i] / t * 100 : null; });
      var actA = autres.partByM.filter(function (v) { return v != null; });
      autres.partLast = actA.length ? actA[actA.length - 1] : null;
      autres.partEvo = actA.length >= 2 ? actA[actA.length - 1] - actA[actA.length - 2] : null;
    }
    var rank = net.R ? (net.R.rg[String(pid)] || 0) : net.ranking.indexOf(String(pid)) + 1;
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); }) || {};
    var grpName = String(pharma.groupement || '').trim();
    if (grpName && grpName !== '—') grpName = canonG(grpName);
    var grpPids = (grpName && grpName !== '—') ? (V2.pharmacies || []).filter(function (p) { var g = String(p.groupement || '').trim(); return g && canonG(g) === grpName; }).map(function (p) { return String(p.id); }) : [];
    var grpRank = 0;
    var rgg = net.R && net.R.rgg[String(pid)];
    if (rgg) { grpRank = rgg[0]; grpPids = { length: rgg[1] }; }
    else if (grpPids.length >= 2 && !net.R) { var sorted = grpPids.slice().sort(function (x, y) { return (net.caByPid[y] || 0) - (net.caByPid[x] || 0); }); grpRank = sorted.indexOf(String(pid)) + 1; }
    return { pts: pts, qTot: pts.map(function (p) { return qTotM[p.mk] || 0; }), n: n, i0: i0, nAct: nAct, debut: pts[i0] || null, last: last, prev: prev, caTot: caTot, caMoy: nAct ? caTot / nAct : 0, netMoy: nAct ? netTot / nAct : 0,
      evoM: (last && prev) ? pctOf(last.ca, prev.ca) : null, evoNet: (last && prev) ? pctOf(last.net, prev.net) : null,
      cats: cats, autres: autres, other: { refs: oc.other.refs.size, qte: oc.other.qte, ca: oc.other.ca },
      rank: rank, nOff: net.R ? net.R.no : net.ranking.length, grpName: grpName, grpRank: grpRank, nGrp: grpPids.length };
  }

  // 12/10/2026 — retour à la fiche du 8 octobre : caChartSvg est repris
  // telles quelles de ae4ab0fa ; seule différence, le cumul se lit sur les mois d'activité de l'officine (A.nAct), comme la colonne « CA … mois » du tableau par tranche.
  // Courbe CA par mois : trait plein = l'officine, pointillé = officine moyenne du réseau.
  function caChartSvg(pts, w, h, ph) {
    var n = pts.length; if (n < 2) return '';
    var pad = { l: 78, r: 34, t: 22, b: 28 }, W = w - pad.l - pad.r, H = h - pad.t - pad.b;   // 11/11/2026 — Façon 1 : place pour l'axe en euros entiers
    var max = 0; pts.forEach(function (p) { max = Math.max(max, p.ca, ph ? 0 : p.net); }); max = (max || 1) * 1.12;
    var x = function (i) { return pad.l + i * (W / (n - 1)); }, y = function (v) { return pad.t + H - (v / max) * H; };
    var poly = function (key) { return pts.map(function (p, i) { return x(i).toFixed(1) + ',' + y(p[key]).toFixed(1); }).join(' '); };
    var area = 'M' + poly('ca').split(' ').join(' L') + ' L' + x(n - 1).toFixed(1) + ',' + (pad.t + H) + ' L' + x(0).toFixed(1) + ',' + (pad.t + H) + 'Z';
    var g = '<svg class="pha-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + (ph ? 'CA par mois' : 'CA par mois, officine et officine moyenne du réseau') + '">' +
      '<defs><linearGradient id="' + (ph ? 'phaGradP' : 'phaGrad') + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0050E6" stop-opacity=".22"/><stop offset="1" stop-color="#0050E6" stop-opacity="0"/></linearGradient></defs>';
    [0, .25, .5, .75, 1].forEach(function (f) {
      var yy = (pad.t + H - f * H).toFixed(1);
      g += '<line x1="' + pad.l + '" x2="' + (w - pad.r) + '" y1="' + yy + '" y2="' + yy + '" stroke="rgba(16,19,28,.07)"/>' +
        '<text x="' + (pad.l - 8) + '" y="' + (+yy + 4) + '" font-size="13" text-anchor="end" fill="#5A6175" style="font-variant-numeric:tabular-nums">' + V2.fmtNum(Math.round(f * max / 1000) * 1000) + ' €</text>';
    });
    g += '<path d="' + area + '" fill="url(#' + (ph ? 'phaGradP' : 'phaGrad') + ')"/>';
    if (!ph) g += '<polyline points="' + poly('net') + '" fill="none" stroke="#B9C4DB" stroke-width="2" stroke-dasharray="5 5" stroke-linecap="round"/>';
    g += pts.some(function (p) { return p.ca > 0; })
      ? '<path class="pha-cal" pathLength="1" d="M' + poly('ca').split(' ').join(' L') + '" fill="none" stroke="#0050E6" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>'   // 30/10/2026 : un tracé (se dessine à l'arrivée de la fiche), seulement s'il y a des ventes
      : '<polyline points="' + poly('ca') + '" fill="none" stroke="#0050E6" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>';
    pts.forEach(function (p, i) {
      var last = i === n - 1;
      g += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(p.ca).toFixed(1) + '" r="' + (last ? 5 : 3.5) + '" fill="#fff" stroke="#0050E6" stroke-width="2.2"/>' +
        '<text x="' + x(i).toFixed(1) + '" y="' + (y(p.ca) - 10).toFixed(1) + '" font-size="13" font-weight="700" text-anchor="middle" fill="#10131C" style="font-variant-numeric:tabular-nums">' + esc(V2.fmtEur(p.ca)) + '</text>' +
        '<text x="' + x(i).toFixed(1) + '" y="' + (h - 8) + '" font-size="13" text-anchor="middle" fill="#5A6175" font-weight="600">' + esc(p.label) + '</text>';
    });
    return g + '</svg>';
  }

  // 11/11/2026 — Façon 1 « L'étiquette » : chaque vignette dit ce qu'elle mesure et sur quels mois, sans sigle ; en vue pharmacien elle lui parle (« vous »).
  function cl1CleK(k) { var mm = ((k % 12) + 12) % 12 + 1; return Math.floor(k / 12) + '-' + (mm < 10 ? '0' : '') + mm; }
  function cl1PerA(A) { return A && A.debut && A.last ? cl1PerDe(cl1CleK(A.debut.mk), cl1CleK(A.last.mk)) : ''; }   // « de janv. à août 2026 » : les mois de la fiche
  function cl1MoisK(k, long) { return k == null ? '' : (long ? CL1_ML : CL1_MC)[((k % 12) + 12) % 12] + ' ' + Math.floor(k / 12); }

  // 27/10/2026 — « Marge pharmacien » (choix de Will) : son propre bloc, aussi visible que « Notre marge » et juste au-dessus de lui
  // (côte à côte, « Notre marge » tombait en demi-largeur sur 520 px de haut et ce bloc s'étirait à vide),
  // pour TOUS les commerciaux (il ne dépend pas de l'accès direction). Même chiffre que l'ancienne ligne « marge nette » du Cumul
  // (margeNettePharma, inchangé), mêmes mois que le Cumul. Jamais sur les PDF client (règle du 25/09) : seul l'écran l'affiche.
  function analyseMargePharma(A, marge, ph) {
    var per = A.debut && A.last ? cl1Per(cl1CleK(A.debut.mk), cl1CleK(A.last.mk)) : A.nAct + ' mois';   // 11/11/2026 — Façon 1 : quoi · période, « vous » côté pharmacien
    return '<div class="pha-kpi pha-nm pha-mp" style="--a:var(--ip-blue)">' +
      '<div class="pha-kl">' + (ph ? 'Votre marge sur vos achats chez Intégral' : 'Marge du pharmacien') + '</div>' +
      '<div class="pha-kval cl1-num">' + V2.fmtEur(marge) + '</div>' +
      '<div class="pha-kd"><span class="pha-sub">' + (ph ? 'ce que vous gagnez' : 'ce que la pharmacie gagne') + ' grâce à Intégral, princeps et biosimilaires remboursés · cumul ' + esc(per) + '</span></div></div>';
  }

  // 14/10/2026 — « Notre marge » de l'officine : cumul sur les mêmes mois que le CA ci-dessus, familles en petit.
  function analyseNotreMarge(pid) {
    var r = notreMargeDe(pid), NM = V2.notreMarge;
    if (!r || !r.n) return '';
    var fam = NM.familles(r).map(function (f) {
      return '<div class="pha-nm-l"><span>' + esc(f.l) + '</span><b class="mono">' + V2.fmtEur(f.v) + '</b></div>';
    }).join('');
    var notes = [NM.libelleDate()];
    r.moisCouverts.forEach(function (m) { var rs = NM.reserve(m); if (rs) notes.push(cap(NM.nomMoisLong(m)) + ' : ' + rs); });
    var ng = NM.noteGen(r); if (ng) notes.push(ng);
    return '<div class="pha-kpi pha-nm" style="--a:var(--c-mint,#1E9E6A)">' +
      '<div class="pha-nm-t"><div><div class="pha-kl">Notre marge</div>' +
        '<div class="pha-kval mono">' + V2.fmtEur(r.tot) + '</div>' +
        '<div class="pha-kd"><span class="pha-sub">' + (r.ca > 0 ? (r.tot / r.ca * 100).toFixed(2).replace('.', ',') + ' % du CA · ' : '') + 'ce que ses achats rapportent à ' + esc(NM.marque()) + '</span></div></div>' +
      '<div class="pha-nm-f">' + fam + '</div></div>' +
      '<details class="pha-nm-det"><summary>Notes sur le calcul</summary><div class="pha-sub pha-nm-n">' + notes.map(esc).join(' · ') + '</div></details></div>';
  }

  // 28/10/2026 — rentabilité d'un client, livraisons déduites (Will, version 4 « Les chiffres ») : « Notre marge » (méthode direction,
  // génériques à zéro) moins ses livraisons × le coût d'une livraison (réglage privé, jamais en dur). Une livraison = un jour avec au moins une
  // facture (FC), au plus 1 par jour (Will, 11/11/2026, remplace « 1 facture = 1 livraison » du 28/10) ; « par mois » = sur les mois où elle a été livrée. Mêmes mois et même visibilité que « Notre marge ».
  // Barre grise = officine moyenne de TOUS nos clients, calculée par le générateur (un commercial ne charge que ses officines).
  function rentaDec(x) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }
  function rentabiliteDe(pid) {
    var r = notreMargeDe(pid), NM = V2.notreMarge, L = NM && NM.livraison && NM.livraison();
    if (!r || !r.n || !L) return null;
    var mv = moisVentes(), J = NM.jours(pid, mv.du, mv.au);
    if (!J.jours) return null;
    var cout = +L.cout;
    return { jours: J.jours, nm: J.nm, cout: cout, parJour: r.tot / J.jours, jm: J.jours / J.nm, renta: (r.tot - J.jours * cout) / J.nm, moy: L.moy };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 28/10/2026 — le RESTE des chiffres de l'officine au modèle « Rentabilité » (Will : « ça doit être partout comme ça »).
  // Chaque mesure = le chiffre de l'officine + sa barre, puis DESSOUS la barre grise « Moy. clients » (mêmes classes pha-r4-*).
  // « Moy. clients » = l'officine moyenne de TOUS nos clients, précalculée par le générateur à côté de livraison.moy
  // (caMois, mgMois, mpMois, refs, partGen, fam) : jamais calculée dans la page. Côté officine : les mêmes mois que la
  // rentabilité (mois avec livraisons) et les mêmes lignes que « Notre marge » (celles du commercial affiché).
  // ══════════════════════════════════════════════════════════════════════════
  function sesChiffresDe(pid, marge, nbRefs) {
    var r = notreMargeDe(pid), NM = V2.notreMarge, L = NM && NM.livraison && NM.livraison();
    if (!r || !r.n || !L || !L.moy || L.moy.caMois == null) return null;   // fichier d'avant, ou pas de moyenne : l'écran d'avant
    var mv = moisVentes(), J = NM.jours(pid, mv.du, mv.au);
    if (!J.nm) return null;
    var nm = J.nm, fam = {};
    NM.FAMILLES.forEach(function (f) { fam[f] = (r.fam[f] || 0) / nm; });
    return { nm: nm, ca: r.ca / nm, mg: r.tot / nm, mp: marge / nm, refs: nbRefs, gen: r.ca > 0 ? r.caGen / r.ca * 100 : 0, fam: fam, moy: L.moy };
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 29/10/2026 — DEUX VUES de la fiche officine (demande de Will : « les commerciaux vont être troublés… il doit y avoir une vue Intégral et une vue pharmacien »).
  //  · « pharmacien » = un écran à lui montrer : les chiffres d'avant le 29/10, dépliés, SANS rien d'interne (notre marge, rentabilité, comparaisons,
  //    notes, relances, brief, actions). Ouverture par défaut ; l'appareil retient le dernier choix (localStorage, jamais bloquant).
  //  · « integral » = la fiche complète d'aujourd'hui, inchangée.
  // Le passage de l'une à l'autre se fait SUR PLACE : un attribut `data-vue` sur .pha-wrap + une liste blanche CSS (classes vi-int / vi-ph), jamais V2.render.
  // vi-int = visible en vue Intégral seulement ; vi-ph = visible en vue pharmacien seulement ; sans classe = commun aux deux.
  // ══════════════════════════════════════════════════════════════════════════
  var VI_FORME = 'bandeau';   // 'selecteur' (v1) | 'bandeau' (v2) | 'ecran' (v3)
  var VI_CLE = 'jarvis.fiche.vue';
  var viCourante = null;
  // 03/12/2026 — maquette v5 (« Go, on code », Will) : il n'y a plus qu'UNE vue. La page est montrable au pharmacien ; notre marge,
  // les notes, « À rappeler » et « Comparer » sont dans le tiroir « Côté Intégral » (v2-tiroir.js). La page se dessine donc toujours
  // avec data-vue="integral" (les blocs vi-ph, versions « vos… » d'avant, ne se montrent plus), et la bascule n'existe plus.
  function viLire() {
    return 'integral';
  }
  // 22/11/2026 — au TÉLÉPHONE, chaque fiche s'ouvre en vue Intégral (Will, sur son iPhone : « on doit arriver sur vue Intégral, c'est le plus important »).
  // Seule l'arrivée sur une AUTRE officine remet la vue Intégral : un nouveau dessin de la même fiche (note enregistrée, retour, rechargement de Safari)
  // garde la vue en cours, pour ne jamais faire apparaître l'interne d'un coup devant le pharmacien. À l'ordinateur, rien ne change (viLire).
  var VI_TEL_CLE = 'jarvis.fiche.vue.tel';
  function viArrivee(pid) {
    var tel = false; try { tel = !!(window.matchMedia && window.matchMedia('(max-width:640px)').matches); } catch (e) {}
    if (!tel) return viLire();
    var der = null; try { der = window.sessionStorage.getItem(VI_TEL_CLE); } catch (e) {}
    if (der !== String(pid)) {
      viCourante = 'integral';
      try { window.localStorage.setItem(VI_CLE, 'integral'); window.sessionStorage.setItem(VI_TEL_CLE, String(pid)); } catch (e) {}
    }
    return viLire();
  }
  function viW(html, cls) { return html ? '<div class="vi-ct ' + cls + '">' + html + '</div>' : ''; }
  // premier élément qui correspond ET appartient à la vue affichée (les blocs de l'autre vue sont cachés : leur rectangle vaut 0)
  function viChercher(racine, sel) {
    var w = document.querySelector('.pha-wrap'), autre = (w && w.getAttribute('data-vue') === 'pharmacien') ? '.vi-int' : '.vi-ph';
    var l = racine.querySelectorAll(sel);
    for (var i = 0; i < l.length; i++) { if (!l[i].closest(autre)) return l[i]; }
    return null;
  }
  var VI_ICO_OEIL = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  var VI_ICO_CLE = '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  function viBouton(v, texte, cls) {
    var on = viLire() === v;
    return '<button type="button" class="vv-b' + (cls ? ' ' + cls : '') + '" data-v="' + v + '" aria-pressed="' + (on ? 'true' : 'false') + '" onclick="V2.pharmaVue(\'' + v + '\')">' + texte + '</button>';
  }
  // v1 et v3 : le sélecteur à deux positions, dans la carte d'identité, juste au-dessus du nom
  function viSelecteur() {
    if (VI_FORME === 'bandeau') return '';
    return '<div class="vv-sel vv-ui' + (VI_FORME === 'ecran' ? ' vv-ecran' : '') + '" role="group" aria-label="Vue de la fiche">' + viBouton('pharmacien', 'Vue pharmacien') + viBouton('integral', 'Vue Intégral') + '</div>';
  }
  // v2 : une bande pleine largeur qui dit la vue en cours, avec le bouton pour basculer
  function viBandeau() {
    if (VI_FORME !== 'bandeau') return '';
    return '<div class="vv-band vv-ui" role="region" aria-label="Vue de la fiche">' +
      '<span class="vv-band-ic vi-ph">' + VI_ICO_OEIL + '</span><span class="vv-band-ic vi-int">' + VI_ICO_CLE + '</span>' +
      '<div class="vv-band-t">' +
        '<b class="vi-ph">Vue pharmacien</b><b class="vi-int">Vue Intégral</b>' +
        '<span class="vi-ph">rien d’interne à l’écran, vous pouvez le lui montrer</span>' +
        '<span class="vi-int">notre marge, rentabilité, comparaison à nos clients, vos notes</span>' +
      '</div>' +
      '<button type="button" class="vv-b vv-band-b vi-ph" data-v="integral" onclick="V2.pharmaVue(\'integral\')">Passer en vue Intégral</button>' +
      '<button type="button" class="vv-b vv-band-b vi-int" data-v="pharmacien" onclick="V2.pharmaVue(\'pharmacien\')">Passer en vue pharmacien</button>' +
    '</div>';
  }
  // v3 : en vue pharmacien la barre de l'application disparaît ; ce petit bouton ramène la vue Intégral
  function viRetour() {
    if (VI_FORME !== 'ecran') return '';
    return '<div class="vv-retour vv-ui vi-ph"><button type="button" class="vv-b" data-v="integral" onclick="V2.pharmaVue(\'integral\')">Revenir à la vue Intégral</button></div>';
  }
  V2.pharmaVue = function (v) {
    v = 'integral';   // 03/12/2026 : une seule vue (voir viLire)
    viCourante = v;
    try { window.localStorage.setItem(VI_CLE, v); } catch (e) {}
    // la page ne doit pas bouger : on coupe l'ancrage de défilement du navigateur le temps du changement (sinon Safari recale la page quand la hauteur change au-dessus)
    var y0 = window.scrollY, de = document.documentElement, oa = de.style.overflowAnchor;
    de.style.overflowAnchor = 'none';
    var ws = document.querySelectorAll('.pha-wrap');
    for (var i = 0; i < ws.length; i++) ws[i].setAttribute('data-vue', v);
    if (v === 'pharmacien') [].forEach.call(document.querySelectorAll('#fbs .fbs-gd'), function (e) { e.remove(); });   // 03/12/2026 : feuille sur <body>, hors de la règle .vi-int
    document.body.classList.toggle('l8-vp', v === 'pharmacien' && VI_FORME === 'ecran');
    var bs = document.querySelectorAll('.vv-sel .vv-b');
    for (var j = 0; j < bs.length; j++) bs[j].setAttribute('aria-pressed', bs[j].getAttribute('data-v') === v ? 'true' : 'false');
    var nav = document.querySelector('.pha-som'); if (nav && nav.parentNode) nav.parentNode.removeChild(nav);
    phaTel();   // les puces du sommaire (téléphone) suivent les blocs visibles de la vue
    if (window.scrollY !== y0) window.scrollTo(0, y0);
    setTimeout(function () { de.style.overflowAnchor = oa; }, 60);
  };
  function m5Pct(x) { return rentaDec(x) + ' %'; }
  // état ouvert / fermé des volets : un re-dessin de la fiche (Part % / CA € / Boîtes, onglets) ne les referme pas
  var m5Det = {};
  V2.pharmaM5Ouvert = function (cle, ouvert) { m5Det[cle] = !!ouvert; };
  function m5Replie(cle, titre, corps) {
    if (!corps) return '';
    return '<details class="pha-m5-det"' + (m5Det[cle] ? ' open' : '') + ' ontoggle="V2.pharmaM5Ouvert(\'' + cle + '\',this.open)"><summary><span>' + esc(titre) + '</span>' + ICO('chev', 14) + '</summary>' + corps + '</details>';
  }

  // 11/11/2026 — Façon 1 : « Notre marge par tranche de prix » → par famille de produits (le froid et les non remboursés ne sont pas des tranches),
  // chaque ligne dit ce qu'elle contient, le total est écrit ; même unité partout : la plus grande valeur, moyenne comprise, fixe la longueur pleine.
  var CL1_FAM = { p: 'Petits prix : boîte à moins de 4,33 €', p1: 'Boîte à moins de 3,17 €', p2: 'Boîte de 3,17 à 4,33 €', i: 'Boîte de 4,33 à 468 €',
    c: 'Boîte à plus de 468 €', fr: 'Chaîne du froid, quel que soit le prix', nr: 'Non remboursés, quel que soit le prix' };
  // 14/10/2026 — « CA exact par mois » (remontée d'une commerciale) : un tableau mois par mois en euros EXACTS sous la courbe, visible sans dépliage.
  // Mêmes mois que la courbe, depuis le premier mois d'activité (A.i0) ; l'évolution se lit face au mois d'avant.
  function analyseMoisTableau(A, ph, sansCumul) {
    if (!A.nAct) return '';
    var rows = '';
    for (var i = A.i0; i < A.n; i++) {
      var p = A.pts[i], q = i > A.i0 ? A.pts[i - 1] : null;
      rows += '<tr><td>' + esc(cap(p.label)) + ' ' + esc(p.year) + '</td><td class="num"><b>' + V2.fmtEur(p.ca) + '</b></td><td class="num">' + (q ? evoHtml(pctOf(p.ca, q.ca)) : '<span class="pha-flat">—</span>') + '</td></tr>';
    }
    // 11/11/2026 — Façon 1 : « CA NET » écrit en clair, avec sa définition (PLVMNTNETHT du fichier de ventes : prix facturé × quantité, hors taxes, avoirs déduits)
    var per = A.debut && A.last ? cl1PerDe(cl1CleK(A.debut.mk), cl1CleK(A.last.mk)) : A.nAct + ' mois';
    if (!sansCumul) rows += '<tr style="border-top:1.5px solid var(--line)"><td><b>Cumul ' + esc(per) + '</b></td><td class="num"><b>' + V2.fmtEur(A.caTot) + '</b></td><td class="num"></td></tr>';
    return '<div class="v2-cat-table-wrap pha-mois-wrap" id="' + (ph ? 'pha-mois-p' : 'pha-mois') + '"><table class="v2-table pha-table pha-mois"><thead><tr><th>Mois</th><th class="num">Chiffre d’affaires net HT</th><th class="num">Évolution sur un mois</th></tr></thead><tbody>' + rows + '</tbody></table>' +
      '<p class="cl1-def">Net : au prix facturé par Intégral, hors taxes, avoirs déduits.</p></div>';
  }

  // 12/10/2026 — retour à la fiche du 8 octobre, avec une nouveauté gardée par Will : les deux listes « À proposer » (réseau, groupe d'achat de
  // l'officine) en tête de la colonne des chiffres. Mêmes produits, mêmes parts que l8Proposer (l1Premiers, l1PartDes), habillage de la fiche d'avant :
  // une carte `v2-card pha-card`, un titre h3, aucune animation. Officine d'un collègue : rien (les listes restent dans la carte de gauche).
  function retourProposer(pid, A, d) {
    if (!V2.voitVentesDe(pid)) return '';
    var pidS = String(pid).replace(/[^0-9A-Za-z_-]/g, '');
    var cols = [['reseau', 'Le réseau', d.dataR, d.nR]];
    if (d.hasGrp) cols.push(['groupement', A.grpName, d.dataG, d.nG]);
    var aide = d.hasGrp
      ? 'Deux listes, chacune fondée sur ce que commandent les officines de la même base : celles du réseau, et celles de ' + esc(A.grpName) + ', ' + esc(l1FenetreReseau(A)) + '. Le pourcentage est la part des officines qui commandent le produit.'
      : esc('Fondée sur ce que commandent les officines du réseau, ' + l1FenetreReseau(A) + '. Le pourcentage est la part des officines qui commandent le produit.');
    // 11/11/2026 — Façon 1 « L'étiquette » : la phrase d'aide n'est plus coupée, et chaque pourcentage dit de quoi il est la part (en tête de colonne et dessous)
    var h = '<div class="v2-card pha-card" id="pha-proposer"><div class="pha-ch cl1-ch"><span class="pha-sub">' + aide + '</span></div>' +
      '<div class="pha-prop' + (cols.length > 1 ? ' pha-prop-2' : '') + '">';
    cols.forEach(function (c) {
      var sc = c[0], data = c[2], n = c[3];
      h += '<div class="pha-prop-l" id="pha-prop-' + sc + '"><div class="pha-prop-nom">' + esc(c[1]) + '</div>';
      if (n <= 0) { h += '<div class="pha-sub">Rien à lui proposer sur cette base.</div></div>'; return; }
      h += '<div class="pha-prop-top"><span class="pha-prop-n mono">' + l1Nb(n) + '</span><span class="pha-sub">produits</span><span class="pha-prop-acts">' +
        '<button type="button" class="pha-prop-b" aria-label="Télécharger la liste en PDF : ' + esc(c[1]) + '" onclick="V2.pharmaListPdf(\'' + pidS + '\',\'' + sc + '\')">Télécharger en PDF</button>' +
        '<button type="button" class="pha-prop-b" aria-label="Télécharger la liste en Excel : ' + esc(c[1]) + '" onclick="V2.pharmaListXlsx(\'' + pidS + '\',\'' + sc + '\')">Télécharger en Excel</button>' +
        '<button type="button" class="pha-prop-b" aria-label="Envoyer la liste au pharmacien : ' + esc(c[1]) + '" onclick="V2.pharmaTransmettre(\'' + pidS + '\',[\'L:' + sc + '\'])">Envoyer cette liste</button></span></div>';
      h += '<div class="cl1-prop-h"><span>Produit</span><span>Officines qui le commandent</span></div>';
      l1Premiers(data).slice(0, 5).forEach(function (x) {
        var p = l1PartDes(x.r, data.total);
        h += '<div class="pha-prop-r cl1-prop-r"><span class="pha-prop-pn">' + l1NomProduit(x.r) + '<span class="pha-sub">' + esc(l1CatLabel(x.cat)) + '</span></span>' +
          '<span class="pha-prop-bar"><i style="width:' + p + '%"></i></span><b class="cl1-num">' + l1Pct(p) + '<small>des officines</small></b></div>';
      });
      h += '</div>';
    });
    return h + '</div></div>';
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 06/11/2026 — fiche « plus clair » (cliente, vue Intégral) : bloc « La rangée de boutons » (version A, choix de Will sur maquette).
  // Il REMPLACE la carte « À proposer » (qui reste montrée au pharmacien, en vue pharmacien) et la carte « Listes à proposer ».
  // 5 grands boutons : Listing réseau · Listing groupe d'achat · Catalogue pour son logiciel · To do list · Choisir quoi lui transmettre.
  // Chaque liste ouvre SA feuille (5 premiers produits, Voir la liste, PDF, Excel, Envoyer) ; les fonctions existantes font le travail
  // (pharmaListPdf / pharmaListXlsx / pharmaTransmettre / pharmaTxCatalogue / todo.menu / go('produits')). Préfixe CSS : fbk- (bloc) et fbs- (feuilles).
  // Fonctions autonomes : fbBloc(pid, A, d) est le SEUL point d'insertion (appelé dans renderFiche, là où « À proposer » se posait).
  // ══════════════════════════════════════════════════════════════════════════
  var fbC = null, fbOp = null, fbOv = '';
  var FB_IC = {
    reseau: '<rect x="16" y="16" width="6" height="6" rx="1"/><rect x="2" y="16" width="6" height="6" rx="1"/><rect x="9" y="2" width="6" height="6" rx="1"/><path d="M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3"/><path d="M12 12V8"/>',
    groupe: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    logiciel: '<rect width="20" height="14" x="2" y="3" rx="2"/><line x1="8" x2="16" y1="21" y2="21"/><line x1="12" x2="12" y1="17" y2="21"/>',
    todo: '<rect x="3" y="5" width="6" height="6" rx="1"/><path d="m3 17 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>',
    tx: '<path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l8.57-8.57A4 4 0 1 1 18 8.84l-8.59 8.57a2 2 0 0 1-2.83-2.83l8.49-8.48"/>',
    voir: '<path d="M2 12s3-7 10-7 10 7 10 7-3 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/>',
    pdf: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M10 9H8"/><path d="M16 13H8"/><path d="M16 17H8"/>',
    excel: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M8 13h2"/><path d="M14 13h2"/><path d="M8 17h2"/><path d="M14 17h2"/>',
    envoi: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
    x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
    // 20/11/2026 — ronds de la carte d'identité (m32)
    tel: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>',
    mel: '<rect width="20" height="16" x="2" y="4" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>',
    rdv: '<rect width="18" height="18" x="3" y="4" rx="2"/><path d="M16 2v4"/><path d="M8 2v4"/><path d="M3 10h18"/>',
    prod: '<path d="M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z"/><path d="M12 22V12"/><path d="m3.3 7 7.703 4.734a2 2 0 0 0 2.004 0L20.7 7"/><path d="m7.5 4.27 9 5.15"/>',
    // 22/11/2026 — v2 (barre du pouce au téléphone)
    note: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
    prix: '<path d="M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z"/><circle cx="7.5" cy="7.5" r=".6" fill="currentColor"/>',
    lien: '<path d="m9 18 6-6-6-6"/>',
    grille: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
    d2p: '<path d="M3 3v16a2 2 0 0 0 2 2h16"/><path d="M18 17V9"/><path d="M13 17V5"/><path d="M8 17v-3"/>',
    // 26/11/2026 — bouton et feuille « Filtres » de Mes officines au téléphone (curseurs de réglage, Feather, licence MIT)
    cle: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
    pousser: '<path d="M22 7 13.5 15.5 8.5 10.5 2 17"/><path d="M16 7h6v6"/>',   // 27/11/2026 — tuile « À pousser » (Lucide trending-up, licence ISC)
    filtres: '<path d="M4 21v-7"/><path d="M4 10V3"/><path d="M12 21v-9"/><path d="M12 8V3"/><path d="M20 21v-5"/><path d="M20 12V3"/><path d="M1 14h6"/><path d="M9 8h6"/><path d="M17 16h6"/>'
  };
  function fbIc(n, s) { return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + FB_IC[n] + '</svg>'; }
  function fbNb(n) { return V2.fmtNum(n) + ' produit' + (n > 1 ? 's' : ''); }
  function fbBtn(k, ic, titre, sous, pill, pri) {
    return '<button type="button" class="fbk-b' + (pri ? ' pri' : '') + '" data-k="' + k + '" aria-haspopup="dialog" onclick="V2.fbOuvre(\'' + k + '\',this)">' +
      '<span class="fbk-ic">' + fbIc(ic, 24) + '</span><span class="fbk-bt">' + titre + '</span><span class="fbk-bs">' + sous + '</span>' + (pill ? '<span class="fbk-pill">' + pill + '</span>' : '') + '</button>';
  }
  // d = { dataR, dataG, nR, nG, hasGrp } : les mêmes que retourProposer. Rend '' si l'officine d'un collègue (ses ventes ne se voient pas).
  function fbBloc(pid, A, d) {
    fbFerme(true);
    if (!V2.voitVentesDe(pid)) { fbC = null; return ''; }
    var pidS = String(pid).replace(/[^0-9A-Za-z_-]/g, '');
    var avecLgo = !isEscale() && !isOpso();
    var c = fbC = { pid: pidS, pidBrut: pid, A: A, d: d, grp: A.grpName, n: (tx.lgo && tx.lgo.pid === pidS) ? tx.lgo.n : 300, lgo: avecLgo ? txLgoDetect(pid, null) : '', sel: '' };
    lpCharger(pid, function (change) { if (change && fbC === c) lpMajTuiles(); });   // 03/12/2026 — liste adaptée par le commercial
    // 20/11/2026 — m32 : logiciel, liste de tâches et Transmettre passent en grands boutons dans la carte d'identité (fiActions) ;
    // ici restent les deux listings. Sans listing, pas de bloc (fbC reste posé : les grands boutons de la carte s'en servent).
    var h = '';
    if (d.nR > 0) h += fbBtn('reseau', 'reseau', 'Ouvrir le listing réseau', 'Réseau Intégral', fbNb(d.nR));
    if (d.hasGrp && d.nG > 0) h += fbBtn('groupement', 'groupe', 'Ouvrir le listing du groupe d’achat', esc(c.grp), fbNb(d.nG));
    if (h) h = '<section class="fbk" aria-labelledby="fbk-t"><div class="fbk-h"><h2 id="fbk-t">À proposer</h2></div><div class="fbk-row">' + h + '</div></section>';
    // le logiciel saisi par l'équipe (lu en différé) fait foi, comme dans Transmettre
    if (avecLgo && V2.profil && V2.profil.charger) V2.profil.charger('client', pid).then(function (dd) {
      if (fbC !== c) return;
      var s = txLgoDetect(pid, dd); if (s === c.lgo) return;
      c.lgo = s;
      var b = document.querySelector('.fi-gb[data-k="logiciel"] .fi-gb-t'); if (b) b.textContent = fiLgoTitre(s);
    }, function () {});
    return h;
  }
  // ── 20/11/2026 — m32 (choix de Will, question cliquée du 20/11) : les actions de la carte d'identité en ronds à icône,
  // le nom dessous (grille de 3, Appeler en bleu plein), puis les grands boutons, sous le nom de l'officine.
  // Fiche « plus clair » seulement ; fiche « menu », OPSO et prospects gardent leurs boutons. Préfixe CSS : fi-rond / fi-gb.
  function fiLgoTitre(s) { return s ? 'Catalogue pour ' + txLgoNom(s) : 'Catalogue pour son logiciel'; }
  function fiRond(tag, attrs, ic, nom, pri) {
    return '<' + tag + ' class="fi-rond' + (pri ? ' pri' : '') + '" ' + attrs + '><span class="fi-rond-i">' + fbIc(ic, 20) + '</span><span class="fi-rond-l">' + nom + '</span></' + tag + '>';
  }
  function fiActions(pid, pidSafe, tel, mail, voitVentes) {
    var r = [];
    if (tel) r.push(fiRond('a', 'href="tel:' + esc(tel.replace(/[^+0-9]/g, '')) + '"', 'tel', 'Appeler', true));
    if (mail) r.push(fiRond('a', 'href="mailto:' + esc(mail) + '"', 'mel', 'E-mail'));
    if (mail && V2.rdv) r.push(fiRond('button', 'type="button" onclick="V2.rdv.proposer(\'' + pidSafe + '\')" title="Elle choisit son créneau, calé sur la géographie de votre journée"', 'rdv', 'Rendez-vous'));
    if (V2.notes) r.push(fiRond('button', 'type="button" onclick="V2.pharmaNav.noter()" title="Aller à la note personnelle"', 'pdf', 'Note'));
    if (V2.pages.produits) r.push(fiRond('button', 'type="button" onclick="V2.go(\'produits\', \'' + pidSafe + '\')" title="Le Catalogue pour cette officine"', 'prod', 'Produits'));
    if (voitVentes && !isOpso() && !isEscale() && V2.d2pRender) r.push(fiRond('button', 'type="button" onclick="V2.go(\'concurrents\', \'d2p/' + pidSafe + '\')" title="Ses prix face à D2P, OCP, Alliance, CERP, Sagitta, Pharmafit ou Pharmazon (écran interne)"', 'd2p', 'Comparer'));
    var h = r.length ? '<div class="fi-ronds">' + r.join('') + '</div>' : '';
    if (!tel && !mail) h += '<p class="fi-acts-vide">Téléphone et e-mail à renseigner dans « Infos officine »</p>';
    // grands boutons : seulement là où le bloc « À proposer » (fbBloc) les a cédés ; ailleurs la carte « Listes à proposer » les garde
    if (voitVentes) {
      var lgo = (!isEscale() && !isOpso()) ? txLgoDetect(pid, null) : null;
      h += '<div class="fi-gbs">' +
        '<button type="button" class="fi-gb pri" onclick="V2.fbOuvre(\'tx\',this)" title="catalogues, documents de l\'équipe — en pièces jointes">' + fbIc('tx', 18) + '<span class="fi-gb-t">Choisir quoi lui transmettre</span></button>' +
        (V2.todo && V2.todo.menu ? '<button type="button" class="fi-gb" onclick="V2.fbOuvre(\'todo\',this)" title="demande de rendez-vous, suite de rendez-vous, ouverture de compte…">' + fbIc('todo', 18) + '<span class="fi-gb-t">Ouvrir la liste de tâches</span></button>' : '') +
        (lgo !== null ? '<button type="button" class="fi-gb" data-k="logiciel" aria-haspopup="dialog" onclick="V2.fbOuvre(\'logiciel\',this)" title="Les produits les plus commandés du réseau, hors génériques, au format de son logiciel">' + fbIc('logiciel', 18) + '<span class="fi-gb-t">' + esc(fiLgoTitre(lgo)) + '</span></button>' : '') +
      '</div>';
    }
    return h ? '<div class="fi-acts vi-int">' + h + '</div>' : '';
  }
  function fbFeuilleListe(k) {
    var c = fbC, g = k === 'groupement';
    // 03/12/2026 — relue à chaque ouverture : l'adaptation du commercial (lpAppliquer) y est déjà
    var data = recoListe(c.pidBrut, g ? 'groupement' : 'reseau'), n = lpCompte(data);
    var h = lpBandeau(c.pidBrut, k) + '<p class="fbs-k">Les 5 premiers · part des officines ' + (g ? 'de ' + esc(c.grp) : 'du réseau Intégral') + ' qui le commandent</p><ul class="fbs-pl">';
    l1Premiers(data).slice(0, 5).forEach(function (x) {
      var p = l1PartDes(x.r, data.total);
      h += '<li class="fbs-pr"><span class="fbs-pn">' + l1NomProduit(x.r) + '<small>' + esc(l1CatLabel(x.cat)) + lpCipTxt(x.r) + lpGardeTxt(x.r) + '</small></span><span class="fbs-pb" aria-hidden="true"><i style="width:' + p + '%"></i></span><b>' + l1Pct(p) + '</b></li>';
    });
    h += '</ul><button type="button" class="fbs-lp-go" onclick="V2.fbLp(\'' + k + '\')">' + fbIc('note', 18) + '<span>Adapter la liste<small>retirer ou ajouter des produits</small></span></button>';
    var voir = !!(V2.pages && V2.pages.produits);
    h += '<div class="fbs-acts ' + (voir ? 'fbs-acts-3' : 'fbs-acts-2') + '">' +
      (voir ? '<button type="button" class="fbs-a" onclick="V2.fbVoir()">' + fbIc('voir', 22) + '<span>Voir la liste</span></button>' : '') +
      '<button type="button" class="fbs-a" onclick="V2.fbPdf(\'' + k + '\')">' + fbIc('pdf', 22) + '<span>PDF</span></button>' +
      '<button type="button" class="fbs-a" onclick="V2.pharmaListXlsx(\'' + c.pid + '\',\'' + k + '\')">' + fbIc('excel', 22) + '<span>Excel</span></button></div>' +
      '<button type="button" class="fbs-send" onclick="V2.fbEnvoyer(\'' + k + '\')">' + fbIc('envoi', 20) + 'Préparer l’envoi au pharmacien</button>';
    return { t: g ? 'Listing groupe d’achat' : 'Listing réseau Intégral', s: (g ? esc(c.grp) + ' · ' : '') + fbNb(n) + ' · ce qu’elle n’a pas encore', ic: g ? 'groupe' : 'reseau', h: h };
  }
  // ── 03/12/2026 — « Adapter la liste » (retour des commerciaux) : la feuille du listing donne la main sur ses produits.
  function lpCompte(d) { return ((d && d.cats) || []).reduce(function (s, o) { return s + o.rows.length; }, 0); }
  function lpCip(v) { return String(v == null ? '' : v).replace(/[^0-9A-Za-z]/g, ''); }
  // 03/12/2026 — retour des commerciaux : le CIP de chaque produit du listing, lu au comptoir pour le saisir dans le logiciel
  function lpCipTxt(r) { var c = lpCip(r && r.cip); return c ? ' · <span class="fbs-cip">CIP ' + esc(c) + '</span>' : ''; }
  // 03/12/2026 — Will (question cliquée) : « ce que nous gardons par boîte », à côté de la part du réseau, dans les opportunités du listing.
  // VUE INTÉGRAL SEULEMENT : jamais en vue pharmacien, jamais au PDF ni à l'Excel (ils ne passent pas par ici). La feuille est posée sur <body>,
  // hors de .pha-wrap : la règle .vi-int n'y joue pas, d'où le contrôle de la vue AU DESSIN (la feuille est modale, la bascule est dessous).
  // Chiffre = tuile « Notre marge » du panneau produit (V2.comptoir.notreMargeBoite). Rien de calculable (générique…) = rien d'écrit.
  // 03/12/2026 — maquette v5 (« Go, on code », Will) : une seule vue, la page et ses feuilles sont montrables au pharmacien.
  // « Nous gardons X par boîte » n'est plus écrit dans les listings ; notre marge d'un produit se lit dans le tiroir « Côté Intégral » (panneau produit).
  function lpGardeTxt() { return ''; }
  function lpBandeau(pid, k) {
    var x = lpDe(pid, k); if (!x.out.length && !x.add.length) return '';
    var t = [];
    if (x.out.length) t.push(V2.fmtNum(x.out.length) + ' retiré' + (x.out.length > 1 ? 's' : ''));
    if (x.add.length) t.push(V2.fmtNum(x.add.length) + ' ajouté' + (x.add.length > 1 ? 's' : ''));
    return '<p class="fbs-lp-b">Liste adaptée · ' + t.join(' · ') + '</p>';
  }
  function lpLi(r, cat, k, retire) {
    var cip = lpCip(r.cip);
    return '<li class="fbs-pr fbs-lp-l' + (retire ? ' is-out' : '') + '" data-cip="' + cip + '"><span class="fbs-pn">' + l1NomProduit(r) + '<small>' + esc(l1CatLabel(cat)) + lpCipTxt(r) + lpGardeTxt(r) + (r.ajout ? ' · ajouté par vous' : '') + '</small></span>' +
      '<button type="button" class="fbs-lp-t" aria-pressed="' + (retire ? 'true' : 'false') + '" onclick="V2.fbLpBascule(\'' + k + '\',\'' + cip + '\')">' + (retire ? 'Remettre' : 'Retirer') + '</button></li>';
  }
  function fbFeuilleAdapter(k) {
    var c = fbC, g = k === 'groupement', x = lpDe(c.pidBrut, k), out = {};
    x.out.forEach(function (q) { out[q] = 1; });
    var brut = buildRecoCats(c.pidBrut, g ? 'groupement' : 'reseau'), vus = {};
    var h = '<label class="fbs-sel fbs-lp-q"><span>Ajouter un produit</span><input type="search" enterkeyhint="search" autocomplete="off" placeholder="Nom du produit ou code CIP" aria-label="Chercher un produit à ajouter" oninput="V2.fbLpCherche(\'' + k + '\',this.value)"></label>' +
      '<ul class="fbs-pl fbs-lp-res" id="fbs-lp-res" hidden></ul>';
    var adj = lpAppliquer(c.pidBrut, k, { cats: [], panel: brut.panel, total: brut.total }).cats;
    var ajoutes = []; adj.forEach(function (o) { o.rows.forEach(function (r) { if (r.ajout) ajoutes.push({ r: r, cat: o.cat.key }); }); });
    (brut.cats || []).forEach(function (o) { o.rows.forEach(function (r) { vus[r.cip] = 1; }); });
    ajoutes = ajoutes.filter(function (a) { return !vus[a.r.cip]; });
    if (ajoutes.length) h += '<p class="fbs-k">Ajoutés par vous</p><ul class="fbs-pl">' + ajoutes.map(function (a) { return lpLi(a.r, a.cat, k, false); }).join('') + '</ul>';
    (brut.cats || []).forEach(function (o) {
      h += '<p class="fbs-k">' + esc(o.cat.label || l1CatLabel(o.cat.key)) + ' · ' + V2.fmtNum(o.rows.length) + '</p><ul class="fbs-pl">' +
        o.rows.map(function (r) { return lpLi(r, o.cat.key, k, !!out[r.cip]); }).join('') + '</ul>';
    });
    h += '<div class="fbs-acts fbs-acts-2">' +
      '<button type="button" class="fbs-a" onclick="V2.fbLpRaz(\'' + k + '\')"' + (x.out.length || x.add.length ? '' : ' disabled') + '><span>Revenir à la liste proposée</span></button>' +
      '<button type="button" class="fbs-a" onclick="V2.fbOuvre(\'' + k + '\')"><span>Terminé</span></button></div>';
    return { t: 'Adapter la liste', s: (g ? esc(c.grp) : 'Réseau Intégral') + ' · ' + 'enregistré pour cette officine, sur tous vos écrans', ic: g ? 'groupe' : 'reseau', h: h };
  }
  // met à jour la pastille « N produits » des tuiles après une adaptation (sans redessiner la fiche)
  function lpMajTuiles() {
    var c = fbC; if (!c) return;
    ['reseau', 'groupement'].forEach(function (k) {
      if (k === 'groupement' && !c.d.hasGrp) return;
      var d = recoListe(c.pidBrut, k), n = lpCompte(d);
      if (k === 'reseau') { c.d.dataR = d; c.d.nR = n; } else { c.d.dataG = d; c.d.nG = n; }
      var p = document.querySelector('.flg-b[data-k="' + k + '"] .flg-n'); if (p) p.textContent = fbNb(n);
    });
  }
  function lpRedessine(k) {
    var b = document.querySelector('#fbs .fbs-b'); if (!b) return;
    var y = b.scrollTop; b.innerHTML = fbFeuilleAdapter(k).h; b.scrollTop = y;
  }
  V2.fbLp = function (k) { if (!fbC) return; k = k === 'groupement' ? 'groupement' : 'reseau'; fbPose(fbFeuilleAdapter(k), document.activeElement); };
  V2.fbLpBascule = function (k, cip) {
    var c = fbC; if (!c) return; cip = lpCip(cip); if (!cip) return;
    var x = lpDe(c.pidBrut, k), out = x.out.slice(), add = x.add.slice(), ia = add.indexOf(cip);
    if (ia >= 0) add.splice(ia, 1);                       // un produit ajouté par erreur : on l'enlève simplement
    else { var io = out.indexOf(cip); if (io >= 0) out.splice(io, 1); else out.push(cip); }
    lpEcrire(c.pidBrut, k, { out: out, add: add });
    lpRedessine(k); lpMajTuiles();
  };
  V2.fbLpAjoute = function (k, cip) {
    var c = fbC; if (!c) return; cip = lpCip(cip); if (!cip) return;
    var x = lpDe(c.pidBrut, k), out = x.out.filter(function (q) { return q !== cip; }), add = x.add.slice();
    var dansBrut = lpCompte({ cats: (buildRecoCats(c.pidBrut, k).cats || []).map(function (o) { return { rows: o.rows.filter(function (r) { return r.cip === cip; }) }; }) }) > 0;
    if (!dansBrut && add.indexOf(cip) < 0) add.push(cip);
    lpEcrire(c.pidBrut, k, { out: out, add: add });
    lpRedessine(k); lpMajTuiles();
    V2.toast('Ajouté à la liste');
  };
  V2.fbLpRaz = function (k) { var c = fbC; if (!c) return; lpEcrire(c.pidBrut, k, { out: [], add: [] }); lpRedessine(k); lpMajTuiles(); V2.toast('Liste proposée remise'); };
  V2.fbLpCherche = function (k, q) {
    var ul = document.getElementById('fbs-lp-res'); if (!ul || !fbC) return;
    var n = String(q || '').trim().toLowerCase(); if (n.length < 3) { ul.hidden = true; ul.innerHTML = ''; return; }
    var dansListe = {}; (recoListe(fbC.pidBrut, k).cats || []).forEach(function (o) { o.rows.forEach(function (r) { dansListe[r.cip] = 1; }); });
    var res = [], chiffres = /^\d+$/.test(n);
    benchIndex().forEach(function (b, cip) {
      if (res.length >= 8 || dansListe[cip]) return;
      if (chiffres ? String(cip).indexOf(n) >= 0 : String(b.designation || '').toLowerCase().indexOf(n) >= 0) res.push({ cip: cip, b: b });
    });
    ul.hidden = false;
    ul.innerHTML = res.length ? res.map(function (x) {
      var cip = lpCip(x.cip);
      return '<li class="fbs-pr fbs-lp-l"><span class="fbs-pn">' + l1NomProduit(x.b) + '<small>' + esc(l1CatLabel(classify(x.b, x.cip) || '')) + ' · ' + esc(cip) + '</small></span>' +
        '<button type="button" class="fbs-lp-t is-add" onclick="V2.fbLpAjoute(\'' + k + '\',\'' + cip + '\')">Ajouter</button></li>';
    }).join('') : '<li class="fbs-pr fbs-lp-vide">Aucun produit trouvé</li>';
  };
  // 27/11/2026 — feuille de la tuile « À pousser » (fdrListings) : les 20 produits d'aPousser, la part des officines qui les commandent
  function fbFeuillePousser() {
    var c = fbC, ap = c.ap || { rows: [] }, g = !!ap.grp;
    var h = '<p class="fbs-k">' + (g ? 'Part des ' + V2.fmtNum(ap.nGrp) + ' officines de ' + esc(ap.grp) + ' et des ' + V2.fmtNum(ap.nNet) + ' du réseau Intégral qui le commandent'
      : 'Part des ' + V2.fmtNum(ap.nNet) + ' officines du réseau Intégral qui le commandent') + ' · hors génériques</p><ul class="fbs-pl fbs-ap">';
    ap.rows.forEach(function (r) {
      var p = Math.min(100, Math.round((g ? r.pg : r.pn) * 100)), pn = Math.min(100, Math.round(r.pn * 100));
      h += '<li class="fbs-pr" data-cip="' + esc(r.cip) + '"><span class="fbs-pn">' + l1NomProduit(r) + '<small>' + esc(l1CatLabel(r.cat)) + (g ? ' · réseau ' + l1Pct(pn) : '') + lpGardeTxt(r) + '</small></span>' +
        '<span class="fbs-pb" aria-hidden="true"><i style="width:' + p + '%"></i></span><b>' + l1Pct(p) + '</b></li>';
    });
    h += '</ul>';
    return { t: 'À pousser', s: fbNb(ap.rows.length) + ' · les meilleures ventes ' + (g ? 'de son groupement et du réseau' : 'du réseau') + ' qu’elle ne prend pas', ic: 'pousser', h: h, cls: 'fbs-bleu' };
  }
  function fbFeuilleLogiciel() {
    var c = fbC;
    var h = '<label class="fbs-sel"><span>Son logiciel</span><select aria-label="Logiciel de l’officine" onchange="V2.fbLgo(this.value)"><option value="">Choisir le logiciel…</option>' +
      TX_LGO.map(function (l) { return '<option value="' + l.s + '"' + (l.s === c.sel ? ' selected' : '') + '>' + esc(l.nom) + '</option>'; }).join('') + '</select></label>' +
      '<p class="fbs-hint" id="fbs-lgo-h"' + (c.sel ? ' hidden' : '') + '>Son logiciel est inconnu sur sa fiche : à choisir ici.</p>' +
      '<p class="fbs-k">Nombre de produits</p><div class="fbs-seg" role="group" aria-label="Nombre de produits">' +
      TX_LGO_N.map(function (n) { return '<button type="button" aria-pressed="' + (n === c.n) + '" onclick="V2.fbN(' + n + ')">TOP ' + n + '</button>'; }).join('') + '</div>' +
      '<p class="fbs-k">Ce qui est envoyé</p><ul class="fbs-fl">' +
      '<li>' + fbIc('pdf', 20) + '<span>Mode d’emploi<small>PDF, à ouvrir en premier</small></span></li>' +
      '<li>' + fbIc('excel', 20) + '<span>Fichier à importer<small>CSV</small></span></li>' +
      '<li>' + fbIc('excel', 20) + '<span>Le même contenu<small>Excel</small></span></li></ul>' +
      '<button type="button" class="fbs-send' + (c.sel ? '' : ' is-off') + '" id="fbs-lgo-go" aria-disabled="' + (c.sel ? 'false' : 'true') + '" onclick="V2.fbCatalogue()">' + fbIc('envoi', 20) + 'Préparer l’envoi au pharmacien</button>';
    return { t: 'Catalogue pour son logiciel', s: 'Les produits les plus commandés du réseau, hors génériques', ic: 'logiciel', h: h };
  }
  V2.fbOuvre = function (k, el) {
    var c = fbC; if (!c) return;
    if (k === 'tx') { V2.pharmaTransmettre(c.pid); return; }
    if (k === 'todo') {
      V2.todo.menu(c.pid);
      // depuis la fiche, au téléphone : la même feuille du bas que Prix et Envoyer (v2-fiche-tel.css .rv2-feuille), qui se glisse pour fermer
      var tp = document.getElementById('v2-todo-pop');
      if (tp) { tp.classList.add('rv2-feuille'); rv2Glisse(tp.querySelector('.v2-todo-pop'), '.v2-todo-pop-h', function () { V2.todo.fermer(); }); }
      return;
    }
    var f;
    if (k === 'logiciel') { c.sel = c.lgo; f = fbFeuilleLogiciel(); } else if (k === 'pousser') f = fbFeuillePousser(); else f = fbFeuilleListe(k);
    fbPose(f, el);
  };
  // Pose une feuille du bas (f = { t, s, ic, h }) : partagée par les listings, le catalogue logiciel et les feuilles de la barre du pouce
  function fbPose(f, el) {
    fbFerme(true);
    fbOp = el || document.activeElement;
    var o = document.createElement('div');
    o.id = 'fbs'; o.className = 'fbs' + (f.cls ? ' ' + f.cls : '');
    o.innerHTML = '<div class="fbs-ov" onclick="V2.fbFerme()"></div><div class="fbs-p" role="dialog" aria-modal="true" aria-labelledby="fbs-t" tabindex="-1"><span class="fbs-grab" aria-hidden="true"></span>' +
      '<div class="fbs-h"><span class="fbk-ic">' + fbIc(f.ic, 22) + '</span><div class="fbs-ht"><h2 id="fbs-t">' + f.t + '</h2><p>' + f.s + '</p></div>' +
      '<button type="button" class="fbs-x" aria-label="Fermer" onclick="V2.fbFerme()">' + fbIc('x', 20) + '</button></div><div class="fbs-b">' + f.h + '</div></div>';
    document.body.appendChild(o);
    fbOv = document.documentElement.style.overflow; document.documentElement.style.overflow = 'hidden';
    document.addEventListener('keydown', fbClav, true);
    var p = o.querySelector('.fbs-p'); if (p) { p.focus(); rv2Glisse(p, '.fbs-h', function () { fbFerme(); }); }
  }
  function fbClav(e) {
    var p = document.querySelector('#fbs .fbs-p'); if (!p) return;
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fbFerme(); return; }
    if (e.key !== 'Tab') return;
    var l = [].slice.call(p.querySelectorAll('button,select,[href],input,[tabindex="0"]')).filter(function (x) { return x.offsetParent !== null; });
    if (!l.length) return;
    var a = document.activeElement, i = l.indexOf(a);
    if (e.shiftKey && (i <= 0)) { e.preventDefault(); l[l.length - 1].focus(); }
    else if (!e.shiftKey && (i === l.length - 1 || i < 0)) { e.preventDefault(); l[0].focus(); }
  }
  function fbFerme(sansFocus) {
    var o = document.getElementById('fbs'); if (!o) return;
    o.remove();
    document.documentElement.style.overflow = fbOv; document.removeEventListener('keydown', fbClav, true);
    if (!sansFocus && fbOp && fbOp.focus && document.body.contains(fbOp)) { try { fbOp.focus(); } catch (e) {} }
    if (sansFocus) fbOp = null;
  }
  V2.fbFerme = function () { fbFerme(); };
  V2.fbVoir = function () { var c = fbC; fbFerme(true); if (c) V2.go('produits', c.pid); };
  V2.fbEnvoyer = function (k) { var c = fbC; fbFerme(true); if (c) V2.pharmaTransmettre(c.pid, ['L:' + k]); };
  // 23/11/2026 — Will, sur iPhone : « ça devrait direct ouvrir au lieu de devoir fermer la fenêtre et de le voir ouvert le pdf ».
  // L'aperçu du PDF (#pdfp-modal, niveau 130) s'ouvrait SOUS la feuille (.fbs, niveau 9500) : on ferme la feuille d'abord, comme Voir et Envoyer.
  V2.fbPdf = function (k) { var c = fbC; fbFerme(true); if (c) V2.pharmaListPdf(c.pid, k); };
  V2.fbLgo = function (v) {
    var c = fbC; if (!c) return;
    c.sel = TX_LGO.some(function (l) { return l.s === v; }) ? v : '';
    var b = document.getElementById('fbs-lgo-go'), h = document.getElementById('fbs-lgo-h');
    if (b) { b.classList.toggle('is-off', !c.sel); b.setAttribute('aria-disabled', c.sel ? 'false' : 'true'); }
    if (h) h.hidden = !!c.sel;
  };
  V2.fbN = function (n) {
    var c = fbC; if (!c || TX_LGO_N.indexOf(+n) < 0) return;
    c.n = +n;
    [].forEach.call(document.querySelectorAll('#fbs .fbs-seg button'), function (b) { b.setAttribute('aria-pressed', String(b.textContent === 'TOP ' + n)); });
    var p = document.querySelector('.fbk-b[data-k="logiciel"] .fbk-pill'); if (p) p.textContent = 'TOP ' + n;
  };
  // le catalogue au format de son logiciel : la fenêtre « Transmettre » s'ouvre avec lui déjà coché (logiciel et taille choisis ici)
  V2.fbCatalogue = function () {
    var c = fbC; if (!c || !c.sel) return;
    var s = c.sel, n = c.n;
    fbFerme(true);
    V2.pharmaTransmettre(c.pid); V2.pharmaTxLgo(s); V2.pharmaTxLgoN(n); V2.pharmaTxCatalogue(c.pid, s);
  };

  function trancheRow(c, maxCa, ph) {
    var absent = c.ca <= 0;
    return '<tr' + (absent ? ' class="pha-absent"' : '') + '><td><span class="ph-tr-dot" style="background:' + c.color + '"></span><b>' + esc(c.label) + '</b>' + (c.sub ? ' <span class="pha-sub">' + esc(c.sub) + '</span>' : '') + '</td>' +
      '<td class="num">' + V2.fmtNum(c.refs) + '</td>' +
      '<td class="num"><b>' + V2.fmtEur(c.ca) + '</b><div class="pha-bar"><i style="width:' + (maxCa > 0 ? Math.max(c.ca > 0 ? 3 : 0, c.ca / maxCa * 100) : 0).toFixed(1) + '%;background:' + c.color + '"></i></div></td>' +
      '<td class="num">' + Math.round(c.part) + ' %</td>' +
      '<td class="num" style="color:var(--c-opp);font-weight:700">' + (c.mdl > 0 ? V2.fmtEur(c.mdl) : '—') + '</td>' +
      '<td class="num" style="color:var(--muted)">' + (c.mdl > 0 && c.ca > 0 ? (c.mdl / c.ca * 100).toFixed(1).replace('.', ',') + ' %' : '—') + '</td>' +
      (ph ? '' : '<td class="num">' + V2.fmtEur(c.netMoy) + '</td>' +
      '<td class="num">' + (absent ? (c.netMoy > 0 ? '<span class="pha-dn">absente</span>' : '—') : evoHtml(c.gap)) + '</td>') +
      '<td class="num">' + evoHtml(c.evo) + (ph ? '' : '<div class="pha-sub">réseau ' + evoHtml(c.netEvo) + '</div>') + '</td></tr>';
  }
  function analyseTranches(A, ph) {
    var maxCa = A.cats.reduce(function (m, c) { return Math.max(m, c.ca); }, 0);
    var rows = A.cats.map(function (c) { return trancheRow(c, maxCa, ph); }).join('');
    if (A.other.refs > 0) rows += '<tr><td><span class="ph-tr-dot" style="background:var(--muted-2)"></span>Hors catégories</td><td class="num">' + V2.fmtNum(A.other.refs) + '</td><td class="num"><b>' + V2.fmtEur(A.other.ca) + '</b></td><td class="num">' + Math.round(A.caTot > 0 ? A.other.ca / A.caTot * 100 : 0) + ' %</td><td class="num">—</td><td class="num">—</td>' + (ph ? '' : '<td class="num">—</td><td class="num">—</td>') + '<td class="num">—</td></tr>';
    // Total : la marge nette de l'officine, toutes tranches confondues. Le taux se lit
    // sur les achats qui ont réellement produit de la marge (princeps et biosimilaires remboursés).
    var totRefs = A.other.refs, totMarge = 0, caMarge = 0;
    A.cats.forEach(function (c) { totRefs += c.refs; totMarge += c.mdl; if (c.mdl > 0) caMarge += c.ca; });
    rows += '<tr style="border-top:1.5px solid var(--line)"><td><b>' + 'Total · marge du pharmacien' + '</b></td>' +   // 11/11/2026 — Façon 1 : « vous » côté pharmacien
      '<td class="num"><b>' + V2.fmtNum(totRefs) + '</b></td><td class="num"><b>' + V2.fmtEur(A.caTot) + '</b></td><td class="num">100 %</td>' +
      '<td class="num" style="color:var(--c-opp);font-weight:800">' + (totMarge > 0 ? V2.fmtEur(totMarge) : '—') + '</td>' +
      '<td class="num"><b>' + (caMarge > 0 ? (totMarge / caMarge * 100).toFixed(1).replace('.', ',') + ' %' : '—') + '</b></td>' +
      (ph ? '' : '<td class="num">—</td><td class="num">—</td>') + '<td class="num">—</td></tr>';
    var legende = '<div class="pha-sub pha-lu" style="padding:8px 18px 12px;line-height:1.5">' +
      'Marge du pharmacien sur les achats chez Intégral' + ' : <b>0,18 €</b> par boîte jusqu\'à 4,33 € · <b>4,2 %</b> de 4,33 à 468 € · ' +
      '<b>19,50 €</b> par boîte au-delà. Princeps et biosimilaires remboursés : génériques et non remboursés hors calcul, sauf les génériques qu\'Intégral facture comme princeps.</div>';
    var desk ='<div class="v2-card pha-card pha-desk" style="padding:0;overflow:hidden"><div class="pha-ch" style="padding:16px 18px 6px">' + (ph ? '<h3>Chiffre d’affaires par tranche de prix</h3><span class="pha-sub">' + esc(cl1PerA(A)) + ' · évolution : le dernier mois par rapport au précédent</span>' : '<h3>Son chiffre d’affaires par tranche de prix, face à l\'officine moyenne du réseau</h3><span class="pha-sub">écart : sa moyenne par mois par rapport à celle du réseau, ' + l1Fenetre(A) + ' (depuis sa première commande) · évolution : le dernier mois par rapport au précédent</span>') + '</div>' +
      '<div class="v2-cat-table-wrap" style="border-top:none"><table class="v2-table pha-table"><thead><tr><th>Tranche</th><th class="num">Produits</th><th class="num">Chiffre d’affaires sur ' + A.nAct + ' mois</th><th class="num">Part</th><th class="num">' + 'Marge du pharmacien' + '</th><th class="num">Taux</th>' + (ph ? '' : '<th class="num">Réseau par mois</th><th class="num">Écart</th>') + '<th class="num">Évolution</th></tr></thead><tbody>' + rows + '</tbody></table></div>' + legende + '</div>';
    // Téléphone : une ligne par tranche, dépliable sur son top 10
    var on = A.cats.filter(function (c) { return c.ca > 0; }).sort(function (x, y) { return y.ca - x.ca; });
    // 11/11/2026 — Façon 1 : même étiquette au téléphone (titre en clair, période, montants entiers au lieu de « 16 k »)
    var mob = '<div class="v2-card pha-card pha-mob"><div class="pha-ch"><h3>' + 'Chiffre d’affaires par tranche de prix' + '</h3><span class="pha-sub">' + esc(cl1PerA(A)) + ' · les 10 premiers produits en ouvrant une tranche</span></div>' +
      on.map(function (c, i) {
        return '<details class="pha-det"' + (i === 0 ? ' open' : '') + '><summary><span><span class="ph-tr-dot" style="background:' + c.color + '"></span>' + esc(c.label) + '</span><span class="cl1-num">' + V2.fmtEur(c.ca) + ' <span class="pha-sub">' + Math.round(c.part) + ' % du total</span> ' + ICO('chev', 14) + '</span></summary>' +
          '<div class="pha-bar" style="margin:0 0 8px"><i style="width:' + (maxCa > 0 ? (c.ca / maxCa * 100).toFixed(1) : 0) + '%;background:' + c.color + '"></i></div>' +
          c.top.map(function (t, j) { return '<div class="pha-r"><i>' + (j + 1) + '</i><span>' + esc(t.designation) + '</span><b class="mono">' + V2.fmtEur(t.ca) + '</b></div>'; }).join('') +
          '<div class="pha-sub" style="padding:2px 0 8px">' + (c.mdl > 0 ? 'marge du pharmacien ' + V2.fmtEur(c.mdl) + ' · ' : '') + (ph ? '' : 'réseau ' + V2.fmtEur(c.netMoy) + ' par mois · ' + evoHtml(c.gap) + ' · ') + 'évolution sur un mois ' + evoHtml(c.evo) + (ph ? '' : ' (réseau ' + evoHtml(c.netEvo) + ')') + '</div></details>';
      }).join('') +
      (ph ? '' : A.cats.filter(function (c) { return c.ca <= 0 && c.netMoy > 0; }).map(function (c) { return '<div class="pha-r pha-r1"><span><span class="ph-tr-dot" style="background:' + c.color + '"></span>' + esc(c.label) + '</span><b class="pha-dn">absente</b><span class="pha-sub" style="grid-column:1/-1">le réseau en fait ' + V2.fmtEur(c.netMoy) + '/mois</span></div>'; }).join('')) +
    legende + '</div>';
    return desk + mob;
  }

  // ── Parts par catégorie, MOIS PAR MOIS (demande Will 04/09/2026 : « il faut vraiment que
  // sur les clients on voit les parts mois par mois d'évolution sur les catégories,
  // notamment les biosimilaires »). Une tuile par catégorie : barres = sa part du CA du
  // mois, tiret gris = part de la même catégorie dans le CA du réseau ce mois-là.
  function fmtPart(v) {
    if (v == null) return '—';
    var r = v < 9.95 ? Math.round(v * 10) / 10 : Math.round(v);
    return String(r).replace('.', ',');
  }
  function ptsHtml(d) {
    if (d == null) return '<span class="pha-flat">—</span>';
    var r = Math.round(d * 10) / 10;
    var c = r > 0.5 ? 'pha-up' : (r < -0.5 ? 'pha-dn' : 'pha-flat');
    return '<span class="' + c + ' cl1-num">' + (r > 0 ? '+' : '') + String(r).replace('.', ',') + ' point' + (Math.abs(r) >= 2 ? 's' : '') + '</span>';   // 11/11/2026 — Façon 1 : « pts » écrit en entier
  }
  // Unité de la carte : 'part' (% du CA du mois) · 'eur' (CA net) · 'vol' (boîtes)
  // (Will, 04/09/2026 : « j'aimerais aussi voir [...] en terme de valeur et de volume »)
  var partsUnit = 'part';
  V2.pharmaPartsUnit = function (u) { partsUnit = u; if (!l1MajTout()) V2.render(); };
  function partTileSvg(c, pts, unit, ph) {
    var n = pts.length; if (!n) return '';
    var vals = unit === 'eur' ? c.caByM : (unit === 'vol' ? c.qByM : c.partByM);
    var withNet = unit === 'part' && !c.sansReseau && !ph;   // en € / boîtes, l'échelle réseau n'est pas comparable
    var w = 300, h = 100, padT = 8, padB = 4, padS = 4;
    var W = w - padS * 2, H = h - padT - padB, base = padT + H;
    var max = unit === 'part' ? 1 : 0;
    vals.forEach(function (v) { if (v != null && v > max) max = v; });
    if (withNet) c.netPartByM.forEach(function (v) { if (v > max) max = v; });
    max = (max || 1) * 1.18;
    var bw = Math.min(24, W / n * 0.56);
    var xc = function (i) { return padS + (i + 0.5) * (W / n); };
    var yv = function (v) { return base - Math.max(0, v) / max * H; };
    var quoi = unit === 'eur' ? 'CA net' : (unit === 'vol' ? 'Boîtes' : 'Part dans le CA');
    var g = '<svg class="pha-part-ch" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(quoi + ' — ' + c.label) + ', mois par mois">' +
      '<line x1="' + padS + '" x2="' + (w - padS) + '" y1="' + base + '" y2="' + base + '" stroke="rgba(16,19,28,.14)"/>';
    // 11/11/2026 — Façon 1 : barres et tirets réseau seulement ; plus de chiffre ni d'initiale de mois de 9,5 px dans la tuile
    // (illisibles une fois la tuile réduite) : la durée et les valeurs des deux bouts sont écrites sous la tuile, en texte de la page.
    pts.forEach(function (p, i) {
      var v = vals[i], x = xc(i);
      if (v != null) {
        var y = yv(v);
        if (v > 0) g += '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (base - y).toFixed(1) + '" rx="2.5" fill="' + c.color + '" opacity=".9"/>';
      }
      if (withNet) {
        var ny = yv(c.netPartByM[i]);
        g += '<line x1="' + (x - bw / 2 - 3).toFixed(1) + '" x2="' + (x + bw / 2 + 3).toFixed(1) + '" y1="' + ny.toFixed(1) + '" y2="' + ny.toFixed(1) + '" stroke="#7A8299" stroke-width="1.8" stroke-dasharray="3 2"/>';
      }
    });
    return g + '</svg>';
  }
  function analyseParts(A, ph) {
    if (A.n < 2) return '';
    // Une catégorie jamais commandée n'encombre pas la fiche — sauf les biosimilaires,
    // toujours visibles (c'est le combat commercial du moment) : 0 % face au tiret réseau.
    var show = A.cats.filter(function (c) { return c.ca > 0 || c.key === 'biosim'; });
    if (A.autres) show.push(A.autres);   // 12/10/2026 — « Autres produits » : dernière tuile, sans repère réseau
    if (!show.length) return '';
    var unit = partsUnit;
    var tiles = show.map(function (c) {
      var netLast = c.netPartByM.length ? c.netPartByM[c.netPartByM.length - 1] : null;
      var vals = unit === 'eur' ? c.caByM : (unit === 'vol' ? c.qByM : c.partByM);
      var act = vals.filter(function (v) { return v != null; });
      var lastV = act.length ? act[act.length - 1] : null;
      var prevV = act.length >= 2 ? act[act.length - 2] : null;
      var headVal, deltaTxt;
      if (unit === 'part') {
        headVal = fmtPart(c.partLast) + '<small> %</small>';
        deltaTxt = ptsHtml(c.partEvo);
      } else {
        headVal = lastV == null ? '—'
          : (unit === 'eur' ? V2.fmtEur(lastV) : V2.fmtNum(lastV) + '<small> boîtes</small>');
        deltaTxt = evoHtml((lastV != null && prevV != null) ? pctOf(lastV, prevV) : null);
      }
      // 11/11/2026 — Façon 1 « L'étiquette » : « vs mois préc. » → « par rapport à juil. » ; sous le mini-graphique, sa durée et ses deux valeurs d'extrémité, lisibles.
      var fv = function (v) { return v == null ? '—' : unit === 'part' ? fmtPart(v) + ' %' : unit === 'eur' ? V2.fmtEur(v) : V2.fmtNum(v) + ' boîtes'; };
      var iA = -1, iZ = -1; vals.forEach(function (v, i) { if (v != null) { if (iA < 0) iA = i; iZ = i; } });
      var pv = iZ > 0 ? A.pts[iZ - 1] : null;
      var bout = iA >= 0 ? '<div class="cl1-bouts"><span>' + esc(CL1_MC[A.pts[iA].mk % 12]) + ' <b>' + fv(vals[iA]) + '</b></span><span class="cl1-duree">' + (iZ - iA + 1) + ' mois</span><span>' + esc(CL1_MC[A.pts[iZ].mk % 12]) + ' <b>' + fv(vals[iZ]) + '</b></span></div>' : '';
      return '<div class="pha-part' + (c.key === 'biosim' ? ' pha-part-bio' : '') + '">' +
        '<div class="pha-part-hd"><span class="pha-part-t"><span class="ph-tr-dot" style="background:' + c.color + '"></span>' + esc(c.label) + '</span>' +
          '<span class="pha-part-v cl1-num">' + headVal + '</span></div>' +
        '<div class="pha-part-sub">' + deltaTxt + ' <span class="pha-sub">par rapport à ' + esc(pv ? cl1MoisK(pv.mk).replace(/ \d+$/, '') : 'le mois précédent') + (unit === 'part' && !c.sansReseau && !ph ? ' · réseau : ' + fmtPart(netLast) + ' %' : '') + '</span>' +
          (unit === 'part' && !c.sansReseau && !ph ? ' ' + V2.cl1Mot(c.partLast, netLast, { sens: 0 }) : '') + '</div>' +
        partTileSvg(c, A.pts, unit, ph) + bout +
      '</div>';
    }).join('');
    var sub = unit === 'part'
      ? (ph ? 'part de chaque famille dans le chiffre d’affaires du mois, ' + esc(cl1PerA(A)) : 'part de chaque famille dans son chiffre d’affaires du mois, ' + esc(cl1PerA(A)) + ' · <i class="pha-net-dash"></i> = part de la famille dans le chiffre d’affaires du réseau, même mois')
      : (unit === 'eur' ? 'chiffre d’affaires net hors taxes de chaque famille, mois par mois, ' + esc(cl1PerA(A)) : 'boîtes commandées dans chaque famille, mois par mois, ' + esc(cl1PerA(A)));
    var btn = function (val, lbl) {
      return '<button class="pha-part-btn' + (unit === val ? ' on' : '') + '" aria-pressed="' + (unit === val) + '" onclick="V2.pharmaPartsUnit(\'' + val + '\')">' + lbl + '</button>';
    };
    return '<div class="v2-card pha-card"><div class="pha-ch pha-parts-head"><div><h3>Par catégorie, mois par mois</h3>' +
      '<span class="pha-sub">' + sub + '</span></div>' +
      '<div class="pha-part-seg">' + '<span class="v2-past-l">Afficher :</span>' + btn('part', 'Part en %') + btn('eur', 'Chiffre d’affaires') + btn('vol', 'Boîtes') + '</div></div>' +
      '<div class="pha-parts">' + tiles + '</div></div>';
  }

  function analyseTop5(A) {
    var on = A.cats.filter(function (c) { return c.top.length; }).sort(function (x, y) { return y.ca - x.ca; });
    if (!on.length) return '';
    var cur = on.filter(function (c) { return c.key === top5Cat; })[0] || on[0];
    return '<div class="v2-card pha-card pha-desk"><div class="pha-ch"><h3>Top 10 par catégorie</h3><span class="pha-sub">' + 'produits les plus achetés en valeur, ' + esc(cl1PerA(A)) + '</span></div>' +
      '<div class="pha-tabs"><span class="v2-past-l">Famille de produits :</span>' + on.map(function (c) { return '<button class="pha-tab' + (c.key === cur.key ? ' on' : '') + '" aria-pressed="' + (c.key === cur.key) + '" onclick="V2.pharmaTop5Cat(\'' + c.key + '\')"><span class="ph-tr-dot" style="background:' + c.color + '"></span>' + esc(c.label.replace('Princeps · ', '')) + '</button>'; }).join('') + '</div>' +
      cur.top.map(function (t, i) { return '<div class="pha-r"><i>' + (i + 1) + '</i><span>' + esc(t.designation) + '</span><b class="cl1-num">' + V2.fmtEur(t.ca) + ' <small>· ' + V2.fmtNum(t.qte) + ' boîte' + (t.qte > 1 ? 's' : '') + '</small></b></div>'; }).join('') +
      '<div class="pha-sub" style="margin-top:6px">' + V2.fmtNum(cur.nbRefs) + ' produit' + (cur.nbRefs > 1 ? 's' : '') + ' commandé' + (cur.nbRefs > 1 ? 's' : '') + ' dans cette catégorie</div></div>';
  }

  // ── « Ne commande plus » (remontée de Florent, 07/10/2026) : ce qu'elle commandait régulièrement et qui
  // manque dans son dernier mois complet. La MÊME règle que la rubrique « Ses achats » du brief
  // (V2.briefOfficine.nePlusCommandes), les mêmes catégories que le Top 10, toutes les lignes.
  // Produits interrompus, rangés par famille avec leur montant et leurs boîtes par mois (partagé : chapitre 2 et bandeau du premier écran au téléphone)
  function nePlusParCat(np, ventes) {
    var bIdx = benchIndex(), suivi = {}, ca = {}, q = {};
    np.lignes.forEach(function (l) { suivi[l.cip] = 1; });
    ventes.forEach(function (s) { var c = String(s.artCode || ''); if (suivi[c]) { ca[c] = (ca[c] || 0) + (s.mntNetHt || 0); q[c] = (q[c] || 0) + (s.qte || 0); } });
    var parCat = {}, classees = 0, cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null;
    np.lignes.forEach(function (l) {
      var b = bIdx.get(l.cip), cat = classify(b, l.cip);
      if (!cat) return;
      var nb = Math.max(1, Object.keys(l.mois).length);
      (parCat[cat] || (parCat[cat] = [])).push({ designation: (b && b.designation) || (cc && cc[l.cip] && cc[l.cip].d) || l.cip, mois: l.mois, nb: nb, dernier: l.dernier, caMois: (ca[l.cip] || 0) / nb, qMois: (q[l.cip] || 0) / nb });
      classees++;
    });
    return { parCat: parCat, classees: classees };
  }
  var nePlusCat = null;
  V2.pharmaNePlusCat = function (key) { nePlusCat = key; if (!l1MajTout()) V2.render(); };
  function analyseNePlus(pid) {
    if (!V2.briefOfficine || !V2.briefOfficine.nePlusCommandes) return '';
    var ventes = pharmaSalesAll(pid);   // tous commerciaux : le fichier d'un seul inventerait des absences
    if (!ventes.length) return '';
    var np = V2.briefOfficine.nePlusCommandes(ventes), moisFr = V2.briefOfficine.moisFr;
    var carte = function (sous, corps) {
      return '<div class="v2-card pha-card pha-np"><div class="pha-ch"><span class="pha-sub">' + sous + '</span></div>' + corps + '</div>';
    };
    if (!np.connu) {
      return carte('habitudes interrompues', '<div class="pha-sub">' + (np.avant.length < 4
        ? 'Pas assez de mois de commandes connus pour repérer une habitude.'
        : 'Aucune commande enregistrée en ' + esc(moisFr(np.fin)) + ' : impossible de distinguer un produit abandonné d\'un mois sans commande.') + '</div>');
    }
    var sous = 'commandé au moins 4 mois sur les ' + np.avant.length + ' précédents, absent en ' + esc(moisFr(np.fin));
    var pc = nePlusParCat(np, ventes), parCat = pc.parCat, classees = pc.classees;
    if (!classees) {
      return carte(sous, '<div class="pha-sub">' + (np.lignes.length
        ? V2.fmtNum(np.lignes.length) + ' référence' + (np.lignes.length > 1 ? 's interrompues' : ' interrompue') + ', hors des catégories suivies.'
        : 'Tout ce qui se commandait régulièrement a été recommandé en ' + esc(moisFr(np.fin)) + '.') + '</div>');
    }
    var somme = function (rows) { return rows.reduce(function (t, r) { return t + r.caMois; }, 0); };
    var on = CATS.filter(function (c) { return parCat[c.key]; }).sort(function (x, y) { return somme(parCat[y.key]) - somme(parCat[x.key]); });
    var cur = on.filter(function (c) { return c.key === nePlusCat; })[0] || on[0];
    var rows = parCat[cur.key].sort(function (x, y) { return y.caMois - x.caMois; });
    // 11/11/2026 — Façon 1 « L'étiquette » : la rangée de points ●●●○ devient une phrase (combien de mois sur combien), « u » → « boîtes »,
    // et « par mois » dit sur combien de mois il est calculé (la moyenne de ses mois de commande).
    var nAv = np.avant.length;
    var ligne = function (r, i) {
      var nbAv = np.avant.filter(function (m) { return r.mois[m]; }).length;
      return '<div class="pha-r cl1-np"><i>' + (i + 1) + '</i><span>' + esc(r.designation) +
        '<span class="pha-np-s">commandé ' + nbAv + ' mois sur les ' + nAv + ' précédents · dernière commande : ' + esc(moisFr(r.dernier)) + '</span></span>' +
        '<b class="cl1-num">' + V2.fmtEur(r.caMois) + ' par mois<small>' + V2.fmtNum(Math.round(r.qMois)) + ' boîte' + (Math.round(r.qMois) > 1 ? 's' : '') + ' par mois</small></b></div>';
    };
    return carte(sous,
      '<div class="pha-tabs"><span class="v2-past-l">Famille de produits :</span>' + on.map(function (c) { return '<button class="pha-tab' + (c.key === cur.key ? ' on' : '') + '" aria-pressed="' + (c.key === cur.key) + '" onclick="V2.pharmaNePlusCat(\'' + c.key + '\')"><span class="ph-tr-dot" style="background:' + c.color + '"></span>' + esc(c.label.replace('Princeps · ', '')) + '<span class="v2-compte">' + parCat[c.key].length + '</span></button>'; }).join('') + '</div>' +
      rows.slice(0, 4).map(ligne).join('') +
      (rows.length > 4 ? '<details class="pha-np-plus"><summary>Voir les ' + (rows.length - 4) + ' autres</summary>' + rows.slice(4).map(function (r, i) { return ligne(r, i + 4); }).join('') + '</details>' : '') +
      '<div class="pha-sub" style="margin-top:6px">' + V2.fmtNum(rows.length) + ' produit' + (rows.length > 1 ? 's interrompus' : ' interrompu') + ' dans cette famille · environ ' + V2.fmtEur(somme(rows)) + ' par mois au total, moyenne des mois commandés' +
        (np.lignes.length > classees ? ' · ' + V2.fmtNum(np.lignes.length - classees) + (np.lignes.length - classees > 1 ? ' autres produits interrompus' : ' autre produit interrompu') + ' hors des familles suivies' : '') + '</div>');
  }

  // ══════════════════════════════════════════════════════════════════════════
  // FICHE « MENU » — maquette 8 retenue par Will (09/10/2026, remplace la 1b jugée « trop complexe »)
  // À gauche : carte d'identité courte + menu de rubriques ; à droite : UNE rubrique à plat
  // (Résumé, À proposer, Commandes, Catégories, Ne commande plus, Meilleurs produits, Fiche, Notes,
  // puis, REPLIÉ, « Tout le détail » : les blocs d'avant, contenu inchangé).
  // Changer de rubrique, de base de comparaison, déplier une catégorie ou passer en vue
  // « À montrer au pharmacien » se fait SUR PLACE (jamais V2.render) : la page ne remonte pas.
  // ══════════════════════════════════════════════════════════════════════════
  var NB = ' ';
  var MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  // État de la fiche affichée. Remis à zéro quand on change d'officine (la vue pharmacien n'est PAS retenue).
  var L1 = { pid: null, A: null, G: null, dataR: null, dataG: null, nom: '', b: 'reseau', ouv: {}, vu: {}, vue: 'commercial', rub: 'resume', ecran: 'liste', tous: { neplus: false, meilleurs: false }, edit: false, k: 0, np: null, marge: 0, hasGrp: false, nR: 0, nG: 0 };

  function l1Nb(n) { return Math.round(n).toLocaleString('fr-FR').replace(/[   ]/g, NB); }
  function l1Eur(n) { return l1Nb(n) + NB + '€'; }
  function l1Pct(n) { return l1Nb(n) + NB + '%'; }
  function l1Moy(arr, i0) { var s = 0, k = 0; for (var i = i0; i < arr.length; i++) { s += arr[i] || 0; k++; } return k ? s / k : 0; }
  function l1MoisAn(mk) { return MOIS_LONG[mk % 12] + ' ' + Math.floor(mk / 12); }
  function l1Pl(n, un, plu) { return n + NB + (n > 1 ? plu : un); }
  function l1Rang(n) { return n === 1 ? '1er' : n + 'e'; }
  // « 2026-05 » → « mai 2026 »
  function l1YmLong(ym) { var p = String(ym || '').split('-'); return p.length < 2 ? String(ym || '') : MOIS_LONG[+p[1] - 1] + ' ' + p[0]; }
  // « de juin à août 2026 », « d’avril à août 2026 » : la fenêtre sur laquelle la moyenne de l'officine est comptée
  function l1De(mois) { return (/^[aeiouéh]/.test(mois) ? 'd’' : 'de ') + mois; }
  function l1Fenetre(A) {
    var a = A.debut, b = A.last; if (!a || !b) return '';
    var ya = Math.floor(a.mk / 12), yb = Math.floor(b.mk / 12);
    return l1De(MOIS_LONG[a.mk % 12] + (ya !== yb ? ' ' + ya : '')) + ' à ' + MOIS_LONG[b.mk % 12] + ' ' + yb;
  }
  // « de janvier à août 2026 » : tous les mois chargés (base des listes à proposer)
  function l1FenetreReseau(A) {
    // les listes se fondent sur TOUS les mois chargés du réseau, pas sur la fenêtre de cette officine
    var tm = networkByCat().months, a = tm[0], b = tm[tm.length - 1]; if (!a || !b) return '';
    var ya = Math.floor(a.mk / 12), yb = Math.floor(b.mk / 12);
    return l1De(MOIS_LONG[a.mk % 12] + (ya !== yb ? ' ' + ya : '')) + ' à ' + MOIS_LONG[b.mk % 12] + ' ' + yb;
  }
  function l1PeriodeMoy(A) { return 'en moyenne par mois, ' + l1Fenetre(A); }
  function l1PeriodeCumul(A) { return 'en cumul sur ' + l1Pl(A.nAct, 'mois', 'mois'); }

  // Par catégorie : calculé à la première demande seulement (classer chaque ligne coûte).
  function l1GroupeCats(G) {
    if (G.cat) return G.cat;
    var bIdx = benchIndex(), idx = salesIndex(), sum = {}, pos = {};
    CATS.forEach(function (c) { sum[c.key] = G.mks.map(function () { return 0; }); });
    G.mks.forEach(function (mk, i) { pos[mk] = i; });
    G.set.forEach(function (p) {
      if (V2.estReste(p)) return;
      var rows = idx[p]; if (!rows) return;
      for (var j = 0; j < rows.length; j++) {
        var s = rows[j]; if (!s.month || !s.year) continue;
        var i = pos[s.year * 12 + (s.month - 1)]; if (i == null) continue;
        var cip = String(s.artCode || ''), b = cip ? bIdx.get(cip) : null, cat = classify(b, cip);
        if (cat && sum[cat]) sum[cat][i] += (s.mntNetHt || 0);
      }
    });
    var out = {};
    CATS.forEach(function (c) { out[c.key] = sum[c.key].map(function (v, i) { return G.n[i] >= 2 ? v / G.n[i] : 0; }); });
    return (G.cat = out);
  }
  // Une base de comparaison : « le réseau » ou « son groupement d'achat ».
  function l1Ref(k) {
    var A = L1.A, G = L1.G, grp = (k === 'groupement' && !!G), nom = A.grpName;
    return {
      k: grp ? 'groupement' : 'reseau',
      court: grp ? nom : 'Le réseau',
      long: grp ? 'l’officine moyenne de son groupement d’achat (' + nom + ')' : 'l’officine moyenne du réseau',
      etiq: grp ? 'L’officine moyenne de ' + nom : 'L’officine moyenne du réseau',
      trait: grp ? 'Moyenne de ' + nom : 'Moyenne du réseau',
      que: grp ? nom : 'le réseau',
      serie: grp ? G.avg : A.pts.map(function (p) { return p.net; }),
      moy: grp ? l1Moy(G.avg, A.i0) : A.netMoy,
      catSerie: function (c) { return grp ? l1GroupeCats(G)[c.key] : c.netByM; },
      catMoy: function (c) { return grp ? l1Moy(l1GroupeCats(G)[c.key], A.i0) : c.netMoy; }
    };
  }

  function l1CatLabel(key) { if (key === NOUV.key) return NOUV.label; for (var i = 0; i < CATS.length; i++) { if (CATS[i].key === key) return CATS[i].label; } return key; }

  // ── Les 5 premiers produits d'une liste, toutes catégories confondues ──
  function l1Premiers(data) {
    var all = []; (data.cats || []).forEach(function (o) { o.rows.forEach(function (r) { all.push({ r: r, cat: o.cat.key }); }); });
    // par part des pharmacies (une nouveauté du listing groupement se compte sur le réseau : r.sur)
    var part = function (r) { var t = r.sur || data.total; return t ? r.sortie / t : 0; };
    all.sort(function (x, y) { return part(y.r) - part(x.r) || y.r.sortie - x.r.sortie || y.r.qte - x.r.qte; });
    return all;
  }
  function l1PartDes(r, total) { var t = r.sur || total; return t ? Math.min(100, Math.round(r.sortie / t * 100)) : 0; }
  // Part des pharmacies de la référence qui commandent le produit, en texte (« 40 % », « < 1 % »). Même calcul que l1PartDes.
  function partTxt(r, total) { var p = l1PartDes(r, total); return (r.sortie > 0 && p < 1) ? '< 1' + NB + '%' : p + NB + '%'; }
  function l1NomProduit(r) { return esc(cap((r.designation || '').toLowerCase())); }

  // ═════════ Rendu « menu » (maquette 8 retenue par Will, 09/10/2026) — préfixe l8- ═════════
  // Une carte d'identité courte, un menu de rubriques à gauche, UNE rubrique à droite, à plat.
  // Aucun calcul ne change : les fonctions de données (analyseData, l1Ref, listes) servent telles quelles.
  var L8_IC = {
    resume: '<path d="M22 12h-4l-3 9L9 3l-3 9H2"/>',
    proposer: '<circle cx="12" cy="12" r="10"/><path d="M12 8v8M8 12h8"/>',
    commandes: '<path d="M12 20V10M18 20V4M6 20v-4"/>',
    categories: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/>',
    neplus: '<path d="m22 17-8.5-8.5-5 5L2 7"/><path d="M16 17h6v-6"/>',
    meilleurs: '<path d="m12 2 3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.3-6.2 3.3L7 14.2 2 9.3l6.9-1z"/>',
    tout: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    chev: '<path d="m9 18 6-6-6-6"/>',
    tel: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2z"/>',
    mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>',
    rdv: '<rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
    oeil: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/>',
    haut: '<path d="M12 19V5M5.5 11.5 12 5l6.5 6.5"/>', bas: '<path d="M12 5v14M5.5 12.5 12 19l6.5-6.5"/>',
    pdf: '<path d="M12 3v12M7 10l5 5 5-5M5 21h14"/>',
    excel: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 10h18M3 15h18M9 4v16"/>',
    todo: '<circle cx="12" cy="12" r="10"/><path d="m9 12 2 2 4-4"/>', joint: '<path d="m21.4 11.1-9.2 9.2a6 6 0 0 1-8.5-8.5l9.2-9.2a4 4 0 0 1 5.7 5.7l-9.2 9.2a2 2 0 0 1-2.8-2.8l8.5-8.5"/>', cata: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6M12 18v-6M9 15l3 3 3-3"/>', envoi: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>', ecran: '<rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/>'
  };
  function l8Ic(k, s) { s = s || 20; return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + L8_IC[k] + '</svg>'; }
  // Les rubriques, dans l'ordre du menu. [clé, mot, interne ?]
  var L8_RUB = [['resume', 'Résumé'], ['proposer', 'À proposer'], ['commandes', 'Commandes'], ['categories', 'Catégories'], ['neplus', 'Ne commande plus'], ['meilleurs', 'Meilleurs produits'], ['tout', 'Tout le détail', 1]];

  // Écart d'une valeur face à un repère (règle R7) : rapport ≥ 2 → « 6,3 fois plus » ; sinon « + 23 % » / « − 17 % ».
  function l8Ecart(a, ref) {
    if (!(ref > 0)) return null;
    var r = a / ref;
    if (r >= 2) return { t: r.toFixed(1).replace('.', ',') + NB + '<span class="l8-fp">fois' + NB + 'plus</span>', c: 'pha-up', e: (r - 1) * 100, f: 1 };
    var p = Math.round((r - 1) * 100);
    if (p === 0) return { t: 'Égal', c: 'pha-flat', e: 0 };
    return { t: (p < 0 ? '−' : '+') + NB + Math.abs(p) + NB + '%', c: p < 0 ? 'pha-dn' : 'pha-up', e: p };
  }
  function l8Fleche(e) { return e && e.e !== 0 ? l8Ic(e.e < 0 ? 'bas' : 'haut', 16) : ''; }
  function l8Vide(t) { return '<p class="l8-vide">' + t + '</p>'; }
  function l8MoisCourt(mk) { return MOIS_LONG[mk % 12]; }

  // Texte derrière le « ? » (jamais à l'écran en permanence)
  function l8AideBase() {
    var A = L1.A, R = l1Ref(L1.b), t = 'Les écarts se lisent face à ' + R.long + ', ' + l1Fenetre(A) + '.';
    if (A.n >= 2) { var k = Math.min(4, A.n - 1), ex = A.pts[A.n - k]; t += ' Sa moyenne se compte depuis sa première commande : une officine arrivée en ' + MOIS_LONG[ex.mk % 12] + ' est comparée sur ses ' + k + ' mois, pas sur ' + A.n + '.'; }
    return t + ' La moyenne des officines qui ont commandé ce mois-là, toutes régions confondues.';
  }
  function l8Tete(titre, droite, aide) {
    return '<div class="l8-tete"><h2 class="l8-t">' + titre + '</h2><div class="l8-tete-d">' + (droite || '') +
      (aide ? '<button type="button" class="l8-aide" aria-label="Qu’est-ce que c’est ?" aria-expanded="false" onclick="V2.pharmaL.aide(this)"><span aria-hidden="true">?</span></button>' : '') + '</div></div>' +
      (aide ? '<p class="l8-aide-txt" hidden>' + esc(aide) + '</p>' : '');
  }
  // Sélecteur « Face à » : la comparaison se dit UNE fois, ici (R1)
  function l8Face() {
    if (!L1.G) return '<span class="l8-fl">Face à</span><b class="l8-ref">Le réseau</b>';
    var b = function (k, txt) { return '<button type="button" class="l8-seg-b" aria-pressed="' + (L1.b === k ? 'true' : 'false') + '" onclick="V2.pharmaL.base(\'' + k + '\')">' + esc(txt) + '</button>'; };
    return '<span class="l8-fl">Face à</span><div class="l8-seg" role="group" aria-label="Face à">' + b('reseau', 'Le réseau') + b('groupement', L1.A.grpName) + '</div>';
  }

  // Haut de la page « Stats » : le « Face à » et son « ? », écrits UNE fois pour toutes les rubriques
  function l8TeteStats() {
    return '<div class="l8-st-tete"><div class="l8-tete-d">' + l8Face() +
      '<button type="button" class="l8-aide" aria-label="Qu’est-ce que c’est ?" aria-expanded="false" onclick="V2.pharmaL.aide(this)"><span aria-hidden="true">?</span></button></div>' +
      '<p class="l8-aide-txt" hidden>' + esc(l8AideBase()) + '</p></div>';
  }

  // ── Résumé : un grand chiffre, la courbe, trois repères sans cadre
  function l8Resume() {
    var A = L1.A, R = l1Ref(L1.b), last = A.last, prev = A.prev, h = l8Tete('Résumé');
    if (A.nAct === 0) return h + l8Vide('Aucune commande enregistrée pour cette officine.');
    var e = l8Ecart(A.caMoy, R.moy);
    // Le grand chiffre EST l'afficheur de la courbe : au repos la moyenne par mois ; au geste, le montant du mois lu
    h += '<div class="l8-grand"><span class="l8-n"><span id="l8-gv" data-vers="' + Math.round(A.caMoy) + '" data-fmt="n" data-dl="40" data-du="' + (L8_TR - 20) + '">' + l1Nb(A.caMoy) + '</span><small>' + NB + '€</small></span><span class="l8-u" id="l8-gu">par mois</span>' +
      '<span class="l8-puce ' + (e ? e.c : 'pha-flat') + '" id="l8-gp"' + (e ? '' : ' hidden') + '>' + (e ? l8Fleche(e) + e.t : '') + '</span></div>';
    h += '<div class="l8-graph" id="l8-graph"></div>';
    var evo = (last && prev && prev.ca > 0) ? l8Ecart(last.ca, prev.ca) : null;
    h += '<div class="l8-reps">' +
      '<div class="l8-rep"><div class="l8-rl">En ' + (last ? l8MoisCourt(last.mk) : '—') + '</div><div class="l8-rv" data-vers="' + Math.round(last ? last.ca : 0) + '" data-dl="250" data-du="700">' + l1Eur(last ? last.ca : 0) + '</div>' +
        '<div class="l8-rt ' + (evo ? evo.c : 'pha-flat') + '">' + (evo ? evo.t + NB + 'sur' + NB + l8MoisCourt(prev.mk) : (prev ? 'Pas de commande en ' + l8MoisCourt(prev.mk) : '')) + '</div></div>' +
      '<div class="l8-rep"><div class="l8-rl">Cumul</div><div class="l8-rv" data-vers="' + Math.round(A.caTot) + '" data-dl="340" data-du="700">' + l1Eur(A.caTot) + '</div><div class="l8-rt pha-flat">sur ' + l1Pl(A.nAct, 'mois', 'mois') + '</div></div>' +
      '<div class="l8-rep" id="l8-rep-place">' + l8PlaceHtml() + '</div>' +
      '</div>';
    return h;
  }
  // Le bloc « Sa place » (se met à jour sur place quand « Face à » change)
  function l8PlaceHtml() {
    var place = l8Place();
    return place ? '<div class="l8-rl">Sa place</div><div class="l8-rv l8-rv-mots">' + place.mots + '</div><div class="l8-rt pha-flat">' + place.sous + '</div>' +
      '<div class="l8-rt l8-interne">' + place.rang + '</div>' : '';
  }
  // Sa place : en mots (tiers) ; le rang chiffré est interne
  function l8Place() {
    var A = L1.A, grp = (L1.b === 'groupement' && A.grpRank && A.nGrp > 1 && A.grpName);
    var rang = grp ? A.grpRank : A.rank, tot = grp ? A.nGrp : A.nOff;
    if (!rang || !tot) return null;
    var t = rang / tot, mots = t <= 1 / 3 ? 'Premier tiers' : (t <= 2 / 3 ? 'Deuxième tiers' : 'Dernier tiers');
    return { mots: mots, sous: grp ? 'de son groupement' : 'du réseau', rang: 'Rang : <span class="mono">' + l1Rang(rang) + '</span> sur <span class="mono">' + l1Nb(tot) + '</span>' };
  }

  // ── À proposer : les deux listes (réseau, groupement d'achat) côte à côte, chacune avec ses actions
  function l8Proposer() {
    var A = L1.A, pid = String(L1.pid).replace(/[^0-9A-Za-z_-]/g, '');
    var cols = [['reseau', 'Le réseau', L1.dataR, L1.nR]];
    if (L1.hasGrp) cols.push(['groupement', A.grpName, L1.dataG, L1.nG]);
    var aide = L1.hasGrp
      ? 'Deux listes, chacune fondée sur ce que commandent les officines de ' + (L1.vue === 'pharmacien' ? 'votre' : 'sa') + ' base : celles du réseau, et celles de ' + A.grpName + ', ' + l1FenetreReseau(A) + '. Le pourcentage est la part des officines qui commandent le produit.'
      : 'Fondée sur ce que commandent les officines du réseau, ' + l1FenetreReseau(A) + '. Le pourcentage est la part des officines qui commandent le produit.';
    var voir = V2.pages.produits ? '<button type="button" class="l8-btn l8-btn-pri" aria-label="Voir la liste à l’écran" onclick="V2.go(\'produits\', \'' + pid + '\')">' + l8Ic('ecran', 18) + 'Voir</button>' : '';
    var h = l8Tete('À proposer', voir, aide) + '<div class="l8-2l' + (cols.length > 1 ? ' l8-2l-deux' : '') + '">';
    cols.forEach(function (c) {
      var sc = c[0], data = c[2], n = c[3];
      h += '<div class="l8-liste"><h3 class="l8-lnom">' + esc(c[1]) + '</h3>';
      if (n <= 0) { h += l8Vide('Rien à lui proposer sur cette base.') + '</div>'; return; }
      h += '<div class="l8-pcompte"><div class="l8-pn">' + l1Nb(n) + '<small>produits</small></div><div class="l8-pacts">' +
        '<button type="button" class="l8-btn l8-interne" aria-label="Télécharger la liste en PDF : ' + esc(c[1]) + '" onclick="V2.pharmaListPdf(\'' + pid + '\',\'' + sc + '\')">' + l8Ic('pdf', 18) + 'PDF</button>' +
        '<button type="button" class="l8-btn l8-interne" aria-label="Télécharger la liste en Excel : ' + esc(c[1]) + '" onclick="V2.pharmaListXlsx(\'' + pid + '\',\'' + sc + '\')">' + l8Ic('excel', 18) + 'Excel</button>' +
        '<button type="button" class="l8-btn l8-interne" aria-label="Envoyer la liste au pharmacien : ' + esc(c[1]) + '" onclick="V2.pharmaTransmettre(\'' + pid + '\',[\'L:' + sc + '\'])">' + l8Ic('envoi', 18) + 'Envoyer</button></div></div>';
      h += '<div class="l8-ctete l8-ctete-d">Part des officines qui le commandent</div>';
      l1Premiers(data).slice(0, 5).forEach(function (x, k) {
        var p = l1PartDes(x.r, data.total);
        h += '<div class="l8-lg" data-l="pr:' + sc + ':' + k + '"><span class="l8-ln">' + l1NomProduit(x.r) + '<small>' + esc(l1CatLabel(x.cat)) + '</small></span><span class="l8-pbar" aria-hidden="true"><i style="--w:' + l8Fin(p / 100) + ';--i:' + l8Cran(k) + '"></i></span><span class="l8-lm" data-vers="' + p + '" data-fmt="p" data-dl="60" data-du="720">' + l1Pct(p) + '</span></div>';
      });
      h += '</div>';
    });
    return h + '</div>';
  }

  // ── Commandes : mois par mois, ce qui bouge, répartition
  function l8Commandes() {
    var A = L1.A, R = l1Ref(L1.b), h = l8Tete('Commandes');
    if (A.nAct === 0) return h + l8Vide('Aucune commande enregistrée pour cette officine.');
    h += '<div class="l8-ctete l8-lu"><span>Par mois</span><span class="l8-lv" id="l8-lu" aria-hidden="true"></span></div><div class="l8-cmd" id="l8-cmd" data-l="cmd"></div>';
    var last = A.last, prev = A.prev;
    if (last && prev) {
      var lignes = [];
      if (prev.ca > 0) lignes.push({ nom: 'Au total', a: last.ca, p: prev.ca });
      lignes = lignes.concat(A.cats.map(function (c) { return { nom: c.label, a: c.caByM[A.n - 1], p: c.caByM[A.n - 2] }; })
        .filter(function (x) { return x.a > 0 && x.p > 0; }).sort(function (x, y) { return Math.abs(y.a - y.p) - Math.abs(x.a - x.p); }).slice(0, 2));
      h += '<div class="l8-sst"><h3>Ce qui bouge</h3><span>en ' + l8MoisCourt(last.mk) + ', face à ' + l8MoisCourt(prev.mk) + '</span></div>';
      if (!lignes.length) h += l8Vide('Aucune commande en ' + esc(l1MoisAn(prev.mk)) + ' : rien à comparer.');
      lignes.forEach(function (x, k) {
        var e = l8Ecart(x.a, x.p), haut = x.a >= x.p;
        h += '<div class="l8-bouge" data-l="bg:' + k + '"><span class="l8-f ' + (haut ? 'h' : 'b') + '">' + l8Ic(haut ? 'haut' : 'bas', 18) + '</span><span class="l8-bn">' + esc(x.nom) + '</span><span class="l8-bv ' + e.c + '">' + e.t + '</span></div>';
      });
    }
    if (A.caTot > 0) {
      var tri = A.cats.filter(function (c) { return c.ca > 0; }).sort(function (a, b) { return b.ca - a.ca; });
      var tete3 = tri.slice(0, 3), somme = tete3.reduce(function (s, c) { return s + c.ca; }, 0);
      var rows = tete3.map(function (c) { return { n: c.label, v: c.ca }; });
      if (A.caTot - somme > 0.5) rows.push({ n: 'Les autres', v: A.caTot - somme });
      h += '<div class="l8-sst"><h3>Répartition</h3><span>' + esc(l1PeriodeCumul(A)) + '</span></div>';
      rows.forEach(function (x, k) {
        var p = Math.max(0, Math.min(100, Math.round(x.v / A.caTot * 100)));
        h += '<div class="l8-lg" data-l="rep:' + k + '"><span class="l8-ln">' + esc(x.n) + '</span><span class="l8-pbar" aria-hidden="true"><i style="--w:' + l8Fin(p / 100) + ';--i:' + l8Cran(k) + '"></i></span><span class="l8-lm" data-vers="' + p + '" data-fmt="p" data-dl="60" data-du="720">' + l1Pct(p) + '</span></div>';
      });
    }
    h += '<div class="l8-lg l8-interne"><span class="l8-ln">Marge nette</span><span class="l8-lm">' + l1Eur(L1.marge) + '</span><span class="l8-lg-g">' + esc(l1PeriodeCumul(A)) + '</span></div>';
    return h;
  }

  // ── Catégories : une ligne par catégorie (montant par mois, barre, écart) ; le détail se déplie sur place
  function l8Categories() {
    var A = L1.A, R = l1Ref(L1.b), pres = [], abs = [], h = l8Tete('Catégories');
    A.cats.forEach(function (c) {
      var ref = R.catMoy(c);
      if (c.ca > 0) pres.push({ c: c, ref: ref, e: l8Ecart(c.moy, ref) });
      else if (ref > 0) abs.push({ c: c, ref: ref });
    });
    pres.sort(function (x, y) { return (y.e ? y.e.e : -1e9) - (x.e ? x.e.e : -1e9); });
    if (!pres.length && !abs.length) return h + l8Vide('Aucune commande enregistrée pour cette officine.');
    h += '<div class="l8-ctete">Par mois</div>';
    var rang = 0;
    var ligne = function (x, absente) {
      var k = x.c.key, ouv = !!L1.ouv[k], e = x.e, mini = '<span class="l8-mini' + (absente ? ' abs' : '') + '" data-mini="' + k + '" style="--i:' + l8Cran(rang++) + '"></span>';
      var mil = absente ? '<span class="l8-cm l8-cabs">Absente</span>' + mini + '<span class="l8-ce"></span>'
        : '<span class="l8-cm" data-vers="' + Math.round(x.c.moy) + '" data-dl="40" data-du="720">' + l1Eur(x.c.moy) + '</span>' + mini + (e ? '<span class="l8-ce"><span class="l8-pastille ' + e.c + '">' + e.t + '</span></span>' : '<span class="l8-ce l8-cabs">Sans repère</span>');
      return '<div class="l8-cat"><button type="button" class="l8-crow" data-l="cat:' + k + '" aria-expanded="' + (ouv ? 'true' : 'false') + '" onclick="V2.pharmaL.cat(\'' + k + '\')"><span class="l8-cn">' + esc(x.c.label) + '</span><span class="l8-cinf">' + mil + '</span><span class="l8-cc">' + l8Ic('chev', 18) + '</span></button>' +
        '<div class="l8-detail" id="l8-d-' + k + '"' + (ouv ? '' : ' hidden') + '></div></div>';
    };
    pres.forEach(function (x) { h += ligne(x, false); });
    abs.forEach(function (x) { h += ligne(x, true); });
    return h;
  }

  // ── Ne commande plus
  function l8NePlus() {
    var np = L1.np, A = L1.A, n = (np && np.connu) ? np.lignes.length : 0;
    var aide = n ? l1Pl(n, 'produit', 'produits') + ' commandé' + (n > 1 ? 's' : '') + ' au moins 4 mois sur les ' + np.avant + ' précédents, et absent' + (n > 1 ? 's' : '') + ' en ' + l1YmLong(np.fin) + '.' : '';
    var h = l8Tete('Ne commande plus', n ? '<span class="l8-cnt">' + n + '</span>' : '', aide);
    if (!np) return h + l8Vide('Pas de commandes connues pour repérer une habitude interrompue.');
    if (!np.connu) return h + l8Vide(np.avant < 4 ? 'Pas assez de mois de commandes connus pour repérer une habitude.' : 'Aucune commande enregistrée en ' + esc(l1YmLong(np.fin)) + ' : impossible de distinguer un produit abandonné d’un mois sans commande.');
    if (!n) return h + l8Vide('Tout ce qu’elle commandait régulièrement a été recommandé en ' + esc(l1YmLong(np.fin)) + '.');
    h += '<div class="l8-ctete l8-ctete-d">Dernière commande</div>';
    // la frise couvre les mois de la période ; chaque produit y est posé au mois de son dernier achat (le texte « depuis… » reste)
    var mois = l8Mois().pts, N = mois.length;
    h += '<div class="l8-lg l8-fz l8-fzt" aria-hidden="true"><span class="l8-ln"></span><span class="l8-frz" data-lab="1"></span><span class="l8-lg-g"></span></div>';
    np.lignes.slice(0, L1.tous.neplus ? n : 6).forEach(function (q, k) {
      var ym = String(q.dernier).split('-'), mk = (+ym[0]) * 12 + (+ym[1] - 1), idx = -1;
      mois.forEach(function (p, j) { if (p.mk === mk) idx = j; });
      if (idx < 0) idx = mk < mois[0].mk ? 0 : N - 1;
      h += '<div class="l8-lg l8-fz" data-l="np:' + k + '"><span class="l8-ln">' + esc(q.nom) + '<small>' + esc(l1CatLabel(q.cat)) + '</small></span><span class="l8-frz" data-mi="' + idx + '" style="--i:' + l8Cran(k) + '" role="img" aria-label="' + esc(q.nom) + ' : dernière commande en ' + esc(l1YmLong(q.dernier)) + '"></span><span class="l8-lg-g">' + esc(l1YmLong(q.dernier)) + '</span></div>';
    });
    if (n > 6) h += '<div class="l8-plus"><button type="button" class="l8-lien" onclick="V2.pharmaL.plus(\'neplus\')">' + (L1.tous.neplus ? 'Réduire' : 'Voir les ' + n) + '</button></div>';
    return h;
  }

  // ── Meilleurs produits : 5, puis « Voir les 10 »
  function l8TopTous() {
    var tous = [];
    L1.A.cats.forEach(function (c) { (c.top || []).forEach(function (t) { tous.push({ nom: t.designation, ca: t.ca, qte: t.qte, label: c.label }); }); });
    tous.sort(function (a, b) { return b.ca - a.ca; });
    return tous.slice(0, 10);
  }
  function l8Top() {
    var A = L1.A, tous = l8TopTous(), aide = cap(l1PeriodeCumul(A)) + ', ' + l1Fenetre(A) + '.';
    var h = l8Tete('Meilleurs produits', '<span class="l8-dr">sur ' + l1Pl(A.nAct, 'mois', 'mois') + '</span>', aide);
    if (!tous.length) return h + l8Vide('Aucun produit classé dans ses commandes.');
    var max = tous[0].ca || 1;
    tous.slice(0, L1.tous.meilleurs ? 10 : 5).forEach(function (t, k) {
      h += '<div class="l8-lg" data-l="top:' + k + '"><span class="l8-ln">' + esc(t.nom) + '<small>' + esc(t.label) + ' · ' + l1Nb(t.qte) + NB + 'boîte' + (t.qte > 1 ? 's' : '') + '</small></span><span class="l8-pbar" aria-hidden="true"><i style="--w:' + l8Fin(Math.max(0, Math.min(1, t.ca / max))).toFixed(3) + ';--i:' + l8Cran(k) + '"></i></span><span class="l8-lm l8-lm-l" data-vers="' + Math.round(t.ca) + '" data-dl="60" data-du="720">' + l1Eur(t.ca) + '</span></div>';
    });
    if (tous.length > 5) h += '<div class="l8-plus"><button type="button" class="l8-lien" onclick="V2.pharmaL.plus(\'meilleurs\')">' + (L1.tous.meilleurs ? 'Réduire' : 'Voir les ' + tous.length) + '</button></div>';
    return h;
  }

  // ═══ La courbe qu'on parcourt (maquette 10a retenue par Will, 10/10/2026) — préfixe l8- ═══
  // Seul le DESSIN des chiffres change. Les séries sont celles que la fiche affiche déjà (A.pts à partir de A.i0, l1Ref).
  // L'arrivée est écrite en @keyframes et pilotée par une horloge (L1.vu[rubrique] = instant d'entrée à l'écran) : la fiche
  // est redessinée plusieurs fois après l'ouverture ; une rubrique déjà vue reprend là où elle en était (retard négatif --l8t).
  var L8_CH = {};
  var L8_DUREE = 1700;     // au-delà, une rubrique est construite à l'état final, sans classe
  var L8_TR = 1000;        // durée du tracé de la courbe (le grand chiffre compte pendant ce temps)
  function l8Calme() { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
  function l8F1(v) { return String(Math.round(l8Fin(v) * 10) / 10); }
  // Largeur réelle d'un conteneur, arrondie vers le bas : le dessin n'est jamais réduit, aucun texte ne passe sous 13 px à l'écran
  function l8Larg(el, defaut) { var w = el ? Math.floor(el.getBoundingClientRect().width) : 0; return w > 0 ? w : defaut; }
  function l8Fin(v) { v = Number(v); return isFinite(v) ? v : 0; }
  function l8Cran(k) { return Math.min(k, 8); }          // cascade plafonnée à 8 crans
  function l8Ease(t) { return 1 - Math.pow(1 - t, 3); }
  // départ et arrivée en douceur (le tracé, la déformation du repère) : jamais de dépassement
  function l8Doux(t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; }
  function l8Borne(t) { return t < 0 ? 0 : t > 1 ? 1 : t; }
  // interpolation par requestAnimationFrame (mouvement réduit : état final tout de suite)
  function l8Tween(dur, fn, fin) {
    if (l8Calme() || dur <= 0) { fn(1); if (fin) fin(); return { stop: function () {} }; }
    var stop = false, t0 = null;
    function pas(ts) {
      if (stop) return;
      if (t0 === null) t0 = ts;
      var t = (ts - t0) / dur;
      if (t >= 1) { fn(1); if (fin) fin(); return; }
      fn(l8Ease(t)); requestAnimationFrame(pas);
    }
    requestAnimationFrame(pas);
    return { stop: function () { stop = true; } };
  }
  // Une série lisible : jamais de NaN, jamais de null
  function l8Serie(a) { return (a || []).map(l8Fin); }
  // courbe lissée, interpolation monotone (Fritsch-Carlson) : jamais de bosse inventée
  function l8Pentes(P) {
    var n = P.length, d = [], m = [], i;
    for (i = 0; i < n - 1; i++) d[i] = (P[i + 1][1] - P[i][1]) / (P[i + 1][0] - P[i][0]);
    m[0] = d[0]; m[n - 1] = d[n - 2];
    for (i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
    for (i = 0; i < n - 1; i++) {
      if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
      var a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b;
      if (s > 9) { var t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
    }
    return m;
  }
  // la hauteur de cette même courbe à l'abscisse x (le curseur glisse SUR la courbe, entre deux mois)
  function l8YSur(P, x) {
    var n = P.length; if (!n) return 0;
    if (n < 2 || x <= P[0][0]) return P[0][1];
    if (x >= P[n - 1][0]) return P[n - 1][1];
    var m = l8Pentes(P), i = 0; while (i < n - 2 && x > P[i + 1][0]) i++;
    var h = P[i + 1][0] - P[i][0], t = (x - P[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * P[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * P[i + 1][1] + (t3 - t2) * h * m[i + 1];
  }
  function l8Lisse(P) {
    var n = P.length, m, i;
    if (!n) return '';
    var p = 'M' + l8F1(P[0][0]) + ' ' + l8F1(P[0][1]);
    if (n < 2) return p;
    m = l8Pentes(P);
    for (i = 0; i < n - 1; i++) {
      var dx = (P[i + 1][0] - P[i][0]) / 3;
      p += 'C' + l8F1(P[i][0] + dx) + ' ' + l8F1(P[i][1] + m[i] * dx) + ' ' + l8F1(P[i + 1][0] - dx) + ' ' + l8F1(P[i + 1][1] - m[i + 1] * dx) + ' ' + l8F1(P[i + 1][0]) + ' ' + l8F1(P[i + 1][1]);
    }
    return p;
  }
  // pas de graduation : des graduations rondes (1, 2, 2,5, 3, 4, 5 × 10^k), le plus près possible de trois sous la hauteur maximale
  function l8Pas3(haut) {
    var h = Math.max(haut, 1), p = Math.pow(10, Math.floor(Math.log(h / 3) / Math.LN10)), c = [1, 2, 2.5, 3, 4, 5, 10, 20, 25], best = null, dist = 9;
    for (var i = 0; i < c.length; i++) {
      var n = Math.floor(h / (c[i] * p)), d = Math.abs(n - 3);
      if (n >= 1 && (!best || d < dist || (d === dist && n > best.n))) { best = { s: c[i] * p, n: n }; dist = d; }
    }
    return best ? Math.max(1, best.s) : h;
  }
  // texte sans balise (descriptions lisibles) : l'écart se dit « − 12 % », « 6,3 fois plus »
  function l8Txt(e) { return e ? e.t.replace(/<[^>]+>/g, '') : ''; }
  var l8FmtE = function (v) { return l1Eur(v); }, l8FmtN = function (v) { return l1Nb(v); };

  // L'horloge des animations (celle de la page, figée pendant une longue tâche) : un retard calculé avec elle reste exact
  // même si la fiche met un moment à se construire ; l'heure de l'ordinateur compterait deux fois ce temps.
  function l8Now() { var t = document.timeline && document.timeline.currentTime; return t == null ? performance.now() : t; }
  // ── L'horloge. Une rubrique pas encore vue reste à son état de départ (l8-av) ; vue depuis moins de 1,5 s elle reprend où elle
  // en était (l8-lit + retard négatif) ; au-delà elle est à l'état final, sans classe. nu = état final, sans mouvement.
  // Le même mécanisme sert à deux étages : la rubrique (classes l8-av / l8-lit, clé = son nom) et, dans les rubriques longues,
  // chaque ligne ou bloc qui a SA propre entrée (attribut data-l = sa clé d'horloge, classes l8-rav / l8-rlit) : une barre
  // file quand ELLE arrive à l'écran, pas quand le titre de sa rubrique y arrive. Une ligne jamais vue attend toujours.
  function l8EtatEl(s, cle, nu, pre) {
    if (!s) return null;
    s.classList.remove(pre + 'av', pre + 'lit'); s.style.removeProperty('--l8t'); clearTimeout(s._ft);
    if (l8Calme()) return s;
    var t0 = L1.vu[cle];
    if (t0 == null) { if (!nu || pre !== 'l8-') s.classList.add(pre + 'av'); return s; }
    if (nu) return s;
    var dt = l8Now() - t0;
    if (dt < L8_DUREE) {
      s.classList.add(pre + 'lit'); s.style.setProperty('--l8t', (-Math.round(dt)) + 'ms');
      s._ft = setTimeout(function () { s.classList.remove(pre + 'lit'); s.style.removeProperty('--l8t'); }, L8_DUREE - dt + 60);
    }
    return s;
  }
  function l8Etat(k, nu) { return l8EtatEl(document.getElementById('l8-v-' + k), k, nu, 'l8-'); }
  function l8Lignes(racine, nu) {
    Array.prototype.forEach.call(racine.querySelectorAll('[data-l]'), function (el) { l8EtatEl(el, el.getAttribute('data-l'), nu, 'l8-r'); });
  }
  // Un dessin refait dans une rubrique en cours de lecture : SEUL le nouvel élément reçoit son retard (le temps déjà écoulé).
  // On ne change jamais le retard d'une animation qui tourne déjà : elle sauterait en avant du temps écoulé.
  function l8Cadre(el, k) {
    if (!el) return;
    var lg = el.closest('[data-l]'), s = lg || document.getElementById('l8-v-' + k), t0 = L1.vu[lg ? lg.getAttribute('data-l') : k];
    if (s && t0 != null && s.classList.contains(lg ? 'l8-rlit' : 'l8-lit')) el.style.setProperty('--l8t', (-Math.round(l8Now() - t0)) + 'ms'); else el.style.removeProperty('--l8t');
  }
  // un nombre qui compte vers sa valeur sur l'horloge de sa ligne ou, à défaut, de sa rubrique (largeur figée avant de partir).
  // Tant que l'horloge n'a pas démarré, le texte final reste en place (masqué par .l8-av / .l8-rav) : rien n'affiche jamais « 0 » à tort.
  function l8Compteurs(k, racine) {
    var s = racine || document.getElementById('l8-v-' + k); if (!s || l8Calme()) return;
    Array.prototype.forEach.call(s.querySelectorAll('[data-vers]'), function (el) {
      var lg = el.closest('[data-l]'), cle = lg ? lg.getAttribute('data-l') : k, f = el.getAttribute('data-fmt');
      var vers = l8Fin(el.getAttribute('data-vers')), fmt = f === 'n' ? l8FmtN : f === 'p' ? l1Pct : l8FmtE, fin = fmt(vers);
      var dl = l8Fin(el.getAttribute('data-dl')), dur = l8Fin(el.getAttribute('data-du')) || 700, t0 = L1.vu[cle], id = el._cn = (el._cn || 0) + 1;
      if (t0 == null) return;
      if (l8Now() - t0 >= dl + dur) { el.textContent = fin; return; }
      if (el.offsetWidth && !el.style.minWidth) { if (getComputedStyle(el).display === 'inline') el.style.display = 'inline-block'; el.style.minWidth = el.offsetWidth + 'px'; }
      (function pas() {
        if (!el.isConnected || el._stop || el._cn !== id) return;
        var t = (l8Now() - t0 - dl) / dur;
        if (t >= 1) { el.textContent = fin; return; }
        el.textContent = fmt(Math.round(vers * l8Ease(Math.max(0, t)))); requestAnimationFrame(pas);
      })();
    });
  }
  // Le tracé d'une courbe, piloté par l'horloge (cle) : le trait avance avec un point lumineux en tête, qui finit sa course
  // sur le dernier mois ; l'aire suit le point et sa lumière monte du sol. Un redessin en route crée de nouveaux éléments qui
  // reprennent au même instant (même horloge). À la fin, plus aucun style posé à la main : le dessin au repos reprend la main.
  function l8Trait(svg, cle) {
    if (!svg || l8Calme()) return;
    var li = svg.querySelector('.l8-ligne'), t0 = L1.vu[cle], FIN = L8_TR + 300; if (!li || t0 == null || l8Now() - t0 >= FIN) return;
    var ha = svg.querySelector('.l8-halo'), co = svg.querySelector('.l8-com'), te = svg.querySelector('.l8-pointe'), ai = svg.querySelector('.l8-aire');
    var cr = svg.querySelector('.l8-clr'), s1 = svg.querySelector('.l8-s1'), s2 = svg.querySelector('.l8-s2'), ch = L8_CH[svg.id.slice(5)];
    var L = li.getTotalLength(), id = svg._tr = (svg._tr || 0) + 1;
    if (ai && cr) ai.setAttribute('clip-path', 'url(#l8-cl-' + ch.id + ')');
    (function pas() {
      if (!svg.isConnected || svg._tr !== id) return;
      var t = l8Now() - t0;
      if (t >= FIN) {
        li.style.strokeDashoffset = ha.style.strokeDashoffset = ''; co.style.cssText = ''; te.style.opacity = '';
        if (ai) ai.removeAttribute('clip-path');
        if (s1) { s1.setAttribute('stop-opacity', '.34'); s2.setAttribute('stop-opacity', '.13'); }
        return;
      }
      var p = l8Doux(l8Borne(t / L8_TR)), pt = li.getPointAtLength(L * p), q = Math.min(0.16, p);
      li.style.strokeDashoffset = ha.style.strokeDashoffset = String(1 - p);
      co.style.strokeDasharray = q.toFixed(4) + ' 2'; co.style.strokeDashoffset = String(-(p - q)); co.style.opacity = String(1 - l8Borne((t - L8_TR * 0.82) / (L8_TR * 0.3)));
      te.setAttribute('transform', 'translate(' + pt.x.toFixed(1) + ' ' + pt.y.toFixed(1) + ')'); te.style.opacity = String(Math.min(l8Borne(t / 90), 1 - l8Borne((t - L8_TR) / 260)));
      if (cr) cr.setAttribute('width', Math.max(0, pt.x - ch.pl + 1).toFixed(1));
      if (s1) { s2.setAttribute('stop-opacity', (0.13 * l8Ease(l8Borne((t - 120) / 700))).toFixed(3)); s1.setAttribute('stop-opacity', (0.34 * l8Ease(l8Borne((t - 320) / 900))).toFixed(3)); }
      requestAnimationFrame(pas);
    })();
  }
  // les mouvements pilotés à la main d'une rubrique (les autres sont en @keyframes sur la même horloge)
  function l8Jouer(k) { if (k === 'resume') l8Trait(document.getElementById('l8-s-cr'), 'resume'); }
  // la rubrique entre à l'écran : l'horloge démarre (une seule fois par officine)
  var _l8Obs = null, _l8ObsL = null;
  function l8Lancer(k) {
    if (L1.vu[k] != null) return;
    L1.vu[k] = l8Now(); l8Etat(k); l8Compteurs(k); l8Jouer(k);
  }
  // les lignes et les blocs qui ont leur propre entrée : chacun part quand il arrive à l'écran ; ceux qui arrivent ensemble partent en cascade
  function l8ObserverLignes() {
    if (_l8ObsL) { _l8ObsL.disconnect(); _l8ObsL = null; }
    var ls = Array.prototype.filter.call(document.querySelectorAll('.pha.l8 [data-l]'), function (el) { return L1.vu[el.getAttribute('data-l')] == null; });
    if (!ls.length) return;
    if (l8Calme() || !('IntersectionObserver' in window)) { ls.forEach(function (el) { L1.vu[el.getAttribute('data-l')] = l8Now() - L8_DUREE; l8EtatEl(el, el.getAttribute('data-l'), true, 'l8-r'); }); return; }
    _l8ObsL = new IntersectionObserver(function (es) {
      var n = 0, t = l8Now();
      es.filter(function (e) { return e.isIntersecting; }).sort(function (a, b) { return a.boundingClientRect.top - b.boundingClientRect.top; }).forEach(function (e) {
        var el = e.target, cle = el.getAttribute('data-l'); _l8ObsL.unobserve(el);
        if (L1.vu[cle] != null) return;
        L1.vu[cle] = t + Math.min(n++, 8) * 70; l8EtatEl(el, cle, false, 'l8-r'); l8Compteurs(null, el);
      });
    }, { threshold: 0.4 });
    ls.forEach(function (el) { _l8ObsL.observe(el); });
  }
  function l8Observer() {
    l8ObserverLignes();
    if (_l8Obs) { _l8Obs.disconnect(); _l8Obs = null; }
    var ks = Object.keys(L8_F).filter(function (k) { return L1.vu[k] == null; });
    if (!ks.length) return;
    if (l8Calme() || !('IntersectionObserver' in window)) { ks.forEach(function (k) { L1.vu[k] = l8Now() - L8_DUREE; }); return; }
    _l8Obs = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { _l8Obs.unobserve(e.target); l8Lancer(e.target.getAttribute('data-k')); } });
    }, { threshold: 0.12, rootMargin: '0px 0px -6% 0px' });
    ks.forEach(function (k) { var s = document.getElementById('l8-v-' + k); if (s) _l8Obs.observe(s); });
  }

  // grand chiffre qui glisse d'une valeur à l'autre (lecture du mois survolé)
  function l8Glisse(el, vers, dur) {
    if (!el) return;
    el._stop = 1;
    var de = el._v == null ? vers : el._v; el._v = vers;
    if (el._tw) el._tw.stop();
    el._tw = l8Tween(dur, function (t) { el.textContent = l1Nb(de + (vers - de) * t); }, function () { el.textContent = l1Nb(vers); });
  }

  // ── axe vertical : 0 sur la ligne de base, puis trois graduations rondes en euros, dans la gouttière de gauche
  function l8Axe(W, pl, pr, top, s, Y) {
    var y0 = Y(0).toFixed(1), h = '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y0 + '" y2="' + y0 + '" stroke="rgba(16,19,28,.16)"/>' +
      '<text class="l8-ax" x="' + (pl - 10) + '" y="' + (Y(0) + 4.5).toFixed(1) + '" text-anchor="end">0</text>';
    for (var k = 1; k * s <= top; k++) {
      var y = Y(k * s).toFixed(1);
      h += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" stroke="rgba(16,19,28,.07)" stroke-dasharray="2 5"/>' +
        '<text class="l8-ax" x="' + (pl - 10) + '" y="' + (Number(y) + 4.5).toFixed(1) + '" text-anchor="end">' + l1Eur(k * s) + '</text>';
    }
    return h;
  }
  // gouttières du dessin : à gauche de quoi écrire la plus grande graduation, à droite de quoi nommer le repère (jamais coupé)
  function l8Marges(W, top, s, nom) {
    var tx = ''; for (var k = 1; k * s <= top; k++) tx = l1Eur(k * s);
    var pl = Math.max(W > 560 ? 64 : 54, Math.ceil(tx.length * 7.8) + 18), cap = W > 560 ? 150 : 112;
    var long = nom ? Math.min(cap, Math.ceil(nom.length * 8) + 26) : 14;
    return { pl: pl, pr: Math.max(W > 560 ? 96 : 76, long) };
  }
  function l8Court(nom, pr) { var m = Math.max(4, Math.floor((pr - 24) / 8)); return nom.length > m ? nom.slice(0, m - 1) + '…' : nom; }

  // ── la courbe : o = { id, W, H, ser, ref, refTout, nom, desc, labs }. Échelle 1 : 1 (le SVG a la largeur réelle de son conteneur).
  // Une seule valeur (1 mois) : un point, pas de ligne. Repère absent ou nul : pas de ligne de repère.
  function l8Tracer(o) {
    var W = o.W, H = o.H, ser = l8Serie(o.ser), ref = l8Serie(o.ref), N = ser.length, id = o.id;
    var refOk = ref.some(function (v) { return v > 0; });
    var mx = Math.max.apply(null, ser.concat(l8Serie(o.refTout), refOk ? ref : [], [1])), top = mx * 1.04, s = l8Pas3(top);
    var mg = l8Marges(W, top, s, refOk ? (o.nomMax || o.nom) : ''), pl = mg.pl, pr = mg.pr, pt = 14, pb = 32;
    var X = function (i) { return N > 1 ? pl + (W - pl - pr) * i / (N - 1) : pl + (W - pl - pr) / 2; }, Y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var P = ser.map(function (v, i) { return [X(i), Y(v)]; }), R = ref.map(function (v, i) { return [X(i), Y(v)]; });
    L8_CH[id] = { id: id, W: W, H: H, pl: pl, pr: pr, pt: pt, N: N, X: X, Y: Y, P: P, ser: ser, ref: ref.slice(), refOk: refOk, nom: o.nom, desc: o.desc, labs: o.labs, top: top };
    var d = l8Lisse(P), yb = Y(0), pas = W < 540 ? 2 : 1, lab = '', i;
    for (i = (N - 1) % pas; i < N; i += pas) lab += '<text class="l8-mo" data-i="' + i + '" x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="' + (N === 1 ? 'middle' : i === 0 ? 'start' : i === N - 1 ? 'end' : 'middle') + '">' + esc(o.labs[i]) + '</text>';
    var aire = N > 1 ? '<path class="l8-aire" d="' + d + 'L' + X(N - 1).toFixed(1) + ' ' + yb.toFixed(1) + 'L' + X(0).toFixed(1) + ' ' + yb.toFixed(1) + 'Z" fill="url(#l8-ga-' + id + ')"/>' : '';
    // le trait : une ombre large et pâle décalée vers le bas, le trait en dégradé (bleu profond au premier mois, bleu vif au
    // dernier), puis la comète et la tête lumineuse qui ne vivent que pendant le tracé
    var trait = N > 1 ? '<path class="l8-halo" pathLength="1" d="' + d + '" fill="none" stroke="#0050E6" stroke-opacity=".12" stroke-width="11" stroke-linecap="round" transform="translate(0 5)"/>' +
      '<path class="l8-ligne" pathLength="1" d="' + d + '" fill="none" stroke="url(#l8-gl-' + id + ')" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<path class="l8-com" pathLength="1" d="' + d + '" fill="none" stroke="#B4D2FF" stroke-width="3.6" stroke-linecap="round"/>' +
      '<g class="l8-pointe"><circle r="26" fill="url(#l8-gh-' + id + ')"/><circle r="4.6" fill="#fff"/></g>' : '';
    var rp = refOk ? '<path class="l8-ref" pathLength="1" d="' + (N > 1 ? l8Lisse(R) : 'M' + (X(0) - 10).toFixed(1) + ' ' + R[0][1].toFixed(1) + 'h20') + '" fill="none" stroke="#8591AC" stroke-width="2.5" stroke-linecap="round"/>' +
      '<text class="l8-refnom" x="' + (X(N - 1) + (N > 1 ? 15 : 20)).toFixed(1) + '" y="' + (R[N - 1][1] + 4.5).toFixed(1) + '">' + esc(l8Court(o.nom, pr)) + '</text>' : '';
    var fin = 'translate(' + X(N - 1).toFixed(1) + ' ' + P[N - 1][1].toFixed(1) + ')';
    return '<svg class="l8-tr" id="l8-s-' + id + '" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" tabindex="0" aria-label="' + esc(o.desc) + '">' +
      '<defs><linearGradient id="l8-ga-' + id + '" x1="0" y1="0" x2="0" y2="1"><stop class="l8-s1" offset="0" stop-color="#0050E6" stop-opacity=".34"/><stop class="l8-s2" offset=".5" stop-color="#2A6AF0" stop-opacity=".13"/><stop offset="1" stop-color="#2A6AF0" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="l8-gl-' + id + '" gradientUnits="userSpaceOnUse" x1="' + pl + '" y1="0" x2="' + (W - pr) + '" y2="0"><stop offset="0" stop-color="#0B3AA8"/><stop offset=".55" stop-color="#0050E6"/><stop offset="1" stop-color="#2F7BFF"/></linearGradient>' +
      '<radialGradient id="l8-gh-' + id + '"><stop offset="0" stop-color="#2F7BFF" stop-opacity=".42"/><stop offset=".45" stop-color="#2F7BFF" stop-opacity=".14"/><stop offset="1" stop-color="#2F7BFF" stop-opacity="0"/></radialGradient>' +
      '<linearGradient id="l8-gb-' + id + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0050E6" stop-opacity="0"/><stop offset="1" stop-color="#0050E6" stop-opacity=".13"/></linearGradient>' +
      '<clipPath id="l8-cl-' + id + '"><rect class="l8-clr" x="' + pl + '" y="0" width="' + (W - pl) + '" height="' + H + '"/></clipPath></defs>' +
      l8Axe(W, pl, pr, top, s, Y) + '<circle class="l8-lueur" r="' + (W > 560 ? 74 : 52) + '" fill="url(#l8-gh-' + id + ')" transform="' + fin + '"/>' + aire + rp + trait +
      '<g class="l8-fin' + (id === 'cr' ? ' l8-vie' : '') + '" transform="' + fin + '"><circle class="l8-puls" r="7" fill="#2F7BFF"/><circle class="l8-dot" r="7" fill="#0050E6" stroke="#fff" stroke-width="3"/></g>' +
      '<g class="l8-curs"><g class="l8-rule"><rect x="-24" width="48" y="' + pt + '" height="' + (yb - pt).toFixed(1) + '" fill="url(#l8-gb-' + id + ')"/><line x1="0" x2="0" y1="' + pt + '" y2="' + yb.toFixed(1) + '" stroke="#0050E6" stroke-opacity=".4" stroke-width="1.5"/></g>' +
      (refOk ? '<g class="l8-p2"><circle r="5" fill="#fff" stroke="#8591AC" stroke-width="2.5"/></g>' : '') +
      '<g class="l8-p1"><circle r="20" fill="url(#l8-gh-' + id + ')"/><circle r="7" fill="#0050E6" stroke="#fff" stroke-width="3"/></g></g>' +
      lab + '<rect class="l8-zone" x="0" y="0" width="' + W + '" height="' + H + '" fill="#fff" fill-opacity="0"/></svg>';
  }

  // ── le geste : survol, doigt ou flèches parcourent les mois ; cb = { actif(i), repos(), texte(i) }. Rend l'interface du graphique.
  function l8Lier(id, cb) {
    var svg = document.getElementById('l8-s-' + id), ch = L8_CH[id]; if (!svg || !ch) return null;
    var zone = svg.querySelector('.l8-zone'), curs = svg.querySelector('.l8-curs'), rule = svg.querySelector('.l8-rule'), p1 = svg.querySelector('.l8-p1'), p2 = svg.querySelector('.l8-p2');
    var labs = svg.querySelectorAll('.l8-mo'), refp = svg.querySelector('.l8-ref'), refn = svg.querySelector('.l8-refnom'), act = -1, tm = null, tr = null, N = ch.N;
    var px = function (a, b) { return 'translate(' + a.toFixed(1) + 'px,' + b.toFixed(1) + 'px)'; };
    // Le curseur a une légère inertie : il rejoint le mois lu en glissant SUR la courbe (rapprochement amorti, sans dépassement),
    // et la boucle s'arrête dès qu'il est arrivé.
    var pos = null, cib = 0, rf = 0, tp = null;
    function poser(x) {
      rule.style.transform = px(x, 0); p1.style.transform = px(x, l8YSur(ch.P, x));
      if (p2) p2.style.transform = px(x, l8YSur(ch.ref.map(function (v, k) { return [ch.X(k), ch.Y(v)]; }), x));
    }
    function suivre(ts) {
      rf = 0;
      var k = 1 - Math.exp(-(tp == null ? 16 : Math.min(64, ts - tp)) / 62); tp = ts;
      pos = Math.abs(cib - pos) < 0.5 ? cib : pos + (cib - pos) * k;
      poser(pos);
      if (pos !== cib && svg.isConnected) rf = requestAnimationFrame(suivre); else tp = null;
    }
    function mettre(i) {
      clearTimeout(tm);
      cib = ch.X(i);
      if (act < 0 || pos == null || l8Calme()) { pos = cib; poser(pos); curs.classList.add('on'); }
      else if (!rf && pos !== cib) rf = requestAnimationFrame(suivre);
      act = i;
      Array.prototype.forEach.call(labs, function (t) { t.classList.toggle('on', Number(t.getAttribute('data-i')) === i); });
      svg.setAttribute('aria-label', cb.texte(i));
      cb.actif(i);
    }
    function repos() {
      clearTimeout(tm); if (act < 0) return;
      act = -1; curs.classList.remove('on');
      Array.prototype.forEach.call(labs, function (t) { t.classList.remove('on'); });
      svg.setAttribute('aria-label', ch.desc);
      cb.repos();
    }
    function indice(e) {
      var r = svg.getBoundingClientRect(), x = (e.clientX - r.left) * ch.W / (r.width || ch.W);
      if (N < 2) return 0;
      return Math.max(0, Math.min(N - 1, Math.round((x - ch.pl) / (ch.W - ch.pl - ch.pr) * (N - 1))));
    }
    zone.addEventListener('pointerdown', function (e) { mettre(indice(e)); });
    zone.addEventListener('pointermove', function (e) { var i = indice(e); if (i !== act) mettre(i); });
    zone.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') repos(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { zone.addEventListener(n, function (e) { if (e.pointerType === 'touch') { clearTimeout(tm); tm = setTimeout(repos, 1600); } }); });
    svg.addEventListener('keydown', function (e) {
      var k = e.key, i = act < 0 ? N - 1 : act;
      if (k === 'ArrowLeft') i = Math.max(0, i - 1); else if (k === 'ArrowRight') i = Math.min(N - 1, i + 1);
      else if (k === 'Home') i = 0; else if (k === 'End') i = N - 1;
      else if (k === 'Escape') { repos(); return; } else return;
      e.preventDefault(); mettre(i);
    });
    svg.addEventListener('blur', repos);
    // « Face à » : le repère GLISSE vers sa nouvelle position en 350 ms (l'échelle verticale ne bouge pas)
    ch.api = {
      indice: function () { return act; },
      aller: mettre,
      setRef: function (neuf, nom, desc) {
        var de = ch.ref.slice(); ch.desc = desc; if (act < 0) svg.setAttribute('aria-label', desc);
        neuf = l8Serie(neuf);
        if (refn) refn.textContent = l8Court(nom, ch.pr);
        if (tr) tr.stop();
        if (!refp) { ch.ref = neuf; return; }
        // la ligne se DÉFORME d'un repère à l'autre : chaque point part un peu après son voisin de gauche (une onde, sans dépassement)
        tr = l8Tween(620, function (t) {
          ch.ref = de.map(function (v, i) { return v + (neuf[i] - v) * l8Doux(l8Borne(t * 1.5 - 0.5 * (N > 1 ? i / (N - 1) : 0))); });
          var R = ch.ref.map(function (v, i) { return [ch.X(i), ch.Y(v)]; });
          refp.setAttribute('d', N > 1 ? l8Lisse(R) : 'M' + (ch.X(0) - 10).toFixed(1) + ' ' + R[0][1].toFixed(1) + 'h20');
          if (refn) refn.setAttribute('y', (R[N - 1][1] + 4.5).toFixed(1));
          if (act >= 0 && p2) p2.style.transform = px(ch.X(act), ch.Y(ch.ref[act]));
        });
      }
    };
    return ch.api;
  }

  // ── Les séries de la période (celles de L1.A, rien n'est recalculé) et les deux repères
  function l8Mois() {
    var pts = L1.A.pts.slice(L1.A.i0);
    return { pts: pts, N: pts.length, ser: pts.map(function (p) { return l8Fin(p.ca); }), labs: pts.map(function (p) { return p.label; }) };
  }
  function l8RefSerie(R) { return L1.A.pts.slice(L1.A.i0).map(function (p, i) { return l8Fin(R.serie[L1.A.i0 + i]); }); }
  // L'échelle verticale est calée sur le maximum de l'officine ET des deux repères : « Face à » ne la fait pas bouger
  function l8RefTout() {
    var t = l8RefSerie(l1Ref('reseau'));
    if (L1.G) t = t.concat(l8RefSerie(l1Ref('groupement')));
    return t;
  }
  // La gouttière du nom du repère se calcule sur le plus long des deux noms : « Face à » ne la fait pas bouger, aucun nom n'est coupé en route
  function l8NomMax() { var a = l1Ref('reseau').court, b = L1.G ? l1Ref('groupement').court : ''; return b.length > a.length ? b : a; }
  function l8Desc(R, quoi) { return quoi + ', face à ' + R.long + '. Flèches gauche et droite pour parcourir les mois.'; }
  function l8Puce(p, e) {
    if (!p) return;
    if (!e) { p.hidden = true; return; }
    p.hidden = false; p.className = (p.className.indexOf('l8-cpuce') >= 0 ? 'l8-puce l8-cpuce ' : 'l8-puce ') + e.c; p.innerHTML = l8Fleche(e) + e.t;
  }

  // ── Résumé : le grand chiffre est l'afficheur, la courbe est la pièce maîtresse
  function l8CourbeResume(W) {
    var R = l1Ref(L1.b), m = l8Mois();
    return l8Tracer({ id: 'cr', W: W, H: W > 560 ? 290 : 188, ser: m.ser, ref: l8RefSerie(R), refTout: l8RefTout(), nom: R.court, nomMax: l8NomMax(), labs: m.labs, desc: l8Desc(R, 'Ce qu’elle commande chaque mois') });
  }
  function l8LierResume() {
    var gv = document.getElementById('l8-gv'), ch = L8_CH.cr; if (!gv || !ch) return;
    gv._v = Math.round(L1.A.caMoy); ch.moy = l8Fin(l1Ref(L1.b).moy);
    var u = document.getElementById('l8-gu'), p = document.getElementById('l8-gp'), m = l8Mois();
    var ecartMois = function (i) { var R = l1Ref(L1.b); return l8Ecart(m.ser[i], l8Fin(R.serie[L1.A.i0 + i])); };
    l8Lier('cr', {
      texte: function (i) { var R = l1Ref(L1.b), e = ecartMois(i); return l1MoisAn(m.pts[i].mk) + ' : ' + l1Eur(m.ser[i]) + (e ? ', ' + l8Txt(e) + ' face à ' + R.long : ''); },
      actif: function (i) { if (ch.tp) ch.tp.stop(); l8Glisse(gv, m.ser[i], 260); u.textContent = l1MoisAn(m.pts[i].mk); l8Puce(p, ecartMois(i)); },
      repos: function () { l8Glisse(gv, Math.round(L1.A.caMoy), 320); u.textContent = 'par mois'; l8Puce(p, l8Ecart(L1.A.caMoy, l1Ref(L1.b).moy)); }
    });
  }
  // « Face à » : le repère glisse, les pastilles et « Sa place » se mettent à jour sur place
  function l8RebaseResume() {
    var ch = L8_CH.cr, R = l1Ref(L1.b), ref = l8RefSerie(R);
    if (!ch || !ch.api || !document.getElementById('l8-s-cr')) return;
    if (ch.refOk !== ref.some(function (v) { return v > 0; })) { l8Peindre(['resume']); return; }
    var rp = document.getElementById('l8-rep-place'); if (rp) rp.innerHTML = l8PlaceHtml();
    ch.api.setRef(ref, R.court, l8Desc(R, 'Ce qu’elle commande chaque mois'));
    var a = ch.api.indice(), de = ch.moy, vers = l8Fin(R.moy), gp = document.getElementById('l8-gp'); ch.moy = vers;
    if (ch.tp) ch.tp.stop();
    if (a >= 0) ch.api.aller(a);
    // la pastille change en COMPTANT : l'écart passe par les valeurs intermédiaires, du repère quitté au repère choisi
    else if (de > 0 && vers > 0) ch.tp = l8Tween(620, function (t) { l8Puce(gp, l8Ecart(L1.A.caMoy, t >= 1 ? R.moy : de + (vers - de) * t)); });
    else l8Puce(gp, l8Ecart(L1.A.caMoy, R.moy));
  }

  // ── Commandes : colonnes par mois, le repère en trait d'escalier, même geste que la courbe
  var l8Pastille = function (e) { return e ? '<span class="l8-pastille ' + e.c + '">' + e.t + '</span>' : ''; };
  var L8_VAGUE = 55;       // ms entre deux colonnes de la vague (la même valeur pilote les colonnes, en CSS, et leurs montants qui comptent)
  function l8Marche(ch, ref) {
    var d = '';
    ref.forEach(function (v, i) {
      var y = ch.Y(v).toFixed(1), x0 = (ch.pl + ch.slot * i).toFixed(1), x1 = (ch.pl + ch.slot * (i + 1)).toFixed(1);
      d += (i ? 'L' + x0 + ' ' + y : 'M' + x0 + ' ' + y) + 'L' + x1 + ' ' + y;
    });
    return d;
  }
  function l8Colonnes(W) {
    var R = l1Ref(L1.b), m = l8Mois(), N = m.N, ref = l8RefSerie(R), refOk = ref.some(function (v) { return v > 0; }), H = W > 560 ? 260 : 178, pt = 26, pb = 32;
    var mx = Math.max.apply(null, m.ser.concat(l8RefTout(), [1])), top = mx * 1.04, s = l8Pas3(top), mg = l8Marges(W, top, s, refOk ? l8NomMax() : ''), pl = mg.pl, pr = mg.pr;
    var slot = (W - pl - pr) / N, bw = Math.min(slot * 0.58, 46), grand = slot >= 52, Y = function (v) { return pt + (H - pt - pb) * (1 - v / top); };
    var desc = l8Desc(R, 'Ses commandes mois par mois');
    var ch = L8_CH.cm = { id: 'cm', W: W, H: H, pl: pl, pr: pr, N: N, slot: slot, Y: Y, ref: ref.slice(), refOk: refOk, desc: desc };
    var cols = '', vl = '', lab = '', yb = Y(0), pas = slot < 40 ? 2 : 1;
    for (var i = 0; i < N; i++) {
      var cx = pl + slot * (i + 0.5), x0 = cx - bw / 2, x1 = cx + bw / 2, yt = Y(m.ser[i]), r = Math.max(0, Math.min(9, bw / 2, (yb - yt) / 2)), der = i === N - 1;
      // colonne en dégradé (plus claire en haut), la dernière — le mois en cours de lecture — plus dense que les autres ; --i = rang dans la vague
      cols += '<path class="l8-col' + (der ? ' der' : '') + '" style="--i:' + Math.min(i, 14) + '" d="M' + l8F1(x0) + ' ' + l8F1(yb) + 'L' + l8F1(x0) + ' ' + l8F1(yt + r) + 'Q' + l8F1(x0) + ' ' + l8F1(yt) + ' ' + l8F1(x0 + r) + ' ' + l8F1(yt) + 'L' + l8F1(x1 - r) + ' ' + l8F1(yt) + 'Q' + l8F1(x1) + ' ' + l8F1(yt) + ' ' + l8F1(x1) + ' ' + l8F1(yt + r) + 'L' + l8F1(x1) + ' ' + l8F1(yb) + 'Z" fill="url(#l8-g' + (der ? 'd' : 'c') + ')"/>';
      if (grand) vl += '<text class="l8-cvl" style="--i:' + Math.min(i, 14) + ';--dy:' + l8F1(yb - yt) + 'px" x="' + l8F1(cx) + '" y="' + l8F1(yt - 9) + '" text-anchor="middle" data-vers="' + Math.round(m.ser[i]) + '" data-fmt="n" data-dl="' + (Math.min(i, 14) * L8_VAGUE + 60) + '" data-du="640">' + l1Nb(m.ser[i]) + '</text>';
      if (i % pas === (N - 1) % pas) lab += '<text class="l8-mo" data-i="' + i + '" x="' + l8F1(cx) + '" y="' + (H - 8) + '" text-anchor="middle">' + esc(m.labs[i]) + '</text>';
    }
    var xd = pl + slot * (N - 0.5);
    return '<svg class="l8-tr l8-cols" id="l8-s-cm" style="--pas:' + L8_VAGUE + 'ms" viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" role="img" tabindex="0" aria-label="' + esc(desc) + '">' +
      '<defs><linearGradient id="l8-gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6FA3FF"/><stop offset="1" stop-color="#2C6CF0"/></linearGradient>' +
      '<linearGradient id="l8-gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2F7BFF"/><stop offset="1" stop-color="#0038B4"/></linearGradient>' +
      '<radialGradient id="l8-gs"><stop offset="0" stop-color="#0050E6" stop-opacity=".30"/><stop offset="1" stop-color="#0050E6" stop-opacity="0"/></radialGradient></defs>' +
      '<ellipse class="l8-sol" cx="' + l8F1(xd) + '" cy="' + l8F1(yb) + '" rx="' + l8F1(bw * 1.25) + '" ry="9" fill="url(#l8-gs)"/>' +
      l8Axe(W, pl, pr, top, s, Y) + cols +
      (refOk ? '<path class="l8-marche" pathLength="1" d="' + l8Marche(ch, ref) + '" fill="none" stroke="#8591AC" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>' +
        '<text class="l8-refnom" x="' + l8F1(W - pr + 15) + '" y="' + l8F1(Y(ref[N - 1]) + 4.5) + '">' + esc(l8Court(R.court, pr)) + '</text>' : '') + vl + lab +
      '<rect class="l8-zone" x="0" y="0" width="' + W + '" height="' + H + '" fill="#fff" fill-opacity="0"/></svg>';
  }
  function l8LierCols() {
    var svg = document.getElementById('l8-s-cm'), ch = L8_CH.cm; if (!svg || !ch) return;
    var cols = svg.querySelectorAll('.l8-col'), labs = svg.querySelectorAll('.l8-mo'), lu = document.getElementById('l8-lu'), zone = svg.querySelector('.l8-zone');
    var mp = svg.querySelector('.l8-marche'), rn = svg.querySelector('.l8-refnom'), act = -1, tm = null, tr = null, m = l8Mois(), N = ch.N;
    function mettre(i) {
      clearTimeout(tm); act = i; svg.classList.add('hov');
      Array.prototype.forEach.call(cols, function (c, k) { c.classList.toggle('act', k === i); });
      Array.prototype.forEach.call(labs, function (t) { t.classList.toggle('on', Number(t.getAttribute('data-i')) === i); });
      var R = l1Ref(L1.b), e = l8Ecart(m.ser[i], l8Fin(R.serie[L1.A.i0 + i]));
      if (lu) lu.innerHTML = l1MoisAn(m.pts[i].mk) + NB + '·' + NB + '<b>' + l1Eur(m.ser[i]) + '</b> ' + l8Pastille(e);
      svg.setAttribute('aria-label', l1MoisAn(m.pts[i].mk) + ' : ' + l1Eur(m.ser[i]) + (e ? ', ' + l8Txt(e) + ' face à ' + R.long : ''));
    }
    function repos() {
      clearTimeout(tm); act = -1; svg.classList.remove('hov'); if (lu) lu.innerHTML = ''; svg.setAttribute('aria-label', ch.desc);
      Array.prototype.forEach.call(cols, function (c) { c.classList.remove('act'); });
      Array.prototype.forEach.call(labs, function (t) { t.classList.remove('on'); });
    }
    var indice = function (e) { var r = svg.getBoundingClientRect(); return Math.max(0, Math.min(N - 1, Math.floor(((e.clientX - r.left) * ch.W / (r.width || ch.W) - ch.pl) / ch.slot))); };
    zone.addEventListener('pointerdown', function (e) { mettre(indice(e)); });
    zone.addEventListener('pointermove', function (e) { var i = indice(e); if (i !== act) mettre(i); });
    zone.addEventListener('pointerleave', function (e) { if (e.pointerType !== 'touch') repos(); });
    ['pointerup', 'pointercancel'].forEach(function (n) { zone.addEventListener(n, function (e) { if (e.pointerType === 'touch') { clearTimeout(tm); tm = setTimeout(repos, 1600); } }); });
    svg.addEventListener('keydown', function (e) {
      var k = e.key, i = act < 0 ? N - 1 : act;
      if (k === 'ArrowLeft') i = Math.max(0, i - 1); else if (k === 'ArrowRight') i = Math.min(N - 1, i + 1); else if (k === 'Home') i = 0; else if (k === 'End') i = N - 1;
      else if (k === 'Escape') { repos(); return; } else return;
      e.preventDefault(); mettre(i);
    });
    svg.addEventListener('blur', repos);
    ch.api = { indice: function () { return act; }, aller: mettre, setRef: function (neuf, nom) {
      var de = ch.ref.slice(), R = l1Ref(L1.b); neuf = l8Serie(neuf); ch.desc = l8Desc(R, 'Ses commandes mois par mois');
      if (rn) rn.textContent = l8Court(nom, ch.pr);
      if (tr) tr.stop();
      if (mp) tr = l8Tween(620, function (t) { ch.ref = de.map(function (v, i) { return v + (neuf[i] - v) * l8Doux(l8Borne(t * 1.5 - 0.5 * (N > 1 ? i / (N - 1) : 0))); }); mp.setAttribute('d', l8Marche(ch, ch.ref)); if (rn) rn.setAttribute('y', l8F1(ch.Y(ch.ref[N - 1]) + 4.5)); });
      else ch.ref = neuf;
      if (act >= 0) mettre(act); else svg.setAttribute('aria-label', ch.desc);
    } };
  }
  function l8RebaseCols() {
    var ch = L8_CH.cm, R = l1Ref(L1.b), ref = l8RefSerie(R);
    if (!ch || !ch.api || !document.getElementById('l8-s-cm')) return;
    if (ch.refOk !== ref.some(function (v) { return v > 0; })) { l8Peindre(['commandes']); return; }
    ch.api.setRef(ref, R.court);
  }

  // ── Catégories : une petite courbe sur la période par ligne ; un clic déplie SA courbe en grand (même geste)
  function l8CatPar(key) { var a = L1.A.cats; for (var i = 0; i < a.length; i++) { if (a[i].key === key) return a[i]; } return null; }
  function l8CatSerie(c) { var i0 = L1.A.i0; return l8Mois().pts.map(function (p, i) { return l8Fin(c.caByM[i0 + i]); }); }
  function l8CatRef(c, R) { var i0 = L1.A.i0, ser = R.catSerie(c) || []; return l8Mois().pts.map(function (p, i) { return l8Fin(ser[i0 + i]); }); }
  // cle = clé de la catégorie (identifiants de dégradé uniques). Même matière que la grande courbe, en petit : trait en dégradé,
  // lumière sous le trait, dernier point éclairé.
  function l8Mini(ser, ref, W, absente, cle) {
    var N = ser.length, H = 38, mx = Math.max.apply(null, ser.concat(ref, [1]));
    var X = function (i) { return N > 1 ? 4 + (W - 8) * i / (N - 1) : W / 2; }, Y = function (v) { return 5 + (H - 10) * (1 - v / mx); };
    var pts = function (a) { return a.map(function (v, i) { return [X(i), Y(v)]; }); };
    var refOk = ref.some(function (v) { return v > 0; }), d = N > 1 ? l8Lisse(pts(ser)) : '', xf = l8F1(X(N - 1)), yf = l8F1(Y(ser[N - 1]));
    return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
      '<defs><linearGradient id="l8-gm-' + cle + '" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0050E6" stop-opacity=".20"/><stop offset="1" stop-color="#0050E6" stop-opacity="0"/></linearGradient>' +
      '<linearGradient id="l8-gt-' + cle + '" gradientUnits="userSpaceOnUse" x1="4" y1="0" x2="' + (W - 4) + '" y2="0"><stop offset="0" stop-color="#0B3AA8"/><stop offset="1" stop-color="#2F7BFF"/></linearGradient>' +
      '<radialGradient id="l8-gp-' + cle + '"><stop offset="0" stop-color="#2F7BFF" stop-opacity=".45"/><stop offset="1" stop-color="#2F7BFF" stop-opacity="0"/></radialGradient></defs>' +
      (absente || N < 2 ? '' : '<path class="l8-ma" d="' + d + 'L' + xf + ' ' + (H - 2) + 'L' + l8F1(X(0)) + ' ' + (H - 2) + 'Z" fill="url(#l8-gm-' + cle + ')"/>') +
      (refOk ? '<path d="' + (N > 1 ? l8Lisse(pts(ref)) : 'M' + (X(0) - 8) + ' ' + l8F1(Y(ref[0])) + 'h16') + '" fill="none" stroke="#8591AC" stroke-width="1.8" stroke-linecap="round"/>' : '') +
      (absente ? '' : (N > 1 ? '<path class="l8-m1" pathLength="1" d="' + d + '" fill="none" stroke="url(#l8-gt-' + cle + ')" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>' : '') +
        '<circle class="l8-m3" cx="' + xf + '" cy="' + yf + '" r="10" fill="url(#l8-gp-' + cle + ')"/><circle class="l8-m2" cx="' + xf + '" cy="' + yf + '" r="3.8" fill="#0050E6" stroke="#fff" stroke-width="1.4"/>') + '</svg>';
  }
  function l8Minis() {
    var R = l1Ref(L1.b);
    Array.prototype.forEach.call(document.querySelectorAll('.l8-mini[data-mini]'), function (el) {
      var k = el.getAttribute('data-mini'), c = l8CatPar(k); if (!c || el.closest('[hidden]')) return;
      l8Cadre(el, 'categories'); el.innerHTML = l8Mini(l8CatSerie(c), l8CatRef(c, R), Math.max(80, l8Larg(el, 160)), c.ca <= 0, String(k).replace(/[^0-9A-Za-z_-]/g, ''));
    });
  }
  // la grande courbe d'une catégorie, au-dessus de ce qui s'y rattache
  function l8CourbeCat(key) {
    var box = document.getElementById('l8-dcv-' + key), lu = document.getElementById('l8-lu-' + key), c = l8CatPar(key); if (!box || !c) return;
    var A = L1.A, R = l1Ref(L1.b), m = l8Mois(), N = m.N, ser = l8CatSerie(c), id = 'cc' + key, W = Math.max(240, l8Larg(box, 440));
    var tout = l8CatRef(c, l1Ref('reseau')); if (L1.G) tout = tout.concat(l8CatRef(c, l1Ref('groupement')));
    var ref = l8CatRef(c, R), refAt = function (i) { return l8Fin(ref[i]); };
    // l'horloge du dépli (posée par l8Hauteur à l'ouverture) : un redessin en route reprend le tracé où il en était
    if (L1.vu['d:' + key] != null) l8EtatEl(box, 'd:' + key, false, 'l8-'); else box.style.removeProperty('--l8t');
    box.innerHTML = l8Tracer({ id: id, W: W, H: W > 560 ? 240 : 190, ser: ser, ref: ref, refTout: tout, nom: R.court, nomMax: l8NomMax(), labs: m.labs, desc: l8Desc(R, c.label + ', mois par mois') });
    l8Trait(document.getElementById('l8-s-' + id), 'd:' + key);
    var api = l8Lier(id, {
      texte: function (i) { var e = l8Ecart(ser[i], refAt(i)); return l1MoisAn(m.pts[i].mk) + ' : ' + l1Eur(ser[i]) + (e ? ', ' + l8Txt(e) + ' face à ' + R.long : ''); },
      actif: function (i) { if (lu) lu.innerHTML = l1MoisAn(m.pts[i].mk) + NB + '·' + NB + '<b>' + l1Eur(ser[i]) + '</b> ' + l8Pastille(l8Ecart(ser[i], refAt(i))); },
      repos: function () { if (api) api.aller(N - 1); }
    });
    if (api) api.aller(N - 1);
  }
  // la hauteur du dépli s'anime (jamais rejouée par un redessin : seul un clic l'appelle)
  function l8Hauteur(d, ouvrir) {
    clearTimeout(d._ht); d.style.overflow = 'hidden';
    if (l8Calme()) { d.style.overflow = ''; if (!ouvrir) d.hidden = true; return; }
    // à l'ouverture, la courbe de la catégorie se trace comme celle du Résumé, sur sa propre horloge
    if (ouvrir) {
      var key = d.id.slice(5), box = document.getElementById('l8-dcv-' + key);
      L1.vu['d:' + key] = l8Now() + 120;
      if (box) { l8EtatEl(box, 'd:' + key, false, 'l8-'); l8Trait(box.querySelector('svg.l8-tr'), 'd:' + key); }
    }
    var h = d.scrollHeight;
    d.style.height = ouvrir ? '0px' : h + 'px'; void d.offsetHeight;
    d.style.transition = 'height .38s var(--ease)'; d.style.height = ouvrir ? h + 'px' : '0px';
    d._ht = setTimeout(function () { d.style.transition = ''; d.style.height = ''; d.style.overflow = ''; if (!ouvrir) d.hidden = true; }, 400);
  }

  // ── Ne commande plus : frise des mois de la période, un point par produit au mois de son dernier achat
  function l8Frises() {
    var N = l8Mois().N;
    Array.prototype.forEach.call(document.querySelectorAll('.l8-frz'), function (el, fi) {
      if (el.closest('[hidden]')) return;
      var W = Math.max(200, l8Larg(el, 360)), slot = W / N, lab = el.hasAttribute('data-lab'), H = lab ? 22 : 44, h = '', cx = function (i) { return slot * (i + 0.5); };
      if (lab) { var m = l8Mois(); for (var i = (N - 1) % (slot < 36 ? 2 : 1); i < N; i += (slot < 36 ? 2 : 1)) h += '<text x="' + l8F1(cx(i)) + '" y="16" text-anchor="middle">' + esc(m.labs[i]) + '</text>'; }
      else {
        var k = Math.max(0, Math.min(N - 1, Number(el.getAttribute('data-mi')) || 0)), xr = function (i) { return (N > 1 ? i / (N - 1) : 0).toFixed(3); };
        // la frise se déroule de gauche à droite : --x = place du mois (0 à 1), chaque point s'allume quand le balayage y passe
        for (var j = 0; j < N; j++) h += '<circle class="l8-fm" style="--x:' + xr(j) + '" cx="' + l8F1(cx(j)) + '" cy="22" r="2.4" fill="#D5DCEB"/>';
        h += (k < N - 1 ? '<line class="l8-sil" style="--x:' + xr(k) + '" x1="' + l8F1(cx(k)) + '" x2="' + l8F1(cx(N - 1)) + '" y1="22" y2="22" stroke="#8591AC" stroke-width="2.5" stroke-linecap="round" stroke-dasharray="1 6"/>' : '') +
          '<g transform="translate(' + l8F1(cx(k)) + ' 22)" style="--x:' + xr(k) + '"><circle class="l8-fdot l8-fh" r="16" fill="url(#l8-gf-' + fi + ')"/><circle class="l8-fdot" r="6.5" fill="#0050E6" stroke="#fff" stroke-width="2.5"/></g>';
      }
      l8Cadre(el, 'neplus'); el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="' + W + '" height="' + H + '" aria-hidden="true">' +
        (lab ? '' : '<defs><radialGradient id="l8-gf-' + fi + '"><stop offset="0" stop-color="#2F7BFF" stop-opacity=".40"/><stop offset=".5" stop-color="#2F7BFF" stop-opacity=".14"/><stop offset="1" stop-color="#2F7BFF" stop-opacity="0"/></radialGradient></defs>') + h + '</svg>';
    });
  }

  // Les rubriques construites à la demande (les autres — Fiche, Notes, Tout le détail — portent des formulaires : construites une fois)
  var L8_F = { resume: l8Resume, proposer: l8Proposer, commandes: l8Commandes, categories: l8Categories, neplus: l8NePlus, meilleurs: l8Top };

  // Le détail d'une catégorie, sur place (mois par mois, sa part, meilleurs produits, ce qu'elle ne commande plus, à proposer)
  // Le dépli d'une catégorie (construit à l'ouverture)
  function l8DetailHtml(key) {
    var A = L1.A, R = l1Ref(L1.b), c = null, i;
    for (i = 0; i < A.cats.length; i++) { if (A.cats[i].key === key) c = A.cats[i]; }
    if (!c) return '';
    var h = '';
    if (c.ca <= 0) {
      h += '<p class="large">Elle n’en commande pas. ' + esc(cap(R.que)) + ' en commande pour <b>' + l1Eur(R.catMoy(c)) + '</b> par mois (' + esc(l1PeriodeMoy(A)) + ').</p>';
    } else {
      var p = A.caTot > 0 ? Math.round(c.ca / A.caTot * 100) : 0;
      var rv = R.catSerie(c)[A.n - 1];
      h += '<div><h4>Ses ' + A.nAct + ' mois</h4><div class="l8-lu2" id="l8-lu-' + key + '"></div><div class="l8-dcv" id="l8-dcv-' + key + '"></div>' +
        '<p>' + cap(MOIS_LONG[A.last.mk % 12]) + ' : <b>' + l1Eur(c.caByM[A.n - 1] || 0) + '</b>, contre <b>' + l1Eur(rv || 0) + '</b> pour ' + esc(R.long) + '.</p></div>';
      h += '<div><h4>Sa part, ' + l1PeriodeCumul(A) + '</h4><p><b>' + l1Pct(p) + '</b> de ses commandes · <b>' + l1Nb(c.refs) + '</b> produit' + (c.refs > 1 ? 's' : '') + ' différent' + (c.refs > 1 ? 's' : '') + '.</p>' +
        '<div class="l8-piste-p"><i style="width:' + Math.max(0, Math.min(100, p)) + '%"></i></div></div>';
      if (c.top && c.top.length) {
        var t5 = c.top.slice(0, 5);
        h += '<div><h4>' + (t5.length > 1 ? 'Ses ' + t5.length + ' meilleurs produits' : 'Son meilleur produit') + ', ' + l1PeriodeCumul(A) + '</h4>';
        t5.forEach(function (t) { h += '<div class="l8-dp l8-dp3"><span class="l8-dpn">' + esc(t.designation) + '</span><b class="mono">' + l1Eur(t.ca) + '</b><span class="l8-dpq">' + l1Nb(t.qte) + NB + 'boîte' + (t.qte > 1 ? 's' : '') + '</span></div>'; });
        h += '</div>';
      }
    }
    var np = L1.np && L1.np.connu ? L1.np.lignes.filter(function (q) { return q.cat === key; }) : [];
    if (np.length) {
      h += '<div><h4>Elle ne commande plus</h4>';
      np.slice(0, 5).forEach(function (q) { h += '<div class="l8-np"><b>' + esc(q.nom) + '</b><span>dernière commande en ' + esc(l1YmLong(q.dernier)) + '</span></div>'; });
      if (np.length > 5) h += '<p class="pha-sub l8-interne">Et ' + (np.length - 5) + ' autre' + (np.length - 5 > 1 ? 's' : '') + ' : voir « Tout le détail ».</p>';
      h += '</div>';
    }
    var pr = [], vus = {};
    [['reseau', L1.dataR, 'du réseau'], ['groupement', L1.dataG, L1.hasGrp ? 'de ' + A.grpName : '']].forEach(function (src) {
      var d = src[1]; if (!d || !d.cats) return;
      d.cats.forEach(function (o) {
        if (o.cat.key !== key) return;
        o.rows.slice(0, 5).forEach(function (r) {
          var cle = r.cip, e = vus[cle]; if (!e) { e = vus[cle] = { n: l1NomProduit(r), m: [] }; pr.push(e); }
          e.m.push('commandé par <b>' + l1Pct(l1PartDes(r, d.total)) + '</b> des officines ' + esc(src[2]));
        });
      });
    });
    if (pr.length) {
      h += '<div><h4>À lui proposer dans cette catégorie</h4>';
      pr.forEach(function (q) { h += '<div class="l8-dp">' + q.n + '<span>' + q.m.map(function (m) { return '<i class="l8-cp">' + m + '</i>'; }).join('') + '</span></div>'; });
      h += '</div>';
    }
    return h;
  }

  // Construit (ou reconstruit) les six rubriques de chiffres, l'une sous l'autre, sans jamais refaire la fiche.
  // garde = rubriques déjà construites qu'on ne touche pas (« Face à » : leur repère glisse, rien n'est redessiné) ;
  // dans ce cas les autres sont refaites sans mouvement.
  function l8Afficher(garde) {
    var p = document.querySelector('.pha.l8'); if (!p) return;
    p.setAttribute('data-ong', L1.ong);
    var tt = document.getElementById('l8-stat-tete'); if (tt && tt.getAttribute('data-ok') !== String(L1.k)) { tt.innerHTML = l8TeteStats(); tt.setAttribute('data-ok', String(L1.k)); }
    var neuves = [];
    Object.keys(L8_F).forEach(function (k) {
      var el = document.getElementById('l8-v-' + k);
      if (!el || el.getAttribute('data-ok') === String(L1.k)) return;
      if (garde && garde.indexOf(k) >= 0 && el.getAttribute('data-ok')) { el.setAttribute('data-ok', String(L1.k)); return; }
      el.innerHTML = L8_F[k](); el.setAttribute('data-ok', String(L1.k));
      l8Etat(k, !!garde); l8Lignes(el, !!garde); l8Compteurs(k); neuves.push(k);
    });
    l8Peindre(garde ? neuves : null); l8Observer(); l8Sommaire();
  }
  // Ce qui dépend de la largeur réelle : courbe, colonnes, petites courbes, frises, courbe d'une catégorie ouverte.
  // quoi = liste de rubriques à (re)dessiner (toutes si absent). Le redessin ne rejoue jamais l'arrivée : l'horloge reprend (--l8t).
  function l8Peindre(quoi) {
    if (L1.ong !== 'stats' || !L1.A) return;
    var veut = function (k) { return !quoi || quoi.indexOf(k) >= 0; }, vis = function (el) { return el && !el.closest('[hidden]'); };
    var g = document.getElementById('l8-graph');
    if (veut('resume') && vis(g)) { l8Cadre(g, 'resume'); g.innerHTML = l8CourbeResume(Math.max(260, l8Larg(g, 320))); l8LierResume(); l8Jouer('resume'); }
    var c = document.getElementById('l8-cmd');
    if (veut('commandes') && vis(c)) { l8Cadre(c, 'commandes'); c.innerHTML = l8Colonnes(Math.max(260, l8Larg(c, 700))); l8LierCols(); l8Compteurs('commandes', c); }
    if (veut('categories')) { l8Minis(); Object.keys(L1.ouv).forEach(function (k) { if (L1.ouv[k]) l8Detail(k); }); }
    if (veut('neplus')) l8Frises();
  }
  function l8Detail(key) {
    var d = document.getElementById('l8-d-' + key); if (!d || d.hidden) return;
    d.innerHTML = l8DetailHtml(key);
    l8CourbeCat(key);
  }
  // Sommaire : la ligne de la rubrique à l'écran est marquée (la dernière rubrique dont le haut est passé sous la ligne des 140 px)
  function l8Sommaire() {
    var p = document.querySelector('.pha.l8'); if (!p || L1.ong !== 'stats') return;
    var cur = L8_RUB[0][0];
    if (L1.verrou) cur = L1.verrou;
    else {
      L8_RUB.forEach(function (m) { var s = document.getElementById('l8-v-' + m[0]); if (s && s.getBoundingClientRect().top <= 140) cur = m[0]; });
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) cur = L8_RUB[L8_RUB.length - 1][0];
    }
    L1.rub = cur;
    var act = null;
    Array.prototype.forEach.call(p.querySelectorAll('.l8-row'), function (b) { if (b.getAttribute('data-r') === cur) { b.setAttribute('aria-current', 'page'); act = b; } else b.removeAttribute('aria-current'); });
    // le repère de la rubrique active GLISSE d'une ligne à l'autre (posé sans mouvement la première fois, après chaque redessin)
    var g = p.querySelector('.l8-gliss');
    if (g && act && act.offsetHeight) {
      var y = act.offsetTop, neuf = !g.classList.contains('on');
      if (g._y === y) return;
      g._y = y;
      if (neuf) g.classList.add('nt');
      g.style.height = act.offsetHeight + 'px'; g.style.transform = 'translateY(' + y + 'px)'; g.classList.add('on');
      if (neuf) { void g.offsetHeight; g.classList.remove('nt'); }
    }
  }
  if (!window.__l8Scroll) {
    window.__l8Scroll = true;
    var _l8Att = false;
    window.addEventListener('scroll', function () { if (_l8Att) return; _l8Att = true; requestAnimationFrame(function () { _l8Att = false; if (document.querySelector('.pha.l8')) l8Sommaire(); }); }, { passive: true });
    ['wheel', 'touchstart', 'keydown'].forEach(function (n) { window.addEventListener(n, function () { L1.verrou = null; }, { passive: true }); });
  }
  var _l8T = null;
  if (!window.__l8Resize) {
    window.__l8Resize = true;
    window.addEventListener('resize', function () { clearTimeout(_l8T); _l8T = setTimeout(function () { if (document.querySelector('.pha.l8')) l8Peindre(); }, 120); });
  }
  // « Tous les chiffres en détail » : les blocs d'avant, contenu inchangé, repliés
  function l1ToutHtml(pid, A) {
    return analyseTranches(A) + analyseParts(A) + analyseTop5(A) + analyseNePlus(pid);
  }
  function l1ToutSection(pid, A) {
    var open = sectionOpen('tout');
    return '<div class="ph-section l8-tout" id="l8-tout">' +
      '<div class="v2-section-head ph-sh-toggle" data-sec="tout" role="button" tabindex="0" aria-expanded="' + (open ? 'true' : 'false') + '" onclick="V2.pharmaL.tout()" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();V2.pharmaL.tout();}">' +
        '<h2 class="v2-sh-t">Tous les chiffres en détail</h2><span class="v2-sh-s">tableau par catégorie, graphes, meilleurs produits, frise de « Ne commande plus »</span>' +
        '<span class="v2-sh-end v2-section-chev' + (open ? ' open' : '') + '">' + ICO('chev', 16) + '</span></div>' +
      '<div id="l8-tout-body"' + (open ? '' : ' hidden') + '>' + (open ? l1ToutHtml(pid, A) : '') + '</div></div>';
  }
  // Après un filtre interne au détail (unité des parts, onglets) : on ne refait que cette zone.
  function l1MajTout() {
    var b = document.getElementById('l8-tout-body');
    if (!b || !L1.A || b.hidden) return false;
    b.innerHTML = l1ToutHtml(L1.pid, L1.A);
    if (V2.motion && V2.motion.pass) V2.motion.pass();
    return true;
  }

  V2.pharmaL = {
    // Porte d'entrée : une rubrique de chiffres = onglet « Stats » et défilement jusqu'à elle ; « fiche » et « notes » = onglet « Infos » (« notes » défile jusqu'aux notes). Jamais V2.render.
    go: function (r) {
      var infos = (r === 'fiche' || r === 'notes');
      if (infos && L1.vue === 'pharmacien') return;
      if (!infos && !document.getElementById('l8-v-' + r)) return;
      if (r === 'tout' && L1.vue === 'pharmacien') return;
      V2.pharmaL.onglet(infos ? 'infos' : 'stats', true);
      var el = document.getElementById(infos ? (r === 'notes' ? 'l8-notes-t' : 'l8-p-infos') : 'l8-v-' + r); if (!el) return;
      if (!infos) { L1.rub = r; L1.verrou = r; clearTimeout(L1.tv); L1.tv = setTimeout(function () { L1.verrou = null; l8Sommaire(); }, 1500); l8Sommaire(); }
      var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      try { el.scrollIntoView({ behavior: calme ? 'auto' : 'smooth', block: 'start' }); } catch (e) { el.scrollIntoView(true); }
    },
    // Les deux onglets : on montre une zone, on cache l'autre
    onglet: function (o, garder) {
      if (o !== 'infos') o = 'stats';
      if (o === 'infos' && L1.vue === 'pharmacien') return;
      var change = L1.ong !== o; L1.ong = o;
      var p = document.querySelector('.pha.l8'); if (!p) return;
      p.setAttribute('data-ong', o);
      ['stats', 'infos'].forEach(function (k) {
        var b = document.getElementById('l8-t-' + k), z = document.getElementById('l8-p-' + k), on = k === o;
        if (b) { b.setAttribute('aria-selected', on ? 'true' : 'false'); b.tabIndex = on ? 0 : -1; }
        if (z) z.hidden = !on;
      });
      if (change) { l8Peindre(); if (!garder) { try { window.scrollTo(0, 0); } catch (e) {} } l8Sommaire(); }
    },
    // Flèches gauche / droite entre les deux onglets
    touche: function (e) {
      var k = e.key; if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'Home' && k !== 'End') return;
      e.preventDefault();
      var o = (k === 'ArrowLeft' || k === 'Home') ? 'stats' : 'infos';
      V2.pharmaL.onglet(o); var b = document.getElementById('l8-t-' + o); if (b) b.focus();
    },
    // « Face à » : le repère GLISSE (courbe du Résumé, escalier des Commandes) ; Catégories est refaite sans mouvement
    base: function (k) {
      if (k === 'groupement' && !L1.G) k = 'reseau';
      if (k === L1.b) return;
      L1.b = k; L1.k++;
      l8Afficher(['resume', 'commandes', 'proposer', 'neplus', 'meilleurs']);
      l8RebaseResume(); l8RebaseCols();
    },
    aide: function (btn) {
      var v = btn.closest ? btn.closest('.l8-tete,.l8-st-tete') : null, t = v && v.nextElementSibling; if (!t || !t.classList.contains('l8-aide-txt')) t = v && v.querySelector('.l8-aide-txt'); if (!t) return;
      t.hidden = !t.hidden; btn.setAttribute('aria-expanded', t.hidden ? 'false' : 'true');
    },
    cat: function (key) {
      var d = document.getElementById('l8-d-' + key); if (!d) return;
      var ouv = d.hidden;                      // fermé → on l'ouvre
      // une seule catégorie ouverte à la fois
      Object.keys(L1.ouv).forEach(function (k) {
        if (k === key || !L1.ouv[k]) return;
        var o = document.getElementById('l8-d-' + k), b = o && o.previousElementSibling;
        L1.ouv[k] = false; if (b) b.setAttribute('aria-expanded', 'false'); if (o) l8Hauteur(o, false);
      });
      L1.ouv[key] = ouv;
      var b = d.previousElementSibling; if (b) b.setAttribute('aria-expanded', ouv ? 'true' : 'false');
      if (!ouv) { l8Hauteur(d, false); return; }
      d.hidden = false; l8Detail(key); l8Hauteur(d, true);
      if (!l8Calme()) { d.classList.add('l8-lit'); d.style.setProperty('--l8t', '0ms'); clearTimeout(d._ft); d._ft = setTimeout(function () { d.classList.remove('l8-lit'); d.style.removeProperty('--l8t'); }, 1100); }
    },
    plus: function (w) { L1.tous[w] = !L1.tous[w]; L1.k++; l8Afficher(); },
    // « Modifier » : les formulaires existants remplacent la lecture ; « Terminer » les referme.
    modifier: function () {
      var p = document.getElementById('l8-p-infos'); if (!p) return;
      L1.edit = !L1.edit; p.setAttribute('data-edit', L1.edit ? '1' : '0');
      var b = document.getElementById('l8-modif'); if (b) b.textContent = L1.edit ? 'Terminer' : 'Modifier';
      if (L1.edit) return;
      // À la fermeture, la lecture reprend ce qui vient d'être saisi (les formulaires enregistrent comme avant)
      var pid = L1.pid, vals = {}, avant = JSON.stringify(_coordSaisie[pid] || {});
      Array.prototype.forEach.call(p.querySelectorAll('.v2-profil-box [data-fk]'), function (f) {
        var k = f.getAttribute('data-fk'), v = (f.value || '').trim(), box = f.closest('.v2-profil-box'), seed = {};
        try { seed = JSON.parse(box.getAttribute('data-seed') || '{}') || {}; } catch (e) {}
        if (v && v !== '__add__' && (v !== seed[k] || (_coordSaisie[pid] || {})[k] != null || k === 'tel' || k === 'email' || k === 'adresse' || k === 'relance_date')) vals[k] = v;
      });
      var neuf = Object.assign({}, _coordSaisie[pid] || {}, vals);
      if (JSON.stringify(neuf) !== avant) { _coordSaisie[pid] = neuf; V2.render(); }
    },
    // « Tout le détail » : la dernière rubrique, repliée ; à l'ouverture elle ouvre aussi le tableau interne
    detail: function () {
      var b = document.getElementById('l8-tout-btn'), c = document.getElementById('l8-tout-corps'); if (!b || !c) return;
      var ouv = c.hidden; c.hidden = !ouv; b.setAttribute('aria-expanded', ouv ? 'true' : 'false');
      if (ouv) V2.pharmaL.tout(true);
    },
    tout: function (ouvrir) {
      var b = document.getElementById('l8-tout-body'); if (!b) return;
      var ouv = (ouvrir === true) ? true : b.hidden;
      if (ouv && !b.firstChild) { b.innerHTML = l1ToutHtml(L1.pid, L1.A); if (V2.motion && V2.motion.pass) V2.motion.pass(); }
      b.hidden = !ouv; sectionCollapsed.tout = !ouv;
      var h = document.querySelector('#l8-tout .v2-section-head'); if (h) h.setAttribute('aria-expanded', ouv ? 'true' : 'false');
      var ch = document.querySelector('#l8-tout .v2-section-chev'); if (ch) ch.classList.toggle('open', ouv);
    },
    // Vue « À montrer au pharmacien » : liste blanche en CSS (.pha-wrap[data-vue]), pas de nouveau rendu.
    vue: function (v) {
      L1.vue = v || (L1.vue === 'pharmacien' ? 'commercial' : 'pharmacien');
      var w = document.querySelector('.pha-wrap'); if (w) w.setAttribute('data-vue', L1.vue);
      document.body.classList.toggle('l8-vp', L1.vue === 'pharmacien');
      if (L1.vue === 'pharmacien') V2.pharmaL.onglet('stats', true);   // « Infos » est interne
      l8Afficher(); l8Sommaire();
    }
  };
  // Quand on quitte la fiche, la vue pharmacien ne reste pas collée au reste de l'application.
  if (!window.__l8Hash) {
    window.__l8Hash = true;
    window.addEventListener('hashchange', function () {
      var r = (location.hash || '').replace(/^#/, '').split('/')[0];
      if (r !== 'pharma') document.body.classList.remove('l8-vp');
    });
  }

  // ══════════════════════════════════════════════════════════════════════════
  // 20/11/2026 — fiche « Le rendez-vous » (maquette v1). Une colonne : en-tête (aube) → sommaire collant 1-5 (+ 6 interne) →
  // 1 Chiffres · 2 Produits à proposer · 3 Produits qui ne sont plus commandés · 4 Par catégorie, mois par mois · 5 Génériqueurs et biosimilaires
  // → 6 « Côté Intégral » (tout l'interne, en dernier : le cacher ne déplace rien au-dessus). Une seule fiche, mêmes blocs dans les deux vues :
  // la bascule ne fait que montrer / cacher les blocs `vi-int` (mécanisme existant : data-vue + CSS). Préfixe CSS : fdr-.
  // ══════════════════════════════════════════════════════════════════════════
  // 21/11/2026 (Will) : « Produits à proposer » retiré de la fiche — ces produits sont déjà dans les listes.
  var FDR_CH = [[1, 'Chiffres'], [2, 'Produits qui ne sont plus commandés'], [3, 'Par catégorie, mois par mois'], [4, 'Génériqueurs et biosimilaires'], [5, 'Comparaison à nos clients']];
  var FDR_SOM = ['Chiffres', 'Ne commande plus', 'Catégories', 'Génériqueurs', 'Nos clients'];   // 26/11/2026 — « Plus commandés » se lisait comme « Les plus commandés » (le contraire)
  function fdrRond(tag, attrs, ic, nom, pri) {
    return '<' + tag + ' class="fdr-rond' + (pri ? ' pri' : '') + '" ' + attrs + '><span class="fdr-rond-i">' + fbIc(ic, 22) + '</span><span class="fdr-rond-l">' + nom + '</span></' + tag + '>';
  }
  function fdrActions(pid, pidSafe, tel, mail, voitVentes) {
    // 03/12/2026 — v5 : un seul geste par chose. Appeler = le numéro des Coordonnées (et la barre du pouce au téléphone) ;
    // Note et Comparer sont dans le tiroir « Côté Intégral ». Rendez-vous : « Maintenant » ou « Me le rappeler le… » (V2.fdrRdv).
    var r = [];
    if (mail) r.push(fdrRond('a', 'href="mailto:' + esc(mail) + '"', 'mel', 'E-mail'));
    if (mail && V2.rdv) r.push(fdrRond('button', 'type="button" aria-haspopup="dialog" onclick="V2.fdrRdv(\'' + pidSafe + '\',this)" title="Lui envoyer le lien pour choisir son créneau, maintenant ou à une date choisie"', 'rdv', 'Rendez-vous'));
    if (V2.pages.produits) r.push(fdrRond('button', 'type="button" onclick="V2.go(\'produits\', \'' + pidSafe + '\')" title="Le Catalogue pour cette officine"', 'prod', 'Produits'));
    return r.length ? '<div class="fdr-ronds">' + r.join('') + '</div>' : '';
  }
  // les trois grands boutons d'action (la feuille s'ouvre par V2.fbOuvre, état posé par fbBloc)
  function fdrGrandsBoutons(pid, voitVentes, seulLogiciel) {
    if (!voitVentes || !fbC) return '';
    var lgo = (!isEscale() && !isOpso()) ? txLgoDetect(pid, null) : null;
    var lgoB = lgo !== null ? '<button type="button" class="fdr-gb fi-gb" data-k="logiciel" aria-haspopup="dialog" onclick="V2.fbOuvre(\'logiciel\',this)" title="Les produits les plus commandés du réseau, hors génériques, au format de son logiciel">' + fbIc('logiciel', 20) + '<span class="fi-gb-t">' + esc(fiLgoTitre(lgo)) + '</span></button>' : '';
    if (seulLogiciel) return lgoB ? '<div class="fdr-gbs">' + lgoB + '</div>' : '';   // bande du téléphone : Transmettre et la tâche sont dans la barre du pouce
    return '<div class="fdr-gbs">' +
      // 03/12/2026 — v5 : « Choisir quoi lui transmettre » disparaît ; « Documents » ouvre les Documents commerciaux (PDF), comme l'onglet du même nom
      // 05/12/2026 (Will) : le bouton menait à « Documents » (tarifs et catalogues des concurrents) au lieu de « Documents commerciaux » (#doccom : aperçu + envoi)
      (V2.pages.doccom && V2.doccom && V2.doccom.ouvert() ? '<button type="button" class="fdr-gb pri" onclick="V2.go(\'doccom\',\'' + esc(String(pid).replace(/[\\'"<>&]/g, '')) + '\')" title="Les Documents commerciaux (PDF) : les voir et les lui envoyer">' + fbIc('tx', 20) + '<span>Documents commerciaux</span></button>' : '') +
      (V2.todo && V2.todo.menu ? '<button type="button" class="fdr-gb" onclick="V2.fbOuvre(\'todo\',this)" title="Après le rendez-vous, ouverture de compte, autre chose à faire">' + fbIc('todo', 20) + '<span>Tâche</span></button>' : '') +
      lgoB + '</div>';
  }
  function fdrEcart(v, moy, o) {
    var k = cl1Ecart(v, moy); if (k == null) return '<span class="fdr-ec fdr-ec-0">—</span>';
    var sens = (o && o.sens != null) ? o.sens : 1, pc = Math.round((v - moy) / Math.abs(moy) * 100);
    var cls = k === 0 || !sens ? 'fdr-ec-n' : ((k > 0) === (sens > 0) ? 'fdr-ec-ok' : 'fdr-ec-bad');
    if (k === 0) return '<span class="fdr-ec fdr-ec-n" title="Dans la moyenne (à 10 % près)">≈ <small>moyenne</small></span>';
    return '<span class="fdr-ec ' + cls + '" title="' + (k > 0 ? 'Plus haut' : 'Plus bas') + ' que la moyenne de nos clients">' + (k > 0 ? '▲ +' : '▼ −') + Math.abs(pc) + ' %</span>';
  }
  // UNE comparaison à la moyenne de nos clients (remplace trois blocs de barres) : un tableau, une légende, l'écart dit par un signe et une couleur
  function fdrComparaison(pid, A, S, marge, mode) {
    var pg = mode === 'page', mg = mode === 'marge';
    var rang = A.rank ? '<p class="fdr-rang"><b>' + V2.fmtNum(A.rank) + (A.rank === 1 ? 're' : 'e') + '</b> sur ' + V2.fmtNum(A.nOff) + ' officines actives ' + esc(cl1PerVDe()) +
      ' (au moins une commande), classées par chiffre d’affaires' + (A.grpRank ? ' · ' + V2.fmtNum(A.grpRank) + (A.grpRank === 1 ? 're' : 'e') + ' sur ' + V2.fmtNum(A.nGrp) + ' chez ' + esc(A.grpName) : '') + '</p>' : '';
    if (!S && mg) return '';
    if (!S) return '<div class="fdr-bloc fdr-comp"><h3>Comparaison à nos clients</h3>' + rang + '<p class="fdr-leg">La moyenne de nos clients n’est pas encore chargée pour cette officine.</p></div>';
    var M = S.moy, R = rentabiliteDe(pid), NM = V2.notreMarge;
    var ligne = function (n, v, moy, fmt, o) {
      if (v == null || !isFinite(v)) return '';
      var estMarge = /^Notre marge/.test(n) || !!(o && o.marge);
      if ((pg && estMarge) || (mg && !estMarge)) return '';
      return '<tr><th scope="row">' + n + '</th><td class="num"><b>' + fmt(v) + '</b></td><td class="num fdr-moy">' + (moy != null && isFinite(moy) ? fmt(moy) : '—') + '</td><td class="num">' + fdrEcart(v, moy, o) + '</td></tr>';
    };
    var tete = '<thead><tr><th scope="col"><span class="fdr-sr">Mesure</span></th><th scope="col" class="num">Cette officine</th><th scope="col" class="num">Moyenne de nos ' + (M.n ? V2.fmtNum(M.n) + ' ' : '') + 'clients</th><th scope="col" class="num">Écart</th></tr></thead>';
    var corps = ligne('Chiffre d’affaires par mois', S.ca, M.caMois, V2.fmtEur) +
      ligne('Notre marge Intégral par mois', S.mg, M.mgMois, V2.fmtEur) +
      ligne('Marge du pharmacien par mois', S.mp, M.mpMois, V2.fmtEur) +
      ligne('Produits différents achetés ' + esc(cl1PerA(A)), S.refs, M.refs, V2.fmtNum) +
      ligne('Part des génériques dans les achats', S.gen, M.partGen, m5Pct, { sens: 0 });
    var F = M.fam || {}, fam = '';
    if (R) fam += ligne('Livraisons par mois', R.jm, R.moy.jm, rentaDec, { sens: 0 }) +
      ligne('Notre marge par livraison', R.parJour, R.moy.parJour, V2.fmtEur) +
      ligne('Notre marge par mois, moins le coût des livraisons', R.renta, R.moy.renta, V2.fmtEur);
    // 03/12/2026 — doublon retiré : quand « Notre marge par tranche de prix » est dessiné (fichier avec chiffre d'affaires par tranche),
    // ces lignes en répétaient les montants divisés par le nombre de mois. Elles ne restent que pour le fichier d'avant le 17/11.
    var nmR = notreMargeDe(pid), tranchesLa = !!(nmR && nmR.n && nmR.caFam);
    if (!tranchesLa) NM.FAMILLES.forEach(function (f) {
      if (Math.round((S.fam[f] || 0) * 100) === 0 && Math.round((F[f] || 0) * 100) === 0) return;
      fam += ligne(esc(CL1_FAM[f] || NM.LIBELLES[f]), S.fam[f] || 0, F[f] || 0, V2.fmtEur, { marge: true });
    });
    var surMois = S.nm > 1 ? 'sur les ' + S.nm + ' mois livrés' : 'sur le seul mois livré';
    if (mg) return (corps || fam) ? '<div class="fdr-bloc fdr-comp"><h3>Notre marge face à nos clients</h3>' +
      '<p class="fdr-leg">' + esc(cl1PerOff(pid, true)) + ' · montants par mois ' + surMois + '. Notre marge : ' + esc(NM.libelleDate()) + ', génériques comptés à zéro.</p>' +
      '<div class="fdr-tw"><table class="fdr-tbl">' + tete + '<tbody>' + corps + fam + '</tbody></table></div></div>' : '';
    if (pg) return '<div class="fdr-bloc fdr-comp"><h3>Comparaison à nos clients</h3>' + rang +
      '<p class="fdr-leg">' + esc(cl1PerOff(pid, true)) + ' · montants par mois ' + surMois + '. Écart : ▲ plus haut que la moyenne de nos clients, ▼ plus bas, ≈ à 10 % près.</p>' +
      '<div class="fdr-tw"><table class="fdr-tbl">' + tete + '<tbody>' + corps + fam + '</tbody></table></div></div>';
    return '<div class="fdr-bloc fdr-comp"><h3>Comparaison à nos clients</h3>' + rang +
      '<p class="fdr-leg fdr-quoi"><b>De quoi il s’agit :</b> cette officine face à une officine moyenne ' + (moyEscale() ? 'cliente d’Escale' : 'de nos clientes') + ' : ce qu’elle achète chaque mois, ce qu’elle nous rapporte, et si elle est au-dessus ou en dessous.</p>' +
      '<p class="fdr-leg">' + esc(cl1PerOff(pid, true)) + ' · montants par mois ' + surMois + '. Écart : ▲ plus haut que la moyenne de nos clients, ▼ plus bas, ≈ à 10 % près. Notre marge : ' + esc(NM.libelleDate()) + ', génériques comptés à zéro.</p>' +
      '<div class="fdr-tw"><table class="fdr-tbl">' + tete + '<tbody>' + corps + '</tbody></table></div>' +
      (fam ? '<details class="fdr-det"><summary>' + (tranchesLa ? 'Livraisons' : 'Livraisons, et notre marge Intégral famille par famille') + '<span class="fdr-chev" aria-hidden="true"></span></summary><div class="fdr-tw"><table class="fdr-tbl">' + tete + '<tbody>' + fam + '</tbody></table></div></details>' : '') +
    '</div>';
  }
  // Une section à titre h2 + grand chiffre, et son corps
  // 26/11/2026 — pli (TÉLÉPHONE, fiche cliente seulement : voir fdrPage) : le chapitre devient une LIGNE (numéro, titre, chiffre clé, chevron), repliée à l'arrivée ;
  // un toucher l'ouvre sur son contenu, inchangé. pli = { s : précision sous le titre, v : chiffre clé, u : son unité }. Sans pli, le HTML est celui d'avant.
  function fdrChapitre(n, corps, sous, cls, t, pli) {
    var titre = t || FDR_CH[n - 1][1];   // t : titre propre (fiches de prospect, fdrProspect)
    if (pli) {
      var o = !!fdrPliEtat.o[n], nom = 'fdr-h' + n + (pli.s ? ' fdr-ps' + n : '') + (pli.v ? ' fdr-pv' + n : '');
      return '<section class="fdr-ch fdr-rv fdr-pli' + (o ? ' fdr-ouvert' : '') + (cls ? ' ' + cls : '') + '" id="fdr-c' + n + '" aria-labelledby="fdr-h' + n + '">' +
        '<header class="fdr-ch-h"><span class="fdr-num" aria-hidden="true">' + n + '</span><div class="fdr-ch-t"><h2 id="fdr-h' + n + '">' + esc(titre) + '</h2>' +
          (pli.s ? '<p class="fdr-pli-s" id="fdr-ps' + n + '">' + pli.s + '</p>' : '') + (sous ? '<p class="fdr-ch-s">' + sous + '</p>' : '') + '</div>' +
          (pli.v ? '<span class="fdr-pli-v cl1-num" id="fdr-pv' + n + '">' + pli.v + (pli.u ? '<small> ' + pli.u + '</small>' : '') + '</span>' : '') +
          '<span class="fdr-pli-fl" aria-hidden="true">' + fbIc('lien', 20) + '</span>' +
          '<button type="button" class="fdr-pli-b" aria-expanded="' + o + '" aria-controls="fdr-cc' + n + '" aria-labelledby="' + nom + '" onclick="V2.fdrPli(' + n + ')"></button></header>' +
        '<div class="fdr-ch-c" id="fdr-cc' + n + '">' + corps + '</div></section>';
    }
    return '<section class="fdr-ch fdr-rv' + (cls ? ' ' + cls : '') + '" id="fdr-c' + n + '" aria-labelledby="fdr-h' + n + '">' +
      '<header class="fdr-ch-h"><span class="fdr-num" aria-hidden="true">' + n + '</span><div class="fdr-ch-t"><h2 id="fdr-h' + n + '">' + esc(titre) + '</h2>' + (sous ? '<p class="fdr-ch-s">' + sous + '</p>' : '') + '</div></header>' +
      '<div class="fdr-ch-c">' + corps + '</div></section>';
  }
  function fdrCourbe(A) {
    var per = A.debut && A.last ? cl1PerDe(cl1CleK(A.debut.mk), cl1CleK(A.last.mk)) : '';
    // 03/12/2026 — Will : l'encart des trois montants (dernier mois, moyenne, cumul) ne servait plus ; seul le total reste, ici, à côté du titre.
    return '<div class="fdr-bloc fdr-courbe"><div class="fdr-courbe-h"><h3>Chiffre d’affaires par mois</h3>' + (A.n >= 1 ? '<p class="fdr-tot">Total <b class="cl1-num">' + V2.fmtEur(A.caTot) + '</b></p>' : '') + '</div><p class="fdr-leg">chiffre d’affaires net hors taxes, ' + esc(per) + (A.last ? ' · ' + esc(cl1MoisK(A.last.mk, true)) + ' = dernier mois reçu' : '') + '</p>' +
      (A.n >= 2 ? '<div class="fdr-sc">' + caChartSvg(A.pts, 820, 250, true) + '</div>' : '<p class="fdr-leg">Pas assez de mois pour tracer une courbe.</p>') +
      m5Replie('fdr-mois', 'Tableau mois par mois', analyseMoisTableau(A, true, true)) + '</div>';
  }
  // 20/11/2026 — demande de Will : « voir son CA offilog si elle en a, mois par mois ». Vu du pharmacien (pas de vi-int), à côté du CA Intégral.
  // Rien si l'officine n'a aucun achat Offilog (V2.offVentes.moisFiche rend null). La prime du commercial n'apparaît jamais.
  function fdrOffilog(pid) {
    var OV = V2.offVentes, F = OV && OV.moisFiche && OV.moisFiche(pid, (window.WML_OFF_CA || {}).off);
    if (!F) return '';
    // 03/12/2026 — une ligne par mois dans le tableau de la fiche (fini les pastilles), le total en dernière ligne
    var c = function (lbl, v) { return '<tr><th scope="row">' + esc(lbl) + '</th><td class="num"><b>' + OV.eur(v) + '</b></td></tr>'; };
    return '<div class="fdr-bloc fdr-off" id="fdr-offilog"><h3>Offilog, mois par mois</h3>' +
      '<p class="fdr-leg">achats sur Offilog, hors taxes, avoirs déduits · ' + esc(F.periode) + '</p><div class="fdr-tw"><table class="fdr-tbl"><tbody>' +
      F.mois.map(function (m) { return c(cap(m.lib), m.ht); }).join('') + (F.mois.length > 1 ? c('Total ' + F.periode, F.total) : '') + '</tbody></table></div></div>';
  }
  // 20/11/2026 — défaut 13 de l'audit : les deux fiches de prospect (créée à la main, base nationale) prennent l'habillage de la fiche
  // « Le rendez-vous » : même en-tête (aube), sommaire collant, chapitres numérotés. Rien n'est retiré : les formulaires (identité, coordonnées,
  // infos) passent derrière « Modifier les informations », comme sur la fiche cliente (fini la redite carte ↔ formulaire).
  // Pas de bascule de vue : un prospect n'a pas de ventes à montrer. o.ch = [[titre, mot du sommaire, corps, sous-titre]] ; corps vide = chapitre absent.
  function fdrProspect(o) {
    var r = [];
    if (o.tel) r.push(fdrRond('a', 'href="tel:' + esc(o.tel.replace(/[^+0-9]/g, '')) + '"', 'tel', 'Appeler', true));
    if (o.mail) r.push(fdrRond('a', 'href="mailto:' + esc(o.mail) + '"', 'mel', 'E-mail'));
    // 03/12/2026 — v5 (consigne du directeur : même règle que la fiche client) : les notes et la préparation du rendez-vous ne sont
    // QUE dans le tiroir « Côté Intégral », fabriqué à l'ouverture. Sans tiroir (module absent), elles restent un chapitre, comme avant.
    var tir = !!(o.notes && V2.tiroir);
    if (V2.notes && !tir) r.push(fdrRond('button', 'type="button" onclick="V2.fdrOuvrir(\'notes\')" title="Ouvrir les notes"', 'pdf', 'Note'));
    if (tir) V2.tiroir.poser('fiche', function () {
      return {
        html: '<div class="pha-wrap fdr-on" data-vue="integral"><div class="fdr fdr-tir"><div class="fdr-bloc fdr-nt" id="tir-notes"><h3>Notes et préparation du rendez-vous</h3><div class="pha-notes">' + o.notes + '</div></div></div></div>',
        apres: function () { if (V2.notes && V2.notes.hydrate) V2.notes.hydrate(); if (V2.rdvPrepa && V2.rdvPrepa.hydrate) V2.rdvPrepa.hydrate(); }
      };
    });
    var sous = o.sous.filter(function (x) { return x; }).map(esc).join('<span class="fdr-pt" aria-hidden="true"> · </span>');
    var ch = o.ch.slice();
    if (o.notes && !tir) ch.splice(o.notesA || 0, 0, ['Notes et préparation du rendez-vous', 'Notes', '<div class="fdr-bloc fdr-nt"><div class="pha-notes">' + o.notes + '</div></div>']);
    ch = ch.filter(function (c) { return c[2]; });
    // 28/11/2026 (Will, choix cliqué) : « Étude de zone » monte en tête de fiche, rangée d'outils comme sur la fiche cliente ; visible aussi au téléphone (v2-fiche-tel.css)
    return '<div class="fdr fdr-pro">' +
      '<header class="fdr-head" id="fdr-haut"><i class="fdr-astre" aria-hidden="true"></i>' +
        '<div class="fdr-id"><div class="fdr-id-t"><div class="fdr-eye mono">' + esc(o.eye) + '</div>' +
          '<h1 class="pha-name">' + esc(o.nom) + '</h1>' + (sous ? '<p class="fdr-sub">' + sous + '</p>' : '') +
        '</div>' + (r.length ? '<div class="fdr-ronds">' + r.join('') + '</div>' : '') +
        (o.outils ? '<div class="fdr-outils fdr-pro-outils" role="group" aria-label="Outils">' + o.outils + '</div>' : '') + '</div></header>' +
      '<nav class="fdr-som" id="fdr-som" aria-label="Aller à un chapitre">' + ch.map(function (c, i) {
        return '<button type="button" class="fdr-pil" data-ch="' + (i + 1) + '" onclick="V2.fdrAller(' + (i + 1) + ')"><b>' + (i + 1) + '</b><span>' + esc(c[1]) + '</span></button>';
      }).join('') + '</nav>' +
      ch.map(function (c, i) { return fdrChapitre(i + 1, c[2], c[3] || '', '', c[0]); }).join('') + '</div>' +
      (tir ? '<i class="tir-hote" data-tir="fiche" hidden></i>' : '');
  }
  // Bloc « Coordonnées » : ce qui est connu, en lecture ; tous les formulaires d'avant derrière « Modifier les informations » (ouverts d'office sur une fiche vide)
  function fdrProInfos(kv, forms, ouvert) {
    return '<div class="fdr-bloc fdr-infos"><div class="fdr-bl-h"><h3>Coordonnées</h3>' +
      '<button type="button" class="fdr-btn" id="fdr-modif" aria-expanded="' + (ouvert ? 'true' : 'false') + '" aria-controls="fdr-edit" onclick="V2.fdrModifier()">' + (ouvert ? 'Fermer les formulaires' : 'Modifier les informations') + '</button></div>' +
      '<div class="pha-kv fdr-kv">' + kv + '</div>' +
      '<div class="fdr-edit" id="fdr-edit"' + (ouvert ? '' : ' hidden') + '>' + forms + '</div></div>';
  }
  // 21/11/2026 — version « Le dossier » (préfixe fdo-) : la fiche comme un dossier client de logiciel de suivi commercial.
  // Colonne de gauche qui reste à l'écran (nom, actions, coordonnées courtes), chiffres à droite. Au téléphone : tout à la suite,
  // les coordonnées juste après le chapitre des chiffres (CSS : ordre des blocs), jamais devant.
  // 24/11/2026 — Offilog quitte la colonne de gauche pour le chapitre 1 (fdrOffilog) : la colonne défile sans barre et le bloc
  // tombait sous le bas de l'écran (mesuré à 900 px de haut : 882 px en vue pharmacien, 1 063 px en vue Intégral). « En bref » retiré (Will).
  function fdoCoord(c) {
    var ligne = function (ic, corps) { return '<li class="fdo-co"><span class="fdo-co-i">' + actIco(ACT_GLYPH[ic]) + '</span><span class="fdo-co-t">' + corps + '</span></li>'; };
    var l = '';
    if (c.tel) l += ligne('phone', '<a href="tel:' + esc(String(c.tel).replace(/[^+0-9]/g, '')) + '">' + esc(c.tel) + '</a>');
    if (c.mail) l += ligne('mail', '<a href="mailto:' + esc(c.mail) + '">' + esc(c.mail) + '</a>');
    if (c.adresse || c.loc) l += ligne('map', esc([c.adresse, c.loc].filter(function (x) { return x; }).join(', ')));
    return l ? '<div class="fdr-bloc fdo-b fdo-coords"><h3>Coordonnées</h3><ul class="fdo-cos" aria-label="Coordonnées">' + l + '</ul></div>' : '';
  }
  // ══════════════════════════════════════════════════════════════════════════
  // 21/11/2026 (Will) — « Côté Intégral » = « les données pour la marge commerciale d'Intégral Pharma en valeur par tranches de prix
  // de produits et aussi en % face au national, pour viser le meilleur taux de marge » + la comparaison à nos clients.
  // Le reste (informations, notes et préparation du rendez-vous, brief du jour, transmettre, liste de tâches, catalogue pour son logiciel)
  // devient des BOUTONS visibles dans les deux vues, qui ouvrent leur contenu par-dessus la fiche (<dialog>). Rotations du groupement retirées.
  // Données : V2.notreMarge (MARGE_CLIENTS) — marge ET chiffre d'affaires par famille (= tranche) depuis le fichier du 17/11/2026.
  // National = toutes nos officines clientes, mêmes mois. Un commercial ne charge que SES officines : le taux national vient du générateur
  // (livraison.moy.tauxFam, en %, sur tous les mois du fichier). À défaut, il n'est recalculé ici que pour qui voit TOUTES les officines
  // (sinon ce serait la moyenne de ses clients, présentée à tort comme nationale) : les autres voient « — ».
  // ══════════════════════════════════════════════════════════════════════════
  var FDR_TR = [['p', 'Moins de 4,33 €'], ['p1', 'Moins de 3,17 €'], ['p2', 'De 3,17 à 4,33 €'], ['i', 'De 4,33 à 468 €'], ['c', 'Plus de 468 €'], ['fr', 'Chaîne du froid'], ['nr', 'Non remboursés']];
  function fdrPc(x) { return x == null ? '—' : (Math.round(x * 10) / 10).toFixed(1).replace('.', ',') + ' %'; }
  var fdrNatMemo = { k: '', v: null };
  function fdrNational(du, au, nCouverts) {
    var NM = V2.notreMarge, L = NM.livraison && NM.livraison();
    if (L && L.moy && L.moy.tauxFam && NM.mois && nCouverts === NM.mois().length) return { taux: L.moy.tauxFam, tot: L.moy.tauxTot != null ? L.moy.tauxTot : null };
    if (!V2.ventesRestreintes || V2.ventesRestreintes()) return null;
    var k = du + '-' + au + '-' + (V2.sales ? V2.sales.length : 0);
    if (fdrNatMemo.k === k) return fdrNatMemo.v;
    var n = NM.somme({ du: du, au: au }), v = null;
    if (n && n.n && n.caFam) {
      v = { taux: {}, tot: null }; var caT = 0;
      FDR_TR.forEach(function (t) { var f = t[0]; v.taux[f] = n.caFam[f] > 0 ? n.fam[f] / n.caFam[f] * 100 : null; caT += n.caFam[f] || 0; });
      v.tot = caT > 0 ? n.tot / caT * 100 : null;
    }
    fdrNatMemo = { k: k, v: v };
    return v;
  }
  function fdrMargeTranches(pid) {
    var NM = V2.notreMarge, r = notreMargeDe(pid);
    if (!r || !r.n) return '';
    if (!r.caFam) return analyseNotreMarge(pid);   // fichier d'avant le 17/11 (sans chiffre d'affaires par tranche) : le bloc d'avant
    var mv = moisVentes(), natV = fdrNational(mv.du, mv.au, r.moisCouverts.length), nat = natV || { taux: {}, tot: null };
    var lignes = FDR_TR.filter(function (t) { return (r.caFam[t[0]] || 0) > 0 || Math.abs(r.fam[t[0]] || 0) >= 1; }).map(function (t) {
      var f = t[0], m = r.fam[f] || 0, ca = r.caFam[f] || 0, tx = ca > 0 ? m / ca * 100 : null, tn = nat.taux[f];
      return { l: t[1], m: m, tx: tx, tn: tn == null ? null : tn, d: tx != null && tn != null ? Math.round(tx * 10) / 10 - Math.round(tn * 10) / 10 : null };   // écart des taux AFFICHÉS : il tombe juste à l'œil
    });
    if (!lignes.length) return analyseNotreMarge(pid);
    var caT = 0; FDR_TR.forEach(function (t) { caT += r.caFam[t[0]] || 0; });
    var txT = caT > 0 ? r.tot / caT * 100 : null;
    // 03/12/2026 — « une seule mise en forme » : la grille à barres devient le tableau de la fiche (celui de la comparaison juste dessous),
    // l'écart dans la même pastille (▲ vert : notre taux plus haut, ▼ rouge : plus bas, = égal), le total en dernière ligne. Mêmes calculs.
    var ecart = function (d) {
      if (d == null) return '<span class="fdr-ec fdr-ec-0">—</span>';
      var p = Math.round(d * 10) / 10;
      if (Math.abs(p) < 0.1) return '<span class="fdr-ec fdr-ec-n">=</span>';
      return '<span class="fdr-ec ' + (p > 0 ? 'fdr-ec-ok' : 'fdr-ec-bad') + '">' + (p > 0 ? '▲ +' : '▼ −') + String(Math.abs(p)).replace('.', ',') + ' pt</span>';
    };
    var qui = moyEscale() ? 'Escale' : 'national';
    var ligne = function (l, m, tx, tn, d, tot) {
      return '<tr' + (tot ? ' class="fdr-tot"' : '') + '><th scope="row">' + esc(l) + '</th><td class="num"><b>' + V2.fmtNum(Math.round(m)) + '\u00a0€' + '</b></td>' +
        '<td class="num">' + fdrPc(tx) + '</td><td class="num fdr-moy">' + fdrPc(tn) + '</td><td class="num">' + ecart(d) + '</td></tr>';
    };
    var dT = txT != null && nat.tot != null ? Math.round(txT * 10) / 10 - Math.round(nat.tot * 10) / 10 : null;
    var notes = [NM.libelleDate()];
    r.moisCouverts.forEach(function (m) { var rs = NM.reserve(m); if (rs) notes.push(cap(NM.nomMoisLong(m)) + ' : ' + rs); });
    var ng = NM.noteGen(r); if (ng) notes.push(ng);
    // 03/12/2026 — Philippine (Escale) : « préciser dans l'encadré de quoi il s'agit » : une phrase en tête, avant la légende technique.
    return '<div class="fdr-bloc fdr-mt"><h3>Notre marge par tranche de prix</h3>' +
      '<p class="fdr-leg fdr-quoi"><b>De quoi il s’agit :</b> ce que cette officine nous rapporte. Pour chaque tranche de prix des produits qu’elle achète, notre marge en euros (prix de vente moins notre prix d’achat), son taux, et l’écart avec le taux moyen ' + (moyEscale() ? 'des officines clientes d’Escale' : 'de toutes nos officines clientes') + '.</p>' +
      '<p class="fdr-leg">taux : notre marge sur son chiffre d’affaires de la tranche' + (natV ? ' · ' + (moyEscale() ? 'Escale : toutes les officines clientes d’Escale, mêmes mois' : 'national : toutes nos officines clientes, mêmes mois') : '') + '</p>' +
      '<div class="fdr-tw"><table class="fdr-tbl"><thead><tr><th scope="col">Tranche</th><th scope="col" class="num">Notre marge</th><th scope="col" class="num">Son taux</th><th scope="col" class="num">Taux ' + qui + '</th><th scope="col" class="num">Écart</th></tr></thead><tbody>' +
        lignes.map(function (x) { return ligne(x.l, x.m, x.tx, x.tn, x.d); }).join('') +
        ligne('Toutes tranches', r.tot, txT, nat.tot, dT, true) +
      '</tbody></table></div>' +
      '<details class="pha-nm-det"><summary>Notes sur le calcul</summary><div class="pha-sub pha-nm-n">' + notes.map(esc).join(' · ') + '</div></details></div>';
  }
  // Le chapitre interne : l'alerte de baisse, notre marge par tranche, la comparaison à nos clients
  function fdrInterne(c) {
    return c.decrochage + '<div class="fdr-int2">' + fdrMargeTranches(c.pid) + fdrComparaison(c.pid, c.A, c.S, c.marge, 'marge') + '</div>';
  }
  // 03/12/2026 — v5 : le contenu du tiroir « Côté Intégral » de la fiche. Fabriqué À L'OUVERTURE seulement (v2-tiroir.js) : tiroir fermé,
  // ni notre marge, ni les notes, ni « À rappeler », ni « Comparer » ne sont dans la page. Enveloppé dans .pha-wrap.fdr-on : mêmes styles que la fiche.
  function fdrTiroirPoser(c) {
    if (!V2.tiroir) return;
    V2.tiroir.poser('fiche', function () {
      var cmp = (c.voitVentes && !isOpso() && !isEscale() && V2.d2pRender)
        ? '<button type="button" class="tir-b" onclick="V2.tiroir.fermer(true);V2.go(\'concurrents\', \'d2p/' + c.pidSafe + '\')" title="Ses prix face aux autres grossistes (écran interne)">Comparer</button>' : '';
      var corps = fdrStatut(c) + fdrInfosInternes(c) + (c.voitVentes ? fdrInterne(c) : '') +
        (c.notes ? '<div class="fdr-bloc fdr-nt" id="tir-notes"><h3>Notes</h3>' + c.notes + '</div>' : '');
      return {
        html: '<div class="pha-wrap fdr-on" data-vue="integral"><div class="fdr fdr-tir">' + (corps || '<p class="fdr-leg">Rien d’interne pour cette officine.</p>') + '</div></div>',
        actions: cmp,
        apres: function () { if (V2.profil && V2.profil.hydrate) V2.profil.hydrate(); if (V2.notes && V2.notes.hydrate) V2.notes.hydrate(); if (V2.rdvPrepa && V2.rdvPrepa.hydrate) V2.rdvPrepa.hydrate(); }
      };
    });
  }
  // 03/12/2026 — v5 (décision du directeur, ligne de Will « tout l'interne dans le tiroir ») : ce qui était dans le titre de la page en vue Intégral,
  // « CLIENTE INTÉGRAL · <commercial> » et les badges (Reprise récente, OPSO), passe en tête du tiroir.
  function fdrStatut(c) {
    return '<div class="fdr-bloc fdr-statut" id="tir-statut"><div class="fdr-eye mono">' + (isEscale() ? 'CLIENTE ESCALE' : 'CLIENTE INTÉGRAL') +
      (c.comms ? '<span class="fdr-eye-c"><span class="fdr-eye-pt"> · </span>' + esc(c.comms.toUpperCase()) + '</span>' : '') + '</div>' + (c.badges ? '<div class="fdr-statut-b">' + c.badges + '</div>' : '') +
      (c.briefOff ? '<div class="fdr-outils"><button type="button" class="fdr-outil" aria-haspopup="dialog" onclick="V2.tiroir.fermer(true);V2.fdrOuvrir(\'brief\')">Actualités du jour</button></div>' : '') + '</div>';
  }
  // 03/12/2026 — v5 : l'ancienne fenêtre « Informations » en vue Intégral (retraite, procédure collective, annonce légale, offres…) et ses formulaires.
  // Les identifiants (fdr-modif, fdr-edit, pha-fe) sont ceux d'avant : V2.fdrModifier et V2.pharmaFiche les trouvent dans le tiroir ouvert.
  function fdrInfosInternes(c) {
    return '<div class="fdr-bloc fdr-infos" id="tir-infos"><div class="fdr-bl-h"><h3>Informations</h3>' +
      '<button type="button" class="fdr-btn" id="fdr-modif" aria-expanded="false" aria-controls="fdr-edit" onclick="V2.fdrModifier()">Modifier les informations</button></div>' +
      '<div class="pha-kv fdr-kv">' + c.kvHtml + '</div>' +
      '<div class="fdr-edit" id="fdr-edit" hidden>' + c.fe.panneau + c.infos + '</div></div>';
  }
  // Les boutons (visibles dans les deux vues) et leurs fenêtres
  function fdrDialogue(id, titre, corps) {
    return '<dialog class="fdr-dlg" id="fdr-d-' + id + '" aria-labelledby="fdr-d-' + id + '-t"><div class="fdr-dlg-h"><h2 id="fdr-d-' + id + '-t">' + esc(titre) + '</h2>' +
      '<button type="button" class="fdr-dlg-x" onclick="this.closest(\'dialog\').close()" aria-label="Fermer">×</button></div><div class="fdr-dlg-c">' + corps + '</div></dialog>';
  }
  // 28/11/2026 — Will : « il faut qu'on ai un bouton pour les etudes sur les fiches clients prospects ». L'étude de zone de la carte
  // (v2-carte-secteur.js), ouverte d'ici sans passer par la carte ; rien quand l'officine n'en a pas (ni pour un prospect créé à la main).
  function etudeFiche(pid, cls, nom) { return (V2.carteSecteur && V2.carteSecteur.boutonFiche) ? V2.carteSecteur.boutonFiche(pid, cls, nom) : ''; }

  // 26/11/2026 — audit « chaque clic » : « Infos du jour » (annonces légales) est interne : caché en vue pharmacien (vi-int).
  // tel = la bande du téléphone (rv2-outils), posée au-dessus de la barre du pouce : Will a accordé le retrait de « Notes et rendez-vous »,
  // « Choisir quoi lui transmettre » et « Ouvrir la liste de tâches », que la barre a déjà (Noter, Envoyer, À faire). Sans barre, rien n'est retiré.
  function fdrOutilsBoutons(c, tel) {
    var barre = false;   // 03/12/2026 — v5 : la barre du pouce n'a plus qu'Appeler et Côté Intégral ; la bande du téléphone garde tous les boutons
    // 03/12/2026 — v5 (décision du directeur) : « Actualités du jour » (annonces légales, interne) est dans le tiroir « Côté Intégral » (fdrStatut)
    var b = function (id, nom, cls) { return '<button type="button" class="fdr-outil' + (cls ? ' ' + cls : '') + '" aria-haspopup="dialog" onclick="V2.fdrOuvrir(\'' + id + '\')">' + esc(nom) + '</button>'; };
    return '<div class="fdr-outils" role="group" aria-label="Outils du rendez-vous">' + b('infos', 'Informations') +
      etudeFiche(c.pid, 'fdr-outil vi-int', c.nom) + fdrGrandsBoutons(c.pid, c.voitVentes, barre) + '</div>';
  }
  function fdrOutils(c) {
    // 26/11/2026 — vue pharmacien : la fenêtre « Informations » montre ses coordonnées (kvPh : ville, adresse, titulaire, groupement), jamais la version
    // interne (retraite, procédure collective, annonce légale, offres Sanofi / UPSA) ni le formulaire « Modifier » (grossistes, relance, clé PharmaML).
    // 03/12/2026 — v5 (décision du directeur, dans la ligne de Will : une seule vue) : la fenêtre montre TOUJOURS la version pharmacien ;
    // la version interne et « Modifier les informations » sont dans le tiroir « Côté Intégral » (fdrInfosInternes).
    var infos = '<div class="fdr-bloc fdr-infos"><div class="fdr-bl-h"><h3>Coordonnées</h3></div>' +
        (c.kvPh ? '<div class="pha-kv fdr-kv">' + c.kvPh + '</div>' : '<p class="fdr-leg">Coordonnées non renseignées.</p>') + '</div>';
    var h = fdrOutilsBoutons(c);
    return h + fdrDialogue('infos', 'Informations', infos) +   // 03/12/2026 — v5 : plus de fenêtre Notes dans la page, les notes sont dans le tiroir
      (c.briefOff ? '<div class="fdr-bj" hidden>' + c.briefOff + '</div>' : '');   // 24/11/2026 : #brief-off reste dans la page (hydrate le lit), caché ; le bouton ouvre le panneau
  }
  // 03/12/2026 — décision de Will (après la mesure du 03/12) : UN bouton « Rendez-vous », deux choix.
  //  · « Maintenant » : le geste d'avant (V2.rdv.proposer) — mail préparé avec le lien de prise de rendez-vous propre à la pharmacie (suivi, rdv_lien).
  //  · « Me le rappeler le… » : une ligne datée dans la to do list (V2.todo.rappelRdv) ; le jour venu, son mail repasse par le même lien suivi.
  // Il remplace la tâche « Demande de rendez-vous », qui ne se crée plus (v2-todo.js). Fenêtre posée sur <body>, refaite à chaque ouverture.
  function fdrRdvDemain() { var d = new Date(); d.setDate(d.getDate() + 7); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  V2.fdrRdv = function (pid, btn) {
    pid = String(pid).replace(/[^0-9A-Za-z_-]/g, '');
    var vieux = document.getElementById('fdr-d-rdv'); if (vieux) { try { vieux.close(); } catch (e) {} vieux.remove(); }
    var rappel = !!(V2.todo && V2.todo.rappelRdv);
    var opt = function (k, titre, desc, on) {
      return '<label class="fdr-rdv-o"><input type="radio" name="fdr-rdv-q" value="' + k + '"' + (on ? ' checked' : '') + ' onchange="V2.fdrRdvChoix(this.value)"><span><b>' + titre + '</b><small>' + desc + '</small></span></label>';
    };
    var corps = '<p class="fdr-leg">Choisissez quand le mail de prise de rendez-vous doit partir.</p>' +
      '<div class="fdr-rdv-q" role="radiogroup" aria-label="Quand">' +
        opt('now', 'Maintenant', 'Le mail se prépare tout de suite, avec le lien de prise de rendez-vous propre à la pharmacie.', true) +
        (rappel ? opt('plus', 'Me le rappeler le…', 'Vous choisissez une date ; JARVIS vous le rappelle ce jour-là, avec le même lien suivi.', false) : '') +
      '</div>' +
      '<div class="fdr-rdv-z" id="fdr-rdv-now"><button type="button" class="fdr-btn fdr-btn-pri" onclick="V2.fdrRdvMaintenant(\'' + pid + '\')">Préparer le mail maintenant</button></div>' +
      (rappel ? '<div class="fdr-rdv-z" id="fdr-rdv-plus" hidden><label class="fdr-rdv-d"><span>Me le rappeler le</span><input type="date" id="fdr-rdv-date" value="' + fdrRdvDemain() + '"></label>' +
        '<button type="button" class="fdr-btn fdr-btn-pri" onclick="V2.fdrRdvPlusTard(\'' + pid + '\')">Programmer le rappel</button></div>' : '');
    var w = document.createElement('div');
    w.innerHTML = fdrDialogue('rdv', 'Rendez-vous', corps);
    var d = w.firstChild; document.body.appendChild(d);
    d._ret = btn || null;
    d.addEventListener('close', function () { var r = d._ret; setTimeout(function () { if (d.parentNode) d.remove(); }, 0); if (r && r.isConnected && r.focus && !d._parti) { try { r.focus({ preventScroll: true }); } catch (e) {} } });
    try { d.showModal(); } catch (e) { d.setAttribute('open', ''); }
    rv2Glisse(d, '.fdr-dlg-h', function () { d.close(); });
    var r0 = d.querySelector('input[name="fdr-rdv-q"]'); if (r0) { try { r0.focus({ preventScroll: true }); } catch (e) {} }
  };
  V2.fdrRdvChoix = function (k) {
    var a = document.getElementById('fdr-rdv-now'), b = document.getElementById('fdr-rdv-plus');
    if (a) a.hidden = k !== 'now'; if (b) b.hidden = k !== 'plus';
  };
  V2.fdrRdvMaintenant = function (pid) {
    var d = document.getElementById('fdr-d-rdv'); if (d) { d._parti = true; d.close(); }
    if (V2.rdv && V2.rdv.proposer) V2.rdv.proposer(pid);
  };
  V2.fdrRdvPlusTard = function (pid) {
    var i = document.getElementById('fdr-rdv-date'), v = i ? String(i.value || '') : '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) { if (V2.toast) V2.toast('Choisissez une date', 'warn'); if (i) i.focus(); return; }
    var d = document.getElementById('fdr-d-rdv'); if (d) d.close();
    V2.todo.rappelRdv(pid, v);
  };
  V2.fdrOuvrir = function (id) {
    if (id === 'brief') { if (V2.briefOfficine) V2.briefOfficine.ouvrir(); return; }   // 24/11/2026 (Will) : « un seul [clic] qui emmène direct aux infos »
    var d = document.getElementById('fdr-d-' + id);
    if (!d && id === 'notes' && V2.tiroir && V2.tiroir.etat().cle === 'fiche' && V2.tiroir.etat().hote) {   // 03/12/2026 : les notes sont dans le tiroir
      V2.tiroir.ouvrir();
      setTimeout(function () { var n = document.getElementById('tir-notes'); if (n && n.scrollIntoView) n.scrollIntoView({ block: 'start' }); }, 120);
      return;
    }
    if (!d) { if (id === 'notes' && V2.pharmaNav && V2.pharmaNav.noter) V2.pharmaNav.noter(); return; }   // sans tiroir (module absent) : l'ancien chemin
    if (!d.open) { try { d.showModal(); } catch (e) { d.setAttribute('open', ''); } }
    d.scrollTop = 0;   // la feuille s'ouvre toujours par son haut (titre + premier champ), jamais au milieu
    rv2Glisse(d, '.fdr-dlg-h', function () { d.close(); });
    if (id === 'notes') {
      var ta = d.querySelector('.v2-notes-box[data-st] .v2-notes-add .v2-notes-ta') || d.querySelector('textarea');
      if (ta) { try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); } }
    }
  };
  // ══════════════════════════════════════════════════════════════════════════
  // 22/11/2026 — v2 « Le fil et la barre du pouce » (fiche au téléphone, 640 px et moins ; tout ce HTML est caché au-dessus : fiche.css).
  // Ce qui se LIT s'affiche sans toucher : deux bandeaux (ses ventes sur 3 mois + courbe, « Ne commande plus »). Ce qui se FAIT est sous le pouce :
  // une barre fixe en bas (Noter · Prix · À faire · Envoyer, + Appeler en vue Intégral). Rien n'est écrit en dur : tout vient de A et des plus commandés.
  // ══════════════════════════════════════════════════════════════════════════
  // Les 3 derniers mois face aux 3 d'avant (les ventes ne couvrent qu'une année : jamais « à l'an dernier »). evo = null tant qu'il n'y a pas 6 mois d'activité.
  function rv2Tendance(A) {
    var p = A.pts, n = p.length; if (!A.last || n < 1) return null;
    var somme = function (a, b) { var t = 0; for (var i = Math.max(a, 0); i < b; i++) t += p[i].ca; return t; };
    var cur = somme(n - 3, n);
    return { tot: cur, evo: (n - 6 >= A.i0) ? pctOf(cur, somme(n - 6, n - 3)) : null, de: p[Math.max(n - 3, 0)], a: p[n - 1] };
  }
  // Courbe pleine largeur des mois lus (depuis la première commande), les 3 derniers mois soulignés par une bande claire
  function rv2Courbe(A) {
    var pts = A.pts.slice(A.i0), n = pts.length; if (n < 2) return '';
    var w = 300, h = 86, pad = { l: 6, r: 6, t: 12, b: 24 }, W = w - pad.l - pad.r, H = h - pad.t - pad.b, max = 0;
    pts.forEach(function (q) { max = Math.max(max, q.ca); }); max = (max || 1) * 1.1;
    var x = function (i) { return pad.l + i * (W / (n - 1)); }, y = function (v) { return pad.t + H - (v / max) * H; };
    var ligne = pts.map(function (q, i) { return x(i).toFixed(1) + ',' + y(q.ca).toFixed(1); });
    var k = Math.min(3, n), x0 = x(n - k) - (k > 1 ? W / (n - 1) / 2 : 0);
    var g = '<svg class="rv2-sv" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Chiffre d’affaires mois par mois, de ' + esc(CL1_MC[pts[0].mk % 12]) + ' à ' + esc(CL1_MC[pts[n - 1].mk % 12]) + '">' +
      '<defs><linearGradient id="rv2-gr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#DCE8FF"/><stop offset="1" stop-color="#F6F9FF"/></linearGradient></defs>' +
      '<rect x="' + Math.max(x0, 0).toFixed(1) + '" y="2" width="' + (w - Math.max(x0, 0)).toFixed(1) + '" height="' + (pad.t + H - 2) + '" rx="10" fill="#EEF3FF"/>' +
      '<line x1="' + pad.l + '" x2="' + (w - pad.r) + '" y1="' + (pad.t + H) + '" y2="' + (pad.t + H) + '" stroke="#D5E0F6"/>' +
      '<path d="M' + ligne.join(' L') + ' L' + x(n - 1).toFixed(1) + ',' + (pad.t + H) + ' L' + x(0).toFixed(1) + ',' + (pad.t + H) + 'Z" fill="url(#rv2-gr)"/>' +
      '<path d="M' + ligne.join(' L') + '" fill="none" stroke="#0050E6" stroke-width="2.8" stroke-linejoin="round" stroke-linecap="round"/>';
    pts.forEach(function (q, i) { if (i >= n - k) g += '<circle cx="' + x(i).toFixed(1) + '" cy="' + y(q.ca).toFixed(1) + '" r="' + (i === n - 1 ? 5 : 3.5) + '" fill="' + (i === n - 1 ? '#0050E6' : '#fff') + '" stroke="#0050E6" stroke-width="2.2"/>'; });
    g += '<text x="' + pad.l + '" y="' + (h - 6) + '" font-size="13" font-weight="600" fill="#4A5672">' + esc(CL1_MC[pts[0].mk % 12]) + '</text>' +
      '<text x="' + (w - pad.r) + '" y="' + (h - 6) + '" font-size="13" font-weight="600" text-anchor="end" fill="#4A5672">' + esc(CL1_MC[pts[n - 1].mk % 12]) + ' ' + pts[n - 1].year + '</text></svg>';
    return g;
  }
  // « Ne commande plus » : tous les produits interrompus (toutes familles), les 3 premiers par montant mensuel, le total par mois. null = pas calculable
  function rv2NePlus(pid) {
    if (!V2.briefOfficine || !V2.briefOfficine.nePlusCommandes) return null;
    var ventes = pharmaSalesAll(pid); if (!ventes.length) return null;
    var np = V2.briefOfficine.nePlusCommandes(ventes); if (!np.connu) return null;
    var pc = nePlusParCat(np, ventes), rows = [];
    Object.keys(pc.parCat).forEach(function (k) { rows = rows.concat(pc.parCat[k]); });
    rows.sort(function (a, b) { return b.caMois - a.caMois; });
    return { n: rows.length, total: rows.reduce(function (t, r) { return t + r.caMois; }, 0), top: rows.slice(0, 3) };
  }
  // (La maquette ajoutait en vue Intégral « Sous la moyenne de nos clients » : S.fam est NOTRE MARGE par famille, pas ses achats,
  // et une marge négative donnait « −198 % ». Retiré du premier écran ; la comparaison complète reste au chapitre 5.)
  function rv2Bandes(c) {
    var A = c.A, T = rv2Tendance(A), lien = function (n) { return '<button type="button" class="rv2-lien" onclick="V2.fdrAller(' + n + ')">Détail' + fbIc('lien', 16) + '</button>'; };
    var h = '<div class="rv2-bandes">';
    if (T) {
      var e = T.evo, cls = e == null || Math.abs(e) <= 2 ? 'rv2-fl' : (e > 0 ? 'rv2-up' : 'rv2-dn');
      var tend = e == null ? '' : '<span class="rv2-tend ' + cls + '">' + (Math.abs(e) <= 2 ? '≈ stable' : (e > 0 ? '▲ +' : '▼ −') + Math.abs(e) + ' %') + '</span>';
      h += '<section class="rv2-b rv2-ventes" aria-labelledby="rv2-v-t"><div class="rv2-bh"><h2 id="rv2-v-t">Ses ventes</h2>' + lien(1) + '</div>' +
        '<div class="rv2-gros"><b class="rv2-mt cl1-num">' + V2.fmtEur(T.tot) + '</b>' + tend + '</div>' +
        '<p class="rv2-ref">3 derniers mois' + (e == null ? '' : ', face aux 3 mois d’avant') + '</p>' + rv2Courbe(A) + '</section>';
    }
    var N = rv2NePlus(c.pid);
    h += '<section class="rv2-b rv2-np" aria-labelledby="rv2-n-t"><div class="rv2-bh"><h2 id="rv2-n-t">Ne commande plus</h2>' + (N && N.n ? lien(2) : '') + '</div>';
    if (!N) h += '<p class="rv2-vide">Pas assez de mois pour le dire.</p>';
    else if (!N.n) h += '<p class="rv2-vide">Aucun produit abandonné.</p>';
    else h += '<ol class="rv2-nl">' + N.top.map(function (r) { return '<li><span class="rv2-nn">' + esc(r.designation) + '</span><b class="cl1-num">' + V2.fmtEur(r.caMois) + '<small> par mois</small></b></li>'; }).join('') + '</ol>' +
      '<p class="rv2-tot"><span>' + V2.fmtNum(N.n) + ' produit' + (N.n > 1 ? 's' : '') + ' au total</span><b class="cl1-num">' + V2.fmtEur(N.total) + '<small> par mois</small></b></p>';
    return h + '</section></div>';
  }
  // Barre fixe du pouce. Visible dans les deux vues ; Appeler seulement en vue Intégral. Les anciens ronds y sont intégrés :
  // E-mail et Rendez-vous → « Envoyer », Produits et Comparer → « Prix », Note → « Noter ». Pas de ventes (officine d'un collègue) : pas de barre.
  var rv2Mail = '';   // l'e-mail de la fiche affichée (fbC ne le porte pas), lu par la feuille « Envoyer »
  function rv2Barre(c) {
    rv2Mail = c.mail || '';
    if (!c.voitVentes || !fbC) return '';
    var bt = function (cls, ic, nom, attrs) { return '<button type="button" class="rv2-bb ' + cls + '" ' + attrs + '>' + fbIc(ic, 24) + '<span>' + nom + '</span></button>'; };
    return '<nav class="rv2-barre" aria-label="Actions du rendez-vous">' +
      // 03/12/2026 — v5 (choix de Will) : deux boutons seulement, Appeler et Côté Intégral ; le reste est en boutons visibles sur la page
      (c.tel ? '<a class="rv2-bb rv2-tel" href="tel:' + esc(c.tel.replace(/[^+0-9]/g, '')) + '">' + fbIc('tel', 24) + '<span>Appeler</span></a>' : '') +
      (V2.tiroir ? '<button type="button" class="rv2-bb rv2-tir" data-tir-porte aria-expanded="false" aria-controls="tir" onclick="V2.tiroir.ouvrir(this)">' + fbIc('cle', 24) + '<span>Côté Intégral</span></button>' : '') + '</nav>';
  }
  function rv2Vue() { var w = document.querySelector('.pha-wrap.fdr-on'); return w ? w.getAttribute('data-vue') : 'pharmacien'; }
  // 22/11/2026 soir — au téléphone, chaque feuille du bas se ferme aussi en la GLISSANT vers le bas, comme sur iPhone.
  // Le geste part du haut de la feuille (poignée, titre : `zone`) ; le contenu garde son propre défilement.
  // Au-delà de 90 px, ou d'un geste vif, la feuille se ferme ; sinon elle revient. L'animation d'entrée est coupée le temps du geste
  // (une animation finie garde la main sur transform), et `fermer` remet la feuille en état pour une prochaine ouverture.
  function rv2Glisse(p, zone, fermer) {
    if (!p || p.__rv2g || !window.matchMedia || !window.matchMedia('(max-width:640px)').matches) return;
    p.__rv2g = 1;
    var y0 = 0, t0 = 0, dy = 0, actif = false;
    p.addEventListener('touchstart', function (e) {
      if (e.touches.length !== 1) return;
      var t = e.target, haut = e.touches[0].clientY - p.getBoundingClientRect().top < 28;
      if (!haut && !(t.closest && t.closest(zone))) return;
      if (t.closest && t.closest('button,a,input,select,textarea,label')) return;
      actif = true; y0 = e.touches[0].clientY; t0 = Date.now(); dy = 0;
      p.style.animation = 'none'; p.style.transition = 'none';
    }, { passive: true });
    p.addEventListener('touchmove', function (e) {
      if (!actif) return;
      dy = Math.max(0, e.touches[0].clientY - y0);
      p.style.transform = 'translateY(' + dy + 'px)';
    }, { passive: true });
    var fin = function () {
      if (!actif) return; actif = false;
      if (dy > 90 || (dy > 30 && dy / Math.max(1, Date.now() - t0) > 0.6)) {
        p.style.transition = 'transform .18s ease-in'; p.style.transform = 'translateY(100%)';
        setTimeout(function () { fermer(); p.style.transition = ''; p.style.transform = ''; p.style.animation = ''; }, 170);
      } else { p.style.transition = 'transform .2s ease-out'; p.style.transform = ''; }
    };
    p.addEventListener('touchend', fin); p.addEventListener('touchcancel', fin);
  }
  // Feuilles de la barre. 22/11/2026 (Will : « entre transmettre dans prix et le bouton envoyer y a une redondance ») : chacune a UN sens.
  // « Prix » = ce qu'on MONTRE (Catalogue, Offilog, + Comparer en vue Intégral) ; « Envoyer » = tout ce qu'on ENVOIE (en vue Intégral : Documents, E-mail,
  // Proposer un rendez-vous ; en vue pharmacien, Envoyer ouvre directement la fenêtre Transmettre). « Transmettre » n'est plus dans Prix.
  V2.rv2Feuille = function (k, el) {
    var c = fbC; if (!c) return;
    var integral = rv2Vue() === 'integral';
    var li = function (ic, t, s, tag, attrs) { return '<' + tag + ' class="rv2-li" ' + attrs + '><span class="rv2-li-i">' + fbIc(ic, 22) + '</span><span class="rv2-li-t">' + t + '<small>' + s + '</small></span>' + fbIc('lien', 18) + '</' + tag + '>'; };
    var va = function (a) { return 'type="button" onclick="V2.rv2Va(\'' + a + '\')"'; };
    var l = '', f;
    if (k === 'prix') {
      if (V2.pages.produits) l += li('prod', 'Catalogue', 'Les produits, pour cette officine', 'button', va('catalogue'));
      if (V2.pages.offilog) l += li('prix', 'Offilog', 'Le catalogue parapharmacie', 'button', va('offilog'));
      if (integral && !isOpso() && !isEscale() && V2.d2pRender) l += li('d2p', 'Comparer', 'Ses prix face aux concurrents', 'button', va('d2p'));
      f = { t: 'Prix', s: 'À lui montrer', ic: 'prix', h: '<div class="rv2-ls">' + l + '</div>' };
    } else {
      if (!integral) { V2.rv2Va('tx'); return; }   // vue pharmacien : un seul geste possible, on y va tout de suite
      l += li('tx', 'Documents', 'Listings et catalogue pour son logiciel', 'button', va('tx'));
      if (rv2Mail) l += li('mel', 'E-mail', esc(rv2Mail), 'a', 'href="mailto:' + esc(rv2Mail) + '" onclick="V2.fbFerme()"');
      if (rv2Mail && V2.rdv) l += li('rdv', 'Proposer un rendez-vous', 'Lui envoyer vos créneaux', 'button', va('rdv'));
      f = { t: 'Envoyer', s: 'Au pharmacien', ic: 'envoi', h: '<div class="rv2-ls">' + l + '</div>' };
    }
    fbPose(f, el);
  };
  // 22/11/2026 — la feuille du bas de la fiche, offerte aux autres écrans (v2-app.js : « Menu » de la barre du bas au téléphone)
  V2.feuille = function (f, el) { fbPose(f, el); };
  V2.rv2Va = function (a) {
    var c = fbC; fbFerme(true); if (!c) return;
    if (a === 'catalogue') V2.go('produits', c.pid);
    else if (a === 'offilog') V2.go('offilog');
    else if (a === 'tx') V2.pharmaTransmettre(c.pid);
    else if (a === 'd2p') V2.go('concurrents', 'd2p/' + c.pid);
    else if (a === 'rdv' && V2.rdv) V2.rdv.proposer(c.pid);
  };
  // 23/11/2026 (Will, après son essai sur iPhone) : « il faut vraiment qu'on remette les boutons pour listing produits integral et listing groupement
  // sur les fiches des officines et que ce soit voyant ». Ils avaient disparu avec la fiche « Le rendez-vous » (20/11 : fbBloc ne s'affiche plus),
  // seul « Choisir quoi lui transmettre » y menait encore. Deux grandes tuiles en tête de la fiche, dans les DEUX vues (des listes pour le pharmacien,
  // sans aucune marge), qui ouvrent la feuille d'avant (fbFeuilleListe : 5 premiers, Voir la liste, PDF, Excel, Préparer l’envoi au pharmacien).
  // État posé par fbBloc (fbC, vérifié sur CETTE officine) ; officine d'un collègue ou aucun produit à proposer : pas de bloc. Préfixe CSS : flg-.
  function fdrListings(c) {
    var f = fbC;
    if (!c.voitVentes || !f || String(f.pidBrut) !== String(c.pid)) return '';
    var d = f.d, t = '', deux = d.nR > 0 && d.hasGrp && d.nG > 0;
    var tuile = function (k, ic, titre, sous, n) {
      return '<button type="button" class="flg-b" data-k="' + k + '" aria-haspopup="dialog" onclick="V2.fbOuvre(\'' + k + '\',this)">' +
        '<span class="flg-ic">' + fbIc(ic, 24) + '</span><span class="flg-t"><b>' + titre + '</b><small>' + sous + '</small></span>' +
        '<span class="flg-n">' + fbNb(n) + '</span><span class="flg-fl" aria-hidden="true">' + fbIc('lien', 20) + '</span></button>';
    };
    if (d.nR > 0) t += tuile('reseau', 'reseau', 'Listing ' + (isEscale() ? 'Escale' : 'Intégral'), 'Les plus commandés', d.nR);
    if (d.hasGrp && d.nG > 0) t += tuile('groupement', 'groupe', 'Listing groupe d’achat', esc(f.grp), d.nG);
    // 27/11/2026 — Will : « l'appeler à pousser et juste derrière les 2 propo pdf avant les chiffres », puis « un popup bleu de produits à pousser,
    // genre 20 produits hyper pertinents parmi les meilleures ventes » : une tuile bleue sous les deux listings, qui ouvre sa feuille (fbFeuillePousser).
    f.ap = aPousser(c.pid, 20);
    var ap = f.ap.rows.length ? '<div class="flg-row flg-1 flg-ap">' + tuile('pousser', 'pousser', 'À pousser', 'Les meilleures ventes qu’elle ne prend pas', f.ap.rows.length) + '</div>' : '';
    // 24/11/2026 — Will : « il faudra aussi que le commercial puisse extraire toutes les ventes de la pharma si il le souhaite »
    var x = '<button type="button" class="flg-x" onclick="V2.pharmaVentesXlsx(\'' + esc(String(c.pid)) + '\')" title="Toutes ses ventes de la période, par produit et ligne par ligne">' + fbIc('excel', 18) + '<span>Extraire toutes ses ventes · Excel</span></button>';
    if (!t && !ap) return '<section class="flg" aria-label="Ses ventes">' + x + '</section>';
    return '<section class="flg" aria-labelledby="flg-h"><h2 class="flg-h" id="flg-h">Listings à proposer</h2>' + (t ? '<div class="flg-row' + (deux ? '' : ' flg-1') + '">' + t + '</div>' : '') + ap + x + '</section>';
  }
  // ══════════════════════════════════════════════════════════════════════════
  // 03/12/2026 — chapitre 3 « Par catégorie, mois par mois » : maquette v1 « Pilotage à la lettre », validée par Will.
  // Une ligne par catégorie (pastille, nom, mini-courbe, valeur du mois lu, ▲▼ face au mois d'avant, face au réseau ou à sa moyenne, chevron).
  // Un toucher ouvre le détail en trois parties : panneau à droite (ordinateur) ou feuille du bas (téléphone), ajouté à <body>
  // (#v2-root garde une transform : un élément fixe placé dedans se cale sur la page, pas sur l'écran — même parade que Pilotage, 02/12/2026).
  // Rien ne redessine la fiche : unité, mois et ligne se changent SUR PLACE (fc3Maj). Préfixe CSS : fc3- (voir v2-fiche-m1.css).
  // Le cumul par tranche de prix et le Top 10 ne sont plus dans ce chapitre (analyseTranches et analyseTop5 servent toujours à « Tous les chiffres en détail »).
  // Réseau : la seule donnée réseau par mois est la PART (netPartByM). En € et en boîtes, comme en vue pharmacien : sa propre moyenne. Vue pharmacien : le mot « réseau » n'existe pas dans le panneau,
  // et la ligne écrit les deux versions (classes vi-int / vi-ph) : la bascule de vue ne redessine rien et ne perd rien.
  // ══════════════════════════════════════════════════════════════════════════
  var FC3 = { pid: null, unit: 'part', j: null, sel: null, A: null, cats: [], retour: null, ecoute: false };
  var FC3_NB = ' ';
  function fc3Vue() { var w = document.querySelector('.pha-wrap'); return w && w.getAttribute('data-vue') === 'integral' ? 'int' : 'ph'; }
  function fc3Vals(c, u) { return u === 'eur' ? c.caByM : (u === 'vol' ? c.qByM : c.partByM); }
  function fc3Moy(a) { var s = 0, n = 0; a.forEach(function (v) { if (v != null) { s += v; n++; } }); return n ? s / n : null; }
  function fc3Nb(a) { var n = 0; a.forEach(function (v) { if (v != null) n++; }); return n; }
  function fc3Cat(k) { for (var i = 0; i < FC3.cats.length; i++) if (FC3.cats[i].key === k) return FC3.cats[i]; return null; }
  // Repère de comparaison : le réseau (vue Intégral, en part, catégorie qui en a un), sinon sa propre moyenne. null = pas de repère (Autres produits, vue Intégral, en part).
  function fc3Ref(c, u, vue) {
    var A = FC3.A;
    if (vue === 'int' && u === 'part') {
      if (c.sansReseau || !c.netPartByM || !c.netPartByM.length) return null;
      return { reseau: true, s: c.netPartByM };
    }
    var v = fc3Vals(c, u), m = fc3Moy(v.slice(A.i0));
    return { reseau: false, s: v.map(function () { return m; }) };
  }
  function fc3Ecart(v, ref, u) {
    if (v == null || ref == null) return null;
    var cls, val, txt;
    if (u === 'part') {
      var r = Math.round((v - ref) * 10) / 10, a = Math.abs(r);
      cls = a < 0.1 ? 'eq' : (r > 0 ? 'up' : 'dn'); val = r;
      txt = cls === 'eq' ? 'égal' : (r > 0 ? '+' : '−') + String(a).replace('.', ',') + FC3_NB + 'point' + (a >= 2 ? 's' : '');
    } else {
      if (!ref) return null;
      var p = (v - ref) / Math.abs(ref) * 100, ap = Math.abs(p);
      cls = ap < 0.5 ? 'eq' : (p > 0 ? 'up' : 'dn'); val = p;
      txt = cls === 'eq' ? 'égal' : (p > 0 ? '+' : '−') + (ap < 10 ? String(Math.round(ap * 10) / 10).replace('.', ',') : String(Math.round(ap))) + FC3_NB + '%';
    }
    return { cls: cls, arrow: cls === 'eq' ? '●' : (val > 0 ? '▲' : '▼'), txt: txt, val: val };
  }
  function fc3Pill(e, mot) {
    var m = mot ? '<small class="fc3-pm">' + mot + '</small>' : '';
    if (!e) return '<span class="fc3-pv">—</span>' + m;
    return '<span class="fc3-pill ' + e.cls + '"><i aria-hidden="true">' + e.arrow + '</i>' + e.txt + '</span>' + m;
  }
  function fc3Fn(v, u) {
    if (v == null) return '—';
    if (u === 'part') return fmtPart(v);
    if (u === 'eur') return V2.fmtEur(v).replace(/[\s  ]*€$/, '');
    return V2.fmtNum(v);
  }
  function fc3Fu(v, u) { return u === 'part' ? '%' : (u === 'eur' ? '€' : (Math.round(v) === 1 ? 'boîte' : 'boîtes')); }
  function fc3Fv(v, u) { return v == null ? '—' : fc3Fn(v, u) + FC3_NB + fc3Fu(v, u); }
  function fc3Lib(u) { return u === 'part' ? 'part dans le chiffre d’affaires du mois' : (u === 'eur' ? 'chiffre d’affaires net HT' : 'boîtes commandées'); }
  function fc3Mois(j, long) { var p = FC3.A.pts[j]; return p ? cl1MoisK(p.mk, long) : ''; }
  function fc3MoisCap(j) { return cap(fc3Mois(j, true)); }
  function fc3Court(j) { var p = FC3.A.pts[j]; return p ? CL1_MC[p.mk % 12] : ''; }
  function fc3Ini(j) { var p = FC3.A.pts[j]; return p ? CL1_ML[p.mk % 12].charAt(0).toUpperCase() : ''; }
  // Nom du repère, selon la vue et ce qui existe
  function fc3RefNom(c, u, vue) {
    var r = fc3Ref(c, u, vue); if (!r) return '';
    if (r.reseau) return 'Moyenne du réseau';
    var n = fc3Nb(fc3Vals(c, u).slice(FC3.A.i0));
    return (vue === 'int' ? 'Sa moyenne' : 'Votre moyenne') + ' sur ' + n + ' mois';
  }
  function fc3Spark(c, vals, w, h, j) {
    var A = FC3.A, i0 = A.i0, n = vals.length, mn = Infinity, mx = -Infinity, i;
    for (i = i0; i < n; i++) if (vals[i] != null) { if (vals[i] < mn) mn = vals[i]; if (vals[i] > mx) mx = vals[i]; }
    if (mn === Infinity) return '';
    var sp = (mx - mn) || 1, pad = 4, d = '', gap = true, dot = null;
    for (i = i0; i < n; i++) {
      if (vals[i] == null) { gap = true; continue; }
      var x = pad + (n - 1 > i0 ? (i - i0) / (n - 1 - i0) : 0.5) * (w - 2 * pad), y = pad + (h - 2 * pad) * (1 - (vals[i] - mn) / sp);
      d += (gap ? 'M' : 'L') + x.toFixed(1) + ' ' + y.toFixed(1) + ' '; gap = false;
      if (i === j) dot = [x, y];
    }
    return '<svg class="fc3-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path d="' + d + '" fill="none" stroke="' + c.color + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>' +
      (dot ? '<circle cx="' + dot[0].toFixed(1) + '" cy="' + dot[1].toFixed(1) + '" r="3.6" fill="' + c.color + '" stroke="#fff" stroke-width="1.6"/>' : '') + '</svg>';
  }
  var FC3_CHEV = '<svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true"><path d="M5 2l5 5-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  // Une ligne : les deux versions du repère sont écrites (classes vi-int / vi-ph)
  function fc3Ligne(c, j, u, sel) {
    var A = FC3.A, vals = fc3Vals(c, u), v = vals[j], prev = j > A.i0 ? vals[j - 1] : null;
    var rI = fc3Ref(c, u, 'int'), rP = fc3Ref(c, u, 'ph');
    var eI = rI ? fc3Ecart(v, rI.s[j], u) : null, eP = rP ? fc3Ecart(v, rP.s[j], u) : null;
    var wS = window.innerWidth <= 700 ? 76 : 96;
    return '<button type="button" class="fc3-row' + (sel ? ' on' : '') + '" data-k="' + c.key + '" onclick="V2.fdrC3Ouvre(\'' + c.key + '\')"' + (sel ? ' aria-current="true"' : '') + ' aria-haspopup="dialog">' +
      '<span class="fc3-t"><b><i class="fc3-dot" style="background:' + c.color + '"></i>' + esc(c.label) + '</b>' + (c.sub ? '<small>' + esc(c.sub) + '</small>' : '') + '</span>' +
      '<span class="fc3-r2"><span class="fc3-s">' + fc3Spark(c, vals, wS, 28, j) + '</span><span class="fc3-ps">' +
        '<span class="fc3-e">' + fc3Pill(fc3Ecart(v, prev, u), 'mois d’avant') + '</span>' +
        '<span class="fc3-e vi-int">' + fc3Pill(eI, rI ? (rI.reseau ? 'réseau' : 'sa moyenne') : '') + '</span>' +
        '<span class="fc3-e vi-ph">' + fc3Pill(eP, 'votre moyenne') + '</span></span></span>' +
      '<span class="fc3-v"><span class="fc3-n">' + fc3Fn(v, u) + '</span><span class="fc3-u">' + (v == null ? '' : fc3Fu(v, u)) + '</span></span>' +
      '<span class="fc3-chev">' + FC3_CHEV + '</span></button>';
  }
  function fc3Tete(u, j) {
    return '<div class="fc3-head" aria-hidden="true"><span>Catégorie · ' + esc(fc3Mois(j)) + '</span><span>' + FC3.A.nAct + ' mois</span><span>' + (u === 'part' ? 'Part' : (u === 'eur' ? 'Chiffre d’affaires' : 'Boîtes')) + '</span><span class="fc3-e">vs mois d’avant</span>' +
      '<span class="fc3-e vi-int">' + (u === 'part' ? 'vs réseau' : 'vs sa moyenne') + '</span><span class="fc3-e vi-ph">vs votre moyenne</span><span></span></div>';
  }
  function fc3ListeHtml() {
    var u = FC3.unit, j = FC3.j;
    return fc3Tete(u, j) + FC3.cats.map(function (c) { return fc3Ligne(c, j, u, FC3.sel === c.key); }).join('');
  }
  function fc3Pas() {
    var A = FC3.A, j = FC3.j;
    return '<span class="fc3-stp" role="group" aria-label="Mois lu"><button type="button" aria-label="Mois précédent" onclick="V2.fdrC3Pas(-1)"' + (j <= A.i0 ? ' disabled' : '') + '>‹</button><b aria-live="polite">' + esc(fc3Mois(j, true)) + '</b>' +
      '<button type="button" aria-label="Mois suivant" onclick="V2.fdrC3Pas(1)"' + (j >= A.n - 1 ? ' disabled' : '') + '>›</button></span>';
  }
  function fc3Somme(j) {
    var A = FC3.A, p = A.pts[j];
    return '<b>' + esc(fc3MoisCap(j)) + '</b> : ' + V2.fmtEur(p ? p.ca : 0) + ' au total · ' + V2.fmtNum(A.qTot ? A.qTot[j] || 0 : 0) + FC3_NB + 'boîtes';
  }
  function fc3Outils() {
    var b = function (u, l) { return '<button type="button" class="fc3-segb" data-u="' + u + '" aria-pressed="' + (FC3.unit === u) + '" onclick="V2.fdrC3Unite(\'' + u + '\')">' + l + '</button>'; };
    return '<div class="fc3-tool" id="fc3-tool"><div class="fc3-seg" role="group" aria-label="Unité affichée"><span class="fc3-sl">Afficher :</span>' + b('part', 'Part en %') + b('eur', 'Chiffre d’affaires') + b('vol', 'Boîtes') + '</div>' +
      fc3Pas() + '<p class="fc3-sum" id="fc3-sum">' + fc3Somme(FC3.j) + '</p></div>';
  }
  // Chapitre 3. Rend le corps du chapitre ; l'unité et le mois sont gardés pour une même officine, la ligne ouverte non.
  function fdrCategories(c) {
    var A = c.A, show = (A.cats || []).filter(function (x) { return x.ca > 0 || x.key === 'biosim'; });
    if (A.autres) show.push(A.autres);
    if (A.n < 2 || !A.nAct || !show.length) return '<p class="fdr-leg">Pas assez de mois de ventes pour lire les catégories mois par mois.</p>';
    if (FC3.pid !== String(c.pid)) { FC3.pid = String(c.pid); FC3.j = null; }
    fc3Detruit();
    FC3.A = A; FC3.cats = show;
    if (FC3.j == null || FC3.j > A.n - 1 || FC3.j < A.i0) FC3.j = A.n - 1;
    return '<div class="fc3" id="fc3">' + fc3Outils() + '<div class="fc3-list" id="fc3-list">' + fc3ListeHtml() + '</div>' +
      '<p class="fc3-note">Touchez une catégorie pour ouvrir son détail : le diagramme mois par mois, la comparaison, puis ses premiers produits.</p></div>';
  }
  function fc3Sous(A) { var p = cl1PerA(A); return 'Princeps par tranche de prix, génériques, biosimilaires, froid, non remboursés' + (p ? ' · ' + esc(p) : ''); }
  // Met à jour sur place les textes qui dépendent du mois lu (pas de mois, total)
  function fc3MajPas() {
    var A = FC3.A, j = FC3.j, l = document.querySelectorAll('.fc3-stp');
    for (var i = 0; i < l.length; i++) {
      var b = l[i].querySelector('b'), bs = l[i].querySelectorAll('button');
      if (b) b.textContent = fc3Mois(j, true);
      bs[0].disabled = j <= A.i0; bs[1].disabled = j >= A.n - 1;
    }
    var s = document.getElementById('fc3-sum'); if (s) s.innerHTML = fc3Somme(j);
  }
  function fc3Maj() {
    if (!FC3.A || !document.getElementById('fc3')) return;
    var y = window.scrollY, l = document.getElementById('fc3-list');
    if (l) l.innerHTML = fc3ListeHtml();
    var us = document.querySelectorAll('#fc3-tool .fc3-segb');
    for (var i = 0; i < us.length; i++) us[i].setAttribute('aria-pressed', us[i].getAttribute('data-u') === FC3.unit ? 'true' : 'false');
    fc3MajPas();
    if (FC3.sel) fc3PanMaj();
    if (window.scrollY !== y) window.scrollTo(0, y);
  }
  V2.fdrC3Unite = function (u) { if (u !== 'part' && u !== 'eur' && u !== 'vol') return; FC3.unit = u; fc3Maj(); };
  V2.fdrC3Pas = function (d) { if (!FC3.A) return; FC3.j = Math.max(FC3.A.i0, Math.min(FC3.A.n - 1, FC3.j + d)); fc3Maj(); };
  V2.fdrC3Mois = function (j) { if (!FC3.A || j === FC3.j) return; FC3.j = Math.max(FC3.A.i0, Math.min(FC3.A.n - 1, j)); fc3Maj(); };

  // ── Le détail d'une ligne : panneau à droite (≥ 900 px) ou feuille du bas
  function fc3Echelle(mx) {
    mx = mx || 1;
    var raw = mx / 4, pw = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
    var st = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map(function (f) { return f * pw; }).filter(function (x) { return x >= raw; })[0];
    return { st: st, top: st * 4 };
  }
  function fc3Axe(v, u) {
    if (u === 'part') return String(Math.round(v * 10) / 10).replace('.', ',') + FC3_NB + '%';
    if (u === 'eur') return v >= 1000 ? String(Math.round(v / 100) / 10).replace('.', ',') + FC3_NB + 'k€' : V2.fmtNum(v) + FC3_NB + '€';
    return V2.fmtNum(v);
  }
  function fc3Clair(hex, t) { var n = parseInt(hex.replace('#', ''), 16), f = function (x) { return Math.round(x + (255 - x) * t); }; return 'rgb(' + f(n >> 16 & 255) + ',' + f(n >> 8 & 255) + ',' + f(n & 255) + ')'; }
  // Diagramme à barres d'UNE catégorie, dessiné dans un conteneur qui reste en place (le doigt qui glisse ne le perd jamais)
  function fc3Dessine(host, c) {
    var A = FC3.A, u = FC3.unit, vue = fc3Vue(), j0 = A.i0, n = A.n - j0, vals = fc3Vals(c, u).slice(j0), ref = fc3Ref(c, u, vue);
    var W = Math.max(240, Math.floor(host.clientWidth)), H = W < 520 ? 220 : 270, padR = 56, padB = 28, padT = 22, plotW = W - padR, plotH = H - padT - padB, mx = 0, i;
    vals.forEach(function (v) { if (v != null && v > mx) mx = v; });
    var rs = ref ? ref.s.slice(j0) : null; if (rs) rs.forEach(function (v) { if (v != null && v > mx) mx = v; });
    var sc = fc3Echelle(mx), top = sc.top, slot = plotW / n, bw = Math.min(40, slot * 0.66), jj = FC3.j - j0;
    var yv = function (v) { return padT + plotH - Math.max(0, v) / top * plotH; };
    var g = '', cols = '', rd = [], full = slot >= 34;
    for (i = 0; i <= 4; i++) {
      var y = yv(sc.st * i);
      g += '<line x1="0" x2="' + plotW + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + (i ? '#E6EAF2' : '#C9D0DF') + '" stroke-width="1"/>' +
        '<text x="' + (plotW + 8) + '" y="' + (y + 4).toFixed(1) + '" font-size="12.5" fill="#5B6377">' + fc3Axe(sc.st * i, u) + '</text>';
    }
    vals.forEach(function (v, q) {
      var x = q * slot + slot / 2, on = q === jj;
      rd.push(fc3MoisCap(q + j0) + ' : ' + fc3Fv(v, u));
      if (v != null && v > 0) {
        var y0 = yv(v), hh = Math.max(2, padT + plotH - y0), r = Math.min(7, bw / 2, hh);
        var d = 'M' + (x - bw / 2).toFixed(1) + ' ' + (padT + plotH) + 'V' + (y0 + r).toFixed(1) + 'Q' + (x - bw / 2).toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x - bw / 2 + r).toFixed(1) + ' ' + y0.toFixed(1) + 'H' + (x + bw / 2 - r).toFixed(1) + 'Q' + (x + bw / 2).toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x + bw / 2).toFixed(1) + ' ' + (y0 + r).toFixed(1) + 'V' + (padT + plotH) + 'Z';
        cols += '<path d="' + d + '" fill="' + (on ? c.color : fc3Clair(c.color, 0.58)) + '"/>';
      }
      cols += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" font-size="12.5" text-anchor="middle" fill="' + (on ? '#10131C' : '#5B6377') + '" font-weight="' + (on ? 800 : 500) + '">' + (full ? fc3Court(q + j0) : fc3Ini(q + j0)) + '</text>';
      if (on) cols += '<text x="' + Math.min(Math.max(x, 22), plotW - 22).toFixed(1) + '" y="14" font-size="13" font-weight="800" text-anchor="middle" fill="#10131C">' + fc3Fn(v, u) + '</text>';
    });
    var line = '';
    if (rs) {
      var pts = rs.map(function (v, q) { return v == null ? null : [q * slot + slot / 2, yv(v)]; }).filter(function (p) { return p; });
      line = '<path d="' + pts.map(function (p, q) { return (q ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="#3A4256" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>' +
        (ref.reseau ? pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#fff" stroke="#3A4256" stroke-width="1.8"/>'; }).join('') : '');
    }
    var band = '<rect x="' + (jj * slot).toFixed(1) + '" y="0" width="' + slot.toFixed(1) + '" height="' + (padT + plotH) + '" fill="#EEF3FD"/>';
    host.innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(c.label + ', ' + fc3Lib(u) + ', mois par mois. ' + rd.join(' ; ')) + '">' + band + g + cols + line + '</svg>';
    host._fc3 = { slot: slot, plotW: plotW, n: n, j0: j0 };
  }
  // toucher ou glisser : le mois sous le doigt devient le mois lu (posé une fois sur le conteneur, qui ne change jamais)
  function fc3Lie(host) {
    var bas = false, pick = function (e) {
      var k = host._fc3; if (!k) return;
      var x = e.clientX - host.getBoundingClientRect().left; if (x < 0 || x > k.plotW) return;
      V2.fdrC3Mois(k.j0 + Math.max(0, Math.min(k.n - 1, Math.floor(x / k.slot))));
    };
    host.onpointerdown = function (e) { bas = true; try { host.setPointerCapture(e.pointerId); } catch (x) {} pick(e); };
    host.onpointermove = function (e) { if (bas) pick(e); };
    host.onpointerup = host.onpointercancel = function () { bas = false; };
  }
  function fc3TeteHtml(c) {
    var A = FC3.A, j = FC3.j, u = FC3.unit, vue = fc3Vue(), vals = fc3Vals(c, u), v = vals[j], prev = j > A.i0 ? vals[j - 1] : null, r = fc3Ref(c, u, vue);
    var refTxt = vue === 'int' ? (r && r.reseau ? 'vs réseau' : 'vs sa moyenne') : 'vs votre moyenne';
    return '<div class="fc3-tt"><div><span class="fc3-n fc3-gros">' + fc3Fn(v, u) + '</span><span class="fc3-u fc3-ugros">' + (v == null ? '' : fc3Fu(v, u)) + '</span></div>' +
      '<div class="fc3-rep"><div><small>vs mois d’avant</small>' + fc3Pill(fc3Ecart(v, prev, u)) + '</div>' + (r ? '<div><small>' + refTxt + '</small>' + fc3Pill(fc3Ecart(v, r.s[j], u)) + '</div>' : '') + '</div></div>' +
      '<div class="fc3-per">' + esc(fc3MoisCap(j)) + ' · ' + fc3Lib(u) + '</div>';
  }
  function fc3LectureHtml(c) {
    var j = FC3.j, u = FC3.unit, vue = fc3Vue(), v = fc3Vals(c, u)[j], r = fc3Ref(c, u, vue);
    return '<b>' + esc(fc3MoisCap(j)) + ' : ' + fc3Fv(v, u) + '</b>' + (r ? '<span class="m"> · ' + esc(fc3RefNom(c, u, vue)) + ' : ' + fc3Fv(r.s[j], u) + '</span>' : '');
  }
  function fc3LegendeHtml(c) {
    var u = FC3.unit, vue = fc3Vue(), r = fc3Ref(c, u, vue);
    return '<span><i style="background:' + c.color + '"></i>' + esc(fc3Mois(FC3.j)) + '</span><span><i style="background:' + fc3Clair(c.color, 0.58) + '"></i>Autres mois</span>' +
      (r ? '<span><i class="pt"></i>' + esc(fc3RefNom(c, u, vue)) + '</span>' : '');
  }
  function fc3DuelHtml(c) {
    var A = FC3.A, j = FC3.j, u = FC3.unit, vue = fc3Vue(), vals = fc3Vals(c, u), v = vals[j], r = fc3Ref(c, u, vue);
    if (v == null || !r || r.s[j] == null) return '<p class="fc3-phr fc3-mut">Pas de repère de comparaison pour ce mois.</p>';
    var ref = r.s[j], mx = Math.max(v, ref, 1) * 1.08, e = fc3Ecart(v, ref, u);
    var nm = r.reseau ? 'Cette officine' : 'Ce mois-ci', nm2 = fc3RefNom(c, u, vue);
    var cmp = r.reseau ? 'la moyenne du réseau' : (vue === 'int' ? 'sa moyenne' : 'votre moyenne');
    var bars = '<div class="fc3-duel"><div><span class="nm">' + nm + '</span><span class="vv">' + fc3Fv(v, u) + '</span><span class="bar"><i style="width:' + (v / mx * 100).toFixed(1) + '%;background:' + c.color + '"></i></span></div>' +
      '<div><span class="nm">' + esc(nm2) + '</span><span class="vv">' + fc3Fv(ref, u) + '</span><span class="bar"><i style="width:' + (ref / mx * 100).toFixed(1) + '%;background:#8C95AB"></i></span></div></div>';
    var sens = !e || e.cls === 'eq' ? 'au même niveau que' : (e.val > 0 ? '<b class="up">au-dessus de</b>' : '<b class="dn">en dessous de</b>');
    var phr = '<p class="fc3-phr">En ' + esc(fc3Mois(j, true)) + ', cette catégorie est ' + sens + ' ' + cmp + (e && e.cls !== 'eq' ? ' (' + e.txt + ').' : '.') + '</p>';
    var nb = 0, ab = 0; vals.forEach(function (x, q) { if (q >= A.i0 && x != null && r.s[q] != null) { nb++; if (x > r.s[q]) ab++; } });
    return bars + phr + '<p class="fc3-phr fc3-mut">Sur ' + nb + ' mois, la catégorie est au-dessus ' + (r.reseau ? 'du réseau' : (vue === 'int' ? 'de sa moyenne' : 'de votre moyenne')) + ' ' + ab + ' fois sur ' + nb + '.</p>';
  }
  function fc3ProduitsHtml(c) {
    var P = (c.top || []).slice(0, 5), per = cl1PerA(FC3.A);
    if (!P.length) return '<p class="fc3-phr fc3-mut">Aucun produit à montrer pour cette ligne.</p>';
    var mx = P[0].ca || 1, T = c.ca || 0;
    return '<p class="fc3-phr fc3-mut" style="margin:0 0 6px">Les ' + P.length + ' produits les plus achetés sur toute la période (' + esc(per) + '), pas sur le seul mois lu.</p>' +
      '<ul class="fc3-dl">' + P.map(function (p, i) {
        return '<li><span class="rk">' + (i + 1) + '</span><span class="dn">' + esc(p.designation) + '<small>' + V2.fmtNum(p.qte) + FC3_NB + (p.qte > 1 ? 'boîtes' : 'boîte') + ' sur la période</small><span class="db"><i style="width:' + (Math.max(0, p.ca) / mx * 100).toFixed(1) + '%;background:' + c.color + '"></i></span></span>' +
          '<span class="dv"><b>' + V2.fmtEur(p.ca) + '</b>' + (T > 0 ? '<small>' + fmtPart(p.ca / T * 100) + FC3_NB + '% de la catégorie</small>' : '') + '</span></li>';
      }).join('') + '</ul>';
  }
  function fc3PanHtml(c) {
    return '<p class="fc3-k">Catégorie' + (c.sub ? ' · ' + esc(c.sub) : '') + '</p>' +
      '<h2 class="fc3-pn" id="fc3-t"><i class="fc3-dot fc3-dot-g" style="background:' + c.color + '"></i>' + esc(c.label) + '</h2>' +
      '<div id="fc3-p-tete"></div>' +
      '<section class="fc3-part"><h3 class="fc3-h"><span>1</span>Mois par mois</h3><div class="fc3-stp-l">' + fc3Pas() + '</div>' +
        '<div class="fc3-chart" id="fc3-p-chart"></div><div class="fc3-read" id="fc3-p-lect" aria-live="polite"></div><div class="fc3-leg" id="fc3-p-leg"></div>' +
        '<p class="fc3-hint">Touchez une barre, ou glissez le doigt, pour lire un autre mois.</p></section>' +
      '<section class="fc3-part"><h3 class="fc3-h"><span>2</span><b id="fc3-p-h2"></b></h3><div id="fc3-p-duel"></div></section>' +
      '<section class="fc3-part"><h3 class="fc3-h"><span>3</span>Ses premiers produits</h3>' + fc3ProduitsHtml(c) + '</section>';
  }
  function fc3PanMaj() {
    var c = fc3Cat(FC3.sel), ov = document.getElementById('fc3-ov'); if (!c || !ov) return;
    var u = FC3.unit, vue = fc3Vue(), r = fc3Ref(c, u, vue), set = function (id, h) { var e = document.getElementById(id); if (e) e.innerHTML = h; };
    set('fc3-p-tete', fc3TeteHtml(c)); set('fc3-p-lect', fc3LectureHtml(c)); set('fc3-p-leg', fc3LegendeHtml(c)); set('fc3-p-duel', fc3DuelHtml(c));
    set('fc3-p-h2', r ? (r.reseau ? 'Face à la moyenne du réseau' : (vue === 'int' ? 'Face à sa moyenne' : 'Face à votre moyenne')) : 'Face à sa moyenne');
    var h = document.getElementById('fc3-p-chart'); if (h) fc3Dessine(h, c);
    fc3MajPas();
  }
  function fc3Ecoute() {
    if (FC3.ecoute) return; FC3.ecoute = true;
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && FC3.sel) V2.fdrC3Ferme(); });
    // la bascule « Vue pharmacien / Vue Intégral » change l'attribut de la fiche sans la redessiner : le panneau ouvert se met à jour
    document.addEventListener('click', function (e) { var b = e.target && e.target.closest ? e.target.closest('.vv-b') : null; if (b && FC3.sel) fc3PanMaj(); });
    window.addEventListener('hashchange', function () { var h = (location.hash || '').replace(/^#/, '').split('/'); if (h[0] !== 'pharma' || h[1] !== FC3.pid) fc3Detruit(); });   // quitter la fiche (autre écran, liste, autre officine) retire le détail de <body>
    window.addEventListener('resize', function () { if (FC3.sel) { var c = fc3Cat(FC3.sel), h = document.getElementById('fc3-p-chart'); if (c && h) fc3Dessine(h, c); } });
  }
  // La feuille / le panneau vit dans <body>, jamais dans la fiche : un élément fixe placé dans #v2-root se caleraient sur la page
  function fc3Hote() {
    var ov = document.getElementById('fc3-ov'); if (ov) return ov;
    ov = document.createElement('div'); ov.id = 'fc3-ov'; ov.className = 'fc3-ov'; ov.hidden = true;
    ov.innerHTML = '<div class="fc3-scrim" onclick="V2.fdrC3Ferme()"></div><div class="fc3-sc" role="dialog" aria-modal="true" aria-labelledby="fc3-t" tabindex="-1">' +
      '<button type="button" class="fc3-x" aria-label="Fermer" onclick="V2.fdrC3Ferme()"><svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="#3A4256" stroke-width="2" stroke-linecap="round"/></svg></button>' +
      '<div id="fc3-in"></div></div>';
    document.body.appendChild(ov); fc3Ecoute(); return ov;
  }
  function fc3Detruit() {
    var ov = document.getElementById('fc3-ov'); if (ov && ov.parentNode) ov.parentNode.removeChild(ov);
    document.documentElement.classList.remove('fc3-noscroll'); FC3.sel = null; FC3.retour = null;
  }
  V2.fdrC3Ouvre = function (k) {
    var c = fc3Cat(k); if (!c) return;
    var ov = fc3Hote(), y = window.scrollY, ouvert = !!FC3.sel;
    FC3.sel = k; FC3.retour = k;
    document.getElementById('fc3-in').innerHTML = fc3PanHtml(c);
    ov.hidden = false; document.documentElement.classList.add('fc3-noscroll');
    fc3Lie(document.getElementById('fc3-p-chart')); fc3PanMaj();
    var l = document.getElementById('fc3-list'); if (l) l.innerHTML = fc3ListeHtml();
    void ov.offsetWidth; ov.classList.add('in');
    if (!ouvert) setTimeout(function () { var x = ov.querySelector('.fc3-x'); if (x && FC3.sel) x.focus({ preventScroll: true }); }, 60);
    if (window.scrollY !== y) window.scrollTo(0, y);
  };
  V2.fdrC3Ferme = function () {
    var ov = document.getElementById('fc3-ov'); if (!ov || !FC3.sel) return;
    FC3.sel = null; ov.classList.remove('in'); ov.hidden = true; document.documentElement.classList.remove('fc3-noscroll');
    var l = document.getElementById('fc3-list'); if (l) l.innerHTML = fc3ListeHtml();
    var b = FC3.retour && document.querySelector('.fc3-row[data-k="' + FC3.retour + '"]'); if (b) b.focus({ preventScroll: true });
  };

  function fdrPage(c) {
    var vues = '';   // 03/12/2026 : plus de bascule de vue (une seule vue, l'interne est dans le tiroir)
    fdrTiroirPoser(c);
    var pt = '<span class="fdr-pt" aria-hidden="true"> · </span>';
    // 26/11/2026 — Will : sous le nom, le titulaire, puis la ville et le code postal (aussi au téléphone), puis le groupement
    var sous = [c.titLisible, c.lieu || c.loc, c.grp].filter(function (x) { return x; }).map(esc).join(pt);
    var tete = '<div class="fdr-head fdo-a" id="fdr-haut"><i class="fdr-astre" aria-hidden="true"></i>' +
      '<div class="fdr-bar">' + fdrFleches(c.pid) + vues + '</div>' +
      '<div class="fdr-id"><div class="fdr-id-t">' +
        '<div class="fdr-eye mono' + (c.pharma.code ? ' fdr-eye-cip' : '') + '">' + (c.pharma.code ? 'CIP ' + esc(String(c.pharma.code)) + ' · ' : '') + 'Fiche officine</div>' +
        // 03/12/2026 — v5 (décision du directeur) : « CLIENTE INTÉGRAL · <commercial> » et les badges (Reprise récente, OPSO) sont dans le tiroir (fdrStatut)
        '<h1 class="pha-name">' + esc(c.nom) + '</h1>' +
        (sous ? '<p class="fdr-sub">' + sous + '</p>' : '') +
      '</div>' + fdrActions(c.pid, c.pidSafe, c.tel, c.mail, c.voitVentes) + fdrOutils(c) + '</div></div>' +
      // data-barre="page" seulement si la barre du pouce existe (rv2Barre : ventes visibles) ; sinon le bouton flottant « Côté Intégral » du téléphone reste
      '<i class="tir-hote" data-tir="fiche"' + ((c.voitVentes && typeof fbC !== 'undefined' && fbC) ? ' data-barre="page"' : '') + ' hidden></i>';
    var A = c.A, h = '';
    var navig = '<div class="fdr-bloc fdo-nav vi-int fdo-b2"><div class="fdr-nav">' + phaNavHtml(c.pid) + '</div></div>';
    if (!c.voitVentes) {
      h = '<section class="fdr-ch"><div class="fdr-ch-c">' + c.reserve + '</div></section>';
      return '<div class="fdr fdr-d fdo-g"><aside class="fdo-side">' + tete + fdoCoord(c) + navig + '</aside><div class="fdo-main">' + h + '</div></div>';
    }
    var som = '<nav class="fdr-som" id="fdr-som" aria-label="Aller à un chapitre">' + FDR_SOM.map(function (t, i) {
      return '<button type="button" class="fdr-pil" data-ch="' + (i + 1) + '" onclick="V2.fdrAller(' + (i + 1) + ')"><b>' + (i + 1) + '</b><span>' + esc(t) + '</span></button>';
    }).join('') + '</nav>';
    // 26/11/2026 — TÉLÉPHONE, planche « 11 choix », sujet 3, version 1 « Cinq chapitres, cinq lignes » (choix de Will) : pli = le chiffre clé de chaque ligne
    // (fdrPliCles) ; à l'ordinateur pli est nul et les chapitres sont ceux d'avant. Arriver sur une autre officine replie tout ; un nouveau dessin de la même garde l'état.
    var pli = telEcran() ? fdrPliCles(c) : null;
    if (pli && fdrPliEtat.pid !== String(c.pid)) fdrPliEtat = { pid: String(c.pid), o: {} };
    h += fdrChapitre(1, '<div class="fdr-c1">' + fdrOffilog(c.pid) + fdrCourbe(A) + '</div>', '', '', '', pli && pli[1]);   // Offilog en tête, dans les deux vues (24/11/2026) ; l'encart des trois montants retiré le 03/12/2026
    h += fdrChapitre(2, c.nePlus || '<p class="fdr-leg">Rien à signaler.</p>', '', '', '', pli && pli[2]);
    // 03/12/2026 — chapitre 3 en lignes (maquette v1 « Pilotage à la lettre ») : le cumul par tranche de prix et le Top 10 n'y sont plus (décision de Will).
    h += fdrChapitre(3, fdrCategories(c), c.voitVentes && c.A ? fc3Sous(c.A) : '', '', '', pli && pli[3]);
    h += fdrChapitre(4, c.generiqueurs || '<p class="fdr-leg">Aucun génériqueur ni biosimilaire enregistré.</p>', '', '', '', pli && pli[4]);
    // ── 5. Comparaison à nos clients (03/12/2026, v5) : visible, sans aucune ligne de notre marge ; la marge et « À rappeler » sont dans le tiroir
    h += fdrChapitre(5, '<div class="fdr-int2">' + fdrComparaison(c.pid, c.A, c.S, c.marge, 'page') + '</div>', 'Cette officine face à la moyenne de nos clients.', 'fdr-int', '', pli && pli[5]);
    return '<div class="fdr fdr-d fdo-g' + (pli ? ' fdr-plis' : '') + '"><aside class="fdo-side">' + tete + fdoCoord(c) + navig + '</aside><div class="fdo-main">' + fdrListings(c) + rv2Bandes(c) + '<div class="rv2-outils">' + fdrOutilsBoutons(c, true) + '</div>' + som + h + '</div>' + rv2Barre(c) + '</div>';
  }
  // Le chiffre clé de chaque ligne de chapitre, au téléphone : des valeurs que la fiche calcule et écrit déjà, jamais un nouveau calcul.
  //  1. Chiffres : le chiffre d'affaires du dernier mois reçu (le dernier point de la courbe du chapitre, fdrCourbe).
  //  2. Produits qui ne sont plus commandés : leur nombre et leur montant par mois (le total du bandeau « Ne commande plus », rv2NePlus).
  //  3, 4 et 5 : pas de chiffre (la planche les laisse à choisir avec Will ; aucun total unique et sans équivoque n'est écrit dans ces chapitres).
  function fdrPliCles(c) {
    var A = c.A, k = { 1: {}, 2: {}, 3: {}, 4: {}, 5: {} };
    if (A.last) k[1] = { s: 'en ' + esc(cl1MoisK(A.last.mk, true)), v: V2.fmtEur(A.last.ca) };
    var N = rv2NePlus(c.pid);
    if (N && N.n) k[2] = { s: V2.fmtNum(N.n) + ' produit' + (N.n > 1 ? 's' : ''), v: V2.fmtEur(N.total), u: 'par mois' };
    return k;
  }
  // État des lignes (ouvertes ou non) de la dernière fiche affichée. Même règle que viArrivee : seule l'arrivée sur une AUTRE officine replie tout ;
  // un nouveau dessin de la même fiche (note enregistrée, retour) garde les lignes comme on les a laissées.
  var fdrPliEtat = { pid: null, o: {} };
  // Ouvre ou referme la ligne n (ouvrir : true / false pour forcer). Rend false si le chapitre n'est pas une ligne repliable (ordinateur, fiche de prospect).
  // 03/12/2026 — Will : « sur tél quand on clique sur un menu ça va l'ouvrir au bas de l'info au lieu d'avoir la première info » (Chiffres,
  // Produits qui ne sont plus commandés). Après une ouverture au doigt, le TITRE du chapitre se pose en haut de l'écran, sous la barre du haut.
  // Le recalage automatique du navigateur est coupé le temps du défilement (il suivait le bas du contenu ouvert).
  function fdrVersTitre(s) {
    var de = document.documentElement; if (!de || !de.style) return;
    var oa = de.style.overflowAnchor;
    de.style.overflowAnchor = 'none';
    var calme = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var pose = function () {
      var h = s.querySelector('.fdr-ch-h') || s, y = h.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0) - phaTelHaut() - 8;
      try { window.scrollTo({ top: Math.max(0, y), behavior: calme ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, Math.max(0, y)); }
      setTimeout(function () { de.style.overflowAnchor = oa; }, 600);
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(pose); else pose();
  }
  V2.fdrPli = function (n, ouvrir) {
    var s = document.getElementById('fdr-c' + n); if (!s || !s.classList.contains('fdr-pli')) return false;
    var o = ouvrir == null ? !s.classList.contains('fdr-ouvert') : !!ouvrir;
    s.classList.toggle('fdr-ouvert', o);
    var b = s.querySelector('.fdr-pli-b'); if (b) b.setAttribute('aria-expanded', o ? 'true' : 'false');
    fdrPliEtat.o[n] = o;
    if (o && ouvrir == null) fdrVersTitre(s);   // seul le toucher direct défile : les liens « Détail » et « Ce qu'elle ne commande plus » gardent le leur
    return true;
  };
  // Le lien « Ce qu'elle ne commande plus » du bandeau « À rappeler » (V2.decrochageUI.nePlus, v2-decrochage.js) défile jusqu'à un bloc du chapitre 2 :
  // replié, ce bloc n'a pas de place à l'écran et le lien ne ferait rien. Le chapitre qui le porte s'ouvre d'abord. Posé une fois, depuis fdrInit, au téléphone.
  function fdrPliLiens() {
    var D = V2.decrochageUI; if (!D || !D.nePlus || D.nePlus.fdrPli) return;
    var avant = D.nePlus;
    D.nePlus = function () {
      var b = document.querySelector('.fdr-pli .pha-np'), ch = b && b.closest ? b.closest('.fdr-pli') : null;
      if (ch) V2.fdrPli(+String(ch.id).replace('fdr-c', ''), true);
      return avant.apply(this, arguments);
    };
    D.nePlus.fdrPli = true;
  }
  // 26/11/2026 — téléphone : le chapitre visé s'ouvre d'abord (V2.fdrPli ne fait rien quand le chapitre n'est pas une ligne repliable)
  V2.fdrAller = function (n) {
    var el = document.getElementById('fdr-c' + n); if (!el) return;
    V2.fdrPli(n, true);
    var som = document.getElementById('fdr-som'), dec = (som ? som.offsetHeight : 0) + phaTelHaut() + 12;
    var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: el.getBoundingClientRect().top + window.scrollY - dec, behavior: calme ? 'auto' : 'smooth' });
  };
  // « Modifier les informations » : un seul bouton pour les deux formulaires existants (fe.panneau et V2.profil), fermés au départ
  V2.fdrModifier = function () {
    var z = document.getElementById('fdr-edit'), b = document.getElementById('fdr-modif'); if (!z || !b) return;
    var ouvrir = z.hidden;
    z.hidden = !ouvrir; b.setAttribute('aria-expanded', ouvrir ? 'true' : 'false'); b.textContent = ouvrir ? 'Fermer les formulaires' : 'Modifier les informations';
    var fe = document.getElementById('pha-fe');
    if (ouvrir) { if (fe && fe.hidden) V2.pharmaFiche.ouvrir(); if (z.scrollIntoView) { try { z.scrollIntoView({ block: 'nearest', behavior: 'auto' }); } catch (e) {} } }
    else if (fe && !fe.hidden) V2.pharmaFiche.annuler();
  };
  // Après le dessin : sommaire collant qui suit la lecture ; arrivée douce des chapitres (jamais un bloc laissé invisible : voir fdrArrivee)
  var fdrEcoute = false;
  function fdrInit(root) {
    var som = root.querySelector('#fdr-som'); if (!som) return;
    if (root.querySelector('.fdr-pli')) fdrPliLiens();   // 26/11/2026 — téléphone, chapitres en lignes : voir fdrPliLiens
    var fiche = root.querySelector('.fdr'), haut = function () { (fiche || som).style.setProperty('--fdr-top', phaTelHaut() + 'px'); };
    haut();
    var suivre = function () {
      var s = document.getElementById('fdr-som'); if (!s) return;
      (document.querySelector('.fdr') || s).style.setProperty('--fdr-top', phaTelHaut() + 'px');
      var lim = s.getBoundingClientRect().bottom + 40, cur = 0;
      FDR_CH.forEach(function (ch) {
        var e = document.getElementById('fdr-c' + ch[0]);
        if (e && e.offsetParent !== null && e.getBoundingClientRect().top <= lim) cur = ch[0];
      });
      [].forEach.call(s.querySelectorAll('.fdr-pil'), function (b) {
        var on = +b.getAttribute('data-ch') === cur;
        if ((b.getAttribute('aria-current') === 'true') !== on) { if (on) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); }
        if (on && s.scrollWidth > s.clientWidth && b.offsetParent) { var l = b.offsetLeft - 14; if (Math.abs(s.scrollLeft - l) > 40) s.scrollLeft = l; }
      });
    };
    suivre();
    if (!fdrEcoute) {
      fdrEcoute = true;
      var att = 0;
      window.addEventListener('scroll', function () { if (!att) att = requestAnimationFrame(function () { att = 0; suivre(); fdrRevele(); }); }, { passive: true });
      window.addEventListener('resize', function () { suivre(); fdrRevele(); });
    }
    fdrArrivee(root);
  }
  // Arrivée douce : seuls les chapitres sous la 1re fenêtre sont « armés » (légèrement plus bas ; un glissement seul, le texte garde toujours son plein contraste). Quatre filets pour qu'aucun ne reste décalé :
  // pas d'animation si le mouvement réduit est demandé ou si IntersectionObserver manque ; chaque défilement ET chaque redimensionnement révèlent tout ce qui est dans la fenêtre ;
  // l'observateur révèle aussi ; et tout est révélé d'office après 6 s sans défilement ni observation.
  var fdrObs = null, fdrFiletT = 0;
  function fdrRevele() {
    var l = document.querySelectorAll('.fdr-rv.fdr-arme'), vh = window.innerHeight || 800;
    for (var i = 0; i < l.length; i++) { if (l[i].getBoundingClientRect().top < vh * 0.96) l[i].classList.remove('fdr-arme'); }
  }
  function fdrArrivee(root) {
    if (fdrObs) { fdrObs.disconnect(); fdrObs = null; }
    clearTimeout(fdrFiletT);
    var l = root.querySelectorAll('.fdr-rv'); if (!l.length) return;
    var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (calme || !window.IntersectionObserver) return;
    var vh = window.innerHeight || 800;
    fdrObs = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.remove('fdr-arme'); fdrObs.unobserve(e.target); } }); }, { rootMargin: '0px 0px -4% 0px' });
    for (var i = 0; i < l.length; i++) { if (l[i].getBoundingClientRect().top > vh * 0.9) { l[i].classList.add('fdr-arme'); fdrObs.observe(l[i]); } }
    fdrFiletT = setTimeout(function () { var r = document.querySelectorAll('.fdr-rv.fdr-arme'); for (var j = 0; j < r.length; j++) r[j].classList.remove('fdr-arme'); }, 6000);
  }

  function renderDetail(root, pid) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    // 06/11/2026 — ancien code annuaire d'une cliente jumelle (V2.JUMEAUX, lien ou note d'avant la fusion) : sa fiche cliente
    var jum = !pharma && V2.JUMEAUX && V2.JUMEAUX[String(pid)];
    if (jum) { pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === jum; }); if (pharma) pid = jum; }
    if (!pharma) {
      document.body.classList.remove('l8-vp');
      if (String(pid).indexOf('px_') === 0) renderCreatedProspect(root, pid);   // fiche créée à la main
      else renderProspectFiche(root, pid);                                        // prospect de la base nationale
      return;
    }

    // Agrégats marché + catalogue IP chargés ? sinon lazy-load + état loading
    if (!window.OPS_AGGREGATE || !window.BENCHMARK) {
      root.innerHTML = V2.topbar({ back: true, backTo: 'pharma', backLabel: 'Officines' }) +
        '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement du marché sectoriel…</div></div>';
      V2.loadFiles(['establishments', 'bench']).then(function () { _marketCache = null; _mkClassified = null; _mkTop = null; if (V2.route && V2.route.name !== 'pharma') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      return;
    }

    // PHARMA_FR (base nationale) = source du titulaire connu — charge en tâche de fond puis rafraîchit.
    if (!window.PHARMA_FR && V2.ensurePharmaFr) { V2.ensurePharmaFr(function () { if (V2.route && V2.route.param) V2.render(); }); }

    // CLIENTS = seule source de l'e-mail et de l'adresse postale (absents de WML).
    // Sans lui, ni le bouton E-mail ni « Proposer un RDV » ne peuvent s'afficher.
    if (!window.CLIENTS && V2.loadFiles) {
      if (!_clientsAsked) {
        _clientsAsked = true;
        V2.loadFiles(['clients']).then(function () { if (V2.route && V2.route.param) V2.render(); });
      }
    }
    // 23/09/2026 — FINESS du jour (adresse, tel, fax, SIREN) : complète les trous
    // de la base clients pour les clientes aussi (pas seulement les prospects).
    if (!window.OFFICINES_INFOS && V2.loadFiles) {
      if (!_oiAsked) { _oiAsked = true; V2.loadFiles(['officinesinfos']).then(function () { if (V2.route && V2.route.param) V2.render(); }); }
    }

    // Nouvelle pharma → on repart d'une sélection vide
    if (String(selPid) !== String(pid)) { selPid = String(pid); selCips = new Set(); }

    var sales = pharmaSales(pid);
    var ca = V2.sumCA(sales);
    var marge = margeNettePharma(sales);
    var nbRefs = new Set(sales.map(function (s) { return String(s.artCode || ''); })
      .filter(function (c) { return c.length >= 7; })).size;   // 12/10/2026 — repris de ae4ab0fa (tuile « Cumul » de la fiche d'avant)

    // On ne montre PLUS les tableaux à l'écran (trop d'espace). On propose directement
    // les DEUX listes d'achats en PDF : réseau Intégral et son groupement.
    var dataR = recoListe(pid, 'reseau');
    var nReseau = dataR.cats.reduce(function (s, o) { return s + o.rows.length; }, 0);
    var g = groupementPids(pid);
    var hasGrp = !!(g.set && g.set.size >= 2);
    // 24/09/2026 — officine d'un collègue (commercial restreint) : aucun chiffre de vente. Lu ici car la
    // carte des listes en dépend (08/10/2026 : en vue 1b, les listes passent dans la colonne des chiffres).
    var voitVentes = V2.voitVentesDe(pid);
    // 12/10/2026 — retour à la fiche du 8 octobre (une page qui défile). `menu` reste faux : le menu « Stats | Infos » de la x3 n'est plus appelé
    // (son code reste dans le fichier), l'assemblage d'avant s'applique à toutes les officines.
    var menu = false;
    var dataG = hasGrp ? recoListe(pid, 'groupement') : null;
    var nGrp = dataG ? dataG.cats.reduce(function (s, o) { return s + o.rows.length; }, 0) : 0;

    var ficheBadge = isOpso() ? ' ' + opsoBadge(pharma) : '';
    var repriseBadge = (window.REPRISES && REPRISES[String(pid)])
      ? ' <span class="phf-reprise" title="Le titulaire a changé récemment — moment clé pour (re)capter la relation">🔄 Reprise récente</span>' : '';

    // ── Colonne « humain » : identité + actions + listes + infos officine + notes ──
    var pidSafe = esc(String(pid).replace(/[^0-9A-Za-z_-]/g, ''));
    // ⚠️ Téléphone et e-mail ne sont PAS dans WML_OFFICINES : seules 182 des 717
    // officines y ont un numéro, et AUCUNE n'y a d'e-mail. Les deux vivent dans
    // CLIENTS, dans la base nationale et dans le complément d'annuaire — c'est
    // exactement ce que `V2.rdvInfo` réconcilie déjà par le CIP. La fiche lisait
    // `pharma.tel` seul : elle affichait « à compléter » sur 473 officines dont
    // le numéro était pourtant connu de l'app. On lit donc la source réconciliée
    // pour les DEUX, comme le fait l'écran Rendez-vous depuis le 10/08/2026.
    var infoRdv = (V2.rdvInfo ? V2.rdvInfo(pid) : null);
    // Ce que l'équipe a saisi à la main passe AVANT tout le reste : c'est une
    // correction volontaire, elle doit gagner sur l'annuaire.
    if (_coordSaisie[pid] === undefined && V2.profil && V2.profil.charger) {
      _coordSaisie[pid] = null;
      V2.profil.charger('client', pid).then(function (d) {
        _coordSaisie[pid] = d || {};
        if (V2.route && String(V2.route.param) === String(pid)) V2.render();
      }).catch(function () { _coordSaisie[pid] = {}; });
    }
    var saisi = _coordSaisie[pid] || {};
    var tel = String(saisi.tel || '').trim() || (infoRdv && infoRdv.tel) || (pharma.tel == null ? '' : String(pharma.tel)).trim() || '';
    // 10/09/2026 — ce que la base clients sait d'elle et que rien d'autre ne dit :
    // le logiciel de gestion, le portable, le rythme de livraison.
    var logiciel = (infoRdv && infoRdv.logiciel) || '', portable = (infoRdv && infoRdv.portable) || '', livraison = (infoRdv && infoRdv.livraison) || '';
    // 11/09/2026 — génériqueur(s) déclaré(s) : fichier clients Escale seulement (11ᵉ champ).
    var caBase = ((window.CLIENTS_ACTIFS || {}).d || {})[String(pid)], generiqueur = (caBase && caBase[10]) || '';
    // Sans le module Rendez-vous (espace Escale), V2.rdvInfo n'existe pas : la base clients se lit ici directement.
    if (!infoRdv && caBase) { logiciel = logiciel || caBase[5] || ''; portable = portable || caBase[1] || ''; }
    portable = String(saisi.portable || '').trim() || portable;   // 16/10/2026 — la saisie de l'équipe passe avant (modifiable depuis la barre de gauche)
    var mail = String(saisi.email || '').trim() || (pharma.email == null ? '' : String(pharma.email)).trim() || (infoRdv && infoRdv.email) || (!infoRdv && caBase && caBase[2]) || '';
    // 23/09/2026 — l'adresse et la ville se complètent aussi depuis la base clients
    // (caBase[11] adresse, [12] cp, [13] ville) quand la saisie et l'annuaire RDV n'ont rien.
    // 23/09/2026 — FINESS du jour (public, national) : dernier recours, après la
    // saisie de l'équipe, l'annuaire RDV et la base clients (ROBOT.md, priorité par champ).
    var oi = (window.OFFICINES_INFOS || {})[String(pid)] || (V2.codeAnnuaire && (window.OFFICINES_INFOS || {})[V2.codeAnnuaire(pid)]) || null;   // 06/11/2026 — cliente jumelle : infos sous l'ancien code annuaire
    if (!tel) tel = (oi && oi[1]) || '';
    var adresse = String(saisi.adresse || '').trim() || (caBase && caBase[11]) || (infoRdv && infoRdv.adresse) || (oi && oi[0]) || '';   // base clients (09/2026) avant CLIENTS (05/2026)
    // Même trou pour la ville : WML ne la connaît pas partout (« à compléter »
    // sur une officine dont l'annuaire donne pourtant la commune).
    // 16/10/2026 — code postal et ville : la saisie de l'équipe d'abord, comme le téléphone
    var cpV = String(saisi.cp || '').trim() || pharma.cp || (infoRdv && infoRdv.cp) || (caBase && caBase[12]);
    var villeV = String(saisi.ville || '').trim() || pharma.ville || (infoRdv && infoRdv.ville) || (caBase && caBase[13]);
    var loc = [cpV, villeV].filter(function (x) { return x; }).join(' ');
    var titulaire = clientTitulaire(pid);
    var comms = (pharma.comms || []).join(', ');
    // 23/09/2026 — données de la base clients jamais montrées jusqu'ici : interlocuteur
    // (si différent du titulaire), UGA, fax, SIREN, grossiste principal, structure qui livre,
    // note de potentiel (1-8, PAS un €, sens non confirmé). Jamais l'encours ni une condition
    // commerciale : ROBOT.md interdit.
    var interloc = (caBase && caBase[3]) ? (caBase[3] + (caBase[4] ? ' (' + caBase[4] + ')' : '')) : '';
    if (interloc && titulaire && caBase[3] === titulaire) interloc = '';  // même personne que le titulaire : pas de doublon
    if (String(saisi.interlocuteur || '').trim()) interloc = String(saisi.interlocuteur).trim();   // 16/10/2026 — saisie de l'équipe d'abord
    var uga = (caBase && caBase[8]) || '';
    var fax = String(saisi.fax || '').trim() || (caBase && caBase[15]) || (oi && oi[2]) || '';
    var siren = String(saisi.siren || '').trim() || (caBase && caBase[14]) || (oi && oi[3]) || '';
    var nf = V2.normFournisseur || function (v) { return v || ''; };   // « Phoenix » → « Phoenix Pharma », « Mylan » → « Viatris (Mylan) »…
    var grossiste = nf((caBase && caBase[18]) || '');
    var livreePar = (caBase && caBase[16]) || '';
    var potentiel = (pharma.potentiel != null && pharma.potentiel !== '') ? (pharma.potentiel + ' / 8') : '';
    // 23/09/2026 — demande Will : quand le grossiste/génériqueur n'est connu ni de la
    // base clients ni d'une saisie de l'équipe, estimation d'après la répartition
    // CONNUE du même groupement (V2.probableParGroupement, jamais devant une donnée
    // connue, jamais écrite en base ni dans le Profil commercial).
    var probable = V2.probableParGroupement ? V2.probableParGroupement(pid) : null;
    var grpInfo = (function () {
      var g = String(pharma.groupement || '').trim();
      if (!g || g === '—' || !window.GRP_INFO) return null;
      var key = canonG(g).toLowerCase().replace(/[^a-z0-9]/g, '');
      return window.GRP_INFO[key] || null;
    })();
    var offilog = offilogTexte(pid);
    var offre = offreDe(pid);
    var kv = function (l, v, empty) { return '<span>' + l + '</span><span' + (v ? '' : ' class="pha-empty"') + '>' + (v ? v : (empty || 'à compléter')) + '</span>'; };
    var kvProbable = function (l, estim) { return '<span>' + l + '</span><span class="pha-probable">' + esc(V2.probableTexte(estim, probable && probable.groupement)) + '</span>'; };
    // Les lignes de la carte (libellé → valeur), construites une seule fois : la carte d'avant les affiche telles quelles,
    // la rubrique « Fiche » du menu les lit en lignes.
    var kvHtml = '' +
          kv('Ville', esc(loc)) +
          kv('Adresse', esc(adresse)) +   // 16/10/2026 — toujours affichée (« à compléter » invite à la saisir par le crayon)
          kv('Titulaire', esc(titulaire || dirigeantsDe(oi))) +
          ((dirigeantsDe(oi) && titulaire && !memesNoms(titulaire, dirigeantsDe(oi))) ? kv('Dirigeant(s) déclaré(s)', esc(dirigeantsDe(oi))) : '') +
          (equipeDe(oi) ? kv('Pharmaciens', esc(equipeDe(oi))) : '') +
          (cessation(oi, true) ? '<span>Société</span><span class="pha-cessee">' + esc(cessation(oi, true)) + '</span>' : '') +
          (retraiteDe(oi) ? '<span>À savoir</span><span class="pha-retraite">Titulaire proche de la retraite (62 ans ou plus)</span>' : '') +
          (autresOfficinesHtml(oi) ? '<span>Dirige aussi</span><span class="pha-grpinfo">' + autresOfficinesHtml(oi) + '</span>' : '') +
          (venteFondsHtml(oi) ? '<span>Annonce légale</span><span class="pha-grpinfo">' + venteFondsHtml(oi) + '</span>' : '') +
          (procedureHtml(oi) ? '<span>Procédure collective</span><span class="pha-retraite">' + procedureHtml(oi) + '</span>' : '') +
          (interloc ? kv('Interlocuteur', esc(interloc)) : '') +
          kv('Groupement', (pharma.groupement && pharma.groupement !== '—') ? esc(canonG(pharma.groupement)) : '') +
          (grpInfo && grpInfo.description ? '<span></span><span class="pha-grpinfo"><span class="pha-grpdesc" title="' + esc(grpInfo.description) + '">' + esc(grpInfo.description) + '</span>' + (grpInfo.site ? ' <a href="' + esc(grpInfo.site) + '" target="_blank" rel="noopener">' + esc(grpInfo.site.replace(/^https?:\/\//, '').replace(/\/$/, '')) + '</a>' : '') + '</span>' : '') +
          kv('Téléphone', tel ? esc(tel) : '') +
          (portable && portable !== tel ? kv('Portable', esc(portable)) : '') +
          (fax ? kv('Fax', esc(fax)) : '') +
          kv('E-mail', mail ? esc(mail) : '') +
          (uga ? kv('UGA', esc(uga)) : '') +
          (siren ? '<span>SIREN</span><span><a href="https://annuaire-entreprises.data.gouv.fr/entreprise/' + esc(siren) + '" target="_blank" rel="noopener">' + esc(siren) + '</a></span>' : '') +
          kv('Logiciel', logiciel ? esc(logiciel) : '', 'inconnu') +
          (offilog ? kv('Offilog', esc(offilog)) : '') +
          (offre ? kv('Offre Sanofi', esc(offreTexte(offre.sanofi, offre.date))) + kv('Offre UPSA', esc(offreTexte(offre.upsa, offre.date))) : '') +
          (livraison ? kv('Livraison', esc(livraison)) : '') +
          (generiqueur ? kv('Génériqueur', esc(generiqueur)) : (probable && probable.generiqueur ? kvProbable('Génériqueur probable', probable.generiqueur) : '')) +
          (grossiste ? kv('Grossiste principal', esc(grossiste)) : (probable && probable.grossiste ? kvProbable('Grossiste probable', probable.grossiste) : '')) +
          (livreePar ? kv('Livrée par', esc(livreePar)) : '') +
          (potentiel ? kv('Potentiel', esc(potentiel)) : '');
    // 29/10/2026 — vue pharmacien : seulement ce que l'ancienne vue « À montrer au pharmacien » montrait (adresse, titulaire, groupement d'achat) ; une ligne vide n'est pas affichée
    var kvPh = (loc ? kv('Ville', esc(loc)) : '') + (adresse ? kv('Adresse', esc(adresse)) : '') +
      ((titulaire || dirigeantsDe(oi)) ? kv('Titulaire', esc(titulaire || dirigeantsDe(oi))) : '') +
      ((pharma.groupement && pharma.groupement !== '—') ? kv('Groupement', esc(canonG(pharma.groupement))) : '');
    // 16/10/2026 — « Modifier » dans la carte bleue : le panneau s'ouvre juste dessous (valeurs = celles affichées)
    var fe = feMarkup({ kind: 'client', pid: pid, v: {
      nom: nameOf(pid, pharma.name), titulaire: titulaire, groupement: (pharma.groupement && pharma.groupement !== '—') ? String(pharma.groupement).trim() : '',
      adresse: adresse, cp: cpV == null ? '' : cpV, ville: villeV || '', tel: tel, portable: portable, fax: fax, email: mail,
      interlocuteur: interloc, siren: siren, relance_date: String(saisi.relance_date || '')
    } });
    var A = analyseData(pid, sales);
    var fi = !menu && !isOpso();   // 30/10/2026 — fiche « plus clair » (hors OPSO)
    var fdr = !menu;   // 20/11/2026 — fiche « Le rendez-vous » : une colonne, chapitres 1-6 (voir fdrPage)
    var fiPh = fi ? fiPhrase(A, nReseau > 0 ? nReseau : nGrp, voitVentes, loc, (pharma.groupement && pharma.groupement !== '—') ? canonG(pharma.groupement) : '') : '';
    if (fi) fiN = { r: voitVentes ? nReseau : 0, g: voitVentes && hasGrp ? nGrp : 0, grp: hasGrp ? A.grpName : '' };
    var idCard =
      '<div class="pha-id' + (fi ? ' fi-hd' : '') + '">' + (fi ? '<i class="fi-lu" aria-hidden="true"></i>' : '') + viSelecteur() +
        '<div class="pha-id-top">' + (fi ? '<div class="fi-eye vi-ph">Fiche officine</div>' : '') + '<div class="pha-code mono vi-int">' + (pharma.code ? 'CIP ' + esc(String(pharma.code)) + ' · ' : '') + (isEscale() ? 'CLIENTE ESCALE' : 'CLIENTE INTÉGRAL') + (comms ? ' · ' + esc(comms.toUpperCase()) : '') + '</div>' + fe.bouton + '</div>' +
        '<div class="pha-name">' + esc(nameOf(pid, pharma.name)) + '<span class="vi-int">' + ficheBadge + repriseBadge + '</span></div>' +
        (fi ? '<p class="fi-phrase">' + esc(fiPh) + '</p>' + fiActions(pid, pidSafe, tel, mail, voitVentes) : '') +
        '<div class="pha-kv vi-int">' + kvHtml + '</div><div class="pha-kv vi-ph">' + kvPh + '</div>' +
        (fi ? '' : '<div class="pha-acts vi-int">' +
          (tel ? '<a class="pha-btn" href="tel:' + esc(tel.replace(/[^+0-9]/g, '')) + '">' + ICO('phone', 15) + 'Appeler</a>' : '') +
          (mail ? '<a class="pha-btn" href="mailto:' + esc(mail) + '">' + ICO('mail', 15) + 'Écrire un e-mail</a>' : '') +
          // 26/10/2026 — v2 « Tout dans la carte » : « Produits » (le Catalogue pour cette officine) et « Noter » (défile jusqu'à la note)
          (V2.pages.produits ? '<button class="pha-btn" onclick="V2.go(\'produits\', \'' + pidSafe + '\')" title="Le Catalogue pour cette officine">' + ICO('cat', 15, 2) + 'Voir ses produits</button>' : '') +
          (V2.notes ? '<button class="pha-btn" onclick="V2.pharmaNav.noter()" title="Aller à la note personnelle">' + ICO('fiche', 15, 2) + 'Prendre une note</button>' : '') +
          (voitVentes && !isOpso() && !isEscale() && V2.d2pRender ? '<button class="pha-btn" onclick="V2.go(\'concurrents\', \'d2p/' + pidSafe + '\')" title="Ce que D2P Pharma lui aurait rendu sur ses princeps">' + ICO('cat', 15, 2) + 'Comparer avec D2P</button>' : '') +
          (mail && V2.rdv ? '<button class="pha-btn pha-btn-pri" onclick="V2.rdv.proposer(\'' + pidSafe + '\')" title="Elle choisit son créneau, calé sur la géographie de votre journée">' + ICO('cal', 15) + 'Proposer un rendez-vous</button>' : '') +
          (!tel && !mail ? '<span class="pha-sub" style="color:rgba(255,255,255,.7)">Téléphone et e-mail à renseigner dans « Infos officine »</span>' : '') +
        '</div>') +
      '</div>';

    // ── Listes à proposer (PDF réseau / groupement + écran Produits calé sur elle) ──
    var pdfBtn = function (scope, label, n, cls) {
      if (n <= 0) return '';
      return '<button class="pha-btn pha-btn-w ' + (cls || '') + '" onclick="V2.pharmaListPdf(\'' + esc(String(pid)) + '\',\'' + scope + '\')" title="ce qu\'elle n\'a pas encore, prêt en PDF">' +
        ICO('download', 15) + label + ' <b class="mono">' + V2.fmtNum(n) + '</b></button>' +
        '<button class="pha-btn pha-btn-w ' + (cls || '') + '" onclick="V2.pharmaListXlsx(\'' + esc(String(pid)) + '\',\'' + scope + '\')" title="la même liste, en Excel">' +
        ICO('download', 15) + label + ' · Excel</button>';
    };
    var btnProduits = V2.pages.produits
      ? '<button class="pha-btn pha-btn-w pha-btn-opp" onclick="V2.go(\'produits\', \'' + pidSafe + '\')">' + ICO('cat', 14, 2) + ' Ce que ses confrères prennent</button>'
      : '';
    var aDesPdf = (nReseau > 0 || (hasGrp && nGrp > 0));
    txMail[String(pid)] = mail;
    var btnTx = '<button class="pha-btn pha-btn-w pha-btn-tx" onclick="V2.pharmaTransmettre(\'' + pidSafe + '\')" title="listings, catalogues, documents de l\'équipe — en pièces jointes">' +
      ICO('fiche', 15, 2) + 'Choisir quoi lui transmettre</button>';
    // 01/10/2026 — le catalogue au format de SON logiciel, à un geste de la fiche : ouvre
    // Transmettre, la case déjà cochée. Affiché seulement quand le logiciel est reconnu ;
    // la saisie de l'équipe (lue en différé) fait foi, comme dans Transmettre.
    var btnLgo = '';
    if (!isEscale() && !isOpso()) {
      var lgoHtml = menu ? lgoRondHtml : lgoBtnHtml;   // fiche « menu » : bouton rond de la 2e rangée de la carte bleue
      btnLgo = '<span id="pha-lgo-btn" data-pid="' + pidSafe + '" style="display:contents">' + lgoHtml(pid, txLgoDetect(pid, null)) + '</span>';
      if (V2.profil && V2.profil.charger) V2.profil.charger('client', pid).then(function (d) {
        setTimeout(function () {
          var el = document.getElementById('pha-lgo-btn');
          if (el && el.getAttribute('data-pid') === String(pid)) el.innerHTML = lgoHtml(pid, txLgoDetect(pid, d));
        }, 0);
      }, function () {});
    }
    // 23/09/2026 — Ma liste : demande de rendez-vous, suite de rendez-vous, ouverture de compte…
    var btnTodo = V2.todo ? '<button class="pha-btn pha-btn-w" onclick="V2.todo.menu(\'' + pidSafe + '\')" title="demande de rendez-vous, suite de rendez-vous, ouverture de compte…">' +
      ICO('check', 15, 2) + 'Ajouter une tâche</button>' : '';   // 26/11/2026 — sujet 16 : le même nom partout (Tâches, Agenda, fiche)
    // 08/10/2026 — fiche « lecture » (1b) : les deux listes (voir à l'écran, PDF, envoyer) passent dans
    // le bloc « À proposer » de la colonne des chiffres ; ici restent les autres actions, une seule fois.
    // Officine d'un collègue : la carte reste telle qu'avant (rien de 1b n'y est affiché).
    var listes = (fi && voitVentes) ? '' :   // 06/11/2026 — fiche « plus clair » cliente : remplacée par le bloc A (fbBloc)
      '<div class="v2-card pha-card pha-lists"><div class="pha-kl">' + (menu ? 'Autres actions' : 'Listes à proposer') + '</div>' +
        (menu ? '' : btnProduits) +
        btnTodo +
        (!menu && aDesPdf ? pdfBtn('reseau', reseauLbl(true), nReseau, '') : '') +
        (!menu && aDesPdf && hasGrp ? pdfBtn('groupement', esc(g.name), nGrp, 'pha-btn-grp') : '') +
        btnLgo +
        btnTx +
      '</div>';

    // ── Infos officine : TOUJOURS visibles (demande Will : les infos saisies doivent rester) ──
    var infos = V2.profil ? (function () {
      var cipLine = '<div class="pha-cip">CIP <b class="mono">' + esc(String(pharma.code || '—')) + '</b> · ' + esc(pharma.name || '') + '</div>';
      var grps = {}; (V2.pharmacies || []).forEach(function (p) { var gg = String(p.groupement || '').trim(); if (gg && gg !== '—') grps[gg] = 1; });
      var gopts = Object.keys(grps).sort(function (x, y) { return x.localeCompare(y, 'fr'); });
      var cur = String(pharma.groupement || '').trim();
      var grpEdit = '<label class="v2-profil-f v2-profil-f-wide" style="display:block;margin-bottom:12px"><span style="display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:4px">Groupement</span>' +
        '<select style="width:100%;box-sizing:border-box;border:1px solid var(--line-strong);border-radius:10px;padding:9px 11px;font:inherit;font-size:13.5px;color:var(--ip-ink);background:var(--card-2);cursor:pointer" onchange="V2.setPharmaGroupement(\'' + esc(String(pid)) + '\', this)">' +
          '<option value="">—</option>' +
          gopts.map(function (gg) { return '<option' + (gg === cur ? ' selected' : '') + '>' + esc(gg) + '</option>'; }).join('') +
          '<option value="__add__">➕ préciser…</option>' +
        '</select></label>';
      return '<div class="v2-card pha-card pha-infos"><div class="pha-ch"><h3>Infos officine</h3><span class="pha-sub">grossistes, génériqueurs, logiciel, robot… tout ce que l\'équipe a noté</span></div>' +
        cipLine + nameEditor(pid, nameOf(pid, pharma.name)) + titEditor(pid, titulaire) + grpEdit +
        // L'en-tête dit « Téléphone et e-mail à renseigner dans Infos officine » :
        // jusqu'ici la promesse était vide, il n'y avait aucun champ où les mettre.
        V2.profil.coordSection(pid, { tel: tel, email: mail, adresse: adresse }, ['tel', 'email', 'adresse'], 'Coordonnées') +
        V2.profil.coordSection(pid, {}, ['relance_date'], 'Relance') +
        // 23/09/2026 — pré-remplissage « d'après la base clients » quand personne n'a
        // encore saisi (logiciel, grossiste principal, génériqueur(s), clé PharmaML) :
        // une saisie de l'équipe gagne toujours (fill() dans v2-profil.js).
        V2.profil.section('client', pid, {
          lgo: logiciel || '', gros1: grossiste || '',
          gen1: generiqueur ? nf(generiqueur.split(' / ')[0]) : '',
          gen2: generiqueur ? nf(generiqueur.split(' / ')[1] || '') : '',
          cle_crypto: (caBase && caBase[17]) || ''
        }) + '</div>';
    })() : '';
    var notes = V2.notes ? '<div class="pha-notes">' + (V2.rdvPrepa ? V2.rdvPrepa.section(pid) : '') + V2.notes.section('client', pid) + '</div>' : '';

    // ── Colonne « chiffres » ──
    var S = sesChiffresDe(pid, marge, nbRefs);
    // 20/11/2026 — fiche « Le rendez-vous » : la carte « À proposer », dans le chapitre 2, pour les deux vues
    var proposerFdr = retourProposer(pid, A, { dataR: dataR, dataG: dataG, nR: nReseau, nG: nGrp, hasGrp: hasGrp });
    // fbBloc ne s'affiche plus, mais il pose l'état (fbC) que lisent les grands boutons du chapitre 6 (fdrGrandsBoutons) : l'appel reste.
    if (fi && voitVentes) fbBloc(pid, A, { dataR: dataR, dataG: dataG, nR: nReseau, nG: nGrp, hasGrp: hasGrp });
    // 27/10/2026 (Will) : « Ce que cette officine devrait vendre » retiré partout — « ça sert à rien » (ajouté le 27/09, 8278c252).

    // Best rotations du groupement / réseau : détail produit par produit, replié (inchangé)
    var rot = grpBestRotations(pid, 60);
    var nOwn = rot.rows.filter(function (r) { return r.owned; }).length;
    var nGap = rot.rows.length - nOwn;
    var shownRotAll = (grpListFilter === 'gap') ? rot.rows.filter(function (r) { return !r.owned; }) : rot.rows;
    var ROT_LOT = 15;
    var shownRot = grpRotExpanded ? shownRotAll : shownRotAll.slice(0, ROT_LOT);
    var rotRows = shownRot.map(function (r, i) {
      var pct = rot.total ? Math.min(100, Math.round(r.sortie / rot.total * 100)) : 0;
      var tag = r.owned
        ? '<span class="phf-mk phf-mk-own">' + ICO('check', 12) + ' Commande</span>'
        : '<span class="phf-mk phf-mk-gap">À pousser</span>';
      return '<tr class="' + (r.owned ? 'phf-r-own' : 'phf-r-gap') + '">' +
        '<td class="phf-td-l"><div class="phf-desig">' + esc(cap((r.designation || '').toLowerCase())) + (r.froid ? ' <span class="ph-froid">FROID</span>' : '') + '</div><div class="phf-cip">' + esc(r.cip) + '</div></td>' +
        '<td>' + tag + '</td>' +
        '<td><span class="phf-price">' + (r.prix_ip > 0 ? V2.fmtEur(r.prix_ip) : '—') + '</span></td>' +
        '<td><span class="phf-rem' + (r.remise > 0 ? '' : ' phf-none') + '">' + (r.remise > 0 ? r.remise + ' %' : '—') + '</span></td>' +
        '<td class="phf-tc"><span class="phf-sortie"><span class="mono phf-sortie-n" title="' + r.sortie + ' pharmacies sur ' + rot.total + '">' + partTxt(r, rot.total) + '</span><span class="phf-bar"><i style="width:' + pct + '%"></i></span></span></td>' +
      '</tr>';
    }).join('');
    var listingBody = rot.rows.length ? '<div class="v2-card" style="padding:0;overflow:hidden;margin-top:8px">' +
      '<div class="phf-phead" style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px">' +
        '<div><div class="phf-ptitle"><span class="phf-pdot" style="background:var(--c-opp)"></span>Best rotations ' + (rot.isGrp ? 'de son groupement · ' + esc(rot.name) : 'du réseau') + '</div>' +
          '<div class="phf-psub">les produits les plus commandés par ' + (rot.isGrp ? 'son groupement' : 'le réseau') + ' — ce qu\'elle a déjà et ce qu\'il reste à pousser</div></div>' +
        '<div class="phf-rotfilter">' +
          '<button class="phf-rf' + (grpListFilter === 'all' ? ' on' : '') + '" onclick="V2.pharmaGrpFilter(\'all\')">Tout · ' + rot.rows.length + '</button>' +
          '<button class="phf-rf' + (grpListFilter === 'gap' ? ' on' : '') + (nGap === 0 ? ' phf-rf-off" disabled title="Elle commande déjà tous les best-sellers"' : '" onclick="V2.pharmaGrpFilter(\'gap\')"') + '>À pousser · ' + nGap + '</button>' +
        '</div>' +
      '</div>' +
      '<div class="phf-tablewrap"><table class="phf-tbl"><thead><tr>' +
        '<th class="phf-tl">Produit</th><th>Statut</th><th>Prix net IP</th><th title="Abandon de marge">Abandon</th><th class="phf-tc">% des pharmacies</th>' +
      '</tr></thead><tbody>' + rotRows + '</tbody></table></div>' +
      (!grpRotExpanded && shownRotAll.length > ROT_LOT ? '<button class="phf-rf" style="margin:10px 14px" onclick="V2.pharmaRotExpand()">Voir tout (' + shownRotAll.length + ')</button>' : '') +
      '<div class="phf-foot">' + ICO('check', 13) + ' ' + nOwn + ' déjà commandé' + (nOwn > 1 ? 's' : '') + ' · <b style="color:var(--c-amber);margin-left:4px">' + nGap + ' à pousser</b> — sur les ' + rot.rows.length + ' meilleures rotations ' + (rot.isGrp ? 'du groupement' : 'du réseau') + '.</div>' +
    '</div>' : '';
    var listing = rot.rows.length && fdr ? m5Replie('fdr-rot', 'Détail produit par produit : ce que le pharmacien a déjà et ce qu’il reste à pousser', listingBody) : rot.rows.length ? (function () {
      var open = sectionOpen('bestrot');
      return '<div class="ph-section">' +
        sectionHead('Voir le détail produit par produit', 'ce qu\'elle a déjà et ce qu\'il reste à pousser, ligne par ligne', 'bestrot', open) +
        (open ? listingBody : '') +
      '</div>';
    })() : '';
    // CA par génériqueur (Biogaran, Zentiva, EG…) — table BDPM ; section repliable, dépliée au départ (30/10/2026)
    var generiqueurSec = (function () {
      // 26/10/2026 — CA ramené à 12 mois : mêmes mois que « Sa moyenne / mois » (de sa 1re commande au dernier mois complet)
      // 27/10/2026 — génériques et biosimilaires dans deux cartes séparées (demande de Will)
      var gOpts = { title: 'Génériques par génériqueur', type: 'gen', periode: cl1PerA(A), fdr: !menu };   // 11/11/2026 — Façon 1 : la période sous le titre
      if (A.nAct >= 3 && A.debut && A.last) {
        var gk0 = A.debut.mk, gk1 = A.last.mk;
        gOpts.annuel = { mois: A.nAct, ventes: sales.filter(function (s) { if (!s.month || !s.year) return false; var k = s.year * 12 + (s.month - 1); return k >= gk0 && k <= gk1; }) };
      }
      var bOpts = { title: 'Biosimilaires par laboratoire', type: 'biosim', annuel: gOpts.annuel, periode: gOpts.periode, fdr: !menu };
      var card = V2.generiqueurCard ? V2.generiqueurCard(sales, gOpts) + V2.generiqueurCard(sales, bOpts) : '';
      if (!card) return '';
      if (!menu) return '<div class="fdr-gnq">' + card + '</div>';
      var open = sectionOpen('gnq');
      return '<div class="ph-section">' +
        sectionHead('Chiffre d’affaires par génériqueur', 'génériques et biosimilaires à part, chez Biogaran, Zentiva, EG…', 'gnq', open) +
        (open ? card : '') +
      '</div>';
    })();

    // Brief du jour (v2-brief-officine.js) : rempli après coup, sans re-rendre la fiche.
    // Posé APRÈS les chiffres (demande de Will, 22/09/2026) : une ligne de résumé qui ouvre la fenêtre.
    var briefOff = V2.briefOfficine ? '<div class="v2-card pha-card" id="brief-off" data-pid="' + esc(pid) + '"><div class="pha-sub" style="padding:12px 18px">Infos du jour en préparation…</div></div>' : '';
    // Vue « À montrer au pharmacien » (liste blanche en CSS, voir .pha-wrap[data-vue]) : son nom, son adresse,
    // son titulaire, son groupement d'achat et les rubriques sans leurs éléments internes.
    var vue = menu ? L1.vue : viArrivee(pid);   // 29/10/2026 : la vue retenue par l'appareil (par défaut : pharmacien) ; 22/11 : au téléphone, Intégral à l'arrivée (viArrivee)
    // 20/11/2026 — fiche « Le rendez-vous » : une colonne, chapitres 1-5 communs aux deux vues, chapitre 6 interne (vi-int). Rien n'est ajouté au rendu : la bascule ne fait que cacher / montrer.
    var apercu = fdrPage({
      pid: pid, pidSafe: pidSafe, pharma: pharma, nom: nameOf(pid, pharma.name), badges: ficheBadge + repriseBadge, comms: comms, loc: loc, lieu: V2.officineSous('', villeV, cpV), titLisible: titLisible(titulaire || dirigeantsDe(oi)),
      grp: (pharma.groupement && pharma.groupement !== '—') ? canonG(pharma.groupement) : '', titulaire: titulaire || dirigeantsDe(oi),
      tel: tel, mail: mail, adresse: adresse, voitVentes: voitVentes, A: A, S: S, marge: marge, nbRefs: nbRefs,
      proposer: proposerFdr, nePlus: analyseNePlus(pid), generiqueurs: generiqueurSec,
      decrochage: (voitVentes && !isOpso() && V2.decrochageUI) ? V2.decrochageUI.bandeau(pid) : '',
      kvHtml: kvHtml, kvPh: kvPh, fe: fe, infos: infos, notes: notes, briefOff: briefOff, listing: listing,
      reserve: '<div class="v2-card pha-card"><div class="pha-sub" style="padding:16px 18px">Les chiffres de vente de cette officine sont réservés à son commercial' + (pharma.comms && pharma.comms.length ? ' (' + esc(pharma.comms.join(', ')) + ')' : '') + '.</div></div>'
    });
    if (!voitVentes) { listing = ''; generiqueurSec = ''; }
    // 02/10/2026 — l'onglet « Audit marge » est retiré (décision de Will) : plus d'onglets, la fiche n'a que l'analyse.
    var tabs = '';
    // Bouton « Aujourd'hui · N » : seule commande de la ligne, calée à droite.
    if (briefOff && !fdr) tabs = '<div class="ph-fiche-line">' + tabs + '<span class="bo-spacer"></span>' + V2.briefOfficine.bouton() + '</div>';   // fdr : une seule entrée, la carte du chapitre 6

    var fiArr = fi && !fdr ? fiArrivee(pid) : false;
    root.innerHTML = V2.topbar({ back: true, backTo: 'pharma', backLabel: 'Officines' }) +
      '<div class="v2-wrap ph-detail pha-wrap' + (fdr ? ' fdr-on' : (fi ? ' fi-m1 fi-m1-lien' + (fiArr ? ' fi-ent' : '') : '')) + '" data-vue="' + vue + '" style="--accent:var(--pil-opp)' + (fiArr && fiDecal ? ';--fi-off:' + fiDecal + 'ms' : '') + '">' +
        (fdr ? '' : viBandeau() + viRetour() + tabs +
        viW(voitVentes && !isOpso() && V2.decrochageUI ? V2.decrochageUI.bandeau(pid) : '', 'vi-int')) +   // 28/10/2026 — bandeau si l'officine est « à rappeler » (fdr : dans le chapitre 6)
        '<div id="phft-c-apercu">' + apercu + '</div>' +
      '</div>';
    document.body.classList.toggle('l8-vp', vue === 'pharmacien' && VI_FORME === 'ecran');   // 29/10 : seule la v3 cache aussi la barre de l'application
    if (V2.profil) V2.profil.hydrate();
    if (V2.notes) V2.notes.hydrate();
    if (V2.rdvPrepa) V2.rdvPrepa.hydrate();
    if (briefOff) V2.briefOfficine.hydrate(pid, pharmaSalesAll(pid), { ville: villeV, cp: cpV, nom: nameOf(pid, pharma.name), cip: pharma.code ? String(pharma.code) : '' });   // 25/11/2026 : nom et CIP en tête de la feuille imprimée
    if (!menu) V2.pharmaFiche.apres(pid);
    if (!menu) phaTel();
    if (fi && !fdr) { fiVeille(root); if (fiArr) fiJoue(root); }
    if (fdr) fdrInit(root);
  }

  // 26/10/2026 — v2 « Tout dans la carte » : ligne « ‹ Précédente · 3 sur 47 · Suivante › » + champ « Autre officine… » au-dessus de la carte bleue.
  // Ordre = celui de la liste « Mes officines » d'où l'on vient (V2._ordreMesOff, posé par renderList) ; sinon l'ordre de « Mes officines » (CA décroissant).
  // L'ordre n'est valable que si la fiche a été ouverte DEPUIS la liste (clic sur une ligne) ou par Précédente / Suivante : V2._navPid = l'officine visée.
  // Ouverte autrement (⌘K, lien direct) : pas de compteur trompeur, la ligne Précédente / Suivante est masquée.
  function phaOrdre(pid) { var o = V2._ordreFiche; return (o && String(V2._navPid) === String(pid) && o.indexOf(String(pid)) >= 0) ? o : null; }
  // 03/12/2026 — Will : « bouton droite à gauche pour aller d'une pharma à une autre ». La ligne « ‹ Précédente · n sur N · Suivante › »
  // vivait en bas du volet de gauche, en vue Intégral seulement et jamais au téléphone : deux flèches dans la tête de la fiche, dans les deux vues,
  // ordinateur et téléphone. Ordre : celui de la liste d'où l'on vient (phaOrdre) ; sinon celui de « Mes officines » s'il la contient ;
  // sinon ses officines par nom. Rien à parcourir (direction ouvrant une fiche par la recherche) : pas de flèches.
  function fdrOrdre(pid) {
    var id = String(pid), o = phaOrdre(pid);
    if (o) return o;
    if (V2._ordreMesOff && V2._ordreMesOff.indexOf(id) >= 0) return V2._ordreMesOff.slice();
    if (!V2.estMonOfficine) return null;
    var mes = (V2.pharmacies || []).filter(function (p) { return V2.estMonOfficine(p); });
    if (!mes.some(function (p) { return String(p.id) === id; })) return null;
    return mes.sort(function (a, b) { return String(nameOf(a.id, a.name)).localeCompare(String(nameOf(b.id, b.name)), 'fr'); }).map(function (p) { return String(p.id); });
  }
  // 03/12/2026 — v5 (décision du directeur) : aucun nom d'une autre officine ne s'affiche avant un clic : plus d'infobulle (title) au survol des flèches
  function fdrFleches(pid) {
    var o = fdrOrdre(pid); if (!o || o.length < 2) return '';
    var i = o.indexOf(String(pid)), n = o.length;
    var nom = function (j) { var p = (V2.pharmacies || []).find(function (x) { return String(x.id) === o[j]; }); return p ? nameOf(p.id, p.name) : ''; };
    var b = function (j, dir, ic, lib) {
      var ok = j >= 0 && j < n;
      return '<button type="button" class="fdr-fl"' + (ok ? ' onclick="V2.pharmaNav.fleche(' + dir + ')" aria-label="' + esc(lib + ' : ' + nom(j)) + '"' : ' disabled aria-label="' + lib + '"') + '>' +
        '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="' + ic + '"/></svg></button>';
    };
    return '<div class="fdr-fls" role="group" aria-label="Passer à une autre officine">' + b(i - 1, -1, 'm15 18-6-6 6-6', 'Officine précédente') +
      '<span class="fdr-fl-n mono">' + V2.fmtNum(i + 1) + '/' + V2.fmtNum(n) + '</span>' + b(i + 1, 1, 'm9 18 6-6-6-6', 'Officine suivante') + '</div>';
  }
  function phaNavHtml(pid) {
    var o = phaOrdre(pid), i = o ? o.indexOf(String(pid)) : -1, n = o ? o.length : 0;
    var dis = function (ok) { return ok ? '' : ' disabled aria-disabled="true"'; };
    var cible = function (j, geste) { return j >= 0 && j < n ? "V2.pharmaNav.va('" + esc(o[j]) + "',0,'" + geste + "')" : ''; };
    return '<div class="v2-card pha-nav" id="pha-nav">' +
      (o ? '<div class="pha-nav-l">' +
        '<button type="button" class="pha-btn pha-nav-b"' + dis(i > 0) + ' onclick="' + cible(i - 1, 'fiche-precedente') + '">‹ Précédente</button>' +
        '<span class="pha-nav-n mono" aria-live="polite">' + (i >= 0 ? V2.fmtNum(i + 1) + ' sur ' + V2.fmtNum(n) : '') + '</span>' +
        '<button type="button" class="pha-btn pha-nav-b"' + dis(i >= 0 && i < n - 1) + ' onclick="' + cible(i + 1, 'fiche-suivante') + '">Suivante ›</button>' +
      '</div>' : '') +
      '<label class="v2-champ pha-nav-champ">' + ICO('search', 20, 2) +
        '<input id="pha-autre" type="text" placeholder="Autre officine…" aria-label="Aller à une autre officine : nom, ville ou code postal" autocomplete="off" oninput="V2.pharmaNav.chercher(this.value)" onkeydown="if(event.key===\'Enter\'){V2.pharmaNav.premier();}"></label>' +
      '<div class="pha-nav-res" id="pha-autre-res"></div>' +
    '</div>';
  }
  V2.pharmaNav = {
    // ouvre une fiche ; depuis une ligne de la liste (liste=1) on fige l'ordre de la liste telle qu'affichée à cet instant
    // 27/10/2026 — geste = Précédente / Suivante / « Autre officine… », compté à chaque appui (mesure avant/après du 09/11, choix de Will)
    va: function (id, liste, geste) {
      if (geste && V2.mesurer) V2.mesurer(geste, true);
      if (liste) V2._ordreFiche = (V2._ordreMesOff || []).slice();
      V2._navPid = String(id);
      V2.go('pharma', String(id));
    },
    chercher: function (v) {
      var z = document.getElementById('pha-autre-res'); if (!z) return;
      var q = String(v || '').trim().toLowerCase(), cur = V2.route && V2.route.param ? String(V2.route.param) : '';
      if (q.length < 2) { z.innerHTML = ''; return; }
      var r = [];
      (V2.pharmacies || []).some(function (p) { if (String(p.id) !== cur && correspond(p, q)) r.push(p); return r.length >= 6; });
      z.innerHTML = r.length ? r.map(function (p) {
        return '<button type="button" class="pha-btn pha-nav-r" onclick="V2.pharmaNav.va(\'' + esc(String(p.id)) + '\',0,\'fiche-autre\')"><b>' + esc(nameOf(p.id, p.name)) + '</b><span>' + esc([cpDe(p), p.ville || ''].filter(Boolean).join(' ')) + '</span></button>';
      }).join('') : '<div class="pha-nav-vide">Aucune officine trouvée.</div>';
    },
    fleche: function (dir) {
      var cur = V2.route && V2.route.param ? String(V2.route.param) : '', o = fdrOrdre(cur); if (!o) return;
      var j = o.indexOf(cur) + (dir < 0 ? -1 : 1); if (j < 0 || j >= o.length) return;
      V2._ordreFiche = o;
      this.va(o[j], 0, dir < 0 ? 'fiche-precedente' : 'fiche-suivante');
      try { window.scrollTo(0, 0); } catch (e) {}
    },
    premier: function () { var b = document.querySelector('#pha-autre-res .pha-nav-r'); if (b) b.click(); },
    noter: function () {
      var dn = document.querySelector('.fdr-nt .pha-m5-det'); if (dn && !dn.open) { dn.open = true; V2.pharmaM5Ouvert('fdr-notes', true); }   // 20/11/2026 — fiche « Le rendez-vous » : le volet des notes s'ouvre d'abord
      var ta = document.querySelector('.pha-notes .v2-notes-box[data-st] .v2-notes-add .v2-notes-ta'); if (!ta) return;
      var b = ta.closest('.v2-notes-box') || ta;
      b.scrollIntoView({ behavior: 'smooth', block: 'center' });
      try { ta.focus({ preventScroll: true }); } catch (e) { ta.focus(); }
    }
  };

  // 19/10/2026 — fiche au téléphone (sous 900 px elle passe sur une colonne, ≈ 13 écrans) : un sommaire collé
  // en haut de l'écran pour sauter d'un bloc à l'autre. Rien n'est retiré de la page. Caché sur ordinateur (CSS).
  // Version « le sommaire » choisie par Will le 19/10/2026 parmi trois (sommaire · chiffres d'abord · trois onglets).
  // 30/10/2026 — fiche « plus clair » (hors OPSO) : UNE phrase calculée (rien d'interne : ni notre marge, ni moyenne, ni place), capsules à compteurs, mouvement d'arrivée.
  var fiN = { r: 0, g: 0, grp: '' }, fiVuLe = { pid: null, t0: 0, t: 0 }, fiDecal = 0, fiObs = null;
  function fiPhrase(A, nProp, voit, ville, grp) {
    var prop = '', t;   // 06/11/2026 : « · N produits à proposer » retiré (le nombre ne s'écrit plus que sur son bouton, bloc fbBloc) ; nProp n'est plus lu
    if (!voit) t = ville ? 'Officine de ' + ville + (grp ? ', groupement ' + grp : '') : '';
    else if (A.last && A.last.ca > 0) t = cap(A.last.label) + ' ' + A.last.year + ' : ' + V2.fmtEur(A.last.ca) + (A.evoM != null && A.prev ? ', ' + (A.evoM > 0 ? '+' : '') + A.evoM + ' % sur ' + A.prev.label : '');
    else t = A.caTot > 0 && A.last ? 'Pas de commande en ' + A.last.label + ' ' + A.last.year : 'Pas encore de commande reçue';
    var ph = [t, prop].filter(Boolean).join(' · ');
    return ph.length > 110 ? t.slice(0, 110) : ph;
  }
  // l'arrivée ne joue qu'une fois par ouverture de fiche (ni à la bascule de vue, ni à un nouveau dessin) ; un dessin qui suit de moins d'une seconde reprend l'arrivée là où elle en est
  function fiArrivee(pid) {
    if (!(V2.pharmacies || []).length || (V2.ventesProgres && V2.ventesProgres.total && V2.ventesProgres.n < V2.ventesProgres.total)) return false;
    var n = Date.now(), autre = String(fiVuLe.pid) !== String(pid) || n - fiVuLe.t > 8000;
    fiDecal = 0;
    if (autre) fiVuLe = { pid: pid, t0: n, t: n };
    else { fiVuLe.t = n; if (n - fiVuLe.t0 >= 900) return false; fiDecal = -(n - fiVuLe.t0); }
    return true;
  }
  function fiJoue(root) {
    var w = root.querySelector('.pha-wrap'); if (!w) return;
    var k = 0; [].slice.call(w.querySelectorAll('.pha-main > *, .pha-main > .vi-ct > *')).forEach(function (e) { if (k < 6 && e.offsetHeight > 0 && !e.classList.contains('fi-caps')) { e.setAttribute('data-fi', ''); e.style.setProperty('--i', k++); } });
    var mo = V2.motion;
    if (mo && mo.countUp) [].slice.call(w.querySelectorAll('.pha-kval,.pha-prop-n,.fi-cnt')).forEach(function (e) { if (!e.children.length && e.offsetHeight > 0) mo.countUp(e); });
    setTimeout(function () { w.classList.remove('fi-ent'); }, Math.max(60, 900 + fiDecal));
  }
  // la scène du repos (la lueur du bleu) s'arrête hors de l'écran et quand l'onglet est caché
  function fiVeille(root) {
    var h = root.querySelector('.fi-hd'); if (!h || !window.IntersectionObserver) return;
    if (fiObs) fiObs.disconnect();
    fiObs = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('fi-hors', !e.isIntersecting); }); });
    fiObs.observe(h);
  }
  document.addEventListener('visibilitychange', function () { var h = document.querySelector('.fi-hd'); if (h) h.classList.toggle('fi-pause', document.hidden); });
  // blocs du sommaire : en fiche « plus clair », « À proposer » devient une entrée par liste, avec son compteur (jamais de somme : les deux listes se chevauchent)
  function fiBlocs() {
    var l = [];
    PHA_TEL_BLOCS.forEach(function (b) {
      if (b[1] === '#pha-proposer') {
        // 06/11/2026 : plus de capsules « Le réseau N » / « <groupe> N » (les nombres vivent sur les boutons du bloc fbBloc)
      } else if (b[1] === '.pha-kpis') { l.push(['Ses chiffres', b[1]], ['Courbe du CA', '.pha-chart']); }
      else l.push(b);
    });
    return l;
  }
  // Libellés des boutons du sommaire : un verbe, jamais de sigle ; en vue pharmacien on s'adresse à lui (« vos »). Deux versions, la bonne se montre par vi-int / vi-ph.
  var PHA_LIB = {
    'Ses chiffres': ['Voir ses chiffres', 'Voir vos chiffres'],
    'Courbe du CA': ['Voir la courbe des ventes', 'Voir la courbe de vos ventes'],
    'Catégories': ['Voir les catégories', 'Voir vos catégories'],
    'Ne commande plus': ['Voir ce qu’elle ne commande plus', 'Voir ce que vous ne commandez plus'],
    'Chiffres': ['Voir les chiffres', 'Voir vos chiffres'],
    'Listes': ['Voir les listes', 'Voir les listes'],
    'Notes & RDV': ['Voir les notes et rendez-vous', 'Voir les notes et rendez-vous'],
    'Infos': ['Voir les infos', 'Voir les infos'],
    'À proposer': ['Voir ce qu’on peut lui proposer', 'Voir ce que nous vous proposons']
  };
  // 11/11/2026 — texte commun aux deux vues : « ses… » côté Intégral, « vos… » côté pharmacien (les deux versions sont posées, la bonne se montre par vi-int / vi-ph).
  function vv(i, p) { return i === p ? i : '<span class="vi-int">' + i + '</span><span class="vi-ph">' + p + '</span>'; }
  function phaLib(nom) {
    var l = PHA_LIB[nom]; if (!l) return esc(nom);
    return l[0] === l[1] ? esc(l[0]) : '<span class="vi-int">' + esc(l[0]) + '</span><span class="vi-ph">' + esc(l[1]) + '</span>';
  }
  var PHA_TEL_BLOCS = [['Listes', '.pha-lists'], ['Notes & RDV', '.pha-notes'], ['Infos', '.pha-infos'], ['À proposer', '#pha-proposer'],
    ['Chiffres', '.pha-kpis'], ['Catégories', '.pha-parts'], ['Ne commande plus', '.pha-np']];
  // Hauteur de la barre du haut qui RESTE à l'écran en défilant : 0 tant qu'elle défile avec la page
  // (`.v2-top{position:relative}` posé par v2-app.js), sa hauteur si elle redevient collée.
  function phaTelHaut() {
    var t = document.querySelector('.v2-top'); if (!t) return 0;
    var p = getComputedStyle(t).position; return (p === 'sticky' || p === 'fixed') ? t.offsetHeight : 0;
  }
  function phaTel() {
    var pha = document.querySelector('#phft-c-apercu > .pha'), id = pha && (pha.querySelector('.pha-id') || document.querySelector('#phft-c-apercu > .pha-id'));
    if (!pha || !id) return;
    var nav = document.createElement('nav'), fiOn = !!document.querySelector('.fi-m1');
    nav.className = 'pha-som'; nav.setAttribute('aria-label', 'Aller à');
    var cnt = function (b) { return b[2] ? ' <span class="fi-cnt">' + V2.fmtNum(b[2]) + '</span>' : ''; };
    var blocs = (fiOn ? fiBlocs() : PHA_TEL_BLOCS).filter(function (b) { return viChercher(pha, b[1]); });
    nav.innerHTML = blocs.map(function (b) {
      return '<button type="button" class="pha-som-b" data-cible="' + b[1] + '">' + phaLib(b[0]) + cnt(b) + '</button>';
    }).join('');
    // capsules de l'en-tête (ordinateur) : mêmes entrées, mêmes compteurs ; les rubriques de la colonne de gauche passent en dernier
    var caps = document.querySelector('.fi-caps');
    if (caps) {
      var cote = function (b) { return /^\.pha-(lists|notes|infos)$/.test(b[1]) ? 1 : 0; };
      caps.innerHTML = blocs.slice().sort(function (a, b) { return cote(a) - cote(b); }).map(function (b) {
        var vi = /^\.pha-(lists|notes|infos)$/.test(b[1]) ? ' vi-int' : '';
        return '<button type="button" class="fi-cap' + vi + '" data-cible="' + b[1] + '">' + phaLib(b[0]) + cnt(b) + '</button>';
      }).join('');
    }
    id.parentNode.insertBefore(nav, id.nextSibling);
    nav.style.setProperty('--pha-som-top', phaTelHaut() + 'px');
    if (nav.offsetParent) {   // les puces suivent l'ordre réel de la page
      var y = function (b) { var c = viChercher(pha, b.getAttribute('data-cible')); return c ? c.getBoundingClientRect().top : 0; };
      Array.prototype.slice.call(nav.children).sort(function (a, b) { return y(a) - y(b); }).forEach(function (b) { nav.appendChild(b); });
      phaTelSuivre();
    }
    if (V2._phaTelEcoute) return;
    V2._phaTelEcoute = true;
    document.addEventListener('click', function (e) {
      var cp = e.target.closest && e.target.closest('.fi-cap');   // capsule de l'en-tête (ordinateur) : on amène le bloc sous la barre du haut
      if (cp) { var cc = viChercher(document.getElementById('phft-c-apercu'), cp.getAttribute('data-cible')); if (cc) window.scrollTo({ top: cc.getBoundingClientRect().top + window.scrollY - 16 - phaTelHaut(), behavior: 'smooth' }); return; }
      var b = e.target.closest && e.target.closest('.pha-som-b'); if (!b) return;
      var p = b.closest('.pha') || document.getElementById('phft-c-apercu'), n = b.parentNode;
      var c = viChercher(p, b.getAttribute('data-cible')); if (!c) return;
      // la barre du haut part quand on descend et revient quand on remonte (v2-app.js) : on vise sa place APRÈS le saut
      var y = c.getBoundingClientRect().top + window.scrollY - n.offsetHeight - 16, h = phaTelHaut();
      window.scrollTo({ top: (y - h > window.scrollY && y - h > 80) ? y : y - h, behavior: 'smooth' });
    });
    var att = 0;
    window.addEventListener('scroll', function () { if (!att) att = requestAnimationFrame(function () { att = 0; phaTelSuivre(); }); }, { passive: true });
  }
  // La puce de la rubrique sous les yeux s'allume, et vient se placer dans le sommaire.
  function phaTelSuivre() {
    var nav = document.querySelector('.pha-som'); if (!nav || !nav.offsetParent) return;
    var lim = nav.getBoundingClientRect().bottom + 24, cur = null;   // 24 : le saut pose le bloc 16 px sous le sommaire
    Array.prototype.forEach.call(nav.children, function (b) {
      var c = viChercher(document, '.pha ' + b.getAttribute('data-cible'));
      if (c && c.getBoundingClientRect().top <= lim) cur = b;
    });
    Array.prototype.forEach.call(nav.children, function (b) {
      var on = b === cur;
      if ((b.getAttribute('aria-current') === 'true') === on) return;
      b.setAttribute('aria-current', String(on));
      if (on) nav.scrollTo({ left: b.offsetLeft - 14, behavior: 'smooth' });
    });
  }

  // Changer le groupement d'une pharmacie depuis sa fiche (correction persistée + appliquée).
  V2.setPharmaGroupement = function (pid, el) {
    var v = el && el.value;
    if (v === '__add__') {
      v = (window.prompt('Nom du groupement :', '') || '').trim();
      if (!v) { V2.render(); return; }   // annulation → on restaure l'affichage réel du select
    }
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    if (pharma) pharma.groupement = v || '';
    if (V2.profil && V2.profil.saveOverride) V2.profil.saveOverride(pid, { groupement: v || '' });
    if (V2.toast) V2.toast(v ? 'Groupement : ' + v : 'Groupement retiré');
    V2.render();
  };

  // ── Barre d'action collante (pattern .v2-cartbar maison) ──────────
  // Apparaît dès qu'un produit est coché : le CTA Prépa RDV reste atteignable
  // au pouce après scroll, sans dupliquer la logique (réutilise pharmaPrepaPreview).
  function pharmaCartbar() {
    return '<div class="v2-cartbar" id="ph-cartbar">' +
      '<div class="v2-cartbar-in">' +
        '<span class="v2-cartbar-badge mono" id="ph-cartbar-n">0</span>' +
        '<span class="v2-cartbar-lbl" id="ph-cartbar-lbl">produit retenu</span>' +
        '<button class="v2-btn v2-btn-primary v2-cartbar-go" id="ph-cartbar-go">' +
          ICO('download', 16) + 'Préparer le RDV</button>' +
      '</div></div>';
  }
  // Affiche/masque la barre + synchronise compteur et action (sans re-render).
  function refreshCartbar() {
    var bar = document.getElementById('ph-cartbar');
    if (!bar) return;
    var n = selCips ? selCips.size : 0;
    var grp = (String(selPid).indexOf('GRP:') === 0);
    if (n > 0) {
      var nEl = document.getElementById('ph-cartbar-n');
      var lEl = document.getElementById('ph-cartbar-lbl');
      var gEl = document.getElementById('ph-cartbar-go');
      if (nEl) nEl.textContent = n;
      if (lEl) lEl.textContent = 'produit' + (n > 1 ? 's' : '') + ' retenu' + (n > 1 ? 's' : '');
      if (gEl) {
        gEl.innerHTML = ICO('download', 16) + 'Liste d\'achats';
        gEl.onclick = function () {
          var pid = String(selPid);
          if (pid.indexOf('GRP:') === 0) { V2.grpDownloadPdf(encodeURIComponent(pid.slice(4)).replace(/'/g, '%27')); }
          else if (pid.indexOf('LST:') === 0) { V2.listDownloadPdf(pid.slice(4)); }   // liste perso → bon PDF (avant : « Pharmacie introuvable »)
          else { V2.pharmaListPdf(pid); }
        };
      }
      bar.classList.add('show');
    } else {
      bar.classList.remove('show');
    }
  }

  // ── Handlers exposés ───────────────────────────────────────────
  // Met à jour le libellé du bouton PDF sans re-render (préserve le scroll)
  function refreshPdfBtn() {
    var b = document.getElementById('v2-opp-pdf');
    if (!b) return;
    var n = selCips ? selCips.size : 0;
    var grp = (String(selPid).indexOf('GRP:') === 0);
    // Fiche officine (master-détail) : bouton libellé « Liste d'achats », compteur séparé.
    if (b.classList.contains('phf-pdf')) {
      b.innerHTML = ICO('download', 16) + 'Liste d\'achats (PDF)';
      var sc = document.getElementById('phf-selcount');
      if (sc) { var bb = sc.querySelector('b'); if (bb) bb.textContent = n; }
      return;
    }
    b.innerHTML = ICO('download', 17) + (n
      ? (grp ? 'Liste · ' : 'Prépa RDV · ') + n + ' produit' + (n > 1 ? 's' : '')
      : (grp ? 'Liste d\'achats (PDF)' : 'Préparer le RDV (PDF)'));
  }

  // Coche / décoche un produit (toggle ciblé, pas de re-render).
  // Le ✓ sert au PDF RDV immédiat et à la barre « Prépa RDV » (plus de panier de fiche depuis le 02/10/2026).
  V2.pharmaToggleSel = function (btn) {
    if (!selCips) selCips = new Set();
    var cip = btn.getAttribute('data-cip');
    if (selCips.has(cip)) {
      selCips.delete(cip);
      btn.classList.remove('on');
      btn.innerHTML = ICO('plus', 15);
    } else {
      selCips.add(cip);
      btn.classList.add('on');
      btn.innerHTML = ICO('check', 15);
      V2.toast('Retenu pour le rendez-vous');
    }
    // Surlignage de la ligne (fiche officine master-détail)
    var tr = btn.closest && btn.closest('tr.phf-picked, tr[data-cip]');
    if (tr) tr.classList.toggle('phf-picked', selCips.has(cip));
    refreshPdfBtn();
    refreshCartbar();
  };

  // Replie / déplie une section secondaire (Top 5, Best-sellers IP) sans perdre le scroll.
  // Motion : mémorise la section qui vient de S'OUVRIR pour la révéler en douceur
  // après le re-render (le contenu replié n'existe dans le DOM qu'une fois ouvert).
  var _justOpenedSection = null;
  V2.pharmaToggleSection = function (key) {
    var cur = (key in sectionCollapsed) ? sectionCollapsed[key] : true;
    sectionCollapsed[key] = !cur;
    _justOpenedSection = (!sectionCollapsed[key]) ? key : null; // ouverte → à révéler
    var y = window.scrollY || window.pageYOffset || 0;
    V2.render();
    try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); }
  };

  V2.pharmaToggleCat = function (key) {
    var idx = -1;
    for (var i = 0; i < CATS.length; i++) { if (CATS[i].key === key) { idx = i; break; } }
    var cur = (key in collapsed) ? collapsed[key] : (idx !== 0);
    collapsed[key] = !cur;
    var y = window.scrollY || window.pageYOffset || 0; // préserve la position de lecture
    V2.render();
    try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); }
  };

  // ── Handler filtre OPSO (segment clientes / prospects) ──
  V2.pharmaOpsoFilter = function (val) {
    opsoFilter = val;
    V2.render();
  };
  V2.pharmaSecteurTab = function (v) { secteurTab = v || 'clients'; voirArchives = false; V2.render(); };
  // 19/10/2026 — « Voir les 50 suivantes » (liste des officines au téléphone) : 50 lignes de plus, la liste est redessinée, la position à l'écran ne bouge pas.
  // 20/11/2026 — gestes du tableau Officines : chacun ne redessine que filtres + en-tête + liste (jamais la recherche).
  var oflMaj = null;
  // 26/11/2026 — TÉLÉPHONE, planche « 11 choix », sujet 1, version 1 « Filtres repliés » (choix de Will). La feuille du bas (fbPose : celle de la fiche et du
  // « Menu », validée le 22/11) porte Commercial, Tournée, À rappeler, Tri et Excel : les MÊMES commandes, avec leurs fonctions d'avant (V2.pharmaSetComm,
  // V2.oflTourn, V2.oflRap, V2.oflTri, V2.pharmaClientsXlsx) et le même état (ofl, V2.commFilter). oflfCorps est posé par renderList, au téléphone seulement.
  var oflfCorps = null;
  V2.oflFeuille = function (el) {
    if (!oflfCorps) return;
    fbPose({ t: 'Filtres', s: secteurTab === 'prospects' ? 'Mes prospects' : 'Mes clients', ic: 'filtres', h: '<div class="oflf" id="oflf">' + oflfCorps() + '</div>' }, el);
    // on quitte l'écran feuille ouverte (retour du navigateur) : elle ne reste pas posée sur l'écran suivant
    var partir = function () { window.removeEventListener('hashchange', partir); if (document.getElementById('oflf')) fbFerme(true); };
    window.addEventListener('hashchange', partir);
  };
  // Après chaque geste (ou un nouveau dessin de la liste) : la feuille ouverte reprend l'état des commandes et le compte « Voir les N officines ».
  function oflfMaj() {
    var z = document.getElementById('oflf'); if (!z) return;
    if (!oflfCorps) { fbFerme(true); return; }
    var a = document.activeElement, i = a && a.tagName === 'BUTTON' ? [].indexOf.call(z.querySelectorAll('button'), a) : -1;
    z.innerHTML = oflfCorps();
    var b = i >= 0 ? z.querySelectorAll('button')[i] : null;
    if (b) { try { b.focus({ preventScroll: true }); } catch (e) {} }   // « À rappeler » garde le curseur ; les menus, eux, gardent leur comportement d'avant
    fbOp = document.getElementById('oflf-b') || fbOp;   // le bouton « Filtres » vient d'être redessiné : c'est le nouveau qui reprend le curseur à la fermeture
  }
  V2.oflTourn = function (code) { ofl.tourn = code || ''; if (oflMaj) oflMaj(); };
  V2.oflRap = function () { ofl.rap = !ofl.rap; if (oflMaj) oflMaj(); };
  // 26/11/2026 — la phrase de l'accueil (« N officines à rappeler », v2-accueil-cinq.js) ouvre Mes officines, onglet Clients, filtre « À rappeler » allumé.
  V2.oflOuvrirRap = function () {
    secteurTab = 'clients'; ofl.tourn = ''; searchQuery = '';
    if (!oflVuePh()) ofl.rap = true;
    V2.go('pharma', 'officines');
    if (oflVuePh() && V2.tiroir) setTimeout(function () { V2.tiroir.ouvrir(); var t = document.getElementById('tir-rap-t'); if (t && t.scrollIntoView) t.scrollIntoView({ block: 'start' }); }, 450);   // 03/12/2026 — v5 : « À rappeler » est dans le tiroir
  };
  V2.oflTri = function (k) { if (!k) { ofl.tri = 'ca'; ofl.sens = -1; } else { ofl.tri = k; ofl.sens = OFL_TRIS[k][1]; } if (oflMaj) oflMaj(); };
  // 26/11/2026 (Will, planche ordinateur B5) : une seule bascule pour la liste et la fiche (même préférence). En vue pharmacien, un tri sur « notre marge » est abandonné (l'ordre la dirait).
  V2.oflVue = function (v) {
    viCourante = (v === 'integral') ? 'integral' : 'pharmacien';
    try { window.localStorage.setItem(VI_CLE, viCourante); } catch (e) {}
    if (ofl.tri === 'nm' || ofl.tri === 'rap') { ofl.tri = 'ca'; ofl.sens = -1; }
    if (oflMaj) oflMaj();
  };
  V2.oflTrier = function (k) { if (!OFL_TRIS[k]) return; if (ofl.tri === k) ofl.sens = -ofl.sens; else { ofl.tri = k; ofl.sens = OFL_TRIS[k][1]; } if (oflMaj) oflMaj(); };
  V2.oflRaz = function () { ofl.tourn = ''; ofl.rap = false; searchQuery = ''; var i = document.getElementById('v2-pharma-search'); if (i) i.value = ''; if (oflMaj) oflMaj(); };
  V2.pharmaOfPlus = function () { ofVues += OF_PAR; if (ofRedessine) ofRedessine(); };
  V2.pharmaVoirArchives = function (on) { voirArchives = !!on; V2.render(); };
  V2.promoteToClient = function (pid) {
    if (!V2.user) { if (V2.toast) V2.toast('Connecte-toi pour passer un prospect en client'); return; }
    V2.promoted = V2.promoted || {};
    V2.promoted[String(pid)] = true;
    if (V2.profil && V2.profil.saveOverride) V2.profil.saveOverride(pid, { promu: true });
    if (V2.toast) V2.toast('Passé en client ✓ — visible dans vos Clients');
    V2.render();
  };
  V2.pharmaSetComm = function (val) {
    ofl.moi = val === '__moi__';   // 23/11/2026 — « Mon secteur » laisse le filtre commun vide (Pilotage inchangé) : voir ofNoms()
    V2.commFilter = ofl.moi ? '' : (val || '');
    V2.render();
    var sel = document.getElementById('v2-pharma-comm'); if (sel) sel.focus();
  };

  function buildPrepaHtml(pid) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    if (!pharma) return null;
    var sales = pharmaSales(pid);
    var ca = V2.sumCA(sales), marge = margeNettePharma(sales);
    var nbRefs = new Set(sales.map(function (s) { return String(s.artCode || ''); }).filter(function (c) { return c.length >= 7; })).size;
    var opps = buildOpportunities(pid);
    var totalOpp = opps.reduce(function (s, o) { return s + o.oppCount; }, 0);
    var today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

    function esc(s) { return V2.esc(s); }

    // Si Will a coché des produits (bouton +) → le PDF ne contient QUE sa sélection.
    // Sinon → top marché par catégorie (15 max), comportement par défaut.
    var useSel = !!(selCips && selCips.size && String(selPid) === String(pid));
    var sections;
    if (useSel) {
      // PDF construit DIRECTEMENT depuis la sélection cochée (même liste que la fiche :
      // produits que la référence prend et qu'elle n'a pas), groupée par familles.
      var bIdxP = benchIndex(), buckP = {};
      CATS.forEach(function (c) { buckP[c.key] = []; });
      selCips.forEach(function (cip) {
        var b = bIdxP.get(String(cip)); if (!b) return;
        var cat = classify(b, cip); if (!cat || !buckP[cat]) return;
        var bp = V2.bestPrice(b, pid);
        buckP[cat].push({ cip: String(cip), designation: b.designation || '', prix_ip: bp.ip, marketQte: rotationYear(cip) || 0 });
      });
      sections = CATS.map(function (c) {
        var rows = buckP[c.key].sort(function (a, b) { return (b.marketQte || 0) - (a.marketQte || 0); });
        return { cat: c, rows: rows, oppCount: rows.length, totalQte: rows.reduce(function (s, r) { return s + (r.marketQte || 0); }, 0) };
      }).filter(function (o) { return o.rows.length; });
    } else {
      sections = opps.map(function (o) {
        return { cat: o.cat, rows: o.rows.slice(0, 15), oppCount: o.oppCount, totalQte: o.totalQte };
      }).filter(function (o) { return o.rows.length; });
    }

    var catSections = sections.map(function (o) {
      var rows = o.rows.map(function (r, i) {
        return '<tr>' +
          '<td style="padding:4px 6px;text-align:center;color:#9AA1B2;font-size:9px">' + (i + 1) + '</td>' +
          '<td style="padding:4px 6px;font-size:12px;font-weight:600;color:#10131C">' + esc((r.designation || '').slice(0, 52)) + '</td>' +
          '<td style="padding:4px 6px;font-family:monospace;font-size:9px;color:#737A8C">' + esc(r.cip) + '</td>' +
          '<td style="padding:4px 6px;text-align:right;font-family:monospace;font-size:12px;font-weight:700;color:#0050E6">' + (r.prix_ip ? r.prix_ip.toFixed(2) + ' €' : '—') + '</td>' +
          '<td style="padding:4px 6px;text-align:right;font-family:monospace;font-size:12px;font-weight:700;color:#1E9E6A">' + V2.fmtNum(r.marketQte) + '</td>' +
          '</tr>';
      }).join('');
      return '<div style="margin-bottom:13px;page-break-inside:avoid">' +
        '<div style="display:flex;align-items:center;gap:9px;padding:7px 11px;background:linear-gradient(90deg,' + o.cat.color + '22,transparent);border-left:4px solid ' + o.cat.color + ';border-radius:5px;margin-bottom:5px">' +
          '<div style="font-size:12px;font-weight:800;color:#10131C">' + esc(o.cat.label) + '</div>' +
          '<div style="font-size:9px;color:#737A8C;margin-left:auto;font-family:monospace">' + o.oppCount + ' opp · ' + V2.fmtNum(o.totalQte) + ' u marché</div>' +
        '</div>' +
        '<table style="width:100%;border-collapse:collapse">' +
          '<thead><tr style="background:#F4F6FB">' +
            '<th style="padding:5px 6px;font-size:8px;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;text-align:center">#</th>' +
            '<th style="padding:5px 6px;font-size:8px;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;text-align:left">Produit</th>' +
            '<th style="padding:5px 6px;font-size:8px;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;text-align:left">CIP13</th>' +
            '<th style="padding:5px 6px;font-size:8px;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;text-align:right">Prix IP</th>' +
            '<th style="padding:5px 6px;font-size:8px;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;text-align:right">Vol marché</th>' +
          '</tr></thead><tbody>' + rows + '</tbody></table></div>';
    }).join('');

    // ── Portrait : CA/mois + commandé par tranche ──
    var months = monthlyCA(sales);
    var maxM = months.reduce(function (m, x) { return Math.max(m, x.ca); }, 1);
    var monthBars = months.map(function (m) {
      var h = m.ca > 0 ? Math.max(6, Math.round(m.ca / maxM * 62)) : 0;
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">' +
        '<div style="font-size:8px;font-weight:700;color:#2A2F3C;font-family:monospace">' + V2.fmtK(m.ca) + '</div>' +
        '<div style="width:100%;max-width:34px;height:62px;display:flex;align-items:flex-end;background:#EEF1F6;border-radius:5px 5px 2px 2px;overflow:hidden"><div style="width:100%;height:' + h + 'px;background:linear-gradient(180deg,#0050E6,#0034A0)"></div></div>' +
        '<div style="font-size:8px;color:#737A8C;font-weight:600">' + cap(MN_SHORT[m.month - 1]) + '</div>' +
      '</div>';
    }).join('');
    var oc = ownedByCat(sales);
    var trRows = CATS.map(function (c) { var b = oc.buckets[c.key]; return { c: c, refs: b.refs.size, ca: b.ca, mdl: b.mdl }; })
      .filter(function (r) { return r.refs > 0; }).sort(function (a, b) { return b.ca - a.ca; })
      .map(function (r) {
        return '<tr style="border-bottom:1px solid #F0F2F7">' +
          '<td style="padding:4px 7px;font-size:9.5px;font-weight:600;color:#10131C"><span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:' + r.c.color + ';margin-right:6px;vertical-align:middle"></span>' + esc(r.c.label) + '</td>' +
          '<td style="padding:4px 7px;text-align:right;font-size:9.5px;font-family:monospace">' + V2.fmtNum(r.refs) + '</td>' +
          '<td style="padding:4px 7px;text-align:right;font-size:9.5px;font-family:monospace;font-weight:700">' + V2.fmtEur(r.ca) + '</td>' +
          '<td style="padding:4px 7px;text-align:right;font-size:9.5px;font-family:monospace;color:#1E9E6A;font-weight:700">' + (r.mdl > 0 ? V2.fmtEur(r.mdl) : '—') + '</td>' +
        '</tr>';
      }).join('');
    // Même trou que sur l'écran : `pharma.tel` seul laissait le PDF sans numéro
    // pour 473 officines sur 717. On prend la saisie de l'équipe, puis WML, puis
    // la source réconciliée par le CIP.
    var infoPrepa = (V2.rdvInfo ? V2.rdvInfo(pid) : null);
    var telPrepa = String((_coordSaisie[pid] || {}).tel || '').trim() ||
      (pharma.tel == null ? '' : String(pharma.tel)).trim() || (infoPrepa && infoPrepa.tel) || '';
    var ident = [pharma.code, pharma.ville, telPrepa].filter(function (x) { return x; }).map(esc).join('  ·  ');
    var pot = (pharma.potentiel != null && pharma.potentiel !== '') ? ('Potentiel ' + esc(String(pharma.potentiel))) : '';
    function kpiTile(l, v, col) {
      return '<div style="border:1px solid #E5E9F2;border-radius:9px;padding:9px 11px"><div style="font-size:8px;color:#737A8C;text-transform:uppercase;letter-spacing:.05em;font-weight:700">' + l + '</div><div style="font-size:15px;font-weight:800;color:' + col + ';font-family:monospace">' + v + '</div></div>';
    }

    // Top 10 commandé par catégorie (en valeur) — cartes 2 colonnes
    var tops = ownedTopByCat(sales, 10);
    var topCards = tops.map(function (o) {
      var rws = o.rows.map(function (r, i) {
        return '<div style="display:flex;align-items:center;gap:7px;padding:3px 9px;border-top:1px solid #F4F6FB">' +
          '<span style="font-size:8px;color:#9AA1B2;font-family:monospace;width:10px">' + (i + 1) + '</span>' +
          '<span style="flex:1;font-size:9.5px;font-weight:600;color:#10131C;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">' + esc((r.designation || '').slice(0, 34)) + '</span>' +
          '<span style="font-size:9px;font-family:monospace;font-weight:700;color:#10131C">' + V2.fmtEur(r.ca) + '</span></div>';
      }).join('');
      return '<div style="border:1px solid #E5E9F2;border-radius:9px;overflow:hidden;page-break-inside:avoid">' +
        '<div style="display:flex;align-items:center;gap:7px;padding:6px 9px;background:linear-gradient(90deg,' + o.cat.color + '18,transparent)">' +
          '<span style="width:7px;height:7px;border-radius:50%;background:' + o.cat.color + '"></span>' +
          '<span style="font-size:12px;font-weight:800;color:#10131C;flex:1">' + esc(o.cat.label) + '</span>' +
          '<span style="font-size:8px;color:#737A8C;font-family:monospace">' + V2.fmtNum(o.total) + ' réf.</span></div>' +
        rws + '</div>';
    }).join('');
    var topCatBlock = tops.length
      ? '<h2 style="font-size:14px;font-weight:800;margin:0 0 10px;border-bottom:1px solid #E5E9F2;padding-bottom:5px">Top 10 commandé · par catégorie (en valeur)</h2>' +
        '<div style="display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-bottom:18px">' + topCards + '</div>'
      : '';

    var html =
      '<div style="padding:18px 22px;font-family:Satoshi,Inter,system-ui,sans-serif;color:#10131C">' +
        // En-tête identité
        '<div style="display:flex;align-items:flex-start;justify-content:space-between;gap:14px;padding-bottom:13px;border-bottom:2px solid #10131C;margin-bottom:16px">' +
          '<div style="display:flex;align-items:center;gap:13px">' +
            '<div style="width:46px;height:46px;border-radius:12px;background:linear-gradient(150deg,#0050E6,#0034A0);position:relative;flex-shrink:0"><div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center"><svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 4.2v15.6M4.2 12h15.6" stroke="#fff" stroke-width="2.4" stroke-linecap="round"/></svg></div></div>' +
            '<div><div style="font-size:9px;color:#737A8C;text-transform:uppercase;letter-spacing:.1em;font-weight:800">Préparation rendez-vous · Intégral Pharma</div>' +
              '<div style="font-size:21px;font-weight:800;letter-spacing:-.02em;line-height:1.1">' + esc(pharma.name) + '</div>' +
              (ident ? '<div style="font-size:12px;color:#737A8C;margin-top:3px">' + ident + '</div>' : '') + '</div>' +
          '</div>' +
          '<div style="text-align:right;flex-shrink:0">' +
            (pharma.groupement ? '<div style="display:inline-block;font-size:9px;font-weight:800;color:#0050E6;background:#EAF0FF;border-radius:6px;padding:3px 8px">' + esc(pharma.groupement) + '</div>' : '') +
            (pot ? '<div style="font-size:12px;color:#737A8C;margin-top:5px;font-weight:700">' + pot + '</div>' : '') +
            '<div style="font-size:12px;color:#9AA1B2;margin-top:5px;font-family:monospace">' + today + '</div>' +
          '</div>' +
        '</div>' +
        // KPI
        '<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin-bottom:16px">' +
          kpiTile('CA cumulé (5 mois)', V2.fmtEur(ca), '#0050E6') +
          kpiTile('Marge nette', V2.fmtEur(marge), '#1E9E6A') +
          kpiTile('Références', V2.fmtNum(nbRefs), '#6D4FC4') +
          kpiTile('Opportunités', V2.fmtNum(totalOpp), '#C7791A') +
        '</div>' +
        // Portrait 2 colonnes
        '<div style="display:grid;grid-template-columns:1fr 1.15fr;gap:12px;margin-bottom:18px;page-break-inside:avoid">' +
          '<div style="border:1px solid #E5E9F2;border-radius:11px;padding:12px 14px">' +
            '<div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;margin-bottom:10px">CA par mois</div>' +
            '<div style="display:flex;align-items:flex-end;gap:7px">' + (monthBars || '<div style="font-size:12px;color:#9AA1B2">—</div>') + '</div>' +
          '</div>' +
          '<div style="border:1px solid #E5E9F2;border-radius:11px;padding:12px 14px">' +
            '<div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;margin-bottom:8px">Ce qu\'elle commande · par tranche</div>' +
            (trRows ? '<table style="width:100%;border-collapse:collapse"><thead><tr>' +
              '<th style="text-align:left;font-size:7.5px;text-transform:uppercase;letter-spacing:.04em;color:#9AA1B2;padding:0 7px 4px">Tranche</th>' +
              '<th style="text-align:right;font-size:7.5px;text-transform:uppercase;letter-spacing:.04em;color:#9AA1B2;padding:0 7px 4px">Réfs</th>' +
              '<th style="text-align:right;font-size:7.5px;text-transform:uppercase;letter-spacing:.04em;color:#9AA1B2;padding:0 7px 4px">CA</th>' +
              '<th style="text-align:right;font-size:7.5px;text-transform:uppercase;letter-spacing:.04em;color:#9AA1B2;padding:0 7px 4px">Marge nette</th>' +
              '</tr></thead><tbody>' + trRows + '</tbody></table>' : '<div style="font-size:12px;color:#9AA1B2">Aucune commande identifiée.</div>') +
          '</div>' +
        '</div>' +
        // Top 5 commandé par catégorie
        topCatBlock +
        // Opportunités à présenter
        '<h2 style="font-size:14px;font-weight:800;margin:0 0 10px;border-bottom:1px solid #E5E9F2;padding-bottom:5px">' +
          (useSel ? 'À présenter · ' + selCips.size + ' produit' + (selCips.size > 1 ? 's' : '') + ' retenus'
                  : 'Opportunités à présenter · top marché OPS + HP + CPR') + '</h2>' +
        catSections +
        // Notes
        '<div style="margin-top:16px;page-break-inside:avoid">' +
          '<div style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.05em;color:#737A8C;margin-bottom:7px">Notes du rendez-vous</div>' +
          '<div style="border:1px solid #E5E9F2;border-radius:10px;height:96px;background:repeating-linear-gradient(#fff,#fff 23px,#EEF1F6 23px,#EEF1F6 24px)"></div>' +
        '</div>' +
        // Footer
        '<div style="margin-top:14px;padding-top:8px;border-top:1px solid #E5E9F2;display:flex;justify-content:space-between;font-size:8px;color:#9AA1B2;text-transform:uppercase;letter-spacing:.04em">' +
          '<div>Intégral Pharma · Normandie · Document confidentiel</div><div>Marge nette (princeps) : 0,18€ &le;4,33€ · 4,2% &le;468€ · 19,50€ au-delà</div></div>' +
      '</div>';

    return { html: html, pharma: pharma };
  }

  // Génère le PDF de la prépa RDV (pagebreak propre → multi-pages OK)
  V2.pharmaDownloadPdf = function (pid) {
    if (typeof window.ensureHtml2Pdf !== 'function') { V2.toast('Module PDF indisponible', 'error'); return; }
    var built = buildPrepaHtml(pid);
    if (!built) { V2.toast('Pharmacie introuvable', 'error'); return; }
    V2.toast('Génération du PDF…');
    window.ensureHtml2Pdf().then(function () {
      return (document.fonts && document.fonts.ready) ? document.fonts.ready : null;
    }).then(function () {
      try { window.scrollTo(0, 0); } catch (e) {}
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;left:0;top:0;width:794px;overflow:hidden;background:#fff;z-index:1';
      wrap.innerHTML = built.html;
      document.body.appendChild(wrap);
      var veil = document.createElement('div');
      veil.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:2147483600;display:flex;align-items:center;justify-content:center;font:600 14px Satoshi,system-ui,sans-serif;color:#737A8C';
      veil.textContent = 'Génération du PDF…';
      document.body.appendChild(veil);
      function cleanP() { if (wrap.parentNode) document.body.removeChild(wrap); if (veil.parentNode) document.body.removeChild(veil); }
      var fn = 'Prepa-RDV-' + (built.pharma.name || 'pharma').replace(/[^A-Za-z0-9-]/g, '_') + '-' + new Date().toISOString().slice(0, 10) + '.pdf';
      window.html2pdf().from(wrap.firstChild).set({
        filename: fn, margin: [0, 0, 0, 0], image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' }, // sans windowWidth : html2pdf centre la feuille dans la fenêtre, la capture partait rognée à gauche
        jsPDF: { unit: 'pt', format: [595.5, 842.25], orientation: 'portrait' }, // 794 × 1123 px entiers : pas de dérive de 0,5 px par page
        pagebreak: { mode: ['css', 'legacy'] }
      }).save().then(function () {
        cleanP(); V2.toast('PDF téléchargé');
      }).catch(function (e) { console.error(e); cleanP(); V2.toast('Erreur PDF', 'error'); });
    }).catch(function (e) { console.error(e); V2.toast('Module PDF indisponible — vérifiez votre connexion', 'error'); });
  };

  // Aperçu visuel (modal) de la prépa RDV avant téléchargement — WYSIWYG
  function fitPrepaSheet() {
    var scroll = document.getElementById('prepa-scroll'), holder = document.getElementById('prepa-holder'), sheet = document.getElementById('prepa-sheet');
    if (!scroll || !holder || !sheet) return;
    var avail = scroll.clientWidth - 48; if (avail <= 0) return;
    var scale = Math.min(1, avail / 794);
    sheet.style.transform = 'scale(' + scale + ')';
    var h = sheet.firstChild ? sheet.firstChild.offsetHeight : sheet.offsetHeight;
    holder.style.width = (794 * scale) + 'px'; holder.style.height = (h * scale) + 'px';
  }
  V2.pharmaPrepaClose = function () { var bd = document.getElementById('prepa-modal'); if (bd) bd.classList.remove('open'); };
  V2.pharmaPrepaPreview = function (pid) {
    var built = buildPrepaHtml(pid);
    if (!built) { V2.toast('Pharmacie introuvable', 'error'); return; }
    var bd = document.getElementById('prepa-modal');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'prepa-modal'; bd.className = 'prepa-modal';
      bd.innerHTML =
        '<div class="prepa-dialog" onclick="event.stopPropagation()">' +
          '<div class="prepa-top">' +
            '<div class="prepa-tt">' + ICO('fiche', 17, 2) + ' Aperçu · Préparation rendez-vous</div>' +
            '<button class="v2-btn v2-btn-primary" id="prepa-dl">' + ICO('download', 16) + ' Télécharger le PDF</button>' +
            '<button class="prepa-x" onclick="V2.pharmaPrepaClose()" title="Fermer">' + ICO('close', 18, 2) + '</button>' +
          '</div>' +
          '<div class="prepa-scroll" id="prepa-scroll"><div class="prepa-holder" id="prepa-holder"><div class="prepa-sheet" id="prepa-sheet"></div></div></div>' +
        '</div>';
      bd.onclick = function () { V2.pharmaPrepaClose(); };
      document.body.appendChild(bd);
    }
    bd.querySelector('#prepa-sheet').innerHTML = built.html;
    bd.querySelector('#prepa-dl').onclick = function () { V2.pharmaDownloadPdf(pid); };
    bd.classList.add('open');
    requestAnimationFrame(function () { requestAnimationFrame(fitPrepaSheet); });
    if (!V2._prepaResize) { window.addEventListener('resize', fitPrepaSheet); V2._prepaResize = true; }
  };

  // ── Enregistrement dans le registry ────────────────────────────
  // ═══════════════════════════════════════════════════════════════
  // SOUS-ONGLET GROUPEMENTS — listes d'achats idéales par groupement
  // (produits commandés, triés par nb de pharmacies qui commandent)
  // ═══════════════════════════════════════════════════════════════
  // 20/11/2026 (Will) : plus de sous-menu commun « Officines · Groupements · Mes listes · Carte secteur ». Officines et Groupements sont deux
  // écrans séparés (barre du haut, accueil) ; « Mes listes » et « Carte secteur » ne servent plus. Leurs vues restent joignables par leur
  // ancienne adresse (#pharma/listes, #pharma/carte), sans lien dans l'appli.
  // Vue ouverte, lue par la barre du haut (v2-app.js) pour allumer « Groupements » : V2.route.param est effacé à l'arrivée (render, plus bas).
  V2.pharmaVueOuverte = function () { return pharmaView; };   // ⚠️ pas V2.pharmaVue : c'est la bascule vue Intégral / vue pharmacien (plus haut)
  // Titre d'écran commun aux quatre vues (pièce .v2-tete) : un seul titre, un sous-titre, une action à droite.
  function teteOfficines(sous, action) {
    return '<div class="v2-tete"><div><h1 class="v2-titre">Mes officines</h1><p class="v2-sous">' + sous + '</p></div>' + (action || '') + '</div>';
  }
  // Menu « Commercial » (pièce .v2-select) à la place d'une pastille par prénom — seulement s'il y a plusieurs commerciaux.
  // 23/11/2026 — `moi` (liste Officines seulement) : « Mon secteur » en tête pour un accès complet qui a un prénom (ofNoms).
  function commSelect(moi) {
    var comms = V2.commercials ? V2.commercials() : [];
    if (comms.length < 2) return '';
    var mien = !!(moi && V2.mesComms && V2.mesComms().length && !(V2.ventesRestreintes && V2.ventesRestreintes()));
    var surMoi = mien && !V2.commFilter && ofl.moi;
    return '<label class="v2-select"><select id="v2-pharma-comm" aria-label="Commercial" onchange="V2.pharmaSetComm(this.value)">' +
      (mien ? '<option value="__moi__"' + (surMoi ? ' selected' : '') + '>Commercial : mon secteur</option>' : '') +
      '<option value=""' + (!V2.commFilter && !surMoi ? ' selected' : '') + '>Commercial : Tous</option>' +
      comms.map(function (c) { return '<option value="' + esc(c) + '"' + (V2.commFilter === c ? ' selected' : '') + '>Commercial : ' + esc(c) + '</option>'; }).join('') +
      '</select><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></label>';
  }
  // 25/09/2026 — la table d'alias range fermées et statuts inconnus sous « — » : un 2e « sans
  // groupement » (9 officines) s'affichait comme un groupement à part. Un seul panier — et Intégral
  // Pharma / Themis Conseil, notés « PAS un groupement » dans la table d'alias, y vont aussi.
  function groupName(p) { var g = String(p.groupement || '').trim(), c = g ? canonG(g) : ''; return (!c || c === '—' || /PAS un groupement/.test(c)) ? '— Sans groupement' : c; }
  function grpLogo(name, big) {
    // ⚠️ 15/08/2026 — les 3,6 Mo de logos ont quitté le fichier de ventes.
    // Ils ne se chargent plus au démarrage mais ICI, au premier écran qui en
    // affiche. En attendant, on montre les initiales : personne ne voit un
    // écran vide, et l'iPhone n'a pas à digérer 3,6 Mo d'images pour ouvrir
    // l'app. Une fois arrivés, on redessine.
    if (!window.GRP_LOGOS && !V2._grpLogosDemande && V2.loadFiles) {
      V2._grpLogosDemande = true;
      V2.loadFiles(['grplogos']).then(function () { if (V2.render) V2.render(); });
    }
    var l = window.GRP_LOGOS && window.GRP_LOGOS[name];
    // Les logos sont indexés par les noms BRUTS des fichiers WML ; le listing
    // affiche désormais les noms canoniques (GRP_ALIAS) → on indexe aussi les
    // logos par nom canonique, sinon 13 groupements retomberaient en initiales.
    if (!l && window.GRP_LOGOS) {
      if (!V2._grpLogoCanon || V2._grpLogoCanonRef !== window.GRP_LOGOS) {
        var m = {};
        Object.keys(window.GRP_LOGOS).forEach(function (k) { var c = canonG(k); if (!m[c]) m[c] = window.GRP_LOGOS[k]; });
        V2._grpLogoCanon = m; V2._grpLogoCanonRef = window.GRP_LOGOS;
      }
      l = V2._grpLogoCanon[name];
    }
    var cls = 'grp-logo' + (big ? ' grp-logo-big' : '');
    if (l) return '<span class="' + cls + '"><img src="' + esc(l) + '" alt=""></span>';
    var ini = String(name || '?').replace(/[^A-Za-zÀ-ÿ0-9]+/g, ' ').trim().split(/\s+/).slice(0, 2)
      .map(function (w) { return w.charAt(0); }).join('').toUpperCase() || '?';
    return '<span class="' + cls + ' grp-logo-x">' + esc(ini) + '</span>';
  }
  // Vue Groupements = vue d'équipe : TOUJOURS toutes les pharmacies des 4
  // commerciaux, sans tenir compte du filtre commercial.
  var grpListSort = 'clientes';   // 'clientes' (par défaut, nos clientes du groupement) | 'part' (part chez nous) | 'name' (alphabétique)
  // 26/11/2026 (Will, planche ordinateur B14 v1) : le sens du tri, retourné par un second clic sur le titre de colonne déjà trié (1 = le sens d'origine : clientes et part du plus grand au plus petit, nom de A à Z).
  // Au téléphone (≤ 640 px, pas de titres de colonnes) le sens est toujours celui d'origine.
  var grpListSens = 1;
  // Recherche du sous-écran « Listes d'achats à proposer » (Karine, 17/09/2026, aee2d602).
  // Variable de module (pas seulement la valeur du <input>) : elle survit à l'ouverture
  // d'un groupement puis au retour, tant que l'onglet Groupements reste ouvert.
  var grpListSearch = '';
  function grpSearchNorm(s) {
    s = String(s == null ? '' : s).toLowerCase();
    return (s.normalize ? s.normalize('NFD').replace(/[̀-ͯ]/g, '') : s).replace(/[^a-z0-9]+/g, '');   // sans accents ni ponctuation : « pharmupp » trouve Pharm-UPP
  }
  function groupementList() {
    var byG = {};
    (V2.pharmacies || []).forEach(function (p) {
      var g = groupName(p);
      (byG[g] = byG[g] || { name: g, members: [] }).members.push(p);
    });
    var list = Object.keys(byG).map(function (g) {
      var o = byG[g];
      o.nb = o.members.length;
      o.active = o.members.filter(function (p) { return aDesVentes(p.id); }).length;
      o.pp = o.name.charAt(0) === '—' ? null : grpPart(o.name, o.nb);
      return o;
    });
    var rangPart = function (g) { return g.pp && g.pp.etat === 'connu' ? g.pp.part : -1; }, parNom = function (a, b) { return a.name.localeCompare(b.name, 'fr', { sensitivity: 'base' }); };
    if (grpListSort === 'name') list.sort(parNom);
    else if (grpListSort === 'part') list.sort(function (a, b) { return rangPart(b) - rangPart(a) || b.nb - a.nb || parNom(a, b); });
    else list.sort(function (a, b) { return b.nb - a.nb || parNom(a, b); });
    if (grpListSens < 0 && !telEcran()) list.reverse();
    if (grpListSearch) {
      var q = grpSearchNorm(grpListSearch);
      list = list.filter(function (g) { return grpSearchNorm(g.name).indexOf(q) >= 0; });
    }
    return list;
  }
  V2.grpListSortSet = function (mode) { grpListSort = mode === 'name' || mode === 'part' ? mode : 'clientes'; grpListSens = 1; grMaj(); };
  // 26/11/2026 (Will, planche ordinateur B14 v1) : clic sur un titre de colonne : on trie sur cette colonne ; un second clic retourne le sens (comme Mes officines).
  V2.grpListTrier = function (mode) {
    mode = mode === 'name' || mode === 'part' ? mode : 'clientes';
    if (grpListSort === mode) grpListSens = -grpListSens; else { grpListSort = mode; grpListSens = 1; }
    grMaj();
  };
  // ── 03/11/2026 — « plus clair » : l'écran Groupements dans la veine de l'accueil (maquette 1). Aucun calcul nouveau : on lit ce que la liste calcule déjà.
  var grListVu = false, grDetArr = false, grObs = null;
  window.addEventListener('hashchange', function () { if ((location.hash || '').replace(/^#/, '').split('/')[0] !== 'pharma') grListVu = false; });
  document.addEventListener('visibilitychange', function () { var h = document.querySelector('.gr-hd'); if (h) h.classList.toggle('gr-pause', document.hidden); });
  // L'arrivée est « vue » quand son animation démarre vraiment (un dessin refait aussitôt après ne la perd pas) ; ensuite plus aucun dessin ne la rejoue.
  document.addEventListener('animationstart', function (e) {
    if (e.animationName !== 'gr-monte') return;
    if (e.target.closest && e.target.closest('.gr-det')) grDetArr = false; else grListVu = true;
  }, true);
  function grNum(n) { return '<span class="gr-num">' + V2.fmtNum(n) + '</span>'; }
  function grOuvre(g) { return 'V2.pharmaGroup(\'' + encodeURIComponent(g.name).replace(/'/g, '%27') + '\')'; }
  function grSans(g) { return g.name.charAt(0) === '—'; }
  // ── 22/11/2026 (lot 2 V3, v1 « Le répertoire ») — une ligne par groupement, comme l'écran Officines : recherche, tri, liste dense.
  // Indicateur = part du groupement chez nous (grpPart, plus bas) ; des comptes seulement, jamais un montant.
  var grrEtat = { reste: false, sans: false };   // replis ouverts par la personne : ils survivent à la frappe et au tri
  var GRR_N = 30;                                // lignes montrées d'abord, le reste derrière « Voir les N autres »
  var GRR_TRIS = [['clientes', 'Clientes'], ['part', 'Part chez nous'], ['name', 'Nom (A→Z)']];
  // Un logo entièrement blanc (Giropharm, Katalys) disparaît sur la tuile blanche : on le passe à l'encre.
  var grrLogoFix = {};
  function grrLogo(name) {
    return grpLogo(name).replace(/src="(data:image\/svg\+xml;base64,)([^"]+)"/, function (m, pre, b64) {
      var k = b64.length + ':' + b64.slice(0, 40) + b64.slice(-20);
      if (grrLogoFix[k] === undefined) {
        var s = ''; try { s = decodeURIComponent(escape(atob(b64))); } catch (e) {}
        var autres = (s.match(/#[0-9a-fA-F]{3,8}\b|rgba?\([^)]*\)|\b(?:white|black)\b/g) || []).filter(function (c) {
          return !/^(#fff(?:fff)?|#ffffffff|white|rgb\(\s*255\s*,\s*255\s*,\s*255\s*\))$/i.test(c);
        });
        grrLogoFix[k] = (s && !autres.length && /#fff|white/i.test(s)) ? btoa(unescape(encodeURIComponent(s.replace(/#fff(?:fff)?\b|\bwhite\b/gi, '#1A2030')))) : '';
      }
      return grrLogoFix[k] ? 'src="' + pre + grrLogoFix[k] + '"' : m;
    });
  }
  function grrS(n, mot) { return V2.fmtNum(n) + ' ' + mot + (n > 1 ? 's' : ''); }
  // La phrase sous le titre : ce que compte l'écran, une seule fois (A-63, A-64).
  function grPhrase(list) {
    var gs = list.filter(function (g) { return !grSans(g); }), n = gs.length, cl = 0;
    gs.forEach(function (g) { cl += g.nb; });
    if (!n) return grpListSearch ? 'Aucun groupement ne correspond à « ' + esc(grpListSearch) + ' ».' : 'Aucun groupement pour le moment.';
    var q = grpListSearch.length > 22 ? grpListSearch.slice(0, 21) + '…' : grpListSearch;
    if (q) return '<b>' + grNum(n) + ' groupement' + (n > 1 ? 's' : '') + '</b> pour « ' + esc(q) + ' », ' + grNum(cl) + ' cliente' + (cl > 1 ? 's' : '') + '.';
    return '<b>' + grNum(n) + ' groupement' + (n > 1 ? 's' : '') + '</b> où vous avez au moins une cliente, pour ' + grNum(cl) + ' clientes au total.';
  }
  function grrPart(g) {
    var pp = g.pp;
    if (!pp || pp.etat === 'attente') return '<span class="grr-part grr-att"><span class="grr-sr">Part chez nous en cours de calcul</span><span aria-hidden="true">…</span></span>';
    if (pp.etat === 'inconnu') return '<span class="grr-part grr-inc" data-part="?"><span class="grr-l">taille du groupement inconnue</span><span class="grr-c" aria-hidden="true">—</span></span>';
    return '<span class="grr-part" data-part="' + pp.part + '"><i class="grr-barre" aria-hidden="true"><i style="width:' + pp.part + '%"></i></i><b class="grr-pc">' + pp.part + ' %</b><span class="grr-sr"> de part chez nous</span></span>';
  }
  function grrLigne(g) {
    var pp = g.pp, connu = pp && pp.etat === 'connu', n = g.nb;
    var sous = grrS(n, 'cliente') + (connu ? ' · ' + grrS(pp.autres, 'non cliente') : (pp && pp.etat === 'inconnu' ? ' · taille du groupement inconnue' : ''));
    return '<a class="grr-r" role="link" tabindex="0" data-grp="' + esc(g.name) + '" onclick="' + grOuvre(g) + '" onkeydown="if(event.key===\'Enter\'){this.click()}">' +
      '<span class="grr-pa">' + grrLogo(g.name) + '</span>' +
      '<span class="grr-nm"><b class="grr-nom">' + esc(g.name) + '</b><span class="grr-sous">' + sous + '</span></span>' +
      '<span class="grr-cl"><b>' + V2.fmtNum(n) + '</b></span>' + grrPart(g) +
      '<span class="grr-nc">' + (connu ? V2.fmtNum(pp.autres) : '—') + '</span>' +
      '<span class="grr-ch" aria-hidden="true">' + ICO('chev', 16) + '</span></a>';
  }
  // La ligne à part : les clientes qui n'ont pas de groupement ne forment pas un groupement (A-62).
  function grrSans(g) {
    return '<a class="grr-r grr-sg" role="link" tabindex="0" data-grp="' + esc(g.name) + '" onclick="' + grOuvre(g) + '" onkeydown="if(event.key===\'Enter\'){this.click()}">' +
      '<span class="grr-pa"><span class="grp-logo grp-logo-x" aria-hidden="true">—</span></span>' +
      '<span class="grr-nm"><b class="grr-nom"><span class="gr-num">' + V2.fmtNum(g.nb) + '</span> cliente' + (g.nb > 1 ? 's' : '') + ' sans groupement</b></span>' +
      '<span class="grr-ch" aria-hidden="true">' + ICO('chev', 16) + '</span></a>';
  }
  function grrNomsClientes() { var m = {}; (V2.pharmacies || []).forEach(function (p) { m[groupName(p)] = 1; }); return m; }
  function grrSansCliente() {
    var l = grpSansCliente(grrNomsClientes()); if (!l) return null;
    if (grpListSearch) { var q = grpSearchNorm(grpListSearch); l = l.filter(function (g) { return grpSearchNorm(g.name).indexOf(q) >= 0; }); }
    return l;
  }
  function grrSansLigne(g) {
    return '<div class="grr-r grr-vide"><span class="grr-pa">' + grrLogo(g.name) + '</span><span class="grr-nm"><b class="grr-nom">' + esc(g.name) + '</b></span>' +
      '<span class="grr-taille">' + grrS(g.autres, 'officine') + '</span></div>';
  }
  // Un repli s'ouvre sans redessiner la liste : le focus reste sur le bouton.
  V2.grrBascule = function (btn) {
    var z = document.getElementById(btn.getAttribute('aria-controls')); if (!z) return;
    var ouvre = z.hidden; z.hidden = !ouvre;
    btn.setAttribute('aria-expanded', ouvre ? 'true' : 'false');
    if (btn.getAttribute('data-ferme')) btn.firstElementChild.textContent = ouvre ? btn.getAttribute('data-ferme') : btn.getAttribute('data-ouvre');
    grrEtat[btn.getAttribute('data-repli')] = ouvre;
  };
  function grrRepli(id, cle, ouvre, ferme, lignes, extra) {
    var o = grrEtat[cle];
    return '<button type="button" class="grr-plus' + (extra || '') + '" data-repli="' + cle + '" aria-controls="' + id + '" aria-expanded="' + (o ? 'true' : 'false') + '"' +
        (ferme ? ' data-ouvre="' + esc(ouvre) + '" data-ferme="' + esc(ferme) + '"' : '') + ' onclick="V2.grrBascule(this)"><span>' + esc(ferme && o ? ferme : ouvre) + '</span>' + ICO('chev', 16) + '</button>' +
      '<div id="' + id + '"' + (o ? '' : ' hidden') + '>' + lignes + '</div>';
  }
  // 26/11/2026 (Will, planche ordinateur B14 v1) : titres de colonnes cliquables (Groupement, Clientes, Part chez nous), au rendu de ceux de Mes officines (classes ofl-th) ;
  // la colonne triée est en bleu avec sa flèche. « Non clientes » n'a pas de tri : titre simple. Sous 641 px la rangée est cachée (CSS) et « Trier par » reste.
  function grrEntete() {
    var th = function (mode, lib, cls) {
      var cur = grpListSort === mode, asc = (mode === 'name') === (grpListSens > 0);
      var fl = cur ? '<svg class="ofl-fl" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (asc ? 'M6 15l6-6 6 6' : 'M6 9l6 6 6-6') + '"/></svg>' : '';
      return '<span class="ofl-th ' + cls + '" role="columnheader"' + (cur ? ' aria-sort="' + (asc ? 'ascending' : 'descending') + '"' : '') + '>' +
        '<button type="button" onclick="V2.grpListTrier(\'' + mode + '\')"><span class="ofl-th-l">' + lib + fl + '</span></button></span>';
    };
    return '<div class="grr-th" role="row"><span></span>' + th('name', 'Groupement', '') + th('clientes', 'Clientes', 'grr-th-r') + th('part', 'Part chez nous', '') +
      '<span class="grr-th-r" role="columnheader">Non clientes</span><span></span></div>';
  }
  // Le compteur, l'en-tête de colonnes, les lignes ; tout ce qui dépend de la recherche et du tri.
  function grpListBody(list) {
    list = list || groupementList();
    var sans = list.filter(grSans)[0] || null, gs = list.filter(function (g) { return !grSans(g); });
    var n = gs.length, tri = { clientes: 'clientes', part: 'part chez nous', name: 'nom' }[grpListSort] || 'clientes';
    // 26/11/2026 (Will, planche ordinateur B15 v1) : la phrase « Part chez nous : … » explique toute la page : à l'ordinateur elle est sous le titre (renderGroupementsList, .gr-def) ;
    // ici elle ne reste que pour le téléphone (.grr-def-tel, caché au-dessus de 640 px). Le sens du tri ne s'écrit que s'il est retourné (ordinateur).
    var tete = '<p class="grr-n">' + (grpListSearch ? '<b>' + grNum(n) + ' groupement' + (n > 1 ? 's' : '') + '</b> pour « ' + esc(grpListSearch) + ' » · ' : '') +
      '<span class="grr-def-tel">Part chez nous : nos clientes sur les officines du groupement en France. </span>Classés par ' + tri + (grpListSens < 0 && !telEcran() ? ', ordre inversé' : '') + '.</p>';
    if (!gs.length && !sans) return tete + '<div class="v2-empty"><div class="v2-empty-d">' + (grpListSearch ? 'Aucun groupement ne correspond à « ' + esc(grpListSearch) + ' ».' : 'Aucun groupement.') + '</div></div>';
    var nPre = grpListSearch ? gs.length : GRR_N, tous = gs.map(grrLigne);
    var reste = tous.slice(nPre).join('');
    // 26/11/2026 — planche « 22 changements », sujet 19, version 1 (choix de Will) : « N clientes sans groupement » remonte en tête de la liste,
    // juste sous la recherche et les tris (elle n'était visible qu'après « Voir les N autres », tout en bas). Son sens ne change pas.
    var h = (sans ? '<div class="grr-sg-haut">' + grrSans(sans) + '</div>' : '') + tete + (gs.length ? grrEntete() : '') +
      '<div class="grr-body">' + tous.slice(0, nPre).join('') + '</div>' +
      (reste ? grrRepli('grr-reste', 'reste', 'Voir les ' + V2.fmtNum(tous.length - nPre) + ' autres', 'Réduire la liste', reste) : '');
    var sc = grrSansCliente();
    if (sc && sc.length) h += '<div class="grr-sc">' + grrRepli('grr-sc-l', 'sans', (sc.length > 1 ? 'Voir les ' : 'Voir le ') + V2.fmtNum(sc.length) + ' groupement' + (sc.length > 1 ? 's' : '') + ' connu' + (sc.length > 1 ? 's' : '') + ' en France sans aucune cliente', sc.length > 1 ? 'Masquer ces groupements' : 'Masquer ce groupement', sc.map(grrSansLigne).join(''), ' grr-plus-sc') + '</div>';
    return h;
  }
  // La lumière du bandeau s'arrête quand il sort de l'écran et quand l'onglet est caché.
  function grVeille(root) {
    var h = root.querySelector('.gr-hd'); if (!h || !window.IntersectionObserver) return;
    if (grObs) grObs.disconnect();
    grObs = new IntersectionObserver(function (es) { es.forEach(function (e) { e.target.classList.toggle('gr-hors', !e.isIntersecting); }); });
    grObs.observe(h);
  }
  // L'arrivée (cascade, nombres qui comptent, jauges) : une fois par ouverture de l'écran, jamais à un geste.
  function grJoue(root) {
    var w = root.querySelector('#gr-m1'); if (!w) return;
    var det = w.classList.contains('gr-det');
    var mo = V2.motion;
    if (mo && mo.countUp) [].slice.call(w.querySelectorAll('.gr-num')).forEach(function (e) { mo.countUp(e); });
    setTimeout(function () { w.classList.remove('gr-ent'); if (det) grDetArr = false; else grListVu = true; }, 900);
  }
  function grPret() { return (V2.pharmacies || []).length && !(V2.ventesProgres && V2.ventesProgres.total && V2.ventesProgres.n < V2.ventesProgres.total); }
  // Tout ce qui dépend de la recherche et du tri se redessine ICI, sans toucher au champ (il garde le focus).
  function grMaj() {
    var list = groupementList(), card = document.getElementById('v2-grp-list-card'), ph = document.getElementById('gr-phrase');
    if (card) card.innerHTML = grpListBody(list);
    if (ph) ph.innerHTML = grPhrase(list);
    [].slice.call(document.querySelectorAll('.grr-seg')).forEach(function (b) {
      var on = b.getAttribute('data-tri') === grpListSort; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  V2.grAller = function (id) {
    var e = document.getElementById(id); if (!e) return;
    var calme = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    try { e.scrollIntoView({ behavior: calme ? 'auto' : 'smooth', block: 'start' }); } catch (x) { e.scrollIntoView(); }
  };
  function groupementProducts(grpName, pidOffre, deuxPrix) {   // pidOffre : officine destinataire (prix d'offre Sanofi / UPSA), facultatif · deuxPrix : voir productsForIds
    var ids = {};
    (V2.pharmacies || []).forEach(function (p) {
      if (groupName(p) === grpName) ids[String(p.id)] = 1;
    });
    return productsForIds(ids, 'GRP:' + grpName, pidOffre, deuxPrix);
  }
  // ── Overrides produits par liste/groupement (retirés / ajoutés à la main) ──
  var OV_KEY = 'v2_list_overrides';
  function ovAll() { try { return JSON.parse(localStorage.getItem(OV_KEY) || '{}'); } catch (e) { return {}; } }
  function ovSave(o) { try { localStorage.setItem(OV_KEY, JSON.stringify(o)); } catch (e) {} }
  function overridesGet(key) { var o = ovAll()[key] || {}; return { removed: o.removed || {}, added: o.added || {} }; }
  function ovWrite(key, ov) { var a = ovAll(); a[key] = { removed: ov.removed, added: ov.added }; ovSave(a); }
  function ovRemoveProduct(key, cip) { var ov = overridesGet(key); delete ov.added[cip]; ov.removed[cip] = 1; ovWrite(key, ov); }
  function ovAddProduct(key, cip) { var ov = overridesGet(key); delete ov.removed[cip]; ov.added[cip] = 1; ovWrite(key, ov); }
  function ovRestoreAll(key) { var ov = overridesGet(key); ov.removed = {}; ovWrite(key, ov); }
  // barre d'outils produits (réafficher les masqués + ajouter un produit)
  function prodToolbar(ovKey) {
    var rm = Object.keys(overridesGet(ovKey).removed).length, enc = encodeURIComponent(ovKey).replace(/'/g, '%27');
    return '<div style="display:flex;justify-content:space-between;align-items:center;gap:10px;margin:-4px 0 12px;flex-wrap:wrap">' +
      (rm ? '<button class="v2-btn v2-btn-ghost" onclick="V2.itemRestoreAll(\'' + enc + '\')">' + ICO('back', 15) + rm + ' produit' + (rm > 1 ? 's' : '') + ' masqué' + (rm > 1 ? 's' : '') + ' · réafficher</button>' : '<span></span>') +
      '<button class="v2-btn v2-btn-ghost" onclick="V2.itemAddOpen(\'' + enc + '\')">' + ICO('plus', 16) + 'Ajouter un produit</button>' +
    '</div>';
  }

  // Biosimilaires absents de BENCHMARK (figé au 07/05/2026) : mesuré le 15/09/2026, 39 biosimilaires
  // vendus sur le réseau n'y figuraient pas et n'apparaissaient donc jamais (décision Will : option 1).
  // Reconnus par la base officielle (window.BIOSIMILAIRES), libellé et prix pris au catalogue complet.
  var _biosimCips = null, _biosimSrc = null, _catDemande = false;
  function biosimHorsCatalogue(cip) {
    var B = window.BIOSIMILAIRES;
    if (!B || !B.molecules) return null;
    if (_biosimSrc !== B) {              // la base protégée peut remplacer la publique en cours de route
      _biosimSrc = B; _biosimCips = {};
      B.molecules.forEach(function (m) { (m.biosimilaires || []).forEach(function (s) { (s.cips || []).forEach(function (c) { _biosimCips[c] = 1; }); }); });
    }
    if (!_biosimCips[cip]) return null;
    var cat = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null;
    var r = cat && cat[cip];
    if (!r) return null;
    // net du 22/06 parfois AU-DESSUS du PPHT (22 codes adalimumab/tocilizumab : tarif baissé depuis) :
    // on n'affiche alors que le PPHT, jamais un prix net plus cher que le tarif.
    return { cip13: cip, designation: r.d, artnature: 'biosimilaire', has_ameli: true, prix_ht: r.ppht,
             prix_ip: (r.net > 0 && r.net <= r.ppht) ? r.net : null };
  }
  // 25/09/2026 — 1 221 produits vendus (≈ 3,3 M€, Entresto 798 k€, Ozempic, Takhzyro…) manquaient au
  // BENCHMARK du 07/05 : invisibles dans toutes les listes de groupement. Même rattrapage que les
  // biosimilaires, pour toutes les familles : fiche reconstituée depuis le catalogue complet, tarif
  // du jour (PPHT), tranche recalculée, net jamais au-dessus du PPHT, barème d'abandon pour un princeps.
  function horsBenchmark(cip) {
    var cat = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null;
    var r = cat && cat[cip]; if (!r) return null;
    var pp = (window.PPHT && window.PPHT[cip] > 0) ? window.PPHT[cip] : (r.ppht > 0 ? r.ppht : 0);
    var f = r.f, pr = f === 'pr_low' || f === 'pr_mid' || f === 'pr_high';
    var net = (r.net > 0 && pp > 0 && r.net <= pp) ? r.net
      : ((pr || f === 'biosim') && pp > 0 && V2.abandonBareme) ? Math.round((pp - V2.abandonBareme(pp)) * 100) / 100 : pp;
    // Générique d'un labo partenaire (EG · Zentiva · Zydus · Teva, confirmé par Will le 04/08) → « Génériques partenaires ».
    var genp = f === 'gen' && /^(EG|ZENTIVA|ZYDUS|TEVA)\b/i.test(r.labo || '');
    return { cip13: cip, designation: r.d, prix_ht: pp, prix_ip: net > 0 ? net : null, has_ameli: f !== 'nr',
             artnature: genp ? 'generique_partenaire' : (f === 'gen' ? 'generique' : (f === 'biosim' ? 'biosimilaire' : '')),
             categorie: pr ? (pp <= 4.33 ? 'pp' : (pp <= 468 ? 'mi' : 'ch')) : '' };
  }
  // Le catalogue complet (1,3 Mo) arrive sans bloquer l'écran ; la liste se redessine à son arrivée.
  function demanderCatComplet() {
    if (window.CATALOGUE_COMPLET || _catDemande || !V2.loadFiles) return;
    _catDemande = true;
    var fin = function () { if (window.CATALOGUE_COMPLET && V2.route && V2.route.name === 'pharma') V2.render(); };
    V2.loadFiles(['catcomplet']).then(fin, fin);
  }

  // Agrégation des achats pour un ENSEMBLE de pharmacies (ids = {pharmacyId:1}).
  // Mutualisé par les groupements ET les listes personnalisées.
  // ovKey (optionnel) : applique les produits retirés/ajoutés à la main.
  // deuxPrix (liste faite sans officine : page d'un groupement, liste enregistrée, leurs PDF et Excel) :
  // choix de Will du 23/11/2026, « Les deux prix ». Un produit de l'offre Sanofi / UPSA garde son prix
  // normal (le même pour tous) et porte à côté le prix d'offre réservé aux officines inscrites
  // (offre_prix, offre_labo). Les prospects n'en passent pas : l'offre leur reste (Will, 23/11/2026).
  function productsForIds(ids, ovKey, pidOffre, deuxPrix) {
    var bIdx = benchIndex(), byCip = {}, activeSet = {};
    // 24/09/2026 — confidentialité : une liste personnalisée ou un petit groupement (< 5 officines)
    // trahirait les achats d'une officine précise → seulement les siennes pour un commercial restreint.
    // Un groupement d'au moins 5 officines reste un agrégat par produit (accepté par Will).
    if (V2.ventesRestreintes() && !(String(ovKey || '').indexOf('GRP:') === 0 && Object.keys(ids).length >= 5)) {
      var idsV = {}; Object.keys(ids).forEach(function (k) { if (V2.voitVentesDe(k)) idsV[k] = ids[k]; }); ids = idsV;
    }
    (V2.sales || []).forEach(function (s) {
      if (!ids[String(s.pharmacyId)]) return;
      var cip = String(s.artCode || ''); if (cip.length < 7) return;
      activeSet[String(s.pharmacyId)] = 1;
      var e = byCip[cip] || (byCip[cip] = { ph: {}, qte: 0, ca: 0 });
      e.ph[String(s.pharmacyId)] = 1; e.qte += s.qte || 0; e.ca += s.mntNetHt || 0;
    });
    // 05/10/2026 — commercial restreint : le groupement ENTIER, pas ses seules officines (agregatGroupement)
    var ag = String(ovKey || '').indexOf('GRP:') === 0 ? agregatGroupement(String(ovKey).slice(4)) : null;
    if (ag) Object.keys(ag.nb).forEach(function (cip) {
      (byCip[cip] || (byCip[cip] = { ph: {}, qte: 0, ca: 0 })).n = ag.nb[cip];
    });
    var nbPh = function (e) { return e.n || Object.keys(e.ph).length; };
    var ov = ovKey ? overridesGet(ovKey) : { removed: {}, added: {} };
    // produits ajoutés manuellement et non commandés par le panel : entrée vide (sortie 0)
    Object.keys(ov.added).forEach(function (cip) { if (!byCip[cip]) byCip[cip] = { ph: {}, qte: 0, ca: 0, manual: true }; });
    // seuil de diffusion : un produit n'apparaît que s'il est commandé par >= 20% des pharmacies
    // (actives) du groupement (les produits ajoutés à la main passent toujours).
    var panel0 = ag ? ag.panel : Object.keys(activeSet).length;
    var seuil = Math.max(1, Math.ceil(panel0 * 0.20));
    // Biosimilaires : peu de boîtes par officine et jamais les mêmes d'une officine à
    // l'autre → à 20 %, Leadersanté (80 phies) en montrait 1 sur 18 commandés.
    // Décision Will 15/09/2026 : un biosimilaire apparaît dès 2 pharmacies du groupement.
    var seuilBiosim = Math.min(seuil, 2);
    var buckets = {}; CATS.forEach(function (c) { buckets[c.key] = []; });
    Object.keys(byCip).forEach(function (cip) {
      if (ov.removed[cip]) return;                       // produit retiré à la main
      var b = bIdx.get(cip) || biosimHorsCatalogue(cip) || horsBenchmark(cip); if (!b) return;
      var cat = classify(b, cip); if (!cat || !buckets[cat]) return;
      if (!byCip[cip].manual && nbPh(byCip[cip]) < (cat === 'biosim' ? seuilBiosim : seuil)) return;   // < 20% des pharmacies (biosim : < 2) → masqué
      // Prix : toujours via V2.bestPrice() (gère offre labo + barème d'abandon) — cette
      // fonction recalculait son propre prix "à la main" sur b.prix_ht/prix_ip/offre_ip
      // bruts, donc ratait toutes les corrections faites dans applyPPHT()/fusionsProtegees()
      // (produits froid, princeps mal classés NR, biosimilaires, génériques sans prix —
      // signalé par Will le 10/09/2026, ce moteur alimente Groupements + Listes + leurs PDF/Excel).
      var e = byCip[cip], bp = V2.bestPrice(b, pidOffre), lab = '', pOffre = 0;
      if (deuxPrix && bp.offre && (lab = V2.laboOffre(b))) { pOffre = bp.ip; bp = V2.bestPrice(b, pidOffre, true); }
      if (!bp.ht && !bp.ip) return;   // 25/09/2026 — ni PPHT ni prix net connus : jamais « 0 € » sur un document
      buckets[cat].push({ cip: cip, designation: b.designation, prix_ht: bp.ht || 0, prix_ip: bp.ip || 0,
                          offre: bp.offre, remise: bp.remise, offre_prix: pOffre, offre_labo: pOffre ? lab : '',
                          froid: estFroid(b, cip), sortie: nbPh(e), qte: e.qte, manual: !!e.manual });
    });
    return {
      panel: panel0,
      members: Object.keys(ids).length,
      ovKey: ovKey || '',
      cats: CATS.map(function (c) {
        return { cat: c, rows: buckets[c.key].sort(function (a, b) { return b.sortie - a.sortie || b.qte - a.qte; }) };
      }).filter(function (o) { return o.rows.length; })
    };
  }

  // ── 22/11/2026 (lot 2 V3, défaut A-59) — « Part du groupement chez nous » = nos clientes / officines du groupement en France.
  // L'ancien indicateur (« actives sur ») valait 100 % partout : on comptait nos clientes, qui ont toutes commandé.
  // Base : la carte nationale (PHARMA_FR, réconciliée par V2.reconcilePharma, la même que la Carte des groupements). Des comptes, aucun montant.
  // Officines du groupement en France = nos clientes du groupement (comptées comme la liste) + les officines NON clientes de la base nationale
  // rangées dans ce groupement. Groupement sans aucune officine non cliente connue : taille inconnue → part = null, jamais « 100 % ».
  var _grpFr = null, _grpFrRef = null, _grpFrN = -1, _grpFrV = -1;   // _grpFrV : rangement de la base (D._reconN) sur lequel le calcul a été fait
  function grpNomCanon(g) { g = String(g || '').trim(); var c = g ? canonG(g) : ''; return (!c || c === '—' || /PAS un groupement/.test(c)) ? '' : c; }
  function grpFranceIndex() {
    var D = window.PHARMA_FR;
    if (D && D.p && !D._wmlRecon && V2.reconcilePharma) { try { V2.reconcilePharma(); } catch (e) {} }   // base arrivée avant nos officines : réconciliée maintenant
    if (!D || !D.p || !D._wmlRecon) {
      if (V2.ensurePharmaFr && !V2._grpFrDemande) {
        V2._grpFrDemande = true;
        V2.ensurePharmaFr(function () {
          if (!(V2.route && V2.route.name === 'pharma')) return;
          var a = document.activeElement;   // la recherche garde son focus : on ne redessine que ce qui en dépend
          if (a && a.id === 'v2-grp-search' && typeof grMaj === 'function') grMaj(); else if (V2.render) V2.render();
        });
      }
      return null;
    }
    if (_grpFr && _grpFrRef === D && _grpFrN === D.p.length && _grpFrV === (D._reconN || 0)) return _grpFr;   // re-rangée après coup (corrections de groupement…) : on refait
    var m = {};
    for (var i = 0; i < D.p.length; i++) {
      var p = D.p[i];
      if ((D.seg[p[4]] || '').indexOf('Client') === 0) continue;   // nos clientes se comptent depuis nos propres données (V2.pharmacies)
      var g = grpNomCanon(D.grp[p[3]]); if (!g) continue;
      m[g] = (m[g] || 0) + 1;
    }
    _grpFr = m; _grpFrRef = D; _grpFrN = D.p.length; _grpFrV = D._reconN || 0;
    return m;
  }
  // nom = nom canonique affiché (groupName), clientes = nombre de nos clientes du groupement (o.nb de groupementList).
  // etat : 'attente' (base nationale pas encore là), 'inconnu' (taille du groupement inconnue), 'connu'.
  function grpPart(nom, clientes) {
    var I = grpFranceIndex();
    if (!I) return { clientes: clientes, autres: null, france: null, part: null, etat: 'attente' };
    var autres = I[nom] || 0;
    if (!autres) return { clientes: clientes, autres: 0, france: null, part: null, etat: 'inconnu' };
    var france = clientes + autres, part = clientes / france * 100;
    return { clientes: clientes, autres: autres, france: france, part: clientes > 0 ? Math.max(1, Math.round(part)) : 0, etat: 'connu' };
  }
  // Groupements de la base nationale où nous n'avons AUCUNE cliente (nomsAvecClientes = { nom: 1 }) : [{ name, autres }], du plus grand au plus petit.
  // Explique l'écart avec la Carte des groupements, qui compte tous les groupements connus en France (A-64).
  function grpSansCliente(nomsAvecClientes) {
    var I = grpFranceIndex(); if (!I) return null;
    return Object.keys(I).filter(function (g) { return !nomsAvecClientes[g]; }).map(function (g) { return { name: g, autres: I[g] }; })
      .sort(function (a, b) { return b.autres - a.autres || a.name.localeCompare(b.name, 'fr'); });
  }
  function renderGroupementsList(root) {
    var list = groupementList(), arr = !grListVu && grPret();
    var segs = GRR_TRIS.map(function (t) {
      return '<button type="button" class="grr-seg' + (grpListSort === t[0] ? ' on' : '') + '" data-tri="' + t[0] + '" aria-pressed="' + (grpListSort === t[0] ? 'true' : 'false') + '" onclick="V2.grpListSortSet(\'' + t[0] + '\')">' + t[1] + '</button>';
    }).join('');
    // Même tête que Groupements avant (titre, surtitre, UNE phrase) ; dessous, la famille de l'écran Officines : recherche, tri, liste.
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
      '<div class="v2-wrap v2-u gr-m1 grr-m' + (arr ? ' gr-ent' : '') + '" id="gr-m1">' +
        '<header class="gr-hd"><span class="gr-lu" aria-hidden="true"></span>' +
          // 26/11/2026 — planche « 22 changements », sujet 18, version 2 (choix de Will) : on arrive ici par l'accueil, le Menu ou la recherche, jamais
          // par l'onglet Officines : la barre du bas allume « Menu » et dit vrai (correction du 20/11) ; c'est le surtitre qui promettait autre chose.
          '<div class="gr-hd-t"><p class="gr-eye">Vue d\'équipe</p><h1 class="gr-h1">Groupements</h1>' +
            '<p class="gr-phrase" id="gr-phrase" aria-live="polite">' + grPhrase(list) + '</p>' +
            // 26/11/2026 (Will, planche ordinateur B15 v1) : la phrase qui explique la colonne « Part chez nous » remonte sous le titre de la page (ordinateur ; le téléphone la garde au-dessus de la liste).
            '<p class="gr-def" id="gr-def">Part chez nous : nos clientes sur les officines du groupement en France.</p></div>' +
        '</header>' +
        '<label class="grr-rech">' + ICO('search', 20, 2) +
          '<input id="v2-grp-search" type="text" aria-label="Rechercher un groupement" placeholder="Rechercher un groupement…" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search" value="' + esc(grpListSearch) + '">' +
          '<button type="button" id="v2-grp-search-x" class="v2-grp-search-x" aria-label="Effacer la recherche" onclick="V2.grpListSearchClear()"' + (grpListSearch ? '' : ' style="display:none"') + '>' + ICO('close', 16, 2) + '</button>' +
        '</label>' +
        // 26/11/2026 (Will, planche ordinateur B14 v1) : la rangée « Trier par » n'est montrée que sous 641 px, là où le tableau n'a pas de titres de colonnes (CSS).
        '<div class="grr-filtres"><span class="grr-tri-l" id="grr-tri-l">Trier par</span><div class="grr-segs" role="group" aria-labelledby="grr-tri-l">' + segs + '</div></div>' +
        '<div class="grr-tab" id="v2-grp-list-card">' + grpListBody(list) + '</div>' +
      '</div>';
    grVeille(root); if (arr) grJoue(root);
    // Recherche live : on ne redessine que la liste et la phrase pour préserver le focus et le curseur du champ.
    var inp = document.getElementById('v2-grp-search');
    if (inp) {
      inp.addEventListener('input', function () {
        grpListSearch = inp.value;
        grMaj();
        var x = document.getElementById('v2-grp-search-x');
        if (x) x.style.display = grpListSearch ? '' : 'none';
      });
    }
  }
  V2.grpListSearchClear = function () {
    grpListSearch = '';
    var inp = document.getElementById('v2-grp-search'); if (inp) inp.value = '';
    grMaj();
    var x = document.getElementById('v2-grp-search-x'); if (x) x.style.display = 'none';
    if (inp) inp.focus();
  };

  // « 0,78 € avec l'offre Sanofi (officines inscrites) » : la phrase choisie par Will (23/11/2026), la même à l'écran, dans le PDF et l'Excel.
  function mentionOffre(r, fmt) { return fmt(r.offre_prix) + ' avec l\u2019offre ' + r.offre_labo + ' (officines inscrites)'; }
  function renderGrpCatCard(o, idx, panel, ovKey) {
    var c = o.cat, key = 'g_' + c.key;
    var enc = ovKey ? encodeURIComponent(ovKey).replace(/'/g, '%27') : '';
    var collapsed = (key in grpCollapsed) ? grpCollapsed[key] : (idx !== 0);
    var head =
      '<div class="v2-cat-head" onclick="V2.grpToggleCat(\'' + c.key + '\')">' +
        '<span class="v2-cat-accent" style="background:' + c.color + '"></span>' +
        '<div class="v2-cat-titles"><div class="v2-cat-t">' + c.label +
          (c.sub ? '<span class="v2-cat-sub">' + c.sub + '</span>' : '') + '</div>' +
          '<div class="v2-cat-meta cl1-num">' + o.rows.length + ' produits</div></div>' +
        '<span class="v2-cat-chev' + (collapsed ? '' : ' open') + '">' + ICO('chev', 18) + '</span>' +
      '</div>';
    if (collapsed) return '<div class="v2-card v2-cat">' + head + '</div>';
    // 25/09/2026 — plus de plafond à 80 lignes : l'en-tête annonçait « 432 produits » et n'en montrait
    // que 80, alors que le PDF et l'Excel les donnent tous. L'écran montre ce que le document contient.
    var trs = o.rows.map(function (r, i) {
      var on = !!(selCips && selCips.has(r.cip));
      return '<tr>' +
        '<td class="num" style="color:var(--muted-2);width:30px;text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums">' + (i + 1) + '</td>' +
        '<td><span class="v2-cat-prod">' + esc(r.designation) + '</span>' + (r.froid ? ' <span class="ph-froid">FROID</span>' : '') + (r.manual ? ' <span class="ph-manual">ajouté</span>' : '') + '</td>' +
        '<td class="mono" style="color:var(--muted);font-size:13px">' + esc(r.cip) + '</td>' +
        '<td class="num cat-ip" style="color:var(--ip-blue);font-weight:700">' + (r.prix_ip > 0 ? V2.fmtEur(r.prix_ip) + (r.offre ? ' <span class="ph-offre">offre</span>' : '') : '—') +
          (r.offre_prix ? '<span class="ph-offre-avec">' + esc(mentionOffre(r, V2.fmtEur)) + '</span>' : '') + '</td>' +
        '<td class="num" style="color:var(--c-mint);font-weight:700">' + (r.remise > 0 ? r.remise + '%' : '—') + '</td>' +
        '<td class="num" style="font-weight:800;white-space:nowrap" title="' + r.sortie + ' pharmacies sur ' + (r.sur || panel) + '">' + partTxt(r, panel) + '</td>' +
        '<td style="width:46px;text-align:center"><button type="button" class="opp-add' + (on ? ' on' : '') + '" data-cip="' + esc(r.cip) + '" onclick="V2.pharmaToggleSel(this)" aria-label="Sélectionner pour le PDF">' + ICO(on ? 'check' : 'plus', 15) + '</button></td>' +
        (enc ? '<td style="width:38px;text-align:center"><button type="button" class="ph-rmprod" title="Retirer ce produit de la liste" onclick="V2.itemRemove(\'' + enc + '\',\'' + esc(r.cip) + '\')">' + ICO('close', 14, 2) + '</button></td>' : '') +
      '</tr>';
    }).join('');
    var body = '<div class="v2-cat-table-wrap"><table class="v2-table">' +
      '<thead><tr><th class="num">#</th><th>Produit</th><th>CIP</th><th class="num">Prix net</th><th class="num" title="Abandon de marge">Abandon de marge</th>' +
      '<th class="num">Part des officines qui le commandent</th><th></th>' + (enc ? '<th></th>' : '') + '</tr></thead><tbody>' + trs + '</tbody></table></div>';
    return '<div class="v2-card v2-cat open">' + head + body + '</div>';
  }

  function renderGroupementDetail(root, grpName) {
    if (!window.BENCHMARK) {
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement du catalogue…</div></div>';
      V2.loadFiles(['bench', 'sagitta']).then(function () { if (V2.route && V2.route.name !== 'pharma') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      return;
    }
    demanderCatComplet();
    if (String(selPid) !== 'GRP:' + grpName) { selPid = 'GRP:' + grpName; selCips = new Set(); }
    var data = groupementProducts(grpName, null, true);
    var total = data.cats.reduce(function (s, o) { return s + o.rows.length; }, 0);
    // ── Pharmacies membres du groupement ──
    var members = (V2.pharmacies || []).filter(function (p) {
      return groupName(p) === grpName;
    }).map(function (p) {
      var ps = pharmaSalesAll(p.id);
      return { p: p, ca: V2.sumCA(ps), active: aDesVentes(p.id), voit: V2.voitVentesDe(p.id) };
    }).sort(function (a, b) { return (b.active - a.active) || (b.ca - a.ca); });
    var memRows = members.map(function (m) {
      return '<a class="v2-row" onclick="V2.go(\'pharma\',\'' + esc(String(m.p.id)) + '\')">' +
        '<span class="v2-row-name">' + esc(m.p.name) + (m.p.ville ? ' <span style="color:var(--muted);font-weight:500">· ' + esc(m.p.ville) + '</span>' : '') + '</span>' +
        (m.active ? (m.voit ? '<span class="v2-row-val cl1-num">' + V2.fmtEur(m.ca) + '</span>' : '<span class="v2-row-meta">a commandé</span>') : '<span class="v2-row-meta">n’a pas commandé</span>') +
        '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
      '</a>';
    }).join('');
    var membersCard =
      '<div class="v2-card" id="gr-membres" style="margin-bottom:22px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pharma', 17) + 'Pharmacies du groupement</div>' +
          '<span class="v2-card-link" style="cursor:default;color:var(--muted)">' + members.length + ' officine' + (members.length > 1 ? 's' : '') + '</span></div>' +   // 22/11/2026 (A-59) : « dont N actives » valait toujours N
        (memRows ? '<p class="gr-leg">Montant à droite : chiffre d’affaires net hors taxes de chaque officine ' + (cl1PerVDe() || 'sur la période chargée') + '. Classées des actives aux non actives, puis par chiffre d’affaires.</p>' : '') +
        (memRows || '<div class="v2-empty"><div class="v2-empty-d">Aucune pharmacie de ce groupement dans vos données.</div></div>') +
      '</div>';
    var catsHtml = data.cats.length
      ? data.cats.map(function (o, i) { return renderGrpCatCard(o, i, data.panel, data.ovKey); }).join('')
      : '<div class="v2-empty"><div class="v2-empty-d">Aucun achat identifié pour ce groupement.</div></div>';
    // 03/11/2026 — l'en-tête bleu : le retour, le logo, le nom, la phrase, les trois boutons et les capsules qui mènent aux blocs
    var arr = grDetArr;
    // 22/11/2026 (A-59) : la part du groupement chez nous remplace « actives sur » (qui valait 100 % partout).
    var pt = grpPart(grpName, members.length), nM = members.length, phraseGrp = grNum(nM) + ' cliente' + (nM > 1 ? 's' : '') +
      (pt.etat === 'connu' ? ' sur ' + grNum(pt.france) + ' officines du groupement en France, soit ' + pt.part + ' %' : pt.etat === 'inconnu' ? ' · taille du groupement inconnue' : '');
    var uG = encodeURIComponent(grpName).replace(/'/g, '%27');
    var hero = '<header class="gr-hd gr-hd-d"><span class="gr-lu" aria-hidden="true"></span>' +
      '<div class="gr-id"><span class="gr-pastille">' + grpLogo(grpName, true) + '</span><div class="gr-hd-t"><p class="gr-eye">Groupement</p><h1 class="gr-h1">' + esc(grpName) + '</h1>' +
        '<p class="gr-phrase">' + phraseGrp + ' · ' + grNum(total) + ' produits différents commandés' + (/incomplet/.test(periodLabel()) ? ' · ' + periodLabel().replace(/^.*?(\()/, '$1').replace(/^\((.*)\)$/, '$1') + ' ; chiffres à lire avec prudence' : '') + '</p></div></div>' +
      '<div class="gr-acts">' +
        '<button id="v2-opp-pdf" class="v2-btn v2-btn-primary" onclick="V2.grpDownloadPdf(\'' + uG + '\')">' +
          ICO('download', 17) + 'Télécharger la liste d\'achats (PDF)' + (selCips && selCips.size ? ' <span class="cl1-bc">' + selCips.size + ' produit' + (selCips.size > 1 ? 's' : '') + ' choisi' + (selCips.size > 1 ? 's' : '') + '</span>' : '') + '</button>' +
        '<button class="v2-btn v2-btn-ghost" onclick="V2.grpDownloadXlsx(\'' + uG + '\')">' + ICO('download', 16) + 'Télécharger en Excel</button>' +
        (V2.canShareFiles && V2.canShareFiles() ? '<button class="v2-btn v2-btn-ghost" onclick="V2.grpDownloadPdf(\'' + uG + '\',\'share\')">' + ICO('spark', 16) + 'Partager la liste</button>' : '') +
      '</div>' +
      '<nav class="gr-caps" aria-label="Sections de la page">' +
        (V2.grpExperts && grpName.charAt(0) !== '—' && !V2.enGroupement() ? '<button type="button" class="gr-cap" onclick="V2.grAller(\'gr-carte\')">Voir la carte et les experts</button>' : '') +   // 30/11/2026 (Will) : v2-grp-experts.js
        '<button type="button" class="gr-cap" onclick="V2.grAller(\'gr-membres\')">Voir les pharmacies du groupement <span class="gr-cnt">' + members.length + '</span></button>' +
        '<button type="button" class="gr-cap" onclick="V2.grAller(\'gr-achats\')">Voir la liste d\'achats idéale <span class="gr-cnt">' + total + '</span></button>' +
      '</nav></header>';
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
      '<div class="v2-wrap ph-detail gr-m1 gr-det' + (arr ? ' gr-ent' : '') + '" id="gr-m1" style="--accent:var(--pil-opp)">' +
        '<button class="v2-back" style="margin-bottom:16px" onclick="V2.pharmaGroupBack()">' + ICO('back', 16) + 'Tous les groupements</button>' +
        hero +
        (V2.grpExperts ? V2.grpExperts.section(grpName, members) : '') +   // 30/11/2026 (Will) : la carte du groupement et ses experts
        membersCard +
        (V2.profil ? V2.profil.section('groupement', grpName) : '') +
        (V2.notes ? V2.notes.section('groupement', grpName) : '') +
        '<span id="gr-achats" class="gr-ancre"></span>' + sectionHead('Liste d\'achats idéale', 'les produits commandés par les officines de ce groupement, du plus commandé au moins commandé ; « Part des officines » = combien d’officines actives le commandent') +
        prodToolbar(data.ovKey) +
        catsHtml +
      '</div>' +
      pharmaCartbar();
    if (V2.profil) V2.profil.hydrate();
    if (V2.notes) V2.notes.hydrate();
    if (V2.grpExperts) V2.grpExperts.hydrate(grpName, members);

    refreshCartbar();
    grVeille(root); if (arr) grJoue(root);
  }

  // ── Handlers groupements ──
  V2.pharmaGroup = function (enc) {
    try { selGroup = decodeURIComponent(enc); } catch (e) { selGroup = enc; }
    grDetArr = true;
    // 19/09/2026 (Karine, aee2d602) — ouvrir un groupement ne changeait pas le hash :
    // le bouton PRÉCÉDENT du navigateur sortait alors carrément de l'onglet Groupements
    // au lieu d'y revenir. On pousse une entrée d'historique dédiée (même adresse) ;
    // le popstate ci-dessous la referme comme le bouton « Retour » de l'appli.
    try { history.pushState({ v2GrpDetail: true }, '', location.href); } catch (e) {}
    V2.render(); window.scrollTo(0, 0);
  };
  V2.pharmaGroupBack = function () {
    try {
      if (selGroup && window.history.state && window.history.state.v2GrpDetail) { window.history.back(); return; }
    } catch (e) {}
    selGroup = null; V2.render();
  };
  // Bouton précédent du navigateur depuis un groupement ouvert : referme le détail et
  // republie la liste — recherche (grpListSearch) et tri (grpListSort) restent en mémoire,
  // ce sont des variables de module, pas des valeurs lues dans le DOM qu'on vient de jeter.
  window.addEventListener('popstate', function () {
    if (selGroup && V2.route && V2.route.name === 'pharma') { selGroup = null; V2.render(); }
  });

  // ── Handlers LISTES personnalisées ──
  V2.pharmaListOpen = function (id) { selList = id; V2.render(); window.scrollTo(0, 0); };
  V2.pharmaListBack = function () { selList = null; V2.render(); };
  V2.pharmaListNew = function () {
    var name = (window.prompt('Nom de la liste (ex : Big pharma, Pharma PDA, Liste NR) :') || '').trim();
    if (!name) return;
    var l = { id: 'L' + (V2._lid = (V2._lid || 0) + 1) + '_' + (listsGet().length + 1) + '_' + name.replace(/\W+/g, '').slice(0, 6), name: name, ids: [] };
    listUpsert(l); selList = l.id; V2.render(); window.scrollTo(0, 0);
  };
  V2.pharmaListRename = function (id) {
    var l = listGet(id); if (!l) return;
    var name = (window.prompt('Renommer la liste :', l.name) || '').trim(); if (!name) return;
    l.name = name; listUpsert(l); V2.render();
  };
  V2.pharmaListDelete = function (id) {
    var l = listGet(id); if (!l) return;
    if (!window.confirm('Supprimer la liste « ' + l.name + ' » ? (les pharmacies ne sont pas supprimées, juste la liste)')) return;
    listsSave(listsGet().filter(function (x) { return x.id !== id; }));
    selList = null; V2.toast('Liste supprimée'); V2.render();
  };
  V2.pharmaListRemovePh = function (id, pid) {
    var l = listGet(id); if (!l) return;
    l.ids = (l.ids || []).filter(function (x) { return String(x) !== String(pid); });
    listUpsert(l); V2.render();
  };
  // — Sélecteur d'ajout de pharmacies (modale) —
  V2.pharmaListAddOpen = function (id) {
    var l = listGet(id); if (!l) return;
    plPick = { q: '', grp: '', set: {} };
    renderPickModal(l);
  };
  V2.plPickSearch = function (q) { plPick.q = q || ''; refreshPickList(); };
  V2.plPickGrp = function (g) { plPick.grp = g || ''; refreshPickList(); };
  V2.plPickToggle = function (pid) { if (plPick.set[pid]) delete plPick.set[pid]; else plPick.set[pid] = 1; refreshPickList(); refreshPickCount(); };
  V2.plPickClose = function () { var m = document.getElementById('pl-pick'); if (m && m.parentNode) m.parentNode.removeChild(m); };
  V2.plPickConfirm = function (id) {
    var l = listGet(id); if (!l) return;
    var have = {}; (l.ids || []).forEach(function (x) { have[String(x)] = 1; });
    Object.keys(plPick.set).forEach(function (pid) { if (!have[pid]) l.ids.push(pid); });
    listUpsert(l); V2.plPickClose(); V2.toast('Pharmacies ajoutées'); V2.render();
  };

  // ── Curation des produits d'une liste d'achats (retirer / ajouter) ──
  function keepScroll(fn) { var y = window.scrollY || 0; fn(); try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); } }
  V2.itemRemove = function (enc, cip) {
    var key; try { key = decodeURIComponent(enc); } catch (e) { key = enc; }
    ovRemoveProduct(key, cip);
    keepScroll(function () { V2.render(); });
    V2.toast('Produit retiré');
  };
  V2.itemRestoreAll = function (enc) {
    var key; try { key = decodeURIComponent(enc); } catch (e) { key = enc; }
    ovRestoreAll(key);
    keepScroll(function () { V2.render(); });
    V2.toast('Produits masqués réaffichés');
  };
  var prodPick = { q: '', key: '', set: null };
  V2.itemAddOpen = function (enc) {
    var key; try { key = decodeURIComponent(enc); } catch (e) { key = enc; }
    if (!window.BENCHMARK) { V2.toast('Catalogue en cours de chargement…'); V2.loadFiles(['bench']).then(function () {}); return; }
    prodPick = { q: '', key: key, set: {} };
    renderProdPick();
  };
  V2.prodPickSearch = function (q) { prodPick.q = q || ''; refreshProdList(); };
  V2.prodPickToggle = function (cip) { if (prodPick.set[cip]) delete prodPick.set[cip]; else prodPick.set[cip] = 1; refreshProdList(); refreshProdCount(); };
  V2.prodPickClose = function () { var m = document.getElementById('prod-pick'); if (m && m.parentNode) m.parentNode.removeChild(m); };
  V2.prodPickConfirm = function () {
    var k = prodPick.key, n = 0;
    Object.keys(prodPick.set).forEach(function (cip) { ovAddProduct(k, cip); n++; });
    V2.prodPickClose();
    keepScroll(function () { V2.render(); });
    if (n) V2.toast(n + ' produit' + (n > 1 ? 's' : '') + ' ajouté' + (n > 1 ? 's' : ''));
  };
  function renderProdPick() {
    var ex = document.getElementById('prod-pick'); if (ex) ex.parentNode.removeChild(ex);
    var m = document.createElement('div'); m.id = 'prod-pick'; m.className = 'pl-pick-ov';
    m.innerHTML =
      '<div class="pl-pick-card" onclick="event.stopPropagation()">' +
        '<div class="pl-pick-top"><div class="pl-pick-t">Ajouter un produit à la liste</div>' +
          '<button class="prepa-x" onclick="V2.prodPickClose()" title="Fermer">' + ICO('close', 18, 2) + '</button></div>' +
        '<div class="pl-pick-filters"><input class="pl-pick-search" placeholder="Rechercher un produit (nom ou CIP)…" oninput="V2.prodPickSearch(this.value)"></div>' +
        '<div class="pl-pick-list" id="prod-pick-list"></div>' +
        '<div class="pl-pick-foot"><span id="prod-pick-count" class="mono">0 sélectionné</span>' +
          '<button class="v2-btn v2-btn-primary" onclick="V2.prodPickConfirm()">Ajouter à la liste</button></div>' +
      '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) V2.prodPickClose(); });
    document.body.appendChild(m);
    refreshProdList(); refreshProdCount();
  }
  function refreshProdList() {
    var box = document.getElementById('prod-pick-list'); if (!box) return;
    var B = window.BENCHMARK || [], ql = (prodPick.q || '').toLowerCase().trim();
    if (ql.length < 2) { box.innerHTML = '<div style="padding:22px;text-align:center;color:var(--muted)">Tapez au moins 2 lettres pour chercher un produit du catalogue.</div>'; return; }
    var out = [], n = 0;
    for (var i = 0; i < B.length && n < 400; i++) {
      var b = B[i], hay = ((b.designation || '') + ' ' + (b.cip13 || '')).toLowerCase();
      if (hay.indexOf(ql) < 0) continue;
      var cip = String(b.cip13 || ''), sel = !!prodPick.set[cip], bp = V2.bestPrice(b), lab = bp.offre ? V2.laboOffre(b) : '', avec = '';
      if (lab) { avec = mentionOffre({ offre_prix: bp.ip, offre_labo: lab }, V2.fmtEur); bp = V2.bestPrice(b, null, true); }   // liste sans officine : prix normal + offre (Will, 23/11/2026)
      out.push('<div class="pl-pick-row" onclick="V2.prodPickToggle(\'' + esc(cip) + '\')">' +
        '<span class="pl-pick-chk' + (sel ? ' on' : '') + '">' + (sel ? ICO('check', 13, 2.4) : '') + '</span>' +
        '<div style="flex:1;min-width:0"><div class="pl-pick-n">' + esc(b.designation || cip) + '</div>' +
          '<div class="pl-pick-a">' + esc(cip) + (bp.ip != null ? ' · ' + V2.fmtEur(bp.ip) : '') + (avec ? ' · ' + esc(avec) : '') + '</div></div>' +
      '</div>'); n++;
    }
    box.innerHTML = out.join('') || '<div style="padding:22px;text-align:center;color:var(--muted)">Aucun produit trouvé.</div>';
  }
  function refreshProdCount() {
    var n = Object.keys(prodPick.set || {}).length, c = document.getElementById('prod-pick-count');
    if (c) c.textContent = n + ' sélectionné' + (n > 1 ? 's' : '');
  }
  // Générateur PDF générique « liste d'achats » (groupement OU liste perso)
  // Récap d'une officine pour le PDF (KPIs + CA/mois + commandé par tranche) — comble
  // le haut de page et donne le contexte RDV. Vide pour les PDF groupement/liste.
  function recapPdfHtml(pid) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    if (!pharma) return '';
    var sales = pharmaSales(pid);
    if (!sales.length) return '';
    var MONO = "'Geist Mono',ui-monospace,monospace";
    var ca = V2.sumCA(sales);
    var nbRefs = new Set(sales.map(function (s) { return String(s.artCode || ''); }).filter(function (c) { return c.length >= 7; })).size;
    var months = monthlyCA(sales);
    var maxM = months.reduce(function (m, x) { return Math.max(m, x.ca); }, 1);
    var bars = months.map(function (m) {
      var w = m.ca > 0 ? Math.max(4, m.ca / maxM * 100) : 0;
      return '<div style="display:flex;align-items:center;gap:9px;padding:4px 0;border-bottom:1px solid #F4F6FB">' +
        '<span style="width:30px;font-size:9px;color:#737A8C;font-weight:700">' + cap(MN_SHORT[m.month - 1]) + '</span>' +
        '<div style="flex:1;height:11px;background:#EEF1F6;border-radius:6px;overflow:hidden"><div style="height:100%;width:' + w + '%;background:linear-gradient(90deg,#0050E6,#0034A0);border-radius:6px"></div></div>' +
        '<span style="width:48px;text-align:right;font-size:9px;font-weight:700;font-family:' + MONO + ';color:#10131C">' + V2.fmtK(m.ca) + '</span>' +
      '</div>';
    }).join('');
    var oc = ownedByCat(sales);
    var trRows = CATS.map(function (c) { var b = oc.buckets[c.key]; return { c: c, refs: b.refs.size, ca: b.ca }; })
      .filter(function (r) { return r.refs > 0; }).sort(function (a, b) { return b.ca - a.ca; })
      .map(function (r, i) {
        return '<tr' + (i ? ' style="border-top:1px solid #F1F4F9"' : '') + '>' +
          '<td style="padding:3px 0;font-size:12px;font-weight:600;color:#10131C"><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:' + r.c.color + ';margin-right:6px;vertical-align:middle"></span>' + esc(r.c.label) + '</td>' +
          '<td style="padding:3px 0;text-align:right;font-size:12px;font-family:' + MONO + ';color:#737A8C">' + V2.fmtNum(r.refs) + ' réfs</td>' +
          '<td style="padding:3px 0;text-align:right;font-size:12px;font-family:' + MONO + ';font-weight:700;color:#10131C">' + V2.fmtEur(r.ca) + '</td>' +
        '</tr>';
      }).join('');
    // CA/mois : barres verticales (hauteur), le mois max mis en avant en bleu (design « Tableau dense pro »)
    var colBars = months.map(function (m) {
      var h = m.ca > 0 ? Math.max(8, Math.round(m.ca / maxM * 56)) : 0;
      var hot = m.ca >= maxM * 0.999;
      return '<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px">' +
        '<div style="font-family:' + MONO + ';font-size:8px;color:' + (hot ? '#0050E6' : '#737A8C') + ';font-weight:' + (hot ? '700' : '400') + '">' + V2.fmtK(m.ca) + '</div>' +
        '<div style="width:100%;max-width:26px;height:' + h + 'px;background:' + (hot ? '#0050E6' : '#DCE6FB') + ';border-radius:3px 3px 0 0"></div>' +
        '<div style="font-size:8px;color:#737A8C;font-weight:600">' + cap(MN_SHORT[m.month - 1]) + '</div>' +
      '</div>';
    }).join('');
    var kpiTile = function (l, v, col, accent) {
      return '<div style="flex:1;border:1px solid #E7EBF2;border-radius:8px;padding:9px 11px;background:#F7F9FC' + (accent ? ';border-left:3px solid ' + accent : '') + '">' +
        '<div style="font-size:8.5px;font-weight:700;letter-spacing:.5px;color:#737A8C;text-transform:uppercase">' + l + '</div>' +
        '<div style="font-family:' + MONO + ';font-size:17px;font-weight:700;color:' + col + ';margin-top:3px">' + v + '</div></div>';
    };
    var grpTile = '<div style="flex:1;border:1px solid #E7EBF2;border-radius:8px;padding:9px 11px;background:#F7F9FC;border-left:3px solid #0050E6">' +
      '<div style="font-size:8.5px;font-weight:700;letter-spacing:.5px;color:#737A8C;text-transform:uppercase">' + (pharma.groupement ? 'Groupement' : 'Ville') + '</div>' +
      '<div style="font-size:15px;font-weight:800;color:#0050E6;margin-top:5px;letter-spacing:-.2px">' + esc(pharma.groupement || pharma.ville || '—') + '</div></div>';
    return '<div style="page-break-inside:avoid;margin-bottom:14px">' +
      '<div style="font-size:9.5px;font-weight:800;letter-spacing:1.2px;color:#737A8C;text-transform:uppercase;margin-bottom:7px">Récap de l\'officine</div>' +
      '<div style="display:flex;gap:8px;margin-bottom:10px">' +
        kpiTile('CA cumulé', V2.fmtEur(ca), '#10131C', '') +
        kpiTile('Réf. commandées', V2.fmtNum(nbRefs), '#10131C', '') +
        grpTile +
      '</div>' +
      '<div style="display:flex;gap:8px">' +
        '<div style="flex:0 0 230px;border:1px solid #E7EBF2;border-radius:8px;padding:10px 12px">' +
          '<div style="font-size:8.5px;font-weight:800;letter-spacing:.8px;color:#737A8C;text-transform:uppercase;margin-bottom:9px">CA par mois</div>' +
          '<div style="display:flex;align-items:flex-end;gap:9px;height:74px">' + (colBars || '<div style="font-size:12px;color:#9AA1B2">—</div>') + '</div>' +
        '</div>' +
        '<div style="flex:1;border:1px solid #E7EBF2;border-radius:8px;padding:10px 12px">' +
          '<div style="font-size:8.5px;font-weight:800;letter-spacing:.8px;color:#737A8C;text-transform:uppercase;margin-bottom:8px">Ce qu\'elle commande déjà · par tranche</div>' +
          (trRows ? '<table style="width:100%;border-collapse:collapse;table-layout:fixed"><colgroup><col style="width:44%"><col style="width:28%"><col style="width:28%"></colgroup><tbody>' + trRows + '</tbody></table>' : '<div style="font-size:12px;color:#9AA1B2">Aucune commande identifiée.</div>') +
        '</div>' +
      '</div>' +
    '</div>';
  }

  // 23/09/2026 — demande de Will : le PDF officine montre aussi CE QU'ELLE COMMANDE,
  // toutes familles confondues (le top 5 par tranche ne suffisait pas), avant ses opportunités.
  var PDF_TOP_VENTES = 50;
  function topVentesData(pid) {
    var sales = pharmaSales(pid);
    if (!sales.length) return null;
    var bIdx = benchIndex(), by = {}, caTot = 0;
    // nom de secours : catalogue complet (produits absents du BENCHMARK, ventes compactes sans libellé)
    var cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null;
    sales.forEach(function (s) {
      var cip = String(s.artCode || ''); if (cip.length < 7) return;
      var e = by[cip];
      if (!e) {
        var b = bIdx.get(cip), ck = classify(b, cip);
        e = by[cip] = { cip: cip, designation: (b && b.designation) || s.artDesignation || (cc && cc[cip] && cc[cip].d) || cip, cat: CATS.filter(function (c) { return c.key === ck; })[0] || null, ca: 0, qte: 0 };
      }
      e.ca += s.mntNetHt || 0; e.qte += s.qte || 0;
    });
    var all = Object.keys(by).map(function (k) { return by[k]; }).filter(function (r) { return r.ca > 0; });
    all.forEach(function (r) { caTot += r.ca; });
    // 24/11/2026 — Will : « le top 50 volume et top 50 valeur que commande la pharma […] le volume est très intéressant ».
    // vol = les mêmes produits classés par boîtes (à boîtes égales, le plus gros CA d'abord) ; part = part de SES boîtes.
    var qteTot = 0;
    all.forEach(function (r) { if (r.qte > 0) qteTot += r.qte; });
    var rowsVol = all.filter(function (r) { return r.qte > 0; }).sort(function (a, b) { return b.qte - a.qte || b.ca - a.ca; }).slice(0, PDF_TOP_VENTES);
    all.sort(function (a, b) { return b.ca - a.ca; });
    var rows = all.slice(0, PDF_TOP_VENTES);
    if (!rows.length) return null;
    return { rows: rows, nb: all.length, caTot: caTot, caTop: rows.reduce(function (a, r) { return a + r.ca; }, 0),
      vol: rowsVol.length ? { rows: rowsVol, qteTot: qteTot, qteTop: rowsVol.reduce(function (a, r) { return a + r.qte; }, 0) } : null };
  }
  function topVentesPdfHtml(pid) {
    var t = topVentesData(pid);
    if (!t) return '';
    var MONO = "'Geist Mono',ui-monospace,monospace";
    var rows = t.rows, caTot = t.caTot, caTop = t.caTop, all = { length: t.nb };
    var COLS = '<colgroup><col style="width:5%"><col style="width:39%"><col style="width:22%"><col style="width:10%"><col style="width:14%"><col style="width:10%"></colgroup>';
    var th = function (h, al) { return '<th style="text-align:' + al + ';padding:6px 8px;font-size:8.5px;font-weight:800;letter-spacing:.6px;color:#FFFFFF;text-transform:uppercase">' + h + '</th>'; };
    var trs = rows.map(function (r, i) {
      var c = r.cat;
      return '<tr style="page-break-inside:avoid;background:' + (i % 2 ? '#F7F9FC' : '#FFFFFF') + ';border-bottom:1px solid #F1F4F9">' +
        '<td style="padding:6px 8px;font-family:' + MONO + ';font-size:9px;color:#9AA1B2">' + (i + 1) + '</td>' +
        '<td style="padding:6px 8px;font-size:12px;font-weight:700;color:#10131C">' + esc(String(r.designation).slice(0, 52)) + '</td>' +
        '<td style="padding:6px 8px;font-size:9px;color:#4A5163;white-space:nowrap;overflow:hidden;text-overflow:ellipsis"><span style="display:inline-block;width:7px;height:7px;border-radius:2px;background:' + (c ? c.color : '#C9CFDA') + ';margin-right:5px;vertical-align:middle"></span>' + esc(c ? c.label : 'Autres') + '</td>' +
        '<td style="padding:6px 8px;text-align:right;font-family:' + MONO + ';font-size:9.5px;color:#10131C">' + V2.fmtNum(r.qte) + '</td>' +
        '<td style="padding:6px 8px;text-align:right;font-family:' + MONO + ';font-size:12px;font-weight:800;color:#10131C;white-space:nowrap">' + V2.fmtEur(r.ca) + '</td>' +
        '<td style="padding:6px 8px;text-align:right;font-family:' + MONO + ';font-size:9px;color:#737A8C">' + (caTot > 0 ? (r.ca / caTot * 100).toFixed(1).replace('.', ',') + ' %' : '—') + '</td>' +
      '</tr>';
    }).join('');
    return '<div style="margin-bottom:16px">' +
      '<div style="display:flex;align-items:center;justify-content:space-between;border-top:2px solid #10131C;padding-top:9px;margin-bottom:9px;page-break-after:avoid">' +
        '<div style="font-size:12px;font-weight:800;color:#10131C">Ce qu\'elle commande <span style="color:#737A8C;font-weight:600;font-size:12px">— ses ' + rows.length + ' premiers produits, toutes familles</span></div>' +
        '<div style="font-size:9px;color:#737A8C">' + (caTot > 0 ? Math.round(caTop / caTot * 100) + ' % de son CA · ' : '') + V2.fmtNum(all.length) + ' réf. commandées</div>' +
      '</div>' +
      '<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #E7EBF2">' + COLS +
        '<thead><tr style="background:#10131C">' + th('#', 'left') + th('Produit', 'left') + th('Famille', 'left') + th('Boîtes', 'right') + th('CA HT', 'right') + th('Part', 'right') + '</tr></thead>' +
        '<tbody>' + trs + '</tbody></table>' +
    '</div>';
  }

  // 24/09/2026 — Will : les 5 styles aussi pour le PDF d'un CLIENT. Mêmes contenus que
  // recapPdfHtml + topVentesPdfHtml, en données brutes : chaque style les met en page.
  function clientPdfData(pid) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    var sales = pharma ? pharmaSales(pid) : [];
    if (!sales.length) return null;
    var oc = ownedByCat(sales);
    return {
      ca: V2.sumCA(sales),
      refs: new Set(sales.map(function (s) { return String(s.artCode || ''); }).filter(function (c) { return c.length >= 7; })).size,
      lieu: pharma.groupement ? ['Groupement', pharma.groupement] : ['Ville', pharma.ville || '—'],
      code: [pharma.code, pharma.ville].filter(function (x) { return x; }).join(' · '),
      mois: monthlyCA(sales).map(function (m) { return { m: cap(MN_SHORT[m.month - 1]), ca: m.ca }; }),
      tranches: CATS.map(function (c) { var b = oc.buckets[c.key]; return { label: c.label, color: c.color, refs: b.refs.size, ca: b.ca }; })
        .filter(function (r) { return r.refs > 0; }).sort(function (a, b) { return b.ca - a.ca; }),
      top: topVentesData(pid),
      fmtEur: V2.fmtEur, fmtK: V2.fmtK, fmtNum: V2.fmtNum
    };
  }

  function achatsPdf(title, data, useSel, mode, portraitPid, prospectNom) {
    if (typeof window.ensureHtml2Pdf !== 'function') { V2.toast('Module PDF indisponible', 'error'); return; }
    var grpName = title;
    var dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
    V2.toast('Génération du PDF…');
    function e2(v) { return (v ? v.toFixed(2).replace('.', ',') : '0,00') + ' €'; }
    // Multi-pages restauré (html2canvas auto-dimensionne sur la hauteur réelle de l'élément) :
    // plus de plafond — html2pdf pagine tout le contenu.
    var PDF_CAP = Infinity, truncated = false;
    var sections = data.cats.map(function (o) {
      var rows = (useSel && selCips) ? o.rows.filter(function (r) { return selCips.has(r.cip); }) : o.rows;
      if (rows.length > PDF_CAP) { rows = rows.slice(0, PDF_CAP); truncated = true; }
      return { cat: o.cat, rows: rows };
    }).filter(function (o) { return o.rows.length; });
    var totalProd = sections.reduce(function (s, o) { return s + o.rows.length; }, 0);
    var panel = (data.panel > 0) ? data.panel : 0;   // garde anti "x/0" dans le rendu
    if (!sections.length || !panel) { V2.toast('Aucun produit à proposer pour cette liste', 'warn'); return; }
    var MONO = "'Geist Mono',ui-monospace,monospace";
    var pharma = portraitPid ? (V2.pharmacies || []).find(function (p) { return String(p.id) === String(portraitPid); }) : null;
    var headName = pharma ? pharma.name : (prospectNom || grpName);
    var headSub = pharma ? [pharma.code, pharma.ville].filter(function (x) { return x; }).join(' · ') : (panel + ' pharmacies du panel');
    var COLS6 = '<colgroup><col style="width:34%"><col style="width:15%"><col style="width:14%"><col style="width:11%"><col style="width:15%"><col style="width:11%"></colgroup>';

    // ── Familles (en-tête de famille coloré + table dense, design "Tableau dense pro") ──
    var catHtml = sections.map(function (o) {
      var trs = o.rows.map(function (r, i) {
        var bg = (i % 2 === 1) ? '#F7F9FC' : '#FFFFFF';
        var badge = (r.froid ? ' <span style="font-size:7px;font-weight:800;color:#0086A3;background:#E3F7FB;padding:1px 5px;border-radius:4px;vertical-align:middle">FROID</span>' : '') +
          (r.offre ? ' <span style="font-size:7px;font-weight:800;color:#1E9E6A;background:#E6F6EE;padding:1px 5px;border-radius:4px;vertical-align:middle">OFFRE</span>' : '');
        return '<tr style="page-break-inside:avoid;background:' + bg + ';border-bottom:1px solid #F1F4F9">' +
          '<td style="padding:6px 8px;font-size:12px;font-weight:700;color:#10131C">' + esc((r.designation || '').slice(0, 52)) + badge +
            (r.offre_prix ? '<div style="margin-top:1px;font-size:8.5px;font-weight:700;color:#1E7A55">' + esc(mentionOffre(r, e2)) + '</div>' : '') + '</td>' +
          '<td style="padding:6px 8px;font-family:' + MONO + ';font-size:9px;color:#737A8C">' + esc(r.cip) + '</td>' +
          '<td style="padding:6px 8px;text-align:right;font-family:' + MONO + ';font-size:9.5px;color:#B6BFCE;white-space:nowrap">' + (r.prix_ht > 0 ? (r.prix_ip > 0 && r.prix_ip < r.prix_ht ? '<span style="text-decoration:line-through">' + e2(r.prix_ht) + '</span>' : e2(r.prix_ht)) : '—') + '</td>' +
          '<td style="padding:6px 8px;text-align:right;font-family:' + MONO + ';font-size:12px;font-weight:800;color:#0050E6;white-space:nowrap">' + (r.prix_ip ? e2(r.prix_ip) : '—') + '</td>' +
          '<td style="padding:6px 8px;text-align:center;font-family:' + MONO + ';font-size:9.5px;color:#10131C;white-space:nowrap">' + partTxt(r, panel) + '</td>' +
          '</tr>';
      }).join('');
      return '<div style="page-break-after:avoid;page-break-inside:avoid;margin-top:11px">' +
        '<div style="background:' + o.cat.color + ';display:flex;align-items:center;justify-content:space-between;padding:4px 10px;border-radius:5px 5px 0 0">' +
          '<span style="color:#FFFFFF;font-size:12px;font-weight:800;letter-spacing:.4px;text-transform:uppercase">' + esc(o.cat.label) + (o.cat.sub ? ' <span style="font-weight:600;color:rgba(255,255,255,.8)">· ' + esc(o.cat.sub) + '</span>' : '') + '</span>' +
          '<span style="color:rgba(255,255,255,.85);font-size:9px;font-weight:700">' + o.rows.length + ' produit' + (o.rows.length > 1 ? 's' : '') + '</span>' +
        '</div></div>' +
        '<table style="width:100%;border-collapse:collapse;table-layout:fixed;border:1px solid #E7EBF2;border-top:none">' + COLS6 +
          '<tbody>' + trs + '</tbody></table>';
    }).join('');

    var thd = function (h, al, light) { return '<th style="text-align:' + al + ';padding:6px 8px;font-size:8.5px;font-weight:800;letter-spacing:.6px;color:' + (light ? '#C7D2E6' : '#FFFFFF') + ';text-transform:uppercase">' + h + '</th>'; };

    var html = '<div style="width:794px;background:#FFFFFF;color:#10131C;font-family:Satoshi,Inter,system-ui,sans-serif;font-size:12px;line-height:1.35">' +
      // Bandeau en-tête
      '<div style="background:linear-gradient(90deg,#0034A0,#0050E6);padding:14px 22px;display:flex;align-items:center;justify-content:space-between;page-break-inside:avoid">' +
        '<div style="display:flex;align-items:center;gap:13px">' +
          '<div style="width:34px;height:34px;border-radius:8px;background:#FFFFFF;display:flex;align-items:center;justify-content:center;font-weight:800;color:#0050E6;font-size:17px;letter-spacing:-1px">IP</div>' +
          '<div><div style="color:#FFFFFF;font-size:15px;font-weight:800;line-height:1.1">Intégral Pharma</div>' +
            '<div style="color:#A9C2F5;font-size:12px;font-weight:600;letter-spacing:.4px;text-transform:uppercase;margin-top:2px">' + (pharma ? 'Ses achats · ses opportunités' : 'Liste d\'achats recommandée') + '</div></div>' +
        '</div>' +
        '<div style="text-align:right;color:#FFFFFF">' +
          '<div style="font-size:12px;font-weight:700">' + esc(headName) + '</div>' +
          '<div style="font-size:12px;color:#A9C2F5;margin-top:1px">' + esc(headSub) + '</div>' +
          '<div style="font-size:12px;color:#A9C2F5;margin-top:1px">Édité le ' + dateStr + ' · <span style="color:#FFFFFF;font-weight:700">' + totalProd + (prospectNom ? ' produits' : ' produits à pousser') + '</span></div>' +
        '</div>' +
      '</div>' +
      // Sous-bandeau référence
      '<div style="background:#10131C;padding:6px 22px;page-break-inside:avoid">' +
        '<span style="color:#C7D2E6;font-size:9.5px;font-weight:600;letter-spacing:.3px">RÉFÉRENCE — ' + esc(grpName) + ' · <span style="color:#FFFFFF">' + panel + ' pharmacies</span> · ' + (prospectNom ? 'produits les plus commandés par la référence' : 'produits commandés par la référence et absents de l\'officine') + '</span>' +
      '</div>' +
      '<div style="padding:16px 22px 20px">' +
        (portraitPid ? recapPdfHtml(portraitPid) + topVentesPdfHtml(portraitPid) : '') +
        // Titre liste + en-tête colonnes global (sombre)
        '<div style="display:flex;align-items:center;justify-content:space-between;border-top:2px solid #10131C;padding-top:9px;margin-bottom:9px;page-break-after:avoid">' +
          '<div style="font-size:12px;font-weight:800;color:#10131C">' + (prospectNom ? 'Meilleures rotations' : pharma ? 'Ses opportunités d\'achat' : 'Liste à pousser') + ' <span style="color:#737A8C;font-weight:600;font-size:12px">— ' + totalProd + ' produits, par famille</span></div>' +
          '<div style="font-size:9px;color:#737A8C">% des pharmacies = part des ' + panel + ' pharmacies de la référence qui commandent le produit</div>' +
        '</div>' +
        '<table style="width:100%;border-collapse:collapse;table-layout:fixed;page-break-after:avoid">' + COLS6 +
          '<thead><tr style="background:#10131C">' + thd('Produit', 'left') + thd('CIP13', 'left', true) + thd('PPHT', 'right') + thd('Prix net IP', 'right') + thd('% des pharmacies', 'center') + '</tr></thead></table>' +
        (catHtml || '<div style="color:#9AA1B2;padding:36px;text-align:center;font-size:12px">Aucun produit à proposer.</div>') +
        // Pied
        '<div style="margin-top:16px;padding-top:9px;border-top:1px solid #E7EBF2;display:flex;align-items:center;justify-content:space-between;page-break-inside:avoid">' +
          '<div style="font-size:8.5px;color:#737A8C;line-height:1.45"><span style="font-weight:800;color:#0050E6">Intégral Pharma</span> · Liste d\'achats recommandée — données réseau : ' + (periodLabel() || 'au ' + dateStr) + '.<br>Prix nets HT indicatifs. % des pharmacies = part des ' + panel + ' pharmacies de la référence qui commandent le produit.' + (truncated ? '<br>Top ' + PDF_CAP + ' par famille (les plus commandés) — pour cocher d\'autres produits, sélectionne-les dans l\'app avant l\'export.' : '') + '</div>' +
          '<div style="text-align:right;font-size:8.5px;color:#A8AFBE;white-space:nowrap">' + esc(grpName) + (pharma && pharma.ville ? '<br>' + esc(pharma.ville) : '') + '</div>' +
        '</div>' +
      '</div>' +
    '</div>';
    // Aperçu avant impression (sauf clic explicite "Partager" sur mobile → partage direct)
    var fn = 'Liste-' + grpName.replace(/[^A-Za-z0-9-]/g, '_') + '-' + new Date().toISOString().slice(0, 10) + '.pdf';
    var shareTitle = 'Liste d\'achats · ' + grpName;
    if (mode === 'blob') return pdfGenerate(html, fn, 'blob');
    if (mode === 'share') { pdfGenerate(html, fn, 'share', shareTitle); }
    else { V2.pdfPreview(html, fn, shareTitle); }
  }

  // Génère et télécharge/partage un PDF à partir d'un HTML 794px (réutilisable).
  // mode 'blob' : ne télécharge rien, rend une promesse de File (pour « Transmettre »).
  function pdfGenerate(html, fn, mode, shareTitle) {
    if (typeof window.ensureHtml2Pdf !== 'function') { V2.toast('Module PDF indisponible', 'error'); return; }
    V2.toast('Génération du PDF…');
    return window.ensureHtml2Pdf().then(function () {
      return (document.fonts && document.fonts.ready) ? document.fonts.ready : null;
    }).then(function () {
      try { window.scrollTo(0, 0); } catch (e) {}
      var wrap = document.createElement('div');
      wrap.style.cssText = 'position:absolute;left:0;top:0;width:794px;overflow:hidden;background:#fff;z-index:1';
      wrap.innerHTML = html; document.body.appendChild(wrap);
      var veil = document.createElement('div');
      veil.style.cssText = 'position:fixed;inset:0;background:#fff;z-index:2147483600;display:flex;align-items:center;justify-content:center;font:600 14px Satoshi,system-ui,sans-serif;color:#737A8C';
      veil.textContent = 'Génération du PDF…';
      document.body.appendChild(veil);
      // A4 en pt « arrondi » (794 × 1123 px) : en mm, html2pdf évite les coupures sur 1122 px mais découpe à 1121,5 → lignes coupées vers la p.10
      var worker = window.html2pdf().from(wrap.firstChild).set({
        filename: fn, margin: [0, 0, 0, 0], image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'pt', format: [595.5, 842.25], orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] }
      });
      function cleanup() { if (wrap.parentNode) document.body.removeChild(wrap); if (veil.parentNode) document.body.removeChild(veil); }
      if (mode === 'blob') {
        return worker.outputPdf('blob').then(function (blob) { cleanup(); return new File([blob], fn, { type: 'application/pdf' }); },
          function (e) { console.error(e); cleanup(); return null; });
      }
      if (mode === 'share' && V2.shareOrSaveBlob) {
        worker.outputPdf('blob').then(function (blob) { return V2.shareOrSaveBlob(blob, fn, shareTitle || fn); })
          .then(function () { cleanup(); V2.toast('PDF prêt à partager'); })
          .catch(function (e) { console.error(e); cleanup(); V2.toast('Erreur PDF', 'error'); });
      } else {
        worker.save().then(function () { cleanup(); V2.toast('PDF téléchargé'); })
          .catch(function (e) { console.error(e); cleanup(); V2.toast('Erreur PDF', 'error'); });
      }
    }).catch(function (e) { console.error(e); V2.toast('Module PDF indisponible — vérifiez votre connexion', 'error'); });
  }

  // Génère le PDF DEPUIS l'élément exact de l'aperçu (ce que l'utilisateur voit) -> rendu identique.
  function pdfFromSheet(fn, mode, shareTitle) {
    var sheet = document.getElementById('pdfprev-sheet');
    var inner = sheet && sheet.firstChild;
    if (!inner) { V2.toast('Aperçu introuvable', 'error'); return; }
    if (typeof window.ensureHtml2Pdf !== 'function') { V2.toast('Module PDF indisponible', 'error'); return; }
    var prevT = sheet.style.transform; sheet.style.transform = 'none';   // capture à l'échelle 1:1 (794px réels)
    V2.toast('Génération du PDF…');
    window.ensureHtml2Pdf().then(function () {
      return (document.fonts && document.fonts.ready) ? document.fonts.ready : null;
    }).then(function () {
      var worker = window.html2pdf().from(inner).set({
        filename: fn, margin: [0, 0, 0, 0], image: { type: 'jpeg', quality: 0.95 },
        html2canvas: { scale: 2, useCORS: true, backgroundColor: '#ffffff' },
        jsPDF: { unit: 'pt', format: [595.5, 842.25], orientation: 'portrait' }, pagebreak: { mode: ['css', 'legacy'], avoid: ['tr'] }
      });
      function done(msg) { sheet.style.transform = prevT; V2.toast(msg); }
      if (mode === 'share' && V2.shareOrSaveBlob) {
        worker.outputPdf('blob').then(function (blob) { return V2.shareOrSaveBlob(blob, fn, shareTitle || fn); })
          .then(function () { done('PDF prêt à partager'); }).catch(function (e) { console.error(e); done('Erreur PDF'); });
      } else {
        worker.save().then(function () { done('PDF téléchargé'); }).catch(function (e) { console.error(e); done('Erreur PDF'); });
      }
    }).catch(function (e) { console.error(e); sheet.style.transform = prevT; V2.toast('Module PDF indisponible — vérifiez votre connexion', 'error'); });
  }

  // Aperçu avant impression — modal WYSIWYG (réutilise le style .prepa-*)
  function fitPrevSheet() {
    var scroll = document.getElementById('pdfprev-scroll'), holder = document.getElementById('pdfprev-holder'), sheet = document.getElementById('pdfprev-sheet');
    if (!scroll || !holder || !sheet) return;
    var avail = scroll.clientWidth - 32; if (avail <= 0) return;
    var scale = Math.min(1, avail / 794);
    sheet.style.transform = 'scale(' + scale + ')';
    var h = sheet.firstChild ? sheet.firstChild.offsetHeight : sheet.offsetHeight;
    holder.style.width = (794 * scale) + 'px'; holder.style.height = (h * scale) + 'px';
  }
  V2.pdfPreviewClose = function () { var b = document.getElementById('pdf-prev'); if (b) b.classList.remove('open'); };
  V2.pdfPreview = function (html, fn, shareTitle) {
    var bd = document.getElementById('pdf-prev');
    if (!bd) {
      bd = document.createElement('div'); bd.id = 'pdf-prev'; bd.className = 'prepa-modal';
      bd.innerHTML = '<div class="prepa-dialog" onclick="event.stopPropagation()">' +
        '<div class="prepa-top">' +
          '<div class="prepa-tt">' + ICO('fiche', 17, 2) + ' Aperçu avant impression</div>' +
          '<button class="v2-btn v2-btn-primary" id="pdfprev-dl">' + ICO('download', 16) + ' Télécharger</button>' +
          (V2.canShareFiles && V2.canShareFiles() ? '<button class="v2-btn v2-btn-ghost" id="pdfprev-sh">' + ICO('spark', 16) + ' Partager</button>' : '') +
          '<button class="prepa-x" onclick="V2.pdfPreviewClose()" title="Fermer">' + ICO('close', 18, 2) + '</button>' +
        '</div>' +
        '<div class="prepa-scroll" id="pdfprev-scroll"><div class="prepa-holder" id="pdfprev-holder"><div class="prepa-sheet" id="pdfprev-sheet"></div></div></div>' +
      '</div>';
      bd.onclick = function () { V2.pdfPreviewClose(); };
      document.body.appendChild(bd);
    }
    bd.querySelector('#pdfprev-sheet').innerHTML = html;
    // Génère depuis un clone hors-écran positionné en top:0 (pdfGenerate) et NON
    // depuis la feuille de l'aperçu (scrollée) : évite le blanc en haut de la page 1
    // (html2canvas incluait le décalage de scroll de la modale). Même HTML = rendu identique.
    bd.querySelector('#pdfprev-dl').onclick = function () { pdfGenerate(html, fn, 'save', shareTitle); };
    var sh = bd.querySelector('#pdfprev-sh'); if (sh) sh.onclick = function () { pdfGenerate(html, fn, 'share', shareTitle); };
    bd.classList.add('open');
    requestAnimationFrame(function () { requestAnimationFrame(fitPrevSheet); });
    if (!V2._pdfPrevResize) { window.addEventListener('resize', fitPrevSheet); V2._pdfPrevResize = true; }
  };
  // 25/09/2026 — les produits absents du BENCHMARK viennent du catalogue complet (1,3 Mo, chargé
  // en différé) : un PDF lancé avant son arrivée partait sans eux. On l'attend avant tout document.
  var _catEssai = false;   // une seule attente : si le catalogue ne vient pas, le document part quand même
  function avecCatalogue(fn) {
    if (window.CATALOGUE_COMPLET || !V2.loadFiles) return fn();
    _catEssai = true;
    V2.toast('Mise à jour du catalogue…');
    V2.loadFiles(['catcomplet']).then(fn, fn);
  }
  V2.grpDownloadPdf = function (enc, mode) {
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) return avecCatalogue(function () { V2.grpDownloadPdf(enc, mode); });
    var grpName; try { grpName = decodeURIComponent(enc); } catch (e) { grpName = enc; }
    achatsPdf(grpName, groupementProducts(grpName, null, true), !!(selCips && selCips.size && selPid === 'GRP:' + grpName), mode);
  };
  V2.listDownloadPdf = function (id, mode) {
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) return avecCatalogue(function () { V2.listDownloadPdf(id, mode); });
    var l = listGet(id); if (!l) return;
    achatsPdf(l.name, productsForIds(listIdsObj(l), 'LST:' + id, null, true), !!(selCips && selCips.size && selPid === 'LST:' + id), mode);
  };
  // ── Export Excel des mêmes listes (SheetJS, chargé à la demande comme dans v2-mkt) ──
  var xlsxLoading = false;
  function ensureXLSX(cb) {
    if (window.XLSX) { cb(true); return; }
    if (xlsxLoading) { setTimeout(function () { ensureXLSX(cb); }, 250); return; }
    xlsxLoading = true;
    var s = document.createElement('script');
    s.src = 'https://cdn.sheetjs.com/xlsx-0.20.3/package/dist/xlsx.full.min.js';
    s.onload = function () { xlsxLoading = false; cb(!!window.XLSX); };
    s.onerror = function () { xlsxLoading = false; cb(false); };
    document.head.appendChild(s);
  }
  V2.ensureXLSX = ensureXLSX;   // 15/10/2026 : réutilisé par les listings face à un concurrent (v2-concurrents.js)
  // Mêmes colonnes que le PDF (Produit, CIP13, PPHT, Prix net IP, % des pharmacies) :
  // pas de colonne « abandon » — le % ne figure jamais sur un document remis.
  // mode 'blob' : ne télécharge rien, rend une promesse de File (pour « Transmettre »).
  // top (facultatif) = topVentesData(pid) : « Ce qu'elle commande » en valeur puis en volume, deux onglets en tête
  function achatsXlsx(title, data, useSel, mode, top) {
    var sections = data.cats.map(function (o) {
      var rows = (useSel && selCips) ? o.rows.filter(function (r) { return selCips.has(r.cip); }) : o.rows;
      return { cat: o.cat, rows: rows, sur: o.sur || 0 };
    }).filter(function (o) { return o.rows.length; });
    var panel = (data.panel > 0) ? data.panel : 0;
    if (!sections.length || !panel) { V2.toast('Aucun produit à proposer pour cette liste', 'warn'); return Promise.resolve(null); }
    V2.toast('Génération de l\'Excel…');
    return new Promise(function (resolve) { ensureXLSX(function (ok) {
      if (!ok || !window.XLSX) { V2.toast('Export Excel indisponible (hors ligne ?)', 'error'); resolve(null); return; }
      var dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
      var used = {};
      function sheetName(name) {
        var n = String(name).replace(/[\[\]\:\*\?\/\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28) || 'Liste';
        var base = n; var i = 2; while (used[n.toLowerCase()]) { n = (base.slice(0, 25) + ' ' + i); i++; } used[n.toLowerCase()] = 1; return n;
      }
      var wb = window.XLSX.utils.book_new();
      // 24/11/2026 — Will : le top 50 en valeur ET en volume aussi dans l'Excel (mêmes produits que le PDF client)
      var r2 = function (v) { return Math.round(v * 100) / 100; };
      var onglet = function (nom, sous, rows, vol) {
        var tot = vol ? top.vol.qteTot : top.caTot;
        var aoa = [['Intégral Pharma — Ce qu\'elle commande · ' + (vol ? 'en volume' : 'en valeur') + ' · ' + title],
          [sous + ' — éditée le ' + dateStr + (periodLabel() ? ' · ventes ' + periodLabel() : '')], [],
          ['#', 'Produit', 'CIP13', 'Famille', 'Boîtes', 'CA HT (€)', vol ? 'Part de ses boîtes' : 'Part de son CA']];
        rows.forEach(function (r, i) { aoa.push([i + 1, r.designation || String(r.cip), String(r.cip), r.cat ? r.cat.label : 'Autres', r.qte || 0, r2(r.ca || 0), tot > 0 ? (vol ? r.qte : r.ca) / tot : '']); });
        var ws = window.XLSX.utils.aoa_to_sheet(aoa);
        for (var ri = 4; ri < aoa.length; ri++) {
          var c6 = ws[window.XLSX.utils.encode_cell({ r: ri, c: 6 })]; if (c6 && c6.t === 'n') c6.z = '0.0%';
          var c5 = ws[window.XLSX.utils.encode_cell({ r: ri, c: 5 })]; if (c5) c5.z = '#,##0.00';
        }
        ws['!cols'] = [{ wch: 4 }, { wch: 48 }, { wch: 15 }, { wch: 24 }, { wch: 9 }, { wch: 12 }, { wch: 17 }];
        ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 6 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 6 } }];
        window.XLSX.utils.book_append_sheet(wb, ws, sheetName(nom));
      };
      if (top && top.rows && top.rows.length) {
        onglet('Ce qu\'elle commande · valeur', 'ses ' + top.rows.length + ' premiers produits en CA HT' + (top.caTot > 0 ? ' · ' + Math.round(top.caTop / top.caTot * 100) + ' % de son CA' : '') + ' · ' + top.nb + ' réf. commandées', top.rows, false);
        if (top.vol && top.vol.rows.length) onglet('Ce qu\'elle commande · volume', 'ses ' + top.vol.rows.length + ' premiers produits en boîtes' + (top.vol.qteTot > 0 ? ' · ' + Math.round(top.vol.qteTop / top.vol.qteTot * 100) + ' % de ses boîtes' : ''), top.vol.rows, true);
      }
      sections.forEach(function (o) {
        var head = ['#', 'Produit', 'CIP13', 'PPHT (€)', 'Prix net IP (€)', '% des pharmacies'];
        // liste sans officine (Will, 23/11/2026) : le prix d'offre Sanofi / UPSA dans une colonne à part, seulement s'il y en a un
        var avecOffre = o.rows.some(function (r) { return r.offre_prix > 0; }), der = avecOffre ? 6 : 5;
        if (avecOffre) head.push('Offre labo');
        var aoa = [
          ['Intégral Pharma — Liste d\'achats recommandée · ' + title],
          [o.cat.label + (o.cat.sub ? ' · ' + o.cat.sub : '') + ' — éditée le ' + dateStr + (periodLabel() ? ' · ventes ' + periodLabel() : '') + ' · référence ' + (o.sur || panel) + ' pharmacie' + ((o.sur || panel) > 1 ? 's' : '') + (o.sur ? ' du réseau Intégral Pharma' : '')],
          [],
          head
        ];
        o.rows.forEach(function (r, i) {
          aoa.push([
            i + 1,
            (r.designation || '') + (r.froid ? ' [FROID]' : '') + (r.offre ? ' [OFFRE]' : ''),
            String(r.cip),
            r.prix_ht > 0 ? +r.prix_ht.toFixed(2) : '',
            r.prix_ip > 0 ? +r.prix_ip.toFixed(2) : '',
            r.sortie > 0 && l1PartDes(r, panel) < 1 ? 0.005 : l1PartDes(r, panel) / 100
          ].concat(avecOffre ? [r.offre_prix > 0 ? mentionOffre(r, function (v) { return v.toFixed(2).replace('.', ',') + ' €'; }) : ''] : []));
        });
        var ws = window.XLSX.utils.aoa_to_sheet(aoa);
        for (var ri = 4; ri < aoa.length; ri++) { var cl = ws[window.XLSX.utils.encode_cell({ r: ri, c: 5 })]; if (cl) cl.z = '[=0]0%;[<0.01]"< 1 %";0%'; }
        ws['!cols'] = [{ wch: 4 }, { wch: 48 }, { wch: 15 }, { wch: 10 }, { wch: 14 }, { wch: 17 }].concat(avecOffre ? [{ wch: 52 }] : []);
        ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: der } }, { s: { r: 1, c: 0 }, e: { r: 1, c: der } }];
        window.XLSX.utils.book_append_sheet(wb, ws, sheetName(o.cat.label));
      });
      var fn = 'Liste-' + String(title).replace(/[^A-Za-z0-9-]/g, '_') + '-' + new Date().toISOString().slice(0, 10) + '.xlsx';
      if (mode === 'blob') { resolve(new File([window.XLSX.write(wb, { bookType: 'xlsx', type: 'array' })], fn, { type: txMime(fn) })); return; }
      window.XLSX.writeFile(wb, fn);
      V2.toast('Excel téléchargé');
      resolve(null);
    }); });
  }
  // ── 25/09/2026 — grossistes et génériqueurs PROBABLES (demande de Will : « le remplir avec ce qui
  // est sûrement le cas, avec les données qu'on a à dispo et les probabilités »). Une case vide
  // prend la valeur la plus fréquente chez les officines du même groupement, sinon du même
  // département. Jamais tiré des ventes Intégral : testé le 01/09, juste 1 fois sur 10.
  // obs : [{ id, grp, dep, gros1, gros2, gen1, gen2 }] — toutes les officines connues de l'app.
  // Rend { id: { gros1: { nom, pct, ou, k, n }, ... } } pour les cases VIDES seulement.
  // pct = taux de réussite MESURÉ à l'aveugle sur les officines dont on connaît la réponse
  // (on cache leur valeur, on devine, on compare), par niveau (groupement / département) et
  // par tranche de majorité, plafonné par la part majoritaire elle-même — la part seule surestime
  // (mesuré le 25/09 : « 94 % du groupement » = juste 85 fois sur 100).
  function deduitProbables(obs) {
    function sans(s) { return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase(); }
    function famGros(v) {
      var u = sans(v);
      if (!u || /INTEGRAL|AUTRE|TOUS|GIPHAR|^\?/.test(u)) return '';
      if (/ALLIANCE/.test(u)) return 'ALLIANCE'; if (/CERP/.test(u)) return 'CERP'; if (/OCP/.test(u)) return 'OCP';
      if (/PHOENIX/.test(u)) return 'PHOENIX'; if (/CEDP/.test(u)) return 'CEDP'; if (/SAGITTA/.test(u)) return 'SAGITTA';
      return u.replace(/[^A-Z0-9]/g, '');
    }
    function famGen(v) {
      var u = sans(v);
      if (!u || /AUTRE|TOUS|^\?/.test(u)) return '';
      if (/VIATRIS|MYLAN/.test(u)) return 'VIATRIS'; if (/BIOGARAN/.test(u)) return 'BIOGARAN'; if (/TEVA/.test(u)) return 'TEVA';
      if (/SANDOZ/.test(u)) return 'SANDOZ'; if (/ZENTIVA/.test(u)) return 'ZENTIVA'; if (/ARROW/.test(u)) return 'ARROW';
      if (/^EG\b/.test(u)) return 'EG'; if (/CRISTERS/.test(u)) return 'CRISTERS';
      return u.replace(/[^A-Z0-9]/g, '');
    }
    var CH = [['gros1', '', famGros], ['gros2', 'gros1', famGros], ['gen1', '', famGen], ['gen2', 'gen1', famGen]];
    var parGrp = {}, parDep = {};
    obs.forEach(function (o) {
      if (o.grp) (parGrp[o.grp] || (parGrp[o.grp] = [])).push(o);
      if (o.dep) (parDep[o.dep] || (parDep[o.dep] = [])).push(o);
    });
    function top(lot, champ, fam, soi, exclu) {
      var n = 0, c = {}, lib = {};
      lot.forEach(function (o) {
        if (o === soi) return; var f = fam(o[champ]); if (!f || f === exclu) return;
        n++; c[f] = (c[f] || 0) + 1; var l = lib[f] || (lib[f] = {}); l[o[champ]] = (l[o[champ]] || 0) + 1;
      });
      var best = ''; Object.keys(c).forEach(function (f) { if (!best || c[f] > c[best]) best = f; });
      if (!best) return null;
      var l = lib[best], nom = ''; Object.keys(l).forEach(function (k) { if (!nom || l[k] > l[nom]) nom = k; });
      return { nom: nom, fam: best, k: c[best], n: n };
    }
    // devine un champ pour une officine : son groupement (≥ 3 officines connues), sinon son département (≥ 5)
    function devine(o, ch, prec) {
      var exclu = ch[1] ? ch[2](prec) : '', t = null, ou = '';
      if (o.grp && parGrp[o.grp]) { t = top(parGrp[o.grp], ch[0], ch[2], o, exclu); ou = 'groupement'; if (t && t.n < 3) t = null; }
      if (!t && o.dep && parDep[o.dep]) { t = top(parDep[o.dep], ch[0], ch[2], o, exclu); ou = 'département'; if (t && t.n < 5) t = null; }
      if (!t) return null;
      var p = t.k / t.n; t.ou = ou; t.tranche = ou + (p >= 0.8 ? 3 : p >= 0.6 ? 2 : 1);
      return t;
    }
    // étalonnage à l'aveugle, champ par champ et tranche par tranche
    var eta = {};
    CH.forEach(function (ch) {
      var m = eta[ch[0]] = {};
      obs.forEach(function (o) {
        if (!ch[2](o[ch[0]])) return;
        var t = devine(o, ch, ch[1] ? o[ch[1]] : ''); if (!t) return;
        var s = m[t.tranche] || (m[t.tranche] = { n: 0, ok: 0 }); s.n++; if (t.fam === ch[2](o[ch[0]])) s.ok++;
      });
    });
    var res = {};
    obs.forEach(function (o) {
      var r = {};
      CH.forEach(function (ch) {
        if (o[ch[0]]) return;
        var prec = ch[1] ? (o[ch[1]] || (r[ch[1]] || {}).nom) : '';
        var t = devine(o, ch, prec); if (!t) return;
        var s = eta[ch[0]][t.tranche];
        if (!s || s.n < 10) return;                     // tranche jamais vérifiée : on ne devine pas
        // le plus prudent des deux : le taux mesuré de la tranche, ou la part réelle (« 3 sur 8 » ne s'affiche jamais « 80 % »)
        var pct = Math.min(Math.round(100 * s.ok / s.n), Math.round(100 * t.k / t.n));
        if (pct < 40) return;                           // moins de 4 chances sur 10 : case laissée vide
        r[ch[0]] = { nom: t.nom, pct: pct, ou: t.ou, k: t.k, n: t.n };
      });
      if (Object.keys(r).length) res[o.id] = r;
    });
    res._etalonnage = eta;
    return res;
  }
  // ── 25/09/2026 — « Mes clients » en Excel (demande de Will : Karine doit pouvoir extraire
  // son fichier clients elle-même). Mêmes officines que la liste à l'écran (filtre commercial +
  // recherche), mêmes colonnes que le fichier fait à la main le 25/09, sans SIREN ni clé PharmaML.
  // Ventes : celles que la session voit déjà (V2.voitVentesDe), mois lus dans les données.
  V2.pharmaClientsXlsx = function () {
    var q = searchQuery.trim().toLowerCase();
    var noms = ofNoms();   // 23/11/2026 — le même périmètre que la liste (« Mon secteur » compris)
    var c = V2.sb && V2.sb();
    V2.toast('Préparation de l\'Excel…');
    var socle = Promise.all([
      V2.loadFiles ? V2.loadFiles(['clientsactifs', 'officinesinfos']).catch(function () {}) : null,
      V2.profil ? V2.profil.loadScope('client') : [],
      V2.profil ? V2.profil.loadScope('override') : []
    ]);
    var phs = [];
    socle.then(function (res) {
      // Qui suit l'officine : la base clients fait foi (colonne commercial, en code : KV, ALH…).
      // L'app nomme les commerciaux par leur prénom : le code d'un prénom est celui qu'il porte
      // le plus souvent dans la base. Sans base pour l'officine → son commercial dans les ventes.
      var CA = (window.CLIENTS_ACTIFS || {}).d || {}, compte = {};
      (V2.pharmacies || []).forEach(function (p) {
        var cd = (CA[String(p.id)] || [])[7]; if (!cd) return;
        (p.comms || []).forEach(function (n) { var m = compte[n] || (compte[n] = {}); m[cd] = (m[cd] || 0) + 1; });
      });
      var codes = {};
      noms.forEach(function (n) { var m = compte[n] || {}, best = ''; Object.keys(m).forEach(function (k) { if (!best || m[k] > m[best]) best = k; }); if (best) codes[best] = 1; });
      var vu = {};
      function garde(id, p) {
        if (/EX/.test(id)) return false;   // ancien code d'une officine : ses ventes sont rattachées plus bas
        var cd = (CA[id] || [])[7];
        if (noms.length) { if (cd ? !codes[cd] : !(p && (p.comms || []).some(function (n) { return noms.indexOf(n) >= 0; }))) return false; }
        return true;
      }
      (V2.pharmacies || []).forEach(function (p) { var id = String(p.id); if (!vu[id] && garde(id, p)) { vu[id] = 1; phs.push(p); } });
      // officines de la base sans vente cette année (absentes de la liste des ventes)
      // (nom lu dans l'annuaire national de la carte, p[13] = CIP, p[6] = nom)
      var nomFr = {};
      if (noms.length && window.PHARMA_FR && PHARMA_FR.p) PHARMA_FR.p.forEach(function (x) { if (x[13]) nomFr[String(x[13]).replace(/[^0-9]/g, '')] = x[6]; });
      if (noms.length) Object.keys(codes).length && Object.keys(CA).forEach(function (id) {
        if (!vu[id] && codes[CA[id][7]]) { vu[id] = 1; phs.push({ id: id, name: nomFr[id] || '', comms: [], cp: CA[id][12] || '', ville: CA[id][13] || '' }); }
      });
      if (q) phs = phs.filter(function (p) { return (p.name || '').toLowerCase().indexOf(q) >= 0; });
      var ids = phs.map(function (p) { return String(p.id); });
      if (!c || !ids.length) return res.concat([[]]);
      var out = [], lots = [];
      for (var i = 0; i < ids.length; i += 150) lots.push(ids.slice(i, i + 150));
      return Promise.all(lots.map(function (lot) {
        return c.from('notes').select('scope_id,author_name,body,created_at').eq('scope_type', 'client').in('scope_id', lot)
          .then(function (r) { if (!r.error && r.data) out = out.concat(r.data); });
      })).then(function () { return res.concat([out]); }).catch(function () { return res.concat([out]); });
    }).then(function (res) {
      if (!phs.length) { V2.toast('Aucune officine à extraire', 'warn'); return; }
      var prof = {}, over = {}, notes = {};
      (res[1] || []).forEach(function (x) { prof[x.sid] = x.data || {}; });
      (res[2] || []).forEach(function (x) { over[x.sid] = x.data || {}; });
      (res[3] || []).forEach(function (n) { (notes[n.scope_id] || (notes[n.scope_id] = [])).push(n); });
      ensureXLSX(function (ok) {
        if (!ok || !window.XLSX) { V2.toast('Export Excel indisponible (hors ligne ?)', 'error'); return; }
        var CA = (window.CLIENTS_ACTIFS || {}).d || {}, OI = window.OFFICINES_INFOS || {};
        // Toutes les officines connues (base clients + fiches saisies) nourrissent les probables
        function cleGrp(v) { return String(v || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
        var connues = {};
        Object.keys(CA).forEach(function (id) { connues[id] = 1; });
        Object.keys(prof).forEach(function (id) { connues[id] = 1; });
        var probables = deduitProbables(Object.keys(connues).map(function (id) {
          var b = CA[id] || [], pr = prof[id] || {}, ov = over[id] || {};
          var gs = String(b[10] || '').split('/').map(function (g) { return g.trim(); }).filter(Boolean);
          return { id: id, grp: cleGrp(pr.groupement || ov.groupement || b[6]), dep: String(pr.cp || b[12] || '').slice(0, 2),
            gros1: pr.gros1 || b[18] || '', gros2: pr.gros2 || '', gen1: pr.gen1 || gs[0] || '', gen2: pr.gen2 || gs[1] || '' };
        }));
        var MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
        // 14/10/2026 — année 2027 : les mois sont rangés par année × 12 + mois − 1, chaque colonne porte SON année.
        var moisVus = {}, an = V2.AN0;
        (V2.sales || []).forEach(function (s) { if (s.month) { moisVus[(+s.year || an) * 12 + s.month - 1] = 1; if (s.year && s.year > an) an = s.year; } });
        var mois = Object.keys(moisVus).map(Number).sort(function (a, b) { return a - b; });
        var periode = mois.length ? MN[mois[0] % 12] + '-' + MN[mois[mois.length - 1] % 12] : '';
        var anTitre = mois.length && Math.floor(mois[0] / 12) !== Math.floor(mois[mois.length - 1] / 12) ? Math.floor(mois[0] / 12) + '-' + Math.floor(mois[mois.length - 1] / 12) : String(an);
        function fr(d) { d = String(d || ''); var m = d.match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? m[3] + '/' + m[2] + '/' + m[1] : d; }
        // 14/10/2026 — « Notre marge » en colonnes AJOUTÉES À LA FIN (après les notes) : aucun index en dur ne bouge.
        var NMx = V2.notreMarge, nmOn = !!(NMx && NMx.dispo()), mvx = moisVentes();
        var nmRes = {}, nmFams = [];
        if (nmOn && mvx.du) {
          phs.forEach(function (p) { nmRes[String(p.id)] = V2.voitVentesDe(p.id) ? NMx.somme({ pid: String(p.id), comms: V2.commFilter ? [V2.commFilter] : null, du: mvx.du, au: mvx.au }) : null; });
          nmFams = NMx.FAMILLES.filter(function (f) { return Object.keys(nmRes).some(function (id) { return nmRes[id] && Math.round(nmRes[id].fam[f] * 100) !== 0; }); });
        } else nmOn = false;
        var head = ['CIP', 'Pharmacie', 'Nom commercial (annuaire)', 'Adresse', 'CP', 'Ville', 'UGA', 'Téléphone',
          'Portable / tél. perso', 'Fax', 'Mail', 'Titulaire (contact)', 'Fonction', 'Dirigeant(s) déclaré(s)',
          'Pharmaciens RPPS (titulaires / adjoints)', 'Ouverture ou reprise', 'Groupement', 'Livrée par', 'LGO', 'Robot',
          'Grossiste 1', 'Grossiste 2', 'Grossiste 3 / autre', 'Génériqueur 1', 'Génériqueur 2', 'Génériqueur 3', 'Biosimilaires',
          'Grossistes / génériqueurs probables : d\'où ça vient']
          .concat(mois.map(function (m) { return 'CA HT ' + MN[m % 12] + ' ' + Math.floor(m / 12); }))
          .concat(['CA HT ' + anTitre + (periode ? ' (' + periode + ')' : ''), 'Nb de produits différents',
            'À savoir', 'Vente du fonds (BODACC)', 'Procédure collective (BODACC)', 'Dernière note', 'Notes de l\'équipe (plus récente en premier)'])
          .concat(nmOn ? ['Notre marge (estimation à fin ' + NMx.nomMoisLong(NMx.jusqua()) + ')'].concat(nmFams.map(function (f) { return 'Notre marge : ' + NMx.LIBELLES[f]; })) : []);
        var rows = phs.map(function (p) {
          var id = String(p.id), b = CA[id] || [], o = OI[id] || [], pr = prof[id] || {}, ov = over[id] || {};
          var gens = String(b[10] || '').split('/').map(function (g) { return g.trim(); }).filter(Boolean);
          var parMois = {}, refs = {}, tot = 0;
          pharmaSales(id).concat(pharmaSales('EX' + id), pharmaSales(id + 'EX')).forEach(function (s) { var km = (+s.year || an) * 12 + s.month - 1; parMois[km] = (parMois[km] || 0) + (s.mntNetHt || 0); tot += s.mntNetHt || 0; if (s.artCode) refs[s.artCode] = 1; });
          var savoir = [];
          if (o[6] === 'C') savoir.push('Société déclarée cessée' + (o[7] ? ' le ' + fr(o[7]) : '') + ' — reprise probable ou à vérifier');
          if (o[9] === 'R') savoir.push('Un dirigeant a 62 ans ou plus (départ en retraite possible)');
          if (o[10]) savoir.push('Dirige aussi : ' + String(o[10]).split(',').map(function (x) { return x.trim(); }).join(', '));
          var vf = '', pc = '', rp = '';
          if (o[11]) { var a = String(o[11]).split('|'); vf = (a[0] === 'A' ? 'Rachat' : 'Vente') + ' du fonds le ' + fr(a[1]) + (/^\d+$/.test(a[2] || '') ? ' pour ' + Number(a[2]).toLocaleString('fr-FR').replace(/\s/g, ' ') + ' €' : ''); }
          if (o[12]) { var e = String(o[12]).split('|'); pc = fr(e[0]) + ' — ' + (e[1] || ''); }
          if (o[13]) { var r = String(o[13]).split('|'); rp = r[0] + ' / ' + (r[1] || ''); }
          // case vide → valeur probable, écrite « CERP Rouen (probable à 86 %) », et d'où elle vient
          var pb = probables[id] || {}, pourquoi = [];
          function ou(champ, lib, sure) {
            if (sure) return sure;
            var d = pb[champ]; if (!d) return '';
            pourquoi.push(lib + ' : ' + d.k + ' officine' + (d.k > 1 ? 's' : '') + ' sur ' + d.n + ' du même ' + d.ou);
            return d.nom + ' (probable à ' + d.pct + ' %)';
          }
          var ns = (notes[id] || []).slice().sort(function (x, y) { return String(y.created_at).localeCompare(String(x.created_at)); });
          return [id, ov.nom || p.name || o[8] || '', o[8] || '', pr.adresse || b[11] || o[0] || '', pr.cp || b[12] || p.cp || '', pr.ville || b[13] || p.ville || '',
            b[8] || '', pr.tel || b[0] || o[1] || p.tel || '', pr.tel_perso || b[1] || '', b[15] || o[2] || '', pr.email || b[2] || '',
            pr.titulaire || ov.titulaire || b[3] || '', b[4] || '', o[6] !== 'C' ? (o[5] || '') : '', rp, fr(o[4]),
            (V2.canonGrp ? V2.canonGrp(pr.groupement || ov.groupement || b[6] || p.groupement || '') : (pr.groupement || ov.groupement || b[6] || p.groupement || '')), b[16] || '', pr.lgo || b[5] || '', pr.robot || '',
            ou('gros1', 'Grossiste 1', pr.gros1 || b[18]), ou('gros2', 'Grossiste 2', pr.gros2), [pr.gros3, pr.gros4].filter(Boolean).join(' / '),
            ou('gen1', 'Génériqueur 1', pr.gen1 || gens[0]), ou('gen2', 'Génériqueur 2', pr.gen2 || gens[1]), pr.gen3 || gens.slice(2).join(' / '), pr.biosim || '',
            pourquoi.join('\n')]
            .concat(mois.map(function (m) { return parMois[m] ? Math.round(parMois[m] * 100) / 100 : 0; }))
            .concat([Math.round(tot * 100) / 100, Object.keys(refs).length, savoir.join('\n'), vf, pc,
              ns.length ? fr(ns[0].created_at) : '',
              ns.map(function (n) { return fr(n.created_at) + ' · ' + (n.author_name || '—') + ' : ' + String(n.body || '').trim(); }).join('\n')])
            .concat(nmOn ? (function () {
              var q = nmRes[id];   // null : officine d'un collègue → cases vides
              return [q ? q.tot : ''].concat(nmFams.map(function (f) { return q ? q.fam[f] : ''; }));
            })() : []);
        });
        var iTot = 28 + mois.length;
        rows.sort(function (x, y) { return (y[iTot] || 0) - (x[iTot] || 0); });
        var qui = V2.commFilter || (V2.mesComms ? V2.mesComms()[0] : '') || '';
        var dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
        var titre = 'Mes clients' + (qui ? ' · ' + qui : '') + ' · ' + rows.length + ' officine' + (rows.length > 1 ? 's' : '') +
          ' · extraction du ' + dateStr + ' · classées par chiffre d\'affaires' + (periode ? ' · ventes ' + periode + ' ' + an : '');
        var totaux = ['', 'TOTAL'].concat(new Array(26).fill('')).concat(mois.map(function (m, j) {
          return Math.round(rows.reduce(function (s, r) { return s + (r[28 + j] || 0); }, 0) * 100) / 100;
        })).concat([Math.round(rows.reduce(function (s, r) { return s + (r[iTot] || 0); }, 0) * 100) / 100]);
        // Ligne TOTAL : « Notre marge » et ses familles s'additionnent comme le CA (choix de Will, 14/10/2026) ;
        // une case vide (officine d'un collègue) compte pour 0.
        var iNm = head.length - 1 - nmFams.length;
        if (nmOn) {
          while (totaux.length < iNm) totaux.push('');
          for (var kn = 0; kn <= nmFams.length; kn++) totaux.push(Math.round(rows.reduce(function (s, r) { return s + (+r[iNm + kn] || 0); }, 0) * 100) / 100);
        }
        var ws = window.XLSX.utils.aoa_to_sheet([[titre], head].concat(rows).concat([totaux]));
        var larg = [9, 30, 24, 30, 7, 20, 8, 14, 14, 14, 30, 26, 11, 28, 12, 12, 18, 10, 16, 12, 14, 14, 16, 14, 14, 14, 14, 40]
          .concat(mois.map(function () { return 11; })).concat([13, 10, 34, 26, 26, 12, 80]);
        ws['!cols'] = larg.map(function (w) { return { wch: w }; });
        ws['!autofilter'] = { ref: window.XLSX.utils.encode_range({ s: { r: 1, c: 0 }, e: { r: rows.length + 1, c: head.length - 1 } }) };
        ws['!freeze'] = { xSplit: 2, ySplit: 2 };
        for (var ri = 2; ri <= rows.length + 2; ri++) for (var ci = 28; ci <= iTot; ci++) {
          var cell = ws[window.XLSX.utils.encode_cell({ r: ri, c: ci })]; if (cell && cell.t === 'n') cell.z = '# ##0 €';
        }
        if (nmOn) {
          for (var rn = 2; rn <= rows.length + 2; rn++) for (var cn = iNm; cn <= head.length - 1; cn++) {
            var cellN = ws[window.XLSX.utils.encode_cell({ r: rn, c: cn })]; if (cellN && cellN.t === 'n') cellN.z = '# ##0 €';
          }
          ws['!cols'] = ws['!cols'].concat([{ wch: 22 }].concat(nmFams.map(function () { return { wch: 18 }; })));
        }
        var wb = window.XLSX.utils.book_new();
        window.XLSX.utils.book_append_sheet(wb, ws, 'Mes clients');
        window.XLSX.writeFile(wb, 'Mes-clients' + (qui ? '-' + String(qui).replace(/[^A-Za-z0-9-]/g, '_') : '') + '-' + new Date().toISOString().slice(0, 10) + '.xlsx');
        V2.toast('Excel téléchargé · ' + rows.length + ' officine' + (rows.length > 1 ? 's' : ''));
      });
    });
  };
  V2.grpDownloadXlsx = function (enc) {
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) return avecCatalogue(function () { V2.grpDownloadXlsx(enc); });
    var grpName; try { grpName = decodeURIComponent(enc); } catch (e) { grpName = enc; }
    achatsXlsx(grpName, groupementProducts(grpName, null, true), !!(selCips && selCips.size && selPid === 'GRP:' + grpName));
  };
  V2.listDownloadXlsx = function (id) {
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) return avecCatalogue(function () { V2.listDownloadXlsx(id); });
    var l = listGet(id); if (!l) return;
    achatsXlsx(l.name, productsForIds(listIdsObj(l), 'LST:' + id, null, true), !!(selCips && selCips.size && selPid === 'LST:' + id));
  };
  // PDF officine = liste d'achats PURE (même format que le groupement, SANS récap RDV).
  // scope = 'reseau' (réf. réseau IP) | 'groupement' (réf. son groupement). Toute la liste.
  V2.pharmaListPdf = function (pid, scope, mode) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    var prospect = (!pharma && tx.pid === String(pid)) ? (tx.nom || 'Officine') : '';
    if (!pharma && !prospect) { V2.toast('Pharmacie introuvable', 'error'); return; }
    if (!window.BENCHMARK) { V2.toast('Catalogue en cours de chargement…'); V2.loadFiles(['bench', 'sagitta']).then(function () {}); return; }
    scope = (scope === 'groupement') ? 'groupement' : 'reseau';
    // Prospect (21/09/2026) : rien d'acheté chez nous, donc la liste ENTIÈRE — celle de son
    // groupement (la même que l'écran Groupements) ou les meilleures rotations du réseau.
    if (prospect && !window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) { _catEssai = true; return V2.loadFiles(['catcomplet']).then(function () { return V2.pharmaListPdf(pid, scope, mode); }, function () { return V2.pharmaListPdf(pid, scope, mode); }); }
    if (prospect) {
      // 23/09/2026 : 5 styles au choix et pages découpées par nous (v2-pdf-prospect.js)
      if (V2.prospectPdf) {
        return V2.prospectPdf(scope === 'groupement' ? groupementProducts(tx.grp) : buildRecoCats(pid, 'reseau'),
          { nom: prospect, ref: scope === 'groupement' ? tx.grp : reseauLbl(), reseau: scope !== 'groupement', pid: pid }, mode);
      }
      return (scope === 'groupement')
        ? achatsPdf(tx.grp, groupementProducts(tx.grp), false, mode, null, prospect)
        : achatsPdf(reseauLbl(), buildRecoCats(pid, 'reseau'), false, mode, null, prospect);
    }
    var label = (scope === 'groupement') ? (groupementPids(pid).name || 'Groupement') : reseauLbl();
    var faire = function () {
      var data = recoListe(pid, scope);   // 24/11/2026 : calculée APRÈS le catalogue complet (nouveautés hors BENCHMARK)
      if (V2.prospectPdf) {
        return V2.prospectPdf(data, { nom: pharma.name, ref: label, reseau: scope !== 'groupement', client: clientPdfData(pid), fichier: pharma.name + ' — ' + label,
          maxPages: 10, pid: pid }, mode);   // Will, 24/09/2026 : 8-10 pages maximum
      }
      return achatsPdf(pharma.name + ' — ' + label, data, false, mode, pid);
    };
    // « Ce qu'elle commande » nomme ses produits hors BENCHMARK via le catalogue complet (différé)
    if (!window.CATALOGUE_COMPLET && V2.loadFiles) return V2.loadFiles(['catcomplet']).then(faire, faire);
    return faire();
  };
  // 09/10/2026 — le même listing en Excel (demande de Will) : mêmes produits que l'écran et le PDF,
  // mêmes colonnes que l'Excel des groupements. Toute la liste, là où le PDF client s'arrête à 10 pages.
  V2.pharmaListXlsx = function (pid, scope, mode) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    var prospect = (!pharma && tx.pid === String(pid)) ? (tx.nom || 'Officine') : '';
    if (!pharma && !prospect) { V2.toast('Pharmacie introuvable', 'error'); return Promise.resolve(null); }
    if (!window.BENCHMARK) { V2.toast('Catalogue en cours de chargement…'); V2.loadFiles(['bench', 'sagitta']).then(function () {}); return Promise.resolve(null); }
    // 24/11/2026 — les nouveautés hors BENCHMARK (EasyDrip…) prennent nom et prix dans le catalogue complet : on l'attend une fois
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) { _catEssai = true; return V2.loadFiles(['catcomplet']).then(function () { return V2.pharmaListXlsx(pid, scope, mode); }, function () { return V2.pharmaListXlsx(pid, scope, mode); }); }
    var grp = (scope === 'groupement');
    var data = prospect ? (grp ? groupementProducts(tx.grp) : buildRecoCats(pid, 'reseau')) : recoListe(pid, grp ? 'groupement' : 'reseau');
    var ref = grp ? (prospect ? tx.grp : (groupementPids(pid).name || 'Groupement')) : reseauLbl();
    // 24/11/2026 — Will : « Ce qu'elle commande » en valeur et en volume aussi dans l'Excel (deux onglets en tête), comme dans le PDF
    return achatsXlsx((prospect || pharma.name) + ' — ' + ref, data, false, mode, prospect ? null : topVentesData(pid));
  };

  // 24/11/2026 — Will : « il faudra aussi que le commercial puisse extraire toutes les ventes de la pharma si il le souhaite ».
  // Un Excel, deux onglets, lecture seule (rien n'est écrit nulle part) :
  //  · « Par produit » : toutes ses références, classées par CA HT, avec boîtes, parts, et les boîtes de chaque mois (filtre automatique) ;
  //  · « Ligne par ligne » : chaque ligne de vente telle qu'elle est reçue (mois, produit, CIP13, boîtes, prix net unitaire, CA HT), retours compris.
  // Toutes ses ventes, tous commerciaux (pharmaSalesAll). Officine d'un collègue dont les ventes sont masquées : refusé.
  V2.pharmaVentesXlsx = function (pid, mode) {
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === String(pid); });
    if (!pharma) { V2.toast('Pharmacie introuvable', 'error'); return Promise.resolve(null); }
    if (V2.voitVentesDe && !V2.voitVentesDe(pid)) { V2.toast('Ses ventes sont réservées à son commercial', 'warn'); return Promise.resolve(null); }
    // les produits hors BENCHMARK prennent leur nom dans le catalogue complet : on l'attend une fois
    if (!window.CATALOGUE_COMPLET && V2.loadFiles && !_catEssai) { _catEssai = true; var re = function () { return V2.pharmaVentesXlsx(pid, mode); }; return V2.loadFiles(['catcomplet']).then(re, re); }
    var sales = pharmaSalesAll(pid).filter(function (s) { return String(s.artCode || '').length >= 7; });   // tous commerciaux, quel que soit le filtre affiché
    if (!sales.length) { V2.toast('Aucune vente sur la période', 'warn'); return Promise.resolve(null); }
    var bIdx = benchIndex(), cc = V2.produits && V2.produits.catalogueIndex ? V2.produits.catalogueIndex() : null;
    var by = {}, mn = Infinity, mx = -Infinity, caTot = 0, qteTot = 0;
    sales.forEach(function (s) {
      var cip = String(s.artCode), e = by[cip];
      if (!e) {
        var b = bIdx.get(cip), ck = classify(b, cip), ct = CATS.filter(function (c) { return c.key === ck; })[0];
        e = by[cip] = { cip: cip, d: (b && b.designation) || s.artDesignation || (cc && cc[cip] && cc[cip].d) || cip, fam: ct ? ct.label : 'Autres', ca: 0, qte: 0, m: {} };
      }
      e.ca += s.mntNetHt || 0; e.qte += s.qte || 0; caTot += s.mntNetHt || 0; qteTot += s.qte || 0;
      if (s.month && s.year) { var k = s.year * 12 + s.month - 1; e.m[k] = (e.m[k] || 0) + (s.qte || 0); if (k < mn) mn = k; if (k > mx) mx = k; }
    });
    // les colonnes couvrent toute la période des ventes chargées, même les mois où elle n'a rien commandé
    var mv = moisVentes(), pk = function (t) { var m = /^(\d{4})-(\d{2})$/.exec(t || ''); return m ? +m[1] * 12 + +m[2] - 1 : null; };
    if (pk(mv.du) != null && pk(mv.du) < mn) mn = pk(mv.du);
    if (pk(mv.au) != null && pk(mv.au) > mx) mx = pk(mv.au);
    var mois = []; for (var k = mn; k <= mx && isFinite(mn); k++) mois.push(k);
    var nomMois = function (k) { return MN_SHORT[k % 12] + ' ' + Math.floor(k / 12); };
    var prods = Object.keys(by).map(function (c) { return by[c]; }).filter(function (e) { return Math.abs(e.ca) > 0.004 || e.qte; })
      .sort(function (a, b) { return b.ca - a.ca || b.qte - a.qte; });
    V2.toast('Génération de l\'Excel…');
    return new Promise(function (resolve) { ensureXLSX(function (ok) {
      if (!ok || !window.XLSX) { V2.toast('Export Excel indisponible (hors ligne ?)', 'error'); resolve(null); return; }
      var X = window.XLSX, wb = X.utils.book_new();
      var dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
      var sous = 'Éditée le ' + dateStr + (periodLabel() ? ' · ventes ' + periodLabel() : '') + ' · ' + prods.length + ' références · ' + sales.length + ' lignes de vente';
      var r2 = function (v) { return Math.round(v * 100) / 100; };
      // onglet 1 : par produit
      var head = ['#', 'Produit', 'CIP13', 'Famille', 'Boîtes', 'CA HT (€)', 'Part du CA', 'Part des boîtes'].concat(mois.map(function (k) { return 'Boîtes ' + nomMois(k); }));
      var aoa = [['Intégral Pharma — Toutes ses ventes · ' + pharma.name], [sous], [], head];
      prods.forEach(function (e, i) {
        aoa.push([i + 1, e.d, e.cip, e.fam, e.qte, r2(e.ca), caTot > 0 ? e.ca / caTot : '', qteTot > 0 ? e.qte / qteTot : ''].concat(mois.map(function (k) { return e.m[k] || 0; })));
      });
      aoa.push([], ['', 'Total', '', '', qteTot, r2(caTot)]);
      var ws = X.utils.aoa_to_sheet(aoa);
      for (var ri = 4; ri < 4 + prods.length; ri++) {
        [6, 7].forEach(function (ci) { var cl = ws[X.utils.encode_cell({ r: ri, c: ci })]; if (cl && cl.t === 'n') cl.z = '0.0%'; });
        var cc5 = ws[X.utils.encode_cell({ r: ri, c: 5 })]; if (cc5) cc5.z = '#,##0.00';
      }
      ws['!cols'] = [{ wch: 5 }, { wch: 46 }, { wch: 15 }, { wch: 24 }, { wch: 9 }, { wch: 12 }, { wch: 10 }, { wch: 13 }].concat(mois.map(function () { return { wch: 13 }; }));
      ws['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 7 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 7 } }];
      ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + prods.length, c: head.length - 1 } }) };
      X.utils.book_append_sheet(wb, ws, 'Par produit');
      // onglet 2 : ligne par ligne
      var lignes = sales.slice().sort(function (a, b) { return ((a.year * 12 + a.month) - (b.year * 12 + b.month)) || ((b.mntNetHt || 0) - (a.mntNetHt || 0)); });
      var aoa2 = [['Intégral Pharma — Toutes ses ventes, ligne par ligne · ' + pharma.name], [sous + ' · les retours sont en négatif'], [], ['Mois', 'Produit', 'CIP13', 'Boîtes', 'Prix net unitaire (€)', 'CA HT (€)']];
      lignes.forEach(function (s) {
        var e = by[String(s.artCode)];
        aoa2.push([s.month && s.year ? nomMois(s.year * 12 + s.month - 1) : '', e ? e.d : String(s.artCode), String(s.artCode), s.qte || 0, s.puNet ? r2(s.puNet) : '', r2(s.mntNetHt || 0)]);
      });
      var ws2 = X.utils.aoa_to_sheet(aoa2);
      ws2['!cols'] = [{ wch: 11 }, { wch: 46 }, { wch: 15 }, { wch: 9 }, { wch: 18 }, { wch: 12 }];
      ws2['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: 5 } }, { s: { r: 1, c: 0 }, e: { r: 1, c: 5 } }];
      ws2['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 3, c: 0 }, e: { r: 3 + lignes.length, c: 5 } }) };
      X.utils.book_append_sheet(wb, ws2, 'Ligne par ligne');
      var fn = 'Ventes-' + String(pharma.name).replace(/[^A-Za-z0-9-]/g, '_') + '-' + new Date().toISOString().slice(0, 10) + '.xlsx';
      if (mode === 'blob') { resolve(new File([X.write(wb, { bookType: 'xlsx', type: 'array' })], fn, { type: txMime(fn) })); return; }
      X.writeFile(wb, fn);
      V2.toast('Excel téléchargé');
      resolve(null);
    }); });
  };

  // ════════════════════════════════════════════
  // TRANSMETTRE À L'OFFICINE — demande Will, 14/09/2026
  // Sur la fiche, on coche ce qu'on lui envoie : ses listings (réseau /
  // groupement), les documents de l'app, et la bibliothèque partagée où
  // chacun dépose ses PDF et Excel (même stockage que Marketing › Documents).
  // Les fichiers partent en PIÈCES JOINTES (feuille de partage ou
  // téléchargement), jamais en lien : une adresse d'hébergeur ne sort pas.
  // ════════════════════════════════════════════
  var TX_BUCKET = 'marketing-pdfs';
  var TX_APP_DOCS = [
    // 01/12/2026 — `p` = clé de l'espace protégé (V2.docProtegeFichier) : les deux catalogues chiffrés ne sont plus dans le dépôt public.
    { f: 'catalogue-integral.pdf', label: 'Catalogue L\'Intégral', p: 'catalogueIntegral' },
    { f: 'catalogue-itp.pdf', label: 'Catalogue ITP', p: 'catalogueItp' },
    { f: 'ouverture-compte-integral-pharma-2026.pdf', label: 'Formulaire d\'ouverture de compte 2026' }
  ];
  var tx = { pid: null, sel: {}, docs: null, docsErr: null, busy: '', step: 0, total: 0, files: null };
  // 25/09/2026 — catalogue TOP 200/300/500 prêt à importer dans SON logiciel (LGO) :
  // mode d'emploi PDF (lgo/ du dépôt) + fichier CSV + Excel (lgo/ du seau protégé depuis le 01/12/2026), fabriqués par
  // ~/jarvis-catalogues-lgo. Classement = nombre de pharmacies du réseau, génériques exclus.
  var TX_LGO = [
    { s: 'leo', nom: 'LEO', re: /\bleo\b|isipharm/ }, { s: 'lgpi', nom: 'LGPI', re: /lgpi|pharmagest/ },
    { s: 'pharmaland', nom: 'Pharmaland', re: /pharmaland|\blsi\b/ }, { s: 'pharmony', nom: 'Pharmony', re: /pharmony/ },
    { s: 'smartrx', nom: 'Smart RX', re: /smart/ }, { s: 'winpharma', nom: 'Winpharma', re: /winpharma|\bwin ?auto/ },   // « WIN AUTOPILOTE » = module de Winpharma
    { s: 'pharmavitale', nom: 'Pharmavitale', re: /pharmavitale/ }, { s: 'visiopharm', nom: 'VisioPharm', re: /visio/ }
  ];
  var TX_LGO_N = [200, 300, 500];
  tx.lgo = { pid: null, s: '', n: 300, auto: false, touched: false };
  function txLgoNom(s) { var l = TX_LGO.filter(function (x) { return x.s === s; })[0]; return l ? l.nom : s; }
  // « LGPI / Offilog » → lgpi : on prend le premier morceau qui désigne un logiciel connu.
  // 25/09 : aussi « Winpharma, bascule vers LGPI » → winpharma (le premier cité, pas le premier du tableau).
  function txLgoSlug(v) {
    var parts = String(v || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/[\/,;+]|\bet\b|\bpuis\b|\bvers\b/);
    for (var i = 0; i < parts.length; i++) {
      var l = TX_LGO.filter(function (x) { return x.re.test(parts[i]); })[0];
      if (l) return l.s;
    }
    return '';
  }
  V2.lgoSlug = txLgoSlug;   // rubrique « Logiciels officine » (v2-lgo.js) : même reconnaissance
  // Même ordre que la fiche : saisie de l'équipe, puis annuaire RDV, puis base clients.
  // La saisie fait foi : un logiciel saisi sans mode d'emploi (Caduciel…) ne laisse pas
  // l'annuaire en proposer un autre — le commercial choisit.
  function txLgoDetect(pid, saisi) {
    if (saisi && String(saisi.lgo || '').trim()) return txLgoSlug(saisi.lgo);
    var ri = V2.rdvInfo ? V2.rdvInfo(pid) : null;
    var ca = ((window.CLIENTS_ACTIFS || {}).d || {})[String(pid)];
    return txLgoSlug(saisi && saisi.lgo) || txLgoSlug(ri && ri.logiciel) || txLgoSlug(ca && ca[5]);
  }
  function txLgoLabel(s, n) { return 'Catalogue TOP ' + n + ' · ' + txLgoNom(s); }
  // Bouton de la fiche officine (« Listes à proposer ») : rien si le logiciel n'est pas reconnu.
  function lgoBtnHtml(pid, s) {
    if (!s) return '';
    return '<button class="pha-btn pha-btn-w pha-btn-lgo" onclick="V2.pharmaTxCatalogue(\'' + esc(String(pid)) + '\',\'' + s + '\')" title="mode d\'emploi + fichier à importer, déjà cochés dans la fenêtre d\'envoi">' +
      ICO('download', 15) + 'Catalogue pour ' + esc(txLgoNom(s)) + '</button>';
  }
  // Fiche « menu » : même bouton, en rond dans la carte bleue (libellé court dessous, libellé complet en title).
  function lgoRondHtml(pid, s) {
    if (!s) return '';
    return '<button type="button" class="l8-act" title="Catalogue pour ' + esc(txLgoNom(s)) + ' : mode d\'emploi + fichier à importer, déjà cochés dans la fenêtre d\'envoi" aria-label="Catalogue pour ' + esc(txLgoNom(s)) + '" onclick="V2.pharmaTxCatalogue(\'' + esc(String(pid)) + '\',\'' + s + '\')">' +
      '<span class="l8-rond">' + l8Ic('cata', 22) + '</span>Catalogue</button>';
  }
  // 25/09 — sans mail type, le texte dit ce qu'est chaque pièce jointe ; avec le catalogue
  // pour son logiciel, l'objet et l'introduction le nomment.
  function txTexteDefaut(files) {
    var g = Object.keys(tx.sel).filter(function (k) { return tx.sel[k] && k.indexOf('G:') === 0; })[0];
    var nom = g ? txLgoNom(g.split(':')[1]) : '';
    var lignes = files.map(function (f) {
      var n = f.name;
      return '- ' + n + (/^mode-emploi-import-/.test(n) ? ' : à ouvrir en premier, il détaille chaque étape'
        : /^integral-top\d+-.*\.csv$/.test(n) ? ' : le fichier à importer dans ' + nom
        : /^integral-top\d+-.*\.xlsx$/.test(n) ? ' : le même contenu au format Excel, pour le consulter' : '');
    }).join('\n');
    if (!g) return { objet: 'Documents pour votre officine', corps: 'Bonjour,\n\nVeuillez trouver ci-joint :\n' + lignes + '\n\nJe reste à votre disposition pour en parler.\n\nBien cordialement,' };
    return { objet: 'Catalogue Intégral Pharma pour ' + nom + ' : mode d\'emploi et fichier à importer',
      corps: 'Bonjour,\n\nVoici le catalogue des ' + g.split(':')[2] + ' produits les plus commandés par les pharmacies du réseau Intégral Pharma, avec son mode d\'emploi pour ' + nom + ' :\n' + lignes +
        '\n\nSi l\'import bloque, appelez-moi : nous le faisons ensemble.\n\nBien cordialement,' };
  }
  var txMail = {};
  function txSb() { return (V2.sb && V2.sb()) || null; }
  function txPretty(n) { n = String(n || ''); var i = n.indexOf('__'); return i >= 0 ? n.slice(i + 2) : n; }
  function txSize(b) { b = +b || 0; return b < 1048576 ? Math.max(1, Math.round(b / 1024)) + ' Ko' : (b / 1048576).toFixed(1).replace('.', ',') + ' Mo'; }
  function txIsXls(n) { return /\.xlsx?$/i.test(n); }
  function txMime(n) {
    return /\.xlsx$/i.test(n) ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : /\.xls$/i.test(n) ? 'application/vnd.ms-excel' : 'application/pdf';
  }
  function txSanitize(n) { return String(n || 'document').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-+/g, '-').slice(0, 80) || 'document'; }
  function txLoadDocs() {
    var c = txSb();
    if (!c || !c.storage) { tx.docs = []; tx.docsErr = 'Connexion requise pour lire la bibliothèque partagée.'; return Promise.resolve(); }
    return c.storage.from(TX_BUCKET).list('', { limit: 1000, sortBy: { column: 'created_at', order: 'desc' } }).then(function (r) {
      if (r.error) { tx.docs = []; tx.docsErr = 'Bibliothèque partagée illisible (' + (r.error.message || 'erreur') + ').'; return; }
      tx.docsErr = null;
      tx.docs = (r.data || []).filter(function (f) { return f.name && f.id && f.name !== '.emptyFolderPlaceholder'; })
        .map(function (f) { return { name: f.name, size: (f.metadata || {}).size || 0 }; });
    }).catch(function () { tx.docs = []; tx.docsErr = 'Bibliothèque partagée injoignable — réessayez dans un instant.'; });
  }
  // 25/09/2026 — documents FAITS dans l'app (fiches Marketing de l'équipe, fiches biosimilaires
  // « pharmacien », catalogue par catégorie) : générés ou lus au moment de préparer le mail.
  var TX_PROTEGES = ['biosimSynthesePharma', 'biosimDetailPharma'];   // jamais les versions « interne »
  var txFiches = null;
  function txLoadFiches() {
    if (!V2.mkt || !V2.mkt.fichesPourMail) { txFiches = []; return Promise.resolve(); }
    return V2.mkt.fichesPourMail().then(function (a) { txFiches = a || []; }, function () { txFiches = []; });
  }
  V2.pharmaTxFiches = function () { return txFiches ? Promise.resolve() : txLoadFiches(); };
  function txProtegeTitre(c) { var d = (V2.docsProteges || {})[c]; return d ? d.titre : c; }
  function txIsClient(pid) { return (V2.pharmacies || []).some(function (p) { return String(p.id) === String(pid); }); }
  function txCount(pid, scope) { return recoListe(pid, scope).cats.reduce(function (s, o) { return s + o.rows.length; }, 0); }
  function txItems(pid) {
    var its = [];
    var cli = txIsClient(pid);
    // Mail type de la To do list (aucune officine) : pas de listing, seulement les documents.
    if (tx.modele) pid = null;
    // Prospect : pas d'achats chez nous → meilleures rotations du réseau, et la liste de son
    // groupement s'il est connu. benchIndex() se fige s'il est lu avant l'arrivée du catalogue.
    var nR = pid && (cli || window.BENCHMARK) ? txCount(pid, 'reseau') : 0;
    if (nR > 0) its.push({ k: 'L:reseau', grp: 'listing', label: (cli ? 'Listing ' : 'Meilleures rotations · ') + reseauLbl(), meta: V2.fmtNum(nR) + ' produits · PDF généré' });
    if (nR > 0) its.push({ k: 'X:reseau', grp: 'listing', xls: true, label: (cli ? 'Listing ' : 'Meilleures rotations · ') + reseauLbl() + ' · Excel', meta: V2.fmtNum(nR) + ' produits · Excel généré' });
    if (pid && !cli && tx.grp && window.BENCHMARK) {
      var gp = groupementProducts(tx.grp);
      var nP = gp.panel >= 2 ? gp.cats.reduce(function (s, o) { return s + o.rows.length; }, 0) : 0;
      if (nP > 0) its.push({ k: 'L:groupement', grp: 'listing', label: 'Listing ' + tx.grp, meta: V2.fmtNum(nP) + ' produits · ' + gp.panel + ' pharmacies du groupement · PDF généré' });
      if (nP > 0) its.push({ k: 'X:groupement', grp: 'listing', xls: true, label: 'Listing ' + tx.grp + ' · Excel', meta: V2.fmtNum(nP) + ' produits · ' + gp.panel + ' pharmacies du groupement · Excel généré' });
    }
    var g = cli ? groupementPids(pid) : {};
    if (g.set && g.set.size >= 2) {
      var nG = txCount(pid, 'groupement');
      if (nG > 0) its.push({ k: 'L:groupement', grp: 'listing', label: 'Listing ' + (g.name || 'groupement'), meta: V2.fmtNum(nG) + ' produits · PDF généré' });
      if (nG > 0) its.push({ k: 'X:groupement', grp: 'listing', xls: true, label: 'Listing ' + (g.name || 'groupement') + ' · Excel', meta: V2.fmtNum(nG) + ' produits · Excel généré' });
    }
    // Documents à l'en-tête Intégral : pas dans les espaces Escale ni OPSO (deux marques distinctes).
    // 22/11/2026 (Will) — « Documents commerciaux » (v2-doccom.js) REMPLACE les trois documents de l'app (ils en font partie) : pas de doublon.
    // Module absent (chargement raté) : les trois d'avant, sous leur ancien nom.
    if (!isEscale() && !isOpso()) {
      var dcl = txDoccom() ? V2.doccom.liste() : false;
      if (dcl === false) TX_APP_DOCS.forEach(function (d) { its.push({ k: 'S:' + d.f, grp: 'app', label: d.label, meta: 'PDF' }); });
      else (dcl || []).forEach(function (d) { its.push({ k: 'K:' + d.sha1, grp: 'app', label: d.titre, meta: V2.doccom.famille(d.famille) + ' · ' + (d.pages ? d.pages + ' page' + (d.pages > 1 ? 's' : '') : 'PDF') }); });
    }
    if (!isEscale() && !isOpso()) {
      (txFiches || []).forEach(function (f) { its.push({ k: 'M:' + f.id, grp: 'fab', label: f.titre, meta: 'Fiche ' + f.type.toLowerCase() + ' · ' + f.n + ' produit' + (f.n > 1 ? 's' : '') + ' · PDF généré' }); });
      if (V2.mkt && V2.mkt.catalogueCategoriesFichier) its.push({ k: 'C:categories', grp: 'fab', label: 'Catalogue par catégorie', meta: 'Princeps par tranche de prix et non remboursables · PDF généré' });
      // 06/11/2026 — Karine : le catalogue des 500 meilleures ventes Offilog, fabriqué à l'instant avec les prix à jour (module absent d'OPSO)
      if (V2.offCatTopFichier) {
        its.push({ k: 'O:pdf', grp: 'fab', label: 'Catalogue Offilog · 500 meilleures ventes', meta: 'Prix HT à jour · PDF généré' });
        its.push({ k: 'O:xlsx', grp: 'fab', xls: true, label: 'Catalogue Offilog · 500 meilleures ventes · Excel', meta: 'Prix HT à jour · Excel généré' });
      }
      if (V2.docProtegeFichier) TX_PROTEGES.forEach(function (c) { its.push({ k: 'P:' + c, grp: 'fab', label: txProtegeTitre(c), meta: 'PDF' }); });
      if (tx.lgo.s) its.push({ k: 'G:' + tx.lgo.s + ':' + tx.lgo.n, grp: 'lgo', ic: 'LGO', label: txLgoLabel(tx.lgo.s, tx.lgo.n),
        meta: 'Mode d\'emploi PDF + fichier CSV + Excel · 3 pièces jointes' });
    }
    (tx.docs || []).forEach(function (d) {
      its.push({ k: 'D:' + d.name, grp: 'lib', label: txPretty(d.name), meta: (txIsXls(d.name) ? 'Excel' : 'PDF') + ' · ' + txSize(d.size), xls: txIsXls(d.name) });
    });
    return its;
  }
  // 17/11/2026 (Will) : plus de choix de style (toujours le style 1) ; il ne reste que « Voir l'aperçu » (v2-pdf-prospect.js)
  function txStyleHtml(listings) {
    if (!listings.length) return '';
    return '<div class="tx-style">' +
      '<button type="button" class="v2-btn v2-btn-ghost tx-apercu"' + (tx.busy ? ' disabled' : '') + ' onclick="V2.pharmaTxApercu()">' + ICO('fiche', 15, 2) + 'Voir l\'aperçu</button></div>';
  }
  function txRender() {
    var bd = document.getElementById('tx-modal');
    if (!bd || !tx.pid) return;
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === tx.pid; });
    var nom = pharma ? nameOf(tx.pid, pharma.name) : (tx.nom || 'l\'officine');
    var mail = txMail[tx.pid] || '';
    var its = txItems(tx.pid);
    var nSel = its.filter(function (i) { return tx.sel[i.k]; }).length;
    function row(i) {
      return '<label class="tx-row"><input type="checkbox" data-k="' + esc(i.k) + '"' + (tx.sel[i.k] ? ' checked' : '') + (tx.busy ? ' disabled' : '') + ' onchange="V2.pharmaTxToggle(this)">' +
        '<span class="tx-ic' + (i.xls ? ' tx-ic-x' : i.ic ? ' tx-ic-g' : '') + '">' + (i.ic || (i.xls ? 'XLS' : 'PDF')) + '</span>' +
        '<span class="tx-l"><b>' + esc(i.label) + '</b><small>' + esc(i.meta) + '</small></span></label>';
    }
    function group(title, sub, arr, extra) {
      if (!arr.length && !extra) return '';
      return '<div class="tx-g"><div class="tx-gh"><span class="pha-kl">' + title + '</span>' + (sub ? '<span class="tx-gs">' + sub + '</span>' : '') + '</div>' +
        arr.map(row).join('') + (extra || '') + '</div>';
    }
    var of = function (grp) { return its.filter(function (i) { return i.grp === grp; }); };
    var lgoHtml = '';
    if (!isEscale() && !isOpso()) {
      var dis = tx.busy ? ' disabled' : '';
      lgoHtml = '<div class="tx-g"><div class="tx-gh"><span class="pha-kl">Catalogue pour son logiciel</span><span class="tx-gs">' +
          (tx.lgo.auto && !tx.lgo.touched ? 'logiciel repris de sa fiche' : tx.lgo.s ? 'produits les plus commandés du réseau, hors génériques' : tx.lgo.brut ? 'saisi « ' + esc(tx.lgo.brut) + ' » : pas encore de mode d\'emploi pour ce logiciel' : 'logiciel inconnu : à choisir') + '</span></div>' +
        '<div class="tx-lgo"><select class="tx-lgo-s" aria-label="Logiciel de l\'officine" onchange="V2.pharmaTxLgo(this.value)"' + dis + '>' +
          '<option value="">Choisir le logiciel…</option>' +
          TX_LGO.map(function (l) { return '<option value="' + l.s + '"' + (l.s === tx.lgo.s ? ' selected' : '') + '>' + esc(l.nom) + '</option>'; }).join('') +
        '</select><div class="tx-style-b tx-lgo-n">' +
          TX_LGO_N.map(function (n) { return '<button type="button" class="v2-seg' + (n === tx.lgo.n ? ' on' : '') + '"' + dis + ' onclick="V2.pharmaTxLgoN(' + n + ')">' + n + ' produits</button>'; }).join('') +
        '</div>' + (tx.lgo.s && !tx.modele ? '<a class="tx-lgo-pas" onclick="V2.pharmaTxClose();V2.lgoOuvrirSur=\'pas\';V2.go(\'lgo\',\'' + tx.lgo.s + '\')">Voir le pas-à-pas ' + esc(txLgoNom(tx.lgo.s)) + ' ›</a>' : '') +
        '</div>' + of('lgo').map(row).join('') + '</div>';
    }
    var lib = of('lib');
    var libMsg = tx.docs === null ? '<div class="tx-empty">Chargement de la bibliothèque…</div>'
      : tx.docsErr ? '<div class="tx-empty tx-err">' + esc(tx.docsErr) + '</div>'
      : (!lib.length ? '<div class="tx-empty">Aucun fichier déposé pour l\'instant. Le premier ajouté sera proposé sur toutes les fiches, pour toute l\'équipe.</div>' : '');
    var upl = '<label class="v2-btn v2-btn-ghost tx-upl' + (tx.busy ? ' is-busy' : '') + '">' + ICO('plus', 15, 2) +
      (tx.busy === 'upload' ? 'Envoi en cours…' : 'Ajouter un PDF ou un Excel') +
      '<input type="file" accept=".pdf,.xlsx,.xls,application/pdf,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel" multiple style="display:none"' +
      (tx.busy ? ' disabled' : '') + ' onchange="V2.pharmaTxUpload(this)"></label>';

    var body = document.getElementById('tx-body');
    var keepY = body ? body.scrollTop : 0;
    document.getElementById('tx-tt').innerHTML = ICO('fiche', 17, 2) + (tx.modele || tx.choixSeul ? ' Documents à joindre au mail' : ' Transmettre à ' + esc(nom));   // 27/11/2026 (TOD-R2) : « Choisir dans la banque de fichiers » ne transmet rien
    body.innerHTML =
      (tx.modele ? '<div class="tx-to">Mail : <b>' + esc(tx.texte.objet) + '</b><br>L\'adresse du pharmacien s\'ajoute ensuite dans votre messagerie.</div>'
        : mail ? '<div class="tx-to">Destinataire : <b>' + esc(mail) + '</b></div>'
            : '<div class="tx-to tx-err">Pas d\'e-mail connu pour cette officine — à renseigner dans « Infos officine ».</div>') +
      (tx.modele ? '' : pharma ? group('Ses listings produits', 'ce qu\'elle n\'a pas encore', of('listing'), txStyleHtml(of('listing')))
              : group('Listings produits', 'les plus commandés' + (tx.grp ? ' · son groupement : ' + esc(tx.grp) : ''), of('listing'),
                  (window.BENCHMARK ? '' : '<div class="tx-empty">Chargement du catalogue…</div>') + txStyleHtml(of('listing')))) +
      lgoHtml +
      (txDoccom() ? group('Documents commerciaux', 'les PDF de l\'équipe', of('app'), V2.doccom.liste() === null ? '<div class="tx-empty">Chargement des documents commerciaux…</div>'
          : V2.doccom.echec() ? '<div class="tx-empty tx-err">La liste des documents commerciaux n\'a pas pu être chargée.</div>' : '')
        : group('Documents Intégral Pharma', '', of('app'))) +
      group('Faits dans l\'app', 'fiches Marketing de l\'équipe, biosimilaires, catalogue', of('fab'),
        (txFiches === null && !isEscale() && !isOpso() ? '<div class="tx-empty">Chargement des fiches Marketing…</div>' : '') +
        // 26/10/2026 — « Créer un document » (v2-mkt-doc.js) : Offre Sanofi, Offre UPSA, Essentiels d'hiver, sur un seul écran
        (V2.mktDoc && V2.mktDoc.ouvrir && !isEscale() && !isOpso() ? '<button type="button" class="v2-btn v2-btn-ghost tx-upl"' + (tx.busy ? ' disabled' : '') + ' onclick="V2.pharmaTxCreerDoc()">' + ICO('plus', 15, 2) + 'Créer un document</button>' : '')) +
      group('Bibliothèque de l\'équipe', 'déposés par chacun, visibles par tous', lib, libMsg + upl);
    body.scrollTop = keepY;

    var foot;
    if (tx.busy === 'prepare') {
      foot = '<div class="tx-state">Préparation du fichier ' + tx.step + ' sur ' + tx.total + '…</div>';
    } else if (tx.files) {
      var tot = tx.files.reduce(function (s, f) { return s + (f.size || 0); }, 0);
      var part = V2.txPartage(tx.files), canSh = part.ok.length > 0;   // 26/10/2026 : partage possible même si un Excel est du lot
      var tt = tx.texte || txTexteDefaut(tx.files);
      var href = 'mailto:' + encodeURIComponent(mail) + '?subject=' + encodeURIComponent(tt.objet) + '&body=' + encodeURIComponent(tt.corps);
      foot = '<div class="tx-state"><b>' + tx.files.length + ' fichier' + (tx.files.length > 1 ? 's' : '') + ' prêt' + (tx.files.length > 1 ? 's' : '') + '</b> · ' + txSize(tot) +
          (tot > 20 * 1048576 ? '<span class="tx-warn">Plus de 20 Mo : de nombreuses messageries refusent un mail aussi lourd.</span>' : '') +
          (!canSh ? '<span class="tx-hint">Les fichiers arrivent dans Téléchargements : glisse-les dans le mail avant de l\'envoyer.</span>' : '') +
          (canSh && part.reste.length ? '<span class="tx-hint">' + part.reste.length + (part.reste.length > 1 ? ' fichiers ne passent' : ' fichier ne passe') + ' pas par la feuille de partage (' + esc(part.reste.map(function (f) { return f.name; }).join(', ')) + ') : ' + (part.reste.length > 1 ? 'ils arrivent' : 'il arrive') + ' dans Téléchargements, à joindre au mail.</span>' : '') +
          (canSh && mail ? '<span class="tx-hint">L\'adresse ' + esc(mail) + ' sera copiée : à coller dans « À » de votre messagerie.</span>' : '') + '</div>' +
        '<button class="v2-btn v2-btn-ghost" onclick="V2.pharmaTxReset()">Modifier</button>' +
        (!canSh && (mail || tx.modele) ? '<a class="v2-btn v2-btn-ghost" href="' + esc(href) + '">Ouvrir le mail</a>' : '') +
        '<button class="v2-btn v2-btn-primary" onclick="V2.pharmaTxSend()">' + ICO(canSh ? 'spark' : 'download', 16) + (canSh ? 'Envoyer' : 'Télécharger les fichiers') + '</button>';
    } else if (tx.choixSeul) {   // simple choix pour « Préparer le mail » : on revient à la fenêtre du mail
      foot = '<div class="tx-state">' + (nSel ? '<b>' + nSel + '</b> document' + (nSel > 1 ? 's' : '') + ' choisi' + (nSel > 1 ? 's' : '') : 'Cochez les documents à joindre') + '</div>' +
        '<button class="v2-btn v2-btn-primary" onclick="V2.pharmaTxClose()">' + ICO('check', 16, 2) + 'Valider le choix</button>';
    } else {
      foot = '<div class="tx-state">' + (nSel ? '<b>' + nSel + '</b> sélectionné' + (nSel > 1 ? 's' : '') : tx.modele ? 'Cochez les documents à joindre' : 'Cochez ce que vous voulez lui transmettre') + '</div>' +
        '<button class="v2-btn v2-btn-primary"' + (nSel && !tx.busy ? '' : ' disabled') + ' onclick="V2.pharmaTxPrepare()">' + ICO('check', 16, 2) + 'Préparer les fichiers</button>';
    }
    document.getElementById('tx-foot').innerHTML = foot;
  }
  // 23/09/2026 — `presel` : clés à pré-cocher (Ma liste › Ouverture de compte coche le
  // formulaire) ; `info` {nom, mail} : quand on n'est pas sur la fiche (Ma liste), le nom et
  // l'e-mail d'un prospect ne sont pas à l'écran, ils viennent de la ligne de la liste.
  // 23/09 soir : `info.texte` {objet, corps} = le mail type de la To do list, qui part AVEC
  // les pièces jointes (feuille de partage) ; sans officine (`pid` vide), mode « modèle ».
  V2.pharmaTransmettre = function (pid, presel, info) {
    var texte = (info && info.texte) || null, modele = !pid;
    pid = modele ? '__modele__' : String(pid);
    if (tx.pid !== pid || (tx.texte && texte && tx.texte.objet !== texte.objet)) { tx.sel = {}; tx.files = null; }
    tx.pid = pid; tx.busy = ''; tx.texte = texte; tx.modele = modele;
    // 25/09/2026 — la fenêtre « Préparer le mail » de la To do list tient la liste des pièces
    // jointes : la sélection repart EXACTEMENT de la sienne et lui est renvoyée à chaque coche.
    tx.surChoix = (info && info.surChoix) || null; tx.choixSeul = !!(info && info.choixSeul);
    if (tx.surChoix) { tx.sel = {}; tx.files = null; }
    (presel || []).forEach(function (k) { tx.sel[k] = true; });
    if (tx.lgo.pid !== pid) {
      var s0 = modele ? '' : txLgoDetect(pid, null);
      tx.lgo = { pid: pid, s: s0, n: 300, auto: !!s0, touched: false };
      // La saisie de l'équipe (Infos officine) passe avant la base clients : lue en différé.
      if (!modele && V2.profil && V2.profil.charger) V2.profil.charger('client', pid).then(function (d) {
        var s1 = txLgoDetect(pid, d);
        var brut = d && String(d.lgo || '').trim() && !s1 ? String(d.lgo).trim() : '';
        if (tx.lgo.pid === pid && brut !== (tx.lgo.brut || '')) { tx.lgo.brut = brut; if (s1 === tx.lgo.s) txRender(); }
        if (tx.lgo.pid === pid && !tx.lgo.touched && s1 !== tx.lgo.s) {
          var k0 = 'G:' + tx.lgo.s + ':' + tx.lgo.n;   // case déjà cochée : elle suit le logiciel
          if (tx.sel[k0]) { delete tx.sel[k0]; if (s1) tx.sel['G:' + s1 + ':' + tx.lgo.n] = true; if (tx.surChoix) tx.surChoix(Object.keys(tx.sel)); }
          tx.lgo.s = s1; tx.lgo.auto = !!s1; txRender();
        }
      }, function () {});
    }
    if (modele) txMail[pid] = '';
    else if (!txIsClient(pid)) {   // fiche prospect : l'e-mail et le nom sont ceux affichés à l'écran
      var em = document.querySelector('.v2-prospect input[data-fk="email"]'), nm = document.querySelector('.v2-prospect input[data-fk="nom"]');
      var gr = document.querySelector('.v2-prospect input[data-fk="groupement"]');
      tx.grp = (gr && (gr.value || '').trim()) ? canonG((gr.value || '').trim()) : '';
      if (!window.BENCHMARK && V2.loadFiles) V2.loadFiles(['bench', 'sagitta']).then(txRender, txRender);
      var pt = pharmaFrById(pid);
      txMail[pid] = (em ? (em.value || '').trim() : '') || (info && info.mail) || '';
      tx.nom = nameOf(pid, (nm && (nm.value || '').trim()) || (info && info.nom) || (pt && (pt[6] || pt[10])) || '');
    } else if (info && info.mail && !txMail[pid]) txMail[pid] = info.mail;
    var bd = document.getElementById('tx-modal');
    if (!bd) {
      bd = document.createElement('div');
      bd.id = 'tx-modal'; bd.className = 'prepa-modal';
      bd.innerHTML = '<div class="prepa-dialog tx-dialog" onclick="event.stopPropagation()">' +
        '<div class="prepa-top"><div class="prepa-tt" id="tx-tt"></div>' +
          '<button class="prepa-x" onclick="V2.pharmaTxClose()" title="Fermer">' + ICO('close', 18, 2) + '</button></div>' +
        '<div class="tx-body" id="tx-body"></div><div class="tx-foot" id="tx-foot"></div></div>';
      bd.onclick = function () { V2.pharmaTxClose(); };
      document.body.appendChild(bd);
    }
    bd.classList.add('open');
    txRender();
    txLoadDocs().then(txRender);
    txLoadFiches().then(txRender);
    if (txDoccom()) V2.doccom.charger().then(txRender, txRender);
  };
  // Nom lisible d'une pièce jointe à partir de sa clé (S: document de l'app, D: bibliothèque, L: listing généré).
  V2.pharmaTxLabel = function (k) {
    k = String(k || '');
    if (k.indexOf('S:') === 0) { var d = TX_APP_DOCS.find(function (x) { return x.f === k.slice(2); }); return d ? d.label : k.slice(2); }
    if (k.indexOf('K:') === 0) return (V2.doccom && V2.doccom.titre(k.slice(2))) || 'Document commercial';
    if (k.indexOf('D:') === 0) return txPretty(k.slice(2));
    if (k.indexOf('P:') === 0) return txProtegeTitre(k.slice(2));
    if (k === 'C:categories') return 'Catalogue par catégorie';
    if (k === 'O:pdf') return 'Catalogue Offilog · 500 meilleures ventes';
    if (k === 'O:xlsx') return 'Catalogue Offilog · 500 meilleures ventes · Excel';
    if (k.indexOf('G:') === 0) { var g = k.split(':'); return txLgoLabel(g[1], g[2]); }
    if (k.indexOf('M:') === 0) { var f = (txFiches || []).filter(function (x) { return x.id === k.slice(2); })[0]; return f ? f.titre : 'Fiche Marketing'; }
    if (k === 'L:reseau') return 'Listing produits (réseau)';
    if (k === 'L:groupement') return 'Listing produits (groupement)';
    if (k === 'X:reseau') return 'Listing produits (réseau) · Excel';
    if (k === 'X:groupement') return 'Listing produits (groupement) · Excel';
    return k;
  };
  // Depuis le bouton de la fiche : Transmettre s'ouvre sur le catalogue de son logiciel, coché.
  V2.pharmaTxCatalogue = function (pid, s) {
    V2.pharmaTransmettre(pid);
    if (tx.lgo.pid === String(pid) && !tx.lgo.touched && s && tx.lgo.s !== s && TX_LGO.some(function (l) { return l.s === s; })) { tx.lgo.s = s; tx.lgo.auto = true; }
    if (tx.lgo.s) { tx.sel['G:' + tx.lgo.s + ':' + tx.lgo.n] = true; tx.files = null; txRender(); }
  };
  // 26/10/2026 — « Créer un document » : l'écran s'ouvre PAR-DESSUS cette fenêtre (qui reste en place) ; au retour le nouveau
  // document est coché dans « Faits dans l'app », prêt à partir.
  V2.pharmaTxCreerDoc = function () {
    if (tx.busy || !V2.mktDoc || !V2.mktDoc.ouvrir) return;
    var pharma = (V2.pharmacies || []).find(function (p) { return String(p.id) === tx.pid; });
    V2.mktDoc.ouvrir({ pid: tx.modele ? null : tx.pid, nom: tx.modele ? '' : (pharma ? nameOf(tx.pid, pharma.name) : (tx.nom || '')) });
  };
  V2.pharmaTxApresDoc = function (id) {
    if (!id) return;
    var bd = document.getElementById('tx-modal');
    if (bd && !bd.classList.contains('open')) bd.classList.add('open');
    tx.files = null; tx.busy = '';
    txLoadFiches().then(function () {
      tx.sel['M:' + id] = true;   // coché : « Préparer les fichiers » l'emporte avec les autres
      if (tx.surChoix) tx.surChoix(Object.keys(tx.sel));
      txRender();
      var c = document.querySelector('#tx-body input[data-k="M:' + id + '"]');
      if (c && c.scrollIntoView) try { c.scrollIntoView({ block: 'center' }); } catch (e) {}
    });
    txRender();
  };
  V2.pharmaTxClose = function () { var bd = document.getElementById('tx-modal'); if (bd) bd.classList.remove('open'); };
  V2.pharmaTxReset = function () { tx.files = null; txRender(); };
  V2.pharmaTxApercu = function () {
    if (tx.busy || !tx.pid) return;
    var ls = txItems(tx.pid).filter(function (i) { return i.grp === 'listing' && i.k.indexOf('L:') === 0; });
    var pick = ls.filter(function (i) { return tx.sel[i.k]; })[0] || ls[0];
    if (pick) V2.pharmaListPdf(tx.pid, pick.k.slice(2));
  };
  // Style changé (ici ou dans l'aperçu) : les fichiers déjà préparés ne sont plus les bons.
  window.addEventListener('pdfp-style', function () {
    if (tx.busy) return;
    tx.files = null;
    var bd = document.getElementById('tx-modal'); if (bd && bd.classList.contains('open')) txRender();
  });
  // Changer de logiciel ou de taille : la case suit (une seule version du catalogue cochée).
  function txLgoSet(s, n) {
    var old = 'G:' + tx.lgo.s + ':' + tx.lgo.n, was = !!tx.sel[old];
    delete tx.sel[old];
    tx.lgo.s = s; tx.lgo.n = n; tx.lgo.touched = true;
    if (was && s) tx.sel['G:' + s + ':' + n] = true;
    if (tx.surChoix) tx.surChoix(Object.keys(tx.sel));
    tx.files = null; txRender();
  }
  V2.pharmaTxLgo = function (s) { if (!tx.busy) txLgoSet(TX_LGO.some(function (l) { return l.s === s; }) ? s : '', tx.lgo.n); };
  V2.pharmaTxLgoN = function (n) { if (!tx.busy && TX_LGO_N.indexOf(+n) >= 0) txLgoSet(tx.lgo.s, +n); };
  V2.pharmaTxToggle = function (el) {
    var k = el.getAttribute('data-k');
    if (el.checked) tx.sel[k] = true; else delete tx.sel[k];
    if (tx.surChoix) tx.surChoix(Object.keys(tx.sel));
    tx.files = null; txRender();
  };
  function txDoccom() { return !!(V2.doccom && V2.doccom.ouvert && V2.doccom.ouvert()); }
  function txFetch(pid, k) {
    if (k.indexOf('K:') === 0) return txDoccom() ? V2.doccom.fichier(k.slice(2)) : Promise.resolve(null);
    if (k.indexOf('L:') === 0) return Promise.resolve(V2.pharmaListPdf(pid, k.slice(2), 'blob'));
    if (k.indexOf('X:') === 0) return V2.pharmaListXlsx(pid, k.slice(2), 'blob');
    if (k.indexOf('M:') === 0) return V2.mkt && V2.mkt.fichePdfFichier ? V2.mkt.fichePdfFichier(k.slice(2)) : Promise.resolve(null);
    if (k === 'C:categories') return V2.mkt && V2.mkt.catalogueCategoriesFichier ? V2.mkt.catalogueCategoriesFichier() : Promise.resolve(null);
    if (k.indexOf('O:') === 0) return V2.offCatTopFichier && (k === 'O:pdf' || k === 'O:xlsx') ? V2.offCatTopFichier(k.slice(2)) : Promise.resolve(null);
    if (k.indexOf('P:') === 0) return TX_PROTEGES.indexOf(k.slice(2)) >= 0 && V2.docProtegeFichier ? V2.docProtegeFichier(k.slice(2)) : Promise.resolve(null);
    if (k.indexOf('G:') === 0) {
      var g = k.split(':'), s = g[1], n = +g[2];
      if (!TX_LGO.some(function (l) { return l.s === s; }) || TX_LGO_N.indexOf(n) < 0) return Promise.resolve(null);
      var base = 'integral-top' + n + '-' + s, nom = txLgoLabel(s, n);
      var parts = [
        { f: 'tuto-' + s + '.pdf', name: 'mode-emploi-import-' + s + '.pdf', type: 'application/pdf', l: nom + ' · mode d\'emploi' },
        { f: base + '.csv', name: base + '.csv', type: 'text/csv', l: nom + ' · fichier CSV' },
        { f: base + '.xlsx', name: base + '.xlsx', type: txMime('x.xlsx'), l: nom + ' · fichier Excel' }
      ];
      return Promise.all(parts.map(function (p) {
        var lu = p.type === 'application/pdf'
          ? fetch('lgo/' + p.f).then(function (r) { if (!r.ok) throw new Error(p.f); return r.blob(); })
          : (V2.docProtegeFichier ? V2.docProtegeFichier('lgo:' + p.f) : Promise.resolve(null)).then(function (b) { if (!b) throw new Error(p.f); return b; });
        return lu.then(function (b) { var fl = new File([b], p.name, { type: p.type }); fl.txLabel = p.l; return fl; });
      }));
    }
    if (k.indexOf('S:') === 0) {
      var sd = TX_APP_DOCS.filter(function (x) { return x.f === k.slice(2); })[0];
      if (sd && sd.p) return (V2.docProtegeFichier ? V2.docProtegeFichier(sd.p) : Promise.resolve(null)).then(function (b) { return b ? new File([b], sd.f, { type: 'application/pdf' }) : null; });
      return fetch(k.slice(2)).then(function (r) { return r.ok ? r.blob() : null; })
        .then(function (b) { return b ? new File([b], k.slice(2), { type: 'application/pdf' }) : null; });
    }
    var c = txSb(), name = k.slice(2);
    if (!c || !c.storage) return Promise.resolve(null);
    return c.storage.from(TX_BUCKET).download(name).then(function (r) {
      return (r && r.data && !r.error) ? new File([r.data], txPretty(name), { type: txMime(name) }) : null;
    });
  }
  // Deux temps (Préparer puis Envoyer) : Safari n'ouvre la feuille de partage que
  // dans le clic lui-même — après plusieurs secondes de génération, il la refuse.
  V2.pharmaTxPrepare = function () {
    if (tx.busy || !tx.pid) return;
    var pid = tx.pid;
    var its = txItems(pid).filter(function (i) { return tx.sel[i.k]; });
    if (!its.length) return;
    tx.busy = 'prepare'; tx.step = 0; tx.total = its.length; txRender();
    var out = [], fails = [], chain = Promise.resolve();
    its.forEach(function (it) {
      chain = chain.then(function () {
        tx.step++; txRender();
        return txFetch(pid, it.k).then(function (f) {
          if (Array.isArray(f)) { if (f.length) out.push.apply(out, f); else fails.push(it.label); }
          else if (f) { f.txLabel = it.label; out.push(f); } else fails.push(it.label);
        },
          function () { fails.push(it.label); });
      });
    });
    chain.then(function () {
      tx.busy = ''; tx.files = out.length ? out : null; txRender();
      if (fails.length) V2.toast('Non préparé : ' + fails.join(', '), 'error');
    });
  };
  // 26/10/2026 — Karine (Android/Chrome) : « les pièces jointes cochées ne partent pas ». Chrome refuse TOUT le lot
  // (canShare = false) dès qu'un seul fichier n'est pas d'un type partageable : l'Excel (.xlsx/.xls) ne l'est pas
  // (liste MDN : PDF, CSV, images, texte, audio, vidéo). On sépare donc : `ok` part par la feuille de partage,
  // `reste` (les Excel) est téléchargé à côté. Partagé avec la Mallette (V2.txPartage).
  V2.txPartage = function (files) {
    var ok = [], reste = [];
    try {
      if (navigator.share && navigator.canShare) {
        if (navigator.canShare({ files: files })) return { ok: files, reste: [] };
        files.forEach(function (f) { (navigator.canShare({ files: [f] }) ? ok : reste).push(f); });
        if (ok.length && navigator.canShare({ files: ok })) return { ok: ok, reste: reste };
      }
    } catch (e) {}
    return { ok: [], reste: files };
  };
  function txDownloadAll(files) {
    files.forEach(function (f, i) {
      setTimeout(function () {
        var u = URL.createObjectURL(f), a = document.createElement('a');
        a.href = u; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
        setTimeout(function () { URL.revokeObjectURL(u); }, 4000);
      }, i * 400);
    });
    V2.toast(files.length > 1 ? files.length + ' fichiers téléchargés — à joindre au mail' : 'Fichier téléchargé — à joindre au mail');
  }
  // Trace dans les notes de la fiche : une ligne par lot préparé (pas de doublon si
  // on appuie deux fois). Le CRM ne voit pas le mail partir, d'où « préparés pour envoi ».
  function txTrace(pid, files) {
    if (!V2.notes || !V2.notes.addAuto || tx.traced === files || tx.modele) return;
    tx.traced = files;
    var body = 'Documents préparés pour envoi en pièces jointes :\n' + files.map(function (f) { return '- ' + (f.txLabel || f.name); }).join('\n');
    V2.notes.addAuto('client', pid, body).then(function (ok) {
      if (!ok) { tx.traced = null; V2.toast('La trace dans les notes de la fiche n\'a pas pu s\'enregistrer', 'warn'); }
    });
  }
  V2.pharmaTxSend = function () {
    var files = tx.files, pid = tx.pid;
    if (!files || !files.length) return;
    try {
      var part = V2.txPartage(files);   // 26/10/2026 : seuls les types partageables passent par la feuille ; les Excel se téléchargent
      if (part.ok.length) {
        var tt = tx.texte || txTexteDefaut(files);
        var sh = { files: part.ok, title: tt.objet, text: tt.corps };
        // L'API ne sait pas pré-remplir « À » : l'adresse est copiée dans le presse-papiers (n'use pas le geste du clic).
        var adr = txMail[pid] || '';
        if (adr && navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(adr).then(function () { V2.toast('Adresse copiée : à coller dans « À »'); }, function () { V2.toast('Adresse à mettre dans « À » : ' + esc(adr), 'warn'); });
        navigator.share(sh)
          .then(function () { txTrace(pid, files); })
          .catch(function (e) { if (!e || e.name !== 'AbortError') { txDownloadAll(part.ok); txTrace(pid, files); } });
        if (part.reste.length) txDownloadAll(part.reste);
        return;
      }
    } catch (e) {}
    txDownloadAll(files);
    txTrace(pid, files);
  };
  V2.pharmaTxUpload = function (input) {
    var all = input && input.files ? [].slice.call(input.files) : [];
    var ok = all.filter(function (f) { return /\.(pdf|xlsx|xls)$/i.test(f.name); });
    if (!ok.length) { V2.toast('Choisissez un fichier PDF ou Excel.', 'warn'); return; }
    var c = txSb();
    if (!c || !c.storage) { V2.toast('Connexion requise pour ajouter un fichier.', 'error'); return; }
    tx.busy = 'upload'; txRender();
    var failed = [], added = [], chain = Promise.resolve();
    ok.forEach(function (f) {
      chain = chain.then(function () {
        var key = Date.now() + '-' + Math.floor(Math.random() * 1000) + '__' + txSanitize(f.name);
        return c.storage.from(TX_BUCKET).upload(key, f, { contentType: txMime(f.name), upsert: false })
          .then(function (r) { if (r && r.error) failed.push(f.name + ' (' + (r.error.message || 'refusé') + ')'); else added.push(key); },
            function () { failed.push(f.name); });
      });
    });
    chain.then(txLoadDocs).then(function () {
      added.forEach(function (k) { tx.sel['D:' + k] = true; });
      tx.busy = ''; tx.files = null; txRender();
      if (failed.length) V2.toast('Non ajouté : ' + failed.join(', '), 'error');
      else if (ok.length < all.length) V2.toast('Ajouté. Ignoré : fichiers qui ne sont ni PDF ni Excel.', 'warn');
      else V2.toast(added.length > 1 ? added.length + ' fichiers ajoutés pour toute l\'équipe' : 'Fichier ajouté pour toute l\'équipe');
    });
  };
  // ════════════════════════════════════════════
  // 16/10/2026 — LA MALLETTE (v2-mallette.js) : le même moteur que « Transmettre », prêté à un second écran.
  // Rien n'est recopié : la mallette appelle les MÊMES fonctions (groupementProducts, buildRecoCats, clientPdfData,
  // V2.prospectPdf avec le style choisi sur l'appareil, V2.pharmaListPdf) et lit le destinataire aux mêmes sources.
  // ════════════════════════════════════════════
  V2.pharmaPont = {
    // Groupements (noms canoniques) qui ont au moins une cliente active, du plus fourni au moins fourni.
    groupements: function () {
      var byG = {};
      (V2.pharmacies || []).forEach(function (p) {
        var g = groupName(p);
        if (g === '— Sans groupement') return;
        var o = byG[g] || (byG[g] = { nom: g, membres: 0, actives: 0 });
        o.membres++; if (aDesVentes(p.id)) o.actives++;
      });
      return Object.keys(byG).map(function (k) { return byG[k]; }).filter(function (o) { return o.actives > 0; })
        .sort(function (a, b) { return b.actives - a.actives || a.nom.localeCompare(b.nom, 'fr', { sensitivity: 'base' }); });
    },
    // Fichiers lourds dont les listings ont besoin (même appel que Transmettre) : résolue quand le catalogue est là.
    pret: function () { return !!window.BENCHMARK; },
    charger: function () {
      if (window.BENCHMARK && (window.CATALOGUE_COMPLET || !V2.loadFiles)) return Promise.resolve(true);
      return V2.loadFiles(['bench', 'sagitta', 'catcomplet']).then(function () { return !!window.BENCHMARK; }, function () { return !!window.BENCHMARK; });
    },
    estClient: function (pid) { return txIsClient(pid); },
    groupementDe: function (pid) {
      var p = (V2.pharmacies || []).filter(function (x) { return String(x.id) === String(pid); })[0];
      if (p) { var g = groupName(p); return g === '— Sans groupement' ? '' : g; }
      var pt = pharmaFrById(pid), D = window.PHARMA_FR;
      var gr = pt && D && D.grp ? D.grp[pt[3]] : '';
      return gr && gr !== '—' ? canonG(gr) : '';
    },
    // Aperçu d'un groupement : les familles et leurs premiers produits (lus sur les vraies ventes, aucun tarif).
    apercu: function (grp) {
      if (!window.BENCHMARK) return null;
      var d = groupementProducts(grp), n = 0;
      var fam = d.cats.map(function (o) {
        n += o.rows.length;
        return { famille: o.cat.label, produits: o.rows.slice(0, 3).map(function (r) { return cap(String(r.designation || '').toLowerCase()); }) };
      });
      return { familles: fam, produits: n, pharmacies: d.panel };
    },
    // Un listing en PDF, comme « Transmettre » le fabrique. kind : 'grp' (son groupement choisi) · 'reseau' (meilleures
    // rotations) · 'ventes' (ses ventes et ses opportunités, cliente seulement). o : { pid, grp, nom }.
    listing: function (kind, o) {
      o = o || {};
      var cli = o.pid && txIsClient(o.pid), nom = o.nom || '';
      var suite = function () {
        if (kind === 'ventes') {
          if (!cli) return null;
          return Promise.resolve(V2.pharmaListPdf(o.pid, 'reseau', 'blob'));
        }
        if (!V2.prospectPdf) return null;
        if (kind === 'grp') {
          if (!o.grp) return null;
          return V2.prospectPdf(groupementProducts(o.grp, o.pid), { nom: nom || 'Officine', ref: o.grp, reseau: false, fichier: (nom ? nom + ' — ' : '') + o.grp, maxPages: cli ? 10 : 0 }, 'blob');
        }
        // réseau : la liste complète des meilleures rotations (même chemin que le prospect de Transmettre)
        return V2.prospectPdf(buildRecoCats('__mallette__', 'reseau', o.pid), { nom: nom || 'Officine', ref: reseauLbl(), reseau: true, fichier: (nom ? nom + ' — ' : '') + reseauLbl(), maxPages: cli ? 10 : 0 }, 'blob');
      };
      return V2.pharmaPont.charger().then(function (ok) { return ok ? suite() : null; });
    },
    // Le destinataire, aux mêmes sources que « Transmettre » : annuaire RDV, base clients, base nationale (tout de suite) ;
    // puis la saisie de l'équipe sur la fiche (e-mail, logiciel), lue en différé comme Transmettre le fait.
    contactTout: function (pid) {
      pid = String(pid);
      var cli = txIsClient(pid), pharma = (V2.pharmacies || []).filter(function (p) { return String(p.id) === pid; })[0];
      var ri = V2.rdvInfo ? V2.rdvInfo(pid) : null, pt = pharmaFrById(pid);
      return {
        pid: pid, client: cli,
        nom: nameOf(pid, (pharma && pharma.name) || (ri && ri.nom) || (pt && (pt[6] || pt[10])) || ''),
        ville: (pharma && pharma.ville) || (ri && ri.ville) || (pt && pt[7]) || '',
        titulaire: clientTitulaire(pid),
        email: (ri && ri.email) || (pt && pt[11]) || (pharma && pharma.email) || '',
        groupement: V2.pharmaPont.groupementDe(pid),
        lgo: txLgoDetect(pid, null)
      };
    },
    contact: function (pid) {
      var out = V2.pharmaPont.contactTout(pid);
      if (!V2.profil || !V2.profil.charger) return Promise.resolve(out);
      return V2.profil.charger('client', String(pid)).then(function (d) {
        d = d || {};
        if (String(d.email || '').trim()) out.email = String(d.email).trim();
        if (String(d.lgo || '').trim()) out.lgo = txLgoDetect(pid, d);
        return out;
      }, function () { return out; });
    }
  };
  V2.grpToggleCat = function (catKey) {
    var key = 'g_' + catKey, idx = -1;
    for (var i = 0; i < CATS.length; i++) { if (CATS[i].key === catKey) { idx = i; break; } }
    var cur = (key in grpCollapsed) ? grpCollapsed[key] : (idx !== 0);
    grpCollapsed[key] = !cur;
    var y = window.scrollY || 0; V2.render();
    try { window.scrollTo({ top: y, behavior: 'instant' }); } catch (e) { window.scrollTo(0, y); }
  };

  // ════════════════════════════════════════════
  // LISTES PERSONNALISÉES (Big pharma, PDA, NR…)
  // ════════════════════════════════════════════
  function renderListesList(root) {
    var lists = listsGet();
    var cards = lists.map(function (l) {
      var ids = listIdsObj(l), ca = 0, actSet = {};
      // 11/09/2026 — perf : par l'index ventes (une passe complète PAR liste sinon)
      Object.keys(ids).forEach(function (pid) {
        var ss = pharmaSalesAll(pid);
        for (var si = 0; si < ss.length; si++) ca += ss[si].mntNetHt || 0;
        if (aDesVentes(pid)) actSet[pid] = 1;
      });
      var nb = (l.ids || []).length, active = Object.keys(actSet).length;
      return '<a class="v2-row" onclick="V2.pharmaListOpen(\'' + esc(l.id) + '\')">' +
        '<span class="pl-badge">' + ICO('fiche', 16) + '</span>' +
        '<div style="flex:1;min-width:0"><div class="v2-row-name">' + esc(l.name) + '</div>' +
          '<div class="v2-row-meta mono">' + nb + ' pharmacie' + (nb > 1 ? 's' : '') + ' · ' + active + ' active' + (active > 1 ? 's' : '') + '</div></div>' +
        '<span class="v2-row-val mono">' + V2.fmtEur(ca) + '</span>' +
        '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
      '</a>';
    }).join('');
    var empty = '<div class="v2-empty"><div class="v2-empty-t">Aucune liste pour l\'instant</div>' +
      '<div class="v2-empty-d">Créez des listes sur mesure (ex : Big pharma, Pharma PDA, Liste NR) en piochant des pharmacies dans n\'importe quel groupement. Vous retrouvez leurs achats agrégés et l\'export PDF, exactement comme pour un groupement.</div></div>';
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
      '<div class="v2-wrap v2-u">' +
        teteOfficines('Vos listes sur mesure : des pharmacies que vous regroupez vous-même.',
          '<button type="button" class="v2-btn v2-btn-primary" onclick="V2.pharmaListNew()">' + ICO('plus', 18) + 'Nouvelle liste</button>') +
        (lists.length ? '<div class="v2-card">' + cards + '</div>' : empty) +
      '</div>';
  }

  function renderListeDetail(root, id) {
    var l = listGet(id);
    if (!l) { selList = null; renderListesList(root); return; }
    if (!window.BENCHMARK) {
      root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
        '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement du catalogue…</div></div>';
      V2.loadFiles(['bench', 'sagitta']).then(function () { if (V2.route && V2.route.name !== 'pharma') return; /* 11/09/2026 (phase 4) : l'écran a pu changer pendant l'attente */ V2.render(); });
      return;
    }
    demanderCatComplet();
    if (String(selPid) !== 'LST:' + id) { selPid = 'LST:' + id; selCips = new Set(); }
    var ids = listIdsObj(l);
    var data = productsForIds(ids, 'LST:' + id, null, true);
    var total = data.cats.reduce(function (s, o) { return s + o.rows.length; }, 0);
    var nb = (l.ids || []).length;
    var hero =
      '<div class="v2-card" style="margin-bottom:22px;padding:0">' +
        '<div style="display:flex;align-items:center;gap:14px;padding:20px 22px;border-bottom:1px solid var(--line);flex-wrap:wrap">' +
          '<span class="pl-badge pl-badge-big">' + ICO('fiche', 22) + '</span>' +
          '<div style="flex:1;min-width:160px">' +
            '<div style="font-size:20px;font-weight:800;letter-spacing:-.02em;line-height:1.1">' + esc(l.name) +
              ' <button class="pl-rename" title="Renommer" onclick="V2.pharmaListRename(\'' + esc(id) + '\')">' + ICO('fiche', 13) + '</button></div>' +
            '<div style="font-size:12px;color:var(--muted);margin-top:3px">' + nb + ' pharmacie' + (nb > 1 ? 's' : '') + ' · ' + data.panel + ' active' + (data.panel > 1 ? 's' : '') + ' · ' + total + ' produits commandés · ' + periodLabel() + '</div>' +
          '</div>' +
          '<div style="display:flex;gap:8px;flex-wrap:wrap">' +
            '<button class="v2-btn v2-btn-ghost" onclick="V2.pharmaListAddOpen(\'' + esc(id) + '\')">' + ICO('plus', 16) + 'Ajouter des pharmacies</button>' +
            (total ? '<button class="v2-btn v2-btn-primary" onclick="V2.listDownloadPdf(\'' + esc(id) + '\')">' + ICO('download', 17) + (selCips && selCips.size ? 'Liste · ' + selCips.size + ' produit' + (selCips.size > 1 ? 's' : '') : 'Liste d\'achats (PDF)') + '</button>' : '') +
            (total ? '<button class="v2-btn v2-btn-ghost" onclick="V2.listDownloadXlsx(\'' + esc(id) + '\')">' + ICO('download', 16) + 'Excel</button>' : '') +
            (total && V2.canShareFiles && V2.canShareFiles() ? '<button class="v2-btn v2-btn-ghost" onclick="V2.listDownloadPdf(\'' + esc(id) + '\',\'share\')">' + ICO('spark', 16) + 'Partager</button>' : '') +
          '</div>' +
        '</div>' +
      '</div>';
    var members = (V2.pharmacies || []).filter(function (p) { return ids[String(p.id)]; }).map(function (p) {
      var ps = pharmaSalesAll(p.id);
      return { p: p, ca: V2.sumCA(ps), active: aDesVentes(p.id), voit: V2.voitVentesDe(p.id) };
    }).sort(function (a, b) { return (b.active - a.active) || (b.ca - a.ca); });
    var memRows = members.map(function (m) {
      return '<div class="v2-row pl-mem" onclick="V2.go(\'pharma\',\'' + esc(String(m.p.id)) + '\')">' +
        '<span class="v2-row-dot" style="background:' + esc(m.p.color || 'var(--c-cat)') + '"></span>' +
        '<span class="v2-row-name">' + esc(m.p.name) + (m.p.ville ? ' <span style="color:var(--muted);font-weight:500">· ' + esc(m.p.ville) + '</span>' : '') +
          (m.p.groupement ? ' <span class="pl-mem-grp">' + esc(groupName(m.p)) + '</span>' : '') + '</span>' +
        (m.active ? (m.voit ? '<span class="v2-row-val mono">' + V2.fmtEur(m.ca) + '</span>' : '<span class="v2-row-meta">cliente</span>') : '<span class="v2-row-meta">non cliente</span>') +
        '<button class="pl-rm" title="Retirer de la liste" onclick="event.stopPropagation();V2.pharmaListRemovePh(\'' + esc(id) + '\',\'' + esc(String(m.p.id)) + '\')">' + ICO('close', 15, 2) + '</button>' +
      '</div>';
    }).join('');
    var membersCard =
      '<div class="v2-card" style="margin-bottom:22px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pharma', 17) + 'Pharmacies de la liste</div>' +
          '<span class="v2-card-link" onclick="V2.pharmaListAddOpen(\'' + esc(id) + '\')">+ Ajouter</span></div>' +
        (memRows || '<div class="v2-empty"><div class="v2-empty-d">Liste vide. Cliquez sur « Ajouter des pharmacies » pour piocher des officines (filtre par groupement disponible).</div></div>') +
      '</div>';
    var catsHtml = data.cats.length
      ? data.cats.map(function (o, i) { return renderGrpCatCard(o, i, data.panel, data.ovKey); }).join('')
      : (nb ? '<div class="v2-empty"><div class="v2-empty-d">Aucun achat identifié pour ces pharmacies.</div></div>' : '');
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
      '<div class="v2-wrap ph-detail" style="--accent:var(--pil-opp)">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;gap:12px;flex-wrap:wrap">' +
          '<button class="v2-back" onclick="V2.pharmaListBack()">' + ICO('back', 16) + 'Mes listes</button>' +
          '<button class="v2-btn v2-btn-ghost pl-del" onclick="V2.pharmaListDelete(\'' + esc(id) + '\')">' + ICO('close', 15, 2) + 'Supprimer la liste</button>' +
        '</div>' +
        hero +
        membersCard +
        (nb ? sectionHead('Liste d\'achats idéale', 'produits triés par nombre de pharmacies de la liste qui les commandent (Sortie)') : '') +
        (nb ? prodToolbar(data.ovKey) : '') +
        catsHtml +
      '</div>' +
      pharmaCartbar();
    refreshCartbar();
  }

  // ── Sélecteur d'ajout de pharmacies (modale) ──
  function renderPickModal(l) {
    var ex = document.getElementById('pl-pick'); if (ex) ex.parentNode.removeChild(ex);
    var grps = {}; (V2.pharmacies || []).forEach(function (p) { var g = groupName(p); grps[g] = 1; });
    var grpOpts = '<option value="">Tous les groupements</option>' +
      Object.keys(grps).sort().map(function (g) { return '<option value="' + esc(g) + '">' + esc(g) + '</option>'; }).join('');
    var m = document.createElement('div'); m.id = 'pl-pick'; m.className = 'pl-pick-ov';
    m.innerHTML =
      '<div class="pl-pick-card" onclick="event.stopPropagation()">' +
        '<div class="pl-pick-top"><div class="pl-pick-t">Ajouter à « ' + esc(l.name) + ' »</div>' +
          '<button class="prepa-x" onclick="V2.plPickClose()" title="Fermer">' + ICO('close', 18, 2) + '</button></div>' +
        '<div class="pl-pick-filters">' +
          '<input class="pl-pick-search" placeholder="Rechercher (nom, ville, CP)…" oninput="V2.plPickSearch(this.value)">' +
          '<select class="pl-pick-grp" onchange="V2.plPickGrp(this.value)">' + grpOpts + '</select>' +
        '</div>' +
        '<div class="pl-pick-list" id="pl-pick-list"></div>' +
        '<div class="pl-pick-foot"><span id="pl-pick-count" class="mono">0 sélectionnée</span>' +
          '<button class="v2-btn v2-btn-primary" onclick="V2.plPickConfirm(\'' + esc(l.id) + '\')">Ajouter à la liste</button></div>' +
      '</div>';
    m.addEventListener('click', function (e) { if (e.target === m) V2.plPickClose(); });
    document.body.appendChild(m);
    refreshPickList(); refreshPickCount();
  }
  function refreshPickList() {
    var box = document.getElementById('pl-pick-list'); if (!box) return;
    var l = selList ? listGet(selList) : null;
    var have = {}; (l && l.ids || []).forEach(function (x) { have[String(x)] = 1; });
    var ql = (plPick.q || '').toLowerCase().trim();
    var rows = (V2.pharmacies || []).filter(function (p) {
      if (plPick.grp && groupName(p) !== plPick.grp) return false;
      if (ql && ((p.name || '') + ' ' + (p.ville || '') + ' ' + (p.cp || '')).toLowerCase().indexOf(ql) < 0) return false;
      return true;
    }).slice(0, 500);
    box.innerHTML = rows.map(function (p) {
      var pid = String(p.id), inList = !!have[pid], sel = !!plPick.set[pid];
      return '<div class="pl-pick-row' + (inList ? ' in' : '') + '"' + (inList ? '' : ' onclick="V2.plPickToggle(\'' + esc(pid) + '\')"') + '>' +
        '<span class="pl-pick-chk' + (sel || inList ? ' on' : '') + '">' + ((sel || inList) ? ICO('check', 13, 2.4) : '') + '</span>' +
        '<div style="flex:1;min-width:0"><div class="pl-pick-n">' + esc(p.name) + '</div>' +
          '<div class="pl-pick-a">' + esc(p.ville || '') + (p.groupement ? ' · ' + esc(groupName(p)) : '') + '</div></div>' +
        (inList ? '<span class="pl-pick-tag">déjà</span>' : '') +
      '</div>';
    }).join('') || '<div style="padding:22px;text-align:center;color:var(--muted)">Aucune pharmacie.</div>';
  }
  function refreshPickCount() {
    var n = Object.keys(plPick.set || {}).length, c = document.getElementById('pl-pick-count');
    if (c) c.textContent = n + ' sélectionnée' + (n > 1 ? 's' : '');
  }

  // ════════════════════════════════════════════
  // CARTE DE MON SECTEUR
  // ════════════════════════════════════════════
  var _secMap = null;
  function ensureLeafletP(cb) {
    if (window.L && window.L.map) { cb(); return; }
    if (window.__leafletLoadingP) { setTimeout(function () { ensureLeafletP(cb); }, 200); return; }
    window.__leafletLoadingP = true;
    var css = document.createElement('link'); css.rel = 'stylesheet';
    css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    var s = document.createElement('script'); s.src = 'vendor/leaflet/leaflet.js';
    s.onload = function () { cb(); }; s.onerror = function () { cb(); }; document.head.appendChild(s);
  }
  // CA total d'une officine (respecte le filtre commercial)
  function caOfPharma(pid) { return V2.sumCA(pharmaSales(pid)); }
  // palette par CA : prospect (gris) → client (bleu de + en + foncé)
  function secStyle(ca) {
    if (ca <= 0) return { r: 5, color: '#9AA1B2', fill: '#C4CAD6' };
    if (ca < 3000) return { r: 7, color: '#0050E6', fill: '#7FB0FF' };
    if (ca < 12000) return { r: 9, color: '#0050E6', fill: '#3D86FF' };
    if (ca < 35000) return { r: 12, color: '#0034A0', fill: '#0050E6' };
    return { r: 16, color: '#0034A0', fill: '#0034A0' };
  }
  var _carteAnnDemande = false;
  function renderCarte(root) {
    var commBar = commSelect();
    // 06/11/2026 — même point que la grande carte (décision de Will) : l'annuaire (V2.pointAnnuaire), sinon le point WML,
    // qui n'est que le centre de la commune. Côté JARVIS seulement, comme la liste ; une seule demande de chargement.
    var ann = !isOpso() && V2.pointAnnuaire;
    if (ann && !window.PHARMA_FR && V2.ensurePharmaFr && !_carteAnnDemande) {
      _carteAnnDemande = true;
      V2.ensurePharmaFr(function () { if (V2.route && V2.route.name === 'pharma' && !V2.route.param && pharmaView === 'carte') V2.render(); });
    }
    var withGeo = [];
    (V2.pharmacies || []).forEach(function (p) {
      if (V2.commFilter && (p.comms || []).indexOf(V2.commFilter) < 0) return;
      var pt = ann ? V2.pointAnnuaire(p.id, p.cp) : null;
      if (!pt && typeof p.lat === 'number' && typeof p.lng === 'number') pt = [p.lat, p.lng];
      if (pt) withGeo.push({ p: p, pt: pt });
    });
    root.innerHTML = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' }) +
      '<div class="v2-wrap v2-u">' +
        teteOfficines('La carte de votre secteur · ' + V2.fmtNum(withGeo.length) + ' officine' + (withGeo.length > 1 ? 's' : '') + ' localisée' + (withGeo.length > 1 ? 's' : '')) +
        (commBar ? '<div class="of-bar">' + commBar + '</div>' : '') +
        '<div class="sec-mapwrap"><div class="sec-map" id="sec-map"></div>' +
          '<div class="sec-legend">' +
            '<div class="sec-legend-t">Chiffre d\'affaires</div>' +
            '<div class="sec-legend-row"><span class="sec-dot" style="width:8px;height:8px;background:#C4CAD6;border-color:#9AA1B2"></span>prospect / pas de vente</div>' +
            '<div class="sec-legend-row"><span class="sec-dot" style="width:10px;height:10px;background:#7FB0FF;border-color:#0050E6"></span>jusqu\'à 3 k€</div>' +
            '<div class="sec-legend-row"><span class="sec-dot" style="width:13px;height:13px;background:#3D86FF;border-color:#0050E6"></span>3 – 12 k€</div>' +
            '<div class="sec-legend-row"><span class="sec-dot" style="width:16px;height:16px;background:#0050E6;border-color:#0034A0"></span>12 – 35 k€</div>' +
            '<div class="sec-legend-row"><span class="sec-dot" style="width:20px;height:20px;background:#0034A0;border-color:#0034A0"></span>35 k€ et +</div>' +
          '</div>' +
        '</div>' +
      '</div>';
    ensureLeafletP(function () { initSecteurMap(withGeo); });
  }
  function initSecteurMap(list) {
    var el = document.getElementById('sec-map'); if (!el) return;
    if (!window.L) { el.innerHTML = '<div style="padding:40px;text-align:center;color:var(--muted)">Carte indisponible — vérifiez votre connexion internet.</div>'; return; }
    if (_secMap) { try { _secMap.remove(); } catch (e) {} _secMap = null; }
    el.innerHTML = '';
    _secMap = window.L.map(el, { scrollWheelZoom: true, preferCanvas: true }).setView([46.7, 2.4], 6);
    V2.fondCarte(_secMap);
    var pts = [];
    list.forEach(function (x) {
      var p = x.p, ca = caOfPharma(p.id), st = secStyle(ca);
      var mk = window.L.circleMarker(x.pt, { radius: st.r, color: st.color, weight: 1.5, fillColor: st.fill, fillOpacity: .82 });
      var pop = '<b>' + esc(p.name) + '</b>' + (p.ville ? '<br>' + esc(p.cp || '') + ' ' + esc(p.ville) : '') +
        (p.groupement ? '<br><span style="color:#737A8C">' + esc(groupName(p)) + '</span>' : '') +
        (V2.voitVentesDe(p.id) ? '<br><b style="color:#0050E6">' + V2.fmtEur(ca) + '</b> de CA' : '') +
        '<br><a href="#" onclick="V2.go(\'pharma\',\'' + esc(String(p.id)) + '\');return false" style="color:#0050E6;font-weight:700">Ouvrir la fiche →</a>';
      mk.bindPopup(pop); mk.addTo(_secMap); pts.push(x.pt);
    });
    if (pts.length) { try { _secMap.fitBounds(pts, { padding: [40, 40], maxZoom: 11 }); } catch (e) {} }
    setTimeout(function () { try { _secMap.invalidateSize(); } catch (e) {} }, 120);
  }

  // ── Touches motion (façon Framer Motion), 100% via l'API V2.motion ─────
  // Appelé après chaque rendu du pilier. Tout est RM-safe (l'API pose l'état
  // final sans animation si prefers-reduced-motion). Aucune logique touchée :
  // on ne fait qu'animer transform/opacity d'éléments déjà rendus.
  function applyPharmaMotion(root) {
    var M = V2.motion; if (!M || !root) return;

    // 1) Cascade d'entrée sur les cartes « quoi lui proposer » + les listes d'achats.
    var props = root.querySelectorAll('.phf-props .phf-prop');
    if (props.length) M.stagger(props, { step: 55, y: 10, duration: 300 });

    // 2) KPIs de l'officine : le count-up [data-count] est déjà auto-branché ;
    //    on le déclenche à coup sûr quand la carte entête arrive à l'écran.
    var kcard = root.querySelector('.phf-hcard');
    if (kcard) {
      M.inView(kcard, function (el) {
        var nums = el.querySelectorAll('.phf-hkpi-v[data-count]');
        for (var i = 0; i < nums.length; i++) M.countUp(nums[i]);
      });
    }

    // 2bis) Graphe CA du tableau de bord : les barres poussent en cascade depuis
    //       la ligne de base (transform:scaleY uniquement — jamais width/height),
    //       puis valeurs et repères fondent en douceur. RM-safe via V2.motion.
    var fills = root.querySelectorAll('.ph-mchart .ph-mbar-fill');
    for (var f = 0; f < fills.length; f++) {
      M.animate(fills[f], [
        { transform: 'scaleY(0)' },
        { transform: 'scaleY(1)' }
      ], { duration: 480, delay: 140 + Math.min(f, 12) * 50, easing: M.ease.out, to: { transform: 'scaleY(1)' } });
    }
    if (fills.length) {
      M.stagger(root.querySelectorAll('.ph-mchart .ph-mbar-v'), { step: 50, y: 4, duration: 260, delay: 220 });
      M.stagger(root.querySelectorAll('.ph-dash-kfs .ph-dash-kf'), { step: 60, y: 6, duration: 280, delay: 340 });
    }

    // 3) CTA primaire (télécharger la liste d'achats PDF) rendu magnétique.
    var cta = root.querySelector('.phf-pdf:not(.phf-pdf-ghost)');
    if (cta) M.magnetic(cta);

    // 4) Révélation douce du contenu de la section repliable qui vient de s'ouvrir.
    if (_justOpenedSection) {
      var head = root.querySelector('.v2-section-head[data-sec="' + _justOpenedSection + '"]');
      var body = head && head.parentNode ? head.nextElementSibling : null;
      if (body) M.enter(body, { y: 6, duration: 260 });
      _justOpenedSection = null;
    }
  }

  V2.pages.pharma = {
    render: function (root, param) {
      var _out = (function () {
      // deep-link d'une sous-vue depuis l'accueil/⌘K : V2.go('pharma','groupements'|'listes'|'carte'|'officines')
      // consommé UNE SEULE FOIS (sinon ça réinitialise selGroup/selList à chaque rendu → on ne peut plus ouvrir un groupement)
      if (param === 'groupements' || param === 'listes' || param === 'carte' || param === 'officines') {
        pharmaView = param; selGroup = null; selList = null; param = null;
        if (V2.route) V2.route.param = null;
      }
      if (param) { renderDetail(root, param); return; }
      if (pharmaView === 'groupements') {
        // 03/12/2026 — espace Escale : classement + carte des groupements Escale (v2-grp-escale.js, choix de Will V1 + V2).
        if (!selGroup && window.V2_BRAND && window.V2_BRAND.escale && V2.pages.grpEscale) { V2.pages.grpEscale.render(root); return; }
        if (selGroup) renderGroupementDetail(root, selGroup);
        else renderGroupementsList(root);
        return;
      }
      if (pharmaView === 'listes') {
        if (selList) renderListeDetail(root, selList);
        else renderListesList(root);
        return;
      }
      if (pharmaView === 'carte') { renderCarte(root); return; }
      renderList(root);
      })();
      // Touches motion post-rendu (RM-safe, transform/opacity uniquement).
      try {
        if (typeof requestAnimationFrame === 'function') requestAnimationFrame(function () { applyPharmaMotion(root); });
        else applyPharmaMotion(root);
      } catch (e) {}
      return _out;
    }
  };

  // ── Styles spécifiques au pilier (injectés une fois) ───────────
  // Cohérents avec v2.css ; aucune classe .v2-* du design system n'est redéfinie.
  // 28/10/2026 — une note coupée sur une ligne se déplie au toucher (téléphone : pas de survol). iOS n'envoie le clic délégué
  // qu'aux éléments « cliquables » : d'où cursor:pointer sous (hover:none).
  if (!V2._phaLu) {
    V2._phaLu = true;
    document.addEventListener('click', function (e) {
      var t = e.target && e.target.closest && e.target.closest('.pha .pha-sub, .pha .pha-grpdesc');
      if (t && !(e.target.closest('a, button, input, select, textarea'))) t.classList.toggle('pha-lu');
    });
  }
  if (!document.getElementById('v2-pharma-style')) {
    var st = document.createElement('style');
    st.id = 'v2-pharma-style';
    st.textContent = [
      '.v2-prospect{display:flex;flex-direction:column;gap:0}',
      '.v2-prospect-hd{padding:18px 20px}',
      '.v2-prospect-top{display:flex;align-items:center;gap:14px}',
      '.v2-prospect-a{color:var(--muted);font-size:13px;margin-top:2px}',
      '.v2-prospect-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}',
      '.v2-prospect-extra{margin-top:6px;font-size:12px;color:var(--muted);overflow-wrap:anywhere}',
      '.v2-prospect-extra a{color:inherit;text-decoration:underline}',
      '.v2-prospect-extra.v2-cessee{color:var(--c-rose-txt);font-weight:700}',
      '.v2-prospect-extra.v2-retraite{color:var(--c-amber-txt);font-weight:700}',
      // Estimation « probable » (grossiste/génériqueur, jamais une donnée connue) :
      // italique, teinte ambre distincte du reste de la fiche.
      '.v2-prospect-probable{margin-top:8px;font-size:12px;font-style:italic;color:var(--c-amber-txt);display:flex;flex-direction:column;gap:2px}',
      '.v2-prospect-probable span{font-weight:700;font-style:normal}',
      '.v2-prospect-probable b{font-weight:600}',
      '.v2-chip.pr{background:color-mix(in srgb,var(--ip-blue) 12%,#fff);color:var(--ip-blue);box-shadow:0 0 0 1px color-mix(in srgb,var(--ip-blue) 22%,transparent) inset}',
      '.v2-prospect-note{margin:14px 0 0;font-size:12.5px;line-height:1.5;color:var(--muted)}',
      '.v2-prospect-acts{padding:14px 18px;display:flex;gap:10px;flex-wrap:wrap}',
      '.v2-pharma-pin{width:46px;height:46px;border-radius:14px;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;box-shadow:0 3px 9px rgba(16,19,28,.18),0 1px 0 rgba(255,255,255,.25) inset}',
      '.v2-pharma-stats{display:grid;grid-template-columns:repeat(4,1fr)}',
      '@media(max-width:720px){.v2-pharma-stats{grid-template-columns:repeat(2,1fr)}}',
      '.v2-pharma-stat{padding:16px 22px;border-right:1px solid var(--line);border-top:1px solid var(--line)}',
      '.v2-pharma-stat:nth-child(-n+4){border-top:none}',
      '.v2-pharma-stat:nth-child(4n){border-right:none}',
      '@media(max-width:720px){.v2-pharma-stat:nth-child(2n){border-right:none}.v2-pharma-stat:nth-child(2){border-top:none}}',
      '.v2-pharma-stat-l{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:700}',
      '.v2-pharma-stat-v{font-size:22px;font-weight:700;letter-spacing:-.03em;margin-top:6px;color:var(--sc,var(--ip-ink))}',
      '.v2-cat{margin-bottom:13px;transition:box-shadow .2s var(--ease)}',
      '.v2-cat.open{box-shadow:var(--sh-3)}',
      '.v2-cat-head{display:flex;align-items:center;gap:14px;padding:15px 20px;cursor:pointer;user-select:none;transition:background .14s}',
      '.v2-cat-head:hover{background:var(--card-2)}',
      '.v2-cat-accent{width:5px;align-self:stretch;border-radius:3px;flex-shrink:0;min-height:34px}',
      '.v2-cat-titles{flex:1;min-width:0}',
      '.v2-cat-t{font-size:15px;font-weight:800;letter-spacing:-.02em;display:flex;align-items:baseline;gap:9px;flex-wrap:wrap}',
      '.v2-cat-sub{font-size:12px;font-weight:600;color:var(--muted);font-family:var(--mono);font-variant-numeric:tabular-nums}',
      '.v2-cat-meta{font-size:12px;color:var(--muted);margin-top:3px}',
      '.v2-cat-chev{color:var(--muted-2);flex-shrink:0;transition:transform .25s var(--ease)}',
      '.v2-cat-chev.open{transform:rotate(90deg)}',
      '.v2-cat-table-wrap{overflow-x:auto;border-top:1px solid var(--line)}',
      '.v2-cat-prod{font-weight:600}',
      '.v2-cat-empty{padding:22px 20px;text-align:center;color:var(--muted);font-size:13px;border-top:1px solid var(--line)}',
      // ── Tableau de bord officine : graphe CA visible dès l'arrivée ──
      '.ph-act-grid{display:grid;grid-template-columns:minmax(0,1.08fr) minmax(0,1fr);gap:14px;margin-bottom:6px}',
      '@media(max-width:960px){.ph-act-grid{grid-template-columns:1fr}}',
      '.ph-dash-chart{padding:18px 20px 16px;display:flex;flex-direction:column}',
      '.ph-dash-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:16px}',
      '.ph-dash-period{font-size:12px;color:var(--muted);font-weight:600;white-space:nowrap}',
      '.ph-mchart{display:flex;align-items:flex-end;gap:10px;height:168px;flex:1}',
      '.ph-mbar{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;min-width:0}',
      '.ph-mbar-v{font-size:12px;font-weight:700;color:var(--muted)}',
      '.ph-mbar-track{flex:1;width:100%;max-width:44px;display:flex;align-items:flex-end;background:var(--line-2);border-radius:8px 8px 3px 3px;overflow:hidden}',
      '.ph-mbar-fill{display:block;width:100%;border-radius:8px 8px 3px 3px;background:linear-gradient(180deg,color-mix(in srgb,var(--ip-blue) 46%,#fff),color-mix(in srgb,var(--ip-blue) 78%,#fff));transform-origin:50% 100%}',
      '.ph-mbar-l{font-size:12px;color:var(--muted);font-weight:600}',
      /* Mois record : seul accent fort du graphe (hiérarchie calme façon Launcher) */
      '.ph-mbar-hot .ph-mbar-fill{background:linear-gradient(180deg,var(--ip-blue),var(--ip-blue-d));box-shadow:0 2px 8px color-mix(in srgb,var(--ip-blue) 32%,transparent)}',
      '.ph-mbar-hot .ph-mbar-v{color:var(--ip-blue);font-weight:800}',
      '.ph-mbar-hot .ph-mbar-l{color:var(--ip-ink);font-weight:700}',
      /* Repères dérivés sous le graphe (moyenne · meilleur mois · mois actifs) */
      '.ph-dash-kfs{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px dashed var(--line)}',
      '.ph-dash-kf{flex:1;min-width:104px;background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-md);padding:9px 12px}',
      '.ph-dash-kf-l{display:block;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);white-space:nowrap}',
      '.ph-dash-kf-v{display:block;font-size:14.5px;font-weight:800;letter-spacing:-.01em;margin-top:3px;color:var(--ip-ink)}',
      '.ph-dash-kf-v small{font-size:12px;color:var(--muted);font-weight:600}',
      '.ph-tr-cat{display:flex;align-items:center;gap:8px;font-weight:600;font-size:13.5px}',
      '.ph-tr-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}',
      '.ph-tr-sub{font-size:12px;color:var(--muted);font-family:var(--mono);font-weight:500;margin-left:2px;font-variant-numeric:tabular-nums}',
      '.ph-tr-bar{height:4px;border-radius:999px;background:var(--line);overflow:hidden;margin-top:6px}',
      '.ph-tr-bar span{display:block;height:100%;border-radius:999px}',
      // ── Top 5 par catégorie ──
      // ── Détail mois par mois × catégorie (heatmap calme) ──
      '.ph-mcat{margin-top:var(--section-gap,20px)}',
      '.ph-mcat-wrap{overflow-x:auto;border:1px solid var(--line);border-radius:var(--r-md);background:var(--card)}',
      '.ph-mcat-table{border-collapse:collapse;width:100%;font-size:12.5px}',
      '.ph-mcat-table th,.ph-mcat-table td{padding:7px 11px;white-space:nowrap;border-bottom:1px solid var(--line-2,var(--line))}',
      '.ph-mcat-table tbody tr:last-child td,.ph-mcat-table tbody tr:last-child th{border-bottom:none}',
      '.ph-mcat-corner{font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}',
      '.ph-mcat-mth{text-align:right;font-size:12px;font-weight:700;color:var(--muted);text-transform:capitalize}',
      '.ph-mcat-rh{text-align:left;font-weight:600;color:var(--ip-ink);position:sticky;left:0;background:var(--card);z-index:1}',
      '.ph-mcat-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:7px;vertical-align:middle}',
      '.ph-mcat-c{text-align:right;font-variant-numeric:tabular-nums;color:var(--ip-ink);font-weight:600}',
      '.ph-mcat-z{color:var(--muted-2)}',
      '.ph-mcat-tot{text-align:right;font-variant-numeric:tabular-nums;font-weight:800;color:var(--ip-blue);background:var(--card-2)}',
      '.ph-mcat-ev-h{text-align:right;font-size:12px;text-transform:uppercase;letter-spacing:.04em;color:var(--muted)}',
      '.ph-mcat-ev{text-align:right;font-size:12px;font-weight:800;white-space:nowrap;color:var(--muted-2)}',
      '.ph-mcat-ev.up{color:var(--c-mint-txt)}.ph-mcat-ev.dn{color:var(--c-rose)}',
      // bandeau KPI de la fiche = mêmes cartes que Pilotage, juste resserré
      '.ph-kpis{margin-bottom:14px}',
      '.ph-act-below{margin-top:16px}',
      '.ph-kpis .v2-kpi{padding:13px 15px}',
      '.ph-kpis .v2-kpi-v{font-size:21px;margin-top:5px;white-space:nowrap}',
      '.ph-kpis .v2-kpi-v small{font-size:12px;font-weight:600;color:var(--muted)}',
      '.ph-kpis .v2-kpi-d{font-size:12px;line-height:1.3}',
      '.ph-mcat-trow th,.ph-mcat-trow td{font-weight:800;background:var(--card-2);color:var(--ip-ink);border-top:1px solid var(--line)}',
      '.ph-top-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(270px,1fr));gap:14px}',
      '.ph-top-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-1);overflow:hidden}',
      '.ph-top-head{display:flex;align-items:center;gap:9px;padding:12px 15px;border-bottom:1px solid var(--line)}',
      '.ph-top-dot{width:9px;height:9px;border-radius:50%;flex-shrink:0}',
      '.ph-top-t{font-weight:800;font-size:13.5px;letter-spacing:-.01em;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ph-top-n{font-size:12px;color:var(--muted);flex-shrink:0}',
      '.ph-top-row{display:flex;align-items:center;gap:10px;padding:8px 15px;border-bottom:1px solid var(--line-2)}',
      '.ph-top-row:last-child{border-bottom:none}',
      '.ph-top-rank{font-size:12px;color:var(--muted-2);width:14px;flex-shrink:0;text-align:right}',
      '.ph-top-name{flex:1;min-width:0;font-size:12.5px;font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ph-top-val{font-size:12px;font-weight:700;color:var(--ip-ink-2);flex-shrink:0}',
      '.ph-top-q{color:var(--muted);font-weight:500}',
      // 02/10/2026 — quatre onglets : au téléphone ils se rangent deux par deux (sinon 413 px dans 360)
      '@media (max-width:760px){.v2-tabs.ph-v4{display:grid;grid-template-columns:1fr 1fr;width:100%}.v2-tabs.ph-v4 .v2-tab{width:100%}}',
      // onglets Officines / Groupements
      '.ph-vtabs{display:flex;gap:6px;margin:6px 0 18px}',
      '.ph-vtab{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line);background:var(--card);border-radius:12px;padding:9px 16px;font-family:var(--font);font-size:13.5px;font-weight:700;color:var(--muted);cursor:pointer;box-shadow:var(--sh-1);transition:.16s var(--ease)}',
      '.ph-vtab svg{color:currentColor}',
      '.ph-vtab:hover{color:var(--ip-ink);border-color:var(--line-strong);transform:translateY(-1px)}',
      '.ph-vtab.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff;box-shadow:0 3px 9px rgba(0,80,230,.26)}',
      '.ph-vtab.on:hover{color:#fff;transform:translateY(-1px)}',
      /* Onglets de la fiche officine (Vue d\'ensemble / Audit) : segmented control net */
      '.ph-fiche-tabs{position:relative;background:var(--card-2);border:1px solid var(--line);border-radius:14px;padding:4px;gap:4px !important;box-shadow:var(--sh-1) inset}',
      '.ph-fiche-tabs .ph-vtab{border:1px solid transparent;background:transparent;box-shadow:none;border-radius:10px;padding:10px 18px}',
      '.ph-fiche-tabs .ph-vtab:hover{background:var(--card);border-color:var(--line);transform:none}',
      '.ph-fiche-tabs .ph-vtab.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff;box-shadow:0 3px 10px rgba(0,80,230,.28);transform:none}',
      '.ph-froid{font-size:8.5px;font-weight:800;letter-spacing:.03em;padding:1px 5px;border-radius:5px;color:var(--c-froid);background:color-mix(in srgb,var(--c-froid) 13%,#fff)}',
      '.ph-offre-avec{display:block;max-width:14em;margin:2px 0 0 auto;font-size:11.5px;font-weight:600;line-height:1.3;color:var(--muted)}',   /* max-width : la mention ne doit pas élargir la colonne du prix (les noms passaient sur 2 lignes) */
      '.ph-offre{font-size:8.5px;font-weight:800;letter-spacing:.03em;padding:1px 5px;border-radius:5px;color:var(--c-amber);background:color-mix(in srgb,var(--c-amber) 14%,#fff);text-transform:uppercase}',
      '.ph-manual{font-size:8.5px;font-weight:800;letter-spacing:.03em;padding:1px 5px;border-radius:5px;color:var(--pil-opp);background:color-mix(in srgb,var(--pil-opp) 13%,#fff);text-transform:uppercase}',
      '.ph-rmprod{width:26px;height:26px;border-radius:7px;border:1px solid var(--line);background:var(--card);color:var(--muted-2);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;transition:.15s var(--ease)}',
      '.ph-rmprod:hover{color:var(--c-rose);border-color:color-mix(in srgb,var(--c-rose) 35%,var(--line));background:color-mix(in srgb,var(--c-rose) 8%,#fff)}',
      // ── Listes personnalisées ──
      '.pl-badge{width:38px;height:38px;border-radius:11px;flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(150deg,var(--pil-opp),#16804f);box-shadow:0 3px 9px rgba(30,158,106,.28),0 1px 0 rgba(255,255,255,.25) inset}',
      '.pl-badge-big{width:48px;height:48px;border-radius:13px}',
      '.pl-rename{border:none;background:transparent;color:var(--muted-2);cursor:pointer;padding:2px;vertical-align:middle;border-radius:6px;transition:.15s var(--ease)}',
      '.pl-rename:hover{color:var(--ip-blue);background:var(--halo)}',
      '.pl-mem{cursor:pointer}',
      '.pl-mem-grp{font-size:12px;font-weight:700;color:var(--muted-2);background:var(--card-2);border:1px solid var(--line);border-radius:999px;padding:1px 8px;margin-left:6px;vertical-align:middle}',
      '.pl-rm{flex-shrink:0;width:28px;height:28px;border-radius:8px;border:1px solid var(--line);background:var(--card);color:var(--muted-2);cursor:pointer;display:flex;align-items:center;justify-content:center;margin-left:8px;transition:.15s var(--ease)}',
      '.pl-rm:hover{color:var(--c-rose);border-color:color-mix(in srgb,var(--c-rose) 35%,var(--line));background:color-mix(in srgb,var(--c-rose) 8%,#fff)}',
      '.pl-del{color:var(--c-rose) !important}',
      // modale d\'ajout de pharmacies
      '.pl-pick-ov{position:fixed;inset:0;z-index:130;display:flex;align-items:center;justify-content:center;padding:4vh 16px;background:rgba(16,19,28,0.55);}',
      '.pl-pick-card{width:min(560px,96vw);max-height:90vh;display:flex;flex-direction:column;background:var(--card);border-radius:20px;box-shadow:var(--sh-pop);overflow:hidden}',
      '.pl-pick-top{display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--line)}',
      '.pl-pick-t{flex:1;font-weight:800;font-size:15.5px;letter-spacing:-.01em}',
      '.pl-pick-filters{display:flex;gap:8px;padding:12px 16px;border-bottom:1px solid var(--line);flex-wrap:wrap}',
      '.pl-pick-search{flex:1;min-width:160px;border:1px solid var(--line);border-radius:var(--r-control);padding:9px 12px;font-family:var(--font);font-size:13.5px;background:var(--surf-sunken)}',
      '.pl-pick-grp{border:1px solid var(--line);border-radius:var(--r-control);padding:9px 12px;font-family:var(--font);font-size:13px;background:var(--card);max-width:200px}',
      '.pl-pick-list{flex:1;overflow-y:auto;padding:6px 0}',
      '.pl-pick-row{display:flex;align-items:center;gap:11px;padding:9px 16px;cursor:pointer;transition:background .12s}',
      '.pl-pick-row:hover{background:var(--card-2)}',
      '.pl-pick-row.in{opacity:.6;cursor:default}',
      '.pl-pick-chk{width:20px;height:20px;border-radius:6px;border:1.5px solid var(--line-strong);flex-shrink:0;display:flex;align-items:center;justify-content:center;color:#fff;transition:.12s var(--ease)}',
      '.pl-pick-chk.on{background:var(--ip-blue);border-color:var(--ip-blue)}',
      '.pl-pick-n{font-size:13.5px;font-weight:700;letter-spacing:-.01em}',
      '.pl-pick-a{font-size:12px;color:var(--muted);margin-top:1px}',
      '.pl-pick-tag{font-size:12px;font-weight:700;color:var(--muted-2);background:var(--card-2);border:1px solid var(--line);border-radius:999px;padding:2px 8px;flex-shrink:0}',
      '.pl-pick-foot{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 16px;border-top:1px solid var(--line);background:var(--card-2)}',
      // carte de secteur
      '.sec-mapwrap{position:relative;border-radius:var(--r-card);overflow:hidden;border:1px solid var(--line);box-shadow:var(--sh-1)}',
      '.sec-map{width:100%;height:calc(100vh - 280px);min-height:420px;background:#EAEEF3}',
      '.sec-legend{position:absolute;right:14px;bottom:14px;z-index:500;background:rgba(255,255,255,0.96);border:1px solid var(--line);border-radius:12px;padding:11px 13px;box-shadow:var(--sh-2);font-size:12px}',
      '.sec-legend-t{font-weight:800;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin-bottom:7px}',
      '.sec-legend-row{display:flex;align-items:center;gap:8px;color:var(--ip-ink-2);margin-bottom:4px;font-weight:600}',
      '.sec-dot{display:inline-block;border-radius:50%;border:1.5px solid;flex-shrink:0}',
      '.sec-map .leaflet-popup-content{font:13px/1.45 var(--font,sans-serif);margin:10px 12px}',
      // logo groupement (image réelle ou badge initiales)
      '.grp-logo{width:38px;height:38px;border-radius:10px;flex-shrink:0;background:#fff;border:1px solid var(--line);display:flex;align-items:center;justify-content:center;overflow:hidden;box-shadow:var(--sh-1)}',
      '.grp-logo img{max-width:100%;max-height:100%;object-fit:contain}',
      '.grp-logo-x{background:var(--c-cat);color:#fff;font-weight:800;font-size:14px;border:none}',
      '.grp-logo-big{width:48px;height:48px;border-radius:13px}',
      '.grp-logo-big.grp-logo-x{font-size:17px}',
      // ── Modal aperçu prépa RDV ──
      '.prepa-modal{position:fixed;inset:0;z-index:120;background:rgba(16,19,28,0.55);display:flex;align-items:flex-start;justify-content:center;padding:4vh 16px;opacity:0;pointer-events:none;transition:opacity .2s var(--ease)}',
      '.prepa-modal.open{opacity:1;pointer-events:auto}',
      '.prepa-dialog{width:min(900px,96vw);max-height:92vh;background:var(--card);border-radius:20px;box-shadow:var(--sh-pop);display:flex;flex-direction:column;overflow:hidden;transform:scale(.97);transition:transform .24s var(--ease)}',
      '.prepa-modal.open .prepa-dialog{transform:scale(1)}',
      '.prepa-top{display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--line);background:rgba(251,252,254,.85)}',
      '.prepa-tt{display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;letter-spacing:-.01em;flex:1}',
      '.prepa-tt svg{color:var(--ip-blue)}',
      '.prepa-x{width:34px;height:34px;border-radius:10px;border:1px solid var(--line);background:var(--card);color:var(--muted);cursor:pointer;display:flex;align-items:center;justify-content:center;transition:.16s var(--ease)}',
      '@media(max-width:640px){.prepa-x{width:44px;height:44px}}',   // 26/11/2026 : croix de « Transmettre à… » à 44 px au doigt
      '.prepa-x:hover{color:var(--ip-ink);transform:rotate(90deg)}',
      '.prepa-scroll{overflow-y:auto;overflow-x:hidden;padding:24px;background:#EBEEF4;flex:1}',
      '.prepa-holder{margin:0 auto;overflow:hidden;border-radius:8px;box-shadow:0 14px 44px rgba(16,19,28,.2)}',
      '.prepa-sheet{width:794px;transform-origin:top left;background:#fff}',
      '@media(max-width:560px){.prepa-top{flex-wrap:wrap}.prepa-top .v2-btn{order:3;width:100%}}',
      // Badge "opportunités" dans la liste des officines
      '.v2-row-opp{flex-shrink:0;font-size:12px;font-weight:700;color:var(--c-opp);background:color-mix(in srgb,var(--c-opp) 12%,transparent);border:1px solid color-mix(in srgb,var(--c-opp) 26%,transparent);border-radius:999px;padding:3px 10px;letter-spacing:-.01em}',
      '.v2-row-opp-pending{color:var(--muted-2);background:var(--card-2);border-color:var(--line);font-weight:600}',
      // Bouton + de sélection produit (devient ✓ vert une fois coché)
      '.opp-add{width:28px;height:28px;border-radius:9px;border:1px solid var(--line);background:var(--card);color:var(--muted);display:inline-flex;align-items:center;justify-content:center;cursor:pointer;transition:all .14s var(--ease);flex-shrink:0}',
      '.opp-add:hover{border-color:var(--c-opp);color:var(--c-opp);background:color-mix(in srgb,var(--c-opp) 8%,transparent)}',
      '.opp-add.on{background:var(--c-opp);border-color:var(--c-opp);color:#fff;box-shadow:0 2px 6px color-mix(in srgb,var(--c-opp) 40%,transparent)}',
      '.opp-add.on:hover{background:var(--c-opp);color:#fff}',
      // ── Best-sellers IP à pousser (analyse volumes) ──
      '.ipv-row{display:flex;align-items:center;gap:12px;padding:11px 16px;border-bottom:1px solid var(--line)}',
      '.ipv-row:last-child{border-bottom:none}',
      '.net-scope{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px}',
      '.net-scope-b{flex:0 1 auto;padding:7px 13px;border-radius:9px;border:1px solid var(--line);background:var(--card);font-family:var(--font);font-size:12.5px;font-weight:700;color:var(--muted);cursor:pointer;white-space:nowrap;transition:background .15s,color .15s,border-color .15s}',
      '.net-scope-b:hover{color:var(--ip-ink)}',
      '.net-scope-b.on{background:var(--ip-blue);color:#fff;border-color:var(--ip-blue)}',
      /* ===== Fiche officine master-détail (phf-) ===== */
      '.phf-shell{display:grid;grid-template-columns:312px 1fr;gap:18px;align-items:start}',
      '.phf-rail{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-1);overflow:hidden;position:sticky;top:74px}',
      '.phf-offhead{padding:20px;background:linear-gradient(150deg,var(--ip-blue),var(--ip-blue-d));color:#fff;position:relative;overflow:hidden}',
      '.phf-offhead::after{content:"";position:absolute;right:-30px;top:-30px;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.08)}',
      '.phf-code{display:inline-block;font-family:var(--mono);font-size:12px;font-weight:700;letter-spacing:.04em;background:rgba(255,255,255,.16);color:#fff;padding:4px 9px;border-radius:var(--r-pill);margin-bottom:11px;font-variant-numeric:tabular-nums}',
      '.phf-offname{font-size:19px;font-weight:800;line-height:1.15;letter-spacing:-.01em;margin:0;position:relative;z-index:1}',
      '.phf-offloc{font-size:13px;font-weight:500;opacity:.85;margin-top:5px;display:flex;align-items:center;gap:5px;position:relative;z-index:1}',
      '.phf-offloc svg{opacity:.9}',
      '.phf-contacts{display:flex;gap:8px;margin-top:14px;position:relative;z-index:1}',
      '.phf-cbtn{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;font-size:12.5px;font-weight:700;color:#fff;background:rgba(255,255,255,.14);border:1px solid rgba(255,255,255,.22);border-radius:var(--r-btn);padding:9px 10px;cursor:pointer;transition:background .15s;text-decoration:none}',
      '.phf-cbtn:hover{background:rgba(255,255,255,.26)}',
      '.phf-kpis{padding:8px 20px 14px;border-bottom:1px solid var(--line)}',
      '.phf-kpi{display:flex;align-items:baseline;justify-content:space-between;padding:9px 0;border-bottom:1px dashed var(--line)}',
      '.phf-kpi:last-child{border-bottom:0}',
      '.phf-kpi-l{font-size:12.5px;color:var(--muted);font-weight:500}',
      '.phf-kpi-v{font-size:16px;font-weight:800;letter-spacing:-.01em}',
      '.phf-kpi-v.phf-pos{color:var(--c-opp)}',
      '.phf-kpi-v.phf-push{color:var(--ip-blue)}',
      '.phf-fam-title{padding:15px 20px 8px;font-size:12px;font-weight:800;letter-spacing:.07em;text-transform:uppercase;color:var(--muted-2)}',
      '.phf-famlist{padding:0 12px 6px;display:flex;flex-direction:column;gap:3px}',
      '.phf-fam{display:flex;align-items:center;gap:11px;width:100%;text-align:left;padding:11px 12px;border:1px solid transparent;border-radius:var(--r-md);background:none;cursor:pointer;font:inherit;color:var(--ip-ink);transition:background .14s,border-color .14s}',
      '.phf-fam:hover{background:var(--surf-sunken)}',
      '.phf-fam.on{background:var(--card-2);border-color:var(--line-strong);box-shadow:var(--sh-1)}',
      '.phf-dot{width:9px;height:9px;border-radius:50%;flex:none;box-shadow:0 0 0 3px rgba(0,0,0,.03)}',
      '.phf-fam-nm{flex:1;font-size:13.5px;font-weight:600;line-height:1.25}',
      '.phf-fam.on .phf-fam-nm{font-weight:800}',
      '.phf-fam-ct{font-family:var(--mono);font-size:12px;font-weight:700;color:var(--muted);background:var(--surf-sunken);border-radius:var(--r-pill);padding:2px 9px;min-width:28px;text-align:center;font-variant-numeric:tabular-nums}',
      '.phf-fam.on .phf-fam-ct{background:var(--ip-blue);color:#fff}',
      '.phf-refbox{margin:10px 12px 14px;padding:13px;background:var(--surf-sunken);border:1px solid var(--line);border-radius:var(--r-md)}',
      '.phf-ref-h{font-size:12px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--muted-2);margin-bottom:9px}',
      '.phf-ref{display:flex;align-items:flex-start;gap:10px;width:100%;text-align:left;padding:10px 11px;border-radius:var(--r-sm);border:1.5px solid var(--line);background:var(--card);cursor:pointer;margin-bottom:7px;font:inherit;color:var(--ip-ink);transition:border-color .15s,box-shadow .15s}',
      '.phf-ref:last-child{margin-bottom:0}',
      '.phf-ref.on{border-color:var(--ip-blue);box-shadow:0 0 0 3px rgba(0,80,230,.10)}',
      '.phf-radio{width:16px;height:16px;border-radius:50%;border:2px solid var(--muted-2);flex:none;margin-top:1px;position:relative;transition:border-color .15s}',
      '.phf-ref.on .phf-radio{border-color:var(--ip-blue)}',
      '.phf-ref.on .phf-radio::after{content:"";position:absolute;inset:2px;border-radius:50%;background:var(--ip-blue)}',
      '.phf-ref-t{font-size:13px;font-weight:700;line-height:1.2;display:block}',
      '.phf-ref-s{font-size:12px;color:var(--muted);font-weight:500;margin-top:2px;display:block}',
      '.phf-segref{display:flex;gap:4px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-btn);padding:4px}',
      '.phf-segref-b{flex:1;padding:9px 8px;border:0;border-radius:9px;background:transparent;font:inherit;font-size:12.5px;font-weight:700;color:var(--muted);cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;transition:background .15s,color .15s}',
      '.phf-segref-b:hover{color:var(--ip-ink)}',
      '.phf-segref-b.on{background:var(--ip-blue);color:#fff;box-shadow:var(--sh-1)}',
      /* Disposition HORIZONTALE (une seule colonne) */
      '.phf-hcard{position:relative;display:flex;align-items:center;gap:18px;flex-wrap:wrap;background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-2);padding:18px 22px;margin-bottom:14px;overflow:hidden}',
      '.phf-hcard::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;background:linear-gradient(180deg,var(--ip-blue),var(--ip-blue-d))}',
      '.phf-hid{min-width:180px;flex:1}',
      '.phf-hname{font-size:21px;font-weight:800;letter-spacing:-.025em;line-height:1.12;display:flex;align-items:center;gap:10px;flex-wrap:wrap}',
      '.phf-htit{display:flex;align-items:center;gap:6px;font-size:12.5px;color:var(--muted);font-weight:600;margin-top:4px}',
      '.phf-htit span{color:var(--ip-ink)}',
      '.phf-reprise{font-size:12px;font-weight:800;letter-spacing:.01em;color:#8a4b00;background:#FFF1DB;border:1px solid #F0C98A;border-radius:999px;padding:3px 9px;white-space:nowrap}',
      '.phf-nmedit-l{display:block;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:5px}',
      '.phf-nmedit-row{display:flex;gap:8px;align-items:center}',
      '.phf-nmedit-in{flex:1;min-width:0;border:1px solid var(--line-strong);border-radius:10px;padding:9px 11px;font:inherit;font-size:13.5px;color:var(--ip-ink);background:var(--card-2)}',
      '.phf-nmedit-btn{flex:none;border:none;border-radius:10px;padding:9px 16px;font:inherit;font-weight:800;font-size:13px;color:#fff;background:var(--ip-blue);cursor:pointer;min-height:40px}',
      '.phf-nmedit-btn:hover{filter:brightness(1.06)}',
      '.phf-hloc{font-size:12.5px;color:var(--muted);font-weight:500;margin-top:5px;display:flex;align-items:center;gap:5px}',
      '.phf-hkpis{display:flex;gap:10px;flex-wrap:wrap}',
      '.phf-hkpi{position:relative;background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-md);padding:11px 16px 12px;min-width:100px;overflow:hidden;transition:transform .18s var(--ease),box-shadow .18s var(--ease),border-color .18s var(--ease)}',
      '.phf-hkpi::before{content:"";position:absolute;left:0;right:0;top:0;height:3px;background:var(--line-strong);opacity:0;transition:opacity .18s var(--ease)}',
      '.phf-hkpi:hover{transform:translateY(-2px);box-shadow:var(--sh-2);border-color:var(--line-strong)}',
      '.phf-hkpi:hover::before{opacity:1}',
      '.phf-hkpi-l{display:flex;align-items:center;gap:5px;font-size:12px;color:var(--muted);font-weight:700;text-transform:uppercase;letter-spacing:.05em;white-space:nowrap}',
      '.phf-hkpi-v{display:block;font-size:18px;font-weight:800;letter-spacing:-.02em;margin-top:4px;line-height:1}',
      '.phf-hkpi-v.phf-pos{color:var(--c-opp)}',
      '.phf-hkpi-v.phf-push{color:var(--c-amber);font-size:22px}',
      /* KPI "A pousser" — la carte-action prioritaire du commercial : accent ambre affirme */
      '.phf-hkpi:has(.phf-push){background:linear-gradient(155deg,color-mix(in srgb,var(--c-amber) 15%,#fff),color-mix(in srgb,var(--c-amber) 6%,#fff));border-color:color-mix(in srgb,var(--c-amber) 36%,var(--line));box-shadow:0 2px 8px color-mix(in srgb,var(--c-amber) 14%,transparent)}',
      '.phf-hkpi:has(.phf-push)::before{background:var(--c-amber);opacity:1}',
      '.phf-hkpi:has(.phf-push) .phf-hkpi-l{color:var(--c-amber-txt)}',
      '.phf-hkpi:has(.phf-push):hover{box-shadow:0 6px 16px color-mix(in srgb,var(--c-amber) 22%,transparent)}',
      '.phf-hcontacts{display:flex;gap:8px}',
      '.phf-cbtn2{display:inline-flex;align-items:center;gap:6px;min-height:var(--tap-min,44px);box-sizing:border-box;font-size:12.5px;font-weight:700;color:var(--ip-blue);background:var(--card-2);border:1px solid var(--line-strong);border-radius:var(--r-btn);padding:9px 12px;cursor:pointer;text-decoration:none;transition:background .15s,border-color .15s}',
      '.phf-cbtn2:hover{background:#fff;border-color:var(--ip-blue)}',
      // Boutons compacts « Listes à proposer » (en haut de la fiche)
      '.phf-actions{display:flex;align-items:center;flex-wrap:wrap;gap:9px;margin:14px 0 2px}',
      '.phf-actions-l{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted);margin-right:2px}',
      '.phf-actbtn{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:700;color:#fff;background:var(--ip-blue);border:1px solid var(--ip-blue);border-radius:var(--r-btn,11px);padding:9px 14px;cursor:pointer;box-shadow:0 2px 8px rgba(0,80,230,.22);transition:transform .15s var(--ease),box-shadow .15s var(--ease)}',
      '.phf-actbtn:hover{transform:translateY(-1px);box-shadow:0 6px 16px rgba(0,80,230,.28)}',
      '.phf-actbtn b{font-weight:800;background:rgba(255,255,255,.22);padding:1px 7px;border-radius:999px;font-size:12px}',
      '.phf-actbtn-grp{background:var(--c-opp);border-color:var(--c-opp);box-shadow:0 2px 8px rgba(18,161,80,.22)}',
      '.phf-actbtn-grp:hover{box-shadow:0 6px 16px rgba(18,161,80,.28)}',
      '.phf-bar2{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-bottom:12px}',
      '.phf-refwrap{display:flex;align-items:center;gap:10px}',
      '.phf-refwrap .phf-ref-h{margin:0;white-space:nowrap}',
      '.phf-bar2 .phf-segref{width:auto}',
      '.phf-bar2 .phf-segref-b{flex:0 0 auto;padding:9px 14px}',
      '.phf-bar2r{display:flex;align-items:center;gap:12px;margin-left:auto}',
      '.phf-tabs{display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:6px;margin-bottom:14px}',
      '.phf-tab{flex:none;display:flex;align-items:center;gap:8px;padding:9px 14px;border:1px solid var(--line-strong);border-radius:var(--r-pill);background:var(--card);font:inherit;font-size:13px;font-weight:600;color:var(--ip-ink);cursor:pointer;white-space:nowrap;transition:background .14s,border-color .14s,color .14s}',
      '.phf-tab:hover{border-color:var(--ip-blue)}',
      '.phf-tab.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}',
      '.phf-tab.on .phf-fam-ct{background:rgba(255,255,255,.22);color:#fff}',
      '.phf-phead{display:block}',
      '.ph-stats .ph-section{margin-bottom:18px}',
      /* Métamorphose « Launcher » : rythme aéré dans la fiche officine. */
      '#phft-c-apercu>.v2-section-head{margin-top:var(--section-gap,28px)}',
      '#phft-c-apercu>.v2-section-head:first-child{margin-top:6px}',
      '#phft-c-apercu>.ph-section{margin-top:var(--section-gap,28px)}',
      '#phft-c-apercu>.ph-section:first-child{margin-top:6px}',
      '#phft-c-apercu>.ph-stats{margin-top:var(--section-gap,28px)}',
      '#phft-c-apercu .phf-props{margin-top:12px}',
      '@media(max-width:640px){.phf-bar2r{margin-left:0;width:100%}.phf-bar2 .phf-pdf{flex:1;justify-content:center}}',
      '.phf-panel{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-1);overflow:hidden;min-width:0}',
      '.phf-phead{padding:18px 22px;border-bottom:1px solid var(--line);display:flex;align-items:flex-start;justify-content:space-between;gap:16px;flex-wrap:wrap}',
      '.phf-ptitle{font-size:18px;font-weight:800;letter-spacing:-.01em;display:flex;align-items:center;gap:10px}',
      '.phf-pdot{width:11px;height:11px;border-radius:50%;flex:none}',
      /* ══ Fiche d'analyse : Cockpit (≥ 901 px) / Terrain (téléphone) ══ */
      '.pha{display:grid;grid-template-columns:330px minmax(0,1fr);gap:18px;align-items:start}',
      '.pha-rail,.pha-main{display:flex;flex-direction:column;gap:14px;min-width:0}',
      '.pha-card{padding:16px 18px}',
      '.pha-prop{display:grid;grid-template-columns:minmax(0,1fr);gap:20px 32px}',
      '.pha-prop-l{min-width:0}',
      '.pha-prop-nom{font-size:14px;font-weight:800;margin-bottom:6px;overflow-wrap:anywhere}',
      '.pha-prop-top{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 8px;margin-bottom:6px}',
      '.pha-prop-n{font-size:26px;font-weight:800;letter-spacing:-.03em;color:var(--ip-blue)}',
      '.pha-prop-acts{display:flex;gap:6px;flex-wrap:wrap;margin-left:auto}',
      '.pha-prop-b{display:inline-flex;align-items:center;min-height:36px;padding:0 12px;border-radius:var(--r-btn);border:1px solid var(--line-strong);background:var(--card);color:var(--ip-ink);font:inherit;font-size:13px;font-weight:700;cursor:pointer}',
      '.pha-prop-b:hover{border-color:var(--ip-blue)}',
      '.pha-prop-r{display:grid;grid-template-columns:minmax(0,1fr) 64px 44px;align-items:center;gap:10px;padding:7px 0;border-top:1px solid var(--line);font-size:13px}',
      '.pha-prop-pn{min-width:0;font-weight:600}.pha-prop-pn .pha-sub{display:block}',
      '.pha-prop-bar{height:6px;border-radius:999px;background:var(--surf-sunken,#F4F6FB);overflow:hidden}.pha-prop-bar i{display:block;height:100%;border-radius:999px;background:var(--ip-blue)}',
      '.pha-prop-r b{text-align:right;font-size:12px}',
      '@media(min-width:1100px){.pha-prop-2{grid-template-columns:repeat(2,minmax(0,1fr))}}',
      '@media(max-width:700px){.pha-prop-b{min-height:44px}}',   // au doigt : 44 px
      '.pha-ch{display:flex;align-items:baseline;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:10px}',
      '.pha-ch h3{margin:0;font-size:15px;font-weight:800;letter-spacing:-.01em}',
      '.pha-sub{font-size:12px;color:var(--muted);font-weight:500}',
      '.pha-up{color:var(--c-mint-txt)}.pha-dn{color:var(--c-rose-txt)}.pha-flat{color:var(--muted)}',
      '.pha-id{border-radius:var(--r-card);padding:22px 22px 20px;color:#fff;position:relative;overflow:hidden;background:linear-gradient(160deg,#173FA8 0%,#0B1F4D 55%,#08163A 100%);box-shadow:0 18px 40px rgba(11,31,77,.30),inset 0 1px 0 rgba(255,255,255,.18)}',
      // 23/09/2026 — le lien SIREN prenait le bleu par défaut du navigateur, illisible
      // sur la carte bleu nuit : il reprend la couleur du texte de la carte, souligné.
      '.pha-id a{color:inherit;text-decoration:underline}',
      '.pha-id::before{content:"";position:absolute;width:420px;height:420px;border-radius:50%;left:-120px;top:-260px;background:radial-gradient(closest-side,rgba(120,170,255,.55),rgba(120,170,255,0))}',
      '.pha-id>*{position:relative}',
      '.pha-code{font-size:12px;color:rgba(255,255,255,.88);font-weight:700;letter-spacing:.04em}',   // 16/10/2026 — était `opacity:.75` sur du texte (mesuré 4,39:1 sur le rendu) : teinte à la place,
      '.pha-name{font-size:22px;font-weight:800;letter-spacing:-.02em;line-height:1.1;margin:6px 0 10px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.pha-kv{display:grid;grid-template-columns:auto 1fr;gap:6px 14px;font-size:13px}',
      '.pha-kv span:nth-child(odd){color:rgba(255,255,255,.62);font-weight:600}',
      '.pha-kv span:nth-child(even){font-weight:700;text-align:right;overflow-wrap:anywhere}',
      '.pha-kv .pha-empty{color:rgba(255,255,255,.74);font-weight:500}',   // 16/10/2026 — « à compléter » mesuré à 3,79:1 sur le rendu (.45) ; .74 ≥ 4,5:1,
      // Estimation « probable » (jamais une donnée connue) : italique, teinte ambre
      // distincte du blanc plein des vraies valeurs, lisible sur la carte bleu nuit.
      '.pha-kv .pha-probable{font-style:italic;font-weight:600;color:rgba(255,196,110,.92)}',
      '.pha-kv .pha-grpinfo{text-align:left;font-weight:500;font-size:12px;color:rgba(255,255,255,.75);line-height:1.4;overflow-wrap:anywhere}',
      '.pha-kv .pha-grpinfo a{color:#fff;text-decoration:underline}',
      // Description du groupement ramenée à 2 lignes (texte complet au survol) : elle prenait un demi-écran sur téléphone.
      '.pha-kv .pha-cessee{color:#FFB3B3;font-weight:700}',
      '.pha-kv .pha-retraite{color:#FFD39A;font-weight:700}',
      '.pha-kv .pha-retraite a{color:inherit;text-decoration:underline}',
      '.pha-kv .pha-grpdesc{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}',
      '.pha-acts{display:flex;flex-wrap:wrap;gap:8px;margin-top:16px}',
      // 26/10/2026 — v2 : ligne Précédente / Suivante + champ « Autre officine… » au-dessus de la carte bleue ; boutons de la carte en deux colonnes au téléphone
      '.pha-nav{padding:12px 14px;display:flex;flex-direction:column;gap:10px}',
      '.pha-nav-l{display:flex;align-items:center;justify-content:space-between;gap:8px}',
      '.pha-nav-n{font-weight:800;font-size:13px;color:var(--ip-ink);text-align:center;flex:1;white-space:nowrap}',
      '.pha-nav-b{padding:0 10px}',
      '.pha-nav-b[disabled]{cursor:default;color:var(--muted)}',
      '.pha-nav-res{display:flex;flex-direction:column;gap:6px}',
      '.pha-nav-res:empty{display:none}',
      '.pha-nav-r{justify-content:space-between;white-space:normal;text-align:left;width:100%;box-sizing:border-box;font-weight:500}',
      '.pha-nav-r b{font-weight:800}',
      '.pha-nav-r span{color:var(--muted);font-size:12px}',
      '.pha-nav-vide{font-size:13px;color:var(--muted);padding:4px 2px}',
      '@media(max-width:900px){.pha-nav{order:-4}.pha-id .pha-acts .pha-btn{flex:1 1 calc(50% - 4px);justify-content:center}}',
      '.pha-btn{display:inline-flex;align-items:center;gap:7px;min-height:var(--tap-min,44px);padding:0 14px;border-radius:var(--r-btn,12px);border:1px solid var(--line-strong);background:var(--card);font:inherit;font-weight:700;font-size:13px;color:var(--ip-ink);cursor:pointer;text-decoration:none;white-space:nowrap}',
      '.pha-id .pha-btn{background:rgba(255,255,255,.12);border-color:rgba(255,255,255,.22);color:#fff}',
      '.pha-id .pha-btn-pri{background:#fff;color:var(--ip-blue-d);border-color:#fff;box-shadow:0 6px 16px rgba(0,0,0,.25)}',
      // 16/10/2026 — « Modifier » dans la carte bleue + panneau d'édition sous la carte (aucun filtre, aucune barre de couleur sur un seul côté)
      '.pha-id-top{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}',
      '.pha-id-top .pha-code{min-width:0;padding-top:12px;overflow-wrap:anywhere}',
      '.pha-edit{flex:none;display:inline-flex;align-items:center;justify-content:center;gap:7px;min-height:44px;min-width:44px;padding:0 14px;border-radius:12px;border:1px solid rgba(255,255,255,.34);background:rgba(255,255,255,.14);color:#fff;font:inherit;font-size:14px;font-weight:700;cursor:pointer;-webkit-tap-highlight-color:transparent}',
      '.pha-edit:hover,.pha-edit[aria-expanded="true"]{background:#fff;color:var(--ip-blue-d);border-color:#fff}',
      '.pha-edit:focus-visible{outline:2px solid #fff;outline-offset:2px}',
      '.pha[data-fe="1"] .pha-lists{display:none}',
      '.pha-fe{padding:16px 18px 18px;display:flex;flex-direction:column;gap:12px}',
      '.pha-fe[hidden]{display:none}',
      '.pha-fe-t{font-size:16px;font-weight:800;letter-spacing:-.01em;color:var(--ip-ink)}',
      '.pha-fe-g{border:0;margin:0;padding:0;min-width:0;display:flex;flex-direction:column;gap:10px}',
      '.pha-fe-g legend{padding:0;margin-bottom:2px;font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}',
      '.pha-fe-f{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.pha-fe-f label{font-size:12.5px;font-weight:700;color:var(--ip-ink)}',
      '.pha-fe-f input,.pha-fe-f select{width:100%;box-sizing:border-box;min-height:44px;border:1px solid var(--line-strong);border-radius:10px;padding:9px 11px;font:inherit;font-size:16px;color:var(--ip-ink);background:var(--card-2)}',
      // la liste déroulante garde la hauteur demandée sous Safari : apparence native retirée, chevron en image
      '.pha-fe-f select{-webkit-appearance:none;appearance:none;padding-right:38px;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 viewBox=%270 0 24 24%27 fill=%27none%27 stroke=%27%235B6678%27 stroke-width=%272.5%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27%3E%3Cpath d=%27m6 9 6 6 6-6%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;background-size:16px}',
      '.pha-fe-f input:focus,.pha-fe-f select:focus{outline:none;border-color:var(--ip-blue);box-shadow:0 0 0 3px color-mix(in srgb,var(--ip-blue) 18%,transparent)}',
      '.pha-fe-duo{display:grid;grid-template-columns:112px minmax(0,1fr);gap:10px}',
      '.pha-fe-lien{display:inline-flex;align-items:center;min-height:44px;font-size:13.5px;font-weight:700;color:var(--ip-blue)}',
      '.pha-fe-btns{display:flex;gap:10px}',
      '.pha-fe-ok,.pha-fe-no{min-height:44px;border-radius:12px;font:inherit;font-size:15px;font-weight:800;cursor:pointer;padding:0 18px}',
      '.pha-fe-ok{flex:1;border:0;background:var(--ip-blue);color:#fff}',
      '.pha-fe-no{border:1px solid var(--line-strong);background:var(--card);color:var(--ip-ink)}',
      '@media(max-width:900px){.pha-fe{order:-3}}',
      '.pha-btn-w{width:100%;justify-content:space-between;margin-top:8px}',
      '.pha-btn-w b{background:rgba(16,19,28,.08);padding:1px 8px;border-radius:999px;font-size:12px}',
      '.pha-btn-opp{background:var(--c-opp);border-color:var(--c-opp);color:#fff;justify-content:center}',
      '.pha-btn-grp b{background:color-mix(in srgb,var(--c-opp) 18%,transparent);color:var(--c-mint-txt)}',
      '.pha-lists .pha-kl{margin-bottom:2px}',
      '.pha-btn-tx{justify-content:center;background:var(--ip-ink);border-color:var(--ip-ink);color:#fff}',
      '.pha-btn-lgo{justify-content:center}',
      '.tx-dialog{width:min(620px,96vw)}',
      '.tx-body{flex:1;min-height:0;overflow-y:auto;padding:14px 18px 6px;-webkit-overflow-scrolling:touch}',
      '.tx-to{font-size:13px;color:var(--muted);margin-bottom:12px;overflow-wrap:anywhere}',
      '.tx-to b{color:var(--ip-ink)}',
      '.tx-err{color:#C7283D}',
      '.tx-g{margin-bottom:16px}',
      '.tx-gh{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;margin-bottom:6px}',
      '.tx-gs{font-size:12px;color:var(--muted)}',
      '.tx-row{display:flex;align-items:center;gap:12px;min-height:48px;padding:6px 10px;border:1px solid var(--line);border-radius:12px;margin-bottom:6px;cursor:pointer;background:var(--card);transition:border-color .16s var(--ease)}',
      '.tx-row:has(input:checked){border-color:var(--ip-blue);background:color-mix(in srgb,var(--ip-blue) 6%,var(--card))}',
      '.tx-row input{width:20px;height:20px;margin:0;flex-shrink:0;accent-color:var(--ip-blue)}',
      '.tx-ic{flex-shrink:0;width:38px;height:28px;border-radius:7px;display:flex;align-items:center;justify-content:center;font:800 10px var(--mono,ui-monospace,monospace);letter-spacing:.04em;color:#fff;background:#C7283D;font-variant-numeric:tabular-nums}',
      '.tx-ic-x{background:#1E7A45}',
      '.tx-ic-g{background:var(--ip-blue)}',
      '.tx-lgo{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin-bottom:8px}',
      // 26/11/2026 — à l'ordinateur aussi : WebKit ignore min-height sur un menu natif (petit menu gris de 22 px) → apparence propre, 44 px, flèche dessinée (même dessin que v2.css sous 640 px)
      '.tx-lgo-s{-webkit-appearance:none;appearance:none;height:44px;min-height:44px;border:1px solid var(--line-strong);border-radius:10px;padding:8px 34px 8px 11px;font:inherit;font-size:16px;color:var(--ip-ink);background:var(--card-2);background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27 viewBox=%270 0 12 8%27%3E%3Cpath d=%27M1 1.5l5 5 5-5%27 fill=%27none%27 stroke=%27%235B6478%27 stroke-width=%271.8%27 stroke-linecap=%27round%27 stroke-linejoin=%27round%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center;background-size:12px 8px;cursor:pointer}',
      '.tx-lgo .tx-lgo-n{width:auto}',
      '.tx-lgo-pas{font-size:13px;font-weight:700;color:var(--info,#0050E6);cursor:pointer;min-height:44px;display:inline-flex;align-items:center;text-decoration:underline;text-underline-offset:3px}',
      '.tx-hint{display:block;margin-top:3px;font-size:13px;font-weight:600;color:var(--ip-ink)}',
      '.tx-lgo .v2-seg{padding:6px 11px;font-size:12px;font-weight:700;cursor:pointer}',
      '.tx-lgo .v2-seg[disabled],.tx-lgo-s[disabled]{opacity:.45;pointer-events:none}',
      '.tx-l{flex:1;min-width:0;display:flex;flex-direction:column;gap:1px}',
      '.tx-l b{font-size:13.5px;color:var(--ip-ink);overflow-wrap:anywhere}',
      '.tx-l small{font-size:12px;color:var(--muted)}',
      '.tx-empty{font-size:12.5px;color:var(--muted);padding:6px 2px 10px}',
      '.tx-style{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:6px 0 4px}',
      '.tx-style-b{display:flex;flex-wrap:wrap;gap:6px;width:100%}',
      '.tx-upl{min-height:44px;gap:7px}',
      '.tx-upl.is-busy{opacity:.6;pointer-events:none}',
      '.tx-foot{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 18px;border-top:1px solid var(--line);background:var(--card)}',
      '.tx-state{flex:1;min-width:160px;font-size:13px;color:var(--muted)}',
      '.tx-state b{color:var(--ip-ink)}',
      '.tx-warn{display:block;color:var(--c-amber);font-size:12px;margin-top:2px}',
      '.tx-foot .v2-btn[disabled]{opacity:.45;pointer-events:none}',
      '.pha-cip{font-size:12.5px;color:var(--muted);margin:0 0 12px;padding:8px 12px;background:var(--card-2);border-radius:10px}',
      '.pha-cip b{color:var(--ip-ink)}',
      '.pha-infos .v2-profil-box{box-shadow:none;border:none;padding:12px 0 0;margin-top:6px;overflow:visible}',
      '.pha-wrap{max-width:1280px}',
      '.pha-kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:12px}',
      '.pha-kpi{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-1);padding:14px 16px;position:relative;overflow:hidden;min-width:0}',
      '.pha-kpi::after{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;background:var(--a,var(--ip-blue))}',
      '.pha-kl{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);font-weight:800}',
      '.pha-kval{font-size:24px;font-weight:800;letter-spacing:-.03em;margin-top:5px;line-height:1.1;color:var(--ip-ink)}',
      '.pha-kval small{font-size:13px;color:var(--muted);font-weight:700}',
      '.pha-kd{font-size:12px;font-weight:700;margin-top:3px}',
      '.pha-nm{margin-top:12px}.pha-nm-t{display:flex;gap:24px;flex-wrap:wrap;align-items:flex-start;justify-content:space-between}',
      '.pha-nm-f{flex:1 1 260px;max-width:420px;display:flex;flex-direction:column;gap:3px;font-size:12px;color:var(--muted)}',
      '.pha-nm-l{display:flex;justify-content:space-between;gap:12px}.pha-nm-l b{color:var(--ip-ink);font-weight:700}',
      '.pha-nm-n{margin-top:8px}',
      '.pha-marges{display:grid;gap:12px;margin-top:12px}.pha-marges>.pha-nm{margin-top:0}',
      '.pha-r4-l{margin-top:12px}.pha-r4-n{font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:5px}.pha-r4-b{display:flex;align-items:center;gap:8px;height:20px}.pha-r4-b i{display:block;height:10px;border-radius:999px;background:var(--a)}.pha-r4-b.fr i{background:#B9C4DB}',
            '.pha-m5l .pha-r4-b span{font-size:12px}.pha-m5-h{display:flex;justify-content:space-between;align-items:baseline;gap:4px 12px;flex-wrap:wrap}.pha-m5-rk{font-size:12px;font-weight:600;color:var(--muted)}.pha-m5-rk b{color:var(--ip-ink)}.pha-m5-n{margin-top:12px}',
      '.pha-m5-mini{margin-top:10px}.pha-m5-mini .pha-r4-b{height:10px;margin-bottom:5px}.pha-m5-cap{font-size:12px;font-weight:600;color:var(--muted)}.pha-m5-cap b{color:var(--ip-ink)}.pha-m5-2{display:flex;flex-wrap:wrap;gap:0 28px;align-items:flex-start}.pha-m5-2>div:first-child{flex:1 1 300px;min-width:0}.pha-m5-2>.pha-r4-l{flex:1 1 300px;margin-top:0;min-width:0}',
      '.pha-m5-det{margin-top:12px}.pha-m5-det>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:44px;padding:0 4px;border-top:1px solid var(--line);font-size:13.5px;font-weight:800;color:var(--ip-ink)}',
      '.pha-m5-det>summary::-webkit-details-marker{display:none}.pha-m5-det[open]>summary{margin-bottom:8px}.pha-m5-det[open]>summary svg{transform:rotate(180deg)}',
'.pha-r4-b b{font-size:16px;color:var(--ip-ink);white-space:nowrap}.pha-r4-b.fr b{font-size:13px;font-weight:600;color:var(--muted)}.pha-r4-b span{font-size:12px;color:var(--muted);white-space:nowrap}.pha-r4-b b.pha-dn{color:var(--c-rose-txt)}',
      '.pha .pha-sub,.pha .pha-grpdesc{display:-webkit-box !important;-webkit-box-orient:vertical;-webkit-line-clamp:1;overflow:hidden;cursor:help}.pha .pha-sub.pha-lu,.pha .pha-grpdesc.pha-lu{-webkit-line-clamp:unset}',
      // le survol reste « collé » après un toucher sur iPhone : il rouvrirait une note qu'on vient de replier
      '@media (hover:hover){.pha .pha-sub:hover,.pha .pha-grpdesc:hover{-webkit-line-clamp:unset}}',
      '@media (hover:none){.pha .pha-sub,.pha .pha-grpdesc{cursor:pointer}}',
      '.pha .pha-sub[style*="padding:8px 18px 12px"]{padding-top:0 !important;padding-bottom:0 !important;border:solid transparent;border-width:8px 0 12px}',
      '.pha-chart{width:100%;height:auto;display:block}',
      '.pha-legend{display:flex;gap:16px;font-size:12px;font-weight:700;color:var(--muted);margin-top:6px;flex-wrap:wrap}',
      '.pha-legend i{display:inline-block;width:18px;height:3px;border-radius:2px;vertical-align:middle;margin-right:6px}',
      '.pha-table{font-size:12.5px}.pha-table td,.pha-table th{white-space:nowrap;padding:8px 8px}',
      '.pha-table td:first-child{white-space:normal;min-width:150px}.pha-table td:first-child .pha-sub{display:block;padding-left:17px}',
      '.pha-table .ph-tr-dot{margin-right:8px}',
      '.pha-mois-wrap{margin-top:10px}.pha-mois td:first-child{min-width:0;white-space:nowrap}.v2-table.pha-mois thead th,.v2-table.pha-mois tbody td{padding:8px 6px}.v2-table.pha-mois thead th{letter-spacing:.03em}.v2-table.pha-mois thead th:first-child,.v2-table.pha-mois tbody td:first-child{padding-left:14px}.v2-table.pha-mois thead th:last-child,.v2-table.pha-mois tbody td:last-child{padding-right:14px}',
      '.pha-absent td{color:var(--muted)}',
      '.pha-bar{height:6px;border-radius:999px;background:var(--surf-sunken,#F4F6FB);overflow:hidden;margin-top:4px;width:64px;margin-left:auto}',
      '.pha-bar i{display:block;height:100%;border-radius:999px}',
      '.pha-parts{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:12px}',
      '.pha-parts-head{align-items:flex-start}',
      '.pha-part-seg{display:inline-flex;background:var(--surf-sunken,#F4F6FB);border:1px solid var(--line);border-radius:10px;padding:2px;gap:2px;flex:none}',
      '.pha-part-btn{border:0;background:transparent;border-radius:8px;padding:6px 11px;font:inherit;font-size:12px;font-weight:700;color:var(--muted);cursor:pointer;min-height:32px;white-space:nowrap}',
      '.pha-part-btn.on{background:var(--card);color:var(--ip-ink);box-shadow:0 1px 3px rgba(16,19,28,.12)}',
      '.pha-part{border:1px solid var(--line);border-radius:12px;background:var(--card-2);padding:10px 12px 8px;min-width:0}',
      '.pha-part-bio{border-color:color-mix(in srgb,#6D4FC4 45%,var(--line));background:color-mix(in srgb,#6D4FC4 5%,var(--card-2))}',
      '.pha-part-hd{display:flex;justify-content:space-between;align-items:baseline;gap:8px}',
      '.pha-part-t{font-size:12.5px;font-weight:800;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.pha-part-t .ph-tr-dot{margin-right:7px}',
      '.pha-part-v{font-size:18px;font-weight:800;letter-spacing:-.02em;white-space:nowrap}',
      '.pha-part-v small{font-size:12px;color:var(--muted);font-weight:700}',
      '.pha-part-sub{font-size:12px;font-weight:700;margin:1px 0 6px}',
      '.pha-part-ch{width:100%;height:auto;display:block}',
      '.pha-net-dash{display:inline-block;width:16px;height:0;border-top:2px dashed #7A8299;vertical-align:middle}',
      '.pha-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px}',
      '.pha-tab{display:inline-flex;align-items:center;gap:7px;border:1px solid var(--line-strong);background:var(--card);border-radius:999px;padding:7px 12px;font:inherit;font-size:12.5px;font-weight:700;cursor:pointer;min-height:36px;color:var(--ip-ink)}',
      '.pha-tab.on{background:var(--ip-ink);color:#fff;border-color:var(--ip-ink)}',
      '.pha-r{display:grid;grid-template-columns:20px 1fr auto;gap:8px;align-items:center;padding:8px 0;border-top:1px solid var(--line);font-size:13.5px}',
      '.pha-r i{font-style:normal;font-family:var(--mono);font-weight:800;color:var(--muted);font-variant-numeric:tabular-nums}',
      '.pha-r b{white-space:nowrap}.pha-r b small{color:var(--muted);font-weight:600}',
      '.pha-np .pha-r>span{min-width:0}.pha-np .pha-r b small{font-size:12px}',
      '.pha-np-s{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:3px;font-size:12px;color:var(--muted)}',
      '.pha-np-m{display:inline-flex;gap:3px;vertical-align:middle}',
      '.pha-np-d{width:9px;height:9px;border-radius:2px;background:var(--line-strong)}',
      '.pha-np-d.on{background:var(--ip-blue,#0050E6)}',
      '.pha-np-d.fin{background:transparent;box-shadow:inset 0 0 0 1.5px #C7283D}',
      '.pha-np-plus summary{cursor:pointer;font-size:12.5px;font-weight:700;padding:10px 0;border-top:1px solid var(--line)}',
      '.pha-r1{grid-template-columns:1fr auto}',
      '.pha-det{border-top:1px solid var(--line)}',
      '.pha-det summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;min-height:46px;font-weight:800;font-size:13.5px;gap:8px}',
      '.pha-det summary::-webkit-details-marker{display:none}',
      '.pha-det summary .ph-tr-dot{margin-right:8px}',
      '.pha-det[open] summary svg{transform:rotate(180deg)}',
      '.pha-det .pha-bar{width:100%;margin-left:0}',
      '.pha-mob{display:none}',
      '.pha-notes .v2-notes-box{margin:0}',
      // ⚠️ `display:contents` fait des cartes du rail les enfants directs du flex,
      // et `align-items:start` (hérité de la grille du bureau) les dimensionne sur
      // leur contenu au lieu de la largeur disponible. La zone de dictée (champ +
      // micro + bouton « Ajouter ») réclame 390 px : sur un iPhone, TOUTE la page
      // partait 14 px hors de l'écran et le bouton « Ajouter » était coupé.
      // `align-self:stretch` les recale sur la colonne, `min-width:0` les laisse
      // se réduire. Mesuré à 360 / 390 / 430 px.
      '@media(max-width:900px){.pha{display:flex;flex-direction:column;gap:12px}.pha-rail,.pha-main{display:contents}',
      '  .pha-rail>*,.pha-main>*{min-width:0;align-self:stretch}',
      '  .pha-id{order:-3}.pha-lists{order:-2}.pha-notes{order:-1}',
      '  .pha-desk{display:none}.pha-mob{display:block}.pha-kpis{grid-template-columns:1fr 1fr}.pha-kval{font-size:20px}.pha-lists{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.pha-lists .pha-kl{width:100%}.pha-lists .pha-btn-w{width:auto;margin-top:0;flex:1 1 auto}}',
      /* 19/10/2026 — fiche au téléphone (une seule colonne sous 900 px) : un sommaire collé sous la barre du haut,
         des blocs resserrés. Rien n'est retiré de la page. */
      '.pha-som{display:none}',
      '@media(max-width:900px){',
      '  .pha-som{display:flex;gap:6px;order:-3;position:sticky;top:var(--pha-som-top,0px);z-index:30;margin:0 -26px;padding:8px 26px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;background:var(--paper);box-shadow:0 1px 0 var(--line),0 10px 18px -14px rgba(16,19,28,.22)}',
      '  .pha-som::-webkit-scrollbar{display:none}',
      '  .pha-som-b{flex:none;min-height:var(--tap-min,44px);padding:0 15px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--ip-ink-2);font:inherit;font-size:14px;font-weight:700;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .18s,color .18s,border-color .18s}',
      '  .pha-som-b[aria-current="true"]{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}',
      '}',
      '@media(max-width:640px){',
      '  .pha-som{margin:0 -14px;padding:8px 14px}',
      // Profil commercial : deux listes par ligne (la grille repassait à une colonne sous 560 px : dix listes empilées).
      '  .pha-infos .v2-profil-box:last-child .v2-profil-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px;align-items:end}',
      '  .pha-infos .phf-nmedit-row{flex-direction:row;align-items:center;margin-bottom:12px}',
      // Par catégorie, et les catégories de « Ne commande plus » : une rangée qu'on fait glisser au doigt.
      '  .pha-parts{display:flex;gap:10px;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding-bottom:4px}',
      '  .pha-parts>.pha-part{flex:0 0 80%}',
      '  .pha-np .pha-tabs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none;padding-bottom:2px}',
      '  .pha-np .pha-tab{flex:none}',
      // Ne commande plus : le nom sur toute la largeur, le montant dessous (il prenait la moitié de la ligne).
      '  .pha-np .pha-r{grid-template-columns:20px minmax(0,1fr);row-gap:3px;align-items:start}',
      '  .pha-np .pha-r>i{grid-row:1 / span 2}',
      '  .pha-np .pha-r>b{grid-column:2}',
      '}',
      /* ══ Fiche « menu » (maquette 8, 09/10/2026) — préfixe l8- ══ */
      '.pha.l8{grid-template-columns:340px minmax(0,1fr);gap:56px;padding-top:4px}',
      '.l8-rail{position:sticky;top:16px;gap:12px;align-self:start}',
      '.l8-main{max-width:980px;min-height:560px}',
      '.pha.l8[data-ong="infos"] .l8-main{max-width:1040px}',
      '.l8-id{position:relative;border-radius:24px;padding:24px 24px 20px;color:#fff;background:radial-gradient(110% 80% at 10% -6%,#2A6AF0 0%,rgba(42,106,240,0) 62%),radial-gradient(90% 70% at 105% 108%,#002A86 0%,rgba(0,42,134,0) 66%),#0050E6;box-shadow:var(--sh-blue)}',
      '.l8-nom{margin:0;font-size:28px;font-weight:800;letter-spacing:-.025em;line-height:1.1;color:#fff;overflow-wrap:anywhere}',
      '.l8-sous{margin:6px 0 0;font-size:15px;font-weight:600;color:#fff}',
      '.l8-acts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin-top:22px}',
      '.l8-acts-2{margin-top:14px}',
      '.l8-act{display:flex;flex-direction:column;align-items:center;gap:6px;padding:0;border:0;background:transparent;color:#fff;font:inherit;font-size:13px;font-weight:700;cursor:pointer;min-height:var(--tap-min,44px);text-decoration:none;-webkit-tap-highlight-color:transparent}',
      '.l8-act:hover{color:#fff}',
      '.l8-rond{width:54px;height:54px;border-radius:50%;display:grid;place-items:center;background:#1B58D6;box-shadow:0 1px 0 rgba(255,255,255,.28) inset,0 0 0 1px rgba(255,255,255,.18) inset;transition:transform .18s var(--ease),background .18s}',
      '.l8-act:hover .l8-rond{transform:translateY(-2px);background:#2A66E8}',
      '.l8-act:active .l8-rond{transform:scale(.94)}',
      '.l8-acts:not(.l8-acts-2) .l8-act:first-child .l8-rond{background:#fff;color:var(--ip-blue);box-shadow:0 4px 12px rgba(0,30,110,.35)}',
      '.l8-ongs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;background:var(--surf-sunken);border:1px solid var(--line);border-radius:14px}',
      '.l8-ong{min-height:var(--tap-min,44px);padding:0 12px;border:0;border-radius:10px;background:transparent;color:var(--ip-ink-2);font:inherit;font-size:16px;font-weight:800;letter-spacing:-.01em;cursor:pointer;-webkit-tap-highlight-color:transparent}',
      '.l8-ong:hover{color:var(--ip-ink)}',
      '.l8-ong[aria-selected="true"]{background:var(--ip-blue);color:#fff;box-shadow:0 2px 8px rgba(0,60,180,.28)}',
      '.l8-ong:focus-visible{outline:3px solid color-mix(in srgb,var(--ip-blue) 40%,transparent);outline-offset:2px}',
      '.pha.l8[data-ong="infos"] .l8-menu{display:none}',
      '.l8-pan[hidden]{display:none}',
      '.l8-st-tete{margin-bottom:28px}.l8-st-tete .l8-tete-d{justify-content:flex-start}.l8-st-tete .l8-aide-txt{margin:4px 0 0}',
      '.l8-rub{scroll-margin-top:24px}',
      '.l8-rub+.l8-rub{margin-top:52px;padding-top:40px;border-top:1px solid var(--line-strong)}',
      '.l8-lg-b{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:6px 0;border:0;background:transparent;font:inherit;color:inherit;text-align:left;cursor:pointer}',
      '.l8-lg-b:hover .l8-ln{color:var(--ip-blue)}',
      '.l8-lg-b .l8-cc{display:flex;color:#7C859B;transition:transform .25s var(--ease)}',
      '.l8-lg-b[aria-expanded="true"] .l8-cc{transform:rotate(90deg);color:var(--ip-blue)}',
      '#l8-tout-corps[hidden]{display:none}',
      '.l8-icols{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:0 56px;align-items:start}',
      '.l8-icol{min-width:0}',
      '.l8-gt{margin:0 0 4px;font-size:17px;font-weight:800;letter-spacing:-.02em}',
      '.l8-gt-suite{margin-top:40px;margin-bottom:12px}',
      '.l8-menu{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-2);padding:4px;display:flex;flex-direction:column}',
      '.l8-row{position:relative;display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:0 10px;border:0;background:transparent;border-radius:12px;color:var(--ip-ink);font:inherit;font-size:16px;font-weight:700;letter-spacing:-.01em;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:background .2s var(--ease)}',
      '.l8-row+.l8-row::before{content:"";position:absolute;left:54px;right:10px;top:0;height:1px;background:var(--line)}',
      '.l8-row:hover{background:var(--surf-sunken)}',
      '.l8-tuile{width:32px;height:32px;flex:none;border-radius:9px;display:grid;place-items:center;background:var(--halo);color:var(--ip-blue);transition:background .2s var(--ease),color .2s var(--ease),transform .25s var(--ease)}',
      '.l8-mot{flex:1;min-width:0}',
      '.l8-cpt{font-family:var(--mono);font-size:14px;font-weight:600;color:var(--muted);white-space:nowrap;word-spacing:-.3em;font-variant-numeric:tabular-nums}',
      '.l8-cpt b{color:var(--ip-blue);font-weight:700}',
      '.l8-chev{flex:none;color:#7C859B;display:flex}',
      /* le repère de la rubrique active : un seul fond, qui glisse d'une ligne à l'autre (sans lui, la ligne garde son fond) */
      '.l8-menu{position:relative}',
      '.l8-gliss{display:none;position:absolute;left:4px;right:4px;top:0;height:44px;border-radius:12px;background:linear-gradient(90deg,color-mix(in srgb,var(--ip-blue) 13%,#fff),color-mix(in srgb,var(--ip-blue) 6%,#fff));pointer-events:none;transition:transform .5s cubic-bezier(.32,.72,0,1)}',
      '.l8-gliss.nt{transition:none}',
      '@media(min-width:901px){.l8-gliss.on{display:block}.l8-gliss.on~.l8-row[aria-current="page"],.l8-gliss.on~.l8-row[aria-current="page"]:hover{background:transparent}}',
      '@media(min-width:901px){.l8-row[aria-current="page"]{background:var(--halo)}.l8-row[aria-current="page"] .l8-tuile{background:var(--ip-blue);color:#fff;transform:scale(1.06)}.l8-row[aria-current="page"]+.l8-row::before,.l8-row[aria-current="page"]::before{display:none}.l8-row[aria-current="page"] .l8-chev{color:var(--ip-blue)}}',
      '.l8-pied{display:flex;flex-wrap:wrap;gap:0 18px}',
      '.l8-lien{display:inline-flex;align-items:center;gap:8px;min-height:var(--tap-min,44px);padding:0;border:0;background:transparent;color:var(--ip-blue);font:inherit;font-size:14px;font-weight:800;cursor:pointer;letter-spacing:-.01em}',
      '.l8-lien:hover{color:var(--ip-blue-d)}',
      '.l8-lien.gris{color:var(--ip-ink-2)}',
      '.l8-vpbar,.l8-vpid{display:none}',
      '.l8-tete{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px 16px;margin-bottom:20px;min-height:48px}',
      '.l8-t{margin:0;font-size:22px;font-weight:800;letter-spacing:-.025em;line-height:1.15}',
      '.l8-tete-d{display:inline-flex;align-items:center;gap:8px;flex-wrap:wrap}',
      '.l8-fl{font-size:14px;font-weight:700;color:var(--muted)}',
      '.l8-ref{font-size:14px;font-weight:800}',
      '.l8-dr,.l8-cnt{font-size:14px;font-weight:600;color:var(--muted)}',
      '.l8-cnt{font-family:var(--mono);font-size:22px;font-weight:800;font-variant-numeric:tabular-nums}',
      '.l8-seg{display:inline-flex;background:var(--surf-sunken);border:1px solid var(--line);border-radius:12px;padding:3px;gap:2px;max-width:100%}',
      '.l8-seg-b{border:0;background:transparent;border-radius:9px;padding:0 14px;min-height:var(--tap-min,44px);font:inherit;font-size:14px;font-weight:700;color:var(--muted);cursor:pointer;min-width:0}',
      '.l8-seg-b[aria-pressed="true"]{background:var(--card);color:var(--ip-ink);box-shadow:0 1px 3px rgba(16,19,28,.12)}',
      '.l8-aide{width:var(--tap-min,44px);height:var(--tap-min,44px);border:0;background:transparent;padding:0;display:inline-grid;place-items:center;cursor:pointer;color:var(--muted)}',
      '.l8-aide span{width:26px;height:26px;border-radius:50%;border:1.5px solid var(--muted);display:grid;place-items:center;font-weight:800;font-size:14px;line-height:1}',
      '.l8-aide:hover span{color:var(--ip-blue);border-color:var(--ip-blue)}',
      '.l8-aide-txt{margin:-8px 0 16px;padding:10px 12px;border-radius:var(--r-md);background:var(--card-2);font-size:14px;line-height:1.45;font-weight:600;color:var(--ip-ink)}',
      '.l8-aide-txt[hidden]{display:none}',
      '.l8-vide{margin:10px 0;color:var(--muted);font-weight:600;font-size:15px}',
      '.l8-grand{display:flex;align-items:baseline;flex-wrap:wrap;gap:4px 20px}',
      '.l8-n{font-family:var(--mono);font-weight:800;font-size:clamp(56px,8vw,96px);letter-spacing:-.05em;line-height:1;word-spacing:-.32em;color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.l8-n small{font-size:.38em;font-weight:700;letter-spacing:0;color:var(--muted);word-spacing:normal}',
      '.l8-u{font-size:17px;font-weight:700;color:var(--muted)}',
      '.l8-puce{display:inline-flex;align-items:center;gap:6px;font-family:var(--mono);font-size:17px;font-weight:700;padding:5px 12px 5px 9px;border-radius:999px;word-spacing:-.3em;background:var(--surf-sunken);font-variant-numeric:tabular-nums}',
      '.l8-puce.pha-up{background:color-mix(in srgb,var(--c-mint) 13%,#fff)}.l8-puce.pha-dn{background:color-mix(in srgb,var(--c-rose) 13%,#fff)}',
      '.l8-graph{margin:24px 0 8px}',
      '.l8-reps{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:32px;margin-top:24px}',
      '.l8-rep{border-top:1px solid var(--line-strong);padding-top:12px}',
      '.l8-rl{font-size:14px;font-weight:700;color:var(--muted)}',
      '.l8-rv{margin-top:4px;font-family:var(--mono);font-size:26px;font-weight:800;letter-spacing:-.03em;word-spacing:-.3em;line-height:1.15;font-variant-numeric:tabular-nums}',
      '.l8-rv-mots{font-family:var(--font);font-size:21px;letter-spacing:-.02em;word-spacing:normal;line-height:1.2}',
      '.l8-rt{margin-top:2px;font-size:14px;font-weight:700}',
      '.l8-rt .mono{word-spacing:-.3em}',
      '.l8-ctete{font-size:14px;font-weight:700;color:var(--muted);margin-bottom:4px}',
      '.l8-ctete-d{text-align:right}',
      '.l8-lg{display:flex;align-items:center;gap:12px;min-height:52px;padding:6px 0;border-top:1px solid var(--line)}',
      '.l8-lg:last-child{border-bottom:1px solid var(--line)}',
      '.l8-ln{flex:1;min-width:0;font-size:16px;font-weight:700;letter-spacing:-.01em}',
      '.l8-ln small{display:block;font-size:13px;font-weight:600;color:var(--muted);letter-spacing:0}',
      '.l8-lm{font-family:var(--mono);font-size:15px;font-weight:700;white-space:nowrap;word-spacing:-.3em;min-width:48px;text-align:right;font-variant-numeric:tabular-nums}',
      '.l8-lm-l{min-width:76px}',
      '.l8-lg-g{font-size:14px;font-weight:600;color:var(--muted);white-space:nowrap}',
      '.l8-pbar{width:128px;height:6px;border-radius:3px;background:var(--surf-sunken);position:relative;flex:none}',
      '.l8-pbar i{position:absolute;left:0;top:0;bottom:0;width:100%;border-radius:3px;background:linear-gradient(90deg,#2A6AF0,#0050E6);transform-origin:0 50%;transform:scaleX(var(--w,1))}',
      '.l8-plus{margin-top:4px}',
      '.l8-sst{margin:28px 0 8px;display:flex;align-items:baseline;justify-content:space-between;gap:12px}',
      '.l8-sst h3{margin:0;font-size:17px;font-weight:800;letter-spacing:-.02em}',
      '.l8-sst span{font-size:14px;font-weight:600;color:var(--muted)}',
      '.l8-fp{font-family:var(--font);word-spacing:normal}',
      '.l8-dp.l8-dp3{display:grid;grid-template-columns:minmax(0,1fr) 84px 80px;align-items:baseline;gap:0 12px}.l8-dp3 .l8-dpn{font-size:14px;font-weight:700;color:var(--ip-ink);text-align:left}.l8-dp3 .mono{text-align:right;white-space:nowrap;word-spacing:-.3em;font-size:14px}.l8-dp3 .l8-dpq{text-align:right;white-space:nowrap}',
      '.l8-bouge{display:flex;align-items:center;gap:12px;min-height:52px;border-top:1px solid var(--line)}',
      '.l8-bouge:last-child{border-bottom:1px solid var(--line)}',
      '.l8-f{width:30px;height:30px;border-radius:50%;display:grid;place-items:center;color:#fff;flex:none}',
      '.l8-f.h{background:var(--c-mint-txt)}.l8-f.b{background:var(--c-rose-txt)}',
      '.l8-bn{flex:1;font-weight:700}',
      '.l8-bv{font-family:var(--mono);font-weight:700;word-spacing:-.3em;font-variant-numeric:tabular-nums}',
      '.l8-cat{border-top:1px solid var(--line)}',
      '.l8-cat:last-of-type{border-bottom:1px solid var(--line)}',
      '.l8-crow{width:100%;display:grid;grid-template-columns:minmax(0,1fr) auto 20px;align-items:center;gap:0 14px;min-height:56px;padding:6px 0;border:0;background:transparent;text-align:left;font:inherit;color:inherit;cursor:pointer}',
      '.l8-crow:hover .l8-cn{color:var(--ip-blue)}',
      '.l8-cn{font-size:16px;font-weight:700;letter-spacing:-.01em}',
      '.l8-cinf{display:grid;grid-template-columns:96px 236px 108px;align-items:center;gap:0 18px}',
      '.l8-cm{font-family:var(--mono);font-size:15px;font-weight:700;text-align:right;word-spacing:-.3em;font-variant-numeric:tabular-nums}',
      '.l8-ce{display:flex;justify-content:flex-start;font-family:var(--mono);font-size:14px;font-weight:700;word-spacing:-.3em;font-variant-numeric:tabular-nums}',
      '.l8-cabs{font-size:14px;font-weight:700;color:var(--muted)}',
      '.l8-cc{display:flex;justify-content:flex-end;color:#7C859B;transition:transform .25s var(--ease)}',
      '.l8-crow[aria-expanded="true"] .l8-cc{transform:rotate(90deg);color:var(--ip-blue)}',
      '.l8-detail{padding:4px 0 24px;display:grid;grid-template-columns:minmax(0,1.7fr) minmax(0,1fr);gap:8px 40px}',
      '.l8-detail[hidden]{display:none}',
      '.l8-detail>div{min-width:0}',
      '.l8-detail h4{margin:14px 0 6px;font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted)}',
      '.l8-detail p{margin:0;font-size:14px;font-weight:600;line-height:1.4;color:var(--ip-ink-2)}.l8-detail p b{font-weight:800}',
      '.l8-detail .large{grid-column:1/-1}',
      '.l8-dp{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 12px;padding:8px 0;border-top:1px solid var(--line);font-size:14px;font-weight:700}',
      '.l8-cp{display:block;text-align:left;font-style:normal;text-wrap:balance}',
      '.l8-dp span{font-size:13px;color:var(--muted);font-weight:600;text-align:right}.l8-dp span .mono{color:var(--ip-ink);font-weight:800}',
      '.l8-np{display:block;padding:8px 0;border-top:1px solid var(--line)}.l8-np b{display:block;font-size:14px;font-weight:800}.l8-np span{display:block;font-size:13px;font-weight:600;color:var(--muted);margin-top:2px}',
      '.l8-piste-p{height:10px;margin-top:6px;border-radius:999px;background:var(--surf-sunken);overflow:hidden}.l8-piste-p i{display:block;height:100%;background:var(--ip-blue);border-radius:999px}',
      '.l8-2l{display:grid;grid-template-columns:minmax(0,1fr);gap:36px}',
      '.l8-liste{min-width:0;position:relative}',
      '.l8-lnom{margin:0 0 10px;font-size:17px;font-weight:800;letter-spacing:-.01em;overflow-wrap:anywhere}',
      '@media(min-width:900px){.l8-2l-deux{grid-template-columns:repeat(2,minmax(0,1fr));gap:0 40px}.l8-2l-deux .l8-liste+.l8-liste::before{content:"";position:absolute;left:-20px;top:0;bottom:0;width:1px;background:var(--line)}.l8-2l-deux .l8-pn{font-size:clamp(44px,4.4vw,56px)}.l8-2l-deux .l8-pacts{flex-basis:100%}}',
      '.l8-pcompte{display:flex;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;gap:16px 24px;margin-bottom:8px}',
      '.l8-pn{font-family:var(--mono);font-weight:800;font-size:clamp(52px,7vw,80px);letter-spacing:-.05em;line-height:1;word-spacing:-.3em;color:var(--ip-blue);font-variant-numeric:tabular-nums}',
      '.l8-pn small{font-family:var(--font);font-size:17px;font-weight:700;letter-spacing:0;color:var(--muted);margin-left:10px;word-spacing:normal}',
      '.l8-pacts{display:flex;gap:8px;flex-wrap:wrap}',
      '.l8-btn{display:inline-flex;align-items:center;gap:8px;min-height:var(--tap-min,44px);padding:0 16px;border-radius:var(--r-btn);border:1px solid var(--line-strong);background:var(--card);color:var(--ip-ink);font:inherit;font-size:14px;font-weight:700;cursor:pointer;box-shadow:var(--sh-1)}',
      '.l8-btn:hover{border-color:var(--ip-blue)}',
      '.l8-btn-pri{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff;box-shadow:var(--sh-blue)}',
      '.l8-btn-pri:hover{background:var(--ip-blue-d)}',
      '.l8-fl-l{margin:0}',
      '.l8-fr{display:flex;align-items:center;justify-content:space-between;gap:16px;min-height:52px;padding:6px 0;border-top:1px solid var(--line)}',
      'dl.l8-fl-l:last-of-type .l8-fr:last-child{border-bottom:1px solid var(--line)}',
      '.l8-fr dt{font-size:14px;font-weight:600;color:var(--muted);flex:none}',
      '.l8-fr dd{margin:0;font-size:16px;font-weight:700;text-align:right;min-width:0;overflow-wrap:anywhere}',
      '.l8-fr dd a{color:var(--ip-blue);text-decoration:none;display:inline-flex;align-items:center;min-height:var(--tap-min,44px)}',
      '.l8-fr dd.pha-empty{color:var(--muted);font-weight:500}',
      '.l8-fr dd.pha-probable{font-style:italic}',
      '.l8-fr dd.pha-cessee{color:var(--c-rose-txt)}.l8-fr dd.pha-retraite{color:#8A4B00}',
      '.l8-fnote{margin:0;padding:8px 0;font-size:14px;font-weight:600;color:var(--muted);border-top:1px solid var(--line)}',
      '.l8-fnote a{color:var(--ip-blue)}',
      '.l8-forms{display:none}',
      '#l8-p-infos[data-edit="1"] .l8-forms{display:block;margin-bottom:28px}',
      '#l8-p-infos[data-edit="1"] .l8-lect{display:none}',
      '.l8-notes .v2-notes-box,.l8-notes .v2-rp-box{background:transparent;border:0;box-shadow:none;border-radius:0;padding:0;margin:0 0 28px}',
      '.l8-notes .v2-note{background:transparent;border:0;border-top:1px solid var(--line);border-radius:0;padding:12px 0}',
      '.l8-notes .v2-notes-list{max-height:none}',
      '.l8-notes .v2-notes-hd{font-size:17px;font-weight:800;color:var(--ip-ink)}',
      '.l8-rattr{margin:0}',
      /* vue « À montrer au pharmacien » : les éléments internes disparaissent, une liste blanche reste */
      '.pha-wrap[data-vue="pharmacien"] .l8-interne{display:none!important}',
      '.pha-wrap[data-vue="pharmacien"] .ph-fiche-line{display:none}',
      '.pha-wrap[data-vue="pharmacien"] .l8-vpbar{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:16px;font-size:14px;font-weight:700;color:var(--muted)}',
      '.pha-wrap[data-vue="pharmacien"] .l8-vpid{display:block;margin-bottom:20px}',
      '.l8-vpid p{margin:2px 0 0;font-size:15px;font-weight:600;color:var(--ip-ink-2)}',
      'body.l8-vp .v2-top{display:none}',
      /* ══ 29/10/2026 — deux vues de la fiche : pharmacien (écran à lui montrer) | Intégral. Liste blanche par classes : vi-int / vi-ph ══ */
      '.vi-ct{display:contents}',
      '.pha-wrap[data-vue="pharmacien"] .vi-int{display:none!important}',
      /* 03/12/2026 — v5 : Mes clients en quatre colonnes ; tiroir de la liste */
      '.ofl-v5 .ofl-ent,.ofl-v5 .ofl-r{grid-template-columns:minmax(0,1fr) 72px 170px 170px}',
      '.ofl-v5.ofl-sansnm .ofl-ent,.ofl-v5.ofl-sansnm .ofl-r{grid-template-columns:minmax(0,1fr) 72px 170px 170px}',
      '.ofl-v5 .ofl-m-sv{display:inline-flex;flex:none}',
      '@media (max-width:640px){.ofl-v5 .ofl-r,.ofl-v5.ofl-sansnm .ofl-r{grid-template-columns:minmax(0,1fr) auto}}',
      '.tir-leg{margin:0 0 10px;font-size:14px;color:#4A5672}',
      '.tir-l{list-style:none;margin:0;padding:0;display:grid}',
      '.tir-li{display:flex;justify-content:space-between;align-items:center;gap:12px;width:100%;min-height:44px;padding:8px 4px;border:0;border-top:1px solid #EEF2FA;background:none;text-align:left;font:600 15px/1.3 Inter,system-ui,sans-serif;color:#1A2030;cursor:pointer}',
      '.tir-l li:first-child .tir-li{border-top:0}',
      '.tir-li span{min-width:0;overflow-wrap:anywhere}.tir-li b{flex:none;font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.tir-li:hover{color:#0050E6}',
      '.tir-tot{display:flex;justify-content:space-between;margin:8px 0 0;padding-top:10px;border-top:1.5px solid #D5E0F6;font-size:16px}.tir-tot b{font-variant-numeric:tabular-nums;white-space:nowrap}',
      /* 03/12/2026 — v5 : fenêtre Rendez-vous à deux choix */
      '.fdr-rdv-q{display:grid;gap:10px;margin:12px 0}',
      '.fdr-rdv-o{display:flex;gap:12px;align-items:flex-start;min-height:44px;padding:14px 16px;border:1px solid #D5E0F6;border-radius:16px;background:#FFFFFF;cursor:pointer}',
      '.fdr-rdv-o:has(input:checked){border-color:#0050E6;background:#F4F8FF}',
      '.fdr-rdv-o input{width:20px;height:20px;margin:2px 0 0;accent-color:#0050E6;flex:none}',
      '.fdr-rdv-o b{display:block;font-size:16px;color:#1A2030}.fdr-rdv-o small{display:block;margin-top:2px;font-size:14px;color:#4A5672;line-height:1.35}',
      '.fdr-rdv-z{display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;margin-top:6px}.fdr-rdv-z[hidden]{display:none}',
      '.fdr-rdv-d{display:grid;gap:6px;font-size:14px;font-weight:600;color:#4A5672}.fdr-rdv-d input{min-height:44px;padding:0 12px;border:1px solid #D5E0F6;border-radius:12px;font-size:16px;color:#1A2030;background:#FFFFFF}',
      '.fdr-btn.fdr-btn-pri{display:inline-flex;align-items:center;min-height:44px;padding:0 18px;border:1px solid #0050E6;border-radius:999px;background:#0050E6;color:#FFFFFF;font:700 15px/1 Inter,system-ui,sans-serif;cursor:pointer}',
      /* 03/12/2026 — v5 : le tiroir « Côté Intégral » de la fiche (contenu enveloppé dans .pha-wrap.fdr-on, voir fdrTiroirPoser) */
      '.tir .fdr-tir{display:grid;gap:14px}.tir .fdr-tir .fdr-int2{display:grid;gap:14px}',
      '.tir .fdr-tir .fdr-bloc{margin:0}',
      /* la grille « Informations » (4 colonnes dans la page) n'a que 470 px dans le tiroir : une seule paire libellé / valeur par ligne */
      '.tir .fdr-tir .fdr-kv{grid-template-columns:120px minmax(0,1fr);column-gap:14px}',
      '@media (max-width:640px){.tir .fdr-tir .fdr-kv{grid-template-columns:1fr}}',
      '.pha-wrap[data-vue="integral"] .vi-ph{display:none!important}',
      /* 26/11/2026 — « Noter » en vue pharmacien : le champ, la date et les 4 phrases restent ; ni les notes déjà écrites ni le « Prochain rendez-vous » (points à aborder, compte rendu) */
      '.pha-wrap[data-vue="pharmacien"] #fdr-d-notes .v2-notes-list,.pha-wrap[data-vue="pharmacien"] #fdr-d-notes .v2-rp-box{display:none!important}',
      '@media(max-width:900px){.pha-main .vi-ct>*,.pha-rail .vi-ct>*{min-width:0;align-self:stretch}}',
      '@media(min-width:901px){.pha-kpis-3{grid-template-columns:repeat(3,1fr)}}',
      '@media(max-width:900px){.pha-kpis-3 .pha-kpi:last-child{grid-column:1/-1}}',
      '.vv-b{font-family:inherit;cursor:pointer}',
      '.vv-b:focus-visible{outline:3px solid color-mix(in srgb,var(--ip-blue) 55%,transparent);outline-offset:2px}',
      /* v1 et v3 : l'interrupteur, dans la carte d'identité, juste au-dessus du nom */
      '.vv-sel{display:flex;gap:4px;padding:4px;margin:0 0 14px;border-radius:14px;background:rgba(255,255,255,.14);box-shadow:inset 0 0 0 1px rgba(255,255,255,.22)}',
      '.vv-sel .vv-b{flex:1 1 0;min-width:0;min-height:44px;padding:0 8px;border:0;border-radius:10px;background:transparent;color:#fff;font-size:14px;font-weight:800;letter-spacing:-.01em}',
      '.vv-sel .vv-b[aria-pressed="true"]{background:#fff;color:var(--ip-blue);box-shadow:0 2px 10px rgba(8,22,58,.25)}',
      '.vv-sel .vv-b:focus-visible{outline-color:#fff}',
      '.pha-wrap[data-vue="pharmacien"] .vv-sel.vv-ecran{display:none}',
      /* v3 : bouton discret pour sortir de l'écran tourné */
      '.vv-retour{display:flex;justify-content:flex-end;margin:0 0 6px}',
      '.vv-retour .vv-b{min-height:44px;padding:0 14px;border:1px solid var(--line);border-radius:999px;background:var(--card);color:var(--muted);font-size:13px;font-weight:700}',
      '.vv-retour .vv-b:hover{color:var(--ip-ink);border-color:var(--ip-ink-2)}',
      /* v2 : la bande pleine largeur ; une teinte et une lumière par vue */
      '.vv-band{display:flex;align-items:center;gap:12px 16px;flex-wrap:wrap;margin:0 0 16px;padding:14px 18px;border-radius:var(--r-card,16px);border:1px solid var(--line)}',
      '.pha-wrap[data-vue="pharmacien"] .vv-band{background:radial-gradient(ellipse 55% 220% at 6% 0%,rgba(30,158,106,.22),rgba(30,158,106,0) 70%),#F1FBF6;border-color:rgba(30,158,106,.38)}',
      '.pha-wrap[data-vue="integral"] .vv-band{background:radial-gradient(ellipse 55% 220% at 6% 0%,rgba(0,80,230,.16),rgba(0,80,230,0) 70%),#F1F5FF;border-color:rgba(0,80,230,.30)}',
      '.vv-band-ic{flex:none;display:inline-flex;align-items:center;justify-content:center;width:40px;height:40px;border-radius:12px;background:#fff;box-shadow:0 2px 8px rgba(16,19,28,.10)}',
      '.pha-wrap[data-vue="pharmacien"] .vv-band-ic{color:#14794F}',
      '.pha-wrap[data-vue="integral"] .vv-band-ic{color:var(--ip-blue)}',
      '.vv-band-t{flex:1 1 280px;min-width:0;display:flex;flex-direction:column;gap:2px}',
      '.vv-band-t b{font-size:16px;font-weight:800;letter-spacing:-.01em;color:var(--ip-ink)}',
      '.vv-band-t span{font-size:14px;font-weight:600;color:var(--ip-ink-2)}',
      '.vv-band-b{flex:none;min-height:44px;padding:0 18px;border-radius:999px;background:#fff;font-size:14px;font-weight:800}',
      '.pha-wrap[data-vue="pharmacien"] .vv-band-b{border:1.5px solid #14794F;color:#14794F}',
      '.pha-wrap[data-vue="integral"] .vv-band-b{border:1.5px solid var(--ip-blue);color:var(--ip-blue)}',
      '@media(max-width:560px){.vv-band{padding:12px 14px}.vv-band-b{width:100%}}',
      /* ══ La courbe qu'on parcourt (maquette 10a, 10/10/2026) : le dessin des chiffres. Arrivée en @keyframes pilotée par l'horloge L1.vu (--l8t = retard négatif) ══ */
      '#l8-v-resume{background:radial-gradient(ellipse 48% 150px at 22% 130px,rgba(0,80,230,.07),rgba(0,80,230,0)) no-repeat}',
      '.l8-rep:empty{display:none}',
      '.l8-graph{margin:18px 0 4px}',
      '.l8-tr{display:block;width:100%;height:auto;overflow:visible;touch-action:pan-y;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;cursor:crosshair}',
      '.l8-tr:focus{outline:none}',
      '.l8-tr:focus-visible{outline:3px solid color-mix(in srgb,var(--ip-blue) 55%,transparent);outline-offset:6px;border-radius:12px}',
      '.l8-tr text{font-family:var(--font);font-size:13px;font-weight:600;fill:#646B80}',
      '.l8-tr .l8-refnom{font-weight:800;fill:#4A5266}',
      '.l8-tr .l8-mo.on{fill:var(--ip-ink);font-weight:800}',
      '.l8-tr .l8-curs{opacity:0;transition:opacity .18s;pointer-events:none}',
      '.l8-tr .l8-curs.on{opacity:1}',
      /* Le curseur de lecture est placé par l8Lier (inertie) : aucune transition ici. Le mois lu s'allume. */
      '.l8-tr .l8-mo{transition:fill .2s}',
      '.l8-tr .l8-mo.on{fill:var(--ip-blue)}',
      '.l8-ligne,.l8-halo,.l8-com,.l8-marche,.l8-m1,.l8-tr .l8-ref{stroke-dasharray:1 2;stroke-dashoffset:0}',
      '.l8-fin .l8-dot,.l8-fin .l8-puls,.l8-m2,.l8-m3,.l8-fdot{transform-box:fill-box;transform-origin:center}',
      '.l8-puls,.l8-com,.l8-pointe{opacity:0}',
      '.l8-pointe,.l8-com,.l8-lueur{pointer-events:none}',
      /* Avant l'entrée (l8-av) : rien de tracé, les nombres attendent (leur texte final est en place, masqué) */
      '.l8-av .l8-ligne,.l8-av .l8-halo,.l8-av .l8-tr .l8-ref{stroke-dashoffset:1}',
      '.l8-av .l8-aire,.l8-av .l8-lueur,.l8-av .l8-refnom,.l8-av .l8-puce,.l8-av .l8-grand [data-vers],.l8-av .l8-grand small,.l8-av .l8-u,.l8-av .l8-reps [data-vers],.l8-av .l8-rt{opacity:0}',
      '.l8-av .l8-fin .l8-dot{transform:scale(0)}',
      /* L'entrée du Résumé, sur l'horloge de la rubrique (le tracé lui-même est piloté par l8Trait, même horloge) :
         le chiffre compte pendant le tracé ; le point se pose au bout ; la pastille arrive ; le repère se trace en dernier */
      '.l8-lit .l8-grand [data-vers],.l8-lit .l8-grand small,.l8-lit .l8-u{animation:l8-fondu .3s ease backwards;animation-delay:var(--l8t,0ms)}',
      '.l8-lit .l8-reps [data-vers]{animation:l8-fondu .3s ease backwards;animation-delay:calc(250ms + var(--l8t,0ms))}',
      '.l8-lit .l8-rt{animation:l8-fondu .4s ease backwards;animation-delay:calc(900ms + var(--l8t,0ms))}',
      '.l8-lit .l8-lueur{animation:l8-fondu .7s ease backwards;animation-delay:calc(860ms + var(--l8t,0ms))}',
      '.l8-lit .l8-fin .l8-dot{animation:l8-pop .36s cubic-bezier(.22,1,.36,1) backwards;animation-delay:calc(940ms + var(--l8t,0ms))}',
      '.l8-lit .l8-fin .l8-puls{animation:l8-bat .8s var(--ease) backwards;animation-delay:calc(1000ms + var(--l8t,0ms))}',
      '.l8-lit .l8-puce{animation:l8-monte .44s var(--ease) backwards;animation-delay:calc(980ms + var(--l8t,0ms))}',
      '.l8-lit .l8-tr .l8-ref{animation:l8-trace .5s var(--ease) backwards;animation-delay:calc(1080ms + var(--l8t,0ms))}',
      '.l8-lit .l8-refnom{animation:l8-fondu .34s ease backwards;animation-delay:calc(1320ms + var(--l8t,0ms))}',
      '.l8-lit .l8-curs.on{animation:l8-fondu .3s ease backwards;animation-delay:calc(1000ms + var(--l8t,0ms))}',
      /* Au repos, une seule vie : le dernier point respire, lentement et rarement (transformation et opacité seulement) */
      '.l8-vie .l8-puls{animation:l8-vie 5.6s cubic-bezier(.2,.6,.3,1) 2.6s infinite}',
      '.l8-av .l8-vie .l8-puls{animation:none}',
      '.l8-lit .l8-fin.l8-vie .l8-puls{animation:l8-bat .8s var(--ease) backwards;animation-delay:calc(1000ms + var(--l8t,0ms))}',
      '@keyframes l8-vie{0%{transform:scale(1);opacity:0}6%{opacity:.34}32%{transform:scale(3);opacity:0}100%{transform:scale(3);opacity:0}}',
      '@keyframes l8-trace{from{stroke-dashoffset:1}to{stroke-dashoffset:0}}',
      '@keyframes l8-fondu{from{opacity:0}to{opacity:1}}',
      '@keyframes l8-monte{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}',
      '@keyframes l8-pop{from{transform:scale(0)}to{transform:scale(1)}}',
      '@keyframes l8-bat{0%{transform:scale(1);opacity:0}15%{opacity:.5}100%{transform:scale(3.6);opacity:0}}',
      /* Commandes : colonnes, le repère en escalier */
      '.l8-lu{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:0 12px;min-height:36px}',
      '.l8-lv{color:var(--ip-ink);font-size:15px;font-weight:700;display:inline-flex;align-items:center;flex-wrap:wrap;justify-content:flex-end;gap:0 8px;min-width:0}',
      '.l8-lv b,.l8-lu2 b{font-family:var(--mono);font-weight:800;word-spacing:-.3em;font-variant-numeric:tabular-nums}',
      '.l8-cmd{min-height:260px}',
      /* Les colonnes gardent leur dégradé (attribut fill) ; à la lecture, les autres pâlissent. Entrée sur l'horloge du bloc
         (l8-rav / l8-rlit) : la vague part quand le graphique arrive à l'écran, les montants montent avec leur colonne en comptant. */
      '.l8-cols .l8-col{transform-box:fill-box;transform-origin:50% 100%;transition:fill-opacity .22s}',
      '.l8-cols.hov .l8-col:not(.act){fill-opacity:.3}',
      '.l8-cols .l8-cvl{font-family:var(--mono);font-size:13px;font-weight:700;fill:var(--ip-ink-2);font-variant-numeric:tabular-nums;paint-order:stroke;stroke:#fff;stroke-width:4px;stroke-linejoin:round}',
      '.l8-rav .l8-cols .l8-col{transform:scaleY(0)}',
      '.l8-rav .l8-cols .l8-cvl{transform:translateY(var(--dy));opacity:0}',
      '.l8-rav .l8-marche{stroke-dashoffset:1}',
      '.l8-rav .l8-cols .l8-refnom,.l8-rav .l8-sol{opacity:0}',
      '.l8-rlit .l8-cols .l8-col{animation:l8-col .72s cubic-bezier(.16,1,.3,1) backwards;animation-delay:calc(var(--i)*var(--pas,55ms) + var(--l8t,0ms))}',
      '.l8-rlit .l8-cols .l8-cvl{animation:l8-vl .72s cubic-bezier(.16,1,.3,1) backwards;animation-delay:calc(var(--i)*var(--pas,55ms) + var(--l8t,0ms))}',
      '.l8-rlit .l8-sol{animation:l8-fondu .6s ease backwards;animation-delay:calc(700ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-cols .l8-marche{animation:l8-trace .6s var(--ease) backwards;animation-delay:calc(760ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-cols .l8-refnom{animation:l8-fondu .34s ease backwards;animation-delay:calc(1180ms + var(--l8t,0ms))}',
      '@keyframes l8-col{from{transform:scaleY(0)}to{transform:scaleY(1)}}',
      '@keyframes l8-vl{from{transform:translateY(var(--dy));opacity:0}30%{opacity:1}to{transform:translateY(0);opacity:1}}',
      /* Ce qui bouge : la pastille ronde se pose, l'écart arrive */
      '.l8-rav .l8-f{transform:scale(0)}.l8-rav .l8-bv{opacity:0}',
      '.l8-rlit .l8-f{animation:l8-pop .4s cubic-bezier(.22,1,.36,1) backwards;animation-delay:var(--l8t,0ms)}',
      '.l8-rlit .l8-bv{animation:l8-monte .42s var(--ease) backwards;animation-delay:calc(180ms + var(--l8t,0ms))}',
      '.l8-pastille{display:inline-flex;align-items:center;gap:4px;font-family:var(--mono);font-size:13px;font-weight:700;padding:2px 10px;border-radius:999px;word-spacing:-.3em;white-space:nowrap;background:var(--surf-sunken);font-variant-numeric:tabular-nums}',
      '.l8-pastille.pha-up{background:color-mix(in srgb,var(--c-mint) 13%,#fff)}.l8-pastille.pha-dn{background:color-mix(in srgb,var(--c-rose) 13%,#fff)}',
      '.l8-pastille svg{width:14px;height:14px}',
      /* À proposer, Meilleurs produits, Répartition : barres fines qui poussent en cascade */
      /* chaque ligne a son horloge : la barre file quand ELLE arrive à l'écran (les lignes arrivées ensemble partent en cascade), son montant compte */
      '.l8-pbar{height:8px;border-radius:4px}',
      '.l8-pbar i{border-radius:4px;background:linear-gradient(90deg,#0B3AA8 0%,#0050E6 55%,#3F86FF 100%)}',
      '.l8-rav .l8-pbar i{transform:scaleX(0)}',
      '.l8-rav [data-vers]{opacity:0}',
      '.l8-rlit .l8-pbar i{animation:l8-barre .8s cubic-bezier(.16,1,.3,1) backwards;animation-delay:var(--l8t,0ms)}',
      '.l8-rlit [data-vers]{animation:l8-fondu .28s ease backwards;animation-delay:var(--l8t,0ms)}',
      '@keyframes l8-barre{from{transform:scaleX(0)}to{transform:scaleX(var(--w,1))}}',
      /* Catégories : petite courbe par ligne, courbe en grand au clic */
      '.l8-mini{display:block;height:38px;min-width:0}',
      '.l8-mini svg{display:block;width:100%;height:38px;overflow:visible;transition:transform .25s var(--ease)}',
      '.l8-mini.abs svg path{stroke-dasharray:1 5}',
      '.l8-crow:hover .l8-mini svg,.l8-crow:focus-visible .l8-mini svg{transform:scale(1.03)}',
      '.l8-rav .l8-m1{stroke-dashoffset:1}',
      '.l8-rav .l8-m2,.l8-rav .l8-m3{transform:scale(0)}',
      '.l8-rav .l8-ma,.l8-rav .l8-ce .l8-pastille{opacity:0}',
      '.l8-rlit .l8-m1{animation:l8-trace .8s cubic-bezier(.45,0,.15,1) backwards;animation-delay:var(--l8t,0ms)}',
      '.l8-rlit .l8-ma{animation:l8-fondu .6s ease backwards;animation-delay:calc(360ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-m2,.l8-rlit .l8-m3{animation:l8-pop .4s cubic-bezier(.22,1,.36,1) backwards;animation-delay:calc(720ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-ce .l8-pastille{animation:l8-monte .4s var(--ease) backwards;animation-delay:calc(760ms + var(--l8t,0ms))}',
      '.l8-detail .l8-dcv{margin-top:2px}',
      '.l8-lu2{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;min-height:36px;font-size:15px;font-weight:700}',
      /* Ne commande plus : frise des mois de la période */
      '.l8-fz{display:grid;grid-template-columns:minmax(0,1fr) 372px 96px;gap:0 14px;align-items:center;min-height:56px}',
      '.l8-fz .l8-lg-g{text-align:right}',
      '.l8-fzt{min-height:30px;padding:0;border-top:0}',
      '.l8-frz{display:block;min-width:0;height:44px}.l8-fzt .l8-frz{height:22px}',
      '.l8-frz svg{display:block;width:100%;overflow:visible}',
      '.l8-frz text{font-family:var(--font);font-size:13px;font-weight:600;fill:#646B80}',
      /* la frise se déroule de janvier à aujourd'hui (--x = place du mois, de 0 à 1) : les mois s'allument l'un après l'autre,
         le point du dernier achat se pose quand le balayage arrive à son mois, puis le silence se déroule jusqu'à aujourd'hui */
      '.l8-frz .l8-sil{transform-box:fill-box;transform-origin:0 50%}',
      '.l8-rav .l8-frz .l8-fm{opacity:0}',
      '.l8-rav .l8-frz .l8-fdot{transform:scale(0)}',
      '.l8-rav .l8-frz .l8-sil{transform:scaleX(0)}',
      '.l8-rlit .l8-frz .l8-fm{animation:l8-fondu .26s ease backwards;animation-delay:calc(var(--x,0)*640ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-frz .l8-fdot{animation:l8-pop .42s cubic-bezier(.22,1,.36,1) backwards;animation-delay:calc(var(--x,0)*640ms + var(--l8t,0ms))}',
      '.l8-rlit .l8-frz .l8-sil{animation:l8-file .5s cubic-bezier(.16,1,.3,1) backwards;animation-delay:calc(var(--x,0)*640ms + 220ms + var(--l8t,0ms))}',
      '@keyframes l8-file{from{transform:scaleX(0)}to{transform:scaleX(1)}}',
      '@media(max-width:899px){.l8-pbar{width:72px}}',
      '@media(max-width:900px){',
      '.pha.l8{display:block;padding-top:0}',
      '.pha.l8>.pha-rail,.pha.l8>.pha-main{display:flex;flex-direction:column;gap:16px;min-width:0}',
      '.l8-rail{position:static}',
      '.pha.l8 .l8-menu{display:none}',
      '.l8-icols{display:block}.l8-icol+.l8-icol{margin-top:40px}',
      '.l8-rub+.l8-rub{margin-top:36px;padding-top:28px}',
      '.l8-id{padding:20px 20px 16px}',
      '.l8-nom{font-size:26px}',
      '.l8-acts{margin-top:16px}.l8-acts-2{margin-top:12px}',
      '.l8-main{min-height:0}',
      '.l8-tete{flex-direction:column;align-items:flex-start;margin-bottom:12px}',
      '.l8-t{font-size:28px}',
      '.l8-n{font-size:60px}',
      '.l8-reps{grid-template-columns:1fr;gap:0;margin-top:12px}',
      '.l8-cmd{min-height:178px}',
      '.l8-fz{grid-template-columns:minmax(0,1fr) 92px;gap:0 10px;padding:6px 0 4px;min-height:68px}',
      '.l8-fz .l8-ln{grid-column:1/-1}',
      '.l8-fzt{min-height:28px;padding:0}.l8-fzt .l8-ln{display:none}.l8-fzt .l8-lg-g{visibility:hidden}',
      '.l8-rep{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:0 12px;padding:12px 0}',
      '.l8-rv{margin:0;font-size:22px}',
      '.l8-rv-mots{font-size:19px}',
      '.l8-rt{margin:0;width:100%;text-align:right}',
      '.l8-crow{grid-template-columns:minmax(0,1fr) 20px;grid-template-areas:"n c" "x x";padding:10px 0;min-height:64px}',
      '.l8-cn{grid-area:n}.l8-cc{grid-area:c}',
      '.l8-cinf{grid-area:x;grid-template-columns:76px minmax(0,1fr) 108px;gap:0 12px;margin-top:6px}',
      '.l8-cm{text-align:left}',
      '.l8-detail{grid-template-columns:1fr}',
      '.l8-fr{flex-wrap:wrap}',
      '.l8-fnote a{padding:13px 0}',
      '.l8-pacts{width:100%}.l8-pacts .l8-btn{flex:1;justify-content:center;padding:0 8px}',
      '}',
      '@media(prefers-reduced-motion:reduce){.l8-tr *,.l8-tr,.l8-mini *,.l8-frz *,.l8-pbar i,.l8-gliss,.l8-puce,.l8-f,.l8-bv,.l8-pastille,.pha.l8 [data-vers]{transition:none!important;animation:none!important}}',
      '#l8-tout-body[hidden]{display:none!important}',
      '.phf-prange{color:var(--muted);font-weight:600;font-size:14px}',
      '.phf-psub{font-size:12.5px;color:var(--muted);font-weight:500;margin-top:5px;max-width:560px;line-height:1.4}',
      '.phf-pright{display:flex;align-items:center;gap:12px}',
      '.phf-selcount{font-size:12px;font-weight:600;color:var(--muted);white-space:nowrap}',
      '.phf-selcount b{font-family:var(--mono);color:var(--ip-blue);font-weight:800;font-variant-numeric:tabular-nums}',
      '.phf-pdf{display:inline-flex;align-items:center;gap:8px;background:var(--ip-blue);color:#fff;border:0;border-radius:var(--r-btn);padding:11px 17px;font:inherit;font-size:13.5px;font-weight:700;cursor:pointer;box-shadow:var(--sh-blue);transition:background .15s var(--ease),transform .15s var(--ease),box-shadow .15s var(--ease)}',
      '.phf-pdf:hover{background:var(--ip-blue-d);transform:translateY(-1px);box-shadow:var(--sh-blue-h)}',
      '.phf-pdf:active{transform:translateY(0)}',
      '.phf-pdf-ghost{background:var(--card);color:var(--ip-blue);border:1px solid var(--line-strong);box-shadow:none}',
      '.phf-pdf-ghost:hover{background:var(--card-2);border-color:var(--ip-blue)}',
      '.phf-props{display:grid;gap:12px;margin-bottom:8px}',
      '.phf-prop{position:relative;display:flex;align-items:center;gap:16px;flex-wrap:wrap;background:var(--card);border:1px solid var(--line);border-left:4px solid var(--pc,var(--ip-blue));border-radius:var(--r-card);box-shadow:var(--sh-1);padding:16px 20px;transition:transform .2s var(--ease),box-shadow .2s var(--ease),border-color .2s var(--ease)}',
      '.phf-prop:hover{transform:translateY(-2px);box-shadow:var(--sh-2);border-color:color-mix(in srgb,var(--pc,var(--ip-blue)) 30%,var(--line))}',
      '.phf-prop-ic{width:44px;height:44px;border-radius:13px;display:flex;align-items:center;justify-content:center;color:#fff;background:linear-gradient(150deg,var(--pc,var(--ip-blue)),color-mix(in srgb,var(--pc,var(--ip-blue)) 70%,#000));flex:none;box-shadow:0 3px 9px color-mix(in srgb,var(--pc,var(--ip-blue)) 30%,transparent),0 1px 0 rgba(255,255,255,.25) inset;transition:transform .2s var(--ease)}',
      '.phf-prop:hover .phf-prop-ic{transform:scale(1.06)}',
      '.phf-prop-main{flex:1;min-width:160px}',
      '.phf-prop-t{font-size:16px;font-weight:800;letter-spacing:-.01em}',
      '.phf-prop-s{font-size:12.5px;color:var(--muted);font-weight:500;margin-top:2px}',
      '.phf-prop-n{font-size:24px;font-weight:800;color:var(--pc,var(--ip-blue));text-align:center;line-height:1;letter-spacing:-.03em}',
      '.phf-prop-n small{display:block;font-size:12px;font-weight:700;color:var(--muted);letter-spacing:.05em;text-transform:uppercase;margin-top:4px}',
      '.phf-prop-acts{display:flex;gap:8px;flex-wrap:wrap}',
      '.phf-rf-off{opacity:.45;cursor:default}',
      '@media(max-width:640px){.phf-prop{flex-direction:column;align-items:stretch}.phf-prop-acts{width:100%;gap:8px}.phf-prop-acts .phf-pdf{flex:1;justify-content:center}}',
      '.phf-mk{display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:800;letter-spacing:.02em;padding:4px 10px;border-radius:var(--r-pill);white-space:nowrap}',
      '.phf-mk-own{color:var(--c-mint-txt);background:color-mix(in srgb,var(--c-opp) 13%,transparent)}',
      '.phf-mk-gap{color:var(--c-amber-txt);background:color-mix(in srgb,var(--c-amber) 16%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--c-amber) 24%,transparent)}',
      '.phf-r-gap td{background:color-mix(in srgb,var(--c-amber) 5%,transparent)}',
      '.phf-rotfilter{display:flex;gap:6px}',
      '.phf-rf{padding:7px 13px;border-radius:var(--r-pill);border:1px solid var(--line-strong);background:var(--card);font:inherit;font-size:12px;font-weight:700;color:var(--muted);cursor:pointer;white-space:nowrap;transition:background .15s var(--ease),border-color .15s var(--ease),color .15s var(--ease)}',
      '.phf-rf:hover{color:var(--ip-ink);border-color:var(--muted-2)}',
      '.phf-rf.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff;box-shadow:0 2px 7px rgba(0,80,230,.22)}',
      '.phf-fambar{display:none}',
      '.phf-tablewrap{overflow-x:auto}',
      '.phf-tbl{width:100%;border-collapse:collapse;font-size:13px}',
      '.phf-tbl thead th{position:sticky;top:0;z-index:2;background:var(--card-2);font-size:12px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);text-align:right;padding:12px;border-bottom:1px solid var(--line-strong);white-space:nowrap}',
      '.phf-tbl thead th.phf-tl{text-align:left}',
      '.phf-tbl thead th.phf-tc{text-align:center}',
      '.phf-tbl tbody td{padding:12px;border-bottom:1px solid var(--line);text-align:right;vertical-align:middle}',
      '.phf-tbl tbody tr:last-child td{border-bottom:0}',
      '.phf-tbl tbody tr{transition:background .12s var(--ease)}',
      '.phf-tbl tbody tr:hover{background:var(--surf-sunken)}',
      '.phf-tbl tbody tr.phf-picked{background:rgba(30,158,106,.06)}',
      /* Ligne "a pousser" : liseree ambre discrete a gauche pour scan rapide au comptoir */
      '.phf-tbl tbody tr.phf-r-gap td:first-child{box-shadow:inset 3px 0 0 var(--c-amber)}',
      '.phf-tbl tbody tr.phf-r-gap:hover{background:color-mix(in srgb,var(--c-amber) 7%,transparent)}',
      '.phf-td-l{text-align:left}',
      '.phf-desig{font-weight:700;line-height:1.25}',
      '.phf-cip{font-family:var(--mono);font-size:12px;color:var(--muted-2);font-weight:500;margin-top:2px;font-variant-numeric:tabular-nums}',
      '.phf-price{font-family:var(--mono);font-weight:700;font-size:13.5px;font-variant-numeric:tabular-nums}',
      '.phf-rem{font-family:var(--mono);font-weight:700;color:var(--c-opp);font-variant-numeric:tabular-nums}',
      '.phf-rem.phf-none{color:var(--muted-2);font-weight:500}',
      '.phf-vol{font-family:var(--mono);color:var(--muted);font-weight:600;font-variant-numeric:tabular-nums}',
      '.phf-sortie{display:inline-flex;align-items:center;gap:8px;justify-content:flex-end}',
      '.phf-sortie-n{font-weight:700;font-size:12.5px;white-space:nowrap}',
      '.phf-bar{width:46px;height:6px;border-radius:var(--r-pill);background:var(--surf-sunken);overflow:hidden;flex:none}',
      '.phf-bar i{display:block;height:100%;border-radius:var(--r-pill);background:var(--ip-blue)}',
      '.phf-badges{display:inline-flex;gap:5px;justify-content:center;flex-wrap:wrap}',
      '.phf-bdg{font-size:9.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;padding:3px 8px;border-radius:var(--r-pill);white-space:nowrap}',
      '.phf-bdg-froid{background:rgba(0,181,216,.13);color:#0086a3}',
      '.phf-bdg-offre{background:rgba(30,158,106,.13);color:var(--c-opp)}',
      '.phf-bdg-empty{color:var(--muted-2)}',
      '.phf-check{width:26px;height:26px;border-radius:8px;border:1.5px solid var(--line-strong);background:var(--card);cursor:pointer;display:inline-flex;align-items:center;justify-content:center;color:var(--muted-2);transition:all .14s;line-height:1}',
      '.phf-check:hover{border-color:var(--ip-blue);color:var(--ip-blue)}',
      '.phf-check.on{background:var(--c-opp);border-color:var(--c-opp);color:#fff}',
      '.phf-th-check,.phf-td-check{text-align:center;width:50px}',
      '.phf-foot{padding:13px 22px;background:var(--card-2);border-top:1px solid var(--line);font-size:12px;color:var(--muted);display:flex;align-items:center;gap:7px}',
      '.phf-empty{padding:48px 24px;text-align:center;color:var(--muted);font-size:14px}',
      '@media(max-width:900px){.phf-shell{grid-template-columns:1fr}.phf-rail{position:static}.phf-fam-title,.phf-famlist{display:none}' +
        '.phf-fambar{display:flex;gap:8px;overflow-x:auto;padding:12px 16px;border-bottom:1px solid var(--line);-webkit-overflow-scrolling:touch;position:sticky;top:0;background:var(--card);z-index:6}' +
        '.phf-fchip{flex:none;display:flex;align-items:center;gap:8px;padding:9px 13px;border:1px solid var(--line-strong);border-radius:var(--r-pill);background:var(--card);font:inherit;font-size:13px;font-weight:600;color:var(--ip-ink);cursor:pointer;white-space:nowrap}' +
        '.phf-fchip.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}' +
        '.phf-fchip.on .phf-fam-ct{background:rgba(255,255,255,.22);color:#fff}}',
      '@media(max-width:640px){.phf-phead{flex-direction:column;align-items:stretch}.phf-pright{justify-content:space-between}.phf-pdf{flex:1;justify-content:center}}',
      '.ipv-rank{flex-shrink:0;width:44px;font-size:12px;font-weight:700;color:var(--ip-blue);font-variant-numeric:tabular-nums}',
      '.ipv-name{flex:1;min-width:0;font-size:13.5px;font-weight:500;color:var(--ip-ink);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.ipv-vol{flex-shrink:0;font-size:13px;font-weight:700;color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.ipv-vol small{font-weight:500;color:var(--muted-2);font-size:12px}',
      // ── Badges OPSO (clientes / prospects) — uniquement en mode OPSO ──
      '.opso-badge{display:inline-flex;align-items:center;padding:2px 9px;border-radius:999px;font-size:12px;font-weight:700;letter-spacing:.01em;flex-shrink:0;vertical-align:middle}',
      '.opso-badge-cliente{color:#0d8530;background:color-mix(in srgb,#11a63c 13%,transparent);border:1px solid color-mix(in srgb,#11a63c 28%,transparent)}',
      '.opso-badge-prospect{color:var(--muted);background:var(--card-2);border:1px solid var(--line)}',
      // Ligne cliente légèrement mise en relief
      '.opso-row-cliente{background:color-mix(in srgb,#11a63c 4%,transparent)}',
      '.opso-row-cliente:hover{background:color-mix(in srgb,#11a63c 8%,transparent)}',
      // ── Compteur clientes / prospects (bandeau au-dessus des filtres) ──
      '.opso-counter{display:flex;align-items:center;gap:10px;margin-bottom:10px;font-size:13px;font-weight:600;color:var(--muted)}',
      '.opso-counter-sep{color:var(--muted-2)}',
      '.opso-counter-cliente{color:#0d8530;font-weight:700}',
      '.opso-counter-prospect{color:var(--muted);font-weight:600}',
      // ── Barre RDV collante du pilier : posée au-dessus du bas de l'écran (décalage de 64 px conservé) ──
      // (02/10/2026 : la barre « fiche globale » #v2-cartbar n'existe plus ; seule reste celle-ci.) Lumière du pilier sur le badge.
      // 02/10/2026 — #v2-root garde un transform (animation d'entrée) : une barre « fixed » placée dedans reste au bas de la PAGE, hors de l'écran.
      // « sticky » la fait coller au bas de l'écran ; c'était la barre globale (retirée) qui était vue jusque-là.
      '#ph-cartbar{position:sticky;bottom:calc(64px + env(safe-area-inset-bottom))}',
      '#ph-cartbar .v2-cartbar-badge{background:var(--accent,var(--ip-blue))}',
      '#ph-cartbar .v2-cartbar-go:active{transform:scale(.97)}',
      // ── Lumière du pilier Opportunités : liseré 3px contextuel (grammaire d\'appartenance) ──
      '.ph-detail .v2-card{position:relative}',
      // Hero = 1er .v2-card direct, qu\'il soit le 1er enfant (fiche pharma) ou précédé du bouton retour (fiche groupement).
      '.ph-detail>.v2-card:first-child::before,.ph-detail>.v2-back:first-child+.v2-card::before{content:"";position:absolute;left:0;top:0;bottom:0;width:3px;border-radius:3px 0 0 3px;background:var(--accent,var(--ip-blue));opacity:.9}',
      // ── Rangée d\'actions natives (appeler / e-mail / itinéraire) ──
      '.ph-contact-row{display:flex;gap:var(--gap-tight);flex-wrap:wrap;padding:var(--sp-3) var(--sp-6)}',
      '.ph-act-link{flex:1;min-width:120px;min-height:var(--tap-min);justify-content:center;gap:8px;font-weight:700;text-decoration:none}',
      '.ph-act-link svg{flex-shrink:0}',
      '.ph-act-link:active{transform:scale(.97)}',
      '@media(max-width:560px){.ph-act-link{min-width:0;padding-left:10px;padding-right:10px}}',
      // ── Sections repliables (toggle) : étend le composant partagé .v2-section-head ──
      '.v2-section-head.ph-sh-toggle{cursor:pointer;user-select:none;align-items:center}',
      '.v2-section-head.ph-sh-toggle:hover .v2-sh-t{color:var(--accent,var(--ip-blue))}',
      '.v2-section-chev{display:inline-flex;color:var(--muted-2);flex-shrink:0;transition:transform .25s var(--ease)}',
      '.v2-section-chev.open{transform:rotate(90deg)}',
      // ── Étend la hit-area du bouton + à 44px sous 640px (glyphe inchangé) ──
      '.opp-add{position:relative}',
      '.opp-add:active{transform:scale(.97)}',
      '@media(max-width:640px){.opp-add::before{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:var(--tap-min);height:var(--tap-min)}}',
      // ── Mobile terrain : toggles réseau/groupement empilés (fini le débordement latéral du libellé long) ──
      '@media(max-width:640px){.net-scope{flex-direction:column}.net-scope-b{white-space:normal;text-align:left;min-width:0;justify-content:flex-start}}',
      // ── Table audit/rotations : 1re colonne (produit) collante pendant le scroll horizontal, comme la table Opportunités ──
      '@media(max-width:640px){.phf-tbl th:first-child,.phf-tbl td:first-child{position:sticky;left:0;z-index:1;background:var(--card)}.phf-tbl thead th:first-child{background:var(--card-2)}.phf-tbl tbody tr:hover td:first-child{background:var(--surf-sunken)}}',
      // ── Boutons d\'action denses (coche/retirer) : zone tactile élargie à 44px sans changer le visuel ──
      '@media(max-width:640px){.phf-check,.ph-rmprod,.pl-rm{position:relative}.phf-check::before,.ph-rmprod::before,.pl-rm::before{content:"";position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);width:var(--tap-min,44px);height:var(--tap-min,44px)}}',
      // ── Table opportunités : sous mobile, replier OPS/CPR/HP, épingler produit + action ──
      // Ciblé .ph-opp-tbl uniquement (n\'affecte pas la table groupements à 7 colonnes data).
      '@media(max-width:640px){' +
        '.ph-opp-tbl .v2-table th:nth-child(6),.ph-opp-tbl .v2-table td:nth-child(6),' +
        '.ph-opp-tbl .v2-table th:nth-child(7),.ph-opp-tbl .v2-table td:nth-child(7),' +
        '.ph-opp-tbl .v2-table th:nth-child(8),.ph-opp-tbl .v2-table td:nth-child(8){display:none}' +
        '.ph-opp-tbl .v2-table th:nth-child(2),.ph-opp-tbl .v2-table td:nth-child(2){position:sticky;left:34px;z-index:1;background:var(--card)}' +
        '.ph-opp-tbl .v2-table thead th:nth-child(2){background:var(--card-2)}' +
        '.ph-opp-tbl .v2-table th:last-child,.ph-opp-tbl .v2-table td:last-child{position:sticky;right:0;z-index:1;background:var(--card);box-shadow:-6px 0 8px -6px rgba(16,19,28,.14)}' +
        '.ph-opp-tbl .v2-table thead th:last-child{background:var(--card-2)}' +
      '}'
    ].join('\n');
    document.head.appendChild(st);
  }
})();
