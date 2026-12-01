// 30/11/2026 — noms de groupements remis au propre (décisions de Will) : un seul nom par groupement, partout.
//   · Aelia n'existe plus (registre public : CO&PHARM, SIREN 520173113, dénomination changée le 22/09/2023) → « Co&Pharm » ;
//   · Lafayette = un seul nom (« Pharmacie Lafayette ») ; · Pharmagroup Santé = Pharma Group Santé (PGS) ;
//   · les laboratoires ne sont pas des groupements → « — » ; · 0 nom brut sans alias dans l'annuaire et chez les clientes.
// Fait tourner les vrais fichiers de données et la vraie V2.canonGrp (extraite de v2-app.js), sans réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import vm from 'node:vm';

const lire = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ctx = { window: {}, console }; ctx.window.window = ctx.window; vm.createContext(ctx);
vm.runInContext(lire('crm/v2/groupement-alias.js'), ctx);
vm.runInContext(lire('crm/v2/pharma-fr-data.js') + '\n;window.PHARMA_FR = window.PHARMA_FR || (typeof PHARMA_FR!=="undefined"?PHARMA_FR:null);', ctx);
vm.runInContext(lire('crm/v2/wml-officines-data.js') + '\n;window.WML_OFFICINES = WML_OFFICINES;', ctx);
const W = ctx.window, A = W.GRP_ALIAS;
// 01/12/2026 — points.json et groupements-data.js ne sont plus suivis par git (sortis du dépôt public, déposés dans le seau protégé) :
// au checkout de la CI ils n'existent pas. Les deux tests qui les lisent tournent quand le fichier est là (poste de Will, atelier) et sont ignorés sinon.
const sansFichier = (f) => existsSync(new URL('../' + f, import.meta.url)) ? false : 'fichier protégé absent du dépôt public : ' + f;
const POINTS = existsSync(new URL('../crm/v2/points.json', import.meta.url)) ? JSON.parse(lire('crm/v2/points.json')) : [];

// la vraie fonction de l'app
const ligne = lire('crm/v2/v2-app.js').split('\n').find((l) => l.includes('V2.canonGrp = function'));
assert.ok(ligne, 'V2.canonGrp introuvable dans v2-app.js');
const V2 = {}; vm.runInContext(ligne, Object.assign(ctx, { V2 }));
const canon = (g) => V2.canonGrp(g);
const cle = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

test('Aelia est Co&Pharm, sous toutes ses graphies', () => {
  for (const n of ['Aelia', 'AELIA', 'aelia', 'Groupement Aelia']) assert.equal(canon(n), 'Co&Pharm', n);
  assert.equal(canon('CO&PHARM'), 'Co&Pharm');
});
test('aucun nom canonique ne contient « Aelia » seul (« Aelia - ASPIC » → « — »)', () => {
  for (const v of new Set(Object.values(A))) assert.ok(!/aelia/i.test(v), v);
  assert.equal(canon('AELIA - ASPIC'), '—');
});
test('Lafayette : un seul nom', () => {
  const noms = new Set(['LAFAYETTE', 'Lafayette', 'Pharmacie Lafayette', 'LAF SANTE', 'Laf Santé'].map(canon));
  assert.deepEqual([...noms], ['Pharmacie Lafayette']);
});
test('Agir - Pharmacyal et Pharmacyal donnent un seul nom (Will, 30/11)', () => {
  const noms = new Set(['AGIR - PHARMACYAL', 'Agir - Pharmacyal', 'Pharmacyal', 'PHARMACYAL'].map(canon));
  assert.deepEqual([...noms], ['Pharmacyal']);
});

