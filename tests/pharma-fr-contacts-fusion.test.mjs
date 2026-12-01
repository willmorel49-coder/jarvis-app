/* 01/12/2026 — les contacts (mail = case 11, tel = case 9) des officines de France ont quitté
   pharma-fr-data.js (dépôt public) : table protégée window.PHARMA_FR_CONTACTS = {n, m:{id:[tel, mail]}},
   recollée par fusionsProtegees() (v2-boot.js). Valeurs FICTIVES partout (jamais un vrai mail ni numéro).

   Couvre : le recollage (une fois, vide = on garde le public, id absent = rien, warn si n trop grand),
   le chargement de bout en bout par le chargeur protégé (nom de fichier + témoin), et la COURSE :
   V2.ensurePharmaFr (v2-app.js) n'appelle ses rappels qu'après la table (délai maximal 8 s, échec = rappels
   quand même, un appel pendant l'attente attend la même promesse), et rien à attendre côté groupement. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import vm from 'node:vm';

const ICI = dirname(fileURLToPath(import.meta.url));
const lire = (f) => readFileSync(join(ICI, '..', 'crm', 'v2', f), 'utf8');
const BOOT = lire('v2-boot.js');
const APP = lire('v2-app.js');

const MAIL = 'test@exemple.invalid', TEL = '0100000000', TEL_PUBLIC = '0200000000';
// [lat, lng, uga, grp, seg, comm, nom, ville, cp, tel, titulaire, email, ca, id]
const point = (id, tel, mail) => [0, 0, 0, 0, 0, 0, 'Pharmacie ' + id, 'Ville', '75000', tel, '', mail, 0, id];

/* ───────── 1. Montage de v2-boot.js (même principe que donnees-secours.test.mjs) ───────── */
function monterBoot() {
  const avertissements = [];
  const client = {
    storage: { from: () => ({
      createSignedUrl: (path) => Promise.resolve({ data: { signedUrl: 'https://exemple/signe/' + path } }),
      createSignedUrls: (fichiers) => Promise.resolve({ data: fichiers.map((f) => ({ path: f, signedUrl: 'https://exemple/signe/' + f })) }),
      list: () => Promise.resolve({ data: [] }),
    }) },
    auth: { refreshSession: () => Promise.resolve({ data: {} }) },
  };
  const texteParUrl = new Map();
  let seq = 0;
  function FakeBlob(parts) { this._texte = (parts || []).join(''); }
  const FakeURL = {
    createObjectURL: (b) => { const u = 'blob:sim-' + (seq++); texteParUrl.set(u, b._texte); return u; },
    revokeObjectURL: (u) => { texteParUrl.delete(u); },
  };
  const demandes = [];
  const win = {
    fetch: (url) => {
      const nom = String(url).split('/').pop();
      demandes.push(nom);
      return Promise.resolve({ ok: true, text: () => Promise.resolve('/*FILE=' + nom + '*/ contenu protege simule, assez long pour ne pas paraitre tronque.'), json: () => Promise.resolve({}) });
    },
    setTimeout, clearTimeout, Promise, Date, Math, JSON, URL: FakeURL, Blob: FakeBlob,
    console: { log() {}, error() {}, warn: (m) => avertissements.push(String(m)) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { href: 'https://exemple/crm/v2/', replace() {} },
    navigator: { onLine: true }, addEventListener() {}, alert() {}, open: () => null,
  };
  win.window = win;
  win.document = {
    head: { appendChild: (s) => {
      const texte = s._src && texteParUrl.get(s._src);
      // « exécuter » la table de contacts : elle pose window.PHARMA_FR_CONTACTS
      if (texte && /FILE=pharma-fr-contacts\.js/.test(texte)) win.PHARMA_FR_CONTACTS = win.__TABLE;
      else if (texte && /FILE=wml-officines-ca\.js/.test(texte)) win.WML_OFF_CA = { m: {} };
      else if (texte && /FILE=clients-actifs\.js/.test(texte)) win.CLIENTS_ACTIFS = {};
      s.onload && s.onload();
    } },
    createElement: () => ({ set src(v) { this._src = v; }, get src() { return this._src; } }),
    addEventListener() {}, querySelector: () => null, documentElement: { style: { setProperty() {} } },
  };
  vm.createContext(win);
  vm.runInContext(BOOT, win);
  win.V2.sb = () => client;
  return { V2: win.V2, win, avertissements, demandes };
}

test('recollage : tel et mail posés sur les cases 9 et 11 ; vide = on garde le public ; id absent = rien', () => {
  const { V2, win } = monterBoot();
  win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, ''), point(2, TEL_PUBLIC, ''), point(3, TEL_PUBLIC, 'public@exemple.invalid')] };
  win.PHARMA_FR_CONTACTS = { n: 2, m: { '1': [TEL, MAIL], '2': ['', MAIL] } };   // 3 absent
  V2.fusionsProtegees();
  const p = win.PHARMA_FR.p;
  assert.equal(p[0][9], TEL); assert.equal(p[0][11], MAIL);
  assert.equal(p[1][9], TEL_PUBLIC, 'un tel vide de la table ne remplace pas le tel public (FINESS)');
  assert.equal(p[1][11], MAIL);
  assert.equal(p[2][9], TEL_PUBLIC); assert.equal(p[2][11], 'public@exemple.invalid', 'id absent : rien à recoller');
});

