#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
Scrape offilog.fr /meilleures-ventes (connecté, prix B2B) → classement des
ventes décroissant, avec prix + photo + EAN + marque.
Sortie : crm/v2/offilog-bestsellers-data.js  (const OFFILOG_BEST = [...])
"""

# ══════════════════════════════════════════════════════════════════════════
# ⚠️ 03/09/2026 — CE SCRIPT EST REMPLACÉ, ET IL EST DANGEREUX DE LE LANCER.
#
# Il écrit les PRIX B2B directement dans un fichier du dépôt, qui est PUBLIC
# et servi par GitHub Pages. C'est exactement la fuite qu'on vient de fermer :
# le relancer la rouvrirait, sans le moindre message d'erreur.
#
# À utiliser à la place — même travail, mais par navigateur réel (Playwright,
# le site rend sa liste en JavaScript) ET séparant le public du protégé :
#   node scraper_offilog_playwright.js
# ══════════════════════════════════════════════════════════════════════════
import sys as _sys
print(__doc__ or '')
print("ARRÊT : ce script réécrirait les prix B2B dans un fichier PUBLIC.")
print("Utiliser :  node scraper_offilog_playwright.js")
_sys.exit(2)

import re, time, json, sys, signal
import requests
from bs4 import BeautifulSoup

class _TO(Exception):
    pass
def _alarm(sig, frm):
    raise _TO()
signal.signal(signal.SIGALRM, _alarm)

def fetch(sess, url, hard=55):
    """GET avec garde-fou temps dur : ne peut jamais bloquer > hard secondes."""
    signal.alarm(hard)
    try:
        return sess.get(url, timeout=(10, 30))
    finally:
        signal.alarm(0)

BASE = "https://offilog.fr"
# ── Identifiants ────────────────────────────────────────────────────────────
# ⚠️ 03/09/2026 — ils étaient ÉCRITS EN CLAIR ici, dans un dépôt PUBLIC servi
# par GitHub Pages. N'importe qui pouvait se connecter à la plateforme Offilog.
# Ils se lisent désormais hors du dépôt : ~/.config/jarvis/offilog.json
#   {"email": "...", "password": "..."}
# ou, à défaut, dans les variables d'environnement OFFILOG_EMAIL / OFFILOG_PWD.
import os, json as _json
from pathlib import Path as _Path

def _identifiants():
    f = _Path.home() / '.config' / 'jarvis' / 'offilog.json'
    if f.exists():
        d = _json.loads(f.read_text(encoding='utf-8'))
        return d.get('email', ''), d.get('password', '')
    return os.environ.get('OFFILOG_EMAIL', ''), os.environ.get('OFFILOG_PWD', '')

EMAIL, PASSWORD = _identifiants()
if not EMAIL or not PASSWORD:
    raise SystemExit(
        "Identifiants Offilog absents. Crée ~/.config/jarvis/offilog.json "
        '({"email": "...", "password": "..."}) ou exporte OFFILOG_EMAIL / OFFILOG_PWD. '
        "Ne JAMAIS les réécrire dans ce fichier : le dépôt est public.")

PWD = PASSWORD

OUT = "/Users/williammorel/JARVIS/APP/crm/v2/offilog-bestsellers-data.js"
UA = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36"}

def log(*a):
    print(*a, flush=True)

s = requests.Session(); s.headers.update(UA)

# 1. Login
r = s.get(BASE + "/connexion?back=my-account", timeout=30)
soup = BeautifulSoup(r.text, "html.parser")
form = [f for f in soup.find_all("form") if f.find("input", {"name": "password"})][0]
data = {i.get("name"): i.get("value", "") for i in form.find_all("input") if i.get("name")}
data.update({"email": EMAIL, "password": PWD, "submitLogin": "1"})
r = s.post(BASE + "/connexion?back=my-account", data=data, timeout=30,
           headers={"Referer": BASE + "/connexion?back=my-account"})
if not ("mon-compte" in r.url or "Déconnexion" in r.text or "déconnexion" in r.text):
    log("ECHEC LOGIN"); sys.exit(1)
log("Login OK")

def parse_price(txt):
    if not txt: return None
    m = re.search(r'([\d\s ]+[.,]\d{2})', txt.replace(" ", ""))
    if not m: return None
    v = m.group(1).replace(" ", "").replace(" ", "").replace(",", ".")
    try: return round(float(v), 2)
    except ValueError: return None

# 2. Pagination par lots de 300 (réponse ~1 Mo, télécharge vite, ne s'étrangle pas)
RPP = 300
import json as _j, os as _o
# Marques absentes des catalogues Offilog : liste privée, hors dépôt (~/.config/jarvis/offilog-exclus.json).
_X = _j.load(open(_o.path.expanduser('~/.config/jarvis/offilog-exclus.json')))
_EXCLUS = [m.lower() for m in _X['marques']]
# Le relevé Offilog ne porte plus toujours la marque de la liste (01/12/2026) : on écarte aussi par code (EAN),
# codes lus dans le même fichier privé, hors dépôt.
_EXCLUS_EANS = {str(e).strip().zfill(13) for e in _X.get('eans', [])}
def _exclu(*t, ean=''):
    if str(ean or '').strip() and str(ean).strip().zfill(13) in _EXCLUS_EANS: return True
    return any(m in ' '.join(x or '' for x in t).lower() for m in _EXCLUS)

seen = set(); best = []; rank = 0
for page in range(1, 60):  # garde-fou : 60 lots × 300 = 18 000 produits max
    url = BASE + "/meilleures-ventes?resultsPerPage=" + str(RPP) + "&page=" + str(page)
    rp = None
    for attempt in range(3):
        try:
            rp = fetch(s, url); break
        except (_TO, Exception) as e:
            log("  retry lot", page, "(", type(e).__name__, ")"); time.sleep(2)
    if rp is None:
        log("  lot", page, "échoué 3x → skip"); continue
    sp = BeautifulSoup(rp.text, "html.parser")
    prods = sp.select(".js-product-miniature, article.product-miniature")
    new_before = len(seen)
    for p in prods:
        pid = p.get("data-id-product")
        if pid in seen: continue
        seen.add(pid)
        a = p.select_one("a.product_name") or p.select_one("a.product-thumbnail")
        href = a.get("href") if a else ""
        name = (a.get("title") or a.get_text(strip=True)) if a else ""
        img_el = p.select_one("img")
        img = ""
        if img_el:
            img = img_el.get("data-full-size-image-url") or img_el.get("data-src") or img_el.get("src") or ""
        man = p.select_one(".manufacturer a")
        brand = man.get_text(strip=True) if man else ""
        pr_el = p.select_one(".price")
        price = parse_price(pr_el.get_text(strip=True)) if pr_el else None
        ean_m = re.findall(r'(\d{13})', href)
        ean = ean_m[0] if ean_m else ""
        cat_m = re.findall(r'offilog\.fr/([a-z0-9\-]+)/\d+-', href)
        cat = cat_m[0] if cat_m else ""
        if _exclu(brand, name, ean=ean):
            continue   # marque de la liste privée (hors dépôt)
        rank += 1
        best.append({"rank": rank, "id": pid, "name": name, "brand": brand,
                     "price": price, "ean": ean, "img": img, "cat": cat, "url": href})
    added = len(seen) - new_before
    log("  lot", page, ":", len(prods), "vus,", added, "nouveaux →", len(best), "au total")
    if added == 0:
        log("  plus de nouveaux produits → fin"); break
    time.sleep(0.4)

log("TOTAL:", len(best), "produits")
with open(OUT, "w", encoding="utf-8") as f:
    f.write("// Offilog — Meilleures ventes (connecté, prix B2B) — scrape live\n")
    f.write("// {} produits classés par ventes décroissantes · prix + photo + EAN\n".format(len(best)))
    f.write("const OFFILOG_BEST = " + json.dumps(best, ensure_ascii=False) + ";\n")
    f.write("try{window.OFFILOG_BEST=OFFILOG_BEST;}catch(e){}\n")
import os
log("OK ->", OUT, "({:.0f} Ko)".format(os.path.getsize(OUT) / 1024))
