// Écran « Tournées » : horaires d'ouverture des officines (01/12/2026). Données FICTIVES, valeurs loin de toute vraie.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
globalThis.V2 = {};
const C = require('../crm/v2/v2-tournees.js');
const NB = '\u00a0';
const m = (h, mn = 0) => h * 60 + mn;

test('lecture : chaînes comprises', () => {
  const w = C.lireHoraires('Mo-We 07:45-11:15,15:10-18:20; Fr 10:05-13:35');
  assert.deepEqual(w[0], [[m(7, 45), m(11, 15)], [m(15, 10), m(18, 20)]]);
  assert.deepEqual(w[2], w[0]);
  assert.deepEqual(w[3], []);            // jeudi non nommé : fermé
  assert.deepEqual(w[4], [[m(10, 5), m(13, 35)]]);
  assert.deepEqual(w[6], []);
  assert.deepEqual(C.lireHoraires('Mo,Th 08:00-24:00')[3], [[m(8), m(24)]]);   // jours séparés par une virgule, 24:00 admis
});

test('lecture : une règle plus loin remplace les jours qu\'elle nomme', () => {
  const w = C.lireHoraires('Mo-Sa 08:00-12:00; We 14:00-17:00');
  assert.deepEqual(w[2], [[m(14), m(17)]]);
  assert.deepEqual(w[1], [[m(8), m(12)]]);
});

test('lecture : chaînes refusées (null, jamais une exception)', () => {
  ['', null, undefined, 42, 'Mo 08:00', 'Xx 08:00-12:00', 'Fr-Mo 08:00-12:00', 'Mo 12:00-08:00', 'Mo 08:00-08:00',
    'Mo 25:00-26:00', 'Mo 08:60-12:00', 'Mo 24:30-24:45', 'Mo 8:00-12:00', 'Mo 08:00-12:00,', 'Mo-We-Fr 08:00-12:00', 'PH off', 'Mo 08:00-12:00; ; Tu'].forEach((s) =>
    assert.equal(C.lireHoraires(s), null, String(s)));
});

test('matin et après-midi : les frontières', () => {
  const e = (s) => C.etatJour(C.lireHoraires('Mo ' + s), 0);
  assert.equal(e('08:00-12:00').matin, true);
  assert.equal(e('12:00-19:00').matin, false);       // commence à 12 h pile : pas le matin
  assert.equal(e('11:59-19:00').matin, true);
  assert.equal(e('08:00-14:00').aprem, false);       // finit à 14 h pile : pas l'après-midi
  assert.equal(e('08:00-14:01').aprem, true);
  assert.equal(e('19:00-20:00').aprem, false);       // commence à 19 h pile : pas l'après-midi
  assert.equal(e('18:59-20:00').aprem, true);
  assert.equal(e('08:00-12:00,14:30-18:30').aprem, true);
  assert.equal(e('09:00-12:00').debut, m(9));
  assert.equal(e('09:00-12:00,15:00-17:40').fin, m(17, 40));
});

test('statut d\'un jour : fermée, sans matin, sans après-midi, ouverte, inconnue', () => {
  const w = C.lireHoraires('Mo 08:00-12:30,14:00-18:00; Tu 14:00-18:00; We 08:00-12:30; Th 08:00-18:00');
  assert.equal(C.statutJour(C.etatJour(w, 0)), 'ouvert');
  assert.equal(C.statutJour(C.etatJour(w, 1)), 'sans-matin');
  assert.equal(C.statutJour(C.etatJour(w, 2)), 'sans-aprem');
  assert.equal(C.statutJour(C.etatJour(w, 3)), 'ouvert');
  assert.equal(C.statutJour(C.etatJour(w, 5)), 'ferme');
  assert.equal(C.etatJour(null, 0), null);           // horaires inconnus : jamais « fermée »
  assert.equal(C.statutJour(null), 'inconnu');
});

test('jours de passage : connus, à préciser, jour par défaut', () => {
  assert.deepEqual(C.joursDePassage({ jours: ['mercredi', 'Lundi', 'vendredi', 'lundi'] }), { jours: [0, 2, 4], precis: true });
  const ap = { jours: [0, 1, 2, 3, 4, 5], precis: false };
  assert.deepEqual(C.joursDePassage({ jours: [] }), ap);
  assert.deepEqual(C.joursDePassage({ jours: null }), ap);
  assert.deepEqual(C.joursDePassage({}), ap);
  assert.deepEqual(C.joursDePassage({ jours: ['blabla'] }), ap);
  assert.equal(C.jourIndex('SAMEDI'), 5); assert.equal(C.jourIndex('Dim'), 6); assert.equal(C.jourIndex('x'), -1); assert.equal(C.jourIndex(''), -1);
  assert.equal(C.jourParDefaut([0, 2, 4], 2), 2);
  assert.equal(C.jourParDefaut([0, 2, 4], 3), 0);    // aujourd'hui n'est pas un jour de passage : le premier
});

const arrets = [
  { id: 'a1', n: 1, nom: 'PHARMACIE ALPHA', ville: 'X' },
  { id: 'a2', n: 2, nom: 'PHARMACIE BETA', ville: 'X' },
  { id: 'a3', n: 3, nom: 'PHARMACIE GAMMA', ville: 'X', est: 1 },
  { id: 'a4', n: 4, nom: 'PHARMACIE DELTA', ville: 'X' },
  { id: 'a5', n: 5, nom: 'PHARMACIE EPSILON', ville: 'X' }
];
const H = { h: {
  a1: ['Mo-Fr 08:00-12:30,14:00-18:30', 'e', 0],          // ouverte toute la semaine ouvrée
  a2: ['Mo,Tu,Th,Fr 08:00-12:30,14:00-18:30; We 08:00-12:30', 'o', 2021],   // mercredi : pas l'après-midi
  a3: ['Mo-Tu 09:00-12:00; We-Fr 14:00-18:00', 'o', 0],    // mercredi : pas le matin ; lundi : pas l'après-midi
  a4: ['Mo-Tu 08:00-18:00', 'e', 0],                        // mercredi : fermée toute la journée
  a5: ['illisible']                                          // chaîne non comprise : inconnue
} };