// Vu en production le 01/12/2026 (WebKit, compte d'essai) : V2.reconcilePharma (v2-app.js) donne à une officine « jumelle »
// le code de la cliente (p[13]) et garde l'ancien id dans p._ann. Si le rapprochement passe AVANT la table, la clé est p._ann.
test('recollage : jumelle déjà rapprochée (p[13] = code client, ancien id dans p._ann) : contacts retrouvés par p._ann', () => {
  const { V2, win } = monterBoot();
  const j = point('999', TEL_PUBLIC, ''); j._ann = '1';
  win.PHARMA_FR = { p: [j, point(2, '', '')] };
  win.PHARMA_FR_CONTACTS = { n: 2, m: { '1': [TEL, MAIL], '2': ['', MAIL] } };
  V2.fusionsProtegees();
  assert.equal(j[9], TEL); assert.equal(j[11], MAIL);
  assert.equal(win.PHARMA_FR.p[1][11], MAIL, 'un point sans p._ann reste trouvé par p[13]');
});

test('recollage : une seule fois (le 2e appel ne change rien)', () => {
  const { V2, win } = monterBoot();
  win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, '')] };
  win.PHARMA_FR_CONTACTS = { n: 1, m: { '1': [TEL, MAIL] } };
  V2.fusionsProtegees();
  win.PHARMA_FR_CONTACTS.m['1'] = ['0300000000', 'autre@exemple.invalid'];
  V2.fusionsProtegees();
  assert.equal(win.PHARMA_FR.p[0][9], TEL); assert.equal(win.PHARMA_FR.p[0][11], MAIL);
});

test('recollage : avertit si moins de points rattachés que d officines dans la table, se tait sinon', () => {
  let a = monterBoot();
  a.win.PHARMA_FR = { p: [point(1, '', '')] };
  a.win.PHARMA_FR_CONTACTS = { n: 5, m: { '1': [TEL, MAIL] } };
  a.V2.fusionsProtegees();
  assert.equal(a.avertissements.filter((m) => /contacts/.test(m)).length, 1);
  let b = monterBoot();
  b.win.PHARMA_FR = { p: [point(1, '', '')] };
  b.win.PHARMA_FR_CONTACTS = { n: 1, m: { '1': [TEL, MAIL] } };
  b.V2.fusionsProtegees();
  assert.equal(b.avertissements.filter((m) => /contacts/.test(m)).length, 0);
});

test('table absente : rien ne casse, le public reste tel quel', () => {
  const { V2, win } = monterBoot();
  win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, '')] };
  V2.fusionsProtegees();
  assert.equal(win.PHARMA_FR.p[0][9], TEL_PUBLIC); assert.equal(win.PHARMA_FR.p[0][11], '');
});

