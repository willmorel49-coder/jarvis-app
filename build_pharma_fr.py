# -*- coding: utf-8 -*-
"""Copilote — carte nationale des pharmacies par UGA.

Lit `Base France Décembre 2024.xlsx` (base nationale ~23 000 officines),
EXCLUT la Corse (dép. 20 / 2A / 2B), géocode par commune (BAN gratuit, cache
STATS/geocode_cache.json), éclate les points d'une même commune (jitter
déterministe) et écrit crm/v2/pharma-fr-data.js (window.PHARMA_FR, compact).

100% gratuit (BAN api-adresse.data.gouv.fr). Python 3.9, openpyxl.
"""
import openpyxl
import json
import os
import io
import re
import csv
import math
import time
import datetime
import unicodedata
import urllib.request

from pont_officines import code_officine  # une pharmacie = une fiche (05/10/2026)

ROOT = os.path.dirname(__file__)
SRC = os.path.join(ROOT, 'Base France Décembre 2024.xlsx')
# Mapping national pharmacie -> groupement (100 groupements, ~17 500 officines),
# hors dossier APP. Sert à remplir le groupement quand la Base France est vide.
GRP_MAP = os.path.join(ROOT, '..', 'GROUPEMENTS', 'data', 'output', 'pharmacies_par_groupement.xlsx')
# Registre national officiel FINESS (etalab). Sert à compléter les officines absentes
# de la Base France : Corse + Outre-mer (que la Base France n'inclut pas).
FINESS = os.path.join(ROOT, '..', 'GROUPEMENTS', 'data', 'finess', 'finess1.csv')
STATS = os.path.join(ROOT, 'STATS')
CACHE = os.path.join(ROOT, 'STATS', 'geocode_cache.json')
ADDR_CACHE = os.path.join(ROOT, 'STATS', 'geocode_addr_cache.json')  # adresse exacte -> [lat,lng]
OUT = os.path.join(ROOT, 'crm', 'v2', 'pharma-fr-data.js')
BAN = 'https://data.geopf.fr/geocodage/search/csv/'  # Géoplateforme IGN (remplace la BAN décommissionnée, mêmes colonnes)


def norm(s):
    return ' '.join(str(s or '').strip().upper().split())


_STOP = ('PHARMACIE', 'PHARMACIES', 'PHARMA', 'PHIE', 'PHIES', 'GRANDE', 'DE', 'DU',
         'DES', 'LA', 'LE', 'LES', 'L', 'D', 'SARL', 'SELARL', 'SELAS', 'SNC', 'EURL')


def name_key(s):
    """Nom normalisé pour matcher officine ↔ mapping groupement (accents/mots vides retirés)."""
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^A-Z0-9 ]', ' ', s.upper())
    return ' '.join(t for t in s.split() if t and t not in _STOP)


def cp5(s):
    d = re.sub(r'[^0-9]', '', str(s or ''))
    return d.zfill(5)[:5] if d else ''


# Établissements qui ne sont PAS des officines et polluent la Base France.
_PH_WORDS = ('PHARMACIE', 'PHARMACIES', 'PHIE', 'PHARMA', 'OFFICINE')
_NON_PH_KW = ('DENTAL', 'DENTAIRE', 'MATERIEL MEDICAL', 'OPTICIEN', 'LABORATOIRE',
              'VETERINAIRE', 'AUDIOPROTH', 'ORTHOPEDIE', 'EHPAD', 'CLINIQUE',
              'HOPITAL', 'MUTUELLE', 'GROSSISTE')
