// 29/11/2026 : l'étude est lue par le pharmacien, pas par notre équipe. Ce test interdit le retour des phrases écrites pour l'équipe,
// et vérifie que les sociétés à nombreux établissements (audition, mutuelle) ne montrent ni nom, ni comptes.
// 01/12/2026 : les listes REECRITURES et GROS_SIREN de l'application sont retirées (corrigé dans le fabricant, 0 occurrence dans la version 2026-12-01) ;
// la garde porte désormais sur les VRAIES études du Mac (sautée sans elles, comme en CI).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import zlib from 'node:zlib'
const req = createRequire(import.meta.url)
const M = req('../phirst/v2/phirst-etude-m1.js')
const js = fs.readFileSync(new URL('../phirst/v2/phirst-etude-m1.js', import.meta.url), 'utf8')

const INTERDITES = ["son logiciel le sait", "ses clients", "Ne pas le présenter", "à ne pas présenter", "liste nominative des lieux", "à recouper sur une commune",
  "nos fichiers", "Questions à poser au pharmacien", "chez ce pharmacien", "N'EXPLOITE PLUS", "BODACC None", "de l'exploitant actuel : à demander au pharmacien",
  "question à poser au pharmacien", "l'étude lit alors", "l'étude de base ne rattache", "absente de l'étude", "calcul D du", "fichier ANCT", "société lue périmée", "né en ", "segment None", "inconnu = à demander"]

describe('réécritures d’affichage restantes', () => {
  test('« lu le » devient « consulté le », et aucune année de naissance n’est imprimée', () => {
    assert.equal(M.reecrire('sont ceux de l\'ANCIEN exploitant (né en 1984) : non repris'), 'sont ceux de l\'ANCIEN exploitant : non repris')
    assert.equal(M.reecrire('ceux de l\'ANCIEN exploitant (né en [NON-DIFFUSIBLE]) : non repris'), 'ceux de l\'ANCIEN exploitant : non repris')
    assert.equal(M.reecrire('Registres lus le 30/11/2026'), 'Registres consultés le 30/11/2026')
    assert.equal(M.reecrire('Fichier lu le 30/11/2026'), 'Fichier consulté le 30/11/2026')
    assert.equal(M.reecrire(null), '')
    assert.equal(M.reecrire('société lue périmée : comptes de l\'ancien exploitant non repris'), 'société non à jour à l\'annuaire : comptes de l\'ancien exploitant non repris')
    assert.equal(M.reecrire('dont société lue périmée à l\'annuaire'), 'dont société non à jour à l\'annuaire')
    assert.match(js, /esc\(tx\(c\.texte\)\)/, 'les textes passent toujours par esc() avant d’entrer dans le HTML')
  })
  test('le code n’écrit pas ces phrases en dur, et les listes retirées ne reviennent pas', () => {
    for (const t of ['À demander au pharmacien', 'Question au pharmacien', 'chez ce pharmacien', 'lue périmée à l\\\'annuaire\''])
      assert.ok(!js.includes(t), t)
    assert.ok(!/var REECRITURES|var GROS_SIREN|function masquerGros/.test(js))
    assert.match(js, /\/\[\?!\.…\]\$\//, 'pas de point après un titre qui finit par ? ! . …')
  })
})

// Vraies études du Mac (version en ligne) : un échantillon fixe d'une étude sur 40, plus les 22 sociétés à nombreux établissements du 01/12/2026.
const SORTIE = os.homedir() + '/JARVIS/ETUDES-ZONE/enrichie-2026-11-27/G-france/fabricant/sortie'
const NOMBREUX = ['030002042', '130033905', '190009787', '210004701', '210005617', '260010020', '260014543', '280003187', '300010071', '310016324', '330052846',
  '340793710', '350021259', '490532751', '590024451', '660789181', '690008107', '780006961', '830011466', '890003833', '910006352', '930015003']
const ANCIENS_GROS = ['513750042', '423228915', '308895770', '318083110', '753300904', '450791520', '775567761', '441543030']
const lireEtude = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(SORTIE + '/' + f + '.json.gz')).toString('utf8'))
describe('études du Mac', { skip: !fs.existsSync(SORTIE) }, () => {
  test('aucune phrase écrite pour l’équipe à l’affichage (après reecrire)', () => {
    const fichiers = fs.readdirSync(SORTIE).filter((f) => f.endsWith('.json.gz')).sort().filter((_, i) => i % 40 === 0)
    assert.ok(fichiers.length > 400, 'échantillon lu : ' + fichiers.length)
    for (const f of fichiers) {
      const e = lireEtude(f.slice(0, -8)), s = M.reecrire(JSON.stringify(e))
      for (const t of INTERDITES) assert.ok(!s.includes(t), f + ' : ' + t)
      assert.ok(!ANCIENS_GROS.includes(String((e.exploitant || {}).siren)), f + ' : société à nombreux établissements non signalée')
    }
  })
  test('sociétés à nombreux établissements : signalées par le fabricant, sans numéro, ni comptes, ni dirigeants', () => {
    for (const f of NOMBREUX) {
      if (!fs.existsSync(SORTIE + '/' + f + '.json.gz')) continue
      const x = lireEtude(f).exploitant || {}
      assert.equal(x.nombreux_etablissements, true, f)
      assert.ok(!x.siren && !(x.comptes || []).length && !(x.dirigeants || []).length, f)
    }
  })
})
