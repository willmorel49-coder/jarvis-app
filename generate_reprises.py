# -*- coding: utf-8 -*-
"""Robot « reprises récentes » — 100 % gratuit, sans géocodage.

Source : data.gouv.fr, jeu « FINESS - Structures » (FINESS+, ANS), Licence Ouverte 2.0,
le même que generate_parc.py. On prend le fichier MENSUEL le plus récent.

⚠️ POURQUOI CE ROBOT A ÉTÉ MUET DE JUILLET À DÉCEMBRE 2026
   Il lisait un miroir de l'ancienne extraction FINESS (data-pipeline-open), figé au 02/07/2026,
   et comparait le numéro de l'entité juridique d'un passage à l'autre : 0 changement, mais une
   exécution « réussie » chaque mois. Et FINESS+ ne change plus ce numéro (numFinessPm) quand une
   officine change de main — mesuré le 01/12/2026 : 0 changement sur 24 026 officines entre les
   fichiers de juillet et de novembre. Brancher l'ancienne méthode sur la nouvelle source aurait
   laissé le robot tout aussi muet. FINESS+ porte deux autres signaux, qu'on lit tous les deux :
     1. l'évènement 037 « changement de titulaire », daté par `dateEvenement` (jamais
        `dateEnregistrement`, qui vaut la date de la migration de juillet 2026 : cf. generate_parc.py)
        → mois de l'évènement ; 135 évènements datés d'août à novembre 2026 ;
     2. le SIREN de l'exploitant qui change d'un fichier mensuel au suivant (nouvelle société)
        → mois du fichier ; 86 officines entre juillet et novembre 2026 sans évènement 037.

Relie ces reprises aux officines de l'app (pharma-fr-data.js) : numéro FINESS (Corse), nom+CP,
puis CP+téléphone. Écrit crm/v2/reprises.json ({officineId: "YYYY-MM"}), fetché frais par l'app.

Photo d'un passage à l'autre : crm/v2/_finess_ej_snapshot.json (nom gardé pour reprises.yml),
{"format": "siren-1", "fichier": "YYYY-MM", "siren": {nofinesset: siren}}. Une photo d'un autre
format (celle de l'ancien robot) compte comme absente : le passage suivant sert de photo de départ,
le signal 1 donne déjà des reprises.

Gardes, pour qu'une source figée fasse ÉCHOUER le robot au lieu de le laisser vert et vide :
  · fichier mensuel modifié il y a plus de 70 jours → échec ;
  · moins de 15 000 officines lues → échec (la source a changé de forme).

Essai sur un fichier local, sans téléchargement :
  python3 generate_reprises.py --fichier finess-structures-mensuel-202611.json.gz --mois 2026-11

Python 3.9. Aucune dépendance externe (urllib + json + gzip). Pensé pour GitHub Actions.
"""
import os
import re
import sys
import gzip
import json
import argparse
import unicodedata
import urllib.request
from datetime import datetime, timezone

ROOT = os.path.dirname(os.path.abspath(__file__))
JEU = 'https://www.data.gouv.fr/api/1/datasets/finess-structures-1/'
UA = ('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Version/17.4 Safari/605.1.15')
PHARMA_FR = os.path.join(ROOT, 'crm', 'v2', 'pharma-fr-data.js')
SNAP = os.path.join(ROOT, 'crm', 'v2', '_finess_ej_snapshot.json')
OUT = os.path.join(ROOT, 'crm', 'v2', 'reprises.json')   # JSON pur, fetché frais par l'app (cache-buster)
CAT_OFFICINE = '620'
CODE_TITULAIRE = '037'
FORMAT_PHOTO = 'siren-1'
MOIS_RECENT = 8          # une reprise reste « récente » 8 mois
AGE_MAX_JOURS = 70       # au-delà, le fichier mensuel est figé : on échoue
MIN_OFFICINES = 15000

_STOP = ('PHARMACIE', 'PHARMACIES', 'PHARMA', 'PHIE', 'PHIES', 'GRANDE', 'NOUVELLE',
         'DE', 'DU', 'DES', 'LA', 'LE', 'LES', 'L', 'D', 'SARL', 'SELARL', 'SELAS',
         'SNC', 'EURL', 'SA', 'SAS')


def name_key(s):
    s = ''.join(c for c in unicodedata.normalize('NFD', str(s or '')) if unicodedata.category(c) != 'Mn')
    s = re.sub(r'[^A-Z0-9 ]', ' ', s.upper())
    return ' '.join(t for t in s.split() if t and t not in _STOP)


def cp5(s):
    d = re.sub(r'[^0-9]', '', str(s or ''))
    return d.zfill(5)[:5] if d else ''


