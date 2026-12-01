/* 01/12/2026 — étape 3 du retrait du public : l'annuaire des groupements (GRP_INFO, mails et téléphones de contact)
   n'est plus un fichier du dépôt : il vient du seau protégé par le chargeur (clé « grpinfo », nom au seau « groupement-info.js »).
   Ce test garde : le câblage, l'absence de toute balise directe, et l'attente de l'arrivée par les écrans qui le lisent. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const lire = (p) => fs.readFileSync(path.join(RACINE, p), 'utf8');
const BOOT = lire('crm/v2/v2-boot.js'), APP = lire('crm/v2/v2-app.js'), CARTE = lire('crm/v2/v2-carte-groupements.js');

test('câblage : clé grpinfo aux deux tables, témoin GRP_INFO, nom simple à la racine du seau', () => {
  assert.match(BOOT, /grpinfo: 'v2\/groupement-info\.js'/);
  assert.match(BOOT, /grpinfo: 'groupement-info\.js'/);
  assert.match(BOOT, /grpinfo: 'GRP_INFO'/);
  assert.match(APP, /grpinfo: 'l\\'annuaire des groupements'/);
});

test('câblage : demandé hors groupement seulement (rôle opso = liste blanche du seau)', () => {
  const def = APP.match(/V2\.NEEDS_DEFAUT = \[[^\]]*\];/)[0];
  assert.ok(def.includes("'grpinfo'"));
  const grp = APP.match(/if \(V2\.enGroupement\(\)\) V2\.NEEDS_DEFAUT = \[[^\]]*\];/)[0];
  assert.ok(!grp.includes('grpinfo'));
  const cles = APP.match(/V2\.clesTablesPharmaFr = function \(\) \{[\s\S]*?\n  \};/)[0];
  assert.match(cles, /if \(!V2\.enGroupement\(\)\) k\.push\([^)]*'grpinfo'/);
});

test('plus aucune balise ni liste ne charge groupement-info.js en direct (aucune app)', () => {
  const dossiers = ['crm', 'opso', 'essentiels', 'essentiels-pharma', 'aporega', 'groupements', 'rdv-public'];
  const trouves = [];
  const parcourir = (d) => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) { parcourir(p); continue; }
      if (!/\.(html|js|json|mjs)$/.test(e.name) || e.name === 'groupement-info.js') continue;
      if (fs.statSync(p).size > 3e6) continue;
      if (/groupement-info\.js/.test(fs.readFileSync(p, 'utf8'))) trouves.push(path.relative(RACINE, p));
    }
  };
  for (const d of dossiers) if (fs.existsSync(path.join(RACINE, d))) parcourir(path.join(RACINE, d));
  // seul le câblage du chargeur protégé (v2-boot.js : chemin de la clé et nom au seau) en parle
  assert.deepEqual(trouves.sort(), ['crm/v2/v2-boot.js']);
  assert.ok(!/groupement-info\.js/.test(lire('crm/v2/index.html')), 'retiré de V2_MODULES');
});

/* ───────── l'attente : ensurePharmaFr demande GRP_INFO avec les tables, la carte des groupements aussi ───────── */
const debut = APP.indexOf('  V2.clesTablesPharmaFr = function'), fin = APP.indexOf('  function renderCmdkResults');
assert.ok(debut > 0 && fin > debut);
function monterApp(groupement) {
  const appels = [], ctrl = {};
  const V2 = { enGroupement: () => groupement, reconcilePharma() {},
    loadFiles(c) { appels.push(c.join('+')); return new Promise((ok) => { ctrl.ok = ok; }); } };
  const ctx = vm.createContext({ V2, window: { PHARMA_FR: { p: [] } }, Promise, setTimeout: () => 1, clearTimeout() {},
    document: { createElement: () => ({}), head: { appendChild() {} } } });
  vm.runInContext(APP.slice(debut, fin), ctx);
  return { V2, appels, ctrl };
}
const tick = () => new Promise((r) => setImmediate(r));

test('course : un écran qui passe par ensurePharmaFr (fiche officine) attend l arrivée de GRP_INFO', async () => {
  const m = monterApp(false);
  let n = 0;
  m.V2.ensurePharmaFr(() => n++);
  await tick();
  assert.equal(n, 0, 'pas de rappel avant l arrivée');
  assert.ok(m.appels[0].split('+').includes('grpinfo'));
  m.ctrl.ok(); await tick();
  assert.equal(n, 1);
});

test('groupement : GRP_INFO n est pas demandé, rien à attendre', () => {
  const m = monterApp(true);
  let n = 0; m.V2.ensurePharmaFr(() => n++);
  assert.equal(n, 1);
  assert.equal(m.appels.length, 0);
});

test('carte des groupements : ensureDetails demande grpinfo avec les fiches, jamais côté groupement', () => {
  const a = CARTE.indexOf('  function ensureDetails'), b = CARTE.indexOf('  function details(');
  assert.ok(a > 0 && b > a);
  const src = CARTE.slice(a, b);
  const sonde = (groupement, grpProspects) => {
    const demandes = [];
    const win = { GRP_PROSPECTS: grpProspects };
    const ctx = vm.createContext({ window: win, Promise, GD: null, buildGD() {},
      V2: { enGroupement: () => groupement, loadFiles: (c) => { demandes.push(c.join('+')); return Promise.resolve(); } } });
    vm.runInContext(src + ';this.f=ensureDetails;', ctx);
    let fini = 0; ctx.f(() => fini++);
    return { demandes, fini };
  };
  assert.deepEqual(sonde(false, undefined).demandes, ['grpprospects+grpinfo']);
  assert.deepEqual(sonde(true, undefined).demandes, []);
  assert.equal(sonde(true, undefined).fini, 1, 'côté groupement : la carte se rend quand même');
});

test('lecteurs : GRP_INFO absent = rien d affiché, pas d erreur', () => {
  assert.match(CARTE, /function infoOf\(name\) \{ var I = window\.GRP_INFO; return I \? I\[/);
  assert.match(lire('crm/v2/v2-pharma.js'), /!window\.GRP_INFO\) return null/);
});
