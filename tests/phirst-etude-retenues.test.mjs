// 01/12/2026, décision de Will (« Les retenir ») : 34 études calculées au mauvais lieu ne sont pas publiées. Les deux apps doivent dire
// « non disponible » pour elles, sans jamais afficher l'ancienne étude en secours (elle porte le même défaut de lieu).
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const req = createRequire(import.meta.url)
const M = req('../phirst/v2/phirst-etude-m1.js')
const jarvis = fs.readFileSync(new URL('../crm/v2/v2-carte-secteur.js', import.meta.url), 'utf8')
const phirst = fs.readFileSync(new URL('../phirst/v2/phirst-etude.js', import.meta.url), 'utf8')

describe('études retenues', () => {
  test('la liste : 43 numéros FINESS bien formés (l’Orée, 9 départs à plus d’1 km de la pharmacie, 24 blocs exploitant d’un autre établissement : 01/12 dans la nuit ; 9 zones calculées à plus d’1 km du départ : 02/12)', () => {
    assert.equal(M.RETENUES.length, 43)
    assert.equal(new Set(M.RETENUES).size, 43)
    for (const f of M.RETENUES) assert.match(f, /^[0-9][0-9AB][0-9]{7}$/)
  })
  test('retenue() : vrai pour une retenue, faux pour une autre pharmacie ou une valeur vide', () => {
    assert.equal(M.retenue('490533957'), true)     // Pharmacie de l'Orée : lieu tranché (Saint-Laurent-des-Autels) mais étude refaite pas encore déposée
    assert.equal(M.retenue('830008850'), true)     // Sainte-Maxime : départ de l'étude à 8,3 km de la pharmacie (contre-contrôle du 01/12)
    assert.equal(M.retenue('060018611'), true)     // Nice : le bloc exploitant est celui d'un autre établissement
    assert.equal(M.retenue('400016416'), true)     // Labenne : zone de clientèle calculée depuis un point à 11,8 km du départ (02/12)
    assert.equal(M.retenue('370003956'), true)     // Descartes : la dernière des 9 zones, à 1 009 m du départ (02/12)
    assert.equal(M.retenue('740017595'), false)    // Chens-sur-Léman : refaite au bon lieu le 01/12 au soir
    assert.equal(M.retenue('490532983'), false)    // Orée d'Anjou, la 34e : refaite
    assert.equal(M.retenue('440014827'), false)    // La Forêt, La Baule
    assert.equal(M.retenue(''), false)
    assert.equal(M.retenue(null), false)
  })
  test('le message dit « non disponible » en clair, sans mot interne', () => {
    assert.match(M.MSG_RETENUE, /pas disponible/)
    assert.doesNotMatch(M.MSG_RETENUE, /JARVIS|Intégral|Yann|retenue|SIRET/i)
  })
  test('JARVIS : la retenue est jugée AVANT le secours par l’ancienne étude', () => {
    const i = jarvis.indexOf('if (res.retenue)'), j = jarvis.indexOf('if (!res.m1 || !res.etude) { ouvrirAncienne')
    assert.ok(i > 0 && j > i, 'le test de retenue doit précéder le repli sur l’ancienne étude')
    assert.ok(jarvis.includes('window.ETUDE_M1.retenue(finess)'))
  })
  test('Phirst : la retenue est rendue avant la lecture du fichier, et affichée sans l’ancienne étude', () => {
    const i = phirst.indexOf('if (M.retenue && M.retenue(f)) return { retenue: true }'), j = phirst.indexOf("lireGz('sans-sommes')")
    assert.ok(i > 0 && j > i)
    const k = phirst.indexOf('if (x && x.retenue) return dire('), l = phirst.indexOf('chargerAncienne(tok);')
    assert.ok(k > 0 && l > k)
  })
})
