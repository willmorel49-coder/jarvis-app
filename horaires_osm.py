# -*- coding: utf-8 -*-
"""Horaires d'ouverture des officines des tournées : pages Giphar/Elsie (prioritaires) + OpenStreetMap (01/12/2026).

Lancer : /usr/bin/python3 horaires_osm.py   (Python 3.9, bibliothèque standard seule)

Entrées (hors dépôt) : tournées, carte nationale, horaires des enseignes, osm-OPS.json et osm-CPR.json
(sortie Overpass `nwr["amenity"="pharmacy"](bbox); out center tags;`, lue comme des DONNÉES, jamais exécutée).
Sorties (hors dépôt) : horaires-officines.js (chmod 600), copie des fichiers OSM + SOURCE.txt, RAPPORT-DONNEES.md.

Règles :
  1. une officine des tournées (clientes + prospects) garde la chaîne de l'enseigne quand elle existe et que
     enseignes_atp.lire_horaires la comprend ;
  2. sinon rapprochement OSM : position de la carte nationale ; élément OSM à 2 km au plus avec le même téléphone
     (9 derniers chiffres de phone / contact:phone, plusieurs valeurs séparées par « ; »), sinon nom proche à 150 m ;
     un élément OSM rapproché de deux CIP différents est ambigu : il n'est gardé pour aucun ;
  3. la chaîne OSM est NORMALISÉE vers le sous-ensemble compris par lire_horaires ; sinon l'officine reste « inconnue ».
"""
import json
import math
import os
import re
import shutil
import sys
import unicodedata

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from enseignes_atp import lire_horaires  # noqa: E402

HOME = os.path.expanduser('~')
TOURNEES = HOME + '/tournees-ops/cpr/a-televerser/tournees-etablissements.js'
CARTE = HOME + '/jarvis-worktrees/horaires-tournees-2026-12-01/crm/v2/pharma-fr-data.js'
ENSEIGNES = HOME + '/jarvis-preuves/enseignes-2026-12-01/horaires-officines.js'
OSM_DIR = HOME + '/jarvis-preuves/horaires-tournees-2026-12-01/osm'
SORTIE_DIR = HOME + '/jarvis-preuves/horaires-tournees-2026-12-01'
SORTIE = SORTIE_DIR + '/horaires-officines.js'
RAPPORT = SORTIE_DIR + '/RAPPORT-DONNEES.md'
COPIE_OSM = HOME + '/JARVIS/GROUPEMENTS/data/osm'
DATE = '2026-12-01'

# ───────────────────────── normalisation des horaires OSM ─────────────────────────

_J = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
_JOUR = r'(?:Mo|Tu|We|Th|Fr|Sa|Su|PH)'
_RE_JOURS = re.compile(r'^(%s(?:-%s)?)$' % (_JOUR, _JOUR))
_RE_JOURS_SUITE = re.compile(r'^(%s(?:-%s)?)\s+(.+)$' % (_JOUR, _JOUR))
_RE_PLAGE = re.compile(r'^(\d{2}):(\d{2})-(\d{2}):(\d{2})$')
_RE_MOIS = re.compile(r'\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\b')
_DEBUT, _FIN = 5 * 60, 23 * 60 + 59


class Refus(Exception):
    def __init__(self, motif):
        Exception.__init__(self, motif)
        self.motif = motif


def _jours(spec):
    """'Mo-Fr' / 'Su' / 'PH' -> liste d'indices 0..6 (PH retiré : jours fériés)."""
    if spec == 'PH':
        return []
    if '-' in spec:
        a, b = spec.split('-')
        if a == 'PH' or b == 'PH':
            raise Refus('jours fériés dans une plage de jours')
        ia, ib = _J.index(a), _J.index(b)
        if ia > ib:
            raise Refus('plage de jours à cheval sur la semaine')
        return list(range(ia, ib + 1))
    return [_J.index(spec)]


def _plage(s):
    r = _RE_PLAGE.match(s)
    if not r:
        raise Refus('syntaxe non gérée')
    d, f = int(r.group(1)) * 60 + int(r.group(2)), int(r.group(3)) * 60 + int(r.group(4))
    if int(r.group(2)) > 59 or int(r.group(4)) > 59:
        raise Refus('syntaxe non gérée')
    if f <= d:
        raise Refus('plage inversée ou nulle')
    if d < _DEBUT or f > _FIN:
        raise Refus('plage hors 05:00-23:59')
    return (d, f)


