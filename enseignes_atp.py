# -*- coding: utf-8 -*-
"""Enseignes Giphar / Elsie Santé comme source de GROUPEMENT et d'HORAIRES (01/12/2026).

Source : alltheplaces (robots giphar_fr et elsie_sante_fr), passage du 21/11/2026, licence CC-0.
Fichiers hors dépôt : /Users/williammorel/JARVIS/GROUPEMENTS/data/enseignes/ (constante, option --enseignes).

Ce module est importé par enrichir_pharma_fr.py ; il ne lit ni n'écrit la carte lui-même.

Rapprochement fiche d'enseigne -> point de la carte, dans cet ordre :
  (a) téléphone normalisé à 10 chiffres, porté par UN SEUL point de la carte, même département ;
  (b) sinon code postal + nom normalisé, clé portée par UN SEUL point ;
  (c) sinon non retrouvée.
Un point ne reçoit qu'UNE fiche : si deux fiches tombent sur le même point, aucune n'est gardée (comptées).

Règle de remplissage (choix de Will, 01/12/2026) : on ne remplit QUE le groupement « — ».
Un groupement déjà rempli et différent n'est jamais touché : la ligne va dans la liste de contrôle.

Python 3.9, openpyxl seulement pour la liste de contrôle.
"""
import json
import os
import re
import unicodedata

ENSEIGNES = (
    # (fichier, nom du groupement dans la carte, libellé de l'enseigne)
    ('giphar_fr.geojson', 'Giphar', 'Giphar'),
    ('elsie_sante_fr.geojson', 'Elsie Groupe', 'Elsie Santé'),
)

_STOP = ('PHARMACIE', 'PHARMACIES', 'PHARMA', 'PHIE', 'PHIES', 'GRANDE', 'DE', 'DU',
         'DES', 'LA', 'LE', 'LES', 'L', 'D', 'SARL', 'SELARL', 'SELAS', 'SNC', 'EURL')
# mots de l'enseigne, retirés du nom des deux côtés (« … - Elsie Santé », « Giphar … »)
_STOP_ENSEIGNE = ('GIPHAR', 'ELSIE', 'SANTE')


# ── mêmes règles que enrichir_pharma_fr.py (recopiées : ce module est importé par lui, pas l'inverse) ──

def name_key(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^A-Z0-9 ]', ' ', s.upper())
    return ' '.join(t for t in s.split() if t and t not in _STOP and t not in _STOP_ENSEIGNE)


def cp5(s):
    d = re.sub(r'[^0-9]', '', str(s or ''))
    return d.zfill(5)[:5] if d else ''


def tel_key(s):
    """Téléphone normalisé (10 chiffres, 0033/+33 -> 0)."""
    d = re.sub(r'[^0-9]', '', str(s or ''))
    if d.startswith('33') and len(d) == 11:
        d = '0' + d[2:]
    if d.startswith('0033'):
        d = '0' + d[4:]
    return d if len(d) == 10 else ''


# ── lecture des fiches ──

def charger_fiches(dossier):
    """Liste de fiches {src, groupement, enseigne, nom, tel, cp, ville, rue, horaires, page, nk}."""
    out = []
    for fichier, groupement, libelle in ENSEIGNES:
        chemin = os.path.join(dossier, fichier)
        if not os.path.exists(chemin):
            raise SystemExit('ARRÊT : fichier d\'enseigne absent : ' + chemin)
        for f in json.load(open(chemin, encoding='utf-8'))['features']:
            pr = f.get('properties') or {}
            out.append({
                'src': fichier.split('.')[0],
                'groupement': groupement,
                'enseigne': libelle,
                'nom': (pr.get('name') or '').strip(),
                'tel': tel_key(pr.get('phone')),
                'cp': cp5(pr.get('addr:postcode')),
                'ville': (pr.get('addr:city') or '').strip(),
                'rue': (pr.get('addr:street_address') or '').strip(),
                'horaires': (pr.get('opening_hours') or '').strip(),
                'page': (pr.get('website') or pr.get('@source_uri') or '').strip(),
            })
    for x in out:
        x['nk'] = name_key(x['nom'])
    return out


# ── rapprochement ──

