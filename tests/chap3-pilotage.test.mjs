// 03/12/2026 — chapitre 3 de la fiche officine « Par catégorie, mois par mois » : maquette v1 « Pilotage à la lettre » (choix de Will).
// Ce test lance le VRAI code de v2-pharma.js (officine et chiffres fictifs) et garde :
//  1. le titre du chapitre, et le bouton du sommaire qui garde « Catégories » ;
//  2. le cumul par tranche de prix et le Top 10 ne sont plus dans le chapitre 3 (retirés, pas repliés) ;
//  3. les trois boutons d'unité, une ligne par catégorie (Biosimilaires toujours, « Autres produits » en dernier) ;
//  4. les valeurs affichées sont celles de la source (partByM / caByM / qByM, les mêmes que l'ancien analyseParts) ;
//  5. vue pharmacien : le mot « réseau » n'existe pas (ligne : versions vi-int écartées ; panneau : écrit pour la vue pharmacien) ;
//  6. en € et en boîtes, la comparaison se fait à SA moyenne, même en vue Intégral ; en part, vue Intégral : le réseau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lire } from './aide-css-telephone.mjs';

const src = lire('v2-pharma.js');
const fn = (nom) => { const i = src.indexOf('  function ' + nom + '('); assert.ok(i > 0, nom + ' introuvable'); return src.slice(i, src.indexOf('\n  }\n', i) + 5); };
const BLOC = (() => { const i = src.indexOf('  var FC3 = {'), j = src.indexOf('  function fdrPage(c) {'); assert.ok(i > 0 && j > i, 'bloc du chapitre 3 introuvable'); return src.slice(i, j); })();
const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
const MOISL = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

