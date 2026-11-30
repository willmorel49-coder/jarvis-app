/* 30/11/2026 — Diaporama de premier rendez-vous sur la fiche d'un PROSPECT, réservé à Will.
   Will, 30/11/2026 : « il faut parfaire cette presentation pour que je puisse l'adapter a tous mes prospects a moi sur chaque prospect
   sur mon jarvis » ; « je le garde que pour moi ».
   - Verrou : la RPC existante jarvis_acces_connexions() (Will + compte de preuve), comme le mode Prospection de La carte
     (v2-carte-prospection.js). Pas de session, erreur ou délai de la base : pas de bouton.
   - Le diaporama (crm/v2/diapo-rdv/, charte du site Intégral, base ~/diapo-prospection validée sur la Chasse Royale) ne contient
     AUCUNE donnée. Ce module fabrique le prospect avec ce que JARVIS a déjà chargé (annuaire national, saisies de l'équipe, ventes),
     le pose sur window.__diapoProspect, puis ouvre la page dans un cadre plein écran posé sur <body> (un position:fixed dans
     #v2-root reste piégé par sa transform). Le prospect est effacé à la fermeture.
   - Listing : celui de son groupement s'il compte au moins SEUIL_GRP pharmacies clientes, sinon celui du réseau Intégral
     (V2.diapoListing, v2-pharma.js, mêmes calculs que les listings de la fiche). Jamais le nombre de pharmacies à l'écran.
   - Exemples des tranches : produits du listing dont le prix net retombe EXACTEMENT sur la règle (barème de diapo-rdv/js/bareme.js).
   - Établissement et jours de livraison : la tournée à laquelle le prospect est rattaché dans le fichier protégé des tournées
     (tournees-etablissements.js, écran « Tournées ») ; prospect absent du fichier, ou jours non connus : la diapo disparaît.
   - Téléphone : celui que Will a saisi dans « Mes disponibilités » (V2.rdvTelCharger, table rdv_dispo, jamais dans le dépôt).
     Adresse mail : seulement une adresse @integralpharma.fr — celle saisie dans « Mes disponibilités » (rdv_dispo.mail, V2.rdvMail),
     sinon celle du compte (le compte JARVIS de Will est une adresse personnelle : sans saisie, aucune ligne).
   - Offilog : les cinq produits de la version validée sur la Chasse Royale, prix et photos détourées lus dans la vitrine Offilog
     (V2.offVitrinePreparer) ; un produit absent est remplacé par le mieux classé qui a une photo détourée.
   - Ce que JARVIS ne sait pas : la diapo ou la ligne disparaît, rien d'inventé.
   Préfixe CSS : drv-. */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  var SEUIL_GRP = 3;   // Will, 30/11/2026 (question cliquée) : « Passer à 3 » (5 avant, choisi par Claude)
  /* barème : le même que diapo-rdv/js/bareme.js (la page du diaporama a le sien pour ses diapos « tranches ») */
  var BAR = { part: 0.60, taux: 0.0693, seuil: 468.97, pl0: 0.30, pl1: 0.22 };
  var COURT = { pp: 'Petits prix', mi: 'Intermédiaires', ch: 'Chers', froid: 'Froid', biosim: 'Biosimilaires', gen: 'Génériques', genp: 'Génériques partenaires', nr: 'Non remboursés' };
  var ORDRE = ['pp', 'mi', 'ch', 'froid', 'biosim', 'gen', 'genp', 'nr'];
  var MOTS = ['', 'une', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix'];
  var S = { ok: null, verif: null };
  /* ── réglages (informations publiques du site Intégral : decouvrir.html, site-2026/carte-3d.html) ── */
  /* établissements qui ont leurs tournées dans JARVIS : code = repère de la carte (diapo-rdv/js/france.js) */
  var ETAB = { OPS: { code: '06', lieu: 'Saint-Étienne-de-Montluc, Loire-Atlantique', sc: '02 49 62 50 55' } };
  /* jours qui changent à une date connue (Will, 19/11/2026 : « a partir de 1ere semaine de janvier ce sera livraisons mardi jeudi samedi ») */
  var CHANGEMENTS = { T15: { des: '2027-01-04', libelle: 'À partir de janvier 2027', jours: [2, 4, 6] } };
  var JOUR_N = { lundi: 1, mardi: 2, mercredi: 3, jeudi: 4, vendredi: 5, samedi: 6 };
  /* Offilog : Cicaplast Baume B5+, Parodontax, Blephaclean, ProRhinel, Akileine (version Chasse Royale validée le 30/11/2026) */
  var OFFILOG_EAN = ['3337875816809', '3401347938594', '3662042003615', '3401043652305', '3323037218635'];

  function esc(t) { return String(t == null ? '' : t).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function sb() { return (V2.sb && V2.sb()) || null; }
  function verifier() {
    if (S.verif) return S.verif;
    var c = sb();
    if (!c || !c.rpc || !V2.user) return Promise.resolve(false);   // pas encore de session : on redemandera au prochain affichage
    S.verif = Promise.resolve(c.rpc('jarvis_acces_connexions')).then(function (r) {
      S.ok = !!(r && !r.error && r.data === true); return S.ok;
    }, function () { S.ok = false; return false; });
    return S.verif;
  }

  /* ── textes ── */
  var PETITS = ['de', 'du', 'des', 'la', 'le', 'les', 'et', 'sur', 'sous', 'en', 'aux', 'au', 'lès', 'lez'];
  function lisible(t) {   // « PHARMACIE DE LA GARE » → « Pharmacie de la Gare » ; un texte déjà en minuscules reste tel quel
    t = String(t || '').trim(); if (!t || t !== t.toUpperCase()) return t;
    t = t.replace(/(^|\s)([DL]) (?=[AEIOUYHÉÈÊÂÎÔ])/g, "$1$2'");   // « DE L EPERON » → « de l'Eperon » (l'annuaire perd l'apostrophe)
    var k = 0;
    return t.toLowerCase().replace(/[^\s\-']+/g, function (m) {
      var premier = k++ === 0;
      if (!premier && PETITS.indexOf(m) > -1) return m;
      if (!premier && /^(d|l)$/.test(m)) return m;
      return m.charAt(0).toUpperCase() + m.slice(1);
    });
  }
  function mot(n) { return MOTS[n] || String(n); }
  function eur(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ',') + ' €'; }
  function telLisible(t) { t = String(t || '').trim(); var c = t.replace(/\D/g, ''); return /^0\d{9}$/.test(c) ? c.replace(/(\d\d)(?=\d)/g, '$1 ') : t; }   // « 0600000000 » → « 06 00 00 00 00 »
  function isoJour(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
  function maj(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  function dateFr(d) {
    var j = d.getDate(), m = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'][d.getMonth()];
    return (j === 1 ? '1er' : j) + ' ' + m + ' ' + d.getFullYear();
  }
  function nomProduit(d) {   // « IZALGI 500MG/25MG GELU BT16 » → ["Izalgi", "500MG/25MG GELU BT16"] (même coupe que importer_listing.py)
    var t = String(d || '').replace(/\*\*/g, '').replace(/ {2,}/g, ' ').trim().split(' '), i = 1;
    while (i < t.length && !/\d/.test(t[i]) && t[i].length > 2 && i < 3) i++;
    var a = t.slice(0, i).join(' ').toLowerCase().replace(/(^|[\s\-'])(\S)/g, function (m, s, c) { return s + c.toUpperCase(); });
    return [a, t.slice(i).join(' ')];
  }

  /* ── barème (port de importer_listing.py) ── */
  function c2(v) { return Math.round(v * 100 + (v >= 0 ? 1e-7 : -1e-7)) / 100; }
  var MAX = BAR.taux * BAR.seuil;
  function pfhtDe(ppht) {
    if (ppht - BAR.pl0 <= BAR.pl0 / BAR.taux) return c2(ppht - BAR.pl0);
    if (ppht <= BAR.seuil * (1 + BAR.taux)) return c2(ppht / (1 + BAR.taux));
    return c2(ppht - MAX);
  }
  function marge(pf, pl) { return pf > BAR.seuil ? MAX : Math.max(pl, BAR.taux * pf); }
  function abandon(pf, pl) { if (pf > BAR.seuil) return c2(BAR.part * MAX); if (BAR.taux * pf <= pl) return c2(BAR.part * pl); return BAR.part * BAR.taux * pf; }
  function prix(pf, pl) { var pg = c2(pf + marge(pf, pl)); return { ppht: pg, net: c2(pg - abandon(pf, pl)) }; }
  function exemplesDe(familles) {
    var ok = [];
    familles.forEach(function (f) {
      if (['pp', 'mi', 'ch'].indexOf(f.id) < 0) return;
      f.produits.forEach(function (x) {
        var pf = pfhtDe(x.ppht), a = prix(pf, BAR.pl0);
        if (Math.abs(a.ppht - x.ppht) > 0.005 || Math.abs(a.net - x.net) > 0.005) return;
        ok.push({ x: x, pf: pf });
      });
    });
    var T = BAR.taux, tests = [
      function (p) { return p < BAR.pl1 / T; },
      function (p) { return p >= BAR.pl1 / T && p <= BAR.pl0 / T; },
      function (p) { return p > BAR.pl0 / T && p <= BAR.seuil && p > 20; },
      function (p) { return p > BAR.seuil; }];
    return tests.map(function (t) {
      for (var i = 0; i < ok.length; i++) if (t(ok[i].pf)) {
        var o = ok[i], b = prix(o.pf, BAR.pl1);
        return { n: o.x.n, auj: { ppht: o.x.ppht, net: o.x.net }, apres: { ppht: b.ppht, net: b.net } };
      }
      return null;
    });
  }

  /* ── le prospect, fabriqué avec les données de JARVIS ── */
  function frLigne(pid) {
    var D = window.PHARMA_FR; if (!D || !D.p) return null;
    for (var i = 0; i < D.p.length; i++) if (String(D.p[i][13]) === String(pid)) return D.p[i];
    return null;
  }
  function nomDe(pid, p) { return lisible((V2.nameOvr && V2.nameOvr[String(pid)]) || p[6] || p[10] || 'Pharmacie'); }
  function listing(pid, grp) {
    if (!V2.diapoListing) return null;
    var L = V2.diapoListing(pid, grp, SEUIL_GRP), mois = L.mois || 0, par = {}, nouv = null;
    L.cats.forEach(function (c) {
      var k = c.cat && c.cat.key, prods = (c.rows || []).filter(function (r) { return r.prix_ip > 0 && r.prix_ht > 0; }).map(function (r) {
        var q = mois && r.sortie ? r.qte / r.sortie / mois : 0;
        return { n: nomProduit(r.designation), ppht: r.prix_ht, net: r.prix_ip, q: Math.round(q * 10) / 10 };
      });
      if (!prods.length) return;
      if (COURT[k]) par[k] = { id: k, nom: COURT[k], produits: prods };
      else nouv = { id: 'nouv', nom: 'Nouveautés', produits: prods };
    });
    var familles = ORDRE.filter(function (k) { return par[k]; }).map(function (k) { return par[k]; });
    if (nouv) familles.push(nouv);
    if (!familles.length) return null;
    return {
      titre: L.grp ? 'Ce que les pharmacies ' + L.grp + ' commandent chez nous.' : 'Ce que les pharmacies du réseau Intégral commandent chez nous.',
      qui: L.grp || 'du réseau Intégral', date: dateFr(new Date()), periode: L.periode || '', familles: familles, grp: L.grp
    };
  }
  /* ── la tournée du prospect (fichier protégé des tournées) ── */
  function tourneeDe(pid, p) {
    var T = window.TOURNEES_ECRAN; if (!T || !T.tournees) return null;
    var cles = [String(pid).replace(/\D/g, '')]; if (p && p._ann) cles.push(String(p._ann).replace(/\D/g, ''));
    var e = (T.etablissements || []).filter(function (x) { return x && x.tournees; })[0] || null;
    for (var code in T.tournees) {
      var t = T.tournees[code], L = t.prospects || [], A = t.arrets || [], i;
      for (i = 0; i < L.length; i++) if (cles.indexOf(String(L[i][0]).replace(/\D/g, '')) > -1) return { code: code, t: t, e: e };
      for (i = 0; i < A.length; i++) if (cles.indexOf(String(A[i].id).replace(/\D/g, '')) > -1) return { code: code, t: t, e: e };
    }
    return null;
  }
  function livraisonsDe(tr, ville, n) {
    if (!tr || tr.t.jours_statut !== 'connus') return null;
    var j = (tr.t.jours || []).map(function (x) { return JOUR_N[String(x).toLowerCase()]; }).filter(Boolean);
    if (!j.length) return null;
    var ch = CHANGEMENTS[tr.code], auj = { libelle: 'Aujourd’hui', jours: j }, fut = null;
    if (ch) { if (isoJour(new Date()) >= ch.des) auj = { libelle: 'Aujourd’hui', jours: ch.jours }; else fut = { libelle: ch.libelle, jours: ch.jours }; }
    return { ville: ville, aujourdhui: auj, futur: fut, plus: n > 1 ? 'Et davantage de passages selon le volume de vos officines, si le besoin est là.' : '' };
  }
  /* ── Offilog : la vitrine déjà préparée (prix protégés, photos détourées) ── */
  function offilogDe(D) {
    var vide = { date: '', produits: [] };
    if (!D || D.exclus_absent) return vide;
    var tous = [].concat(D.nouveautes || [], D.produits || [], D.reste || []).filter(function (p) { return p && p.ean && p.photo && p.photo_type === 'webp' && p.prix > 0; });
    var par = {}; tous.forEach(function (p) { if (!par[p.ean]) par[p.ean] = p; });
    var sel = OFFILOG_EAN.map(function (e) { return par[e]; }).filter(Boolean);
    tous.slice().sort(function (a, b) { return (a.pos || 1e9) - (b.pos || 1e9); }).forEach(function (p) { if (sel.length < OFFILOG_EAN.length && sel.indexOf(p) < 0) sel.push(p); });
    if (!sel.length) return vide;
    var d = /^\d{4}-\d{2}-\d{2}/.test(String(D.prix_du || '')) ? new Date(String(D.prix_du).slice(0, 10) + 'T12:00:00') : null;
    return { date: d ? dateFr(d) : '', produits: sel.map(function (p) { return { marque: p.marque || '', nom: p.nom || '', prix: eur(p.prix), photo: p.photo }; }) };
  }
  function fabriquer(pid, sa, x) {
    x = x || {};
    var D = window.PHARMA_FR, p = frLigne(pid); if (!p) return null;
    var sv = function (k) { return String(sa[k] == null ? '' : sa[k]).trim(); };
    var nom = nomDe(pid, p), ville = lisible(sv('ville') || p[7] || '');
    var grp = sv('groupement') || ((D.grp && D.grp[p[3]] && D.grp[p[3]] !== '—') ? D.grp[p[3]] : '');
    var tit = V2.titulaireDe ? V2.titulaireDe(pid, sv('titulaire')) : '';
    /* son réseau : les officines que son dirigeant dirige aussi (annuaire des entreprises, OFFICINES_INFOS colonne 10) */
    var oi = (window.OFFICINES_INFOS || {})[String(pid)] || null, ids = [String(pid)];
    if (oi && oi[6] !== 'C' && oi[10]) String(oi[10]).split(',').forEach(function (id) { id = String(id).trim(); if (id && ids.indexOf(id) < 0) ids.push(id); });
    var offs = ids.map(function (id) { var q = frLigne(id); return q && isFinite(q[0]) && isFinite(q[1]) && (q[0] || q[1]) ? { nom: nomDe(id, q), ville: lisible(q[7] || ''), lat: +q[0], lon: +q[1] } : null; }).filter(Boolean);
    var n = offs.length > 1 ? offs.length : 1;
    var L = listing(pid, grp);
    var u = V2.user || {}, tr = tourneeDe(pid, p), E = tr && tr.e ? ETAB[tr.e.s] : null;
    var pro = function (m) { m = String(m || '').trim(); return /@integralpharma\.fr$/i.test(m) ? m : ''; };
    var mail = pro(V2.rdvMail) || pro(u.email);   // l'adresse saisie dans « Mes disponibilités », sinon celle du compte si elle est pro
    return {
      id: 'jarvis-' + String(pid).replace(/[^0-9A-Za-z_-]/g, ''), nom: nom, nomCourt: nom, enseigne: grp, ville: ville, date: dateFr(new Date()),
      pour: n > 1 ? 'Préparé pour vos ' + mot(n) + ' officines' : (tit ? 'Préparé pour ' + tit : ''),
      etablissement: E ? { code: E.code, nom: tr.e.nom, lieu: E.lieu } : null,
      reseau: n > 1 ? { titre: maj(mot(n)) + ' officines, une seule offre.', message: 'Une offre pensée pour ' + mot(n) + ' officines, avec un seul interlocuteur.',
        centre: { lat: offs[0].lat, lon: offs[0].lon, nom: offs[0].ville || ville }, officines: offs } : null,
      livraisons: E ? livraisonsDe(tr, ville, n) : null,
      listing: L, exemples: L ? exemplesDe(L.familles) : [], lafayette: null,
      offilog: offilogDe(x.off),
      etapes: [
        { t: 'Ouverture de compte', p: 'Une fiche par officine, remplie avec vous.' + (n > 1 ? ' Les mêmes conditions pour les ' + mot(n) + '.' : '') },
        { t: 'Paramétrage du logiciel', p: 'Nous préparons le raccordement avec le logiciel de ' + (n > 1 ? 'chaque officine' : 'votre officine') + '.' },
        { t: 'Première commande', p: 'Vous commandez, nous livrons. Le prix net est sur la facture, dès la première boîte.' }],
      contact: { nom: u.name || '', role: 'Votre contact chez Intégral Pharma', tel: telLisible(x.tel || V2.rdvTel), mail: mail, serviceClient: E ? E.sc : '' }
    };
  }

  /* ── le cadre plein écran ── */
  function style() {
    if (document.getElementById('drv-css')) return;
    var s = document.createElement('style'); s.id = 'drv-css';
    s.textContent = '#drv{position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483000;background:#0B1220}' +
      '#drv .drv-f{position:absolute;top:0;left:0;width:100%;height:100%;border:0;display:block;background:#0B1220}' +
      '#drv .drv-x{position:absolute;bottom:18px;left:18px;z-index:2;min-height:44px;padding:0 18px;border-radius:999px;font:600 15px/1 -apple-system,system-ui,sans-serif;' +
      'color:#fff;background:rgba(11,18,32,.78);border:1px solid rgba(255,255,255,.32);cursor:pointer}' +
      '#drv .drv-x:focus-visible{outline:2px solid #8FB8FF;outline-offset:2px}#drv .drv-x[hidden]{display:none}' +
      'html.drv-ouvert,html.drv-ouvert body{overflow:hidden}' +
      '.drv-b{display:inline-flex;align-items:center;gap:8px}';
    document.head.appendChild(s);
  }
  function jeton() { var a = document.querySelector('script[src*="v2-app.js"]'), m = a && /[?&]v=([^&]+)/.exec(a.getAttribute('src') || ''); return m ? m[1] : ''; }
  function echap(e) { if (e.key === 'Escape' && document.getElementById('drv') && !(document.fullscreenElement || document.webkitFullscreenElement)) { e.preventDefault(); fermer(); } }
  function fermer() {
    var o = document.getElementById('drv');
    if (o) {
      var d = document; if (d.fullscreenElement || d.webkitFullscreenElement) { try { (d.exitFullscreen || d.webkitExitFullscreen).call(d); } catch (x) { } }
      o.parentNode.removeChild(o);
    }
    document.documentElement.classList.remove('drv-ouvert');
    document.removeEventListener('keydown', echap, true);
    try { delete window.__diapoProspect; } catch (x) { window.__diapoProspect = undefined; }
    if (S.retour && S.retour.focus) { try { S.retour.focus(); } catch (x) { } }
    S.retour = null;
  }
  function poser() {
    var j = jeton(), o = document.createElement('div');
    o.id = 'drv'; o.setAttribute('role', 'dialog'); o.setAttribute('aria-modal', 'true'); o.setAttribute('aria-label', 'Diaporama de premier rendez-vous');
    o.innerHTML = '<iframe class="drv-f" src="diapo-rdv/index.html' + (j ? '?v=' + esc(j) : '') + '" title="Diaporama de premier rendez-vous" allow="fullscreen" allowfullscreen></iframe>' +
      '<button type="button" class="drv-x" aria-label="Fermer le diaporama (touche Échap)">Fermer</button>';
    document.body.appendChild(o);
    document.documentElement.classList.add('drv-ouvert');
    o.querySelector('.drv-x').onclick = fermer;
    var f = o.querySelector('iframe');
    f.addEventListener('load', function () { try { f.contentWindow.focus(); } catch (x) { } });
    document.addEventListener('keydown', echap, true);
  }

  V2.diapoRdv = {
    /* le bouton de la fiche prospect : rien tant que la base n'a pas répondu OUI */
    bouton: function (pid) {
      if (S.ok === true) {
        style();
        return '<button type="button" class="v2-btn v2-btn-primary drv-b" onclick="V2.diapoRdv.ouvrir(\'' + esc(String(pid)) + '\', this)" title="Le diaporama du premier rendez-vous, rempli avec les données de cette officine">' +
          '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 3h20"/><path d="M21 3v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V3"/><path d="m7 21 5-5 5 5"/></svg>' +
          'Diaporama de RDV</button>';
      }
      if (S.ok === null) verifier().then(function (ok) {
        if (ok && V2.route && String(V2.route.param) === String(pid) && V2.render) V2.render();
      });
      return '';
    },
    ouvrir: function (pid, el) {
      if (S.ok !== true || S.prepa) return;
      S.retour = el || null; S.prepa = true;
      var lib = el && el.lastChild && el.lastChild.nodeType === 3 ? el.lastChild : null;
      if (el) el.disabled = true; if (lib) lib.nodeValue = 'Préparation…';
      var fin = function (sa, x) {
        S.prepa = false; if (el) el.disabled = false; if (lib) lib.nodeValue = 'Diaporama de RDV';
        var P = fabriquer(pid, sa || {}, x);
        if (!P) { if (V2.toast) V2.toast('Fiche introuvable dans l’annuaire : diaporama impossible.'); return; }
        window.__diapoProspect = P; style(); poser();
      };
      /* une source lente ou absente ne bloque pas le diaporama : sa diapo ou sa ligne disparaît */
      var delai = function (pr, ms, repli) { return Promise.race([Promise.resolve(pr).catch(function () { return repli; }), new Promise(function (r) { setTimeout(function () { r(repli); }, ms); })]); };
      // le catalogue (BENCHMARK) d'abord : sans lui, le listing n'aurait que les nouveautés
      var cat = V2.loadFiles ? Promise.resolve(V2.loadFiles(['bench'])).catch(function () {}) : Promise.resolve();
      var sai = (V2.profil && V2.profil.charger) ? Promise.resolve(V2.profil.charger('client', pid)).catch(function () { return {}; }) : Promise.resolve({});
      var trn = V2.loadFiles ? delai(V2.loadFiles(['tournees']), 15000, null) : null;
      var tel = V2.rdvTelCharger ? delai(V2.rdvTelCharger(), 8000, '') : '';
      var off = V2.offVitrinePreparer ? delai(V2.offVitrinePreparer(100), 15000, null) : null;
      Promise.all([cat, sai, trn, tel, off]).then(function (r) { fin(r[1], { tel: r[3], off: r[4] }); }, function () { fin({}, {}); });
    },
    fermer: fermer,
    verifier: verifier,   // la case « adresse mail » de Mes disponibilités, réservée au même compte
    pret: function () { var x = document.querySelector('#drv .drv-x'); if (x) x.hidden = true; },
    _fabriquer: fabriquer, _exemples: exemplesDe, _offilog: offilogDe, _tournee: tourneeDe, _livraisons: livraisonsDe, _lisible: lisible, _nomProduit: nomProduit   // pour les tests
  };
})();
