#!/usr/bin/env python3
"""Un jeu de ventes PAR COMMERCIAL — le vrai verrou de la confidentialité (24/09/2026).

POURQUOI
La DR (Pascale Prieto) : un commercial ne doit JAMAIS voir les ventes des officines
d'un collègue. Le 24/09 (temps 1) les écrans les masquaient, mais le téléphone
recevait encore TOUTES les ventes. Ici (temps 2), chaque commercial a son propre
dossier sur Supabase, et une règle d'accès (docs/supabase/ventes-par-commercial.sql)
l'empêche d'ouvrir celui des autres — ou les fichiers complets.

CE QU'IL Y A DANS UN JEU (crm/v2/ventes/<empreinte>/)
  wml-ventes-NN.js      · le détail de SES officines (mêmes lignes que le fichier complet)
                        · + le RESTE DU RÉSEAU en total par (mois, produit), sur une
                          officine fictive sans commercial (rang -1 → '') : « 0 » (rang -1)
                          hors Escale, « 0E » (rang -2) pour la part que garde l'espace Escale :
                          les sommes par produit restent exactes (décision de Will : les
                          agrégats par PRODUIT sur tout le réseau sont acceptés), aucune
                          officine d'un collègue n'y figure.
  wml-ventes-index.js   nombre de tranches + empreinte (rangement sur l'appareil) + les
                        repères réseau que le navigateur ne peut plus compter lui-même, par
                        espace (T = Intégral, E = Escale) : officines actives par mois (act),
                        sur la période (nph), rang de SES officines au CA (rg) sur (no).
  wml-officines-ca.js   CA + potentiel de SES officines seulement
  grp-agregats.js       par groupement d'au moins 5 officines : combien d'officines actives,
                        et combien commandent chaque produit (aucun montant, aucune quantité,
                        aucun produit commandé par une seule officine). Sans lui, « son
                        groupement » se comptait sur SES officines seules (05/10/2026).
  carte-detail.js       fiche de la carte : SES officines seulement
  marge-clients.js      « Notre marge » par client : SES lignes seulement (tiré de marge-clients.js, generate_marge_clients.py) ;
                        les moyennes de comparaison y sont celles du réseau Intégral, sauf pour un jeu Escale : celles d'ESCALE (escaleMoy)

QUI A UN JEU
  · chaque prénom du dictionnaire des ventes (un compte créé demain marche tout de suite) ;
  · chaque valeur « commercial » d'un profil restreint (ex. « Céline+Inès+Valérie ») ;
  · « Escale » = les quatre commerciaux Escale.
Le dossier = 16 premiers caractères hexadécimaux du SHA-256 de la valeur EXACTE du
champ `commercial` du profil — calculé à l'identique par le navigateur (v2-boot.js)
et par la règle d'accès (SQL).

« Mes officines » = ses `comms` contiennent l'un des prénoms du jeu : même règle
que V2.estMonOfficine (v2-boot.js), sinon l'écran et les données divergent.

Usage : python3 decouper_par_commercial.py      (relançable, efface et réécrit crm/v2/ventes/)
Sortie ≠ 0 = jeu incomplet : NE PAS publier.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

from mois_wml import mois_compacte

BASE = os.path.dirname(os.path.abspath(__file__))
V2 = os.path.join(BASE, 'crm', 'v2')
SORTIE = os.path.join(V2, 'ventes')
TAILLE_TRANCHE = 1_500_000
ESCALE_COMMS = ['Guy', 'Tiffany', 'Philippe', 'Germain']   # = V2_COMPTES.escale (crm/v2/v2-comptes.js)
OPSO = 'OPSO'   # valeur `commercial` du compte OPSO (Emmanuel Noblanc) : jeu à part, jeu_opso()
ESSENTIELS = 'ESSENTIELS'   # = groupements/config/essentiels.js `jeuVentes` : jeu à part, jeu_essentiels() (27/11/2026)
PROJET = 'iyvavhnlhxksokkerkos'
CLE = os.path.expanduser('~/.config/jarvis/service-role-key')

compact = lambda o: json.dumps(o, ensure_ascii=False, separators=(',', ':'))


# Lecture de wml-officines-ca.js tel que l'écrit proteger_conditions.py : `off` porte des objets imbriqués (b, v, va, vn, pr…).
RE_OFF_CA = re.compile(r'window\.WML_OFF_CA = \{n:\d+, m:(\{[^{}]*\})((?:, off:\{.*\})?)\};', re.S)
OFF_CA = None   # clé off de wml-officines-ca.js (« client Offilog », offilog_clients.py), lue dans main()


def suite_off(mes_ca, mes=None, opso=False):
    """« , off:{…} » réduit aux pharmacies du jeu : un commercial ne reçoit « client Offilog »
    que pour les officines dont son jeu porte déjà les chiffres, jamais la liste du réseau.
    `mes` (prénoms du jeu) : ajoute les ventes Offilog par pharmacie (vm, v, va, vn, pr, 06/11/2026) —
    une pharmacie y entre si elle est dans mes_ca OU si le fichier Offilog l'attribue à un prénom du jeu.
    Une pharmacie attribuée à quelqu'un hors du jeu (collègue non ouvert, « hors JARVIS », « sans
    commercial ») n'y va que par mes_ca, et son attribution est alors effacée.
    `opso` (jeu OPSO, 17/11/2026 — Will : Offilog au Pilotage OPSO) : vm et v de SES adhérentes (mes_ca)
    seulement — jamais va (commercial), vn (nom du fichier) ni pr (prime). Ni `mes` ni `opso` : aucune vente."""
    if not OFF_CA:
        return ''
    m = {k: v for k, v in OFF_CA['m'].items() if k in mes_ca}
    off = {'d': OFF_CA['d'], 'm': m}
    if mes is not None and OFF_CA.get('v'):
        va = OFF_CA.get('va') or {}
        gardes = [k for k in OFF_CA['v'] if k in mes_ca or va.get(k) in mes]
        off['vm'] = OFF_CA['vm']
        off['v'] = {k: OFF_CA['v'][k] for k in gardes}
        off['va'] = {k: (va.get(k) if va.get(k) in mes else '') for k in gardes}
        off['vn'] = {k: (OFF_CA.get('vn') or {})[k] for k in gardes if k in (OFF_CA.get('vn') or {})}
        if OFF_CA.get('pr'):
            off['pr'] = OFF_CA['pr']
    elif opso and OFF_CA.get('v'):
        off['vm'] = OFF_CA['vm']
        off['v'] = {k: v for k, v in OFF_CA['v'].items() if k in mes_ca}
    # 17/11/2026 — Will (question cliquée) : le jeu OPSO ne reçoit PAS l'offre Sanofi / UPSA (aucun écran OPSO ne l'affiche).
    if OFF_CA.get('b') and not opso:   # 16/10/2026 — offre Sanofi / UPSA : réduite aux officines du jeu, exactement comme m
        off['bd'] = OFF_CA['bd']
        off['b'] = {k: v for k, v in OFF_CA['b'].items() if k in mes_ca}
    return ', off:' + json.dumps(off, separators=(',', ':'), sort_keys=True)


def dossier(commercial):
    return hashlib.sha256(commercial.encode('utf-8')).hexdigest()[:16]


def lire(chemin):
    with open(chemin, encoding='utf-8') as f:
        return f.read()


def ecrire(chemin, texte):
    os.makedirs(os.path.dirname(chemin), exist_ok=True)
    with open(chemin, 'w', encoding='utf-8') as f:
        f.write(texte)


def declaration(texte, nom):
    m = re.search(r'^const ' + nom + r' = (.*);$', texte, re.M)
    if not m:
        sys.exit('ARRÊT : %s introuvable dans l\'en-tête' % nom)
    return json.loads(m.group(1))


def profils_restreints():
    """Valeurs `commercial` des profils restreints. Lecture seule (service_role).
    Illisible = on S'ARRÊTE : un jeu manquant, c'est un commercial sans aucun chiffre."""
    cle = open(CLE).read().strip()
    r = subprocess.run(
        ['curl', '-s', '--max-time', '30',
         'https://%s.supabase.co/rest/v1/user_profiles?select=commercial,voit_tous_commerciaux' % PROJET,
         '-H', 'apikey: ' + cle, '-H', 'Authorization: Bearer ' + cle],
        capture_output=True, text=True)
    try:
        lignes = json.loads(r.stdout)
        assert isinstance(lignes, list) and lignes
    except Exception:
        sys.exit('ARRÊT : profils Supabase illisibles (%s) — aucun jeu écrit' % r.stdout[:200])
    return sorted({(l.get('commercial') or '') for l in lignes
                   if (l.get('commercial') or '').strip() and not l.get('voit_tous_commerciaux')})


def comms_du_jeu(commercial):
    parts = [p.strip() for p in commercial.split('+') if p.strip()]
    if commercial == 'Escale':
        return set(ESCALE_COMMS)
    return set(parts)


def marge_clients_du_jeu(complet, mes):
    """14/10/2026 — « Notre marge » par client : les lignes de marge-clients.js (fichier complet, déjà analysé
    par generate_marge_clients.analyser) dont le prénom est dans `mes`. Les listes c (prénoms) et o (officines)
    sont réduites à ce que les lignes gardées utilisent et les rangs sont renumérotés : le jeu ne contient donc
    NI la ligne NI le code d'une officine d'un collègue. Mêmes métadonnées (v, fait, jusqua, mois, reserves, fam, livraison, pilotageMoy, produitsMoy) ;
    pour un jeu Escale (`mes` inclus dans ESCALE_COMMS), ces trois moyennes sont celles d'Escale (complet['escaleMoy']), jamais celles du réseau.
    Fonction pure : ne lit ni n'écrit rien."""
    ok = {i for i, c in enumerate(complet['c']) if c in mes}
    lignes = [r for r in complet['r'] if r[0] in ok]
    cs = sorted({r[0] for r in lignes})
    os_ = sorted({r[1] for r in lignes})
    ci = {a: i for i, a in enumerate(cs)}
    oi = {a: i for i, a in enumerate(os_)}
    jeu = {k: complet[k] for k in ('v', 'fait', 'jusqua', 'mois', 'reserves', 'fam')}
    # 30/11/2026 (Will) — un jeu ESCALE (les 4 commerciaux Escale, ensemble ou seuls) reçoit, sous les clés habituelles, les moyennes
    # d'ESCALE (complet['escaleMoy']) et JAMAIS celles du réseau Intégral ; une partie absente d'escaleMoy = clé absente (la page retombe
    # sur « l'écran d'avant »). `escaleMoy` n'est recopié dans AUCUN jeu. Tous les autres jeux : moyennes du réseau, strictement comme avant.
    source = complet
    if mes and set(mes) <= set(ESCALE_COMMS):
        source = complet.get('escaleMoy') or {}
    if 'livraison' in source:     # moyenne de TOUS les clients, recopiée telle quelle : jamais recalculée sur le jeu
        jeu['livraison'] = source['livraison']
    if 'pilotageMoy' in source:   # idem (bloc « Mon secteur » du Pilotage) : moyenne du réseau entier, 45 fenêtres, jamais recalculée sur le jeu
        jeu['pilotageMoy'] = source['pilotageMoy']
    if 'produitsMoy' in source:   # idem (écran Produits, 29/10/2026) : moyenne du réseau entier, aucun nom, TELLE QUELLE dans chaque jeu
        jeu['produitsMoy'] = source['produitsMoy']
    jeu['c'] = [complet['c'][i] for i in cs]
    jeu['o'] = [complet['o'][i] for i in os_]
    jeu['r'] = [[ci[r[0]], oi[r[1]]] + r[2:] for r in lignes]
    return jeu