def tel_key(s):
    d = re.sub(r'[^0-9]', '', str(s or ''))
    return d[-9:] if len(d) >= 9 else ''


def age_mois(ref, m):
    return (int(ref[:4]) - int(m[:4])) * 12 + (int(ref[5:7]) - int(m[5:7]))


def http(u, t=240):
    return urllib.request.urlopen(
        urllib.request.Request(u, headers={'User-Agent': UA}), timeout=t).read()


def dernier_mensuel():
    """Le fichier mensuel le plus récent du catalogue : (url, 'YYYY-MM', date de modification)."""
    d = json.loads(http(JEU, 40))
    cands = []
    for r in d.get('resources', []):
        m = re.search(r'mensuel-(\d{4})(\d{2})', (r.get('title') or '') + ' ' + (r.get('url') or ''))
        if m:
            cands.append((m.group(1) + '-' + m.group(2), r.get('last_modified') or '', r['url']))
    if not cands:
        raise RuntimeError('aucun fichier mensuel FINESS dans le catalogue')
    cands.sort(reverse=True)
    mois, modif, url = cands[0]
    return url, mois, modif


def lire_finess(brut):
    """nofinesset -> {siren, nom, cp, tel, t037: [mois de dateEvenement des évènements 037]}."""
    d = json.loads(gzip.decompress(brut))
    offs = {}
    for p in d.get('pmej', []):
        g = p.get('informationsGeneralesPMEJ') or {}
        siren = (g.get('siren') or '').strip()
        ev_pm = p.get('evenement') or []
        # le changement de titulaire est porté par l'ENTITÉ JURIDIQUE (typeObjet1 = PM), pas par l'officine
        for e in (p.get('ege') or []):
            if str(e.get('categorieentiteGeographiqueExercice')) != CAT_OFFICINE:
                continue
            ge = e.get('informationsGeneralesEGE') or {}
            nofi = (ge.get('numFinessEge') or '').strip()
            if not nofi:
                continue
            ad = (e.get('adresse') or [{}])[0]
            tel = ''
            for c in (e.get('contact') or []):
                tel = tel or ((c.get('telecom') or {}).get('telephone') or '')
            t037 = []
            for ev in list(e.get('evenement') or []) + ev_pm:
                if str(ev.get('codeEvenement') or '') == CODE_TITULAIRE:
                    dt = (ev.get('dateEvenement') or '')[:7]      # ⚠️ dateEvenement, JAMAIS dateEnregistrement
                    if re.match(r'^\d{4}-\d{2}$', dt):
                        t037.append(dt)
            offs[nofi] = {'siren': siren, 'nom': ge.get('nomEgeCourt') or '',
                          'cp': cp5(ad.get('codePostal')), 'tel': tel_key(tel), 't037': t037}
    return offs


def load_pharma_index():
    """Trois index vers l'id officine de l'app : n° FINESS (Corse), nom+CP, CP+téléphone (unique)."""
    try:
        txt = open(PHARMA_FR, encoding='utf-8').read()
    except Exception as e:
        print('[reprises] pharma-fr-data.js illisible :', e)
        return {}, {}, {}
    m = re.search(r'window\.PHARMA_FR\s*=\s*(\{.*\});', txt, re.S)
    if not m:
        return {}, {}, {}
    data = json.loads(m.group(1))
    ids, idx_nom, tels = set(), {}, {}
    for p in data.get('p', []):
        # [lat,lng,uga,grp,seg,comm,nom,ville,cp,tel,tit,email,ca,id]
        nom = p[6] if len(p) > 6 else ''
        cp = cp5(p[8] if len(p) > 8 else '')
        tel = tel_key(p[9] if len(p) > 9 else '')
        _id = str(p[13]) if len(p) > 13 and p[13] else ''
        if not _id:
            continue
        ids.add(_id)
        nk = name_key(nom)
        if nk and cp:
            idx_nom.setdefault(nk + '|' + cp, _id)
        if tel and cp:
            tels.setdefault(cp + '|' + tel, set()).add(_id)
    idx_tel = {k: next(iter(v)) for k, v in tels.items() if len(v) == 1}
    print('[reprises] %d officines app indexées (%d nom+CP, %d CP+téléphone)' % (len(ids), len(idx_nom), len(idx_tel)))
    return ids, idx_nom, idx_tel


def relier(nofi, info, ids, idx_nom, idx_tel):
    if nofi in ids:
        return nofi
    nk = name_key(info['nom'])
    if nk and info['cp'] and (nk + '|' + info['cp']) in idx_nom:
        return idx_nom[nk + '|' + info['cp']]
    if info['tel'] and info['cp']:
        return idx_tel.get(info['cp'] + '|' + info['tel'])
    return None


