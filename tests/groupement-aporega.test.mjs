// 01/12/2026 — app « groupement Aporega » (aporega/v2) : même code JARVIS, périmètre « alias » comme Essentiels.
// Will (01/12) : « elles peuvent aussi avoir co&pharma en 2eme groupement mais elles sont aporega si elles font partie des 18 » :
// les 18 CIP sont rangées « Aporega » dans TOUT JARVIS (GRP_DEPART de crm/v2/groupement-alias.js). Aucun champ « deuxième groupement » n'existe : rien n'est gardé de l'ancien.
//  - réglage : accès, pas de jeu de ventes, conditions visibles, Offilog, pas de blocs documents / produits / reco ;
//  - GRP_DEPART : 18 CIP Aporega (liste close du 01/12 après-midi), 4 retirées hors de la table, 31 Essentiels toujours Essentiels, aucun CIP à deux groupements ;
//  - périmètre « alias » : 18 lignes ; Essentiels : toujours 31 ; OPSO inchangé ; la carte T10 d'Essentiels ne prend pas les Aporega.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const racine = new URL('../', import.meta.url).pathname;
const lire = f => readFileSync(racine + f, 'utf8');
const BOOT = lire('crm/v2/v2-boot.js');
function tranche(src, debut, fin) {
  const a = src.indexOf(debut), b = src.indexOf(fin, a);
  assert.ok(a >= 0 && b > a, 'structure inattendue : ' + debut);
  return src.slice(a, b);
}
const PERIM = tranche(BOOT, '  V2.appliquerPerimetreGroupement = function', '  // 11/09/2026 (phase 5)');
const MAP = tranche(BOOT, '  V2.mapOfficines = function', '  // ── Périmètre ESCALE PHARMA');
const ctxVide = () => { const c = { console: { warn() {}, log() {} } }; c.window = c; vm.createContext(c); return c; };
const dehors = (ctx, expr) => JSON.parse(vm.runInContext('JSON.stringify(' + expr + ')', ctx));

const cfg = (() => { const c = ctxVide(); vm.runInContext(lire('groupements/config/aporega.js'), c); return dehors(c, 'V2_GROUPEMENT'); })();
const ALIAS = (() => { const c = ctxVide(); vm.runInContext(lire('crm/v2/groupement-alias.js'), c); return { dep: dehors(c, 'GRP_DEPART'), ovr: dehors(c, 'GRP_OVR'), alias: dehors(c, 'GRP_ALIAS') }; })();
const CIPS = Object.keys(ALIAS.dep).filter(c => ALIAS.dep[c] === 'Aporega');
const LISTE18 = ["2134288", "2134801", "2134377", "2259236", "2133719", "2024016", "2276838", "2133635", "2000961", "2132668", "2134010", "2024147", "2132631", "2023997", "2133703", "2134136", "2024278", "2182279"];
// 01/12/2026 après-midi : liste de Will mise à jour, CLOSE à 18 ; ces 4 de la première liste ne sont PAS adhérentes.
const RETIREES = ["2287609", "2133237", "2014648", "2279619"];

test('réglage Aporega : identité, accès, pas de jeu de ventes, conditions visibles, Offilog', () => {
  assert.deepEqual([cfg.id, cfg.nom, cfg.court, cfg.libelle, cfg.acces, cfg.jeuVentes, cfg.conditionsVisibles, cfg.offilog],
    ['aporega', 'Aporega', 'Aporega', 'APOREGA', 'aporega', null, true, true]);
  assert.deepEqual(cfg.perimetre, { source: 'alias', valeur: 'Aporega' });
  assert.notEqual(cfg.menuGroupements, false, 'la ligne « Suivi des groupements » reste posée');
  for (const k of ['documents', 'produits', 'reco']) assert.equal(cfg[k], undefined, k);
  assert.equal(cfg.tournees.lettre, 'A');
});

