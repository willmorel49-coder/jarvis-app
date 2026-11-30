/* moyenne-escale.test.mjs — les commerciaux Escale se comparent à la moyenne d'ESCALE (30/11/2026)
 *
 * Trois choses à tenir :
 *  1. V2.moyNom / V2.moyTxt : « Intégral » devient « Escale » dans l'espace Escale seulement ; espace Intégral = texte inchangé ;
 *  2. V2.moyenneEscaleAppliquer : fichier de marge COMPLET lu dans l'espace Escale = moyennes d'escaleMoy à la place de celles du réseau
 *     (escaleMoy absent = moyenne retirée, jamais affichée sous un libellé Escale) ; un jeu déjà découpé pour Escale n'est pas touché ;
 *  3. les écrans : chaque libellé de ces moyennes passe par moyTxt (aucune phrase « moyenne Intégral » écrite en dur à côté) ;
 *  4. (30/11/2026 nuit) moyTxt suit les moyennes du FICHIER DE MARGE : « Escale » aussi dans l'espace Intégral pour un compte qui reçoit un
 *     jeu Escale (V2.jeuEscale = règle de decouper_par_commercial.py) ; les moyennes tirées des VENTES passent par moyTxtVentes (espace seul),
 *     dont le bloc Produits du Pilotage (« Le réseau Intégral » sur des ventes bornées à Escale).
 * Toutes les données ci-dessous sont INVENTÉES. On exécute le code livré (v2-boot.js), pas une copie.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const RACINE = dirname(dirname(fileURLToPath(import.meta.url)));
const DIR = join(RACINE, 'crm', 'v2');
const lire = (f) => readFileSync(join(DIR, f), 'utf8');

const BOOT = lire('v2-boot.js');
const i = BOOT.indexOf('V2.jeuEscale = function');
const FIN = 'MC._moyEscale = true;\n  };';
const j = BOOT.indexOf(FIN, i);
assert.ok(i > 0 && j > i, 'bloc jeuEscale / moyNom / moyTxt / moyenneEscaleAppliquer introuvable dans v2-boot.js');
const SRC = BOOT.slice(i, j + FIN.length);

function monde(escale, marge, user) {
  const win = { V2_BRAND: escale ? { escale: true } : { name: 'JARVIS Pharma' }, MARGE_CLIENTS: marge };
  const V2 = { ESCALE_COMMS: ['Guy', 'Tiffany', 'Philippe', 'Germain'], user };
  new Function('V2', 'window', SRC)(V2, win);
  return { V2, win };
}
const complet = () => ({
  c: ['Guy', 'Pauline G.'], o: ['A'], r: [],
  livraison: { cout: 20, moy: { n: 2112, jm: 3.3 } },
  pilotageMoy: { f: { x: { n: 2112 } }, couv: {} },
  produitsMoy: { secteurs: 27 },
  escaleMoy: { livraison: { cout: 20, moy: { n: 482, jm: 2.1 } }, pilotageMoy: { f: { x: { n: 482 } }, couv: {} }, produitsMoy: { secteurs: 4 } },
});

test('moyNom et moyTxt : Escale dans l\'espace Escale, rien ne change dans l\'espace Intégral', () => {
  const e = monde(true).V2, t = monde(false).V2;
  assert.equal(e.moyNom(), 'Escale');
  assert.equal(t.moyNom(), 'Intégral');
  const phrases = ['Mon secteur comparé à la moyenne Intégral', 'Moy. Intégral', 'Secteur moyen Intégral', 'Réseau Intégral',
    ' · par client, sur tout le réseau Intégral', 'Un client Intégral achète en moyenne pour', ', Moyenne Intégral du réseau'];
  for (const p of phrases) {
    assert.equal(t.moyTxt(p), p, 'espace Intégral : texte identique');
    assert.equal(e.moyTxt(p), p.replace(/Intégral/g, 'Escale'));
    assert.ok(!/Intégral/.test(e.moyTxt(p)), p);
  }
});

test('fichier complet dans l\'espace Escale : moyennes d\'Escale à la place de celles du réseau', () => {
  const { V2, win } = monde(true, complet());
  V2.moyenneEscaleAppliquer();
  const M = win.MARGE_CLIENTS;
  assert.equal(M.livraison.cout, 20, 'le coût de livraison est gardé');
  assert.equal(M.livraison.moy.n, 482);
  assert.equal(M.pilotageMoy.f.x.n, 482);
  assert.equal(M.produitsMoy.secteurs, 4);
  assert.ok(!('escaleMoy' in M), 'escaleMoy ne reste pas en mémoire');
  assert.ok(!JSON.stringify(M).includes('2112') && !JSON.stringify(M).includes('27'), 'aucune valeur du réseau ne reste');
  V2.moyenneEscaleAppliquer();   // une seconde fois : sans effet
  assert.equal(M.livraison.moy.n, 482);
});

test('escaleMoy absent (ou en partie) : la moyenne du réseau est RETIRÉE, jamais montrée sous un libellé Escale', () => {
  const sans = complet(); delete sans.escaleMoy;
  const a = monde(true, sans); a.V2.moyenneEscaleAppliquer();
  assert.equal(a.win.MARGE_CLIENTS.livraison.cout, 20);
  assert.ok(!a.win.MARGE_CLIENTS.livraison.moy && !a.win.MARGE_CLIENTS.pilotageMoy && !a.win.MARGE_CLIENTS.produitsMoy);
  const part = complet(); delete part.escaleMoy.pilotageMoy;
  const b = monde(true, part); b.V2.moyenneEscaleAppliquer();
  assert.equal(b.win.MARGE_CLIENTS.livraison.moy.n, 482);
  assert.ok(!b.win.MARGE_CLIENTS.pilotageMoy);
  assert.equal(b.win.MARGE_CLIENTS.produitsMoy.secteurs, 4);
});

test('jeu déjà découpé pour Escale (seulement des prénoms Escale) : les valeurs d\'Escale sont déjà là, on n\'y touche pas', () => {
  const jeu = { c: ['Guy', 'Tiffany'], o: ['A'], r: [], livraison: { cout: 20, moy: { n: 482 } }, pilotageMoy: { f: {}, couv: {} }, produitsMoy: { secteurs: 4 } };
  const { V2, win } = monde(true, jeu); V2.moyenneEscaleAppliquer();
  assert.equal(win.MARGE_CLIENTS.livraison.moy.n, 482);
  assert.ok(win.MARGE_CLIENTS.pilotageMoy && win.MARGE_CLIENTS.produitsMoy);
});

test('espace Intégral : le fichier de marge n\'est pas touché (escaleMoy compris)', () => {
  const m = complet(), avant = JSON.stringify(m);
  const { V2, win } = monde(false, m); V2.moyenneEscaleAppliquer();
  assert.equal(JSON.stringify(win.MARGE_CLIENTS), avant);
});

test('le chargement de « margeclients » appelle l\'application juste après bridge()', () => {
  assert.match(BOOT, /bridge\(\);\n\s*if \(k === 'margeclients'\) V2\.moyenneEscaleAppliquer\(\);/);
  // 30/11/2026 soir : marge-clients.js est un fichier PROTÉGÉ, chargé par texteProtege → poserTexte → bridge() : l'appel doit y être aussi
  // (preuve WebKit en production : sans lui, MARGE_CLIENTS._moyEscale restait absent).
  const prot = BOOT.indexOf('texteProtege(PROTEGES[k], V, function (texte) {');
  assert.ok(prot > 0, 'chargement des fichiers protégés introuvable');
  const bloc = BOOT.slice(prot, BOOT.indexOf('loaded[src] = true;', prot));
  assert.match(bloc, /bridge\(\);[\s\S]*?if \(k === 'margeclients'\) V2\.moyenneEscaleAppliquer\(\);[\s\S]*?TEMOIN\[k\]/);
});

test('écrans : tout libellé « moyenne Intégral » de la comparaison passe par moyTxt', () => {
  const fichiers = ['v2-pilotage.js', 'v2-accueil-cinq.js', 'v2-accueil-widgets.js', 'v2-comptoir.js'];
  // ces phrases parlent d'autre chose que de la moyenne de marge d'Escale (part de marché réseau, molécules, « rapporte à Intégral »)
  const autres = /prix net Intégral|part moyenne Intégral|moyenne Intégral \(|Tout le réseau Intégral|Le réseau Intégral vend|moyenne Intégral : <b>' \+ molPctP|le réseau Intégral'|'Le réseau Intégral'|à Intégral|la moyenne Intégral'\]|moyenne Intégral : nombre moyen|La moyenne Intégral par secteur|moyenne Intégral : ' \+ pmFr|moyenne Intégral'\]/;
  const nus = [];
  for (const f of fichiers) {
    lire(f).split('\n').forEach((l, n) => {
      if (/^\s*(\/\/|\/\*|\*)/.test(l)) return;
      if (!/(moyenne|Moyenne|Moy\.|Secteur moyen|Réseau Intégral|client Intégral)/.test(l) || !/Intégral/.test(l)) return;
      // on retire ce qui est déjà dans moyTxt('…') puis on cherche un « Intégral » resté nu
      const reste = l.replace(/\s\/\/ .*$/, '').replace(/moyTxt(?:Ventes)?\('(?:[^'\\]|\\.)*'\)/g, '');
      if (/Intégral/.test(reste) && !autres.test(reste)) nus.push(f + ':' + (n + 1) + ' ' + l.trim().slice(0, 120));
    });
  }
  assert.deepEqual(nus, []);
  for (const f of fichiers) assert.match(lire(f), /function moyTxt\(t\) \{ return V2\.moyTxt \? V2\.moyTxt\(t\) : t; \}/, f);
});

test('fiche : « national » devient « Escale » dans l\'espace Escale seulement (taux par tranche)', () => {
  const src = lire('v2-pharma.js');
  assert.match(src, /moyEscale\(\) \? 'Escale' : 'national'/);
  assert.match(src, /Escale : toutes les officines clientes d’Escale, mêmes mois/);
  assert.match(src, /national : toutes nos officines clientes, mêmes mois/);
});

// ── 30/11/2026 nuit ──────────────────────────────────────────────────────────────────────────────────────────────
test('jeuEscale : la règle de decouper_par_commercial.py (« Escale », ou des prénoms coupés sur « + », tous Escale)', () => {
  const { V2 } = monde(false);
  for (const c of ['Escale', 'Guy', 'Tiffany', 'Philippe', 'Germain', 'Guy+Tiffany', ' Guy + Germain ', 'Philippe+Germain+Guy+Tiffany']) assert.equal(V2.jeuEscale(c), true, c);
  for (const c of ['', '   ', '+', 'Karine', 'Guy+Karine', 'Karine+Guy', 'OPSO', 'Escale+Guy', 'guy', null, undefined]) assert.equal(V2.jeuEscale(c), false, String(c));
  // la règle Python, telle qu'elle est écrite : si elle change, ce test doit changer avec elle
  const py = readFileSync(join(RACINE, 'decouper_par_commercial.py'), 'utf8');
  assert.match(py, /parts = \[p\.strip\(\) for p in commercial\.split\('\+'\) if p\.strip\(\)\]\n\s+if commercial == 'Escale':\n\s+return set\(ESCALE_COMMS\)\n\s+return set\(parts\)/);
  assert.match(py, /if mes and set\(mes\) <= set\(ESCALE_COMMS\):\n\s+source = complet\.get\('escaleMoy'\) or \{\}/);
  assert.match(py, /ESCALE_COMMS = \['Guy', 'Tiffany', 'Philippe', 'Germain'\]/);
});

test('espace Intégral + jeu Escale (Guy…) : les moyennes du fichier de marge disent « Escale », celles des ventes « Intégral »', () => {
  const guy = monde(false, undefined, { commercial: 'Guy', jeuEscale: true }).V2;
  const karine = monde(false, undefined, { commercial: 'Karine', jeuEscale: false }).V2;
  const escale = monde(true, undefined, { commercial: '', jeuEscale: false }).V2;
  const p = 'Mon secteur comparé à la moyenne Intégral';
  assert.equal(guy.moyEscale(), true); assert.equal(guy.moyNom(), 'Escale');
  assert.equal(guy.moyTxt(p), 'Mon secteur comparé à la moyenne Escale');
  assert.equal(guy.moyTxtVentes(p), p, 'ventes du réseau (lignes « 0 », bloc T) dans l\'espace Intégral : texte inchangé');
  assert.equal(karine.moyEscale(), false); assert.equal(karine.moyTxt(p), p); assert.equal(karine.moyTxtVentes(p), p);
  assert.equal(escale.moyEscale(), true); assert.equal(escale.moyTxt(p), 'Mon secteur comparé à la moyenne Escale');
  assert.equal(escale.moyTxtVentes('Le réseau Intégral'), 'Le réseau Escale', 'espace Escale : ventes bornées à Escale');
  assert.equal(monde(false).V2.moyTxt(p), p, 'utilisateur pas encore connu : texte inchangé');
});

test('démarrage : jeuEscale posé sur le jeu réellement chargé (commJeu), jamais pour un compte qui voit tout', () => {
  assert.match(BOOT, /V2\.user\.jeuEscale = !!\(commProfil\.trim\(\) && !V2\.user\.voitTousReel && V2\.jeuEscale\(commJeu\)\);/);
  // même condition que le chargement du jeu, juste au-dessus
  assert.match(BOOT, /V2\._dossierVentesPret = \(commProfil\.trim\(\) && !V2\.user\.voitTousReel\)\n\s+\? dossierVentes\(commJeu\)[^\n]*\n[^\n]*\n\s+V2\.user\.jeuEscale = /);
});

test('libellés tirés des VENTES : moyTxtVentes (bloc Produits, part moyenne, molécules par secteur)', () => {
  const pil = lire('v2-pilotage.js'), cpt = lire('v2-comptoir.js');
  assert.match(pil, /nom: monSecteur \? 'Mon secteur' : moyTxtVentes\('Le réseau Intégral'\),/, 'A : bloc Produits');
  assert.ok(!/'Le réseau Intégral'(?!\))/.test(pil.replace(/moyTxtVentes\('Le réseau Intégral'\)/g, '')), 'plus aucun « Le réseau Intégral » nu');
  for (const t of ["moyTxtVentes(' fois la moyenne Intégral')", "moyTxtVentes(R.moy ? 'Moyenne Intégral : nombre moyen de molécules", "moyTxtVentes(' · moyenne Intégral : ')"]) assert.ok(pil.includes(t), t);
  for (const t of ["moyTxtVentes('La part moyenne Intégral (')", "moyTxtVentes('<span>moyenne Intégral : <b>')"]) assert.ok(cpt.includes(t), t);
  for (const [f, src] of [['v2-pilotage.js', pil], ['v2-comptoir.js', cpt]]) assert.match(src, /function moyTxtVentes\(t\) \{ return V2\.moyTxtVentes \? V2\.moyTxtVentes\(t\) : t; \}/, f);
});

test('aucun libellé de moyenne figé au chargement du fichier (V2.user n\'est connu qu\'après)', () => {
  for (const f of ['v2-pilotage.js', 'v2-accueil-cinq.js', 'v2-accueil-widgets.js', 'v2-comptoir.js']) {
    const fige = lire(f).split('\n').filter((l) => /^ {2}var [^=]+= *moyTxt/.test(l) || /^ {4}\w+: \{ nom: moyTxt\(/.test(l));
    assert.deepEqual(fige, [], f);
  }
  assert.ok(!/PM_NOM|PM_MOY/.test(lire('v2-comptoir.js')));
  assert.match(lire('v2-accueil-widgets.js'), /secteur: \{ get nom\(\) \{ return moyTxt\('Mon secteur comparé à la moyenne Intégral'\); \}/);
  assert.match(lire('v2-pharma.js'), /function moyEscale\(\) \{ return V2\.moyEscale \? V2\.moyEscale\(\) : isEscale\(\); \}/);
});
