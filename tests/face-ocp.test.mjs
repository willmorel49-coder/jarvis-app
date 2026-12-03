/* Dossier « Face à OCP » : calcul et écran, sur des données FICTIVES (aucune condition réelle dans le dépôt). */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const src = fs.readFileSync(new URL('../crm/v2/v2-concurrents-ocp.js', import.meta.url), 'utf8');
const noop = () => {};
// A : remboursable, intégral 0,5 / boîte, OCP 0,2 (palier 2) puis 0,8 (palier 5). F : Sanofi/UPSA. N : non remboursable.
const D = {
  maj: '2026-01-01', source: 'source fictive', periode: { libelle: 'janvier → février 2026', nb_mois: 2 }, palier_note: 'note palier fictive',
  produits: { A: [10, 0.5, 0.8, 5, [[2, 0.2], [5, 0.8]]], X: [4, 0.3, 0.1, 2, [[2, 0.1]]] },
  fixe: { F: [2, 0.25, 0.3, 3, [[3, 0.3]]] }, nr: { N: [6, [[2, 5.5], [5, 5.0]]] },
  noms: { A: 'PRODUIT A', X: 'PRODUIT X', F: 'PRODUIT F', N: 'PRODUIT N' }, bornes: [], conditions: [], reseau: {}
};
function monde(ventes) {
  const win = { document: { getElementById: () => null, createElement: () => ({}), head: { appendChild: noop } }, location: { hash: '' }, history: { replaceState: (a, b, h) => { win.location.hash = h; } },
    OCP_DATA: D, V2: { esc: (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;'), topbar: () => '',
      pharmacies: [{ id: 'P1', name: 'PHARMACIE FICTIVE', ville: 'V' }], voitVentesDe: () => true, pharmaVentesDe: () => ventes, go: noop } };
  win.window = win; vm.runInNewContext(src, win); return win;
}
const v = (cip, qte, month, net) => ({ artCode: cip, qte, year: 2026, month, mntNetHt: net || 0 });

test('calcul : palier atteint par mois, meilleur palier, boîtes sous le premier palier', () => {
  const { V2 } = monde([]);
  const C = V2.ocpCalcul([{ cip: 'A', q: 6, mois: 1 }, { cip: 'A', q: 1, mois: 2 }, { cip: 'A', q: 3, mois: 2 }, { cip: 'A', q: -4, mois: 2 }, { cip: 'Z', q: 9, mois: 1 }], D);
  const a = C.prods[0];
  assert.equal(C.prods.length, 1); assert.equal(a.q, 10);                 // 6 + 1 + 3 ; la ligne négative et le produit inconnu ne comptent pas
  assert.equal(a.totIp, 5); assert.equal(a.totBest, 8);                   // 10 × 0,5 ; 10 × 0,8
  assert.ok(Math.abs(a.mois - (6 * 0.8 + 4 * 0.2)) < 1e-9);              // mois 1 : 6 ≥ 5 → 0,8 ; mois 2 : 1+3 = 4 ≥ 2 → 0,2
  assert.equal(a.qPal, 10); assert.ok(a.devantBest);
  assert.ok(Math.abs(a.gapMois - 6 * 0.3) < 1e-9);                        // seul le mois 1 passe devant (0,8 > 0,5)
  const C2 = V2.ocpCalcul([{ cip: 'X', q: 1, mois: 1 }], D);
  assert.equal(C2.T.qSous, 1); assert.equal(C2.T.mois, 0);                // sous le premier palier : OCP ne rend rien
});

test('Sanofi/UPSA : net lu dans la vente, sinon la valeur de repli', () => {
  const { V2 } = monde([]);
  const avec = V2.ocpCalcul([{ cip: 'F', q: 10, mois: 1, net: 17.5 }], D).fixe[0];
  assert.ok(Math.abs(avec.nous - 0.25) < 1e-9 && avec.reel);              // 2 − 17,5 / 10 = 0,25
  const sans = V2.ocpCalcul([{ cip: 'F', q: 10, mois: 1, net: 0 }], D).fixe[0];
  assert.equal(sans.nous, 0.25); assert.ok(!sans.reel);                   // repli
  const net = V2.ocpCalcul([{ cip: 'F', q: 10, mois: 1, net: 25 }], D).fixe[0];
  assert.equal(net.nous, 0);                                              // net au-dessus du prix grossiste : 0, jamais négatif
});

test('écran pharmacie : prix par boîte × boîtes = total, vocabulaire, adresse propre, aucun export', () => {
  const win = monde([v('A', 6, 1), v('A', 4, 2), v('X', 3, 1), v('F', 4, 1, 7), v('N', 5, 1)]);
  const root = { innerHTML: '' }; win.V2.ocpRender(root, 'ocp/P1', '');
  const h = root.innerHTML;
  assert.match(h, /Face à OCP/); assert.match(h, /Là où OCP rend plus/); assert.match(h, /Prix grossiste/); assert.match(h, /OCP \/ boîte/);
  assert.match(h, /note palier fictive/);
  assert.doesNotMatch(h.replace(/<[^>]+>/g, ' '), /remise|groupement|Exporter|Excel|PDF/i);
  assert.equal(win.location.hash, '#concurrents/ocp/P1');
});