def _analyser(chaine):
    """Chaîne OSM -> {jour: [(début, fin)]} (jours fermés absents). Lève Refus(motif)."""
    if not isinstance(chaine, str) or not chaine.strip():
        raise Refus('vide')
    s = chaine.strip()
    if _RE_MOIS.search(s):
        raise Refus('mois')
    if re.search(r'week|sunrise|sunset|dawn|dusk|easter|SH\b', s):
        raise Refus('semaines, soleil ou Pâques')
    if '"' in s or '(' in s:
        raise Refus('commentaire')
    if '[' in s or '+' in s:
        raise Refus('syntaxe non gérée')
    if not re.search(r'\b(Mo|Tu|We|Th|Fr|Sa|Su)\b', s):
        raise Refus('sans jours')
    sem = {}
    for morceau in s.split(';'):
        morceau = morceau.strip()
        if not morceau:
            continue
        # la virgule sépare des plages (« 08:30-12:30, 14:00 ») OU des règles (« …, Sa 09:00-12:30 »)
        regles = []        # [jours, plages, fermee]
        en_attente = []    # jours annoncés dont les horaires suivent (« Mo,We 09:00-12:00 »)
        for part in [p.strip() for p in morceau.split(',')]:
            if _RE_JOURS.match(part):
                en_attente += _jours(part)
                continue
            m = _RE_JOURS_SUITE.match(part)
            if m:
                jours = en_attente + _jours(m.group(1))
                en_attente = []
                reste = m.group(2).strip()
                if reste in ('off', 'closed'):
                    regles.append([jours, [], True])
                else:
                    regles.append([jours, [_plage(reste)], False])
                continue
            if _RE_PLAGE.match(part):
                if en_attente:
                    # « Mo, 09:00-12:00 » : jours annoncés puis plage seule
                    regles.append([en_attente, [_plage(part)], False])
                    en_attente = []
                elif regles and not regles[-1][2]:
                    regles[-1][1].append(_plage(part))
                else:
                    raise Refus('plage sans jours')
                continue
            if part in ('off', 'closed') and regles:
                regles[-1][2], regles[-1][1] = True, []
                continue
            raise Refus('syntaxe non gérée')
        if en_attente:
            raise Refus('jours sans horaires')
        # Règle OpenStreetMap : la PREMIÈRE règle d'un morceau (après « ; ») remplace les jours qu'elle nomme ; les suivantes
        # (après « , ») s'ajoutent. 01/12/2026 : un remplacement qui ne chevauche pas l'ancien (« Mo-Fr 08:30-12:30; Mo-Fr 14:00-19:00 »)
        # ressemble à un complément mal écrit : on refuse (horaires inconnus) plutôt que d'afficher une fausse fermeture du matin.
        for i, (jours, plages, fermee) in enumerate(regles):
            for j in jours:
                if fermee:
                    sem.pop(j, None)                      # fermeture explicite
                elif i == 0 and j in sem:
                    if not any(d < f2 and d2 < f for d, f in plages for d2, f2 in sem[j]):
                        raise Refus('remplacement ambigu')
                    sem[j] = list(plages)                 # exception qui remplace (« Mo-Sa 09:00-19:00; Sa 09:00-12:30 »)
                else:
                    sem.setdefault(j, []).extend(plages)  # règles additives (« , ») : matin + après-midi
    for j in sem:
        sem[j].sort()
        for (d1, f1), (d2, f2) in zip(sem[j], sem[j][1:]):
            if d2 < f1:
                raise Refus('plages qui se chevauchent')
    if not sem:
        raise Refus('aucune plage ouverte')
    return sem