test('chargeur protégé : la clé pharmafrcontacts demande pharma-fr-contacts.js puis recolle', async () => {
  const { V2, win, demandes } = monterBoot();
  win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, '')] };
  win.__TABLE = { n: 1, m: { '1': [TEL, MAIL] } };
  await V2.loadFiles(['pharmafrcontacts']);
  assert.ok(demandes.includes('pharma-fr-contacts.js'), 'fichier demandé : ' + demandes.join(','));
  assert.equal(V2.dataLoaded('pharmafrcontacts'), true);
  assert.equal(win.PHARMA_FR.p[0][11], MAIL);
  assert.equal(win.PHARMA_FR.p[0][9], TEL);
});

test('chargeur protégé : une table qui ne pose rien n est pas comptée chargée (témoin PHARMA_FR_CONTACTS)', async () => {
  const { V2, win } = monterBoot();
  win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, '')] };
  win.__TABLE = undefined;
  await V2.loadFiles(['pharmafrcontacts']);
  assert.equal(V2.dataLoaded('pharmafrcontacts'), false);
  assert.equal(win.PHARMA_FR.p[0][9], TEL_PUBLIC);
});

/* ───────── 2. La course : bloc ensurePharmaFr de v2-app.js extrait du vrai fichier ───────── */
const debut = APP.indexOf('  V2.clesTablesPharmaFr = function');
const fin = APP.indexOf('  function renderCmdkResults');
assert.ok(debut > 0 && fin > debut, 'bloc ensurePharmaFr introuvable dans v2-app.js : a-t-il été renommé ?');
const BLOC = APP.slice(debut, fin);

function monterApp({ groupement = false, pharmaFr = true } = {}) {
  const minuteries = [];
  const appels = [];
  const ctrl = { res: null, rej: null };
  const V2 = {
    enGroupement: () => groupement,
    reconcilePharma() { appels.push('reconcile'); },
    loadFiles(cles) {
      appels.push('loadFiles:' + cles.join('+'));
      return new Promise((ok, ko) => { ctrl.res = ok; ctrl.rej = ko; });
    },
  };
  const scripts = [];
  const win = { PHARMA_FR: pharmaFr ? { p: [point(1, TEL_PUBLIC, '')] } : undefined, V2_DATAV: 'x' };
  const ctx = vm.createContext({
    V2, window: win, Promise,
    setTimeout: (f, ms) => { const m = { f, ms, vivante: true }; minuteries.push(m); return m; },
    clearTimeout: (m) => { if (m) m.vivante = false; },
    document: { createElement: () => ({}), head: { appendChild: (s) => scripts.push(s) } },
  });
  vm.runInContext(BLOC, ctx);
  const poserContacts = () => { win.PHARMA_FR.p[0][11] = MAIL; appels.push('fusion'); };
  const declencher = (ms) => minuteries.filter((m) => m.ms === ms && m.vivante).forEach((m) => { m.vivante = false; m.f(); });
  return { V2, win, appels, ctrl, scripts, minuteries, poserContacts, declencher };
}
const tick = () => new Promise((r) => setImmediate(r));

test('course : le rappel part APRÈS l arrivée de la table (base déjà là)', async () => {
  const m = monterApp();
  let vu = null;
  m.V2.ensurePharmaFr(() => { vu = m.win.PHARMA_FR.p[0][11]; m.appels.push('rappel'); });
  await tick();
  assert.equal(vu, null, 'pas de rappel pendant l attente');
  m.poserContacts(); m.ctrl.res(); await tick();
  assert.equal(vu, MAIL, 'le rappel voit le mail');
  assert.ok(m.appels.indexOf('fusion') < m.appels.indexOf('rappel'));
});