def lire_marge_clients():
    """Le fichier complet marge-clients.js (racine, gitignoré) analysé, ou None s'il manque ou s'il est illisible :
    on prévient et on n'écrit rien, le découpage ne doit pas échouer pour une donnée facultative."""
    chemin = os.path.join(BASE, 'marge-clients.js')
    if not os.path.exists(chemin):
        print('  [marge-clients.js absent : aucun fichier « Notre marge » écrit — lancer generate_marge_clients.py]')
        return None
    try:
        sys.path.insert(0, BASE)
        import generate_marge_clients as gmc
        return gmc.analyser(lire(chemin))
    except Exception as e:
        print('  [marge-clients.js illisible (%s) : aucun fichier « Notre marge » écrit]' % e)
        return None


def noms_produits():
    """Mêmes noms que la fiche de la carte (generate_wml_v2.py, load_benchmark_names)."""
    from pont_codes import rekey
    noms = {}
    txt = lire(os.path.join(BASE, 'crm', 'benchmark-data.js'))
    for m in re.finditer(r'designation:"([^"]*)"[^}]*?cip13:"(\d+)"', txt):
        noms[m.group(2)] = m.group(1)
    for l in open(os.path.join(V2, 'catalogue-complet-data.js'), encoding='utf-8'):
        m = re.match(r'\["(\d{8,14})","((?:[^"\\]|\\.)*)"', l)
        if m and m.group(1) not in noms and m.group(2):
            noms[m.group(1)] = json.loads('"' + m.group(2) + '"')
    return rekey(noms)


