// 30/11/2026 — détail d'un groupement : la carte et « Qui connaît ce groupement » (crm/v2/v2-grp-experts.js).
// On vérifie sur le code réel : le classement des commerciaux (une cliente partagée compte pour les deux, départements du plus fourni),
// la règle des experts (au plus trois, au moins deux clientes et la moitié du premier), aucun montant dans le bloc,
// et le branchement dans le détail du groupement (v2-pharma.js) + le chargement du module (index.html).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../crm/v2/v2-grp-experts.js', import.meta.url), 'utf8');
const pharma = readFileSync(new URL('../crm/v2/v2-pharma.js', import.meta.url), 'utf8');
const index = readFileSync(new URL('../crm/v2/index.html', import.meta.url), 'utf8');
function charger(V2 = {}) { const window = { V2 }; new Function('window', 'document', src)(window, {}); return window.V2; }
const M = (id, cp, ...comms) => ({ p: { id, cp, comms } });

test('classement : du plus au moins de clientes, une cliente partagée compte pour chacun', () => {
  const G = charger().grpExperts;
  const cl = G.classer([M(1, '29200', 'Karine'), M(2, '29000', 'Karine'), M(3, '56100', 'Karine', 'Will'), M(4, '49000', 'Will'), M(5, '75001'), M(6, '2000', 'Manon')]);
  assert.deepEqual(cl.map((e) => [e.nom, e.n]), [['Karine', 3], ['Will', 2], ['Manon', 1]]);
  assert.deepEqual(cl[0].dep, ['29', '56']);
  assert.deepEqual(cl[2].dep, ['02']);   // code postal à 4 chiffres : le zéro de tête revient
});

test('départements : Corse et outre-mer', () => {
  const G = charger().grpExperts;
  assert.equal(G.dept('20090'), '2A'); assert.equal(G.dept('20200'), '2B'); assert.equal(G.dept('97400'), '974'); assert.equal(G.dept(''), '');
});

test('experts : au plus trois, au moins deux clientes et la moitié du premier', () => {
  const G = charger().grpExperts, e = (n, nom) => ({ nom, n, dep: [] });
  assert.deepEqual(G.experts([e(10, 'A'), e(5, 'B'), e(4, 'C')]).map((x) => x.nom), ['A', 'B']);
  assert.deepEqual(G.experts([e(4, 'A'), e(4, 'B'), e(3, 'C'), e(2, 'D')]).map((x) => x.nom), ['A', 'B', 'C']);
  assert.deepEqual(G.experts([e(1, 'A'), e(1, 'B')]), []);   // une seule cliente chacun : personne n'est « expert »
  assert.deepEqual(G.experts([]), []);
});

test('le bloc : noms et comptes, jamais un montant ; rien pour « Sans groupement » ni dans OPSO / Essentiels', () => {
  const V2 = charger({ fmtNum: (n) => String(n), enGroupement: () => false });
  const h = V2.grpExperts.section('Pharm-UPP', [M(1, '29200', 'Karine'), M(2, '29000', 'Karine'), M(3, '56100', 'Will')]);
  assert.match(h, /id="gr-carte"/); assert.match(h, /id="gx-map"/);
  assert.match(h, /demandez à <b>Karine<\/b>\./);
  assert.match(h, /data-comm="Karine"[\s\S]*data-comm="Will"/);
  assert.doesNotMatch(h, /€|chiffre d.affaires/i);
  assert.equal(V2.grpExperts.section('— Sans groupement', [M(1, '29200', 'Karine')]), '');
  const O = charger({ fmtNum: String, enGroupement: () => true });
  assert.equal(O.grpExperts.section('Pharm-UPP', [M(1, '29200', 'Karine')]), '');
});

test('branché dans le détail du groupement et chargé avec les modules', () => {
  const i = pharma.indexOf('function renderGroupementDetail'), j = pharma.indexOf('V2.pharmaGroup = function', i), det = pharma.slice(i, j);
  assert.ok(i > 0 && j > i);
  assert.match(det, /hero \+\s*\(V2\.grpExperts \? V2\.grpExperts\.section\(grpName, members\) : ''\)/);
  assert.match(det, /V2\.grpExperts\.hydrate\(grpName, members\)/);
  assert.match(det, /V2\.grAller\(\\'gr-carte\\'\)/);
  assert.match(index, /'v2-grp-experts\.js'/);
});

test('« Pauline G. » sans second point ; au-delà de cinq commerciaux, les autres derrière un bouton', () => {
  const V2 = charger({ fmtNum: (n) => String(n), enGroupement: () => false });
  const mem = [];
  ['Morgane', 'Morgane', 'Morgane', 'Pauline G.', 'Pauline G.', 'A', 'B', 'C', 'D', 'E'].forEach((c, i) => mem.push(M(i, '38000', c)));
  const h = V2.grpExperts.section('Pharm-UPP', mem);
  assert.match(h, /demandez à <b>Morgane<\/b> et <b>Pauline G\.<\/b><\/p>/);
  const [vus, reste] = h.split('id="gx-reste"');
  assert.equal((vus.match(/class="gx-c[ "]/g) || []).length, 5);
  assert.equal((reste.match(/class="gx-c[ "]/g) || []).length, 2);
  assert.match(reste, /hidden[\s\S]*aria-expanded="false"[\s\S]*Voir les 2 autres commerciaux/);
  assert.match(h, /7 commerciaux ont des clientes de ce groupement/);
});
