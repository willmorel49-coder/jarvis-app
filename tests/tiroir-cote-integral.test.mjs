// 03/12/2026 — maquette v5 (« Go, on code », Will) : le tiroir « Côté Intégral » (crm/v2/v2-tiroir.js).
// Règle gardée : tiroir FERMÉ = rien d'interne dans le DOM (contenu fabriqué à l'ouverture, vidé à la fermeture) ;
// sans repère dans la page, il ne s'ouvre pas ; Échap le ferme, sauf si une fenêtre <dialog> est ouverte par-dessus.
// Vrai code, faux document minimal (aucun navigateur) ; l'essai à l'écran se fait sous WebKit à part.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const SRC = readFileSync(new URL('../crm/v2/v2-tiroir.js', import.meta.url), 'utf8');

function monde({ hote = true } = {}) {
  const ids = {}, ecoute = {}, minuteurs = [];
  const fabrique = (tag) => {
    const cls = new Set(), attrs = {};
    const e = {
      tagName: tag.toUpperCase(), id: '', innerHTML: '', hidden: false, isConnected: true, focusAppels: 0,
      classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) },
      setAttribute: (k, v) => { attrs[k] = String(v); }, getAttribute: (k) => (k in attrs ? attrs[k] : null), removeAttribute: (k) => { delete attrs[k]; },
      addEventListener() {}, focus() { e.focusAppels++; }, querySelector: () => null, attrs
    };
    Object.defineProperty(e, 'className', { set: (v) => { String(v).split(/\s+/).forEach((c) => c && cls.add(c)); }, get: () => [...cls].join(' ') });
    return e;
  };
  const repere = fabrique('i'); repere.setAttribute('data-tir', 'fiche');
  let dialogOuvert = false;
  const document = {
    readyState: 'complete', activeElement: null,
    head: { appendChild() {} },
    body: { classList: { add() {}, remove() {} }, appendChild: (e) => { if (e.id) ids[e.id] = e; } },
    createElement: fabrique,
    // un élément écrit par innerHTML (tir-c, tir-act dans la coquille) existe dès que son parent est dans la page
    getElementById: (id) => {
      if (ids[id]) return ids[id];
      const parent = Object.values(ids).find((e) => String(e.innerHTML).includes('id="' + id + '"'));
      if (!parent) return null;
      const e = fabrique('div'); e.id = id; ids[id] = e; return e;
    },
    querySelector: (s) => (s.startsWith('.tir-hote') ? (hote && s.includes('"fiche"') ? repere : null) : (s === 'dialog[open]' ? (dialogOuvert ? {} : null) : null)),
    querySelectorAll: () => [],
    addEventListener: (ev, f) => { (ecoute[ev] = ecoute[ev] || []).push(f); }
  };
  const window = { console, addEventListener() {}, MutationObserver: null };
  const ctx = { window, document, V2: { route: { name: 'pharma', param: 'F1' } }, console,
    setTimeout: (f) => { minuteurs.push(f); return minuteurs.length; }, clearTimeout() {} };
  ctx.window.V2 = ctx.V2;
  // la surveillance de #v2-root (MutationObserver) n'a pas de sens ici : retirée du code lancé, sinon elle se relance sans fin
  vm.runInNewContext(SRC.replace("if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', surveiller); else surveiller();", ''), ctx);
  const tourner = () => { while (minuteurs.length) minuteurs.shift()(); };
  const touche = (key) => { const ev = { key, preventDefault() {} }; (ecoute.keydown || []).forEach((f) => f(ev)); };
  return { T: ctx.V2.tiroir, ids, tourner, touche, setDialog: (b) => { dialogOuvert = b; } };
}

const INTERNE = '<p>Notre marge 1 234 €</p><div id="tir-notes">NOTE</div><button>Comparer</button>';

test('fermé : le contenu interne n\'existe pas dans le DOM ; ouvert : il y est ; refermé : il disparaît', () => {
  const m = monde();
  let fabrique = 0;
  m.T.poser('fiche', () => { fabrique++; return { html: INTERNE, actions: '<button>Comparer</button>' }; });
  m.tourner();
  assert.equal(fabrique, 0, 'poser ne fabrique rien');
  assert.equal(m.T.etat().hote, true, 'marqueur positif : le repère de la fiche est vu');
  assert.ok(m.ids['tir-lang'], 'la languette existe');
  assert.equal(m.ids['tir-c'], undefined, 'aucun conteneur de contenu avant l\'ouverture');
  const lang = m.ids['tir-lang'];
  m.T.ouvrir(lang);
  assert.equal(fabrique, 1);
  assert.equal(m.T.ouvert(), true);
  assert.match(m.ids['tir-c'].innerHTML, /Notre marge/); assert.match(m.ids['tir-act'].innerHTML, /Comparer/);
  assert.equal(m.ids.tir.getAttribute('inert'), null, 'ouvert : le tiroir n\'est plus inerte');
  m.T.fermer();
  m.tourner();
  assert.equal(m.T.ouvert(), false);
  assert.equal(m.ids['tir-c'].innerHTML, '', 'refermé : plus de marge, de note ni de Comparer');
  assert.equal(m.ids['tir-act'].innerHTML, '');
  assert.equal(m.ids.tir.getAttribute('inert'), '', 'refermé : inerte');
  assert.ok(lang.focusAppels > 0, 'le focus revient au bouton d\'ouverture');
});

test('fermeture « vite » (changement d\'écran) : vidé tout de suite, sans attendre le glissement', () => {
  const m = monde();
  m.T.poser('fiche', () => INTERNE); m.tourner();
  m.T.ouvrir(); m.T.fermer(true);
  assert.equal(m.ids['tir-c'].innerHTML, '');
});

test('sans repère dans la page : ni ouverture ni contenu', () => {
  const m = monde({ hote: false });
  m.T.poser('fiche', () => INTERNE); m.tourner();
  assert.equal(m.T.etat().hote, false);
  m.T.ouvrir();
  assert.equal(m.T.ouvert(), false);
  assert.equal(m.ids['tir-c'], undefined);
  assert.equal(m.ids['tir-lang'].hidden, true, 'la languette est cachée');
});

test('Échap ferme le tiroir, sauf quand une fenêtre <dialog> est ouverte par-dessus', () => {
  const m = monde();
  m.T.poser('fiche', () => INTERNE); m.tourner();
  m.T.ouvrir();
  m.setDialog(true); m.touche('Escape');
  assert.equal(m.T.ouvert(), true, 'la fenêtre garde son Échap');
  m.setDialog(false); m.touche('Escape');
  assert.equal(m.T.ouvert(), false);
});

test('une erreur dans le contenu d\'un écran ne casse rien : phrase neutre, pas d\'exception', () => {
  const m = monde();
  m.T.poser('fiche', () => { throw new Error('boum'); }); m.tourner();
  const avertir = console.warn; console.warn = () => {};
  try { assert.doesNotThrow(() => m.T.ouvrir()); } finally { console.warn = avertir; }
  assert.match(m.ids['tir-c'].innerHTML, /Rien d’interne sur cet écran/);
});
