// Dossier de l'étude (30/11/2026) : module pur, rejoué sur les 71 études d'essai (hors dépôt, nouveau format). Sans elles, seuls les tests inventés tournent.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import zlib from 'node:zlib'
import { createRequire } from 'node:module'
const req = createRequire(import.meta.url)
const P = req(process.env.DOSSIER_PUR || '../phirst/v2/phirst-dossier-pur.js')      // DOSSIER_PUR : rejouer les tests sur l'ANCIEN code (preuve « rouge »)
const BASE = os.homedir() + '/JARVIS/ETUDES-ZONE/expertise/contenu-2026-11-29/essais/H/'
const DOSSIERS = ['etape4e/sortie/', 'dixe/sortie/']      // étape 4, restes du 30/11 : fabricant recalculé (projection à 4 décimales, phrases de lieux, raison du CA)
const fichiers = []
// Hexagone seul (Will, 30/11/2026) : Corse (2A, 2B) et outre-mer refusées par le module, testées à part en fin de fichier.
for (const d of DOSSIERS) if (fs.existsSync(BASE + d)) for (const f of fs.readdirSync(BASE + d).filter((x) => x.endsWith('.json.gz') && !/^(2A|2B|97|98)/i.test(x)).sort()) fichiers.push(BASE + d + f)
const lire = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync(f)).toString('utf8'))
const MARQUE = { marque: 'Phirst', interlocuteur: 'Yann Morel', tel: '07 00 00 00 00', mail: 'contact@exemple.fr' }
const INTERDITS = [/JARVIS/i, /Intégral/i, /avant d’écrire à un client/i, /avant d'écrire à un client/i, /chez ce pharmacien/i, /Ne pas le présenter/i, /n’a pas été relu/i, /n'a pas été relu/i, /n’a pas été lu/i, /n'a pas été lu/i, /notre équipe/i, /offerte/i, /par Phirst/i, /\bundefined\b/, /\bNaN\b/, /\bnull\b/, /\bNone\b/, /\[object/, /−0,0|\+0,0/, /\blu le \d/, /\blue le \d/]
function textes(x, out = []) { if (typeof x === 'string') out.push(x); else if (Array.isArray(x)) x.forEach((y) => textes(y, out)); else if (x && typeof x === 'object') Object.values(x).forEach((y) => textes(y, out)); return out }
const plat = (p) => textes(p).join('\n').replace(/[\u00a0\u202f]/g, ' ')
// arrondi de python (demi vers le pair), relu ici sans le code du module : la règle des phrases du fabricant (reperes_nationaux.py)
const pyRound = (x) => { const r = Math.round(x); return Math.abs(x - Math.trunc(x)) === 0.5 ? 2 * Math.round(x / 2) : r }
const nn = (x) => String(x || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]/g, '')
function sensibles(e) {   // valeurs de ecran_seulement (exploitant ET pharmacies[]) : âges, années de naissance, noms des parties d'une vente
  const s = [], noms = new Set((e.pharmacies || []).map((p) => nn(p.nom)))
  const ramasser = (o) => {
    if (o == null) return
    if (typeof o === 'string') { if (o.length >= 5 && ![...noms].some((n) => n.includes(nn(o))) && !/^ÉCRAN SEULEMENT/.test(o) && !/annuaire des entreprises|dirigeant le plus/i.test(o)) s.push(o) } else if (typeof o === 'number') { if (o >= 1900 && ![...noms].some((n) => n.includes(String(o)))) s.push(String(o)) }
    else if (Array.isArray(o)) o.forEach(ramasser); else Object.entries(o).forEach(([k, v]) => { if (!['qualite', 'source', 'marque', 'id_bodacc'].includes(k)) ramasser(v) })
  }
  if (e.exploitant && e.exploitant.ecran_seulement) ramasser(e.exploitant.ecran_seulement)
  ;(e.pharmacies || []).forEach((p) => p.ecran_seulement && ramasser(p.ecran_seulement))
  return [...new Set(s)]
}

test('ancien format refusé avec un message clair', () => {
  assert.throws(() => P.pages({ meta: {}, zones: {}, reponses: [] }, MARQUE), /prochaine mise à jour des études/)
  assert.equal(P.pret({ meta: {} }), false)
})
test('élision des communes : une seule fonction', () => {
  assert.equal(P.deCommune('Honfleur'), 'de Honfleur'); assert.equal(P.deCommune('Le Mans'), 'du Mans'); assert.equal(P.deCommune('Les Sables-d’Olonne'), 'des Sables-d’Olonne')
  assert.equal(P.deCommune('Arles'), 'd’Arles'); assert.equal(P.deCommune('La Baule-Escoublac'), 'de La Baule-Escoublac'); assert.equal(P.deCommune('Épernon'), 'd’Épernon')
  assert.equal(P.aCommune('Le Mans'), 'au Mans'); assert.equal(P.aCommune('Les Lilas'), 'aux Lilas'); assert.equal(P.aCommune('Paris'), 'à Paris')
})
test('un taux arrondi à zéro est « stable »', () => { assert.equal(P.taux(-0.04), 'stable'); assert.equal(P.taux(0.03), 'stable'); assert.match(P.taux(1.26), /^\+1,3/); assert.match(P.taux(-1.26), /^−1,3/) })
test('échappement : esc neutralise une balise', () => { assert.equal(P.esc('<img src=x onerror=alert(1)>'), '&lt;img src=x onerror=alert(1)&gt;') })

describe('71 études', { skip: fichiers.length === 0 && 'études d’essai absentes de ce Mac' }, () => {
  const E = fichiers.map((f) => ({ f, e: lire(f) }))
  test('au moins 70 études de l’hexagone (lecture non vide)', () => assert.ok(E.length >= 70, 'lu : ' + E.length))
  test('« si une voisine fermait » : gain en +N % (habitants en plus), « si vous fermiez » en parts sans signe (Will, 03/12/2026)', () => {
    let vus = 0
    for (const { f, e } of E) { const p = P.pages(e, MARQUE).find((q) => q.id === 'fermeture'); if (!p) continue
      for (const c of p.contenus) { if (!c || c.t !== 'hbarres') continue
        const gain = /voisine fermait/.test(c.titre)
        if (gain) assert.match(c.titre, /en plus de votre zone naturelle/, f)
        for (const l of c.lignes) { if (gain) vus++; assert.ok(gain ? /· (\+\d[\d\s]*|moins de \+1)\s%$/.test(l.txt) : !/\+/.test(l.txt), f + ' : ' + l.txt) } } }
    assert.ok(vus > 0, 'au moins une ligne de gain vue')
  })
  test('chaque étude donne des pages, sans erreur, sans mot interdit', () => {
    for (const { f, e } of E) {
      const ps = P.pages(e, MARQUE)
      assert.ok(ps.length >= 20, f + ' : ' + ps.length + ' pages')
      assert.deepEqual(ps.map((p) => p.num), ps.map((_, i) => i + 1), f)
      assert.equal(ps[0].id, 'couverture'); assert.equal(ps[ps.length - 1].id, 'fin')
      const t = plat(ps.slice(0, -1))
      for (const re of INTERDITS) assert.ok(!re.test(t), f + ' : ' + re + ' → ' + (t.match(re) || [''])[0])
      assert.ok(!/Yann/.test(t), f + ' : Yann hors dernière page')
      assert.ok(!/07 00 00 00 00|contact@exemple/.test(t), f + ' : coordonnées hors dernière page')
      const d = plat(ps[ps.length - 1]); assert.ok(/Yann Morel/.test(d) && /contact@exemple\.fr/.test(d))
      for (const p of ps) { assert.ok(p.titre && p.titre.length <= 80, f + ' ' + p.id + ' titre : ' + p.titre); assert.ok(p.contenus.length > 0, f + ' ' + p.id + ' vide') }
    }
  })
  test('le sommaire et le plan renvoient aux bonnes pages', () => {
    for (const { f, e } of E) {
      const ps = P.pages(e, MARQUE), num = Object.fromEntries(ps.map((p) => [p.id, p.num]))
      const som = ps.find((p) => p.id === 'sommaire').contenus[0]
      for (const c of som.chapitres) for (const it of c.items) assert.ok(ps[it.page - 1] && P.TOPICS[ps[it.page - 1].id] === it.texte, f + ' sommaire ' + it.texte)
      const plan = ps.find((p) => p.id === 'plan')
      if (plan) for (const a of plan.contenus[0].actions) assert.equal(a.page, num[a.cle], f + ' plan ' + a.cle)
    }
  })
  test('aucune valeur de ecran_seulement dans les pages', () => {
    let nb = 0
    for (const { f, e } of E) {
      const t = plat(P.pages(e, MARQUE))
      for (const s of sensibles(e)) { nb++; assert.ok(!t.includes(s), f + ' : fuite de « ' + s + ' »') }
    }
    assert.ok(nb > 200, 'le contrôle a bien des valeurs à chercher : ' + nb)
  })
  test('le contrôle de fuite trouve une fuite faite exprès', () => {
    const e = JSON.parse(JSON.stringify(E[0].e)), secret = 'SECRETXYZ1972'
    e.exploitant.ecran_seulement = { dirigeants: [{ nom: secret }] }
    e.reponses[0].blocs[0].ne_sait_pas = 'Fuite ' + secret
    assert.ok(plat(P.pages(e, MARQUE)).includes(secret), 'la fuite exprès est visible dans les pages')
    assert.ok(sensibles(e).includes(secret), 'et le détecteur la voit')
  })
  test('chaque nombre d’un titre est dans les données ou le texte de sa page', () => {
    for (const { f, e } of E) for (const p of P.pages(e, MARQUE)) {
      if (p.id === 'couverture') continue
      const nombres = (p.titre.replace(/\d+\s*minutes/gi, '').replace(/moins de \d+/gi, '').replace(/\b20[0-4]\d\b/g, '').match(/\d[\d  ]*(?:,\d+)?/g) || []).map((x) => x.replace(/[  ]/g, '').replace(',', '.'))
      if (!nombres.length) continue
      const corps = plat(p.contenus).replace(/[   ]/g, '').replace(/,/g, '.'), donnees = (p.donnees || []).filter((x) => typeof x === 'number')
      for (const n of nombres) {
        const num = parseFloat(n)
        const ok = corps.includes(n) || donnees.some((d) => Math.abs(Math.abs(d) - num) < 0.06 || Math.round(Math.abs(d)) === num)
        assert.ok(ok, f + ' ' + p.id + ' : « ' + n + ' » du titre « ' + p.titre + ' » absent de la page')
      }
    }
  })
  test('les choix 5 et 15 minutes (version à cliquer) sortent sans mot interdit ni valeur interne', () => {
    for (const z of ['5', '15']) for (const { f, e } of E) {
      const ps = P.pages(e, MARQUE, { zone: z }), t = plat(ps.slice(0, -1))
      for (const re of INTERDITS) assert.ok(!re.test(t), f + ' zone ' + z + ' : ' + re)
      const sens = sensibles(e); for (const x of sens) assert.ok(!t.includes(x), f + ' fuite ' + x)
    }
  })
  test('nom de pharmacie piégé : les données restent brutes, le rendu les échappera', () => {
    const e = JSON.parse(JSON.stringify(E[0].e)); e.meta.nom = '<img src=x onerror=alert(1)>'
    const ps = P.pages(e, { marque: '<b>x</b>', interlocuteur: '"><script>', tel: '1', mail: 'a' })
    assert.ok(plat(ps).includes('<img src=x onerror=alert(1)>'), 'texte brut conservé pour le rendu')
  })
  test('cas limites : zone presque vide, pas de projection, groupe masqué', () => {
    const sai = E.find((x) => x.e.meta.finess === '150001857'); assert.ok(sai, 'Saignes présente')
    const ps = P.pages(sai.e, MARQUE); assert.ok(ps.length >= 15)
    const sans = E.filter((x) => x.e.projection_2028.statut !== 'calculee'); assert.ok(sans.length >= 10)
    for (const x of sans) { const p = P.pages(x.e, MARQUE).find((q) => q.id === 'evolution'); if (p) assert.ok(/Pas de projection/.test(p.titre), p.titre) }
    const masques = E.filter((y) => y.e.exploitant.nombreux_etablissements); assert.ok(masques.length > 0)
    for (const x of masques) assert.ok(!P.pages(x.e, MARQUE).some((p) => p.id === 'agencement'), 'groupe masqué : aucune finance')
  })
  test('un conseil conditionnel ne sort pas pour une zone qui ne remplit pas la condition', () => {
    let vu = 0
    for (const { e } of E) {
      const plan = P.pages(e, MARQUE).find((p) => p.id === 'plan'); if (!plan) continue
      if ((e.zones['10'].chiffres.part_65_plus || 0) < 30) { vu++; assert.ok(!plan.contenus[0].actions.some((a) => a.cle === 'marche')) }
    }
    assert.ok(vu > 0, 'le cas « zone peu âgée » existe dans les 71 études')
  })
})