test('horaires d\'une tournée : lignes, compte, alertes (mercredi)', () => {
  const R = C.horairesTournee(arrets, H, 2);
  assert.equal(R.y, 5); assert.equal(R.x, 4);
  assert.deepEqual(R.lignes.map((l) => l.statut), ['ouvert', 'sans-aprem', 'sans-matin', 'ferme', 'inconnu']);
  assert.deepEqual(R.alertes.map((a) => a.a.id), ['a2', 'a3', 'a4']);
  assert.deepEqual(R.lignes.map((l) => l.src), ['e', 'o', 'o', 'e', '']);
  assert.deepEqual(R.lignes.map((l) => l.an), [0, 2021, 0, 0, 0]);
  assert.equal(C.texteCompte(R.x, R.y), 'Horaires connus pour 4 clientes sur 5');
});

test('texte de l\'alerte', () => {
  const R = C.horairesTournee(arrets, H, 2);
  assert.equal(R.alertes[0].texte, 'n°' + NB + '2 · Pharmacie Beta : fermée le mercredi après-midi (ferme à 12' + NB + 'h' + NB + '30)');
  assert.equal(R.alertes[1].texte, 'n°' + NB + '≈3 · Pharmacie Gamma : fermée le mercredi matin (ouvre à 14' + NB + 'h)');
  assert.equal(R.alertes[2].texte, 'n°' + NB + '4 · Pharmacie Delta : fermée le mercredi toute la journée');
  assert.equal(R.alertes[0].motif, 'fermée le mercredi après-midi (ferme à 12' + NB + 'h' + NB + '30)');
  assert.equal(C.texteAlerte(arrets[0], C.etatJour(C.lireHoraires(H.h.a1[0]), 2), 2), '');   // ouverte : rien à signaler
});

test('un autre jour change les alertes ; aucune alerte si personne n\'est fermé', () => {
  const lun = C.horairesTournee(arrets, H, 0);
  assert.deepEqual(lun.alertes.map((a) => a.a.id), ['a3']);
  assert.match(lun.alertes[0].texte, /fermée le lundi après-midi \(ferme à 12/);
  const jeu = C.horairesTournee(arrets.slice(0, 2), H, 3);
  assert.equal(jeu.alertes.length, 0);
  assert.equal(jeu.x, 2);
});

test('fichier absent ou illisible : null (jamais un faux « fermé »), arrêt sans entrée : inconnu', () => {
  [null, undefined, {}, { h: null }, 'x', 3].forEach((x) => assert.equal(C.horairesTournee(arrets, x, 0), null));
  const R = C.horairesTournee(arrets, { h: {} }, 0);
  assert.equal(R.x, 0); assert.equal(R.alertes.length, 0);
  assert.ok(R.lignes.every((l) => l.statut === 'inconnu'));
  assert.equal(C.texteCompte(1, 7), 'Horaires connus pour 1 cliente sur 7');
  assert.equal(C.texteCompte(0, 7), 'Horaires connus pour 0 cliente sur 7');
});

test('ligne de temps : segments 7 h – 20 h, texte des plages', () => {
  assert.deepEqual(C.segmentsJournee([[m(7), m(20)]]), [{ g: 0, l: 100 }]);
  assert.deepEqual(C.segmentsJournee([[m(13, 30), m(16, 45)]]), [{ g: 50, l: 25 }]);
  assert.deepEqual(C.segmentsJournee([[m(5), m(6)], [m(19), m(23)]]), [{ g: 92.31, l: 7.69 }]);   // hors échelle : coupé ou écarté
  assert.deepEqual(C.segmentsJournee([]), []);
  const e = C.etatJour(C.lireHoraires('Mo 08:30-12:30,14:00-19:00'), 0);
  assert.equal(C.texteLigne(e, 0), '8' + NB + 'h' + NB + '30' + NB + '–' + NB + '12' + NB + 'h' + NB + '30 · 14' + NB + 'h' + NB + '–' + NB + '19' + NB + 'h');
  assert.equal(C.texteLigne(C.etatJour(C.lireHoraires('Mo 08:30-12:30'), 1), 1), 'Fermée le mardi');
  assert.equal(C.texteLigne(null, 1), 'Horaires inconnus');
});

test('source affichée : seulement celles qui ont servi ; année OSM quand elle existe', () => {
  const R = C.horairesTournee(arrets, H, 2);
  assert.equal(C.texteSource(R.lignes), 'Horaires : pages des enseignes Giphar et Elsie Santé · OpenStreetMap (© les contributeurs OpenStreetMap)');
  assert.equal(C.texteSource(R.lignes.filter((l) => l.src === 'e')), 'Horaires : pages des enseignes Giphar et Elsie Santé');
  assert.equal(C.texteSource(R.lignes.filter((l) => l.src === 'o')), 'Horaires : OpenStreetMap (© les contributeurs OpenStreetMap)');
  assert.equal(C.texteSource(R.lignes.filter((l) => l.statut === 'inconnu')), '');
  assert.equal(C.texteAn(R.lignes[1]), 'OpenStreetMap, vérifié en 2021');
  assert.equal(C.texteAn(R.lignes[2]), '');          // OSM sans année
  assert.equal(C.texteAn(R.lignes[0]), '');          // page d'enseigne
});
