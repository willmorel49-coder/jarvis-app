// Enseignes Giphar / Elsie Santé comme source de groupement (01/12/2026) et lecture de FINESS+.
// Ces tests lisent le TEXTE des scripts Python : un test rouge = quelqu'un a remis l'ancienne lecture figée,
// ou a laissé les enseignes écraser un groupement déjà rempli.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

const lire = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const enrichir = lire('enrichir_pharma_fr.py');
const enseignes = lire('enseignes_atp.py');
const reprises = lire('generate_reprises.py');

test('enrichir ne lit plus la copie figée de juillet, il lit FINESS+ (finess-structures-1)', () => {
  assert.doesNotMatch(enrichir, /finess_etablissements\.csv/);
  assert.match(enrichir, /datasets\/finess-structures-1\//);
  assert.match(enrichir, /mensuel-\(\\d\{4\}\)\(\\d\{2\}\)/);
});

test('mêmes gardes que le robot des reprises : 70 jours et 15 000 officines, arrêt net', () => {
  assert.match(enrichir, /AGE_MAX_JOURS = 70/);
  assert.match(enrichir, /MIN_OFFICINES = 15000/);
  assert.match(reprises, /AGE_MAX_JOURS = 70/);
  assert.match(reprises, /MIN_OFFICINES = 15000/);
  assert.match(enrichir, /sys\.exit\('ARRÊT : dernier fichier mensuel FINESS\+/);
  assert.match(enrichir, /sys\.exit\('ARRÊT : seulement %d officines/);
});

test('les officines FERMÉES de FINESS+ sont écartées (l\'ancien fichier ne listait que les ouvertes)', () => {
  assert.match(enrichir, /etatObjet/);
  assert.match(enrichir, /dateFermeture/);
});

test('options : --finess, --rapports, --enseignes, --enseignes-seules, --horaires-out', () => {
  for (const o of ['--finess', '--rapports', '--enseignes', '--enseignes-seules', '--horaires-out', '--desaccords-out']) {
    assert.ok(enrichir.includes("'" + o + "'"), o);
  }
});

test('l\'étape enseignes est appelée après le mapping national et le CRM, et par le mode --enseignes-seules', () => {
  const iCrm = enrichir.indexOf("5b. groupement vide -> mapping national puis CRM");
  const iEns = enrichir.indexOf("5b-bis. groupement vide -> enseignes");
  assert.ok(iCrm > 0 && iEns > iCrm);
  assert.match(enrichir, /if args\.enseignes_seules:\n\s+enseignes_seules\(args\)/);
  assert.match(enrichir, /import enseignes_atp/);
});

test('règle de Will : on ne remplit que « — », un groupement différent n\'est jamais écrasé', () => {
  assert.match(enseignes, /if actuel == '—':/);
  assert.match(enseignes, /elif actuel == fi\['groupement'\]:/);
  // la seule écriture dans le point est l'affectation de l'indice 3, dans la branche « — »
  assert.equal((enseignes.match(/p\[\d+\]\s*=[^=]/g) || []).length, 1);
  assert.match(enseignes, /p\[3\] = idx_g\[fi\['groupement'\]\]/);
  assert.match(enseignes, /'Giphar'/);
  assert.match(enseignes, /'Elsie Groupe'/);
});

test('rapprochement : téléphone porté par un seul point et même département, sinon code postal + nom, un point = une fiche', () => {
  assert.match(enseignes, /len\(c\) == 1 and cp5\(P\[c\[0\]\]\[8\]\)\[:2\] == fi\['cp'\]\[:2\]/);
  assert.match(enseignes, /nb\[i\] > 1/);
  assert.match(enseignes, /_STOP_ENSEIGNE = \('GIPHAR', 'ELSIE', 'SANTE'\)/);
});

test('le mode --enseignes-seules ne lit pas FINESS et recopie meta.fermees', () => {
  const m = enrichir.slice(enrichir.indexOf('def enseignes_seules'), enrichir.indexOf('\ndef main()'));
  assert.ok(m.length > 200);
  assert.doesNotMatch(m, /load_finess_today/);
  assert.match(m, /data\['meta'\]\['fermees'\] = sorted\(json\.load\(open\(_fc/);
});

test('la liste de contrôle et le fichier d\'horaires ne vont pas dans le dépôt', () => {
  assert.ok(!fs.existsSync(new URL('../horaires-officines.js', import.meta.url)));
  assert.ok(!fs.existsSync(new URL('../crm/v2/horaires-officines.js', import.meta.url)));
  assert.ok(!fs.existsSync(new URL('../desaccords-groupement.xlsx', import.meta.url)));
});
