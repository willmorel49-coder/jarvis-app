# -*- coding: utf-8 -*-
"""Tests de horaires_osm.py — données FICTIVES uniquement."""
import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
from horaires_osm import (normaliser, annee_verification, rapprocher, fusionner, comparer)  # noqa: E402
from enseignes_atp import lire_horaires  # noqa: E402


class Normalisation(unittest.TestCase):
    def ok(self, brut, attendu):
        n, m = normaliser(brut)
        self.assertEqual((n, m), (attendu, None))
        self.assertIsNotNone(lire_horaires(n))

    def refus(self, brut, motif):
        self.assertEqual(normaliser(brut), (None, motif))

    def test_deja_propre(self):
        self.ok('Mo-Fr 09:00-12:30,14:00-19:00; Sa 09:00-12:30', 'Mo-Fr 09:00-12:30,14:00-19:00; Sa 09:00-12:30')

    def test_espaces_apres_virgules(self):
        self.ok('Mo-Fr 08:30-12:15, 14:00-19:00; Sa 08:30-12:15', 'Mo-Fr 08:30-12:15,14:00-19:00; Sa 08:30-12:15')

    def test_dimanche_ferme(self):
        self.ok('Mo-Sa 08:30-19:30; Su off', 'Mo-Sa 08:30-19:30')

    def test_jours_feries_fermes(self):
        self.ok('Mo-Fr 09:00-19:00; PH off', 'Mo-Fr 09:00-19:00')
        self.ok('Mo-Fr 09:00-19:00; PH closed', 'Mo-Fr 09:00-19:00')

    def test_dimanche_et_feries(self):
        self.ok('Mo-Fr 08:30-12:15,14:00-19:00; Sa 09:00-12:00; Su,PH off', 'Mo-Fr 08:30-12:15,14:00-19:00; Sa 09:00-12:00')

    def test_virgule_separateur_de_regles(self):
        self.ok('Mo-Fr 09:00-12:30,14:30-19:00, Sa 09:00-12:30', 'Mo-Fr 09:00-12:30,14:30-19:00; Sa 09:00-12:30')
        self.ok('Mo-Fr 08:30-12:30; Su,PH off, Mo-Fr 13:30-19:00', 'Mo-Fr 08:30-12:30,13:30-19:00')

    def test_point_virgule_remplace(self):
        # règle OpenStreetMap : après « ; », la règle remplace les jours qu'elle nomme
        self.ok('Mo-Sa 09:00-19:00; Sa 09:00-12:30', 'Mo-Fr 09:00-19:00; Sa 09:00-12:30')
        self.ok('Mo-Fr 09:00-19:00; Mo 09:00-12:00', 'Mo 09:00-12:00; Tu-Fr 09:00-19:00')

    def test_remplacement_qui_ressemble_a_un_complement(self):
        # sans chevauchement, le remplacement est sans doute un complément mal écrit : inconnu plutôt qu'une fausse fermeture
        self.refus('Mo-Fr 08:30-12:30; Sa 09:00-12:00; Mo-Fr 13:30-19:00', 'remplacement ambigu')
        self.refus('Mo-Sa 09:00-12:30, Mo-Fr 14:00-19:30; Sa 14:00-19:00', 'remplacement ambigu')

    def test_liste_de_jours(self):
        self.ok('Mo,We 09:00-12:00', 'Mo 09:00-12:00; We 09:00-12:00')

    def test_semantique_identique_apres_lecture(self):
        self.assertEqual(lire_horaires(normaliser('Mo-Sa 09:00-12:30, 14:00-19:00; Su off')[0]),
                         {j: [(540, 750), (840, 1140)] for j in range(6)})

    def test_refus_mois(self):
        self.refus('Jan-Dec: Mo-Fr 09:00-19:00', 'mois')
        self.refus('Mo-Fr 09:00-19:00; Jul,Aug: Mo-Fr 09:00-12:00', 'mois')

    def test_refus_sans_jours(self):
        self.refus('09:00-19:00', 'sans jours')
        self.refus('24/7', 'sans jours')

    def test_refus_chevauchement(self):
        self.refus('Mo-Fr 09:00-13:00,12:00-19:00', 'plages qui se chevauchent')

    def test_refus_hors_plage(self):
        self.refus('Mo-Fr 04:00-12:00', 'plage hors 05:00-23:59')
        self.refus('Mo-Fr 09:00-24:00', 'plage hors 05:00-23:59')

    def test_refus_divers(self):
        self.refus('', 'vide')
        self.refus('Mo-Fr 09:00-19:00 "sur rendez-vous"', 'commentaire')
        self.refus('Su off', 'aucune plage ouverte')
        self.refus('Mo-Fr sunrise-sunset', 'semaines, soleil ou Pâques')
        self.refus('Mo-Fr 9h-19h', 'syntaxe non gérée')

    def test_annee_de_verification(self):
        self.assertEqual(annee_verification({'check_date:opening_hours': '2025-03-04', 'check_date': '2020-01-01'}), 2025)
        self.assertEqual(annee_verification({'check_date': '2024'}), 2024)
        self.assertEqual(annee_verification({}), 0)
        self.assertEqual(annee_verification({'check_date': 'hier'}), 0)


