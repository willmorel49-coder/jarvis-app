// 03/12/2026 — rythme de visite par officine (idée de l'étude yokani, choix cliqué de Will « Oui, le coder ») :
// « passer tous les N jours », rythme proposé selon le palier A/B/C, « en retard de N jours » dans « Vos clients ».
// Officines fictives.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const lire = (f) => fs.readFileSync(new URL('../crm/v2/' + f, import.meta.url), 'utf8');

function contexte(W) {
  const ctx = { console, Date, Math, JSON, String, Number, Array, Object, Promise, RegExp, setTimeout, clearTimeout };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.WML_OFFICINES = W || [];
  ctx.V2 = { seuilsPalier: () => ({ a: 5000 * 10, b: 1500 * 10, mois: 10 }) };
  vm.createContext(ctx);
  vm.runInContext(lire('v2-rythme.js'), ctx);
  return ctx;
}

test('palier : A au-dessus du seuil A, B au-dessus du seuil B, sinon C ; CA inconnu = pas de palier', () => {
  const R = contexte().V2.rythme;
  const s = { a: 50000, b: 15000 };
  assert.equal(R.palierDe(60000, s), 'A');
  assert.equal(R.palierDe(50000, s), 'A');
  assert.equal(R.palierDe(20000, s), 'B');
  assert.equal(R.palierDe(100, s), 'C');
  assert.equal(R.palierDe(0, s), null);
  assert.equal(R.palierDe(undefined, s), null);
});

test('retard : jours au-delà du rythme ; à jour = 0 ; jamais vue ou rythme inconnu = null', () => {
  const R = contexte().V2.rythme;
  assert.equal(R.retard('2026-11-01', 30, '2026-12-03'), 2);
  assert.equal(R.retard('2026-11-03', 30, '2026-12-03'), 0);
  assert.equal(R.retard('2026-11-20', 30, '2026-12-03'), 0);
  assert.equal(R.retard('', 30, '2026-12-03'), null);
  assert.equal(R.retard('2026-11-01', null, '2026-12-03'), null);
});

test('le rythme proposé suit le palier (A 30, B 60, C 90) et le rythme saisi par l’équipe l’emporte', () => {
  const R = contexte([
    { id: '9400001', ca: 80000 }, { id: '9400002', ca: 20000 }, { id: '9400003', ca: 900 }, { id: '9400004' },
  ]).V2.rythme;
  assert.equal(R.propose('9400001'), 30);
  assert.equal(R.propose('9400002'), 60);
  assert.equal(R.propose('9400003'), 90);
  assert.equal(R.propose('9400004'), null, 'CA inconnu : rien de proposé');
  R._poserSaisi({ '9400001': 45 });
  assert.equal(R.jours('9400001'), 45);
  assert.equal(R.jours('9400002'), 60);
  assert.equal(R.jours('9400004'), null);
});

test('« Vos clients » : en retard d’abord, compte en tête, menu du rythme ; rien de faux si la lecture a raté', () => {
  const src = lire('v2-todo-mois.js');
  assert.match(src, /RY\.etat\(\) === 'ok' \? RY\.jours\(k\) : null/, 'pas de retard tant que les rythmes saisis ne sont pas lus');
  assert.match(src, /if \(x\.ret !== y\.ret\) return y\.ret - x\.ret;/, 'la plus en retard d’abord');
  assert.match(src, /en retard sur leur rythme de visite/);
  assert.match(src, /V2\.todoMois\.rythme\(/);
  // le menu : 16 px (pas de zoom sur iPhone) et 44 px de haut
  assert.match(src, /\.tm-ry\{[^}]*height:44px[^}]*appearance:none/);
  assert.match(src, /\.tm-cli-ry \.tm-ry\{flex:1;font-size:16px\}/, 'au téléphone : 16 px, pas de zoom sur iPhone');
});

test('v2-rythme.js est chargé avant v2-todo-mois.js', () => {
  const html = lire('index.html');
  const l = html.match(/window\.V2_MODULES = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map(x => x.slice(1, -1));
  assert.ok(l.indexOf('v2-rythme.js') >= 0);
  assert.ok(l.indexOf('v2-rythme.js') < l.indexOf('v2-todo-mois.js'));
});

// ── Le chemin réel : v2-rythme.js + v2-todo-mois.js ensemble, sur une fausse base (même banc que rdv-mois-clients) ──
const MOIS = lire('v2-todo-mois.js'), RYTHME = lire('v2-rythme.js');
function isoLocal(d) { return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2); }
const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return isoLocal(d); };
const attendre = async (n = 8) => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)); };

