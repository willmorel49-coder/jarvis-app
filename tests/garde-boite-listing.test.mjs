// 03/12/2026 — Will (question cliquée) : « ce que nous gardons par boîte » à côté de la part du réseau, dans les opportunités
// du listing, VUE INTÉGRAL SEULEMENT — jamais en vue pharmacien, jamais au PDF ni à l'Excel.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const ph = readFileSync(new URL('../crm/v2/v2-pharma.js', import.meta.url), 'utf8');
const cp = readFileSync(new URL('../crm/v2/v2-comptoir.js', import.meta.url), 'utf8');
const pdf = readFileSync(new URL('../crm/v2/v2-pdf-prospect.js', import.meta.url), 'utf8');

// 03/12/2026 (Will, maquette v5) : plus de vue Intégral sur la page → le repère ne se dessine plus nulle part (0 « nous gardons » à l'écran).
test('le repère ne se dessine plus : une seule vue, montrable au pharmacien', () => {
  const f = ph.slice(ph.indexOf('function lpGardeTxt'), ph.indexOf('function lpBandeau'));
  assert.match(f, /function lpGardeTxt\(\) \{ return ''; \}/);
  assert.doesNotMatch(ph, /'[^'\n]*nous gardons/, 'aucune chaîne affichée ne dit « nous gardons »');
});
test('la feuille du listing et la liste à adapter portent le repère', () => {
  const feuille = ph.slice(ph.indexOf('function fbFeuilleListe'), ph.indexOf('function lpCompte'));
  assert.match(feuille, /lpCipTxt\(x\.r\) \+ lpGardeTxt\(x\.r\)/);
  const li = ph.slice(ph.indexOf('function lpLi'), ph.indexOf('function fbFeuilleAdapter'));
  assert.match(li, /lpGardeTxt\(r\)/);
});
test('passer en vue pharmacien efface le repère de la feuille ouverte', () => {
  const v = ph.slice(ph.indexOf('V2.pharmaVue = function'), ph.indexOf('V2.pharmaVue = function') + 900);
  assert.match(v, /if \(v === 'pharmacien'\) .*#fbs \.fbs-gd/);
});
test('le chiffre est celui de la tuile « Notre marge » du panneau produit', () => {
  const f = cp.slice(cp.indexOf('V2.comptoir.notreMargeBoite'), cp.indexOf('V2.comptoir.notreMargeBoite') + 700);
  assert.match(f, /notreMargeDe\(/);
  assert.match(f, />= DATE_MG_2027/);
});
test('jamais au PDF ni à l’Excel', () => {
  assert.doesNotMatch(pdf, /lpGarde|notreMargeBoite|nous gardons/i);
  const x = ph.slice(ph.indexOf('V2.pharmaListXlsx'), ph.indexOf('V2.pharmaListXlsx') + 6000);
  assert.doesNotMatch(x, /lpGarde|notreMargeBoite/);
  assert.equal((ph.match(/lpGardeTxt\(/g) || []).length, 4);   // la définition + les deux lignes du listing + « À pousser », nulle part ailleurs
});
test('la feuille « À pousser » porte le repère, sur le prix net de la ligne', () => {
  const f = ph.slice(ph.indexOf('function fbFeuillePousser'), ph.indexOf('function fbFeuilleLogiciel'));
  assert.match(f, /lpGardeTxt\(r\)/);
  const a = ph.slice(ph.indexOf('function aPousser'), ph.indexOf('function recoScopeToggle'));
  assert.match(a, /prix_ip: ip/);
});
