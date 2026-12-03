/* Dossier de l'étude · partie PURE (30/11/2026) : pages(etude, marque, opts) -> liste de pages (aucun DOM, aucun réseau).
   Lu par le navigateur (window.ETUDE_DOSSIER_PUR) et par node (module.exports). Rien n'est écrit à la main : chaque titre est CALCULÉ depuis l'étude
   (cas 0 / 1 / pluriel, valeur absente avec sa raison, zone presque vide). Une page sans donnée est omise ; le sommaire et le plan la suivent.
   Rien de ce qui est sous `ecran_seulement` n'est lu ici : le dossier part chez le pharmacien. Refuse l'ANCIEN format des études. */
(function (racine) {
'use strict';
var NB = ' ', NF = ' ';                       // espace insécable, espace fine insécable (milliers)
var MOTS = ['zéro', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six', 'sept', 'huit', 'neuf', 'dix', 'onze', 'douze'];
var MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
var MSG_ANCIEN = 'Le dossier à imprimer est disponible à la prochaine mise à jour des études : cette étude est encore dans l’ancien format.';
/* Sociétés à nombreux établissements : le fabricant écrit exploitant.nombreux_etablissements (liste retirée le 01/12/2026, inerte). */

/* ---------------- outils de texte ---------------- */
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
function nombre(x) { return typeof x === 'number' && isFinite(x); }
function n0(x) { return Math.round(x).toString().replace(/\B(?=(\d{3})+(?!\d))/g, NF).replace('-', '−'); }
function r1(x) { var a = Math.abs(x), s = a * 4, k = Math.floor(a * 10), v = Number.isInteger(s) && s % 2 === 1 ? (k % 2 ? k + 1 : k) / 10 : +a.toFixed(1); return x < 0 ? -v : v; }      // UN seul arrondi à une décimale pour tout chiffre affiché, le même que celui des phrases de l’étude (0,85 → 0,8 ; 5,85 → 5,8 ; −1,25 → −1,2 : demi vers le pair sur un cas exact)
function n1(x) { var r = r1(x); if (r === 0) r = 0; var s = Math.abs(r).toFixed(1).replace('.', ','); var e = s.split(','); e[0] = e[0].replace(/\B(?=(\d{3})+(?!\d))/g, NF); return (r < 0 ? '−' : '') + e.join(','); }
function n2(x) { return (Math.round(x * 100) / 100).toFixed(2).replace('.', ','); }
function pc(x) { return n1(x) + NB + '%'; }
function pc0(x) { return n0(x) + NB + '%'; }
function eur(x) { return n0(x) + NB + '€'; }
function meur(x) { return n2(x / 1e6) + NB + 'M€'; }
function km1(x) { return n1(x) + NB + 'km'; }
/* Échelle À PIED (Will, 03/12/2026, piste A cliquée) : les zones de l'étude restent celles de la VOITURE (zone de clientèle, aucun recalcul) ;
   l'ordre d'échelle se dit À PIED. Marche comptée à 4 km/h à vol d'oiseau, soit 15 minutes par kilomètre (IGN, profil piéton, mesuré le 03/12
   sur La Forêt et Le Long Cours : 0,35 km en 5 minutes, 0,96 km en 15 minutes ; expertise/etape4-app/a-pied-2026-12-03). Un seul réglage. */
var MARCHE_KMH = 4;
function minPied(km) { return Math.max(1, Math.round(km / MARCHE_KMH * 60)); }
function dureePied(km) {
  var m = minPied(km); if (m < 60) return m + NB + 'min à pied'; if (m > 120) return 'plus de deux heures à pied';
  var h = Math.floor(m / 60), r = Math.round((m % 60) / 5) * 5; if (r === 60) { h++; r = 0; }
  return h + NB + 'h' + (r ? NB + (r < 10 ? '0' : '') + r : '') + ' à pied';
}
function distKm(a, b, c, d) { var R = Math.PI / 180, x = Math.sin((c - a) * R / 2), y = Math.sin((d - b) * R / 2), h = x * x + Math.cos(a * R) * Math.cos(c * R) * y * y; return 12742 * Math.asin(Math.min(1, Math.sqrt(h))); }
/* portée d'une zone voiture : point du contour le plus loin de la pharmacie, à vol d'oiseau (km), ou null */
function portee(L, k) {
  var z = (L.e.zones || {})[k], c = z && z.contour; if (!Array.isArray(c) || !c.length || !nombre(L.m.lat) || !nombre(L.m.lon)) return null;
  var mx = 0; c.forEach(function (q) { if (Array.isArray(q) && nombre(q[0]) && nombre(q[1])) mx = Math.max(mx, distKm(L.m.lat, L.m.lon, q[1], q[0])); });
  return mx > 0 ? mx : null;
}
function kmArrondi(x) { return x < 10 ? km1(x) : n0(x) + NB + 'km'; }
function echellePied(L, k) { var p = portee(L, k); return p == null ? '' : 'jusqu’à ' + kmArrondi(p) + ', ' + dureePied(p); }
function mot(n) { return n >= 0 && n <= 12 && n === Math.floor(n) ? MOTS[n] : n0(n); }
function motF(n) { return n === 1 ? 'une' : mot(n); }
function cap(s) { s = String(s || ''); return s.charAt(0).toUpperCase() + s.slice(1); }
function pl(n, un, plus) { return n === 1 || n === 0 ? un : (plus || un + 's'); }       // 0 et 1 : singulier (français)
function jj(s) { var m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(s || '')); return m ? m[3] + '/' + m[2] + '/' + m[1] : String(s || ''); }
/* « de Honfleur », « du Mans », « des Sables-d'Olonne », « d'Arles », « de La Baule » : une seule fonction pour toutes les communes. */
function deCommune(nom) {
  var n = String(nom || '').trim();
  if (!n) return 'de la commune';
  if (/^Le\s/.test(n)) return 'du ' + n.slice(3);
  if (/^Les\s/.test(n)) return 'des ' + n.slice(4);
  if (/^[AEIOUYÀÂÄÉÈÊËÎÏÔÖÙÛÜŒ]/.test(n)) return 'd’' + n;
  return 'de ' + n;
}
/* « à Paris », « au Mans », « aux Lilas », « à La Baule » */
function aCommune(nom) {
  var n = String(nom || '').trim();
  if (!n) return 'dans la commune';
  if (/^Le\s/.test(n)) return 'au ' + n.slice(3);
  if (/^Les\s/.test(n)) return 'aux ' + n.slice(4);
  return 'à ' + n;
}
/* ponctuation française : espace insécable avant : ; ? ! et dans « » */
function typo(s) {
  return String(s).replace(/ ([:;?!»%€])/g, NB + '$1').replace(/« /g, '«' + NB).replace(/(\d) (\d{3})(?!\d)/g, '$1' + NF + '$2');
}
function profond(x, f) {
  if (typeof x === 'string') return f(x);
  if (Array.isArray(x)) return x.map(function (y) { return profond(y, f); });
  if (x && typeof x === 'object') { var o = {}; Object.keys(x).forEach(function (k) { o[k] = profond(x[k], f); }); return o; }
  return x;
}
/* Réécriture des textes venus des données : aucun âge ni année de naissance ; « lu le » devient « consulté le » (ce qui part chez le pharmacien). */
function texte(s) {
  return String(s == null ? '' : s).replace(/\s*\(né en [^)]*\)/g, '').replace(/\blu le (\d{2}\/\d{2}\/\d{4})/g, 'consulté le $1').replace(/\blue le (\d{2}\/\d{2}\/\d{4})/g, 'consultée le $1')
    .replace(/\blus le (\d{2}\/\d{2}\/\d{4})/g, 'consultés le $1').replace(/\blus les (\d{2}\/\d{2}\/\d{4})/g, 'consultés les $1')
    .replace(/issue de geo\.api\.gouv\.fr/g, 'issue du registre officiel des communes').replace(/geo\.api\.gouv\.fr/g, 'le registre officiel des communes')
    .replace(/\bLa BPE\b/g, 'La base des équipements de l’INSEE').replace(/\bla BPE\b/g, 'la base des équipements de l’INSEE').replace(/\bBPE\b/g, 'base des équipements').replace(/\bLe RPPS\b/g, 'L’Annuaire Santé').replace(/\ble RPPS\b/g, 'l’Annuaire Santé').replace(/\bdu RPPS\b/g, 'de l’Annuaire Santé').replace(/\bau RPPS\b/g, 'à l’Annuaire Santé').replace(/\bRPPS\b/g, 'Annuaire Santé').replace(/\s+/g, ' ').trim();
}
/* un taux qui s'arrondit à 0,0 est « stable », jamais « −0,0 % » */
function taux(x, suffixe) {
  var r = r1(x);
  if (r === 0) return 'stable';
  return (r > 0 ? '+' : '−') + n1(Math.abs(r)) + NB + '%' + (suffixe || '');
}
function extrait(t, max) {   // citation mot pour mot raccourcie à une fin de phrase, marquée […]
  t = texte(t); if (t.length <= max) return t;
  var cut = t.slice(0, max), i = cut.lastIndexOf('. ');
  return i > 120 ? cut.slice(0, i + 1) + ' […]' : cut.replace(/\s+\S*$/, '') + ' […]';
}
function sansGuillemets(t) { return String(t || '').replace(/^\s*[«“"]\s*/, '').replace(/\s*[»”"]\s*$/, ''); }
function premiereLongueur(t, max) {      // coupe à la fin d'une phrase, sans dépasser max
  t = texte(t); if (t.length <= max) return t;
  var cut = t.slice(0, max), i = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf(' ; '));
  return i > 40 ? cut.slice(0, i + 1) : cut.replace(/\s+\S*$/, '') + '…';
}

/* ---------------- lecture de l'étude ---------------- */
function formatNouveau(e) { return !!(e && typeof e === 'object' && e.projection_2028 && e.marche_en_euros && e.evolution_rayons_nationale && e.regroupement_rachat && Array.isArray(e.reponses)); }
/* Périmètre (Will, 30/11/2026) : « uniquement l'hexagone » — ni Corse (2A, 2B) ni outre-mer (97x, 98x). */
var MSG_HORS = 'Le dossier d’étude couvre les pharmacies de l’hexagone : il n’est pas proposé pour la Corse ni pour l’outre-mer.';
function horsHexagone(e) { var m = (e && e.meta) || {}, c = String(m.departement || m.insee || m.finess || ''); return /^(2A|2B|97|98)/i.test(c); }
function pret(e) { return formatNouveau(e) && !!e.meta && !!e.zones && !!e.zones['10'] && !horsHexagone(e); }
/* Paris, Lyon, Marseille : les valeurs de niveau commune sont celles de l'ARRONDISSEMENT (meta.insee_arrondissement) ; le nom est calculé, jamais « Paris » ni « la commune ». */
function arrondissement(m) {
  var c = String((m || {}).insee_arrondissement || ''); if (!/^\d{5}$/.test(c)) return null;
  var n = +c.slice(-2); if (n > 20) n -= 80; if (!(n >= 1 && n <= 20)) return null;
  return (n === 1 ? '1ᵉʳ' : n + 'ᵉ') + ' arrondissement';
}
function lire(e) {
  var V = {}, B = {}, R = {};
  (e.reponses || []).forEach(function (r) {
    R[r.id] = r;
    (r.blocs || []).forEach(function (b) { B[b.id] = b; (b.valeurs || []).forEach(function (v) { if (!(v.id in V)) V[v.id] = v; }); });
  });
  var rep = {}; ((e.reperes || {}).indicateurs || []).forEach(function (x) { rep[x.cle] = x; });
  var src = {}; (e.sources || []).forEach(function (s) { src[s.id] = s; });
  var z = {}; ['5', '10', '15'].forEach(function (k) { z[k] = ((e.zones || {})[k] || {}).chiffres || {}; });
  return { e: e, V: V, B: B, R: R, rep: rep, src: src, z: z, m: e.meta || {}, zk: '10', arr: arrondissement(e.meta) };
}
function val(L, id) { var v = L.V[id]; return v && nombre(v.valeur) ? v.valeur : null; }
function vz(L, id, k) { var v = L.V[id]; var p = v && v.par_zone; var x = p ? p[k] : null; return nombre(x) ? x : null; }
function vr(L, id, k) { var v = L.V[id]; var p = v && v.par_rayon; var x = p ? p[k] : null; return nombre(x) ? x : null; }
/* Date de la page 1 : UNE règle, ici. Le dossier porte la plus récente des dates qu'il cite (calcul de l'étude, version des données, dates des sources : « consulté le », « fichier du », « en vigueur au »),
   pour qu'aucune date citée ne soit postérieure à celle de la couverture (30/11, 2e tour : couverture au 28 novembre, sources au 1er décembre). */
function dateISO(j) { var m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(j || ''); return m ? m[3] + m[2] + m[1] : null; }
function dateDossier(L) {
  var c = [L.m.date_calcul_etude, L.m.date_donnees_enrichies];
  Object.keys(L.src || {}).forEach(function (i) { var x = L.src[i] || {}; (String(x.millesime || '') + ' ' + String(x.nom || '')).replace(/\d{2}\/\d{2}\/\d{4}/g, function (d) { c.push(d); }); });
  var best = null; c.forEach(function (d) { var k = dateISO(d); if (k && (!best || k > dateISO(best))) best = d; });
  return best;
}
function dateEtude(L) { var d = dateDossier(L), m = /^(\d{2})\/(\d{2})\/(\d{4})/.exec(d || ''); return m ? (+m[1]) + (m[1] === '01' ? 'er' : '') + ' ' + MOIS[+m[2] - 1] + ' ' + m[3] : (L.m.date_calcul_etude || ''); }
/* le lieu des valeurs de niveau commune : « dans le 3ᵉ arrondissement » ou « à Troyes » ; Lieu = « Le 3ᵉ arrondissement » / « La commune » en tête de phrase */
function ici(L) { return L.arr ? 'dans le ' + L.arr : aCommune(L.m.commune); }
function duLieu(L) { return L.arr ? 'du ' + L.arr : deCommune(L.m.commune); }
function nomLieu(L) { return L.arr ? 'Le ' + L.arr : 'La commune'; }
function dansLieu(L) { return L.arr ? 'dans le ' + L.arr : 'dans la commune'; }
/* Noms et adresses du fichier public écrits sans accents ni apostrophes (« Maison de Sante V9 », « rue d Auxonne ») : UNE seule fonction, prudente, appliquée à TOUT nom officiel affiché
   (pharmacies, communes, EHPAD, écoles, maisons de santé, adresses). Règle (30/11, 2e tour) :
   (1) « d » ou « l » isolés devant une voyelle ou un h → « d’ » / « l’ », SAUF si le mot précédent est une initiale seule (« J L Albert » reste intact) ; dans un nom TOUT en capitales
       l'article reste en capitale (« DU VAL D’AURON ») ; (2) une courte liste de mots ENTIERS qui ne sont jamais un nom de famille ; « Foret » et « Pole » n'en font PAS partie
       (« Pharmacie Foret », « Pole » peuvent être des noms de famille) ; (3) un mot de la liste répété deux fois de suite (« Santé Sante ») ne s'écrit qu'une fois : le fichier public double parfois le mot ;
       (4) toute apostrophe droite devient l'apostrophe courbe du dossier. « Rue de la Sante » devient « Rue de la Santé » (nom réel de la rue, Paris 13ᵉ et 14ᵉ).
   N'est PAS appliquée à un texte libre (une adresse web « sante.gouv.fr » resterait intacte). */
var MOTS_OFFICIELS = { sante: 'santé', medical: 'médical', medicale: 'médicale', hopital: 'hôpital', residence: 'résidence', etablissement: 'établissement', general: 'général', generale: 'générale',
  republique: 'république', specialise: 'spécialisé', specialisee: 'spécialisée', ecole: 'école', eglise: 'église', hotel: 'hôtel', creche: 'crèche', departement: 'département', geriatrie: 'gériatrie' };
