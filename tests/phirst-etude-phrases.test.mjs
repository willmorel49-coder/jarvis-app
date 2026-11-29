// 29/11/2026 : l'étude est lue par le pharmacien, pas par notre équipe. Ce test interdit le retour des phrases écrites pour l'équipe,
// et vérifie que les sociétés à nombreux établissements (audition, mutuelle) ne montrent ni nom, ni comptes. Données INVENTÉES.
import { test, describe } from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { createRequire } from 'node:module'
const req = createRequire(import.meta.url)
const M = req('../phirst/v2/phirst-etude-m1.js')
const js = fs.readFileSync(new URL('../phirst/v2/phirst-etude-m1.js', import.meta.url), 'utf8')

const INTERDITES = ["son logiciel le sait", "ses clients", "Ne pas le présenter", "à ne pas présenter", "liste nominative des lieux", "à recouper sur une commune",
  "nos fichiers", "Questions à poser au pharmacien", "chez ce pharmacien", "N'EXPLOITE PLUS", "BODACC None", "de l'exploitant actuel : à demander au pharmacien",
  "question à poser au pharmacien", "l'étude lit alors", "l'étude de base ne rattache", "absente de l'étude", "calcul D du", "fichier ANCT", "société lue périmée", "né en ", "segment None", "inconnu = à demander"]

