// Le marché : une seule mise en forme de chiffres (consigne de Will du 02/12/2026).
// Les 4 tuiles du haut sont passées en lignes « libellé · valeur » (« L'essentiel »).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const js = readFileSync(new URL('../crm/v2/v2-marche-fr.js', import.meta.url), 'utf8');
test('Le marché : plus aucune tuile v2-kpi', () => { assert.equal(/v2-kpi/.test(js), false); });
test('Le marché : les chiffres du haut sont des lignes mfr-l dans « L\'essentiel »', () => {
  assert.match(js, /mfr-ess"><h2>L\\'essentiel<\/h2><div class="mfr-lignes">/);
  for (const l of ['Marché France en ', 'Nos officines qui en achètent', 'Là où il pèse le plus', 'Là où il pèse le moins']) assert.ok(js.includes(l), l);
});