test('les deux graphies PGS donnent un seul nom', () => {
  const noms = new Set(['Pharmagroup Santé', 'PHARMAGROUP SANTE', 'PharmaGroupSanté', 'Pharma Group Santé (PGS)'].map(canon));
  assert.deepEqual([...noms], ['Pharma Group Santé (PGS)']);
});
test('les laboratoires ne sont pas des groupements', () => {
  for (const n of ['MYLAN', 'SANOFI', 'UPSA/SANOFI', 'BIOGARAN', 'EG LABO', 'SANDOZ']) assert.equal(canon(n), '—', n);
});
test('« — » reste « — » et le vide ne devient jamais un nom', () => {
  assert.equal(canon('—'), '—');
  assert.equal(canon(''), '');
});
test('0 nom brut sans alias dans l\'annuaire', () => {
  const D = W.PHARMA_FR, sans = new Set();
  D.p.forEach((p) => { const g = D.grp[p[3]]; if (g && g !== '—' && !A[cle(g)]) sans.add(g); });
  assert.deepEqual([...sans], []);
});
test('0 nom brut sans alias chez les clientes (WML)', () => {
  const sans = new Set();
  W.WML_OFFICINES.forEach((o) => { const g = String(o.groupement || '').trim(); if (g && g !== '—' && !A[cle(g)]) sans.add(g); });
  assert.deepEqual([...sans], []);
});
test('carte de France (points.json) : après canonisation, ni Aelia ni Lafayette seul', { skip: sansFichier('crm/v2/points.json') }, () => {
  const noms = new Set(POINTS.map((p) => canon(p[3] || '—')));
  assert.ok(!noms.has('Aelia') && !noms.has('Lafayette') && !noms.has('LAFAYETTE'));
  assert.ok(noms.has('Co&Pharm') && noms.has('Pharmacie Lafayette'));
});
test('le code branche bien la canonisation aux endroits qui lisaient les noms bruts', () => {
  assert.match(lire('crm/v2/v2-app.js'), /ensureGrp\(V2\.canonGrp\(g\)\)/);
  assert.match(lire('crm/v2/v2-carte-groupements.js'), /name = canonGrp\(name\)/);
  assert.match(lire('crm/v2/v2-boot.js'), /grpCanonBoot\(o\.groupement\)/);
  assert.match(lire('crm/v2/v2-groupements.js'), /GP\.forEach\(function \(p\) \{ if \(p\[3\]\) p\[3\] = V2\.canonGrp/);
});
test('plus de fiche « Aelia » (fausse : SIREN d\'une société immobilière) dans groupements-data.js', { skip: sansFichier('crm/groupements-data.js') }, () => {
  const c = {}; vm.createContext(c); vm.runInContext(lire('crm/groupements-data.js') + ';this.G = GRP_PROSPECTS;', c);
  assert.ok(!c.G.some((x) => /aelia/i.test(x.nom)));
  assert.ok(c.G.some((x) => x.nom === 'Co&Pharm' && x.siren === '520173113'));
});

// 30/11/2026 (suite) — les écrans ouverts PENDANT le chargement des ventes lisaient encore les noms bruts :
// bridge() (qui nettoie) n'arrive qu'après la dernière tranche, l'accueil se dessine dès l'en-tête des clientes.
test('noms nettoyés dès l\'en-tête des clientes, avant le premier dessin (pas seulement après les ventes)', () => {
  const boot = lire('crm/v2/v2-boot.js');
  const iCanon = boot.indexOf('canonWmlGrp();   // 30/11/2026 : noms de groupement propres AVANT le premier dessin');
  const iDessin = boot.indexOf('if (V2.onOfficinesPretes) { try { V2.onOfficinesPretes();');
  assert.ok(iCanon > 0 && iDessin > iCanon, 'canonWmlGrp() doit précéder V2.onOfficinesPretes()');
  assert.ok(/function fusionsProtegees\(\)[\s\S]*?canonWmlGrp\(\);/.test(boot), 'et rester appelé par fusionsProtegees');
  // la fonction elle-même, exécutée sur les vraies clientes : plus aucun nom qui change à la canonisation
  const corps = boot.slice(boot.indexOf('function canonWmlGrp() {'), boot.indexOf('function fusionParIndex('));
  const c = { window: { GRP_ALIAS: A, WML_OFFICINES: JSON.parse(JSON.stringify(W.WML_OFFICINES)) }, V2: {} };
  vm.createContext(c);
  vm.runInContext(boot.match(/  function grpCanonBoot\(g\) \{.*\}\n/)[0] + 'var _wmlGrpFait = null;\n' + corps + 'canonWmlGrp();', c);
  const canon = (g) => A[String(g || '').toLowerCase().replace(/[^a-z0-9]/g, '')] || g;
  const restes = c.window.WML_OFFICINES.filter((o) => o.groupement && canon(o.groupement) !== o.groupement);
  assert.equal(restes.length, 0);
  assert.ok(!c.window.WML_OFFICINES.some((o) => o.groupement === 'Lafayette' || /^aelia$/i.test(o.groupement || '')));
});

test('l\'export du fichier clients sort le nom canonique (la base porte SANOFI, LAFAYETTE…)', () => {
  assert.ok(lire('crm/v2/v2-pharma.js').includes("V2.canonGrp(pr.groupement || ov.groupement || b[6] || p.groupement || '')"));
});

test('les anciennes pages OPSO et Essentiels ne chargent plus groupements-data.js (protégé depuis le 01/12/2026)', () => {
  for (const f of ['opso/index.html', 'essentiels-pharma/index.html']) {
    assert.ok(!/groupements-data\.js/.test(lire(f)), f + ' : groupements-data.js est encore chargé en direct');
  }
});