function fausseBase(lignes, { erreur = false, opposes = [], panne = '' } = {}) {
  const lus = [];
  const from = (t) => {
    const q = { t, f: [] };
    const o = {
      select() { return o; }, order() { return o; }, limit() { return o; }, maybeSingle() { return o; },
      eq(k, v) { q.f.push(k + '=' + v); return o; }, gte(k, v) { q.f.push(k + '>=' + v); return o; },
      lte(k, v) { q.f.push(k + '<=' + v); return o; }, lt(k, v) { q.f.push(k + '<' + v); return o; }, not(k, op) { q.f.push(k + ' not ' + op); return o; },
      // oxlint-disable-next-line unicorn/no-thenable -- faux client Supabase : le vrai se lit avec await, il doit donc avoir then
      then(ok, ko) { lus.push(q); return Promise.resolve((erreur && t === 'rdv') || t === panne ? { data: null, error: { message: 'panne' } } : { data: lignes[t] || [], error: null }).then(ok, ko); }
    };
    return o;
  };
  // oxlint-disable-next-line unicorn/no-thenable -- idem pour rpc
  const rpc = (n) => ({ then(ok, ko) { return Promise.resolve({ data: n === 'rdv_opposes' ? opposes : [], error: null }).then(ok, ko); } });
  return { sb: { from, rpc }, lus };
}

