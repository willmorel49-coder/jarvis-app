// Tournées : une seule mise en forme de chiffres (consigne de Will du 02/12/2026).
// Fiche d'une tournée : tous les chiffres en tableaux trn-cmpt. Tuiles → « L'essentiel » ; nuage → tableau « souvent pour peu de marge »
// et barres « Où part la rentabilité » retirées (deux choix cliqués de Will, 03/12) ; familles en tableau ; liste : 2 gros chiffres → une phrase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const js = readFileSync(new URL('../crm/v2/v2-tournees.js', import.meta.url), 'utf8');
const ess = readFileSync(new URL('../crm/v2/v2-tournees-essentiels.js', import.meta.url), 'utf8');

test('Tournées : plus aucune tuile, barre de famille, nuage ni barres de rentabilité', () => {
  for (const x of ['trn-tile', 'trn-fam"', 'trn-dl6', 'trn-ch-renta', 'trn-ch-nuage', 'function chRenta', 'function chNuage', 'ouvrir-nuage', 'plus-renta', '<dl>']) assert.equal(js.includes(x), false, x);
});
test('Tournées : « L\'essentiel » garde les 6 chiffres des tuiles et leurs repères', () => {
  assert.match(js, /id="trn-tot"><section class="trn-card"[^>]*><h2 id="trn-h-tot">L’essentiel de la tournée<\/h2>/);
  for (const k of ['ca_mois', 'taux', 'cmd_mois', 'renta_mois', 'nb_perte']) assert.ok(js.includes("data-chk=\"t.' + c + '." + k + "\""), k);
  for (const k of ['ca', 'marge', 'cmd', 'marge_cmd', 'cout', 'renta']) assert.ok(new RegExp("ligne\\('[^']+', x\\." + k + ", '" + k + "'").test(js), k);
  for (const l of ["ligne('CA'", "ligne('Notre marge'", "ligne('Commandes'", "ligne('Marge par commande'", "ligne('Coût des livraisons'", "ligne('Rentabilité'"]) assert.ok(js.includes(l), l);
});
test('Tournées : le nuage est remplacé par le tableau des clientes souvent pour peu de marge, même règle (C.souventPeu)', () => {
  assert.match(js, /<h2 id="trn-h-souvent">Commandent souvent, pour peu de marge<\/h2>/);
  assert.match(js, /function souvent\(\) \{[\s\S]*?C\.souventPeu\(tb\)[\s\S]*?id="trn-souv-t"/);
  assert.ok(js.includes("function graphiques() { plis(); chMois(); souvent(); surligner(); }"));
  assert.ok(js.includes("closest('#trn-souv-t tr[data-p], #trn-lst tr[data-p]')"), 'clavier : Entrée choisit une cliente du tableau');
});
test('Tournées : familles, détail d\'une cliente et « Et si » sont des tableaux trn-cmpt', () => {
  assert.ok(js.includes('<table class="trn-cmpt" id="trn-fam-t">'));
  assert.ok(js.includes("'<table class=\"trn-cmpt trn-c3\"><tbody>' + dd('Commandes par mois'"));
  assert.match(js, /var h = '<table class="trn-cmpt trn-c3"><tbody><tr><th scope="row">Rentabilité par mois aujourd’hui/);
});
test('Tournées : liste — les 2 gros chiffres deviennent une phrase sous le titre', () => {
  assert.ok(js.includes('<p class="trn-bil" id="trn-bil">Les '));
  assert.equal(/trn-bil"><div>/.test(js), false);
});
test('Essentiels de la T10 : posés après « L\'essentiel » (#trn-tot), plus après les tuiles', () => {
  assert.ok(ess.includes("root.querySelector('#trn-tot')"));
  assert.equal(ess.includes("querySelector('.trn-tiles')"), false);
});
