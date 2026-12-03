/* Étude de zone · module commun à JARVIS et Phirst (27/11/2026). Depuis le 03/12/2026 (décision de Will, « Juste le PDF ») il n'ouvre plus
   l'écran interactif : monter() montre le Dossier PDF « Vert profond » (phirst-dossier.js) à l'écran, avec un bouton Imprimer. Aucun écouteur sur
   document/window ne survit à demonter(). Contrat : window.ETUDE_M1 = { VERSION_DONNEES, retenue, MSG_RETENUE, fermee, recoller, degonfler, pret, monter }. */
(function () {
'use strict';
var SCRIPT = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
var VERSION_DONNEES = '2026-12-01'; // dossier daté des fichiers en ligne, lu par les deux apps
/* 01/12/2026, décision de Will (« Les retenir ») : études calculées au mauvais lieu ou dans la mauvaise commune, NON publiées tant qu'elles ne sont pas
   corrigées. Même liste que G-france/chaine/perimetre.json (« retenues »). Les deux apps disent alors « non disponible », sans l'ancienne étude en secours. */
/* 01/12/2026 dans la nuit, décisions de Will (questions cliquées, après le contre-contrôle indépendant du lot « voisines ») : s'ajoutent à la Pharmacie de l'Orée
   9 études dont le point de départ est à plus d'1 km de la pharmacie, puis 24 études dont le bloc exploitant est celui d'un AUTRE établissement (SIRET de
   FINESS+ erroné), jusqu'à correction à la source. Détail et preuves : expertise/etape4-app/voisines-2026-12-01/contre-controle/lieux/. */
/* 02/12/2026 vers 0 h, décision de Will (question cliquée « Les retirer cette nuit ») : s'ajoutent 9 études dont la zone de clientèle a été calculée depuis un
   point situé à plus d'1 km du départ de l'étude (contour gardé en cache d'un ancien point : Labenne à 11,8 km), jusqu'au recalcul du lot « voisines ».
   Même seuil que les 9 départs du 01/12. Preuve : expertise/etape4-app/voisines-2026-12-01/retenues-contours-2026-12-02.txt. */
var RETENUES = ["490533957", "290013390", "350021580", "490536281", "590028932", "640012977", "740006960", "770009413", "790011233", "830008850", "060018611", "130014962", "130026834", "130027667", "220010797", "310013230", "330041740", "330043340", "340794296", "490532694", "490534153", "560021727", "640011292", "650004070", "670010420", "690021605", "770029387", "800013740", "850015900", "870011715", "870012390", "920012192", "920012275", "940014012", "400016416", "330042045", "540015070", "050003227", "800011991", "830013322", "840008866", "790010367", "370003956"];
var MSG_RETENUE = 'L’étude de zone de cette pharmacie est en cours de vérification : elle n’est pas disponible pour le moment.';
function retenue(finess) { return RETENUES.indexOf(String(finess || '')) >= 0; }
/* 01/12/2026, décision de Will (« Fermée » + transferts) : officines FERMÉES encore reliées à une fiche (date de fermeture lue dans FINESS+, 41/41 ;
   vente ou liquidation relue au BODACC ; aucune commande après la fermeture). Les deux apps disent « a fermé », sans l'ancienne étude en secours.
   Second champ : pharmacie de la même zone qui porte l'étude (regroupement ou transfert, nouvelle FINESS déjà reliée à une autre fiche).
   Source : expertise/etape4-app/soir-2026-12-01/fermees-46/ (14 cas « à trancher » : 5 regroupements ici, 5 contradictions laissées telles quelles). */
var FERMEES = {"060011012":["2026-10-01"],"070003751":["2026-10-23"],"130028657":["2026-05-18"],"160010666":["2026-10-01"],"170014815":["2026-04-30"],"170015523":["2026-08-31"],"210005856":["2026-07-31"],"220011092":["2026-09-01"],"240012385":["2026-06-01"],"240012435":["2026-06-01"],"250012762":["2026-10-31"],"290013226":["2026-10-31","« Chez ma pharmacienne » (rue Gay-Lussac, Brest)"],"310014790":["2026-05-31","« Pharmacie du Fer à Cheval » (allées Charles de Fitte, Toulouse)"],"410002786":["2026-09-01"],"490534559":["2025-01-07"],"500011051":["2026-06-30"],"530030741":["2025-11-30"],"560023202":["2026-11-01"],"590030185":["2026-07-26","« Pharmacie de la Malcense » (rue de Gand, Tourcoing)"],"600002984":["2026-08-07"],"620005876":["2026-08-29"],"620008490":["2026-06-30"],"650002223":["2026-09-30"],"660788787":["2026-06-27"],"660788910":["2026-11-23","« Pharmacie des Platanes » (boulevard Wilson, Perpignan)"],"690012406":["2026-08-01"],"690016555":["2026-06-01"],"750029803":["2026-07-19"],"770010676":["2026-04-11"],"780006342":["2026-05-31","« Pharmacie de l’École » (avenue du Maréchal Foch, Chatou)"],"830005211":["2026-05-31"],"830006524":["2026-05-30"],"830012902":["2026-05-01"],"840009963":["2026-07-01"],"870012994":["2026-06-30"],"890006083":["2026-08-01"],"900001124":["2026-06-01"],"920020013":["2026-04-30"],"950012013":["2026-07-01"],"950012641":["2026-04-19"],"950012724":["2026-06-14"]};
function fermee(finess) {   // texte HTML sûr (échappé) ou null
  var x = FERMEES[String(finess || '')]; if (!x) return null;
  var d = String(x[0]).split('-'), h = 'Cette pharmacie a fermé ' + (x[1] ? 'à cette adresse ' : '') + 'le ' + d[2] + '/' + d[1] + '/' + d[0] +
    ' (ministère de la Santé, fichier FINESS) : il n’y a pas d’étude de zone pour elle.';
  h += x[1] ? ' Voir aussi la fiche ' + x[1] + ', qui a la sienne.' : '';
  return h.replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; });
}