function monter(fichiers, V2extra = {}, elements = {}) {
  const doc = {
    getElementById: (id) => elements[id] || null, querySelector: () => null, querySelectorAll: () => [],
    createElement: () => ({ set textContent(t) {}, appendChild() {} }), head: { appendChild() {} },
    addEventListener() {}
  };
  const ctx = {
    console, Date, Math, JSON, String, Number, Array, Object, Promise, setTimeout, clearTimeout, RegExp,
    document: doc, navigator: { userAgent: 'node', platform: 'node', maxTouchPoints: 0 },
    localStorage: { getItem: () => null, setItem() {} },
    matchMedia: () => ({ matches: false }), addEventListener() {}, removeEventListener() {}
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.V2 = Object.assign({ user: { id: 'u-moi', name: 'Moi', commercial: 'AAA' } }, V2extra);
  vm.createContext(ctx);
  fichiers.forEach((f) => vm.runInContext(f, ctx));
  return ctx;
}

const PORTEFEUILLE = [
  { id: '9000001', name: 'PHARMACIE DES ESSAIS', ville: 'VILLE-A', comms: ['AAA'] },   // reconnue dans l'agenda, à J+3
  { id: '9000002', name: 'PHARMACIE DU BANC', ville: 'VILLE-B', comms: ['AAA'] },      // rendez-vous JARVIS, à J+5
  { id: '9000003', name: 'PHARMACIE DE LA SONDE', ville: 'VILLE-C', comms: ['AAA'] },  // vue il y a longtemps, a un mail
  { id: '9000004', name: 'PHARMACIE DU TEMOIN', ville: 'VILLE-D', comms: ['AAA'] },    // jamais vue, téléphone seul
  { id: '9000005', name: 'PHARMACIE DU REFUS', ville: 'VILLE-E', comms: ['AAA'] },     // a demandé à ne plus être sollicitée
  { id: '9000009', name: 'PHARMACIE DU COLLEGUE', ville: 'VILLE-F', comms: ['BBB'] }   // pas à lui
];

function pret(base, extra = {}) {
  return Object.assign({
    sb: () => base.sb,
    pharmacies: PORTEFEUILLE,
    todo: { tous: () => [], libelle: (t) => t.note, tombeLe: () => false },
    rdv: { proposer() {} },
    rdvInfo: (k) => k === '9000003' ? { email: 'essai@exemple.invalid' } : k === '9000004' ? { tel: '00 00 00 00 00' } : {},
    rdvVuLe: (k) => k === '9000003' ? '2025-01-15' : null,
    rdvAgenda: { relever: () => Promise.resolve(null), charger: () => Promise.resolve({ actif: true, hote: 'calendar.google.com', dernier_ok: new Date().toISOString() }) },
    rdvAlias: { charger: () => Promise.resolve({}) },
    planningIndex: () => ({ porte: [], nat: [] }),
    planningAppelerAgenda: () => Promise.resolve({ ok: true, evenements: [
      { date: plus(3), debut: '09:30:00', fin: '10:30:00', jour_entier: false, titre: 'RDV Pharmacie des Essais' }
    ] })
  }, extra);
}
const RECO = { apparier: (t) => /essais/i.test(t) ? { officine: { id: '9000001', name: 'PHARMACIE DES ESSAIS', ville: 'VILLE-A' }, etat: 'reconnu' } : {} };

function rendre(profils, { profilKo = false } = {}) {
  const base = fausseBase({ rdv: [], profils: profils || [] }, { panne: profilKo ? 'profils' : '' });
  const ctx = monter([RYTHME, MOIS], pret(base, {
    seuilsPalier: () => ({ a: 50000, b: 15000, mois: 10 }),
    rdvVuLe: (k) => ({ '9000003': '2025-01-15', '9000001': plus(-40), '9000002': plus(-10) })[k] || null,
    planningAppelerAgenda: () => Promise.resolve({ ok: true, evenements: [] })
  }));
  ctx.WML_OFFICINES = [{ id: '9000001', ca: 90000 }, { id: '9000002', ca: 20000 }, { id: '9000003', ca: 3000 }];
  ctx.V2RECO = { apparier: () => ({}) };
  return { ctx, base };
}

test('chemin réel : rythmes lus dans les profils, la plus en retard d’abord, le compte et le menu', async () => {
  const { ctx, base } = rendre([{ scope_id: '9000002', data: { rythme_visite: '7' } }]);
  ctx.V2.todoMois.html(); await attendre(12);
  const h = ctx.V2.todoMois.html();
  assert.match(h, /<h2 class="tm-cht">Vos clients<\/h2>/, 'marqueur : la section est là');
  assert.ok(base.lus.some((q) => q.t === 'profils' && q.f.includes('scope_type=client') && q.f.includes('data->>rythme_visite not is')), 'une lecture des rythmes saisis');
  // 9000003 : C (90 j), vue le 15/01/2025 → très en retard ; 9000001 : A (30 j), vue il y a 40 j → 10 j ;
  // 9000002 : B mais 7 j saisis par l'équipe, vue il y a 10 j → 3 j ; 9000004 : jamais vue, pas de retard
  assert.match(h, /<b>3<\/b> en retard sur leur rythme de visite/);
  const sans = h.split('Rendez-vous posé <b>')[0];
  const i3 = sans.indexOf('<b>Sonde</b>'), i1 = sans.indexOf('<b>Essais</b>'), i2 = sans.indexOf('<b>Banc</b>'), i4 = sans.indexOf('<b>Temoin</b>');
  assert.ok(i3 > 0 && i3 < i1 && i1 < i2 && i2 < i4, 'ordre : la plus en retard d’abord, la jamais vue après');
  assert.match(sans, /en retard de 10 jours/);
  assert.match(sans, /<b>Sonde<\/b>.*?en retard de \d+ mois/, 'au-delà de deux mois, en mois');
  assert.match(sans, /en retard de 3 jours/);
  assert.match(sans, /<option value="" selected>Tous les 30 j \(client A\)<\/option>/, 'rythme proposé par le palier');
  assert.match(sans, /<option value="7" selected>Tous les 7 jours<\/option>/, 'rythme saisi hors liste : visible et choisi dans le menu');
});

test('chemin réel : rythmes illisibles = aucun « en retard » affiché, menu grisé', async () => {
  const { ctx } = rendre(null, { profilKo: true });
  ctx.V2.todoMois.html(); await attendre(12);
  const h = ctx.V2.todoMois.html();
  assert.match(h, /<h2 class="tm-cht">Vos clients<\/h2>/);
  assert.doesNotMatch(h, /en retard de \d+ jour/);
  assert.doesNotMatch(h, /en retard sur leur rythme/);
  assert.match(h, /class="tm-ry"[^>]* disabled/);
});
