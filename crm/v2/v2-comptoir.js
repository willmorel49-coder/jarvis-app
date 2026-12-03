/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Produits — « Le comptoir » (vue d'entrée de l'écran Produits)
   Choisi par Will le 15/09/2026 parmi trois maquettes (c2).
   Le catalogue de TOUS les établissements Intégral, qu'on interroge :
     · une recherche (nom, CIP, molécule, laboratoire) + filtres ;
     · un tableau : prix net, nos ventes, rang France, notre part face à la
       part moyenne, potentiel, stock de chacun des 7 établissements,
       nombre d'officines à qui le proposer ;
     · un panneau par produit : ventes, stock par site, à qui le proposer.
   Opportunité = parmi les meilleures ventes France ET nos ventes sous
   notre part moyenne (même calcul que v2-appro.js::partGlobale).
   Stock par établissement : UNIQUEMENT ce que donne etab-prices-data.js
   (remboursables compris depuis le 16/09/2026 ; SEP ajouté le 17/09, POS le 21/09 ; un site
   sans ligne → « non communiqué »). Pour le reste on montre le stock
   consolidé et on le dit — jamais de répartition inventée.
   Les vues par officine / groupement / prospect / achats restent dans
   v2-produits.js, atteignables depuis le pied de page et le panneau.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  // 30/11/2026 — libellés des moyennes de comparaison : « Intégral » devient « Escale » dans l'espace Escale (V2.moyTxt, v2-boot.js) ; inchangés ailleurs.
  function moyTxt(t) { return V2.moyTxt ? V2.moyTxt(t) : t; }
  // 30/11/2026 nuit — moyennes tirées des VENTES (part moyenne du réseau) : « Escale » dans l'espace Escale seulement (V2.moyTxtVentes, v2-boot.js).
  function moyTxtVentes(t) { return V2.moyTxtVentes ? V2.moyTxtVentes(t) : t; }
  var V2 = window.V2 = window.V2 || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };
  var escAttr = function (s) { return esc(String(s == null ? '' : s).replace(/[\\'"<>&]/g, '')); };
  var ICO = function (n, s, w) { return window.ICO ? window.ICO(n, s, w) : ''; };

  var ETABS = ['CPR', 'HP', 'MSP', 'OPS', 'POS', 'SEP', 'SOP'];
  var FAM_ORDRE = ['pr_low', 'pr_mid', 'pr_high', 'nr', 'gen', 'biosim'];
  var PAR_PAGE = 40, OFF_VISIBLES = 5;
  var MINVEL = 5;          // même seuil que v2-appro.js : ≥ 5 boîtes/mois = produit « mouvant »
  var ECHELLE_PART = 3;    // la mini-barre va de 0 à 3 × la part moyenne
  // Mois par mois (demande de Will, 15/09/2026) : nos ventes, notre part du marché France
  // et le marché France, par produit. Ventes France : france-mois-data.js (Medic'AM).
  var FRANCE_V = '20260915f';
  var ANNEE = 2026;        // repli seulement : l'année de référence est celle du dernier mois des ventes (anneeRef)
  // 14/10/2026 — année 2027 : les mois des ventes sont un compteur (1..12 = 2026, 13 = janv. 2027, voir V2.moisCompact).
  function moisCal(c) { return V2.moisDeMois ? V2.moisDeMois(c) : c; }
  function anneeDe(c) { return V2.anneeDeMois ? V2.anneeDeMois(c) : ANNEE; }
  function anneeRef() { var m = D.cache && D.cache.mois; return m && m.length ? anneeDe(m[m.length - 1]) : ANNEE; }
  var MOIS_C = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var GRIS = '#6B7385';    // l'année précédente, en retrait (4,7:1 sur blanc)

  var C = { q: '', fam: 'all', opp: false, stock: false, top: 200, tri: 'rang',
            page: 1, cip: null, offTout: false, unite: 'q', panier: false,
            mol: false, dcTout: false, pend: null,
            porte: null, chg: 'jo' };   // 09/11/2026 : porte = null (l'accueil : le champ de recherche) | 'change' | 'tout' ('trouver' et 'proposer' ramènent à l'accueil) ; chg = onglet de « Ce qui change » ; 21/10/2026 : « Déjà commandé » (toute la molécule ? tout voir ?) et molécule à résoudre au prochain rendu
  var PANIER_MAX = 200;    // au-delà, une fiche n'est plus lisible : « Tout ajouter » s'arrête là et le dit
  var D = { nat: null, natEtat: 0, etabEtat: 0, catEtat: 0,
            cache: null, sig: '', aqui: null, aquiIdx: null, aquiEtat: 0, noms: null,
            frEtat: 0, mensuel: null, mensuelRef: null, mensuelN: 0, frPos: null, frPosRef: null,
            tend: null, tendSig: '', pts: {}, cmd: null, molCips: null, molCipsRef: null };

  // L'espace fine insécable de toLocaleString est quasi invisible sous WebKit.
  function fr(n, dec) {
    return (+n || 0).toLocaleString('fr-FR', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 })
      .replace(/ /g, ' ');
  }
  function eur2(n) { return fr(n, 2) + ' €'; }
  function eurK(n) {
    n = +n || 0;
    if (Math.abs(n) >= 1e6) return fr(n / 1e6, 2) + ' M€';
    if (Math.abs(n) >= 1e3) return fr(n / 1e3) + ' k€';
    return fr(n) + ' €';
  }
  // 12/11/2026 (clarté, façon 1) : un montant écrit en entier, sans « k€ ».
  function eurPlein(n) { return fr(Math.round(+n || 0)) + '\u00a0€'; }
  function cl1Mois(d) {   // « janv.–oct. 2026 (10 mois) » : la période sur laquelle nos ventes sont ramenées à l'année
    var M = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    if (!d || !d.mois || !d.mois.length) return '';
    var a = d.mois[0], b = d.mois[d.mois.length - 1];
    return M[moisCal(a) - 1] + (anneeDe(a) === anneeDe(b) ? '' : ' ' + anneeDe(a)) + '–' + M[moisCal(b) - 1] + ' ' + anneeDe(b) + ' (' + d.mois.length + ' mois)';
  }
  function numK(n) {
    n = +n || 0;
    if (Math.abs(n) >= 1e6) return fr(n / 1e6, 2) + ' M';
    if (Math.abs(n) >= 1e4) return fr(n / 1e3) + ' k';
    return fr(n);
  }
  function sansAccent(x) {
    var v = String(x == null ? '' : x).toLowerCase();
    if (v.normalize) v = v.normalize('NFD').replace(/[̀-ͯ]/g, '');
    return v;
  }
  function stockIP() { return (window.STOCK_IP && window.STOCK_IP.data) || {}; }
  // ── Panier : la sélection de v2-produits.js (même mémoire, même document, même fiche) ──
  function sel() { var S = V2.produits.S; if (!S.sel) S.sel = {}; return S.sel; }
  function selN() { return Object.keys(sel()).length; }
  function majPanier() {
    if (V2.produits.selSauver) V2.produits.selSauver();
    if (C.panier && !selN()) C.panier = false;
    majResultats();
    var b = document.getElementById('cp-bar-hote'); if (b) b.innerHTML = barreHtml();
    var p = document.getElementById('cp-pan-add'); if (p && C.cip) p.outerHTML = boutonPanneau(C.cip);
  }
  function boutonAdd(cip) {
    var pris = !!sel()[cip];
    return '<button class="cp-add' + (pris ? ' on' : '') + '" aria-pressed="' + pris + '" aria-label="' + (pris ? 'Retirer du panier' : 'Ajouter au panier') +
      '" title="' + (pris ? 'Retirer du panier' : 'Ajouter au panier') + '" onclick="V2.comptoir.panier(\'' + escAttr(cip) + '\',event)">' + (pris ? '✓' : '+') + '</button>';
  }
  function boutonPanneau(cip) {
    var pris = !!sel()[cip];
    return '<button id="cp-pan-add" class="v2-btn cp-cta cp-cta2" onclick="V2.comptoir.panier(\'' + escAttr(cip) + '\',event)">' +
      (pris ? '✓ Au panier — retirer' : 'Ajouter au panier') + '</button>';
  }
  function outilsPanierHtml(n) {
    var np = selN();
    return '<button class="cp-chip cp-chip-add" ' + (n ? '' : 'disabled ') + 'onclick="V2.comptoir.panierTout()">+ Tout ajouter au panier (' + fr(Math.min(n, PANIER_MAX)) + ')</button>' +
      (np ? '<button class="cp-chip' + (C.panier ? ' on' : '') + '" onclick="V2.comptoir.panierVoir()">Au panier (' + fr(np) + ')</button>' : '');
  }
  function barreHtml() {
    var n = selN();
    if (!n) return '';
    return '<div class="cp-bar" role="region" aria-label="Panier"><span class="cp-bar-n"><b>' + fr(n) + '</b> produit' + (n > 1 ? 's' : '') + ' au panier</span>' +
      '<button class="cp-bar-l" onclick="V2.comptoir.panierVoir()">' + (C.panier ? 'Tout le catalogue' : 'Voir') + '</button>' +
      '<button class="cp-bar-l" onclick="V2.comptoir.panierVider()">Vider</button>' +
      '<button class="v2-btn v2-btn-primary cp-bar-go" onclick="V2.comptoir.panierFiche()">Créer la fiche</button></div>';
  }

  // ── 24/11/2026 — Favoris. Demande de Will : « un bouton favoris pour faire un listing produits, par exemple dans les
  //    nouveautés […] Karine va pouvoir se faire un panier de produits à mettre en avant ». Une liste PAR PERSONNE, rangée
  //    dans `profils` (ligne __favprod_<id>__, même façon que la to do list) : elle suit d'un appareil à l'autre. Copie sur
  //    l'appareil pour l'affichage immédiat (et le banc sans compte). On ne garde que le code CIP, le nom du moment (si le
  //    produit sort du catalogue) et le jour d'ajout. « Tout mettre au panier » rejoint le panier existant → « Créer la fiche ».
  var FAV_MAX = 300, FAV_LS = 'jarvis_favoris_produits_v1';
  var FAV = { uid: null, items: null, etat: 0, backend: 'local', file: null, attente: 0, set: null, setDe: null };
  var CLAVIER = ' onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();this.click()}"';
  function favUid() { return (V2.user && V2.user.id) || 'local'; }
  function favSb() { var c = null; try { c = V2.sb ? V2.sb() : null; } catch (e) { c = null; } return c && typeof c.from === 'function' ? c : null; }   // une base absente ou incomplète ne casse jamais l'écran
  function favScope() { return { st: 'groupement', sid: '__favprod_' + favUid() + '__' }; }
  function favNettoie(a) {
    var out = [], vu = {}, i, x, c;
    a = Array.isArray(a) ? a : [];
    for (i = 0; i < a.length && out.length < FAV_MAX; i++) {
      x = a[i]; c = x ? String(x.c || '').replace(/\D/g, '') : '';
      if (!c || vu[c]) continue;
      vu[c] = 1;
      out.push({ c: c, d: String(x.d || '').slice(0, 160), t: /^\d{4}-\d{2}-\d{2}$/.test(String(x.t || '')) ? String(x.t) : '' });
    }
    return out;
  }
  function favLocal() { try { return favNettoie(JSON.parse(localStorage.getItem(FAV_LS + ':' + favUid()) || '[]')); } catch (e) { return []; } }
  function favGarde(a) { try { localStorage.setItem(FAV_LS + ':' + favUid(), JSON.stringify(a)); } catch (e) {} }
  function favListe() {
    if (FAV.uid !== favUid()) { FAV.uid = favUid(); FAV.items = favLocal(); FAV.etat = 0; FAV.backend = 'local'; }
    if (!FAV.etat) favCharger();
    return FAV.items;
  }
  function favSet() {
    var a = favListe(), i;
    if (FAV.setDe !== a) { FAV.set = {}; for (i = 0; i < a.length; i++) FAV.set[a[i].c] = 1; FAV.setDe = a; }
    return FAV.set;
  }
  function favCharger() {
    var c = favSb(), s = favScope(), uid = FAV.uid;
    if (!(c && V2.user)) { FAV.etat = 2; return Promise.resolve(FAV.items); }
    FAV.etat = 1;
    return Promise.resolve(c.from('profils').select('data').eq('scope_type', s.st).eq('scope_id', s.sid).maybeSingle()).then(function (r) {
      if (r.error) throw r.error;
      if (FAV.uid !== uid) return;
      FAV.etat = 2; FAV.backend = 'supabase';
      if (FAV.attente) return;   // un geste est en cours d'écriture : c'est lui qui posera la liste à jour
      FAV.items = favNettoie(r.data && r.data.data && r.data.data.items); favGarde(FAV.items); majFavoris();
    }).catch(function () { FAV.etat = 2; FAV.backend = 'local'; majFavoris(); });
  }
  // `fn` pose l'état voulu (jamais une bascule) : appliquée à la copie de l'écran PUIS à la ligne relue en base,
  // elle donne le même résultat ; relire avant d'écrire évite que l'iPhone et le Mac s'écrasent l'un l'autre.
  function favEcrire(fn) {
    var c = favSb(), s = favScope();
    FAV.items = fn(favNettoie(favListe())); favGarde(FAV.items); majFavoris();
    if (!(c && V2.user)) return Promise.resolve(true);
    FAV.attente++;
    FAV.file = Promise.resolve(FAV.file).then(function () {
      return Promise.resolve(c.from('profils').select('data').eq('scope_type', s.st).eq('scope_id', s.sid).maybeSingle()).then(function (r) {
        if (r.error) throw r.error;
        var items = fn(favNettoie(r.data && r.data.data && r.data.data.items));
        return Promise.resolve(c.from('profils').upsert({ scope_type: s.st, scope_id: s.sid, data: { items: items }, updated_by: V2.user.id,
          updated_by_name: V2.user.name || '', updated_at: new Date().toISOString() }, { onConflict: 'scope_type,scope_id' })).then(function (u) {
          if (u.error) throw u.error;
          FAV.backend = 'supabase'; FAV.attente--;
          if (!FAV.attente) { FAV.items = items; favGarde(items); majFavoris(); }
          return true;
        });
      }).catch(function () {
        FAV.attente--; FAV.backend = 'local'; majFavoris();
        if (V2.toast) V2.toast('Favori gardé sur cet appareil seulement : la base n\'a pas répondu', 'warn');
        return false;
      });
    });
    return FAV.file;
  }
  function favBascule(cip) {
    var a = favListe(), veut = !favSet()[cip], d = donnees(), l = d && d.parCip ? d.parCip[cip] : null;
    if (veut && a.length >= FAV_MAX) { if (V2.toast) V2.toast('Vos favoris sont pleins (' + FAV_MAX + ' produits) : retirez-en un d\'abord', 'warn'); return Promise.resolve(false); }
    var item = { c: cip, d: l ? l.d : '', t: jourIso(maintenant()) };
    if (V2.toast) V2.toast(veut ? 'Ajouté à vos favoris' : 'Retiré de vos favoris');
    return favEcrire(function (x) {
      x = x.filter(function (y) { return y.c !== cip; });
      if (veut) x.unshift(item);
      return x.slice(0, FAV_MAX);
    });
  }
  function etoile(on, t) {
    t = t || 20;
    return '<svg width="' + t + '" height="' + t + '" viewBox="0 0 24 24" fill="' + (on ? 'currentColor' : 'none') + '" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.4 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3z"/></svg>';
  }
  function boutonFav(cip) {
    var on = !!favSet()[cip], lib = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
    return '<button type="button" class="cp-fav' + (on ? ' on' : '') + '" data-fav="' + escAttr(cip) + '" aria-pressed="' + on + '" aria-label="' + lib + '" title="' + lib + '"' +
      ' onclick="V2.comptoir.favori(\'' + escAttr(cip) + '\',event)">' + etoile(on) + '</button>';
  }
  function boutonFavPanneau(cip) {
    var on = !!favSet()[cip];
    return '<button type="button" id="cp-fav-pan" class="v2-btn cp-cta cp-cta2 cp-fav-pan' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="V2.comptoir.favori(\'' + escAttr(cip) + '\',event)">' +
      etoile(on, 18) + (on ? 'Dans mes favoris — retirer' : 'Ajouter aux favoris') + '</button>';
  }
  // Les favoris rangés : ceux du catalogue (dans l'ordre d'ajout, le plus récent d'abord) et ceux qui n'y sont plus.
  function favLignes(d) {
    var a = favListe(), dans = [], hors = [], i, l;
    for (i = 0; i < a.length; i++) { l = d && d.parCip ? d.parCip[a[i].c] : null; if (l) dans.push({ l: l, f: a[i] }); else hors.push(a[i]); }
    return { dans: dans, hors: hors };
  }
  function favLigne(x) {
    var l = x.l;
    return ligneP(l, [l.labo, x.f.t ? 'ajouté le ' + dateFr(x.f.t) : ''].filter(Boolean).join(' · '), l.prix > 0 ? eur2(l.prix) : '—',
      (l.prix > 0 ? (l.f === 'nr' ? 'tarif' : 'prix net') + ' · ' : '') + stockLib(l), false);
  }
  function favOu() {
    if (FAV.etat === 1) return '';
    if (FAV.backend === 'supabase') return 'Cette liste vous suit sur tous vos appareils.';
    return V2.user ? 'Cette liste est gardée sur cet appareil pour le moment : la base n\'a pas répondu.' : 'Cette liste est gardée sur cet appareil.';
  }
  function favVideTxt() {
    return FAV.etat === 1 ? 'Lecture de vos favoris…'
      : 'Aucun favori pour le moment. Ajoutez un produit avec l\'étoile ' + etoile(false, 16) + ' : dans les listes du catalogue ou dans la fiche du produit.';
  }
  // L'accueil du catalogue : la carte « Mes favoris », sous « Ce qui change ».
  function favCarte(d) {
    var a = favListe(), F = favLignes(d), h = '', i;
    var titre = '<h2 class="cq1-h">Mes favoris' + (a.length ? ' <i class="cq1-fav-n">' + fr(a.length) + '</i>' : '') + '</h2>';
    if (!a.length) return '<section class="cq1-card cq1-fav">' + titre + '<p class="cq1-fav-v">' + favVideTxt() + '</p></section>';
    for (i = 0; i < F.dans.length && i < 6; i++) h += favLigne(F.dans[i]);
    return '<section class="cq1-card cq1-fav">' + titre + (h ? '<div class="cpd-liste">' + h + '</div>' : '') +
      '<button type="button" class="cq1-all" onclick="V2.comptoir.porte(\'fav\')">Voir mes favoris (' + fr(a.length) + ')</button></section>';
  }
  // Le volet « Mes favoris » : la liste entière, et le passage au panier.
  function favVolet(d) {
    var a = favListe(), F = favLignes(d), n = F.dans.length, h = '<p class="cpd-lead">Vos produits à mettre en avant, le dernier ajouté en premier. ' + favOu() + '</p>';
    if (!a.length) return h + '<div class="cp-vide">' + favVideTxt() + '</div>';
    if (n) h += '<div class="cpd-fav-act"><button type="button" class="v2-btn v2-btn-primary cpd-fav-go" onclick="V2.comptoir.favorisAuPanier()">Tout mettre au panier (' + fr(Math.min(n, PANIER_MAX)) + ')</button>' +
      '<span class="cpd-fav-aide">Ensuite, « Créer la fiche » en bas de l\'écran en fait un document.</span></div>' + listePage(F.dans, favLigne, '');
    if (F.hors.length) {
      h += '<p class="cpd-lead cpd-fav-hors">' + (F.hors.length > 1 ? 'Ne sont plus dans notre catalogue :' : 'N\'est plus dans notre catalogue :') + '</p><div class="cpd-liste">';
      for (var i = 0; i < F.hors.length; i++) {
        h += '<div class="cpd-l cpd-l-off"><span class="cpd-tx"><span class="cpd-nm">' + esc(F.hors[i].d || 'Produit retiré') + '</span><span class="cpd-sb">code CIP ' + esc(F.hors[i].c) + '</span></span>' + boutonFav(F.hors[i].c) + '</div>';
      }
      h += '</div>';
    }
    return h;
  }
  // Après un geste (ou la lecture en base) : les étoiles visibles, le bouton de la fiche, la carte et le volet suivent sans redessiner l'écran.
  function majFavoris() {
    if (typeof document === 'undefined') return;
    var s = favSet(), b = document.querySelectorAll ? document.querySelectorAll('button.cp-fav[data-fav]') : [], i, on, lib;
    for (i = 0; i < b.length; i++) {
      on = !!s[b[i].getAttribute('data-fav')]; lib = on ? 'Retirer des favoris' : 'Ajouter aux favoris';
      b[i].className = 'cp-fav' + (on ? ' on' : ''); b[i].setAttribute('aria-pressed', String(on));
      b[i].setAttribute('aria-label', lib); b[i].setAttribute('title', lib); b[i].innerHTML = etoile(on);
    }
    var p = document.getElementById('cp-fav-pan'); if (p && C.cip) p.outerHTML = boutonFavPanneau(C.cip);
    var d = donnees(); if (!d) return;
    var hote = document.getElementById('cq1-fav-hote');
    if (hote) { hote.innerHTML = favCarte(d); if (hote.firstChild && hote.firstChild.style) hote.firstChild.style.animation = 'none'; }
    if (C.porte === 'fav') { var r = document.getElementById('cp-res'); if (r) r.innerHTML = favVolet(d); }
  }

  function rerender() { if (V2.route && V2.route.name === 'produits' && V2.render) V2.render(); }

  // ── Chargements à la demande ──────────────────────────────────
  function charger() {
    if (!V2.produits.catalogueIndex() && !D.catEtat && V2.loadFiles) {
      D.catEtat = 1;
      V2.loadFiles(['catcomplet']).then(function () { D.catEtat = 2; rerender(); });
    }
    chargerNat();
    if (!window.ETAB_PRICES && !D.etabEtat) {
      D.etabEtat = 1;
      var s = document.createElement('script');
      s.src = 'etab-prices-data.js?v=' + (window.__APPRO_V || '20260922o');
      s.async = true;
      s.onload = s.onerror = function () { D.etabEtat = 2; rerender(); };
      document.head.appendChild(s);
    }
  }

  // Même adresse que l'écran Appro : un seul téléchargement par jour. Partagé avec la recherche ⌘K
  // (22/10/2026) : une seule demande, quel que soit celui qui la fait en premier.
  function chargerNat() {
    if (D.natP) return D.natP;
    D.natEtat = 1;
    var jour = new Date().toISOString().slice(0, 10);
    D.natP = fetch('national.json?d=' + jour, { cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { D.nat = j || { data: {} }; D.natEtat = 2; rerender(); }, function () { D.nat = { data: {} }; D.natEtat = 3; rerender(); });
    return D.natP;
  }

  // ── 22/10/2026 — molécule manquante : la DCI de la base nationale ──
  // 4 769 produits du catalogue n'ont pas de molécule (ELIQUIS 5MG compris : « apixaban » ne le trouvait pas).
  // national.json en donne une pour 875 d'entre eux, mais UNE seule substance, même pour une association
  // (TRAMADOL/PARACÉTAMOL → « PARACÉTAMOL »), et dans un autre vocabulaire (« MÉSILATE DE DOXAZOSINE »).
  // On regarde donc les produits du catalogue qui ont DÉJÀ une molécule et la même DCI nationale :
  //   aucun → la DCI nationale devient la molécule ; tous la même → celle du catalogue (même rubrique) ;
  //   plusieurs → association probable : la DCI sert à la RECHERCHE, jamais au regroupement par molécule
  //   (sinon les clientes du tramadol/paracétamol gonfleraient celles du paracétamol).
  // Rend { cip: { dci, mol } } pour les seuls produits sans molécule ; mol vaut '' quand c'est ambigu.
  function repliMolecules(CAT, N) {
    var vues = {}, out = {}, c, n, k, m;
    for (c in CAT) {
      if (!Object.prototype.hasOwnProperty.call(CAT, c) || !CAT[c].mol || !(n = N[c]) || !n.d) continue;
      k = sansAccent(n.d).trim(); m = vues[k] || (vues[k] = {});
      if (!m[sansAccent(CAT[c].mol).trim()]) m[sansAccent(CAT[c].mol).trim()] = CAT[c].mol;
    }
    for (c in CAT) {
      if (!Object.prototype.hasOwnProperty.call(CAT, c) || CAT[c].mol || !(n = N[c]) || !n.d) continue;
      m = vues[sansAccent(n.d).trim()];
      k = m ? Object.keys(m) : [];
      out[c] = { dci: n.d, mol: k.length === 0 ? n.d : k.length === 1 ? m[k[0]] : '' };
    }
    return out;
  }
  // Calculé une fois par catalogue et par fichier national ; null tant que l'un des deux manque.
  function repli() {
    var CAT = V2.produits && V2.produits.catalogueIndex && V2.produits.catalogueIndex();
    if (!CAT || D.natEtat < 2) return null;
    // CAT._nrAjout : le Comptoir ajoute ensuite au même objet les NR hors catalogue (ajouterNrHorsCat).
    if (!D.repli || D.repliCat !== CAT || D.repliNat !== D.nat || D.repliNr !== !!CAT._nrAjout) {
      D.repli = repliMolecules(CAT, (D.nat && D.nat.data) || {}); D.repliCat = CAT; D.repliNat = D.nat; D.repliNr = !!CAT._nrAjout;
    }
    return D.repli;
  }

  // Ventes France mois par mois : 1,2 Mo, chargé seulement quand on en a besoin
  // (fiche d'un produit ouverte, ou tri par évolution de la part).
  function chargerFrance() {
    if (window.FRANCE_MOIS || D.frEtat) return;
    D.frEtat = 1;
    var s = document.createElement('script');
    s.src = 'france-mois-data.js?v=' + FRANCE_V;
    s.async = true;
    s.onload = s.onerror = function () { D.frEtat = 2; D.tend = null; rerender(); };
    document.head.appendChild(s);
  }

  // ── Mois par mois ─────────────────────────────────────────────
  function pad2(m) { return ('0' + m).slice(-2); }
  function zeros(n) { var a = [], i; for (i = 0; i < n; i++) a.push(0); return a; }

  // Nos boîtes et notre CA par produit, sur les mêmes mois complets que ventesAn().
  function ventesMois(mois) {
    var S = window.WML_SALES, i;
    if (!S || !S.length || !mois || !mois.length) return null;
    if (D.mensuel && D.mensuelRef === S && D.mensuelN === S.length) return D.mensuel;
    var pos = {}, q = {}, ca = {}, n = mois.length;
    for (i = 0; i < n; i++) pos[mois[i]] = i;
    for (i = 0; i < S.length; i++) {
      var r = S[i], k = pos[r[1]];
      if (k === undefined || !(r[4] > 0)) continue;
      var c = String(r[3]);
      if (!q[c]) { q[c] = zeros(n); ca[c] = zeros(n); }
      q[c][k] += r[4];
      ca[c][k] += +r[6] || 0;
    }
    D.mensuel = { mois: mois.slice(), q: q, ca: ca };
    D.mensuelRef = S; D.mensuelN = S.length; D.frPos = null;
    return D.mensuel;
  }

  // Pour chacun de nos mois : sa position dans la série France (-1 si pas encore publié).
  function frPos(VM) {
    var F = window.FRANCE_MOIS;
    if (!F) return null;
    if (D.frPos && D.frPosRef === F) return D.frPos;
    var out = [], i;
    for (i = 0; i < VM.mois.length; i++) out.push(F.meta.mois.indexOf(anneeDe(VM.mois[i]) + '-' + pad2(moisCal(VM.mois[i]))));
    D.frPos = out; D.frPosRef = F;
    return out;
  }

  // Notre part sur les premiers mois comparables face aux derniers (3 et 3 au plus).
  function tendPart(q, fm, posF) {
    var idx = [], i;
    for (i = 0; i < q.length; i++) if (posF[i] >= 0 && fm[posF[i]] > 0) idx.push(i);
    var k = Math.min(3, Math.floor(idx.length / 2));
    if (k < 1) return null;
    var q1 = 0, f1 = 0, q2 = 0, f2 = 0;
    for (i = 0; i < k; i++) {
      q1 += q[idx[i]]; f1 += fm[posF[idx[i]]];
      q2 += q[idx[idx.length - 1 - i]]; f2 += fm[posF[idx[idx.length - 1 - i]]];
    }
    return { debut: q1 / f1, fin: q2 / f2, q1: q1, q2: q2, F1: f1, F2: f2,
             a: idx[0], b: idx[k - 1], c: idx[idx.length - k], d: idx[idx.length - 1] };
  }

  function evolution(cip) {
    var d = D.cache, VM = d && ventesMois(d.mois), i;
    if (!VM) return null;
    var F = window.FRANCE_MOIS, n = VM.mois.length, posF = frPos(VM) || [];
    var q = VM.q[cip] || zeros(n), ca = VM.ca[cip] || zeros(n);
    var fm = (F && F.data[cip]) || null, frm = [], part = [];
    for (i = 0; i < n; i++) {
      var v = (fm && posF[i] >= 0) ? fm[posF[i]] : null;
      frm.push(v); part.push(v > 0 ? q[i] / v : null);
    }
    var f25 = [], f26 = [], y0 = 0, y1 = 0, nb = 0, dern = 0, ANNEE = anneeRef();
    if (fm) {
      for (i = 1; i <= 12; i++) {
        var a = F.meta.mois.indexOf((ANNEE - 1) + '-' + pad2(i)), b = F.meta.mois.indexOf(ANNEE + '-' + pad2(i));
        f25.push(a >= 0 ? fm[a] : null); f26.push(b >= 0 ? fm[b] : null);
        if (a >= 0 && b >= 0) { y0 += fm[a]; y1 += fm[b]; nb++; dern = i; }
      }
    }
    var k = Math.min(3, Math.floor(n / 2)), v1 = 0, v2 = 0;
    for (i = 0; i < k; i++) { v1 += q[i]; v2 += q[n - 1 - i]; }
    return { mois: VM.mois, q: q, ca: ca, fr: frm, part: part, f25: f25, f26: f26, an: ANNEE, aFrance: !!fm,
             k: k, v1: v1, v2: v2, tp: fm ? tendPart(q, fm, posF) : null,
             yoy: y0 > 0 ? y1 / y0 - 1 : null, y1: y1, yoyMois: nb, yoyDern: dern };
  }

  // Évolution de notre part, pour trier le catalogue. Sous ces planchers (10 boîtes de
  // notre côté, 1 000 en France, sur chaque période), une variation n'est que du bruit.
  // r = variation relative de la part (affichée) ; g = boîtes gagnées ou perdues sur la
  // dernière période face à la part du début (le tri) : un +900 % sur 12 boîtes ne doit
  // pas passer devant un +20 % sur un best-seller.
  function tendances() {
    var d = D.cache, F = window.FRANCE_MOIS, VM = d && ventesMois(d.mois);
    if (!F || !VM) return null;
    if (D.tend && D.tendSig === D.sig) return D.tend;
    var posF = frPos(VM), out = {}, c;
    for (c in VM.q) {
      if (!Object.prototype.hasOwnProperty.call(VM.q, c) || !F.data[c]) continue;
      var t = tendPart(VM.q[c], F.data[c], posF);
      if (t && t.q1 >= 10 && t.q2 >= 10 && t.F1 >= 1000 && t.F2 >= 1000) out[c] = { r: t.fin / t.debut - 1, g: (t.fin - t.debut) * t.F2 };
    }
    D.tend = out; D.tendSig = D.sig;
    return out;
  }

  // ── Nos ventes annualisées, sur les mois COMPLETS ─────────────
  function ventesAn() {
    var S = window.WML_SALES, an = {}, garde = {}, mois = [], i, c;
    if (!S || !S.length) return { an: an, mois: mois };
    if (V2.approMoisRetenus) mois = V2.approMoisRetenus(S);
    else {
      var vus = {};
      for (i = 0; i < S.length; i++) if (S[i][1] >= 1) vus[S[i][1]] = 1;
      mois = Object.keys(vus).map(Number).sort(function (a, b) { return a - b; });
    }
    for (i = 0; i < mois.length; i++) garde[mois[i]] = 1;
    for (i = 0; i < S.length; i++) {
      var r = S[i], q = r[4] || 0;
      if (q <= 0 || !garde[r[1]]) continue;
      c = String(r[3]);
      an[c] = (an[c] || 0) + q;
    }
    var n = mois.length || 1;
    for (c in an) if (Object.prototype.hasOwnProperty.call(an, c)) an[c] = an[c] / n * 12;
    return { an: an, mois: mois };
  }

  // ── Le catalogue enrichi ──────────────────────────────────────
  // NR tenus par un établissement mais absents du catalogue (arrêté de juin) :
  // generate_etab_prices.py les donne, avec leur nature sûre (AFMCODE).
  function ajouterNrHorsCat(CAT) {
    var X = window.ETAB_PRICES && window.ETAB_PRICES.nrHorsCat, A = (window.ETAB_PRICES && window.ETAB_PRICES.all) || {}, c;
    if (!X || CAT._nrAjout) return;
    for (c in X) {
      if (Object.prototype.hasOwnProperty.call(X, c) && !CAT[c]) {
        var a = A[c] || [0, 0];
        CAT[c] = { c: c, cip: c, d: X[c][0], labo: X[c][1] || '', mol: '', f: 'nr', ppht: +a[0] || 0, net: 0,
                   stock: Math.max(0, +a[1] || 0), mitm: false, n: 0 };
      }
    }
    Object.defineProperty(CAT, '_nrAjout', { value: true });
  }

  function donnees() {
    var CAT = V2.produits.catalogueIndex();
    if (!CAT || D.natEtat < 2) return null;
    ajouterNrHorsCat(CAT);
    var S = window.WML_SALES;
    var sig = (S ? S.length : 0) + '|' + D.natEtat + '|' + (window.ETAB_PRICES ? 1 : 0) + '|' + C.top +
      '|' + (window.PROD_STATS || []).length + '|' + (window.BENCHMARK || []).length + '|' + (window.SAGITTA_SHORTLIST ? 1 : 0) +
      '|' + (V2.produits.rupturesEtat ? V2.produits.rupturesEtat() : 0);
    if (D.cache && D.sig === sig) return D.cache;

    var N = (D.nat && D.nat.data) || {}, V = ventesAn(), STK = stockIP();
    // Rupture : relevé ANSM du jour (v2-produits.js), plus ruptures-data.js figé au 06/07/2026.
    var enRupture = V2.produits.enRupture || function () { return false; };
    var c, i;

    // Part moyenne : reprend v2-appro.js::partGlobale (stock connu ∪ produits mouvants).
    var ip = 0, nat = 0, setP = {};
    for (c in N) {
      if (!Object.prototype.hasOwnProperty.call(N, c) || !(N[c] && N[c].v > 0)) continue;
      var a = V.an[c] || 0;
      if (!Object.prototype.hasOwnProperty.call(STK, c) && a / 12 < MINVEL) continue;
      ip += a; nat += N[c].v; setP[c] = 1;
    }
    var partMoy = nat > 0 ? ip / nat : 0;

    var rangs = {}, tri = [];
    for (c in N) if (Object.prototype.hasOwnProperty.call(N, c) && N[c] && N[c].v > 0) tri.push(c);
    tri.sort(function (x, y) { return N[y].v - N[x].v; });
    for (i = 0; i < tri.length; i++) rangs[tri[i]] = i + 1;

    var PS = {}, P = window.PROD_STATS || [];
    for (i = 0; i < P.length; i++) PS[String(P[i].c)] = P[i];
    var EP = (window.ETAB_PRICES && window.ETAB_PRICES.prices) || null;
    var TAR = (window.ETAB_PRICES && window.ETAB_PRICES.tarif) || {};
    var ALL = (window.ETAB_PRICES && window.ETAB_PRICES.all) || {};
    var M = window.V2PRODUITS, porte = function (f) { return M ? M.porteAbandon(f) : String(f || '').indexOf('pr_') === 0; };
    var RM = repli() || {};   // 22/10/2026 : molécule manquante → DCI nationale

    var lignes = [], nDetail = 0;
    for (c in CAT) {
      if (!Object.prototype.hasOwnProperty.call(CAT, c)) continue;
      var o = CAT[c], ps = PS[c], rm = RM[c];
      var fam = (ps && ps.f) || o.f;
      var ppht = +(ps && ps.ppht) || +o.ppht || 0;
      // NR : le tarif de la dernière extraction (15/09) remplace celui de juin. Un écart
      // hors de ×0,2–×5 ressemble à une erreur de saisie (INFRACYANINE 100,43 → 0,30) :
      // dans le doute, on garde l'ancien.
      var tar = +TAR[c] || 0;
      if (fam === 'nr' && tar > 0 && (!(ppht > 0) || (tar / ppht > 0.2 && tar / ppht < 5))) ppht = tar;
      else tar = 0;
      if (fam === 'nr' && !(ppht > 0) && ALL[c]) ppht = +ALL[c][0] || 0;
      var net = +(ps && ps.net) || +o.net || 0;
      // 06/11/2026 — Biosimilaire remboursé : abandon au barème des princeps (Will). Remboursé = règle de la fiche
      // (V2.estRemboursable) ; null si inconnu → hors calcul. Sans prix réseau, le catalogue le met à net = PPHT
      // par sa propre règle : on applique le barème, comme le catalogue le fait pour un princeps.
      var remb = fam === 'biosim' ? (V2.estRemboursable ? V2.estRemboursable(c) : null) : null;
      var bar = M && M.bareme ? M.bareme : V2.abandonBareme;
      if (remb === true && ppht > 0 && !(+(ps && ps.net) > 0) && bar) net = ppht - bar(ppht);
      var lib = (ps && ps.d) || o.d || ('CIP ' + c);
      var n = N[c], vente = V.an[c] || 0, rg = rangs[c] || 0;
      var part = (n && n.v > 0) ? vente / n.v : null;
      var ecart = (n && n.v > 0 && partMoy > 0) ? Math.max(0, n.v * partMoy - vente) : 0;
      var opp = !!(rg && rg <= C.top && part !== null && part < partMoy);
      var etab = null;
      if (EP) {
        for (i = 0; i < ETABS.length; i++) {
          var x = EP[ETABS[i]] && EP[ETABS[i]][c];
          if (x) { etab = etab || {}; etab[ETABS[i]] = Math.max(0, +x[1] || 0); }
        }
        // Un site absent reste undefined (« non communiqué ») : l'extraction de
        // septembre ne couvre que 5 sites, un 0 inventé y lirait une rupture.
      }
      if (etab) nDetail++;
      var stk = 0;
      if (etab) { for (i in etab) if (Object.prototype.hasOwnProperty.call(etab, i)) stk += etab[i]; }
      lignes.push({
        cip: c, d: lib, labo: o.labo || '', mol: o.mol || (rm && rm.mol) || '', f: fam,
        ppht: ppht, net: net, tar: tar,
        // Prix affiché : un NR se présente à son tarif (le net réseau n'est qu'un
        // prix moyen facturé) ; le reste, au prix net.
        prix: fam === 'nr' ? (ppht || net) : net,
        ab: ((porte(fam) || remb === true) && ppht > 0 && net > 0 && net < ppht) ? ppht - net : null, remb: remb,
        // Le fichier de stock porte des valeurs négatives (-367, -1 149…) :
        // bornées à 0, comme dans l'écran Appro.
        // Détail par site connu : il est plus récent que le consolidé (début septembre).
        stock: etab ? stk : Math.max(0, Object.prototype.hasOwnProperty.call(STK, c) ? (+STK[c] || 0) : (+o.stock || 0)),
        rupt: enRupture(c), an: vente, rang: rg, part: part, france: n ? n.v : 0,
        ecart: ecart, pot: opp ? ecart * (net > 0 ? net : ppht) : 0, opp: opp, etab: etab,
        hay: sansAccent(lib + ' ' + c + ' ' + (o.labo || '') + ' ' + (o.mol || '') + (rm ? ' ' + rm.dci : ''))
      });
    }
    D.cache = { lignes: lignes, rangs: rangs, partMoy: partMoy, setPart: setP, natTot: nat, mois: V.mois, nDetail: nDetail,
                natGen: D.nat && D.nat.generated, parCip: null };
    D.cache.parCip = {};
    for (i = 0; i < lignes.length; i++) D.cache.parCip[lignes[i].cip] = lignes[i];
    D.sig = sig;
    return D.cache;
  }

  // ── « À qui le proposer » : la liste par officine, retournée par produit ──
  // Même primitive que la vue Client (listingOfficine). ~0,6 s pour tout le
  // réseau : calculé une fois, après le premier affichage.
  function aQui() {
    var idx = V2.produits.index();
    if (!idx || !(V2.sales || []).length) return null;
    if (D.aqui && D.aquiIdx === idx) return D.aqui;
    if (D.aquiEtat === 1) return null;
    D.aquiEtat = 1;
    setTimeout(function () {
      var M = window.V2PRODUITS, par = {}, id, i, stk = stockIP();
      if (M) {
        for (id in idx.officines) {
          if (!Object.prototype.hasOwnProperty.call(idx.officines, id)) continue;
          if (V2.voitVentesDe && !V2.voitVentesDe(id)) continue;   // 24/09/2026 — confidentialité : ses officines seulement
          var r = M.listingOfficine(idx, id, { stock: stk, garantirMin: false, exigerStock: false });
          for (i = 0; i < r.lignes.length; i++) {
            var l = r.lignes[i];
            (par[l.cip] || (par[l.cip] = [])).push({
              id: id, peers: l.peers, n: r.nbConfreres, pot: l.potentiel,
              grp: !!(r.groupe && r.groupe.type === 'groupement')
            });
          }
        }
        for (id in par) if (Object.prototype.hasOwnProperty.call(par, id)) par[id].sort(function (a, b) { return b.pot - a.pot; });
      }
      D.aqui = par; D.aquiIdx = idx; D.aquiEtat = 2;
      rerender();
    }, 40);
    return null;
  }
  function officine(id) {
    if (!D.noms || D.nomsN !== (V2.pharmacies || []).length) {
      D.noms = {}; D.nomsN = (V2.pharmacies || []).length;
      (V2.pharmacies || []).forEach(function (p) { D.noms[String(p.id)] = p; });
    }
    return D.noms[String(id)] || null;
  }

  // ── Filtres et tri ────────────────────────────────────────────
  function filtrees(L) {
    var q = sansAccent(C.q).trim(), out = [], i, tr = C.porte === null || C.porte === 'trouver';   // 09/11/2026 : « Trouver un produit » cherche dans tout le catalogue, du plus vendu au moins vendu
    for (i = 0; i < L.length; i++) {
      var l = L[i];
      // « Au panier » montre TOUT le panier : les autres filtres ne doivent pas en cacher une partie.
      if (C.panier && !tr) { if (sel()[l.cip]) out.push(l); continue; }
      if (C.fam !== 'all' && l.f !== C.fam) continue;
      if (C.opp && !l.opp && !tr) continue;
      if (C.stock && !(l.stock > 0) && !tr) continue;
      if (q && l.hay.indexOf(q) < 0) continue;
      out.push(l);
    }
    var t = tr ? 'rang' : C.tri, TD = (t === 'hausse' || t === 'baisse') ? tendances() : null;
    out.sort(function (a, b) {
      if (TD) {
        var ta = TD[a.cip], tb = TD[b.cip];
        if (ta === undefined || tb === undefined) return ((ta === undefined) - (tb === undefined)) || (b.an - a.an);
        return t === 'hausse' ? tb.g - ta.g : ta.g - tb.g;
      }
      if (t === 'rang') return (a.rang || 1e9) - (b.rang || 1e9);
      if (t === 'ventes') return b.an - a.an;
      if (t === 'az') return a.d < b.d ? -1 : a.d > b.d ? 1 : 0;
      return (b.pot - a.pot) || (b.an - a.an);
    });
    return out;
  }

  // ── 21/10/2026 — « Déjà commandé par » : qui a déjà commandé ce produit (ou cette molécule) ──
  // Fonctions pures (testées sans écran). Une ligne de ventes : [officine, mois, commercial, cip, boîtes, pu, CA].
  // 🔴 Confidentialité (direction) : les officines fictives « 0 » / « 0E » (reste du réseau) ne se comptent jamais,
  // et un commercial restreint ne voit que SES officines (V2.voitVentesDe) — on reçoit ces deux règles en paramètres,
  // on n'en réécrit aucune. Boîtes ≤ 0 ignorées.
  function indexCommandes(sales, voit, estReste) {
    var par = {}, vu = {}, debut = 0, fin = 0, i;
    for (i = 0; i < (sales ? sales.length : 0); i++) {
      var r = sales[i], q = r[4];
      if (!(q > 0)) continue;
      var id = String(r[0]);
      if (estReste && estReste(id)) continue;
      var ok = vu[id];
      if (ok === undefined) ok = vu[id] = !voit || !!voit(id);
      if (!ok) continue;
      var m = r[1], c = String(r[3]);
      if (!debut || m < debut) debut = m;
      if (m > fin) fin = m;
      var o = par[c] || (par[c] = {}), e = o[id];
      if (!e) o[id] = [q, m]; else { e[0] += q; if (m > e[1]) e[1] = m; }
    }
    return { par: par, debut: debut, fin: fin };
  }
  // cips = { cip: 1, … } ; rend [{ id, q, dern }] par boîtes décroissantes (à égalité : dernière commande la plus récente).
  function listerCommandes(IX, cips) {
    var tot = {}, c, id, out = [];
    for (c in cips) {
      if (!Object.prototype.hasOwnProperty.call(cips, c) || !IX.par[c]) continue;
      for (id in IX.par[c]) {
        if (!Object.prototype.hasOwnProperty.call(IX.par[c], id)) continue;
        var e = IX.par[c][id], t = tot[id];
        if (!t) tot[id] = { id: id, q: e[0], dern: e[1] }; else { t.q += e[0]; if (e[1] > t.dern) t.dern = e[1]; }
      }
    }
    for (id in tot) if (Object.prototype.hasOwnProperty.call(tot, id)) out.push(tot[id]);
    out.sort(function (a, b) { return (b.q - a.q) || (b.dern - a.dern) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0); });
    return out;
  }
  // Calculé une seule fois par jeu de ventes (et par utilisateur : le périmètre en dépend), comme D.mensuel.
  function commandes() {
    var S = window.WML_SALES;
    if (!S || !S.length) return null;
    if (D.cmd && D.cmd.ref === S && D.cmd.n === S.length && D.cmd.user === V2.user) return D.cmd.ix;
    var ix = indexCommandes(S, V2.voitVentesDe ? function (id) { return V2.voitVentesDe(id); } : null, V2.estReste ? function (id) { return V2.estReste(id); } : null);
    D.cmd = { ref: S, n: S.length, user: V2.user, ix: ix };
    return ix;
  }
  // Molécule (normalisée) → tous les CIP du catalogue qui la portent.
  function molCips(d) {
    if (D.molCips && D.molCipsRef === d) return D.molCips;
    var m = {}, i, L = d.lignes;
    for (i = 0; i < L.length; i++) {
      var k = sansAccent(L[i].mol).trim();
      if (k) (m[k] || (m[k] = [])).push(L[i].cip);
    }
    D.molCips = m; D.molCipsRef = d;
    return m;
  }
  // Le produit le plus vendu (nos boîtes par an) d'une molécule.
  function topDeMolecule(d, mol) {
    var g = molCips(d)[sansAccent(mol).trim()] || [], best = null, i;
    for (i = 0; i < g.length; i++) {
      var l = d.parCip[g[i]];
      if (l && (!best || l.an > best.an)) best = l;
    }
    return best ? best.cip : null;
  }
  function moisLib(m) { return MOIS_C[moisCal(m) - 1] + ' ' + anneeDe(m); }

  // ═══════════════════════════════════════════════════════════════
  // SOCLE DE CALCUL du panneau produit (22/10/2026) — spec : SPEC-DONNEES.md
  // Les designers n'ont rien à recalculer : ils affichent V2.comptoir.stats(l, d).
  // Tout ce qui est « calcul » est pur (aucun accès à l'écran ni au réseau) et testé : V2.comptoir._calc.
  // ═══════════════════════════════════════════════════════════════
  var MG_TAUX = 0.0693, MG_PLAF = 32.50, SEUIL_HAUT = 468.97;     // marge grossiste réglementée : 6,93 %, plafond 32,50 €
  var PLANCHER_MG = { 2026: 0.30, 2027: 0.22 };                    // plancher par boîte (arrêté du 3/8/2026 : 0,22 € dès le 20/01/2027)
  var FORFAIT_FROID = { 2026: 0.63, 2027: 0.80 };                  // forfait chaîne du froid, jamais partagé avec l'officine
  // Marge officine réglementée (annexe I-2, lissée) : [borne basse, borne haute, taux] sur le prix fabricant HT.
  var TRANCHES_OFFICINE = [[0, 1.91, 0.10], [1.91, 22.90, 0.07], [22.90, 150, 0.055], [150, 1930, 0.05]];
  var FAM_PRINCEPS = { pr_low: 1, pr_mid: 1, pr_high: 1 };         // princeps remboursables ; + biosimilaires remboursés (remb === true, 06/11/2026)
  var JOURS_ALERTE_PRIX = 180, ECART_CATALOGUE = 0.02, JOURS_RAPPEL = 365;
  var FICHIERS = {
    prixFuturs: 'prix-futurs.json', prixArchive: 'prix-futurs-archive.json', generiques: 'generiques-bdpm.json',
    ema: 'ema-generiques.json', regional: 'marche-regional.json', previsions: 'previsions.json',
    ansm: 'ansm-dispo.json', rappels: 'rappels-lots.json', has: 'has-avis.json'
  };

  function anBareme(an) { return an >= 2027 ? 2027 : 2026; }
  // Prix fabricant HT depuis le prix grossiste HT du catalogue : le barème grossiste, à l'envers.
  // La bascule se calcule (plancher / taux), jamais avec l'arrondi 4,33.
  function pfhtDepuisPpht(ppht, froid) {
    var p = +ppht, pl = PLANCHER_MG[2026], base, r;
    if (!(p > 0)) return null;
    base = p - (froid ? FORFAIT_FROID[2026] : 0);
    if (!(base > 0)) return null;
    if (base <= pl + pl / MG_TAUX) r = base - pl;
    else if (base <= SEUIL_HAUT * (1 + MG_TAUX)) r = base / (1 + MG_TAUX);
    else r = base - MG_TAUX * SEUIL_HAUT;
    return r > 0 ? r : null;
  }
  // Marge grossiste réglementée par boîte : borne entre le plancher et 32,50 €, + forfait froid si chaîne du froid.
  function margeGrossiste(pfht, an, froid) {
    var a = anBareme(an), m;
    if (!(pfht > 0)) return null;
    m = Math.min(Math.max(PLANCHER_MG[a], MG_TAUX * Math.min(pfht, SEUIL_HAUT)), MG_PLAF);
    return froid ? m + FORFAIT_FROID[a] : m;
  }
  // Marge officine réglementée (hors honoraires de dispensation), inchangée en 2027.
  function margeOfficine(pfht) {
    var s = 0, i, t, x = +pfht;
    if (!(x > 0)) return null;
    for (i = 0; i < TRANCHES_OFFICINE.length; i++) {
      t = TRANCHES_OFFICINE[i];
      if (x > t[0]) s += (Math.min(x, t[1]) - t[0]) * t[2];
    }
    return s;
  }
  // L'abandon de marge suit la marge grossiste (hors forfait froid) : même taux, nouveau plancher.
  function abandon2027(ab26, pfht) {
    var a = margeGrossiste(pfht, 2026, false), b = margeGrossiste(pfht, 2027, false);
    if (ab26 == null || !(a > 0) || !(b > 0)) return null;
    return ab26 * b / a;
  }
  // Gain de l'officine sur une boîte achetée chez nous = marge réglementée + abandon de marge.
  // Princeps remboursables, et biosimilaires remboursés (remb === true) : Will, 06/11/2026, « barème princeps ».
  // Ailleurs applicable:false (jamais 0 €).
  function margePharmacien(fam, pfht, ab26, remb) {
    var reg, a27, t26, t27;
    if (!(FAM_PRINCEPS[fam] || (fam === 'biosim' && remb === true)) || !(pfht > 0)) return { applicable: false };
    reg = margeOfficine(pfht);
    a27 = abandon2027(ab26, pfht);
    t26 = reg + (ab26 || 0);
    t27 = reg + (a27 || 0);
    // Un abandon au-dessus de notre règle (60 % de la marge grossiste) : son niveau 2027 n'est qu'une estimation.
    // Offre du laboratoire pour Doliprane, Dafalgan, Kardégic ; cause inconnue pour les autres (141 au 22/10) :
    // la note affichée n'en affirme aucune (choix de Will, 22/10/2026).
    var std = 0.6 * margeGrossiste(pfht, 2026, false);
    return { applicable: true, reglementee: reg, abandon26: ab26 == null ? null : ab26, abandon27: a27,
             total26: t26, total27: t27, delta: t27 - t26, sansAbandon: ab26 == null,
             abandonEstime: a27 != null && std > 0 && ab26 > std * 1.05 + 0.01 };
  }
  // 27/10/2026 — Un nouveau prix public publié au JO change la marge pharmacien. Avant, la marge 2027 reposait sur le
  // prix du catalogue : ELIQUIS 5MG annonçait 5,30 €, « autant en 2027 », à cinq jours d'une baisse de 52 % (≈ 2,75 €).
  // Choix de Will : recalculer au nouveau prix. La marge réglementée est exacte (prix fabricant HT de l'avis) ;
  // l'abandon de marge garde sa part de la marge grossiste d'aujourd'hui : c'est une estimation.
  function margeAuPrix(fam, pfht, ab26, pfhtNouveau, remb) {
    var a = margeGrossiste(pfht, 2026, false), b = margeGrossiste(pfhtNouveau, 2026, false);
    return margePharmacien(fam, pfhtNouveau, ab26 == null || !(a > 0) || !(b > 0) ? null : ab26 * b / a, remb);
  }
  // Le prix JO qui compte pour la marge : la baisse en vigueur que le catalogue n'a pas encore prise (enVigueur),
  // et le prochain changement annoncé avec son prix fabricant (prochain). null si le catalogue fait foi.
  function prixJO(alerte) {
    var ev = alerte ? alerte.evenements : [], out = { enVigueur: null, prochain: null }, i;
    for (i = 0; i < ev.length; i++) {
      if (ev[i].aVenir) { if (ev[i].pfht > 0) out.prochain = ev[i]; }   // tri décroissant : le dernier vu est le plus proche
      else if (!out.enVigueur) out.enVigueur = ev[i];                   // le plus récent en vigueur
    }
    if (!alerte || !alerte.catalogueEnRetard) out.enVigueur = null;
    return out.enVigueur || out.prochain ? out : null;
  }

  function jourIso(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function ajouterJours(d, n) { var x = new Date(d.getTime()); x.setDate(x.getDate() + n); return x; }

  // Alertes de prix public (JO / CEPS) d'un CIP : baisses et hausses (jamais « stable »), passées depuis moins
  // de 180 jours ou à venir. futurs / archive = contenu des deux fichiers (ou null). pfhtCat = prix fabricant HT reconstruit.
  function alertesPrix(cip, futurs, archive, now, pfhtCat) {
    var src = [], vus = {}, ev = [], i, e, k, lim = jourIso(ajouterJours(now, -JOURS_ALERTE_PRIX)), auj = jourIso(now);
    if (futurs && futurs.changes) src = src.concat(futurs.changes);
    if (archive && archive.evenements) src = src.concat(archive.evenements);
    for (i = 0; i < src.length; i++) {
      e = src[i];
      if (!e || String(e.c) !== String(cip) || (e.sens !== 'baisse' && e.sens !== 'hausse') || !e.date_effet) continue;
      if (e.date_effet < lim) continue;
      k = e.sens + '|' + e.date_effet;
      if (vus[k]) continue;
      vus[k] = 1;
      ev.push({ sens: e.sens, ancienTtc: e.ancien_ttc == null ? null : +e.ancien_ttc, nouveauTtc: e.ppttc == null ? null : +e.ppttc,
                pfht: e.pfht == null ? null : +e.pfht, dateEffet: e.date_effet, aVenir: e.date_effet > auj });
    }
    ev.sort(function (a, b) { return a.dateEffet < b.dateEffet ? 1 : a.dateEffet > b.dateEffet ? -1 : 0; });
    // Le catalogue ne suit pas toujours : une baisse déjà en vigueur dont le prix fabricant est inférieur de plus de 2 %
    // à celui du catalogue n'est pas encore dans le prix affiché. Un catalogue déjà au niveau du nouveau prix, ou
    // dessous (BOSUTINIB ZEN, VARENICLINE TVC, 22/10/2026), n'est pas en retard.
    var retard = false, ecart = null;
    for (i = 0; i < ev.length; i++) {
      if (!ev[i].aVenir) {
        if (ev[i].sens === 'baisse' && ev[i].pfht > 0 && pfhtCat > 0) {
          ecart = ev[i].pfht / pfhtCat - 1;
          retard = ecart < -ECART_CATALOGUE;
        }
        break;   // seule la plus récente des alertes en vigueur compte
      }
    }
    return { evenements: ev, catalogueEnRetard: retard, ecartPfht: ecart };
  }

  // Statut générique : « nouveau » (+ date) si le CIP est dans un groupe apparu au dernier passage, « commercialise »
  // si un générique est commercialisé pour ce princeps, « repertoire » si seul le groupe est inscrit (national g = 1).
  function statutGenerique(cip, gen, natEntree) {
    var out = { statut: 'aucun', depuis: null }, i, g, c = String(cip);
    if (!gen && !natEntree) return null;
    if (gen) {
      for (i = 0; i < (gen.newGeneric || []).length; i++) {
        g = gen.newGeneric[i];
        if ((g.cips || []).indexOf(c) >= 0) { out.statut = 'nouveau'; out.depuis = g.since || null; return out; }
      }
      if ((gen.princepsWithGeneric || []).indexOf(c) >= 0) { out.statut = 'commercialise'; return out; }
    }
    if (natEntree && +natEntree.g === 1) out.statut = 'repertoire';
    return out;
  }
  // Génériques / biosimilaires en approche (EMA) : entrées dont la DCI est la molécule du produit.
  function emaPourMolecule(ema, mol) {
    var m = sansAccent(mol).trim(), jetons, out = [], i, e, k;
    if (!ema || !ema.items) return null;
    if (!m) return [];
    jetons = m.split(/[\/+,]/).map(function (x) { return x.trim(); }).filter(Boolean);
    for (i = 0; i < ema.items.length; i++) {
      e = ema.items[i]; k = sansAccent(e.inn).trim();
      if (k && (k === m || jetons.indexOf(k) >= 0)) out.push({ nom: e.name || '', type: e.type || '', statut: e.status || '', date: e.opinion || e.amm || null });
    }
    return out;
  }

  // Rupture / tension ANSM d'un CIP : la plus grave d'abord.
  function ansmPourCip(ansm, cip) {
    var best = null, rang = -1, i, it, r, c = String(cip);
    if (!ansm || !ansm.items) return null;
    for (i = 0; i < ansm.items.length; i++) {
      it = ansm.items[i];
      if ((it.cips || []).indexOf(c) < 0) continue;
      r = /Rupture/.test(it.st) ? 3 : /Tension/.test(it.st) ? 2 : 1;
      if (r > rang) { rang = r; best = it; }
    }
    return best ? { statut: String(best.st || ''), retour: best.retour && (best.retour.iso || best.retour.raw) || null,
                    retourTexte: best.retour && best.retour.raw || null, depuis: best.since || null, maj: best.maj || null } : null;
  }
  // Rappel de lot de moins de 12 mois (le plus récent).
  function rappelPourCip(rap, cip, now) {
    var lim = jourIso(ajouterJours(now, -JOURS_RAPPEL)), best = null, i, it, c = String(cip);
    if (!rap || !rap.items) return null;
    for (i = 0; i < rap.items.length; i++) {
      it = rap.items[i];
      if ((it.cips || []).indexOf(c) < 0 || !it.d || it.d < lim) continue;
      if (!best || it.d > best.d) best = it;
    }
    return best ? { date: best.d, titre: best.t || '', motif: best.motif || '', nbLots: (best.lots || []).length } : null;
  }
  // Dernier avis HAS (SMR / ASMR) d'un CIP.
  function hasPourCip(has, cip) {
    var best = null, i, it, c = String(cip);
    if (!has || !has.items) return null;
    for (i = 0; i < has.items.length; i++) {
      it = has.items[i];
      if ((it.cips || []).indexOf(c) < 0) continue;
      if (!best || String(it.date || '') > String(best.date || '')) best = it;
    }
    return best ? { smr: best.smr || '', asmr: best.asmr || '', date: best.date || null, motif: best.motif || '' } : null;
  }

  // Prévisions (previsions.json) : [m3,b3,h3, m6,b6,h6, m12,b12,h12, bascule, fiable] ; 100 = rythme des 3 derniers mois.
  function previsionsPourCip(prev, cip) {
    var v = prev && prev.data && prev.data[String(cip)];
    if (!v) return null;
    return { m3: v[0], b3: v[1], h3: v[2], m6: v[3], b6: v[4], h6: v[5], m12: v[6], b12: v[7], h12: v[8],
             bascule: v[9], fiable: +v[10] === 1, dernierMois: prev.dernier_mois_reel || null };
  }
  // Mois le plus fort / le plus faible depuis les 12 indices saisonniers (national.json, champ s).
  function saisonDe(s) {
    var i, hi = 0, lo = 0;
    if (!s || s.length !== 12) return null;
    for (i = 1; i < 12; i++) { if (s[i] > s[hi]) hi = i; if (s[i] < s[lo]) lo = i; }
    return { moisFort: hi + 1, moisFaible: lo + 1, indices: s.slice() };
  }

  // Nos ventes d'un CIP sur les mois donnés : boîtes, CA HT, clientes (hors « reste du réseau »),
  // et, si on le demande, le détail par commercial (trié par CA). Ligne : [officine, mois, commercial, cip, boîtes, pu, CA].
  function ventesProduit(S, cip, mois, estReste, avecComm, voit) {
    var garde = {}, i, r, q, id, nom, c, ids = {}, res = { boites: 0, ca: 0, clientes: 0, comm: null }, cm = avecComm ? {} : null, k;
    for (i = 0; i < mois.length; i++) garde[mois[i]] = 1;
    for (i = 0; i < S.length; i++) {
      r = S[i];
      if (r[3] !== cip && String(r[3]) !== cip) continue;
      q = r[4];
      if (!(q > 0) || !garde[r[1]]) continue;
      res.boites += q; res.ca += +r[6] || 0;
      id = String(r[0]);
      // Les clientes comptées sont celles que l'utilisateur a le droit de voir (agrégats boîtes et CA : tout le réseau).
      if (!(estReste && estReste(id)) && (!voit || voit(id))) ids[id] = 1;
      if (cm) {
        nom = r[2];
        if (!nom) continue;
        c = cm[nom] || (cm[nom] = { nom: nom, boites: 0, ca: 0, ids: {} });
        c.boites += q; c.ca += +r[6] || 0;
        if (!(estReste && estReste(id)) && (!voit || voit(id))) c.ids[id] = 1;
      }
    }
    res.clientes = Object.keys(ids).length;
    if (cm) {
      res.comm = [];
      for (k in cm) if (Object.prototype.hasOwnProperty.call(cm, k)) res.comm.push({ nom: cm[k].nom, boites: cm[k].boites, ca: cm[k].ca, clientes: Object.keys(cm[k].ids).length });
      res.comm.sort(function (a, b) { return (b.ca - a.ca) || (b.boites - a.boites); });
    }
    return res;
  }

  // ── Chargement à la demande, une seule fois par fichier ──
  // Un fichier absent ou en erreur donne simplement « donnée indisponible » (état 3) : jamais d'exception.
  function planRerender() {
    if (D.rr) return;
    D.rr = setTimeout(function () { D.rr = null; if (C.cip || C.porte === null || C.porte === 'trouver' || C.porte === 'change' || C.porte === 'fav') rerender(); }, 60);   // 09/11/2026 : les portes et « Ce qui change » lisent aussi ces fichiers
  }
  function demander(cle) {
    var e = D.fich && D.fich[cle], jour, p;
    if (!D.fich) { D.fich = {}; D.fichP = []; }
    if (D.fich[cle]) return D.fich[cle];
    e = D.fich[cle] = { etat: 1, data: null };
    if (typeof fetch !== 'function') { e.etat = 3; return e; }
    try {
      jour = new Date().toISOString().slice(0, 10);
      p = fetch(FICHIERS[cle] + '?v=' + jour, { cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (j) { e.data = j || null; e.etat = j ? 2 : 3; }, function () { e.etat = 3; })
        .then(function () { try { planRerender(); } catch (x) { /* rien */ } });
      D.fichP.push(p);
    } catch (x) { e.etat = 3; }
    return e;
  }
  function fichier(cle) { var e = demander(cle); return e.etat === 2 ? e.data : null; }
  function stats_chargement() { var k, n = 0; for (k in D.fich) if (Object.prototype.hasOwnProperty.call(D.fich, k) && D.fich[k].etat === 1) n++; return n; }

  // Estimation de la direction (MARGE_PRODUITS), demandée une fois ; refusée pour les comptes sans accès.
  function demanderMargeProduits() {
    if (window.MARGE_PRODUITS || D.mpEtat) return;
    D.mpEtat = 1;
    try {
      var c = V2.sb && V2.sb();
      if (!V2.loadFiles || !c || !(V2.user && V2.user.id)) { D.mpEtat = 3; return; }
      // Même accès que « Notre marge par produit » : la base répond d'abord, le fichier n'est demandé que sur un oui.
      Promise.resolve(c.rpc('jarvis_acces_marge_produits')).then(function (r) {
        if (!(r && !r.error && r.data === true)) { D.mpEtat = 3; planRerender(); return; }   // 23/11/2026 : l'attente est remplacée aussi quand l'accès est refusé
        return V2.loadFiles(['margeproduits']).then(function () { D.mpEtat = window.MARGE_PRODUITS ? 2 : 3; planRerender(); });
      }).catch(function () { D.mpEtat = 3; planRerender(); });
    } catch (x) { D.mpEtat = 3; }
  }
  function ligneMargeProduits(cip) {
    var M = window.MARGE_PRODUITS, cols, ix = {}, i;
    if (!M || !M.produits || !M.meta || !M.meta.colonnes) return null;
    if (D.mpRef !== M) {
      cols = M.meta.colonnes;
      for (i = 0; i < cols.length; i++) ix[cols[i]] = i;
      D.mpIx = {}; D.mpRef = M;
      if (ix.cip !== undefined) for (i = 0; i < M.produits.length; i++) D.mpIx[String(M.produits[i][ix.cip])] = i;
      D.mpCol = ix;
    }
    i = D.mpIx[String(cip)];
    if (i === undefined) return null;
    var p = M.produits[i], c = D.mpCol;
    return { m26: c.marge_boite_26 === undefined ? null : p[c.marge_boite_26], m27: c.marge_boite_27 === undefined ? null : p[c.marge_boite_27],
             t26: c.taux_26 === undefined ? null : p[c.taux_26], t27: c.taux_27 === undefined ? null : p[c.taux_27],
             dispo27: c.dispo_2027 === undefined ? null : p[c.dispo_2027] === 1 };
  }
  // Notre marge par boîte : l'estimation de la direction si elle a ce CIP, sinon la règle du Pilotage (libellée « estimation »).
  function notreMargeDe(l) {
    var cip = String(l.cip), m = ligneMargeProduits(cip), pu, a, b;
    demanderMargeProduits();
    // 23/11/2026 : fichier de la direction demandé et pas encore arrivé = une attente, JAMAIS l'estimation du Pilotage (elle sautait de 1,44 € à 1,59 € à l'arrivée du fichier).
    if (!(m && m.m26 != null) && D.mpEtat === 1) {
      return { source: 'attente', attente: true, libelle: 'estimation de la direction en cours de chargement', boite26: null, boite27: null, delta: null, taux26: null, taux27: null, disponible2027: null };
    }
    if (m && m.m26 != null) {
      return { source: 'direction', libelle: 'estimation de la direction', boite26: +m.m26, boite27: m.m27 == null ? null : +m.m27,
               delta: m.m27 == null ? null : m.m27 - m.m26, taux26: m.t26, taux27: m.t27, disponible2027: m.dispo27 };
    }
    pu = l.net > 0 ? l.net : (l.prix > 0 ? l.prix : 0);
    if (!V2.piloMargeVente || !(pu > 0)) return null;
    try {
      a = V2.piloMargeVente({ artCode: cip, puNet: pu, qte: 1, mntNetHt: pu, year: 2026 });
      b = V2.piloMargeVente({ artCode: cip, puNet: pu, qte: 1, mntNetHt: pu, year: 2027 });
    } catch (x) { return null; }
    if (!isFinite(a) || !isFinite(b)) return null;
    return { source: 'pilotage', libelle: 'estimation (règle du Pilotage)', boite26: a, boite27: b, delta: b - a, taux26: null, taux27: null, disponible2027: null };
  }

  var _froidSet = null, _froidRef = null;
  function estFroid(cip) {
    var F = window.FROID_CIPS;
    if (!F) return false;
    if (_froidRef !== F) { _froidRef = F; _froidSet = {}; F.forEach(function (c) { _froidSet[String(c).replace(/\D/g, '')] = 1; }); }
    return !!_froidSet[String(cip)];
  }
  function maintenant() { return D.horloge ? D.horloge() : new Date(); }
  function periodeLib(mois) {
    var a = mois[0], b = mois[0], i;
    for (i = 1; i < mois.length; i++) { if (mois[i] < a) a = mois[i]; if (mois[i] > b) b = mois[i]; }
    return anneeDe(a) === anneeDe(b) ? MOIS_C[moisCal(a) - 1] + ' → ' + MOIS_C[moisCal(b) - 1] + ' ' + anneeDe(b) : moisLib(a) + ' → ' + moisLib(b);
  }
  function moisIso(iso) { var m = /^(\d{4})-(\d{2})/.exec(String(iso || '')); return m ? MOIS_C[+m[2] - 1] + ' ' + m[1] : ''; }

  // ── L'objet complet du panneau. null pour chaque partie sans donnée. ──
  // Unités : € par boîte sauf mention ; « Ttc » = prix public ; pourcentages en nombres entiers ou décimaux (11 = +11 %).
  function stats(l, d) {
    var cip, froid, pfht, now, N, ne, S, mois, restreint, v, out, i, fut, arch, rg, fam, rg2, e, mom, tend, prev, sais;
    if (!l) return null;
    cip = String(l.cip); d = d || D.cache || {};
    now = maintenant();
    froid = estFroid(cip);
    pfht = pfhtDepuisPpht(l.ppht, froid);
    N = (D.nat && D.nat.data) || null; ne = N && N[cip] || null;

    out = { cip: cip, nom: l.d, famille: l.f, froid: froid, chargement: false, indisponibles: [] };

    // Prix et marges (par boîte)
    out.prix = { ppht: l.ppht > 0 ? l.ppht : null, net: l.net > 0 ? l.net : null, affiche: l.prix > 0 ? l.prix : null,
                 pfht: pfht, pfhtReconstitue: true, abandon26: l.ab == null ? null : l.ab };
    out.margeGrossiste = pfht == null ? null : (function () {
      var m26 = margeGrossiste(pfht, 2026, false), m27 = margeGrossiste(pfht, 2027, false);
      return { reglementee26: m26, reglementee27: m27, froid: froid, forfait26: froid ? FORFAIT_FROID[2026] : 0, forfait27: froid ? FORFAIT_FROID[2027] : 0,
               total26: margeGrossiste(pfht, 2026, froid), total27: margeGrossiste(pfht, 2027, froid) };
    })();
    out.margeOfficine = pfht == null ? null : { reglementee: margeOfficine(pfht), inchangee2027: true };
    out.abandon = l.ab == null ? null : { de26: l.ab, de27: abandon2027(l.ab, pfht) };
    out.rembourse = l.remb == null ? null : l.remb;
    out.margePharmacien = pfht == null ? null : margePharmacien(l.f, pfht, l.ab, l.remb);
    out.notreMarge = notreMargeDe(l);

    // Alertes de prix public (JO)
    fut = fichier('prixFuturs'); arch = fichier('prixArchive');
    out.alertePrix = (fut || arch) ? alertesPrix(cip, fut, arch, now, pfht) : null;
    out.prixJO = prixJO(out.alertePrix);
    if (out.prixJO && out.margePharmacien && out.margePharmacien.applicable) {
      if (out.prixJO.enVigueur) out.margePharmacien.auPrixJO = margeAuPrix(l.f, pfht, l.ab, out.prixJO.enVigueur.pfht, l.remb);
      if (out.prixJO.prochain) out.margePharmacien.apres = margeAuPrix(l.f, pfht, l.ab, out.prixJO.prochain.pfht, l.remb);
    }

    // Générique
    var genF = fichier('generiques'); rg2 = fichier('ema');
    fam = statutGenerique(cip, genF, ne);
    out.generique = (fam || rg2) ? { statut: fam ? fam.statut : null, depuis: fam ? fam.depuis : null, donneesAu: genF && genF.donneesAu || null, ema: emaPourMolecule(rg2, l.mol) } : null;

    // France : boîtes et valeur de l'année 2025 (Open Medic)
    e = fichier('regional'); rg = e && e.data && e.data[cip];
    out.france = null;
    if (l.france > 0 || rg) {
      var vb = 0, vv = 0;
      if (rg) { for (i = 0; i < (rg.b || []).length; i++) vb += rg.b[i] || 0; for (i = 0; i < (rg.e || []).length; i++) vv += rg.e[i] || 0; }
      var bo = l.france > 0 ? l.france : vb;
      out.france = { annee: 2025, boites: bo, valeur: rg ? vv : null, prixMoyen: rg && bo > 0 ? vv / bo : null, rang: l.rang || null,
                     libelleValeur: 'valeur au prix public, 2025' };
    }

    // Nos ventes et par commercial, sur les mois complets du reste du panneau
    S = window.WML_SALES; mois = d.mois;
    restreint = !!(V2.ventesRestreintes && V2.ventesRestreintes());
    out.nosVentes = null; out.parCommercial = null;
    if (S && S.length && mois && mois.length) {
      var cle = [S.length, cip, mois.join(','), restreint ? 1 : 0, V2.user ? 1 : 0].join('|');
      if (!D.stVentes || D.stVentesRef !== S || D.stVentes.cle !== cle) {
        D.stVentes = { cle: cle, v: ventesProduit(S, cip, mois, V2.estReste ? function (id) { return V2.estReste(id); } : null, !restreint,
          V2.voitVentesDe ? function (id) { return V2.voitVentesDe(id); } : null) };
        D.stVentesRef = S;
      }
      v = D.stVentes.v;
      out.nosVentes = { boitesAn: l.an, boites: v.boites, ca: v.ca, clientes: v.clientes, nbMois: mois.length, periode: periodeLib(mois) };
      if (!restreint) out.parCommercial = { periode: out.nosVentes.periode, lignes: v.comm };
    }

    // Tendance
    mom = V2.momentum ? V2.momentum(cip) : null;
    tend = V2.tendance ? V2.tendance(cip) : null;
    prev = previsionsPourCip(fichier('previsions'), cip);
    sais = saisonDe(ne && ne.s);
    out.tendance = (tend == null && mom == null && !prev && !sais) ? null : {
      anAn: tend, anAnPeriode: window.TENDANCE && window.TENDANCE.meta ? libMoisListe(window.TENDANCE.meta.mois, window.TENDANCE.meta.gen) : null,
      momentum: mom, momentumPeriode: window.MOMENTUM && window.MOMENTUM.meta ? libFenetre(window.MOMENTUM.meta.fenetre) : null,
      previsions: prev, saison: sais };

    // Autres
    var nv = V2.nouveaute ? V2.nouveaute(cip) : null;
    out.autres = { froid: froid, nouveaute: nv ? { amm: nv.amm || null, labo: nv.labo || '' } : null,
                   ansm: ansmPourCip(fichier('ansm'), cip), rappel: rappelPourCip(fichier('rappels'), cip, now), has: hasPourCip(fichier('has'), cip) };

    for (v in FICHIERS) if (Object.prototype.hasOwnProperty.call(FICHIERS, v)) {
      if (D.fich[v].etat === 3) out.indisponibles.push(v);
    }
    out.chargement = stats_chargement() > 0;
    return out;
  }
  function libMoisListe(liste, gen) {
    var m = String(liste || '').split('/').filter(Boolean), an = String(gen || '').slice(0, 4);
    if (!m.length || !an) return null;
    return MOIS_C[+m[0] - 1] + ' → ' + MOIS_C[+m[m.length - 1] - 1] + ' ' + an + ' face à ' + (an - 1);
  }
  function libFenetre(f) {
    var m = /^(\d{4})-(\d{2})\D+(\d{4})-(\d{2})$/.exec(String(f || ''));
    return m ? MOIS_C[+m[2] - 1] + ' ' + m[1] + ' → ' + MOIS_C[+m[4] - 1] + ' ' + m[3] : null;
  }

  // ── Vue pharmacien : le même calcul, un rendu qui masque ce qui est interne ──
  // 03/12/2026 — maquette v5 (« Go, on code », Will) : plus d'interrupteur. L'écran est TOUJOURS montrable (rendu « vue pharmacien ») ;
  // notre marge, nos ventes, le potentiel, « À qui » et les opportunités sont dans le tiroir « Côté Intégral » (v2-tiroir.js, comptoirTiroir).
  C.vuePharma = true; C.opp = false; if (C.tri === 'potentiel' || C.tri === 'ventes' || C.tri === 'hausse' || C.tri === 'baisse') C.tri = 'rang';

  // ═══════════════════════════════════════════════════════════════════
  // 06/11/2026 — MOLÉCULE : additionner tous les produits d'une molécule (princeps, génériques, dosages)
  // et comparer chaque commercial au national. Demande de Will : « pouvoir taper n'importe quelle
  // molécule et voir toutes ses stats commerciaux vs national ».
  // Règles arbitrées (BRIEF 06/11) :
  //   · molécule = colonne « mol » du catalogue + repli DCI nationale (celle que le comptoir utilise déjà : l.mol) ;
  //     les produits sans molécule ne sont pas des molécules, l'écran le dit ;
  //   · nos ventes = WML_SALES sur d.mois (les mêmes mois que le reste du comptoir), ramenées à l'année ;
  //   · part du marché = nos boîtes ÷ boîtes France, comparée à d.partMoy (la part moyenne Intégral, v2-appro.js::partGlobale) ;
  //   · un commercial : sa part sur la molécule ÷ SA part habituelle (tous les produits qui ont un national, le même
  //     ensemble que la part moyenne) ; potentiel = (boîtes France × sa part habituelle − ses boîtes) × prix net, si > 0 ;
  //   · le détail par commercial est réservé à la direction : un commercial restreint ne voit que SA ligne + le réseau + la France.
  // Tout est pur : molStats() ne touche pas à l'écran.
  // ═══════════════════════════════════════════════════════════════════
  var MOLR = { idx: null, idxD: null, pc: null, pcS: null, pcK: '', st: {}, stD: null, stS: null, stN: 0 };
  function molCle(m) { return sansAccent(m).trim(); }
  function molAff(m) { var s = String(m || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function molPluriel(n, un, plu) { return fr(n) + ' ' + (n > 1 ? plu : un); }

  // Toutes les molécules du catalogue : { par: cle → fiche courte, liste, sans: nombre de produits sans molécule }.
  function molIndex(d) {
    if (MOLR.idx && MOLR.idxD === d) return MOLR.idx;
    var par = {}, liste = [], i, L = d.lignes, sans = 0;
    for (i = 0; i < L.length; i++) {
      var l = L[i], k = molCle(l.mol);
      if (!k) { sans++; continue; }
      var o = par[k];
      if (!o) { o = par[k] = { cle: k, nom: l.mol, cips: [], nProd: 0, nProdNat: 0, france: 0, an: 0, hay: k }; liste.push(o); }
      o.hay += ' ' + sansAccent(l.d);
      o.cips.push(l.cip); o.nProd++; o.an += l.an;
      if (l.france > 0) { o.nProdNat++; o.france += l.france; }
    }
    MOLR.idx = { par: par, liste: liste, sans: sans }; MOLR.idxD = d; MOLR.st = {};
    return MOLR.idx;
  }

  // Boîtes par an de chaque commercial sur TOUS les produits, et sa part habituelle : ses boîtes sur l'ensemble des produits
  // de la part moyenne (d.setPart, le même que d.partMoy) ÷ les boîtes France de ce même ensemble (d.natTot).
  function molPC(d) {
    var S = window.WML_SALES, cle = (S ? S.length : 0) + '|' + d.mois.join(',');
    if (MOLR.pc && MOLR.pcS === S && MOLR.pcK === cle) return MOLR.pc;
    var garde = {}, par = {}, habit = {}, i, r, o, c, k = 12 / (d.mois.length || 1), nom;
    for (i = 0; i < d.mois.length; i++) garde[d.mois[i]] = 1;
    for (i = 0; S && i < S.length; i++) {
      r = S[i];
      if (!(r[4] > 0) || !garde[r[1]] || !r[2]) continue;
      o = par[r[2]] || (par[r[2]] = {});
      c = String(r[3]); o[c] = (o[c] || 0) + r[4];
    }
    for (nom in par) if (Object.prototype.hasOwnProperty.call(par, nom)) {
      var s = 0;
      for (c in d.setPart) if (Object.prototype.hasOwnProperty.call(d.setPart, c)) s += par[nom][c] || 0;
      habit[nom] = d.natTot > 0 ? s * k / d.natTot : 0;
    }
    MOLR.pc = { habit: habit }; MOLR.pcS = S; MOLR.pcK = cle;
    return MOLR.pc;
  }

  // Les molécules que la recherche reconnaît. null si le texte n'en désigne aucune.
  // Exact d'abord (« apixaban »), puis les molécules dont le nom commence par le texte, puis la molécule d'un produit
  // dont le nom commence par le texte (« eliquis » → apixaban). Au plus 6 candidates, les plus vendues en France d'abord.
  function molReconnue(q, d) {
    var k = molCle(q), I = molIndex(d), out = [], vu = {}, i, o;
    if (k.length < 3) return null;
    var ajoute = function (x) { if (x && !vu[x.cle]) { vu[x.cle] = 1; out.push(x); } };
    if (I.par[k]) ajoute(I.par[k]);
    var pref = I.liste.filter(function (m) { return !vu[m.cle] && (m.cle.indexOf(k) === 0 || m.cle.indexOf(' ' + k) >= 0 || m.cle.indexOf('/' + k) >= 0); });
    pref.sort(function (a, b) { return (b.france - a.france) || (b.an - a.an); });
    for (i = 0; i < pref.length; i++) ajoute(pref[i]);
    if (out.length < 6) {
      var viaProd = {};
      for (i = 0; i < d.lignes.length; i++) {
        var l = d.lignes[i];
        if (!l.mol || sansAccent(l.d).indexOf(k) !== 0) continue;
        o = I.par[molCle(l.mol)];
        if (o) viaProd[o.cle] = (viaProd[o.cle] || 0) + l.an + 1;
      }
      Object.keys(viaProd).sort(function (a, b) { return viaProd[b] - viaProd[a]; }).forEach(function (c) { ajoute(I.par[c]); });
    }
    return out.length ? out.slice(0, 6) : null;
  }

  // Les mots du rapport à la moyenne : « 2,1 fois notre moyenne », « moitié moins que notre moyenne ».
  // Jamais un pourcentage minuscule seul.
  function molMots(r, moy) {
    if (r == null || !isFinite(r)) return '';
    if (r <= 0) return 'aucune vente';
    if (r >= 1.1) return (r >= 10 ? fr(r) : fr(r, 1)) + ' fois ' + moy;
    if (r > 0.9) return 'dans ' + moy;
    if (r >= 0.55) return fr(Math.round((1 - r) * 100)) + ' % de moins que ' + moy;
    if (r >= 0.4) return 'moitié moins que ' + moy;
    return fr(1 / r, 1) + ' fois moins que ' + moy;
  }
  function molSens(r) { return r == null || !isFinite(r) ? '' : r >= 1.1 ? 'up' : r <= 0.9 ? 'dn' : 'eq'; }
  function molFleche(r) { var s = molSens(r); return s === 'up' ? '▲' : s === 'dn' ? '▼' : '='; }
  // Grands nombres en toutes lettres : « 16,0 millions ».
  function molGros(n) {
    n = +n || 0;
    if (n >= 1e9) return fr(n / 1e9, 1) + ' milliard' + (n >= 2e9 ? 's' : '');
    if (n >= 1e6) return fr(n / 1e6, n >= 1e7 ? 0 : 1) + ' million' + (n >= 2e6 ? 's' : '');
    return fr(Math.round(n));
  }
  function molEuros(n) {
    n = +n || 0;
    if (Math.abs(n) >= 1e9) return fr(n / 1e9, 1) + ' milliard' + (Math.abs(n) >= 2e9 ? 's' : '') + ' d\'euros';
    if (Math.abs(n) >= 1e6) return fr(n / 1e6, Math.abs(n) >= 1e7 ? 0 : 1) + ' million' + (Math.abs(n) >= 2e6 ? 's' : '') + ' d\'euros';
    return fr(Math.round(n)) + ' €';
  }

  // Les chiffres d'une molécule. cle = molCle(nom). Rend null si inconnue.
  function molStats(cle, d) {
    var I = molIndex(d), M = I.par[cle], S = window.WML_SALES;
    if (!M || !S) return null;
    var mk = cle + '|' + (V2.user ? 1 : 0) + '|' + S.length + '|' + d.mois.join(',') + '|' + (V2.ventesRestreintes && V2.ventesRestreintes() ? 1 : 0) + '|' + (V2.user && V2.user.commercial || '');
    if (MOLR.st[cle] && MOLR.st[cle].mk === mk) return MOLR.st[cle].v;
    var n = d.mois.length || 1, k = 12 / n, i, r, c, garde = {}, set = {}, nat = {}, par = {}, tot = { b: 0, ca: 0, bn: 0, ids: {} };
    for (i = 0; i < d.mois.length; i++) garde[d.mois[i]] = 1;
    for (i = 0; i < M.cips.length; i++) { c = M.cips[i]; set[c] = 1; if (d.parCip[c] && d.parCip[c].france > 0) nat[c] = 1; }
    var restreint = !!(V2.ventesRestreintes && V2.ventesRestreintes());
    var mes = {}; pmNoms().forEach(function (x) { mes[x] = 1; });
    for (i = 0; i < S.length; i++) {
      r = S[i];
      if (!(r[4] > 0) || !garde[r[1]]) continue;
      c = String(r[3]);
      if (!set[c]) continue;
      var q = r[4], ca = +r[6] || 0, id = String(r[0]), vis = !(V2.estReste && V2.estReste(id)) && (!V2.voitVentesDe || V2.voitVentesDe(id));
      tot.b += q; tot.ca += ca; if (nat[c]) tot.bn += q; if (vis) tot.ids[id] = 1;
      if (r[2]) {
        var o = par[r[2]] || (par[r[2]] = { nom: r[2], b: 0, ca: 0, bn: 0, ids: {} });
        o.b += q; o.ca += ca; if (nat[c]) o.bn += q; if (vis) o.ids[id] = 1;
      }
    }
    var PC = molPC(d), partMoy = d.partMoy, france = M.france, avecNat = M.nProdNat > 0 && france > 0, prix = 0, pw = 0, L;
    // prix net moyen : celui de nos ventes ; à défaut, le prix des produits pondéré par la France
    if (tot.b > 0) prix = tot.ca / tot.b;
    else {
      for (i = 0; i < M.cips.length; i++) { L = d.parCip[M.cips[i]]; if (L && L.prix > 0) { var w = L.france > 0 ? L.france : 1; prix += L.prix * w; pw += w; } }
      prix = pw > 0 ? prix / pw : 0;
    }
    var pot = function (habit, bn) { return avecNat && habit > 0 ? Math.max(0, france * habit - bn) : null; };
    var res = { boites: tot.b * k, ca: tot.ca * k, bn: tot.bn * k, clientes: Object.keys(tot.ids).length };
    res.part = avecNat ? res.bn / france : null;
    res.ratio = avecNat && partMoy > 0 ? res.part / partMoy : null;
    res.potBoites = pot(partMoy, res.bn); res.pot = res.potBoites == null ? null : res.potBoites * prix;
    var comm = [], nom;
    for (nom in par) if (Object.prototype.hasOwnProperty.call(par, nom)) {
      if (restreint && !mes[nom]) continue;
      var p = par[nom], habit = PC.habit[nom] || 0, bn = p.bn * k, part = avecNat ? bn / france : null;
      var pb = pot(habit, bn);
      comm.push({ nom: nom, moi: !!mes[nom], boites: p.b * k, ca: p.ca * k, bn: bn, clientes: Object.keys(p.ids).length,
        part: part, habit: avecNat ? habit : null, ratio: avecNat && habit > 0 ? part / habit : null,
        potBoites: pb, pot: pb == null ? null : pb * prix });
    }
    comm.sort(function (a, b) { return (b.boites - a.boites) || (b.ca - a.ca); });
    var fam = { princeps: 0, gen: 0, biosim: 0, nr: 0 }, produits = [];
    for (i = 0; i < M.cips.length; i++) {
      L = d.parCip[M.cips[i]]; if (!L) continue;
      produits.push(L);
      if (L.f && L.f.indexOf('pr_') === 0) fam.princeps++; else if (L.f === 'gen') fam.gen++; else if (L.f === 'biosim') fam.biosim++; else fam.nr++;
    }
    produits.sort(function (a, b) { return (b.france - a.france) || (b.an - a.an); });
    var v = { cle: cle, nom: M.nom, aff: molAff(M.nom), nProd: M.nProd, nProdNat: M.nProdNat, avecNat: avecNat, france: avecNat ? france : 0,
      reseau: res, prix: prix, partMoy: partMoy, comm: comm, restreint: restreint, produits: produits, fam: fam, nbMois: n,
      cips: M.cips, sansMol: I.sans, nMols: I.liste.length };
    MOLR.st[cle] = { mk: mk, v: v };
    return v;
  }

  // Valeur France de la molécule (Open Medic 2025, prix public) : null tant que marche-regional.json n'est pas là.
  function molValeur(M) {
    var e = fichier('regional'), rg, s = 0, i, j, vu = 0;
    if (!e || !e.data) return null;
    for (i = 0; i < M.cips.length; i++) {
      rg = e.data[M.cips[i]]; if (!rg) continue;
      for (j = 0; j < (rg.e || []).length; j++) s += rg.e[j] || 0;
      vu++;
    }
    return vu ? s : null;
  }

  // Mois par mois : nos boîtes (et chiffre d'affaires) sur toute la molécule, la France du même mois, notre part.
  // Nos boîtes et la France ne portent que sur les produits qui ont une série France (sinon la part serait gonflée).
  function molMois(M, d) {
    var VM = ventesMois(d.mois), F = window.FRANCE_MOIS, n = d.mois.length, i, j, c;
    if (!VM) return null;
    var posF = F ? frPos(VM) : null, q = zeros(n), ca = zeros(n), qf = zeros(n), fr0 = zeros(n), aF = false;
    for (j = 0; j < M.cips.length; j++) {
      c = M.cips[j];
      var qc = VM.q[c], cc = VM.ca[c], fm = F && F.data[c];
      if (fm) aF = true;
      for (i = 0; i < n; i++) {
        if (qc) { q[i] += qc[i]; ca[i] += cc[i]; }
        if (fm && posF[i] >= 0) { fr0[i] += fm[posF[i]] || 0; if (qc) qf[i] += qc[i]; }
      }
    }
    var fr1 = [], part = [];
    for (i = 0; i < n; i++) {
      var ok = aF && posF && posF[i] >= 0;
      fr1.push(ok ? fr0[i] : null); part.push(ok && fr0[i] > 0 ? qf[i] / fr0[i] : null);
    }
    return { mois: d.mois, q: q, ca: ca, fr: fr1, part: part, aFrance: aF };
  }

  // Chargements propres aux molécules : valeur France (Open Medic) et séries mensuelles ; on redessine ensuite le bloc molécule.
  var MOLCH = false;
  function molCharge() {
    fichier('regional'); chargerFrance();
    var e = D.fich && D.fich.regional, fini = e && e.etat >= 2 && (window.FRANCE_MOIS || D.frEtat >= 2);
    if (fini || MOLCH) return;
    MOLCH = true;
    var vers = function () { MOLCH = false; try { if (V2.comptoir._majMol) V2.comptoir._majMol(); } catch (x) { /* rien */ } };
    Promise.all((D.fichP || []).slice()).then(function () {
      var t = setInterval(function () { if (window.FRANCE_MOIS || D.frEtat >= 2) { clearInterval(t); vers(); } }, 300);
      setTimeout(function () { clearInterval(t); }, 20000);
    }, vers);
  }

  // ── Pièces d'écran communes aux trois maquettes « molécule » (style cp- du comptoir, préfixe mo-) ──
  var MOCSS_ID = 'mo-styles';
  var MOCSS = [
    '.mo{--mo-ink:#10131C;--mo-mut:#566074;--mo-line:rgba(16,19,28,.10);--mo-up:#0B6E4A;--mo-dn:#B4232F;--mo-blue:var(--ip-blue,#0050E6);--mo-wash:#EAF1FF;font-family:var(--font);font-variant-numeric:tabular-nums;color:var(--mo-ink)}',
    '.mo *{box-sizing:border-box}',
    '.mo :where(h2,h3,p,ul){margin:0}',
    '.mo button{font-family:inherit;-webkit-tap-highlight-color:transparent}',
    '.mo-card{position:relative;border-radius:20px;background:#fff;border:1px solid var(--mo-line);box-shadow:0 1px 2px rgba(16,19,28,.05),0 12px 28px -16px rgba(0,50,160,.28);padding:22px 24px}',
    '.mo-lum{background:radial-gradient(520px 220px at 12% -70px,rgba(0,80,230,.13),transparent 70%),radial-gradient(360px 200px at 98% 0,rgba(0,181,216,.08),transparent 70%),#fff}',
    '.mo-eye{font:700 13px/1.2 var(--font);color:var(--mo-blue);letter-spacing:.02em}',
    '.mo-h{font:800 36px/1.08 var(--font);letter-spacing:-.025em;margin:6px 0 4px}',
    '.mo-sub{font:500 14px/1.4 var(--font);color:var(--mo-mut)}',
    '.mo-phrase{font:600 21px/1.32 var(--font);letter-spacing:-.012em;color:#232938;margin-top:14px;max-width:900px}',
    '.mo-phrase b{font-weight:800;color:var(--mo-ink)}',
    '.mo-phrase b.up{color:var(--mo-up)}.mo-phrase b.dn{color:var(--mo-dn)}',
    '.mo-h3{font:800 18px/1.25 var(--font);letter-spacing:-.01em;margin:26px 0 4px}',
    '.mo-h3 small{font:500 14px/1.3 var(--font);color:var(--mo-mut);margin-left:6px}',
    '.mo-note{font:400 13px/1.45 var(--font);color:var(--mo-mut);margin-top:14px}',
    '.mo-warn{display:flex;gap:9px;align-items:flex-start;margin-top:14px;padding:12px 14px;border-radius:14px;background:#EAF1FF;color:#173A86;font:500 14px/1.4 var(--font)}',
    '.mo-warn::before{content:"";flex:none;width:8px;height:8px;margin-top:6px;border-radius:50%;background:#0050E6}',
    '.mo-chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:12px;align-items:center}',
    '.mo-chips>span{font:600 13px/1 var(--font);color:var(--mo-mut);margin-right:2px}',
    '.mo-chip{min-height:36px;padding:0 14px;border-radius:999px;border:1px solid var(--mo-line);background:#fff;font:650 13px/1 var(--font);color:var(--mo-ink);cursor:pointer}',
    '.mo-chip.on{background:var(--mo-blue);border-color:var(--mo-blue);color:#fff}',
    '.mo-chip:focus-visible,.mo-seg button:focus-visible,.mo-row:focus-visible,.mo-btn:focus-visible{outline:3px solid rgba(0,80,230,.45);outline-offset:2px}',
    '.mo-pill{display:inline-flex;align-items:center;gap:5px;padding:4px 10px;border-radius:999px;font:700 13px/1.25 var(--font);white-space:nowrap}',
    '.mo-pill i{font-style:normal;font-size:13px}',
    '.mo-pill.up{background:#E3F5EC;color:var(--mo-up)}.mo-pill.dn{background:#FCE9EA;color:var(--mo-dn)}.mo-pill.eq{background:#ECEFF5;color:#3A4256}',
    // une barre : la part (remplie) et le repère « sa moyenne » (trait)
    '.mo-tr{position:relative;display:block;height:14px;border-radius:7px;background:#EDF0F6;min-width:60px}',
    '.mo-tr .f{position:absolute;left:0;top:0;bottom:0;border-radius:7px;background:var(--mo-blue);min-width:3px}',
    '.mo-tr .f.dn{background:#8793AE}',
    '.mo-tr .tk{position:absolute;top:-4px;bottom:-4px;width:3px;margin-left:-1px;background:var(--mo-ink);border-radius:2px;box-shadow:0 0 0 2px #fff}',
    '.mo-leg{display:flex;flex-wrap:wrap;gap:6px 18px;margin-top:10px;font:500 13px/1.3 var(--font);color:var(--mo-mut)}',
    '.mo-leg span{display:inline-flex;align-items:center;gap:7px}',
    '.mo-leg i{display:inline-block;width:16px;height:10px;border-radius:5px;background:var(--mo-blue)}',
    '.mo-leg i.t{width:3px;height:14px;border-radius:2px;background:var(--mo-ink)}',
    '.mo-big{display:flex;flex-direction:column;gap:2px;min-width:0}',
    '.mo-big em{font:600 14px/1.2 var(--font);color:var(--mo-mut);font-style:normal}',
    '.mo-big b{font:800 40px/1.05 var(--font);letter-spacing:-.03em;color:var(--mo-ink)}',
    '.mo-big b small{font:600 16px/1 var(--font);letter-spacing:0;color:var(--mo-mut);margin-left:6px}',
    '.mo-big span{font:500 13.5px/1.35 var(--font);color:var(--mo-mut)}',
    '.mo-big span b{font:700 13.5px/1.35 var(--font);letter-spacing:0;color:var(--mo-ink)}',
    // lignes de commerciaux
    '.mo-c{display:grid;grid-template-columns:minmax(120px,170px) minmax(0,1fr) minmax(200px,250px) minmax(150px,190px);align-items:center;gap:6px 18px;padding:13px 0;border-top:1px solid var(--mo-line)}',
    '.mo-c:first-child{border-top:0}',
    '.mo-c .nm{font:700 15px/1.25 var(--font);min-width:0;overflow-wrap:anywhere}',
    '.mo-c .nm small{display:block;font:500 13px/1.3 var(--font);color:var(--mo-mut)}',
    '.mo-c .mt{font:500 13px/1.35 var(--font);color:var(--mo-mut)}',
    '.mo-c .mt b{font:700 14px/1.35 var(--font);color:var(--mo-ink)}',
    '.mo-c .pt{font:500 13px/1.35 var(--font);color:var(--mo-mut);margin-top:3px;display:block}',
    '.mo-c.res .nm{color:var(--mo-blue)}',
    '.mo-c .pc{display:flex;flex-direction:column;gap:5px;align-items:flex-start}',
    '.mo-btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 18px;border-radius:999px;border:1px solid var(--mo-line);background:#fff;font:650 14px/1 var(--font);color:var(--mo-ink);cursor:pointer;margin-top:10px}',
    // produits de la molécule
    '.mo-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:6px 18px;width:100%;min-height:52px;padding:10px 0;border:0;border-top:1px solid var(--mo-line);background:transparent;text-align:left;cursor:pointer;color:inherit}',
    '.mo-row:first-child{border-top:0}',
    '.mo-row .nm{font:700 14px/1.3 var(--font);min-width:0}',
    '.mo-row .nm small{display:block;font:500 13px/1.3 var(--font);color:var(--mo-mut)}',
    '.mo-row .n{text-align:right;font:700 14px/1.25 var(--font);white-space:nowrap}',
    '.mo-row .n small{display:block;font:500 13px/1.25 var(--font);color:var(--mo-mut)}',
    '.mo-vide{font:500 15px/1.45 var(--font);color:var(--mo-mut);padding:14px 0}',
    '@media (max-width:760px){',
    '  .mo-card{padding:18px 16px;border-radius:20px}',
    '  .mo-h{font-size:30px}.mo-phrase{font-size:18px}',
    '  .mo-big b{font-size:32px}',
    '  .mo-c{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"nm pc" "tr tr" "mt mt";gap:8px 10px;padding:14px 0}',
    '  .mo-c .nm{grid-area:nm}.mo-c .pc{grid-area:pc;align-items:flex-end}.mo-c .tw{grid-area:tr}.mo-c .mt{grid-area:mt}',
    '  .mo-row{grid-template-columns:minmax(0,1fr) auto;gap:2px 12px}.mo-row .n.h{display:none}',
    '}'
  ].join('\n');
  function injectMolStyles() {
    if (document.getElementById(MOCSS_ID)) return;
    var s = document.createElement('style'); s.id = MOCSS_ID; s.textContent = MOCSS + (window.MOCSS_V || '');
    document.head.appendChild(s);
  }

  function molPill(r, moy) {
    var s = molSens(r);
    if (!s) return '';
    return '<span class="mo-pill ' + s + '"><i aria-hidden="true">' + molFleche(r) + '</i>' + esc(molMots(r, moy)) + '</span>';
  }
  // Une barre : sa part (remplie) et son repère (trait), même échelle pour toute la liste. Cache vide si pas de repère.
  function molTrack(part, rep, max, aria) {
    var w = function (x) { return x > 0 ? Math.max(1.5, Math.min(100, x / (max || 1e-12) * 100)) : 0; };
    var below = rep > 0 && part < rep * 0.9;
    return '<span class="mo-tr" role="img" aria-label="' + escAttr(aria || '') + '"><i class="f' + (below ? ' dn' : '') + '" style="width:' + w(part).toFixed(2) + '%"></i>' +
      (rep > 0 ? '<i class="tk" style="left:' + w(rep).toFixed(2) + '%"></i>' : '') + '</span>';
  }
  function molPctP(x) { return x == null ? '—' : x <= 0 ? '0 %' : x < 0.00005 ? '< 0,01 %' : fr(x * 100, 2) + ' %'; }
  function molFamTexte(M) {
    var f = M.fam, t = [];
    if (f.princeps) t.push(f.princeps + (f.princeps > 1 ? ' princeps' : ' princeps'));
    if (f.gen) t.push(molPluriel(f.gen, 'générique', 'génériques'));
    if (f.biosim) t.push(molPluriel(f.biosim, 'biosimilaire', 'biosimilaires'));
    if (f.nr) t.push(f.nr + ' non remboursable' + (f.nr > 1 ? 's' : ''));
    return molPluriel(M.nProd, 'produit', 'produits') + (t.length ? ' : ' + t.join(' · ') : '');
  }
  function molPeriode(d) { return pmPer(d) + ' (' + d.mois.length + ' mois)'; }
  // Notes de bas de bloc : d'où viennent les chiffres, et ce qui manque.
  function molNote(M, d) {
    var h = '<p class="mo-note">Nos ventes : réseau, ' + esc(molPeriode(d)) + ', ramenées à l\'année. France : boîtes remboursées par an (Medic\'AM)' +
      (d.natGen ? ', mis à jour le ' + esc(dateFr(String(d.natGen))) : '') + '. ' +
      (M.avecNat && M.nProdNat < M.nProd ? 'Le chiffre France existe pour ' + fr(M.nProdNat) + ' produit' + (M.nProdNat > 1 ? 's' : '') + ' sur ' + fr(M.nProd) + ' : la part ne compare que ces produits-là. ' : '') +
      moyTxtVentes('La part moyenne Intégral (') + molPctP(d.partMoy) + ') est celle de tout le réseau sur tous les produits. ' +
      (pmCouvT(d) ? esc(pmCouvT(d)) + ' ' : '') +
      (M.restreint ? 'Vue commerciale : vous voyez votre ligne, le réseau et la France.' : '') + '</p>';
    return h;
  }
  function molSansNat(M) {
    return '<div class="mo-warn" role="note">Pas de chiffre national pour cette molécule : la comparaison à la France n\'est pas possible. Voici nos ventes seules.</div>';
  }
  // Les produits de la molécule (clic = la fiche du produit, déjà existante).
  function molProduits(M, tout) {
    var L = M.produits, vis = tout ? L : L.slice(0, 6), h = '', i, FAM = V2.produits.FAM || {};
    for (i = 0; i < vis.length; i++) {
      var l = vis[i];
      h += '<button type="button" class="mo-row" onclick="V2.comptoir.ouvrir(\'' + escAttr(l.cip) + '\')"><span class="nm">' + esc(l.d) +
        '<small>' + esc([l.labo, FAM[l.f] ? FAM[l.f].l : '', 'CIP ' + l.cip].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="n h">' + (l.prix > 0 ? eur2(l.prix) : '—') + '<small>prix net</small></span>' +
        '<span class="n">' + fr(l.an) + '<small>nos boîtes par an</small></span>' +
        '<span class="n h">' + (l.france > 0 ? fr(l.france) : '—') + '<small>France, boîtes par an</small></span></button>';
    }
    if (!tout && L.length > 6) h += '<button type="button" class="mo-btn" onclick="V2.comptoir.molProdTout()">Voir les ' + fr(L.length - 6) + ' autres produits</button>';
    return h;
  }

  // ═══════════════════════════════════════════════════════════════════
  // P1 « La fiche molécule » — dès que la recherche reconnaît une molécule, une grande carte s'ouvre AU-DESSUS du tableau :
  // la France face à nous en grand, puis les commerciaux (barre « lui » / trait « sa moyenne »), puis les produits de la molécule.
  // ═══════════════════════════════════════════════════════════════════
  var MIN_BOITES_COMP = 12;   // sous 12 boîtes par an (une par mois), la comparaison d'un commercial n'est que du bruit : on ne l'écrit pas
  C.molSel = null; C.molProdTout = false; C.molCommTout = false;
  MOLR.cands = [];

  function mo1Commerciaux(M, d) {
    var h = '', i, max = 0, maxR = 0, r = M.reseau, voir = C.molCommTout ? M.comm : M.comm.slice(0, 8);
    if (M.avecNat) {   // le réseau a sa propre échelle : sa part est dix fois celle d'un commercial
      maxR = Math.max(r.part || 0, d.partMoy || 0) * 1.08;
      for (i = 0; i < M.comm.length; i++) max = Math.max(max, M.comm[i].part || 0, M.comm[i].habit || 0);
      max *= 1.08;
    }
    h += '<h3 class="mo-h3" id="mo-hc">' + (M.restreint ? 'Votre secteur' : 'Les commerciaux') + (M.avecNat ? ', face à leur moyenne' : '') + '</h3>';
    h += '<p class="mo-sub">' + (M.avecNat
      ? 'La barre : sa part du marché France sur cette molécule. Le trait : sa part habituelle, tous produits confondus.'
      : 'Nos ventes par commercial, ramenées à l\'année.') + '</p>';
    if (M.avecNat) h += '<div class="mo-leg"><span><i></i>sa part sur la molécule</span><span><i class="t"></i>sa part habituelle</span></div>';
    h += '<div role="list">';
    // le réseau d'abord
    h += '<div class="mo-c res" role="listitem"><span class="nm">Tout le réseau Intégral</span>' +
      '<span class="tw">' + (M.avecNat ? molTrack(r.part, d.partMoy, maxR, 'Part du réseau ' + molPctP(r.part) + ', part moyenne ' + molPctP(d.partMoy)) : '') + '</span>' +
      '<span class="pc">' + (M.avecNat ? molPill(r.ratio, 'notre moyenne') + '<span class="pt">part ' + molPctP(r.part) + ' · moyenne ' + molPctP(d.partMoy) + '</span>' : '') + '</span>' +
      '<span class="mt"><b>' + fr(r.boites) + '</b> boîtes par an<br><b>' + eurK(r.ca) + '</b> · ' + molPluriel(r.clientes, 'cliente', 'clientes') +
        (r.pot > 0 ? '<br>Potentiel : <b>' + eurK(r.pot) + '</b> par an' : '') + '</span></div>';
    if (!M.comm.length) h += '<p class="mo-vide">' + (M.restreint ? 'Aucune vente de votre secteur sur cette molécule.' : 'Aucune vente attribuée à un commercial sur cette molécule.') + '</p>';
    for (i = 0; i < voir.length; i++) {
      var c = voir[i], peu = c.boites < MIN_BOITES_COMP, cmp = M.avecNat && !peu && c.ratio != null;
      h += '<div class="mo-c' + (c.moi ? ' moi' : '') + '" role="listitem"><span class="nm">' + esc(c.nom) + (c.moi ? '<small>c\'est vous</small>' : '') + '</span>' +
        '<span class="tw">' + (M.avecNat ? molTrack(c.part, c.habit, max, esc(c.nom) + ' : part ' + molPctP(c.part) + ', part habituelle ' + molPctP(c.habit)) : '') + '</span>' +
        '<span class="pc">' + (cmp ? molPill(c.ratio, 'sa moyenne') + '<span class="pt">part ' + molPctP(c.part) + ' · habituelle ' + molPctP(c.habit) + '</span>'
          : (M.avecNat ? '<span class="pt">trop peu de ventes pour comparer</span>' : '')) + '</span>' +
        '<span class="mt"><b>' + fr(c.boites) + '</b> boîtes par an<br><b>' + eurK(c.ca) + '</b> · ' + molPluriel(c.clientes, 'cliente', 'clientes') +
          (c.pot > 0 && !peu ? '<br>Potentiel : <b>' + eurK(c.pot) + '</b> par an' : '') + '</span></div>';
    }
    h += '</div>';
    if (!C.molCommTout && M.comm.length > 8) h += '<button type="button" class="mo-btn" onclick="V2.comptoir.molCommTout()">Voir les ' + fr(M.comm.length - 8) + ' autres commerciaux</button>';
    return h;
  }

  function mo1Carte(M, d) {
    var r = M.reseau, h, val = molValeur(M), i;
    var chips = '';
    if ((MOLR.cands || []).length > 1) {
      chips = '<div class="mo-chips" role="group" aria-label="Molécules trouvées"><span>Autres molécules trouvées</span>';
      for (i = 0; i < MOLR.cands.length; i++) chips += '<button type="button" class="mo-chip' + (MOLR.cands[i].cle === M.cle ? ' on' : '') + '" aria-pressed="' + (MOLR.cands[i].cle === M.cle) +
        '" onclick="V2.comptoir.molChoix(' + i + ')">' + esc(molAff(MOLR.cands[i].nom)) + '</button>';
      chips += '</div>';
    }
    h = '<div class="mo-card mo-lum"><p class="mo-eye">MOLÉCULE</p><h2 class="mo-h">' + esc(M.aff) + '</h2><p class="mo-sub">' + esc(molFamTexte(M)) + '</p>' + chips;
    if (M.avecNat) {
      var ech = d.partMoy * 3;
      h += '<div class="mo1-g">' +
        '<div class="mo-big"><em>La France achète</em><b>' + esc(molGros(M.france)) + '<small>boîtes par an</small></b>' +
          '<span>' + (val != null ? '<b>' + esc(molEuros(val)) + '</b> au prix public (2025)' : 'valeur en cours de chargement') + '</span></div>' +
        '<div class="mo-big"><em>Le réseau Intégral vend</em><b>' + fr(r.boites) + '<small>boîtes par an</small></b>' +
          '<span><b>' + esc(molEuros(r.ca)) + '</b> de chiffre d\'affaires · ' + molPluriel(r.clientes, 'cliente', 'clientes') + '</span></div>' +
        '<div class="mo-big"><em>Notre part du marché</em><b>' + molPctP(r.part) + '</b>' +
          '<span>' + molPill(r.ratio, 'notre moyenne') + '</span>' +
          moyTxtVentes('<span>moyenne Intégral : <b>') + molPctP(d.partMoy) + '</b></span>' +
          molTrack(r.part, d.partMoy, ech, 'Notre part ' + molPctP(r.part) + ', part moyenne ' + molPctP(d.partMoy)) + '</div></div>';
      var s = molSens(r.ratio);
      h += '<p class="mo-phrase">Nous vendons <b>' + fr(r.boites) + '</b> boîtes par an sur les <b>' + esc(molGros(M.france)) + '</b> que la France achète : c\'est <b class="' + s + '">' +
        esc(molMots(r.ratio, 'notre moyenne')) + '</b>.' +
        (r.potBoites > 0 ? ' À notre moyenne, ce seraient <b>' + fr(r.potBoites) + '</b> boîtes de plus par an, soit <b>' + esc(molEuros(r.pot)) + '</b> de chiffre d\'affaires.' : '') + '</p>';
    } else {
      h += molSansNat(M) + '<div class="mo1-g mo1-g1"><div class="mo-big"><em>Le réseau Intégral vend</em><b>' + fr(r.boites) + '<small>boîtes par an</small></b>' +
        '<span><b>' + esc(molEuros(r.ca)) + '</b> de chiffre d\'affaires · ' + molPluriel(r.clientes, 'cliente', 'clientes') + '</span></div></div>';
    }
    h += mo1Commerciaux(M, d);
    h += '<h3 class="mo-h3">Les produits de la molécule</h3>' + molProduits(M, C.molProdTout);
    h += molNote(M, d) + '</div>';
    return h;
  }

  function mo1Html(d) {
    var rec = molReconnue(C.q, d);
    if (!rec) return '';
    var I = molIndex(d), exact = !!I.par[molCle(C.q)], cle = null, i;
    MOLR.cands = rec;
    if (C.molSel) for (i = 0; i < rec.length; i++) if (rec[i].cle === C.molSel) cle = C.molSel;
    if (!cle && (exact || rec.length === 1)) cle = rec[0].cle;
    molCharge();
    if (!cle) {
      var ch = '';
      for (i = 0; i < rec.length; i++) ch += '<button type="button" class="mo-chip" onclick="V2.comptoir.molChoix(' + i + ')">' + esc(molAff(rec[i].nom)) + '</button>';
      return '<div class="mo mo-1"><div class="mo-card"><p class="mo-eye">MOLÉCULES TROUVÉES</p><p class="mo-sub">Choisissez celle qui vous intéresse pour voir toutes ses statistiques.</p><div class="mo-chips">' + ch + '</div></div></div>';
    }
    var M = molStats(cle, d);
    if (!M) return '';
    // v1 : la carte molécule est repliée sur UNE ligne de résumé, au-dessus des résultats ; on l'ouvre si on veut l'analyse complète.
    var r = M.reseau, resume = '<span class="cq1-mol-k">Molécule</span><b>' + esc(M.aff) + '</b><span class="cq1-mol-t">' +
      (M.avecNat ? 'La France achète ' + esc(molGros(M.france)) + (M.france >= 1e6 ? ' de' : '') + ' boîtes par an · nous en vendons ' + fr(r.boites) + ' (' + molPctP(r.part) + ')' : 'Nous en vendons ' + fr(r.boites) + ' boîtes par an') +
      '</span><span class="cq1-mol-o">Voir l\'analyse</span>';
    return '<details class="cq1-mol"><summary>' + resume + '</summary><div class="mo mo-1">' + mo1Carte(M, d) + '</div></details>';
  }

  window.MOCSS_V = [
    '.mo-1{margin:0 0 14px}',
    '.mo1-g{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px 28px;margin-top:18px}',
    '.mo1-g1{grid-template-columns:minmax(0,1fr)}',
    '.mo1-g .mo-tr{margin-top:10px}',
    '@media (max-width:760px){.mo1-g{grid-template-columns:minmax(0,1fr);gap:18px}}'
  ].join('\n');

  function majMol() {
    var h = document.getElementById('mo-hote'), d = donnees();
    if (h && d) { injectMolStyles(); h.innerHTML = mo1Html(d); }
  }

  // ── Commandes ─────────────────────────────────────────────────
  var tq = null;
  V2.comptoir = {
    q: function (v) {
      C.q = v || '';
      if (tq) clearTimeout(tq);
      // Taper ne relance jamais V2.render() : le champ perdrait le focus
      // et le clavier se refermerait sur iPhone. On ne remplace que la liste.
      tq = setTimeout(function () { C.page = 1; majResultats(); }, 160);
    },
    effacer: function () { C.q = ''; C.page = 1; rerender(); },
    // 09/11/2026 — les trois portes. Ouvrir un volet repart d'une page propre ; « Parcourir » s'ouvre SANS le filtre Opportunités.
    porte: function (k) {
      C.porte = (k === 'change' || k === 'tout' || k === 'fav') ? k : null;   // v1 : « trouver » et l'ancien « proposer » (retiré le 23/11/2026, sans plus-value) = l'accueil (porte null)
      C.page = 1; C.q = ''; C.fam = 'all'; C.stock = false; C.molSel = null;
      if (C.porte === 'tout') { C.opp = false; C.panier = false; }
      if (C.porte === 'change') C.chg = 'jo';
      rerender();
      try { window.scrollTo(0, 0); } catch (x) { /* rien */ }
      if ((k === 'trouver' || C.porte === null) && window.innerWidth > 640) setTimeout(function () {   // clavier du téléphone : jamais ouvert de force
        var i = document.getElementById('cpd-q'); if (i && i.focus) { try { i.focus({ preventScroll: true }); } catch (x) { i.focus(); } }
      }, 30);
    },
    portes: function () { V2.comptoir.porte(null); },
    // P-2 : revenir d'un onglet (Client…) ramène à l'accueil de l'écran, jamais à « Parcourir tout ».
    reinit: function () { C.porte = null; C.q = ''; C.fam = 'all'; C.page = 1; C.stock = false; C.molSel = null; C.panier = false; },
    // PRD-1 (26/11/2026) : au téléphone la rangée d'onglets glisse ; redessinée, elle revenait à gauche et l'onglet choisi restait coupé au bord droit.
    // Sans effet là où la rangée ne déborde pas (ordinateur).
    onglet: function (k) {
      C.chg = (k === 'rup' || k === 'nv') ? k : 'jo'; C.page = 1; majResultats();
      var t = document.querySelector && document.querySelector('.cq1-tabs'), on = t && t.querySelector('.cq1-tab.on');
      if (on) { var a = on.getBoundingClientRect(), b = t.getBoundingClientRect(); if (a.right > b.right) t.scrollLeft += a.right - b.right; else if (a.left < b.left) t.scrollLeft -= b.left - a.left; }
    },
    fam: function (k) { C.fam = k; C.page = 1; rerender(); },
    opp: function () { C.opp = false; C.page = 1; rerender(); },   // 03/12/2026 — v5 : les opportunités sont dans le tiroir
    stock: function () { C.stock = !C.stock; C.page = 1; rerender(); },
    top: function (v) { C.top = parseInt(v, 10) || 200; C.page = 1; rerender(); },
    tri: function (v) {
      C.tri = v || 'rang'; C.page = 1;
      if (C.tri === 'hausse' || C.tri === 'baisse') chargerFrance();
      rerender();
    },
    // Boîtes ↔ chiffre d'affaires : on ne redessine que les courbes, le panneau garde sa position.
    unite: function (u) {
      C.unite = u === 'ca' ? 'ca' : 'q';
      var box = document.getElementById('cp-evo-n'), bm = document.getElementById('cp-evo-m'), l = D.cache && C.cip && D.cache.parCip[C.cip];
      if (box && l) box.innerHTML = evoHtml(l, 'nous');
      if (bm && l) bm.innerHTML = evoHtml(l, 'marche');
    },
    survol: function (ev, el) {
      var P = D.pts[el.id], svg = el.querySelector('svg');
      if (!P || !svg) return;
      var r = svg.getBoundingClientRect(), x = (ev.clientX - r.left) * P.W / (r.width || P.W), i, best = 0;
      for (i = 1; i < P.x.length; i++) if (Math.abs(P.x[i] - x) < Math.abs(P.x[best] - x)) best = i;
      montrer(el, best);
    },
    touche: function (ev, el) {
      var P = D.pts[el.id];
      if (!P || (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight')) return;
      ev.preventDefault();
      var i = el._i == null ? (ev.key === 'ArrowLeft' ? P.x.length - 1 : 0) : el._i + (ev.key === 'ArrowLeft' ? -1 : 1);
      montrer(el, Math.max(0, Math.min(P.x.length - 1, i)));
    },
    sortie: function (el) {
      var liste = document.querySelectorAll('.cp-ch-w[data-g="' + el.getAttribute('data-g') + '"]'), j, s;
      for (j = 0; j < liste.length; j++) {
        var c = liste[j], hl = c.querySelectorAll('.cp-hl'), ch = c.querySelector('.cp-chl'), tip = c.querySelector('.cp-tip');
        if (ch) ch.style.display = 'none';
        if (tip) tip.style.display = 'none';
        for (s = 0; s < hl.length; s++) hl[s].style.display = 'none';
        c._i = null;
      }
    },
    plus: function () { C.page += 1; majResultats(); },
    panier: function (cip, ev) {
      if (ev) ev.stopPropagation();
      cip = String(cip);
      if (sel()[cip]) delete sel()[cip]; else sel()[cip] = 1;
      majPanier();
    },
    // En gros : tout ce que les filtres affichent, dans l'ordre du tri, jusqu'à PANIER_MAX.
    panierTout: function () {
      var d = donnees(); if (!d) return;
      var L = filtrees(d.lignes), s = sel(), ajout = 0, i;
      for (i = 0; i < L.length && i < PANIER_MAX; i++) if (!s[L[i].cip]) { s[L[i].cip] = 1; ajout++; }
      majPanier();
      if (V2.toast) V2.toast(ajout ? fr(ajout) + ' produit' + (ajout > 1 ? 's ajoutés' : ' ajouté') + ' au panier' +
        (L.length > PANIER_MAX ? ' (les ' + PANIER_MAX + ' premiers du tri)' : '') : 'Ces produits sont déjà au panier');
    },
    panierVoir: function () { C.panier = !C.panier; C.page = 1; majPanier(); },
    panierVider: function () { V2.produits.S.sel = {}; C.panier = false; majPanier(); },
    panierFiche: function () { V2.comptoir.fermerPanneau(); V2.produits.ficheDuPanier(); },
    // 24/11/2026 — favoris : l'étoile des lignes et de la fiche ; la liste entière rejoint le panier d'un geste.
    favori: function (cip, ev) { if (ev) { ev.stopPropagation(); if (ev.preventDefault) ev.preventDefault(); } return favBascule(String(cip)); },
    favorisAuPanier: function () {
      var d = donnees(); if (!d) return;
      var F = favLignes(d).dans, s = sel(), ajout = 0, i;
      for (i = 0; i < F.length && i < PANIER_MAX; i++) if (!s[F[i].l.cip]) { s[F[i].l.cip] = 1; ajout++; }
      majPanier();
      if (V2.toast) V2.toast(ajout ? fr(ajout) + ' produit' + (ajout > 1 ? 's ajoutés' : ' ajouté') + ' au panier' : 'Vos favoris sont déjà au panier');
    },
    ouvrir: function (cip) {   // v1 : le panneau vit sous <body>, la page ne se redessine pas (elle garde sa position)
      C.cip = String(cip); C.offTout = false; C.mol = false; C.dcTout = false;
      var d = donnees(); if (d && document.getElementById('cp-pan-hote')) poserPanneau(d); else rerender();
    },
    // 21/10/2026 — arrivée depuis la recherche ⌘K : filtres remis à zéro (sinon « Opportunités seulement » cache
    // le produit cherché), recherche du Comptoir remplie, panneau ouvert. Une molécule (sans CIP) ouvre le produit
    // que nous vendons le plus, sur la vue « Toute la molécule » ; il est choisi au rendu, quand le catalogue est prêt.
    // On force le mode Comptoir : l'écran Produits peut avoir été laissé en mode Client.
    depuisRecherche: function (o) {
      o = o || {};
      C.q = o.q || ''; C.fam = 'all'; C.opp = false; C.stock = false; C.panier = false; C.page = 1;
      C.offTout = false; C.dcTout = false; C.porte = null;   // 09/11/2026 : le volet « Trouver un produit », recherche remplie
      C.cip = o.cip ? String(o.cip) : null; C.mol = !o.cip; C.pend = o.cip ? null : (o.mol || o.q || null);
      var S = V2.produits && V2.produits.S;
      if (S) { S.mode = 'comptoir'; S.apercu = false; }
      V2.go('produits');
    },
    dcMol: function (v) { C.mol = !!v; C.dcTout = false; rerender(); },
    dcTout: function () { C.dcTout = true; rerender(); },
    versOfficine: function (id) { V2.comptoir.fermerPanneau(); V2.go('pharma', String(id)); },
    fermer: function () { V2.comptoir.fermerPanneau(); },   // v1 : fermer ne redessine pas la page, donc ne remonte pas en haut (P-11)
    offTout: function () { C.offTout = true; rerender(); },
    // Ouvre la vue Client de cette officine avec ce produit déjà retenu :
    // le document, le PDF et le mail existants prennent le relais.
    pourOfficine: function (id, cip) {
      var S = V2.produits.S;
      V2.comptoir.fermerPanneau();
      if (S && S.sel && !S.sel[String(cip)] && V2.produits.selBascule) V2.produits.selBascule(String(cip));
      V2.go('produits', String(id));
    }
  };

  // ── Rendu ─────────────────────────────────────────────────────
  var PM_V = {tete:1,fiche:0,liste:0};   // v1 : où s'affiche la comparaison (tête de l'écran / fiche du produit / liste)
  // ═══════════════════════════════════════════════════════════════════
  // 28/10/2026 — « Mon secteur comparé à la moyenne Intégral » (Will : « partout comme ça »).
  // Même modèle que psBloc (Pilotage) et rentaChiffres (fiche officine) : une ligne par mesure, la barre colorée du secteur et
  // son chiffre, puis DESSOUS la barre grise de la moyenne, son chiffre et son étiquette ; les deux barres ont la même échelle.
  //   · Le secteur = les lignes de ventes du commercial SEUL (une officine partagée ne compte que ses lignes à lui), calculé ici
  //     depuis WML_SALES : un commercial restreint n'y a que ses officines (+ le « reste du réseau » en total, ignoré ici).
  //   · La moyenne n'est JAMAIS calculée ici : elle vient de MARGE_CLIENTS.produitsMoy, précalculée par le générateur
  //     (secteur moyen = total réseau ÷ nombre de secteurs actifs). Mois différents des nôtres → pas de comparaison.
  //     Champ absent (fichier d'avant) → aucun bloc, l'écran d'avant.
  // ═══════════════════════════════════════════════════════════════════
  var PM_MEMO = { ref: null, cle: '', val: null };
  function pmNoms() {
    var u = V2.user, out = [];
    if (!u || !u.commercial) return out;
    String(u.commercial).split('+').forEach(function (x) { x = x.trim(); if (x) out.push(x); });
    return out;
  }
  function pmMoy(d) {
    var M = window.MARGE_CLIENTS && window.MARGE_CLIENTS.produitsMoy;
    return (M && M.g && M.mois && d && d.mois && M.mois.join(',') === d.mois.join(',')) ? M : null;
  }
  // Les ventes du secteur sur les mois complets de l'écran (boîtes > 0, comme les tuiles de la fiche produit).
  function pmSecteur(d) {
    var S = window.WML_SALES, noms = pmNoms(), i, r, c, id, x;
    if (!S || !S.length || !noms.length || !d || !d.mois.length) return null;
    var cle = S.length + '|' + noms.join('+') + '|' + d.mois.join(',');
    if (PM_MEMO.val && PM_MEMO.cle === cle && PM_MEMO.ref === S) return PM_MEMO.val;
    var okN = {}, okM = {}, par = {}, cl = {}, mo = {}, bt = 0, ca = 0, nRef = 0, k, refCl = 0, nCl = 0, nm;
    noms.forEach(function (n) { okN[n] = 1; });
    d.mois.forEach(function (m) { okM[m] = 1; });
    for (i = 0; i < S.length; i++) {
      r = S[i];
      if (!(r[4] > 0) || !okM[r[1]] || !okN[r[2]]) continue;
      id = String(r[0]);
      if (V2.estReste && V2.estReste(id)) continue;
      c = String(r[3]);
      x = par[c];
      if (!x) { x = par[c] = { o: {}, n: 0, bt: 0, ca: 0 }; nRef++; }
      if (!x.o[id]) { x.o[id] = 1; x.n++; (cl[id] || (cl[id] = { n: 0 })).n++; }
      x.bt += r[4]; x.ca += +r[6] || 0; bt += r[4]; ca += +r[6] || 0; mo[r[1]] = 1;
    }
    nm = Object.keys(mo).length;
    for (k in cl) if (Object.prototype.hasOwnProperty.call(cl, k)) { nCl++; refCl += cl[k].n; }
    var val = (nm && nCl) ? { nCl: nCl, nRef: nRef, refsCl: refCl / nCl, nm: nm, bt: bt / nm, ca: ca / nm, par: par } : null;
    PM_MEMO = { ref: S, cle: cle, val: val };
    return val;
  }
  function pmTop(sec, d, n) {
    var c, t = 0, R = d.rangs || {};
    for (c in sec.par) if (Object.prototype.hasOwnProperty.call(sec.par, c) && R[c] && R[c] <= n) t++;
    return t;
  }
  function pmEnt(x) { return fr(Math.round(x)); }
  function pmDec(x) { return fr(x, 1); }
  function pmNb(x) { return x >= 10 ? pmEnt(x) : x >= 1 ? fr(x, 1) : fr(x, 2); }
  function pmEur(x) { return fr(x, x < 100 ? 1 : 0) + ' €'; }
  function pmPct(x) { return fr(x * 100, 1) + ' %'; }
  // 29/10/2026 — mois incomplets : LU dans MARGE_CLIENTS.pilotageMoy.couv ({'AAAA-MM': [secteurs complets, attendus]}), comme psCouv du Pilotage
  // (même source, même texte). Aucun mois incomplet, ou couv absent : aucune mention (on n'affirme jamais une complétude).
  function pmCouvT(d) {
    var MC = window.MARGE_CLIENTS, C = MC && MC.pilotageMoy && MC.pilotageMoy.couv;
    if (!C || !d || !d.mois) return '';
    var MF = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    var L = d.mois.map(function (m) { var k = anneeDe(m) + '-' + ('0' + moisCal(m)).slice(-2); return { k: k, lib: MF[moisCal(m) - 1] + ' ' + anneeDe(m), c: C[k] }; })
      .filter(function (f) { return f.c; });
    if (!L.length) return '';
    var sur = function (f) { return f.c[0] + ' secteur' + (f.c[0] > 1 ? 's' : '') + ' sur ' + f.c[1]; };
    var t = L.length === 1
      ? L[0].lib.charAt(0).toUpperCase() + L[0].lib.slice(1) + ' incomplet : ' + sur(L[0]) + ' ont transmis toutes leurs ventes. Chiffres partiels pour ce mois.'
      : 'Mois incomplets : ' + L.map(function (f) { return f.lib + ' (' + sur(f) + ')'; }).join(', ') + ' ont transmis toutes leurs ventes. Chiffres partiels pour ces mois.';
    return t;
  }
  V2.pmCouvT = pmCouvT;   // 29/10/2026 : partagé avec l'Appro (mêmes mois incomplets, même texte)
  function pmCouv(d) { var t = pmCouvT(d); return t ? '<div class="pm-inc" role="note">' + esc(t) + '</div>' : ''; }
  function pmPer(d) {
    var a = d.mois[0], b = d.mois[d.mois.length - 1], ya = anneeDe(a), yb = anneeDe(b);
    return MOIS_C[moisCal(a) - 1] + (ya === yb ? '' : ' ' + ya) + '–' + MOIS_C[moisCal(b) - 1] + ' ' + yb;
  }
  // Une ligne : libellé, barre du secteur + valeur, puis barre grise de la moyenne + valeur + étiquette (même échelle).
  function pmLigne(cle, lib, v, f, fV, fF, libF) {
    var max = Math.max(v || 0, f || 0, 1e-9);
    var w = function (x) { return x > 0 ? Math.max(2, Math.min(100, x / max * 100)) : 0; };
    var barre = function (x, fmt) { return '<i style="width:calc((100% - 80px) * ' + (w(x) / 100).toFixed(3) + ')"></i><b>' + fmt(x) + '</b>'; };
    return '<div class="pm-l" data-k="' + cle + '"><div class="pm-n">' + lib + '</div>' +
      '<div class="pm-b"><span class="pm-tr">' + barre(v, fV) + '</span><span class="pm-sp"></span></div>' +
      '<div class="pm-b fr"><span class="pm-tr">' + barre(f, fF) + '</span><span class="pm-lb">' + libF + '</span></div></div>';
  }
  // 30/11/2026 nuit — lu au moment d'écrire (V2.user, donc le jeu Escale, n'est pas encore connu au chargement de ce fichier).
  function pmMoyLib() { return moyTxt('Moy. Intégral'); }
  // Bloc en tête de l'écran (v1 : une carte et 4 lignes ; v3 : deux cartes et 6 lignes).
  function pmTete(d) {
    if (!PM_V.tete) return '';
    try {
      var sec = pmSecteur(d), M = pmMoy(d), g = M && M.g, top = C.top, L, h;
      if (!sec) return '';
      if (!(window.MARGE_CLIENTS && window.MARGE_CLIENTS.produitsMoy)) return '';   // fichier sans moyenne : l'écran d'avant, comme la fiche
      var titre = moyTxt('<div class="pm-t">Mon secteur comparé à la moyenne Intégral</div>') +
        '<div class="pm-s">' + esc(pmPer(d)) + moyTxt(' · tout le réseau Intégral</div>') + pmCouv(d);
      if (!g || !g.top || g.top[String(top)] == null) {
        return '<div class="pm-wrap" data-pm="tete">' + '<div class="pm-card">' + titre + moyTxt('<div class="pm-vide">La moyenne Intégral n\'est pas disponible pour ces mois.</div></div></div>');
      }
      var base = '<div class="pm-s pm-base">' + fr(sec.nCl) + ' officines clientes actives dans mon secteur · ' + pmDec(g.nCl) + ' dans un secteur moyen</div>';
      var topN = 'Meilleures ventes France (top ' + fr(top) + ') : produits achetés';
      var lRef = pmLigne('refs', 'Produits différents achetés', sec.nRef, g.refs, pmEnt, pmDec, pmMoyLib()),
          lTop = pmLigne('top', topN, pmTop(sec, d, top), g.top[String(top)], pmEnt, pmDec, pmMoyLib()),
          lBt = pmLigne('bt', 'Boîtes par mois', sec.bt, g.bt, pmEnt, pmEnt, pmMoyLib()),
          lCa = pmLigne('ca', 'Chiffre d\'affaires par mois (HT)', sec.ca, g.ca, pmEur, pmEur, pmMoyLib());
      if (PM_V.tete === 1) {
        h = '<div class="pm-wrap" data-pm="tete"><div class="pm-card">' + titre + base + lRef + lTop + lBt + lCa + '</div></div>';
      } else {
        var lRc = pmLigne('refsCl', 'Produits différents par cliente', sec.refsCl, g.refsCl, pmEnt, pmEnt, pmMoyLib()),
            lBc = pmLigne('btCl', 'Boîtes par cliente et par mois', sec.bt / sec.nCl, g.bt / g.nCl, pmEnt, pmEnt, pmMoyLib());
        h = '<div class="pm-wrap pm-v3" data-pm="tete"><div class="pm-card pm-tete">' + titre + base + '</div><div class="pm-g2">' +
          '<div class="pm-card"><div class="pm-k">Ce que mes clientes achètent</div>' + lRef + lRc + lTop + '</div>' +
          '<div class="pm-card"><div class="pm-k">Ce que ça représente</div>' + lBt + lBc + lCa + '</div></div></div>';
      }
      return h;
    } catch (e) { return ''; }
  }
  // Dans la fiche d'un produit : ce produit chez mes clientes, face à un secteur moyen (vue interne seulement).
  function pmFiche(l, d, vp) {
    if (!PM_V.fiche || vp) return '';
    try {
      var sec = pmSecteur(d), M = pmMoy(d), x, m, n, bt, ca, g;
      if (!sec || !M) return '';
      g = M.g; m = M.p[l.cip]; x = sec.par[l.cip];
      n = x ? x.n : 0; bt = x ? x.bt / sec.nm : 0; ca = x ? x.ca / sec.nm : 0;
      var titre = moyTxt('<div class="pm-t">Mon secteur comparé à la moyenne Intégral</div>') +
        '<div class="pm-s">Ce produit · ' + esc(pmPer(d)) + '</div>' + pmCouv(d);
      if (!m) {
        return '<div class="pm-wrap pm-fiche" data-pm="fiche"><div class="pm-card">' + titre +
          '<div class="pm-vide">Moins de ' + fr(M.seuil) + moyTxt(' officines achètent ce produit sur tout le réseau : pas de moyenne Intégral. ') +
          (n > 0 ? 'Dans mon secteur, ' + fr(n) + ' officine' + (n > 1 ? 's l\'achètent' : ' l\'achète') + '.' : 'Aucune de mes clientes ne l\'a acheté.') + '</div></div></div>';
      }
      return '<div class="pm-wrap pm-fiche" data-pm="fiche"><div class="pm-card">' + titre +
        pmLigne('n', 'Mes clientes qui l\'achètent', n, m[0], pmEnt, pmDec, pmMoyLib()) +
        pmLigne('part', 'Part de mes clientes qui l\'achètent', n / sec.nCl, m[0] / g.nCl, pmPct, pmPct, pmMoyLib()) +
        pmLigne('bt', 'Boîtes par mois', bt, m[1], pmNb, pmNb, pmMoyLib()) +
        pmLigne('ca', 'Chiffre d\'affaires par mois (HT)', ca, m[2], pmEur, pmEur, pmMoyLib()) +
        pmLigne('btCl', 'Boîtes par cliente qui l\'achète, par mois', n > 0 ? bt / n : 0, m[1] / m[0], pmNb, pmNb, pmMoyLib()) +
        '</div></div>';
    } catch (e) { return ''; }
  }
  // Dans la liste : sous chaque produit, mes clientes qui l'achètent face à un secteur moyen (une barre comparée par produit).
  function pmListe(l, d) {
    if (!PM_V.liste) return '';
    try {
      var sec = pmSecteur(d), M = pmMoy(d), m, x;
      if (!sec || !M) return '';
      m = M.p[l.cip]; if (!m) return '';
      x = sec.par[l.cip];
      return '<span class="pm-s2" data-pm="liste"><span class="pm-n">Mes clientes qui l\'achètent</span><span class="pm-bs">' +
        '<span class="pm-b"><span class="pm-tr">' + pmBarre(x ? x.n : 0, Math.max(x ? x.n : 0, m[0])) + '</span><span class="pm-sp"></span></span>' +
        '<span class="pm-b fr"><span class="pm-tr">' + pmBarre(m[0], Math.max(x ? x.n : 0, m[0]), pmDec) + '</span><span class="pm-lb">' + pmMoyLib() + '</span></span></span></span>';
    } catch (e) { return ''; }
  }
  function pmBarre(v, max, fmt) {
    var w = v > 0 ? Math.max(2, Math.min(100, v / (max || 1e-9) * 100)) : 0;
    return '<i style="width:calc((100% - 80px) * ' + (w / 100).toFixed(3) + ')"></i><b>' + (fmt || pmEnt)(v) + '</b>';
  }
  function dotCls(v) { return v <= 0 ? 'z' : v < 50 ? 'l' : 'g'; }
  function partHtml(l, partMoy, TD) {
    if (l.part === null || !(partMoy > 0)) return '<span class="cp-part-na">—</span>';
    var sg = (TD && TD[l.cip]) ? signe(TD[l.cip].r) : null;
    var max = partMoy * ECHELLE_PART;
    var rempli = Math.max(0, Math.min(l.part / max, 1)) * 100;
    var repere = 100 / ECHELLE_PART;
    var pct = l.part * 100;
    var txt = l.an <= 0 ? '0 %' : pct < 0.005 ? '< 0,01 %' : fr(pct, 2) + ' %';
    return '<span class="cp-part"><span class="cp-part-t">' +
      '<span class="cp-part-f" style="width:' + rempli.toFixed(1) + '%"></span>' +
      '<span class="cp-part-m" style="left:' + repere.toFixed(1) + '%"></span></span>' +
      '<span class="cp-part-p">' + txt +
        (sg ? '<span class="cp-part-d ' + sg.cls + '" title="Évolution de notre part">' + sg.txt + '</span>' : '') +
      '</span></span>';
  }
  function etabsCellules(l) {
    if (!l.etab) {
      return '<span class="cp-etab-tot" title="Détail par établissement non disponible pour ce produit">' +
        fr(l.stock) + ' en stock · tous sites</span>';
    }
    var h = '', i;
    for (i = 0; i < ETABS.length; i++) {
      var v = l.etab[ETABS[i]];
      h += v === undefined
        ? '<span class="cp-dot-c" title="' + ETABS[i] + ' : non communiqué"><span class="cp-dot u"></span></span>'
        : '<span class="cp-dot-c" title="' + ETABS[i] + ' : ' + fr(v) + '"><span class="cp-dot ' + dotCls(v) + '"></span></span>';
    }
    return h;
  }
  function aQuiNb(l, AQ) {
    if (!AQ) return '…';
    return fr((AQ[l.cip] || []).length);
  }
  function badges(l) {
    return (l.opp && !C.vuePharma ? '<span class="cp-badge" title="Opportunité : dans le top ' + fr(C.top) + ' des ventes en France, et nos ventes sont sous notre part moyenne">Opportunité</span>' : '') +
      (l.rupt ? '<span class="cp-badge cp-badge-r">Rupture ANSM</span>' : '');
  }
  function ligneTable(l, d, AQ, TD) {
    return '<div class="cp-row' + (sel()[l.cip] ? ' pris' : '') + '" role="button" tabindex="0" onclick="V2.comptoir.ouvrir(\'' + escAttr(l.cip) + '\')"' +
      ' onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();this.click()}">' +
      boutonAdd(l.cip) +
      '<span class="cp-nom"><span class="cp-lib-l"><span class="cp-lib">' + esc(l.d) + '</span>' + badges(l) + '</span>' +
        '<span class="cp-meta">' + esc([l.labo, 'CIP ' + l.cip].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="cp-num"><b>' + (l.prix > 0 ? eur2(l.prix) : '—') + '</b>' +
        (l.ab != null ? '<i title="Abandon de marge accordé par boîte">abandon de marge −' + eur2(l.ab) + '</i>' : '') + '</span>' +
      '<span class="cp-num cp-rang">' + (l.rang ? 'n°' + fr(l.rang) : '—') + '</span>' +
      etabsCellules(l) +
      pmListe(l, d) +
      '</div>';
  }
  function carte(l, d, AQ, TD) {
    return '<div class="cp-card' + (sel()[l.cip] ? ' pris' : '') + '" role="button" tabindex="0" onclick="V2.comptoir.ouvrir(\'' + escAttr(l.cip) + '\')"' +
      ' onkeydown="if(event.target===this&&(event.key===\'Enter\'||event.key===\' \')){event.preventDefault();this.click()}">' +
      '<span class="cp-card-h"><span class="cp-card-n"><span class="cp-lib-l"><span class="cp-lib">' + esc(l.d) + '</span>' + badges(l) + '</span>' +
        '<span class="cp-meta">' + esc([l.labo, 'CIP ' + l.cip].filter(Boolean).join(' · ')) + '</span></span>' +
        '<span class="cp-num"><b>' + (l.prix > 0 ? eur2(l.prix) : '—') + '</b>' +
        (l.ab != null ? '<i>Abandon ' + eur2(l.ab) + '</i>' : '') + '</span></span>' +
      '<span class="cp-card-v">rang en France <b>' + (l.rang ? 'n°' + fr(l.rang) : '—') + '</b></span>' +
      '<span class="cp-card-b"><span class="cp-strip">' + etabsCellules(l) + '</span>' + boutonAdd(l.cip) + '</span>' +
      pmListe(l, d) +
      '</div>';
  }
  function resultatsHtml(d) {
    if (C.porte === null || C.porte === 'trouver') return cq1Zone(d);   // v1 : le champ au repos montre « Ce qui change »   // 09/11/2026 : le volet de « Ce qui change » se redessine ici aussi
    if (C.porte === 'change') return resultatsChange(d);
    if (C.porte === 'fav') return favVolet(d);
    var L = filtrees(d.lignes), AQ = aQui();
    var TD = (C.tri === 'hausse' || C.tri === 'baisse') ? tendances() : null;
    var vis = L.slice(0, C.page * PAR_PAGE), rows = '', cards = '', i;
    for (i = 0; i < vis.length; i++) { rows += ligneTable(vis[i], d, AQ, TD); cards += carte(vis[i], d, AQ, TD); }
    // 03/12/2026 — v5 : Ventes, Part, Potentiel et « À qui » sont dans le tiroir « Côté Intégral »
    var head = '<div class="cp-head"><span class="c">Panier</span><span>Produit</span><span class="n" title="Prix net payé par la pharmacie (tarif pour les non remboursables)">Prix net</span>' +
      '<span class="n" title="Rang parmi les boîtes remboursées vendues en France">France</span>';
    for (i = 0; i < ETABS.length; i++) head += '<span class="c" title="Stock du site ' + ETABS[i] + '">' + ETABS[i] + '</span>';
    head += '</div>';
    var reste = L.length - vis.length;
    return '<div class="cp-count" id="cp-count-src" data-n="' + L.length + '"></div>' +
      (L.length
        ? '<div class="cp-table">' + head + '<div class="cp-body">' + rows + '</div></div>' +
          '<div class="cp-cards">' + cards + '</div>' +
          (reste > 0 ? '<button class="cp-more" onclick="V2.comptoir.plus()">Voir ' + fr(Math.min(reste, PAR_PAGE)) +
            ' produits de plus <i>(' + fr(reste) + ' restants)</i></button>' : '')
        : C.panier ? '<div class="cp-vide">Le panier est vide.</div>'
        : '<div class="cp-vide">Aucun produit ne correspond' +
          (C.opp ? ' — retirez le filtre « Opportunités seulement » pour chercher dans tout le catalogue.' : '.') + '</div>');
  }
  function dateFr(iso) { return String(iso || '').split('-').reverse().join('/'); }
  function libCompte(n) { return fr(n) + ' produit' + (n > 1 ? 's' : ''); }
  function majResultats() {
    var box = document.getElementById('cp-res'), d = donnees();
    if (!box || !d) return;
    box.innerHTML = resultatsHtml(d);
    var src = document.getElementById('cp-count-src'), cnt = document.getElementById('cp-count');
    if (src && cnt) cnt.textContent = src.getAttribute('data-lib') || libCompte(+src.getAttribute('data-n') || 0);
    if (V2.comptoir._majMol) V2.comptoir._majMol();
    var o = document.getElementById('cp-outils'); if (o && src) o.innerHTML = outilsPanierHtml(+src.getAttribute('data-n') || 0);
  }

  // ── Courbes mois par mois ─────────────────────────────────────
  function niceMax(v) {
    if (!(v > 0)) return 1;
    var p = Math.pow(10, Math.floor(Math.log(v) / Math.LN10)), r = v / p;
    return (r <= 1 ? 1 : r <= 2 ? 2 : r <= 2.5 ? 2.5 : r <= 5 ? 5 : 10) * p;
  }
  function fmtPart(p) {
    if (p == null) return '—';
    var x = p * 100;
    return x <= 0 ? '0 %' : x < 0.005 ? '< 0,01 %' : fr(x, 2) + ' %';
  }
  function signe(x) {
    if (x == null || !isFinite(x)) return null;
    if (Math.abs(x) < 0.005) return { cls: '', txt: 'stable' };
    return { cls: x > 0 ? 'up' : 'down', txt: (x > 0 ? '▲ +' : '▼ −') + fr(Math.abs(x) * 100) + ' %' };
  }
  function largeurPan() {
    var vw = window.innerWidth || 390;
    return Math.max(260, (vw >= 1000 ? 720 - 48 : Math.min(vw, 640) - 40) - 28);   // panneau, moins ses marges et le cadre de la courbe
  }

  // SVG à sa vraie taille en pixels : les textes des axes restent à 13 px.
  // o = { id, g (groupe de survol), W, H, labels, series:[{v, cls, aire}], ref:{v, lib}, fmt, tip, aria }
  function courbe(o) {
    var pl = 58, pr = 22, pt = 14, pb = 28, W = o.W, H = o.H, n = o.labels.length;
    var w = W - pl - pr, h = H - pt - pb, max = 0, i, s, k;
    for (s = 0; s < o.series.length; s++) for (i = 0; i < n; i++) if (o.series[s].v[i] > max) max = o.series[s].v[i];
    if (o.ref && o.ref.v > max) max = o.ref.v;
    max = niceMax(max * 1.08);
    var X = function (j) { return pl + (n > 1 ? j * w / (n - 1) : w / 2); };
    var Y = function (v) { return pt + h - (v / max) * h; };
    var svg = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" aria-hidden="true">';
    for (k = 0; k <= 2; k++) {
      var gy = Y(max * k / 2).toFixed(1);
      svg += '<line class="cp-g" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + gy + '" y2="' + gy + '"/>' +
        '<text class="cp-ax" x="' + (pl - 8) + '" y="' + (+gy + 4) + '" text-anchor="end">' + o.fmt(max * k / 2) + '</text>';
    }
    var pas = (w / Math.max(1, n - 1)) < 36 ? 2 : 1, xs = [];
    for (i = 0; i < n; i++) {
      xs.push(+X(i).toFixed(1));
      if (i % pas === 0) svg += '<text class="cp-ax" x="' + X(i).toFixed(1) + '" y="' + (H - 8) + '" text-anchor="middle">' + o.labels[i] + '</text>';
    }
    if (o.ref && o.ref.v > 0) {
      var ry = Y(o.ref.v).toFixed(1);
      svg += '<line class="cp-ref" x1="' + pl + '" x2="' + (W - pr) + '" y1="' + ry + '" y2="' + ry + '"/>' +
        '<text class="cp-ax cp-ref-t" x="' + (W - pr) + '" y="' + (ry - 6) + '" text-anchor="end">' + o.ref.lib + '</text>';
    }
    var pts = [];
    for (s = 0; s < o.series.length; s++) {
      var S = o.series[s], dl = '', pp = [], dots = '', prem = -1, dern = -1;
      for (i = 0; i < n; i++) {
        var v = S.v[i];
        if (v == null) { pp.push(null); continue; }
        var x = X(i).toFixed(1), y = Y(v).toFixed(1);
        pp.push([+x, +y]);
        dl += (S.v[i - 1] == null ? 'M' : 'L') + x + ' ' + y;
        dots += '<circle class="cp-pt ' + S.cls + '" r="4" cx="' + x + '" cy="' + y + '"/>';
        if (prem < 0) prem = i;
        dern = i;
      }
      if (S.aire && prem >= 0) {
        var ai = 'M' + X(prem).toFixed(1) + ' ' + Y(0).toFixed(1);
        for (i = prem; i <= dern; i++) if (pp[i]) ai += 'L' + pp[i][0] + ' ' + pp[i][1];
        svg += '<path class="cp-aire ' + S.cls + '" d="' + ai + 'L' + X(dern).toFixed(1) + ' ' + Y(0).toFixed(1) + 'Z"/>';
      }
      svg += '<path class="cp-l ' + S.cls + '" d="' + dl + '"/>' + dots;
      pts.push(pp);
    }
    svg += '<line class="cp-chl" x1="0" x2="0" y1="' + pt + '" y2="' + (pt + h) + '" style="display:none"/>';
    for (s = 0; s < o.series.length; s++) svg += '<circle class="cp-hl ' + o.series[s].cls + '" r="5.5" cx="0" cy="0" style="display:none"/>';
    D.pts[o.id] = { p: pts, x: xs, W: W, tip: o.tip };
    return '<div class="cp-ch-w" id="' + o.id + '" data-g="' + o.g + '" tabindex="0" role="img" aria-label="' + escAttr(o.aria) + '"' +
      ' onpointermove="V2.comptoir.survol(event,this)" onpointerleave="V2.comptoir.sortie(this)"' +
      ' onkeydown="V2.comptoir.touche(event,this)" onblur="V2.comptoir.sortie(this)">' +
      svg + '</svg><div class="cp-tip" style="display:none"></div></div>';
  }

  // Le même mois s'allume sur toutes les courbes du groupe ; la bulle suit celle qu'on survole.
  function montrer(el, i) {
    var liste = document.querySelectorAll('.cp-ch-w[data-g="' + el.getAttribute('data-g') + '"]'), j, s;
    for (j = 0; j < liste.length; j++) {
      var c = liste[j], P = D.pts[c.id];
      if (!P) continue;
      var hl = c.querySelectorAll('.cp-hl'), ch = c.querySelector('.cp-chl');
      for (s = 0; s < P.p.length; s++) {
        var q = P.p[s][i];
        if (q) { hl[s].setAttribute('cx', q[0]); hl[s].setAttribute('cy', q[1]); hl[s].style.display = ''; }
        else hl[s].style.display = 'none';
      }
      if (P.x[i] != null) { ch.setAttribute('x1', P.x[i]); ch.setAttribute('x2', P.x[i]); ch.style.display = ''; }
      c._i = i;
    }
    var P0 = D.pts[el.id], tip = el.querySelector('.cp-tip'), svg = el.querySelector('svg');
    if (!P0 || !tip || !svg) return;
    tip.innerHTML = P0.tip(i);
    tip.style.display = '';
    var larg = svg.getBoundingClientRect().width || P0.W, xx = P0.x[i] * larg / P0.W, tw = tip.offsetWidth;
    tip.style.left = Math.max(0, Math.min(larg - tw, xx + 14 + tw > larg ? xx - tw - 14 : xx + 14)) + 'px';
  }

  function ligneBulle(cls, val, lib) {
    return '<span class="cp-tr">' + (cls ? '<i class="cp-lk ' + cls + '"></i>' : '') + '<b>' + val + '</b><em>' + lib + '</em></span>';
  }
  function tuile(lib, val, delta, sous) {
    var sg = signe(delta);
    return '<div class="cp-tu"><em>' + lib + '</em><b>' + val + '</b>' +
      (sg ? '<span class="cp-dl ' + sg.cls + '">' + sg.txt + '</span>' : '') + '<small>' + sous + '</small></div>';
  }
  function plage(mois, a, b) { return MOIS_C[moisCal(mois[a]) - 1] + (a === b ? '' : '–' + MOIS_C[moisCal(mois[b]) - 1]); }

  function evoHtml(l, mode) {
    var F = window.FRANCE_MOIS;
    if (!F && D.frEtat < 2) return '<p class="cp-note">Chargement des ventes France mois par mois…</p>';
    var e = evolution(l.cip);
    if (!e) return '<p class="cp-note">Les ventes du réseau ne sont pas encore chargées.</p>';
    var ANNEE = e.an;   // année du dernier mois de nos ventes (2027 dès que janvier 2027 y est)
    if (!mode) D.pts = {};
    var MA = mode === 'marche', NO = mode === 'nous';
    var W = largeurPan(), n = e.mois.length, ca = C.unite === 'ca', i, h = '';
    var labels = e.mois.map(function (m) { return MOIS_C[moisCal(m) - 1]; });
    var fmtV = ca ? eurK : numK, uni = ca ? '' : ' bt';

    // Les trois chiffres qui répondent : nos ventes montent-elles, gagnons-nous des parts, le marché bouge-t-il ?
    if (!MA) h += '<div class="cp-tus">' +
      tuile('Nos ventes', fr(e.v2 / (e.k || 1)) + ' <small>bt/mois</small>', e.v1 > 0 ? e.v2 / e.v1 - 1 : null,
        e.k ? plage(e.mois, n - e.k, n - 1) + ' face à ' + plage(e.mois, 0, e.k - 1) : '—') +
      (e.tp
        ? tuile('Notre part', fmtPart(e.tp.fin), e.tp.debut > 0 ? e.tp.fin / e.tp.debut - 1 : null,
            plage(e.mois, e.tp.c, e.tp.d) + ' face à ' + plage(e.mois, e.tp.a, e.tp.b) + ' (' + fmtPart(e.tp.debut) + ')')
        : tuile('Notre part', '—', null, e.aFrance ? 'pas assez de mois comparables' : 'pas de ventes France publiées')) +
      (NO ? '' : e.yoy != null
        ? tuile('Marché France', numK(e.y1 / e.yoyMois) + ' <small>bt/mois</small>', e.yoy,
            'janv.–' + MOIS_C[e.yoyDern - 1] + ' ' + ANNEE + ' face à ' + (ANNEE - 1))
        : tuile('Marché France', '—', null, 'non publié pour ce produit')) +
      '</div>';

    if (!MA) h += '<div class="cp-ch"><div class="cp-ch-t"><span>Nos ventes, mois par mois</span>' +
      '<span class="cp-seg" role="group" aria-label="Unité">' +
        '<button class="' + (ca ? '' : 'on') + '" aria-pressed="' + !ca + '" onclick="V2.comptoir.unite(\'q\')">Boîtes</button>' +
        '<button class="' + (ca ? 'on' : '') + '" aria-pressed="' + ca + '" onclick="V2.comptoir.unite(\'ca\')">Chiffre d\'affaires</button></span></div>' +
      courbe({ id: 'cp-c-v', g: 'n', W: W, H: 180, labels: labels, fmt: fmtV,
        series: [{ v: ca ? e.ca : e.q, cls: 'b', aire: true }],
        aria: 'Nos ventes mois par mois, ' + plage(e.mois, 0, n - 1) + ' ' + anneeDe(e.mois[n - 1]),
        tip: bulleN }) + '</div>';

    if (e.aFrance) {
      var pm = D.cache ? D.cache.partMoy : 0, avecPart = e.part.some(function (x) { return x != null; });
      if (avecPart && !MA) {
        // Même nombre de décimales sur tout l'axe (pas « 1,0 % » au-dessus de « 0,50 % »).
        var pMax = Math.max.apply(null, e.part.map(function (x) { return x || 0; }).concat([pm]));
        var decP = niceMax(pMax * 1.08) * 100 < 1.5 ? 2 : 1;
        h += '<div class="cp-ch"><div class="cp-ch-t"><span>Notre part du marché France</span></div>' +
          courbe({ id: 'cp-c-p', g: 'n', W: W, H: 160, labels: labels,
            fmt: function (v) { return v <= 0 ? '0 %' : fr(v * 100, decP) + ' %'; },
            series: [{ v: e.part, cls: 'b' }], ref: { v: pm, lib: 'notre part moyenne ' + fmtPart(pm) },
            aria: 'Notre part du marché France mois par mois', tip: bulleN }) + '</div>';
      }
      if (!NO) h += '<div class="cp-ch"><div class="cp-ch-t"><span>Le marché France, mois par mois</span>' +
        '<span class="cp-ch-lg"><span><i class="cp-lk b"></i>' + ANNEE + '</span><span><i class="cp-lk g"></i>' + (ANNEE - 1) + '</span></span></div>' +
        courbe({ id: 'cp-c-f', g: 'f', W: W, H: 170, labels: MOIS_C, fmt: numK,
          series: [{ v: e.f25, cls: 'g' }, { v: e.f26, cls: 'b' }],
          aria: 'Ventes France mois par mois, ' + ANNEE + ' face à ' + (ANNEE - 1), tip: bulleF }) + '</div>';
    } else {
      h += '<p class="cp-note">Aucune vente France publiée pour ce produit (Medic\'AM ne compte que les boîtes remboursées) : ' +
        'pas de part de marché à tracer.</p>';
    }

    // La même chose en tableau : chaque valeur se lit sans survoler.
    var rows = '';
    for (i = 0; i < n; i++) {
      rows += '<tr><td>' + MOIS_C[moisCal(e.mois[i]) - 1] + ' ' + anneeDe(e.mois[i]) + '</td><td>' + fr(e.q[i]) + '</td><td>' + eurK(e.ca[i]) + '</td>' +
        '<td>' + (e.fr[i] != null ? fr(e.fr[i]) : '—') + '</td><td>' + fmtPart(e.part[i]) + '</td></tr>';
    }
    if (!MA) h += '<details class="cp-tab"><summary>Voir les chiffres mois par mois</summary><div class="cp-tabw"><table>' +
      '<thead><tr><th>Mois</th><th>Nos boîtes</th><th>Notre CA</th><th>France</th><th>Part</th></tr></thead>' +
      '<tbody>' + rows + '</tbody></table></div></details>';
    // 29/10/2026 : plus de « mois complets » écrit en dur ; mention LUE dans MARGE_CLIENTS.pilotageMoy.couv (pmCouvT, comme la note du bas de l'écran) ; sans couv : aucune mention.
    var couvPan = MA ? '' : pmCouvT({ mois: e.mois });
    h += '<p class="cp-note">' + (MA ? '' : 'Nos ventes : réseau. ' + (couvPan ? esc(couvPan) + ' ' : '')) + 'France : Medic\'AM, boîtes remboursées, publié jusqu\'à ' +
        (F ? esc(MOIS_C[+F.meta.mois[F.meta.mois.length - 1].slice(5) - 1] + ' ' + F.meta.mois[F.meta.mois.length - 1].slice(0, 4)) : '—') +
        (MA ? '.' : '. Part = nos boîtes ÷ boîtes France du même mois.') + '</p>';
    return h;

    function bulleN(j) {
      return '<b>' + MOIS_C[moisCal(e.mois[j]) - 1] + ' ' + anneeDe(e.mois[j]) + '</b>' +
        ligneBulle('b', ca ? eurK(e.ca[j]) : fr(e.q[j]) + uni, 'nos ventes') +
        (e.aFrance
          ? (e.fr[j] != null
            ? ligneBulle('', fr(e.fr[j]) + ' bt', 'France') + ligneBulle('', fmtPart(e.part[j]), 'notre part')
            : ligneBulle('', 'pas encore publié', 'France'))
          : '');
    }
    function bulleF(j) {
      var a = e.f25[j], b = e.f26[j], sg = (a > 0 && b != null) ? signe(b / a - 1) : null;
      return '<b>' + MOIS_C[j] + '</b>' +
        ligneBulle('b', b != null ? fr(b) + ' bt' : 'pas encore publié', String(ANNEE)) +
        ligneBulle('g', a != null ? fr(a) + ' bt' : '—', String(ANNEE - 1)) +
        (sg ? ligneBulle('', sg.txt, 'sur un an') : '');
    }
  }

  // Bloc « Déjà commandé par » (21/10/2026) : les clientes qui ont déjà commandé ce produit, ou toute sa molécule.
  function dejaHtml(l, d) {
    var IX = commandes();
    if (!IX) return '';
    var restreint = !!(V2.ventesRestreintes && V2.ventesRestreintes());
    var nm = sansAccent(l.mol).trim(), grp = nm ? (molCips(d)[nm] || []) : [];
    var multi = grp.length >= 2, tout = multi && C.mol, cips = {}, i;
    if (tout) { for (i = 0; i < grp.length; i++) cips[grp[i]] = 1; } else cips[l.cip] = 1;
    var liste = listerCommandes(IX, cips);
    var titre = (restreint ? 'Vos clientes qui l\'ont commandé' : 'Déjà commandé par') + ' <span>' + fr(liste.length) + '</span>';
    var puces = multi
      ? '<div class="cp-chips cp-dc-ch" role="group" aria-label="Portée"><button class="cp-chip' + (tout ? '' : ' on') + '" aria-pressed="' + (!tout) + '" onclick="V2.comptoir.dcMol(false)">Ce produit</button>' +
        '<button class="cp-chip' + (tout ? ' on' : '') + '" aria-pressed="' + tout + '" onclick="V2.comptoir.dcMol(true)">Toute la molécule (' + fr(grp.length) + ' produits)</button></div>'
      : '';
    var corps;
    if (!liste.length) {
      corps = '<p class="cp-note">' + (tout ? 'Aucune de vos clientes n\'a commandé cette molécule sur la période.' : 'Aucune de vos clientes ne l\'a commandé sur la période.') + '</p>';
    } else {
      var n = liste.length, per = IX.debut === IX.fin ? 'en ' + moisLib(IX.debut) : 'de ' + moisLib(IX.debut) + ' à ' + moisLib(IX.fin);
      corps = '<p class="cp-phrase">' + (restreint ? (n > 1 ? '<b>' + fr(n) + '</b> de vos clientes ont commandé ' : '<b>1</b> de vos clientes a commandé ')
        : (n > 1 ? '<b>' + fr(n) + '</b> clientes ont commandé ' : '<b>1</b> cliente a commandé ')) +
        (tout ? 'cette molécule ' : 'ce produit ') + esc(per) + '.</p>';
      var vis = C.dcTout ? liste : liste.slice(0, OFF_VISIBLES);
      for (i = 0; i < vis.length; i++) {
        var o = vis[i], p = officine(o.id) || {};
        corps += '<button class="cp-dc-l" onclick="V2.comptoir.versOfficine(\'' + escAttr(o.id) + '\')"><span class="cp-dc-m">' +
          '<b>' + esc(p.name || ('Officine ' + o.id)) + '</b>' +
          (p.ville ? '<span>' + esc(p.ville) + '</span>' : '') +
          '<span>Dernière commande : ' + esc(moisLib(o.dern)) + '</span></span>' +
          '<span class="cp-dc-q"><b>' + fr(o.q) + '</b> <small>bt</small></span></button>';
      }
      if (!C.dcTout && liste.length > OFF_VISIBLES) {
        corps += '<button class="cp-more" onclick="V2.comptoir.dcTout()">Voir les ' + fr(liste.length - OFF_VISIBLES) + ' autres</button>';
      }
    }
    return '<p class="cp-st" id="cp-dc-t">' + titre + '</p>' + puces + corps;
  }

  // ── Rendu v4 « Le mélange » (22/10/2026) : squelette v1 (panneau 720 px, en-tête, tuiles) + fil numéroté v3 (cinq blocs, phrases). ──
  // Rien n'est recalculé ici : chaque chiffre vient de V2.comptoir.stats(l, d).
  // Date d'effet du plancher de marge grossiste 2027 (arrêté du 3/8/2026), la même que PLANCHER_MG[2027] plus haut.
  var DATE_MG_2027 = '2027-01-20';
  var LIB_INDISPO = { prixFuturs: 'prix publics (JO)', prixArchive: 'prix publics passés', generiques: 'génériques', ema: 'génériques en approche',
    regional: 'valeur France', previsions: 'prévisions', ansm: 'ruptures ANSM', rappels: 'rappels de lots', has: 'avis HAS' };
  var ALERTE_FICHIERS = ['prixFuturs', 'prixArchive', 'generiques', 'ema', 'ansm', 'rappels'];
  function pctSigne(x) { return x == null ? '—' : (x > 0 ? '+' : x < 0 ? '−' : '') + fr(Math.abs(x)) + ' %'; }
  function dateJour(iso) { return dateFr(String(iso || '').slice(0, 10)); }
  function gros(t) { return '<b class="cq-g">' + t + '</b>'; }
  function eurRond(n) { n = +n || 0; return Math.abs(n) >= 1e6 ? fr(n / 1e6, Math.abs(n) >= 1e7 ? 0 : 1) + ' M€' : Math.abs(n) >= 1e3 ? fr(n / 1e3) + ' k€' : fr(n) + ' €'; }

  function bloc(num, titre, corps, cls) {
    return '<section class="cq-bl ' + (cls || '') + '" aria-labelledby="cq-b' + num + '"><h3 class="cq-bt" id="cq-b' + num + '"><span>' + num + '</span>' + titre + '</h3>' + corps + '</section>';
  }
  function noteBloc(t) { return '<p class="cp-note cq-nb">' + t + '</p>'; }

  // 1. Ce qui change : une carte par alerte, phrases en clair, gros badge à gauche.
  function alerte(kind, fig, texte) {
    return '<div class="cq-al cq-al-' + kind + '"><span class="cq-al-f">' + fig + '</span><p>' + texte + '</p></div>';
  }
  function blocAlertes(s, l, vp) {
    var h = '', i, x, n = 0, premierEffectif = true;
    if (s.alertePrix) {
      for (i = 0; i < s.alertePrix.evenements.length; i++) {
        x = s.alertePrix.evenements[i];
        var baisse = x.sens === 'baisse', pct = (x.ancienTtc > 0 && x.nouveauTtc != null) ? (x.nouveauTtc / x.ancienTtc - 1) * 100 : null;
        var verbe = x.aVenir ? (baisse ? 'baissera' : 'augmentera') : (baisse ? 'a baissé' : 'a augmenté');
        var t = 'Le prix public ' + verbe + (pct != null ? ' de ' + gros(fr(Math.abs(pct)) + ' %') : '') + ' le ' + dateJour(x.dateEffet) +
          (x.ancienTtc != null && x.nouveauTtc != null ? ' : ' + fr(x.ancienTtc, 2) + ' → ' + fr(x.nouveauTtc, 2) + ' € (JO).' : ' (JO).');
        if (!x.aVenir && premierEffectif) {
          premierEffectif = false;
          if (s.alertePrix.catalogueEnRetard && !vp) t += ' Le prix du catalogue n\'en tient pas encore compte : la marge pharmacien ci-dessous est calculée au nouveau prix, notre marge sur l\'ancien.';
        }
        h += alerte('prix', pct != null ? (pct < 0 ? '−' : '+') + fr(Math.abs(pct)) + ' %' : 'Prix', t); n++;
      }
    }
    var g = s.generique;
    if (g && g.statut === 'nouveau') { h += alerte('info', 'Générique', 'Un nouveau groupe de génériques est arrivé' + (g.depuis ? ' le ' + gros(dateJour(g.depuis)) : '') + '.'); n++; }
    else if (g && g.statut === 'commercialise') { h += alerte('info', 'Générique', 'Un générique est commercialisé.'); n++; }
    else if (g && g.statut === 'repertoire') { h += alerte('info', 'Générique', 'Le groupe est inscrit au répertoire des génériques (pas forcément commercialisé).'); n++; }
    if (g && g.ema && g.ema.length) {
      for (i = 0; i < g.ema.length; i++) {
        x = g.ema[i];
        h += alerte('info', 'À venir', 'Un générique approche : ' + esc(x.nom) + (x.type ? ' (' + esc(x.type) + ')' : '') + (x.statut ? ', ' + esc(x.statut) : '') + (x.date ? ', avis de l\'EMA du ' + dateJour(x.date) : '') + '.'); n++;
      }
    }
    var a = s.autres && s.autres.ansm;
    if (a) { h += alerte('warn', /rupture/i.test(a.statut || '') ? 'Rupture' : 'Tension', 'Le produit est signalé « ' + esc(a.statut) + ' » par l\'ANSM' + (a.depuis ? ' depuis le ' + dateJour(a.depuis) : '') + ' ; retour prévu : ' + gros(esc(a.retourTexte || a.retour || 'non communiqué')) + '.'); n++; }
    else if (l && l.rupt) { h += alerte('warn', 'Rupture', 'Le produit est signalé en rupture (ANSM) ; date de retour non communiquée.'); n++; }
    var r = s.autres && s.autres.rappel;
    if (r) { h += alerte('warn', 'Rappel', 'Un rappel de lots a été publié le ' + dateJour(r.date) + (r.titre ? ' : ' + esc(r.titre) : '') + (r.nbLots ? ' (' + fr(r.nbLots) + ' lot' + (r.nbLots > 1 ? 's' : '') + ')' : '') + '.'); n++; }
    var manque = s.indisponibles.filter(function (k) { return ALERTE_FICHIERS.indexOf(k) >= 0; }).map(function (k) { return LIB_INDISPO[k]; });
    if (!n) {
      h = s.chargement ? '<p class="cq-rien cq-rien-c">Vérification en cours…</p>'
        : '<p class="cq-rien"><i aria-hidden="true">✓</i>Rien à signaler sur ce produit.</p>';
    }
    if (manque.length) h += noteBloc('Non vérifié pour le moment : ' + esc(manque.join(', ')) + '.');
    return bloc(1, 'Ce qui change', h);
  }

  // Tuiles chiffrées (squelette v1) : libellé, contenu, note de période.
  function tuileT(cls, lib, unite, corps, per) {
    return '<section class="cp-t ' + cls + '" aria-label="' + esc(lib) + '"><p class="cp-tl">' + esc(lib) + (unite ? '<span>' + esc(unite) + '</span>' : '') + '</p>' +
      corps + (per ? '<p class="cp-tp">' + per + '</p>' : '') + '</section>';
  }
  function tuileVide(cls, lib, unite, raison) {
    return tuileT(cls, lib, unite, '<p class="cp-big nd">—</p><p class="cp-tx">' + esc(raison) + '</p>', '');
  }
  function minis(items) {
    var h = '<div class="cp-mn' + (items.length === 3 ? ' s3' : '') + '" style="--n:' + (items.length === 3 ? 2 : items.length) + '">', i;
    for (i = 0; i < items.length; i++) h += '<div><small>' + items[i][0] + '</small><b>' + items[i][1] + '</b></div>';
    return h + '</div>';
  }
  function reglette(m, b, h) {
    var pos = function (v) { return Math.max(0, Math.min(100, (v - 70) / 60 * 100)); };
    return '<div class="cp-rg" role="img" aria-label="Fourchette : entre ' + fr(b) + ' % et ' + fr(h) + ' %, valeur centrale ' + fr(m) + ' %">' +
      '<i style="left:' + pos(b).toFixed(1) + '%;width:' + Math.max(2, pos(h) - pos(b)).toFixed(1) + '%"></i>' +
      '<span class="z"></span><span class="m" style="left:' + pos(m).toFixed(1) + '%"></span></div>';
  }

  // 2. Les marges : deux tuiles, chacune = UNE phrase + deux barres empilées (aujourd'hui / 2027). Un chiffre ne s'écrit qu'une fois, hors barres.
  function barre(lib, reg, ab, total, max, legende) {
    var w1 = max > 0 ? reg / max * 100 : 0, w2 = max > 0 && ab ? ab / max * 100 : 0;
    return '<div class="cq-br"><div class="cq-br-h"><span>' + lib + '</span><b>' + eur2(total) + '</b></div>' +
      '<div class="cq-br-t" aria-hidden="true"><i class="cq-s1" style="width:' + w1.toFixed(2) + '%"></i>' + (w2 > 0 ? '<i class="cq-s2" style="width:' + w2.toFixed(2) + '%"></i>' : '') + '</div>' +
      (legende ? '<p class="cq-br-d"><span><i class="cq-k1"></i>marge réglementée ' + eur2(reg) + '</span>' + (ab ? '<span><i class="cq-k2"></i>abandon de marge ' + eur2(ab) + '</span>' : '') + '</p>' : '') + '</div>';
  }
  function tuileMargePharmacien(s, vp) {
    var m = s.margePharmacien, cls = vp ? 'w6 m1' : 'w3 m1';
    if (!m) return tuileVide(cls, 'Marge pharmacien', 'par boîte', 'Prix fabricant HT non disponible pour ce produit.');
    if (!m.applicable) return tuileVide(cls, 'Marge pharmacien', 'par boîte', s.famille === 'biosim' && s.rembourse == null ? 'Remboursement de ce biosimilaire inconnu : marge non calculée.' : 'Calculée pour les princeps et les biosimilaires remboursés (ni générique, ni produit non remboursable).');
    if (m.auPrixJO || m.apres) return tuileMargePrixJO(s, cls);
    var egal = Math.abs(m.delta) < 0.005, max = Math.max(m.total26, m.total27), d27 = dateFr(DATE_MG_2027);
    var diffAb = m.abandon26 != null && m.abandon27 != null && Math.round((m.abandon27 - m.abandon26) * 100) !== 0;
    return tuileT(cls, 'Marge pharmacien', 'par boîte',
      '<p class="cq-ph">Le pharmacien gagne ' + gros(eur2(m.total26)) + ' par boîte' +
        (egal ? ', ' + gros('autant') + ' en 2027' + (m.abandonEstime ? ' (estimation).' : '.') : ' aujourd\'hui, puis ' + gros(eur2(m.total27)) + ' à partir du ' + d27 + ' (' + (m.delta < 0 ? '−' : '+') + eur2(Math.abs(m.delta)) + (m.abandonEstime ? ', estimation' : '') + ').') + '</p>' +
      '<div class="cq-brs">' + barre('Aujourd\'hui', m.reglementee, m.abandon26, m.total26, max, true) +
        barre((egal ? 'En 2027 : inchangé' : 'À partir du ' + d27) + (m.abandonEstime ? ' · estimation' : ''), m.reglementee, m.abandon27, m.total27, max, diffAb) + '</div>',
      m.sansAbandon ? 'Aucun abandon de marge sur ce prix.' : m.abandonEstime ? 'Abandon de marge 2027 : estimation — <span class="cp-nb">au-dessus</span> de notre règle habituelle, le niveau 2027 n\'est pas connu.' : (s.famille === 'biosim' ? 'Par boîte, biosimilaire remboursé.' : 'Par boîte, princeps remboursable.'));
  }
  // 27/10/2026 — Nouveau prix public au JO (à venir, ou en vigueur mais absent du catalogue) : la marge se lit au nouveau
  // prix, étape par étape (aujourd'hui, date du nouveau prix, puis 20/01/2027 si le plancher change encore quelque chose).
  function tuileMargePrixJO(s, cls) {
    var m = s.margePharmacien, jo = s.prixJO, auj = m.auPrixJO || m, ap = m.apres, est = !m.sansAbandon, d27 = dateFr(DATE_MG_2027);
    var et = [[m.auPrixJO ? 'Aujourd\'hui, nouveau prix' + (est ? ' · estimation' : '') : 'Aujourd\'hui', auj.reglementee, auj.abandon26, auj.total26]];
    var ph = 'Le pharmacien gagne ' + gros(eur2(auj.total26)) + ' par boîte' + (m.auPrixJO ? ' au nouveau prix public' + (est ? ' (estimation)' : '') : (ap ? ' aujourd\'hui' : ''));
    var fin = auj, depuis27 = false, i, max = 0, h = '';
    if (ap) {
      var dAp = jo.prochain.dateEffet;
      depuis27 = dAp >= DATE_MG_2027;
      et.push(['À partir du ' + dateJour(dAp) + (est ? ' · estimation' : ''), ap.reglementee, depuis27 ? ap.abandon27 : ap.abandon26, depuis27 ? ap.total27 : ap.total26]);
      ph += ', puis ' + gros(eur2(et[1][3])) + ' à partir du ' + dateJour(dAp) + ' (' + (jo.prochain.sens === 'hausse' ? 'hausse' : 'baisse') + ' du prix public' + (est ? ', estimation' : '') + ')';
      fin = ap;
    }
    if (!depuis27) {
      if (Math.abs(fin.total27 - et[et.length - 1][3]) < 0.005) {
        if (!ap) { ph += ', ' + gros('autant') + ' en 2027'; et.push(['En 2027 : inchangé', fin.reglementee, fin.abandon27, fin.total27]); }
      } else {
        ph += ', puis ' + gros(eur2(fin.total27)) + ' à partir du ' + d27;
        et.push(['À partir du ' + d27, fin.reglementee, fin.abandon27, fin.total27]);
      }
    }
    for (i = 0; i < et.length; i++) max = Math.max(max, et[i][3]);
    for (i = 0; i < et.length; i++) {
      var leg = !i || Math.round((et[i][1] - et[i - 1][1]) * 100) !== 0 || Math.round(((et[i][2] || 0) - (et[i - 1][2] || 0)) * 100) !== 0;
      h += barre(et[i][0], et[i][1], et[i][2], et[i][3], max, leg);
    }
    return tuileT(cls, 'Marge pharmacien', 'par boîte', '<p class="cq-ph">' + ph + '.</p><div class="cq-brs">' + h + '</div>',
      'Nouveau prix publié au Journal officiel.' + (est ? ' Abandon de marge au nouveau prix : estimation, même proportion qu\'aujourd\'hui.' : ''));
  }
  function tuileNotreMarge(s) {
    var nm = s.notreMarge;
    if (nm && nm.attente) return tuileVide('w3 m1', 'Notre marge', 'par boîte', 'Estimation de la direction en cours de chargement…');
    if (nm && !(nm.boite26 > 0.004) && !(nm.boite27 > 0.004)) return tuileVide('w3 m1', 'Notre marge', 'par boîte', 'Aucune marge calculée sur ce produit par la règle du Pilotage.');
    if (!nm) return tuileVide('w3 m1', 'Notre marge', 'par boîte', 'Donnée indisponible pour ce produit.');
    var egal = nm.boite27 != null && Math.abs(nm.delta) < 0.005, d27 = dateFr(DATE_MG_2027), mx = Math.max(nm.boite26, nm.boite27 || 0);
    var bar = function (lib, v) {
      return '<div class="cq-br"><div class="cq-br-h"><span>' + lib + '</span><b>' + (v != null ? eur2(v) : '—') + '</b></div>' +
        '<div class="cq-br-t" aria-hidden="true"><i class="cq-s3" style="width:' + (v != null && mx > 0 ? (v / mx * 100).toFixed(2) : 0) + '%"></i></div></div>';
    };
    var pied = nm.source === 'pilotage' ? 'Estimation, règle du Pilotage.' : esc(nm.libelle || 'Source : direction') + (nm.disponible2027 === false ? ' Produit non prévu au catalogue 2027.' : '');
    // 27/10/2026 — Prix public en train de changer : notre marge future dépend de nos conditions au nouveau prix,
    // inconnues. Aucun chiffre 2027 (choix de Will).
    var jo = s.prixJO, ev = jo && (jo.prochain || jo.enVigueur);
    if (ev) return tuileT('w3 m1', 'Notre marge', 'par boîte',
      '<p class="cq-ph">Nous gardons ' + gros(eur2(nm.boite26)) + ' par boîte ' + (jo.prochain ? 'aujourd\'hui ; à revoir après ' : 'au prix du catalogue ; à revoir depuis ') +
        (ev.sens === 'hausse' ? 'la hausse' : 'la baisse') + ' du ' + dateJour(ev.dateEffet) + '.</p>' +
      '<div class="cq-brs">' + bar('Aujourd\'hui', nm.boite26) + '</div>', pied);
    return tuileT('w3 m1', 'Notre marge', 'par boîte',
      '<p class="cq-ph">Nous gardons ' + gros(eur2(nm.boite26)) + ' par boîte' +
        (nm.boite27 == null ? ', 2027 pas encore connue.' : egal ? ', ' + gros('autant') + ' en 2027.' : ' aujourd\'hui, puis ' + gros(eur2(nm.boite27)) + ' à partir du ' + d27 + ' (' + (nm.delta < 0 ? '−' : '+') + eur2(Math.abs(nm.delta)) + ').') + '</p>' +
      '<div class="cq-brs">' + bar('Aujourd\'hui', nm.boite26) + (nm.boite27 != null ? bar(egal ? 'En 2027 : inchangé' : 'À partir du ' + d27, nm.boite27) : '') + '</div>',
      pied);
  }
  function blocMarges(s, vp) {
    return bloc(2, 'Les marges', '<div class="cp-grid">' + tuileMargePharmacien(s, vp) + (vp ? '' : tuileNotreMarge(s)) + '</div>');
  }

  // 4. Le marché : rangée de trois tuiles (v1), puis la courbe France mois par mois.
  function blocMarche(s, l, vp) {
    var h = '', fr_ = s.france, nv = s.nosVentes, t = s.tendance;
    if (fr_) h += tuileT(vp ? 'w3' : 'm1', 'France', '2025',
      '<p class="cp-big">' + numK(fr_.boites) + ' <small>boîtes</small></p>' +
      minis([['Valeur', fr_.valeur != null ? eurK(fr_.valeur) : '—'], ['Rang', fr_.rang ? 'n°' + fr(fr_.rang) : '—']]),
      'France 2025' + (fr_.prixMoyen != null ? ' · ' + eur2(fr_.prixMoyen) + ' par boîte en moyenne' : ''));
    else h += tuileVide(vp ? 'w3' : 'm1', 'France', '2025', 'Produit absent des ventes France.');
    if (!vp) {
      if (nv) {
        var part = fr_ && fr_.boites > 0 ? nv.boitesAn / fr_.boites : null;
        h += tuileT('m1', 'Nos ventes', '',
          '<p class="cp-big">' + eurK(nv.ca) + ' <small>HT</small></p>' +
          minis([['Boîtes', fr(nv.boites)], ['Clientes', fr(nv.clientes)], ['Part', part != null ? fmtPart(part) : '—']]),
          'Nos ventes, ' + esc(nv.periode));
      } else h += tuileVide('m1', 'Nos ventes', '', 'Ventes du réseau pas encore chargées.');
    }
    // 24/11/2026 : une seule tendance France sur la fiche. Celle de l'étude (bloc 7 : les 12 derniers mois publiés face aux 12 d'avant)
    // remplace celle de tendance-data.js (janvier–juin seulement) dès qu'elle existe ; on attend son chargement plutôt que d'afficher deux chiffres de suite.
    var ef = V2.etude && V2.etude.franceEvo ? V2.etude.franceEvo(l.cip) : null, anAn = ef ? Math.round(ef.evo * 100) : t ? t.anAn : null;
    if (ef === undefined) h += tuileVide(vp ? 'w3 m1' : 'm1', 'Tendance', 'France, an/an', 'Chargement de la tendance…');
    else if (anAn != null || (t && t.previsions)) {
      var p = t && t.previsions, tonT = anAn == null ? '' : anAn > 0.5 ? ' up' : anAn < -0.5 ? ' down' : '';
      h += tuileT(vp ? 'w3 m1' : 'm1', 'Tendance', 'France, an/an',
        '<p class="cp-big' + tonT + '">' + pctSigne(anAn) + ' <small>sur un an</small></p>' +
        (p ? '<div class="cp-fc"><p class="cp-fc-h"><span>Prévision à 6 mois</span><b>' + fr(p.m6) + ' % <small>(' + fr(p.b6) + '–' + fr(p.h6) + ')</small></b></p>' +
          reglette(p.m6, p.b6, p.h6) +
          '<p class="cp-fc-n">100 = rythme des 3 derniers mois' + (p.fiable ? '' : ' · fourchette large') + ' · 3 mois : ' + fr(p.m3) + ' % · 12 mois : ' + fr(p.m12) + ' %</p></div>'
          : '<p class="cp-tx">Prévisions indisponibles.</p>'),
        anAn != null ? esc(ef ? ef.periode : t.anAnPeriode || 'même période un an avant') + (t && t.momentum != null ? ' · élan ' + pctSigne(t.momentum) + ' par mois' : '') : '');
    } else h += tuileVide(vp ? 'w3 m1' : 'm1', 'Tendance', 'France, an/an', 'Pas de tendance publiée pour ce produit.');
    return bloc(4, 'Le marché', '<div class="cp-grid">' + h + '</div>' +
      '<p class="cp-fn">' + (vp ? '' : 'Part = nos boîtes par an ÷ boîtes France 2025. ') + 'Valeur : prix public, base de remboursement.</p>' +
      '<div id="cp-evo-m" class="cp-card">' + evoHtml(l, 'marche') + '</div>');
  }

  // Par commercial : petites barres horizontales (direction seulement ; null = le bloc n'existe pas).
  function parCommercialHtml(s) {
    var pc = s.parCommercial, i, x, max = 0, h;
    if (!pc) return '';
    h = '<div class="cp-bl"><p class="cp-st">Par commercial</p>';
    if (!pc.lignes.length) return h + '<p class="cp-note">Aucune vente attribuée à un commercial.</p></div>';
    for (i = 0; i < pc.lignes.length; i++) max = Math.max(max, pc.lignes[i].ca || 0);
    h += '<p class="cp-note">Nos ventes, ' + esc(pc.periode) + ', chiffre d\'affaires HT.</p>';
    for (i = 0; i < pc.lignes.length; i++) {
      x = pc.lignes[i];
      h += '<div class="cp-pc"><b title="' + escAttr(x.nom) + '">' + esc(x.nom) + '</b>' +
        '<span class="cp-bh"><i style="width:' + (max > 0 ? Math.max(2, (x.ca || 0) / max * 100).toFixed(1) : 0) + '%"></i></span>' +
        '<strong>' + eurK(x.ca) + '</strong><small>' + fr(x.boites) + ' boîte' + (x.boites > 1 ? 's' : '') + ' · ' + fr(x.clientes) + ' cliente' + (x.clientes > 1 ? 's' : '') + '</small></div>';
    }
    return h + '</div>';
  }

  // 3. À qui le proposer (interne) : bloc à part depuis le 09/11/2026, juste après les marges. Il nomme d'autres officines :
  // jamais en vue pharmacien (le bloc n'est même pas construit).
  function blocAqui(liste, off) {
    return '<div class="cq-sep" role="note"><span>Interne</span> masqué en vue pharmacien</div><section class="cq-bl cq-bl-i" aria-labelledby="cq-b3"><h3 class="cq-bt" id="cq-b3"><span>3</span>À qui le proposer · interne</h3>' +
      (liste ? '<p class="cp-st cp-st0"><span>' + fr(liste.length) + '</span> officine' + (liste.length > 1 ? 's' : '') + ', du plus gros potentiel au plus petit</p>' : '') + off + '</section>';
  }
  // 5. Chez nous (interne) : jamais en vue pharmacien.
  function blocNous(s, l, d, ventes) {
    var h = '<div class="cq-sep" role="note"><span>Interne</span> masqué en vue pharmacien</div><section class="cq-bl cq-bl-i" aria-labelledby="cq-b5"><h3 class="cq-bt" id="cq-b5"><span>5</span>Chez nous · interne</h3>';
    h += parCommercialHtml(s);
    h += '<p class="cp-st">Nos ventes, mois par mois</p><div id="cp-evo-n" class="cp-card">' + evoHtml(l, 'nous') + '</div>';
    h += '<div class="cp-bl">' + dejaHtml(l, d) + '</div>';
    h += '<div class="cp-bl"><p class="cp-st">Potentiel</p>' + ventes + '</div>';
    return h + '</section>';
  }

  // 6. Le produit
  function fait(lib, val, det) {
    return '<div class="cp-ft"><em>' + lib + '</em><b>' + val + '</b>' + (det ? '<small>' + det + '</small>' : '') + '</div>';
  }
  function blocProduit(s, l, stock) {
    var h = '<p class="cp-st cp-st0">Stock par établissement</p>' + stock + '<div class="cp-fts">', x = s.autres, g = s.generique;
    if (g && g.statut) {
      var lib = { commercialise: 'Un générique est commercialisé', nouveau: 'Nouveau groupe de génériques', repertoire: 'Groupe inscrit au répertoire des génériques', aucun: 'Aucun générique' };
      h += fait('Générique', esc(lib[g.statut] || g.statut), g.depuis ? 'depuis le ' + dateJour(g.depuis) : g.donneesAu ? 'BDPM, données au ' + dateJour(g.donneesAu) : 'BDPM');
    }
    h += fait('Chaîne du froid', x.froid ? 'Oui, 2 à 8 °C' : 'Non');
    if (x.has) h += fait('Avis HAS', 'SMR ' + esc(x.has.smr || '—') + ' · ASMR ' + esc(x.has.asmr || '—'), 'avis du ' + dateJour(x.has.date) + (x.has.motif ? ' · ' + esc(x.has.motif) : ''));
    else h += fait('Avis HAS', 'Aucun avis récent');
    // 24/11/2026 (choix cliqué de Will) : une seule saisonnalité sur la fiche, celle de l'étude (bloc 7 : Medic'AM, années civiles complètes),
    // période écrite. On attend son chargement plutôt que d'afficher deux mois de suite ; national.json seulement si l'étude n'a pas de série France.
    // Sans statistiques (sansEtude), le bloc 7 n'est pas construit et l'étude ne se charge pas : rien à attendre.
    var es = !s.sansEtude && V2.etude && V2.etude.franceSaison ? V2.etude.franceSaison(l.cip) : null;
    if (es === undefined) h += fait('Saisonnalité', 'Chargement de la saisonnalité…');
    else if (es || (s.tendance && s.tendance.saison)) {
      var sa = es || s.tendance.saison, ind = sa.indices, mx = Math.max.apply(null, ind), bars = '', i;
      for (i = 0; i < 12; i++) bars += '<i class="' + (i + 1 === sa.moisFort ? 'f' : i + 1 === sa.moisFaible ? 'w' : '') + '" style="height:' + Math.max(8, ind[i] / (mx || 1) * 100).toFixed(0) + '%" title="' + MOIS_C[i] + '"></i>';
      h += fait('Saisonnalité', 'Fort en ' + MOIS_C[sa.moisFort - 1] + ', faible en ' + MOIS_C[sa.moisFaible - 1], es ? 'boîtes remboursées en France (Medic\'AM), ' + esc(es.periode || 'années complètes') : 'ventes France, indices du produit') +
        '<div class="cp-sai" role="img" aria-label="Indice saisonnier mois par mois, de janvier à décembre">' + bars + '</div><div class="cp-sai-m" aria-hidden="true"><span>janv.</span><span>juin</span><span>déc.</span></div>';
    }
    // 24/11/2026, choix cliqué de Will : le labo du catalogue partout (« MSD FRANCE »), le titulaire de l'AMM (BDPM) seulement à défaut.
    var nvLabo = x.nouveaute ? (l.labo || x.nouveaute.labo) : '';
    h += fait('Nouveauté', x.nouveaute ? 'AMM ' + esc(x.nouveaute.amm || '') + (nvLabo ? ' · ' + esc(nvLabo) : '') : 'Non', 'AMM de moins de 36 mois');
    return bloc(6, 'Le produit', h + '</div>', 'cq-bl-p');
  }

  function panneauHaut(l, s, vp) {
    var ab = l.ab != null;
    return '<div class="cp-hero"><div class="cp-hn"><small>' + (l.f === 'nr' ? 'Tarif' : 'Prix net') + ', par boîte</small>' +
        '<b>' + (l.prix > 0 ? eur2(l.prix) : '—') + '</b>' + (ab ? '<s>' + eur2(l.ppht) + '</s>' : '') + '</div>' +
      (ab ? '<div class="cp-hn ab"><small>Abandon de marge, par boîte</small><b>' + eur2(l.ab) + '</b></div>' : '') +
      '<div class="cp-hg">' +
        (l.f === 'nr' && l.prix > 0 ? '<span class="cp-tag">' + (l.tar ? 'Tarif au ' + dateFr(window.ETAB_PRICES.tarifDate) : 'Tarif') + '</span>' : '') +
        (l.rupt ? '<span class="cp-tag cp-tag-r">Rupture ANSM</span>' : '') +
        (l.opp && !vp ? '<span class="cp-tag">Opportunité</span>' : '') + '</div></div>';
  }

  // ── 23/10/2026 — Stock par établissement + ventes depuis janvier (vue interne seulement) ──
  // Les ventes par établissement sont une donnée PROTÉGÉE (etab-ventes-data.js, Supabase) : demandées à
  // l'ouverture d'un panneau en vue interne, jamais au démarrage, jamais en vue pharmacien.
  var MOIS_LONG = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function ventesEtab() {
    var E = window.ETAB_VENTES;
    return E && E.v && E.sites && E.a && E.de ? E : null;
  }
  function demanderVentesEtab() {
    if (window.ETAB_VENTES || D.evEtat) return;
    D.evEtat = 1;
    try {
      if (!V2.loadFiles) { D.evEtat = 3; return; }
      V2.loadFiles(['etabventes']).then(function () { D.evEtat = ventesEtab() ? 2 : 3; planRerender(); },
        function () { D.evEtat = 3; planRerender(); });
    } catch (x) { D.evEtat = 3; }
  }
  function jjmm(iso) { var p = String(iso || '').split('-'); return p.length >= 3 ? p[2].slice(0, 2) + '/' + p[1] : ''; }
  // « Stock déclaré au 15/09 (POS 21/09, SEP 17/09). » — les dates viennent de ETAB_PRICES.siteDates.
  function noteStockDate() {
    var SD = (window.ETAB_PRICES && window.ETAB_PRICES.siteDates) || {}, nb = {}, i, d, best = null, autres = [];
    for (i = 0; i < ETABS.length; i++) { d = SD[ETABS[i]]; if (d) nb[d] = (nb[d] || 0) + 1; }
    for (d in nb) if (Object.prototype.hasOwnProperty.call(nb, d) && (best === null || nb[d] > nb[best] || (nb[d] === nb[best] && d > best))) best = d;
    if (best === null) return 'Stock déclaré par chaque établissement.';
    for (i = 0; i < ETABS.length; i++) { d = SD[ETABS[i]]; if (d && d !== best) autres.push([d, ETABS[i]]); }
    autres.sort(function (a, b) { return a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : a[1] < b[1] ? -1 : 1; });
    return 'Stock déclaré au ' + jjmm(best) + (autres.length ? ' (' + autres.map(function (x) { return x[1] + ' ' + jjmm(x[0]); }).join(', ') + ')' : '') + '.';
  }
  // « Ventes du 1er janvier au 30/09 ; SEP suivi depuis juin. Export : revendeurs et négociants. »
  function noteVentes(E) {
    var m0 = +String(E.de).split('-')[1], j0 = +String(E.de).split('-')[2], i, s, dep, h = [];
    var h0 = (j0 === 1 ? '1er' : String(j0)) + ' ' + MOIS_LONG[m0 - 1];
    for (i = 0; i < ETABS.length; i++) {
      s = E.sites[ETABS[i]];
      dep = s && s.depuis ? +String(s.depuis).split('-')[1] : 0;
      if (dep > m0) h.push(ETABS[i] + ' suivi depuis ' + MOIS_LONG[dep - 1]);
    }
    return 'Ventes du ' + h0 + ' au ' + jjmm(E.a) + (h.length ? ' ; ' + h.join(', ') : '') + '. Export : revendeurs et négociants.';
  }
  // Lecture d'une case : { f: unités France, x: unités export, d: dernière vente }.
  function venteCase(E, cip, site) {
    var e = E.v[cip] && E.v[cip][site];
    return { f: e ? Math.max(0, +e[0] || 0) : 0, x: e ? Math.max(0, +e[1] || 0) : 0, d: e && e[2] ? e[2] : '' };
  }
  function ventesLignes(vc) {
    return '<span class="cp-vd">Vendu : ' + fr(vc.f) + '</span>' + (vc.x > 0 ? '<span class="cp-vd cp-vx">Export : ' + fr(vc.x) + '</span>' : '');
  }
  function ventesTitre(vc) {
    return vc.d ? 'Dernière vente : ' + dateFr(vc.d) : 'Aucune vente sur la période';
  }
  // Bloc « Stock par établissement » : en vue pharmacien, EXACTEMENT le bloc d'avant, sans aucune vente.
  function stockHtml(l, vp) {
    var E = null, i, sv, vc, st, stock;
    if (!vp) { demanderVentesEtab(); E = ventesEtab(); }
    if (l.etab) {
      stock = '<div class="cp-sgrid">';
      for (i = 0; i < ETABS.length; i++) {
        sv = l.etab[ETABS[i]];
        vc = E ? venteCase(E, l.cip, ETABS[i]) : null;
        st = sv === undefined ? 'Non communiqué' : '';
        if (vc) st = (st ? st + ' · ' : '') + ventesTitre(vc);
        stock += sv === undefined
          ? '<div class="nd"' + (st ? ' title="' + esc(st) + '"' : '') + '><em>' + ETABS[i] + '</em><b>—</b>' + (vc ? ventesLignes(vc) : '') + '</div>'
          : '<div class="' + (sv > 0 ? '' : 'zero') + '"' + (vc ? ' title="' + esc(st) + '"' : '') + '><em>' + ETABS[i] + '</em><b>' + fr(sv) + '</b>' + (vc ? ventesLignes(vc) : '') + '</div>';
      }
      stock += '</div><p class="cp-note">' + (vp ? 'Stock déclaré par chaque établissement.' : noteStockDate()) + ' ' + ETABS.join(', ') + ' : les ' + fr(ETABS.length) + ' sites de stock. « — » : non communiqué.</p>';
    } else {
      stock = '<div class="cp-sgrid"><div class="large"><em>Tous sites</em><b>' + fr(l.stock) + '</b></div></div>' +
        '<p class="cp-note">Pas de détail par établissement pour ce produit.</p>';
      if (E) {
        var cases = '';
        for (i = 0; i < ETABS.length; i++) {
          vc = venteCase(E, l.cip, ETABS[i]);
          if (E.v[l.cip] && E.v[l.cip][ETABS[i]]) cases += '<div title="' + esc(ventesTitre(vc)) + '"><em>' + ETABS[i] + '</em>' + ventesLignes(vc) + '</div>';
        }
        if (cases) stock += '<div class="cp-sgrid">' + cases + '</div>';
        else stock += '<p class="cp-note">Aucune vente depuis le ' + dateFr(E.de) + '.</p>';
      }
    }
    if (!vp) {
      if (E) stock += '<p class="cp-note">' + esc(noteVentes(E)) + '</p>';
      else if (D.evEtat === 1) stock += '<p class="cp-note">Ventes par établissement : chargement…</p>';
      else stock += '<p class="cp-note">Ventes par établissement indisponibles.</p>';
    }
    return stock;
  }

  function panneauHtml(d) {
    var l = C.cip && d.parCip[C.cip];
    if (!l) return '';
    chargerFrance();
    var FAM = V2.produits.FAM || {};
    var AQ = aQui(), liste = AQ ? (AQ[l.cip] || []) : null, i;
    var aLaMoy = l.france > 0 ? l.france * d.partMoy : 0;
    var vp = !!C.vuePharma, s = stats(l, d);

    var ventes;
    if (!(l.france > 0)) {
      ventes = '<p class="cp-phrase">Nous vendons <b>' + fr(l.an) + '</b> boîtes par an. Ce produit n\'est pas dans les ventes France ' +
        '(Open Medic) : pas de comparaison possible.</p>';
    } else {
      ventes = '<div class="cp-vgrid">' +
        '<div><em>Nos ventes</em><b>' + fr(l.an) + ' <small>boîtes par an</small></b></div>' +
        '<div><em>À notre part moyenne</em><b>' + fr(aLaMoy) + ' <small>boîtes par an</small></b></div>' +
        '<div><em>France</em><b>n°' + fr(l.rang) + '</b></div></div>' +
        (l.ecart > 0
          ? '<p class="cp-ecart">Écart : ' + fr(l.ecart) + ' boîtes par an' +
            (l.opp ? ' · potentiel ' + fr(l.pot) + ' € par an si on rejoint notre part moyenne.'
                   : ' · hors du top ' + C.top + ' France, donc pas compté comme opportunité.') + '</p>'
          : '<p class="cp-ecart plat">Nous sommes déjà à notre part moyenne, ou au-dessus.</p>');
    }

    var stock = stockHtml(l, vp);

    var off;
    if (!liste) off = '<p class="cp-note">Calcul en cours…</p>';
    else if (!liste.length) off = '<p class="cp-note">Aucune officine : ses confrères ne le prennent pas assez souvent pour le proposer.</p>';
    else {
      var vis = C.offTout ? liste : liste.slice(0, OFF_VISIBLES);
      off = '';
      for (i = 0; i < vis.length; i++) {
        var o = vis[i], p = officine(o.id) || {};
        var grp = p.groupement ? (V2.canonGrp ? (V2.canonGrp(p.groupement) || p.groupement) : p.groupement) : '';
        off += '<div class="cp-off"><div class="cp-off-m">' +
          '<b>' + esc(p.name || ('Officine ' + o.id)) + '</b>' +
          '<span>' + esc([p.ville, grp].filter(Boolean).join(' · ')) + '</span>' +
          '<span>' + fr(o.peers) + ' des ' + fr(o.n) + (o.grp ? ' confrères du groupement' : ' officines comparables') +
            ' le prennent · potentiel ' + eurK(o.pot) + '</span></div>' +
          '<button class="cp-off-b" onclick="V2.comptoir.pourOfficine(\'' + escAttr(o.id) + '\',\'' + escAttr(l.cip) + '\')">Sa liste</button></div>';
      }
      if (!C.offTout && liste.length > OFF_VISIBLES) {
        off += '<button class="cp-more" onclick="V2.comptoir.offTout()">Voir les ' + fr(liste.length - OFF_VISIBLES) + ' autres</button>';
      }
    }

    var indispo = s && s.indisponibles.filter(function (k) { return ALERTE_FICHIERS.indexOf(k) < 0; }).length ? '<p class="cp-note">Données momentanément indisponibles : ' +
      esc(s.indisponibles.filter(function (k) { return ALERTE_FICHIERS.indexOf(k) < 0; }).map(function (k) { return LIB_INDISPO[k] || k; }).join(', ')) + '.</p>' : '';
    return '<div class="cp-fond" onclick="V2.comptoir.fermer()"></div>' +
      '<aside class="cp-pan' + (vp ? ' vp' : '') + '" role="dialog" aria-label="Fiche produit">' +
      '<div class="cp-pan-h"><div class="cp-pan-id"><p class="cp-pan-t">' + esc(l.d) + '</p>' +
        '<p class="cp-meta">' + esc([l.labo, 'CIP ' + l.cip, FAM[l.f] ? FAM[l.f].l : ''].filter(Boolean).join(' · ')) + '</p></div>' +
        (V2.tiroir ? '<button class="cp-vp cp-tirb" data-tir-porte aria-expanded="false" aria-controls="tir" onclick="V2.tiroir.ouvrir(this)">' + (ICO('lock', 18, 2) || '') + 'Côté Intégral</button>' : '') +
        '<button class="cp-x" aria-label="Fermer" onclick="V2.comptoir.fermer()">' + (ICO('close', 18, 2) || '✕') + '</button></div>' +
      '<div class="cp-pan-c">' +

        (s ? panneauHaut(l, s, vp) : '') +
        pmFiche(l, d, vp) +
        (l.f === 'nr' && l.net > 0 && Math.abs(l.net - l.prix) >= 0.01 * l.prix
          ? '<p class="cp-note">Prix moyen facturé au réseau : ' + eur2(l.net) + '.</p>' : '') +
        (s ? blocAlertes(s, l, vp) + blocMarges(s, vp) + (vp ? '' : blocAqui(liste, off)) + blocMarche(s, l, vp) + (vp ? '' : blocNous(s, l, d, ventes)) + blocProduit(s, l, stock) : blocProduit({ autres: { froid: false }, generique: null, tendance: null, sansEtude: true }, l, stock)) +
        (s && V2.etude && V2.etude.bloc ? V2.etude.bloc(l, s, vp) : '') +   // 24/11/2026 : l'étude par produit (bloc 7, « La fiche enrichie » choisie par Will)
        indispo +
        '<div class="cp-ctas">' + boutonPanneau(l.cip) + boutonFavPanneau(l.cip) +
        '<button class="v2-btn v2-btn-primary cp-cta" onclick="V2.produits.ficheMarketing(\'' + escAttr(l.cip) + '\')">Fiche marketing du produit</button></div>' +
      '</div></aside>';
  }

  // Le panneau vit sous <body>, pas dans la page : #v2-root garde la
  // transformation de son animation d'entrée (mo-view-in), et un
  // position:fixed placé dedans se cale sur la page au lieu de l'écran —
  // mesuré sous WebKit à 390 px : feuille ouverte à 7 378 px du haut.
  function hote() {
    var h = document.getElementById('cp-pan-hote');
    if (!h) {
      h = document.createElement('div');
      h.id = 'cp-pan-hote';
      document.body.appendChild(h);
      window.addEventListener('hashchange', function () {
        if (!/^#produits(\/|$)/.test(location.hash)) { V2.comptoir.fermerPanneau(); C.porte = null; }   // 09/11/2026 : on revient sur les trois portes
      });
      // Les courbes sont dessinées à la largeur du panneau : on les refait si l'écran change.
      var tr = null;
      window.addEventListener('resize', function () {
        if (tr) clearTimeout(tr);
        tr = setTimeout(function () { if (C.cip) V2.comptoir.unite(C.unite); }, 200);
      });
    }
    return h;
  }
  function poserPanneau(d) { hote().innerHTML = C.cip ? panneauHtml(d) : ''; }
  // Exposé pour les tests : calcul pur, sans écran.
  V2.comptoir._indexCommandes = indexCommandes;
  V2.comptoir._listerCommandes = listerCommandes;
  V2.comptoir._dejaCommande = function (sales, cips, voit, estReste) { return listerCommandes(indexCommandes(sales, voit, estReste), cips); };
  V2.comptoir._stockHtml = stockHtml;
  V2.comptoir._portes = { changements: changements, propositions: propositions, exemples: exemples, etat: C };   // pour les tests (09/11/2026)
  V2.comptoir._repliMolecules = repliMolecules;
  // Socle de calcul (22/10/2026) : l'objet complet du panneau, et ses calculs purs pour les tests.
  V2.comptoir.stats = stats;
  V2.comptoir._fichier = fichier;   // 24/11/2026 : l'étude par produit relit marche-regional.json sans le recharger
  // 03/12/2026 — Will (question cliquée) : « ce que nous gardons par boîte » à côté de la part du réseau, dans les opportunités du listing
  // (vue Intégral seulement). MÊME chiffre que la tuile « Notre marge » du panneau produit (notreMargeDe : estimation de la direction, sinon
  // règle du Pilotage), au barème du jour : celui de 2027 à partir du 20/01/2027. Rend { v, attente } ; v = null quand rien ne se calcule.
  V2.comptoir.notreMargeBoite = function (cip, net, ppht) {
    var nm = notreMargeDe({ cip: String(cip || ''), net: +net || 0, prix: +ppht || 0 });
    if (!nm) return { v: null, attente: false };
    if (nm.attente) return { v: null, attente: true };
    var v = (maintenant().toISOString().slice(0, 10) >= DATE_MG_2027 && nm.boite27 != null) ? nm.boite27 : nm.boite26;
    return { v: v != null && v > 0.004 ? v : null, attente: false };
  };
  V2.comptoir.repose = function () { var d = donnees(); if (C.cip && d && document.getElementById('cp-pan-hote')) poserPanneau(d); };
  V2.comptoir.vuePharma = function () { return true; };   // 03/12/2026 — v5 : une seule vue
  V2.comptoir._calc = {
    pfhtDepuisPpht: pfhtDepuisPpht, margeGrossiste: margeGrossiste, margeOfficine: margeOfficine, abandon2027: abandon2027,
    margePharmacien: margePharmacien, margeAuPrix: margeAuPrix, donnees: function () { return donnees(); }, prixJO: prixJO, alertesPrix: alertesPrix, statutGenerique: statutGenerique, emaPourMolecule: emaPourMolecule,
    ansmPourCip: ansmPourCip, rappelPourCip: rappelPourCip, hasPourCip: hasPourCip, previsionsPourCip: previsionsPourCip,
    saisonDe: saisonDe, blocProduit: blocProduit, ventesProduit: ventesProduit, tuileMargePharmacien: tuileMargePharmacien, tuileNotreMarge: tuileNotreMarge,
    // Pour les tests : attendre les fichiers demandés, fixer la date du jour.
    pret: function () { return Promise.all(D.fichP || []); },
    horloge: function (f) { D.horloge = f || null; }
  };
  // Pour la recherche ⌘K (22/10/2026) : la table de repli (null tant qu'elle n'est pas prête) et sa demande.
  V2.comptoir.repliMol = repli;
  // ── P1 : commandes de la carte molécule ──
  V2.comptoir._majMol = majMol;
  V2.comptoir.molecule = function (nom) {   // depuis l'extérieur (lien de la vitrine) : remplit la recherche et montre la carte
    C.q = nom || ''; C.molSel = null; C.page = 1; C.opp = false; C.fam = 'all'; C.molProdTout = false; C.molCommTout = false; C.porte = null;
    rerender();
  };
  V2.comptoir.molChoix = function (i) { var m = MOLR.cands && MOLR.cands[i]; if (m) { C.molSel = m.cle; C.molProdTout = false; C.molCommTout = false; majMol(); } };
  V2.comptoir.molProdTout = function () { C.molProdTout = true; majMol(); };
  V2.comptoir.molCommTout = function () { C.molCommTout = true; majMol(); };
  V2.comptoir.chargerNational = chargerNat;
  V2.comptoir.fermerPanneau = function () {
    C.cip = null;
    var h = document.getElementById('cp-pan-hote');
    if (h) h.innerHTML = '';
  };

  // ═══════════════════════════════════════════════════════════════════
  // 09/11/2026 — LES TROIS PORTES (maquette B, choix de Will). Au repos, l'écran montre trois portes ; chacune ouvre son
  // volet DANS la page (pas de fenêtre par-dessus) avec un retour « ← Les trois portes ». Rien n'est recalculé ici :
  //   · Trouver un produit  = le moteur de recherche existant (filtrees), sans le filtre Opportunités ;
  //   · Ce qui change       = les règles du panneau produit : alertesPrix (prix-futurs.json), l.rupt (relevé ANSM),
  //                           V2.nouveaute (BDPM) ; libellés et durées LUS dans ces définitions ;
  //   · À proposer          = NOTRE règle, inchangée : l.opp (top C.top des ventes France ET nos ventes sous notre part moyenne) ;
  //   · Parcourir           = l'écran d'avant, entier (porte 'tout').
  // ═══════════════════════════════════════════════════════════════════
  var ICO_PORTE = {
    down: '<path d="M3 7l6 6 4-4 8 8"/><path d="M15 17h6v-6"/>',
    star: '<path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.4 6.6 19.5l1.2-6L3.3 9.3l6.1-.7L12 3z"/>'
  };
  function icoPorte(n, s) {
    return '<svg width="' + s + '" height="' + s + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICO_PORTE[n] || '') + '</svg>';
  }

  // Les trois nombres du bandeau : références du catalogue, références en stock, établissements.
  function enteteStats(d) {
    if (!d.entete) {
      var n = 0, i;
      for (i = 0; i < d.lignes.length; i++) if (d.lignes[i].stock > 0) n++;
      d.entete = { ref: d.lignes.length, stock: n, etabs: ETABS.length };
    }
    return d.entete;
  }
  // « À proposer » : exactement les lignes l.opp, du plus gros potentiel au plus petit (même tri que le tableau, tri « potentiel »).
  function propositions(d) {
    if (!d.prop) {
      d.prop = d.lignes.filter(function (l) { return l.opp; }).sort(function (a, b) { return (b.pot - a.pot) || (b.an - a.an); });
    }
    return d.prop;
  }
  // Trois exemples pour la porte 1 : les meilleurs rangs France, un seul par premier mot du nom.
  function exemples(d) {
    if (!d.exemples) {
      var L = d.lignes.filter(function (l) { return l.rang > 0; }).sort(function (a, b) { return a.rang - b.rang; }), vu = {}, out = [], i, k;
      for (i = 0; i < L.length && out.length < 3; i++) {
        k = sansAccent(L[i].d).split(/\s+/)[0];
        if (vu[k]) continue;
        vu[k] = 1; out.push(L[i]);
      }
      d.exemples = out;
    }
    return d.exemples;
  }
  // « Ce qui change » : trois listes. Une liste à null = pas encore arrivée (…Att vrai) ou indisponible (…Att faux).
  function changements(d) {
    var fp = demander('prixFuturs'), fa = demander('prixArchive'), fn = demander('ansm');
    var now = maintenant(), re = V2.produits.rupturesEtat ? V2.produits.rupturesEtat() : 2;
    var cle = [fp.etat, fa.etat, fn.etat, re, jourIso(now), window.NOUVEAUTES ? 1 : 0].join('|'), i, c, l;
    if (d.chg && d.chgCle === cle) return d.chg;
    var out = { jo: null, joAtt: fp.etat === 1 || fa.etat === 1, joDate: null, rup: null, rupAtt: re < 2, rupDate: null, nv: null, nvMois: null, nvDate: null };
    // Prix au JO : les produits du catalogue qui ont au moins une BAISSE dans alertesPrix (la même fonction que la fiche :
    // baisses déjà en vigueur depuis moins de JOURS_ALERTE_PRIX jours, ou à venir).
    if (!out.joAtt && (fp.etat === 2 || fa.etat === 2)) {
      var fut = fp.etat === 2 ? fp.data : null, arc = fa.etat === 2 ? fa.data : null, cips = {}, jo = [];
      var src = [].concat((fut && fut.changes) || [], (arc && arc.evenements) || []);
      for (i = 0; i < src.length; i++) if (src[i]) cips[String(src[i].c)] = 1;
      for (c in cips) {
        if (!Object.prototype.hasOwnProperty.call(cips, c)) continue;
        l = d.parCip[c]; if (!l) continue;
        var ev = alertesPrix(c, fut, arc, now, pfhtDepuisPpht(l.ppht, estFroid(c))).evenements.filter(function (e) { return e.sens === 'baisse'; });
        if (!ev.length) continue;
        var venir = ev.filter(function (e) { return e.aVenir; });
        jo.push({ l: l, e: venir.length ? venir[venir.length - 1] : ev[0] });   // la plus proche à venir, sinon la plus récente
      }
      jo.sort(function (a, b) {
        if (a.e.aVenir !== b.e.aVenir) return a.e.aVenir ? -1 : 1;
        if (a.e.dateEffet !== b.e.dateEffet) return (a.e.dateEffet < b.e.dateEffet ? -1 : 1) * (a.e.aVenir ? 1 : -1);
        return (a.l.rang || 1e9) - (b.l.rang || 1e9);
      });
      out.jo = jo;
      out.joDate = (fp.etat === 2 && fp.data && fp.data.generated) || (fa.etat === 2 && fa.data && fa.data.generated) || null;
    }
    // Ruptures : l.rupt (relevé ANSM, statut « Rupture de stock » seulement, v2-produits.js).
    if (re === 2) {
      out.rup = d.lignes.filter(function (x) { return x.rupt; }).sort(function (a, b) { return (a.rang || 1e9) - (b.rang || 1e9); });
      out.rupDate = fn.etat === 2 && fn.data && fn.data.generated || null;
    }
    // Nouveautés : V2.nouveaute (NOUVEAUTES, BDPM) ; la durée et la date du relevé sont celles du fichier.
    if (window.NOUVEAUTES && V2.nouveaute) {
      var nv = [];
      for (i = 0; i < d.lignes.length; i++) { var x = V2.nouveaute(d.lignes[i].cip); if (x) nv.push({ l: d.lignes[i], n: x }); }
      nv.sort(function (a, b) { return a.n.amm < b.n.amm ? 1 : a.n.amm > b.n.amm ? -1 : (a.l.rang || 1e9) - (b.l.rang || 1e9); });
      out.nv = nv;
      var meta = window.NOUVEAUTES.meta || {};
      out.nvMois = meta.mois || null; out.nvDate = meta.gen || null;
    }
    d.chg = out; d.chgCle = cle;
    return out;
  }
  // Dates des relevés derrière « Ce qui change » : lues dans les fichiers, jamais écrites en dur.
  function srcChange(X) {
    var t = [];
    if (X.joDate) t.push('Journal officiel au ' + esc(dateFr(String(X.joDate).slice(0, 10))));
    if (X.rupDate) t.push('ANSM au ' + esc(dateFr(String(X.rupDate).slice(0, 10))));
    if (X.nvDate) t.push('nouveautés au ' + esc(dateFr(String(X.nvDate).slice(0, 10))));
    return t.length ? 'Relevés : ' + t.join(' · ') + '.' : '';
  }
  function nbPorte(liste, att) { return liste ? fr(liste.length) : (att ? '…' : '—'); }

  // ── Lignes compactes (une seule cible par ligne, 56 px de haut) ──
  function ligneP(l, sous, b, i, avecBadges) {
    return '<div class="cpd-l" role="button" tabindex="0" data-cip="' + escAttr(l.cip) + '" onclick="V2.comptoir.ouvrir(\'' + escAttr(l.cip) + '\')"' + CLAVIER + '><span class="cpd-tx"><span class="cpd-nm">' + esc(l.d) +
      (avecBadges ? badges(l) : (l.rupt ? '<span class="cp-badge cp-badge-r">Rupture ANSM</span>' : '')) + '</span><span class="cpd-sb">' + esc(sous) + '</span></span>' +
      '<span class="cpd-px"><b>' + b + '</b><i>' + i + '</i></span>' + boutonFav(l.cip) + '</div>';   // 24/11/2026 : l'étoile des favoris
  }
  function stockLib(l) {
    if (!(l.stock > 0)) return 'stock à 0';
    var n = 0, k;
    if (l.etab) for (k in l.etab) if (Object.prototype.hasOwnProperty.call(l.etab, k) && l.etab[k] > 0) n++;
    return 'en stock' + (n ? ' · ' + fr(n) + ' sur ' + fr(ETABS.length) + ' sites' : '');
  }
  function plusHtml(reste) {
    return reste > 0 ? '<button class="cp-more" onclick="V2.comptoir.plus()">Voir ' + fr(Math.min(reste, PAR_PAGE)) + ' produits de plus <i>(' + fr(reste) + ' restants)</i></button>' : '';
  }
  function listePage(items, f, vide) {
    var vis = items.slice(0, C.page * PAR_PAGE), h = '', i;
    if (!items.length) return '<div class="cp-vide">' + vide + '</div>';
    for (i = 0; i < vis.length; i++) h += f(vis[i]);
    return '<div class="cpd-liste">' + h + '</div>' + plusHtml(items.length - vis.length);
  }

  // ── Volet 1 : Trouver un produit ──
  function libTrouve(n) { return C.q.trim() ? fr(n) + ' résultat' + (n > 1 ? 's' : '') : 'Les plus vendus en France'; }
  function resultatsTrouver(d, L) {
    L = L || filtrees(d.lignes);
    var vis = L.slice(0, C.page * PAR_PAGE), h = '', i;
    for (i = 0; i < vis.length; i++) {
      var l = vis[i];
      h += ligneP(l, [l.labo, 'code CIP ' + l.cip, l.rang ? 'n°' + fr(l.rang) + ' en France' : ''].filter(Boolean).join(' · '), l.prix > 0 ? eur2(l.prix) : '—', (l.prix > 0 ? (l.f === 'nr' ? 'tarif' : 'prix net') + ' · ' : '') + stockLib(l), true);
    }
    return '<div class="cp-count" id="cp-count-src" data-n="' + L.length + '" data-lib="' + esc(libTrouve(L.length)) + '"></div>' +
      (L.length ? '<div class="cpd-liste">' + h + '</div>' + plusHtml(L.length - vis.length) : '<div class="cp-vide">Aucun produit ne correspond.</div>');
  }
  function famsHtml() {
    var FAM = V2.produits.FAM || {}, i, k, h = '<button class="cp-chip' + (C.fam === 'all' ? ' on' : '') + '" onclick="V2.comptoir.fam(\'all\')">Toutes les familles</button>';
    for (i = 0; i < FAM_ORDRE.length; i++) {
      k = FAM_ORDRE[i];
      if (FAM[k]) h += '<button class="cp-chip' + (C.fam === k ? ' on' : '') + '" onclick="V2.comptoir.fam(\'' + k + '\')">' + esc(FAM[k].l) + '</button>';
    }
    return h;
  }

  // ── Volet 2 : Ce qui change (trois onglets) ──
  function resultatsChange(d) {
    var X = changements(d), onglets = [['jo', 'Prix au JO', X.jo, X.joAtt], ['rup', 'Ruptures', X.rup, X.rupAtt], ['nv', 'Nouveautés', X.nv, false]], i, tabs = '', corps = '';
    for (i = 0; i < onglets.length; i++) {
      tabs += '<button type="button" class="cpd-tab' + (C.chg === onglets[i][0] ? ' on' : '') + '" aria-pressed="' + (C.chg === onglets[i][0]) + '" onclick="V2.comptoir.onglet(\'' + onglets[i][0] + '\')">' +
        onglets[i][1] + ' <i>' + nbPorte(onglets[i][2], onglets[i][3]) + '</i></button>';
    }
    if (C.chg === 'rup') {
      corps = '<p class="cpd-lead">Produits de notre catalogue que l\'ANSM signale en « Rupture de stock »' + (X.rupDate ? ' (relevé du ' + esc(dateFr(X.rupDate)) + ')' : '') + (V2.stockDateTxt && V2.stockDateTxt() ? ' ; « en stock chez nous » : ' + esc(V2.stockDateTxt()) : '') +
        '. Les tensions d\'approvisionnement ne sont pas comptées ici ; elles figurent dans la fiche du produit.</p>';
      if (!X.rup) corps += '<div class="cp-vide">' + (X.rupAtt ? 'Le relevé de l\'ANSM arrive…' : 'Le relevé de l\'ANSM n\'est pas disponible pour le moment.') + '</div>';
      else corps += listePage(X.rup, function (l) {
        var a = ansmPourCip(fichier('ansm'), l.cip), ret = a && a.retour && /^\d{4}-\d{2}/.test(a.retour) ? moisIso(a.retour) : '';
        return ligneP(l, (a && a.depuis ? 'Rupture depuis le ' + dateJour(a.depuis) : 'Rupture signalée') + (ret ? ' · retour annoncé : ' + ret : ' · pas de date de retour'),
          l.stock > 0 ? 'en stock' : 'stock à 0', 'chez nous', false);
      }, 'Aucun produit de notre catalogue n\'est en rupture au dernier relevé.');
    } else if (C.chg === 'nv') {
      corps = '<p class="cpd-lead">Produits de notre catalogue dont l\'autorisation de mise sur le marché (AMM) date de moins de ' + (X.nvMois ? fr(X.nvMois) + ' mois' : 'quelques années') +
        (X.nvDate ? ' (BDPM, relevé du ' + esc(dateFr(X.nvDate)) + ')' : '') + '. Les plus récents d\'abord.</p>';
      if (!X.nv) corps += '<div class="cp-vide">La liste des nouveautés n\'est pas disponible pour le moment.</div>';
      else corps += listePage(X.nv, function (x) {
        return ligneP(x.l, [x.l.labo || x.n.labo, x.n.amm ? 'AMM ' + moisIso(x.n.amm) : ''].filter(Boolean).join(' · '), x.l.prix > 0 ? eur2(x.l.prix) : '—', stockLib(x.l), false);
      }, 'Aucune nouveauté dans notre catalogue.');
    } else {
      corps = '<p class="cpd-lead">Baisses du prix public publiées au Journal officiel (JO) : celles à venir, et celles déjà en vigueur depuis moins de ' + JOURS_ALERTE_PRIX + ' jours' +
        (X.joDate ? ' (relevé du ' + esc(dateFr(X.joDate)) + ')' : '') + '.</p>';
      if (!X.jo) corps += '<div class="cp-vide">' + (X.joAtt ? 'Le relevé du Journal officiel arrive…' : 'Le relevé du Journal officiel n\'est pas disponible pour le moment.') + '</div>';
      else corps += listePage(X.jo, function (x) {
        var e = x.e, pct = (e.ancienTtc > 0 && e.nouveauTtc != null) ? (e.nouveauTtc / e.ancienTtc - 1) * 100 : null;
        return ligneP(x.l, (e.aVenir ? 'À partir du ' : 'Depuis le ') + dateJour(e.dateEffet) + ' · prix public ' + (e.ancienTtc != null ? fr(e.ancienTtc, 2) + ' → ' : '') + (e.nouveauTtc != null ? eur2(e.nouveauTtc) : '—'),
          pct != null ? '−' + fr(Math.abs(pct), 1) + ' %' : '', 'de baisse · ' + (e.aVenir ? 'à venir' : 'en vigueur'), false);
      }, 'Aucune baisse de prix au Journal officiel dans notre catalogue.');
    }
    return '<div class="cpd-tabs" role="group" aria-label="Ce qui change">' + tabs + '</div>' + corps;
  }

  function retourHtml(titre) {
    return '<div class="cpd-vh"><button type="button" class="cpd-back" onclick="V2.comptoir.portes()">' + (ICO('back', 18, 2) || '←') + ' Recherche</button><h2 class="cpd-vt">' + esc(titre) + '</h2></div>';
  }
  function barrePanier() { comptoirTiroir(); return '<div id="cp-bar-hote">' + barreHtml() + '</div><i class="tir-hote" data-tir="produits" hidden></i>'; }
  // 03/12/2026 — v5 : le tiroir « Côté Intégral » de l'écran Produits, fabriqué à l'ouverture seulement.
  //  · panneau d'un produit ouvert : « Ce produit, chez nous » (notre marge, opportunité), « À qui le proposer » (noms d'autres officines),
  //    « Chez nous » (nos ventes, par secteur, potentiel, ventes par établissement) — les blocs que l'interrupteur cachait ;
  //  · sinon : notre marge, nos ventes, notre part et le potentiel des produits affichés.
  function comptoirTiroir() {
    if (!V2.tiroir) return;
    V2.tiroir.poser('produits', function () {
      var d = donnees(); if (!d) return '';
      var l = C.cip ? (d.lignes || []).filter(function (x) { return x.cip === C.cip; })[0] : null;
      if (l) return panneauTiroir(l, d);
      var L = (C.porte === 'tout' || ((C.porte === 'trouver' || C.porte === null) && String(C.q || '').trim())) ? filtrees(d.lignes) : [];   // ce que l'écran montre : Parcourir, ou les résultats d'une recherche
      var AQ = aQui(), vis = L.slice(0, 60);
      if (!vis.length) return '<div class="tir-carte"><h3>Produits</h3><p class="tir-vide">Ouvrez un produit ou cherchez-en un : sa marge et nos ventes s’affichent ici.</p></div>';
      return '<section class="tir-carte"><h3>Les produits affichés, chez nous</h3><p class="tir-leg">Notre marge par boîte (estimation), nos ventes, notre part face à notre part moyenne, le potentiel.</p>' +
        '<ol class="tir-l">' + vis.map(function (x) {
          var nm = notreMargeDe(x), m = nm && !nm.attente && nm.boite26 != null ? eur2(nm.boite26) : '—';
          return '<li><button type="button" class="tir-li tir-li-p" onclick="V2.comptoir.ouvrir(\'' + escAttr(x.cip) + '\')"><span>' + esc(x.d) +
            (x.opp ? ' <i class="cp-badge">Opportunité</i>' : '') + '<small>' + fr(x.an) + ' boîtes par an' + (x.opp ? ' · potentiel ' + eurPlein(x.pot) + ' par an' : '') + ' · à qui : ' + aQuiNb(x, AQ) + '</small></span><b>' + m + '</b></button></li>';
        }).join('') + '</ol></section>';
    });
  }
  function panneauTiroir(l, d) {
    var s = stats(l, d), AQ = aQui(), liste = AQ ? (AQ[l.cip] || []) : null, aLaMoy = l.france > 0 ? l.france * d.partMoy : 0, i;
    var ventes = !(l.france > 0)
      ? '<p class="cp-phrase">Nous vendons <b>' + fr(l.an) + '</b> boîtes par an. Ce produit n\'est pas dans les ventes France (Open Medic) : pas de comparaison possible.</p>'
      : '<div class="cp-vgrid"><div><em>Nos ventes</em><b>' + fr(l.an) + ' <small>boîtes par an</small></b></div><div><em>À notre part moyenne</em><b>' + fr(aLaMoy) + ' <small>boîtes par an</small></b></div>' +
        '<div><em>France</em><b>n°' + fr(l.rang) + '</b></div></div>' +
        (l.ecart > 0 ? '<p class="cp-ecart">Écart : ' + fr(l.ecart) + ' boîtes par an' + (l.opp ? ' · potentiel ' + fr(l.pot) + ' € par an si on rejoint notre part moyenne.' : ' · hors du top ' + C.top + ' France, donc pas compté comme opportunité.') + '</p>'
          : '<p class="cp-ecart plat">Nous sommes déjà à notre part moyenne, ou au-dessus.</p>');
    var off;
    if (!liste) off = '<p class="cp-note">Calcul en cours…</p>';
    else if (!liste.length) off = '<p class="cp-note">Aucune officine : ses confrères ne le prennent pas assez souvent pour le proposer.</p>';
    else {
      off = '';
      var vis = liste.slice(0, 30);
      for (i = 0; i < vis.length; i++) {
        var o = vis[i], p = officine(o.id) || {};
        off += '<div class="cp-off"><div class="cp-off-m"><b>' + esc(p.name || ('Officine ' + o.id)) + '</b><span>' + esc([p.ville].filter(Boolean).join(' · ')) + '</span>' +
          '<span>' + fr(o.peers) + ' des ' + fr(o.n) + (o.grp ? ' confrères du groupement' : ' officines comparables') + ' le prennent · potentiel ' + eurK(o.pot) + '</span></div>' +
          '<button class="cp-off-b" onclick="V2.tiroir.fermer(true);V2.comptoir.pourOfficine(\'' + escAttr(o.id) + '\',\'' + escAttr(l.cip) + '\')">Sa liste</button></div>';
      }
    }
    var h = '<section class="tir-carte cp-tir"><h3>Ce produit, chez nous</h3><p class="tir-leg">' + esc(l.d) + '</p>' +
      (l.opp ? '<p><span class="cp-tag">Opportunité</span></p>' : '') +
      (s ? '<div class="cp-grid">' + tuileNotreMarge(s) + '</div>' : '') + '</section>';
    // la bande « Interne · masqué en vue pharmacien » n'a plus de sens dans le tiroir (tout y est interne) : retirée
    var SEP = /<div class="cq-sep" role="note">[\s\S]*?<\/div>/;
    if (s) h += '<div class="tir-carte cp-tir">' + blocAqui(liste, off).replace(SEP, '') + '</div><div class="tir-carte cp-tir">' + blocNous(s, l, d, ventes).replace(SEP, '') + '</div>';
    if (PM_V.fiche) h += '<div class="tir-carte cp-tir">' + pmFiche(l, d, false) + '</div>';
    h += '<div class="tir-carte cp-tir"><h3>Ventes par établissement</h3>' + stockHtml(l, false) + '</div>';
    if (V2.etude && V2.etude.interne) { var ei = V2.etude.interne(l.cip); if (ei) h += '<div class="tir-carte cp-tir">' + ei + '</div>'; }
    return h;
  }

  // Tout ce qui n'est pas « Parcourir » : les portes au repos, ou l'un des trois volets.
  // ── v1 « La recherche d'abord » : l'écran s'ouvre sur un grand champ ; vide, il laisse voir « Ce qui change » ; tapé, il rend des lignes denses. ──
  function nbSites(l) {
    var n = 0, k;
    if (l.etab) for (k in l.etab) if (Object.prototype.hasOwnProperty.call(l.etab, k) && l.etab[k] > 0) n++;
    return n;
  }
  function cq1Ligne(l) {
    var nm = C.vuePharma ? null : notreMargeDe(l), n = nbSites(l), marge;
    if (C.vuePharma) marge = l.ab != null ? '<b>−' + eur2(l.ab) + '</b><i>abandon de marge</i>' : '<b>—</b><i>marge</i>';
    else if (nm && nm.attente) marge = '<b>…</b><i>notre marge</i>';
    else marge = nm && nm.boite26 != null ? '<b>' + eur2(nm.boite26) + '</b><i>notre marge</i>' : '<b>—</b><i>notre marge</i>';
    return '<div class="cq1-l" role="button" tabindex="0" data-cip="' + escAttr(l.cip) + '" onclick="V2.comptoir.ouvrir(\'' + escAttr(l.cip) + '\')"' + CLAVIER + '>' +
      '<span class="cq1-tx"><span class="cq1-nm">' + esc(l.d) + badges(l) + '</span><span class="cq1-sb">' + esc([l.labo, 'CIP ' + l.cip].filter(Boolean).join(' · ')) + '</span></span>' +
      '<span class="cq1-c cq1-px"><b>' + (l.prix > 0 ? eur2(l.prix) : '—') + '</b><i>' + (l.prix > 0 ? (l.f === 'nr' ? 'tarif' : 'prix net') : 'prix') + '</i></span>' +
      '<span class="cq1-c cq1-st' + (l.stock > 0 ? '' : ' zero') + '"><b>' + fr(l.stock > 0 ? l.stock : 0) + '</b><i>' + (l.stock > 0 ? (n ? 'dans ' + fr(n) + ' sites sur ' + fr(ETABS.length) : 'tous sites') : 'en stock') + '</i></span>' +
      '<span class="cq1-c cq1-mg">' + marge + '</span>' + boutonFav(l.cip) + '</div>';   // 24/11/2026 : l'étoile des favoris
  }
  function cq1Resultats(d) {
    var L = filtrees(d.lignes), vis = L.slice(0, C.page * PAR_PAGE), h = '', i;
    for (i = 0; i < vis.length; i++) h += cq1Ligne(vis[i]);
    return '<div class="cq1-cnt"><p id="cp-count" aria-live="polite">' + esc(libTrouve(L.length)) + '</p></div>' +
      '<div class="cp-chips cpd-chips">' + famsHtml() + '</div>' +
      (L.length ? '<div class="cq1-liste"><div class="cq1-th" aria-hidden="true"><span>Produit</span><span>Prix net</span><span>Stock</span><span>Marge</span><span></span></div>' + h + '</div>' + plusHtml(L.length - vis.length)
        : '<div class="cp-vide">Aucun produit ne correspond.</div>');
  }
  function cq1Change(d) {
    var X = changements(d), tabs = '', corps = '', liste = null, att = false, n = 0, lib = '', i;
    var T = [['jo', 'Prix au JO', X.jo, X.joAtt], ['rup', 'Ruptures', X.rup, X.rupAtt], ['nv', 'Nouveautés', X.nv, false]];
    for (i = 0; i < T.length; i++) {
      tabs += '<button type="button" class="cq1-tab' + (C.chg === T[i][0] ? ' on' : '') + '" aria-pressed="' + (C.chg === T[i][0]) + '" onclick="V2.comptoir.onglet(\'' + T[i][0] + '\')">' + T[i][1] + ' <i>' + nbPorte(T[i][2], T[i][3]) + '</i></button>';
      if (C.chg === T[i][0]) { liste = T[i][2]; att = T[i][3]; }
    }
    if (!liste) corps = '<div class="cp-vide">' + (att ? 'Le relevé arrive…' : 'Ce relevé n\'est pas disponible pour le moment.') + '</div>';
    else if (!liste.length) corps = '<div class="cp-vide">Rien à signaler dans notre catalogue.</div>';
    else {
      n = liste.length;
      for (i = 0; i < n && i < 6; i++) {
        var x = liste[i];
        if (C.chg === 'rup') {
          var a = ansmPourCip(fichier('ansm'), x.cip);
          corps += ligneP(x, a && a.depuis ? 'Rupture depuis le ' + dateJour(a.depuis) : 'Rupture signalée', x.stock > 0 ? 'en stock' : 'stock à 0', 'chez nous', false);
        } else if (C.chg === 'nv') {
          corps += ligneP(x.l, [x.l.labo || x.n.labo, x.n.amm ? 'AMM ' + moisIso(x.n.amm) : ''].filter(Boolean).join(' · '), x.l.prix > 0 ? eur2(x.l.prix) : '—', 'prix net', false);
        } else {
          var e = x.e, pct = (e.ancienTtc > 0 && e.nouveauTtc != null) ? (e.nouveauTtc / e.ancienTtc - 1) * 100 : null;
          corps += ligneP(x.l, (e.aVenir ? 'À partir du ' : 'Depuis le ') + dateJour(e.dateEffet), pct != null ? '−' + fr(Math.abs(pct), 1) + ' %' : '', 'de baisse', false);
        }
      }
      corps = '<div class="cpd-liste">' + corps + '</div>';
    }
    lib = C.chg === 'rup' ? 'toutes les ruptures' : C.chg === 'nv' ? 'toutes les nouveautés' : 'toutes les baisses';
    return '<section class="cq1-card"><h2 class="cq1-h">Ce qui change</h2><div class="cq1-tabs" role="group" aria-label="Ce qui change">' + tabs + '</div>' + corps +
      (n > 6 ? '<button type="button" class="cq1-all" onclick="V2.comptoir.porte(\'change\');V2.comptoir.onglet(\'' + C.chg + '\')">Voir ' + lib + ' (' + fr(n) + ')</button>' : '') +
      (srcChange(X) ? '<p class="cq1-src">' + srcChange(X) + '</p>' : '') + '</section>';
  }
  // Les entrées vers le reste du Catalogue : nommées, à l'écart de la recherche.
  function cq1Outils() {
    var o = [['V2.produits.setMode(\'client\')', 'Préparer une sélection pour une officine', 'Par officine, groupement, prospect ou achats'],
      ['V2.comptoir.porte(\'tout\')', 'Parcourir tout le catalogue', 'La liste complète, avec les ventes et les stocks']];
    if (V2.pages && V2.pages.molecules) o.push(['V2.go(\'molecules\')', 'Prix par produit', 'Comparer les prix d\'un même produit']);
    if (V2.pages && V2.pages.appro) o.push(['V2.go(\'appro\')', 'Appro Intégral', 'Les approvisionnements du groupe']);
    if (V2.pages && V2.pages.catalogue) o.push(['V2.go(\'catalogue\')', 'Catalogue complet', 'Toutes les références, sans filtre']);
    return '<nav class="cq1-outils" aria-label="Autres vues du catalogue">' + o.map(function (x) {
      return '<button type="button" class="cq1-o" onclick="' + x[0] + '"><b>' + esc(x[1]) + '</b><span>' + esc(x[2]) + '</span></button>';
    }).join('') + '</nav>';
  }
  // Ce que la zone sous le champ montre : la liste « Ce qui change » au repos, les lignes dès qu'on cherche.
  function cq1Zone(d) {
    if (C.q.trim() || C.fam !== 'all') return cq1Resultats(d);
    return '<div class="cq1-duo">' + cq1Change(d) + '<div id="cq1-fav-hote">' + favCarte(d) + '</div></div>' + cq1Outils();   // 24/11/2026 : « Mes favoris »
  }

  function portesHtml(d) {
    var k = C.porte;
    if (k === 'change') {
      return '<div class="cp cpd">' + retourHtml('Ce qui change') +
        '<div id="cp-res">' + resultatsChange(d) + '</div>' + barrePanier() + '</div>';
    }
    if (k === 'fav') {   // 24/11/2026
      return '<div class="cp cpd">' + retourHtml('Mes favoris') +
        '<div id="cp-res">' + favVolet(d) + '</div>' + barrePanier() + '</div>';
    }
    var e = enteteStats(d), dt = V2.stockDateTxt && V2.stockDateTxt() ? ' (' + esc(V2.stockDateTxt()) + ')' : '';
    return '<div class="cp cpd">' +
      '<section class="cpd-head"><div class="cpd-bar" aria-hidden="true"></div><div class="cpd-in">' +
        '<div><h1 class="cpd-h1">Catalogue produits</h1><div class="cpd-sub">Prix, stock et marge des ' + fr(e.etabs) + ' établissements' + dt + '</div></div>' +
        '<div class="cpd-stats"><div class="cpd-stat"><b>' + fr(e.ref) + '</b><span>références</span></div><div class="cpd-stat"><b>' + fr(e.stock) + '</b><span>en stock</span></div></div>' +
      '</div></section>' +
      '<div class="cq1-hero"><label class="cq1-champ" for="cpd-q">' + ICO('search', 24, 2) +
        '<input id="cpd-q" type="search" enterkeyhint="search" autocomplete="off" aria-label="Rechercher un produit" placeholder="Nom, molécule, CIP ou laboratoire" value="' + escAttr(C.q) + '" oninput="V2.comptoir.q(this.value)">' +
        '<button type="button" class="cq1-eff" aria-label="Effacer la recherche" onclick="V2.comptoir.effacer()">' + (ICO('close', 18, 2) || '✕') + '</button>' + '</label></div>' +
      '<div id="mo-hote">' + mo1Html(d) + '</div>' +
      '<div id="cp-res">' + cq1Zone(d) + '</div>' + barrePanier() + '</div>';
  }

  function injectPortesStyles() {
    if (document.getElementById('cpd-styles')) return;
    var s = document.createElement('style');
    s.id = 'cpd-styles';
    s.textContent = [
      // Le bandeau « Catalogue produits » sert de titre aux trois portes (maquette B) : le titre de page « Produits » s'efface là, et seulement là.
      // 23/11/2026 : à l'accueil le titre « Produits » reste dans la page pour les lecteurs d'écran et le contrôle de la CI (Playwright exige un élément VISIBLE : display:none le rendait invisible) ; il n'occupe plus aucune place à l'écran.
      '.pr-wrap>.v2-page-title:has(+.cpd>.cpd-head){display:none}',
      '.cpd-head{position:relative;margin-top:8px;background:linear-gradient(180deg,var(--card),var(--card-2));border:1px solid var(--line);border-radius:22px;box-shadow:var(--sh-2);overflow:hidden}',
      '.cpd-head::after{content:"";position:absolute;left:0;right:0;top:0;bottom:0;pointer-events:none;background:radial-gradient(520px 200px at 12% -70px,rgba(0,80,230,.12),transparent 70%)}',
      '.cpd-bar{height:5px;background:linear-gradient(90deg,var(--ip-blue-d),var(--ip-blue) 55%,var(--ip-blue))}',
      '.cpd-in{position:relative;z-index:1;display:flex;align-items:center;justify-content:space-between;gap:14px 28px;flex-wrap:wrap;padding:16px 20px}',
      '.cpd-h1{margin:0;font:800 26px/1.1 var(--font);letter-spacing:-.03em;color:var(--ip-ink)}',
      '.cpd-sub{margin-top:6px;font:600 15px/1.3 var(--font);color:var(--ip-ink-2);letter-spacing:-.01em}',
      '.cpd-stats{display:flex;gap:26px;flex-wrap:wrap}',
      '.cpd-stat b{display:block;font:700 25px/1 var(--font);font-variant-numeric:tabular-nums;letter-spacing:-.03em;color:var(--ip-ink)}',
      '.cpd-stat span{display:block;margin-top:6px;font:700 13px/1.2 var(--font);color:var(--ip-ink-2)}',
      '.cpd-q{margin:26px 2px 16px}.cpd-q h2{margin:0;font:800 26px/1.15 var(--font);letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cpd-q p{margin:6px 0 0;font:400 15px/1.45 var(--font);color:var(--cp-ink3)}',
      '.cpd-doors{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}',
      '.cpd-door{appearance:none;-webkit-appearance:none;position:relative;overflow:hidden;display:flex;flex-direction:column;text-align:left;width:100%;min-height:372px;padding:26px 26px 22px;margin:0;border-radius:26px;border:1px solid var(--line);background:linear-gradient(180deg,#fff 0%,#F6F8FC 100%);box-shadow:var(--sh-2);font:inherit;font-family:var(--font);color:inherit;cursor:pointer;transition:transform .22s var(--ease),box-shadow .26s var(--ease),border-color .2s}',
      '.cpd-door::before{content:"";position:absolute;left:0;right:0;top:0;height:170px;pointer-events:none;background:radial-gradient(ellipse 75% 100% at 28% 0%,rgba(0,80,230,.11),rgba(0,80,230,0) 72%)}',
      '.cpd-door:hover{transform:translateY(var(--mo-lift));box-shadow:var(--sh-3);border-color:color-mix(in srgb,var(--ip-blue) 26%,var(--line))}',
      '.cpd-door:active{transform:translateY(-1px) scale(.992)}',
      '.cpd-ic{position:relative;width:52px;height:52px;border-radius:16px;display:grid;place-items:center;color:#fff;background:linear-gradient(150deg,color-mix(in srgb,var(--ip-blue) 92%,#fff),var(--ip-blue) 46%,var(--ip-blue-d));box-shadow:var(--sh-blue)}',
      '.cpd-t{position:relative;display:block;margin-top:20px;font:800 25px/1.15 var(--font);letter-spacing:-.025em;color:var(--ip-ink)}',
      '.cpd-s{position:relative;display:block;margin-top:7px;font:400 14.5px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cpd-pv{position:relative;display:block;margin-top:22px}',
      '.cpd-fake{display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;border-radius:14px;border:1px solid var(--line-strong);background:#fff;box-shadow:var(--sh-1);color:var(--cp-ink3);font:500 14px/1 var(--font);white-space:nowrap;overflow:hidden}',
      '.cpd-pill em{display:block;margin-top:8px;font:600 13px/1.5 var(--font);font-style:normal;color:var(--ip-ink-2)}',
      '.cpd-rows>span{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 0;border-top:1px solid var(--line-2);font:600 14px/1.3 var(--font);color:var(--ip-ink-2)}',
      '.cpd-rows>span:first-child{border-top:0;padding-top:0}',
      '.cpd-rows b{flex:none;font:800 15px/1.2 var(--font);font-variant-numeric:tabular-nums;letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cpd-rows .n{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
      '.cpd-rows2>span{justify-content:flex-start;gap:12px}.cpd-rows2 b{min-width:2.4em}.cpd-rows2 .n{white-space:normal}',
      '.cpd-go{position:relative;margin-top:auto;padding-top:20px;display:flex;align-items:center;justify-content:space-between;font:800 15px/1.2 var(--font);color:var(--ip-blue-d)}',
      '.cpd-go i{width:38px;height:38px;border-radius:50%;display:grid;place-items:center;background:var(--halo);color:var(--ip-blue);transition:transform .22s var(--ease);font-style:normal}',
      '.cpd-door:hover .cpd-go i{transform:translateX(3px)}',
      '.cpd-all{margin-top:18px}',
      // 12/11/2026 clarté (façon 1) : l'étiquette sous chaque chiffre clé
      '.cpd-stat small{display:block;margin-top:2px;font:500 13px/1.25 var(--font);color:var(--ip-ink-2)}',
      '.cpd-rows>.cl1-src{display:block;margin-top:2px;padding:8px 0 0;border-top:1px solid var(--line-2);font:500 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cpd-rows>.cl1-src:empty{display:none}',
      '.cpd-link{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 4px;margin:0;border:0;background:none;font:700 15px/1.2 var(--font);color:var(--ip-blue-d);cursor:pointer}',
      '.cpd-link:hover{text-decoration:underline}',
      // volets
      '.cpd-vh{display:flex;align-items:center;gap:8px 14px;flex-wrap:wrap;margin:8px 0 14px}',
      '.cpd-back{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 16px 0 10px;margin:0;border-radius:999px;border:1px solid var(--line-strong);background:var(--card);box-shadow:var(--sh-1);font:700 14px/1 var(--font);color:var(--ip-blue-d);cursor:pointer}',
      '.cpd-back:hover{box-shadow:var(--sh-2)}',
      '.cpd-vt{margin:0;font:800 24px/1.15 var(--font);letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cpd-champ{display:flex;align-items:center;gap:10px;height:56px;padding:0 16px;margin-bottom:10px;border-radius:16px;border:1px solid var(--line-strong);background:var(--card);box-shadow:var(--cp-shadow);color:var(--cp-ink3)}',
      '.cpd-champ:focus-within{border-color:var(--ip-blue);box-shadow:0 0 0 3px rgba(0,80,230,.18)}',
      '.cpd-champ input{flex:1;min-width:0;height:100%;border:0;outline:none;box-shadow:none;background:transparent;-webkit-appearance:none;appearance:none;font:500 16px/1.2 var(--font);color:var(--ip-ink)}',
      '.cpd-champ input:focus,.cpd-champ input:focus-visible{outline:none;box-shadow:none}',
      '.cpd-chips{margin-bottom:6px}.cpd-chips .cp-chip{min-height:44px}',
      '.cpd-cnt{margin:14px 0 8px;font:800 13px/1.2 var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--cp-ink3)}',
      '.cpd-lead{margin:0 0 12px;font:400 14.5px/1.5 var(--font);color:var(--cp-ink3);max-width:760px}.cpd-lead b{font-variant-numeric:tabular-nums;color:var(--ip-ink)}',
      '.cpd-tabs{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}',
      '.cpd-tab{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 15px;margin:0;border-radius:999px;border:1.5px solid var(--line-strong);background:var(--card);box-shadow:var(--sh-1);font:650 14px/1 var(--font);color:var(--ip-ink-2);cursor:pointer}',
      '.cpd-tab i{font:700 13px/1 var(--font);font-style:normal;font-variant-numeric:tabular-nums;color:var(--cp-ink3)}',
      '.cpd-tab.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}.cpd-tab.on i{color:#fff}',
      '.cpd-liste{border-radius:18px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1);padding:4px 6px}',
      '.cpd-l{appearance:none;-webkit-appearance:none;display:flex;align-items:center;gap:12px;width:100%;min-height:56px;padding:11px 8px;margin:0;border:0;border-top:1px solid var(--line-2);border-radius:12px;background:none;text-align:left;font-family:var(--font);color:inherit;cursor:pointer}',
      '.cpd-l:first-child{border-top:0}.cpd-l:hover{background:var(--card-2)}',
      '.cpd-tx{flex:1;min-width:0}',
      '.cpd-nm{display:flex;align-items:center;gap:6px 8px;flex-wrap:wrap;font:700 14.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cpd-sb{display:block;margin-top:2px;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cpd-px{flex:none;max-width:42%;text-align:right}',
      '.cpd-px b{display:block;font:800 15px/1.2 var(--font);font-variant-numeric:tabular-nums;letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cpd-px i{display:block;margin-top:2px;font:400 13px/1.3 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '@media (max-width:860px){.cpd-doors{grid-template-columns:1fr;gap:14px}',
        '.cpd-door{min-height:0;padding:20px 18px 16px;border-radius:22px}.cpd-door::before{height:110px}',
        '.cpd-ic{position:absolute;right:16px;top:16px;width:44px;height:44px;border-radius:14px}',
        '.cpd-t{margin-top:0;font-size:22px;padding-right:56px}.cpd-s{padding-right:56px}',
        '.cpd-pv{margin-top:14px}.cpd-go{padding-top:10px}.cpd-go i{display:none}.cpd-fake{height:44px}.cpd-stats{gap:20px}}',
      '@media (max-width:560px){.cpd-stat b{font-size:21px}.cpd-stats{gap:18px}.cpd-q{margin-top:20px}.cpd-h1{font-size:23px}.cpd-q h2{font-size:23px}.cpd-vt{font-size:22px}.cpd-in{padding:16px}}',
      // ── v1 « La recherche d'abord » (préfixe cq1-) : bandeau, grand champ, deux listes au repos, lignes denses ──
      '.pr-wrap>.v2-page-title:has(+.cpd>.cpd-vh){display:none}',
      '.cpd-back,.cpd-link,.cpd-go{color:var(--ip-blue)}',
      '.cpd-vh{margin:8px 0 12px}',
      '.cpd-stats{flex-wrap:nowrap;gap:22px}',
      '.cpd-stat{display:flex;align-items:baseline;gap:7px}',
      '.cpd-stat b{display:inline;font-size:21px}.cpd-stat span{display:inline;margin:0;font:600 14px/1.2 var(--font);color:var(--ip-ink-2)}',
      '.cq1-hero{position:relative;margin:22px 0 8px}',
      '.cq1-hero::before{content:"";position:absolute;left:-3%;right:-3%;top:-34px;height:150px;pointer-events:none;background:radial-gradient(ellipse 60% 100% at 50% 0%,rgba(0,80,230,.10),transparent 72%)}',
      '.cq1-champ{position:relative;display:flex;align-items:center;gap:14px;height:68px;padding:0 10px 0 22px;border-radius:20px;border:1.5px solid var(--line-strong);background:var(--card);box-shadow:0 1px 2px rgba(16,19,28,.05),0 22px 44px -26px rgba(0,80,230,.5);color:var(--ip-blue);cursor:text;transition:box-shadow .2s var(--ease),border-color .2s var(--ease)}',
      '.cq1-champ:focus-within{border-color:var(--ip-blue);box-shadow:0 0 0 4px rgba(0,80,230,.16),0 22px 44px -22px rgba(0,80,230,.55)}',
      '.cq1-champ svg{flex:none}',
      '.cq1-champ input,.cq1-champ input:focus,.cq1-champ input:focus-visible{flex:1;min-width:0;height:100%;padding:0;border:0;outline:0;box-shadow:none;background:transparent;-webkit-appearance:none;appearance:none;font:600 20px/1.2 var(--font);letter-spacing:-.01em;color:var(--ip-ink)}',
      '.cq1-champ input::placeholder{color:var(--cp-ink3);font-weight:500}',
      '.cq1-champ input::-webkit-search-cancel-button{-webkit-appearance:none}',
      '.cq1-eff{flex:none;width:48px;height:48px;padding:0;border:0;border-radius:14px;background:transparent;color:var(--cp-ink3);display:grid;place-items:center;cursor:pointer}',
      '.cq1-eff:hover{background:var(--card-2)}',
      '.cq1-champ input:placeholder-shown~.cq1-eff{display:none}',
      '.cq1-mol{margin:14px 0 4px;border-radius:16px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1)}',
      '.cq1-mol summary{list-style:none;display:flex;align-items:center;flex-wrap:wrap;gap:4px 12px;min-height:56px;padding:10px 16px;cursor:pointer}',
      '.cq1-mol summary::-webkit-details-marker{display:none}',
      '.cq1-mol-k{font:800 13px/1 var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--ip-blue)}',
      '.cq1-mol summary b{font:800 17px/1.2 var(--font);letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cq1-mol-t{flex:1 1 260px;min-width:0;font:400 14px/1.4 var(--font);color:var(--ip-ink-2)}',
      '.cq1-mol-o{margin-left:auto;font:700 14px/1 var(--font);color:var(--ip-blue)}',
      '.cq1-mol>.mo{padding:0 8px 8px}',
      '.cq1-cnt p{margin:16px 2px 4px;font:800 13px/1.2 var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--cp-ink3)}',
      '.cq1-liste{margin-top:8px;border-radius:18px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1);padding:0 6px 4px}',
      '.cq1-th,.cq1-l{display:grid;grid-template-columns:minmax(0,1fr) 120px 150px 130px;gap:14px;align-items:center}',
      '.cq1-th{padding:12px 10px 8px;border-bottom:1px solid var(--line-2);font:700 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cq1-th span:nth-child(n+2){text-align:right}',
      '.cq1-l{appearance:none;-webkit-appearance:none;width:100%;min-height:60px;padding:10px;margin:0;border:0;border-top:1px solid var(--line-2);border-radius:12px;background:none;text-align:left;font-family:var(--font);color:inherit;cursor:pointer;animation:cq1-fade .16s ease both}',
      '.cq1-th+.cq1-l{border-top:0}.cq1-l:hover,.cq1-l:focus-visible{background:var(--card-2)}',
      '.cq1-tx{min-width:0}',
      '.cq1-nm{display:flex;align-items:center;flex-wrap:wrap;gap:4px 8px;font:700 15.5px/1.3 var(--font);letter-spacing:-.01em;color:var(--ip-ink)}',
      '.cq1-sb{display:block;margin-top:2px;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cq1-c{display:block;text-align:right;white-space:nowrap}',
      '.cq1-c b{display:block;font:800 16px/1.2 var(--font);font-variant-numeric:tabular-nums;letter-spacing:-.02em;color:var(--ip-ink)}',
      '.cq1-c i{display:block;margin-top:1px;font:400 13px/1.25 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cq1-px b{font-size:18px;color:var(--ip-blue)}',
      '.cq1-st.zero b{color:var(--cp-ink3)}',
      '.cq1-duo{display:grid;grid-template-columns:minmax(0,1fr);gap:20px;margin-top:18px;align-items:start}',
      '.cq1-card{position:relative;overflow:hidden;border-radius:20px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1);padding:18px 12px 10px;animation:cq1-in .35s var(--ease) both}',
      '.cq1-card::before{content:"";position:absolute;left:0;right:0;top:0;height:120px;pointer-events:none;background:radial-gradient(ellipse 70% 100% at 20% 0%,rgba(0,80,230,.08),transparent 72%)}',
      '.cq1-card>*{position:relative}',
      '.cq1-card:nth-child(2){animation-delay:.07s}',
      '.cq1-h{margin:0 8px 10px;font:800 22px/1.15 var(--font);letter-spacing:-.025em;color:var(--ip-ink)}',
      '.cq1-tabs{display:flex;flex-wrap:wrap;gap:6px;margin:0 8px 8px}',
      '.cp-chip,.cp-sel{min-height:44px}.cp-sel{height:44px}.cp-seg button{min-height:44px}',
      '.pr-wrap>.v2-page-title:has(+.cp>.cpd-vh){display:none}',
      '.cq1-tab{appearance:none;-webkit-appearance:none;display:inline-flex;align-items:center;gap:6px;min-height:44px;padding:0 11px;margin:0;border-radius:999px;border:1.5px solid var(--line-strong);background:var(--card);font:650 14px/1 var(--font);color:var(--ip-ink-2);cursor:pointer}',
      '.cq1-tab i{font:700 13px/1 var(--font);font-style:normal;font-variant-numeric:tabular-nums;color:var(--cp-ink3)}',
      '.cq1-tab.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}.cq1-tab.on i{color:#fff}',
      '.cq1-card .cpd-liste{border:0;box-shadow:none;padding:0;background:none}',
      '.cq1-all{appearance:none;-webkit-appearance:none;display:flex;align-items:center;min-height:44px;margin:4px 8px 0;padding:0;border:0;background:none;font:700 15px/1.2 var(--font);color:var(--ip-blue);cursor:pointer}',
      '.cq1-all:hover{text-decoration:underline}',
      '.cq1-src{margin:6px 8px 6px;font:400 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cq1-outils{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-top:22px}',
      '.cq1-o{appearance:none;-webkit-appearance:none;display:block;text-align:left;min-height:64px;padding:12px 16px;margin:0;border-radius:14px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1);font-family:var(--font);cursor:pointer}',
      '.cq1-o:hover{box-shadow:var(--sh-2)}',
      '.cq1-o b{display:block;font:750 15px/1.3 var(--font);color:var(--ip-blue)}',
      '.cq1-o span{display:block;margin-top:2px;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '@keyframes cq1-in{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:none}}',
      '@keyframes cq1-fade{from{opacity:0}to{opacity:1}}',
      '@media (max-width:860px){.cq1-duo{grid-template-columns:minmax(0,1fr);gap:14px}}',
      '@media (max-width:700px){.cq1-th{display:none}',
        '.cq1-l{grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"tx px" "st mg";gap:6px 14px;padding:12px 10px}',
        '.cq1-tx{grid-area:tx}.cq1-px{grid-area:px}.cq1-st{grid-area:st;text-align:left}.cq1-mg{grid-area:mg}',
        '.cq1-st,.cq1-mg{display:flex;align-items:baseline;gap:6px;flex-wrap:wrap}.cq1-st b,.cq1-mg b{display:inline;font-size:14px}.cq1-st i,.cq1-mg i{display:inline;margin:0}}',
      '@media (max-width:640px){.cq1-tab{font-size:13.5px;padding:0 9px;gap:5px}.cq1-tabs{gap:5px}.cq1-hero{margin-top:16px}.cq1-champ{height:60px;padding-left:16px}.cq1-champ input,.cq1-champ input:focus,.cq1-champ input:focus-visible{font-size:17px}',
        /* PRD-1 (26/11/2026) : les 3 onglets de « Ce qui change » sur une seule rangée qui glisse, au lieu de 2 + 1 */
        '.cq1-tabs{flex-wrap:nowrap;overflow-x:auto;-webkit-overflow-scrolling:touch;scrollbar-width:none}.cq1-tabs::-webkit-scrollbar{display:none}.cq1-tab{flex:none}',
        '.cpd-stat b{font-size:18px}.cpd-stat span{font-size:13px}.cpd-stats{gap:16px}.cq1-card .cpd-liste .cpd-l:nth-child(n+5){display:none}.cq1-h{font-size:20px}}',
      '@media (prefers-reduced-motion:reduce){.cq1-card,.cq1-l{animation:none}.cq1-champ{transition:none}}',
      // 24/11/2026 — favoris : l'étoile (cible de 44 px), la 5e colonne des lignes de recherche, la carte et le volet.
      '.cp-fav{appearance:none;-webkit-appearance:none;flex:none;display:inline-flex;align-items:center;justify-content:center;width:44px;height:44px;margin:0 -4px 0 0;padding:0;border:0;border-radius:12px;background:none;color:var(--cp-ink3);cursor:pointer}',
      '.cp-fav:hover{background:rgba(0,80,230,.08);color:var(--ip-blue)}.cp-fav.on{color:var(--ip-blue)}.cp-fav:focus-visible{outline:2px solid var(--ip-blue);outline-offset:1px}',
      '.cq1-th,.cq1-l{grid-template-columns:minmax(0,1fr) 120px 150px 130px 44px}',
      '.cq1-fav-n{font-style:normal;font-weight:700;color:var(--cp-ink3);margin-left:4px}',
      '.cq1-fav-v{margin:0 8px 10px;font:400 15px/1.5 var(--font);color:var(--cp-ink3)}.cq1-fav-v svg,.cp-vide svg{vertical-align:-3px;color:var(--ip-blue)}',
      '.cpd-fav-act{display:flex;flex-wrap:wrap;align-items:center;gap:10px 14px;margin:0 0 14px}.cpd-fav-go{min-height:44px}',
      '.cpd-fav-aide{font:400 14px/1.4 var(--font);color:var(--cp-ink3)}.cpd-fav-hors{margin-top:18px}',
      '.cpd-l-off{cursor:default}.cpd-l-off:hover{background:none}',
      '@media (max-width:700px){.cq1-l{grid-template-columns:minmax(0,1fr) auto 44px;grid-template-areas:"tx px fv" "st mg fv"}.cq1-l>.cp-fav{grid-area:fv;align-self:center}}',
      '@media (prefers-reduced-motion:reduce){.cpd-door,.cpd-go i{transition:none}}'
    ].join('\n');
    document.head.appendChild(s);
  }

  V2.comptoir.rendre = function () {
    injectStyles();
    charger();
    var d = donnees();
    if (!d) {
      var echec = V2.protegeEchec && V2.protegeEchec.catcomplet;
      return '<div class="v2-empty"><div class="v2-empty-t">' +
        (echec ? 'Le catalogue n\'a pas pu être chargé' : 'Chargement du catalogue…') + '</div>' +
        '<div class="v2-empty-d">' + (echec ? 'Vérifiez la connexion, puis revenez sur cet écran.'
          : 'Les références des 7 établissements et les ventes France arrivent (une seule fois).') + '</div></div>';
    }
    if (C.pend) { var mt = topDeMolecule(d, C.pend); C.pend = null; if (mt) C.cip = mt; }   // 21/10/2026 : molécule choisie depuis ⌘K
    injectPortesStyles();
    if (C.porte !== 'tout') { poserPanneau(d); injectMolStyles(); return portesHtml(d); }   // 09/11/2026 : les trois portes, ou l'un des trois volets
    var FAM = V2.produits.FAM || {}, i, k;
    var fams = '<button class="cp-chip' + (C.fam === 'all' ? ' on' : '') + '" onclick="V2.comptoir.fam(\'all\')">Toutes les familles</button>';
    for (i = 0; i < FAM_ORDRE.length; i++) {
      k = FAM_ORDRE[i];
      if (FAM[k]) fams += '<button class="cp-chip' + (C.fam === k ? ' on' : '') + '" onclick="V2.comptoir.fam(\'' + k + '\')">' + esc(FAM[k].l) + '</button>';
    }
    var tops = [50, 100, 200, 500], selTop = '';
    for (i = 0; i < tops.length; i++) selTop += '<option value="' + tops[i] + '"' + (C.top === tops[i] ? ' selected' : '') + '>Meilleures ventes France : top ' + tops[i] + '</option>';
    var tris = [['rang', 'rang France'], ['az', 'A → Z']], selTri = '';   // 03/12/2026 — v5 : les tris sur nos ventes et le potentiel trahiraient le tiroir
    for (i = 0; i < tris.length; i++) selTri += '<option value="' + tris[i][0] + '"' + (C.tri === tris[i][0] ? ' selected' : '') + '>Trier : ' + tris[i][1] + '</option>';

    var n = filtrees(d.lignes).length;
    var MOIS = ['', 'janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
    // 29/10/2026 : plus de « mois complets » écrit en dur ; les mois incomplets sont LUS dans MARGE_CLIENTS.pilotageMoy.couv (même texte que le bloc et le Pilotage).
    var periode = d.mois.length ? MOIS[moisCal(d.mois[0])] + '–' + MOIS[moisCal(d.mois[d.mois.length - 1])] + ' (' + d.mois.length + ' mois)' : '—';
    var couvNote = pmCouvT(d);

    poserPanneau(d);
    injectMolStyles();
    return '<div class="cp">' + retourHtml('Parcourir tout le catalogue') + pmTete(d) +
      '<div class="cp-tete">' +
        '<div class="cp-tete-l"><span class="cp-sous">Catalogue des 7 établissements</span><span class="cp-n" id="cp-count">' + libCompte(n) + '</span></div>' +
        '<div class="cp-search">' + ICO('search', 18, 2) +
          '<input type="search" autocomplete="off" enterkeyhint="search" placeholder="Nom, CIP, molécule, laboratoire…" value="' + escAttr(C.q) + '"' +
          ' oninput="V2.comptoir.q(this.value)">' +
        '</div>' +
        '<div class="cp-chips">' + fams + '</div>' +
        '<div class="cp-chips cp-chips-w">' +
          // 03/12/2026 — v5 : « Opportunités seulement » retiré de l'écran (les opportunités se lisent dans le tiroir « Côté Intégral »)
          '<button class="cp-chip' + (C.stock ? ' on' : '') + '" onclick="V2.comptoir.stock()">En stock</button>' +
          '<select class="cp-sel" aria-label="Meilleures ventes France" onchange="V2.comptoir.top(this.value)">' + selTop + '</select>' +
          '<select class="cp-sel" aria-label="Tri" onchange="V2.comptoir.tri(this.value)">' + selTri + '</select>' +
        '</div>' +
        '<div class="cp-chips" id="cp-outils">' + outilsPanierHtml(n) + '</div>' +
        '<div class="cp-leg"><span><i class="cp-dot g"></i>stock ≥ 50</span><span><i class="cp-dot l"></i>1 à 49</span>' +
          '<span><i class="cp-dot z"></i>0</span><span><i class="cp-leg-m"></i>part moyenne ' + fr(d.partMoy * 100, 2) + ' %</span><span>' + ETABS.join(', ') + ' : les ' + fr(ETABS.length) + ' sites de stock</span></div>' +
      '</div>' +
      '<div id="mo-hote">' + mo1Html(d) + '</div>' +
      '<div id="cp-res">' + resultatsHtml(d) + '</div>' +
      '<div id="cp-bar-hote">' + barreHtml() + '</div>' +
      '<p class="cp-src">Opportunité = dans le top ' + C.top + ' des ventes France et nos ventes sous notre part moyenne. ' +
        'Nos ventes : réseau, ' + esc(periode) + ', ramenées à l\'année. ' + (couvNote ? esc(couvNote) + ' ' : '') + 'Ventes France : Open Medic' +
        (d.natGen ? ' (mis à jour le ' + esc(String(d.natGen).split('-').reverse().join('/')) + ')' : '') + '. ' +
        'Stock par établissement connu pour ' + fr(d.nDetail) + ' références ; ailleurs, stock total des 7 sites.' +
        (window.ETAB_PRICES && window.ETAB_PRICES.tarifDate
          ? ' Produits non remboursables : tarif et stock au ' + esc(dateFr(window.ETAB_PRICES.tarifDate)) +
            autresDates() + ', y compris ceux que le catalogue de juin ne connaissait pas.' : '') + '</p>' +
      '</div>';
  };

  // Sites dont le stock n'est pas à la date du tarif : « (SEP : 17/09/2026 ; POS : juillet) ».
  function autresDates() {
    var EPx = window.ETAB_PRICES, SD = EPx.siteDates || {}, parts = [];
    ETABS.forEach(function (e) {
      if (SD[e] !== EPx.tarifDate) parts.push(e + ' : ' + (SD[e] ? esc(dateFr(SD[e])) : 'juillet'));
    });
    return parts.length ? ' (' + parts.join(' ; ') + ')' : '';
  }

  function injectStyles() {
    if (document.getElementById('cp-styles')) return;
    var s = document.createElement('style');
    s.id = 'cp-styles';
    s.textContent = [
      '.cp,#cp-pan-hote{--cp-wash:#EAF1FF;--cp-deep:#0034A0;--cp-green:#0F7A52;--cp-amber:#B3263B;--cp-amberw:#FBECEE;--cp-alt:#F7F9FC;--cp-ink3:#5B6272;--cp-shadow:0 1px 2px rgba(16,19,28,.05),0 10px 26px -16px rgba(16,19,28,.28)}',
      // La lumière vient d'en haut à gauche, derrière la recherche.
      '.cp-tete{position:relative;margin:8px 0 12px;padding:14px;border-radius:16px;border:1px solid var(--line);background:radial-gradient(520px 200px at 18% -60px,rgba(0,80,230,.11),transparent 70%),radial-gradient(380px 180px at 90% -40px,rgba(0,80,230,.06),transparent 65%),var(--card)}',
      '.cp-tete-l{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:10px}',
      '.cp-sous{font:700 15px/1.2 var(--font);color:var(--ip-ink)}',
      '.cp-n{font:600 13px/1 var(--font);color:var(--cp-ink3);white-space:nowrap}',
      '.cp-search{display:flex;align-items:center;gap:10px;height:48px;padding:0 14px;margin-bottom:10px;border-radius:14px;border:1px solid rgba(16,19,28,.12);background:var(--card);box-shadow:var(--cp-shadow);color:var(--cp-ink3)}',
      '.cp-search input{flex:1;min-width:0;height:100%;border:0;outline:none;background:transparent;font-size:16px;color:var(--ip-ink)}',
      '.cp-chips{display:flex;gap:6px;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;margin-bottom:6px;align-items:center}',
      '.cp-chips::-webkit-scrollbar{display:none}',
      '.cp-chip{flex:none;min-height:36px;padding:0 12px;border-radius:999px;border:1px solid rgba(16,19,28,.12);background:var(--card);font:650 13px/1 var(--font);color:var(--ip-ink);cursor:pointer;white-space:nowrap}',
      '.cp-chip.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}',
      '.cp-sel{flex:none;min-height:36px;padding:0 10px;border-radius:999px;border:1px solid rgba(16,19,28,.12);background:var(--card);font:650 13px/1 var(--font);color:var(--ip-ink)}',
      '@media (max-width:640px){.cp-chips-w{flex-wrap:wrap;overflow-x:visible}.cp-chips-w .cp-sel{flex:1 1 100%;max-width:100%}}',
      '.cp-leg{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:6px;font:400 13px/1.3 var(--font);color:var(--cp-ink3)}',
      '.cp-leg span{display:inline-flex;align-items:center;gap:5px}',
      '.cp-leg-m{display:inline-block;width:2px;height:13px;background:var(--ip-ink)}',
      '.cp-dot{display:inline-block;width:10px;height:10px;border-radius:3px;flex:none}',
      '.cp-dot.z{background:var(--cp-amber)}',
      '.cp-dot.l{background:#EAF1FF;border:1.5px solid #0050E6}',
      '.cp-dot.g{background:var(--cp-green)}',
      '.cp-dot.u{background:transparent;border:1.5px dashed var(--cp-ink3)}',
      '.cp-badge{flex:none;display:inline-flex;align-items:center;height:20px;padding:0 7px;border-radius:6px;background:var(--cp-wash);color:var(--cp-deep);font:700 13px/1 var(--font);white-space:nowrap}',
      '.cp-badge-r{background:var(--cp-amberw);color:var(--cp-amber)}',
      '.cp-lib-l{display:flex;align-items:center;gap:6px;min-width:0;flex-wrap:wrap}',
      '.cp-lib{font:700 13.5px/1.3 var(--font);color:var(--ip-ink);text-align:left}',
      '.cp-meta{display:block;font:400 13px/1.35 var(--font);color:var(--cp-ink3);text-align:left;margin:1px 0 0}',
      '.cp-num{display:block;text-align:right;white-space:nowrap}',
      '.cp-row .cp-num i{white-space:normal}',
      '.cp-num b{display:block;font:800 13.5px/1.25 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-num i{display:block;font:400 13px/1.25 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cp-rang{font:700 13px/1 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-na,.cp-part-na{color:var(--cp-ink3);font:600 13px/1 var(--font)}',
      '.cp-part{display:flex;align-items:center;gap:6px}',
      '.cp-part-t{position:relative;flex:none;width:56px;height:16px;border-radius:5px;background:var(--cp-alt);border:1px solid rgba(16,19,28,.12)}',
      '.cp-part-f{position:absolute;left:0;top:0;bottom:0;min-width:3px;border-radius:5px;background:var(--ip-blue)}',
      '.cp-part-m{position:absolute;top:-3px;bottom:-3px;width:2px;background:var(--ip-ink);box-shadow:0 0 0 1px rgba(251,252,254,.9)}',
      '.cp-part-p{font:400 13px/1 var(--font);color:var(--cp-ink3);white-space:nowrap;font-variant-numeric:tabular-nums}',
      '.cp-aqui{display:inline-flex;align-items:center;justify-content:center;min-height:28px;padding:0 10px;border-radius:999px;background:var(--cp-wash);color:var(--cp-deep);font:750 13px/1 var(--font);white-space:nowrap}',
      '.cp-etab-tot{grid-column:span 7;font:400 13px/1.3 var(--font);color:var(--cp-ink3);text-align:center}',
      '.cp-dot-c{display:flex;align-items:center;justify-content:center}',
      // Ordinateur : le tableau. Téléphone : des cartes.
      '.cp-table{display:none}',
      '.cp-head,.cp-row{display:grid;grid-template-columns:44px minmax(190px,1.4fr) 128px 58px repeat(7,30px);align-items:center;gap:8px;padding:0 12px}',
      '.cp-head{height:34px;font:700 13px/1 var(--font);color:var(--cp-ink3);text-transform:uppercase;white-space:nowrap}',
      '.cp-head .n{text-align:right}.cp-head .c{text-align:center}',
      '.cp-body{background:var(--card);border:1px solid var(--line);border-radius:18px;box-shadow:var(--cp-shadow);overflow:hidden}',
      '.cp-row{width:100%;min-height:58px;padding-top:8px;padding-bottom:8px;border:0;border-top:1px solid var(--line);background:transparent;cursor:pointer;font:inherit;color:inherit}',
      '.cp-row:first-child{border-top:0}',
      '.cp-row:hover{background:var(--cp-alt)}',
      '.cp-row.pris,.cp-card.pris{background:var(--cp-wash)}',
      '.cp-row:focus-visible,.cp-card:focus-visible{outline:2px solid var(--ip-blue);outline-offset:-2px}',
      '.cp-add{flex:none;justify-self:center;width:44px;height:44px;border-radius:12px;border:1px solid rgba(16,19,28,.14);background:var(--card);font:700 18px/1 var(--font);color:var(--ip-blue);cursor:pointer}',
      '.cp-add.on{background:var(--ip-blue);border-color:var(--ip-blue);color:#fff}',
      '.cp-chip-add{border-style:dashed;color:var(--cp-deep)}',
      '.cp-chip:disabled{opacity:.5;cursor:default}',
      '.cp-cta2{margin-bottom:8px;border:1px solid rgba(16,19,28,.14);background:var(--card);color:var(--ip-ink)}',
      // La barre du panier reste au pied de l'écran pendant qu'on parcourt la liste (sticky : pas de position:fixed sous #v2-root).
      '#cp-bar-hote{position:sticky;bottom:calc(12px + env(safe-area-inset-bottom));z-index:5}',
      '.cp-bar{display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:12px 0 0;padding:8px 8px 8px 16px;border-radius:16px;background:var(--ip-ink);color:#fff;box-shadow:0 14px 34px -12px rgba(16,19,28,.55)}',
      '.cp-bar-n{flex:1;min-width:140px;font:500 14px/1.2 var(--font)}',
      '.cp-bar-n b{font-weight:800;font-variant-numeric:tabular-nums}',
      '.cp-bar-l{min-height:44px;padding:0 12px;border:0;border-radius:12px;background:transparent;color:#fff;font:650 14px/1 var(--font);cursor:pointer;text-decoration:underline;text-underline-offset:3px}',
      '.cp-bar-go{min-height:44px}',
      // Téléphone : le bouton rond « + » du CRM occupe le coin bas droit — la barre lui laisse la place.
      '@media (max-width:879px){.cp-bar{padding-right:80px}}',
      '.cp-nom{min-width:0}',
      '.cp-row .cp-aqui{justify-self:stretch}',
      '.cp-cards{display:flex;flex-direction:column;gap:8px}',
      '.cp-card{display:block;width:100%;padding:12px 14px;border-radius:14px;border:1px solid var(--line);background:var(--card);box-shadow:var(--cp-shadow);cursor:pointer;font:inherit;color:inherit;text-align:left}',
      '.cp-card-h{display:flex;align-items:flex-start;justify-content:space-between;gap:10px}',
      '.cp-card-n{min-width:0}',
      '.cp-card-v{display:block;margin-top:9px;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-card-v b{color:var(--ip-ink);font-weight:700}',
      '.cp-card-p{display:block;margin-top:7px}',
      '.cp-card-p .cp-part-t{width:100px}',
      '.cp-pill{display:inline-flex;align-items:center;gap:5px;min-height:26px;margin-top:8px;padding:0 10px;border-radius:999px;background:var(--cp-wash);color:var(--cp-deep);font:700 13px/1 var(--font)}',
      '.cp-card-b{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:10px;padding-top:10px;border-top:1px solid var(--line)}',
      '.cp-strip{display:flex;align-items:center;gap:5px;min-width:0}',
      '.cp-strip .cp-dot-c{width:auto}',
      '.cp-strip .cp-etab-tot{text-align:left}',
      '@media (min-width:880px){.cp-table{display:block;overflow-x:auto;-webkit-overflow-scrolling:touch}.cp-cards{display:none}}',
      '.cp-more{display:block;width:100%;min-height:46px;margin-top:10px;border-radius:14px;border:1px dashed rgba(16,19,28,.14);background:var(--cp-alt);font:700 14px/1.2 var(--font);color:var(--ip-ink);cursor:pointer}',
      '.cp-more i{font-style:normal;font-weight:500;color:var(--cp-ink3)}',
      '.cp-vide{padding:36px 16px;text-align:center;border-radius:18px;border:1px solid var(--line);background:var(--card);font:400 14px/1.5 var(--font);color:var(--cp-ink3)}',
      '.cp-src{margin:16px 2px 0;font:400 13px/1.5 var(--font);color:var(--cp-ink3)}',
      // Panneau : feuille en bas au téléphone, colonne à droite sur ordinateur.
      '.cp-fond{position:fixed;inset:0;z-index:900;background:rgba(16,19,28,.38)}',
      '.cp-pan{position:fixed;left:0;right:0;bottom:0;z-index:901;max-width:640px;max-height:88vh;margin:0 auto;overflow-y:auto;-webkit-overflow-scrolling:touch;background:var(--card);border-radius:20px 20px 0 0;box-shadow:0 -20px 50px rgba(16,19,28,.28);padding-bottom:calc(20px + env(safe-area-inset-bottom))}',
      '@media (min-width:1000px){.cp-pan{left:auto;top:0;max-height:none;border-radius:0;box-shadow:-20px 0 50px rgba(16,19,28,.22)}}',
      '.cp-pan-h{display:grid;grid-template-columns:minmax(0,1fr) auto;grid-template-areas:"id x" "vp vp";align-items:start;gap:10px;padding:16px 20px 12px}.cp-pan-id{grid-area:id;min-width:0}.cp-vp{grid-area:vp;justify-self:start}.cp-x{grid-area:x}',
      '.cp-pan-h{position:sticky;top:0;z-index:3;background:var(--card)}',
      '.cp-pan-t{margin:0 0 3px;font:800 16.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-x{flex:none;width:44px;height:44px;margin:-6px -6px 0 0;border-radius:10px;border:1px solid rgba(16,19,28,.12);background:var(--card);color:var(--ip-ink);cursor:pointer;display:flex;align-items:center;justify-content:center}',
      '.cp-pan-c{padding:0 20px}',
      '.cp-prix{display:flex;align-items:center;flex-wrap:wrap;gap:8px 10px;padding:12px 0;margin-bottom:6px;border-top:1px solid var(--line);border-bottom:1px solid var(--line)}',
      '.cp-prix b{font:800 20px/1 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-prix s{font:400 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cp-tag{padding:4px 9px;border-radius:999px;background:var(--cp-wash);color:var(--cp-deep);font:700 13px/1.2 var(--font)}',
      '.cp-tag-r{background:var(--cp-amberw);color:var(--cp-amber)}',
      '.cp-st{margin:16px 0 8px;font:750 13px/1 var(--font);text-transform:uppercase;letter-spacing:.02em;color:var(--ip-ink)}',
      '.cp-st span{margin-left:6px;padding:2px 8px;border-radius:999px;background:var(--cp-wash);color:var(--cp-deep)}',
      '.cp-vgrid{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:10px}',
      '.cp-vgrid div,.cp-sgrid div{display:flex;flex-direction:column;gap:3px;padding:9px 8px;border-radius:10px;background:var(--cp-alt);border:1px solid var(--line)}',
      '.cp-vgrid em,.cp-sgrid em{font:650 13px/1.25 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cp-vgrid b{font:800 15px/1.2 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-vgrid small{font:650 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cp-phrase{margin:0 0 8px;font:400 13.5px/1.5 var(--font);color:var(--ip-ink)}',
      '.cp-ecart{margin:0;padding:8px 10px;border-radius:10px;background:var(--cp-wash);color:var(--cp-deep);font:700 13px/1.4 var(--font)}',
      '.cp-ecart.plat{background:var(--cp-alt);color:var(--cp-ink3);font-weight:600}',
      '.cp-sgrid{display:grid;grid-template-columns:repeat(4,1fr);gap:8px;margin-bottom:8px}',
      '.cp-sgrid div{align-items:center}',
      '.cp-sgrid div.large{grid-column:span 4}',
      '.cp-sgrid div.zero b{color:var(--cp-amber)}',
      '.cp-sgrid div.nd b{color:var(--cp-ink3)}',
      '.cp-sgrid b{font:800 14px/1.2 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-sgrid .cp-vd{font:600 13px/1.25 var(--font);color:var(--cp-ink3);font-variant-numeric:tabular-nums;text-align:center;overflow-wrap:anywhere}',
      '.cp-sgrid .cp-vx{color:var(--cp-deep)}',
      '.cp-nb{white-space:nowrap}',
      '.cp-note{margin:0 0 6px;font:400 13px/1.5 var(--font);color:var(--cp-ink3)}',
      '.cp-off{display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--line)}',
      '.cp-off-m{flex:1;min-width:0}',
      '.cp-off-m b{display:block;font:700 13.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-off-m span{display:block;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-dc-ch{flex-wrap:wrap;overflow:visible;margin:0 0 8px}',
      '.cp-dc-ch .cp-chip{min-height:44px;white-space:normal;text-align:left}',
      '.cp-dc-l{display:flex;align-items:center;gap:12px;width:100%;min-height:44px;padding:10px 0;border:0;border-bottom:1px solid var(--line);background:transparent;text-align:left;cursor:pointer;font:inherit;color:var(--ip-ink)}',
      '.cp-dc-m{flex:1;min-width:0}',
      '.cp-dc-m b{display:block;font:700 13.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-dc-m span{display:block;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-dc-q{flex:none;font:400 13px/1.2 var(--font);color:var(--cp-ink3);white-space:nowrap}',
      '.cp-dc-q b{font:800 15px/1.2 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-off-b{flex:none;min-height:44px;padding:0 14px;border-radius:10px;border:1px solid var(--ip-blue);background:var(--card);color:var(--ip-blue);font:700 13.5px/1 var(--font);cursor:pointer}',
      '.cp-cta{display:block;width:100%;min-height:50px;margin:16px 0 4px}',
      '@media (max-width:430px){.cp-vgrid{grid-template-columns:1fr 1fr}.cp-vgrid div:last-child{grid-column:span 2}}',
      // Mois par mois : trois chiffres, puis les courbes (une seule échelle chacune).
      '.cp-part-p{display:flex;flex-direction:column;gap:3px}',
      '.cp-part-d{font:750 13px/1 var(--font);color:var(--cp-ink3)}.cp-part-d.up,.cp-dl.up{color:var(--cp-green)}.cp-part-d.down,.cp-dl.down{color:var(--cp-amber)}',
      '.cp-tus{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:6px}',
      '.cp-tu{display:flex;flex-direction:column;gap:3px;min-width:0;padding:10px 9px;border-radius:12px;border:1px solid var(--line);background:radial-gradient(180px 80px at 0 0,rgba(0,80,230,.08),transparent 70%),var(--card)}',
      '.cp-tu em{font:650 13px/1.25 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cp-tu b{font:800 16px/1.2 var(--font);color:var(--ip-ink)}',
      '.cp-tu b small{font:650 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cp-tu>small{font:400 13px/1.3 var(--font);color:var(--cp-ink3)}',
      '.cp-dl{font:750 13px/1.2 var(--font);color:var(--cp-ink3)}',
      '.cp-ch{margin:0;padding:12px 0 6px;border-top:1px solid var(--line)}',
      '.cp-tus+.cp-ch{border-top:0}',
      '.cp-ch-t{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin:0 0 6px;font:700 13.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-ch-lg{display:inline-flex;gap:12px;font:400 13px/1 var(--font);color:var(--cp-ink3)}.cp-ch-lg span{display:inline-flex;align-items:center;gap:5px}',
      '.cp-seg{display:inline-flex;padding:3px;border-radius:999px;background:var(--cp-alt);border:1px solid var(--line)}',
      '.cp-seg button{min-height:38px;padding:0 12px;border:0;border-radius:999px;background:transparent;font:650 13px/1 var(--font);color:var(--cp-ink3);cursor:pointer}',
      '.cp-seg button.on{background:var(--card);color:var(--ip-ink);box-shadow:0 1px 2px rgba(16,19,28,.14)}',
      '.cp-ch-w{position:relative;outline:none;touch-action:pan-y}',
      '.cp-ch-w:focus-visible{box-shadow:0 0 0 2px var(--ip-blue);border-radius:8px}',
      '.cp-ch-w svg{display:block;max-width:100%;height:auto;overflow:visible}',
      '.cp-g{stroke:rgba(16,19,28,.09);stroke-width:1}',
      '.cp-ax{font:400 13px var(--font);fill:var(--cp-ink3);font-variant-numeric:tabular-nums}',
      '.cp-ref{stroke:var(--ip-ink);stroke-width:1;opacity:.5}',
      '.cp-ref-t{fill:var(--ip-ink);paint-order:stroke;stroke:var(--card);stroke-width:4px;stroke-linejoin:round}',
      '.cp-l{fill:none;stroke-width:2;stroke-linejoin:round;stroke-linecap:round}',
      '.cp-l.b{stroke:var(--ip-blue)}.cp-l.g{stroke:' + GRIS + '}',
      '.cp-aire.b{fill:var(--ip-blue);opacity:.1}',
      '.cp-pt,.cp-hl{stroke:var(--card);stroke-width:2}.cp-pt.b,.cp-hl.b{fill:var(--ip-blue)}.cp-pt.g,.cp-hl.g{fill:' + GRIS + '}',
      '.cp-chl{stroke:var(--ip-ink);stroke-width:1;opacity:.35}',
      '.cp-tip{position:absolute;top:0;z-index:2;padding:8px 10px;border-radius:10px;background:var(--card);border:1px solid var(--line);box-shadow:0 10px 26px -12px rgba(16,19,28,.4);pointer-events:none}',
      '.cp-tip>b{display:block;margin-bottom:3px;font:700 13px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-tr{display:flex;align-items:center;gap:6px;font:400 13px/1.55 var(--font);color:var(--cp-ink3);white-space:nowrap}',
      '.cp-tr b{color:var(--ip-ink);font-weight:750;font-variant-numeric:tabular-nums}.cp-tr em{font-style:normal}',
      '.cp-lk{display:inline-block;flex:none;width:12px;height:2px;border-radius:2px}.cp-lk.b{background:var(--ip-blue)}.cp-lk.g{background:' + GRIS + '}',
      '.cp-tab{margin:4px 0 2px;border-top:1px solid var(--line)}',
      '.cp-tab summary{min-height:44px;display:flex;align-items:center;font:700 13.5px/1 var(--font);color:var(--ip-blue);cursor:pointer}',
      '.cp-tabw{overflow-x:auto;-webkit-overflow-scrolling:touch}',
      '.cp-tab table{width:100%;border-collapse:collapse;font:400 13px/1.3 var(--font);font-variant-numeric:tabular-nums}',
      '.cp-tab th,.cp-tab td{padding:6px 4px;text-align:right;border-bottom:1px solid var(--line);white-space:nowrap}',
      '.cp-tab th{font-weight:700;color:var(--cp-ink3)}.cp-tab td{color:var(--ip-ink)}',
      '.cp-tab th:first-child,.cp-tab td:first-child{text-align:left}',
      '@media (max-width:430px){.cp-tus{grid-template-columns:1fr 1fr}.cp-tus .cp-tu:last-child{grid-column:span 2}}',
      // Tableau de bord (v1) : grille de tuiles, alertes, barres par commercial.
      '.cp-vp{display:inline-flex;align-items:center;gap:9px;min-height:44px;padding:0 14px 0 10px;border-radius:999px;border:1.5px solid var(--ip-blue);background:var(--card);color:var(--ip-blue);font:750 14px/1 var(--font);cursor:pointer;white-space:nowrap}',
      '.cp-vp.on{background:var(--ip-blue);color:#fff;box-shadow:var(--sh-blue)}',
      '.cp-sw{position:relative;flex:none;width:30px;height:18px;border-radius:999px;background:rgba(0,80,230,.22)}',
      '.cp-sw i{position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--ip-blue)}',
      '.cp-vp.on .cp-sw{background:rgba(255,255,255,.35)}.cp-vp.on .cp-sw i{left:14px;background:#fff}',
      '.cp-vpn{margin:0 0 12px;padding:9px 12px;border-radius:12px;background:var(--cp-wash);color:var(--cp-deep);font:650 13.5px/1.4 var(--font)}',
      '.cp-hero{display:flex;align-items:flex-end;flex-wrap:wrap;gap:6px 28px;padding:4px 0 14px}',
      '.cp-hn{display:flex;flex-wrap:wrap;align-items:baseline;gap:2px 10px}',
      '.cp-hn small{flex:1 1 100%;font:650 13px/1.3 var(--font);color:var(--cp-ink3)}',
      '.cp-hn b{font:800 34px/1 var(--font);letter-spacing:-.02em;color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-hn.ab b{color:var(--ip-blue)}',
      '.cp-hn s{font:500 14px/1 var(--font);color:var(--cp-ink3);font-variant-numeric:tabular-nums}',
      '.cp-hg{display:flex;gap:6px;flex-wrap:wrap;align-self:center}',
      '.cp-als{list-style:none;margin:0 0 12px;padding:0;display:flex;flex-wrap:wrap;gap:8px}',
      '.cp-al{display:flex;align-items:flex-start;gap:8px;max-width:100%;padding:8px 12px;border-radius:14px;font:650 13.5px/1.35 var(--font)}',
      '.cp-al i{flex:none;width:9px;height:9px;margin-top:5px;border-radius:50%}',
      '.cp-al small{font:500 13px/1.35 var(--font)}',
      '.cp-al.info{background:var(--cp-wash);color:var(--cp-deep)}.cp-al.info i{background:var(--ip-blue)}',
      '.cp-al.warn{background:var(--cp-amberw);color:#8A1F30}.cp-al.warn i{background:#D2384D}',
      '.cp-al.bad{background:#FDECEF;color:#A11D33}.cp-al.bad i{background:#D6334C}',
      '.cp-calm{display:flex;align-items:center;gap:8px;margin:0 0 12px;padding:8px 12px;border-radius:14px;border:1px solid var(--line);background:var(--cp-alt);font:600 13.5px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-calm i{flex:none;width:9px;height:9px;border-radius:50%;background:var(--cp-green)}',
      '.cp-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}',
      '.cp-t{grid-column:span 2;display:flex;flex-direction:column;gap:7px;min-width:0;padding:14px 14px 12px;border-radius:18px;border:1px solid var(--line);background:radial-gradient(260px 120px at 0 0,rgba(0,80,230,.10),transparent 70%),var(--card);box-shadow:var(--sh-1)}',
      '.cp-t.w3{grid-column:span 3}.cp-t.w6{grid-column:span 6}',
      '.cp-t.hero{border-color:rgba(0,80,230,.28);background:radial-gradient(340px 150px at 0 0,rgba(0,80,230,.17),transparent 70%),radial-gradient(240px 120px at 100% 100%,rgba(0,80,230,.06),transparent 70%),var(--card)}',
      '.cp-tl{margin:0;font:750 13px/1.25 var(--font);letter-spacing:.03em;text-transform:uppercase;color:var(--ip-ink)}',
      '.cp-tl span{margin-left:7px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--cp-ink3)}',
      '.cp-big{margin:0;font:800 30px/1.05 var(--font);letter-spacing:-.02em;color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-big small{font:650 14px/1 var(--font);letter-spacing:0;color:var(--cp-ink3)}',
      '.cp-big.nd{color:var(--cp-ink3)}.cp-big.up{color:var(--cp-green)}.cp-big.down{color:var(--cp-amber)}',
      '.cp-tx{margin:0;font:400 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cp-tp{margin:auto 0 0;padding-top:7px;border-top:1px solid var(--line);font:500 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-duo{display:flex;align-items:flex-end;gap:10px}',
      '.cp-duo div{display:flex;flex-direction:column;gap:4px;min-width:0}',
      '.cp-duo small{font:650 13px/1.2 var(--font);color:var(--cp-ink3)}',
      '.cp-duo b{font:800 32px/1 var(--font);letter-spacing:-.02em;color:var(--ip-ink);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.cp-duo .n27 b{color:var(--ip-blue)}',
      '.cp-ar{padding-bottom:5px;font:700 22px/1 var(--font);color:var(--cp-ink3)}',
      '.cp-dz{display:inline-flex;align-self:flex-start;padding:5px 11px;border-radius:999px;font:750 13.5px/1.2 var(--font);font-variant-numeric:tabular-nums}',
      '.cp-dz.up{background:#E4F4EC;color:var(--cp-green)}.cp-dz.down{background:var(--cp-amberw);color:var(--cp-amber)}',
      '.cp-dz.nul{background:var(--cp-alt);border:1px solid var(--line);color:var(--cp-ink3)}',
      '.cp-mn{display:grid;grid-template-columns:repeat(var(--n),minmax(0,1fr));gap:8px}',
      '.cp-mn div{display:flex;flex-direction:column;gap:2px;min-width:0}',
      '.cp-mn.s3 div:first-child{grid-column:1/-1}',
      '.cp-mn small{font:650 13px/1.2 var(--font);color:var(--cp-ink3)}',
      '.cp-mn b{font:800 16px/1.2 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums}',
      '.cp-fc{display:flex;flex-direction:column;gap:7px}',
      '.cp-fc-h{margin:0;display:flex;align-items:baseline;justify-content:space-between;gap:8px;font:650 13px/1.2 var(--font);color:var(--cp-ink3)}',
      '.cp-fc-h b{font:800 17px/1.1 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.cp-fc-h small{font:650 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cp-fc-n{margin:0;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cp-rg{position:relative;height:10px;margin:2px 6px;border-radius:999px;background:var(--cp-alt);border:1px solid var(--line)}',
      '.cp-rg i{position:absolute;top:1px;bottom:1px;border-radius:999px;background:rgba(0,80,230,.28)}',
      '.cp-rg .z{position:absolute;left:50%;top:-3px;bottom:-3px;width:2px;margin-left:-1px;background:var(--ip-ink)}',
      '.cp-rg .m{position:absolute;top:-3px;width:14px;height:14px;margin-left:-7px;border-radius:50%;background:var(--ip-blue);border:2px solid var(--card);box-shadow:0 1px 3px rgba(16,19,28,.35)}',
      '.cp-fn{margin:8px 0 0;font:400 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cp-card{padding:4px 14px 8px;border-radius:18px;border:1px solid var(--line);background:var(--card);box-shadow:var(--sh-1)}',
      '.cp-2{display:grid;grid-template-columns:minmax(0,1fr);gap:0 28px;align-items:start}',
      '@media (min-width:1000px){.cp-2{grid-template-columns:minmax(0,1fr) minmax(0,1fr)}.cp-2>.cp-bl:only-child{grid-column:1/-1}}',
      '.cp-bl{min-width:0}',
      '.cp-pc{display:grid;grid-template-columns:minmax(64px,96px) minmax(0,1fr) auto;align-items:center;gap:2px 10px;padding:7px 0;border-bottom:1px solid var(--line)}',
      '.cp-pc b{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font:700 13.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-bh{display:block;height:8px;border-radius:999px;background:var(--cp-alt);overflow:hidden}',
      '.cp-bh i{display:block;height:100%;border-radius:999px;background:linear-gradient(90deg,#5C93F2,var(--ip-blue))}',
      '.cp-pc strong{font:800 13.5px/1.2 var(--font);color:var(--ip-ink);font-variant-numeric:tabular-nums;text-align:right}',
      '.cp-pc small{grid-column:2/4;font:400 13px/1.3 var(--font);color:var(--cp-ink3);font-variant-numeric:tabular-nums}',
      '.cp-kv{display:flex;justify-content:space-between;align-items:baseline;gap:12px;padding:7px 0;border-bottom:1px solid var(--line)}',
      '.cp-kv em{font:650 13.5px/1.3 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cp-kv span{display:flex;flex-direction:column;align-items:flex-end;text-align:right}',
      '.cp-kv b{font:800 13.5px/1.3 var(--font);color:var(--ip-ink)}',
      '.cp-kv small{font:400 13px/1.3 var(--font);color:var(--cp-ink3)}',
      '.cp-ctas{display:grid;grid-template-columns:minmax(0,1fr);gap:10px;margin-top:18px}',
      '@media (min-width:1000px){.cp-ctas{grid-template-columns:1fr 1fr}}',
      '.cp-ctas .cp-cta{margin:0}',
      '.cp-fav-pan{display:flex;align-items:center;justify-content:center;gap:8px}.cp-fav-pan svg{flex:none;color:var(--ip-blue)}',   // 24/11/2026
      '@media (min-width:1000px){.cp-ctas>.cp-fav-pan+.cp-cta{grid-column:1/-1}}',
      '@media (min-width:1000px){.cp-pan{width:720px;max-width:720px}.cp-pan-h{position:sticky;top:0;z-index:3;grid-template-columns:minmax(0,1fr) auto auto;grid-template-areas:"id vp x";align-items:center;gap:12px;padding:18px 24px 12px;background:radial-gradient(520px 200px at 6% -90px,rgba(0,80,230,.13),transparent 70%),var(--card)}.cp-pan-c{padding:0 24px}}',
      '@media (max-width:520px){.cp-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.cp-t,.cp-t.w3,.cp-t.w6{grid-column:span 1}.cp-t.w3,.cp-t.w6{grid-column:span 2}.cp-t:not(.w3):not(.w6) .cp-mn{grid-template-columns:1fr}.cp-hero{display:grid;grid-template-columns:1fr 1fr}.cp-hg{grid-column:1/-1}.cp-hn b{font-size:28px}.cp-big{font-size:26px}.cp-duo b{font-size:28px}.cp-hn b{font-size:30px}}',
      // ── v4 « Le mélange » : fil numéroté de la v3 posé sur le squelette (tuiles, en-tête) de la v1. ──
      '.cp-pan-c{--px:20px}@media (min-width:1000px){.cp-pan-c{--px:24px}}',
      '.cp-meta{margin:0;font:400 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cp-hero{padding:0 0 4px}.cp-hn b{font-size:30px}',
      '.cq-bl{padding:10px 0 4px;border-top:1px solid var(--line)}',
      '.cq-bt{display:flex;align-items:center;gap:10px;margin:0 0 8px;font:750 13px/1 var(--font);text-transform:uppercase;letter-spacing:.06em;color:var(--ip-blue-d)}',
      '.cq-bt span{display:inline-flex;align-items:center;justify-content:center;flex:none;width:22px;height:22px;border-radius:50%;background:var(--ip-blue);color:#fff;font-size:13px;letter-spacing:0}',
      '.cq-nb{margin:0 0 8px}',
      '.cq-g{font:800 22px/1.1 var(--font);letter-spacing:-.02em;color:var(--ip-blue-d);font-variant-numeric:tabular-nums;white-space:nowrap}',
      '.cq-ph{margin:0 0 10px;font:500 15px/1.5 var(--font);color:var(--ip-ink)}',
      '.cq-al{display:grid;grid-template-columns:84px 1fr;gap:14px;align-items:center;margin:0 0 6px;padding:7px 14px 7px 10px;border-radius:20px;border:1px solid var(--line);background:radial-gradient(260px 120px at 0 0,rgba(0,80,230,.10),transparent 70%),var(--card);box-shadow:var(--cp-shadow)}',
      '.cq-al p{margin:0;font:400 14.5px/1.4 var(--font);color:var(--ip-ink)}',
      '.cq-al-info{grid-template-columns:84px 1fr;padding:6px 14px 6px 10px;gap:12px;border-radius:16px;box-shadow:none;background:var(--cp-alt)}.cq-al-info .cq-al-f{min-height:32px;padding:3px 4px;border-radius:10px}',
      '.cq-al-f{display:flex;align-items:center;justify-content:center;min-height:44px;padding:6px 4px;border-radius:14px;background:var(--cp-wash);color:var(--ip-blue-d);font:800 22px/1.1 var(--font);letter-spacing:-.02em;text-align:center;font-variant-numeric:tabular-nums}',
      '.cq-al-info .cq-al-f{font-size:14px;letter-spacing:0}',
      '.cq-al-warn{background:radial-gradient(260px 120px at 0 0,rgba(210,56,77,.10),transparent 70%),var(--cp-amberw)}',
      '.cq-al-warn .cq-al-f{background:#fff;color:var(--cp-amber);font-size:14px;letter-spacing:0}',
      '.cq-al .cq-g{font-size:17px;color:inherit}.cq-al-prix .cq-g{color:var(--ip-blue-d)}',
      '.cq-rien{display:flex;align-items:center;gap:12px;margin:0 0 8px;font:600 16px/1.4 var(--font);color:var(--ip-ink)}',
      '.cq-rien i{display:inline-flex;align-items:center;justify-content:center;width:30px;height:30px;border-radius:50%;background:#E3F4EC;color:var(--cp-green);font-style:normal;font-weight:800}',
      '.cq-rien-c{font-weight:500;color:var(--cp-ink3)}',
      '.cq-brs{display:grid;gap:6px;margin:0 0 4px}',
      '.cq-br-h{display:flex;align-items:baseline;justify-content:space-between;gap:10px;margin-bottom:3px}',
      '.cq-br-h span{font:650 13.5px/1.2 var(--font);color:var(--ip-ink)}',
      '.cq-br-h b{font:800 16px/1 var(--font);color:var(--ip-blue-d);font-variant-numeric:tabular-nums}',
      '.cq-br-t{display:flex;width:100%;height:14px;border-radius:7px;background:var(--cp-alt);overflow:hidden}',
      '.cq-br-t i{display:block;height:100%}',
      '.cq-s1{background:#9DB4E8}.cq-s2{background:var(--ip-blue)}.cq-s3{background:var(--ip-blue-d);border-radius:0 7px 7px 0}',
      '.cq-br-d{display:flex;flex-wrap:wrap;align-items:center;gap:0 14px;margin:4px 0 0;font:400 13px/1.35 var(--font);color:var(--cp-ink3)}',
      '.cq-br-d span{display:inline-flex;align-items:center;gap:5px;white-space:nowrap}','.cq-k1,.cq-k2{display:inline-block;width:10px;height:10px;border-radius:3px;flex:none}.cq-k1{background:#9DB4E8}.cq-k2{background:var(--ip-blue)}',
      '.cq-sep{display:flex;align-items:center;gap:10px;margin:16px calc(-1 * var(--px)) 0;padding:12px var(--px);background:radial-gradient(300px 80px at 0 0,rgba(90,140,255,.35),transparent 70%),var(--ip-blue-d);color:#fff;font:600 14px/1.2 var(--font)}',
      '.cq-sep span{padding:4px 10px;border-radius:999px;background:#fff;color:var(--ip-blue-d);font:800 13px/1 var(--font);text-transform:uppercase;letter-spacing:.06em}',
      '.cq-bl-i{margin:0 calc(-1 * var(--px));padding:16px var(--px) 18px;background:var(--cp-alt);border-top:0}',
      '.cq-bl-i .cp-card,.cq-bl-i .cp-vgrid div,.cq-bl-i .cp-ecart.plat{background:var(--card)}',
      '.cq-bl-i .cp-chip:not(.on){background:var(--card)}',
      '.cq-bl-i .cp-bh{background:#fff}',
      '.cp-st small{margin-left:6px;font:400 13px/1 var(--font);text-transform:none;letter-spacing:0;color:var(--cp-ink3)}',
      '.cp-st0{margin-top:0}',
      '.cp-fts{display:grid;gap:0}',
      '.cp-ft{display:grid;grid-template-columns:130px 1fr;gap:2px 12px;padding:11px 0;border-bottom:1px solid var(--line)}',
      '.cp-ft em{grid-row:span 2;font:650 13px/1.4 var(--font);font-style:normal;color:var(--cp-ink3)}',
      '.cp-ft b{font:700 15px/1.4 var(--font);color:var(--ip-ink)}',
      '.cp-ft small{font:400 13px/1.4 var(--font);color:var(--cp-ink3)}',
      '.cp-sai{display:flex;align-items:flex-end;gap:4px;height:44px;margin:8px 0 0 142px}',
      '.cp-sai i{flex:1;border-radius:3px 3px 0 0;background:#C9D6F2}.cp-sai i.f{background:var(--ip-blue)}.cp-sai i.w{background:var(--cp-amber)}',
      '.cp-sai-m{display:flex;justify-content:space-between;margin:3px 0 4px 142px;font:400 13px/1 var(--font);color:var(--cp-ink3)}',
      '.cq-bl-p{padding-bottom:6px}',
      '.cp-t .cq-ph{margin:0 0 2px}.cp-t .cp-tp{padding-top:5px}',
      '@media (min-width:1000px){.cp-hero{flex-wrap:nowrap}.cp-hg{margin-left:auto;padding-bottom:4px}.cp-t{padding:12px 14px 10px;gap:6px}.cp-pan-h{padding:14px 24px 8px}.cp-fn{margin:6px 0 8px}}',
      '@media (max-width:520px){.cp-t.m1{grid-column:span 2}.cp-t:not(.w3):not(.w6) .cp-mn{grid-template-columns:repeat(var(--n),minmax(0,1fr))}.cp-t:not(.w3):not(.w6) .cp-mn.s3{grid-template-columns:repeat(2,minmax(0,1fr))}.cq-al{grid-template-columns:1fr;gap:8px}.cq-al-f{justify-content:flex-start;min-height:0;padding:8px 12px;font-size:20px}.cq-al-info .cq-al-f,.cq-al-warn .cq-al-f{font-size:14px}.cp-ft{grid-template-columns:1fr}.cp-ft em{grid-row:auto}.cp-sai,.cp-sai-m{margin-left:0}}',
      '.pm-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card,18px);box-shadow:var(--sh-1);padding:20px 22px;margin-bottom:16px;--a:var(--c-mint,#1E9E6A)}',
      '.pm-t{font:700 18px/1.3 var(--font);color:var(--ip-ink);letter-spacing:-.01em}',
      '.pm-s{font:400 13px/1.4 var(--font);color:var(--muted);margin-top:3px}',
      '.pm-base{color:var(--ip-ink);font-weight:600;margin-top:6px}',
      '.pm-k{font:700 15px/1.3 var(--font);color:var(--ip-ink)}',
      '.pm-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:16px}.pm-g2 .pm-card{margin-bottom:0}',
      '.pm-v3 .pm-tete{margin-bottom:14px}',
      '.pm-l{margin-top:12px}.pm-n{font:600 12.5px/1.3 var(--font);color:var(--muted);margin-bottom:5px}',
      '.pm-b{display:flex;align-items:center;gap:8px;min-height:20px}.pm-b+.pm-b{margin-top:4px}',
      '.pm-tr{flex:1;min-width:0;display:flex;align-items:center;gap:8px}',
      '.pm-tr i{display:block;flex:none;height:10px;border-radius:999px;background:var(--a)}.pm-b.fr i{background:#B9C4DB}',
      '.pm-b b{font:700 16px/1.2 var(--mono,var(--font));font-variant-numeric:tabular-nums;color:var(--ip-ink);white-space:nowrap}',
      '.pm-b.fr b{font-size:13px;font-weight:600;color:var(--muted)}',
      '.pm-lb,.pm-sp{flex:none;width:96px}.pm-lb{font:400 12px/1.2 var(--font);color:var(--muted)}',
      '.pm-vide{font:400 14px/1.45 var(--font);color:var(--muted);padding:8px 2px 2px}',
      '.pm-fiche{margin-top:14px}.pm-fiche .pm-card{padding:16px 18px;margin-bottom:6px}.pm-fiche .pm-t{font-size:16px}',
      '.cp-row .pm-s2{grid-column:2/-1;grid-row:2;display:grid;grid-template-columns:minmax(150px,210px) minmax(0,480px);align-items:center;gap:0 12px;margin-top:2px;--a:var(--c-mint,#1E9E6A)}',
      '.cp-row .pm-s2 .pm-n{margin:0}',
      '.pm-bs{display:block}',
      '.pm-s2 .pm-b{display:flex}',
      '.pm-s2 .pm-tr i{height:8px}',
      '.cp-card .pm-s2{display:block;margin-top:10px;padding-top:10px;border-top:1px solid var(--line);--a:var(--c-mint,#1E9E6A)}',
      '.cp-card .pm-s2 .pm-n{display:block;margin-bottom:5px}',
      '@media(max-width:700px){.pm-g2{grid-template-columns:minmax(0,1fr)}}',
      '@media(max-width:560px){.pm-lb,.pm-sp{width:76px}.pm-card{padding:18px 16px}.pm-fiche .pm-card{padding:14px 14px}}',
      '.pm-inc{display:flex;gap:9px;align-items:flex-start;margin-top:12px;padding:10px 12px;border-radius:10px;background:#EAF1FF;color:#173A86;font-size:13px;line-height:1.45}',
      '.pm-inc::before{content:"";flex:none;width:8px;height:8px;margin-top:5px;border-radius:50%;background:#0050E6}'
    ].join('\n');
    document.head.appendChild(s);
  }
})();