def lire_photo():
    try:
        s = json.load(open(SNAP, encoding='utf-8'))
    except Exception:
        return None
    if not isinstance(s, dict) or s.get('format') != FORMAT_PHOTO or not isinstance(s.get('siren'), dict):
        print('[reprises] photo précédente d\'un autre format (ancien robot) : ce passage sert de photo de départ')
        return None
    return s


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--fichier', help='fichier FINESS+ .json.gz local (essai, sans téléchargement)')
    ap.add_argument('--mois', help='mois du fichier local, AAAA-MM (avec --fichier)')
    a = ap.parse_args()

    if a.fichier:
        if not (a.mois and re.match(r'^\d{4}-\d{2}$', a.mois)):
            sys.exit('--fichier demande --mois AAAA-MM')
        mois = a.mois
        brut = open(a.fichier, 'rb').read()
        print('[reprises] fichier local %s (mois %s)' % (os.path.basename(a.fichier), mois))
    else:
        url, mois, modif = dernier_mensuel()
        print('[reprises] FINESS+ mensuel %s, modifié le %s' % (mois, modif[:10]))
        try:
            jours = (datetime.now(timezone.utc) - datetime.fromisoformat(modif[:19]).replace(tzinfo=timezone.utc)).days
        except Exception:
            jours = None
        if jours is None or jours > AGE_MAX_JOURS:
            sys.exit('ÉCHEC : dernier fichier mensuel FINESS+ modifié il y a %s jours (> %d) — source figée ?'
                     % (jours, AGE_MAX_JOURS))
        brut = http(url)
        print('[reprises] %.1f Mo téléchargés' % (len(brut) / 1048576))

    cur = lire_finess(brut)
    del brut
    print('[reprises] %d officines (620) dans FINESS+' % len(cur))
    if len(cur) < MIN_OFFICINES:
        sys.exit('ÉCHEC : seulement %d officines lues — la source a changé de forme.' % len(cur))

    ids, idx_nom, idx_tel = load_pharma_index()
    nouvelles = {}           # nofinesset -> mois
    n037 = nsiren = 0
    # 1. évènement 037 « changement de titulaire », au mois de l'évènement
    for nofi, info in cur.items():
        recents = [m for m in info['t037'] if 0 <= age_mois(mois, m) < MOIS_RECENT]
        if recents:
            n037 += 1
            nouvelles[nofi] = max(recents)
    # 2. SIREN changé depuis la photo du mois précédent, au mois du fichier
    photo = lire_photo()
    meme_fichier = bool(photo and photo.get('fichier') == mois)
    if photo and not meme_fichier:
        prev = photo['siren']
        for nofi, info in cur.items():
            old = prev.get(nofi)
            if old and info['siren'] and old != info['siren']:
                nsiren += 1
                if nofi not in nouvelles:
                    nouvelles[nofi] = mois
        print('[reprises] photo du %s comparée au fichier du %s' % (photo.get('fichier'), mois))
    elif meme_fichier:
        print('[reprises] photo déjà prise sur ce fichier (%s) : pas de comparaison de SIREN' % mois)

    reprises, non_reliees = {}, 0
    for nofi, m in nouvelles.items():
        app_id = relier(nofi, cur[nofi], ids, idx_nom, idx_tel)
        if app_id:
            if m > reprises.get(app_id, ''):
                reprises[app_id] = m
        else:
            non_reliees += 1

    # conserver les reprises encore « récentes » déjà présentes, pour ne pas les perdre d'un passage à l'autre
    try:
        for k, v in json.load(open(OUT, encoding='utf-8')).items():
            try:
                if 0 <= age_mois(mois, v) < MOIS_RECENT and v > reprises.get(k, ''):
                    reprises[k] = v
            except Exception:
                pass
    except Exception:
        pass

    json.dump(dict(sorted(reprises.items())), open(OUT, 'w', encoding='utf-8'),
              ensure_ascii=False, separators=(',', ':'))
    if not meme_fichier:
        json.dump({'format': FORMAT_PHOTO, 'fichier': mois,
                   'siren': {k: v['siren'] for k, v in sorted(cur.items()) if v['siren']}},
                  open(SNAP, 'w', encoding='utf-8'), separators=(',', ':'))
    print('[reprises] %d changement(s) de titulaire (037, %d mois) · %d SIREN changé(s) · %d non relié(s) '
          'à la carte -> reprises.json : %d officine(s)' % (n037, MOIS_RECENT, nsiren, non_reliees, len(reprises)))


if __name__ == '__main__':
    main()