const N = 6, K0 = 2026 * 12 + 2;   // mars → août 2026
const pts = Array.from({ length: N }, (_, i) => ({ mk: K0 + i, label: MOIS[(K0 + i) % 12], year: 2026, ca: 10000 + i * 500 }));
const cat = (key, label, color, p, ca, q, net, extra = {}) => ({ key, label, sub: '', color, ca: ca.reduce((a, b) => a + b, 0), partByM: p, caByM: ca, qByM: q, netPartByM: net, top: [], ...extra });
const A = {
  pts, n: N, i0: 0, nAct: N, qTot: [500, 520, 540, 560, 580, 600],
  cats: [
    cat('mi', 'Princeps · Intermédiaires', '#0050E6', [40, 41, 42, 43, 44, 45], [4000, 4100, 4200, 4300, 4400, 4500], [200, 210, 220, 230, 240, 250], [30, 31, 32, 33, 34, 35],
      { sub: '4,33 – 468 €', top: [{ designation: 'PRODUIT A', ca: 9000, qte: 120 }, { designation: 'PRODUIT B', ca: 6000, qte: 1 }] }),
    cat('biosim', 'Biosimilaires', '#6D4FC4', [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [3, 3, 3, 3, 3, 3]),
    cat('nr', 'Non remboursés', '#4A5878', [10, 10, 10, 10, 10, 10], [1000, 1000, 1000, 1000, 1000, 1000], [50, 50, 50, 50, 50, 50], [8, 8, 8, 8, 8, 8]),
    cat('gen', 'Génériques', '#737A8C', [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0], [5, 5, 5, 5, 5, 5])   // jamais commandée : absente de la liste
  ],
  autres: { key: 'autres', label: 'Autres produits', color: '#9AA1B2', sansReseau: true, netPartByM: [], partByM: [5, 5, 5, 5, 5, 5], caByM: [500, 500, 500, 500, 500, 500], qByM: [20, 20, 20, 20, 20, 20], ca: 3000, top: [] }
};

function monde(vue = 'pharmacien') {
  const MOIS_K = (k, long) => (long ? MOISL : MOIS)[k % 12] + ' ' + Math.floor(k / 12);
  const doc = {
    getElementById: () => null, querySelector: (s) => (s === '.pha-wrap' ? { getAttribute: () => vue } : null), querySelectorAll: () => [],
    documentElement: { classList: { add() {}, remove() {} } }
  };
  const V2 = { fmtEur: (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' €', fmtNum: (n) => String(Math.round(n)) };
  const code = fn('cap').replace(/^\s*function cap/, 'function cap') + fn('fmtPart') + BLOC + '; return { fdrCategories: fdrCategories, fc3Sous: fc3Sous, fc3PanHtml: fc3PanHtml, fc3TeteHtml: fc3TeteHtml, fc3LectureHtml: fc3LectureHtml, fc3LegendeHtml: fc3LegendeHtml, fc3DuelHtml: fc3DuelHtml, fc3Cat: fc3Cat, etat: FC3, unite: V2.fdrC3Unite, pas: V2.fdrC3Pas };';
  const f = new Function('V2', 'esc', 'cl1MoisK', 'CL1_MC', 'CL1_ML', 'cl1PerA', 'document', 'window', code)(
    V2, (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'), MOIS_K, MOIS, MOISL, () => 'de mars à août 2026', doc,
    { scrollY: 0, innerWidth: 1280, scrollTo() {}, addEventListener() {} });
  return { ...f, V2 };
}
const page = (m) => m.fdrCategories({ pid: 'P1', A });
const sansInt = (h) => h.replace(/<span class="fc3-e vi-int">.*?<\/span>(?=<span class="fc3-e vi-ph">)/g, '').replace(/<span class="fc3-e vi-int">vs [^<]*<\/span>/g, '');

test('le titre du chapitre 3 est « Par catégorie, mois par mois », le bouton du sommaire garde « Catégories »', () => {
  assert.match(src, /var FDR_CH = \[.*\[3, 'Par catégorie, mois par mois'\]/);
  assert.match(src, /var FDR_SOM = \[[^\]]*'Catégories'/);
  assert.ok(!/Par catégorie et tranche de prix/.test(src.replace(/\/\/.*$/gm, '')), 'l\'ancien titre ne reste dans aucun texte affiché');
});

test('le chapitre 3 n\'appelle plus ni le cumul par tranche de prix ni le Top 10, et n\'a plus de titre en double', () => {
  const l = src.slice(src.indexOf('    h += fdrChapitre(3,'), src.indexOf('    h += fdrChapitre(4,'));
  assert.match(l, /fdrCategories\(c\)/);
  assert.ok(!/tranches|top5|m5Replie|analyseParts/.test(l), 'ni tranches, ni Top 10, ni ancien mois par mois dans le chapitre 3');
  assert.ok(!/fdr-mois-t/.test(src.slice(src.indexOf('  function fdrPage(c) {'), src.indexOf('  function fdrPliCles(c) {'))), 'le doublon de titre interne est supprimé');
  const h = page(monde());
  assert.ok(!/Top 10|tranche de prix|pha-tabs|pha-tbl|Marge du pharmacien/.test(h), 'rien du cumul ni du Top 10 dans le corps');
  assert.equal((h.match(/<h3/g) || []).length, 0, 'aucun titre interne dans le corps du chapitre');
});

test('trois boutons d\'unité, une ligne par catégorie : Biosimilaires toujours, Autres produits en dernier, une catégorie jamais commandée absente', () => {
  const h = page(monde());
  assert.deepEqual([...h.matchAll(/<button type="button" class="fc3-segb" data-u="(\w+)"[^>]*>([^<]*)</g)].map((x) => x[1] + ':' + x[2]), ['part:Part en %', 'eur:Chiffre d’affaires', 'vol:Boîtes']);
  assert.match(h, /data-u="part" aria-pressed="true"/);
  assert.deepEqual([...h.matchAll(/class="fc3-row[^"]*" data-k="(\w+)"/g)].map((x) => x[1]), ['mi', 'biosim', 'nr', 'autres']);
  assert.match(h, /aria-label="Mois précédent"/); assert.match(h, /aria-label="Mois suivant" onclick="V2\.fdrC3Pas\(1\)" disabled/);
  assert.match(h, /<b aria-live="polite">août 2026<\/b>/, 'le dernier mois est lu par défaut');
  assert.match(h, /<b>Août 2026<\/b> : 12 500 € au total · 600 boîtes/);
});

test('les valeurs du dernier mois sont celles de la source (part, € et boîtes), comme l\'ancien analyseParts', () => {
  const m = monde(); const lig = (h, k) => { const i = h.indexOf('data-k="' + k + '"'); return h.slice(i, h.indexOf('</button>', i)); };
  const val = (r) => r.match(/<span class="fc3-n">([^<]*)<\/span><span class="fc3-u">([^<]*)</).slice(1, 3).join('|');
  let h = page(m);
  assert.equal(val(lig(h, 'mi')), '45|%');                 // partByM[5], fmtPart
  assert.equal(val(lig(h, 'biosim')), '0|%');
  m.unite('eur'); const e = m.etat;
  assert.equal(e.unit, 'eur');
  const b = m.fdrCategories({ pid: 'P1', A }); h = b;
  assert.equal(val(lig(h, 'mi')), '4 500|€');               // caByM[5]
  m.unite('vol'); h = m.fdrCategories({ pid: 'P1', A });
  assert.equal(val(lig(h, 'mi')), '250|boîtes');            // qByM[5]
});

test('vue pharmacien : aucun « réseau » visible (ligne sans ses versions vi-int, panneau écrit pour la vue pharmacien)', () => {
  const m = monde('pharmacien'); m.unite('part');
  const h = page(m), c = m.fc3Cat('mi');
  assert.ok(/réseau/.test(h), 'la ligne porte la version Intégral (masquée par vi-int, pas redessinée à la bascule)');
  assert.ok(!/réseau/i.test(sansInt(h)), 'sans les blocs vi-int, plus un seul « réseau » : ' + (sansInt(h).match(/.{30}réseau.{30}/i) || [''])[0]);
  const pan = m.fc3PanHtml(c) + m.fc3TeteHtml(c) + m.fc3LectureHtml(c) + m.fc3LegendeHtml(c) + m.fc3DuelHtml(c);
  assert.ok(!/réseau/i.test(pan), 'panneau : pas de « réseau » : ' + (pan.match(/.{30}réseau.{30}/i) || [''])[0]);
  assert.match(pan, /votre moyenne/);
});

test('vue Intégral : en part le réseau ; en € et en boîtes SA moyenne ; Autres produits sans repère réseau', () => {
  const m = monde('integral'); m.unite('part'); page(m);
  const c = m.fc3Cat('mi');
  assert.match(m.fc3LegendeHtml(c), /Moyenne du réseau/);
  assert.match(m.fc3DuelHtml(c), /au-dessus de<\/b> la moyenne du réseau \(\+10\spoints\)/);   // 45 − 35
  assert.match(m.fc3DuelHtml(c), /6 fois sur 6/);
  m.unite('eur'); page(m);
  assert.ok(!/réseau/.test(m.fc3LegendeHtml(c) + m.fc3DuelHtml(c)), 'en € : pas de réseau en euros inventé');
  assert.match(m.fc3LegendeHtml(c), /Sa moyenne sur 6 mois/);
  m.unite('part'); const h = page(m);
  const autres = h.slice(h.indexOf('data-k="autres"'));
  assert.match(autres, /fc3-e vi-int"><span class="fc3-pv">—<\/span>/, 'Autres produits : pas de repère réseau en vue Intégral');
});

test('les 5 premiers produits disent que c\'est sur la période, pas sur le mois', () => {
  const m = monde(); page(m);
  const h = m.fc3PanHtml(m.fc3Cat('mi'));
  assert.match(h, /produits les plus achetés sur toute la période \(de mars à août 2026\), pas sur le seul mois lu/);
  assert.match(h, /PRODUIT A/); assert.match(h, /1 boîte sur la période/);
  assert.match(m.fc3PanHtml(m.fc3Cat('nr')), /Aucun produit à montrer/);
});

test('le détail vit dans <body>, se ferme à Échap, et rien ne redessine la fiche', () => {
  const b = BLOC.replace(/\/\/.*$/gm, '');
  assert.match(b, /document\.body\.appendChild\(ov\)/);
  assert.match(b, /e\.key === 'Escape'/);
  assert.match(b, /hashchange/);
  assert.ok(!/V2\.render\(/.test(b), 'aucun V2.render dans le chapitre 3');
  assert.match(fn('fdrPage'), /fdrCategories\(c\)/);
});