def tranches(lignes):
    out, cour, poids = [], [], 0
    for v in lignes:
        t = len(compact(v)) + 1
        if cour and poids + t > TAILLE_TRANCHE:
            out.append(cour); cour, poids = [], 0
        cour.append(v); poids += t
    if cour:
        out.append(cour)
    return out


GRP_MIN = 5   # = le seuil de productsForIds (v2-pharma.js) : en dessous, un total trahirait une officine
# Et dans le jeu d'un commercial, un groupement n'est fourni que si au moins GRP_AUTRES officines
# actives ne sont PAS les siennes : sinon, en retirant ses propres ventes du total, il lirait
# ce que commande l'officine d'un collègue.
GRP_AUTRES = 3


def agregats_groupements(officines, d_off, d_pro, ventes, garde_t, garde_e):
    """05/10/2026 — Will : sur la fiche d'une officine, « son groupement » ne comptait que
    les officines du commercial connecté, son jeu ne détaillant que les siennes.
    Par espace (T = Intégral, E = Escale) et par groupement CANONIQUE (groupement-alias.js,
    comme V2.canonGrp) d'au moins GRP_MIN officines : [officines actives, [produit, nombre
    d'officines qui le commandent, …]]. Produit = rang dans P (codes tels que dans les ventes).
    Ni montant ni quantité ; un produit commandé par une seule officine n'y figure pas."""
    m = re.search(r'window\.GRP_ALIAS = (\{.*?\});', lire(os.path.join(V2, 'groupement-alias.js')), re.S)
    alias = json.loads(m.group(1)) if m else sys.exit('ARRÊT : groupement-alias.js illisible')
    canon = lambda g: alias.get(re.sub(r'[^a-z0-9]', '', g.lower())) or g
    rangs_p, codes_p = {}, []
    out, actifs = {}, {}
    for cle, filtre in (('T', garde_t), ('E', garde_e)):
        membres = {}
        for o in officines:
            g = str(o.get('groupement') or '').strip()
            # espace Escale : ses officines seulement (applyEscalePerimeter)
            if g and g != '—' and (cle == 'T' or set(o.get('comms') or []) & set(ESCALE_COMMS)):
                membres.setdefault(canon(g), set()).add(str(o.get('id')))
        grp_de = {c: g for g, ids in membres.items() if len(ids) >= GRP_MIN for c in ids}
        grp_rang = [grp_de.get(str(c)) for c in d_off]
        actives, par_produit = {}, {}
        for v, ok in zip(ventes, filtre):
            g = grp_rang[v[0]] if ok else None
            if g is None or len(str(d_pro[v[3]])) < 7:   # même garde que computeStats (v2-pharma.js)
                continue
            actives.setdefault(g, set()).add(v[0])
            par_produit.setdefault(g, {}).setdefault(v[3], set()).add(v[0])
        esp = {}
        for g in sorted(actives):
            paires = []
            for prod, phs in sorted(par_produit[g].items()):
                if len(phs) >= 2:
                    if prod not in rangs_p:
                        rangs_p[prod] = len(codes_p); codes_p.append(str(d_pro[prod]))
                    paires += [rangs_p[prod], len(phs)]
            esp[g] = [len(actives[g]), paires]
        out[cle] = esp
        actifs[cle] = actives
    out['P'] = codes_p
    return out, actifs


