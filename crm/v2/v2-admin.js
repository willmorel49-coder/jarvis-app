/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Admin (V2.admin) — 30/11/2026

   Will : un écran pour voir son équipe, ouvrir ou fermer les accès d'un clic et lire la santé de l'app,
   visible de son seul compte. Maquette choisie : v1 « Les trois portes ».

   · Accès : RPC jarvis_acces_admin(), vrai pour le seul compte de Will (règle écrite côté serveur,
     ~/JARVIS/SQL REGLES ACCES/droits-en-base-2026-11-30.sql, hors dépôt). La ligne du menu du compte n'est
     posée que si la base répond oui ; l'état (jarvis_admin_etat) n'est demandé qu'APRÈS ce oui. Sans le droit :
     « Écran réservé. » et rien d'autre.
   · Écrire un accès = jarvis_admin_droit(p_email, p_droit, p_accorde) : la base refuse tout autre compte et note
     chaque clic dans jarvis_droits_journal.
   · ⚠️ LE DÉPÔT EST PUBLIC : ce fichier ne contient AUCUNE adresse ni aucun nom de personne. Il affiche ce que
     renvoie la base et ce que dit l'API publique de GitHub. Le compte d'essai se reconnaît au début de son adresse.
   · Clair (l'aube), un seul accent : le bleu #0050E6. Aucun effet interdit sous Safari ; dégradés à fins opaques
     (un radial qui finit sur un blanc transparent fait des points jaunes sous WebKit).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  var doc = document;
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return '&#' + c.charCodeAt(0) + ';'; }); };
  var ICO = function (n, s, w) { return V2.ICO ? V2.ICO(n, s, w) : (window.ICO ? window.ICO(n, s, w) : ''); };

  // ── Réglages ──────────────────────────────────────────────────────
  var SEAU = 'donnees-protegees', ETAT_GH = 'etat-github.json', RELEVE_MAX_MS = 2 * 3600 * 1000;
  var GH_CACHE_MS = 5 * 60 * 1000, GH_DELAI_MS = 9000, RELIRE_MS = 2 * 60 * 1000;
  // Seuils de La santé, validés par Will le 30/11/2026 : au-delà, la ligne passe « À regarder ».
  // Offilog : le robot dépose le LUNDI vers 7 h, une fois par semaine → 8 j (alerte le mardi si le lundi a sauté).
  var SEUIL = { ventes: 10, offilog: 8, infos: 2, brief: 3, erreurs: 10 };
  var ESSAI = 'claude-test@';
  var ACCES = [
    { k: 'voit_tous', nom: 'Ventes de tous les commerciaux', court: 'Ventes de tous' },
    { k: 'opso', nom: 'OPSO Santé', court: 'OPSO Santé' },
    { k: 'plan_opso', nom: 'Plan OPSO 2027', court: 'Plan OPSO 2027' },
    { k: 'essentiels', nom: 'Essentiels Pharma', court: 'Essentiels Pharma' },
    { k: 'aporega', nom: 'Aporega', court: 'Aporega' },
    { k: 'contacts_groupement', nom: 'Suivi des groupements', court: 'Groupements' },
    { k: 'factures_ops', nom: 'Factures OPS', court: 'Factures OPS' },
    { k: 'marge_produits', nom: 'Marge par produit', court: 'Marge par produit' },
    { k: 'tournees', nom: 'Tournées sur l’accueil', court: 'Tournées (accueil)' },
    { k: 'tournees_cpr', nom: 'Tournées sur CPR', court: 'Tournées CPR' },
    { k: 'connexions', nom: 'Prospection et diaporama', court: 'Prospection' },
    { k: 'etonnement', nom: 'Rapport d’étonnement', court: 'Étonnement' }
  ];
  var ECRANS = {
    home: 'Accueil', pharma: 'Fiche officine', offilog: 'Offilog', pilotage: 'Pilotage', produits: 'Produits', infos: 'Infos du matin',
    opsobord: 'OPSO · tableau de bord', opsopharmacies: 'OPSO · pharmacies', opsoachats: 'OPSO · achats', marketing: 'Marketing',
    todo: 'To do', carte: 'La carte', doccom: 'Documents', tournees: 'Tournées', concurrents: 'Concurrents'
  };
  var PORTES = [
    { k: 'equipe', nom: 'L’équipe', ico: 'user' },
    { k: 'acces', nom: 'Les accès', ico: 'lock' },
    { k: 'sante', nom: 'La santé', ico: 'check' }
  ];
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];

  // ── État ──────────────────────────────────────────────────────────
  var acces = null, accesP = null, accesEchec = false;
  var etat = null, etatT = 0, etatErreur = false, enCours = false;
  var gh = null, ghMem = null, ghEnCours = false;
  var racine = null, ecouteurs = false, ouvert = null, accSel = 1, occupe = false;
  var toast = null, toastT = 0, toastUndo = null;

  function sb() { return (V2.sb && V2.sb()) || null; }
  function moi() { return (V2.user && V2.user.id) || null; }
  function enRoute() { return !!(V2.route && V2.route.name === 'admin'); }
  function calme() { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) { return false; } }

  // ── Accès : c'est la base qui répond, pas une liste écrite ici ────
  function verifier() {
    if (acces !== null) return Promise.resolve(acces);
    if (accesP) return accesP;
    var c = sb();
    if (!c || !moi()) return Promise.resolve(false);
    accesP = c.rpc('jarvis_acces_admin').then(function (r) {
      accesP = null;
      if (r && !r.error) { acces = (r.data === true); return acces; }
      return false;                   // échec de lecture : on redemandera, on ne conclut rien
    }).catch(function () { accesP = null; return false; });
    return accesP;
  }

  // ── Petits outils ─────────────────────────────────────────────────
  function p2(n) { return (n < 10 ? '0' : '') + n; }
  function pl(n, un, plusieurs) { return n + ' ' + (n > 1 ? plusieurs : un); }
  function jourDe(d) { return d.getFullYear() * 10000 + d.getMonth() * 100 + d.getDate(); }
  function dateOk(v) { var d = v ? new Date(v) : null; return d && !isNaN(d.getTime()) ? d : null; }
  function joursDepuis(v) { var d = dateOk(v); return d ? (Date.now() - d.getTime()) / 86400000 : Infinity; }
  function ilYa(v) {
    var d = dateOk(v); if (!d) return '';
    var s = Math.round((Date.now() - d.getTime()) / 1000);
    if (s < 90) return 'à l’instant';
    var m = Math.round(s / 60); if (m < 60) return 'il y a ' + m + ' min';
    var h = Math.round(m / 60); if (h < 36) return 'il y a ' + h + ' h';
    return 'il y a ' + Math.round(h / 24) + ' jours';
  }
  function court(v) { var d = dateOk(v); return d ? d.getDate() + ' ' + MOIS_C[d.getMonth()] : ''; }
  function nomEcran(e) { return ECRANS[e] || String(e || ''); }
  function initiales(nom) {
    var m = String(nom || '').trim().split(/[\s-]+/).filter(Boolean);
    return ((m[0] || '?').charAt(0) + (m.length > 1 ? m[m.length - 1].charAt(0) : '')).toUpperCase();
  }

  // ── Personnes ─────────────────────────────────────────────────────
  function estEssai(p) { return String(p.email || '').indexOf(ESSAI) === 0; }
  function personnes() { return ((etat && etat.personnes) || []).filter(function (p) { return !estEssai(p); }); }
  function essais() { return ((etat && etat.personnes) || []).filter(estEssai); }
  function niveau(p) {
    var d = dateOk(p.dernier_passage); if (!d) return 0;
    if (jourDe(d) === jourDe(new Date())) return 3;
    var j = joursDepuis(p.dernier_passage);
    return j <= 7 ? 2 : (j <= 30 ? 1 : 0);
  }
  function libelle(p) {
    if (p.role === 'opso') return 'Espace OPSO';
    var c = String(p.commercial || '').trim();
    return c ? 'Secteur ' + c.split('+')[0].trim() : 'Accès complet';
  }
  function passage(p) {
    var d = dateOk(p.dernier_passage); if (!d) return 'Jamais venu';
    var h = p2(d.getHours()) + ' h ' + p2(d.getMinutes()), auj = new Date(), hier = new Date(auj.getTime() - 86400000);
    if (jourDe(d) === jourDe(auj)) return 'Aujourd’hui à ' + h;
    if (jourDe(d) === jourDe(hier)) return 'Hier à ' + h;
    return 'Il y a ' + Math.max(2, Math.round(joursDepuis(p.dernier_passage))) + ' jours';
  }
  function parRecence(a, b) { return joursDepuis(a.dernier_passage) - joursDepuis(b.dernier_passage) || String(a.nom).localeCompare(String(b.nom), 'fr'); }
  // valeur d'un accès : true / false, ou 'toujours' / null (sans objet) pour « Ventes de tous »
  function a(p, k) {
    if (k === 'voit_tous') {
      if (p.role === 'opso') return null;
      if (!String(p.commercial || '').trim()) return 'toujours';
      return !!p.voit_tous;
    }
    return (p.droits || []).indexOf(k) >= 0;
  }
  function nAcces(k) { return personnes().filter(function (p) { var v = a(p, k); return v === true || v === 'toujours'; }).length; }

  // ── Contrôles GitHub : relevés par le Mac (robot ~/etat-github, 03/12/2026) ──
  // Le dépôt devient privé : l'API publique de GitHub ne répond plus. Le Mac dépose etat-github.json dans le seau fermé
  // toutes les 30 min ; lu ici à chaque ouverture (jamais rangé sur l'appareil). Relevé trop vieux = « Illisible », jamais vert.
  // Infos et brief du matin : leur date de fabrication, lue dans le fichier publié lui-même.
  function lireJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('http'); return r.json(); });
  }
  function releve() {
    var c = sb();
    if (!c || !c.storage) return Promise.resolve(undefined);
    return c.storage.from(SEAU).download(ETAT_GH).then(function (r) {
      if (!r || r.error || !r.data) throw new Error('seau');
      return r.data.text();
    }).then(function (t) { return JSON.parse(t); }).catch(function () { return undefined; });
  }
  function run(rel, cle) {
    if (!rel) return undefined;
    if (!(Date.now() - new Date(rel.releve_a).getTime() < RELEVE_MAX_MS)) return { vieux: rel.releve_a };
    return rel[cle] ? { conclusion: rel[cle].conclusion, quand: rel[cle].quand } : null;
  }
  function fabrique(fichier, champ) {
    return lireJson(fichier + '?t=' + Date.now()).then(function (j) { return (j && j[champ]) || null; }).catch(function () { return undefined; });
  }
  function ghLire() {
    var t = Date.now();
    if (ghMem && t - ghMem.t < GH_CACHE_MS) return Promise.resolve(ghMem.d);
    try {
      var s = JSON.parse(sessionStorage.getItem('adm-gh') || 'null');
      if (s && s.d && t - s.t < GH_CACHE_MS) { ghMem = s; return Promise.resolve(s.d); }
    } catch (e) {}
    var lecture = Promise.all([releve(), fabrique('infos-jour.json', 'generated_at'), fabrique('brief-jour.json', 'genere')])
      .then(function (r) { return { ci: run(r[0], 'ci'), rdv: run(r[0], 'rdv'), infos: r[1], brief: r[2] }; });
    var delai = new Promise(function (ok) { setTimeout(function () { ok({}); }, GH_DELAI_MS); });
    return Promise.race([lecture, delai]).then(function (d) {
      var complet = d && d.ci !== undefined && d.rdv !== undefined && d.infos !== undefined && d.brief !== undefined;
      if (complet) { ghMem = { t: Date.now(), d: d }; try { sessionStorage.setItem('adm-gh', JSON.stringify(ghMem)); } catch (e) {} }
      return d || {};
    });
  }

  // ── Lecture de la base ────────────────────────────────────────────
  function charger() {
    if (enCours) return;
    enCours = true; etatErreur = false;
    var c = sb();
    if (!c) { enCours = false; etatErreur = true; if (enRoute()) V2.render(); return; }
    c.rpc('jarvis_admin_etat').then(function (r) {
      if (r && !r.error && r.data) { etat = r.data; etatT = Date.now(); } else etatErreur = true;
    }).catch(function () { etatErreur = true; }).then(function () {
      enCours = false;
      if (enRoute()) V2.render();
    });
  }
  function chargerGh() {
    if (ghEnCours) return;
    ghEnCours = true;
    ghLire().then(function (d) { gh = d || {}; ghEnCours = false; majSante(); });
  }

  // ── La santé : lignes réelles ─────────────────────────────────────
  // état : ok · alerte · illisible (lecture ratée, jamais comptée comme alerte) · lecture (en cours)
  function ligneFraiche(nom, v, seuil, quoi) {
    if (v === undefined) return { nom: nom, etat: gh ? 'illisible' : 'lecture', det: gh ? 'La lecture n’a pas abouti.' : 'Lecture…' };
    var d = dateOk(v);
    if (!d) return { nom: nom, etat: 'illisible', det: 'Aucune date lue.' };
    var j = joursDepuis(v);
    return { nom: nom, etat: j > seuil ? 'alerte' : 'ok', det: quoi + ' ' + ilYa(v) + ' (' + court(v) + ')' + (j > seuil ? ', au-delà de ' + pl(seuil, 'jour', 'jours') : '') + '.' };
  }
  function ligneRun(nom, r) {
    if (r === undefined) return { nom: nom, etat: gh ? 'illisible' : 'lecture', det: gh ? 'La lecture n’a pas abouti.' : 'Lecture…' };
    if (!r) return { nom: nom, etat: 'illisible', det: 'Aucun passage lu.' };
    if (r.vieux) return { nom: nom, etat: 'illisible', det: 'Dernier relevé du Mac ' + ilYa(r.vieux) + ' : Mac éteint ou endormi.' };
    var rouge = r.conclusion === 'failure' || r.conclusion === 'timed_out';
    var mot = r.conclusion === 'success' ? 'Vert' : (rouge ? 'Rouge' : (r.conclusion === 'cancelled' ? 'Arrêté' : 'Passé'));
    return { nom: nom, etat: rouge ? 'alerte' : 'ok', det: mot + ', dernier passage ' + ilYa(r.quand) + '.' };
  }
  function lignesSante() {
    var dn = (etat && etat.donnees) || {}, er = etat && etat.erreurs, g = gh || {};
    var l = [
      ligneFraiche('Robot des stats', dn.ventes === undefined ? null : dn.ventes, SEUIL.ventes, 'Ventes déposées'),
      ligneFraiche('Prix Offilog', dn.offilog === undefined ? null : dn.offilog, SEUIL.offilog, 'Prix déposés'),
      ligneFraiche('Veille du matin', g.infos, SEUIL.infos, 'Infos publiées'),
      ligneFraiche('Brief du matin', g.brief, SEUIL.brief, 'Brief publié'),
      ligneRun('Contrôle avant mise en ligne', g.ci),
      ligneRun('Gardien des rendez-vous', g.rdv)
    ];
    if (er && typeof er.n7 === 'number') {
      var top = (er.par_ecran || [])[0];
      l.push({ nom: 'Erreurs de l’app', etat: er.n7 >= SEUIL.erreurs ? 'alerte' : 'ok',
        det: pl(er.n7, 'erreur', 'erreurs') + ' sur 7 jours' + (top && er.n7 ? ', surtout ' + nomEcran(top[0]) + ' (' + top[1] + ')' : '') + '.' });
    } else l.push({ nom: 'Erreurs de l’app', etat: 'illisible', det: 'La lecture n’a pas abouti.' });
    return l;
  }
  function compteSante(l) {
    var c = { ok: 0, alerte: 0, illisible: 0, lecture: 0 };
    l.forEach(function (s) { c[s.etat]++; });
    return c;
  }
  function phraseSante(c) {
    if (c.alerte) return pl(c.alerte, 'point à regarder', 'points à regarder') + ', ' + c.ok + ' en ordre';
    if (c.lecture) return 'Lecture des contrôles…';
    if (c.illisible) return c.ok + ' en ordre, ' + pl(c.illisible, 'illisible', 'illisibles');
    return 'Tout est en ordre';
  }
  var ETATS = { ok: 'En ordre', alerte: 'À regarder', illisible: 'Illisible', lecture: 'Lecture…' };
  function pastilleEtat(s) { return '<span class="adm-etat ' + s.etat + '">' + ETATS[s.etat] + '</span>'; }

  // ── Pièces ────────────────────────────────────────────────────────
  function av(p, cls) {
    var n = niveau(p);
    return '<span class="adm-av' + (n === 0 ? ' ab' : '') + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + esc(initiales(p.nom)) + '</span>';
  }
  function sw(p, k) {
    var v = a(p, k), x = ACCES.filter(function (y) { return y.k === k; })[0];
    if (v === 'toujours') return '<span class="adm-txt">Toujours</span>';
    if (v === null) return '<span class="adm-txt">Sans objet</span>';
    return '<button type="button" class="adm-sw" role="switch" aria-checked="' + v + '" data-adm-sw="' + esc(k) + '" data-adm-p="' + esc(p.id) + '" aria-label="' + esc(x.nom + ' pour ' + p.nom) + '"><i></i></button>';
  }

  // ── Portes ────────────────────────────────────────────────────────
  function cette() { return personnes().filter(function (p) { return niveau(p) >= 2; }).length; }
  function absents() { return personnes().filter(function (p) { return niveau(p) === 0; }).length; }
  function phraseEquipe() { return pl(cette(), 'personne', 'personnes') + ' cette semaine, ' + absents() + ' ' + (absents() > 1 ? 'ne viennent plus' : 'ne vient plus'); }
  function figEquipe() {
    return '<div class="adm-pas">' + personnes().slice().sort(parRecence).map(function (p, k) {
      var n = niveau(p);
      return '<span class="adm-av adm-pa' + (n === 3 ? ' live' : '') + (n === 0 ? ' n0' : '') + '" style="--k:' + (k % 8) + '" aria-hidden="true">' + esc(initiales(p.nom)) + '</span>';
    }).join('') + '</div>';
  }
  function figAcces() {
    return '<div class="adm-ms-g" aria-hidden="true">' + ACCES.map(function (x) {
      return '<span class="adm-ms"><span>' + esc(x.court) + '</span><em data-adm-n="' + x.k + '">' + nAcces(x.k) + '</em></span>';
    }).join('') + '</div>';
  }
  function figSante(l, c) {
    var pts = l.map(function (s) { return '<span class="adm-vd ' + s.etat + '"></span>'; }).join('');
    return '<div class="adm-pouls" role="img" aria-label="' + c.ok + ' contrôles en ordre sur ' + l.length + '"><svg viewBox="0 0 300 80" preserveAspectRatio="none" aria-hidden="true"><path class="adm-ecg" d="M0 34 H60 L70 34 L78 8 L88 58 L96 34 H150 L160 34 L168 14 L178 52 L186 34 H240 L250 34 L258 10 L268 56 L276 34 H300"/></svg><div class="adm-pts">' + pts + '</div></div>';
  }
  function porte(k) {
    var titre, fig;
    if (k === 'equipe') { titre = phraseEquipe(); fig = figEquipe(); }
    else if (k === 'acces') { titre = ACCES.length + ' accès, modifiables d’un clic'; fig = figAcces(); }
    else { var l = lignesSante(), c = compteSante(l); titre = phraseSante(c); fig = figSante(l, c); }
    return '<h2 class="adm-h2">' + esc(titre) + '</h2><div class="adm-fig">' + fig + '</div>';
  }
  function portes() {
    return PORTES.map(function (x, i) {
      return '<button type="button" class="adm-card adm-lite adm-in adm-door" data-adm-porte="' + x.k + '" style="--i:' + i + '"><span class="adm-dn">' + ICO(x.ico, 20, 1.8) + x.nom + '</span><span class="adm-dc" data-adm-dc="' + x.k + '">' + porte(x.k) + '</span><span class="adm-go">Ouvrir<b aria-hidden="true">' + ICO('chev', 18, 2) + '</b></span></button>';
    }).join('');
  }
  function venus() {
    var l = personnes().filter(function (p) { return niveau(p) === 3; }).sort(parRecence);
    var h = '<section class="adm-card adm-in adm-venus" style="--i:3"><h2 class="adm-h3">Venus aujourd’hui' + (l.length ? ' <span class="adm-mute">· ' + l.length + '</span>' : '') + '</h2>';
    if (!l.length) return h + '<p class="adm-sub">Personne n’est encore venu aujourd’hui.</p></section>';
    return h + '<div class="adm-vl">' + l.map(function (p) {
      return '<span class="adm-vp">' + av(p, 's') + '<span><b>' + esc(p.nom) + '</b><span class="adm-mute">' + esc(passage(p).replace('Aujourd’hui à ', '')) + '</span></span></span>';
    }).join('') + '</div></section>';
  }

  // ── Panneaux ──────────────────────────────────────────────────────
  function cEquipe() {
    return '<div class="adm-ph"><div><h2 class="adm-h2">L’équipe</h2><p class="adm-sub">' + esc(phraseEquipe()) + '.</p></div></div><div class="adm-eq">' +
      personnes().slice().sort(parRecence).map(function (p, i) {
        var n = niveau(p), e = (p.ecrans_30j || []).slice(0, 3).map(function (x) { return nomEcran(x[0]); }).join(' · ');
        return '<div class="adm-pc adm-in" style="--i:' + Math.min(i, 8) + '">' + av(p) + '<b>' + esc(p.nom) + ' <span class="adm-mute">· ' + esc(libelle(p)) + '</span></b>' +
          '<span class="adm-qui"><span class="adm-fr n' + n + '" aria-hidden="true"></span>' + esc(passage(p)) + (n === 0 ? ' — ne vient plus' : '') + (p.bloque ? ' · compte bloqué' : '') + '</span>' +
          '<span class="e">' + esc(pl(p.passages_30j || 0, 'ouverture', 'ouvertures') + ' sur 30 jours' + (e ? ' · ' + e : '')) + '</span></div>';
      }).join('') + '</div>';
  }
  function cAcces() {
    var tot = personnes().length;
    return '<div class="adm-ph"><div><h2 class="adm-h2">Les accès</h2><p class="adm-sub">Choisis un accès, puis ouvre ou ferme-le personne par personne.</p></div></div><div class="adm-ac"><div class="adm-al" role="tablist" aria-label="Accès">' +
      ACCES.map(function (x, i) { return '<button type="button" class="adm-ai" role="tab" aria-selected="' + (i === accSel) + '" data-adm-ac="' + i + '"><b>' + esc(x.nom) + '</b><span data-adm-n="' + x.k + '" data-adm-tot="' + tot + '">' + nAcces(x.k) + '/' + tot + '</span></button>'; }).join('') +
      '</div><div class="adm-ar adm-in">' + lignesAcces() + '</div></div>';
  }
  function ligneAcces(p, k, note) {
    return '<div class="adm-aw">' + av(p) + '<span><b>' + esc(p.nom) + '</b><span class="r">' + esc(note || (libelle(p) + (niveau(p) === 0 ? ' · ne vient plus' : ''))) + '</span></span>' + sw(p, k) + '</div>';
  }
  function lignesAcces() {
    var k = ACCES[accSel].k;
    return personnes().slice().sort(parRecence).map(function (p) { return ligneAcces(p, k); }).join('') +
      essais().map(function (p) { return ligneAcces(p, k, 'Compte d’essai, non compté'); }).join('');
  }
  function cSante() {
    var l = lignesSante(), c = compteSante(l), o = { alerte: 0, ok: 1, lecture: 2, illisible: 3 };
    l.sort(function (x, y) { return o[x.etat] - o[y.etat]; });
    return '<div class="adm-ph"><div><h2 class="adm-h2">' + esc(phraseSante(c)) + '</h2><p class="adm-sub">Les robots, les données et les contrôles automatiques.</p></div></div><div class="adm-sl">' +
      l.map(function (s, i) { return '<div class="adm-sr adm-in" style="--i:' + i + '"><span class="adm-vd ' + s.etat + '"></span><b class="n">' + esc(s.nom) + '</b><span class="d">' + esc(s.det) + '</span>' + pastilleEtat(s) + '</div>'; }).join('') + '</div>';
  }
  var CONT = { equipe: cEquipe, acces: cAcces, sante: cSante };

  // ── Écrans ────────────────────────────────────────────────────────
  function top() { return (V2.topbar ? V2.topbar({ back: true, nom: 'Admin' }) : ''); }
  function tete() { return '<header class="aube-tete"><h1 class="v2-page-title">Admin</h1><p class="v2-page-sub">Ton équipe, ses accès et la santé de l’app, réservés à ton compte.</p></header>'; }
  function message(root, titre, texte, bouton) {
    css();
    root.innerHTML = top() + '<main class="v2-wrap adm-wrap"><div class="adm adm-msg">' + '<span class="adm-lock">' + ICO('lock', 26, 1.8) + '</span><h1 class="adm-h2">' + esc(titre) + '</h1>' + (texte ? '<p class="adm-sub">' + esc(texte) + '</p>' : '') + (bouton || '') + '</div></main>';
  }
  function chargement(root) { css(); root.innerHTML = top() + '<div class="v2-loading"><div class="v2-spinner"></div><div>Chargement…</div></div>'; }
  function dessiner(root) {
    ouvert = null; occupe = false;
    root.innerHTML = top() + '<main class="v2-wrap adm-wrap">' + tete() + '<div class="adm" id="adm-stage"><div class="adm-tabs" role="tablist" aria-label="Parties de l’écran">' +
      PORTES.map(function (x) { return '<button type="button" class="adm-tab" role="tab" data-adm-tab="' + x.k + '" aria-selected="false">' + ICO(x.ico, 18, 1.8) + x.nom + '</button>'; }).join('') +
      '<button type="button" class="adm-btn adm-fermer" data-adm-act="fermer">Fermer</button></div>' +
      '<div class="adm-doors">' + portes() + '</div>' + venus() +
      '<section class="adm-card adm-panel" id="adm-panel" tabindex="-1" aria-live="polite"></section></div></main>';
    racine = root;
  }
  // La santé arrive en deux temps (base, puis GitHub) : on remet à jour la porte et le panneau sans tout redessiner.
  function majSante() {
    if (!enRoute()) return;
    var d = doc.querySelector('[data-adm-dc="sante"]'); if (d) d.innerHTML = porte('sante');
    if (ouvert === 'sante') { var pa = doc.getElementById('adm-panel'); if (pa) pa.innerHTML = cSante(); }
  }
  function majCompteurs() {
    ACCES.forEach(function (x) {
      var n = nAcces(x.k);
      [].forEach.call(doc.querySelectorAll('[data-adm-n="' + x.k + '"]'), function (e) {
        e.textContent = e.hasAttribute('data-adm-tot') ? n + '/' + e.getAttribute('data-adm-tot') : String(n);
      });
    });
  }

  // ── Ouvrir / fermer une porte : le panneau naît de la porte cliquée ──
  function marquer(k) { [].forEach.call(doc.querySelectorAll('.adm-tab'), function (t) { t.setAttribute('aria-selected', String(t.getAttribute('data-adm-tab') === k)); }); }
  function etager() { [].forEach.call(doc.querySelectorAll('#adm-panel .adm-in'), function (e, i) { e.style.setProperty('--i', Math.min(i, 8)); }); }
  function ouvrir(k, porteEl) {
    if (occupe) return;
    var st = doc.getElementById('adm-stage'), pa = doc.getElementById('adm-panel'); if (!st || !pa) return;
    var dr = porteEl ? porteEl.getBoundingClientRect() : null;
    ouvert = k; pa.innerHTML = CONT[k](); marquer(k); st.classList.add('open');
    var pr = pa.getBoundingClientRect();
    pa.style.transformOrigin = dr ? Math.round(dr.left + dr.width / 2 - pr.left) + 'px ' + Math.round(dr.top + dr.height / 2 - pr.top) + 'px' : '50% 0';
    if (!calme()) {
      pa.style.transition = 'none'; pa.style.transform = 'scale(.28)'; pa.style.opacity = '0'; void pa.offsetWidth;
      pa.style.transition = 'transform .65s cubic-bezier(.32,.72,0,1), opacity .35s ease-out'; pa.style.transform = 'none'; pa.style.opacity = '1';
    }
    etager();
    try { pa.focus({ preventScroll: true }); } catch (e) {}
    try { window.scrollTo({ top: 0, behavior: calme() ? 'auto' : 'smooth' }); } catch (e) { window.scrollTo(0, 0); }
  }
  function fermer() {
    if (!ouvert || occupe) return;
    var k = ouvert, st = doc.getElementById('adm-stage'), pa = doc.getElementById('adm-panel'); if (!st || !pa) return;
    function fin() {
      pa.style.transition = 'none'; pa.style.transform = ''; pa.style.opacity = ''; st.classList.remove('open'); ouvert = null; occupe = false;
      var d = doc.querySelector('.adm-door[data-adm-porte="' + k + '"]');
      if (d) { d.querySelector('[data-adm-dc]').innerHTML = porte(k); d.classList.remove('back'); void d.offsetWidth; d.classList.add('back'); try { d.focus({ preventScroll: true }); } catch (e) {} }
    }
    if (calme()) { fin(); return; }
    occupe = true; pa.style.transition = 'transform .5s cubic-bezier(.32,.72,0,1), opacity .4s ease-in'; pa.style.transform = 'scale(.28)'; pa.style.opacity = '0';
    setTimeout(fin, 520);
  }
  function aller(k) {
    if (k === ouvert) return;
    ouvert = k; marquer(k); var pa = doc.getElementById('adm-panel'); if (pa) { pa.innerHTML = CONT[k](); etager(); }
  }

  // ── Interrupteur : on écrit dans la base, l'écran suit sa réponse ──
  function personne(id) { var l = (etat && etat.personnes) || []; for (var i = 0; i < l.length; i++) if (String(l[i].id) === String(id)) return l[i]; return null; }
  function poser(p, k, v) {
    if (k === 'voit_tous') p.voit_tous = v;
    else {
      var l = (p.droits || []).filter(function (x) { return x !== k; });
      if (v) l.push(k);
      p.droits = l;
    }
  }
  function synchro(p, k) {
    var v = a(p, k);
    [].forEach.call(doc.querySelectorAll('.adm-sw[data-adm-p="' + p.id + '"][data-adm-sw="' + k + '"]'), function (b) { b.setAttribute('aria-checked', String(v === true)); });
    majCompteurs();
  }
  function ecrire(p, k, v) {
    var c = sb();
    if (!c) return Promise.resolve(false);
    return c.rpc('jarvis_admin_droit', { p_email: p.email, p_droit: k, p_accorde: v })
      .then(function (r) { return !!(r && !r.error && r.data); })
      .catch(function () { return false; });
  }
  function basculer(b) {
    var p = personne(b.getAttribute('data-adm-p')), k = b.getAttribute('data-adm-sw');
    if (!p || !k || b.getAttribute('aria-busy') === 'true') return;
    var avant = a(p, k), v = !(avant === true), x = ACCES.filter(function (y) { return y.k === k; })[0];
    if (avant !== true && avant !== false) return;
    poser(p, k, v); synchro(p, k); b.setAttribute('aria-busy', 'true');
    ecrire(p, k, v).then(function (ok) {
      b.removeAttribute('aria-busy');
      if (!ok) {
        poser(p, k, avant); synchro(p, k);
        dire('Pas appliqué : la base n’a pas répondu. Rien n’a changé pour ' + p.nom + '.', null);
        return;
      }
      dire(x.nom + ' : ' + (v ? 'accordé' : 'retiré') + ' à ' + p.nom + ' — appliqué', function () {
        poser(p, k, avant); synchro(p, k);
        ecrire(p, k, avant).then(function (ok2) {
          if (ok2) { dire('Annulé — rien n’a changé pour ' + p.nom + '.', null); return; }
          poser(p, k, v); synchro(p, k);
          dire('Pas annulé : la base n’a pas répondu. Le changement reste appliqué pour ' + p.nom + '.', null);
        });
      });
    });
  }

  // ── Confirmation : posée sur <body> (position:fixed piégée dans #v2-root.mo-view-in) ──
  function dire(msg, undo) {
    if (!toast || !toast.parentNode) {
      toast = doc.createElement('div'); toast.className = 'adm-toast'; toast.setAttribute('role', 'status'); toast.setAttribute('aria-live', 'polite');
      doc.body.appendChild(toast);
    }
    toast.innerHTML = '<span class="adm-tt">' + esc(msg) + '</span>' + (undo ? '<button type="button">Annuler</button>' : '');
    toastUndo = undo;
    var b = toast.querySelector('button');
    if (b) b.onclick = function () { clearTimeout(toastT); toast.classList.remove('on'); var u = toastUndo; toastUndo = null; if (u) u(); };
    void toast.offsetWidth; toast.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function () { if (toast) toast.classList.remove('on'); toastUndo = null; }, 6500);
  }
  function cacherToast() { if (toast) { clearTimeout(toastT); toast.classList.remove('on'); toastUndo = null; } }

  function brancher() {
    if (ecouteurs) return; ecouteurs = true;
    doc.addEventListener('click', function (e) {
      if (!enRoute() || !e.target.closest) return;
      var t = e.target;
      var s = t.closest('.adm-sw[data-adm-sw]'); if (s) { basculer(s); return; }
      var d = t.closest('[data-adm-porte]'); if (d) { ouvrir(d.getAttribute('data-adm-porte'), d); return; }
      var g = t.closest('[data-adm-tab]'); if (g) { aller(g.getAttribute('data-adm-tab')); return; }
      var ai = t.closest('[data-adm-ac]');
      if (ai) { accSel = +ai.getAttribute('data-adm-ac'); var pa = doc.getElementById('adm-panel'); if (pa) pa.innerHTML = cAcces(); return; }
      var b = t.closest('[data-adm-act]'); if (!b) return;
      var act = b.getAttribute('data-adm-act');
      if (act === 'fermer') fermer();
      else if (act === 'reessayer') { accesEchec = false; etat = null; etatErreur = false; V2.render(); }
    });
    doc.addEventListener('keydown', function (e) { if (e.key === 'Escape' && enRoute() && ouvert) fermer(); });
    // lumière sous le pointeur sur les cartes
    doc.addEventListener('pointermove', function (e) {
      if (e.pointerType === 'touch' || !enRoute() || !e.target.closest) return;
      var c = e.target.closest('.adm-lite'); if (!c) return;
      var r = c.getBoundingClientRect(); c.style.setProperty('--mx', Math.round(e.clientX - r.left) + 'px'); c.style.setProperty('--my', Math.round(e.clientY - r.top) + 'px');
    }, { passive: true });
    window.addEventListener('hashchange', function () { if (!enRoute()) cacherToast(); });
  }

  V2.pages = V2.pages || {};
  V2.pages.admin = {
    needs: [],     // aucune donnée du catalogue : seul l'état de l'admin est lu, et seulement après le oui de la base
    render: function (root) {
      css(); racine = root; brancher();
      if (acces === null) {
        if (accesEchec) {
          message(root, 'Connexion impossible pour l’instant', 'L’écran n’a pas pu vérifier ton accès. Réessaie dans un instant.',
            '<button type="button" class="v2-btn v2-btn-primary" data-adm-act="reessayer">Réessayer</button>');
          return;
        }
        chargement(root);
        verifier().then(function () {
          if (acces === null) accesEchec = true;
          if (!enRoute()) return;
          V2.render();
        });
        return;
      }
      if (acces === false) { message(root, 'Écran réservé.', 'Cet écran n’est pas ouvert pour votre compte.'); return; }
      if (!etat || (Date.now() - etatT > RELIRE_MS && !enCours && !etatErreur)) {
        if (etatErreur && !enCours) {
          message(root, 'Lecture impossible pour l’instant', 'La base n’a pas répondu. Réessaie dans un instant.',
            '<button type="button" class="v2-btn v2-btn-primary" data-adm-act="reessayer">Réessayer</button>');
          return;
        }
        if (!etat) { chargement(root); charger(); return; }
        charger();          // relecture en arrière-plan : on dessine ce qu'on a, la réponse redessinera
      }
      dessiner(root);
      chargerGh();
    }
  };

  V2.admin = {
    acces: function () { return acces; }, verifier: verifier,
    // La ligne du menu du compte : posée seulement si la base dit oui.
    menu: function (m) {
      verifier().then(function (ok) {
        if (!ok || !m || !m.parentNode || m.querySelector('.adm-um')) return;
        var b = doc.createElement('button');
        b.type = 'button'; b.className = 'v2-um-item adm-um'; b.setAttribute('role', 'menuitem');
        b.innerHTML = ICO('user', 16, 2) + 'Admin';
        b.onclick = function () { if (m.parentNode && m.classList.contains('v2-usermenu')) m.parentNode.removeChild(m); V2.go('admin'); };
        var ref = m.querySelector('.sc-um') || m.querySelector('.ls-um') || m.querySelector('.mp-um');
        if (ref) { if (ref.nextSibling) ref.parentNode.insertBefore(b, ref.nextSibling); else ref.parentNode.appendChild(b); }
        else { var prem = m.querySelector('.v2-um-item'); if (prem) m.insertBefore(b, prem); else m.appendChild(b); }
      });
    }
  };

  // ── Habillage (maquette v1, préfixe adm-) : variables sur .adm, pas sur :root ──
  function css() {
    if (doc.getElementById('adm-css')) return;
    var s = doc.createElement('style'); s.id = 'adm-css';
    s.textContent = [
      '.adm,.adm-toast,.adm-um{--adm-bleu:#0050E6;--adm-bleu-d:#0034A0;--adm-fil:#DEE6F6;--adm-sel:#EAF1FF;--adm-ink:#1A2030;--adm-ink2:#3B4357;--adm-mute:#5B6478;--adm-ok:#0F7A52;--adm-ok-d:#1E9E6A;--adm-ok-bg:#E6F5EE;--adm-ko:#C7283D;--adm-ko-d:#E0556E;--adm-ko-bg:#FDECEF;--adm-gr:#5B6478;--adm-gr-d:#9AA6C2;--adm-gr-bg:#EEF1F8;--adm-ease:cubic-bezier(.32,.72,0,1)}',
      '.adm-um svg{color:var(--adm-bleu)}',
      '#v2-root .v2-wrap.adm-wrap{max-width:1232px;overflow-x:clip;padding-bottom:120px}',
      '#v2-root .adm-wrap .aube-tete .v2-page-sub{margin-bottom:0}',
      '.adm{color:var(--adm-ink)}',
      '.adm-card{position:relative;background-color:#fff;background-image:radial-gradient(120% 100% at 14% 0%,#FFFFFF 0%,#F9FBFE 55%,#F3F6FC 100%);border:1px solid var(--adm-fil);border-radius:20px;box-shadow:0 1px 0 #fff inset,0 1px 2px rgba(26,32,48,.06),0 22px 38px -28px rgba(0,52,160,.30);overflow:clip}',
      '.adm-lite::after{content:"";position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;border-radius:inherit;background-image:radial-gradient(260px circle at var(--mx,-999px) var(--my,-999px),rgba(0,80,230,.075),rgba(0,80,230,0) 70%)}',
      '.adm-h2{margin:0;font-size:22px;font-weight:800;letter-spacing:-.035em;line-height:1.1;color:var(--adm-ink)}',
      '.adm-h3{margin:0;font-size:16px;font-weight:700;letter-spacing:-.02em;color:var(--adm-ink)}',
      '.adm-sub{margin:0;font-size:14px;color:var(--adm-ink2);line-height:1.4}',
      '.adm-mute{font-size:13px;font-weight:600;color:var(--adm-mute)}',
      '.adm-txt{justify-self:end;font-size:13px;font-weight:700;color:var(--adm-mute);padding-right:6px}',
      '.adm-av{flex:none;width:40px;height:40px;border-radius:50%;display:grid;place-items:center;font-size:14px;font-weight:800;letter-spacing:-.01em;color:var(--adm-ink);background-color:#F0F5FF;background-image:linear-gradient(180deg,#FFFFFF 0%,#F0F5FF 46%,#D5E2FF 100%);box-shadow:0 0 0 1px #BDD0F8,0 1px 0 #fff inset,0 6px 12px -8px rgba(0,52,160,.4)}',
      '.adm-av.ab{background-image:linear-gradient(180deg,#FFFFFF 0%,#F6F8FC 100%);background-color:#F6F8FC;color:var(--adm-mute);box-shadow:0 0 0 1px #E3E9F5}',
      '.adm-av.s{width:34px;height:34px;font-size:13px}',
      '.adm-fr{flex:none;display:inline-block;width:10px;height:10px;border-radius:50%;background-color:#1E9E6A;box-shadow:0 0 0 3px #E6F5EE}',
      '.adm-fr.n2{background-color:#35C2D6;box-shadow:0 0 0 3px #E3F6F9}',
      '.adm-fr.n1{background-color:#9AA6C2;box-shadow:0 0 0 3px #EEF1F8}',
      '.adm-fr.n0{background-color:#fff;box-shadow:0 0 0 2px #C8D1E6 inset,0 0 0 3px #F3F5F9}',
      '.adm-qui{display:inline-flex;align-items:center;gap:8px;font-size:14px;color:var(--adm-ink2)}',
      '.adm-etat{display:inline-flex;align-items:center;gap:7px;min-height:28px;padding:0 11px 0 9px;border-radius:999px;font-size:13px;font-weight:700;white-space:nowrap}',
      '.adm-etat::before{content:"";width:8px;height:8px;border-radius:50%;background-color:currentColor}',
      '.adm-etat.ok{background-color:var(--adm-ok-bg);color:var(--adm-ok)}',
      '.adm-etat.alerte{background-color:var(--adm-ko-bg);color:var(--adm-ko)}',
      '.adm-etat.illisible,.adm-etat.lecture{background-color:var(--adm-gr-bg);color:var(--adm-gr)}',
      '.adm-vd{display:inline-block;width:12px;height:12px;border-radius:50%;flex:none}',
      '.adm-vd.ok{background-color:var(--adm-ok-d);box-shadow:0 0 0 4px var(--adm-ok-bg)}',
      '.adm-vd.alerte{background-color:var(--adm-ko-d);box-shadow:0 0 0 4px var(--adm-ko-bg)}',
      '.adm-vd.illisible,.adm-vd.lecture{background-color:var(--adm-gr-d);box-shadow:0 0 0 4px var(--adm-gr-bg)}',
      '.adm-sw{flex:none;justify-self:end;position:relative;display:inline-grid;place-items:center;width:52px;height:44px;border:0;background-color:transparent;cursor:pointer;-webkit-tap-highlight-color:transparent;border-radius:12px}',
      '.adm-sw i{position:relative;display:block;width:40px;height:24px;border-radius:999px;background-color:#D9E1F1;box-shadow:0 1px 2px rgba(26,32,48,.14) inset;transition:background-color .25s var(--adm-ease)}',
      '.adm-sw i::after{content:"";position:absolute;left:3px;top:3px;width:18px;height:18px;border-radius:50%;background-color:#fff;box-shadow:0 1px 3px rgba(26,32,48,.3),0 1px 0 #fff inset;transition:transform .3s var(--adm-ease)}',
      '.adm-sw[aria-checked="true"] i{background-color:var(--adm-bleu);box-shadow:0 1px 2px rgba(0,30,100,.35) inset}',
      '.adm-sw[aria-checked="true"] i::after{transform:translateX(16px)}',
      '.adm-sw:active i::after{transform:scaleX(1.18)}',
      '.adm-sw[aria-checked="true"]:active i::after{transform:translateX(14px) scaleX(1.18)}',
      '.adm-sw[aria-busy="true"]{cursor:progress}',
      '.adm-sw:focus-visible{outline:2px solid var(--adm-bleu);outline-offset:0}',
      '.adm-btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 18px;border-radius:14px;font:700 14px var(--font);cursor:pointer;color:var(--adm-ink);background-color:#F0F5FF;background-image:linear-gradient(180deg,#FFFFFF,#F0F5FF);border:1px solid #BDD0F8;box-shadow:0 1px 0 #fff inset,0 6px 14px -10px rgba(0,52,160,.5);transition:transform .25s var(--adm-ease),border-color .2s}',
      '.adm-btn:hover{border-color:var(--adm-bleu);transform:translateY(-1px)}',
      '.adm-btn:focus-visible{outline:2px solid var(--adm-bleu);outline-offset:2px}',
      '.adm-toast{position:fixed;left:50%;bottom:78px;z-index:900;display:flex;align-items:center;gap:6px;max-width:min(560px,calc(100vw - 24px));padding:4px 6px 4px 18px;border-radius:16px;font-size:14px;font-weight:600;color:#fff;background-color:#1A2030;background-image:radial-gradient(120% 140% at 10% 0%,#3A4766 0%,#1A2030 60%);box-shadow:0 1px 0 rgba(255,255,255,.18) inset,0 18px 36px -12px rgba(0,20,80,.55);transform:translate(-50%,24px) scale(.97);visibility:hidden;pointer-events:none;transition:transform .45s var(--adm-ease),visibility 0s .45s}',
      '.adm-toast.on{transform:translate(-50%,0) scale(1);visibility:visible;pointer-events:auto;transition:transform .45s var(--adm-ease)}',
      '.adm-toast .adm-tt{padding:10px 0;line-height:1.3}',
      '.adm-toast button{flex:none;min-height:44px;padding:0 14px;border:0;border-radius:12px;background-color:transparent;color:#BFD4FF;font:700 14px var(--font);cursor:pointer}',
      '.adm-toast button:hover{background-color:#2B3753;color:#fff}',
      '.adm-in{animation:adm-in .85s var(--adm-ease) backwards;animation-delay:calc(var(--i,0)*70ms + .1s)}',
      '@keyframes adm-in{from{opacity:0;transform:translateY(22px) scale(.985)}to{opacity:1;transform:none}}',
      '@keyframes adm-pouls{0%,100%{transform:scale(1)}50%{transform:scale(1.35)}}',
      // portes
      '.adm-doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px}',
      '.adm-door{display:flex;flex-direction:column;align-items:stretch;text-align:left;min-height:330px;padding:24px 26px 20px;cursor:pointer;font:inherit;color:inherit;transition:transform .45s var(--adm-ease),box-shadow .45s var(--adm-ease),border-color .2s;background-image:radial-gradient(90% 60% at 20% 0%,var(--adm-lueur,#EAF1FF) 0%,#F8FAFE 70%)}',
      '.adm-door[data-adm-porte="acces"]{--adm-lueur:#E4F6F9}',
      '.adm-door[data-adm-porte="sante"]{--adm-lueur:#E6F5EE}',
      '.adm-door:hover{transform:translateY(-5px);border-color:#BDD0F8;box-shadow:0 1px 0 #fff inset,0 2px 4px rgba(26,32,48,.06),0 34px 46px -26px rgba(0,52,160,.42)}',
      '.adm-door:focus-visible{outline:2px solid var(--adm-bleu);outline-offset:3px}',
      '.adm-door.back{animation:adm-retour .8s var(--adm-ease)}',
      '@keyframes adm-retour{0%{transform:scale(.94)}45%{transform:scale(1.025)}100%{transform:none}}',
      '.adm-dn{display:flex;align-items:center;gap:10px;font-size:16px;font-weight:700;letter-spacing:-.01em;color:var(--adm-ink2)}',
      '.adm-dn svg{color:var(--adm-bleu)}',
      '.adm-dc{flex:1;display:flex;flex-direction:column}',
      '.adm-door .adm-h2{margin-top:12px;font-size:24px;line-height:1.15}',
      '.adm-fig{flex:1;display:flex;align-items:center;margin:16px 0 10px}',
      '.adm-go{display:flex;align-items:center;justify-content:space-between;min-height:44px;font-size:14px;font-weight:700;color:var(--adm-bleu-d)}',
      '.adm-go b{display:grid;place-items:center;width:44px;height:44px;border-radius:50%;color:var(--adm-bleu);background-color:#F0F5FF;background-image:linear-gradient(180deg,#fff,#E3ECFF);box-shadow:0 0 0 1px #BDD0F8;transition:transform .3s var(--adm-ease)}',
      '.adm-door:hover .adm-go b{transform:translateX(4px)}',
      '.adm-pas{display:flex;flex-wrap:wrap;gap:8px;max-width:340px}',
      '.adm-pa{position:relative;width:36px;height:36px;font-size:13px}',
      '.adm-pa.live::after{content:"";position:absolute;left:-4px;top:-4px;right:-4px;bottom:-4px;border-radius:50%;border:2px solid #63B9FE;animation:adm-ring 3.2s ease-out infinite;animation-delay:calc(var(--k,0)*400ms)}',
      '@keyframes adm-ring{0%{transform:scale(.8)}70%,100%{transform:scale(1.2)}}',
      '.adm-pa.n0{background-image:none;background-color:#fff;box-shadow:0 0 0 1px #DCE3F2;color:#6B7590}',
      '.adm-ms-g{display:grid;grid-template-columns:1fr 1fr;gap:8px 22px;width:100%}',
      '.adm-ms{display:flex;align-items:center;gap:9px;min-width:0;font-size:13px;font-weight:600;color:var(--adm-ink2)}',
      '.adm-ms span{min-width:0;white-space:nowrap;overflow:clip;text-overflow:ellipsis}',
      '.adm-ms em{margin-left:auto;font-style:normal;font-weight:800;color:var(--adm-bleu-d)}',
      '.adm-pouls{position:relative;width:100%;height:96px}',
      '.adm-pouls svg{position:absolute;left:0;top:0;width:100%;height:100%}',
      '.adm-ecg{fill:none;stroke:#9CD9BD;stroke-width:2;stroke-linecap:round;stroke-linejoin:round;stroke-dasharray:420;animation:adm-ecg 3.6s linear infinite}',
      '@keyframes adm-ecg{from{stroke-dashoffset:420}to{stroke-dashoffset:-420}}',
      '.adm-pts{position:absolute;left:0;right:0;bottom:0;display:flex;justify-content:space-between;padding:0 4px}',
      '.adm-pts .adm-vd.alerte{animation:adm-pouls 1.6s ease-in-out infinite}',
      // venus aujourd'hui
      '.adm-venus{margin-top:18px;padding:18px 22px}',
      '.adm-venus .adm-sub{margin-top:6px}',
      '.adm-vl{display:flex;flex-wrap:wrap;gap:10px 22px;margin-top:12px}',
      '.adm-vp{display:inline-flex;align-items:center;gap:10px;min-width:0}',
      '.adm-vp b{display:block;font-size:14px;font-weight:700}',
      '.adm-vp .adm-mute{display:block}',
      // onglets et panneau
      '.adm-tabs{display:none;align-items:center;gap:8px;margin-bottom:14px;flex-wrap:wrap}',
      '.open .adm-tabs{display:flex}',
      '.adm-tab{display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 18px;border-radius:14px;font:700 14px var(--font);cursor:pointer;color:var(--adm-ink);background-color:#F0F5FF;background-image:linear-gradient(180deg,#fff,#F0F5FF);border:1px solid #BDD0F8;box-shadow:0 1px 0 #fff inset,0 6px 14px -10px rgba(0,52,160,.5);transition:transform .25s var(--adm-ease),border-color .2s}',
      '.adm-tab:hover{border-color:var(--adm-bleu)}',
      '.adm-tab[aria-selected="true"]{background-color:var(--adm-bleu);background-image:none;border-color:var(--adm-bleu);color:#fff;box-shadow:0 8px 16px -8px rgba(0,80,230,.7),0 1px 0 rgba(255,255,255,.25) inset}',
      '.adm-tab:focus-visible{outline:2px solid var(--adm-bleu);outline-offset:2px}',
      '.adm-fermer{margin-left:auto}',
      '.adm-panel{display:none;padding:26px 28px 28px;will-change:transform}',
      '.open .adm-panel{display:block}',
      '.open .adm-doors,.open .adm-venus{display:none}',
      '.adm-panel:focus{outline:none}',
      '.adm-ph{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:18px}',
      '.adm-ph .adm-h2{font-size:28px}',
      '.adm-ph .adm-sub{margin-top:6px}',
      '.adm-eq{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}',
      '.adm-pc{display:grid;grid-template-columns:40px minmax(0,1fr);gap:4px 14px;align-items:center;padding:14px 16px;border-radius:16px;background-color:#fff;border:1px solid var(--adm-fil);box-shadow:0 1px 0 #fff inset,0 10px 20px -18px rgba(0,52,160,.4)}',
      '.adm-pc .adm-av{grid-row:span 3}',
      '.adm-pc b{font-size:15px;font-weight:700;color:var(--adm-ink)}',
      '.adm-pc .e{font-size:13px;color:var(--adm-mute)}',
      '.adm-ac{display:grid;grid-template-columns:300px minmax(0,1fr);gap:22px}',
      '.adm-al{display:grid;gap:6px;align-content:start}',
      '.adm-ai{display:flex;align-items:center;justify-content:space-between;gap:10px;min-height:52px;padding:6px 14px;border:0;border-radius:14px;background-color:transparent;font:inherit;text-align:left;color:var(--adm-ink);cursor:pointer;transition:background-color .2s}',
      '.adm-ai:hover{background-color:#F4F7FD}',
      '.adm-ai[aria-selected="true"]{background-color:var(--adm-sel)}',
      '.adm-ai:focus-visible{outline:2px solid var(--adm-bleu);outline-offset:-2px}',
      '.adm-ai b{font-size:15px;font-weight:700}',
      '.adm-ai span{flex:none;font-size:13px;font-weight:700;color:var(--adm-mute)}',
      '.adm-ar{border:1px solid var(--adm-fil);border-radius:18px;padding:8px 10px;background-color:#fff}',
      '.adm-aw{display:grid;grid-template-columns:40px minmax(0,1fr) auto;gap:14px;align-items:center;min-height:56px;padding:4px 8px;border-radius:12px}',
      '.adm-aw:hover{background-color:#F4F7FD}',
      '.adm-aw b{display:block;font-size:15px;font-weight:700}',
      '.adm-aw span.r{font-size:13px;color:var(--adm-mute)}',
      '.adm-sl{display:grid;gap:4px}',
      '.adm-sr{display:grid;grid-template-columns:12px minmax(0,1.1fr) minmax(0,1.6fr) 120px;gap:16px;align-items:center;min-height:62px;padding:8px 14px;border-radius:14px}',
      '.adm-sr:hover{background-color:#F4F7FD}',
      '.adm-sr b{font-size:15px;font-weight:700}',
      '.adm-sr .d{font-size:14px;color:var(--adm-ink2)}',
      '.adm-sr .adm-etat{justify-self:end}',
      // message (réservé, lecture impossible)
      '.adm-msg{display:flex;flex-direction:column;align-items:center;gap:12px;text-align:center;max-width:520px;margin:60px auto;padding:34px 26px}',
      '.adm-lock{display:grid;place-items:center;width:56px;height:56px;border-radius:18px;color:var(--adm-bleu);background-color:#F0F5FF;box-shadow:0 0 0 1px #BDD0F8}',
      '@media (max-width:1000px){.adm-doors{grid-template-columns:1fr}.adm-door{min-height:0}.adm-fig{margin:14px 0 8px}.adm-ac{grid-template-columns:1fr}.adm-al{grid-template-columns:1fr 1fr}.adm-eq{grid-template-columns:1fr}}',
      '@media (max-width:640px){#v2-root .v2-wrap.adm-wrap{padding-bottom:130px}.adm-door{padding:20px 18px 14px}.adm-panel{padding:20px 16px 20px}.adm-ph .adm-h2{font-size:24px}.adm-tab{padding:0 12px}.adm-fermer{margin-left:0;width:100%}.adm-al{grid-template-columns:1fr}.adm-venus{padding:16px 18px}' +
        '.adm-sr{grid-template-columns:12px minmax(0,1fr) auto;grid-template-areas:"v n e" "v d d";row-gap:2px;padding-left:8px}.adm-sr .adm-vd{grid-area:v;align-self:start;margin-top:5px}.adm-sr .n{grid-area:n}.adm-sr .d{grid-area:d}.adm-sr .adm-etat{grid-area:e}}',
      // mouvement réduit : limité à cet écran
      '@media (prefers-reduced-motion:reduce){.adm *,.adm *::before,.adm *::after,.adm-toast{animation-duration:.01ms !important;animation-delay:0s !important;animation-iteration-count:1 !important;transition-duration:.01ms !important}}'
    ].join('\n');
    (doc.head || doc.documentElement).appendChild(s);
  }
})();