function officiel(s) {
  var t = String(s == null ? '' : s).replace(/'/g, '’'), capitales = !/[a-zà-ÿ]/.test(t);
  t = t.replace(/(^|[\s(\/])([dDlL]) (?=[AEIOUYHaeiouyhÀÂÉÈÊËÎÏÔÙÛÜàâéèêëîïôùûü])/g, function (m, av, l, off, tout) {
    if (/(^|[\s.])[A-Za-zÀ-ÿ]\.?\s$/.test(tout.slice(0, off + av.length))) return m;      // « J L Albert » : le L est une initiale
    return av + (av === '' || capitales ? l : l.toLowerCase()) + '’';
  });
  t = t.replace(/(^|[^A-Za-zÀ-ÿ.\-])(sante|medicale?|hopital|residence|etablissement|generale?|republique|specialisee?|ecole|eglise|hotel|creche|departement|geriatrie)(?![A-Za-zÀ-ÿ]|\.[a-z])/gi, function (_, av, m) {
    var r = MOTS_OFFICIELS[m.toLowerCase()];
    return av + (m === m.toUpperCase() && m.length > 1 ? r.toUpperCase() : m.charAt(0) === m.charAt(0).toUpperCase() ? r.charAt(0).toUpperCase() + r.slice(1) : r);
  });
  return t.replace(/(^|[^A-Za-zÀ-ÿ])(santé|médicale?|hôpital|résidence|établissement|générale?|république|spécialisée?|école|église|hôtel|crèche|département|gériatrie)\s+\2(?![A-Za-zÀ-ÿ])/gi, '$1$2');
}
function nomPharmacie(L) { var brut = String(L.m.nom || 'Pharmacie').replace(/\s+/g, ' '), n = brut.replace(/\bForet\b/g, 'Forêt').replace(/\bEglise\b/g, 'Église'); return /[À-ÿ]/.test(brut) ? n : officiel(n); }      // jamais sur un nom déjà accentué
function nomVoisine(p) {
  var n = String(p.nom || '').replace(/\s+/g, ' ').trim().toLowerCase().replace(/(^|[\s'’(-])([a-zà-ÿ])/g, function (_, a, b) { return a + b.toUpperCase(); });
  return officiel(n.replace(/\b(De|Du|Des|La|Le|Les|Et|Sur|En)\b/g, function (x) { return x.toLowerCase(); }).replace(/^./, function (c) { return c.toUpperCase(); }));
}
function commune(c) { return officiel(cap(String(c || '').toLowerCase().replace(/(^|[\s'’-])([a-zà-ÿ])/g, function (_, a, b) { return a + b.toUpperCase(); }).replace(/\b(De|Du|Des|La|Le|Les|Sur|En|Lès|Les)\b(?!$)/g, function (x, y, i) { return i === 0 ? x : x.toLowerCase(); })).replace(/\bForet\b/g, 'Forêt')); }      // Foret : toujours Forêt dans un nom de commune

/* un bloc de contenu : toujours un objet {t:...}. Les textes sont des chaînes SIMPLES (le rendu les échappe). */
function note(t) { return { t: 'note', texte: t }; }
function cols(items) { return { t: 'cols', items: items }; }
function bande(a, b) { return { t: 'bande', a: a, b: b }; }
function grand(fig, s) { return { t: 'grand', fig: fig, s: s }; }
function para(t) { return { t: 'para', texte: t }; }
function reg(g, t) { return { t: 'reg', gras: g, texte: t }; }

function page(id, chapitre, titre, contenus, extra) {
  var p = { id: id, chapitre: chapitre, titre: titre, contenus: contenus.filter(Boolean) };
  if (extra) Object.keys(extra).forEach(function (k) { p[k] = extra[k]; });
  return p;
}
/* Un titre n'est JAMAIS coupé (ni par « … », ni à une virgule) : s'il est trop long, c'est la phrase calculée qui est trop longue et qu'il faut raccourcir à la source. */
function titreOk(t) { return String(t); }
/* Effectif minimal (un seul endroit) : en dessous, une zone ne s'imprime ni en pourcentages ni en « pour 10 000 ». */
var EFFECTIF_MIN = 100;
/* Pourcentage « plus que chez N % » : UNE seule règle, celle des phrases du fabricant (reperes_nationaux.py : min(99, round(x)), arrondi python = demi vers le pair) ;
   jamais 100 % (plafond 99) ni 0 % (plancher 1). Avant : on tronquait, d'où « 79 % » ici et « 80 % » dans la phrase du fabricant. */
function cp(x) { var r = Math.round(x); if (Math.abs(x - Math.trunc(x)) === 0.5) r = 2 * Math.round(x / 2); return Math.min(99, Math.max(1, r)); }
/* Montant en euros : sous 1 M€ on écrit en milliers, au-dessus un chiffre significatif de plus que l'entier (1,5 million, 12 millions). */
function montant(millions) {
  if (!nombre(millions) || millions <= 0) return null;
  if (millions < 1) { var k = millions * 1000, g = k >= 100 ? 10 : 1, r = Math.round(k / g) * g; if (r >= 1000) return '1 million d’euros'; return n0(r * 1000) + NB + 'euros'; }
  var m = millions < 10 ? Math.round(millions * 10) / 10 : Math.round(millions);
  var txt = (m === Math.floor(m) ? n0(m) : n1(m));
  return txt + NB + (m < 2 ? 'million' : 'millions') + ' d’euros';
}
/* Pourcentages d'un même ensemble : somme exacte (plus grand reste), « moins de 1 % » pour un effectif non nul arrondi à zéro. */
function arrondiSomme(vals) {
  var tot = vals.reduce(function (s, x) { return s + (x || 0); }, 0), fl = vals.map(function (x) { return Math.floor(x || 0); });
  var cible = Math.round(tot), reste = cible - fl.reduce(function (s, x) { return s + x; }, 0);
  var ordre = vals.map(function (x, i) { return [i, (x || 0) - fl[i]]; }).sort(function (a, b) { return b[1] - a[1]; });
  for (var k = 0; k < ordre.length && reste > 0; k++, reste--) fl[ordre[k][0]]++;
  return fl;
}
function pcFin(x, arrondi) { return x > 0 && arrondi === 0 ? 'moins de 1' + NB + '%' : n0(arrondi) + NB + '%'; }
// 03/12 (choix de Will) : le gain si une voisine fermait se lit en habitants EN PLUS de la zone actuelle, « +111 % », pas « 111 % »
function pcGain(x) { var r = Math.round(x); return x > 0 && r === 0 ? 'moins de +1' + NB + '%' : '+' + n0(r) + NB + '%'; }
function lc(s) { s = String(s || ''); return s.charAt(0).toLowerCase() + s.slice(1); }

/* ================================================================ pages ================================================================ */
var CH = { pied: 'À pied', patients: 'Vos patients', place: 'Votre place', transfert: 'Transfert', outils: 'Vos outils', agir: 'Pour agir' };
var TOPICS = { ages: 'Âges des habitants', evolution: 'Évolution, projection 2028', marche: 'Marché du médicament', revenus: 'Revenus, ménages pauvres', ete: 'L’été',
  seuls: '80 ans et plus, seuls', emplois: 'Emplois et entrants', gammes: 'Gammes qui ressortent', grille: 'Grille des rayons', regles8: 'Gammes sans signal particulier',
  rayons: 'Dépense nationale par rayon', naturelle: 'Zone naturelle et rang', fermeture: 'Si une pharmacie fermait', carte: 'Carte des pharmacies', tableau: 'Tableau des voisines',
  pied: 'Votre emplacement à pied', prescripteurs: 'Prescripteurs, maisons de santé', generalistes: 'Généralistes, accès, zonage', reperes: 'Repères nationaux',
  quorum: 'Quorum légal', regles: 'Règles de transfert', mal_desservies: 'Accès aux pharmacies alentour', regroupement: 'Regrouper deux pharmacies',
  robot: 'Votre profil face au robot', roi: 'Ce qu’une machine apporte', pda1: 'EHPAD autour de vous', pda2: 'Préparation des doses', locaux: 'Locaux et confidentialité',
  agencement: 'Résultat et endettement', plan: 'Plan d’actions à cocher', sources: 'Sources', nsp: 'Ce qu’on ne sait pas', fin: 'Ce que les chiffres ne disent pas' };

/* « Plus on s'approche / s'éloigne de vous, plus … » : testé sur les TROIS zones (5, 10, 15 min) ayant assez d'habitants, jamais sur deux bornes.
   Rend { phrase, vals } ; phrase neutre et vraie si la suite n'est pas strictement monotone. */
function sensAge(L, cle, libre) {
  var vals = {}, ks = [];
  ['5', '10', '15'].forEach(function (k) { var c = L.z[k]; if (nombre(c[cle]) && nombre(c.habitants) && c.habitants >= EFFECTIF_MIN) { vals[k] = c[cle]; ks.push(k); } });
  if (ks.length < 2) return { phrase: '', vals: vals };
  var croit = true, decroit = true;
  for (var i = 1; i < ks.length; i++) { if (!(vals[ks[i]] > vals[ks[i - 1]])) croit = false; if (!(vals[ks[i]] < vals[ks[i - 1]])) decroit = false; }
  var liste = ks.map(function (k) { return pc(vals[k]) + ' à ' + k + NB + 'minutes'; }).join(', ').replace(/, ([^,]*)$/, ' et $1');
  if (decroit) return { phrase: 'Plus on s’approche de vous, plus ' + (libre || 'la population est âgée') + '. ' + cap(liste) + '.', vals: vals };
  if (croit) return { phrase: 'Plus on s’éloigne de vous, plus ' + (libre || 'la population est âgée') + '. ' + cap(liste) + '.', vals: vals };
  return { phrase: 'La part ne varie pas régulièrement avec la distance : ' + liste + '.', vals: vals };
}
/* Effectif minimal : une zone sous EFFECTIF_MIN habitants ne s'imprime pas en pourcentages ; on passe à la zone suivante qui a assez d'habitants, en le disant (L.repli), sinon les pages de zone sont omises. */
function zoneAssezPeuplee(L) {
  var h = function (k) { return nombre(L.z[k].habitants) ? L.z[k].habitants : 0; }, ordre = ['5', '10', '15'], i = ordre.indexOf(L.zk);
  if (h(L.zk) >= EFFECTIF_MIN) return;
  var de = L.zk, n = h(de);
  for (var j = i + 1; j < ordre.length; j++) if (h(ordre[j]) >= EFFECTIF_MIN) { L.zk = ordre[j]; L.repli = { de: de, n: n, omis: false }; return; }
  L.repli = { de: de, n: n, omis: true };
}
function repliTexte(L) { var n = L.repli.n; return 'La zone de ' + L.repli.de + NB + 'minutes compte ' + (n === 0 ? 'aucun habitant' : n0(n) + ' ' + pl(n, 'habitant', 'habitants')) + ' : les chiffres de cette page portent sur la zone de ' + L.zk + NB + 'minutes.'; }

/* -------- Vos patients -------- */
function pAges(L) {
  var zk = L.zk, z = L.z[zk]; if (!nombre(z.habitants) || z.habitants < EFFECTIF_MIN || !nombre(z.part_65_plus)) return null;
  var p65 = z.part_65_plus, p80 = nombre(z.part_80_plus) ? z.part_80_plus : null, p17 = nombre(z.part_0_17) ? z.part_0_17 : null;
  var dix = Math.round(p65 / 10);
  var titre = dix >= 1 && dix <= 9 && Math.abs(p65 - dix * 10) <= 1.5 ? cap(mot(dix)) + ' ' + pl(dix, 'habitant', 'habitants') + ' sur dix ' + (dix === 1 ? 'a' : 'ont') + ' 65 ans ou plus.'
    : pc(p65) + ' des habitants ont 65 ans ou plus.';
  var segs = [];
  if (p17 != null && p80 != null) {
    segs = [{ label: '0-17 ans', v: p17 }, { label: '18-64 ans', v: Math.max(0, 100 - p17 - p65) }, { label: '65-79 ans', v: Math.max(0, p65 - p80) }, { label: '80 et +', v: p80 }];
  } else segs = [{ label: 'moins de 65 ans', v: 100 - p65 }, { label: '65 ans et plus', v: p65 }];
  segs.forEach(function (s) { s.txt = pc(s.v); });
  var items = [];
  var sens = sensAge(L, 'part_65_plus');
  items.push({ fig: pc(p65), s: '65 ans et plus à ' + zk + NB + 'minutes.', p: sens.phrase || ('Part des habitants de la zone de ' + zk + NB + 'minutes.') });
  var c5 = sens.vals && sens.vals['5'] != null && zk !== '5' ? sens.vals['5'] : null;
  if (p80 != null) { var env = z.habitants * p80 / 100, pas = env >= 200 ? 10 : 5; items.push({ fig: pc(p80), s: '80 ans et plus.', p: 'Environ ' + n0(Math.round(env / pas) * pas) + ' personnes.' }); }
  if (p17 != null) items.push({ fig: pc(p17), s: 'moins de 18 ans.', p: p17 > 0 ? 'Environ un habitant sur ' + n0(Math.round(100 / p17)) + ' a moins de 18 ans.' : 'Aucun enfant compté dans cette zone.' });
  var cent = L.rep.part_65_10 && nombre(L.rep.part_65_10.centile_national) ? L.rep.part_65_10.centile_national : null;
  if (zk === '10' && cent != null && items.length) items[0].p += ' ' + (cent >= 50 ? 'À 10' + NB + 'minutes : plus que chez ' + n0(cp(cent)) + NB + '% des pharmacies étudiées en France.' : 'À 10' + NB + 'minutes : moins que chez ' + n0(cp(100 - cent)) + NB + '% des pharmacies étudiées en France.');
  return page('ages', CH.patients, titreOk(titre), [{ t: 'barre', titre: n0(z.habitants) + NB + 'habitants à moins de ' + zk + NB + 'minutes en voiture' + (echellePied(L, zk) ? ' (' + echellePied(L, zk) + ').' : '.'), segments: segs }, cols(items),
    note((L.repli ? repliTexte(L) + ' ' : '') + 'INSEE, Filosofi : âges 2021 des carrés de 200 m, habitants recalés sur la population 2023 ; temps de trajet IGN. Habitants à l’année : les vacanciers n’y sont pas.')],
    { donnees: [p65, p80, p17, c5, z.habitants, cent != null ? cp(cent) : null, cent != null ? cp(100 - cent) : null] });
}

/* Évolution : chaque chiffre avec SON périmètre. La zone (carrés de 200 m, projection) et la commune (recensement) ne se mélangent jamais sur une courbe. */
function communeEvolution(L) {
  var a = val(L, 'q_pop15'), b = val(L, 'q_pop23'), nom = L.m.commune, z = L.z['10'];
  if (!(nombre(a) && nombre(b)) && (z.communes || []).length === 1 && nombre(z.pop_2015) && nombre(z.pop_2023)) { a = z.pop_2015; b = z.pop_2023; nom = z.communes[0]; }
  if (!(nombre(a) && nombre(b)) || a <= 0 || !nom) return null;
  return { a: a, b: b, evo: (b / a - 1) * 100, nom: nom };
}
function pEvolution(L) {
  var P = L.e.projection_2028, z = L.z[L.zk], K = communeEvolution(L);
  var cal = P.statut === 'calculee' && P.habitants_2028 && nombre(P.habitants_2028.centrale) && L.zk === '10' && !L.repli;
  var titre, contenus = [], donnees = [];
  if (cal) {
    var h = P.habitants_2028, depart = P.depart;
    var sens = h.bas > depart ? 'devrait gagner des habitants' : h.haut < depart ? 'devrait perdre des habitants' : 'devrait peu changer';
    titre = 'La zone de 10 minutes ' + sens + ' d’ici 2028.';
    var phr = (P.phrases || []).map(texte);
    contenus.push({ t: 'courbe', depart: { annee: P.depart_annee_base || 2023, v: depart }, h2015: null, proj: { annee: 2028, centre: h.centrale, bas: h.bas, haut: h.haut },
      libelles: ['de ' + n0(h.bas) + ' à ' + n0(h.haut)] });
    var appui = [];
    var e0 = P.evolution && nombre(P.evolution.centrale_pct) ? P.evolution.centrale_pct : null, eb = P.evolution && P.evolution.bas_pct, eh = P.evolution && P.evolution.haut_pct;
    if (e0 != null) appui.push({ fig: taux(e0), s: 'zone de 10' + NB + 'minutes, de 2023 à 2028 (projection), fourchette de ' + taux(eb) + ' à ' + taux(eh) + '.' });
    if (K) appui.push({ fig: taux(K.evo), s: 'commune ' + deCommune(K.nom) + ' (commune entière), de 2015 à 2023 : ' + n0(K.a) + ' puis ' + n0(K.b) + ' habitants.' });
    contenus.push({ t: 'deux', items: appui });
    contenus.push(note('Courbe : une seule source, la zone de 10 minutes (carrés de 200 m, INSEE ; parties de plusieurs communes). Le chiffre de commune vient du recensement et ne se lit pas sur la courbe. ' + (phr[0] || '') + ' ' + (phr[1] || '') + ' L’échelle de la courbe ne part pas de zéro.'));
    donnees = [depart, h.centrale, h.bas, h.haut, K && K.a, K && K.b, K && K.evo, e0];
  } else {
    var raison = L.repli ? 'La zone de 10' + NB + 'minutes compte trop peu d’habitants pour une projection.' : P.raison ? texte(P.raison) : 'La projection n’a pas été calculée pour cette zone.';
    titre = 'Pas de projection des habitants en 2028 pour votre zone.';
    contenus.push(para(raison));
    if (K) contenus.push(cols([{ fig: n0(K.a), s: 'habitants en 2015 dans la commune ' + deCommune(K.nom) + '.', p: 'Recensement, commune entière.' }, { fig: n0(K.b), s: 'habitants en 2023 dans la même commune.', p: 'Population de référence de l’étude.' }, { fig: taux(K.evo), s: 'pour la commune, de 2015 à 2023.', p: 'Évolution observée, pas une prévision.' }]));
    contenus.push(note('Une projection n’est donnée que lorsqu’elle a été testée sur le passé pour des zones de cette taille. « Non calculée » ne veut pas dire « sans évolution ».'));
    donnees = [K && K.a, K && K.b, K && K.evo];
  }
  if (!cal && !K && !P.raison && !L.repli) return null;
  var extra = { donnees: donnees };
  if (!cal && !K) extra.limite = { t: 'Évolution des habitants d’ici 2028', x: texte(raison) + (/ne donnons pas de projection\.?\s*$/i.test(texte(raison)) ? '' : ' Nous ne donnons pas de projection.') };      // la page ne dirait que « non connu » : voir limiteSeule
  return page('evolution', CH.patients, titreOk(titre), contenus, extra);
}

function pMarche(L) {
  var M = L.e.marche_en_euros; if (!M || M.statut !== 'calcule' || !M.chiffres || !nombre(M.chiffres.millions_euros_medicaments_2_chiffres)) return null;
  if (!(M.chiffres.habitants_pris_en_compte >= EFFECTIF_MIN)) return null;      // marché calculé sur trop peu d'habitants : aucun sens
  var c = M.chiffres, ec = c.ecart_a_la_moyenne_france_pct;
  // Arbitrage n° 2 (29/11) : le marché en euros est un repère de SECOND plan, jamais un grand titre (« marge d'erreur non mesurable ») :
  // titre neutre écrit par le fabricant pour ce bloc (M.titre), l'écart à la moyenne reste dans la phrase.
  var titre = texte(M.titre || '') || 'Un repère sur la dépense de vos habitants en médicaments remboursables';
  if (!/[.!?]$/.test(titre)) titre += '.';
  var items = [{ fig: eur(c.euros_par_habitant_medicaments), s: 'par habitant et par an, en médicaments remboursables.', p: 'Dépense nationale moyenne appliquée aux âges de votre zone.' },
    { fig: eur(c.euros_par_habitant_france), s: 'par habitant en France.', p: 'Moyenne de toutes les tranches d’âge.' }];
  return page('marche', CH.patients, titreOk(titre), [cols(items),
    bande('Ordre de grandeur : environ ' + (montant(c.millions_euros_medicaments_2_chiffres) || 'moins de 1' + NB + 'millier d’euros') + ' par an',
      'C’est le marché des ' + n0(c.habitants_pris_en_compte) + NB + 'habitants à moins de ' + c.minutes + NB + 'minutes, toutes pharmacies confondues. Ce n’est pas votre chiffre d’affaires.'),
    para(texte(M.phrase)), note(texte(M.perimetre) + ' ' + texte(M.mention) + ' ' + (M.limites || []).slice(0, 2).map(texte).join(' '))],
    { donnees: [c.euros_par_habitant_medicaments, c.euros_par_habitant_france, c.millions_euros_medicaments_2_chiffres, c.habitants_pris_en_compte, ec] });
}

function pRevenus(L) {
  var ks = ['5', '10', '15'].filter(function (k) { return vz(L, 'menages_pauvres', k) != null && L.z[k].habitants >= EFFECTIF_MIN; });
  if (!ks.length) return null;
  var pa = ks.map(function (k) { return vz(L, 'menages_pauvres', k); }), kt = ks.indexOf(L.zk) >= 0 ? L.zk : ks[0], xt = vz(L, 'menages_pauvres', kt);
  /* « plus d'un ménage sur N » n'est écrit que si x > 100/N (N = plus petit entier > 100/x, entre 3 et 10) ; sous 10 % : « moins d'un sur dix » */
  var nn_ = Math.floor(100 / xt) + 1, titre = xt < 10 ? 'À ' + kt + NB + 'minutes, moins d’un ménage sur dix est sous le seuil de pauvreté.' : 'À ' + kt + NB + 'minutes, plus d’un ménage sur ' + mot(Math.max(3, Math.min(10, nn_))) + ' est sous le seuil de pauvreté.';
  var items = ks.map(function (k) { var nv = vz(L, 'niveau_de_vie', k); return { fig: pc(vz(L, 'menages_pauvres', k)), s: 'des ménages sous le seuil de pauvreté, à ' + k + NB + 'minutes.', p: nv != null ? 'Niveau de vie moyen : ' + eur(nv) + ' par personne et par an.' : 'Niveau de vie : absent de nos données.' }; });
  var g = L.V.g_dermo, bdl = null;
  if (g && nombre(g.valeur) && nombre(g.centile_national)) bdl = bande('Chez vos habitants les plus proches : ' + pc(g.valeur) + ' de ménages pauvres', 'Moins que pour ' + n0(cp(100 - g.centile_national)) + NB + '% des officines de métropole. Ce sont les habitants dont vous êtes la pharmacie la plus proche, à vol d’oiseau.');
  if (g && nombre(g.valeur) && nombre(g.centile_national) && g.centile_national >= 50) bdl = bande('Chez vos habitants les plus proches : ' + pc(g.valeur) + ' de ménages pauvres', 'Plus que pour ' + n0(cp(g.centile_national)) + NB + '% des officines de métropole. Ce sont les habitants dont vous êtes la pharmacie la plus proche, à vol d’oiseau.');
  return page('revenus', CH.patients, titreOk(titre), [cols(items), bdl,
    note('INSEE, Filosofi : carrés de 200 m, revenus 2021, habitants recalés sur la population 2023. Le niveau de vie est une moyenne : elle ne dit rien des écarts à l’intérieur de la zone.')],
    { donnees: pa.concat([g && g.valeur]) });
}

function pEte(L) {
  var sec = val(L, 'residences_secondaires'), part = val(L, 'part_secondaires'); if (sec == null || part == null) return null;
  var g = L.V.g_saison, lits = g && nombre(g.valeur) ? g.valeur : null;
  var hot = val(L, 'hotels_chambres'), camp = val(L, 'campings_emplacements'), autre = val(L, 'autres_lits');
  var com = L.arr ? 'le ' + L.arr : L.m.commune;
  var titre, hero;
  if (lits != null && lits >= 100) { titre = 'Sur le papier, ' + (lits >= 200 ? 'plus de ' + mot(Math.floor(lits / 100)) + ' lits' : 'plus d’un lit') + ' de vacances par habitant.'; if (lits < 200) titre = 'Sur le papier, plus d’un lit de vacances par habitant.'; hero = grand(n0(lits), 'lits de vacances pour 100 habitants' + (5 * sec / (5 * sec + 2 * (hot || 0) + 3 * (camp || 0) + (autre || 0)) > .9 ? ', dont plus de neuf sur dix en résidence secondaire.' : '.')); }
  else if (lits != null) { titre = nomLieu(L) + ' compte ' + n0(lits) + NB + 'lits de vacances pour 100 habitants.'; hero = grand(n0(lits), 'lits de vacances pour 100 habitants.'); }
  else { titre = pc(part) + ' des logements sont des résidences secondaires.'; hero = grand(pc(part), 'des logements sont des résidences secondaires.'); }
  var items = [{ fig: n0(sec), s: pl(sec, 'résidence secondaire.', 'résidences secondaires.'), p: pc(part) + ' de tous les logements.' }];
  if (hot != null) items.push({ fig: n0(hot), s: pl(hot, 'chambre d’hôtel.', 'chambres d’hôtel.'), p: autre != null ? 'Et ' + n0(autre) + ' ' + pl(autre, 'lit', 'lits') + ' dans d’autres hébergements.' : cap(dansLieu(L)) + '.' });
  if (camp != null) items.push({ fig: n0(camp), s: pl(camp, 'emplacement de camping.', 'emplacements de camping.'), p: cap(L.arr ? 'dans le ' + L.arr : 'sur la commune') + '.' });
  return page('ete', CH.patients, titreOk(titre), [hero, cols(items.slice(0, 3)),
    note('INSEE : logements 2023 ; hôtels, campings et autres hébergements au 01/01/2026. Lits comptés par convention : 5 par résidence secondaire, 2 par chambre d’hôtel, 3 par emplacement de camping, plus les autres lits. Ce n’est pas le nombre de personnes réellement présentes. Périmètre : ' + (L.arr ? com : 'la commune de ' + com) + '.')],
    { donnees: [lits, part, sec, hot, camp, autre] });
}

function pSeuls(L) {
  var s = val(L, 'part_80_seuls'), n = val(L, 'menages_80_seuls'), t = val(L, 'menages_80'); if (s == null || n == null || t == null || t < 1) return null;
  var petit = t < 30;     // petite base : on écrit les effectifs, pas un pourcentage
  var titre = petit ? (n === t ? 'Les ' + mot(t) + ' ménages de 80 ans et plus vivent seuls.' : cap(mot(n)) + ' des ' + mot(t) + ' ménages de 80 ans et plus ' + pl(n, 'vit seul', 'vivent seuls') + '.')
    : s > 50 ? 'Plus d’un ménage de 80 ans et plus sur deux vit seul.' : s >= 48 ? 'Environ un ménage de 80 ans et plus sur deux vit seul.' : s >= 38 ? 'Environ deux ménages de 80 ans et plus sur cinq vivent seuls.' : s >= 25 ? 'Plus d’un ménage de 80 ans et plus sur quatre vit seul.' : pc(s) + ' des ménages de 80 ans et plus vivent seuls.';
  var items = [{ fig: n0(n), s: 'ménages de 80 ans et plus vivent seuls.', p: cap(dansLieu(L)) + ', en 2023.' }, { fig: n0(t), s: 'ménages de 80 ans et plus en tout.', p: cap(dansLieu(L)) + ', en 2023.' }];
  var a5 = null, a15 = null, sn = sensAge(L, 'part_80_plus', 'leur part est forte');
  if (sn.phrase && sn.vals['5'] != null && sn.vals['15'] != null) { a5 = sn.vals['5']; a15 = sn.vals['15']; items.push({ fig: pc(a5), s: 'de 80 ans et plus à 5' + NB + 'minutes.', p: sn.phrase }); }
  return page('seuls', CH.patients, titreOk(titre), [petit ? grand(n0(n) + NB + 'sur' + NB + n0(t), 'ménages de 80 ans et plus vivent seuls ' + ici(L) + ' : un petit effectif, à lire avec prudence.') : grand(pc(s), 'des ménages de 80 ans et plus vivent seuls ' + ici(L) + '.'), cols(items),
    reg('Livraison à domicile.', 'La loi encadre la livraison de médicaments à domicile : la pharmacie doit remplir les conditions de l’article R. 5125-50 du code de la santé publique. Elle ne se confond pas avec un portage organisé avec des aidants.'),
    note('INSEE, recensement 2023 (ménages) ; Filosofi (âges à 5 et 15 minutes). Les ménages sont ceux ' + (L.arr ? 'du ' + L.arr : 'de la commune entière') + ', pas de la zone de 5, 10 ou 15 minutes.')],
    { donnees: [s, n, t, a5, a15] });
}

/* La fraction écrite doit être celle de la donnée (à 2 points près) ; sinon « N emplois sur dix » ; jamais « deux sur trois » écrit en dur. */
function titreEmplois(r) {
  var F = [[1 / 4, 'Environ un emploi sur quatre est tenu'], [1 / 3, 'Environ un emploi sur trois est tenu'], [1 / 2, 'Environ un emploi sur deux est tenu'], [2 / 3, 'Environ deux emplois sur trois sont tenus'], [3 / 4, 'Environ trois emplois sur quatre sont tenus']], i, d = null;
  for (i = 0; i < F.length; i++) if (Math.abs(r - F[i][0]) <= 0.02) d = F[i][1];
  if (d) return d + ' par des personnes d’ailleurs.';
  if (r >= .5 && r < .6) return 'Plus de la moitié des emplois sont tenus par des personnes d’ailleurs.';
  if (r >= .9) return 'Presque tous les emplois sont tenus par des personnes d’ailleurs.';
  if (r < .1) return 'Peu d’emplois sont tenus par des personnes d’ailleurs.';
  var k = Math.round(r * 10);
  return 'Environ ' + mot(k) + ' ' + pl(k, 'emploi', 'emplois') + ' sur dix ' + (k === 1 ? 'est tenu' : 'sont tenus') + ' par des personnes d’ailleurs.';
}
function pEmplois(L) {
  var e = val(L, 'emplois'), a = val(L, 'actifs_sur_place'), en = val(L, 'entrants'); if (e == null || a == null || en == null || e < 1) return null;
  var r = en / e;
  var titre = en <= 0 ? nomLieu(L) + ' compte plus d’habitants actifs que d’emplois sur place.' : titreEmplois(r);
  var n17 = null, mm = /en 2017\s*:\s*(\d+)/.exec((L.V.emplois || {}).note || ''); if (mm) n17 = +mm[1];
  var qv = L.V.qpv_distance, aucun = !qv || qv.valeur == null;
  var items = [{ fig: n0(e), s: pl(e, 'emploi ' + dansLieu(L) + '.', 'emplois ' + dansLieu(L) + '.'), p: n17 ? 'Contre ' + n0(n17) + ' en 2017.' : (L.arr ? cap(L.arr) : 'Commune entière') + ', 2023.' },
    { fig: n0(a), s: 'habitants travaillent dans ' + (L.arr ? 'leur arrondissement' : 'leur commune') + '.', p: 'Ce sont des habitants ' + duLieu(L) + ' : ils ne s’ajoutent pas à sa population.' }];
  items.push(aucun ? { fig: 'Aucun', s: 'quartier prioritaire à moins d’1' + NB + 'km.', p: 'Aucun quartier de la politique de la ville près de la pharmacie (ANCT, 2024).' } : { fig: n0(qv.valeur) + NB + 'm', s: 'jusqu’au quartier prioritaire le plus proche.', p: 'Distance à vol d’oiseau (ANCT, 2024).' });
  return page('emplois', CH.patients, titreOk(titre), [grand(n0(Math.max(en, 0)), 'emplois ' + duLieu(L) + ' seraient occupés par des personnes qui n’y habitent pas (estimation).'), cols(items),
    note('INSEE, recensement 2023 : emplois moins habitants qui travaillent sur place, donnée ' + (L.arr ? 'du ' + L.arr : 'de la commune entière') + '. Elle ne dit pas où ces personnes passent ni où elles déjeunent.')],
    { donnees: [e, a, en, n17] });
}

var GAMME_LIB = { g_seniors: 'Seniors : mobilité, incontinence, confort', g_grand_age: 'Maintien à domicile : matériel médical, piluliers, livraison aux patients qui ne peuvent pas se déplacer',
  g_famille: 'Bébé et enfant : puériculture, laits infantiles, conseil pédiatrique', g_petits_prix: 'Premiers prix : ménages modestes', g_passage: 'Midi et passage : ouverture à midi, comptoir rapide',
  g_quartier_prioritaire: 'Quartier prioritaire : accès aux droits' };
var GAMMES_IDS = ['g_seniors', 'g_grand_age', 'g_dermo', 'g_saison', 'g_famille', 'g_petits_prix', 'g_passage', 'g_quartier_prioritaire'];
function metro(t) { return texte(t).replace(/officines de France/g, 'officines de métropole'); }
function gAvecValeur(g) { return nombre(g.valeur) || (typeof g.valeur === 'string' && !!g.valeur); }
function gammes(L) { return GAMMES_IDS.map(function (i) { return L.V[i]; }).filter(function (g) { return g && typeof g.declenche === 'boolean'; }); }
function gLigne(g) {
  var nom = (GAMME_LIB[g.id] || g.libelle || '').split(' : '), v = g.valeur, fig;
  if (nombre(v)) fig = g.id === 'g_quartier_prioritaire' ? n0(v) + NB + 'm' : g.id === 'g_saison' ? n0(v) : g.id === 'g_passage' ? n1(v) : g.unite === '%' ? pc(v) : n1(v); else if (typeof v === 'string' && v) fig = v.replace(/^plus d'1 km$/, '> 1' + NB + 'km'); else fig = '–';
  var unite = g.id === 'g_passage' ? 'emplois pour 100 actifs' : g.id === 'g_saison' ? 'lits pour 100 habitants' : '';
  var abs = !nombre(v) && !(typeof v === 'string' && v);
  return { fig: fig, unite: unite, nom: nom[0], reste: nom.slice(1).join(' : '), pl: abs ? 'Pas de repère chiffré : ' + lc(texte(g.raison || 'valeur absente pour cette pharmacie')) + '.' : metro(g.note || ''), abs: abs };
}
function pGammes(L) {
  var d = gammes(L).filter(function (g) { return g.declenche; }); if (!d.length) return null;
  var regle = L.R.patientele && L.R.patientele.verdict && L.R.patientele.verdict.regle ? metro(L.R.patientele.verdict.regle) : '';
  return page('gammes', CH.patients, titreOk(cap(motF(d.length)) + ' ' + pl(d.length, 'gamme ressort', 'gammes ressortent') + ', ' + (d.length === 1 ? 'par un chiffre.' : 'chacune par un chiffre.')),
    [{ t: 'gammes', lignes: d.map(gLigne), compact: d.length > 4 }, note(regle + ' Zone naturelle : habitants dont vous êtes la pharmacie la plus proche. Centiles : pharmacies de métropole.')], { donnees: [d.length].concat(d.map(function (g) { return g.valeur; })) });
}
var RAYONS = ['Dermo-cosmétique et conseil', 'Hygiène, bucco-dentaire, capillaire', 'Bébé et enfant', 'Maintien à domicile et orthopédie', 'Nutrition et compléments', 'Santé naturelle (plantes, arômes)', 'Premiers soins et automédication', 'Solaire et saisonnier', 'Sport et récupération'];
var RAYON_REGLE = { 'Dermo-cosmétique et conseil': 'g_dermo', 'Bébé et enfant': 'g_famille', 'Maintien à domicile et orthopédie': 'g_grand_age', 'Solaire et saisonnier': 'g_saison' };
var GARDE_GAMMES = 'Ces règles disent seulement si votre zone présente un signal particulier. La vaccination, les génériques, le tiers payant et l’accueil concernent toute officine.';
function pGrille(L) {
  var G = gammes(L); if (G.length < 4) return null;
  var cases = RAYONS.map(function (n) { var g = RAYON_REGLE[n] && L.V[RAYON_REGLE[n]]; return { nom: n, etat: g && typeof g.declenche === 'boolean' && gAvecValeur(g) ? (g.declenche ? 'on' : 'gr') : 'pt' }; });
  [['Seniors : mobilité, confort', 'g_seniors'], ['Premiers prix (ménages modestes)', 'g_petits_prix'], ['Midi : emplois sur place', 'g_passage'], ['Quartier prioritaire', 'g_quartier_prioritaire']].forEach(function (x) {
    var g = L.V[x[1]]; if (g && typeof g.declenche === 'boolean') cases.push({ nom: x[0], etat: !gAvecValeur(g) ? 'pt' : g.declenche ? 'on' : 'gr' });
  });
  var on = cases.filter(function (c) { return c.etat === 'on'; }).length;
  var titre = 'Sur ' + cases.length + ' rayons et gammes, ' + (on === 0 ? 'aucun ne ressort.' : on === 1 ? 'un ressort.' : mot(on) + ' ressortent.');
  return page('grille', CH.patients, titreOk(titre), [{ t: 'grille', cases: cases, legende: ['ressort', 'comparé, pas de signal particulier', 'pas de repère chiffré'] },
    note('Aucune donnée publique ne dit vos ventes par rayon ni vos mètres de linéaire : la grille n’a que trois états, sans surface ni indice. Neuf rayons, plus quatre gammes qui ont une règle sans rayon propre. ' + GARDE_GAMMES)], { donnees: [cases.length, on] });
}
function pRegles8(L, numGammes) {
  var tous = gammes(L), n = tous.filter(function (g) { return !g.declenche; }); if (!n.length) return null;
  var comp = n.filter(gAvecValeur), absn = n.filter(function (g) { return !gAvecValeur(g); });
  var titre = !comp.length ? 'Pas de repère chiffré pour ' + mot(absn.length) + ' ' + pl(absn.length, 'gamme', 'gammes') + '.'
    : absn.length ? 'Pour ' + mot(comp.length) + ' ' + pl(comp.length, 'gamme', 'gammes') + ', pas de signal ; pour ' + mot(absn.length) + ', pas de repère chiffré.'
      : comp.length === tous.length ? 'Pour aucune des ' + mot(comp.length) + ' gammes la zone ne montre de signal.' : 'Pour ' + mot(comp.length) + ' ' + pl(comp.length, 'gamme', 'gammes') + ', la zone ne montre pas de signal particulier.';
  var ordre = comp.concat(absn);
  return page('regles8', CH.patients, titreOk(titre),
    [{ t: 'gammes', lignes: (function () { var dite = {}; return ordre.map(function (g) { var l = gLigne(g); if (n.length > 5) l.pl = l.pl.replace(/ Seuil de la règle.*$/, ''); if (n.length > 6) l.pl = l.abs ? l.pl : ''; if (l.abs && l.pl) { if (dite[l.pl]) l.pl = 'Même raison que ci-dessus.'; else dite[l.pl] = 1; } return l; }); })(), compact: n.length > 4 }, note('Une gamme n’est mise en avant que si son chiffre franchit le seuil de la règle' + (numGammes ? ' (voir page ' + numGammes + ')' : '') + '. ' + (absn.length ? 'Une gamme sans valeur n’est ni « comparée » ni « sans signal » : le chiffre n’a pas pu être calculé. ' : '') + GARDE_GAMMES)], { donnees: [comp.length, absn.length].concat(n.map(function (g) { return g.valeur; })), renvoi: 'gammes' });
}
function pRayons(L) {
  var E = L.e.evolution_rayons_nationale; if (!E || E.statut !== 'calcule' || !E.lignes || !E.lignes.length) return null;
  var l = E.lignes.filter(function (x) { return nombre(x.hausse_par_an_2019_2025_pct); }); if (!l.length) return null;
  var tri = l.slice().sort(function (a, b) { return b.hausse_par_an_2019_2025_pct - a.hausse_par_an_2019_2025_pct; });
  var top = tri[0], rep = (E.reperes || []).filter(function (x) { return nombre(x.hausse_par_an_2019_2025_pct); })[0];
  var nr = top.rayon.toLowerCase(), plur = /s$/.test(nr), titre = 'Au niveau national, ' + (plur ? 'les ' + nr + ' progressent' : 'le rayon ' + nr + ' progresse') + ' le plus vite.';
  if (titre.length > 76) titre = 'Au niveau national, la dépense monte inégalement selon les rayons.';
  return page('rayons', CH.patients, titreOk(titre), [{ t: 'rayons', lignes: tri.map(function (x) { return { nom: x.rayon, an: x.hausse_par_an_2019_2025_pct, m25: x.millions_euros_2025, h25: x.hausse_2025_sur_2024_pct }; }), repere: rep ? { nom: rep.rayon, an: rep.hausse_par_an_2019_2025_pct } : null },
    note('CHIFFRES NATIONAUX, tous points de vente confondus : ils ne parlent ni de votre zone ni de vos ventes. ' + texte(E.lecture) + ' ' + texte(E.revision_des_chiffres) + ' ' + texte(E.source))],
    { donnees: [top.hausse_par_an_2019_2025_pct], national: true });
}

/* -------- Votre place -------- */
function pNaturelle(L) {
  var n = val(L, 'zn_habitants'); if (n == null) return null;
  var rang = val(L, 'zn_rang'), sur = (L.V.zn_rang || {}).sur, c = val(L, 'zn_centile_hab'), z65 = val(L, 'zn_65'), c65 = val(L, 'zn_centile_65');
  var titre = n === 0 ? 'Aucun habitant ne vous a pour pharmacie la plus proche.' : n0(n) + ' ' + (c != null && c >= 50 ? pl(n, 'habitant vous a', 'habitants vous ont') : pl(n, 'habitant seulement vous a', 'habitants seulement vous ont')) + ' pour pharmacie la plus proche.';
  if (n >= 5000) titre = n0(n) + ' habitants vous ont pour pharmacie la plus proche.';
  var items = [];
  if (rang != null && sur && sur > 1) items.push({ fig: rang === 1 ? '1ʳᵉ' : n0(rang) + 'ᵉ', s: 'sur ' + n0(sur) + ' pharmacies à 15' + NB + 'minutes.', p: 'Classement par le nombre d’habitants dont chacune est la plus proche.' });
  if (z65 != null) items.push({ fig: pc(z65), s: '65 ans et plus dans cette zone.', p: c65 != null ? (c65 >= 50 ? 'Plus que pour ' + n0(cp(c65)) + NB + '% des officines de métropole.' : 'Moins que pour ' + n0(cp(100 - c65)) + NB + '% des officines de métropole.') : 'Part des 65 ans et plus dans la zone naturelle.' });
  if (c != null) items.push({ fig: pc0(cp(100 - c)), s: 'des officines étudiées en ont davantage.', p: 'Officines de métropole dont la zone naturelle compte plus d’habitants que la vôtre.' });
  var h15 = (L.z['15'] || {}).habitants, plusLoin = nombre(h15) && n > h15 ? para('Ce nombre dépasse celui de la zone de 15' + NB + 'minutes (' + n0(h15) + ' habitants) : la zone naturelle n’a pas de limite de distance. Elle compte aussi des habitants au-delà de la zone de 15' + NB + 'minutes en voiture' + (echellePied(L, '15') ? ' (' + echellePied(L, '15') + ')' : '') + ' dont votre pharmacie reste la plus proche à vol d’oiseau.') : null;      // 30/11 (restes n° 4) : zn_habitants = carrés rattachés à la pharmacie la plus proche, sans limite de distance (zone_naturelle.py)
  // 30/11 soir (contre-relecture) : « presque toutes » s'écrivait dès 75 % ; la part dite suit maintenant le centile (75, 90, 95)
  var plusAgeeQue = c65 >= 95 ? 'presque toutes les autres' : c65 >= 90 ? 'neuf officines sur dix' : 'trois officines sur quatre';
  var bdl = z65 != null && c65 != null && c65 >= 75 && n < 3000 ? bande(n0(n) + ' habitants, c’est peu', 'Mais ils sont ' + (c65 >= 90 ? 'très ' : '') + 'âgés : la zone naturelle est plus âgée que celle de ' + plusAgeeQue + '.') : null;
  return page('naturelle', CH.place, titreOk(titre), [cols(items), bdl, plusLoin, note('Zone naturelle : habitants dont vous êtes la pharmacie la plus proche, à vol d’oiseau (ni route, ni rivière), carrés INSEE lissés ; toutes les pharmacies de métropole sont prises en compte, sans limite de distance.' + (rang != null && sur && sur > 1 ? ' Le classement ne compare que les pharmacies de la zone de 15' + NB + 'minutes.' : ''))],
    { donnees: [n, rang, sur, z65, c, c65] });
}

function voisines(L) { return (L.e.pharmacies || []).filter(function (p) { return nombre(p.lat) && nombre(p.lon); }); }
function pFermeture(L) {
  var d = L.V.sief_detail && L.V.sief_detail.detail, n = val(L, 'zn_habitants');
  if (!n || !Array.isArray(d) || !d.length) return null;
  var raw = d.map(function (x) { return nombre(x.part_pct) ? x.part_pct : x.habitants / n * 100; }), arr = arrondiSomme(raw);
  var A = d.map(function (x, i) { return { nom: x.nom ? nomVoisine({ nom: x.nom }) : 'Voisine', sub: x.commune ? commune(x.commune) : '', v: x.habitants, txt: n0(x.habitants) + ' · ' + pcFin(raw[i], arr[i]) }; }).sort(function (a, b) { return b.v - a.v; });
  var top2 = A.slice(0, 2).reduce(function (s, x) { return s + x.v; }, 0), part = Math.min(100, top2 / n * 100);
  var titre = A.length === 1 ? 'Si vous fermiez, une seule voisine récupérerait vos habitants.' : A.length === 2 ? 'Si vous fermiez, deux voisines récupéreraient vos habitants.' : part >= 70 ? 'Si vous fermiez, deux voisines récupéreraient ' + n0(part) + NB + '% de vos habitants.' : 'Si vous fermiez, ' + mot(A.length) + ' voisines récupéreraient vos habitants.';
  var B = voisines(L).filter(function (p) { var s = p.report && p.report.si_voisine_fermait; return s && nombre(s.habitants_reportes_vers_nous) && s.habitants_reportes_vers_nous > 0; })
    .map(function (p) { var s = p.report.si_voisine_fermait; return { nom: nomVoisine(p), sub: commune(p.commune), v: s.habitants_reportes_vers_nous, txt: n0(s.habitants_reportes_vers_nous) + ' · ' + pcGain(s.gain_pct_pour_nous || 0) }; }).sort(function (a, b) { return b.v - a.v; }).slice(0, 5);
  var mx = Math.max.apply(null, A.concat(B).map(function (x) { return x.v; }));
  var contenus = [{ t: 'hbarres', titre: 'Si vous fermiez : vos ' + n0(n) + ' habitants iraient vers', lignes: A.slice(0, 5), max: mx }];
  if (B.length) contenus.push({ t: 'hbarres', titre: 'Si une voisine fermait : vous gagneriez (en plus de votre zone naturelle)', lignes: B, max: mx });
  var vus = {}; A.slice(0, 5).concat(B).forEach(function (x) { vus[x.nom] = 1; });
  var autresV = voisines(L).filter(function (p) { return nombre(p.zone_min) && p.zone_min <= 15 && !vus[nomVoisine(p)]; }).length;
  contenus.push(note('Calcul théorique : distance à vol d’oiseau seule, ni fidélité des clients, ni médecin prescripteur. Ce n’est pas une prévision.' + (autresV > 0 ? (autresV === 1 ? ' L’autre voisine de la zone de 15 minutes n’est pas concernée' : ' Les autres voisines de la zone de 15 minutes ne sont pas concernées') + (B.length ? ' dans ces deux sens.' : ' par ce calcul.') : '')));
  return page('fermeture', CH.place, titreOk(titre), contenus, { donnees: [n, part, A.length].concat(A.map(function (x) { return x.v; })).concat(B.map(function (x) { return x.v; })) });
}

function pCarte(L) {
  var V = voisines(L).filter(function (p) { return nombre(p.zone_min) && p.zone_min <= +L.zc; });
  if (!nombre(L.m.lat) || !nombre(L.m.lon) || !V.length) return null;
  var n10 = V.filter(function (p) { return p.zone_min <= 10; }).length;
  // « en voiture » : la carte porte aussi les cercles « à pied » (03/12/2026) ; titre de 80 signes au plus, raccourci par paliers
  var dont = n10 && L.zc === '15' ? ', dont ' + mot(n10) + ' à moins de 10.' : '.', quoi = pl(V.length, 'pharmacie voisine', 'pharmacies voisines'), qui = cap(motF(V.length)) + ' ';
  var titre = [qui + quoi + ' à moins de ' + L.zc + NB + 'minutes en voiture' + dont, qui + pl(V.length, 'voisine', 'voisines') + ' à moins de ' + L.zc + NB + 'minutes en voiture' + dont, qui + quoi + ' à moins de ' + L.zc + NB + 'minutes en voiture.']
    .filter(function (t) { return t.length <= 80; })[0] || qui + pl(V.length, 'voisine', 'voisines') + ' à moins de ' + L.zc + NB + 'minutes en voiture.';
  return page('carte', CH.place, titreOk(titre), [{ t: 'carte', centre: { lat: L.m.lat, lon: L.m.lon, nom: nomPharmacie(L) },
    points: V.map(function (p) { return { nom: nomVoisine(p), commune: commune(p.commune), lat: p.lat, lon: p.lon, km: p.distance_km, min: p.zone_min, a_confirmer: !!p.a_confirmer }; }) }],
    { donnees: [V.length, n10], pleine: true });
}

function groupe(p) { var g = p.groupement; return g && g.nom && g.nom !== 'INCONNU' ? texte(g.nom) : 'non connu'; }       // « à vérifier » est dit une fois, dans l'en-tête de colonne
/* il y a cinq ans, lu dans la date de l'étude (jamais une date écrite en dur) */
function ilYaCinqAns(L) { var m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(L.m.date_calcul_etude || ''); return m ? (+m[3] - 5) + '-' + m[2] + '-' + m[1] : '0000-00-00'; }
function derniereVente(p) { var v = (p.ventes || []).filter(function (x) { return x && x.date_publication; }).sort(function (a, b) { return a.date_publication < b.date_publication ? 1 : -1; })[0]; return v || null; }
function dateGroupement(L) { var s = L.src.groupement; var m = s && /(\d{2}\/\d{2}\/\d{4})/.exec(String(s.millesime || '')); return m ? 'du ' + m[1] : 'à vérifier'; }
function pTableau(L) {
  var V = voisines(L).filter(function (p) { return nombre(p.zone_min) && p.zone_min <= +L.zc; }).sort(function (a, b) { return a.distance_km - b.distance_km; });
  if (!V.length) return null;
  var lignes = V.slice(0, 11).map(function (p) {
    var v = derniereVente(p), vt = !v ? 'aucune publiée' : jj(v.date_publication) + (v.prix && nombre(v.prix.valeur) ? ' · ' + meur(v.prix.valeur) : ' · prix non publié');
    return [{ b: nomVoisine(p), s: commune(p.commune) + (p.a_confirmer ? ' · à confirmer' : '') }, { b: km1(p.distance_km), s: dureePied(p.distance_km).replace(/ à pied$/, '').replace('plus de deux heures', 'plus de 2' + NB + 'h') }, { b: groupe(p) }, { b: vt }];
  });
  var seuil5 = ilYaCinqAns(L), listees = V.slice(0, lignes.length);
  var ventes5 = listees.map(derniereVente).filter(function (v) { return v && v.date_publication >= seuil5; });      // une voisine compte une fois : sa dernière vente publiée, dans les cinq ans avant la date de l'étude
  var scope = (V.length > lignes.length ? 'les ' : 'les ') + mot(lignes.length) + ' voisines listées';
  var titre = ventes5.length === 0 ? 'Aucune vente de fonds publiée en cinq ans chez ' + scope + '.' : 'Vente de fonds publiée en cinq ans : ' + motF(ventes5.length) + ' des ' + mot(lignes.length) + ' voisines listées.';
  if (V.length === 1) titre = ventes5.length ? 'Une vente de fonds publiée en cinq ans chez votre voisine.' : 'Aucune vente de fonds publiée en cinq ans chez votre voisine.';
  var mm = Math.max.apply(null, V.map(function (p) { return p.zone_min; })), rayon = mm <= 5 ? 5 : mm <= 10 ? 10 : 15;
  var reste = V.length - lignes.length, plus = reste > 0 ? ' ' + n0(reste) + ' ' + pl(reste, 'autre voisine à moins de', 'autres voisines à moins de') + ' ' + rayon + NB + 'minutes ' + pl(reste, 'n’est pas listée.', 'ne sont pas listées.') : '';
  return page('tableau', CH.place, titreOk(titre), [{ t: 'tableau', tete: ['Pharmacie', 'Distance, à pied', 'Groupement (à vérifier)', 'Dernière vente de fonds publiée'], lignes: lignes },
    note('Distances à vol d’oiseau ; temps à pied comptés à ' + MARCHE_KMH + NB + 'km/h. Toutes ces voisines sont dans la zone de ' + rayon + NB + 'minutes en voiture. Groupement : relevé ' + dateGroupement(L) + ' ; « non connu » ne veut pas dire « indépendante ». Ventes : BODACC, prix de l’acte, hors stock.' + plus)],
    { donnees: [V.length, ventes5.length, Math.min(V.length, lignes.length)] });
}

var INDEF = { pied_epicerie: 'une épicerie', pied_superette: 'une supérette', pied_hyper_super: 'un supermarché', pied_boulangerie: 'une boulangerie', pied_boucherie_poissonnerie_fruits: 'un commerce de bouche', pied_restaurant: 'un restaurant', pied_presse_librairie: 'une librairie ou un point presse', pied_poste: 'un bureau de poste', pied_banque: 'une banque', pied_agence_immo: 'une agence immobilière', pied_coiffure_beaute: 'un salon de coiffure ou de beauté', pied_optique_materiel_medical: 'un opticien ou un magasin de matériel médical', pied_labo: 'un laboratoire', pied_centre_sante: 'un centre de santé', pied_mairie: 'une mairie', pied_gare: 'une gare', pied_station_service: 'une station-service', pied_creche: 'une crèche', pied_aide_domicile_pa: 'un service d’aide à domicile', pied_ehpad_pa: 'une résidence pour personnes âgées', pied_hopital_clinique: 'un hôpital ou une clinique', pied_bricolage: 'un magasin de bricolage', pied_france_services: 'un point France Services', pied_ecole: 'une école', pied_college: 'un collège', pied_lycee: 'un lycée' };
var PLUR = { pied_boucherie_poissonnerie_fruits: 'commerces de bouche', pied_presse_librairie: 'librairies ou points presse', pied_coiffure_beaute: 'salons de coiffure ou de beauté', pied_optique_materiel_medical: 'opticiens ou magasins de matériel médical',
  pied_aide_domicile_pa: 'services d’aide à domicile', pied_ehpad_pa: 'résidences pour personnes âgées', pied_hopital_clinique: 'hôpitaux ou cliniques', pied_bricolage: 'magasins de bricolage', pied_france_services: 'points France Services', pied_poste: 'bureaux de poste', pied_agence_immo: 'agences immobilières', pied_hyper_super: 'supermarchés' };
var LIB_PIED = [['pied_epicerie', 'Épiceries'], ['pied_superette', 'Supérettes'], ['pied_hyper_super', 'Supermarchés'], ['pied_boulangerie', 'Boulangeries'], ['pied_boucherie_poissonnerie_fruits', 'Bouchers, primeurs, poissonniers'],
  ['pied_restaurant', 'Restaurants'], ['pied_presse_librairie', 'Presse, librairies'], ['pied_poste', 'Bureaux de poste'], ['pied_banque', 'Banques'], ['pied_agence_immo', 'Agences immobilières'], ['pied_coiffure_beaute', 'Coiffure, beauté'],
  ['pied_optique_materiel_medical', 'Optique, matériel médical'], ['pied_labo', 'Laboratoires'], ['pied_centre_sante', 'Centres de santé'], ['pied_mairie', 'Mairies'], ['pied_gare', 'Gares'], ['pied_station_service', 'Stations-service'],
  ['pied_creche', 'Crèches'], ['pied_aide_domicile_pa', 'Aide à domicile'], ['pied_ehpad_pa', 'Résidences pour personnes âgées'], ['pied_hopital_clinique', 'Hôpitaux, cliniques'], ['pied_bricolage', 'Bricolage'],
  ['pied_france_services', 'France Services'], ['pied_ecole', 'Écoles'], ['pied_college', 'Collèges'], ['pied_lycee', 'Lycées']];
function pPied(L) {
  var R = ['100', '300', '500', '1000'], lignes = [];
  LIB_PIED.forEach(function (x) { var v = L.V[x[0]]; if (!v || !v.par_rayon) return; var d = {}, tot = 0; R.forEach(function (r) { var n = v.par_rayon[r]; if (nombre(n)) { d[r] = n; tot += n; } }); if (tot > 0) lignes.push({ id: x[0], nom: x[1], d: d, tot: tot, a300: d['300'] || 0 }); });
  if (!lignes.length) return null;
  lignes.sort(function (a, b) { return (b.a300 > 0) - (a.a300 > 0) || b.tot - a.tot; });
  lignes = lignes.slice(0, 8);
  var a300 = lignes.filter(function (l) { return l.a300 > 0; });
  var titre = a300.length === 0 ? 'Aucun commerce de passage à moins de 300 mètres de votre porte.' : 'À 300 mètres : ' + a300.slice(0, 3).map(function (l) { return l.a300 === 1 ? INDEF[l.id] : (l.a300 > 1 ? mot(l.a300) + ' ' + (PLUR[l.id] || l.nom.toLowerCase()) : INDEF[l.id]); }).join(', ').replace(/, ([^,]*)$/, ' et $1') + '.';
  if (titre.length > 76) titre = 'À 300 mètres de votre porte : ' + mot(a300.length) + ' types de commerces ou de services.';
  var ecole = (L.e.lieux || []).filter(function (l) { return l.type === 'ecole'; })[0];
  var ech = ['5', '10', '15'].map(function (k, i) { var p = portee(L, k); return p == null ? null : (i === 0 ? 'la zone de ' : 'celle de ') + k + NB + 'minutes va jusqu’à ' + kmArrondi(p) + ' (' + dureePied(p) + ')'; }).filter(Boolean);
  return page('pied', CH.pied, titreOk(titre), [{ t: 'pied', rayons: R, minutes: R.map(function (r) { return minPied(r / 1000); }), lignes: lignes },
    bande('15' + NB + 'minutes à pied : environ 1' + NB + 'km.', ech.length === 3 ? 'Les chiffres de l’étude portent sur la zone de clientèle, comptée en voiture. Ramenée à la marche, ' + ech.join(', ').replace(/, ([^,]*)$/, ' et $1') + '.' : 'Les chiffres de l’étude portent sur la zone de clientèle, comptée en voiture.'),
    ecole ? para('L’école la plus proche est ' + (ecole.nom ? officiel(texte(String(ecole.nom).replace(/^Ecole/, 'École'))) : 'une école') + ', à ' + n0(ecole.distance_m) + NB + 'm à vol d’oiseau.') : null,
    note('Nombre d’établissements à moins de chaque distance, à vol d’oiseau ; temps à pied comptés à ' + MARCHE_KMH + NB + 'km/h (INSEE, Base permanente des équipements 2025 ; Éducation nationale pour les écoles). Un zéro : aucun établissement à cette distance. Un tiret : distance non comptée (l’absence de chiffre n’est pas une absence d’établissement). Seuls les établissements ouverts au répertoire SIRENE au 01/11/2026 sont comptés. Ce sont des établissements, pas des passages.')],
    { donnees: [a300.length].concat(a300.map(function (l) { return l.a300; })) });
}

function pPrescripteurs(L) {
  var g100 = vr(L, 'presc_gen', '100'), g300 = vr(L, 'presc_gen', '300'), t300 = vr(L, 'presc_total', '300'), t100 = vr(L, 'presc_total', '100');
  var msp = vz(L, 'msp_nb', '15'), cs = vz(L, 'cs_nb', '15'), mpr = val(L, 'msp_proche'), csp = val(L, 'centre_sante_proche'), tz = ['5', '10', '15'].map(function (k) { return vz(L, 'presc_zone', k); });
  if (t300 == null && msp == null) return null;
  var spe = (vr(L, 'presc_spe', '300') || 0) + (vr(L, 'presc_dent', '300') || 0) + (vr(L, 'presc_sf', '300') || 0);
  var titre = t300 ? cap(mot(t300)) + ' ' + pl(t300, 'prescripteur', 'prescripteurs') + ' à moins de 300' + NB + 'm' + (g300 && g300 === t300 ? ', tous généralistes.' : '.') : 'Aucun prescripteur à moins de 300' + NB + 'm de votre porte.';
  if (t300 && g300 && g300 < t300) titre = cap(mot(t300)) + ' prescripteurs à moins de 300' + NB + 'm, dont ' + mot(g300) + ' ' + pl(g300, 'généraliste', 'généralistes') + '.';
  var items = [];
  var mspL = (L.e.lieux || []).filter(function (l) { return l.type === 'msp'; }).sort(function (a, b) { return a.distance_m - b.distance_m; })[0];
  items.push({ fig: msp == null ? '–' : n0(msp), s: pl(msp || 0, 'maison de santé à moins de 15', 'maisons de santé à moins de 15') + NB + 'minutes.', p: mpr != null ? 'La plus proche est à ' + (mpr >= 1000 ? km1(mpr / 1000) : n0(mpr) + NB + 'm') + ' à vol d’oiseau' + (mspL && mspL.nom && Math.abs(mspL.distance_m - mpr) < 2 ? ' : ' + nomVoisine({ nom: texte(mspL.nom).replace(/^msp /i, 'maison de santé ') }) + '.' : '.') : 'FINESS : aucune maison de santé à moins de 15 minutes.' });
  items.push({ fig: n0(t300 || 0), s: pl(t300 || 0, 'prescripteur à moins de 300', 'prescripteurs à moins de 300') + NB + 'm.', p: (g300 != null ? n0(g300) + ' ' + pl(g300, 'généraliste', 'généralistes') : '0 généraliste') + ', ' + n0(spe) + ' ' + pl(spe, 'spécialiste, dentiste ou sage-femme', 'spécialistes, dentistes ou sages-femmes') + (g100 != null ? ' ; ' + n0(g100) + ' ' + pl(g100, 'généraliste', 'généralistes') + ' à moins de 100' + NB + 'm.' : '.') });
  items.push({ fig: cs == null ? '–' : n0(cs), s: pl(cs || 0, 'centre de santé à moins de 15', 'centres de santé à moins de 15') + NB + 'minutes.', p: csp != null ? 'Le plus proche est à ' + km1(csp / 1000) + '.' : 'FINESS : aucun centre de santé recensé.' });
  var zz = tz.every(function (x) { return x != null; }) ? 'Tous prescripteurs confondus : ' + tz[0] + ' à 5' + NB + 'minutes, ' + tz[1] + ' à 10' + NB + 'minutes, ' + tz[2] + ' à 15' + NB + 'minutes. ' : '';
  return page('prescripteurs', CH.place, titreOk(titre), [cols(items),
    note('INSEE, Base permanente des équipements 2025 : « lieux d’exercice », position parfois approchée (la base ne distingue ni temps plein ni temps partiel). ' + zz + 'FINESS pour les maisons et centres de santé ; distances à vol d’oiseau.')],
    { donnees: [t300, t100, g100, g300, msp, cs, spe, mpr, csp].concat(tz) });
}

function pGeneralistes(L) {
  var g10 = L.z[L.zk].generalistes, hab = L.z[L.zk].habitants, rep = L.zk === '10' ? L.rep.generalistes_10000 : null, apl = L.rep.apl, g60 = val(L, 'gen60'), g65 = val(L, 'gen65'), zon = L.V.zonage_commune;
  if (!nombre(g10) && !g60 && !apl) return null;
  var titre;
  if (rep && nombre(rep.centile_national)) titre = rep.centile_national >= 50 ? 'Par habitant, plus de généralistes que pour ' + n0(cp(rep.centile_national)) + NB + '% des pharmacies.' : 'Par habitant, moins de généralistes que pour ' + n0(cp(100 - rep.centile_national)) + NB + '% des pharmacies.';
  else titre = nombre(g10) ? cap(mot(g10)) + ' ' + pl(g10, 'généraliste', 'généralistes') + ' à moins de ' + L.zk + NB + 'minutes.' : 'Les généralistes autour de vous, en chiffres.';
  var items = [];
  if (nombre(g10)) items.push({ fig: n0(g10), s: pl(g10, 'généraliste à ' + L.zk, 'généralistes à ' + L.zk) + NB + 'minutes.', p: rep && nombre(rep.valeur) ? n1(rep.valeur) + ' pour 10' + NF + '000 habitants' + (nombre(rep.centile_national) ? (rep.centile_national >= 50 ? ', plus que chez ' + n0(cp(rep.centile_national)) + NB + '% des pharmacies étudiées.' : ', moins que chez ' + n0(cp(100 - rep.centile_national)) + NB + '% des pharmacies étudiées.') : '.') : 'Lieux d’exercice (INSEE).' });
  if (apl && nombre(apl.valeur)) items.push({ fig: n1(apl.valeur), s: 'consultations possibles par habitant et par an.', p: 'Accès aux généralistes de la commune' + (nombre(apl.centile_national) ? (apl.centile_national >= 50 ? ', meilleur que pour ' + n0(cp(apl.centile_national)) + NB + '% des pharmacies étudiées.' : ', moins bon que pour ' + n0(cp(100 - apl.centile_national)) + NB + '% des pharmacies étudiées.') : '.') });
  if (g60 != null) items.push({ fig: pc(g60), s: 'des généralistes libéraux du département ont 60 ans ou plus.', p: 'Chiffre du département, jamais de la zone' + (g65 != null ? ' ; ' + pc(g65) + ' ont 65 ans ou plus.' : '.') });
  var zv = zon && typeof zon.valeur === 'string' ? zon.valeur : null;
  var ZONE = { '3_HZ': ['La commune est hors zone pour les médecins', 'Ni zone d’intervention prioritaire ni zone d’action complémentaire (zonage de l’ARS).'], '1_ZIP': ['La commune est en zone d’intervention prioritaire', 'Zone où l’ARS ouvre les aides les plus fortes à l’installation des médecins.'], '2_ZAC': ['La commune est en zone d’action complémentaire', 'Zone où l’ARS ouvre des aides à l’installation des médecins.'] };
  var bd = zv && ZONE[zv] ? bande(ZONE[zv][0], ZONE[zv][1] + (zon.millesime ? ' Table du ' + String(zon.millesime).replace(/^table du /, '') + '.' : '')) : null;
  return page('generalistes', CH.place, titreOk(titre), [cols(items.slice(0, 3)), bd,
    note('INSEE, Base permanente des équipements 2025 (lieux d’exercice des généralistes) ; DREES (accessibilité potentielle localisée) ; Assurance Maladie (âge des généralistes libéraux, 2025) ; zonage : arrêté de l’ARS à vérifier avant toute décision. L’âge individuel des médecins autour de vous n’est pas public.')],
    { donnees: [g10, hab, rep && rep.valeur, apl && apl.valeur, g60, g65, rep && cp(rep.centile_national), rep && cp(100 - rep.centile_national)] });
}

function pReperes(L) {
  var ordre = ['part_65_5', 'part_65_10', 'part_65_15', 'hab_par_pharm_5', 'hab_par_pharm_10', 'hab_par_pharm_15', 'generalistes_10000', 'apl', 'evolution_pct', 'logements_1000'];
  var ZREP = { part_65_5: '5', hab_par_pharm_5: '5', part_65_10: '10', hab_par_pharm_10: '10', generalistes_10000: '10', part_65_15: '15', hab_par_pharm_15: '15' };
  var lignes = ordre.map(function (k) { return L.rep[k]; }).filter(function (r) { return r && nombre(r.valeur) && nombre(r.centile_national) && !(ZREP[r.cle] && L.z[ZREP[r.cle]].habitants < EFFECTIF_MIN); });      // pas de repère sur une zone de moins de EFFECTIF_MIN habitants
  if (lignes.length < 3) return null;
  var r10 = lignes.indexOf(L.rep.part_65_10) >= 0 ? L.rep.part_65_10 : null, ref = r10 && nombre(r10.centile_national) ? r10 : lignes[0];      // le repère à 10 min n'est repris que s'il a assez d'habitants (sinon il est absent de la liste)
  var titre = ref === r10 ? (r10.centile_national >= 50 ? 'Vos 65 ans et plus dépassent ceux de ' + n0(cp(r10.centile_national)) + NB + '% des pharmacies.' : 'Vos 65 ans et plus sont moins nombreux que chez ' + n0(cp(100 - r10.centile_national)) + NB + '% des pharmacies.')
    : 'Dix repères pour situer votre zone parmi les pharmacies étudiées.';
  if (ref !== r10) titre = cap(mot(lignes.length)) + ' repères pour situer votre zone parmi les pharmacies étudiées.';
  var fmt = function (r, x) { return r.unite === '%' ? pc(x) : Math.abs(x) >= 100 ? n0(x) : n1(x); };
  var PERIM = { part_65_5: 'à 5 minutes', part_65_10: 'à 10 minutes', part_65_15: 'à 15 minutes', hab_par_pharm_5: 'à 5 minutes', hab_par_pharm_10: 'à 10 minutes', hab_par_pharm_15: 'à 15 minutes', generalistes_10000: 'à 10 minutes', apl: 'commune entière', evolution_pct: 'commune entière', logements_1000: 'commune entière' };
  return page('reperes', CH.place, titreOk(titre), [{ t: 'reperes', lignes: lignes.map(function (r) { return { libelle: cap(texte(r.libelle).replace(/→/g, ' à ')), perim: PERIM[r.cle] || '', valeur: fmt(r, r.valeur), mediane: nombre(r.mediane_nationale) ? fmt(r, r.mediane_nationale) : '–', centile: r.centile_national }; }) },
    note('Chaque ligne place votre valeur parmi les pharmacies étudiées en France (0 : la plus basse, 100 : la plus haute ; le trait du milieu est la médiane). Le périmètre de chaque ligne est indiqué dessous : certaines portent sur la commune entière.')],
    { donnees: lignes.map(function (r) { return r.valeur; }).concat([r10 && cp(r10.centile_national), r10 && cp(100 - r10.centile_national)]) });
}

/* -------- Transfert -------- */
/* Quand il y a déjà plus de pharmacies que la loi n'en autorise, la « pharmacie de plus » n'est pas au seuil q_dessus : on lit la phrase de l'étude (« il faudrait N habitants pour une Xᵉ pharmacie »). */
function lectureQuorum(L) {
  var ex = val(L, 'q_exist'), au = val(L, 'q_autorisees'), dessus = val(L, 'q_dessus'), suite = '', m;
  var comp = ((L.R.transfert && L.R.transfert.verdict && L.R.transfert.verdict.complements) || []).map(function (c) { return c && c.texte ? String(c.texte) : ''; });
  for (var i = 0; i < comp.length && !suite; i++) { m = /il faudrait ([\d  .]+) habitants pour une (\d+ᵉ|\d+e|1ʳᵉ) pharmacie/.exec(comp[i]); if (m) suite = 'La loi n’autorise aucune pharmacie de plus : il faudrait ' + texte(m[1]).replace(/\s/g, NF) + ' habitants pour une ' + m[2].replace(/e$/, 'ᵉ') + ' pharmacie.'; }
  if (!suite) suite = 'La loi n’autorise aucune pharmacie de plus à ce niveau de population.';
  var phrase = ex == null || au == null ? '' : au === 0 ? cap(motF(ex)) + ' ' + pl(ex, 'pharmacie est', 'pharmacies sont') + ' en place ; sous ' + (dessus ? n0(dessus) + ' habitants' : 'le seuil légal') + ', la loi n’en autorise aucune.'
    : ex > au ? cap(motF(ex)) + ' pharmacies en place pour ' + motF(au) + ' autorisée' + (au > 1 ? 's' : '') + ' par la loi.' : '';
  return { suite: suite, phrase: phrase };
}
function pQuorum(L) {
  var pop = val(L, 'q_pop23'), ex = val(L, 'q_exist'), au = val(L, 'q_autorisees'), dessus = val(L, 'q_dessus'), dessous = val(L, 'q_dessous'), tx = val(L, 'q_taux'), borne = val(L, 'q_borne'), perm = val(L, 'q_permis'), tend = L.V.q_tendance;
  if (pop == null || ex == null || au == null || dessus == null) return null;
  var titre = au === 0 ? 'Sous le seuil légal : la commune compte ' + n0(pop) + NB + 'habitants.' : ex > au ? cap(motF(ex)) + ' ' + pl(ex, 'pharmacie en place', 'pharmacies en place') + ' pour ' + motF(au) + ' autorisée' + (au > 1 ? 's' : '') + ' : ' + (ex === 1 ? 'elle reste.' : 'elles restent.')
    : ex === au ? cap(motF(ex)) + ' ' + pl(ex, 'pharmacie en place', 'pharmacies en place') + ' pour ' + motF(au) + ' autorisée' + (au > 1 ? 's' : '') + ' : la commune est au quorum.' : 'La loi autorise ' + mot(au) + ' ' + pl(au, 'pharmacie', 'pharmacies') + ', ' + mot(ex) + ' ' + (ex === 1 ? 'est en place.' : 'sont en place.');
  if (ex < au) titre = n0(au) + ' pharmacies autorisées, ' + n0(ex) + ' en place : ' + (au - ex === 1 ? 'une place ouverte.' : mot(au - ex) + ' places ouvertes.');
  var phr = [], Q = lectureQuorum(L);
  phr.push('La commune compte ' + n0(pop) + ' habitants en 2023, ' + (ex === 1 ? 'une pharmacie' : n0(ex) + ' pharmacies') + ' en place' + (au === 0 ? '' : au === 1 ? ' pour une autorisée' : ' pour ' + n0(au) + ' autorisées') + ' (article L5125-4).');
  if (ex === au && dessus) phr.push('Une pharmacie de plus ne serait autorisée qu’à partir de ' + n0(dessus) + ' habitants' + (dessous ? ' ; en dessous de ' + n0(dessous) + ' habitants, le quorum baisserait d’une unité' : '') + '.');
  else if (ex > au) phr.push(Q.suite);
  if (tx != null) phr.push('De 2015 à 2023, la population ' + (taux(tx) === 'stable' ? 'est restée stable' : 'a évolué de ' + taux(tx, ' par an')) + '.' + (borne != null ? ' Si tous les ' + n0(perm) + ' logements autorisés depuis 2023 étaient occupés, elle atteindrait ' + n0(borne) + ' habitants : une hypothèse, ni un maximum ni une prévision.' : ''));
  var reserve = (L.R.transfert && L.R.transfert.verdict && L.R.transfert.verdict.reserve) ? texte(L.R.transfert.verdict.reserve) : 'Notre lecture des articles du code de la santé publique, pas un conseil juridique : l’ARS décide.';
  return page('quorum', CH.transfert, titreOk(titre), [{ t: 'quorum', pop: pop, dessus: dessus, dessous: dessous, au: au, ex: ex, borne: borne, tendance: tend && typeof tend.valeur === 'string' ? tend.valeur : null, seuil_vise: tend && tend.seuil_vise }, para(phr[0]), phr[1] ? para(phr[1]) : null, phr[2] ? para(phr[2]) : null, note(reserve)],
    { donnees: [pop, ex, au, dessus, dessous, tx, borne, perm] });
}

function pRegles(L) {
  var B = L.B.regles_transfert; if (!B || !Array.isArray(B.lecture) || !B.lecture.length) return null;
  var cit = (B.citations || []).filter(function (c) { return c && c.article; });
  var l3 = cit.filter(function (c) { return c.article === 'L5125-3-3'; })[0] || cit[0], quote = l3 && l3.alineas && l3.alineas.length ? l3.alineas[Math.min(1, l3.alineas.length - 1)] : null;
  var titre = 'Un transfert : ' + mot(B.lecture.length) + ' conditions à connaître avant d’écrire à l’ARS.';
  if (B.lecture.length > 12) titre = 'Ce que la loi demande pour un transfert, en clair.';
  var arts = cit.map(function (c) { return c.article + (c.en_vigueur_au ? ' (en vigueur au ' + c.en_vigueur_au + ')' : ''); }).join(' ; ');
  return page('regles', CH.transfert, titreOk(titre), [note(texte(B.lecture_titre || 'En clair (notre lecture, pas une citation)')), { t: 'regles', lignes: B.lecture.slice(0, 8).map(texte), citation: quote ? { texte: sansGuillemets(extrait(quote, 520)), article: l3.article } : null },
    note('Notre lecture, pas un conseil juridique : l’ARS décide. Textes lus : ' + arts + '.')],
    { donnees: [B.lecture.length] });
}

function pMal(L) {
  var B = L.B.zones_mal_desservies; if (!B || !B.phrase) return null;
  var loin = val(L, 'md_loin'), sans = val(L, 'md_sans'), places = val(L, 'md_places'), seuil = B.seuil_loin_m;
  var cp_ = (B.communes || []).filter(function (c) { return c && c.type === 'place'; }), propre = cp_.filter(function (c) { return c.est_commune_etudiee; }).length > 0, autres = cp_.filter(function (c) { return !c.est_commune_etudiee; });
  var lieu = !cp_.length ? '' : autres.length === 0 ? 'dans votre commune' : autres.length === 1 ? aCommune(autres[0].nom) : 'dans ' + mot(autres.length) + ' communes voisines';
  var titre = places > 0 && lieu ? (autres.length === 0 ? 'La loi autorise ' + (cp_[0] && nombre(cp_[0].places) && cp_[0].places > 1 ? mot(cp_[0].places) + ' pharmacies' : 'une pharmacie') + ' de plus dans votre commune.' : (propre ? 'La loi autorise des pharmacies de plus dans votre commune et ' + (autres.length === 1 ? aCommune(autres[0].nom) : mot(autres.length) + ' voisines') : 'La loi autorise ' + (autres.length === 1 ? 'une pharmacie de plus ' : 'des pharmacies de plus ') + lieu) + '.') : places > 0 ? 'La loi autorise des pharmacies de plus près de chez vous.' : loin > 0 ? n0(loin) + ' ' + pl(loin, 'habitant vit', 'habitants vivent') + ' loin de toute pharmacie.' : 'Personne ne vit loin d’une pharmacie dans votre zone de 15 minutes.';
  if (places > 0 && loin > 0 && !lieu) titre = 'Des habitants vivent loin d’une pharmacie, la loi autorise des places.';
  var nonEval = !(B.communes || []).length && !(L.R.transfert && L.R.transfert.verdict && L.R.transfert.verdict.code);      // aucune commune évaluée (ex. population non disponible) : « 0 » serait faux, c'est « non évalué »
  if (nonEval) { titre = L.arr ? 'La loi sur les places n’a pas pu être appliquée à votre commune.' : 'Les communes voisines n’ont pas pu être évaluées.'; }
  var items = [{ fig: n0(loin == null ? 0 : loin), s: pl(loin || 0, 'habitant à plus de', 'habitants à plus de') + NB + (seuil ? n1(seuil / 1000) + NB + 'km' : 'de la distance retenue') + ' de toute pharmacie.', p: 'Dans votre zone de 15' + NB + 'minutes, à vol d’oiseau.' },
    nonEval ? { fig: '–', s: 'commune sans pharmacie : non évalué.', p: L.arr ? 'Population publique rangée par arrondissement.' : 'Population de référence non disponible pour les communes voisines.' } : { fig: n0(sans == null ? 0 : sans), s: pl(sans || 0, 'commune sans pharmacie.', 'communes sans pharmacie.'), p: 'Communes dont des habitants vivent à moins de 15' + NB + 'minutes.' },
    nonEval ? { fig: '–', s: 'commune où la loi autorise plus de pharmacies : non évalué.', p: L.arr ? 'Article L5125-4 : la loi compte par commune entière.' : 'Article L5125-4 : population de référence non disponible.' } : { fig: n0(places == null ? 0 : places), s: pl(places || 0, 'commune où la loi autorise plus de pharmacies.', 'communes où la loi autorise plus de pharmacies.'), p: 'Article L5125-4, population de référence' + (propre ? ' ; la vôtre en fait partie.' : '.') }];
  return page('mal_desservies', CH.transfert, titreOk(titre), [cols(items), nonEval ? bande('Accès aux pharmacies alentour', L.arr ? 'Le nombre d’habitants loin de toute pharmacie est calculé ; la loi sur les places n’a pas pu être appliquée : les chiffres publics de population sont rangés par arrondissement, alors que la loi compte par commune entière.' : 'Le nombre d’habitants loin de toute pharmacie est calculé ; la loi sur les places n’a pas pu être appliquée aux communes voisines faute de population de référence.') : bande('Accès aux pharmacies alentour', texte(B.phrase)),
    note('Mesure de l’étude, pas le classement de l’ARS. ' + texte(B.ne_sait_pas || ''))], { donnees: [loin, sans, places, seuil] });
}

function pRegroupement(L) {
  var R = L.e.regroupement_rachat; if (!R || R.statut !== 'calcule' || !(R.blocs || []).length) return null;
  var nex = val(L, 'q_exist'); if (nex != null && nex < 2) return null;      // une seule pharmacie dans la commune : le mécanisme « deux officines » ne s'applique pas
  var b = R.blocs[0], cl = (b.en_clair || []).map(texte), cit = (b.citations || [])[0];
  return page('regroupement', CH.transfert, 'Regrouper deux pharmacies : ce que dit la loi.', [note(texte(R.portee || '')), { t: 'regles', lignes: cl.slice(0, 5), citation: cit ? { texte: sansGuillemets(extrait(cit.texte, 400)), article: cit.article } : null },
    R.a_faire ? (/^Avant toute discussion/i.test(texte(R.a_faire)) ? para(texte(R.a_faire)) : reg('Avant toute discussion.', texte(R.a_faire))) : null, note(texte(R.source || '') + ' ' + (R.ne_sait_pas || []).map(texte).join(' '))], { donnees: [], dense: true });
}

/* -------- Vos outils -------- */
function pRobot(L) {
  var R = L.R.robot; if (!R || !R.verdict || !R.verdict.texte) return null;
  var ca = R.verdict.ca_utilise, c = R.verdict.code, ef = L.V.effectif, nb = L.e.exploitant && L.e.exploitant.nombreux_etablissements, pharma = val(L, 'equipe_pharmaciens'), parc = L.V.parc_connu;
  var anCA = ca && ca.cloture ? ' ' + String(ca.cloture).slice(0, 4) : '';
  var titre = c === 'ca_2m_et_plus' ? 'Votre chiffre d’affaires' + anCA + ' dépasse le repère de deux millions d’euros.' : c === 'peut_s_envisager' ? 'Selon les repères publiés, un robot peut s’envisager chez vous.' : c === 'petit_modele' ? 'Un petit modèle de robot peut s’envisager chez vous.' : c === 'a_demander' ? 'Il manque votre effectif pour juger l’intérêt d’un robot.' : 'L’effectif seul ne dit pas si un robot vous convient.';
  var items = [];
  if (ef && typeof ef.valeur === 'string' && !nb) items.push({ fig: ef.valeur.replace(/ salariés?/, ''), s: 'salariés dans votre établissement (' + ef.millesime + ').', p: 'Source : Annuaire des entreprises (INSEE).' });
  if (pharma != null) items.push({ fig: n0(pharma), s: pl(pharma, 'pharmacien, titulaire et adjoints.', 'pharmaciens, titulaire et adjoints.'), p: 'Annuaire Santé des professionnels, ' + texte((L.V.equipe_pharmaciens || {}).millesime || '') + '.' });
  if (parc && parc.valeur) items.push({ fig: parc.valeur === 'absente du parc connu' ? 'Aucune' : 'Oui', s: parc.valeur === 'absente du parc connu' ? 'installation connue à votre adresse dans le parc recensé.' : 'installation connue à votre adresse.', p: '« Absente du parc connu » ne veut pas dire sans robot : notre recensement compte ' + n0(parc.installations_parc || 0) + ' installations.' });
  var cases = [{ q: 'Avez-vous déjà un robot ?', rep: ['oui', 'non', 'je ne sais pas'] }];
  var extra = { donnees: [pharma, parc && parc.installations_parc, ef && ef.valeur] };
  // 30/11 (chef de projet) : le robot est un sujet demandé par Will ; la page n'est omise que si elle n'a AUCUN chiffre propre (pas seulement un effectif inconnu).
  if (c === 'a_demander' && !items.length) extra.limite = { t: NSP_TITRES.robot_profil, x: 'Votre effectif et votre chiffre d’affaires ne sont pas connus : l’effectif seul ne permet pas de dire si un robot vous convient.' };      // voir limiteSeule
  return page('robot', CH.outils, titreOk(titre), [items.length ? cols(items.slice(0, 3)) : null, para(texte(R.verdict.texte)), { t: 'coches', items: cases },
    note((ca && ca.cloture ? 'Chiffre d’affaires publié : exercice clos le ' + jj(ca.cloture) + '. ' : '') + (ca && nombre(ca.valeur) ? texte(R.verdict.regle || '').replace(/\s*Chiffre d.affaires non publié[^.]*\.?/gi, '') : texte(R.verdict.regle || '')))], extra);
}

function nbDans(t, re) { var m = re.exec(String(t || '')); return m ? n0(+m[1].replace(/\D/g, '')) : null; }
function pRoi(L) {
  var roi = L.V.roi_mois, e = val(L, 'espace_gagne'), bo = val(L, 'espace_backoffice'), ve = val(L, 'espace_vente'); if (!roi && e == null) return null;
  var fig = roi && roi.valeur ? String(roi.valeur).replace(' à ', '–') : null;
  var titre = fig ? 'Le retour sur investissement d’un robot se juge sur le long terme.' : 'Une machine peut faire gagner de la place, selon une enquête de 2022.';
  var nbG = nbDans((L.V.espace_gagne || {}).note, /(\d[\d  ]*) personnes interrogées/), nbB = nbDans((L.V.espace_backoffice || {}).note, /(\d[\d  ]*) répondants/);
  var items = [];
  if (e != null) items.push({ fig: pc(e), s: 'disent que la machine a fait gagner de l’espace.', p: 'Enquête 2022' + (nbG ? ' auprès de ' + nbG + ' utilisatrices et utilisateurs' : '') + ', toutes équipées.' });
  if (bo != null) items.push({ fig: pc(bo), s: 'ont regagné du back-office.', p: (nbB ? 'Sur ' + nbB + ' répondants à cette question ; p' : 'P') + 'lusieurs réponses possibles.' });
  if (ve != null) items.push({ fig: pc(ve), s: 'ont regagné de l’espace de vente.', p: (nbB ? 'Sur ' + nbB + ' répondants à cette question ; p' : 'P') + 'lusieurs réponses possibles.' });
  return page('roi', CH.outils, titreOk(titre), [fig ? grand(fig, 'mois de retour sur investissement avancés par une thèse de 2020, repris d’un article de 2004 : « difficilement calculable » d’un point de vue strictement comptable.') : null, cols(items),
    note('Houot (2020), p. 40 ; Labart (2022), p. 67 : ' + ((L.V.espace_backoffice || {}).note || '').replace(/^Labart 2022, p\. 67 ; /, '') + '. Aucun prix de machine : un prix se demande au fabricant. Ce sont des repères publiés, pas une prévision pour votre pharmacie.')],
    { donnees: [e, bo, ve, fig] });
}

function pEhpad1(L) {
  var pl5 = vz(L, 'ehpad_places', '5'), pl10 = vz(L, 'ehpad_places', '10'), pl15 = vz(L, 'ehpad_places', '15'), nb15 = vz(L, 'ehpad_nb', '15'), nb10 = vz(L, 'ehpad_nb', '10'), prox = L.V.ehpad_proche;
  var E = (L.e.lieux || []).filter(function (l) { return l.type === 'ehpad'; }).sort(function (a, b) { return a.distance_m - b.distance_m; });
  var comptes = E.filter(function (l) { return !l.pui_probable && nombre(l.places) && l.places > 0; });
  if (nb15 == null && !comptes.length) return null;
  comptes = comptes.filter(function (l) { return l.zone_min <= +L.zc; });
  var pui = E.filter(function (l) { return l.pui_probable && l.zone_min <= +L.zc; });
  if (!comptes.length && !pui.length) return null;      // aucun EHPAD dans le périmètre : pas de page (la limite se dit dans « ce qu'on ne sait pas » si l'étude la porte)
  var nbz = comptes.length, n10c = comptes.filter(function (l) { return l.zone_min <= 10; }).length;      // le titre compte ce que le graphique montre : les établissements comptés
  var titre = !nbz ? 'Aucun EHPAD compté à moins de ' + L.zc + NB + 'minutes de votre pharmacie.' : cap(mot(nbz)) + ' EHPAD à moins de ' + L.zc + NB + 'minutes' + (L.zc === '15' ? (n10c ? ', ' + mot(n10c) + ' à moins de 10.' : ', aucun à moins de 10.') : '.');
  var mx = Math.max.apply(null, comptes.map(function (l) { return l.places; }).concat([1]));
  var lignes = comptes.slice(0, 8).map(function (l) { return { nom: officiel(texte(l.nom)), sub: 'à ' + (l.distance_m >= 1000 ? km1(l.distance_m / 1000) : n0(l.distance_m) + NB + 'm') + ' · ' + l.zone_min + NB + 'min', v: l.places, txt: n0(l.places) + ' places', fort: l.zone_min <= 10 }; });
  return page('pda1', CH.outils, titreOk(titre), [lignes.length ? { t: 'hbarres', titre: 'Places d’hébergement des établissements comptés', lignes: lignes, max: mx, plein: true } : null,
    pui.length ? note('Non compté' + (pui.length > 1 ? 's' : '') + ' : ' + pui.map(function (l) { return officiel(texte(l.nom)) + ' (' + n0(l.places) + ' places)'; }).join(', ') + (pui.length > 1 ? ', qui ont probablement leur propre pharmacie à usage intérieur.' : ', qui a probablement sa propre pharmacie à usage intérieur.')) : null,
    pl15 != null ? bande((pl5 != null ? n0(pl5) + ' places à 5' + NB + 'minutes, ' : '') + (pl10 != null ? n0(pl10) + ' à 10, ' : '') + n0(pl15) + ' à 15', 'La loi permet à une pharmacie de passer convention avec un EHPAD qui n’a pas de pharmacie interne : le libre choix du résident reste entier (art. L5126-10).') : null,
    note('FINESS, ' + (L.src.finess && L.src.finess.millesime ? texte(L.src.finess.millesime) : 'date non précisée') + ' : hébergement permanent et temporaire ; accueil de jour non compté. Distances à vol d’oiseau. Préparation des doses à administrer (PDA) : page suivante.')],
    { donnees: [nbz, n10c, nb15, nb10, pl5, pl10, pl15].concat(comptes.slice(0, 8).map(function (l) { return l.places; })) });
}

function pEhpad2(L) {
  var R = L.R.pda; if (!R || !R.verdict || !R.verdict.texte) return null;
  var v = R.verdict, p10 = v.places_a_10_min, rep = v.reperes_publies || {}, p5 = vz(L, 'ehpad_places', '5'), p15 = vz(L, 'ehpad_places', '15');
  var c = v.code;
  if (!(p10 > 0) && !(p5 > 0) && !(p15 > 0)) return null;      // aucune place d'EHPAD connue nulle part : la page serait une frise de zéros
  var pos = nombre(rep.haut) && nombre(p10) ? (p10 > rep.haut ? 'au-dessus du repère haut publié' : p10 === rep.haut ? 'au niveau du repère haut publié' : null) : null;
  var titre = c === 'aucune_place_connue' ? 'Aucune place d’EHPAD connue à moins de 10 minutes.' : c === 'sous_reperes_publies' ? n0(p10) + ' places à 10 minutes : sous les repères publiés.' : c === 'au_dessus_reperes_publies' ? n0(p10) + ' places à 10 minutes : ' + (pos || 'au-dessus des repères publiés') + '.' : n0(p10) + ' places d’EHPAD à 10 minutes : entre les repères publiés.';
  if (c === 'aucune_place_connue' || p10 == null) titre = 'Aucune place d’EHPAD connue à moins de 10 minutes.';
  var cits = (v.citations || []).map(function (x) { return { texte: texte(x.texte), source: texte(x.source || '') }; });
  var q = [{ q: 'Faites-vous déjà de la PDA, pour combien de résidents ?' }, { q: 'Quelles officines livrent aujourd’hui les EHPAD voisins ?' }];
  return page('pda2', CH.outils, titreOk(titre), [{ t: 'pda', p5: p5, p10: p10, p15: p15, bas: rep.bas, haut: rep.haut }, para(texte(v.texte)), texte(v.texte).length < 520 ? { t: 'citations', items: cits.slice(0, 2) } : null, { t: 'questions', titre: 'Deux questions à vous poser', items: q },
    note('Une place d’hébergement n’est pas un résident que vous livrez. Les repères sont des propos publiés par la presse professionnelle, pas des seuils réglementaires. ' + texte(v.regle || '').slice(0, 0))],
    { donnees: [p10, p5, p15, rep.bas, rep.haut], dense: true });
}

function pLocaux(L) {
  var B = L.B.locaux_missions; if (!B) return null;
  var t = L.V.locaux_tests, sc = L.V.locaux_situations_cliniques, pda = L.V.locaux_pda;
  var cits = [t && { texte: texte(t.valeur), source: 'Arrêté du 17/06/2024, annexe V (tests angine et cystite)' }, sc && { texte: texte(sc.valeur), source: 'Code de la santé publique, art. R. 5125-33-13 (situations cliniques)' }, pda && { texte: texte(pda.valeur), source: 'Code de la santé publique, art. R. 5125-9 (préparation des doses à administrer)' }].filter(function (x) { return x && x.texte && x.texte !== ''; });
  if (!cits.length) return null;
  return page('locaux', CH.outils, 'Les tests angine et cystite exigent un espace de confidentialité.', [{ t: 'locaux' }, { t: 'citations', items: cits }, reg('Votre officine.', 'Nous n’avons pas vu vos locaux : il vous appartient de vérifier qu’un espace de confidentialité, accessible depuis l’espace client et sans accès aux médicaments, répond à ces textes.'),
    note('Citations mot pour mot, Code de la santé publique et arrêté du 17/06/2024. ' + texte(B.ne_sait_pas || ''))], { donnees: [], dense: true });
}

function pAgencement(L) {
  var X = L.e.exploitant || {}; if (X.nombreux_etablissements || X.perime_dans_l_etude_actuelle) return null;
  var C = (X.comptes || []).filter(function (c) { return c && c.cloture && c.resultat_net && nombre(c.resultat_net.valeur); }).sort(function (a, b) { return a.cloture < b.cloture ? -1 : 1; });
  if (C.length < 2) return null;
  var d0 = C[0], d1 = C[C.length - 1], a0 = +d0.cloture.slice(0, 4), a1 = +d1.cloture.slice(0, 4);
  var dette = function (x) { return nombre(x) ? x : null; };      // la valeur publiée est gardée telle quelle (le dessin la coupe à 300 %, l'étiquette dit le vrai chiffre ; négatif : « négatif »)
  var lisible = function (x) { return x != null && x >= 0 && x <= 300 ? x : null; };
  var e0 = lisible(dette(d0.taux_endettement_pct)), e1 = lisible(dette(d1.taux_endettement_pct));
  var titre = e0 != null && e1 != null ? (Math.round(e1) === Math.round(e0) ? 'L’endettement de la société est resté autour de ' + n0(e1) + NB + '% depuis ' + a0 + '.' : 'L’endettement de la société est passé de ' + n0(e0) + NB + '% à ' + n0(e1) + NB + '% en ' + (a1 - a0) + ' ans.')     : 'Résultat net de la société : ' + n0(d0.resultat_net.valeur / 1000) + NB + 'k€ en ' + a0 + ', ' + n0(d1.resultat_net.valeur / 1000) + NB + 'k€ en ' + a1 + '.';
  return page('agencement', CH.outils, titreOk(titre), [{ t: 'finances', annees: C.map(function (c) { return { an: +c.cloture.slice(0, 4), res: c.resultat_net.valeur, dette: dette(c.taux_endettement_pct) }; }), a0: a0, a1: a1 },
    note('Exercices publiés (INPI) : un exercice manquant reste vide, sans ligne continue. ' + (sansCA(L) ? 'Chiffre d’affaires non publié pour ' + sansCA(L) + '.' : '') + ' Aucune date d’achat du fonds n’est déduite de ces chiffres.')],
    { donnees: [e0, e1, a0, a1, a1 - a0].concat(C.map(function (c) { return c.resultat_net.valeur; })).concat(C.map(function (c) { return c.resultat_net.valeur / 1000; })) });
}

function sansCA(L) {
  var an = (L.e.exploitant.comptes || []).filter(function (c) { return c && c.ca == null && c.cloture; }).map(function (c) { return c.cloture.slice(0, 4); }).sort();
  return an.length ? (an.length === 1 ? 'l’exercice ' + an[0] : 'les exercices ' + an.join(', ').replace(/, ([^,]*)$/, ' et $1')) : '';
}
/* -------- Pour agir -------- */
/* Ligne « logements autorisés » du plan (30/11, restes n° 7) : la même mesure que le chiffre mis en avant page 2 (zone de ce dossier) ; elle paraît à partir de 200 logements
   OU dès que les logements autorisés valent au moins 1 % des habitants de CETTE zone (Montgenèvre : 114 pour 461 habitants, oui ; Saignes : 6 pour 1 031, non). */
function logementsMisEnAvant(L) {
  var z = (L.e.zones || {})[L.zk] || {}, lg = z.logements_autorises_2023_2026, hab = (L.z[L.zk] || {}).habitants;
  if (!nombre(lg) || !(((z.chiffres || {}).communes || []).length > 0)) return false;
  return lg >= 200 || (nombre(hab) && hab > 0 && lg >= 0.01 * hab);
}
var ACTIONS = [
  ['ages', 'Proposer le bilan partagé de médication aux patients éligibles sans bilan', function (L) { return (L.z['10'].part_65_plus || 0) >= 30; }],
  ['seuls', 'Portage et piluliers : repérer les 80 ans et plus qui ne sortent plus', function (L) { return (val(L, 'part_80_seuls') || 0) >= 40; }],
  ['essentiel', function (L) { var cm = (((L.e.zones || {})[L.zk] || {}).chiffres || {}).communes || []; return 'Suivre l’arrivée de nouveaux habitants (logements autorisés ' + (cm.length === 1 ? aCommune(cm[0]) : 'dans les communes de la zone') + ')'; }, logementsMisEnAvant],
  ['grille', 'Rapprocher, dans votre logiciel, la place de chaque rayon et ses ventes', function () { return true; }],
  ['pied', 'Regarder les commerces à 300 mètres pour placer vitrine et horaires', function (L) { return LIB_PIED.some(function (x) { return (vr(L, x[0], '300') || 0) > 0; }); }],
  ['prescripteurs', 'Mesurer la part de vos ordonnances venant des prescripteurs voisins', function (L) { return (vr(L, 'presc_total', '300') || 0) > 0; }],
  ['fermeture', 'Regarder quelles voisines recueilleraient vos habitants si vous fermiez', function () { return true; }],
  ['quorum', 'Suivre la population de la commune face aux seuils du quorum', function () { return true; }],
  ['regles', 'Avant tout déménagement, demander à l’ARS sa lecture', function () { return true; }],
  ['robot', 'Robot : relever vos boîtes par jour et vos plans avant tout devis', function () { return true; }],
  ['pda1', 'Savoir quelles officines livrent aujourd’hui les EHPAD voisins', function (L) { return (vz(L, 'ehpad_nb', '15') || 0) > 0; }],
  ['locaux', 'Vérifier que votre espace confidentiel répond au texte des tests', function () { return true; }]];
function pPlan(L, N) {
  var a = ACTIONS.filter(function (x) { return N[x[0]] && x[2](L); });
  if (!a.length) return null;
  return page('plan', CH.agir, titreOk(cap(motF(a.length)) + ' ' + pl(a.length, 'action', 'actions') + ' à cocher.'), [{ t: 'plan', actions: a.map(function (x) { return { texte: typeof x[1] === 'function' ? x[1](L) : x[1], page: N[x[0]], cle: x[0] }; }) }], { donnees: [a.length], renvois: a.map(function (x) { return x[0]; }) });
}

var SRC_COURT = { isochrone: 'IGN, zones de 5, 10 et 15 minutes en voiture', carreaux: 'INSEE, Filosofi : âges, revenus (carrés de 200 m)', rp2023: 'INSEE, recensement de la population', histo: 'INSEE, séries historiques de population', tourisme: 'INSEE, hébergements touristiques', bpe_sante: 'INSEE, Base permanente des équipements (santé)',
  bpe_commerce: 'INSEE, Base permanente des équipements (commerces)', finess: 'Ministère de la Santé, FINESS', sitadel: 'Sitadel, logements autorisés', zonage: 'ARS, zonage des médecins', ameli: 'Assurance Maladie, âge des généralistes', quorum: 'Code de la santé publique L5125-4 (quorum)',
  bodacc: 'BODACC, ventes de fonds', annuaire: 'Annuaire des entreprises (INSEE, INPI)', rpps: 'Annuaire Santé (RPPS)', education: 'Éducation nationale, annuaire', qpv: 'ANCT, quartiers prioritaires', osm: 'OpenStreetMap, contributeurs', groupement: 'Relevé des groupements de pharmacies', calcul_d: 'Nos calculs',
  houot: 'Houot, thèse', labart: 'Labart, thèse', apl: 'DREES, accessibilité potentielle localisée (APL)', moniteur_pda_2026: 'Le Moniteur des pharmacies, PDA en officine', moniteur_pda_2025: 'Le Moniteur des pharmacies, PDA : 10 chiffres', lesne: 'Lesne, thèse', prevost: 'Prévost, thèse', insee_pop_historique: 'INSEE, séries historiques de population', csp: 'Code de la santé publique L5125-3 à L5125-6-1 (transfert)', csp_locaux: 'Code de la santé publique R. 5125-33-13 (locaux)', drees_depenses: 'DREES, dépenses de santé', drees_comptes: 'DREES, comptes de la santé', gammes: 'Règles « gamme proposée »', csp_regroupement: 'Code de la santé publique L5125-5' };
/* sources lues par les pages présentes (valeurs du bloc + textes de loi, APL, Moniteur cités dans les pages) */
var SRC_PAGE = { generalistes: ['apl'], pda2: ['moniteur_pda_2026'], regles: ['csp'], quorum: ['csp'], regroupement: ['csp_regroupement'], locaux: ['csp_locaux'] };
function sourcesUtilisees(L, present) {
  var ids = {};
  Object.keys(SRC_PAGE).forEach(function (pg) { if (present && present[pg]) SRC_PAGE[pg].forEach(function (i) { ids[i] = 1; }); });
  /* une source n'est listée que si une page imprimée s'en sert : valeur d'un bloc dont la page est présente (NSP_PAGE ; bloc sans correspondance : gardé, dans le doute),
     et, pour les lignes « à pied », seulement celles que la page imprime (Saint-Louis : les gares ne sont pas imprimées, la SNCF n'est pas citée) */
  var pied = present && present.pied, lignesPied = {}, ecoleDite = false;
  if (pied) pied.contenus.forEach(function (c) { if (c.t === 'pied') c.lignes.forEach(function (l) { lignesPied[l.id] = 1; }); else if (c.t === 'para') ecoleDite = true; });
  var enPied = {}; LIB_PIED.forEach(function (x) { enPied[x[0]] = 1; });
  (L.e.reponses || []).forEach(function (r) { (r.blocs || []).forEach(function (b) {
    var mp = NSP_PAGE[b.id]; if (present && mp && !mp.some(function (id) { return present[id]; })) return;
    (b.valeurs || []).forEach(function (v) { if (!v || !v.source_id) return;
      if (present && enPied[v.id] && !lignesPied[v.id] && !(ecoleDite && /^pied_(ecole|college|lycee)$/.test(v.id))) return;
      ids[v.source_id] = 1; }); }); });
  [['marche_en_euros', 'marche'], ['projection_2028', 'evolution'], ['evolution_rayons_nationale', 'rayons']].forEach(function (k) { if (present && !present[k[1]]) return; ((L.e[k[0]] || {}).source_ids || []).forEach(function (i) { ids[i] = 1; }); });
  ids.isochrone = 1;
  /* une source CITÉE par le texte d'une page imprimée (« Lesne 2021 », « Le Moniteur des pharmacies, 17 novembre 2025 ») figure dans la liste, qu'une valeur s'en serve ou non */
  if (present) {
    var corpus = Object.keys(present).filter(function (k) { return present[k] && present[k].contenus; }).map(function (k) { return JSON.stringify(present[k].contenus); }).join(' ').replace(/[\u00a0\u202f]/g, ' ');
    Object.keys(L.src).forEach(function (i) {
      var s = L.src[i], nom = String(s.nom || ''), cle = null, m;
      if (/Moniteur des pharmacies/.test(nom) && s.millesime) { cle = 'Moniteur des pharmacies, ' + s.millesime; }
      else if ((m = /^([A-ZÉ][\wéèëï-]+) (\d{4})\b/.exec(nom))) cle = m[1] + ' ' + m[2];
      if (cle && corpus.indexOf(cle) >= 0) ids[i] = 1;
    });
  }
  var out = [];
  Object.keys(ids).forEach(function (i) {
    var s = L.src[i]; if (!s) return; if (i === 'calcul_d') return;
    var nom = SRC_COURT[i] || texte(s.nom).split(' (')[0].split(' ; ')[0];
    nom = nom.replace(/calcul[s]? maison/ig, 'Nos calculs').replace(/Collecte interne/g, 'Relevé');
    out.push({ nom: nom, date: texte(s.millesime || '').replace(/^fichier du /, 'fichier du ') });
  });
  var parNom = {}; out.forEach(function (o) { if (!parNom[o.nom] || o.date.length < parNom[o.nom].date.length) parNom[o.nom] = o; }); out = out.filter(function (o) { return parNom[o.nom] === o; });      // une source = une ligne (même nom : la date la plus courte, jamais le commentaire de millésime)
  var loi = out.filter(function (o) { return /^Code de la santé publique/.test(o.nom); });      // les textes de loi tiennent sur UNE ligne (la page doit tenir sur une feuille)
  if (loi.length > 1) { var ref = loi.filter(function (o) { return /L5125-3 à L5125-6-1/.test(o.nom); })[0] || loi[0]; out = out.filter(function (o) { return loi.indexOf(o) < 0; }); out.push({ nom: 'Code de la santé publique : quorum, transfert, regroupement, locaux', date: ref.date }); }
  out.push({ nom: 'Nos calculs', date: 'du ' + (L.m.date_calcul_etude || '') });
  return out.sort(function (a, b) { return a.nom < b.nom ? -1 : 1; });
}
function pSources(L, present) {
  var S = sourcesUtilisees(L, present); if (!S.length) return null;
  return [page('sources', CH.agir, 'Sources, une par ligne, avec leur date.', [{ t: 'sources', items: S.slice(0, 26) }, S.length > 26 ? { t: 'sources', items: S.slice(26, 52) } : null,
    note('« Pharmacies étudiées » : l’ensemble des études calculées en France. Les habitants sont comptés par carrés de 200 m ; les chiffres d’avant 2023 sont des estimations. Notre lecture des textes sur le transfert et les locaux n’est pas un conseil juridique : l’ARS décide.')], { donnees: [] })];
}

var NSP_TITRES = { ages: 'Âges fins', aines_seuls: '80 ans et plus seuls', revenus: 'Revenus', actifs_passage: 'Actifs de passage', population_ete: 'Population d’été', qpv: 'Quartier prioritaire', gamme_proposee: 'Gammes', zone_naturelle: 'Zone naturelle', si_elle_fermait: 'Si une pharmacie fermait',
  prescripteurs: 'Prescripteurs', msp_cs: 'Maisons et centres de santé', zonage_ars: 'Zonage des médecins', generalistes_60: 'Généralistes de 60 ans et plus', logements_autorises: 'Logements autorisés', emplacement_pied: 'Emplacement à pied', concurrentes: 'Les pharmacies voisines',
  quorum: 'Quorum', regles_transfert: 'Règles de transfert', zones_mal_desservies: 'Accès aux pharmacies alentour', robot_profil: 'Profil face aux robots', robot_roi: 'Retour sur investissement', pda_volume: 'EHPAD et places', achat_fonds: 'Date d’achat du fonds',
  capacite_investir: 'Résultat et endettement', place_regagnee: 'Place regagnée', locaux_missions: 'Locaux et réglementation' };
/* « Ce qu'on ne sait pas » : seulement les sujets qui ont une page dans CE dossier ; les autres sont regroupés en une ligne qui le dit (« absent de nos données » ≠ « n'existe pas »). */
var NSP_PAGE = { ages: ['ages'], aines_seuls: ['seuls'], revenus: ['revenus'], actifs_passage: ['emplois'], population_ete: ['ete'], qpv: ['emplois'], gamme_proposee: ['gammes', 'grille', 'regles8'], zone_naturelle: ['naturelle'], si_elle_fermait: ['fermeture'],
  prescripteurs: ['prescripteurs'], msp_cs: ['prescripteurs'], zonage_ars: ['generalistes'], generalistes_60: ['generalistes'], logements_autorises: ['essentiel'], emplacement_pied: ['pied'], concurrentes: ['tableau', 'carte'], quorum: ['quorum'], regles_transfert: ['regles'],
  zones_mal_desservies: ['mal_desservies'], robot_profil: ['robot'], robot_roi: ['roi'], pda_volume: ['pda1', 'pda2'], achat_fonds: [], capacite_investir: ['agencement'], place_regagnee: [], locaux_missions: ['locaux'] };
/* Une page imprimée affiche-t-elle des horaires ou l'ouverture le dimanche d'une pharmacie ? Lu sur le CONTENU des pages présentes, jamais sur un code de page.
   La ligne du plan « placer vitrine et horaires » est un conseil, pas un horaire affiché : écartée. Sans `present` (appel hors fabrication) : on garde la phrase, dans le doute. */
function horairesImprimes(present) {
  if (!present) return true;
  var corpus = Object.keys(present).filter(function (k) { return present[k] && present[k].contenus && k !== 'nsp' && !/^nsp\d/.test(k); }).map(function (k) { return JSON.stringify(present[k].contenus); }).join(' ').replace(/[\u00a0\u202f]/g, ' ')
    .replace(/vitrine et horaires/g, '');
  return /dimanche|horaires?\b|\b\d{1,2} ?h ?\d{0,2} ?(-|–|à) ?\d{1,2} ?h/i.test(corpus);
}
/* Une formule (« sans groupement ») est-elle écrite dans une page imprimée autre que « Ce qu'on ne sait pas » ? */
function formuleImprimee(present, f) {
  if (!present) return true;
  var corpus = Object.keys(present).filter(function (k) { return present[k] && present[k].contenus && !/^nsp/.test(k); }).map(function (k) { return JSON.stringify(present[k].contenus); }).join(' ').replace(/[\u00a0\u202f]/g, ' ').toLowerCase();
  return corpus.indexOf(f) >= 0;
}
function nspItems(L, present) {
  var o = [], vus = {}, absents = [];
  (L.e.reponses || []).forEach(function (r) { (r.blocs || []).forEach(function (b) {
    var mp = NSP_PAGE[b.id];
    if (mp && present && !mp.some(function (id) { return present[id]; })) { if (mp.length && b.etat !== 'renvoi' && NSP_TITRES[b.id] && absents.indexOf(NSP_TITRES[b.id]) < 0) absents.push(NSP_TITRES[b.id]); return; }
    var t = b.ne_sait_pas; if (typeof t !== 'string' || !t.trim() || b.etat === 'renvoi') return; t = texte(t);
    if (!horairesImprimes(present)) t = t.replace(/Horaires et dimanche viennent de bénévoles OpenStreetMap, parfois anciens\s*;?\s*/, '');      // 30/11 (restes n° 6) : la phrase ne vaut que si une page imprimée AFFICHE des horaires
    if (!formuleImprimee(present, 'sans groupement')) t = t.replace(/«\s*sans groupement\s*»[^.]*\.?\s*/, '');      // 2e tour (e) : la formule ne renvoie à rien si aucune page ne la porte
    t = t.trim(); if (!t) return;
    if (vus[t]) return; vus[t] = 1; o.push({ t: NSP_TITRES[b.id] || texte(b.titre || b.id), x: t }); }); });
  [['projection_2028', null], ['evolution_rayons_nationale', 'Rayons : ventes de votre zone'], ['regroupement_rachat', null]].forEach(function (k) {
    var x = L.e[k[0]] && L.e[k[0]].ne_sait_pas; if (k[1] && typeof x === 'string' && x.trim()) o.push({ t: k[1], x: texte(x) });
  });
  absents = absents.filter(function (t) { return !(L.limites || []).some(function (l) { return l.t === t; }); });      // déjà dit par la limite d'une page omise
  (L.limites || []).forEach(function (l) { o.push({ t: l.t, x: l.x }); });
  if (absents.length) o.push({ t: 'Sujets sans page dans ce dossier', x: 'Pour votre pharmacie, le dossier ne présente pas : ' + absents.join(' ; ') + '. ' + (absents.length === 1 ? 'Pour ce sujet' : 'Pour ces sujets') + ', la donnée utile manque ou n’apporte rien à dire : « absent de nos données » ne veut pas dire « n’existe pas ».' });
  return o;
}
function pNsp(L, present) {
  var items = nspItems(L, present); if (!items.length) return null;
  var pages = [], cur = [], len = 0, BUD = 3000;
  items.forEach(function (it) { var l = it.t.length + it.x.length + 60; if (cur.length && (len + l > BUD || cur.length >= 18)) { pages.push(cur); cur = []; len = 0; } cur.push(it); len += l; });
  if (cur.length) pages.push(cur);
  return pages.map(function (p, i) { return page(i === 0 ? 'nsp' : 'nsp' + (i + 1), CH.agir, 'Ce qu’on ne sait pas, sujet par sujet' + (i ? ' (suite).' : '.'), [{ t: 'nsp', items: p }], { donnees: [], nsp: true }); });
}

/* dernière page : la marque est lue dans l'argument, jamais écrite ici */
function pFin(L, marque) {
  var m = marque && typeof marque === 'object' ? marque : {};
  var q = [['Vos mètres de rayon.', 'Aucune donnée publique ne dit votre surface de vente ni la place de chaque rayon.'], ['Votre été au comptoir.', 'Les lits de vacances disent la capacité d’accueil, pas les visites que vous recevez.'], ['Votre arrière-boutique.', 'Réception, rangement, stock, préparation des doses : cela se mesure sur place.'], ['Où iront les nouveaux habitants.', 'Un permis accordé n’est ni un logement livré, ni un patient.']];
  return page('fin', CH.agir, 'Ce que les chiffres ne disent pas.', [{ t: 'fin', questions: q.map(function (x) { return { s: x[0], p: x[1] }; }), contact: { marque: texte(m.marque || ''), interlocuteur: texte(m.interlocuteur || ''), tel: texte(m.tel || ''), mail: texte(m.mail || '') } },
    note('Les comparaisons « pharmacies étudiées » portent sur l’ensemble des études calculées en France. Les sources et leurs dates sont page ')], { donnees: [], sombre: true });
}

function pCouverture(L, marque) {
  return page('couverture', '', nomPharmacie(L), [{ t: 'couverture', date: 'Étude de zone, au ' + dateEtude(L), nom: nomPharmacie(L), adresse: officiel(texte(L.m.adresse || '')), marque: marque && marque.marque ? texte(marque.marque) : '' }], { sombre: true, donnees: [] });
}

function pEssentiel(L, N) {
  var zk = L.zk, z = L.z[zk]; if (!nombre(z.part_65_plus)) return null;
  var items = [], sa = L.V.g_saison, gps = L.V.part_secondaires;
  var rep = L.rep.part_65_10;
  items.push({ fig: pc(z.part_65_plus), s: 'ont 65 ans ou plus à ' + zk + NB + 'minutes.', p: zk === '10' && rep && nombre(rep.centile_national) ? (rep.centile_national >= 50 ? 'Plus que chez ' + n0(cp(rep.centile_national)) + NB + '% des pharmacies étudiées en France.' : 'Moins que chez ' + n0(cp(100 - rep.centile_national)) + NB + '% des pharmacies étudiées en France.') : 'Habitants de la zone de ' + zk + NB + 'minutes.' });
  if (sa && sa.declenche && gps && nombre(gps.valeur)) items.push({ fig: pc(gps.valeur), s: 'des logements sont des résidences secondaires.', p: 'À ' + L.m.commune + ', la saison change l’échelle de la commune.'.replace('À ' + L.m.commune, aCommune(L.m.commune).replace(/^./, function (c) { return c.toUpperCase(); })) });
  else items.push({ fig: n0(z.habitants), s: pl(z.habitants, 'habitant à moins de ' + zk, 'habitants à moins de ' + zk) + NB + 'minutes.', p: z.habitants < 1000 ? 'Une zone peu peuplée : les chiffres de cette étude restent des ordres de grandeur.' : 'Population 2023 recalée sur les carrés de 200 m.' });
  var zz = (L.e.zones || {})[zk] || {}, lg = zz.logements_autorises_2023_2026, cm = ((zz.chiffres || {}).communes || []).filter(Boolean);
  if (nombre(lg) && cm.length) items.push({ fig: n0(lg), s: pl(lg, 'logement autorisé', 'logements autorisés') + ' depuis 2023 ' + (cm.length === 1 ? aCommune(cm[0]) : cm.length <= 4 ? cm.map(aCommune).join(', ').replace(/, ([^,]*)$/, ' et $1') : 'dans ' + n0(cm.length) + NB + 'communes de la zone') + '.', p: cm.length > 4 ? 'Communes : ' + cm.slice(0, 6).join(', ') + (cm.length > 6 ? ' et ' + n0(cm.length - 6) + ' ' + pl(cm.length - 6, 'autre', 'autres') : '') + '.' : 'Permis de construire accordés (Sitadel), depuis 2023.' });
  if (L.repli) items = items.slice(0, 3);
  var titre = z.part_65_plus >= 35 ? 'Des habitants âgés, ' + (sa && sa.declenche ? 'un été à part, ' : '') + 'des chiffres à lire de près.' : 'Votre zone en trois chiffres.';
  if (z.part_65_plus >= 35) titre = sa && sa.declenche ? 'Des habitants âgés et un été à part.' : 'Des habitants âgés autour de vous.'; else titre = 'Votre zone en trois chiffres.';
  var T = L.R.transfert && L.R.transfert.verdict && L.R.transfert.verdict.code, ex = val(L, 'q_exist'), au = val(L, 'q_autorisees'), bd = null;
  if (T === 'aucune_place') bd = bande('Transfert : pas de place ouverte dans la commune', ex != null && au != null && lectureQuorum(L).phrase ? lectureQuorum(L).phrase + ' Selon notre lecture de la loi, aucune autre ne peut arriver d’une autre commune par transfert.' : ex != null && au != null ? cap(motF(ex)) + ' ' + pl(ex, 'pharmacie en place', 'pharmacies en place') + ' pour ' + motF(au) + ' autorisée' + (au > 1 ? 's' : '') + '. Selon notre lecture de la loi, aucune autre ne peut arriver d’une autre commune par transfert.' : 'Selon notre lecture de la loi, aucune pharmacie ne peut arriver d’une autre commune par transfert.');
  else if (T === 'place_ouverte') bd = bande((function () { var qa = val(L, 'q_autorisees'), qe = val(L, 'q_exist'), np = qa != null && qe != null ? qa - qe : null;   // 30/11 : Aubervilliers 20 - 17 = trois places
      return np > 1 ? 'Transfert : ' + mot(np) + ' places sont ouvertes dans la commune' : 'Transfert : une place est ouverte dans la commune'; })(), 'Le quorum légal autorise plus de pharmacies que celles en place. Le détail est page ' + (N.quorum || '') + '.');
  else if (T === 'place_possible') bd = bande('Transfert : une place pourrait s’ouvrir', 'La population de la commune approche un seuil du quorum. Le détail est page ' + (N.quorum || '') + '.');
  var np = N.plan;
  return page('essentiel', '', titreOk(titre), [cols(items), bd, L.repli ? note(repliTexte(L)) : null, np ? para('Le détail suit, un sujet par page. Vos ' + (N.plan_n ? mot(N.plan_n) + ' ' : '') + 'actions à cocher sont page' + NB + np + '.') : para('Le détail suit, un sujet par page.')],
    { donnees: [z.part_65_plus, z.habitants, lg, gps && gps.valeur, rep && cp(rep.centile_national), rep && cp(100 - rep.centile_national)] });
}

function pSommaire(L, pagesList) {
  var chs = [], ordre = [CH.pied, CH.patients, CH.place, CH.transfert, CH.outils, CH.agir];
  ordre.forEach(function (nom) {
    var ps = pagesList.filter(function (p) { return p.chapitre === nom && !/^nsp\d/.test(p.id); });
    if (ps.length) chs.push({ nom: nom, du: ps[0].num, au: pagesList.filter(function (p) { return p.chapitre === nom; }).slice(-1)[0].num, items: ps.map(function (p) { return { texte: TOPICS[p.id] || p.id, page: p.num }; }) });
  });
  return { t: 'sommaire', chapitres: chs };
}

/* ================================================================ assemblage ================================================================ */
/* UN seul critère : une page dont tout le contenu dit « non connu » (le builder la marque `limite`) n'est pas imprimée ; sa limite passe dans « Ce qu'on ne sait pas » (L.limites), et le sommaire, le plan et les numéros la suivent. */
function limiteSeule(p) { return !!(p && p.limite); }
function pages(etude, marque, opts) {
  if (!formatNouveau(etude)) throw new Error(MSG_ANCIEN);
  if (horsHexagone(etude)) throw new Error(MSG_HORS);
  if (!etude.meta || !etude.zones || !etude.zones['10']) throw new Error('Étude incomplète : zones de trajet absentes.');
  opts = opts || {};
  var L = lire(etude); L.zk = opts.zone === '5' || opts.zone === '15' ? opts.zone : '10'; zoneAssezPeuplee(L); L.zc = opts.zone ? L.zk : '15';   // carte, tableau des voisines et EHPAD : tout le périmètre de 15 minutes dans le PDF
  var N = {};
  // 1re passe : toutes les pages hors renvois ; 2e passe : les pages à renvois (essentiel, regles8, plan, sommaire) reçoivent les numéros
  var corps = [pPied(L), pAges(L), pEvolution(L), pMarche(L), pRevenus(L), pEte(L), pSeuls(L), pEmplois(L), pGammes(L), pGrille(L), pRegles8(L, 0), pRayons(L),
    pNaturelle(L), pFermeture(L), pCarte(L), pTableau(L), pPrescripteurs(L), pGeneralistes(L), pReperes(L),
    pQuorum(L), pRegles(L), pMal(L), pRegroupement(L), pRobot(L), pRoi(L), pEhpad1(L), pEhpad2(L), pLocaux(L), pAgencement(L)].filter(Boolean);
  L.limites = corps.filter(limiteSeule).map(function (p) { return p.limite; }); corps = corps.filter(function (p) { return !limiteSeule(p); });
  var presentes = {}; corps.forEach(function (p) { presentes[p.id] = p; }); presentes.essentiel = 1;
  var fin = [pNsp(L, presentes) || [], [pFin(L, marque)]];
  var plan = [{ id: 'plan' }], src = pSources(L, presentes) || [];
  var liste = [{ id: 'couverture' }, { id: 'essentiel' }, { id: 'sommaire' }].concat(corps, plan, src, fin[0], fin[1]);
  liste.forEach(function (p, i) { N[p.id] = i + 1; });
  var nPlan = ACTIONS.filter(function (x) { return N[x[0]] && x[2](L); }).length;
  N.plan_n = nPlan;
  var sansPlan = nPlan === 0;
  var P = [pCouverture(L, marque), pEssentiel(L, sansPlan ? Object.assign({}, N, { plan: 0 }) : N), { id: 'sommaire', chapitre: '', titre: 'Votre étude en chapitres.', contenus: [], sans_pied: false }]
    .concat(corps.map(function (p) { return p.id === 'regles8' ? pRegles8(L, N.gammes) : p; }));
  if (!sansPlan) P.push(pPlan(L, N));
  P = P.concat(src, fin[0], fin[1]);
  P = P.filter(Boolean);
  P.forEach(function (p, i) { p.num = i + 1; });
  // les pages réellement présentes : renumérote si le plan est vide
  var M = {}; P.forEach(function (p) { M[p.id] = p.num; });
  var plan2 = P.filter(function (p) { return p.id === 'plan'; })[0];
  if (plan2) { plan2.contenus[0].actions = ACTIONS.filter(function (x) { return M[x[0]] && x[2](L); }).map(function (x) { return { texte: typeof x[1] === 'function' ? x[1](L) : x[1], page: M[x[0]], cle: x[0] }; }); plan2.titre = titreOk(cap(motF(plan2.contenus[0].actions.length)) + ' ' + pl(plan2.contenus[0].actions.length, 'action', 'actions') + ' à cocher.'); plan2.donnees = [plan2.contenus[0].actions.length]; }
  var ess = P.filter(function (p) { return p.id === 'essentiel'; })[0];
  if (ess) { var last = ess.contenus[ess.contenus.length - 1]; if (last && last.t === 'para') last.texte = M.plan ? 'Le détail suit, un sujet par page. Vos ' + mot(plan2.contenus[0].actions.length) + ' actions à cocher sont page' + NB + M.plan + '.'.replace('Vos un ', 'Votre ') : 'Le détail suit, un sujet par page.'; if (plan2 && plan2.contenus[0].actions.length === 1) last.texte = 'Le détail suit, un sujet par page. Votre action à cocher est page' + NB + M.plan + '.'; }
  var som = P.filter(function (p) { return p.id === 'sommaire'; })[0]; som.contenus = [pSommaire(L, P)]; som.chapitre = ''; som.donnees = [];
  var fin2 = P[P.length - 1];
  if (fin2 && fin2.id === 'fin') { var nt = fin2.contenus[fin2.contenus.length - 1]; nt.texte = nt.texte + (M.sources || '') + '.'; }
  P.forEach(function (p) { if (p.id === 'regles8' && M.gammes) { var nn = p.contenus[p.contenus.length - 1]; if (nn && nn.t === 'note') nn.texte = nn.texte.replace(/\(voir page 0\)/, '(voir page ' + M.gammes + ')'); } });
  var total = P.length;
  return P.map(function (p) { var q = profond(p, typo); q.num = p.num; q.total = total; q.nom = nomPharmacie(L); return q; });
}

var API = { dateDossier: dateDossier, formuleImprimee: formuleImprimee, officiel: officiel, cp: cp, horairesImprimes: horairesImprimes, pages: pages, pret: pret, formatNouveau: formatNouveau, deCommune: deCommune, aCommune: aCommune, esc: esc, typo: typo, texte: texte, taux: taux, MSG_ANCIEN: MSG_ANCIEN, MSG_HORS: MSG_HORS, horsHexagone: horsHexagone, TOPICS: TOPICS, nomPharmacie: nomPharmacie, n0: n0, n1: n1, pc: pc, mot: mot, montant: montant, arrondiSomme: arrondiSomme, titreEmplois: titreEmplois, EFFECTIF_MIN: EFFECTIF_MIN, MARCHE_KMH: MARCHE_KMH, minPied: minPied, dureePied: dureePied };
if (typeof window !== 'undefined') window.ETUDE_DOSSIER_PUR = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
