/* Diaporama de premier rendez-vous, dans JARVIS (30/11/2026). Ce fichier ne contient AUCUNE donnée : la fiche prospect de JARVIS
   (v2-diapo-rdv.js) fabrique le prospect avec ses données et le pose sur window.parent.__diapoProspect avant d'ouvrir cette page.
   Base : ~/diapo-prospection (version validée par Will sur la Chasse Royale). */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var esc = function (t) { return String(t == null ? "" : t).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var NB = " ";
  /* Délai de livraison d'Offilog annoncé sur la diapo Offilog (le même que dans le mail au Bélinois, novembre 2026) : le changer ici seulement. */
  var OFFILOG_DELAI = "sous 72" + NB + "heures à une semaine";
  /* Références du grossiste : tarif POS + OPS fusionné du 05/11/2026, 17 869 codes avec un PPHT sur 18 757 (compté le 01/12/2026).
     Will, 01/12/2026 : « on a beaucoup plus que 6600 references dans notre partie grossistes » (6 600 = références EN STOCK un jour donné). */
  var REFERENCES = "17" + NB + "000";

  /* ── 1. choisir le prospect (?p=nom) ──────────────────────────────────── */
  var recu = null;
  try { recu = window.parent && window.parent !== window ? window.parent.__diapoProspect : null; } catch (x) { recu = null; }
  if (recu) { window.PROSPECT = recu; setTimeout(demarrer, 0); }
  else { var e0 = $("#erreur"); e0.style.display = "flex"; e0.textContent = "Ouvrez ce diaporama depuis la fiche d'un prospect, dans JARVIS."; }

  var P, slides = [], cur = 0;

  /* ── 2. pictogrammes (même écriture que le site : trait 1,6, bouts ronds) ─ */
  var PICTO = {
    confiance: '<path d="M12 28c0-9 7-16 16-16s16 7 16 16-7 16-16 16-16-7-16-16z"/><path d="M20 28l6 6 11-12"/>',
    engagement: '<path d="M10 30l10-10 8 4 8-6 8 8-12 14H20z"/><path d="M20 20l8 4"/>',
    respect: '<path d="M28 10l16 8v10c0 9-7 14-16 18-9-4-16-9-16-18V18z"/><path d="M21 28l5 5 9-10"/>'
  };
  function picto(k) { return '<div class="picto"><svg viewBox="0 0 56 56" aria-hidden="true">' + PICTO[k] + '</svg></div>'; }

  /* ── 3. les diapos : chaque fonction rend le HTML, ou null si la donnée manque ── */
  var R = [];

  R.push(function couverture() {
    return { cls: "couv", fond: "couv", html:
      '<div class="photo"></div><div class="voile"></div>' +
      '<div class="logo r" style="--i:0"><img src="assets/logo-web.png" alt="Intégral Pharma" width="78" height="62"></div>' +
      '<div class="cadre"><p class="sur r" style="--i:1;color:#fff">Premier rendez-vous · ' + esc(P.ville) + ' · ' + esc(P.date) + '</p>' +
      '<h1 class="t-hero r" style="--i:2">' + esc(P.nom) + ' <span class="x">×</span> Intégral&nbsp;Pharma</h1>' +
      '<p class="lead r" style="--i:3">Partager la marge avec l\'officine française.</p>' +
      (P.pour ? '<p class="pour r" style="--i:3">' + esc(P.pour) + '</p>' : '') +
      '<div class="pied r" style="--i:4"><span>Groupe indépendant</span><span>Prix net sur facture</span><span>Sans engagement</span></div></div>' };
  });

  /* carte de France : contour + implantations du groupe, repris du site */
  var FIT = { x: [37.94558, 6.93339, -0.09079], y: [518.37693, 0.01047, -10.13168] };
  function xy(lat, lon) { return [FIT.x[0] + FIT.x[1] * lon + FIT.x[2] * lat, FIT.y[0] + FIT.y[1] * lon + FIT.y[2] * lat]; }
  function carteFrance() {
    var f = (window.FRANCE || []).map(function (d) { return '<path d="' + d + '" fill="rgba(255,255,255,.07)" stroke="rgba(255,255,255,.28)" stroke-width=".22" stroke-linejoin="round"/>'; }).join("");
    var code = P.etablissement ? P.etablissement.code : "";
    var pts = (window.LIEUX || []).map(function (o) {
      if (o.c === code) return "";
      return '<circle cx="' + o.x + '" cy="' + o.y + '" r="' + (o.part ? 1.1 : 1.3) + '" fill="' + (o.part ? "#8FB8FF" : "#F39A1B") + '"/>';
    }).join("");
    var he = "", lbl = "";
    (window.LIEUX || []).forEach(function (o) {
      if (o.c === code) {
        he = '<circle cx="' + o.x + '" cy="' + o.y + '" r="3.1" fill="rgba(243,154,27,.28)"/><circle cx="' + o.x + '" cy="' + o.y + '" r="1.7" fill="#fff" stroke="#F39A1B" stroke-width=".9"/>';
        lbl += '<text x="' + (o.x - 5) + '" y="' + (o.y + 7.2) + '" font-size="4" font-weight="600" fill="#fff">' + esc(o.nom) + '</text>';
      }
    });
    var c = P.reseau && P.reseau.centre;
    var vm = "";
    if (c) {
      var m = xy(c.lat, c.lon);
      vm = '<circle cx="' + m[0].toFixed(2) + '" cy="' + m[1].toFixed(2) + '" r="1.5" fill="#5C97FF" stroke="#fff" stroke-width=".6"/>' +
        '<text x="' + (m[0] + 2.6).toFixed(2) + '" y="' + (m[1] + 1.6).toFixed(2) + '" font-size="4" font-weight="600" fill="#fff">' + esc(c.nom) + '</text>';
    }
    return '<svg viewBox="8 12 92 88" role="img" aria-label="Carte de France : les implantations du groupe">' + f + pts + he + lbl + vm + '</svg>';
  }

  R.push(function groupe() {
    var e = P.etablissement;
    var etab = e ? '<div class="etab r" style="--i:5"><span class="pt"></span><p>Votre établissement : <b>' + esc(e.nom) + '</b> (' + esc(e.lieu) + ') livre ' + esc(P.ville) + '.</p></div>' : "";
    return { fond: "f-doux", html:
      '<div class="cadre"><div class="duo"><div>' +
      '<p class="sur r" style="--i:0">Qui nous sommes</p>' +
      '<h2 class="t-lg r" style="--i:1">Huit grossistes-répartiteurs. Un seul nom.</h2>' +
      '<p class="lead doux-txt r" style="--i:2;margin-top:2.4rem">Un groupe indépendant, proche de votre comptoir, qui couvre 100' + NB + '% de la métropole.</p>' +
      '<div class="chiffres r" style="--i:3"><div class="carte"><b>2006</b><span>les débuts du groupe</span></div><div class="carte"><b>3' + NB + '000<i>+</i></b><span>officines livrées</span></div><div class="carte"><b>' + REFERENCES + '<i>+</i></b><span>références au catalogue</span></div></div>' +
      '</div><div class="r" style="--i:2"><div class="carte-france">' + carteFrance() +
      '<div class="legende"><span><i></i>Un grossiste-répartiteur</span><span><i class="a"></i>Votre établissement</span></div></div></div></div>' + etab + '</div>' };
  });

  R.push(function valeurs() {
    function v(k, t, p, i) { return '<div class="carte r" style="--i:' + i + '">' + picto(k) + '<h3 class="t-carte">' + t + '</h3><p>' + p + '</p></div>'; }
    return { fond: "f-pastel", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Nos valeurs</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:19ch">Trois valeurs qui nous animent au quotidien.</h2>' +
      '<div class="valeurs">' +
      v("confiance", "Confiance", "Parce que derrière chaque échange, il y a une personne. Nous connaissons votre officine, vos besoins et vos habitudes.", 2) +
      v("engagement", "Engagement", "Présents chaque jour à vos côtés, nous construisons avec vous une collaboration durable.", 3) +
      v("respect", "Respect", "De votre indépendance, de vos choix et de votre métier.", 4) +
      '</div><div class="gptw r" style="--i:5"><div class="badge"><img src="assets/gptw.png" alt="Great Place to Work, entreprise certifiée"></div>' +
      '<p class="lead doux-txt" style="max-width:34ch">Entreprise certifiée Great Place to Work®.</p></div></div>' };
  });

  /* plan du centre : officines proches numérotées à leur vraie position ; les plus éloignées en bulles au bord, avec leur distance */
  var KX = Math.cos(48 * Math.PI / 180);
  function km(o, c) { var dx = (o.lon - c.lon) * KX * 111.32, dy = (o.lat - c.lat) * 110.57; return { dx: dx, dy: -dy, d: Math.sqrt(dx * dx + dy * dy) }; }
  function plan(offs, c0, W, H) {
    var proches = [], loin = [];
    offs.forEach(function (o, i) { var k = km(o, c0); var q = { o: o, i: i, k: k }; (k.d <= 6 ? proches : loin).push(q); });
    var g = "";
    var zone = { x0: 60, x1: loin.length ? W - 300 : W - 60, y0: loin.length ? 140 : 110, y1: loin.length ? H - 140 : H - 60 };
    var pts = proches.length ? proches : offs.map(function (o, i) { return { o: o, i: i, k: km(o, c0) }; });
    var xs = pts.map(function (p) { return p.k.dx; }), ys = pts.map(function (p) { return p.k.dy; });
    var minx = Math.min.apply(null, xs), maxx = Math.max.apply(null, xs), miny = Math.min.apply(null, ys), maxy = Math.max.apply(null, ys);
    var sc = Math.min((zone.x1 - zone.x0) / Math.max(maxx - minx, .05), (zone.y1 - zone.y0) / Math.max(maxy - miny, .05));
    var ox = zone.x0 + ((zone.x1 - zone.x0) - (maxx - minx) * sc) / 2, oy = zone.y0 + ((zone.y1 - zone.y0) - (maxy - miny) * sc) / 2;
    pts.forEach(function (p) { p.X = ox + (p.k.dx - minx) * sc; p.Y = oy + (p.k.dy - miny) * sc; });
    var cx = (ox + (maxx - minx) * sc / 2), cy = (oy + (maxy - miny) * sc / 2);
    loin.forEach(function (q) {
      var ang = Math.atan2(q.k.dy, q.k.dx), ux = Math.cos(ang), uy = Math.sin(ang);
      var txt = q.o.ville + " · " + Math.round(q.k.d) + " km", w = 96 + txt.length * 12.5, h = 56;
      /* point d'ancrage sur le bord du plan, dans la direction de l'officine */
      var tx = ux > 0 ? (W - 16 - w / 2 - cx) / ux : (16 + w / 2 - cx) / ux, ty = uy > 0 ? (H - 24 - h / 2 - cy) / uy : (24 + h / 2 - cy) / uy;
      var t = Math.min(Math.abs(tx), Math.abs(ty));
      var px = cx + ux * t, py = cy + uy * t;
      px = Math.max(16 + w / 2, Math.min(W - 16 - w / 2, px)); py = Math.max(80, Math.min(H - 24 - h / 2, py));
      g += '<line x1="' + cx.toFixed(1) + '" y1="' + cy.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="rgba(255,255,255,.35)" stroke-width="2" stroke-dasharray="3 9" stroke-linecap="round"/>';
      g += '<rect x="' + (px - w / 2).toFixed(1) + '" y="' + (py - h / 2).toFixed(1) + '" width="' + w.toFixed(1) + '" height="' + h + '" rx="28" fill="#0B1220" stroke="rgba(255,255,255,.28)" stroke-width="1.5"/>' +
        '<circle cx="' + (px - w / 2 + 28).toFixed(1) + '" cy="' + py.toFixed(1) + '" r="20" fill="#5C97FF"/>' +
        '<text x="' + (px - w / 2 + 28).toFixed(1) + '" y="' + (py + 8).toFixed(1) + '" text-anchor="middle" font-size="24" font-weight="700" fill="#0B1220">' + (q.i + 1) + '</text>' +
        '<text x="' + (px - w / 2 + 60).toFixed(1) + '" y="' + (py + 8).toFixed(1) + '" font-size="24" font-weight="600" fill="#fff">' + esc(txt) + '</text>';
    });
    pts.forEach(function (p) {
      g += '<circle cx="' + p.X.toFixed(1) + '" cy="' + p.Y.toFixed(1) + '" r="20" fill="#5C97FF" stroke="#0B1220" stroke-width="3"/>' +
        '<text x="' + p.X.toFixed(1) + '" y="' + (p.Y + 8).toFixed(1) + '" text-anchor="middle" font-size="24" font-weight="700" fill="#0B1220">' + (p.i + 1) + '</text>';
    });
    var titre = c0.nom;
    return '<div class="plan"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Plan : ' + esc(titre) + '">' + g + '</svg><span class="titre-plan">' + esc(titre) + ' et ses environs</span></div>';
  }

  R.push(function officines() {
    var r = P.reseau; if (!r || !r.officines || !r.officines.length) return null;
    var c0 = r.centre || r.officines[0];
    var liste = r.officines.map(function (o, i) {
      return '<li class="r" style="--i:' + (i + 2) + '"><span class="n">' + (i + 1) + '</span><b>' + esc(o.nom) + '</b><span class="v">' + esc(o.ville) + '</span></li>';
    }).join("");
    return { fond: "f-nuit", cls: "ancre", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Vos officines</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:none;font-size:5.4rem">' + esc(r.titre || "") + '</h2>' +
      (r.message ? '<p class="lead r" style="--i:2;margin-top:1rem;font-size:2.8rem;color:#8FB8FF">' + esc(r.message) + '</p>' : '') +
      '<div class="officines"><ul class="liste-off">' + liste + '</ul><div class="r" style="--i:3">' + plan(r.officines, c0, 606, 540) + '</div></div></div>' };
  });

  var JOURS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."];
  var JOURS_L = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
  function aVille(v) { v = String(v || ""); return /^Le /.test(v) ? "au " + v.slice(3) : /^Les /.test(v) ? "aux " + v.slice(4) : "à " + v; }
  function liste(a) { return a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " et " + a[a.length - 1]; }
  R.push(function livraisons() {
    var L = P.livraisons; if (!L || !L.aujourdhui) return null;
    function sem(o, cls, i) {
      return '<div class="semaine ' + cls + ' r" style="--i:' + i + '"><p class="quand">' + esc(o.libelle) + '</p><div class="jours">' +
        JOURS.map(function (j, k) { return '<span' + (o.jours.indexOf(k + 1) > -1 ? ' class="oui"' : '') + '>' + j + '</span>'; }).join("") + '</div></div>';
    }
    return { fond: "f-doux2", html:
      '<div class="cadre"><div class="liv"><div>' +
      '<p class="sur r" style="--i:0">Nos livraisons</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:14ch">Livrés ' + esc(aVille(L.ville)) + '.</h2>' +
      sem(L.aujourdhui, "", 2) + (L.futur ? sem(L.futur, "futur", 3) : "") +
      (L.plus ? '<p class="plus r" style="--i:4">' + esc(L.plus) + '</p>' : "") +
      '</div><figure class="r" style="--i:2"><img src="assets/quai.jpg" alt="Chargement d\'une camionnette de livraison"><figcaption>Le départ en tournée</figcaption></figure></div></div>' };
  });

  R.push(function modele() {
    return { fond: "f-bleu", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Notre modèle</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:20ch">Partager la marge, en toute transparence.</h2>' +
      '<div class="eq r" style="--i:2"><div class="bloc"><small>Le point de départ</small><b>Prix fabricant</b></div><span class="op">−</span>' +
      '<div class="bloc"><small>Ce que nous vous laissons</small><b>Notre abandon de marge</b></div><span class="op">=</span>' +
      '<div class="bloc fin"><small>Directement sur la facture</small><b>Votre prix net</b></div></div>' +
      '<div class="sans r" style="--i:3"><div class="grand"><i></i><b>Sans engagement</b></div><div class="grand"><i></i><b>Sans franco</b></div></div>' +
      '<div class="garanties r" style="--i:4"><span>Aucun escompte à attendre</span><span>Prix net dès la première boîte</span><span>Des prix visibles sur chaque facture</span></div></div>' };
  });

  /* ── les tranches : aujourd'hui, au 20 janvier 2027, et sur les produits du prospect. Montants calculés depuis js/bareme.js ── */
  var B = window.BAREME;
  function r2(v) { return Math.round(v * 100 + 1e-9) / 100; }
  function eur(v) { var t = r2(v).toFixed(2).split("."); return t[0].replace(/\B(?=(\d{3})+(?!\d))/g, NB) + "," + t[1] + NB + "€"; }
  function pct(v) { return (Math.round(v * 100) / 100).toFixed(2).replace(".", ",") + NB + "%"; }
  function cond(pl) { return { s1: pl / B.taux, petit: r2(B.part * pl), taux: B.part * B.taux * 100, cher: r2(B.part * B.taux * B.seuil) }; }
  var AVANT = B ? new Date() < new Date(B.bascule + "T00:00:00") : false;
  function nomP(n) { return '<b>' + esc(n[0]) + '</b> ' + esc(n[1]); }
  function tcarte(o, i) {
    return '<div class="carte tr' + (o.cls ? " " + o.cls : "") + ' r" style="--i:' + i + '">' + (o.tag ? '<span class="tag">' + esc(o.tag) + '</span>' : '') +
      '<span class="fam">' + esc(o.t) + '</span><span class="bornes">' + o.b + '</span>' +
      '<span class="val">' + o.v + '</span><span class="unite">' + esc(o.u) + '</span>' + (o.x ? '<span class="ex-t">' + o.x + '</span>' : '') + '</div>';
  }
  function exT(e) { return e ? nomP(e.n) + '<br>' + eur(e.auj.ppht) + ' <i>→</i> <b class="net">' + eur(e.auj.net) + '</b>' : ''; }

  R.push(function tranchesAuj() {
    if (!B) return null;
    var c = cond(AVANT ? B.avant.plancher : B.apres.plancher), E = P.exemples || [], part = Math.round(B.part * 100);
    var cartes = AVANT ? [
      { t: "Petits prix", b: "jusqu'à " + eur(c.s1), v: eur(c.petit), u: "par boîte", x: exT(E[0]) },
      { t: "Cœur de gamme", b: "de " + eur(c.s1) + " à " + eur(B.seuil), v: pct(c.taux), u: "du prix fabricant", x: exT(E[2]) },
      { t: "Produits chers", b: "au-delà de " + eur(B.seuil), v: eur(c.cher), u: "par boîte", x: exT(E[3]) }] : [
      { t: "Petits prix", b: "sous " + eur(c.s1), v: eur(c.petit), u: "par boîte" },
      { t: "Cœur de gamme", b: "de " + eur(c.s1) + " à " + eur(B.seuil), v: pct(c.taux), u: "du prix fabricant" },
      { t: "Produits chers", b: "au-delà de " + eur(B.seuil), v: eur(c.cher), u: "par boîte" }];
    return { fond: "f-doux", html:
      '<div class="cadre"><p class="sur r" style="--i:0">' + (AVANT ? "Vos conditions aujourd'hui" : "Vos conditions") + '</p>' +
      '<h2 class="t-md r" style="--i:1;max-width:none">Trois tranches. Sur chacune, ' + part + NB + '% de notre marge pour vous.</h2>' +
      '<p class="lead doux-txt r" style="--i:2;margin-top:1.8rem;max-width:62ch;font-size:2.6rem">La marge du grossiste-répartiteur est fixée par l\'État, selon le prix fabricant de la boîte. Nous vous en laissons ' + part + NB + '%, déduits directement sur la facture.</p>' +
      '<div class="tranches n3">' + cartes.map(function (o, i) { return tcarte(o, i + 3); }).join("") + '</div>' +
      '<p class="note-tr r" style="--i:7">Seuils en prix fabricant hors taxes. Princeps et biosimilaires remboursés, froid compris, dès la première boîte.' + (AVANT && E.length ? ' Exemples : prix grossiste (PPHT) → votre prix net, au ' + esc((P.listing || {}).date || "") + '.' : '') + '</p></div>' };
  });

  R.push(function tranches2027() {
    if (!B || !AVANT) return null;
    var a = cond(B.avant.plancher), n = cond(B.apres.plancher), part = Math.round(B.part * 100);
    var cartes = [
      { t: "Petits prix", b: "sous " + eur(n.s1), v: eur(n.petit), u: "par boîte", tag: "Aujourd'hui " + eur(a.petit) },
      { t: "Nouvelle tranche", b: "de " + eur(n.s1) + " à " + eur(a.s1), v: pct(n.taux), u: "du prix fabricant", tag: "Aujourd'hui " + eur(a.petit), cls: "neuve" },
      { t: "Cœur de gamme", b: "de " + eur(a.s1) + " à " + eur(B.seuil), v: pct(n.taux), u: "du prix fabricant", tag: "Inchangé" },
      { t: "Produits chers", b: "au-delà de " + eur(B.seuil), v: eur(n.cher), u: "par boîte", tag: "Inchangé" }];
    return { fond: "f-bleu", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Ce qui change le ' + esc(B.basculeTexte) + '</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:none">Trois tranches deviennent quatre.</h2>' +
      '<p class="lead r" style="--i:2;margin-top:1.8rem;max-width:64ch;font-size:2.6rem;color:rgba(255,255,255,.92)">' + esc(B.texte) + '. Un seul chiffre bouge : la marge minimum du grossiste passe de ' + eur(B.avant.plancher) + ' à ' + eur(B.apres.plancher) + ' par boîte.</p>' +
      '<div class="tranches n4">' + cartes.map(function (o, i) { return tcarte(o, i + 3); }).join("") + '</div>' +
      '<div class="garanties r" style="--i:8"><span>Notre règle ne change pas : ' + part + NB + '% de notre marge, sur chaque boîte</span><span>Produits froids : forfait de ' + eur(B.avant.froid) + ' à ' + eur(B.apres.froid) + ', compris dans le prix public</span></div></div>' };
  });

  R.push(function exemples2027() {
    var E = (P.exemples || []).filter(Boolean); if (!B || !AVANT || !E.length) return null;
    var a = cond(B.avant.plancher), n = cond(B.apres.plancher);
    var dm = B.avant.plancher - B.apres.plancher, dn = dm - (a.petit - n.petit), off = a.petit - n.petit;
    var lignes = E.map(function (e, i) {
      var d = r2(e.apres.net - e.auj.net);
      return '<tr class="r" style="--i:' + (i + 3) + '"><td class="p">' + nomP(e.n) + '</td>' +
        '<td>' + eur(e.auj.ppht) + ' <i>→</i> <b>' + eur(e.auj.net) + '</b></td>' +
        '<td>' + eur(e.apres.ppht) + ' <i>→</i> <b>' + eur(e.apres.net) + '</b></td>' +
        '<td class="d' + (d ? "" : " zero") + '">' + (d ? "−" + eur(-d) : "Inchangé") + '</td></tr>';
    }).join("");
    return { fond: "f-doux2", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Sur vos produits, concrètement</p>' +
      '<h2 class="t-md r" style="--i:1;max-width:none">Ce que le ' + esc(B.basculeTexte) + ' change sur une boîte.</h2>' +
      '<table class="t27 r" style="--i:2"><thead><tr><th class="p">Produit</th><th>Aujourd\'hui<small>PPHT → prix net</small></th><th>Au ' + esc(B.basculeTexte) + '<small>PPHT → prix net</small></th><th>Votre prix net</th></tr></thead><tbody>' + lignes + '</tbody></table>' +
      '<div class="encarts"><div class="carte r" style="--i:7"><h3 class="t-carte">Sur un petit prix, la baisse est partagée</h3><p>Le prix public baisse de ' + eur(dm) + ' HT. Votre prix net chez nous baisse de ' + eur(dn) + ' : votre marge recule de ' + eur(off) + ' par boîte. Achetée au prix fabricant, la même boîte vous ferait perdre les ' + eur(dm) + ' entiers.</p></div>' +
      '<div class="carte r" style="--i:8"><h3 class="t-carte">Et ensuite ?</h3><p>Un rapport de l\'État (IGAS et IGF, publié le 7 mai 2026) propose de détacher la rémunération du prix des boîtes. D\'autres textes viendront : nous vous les expliquerons, un par un, avant qu\'ils s\'appliquent.</p></div></div>' +
      '<p class="note-tr r" style="--i:9">Calcul à prix fabricant inchangé, sur vos prix nets du ' + esc((P.listing || {}).date || "") + '.</p></div>' };
  });

  /* le listing : une famille par onglet, défilable ; aucun nombre de pharmacies */
  function qte(v) { return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10).replace(".", ","); }
  R.push(function listingDiapo() {
    var L = P.listing; if (!L || !L.familles || !L.familles.length) return null;
    var onglets = L.familles.map(function (f, i) {
      return '<button type="button" class="onglet' + (i ? '' : ' actif') + '" data-f="' + i + '" aria-pressed="' + (i ? 'false' : 'true') + '">' + esc(f.nom) + '<small>' + f.produits.length + '</small></button>';
    }).join("");
    var panneaux = L.familles.map(function (f, i) {
      return '<div class="panneau" data-f="' + i + '"' + (i ? ' hidden' : '') + '><table class="lst"><thead><tr><th class="n">#</th><th class="p">Produit</th><th>PPHT</th><th>Prix net</th><th>Boîtes / mois</th></tr></thead><tbody>' +
        f.produits.map(function (x, k) {
          return '<tr><td class="n">' + (k + 1) + '</td><td class="p">' + nomP(x.n) + '</td><td>' + eur(x.ppht) + '</td><td class="net">' + eur(x.net) + '</td><td>' + qte(x.q) + '</td></tr>';
        }).join("") + '</tbody></table></div>';
    }).join("");
    return { fond: "f-doux", cls: "ancre", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Le listing, en direct · prix nets HT au ' + esc(L.date) + '</p><h2 class="t-md r" style="--i:1;max-width:none;font-size:4.2rem">' + esc(L.titre) + '</h2>' +
      '<div class="lst-zone"><div class="onglets r" style="--i:2" role="toolbar" aria-label="Familles de produits">' + onglets + '</div>' +
      '<div class="lst-cadre r" style="--i:3">' + panneaux + '</div></div>' +
      '<div class="note-bas r" style="--i:4"><span><b>Boîtes / mois</b> : ce qu\'une pharmacie ' + esc(L.qui || "cliente") + ' commande en moyenne chaque mois' + (L.periode ? ', ' + esc(L.periode) : '') + '.</span><span>Nous avons évidemment toutes les références.</span></div></div>' };
  });

  R.push(function lafayette() {
    if (P.listing) return null;
    var D = P.lafayette; if (!D || !D.produits || !D.produits.length) return null;
    var titre = D.titre || ("Ce que les pharmacies " + (P.enseigne || "voisines") + " commandent chez nous.");
    var cartes = D.produits.map(function (p, i) {
      return '<div class="carte prod r" style="--i:' + (i + 2) + '"><span class="fam">' + esc(p.famille) + '</span><span class="nom">' + esc(p.nom) + '</span><span class="net">' + esc(p.prix) + '<small>HT</small></span></div>';
    }).join("");
    return { fond: "f-doux", html:
      '<div class="cadre"><div class="tete"><div><p class="sur r" style="--i:0">Les produits phares</p><h2 class="t-md r" style="--i:1;max-width:25ch">' + esc(titre) + '</h2></div>' +
      '<div class="date-prix r" style="--i:1"><b>Prix nets HT par boîte</b>au ' + esc(D.date) + '</div></div>' +
      '<div class="produits">' + cartes + '</div>' +
      '<div class="note-bas r" style="--i:10"><span><b>Prix net</b> direct sur facture, sans escompte.</span><span>Une sélection : nous avons évidemment toutes les références.</span></div></div>' };
  });

  R.push(function offilog() {
    var O = P.offilog; if (!O) return null;
    var ex = (O.produits || []).map(function (p, i) {
      return '<div class="ex r" style="--i:' + (i + 5) + '"><div class="ph">' + (p.photo ? '<img src="' + esc(p.photo) + '" alt="">' : "") + '</div><span class="mq">' + esc(p.marque) + '</span><span class="nm">' + esc(p.nom) + '</span><span class="px">' + esc(p.prix) + '<small> HT</small></span></div>';
    }).join("");
    function a(n, t, i) { return '<div class="carte r" style="--i:' + i + '"><div class="num">' + n + '</div><h3 class="t-carte">' + t + '</h3></div>'; }
    var liv = '<br>Vos commandes Offilog arrivent à part de vos médicaments, ' + esc(OFFILOG_DELAI) + '.';
    return { fond: "f-nuit", html:
      '<div class="cadre"><div class="off-tete"><div><p class="sur r" style="--i:0">Offilog, notre centrale de parapharmacie</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:18ch;font-size:5.8rem">Des produits à l\'unité, aux meilleurs prix.</h2></div>' +
      '<div class="logo r" style="--i:1"><img src="assets/offilog-logo.jpg" alt="Offilog"></div></div>' +
      '<div class="angles">' + a("1", "Ce que vous ne passez pas en direct auprès des laboratoires", 2) +
      a("2", "Là où nos prix sont les meilleurs", 3) +
      a("3", "L\'unité, plutôt qu\'un minimum de commande qui remplit la réserve", 4) + '</div>' +
      (ex ? '<div class="exemples" style="--n:' + O.produits.length + '">' + ex + '</div><p class="off-note r" style="--i:11">Quelques exemples' + (O.date ? ', prix au ' + esc(O.date) : '') + '. Plus de 14' + NB + '000 références et plus de 480 marques.' + liv + '</p>' :
        '<p class="off-note r" style="--i:5">Plus de 14' + NB + '000 références et plus de 480 marques.' + liv + '</p>') + '</div>' };
  });

  /* le sondage : deux diapos, cases à cocher gardées dans le navigateur */
  var CLE;
  function etat() { try { return JSON.parse(localStorage.getItem(CLE) || "{}"); } catch (e) { return {}; } }
  function garde(s) { try { localStorage.setItem(CLE, JSON.stringify(s)); } catch (e) { } }
  function sondageDiapo(debut, fin, partie, total) {
    var Q = P.sondage; if (!Q || Q.length <= debut) return null;
    var part = Q.slice(debut, fin); if (!part.length) return null;
    var lignes = part.map(function (q, k) {
      var n = debut + k;
      return '<div class="carte q r" style="--i:' + (k + 2) + '"><div><span class="nq">Question ' + (n + 1) + '</span><h3>' + esc(q.q) + '</h3></div>' +
        '<div class="cases">' + (q.cases || []).map(function (c, j) { return '<button type="button" class="case" data-q="' + n + '" data-c="' + j + '" role="checkbox" aria-checked="false"><i></i>' + esc(c) + '</button>'; }).join("") + '</div></div>';
    }).join("");
    var boutons = (partie === total) ? '<button type="button" class="pilule" id="b-copier">Copier les réponses</button><button type="button" class="pilule vide" id="b-effacer">Tout effacer</button><span class="ok" id="ok-copie" role="status"></span>' : '';
    return { fond: "f-doux", cls: "ancre", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Faisons connaissance' + (total > 1 ? ' · ' + partie + '/' + total : '') + '</p>' +
      '<h2 class="t-md r" style="--i:1;max-width:none;font-size:3.8rem">Parlons de vos achats et de vos officines.</h2>' +
      '<div class="quest">' + lignes + '</div>' +
      '<div class="pied-sond r" style="--i:6"><textarea class="note" data-n="p' + partie + '" rows="1" placeholder="Notes de cette page" aria-label="Notes, page ' + partie + '"></textarea>' + boutons + '</div></div>' };
  }
  R.push(function () { return sondageDiapo(0, 3, 1, (P.sondage || []).length > 3 ? 2 : 1); });
  R.push(function () { return (P.sondage || []).length > 3 ? sondageDiapo(3, 6, 2, 2) : null; });

  /* nos points forts : textes du modèle + données du prospect (officines, ville, jours de livraison) */
  var MOTS = ["", "une", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
  function mot(n) { return MOTS[n] || String(n); }
  function maj(t) { return t.charAt(0).toUpperCase() + t.slice(1); }
  R.push(function forts() {
    var nb = P.reseau && P.reseau.officines ? P.reseau.officines.length : 0, L = P.livraisons, lv = L ? (L.futur || L.aujourdhui) : null;
    var F = [
      ["Le prix net sur la facture", "Dès la première boîte. Aucun escompte à attendre, aucun calcul à refaire."],
      ["Sans engagement, sans franco", "Vous commandez à votre rythme, officine par officine."]
    ];
    if (nb > 1) F.push(["Une offre pour vos " + mot(nb) + " officines", "Les mêmes conditions partout, et un seul interlocuteur pour tout le réseau."]);
    if (lv && lv.jours.length) F.push([maj(mot(lv.jours.length)) + " livraisons par semaine", maj(aVille(L.ville)) + (L.futur ? " " + L.futur.libelle.charAt(0).toLowerCase() + L.futur.libelle.slice(1) : "") + " : " + liste(lv.jours.map(function (j) { return JOURS_L[j - 1]; })) + "."]);
    if (P.offilog) F.push(["Offilog, à l'unité", "Des produits à l'unité, aux meilleurs prix, sans minimum qui remplit la réserve."]);
    F.push(["La transparence", "Chaque règle expliquée avant qu'elle ne s'applique, comme celle du " + (B ? B.basculeTexte : "20 janvier 2027") + "."]);
    var cartes = F.map(function (f, i) { return '<div class="carte r" style="--i:' + (i + 2) + '"><span class="pt"></span><h3 class="t-carte">' + esc(f[0]) + '</h3><p>' + esc(f[1]) + '</p></div>'; }).join("");
    return { fond: "f-nuit", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Pourquoi Intégral Pharma</p>' +
      '<h2 class="t-lg r" style="--i:1;max-width:none">Ce que vos officines y gagnent.</h2>' +
      '<div class="forts">' + cartes + '</div></div>' };
  });

  R.push(function etapes() {
    var E = P.etapes, C = P.contact; if (!E || !E.length) return null;
    var cartes = E.map(function (e, i) { return '<div class="carte r" style="--i:' + (i + 2) + '"><div class="nb">Étape ' + (i + 1) + '</div><h3 class="t-carte">' + esc(e.t) + '</h3><p>' + esc(e.p) + '</p></div>'; }).join("");
    var ct = C ? '<div class="contact r" style="--i:6"><div class="carte"><div class="nom">' + esc(C.nom) + '</div><div class="role">' + esc(C.role) + '</div>' +
      (C.tel ? '<div class="l">' + esc(C.tel) + '</div>' : '') + (C.mail ? '<div class="l">' + esc(C.mail) + '</div>' : '') + '</div>' +
      (C.serviceClient ? '<div class="carte"><div class="k">Service client</div><div class="nom" style="margin-top:.8rem">' + esc(C.serviceClient) + '</div></div>' : '') + '</div>' : '';
    return { fond: "f-nuit", html:
      '<div class="cadre"><p class="sur r" style="--i:0">Les prochaines étapes</p><h2 class="t-lg r" style="--i:1;max-width:none">Trois étapes, et vous commandez.</h2>' +
      '<div class="etapes">' + cartes + '</div>' + ct + '</div>' };
  });

  /* ── 4. construction ──────────────────────────────────────────────────── */
  function demarrer() {
    P = window.PROSPECT; CLE = "diapo-" + P.id;
    document.title = "Premier rendez-vous · " + P.nom;
    var scene = $("#scene");
    R.forEach(function (fn) {
      var d = fn(); if (!d) return;
      var s = document.createElement("section");
      s.className = "sl " + (d.fond || "") + (d.cls ? " " + d.cls : "");
      s.setAttribute("aria-roledescription", "diapo");
      s.innerHTML = d.html;
      scene.appendChild(s); slides.push(s);
    });
    restaurer();
    try { window.parent.V2.diapoRdv.pret(); } catch (x) { }   /* le bouton de secours du cadre JARVIS se cache */
    var h = parseInt((location.hash || "").replace("#", ""), 10);
    aller(isNaN(h) ? 0 : h - 1);
    lier();
  }

  function restaurer() {
    var s = etat();
    document.querySelectorAll(".case").forEach(function (b) {
      var v = s["c" + b.dataset.q], on = !!(v && v.indexOf(+b.dataset.c) > -1);
      b.classList.toggle("coche", on); b.setAttribute("aria-checked", on ? "true" : "false");
    });
    document.querySelectorAll(".note").forEach(function (t) { t.value = s["n" + t.dataset.n] || ""; });
  }
  function texteReponses() {
    var s = etat(), out = ["Réponses · " + P.nom + " · " + P.date, ""];
    (P.sondage || []).forEach(function (q, n) {
      var c = (s["c" + n] || []).map(function (j) { return q.cases[j]; });
      out.push((n + 1) + ". " + q.q);
      out.push("   Cochées : " + (c.length ? c.join(", ") : "aucune"));
      out.push("");
    });
    ["p1", "p2"].forEach(function (k) { if (s["n" + k]) out.push("Notes (page " + k.slice(1) + ") : " + s["n" + k]); });
    return out.join("\n");
  }

  /* ── 5. navigation ────────────────────────────────────────────────────── */
  function aller(n) {
    if (!slides.length) return;
    n = Math.max(0, Math.min(slides.length - 1, n));
    slides.forEach(function (s, i) { s.classList.toggle("on", i === n); s.setAttribute("aria-hidden", i === n ? "false" : "true"); });
    cur = n;
    $("#num").textContent = (n + 1) + " / " + slides.length;
    $("#fil").style.width = ((n + 1) / slides.length * 100) + "%";
    var clair = /f-(doux|doux2|pastel)/.test(slides[n].className);
    $("#num").classList.toggle("clair", clair); $("#barre").classList.toggle("clair", clair);
    if (history.replaceState) history.replaceState(null, "", "#" + (n + 1));
  }
  function plein() {
    var d = document, e = d.documentElement;
    if (d.fullscreenElement || d.webkitFullscreenElement) { (d.exitFullscreen || d.webkitExitFullscreen).call(d); }
    else { var f = e.requestFullscreen || e.webkitRequestFullscreen; if (f) { try { f.call(e); } catch (x) { } } }
  }
  function lier() {
    $("#b-prec").onclick = function () { aller(cur - 1); };
    $("#b-suiv").onclick = function () { aller(cur + 1); };
    $("#b-plein").onclick = plein;
    $("#b-fermer").onclick = function () { try { window.parent.V2.diapoRdv.fermer(); } catch (x) { } };
    document.addEventListener("keydown", function (ev) {
      var t = ev.target && ev.target.tagName;
      if (t === "TEXTAREA" || t === "INPUT") { if (ev.key === "Escape") ev.target.blur(); return; }
      var k = ev.key;
      if (k === "ArrowRight" || k === "ArrowDown" || k === "PageDown" || k === " ") { ev.preventDefault(); aller(cur + 1); }
      else if (k === "ArrowLeft" || k === "ArrowUp" || k === "PageUp") { ev.preventDefault(); aller(cur - 1); }
      else if (k === "Home") aller(0);
      else if (k === "End") aller(slides.length - 1);
      else if (k === "f" || k === "F") plein();
      else if (k === "Escape" && !(document.fullscreenElement || document.webkitFullscreenElement)) { try { window.parent.V2.diapoRdv.fermer(); } catch (x) { } }
    });
    /* clic : tiers droit = suivante, tiers gauche = précédente ; jamais sur un bouton, une case ou une zone de saisie */
    $("#scene").addEventListener("click", function (ev) {
      if (ev.target.closest("button,a,textarea,input,label,.q,.lst-cadre")) return;
      aller(ev.clientX < innerWidth * .33 ? cur - 1 : cur + 1);
    });
    /* balayage au doigt */
    var x0 = null, y0 = 0, t0 = 0;
    document.addEventListener("touchstart", function (ev) {
      if (ev.target.closest("textarea,input")) { x0 = null; return; }
      var t = ev.changedTouches[0]; x0 = t.clientX; y0 = t.clientY; t0 = Date.now();
    }, { passive: true });
    document.addEventListener("touchend", function (ev) {
      if (x0 === null) return;
      var t = ev.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4 && Date.now() - t0 < 900) aller(cur + (dx < 0 ? 1 : -1));
      x0 = null;
    }, { passive: true });
    /* cases, copie, effacement */
    document.addEventListener("click", function (ev) {
      var o = ev.target.closest(".onglet");
      if (o) {
        var sl = o.closest(".sl");
        sl.querySelectorAll(".onglet").forEach(function (x) { var on = x === o; x.classList.toggle("actif", on); x.setAttribute("aria-pressed", on ? "true" : "false"); });
        sl.querySelectorAll(".panneau").forEach(function (x) { x.hidden = x.dataset.f !== o.dataset.f; if (!x.hidden) x.scrollTop = 0; });
        return;
      }
      var b = ev.target.closest(".case");
      if (b) {
        var s = etat(), k = "c" + b.dataset.q, j = +b.dataset.c, a = s[k] || [], i = a.indexOf(j);
        if (i > -1) a.splice(i, 1); else a.push(j);
        s[k] = a; garde(s);
        var on = a.indexOf(j) > -1; b.classList.toggle("coche", on); b.setAttribute("aria-checked", on ? "true" : "false");
        return;
      }
      if (ev.target.closest("#b-copier")) {
        var txt = texteReponses(), ok = $("#ok-copie");
        var dit = function (m) { if (ok) { ok.textContent = m; setTimeout(function () { ok.textContent = ""; }, 3500); } };
        var repli = function () {
          var ta = document.createElement("textarea"); ta.value = txt; ta.style.cssText = "position:fixed;left:-9999px;top:0"; document.body.appendChild(ta); ta.select();
          var r = false; try { r = document.execCommand("copy"); } catch (e) { } document.body.removeChild(ta); dit(r ? "Copié." : "Copie impossible.");
        };
        if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt).then(function () { dit("Copié."); }, repli); else repli();
        return;
      }
      if (ev.target.closest("#b-effacer")) {
        if (!window.confirm("Effacer toutes les réponses ?")) return;
        garde({}); restaurer();
      }
    });
    document.addEventListener("input", function (ev) {
      var t = ev.target.closest && ev.target.closest(".note"); if (!t) return;
      var s = etat(); s["n" + t.dataset.n] = t.value; garde(s);
    });
    window.addEventListener("hashchange", function () { var h = parseInt(location.hash.replace("#", ""), 10); if (!isNaN(h) && h - 1 !== cur) aller(h - 1); });
  }
  window.__diapo = { aller: function (n) { aller(n); }, total: function () { return slides.length; }, courant: function () { return cur; } };
})();
