/* pilotage-escale.test.mjs — Pilotage de l'espace Escale (30/11/2026, Will : « l'accès Escale […] juste parfait en pilotage »).
 *
 * La fiche qui s'ouvre au toucher d'une ligne (« Notre marge », « Notre marge par client ») dit à qui rapporte la marge :
 * « Escale Pharma » dans l'espace Escale (même mot que la carte « Notre marge — ce que les ventes rapportent à … »),
 * « Intégral » ailleurs, au caractère près. On lit le code livré (v2-pilotage.js, v2-boot.js), pas une copie.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = join(dirname(dirname(fileURLToPath(import.meta.url))), 'crm', 'v2');
const PIL = readFileSync(join(DIR, 'v2-pilotage.js'), 'utf8');
const BOOT = readFileSync(join(DIR, 'v2-boot.js'), 'utf8');

test('fiche d\'une mesure : « Notre marge » et « Notre marge par client » nomment la marque de l\'espace', () => {
  assert.match(PIL, /def: 'Ce que les ventes de la période rapportent à ' \+ marqueNom\(\) \+ '\.'/);
  assert.match(PIL, /def: 'Ce qu’un client rapporte en moyenne à ' \+ marqueNom\(\) \+ ' chaque mois\.'/);
  assert.doesNotMatch(PIL, /def: '[^']*rapporte[^']*à Intégral/);   // plus aucune définition écrite en dur
});

test('marqueNom suit V2.notreMarge.marque : Escale Pharma dans l\'espace Escale, Intégral ailleurs (et sans le module)', () => {
  const src = /function marqueNom\(\) \{[^\n]*\}/.exec(PIL);
  assert.ok(src, 'marqueNom introuvable');
  const marque = /marque: function \(\) \{[^\n]*\},/.exec(BOOT);
  assert.ok(marque, 'V2.notreMarge.marque introuvable dans v2-boot.js');
  const monde = (escale, avecModule) => {
    const window = { V2_BRAND: escale ? { escale: true } : { name: 'JARVIS Pharma' } };
    const V2 = avecModule ? { notreMarge: new Function('window', 'return {' + marque[0].replace(/,$/, '') + '};')(window) } : {};
    return new Function('V2', 'window', src[0] + '; return marqueNom();')(V2, window);
  };
  assert.equal(monde(true, true), 'Escale Pharma');
  assert.equal(monde(false, true), 'Intégral');
  assert.equal(monde(true, false), 'Intégral');   // module absent (page factice) : texte d'origine
});
