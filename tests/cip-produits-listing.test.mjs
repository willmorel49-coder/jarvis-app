// 03/12/2026 — retour des commerciaux : le CIP de CHAQUE produit des listings Intégral / groupement,
// sur la feuille du listing (5 premiers + « Adapter la liste ») et dans le PDF remis au pharmacien.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ph = readFileSync(new URL('../crm/v2/v2-pharma.js', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../crm/v2/v2-pdf-prospect.js', import.meta.url), 'utf8');

test('la feuille du listing écrit le CIP sous chaque produit (5 premiers et liste à adapter)', () => {
  const feuille = ph.slice(ph.indexOf('function fbFeuilleListe'), ph.indexOf('function lpCompte'));
  assert.match(feuille, /l1CatLabel\(x\.cat\)\) \+ lpCipTxt\(x\.r\)/);
  const li = ph.slice(ph.indexOf('function lpLi'), ph.indexOf('function fbFeuilleAdapter'));
  assert.match(li, /lpCipTxt\(r\)/);
  assert.match(ph, /function lpCipTxt\(r\) \{ var c = lpCip\(r && r\.cip\); return c \? ' · <span class="fbs-cip">CIP ' \+ esc\(c\)/);
});

test('le PDF garde le CIP de chaque ligne et l’affiche dans une colonne du style 1', () => {
  assert.match(pdf, /cip: String\(r\.cip == null \? '' : r\.cip\)\.replace\(\/\[\^0-9A-Za-z\]\/g, ''\)/);
  const v1 = pdf.slice(pdf.indexOf('function v1('), pdf.indexOf('function v2('));
  assert.match(v1, /<div style="width:84px">CIP<\/div>/);
  assert.match(v1, /esc\(r\.cip\) \+ '<\/div>'/);
});