def main():
    tete = lire(os.path.join(V2, 'wml-officines-data.js'))
    officines = declaration(tete, 'WML_OFFICINES')
    d_off = declaration(tete, 'WML_D_OFFICINES')
    d_com = declaration(tete, 'WML_D_COMMERCIAUX')
    n_tete = int(re.search(r'window\.WML_TRANCHES = (\d+);', tete).group(1))

    ventes = []
    for i in range(1, n_tete + 1):
        t = lire(os.path.join(V2, 'wml-ventes-%02d.js' % i))
        m = re.search(r'var c=(\[.*\]);for\(var i=0', t, re.S)
        if not m:
            sys.exit('ARRÊT : tranche %02d illisible' % i)
        ventes.extend(json.loads(m.group(1)))
    if not ventes or not isinstance(ventes[0][0], int):
        sys.exit('ARRÊT : ventes absentes ou pas au format compacté')

    comms_par_code = {}
    for o in officines:
        for k in (o.get('id'), o.get('code')):
            if k is not None:
                comms_par_code[re.sub(r'[^0-9]', '', str(k))] = set(o.get('comms') or [])
    comms_rang = [comms_par_code.get(re.sub(r'[^0-9]', '', str(c)), set()) for c in d_off]

    ca = lire(os.path.join(BASE, 'wml-officines-ca.js'))
    # 13/10/2026 — la table porte aussi « client Offilog » (clé off, offilog_clients.py) : elle est
    # réduite aux officines de chaque jeu (suite_off), sinon la fiche officine n'en dit rien.
    global OFF_CA
    m_ca = RE_OFF_CA.search(ca)
    OFF_CA = json.loads(m_ca.group(2)[6:]) if m_ca and m_ca.group(2) else None
    off_ca = json.loads(m_ca.group(1)) if m_ca else sys.exit('ARRÊT : wml-officines-ca.js illisible')
    tete_ca = ca[:m_ca.start()]
    det = lire(os.path.join(V2, 'carte-detail.js'))
    m_det = re.search(r'window\.CARTE_DETAIL=(\{.*\});?\s*$', det, re.S)
    carte = json.loads(m_det.group(1)) if m_det else sys.exit('ARRÊT : carte-detail.js illisible')
    tete_det = det[:m_det.start()]

    # Ce que garde applyEscalePerimeter (v2-boot.js) : officine Escale ET commercial Escale.
    esc_off = [bool(c & set(ESCALE_COMMS)) for c in comms_rang]
    esc_com = [c in ESCALE_COMMS for c in d_com]
    garde_e = [esc_off[v[0]] and esc_com[v[2]] for v in ventes]

    def reperes(filtre):
        act, ca = {}, {}
        for v, ok in zip(ventes, filtre):
            if not ok:
                continue
            act.setdefault(v[1], set()).add(v[0])
            ca[v[0]] = ca.get(v[0], 0) + v[6]
        rang = sorted(ca, key=lambda r: -ca[r])
        # rang dans son groupement, parmi TOUTES les officines du groupement (même sans vente),
        # comme la fiche (v2-pharma.js) — groupement pris tel qu'écrit (la fiche le canonise).
        ca_code = {d_off[r]: v for r, v in ca.items()}
        grp = {}
        for o in officines:
            g = str(o.get('groupement') or '').strip()
            # espace Escale : ses officines seulement (applyEscalePerimeter)
            if g and g != '—' and (filtre is garde_t or set(o.get('comms') or []) & set(ESCALE_COMMS)):
                grp.setdefault(g, []).append(str(o.get('id')))
        rgg = {}
        for g, ids in grp.items():
            if len(ids) >= 2:
                tri = sorted(ids, key=lambda c: -ca_code.get(c, 0))
                for i, c in enumerate(tri):
                    rgg[c] = [i + 1, len(ids)]
        return {'act': {m: len(x) for m, x in act.items()}, 'nph': len(ca),
                'rg': {d_off[r]: i + 1 for i, r in enumerate(rang)}, 'no': len(rang), 'rgg': rgg}
    garde_t = [True] * len(ventes)
    rep_t = reperes(garde_t)
    rep_e = reperes(garde_e)
    d_pro = declaration(tete, 'WML_D_PRODUITS')
    grp_tout, grp_actifs = agregats_groupements(officines, d_off, d_pro, ventes, garde_t, garde_e)

    # 'OPSO' a sa propre branche (jeu_opso) : par le chemin générique il n'aurait aucune
    # officine « à lui » (aucun prénom) et tout le réseau en totaux par produit.
    jeux = sorted((set(d_com) | set(profils_restreints()) | {'Escale'}) - {OPSO, ESSENTIELS})
    if os.path.isdir(SORTIE):
        shutil.rmtree(SORTIE)

    total_reseau = sum(v[6] for v in ventes)
    nb_mois = len(next(iter(carte.values()))['m'])
    pos_mois = {mois_compacte(int(a), int(m)): i for i, (a, m) in enumerate(x.split('-') for x in declaration(tete, 'WML_MOIS'))}   # mois compacté -> position (carte-detail.js : 'm' par position)
    noms = noms_produits()
    mc_complet = lire_marge_clients()
    for commercial in jeux:
        mes = comms_du_jeu(commercial)
        # 25/09/2026 — officine PARTAGÉE entre deux commerciaux : seules SES lignes restent en détail ;
        # celles du collègue partent dans le reste du réseau (le Pilotage montrait les ventes du collègue).
        a_moi = [bool(comms_rang[v[0]] & mes) and d_com[v[2]] in mes for v in ventes]
        detail = [v for v, ok in zip(ventes, a_moi) if ok]
        reste = {}
        for i, (v, ok) in enumerate(zip(ventes, a_moi)):
            if ok:
                continue
            k = (v[1], v[3], -2 if garde_e[i] else -1)
            a = reste.get(k)
            if a is None:
                reste[k] = [v[4], v[6]]
            else:
                a[0] += v[4]; a[1] += v[6]
        agreges = [[faux, mois, -1, prod, round(q, 3), round(m / q, 4) if q else 0, round(m, 2)]
                   for (mois, prod, faux), (q, m) in sorted(reste.items())]
        lignes = detail + agreges
        # Contrôle : le réseau par produit est intact (à l'arrondi près).
        ecart = abs(sum(v[6] for v in lignes) - total_reseau)
        if ecart > 1 + 0.01 * len(agreges):
            sys.exit('ARRÊT : jeu %r, total réseau décalé de %.2f €' % (commercial, ecart))

        rep = os.path.join(SORTIE, dossier(commercial))
        tr = tranches(lignes)
        emp = hashlib.sha1()
        for i, t in enumerate(tr, 1):
            emp.update(compact(t).encode('utf-8'))
            ecrire(os.path.join(rep, 'wml-ventes-%02d.js' % i), (
                '// WML · ventes {}/{} — {} lignes (jeu d\'un commercial, 24/09/2026).\n'
                '(function(){{var a=window.WML_SALES||(window.WML_SALES=[]);'
                'var c={};for(var i=0;i<c.length;i++)a.push(c[i]);}})();\n'
            ).format(i, len(tr), len(t), compact(t)))
        mes_codes = {d_off[v[0]] for v in detail}
        index = {'n': len(tr), 'e': emp.hexdigest()[:12]}
        for cle, rp in (('T', rep_t), ('E', rep_e)):
            index[cle] = {'act': rp['act'], 'nph': rp['nph'], 'no': rp['no'],
                          'rg': {c: r for c, r in rp['rg'].items() if c in mes_codes},
                          'rgg': {c: r for c, r in rp['rgg'].items() if c in mes_codes}}
        ecrire(os.path.join(rep, 'wml-ventes-index.js'), 'window.WML_TRANCHES_JEU = %s;\n' % compact(index))
        grp_jeu = {'P': grp_tout['P']}
        for cle in ('T', 'E'):
            grp_jeu[cle] = {g: v for g, v in grp_tout[cle].items()
                            if sum(1 for r in grp_actifs[cle][g] if not (comms_rang[r] & mes)) >= GRP_AUTRES}
        # Les deux espaces dans le même fichier se soustraient l'un de l'autre : la part Escale ne part
        # que chez un commercial Escale, et seulement si ce qui reste hors Escale n'isole pas 1 ou 2 officines.
        grp_jeu['E'] = {g: v for g, v in grp_jeu['E'].items()
                        if mes & set(ESCALE_COMMS)
                        and len(grp_actifs['T'].get(g, set()) - grp_actifs['E'][g]) not in (1, 2)}
        ecrire(os.path.join(rep, 'grp-agregats.js'), 'window.GRP_AGREGATS = %s;\n' % compact(grp_jeu))
        mes_ca = {k: v for k, v in off_ca.items() if comms_par_code.get(k, set()) & mes}
        # officines partagées avec un collègue : CA et fiche de carte recalculés sur SES lignes
        a_lui = {}
        for v in detail:
            dd = a_lui.setdefault(re.sub(r'[^0-9]', '', str(d_off[v[0]])), {'m': [0] * nb_mois, 'prod': {}})
            if v[1] in pos_mois and pos_mois[v[1]] < nb_mois:
                dd['m'][pos_mois[v[1]]] += v[6]
            dd['prod'][d_pro[v[3]]] = dd['prod'].get(d_pro[v[3]], 0) + v[6]
        partagee = lambda k: bool(comms_par_code.get(re.sub(r'[^0-9]', '', k), set()) - mes)
        vide = {'m': [0] * nb_mois, 'prod': {}}
        for k in [k for k in mes_ca if partagee(k)]:
            mes_ca[k] = [round(sum(a_lui.get(k, vide)['m'])), mes_ca[k][1]]
        ecrire(os.path.join(rep, 'wml-officines-ca.js'),
               tete_ca + 'window.WML_OFF_CA = {n:%d, m:%s%s};\n' % (len(mes_ca), json.dumps(mes_ca), suite_off(mes_ca, mes)))
        mes_det = {k: v for k, v in carte.items() if comms_par_code.get(re.sub(r'[^0-9]', '', k), set()) & mes}
        for k in [k for k in mes_det if partagee(k)]:
            dd = a_lui.get(re.sub(r'[^0-9]', '', k), vide)
            top = sorted(dd['prod'].items(), key=lambda x: -x[1])[:6]
            mes_det[k] = {'m': [round(x) for x in dd['m']], 'top': [[noms.get(c, c), round(x)] for c, x in top if x > 0],
                          'np': len(dd['prod']), 'pot': mes_det[k].get('pot')}
        ecrire(os.path.join(rep, 'carte-detail.js'), tete_det + 'window.CARTE_DETAIL=' + compact(mes_det) + ';\n')
        if mc_complet:   # « Notre marge » par client : SES lignes seulement (le jeu OPSO, fabriqué à part, n'en reçoit aucun)
            import generate_marge_clients as gmc
            ecrire(os.path.join(rep, 'marge-clients.js'), gmc.formater(marge_clients_du_jeu(mc_complet, mes)))
        print('  %-24s %s  %6d lignes à lui · %6d totaux réseau · %d tranche(s) · %d CA · %d fiches'
              % (commercial, dossier(commercial), len(detail), len(agreges), len(tr), len(mes_ca), len(mes_det)))
    jeu_opso(officines, d_off, ventes, off_ca, tete_ca, carte, tete_det)
    jeu_essentiels(officines, d_off, ventes, off_ca, tete_ca, carte, tete_det, rep_t, rep_e)
    print('%d jeux écrits dans crm/v2/ventes/' % (len(jeux) + 2))