def rapprocher(P, fiches):
    """Renvoie (liens, stats). liens = liste de (fiche, indice du point, méthode) SANS collision."""
    par_tel, par_nom = {}, {}
    for i, p in enumerate(P):
        t = tel_key(p[9])
        if t:
            par_tel.setdefault(t, []).append(i)
        k = (cp5(p[8]), name_key(p[6]))
        if k[1]:
            par_nom.setdefault(k, []).append(i)
    candidats = []          # (fiche, idx, méthode)
    stats = {}
    for fi in fiches:
        s = stats.setdefault(fi['src'], {'fiches': 0, 'tel': 0, 'nom': 0, 'non_retrouvees': 0,
                                         'collisions_fiches': 0})
        s['fiches'] += 1
        trouve = None
        c = par_tel.get(fi['tel']) if fi['tel'] else None
        if c and len(c) == 1 and cp5(P[c[0]][8])[:2] == fi['cp'][:2]:
            trouve = (c[0], 'téléphone')
        else:
            c = par_nom.get((fi['cp'], fi['nk'])) if fi['nk'] and fi['cp'] else None
            if c and len(c) == 1:
                trouve = (c[0], 'code postal + nom')
        if trouve:
            candidats.append((fi, trouve[0], trouve[1]))
        else:
            s['non_retrouvees'] += 1
    nb = {}
    for _, i, _ in candidats:
        nb[i] = nb.get(i, 0) + 1
    liens = []
    points_en_collision = set()
    for fi, i, m in candidats:
        s = stats[fi['src']]
        if nb[i] > 1:
            s['collisions_fiches'] += 1
            points_en_collision.add(i)
            continue
        s['tel' if m == 'téléphone' else 'nom'] += 1
        liens.append((fi, i, m))
    for s in stats.values():
        s['retrouvees'] = s['tel'] + s['nom']
    stats['_points_en_collision'] = len(points_en_collision)
    return liens, stats


def appliquer(P, grp_l, liens):
    """Règle de remplissage. Ne modifie QUE P[i][3] des points « — ».
    Renvoie (compteurs par enseigne, liste des désaccords)."""
    idx_g = {g: i for i, g in enumerate(grp_l)}
    cpt, desaccords = {}, []
    for fi, i, m in liens:
        c = cpt.setdefault(fi['src'], {'remplis': 0, 'memes': 0, 'desaccords': 0})
        p = P[i]
        actuel = grp_l[p[3]]
        if actuel == '—':
            if fi['groupement'] not in idx_g:
                idx_g[fi['groupement']] = len(grp_l)
                grp_l.append(fi['groupement'])
            p[3] = idx_g[fi['groupement']]
            c['remplis'] += 1
        elif actuel == fi['groupement']:
            c['memes'] += 1
        else:
            c['desaccords'] += 1
            desaccords.append((fi, i, m, actuel))
    return cpt, desaccords


# ── horaires : lecteur du format OpenStreetMap restreint ──

_JOURS = ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
_RE_PLAGE = re.compile(r'^(\d{2}):(\d{2})-(\d{2}):(\d{2})$')


def _minutes(h, m, fin=False):
    h, m = int(h), int(m)
    if m > 59 or h > 24 or (h == 24 and m != 0):
        return None
    return h * 60 + m


def lire_horaires(s):
    """Comprend : une ou plusieurs règles séparées par « ; », chacune « jours plages » ;
    jours = Mo..Su seuls ou en plage (Mo-Fr), séparés par des virgules ; plages = HH:MM-HH:MM séparées
    par des virgules, 24:00 admis. Renvoie {jour 0..6: [(début, fin) en minutes]} ou None si non comprise.
    Une règle plus loin dans la chaîne remplace les jours qu'elle nomme (règle OpenStreetMap)."""
    if not s or not isinstance(s, str):
        return None
    sem = {}
    for regle in s.split(';'):
        regle = regle.strip()
        m = re.match(r'^([A-Za-z,\-]+)\s+([0-9:,\-]+)$', regle)
        if not m:
            return None
        jours = []
        for morceau in m.group(1).split(','):
            if '-' in morceau:
                a, _, b = morceau.partition('-')
                if a not in _JOURS or b not in _JOURS:
                    return None
                ia, ib = _JOURS.index(a), _JOURS.index(b)
                if ia > ib:
                    return None
                jours += list(range(ia, ib + 1))
            elif morceau in _JOURS:
                jours.append(_JOURS.index(morceau))
            else:
                return None
        plages = []
        for pl in m.group(2).split(','):
            r = _RE_PLAGE.match(pl)
            if not r:
                return None
            d, f = _minutes(r.group(1), r.group(2)), _minutes(r.group(3), r.group(4))
            if d is None or f is None or f <= d:
                return None
            plages.append((d, f))
        for j in jours:
            sem[j] = plages
    return sem or None


def ouvert_a(sem, jour, heure, minute=0):
    t = heure * 60 + minute
    return any(d <= t < f for d, f in sem.get(jour, []))


def horaires_par_id(P, liens):
    """id JARVIS -> chaîne d'horaires (seulement les points rapprochés, chaîne comprise).
    Renvoie (dict, liste des écartées [(id, chaîne)], nb de fiches sans horaires)."""
    h, ecartees, sans = {}, [], 0
    for fi, i, m in liens:
        if not fi['horaires']:
            sans += 1
            continue
        _id = str(P[i][13])
        if lire_horaires(fi['horaires']) is None:
            ecartees.append((_id, fi['horaires']))
            continue
        h[_id] = fi['horaires']
    return h, ecartees, sans