def _hhmm(t):
    return '%02d:%02d' % (t // 60, t % 60)


def _ecrire(sem):
    jours = sorted(sem)
    groupes, i = [], 0
    while i < len(jours):
        k = i
        while k + 1 < len(jours) and jours[k + 1] == jours[k] + 1 and sem[jours[k + 1]] == sem[jours[i]]:
            k += 1
        a, b = _J[jours[i]], _J[jours[k]]
        pl = ','.join('%s-%s' % (_hhmm(d), _hhmm(f)) for d, f in sem[jours[i]])
        groupes.append('%s %s' % (a if a == b else a + '-' + b, pl))
        i = k + 1
    return '; '.join(groupes)


def normaliser(chaine):
    """-> (chaîne normalisée, None) ou (None, motif du refus). La chaîne rendue repasse lire_horaires."""
    try:
        res = _ecrire(_analyser(chaine))
    except Refus as e:
        return None, e.motif
    if lire_horaires(res) is None:
        return None, 'refusée par le lecteur'
    return res, None


def annee_verification(tags):
    """Année de check_date:opening_hours, à défaut check_date ; 0 si absente ou illisible."""
    for cle in ('check_date:opening_hours', 'check_date'):
        v = (tags or {}).get(cle)
        m = re.match(r'^\s*((?:19|20)\d{2})', str(v or ''))
        if m and int(m.group(1)) <= int(DATE[:4]):
            return int(m.group(1))
    return 0


# ───────────────────────── rapprochement OSM ─────────────────────────

_STOP_NOM = re.compile(r'\b(PHARMACIE|PHIE|GRANDE|SELARL|SARL|SNC|SELAS|EURL|DE|DU|DES|LA|LE|LES|L|D)\b')


def nom_cle(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn').upper()
    return re.sub(r'[^A-Z]', '', _STOP_NOM.sub(' ', s))


def tel9(s):
    return re.sub(r'\D', '', str(s or ''))[-9:]


def km(a, b, c, d):
    r = math.pi / 180
    dq, dl = (c - a) * r, (d - b) * r
    h = math.sin(dq / 2) ** 2 + math.cos(a * r) * math.cos(c * r) * math.sin(dl / 2) ** 2
    return 6371 * 2 * math.asin(math.sqrt(h))


def _noms_proches(nom_cible, nom_osm):
    n, na = nom_cle(nom_osm), nom_cle(nom_cible)
    return len(n) >= 4 and len(na) >= 4 and (n.find(na[:6]) >= 0 or na.find(n[:6]) >= 0)


def telephones_osm(tags):
    out = set()
    for cle in ('phone', 'contact:phone'):
        for z in str(tags.get(cle) or '').split(';'):
            t = tel9(z)
            if len(t) == 9:
                out.add(t)
    return out


def rapprocher(cibles, elements, rayon_tel=2.0, rayon_nom=0.15):
    """cibles : {cip: {lat, lng, tel, nom}} ; elements : [{id, lat, lng, tags}].
    Renvoie (liens {cip: élément}, ambigus {id d'élément: [cip…]}). Un élément rapproché de deux CIP
    différents est ambigu : il n'est gardé pour aucun. Un élément sans horaires reste un rapprochement
    (il compte pour l'ambiguïté) mais n'apporte rien."""
    case = 0.05
    grille = {}
    for e in elements:
        grille.setdefault((int(e['lat'] // case), int(e['lng'] // case)), []).append(e)
    brut = {}
    for cip, c in cibles.items():
        if c.get('lat') is None or c.get('lng') is None:
            continue
        gi, gj = int(c['lat'] // case), int(c['lng'] // case)
        proches = []
        for di in (-1, 0, 1):
            for dj in (-1, 0, 1):
                for e in grille.get((gi + di, gj + dj), ()):
                    d = km(c['lat'], c['lng'], e['lat'], e['lng'])
                    if d <= rayon_tel:
                        proches.append((d, e))
        proches.sort(key=lambda q: q[0])
        tp = tel9(c.get('tel'))
        m = None
        if len(tp) == 9:
            m = next((e for d, e in proches if tp in telephones_osm(e['tags'])), None)
        if m is None:
            m = next((e for d, e in proches if d <= rayon_nom and _noms_proches(c.get('nom'), e['tags'].get('name'))), None)
        if m is not None:
            brut[cip] = m
    par_el = {}
    for cip, e in brut.items():
        par_el.setdefault(e['id'], []).append(cip)
    ambigus = {i: sorted(v) for i, v in par_el.items() if len(v) > 1}
    liens = {cip: e for cip, e in brut.items() if e['id'] not in ambigus}
    return liens, ambigus


def fusionner(cips, enseignes, liens):
    """Priorité enseigne > OSM. Renvoie (h {cip: [chaîne, 'e'|'o', année]}, refus {motif: n}, enseigne_illisible)."""
    h, refus, illisibles = {}, {}, 0
    for cip in cips:
        ch = enseignes.get(cip)
        if ch:
            if lire_horaires(ch) is not None:
                h[cip] = [ch, 'e', 0]
                continue
            illisibles += 1
        e = liens.get(cip)
        if e is None:
            continue
        brute = e['tags'].get('opening_hours')
        if not brute:
            continue
        n, motif = normaliser(brute)
        if n is None:
            refus[motif] = refus.get(motif, 0) + 1
            continue
        h[cip] = [n, 'o', annee_verification(e['tags'])]
    return h, refus, illisibles


def comparer(sem_e, sem_o):
    """'identique' | 'ecart30' (30 min au plus sur chaque bord) | 'different'."""
    if sem_e == sem_o:
        return 'identique'
    if sorted(sem_e) != sorted(sem_o):
        return 'different'
    for j in sem_e:
        a, b = sem_e[j], sem_o[j]
        if len(a) != len(b):
            return 'different'
        for (d1, f1), (d2, f2) in zip(a, b):
            if abs(d1 - d2) > 30 or abs(f1 - f2) > 30:
                return 'different'
    return 'ecart30'


# ───────────────────────── lecture des fichiers ─────────────────────────

def _json_apres(chemin, marque):
    s = open(chemin, encoding='utf-8').read()
    i = s.index('{', s.index(marque))
    return json.loads(s[i:s.rindex('}') + 1])


def lire_h(chemin):
    """Table h d'un fichier window.HORAIRES_OFFICINES={meta:{...},h:{...}}; (clés non guillemetées : on ne lit que h)."""
    s = open(chemin, encoding='utf-8').read()
    i = s.index(',h:{') + 3
    return json.loads(s[i:s.rindex('}')])


def lire_osm(chemin):
    out = []
    for x in json.load(open(chemin, encoding='utf-8')).get('elements', []):
        lat = x.get('lat', (x.get('center') or {}).get('lat'))
        lng = x.get('lon', (x.get('center') or {}).get('lon'))
        tags = x.get('tags')
        if lat is None or lng is None or not isinstance(tags, dict):
            continue
        out.append({'id': '%s/%s' % (x.get('type'), x.get('id')), 'lat': lat, 'lng': lng, 'tags': tags})
    return out


SOURCE_OSM = """Source : OpenStreetMap, © les contributeurs OpenStreetMap, licence ODbL (https://www.openstreetmap.org/copyright).
Téléchargement du 01/12/2026 par l'API Overpass :
  osm-OPS.json : serveur overpass-api.de (zone des tournées Ouest Pharma Services)
  osm-CPR.json : serveur maps.mail.ru/osm/tools/overpass (zone des tournées Comptoir Pharmaceutique du Rhône) — le premier serveur était saturé
Requête : nwr["amenity"="pharmacy"](bbox); out center tags;   (bbox = zone des arrêts de l'établissement, marge 0,02 degré)
Contenu : toutes les pharmacies OpenStreetMap de la zone (nom, téléphone, horaires d'ouverture, date de vérification quand elle existe).
Licence : ODbL. Obligation : afficher l'attribution « © les contributeurs OpenStreetMap, licence ODbL » partout où les horaires issus d'OpenStreetMap sont montrés.
Utilisé par : horaires_osm.py (dépôt jarvis-app) -> horaires-officines.js (source « o » ; la source « e » = pages Giphar/Elsie, dossier enseignes/).
Ces données sont de saisie bénévole : un horaire peut être périmé. Ce dossier est hors dépôt : ne pas le versionner.
"""


def main():
    # tournées
    d = _json_apres(TOURNEES, 'TOURNEES_ECRAN')
    carte = _json_apres(CARTE, 'window.PHARMA_FR=')
    P = {str(p[13]): p for p in carte['p']}
    ens = lire_h(ENSEIGNES)
    groupes = {}      # (etab, 'cliente'|'prospect') -> set de CIP
    pos_tournee = {}  # cip -> (lat, lng, nom)
    bbox = {}
    for t in d['tournees'].values():
        e = t.get('etab') or 'OPS'
        for a in t['arrets']:
            c = str(a['id'])
            groupes.setdefault((e, 'cliente'), set()).add(c)
            pos_tournee[c] = (a.get('lat'), a.get('lng'), a.get('nom'))
            b = bbox.setdefault(e, [90, 180, -90, -180])
            b[0], b[1], b[2], b[3] = min(b[0], a['lat']), min(b[1], a['lng']), max(b[2], a['lat']), max(b[3], a['lng'])
        for p in t.get('prospects') or []:
            c = str(p[0])
            groupes.setdefault((e, 'prospect'), set()).add(c)
            pos_tournee.setdefault(c, (p[1], p[2], None))
    bbox = {e: [round(b[0] - 0.02, 3), round(b[1] - 0.02, 3), round(b[2] + 0.02, 3), round(b[3] + 0.02, 3)] for e, b in bbox.items()}
    cips = set().union(*groupes.values())
    clientes = set().union(*[v for (e, r), v in groupes.items() if r == 'cliente'])

    # OSM (deux zones, dédoublonné)
    elements, vus = [], set()
    for e in ('OPS', 'CPR'):
        for x in lire_osm('%s/osm-%s.json' % (OSM_DIR, e)):
            if x['id'] not in vus:
                vus.add(x['id'])
                elements.append(x)

    def cible(c):
        p = P.get(c)
        if p:
            return {'lat': p[0], 'lng': p[1], 'tel': p[9], 'nom': p[6]}
        la, ln, nom = pos_tournee.get(c, (None, None, None))
        return {'lat': la, 'lng': ln, 'tel': '', 'nom': nom}

    def dans_zone(lat, lng):
        return any(b[0] <= lat <= b[2] and b[1] <= lng <= b[3] for b in bbox.values())

    # points de la carte dans les zones avec une chaîne d'enseigne lisible : pour le contrôle de fraîcheur
    fraicheur_pts = {c for c, p in P.items() if c in ens and lire_horaires(ens[c]) is not None and dans_zone(p[0], p[1])}
    univers = {c: cible(c) for c in (cips | fraicheur_pts)}
    liens, ambigus = rapprocher(univers, elements)
    h, refus, ens_illisibles = fusionner(sorted(cips), ens, liens)

    # contrôle de fraîcheur
    fr = {'identique': 0, 'ecart30': 0, 'different': 0, 'osm_refusee': 0, 'sans_osm': 0}
    for c in fraicheur_pts:
        e = liens.get(c)
        brute = e['tags'].get('opening_hours') if e else None
        if not brute:
            fr['sans_osm'] += 1
            continue
        n, _ = normaliser(brute)
        if n is None:
            fr['osm_refusee'] += 1
            continue
        fr[comparer(lire_horaires(ens[c]), lire_horaires(n))] += 1
    fr['comparees'] = fr['identique'] + fr['ecart30'] + fr['different']

    # refus parmi tous les rapprochés (pour comparer à la mesure) et parmi les officines des tournées sans enseigne
    refus_tous = {}
    for c in cips:
        e = liens.get(c)
        if e and e['tags'].get('opening_hours'):
            n, m = normaliser(e['tags']['opening_hours'])
            if n is None:
                refus_tous[m] = refus_tous.get(m, 0) + 1

    # écriture
    os.makedirs(SORTIE_DIR, exist_ok=True)
    meta = ('meta:{sources:[{c:"e",nom:"pages des enseignes Giphar et Elsie Santé (alltheplaces, 21/11/2026, CC-0)"},'
            '{c:"o",nom:"OpenStreetMap, © les contributeurs OpenStreetMap, licence ODbL",date:"%s"}],date:"%s",n:%d}') % (DATE, DATE, len(h))
    corps = json.dumps(dict(sorted(h.items())), ensure_ascii=False, separators=(',', ':'))
    with open(SORTIE, 'w', encoding='utf-8') as fh:
        fh.write('window.HORAIRES_OFFICINES={%s,h:%s};\n' % (meta, corps))
    os.chmod(SORTIE, 0o600)
    taille = os.path.getsize(SORTIE)
    # relecture : chaque chaîne écrite repasse le lecteur
    assert all(lire_horaires(v[0]) is not None for v in h.values())

    os.makedirs(COPIE_OSM, exist_ok=True)
    for e in ('OPS', 'CPR'):
        shutil.copyfile('%s/osm-%s.json' % (OSM_DIR, e), '%s/osm-%s.json' % (COPIE_OSM, e))
    with open(COPIE_OSM + '/SOURCE.txt', 'w', encoding='utf-8') as fh:
        fh.write(SOURCE_OSM)

    # totaux
    def compte(ens_cips):
        n = len(ens_cips)
        e_ = sum(1 for c in ens_cips if c in h and h[c][1] == 'e')
        o_ = sum(1 for c in ens_cips if c in h and h[c][1] == 'o')
        return n, e_, o_, e_ + o_
    annees = {}
    for v in h.values():
        if v[1] == 'o':
            annees[v[2]] = annees.get(v[2], 0) + 1
    cips_ambigus = {c for v in ambigus.values() for c in v if c in cips}
    prospects_seuls = cips - clientes
    S = {
        'cips': len(cips), 'clientes': len(clientes), 'prospects_seuls': len(prospects_seuls),
        'total': compte(cips), 'clientes_t': compte(clientes), 'prospects_t': compte(prospects_seuls),
        'groupes': {'%s %s' % (e, r): compte(v) for (e, r), v in sorted(groupes.items())},
        'refus_sans_enseigne': refus, 'refus_tous_rapproches': refus_tous,
        'ambigus_elements': len(ambigus), 'ambigus_cip_tournees': len(cips_ambigus),
        'ens_illisibles': ens_illisibles, 'fraicheur': fr, 'fraicheur_points': len(fraicheur_pts),
        'taille': taille, 'annees': dict(sorted(annees.items())), 'bbox': bbox,
        'elements_osm': len(elements), 'rapproches_tournees': sum(1 for c in cips if c in liens),
        'rapproches_avec_horaires': sum(1 for c in cips if c in liens and liens[c]['tags'].get('opening_hours')),
    }
    ecrire_rapport(S)
    print(json.dumps(S, ensure_ascii=False, indent=1))


def ecrire_rapport(S):
    def l3(t):
        return 'tournées %d · enseigne %d · OSM %d · total %d' % t
    L = ['# Horaires des officines des tournées — données du 01/12/2026', '',
         'Commande : `/usr/bin/python3 ' + os.path.abspath(__file__) + '`', '',
         'Fichier écrit (hors dépôt, droits 600) : `' + SORTIE + '` (%d octets). Copie des fichiers OpenStreetMap + SOURCE.txt : `%s`.' % (S['taille'], COPIE_OSM), '',
         '## Totaux',
         '- CIP des tournées : %d (clientes %d, prospects qui ne sont pas clientes %d).' % (S['cips'], S['clientes'], S['prospects_seuls']),
         '- Avec horaires, tous CIP : ' + l3(S['total']),
         '- Clientes : ' + l3(S['clientes_t']),
         '- Prospects (hors clientes) : ' + l3(S['prospects_t']),
         '', '## Par établissement (une officine peut figurer dans deux lignes si elle est dans deux tournées)']
    for k, t in S['groupes'].items():
        L.append('- %s : %s' % (k, l3(t)))
    L += ['', '## Rapprochement OpenStreetMap',
          '- Éléments OSM lus (OPS + CPR, dédoublonnés) : %d.' % S['elements_osm'],
          '- CIP des tournées rapprochés d\'un élément : %d, dont avec horaires OSM : %d.' % (S['rapproches_tournees'], S['rapproches_avec_horaires']),
          '- Éléments ambigus (rapprochés de deux CIP différents, gardés pour aucun) : %d éléments ; CIP de tournées touchés : %d.' % (S['ambigus_elements'], S['ambigus_cip_tournees']),
          '- Chaînes d\'enseigne non comprises par le lecteur (retombent sur OSM) : %d.' % S['ens_illisibles'],
          '', '## Chaînes OSM refusées (l\'officine reste « inconnue »), par motif',
          'Parmi les officines des tournées sans chaîne d\'enseigne :']
    L += ['- %s : %d' % (m, n) for m, n in sorted(S['refus_sans_enseigne'].items(), key=lambda q: -q[1])] or ['- aucun']
    L += ['Parmi tous les CIP des tournées rapprochés (avec ou sans enseigne) :']
    L += ['- %s : %d' % (m, n) for m, n in sorted(S['refus_tous_rapproches'].items(), key=lambda q: -q[1])] or ['- aucun']
    fr = S['fraicheur']
    L += ['', '## Contrôle de fraîcheur d\'OpenStreetMap (face aux pages d\'enseigne)',
          'Points de la carte nationale dans les deux zones avec une chaîne d\'enseigne : %d. Parmi eux : comparables (chaîne OSM rapprochée et comprise) : %d ; sans horaires OSM rapprochés : %d ; chaîne OSM refusée : %d.' % (S['fraicheur_points'], fr['comparees'], fr['sans_osm'], fr['osm_refusee']),
          '- semaine identique : %d' % fr['identique'],
          '- écart de 30 min au plus sur chaque bord (non identique) : %d' % fr['ecart30'],
          '- différent : %d' % fr['different'],
          '', '## Années de vérification OSM (check_date:opening_hours, sinon check_date ; 0 = aucune date)']
    L += ['- %s : %d' % (a, n) for a, n in S['annees'].items()]
    L += ['', 'Zones (degrés, sud-ouest / nord-est) : ' + json.dumps(S['bbox'])]
    with open(RAPPORT, 'w', encoding='utf-8') as fh:
        fh.write('\n'.join(L) + '\n')


if __name__ == '__main__':
    main()