def jeu_opso(officines, d_off, ventes, off_ca, tete_ca, carte, tete_det):
    """30/09/2026 — Will : « Emmanuel doit voir uniquement ce qui concerne OPSO ».
    Le jeu du profil commercial='OPSO' : le détail des ventes des adhérents
    (opso/opso-listing-2026.js), tous commerciaux confondus, et RIEN d'autre —
    aucun total du reste du réseau. Rapprochement = V2.applyOpsoPerimeter (v2-boot.js),
    à l'identique : sinon des ventes affichées aujourd'hui disparaîtraient."""
    txt = lire(os.path.join(BASE, 'opso', 'opso-listing-2026.js'))
    m = re.search(r'const OPSO_LISTING_2026 = (\[.*\]);', txt, re.S)
    listing = json.loads(m.group(1)) if m else sys.exit('ARRÊT : opso-listing-2026.js illisible')
    norm = lambda c: re.sub(r'^0+', '', re.sub(r'\D', '', str('' if c is None else c)))
    by_cip, by_nom = {}, {}
    for o in officines:   # = V2.mapOfficines : premier arrivé gardé
        c = norm(o.get('code') or o.get('id'))
        if c and c not in by_cip:
            by_cip[c] = o
        n = (o.get('name') or '').strip().upper()
        if n and n not in by_nom:
            by_nom[n] = o
    ids = set()
    debut_de = {}   # id officine -> compteur de mois du début de contrat (même codage que V2.moisDeMois : (année-2026)*12 + mois)
    for a in listing:
        db = by_cip.get(norm(a.get('cip') or a.get('code')))
        if not db:   # repli par nom, seulement si la ville concorde
            dn = by_nom.get((a.get('nom') or a.get('name') or '').strip().upper())
            va, vn = (a.get('ville') or '').strip().upper(), ((dn or {}).get('ville') or '').strip().upper()
            if dn and va and vn and va == vn:
                db = dn
        if db:
            ids.add(str(db.get('id')))
            m_deb = re.match(r'^(\d{4})-(\d{1,2})$', str(a.get('debut') or ''))
            if m_deb:
                debut_de[str(db.get('id'))] = (int(m_deb.group(1)) - 2026) * 12 + int(m_deb.group(2))
    rangs = {r for r, c in enumerate(d_off) if str(c) in ids}
    # 17/11/2026 — Will : un achat ne compte pour OPSO qu'à partir du MOIS d'adhésion (même règle que V2.applyOpsoPerimeter).
    debut_rang = {r: debut_de[str(c)] for r, c in enumerate(d_off) if str(c) in debut_de and r in rangs}
    lignes = [v for v in ventes if v[0] in rangs and v[1] >= debut_rang.get(v[0], v[1])]
    if not lignes:
        sys.exit('ARRÊT : jeu OPSO vide (%d officines rapprochées)' % len(ids))
    # applyOpsoPerimeter répartit les achats d'opso-stats sur les mois PRÉSENTS dans les
    # ventes : il faut les mêmes mois qu'avec le fichier complet, sinon les chiffres bougent.
    if {v[1] for v in lignes} != {v[1] for v in ventes}:
        sys.exit('ARRÊT : jeu OPSO, mois %s au lieu de %s' % (sorted({v[1] for v in lignes}), sorted({v[1] for v in ventes})))

    rep = os.path.join(SORTIE, dossier(OPSO))
    tr = tranches(lignes)
    emp = hashlib.sha1()
    for i, t in enumerate(tr, 1):
        emp.update(compact(t).encode('utf-8'))
        ecrire(os.path.join(rep, 'wml-ventes-%02d.js' % i), (
            '// WML · ventes {}/{} — {} lignes (jeu OPSO : ses adhérents seuls, 30/09/2026).\n'
            '(function(){{var a=window.WML_SALES||(window.WML_SALES=[]);'
            'var c={};for(var i=0;i<c.length;i++)a.push(c[i]);}})();\n'
        ).format(i, len(tr), len(t), compact(t)))
    # Repères comptés sur les adhérents OPSO seuls — jamais ceux du réseau.
    act, ca = {}, {}
    for v in lignes:
        act.setdefault(v[1], set()).add(v[0])
        ca[v[0]] = ca.get(v[0], 0) + v[6]
    rang = sorted(ca, key=lambda r: -ca[r])
    rep_o = {'act': {m: len(x) for m, x in act.items()}, 'nph': len(ca),
             'rg': {d_off[r]: i + 1 for i, r in enumerate(rang)}, 'no': len(rang), 'rgg': {}}
    ecrire(os.path.join(rep, 'wml-ventes-index.js'), 'window.WML_TRANCHES_JEU = %s;\n' % compact(
        {'n': len(tr), 'e': emp.hexdigest()[:12], 'T': rep_o, 'E': rep_o}))
    # Rien du réseau dans ce jeu : il détaille déjà tous ses adhérents, l'écran les compte lui-même.
    ecrire(os.path.join(rep, 'grp-agregats.js'), 'window.GRP_AGREGATS = {"P":[],"T":{},"E":{}};\n')
    cles = {re.sub(r'[^0-9]', '', i) for i in ids}
    mes_ca = {k: v for k, v in off_ca.items() if re.sub(r'[^0-9]', '', k) in cles}
    ecrire(os.path.join(rep, 'wml-officines-ca.js'),
           tete_ca + 'window.WML_OFF_CA = {n:%d, m:%s%s};\n' % (len(mes_ca), json.dumps(mes_ca), suite_off(mes_ca, opso=True)))
    mes_det = {k: v for k, v in carte.items() if re.sub(r'[^0-9]', '', k) in cles}
    ecrire(os.path.join(rep, 'carte-detail.js'), tete_det + 'window.CARTE_DETAIL=' + compact(mes_det) + ';\n')
    print('  %-24s %s  %6d lignes OPSO · %d officines · 0 total réseau · %d tranche(s) · %d CA · %d fiches'
          % (OPSO, dossier(OPSO), len(lignes), len(rangs), len(tr), len(mes_ca), len(mes_det)))