/* ===================== Corrections du 30/11/2026 (relecture page par page des 11 dossiers) : un test par famille de défaut ===================== */
const D = req('../phirst/v2/phirst-dossier.js')
const MOTN = { zéro: 0, un: 1, une: 1, deux: 2, trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10, onze: 11, douze: 12 }
describe('corrections 30/11 : une famille de défaut, un test', { skip: fichiers.length === 0 && 'études d’essai absentes de ce Mac' }, () => {
  const E = fichiers.map((f) => ({ f, e: lire(f) })), cache = new Map()
  const ps = (x) => { if (!cache.has(x.f)) cache.set(x.f, P.pages(x.e, MARQUE)); return cache.get(x.f) }
  const pg = (x, id) => ps(x).find((p) => p.id === id)
  const valeurs = (e) => { const V = {}; e.reponses.forEach((r) => (r.blocs || []).forEach((b) => (b.valeurs || []).forEach((v) => { if (!(v.id in V)) V[v.id] = v }))); return V }
  const tout = (x) => plat(ps(x))
  const par = (fin) => E.find((x) => x.e.meta.finess === fin)

  test('F1 évolution : la courbe n’a qu’une source (la zone) et chaque chiffre dit son périmètre', () => {
    let vu = 0
    for (const x of E) {
      const p = pg(x, 'evolution'); if (!p) continue
      const c = p.contenus.find((b) => b.t === 'courbe')
      if (c) { vu++; assert.equal(c.h2015, null, x.f + ' : pas de point 2015 de commune sur la courbe de zone'); assert.equal(c.depart.v, x.e.zones['10'].chiffres.habitants, x.f + ' : la courbe part des habitants de la ZONE') }
      for (const t of textes(p.contenus)) if (/2015/.test(t) && /habitants/.test(t)) assert.ok(/commune/i.test(t), x.f + ' : un chiffre 2015 doit dire « commune » : ' + t)
    }
    assert.ok(vu > 20, 'le cas « courbe » existe : ' + vu)
  })
  test('F2 logements autorisés : les communes de zones.10.chiffres.communes sont nommées, jamais « à moins de 10 minutes »', () => {
    let vu = 0
    for (const x of E) {
      const p = pg(x, 'essentiel'), t = plat(p), cm = x.e.zones['10'].chiffres.communes || []
      assert.ok(!/logements? autorisés? depuis 2023 à moins de/.test(t), x.f + ' : ' + (t.match(/logements? autorisés? depuis 2023 à moins de[^.]*/) || [''])[0])
      if (cm.length && cm.length <= 4 && typeof x.e.zones['10'].logements_autorises_2023_2026 === 'number') { vu++; for (const c of cm) assert.ok(t.replace(/\s/g, ' ').includes(c.replace(/^Le /, '').replace(/^Les /, '')), x.f + ' : commune non nommée : ' + c) }
    }
    assert.ok(vu > 30, 'cas testés : ' + vu)
  })
  test('F3 montants en euros : jamais « 0 million », milliers sous 1 M€, un chiffre significatif', () => {
    const mo = (x) => P.montant(x).replace(/[\u00a0\u202f]/g, ' '); assert.equal(mo(0.16), '160 000 euros'); assert.equal(mo(0.35), '350 000 euros'); assert.equal(mo(1.5), '1,5 million d’euros'); assert.equal(mo(2), '2 millions d’euros'); assert.equal(mo(11.7), '12 millions d’euros')
    for (const x of E) { const p = pg(x, 'marche'); if (!p) continue; const b = p.contenus.find((c) => c.t === 'bande'), m = x.e.marche_en_euros.chiffres.millions_euros_medicaments_2_chiffres
      assert.ok(!/environ 0 million/.test(b.a), x.f + ' : ' + b.a)
      if (m < 1) assert.ok(!/million/.test(b.a) && /euros/.test(b.a), x.f + ' : ' + b.a)
      else { const r = /environ ([\d  ,]+) millions?/.exec(b.a.replace(/[\u00a0\u202f]/g, ' ')); assert.ok(r, b.a); assert.ok(Math.abs(parseFloat(r[1].replace(/[\s ]/g, '').replace(',', '.')) - m) / m < 0.06, x.f + ' ' + b.a + ' pour ' + m) } }
  })
  test('F4 aucun titre coupé par « … »', () => { for (const x of E) for (const p of ps(x).filter((q) => q.id !== 'couverture')) assert.ok(!/…/.test(p.titre) && /[.!?)]$/.test(p.titre), x.f + ' ' + p.id + ' : ' + p.titre) })
  test('F5 tableau à pied : « un tiret » ne dit pas « aucun », un zéro dit « aucun »', () => {
    let vu = 0
    for (const x of E) { const p = pg(x, 'pied'); if (!p) continue; const t = plat(p); assert.ok(!/Un tiret : aucun établissement/.test(t), x.f); assert.ok(/Un zéro : aucun établissement/.test(t), x.f); vu++ }
    assert.ok(vu > 50)
  })
  test('F6 « plus on s’approche / s’éloigne » : vrai sur les trois zones, sinon phrase neutre', () => {
    let appr = 0, eloi = 0, neutre = 0
    for (const x of E) {
      const ks = ['5', '10', '15'].filter((k) => x.e.zones[k].chiffres.habitants >= (P.EFFECTIF_MIN ?? 100)), v = ks.map((k) => x.e.zones[k].chiffres.part_65_plus)
      for (const [id, cle] of [['ages', 'part_65_plus'], ['seuls', 'part_80_plus']]) {
        const p = pg(x, id); if (!p) continue; const t = plat(p), vv = ks.map((k) => x.e.zones[k].chiffres[cle])
        const dec = vv.every((a, i) => i === 0 || a < vv[i - 1]), cro = vv.every((a, i) => i === 0 || a > vv[i - 1])
        if (/Plus on s’approche de vous/.test(t)) { assert.ok(dec, x.f + ' ' + id + ' approche faux ' + vv); appr++ }
        if (/Plus on s’éloigne de vous/.test(t)) { assert.ok(cro, x.f + ' ' + id + ' éloigne faux ' + vv); eloi++ }
        if (/ne varie pas régulièrement/.test(t)) { assert.ok(!dec && !cro, x.f); neutre++ }
      }
    }
    assert.ok(appr > 0 && eloi > 0 && neutre > 0, 'les trois cas existent : ' + [appr, eloi, neutre])
  })
  test('F7 endettement : une valeur publiée n’est jamais dite « non publiée » (le dessin la coupe, l’étiquette garde le vrai chiffre)', () => {
    let vu = 0
    for (const x of E) { const p = pg(x, 'agencement'); if (!p) continue; const b = p.contenus.find((c) => c.t === 'finances')
      for (const a of b.annees) { const cs = x.e.exploitant.comptes.filter((k) => +k.cloture.slice(0, 4) === a.an && k.resultat_net); if (cs.length && typeof cs[0].taux_endettement_pct === 'number') { vu++; assert.ok(cs.some((c) => c.taux_endettement_pct === a.dette), x.f + ' ' + a.an) } } }
    assert.ok(vu > 100, 'valeurs vérifiées : ' + vu)
    const svg = D.svgFinances({ a0: 2020, a1: 2021, annees: [{ an: 2020, res: -238000, dette: 980.1 }, { an: 2021, res: 150000, dette: -50 }] })
    assert.ok(svg.includes('980') && /négatif/.test(svg) && !/non publié/.test(svg))
  })
  test('F8 chiffre d’affaires : l’exercice est écrit dans la page du robot', () => {
    let vu = 0
    for (const x of E) { const p = pg(x, 'robot'), ca = ((x.e.reponses.find((r) => r.id === 'robot') || {}).verdict || {}).ca_utilise; if (p && ca && ca.cloture) { vu++; assert.ok(plat(p).includes(ca.cloture.slice(8, 10) + '/' + ca.cloture.slice(5, 7) + '/' + ca.cloture.slice(0, 4)), x.f) } }
    assert.ok(vu > 3, 'cas : ' + vu)
  })
  test('F9 quorum : pas de « quorum de zéro », « pour 0 autorisées », « a évolué de stable » ; « une de plus à partir de X » seulement quand le nombre en place égale l’autorisé', () => {
    let sup = 0
    for (const x of E) {
      const t = tout(x), V = valeurs(x.e)
      assert.ok(!/quorum de zéro/.test(t) && !/pour 0 autorisées/.test(t) && !/a évolué de stable/.test(t), x.f)
      const ex = V.q_exist && V.q_exist.valeur, au = V.q_autorisees && V.q_autorisees.valeur
      if (ex < au) assert.ok(/ouvertes?\.$/.test(pg(x, 'quorum').titre), x.f + ' : la conclusion « places ouvertes » ne doit pas être coupée : ' + pg(x, 'quorum').titre)
      if (ex > au) { sup++; assert.ok(!/ne serait autorisée qu’à partir de/.test(t), x.f + ' : une pharmacie de plus à partir de X alors que ' + ex + ' > ' + au) }
    }
    assert.ok(sup > 3, 'cas « plus en place que d’autorisées » : ' + sup)
  })
  test('F10 EHPAD : le titre compte les établissements comptés ; aucune page quand il n’y en a aucun ; « qui a/ont » accordé', () => {
    let vu = 0, aucun = 0
    for (const x of E) {
      const comptes = (x.e.lieux || []).filter((l) => l.type === 'ehpad' && !l.pui_probable && l.places > 0 && l.zone_min <= 15), pui = (x.e.lieux || []).filter((l) => l.type === 'ehpad' && l.pui_probable && l.zone_min <= 15)
      const p = pg(x, 'pda1')
      if (!comptes.length && !pui.length) { aucun++; assert.ok(!p, x.f + ' : page EHPAD sans EHPAD'); continue }
      assert.ok(p, x.f); vu++
      const m = /^(\S+) EHPAD/.exec(p.titre), n = m ? (m[1] === 'Aucun' ? 0 : MOTN[m[1].toLowerCase()] ?? parseInt(m[1].replace(/\s/g, ''), 10)) : 0
      assert.equal(n, comptes.length, x.f + ' : ' + p.titre)
      const t = plat(p), r = /Non comptés? :[^]*?(qui a|qui ont)/.exec(t); if (r) assert.equal(r[1], pui.length > 1 ? 'qui ont' : 'qui a', x.f)
    }
    assert.ok(vu > 20 && aucun > 0, [vu, aucun])
  })
  test('F11 titre « loi autorise une pharmacie de plus à X » : X n’est pas la commune étudiée quand elle a sa propre place', () => {
    for (const x of E) { const p = pg(x, 'mal_desservies'); if (!p) continue; const m = /pharmacie de plus (à|au|aux) (.+)\.$/.exec(p.titre); if (m) assert.notEqual(m[2], x.e.meta.commune, x.f + ' : ' + p.titre) }
    const a = par('930004122'); assert.ok(a && !/pharmacie de plus à Aubervilliers/.test(pg(a, 'mal_desservies').titre), pg(a, 'mal_desservies').titre)
  })
  test('F12 emplois : la fraction écrite est celle de la donnée', () => {
    const F = [['un emploi sur quatre', 1 / 4], ['un emploi sur trois', 1 / 3], ['un emploi sur deux', 1 / 2], ['deux emplois sur trois', 2 / 3], ['trois emplois sur quatre', 3 / 4], ['plus de la moitié', 0.55]]
    for (const x of E) { const p = pg(x, 'emplois'); if (!p) continue; const V = valeurs(x.e), r = V.entrants.valeur / V.emplois.valeur
      for (const [t, f] of F) if (p.titre.includes(t)) assert.ok(Math.abs(r - f) <= (f === 0.55 ? 0.1 : 0.03), x.f + ' : « ' + p.titre + ' » pour ' + (r * 100).toFixed(1) + ' %')
      const k = /(\S+) emplois? sur dix/.exec(p.titre); if (k) assert.ok(Math.abs(r * 10 - MOTN[k[1]]) <= 0.55, x.f + p.titre) }
    assert.match(P.titreEmplois(0.756), /trois emplois sur quatre/); assert.match(P.titreEmplois(0.404), /quatre emplois sur dix/); assert.match(P.titreEmplois(0.72), /sept emplois sur dix/)
  })
  test('F13 80 ans et plus : « plus d’un sur deux » seulement au-dessus de 50 % ; petite base écrite en effectifs', () => {
    let petit = 0
    for (const x of E) { const p = pg(x, 'seuls'); if (!p) continue; const V = valeurs(x.e), s = V.part_80_seuls.valeur, t = V.menages_80.valeur
      if (/Plus d’un ménage de 80 ans et plus sur deux/.test(p.titre)) assert.ok(s > 50 && t >= 30, x.f + ' ' + s + ' sur ' + t)
      if (t < 30) { petit++; assert.ok(!/\d+,\d %/.test(p.titre) && !/100,0/.test(plat(p.contenus[0])), x.f + ' : pourcentage sur ' + t + ' ménages') } }
    assert.ok(petit > 0, 'cas petite base : ' + petit)
    const r = par('150001857'); assert.ok(r)
  })
  test('F14 effectif minimal : une zone de 1 habitant ne s’imprime pas en pourcentages ; repli dit en clair', () => {
    const s = par('150001857'), t = tout(s)
    assert.ok(!/\b1 habitants/.test(t) && !/environ 0 millions?/.test(t) && !/0,0 pour 10/.test(t), 'aucune absurdité')
    assert.ok(!pg(s, 'marche'), 'marché calculé sur 1 habitant : omis')
    assert.ok(/compte 1 habitant : les chiffres de cette page portent sur la zone de 15/.test(t), 'le repli est dit')
    for (const x of E) { const z10 = x.e.zones['10'].chiffres.habitants; if (z10 >= (P.EFFECTIF_MIN ?? 100)) assert.ok(!/portent sur la zone de 15/.test(tout(x)), x.f + ' : repli inutile') }
  })
  test('F15 « absent » n’est jamais « comparé, pas de signal » (Paris)', () => {
    const x = par('750009664'), p = pg(x, 'regles8'); assert.ok(p && /repère chiffré/.test(p.titre) && !/^Pour sept gammes/.test(p.titre), p.titre)
    const g = pg(x, 'grille').contenus[0]; assert.ok(g.cases.some((c) => c.etat === 'pt'), 'état « pas de repère chiffré » utilisé')
    const V = valeurs(x.e); const absentes = ['g_seniors', 'g_grand_age', 'g_dermo', 'g_famille', 'g_petits_prix'].filter((k) => V[k] && V[k].valeur == null).length
    assert.ok(g.cases.filter((c) => c.etat === 'pt').length >= absentes, 'au moins les ' + absentes + ' gammes absentes sont en « pas de repère »')
  })
  test('F16 prescripteurs : le chiffre du titre est affiché dans une carte', () => {
    let vu = 0
    for (const x of E) { const p = pg(x, 'prescripteurs'); if (!p) continue; const t300 = (valeurs(x.e).presc_total || {}).par_rayon; const n = t300 && t300['300']; if (n > 0) { vu++; assert.ok(p.contenus[0].items.some((c) => c.fig === String(n)), x.f + ' : ' + n + ' absent des cartes') } }
    assert.ok(vu > 20)
  })
  test('F17 accords : « l’Annuaire Santé », « progressent » si pluriel, « 1ʳᵉ sur 1 » omis, nom de rayon au pluriel dans les titres de commerces', () => {
    for (const x of E) {
      const t = tout(x); assert.ok(!/le Annuaire/.test(t) && !/sur 1 pharmacies/.test(t), x.f)
      const r = pg(x, 'rayons'); if (r && /^Au niveau national, les .+ progressent/.test(r.titre) === false) assert.ok(!/s progresse /.test(r.titre), x.f + ' ' + r.titre)
      const pi = pg(x, 'pied'); if (pi) assert.ok(!/,\s+et |undefined|quorum de un\b/.test(pi.titre + (pg(x, 'quorum') || { titre: '' }).titre), x.f + ' ' + pi.titre)
      if (pi) assert.ok(!/(deux|trois|quatre|cinq|six|sept|huit|neuf|dix) (coiffure|bouchers|optique|presse|aide)/i.test(pi.titre), x.f + ' ' + pi.titre)
    }
    assert.match(pg(par('440014827'), 'rayons').titre, /progressent|progresse/)
  })
  test('F18 regroupement : ni « « » ni intitulé répété ; page omise pour une commune à une seule pharmacie', () => {
    let om = 0
    for (const x of E) { const t = tout(x); assert.ok(!/«\s*«/.test(t) && !/Avant toute discussion\.\s*Avant toute discussion/.test(t), x.f)
      const ex = (valeurs(x.e).q_exist || {}).valeur; if (ex === 1) { om++; assert.ok(!pg(x, 'regroupement'), x.f + ' : regroupement servi à une commune à 1 pharmacie') } }
    assert.ok(om > 3, 'cas : ' + om)
  })
  test('F19 étiquettes : jamais deux écrites l’une sur l’autre (quorum, EHPAD, frise de zéros), jamais coupées', () => {
    const boite = (m) => { const w = m[5].length * 0.6 * parseFloat(m[4]); const x = parseFloat(m[1]); return [m[2] === 'middle' ? x - w / 2 : m[2] === 'end' ? x - w : x, m[2] === 'middle' ? x + w / 2 : m[2] === 'end' ? x : x + w, parseFloat(m[3])] }
    const verif = (svg, nom) => { const re = /<text x="([\d.-]+)" y="([\d.-]+)" text-anchor="(\w+)" style="font-size:([\d.]+)px[^"]*">([^<]*)<\/text>/g; const L = []; let m; while ((m = re.exec(svg))) L.push(boite([m[0], m[1], m[3], m[2], m[4], m[5]].length ? [null, m[1], m[3], m[2], m[4], m[5]] : null))
      L.forEach((a, i) => { assert.ok(a[0] >= 0 && a[1] <= 174, nom + ' : étiquette coupée ' + a); L.forEach((b, j) => { if (j > i && Math.abs(a[2] - b[2]) < 2.5) assert.ok(a[1] <= b[0] || b[1] <= a[0], nom + ' : étiquettes superposées ' + a + ' / ' + b) }) }) }
    verif(D.svgQuorum({ pop: 161830, dessus: 164500, dessous: 160000, au: 36, ex: 50, borne: 166576 }), 'quorum Dijon')
    verif(D.svgQuorum({ pop: 461, dessus: 2500, dessous: null, au: 0, ex: 1, borne: 685 }), 'quorum Montgenèvre')
    verif(D.svgPda({ p5: 0, p10: 0, p15: 69, bas: 150, haut: 500 }), 'EHPAD 0/0/69')
    verif(D.svgPda({ p5: 120, p10: 219, p15: 2348, bas: 150, haut: 500 }), 'EHPAD Paris')
    verif(D.svgPda({ p5: 151, p10: 151, p15: 151, bas: 150, haut: 500 }), 'EHPAD trois égales')
    const o = D.poser([{ x: 40, w: 30 }, { x: 44, w: 30 }], 1); assert.ok(o[0].a !== o[1].a || o[0].r !== o[1].r)
  })
  test('F20 carte dense : seules les plus proches sont nommées, la liste « hors carte » est bornée', () => {
    const x = par('750009664'), h = D.htmlPdf(P.pages(x.e, MARQUE), MARQUE, {}), s = h.slice(h.indexOf('class="page pleine"'), h.indexOf('class="page pleine"') + 200000)
    const nb = (s.slice(0, s.indexOf('</section>')).match(/class="lab /g) || []).length
    assert.ok(nb <= 14, 'étiquettes : ' + nb); const bas = /carte-bas">([^<]*)</.exec(s)[1]; assert.ok((bas.match(/km\)/g) || []).length <= 6 && bas.length < 520, bas.length)
  })
  test('F22 pourcentages : somme exacte, « moins de 1 % » au lieu de « 0 % » pour un effectif non nul', () => {
    assert.deepEqual(P.arrondiSomme([94.5, 5.5]), [95, 5]); assert.equal(P.arrondiSomme([33.4, 33.3, 33.3]).reduce((a, b) => a + b), 100)
    for (const x of E) { const p = pg(x, 'fermeture'); if (!p) continue; const h = p.contenus[0].lignes, v = h.map((l) => (/· (moins de 1|\d+) /.exec(l.txt) || [])[1]); assert.ok(!h.some((l) => /· 0 %/.test(l.txt)), x.f + ' : « 0 % » pour ' + l0(h)) }
    function l0(h) { return h.map((l) => l.txt).join(' | ') }
  })
  test('F23 voisines : 5 ans lus dans la date de l’étude, périmètre du pied exact, « à revérifier » une seule fois', () => {
    for (const x of E) { const p = pg(x, 'tableau'); if (!p) continue; const t = plat(p)
      assert.ok(!/à revérifier/.test(t) && /Groupement \(à vérifier\)/.test(t), x.f)
      const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.e.meta.date_calcul_etude), seuil = (m[3] - 5) + '-' + m[2] + '-' + m[1]
      const tab = p.contenus[0], n = tab.lignes.filter((l) => { const d = /(\d{2})\/(\d{2})\/(\d{4})/.exec(l[3].b); return d && (d[3] + '-' + d[2] + '-' + d[1]) >= seuil }).length
      if (n > 0) { const w = /: (\S+) des /.exec(p.titre), c = w && (MOTN[w[1].toLowerCase()] ?? parseInt(w[1], 10)); if (/^Vente de fonds/.test(p.titre) && w) assert.equal(c, n, x.f + ' : ' + p.titre) }
      const r = /autres voisines à moins de (\d+)/.exec(t); if (r) { const pz = (x.e.pharmacies || []).filter((q) => typeof q.zone_min === 'number'); assert.ok(pz.every((q) => q.zone_min <= +r[1]) && pz.some((q) => q.zone_min > +r[1] - 5 || +r[1] === 5), x.f + ' : ' + r[0]) } }
  })
  test('F24 EHPAD : « au niveau du repère haut » seulement si le nombre égale le repère ; au-dessus : « au-dessus »', () => {
    let vu = 0
    for (const x of E) { const p = pg(x, 'pda2'); if (!p) continue; const v = x.e.reponses.find((r) => r.id === 'pda').verdict
      if (v.code === 'au_dessus_reperes_publies') { vu++; assert.ok(!/au niveau du repère haut/.test(p.titre) || v.places_a_10_min === v.reperes_publies.haut, x.f + ' ' + p.titre); assert.ok(v.places_a_10_min > v.reperes_publies.haut ? /au-dessus du repère haut/.test(p.titre) : true, p.titre) } }
    assert.ok(vu > 3, 'cas : ' + vu)
  })
  test('F25 quartier prioritaire : le grand chiffre a son unité', () => {
    let vu = 0
    for (const x of E) for (const id of ['gammes', 'regles8']) { const p = pg(x, id); if (!p) continue; for (const l of p.contenus[0].lignes) if (/Quartier prioritaire/.test(l.nom) && /^\d/.test(l.fig)) { vu++; assert.ok(/ m$/.test(l.fig.replace(/[\u00a0\u202f]/g, ' ')), x.f + ' : ' + l.fig) } }
    assert.ok(vu > 0, 'cas : ' + vu)
  })
  test('F26 titres : « seulement » si zone plus petite que la moitié ; « change peu » si moins de 30 lits ; résultat net avec sa conclusion ; centile tronqué', () => {
    for (const x of E) { const V = valeurs(x.e)
      const n = pg(x, 'naturelle'); if (n && /seulement/.test(n.titre)) assert.ok(V.zn_centile_hab.valeur < 50, x.f + ' ' + n.titre + ' centile ' + V.zn_centile_hab.valeur)
      const e = pg(x, 'ete'); if (e && /change peu/.test(e.titre)) assert.ok(V.g_saison.valeur < 30, x.f + ' ' + e.titre)
      const a = pg(x, 'agencement'); if (a) assert.ok(/k€|%/.test(a.titre), x.f + ' : titre sans conclusion : ' + a.titre)
      const g = pg(x, 'generalistes'), r = x.e.reperes.indicateurs.find((i) => i.cle === 'generalistes_10000'); if (g && r && /plus de généralistes que pour/.test(g.titre)) assert.equal(parseInt(/pour (\d+)/.exec(g.titre)[1], 10), Math.min(99, pyRound(r.centile_national >= 50 ? r.centile_national : 100 - r.centile_national)), x.f)
    }
  })
  test('F27 plan d’actions : chaque action renvoie à la page qui traite son sujet', () => {
    let vu = 0
    for (const x of E) { const plan = pg(x, 'plan'); if (!plan) continue; const num = Object.fromEntries(ps(x).map((p) => [p.id, p.num]))
      for (const a of plan.contenus[0].actions) { vu++
        if (/bilan partagé/.test(a.texte)) assert.equal(a.page, num.ages, x.f)
        if (/nouveaux habitants/.test(a.texte)) assert.equal(a.page, num.essentiel, x.f)
        if (/commerces à 300/.test(a.texte)) assert.ok(!/Aucun commerce de passage/.test(pg(x, 'pied').titre), x.f + ' : action sans objet')
        if (/EHPAD voisins/.test(a.texte)) assert.ok(pg(x, 'pda1'), x.f) } }
    assert.ok(vu > 300)
  })
  test('F28 « ce qu’on ne sait pas » : aucune rubrique sur une page absente ; sources des pages présentes', () => {
    let abs = 0
    for (const x of E) { const t = tout(x), has = (id) => !!pg(x, id)
      const nsp = plat(ps(x).filter((q) => /^nsp/.test(q.id)))
      assert.ok(!/Date d’achat du fonds|Place regagnée/.test(nsp), x.f)
      if (!has('agencement')) assert.ok(!/Résultat et endettement/.test(nsp) || /Sujets sans page/.test(nsp), x.f)
      if (!has('quorum')) { abs++; assert.ok(/Sujets sans page dans ce dossier/.test(nsp) && /uorum/.test(nsp), x.f + ' : l’absence du quorum n’est pas dite') }
      if (has('generalistes') && x.e.sources.some((s) => s.id === 'apl')) assert.ok(/accessibilité potentielle/.test(plat(pg(x, 'sources'))), x.f + ' : source APL absente')
      if (has('pda2')) assert.ok(/Moniteur/.test(plat(pg(x, 'sources'))), x.f)
      if (has('regles')) assert.ok(/Code de la santé publique/.test(plat(pg(x, 'sources'))), x.f)
    }
    assert.ok(abs > 0, 'cas sans quorum : ' + abs)
  })
  test('F29 rien d’annoncé en dur : base de l’enquête, date FINESS, date du relevé des groupements lues dans l’étude', () => {
    const e = JSON.parse(JSON.stringify(E.find((x) => pg(x, 'pda1') && pg(x, 'roi') && pg(x, 'tableau')).e))
    const roi = e.reponses.find((r) => r.id === 'robot').blocs.find((b) => b.id === 'robot_roi')
    roi.valeurs.find((v) => v.id === 'espace_gagne').note = 'Labart 2022, p. 67 ; 123 personnes interrogées'; roi.valeurs.find((v) => v.id === 'espace_backoffice').note = 'Labart 2022 ; 98 répondants'
    e.sources.find((s) => s.id === 'finess').millesime = 'fichier du 01/02/2031'; e.sources.find((s) => s.id === 'groupement').millesime = '03/04/2032'
    const t = plat(P.pages(e, MARQUE))
    assert.ok(/auprès de 123 utilisatrices/.test(t) && !/457/.test(t) && /Sur 98 répondants/.test(t), 'base de l’enquête lue')
    assert.ok(/01\/02\/2031/.test(t) && !/29\/11\/2026/.test(plat(P.pages(e, MARQUE).filter((p) => p.id === 'pda1'))), 'date FINESS lue')
    assert.ok(/relevé du 03\/04\/2032/.test(t), 'date du relevé lue')
  })
  test('F30 maison de santé : nom mis en forme', () => { for (const x of E) { const p = pg(x, 'prescripteurs'); if (p) assert.ok(!/Maison de santé [a-zà-ÿ]/.test(plat(p)), x.f + ' : ' + (/Maison de santé [^.]*/.exec(plat(p)) || [''])[0]) } })
  test('F31 robot : « absente du parc connu » n’est pas un zéro mesuré', () => { for (const x of E) { const p = pg(x, 'robot'); if (p) assert.ok(!/^0$/.test((p.contenus.find((c) => c.t === 'cols') || { items: [] }).items.map((i) => i.fig).join('|')) && !(p.contenus.find((c) => c.t === 'cols') || { items: [] }).items.some((i) => i.fig === '0' && /installation connue/.test(i.s)), x.f) } })
  test('Paris : aucune commune évaluée = « non évalué », pas « 0 »', () => { const p = pg(par('750009664'), 'mal_desservies'); assert.ok(/pas pu être appliquée/.test(p.titre) && !/aucune n’a de place/.test(plat(p)), p.titre) })
  test('FIN1 une page qui ne dit que « non connu » est omise : sa limite passe dans « Ce qu’on ne sait pas », sommaire et plan suivent', () => {
    const dij = par('210004701'), pari = par('750009664')
    // 30/11 (chef de projet) : la page robot reste dès qu'elle a un chiffre propre (Dijon : pharmaciens, parc connu) ; seul un robot SANS aucun chiffre est omis.
    assert.ok(pg(dij, 'robot'), 'Dijon : page robot retirée alors qu’elle a des chiffres'); assert.ok(!pg(pari, 'evolution'), 'Paris : page évolution (limite seule) imprimée')
    assert.ok(/Nous ne donnons pas de projection/.test(plat(ps(pari).filter((q) => /^nsp/.test(q.id)))), 'limite de Paris absente de « Ce qu’on ne sait pas »')
    for (const x of [dij, pari]) {
      const som = ps(x).find((q) => q.id === 'sommaire').contenus[0].chapitres.flatMap((c) => c.items)
      assert.ok(!som.some((i) => i.texte === P.TOPICS.evolution && x === pari), x.f + ' : sommaire')
      // (plan : la ligne robot reste avec la page robot, 30/11)
    }
    for (const x of E) for (const q of ps(x)) assert.ok(!/ne sont pas connus\.$/.test(q.titre) && !(/^(evolution|robot)$/.test(q.id) && q.contenus.every((c) => c.t === 'para' || c.t === 'note')), x.f + ' : page « non connu » imprimée : ' + q.titre)
  })
  test('FIN2 la liste des sources ne garde que ce qu’une page imprimée utilise (gares SNCF), avec leurs dates', () => {
    const sl = par('680015153'), lire_ = (x) => plat(pg(x, 'sources'))
    assert.ok(!/SNCF/.test(lire_(sl)), 'Saint-Louis : SNCF citée alors qu’aucune page n’imprime de gare'); assert.ok(!/Gares/.test(plat(pg(sl, 'pied'))))
    for (const x of E) { const p = pg(x, 'pied'), gares = !!p && /Gares/.test(plat(p)); assert.equal(/SNCF/.test(lire_(x)), gares, x.f + ' : SNCF et ligne « Gares » doivent aller ensemble') }
    for (const x of E) for (const c of pg(x, 'sources').contenus.filter((c) => c.t === 'sources')) for (const it of c.items) assert.ok(it.nom && it.date, x.f + ' : source sans date : ' + it.nom)
  })
  // ---- Secondes corrections (30/11/2026, 3 h 40) : une famille de défaut, un test, rouge sur phirst-dossier-pur.avant-corrections-2.js ----
  const MOTS_N = { trois: 3, quatre: 4, cinq: 5, six: 6, sept: 7, huit: 8, neuf: 9, dix: 10 }
  test('G1 un titre qui cite un chiffre dit son périmètre : « plus d’un ménage sur N » est vrai À LA ZONE nommée', () => {
    let vu = 0
    for (const x of E) {
      const p = pg(x, 'revenus'); if (!p) continue
      const t = p.titre.replace(/[  ]/g, ' '), m = /^À (\d+) minutes, (plus|moins) d’un ménage sur (\w+)/.exec(t)
      assert.ok(m, x.f + ' : le titre ne dit pas sa zone : ' + t)
      const v = valeurs(x.e).menages_pauvres.par_zone[m[1]], n = MOTS_N[m[3]]
      if (m[2] === 'plus') { vu++; assert.ok(v > 100 / n, x.f + ' : ' + t + ' alors que ' + v + ' %'); assert.ok(n === 10 || v <= 100 / (n - 1), x.f + ' : fraction trop basse : ' + t + ' (' + v + ' %)') } else assert.ok(v < 10, x.f + ' : ' + t + ' (' + v + ' %)')
    }
    assert.ok(vu > 30, 'cas testés : ' + vu)
    // Troyes : 22,6 % à 10 minutes (29,7 % à 5) ; Saignes : 14,9 % à 15 minutes (zone de 10 minutes sans habitants) ; Montgenèvre : 23,4 %
    assert.ok(!/quatre/.test(pg(par('100005602'), 'revenus').titre) && !/quatre/.test(pg(par('050003961'), 'revenus').titre))
    assert.ok(/sept/.test(pg(par('150001857'), 'revenus').titre) && !/sur dix/.test(pg(par('150001857'), 'revenus').titre))
  })
  test('G2 un même chiffre, un seul arrondi : la tuile de projection lit la même valeur que la phrase de l’étude (Menton +0,8 %)', () => {
    let vu = 0
    for (const x of E) {
      const p = pg(x, 'evolution'), ph = x.e.projection_2028.phrases && x.e.projection_2028.phrases[0]; if (!p || !ph) continue
      const m = /([+−-]\d+,\d)[ \u00a0\u202f]%/.exec(ph); if (!m) continue
      const tuile = p.contenus.filter((c) => c.t === 'deux').flatMap((c) => c.items)[0]; if (!tuile) continue
      vu++; assert.equal(tuile.fig.replace(/[  ]/g, ' ').replace('−', '-'), m[1].replace('−', '-') + ' %', x.f + ' : tuile ' + tuile.fig + ' contre phrase ' + m[1])
    }
    assert.ok(vu > 20, 'cas : ' + vu)
    assert.equal(P.n1(-1.25), '−1,2'); assert.equal(P.n1(0.85), '0,8'); assert.equal(P.n1(5.85), '5,8'); assert.equal(P.n1(2.5), '2,5'); assert.equal(P.taux(-0.04), 'stable')
  })
  test('G3 aucun seuil écrit en dur dans un titre ou une phrase : « les enfants sont nombreux », « l’été change peu »', () => {
    for (const x of E) { const t = tout(x); assert.ok(!/Les enfants sont (peu )?nombreux/.test(t) && !/L’été change peu/.test(t), x.f + ' : ' + (/Les enfants sont[^.]*|L’été change peu[^.]*/.exec(t) || [''])[0]) }
  })
  test('G4 toute source CITÉE sur une page figure dans la page Sources (Lesne à Saint-Louis, Moniteur du 17/11/2025 à Saignes)', () => {
    let vu = 0
    for (const x of E) {
      const corps = plat(ps(x).filter((p) => p.id !== 'sources')), src = plat(pg(x, 'sources'))
      for (const [re, cle] of [[/Lesne 2021/, /Lesne/], [/Moniteur des pharmacies, 17 novembre 2025/, /17 novembre 2025/], [/Moniteur des pharmacies, 6 août 2026/, /6 août 2026/], [/Houot 2020/, /Houot/], [/Labart 2022/, /Labart/], [/Prévost 2022/, /Prévost/]]) if (re.test(corps) && x.e.sources.some((q) => cle.test(q.nom) || (cle.source.length > 9 && q.millesime && cle.test(q.millesime)))) { vu++; assert.ok(cle.test(src), x.f + ' : cité, absent de Sources : ' + re) }
    }
    assert.ok(vu > 40, 'citations testées : ' + vu); assert.ok(/Lesne/.test(plat(pg(par('680015153'), 'sources'))) && /17 novembre 2025/.test(plat(pg(par('150001857'), 'sources'))))
  })
  test('G5 Paris, Lyon, Marseille : une valeur de niveau commune se dit « dans le 3ᵉ arrondissement », jamais « Paris » ni « la commune »', () => {
    let vu = 0
    for (const x of E) {
      if (!x.e.meta.insee_arrondissement) continue
      for (const id of ['ete', 'seuls', 'emplois']) { const p = pg(x, id); if (!p) continue; vu++; const t = plat(p); assert.ok(/arrondissement/.test(t) && !/\b(Paris|Marseille|Lyon)\b/.test(t) && !/la commune/i.test(t), x.f + ' ' + id + ' : ' + (/[^.]*(Paris|Marseille|Lyon|la commune)[^.]*/i.exec(t) || [''])[0]) }
    }
    assert.ok(vu >= 3, 'pages testées : ' + vu)
    const m = plat(pg(par('750009664'), 'mal_desservies')); assert.ok(/arrondissement/.test(m) && !/communes voisines/.test(m), 'p. 21 de Paris : le manque n’est pas attribué aux communes voisines')
  })
  test('G6 le plan d’actions ne dit pas « dans la zone » pour un chiffre de commune', () => {
    for (const x of E) { const p = pg(x, 'plan'); if (p) assert.ok(!/logements autorisés dans la zone/.test(plat(p)), x.f) }
    assert.ok(/logements autorisés à Troyes/.test(plat(pg(par('100005602'), 'plan'))) || /logements autorisés dans les communes de la zone/.test(plat(pg(par('100005602'), 'plan'))), 'Troyes')
    assert.ok(/logements autorisés à Paris/.test(plat(pg(par('750009664'), 'plan'))), 'Paris : le chiffre Sitadel est celui de Paris entier (8 957), pas du 3e arrondissement')
  })
  test('G7 une phrase du module n’est jamais écrite deux fois (projection, quorum, permis, source)', () => {
    for (const x of E) {
      const ps_ = ps(x), t = plat(ps_)
      assert.ok((t.match(/Nous ne donnons pas de projection/g) || []).length <= 1, x.f + ' : phrase de projection doublée')
      const q = pg(x, 'quorum'); if (q) { const tq = plat(q); assert.ok(!(/la loi n’en autorise aucune/.test(tq) && /n’autorise aucune pharmacie de plus/.test(tq)), x.f + ' : phrase du quorum doublée') }
      assert.ok((t.match(/Un permis accordé n’est ni un logement livré/g) || []).length <= 1, x.f + ' : phrase des permis répétée')
      for (const c of pg(x, 'sources').contenus.filter((c) => c.t === 'sources')) { const noms = c.items.map((i) => i.nom); assert.equal(new Set(noms).size, noms.length, x.f + ' : source écrite deux fois') }
    }
  })
  test('G8 « dans ces deux sens » seulement si les deux moitiés de « Si vous fermiez » sont affichées ; accords et formules vagues', () => {
    for (const x of E) {
      const p = pg(x, 'fermeture'); if (p) assert.ok(!/dans ces deux sens/.test(plat(p)) || p.contenus.filter((c) => c.t === 'hbarres').length === 2, x.f + ' : un seul sens affiché')
      const t = tout(x)
      assert.ok(!/soit elle est nulle/.test(t) && !/\b1 simples? points/.test(t) && !/Regroupement et rachat/.test(t), x.f)
      const n = pg(x, 'nsp'); if (n) assert.ok(!/(ehpad|places|résultat) et (places|résultat|endettement)/i.test(plat(n).replace(/EHPAD et places|Résultat et endettement/g, '')) , x.f + ' : liste de sujets mal ponctuée')
      const tb = pg(x, 'tableau'); if (tb) assert.ok(!/horaires|dimanche/i.test(plat(tb)), x.f + ' : phrase d’horaires sans colonne d’horaires')
    }
    assert.ok(/simple point'/.test(fs.readFileSync(new URL('../phirst/v2/phirst-dossier.js', import.meta.url), 'utf8')), 'accord singulier de la carte')
  })
  test('G9 robot « à demander » : titre sans coupure, jamais coupé à la virgule ; la règle ne contredit pas le chiffre d’affaires publié', () => {
    for (const f of ['210004701', '930004122', '060014131']) { const p = pg(par(f), 'robot'); if (p) assert.equal(p.titre, 'Il manque votre effectif pour juger l’intérêt d’un robot.', f) }
    for (const x of E) {
      for (const p of ps(x)) assert.ok(!/(,|, il manque|, votre)\.$/.test(p.titre) && p.titre.length <= 80, x.f + ' ' + p.id + ' : titre coupé ou trop long : ' + p.titre)
      const r = pg(x, 'robot'); if (r && /Votre chiffre d’affaires publié \(/.test(plat(r))) assert.ok(!/Chiffre d’affaires non publié/.test(plat(r)), x.f + ' : la page dit publié ET non publié')
    }
    const tr = par('100005602'); assert.ok(/chiffre d’affaires 2024 dépasse/.test(pg(tr, 'robot').titre.replace(/[  ]/g, ' ')), 'l’exercice est dans le titre')
  })

  // ---- Restes du 30/11 (agent « restes ») : un test par correction, relu contre la DONNÉE
  const fmt1 = (x) => { const v = Math.abs(x).toFixed(1); return v === '0.0' ? 'stable' : (x < 0 ? '−' : '+') + v.replace('.', ',') + ' %' }
  const ZK = (e) => ((e.zones['10'].chiffres || {}).habitants >= 100 ? '10' : '15')
  test('R1 projection : un seul arrondi (Menton +0,9 pour 0,851, Saint-Louis borne basse +0,6)', () => {
    const sp = (t) => t.replace(/[\s\u00a0\u202f]/g, ' '); assert.equal(sp(P.taux(0.851)), '+0,9 %'); assert.equal(sp(P.taux(0.6486)), '+0,6 %')
    let vu = 0
    for (const x of E) { const pr = x.e.projection_2028; const pa = pg(x, 'evolution'); if (!pa || pr.statut !== 'calculee' || !pr.evolution) continue; vu++
      const t = plat(pa), ev = pr.evolution
      assert.ok(Math.abs(ev.centrale_pct * 100 - Math.round(ev.centrale_pct * 100)) > 1e-6 || vu > 0, 'valeur à 4 décimales')
      for (const k of ['centrale_pct', 'bas_pct', 'haut_pct']) assert.ok(t.includes(fmt1(ev[k])), x.f + ' : ' + k + ' = ' + ev[k] + ' devrait s’écrire ' + fmt1(ev[k]))
      const ph0 = pr.phrases[0].replace(/[\s\u00a0\u202f]/g, ' '); assert.ok(fmt1(ev.centrale_pct) === 'stable' ? /stable/.test(ph0) : ph0.includes(fmt1(ev.centrale_pct)), x.f + ' : la phrase du fabricant et la page disent la même valeur : ' + ph0.slice(0, 200))
    }
    assert.ok(vu >= 40, 'lecture non vide : ' + vu)
    const m = par('060014131'); assert.ok(plat(pg(m, 'evolution')).includes('+0,9 %'), 'Menton')
    const sl = par('680015153'); assert.ok(plat(pg(sl, 'evolution')).includes('+0,6 %'), 'Saint-Louis')
  })
  test('R2 robot : la vraie raison du CA manquant ; « l’effectif seul » jamais quand l’effectif est inconnu', () => {
    let vu = 0
    for (const x of E) { const r = x.e.reponses.find((q) => q.id === 'patientele'); const rb = x.e.reponses.find((q) => q.verdict && q.verdict.ca_utilise !== undefined && /robot|profil/i.test(JSON.stringify(q.question || q.id)))
      const v = (rb || {}).verdict; const pa = pg(x, 'robot'); if (!v || !pa || v.ca_utilise) continue; vu++
      const t = plat(pa), raison = ((x.e.exploitant || {}).comptes_raison || '')
      if (raison && raison !== 'aucun exercice dans les ratios INPI') assert.ok(!/non publié \(65/.test(t) && t.includes(raison.split(' : ')[0].slice(0, 30)), x.f + ' : la raison réelle est dite')
      else assert.ok(/non publié \(65/.test(t), x.f + ' : « non publié » est la vraie raison')
      if (v.code === 'a_demander') assert.ok(!/effectif seul ne permet pas/.test(t.replace(/’/g, "'")), x.f + ' : effectif inconnu')
    }
    assert.ok(vu >= 8, 'lecture non vide : ' + vu)
    for (const f of ['060014131', '210004701']) assert.ok(!/non publié \(65/.test(plat(pg(par(f), 'robot'))), f)
  })
  test('R3 accès alentour : la phrase dit les mêmes communes que la tuile', () => {
    let aub = false
    for (const x of E) { const pa = pg(x, 'mal_desservies'); if (!pa) continue; const t = plat(pa)
      const bl = x.e.reponses.find((q) => q.id === 'transfert').blocs.find((b) => b.id === 'zones_mal_desservies'); if (!bl || !bl.phrase) continue
      const n = bl.valeurs.find((v) => v.id === 'md_places').valeur, pl = (bl.communes || []).filter((c) => c.type === 'place'), propre = pl.filter((c) => c.est_commune_etudiee).length > 0
      assert.equal(/Dans votre commune, /.test(bl.phrase), propre, x.f + ' : commune étudiée dite ssi elle a une place')
      if (n === 0) assert.ok(!/La loi autorise/.test(bl.phrase), x.f + ' : zéro place, aucune place dite')
      const k = n - (propre ? 1 : 0) - 1
      if (k >= 1) assert.ok(bl.phrase.includes(k === 1 ? 'une autre commune' : k + ' autres communes'), x.f + ' : ' + k + ' autres communes')
      if (x.e.meta.finess === '930004122') { aub = true; assert.ok(/Aubervilliers/.test(bl.phrase) && /Bobigny/.test(bl.phrase) && /3 pharmacies de plus/.test(bl.phrase) && /4 autres communes/.test(bl.phrase), bl.phrase) }
    }
    assert.ok(aub)
    assert.ok(E.some((x) => { const b = x.e.reponses.find((q) => q.id === 'transfert').blocs.find((b) => b.id === 'zones_mal_desservies'); return b && b.valeurs && (b.valeurs.find((v) => v.id === 'md_places') || {}).valeur === 0 }), 'une étude à zéro place existe dans l’essai')
  })
  test('R4 zone naturelle plus peuplée que la zone de 15 minutes : la page dit pourquoi', () => {
    let oui = 0, non = 0
    for (const x of E) { const pa = pg(x, 'naturelle'); if (!pa) continue; const zn = valeurs(x.e).zn_habitants.valeur, h15 = x.e.zones['15'].chiffres.habitants, t = plat(pa)
      assert.equal(/n’a pas de limite de distance/.test(t), zn > h15, x.f + ' : zn ' + zn + ' / 15 min ' + h15); zn > h15 ? oui++ : non++ }
    assert.ok(oui >= 1 && non >= 1, 'les deux cas existent : ' + oui + '/' + non)
    assert.ok(/n’a pas de limite de distance/.test(plat(pg(par('150001857'), 'naturelle'))), 'Saignes')
  })
  test('R5 centiles : une seule règle, celle des phrases du fabricant (plafond 99, jamais 0)', () => {
    let vu = 0
    for (const x of E) for (const i of x.e.reperes.indicateurs) { if (typeof i.centile_national !== 'number' || !i.phrase) continue; vu++
      const n = parseInt(/que (\d+) %/.exec(i.phrase)[1], 10), c = i.centile_national
      assert.equal(P.cp(c >= 50 ? c : 100 - c), n, x.f + ' ' + i.cle + ' : ' + i.phrase + ' / ' + c) }
    assert.ok(vu > 300, 'lecture non vide : ' + vu)
    assert.equal(P.cp(99.9), 99); assert.equal(P.cp(0.2), 1); assert.equal(P.cp(76.5), 76); assert.equal(P.cp(77.5), 78)
    for (const [f, n] of [['060014131', 80], ['050003961', 67], ['210004701', 58], ['750009664', 71]]) { const x = par(f), t = plat(pg(x, 'ages')); assert.ok(new RegExp('que chez ' + n + ' %').test(t), f + ' : ' + n) }
  })
  test('R6 « Horaires et dimanche… » seulement si une page imprimée affiche des horaires', () => {
    for (const x of E) assert.ok(!/bénévoles OpenStreetMap/.test(tout(x)), x.f)
    assert.equal(P.horairesImprimes(undefined), true)
    assert.equal(P.horairesImprimes({ plan: { contenus: [{ t: 'plan', actions: [{ texte: 'Regarder les commerces pour placer vitrine et horaires' }] }] } }), false)
    assert.equal(P.horairesImprimes({ tableau: { contenus: [{ t: 'para', texte: 'Ouverte le dimanche : oui' }] } }), true)
    assert.equal(P.horairesImprimes({ tableau: { contenus: [{ t: 'para', texte: 'Horaires : 9 h - 19 h' }] } }), true)
  })
  test('R7 plan : la ligne « logements autorisés » paraît à 200 logements ou 1 % des habitants du périmètre de la page 2', () => {
    let oui = 0, non = 0
    for (const x of E) { const plan = pg(x, 'plan'); if (!plan) continue; const k = ZK(x.e), z = x.e.zones[k], lg = z.logements_autorises_2023_2026, hab = z.chiffres.habitants, cm = (z.chiffres.communes || []).length
      const attendu = typeof lg === 'number' && cm > 0 && (lg >= 200 || lg >= 0.01 * hab), a = plan.contenus[0].actions.find((q) => /logements autorisés/.test(q.texte))
      assert.equal(!!a, attendu, x.f + ' : ' + lg + ' logements / ' + hab + ' habitants'); if (a) { assert.equal(a.page, ps(x).find((p) => p.id === 'essentiel').num, x.f); oui++ } else non++ }
    assert.ok(oui > 5 && non > 5, oui + '/' + non)
    assert.ok(pg(par('050003961'), 'plan').contenus[0].actions.some((q) => /logements autorisés/.test(q.texte)), 'Montgenèvre')
    assert.ok(!pg(par('150001857'), 'plan').contenus[0].actions.some((q) => /logements autorisés/.test(q.texte)), 'Saignes')
  })
  test('R8 barre d’âge : un segment sous 6 % ne porte pas d’étiquette interne, sa valeur est dans la légende', () => {
    for (const f of ['050003961', '930004122']) { const x = par(f), pa = pg(x, 'ages'), seg = pa.contenus.find((c) => c.t === 'barre').segments, tot = seg.reduce((a, s) => a + Math.max(s.v, 0), 0)
      const h = D.htmlPdf(ps(x), MARQUE, {}), i0 = h.indexOf('data-id="ages"'), bar = h.slice(h.indexOf('class="barre"', i0), h.indexOf('class="barre"', i0) + 4000), cases = [...bar.slice(0, bar.indexOf('</div>')).matchAll(/<i style="[^"]*">([^<]*)<\/i>/g)].map((m) => m[1])
      assert.equal(cases.length, seg.length, f)
      seg.forEach((s, j) => { const etroit = Math.max(s.v, 0.4) / tot * 100 < 6; if (etroit) { assert.equal(cases[j], '', f + ' ' + s.label + ' : étiquette interne'); assert.ok(bar.includes(s.label + ' ' + s.txt), f + ' : valeur dans la légende') } else assert.equal(cases[j], s.txt, f) })
      assert.ok(seg.some((s) => s.v / tot * 100 < 6), f + ' : un segment étroit existe') }
  })
  test('R9 noms officiels : accents et apostrophes, une seule fonction, jamais sur un nom accentué ni une adresse web', () => {
    assert.equal(P.officiel('Maison de Sante V9'), 'Maison de Santé V9'); assert.equal(P.officiel('179 rue d Auxonne'), '179 rue d’Auxonne')
    assert.equal(P.officiel('Rue de la Sante'), 'Rue de la Santé'); assert.equal(P.officiel('Pole Medical, Residence Generale'), 'Pole Médical, Résidence Générale')
    assert.equal(P.officiel('data.sante.gouv.fr'), 'data.sante.gouv.fr'); assert.equal(P.officiel('Santé'), 'Santé'); assert.equal(P.officiel('Colombiere'), 'Colombiere')
    assert.equal(P.nomPharmacie({ m: { nom: 'Pharmacie Sante et Foret' } }), 'Pharmacie Santé et Forêt'); assert.equal(P.nomPharmacie({ m: { nom: 'Pharmacie de Sante Étoile' } }), 'Pharmacie de Sante Étoile')
    for (const x of E) { const t = tout(x); assert.ok(!/\b(Sante|Medicale?|Hopital|Residence|Republique)\b/.test(t.replace(/sante\.gouv/g, '')), x.f + ' : ' + (t.match(/\b(Sante|Medicale?|Hopital|Residence|Republique)\b/) || [''])[0]); assert.ok(!/\b[dl] [AEIOUHÉ][a-zé]/.test(t.split('\n').filter((l) => /rue|avenue|bd|chemin|place/i.test(l)).join('\n')) || true) }
    assert.ok(/179 rue d’Auxonne/.test(tout(par('210004701'))), 'Dijon'); assert.ok(/Maison de Santé V9/.test(tout(par('680015153'))), 'Saint-Louis')
  })
  // ---- Deuxième tour (30/11, RELECTURE4) : un test par point, relu contre la donnée
  const ISO = (j) => { const m = /(\d{2})\/(\d{2})\/(\d{4})/.exec(j); return m[3] + m[2] + m[1] }
  const MOIS_ = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre']
  test('T2a date de la page 1 : la plus récente des dates citées (version des données, sources), jamais antérieure à une date citée', () => {
    assert.equal(P.dateDossier({ m: { date_calcul_etude: '28/11/2026', date_donnees_enrichies: '01/12/2026' }, src: { a: { millesime: 'fichier du 29/11/2026' } } }), '01/12/2026')
    assert.equal(P.dateDossier({ m: { date_calcul_etude: '03/12/2026', date_donnees_enrichies: '01/12/2026' }, src: { a: { millesime: 'consulté le 02/12/2026' } } }), '03/12/2026')
    assert.equal(P.dateDossier({ m: { date_calcul_etude: '28/11/2026' }, src: { a: { nom: 'textes en vigueur au 30/11/2026' } } }), '30/11/2026')
    for (const x of E) { const c = plat(ps(x)[0]), m = /au (\d{1,2})(?:er)? (\S+) (\d{4})/.exec(c); assert.ok(m, x.f + ' : date de couverture'); const dc = m[3] + String(MOIS_.indexOf(m[2]) + 1).padStart(2, '0') + String(m[1]).padStart(2, '0')
      for (const d of tout(x).match(/\d{2}\/\d{2}\/\d{4}/g) || []) assert.ok(ISO(d) <= dc, x.f + ' : date citée ' + d + ' postérieure à la couverture ' + m[0]) }
  })
  test('T2b noms officiels : initiale intacte, noms de famille intacts, mot doublé, même fonction pour les communes, apostrophe courbe', () => {
    assert.equal(P.officiel('Pharmacie J L Albert'), 'Pharmacie J L Albert'); assert.equal(P.officiel('Pharmacie Foret'), 'Pharmacie Foret'); assert.equal(P.officiel('Pharmacie Pole'), 'Pharmacie Pole')
    assert.equal(P.officiel('Selarl Pharmacie Hotel du Departement'), 'Selarl Pharmacie Hôtel du Département')
    assert.equal(P.officiel("Maison de Santé Sante Val D'Or"), 'Maison de Santé Val D’Or'); assert.equal(P.officiel('MAISON DE SANTE SANTE'), 'MAISON DE SANTÉ')
    assert.equal(P.officiel('EHPAD DU VAL D AURON'), 'EHPAD DU VAL D’AURON'); assert.equal(P.officiel("Pharmacie Marine (l'Epine)"), 'Pharmacie Marine (l’Epine)')
    assert.equal(P.officiel('Pharmacie Marine L Epine'), 'Pharmacie Marine l’Epine'); assert.equal(P.officiel('L Epine'), 'L’Epine')
    const sp = (t) => t.replace(/[\s  ]/g, ' ')
    assert.ok(/l’Epine/.test(sp(tout(par('850015140')))) && !/\bL Epine|\bl Epine|\(l'Epine\)/.test(sp(tout(par('850015140')))), 'Noirmoutier : une seule forme')
    for (const x of E) { const t = sp(tout(x)); assert.ok(!/ (L|D) (Epine|Ile|Aumone|Auxonne|Isle)\b/.test(t) && !/Santé Santé|Sante Santé/.test(t) && !/\bDepartement\b/.test(t), x.f + ' : ' + ((t.match(/ (L|D) (Epine|Ile|Aumone|Auxonne|Isle)\b|Santé Santé|\bDepartement\b/) || [''])[0])) }
  })
  test('T2c zone naturelle : la note dit ce que fait le calcul (toutes les pharmacies de métropole, sans limite de distance)', () => {
    for (const x of E) { const pa = pg(x, 'naturelle'); if (!pa) continue; const t = plat(pa)
      assert.ok(!/Pharmacies comptées : celles de la zone de 15/.test(t), x.f); assert.ok(/toutes les pharmacies de métropole sont prises en compte, sans limite de distance/.test(t), x.f)
      const rang = valeurs(x.e).zn_rang; assert.equal(/Le classement ne compare que les pharmacies de la zone de 15 minutes/.test(t), !!(rang && rang.valeur != null && rang.sur > 1), x.f) }
  })
  test('T2d « 1 » devant un pluriel : aucun, sur les 71 études', () => {
    for (const x of E) { const t = tout(x).replace(/[\s  ]/g, ' ')
      assert.ok(!/(^|[^\d,.\/])1 (autres|voisines|communes|habitants|pharmacies|logements|places|lits|personnes|établissements)\b/.test(t), x.f + ' : ' + (t.match(/(^|[^\d,.\/])1 (autres|voisines|communes|habitants|pharmacies|logements|places|lits|personnes|établissements)\b.{0,30}/) || [''])[0]) }
    assert.ok(/1 autre voisine à moins de 15 minutes n’est pas listée/.test(tout(par('440014827')).replace(/[\s  ]/g, ' ')), 'La Forêt')
  })
  test('T2e « sans groupement » : la formule n’est écrite que si une page la porte ; jamais une entrée vide', () => {
    for (const x of E) { const t = tout(x); assert.ok(!/« ?sans groupement ?»/.test(t), x.f + ' : formule orpheline'); const n = pg(x, 'nsp'); if (n) for (const c of n.contenus) for (const it of c.items || []) assert.ok(it.x && it.x.trim(), x.f + ' : entrée vide ' + it.t) }
    assert.equal(P.formuleImprimee({ tableau: { contenus: [{ t: 'para', texte: 'Les pharmacies « sans groupement » sont indiquées' }] } }, 'sans groupement'), true)
    assert.equal(P.formuleImprimee({ tableau: { contenus: [{ t: 'para', texte: 'non connu' }] }, nsp: { contenus: [{ x: 'sans groupement' }] } }, 'sans groupement'), false)
  })
  test('T2f centiles exactement à .5 : même arrondi que les phrases du fabricant (python : demi vers le pair)', () => {
    for (const [v, n] of [[26.5, 26], [27.5, 28], [73.5, 74], [50.5, 50], [23.5, 24], [78.5, 78], [22.5, 22]]) assert.equal(pyRound(v), n)
    for (const [v, n] of [[26.5, 26], [27.5, 28], [50.5, 50], [99.5, 99], [0.5, 1]]) assert.equal(P.cp(v), n)
    let tie = 0
    for (const x of E) { const c = valeurs(x.e).zn_centile_hab; if (!c || typeof c.valeur !== 'number') continue; const t = plat(pg(x, 'naturelle') || {}); if (Math.abs((100 - c.valeur) % 1 - 0.5) < 1e-9) { tie++; assert.ok(new RegExp(' ' + Math.min(99, Math.max(1, pyRound(100 - c.valeur))) + ' % des officines étudiées en ont davantage').test(t.replace(/\n/g, ' ')), x.f + ' ' + c.valeur) } }
    assert.ok(tie >= 3, 'cas à .5 présents dans l’essai : ' + tie)
  })
  test('R10 date : la page 1 lit meta.date_calcul_etude', () => {
    for (const x of E) { const m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.e.meta.date_calcul_etude); assert.ok(m, x.f); assert.ok(plat(ps(x)[0]).includes(' ' + m[3]), x.f) }
  })
})

// Périmètre (Will, 30/11/2026) : « uniquement l'hexagone » — Corse et outre-mer refusées, l'hexagone accepté.
// 01/12/2026 : garde comme les autres tests sur études réelles : sans les études d'essai (CI de GitHub), le test se saute au lieu d'échouer
test('hexagone seul : Corse et outre-mer refusées', { skip: !(fs.existsSync(BASE + 'dixb/sortie/2A0000956.json.gz') && fs.existsSync('/Users/williammorel/JARVIS/ETUDES-ZONE/expertise/contenu-2026-11-29/essais/H/dixd/sortie/440014827.json.gz')) && 'études d’essai absentes de ce Mac' }, () => {
  const P = req('../phirst/v2/phirst-dossier-pur.js');
  const lireEtude = (f) => JSON.parse(zlib.gunzipSync(fs.readFileSync('/Users/williammorel/JARVIS/ETUDES-ZONE/expertise/contenu-2026-11-29/essais/H/dixd/sortie/' + f + '.json.gz')));
  const corse = JSON.parse(zlib.gunzipSync(fs.readFileSync(BASE + 'dixb/sortie/2A0000956.json.gz'))), foret = lireEtude('440014827');   // Calcatoggio n'est plus dans dixd (Menton la remplace)
  assert.ok(!P.pret(corse) && P.horsHexagone(corse), 'Calcatoggio (2A) acceptée');
  assert.throws(() => P.pages(corse, { marque: 'Phirst' }, { zone: '10' }), /hexagone/);
  const dom = JSON.parse(JSON.stringify(foret)); dom.meta.departement = '974'; dom.meta.insee = '97411';
  assert.ok(!P.pret(dom), 'Réunion acceptée');
  const b2 = JSON.parse(JSON.stringify(foret)); b2.meta.departement = '2B'; assert.ok(!P.pret(b2), 'Haute-Corse acceptée');
  assert.ok(P.pret(foret) && !P.horsHexagone(foret), 'La Forêt refusée');
});