test('GRP_DEPART : les 18 CIP sont Aporega partout dans JARVIS (GRP_OVR aussi), les 31 Essentiels restent Essentiels', () => {
  assert.deepEqual([...CIPS].sort(), [...LISTE18].sort());
  for (const c of LISTE18) assert.equal(ALIAS.ovr[c], 'Aporega', c);
  for (const c of RETIREES) { assert.equal(ALIAS.dep[c], undefined, c + ' retirée'); assert.equal(ALIAS.ovr[c], undefined, c + ' reprend le groupement de sa fiche'); }
  const ess = Object.keys(ALIAS.dep).filter(c => ALIAS.dep[c] === 'Essentiels Pharma');
  assert.equal(ess.length, 31);
  assert.equal(ess.filter(c => LISTE18.includes(c)).length, 0, 'aucun CIP à la fois Essentiels et Aporega');
  assert.equal(Object.keys(ALIAS.dep).length, 31 + 18);
  assert.equal(ALIAS.alias.aporega, 'Aporega');
});

test('fiche Aporega : faits publics de la société, aucun âge, aucun prix', () => {
  const f = cfg.fiche;
  assert.equal(f.dirigeants[0].nom, 'Lucas Humeau');
  assert.ok(f.dirigeants.some(d => d.nom === 'Pierre Lambert') && f.dirigeants.some(d => d.nom === 'Denis Macé'));
  assert.match(f.ancien, /11\/06\/2014/); assert.match(f.ancien, /802 948 612/);
  assert.deepEqual(f.departements, { '49': 'Maine-et-Loire' });
  const texte = JSON.stringify(cfg);
  assert.doesNotMatch(texte, /\b\d{2} ans\b/);
  assert.doesNotMatch(texte, /€\s*par an|M€|CA /);
});