describe('réécritures d’affichage', () => {
  test('chaque phrase d’origine est remplacée', () => {
    const cas = [
      ["D'où viennent réellement ses clients et ce qu'ils achètent : son logiciel le sait, pas nos sources publiques.", "D'où viennent réellement vos clients et ce qu'ils achètent : votre logiciel le sait, les sources publiques non."],
      ["Report THÉORIQUE. Ne pas le présenter comme une prévision.", "Report THÉORIQUE. Ce n'est pas une prévision."],
      ["report théorique : à ne pas présenter comme une prévision", "report théorique : ce n'est pas une prévision"],
      ["au centre de la commune : la liste nominative des lieux est dans « lieux ».", "au centre de la commune."],
      ["autre officine ? Questions à poser au pharmacien.", "autre officine ?"],
      ["fonds vendu, BODACC None)", "fonds vendu, BODACC)"],
      ["sont ceux de l'ANCIEN exploitant (né en 1984) : non repris", "sont ceux de l'ANCIEN exploitant : non repris"],
      ["ceux de l'ANCIEN exploitant (né en [NON-DIFFUSIBLE]) : non repris", "ceux de l'ANCIEN exploitant : non repris"],
      ["calcul D du 27/11/2026", "calcul du 27/11/2026"],
      ["voyageurs 2025 : 80 (segment None)", "voyageurs 2025 : 80"],
      ["inconnu = à demander. Toujours", "inconnu = à préciser. Toujours"],
    ]
    for (const [a, b] of cas) assert.equal(M.reecrire(a), b)
  })
  test('aucune phrase interdite ne survit, et l\u2019HTML piégé reste du texte', () => {
    const entrees = ["D'où viennent réellement ses clients et ce qu'ils achètent : son logiciel le sait, pas nos sources publiques.", "Ce que ses clients achètent réellement et d'où ils viennent : son logiciel le sait, pas les sources publiques.", "Ne pas le présenter comme une prévision.", "x : à ne pas présenter comme une prévision",
      "la commune : la liste nominative des lieux est dans « lieux ».", "Le niveau de la commune n'a pas été relu dans l'arrêté de l'ARS : à recouper sur une commune avant d'écrire à un client.",
      "population de nos fichiers (geo.api.gouv.fr)", "autre ? Questions à poser au pharmacien.", "La surface réellement disponible chez ce pharmacien.",
      "société lue par l'étude actuelle : elle N'EXPLOITE PLUS cette officine (BODACC None)", "Nous ne connaissons pas l'effectif de l'exploitant actuel : à demander au pharmacien (taille de l'équipe) et à confirmer avec son chiffre d'affaires.",
      "« absente du parc connu » ne veut PAS dire « sans robot » : question à poser au pharmacien", "signal : l'étude lit alors l'ANCIEN exploitant", "mais l'étude de base ne rattache aucune pharmacie à la ville (FINESS code les arrondissements) : le calcul ferait croire à 0 pharmacie existante",
      "population 2015 ou 2023 absente de l'étude (commune non découpée par l'INSEE dans nos fichiers, ex. Paris/Lyon/Marseille)", "calcul D du 27/11", "La population du quartier : fichier ANCT à part, non lu.", "dont société lue périmée à l'annuaire", "ANCIEN exploitant (né en 1984) : non repris"]
    const sortie = entrees.map(M.reecrire).join(' | ')
    for (const t of INTERDITES) assert.ok(!sortie.includes(t), t)
    assert.ok(!/ \./.test(sortie), 'aucune espace avant un point')
    const piege = '<img src=x onerror=alert(1)> « absente du parc connu » ne veut PAS dire « sans robot » : question à poser au pharmacien'
    assert.equal(M.reecrire(piege), '<img src=x onerror=alert(1)> « Absente du parc connu » ne veut pas dire « sans robot ».')
    assert.match(js, /esc\(tx\(c\.texte\)\)/, 'les textes passent toujours par esc() avant d\u2019entrer dans le HTML')
  })
  test('le code n’écrit plus ces phrases en dur', () => {
    for (const t of ['À demander au pharmacien', 'Question au pharmacien', 'chez ce pharmacien', 'lue périmée à l\\\'annuaire\''])
      assert.ok(!js.split('var REECRITURES')[0].includes(t) && !js.split('function masquerGros')[1].includes(t), t)
    assert.match(js, /\/\[\?!\.…\]\$\//, 'pas de point après un titre qui finit par ? ! . …')
  })
})

describe('sociétés à nombreux établissements', () => {
  const etude = () => ({
    exploitant: { siren: '318083110', denomination: 'AMPLIFON FRANCE', comptes: [{ ca: { valeur: 291348234 }, resultat_net: { valeur: 11083034 }, taux_endettement_pct: 0.251 }], dirigeants: [{ qualite: 'Président' }], equipe: { titulaires: 1, adjoints: 2 } },
    reponses: [{ id: 'r', blocs: [{ id: 'robot_profil', valeurs: [{ id: 'ca_publie', valeur: 291348234, unite: '€', source: 'INPI', note: 'x' }, { id: 'effectif', valeur: null }, { id: 'equipe_pharmaciens', valeur: 3 }] }],
      verdict: { code: 'ca_ok_effectif_inconnu', texte: 'Au moins 2 millions', ca_utilise: { valeur: 291348234 } }, verdict_telepro: { code: 'x', texte: 'y' } },
    { id: 'a', blocs: [{ id: 'capacite_investir', valeurs: [{ id: 'resultat_dernier', valeur: 11083034, unite: '€' }, { id: 'endettement_dernier', valeur: 0.251, unite: '%' }] }] }],
  })
  test('ni nom, ni chiffre, ni verdict fondé sur la société ; équipe conservée', () => {
    const e = M.masquerGros(etude()), s = JSON.stringify(e)
    for (const t of ['AMPLIFON', '291348234', '11083034', '0.251', '318083110', 'Président', 'ca_ok_effectif_inconnu']) assert.ok(!s.includes(t), t)
    assert.equal(e.reponses[0].verdict.code, 'a_demander'); assert.equal(e.reponses[0].verdict_telepro.code, 'a_demander')
    assert.deepEqual(e.exploitant.equipe, { titulaires: 1, adjoints: 2 })
    assert.equal(e.reponses[0].blocs[0].valeurs[2].valeur, 3, 'les pharmaciens (RPPS) restent')
    assert.match(s, /compte de nombreux établissements/)
  })
  test('une société ordinaire n’est pas touchée (même objet)', () => {
    const e = etude(); e.exploitant.siren = '123456789'
    assert.equal(M.masquerGros(e), e)
  })
})