/* ================= purs (aussi pour node) ================= */
/* Remet chaque ligne de « sommes » à sa place : mêmes règles que decouper.recoller (tri : longueur du chemin, puis position). */
function recoller(sans, sommes) {
  var e = JSON.parse(JSON.stringify(sans));
  (sommes || []).slice().sort(function (a, b) { return (a.chemin.length - b.chemin.length) || (a.position - b.position); }).forEach(function (r) {
    var parent = e, i;
    for (i = 0; i < r.chemin.length - 1; i++) parent = parent[r.chemin[i]];
    var cle = r.chemin[r.chemin.length - 1], val = JSON.parse(JSON.stringify(r.valeur));
    if (r.type === 'remplace') { parent[cle] = val; return; }
    if (Array.isArray(parent)) { parent.splice(r.position, 0, val); return; }
    var items = Object.entries(parent);
    items.splice(r.position, 0, [cle, val]);
    Object.keys(parent).forEach(function (k) { delete parent[k]; });
    items.forEach(function (kv) { parent[kv[0]] = kv[1]; });
  });
  return e;
}
/* ArrayBuffer d'un .json.gz -> objet */
function degonfler(buf) {
  var flux = new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(flux).text().then(function (t) { return JSON.parse(t); });
}

/* Réécritures d'affichage (29/11/2026) : la liste REECRITURES a été retirée le 01/12/2026 (0 occurrence dans les 19 213 études de la version
   2026-12-01 : ces phrases sont corrigées dans le fabricant). Restent deux règles générales, toujours utiles. Fonction pure. */
