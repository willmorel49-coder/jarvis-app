// Le module commun aux deux apps (phirst/v2/phirst-etude-m1.js). Depuis le 03/12/2026 (décision de Will, « Juste le PDF ») il n'ouvre plus l'écran
// interactif : monter() montre le Dossier PDF à l'écran, avec un bouton Imprimer. Les tests de l'ancien écran (réglette, chapitres, graphiques, carte,
// boutons « Imprimer le dossier complet » / « Version à cliquer », feuille phirst-etude-m1.css) sont partis avec lui ; le contenu du dossier est gardé
// par tests/phirst-dossier*.test.mjs. Données d'essai INVENTÉES ; les 6 témoins réels ne sont relus que si leurs fichiers existent sur ce Mac.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import zlib from 'node:zlib'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
const req = createRequire(import.meta.url)
const M = req('../phirst/v2/phirst-etude-m1.js')
const lire = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8')
const js = lire('../phirst/v2/phirst-etude-m1.js')

describe('contrat : ce que les deux apps appellent', () => {
  test('les noms et la date du dossier', () => {
    assert.deepEqual(Object.keys(M).sort(), ['FERMEES', 'MSG_RETENUE', 'RETENUES', 'RE_EUROS', 'VERSION_DONNEES', 'cssPourOmbre', 'degonfler', 'fermee', 'monter', 'pourTelepro', 'pret', 'recoller', 'reecrire', 'retenue'])
    assert.match(M.VERSION_DONNEES, /^\d{4}-\d{2}-\d{2}$/)
    for (const f of ['recoller', 'degonfler', 'pret', 'monter', 'pourTelepro', 'cssPourOmbre']) assert.equal(typeof M[f], 'function')
    assert.match(js, /window\.ETUDE_M1 = API/)
    assert.match(js, /document\.currentScript/)
  })
  test('monter est le dossier à l’écran : même contrat { demonter, imprimer }, les deux apps passent par lui sans autre changement', () => {
    assert.match(js, /monter: monterDossier[,}\s]/)
    assert.match(js, /return \{ demonter: demonter, imprimer: imprimer \};\n\}\n\nvar API/)
    assert.match(lire('../crm/v2/v2-carte-secteur.js'), /window\.ETUDE_M1\.monter\(c\.firstChild, e, \{ vue: 'yann', theme: 'phirst', marque: S\.marque,/)
    assert.match(lire('../phirst/v2/phirst-etude.js'), /window\.ETUDE_M1\.monter\(c\.firstChild, x\.e, \{ vue: x\.vue,/)
  })
  test('JARVIS ouvre la même étude que Phirst (vue yann, thème Phirst), sans partie « Chez Intégral »', () => {
    const ecran = lire('../crm/v2/v2-carte-secteur.js')
    assert.ok(!/partIntegral|chezIntegral|carteIntegral|Nos clientes/.test(ecran), 'aucune partie « Chez Intégral » dans l’étude, même à l’écran')
    assert.match(ecran, /classList\.add\('pe-theme-phirst'\)/); assert.match(ecran, /classList\.remove\('pe-theme-phirst'\)/)
    assert.ok(!/chez\s+int[ée]gral/i.test(js))
  })
  test('la marque est lue dans la base Phirst : même adresse et même clé publique que phirst/v2/index.html, aucune coordonnée écrite', () => {
    const ecran = lire('../crm/v2/v2-carte-secteur.js'), html = lire('../phirst/v2/index.html')
    for (const [ici, la] of [['PH_URL', 'SUPABASE_URL'], ['PH_CLE', 'SUPABASE_ANON_KEY']]) {
      const a = new RegExp(`var ${ici} = '([^']+)';`).exec(ecran), b = new RegExp(`window\\.${la} = '([^']+)';`).exec(html)
      assert.ok(a && b, ici); assert.equal(a[1], b[1], ici)
    }
    assert.match(ecran, /\/rest\/v1\/rpc\/phirst_marque_publique/)
    assert.ok(!/@phirst\.fr|0[1-9]([ .\u00a0]?\d\d){4}/.test(ecran.slice(ecran.indexOf('var PH_URL'), ecran.indexOf('function monterCarteEtude'))))
  })
  test('le bouton « Imprimer » de la barre JARVIS reste caché quand il porte hidden', () => {
    assert.match(lire('../crm/v2/v2-carte-etude.css'), /#pe \.pe-barre button\[hidden\]\{display:none\}/)
  })
})

describe('ancien écran interactif retiré (03/12/2026, décision de Will)', () => {
  test('plus d’écran m1 : ni monterEcran, ni réglette, chapitres, graphiques ou carte', () => {
    assert.equal(M.monterEcran, undefined)
    assert.ok(!/function monter\(|monterEcran|renderChapitres|initCarte|em1-chapitre|em1-rg-/.test(js))
  })
  test('plus de boutons « Imprimer le dossier complet », « Dossier PDF », « Version à cliquer » ; un seul bouton Imprimer', () => {
    assert.ok(!/Imprimer le dossier complet|Dossier PDF<|Version à cliquer|data-imprimer=/.test(js))
    assert.equal((js.match(/data-em1-imprimer/g) || []).length, 2)   // le bouton et sa lecture
  })
  test('pret() ne charge plus Chart.js, Leaflet ni la feuille de l’ancien écran (supprimée)', () => {
    assert.ok(!/vendor\/chart|vendor\/leaflet|PHIRST_LEAFLET|window\.Chart|phirst-etude-m1\.css/.test(js.replace(/\/\*[\s\S]*?\*\//g, '')))
    assert.ok(!fs.existsSync(new URL('../phirst/v2/phirst-etude-m1.css', import.meta.url)))
    assert.match(js, /function pret\(cb\) \{[\s\S]*?chargerDossier\(window\)[\s\S]*?\n\}/)
  })
  test('Leaflet reste pour la carte des officines de Phirst (PHIRST_LEAFLET n’est pas touché)', () => {
    assert.match(lire('../phirst/v2/phirst-officines.js'), /PHIRST_LEAFLET/)
  })
})

describe('le dossier à l’écran', () => {
  test('aucune impression à l’ouverture : win.print() n’est appelé que par imprimer(), au clic', () => {
    assert.equal((js.match(/\.print\(\)/g) || []).length, 1)
    assert.match(js, /function imprimer\(\) \{ if \(!bouton\.disabled\) win\.print\(\); \}/)
    assert.match(js, /sur\(bouton, 'click', imprimer\)/)
  })
  test('les fichiers du dossier sont chargés avec le jeton ?v= du module (sinon Safari garderait les anciens)', () => {
    assert.ok(js.includes("jeton = (/\\?[^#]*/.exec(SCRIPT) || [''])[0]"))
    assert.ok(js.includes('s.src = base + nom + jeton'))
    assert.ok(js.includes("un('phirst-dossier-pur.js').then(function () { return un('phirst-dossier.js'); })"))
  })
  test('aucun écouteur direct sur document ou window hors du registre `sur(...)` retiré au démontage', () => {
    const directs = js.match(/\b(document|win|window|doc)\.addEventListener\(/g) || []
    assert.equal(directs.length, 0, directs.join(','))
    assert.match(js, /ecout\.forEach\(function \(e\) \{ e\[0\]\.removeEventListener/)
    assert.match(js, /sur\(win, 'resize'/)
  })
  test('le démontage retire la feuille posée dans le document (@page, polices) et la racine du dossier', () => {
    assert.ok(js.includes('if (st.parentNode) st.parentNode.removeChild(st);'))
    assert.ok(js.includes('if (R.parentNode) R.parentNode.removeChild(R);'))
  })
  test('à l’impression : la barre verte cachée, les pages à leur taille réelle', () => {
    assert.ok(js.includes('.em1-pdf-barre,.em1-pdf-msg{display:none!important}'))
    assert.ok(M.cssPourOmbre('').ombre.includes('@media print{.em1-pdf-pages{zoom:1!important}}'))
  })
  test('cssPourOmbre : html et body deviennent :host, @font-face et @page vont dans le document', () => {
    const c = M.cssPourOmbre('@font-face{font-family:X;src:url(a.woff2)}@page{size:A4;margin:0}html,body{margin:0}body.web{color:red}.bodytext{x:1}')   // la feuille du dossier n’écrit html et body que seuls (03/12) ; body.web (version web) ne doit pas s’appliquer
    assert.ok(!/@font-face|@page/.test(c.ombre))
    assert.ok(c.ombre.includes(':host,:host{margin:0}'), c.ombre)
    assert.ok(c.ombre.includes('body.web{color:red}'), c.ombre)
    assert.ok(c.ombre.includes('.bodytext{x:1}'), 'une classe qui contient « body » ne change pas')
    assert.equal(c.doc, '@font-face{font-family:X;src:url(a.woff2)}@page{size:A4;margin:0}')
    assert.equal(M.cssPourOmbre('p{}').doc, '@page{size:A4;margin:0}', 'sans @page dans la feuille : A4, marge nulle')
  })
})

describe('vue téléprospectrice : aucun euro', () => {
  test('pourTelepro masque la page « marché en euros » sans toucher l’étude reçue', () => {
    const e = { meta: { nom: 'x' }, marche_en_euros: { statut: 'calcule', v: 1 } }, avant = JSON.stringify(e)
    const t = M.pourTelepro(e)
    assert.equal(t.marche_en_euros.statut, 'masque_vue_telepro'); assert.equal(t.marche_en_euros.v, 1)
    assert.equal(JSON.stringify(e), avant)
    assert.deepEqual(M.pourTelepro({ a: 1 }), { a: 1 })
  })
  test('RE_EUROS voit €, euro(s), million(s), et pas les mots qui les contiennent', () => {
    for (const s of ['12 €', '3 euros', 'un euro', '11 millions d’habitants', 'Million']) assert.ok(M.RE_EUROS.test(s), s)
    for (const s of ['européen', 'Europe', 'millionnaire', 'Euroville', 'aucune somme']) assert.ok(!M.RE_EUROS.test(s), s)
  })
  test('la garde retire toute page en euros, en vue téléprospectrice seulement, et l’étude passe par pourTelepro', () => {
    assert.ok(js.includes("if (tel) Array.prototype.forEach.call(d.querySelectorAll('.page'), function (p) { if (RE_EUROS.test(p.textContent)) p.remove(); });"))
    assert.ok(js.includes('D.fabriquer(tel ? pourTelepro(etude) : etude, MQ, { pdfSeulement: true })'))
  })
})

describe('texte venu d’ailleurs, fichier propre', () => {
  test('aucune fonction déclarée deux fois (une seconde écraserait la première sans erreur)', () => {
    const haut = [...js.matchAll(/^(?:var (\w+) = function|function (\w+))/gm)].map((m) => m[1] || m[2])
    const corps = js.slice(js.indexOf('function monterDossier('), js.indexOf('var API = {'))
    const dedans = [...corps.matchAll(/^  (?:var (\w+) = function|function (\w+))/gm)].map((m) => m[1] || m[2])
    assert.ok(haut.length > 10 && dedans.length > 4, 'la recherche voit bien les fonctions : ' + haut.length + ' / ' + dedans.length)
    for (const l of [haut, dedans]) assert.deepEqual(l.filter((n, i) => l.indexOf(n) !== i), [])
  })
  test('les messages du dossier sont échappés avant d’être écrits', () => {
    assert.ok(js.includes('dire(esc0('))
    assert.equal(M.fermee('000000000'), null)
  })
  test('aucun caractère invisible dans le module (piège déjà payé le 27/11)', () => {
    assert.ok(!/[​-‍⁠﻿­]/.test(js))
  })
})

/* ---------- les purs ---------- */
const etude = () => ({
  meta: { nom: 'Pharmacie Exemple' },
  reponses: [{ id: 'robot', verdict: { texte: 'Un robot de 90 000 € est rentable.', regle: 'seuil' }, verdict_telepro: { texte: 'Un robot peut se discuter.', sans_somme: true },
    blocs: [{ id: 'roi', valeurs: [{ id: 'a', valeur: 3, unite: 'ans' }, { id: 'b', valeur: 1500, unite: '€', somme: true }, { id: 'c', valeur: 7, unite: 'm' }] }] }],
  exploitant: { denomination: 'SELARL Exemple', comptes: [{ cloture: '2024-12-31', ca: { valeur: 1000000, somme: true }, taux_endettement_pct: 40 }, { cloture: '2023-12-31', ca: { valeur: 900000, somme: true }, taux_endettement_pct: 45 }] },
  liste: ['a', 'prix 12 €', 'b', 'c'],
})
const sommesDeLEtude = [
  { chemin: ['reponses', 0, 'verdict'], position: 0, type: 'remplace', valeur: { texte: 'Un robot de 90 000 € est rentable.', regle: 'seuil' } },
  { chemin: ['reponses', 0, 'blocs', 0, 'valeurs', 1], position: 1, type: 'retire', valeur: { id: 'b', valeur: 1500, unite: '€', somme: true } },
  { chemin: ['exploitant', 'comptes', 0, 'ca'], position: 1, type: 'retire', valeur: { valeur: 1000000, somme: true } },
  { chemin: ['exploitant', 'comptes', 1, 'ca'], position: 1, type: 'retire', valeur: { valeur: 900000, somme: true } },
  { chemin: ['liste', 1], position: 1, type: 'retire', valeur: 'prix 12 €' },
]
function sansSommes() {
  const e = etude()
  e.reponses[0].verdict = { texte: 'Un robot peut se discuter.', sans_somme: true }
  e.reponses[0].blocs[0].valeurs.splice(1, 1)
  delete e.exploitant.comptes[0].ca; delete e.exploitant.comptes[1].ca
  e.liste.splice(1, 1)
  return e
}
describe('recoller (même règle que decouper.recoller)', () => {
  test('redonne exactement l’étude complète : liste, objet à sa position, remplacement', () => {
    const r = M.recoller(sansSommes(), sommesDeLEtude)
    assert.equal(JSON.stringify(r), JSON.stringify(etude()))
  })
  test('l’ordre des lignes de sommes n’y change rien (tri : longueur du chemin, puis position)', () => {
    const m = sommesDeLEtude.slice().reverse()
    assert.equal(JSON.stringify(M.recoller(sansSommes(), m)), JSON.stringify(etude()))
  })
  test('ne modifie ni la partie sans sommes ni la liste de sommes reçues', () => {
    const s = sansSommes(), avant = JSON.stringify(s), a2 = JSON.stringify(sommesDeLEtude)
    M.recoller(s, sommesDeLEtude)
    assert.equal(JSON.stringify(s), avant); assert.equal(JSON.stringify(sommesDeLEtude), a2)
  })
  test('plusieurs retraits dans une même liste : chacun retrouve son rang', () => {
    const complet = { l: [1, 'x €', 3, 'y €', 5] }
    const r = M.recoller({ l: [1, 3, 5] }, [{ chemin: ['l', 1], position: 1, type: 'retire', valeur: 'x €' }, { chemin: ['l', 3], position: 3, type: 'retire', valeur: 'y €' }])
    assert.deepEqual(r, complet)
  })
  test('sans aucune somme : rend une copie identique', () => { const s = sansSommes(); assert.deepEqual(M.recoller(s, []), s) })
})
describe('degonfler', () => {
  test('lit un .json.gz comme les apps le reçoivent (ArrayBuffer)', async () => {
    const buf = zlib.gzipSync(Buffer.from(JSON.stringify({ a: 'é €', b: [1, 2] })))
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
    assert.deepEqual(await M.degonfler(ab), { a: 'é €', b: [1, 2] })
  })
})

const SORTIE = os.homedir() + '/JARVIS/ETUDES-ZONE/enrichie-2026-11-27/G-france/fabricant/sortie'
const OUTIL = os.homedir() + '/JARVIS/ETUDES-ZONE/enrichie-2026-11-27/G-france/fabricant/outils'
// 01/12/2026 : 2A0002192 (Corse) remplacé par La Forêt 440014827 : l'étude ne couvre plus que l'hexagone (décision de Will, 30/11), la Corse n'est plus fabriquée
const TEMOINS = ['140010489', '170010342', '490533288', '530031004', '750026833', '440014827']
describe('vraies études du Mac (seulement si les fichiers existent)', { skip: !fs.existsSync(SORTIE + '/140010489.json.gz') || !fs.existsSync(OUTIL + '/decouper.py') }, () => {
  for (const f of TEMOINS) {
    test(`recoller(sans, sommes) = étude complète, ${f}`, () => {
      const code = 'import sys, json, gzip; sys.path.insert(0, ' + JSON.stringify(OUTIL) + '); import decouper\n' +
        'e = json.load(gzip.open(' + JSON.stringify(SORTIE + '/' + f + '.json.gz') + '))\n' +
        "s, m = decouper.decouper(e); print(json.dumps({'complet': e, 'sans': s, 'sommes': m}, ensure_ascii=False))"
      const j = JSON.parse(execFileSync('python3', ['-I', '-c', code], { encoding: 'utf8', maxBuffer: 1 << 28 }))
      assert.equal(JSON.stringify(M.recoller(j.sans, j.sommes)), JSON.stringify(j.complet))
      assert.ok(j.sommes.length > 0)
    })
  }
})

describe('JARVIS relit les études redéposées', () => {
  test('JARVIS relit les études redéposées : suffixe fige-r7, et les anciennes copies jusqu’à fige-r6 sont effacées', () => {
    const boot = lire('../crm/v2/v2-boot.js')
    assert.match(boot, /\?v=fige-r7';/)
    assert.match(boot, /\['fige', 'fige-r2', 'fige-r3', 'fige-r4', 'fige-r5', 'fige-r6'\]\.forEach/)
  })
})
