// 30/11/2026 — noms de groupements remis au propre (décisions de Will) : un seul nom par groupement, partout.
//   · Aelia n'existe plus (registre public : CO&PHARM, SIREN 520173113, dénomination changée le 22/09/2023) → « Co&Pharm » ;
//   · Lafayette = un seul nom (« Pharmacie Lafayette ») ; · Pharmagroup Santé = Pharma Group Santé (PGS) ;
//   · les laboratoires ne sont pas des groupements → « — » ; · 0 nom brut sans alias dans l'annuaire et chez les clientes.
// Fait tourner les vrais fichiers de données et la vraie V2.canonGrp (extraite de v2-app.js), sans réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lire = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ctx = { window: {}, console }; ctx.window.window = ctx.window; vm.createContext(ctx);
vm.runInContext(lire('crm/v2/groupement-alias.js'), ctx);
vm.runInContext(lire('crm/v2/pharma-fr-data.js') + '\n;window.PHARMA_FR = window.PHARMA_FR || (typeof PHARMA_FR!=="undefined"?PHARMA_FR:null);', ctx);
vm.runInContext(lire('crm/v2/wml-officines-data.js') + '\n;window.WML_OFFICINES = WML_OFFICINES;', ctx);
const W = ctx.window, A = W.GRP_ALIAS;
const POINTS = JSON.parse(lire('crm/v2/points.json'));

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
test('carte de France (points.json) : après canonisation, ni Aelia ni Lafayette seul', () => {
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
test('plus de fiche « Aelia » (fausse : SIREN d\'une société immobilière) dans groupements-data.js', () => {
  const c = {}; vm.createContext(c); vm.runInContext(lire('crm/groupements-data.js') + ';this.G = GRP_PROSPECTS;', c);
  assert.ok(!c.G.some((x) => /aelia/i.test(x.nom)));
  assert.ok(c.G.some((x) => x.nom === 'Co&Pharm' && x.siren === '520173113'));
});