function reecrire(s) {
  s = String(s == null ? '' : s);
  /* « lu le JJ/MM/AAAA » se dit « consulté le » dans ce qui part au pharmacien (30/11/2026) */
  /* « société lue périmée » (fiche des voisines, ~9 fois par étude de la version 2026-12-01) décrit NOTRE lecture : dit « non à jour à l'annuaire » (01/12/2026) */
  return s.replace(/société lue périmée( à l'annuaire)?/g, 'société non à jour à l\'annuaire').replace(/\s*\(né en [^)]*\)/g, '').replace(/\blus le (\d)/g, 'consultés le $1').replace(/\blu le (\d)/g, 'consulté le $1');   // aucun âge ni année de naissance imprimés
}


/* ================= le rendu ================= */
/* Charge phirst-dossier-pur.js puis phirst-dossier.js, du même dossier et avec le même jeton ?v= que ce fichier. */
var dossierCharge = null;
function chargerDossier(w) {
  if (w.ETUDE_DOSSIER && w.ETUDE_DOSSIER_PUR) return Promise.resolve(w.ETUDE_DOSSIER);
  if (dossierCharge) return dossierCharge;
  var base = SCRIPT.replace(/[?#].*$/, '').replace(/[^/]*$/, ''), jeton = (/\?[^#]*/.exec(SCRIPT) || [''])[0], d = w.document;
  var un = function (nom) { return new Promise(function (ok, ko) { var s = d.createElement('script'); s.src = base + nom + jeton; s.onload = ok; s.onerror = function () { ko(new Error(nom)); }; d.head.appendChild(s); }); };
  dossierCharge = un('phirst-dossier-pur.js').then(function () { return un('phirst-dossier.js'); }).then(function () { return w.ETUDE_DOSSIER; });
  dossierCharge.catch(function () { dossierCharge = null; });
  return dossierCharge;
}
/* Prêt quand les deux fichiers du dossier sont chargés (20 s au plus). Les apps appellent pret(cb) avant monter : cb(false) leur fait afficher l'ancienne étude.
   Chart.js, Leaflet et la feuille phirst-etude-m1.css ne servaient qu'à l'ancien écran interactif (retiré le 03/12/2026, décision de Will). */
function pret(cb) {
  var fait = false, fin = function (ok) { if (fait) return; fait = true; clearTimeout(coupe); try { cb(ok); } catch (e) { console.error(e); } };
  var coupe = setTimeout(function () { fin(false); }, 20000);
  chargerDossier(window).then(function (D) { fin(!!D); }, function (e) { console.warn('ETUDE_M1.pret :', e && e.message); fin(false); });
}

/* ================= « Juste le PDF » (02/12/2026, choix cliqué de Will) =================
   Will, mot pour mot : « il faudrait juste le pdf non ya comme 2 etudes par pharma la », puis « il faut quon puisse le visualiser et choisir si on imprime ».
   « Étude de zone » ouvre donc le Dossier PDF « Vert profond » (phirst-dossier.js, design validé le 30/11 : rien n'y change) À L'ÉCRAN, page par page,
   sans dialogue d'impression automatique ; « Imprimer » (ou Cmd+P) l'imprime, rien d'autre. Les pages vivent dans une racine fantôme (shadow DOM) :
   la feuille du dossier n'atteint pas l'app et celle de l'app n'atteint pas le dossier. Même contrat que l'ancien écran : monter(hote, etude, opts) -> { demonter, imprimer }. */
/* Vue téléprospectrice : AUCUN euro. Mesuré le 03/12 sur La Forêt et Le Long Cours : l'étude sans sommes ne garde que la page « marché en euros »
   (dépense de médicaments par habitant, ordre de grandeur en millions) ; elle sort de son dossier, le sommaire et les numéros suivent. */
var RE_EUROS = /€|(?<![A-Za-zÀ-ÿ])euros?(?![A-Za-zÀ-ÿ])|(?<![A-Za-zÀ-ÿ])millions?(?![A-Za-zÀ-ÿ])/i;
function pourTelepro(e) {
  var c = Object.assign({}, e);
  if (c.marche_en_euros) c.marche_en_euros = Object.assign({}, c.marche_en_euros, { statut: 'masque_vue_telepro' });
  return c;
}
/* CSS du dossier dans la racine fantôme : html et body n'y existent pas, ils deviennent :host ; @page et @font-face ne s'y appliquent pas
   (Safari), ils vont dans le document le temps que l'étude est ouverte. */
function cssPourOmbre(css) {
  var ff = [], pageR = [];
  css = css.replace(/@font-face\s*\{[^}]*\}/g, function (m) { ff.push(m); return ''; }).replace(/@page\s*\{[^}]*\}/g, function (m) { pageR.push(m); return ''; });
  css = css.replace(/(^|[{}\s,])(html|body)(?=\s*[,{])/g, '$1:host');
  return { ombre: ':host{display:block}' + css + '.em1-pdf-pages{transform-origin:0 0}@media print{.em1-pdf-pages{zoom:1!important}}', doc: ff.join('') + (pageR[0] || '@page{size:A4;margin:0}') };
}
var CSS_BARRE = '.em1-pdf{background:#E7E5E1;min-height:100%}' +
  '.em1-pdf-barre{position:sticky;top:var(--em1-haut,0);z-index:5;display:flex;align-items:center;justify-content:flex-end;gap:14px;padding:10px 16px;background:#052E26;color:#fff;font:400 14px/1.3 \'DM Sans\',system-ui,sans-serif}' +
  '.em1-pdf-etat{flex:1 1 auto;color:#BCD2C8}' +
  '.em1-pdf-barre button{font:inherit;font-weight:500;background:#fff;color:#052E26;border:0;border-radius:3px;padding:10px 18px;min-height:44px;cursor:pointer}' +
  '.em1-pdf-barre button[disabled]{opacity:.45;cursor:default}.em1-pdf-barre button:focus-visible{outline:2px solid #fff;outline-offset:2px}' +
  '.em1-pdf-feuilles{padding:16px 0 40px;overflow:hidden}.em1-pdf-msg{padding:24px;font:400 16px/1.5 system-ui,sans-serif;color:#111112}' +
  '@media print{.em1-pdf{background:none}.em1-pdf-barre,.em1-pdf-msg{display:none!important}.em1-pdf-feuilles{padding:0;overflow:visible}}';
var LARGEUR_PAGE = 210 / 25.4 * 96;
function esc0(t) { return String(t == null ? '' : t).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }   // 210 mm en px CSS
function monterDossier(hote, etude, opts) {
  opts = opts || {};
  var doc = hote.ownerDocument, win = doc.defaultView, tel = opts.vue === 'telepro', vivant = true, ecout = [];
  var MQ = opts.marque && typeof opts.marque === 'object' ? opts.marque : {};
  var defile = opts.defile || null;
  function sur(c, t, f, o) { c.addEventListener(t, f, o); ecout.push([c, t, f, o]); }
  var R = doc.createElement('div'); R.className = 'em1-pdf'; R.setAttribute('data-vue', tel ? 'telepro' : 'yann');
  R.innerHTML = '<div class="em1-pdf-barre" role="toolbar" aria-label="Dossier de l’étude"><span class="em1-pdf-etat" role="status">Préparation du dossier…</span>' +
    '<button type="button" data-em1-imprimer disabled>Imprimer</button></div><div class="em1-pdf-feuilles"></div>';
  hote.appendChild(R);
  var st = doc.createElement('style'); st.setAttribute('data-em1-pdf', '1'); st.textContent = CSS_BARRE + '@page{size:A4;margin:0}'; doc.head.appendChild(st);
  var etat = R.querySelector('.em1-pdf-etat'), bouton = R.querySelector('[data-em1-imprimer]'), feuilles = R.querySelector('.em1-pdf-feuilles'), pagesEl = null;
  function haut() {   // la barre du calque (collée en haut) pousse celle du dossier sous elle
    var b = defile && defile.querySelector && defile.querySelector('.pe-barre'), h = 0;
    if (b) { var p = win.getComputedStyle(b).position; if (p === 'sticky' || p === 'fixed') h = b.offsetHeight; }
    R.style.setProperty('--em1-haut', h + 'px');
  }
  function echelle() {   // à l'écran, les pages A4 tiennent dans la largeur (téléphone compris) ; à l'impression, taille réelle
    if (!pagesEl) return;
    var z = Math.min(1, Math.max(0.2, (feuilles.clientWidth - 16) / LARGEUR_PAGE));
    pagesEl.style.zoom = String(Math.round(z * 1000) / 1000);
  }
  function dire(html) { feuilles.innerHTML = '<div class="em1-pdf-msg" role="status">' + html + '</div>'; etat.textContent = ''; bouton.disabled = true; }
  function imprimer() { if (!bouton.disabled) win.print(); }
  sur(bouton, 'click', imprimer);
  sur(win, 'resize', function () { haut(); echelle(); });
  haut();
  chargerDossier(win).then(function (D) {
    if (!vivant) return null;
    if (!D || !D.pret(etude)) { var P = win.ETUDE_DOSSIER_PUR; dire(esc0(P && P.horsHexagone(etude) ? P.MSG_HORS : P ? P.MSG_ANCIEN : 'Le dossier de cette étude n’est pas encore prêt.')); return null; }
    return D.fabriquer(tel ? pourTelepro(etude) : etude, MQ, { pdfSeulement: true });
  }).then(function (o) {
    if (!vivant || !o) return;
    var d = new win.DOMParser().parseFromString(o.pdf, 'text/html');
    var css = Array.prototype.map.call(d.querySelectorAll('style'), function (s) { return s.textContent; }).join('\n'), c = cssPourOmbre(css);
    st.textContent = c.doc + CSS_BARRE;
    Array.prototype.forEach.call(d.querySelectorAll('script'), function (s) { s.remove(); });
    if (tel) Array.prototype.forEach.call(d.querySelectorAll('.page'), function (p) { if (RE_EUROS.test(p.textContent)) p.remove(); });   // garde : rien en euros ne passe, même si le dossier changeait
    var ombre = feuilles.attachShadow ? feuilles.attachShadow({ mode: 'open' }) : feuilles;
    ombre.innerHTML = '<style>' + c.ombre + '</style><div class="em1-pdf-pages">' + d.body.innerHTML + '</div>';
    pagesEl = ombre.querySelector('.em1-pdf-pages');
    var n = ombre.querySelectorAll('.page').length;
    etat.textContent = n + ' pages';
    bouton.disabled = false;
    R.setAttribute('data-pret', '1');
    echelle();
  }).catch(function (e) {
    if (!vivant) return;
    if (win.console) win.console.warn('ETUDE_M1 dossier :', e && e.message);
    dire('Le dossier n’a pas pu se préparer. Vérifiez votre connexion, puis rouvrez l’étude.');
  });
  function demonter() {
    if (!vivant) return; vivant = false;
    ecout.forEach(function (e) { e[0].removeEventListener(e[1], e[2], e[3]); }); ecout = [];
    if (st.parentNode) st.parentNode.removeChild(st);
    if (R.parentNode) R.parentNode.removeChild(R);
  }
  return { demonter: demonter, imprimer: imprimer };
}

var API = { VERSION_DONNEES: VERSION_DONNEES, RETENUES: RETENUES, retenue: retenue, MSG_RETENUE: MSG_RETENUE, FERMEES: FERMEES, fermee: fermee, reecrire: reecrire, recoller: recoller, degonfler: degonfler, pret: pret, monter: monterDossier, pourTelepro: pourTelepro, cssPourOmbre: cssPourOmbre, RE_EUROS: RE_EUROS };
if (typeof window !== 'undefined') window.ETUDE_M1 = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})();