def el(i, lat, lng, **tags):
    return {'id': 'node/%d' % i, 'lat': lat, 'lng': lng, 'tags': tags}


H = 'Mo-Fr 09:00-19:00'


class Rapprochement(unittest.TestCase):
    def test_par_telephone(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '0240123456', 'nom': 'ZZZZ'}}
        e = el(1, 47.01, -1.0, name='Autre', phone='+33 2 40 12 34 56', opening_hours=H)  # ~1,1 km
        liens, amb = rapprocher(cibles, [e])
        self.assertEqual(liens['A']['id'], 'node/1')
        self.assertEqual(amb, {})

    def test_telephone_dans_liste_contact(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '0240123456', 'nom': ''}}
        e = el(1, 47.0, -1.0, **{'contact:phone': '+33 1 11 11 11 11; 02 40 12 34 56'})
        self.assertIn('A', rapprocher(cibles, [e])[0])

    def test_telephone_trop_loin(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '0240123456', 'nom': ''}}
        e = el(1, 47.03, -1.0, phone='0240123456')  # ~3,3 km
        self.assertEqual(rapprocher(cibles, [e])[0], {})

    def test_par_nom_a_150_m(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '', 'nom': 'PHARMACIE DU MOULIN BLEU'}}
        e = el(1, 47.0 + 0.140 / 111.19, -1.0, name='Pharmacie Moulin Bleu')
        self.assertIn('A', rapprocher(cibles, [e])[0])

    def test_refus_a_151_m_sans_telephone(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '', 'nom': 'PHARMACIE DU MOULIN BLEU'}}
        e = el(1, 47.0 + 0.151 / 111.19, -1.0, name='Pharmacie Moulin Bleu')
        self.assertEqual(rapprocher(cibles, [e])[0], {})

    def test_nom_different_refuse(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '', 'nom': 'PHARMACIE DU MOULIN BLEU'}}
        self.assertEqual(rapprocher(cibles, [el(1, 47.0, -1.0, name='Pharmacie Des Tilleuls')])[0], {})

    def test_element_ambigu_ecarte_pour_les_deux(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '0240123456', 'nom': ''},
                  'B': {'lat': 47.001, 'lng': -1.0, 'tel': '0240123456', 'nom': ''}}
        liens, amb = rapprocher(cibles, [el(1, 47.0, -1.0, phone='0240123456', opening_hours=H)])
        self.assertEqual(liens, {})
        self.assertEqual(amb, {'node/1': ['A', 'B']})

    def test_deux_elements_pour_un_cip_pas_ambigu(self):
        cibles = {'A': {'lat': 47.0, 'lng': -1.0, 'tel': '0240123456', 'nom': ''}}
        liens, amb = rapprocher(cibles, [el(1, 47.0, -1.0, phone='0240123456'), el(2, 47.001, -1.0, phone='0240123456')])
        self.assertEqual(liens['A']['id'], 'node/1')
        self.assertEqual(amb, {})


class Fusion(unittest.TestCase):
    def test_priorite_enseigne(self):
        e = el(1, 47.0, -1.0, opening_hours='Mo-Fr 10:00-12:00')
        h, refus, ill = fusionner(['A', 'B', 'C'], {'A': 'Mo-Sa 09:00-19:00'}, {'A': e, 'B': e})
        self.assertEqual(h['A'], ['Mo-Sa 09:00-19:00', 'e', 0])
        self.assertEqual(h['B'], ['Mo-Fr 10:00-12:00', 'o', 0])
        self.assertNotIn('C', h)

    def test_osm_annee_et_refus_comptes(self):
        ok = el(1, 0, 0, opening_hours='Mo-Fr 10:00-12:00; Su off', **{'check_date': '2025-06-01'})
        mois = el(2, 0, 0, opening_hours='Jan-Dec: Mo-Fr 10:00-12:00')
        h, refus, _ = fusionner(['A', 'B'], {}, {'A': ok, 'B': mois})
        self.assertEqual(h, {'A': ['Mo-Fr 10:00-12:00', 'o', 2025]})
        self.assertEqual(refus, {'mois': 1})

    def test_enseigne_illisible_retombe_sur_osm(self):
        e = el(1, 0, 0, opening_hours='Mo-Fr 10:00-12:00')
        h, _, ill = fusionner(['A'], {'A': 'n importe quoi'}, {'A': e})
        self.assertEqual(ill, 1)
        self.assertEqual(h['A'][1], 'o')


class Comparaison(unittest.TestCase):
    def test_trois_cas(self):
        a = lire_horaires('Mo-Fr 09:00-12:00,14:00-19:00')
        self.assertEqual(comparer(a, lire_horaires('Mo-Fr 09:00-12:00,14:00-19:00')), 'identique')
        self.assertEqual(comparer(a, lire_horaires('Mo-Fr 09:30-12:00,14:00-18:30')), 'ecart30')
        self.assertEqual(comparer(a, lire_horaires('Mo-Fr 09:31-12:00,14:00-19:00')), 'different')
        self.assertEqual(comparer(a, lire_horaires('Mo-Sa 09:00-12:00,14:00-19:00')), 'different')


if __name__ == '__main__':
    unittest.main()