test('réglage Aporega : le fichier ne contient ni prix, ni vente, ni chiffre d\'affaires', () => {
  const src = lire('groupements/config/aporega.js').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
  assert.doesNotMatch(src, /\bprix\b|chiffre d'affaires|\bCA\b|M€/i);
});

function monde(source = 'aporega') {
  const ctx = ctxVide();
  ctx.V2 = { pharmacies: [], sales: [] };
  ctx.GRP_DEPART = JSON.parse(JSON.stringify(ALIAS.dep)); ctx.GRP_DEPART['8000001'] = 'Ailleurs';
  ctx.V2_GROUPEMENT = JSON.parse(JSON.stringify(cfg));
  // 5 clientes du groupement (id CRM sans rapport avec le CIP, CIP avec zéro devant), 3 clientes d'ailleurs
  ctx.V2.pharmacies = CIPS.slice(0, 5).map((c, i) => ({ id: 'C' + i, name: 'CLIENTE ' + i, code: '0' + c, ville: 'V' + i, cp: '4900' + i, tel: '01', color: '#123456', potentiel: 5, groupement: 'Co&Pharm' }))
    .concat(['8000001', '8000002', '8000003'].map((c, i) => ({ id: 'X' + i, name: 'AUTRE ' + i, code: c })));
  ctx.V2.sales = [].concat(...CIPS.slice(0, 5).map((c, i) => [{ pharmacyId: 'C' + i, mntNetHt: 10 }]), ['X0', 'X1', 'X2'].map(id => ({ pharmacyId: id, mntNetHt: 99 })));
  ctx.PHARMA_FR = { p: CIPS.map((c, i) => { const p = []; p[6] = 'PHARMACIE DU PONT ' + i; p[7] = 'ANGERS'; p[8] = '4900' + i; p[9] = '0241000000'; p[13] = c; return p; }) };
  vm.runInContext(PERIM, ctx);
  return ctx;
}

test('périmètre « alias » Aporega : 18 lignes, groupement APOREGA, clientes reconnues par CIP, ventes des autres retirées', () => {
  const ctx = monde();
  vm.runInContext('V2.appliquerPerimetreGroupement();', ctx);
  const L = dehors(ctx, 'V2.pharmacies');
  assert.equal(L.length, 18);
  assert.deepEqual(L.map(l => l.code).sort(), [...CIPS].sort());
  assert.ok(L.every(l => l.groupement === 'APOREGA' && l.hasStats === false && l.debut === '' && l.perimetre === ''));
  assert.equal(L.filter(l => l.inDb).length, 5);
  assert.deepEqual(L.filter(l => l.inDb).map(l => l.id).sort(), ['C0', 'C1', 'C2', 'C3', 'C4']);
  const nonCl = L.filter(l => !l.inDb);
  assert.equal(nonCl.length, 13);
  for (const l of nonCl) { assert.match(l.name, /^Pharmacie du Pont \d+$/); assert.equal(l.ville, 'Angers'); assert.ok(l.id.startsWith('LST-')); assert.equal(l.nomProvisoire, false); }
  assert.equal(dehors(ctx, 'V2.sales').length, 5);
});

test('périmètre Aporega : sans GRP_DEPART, périmètre vide (jamais les 691 clientes)', () => {
  const ctx = monde(); ctx.GRP_DEPART = undefined;
  vm.runInContext('V2.appliquerPerimetreGroupement();', ctx);
  assert.equal(dehors(ctx, 'V2.pharmacies').length, 0);
});

test('Essentiels : le périmètre reste ses 31, sans une seule Aporega', () => {
  const ctx = monde();
  ctx.V2_GROUPEMENT = { id: 'essentiels', libelle: 'ESSENTIELS PHARMA', perimetre: { source: 'alias', valeur: 'Essentiels Pharma' } };
  ctx.V2.pharmacies = []; ctx.V2.sales = [];
  vm.runInContext('V2.appliquerPerimetreGroupement();', ctx);
  const L = dehors(ctx, 'V2.pharmacies');
  assert.equal(L.length, 31);
  assert.ok(L.every(l => l.groupement === 'ESSENTIELS PHARMA' && !CIPS.includes(l.code)));
});

test('mapOfficines : bornée aux CIP Aporega chez Aporega, intacte chez JARVIS', () => {
  const mk = reglage => {
    const ctx = ctxVide(); ctx.V2 = {}; ctx.GRP_DEPART = JSON.parse(JSON.stringify(ALIAS.dep));
    ctx.WML_OFFICINES = CIPS.slice(0, 5).map((c, i) => ({ id: c, name: 'A' + i, code: c, groupement: 'Co&Pharm' })).concat(['8000001', '8000002'].map((c, i) => ({ id: c, name: 'X' + i, code: c })));
    if (reglage) ctx.V2_GROUPEMENT = JSON.parse(JSON.stringify(reglage));
    vm.runInContext(MAP, ctx);
    return ctx;
  };
  assert.equal(vm.runInContext('V2.mapOfficines().length', mk(cfg)), 5);
  const jarvis = mk(null);
  assert.equal(vm.runInContext('V2.mapOfficines().length', jarvis), 7);
  // dans JARVIS principal, une cliente Aporega est rangée « Aporega » (et plus « Co&Pharm »)
  assert.deepEqual(dehors(jarvis, 'V2.mapOfficines().slice(0, 5).map(p => p.groupement)'), ['Aporega', 'Aporega', 'Aporega', 'Aporega', 'Aporega']);
});

test('OPSO inchangé : sans périmètre « alias », le code OPSO (listing) s\'exécute', () => {
  const o = ctxVide(); o.V2 = { AN0: 2026, pharmacies: [], sales: [] };
  o.OPSO_LISTING_2026 = [{ cip: '12345', nom: 'Pharma Un', ville: 'Rouen', cp: '76000', tel: '02' }];
  o.V2_GROUPEMENT = { id: 'opso', jeuVentes: 'OPSO' };
  vm.runInContext(PERIM, o); vm.runInContext('V2.appliquerPerimetreGroupement();', o);
  const L = dehors(o, 'V2.pharmacies'); assert.equal(L.length, 1); assert.equal(L[0].groupement, 'OPSO SANTE');
});

test('carte T10 d\'Essentiels (JARVIS) : ne prend pas les Aporega de GRP_DEPART', () => {
  const c = ctxVide(); c.module = { exports: {} }; vm.runInContext(lire('crm/v2/v2-tournees-essentiels.js'), c);
  const E = c.V2.tourneesEssentiels || c.module.exports;
  const T = { tournees: { T10: { trace: [[47.0, -1.0], [47.0, 0.0]], prospects: [], arrets: [] } } };
  const l = (cip, lat, lng) => { const a = new Array(14).fill(''); a[0] = lat; a[1] = lng; a[6] = 'PHARMACIE ' + cip; a[7] = 'ANGERS'; a[8] = '49000'; a[13] = cip; return a; };
  const PF = { p: [l('e1', 47.0, -0.8), l('ap1', 47.0, -0.5)] };
  const sans = dehors(vm.createContext({ r: E.calculer(T, PF, { e1: 'Essentiels Pharma', ap1: 'Essentiels Pharma' }, [], 'T10') }), 'r.ess.map(e => e.cip)');
  assert.deepEqual(sans.sort(), ['ap1', 'e1'], 'banc témoin : sans « Aporega », les deux sortent');
  const avec = dehors(vm.createContext({ r: E.calculer(T, PF, { e1: 'Essentiels Pharma', ap1: 'Aporega' }, [], 'T10') }), 'r.ess.map(e => e.cip)');
  assert.deepEqual(avec, ['e1']);
});

test('accès : Will, Pascale, Vincent, Arthur et claude-test ; pas Alexandre ; ligne « Suivi des groupements »', () => {
  const c = ctxVide(); vm.runInContext(lire('crm/v2/v2-comptes.js'), c);
  const C = dehors(c, 'V2_COMPTES');
  assert.deepEqual([...C.aporega].sort(), ['adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid', 'pascale.prieto@integralpharma.fr', 'adresse-retiree@exemple.invalid', 'adresse-retiree@exemple.invalid']);
  assert.ok(!C.aporega.includes('adresse-retiree@exemple.invalid'));
  for (const m of C.aporega.filter(m => !m.startsWith('claude-test'))) assert.ok(C.essentiels.includes(m), m + ' a Essentiels, il doit avoir Aporega');
  assert.match(lire('crm/v2/v2-app.js'), /\{ nom: 'Aporega', url: '\.\.\/\.\.\/aporega\/v2\/index\.html', acces: 'aporega' \}/);
  assert.match(lire('scripts/jeton.py'), /'aporega\/v2\/index\.html'/);
});

test('page aporega/v2 : socle commun, thème Aporega, Offilog, aucun module protégé, aucun nom d\'un autre groupement dans les textes', () => {
  const h = lire('aporega/v2/index.html');
  const hrefs = [...h.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)].map(m => m[1].replace(/^(\.\.\/)+/, ''));
  assert.deepEqual(hrefs, ['crm/v2/v2.css', 'crm/v2/v2-pieces.css', 'groupements/v2/groupement-theme.css', 'aporega-theme.css', 'groupements/v2/groupement-ux.css']);
  for (const f of ['groupement-documents.js', 'groupement-produits.js', 'groupement-reco.js', 'groupement-catalogue.js', 'v2-marketing.js', 'opso-prix.js']) assert.ok(!h.includes(f + '?'), f + ' ne doit pas être chargé');
  for (const f of ['groupements/config/aporega.js', 'v2-offilog.js', 'groupement-fiche.js', 'groupement-onglets.js', 'groupement-pharmacies.js', 'groupement-bord.js']) assert.ok(h.includes(f + '?'), f);
  assert.ok(!/<title>[^<]*(OPSO|Essentiels)/i.test(h));
  assert.match(h, /name: 'Aporega'/);
  assert.doesNotMatch(h.split('\n').filter(l => l.includes('window.V2_BRAND =')).join(''), /opso\s*:/);
  // le thème est une charte à part : plus aucune valeur du vert Essentiels ni du bleu JARVIS
  const t = lire('aporega/v2/aporega-theme.css').replace(/\/\*[\s\S]*?\*\//g, '');
  assert.ok(!/#2f7d1a|47,\s*125,\s*26|#0050e6/i.test(t));
  assert.ok(!/backdrop-filter|filter:\s*blur|animation[^;]*background-position/i.test(t + h));
});