_NON_PH_IDS = {
    '2002843',  # BOTICINAL SERVICES : entité services d'un groupement, pas une officine
    # 27/11/2026, choix de Will (« les écarter de la base ») : 37 points relus nom par nom, aucun client — dépôts de
    # grossistes, matériel médical, parapharmacies, cabinets. GARDÉS : les « CABINET MEDICAL » de la série 265xxxx
    # (médecins propharmaciens : îles, villages sans pharmacie) et les noms ambigus (CAP SANTE, MYSANTE, DOMICILE…).
    '2002904',  # ALLIANCE HEALTHCARE, CHAURAY,
    '2001353',  # ALLIANCE HEALTHCARE, LES SORINIERES,
    '2002934',  # ALLIANCE HEALTHCARE, SOYAUX,
    '2006733',  # ALLIANCE HEALTHCARE REPARTITION, DRANCY,
    '2003655',  # ALLIANCE HEALTHCARE REPARTITION, MARSEILLE,
    '2006324',  # ALLIANCE HEALTHCARE REPARTITION, MONTAGNY,
    '2014018',  # ALLIANCE HEALTHCARE REPARTITION, SORIGNY,
    '2004789',  # ALLIANCE SANTE, SEMOY,
    '2004913',  # ALLOGA FRANCE, GLISY,
    '2013394',  # AMD LA PLATEFORME MEDICALE, BOIS D ARCY,
    '2006990',  # BRESSE BUGEY JURA REPARTITION, OYONNAX,
    '2013024',  # CABINET INFIRMIER, NICE,
    '2014272',  # CABINET MEDICAL, PARIS,
    '2002760',  # CERP BRETAGNE ATLANTIQUE, MONTIERCHAUME,
    '2005686',  # CERP BRETAGNE ATLANTIQUE, SAINTES,
    '2009393',  # CERP BRETAGNE ATLANTIQUE, ST SYMPHORIEN,
    '2001532',  # CERP RHIN RHONE MEDITERRANEE, CEBAZAT,
    '2004562',  # CERP RHIN RHONE MEDITERRANEE, LA VALETTE DU VAR,
    '2007078',  # CERP RHIN RHONE MEDITERRANEE, LA VERPILLIERE,
    '2005311',  # CERP RHIN RHONE MEDITERRANEE, METZ,
    '2006376',  # ILYAN MEDICAL, STRASBOURG,
    '2013026',  # ILYAN MEDICAL, STRASBOURG,
    '2014931',  # MAZERAN MEDICAL HEALTHCARE, BEZIERS,
    '2009510',  # MEDIANE REPARTITION, CARCASSONNE,
    '2824597',  # MEDICOR, LOGNES,
    '2013453',  # MEDICOR INTERNATIONAL FRANCE, MONTASTRUC LA CONSEILL,
    '2004854',  # MEDSUPPLY INTERNATIONAL, COIGNIERES,
    '2012747',  # MEGAPARA, FACHES THUMESNIL,
    '2007489',  # MEGAPARA, MAUBEUGE,
    '2007057',  # ORTHODEP, MACON,
    '2006337',  # OVESCO ENDOSCOPY FRANCE SAS, MALAKOFF,
    '2014260',  # PARA TO BE, VINCENNES,
    '2013680',  # PARAPARF, LE BROC,
    '2008524',  # PHOENIX OCP, ST OUEN SUR SEINE,
    '2014615',  # PHOENIX OCP BAYONNE, ST MARTIN DE SEIGNANX,
    '2005288',  # PHOENIX OCP REPARTITION, BAULE,
    '2015135',  # WINKOO MEDICAL, MARSEILLE,
}


def is_non_pharmacy(name, _id):
    if str(_id or '').strip() in _NON_PH_IDS:
        return True
    n = ''.join(c for c in unicodedata.normalize('NFD', str(name or '')) if unicodedata.category(c) != 'Mn').upper()
    if any(w in n for w in _PH_WORDS):
        return False                        # a « pharmacie/officine » dans le nom -> vraie officine
    return any(b in n for b in _NON_PH_KW)  # sinon : intrus seulement si mot-clé non-officine


def grp_canon(s):
    """Clé de fusion d'un nom de groupement (casse/accents/ponctuation ignorés)."""
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn')
    return re.sub(r'[^A-Z0-9]', '', s.upper())


def load_groupement_map():
    """Renvoie (lookup, canon) :
    - lookup : (cp, nom normalisé) -> groupement (match unique seulement, clés ambigües ignorées) ;
    - canon  : clé canon -> libellé propre (titres du mapping), pour fusionner
      « APOTHERA » (Base France) et « Apothera » (mapping) en un seul groupement."""
    if not os.path.exists(GRP_MAP):
        print('  [grp] mapping absent :', GRP_MAP)
        return {}, {}
    try:
        wb = openpyxl.load_workbook(GRP_MAP, read_only=True, data_only=True)
    except Exception as e:
        print('  [grp] erreur lecture mapping :', e)
        return {}, {}
    acc = {}
    canon = {}
    for ws in wb.worksheets:
        if ws.title == 'Sommaire':
            continue
        canon.setdefault(grp_canon(ws.title), ws.title)
        it = ws.iter_rows(values_only=True)
        next(it, None)
        for r in it:
            nom = r[0] if len(r) > 0 else ''
            cp = r[3] if len(r) > 3 else ''
            nk, cc = name_key(nom), cp5(cp)
            if nk and cc:
                acc.setdefault((cc, nk), set()).add(ws.title)
    wb.close()
    out = {k: next(iter(v)) for k, v in acc.items() if len(v) == 1}
    print('  [grp] mapping : %d clés uniques (%d ambigües ignorées), %d groupements'
          % (len(out), sum(1 for v in acc.values() if len(v) > 1), len(canon)))
    return out, canon