test('course : deux appels pendant l attente partagent UNE seule demande, et un appel après est immédiat', async () => {
  const m = monterApp();
  let n = 0;
  m.V2.ensurePharmaFr(() => n++); m.V2.ensurePharmaFr(() => n++);
  await tick();
  assert.equal(n, 0);
  assert.equal(m.appels.filter((a) => a.startsWith('loadFiles')).length, 1);
  assert.ok(m.appels.find((a) => a.startsWith('loadFiles')).includes('pharmafrcontacts'));
  m.ctrl.res(); await tick();
  assert.equal(n, 2);
  m.V2.ensurePharmaFr(() => n++);
  assert.equal(n, 3, 'après l arrivée : synchrone, comme avant');
  assert.equal(m.appels.filter((a) => a.startsWith('loadFiles')).length, 1);
});

test('course : table en échec = rappels quand même', async () => {
  const m = monterApp();
  let n = 0;
  m.V2.ensurePharmaFr(() => n++);
  m.ctrl.rej(new Error('hors ligne')); await tick();
  assert.equal(n, 1);
});

test('course : table qui ne répond jamais = rappels au bout de 8 s, pas plus', async () => {
  const m = monterApp();
  let n = 0;
  m.V2.ensurePharmaFr(() => n++);
  await tick();
  assert.equal(n, 0);
  assert.ok(m.minuteries.some((t) => t.ms === 8000), 'délai maximal de 8 s armé');
  m.declencher(8000); await tick();
  assert.equal(n, 1);
});

test('course : base pas encore chargée — le rappel attend le script PUIS la table', async () => {
  const m = monterApp({ pharmaFr: false });
  let n = 0;
  m.V2.ensurePharmaFr(() => n++);
  m.V2.ensurePharmaFr(() => n++);
  assert.equal(m.scripts.length, 1, 'un seul téléchargement de la base');
  m.win.PHARMA_FR = { p: [point(1, TEL_PUBLIC, '')] };
  m.scripts[0].onload(); await tick();
  assert.equal(n, 0, 'script arrivé mais table pas encore là');
  assert.ok(m.appels.some((a) => a.startsWith('loadFiles')));
  m.ctrl.res(); await tick();
  assert.equal(n, 2);
});

test('groupement : la table n est pas demandée et rien n est attendu', async () => {
  const m = monterApp({ groupement: true });
  let n = 0;
  m.V2.ensurePharmaFr(() => n++);
  assert.equal(n, 1, 'synchrone');
  assert.equal(m.appels.filter((a) => a.startsWith('loadFiles')).length, 0);
  assert.ok(!m.V2.clesTablesPharmaFr().includes('pharmafrcontacts'));
  assert.ok(monterApp().V2.clesTablesPharmaFr().includes('pharmafrcontacts'));
});

/* ───────── 3. Câblage (sources) ───────── */
test('câblage : clé aux deux tables de v2-boot.js, témoin, liste par défaut mais PAS la liste groupement', () => {
  assert.equal((BOOT.match(/pharmafrcontacts: 'pharma-fr-contacts\.js'/g) || []).length, 2);
  assert.match(BOOT, /pharmafrcontacts: 'PHARMA_FR_CONTACTS'/);
  const def = APP.match(/V2\.NEEDS_DEFAUT = \[[^\]]*\];/)[0];
  assert.ok(def.includes('pharmafrcontacts'));
  const grp = APP.match(/if \(V2\.enGroupement\(\)\) V2\.NEEDS_DEFAUT = \[[^\]]*\];/)[0];
  assert.ok(!grp.includes('pharmafrcontacts'));
  assert.match(APP, /pharmafrcontacts: 'les contacts des officines de France'/);
});

test('câblage : les chargeurs de carte passent par la liste commune (contacts hors groupement)', () => {
  for (const f of ['v2-carte.js', 'v2-carte-groupements.js']) {
    const s = lire(f);
    assert.ok(/clesTablesPharmaFr|apresTablesPharmaFr/.test(s), f);
  }
  assert.match(lire('v2-rdv.js'), /if \(!V2\.ensurePharmaFr\) \{ ok\(\); return; \}/, 'rdvSources passe toujours par ensurePharmaFr');
});