def jeu_essentiels(officines, d_off, ventes, off_ca, tete_ca, carte, tete_det, rep_t, rep_e):
    """27/11/2026 — Will : « donner aussi l'accès à Arthur sur son JARVIS à OPSO et à Essentiels Pharma ».
    Arthur Le Houerou est un commercial RESTREINT : dans l'app Essentiels (essentiels/v2) il charge ce jeu
    (groupements/config/essentiels.js `jeuVentes`), lisible côté serveur par les comptes de jarvis_acces_essentiels().
    Contenu : toutes les ventes des adhérentes (tous commerciaux confondus), RIEN du reste du réseau — l'écran
    (V2.perimetreParAlias) ne garde de toute façon que ces officines. Périmètre = V2.perimetreParAlias, à l'identique :
    les CIP que GRP_DEPART (crm/v2/groupement-alias.js) range sous « Essentiels Pharma », rapprochés par code puis id
    (premier arrivé gardé). Pas de marge-clients.js (« notre marge » par client), comme le jeu OPSO."""
    m = re.search(r'window\.GRP_DEPART = (\{.*?\});', lire(os.path.join(V2, 'groupement-alias.js')), re.S)
    norm = lambda c: re.sub(r'^0+', '', re.sub(r'\D', '', str('' if c is None else c)))
    # Couples « CIP : groupement » lus tels quels (guillemets simples dans le fichier) ; seuls ceux d'Essentiels comptent.
    cips = {norm(k) for k in re.findall(r'[\'"]([0-9]+)[\'"]\s*:\s*[\'"]Essentiels Pharma[\'"]', m.group(1)) if norm(k)} if m else set()
    if not cips:
        sys.exit('ARRÊT : GRP_DEPART illisible ou sans « Essentiels Pharma » (crm/v2/groupement-alias.js)')
    by_cip = {}
    for o in officines:   # = V2.perimetreParAlias : norm(p.code || p.id), premier arrivé gardé
        c = norm(o.get('code') or o.get('id'))
        if c and c not in by_cip:
            by_cip[c] = o
    ids = {str(by_cip[c].get('id')) for c in cips if c in by_cip}
    rangs = {r for r, c in enumerate(d_off) if str(c) in ids}
    lignes = [v for v in ventes if v[0] in rangs]
    if not lignes:
        sys.exit('ARRÊT : jeu Essentiels vide (%d CIP, %d officines rapprochées)' % (len(cips), len(ids)))

    rep = os.path.join(SORTIE, dossier(ESSENTIELS))
    tr = tranches(lignes)
    emp = hashlib.sha1()
    for i, t in enumerate(tr, 1):
        emp.update(compact(t).encode('utf-8'))
        ecrire(os.path.join(rep, 'wml-ventes-%02d.js' % i), (
            '// WML · ventes {}/{} — {} lignes (jeu Essentiels Pharma : ses adhérentes seules, 27/11/2026).\n'
            '(function(){{var a=window.WML_SALES||(window.WML_SALES=[]);'
            'var c={};for(var i=0;i<c.length;i++)a.push(c[i]);}})();\n'
        ).format(i, len(tr), len(t), compact(t)))
    # Repères du réseau (comme le jeu d'un commercial) : rangs réduits aux adhérentes, donc les mêmes que dans la vue complète.
    mes_codes = {d_off[r] for r in rangs}
    index = {'n': len(tr), 'e': emp.hexdigest()[:12]}
    for cle, rp in (('T', rep_t), ('E', rep_e)):
        index[cle] = {'act': rp['act'], 'nph': rp['nph'], 'no': rp['no'],
                      'rg': {c: r for c, r in rp['rg'].items() if c in mes_codes},
                      'rgg': {c: r for c, r in rp['rgg'].items() if c in mes_codes}}
    ecrire(os.path.join(rep, 'wml-ventes-index.js'), 'window.WML_TRANCHES_JEU = %s;\n' % compact(index))
    # Rien du réseau : le jeu détaille déjà toutes ses adhérentes, l'écran les compte lui-même.
    ecrire(os.path.join(rep, 'grp-agregats.js'), 'window.GRP_AGREGATS = {"P":[],"T":{},"E":{}};\n')
    cles = {re.sub(r'[^0-9]', '', i) for i in ids}
    mes_ca = {k: v for k, v in off_ca.items() if re.sub(r'[^0-9]', '', k) in cles}
    ecrire(os.path.join(rep, 'wml-officines-ca.js'),
           tete_ca + 'window.WML_OFF_CA = {n:%d, m:%s%s};\n' % (len(mes_ca), json.dumps(mes_ca), suite_off(mes_ca)))
    mes_det = {k: v for k, v in carte.items() if re.sub(r'[^0-9]', '', k) in cles}
    ecrire(os.path.join(rep, 'carte-detail.js'), tete_det + 'window.CARTE_DETAIL=' + compact(mes_det) + ';\n')
    print('  %-24s %s  %6d lignes Essentiels · %d/%d officines · 0 total réseau · %d tranche(s) · %d CA · %d fiches'
          % (ESSENTIELS, dossier(ESSENTIELS), len(lignes), len(rangs), len(cips), len(tr), len(mes_ca), len(mes_det)))


if __name__ == '__main__':
    main()