def load_finess_suppl(bf_keys, grpmap, grpcanon):
    """Officines FINESS (cat 620) absentes de la Base France, restreint à la CORSE
    (France métropolitaine). L'Outre-mer est volontairement exclu. Renvoie des tuples
    pharma (name, tit, ville, cp, uga, grp, seg, tel, mail, comm, ca, id) + communes."""
    if not os.path.exists(FINESS):
        print('  [finess] fichier absent :', FINESS)
        return [], {}
    csv.field_size_limit(10 ** 7)
    out, need = [], {}
    seen = set()
    with open(FINESS, encoding='utf-8', errors='ignore') as f:
        for row in csv.reader(f, delimiter=';'):
            if len(row) < 19 or row[0] != 'structureet' or row[18].strip() != '620':
                continue
            m = re.match(r'\s*(\d{5})\s+(.*)', row[15] or '')
            if not m:
                continue
            cp = m.group(1)
            if cp[:2] not in ('20', '2A', '2B'):
                continue  # France métropolitaine = métropole + Corse seulement (pas l'Outre-mer)
            rs = (row[3] or row[4] or '').strip()
            key = (cp, name_key(rs))
            if not rs or key in bf_keys or key in seen:
                continue  # déjà dans la Base France ou doublon FINESS
            seen.add(key)
            ville = norm(m.group(2))
            if not ville:
                continue
            grp = grpmap.get((cp, name_key(rs)), '')
            if grp:
                grp = grpcanon.get(grp_canon(grp), grp)
            grp = grp or '—'
            tel = str(row[16] or '').strip() if len(row) > 16 else ''
            out.append((rs[:40], '', ville, cp, '', grp, 'Prospect', tel, '', '', 0, str(row[1] or '').strip()))
            need[(ville, cp)] = None
    print('  [finess] complément Corse : %d officines ajoutées' % len(out))
    return out, need


def is_corse(cp):
    cp = str(cp or '').strip()
    return cp[:2] in ('20', '2A', '2B')


def load_cache():
    try:
        return json.load(open(CACHE, encoding='utf-8'))
    except Exception:
        return {}


def wml_commercials():
    """ID officine (CRM) -> commercial + CA. Nos clients réseau, comme la carte secteur."""
    path = os.path.join(ROOT, 'crm', 'v2', 'wml-officines-data.js')
    comm, ca = {}, {}
    try:
        txt = open(path, encoding='utf-8').read()
    except Exception:
        return comm, ca
    for obj in re.findall(r'\{[^{}]*\}', txt):
        mid = re.search(r'"id":"?([\w-]+)"?', obj)
        if not mid:
            continue
        mc = re.search(r'"comms":\[\s*"([^"]+)"', obj)
        mca = re.search(r'"ca":(\d+)', obj)
        if mc:
            comm[mid.group(1)] = mc.group(1)
        if mca:
            ca[mid.group(1)] = int(mca.group(1))
    return comm, ca


def load_addresses():
    """TIRCODE (CIP) -> 'rue, cp ville' depuis les fichiers STATS *_geolocalisation_*.xlsx."""
    import glob
    out = {}
    for path in glob.glob(os.path.join(STATS, '*_geolocalisation_*.xlsx')):
        try:
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
        except Exception:
            continue
        ws = wb.active
        it = ws.iter_rows(values_only=True)
        hdr = [str(c) for c in next(it)]
        ix = {h: i for i, h in enumerate(hdr)}
        def g(r, k):
            i = ix.get(k)
            return str(r[i]).strip() if (i is not None and i < len(r) and r[i] is not None) else ''
        for r in it:
            code = g(r, 'TIRCODE')
            if not code:
                continue
            code, ancien = code_officine(code)
            if ancien and code in out:   # le compte d'avant reprise ne remplace pas la fiche
                continue
            rue = g(r, 'ADRL3') or g(r, 'ADRL2') or g(r, 'ADRL1')
            cp = g(r, 'ADRCODEPOSTAL').zfill(5) if g(r, 'ADRCODEPOSTAL') else ''
            ville = g(r, 'ADRVILLE')
            if rue and (cp or ville):
                out[code] = (rue + ', ' + cp + ' ' + ville).strip(' ,')
        wb.close()
    return out


