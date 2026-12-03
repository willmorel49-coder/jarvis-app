// 03/12/2026 — Groupements de l'espace Escale (classement + carte, v2-grp-escale.js) : branché dans l'espace Escale SEULEMENT.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const R = new URL('../crm/v2/', import.meta.url);
const lire = (f) => fs.readFileSync(new URL(f, R), 'utf8');

test('v2-grp-escale.js est chargé par index.html, juste après v2-pharma.js', () => {
  assert.match(lire('index.html'), /'v2-pharma\.js', 'v2-grp-escale\.js'/);
});
test('la sous-vue Groupements ne bascule sur l\'écran Escale que sous V2_BRAND.escale', () => {
  const p = lire('v2-pharma.js');
  assert.match(p, /if \(!selGroup && window\.V2_BRAND && window\.V2_BRAND\.escale && V2\.pages\.grpEscale\) \{ V2\.pages\.grpEscale\.render\(root\); return; \}/);
});
test('écran Escale : classement, carte, aucun « Intégral », chiffres justes sur un petit jeu', () => {
  const doc = { getElementById: () => null, createElement: () => ({}), head: { appendChild() {} } };
  const V2 = { esc: (s) => String(s).replace(/[&<>"']/g, ''), ESCALE_COMMS: ['Guy', 'Tiffany'],
    pharmacies: [
      { id: 'a', name: 'PH A', ville: 'Lille', cp: '59000', groupement: 'Alpha', lat: 50.6, lng: 3.06, comms: ['Guy'] },
      { id: 'b', name: 'PH B', ville: 'Arras', cp: '62000', groupement: 'Alpha', lat: 50.3, lng: 2.78, comms: ['Tiffany'] },
      { id: 'c', name: 'PH C', ville: 'Paris', cp: '75001', groupement: '—', lat: 48.86, lng: 2.35, comms: ['Guy'] }],
    sales: [
      { pharmacyId: 'a', year: 2026, month: 1, commercial: 'Guy', mntNetHt: 1000 },
      { pharmacyId: 'a', year: 2026, month: 11, commercial: 'Guy', mntNetHt: 500 },
      { pharmacyId: 'b', year: 2026, month: 11, commercial: 'Tiffany', mntNetHt: 2000 },
      { pharmacyId: 'c', year: 2026, month: 2, commercial: 'Guy', mntNetHt: 300 }],
    topbar: () => '<nav></nav>', pages: {} };
  const ctx = { window: {}, document: doc, fetch: () => new Promise(() => {}), console };
  ctx.window.V2 = V2; ctx.V2 = V2;
  vm.createContext(ctx); vm.runInContext(lire('v2-grp-escale.js'), ctx);
  const root = { innerHTML: '' };
  V2.pages.grpEscale.render(root);
  const h = root.innerHTML;
  assert.match(h, /ges-rang/); assert.match(h, /Chargement de la carte/);
  assert.doesNotMatch(h, /Int[ée]gral|NaN|undefined/);
  assert.match(h, /<b>4 k€<\/b><span>CA Escale/, 'CA total = 3 800 € arrondi au k€');
  assert.match(h, /janvier à novembre 2026/);
  assert.match(h, /Alpha<small>2 officines/);
  assert.match(h, /Sans groupement<small>1 officine/);
  assert.match(h, /Sans achat sur les 3 derniers mois<small>1 officine/, 'PH C : achat en février seulement');
});
