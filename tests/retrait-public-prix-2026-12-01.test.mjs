// 01/12/2026 — retrait du public, étape 1 (décision de Will) : les tableaux LGO et les PDF chiffrés (prix catalogue,
// prix nets, paliers) ne sont plus dans le dépôt ; les écrans les prennent dans l'espace protégé (session requise).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const lire = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const boot = lire('crm/v2/v2-boot.js');

test('aucun des fichiers chiffrés n\'est suivi par git', () => {
  const suivis = execFileSync('git', ['ls-files'], { cwd: new URL('..', import.meta.url), encoding: 'utf8' }).split('\n');
  const motif = /(^crm\/v2\/lgo\/integral-top)|(^crm\/v2\/catalogue-(itp|integral)\.pdf$)|(OFFRE IP PRIVILEGE)|(OFFRE V1 2026)|(IP PROSPECTION)|(^MARKETING\/CATALOGUE ITP)|(^MARKETING\/L'integral)/;
  assert.deepEqual(suivis.filter((f) => motif.test(f)), []);
});

test('les deux catalogues sont des documents protégés, en PDF', () => {
  assert.match(boot, /catalogueIntegral: \{\s*fichier: 'catalogue-integral\.pdf'[^}]*type: 'pdf'/);
  assert.match(boot, /catalogueItp: \{\s*fichier: 'catalogue-itp\.pdf'[^}]*type: 'pdf'/);
});

test('la clé « lgo: » n\'ouvre que les 48 tableaux du motif', () => {
  const m = /var LGO_PROTEGE = (\/.+\/);/.exec(boot);
  assert.ok(m, 'motif LGO_PROTEGE présent');
  const [, corps, drap] = /^\/(.*)\/([a-z]*)$/.exec(m[1]);
  const re = new RegExp(corps, drap);
  for (const n of ['integral-top200-leo.csv', 'integral-top300-winpharma.xlsx', 'integral-top500-smartrx.csv']) assert.ok(re.test(n), n);
  for (const n of ['../marge-clients.js', 'integral-top300-leo.pdf', 'lgo/integral-top300-leo.csv', 'marge-clients.js', 'integral-top30-leo.csv']) assert.ok(!re.test(n), n);
});

test('aucun écran ne lit plus les anciennes adresses publiques', () => {
  for (const f of ['crm/v2/v2-lgo.js', 'crm/v2/v2-mallette.js', 'crm/v2/v2-mkt.js', 'crm/v2/v2-pharma.js']) {
    const js = lire(f);
    assert.doesNotMatch(js, /'lgo\/integral-top/, f + ' : tableau lu sous lgo/ du dépôt');
    assert.doesNotMatch(js, /url: 'catalogue-(itp|integral)\.pdf'|pdf: 'catalogue-(itp|integral)\.pdf'/, f + ' : catalogue lu dans le dépôt');
  }
  const pharma = lire('crm/v2/v2-pharma.js');
  assert.match(pharma, /f: 'catalogue-integral\.pdf'[^}]*p: 'catalogueIntegral'/);
  assert.match(pharma, /f: 'catalogue-itp\.pdf'[^}]*p: 'catalogueItp'/);
  assert.match(pharma, /docProtegeFichier\('lgo:' \+ p\.f\)/);
  assert.match(lire('crm/v2/v2-lgo.js'), /V2\.ouvrirDocProtege\(\\'lgo:' \+ b \+ '\.csv\\'\)/);
});