def ban_addr_bulk(rows):
    """rows = list of (id, adresse). Renvoie {id:(lat,lng)} via BAN CSV (adresse exacte)."""
    out = {}
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(['id', 'adresse'])
    for i, a in rows:
        w.writerow([i, a])
    body = buf.getvalue().encode('utf-8')
    boundary = '----banjarvisA'
    parts = []
    for name, val in [('columns', 'adresse')]:
        parts += ['--' + boundary, 'Content-Disposition: form-data; name="%s"' % name, '', val]
    parts += ['--' + boundary, 'Content-Disposition: form-data; name="data"; filename="a.csv"', 'Content-Type: text/csv', '']
    payload = ('\r\n'.join(parts) + '\r\n').encode('utf-8') + body + ('\r\n--' + boundary + '--\r\n').encode('utf-8')
    req = urllib.request.Request(BAN, data=payload, headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
    with urllib.request.urlopen(req, timeout=180) as r:
        txt = r.read().decode('utf-8', 'ignore')
    for row in csv.DictReader(io.StringIO(txt)):
        try:
            lat = float(row['latitude']); lng = float(row['longitude']); sc = float(row.get('result_score') or 0)
        except (ValueError, TypeError, KeyError):
            continue
        if sc >= 0.4:
            out[row['id']] = (round(lat, 5), round(lng, 5))
    return out


# 30/10/2026 — 12 officines placées à tort à des centaines de km (adresse mal géocodée) ;
# position officielle FINESS recoupée par le géocodeur IGN, sauf 2013703 (pas de fiche FINESS :
# centre de la commune). Clé = ID officine (texte). Sans cette table, une régénération les remettrait.
POSITIONS_CORRIGEES = {
    '2097723': (43.81847, 4.34443),   # PHARMACIE NIMES ETOILE, Nîmes
    '2063212': (45.24728, 4.6661),    # PHARMACIE BEL AIR, Annonay
    '2117739': (45.11525, 5.75763),   # PHARMACIE DE L ENCLOS, Jarrie
    '2030648': (45.75085, 3.12365),   # Aubière
    '2020069': (47.38133, 0.70514),   # Tours
    '2022422': (47.21173, -1.65279),  # Saint-Herblain
    '2135433': (48.83349, -1.56786),  # Granville
    '2013703': (45.0222, 5.05055),    # PHARMACIE KENNEDY, Bourg-de-Péage (centre de la commune)
    '2009541': (43.08561, 0.56805),   # Montréjeau
    '2261952': (47.21142, -1.61629),  # Saint-Herblain
    '2145331': (47.6472, -2.72487),   # Séné
    '2265983': (47.89118, -2.83452),  # Locminé
    # 24/11/2026 — 22 officines Essentiels Pharma (bloc T10 de l'écran Tournées) : sans adresse exacte, elles étaient posées au centre
    # de leur commune ou en spirale autour (jusqu'à 3,3 km d'écart ; deux d'entre elles au même point à Angers). Position officielle
    # FINESS du 12/05/2026 (lignes geolocalisation, Lambert 93 converti), contrôlée au géocodeur IGN sur deux adresses.
    '2024173': (47.46514, -0.59552),  # PHARMACIE DE L HORLOGE, 49000 Angers
    '2132516': (47.48843, -0.54373),  # GRANDE PHARMACIE, 49100 Angers
    '2024346': (47.47214, -0.542),  # NOUVELLE PHARMACIE PIERRE LISE, 49100 Angers
    '2000899': (47.47132, -0.55452),  # PHARMACIE DES HALLES, 49100 Angers
    '2279818': (47.42074, -0.61046),  # PHARMACIE DE BOUCHEMAINE, 49080 Bouchemaine
    '2247587': (47.47326, -0.5499),  # GRANDE PHARMACIE DU PILORI, 49100 Angers
    '2263530': (47.46458, -0.5578),  # PHARMACIE PICHARD, 49100 Angers
    '2132542': (47.46689, -0.59369),  # NOUVELLE PHARMACIE GRAND MAINE, 49000 Angers
    '2132741': (47.46689, -0.55757),  # PHARMACIE LE GALL, 49100 Angers
    '2132799': (47.47546, -0.54946),  # PHARMACIE DE L UNIVERSITE, 49100 Angers
    '2024084': (47.45599, -0.401),  # PHARMACIE DE L AUTHION, 49800 Loire Authion
    '2279142': (47.26224, -0.09099),  # PHARMACIE DU THOUET, 49400 Saumur — 27/11/2026 : 51 bd du Maréchal de Lattre de Tassigny
                                      # à l'Adresse nationale ; la fiche FINESS n'était placée qu'au centre de Saumur (1,2 km)
    '2134576': (47.61549, -0.46388),  # PHARMACIE DES ERABLES, 49125 Tierce
    '2183162': (48.01208, 0.20562),  # PHIE DE LA CROIX DE PIERRE, 72000 Le Mans
    '2139108': (48.0624, -0.75499),  # PHARMACIE LAVAL MURAT, 53000 Laval
    '2138827': (47.82872, -0.70097),  # PHARMACIE DESJOBERT, 53200 Chateau Gontier Sur Mayenn
    '2252246': (47.21616, -1.68559),  # PHARMACIE DE LA LIBERATION, 44220 Coueron
    '2128049': (47.16498, -1.48374),  # PHARMACIE DU CHENE, 44120 Vertou
    '2126298': (47.22725, -1.56952),  # PHARMACIE DES HAUTS PAVES, 44000 Nantes
    '2125776': (47.24486, -1.5335),  # PHARMACIE DE L ERAUDIERE, 44300 Nantes
    '2041251': (46.97838, -0.20385),  # PHARMACIE DES CAPUCINS, 79100 Thouars
    # 28/11/2026 — 9 officines posées au point d'une AUTRE pharmacie (son lien carte désignait la fiche d'une voisine) alors que leur
    # étude de zone ouvre la bonne fiche (preuves : ~/JARVIS/ETUDES-ZONE/enrichie-2026-11-27/I-index-france/jarvis-fin/corrections-index.json,
    # corrections-lot3.json ; contrôle controle_carte_index.py). Position = point officiel FINESS de la fiche de l'étude.
    '2203094': (48.97575, 2.03149),   # PHARMACIE DU CENTRE, Chanteloup-les-Vignes (780006011 ; était sur Andrésy)
    '2012792': (48.9308, 2.28305),    # PHARMACIE DU METRO LES COURTILLES, Asnières (920008315 ; était sur l'autre Pharmacie du Métro)
    '2281298': (45.76298, 5.00225),   # PHARMACIE DU CENTRE, Meyzieu (690016316 ; était sur Jonage)
    '2223461': (48.69424, 2.29583),   # PHARMACIE DU CENTRE, Longjumeau (910009851 ; était sur Ballainvilliers)
    '2039331': (48.50938, 2.6067),    # PHARMACIE DU CENTRE, Dammarie-les-Lys (770006195 ; était sur Centre Ville)
    '2260875': (43.31944, 5.40055),   # PHARMACIE DE LA MARIE (Penelet), Marseille 13013 (130029887 ; inversée avec 2072782)
    '2072782': (43.33141, 5.43316),   # PHARMACIE LA MARIE (Veillard), Marseille 13013 (130029952 ; inversée avec 2260875)
    '2263614': (48.84102, 2.37376),   # PHARMACIE DE BERCY, 30 quai de la Rapée, Paris 12 (750022204 ; était sur la Grande Pharmacie de Bercy)
    '2064991': (49.77737, 4.69752),   # PHARMACIE DE WARCQ (nom JARVIS « Barbaise »), Warcq (080009186, même téléphone ; était sur Prix-lès-Mézières)
    '2133331': (47.04613, -0.87539),  # PHARMACIE QUILLET CA VAN, 49300 Cholet
}


def positions_reelles():
    """27/11/2026 — {id:(lat,lng)} des officines reliées avec certitude à leur fiche FINESS (positions_reelles.py,
    choix de Will « toute la France »). Fichier versionné : s'il manque, on s'arrête plutôt que de remettre
    18 000 officines au centre de leur commune sans rien dire."""
    chemin = os.path.join(ROOT, 'positions_reelles.json')
    if not os.path.exists(chemin):
        raise SystemExit('ARRÊT : positions_reelles.json absent (lancer positions_reelles.py)')
    pos = json.load(open(chemin, encoding='utf-8'))['pos']
    return {k: tuple(v) for k, v in pos.items()}


def fermetures_carte():
    """27/11/2026 — identifiants des officines fermées retirées de toutes les cartes (fermetures_carte.json, choix de Will
    « Retirer de la carte » : fiche et recherche gardées). Fichier versionné : s'il manque, on s'arrête plutôt que de remettre
    des pharmacies fermées sur les cartes sans rien dire."""
    chemin = os.path.join(ROOT, 'fermetures_carte.json')
    if not os.path.exists(chemin):
        raise SystemExit('ARRÊT : fermetures_carte.json absent')
    return sorted(json.load(open(chemin, encoding='utf-8'))['officines'])


def exact_coords():
    """{id:(lat,lng)} — adresse exacte géocodée (cache STATS/geocode_addr_cache.json)."""
    addr = load_addresses()
    try:
        cache = json.load(open(ADDR_CACHE, encoding='utf-8'))
    except Exception:
        cache = {}
    todo, coords = [], {}
    for cid, a in addr.items():
        if a in cache and cache[a]:
            coords[cid] = tuple(cache[a])
        else:
            todo.append((cid, a))
    print('Adresses exactes : %d connues | %d en cache | %d à géocoder' % (len(addr), len(coords), len(todo)))
    CH = 800
    for i in range(0, len(todo), CH):
        chunk = todo[i:i + CH]
        try:
            got = ban_addr_bulk(chunk)
        except Exception as e:
            print('  [addr] err', e); break
        for cid, a in chunk:
            if cid in got:
                coords[cid] = got[cid]
                cache[a] = list(got[cid])
        print('  adresses géocodées %d/%d' % (min(i + CH, len(todo)), len(todo)))
        time.sleep(0.4)
    json.dump(cache, open(ADDR_CACHE, 'w', encoding='utf-8'), ensure_ascii=False)
    return coords


def ban_bulk(rows):
    """rows = list of (ville, cp). Renvoie {(ville,cp):(lat,lng)} via BAN CSV."""
    out = {}
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(['ville', 'cp'])
    for v, c in rows:
        w.writerow([v, c])
    body = buf.getvalue().encode('utf-8')
    boundary = '----banjarvis'
    parts = []
    for name, val in [('columns', 'ville'), ('postcode', 'cp')]:
        parts.append('--' + boundary)
        parts.append('Content-Disposition: form-data; name="%s"' % name)
        parts.append('')
        parts.append(val)
    parts.append('--' + boundary)
    parts.append('Content-Disposition: form-data; name="data"; filename="a.csv"')
    parts.append('Content-Type: text/csv')
    parts.append('')
    payload = ('\r\n'.join(parts) + '\r\n').encode('utf-8') + body + ('\r\n--' + boundary + '--\r\n').encode('utf-8')
    req = urllib.request.Request(BAN, data=payload, headers={'Content-Type': 'multipart/form-data; boundary=' + boundary})
    with urllib.request.urlopen(req, timeout=120) as r:
        txt = r.read().decode('utf-8', 'ignore')
    rd = csv.DictReader(io.StringIO(txt))
    for row in rd:
        try:
            lat = float(row['latitude']); lng = float(row['longitude'])
            sc = float(row.get('result_score') or 0)
        except (ValueError, TypeError, KeyError):
            continue
        if sc >= 0.3:
            out[(row['ville'], row['cp'])] = (round(lat, 5), round(lng, 5))
    return out


def main():
    wb = openpyxl.load_workbook(SRC, read_only=True)
    ws = wb.worksheets[0]
    it = ws.iter_rows(values_only=True)
    hdr = [str(c) for c in next(it)]
    ix = {h: i for i, h in enumerate(hdr)}
    ci = {k: ix.get(k) for k in ('ID', 'Etablissement', 'Titulaire', 'CP', 'Ville', 'UGA',
                                 'SEGMENTATION', 'Groupement', 'Téléphone', 'Email', 'Statut')}

    comm_by_id, ca_by_id = wml_commercials()   # ID officine -> commercial + CA (nos clients réseau)
    EX = exact_coords()                          # ID officine -> (lat,lng) adresse exacte
    EX.update(positions_reelles())               # 27/11/2026 : adresse officielle (FINESS/BPE) des officines reliées avec certitude
    EX.update(POSITIONS_CORRIGEES)               # 30/10/2026 : corrections à la main, prioritaires
    GRPMAP, GRPCANON = load_groupement_map()     # (cp,nom)->groupement + fusion des libellés
    SEG_MAP = {'clients a': 'Client A', 'clients b': 'Client B', 'clients c': 'Client C', 'prospects': 'Prospect'}

    nGrpFill = 0        # groupements ajoutés depuis le mapping (Base France vide)
    nVetSkip = 0        # grossistes vétérinaires écartés
    nNonPh = 0          # établissements non-officine écartés (dentaire, labo, EHPAD…)
    pharmas = []          # (name, tit, ville, cp, uga, grp, seg, tel, mail, comm, ca, id)
    need = {}             # (ville,cp) -> None
    bf_keys = set()       # (cp, nom normalisé) présents dans la Base France
    for r in it:
        if str(r[ci['Statut']] or '').strip().lower() == 'supprimée':
            continue
        _id = str(r[ci['ID']] or '').strip()
        if _id.upper().startswith('CAV'):   # grossistes véto (ALCYON, CENTRAVET) : pas des officines
            nVetSkip += 1
            continue
        cp = str(r[ci['CP']] or '').strip()
        if not cp or is_corse(cp):
            continue
        cp = cp.zfill(5)
        ville = norm(r[ci['Ville']])
        if not ville:
            continue
        tit = str(r[ci['Titulaire']] or '').strip()
        name = str(r[ci['Etablissement']] or tit or '').strip()
        if is_non_pharmacy(name, _id):      # dentaire, matériel médical, labo, EHPAD… : pas une officine
            nNonPh += 1
            continue
        uga = str(r[ci['UGA']] or '').strip()
        grp = str(r[ci['Groupement']] or '').strip()
        if not grp or grp == '—':           # Base France sans groupement -> mapping national
            g2 = GRPMAP.get((cp, name_key(name or tit)))
            if g2:
                grp = g2
                nGrpFill += 1
        if grp and grp != '—':              # fusion des libellés (APOTHERA == Apothera)
            grp = GRPCANON.get(grp_canon(grp), grp)
        grp = grp or '—'
        seg = SEG_MAP.get(str(r[ci['SEGMENTATION']] or '').strip().lower(), 'Non défini')
        tel = str(r[ci['Téléphone']] or '').strip()
        mail = str(r[ci['Email']] or '').strip()
        comm = comm_by_id.get(_id, '')
        ca = ca_by_id.get(_id, 0)
        pharmas.append((name, tit, ville, cp, uga, grp, seg, tel, mail, comm, ca, _id))
        need[(ville, cp)] = None
        bf_keys.add((cp, name_key(name or tit)))
    wb.close()
    print('Pharmacies Base France (métropole) :', len(pharmas), '| communes uniques :', len(need))

    # complément métropolitain : Corse depuis FINESS (absente de la Base France)
    suppl, suppl_need = load_finess_suppl(bf_keys, GRPMAP, GRPCANON)
    pharmas.extend(suppl)
    for k in suppl_need:
        need.setdefault(k, None)
    print('Total officines :', len(pharmas), '| communes uniques :', len(need))

    # géocodage : cache + BAN pour les manquantes
    cache = load_cache()
    coords = {}
    todo = []
    for (ville, cp) in need:
        key = cp + ' ' + ville
        if key in cache and cache[key]:
            coords[(ville, cp)] = tuple(cache[key])
        else:
            todo.append((ville, cp))
    print('En cache :', len(coords), '| à géocoder :', len(todo))
    CH = 1200
    for i in range(0, len(todo), CH):
        chunk = todo[i:i + CH]
        got = ban_bulk(chunk)
        for k, v in got.items():
            coords[k] = v
            cache[k[1] + ' ' + k[0]] = list(v)
        print('  géocodé %d/%d (+%d)' % (min(i + CH, len(todo)), len(todo), len(got)))
        time.sleep(0.4)
    json.dump(cache, open(CACHE, 'w', encoding='utf-8'), ensure_ascii=False)

    # éclatement des points d'une même commune (spirale déterministe)
    seen = {}
    ugas, grps, segs, comms = {}, {}, {}, {'': 0}   # comm index 0 = pas notre client
    P = []
    dropped = 0
    nExact = 0
    nBadGeo = 0
    for (name, tit, ville, cp, uga, grp, seg, tel, mail, comm, ca, _id) in pharmas:
        ex = EX.get(_id)
        if ex:
            lat, lng = ex; nExact += 1   # adresse exacte : position réelle, pas de jitter
        else:
            c = coords.get((ville, cp))
            if not c:
                dropped += 1
                continue
            k = (ville, cp)
            idx = seen.get(k, 0); seen[k] = idx + 1
            lat, lng = c
            if idx:
                ring = int((math.sqrt(idx))) + 1
                ang = idx * 2.399963  # angle d'or
                rad = 0.0016 * ring
                lat = round(lat + rad * math.cos(ang), 5)
                lng = round(lng + rad * math.sin(ang) / max(0.3, math.cos(math.radians(lat))), 5)
        # garde-fou : un CP métropolitain doit tomber dans la France métro (bbox).
        # Sinon = géocodage foireux (ex. St-Barthélemy-d'Anjou 49 envoyé aux Caraïbes) -> on écarte.
        if cp[:2] not in ('97', '98') and not (41.0 <= lat <= 51.6 and -5.5 <= lng <= 9.8):
            nBadGeo += 1
            continue
        ui = ugas.setdefault(uga, len(ugas))
        gi = grps.setdefault(grp, len(grps))
        si = segs.setdefault(seg, len(segs))
        ki = comms.setdefault(comm, len(comms))
        P.append([lat, lng, ui, gi, si, ki, name[:40], ville[:22], cp, tel[:18], tit[:34], mail[:44], ca or 0, _id])

    inv = lambda d: [k for k, _ in sorted(d.items(), key=lambda x: x[1])]
    nClients = sum(1 for p in P if segs and inv(segs)[p[4]].startswith('Client'))
    data = {
        'meta': {'n': len(P), 'communes': len(need), 'clients': nClients,
                 'source': 'Base France 12/2024 + FINESS (Corse) · France métropolitaine',
                 'fermees': fermetures_carte()},   # 27/11/2026 : hors des cartes, fiche et recherche gardées
        'uga': inv(ugas), 'grp': inv(grps), 'seg': inv(segs), 'comm': inv(comms), 'p': P,
    }
    with open(OUT, 'w', encoding='utf-8') as fh:
        fh.write('// Copilote — carte nationale pharmacies (hors Corse) : UGA, groupement,\n')
        fh.write('// segmentation client/prospect, commercial réseau. build_pharma_fr.py.\n')
        fh.write('// Chaque point: [lat,lng,ugaIdx,grpIdx,segIdx,commIdx,nom,ville,cp,tel,titulaire,email,ca,id]\n')
        fh.write('window.PHARMA_FR=' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n')
    # Comptes du parc, à part et minuscules. La vue macro de l'appro n'a besoin QUE de
    # ces deux nombres pour dire « chez vos clients, vous fournissez 1 boîte sur N » :
    # lui faire charger les 2,8 Mo de la carte pour ça ferait ramer le poste.
    parc = os.path.join(os.path.dirname(OUT), 'parc-officines.json')
    seg_l = inv(segs)
    par_seg = {}
    for p in P:
        par_seg[seg_l[p[4]]] = par_seg.get(seg_l[p[4]], 0) + 1
    with open(parc, 'w', encoding='utf-8') as fh:
        json.dump({'generated': datetime.date.today().isoformat(),
                   'source': data['meta']['source'],
                   'n': len(P), 'clients': nClients, 'parSegment': par_seg,
                   'note': "officines de France métropolitaine et leur segmentation client. "
                           "Extrait de pharma-fr-data.js pour éviter d'en charger 2,8 Mo."},
                  fh, ensure_ascii=False, separators=(',', ':'))
    print('   parc ->', parc, '(%d octets, %d officines, %d clientes)'
          % (os.path.getsize(parc), len(P), nClients))

    nGrpCovered = sum(1 for p in P if inv(grps)[p[3]] != '—')
    print('OK ->', OUT, '(%.1f Mo, %d pts, %d clients, %d adresses exactes, %d UGA, %d comm, %d dropped)'
          % (os.path.getsize(OUT) / 1048576.0, len(P), nClients, nExact, len(ugas), len(comms) - 1, dropped))
    print('   groupements : %d officines rattachées (%.0f%%), dont %d ajoutées via le mapping national'
          % (nGrpCovered, 100.0 * nGrpCovered / max(1, len(P)), nGrpFill))
    print('   écartés : %d grossistes véto (CAV) · %d non-officines (dentaire/labo/EHPAD…) · %d géocodages hors métropole' % (nVetSkip, nNonPh, nBadGeo))


if __name__ == '__main__':
    main()

# ── 03/09/2026 — LE FILET : jamais de conditions commerciales dans un fichier
# public. Ce script vient d'écrire un fichier suivi par git ; on découpe les
# colonnes sensibles AVANT de rendre la main. proteger_conditions.py échoue
# fort si quelque chose subsiste — un échec ici est une fuite évitée.
import subprocess as _sp, sys as _sys, os as _os
_r = _sp.run([_sys.executable, _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), 'proteger_conditions.py')])
if _r.returncode != 0:
    _sys.exit('ARRÊT : proteger_conditions.py a échoué — ne pas committer.')
