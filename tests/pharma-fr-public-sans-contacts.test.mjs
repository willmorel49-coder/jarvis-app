// 01/12/2026 — étape 2c : le fichier PUBLIC de la carte ne porte plus aucun mail d'officine, et ne garde que les
// téléphones qui sont déjà ceux du FINESS (officines-infos-data.js, annuaire officiel). Les contacts enrichis vivent
// dans pharma-fr-contacts.js (gitignoré, seau donnees-protegees). Rouge = une régénération a remis des contacts en clair :
// relancer /usr/bin/python3 proteger_conditions.py
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const lire = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const brut = lire('crm/v2/pharma-fr-data.js');
const g = {};
new Function('window', brut)(g);
const D = g.PHARMA_FR;
const gi = {};
new Function('window', lire('crm/v2/officines-infos-data.js'))(gi);
const INFOS = gi.OFFICINES_INFOS || {};
const MSG = ' — relancer /usr/bin/python3 proteger_conditions.py';

// Même comparaison que proteger_conditions.py : chiffres seuls, « 33 » + 9 chiffres = « 0 » + 9 chiffres, 9 derniers chiffres.
const cle = t => {
  let d = String(t || '').replace(/\D/g, '');
  if (d.length === 11 && d.startsWith('33')) d = '0' + d.slice(2);
  return d.length >= 9 ? d.slice(-9) : d;
};

test('le fichier FINESS de comparaison est lisible (sinon le contrôle ne vaut rien)', () => {
  assert.ok(Object.keys(INFOS).length >= 10000, 'officines-infos-data.js : moins de 10 000 entrées');
});

test('aucune case mail (indice 11) du fichier public n\'est remplie' + MSG, () => {
  const pleines = D.p.filter(p => p[11]).length;
  assert.equal(pleines, 0, pleines + ' cases mail non vides');
});

test('le fichier public ne contient aucune adresse mail' + MSG, () => {
  const n = (brut.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []).length;
  assert.equal(n, 0, n + ' adresses trouvées');
});

test('au plus 1 % des téléphones du fichier public diffèrent de celui du FINESS' + MSG, () => {
  const autres = D.p.filter(p => {
    if (!p[9]) return false;
    const f = INFOS[String(p[13])];
    return !(f && f[1] && cle(f[1]) === cle(p[9]));
  }).length;
  assert.ok(autres <= D.p.length * 0.01, autres + ' téléphones sur ' + D.p.length + ' ne sont pas ceux du FINESS');
});