def ecrire_horaires(chemin, h, source, date):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    meta = 'meta:{source:%s,date:%s,n:%d}' % (json.dumps(source, ensure_ascii=False), json.dumps(date), len(h))
    corps = json.dumps(dict(sorted(h.items())), ensure_ascii=False, separators=(',', ':'))
    with open(chemin, 'w', encoding='utf-8') as fh:
        fh.write('window.HORAIRES_OFFICINES={%s,h:%s};\n' % (meta, corps))
    return os.path.getsize(chemin)


def stats_horaires(h):
    """Nombre d'officines ouvertes le lundi à 10 h, le samedi à 15 h, et au moins une plage le dimanche."""
    lundi = samedi = dimanche = 0
    for v in h.values():
        sem = lire_horaires(v)
        if ouvert_a(sem, 0, 10):
            lundi += 1
        if ouvert_a(sem, 5, 15):
            samedi += 1
        if sem.get(6):
            dimanche += 1
    return {'avec_horaires': len(h), 'lundi_matin_10h': lundi, 'samedi_apres_midi_15h': samedi, 'dimanche': dimanche}


# ── liste de contrôle pour Will ──

LISEZ_MOI = [
    'Pharmacies dont le groupement n\'est pas le même dans JARVIS et sur la page de leur enseigne',
    '',
    'D\'où viennent les données',
    '  Les pages publiques des enseignes Giphar et Elsie Santé (leurs annuaires de pharmacies), relevées le 21/11/2026 par le projet libre alltheplaces (licence CC-0, utilisable sans restriction).',
    '  Chaque pharmacie de ces annuaires a été retrouvée dans la carte JARVIS par son téléphone, ou à défaut par son code postal et son nom.',
    '',
    'Ce qui a été rempli dans JARVIS',
    '  Seules les pharmacies qui n\'avaient AUCUN groupement dans JARVIS ont reçu « Giphar » ou « Elsie Groupe », selon l\'enseigne qui les publie.',
    '  Rien d\'autre n\'a été modifié : ni position, ni téléphone, ni nom.',
    '',
    'Pourquoi les pharmacies de la feuille « À vérifier » n\'ont pas été changées',
    '  Elles ont déjà un groupement dans JARVIS, différent de celui que l\'enseigne affiche. Deux explications possibles, et rien ne permet de trancher à distance :',
    '  1. La pharmacie vient de changer de groupement : JARVIS peut être à jour, la page de l\'enseigne pas encore (ou l\'inverse).',
    '  2. La page de l\'enseigne n\'est pas à jour, ou une même adresse a été confondue avec une autre pharmacie.',
    '  Une vérification d\'un appel ou d\'un coup d\'œil à la page de l\'enseigne (colonne « Page de l\'enseigne ») suffit. Les clientes sont en premier.',
    '',
    'Colonnes utiles',
    '  « Cliente » : la pharmacie est dans la liste des clients du CRM.',
    '  « Retrouvée par » : comment la pharmacie de l\'enseigne a été reliée à JARVIS. Le téléphone est plus sûr que le code postal + nom.',
    '  « Fermée selon JARVIS » : JARVIS la considère déjà fermée (retirée des cartes).',
    '',
    'Cette liste n\'est pas dans le dépôt du projet : elle reste sur le Mac.',
]


def ecrire_desaccords(chemin, P, desaccords, wml_ids, fermees):
    """Classeur pour Will : feuille « À vérifier » (clientes en premier) + feuille « Lisez-moi »."""
    import openpyxl
    from openpyxl.styles import Alignment, Font
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = 'À vérifier'
    ws.append(['Pharmacie', 'Ville', 'Code postal', 'Groupement dans JARVIS', 'Enseigne qui la publie',
               'Page de l\'enseigne', 'Cliente (oui/non)', 'Retrouvée par', 'Fermée selon JARVIS (oui/non)',
               'Id JARVIS'])
    lignes = []
    for fi, i, m, actuel in desaccords:
        p = P[i]
        _id = str(p[13])
        lignes.append([p[6], p[7], p[8], actuel, fi['enseigne'], fi['page'],
                       'oui' if _id in wml_ids else 'non', m,
                       'oui' if _id in fermees else 'non', _id])
    lignes.sort(key=lambda r: (r[6] != 'oui', r[3], r[2], r[0]))
    for r in lignes:
        ws.append(r)
    for c in ws[1]:
        c.font = Font(bold=True)
    for col, larg in zip('ABCDEFGHIJ', (38, 24, 12, 26, 18, 70, 12, 20, 16, 12)):
        ws.column_dimensions[col].width = larg
    ws.freeze_panes = 'A2'
    ws.auto_filter.ref = ws.dimensions
    lm = wb.create_sheet('Lisez-moi')
    for t in LISEZ_MOI:
        lm.append([t])
    lm.column_dimensions['A'].width = 150
    lm['A1'].font = Font(bold=True, size=13)
    for row in lm.iter_rows():
        row[0].alignment = Alignment(wrap_text=True, vertical='top')
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    wb.save(chemin)
    return len(lignes)
