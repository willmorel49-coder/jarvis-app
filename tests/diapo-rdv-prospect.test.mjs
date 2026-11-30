/* diapo-rdv-prospect.test.mjs — 30/11/2026, diaporama de premier RDV (v2-diapo-rdv.js).
 * Le module est chargé tel quel dans un contexte isolé, avec des données FICTIVES (aucune vraie officine, aucun vrai prix).
 * Ce qui est vérifié : établissement et jours de livraison tirés de la tournée du prospect ; rien quand il n'est sur aucune
 * tournée ; téléphone lu dans le réglage ; adresse mail personnelle écartée ; exemples Offilog (photo détourée seulement) ;
 * période des ventes du listing. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const src = readFileSync(new URL('../crm/v2/v2-diapo-rdv.js', import.meta.url), 'utf8');
const ph = readFileSync(new URL('../crm/v2/v2-pharma.js', import.meta.url), 'utf8');

// une ligne d'annuaire PHARMA_FR : [lat, lon, …, 3 = groupement, 6 = nom, 7 = ville, …, 13 = identifiant]
function ligne(id, nom, ville) { const r = []; r[0] = 47.9; r[1] = 0.2; r[3] = 0; r[6] = nom; r[7] = ville; r[13] = id; return r; }
const TOURNEES = {
  etablissements: [{ s: 'OPS', nom: 'Ouest Pharma Services', ville: 'Saint-Étienne-de-Montluc', tournees: true }, { s: 'HP', nom: 'Hyères Pharma', tournees: false }],
  tournees: {
    T15: { code: 'T15', jours: ['mardi', 'vendredi'], jours_statut: 'connus', arrets: [], prospects: [['9000001', 47.9, 0.2, 0.1, 1, 2, 0.1, 1]] },
    T10: { code: 'T10', jours: ['lundi', 'mercredi', 'vendredi'], jours_statut: 'connus', arrets: [{ id: '9000003' }], prospects: [['9000002', 47.4, -0.5, 1, 1, 2, 0.1, 1]] }
  }
};
function charger({ tournees = TOURNEES, email = 'prenom.nom@integralpharma.fr', rdvMail = '' } = {}) {
  const window = {
    PHARMA_FR: { p: [ligne('9000001', 'PHARMACIE DE LA GARE', 'LE MANS'), ligne('9000002', 'PHARMACIE DU PONT', 'ANGERS'), ligne('9000003', 'PHARMACIE DES HALLES', 'ANGERS'), ligne('9000009', 'PHARMACIE DU PORT', 'BREST')], grp: {} },
    TOURNEES_ECRAN: tournees
  };
  window.V2 = { user: { name: 'Prénom Nom', email }, rdvTel: '', rdvMail };
  vm.runInNewContext(src, { window, document: {}, Promise, setTimeout, console });
  return window.V2;
}
// les objets rendus par le contexte isolé n'ont pas les prototypes de ce fichier : on les compare en JSON
const plain = x => x == null ? x : JSON.parse(JSON.stringify(x));
const auj = new Date(), iso = auj.getFullYear() + '-' + ('0' + (auj.getMonth() + 1)).slice(-2) + '-' + ('0' + auj.getDate()).slice(-2);

test('prospect sur la T15 : Ouest Pharma Services, mardi et vendredi, et les jours de janvier 2027', () => {
  const P = charger().diapoRdv._fabriquer('9000001', {}, { tel: '06 00 00 00 00' });
  assert.deepEqual(plain(P.etablissement), { code: '06', nom: 'Ouest Pharma Services', lieu: 'Saint-Étienne-de-Montluc, Loire-Atlantique' });
  assert.equal(P.livraisons.ville, 'Le Mans');
  if (iso < '2027-01-04') {
    assert.deepEqual(plain(P.livraisons.aujourdhui.jours), [2, 5]);
    assert.deepEqual(plain(P.livraisons.futur), { libelle: 'À partir de janvier 2027', jours: [2, 4, 6] });
  } else {
    assert.deepEqual(plain(P.livraisons.aujourdhui.jours), [2, 4, 6]);
    assert.equal(P.livraisons.futur, null);
  }
  assert.equal(P.livraisons.plus, '', 'une seule officine : pas de ligne « davantage de passages »');
  assert.equal(P.contact.tel, '06 00 00 00 00');
  assert.equal(charger().diapoRdv._fabriquer('9000001', {}, { tel: '0600000000' }).contact.tel, '06 00 00 00 00', 'numéro saisi sans espaces : groupé par deux');
  assert.equal(P.contact.serviceClient, '02 49 62 50 55');
  assert.equal(P.contact.mail, 'prenom.nom@integralpharma.fr');
});

test('prospect sur la T10 (et une cliente arrêt de la tournée) : lundi, mercredi, vendredi, sans jours futurs', () => {
  const V2 = charger();
  for (const id of ['9000002', '9000003']) {
    const P = V2.diapoRdv._fabriquer(id, {});
    assert.deepEqual(plain(P.livraisons.aujourdhui.jours), [1, 3, 5]);
    assert.equal(P.livraisons.futur, null);
    assert.equal(P.etablissement.code, '06');
  }
});

test('prospect sur aucune tournée, ou fichier des tournées absent : ni établissement, ni livraisons, ni service client', () => {
  for (const V2 of [charger(), charger({ tournees: null })]) {
    const P = V2.diapoRdv._fabriquer('9000009', {});
    assert.equal(P.etablissement, null);
    assert.equal(P.livraisons, null);
    assert.equal(P.contact.serviceClient, '');
  }
  const P = charger({ tournees: null }).diapoRdv._fabriquer('9000001', {});
  assert.equal(P.livraisons, null, 'sans le fichier, rien n’est deviné');
});

test('jours non connus : la diapo des livraisons disparaît', () => {
  const t = JSON.parse(JSON.stringify(TOURNEES)); t.tournees.T15.jours_statut = 'a_preciser';
  assert.equal(charger({ tournees: t }).diapoRdv._fabriquer('9000001', {}).livraisons, null);
});

test('adresse mail personnelle du compte : pas affichée ; téléphone absent : ligne vide', () => {
  const P = charger({ email: 'quelquun@exemple.fr' }).diapoRdv._fabriquer('9000001', {});
  assert.equal(P.contact.mail, '');
  assert.equal(P.contact.tel, '');
});

test('compte personnel + adresse pro saisie dans Mes disponibilités : c’est elle qui s’affiche ; une adresse saisie non pro est écartée', () => {
  assert.equal(charger({ email: 'quelquun@exemple.fr', rdvMail: 'prenom.nom@integralpharma.fr' }).diapoRdv._fabriquer('9000001', {}).contact.mail, 'prenom.nom@integralpharma.fr');
  assert.equal(charger({ email: 'quelquun@exemple.fr', rdvMail: 'autre@exemple.fr' }).diapoRdv._fabriquer('9000001', {}).contact.mail, '');
  assert.equal(charger({ email: 'prenom.nom@integralpharma.fr', rdvMail: 'autre@exemple.fr' }).diapoRdv._fabriquer('9000001', {}).contact.mail, 'prenom.nom@integralpharma.fr', 'saisie non pro : repli sur le compte s’il est pro');
});

test('Offilog : les produits retenus d’abord, complétés par le mieux classé ; photo détourée et prix obligatoires', () => {
  const V2 = charger();
  const p = (ean, pos, prix, type = 'webp') => ({ ean, pos, prix, marque: 'Marque ' + ean.slice(-2), nom: 'Produit ' + ean.slice(-2), photo: type ? 'oimg-cut/' + ean + '.webp' : '', photo_type: type });
  const D = { prix_du: '2026-11-16', produits: [p('1111111111111', 1, 2.5), p('3337875816809', 40, 5.784), p('2222222222222', 2, 3, 'jpg'), p('3401347938594', 7, 0)], nouveautes: [], reste: [p('3333333333333', 3, 4.1)] };
  const O = V2.diapoRdv._offilog(D);
  assert.equal(O.date, '16 novembre 2026');
  assert.deepEqual(plain(O.produits.map(x => x.prix)), ['5,78 €', '2,50 €', '4,10 €']);
  assert.equal(O.produits[0].photo, 'oimg-cut/3337875816809.webp');
  assert.deepEqual(plain(V2.diapoRdv._offilog({ exclus_absent: true, produits: [p('1111111111111', 1, 2)] }).produits), [], 'sans la liste des marques retirées : rien');
  assert.deepEqual(plain(V2.diapoRdv._offilog(null)), { date: '', produits: [] });
});

test('listing : la période des ventes comptées est écrite en toutes lettres', () => {
  const i = ph.indexOf('  V2.diapoListing = function'), j = ph.indexOf('\n  };', i);
  const corps = ph.slice(i, j + 5);
  const run = sales => { const ctx = { V2: { sales, pharmacies: [] }, canonG: x => x, buildRecoCats: () => ({ cats: [] }), _benchIdx: null, _statsMonths: 10, window: {}, Set }; vm.runInNewContext(corps, ctx); return ctx.V2.diapoListing('1', '', 5).periode; };
  assert.equal(run([1, 5, 10].map(m => ({ year: 2026, month: m }))), 'janvier à octobre 2026');
  assert.equal(run([{ year: 2025, month: 12 }, { year: 2026, month: 3 }]), 'décembre 2025 à mars 2026');
  assert.equal(run([{ year: 2026, month: 10 }]), 'octobre 2026');
  assert.equal(run([]), '');
});
