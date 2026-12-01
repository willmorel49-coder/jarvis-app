// 01/12/2026, décision de Will (« Fermée » + transferts) : une officine fermée encore reliée à une fiche dit « a fermé » dans les deux apps,
// jamais l'ancienne étude de base. Liste FERMEES de phirst/v2/phirst-etude-m1.js (dates lues dans FINESS+).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import { createRequire } from 'node:module'
const M = createRequire(import.meta.url)('../phirst/v2/phirst-etude-m1.js')
const lire = (c) => fs.readFileSync(new URL('../' + c, import.meta.url), 'utf8')

describe('officines fermées', () => {
  test('message daté, avec ou sans fiche à voir ; null pour les autres', () => {
    assert.equal(M.fermee('060011012'), 'Cette pharmacie a fermé le 01/10/2026 (ministère de la Santé, fichier FINESS) : il n’y a pas d’étude de zone pour elle.')
    assert.match(M.fermee('290013226'), /^Cette pharmacie a fermé à cette adresse le 31\/10\/2026 .* Voir aussi la fiche « Chez ma pharmacienne » \(rue Gay-Lussac, Brest\), qui a la sienne\.$/)
    for (const x of ['140010836', '', null, undefined, '06001101']) assert.equal(M.fermee(x), null)
  })
  test('41 officines, numéros FINESS valides, dates passées, aucune en commun avec les études retenues', () => {
    const k = Object.keys(M.FERMEES)
    assert.equal(k.length, 41)
    for (const f of k) {
      assert.match(f, /^[0-9][0-9AB][0-9]{7}$/)
      assert.match(M.FERMEES[f][0], /^20\d\d-\d\d-\d\d$/); assert.ok(M.FERMEES[f][0] <= '2026-12-01', f)
      assert.ok(!M.RETENUES.includes(f), f)
    }
  })
  test('le texte reste du texte (nom piégé échappé)', () => {
    M.FERMEES['999999999'] = ['2026-01-02', '« <img src=x onerror=alert(1)> » (a & b)']
    try { const h = M.fermee('999999999'); assert.ok(!h.includes('<img') && h.includes('&lt;img') && h.includes('&amp;')) } finally { delete M.FERMEES['999999999'] }
  })
  test('JARVIS et Phirst consultent la liste avant de lire une étude', () => {
    const j = lire('crm/v2/v2-carte-secteur.js'), p = lire('phirst/v2/phirst-etude.js')
    assert.ok(j.indexOf('window.ETUDE_M1.fermee(finess)') > 0 && j.indexOf('window.ETUDE_M1.fermee(finess)') < j.indexOf('chargerEnrichie(finess, function (E)'))
    assert.match(j, /if \(res\.fermee\) \{ direPE\('<p>' \+ res\.fermee \+ '<\/p>'\); return; \}/)
    assert.ok(p.indexOf('M.fermee(f)') > 0 && p.indexOf('M.fermee(f)') < p.indexOf('function lireGz'))
    assert.match(p, /if \(x && x\.fermee\) return dire\('<p>' \+ x\.fermee \+ '<\/p>'\);/)
  })
  const SORTIE = os.homedir() + '/JARVIS/ETUDES-ZONE/enrichie-2026-11-27/G-france/fabricant/sortie'
  test('aucune officine fermée ne cache une vraie étude de la version en ligne (Mac)', { skip: !fs.existsSync(SORTIE) }, () => {
    for (const f of Object.keys(M.FERMEES)) assert.ok(!fs.existsSync(SORTIE + '/' + f + '.json.gz'), f)
  })
})
