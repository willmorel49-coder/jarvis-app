// Étape 5c (27/11/2026) : le rendu commun « m1 · Le dossier vivant » (phirst/v2/phirst-etude-m1.js), partagé par JARVIS et Phirst.
// Données d'essai INVENTÉES (aucune vraie pharmacie dans le dépôt). Si les vrais fichiers fabriqués existent sur ce Mac, un test de plus rejoue
// recoller(sans, sommes) contre l'étude complète pour les 6 témoins. Le rendu à l'écran, lui, se contrôle sous WebKit (banc hors dépôt).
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
const css = lire('../phirst/v2/phirst-etude-m1.css')

describe('contrat : ce que les deux apps appellent', () => {
  test('les noms et la date du dossier', () => {
    assert.deepEqual(Object.keys(M).sort(), ['FERMEES', 'MSG_RETENUE', 'RETENUES', 'VERSION_DONNEES', 'degonfler', 'fermee', 'monter', 'pret', 'recoller', 'reecrire', 'retenue'])   // 01/12 : RETENUES, retenue, MSG_RETENUE (études retenues)
    assert.match(M.VERSION_DONNEES, /^\d{4}-\d{2}-\d{2}$/)
    for (const f of ['recoller', 'degonfler', 'pret', 'monter']) assert.equal(typeof M[f], 'function')
    assert.match(js, /window\.ETUDE_M1 = API/)
    assert.match(js, /document\.currentScript/)
  })
  test('monter rend demonter et imprimer ; imprimer lance l’impression sans aucun mode', () => {
    assert.match(js, /return \{ demonter: demonter, imprimer: imprimer \}/)
    assert.match(js, /function imprimer\(\) \{ win\.print\(\); \}/)
    assert.match(js, /addEventListener\('change', surMq\)/); assert.match(js, /removeEventListener\('change', surMq\)/)
  })
  test('une seule étude : plus de vue jarvis, plus de partie ajoutée par JARVIS ; JARVIS demande le thème Phirst', () => {
    assert.match(js, /var vue = opts\.vue === 'telepro' \? 'telepro' : 'yann';/)
    assert.ok(!/chezIntegral|surCarte|em1-integral|em1-collab|data-vue=jarvis|em1-astre/.test(js + css))
    const ecran = lire('../crm/v2/v2-carte-secteur.js')
    assert.match(ecran, /monter\(c\.firstChild, e, \{ vue: 'yann', theme: 'phirst', marque: S\.marque,/)
    assert.ok(!/partIntegral|chezIntegral|carteIntegral|Nos clientes/.test(ecran), 'aucune partie « Chez Intégral » dans l’étude, même à l’écran')
    assert.match(ecran, /classList\.add\('pe-theme-phirst'\)/); assert.match(ecran, /classList\.remove\('pe-theme-phirst'\)/)
    assert.match(lire('../crm/v2/v2-carte-etude.css'), /#pe\.pe-theme-phirst\{/)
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
})

describe('retraits demandés par Will (28/11)', () => {
  test('la marge PDA de 2014 ne s’affiche ni ne s’imprime : toutes les listes de valeurs passent par le filtre', () => {
    assert.match(js, /var RETIREES = \['pda_marge_2014'\];/)
    assert.match(js, /return RETIREES\.indexOf\(v\.id\) < 0 && !\(tel && v\.somme\);/)
    assert.equal((js.slice(js.indexOf('function monter')).match(/b\.valeurs/g) || []).length, 2, 'dans le rendu, seuls valeurs(b) et val(b, id) lisent b.valeurs (masquerGros, avant le rendu, lit les valeurs pour les effacer)')
    assert.ok(!/pda_marge_2014/.test(js.replace("var RETIREES = ['pda_marge_2014'];", '')))
  })
  test('le bouton « Imprimer » de la barre JARVIS reste caché quand il porte hidden', () => {
    assert.match(lire('../crm/v2/v2-carte-etude.css'), /#pe \.pe-barre button\[hidden\]\{display:none\}/)
  })
})

describe('portée : rien ne déborde de la racine .em1', () => {
  test('« Chez Intégral » n’apparaît dans aucun des deux fichiers', () => {
    assert.ok(!/chez\s+int[ée]gral/i.test(js + css))
  })
  test('aucun écouteur direct sur document ou window hors du registre `sur(...)` retiré au démontage', () => {
    const directs = js.match(/\b(document|win|window|doc)\.addEventListener\(/g) || []
    assert.equal(directs.length, 0, directs.join(','))
    assert.match(js, /ecout\.forEach\(function \(e\) \{ e\[0\]\.removeEventListener/)
    for (const t of ['beforeprint', 'afterprint', 'resize', 'keydown']) assert.match(js, new RegExp(`sur\\((win|doc), '${t}'`))
  })
  test('aucun body[data-…], aucun #id global : seulement #pe (existant) et des #em1-…', () => {
    assert.ok(!/body\[data-/.test(css))
    const ids = [...css.matchAll(/#([A-Za-z][\w-]*)/g)].map((m) => m[1]).filter((x) => !/^[0-9a-f]{3,8}$/i.test(x))
    assert.deepEqual([...new Set(ids)].filter((x) => x !== 'pe' && !x.startsWith('em1-')), [])
    const idsJs = [...js.matchAll(/ id="([^"]+)"/g)].map((m) => m[1])
    for (const i of idsJs) assert.ok(i.startsWith('em1-'), i)
  })
  test('chaque règle du CSS commence par .em1 (ou par les rares sélecteurs globaux d’impression)', () => {
    const hors = css.split('\n').filter((l) => /^[.\w\[#*]/.test(l) && !/^(\.em1|body\.pe-ouvert|html,)/.test(l) && !l.startsWith('@'))
    assert.deepEqual(hors, [])
  })
  test('toute classe écrite dans le gabarit JS a une règle dans le CSS (le préfixage n’en oublie aucune)', () => {
    const mots = new Set([...js.matchAll(/class="([\w\s-]*)"/g)].flatMap((m) => m[1].split(/\s+/)).filter(Boolean))
    for (const m of js.matchAll(/' (em1-[\w-]+)'/g)) mots.add(m[1])
    const crochets = new Set(['em1-compl-pied', 'em1-chapitres', 'em1-couv-g', 'em1-couv-d', 'em1-loi', 'em1-dec'])
    const sans = [...mots].filter((c) => !/^(lz|legende)$/.test(c) && !crochets.has(c) && !css.includes('.' + c))
    assert.deepEqual(sans, [])
    for (const c of mots) assert.ok(/^(lz|legende|em1|em1-[\w-]+)$/.test(c), 'non préfixée : ' + c)
  })
  test('deux classes imposées par la coordination restent telles quelles : .legende et .lz', () => {
    assert.match(js, /class="legende"/); assert.match(js, /class="lz"/); assert.match(js, /\.legende \.lz\[data-zl\]/)
  })
})

describe('texte venu d’ailleurs : jamais écrit tel quel', () => {
  test('aucune fonction du rendu n’en écrase une autre (même nom déclaré deux fois)', () => {
    const corps = js.slice(js.indexOf('function monter(hote, etude, opts)'), js.indexOf('var API = {'))
    const noms = [...corps.matchAll(/^  (?:var (\w+) = function|function (\w+))/gm)].map((m) => m[1] || m[2])
    assert.ok(noms.length > 40, 'la recherche voit bien les fonctions : ' + noms.length)
    assert.deepEqual(noms.filter((n, i) => noms.indexOf(n) !== i), [])
  })
  test('la marque (lue dans la base) passe par la fonction qui échappe', () => {
    assert.match(js, /var insec = function \(s\) \{ return esc\(s\)\.replace\(\/ \/g, NBSP\); \};/)
    assert.equal((js.match(/var insec = /g) || []).length, 1)
  })
})

describe('ressources : polices, Chart.js, Leaflet', () => {
  test('thème Phirst (28/11) : posé seulement par opts.theme, quelle que soit l’app qui le demande', () => {
    assert.match(js, /var phirst = opts\.theme === 'phirst';/)
    assert.match(js, /if \(phirst\) R\.setAttribute\('data-theme', 'phirst'\)/)
    assert.match(js, /\(phirst \? tetePhirst\(\) : ''\)/); assert.match(js, /\(phirst \? finPhirst\(\) : ''\)/)
    const code = js.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, '')
    assert.ok(!/0\d([ .\u00a0]?\d\d){4}|@phirst\.fr|Yann/.test(code + css), 'aucune coordonnée en dur : tout vient de opts.marque')
  })
  test('thème Phirst : logo officiel en data URI, police DM Sans copiée et réservée au thème', () => {
    const m = /var LOGO_PHIRST = 'data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)';/.exec(js); assert.ok(m)
    const svg = Buffer.from(m[1], 'base64').toString('utf8'); assert.match(svg, /^<svg /); assert.ok(!/<script|on\w+=|href=/i.test(svg))
    const f = fs.readFileSync(new URL('../crm/v2/hab/dmsans.woff2', import.meta.url)); assert.equal(f.subarray(0, 4).toString('latin1'), 'wOF2')
    assert.match(css, /font-family:'DM Sans';src:url\(\.\.\/\.\.\/crm\/v2\/hab\/dmsans\.woff2\)/)
    const lignes = css.split('\n').filter((l) => /DM Sans/.test(l) && !/^@font-face|^\s|^\/\*/.test(l))
    for (const l of lignes) assert.match(l, /^(\.em1\[data-theme=phirst\]|\.em1 \.em1-ph-|\.em1 \.em1-feuille\.em1-ph-fin|@media)/, l)
  })
  test('compteur : le petit libellé est toujours écrit (défaut du 28/11) et posé SOUS le nombre à toutes les largeurs (chevauchement du 01/12)', () => {
    assert.ok(!/matchMedia\('\(max-width:640px\)'\)/.test(js))
    assert.match(js, /cnt\(h, '', 'rg-hab'\) \+ '<small>/)
    assert.ok(!css.includes('.em1 .em1-rg-hab b small{display:none}'), 'plus jamais masqué')
    assert.ok(css.includes('.em1 .em1-rg-hab b small{display:block'), 'affiché sous le nombre')
    assert.ok(css.includes('.em1 .em1-rg-hab>span{display:none}'), 'la légende posée à côté (qui mordait sur les chapitres) n’est plus affichée')
    // 01/12/2026 : le bloc des habitants ne rétrécit plus sous son texte, et la ligne passe à la ligne plutôt que de chevaucher
    assert.match(css, /\.em1 \.em1-rg-hab\{flex:1 0 auto;/)
    assert.match(css, /\.em1 \.em1-rg-in\{[^}]*flex-wrap:wrap/)
  })
  test('les deux polices de l’app existent, déclarées sous leur vrai nom', () => {
    for (const f of ['archivo', 'newsreader']) {
      assert.ok(fs.existsSync(new URL(`../crm/v2/hab/${f}.woff2`, import.meta.url)))
      assert.ok(css.includes(`../../crm/v2/hab/${f}.woff2`))
    }
    assert.match(css, /font-family:Newsreader;src:url\(\.\.\/\.\.\/crm\/v2\/hab\/newsreader\.woff2\)/)
    assert.match(css, /font-family:Archivo;src:url\(\.\.\/\.\.\/crm\/v2\/hab\/archivo\.woff2\)/)
  })
  test('Chart.js 4.4.4 est copié avec sa licence MIT, chargé depuis le dossier du script', () => {
    const c = lire('../crm/v2/vendor/chart/chart.umd.min.js'), l = lire('../crm/v2/vendor/chart/LICENSE')
    assert.match(c, /Chart\.js v4\.4\.4/); assert.match(l, /MIT License/); assert.match(l, /Chart\.js Contributors/)
    assert.match(js, /\.\.\/\.\.\/crm\/v2\/vendor\/chart\/chart\.umd\.min\.js/)
  })
  test('Leaflet : celui de la page d’abord, puis PHIRST_LEAFLET, puis le vendor de JARVIS', () => {
    const i1 = js.indexOf('if (window.L) return'), i2 = js.indexOf('window.PHIRST_LEAFLET'), i3 = js.indexOf('crm/v2/vendor/leaflet/')
    assert.ok(i1 > 0 && i2 > i1 && i3 > i2)
    assert.ok(fs.existsSync(new URL('../crm/v2/vendor/leaflet/leaflet.js', import.meta.url)))
  })
})

describe('garde-fous de la vue téléprospectrice, dans le code', () => {
  test('tx(), somme, verdict_telepro et colonnes CA/résultat gardés', () => {
    assert.match(js, /if \(tel && RE_REEL\.test\(s\)\) return ''/)
    assert.match(js, /tel && v\.somme/); assert.match(js, /tel && r\.verdict_telepro/)
    assert.match(js, /if \(!tel\) cols\.push\(/); assert.match(js, /if \(!tel\) d\('Chiffre d\\'affaires'/)
    assert.match(js, /!tel && ventes\[0\]\.prix/)
  })
  test('aucun caractère invisible dans les deux fichiers (piège déjà payé le 27/11)', () => {
    assert.ok(!/[\u200b-\u200d\u2060\ufeff\u00ad]/.test(js + css))
  })
})

describe('impression', () => {
  test('un seul bouton d’impression, et rien qui puisse raccourcir l’étude imprimée', () => {
    assert.equal((js.match(/data-imprimer=/g) || []).length, 1); assert.match(js, /data-imprimer="complet">Imprimer le dossier complet</)
    assert.ok(!/Imprimer le résumé|data-impression/.test(js + css), 'le résumé imprimé ne doit pas revenir (choix de Will, 29/11)')
    assert.match(css, /body\.pe-ouvert>\*:not\(#pe\)\{display:none!important\}/)
    assert.match(css, /\.em1-carte-cadre::after\{display:none\}/)
  })
  test('resize explicite des graphiques à beforeprint (242 px, 200 ou 150 de haut)', () => {
    assert.match(js, /c\.resize\(242, c\.canvas\.parentNode\.classList\.contains\('em1-h'\) \? 150 : 200\)/)
  })
  test('@page n’est posé que tant que l’étude est montée', () => {
    assert.match(js, /pageStyle\.textContent = '@page\{size:A4;margin:12mm\}'/); assert.ok(!/@page/.test(css))
    assert.match(js, /pageStyle\.parentNode\.removeChild\(pageStyle\)/)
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

describe('écriture des nombres et chargement de la feuille (28/11/2026)', () => {
  // La fabrication avait changé l'espace insécable en espace ordinaire : les montants se coupaient avant « € » à l'impression.
  test("l'espace entre un nombre et son unité est insécable, écrite en clair", () => {
    assert.match(js, /var NBSP = '\\u00a0';/)
    assert.match(js, /\.replace\(\/\[\\u00a0\\u202f\]\/g, NBSP\)/)
  })
  test('la feuille du module reprend le jeton ?v= du module (sinon Safari garde l\'ancienne)', () => {
    assert.match(js, /phirst-etude-m1\.css' \+ jeton\(\)/)
  })
})

describe('correctifs de vérité du 28/11/2026 (transmission, PDA)', () => {
  test('transmission : la phrase de l’étude vient des données, sans âge écrit par le module', () => {
    assert.match(js, /if \(x\.transmission\) h \+= '<div class="em1-val em1-long em1-lphrase"><div class="em1-vl">Transmission<\/div><div class="em1-vv em1-txt em1-phrase">' \+ esc\(tx\(x\.transmission\.texte\)\)/)
  })
  test('transmission : le signal avec l’âge s’affiche dans les trois vues (Yann, téléprospectrice, JARVIS), à l’écran seulement (choix de Will, 28/11)', () => {
    assert.match(js, /if \(interne\) h \+= '<p class="em1-notice em1-ecran"><b>À surveiller \(à l\\'écran, jamais imprimé\)\.<\/b> '/)
    assert.ok(!/x\.transmission && \(jar \|\| tel\)/.test(js), 'plus aucune condition de vue sur l’encadré')
    assert.ok(!/À surveiller \(JARVIS/.test(js), 'le titre ne dit plus « JARVIS »')
    assert.match(js, /var vue = opts\.vue === 'telepro' \? 'telepro' : 'yann';/)   // JARVIS passe la vue « yann » : même encadré
    assert.match(css, /@media print\{\.em1 \.em1-ecran\{display:none!important\}\}/)
  })
  test('un texte de plus de 40 signes s’écrit comme une phrase (liste des EHPAD écartés), pas comme un chiffre', () => {
    assert.match(js, /var phrase = typeof x === 'string' && x\.length > 40;/)
    assert.match(css, /\.em1 \.em1-val\.em1-lphrase\{grid-template-columns:minmax\(0,1fr\)\}/)   // une seule colonne : le libellé ne passe plus sous la phrase (vu sous WebKit le 28/11)
    assert.match(css, /\.em1 \.em1-val \.em1-vv\.em1-txt\.em1-phrase\{font:400 16px\/1\.4 Archivo,sans-serif;/)
  })
  test('une valeur absente affiche son champ absence (« aucun », « sans objet ») avant « inconnu »', () => {
    assert.match(js, /esc\(tx\(v\.absence\) \|\| 'inconnu'\)/)
  })
})

describe('accord de l’unité (28/11/2026 : « 1 établissements » à l’écran)', () => {
  const bloc = js.slice(js.indexOf('  var PLURIEL = {'), js.indexOf('  function fmtVal('))
  const accord = new Function(bloc + '; return accord;')()
  test('sous 2 : singulier ; à partir de 2 : pluriel ; seul le premier mot s’accorde', () => {
    assert.equal(accord(1, 'établissements'), 'établissement')
    assert.equal(accord(0, 'pharmacies'), 'pharmacie')
    assert.equal(accord(1.5, 'lits pour 100 habitants'), 'lit pour 100 habitants')
    assert.equal(accord(1, "lieux d'exercice"), "lieu d'exercice")
    assert.equal(accord(2, 'commune'), 'communes')
    assert.equal(accord(124, 'établissements'), 'établissements')
    assert.equal(accord(1.999, 'places'), 'places')
  })
  test('une unité inconnue ou une valeur non numérique reste telle quelle', () => {
    for (const u of ['consult./hab./an', 'méd./10 000 hab.', 'mois', '%', 'rang']) assert.equal(accord(1, u), u)
    assert.equal(accord('monte', 'pharmacies'), 'pharmacies')
    assert.equal(accord(1, ''), '')
  })
  test('branché sur l’affichage des nombres et sur les habitants arrondis', () => {
    assert.match(js, /default: return fmtNum\(x\) \+ \(unit \? NBSP \+ accord\(x, unit\) : ''\);/)
    assert.match(js, /NBSP \+ accord\(Math\.round\(i\.valeur\), unit\)/)
  })
})

describe('recalcul du 28/11 après-midi (population réelle, niveau de vie)', () => {
  test('la couverture dit d’où vient le nombre d’habitants : population légale 2023 répartie par les carrés', () => {
    assert.match(js, /'habitants à moins de ' \+ S\.z \+ ' minutes', 'INSEE, population légale 2023 \(carrés Filosofi 2021\)'\]/)
    assert.ok(!/'INSEE, Filosofi · 2021'/.test(js))
  })
  test('JARVIS relit les études redéposées : suffixe fige-r7, et les anciennes copies jusqu’à fige-r6 sont effacées', () => {
    const boot = lire('../crm/v2/v2-boot.js')
    assert.match(boot, /\?v=fige-r7';/)
    assert.match(boot, /\['fige', 'fige-r2', 'fige-r3', 'fige-r4', 'fige-r5', 'fige-r6'\]\.forEach/)
  })
})

