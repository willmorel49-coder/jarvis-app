/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Pilier 4 — PILOTAGE (tableau de bord commercial)
   À partir de V2.sales : CA net HT, marge pharmacien, familles, top pharma.
   Graphes en CSS/SVG pur — aucune dépendance externe. Zéro emoji.
   Mode OPSO : section groupement (taux activation, périmètres, top produits).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  // 30/11/2026 — libellés des moyennes de comparaison : « Intégral » devient « Escale » dans l'espace Escale (V2.moyTxt, v2-boot.js) ; inchangés ailleurs.
  function moyTxt(t) { return V2.moyTxt ? V2.moyTxt(t) : t; }
  // 30/11/2026 nuit — moyennes tirées des VENTES (pas du fichier de marge) : « Escale » dans l'espace Escale seulement (V2.moyTxtVentes, v2-boot.js).
  function moyTxtVentes(t) { return V2.moyTxtVentes ? V2.moyTxtVentes(t) : t; }
  // 30/11/2026 — à qui rapporte « Notre marge » : « Escale Pharma » dans l'espace Escale, « Intégral » ailleurs (même mot que la carte de marge).
  function marqueNom() { return (V2.notreMarge && V2.notreMarge.marque) ? V2.notreMarge.marque() : 'Intégral'; }
  var V2 = window.V2; if (!V2) return;
  // 26/11/2026 — thème d'un groupement : un bleu du socle JARVIS écrit dans ce module se lit dans une variable CSS posée par le thème
  // (essentiels-theme.css) ; sans elle (JARVIS, OPSO), repli = la valeur d'avant, à l'octet.
  function cvg(nom, repli) { try { var v = getComputedStyle(document.documentElement).getPropertyValue(nom).trim(); return v || repli; } catch (e) { return repli; } }

  // 26/11/2026 — lecteur du réglage de groupement, posé par v2-boot.js ; même définition si ce fichier est chargé
  // sans lui (bancs d'essai tests/*.test.mjs).
  V2.enGroupement = V2.enGroupement || function () { return !!(window.V2_GROUPEMENT || (window.V2_BRAND && window.V2_BRAND.opso)); };
  // 26/11/2026 — nom du groupement lu dans le réglage ; repli = texte OPSO d'avant, à l'octet (bancs sans v2-boot.js).
  function grpNom() { return (V2.groupement && V2.groupement.nom) || 'OPSO Santé'; }
  V2.pages = V2.pages || {};

  // ── State période (local module) ──────────────
  var PERIOD = 'current';            // 'current' | '3m' | 'year' | 'custom'
  // 15/09/2026 — Will : « analyser un mois ou une période donnée ». Bornes du
  // mode 'custom', en clés mois absolues (mkey) ; null = pas encore choisies.
  var PER_DU = null, PER_AU = null;
  var OUVERTS = {};                  // blocs dépliables laissés ouverts par Will
  // Carte « mois par mois » : dimension (familles / tranches) et unité (part / € / boîtes)
  var PM_DIM = 'fam', PM_UNIT = 'part';
  V2.piloPartsSet = function (what, val) {
    if (what === 'dim') PM_DIM = val; else PM_UNIT = val;
    OUVERTS['Répartition de mon chiffre d\'affaires'] = true;   // le choix ne referme pas le bloc
    V2.render();
  };

  // ── Couleurs familles → tokens de séries (spec signature) ─────
  // froid->cyan · biosim->violet cat · nr->ambre · princeps->bleu fiche · génériques->muted
  var FAM = [
    { key: 'froid',      label: 'Froid',         color: 'var(--c-froid)' },
    { key: 'generiques', label: 'Génériques',    color: 'var(--muted)' },
    { key: 'biosim',     label: 'Biosimilaires', color: 'var(--c-cat)' },
    { key: 'nr',         label: 'NR',            color: 'var(--c-amber)' },
    { key: 'princeps',   label: 'Princeps',      color: 'var(--c-fiche)' },
  ];

  // ── Tranches de prix (prix net grossiste / achat unitaire) ────
  // petits->ok · intermédiaires->info · chers->ambre · très chers->bad-d (critique)
  var TIERS = [
    { label: '0 – 4,33 €',     sub: 'petits prix',     color: 'var(--ok)' },
    { label: '4,33 – 468 €',   sub: 'intermédiaires',  color: 'var(--info)' },
    { label: '468 – 3 000 €',  sub: 'chers',           color: 'var(--c-amber)' },
    { label: '> 3 000 €',      sub: 'très chers',      color: 'var(--bad-d)' },
  ];
  function priceTier(pu) {
    pu = +pu || 0;
    if (pu < 4.33) return 0;
    if (pu < 468) return 1;
    if (pu < 3000) return 2;
    return 3;
  }

  // ── Ce qu'une boîte vendue rapporte à l'entreprise (marge produits) ──
  // Règle donnée par Will le 11/09/2026, sur le prix net unitaire de la boîte :
  //   · 0 – 4,33 €     → 0,12 € par boîte
  //   · 4,33 – 468 €   → 3,04 % du prix de la boîte
  //   · au-dessus de 468 € → 13 € par boîte (chers ET très chers)
  // Les bornes sont celles de priceTier : les deux lectures de l'écran coïncident.
  // Une ligne à quantité négative (avoir) rapporte négativement : c'est voulu.
  // Chaîne du froid (Will, 11/09/2026) : une boîte « froid » rapporte 0,63 € DE
  // PLUS que la règle ci-dessus, quel que soit son prix. Un produit est « froid »
  // au sens de l'index produit (is_froid, onglet « TOP Froid » du TOP IP), la
  // (lu directement sur is_froid depuis le 15/09/2026, voir estFroid).
  // Non remboursés (Will, 11/09/2026) : pas de barème par prix — le prix de vente
  // est le prix d'achat × 1,03, donc la marge d'une ligne = net vendu − net ÷ 1,03.
  // « NR » au sens de l'index produit (isNR, short list Sagitta), comme la
  // répartition par famille. Le supplément froid s'ajoute quand même.
  // Deux règles à part (Will, 10/10/2026) :
  //   · générique (nature déclarée, liste de marge-regles-data.js) → aucune marge,
  //     supplément froid compris ;
  //   · petit prix d'un produit de la liste PRIVÉE (window.MARGE_REGLES_PRIVE,
  //     fichier protégé chargé avec les ventes) → le montant par boîte que ce
  //     fichier indique, à la place de boitePetit. Le supplément froid n'est pas
  //     concerné. Montant, libellés et liste ne vivent PAS dans ce dépôt : sans
  //     le fichier, la règle ne s'applique pas et sa ligne ne s'affiche pas.
  var MARGE = { boitePetit: 0.12, tauxInter: 0.0304, boiteCher: 13, boiteFroid: 0.63, coefNR: 1.03 };
  // Réforme du 20/01/2027 (arrêté du 3/8/2026), pour les ventes dont l'année est 2027 ou plus : le palier
  // « petits prix » se coupe en deux (bascule 0,22 ÷ 0,0693 = 3,1746 € ; borne réglable ici) —
  // sous la bascule 0,088 € la boîte, de la bascule à 4,33 € 2,772 % du prix net ; froid 0,80 € la boîte.
  // Le reste (3,04 % de 4,33 à 468 €, 13 € au-delà, non remboursés, génériques) ne change pas.
  var MARGE_2027 = { an: 2027, seuilPetit: 3.1746, boitePetit: 0.088, tauxPetit2: 0.02772, boiteFroid: 0.80 };
  function enReforme(s) { return (+s.year || 0) >= MARGE_2027.an; }
  // case du bloc `pal` : 0 petits prix · 1 intermédiaires · 2 chers · 3 = « de 3,17 à 4,33 € » (2027 seulement)
  function caseMarge(s) {
    var t = priceTier(s.puNet);
    if (t === 0 && enReforme(s) && (+s.puNet || 0) >= MARGE_2027.seuilPetit) return 3;
    return t < 2 ? t : 2;
  }
  function reglePrivee() {
    var p = window.MARGE_REGLES_PRIVE; p = p && p.petitReduit;
    return p && p.cips && p.cips.length && isFinite(+p.boite) ? p : null;
  }
  function estNR(s, idx) { var info = (idx || productIndex())[normCip(s.artCode)]; return !!(info && info.isNR); }
  function estGenerique(s, idx) { var info = (idx || productIndex())[normCip(s.artCode)]; return !!(info && info.sansMarge); }
  function estPetitReduit(s, idx) {
    var info = (idx || productIndex())[normCip(s.artCode)];
    return !!(info && info.pr && !info.sansMarge && !info.isNR) && priceTier(s.puNet) === 0 && !!reglePrivee();
  }
  function margeBase(s, idx) {
    if (estGenerique(s, idx)) return 0;
    if (estNR(s, idx)) return (s.mntNetHt || 0) * (1 - 1 / MARGE.coefNR);
    var t = priceTier(s.puNet), q = +s.qte || 0;
    if (t === 0) {
      if (enReforme(s)) {
        if ((+s.puNet || 0) >= MARGE_2027.seuilPetit) return (s.mntNetHt || 0) * MARGE_2027.tauxPetit2;
        return q * (estPetitReduit(s, idx) ? +reglePrivee().boite : MARGE_2027.boitePetit);
      }
      return q * (estPetitReduit(s, idx) ? +reglePrivee().boite : MARGE.boitePetit);
    }
    if (t === 1) return (s.mntNetHt || 0) * MARGE.tauxInter;
    return q * MARGE.boiteCher;
  }
  // 15/09/2026 — lu sur is_froid et non plus via familyOf() : un biosimilaire froid
  // est rangé en « Biosimilaires » mais garde son supplément froid.
  function estFroid(s, idx) { var info = (idx || productIndex())[normCip(s.artCode)]; return !!(info && info.is_froid); }
  function margeFroid(s, idx) { return estFroid(s, idx) && !estGenerique(s, idx) ? (+s.qte || 0) * (enReforme(s) ? MARGE_2027.boiteFroid : MARGE.boiteFroid) : 0; }
  function margeVente(s, idx) { idx = idx || productIndex(); return margeBase(s, idx) + margeFroid(s, idx); }
  V2.piloMargeVente = margeVente;
  // 27/11/2026 — « Marge pharmacien générée » remonte du Suivi au Tableau de bord des groupements (choix de Will) :
  // MÊME calcul que le chiffre du Pilotage (mdlOf ligne à ligne, même index produit).
  V2.piloMargeGeneree = function (ventes) {
    var idx = productIndex(), t = 0, ca = 0;
    (ventes || []).forEach(function (s) { t += mdlOf(s, idx); ca += (s.mntNetHt || 0); });
    return { total: t, pct: ca > 0 ? t / ca * 100 : 0 };
  };
  // Cumul sur un lot de ventes : total + détail par palier (boîtes, CA, marge)
  // + les non remboursés à part (hors paliers) + le supplément chaîne du froid à
  // part : trois paliers + NR + froid = total.
  // 10/10/2026 — deux blocs de plus, hors paliers : `pr` (petits prix de la liste
  // privée) et `gen` (génériques, marge nulle) : trois paliers + NR + pr + gen + froid = total.
  function cumulMarge(ventes, idx) {
    idx = idx || productIndex();
    var r = { total: 0, pal: [{ q: 0, ca: 0, m: 0 }, { q: 0, ca: 0, m: 0 }, { q: 0, ca: 0, m: 0 }, { q: 0, ca: 0, m: 0 }], nr: { q: 0, ca: 0, m: 0 }, pr: { q: 0, ca: 0, m: 0 }, gen: { q: 0, ca: 0, m: 0 }, froid: { q: 0, m: 0 }, ca: 0, mois: {} };
    for (var i = 0; i < ventes.length; i++) {
      var s = ventes[i], k = caseMarge(s), m = margeBase(s, idx), mf = margeFroid(s, idx);
      var o = estGenerique(s, idx) ? r.gen : estNR(s, idx) ? r.nr : estPetitReduit(s, idx) ? r.pr : r.pal[k]; o.q += (+s.qte || 0); o.ca += (s.mntNetHt || 0); o.m += m;
      if (mf) { r.froid.q += (+s.qte || 0); r.froid.m += mf; }
      r.total += m + mf; r.ca += (s.mntNetHt || 0); r.mois[mkey(s.year, s.month)] = 1;
    }
    r.nbMois = Object.keys(r.mois).length;
    return r;
  }

  // ── Index produit cip13 → {has_ameli, is_froid, artnature, isNR} ──
  var _idx = null, _idxStamp = null;
  function normCip(c) { return String(c == null ? '' : c).replace(/\D/g, ''); }
  function productIndex() {
    var B = window.BENCHMARK || [];
    var S = window.SAGITTA_SHORTLIST || [];
    var F = window.FROID_CIPS || [];
    var PS = Array.isArray(window.PROD_STATS) ? window.PROD_STATS : [];
    var R = window.MARGE_REGLES || {}, RG = R.generiques || [], RS = (reglePrivee() || {}).cips || [];
    var BM = (window.BIOSIMILAIRES && window.BIOSIMILAIRES.molecules) || [];
    var stamp = B.length + 'x' + S.length + 'x' + F.length + 'x' + PS.length + 'x' + RG.length + 'x' + RS.length + 'x' + BM.length;
    if (_idx && _idxStamp === stamp) return _idx;
    var m = {};
    B.forEach(function (b) {
      var c = normCip(b.cip13); if (!c) return;
      m[c] = {
        has_ameli: !!b.has_ameli,
        is_froid: !!b.is_froid,
        artnature: b.artnature || '',
      };
    });
    // FROID_CIPS (froid-data.js) = sous-famille « Froid » du grossiste : 849 CIP13,
    // là où le benchmark n'en marquait que 54. Un produit y figurant est froid.
    F.forEach(function (c) {
      c = normCip(c); if (!c) return;
      if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
      m[c].is_froid = true;
    });
    // 15/09/2026 — le benchmark ne marque que 27 biosimilaires : PROD_STATS (f = 'biosim')
    // en connaît bien plus. Sans lui, la famille Biosimilaires restait à ~0 € partout.
    PS.forEach(function (r) {
      if (!r || r.f !== 'biosim') return;
      var c = normCip(r.c); if (!c) return;
      if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
      m[c].artnature = 'biosimilaire';
    });
    // 27/10/2026 — et la base officielle (window.BIOSIMILAIRES), celle de la carte « Biosimilaires par
    // laboratoire » : PROD_STATS ignore ~1 à 5 k€/mois de Yuflyma, Hyrimoz, Retacrit, énoxaparines…
    // rangés en Froid ou Princeps. Famille et carte comptent désormais les mêmes produits.
    BM.forEach(function (mol) {
      (mol.biosimilaires || []).forEach(function (b) {
        (b.cips || []).forEach(function (c) {
          c = normCip(c); if (!c) return;
          if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
          m[c].artnature = 'biosimilaire';
        });
      });
    });
    // SAGITTA = short list NR (non remboursable) : marque isNR=true
    S.forEach(function (s) {
      var c = normCip(s.cip13); if (!c) return;
      if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
      m[c].isNR = true;
    });
    // Génériques déclarés (marge-regles-data.js, aucune marge) et produits de la
    // liste privée (petit prix au montant du fichier protégé) — voir MARGE.
    RG.forEach(function (c) {
      c = normCip(c); if (!c) return;
      if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
      m[c].sansMarge = true;
    });
    RS.forEach(function (c) {
      c = normCip(c); if (!c) return;
      if (!m[c]) m[c] = { has_ameli: false, is_froid: false, artnature: '' };
      m[c].pr = true;
    });
    _idx = m; _idxStamp = stamp; return m;
  }

  // famille d'une vente (priorité : biosim > génériques > froid > NR > princeps)
  // 15/09/2026 — biosim passe devant froid : la plupart des biosimilaires sont froids,
  // et la famille Biosimilaires restait vide.
  // 27/10/2026 — choix de Will : « Génériques » = la liste officielle, même périmètre que la carte
  // « Génériques par génériqueur » (V2.estGeneriqueOfficiel), froid compris. La nature déclarée par
  // le grossiste rangeait en août ~63 k€ de vrais génériques en princeps et ~44 k€ en froid, et
  // comptait ~52 k€ de marques (Permixon, Spagulax). Elle reste la règle de la marge (estGenerique).
  // Table pas encore chargée (off === null) → l'ancien classement.
  function familyOf(sale, idx) {
    var cip = normCip(sale.artCode), info = idx[cip] || null;
    var off = V2.estGeneriqueOfficiel ? V2.estGeneriqueOfficiel(cip) : null;
    if (info) {
      if (info.artnature === 'biosimilaire') return 'biosim';
      if (off) return 'generiques';
      if (info.is_froid) return 'froid';
      if (off == null && (info.artnature === 'generique' || info.artnature === 'generique_partenaire')) return 'generiques';
      if (info.isNR) return 'nr';
    }
    // fallback sur artFamille texte des ventes
    var f = (sale.artFamille || '').toLowerCase();
    if (f) {
      if (/biosim/.test(f)) return 'biosim';
      if (off) return 'generiques';
      if (/froid|frigo|réfri|refri/.test(f)) return 'froid';
      if (off == null && /génér|gener|\bgx\b/.test(f)) return 'generiques';
      if (/\bnr\b|non.?rembours/.test(f)) return 'nr';
    }
    return off ? 'generiques' : 'princeps';
  }

  // remboursable = has_ameli ET pas NR Sagitta
  function isRemboursable(sale, idx) {
    var info = idx[normCip(sale.artCode)];
    if (!info) return false;
    return info.has_ameli && !info.isNR;
  }

  // marge pharmacien d'une ligne de vente (0 si non remboursable)
  function mdlOf(sale, idx) {
    if (!isRemboursable(sale, idx)) return 0;
    return V2.margeMDLboite(sale.puNet) * (sale.qte || 0);
  }

  // ── Périodes ──────────────────────────────────
  // clé mois absolue (pour tri/comparaison)
  function mkey(year, month) { return year * 12 + (month - 1); }

  // détecte la liste des (year,month) présents, triés croissant
  // 12/11/2026 (lot A) : mémorisé sur la référence de la liste et sa longueur — la passe sur ~2,3 M de lignes coûtait ~0,8 s À CHAQUE appel (6 appels par affichage)
  var AM_MEMO = { ref: null, n: -1, val: null };
  function availableMonths(sales) {
    if (AM_MEMO.ref === sales && AM_MEMO.n === sales.length) return AM_MEMO.val.slice();
    var seen = {};
    sales.forEach(function (s) {
      if (s.month && s.year) seen[mkey(s.year, s.month)] = { year: s.year, month: s.month };
    });
    var val = Object.keys(seen).map(function (k) { return seen[k]; })
      .sort(function (a, b) { return mkey(a.year, a.month) - mkey(b.year, b.month); });
    AM_MEMO = { ref: sales, n: sales.length, val: val };
    return val.slice();
  }

  var MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function nomMois(k) { return MN[((k % 12) + 12) % 12] + ' ' + Math.floor(k / 12); }

  // ── QUELS MOIS SONT VRAIMENT COMPARABLES ? ──────────────────────
  // ⚠️ Mesuré le 24/08/2026 sur l'intégralité des ventes : les fichiers ne
  // s'arrêtent PAS au même mois selon le commercial. À cette date, deux
  // secteurs s'arrêtaient deux mois avant les autres, quatre un mois avant,
  // et deux allaient jusqu'au bout.
  //
  // Le total réseau s'effondre donc sur les derniers mois — non pas parce que
  // le réseau perd des ventes, mais parce que la plupart des secteurs ne sont
  // plus dans le fichier. La vue « Tous » annonçait ainsi une chute de près de
  // 40 % sur 3 mois à un réseau qui n'avait rien perdu. Un signal faux est
  // pire qu'un signal absent, parce qu'on le croit.
  //
  // ⚠️ ET LA PARADE ÉVIDENTE — « écarter le dernier mois » — EST FAUSSE AUSSI.
  // Ce dernier mois est PLEIN pour les secteurs dont le fichier va jusqu'au
  // bout : c'était même le meilleur mois de l'un d'eux. L'écarter d'office
  // leur cachait leur mois le plus récent. Un garde-fou qui supprime de la
  // vraie donnée ne vaut pas mieux que le défaut qu'il corrige.
  //
  // La règle qui marche dans les deux cas : un mois de queue n'est retenu que
  // si TOUS les secteurs du périmètre regardé y figurent. Sur un seul
  // commercial, il n'y a qu'un secteur : rien n'est écarté, il voit tout son
  // fichier. Sur le réseau, les mois amputés sortent d'eux-mêmes.
  // Un second filet, la médiane, attrape le cas restant : un fichier arrêté en
  // PLEIN mois, où le secteur est présent mais avec une poignée de lignes.
  // 11/09/2026 — perf : mémorisé sur la référence du tableau (V2.sales, ou le
  // sous-tableau de V2.commSales, lui-même mémorisé). Deux appels par rendu,
  // cinq rendus par clic : dix passes complètes pour un résultat identique.
  var _ancMemo = [];
  function ancreComplete(ventes) {
    for (var mi = 0; mi < _ancMemo.length; mi++) if (_ancMemo[mi].ref === ventes) return _ancMemo[mi].val;
    var val = ancreCompleteCalc(ventes);
    _ancMemo.push({ ref: ventes, val: val }); if (_ancMemo.length > 6) _ancMemo.shift();
    return val;
  }
  function ancreCompleteCalc(ventes) {
    var parMois = {}, i;
    for (i = 0; i < ventes.length; i++) {
      var s = ventes[i];
      if (!s.month || !s.year) continue;
      var k = mkey(s.year, s.month);
      var o = parMois[k] || (parMois[k] = { ca: 0, sect: {} });
      o.ca += (s.mntNetHt || 0);
      var cs = s.commercial || '—';
      (o.sect[cs] || (o.sect[cs] = {}))[s.pharmacyId] = 1;
      (o.off || (o.off = {}))[s.pharmacyId] = 1;
    }
    var cles = Object.keys(parMois).map(Number).sort(function (a, b) { return a - b; });
    if (!cles.length) return null;
    // 16/11/2026 — un secteur PARTI n'est plus attendu (même règle que couverture_mois du générateur) :
    // absent d'un mois, il est « couvert » si son dernier mois présent comptait moins de 5 officines, ou si
    // au moins la moitié de ces officines achètent ce mois-ci chez un autre commercial (clients repris).
    // Pauline A. (partie en août 2026, clients chez Céline et Inès) calait le réseau sur août, sans rien dire.
    // Un fichier qui MANQUE reste écarté : ses officines n'achètent chez personne d'autre.
    function secteurCouvert(c, ki) {
      for (var j = ki - 1; j >= 0; j--) {
        var avant = parMois[cles[j]].sect[c];
        if (!avant) continue;
        var ids = Object.keys(avant), rep = 0;
        if (ids.length < 5) return true;
        ids.forEach(function (id) { if (parMois[cles[ki]].off[id]) rep++; });
        return 2 * rep >= ids.length;
      }
      return false;
    }

    // 11/09/2026 — seuls les secteurs RÉGULIERS (présents au moins un mois sur
    // deux) comptent : un code qui n'a vendu qu'en juillet faisait écarter août
    // du réseau entier, alors que les 23 autres secteurs y étaient.
    var presence = {};
    cles.forEach(function (k) {
      for (var c in parMois[k].sect) presence[c] = (presence[c] || 0) + 1;
    });
    var seuil = Math.ceil(cles.length / 2), nbSect = {}, maxSect = 0;
    for (var c in presence) if (presence[c] >= seuil) maxSect++;
    cles.forEach(function (k, ki) {
      nbSect[k] = 0;
      for (var c2 in presence) if (presence[c2] >= seuil && (parMois[k].sect[c2] || secteurCouvert(c2, ki))) nbSect[k]++;
    });

    var complets = cles.slice(), ecartes = [], raison = '';
    // 1. mois de queue auxquels il manque des secteurs
    while (complets.length > 1 && nbSect[complets[complets.length - 1]] < maxSect) {
      ecartes.push(complets.pop());
      raison = 'secteurs';
    }
    // 2. mois de queue manifestement arrêté en cours de route
    var tri = complets.map(function (k) { return parMois[k].ca; }).sort(function (a, b) { return a - b; });
    var med = tri[Math.floor(tri.length / 2)];
    while (complets.length > 1 && parMois[complets[complets.length - 1]].ca < med * 0.6) {
      ecartes.push(complets.pop());
      raison = raison || 'partiel';
    }

    var dispo = {};
    complets.forEach(function (k) { dispo[k] = 1; });
    return {
      ancre: complets[complets.length - 1],
      dispo: dispo,
      maxSect: maxSect,
      raison: raison,
      ecartes: ecartes.sort(function (a, b) { return a - b; }).map(nomMois)
    };
  }

  // La phrase qui dit ce qui a été écarté, et POURQUOI. Un mois retiré en
  // silence, c'est un écran qui a l'air de couvrir une période qu'il ne couvre pas.
  function phraseEcart(anc) {
    if (!anc || !anc.ecartes.length) return '';
    var pluriel = anc.ecartes.length > 1;
    return anc.ecartes.join(', ') + (pluriel ? ' sont écartés : ' : ' est écarté : ') +
      (anc.raison === 'secteurs'
        ? 'les ventes de tous les secteurs n\'y sont pas encore.'
        : 'le fichier de ventes s\'arrête en cours de mois.');
  }

  // renvoie {label, prevLabel, inPeriod(sale), inPrev(sale), prevComplet}
  function periodFilter(sales, mode, anc) {
    var months = availableMonths(sales);
    if (!months.length) return null;
    var lastK = anc && anc.ancre != null
      ? anc.ancre
      : mkey(months[months.length - 1].year, months[months.length - 1].month);
    var dispo = (anc && anc.dispo) || null;
    function couvert(a, b) {
      if (!dispo) return true;
      for (var k = a; k <= b; k++) { if (!dispo[k]) return false; }
      return true;
    }

    // Chaque période rend aussi ses bornes (du, au) : les blocs plus bas en ont
    // besoin pour se restreindre aux mêmes mois (mois par mois, graphe 13 mois).
    function borne(o, du, au) {
      o.du = du; o.au = au;
      o.incomplets = [];
      if (dispo) for (var k = du; k <= au; k++) { if (!dispo[k] && existe[k]) o.incomplets.push(nomMois(k)); }
      return o;
    }
    var existe = {};
    months.forEach(function (m) { existe[mkey(m.year, m.month)] = 1; });

    if (mode === 'custom' && PER_DU != null && PER_AU != null) {
      // Période choisie à la main, du mois A au mois B (inclus). La comparaison
      // se fait à la même durée, juste avant — et seulement si le fichier la couvre.
      var du = Math.min(PER_DU, PER_AU), au = Math.max(PER_DU, PER_AU), n = au - du + 1;
      var libDu = cap(MN[du % 12]), libAu = MN[au % 12];
      var ya = Math.floor(du / 12), yb = Math.floor(au / 12);
      return borne({
        label: n === 1 ? libDu + ' ' + ya
          : (ya === yb ? libDu + ' → ' + libAu + ' ' + yb : libDu + ' ' + ya + ' → ' + libAu + ' ' + yb),
        prevLabel: n === 1 ? 'mois précédent' : n + ' mois précédents',
        prevComplet: couvert(du - n, du - 1) && !!existe[du - n],
        inPeriod: function (s) { var k = mkey(s.year, s.month); return k >= du && k <= au; },
        inPrev: function (s) { var k = mkey(s.year, s.month); return k >= du - n && k <= du - 1; },
      }, du, au);
    }
    if (mode === 'current') {
      // Le dernier mois retenu du périmètre regardé.
      var idx = months.length - 1;
      while (idx > 0 && mkey(months[idx].year, months[idx].month) > lastK) idx--;
      var cur = months[idx], curK = mkey(cur.year, cur.month);
      return borne({
        label: cap(MN[cur.month - 1]) + ' ' + cur.year,
        prevLabel: 'mois précédent',
        prevComplet: couvert(curK - 1, curK - 1),
        inPeriod: function (s) { return mkey(s.year, s.month) === curK; },
        inPrev: function (s) { return mkey(s.year, s.month) === curK - 1; },
      }, curK, curK);
    }
    if (mode === '3m') {
      var startK = lastK - 2, pStart = lastK - 5, pEnd = lastK - 3;
      return borne({
        label: '3 derniers mois',
        prevLabel: '3 mois précédents',
        // ⚠️ Le fichier ne remonte qu'à janvier : la fenêtre précédente peut
        // n'en contenir que deux. Comparer 3 mois à 2 fabrique un +50 % sorti
        // de nulle part. On le DIT plutôt que de l'afficher.
        prevComplet: couvert(pStart, pEnd),
        inPeriod: function (s) { var k = mkey(s.year, s.month); return k >= startK && k <= lastK; },
        inPrev: function (s) { var k = mkey(s.year, s.month); return k >= pStart && k <= pEnd; },
      }, startK, lastK);
    }
    // year = année du dernier mois retenu, arrêtée à ce mois-là
    var y = Math.floor(lastK / 12);
    return borne({
      label: 'Année ' + y,
      prevLabel: 'année ' + (y - 1),
      prevComplet: false,
      inPeriod: function (s) { return s.year === y && mkey(s.year, s.month) <= lastK; },
      inPrev: function (s) { return s.year === y - 1; },
    }, y * 12, lastK);
  }

  // ── helpers ───────────────────────────────────
  function cap(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
  var esc = V2.esc || function (s) { return String(s == null ? '' : s); };

  function pharmaName(id) {
    var p = (V2.pharmacies || []).filter(function (x) { return x.id === id; })[0];
    return p ? p.name : 'Pharmacie ' + id;
  }
  function pharmaColor(id, fallback) {
    var p = (V2.pharmacies || []).filter(function (x) { return x.id === id; })[0];
    return (p && p.color) || fallback;
  }

  // ⚠️ `complet` : la période de comparaison est-elle vraiment couverte par le
  // fichier ? Sinon on ne calcule RIEN. Comparer trois mois à deux fabrique un
  // écart qui n'existe pas, et personne ne peut le deviner à l'écran.
  // Optionnel et vrai par défaut : la fiche officine (v2-pharma.js) appelle
  // cette fonction avec trois arguments.
  function deltaHtml(cur, prev, prevLabel, complet) {
    if (complet === false) {
      return '<div class="v2-kpi-d" style="color:var(--muted)">pas de comparaison : ' +
        esc(prevLabel || 'la période précédente') + ' — le fichier de ventes ne remonte pas jusque-là</div>';
    }
    if (!isFinite(prev) || prev === 0) {
      if (cur > 0) return '<div class="v2-kpi-d up">Nouvelle période</div>';
      return '<div class="v2-kpi-d" style="color:var(--muted)">—</div>';
    }
    var d = (cur - prev) / Math.abs(prev) * 100;
    var up = d >= 0;
    var arrow = up ? '▲' : '▼';
    return '<div class="v2-kpi-d ' + (up ? 'up' : 'dn') + '">' + arrow + ' ' +
      (up ? '+' : '') + d.toFixed(1).replace('.', ',') + ' % vs ' + esc(prevLabel || 'préc.') + '</div>';
  }

  // ═══════════════════════════════════════════════════════════════
  // « MOI vs LE RÉSEAU » — repère de répartition
  // Une seule barre : la mienne remplie, et un trait là où se tient le
  // réseau entier. Deux barres empilées, ce serait deux fois plus d'encre
  // pour la même information.
  // ═══════════════════════════════════════════════════════════════
  function legendeReseau(actif, label) {
    if (!actif) return '';
    return '<div class="pilo-legende">Le trait sur chaque barre, c\'est le réseau' +
      (label ? ' — ' + esc(label) : '') + '. ' +
      'L\'euro indiqué, c\'est ce que la ligne pèserait en plus ou en moins si vous étiez réparti comme lui, ' +
      'à chiffre d\'affaires identique.</div>';
  }

  function barreComparee(pct, ref, color) {
    var bar = '<div class="pilo-bar' + (ref == null ? '' : ' cmp') + '">' +
      '<span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + color + '"></span>';
    if (ref != null) {
      bar += '<span class="pilo-ref" style="left:' + Math.min(100, Math.max(0, ref)).toFixed(1) + '%" ' +
        'title="Réseau : ' + ref.toFixed(1).replace('.', ',') + ' %"></span>';
    }
    return bar + '</div>';
  }

  // « réseau 12,9 % · −4,2 pts · N € sous le réseau »
  // Le montant est une différence de RÉPARTITION à CA total identique, pas une
  // prévision : c'est ce que la ligne pèserait si mon mélange était celui du
  // réseau. Le dire, sinon on le lit comme un manque à gagner promis.
  function ecartLigne(pct, ref, monTotal, suffixe) {
    if (ref == null) return suffixe ? '<div class="pilo-tier-meta mono">' + suffixe + '</div>' : '';
    var pts = pct - ref;
    var euros = monTotal * ref / 100 - monTotal * pct / 100;   // = monTotal * (ref - pct) / 100
    var sens = pts >= 0 ? 'au-dessus du réseau' : 'sous le réseau';
    var cls = Math.abs(pts) < 1 ? 'eq' : (pts >= 0 ? 'up' : 'dn');
    return '<div class="pilo-tier-meta mono">' +
      '<span class="pilo-ecart ' + cls + '">' + (pts >= 0 ? '+' : '−') + Math.abs(pts).toFixed(1).replace('.', ',') + ' pts</span>' +
      ' réseau ' + ref.toFixed(1).replace('.', ',') + ' %' +
      (Math.abs(euros) >= 1 ? ' · ' + V2.fmtNum(Math.abs(euros)) + ' € ' + sens : '') +
      (suffixe ? ' · ' + suffixe : '') +
      '</div>';
  }

  // ═══════════════════════════════════════════════════════════════
  // LE MARCHÉ FRANCE — ce que le pays achète de plus, et de moins
  //
  // Source : Medic'AM (boîtes remboursées en ville, tous régimes, toutes
  // officines). ⚠️ Ce bloc ne parle PAS du réseau Intégral : c'est le marché
  // français. Les deux repères de cette page sont volontairement séparés et
  // étiquetés — les confondre, c'est annoncer une tendance nationale sur un
  // chiffre maison.
  //
  // Trois filtres, et leur raison :
  //  · PRINCEPS uniquement. Sur un générique, un −95 % ou un +300 % est
  //    presque toujours un TRANSFERT entre génériqueurs : la molécule ne
  //    bouge pas, c'est le laboratoire qui change de main. L'afficher comme
  //    une tendance du marché serait faux. Même règle que le Copilote.
  //  · POIDS : au moins POIDS_MINI boîtes par pharmacie et par an en France.
  //    Demande de Will — « vraiment des produits qui ont du poids, pas des
  //    petits trucs sans utilité ». Sans ce plancher, la liste se remplit de
  //    références à +300 % qui pèsent 34 boîtes par an.
  //  · MOUVEMENT : au moins MOUVEMENT_MINI % d'écart sur un an.
  // Classement par POIDS × AMPLEUR, pas par pourcentage : sinon un produit
  // minuscule qui double passe devant le Doliprane qui recule de 7 %.
  //
  // ⚠️ Les valeurs de TENDANCE sont BORNÉES par leur générateur à +300 et
  // −95 (generate_tendance.py). On ne les affiche donc jamais comme des
  // mesures exactes : « ≥ +300 % » et « ≤ −95 % ».
  // ═══════════════════════════════════════════════════════════════
  var POIDS_MINI = 150;        // boîtes / pharmacie / an, marché France
  var MOUVEMENT_MINI = 5;      // % sur un an
  var BORNE_HAUT = 300, BORNE_BAS = -95;   // bornes du générateur

  function estPrinceps(f) { return f === 'pr_low' || f === 'pr_mid' || f === 'pr_high'; }
  function tendanceFr(cip) {
    var T = window.TENDANCE;
    if (!T || !T.data) return null;
    var v = T.data[String(cip)];
    return v == null ? null : v;
  }
  function poidsFr(cip) {
    var A = window.AMELI_AVG;
    if (!A || !A.data) return null;
    var v = A.data[String(cip)];
    return v == null ? null : v;
  }
  function stockIp(cip) {
    var S = window.STOCK_IP;
    return (S && S.data && S.data[String(cip)]) || 0;
  }

  // « 01/02/03/04 » → « janv., févr., mars, avr. » — LU dans la donnée,
  // jamais écrit en dur : le jour où le générateur ajoute un mois, la phrase
  // à l'écran doit bouger toute seule.
  function moisLisibles(txt) {
    if (!txt) return '';
    return String(txt).split('/').map(function (m) {
      var i = parseInt(m, 10);
      return (i >= 1 && i <= 12) ? MN[i - 1] : m;
    }).join(' ');
  }

  function buildMarcheFranceCard(cur) {
    var PS = window.PROD_STATS;
    if (!PS || !PS.length || !window.TENDANCE || !window.AMELI_AVG) return '';

    // Mes ventes de la période, par produit
    var monCa = {}, mesOff = {}, monTotal = 0;
    cur.forEach(function (s) {
      var c = normCip(s.artCode); if (!c) return;
      monCa[c] = (monCa[c] || 0) + (s.mntNetHt || 0);
      (mesOff[c] || (mesOff[c] = {}))[s.pharmacyId] = 1;
      monTotal += (s.mntNetHt || 0);
    });

    var lignes = [];
    for (var i = 0; i < PS.length; i++) {
      var r = PS[i];
      if (!r || !estPrinceps(r.f)) continue;
      var c = normCip(r.c); if (!c) continue;
      var g = tendanceFr(c); if (g == null || Math.abs(g) < MOUVEMENT_MINI) continue;
      var poids = poidsFr(c); if (!(poids >= POIDS_MINI)) continue;
      lignes.push({
        cip: c, nom: r.d || c, g: g, poids: poids,
        score: poids * Math.abs(g),
        stock: stockIp(c),
        ca: monCa[c] || 0,
        nbOff: Object.keys(mesOff[c] || {}).length
      });
    }
    if (!lignes.length) return '';

    // Mon exposition : la part de mon CA posée sur ces marchés-là.
    var expoUp = 0, expoDn = 0;
    lignes.forEach(function (l) { if (l.g > 0) expoUp += l.ca; else expoDn += l.ca; });

    var hausse = lignes.filter(function (l) { return l.g > 0; }).sort(function (a, b) { return b.score - a.score; });
    var baisse = lignes.filter(function (l) { return l.g < 0; }).sort(function (a, b) { return b.score - a.score; });

    function pctTxt(g) {
      if (g >= BORNE_HAUT) return '≥ +' + BORNE_HAUT + ' %';
      if (g <= BORNE_BAS) return '≤ ' + String(BORNE_BAS).replace('-', '−') + ' %';
      return (g > 0 ? '+' : '−') + Math.abs(g) + ' %';
    }
    function ligne(l) {
      var up = l.g > 0;
      return '<div class="pilo-mf-row">' +
        '<span class="pilo-mf-pct ' + (up ? 'up' : 'dn') + ' mono">' + (up ? '▲' : '▼') + ' ' + pctTxt(l.g) + '</span>' +
        '<span class="pilo-mf-main">' +
          '<span class="pilo-mf-nom">' + esc(l.nom) + '</span>' +
          '<span class="pilo-mf-meta mono">' + V2.fmtNum(l.poids) + ' boîtes/pharmacie/an en France' +
            // La pastille stock ne s'affiche QUE sur les hausses : là elle veut
            // dire « proposable dès demain ». Sur une baisse elle n'apprend rien
            // à un commercial, et répétée seize fois elle ne fait que du bruit.
            (up && l.stock > 0 ? '<span class="pilo-mf-stk">en stock Intégral</span>' : '') +
          '</span>' +
        '</span>' +
        '<span class="pilo-mf-moi mono">' +
          (l.ca > 0
            ? '<b>' + V2.fmtNum(l.ca) + ' €</b><small>' + l.nbOff + ' officine' + (l.nbOff > 1 ? 's' : '') + '</small>'
            : '<b class="zero">vous n\'en vendez pas</b><small>&nbsp;</small>') +
        '</span>' +
      '</div>';
    }
    function colonne(titre, sousTitre, arr, cls) {
      if (!arr.length) return '<div class="pilo-mf-col"><div class="pilo-mf-h ' + cls + '">' + esc(titre) + '</div>' +
        '<div class="v2-empty"><div class="v2-empty-d">Aucun mouvement marqué sur la période.</div></div></div>';
      var vus = arr.slice(0, 8), reste = arr.slice(8, 25);
      return '<div class="pilo-mf-col">' +
        '<div class="pilo-mf-h ' + cls + '"><span>' + esc(titre) + '<small>' + esc(sousTitre) + '</small></span>' +
          '<span class="pilo-mf-h-moi">vous<small>sur la période</small></span></div>' +
        vus.map(ligne).join('') +
        (reste.length
          ? '<details class="pilo-mf-more"><summary>Voir ' + reste.length + ' produit' + (reste.length > 1 ? 's' : '') + ' de plus</summary>' +
            reste.map(ligne).join('') + '</details>'
          : '') +
      '</div>';
    }

    var mT = (window.TENDANCE.meta) || {}, mA = (window.AMELI_AVG.meta) || {};
    var fenetre = moisLisibles(mT.mois);
    var expoTxt = monTotal > 0
      ? '<div class="pilo-mf-expo">' +
          '<span><b class="up">' + (expoUp / monTotal * 100).toFixed(1).replace('.', ',') + ' %</b> de votre chiffre d\'affaires ' +
            'est sur des produits que la France achète de plus en plus</span>' +
          '<span><b class="dn">' + (expoDn / monTotal * 100).toFixed(1).replace('.', ',') + ' %</b> sur des produits en recul</span>' +
        '</div>'
      : '';

    return '<div class="v2-card pilo-mf">' +
      '<div class="pilo-mf-src">' + ICO('spark', 15) + 'Medic\'AM' + (fenetre ? ' · ' + esc(fenetre) + ' 2026 vs 2025' : '') + '</div>' +
      expoTxt +
      '<div class="pilo-mf-grid">' +
        colonne('Ce que la France achète de plus', 'les plus gros mouvements à la hausse', hausse, 'up') +
        colonne('Ce que la France achète de moins', 'les plus gros mouvements à la baisse', baisse, 'dn') +
      '</div>' +
      '<div class="pilo-mf-note">Boîtes remboursées en ville sur toute la France' +
        (fenetre ? ', ' + esc(fenetre) + ' 2026 comparés aux mêmes mois de 2025' : '') + '. ' +
        'Le poids est une moyenne par officine' + (mA.periode ? ' sur ' + esc(String(mA.periode).replace('→', ' → ')) : '') + '. ' +
        'Princeps uniquement : sur un générique, une variation de cette ampleur est presque toujours un changement de génériqueur, ' +
        'pas un mouvement du marché. Classement par poids du marché multiplié par l\'ampleur du mouvement — ' +
        'seuls les produits au-dessus de ' + POIDS_MINI + ' boîtes par pharmacie et par an y figurent.</div>' +
    '</div>';
  }

  // ═══════════════════════════════════════════════════════════════
  // MES PRODUITS — mon secteur, les collègues, la France
  //
  // Le Pilotage ne montrait aucun produit : on savait combien on vendait,
  // jamais quoi. Ce bloc répond aux deux questions ensemble.
  //
  // ⚠️ REFONTE DU 24/08/2026 (demande de Will, mot pour mot) : « comparatif
  // entre mon secteur, secteur des collègues commerciaux au global et aussi
  // France avec les stats Ameli ». La première version croisait les
  // DÉPARTEMENTS et les catégories de prix — un découpage géographique, pas
  // un comparatif. Trois lignes de référence remplacent la grille :
  //
  //   · Mon secteur
  //   · Les autres secteurs réunis   ← jamais un collègue nommé
  //   · La France                    ← marché remboursable, Medic'AM
  //
  // On touche une catégorie de prix, la liste dessous ne garde que ces
  // produits. Les LIGNES ne sont pas cliquables : filtrer sur « les autres
  // secteurs » afficherait le détail produit des collègues, et cet écran ne
  // montre jamais le portefeuille de quelqu'un d'autre.
  //
  // ⚠️ LES DEUX CÔTÉS DOIVENT MESURER LA MÊME CHOSE.
  // Medic'AM ne connaît que le REMBOURSABLE. Comparer tout mon chiffre
  // d'affaires — NR et parapharmacie comprises — à un marché qui les ignore
  // donnerait un écart entièrement fabriqué par la différence de périmètre.
  // Par défaut, les trois lignes portent donc sur le seul univers Medic'AM,
  // et l'écran DIT quelle part du chiffre d'affaires cela représente.
  // Le bouton « Tout mon chiffre » rend la vue complète — et retire alors la
  // ligne France, parce qu'elle ne serait plus comparable.
  // ═══════════════════════════════════════════════════════════════
  var BASE = 'ameli';               // 'ameli' (comparable France) | 'tout'
  var CELL = { t: null };           // catégorie de prix retenue (null = toutes)
  var GIS_TIER = null;              // catégorie de prix du gisement (null = toutes)
  var PROD_MAX = 25;                // produits montrés avant dépliage

  // Désignation d'un produit. PROD_STATS couvre 98,6 % du chiffre d'affaires,
  // BENCHMARK complète. ⚠️ Le reste n'a de nom NULLE PART : on affiche alors
  // le code CIP tel quel plutôt qu'un libellé inventé ou une ligne masquée —
  // une de ces références pesait à elle seule 65 k€ sur un mois.
  var _nomIdx = null, _nomStamp = '';
  function prodNoms() {
    var PS = window.PROD_STATS || [], B = window.BENCHMARK || [];
    var stamp = PS.length + 'x' + B.length;
    if (_nomIdx && _nomStamp === stamp) return _nomIdx;
    var m = {}, i;
    for (i = 0; i < B.length; i++) {
      var b = B[i], cb = normCip(b.cip13);
      if (cb && b.designation) m[cb] = { nom: b.designation, fam: null };
    }
    for (i = 0; i < PS.length; i++) {
      var r = PS[i], c = normCip(r.c);
      if (!c) continue;
      m[c] = { nom: r.d || (m[c] && m[c].nom) || '', fam: r.f || null };
    }
    _nomIdx = m; _nomStamp = stamp; return m;
  }

  function famLabel(key) {
    for (var i = 0; i < FAM.length; i++) { if (FAM[i].key === key) return FAM[i]; }
    return null;
  }

  // Un produit est-il suivi par Medic'AM ? C'est la définition de l'univers
  // comparable : même liste de produits des deux côtés, pas une approximation.
  function suiviAmeli(cip) {
    var A = window.AMELI_AVG;
    return !!(A && A.data && A.data[String(cip)] > 0);
  }

  // ── LA FRANCE, par catégorie de prix ────────────────────────────
  // Medic'AM donne des BOÎTES remboursées par pharmacie et par an ; le
  // Pilotage raisonne en euros. On valorise donc chaque produit à son tarif
  // grossiste officiel (window.PPHT) et on range le résultat dans la même
  // catégorie de prix que les ventes. 96,5 % des produits Medic'AM ont un
  // tarif ; les autres sortent du calcul, ils ne sont pas devinés.
  //
  // ⚠️ Le total obtenu (~36 Md€ par an) est un ORDRE DE GRANDEUR du marché
  // officine remboursable valorisé au tarif grossiste, pas un chiffre
  // officiel. On ne l'affiche pas : seules les PARTS servent ici.
  var _frCache = null;
  function franceParTranche() {
    if (_frCache) return _frCache;
    var A = window.AMELI_AVG, P = window.PPHT;
    if (!A || !A.data || !P) return null;
    var base = (A.meta && A.meta.base) || 20000;
    var t = [0, 0, 0, 0], n = 0, sansPrix = 0;
    for (var c in A.data) {
      var pp = P[c];
      if (!(pp > 0)) { sansPrix++; continue; }
      t[priceTier(pp)] += A.data[c] * base * pp;
      n++;
    }
    var tot = t[0] + t[1] + t[2] + t[3];
    if (!(tot > 0)) return null;
    _frCache = { t: t, tot: tot, n: n, sansPrix: sansPrix, meta: A.meta || {} };
    return _frCache;
  }

  function buildProduitsCard(cur, monSecteur, periodeLabel) {
    if (!cur.length) return '';
    var noms = prodNoms();
    var fr = franceParTranche();
    var comparable = BASE === 'ameli' && !!fr;

    // ── Les trois répartitions, en une seule passe ──────────────
    // `retenu` = la ligne entre-t-elle dans l'univers mesuré ? Une seule
    // définition, appliquée aux trois lignes ET à la liste de produits :
    // c'est ce qui garantit que les pourcentages affichés et les produits
    // affichés parlent du même ensemble.
    function retenu(s) { return BASE !== 'ameli' || suiviAmeli(normCip(s.artCode)); }

    var moiT = [0, 0, 0, 0], autresT = [0, 0, 0, 0], i;
    var nAutres = {}, caRetenu = 0, caTotal = 0;
    for (i = 0; i < cur.length; i++) {
      var v = cur[i], m = (v.mntNetHt || 0);
      caTotal += m;
      if (!retenu(v)) continue;
      caRetenu += m;
      var t = priceTier(v.puNet);
      if (monSecteur && v.commercial !== monSecteur) {
        autresT[t] += m;
        if (v.commercial) nAutres[v.commercial] = 1;
      } else {
        moiT[t] += m;
      }
    }
    var moiTot = moiT[0] + moiT[1] + moiT[2] + moiT[3];
    var autresTot = autresT[0] + autresT[1] + autresT[2] + autresT[3];
    if (!(moiTot > 0)) return '';

    var lignes = [];
    lignes.push({
      cle: 'moi',
      nom: monSecteur ? 'Mon secteur' : moyTxtVentes('Le réseau Intégral'),
      sous: monSecteur ? esc(monSecteur) : (V2.commercials ? V2.commercials().length + ' secteurs' : ''),
      t: moiT, tot: moiTot, fort: true
    });
    if (monSecteur && autresTot > 0) {
      var nb = Object.keys(nAutres).length;
      lignes.push({
        cle: 'autres',
        nom: 'Les autres secteurs',
        sous: nb + (nb > 1 ? ' commerciaux réunis' : ' commercial'),
        t: autresT, tot: autresTot
      });
    }
    if (comparable) {
      lignes.push({
        cle: 'france',
        nom: 'La France',
        sous: 'marché remboursable · Medic\'AM',
        t: fr.t, tot: fr.tot, france: true
      });
    }

    // ── Le tableau ──────────────────────────────────────────────
    function caseHtml(l, ti) {
      var part = l.tot > 0 ? l.t[ti] / l.tot : 0;
      var pct = part * 100;
      // Écart en points face à la référence France : c'est LUI qui se lit,
      // pas le pourcentage brut.
      var ecart = (comparable && !l.france && fr.tot > 0)
        ? pct - (fr.t[ti] / fr.tot * 100) : null;
      var alpha = Math.round(6 + part * 62);
      var pale = (CELL.t != null && CELL.t !== ti);
      return '<div class="pilo-cmp-c' + (pale ? ' pale' : '') + (l.fort ? ' fort' : '') + '"' +
        ' style="background:color-mix(in srgb,' + TIERS[ti].color + ' ' + alpha + '%,var(--card))"' +
        ' title="' + esc(l.nom + ' · ' + TIERS[ti].label + ' · ' + pct.toFixed(1).replace('.', ',') + ' %' +
          (l.france ? '' : ' · ' + V2.fmtEur(l.t[ti]))) + '">' +
        '<span class="pilo-cmp-p mono">' + pct.toFixed(1).replace('.', ',') + ' %</span>' +
        (ecart != null && Math.abs(ecart) >= 0.1
          ? '<span class="pilo-cmp-e mono ' + (ecart >= 0 ? 'up' : 'dn') + '">' +
            (ecart >= 0 ? '+' : '−') + Math.abs(ecart).toFixed(1).replace('.', ',') + ' pts</span>'
          : '') +
      '</div>';
    }

    var enTete =
      '<div class="pilo-cmp-r pilo-cmp-head">' +
        '<span class="pilo-cmp-h"></span>' +
        TIERS.map(function (t, ti) {
          return '<button type="button" class="pilo-cmp-ch' + (CELL.t === ti ? ' vise' : '') + '" data-t="' + ti + '">' +
            '<span class="pilo-mx-dot" style="background:' + t.color + '"></span>' +
            '<span class="pilo-mx-cl">' + t.label + '</span>' +
            '<span class="pilo-mx-cs">' + t.sub + '</span></button>';
        }).join('') +
      '</div>';

    var corps = lignes.map(function (l) {
      return '<div class="pilo-cmp-r' + (l.france ? ' fr' : '') + '">' +
        '<span class="pilo-cmp-h"><span class="pilo-cmp-hn">' + esc(l.nom) + '</span>' +
          (l.sous ? '<span class="pilo-cmp-hs">' + l.sous + '</span>' : '') +
          (l.france ? '' : '<span class="pilo-cmp-hv mono">' + V2.fmtK(l.tot) + ' €</span>') +
        '</span>' +
        TIERS.map(function (t, ti) { return caseHtml(l, ti); }).join('') +
      '</div>';
    }).join('');

    var tableau = '<div class="pilo-cmp-wrap"><div class="pilo-cmp" style="--cols:' + TIERS.length + '">' +
      enTete + corps + '</div></div>';

    // ── La liste des produits de la case retenue ────────────────
    // ⚠️ MÊME UNIVERS que les trois lignes du dessus (`retenu`), et MON
    // secteur uniquement : la liste ne montre jamais le détail produit d'un
    // collègue, seulement l'agrégat de la ligne « Les autres secteurs ».
    var agg = {}, nLignes = 0, caSel = 0;
    for (i = 0; i < cur.length; i++) {
      var w = cur[i];
      if (monSecteur && w.commercial !== monSecteur) continue;
      if (!retenu(w)) continue;
      var tw = priceTier(w.puNet);
      if (CELL.t != null && tw !== CELL.t) continue;
      var c = normCip(w.artCode); if (!c) continue;
      var o = agg[c] || (agg[c] = { c: c, ca: 0, qte: 0, off: {}, caT: [0, 0, 0, 0] });
      o.ca += (w.mntNetHt || 0); o.qte += (w.qte || 0); o.off[w.pharmacyId] = 1;
      // ⚠️ La tranche d'un produit se décide sur le POIDS, pas sur la dernière
      // ligne rencontrée : un même produit peut se vendre à des prix nets
      // différents selon l'officine et changer de catégorie en route.
      o.caT[tw] += (w.mntNetHt || 0);
      caSel += (w.mntNetHt || 0); nLignes++;
    }
    var prods = Object.keys(agg).map(function (k) {
      var o = agg[k], meilleur = 0;
      for (var z = 1; z < 4; z++) { if (o.caT[z] > o.caT[meilleur]) meilleur = z; }
      o.tier = meilleur;
      // Prix net moyen PONDÉRÉ par les quantités, pas le prix de la dernière ligne.
      o.pu = o.qte > 0 ? o.ca / o.qte : 0;
      return o;
    }).sort(function (a, b) { return b.ca - a.ca; });
    var maxProd = prods.length ? prods[0].ca : 1;

    function prodRow(o, rang) {
      var info = noms[o.c] || null;
      var nom = (info && info.nom) || '';
      var f = info && info.fam ? famKeyDeProdStats(info.fam) : null;
      var fl = f ? famLabel(f) : null;
      var t = TIERS[o.tier];
      var g = tendanceFr(o.c);
      var pct = maxProd > 0 ? Math.max(2, o.ca / maxProd * 100) : 0;
      var nOff = Object.keys(o.off).length;
      return '<div class="pilo-pr">' +
        '<span class="mono pilo-rank">' + rang + '</span>' +
        '<div class="pilo-pr-main">' +
          '<div class="pilo-pr-n">' + (nom ? esc(nom) : '<span class="pilo-pr-anon mono">' + esc(o.c) + '</span>') +
            (nom ? '' : '<small>référence non répertoriée</small>') + '</div>' +
          '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + t.color + '"></span></div>' +
          '<div class="pilo-pr-meta mono">' +
            '<span class="pilo-pr-tag" style="color:' + t.color + '"><span class="pilo-tier-dot" style="background:' + t.color + '"></span>' + t.label + '</span>' +
            (fl ? '<span class="pilo-pr-tag">' + esc(fl.label) + '</span>' : '') +
            '<span>' + V2.fmtNum(o.qte) + ' boîte' + (Math.abs(o.qte) > 1 ? 's' : '') + '</span>' +
            '<span>' + nOff + ' officine' + (nOff > 1 ? 's' : '') + '</span>' +
            (o.pu > 0 ? '<span>' + V2.fmtEur(o.pu) + '/boîte</span>' : '') +
            (g != null ? '<span class="pilo-pr-fr ' + (g > 0 ? 'up' : g < 0 ? 'dn' : '') + '"' +
              ' title="Marché France (Medic\'AM) : boîtes remboursées en ville sur un an, hors réseau Intégral">France ' +
              (g >= 300 ? '≥ +300 %' : g <= -95 ? '≤ −95 %' : (g > 0 ? '+' : '−') + Math.abs(g) + ' %') + '</span>' : '') +
          '</div>' +
        '</div>' +
        '<div class="pilo-vals"><div class="v2-row-val mono">' + V2.fmtEur(o.ca) + '</div>' +
          '<div class="v2-row-meta mono">' + (caSel > 0 ? (o.ca / caSel * 100).toFixed(1).replace('.', ',') + ' %' : '—') + '</div></div>' +
      '</div>';
    }

    // ⚠️ ON NE DESSINE PAS 5 000 LIGNES — mais on DIT ce qu'on ne dessine pas.
    // Un « voir 175 de plus » sur 5 002 références se lit comme une liste
    // complète : c'est une troncature déguisée en exhaustivité.
    var PLAFOND = 200;
    var hauts = prods.slice(0, PROD_MAX), bas = prods.slice(PROD_MAX, PLAFOND);
    var horsListe = Math.max(0, prods.length - PLAFOND);
    var caListe = 0;
    for (i = 0; i < prods.length && i < PLAFOND; i++) { caListe += prods[i].ca; }
    var listeHtml = prods.length
      ? hauts.map(function (o, ix) { return prodRow(o, ix + 1); }).join('') +
        (bas.length
          ? '<details class="pilo-mf-more"><summary>Voir ' + bas.length + ' produit' + (bas.length > 1 ? 's' : '') + ' de plus</summary>' +
            bas.map(function (o, ix) { return prodRow(o, PROD_MAX + ix + 1); }).join('') + '</details>'
          : '') +
        (horsListe
          ? '<div class="pilo-prod-reste">' + V2.fmtNum(horsListe) + ' autres références ne sont pas listées — ' +
            'les ' + PLAFOND + ' premières font déjà ' +
            (caSel > 0 ? (caListe / caSel * 100).toFixed(1).replace('.', ',') : '0') + ' % du chiffre d\'affaires de cette sélection.</div>'
          : '')
      : '<div class="v2-empty"><div class="v2-empty-d">Aucun produit sur cette sélection.</div></div>';

    var aMoi = monSecteur ? 'Mes produits' : 'Les produits du réseau';
    var titreListe = CELL.t != null ? aMoi + ' · ' + TIERS[CELL.t].label : aMoi;

    var baseBtns = fr
      ? '<div class="pilo-seg pilo-axeseg">' +
          '<button type="button" class="pilo-segbtn pilo-basebtn' + (BASE === 'ameli' ? ' on' : '') + '" data-base="ameli">' +
            'Comparable à la France</button>' +
          '<button type="button" class="pilo-segbtn pilo-basebtn' + (BASE === 'tout' ? ' on' : '') + '" data-base="tout">' +
            (monSecteur ? 'Tout mon chiffre' : 'Tout le chiffre') + '</button>' +
        '</div>'
      : '';

    // TOUTE l'explication vit dans la légende du HAUT, au moment où on lit les
    // boutons — elle vivait sous le tableau, et Will lisait les boutons sans elle :
    // « je ne comprends pas la différence sur le CA » (04/09/2026). Un pourcentage
    // sans son périmètre ne veut rien dire : le mode choisi dit ce qu'il compte,
    // en % du chiffre réel, et ce qu'il laisse dehors.
    var partRetenue = caTotal > 0 ? caRetenu / caTotal * 100 : 0;
    var leCa = monSecteur ? 'votre chiffre d\'affaires' : 'le chiffre d\'affaires du réseau';
    var nbLignes = lignes.length === 3 ? 'les trois lignes' : (lignes.length === 2 ? 'les deux lignes' : 'les lignes');
    var modeTxt = comparable
      ? '<b>« Comparable à la France »</b> : ' + nbLignes + ' comptent les <b>mêmes produits</b> — ' +
        'ceux que l\'Assurance Maladie suit (Medic\'AM), soit <b>' + partRetenue.toFixed(1).replace('.', ',') + ' %</b> ' +
        (monSecteur ? 'de votre chiffre d\'affaires' : 'du chiffre d\'affaires du réseau') + ' sur cette fenêtre. Les non remboursés et la parapharmacie sont laissés dehors : ' +
        'la France ne les connaît pas, les compter d\'un seul côté fabriquerait un écart qui n\'existe pas. ' +
        'Chaque boîte remboursée côté France est valorisée à son tarif grossiste' +
        (fr.meta && fr.meta.periode ? ' (' + esc(String(fr.meta.periode).replace('→', ' → ')) + ')' : '') + '.'
      : '<b>« ' + (monSecteur ? 'Tout mon chiffre' : 'Tout le chiffre') + ' »</b> : ' + leCa + ' en entier, ' +
        'tous produits — non remboursés et parapharmacie comprises. ' +
        (franceParTranche()
          ? 'La ligne France disparaît : Medic\'AM ne connaît que le remboursable, la comparaison ne serait plus à règles égales.'
          : 'La référence France n\'est pas disponible : les données Medic\'AM ne sont pas chargées.');

    return '<div class="v2-card pilo-prod">' +
      '<div class="pilo-prod-h">' +
        '<div class="pilo-prod-t">' + ICO('grid', 16) +
          (monSecteur ? 'Mon secteur, les collègues, la France' : 'Le réseau et la France') + '</div>' + baseBtns +
      '</div>' +
      '<div class="pilo-legende">Comment se répartit le chiffre d\'affaires entre les quatre catégories ' +
        'de prix' + (comparable ? (monSecteur ? ', chez moi, chez les autres, et en France' : ', dans le réseau et en France') : '') + '. ' +
        (comparable ? 'Le petit chiffre sous chaque part est l\'écart avec la France, en points. ' : '') +
        'Touche une catégorie pour ne garder que ces produits dans la liste dessous.' +
        '<br>' + modeTxt +
        (periodeLabel ? '<br><b>Mesuré sur ' + esc(periodeLabel) + '</b>' +
          (monSecteur && !(autresTot > 0)
            ? ' — pas de ligne « les autres secteurs » : sur cette période, leurs ventes ne sont pas encore toutes dans le fichier.'
            : '.') : '') +
      '</div>' +
      tableau +
      '<div class="pilo-prod-sep"><span class="pilo-prod-lt">' + esc(titreListe) + '</span>' +
        '<span class="pilo-prod-lc mono">' + V2.fmtNum(prods.length) + ' référence' + (prods.length > 1 ? 's' : '') +
          ' · ' + V2.fmtEur(caSel) + '</span>' +
        (CELL.t != null ? '<button type="button" class="pilo-prod-raz" data-raz="1">Toutes les catégories</button>' : '') +
      '</div>' +
      listeHtml +
    '</div>';
  }

  // PROD_STATS classe en pr_low / pr_mid / pr_high / gen / nr / biosim ;
  // le Pilotage raisonne en familles FAM. On traduit, sans inventer : une
  // valeur inconnue ne donne pas d'étiquette du tout.
  function famKeyDeProdStats(f) {
    if (f === 'gen') return 'generiques';
    if (f === 'nr') return 'nr';
    if (f === 'biosim') return 'biosim';
    if (f === 'pr_low' || f === 'pr_mid' || f === 'pr_high') return 'princeps';
    return null;
  }

  // ── Détection mode OPSO ───────────────────────
  function isOpso() {
    return V2.enGroupement();
  }

  // ── Mini sparkline SVG (tendance sur N points) ──────────────
  // Ligne + aire douce, dernier point marqué. Couleur passée en paramètre.
  function sparkline(vals, color, w, h) {
    w = w || 132; h = h || 34;
    var n = vals.length;
    if (n < 2) return '';
    var max = Math.max.apply(null, vals), min = Math.min.apply(null, vals);
    var span = (max - min) || 1;
    var pad = 3;
    var iw = w - pad * 2, ih = h - pad * 2;
    var pts = vals.map(function (v, i) {
      var x = pad + (n === 1 ? 0 : i / (n - 1) * iw);
      var y = pad + ih - ((v - min) / span) * ih;
      return [x, y];
    });
    var line = pts.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ');
    var area = line + ' L' + pts[n - 1][0].toFixed(1) + ' ' + (h - pad) + ' L' + pts[0][0].toFixed(1) + ' ' + (h - pad) + ' Z';
    var last = pts[n - 1];
    var gid = 'spk' + Math.random().toString(36).slice(2, 7);
    return '<svg class="pilo-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="' + gid + '" x1="0" y1="0" x2="0" y2="1">' +
        '<stop offset="0" stop-color="' + color + '" stop-opacity=".22"/>' +
        '<stop offset="1" stop-color="' + color + '" stop-opacity="0"/>' +
      '</linearGradient></defs>' +
      '<path d="' + area + '" fill="url(#' + gid + ')"/>' +
      '<path class="pilo-spark-line" d="' + line + '" fill="none" stroke="' + color + '" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>' +
      '<circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2.6" fill="' + color + '"/>' +
    '</svg>';
  }

  // Série CA mensuelle (N derniers mois présents), pour sparklines KPI
  function monthlyCaSeries(sales, n) {
    var months = availableMonths(sales);
    if (!months.length) return [];
    var last = months[months.length - 1], lastK = mkey(last.year, last.month);
    var byK = {};
    sales.forEach(function (s) { if (s.month && s.year) { var k = mkey(s.year, s.month); byK[k] = (byK[k] || 0) + (s.mntNetHt || 0); } });
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(byK[lastK - i] || 0);
    return out;
  }

  // ── Top produits par CA (période courante) ────
  // Agrège par artDesignation (label produit), renvoie top N
  function buildTopProducts(salesArr, n) {
    var byProd = {};
    salesArr.forEach(function (s) {
      var key = (s.artDesignation || s.artCode || 'Inconnu').trim();
      if (!byProd[key]) byProd[key] = { label: key, ca: 0, qte: 0 };
      byProd[key].ca += (s.mntNetHt || 0);
      byProd[key].qte += (s.qte || 0);
    });
    return Object.keys(byProd).map(function (k) { return byProd[k]; })
      .sort(function (a, b) { return b.ca - a.ca; })
      .slice(0, n || 10);
  }

  // ════════════════════════════════════════════
  // SECTION OPSO — groupement
  // ════════════════════════════════════════════
  function buildOpsoSection(salesCur, salesPrev, pf) {
    var pharmacies = V2.pharmacies || [];
    var total = pharmacies.length;

    // Taux d'activation : officines inDb (commandent déjà)
    var clientes = pharmacies.filter(function (p) { return p.inDb; }).length;
    var prospects = total - clientes;
    var tauxPct = total > 0 ? (clientes / total * 100) : 0;

    // CA groupement (période)
    var caGrp = V2.sumCA(salesCur);
    var caGrpPrev = V2.sumCA(salesPrev);

    // Officines avec CA > 0 sur la période
    var caByPh = {};
    salesCur.forEach(function (s) {
      caByPh[s.pharmacyId] = (caByPh[s.pharmacyId] || 0) + (s.mntNetHt || 0);
    });
    var nbActif = Object.keys(caByPh).filter(function (id) { return caByPh[id] > 0; }).length;

    // Répartition par périmètre (NP / BP / OPSO / autre)
    var perims = {};
    pharmacies.forEach(function (p) {
      var per = (p.perimetre || '').trim() || 'Autre';
      if (!perims[per]) perims[per] = { label: per, total: 0, actives: 0, ca: 0 };
      perims[per].total++;
      if (p.inDb) perims[per].actives++;
    });
    // rattacher le CA par périmètre
    salesCur.forEach(function (s) {
      var ph = pharmacies.filter(function (x) { return x.id === s.pharmacyId; })[0];
      if (!ph) return;
      var per = (ph.perimetre || '').trim() || 'Autre';
      if (perims[per]) perims[per].ca += (s.mntNetHt || 0);
    });
    var perimList = Object.keys(perims).map(function (k) { return perims[k]; })
      .sort(function (a, b) { return b.ca - a.ca; });

    // Couleurs périmètre — tokens de séries (sépare les périmètres sans clinquant)
    var PERIM_COLORS = { 'NP': 'var(--c-fiche)', 'BP': 'var(--c-cat)', 'OPSO': 'var(--c-amber)', "Pharm'Only": 'var(--c-froid)' };
    function perimColor(lbl) { return PERIM_COLORS[lbl] || 'var(--muted-2)'; }

    // Top 8 produits groupement
    var topProds = buildTopProducts(salesCur, 8);
    var maxProd = topProds.length ? topProds[0].ca : 1;

    // ── HTML ───────────────────────────────────

    // KPI taux d'activation
    var tauxBar = Math.round(tauxPct);
    var kpiActivation =
      '<div class="v2-card opso-act-card" style="margin-bottom:14px;padding:20px 22px">' +
        '<div class="v2-card-t" style="margin-bottom:16px">' + ICO('pharma', 17) + 'Taux d\'activation groupement</div>' +
        '<div class="opso-act-body">' +
          '<div class="opso-act-gauge">' +
            '<div class="opso-gauge-track">' +
              '<div class="opso-gauge-fill" data-w="' + tauxBar + '" style="width:0"></div>' +
            '</div>' +
            '<div class="opso-gauge-labels">' +
              '<span class="mono" style="font-size:13px;font-weight:700;color:' + V2.tint(tauxBar, 30, 60) + '">' + tauxBar + ' %</span>' +
              '<span style="font-size:12px;color:var(--muted)">' + total + ' officines au listing</span>' +
            '</div>' +
          '</div>' +
          '<div class="opso-act-chips">' +
            '<div class="opso-chip-stat active">' +
              '<div class="opso-chip-n mono">' + clientes + '</div>' +
              '<div class="opso-chip-l">Clientes</div>' +
            '</div>' +
            '<div class="opso-chip-stat prospect">' +
              '<div class="opso-chip-n mono">' + prospects + '</div>' +
              '<div class="opso-chip-l">Prospects</div>' +
            '</div>' +
            '<div class="opso-chip-stat actif">' +
              '<div class="opso-chip-n mono">' + nbActif + '</div>' +
              '<div class="opso-chip-l">Actives / période</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
      '</div>';

    // KPIs groupement CA
    var kpiGrp =
      '<div class="v2-kpis opso-kpi-grp" style="margin-bottom:14px">' +
        '<div class="v2-kpi k1">' +
          '<div class="v2-kpi-l">CA groupement</div>' +
          '<div class="v2-kpi-v mono">' + V2.fmtEur(caGrp) + '</div>' +
          deltaHtml(caGrp, caGrpPrev, pf && pf.prevLabel, !pf || pf.prevComplet !== false) +
        '</div>' +
        '<div class="v2-kpi k4">' +
          '<div class="v2-kpi-l">Panier moyen clientes actives</div>' +
          '<div class="v2-kpi-v mono">' + V2.fmtEur(nbActif > 0 ? caGrp / nbActif : 0) + '</div>' +
          '<div class="v2-kpi-d" style="color:var(--muted)">par officine active</div>' +
        '</div>' +
      '</div>';

    // Répartition périmètre
    var hasPerim = perimList.length > 0 && perimList.some(function (p) { return p.label !== 'Autre'; });
    var perimCard = '';
    if (hasPerim) {
      var maxPerimTotal = perimList.reduce(function (a, p) { return Math.max(a, p.total); }, 1);
      var perimRows = perimList.map(function (p) {
        var actPct = p.total > 0 ? Math.round(p.actives / p.total * 100) : 0;
        var barW = Math.max(2, p.total / maxPerimTotal * 100);
        var col = perimColor(p.label);
        return '<div class="opso-perim-row">' +
          '<div class="opso-perim-top">' +
            '<span class="opso-perim-badge" style="background:color-mix(in srgb,' + col + ' 14%,#fff);color:' + col + '">' + esc(p.label) + '</span>' +
            '<div class="opso-perim-nums">' +
              '<span class="mono" style="font-weight:700;font-size:13.5px">' + p.actives + '<span style="color:var(--muted);font-weight:500">/' + p.total + '</span></span>' +
              '<span class="v2-chip ' + (actPct >= 50 ? 'g' : 'a') + '" style="margin-left:8px">' + actPct + ' %</span>' +
              (p.ca > 0 ? '<span class="mono" style="font-size:12px;color:var(--muted);margin-left:12px">' + V2.fmtEur(p.ca) + '</span>' : '') +
            '</div>' +
          '</div>' +
          '<div class="pilo-bar" style="margin-top:8px"><span class="pilo-bar-fill" data-w="' + barW.toFixed(1) + '" style="width:0;background:' + col + '"></span></div>' +
        '</div>';
      }).join('');
      perimCard =
        '<div class="v2-card" style="padding:18px 22px;margin-bottom:14px">' +
          '<div class="v2-card-t" style="margin-bottom:16px">' + ICO('grid', 17) + 'Répartition par périmètre</div>' +
          perimRows +
        '</div>';
    }

    // Top produits groupement
    var topProdHtml = topProds.length ?
      topProds.map(function (r, i) {
        var pct = maxProd > 0 ? Math.max(2, r.ca / maxProd * 100) : 0;
        return '<div class="v2-row" style="cursor:default">' +
          '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
          '<div style="flex:1;min-width:0">' +
            '<div class="v2-row-name">' + esc(r.label) + '</div>' +
            '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:var(--ip-blue)"></span></div>' +
          '</div>' +
          '<div class="pilo-vals">' +
            '<div class="v2-row-val mono">' + V2.fmtEur(r.ca) + '</div>' +
            '<div class="v2-row-meta mono">' + V2.fmtNum(r.qte) + ' unités</div>' +
          '</div>' +
        '</div>';
      }).join('')
      : '<div class="v2-empty"><div class="v2-empty-d">Aucune vente sur la période.</div></div>';

    var topProdCard =
      '<div class="v2-card" style="margin-bottom:14px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pilo', 17) + 'Top produits groupement</div>' +
          '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + (pf ? esc(pf.label) : '') + '</span></div>' +
        topProdHtml +
      '</div>';

    // ── Détail par officine cliente (classé par CA sur la période) ──
    var refsByPh = {};
    salesCur.forEach(function (s) {
      var k = String(s.artCode || s.artDesignation || '');
      (refsByPh[s.pharmacyId] = refsByPh[s.pharmacyId] || {})[k] = 1;
    });
    var officines = pharmacies.filter(function (p) { return p.inDb; })
      .map(function (p) {
        return { p: p, ca: caByPh[p.id] || 0, refs: refsByPh[p.id] ? Object.keys(refsByPh[p.id]).length : 0 };
      })
      .sort(function (a, b) { return b.ca - a.ca; });
    var maxOffCa = officines.length ? Math.max(officines[0].ca, 1) : 1;
    var SHOWN = 20;
    var offRows = officines.slice(0, SHOWN).map(function (o) {
      var col = perimColor((o.p.perimetre || '').trim());
      var w = Math.max(2, o.ca / maxOffCa * 100);
      var goId = o.p.id;
      return '<div class="v2-row" onclick="V2.go(\'pharma\',\'' + goId + '\')" style="cursor:pointer">' +
        '<span class="opso-perim-badge" style="background:color-mix(in srgb,' + col + ' 14%,#fff);color:' + col + ';flex-shrink:0">' + esc((o.p.perimetre || '–').trim() || '–') + '</span>' +
        '<div style="flex:1;min-width:0">' +
          '<div class="v2-row-name">' + esc(o.p.name) + (o.p.hasStats ? ' <span class="opso-new-tag">nouv.</span>' : '') + '</div>' +
          '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + w.toFixed(1) + '" style="width:0;background:' + col + '"></span></div>' +
        '</div>' +
        '<div class="pilo-vals">' +
          '<div class="v2-row-val mono">' + V2.fmtEur(o.ca) + '</div>' +
          '<div class="v2-row-meta mono">' + o.refs + ' réf.' + (o.p.ville ? ' · ' + esc(o.p.ville) : '') + '</div>' +
        '</div>' +
      '</div>';
    }).join('');
    var officinesCard = officines.length ?
      '<div class="v2-card" style="margin-bottom:14px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pharma', 17) + 'Officines clientes — détail</div>' +
          '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + officines.length + ' clientes' +
          (officines.length > SHOWN ? ' · top ' + SHOWN : '') + '</span></div>' +
        offRows +
      '</div>' : '';

    // 17/11/2026 — Will : « en pilotage voir mois par mois les officines qui ont commencé à travailler avec nous ».
    // Rendu par opso/v2/opso-groupement.js (même calcul que le tableau de bord OPSO), noms des nouvelles sous leur mois.
    var MPM = (V2.opsoGroupement && V2.opsoGroupement.moisParMois) ? V2.opsoGroupement.moisParMois({ noms: true }) : null;
    var moisCard = (MPM && MPM.html) ?
      '<div class="v2-card" style="margin-bottom:14px;padding:20px 22px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('cal', 17) + 'Mois par mois · achats et nouvelles pharmacies</div>' +
          '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + esc(MPM.periode) + '</span></div>' +
        MPM.html +
      '</div>' : '';

    // 17/11/2026 — Will : bloc Offilog au Pilotage OPSO (calcul et rendu dans opso/v2/opso-groupement.js).
    var OFA = (V2.opsoGroupement && V2.opsoGroupement.offilogAdherentes) ? V2.opsoGroupement.offilogAdherentes() : null;
    var offilogCard = (OFA && OFA.html) ?
      '<div class="v2-card" style="margin-bottom:14px;padding:20px 22px">' +
        '<div class="v2-card-head"><div class="v2-card-t">' + ICO('cart', 17) + 'Offilog · adhérentes clientes</div>' +
          '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + esc(OFA.periode) + '</span></div>' +
        OFA.html +
      '</div>' : '';

    return {
      html: '<div class="opso-section">' +
              '<div class="opso-section-head">' + ICO('pharma', 16) + 'Groupement ' + esc(grpNom()) + '</div>' +
              kpiActivation +
              kpiGrp +
              moisCard +
              offilogCard +
              (perimCard || '') +
              officinesCard +
              topProdCard +
            '</div>',
    };
  }

  // ════════════════════════════════════════════
  // Composants réutilisés par la fiche officine (homogénéisation stats + évolutions).
  V2.deltaHtml = deltaHtml;
  V2.build13MonthChart = build13MonthChart;
  V2.monthlyCaSeries = monthlyCaSeries;
  V2.miniSparkline = sparkline;


  // 28/10/2026 — Will : « tout doit être beaucoup plus simple [...] même sur pilotage : notre secteur comparé à la moyenne Intégral ».
  // Bloc en tête du Pilotage (modèle : « Rentabilité » de la fiche officine). Côté secteur : calculé ici depuis MARGE_CLIENTS.r.
  // Côté moyenne : TOUJOURS lu dans MARGE_CLIENTS.pilotageMoy (tout le réseau, précalculé par generate_marge_clients.py, recopié tel quel dans chaque jeu de commercial) — jamais recalculé ici.
  // marge-clients.js arrive avec les ventes (V2.loadFiles(['wml']) y ajoute 'margeclients'), avant tout rendu de page.
  var PS_OUVERT = false;   // « Tout le détail » : l'état survit au rendu
  var PS_MEMO = {};
  function psEur(n) { return V2.fmtEur(n); }
  function psDec(x) { return (Math.round(x * 10) / 10).toFixed(1).replace('.', ','); }
  function psEnt(x) { return Math.round(x).toLocaleString('fr-FR'); }
  function psFenetre(pf) {
    var MC = window.MARGE_CLIENTS; if (!MC || !MC.mois || !MC.r || !pf) return null;
    var liste = [];
    MC.mois.forEach(function (m, i) {
      var k = (+m.slice(0, 4)) * 12 + (+m.slice(5, 7)) - 1;
      if (k >= pf.du && k <= pf.au) liste.push({ i: i, m: m, k: k, an: +(m.slice(0, 4) + m.slice(5, 7)) });
    });
    return liste;
  }
  // 20/11/2026 — responsable d'établissement (V2.user.equipe, v2-boot.js) : filtre vide = son équipe
  // entière (les commerciaux ouverts sur son profil, additionnés), jamais le réseau. paNoms() = ce qui est
  // regardé : un prénom, la liste de l'équipe, ou '' (le réseau).
  function paEquipe() { return (!V2.commFilter && V2.user && V2.user.equipe) ? String(V2.user.equipe) : ''; }
  function paNoms() { return V2.commFilter ? String(V2.commFilter) : (paEquipe() ? V2.user.voitAussi.slice() : ''); }
  function psSecteur(MC, nom, fen) {
    var noms = [].concat(nom), cis = {}, nci = 0;
    noms.forEach(function (n) { var i = MC.c.indexOf(n); if (i >= 0 && !cis[i]) { cis[i] = 1; nci++; } });
    if (!nci) return null;
    var cle = noms.join('+') + '|' + fen[0].m + '|' + fen[fen.length - 1].m;
    if (PS_MEMO[cle] !== undefined && PS_MEMO.ref === MC) return PS_MEMO[cle];
    if (PS_MEMO.ref !== MC) PS_MEMO = { ref: MC };
    var ok = {}; fen.forEach(function (f) { ok[f.an] = 1; });
    var cout = (MC.livraison && +MC.livraison.cout) || 0, off = {};
    MC.r.forEach(function (l) {
      if (!cis[l[0]] || !ok[l[2]]) return;
      var id = MC.o[l[1]], x = off[id] || (off[id] = { ca: 0, mg: 0, j: {} });
      x.ca += l[3]; x.mg += l[4];
      if ((l[13] || 0) > (x.j[l[2]] || 0)) x.j[l[2]] = l[13] || 0;
    });
    var S = { n: 0, jm: 0, parJour: 0, renta: 0, caCl: 0, mgCl: 0 };
    Object.keys(off).forEach(function (id) {
      var x = off[id], J = 0, nm = 0;
      Object.keys(x.j).forEach(function (m) { if (x.j[m] > 0) { J += x.j[m]; nm++; } });
      if (!J) return;
      S.n++; S.jm += J / nm; S.parJour += x.mg / J; S.renta += (x.mg - J * cout) / nm; S.caCl += x.ca / nm; S.mgCl += x.mg / nm;
    });
    var res = null;
    if (S.n) { ['jm', 'parJour', 'renta', 'caCl', 'mgCl'].forEach(function (q) { S[q] /= S.n; }); res = S; }
    PS_MEMO[cle] = res; return res;
  }
  function psLibMois(fen) {
    var a = fen[0].k, b = fen[fen.length - 1].k, ya = Math.floor(a / 12), yb = Math.floor(b / 12);
    if (a === b) return cap(MN[a % 12]) + ' ' + ya;
    return ya === yb ? cap(MN[a % 12]) + ' → ' + MN[b % 12] + ' ' + yb : cap(MN[a % 12]) + ' ' + ya + ' → ' + MN[b % 12] + ' ' + yb;
  }
  // Une ligne : libellé, barre du secteur (couleur d'accent) + valeur, puis barre grise de la moyenne + valeur + libellé.
  // Les deux barres partagent la même échelle (même piste, même réserve pour la valeur).
  function psLigne(lib, v, f, fV, fF, libF, seul) {
    var max = Math.max(Math.abs(v == null ? 0 : v), Math.abs(f), 1e-9);
    var w = function (x) { return Math.max(2, Math.min(100, Math.abs(x) / max * 100)).toFixed(1); };
    var barre = function (x, fr, fmt, neg) {
      return '<i style="width:calc((100% - 80px) * ' + (w(x) / 100).toFixed(3) + ')"></i><b class="mono' + (neg ? ' ps-neg' : '') + '">' + fmt(x) + '</b>';
    };
    var h = '<div class="ps-l"><div class="ps-n">' + lib + '</div>';
    if (!seul) h += '<div class="ps-b"><span class="ps-tr' + (v < 0 ? ' neg' : '') + '">' + barre(v, false, fV, v < 0) + '</span><span class="ps-sp"></span></div>';
    h += '<div class="ps-b fr"><span class="ps-tr">' + barre(f, true, fF, f < 0) + '</span><span class="ps-lb">' + libF + '</span></div></div>';
    return h;
  }
  // 28/10/2026 — Will : un mois incomplet (secteurs qui n'ont pas transmis toutes leurs ventes) est signalé à l'écran.
  // LU dans MARGE_CLIENTS.pilotageMoy.couv ({'AAAA-MM': [complets, attendus]}, calculé par generate_marge_clients.couverture_mois), jamais écrit ici.
  function psCouvT(PM, fen) {
    var C = PM.couv || {}, L = fen.filter(function (f) { return C[f.m]; });
    if (!L.length) return '';
    var MF = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    var lib = function (f) { return MF[f.k % 12] + ' ' + Math.floor(f.k / 12); };
    var sur = function (f) { var c = C[f.m]; return c[0] + ' secteur' + (c[0] > 1 ? 's' : '') + ' sur ' + c[1]; };
    var t = L.length === 1
      ? cap(lib(L[0])) + ' incomplet : ' + sur(L[0]) + ' ont transmis toutes leurs ventes. Ses chiffres et leur écart avec le mois d’avant sont partiels : à comparer avec prudence.'
      : 'Mois incomplets : ' + L.map(function (f) { return lib(f) + ' (' + sur(f) + ')'; }).join(', ') + ' ont transmis toutes leurs ventes. Les chiffres de ces mois sont partiels : à comparer avec prudence.';   // 11/11/2026 — Façon 1 : la conséquence dite
    return t;
  }
  function psCouv(PM, fen) { var t = psCouvT(PM, fen); return t ? '<div class="ps-inc" role="note">' + esc(t) + '</div>' : ''; }
  function psBloc(pf) {
    var MC = window.MARGE_CLIENTS, PM = MC && MC.pilotageMoy;
    if (!MC || !MC.r || !PM || !PM.f || !pf) return null;
    var fen = psFenetre(pf), nom = paNoms(), eqB = paEquipe();
    if (!fen || !fen.length) return { vide: 'Pas encore de chiffres de marge pour ' + esc(pf.label) };
    var M = PM.f[fen[0].m + '|' + fen[fen.length - 1].m];
    if (!M) return null;
    var S = null;
    if (nom) { S = psSecteur(MC, nom, fen); if (!S) return { vide: 'Pas encore de chiffres de marge pour ' + (eqB ? 'l’équipe ' + esc(eqB) : esc(nom)) + ' sur ' + esc(pf.label) }; }
    var moi = nom && V2.user && V2.user.commercial && String(V2.user.commercial) === nom;
    var titre = !nom ? moyTxt('Moyenne Intégral par client') : eqB ? 'L’équipe ' + esc(eqB) + moyTxt(' comparée à la moyenne Intégral') : moi ? moyTxt('Mon secteur comparé à la moyenne Intégral') : 'Secteur de ' + esc(nom.split(' ')[0]) + moyTxt(' comparé à la moyenne Intégral');
    var sous = esc(psLibMois(fen)) + moyTxt(' · par client, sur tout le réseau Intégral');
    var L = function (cle, lib, fmt) { return psLigne(lib, S ? S[cle] : null, M[cle], fmt, fmt, moyTxt('Moy. Intégral'), !S); };
    var act = S ? psLigne('Clients actifs', S.n, M.nSect, psEnt, psDec, moyTxt('Secteur moyen Intégral'), false)
                : psLigne('Clients actifs sur le réseau', null, M.n, psEnt, psEnt, moyTxt('Réseau Intégral'), true);
    var ca = L('caCl', 'CA par client / mois', psEur), mg = L('mgCl', 'Notre marge par client / mois', psEur),
        jm = L('jm', 'Livraisons / mois', psDec), pj = L('parJour', 'Marge par livraison', psEur),
        rt = L('renta', 'Marge − livraisons / mois', psEur);
    var tete = '<div class="ps-t">' + titre + '</div><div class="ps-s">' + sous + '</div>' + psCouv(PM, fen);
    return { html: '<div class="ps-wrap ps-v2" data-fen="' + fen[0].m + '|' + fen[fen.length - 1].m + '"><div class="ps-card ps-tete">' + tete + '</div><div class="ps-g2">' +
      '<div class="ps-card"><div class="ps-k">Ventes</div>' + act + ca + mg + '</div>' +
      '<div class="ps-card"><div class="ps-k">Rentabilité</div>' + jm + pj + rt + '</div></div></div>' };
  }
  function psStyles() {
    if (document.getElementById('ps-styles')) return;
    var st = document.createElement('style'); st.id = 'ps-styles';
    st.textContent =
      '.ps-card{background:var(--card);border:1px solid var(--line);border-radius:var(--r-card);box-shadow:var(--sh-1);padding:20px 22px;margin-bottom:var(--sp-4);--a:var(--c-mint,#1E9E6A)}' +
      '.ps-t{font-size:18px;font-weight:700;color:var(--ip-ink);letter-spacing:-.01em}.ps-s{font-size:13px;color:var(--muted);margin-top:3px}' +
      '.ps-k{font-size:15px;font-weight:700;color:var(--ip-ink)}' +
      '.ps-g2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.ps-g2 .ps-card{margin-bottom:0}.ps-v2 .ps-tete{margin-bottom:14px}' +
      '@media(max-width:700px){.ps-g2{grid-template-columns:minmax(0,1fr)}}' +
      '.ps-l{margin-top:12px}.ps-n{font-size:12.5px;font-weight:600;color:var(--muted);margin-bottom:5px}' +
      '.ps-b{display:flex;align-items:center;gap:8px;min-height:20px}.ps-b+.ps-b{margin-top:4px}' +
      '.ps-tr{flex:1;min-width:0;display:flex;align-items:center;gap:8px}' +
      '.ps-tr i{display:block;flex:none;height:10px;border-radius:999px;background:var(--a)}.ps-tr.neg i{background:#D64550}.ps-b.fr i{background:#B9C4DB}' +
      '.ps-b b{font-size:16px;color:var(--ip-ink);white-space:nowrap}.ps-b.fr b{font-size:13px;font-weight:600;color:var(--muted)}.ps-b b.ps-neg{color:#D64550}' +
      '.ps-lb,.ps-sp{flex:none;width:96px}.ps-lb{font-size:11.5px;line-height:1.2;color:var(--muted)}' +
      '@media(max-width:560px){.ps-lb,.ps-sp{width:68px}.ps-lb{font-size:11px}.ps-card{padding:18px 16px}}' +
      '.ps-vide{font-size:14px;color:var(--muted);padding:6px 2px 4px}' +
      '.ps-inc{display:flex;gap:9px;align-items:flex-start;margin-top:12px;padding:10px 12px;border-radius:10px;background:#FFF4DE;color:#6E4300;font-size:13px;line-height:1.45}' +
      '.ps-inc::before{content:"";flex:none;width:8px;height:8px;margin-top:5px;border-radius:50%;background:#E59A12}' +
      '.ps-det-btn{display:flex;align-items:center;gap:12px;width:100%;margin:0 0 var(--sp-4);padding:16px 20px;border:1px solid var(--line);border-radius:var(--r-card);background:var(--card);box-shadow:var(--sh-1);font:inherit;font-size:15px;font-weight:700;color:var(--ip-ink);cursor:pointer;text-align:left}' +
      '.ps-det-btn:hover{background:var(--card-2)}.ps-det-btn svg{margin-left:auto;color:var(--muted-2);transition:transform .2s}.ps-det-btn[aria-expanded="true"] svg{transform:rotate(90deg)}' +
      '.ps-det[hidden]{display:none}';
    document.head.appendChild(st);
  }
  // Rend { avant, apres } : le bloc + le bouton « Tout le détail » + l'ouverture du conteneur du Pilotage actuel, puis sa fermeture.
  function piloSimple(pf, opso) {
    var B = null;
    if (!opso) { psStyles(); try { B = psBloc(pf); } catch (e) { B = null; } }
    if (!B) return { avant: '', apres: '' };
    if (B.vide) return { avant: '<div class="ps-card"><div class="ps-vide">' + B.vide + '</div></div>', apres: '', bloc: '<div class="ps-card"><div class="ps-vide">' + B.vide + '</div></div>', blocVide: '<div class="ps-card"><div class="ps-vide">' + B.vide + '</div></div>' };
    return {
      bloc: B.html,
      avant: B.html + '<button type="button" class="ps-det-btn" aria-expanded="' + (PS_OUVERT ? 'true' : 'false') + '" aria-controls="ps-det"><span>Voir tout le détail</span>' + ICO('chev', 16) + '</button>' +
        '<div class="ps-det" id="ps-det"' + (PS_OUVERT ? '' : ' hidden') + '>',
      apres: '</div>'
    };
  }
  function piloSimpleLier(root) {
    var b = root.querySelector('.ps-det-btn'), d = root.querySelector('#ps-det'); if (!b || !d) return;
    b.onclick = function () {
      PS_OUVERT = !PS_OUVERT; d.hidden = !PS_OUVERT; b.setAttribute('aria-expanded', PS_OUVERT ? 'true' : 'false');
      if (!PS_OUVERT) return;
      Array.prototype.forEach.call(d.querySelectorAll('[data-reveal]'), function (el) { el.classList.add('in'); });
      requestAnimationFrame(function () {
        Array.prototype.forEach.call(d.querySelectorAll('.pilo-bar-fill,.opso-gauge-fill,.pilo-kpi-meter-fill'), function (el) { el.style.width = (el.dataset.w || 0) + '%'; });
        try { window.dispatchEvent(new Event('resize')); } catch (e) {}
      });
    };
  }

  // PAGE
  // ════════════════════════════════════════════
  // ════════════════════════════════════════════════════════════════
  // 05/11/2026 — Pilotage « façon Apple » (atelier local, 3 versions qui ne diffèrent que par PFM).
  // Will : « adapter la lisibilité et l’ux ui comme APPLE car là au niveau lisibilité de la statistique c’est souvent compliqué ».
  // PFM = 'resume' (Le résumé) | 'mesure' (Une mesure à la fois) | 'liste' (La liste) ; '' = écran d’origine.
  // Tout ce que l’écran montrait avant reste dans « Tout le détail » (rien n’est retiré). Les moyennes viennent de
  // MARGE_CLIENTS.pilotageMoy (générateur), jamais recalculées ici.
  // ════════════════════════════════════════════════════════════════
  var PFM = 'liste';
  var PA_SEL = 'ca';          // mesure choisie (version « Une mesure à la fois »)
  V2.piloChoisir = function (id) { PA_SEL = id; };   // 02/12/2026 : ouvre une ligne sans clic (tests, lien direct)
  var PA_REG = {};            // mesures de l’écran en cours, par identifiant
  var PA_MEMO = null;
  var PA_MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  var PA_NF = new Intl.NumberFormat('fr-FR');

  var PA_MOISL = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
  function paLab(pf) {
    var a = pf.du, b = pf.au, ya = Math.floor(a / 12), yb = Math.floor(b / 12), F = function (k) { return PA_MOISL[((k % 12) + 12) % 12]; };
    if (a === b) return cap(F(a)) + ' ' + ya;
    if (PERIOD === '3m' || PERIOD === 'year') return pf.label;
    return cap(F(a)) + (ya === yb ? '' : ' ' + ya) + ' → ' + F(b) + ' ' + yb;
  }
  function paMoisK(k) { return PA_MOIS[((k % 12) + 12) % 12]; }
  function paMoisCle(k) { var mm = ((k % 12) + 12) % 12 + 1; return Math.floor(k / 12) + '-' + (mm < 10 ? '0' : '') + mm; }
  function paNb(v, d) { return (Math.round(v * Math.pow(10, d)) / Math.pow(10, d)).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }); }
  // valeur → { n: chiffre, u: unité (plus petite) }
  function paFmt(m, v) {
    if (v == null || !isFinite(v)) return { n: '—', u: '' };
    var a = Math.abs(v), k = m.kind;
    if (k === 'eur') {
      if (a >= 1e6) return { n: paNb(v / 1e6, 2), u: 'M€' };
      if (a >= 100) return { n: PA_NF.format(Math.round(v)), u: '€' };
      return { n: paNb(v, 1), u: '€' };
    }
    if (k === 'pct') return { n: paNb(v, 1), u: '%' };
    if (k === 'dec') return { n: paNb(v, 1), u: m.unit || '' };
    return { n: PA_NF.format(Math.round(v)), u: m.unit || '' };
  }
  function paTxt(m, v) { var f = paFmt(m, v); return f.n + (f.u ? '\u00a0' + f.u : ''); }
  function paAx(m, v) {
    if (m.kind === 'eur') {
      var a = Math.abs(v);
      if (a >= 1e6) return paNb(v / 1e6, a % 1e6 ? 1 : 0).replace(',0', '') + ' M€';
      if (a >= 1e3) return PA_NF.format(Math.round(v / 1e3)) + ' k€';
      return paNb(v, a < 10 && v % 1 ? 1 : 0) + ' €';
    }
    if (m.kind === 'pct') return paNb(v, 0) + ' %';
    return paNb(v, v % 1 ? 1 : 0);
  }
  function paMix(hex, t) { // hex → mélange avec du blanc (t = part de blanc)
    var n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    var f = function (x) { return Math.round(x + (255 - x) * t); };
    return 'rgb(' + f(r) + ',' + f(g) + ',' + f(b) + ')';
  }
  function paEcart(v, ref) {
    if (v == null || ref == null || !ref) return null;
    var p = (v - ref) / Math.abs(ref) * 100, ap = Math.abs(p);
    var cls = ap < 0.5 ? 'eq' : p > 0 ? 'up' : 'dn';
    return { p: p, cls: cls, arrow: cls === 'eq' ? '●' : p > 0 ? '▲' : '▼', txt: cls === 'eq' ? 'égal' : (p > 0 ? '+' : '−') + paNb(ap, ap < 10 ? 1 : 0) + '\u00a0%' };
  }
  function paPill(e, mot) {
    if (!e) return '';
    return '<span class="pa-pill ' + e.cls + '"><i aria-hidden="true">' + e.arrow + '</i>' + e.txt + (mot ? ' <em>' + mot + '</em>' : '') + '</span>';
  }

  // ── Séries mensuelles du périmètre regardé (mémorisées : un changement de période ne les recalcule pas)
  function paSeries(c) {
    var anc0 = c.anc && c.anc.ancre != null ? c.anc.ancre : null;
    var key = (V2.commFilter || '') + '|' + (c.sales ? c.sales.length : 0) + '|' + anc0;
    if (PA_MEMO && PA_MEMO.ref === V2.sales && PA_MEMO.key === key) return PA_MEMO.val;
    var ks = availableMonths(c.sales).map(function (m) { return mkey(m.year, m.month); }).filter(function (k) { return anc0 == null || k <= anc0; }).sort(function (a, b) { return a - b; }).slice(-13);
    var by = {}; ks.forEach(function (k) { by[k] = { ca: 0, mdl: 0, ph: {}, rows: [] }; });
    var NM = V2.notreMarge, fic = (NM && NM.dispo && NM.dispo()) ? NM.mois() : [];
    c.sales.forEach(function (s) {
      if (!s.month || !s.year) return;
      var k = mkey(s.year, s.month), o = by[k]; if (!o) return;
      var v = s.mntNetHt || 0; o.ca += v; o.mdl += mdlOf(s, c.idx); o.ph[s.pharmacyId] = (o.ph[s.pharmacyId] || 0) + v;
      if (fic.indexOf(paMoisCle(k)) < 0) o.rows.push(s);
    });
    var R = { ks: ks, ca: [], mdl: [], act: [], panier: [], mg: [] };
    ks.forEach(function (k) {
      var o = by[k], na = Object.keys(o.ph).filter(function (id) { return o.ph[id] > 0; }).length;
      R.ca.push(o.ca); R.mdl.push(o.mdl); R.act.push(na); R.panier.push(na ? o.ca / na : 0);
      var mg;
      if (fic.indexOf(paMoisCle(k)) >= 0 && c.commsPerim) mg = NM.somme({ comms: c.commsPerim, du: paMoisCle(k), au: paMoisCle(k) }).tot;
      else mg = cumulMarge(o.rows, c.idx).total;
      R.mg.push(mg);
    });
    PA_MEMO = { ref: V2.sales, key: key, val: R };
    return R;
  }

  // ── Les mesures de l’écran
  function paMesures(c) {
    var pf = c.pf, MC = window.MARGE_CLIENTS, PM = MC && MC.pilotageMoy, fen = psFenetre(pf), nom = paNoms();
    var ser = paSeries(c), ks = ser.ks, n = pf.au - pf.du + 1;
    var M = null, S = null;
    if (PM && PM.f && fen && fen.length) { M = PM.f[fen[0].m + '|' + fen[fen.length - 1].m] || null; if (nom && M) S = psSecteur(MC, nom, fen); }
    var idxK = function (k) { return ks.indexOf(k); };
    var somme = function (arr, a, b) { var t = 0; for (var k = a; k <= b; k++) { var i = idxK(k); if (i < 0) return null; t += arr[i]; } return t; };
    var delta = function (id, cur, arr) {
      if (pf.prevComplet === false) return null;
      var prv = null;
      if (id === 'ca' || id === 'mg' || id === 'mdl') prv = somme(arr, pf.du - n, pf.du - 1);
      else if (n === 1) { var j = idxK(pf.du - 1); prv = j >= 0 ? arr[j] : null; }
      if (prv == null || !(prv > 0)) return null;
      return paEcart(cur, prv);
    };
    var ci = function (id, arr, cur) { return { s: arr, d: delta(id, cur, arr) }; };
    var L = [];
    var push = function (o) { PA_REG[o.id] = o; L.push(o); return o; };
    var A = ci('ca', ser.ca, c.caCur);
    push({ id: 'ca', grp: 'ventes', nom: 'Chiffre d’affaires', kind: 'eur', col: cvg('--grp-bleu-0050e6', '#0050E6'), txt: cvg('--grp-bleu-0050e6', '#0050E6'), val: c.caCur, ser: ser.ca, delta: A.d, sub: 'hors taxes',
      def: 'Ce que les officines ont acheté sur la période, hors taxes.' });
    if (c.totalCarte != null) {
      A = ci('mg', ser.mg, c.totalCarte);
      push({ id: 'mg', grp: 'ventes', nom: 'Notre marge', kind: 'eur', col: '#16A06B', txt: '#0B6E4A', val: c.totalCarte, ser: ser.mg, delta: A.d, sub: paNb(c.margePct, 2) + '\u00a0% du chiffre d’affaires',
        def: 'Ce que les ventes de la période rapportent à ' + marqueNom() + '.' });
    }
    A = ci('mdl', ser.mdl, c.mdlCur);
    push({ id: 'mdl', grp: 'ventes', nom: 'Marge pharmacien générée', kind: 'eur', col: '#6D4FC4', txt: '#5B3FB0', val: c.mdlCur, ser: ser.mdl, delta: A.d, sub: paNb(c.mdlPct, 1) + '\u00a0% du chiffre d’affaires',
      def: 'Marge réalisée par les pharmaciens sur les produits remboursables vendus.' });
    A = ci('act', ser.act, c.nbActive);
    push({ id: 'act', grp: 'ventes', nom: 'Officines actives', kind: 'int', unit: '', col: '#0486F4', txt: '#0A5FB8', val: c.nbActive, ser: ser.act, delta: A.d, sub: 'au moins une commande · ' + c.activeRatio + '\u00a0% des\u00a0' + PA_NF.format((V2.pharmacies || []).length) + ' officines' + (c.myComm && !c.voitTous ? ' de tout le réseau' : ''),
      def: 'Officines qui ont acheté au moins une fois sur la période.' });
    A = ci('panier', ser.panier, c.panier);
    push({ id: 'panier', grp: 'ventes', nom: 'Panier moyen', kind: 'eur', col: '#0B8FA8', txt: '#0A6B7E', val: c.panier, ser: ser.panier, delta: A.d, sub: 'par officine active',
      def: 'Chiffre d’affaires divisé par le nombre d’officines actives.' });
    // par client : le secteur face à la Moyenne Intégral (jamais recalculée ici)
    var serieClient = function (cle, soi) {
      return ks.map(function (k) {
        var mk = paMoisCle(k), P = PM && PM.f && PM.f[mk + '|' + mk]; if (!P) return null;
        if (!soi) return P[cle];
        var f = psFenetre({ du: k, au: k }); if (!f || !f.length) return null;
        var s = psSecteur(MC, nom, f); return s ? s[cle] : null;
      });
    };
    var CL = [
      { id: 'caCl', cle: 'caCl', nom: 'Chiffre d’affaires par client', kind: 'eur', col: '#2F6BFF', txt: cvg('--grp-bleu-0050e6', '#0050E6'), sub: 'par client et par mois', def: 'Ce qu’un client achète en moyenne chaque mois.' },
      { id: 'mgCl', cle: 'mgCl', nom: 'Notre marge par client', kind: 'eur', col: '#16A06B', txt: '#0B6E4A', sub: 'par client et par mois', def: 'Ce qu’un client rapporte en moyenne à ' + marqueNom() + ' chaque mois.' },
      { id: 'jm', cle: 'jm', nom: 'Livraisons par client', kind: 'dec', unit: 'par mois', col: '#4F6AA8', txt: '#3C5590', sub: 'en moyenne', def: 'Nombre de livraisons reçues par un client chaque mois.' },
      { id: 'parJour', cle: 'parJour', nom: 'Marge par livraison', kind: 'eur', col: '#9B4FB0', txt: '#82399A', sub: 'par livraison', def: 'Notre marge divisée par le nombre de livraisons.' },
      { id: 'renta', cle: 'renta', nom: 'Marge après livraisons', kind: 'eur', col: '#0F8F7C', txt: '#0A6E5F', sub: 'par client et par mois', def: 'Notre marge moins le coût des livraisons, par client et par mois.' }
    ];
    if (M) CL.forEach(function (d) {
      var val = S ? S[d.cle] : M[d.cle], moy = M[d.cle];
      if (S && val == null) return;
      push({ id: d.id, grp: 'client', nom: d.nom, kind: d.kind, unit: d.unit, col: d.col, txt: d.txt, val: val, moy: S ? moy : null, ecart: S ? paEcart(val, moy) : null,
        ser: serieClient(d.cle, !!S), serRef: S ? serieClient(d.cle, false) : null, sub: d.sub + (S ? '' : ' · tout le réseau'), def: d.def, reseau: !S });
    });
    return { L: L, M: M, S: S, ks: ks, fen: fen };
  }

  // ── Phrase de synthèse (générée depuis les données)
  function paPeriode(pf) {
    var l = pf.label, lc = l.charAt(0).toLowerCase() + l.slice(1);
    if (PERIOD === 'current') return 'En ' + lc;
    if (PERIOD === '3m') return 'Sur les ' + lc;
    if (PERIOD === 'year') return 'Sur l’' + lc;
    return 'Sur la période ' + lc;
  }
  function paQue(x) { return (/^[aeiouyéèêàâîôûh]/i.test(x) ? 'qu’' : 'que ') + x; }
  function paAvant(pf) {
    if (PERIOD === 'current') return 'en\u00a0' + PA_MOISL[(((pf.du - 1) % 12) + 12) % 12];
    var p = pf.prevLabel; return (/^mois/.test(p) ? 'le ' : /^\d/.test(p) ? 'les ' : /^année/.test(p) ? 'l’' : '') + p;
  }
  function paSujet(c) {
    var nom = V2.commFilter ? String(V2.commFilter) : '';
    if (paEquipe()) return 'l’équipe ' + esc(paEquipe());
    if (!nom) return 'le réseau Intégral';
    var moi = V2.user && V2.user.commercial && String(V2.user.commercial) === nom;
    return moi ? 'votre secteur' : 'le secteur de ' + esc(nom.split(' ')[0]);
  }
  function paSynthCl() { // 06/11 : la phrase « par client » seule (version liste : le grand chiffre dit déjà le reste)
    var cc = PA_REG.caCl;
    return (cc && cc.ecart && !cc.reseau) ? 'Par client, c’est <b class="' + cc.ecart.cls + '">' + (cc.ecart.cls === 'eq' ? 'autant que' : paNb(Math.abs(cc.ecart.p), Math.abs(cc.ecart.p) < 10 ? 1 : 0) + '\u00a0% de ' + (cc.ecart.p > 0 ? 'plus que' : 'moins que')) + moyTxt('</b> la Moyenne Intégral.') : '';
  }
  function paSynth(c, W) {
    var m = PA_REG.ca, pf = c.pf, h = paPeriode(pf) + ', ' + paSujet(c) + ' a fait <b>' + paTxt(m, m.val) + '</b> de ventes';
    if (m.delta && m.delta.cls !== 'eq') h += ', <b class="' + (m.delta.cls) + '">' + paNb(Math.abs(m.delta.p), Math.abs(m.delta.p) < 10 ? 1 : 0) + '\u00a0% de ' + (m.delta.p > 0 ? 'plus' : 'moins') + '</b> ' + paQue(paAvant(pf));
    else if (m.delta) h += ', autant ' + paQue(paAvant(pf));
    h += '.';
    var cl = paSynthCl(); if (cl) h += ' ' + cl;
    return h;
  }

  // ── Deux barres : le secteur (couleur) et la Moyenne Intégral (gris), valeurs au bout
  function paDuel(m, labA, vA, labB, vB, colA) {
    var mx = Math.max(Math.abs(vA || 0), Math.abs(vB || 0), 1e-9), w = function (x) { return Math.max(2, Math.abs(x) / mx * 100).toFixed(1); };
    var ligne = function (lab, v, cls, col) {
      return '<div class="pa-duel-l"><span class="pa-duel-n">' + lab + '</span><span class="pa-duel-t"><i class="pa-bar-fill ' + cls + '" style="width:' + w(v) + '%' + (col ? ';background:' + col : '') + '"></i></span><b>' + paTxt(m, v) + '</b></div>';
    };
    return '<div class="pa-duel">' + ligne(labA, vA, 'a', colA || m.col) + ligne(labB, vB, 'b') + '</div>';
  }
  function paFaits(c) {
    var eqF = paEquipe(), F = [], sect = !!V2.commFilter || !!eqF, moi = !!V2.commFilter && V2.user && V2.user.commercial && String(V2.user.commercial) === String(V2.commFilter);
    var qui = eqF ? 'Équipe ' + esc(eqF) : moi ? 'Votre secteur' : (sect ? 'Le secteur' : 'Réseau'), sj = eqF ? 'un client de l’équipe' : moi ? 'un client de votre secteur' : 'un client de ce secteur';
    var ec = function (e, apres) { return e.cls === 'eq' ? 'autant que' : '<b class="' + e.cls + '">' + paNb(Math.abs(e.p), Math.abs(e.p) < 10 ? 1 : 0) + '\u00a0% de ' + (e.p > 0 ? 'plus' : 'moins') + '</b> ' + (apres ? paQue(apres) : 'que'); };
    var pf = c.pf;
    if (sect) {
      var a = PA_REG.caCl, b = PA_REG.mgCl, j = PA_REG.jm;
      if (a && a.ecart) F.push({ m: a, t: 'En moyenne, ' + sj + ' achète pour <b>' + paTxt(a, a.val) + '</b> par mois, ' + ec(a.ecart) + moyTxt(' la Moyenne Intégral.'), bars: paDuel(a, qui, a.val, moyTxt('Moyenne Intégral'), a.moy) });
      if (b && b.ecart) F.push({ m: b, t: 'Il rapporte <b>' + paTxt(b, b.val) + '</b> de marge à Intégral par mois, ' + ec(b.ecart) + moyTxt(' la Moyenne Intégral.'), bars: paDuel(b, qui, b.val, moyTxt('Moyenne Intégral'), b.moy) });
      if (j && j.ecart) F.push({ m: j, t: 'Il est livré <b>' + paNb(j.val, 1) + ' fois</b> par mois, ' + ec(j.ecart) + moyTxt(' la Moyenne Intégral.'), bars: paDuel(j, qui, j.val, moyTxt('Moyenne Intégral'), j.moy) });
      if (c.fm && c.fm.S && c.fm.M && c.fm.M.nSect != null) {
        var cm = { kind: 'dec', unit: '', col: cvg('--grp-bleu-0050e6', '#0050E6') }, e = paEcart(c.fm.S.n, c.fm.M.nSect);
        F.push({ m: PA_REG.act, t: '<b>' + PA_NF.format(c.fm.S.n) + ' clients</b> ont été livrés, ' + (e ? ec(e) : 'contre') + moyTxt(' le secteur moyen Intégral (') + paNb(c.fm.M.nSect, 1) + ').', bars: paDuel(cm, qui, c.fm.S.n, moyTxt('Secteur moyen Intégral'), c.fm.M.nSect) });
      }
    } else {
      var ca = PA_REG.ca, mg = PA_REG.mg, ac = PA_REG.act, cc = PA_REG.caCl;
      var prevDuel = function (m) {
        if (!m.delta || m.delta.cls === 'eq') return '';
        var pv = m.val / (1 + m.delta.p / 100); return paDuel(m, cap(pf.label), m.val, cap(paAvant(pf).replace(/^(en[ \u00a0]|le |les |l’)/, '')), pv);
      };
      F.push({ m: ca, t: 'Les officines ont acheté pour <b>' + paTxt(ca, ca.val) + '</b>' + (ca.delta && ca.delta.cls !== 'eq' ? ', ' + ec(ca.delta, paAvant(pf)) : '') + '.', bars: prevDuel(ca) });
      if (mg) F.push({ m: mg, t: 'Notre marge est de <b>' + paTxt(mg, mg.val) + '</b>, soit ' + paNb(c.margePct, 2) + '\u00a0% du chiffre d’affaires' + (mg.delta && mg.delta.cls !== 'eq' ? ', ' + ec(mg.delta, paAvant(pf)) : '') + '.', bars: prevDuel(mg) });
      F.push({ m: ac, t: '<b>' + PA_NF.format(ac.val) + ' officines</b> ont commandé, soit ' + c.activeRatio + '\u00a0% des\u00a0' + PA_NF.format((V2.pharmacies || []).length) + '.', bars: '' });
      if (cc) F.push({ m: cc, t: moyTxt('Un client Intégral achète en moyenne pour <b>') + paTxt(cc, cc.val) + moyTxt('</b> par mois : c’est la Moyenne Intégral.'), bars: '' });
    }
    return F;
  }

  // ── Mini-courbe sans axe
  function paSpark(m, w, h) {
    var s = m.ser.map(function (v) { return v == null ? null : v; }), pts = [];
    s.forEach(function (v, i) { if (v != null) pts.push([i, v]); });
    if (pts.length < 2) return '';
    var mn = Math.min.apply(null, pts.map(function (p) { return p[1]; })), mx = Math.max.apply(null, pts.map(function (p) { return p[1]; })), sp = (mx - mn) || 1, n = s.length, pad = 4;
    var xy = pts.map(function (p) { return [pad + p[0] / (n - 1) * (w - 2 * pad), pad + (h - 2 * pad) * (1 - (p[1] - mn) / sp)]; });
    var d = xy.map(function (p, i) { return (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' '), l = xy[xy.length - 1];
    return '<svg class="pa-spark" width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><path pathLength="1" d="' + d + '" fill="none" stroke="' + m.col + '" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="' + l[0].toFixed(1) + '" cy="' + l[1].toFixed(1) + '" r="3.2" fill="' + m.col + '"/></svg>';
  }

  // ── Grand graphique (dessiné en pixels réels après insertion : jamais de texte mis à l’échelle)
  function paChart(host) {
    var m = PA_REG[host.getAttribute('data-m')]; if (!m) return;
    var c = host._ctx, pf = c.pf, W = Math.max(260, host.clientWidth), H = W < 520 ? 210 : 270;
    var padR = 58, padB = 28, padT = 12, plotW = W - padR, plotH = H - padT - padB;
    var all = c.ks, nMax = Math.max(4, Math.min(12, Math.floor(plotW / 40))), i0 = Math.max(0, all.length - nMax), ks = all.slice(i0), n = ks.length;
    var val = m.ser.slice(i0), ref = m.serRef ? m.serRef.slice(i0) : null;
    var mx = 0; val.forEach(function (v) { if (v != null && v > mx) mx = v; }); if (ref) ref.forEach(function (v) { if (v != null && v > mx) mx = v; });
    mx = mx || 1;
    var raw = mx / 4, pw = Math.pow(10, Math.floor(Math.log10(raw))), st = [1, 2, 2.5, 5, 10].map(function (f) { return f * pw; }).filter(function (x) { return x >= raw; })[0];
    var top = st * 4, slot = plotW / n, bw = Math.min(40, slot * 0.64), yv = function (v) { return padT + plotH - Math.max(0, v) / top * plotH; };
    var inc = {}; var PMc = window.MARGE_CLIENTS && window.MARGE_CLIENTS.pilotageMoy; if (PMc && PMc.couv) Object.keys(PMc.couv).forEach(function (q) { inc[(+q.slice(0, 4)) * 12 + (+q.slice(5, 7)) - 1] = 1; });
    var g = '', i;
    for (i = 0; i <= 4; i++) {
      var y = yv(st * i);
      g += '<line x1="0" x2="' + plotW + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '" stroke="' + (i ? '#E6EAF2' : '#C9D0DF') + '" stroke-width="1"/>';
      g += '<text x="' + (plotW + 8) + '" y="' + (y + 4).toFixed(1) + '" font-size="12.5" fill="#646B80">' + paAx(m, st * i) + '</text>';
    }
    var cols = '', rd = [];
    ks.forEach(function (k, j) {
      var v = val[j], x = j * slot + slot / 2, dans = k >= pf.du && k <= pf.au, lab = cap(PA_MOISL[((k % 12) + 12) % 12]) + ' ' + Math.floor(k / 12);
      rd.push(lab + ' : ' + (v == null ? 'pas de chiffre' : paTxt(m, v)) + (inc[k] ? ' (mois incomplet)' : ''));
      if (v != null && v > 0) {
        var y0 = yv(v), hh = Math.max(2, padT + plotH - y0), r = Math.min(7, bw / 2, hh);
        var d = 'M' + (x - bw / 2).toFixed(1) + ' ' + (padT + plotH) + 'V' + (y0 + r).toFixed(1) + 'Q' + (x - bw / 2).toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x - bw / 2 + r).toFixed(1) + ' ' + y0.toFixed(1) + 'H' + (x + bw / 2 - r).toFixed(1) + 'Q' + (x + bw / 2).toFixed(1) + ' ' + y0.toFixed(1) + ' ' + (x + bw / 2).toFixed(1) + ' ' + (y0 + r).toFixed(1) + 'V' + (padT + plotH) + 'Z';
        cols += '<path class="pa-col" style="--j:' + j + '" d="' + d + '" fill="' + (dans ? m.col : paMix(m.col, .62)) + '"' + (inc[k] ? ' stroke="' + m.col + '" stroke-width="1.5" stroke-dasharray="4 3"' : '') + '/>';
      }
      cols += '<text x="' + x.toFixed(1) + '" y="' + (H - 8) + '" font-size="12.5" text-anchor="middle" fill="' + (dans ? '#10131C' : '#646B80') + '" font-weight="' + (dans ? 600 : 400) + '">' + paMoisK(k) + '</text>';
      cols += '<rect class="pa-hit" data-j="' + j + '" x="' + (j * slot).toFixed(1) + '" y="0" width="' + slot.toFixed(1) + '" height="' + (H - padB + 6) + '" fill="transparent"/>';
    });
    var line = '';
    if (ref) {
      var pts = []; ref.forEach(function (v, j) { if (v != null) pts.push([j * slot + slot / 2, yv(v)]); });
      if (pts.length > 1) line = '<path d="' + pts.map(function (p, q) { return (q ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1); }).join(' ') + '" fill="none" stroke="#3A4256" stroke-width="2" stroke-dasharray="5 4" stroke-linecap="round"/>' +
        pts.map(function (p) { return '<circle cx="' + p[0].toFixed(1) + '" cy="' + p[1].toFixed(1) + '" r="3" fill="#fff" stroke="#3A4256" stroke-width="1.8"/>'; }).join('');
    }
    host.querySelector('.pa-svg').innerHTML = '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(m.nom + ', mois par mois. ' + rd.join(' ; ')) + '">' + g + cols + line + '</svg>';
    var lec = host.querySelector('.pa-read'), def = lec.getAttribute('data-def');
    var set = function (j) { lec.innerHTML = j == null ? def : '<b>' + esc(rd[j]) + '</b>'; if (ref && j != null && ref[j] != null) lec.innerHTML += moyTxt(' <span>· Moyenne Intégral : ') + paTxt(m, ref[j]) + '</span>'; };
    Array.prototype.forEach.call(host.querySelectorAll('.pa-hit'), function (r) {
      var f = function () { set(+r.getAttribute('data-j')); };
      r.addEventListener('pointerenter', f); r.addEventListener('pointerdown', f); r.addEventListener('click', f);
    });
    host.querySelector('.pa-svg').onpointerleave = function () { set(null); };
  }
  function paPanneau(m, c, avecTitre) {
    var f = paFmt(m, m.val), d = m.delta ? paPill(m.delta, paQue(paAvant(c.pf))) : '';
    var ref = '';
    if (m.moy != null) ref = moyTxt('<div class="pa-refl">Moyenne Intégral <b>') + paTxt(m, m.moy) + '</b> ' + paPill(m.ecart, '') + '</div>';
    else if (m.reseau) ref = moyTxt('<div class="pa-refl">Moyenne Intégral, sur tout le réseau</div>');
    var duel = (m.moy != null) ? paDuel(m, c.sujetCourt, m.val, moyTxt('Moyenne Intégral'), m.moy, m.col) : '';
    var lg = '<div class="pa-leg"><span><i style="background:' + m.col + '"></i>' + esc(c.pf.label) + '</span><span><i style="background:' + paMix(m.col, .62) + '"></i>Autres mois</span>' +
      (m.serRef ? moyTxt('<span><i class="pt"></i>Moyenne Intégral</span>') : '') + '<span class="inc"><i class="ha" style="border-color:' + m.col + '"></i>Mois incomplet</span></div>';
    return (avecTitre ? '<h2 class="pa-pn" style="color:' + m.txt + '">' + esc(m.nom) + '</h2>' : '') +
      '<div class="pa-pbig"><span class="pa-n">' + f.n + '</span><span class="pa-u">' + esc(f.u) + '</span></div>' +
      '<div class="pa-pper">' + esc(c.pf.label) + ' · ' + esc(m.sub) + '</div>' + (d ? '<div class="pa-pd">' + d + '</div>' : '') + ref +
      '<div class="pa-chart" data-m="' + m.id + '"><div class="pa-read" data-def="Touchez une barre pour lire son mois"></div><div class="pa-svg"></div></div>' + lg +
      (duel ? '<h3 class="pa-h3">Votre secteur face à la moyenne</h3>' + duel : '') + '<p class="pa-def">' + esc(m.def) + '</p>';
  }

  // ── Une ligne de liste (versions « Une mesure à la fois » et « La liste »)
  // ══ 11/11/2026 — Façon 1 « L'étiquette » : chaque ligne dit sa période (« officines actives en août 2026 »), la mini-courbe sa durée et ses
  // deux valeurs d'extrémité, la pastille par rapport à quoi ; « Par client » : la moyenne Intégral nommée et, sur tout le réseau, le repère « le mien ».
  var cl1Mot = function (v, moy, o) { return V2.cl1Mot ? V2.cl1Mot(v, moy, o) : ''; };
  var CL1_MC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
  function cl1MoisK(k, an) { return CL1_MC[((k % 12) + 12) % 12] + (an ? ' ' + Math.floor(k / 12) : ''); }
  function cl1Lib(pf) { var l = pf.label || ''; return l.charAt(0).toLowerCase() + l.slice(1); }
  function cl1En(pf) { return pf.du === pf.au ? 'en ' + cl1Lib(pf) : (PERIOD === 'year' ? 'sur l’' : PERIOD === '3m' ? 'sur les ' : 'sur la période ') + cl1Lib(pf); }
  function cl1Rapport(pf) {
    var a = paAvant(pf);
    if (/^en[\s\u00a0]/.test(a)) return 'par rapport à ' + a.replace(/^en[\s\u00a0]/, '');
    if (/^le /.test(a)) return 'par rapport au ' + a.slice(3);
    if (/^les /.test(a)) return 'par rapport aux ' + a.slice(4);
    return 'par rapport à ' + a;
  }
  var CL1_SENS = { jm: { sens: 0, mots: ['plus de livraisons que la moyenne', 'moins de livraisons que la moyenne'] } };
  function cl1Bouts(m, c) {
    var iA = -1, iZ = -1; (m.ser || []).forEach(function (v, i) { if (v != null) { if (iA < 0) iA = i; iZ = i; } });
    if (iA < 0 || iZ <= iA) return '';
    return '<span class="cl1-sp-r"><span class="cl1-sp-v">' + paTxt(m, m.ser[iA]) + '</span>' + paSpark(m, 76, 30) + '<span class="cl1-sp-v">' + paTxt(m, m.ser[iZ]) + '</span></span>' +
      '<small class="cl1-sp-d">par mois, ' + cl1MoisK(c.ks[iA], Math.floor(c.ks[iA] / 12) !== Math.floor(c.ks[iZ] / 12)) + ' → ' + cl1MoisK(c.ks[iZ], true) + ' · ' + (iZ - iA + 1) + ' mois</small>';
  }
  function paLigne(m, c, mini, sel) {
    var f = paFmt(m, m.val), e = m.ecart || m.delta, o = CL1_SENS[m.id] || {};
    var titre = m.id === 'act' ? m.nom + ' ' + cl1En(c.pf) : m.nom, l2 = '';
    if (m.grp === 'client') {
      if (m.moy != null) l2 = moyTxt('moyenne Intégral : ') + paTxt(m, m.moy) + ' ' + cl1Mot(m.val, m.moy, o);
      else if (c.mien && c.mien[m.id] != null) l2 = 'le mien (' + esc(c.mienNom) + ') : ' + paTxt(m, c.mien[m.id]) + ' ' + cl1Mot(c.mien[m.id], m.val, o);
    }
    return '<button type="button" class="pa-row' + (sel ? ' on' : '') + '" data-m="' + m.id + '"' + (sel ? ' aria-current="true"' : '') + '>' +
      '<span class="pa-row-t"><b style="color:' + m.txt + '">' + esc(titre) + '</b><small>' + esc(m.sub) + (m.id === 'act' ? '' : ' · ' + esc(cl1Lib(c.pf))) + '</small>' + (l2 ? '<small class="cl1-l2">' + l2 + '</small>' : '') + '</span>' +
      (mini ? '<span class="pa-row-s cl1-sp">' + cl1Bouts(m, c) + '</span>' : '') +
      '<span class="pa-row-v"><span class="pa-n">' + f.n + '</span><span class="pa-u">' + esc(f.u) + '</span></span>' +
      '<span class="pa-row-e">' + (e ? paPill(e, '') + '<small class="cl1-pe">' + esc(m.ecart ? 'par rapport à la moyenne' : cl1Rapport(c.pf)) + '</small>' : '') + '</span>' +
      '<span class="pa-chev">' + ICO('chev', 14) + '</span></button>';
  }
  function paGroupes(c, mini, selId) {
    var g = { ventes: [], client: [] }; c.mes.L.forEach(function (m) { g[m.grp].push(m); });
    var rows = function (A) { return A.map(function (m) { return paLigne(m, c, mini, m.id === selId); }).join(''); };
    return '<div class="pa-grp"><h3 class="pa-gh">Les ventes</h3><div class="pa-list">' + rows(g.ventes) + pmLigneListe(c) + '</div></div>' +
      (g.client.length ? '<div class="pa-grp"><h3 class="pa-gh">Par client' + (c.mes.S ? moyTxt(', face à la Moyenne Intégral') : moyTxt(', Moyenne Intégral du réseau')) + '</h3><div class="pa-list">' + rows(g.client) + '</div></div>' : '');
  }

  // ═══════════════════════════════════════════════════════════════════
  // 06/11/2026 — Pilotage : « le nombre de molécules, et lesquelles sont chères (au-dessus de 468 €) ».
  // Règles arbitrées : on compte les molécules DISTINCTES vendues sur la période et le périmètre choisis à l'écran
  // (c.cur = les ventes que l'écran regarde) ; molécule = colonne « mol » du catalogue complet, ou à défaut la DCI de la base
  // nationale — le MÊME repli que Produits (V2.comptoir.repliMol), pour que les deux écrans comptent pareil ; les produits sans
  // molécule (surtout de la parapharmacie) ne sont pas comptés et l'écran le dit.
  // Une boîte vendue à PM_ABERRANT € ou plus est une saisie erronée (avril 2026 : 999 999 € la boîte de Hylo Confort, annulée
  // par un avoir ; la plus chère réellement vendue vaut 65 129 €) : la ligne est écartée en entier et l'écran le dit. Molécule CHÈRE = au moins une boîte vendue à un
  // prix net de 468 € ou plus : priceTier(puNet) >= 2, la MÊME règle que les tranches du reste de l'écran.
  // Moyenne Intégral : le nombre moyen de molécules par secteur, calculé sur les mêmes mois, seulement quand un secteur est choisi.
  // ═══════════════════════════════════════════════════════════════════
  var PM = { memo: null, charge: false, natDemande: false, tout: false, gp: false }, PM_ABERRANT = 500000;
  function pmSans(x) { var v = String(x == null ? '' : x).toLowerCase(); return v.normalize ? v.normalize('NFD').replace(/[̀-ͯ]/g, '') : v; }
  function pmAff(m) { var s = String(m || '').toLowerCase(); return s.charAt(0).toUpperCase() + s.slice(1); }
  function pmCat() {
    var CAT = V2.produits && V2.produits.catalogueIndex && V2.produits.catalogueIndex();
    if (CAT) return CAT;
    if (!PM.charge && V2.loadFiles) {   // le catalogue complet se charge à la demande : on redessine quand il arrive
      PM.charge = true;
      try { V2.loadFiles(['catcomplet']).then(function () { if (V2.route && V2.route.name === 'pilotage' && V2.render) V2.render(); }); } catch (x) { /* rien */ }
    }
    return null;
  }
  // Table de repli de Produits : { cip: { mol } } ; null tant que la base nationale n'est pas arrivée (on la demande, puis on redessine).
  function pmRepli() {
    var K = V2.comptoir;
    if (!K || !K.repliMol) return {};   // comptoir absent (page factice des tests) : pas de repli
    var R = K.repliMol();
    if (R) return R;
    if (!PM.natDemande && K.chargerNational) {
      PM.natDemande = true;
      try { K.chargerNational().then(function () { if (V2.route && V2.route.name === 'pilotage' && V2.render) V2.render(); }); } catch (x) { /* rien */ }
    }
    return null;
  }
  function pmFr(n, d) { return paNb(+n || 0, d || 0); }
  function pmEur(n) { return pmFr(n) + ' €'; }
  // Regroupe des ventes par molécule : { par: {cle: {nom, b, ca, offs, cher, chB, chCa, t3}}, sans: nb de produits sans molécule }
  function pmGrouper(sales, CAT, RM) {
    var par = {}, sans = {}, ab = [], i, s, q, c, o, k, m, id, mol;
    for (i = 0; i < sales.length; i++) {
      s = sales[i]; q = +s.qte || 0;
      if (!(q > 0)) continue;
      c = normCip(s.artCode); o = CAT[c];
      mol = o && o.mol ? o.mol : (RM[c] && RM[c].mol) || '';
      if (!mol) { sans[c] = 1; continue; }
      if (+s.puNet >= PM_ABERRANT) { ab.push({ nom: mol, pu: +s.puNet }); continue; }
      k = pmSans(mol).trim();
      m = par[k] || (par[k] = { cle: k, nom: mol, b: 0, ca: 0, offs: {}, cher: false, chB: 0, chCa: 0, t3: false, cips: {} });
      m.b += q; m.ca += +s.mntNetHt || 0; id = String(s.pharmacyId);
      if (id !== '0' && id !== '0E') m.offs[id] = 1;
      m.cips[c] = 1;
      if (priceTier(s.puNet) >= 2) { m.cher = true; m.chB += q; m.chCa += +s.mntNetHt || 0; if (priceTier(s.puNet) === 3) m.t3 = true; }
    }
    return { par: par, sans: Object.keys(sans).length, ab: ab };
  }
  function pmCalc(c) {
    var CAT = pmCat(), RM = pmRepli();
    if (!CAT || !RM || !c.cur) return null;
    var cle = (V2.commFilter || '') + '|' + c.cur.length + '|' + (c.reseauCur ? c.reseauCur.length : 0) + '|' + (c.pf ? c.pf.du + '-' + c.pf.au : '');
    if (PM.memo && PM.memo.ref === c.cur && PM.memo.cle === cle && PM.memo.rm === RM) return PM.memo.val;
    var G = pmGrouper(c.cur, CAT, RM), liste = [], k, nCh = 0;
    for (k in G.par) if (Object.prototype.hasOwnProperty.call(G.par, k)) { liste.push(G.par[k]); if (G.par[k].cher) nCh++; }
    liste.sort(function (a, b) { return b.ca - a.ca; });
    var moy = null;   // moyenne Intégral : molécules par secteur, mêmes mois (réseau complet), seulement avec un secteur choisi
    if (c.reseauCur && c.reseauCur.length) {
      var parC = {}, i, s;
      for (i = 0; i < c.reseauCur.length; i++) { s = c.reseauCur[i]; if (s.commercial) (parC[s.commercial] || (parC[s.commercial] = [])).push(s); }
      var tot = 0, totCh = 0, n = 0, cm;
      for (cm in parC) if (Object.prototype.hasOwnProperty.call(parC, cm)) {
        var g = pmGrouper(parC[cm], CAT, RM), kk, a = 0, b = 0;
        for (kk in g.par) if (Object.prototype.hasOwnProperty.call(g.par, kk)) { a++; if (g.par[kk].cher) b++; }
        if (a) { tot += a; totCh += b; n++; }
      }
      if (n) moy = { mols: tot / n, chers: totCh / n, n: n };
    }
    var val = { liste: liste, n: liste.length, nCh: nCh, sans: G.sans, ab: G.ab, moy: moy, chers: liste.filter(function (m) { return m.cher; }) };
    PM.memo = { ref: c.cur, cle: cle, rm: RM, val: val };
    return val;
  }
  function pmPill(v, moy) {
    if (moy == null || !(moy > 0)) return '';
    var r = v / moy, e = r >= 1.1 ? ['up', '▲', pmFr(r, 1) + moyTxtVentes(' fois la moyenne Intégral')] : r <= 0.9 ? ['dn', '▼', r < 0.55 ? moyTxtVentes('moitié moins que la moyenne Intégral') : pmFr(Math.round((1 - r) * 100)) + moyTxtVentes(' % de moins que la moyenne Intégral')] : ['eq', '=', moyTxtVentes('dans la moyenne Intégral')];
    return '<span class="pa-pill ' + e[0] + '"><i aria-hidden="true">' + e[1] + '</i>' + e[2] + '</span>';
  }
  function pmPrixBoite(m) { return m.chB > 0 ? m.chCa / m.chB : 0; }
  // Une ligne de la liste « chères » : nom, boîtes, chiffre d'affaires, officines, prix de la boîte.
  function pmLigneMol(m) {
    var nO = Object.keys(m.offs).length;
    return '<div class="plm-l" role="row"><span class="plm-n" role="cell">' + esc(pmAff(m.nom)) + (m.cher ? '<small>' + (m.t3 ? 'plus de 3 000 €' : '468 € ou plus') + '</small>' : '') + '</span>' +
      '<span class="plm-c" role="cell" data-l="Boîtes">' + pmFr(m.b) + (m.cher && m.chB < m.b ? '<small>dont ' + pmFr(m.chB) + ' chères</small>' : '') + '</span>' +
      '<span class="plm-c" role="cell" data-l="Chiffre d’affaires">' + pmEur(m.ca) + '</span>' +
      '<span class="plm-c" role="cell" data-l="Officines">' + pmFr(nO) + '</span>' +
      '<span class="plm-c" role="cell" data-l="Prix de la boîte">' + (m.cher ? pmEur(pmPrixBoite(m)) : '—') + '</span></div>';
  }
  var PM_TETE = '<div class="plm-l plm-h" role="row"><span role="columnheader">Molécule</span><span role="columnheader" class="plm-c">Boîtes</span><span role="columnheader" class="plm-c">Chiffre d’affaires</span><span role="columnheader" class="plm-c">Officines</span><span role="columnheader" class="plm-c">Prix de la boîte</span></div>';
  function pmListeHtml(L, max) {
    var vis = max ? L.slice(0, max) : L;
    return '<div class="plm-tab" role="table">' + PM_TETE + vis.map(pmLigneMol).join('') + '</div>';
  }
  function pmReglePhrase() { return 'Une molécule est « chère » dès qu’une de ses boîtes est vendue à 468 € ou plus (prix net), comme les tranches « chers » et « très chers » ci-dessus.'; }
  function pmNotes(R, c) {
    return '<p class="plm-note">' + (c.pf ? esc(c.pf.label) + ' · ' : '') + 'Prix net de la boîte vendue. ' + pmFr(R.sans) + ' produit' + (R.sans > 1 ? 's' : '') +
      ' sans molécule (surtout de la parapharmacie) ne sont pas comptés. Molécule du catalogue, ou à défaut la substance de la base nationale, comme dans Produits. ' +
      (R.ab.length ? pmFr(R.ab.length) + (R.ab.length > 1 ? ' ventes écartées' : ' vente écartée') + ' : ' + R.ab.map(function (a) { return pmEur(a.pu) + ' la boîte de ' + esc(pmAff(a.nom)); }).join(', ') + ', un prix manifestement erroné dans le fichier des ventes. ' : '') +
      moyTxtVentes(R.moy ? 'Moyenne Intégral : nombre moyen de molécules par secteur (' + pmFr(R.moy.n) + ' secteurs, mêmes mois). ' : 'La moyenne Intégral par secteur apparaît quand vous choisissez un secteur. ') + '</p>';
  }
  // Clics des boutons « voir plus » / « toutes les molécules » de la feuille : un seul écouteur sur l'écran.
  var paHoteVeille = false; // une seule veille « on quitte le Pilotage » pour retirer la feuille de <body>
  function pmLier(haut, c) {
    if (!haut || !haut.addEventListener) return;
    haut.addEventListener('click', function (e) {
      var b = e.target && e.target.closest ? e.target.closest('[data-pm]') : null;
      if (!b) return;
      var a = b.getAttribute('data-pm'), enFeuille = !!(b.closest && b.closest('#pa-sh-b'));
      if (a === 'tout') PM.tout = true; else if (a === 'chers') PM.tout = false; else if (a === 'plus') PM.gp = true;
      if (enFeuille) { var cible = haut.querySelector('#pa-sh-b'); if (cible) cible.innerHTML = pmFeuille(c); }
    });
  }
  // ── L1 « Une ligne de plus » : une ligne « Molécules » dans la liste, qui ouvre la feuille avec les molécules chères ──
  function pmLigneListe(c) {
    var R = pmCalc(c);
    if (!R) return '<div class="pa-row pa-mol-wait" role="status"><span class="pa-row-t"><b>Molécules</b><small>Chargement du catalogue…</small></span></div>';
    return '<button type="button" class="pa-row pa-mol" data-m="mol"><span class="pa-row-t"><b style="color:var(--pa-ink)">Molécules</b><small>différentes, vendues · ' + esc(cl1Lib(c.pf)) + ' · dont <strong class="plm-ch">' + pmFr(R.nCh) + ' chères</strong> (468 € et plus)</small></span>' +
      '<span class="pa-row-s"></span><span class="pa-row-v"><span class="pa-n">' + pmFr(R.n) + '</span><span class="pa-u">molécules</span></span>' +
      '<span class="pa-row-e">' + (R.moy ? pmPill(R.n, R.moy.mols) : '') + '</span><span class="pa-chev">' + ICO('chev', 14) + '</span></button>';
  }
  function pmFeuille(c) {
    var R = pmCalc(c);
    if (!R) return '<h2 class="pa-pn" id="pa-sh-t">Molécules</h2><p class="pa-def">Le catalogue se charge…</p>';
    var L = PM.tout ? R.liste : R.chers, vis = (PM.tout || PM.gp) ? L : L.slice(0, 15);
    var h = '<h2 class="pa-pn" id="pa-sh-t">Molécules</h2>' +
      '<div class="plm-duo plm-duo-s"><div class="plm-k"><span class="pa-n">' + pmFr(R.n) + '</span><span class="pa-u">molécules vendues</span>' + (R.moy ? '<div class="plm-kp">' + pmPill(R.n, R.moy.mols) + '</div>' : '') + '</div>' +
      '<div class="plm-k plm-k2"><span class="pa-n">' + pmFr(R.nCh) + '</span><span class="pa-u">dont chères</span>' + (R.moy ? '<div class="plm-kp">' + pmPill(R.nCh, R.moy.chers) + '</div>' : '') + '</div></div>' +
      '<div class="pa-pper">' + esc(c.pf ? c.pf.label : '') + (R.moy ? moyTxtVentes(' · moyenne Intégral : ') + pmFr(R.moy.mols, 0) + ' molécules, dont ' + pmFr(R.moy.chers, 0) + ' chères, par secteur' : '') + '</div>' +
      '<p class="pa-def">' + pmReglePhrase() + '</p>' +
      '<h3 class="pa-h3">' + (PM.tout ? 'Toutes les molécules vendues' : 'Les molécules chères') + ' <span class="plm-cnt">' + pmFr(L.length) + '</span></h3>' +
      (L.length ? pmListeHtml(vis) : '<p class="pa-def">Aucune molécule vendue à 468 € ou plus sur cette période.</p>');
    if (!PM.tout && !PM.gp && L.length > vis.length) h += '<button type="button" class="plm-btn" data-pm="plus">Voir les ' + pmFr(L.length - vis.length) + ' autres molécules chères</button>';
    h += '<button type="button" class="plm-btn plm-btn2" data-pm="' + (PM.tout ? 'chers' : 'tout') + '">' + (PM.tout ? 'Revenir aux molécules chères' : 'Voir toutes les molécules (' + pmFr(R.n) + ')') + '</button>' + pmNotes(R, c);
    return h;
  }

  // ═══════════════════════════════════════════════════════════════════
  // 02/12/2026 — « Pilotage uniforme » (Will : « c'est un bordel pour tout comprendre […] il faudrait quelque chose de plus
  // uniforme et de précis quand on vient cliquer sur chaque ligne »). Choix cliqués du 02/12 : au clic, 1) l'évolution mois par
  // mois, 2) face à la moyenne Intégral (Moyenne Escale dans l'espace Escale, via moyTxt), 3) le détail derrière le chiffre, du
  // plus gros au plus petit ; et tout l'écran dans UNE grammaire. PA_VAR = la présentation (v1 liste, v2 tableau, v3 panneau fixe).
  var PA_VAR = window.__PA_VAR || 'v3';   // 02/12/2026 : version 3 choisie par Will (liste + fiche fixe à droite)
  var PA_ACC = '#0050E6';
  var UNI = { tout: {} };     // listes « voir tout » dépliées, par mesure
  function uniPct(v) { return paNb(v, Math.abs(v) < 10 ? 1 : 0) + ' %'; }
  // ── Pastilles : toujours au même endroit, toujours nommées
  function uniPill(e, mot) {
    if (!e) return '<span class="uni-pv">—</span>' + (mot ? '<small class="uni-pm">' + mot + '</small>' : '');
    return '<span class="pa-pill ' + e.cls + '"><i aria-hidden="true">' + e.arrow + '</i>' + e.txt + '</span>' + (mot ? '<small class="uni-pm">' + mot + '</small>' : '');
  }
  // ── Périmètre en indices de MARGE_CLIENTS (commerciaux regardés ; '' = tout le réseau)
  function uniCis(MC, perim) {
    var nom = paNoms(), cis = {};
    if (!nom && perim && perim.length) nom = perim;   // le réseau = les commerciaux des ventes regardées (même périmètre que « Notre marge »)
    if (!nom) { MC.c.forEach(function (x, i) { cis[i] = 1; }); return cis; }
    [].concat(nom).forEach(function (n) { var i = MC.c.indexOf(n); if (i >= 0) cis[i] = 1; });
    return cis;
  }
  // ── Par officine depuis MARGE_CLIENTS (même source et même calcul que psSecteur, officine par officine)
  function uniParClient(c) {
    var MC = window.MARGE_CLIENTS, fen = c.mes.fen; if (!MC || !MC.r || !fen || !fen.length) return null;
    var cis = uniCis(MC, c.commsPerim), ok = {}, off = {}, cout = (MC.livraison && +MC.livraison.cout) || 0;
    fen.forEach(function (f) { ok[f.an] = 1; });
    MC.r.forEach(function (l) {
      if (!cis[l[0]] || !ok[l[2]]) return;
      var id = MC.o[l[1]], x = off[id] || (off[id] = { ca: 0, mg: 0, j: {} });
      x.ca += l[3]; x.mg += l[4]; if ((l[13] || 0) > (x.j[l[2]] || 0)) x.j[l[2]] = l[13] || 0;
    });
    var R = {};
    Object.keys(off).forEach(function (id) {
      var x = off[id], J = 0, nm = 0;
      Object.keys(x.j).forEach(function (m) { if (x.j[m] > 0) { J += x.j[m]; nm++; } });
      R[id] = { mg: x.mg, caCl: nm ? x.ca / nm : null, mgCl: nm ? x.mg / nm : null, jm: nm ? J / nm : null, parJour: J ? x.mg / J : null, renta: nm ? (x.mg - J * cout) / nm : null };
    });
    return R;
  }
  function uniGrp(ph) { var g = ph && (ph.groupement || '').trim(), k = g ? ((V2.canonGrp ? V2.canonGrp(g) : g) || g) : ''; return (!k || k === '—' || /PAS un groupement/.test(k)) ? 'Sans groupement' : k; }
  function uniPhById() { var o = {}; (V2.pharmacies || []).forEach(function (p) { o[p.id] = p; }); return o; }

  // ── Les mesures venues des anciens blocs du bas, au même modèle que les autres lignes
  function uniMesuresPlus(c) {
    var ks = c.ks, L = [], ph = uniPhById();
    var parMois = function (fn) { var by = {}; ks.forEach(function (k) { by[k] = []; }); c.sales.forEach(function (s) { var k = mkey(s.year, s.month); if (by[k]) by[k].push(s); }); return ks.map(function (k) { return by[k].length ? fn(by[k]) : null; }); };
    var dAvant = function (ser, cur) { var n = c.pf.au - c.pf.du + 1; if (n !== 1 || c.pf.prevComplet === false) return null; var j = ks.indexOf(c.pf.du - 1); return j >= 0 && ser[j] > 0 ? paEcart(cur, ser[j]) : null; };
    // Part des génériques (et biosimilaires) dans le chiffre d'affaires
    var partGen = function (V) { var t = 0, g = 0; V.forEach(function (s) { var v = s.mntNetHt || 0, f = familyOf(s, c.idx); t += v; if (f === 'generiques' || f === 'biosim') g += v; }); return t ? g / t * 100 : null; };
    var sg = parMois(partGen), vg = partGen(c.cur), ref = null, vr = null;
    if (V2.commFilter && c.reseauCur && c.reseauCur.length) {
      vr = partGen(c.reseauCur);
      var byR = {}; ks.forEach(function (k) { byR[k] = []; }); (V2.sales || []).forEach(function (s) { var k = mkey(s.year, s.month); if (byR[k]) byR[k].push(s); });
      ref = ks.map(function (k) { return byR[k].length ? partGen(byR[k]) : null; });
    }
    if (vg != null) L.push({ id: 'gen', grp: 'produits', nom: 'Part des génériques', kind: 'pct', val: vg, ser: sg, serRef: ref, moy: vr, ecart: vr != null ? paEcart(vg, vr) : null, delta: dAvant(sg, vg),
      sub: 'génériques et biosimilaires, dans le chiffre d’affaires', def: 'Part du chiffre d’affaires faite avec des génériques et des biosimilaires.', moyLab: 'Réseau ' + marqueNom() });
    // Produits différents vendus
    var nbProd = function (V) { var o = {}; V.forEach(function (s) { if ((+s.qte || 0) > 0) o[s.artCode || s.artDesignation] = 1; }); return Object.keys(o).length; };
    var sp = parMois(nbProd), vp = nbProd(c.cur);
    L.push({ id: 'prod', grp: 'produits', nom: 'Produits vendus', kind: 'int', unit: 'produits', val: vp, ser: sp, delta: dAvant(sp, vp), sub: 'références différentes', def: 'Nombre de produits différents achetés par les officines.' });
    // Groupements servis
    var nbGrp = function (V) { var o = {}; V.forEach(function (s) { if ((s.mntNetHt || 0) > 0) o[uniGrp(ph[s.pharmacyId])] = 1; }); delete o['Sans groupement']; return Object.keys(o).length; };
    var sgr = parMois(nbGrp), vgr = nbGrp(c.cur);
    if (vgr >= 2) L.push({ id: 'grp', grp: 'pharmacies', nom: 'Groupements servis', kind: 'int', unit: 'groupements', val: vgr, ser: sgr, delta: dAvant(sgr, vgr), sub: 'au moins une officine active', def: 'Groupements dont au moins une officine a acheté sur la période.' });
    // Pharmacies en baisse (même moteur que l'ancien bloc « à relancer » : 3 derniers mois face aux 3 d'avant)
    // 02/12/2026 soir (Will : « pas 2 mises en forme différentes sur un onglet ») — l'ancien encart « Le gisement » devient une ligne
    if (c.gis) L.push({ id: 'gis', grp: 'produits', nom: 'Couverture du marché', kind: 'pct', val: c.gis.cov, ser: [], sansMois: true,
      sub: 'produits remboursables du marché commandés', def: c.gis.couvert + ' produits sur ' + c.gis.connus + ' du marché remboursable commandés au moins une fois sur la période.' });
    if (c.decl && c.declOk) L.push({ id: 'decl', grp: 'pharmacies', nom: 'Pharmacies en baisse', kind: 'int', unit: 'à relancer', val: c.declN, ser: [], sub: '3 derniers mois face aux 3 d’avant', def: 'Officines dont les achats des trois derniers mois sont nettement sous ceux des trois mois d’avant.', sansMois: true });
    uniOffilog(c, parMois, dAvant).forEach(function (m) { L.push(m); });
    return L;
  }
  // ── Offilog (ancien encart du bas) : ventes, prime, clients sans commande — trois lignes au même modèle, détail précalculé (m.det)
  function uniOffilog(c, parMois, dAvant) {
    var O = V2.offVentes, off = O && O.donnees ? O.donnees() : null, L = [];
    if (c.opso || !off || !off.vm || !off.vm.length || !off.v) return L;
    var of = window.WML_OFFICINES || [], ctx = c.offCtx || {};
    var ym = function (k) { var y = Math.floor(k / 12), m = k % 12 + 1; return y + '-' + (m < 10 ? '0' : '') + m; };
    var tot = function (y) { var t = 0; O.classement(off, of, ctx, y).forEach(function (g) { t += g.ca; }); return t; };
    var ser = c.ks.map(function (k) { return off.vm.indexOf(ym(k)) >= 0 ? tot(ym(k)) : null; });
    var mois = []; for (var k = c.pf.du; k <= c.pf.au; k++) if (off.vm.indexOf(ym(k)) >= 0) mois.push(ym(k));
    var horsPer = !mois.length; if (horsPer) mois = [off.vm[off.vm.length - 1]];
    var par = {}, t = 0;
    mois.forEach(function (y) { O.classement(off, of, ctx, y).forEach(function (g) { g.lignes.forEach(function (l) {
      var x = par[l.id] || (par[l.id] = { nom: l.nom, v: 0, s: l.va ? (O.estHors(l.va) ? 'hors JARVIS' : l.va) : 'sans commercial' }); x.v += l.ca; t += l.ca; }); }); });
    var det = Object.keys(par).map(function (k) { return par[k]; }).filter(function (x) { return x.v > 0; }).sort(function (a, b) { return b.v - a.v; });
    var lab = O.periode(mois);
    L.push({ id: 'off', grp: 'offilog', nom: 'Ventes Offilog', kind: 'eur', val: t, ser: ser, delta: horsPer ? null : dAvant(ser, t),
      sub: 'HT, avoirs déduits' + (horsPer ? ' · ' + lab + ' (dernier mois du fichier)' : ''), def: 'Chiffre d’affaires Offilog des officines du périmètre.',
      det: { titre: 'Les officines, par chiffre d’affaires Offilog · ' + lab, col: 'Chiffre d’affaires', k: { kind: 'eur' }, L: det, part: 'commercial' } });
    var dern = mois[mois.length - 1], pr = O.prime(off, of, ctx, dern);
    if (pr.actif) {
      L.push({ id: 'offpr', grp: 'offilog', nom: 'Prime Offilog', kind: 'eur', val: pr.total, ser: [], sansMois: true,
        sub: O.periode([dern]) + ' · ' + pr.nbPaye + ' client' + (pr.nbPaye > 1 ? 's' : '') + ' à ' + O.eur(pr.seuil) + ' et plus', def: 'Prime du mois : ' + O.eur(pr.montant) + ' par officine à ' + O.eur(pr.seuil) + ' HT et plus.',
        det: { titre: 'Les commerciaux, par prime · ' + O.periode([dern]), col: 'Prime', k: { kind: 'eur' }, part: 'clients', L: pr.groupes.filter(function (g) { return g.genre === 'jarvis'; }).map(function (g) { return { nom: g.va, v: g.prime, s: g.nb + ' client' + (g.nb > 1 ? 's' : '') }; }) } });
    }
    var R = O.aRelancer(off, of, ctx), rl = [];
    R.groupes.forEach(function (g) { g.lignes.forEach(function (f) { rl.push({ nom: f.nom, sub: f.ville || '', v: 1, vt: g.comm || 'sans commercial', s: '' }); }); });
    L.push({ id: 'offrel', grp: 'offilog', nom: 'Clientes Offilog sans achat', kind: 'int', unit: 'à relancer', val: R.total, ser: [], sansMois: true,
      sub: 'notées clientes, aucune vente dans le fichier', def: 'Officines notées clientes Offilog sans aucune ligne de vente sur les mois du fichier.',
      det: { titre: 'Les officines à relancer, par commercial', col: 'Officine', k: { kind: 'int' }, L: rl, part: 'commercial', sansBarre: true } });
    return L;
  }

  // ── Le détail derrière le chiffre : { col: intitulé de la colonne, L: [{ nom, v, txt, s }] } du plus gros au plus petit
  function uniDetail(m, c) {
    if (m.det) return m.det;
    if (m.id === 'gis' && c.gis) {
      var GN = c.gis.noms || {};
      return { titre: 'Ce qui manque à vos officines, en stock Intégral (ordre de grandeur par an, pas une prévision)', col: 'Potentiel par an', k: { kind: 'eur' }, part: 'déjà pris par',
        L: c.gis.L.map(function (g) { return { nom: (GN[g.c] && GN[g.c].nom) || g.c, v: g.potentiel, sub: g.manquantes + ' officine' + (g.manquantes > 1 ? 's' : '') + ' sur ' + c.gis.nOff + ' ne le prennent pas', s: g.dejaPris ? g.dejaPris + ' officine' + (g.dejaPris > 1 ? 's' : '') : 'aucune' }; }) };
    }
    var id = m.id, ph = uniPhById(), par = {}, tot = 0, L = [];
    var parOff = function (val) { c.cur.forEach(function (s) { var v = val(s); if (!v) return; par[s.pharmacyId] = (par[s.pharmacyId] || 0) + v; }); };
    var liste = function (unite) {
      Object.keys(par).forEach(function (k) { tot += par[k]; });
      L = Object.keys(par).filter(function (k) { return par[k] > 0; }).map(function (k) { return { nom: ph[k] ? ph[k].name : pharmaName(k), v: par[k], s: tot ? uniPct(par[k] / tot * 100) : '' }; });
    };
    if (id === 'ca' || id === 'act' || id === 'panier') { parOff(function (s) { return s.mntNetHt || 0; }); liste(); return { titre: 'Les officines, par chiffre d’affaires', col: 'Chiffre d’affaires', k: { kind: 'eur' }, L: L.sort(function (a, b) { return b.v - a.v; }), part: 'part du total' }; }
    if (id === 'mdl') { parOff(function (s) { return mdlOf(s, c.idx); }); liste(); return { titre: 'Les officines, par marge pharmacien', col: 'Marge pharmacien', k: { kind: 'eur' }, L: L.sort(function (a, b) { return b.v - a.v; }), part: 'part du total' }; }
    if (id === 'mg' || m.grp === 'client') {
      var PC = uniParClient(c);
      if (PC) {
        var cle = id === 'mg' ? 'mg' : id;
        Object.keys(PC).forEach(function (k) { var v = PC[k][cle]; if (v != null) { L.push({ nom: ph[k] ? ph[k].name : pharmaName(k), v: v }); if (id === 'mg') tot += v; } });
        if (id === 'mg') L.forEach(function (x) { x.s = tot ? uniPct(x.v / tot * 100) : ''; });
        else if (m.moy != null || m.reseau) { var ref = m.moy != null ? m.moy : m.val; L.forEach(function (x) { var e = paEcart(x.v, ref); x.s = e ? (e.cls === 'eq' ? 'dans la moyenne' : e.txt) : ''; x.cls = e ? e.cls : ''; }); }
        return { titre: 'Les officines, ' + (id === 'mg' ? 'par marge rapportée' : 'de la plus haute à la plus basse'), col: m.nom, k: m, L: L.sort(function (a, b) { return b.v - a.v; }), part: id === 'mg' ? 'part du total' : 'écart à la moyenne' };
      }
      parOff(function (s) { return margeVente(s, c.idx); }); liste();
      return { titre: 'Les officines, par marge rapportée', col: 'Notre marge', k: { kind: 'eur' }, L: L.sort(function (a, b) { return b.v - a.v; }), part: 'part du total' };
    }
    if (id === 'gen') {
      var ft = {}; FAM.forEach(function (f) { ft[f.key] = 0; }); c.cur.forEach(function (s) { var v = s.mntNetHt || 0; ft[familyOf(s, c.idx)] += v; tot += v; });
      L = FAM.map(function (f) { return { nom: f.label === 'NR' ? 'Non remboursés' : f.label, v: ft[f.key], s: tot ? uniPct(ft[f.key] / tot * 100) : '' }; }).filter(function (x) { return x.v > 0; });
      return { titre: 'Le chiffre d’affaires par famille de produits', col: 'Chiffre d’affaires', k: { kind: 'eur' }, L: L.sort(function (a, b) { return b.v - a.v; }), part: 'part du total' };
    }
    if (id === 'prod') {
      var P = buildTopProducts(c.cur, 100000); P.forEach(function (p) { tot += p.ca; });
      L = P.filter(function (p) { return p.ca > 0; }).map(function (p) { return { nom: cap(String(p.label).toLowerCase()), v: p.ca, s: PA_NF.format(Math.round(p.qte)) + ' boîtes' }; });
      return { titre: 'Les produits, par chiffre d’affaires', col: 'Chiffre d’affaires', k: { kind: 'eur' }, L: L, part: 'boîtes' };
    }
    if (id === 'grp') {
      var g = {}; c.cur.forEach(function (s) { var v = s.mntNetHt || 0; if (!v) return; var k = uniGrp(ph[s.pharmacyId]); g[k] = g[k] || { ca: 0, o: {} }; g[k].ca += v; g[k].o[s.pharmacyId] = 1; tot += v; });
      L = Object.keys(g).map(function (k) { var n = Object.keys(g[k].o).length; return { nom: k, v: g[k].ca, s: n + ' officine' + (n > 1 ? 's' : '') }; });
      return { titre: 'Les groupements, par chiffre d’affaires', col: 'Chiffre d’affaires', k: { kind: 'eur' }, L: L.sort(function (a, b) { return b.v - a.v; }), part: 'officines' };
    }
    if (id === 'decl') {
      L = (c.declTout || []).map(function (r) { return { nom: ph[r.id] ? ph[r.id].name : pharmaName(r.id), v: r.drop, s: uniPct(r.pct).replace(/^(\d)/, '−$1').replace('−−', '−'), cls: 'dn', sub: paTxt({ kind: 'eur' }, r.em) + ' → ' + paTxt({ kind: 'eur' }, r.lm) + ' par mois' }; });
      return { titre: 'Les officines, de la plus forte baisse à la plus faible', col: 'Baisse par mois', k: { kind: 'eur' }, L: L, part: 'écart' };
    }
    return null;
  }
  function uniDetailHtml(m, c) {
    var D = uniDetail(m, c); if (!D) return '';
    if (!D.L.length) return '<p class="pa-def">Rien à détailler sur cette période.</p>';
    var max = Math.abs(D.L[0].v) || 1, ouvert = !!UNI.tout[m.id], vis = ouvert ? D.L : D.L.slice(0, 10);
    var lignes = vis.map(function (x, i) {
      var w = Math.max(1.5, Math.abs(x.v) / max * 100).toFixed(1);
      return '<li class="uni-dl"><span class="uni-dr">' + (i + 1) + '</span><span class="uni-dn">' + esc(x.nom) + (x.sub ? '<small>' + esc(x.sub) + '</small>' : '') + (D.sansBarre ? '' : '<i class="uni-db"><i style="width:' + w + '%"></i></i>') + '</span>' +
        '<b class="uni-dv">' + (x.vt != null ? esc(x.vt) : paTxt(D.k, x.v)) + '</b><span class="uni-ds' + (x.cls ? ' ' + x.cls : '') + '">' + esc(x.s || '') + '</span></li>';
    }).join('');
    return '<p class="uni-dt">' + esc(D.titre) + ' <span class="plm-cnt">' + PA_NF.format(D.L.length) + '</span></p>' +
      '<div class="uni-dh"><span>' + esc(D.col) + '</span><span>' + esc(D.part) + '</span></div><ol class="uni-dlist">' + lignes + '</ol>' +
      (D.L.length > 10 ? '<button type="button" class="plm-btn" data-uni-tout="' + m.id + '">' + (ouvert ? 'Revenir aux 10 premiers' : 'Voir les ' + PA_NF.format(D.L.length) + ' lignes') + '</button>' : '');
  }

  // ── Partie 2 : face à la moyenne
  function uniMoyHtml(m, c) {
    var lab = m.moyLab || moyTxt('Moyenne Intégral');
    if (m.moy != null) {
      var e = m.ecart, mot = !e ? '' : e.cls === 'eq' ? 'autant que' : uniPct(Math.abs(e.p)) + ' de ' + (e.p > 0 ? 'plus que' : 'moins que');
      return paDuel(m, c.sujetCourt, m.val, lab, m.moy, PA_ACC) + (e ? '<p class="uni-phr">' + esc(c.sujetCourt) + ' : <b class="' + e.cls + '">' + mot + '</b> la ' + esc(lab) + '.</p>' : '');
    }
    if (m.grp === 'client' && m.reseau) {
      var mien = c.mien && c.mien[m.id] != null ? c.mien[m.id] : null;
      return '<p class="uni-phr">Sur tout le réseau, ce chiffre <b>est</b> la ' + esc(lab.charAt(0).toLowerCase() + lab.slice(1)) + '.' + (mien != null ? '' : ' Choisissez un secteur en haut de l’écran pour le comparer.') + '</p>' +
        (mien != null ? paDuel(m, 'Le mien (' + esc(c.mienNom) + ')', mien, lab, m.val, PA_ACC) : '');
    }
    if (m.id === 'act' && c.fm && c.fm.S && c.fm.M && c.fm.M.nSect != null) {
      var cm = { kind: 'dec', unit: '' };
      return paDuel(cm, 'Clients livrés, ' + c.sujetCourt.toLowerCase(), c.fm.S.n, moyTxt('Secteur moyen Intégral'), c.fm.M.nSect, PA_ACC);
    }
    var vers = { ca: 'caCl', mg: 'mgCl', mdl: null, act: null, panier: 'caCl' }[m.id];
    var why = (m.grp === 'ventes') ? (V2.commFilter || paEquipe() ? 'Ce total dépend de la taille du secteur : il se compare par client.' : 'C’est le réseau entier : il n’a pas de moyenne à laquelle se comparer.') : 'Pas de moyenne pour ce chiffre.';
    return '<p class="uni-phr uni-mut">' + why + (vers && PA_REG[vers] ? ' <button type="button" class="uni-lien" data-uni-va="' + vers + '">Voir « ' + esc(PA_REG[vers].nom) + ' » →</button>' : '') + '</p>';
  }

  // ── La fenêtre (ou le panneau) : même modèle pour toutes les lignes, trois parties dans cet ordre
  function uniFiche(id, c) {
    if (id === 'mol') return pmFeuille(c);
    var m = PA_REG[id]; if (!m) return '';
    var f = paFmt(m, m.val), d = m.delta;
    var lg = '<div class="pa-leg"><span><i style="background:' + PA_ACC + '"></i>' + esc(c.pf.label) + '</span><span><i style="background:' + paMix(PA_ACC, .62) + '"></i>Autres mois</span>' +
      (m.serRef ? '<span><i class="pt"></i>' + esc(m.moyLab || moyTxt('Moyenne Intégral')) + '</span>' : '') + '</div>';
    var p1 = m.sansMois ? '<p class="uni-phr uni-mut">' + esc(m.def) + ' Pas de lecture mois par mois pour cette mesure.</p>' :
      '<div class="pa-chart" data-m="' + m.id + '"><div class="pa-svg"></div><div class="pa-read" data-def="Touchez une barre pour lire son mois"></div></div>' + lg;
    return '<p class="uni-k">' + esc(m.grp === 'client' ? 'Par client' : m.grp === 'produits' ? 'Produits' : m.grp === 'pharmacies' ? 'Pharmacies' : m.grp === 'offilog' ? 'Offilog' : 'Les ventes') + '</p>' +
      '<h2 class="pa-pn" id="pa-sh-t">' + esc(m.nom) + '</h2>' +
      '<div class="uni-tete"><div class="pa-pbig"><span class="pa-n">' + f.n + '</span><span class="pa-u">' + esc(f.u) + '</span></div>' +
      '<div class="uni-rep"><div><small>vs mois d’avant</small>' + uniPill(d) + '</div><div><small>vs moyenne</small>' + uniPill(m.ecart) + '</div></div></div>' +
      '<div class="pa-pper">' + esc(c.pf.label) + ' · ' + esc(m.sub) + '</div>' +
      '<section class="uni-part"><h3 class="uni-h"><span>1</span>Mois par mois</h3>' + p1 + '</section>' +
      '<section class="uni-part"><h3 class="uni-h"><span>2</span>Face à la moyenne</h3>' + uniMoyHtml(m, c) + '</section>' +
      '<section class="uni-part"><h3 class="uni-h"><span>3</span>Le détail derrière le chiffre</h3>' + uniDetailHtml(m, c) +
        // 02/12/2026 (Will, choix cliqué) : la carte « Notre marge » revient ici, par tranche de prix puis par commercial.
        // Sans data-reveal et barres à leur largeur finale : injectée au clic, elle ne passe jamais par l'observateur (sinon transparente, barres vides).
        (id === 'mg' && c.margeCard ? '<div class="uni-mc">' + c.margeCard.replace(/ data-reveal/g, '').replace(/data-w="([\d.]+)" style="width:0;/g, 'data-w="$1" style="width:$1%;') + '</div>' : '') + '</section>';
  }

  // ── Une ligne, la même pour toutes les mesures : nom + ce qu'il compte, 12 mois, le chiffre, vs mois d'avant, vs moyenne
  var UNI_GRP = [['ventes', 'Les ventes'], ['client', 'Par client'], ['produits', 'Produits'], ['pharmacies', 'Pharmacies'], ['offilog', 'Offilog']];
  function uniLigne(m, c, sel) {
    var f = paFmt(m, m.val), tag = 'button';
    var sp = m.ser && m.ser.filter(function (v) { return v != null; }).length > 1 ? paSpark(m, 92, 28) : '';
    return '<' + tag + ' type="button" class="uni-row' + (sel ? ' on' : '') + '" data-m="' + m.id + '"' + (sel ? ' aria-current="true"' : '') + '>' +
      '<span class="uni-t"><b>' + esc(m.nom) + '</b><small>' + esc(m.sub) + '</small></span>' +
      '<span class="uni-s">' + sp + '</span>' +
      '<span class="uni-v"><span class="pa-n">' + f.n + '</span><span class="pa-u">' + esc(f.u) + '</span></span>' +
      '<span class="uni-e">' + uniPill(m.delta, 'mois d’avant') + '</span>' +
      '<span class="uni-e">' + uniPill(m.ecart, 'moyenne') + '</span>' +
      '<span class="pa-chev">' + ICO('chev', 14) + '</span></' + tag + '>';
  }
  function uniLigneMol(c, sel) {
    var R = pmCalc(c);
    if (!R) return '<div class="uni-row" role="status"><span class="uni-t"><b>Molécules</b><small>Chargement du catalogue…</small></span></div>';
    var e = R.moy ? paEcart(R.n, R.moy.mols) : null;
    return '<button type="button" class="uni-row' + (sel ? ' on' : '') + '" data-m="mol"><span class="uni-t"><b>Molécules vendues</b><small>dont ' + pmFr(R.nCh) + ' chères (468 € et plus)</small></span><span class="uni-s"></span>' +
      '<span class="uni-v"><span class="pa-n">' + pmFr(R.n) + '</span><span class="pa-u">molécules</span></span><span class="uni-e">' + uniPill(null, 'mois d’avant') + '</span><span class="uni-e">' + uniPill(e, 'moyenne') + '</span><span class="pa-chev">' + ICO('chev', 14) + '</span></button>';
  }
  function uniListe(c, selId) {
    var g = {}; UNI_GRP.forEach(function (x) { g[x[0]] = []; });
    c.mes.L.concat(c.plus).forEach(function (m) { (g[m.grp] || (g[m.grp] = [])).push(m); });
    var tete = '<div class="uni-head" aria-hidden="true"><span>Mesure · ' + esc(cl1Lib(c.pf)) + '</span><span class="uni-s">' + (c.ks.length) + ' derniers mois</span><span class="uni-v">Chiffre</span><span class="uni-e">vs mois d’avant</span><span class="uni-e">vs moyenne</span><span></span></div>';
    return UNI_GRP.map(function (x, gi) {
      var rows = g[x[0]].map(function (m) { return uniLigne(m, c, m.id === selId); }).join('') + (x[0] === 'produits' ? uniLigneMol(c, selId === 'mol') : '') +
        // 02/12/2026 : fichier trop court pour comparer → on le dit, comme l'ancienne carte (la ligne ne disparaît pas en silence)
        (x[0] === 'pharmacies' && !c.declOk ? '<div class="uni-row" role="status"><span class="uni-t"><b>Pharmacies en baisse</b><small>Pas de comparaison possible : il faut au moins ' + c.declMin + ' mois de ventes dans le fichier.</small></span></div>' : '');
      if (!rows) return '';
      return '<div class="uni-grp"><h3 class="pa-gh">' + x[1] + (x[0] === 'client' ? (c.mes.S ? moyTxt(' · face à la Moyenne Intégral') : moyTxt(' · c’est la Moyenne Intégral du réseau')) : '') + '</h3><div class="uni-list">' + (PA_VAR !== 'v3' || gi === 0 ? tete : tete) + rows + '</div></div>';
    }).join('');
  }
  function uniStyles() {
    if (document.getElementById('uni-css')) return;
    var s = document.createElement('style'); s.id = 'uni-css';
    s.textContent =
      '.pa-uni .pa-spark path,.pa-uni .pa-spark circle{stroke:' + PA_ACC + '}.pa-uni .pa-spark circle{fill:' + PA_ACC + '}' +
      '.uni-grp{margin-top:26px}.uni-list{border-radius:22px;background:#fff;border:1px solid var(--pa-line);box-shadow:0 1px 2px rgba(16,19,28,.05),0 10px 26px rgba(0,50,160,.06);overflow:hidden}' +
      '.uni-row,.uni-head{display:grid;grid-template-columns:minmax(0,1fr) 104px 150px 132px 132px 16px;align-items:center;gap:6px 14px;width:100%;padding:12px 18px;border:0;border-top:1px solid var(--pa-line);background:#fff;text-align:left;color:var(--pa-ink);font:inherit}' +
      '.uni-row{min-height:66px;cursor:pointer;transition:background .18s}.uni-row:hover{background:#F4F7FD}.uni-row.on{background:#EAF1FF;box-shadow:inset 3px 0 0 ' + PA_ACC + '}' +
      '.uni-row:focus-visible{outline:3px solid rgba(0,80,230,.45);outline-offset:-3px}' +
      '.uni-head{border-top:0;padding-top:10px;padding-bottom:10px;background:#F7F9FC;font-size:12.5px;font-weight:600;color:var(--pa-mut);min-height:0}.uni-head .uni-v,.uni-head .uni-e{text-align:right}' +
      '.uni-t{display:flex;flex-direction:column;gap:2px;min-width:0}.uni-t b{font-size:16px;font-weight:700}.uni-t small{font-size:13.5px;color:var(--pa-mut);font-weight:500;line-height:1.25}' +
      '.uni-s svg{display:block}.uni-v{text-align:right;white-space:nowrap}.uni-v .pa-n{font-size:22px}.uni-v .pa-u{font-size:14px}' +
      '.uni-e{text-align:right;display:flex;flex-direction:column;align-items:flex-end;gap:2px}.uni-pm{display:none;font-size:12px;color:var(--pa-mut);font-weight:600}.uni-pv{color:#A3AABA;font-weight:700;padding:4px 10px}' +
      '.uni-k{margin:0 0 2px;font-size:13px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:' + PA_ACC + '}' +
      '.uni-tete{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:12px 24px;margin-top:4px}.uni-rep{display:flex;gap:18px}.uni-rep>div{display:flex;flex-direction:column;align-items:flex-start;gap:4px}.uni-rep small{font-size:12.5px;color:var(--pa-mut);font-weight:600}' +
      '.uni-part{margin-top:22px;padding-top:18px;border-top:1px solid var(--pa-line)}.uni-h{display:flex;align-items:center;gap:10px;margin:0 0 12px;font-size:17px;font-weight:700;color:var(--pa-ink)}' +
      '.uni-h span{display:inline-grid;place-items:center;width:24px;height:24px;border-radius:50%;background:#EAF1FF;color:' + PA_ACC + ';font-size:13px}' +
      '.uni-phr{margin:10px 0 0;font-size:15.5px;line-height:1.45;color:var(--pa-ink)}.uni-phr b.up{color:var(--pa-up)}.uni-phr b.dn{color:var(--pa-dn)}.uni-mut{color:var(--pa-mut)}' +
      '.uni-lien{border:0;background:none;padding:0;font:inherit;font-weight:700;color:' + PA_ACC + ';cursor:pointer}' +
      '.uni-dt{margin:0 0 8px;font-size:15px;font-weight:700}.uni-dh{display:grid;grid-template-columns:minmax(0,1fr) 110px 96px;gap:10px;padding:0 0 6px 34px;font-size:12px;font-weight:600;color:var(--pa-mut);text-align:right}.uni-dh span:first-child{grid-column:2}' +
      '.uni-dlist{list-style:none;margin:0;padding:0}.uni-dl{display:grid;grid-template-columns:24px minmax(0,1fr) 110px 96px;gap:10px;align-items:center;padding:9px 0;border-top:1px solid var(--pa-line)}' +
      '.uni-dr{font-size:13px;color:var(--pa-mut);font-weight:600;text-align:right}.uni-dn{min-width:0;font-size:15px;font-weight:600;overflow:hidden;text-overflow:ellipsis}.uni-dn small{display:block;font-size:12.5px;color:var(--pa-mut);font-weight:500}' +
      '.uni-db{display:block;height:4px;margin-top:5px;border-radius:4px;background:#EEF1F6}.uni-db i{display:block;height:100%;border-radius:4px;background:' + PA_ACC + '}' +
      '.uni-dv{text-align:right;font-size:15px;white-space:nowrap}.uni-ds{text-align:right;font-size:13px;color:var(--pa-mut);font-weight:600;white-space:nowrap}.uni-ds.up{color:var(--pa-up)}.uni-ds.dn{color:var(--pa-dn)}' +
      '.pa-uni .pa-chart{margin-top:4px}.pa-uni .pa-read{min-height:22px;margin:6px 0 0!important;padding:0!important;background:none!important;border:0!important;box-shadow:none!important;font-size:14px;color:var(--pa-mut)}.pa-uni .pa-read:empty::before{content:"Touchez une barre pour lire son mois"}' +
      '.uni-plus{margin-top:30px}.uni-mc{margin-top:22px}.uni-mc .v2-card{margin:0;padding:0;border:0;background:none;box-shadow:none}.uni-mc .v2-card-head{padding-left:0;padding-right:0}.uni-mc .pilo-marge-body{grid-template-columns:1fr;gap:18px;padding:4px 0 0}' +
      // v2 « Le tableau » : lignes serrées, une seule carte, panneau latéral
      '.pa-uni-v2 .uni-grp{margin-top:0}.pa-uni-v2 .uni-grp .pa-gh{margin:0;padding:14px 18px 6px;background:#fff;font-size:13px;letter-spacing:.04em;text-transform:uppercase;color:var(--pa-mut)}' +
      '.pa-uni-v2 .uni-tab{margin-top:22px;border-radius:22px;background:#fff;border:1px solid var(--pa-line);box-shadow:0 1px 2px rgba(16,19,28,.05),0 10px 26px rgba(0,50,160,.06);overflow:hidden}' +
      '.pa-uni-v2 .uni-list{border:0;border-radius:0;box-shadow:none}.pa-uni-v2 .uni-grp+.uni-grp{border-top:6px solid #F2F4F8}' +
      '.pa-uni-v2 .uni-row{min-height:50px;padding:8px 18px}.pa-uni-v2 .uni-t small{display:none}.pa-uni-v2 .uni-v .pa-n{font-size:18px}.pa-uni-v2 .uni-head{display:none}.pa-uni-v2 .uni-grp:first-child .uni-head{display:grid}' +
      '@media(min-width:900px){#pa-hote.pa-uni-v2 .pa-sheet{align-items:stretch;justify-content:flex-end}#pa-hote.pa-uni-v2 .pa-card{max-width:560px;max-height:none;height:100%;border-radius:0;animation-name:uni-side}}' +
      '@keyframes uni-side{from{transform:translateX(40px);opacity:0}to{transform:none;opacity:1}}' +
      // v3 « Liste + panneau fixe » : la liste à gauche, la fiche de la ligne choisie à droite, toujours visible
      '.uni-duo{display:block}.uni-pan{display:none}' +
      '@media(min-width:1100px){.pa-uni-v3 .uni-duo{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1.05fr);gap:22px;align-items:start}' +
      '.pa-uni-v3 .uni-row,.pa-uni-v3 .uni-head{grid-template-columns:minmax(0,1fr) 128px 92px 92px 12px;padding:10px 14px}.pa-uni-v3 .uni-s{display:none}.pa-uni-v3 .uni-t small{display:none}.pa-uni-v3 .uni-v .pa-n{font-size:19px}' +
      '.pa-uni-v3 .uni-pan{display:block;position:sticky;top:14px;margin-top:26px;max-height:calc(100vh - 28px);overflow:auto;border-radius:22px;background:#fff;border:1px solid var(--pa-line);box-shadow:0 1px 2px rgba(16,19,28,.05),0 14px 34px rgba(0,50,160,.09);padding:24px 24px 28px}}' +
      '@media(max-width:700px){.uni-row{grid-template-columns:minmax(0,1fr) auto 14px;grid-template-areas:"t v c" "a b c";gap:6px 10px;padding:12px 14px}.uni-head{display:none!important}.uni-t{grid-area:t}.uni-v{grid-area:v}.uni-s{display:none}' +
      '.uni-row .uni-e:nth-of-type(4){grid-area:a;align-items:flex-start;flex-direction:row;gap:6px}.uni-row .uni-e:nth-of-type(5){grid-area:b;flex-direction:row-reverse;gap:6px}.uni-pm{display:inline;align-self:center}.uni-row .pa-chev{grid-area:c}.uni-v .pa-n{font-size:20px}' +
      '.uni-dl{grid-template-columns:20px minmax(0,1fr) auto}.uni-ds{grid-column:2/4;text-align:left;margin-top:-4px}.uni-dh{display:none}.uni-rep{gap:12px}}';
    document.head.appendChild(s);
  }

  // ── Construction de l’écran
  function paBuild(c) {
    PA_REG = {};
    c.pf = Object.assign({}, c.pf, { label: paLab(c.pf) });
    c.mes = paMesures(c); c.fm = { S: c.mes.S, M: c.mes.M };
    // 11/11/2026 — Façon 1 : « le mien » = le secteur de la personne connectée (jamais celui d'un collègue), mêmes mois, même calcul que psSecteur
    var mienNom = V2.user && V2.user.commercial && !V2.user.equipe ? String(V2.user.commercial) : '';   // 20/11/2026 : un responsable d'établissement n'a pas de secteur à lui
    if (!V2.commFilter && mienNom && c.mes.M && c.mes.fen && c.mes.fen.length && window.MARGE_CLIENTS) {
      var Sm = psSecteur(window.MARGE_CLIENTS, mienNom, c.mes.fen);
      if (Sm) { c.mien = { caCl: Sm.caCl, mgCl: Sm.mgCl, jm: Sm.jm, parJour: Sm.parJour, renta: Sm.renta }; c.mienNom = mienNom.split(' ')[0]; }
    }
    var nomC = V2.commFilter ? String(V2.commFilter) : '', moi = nomC && V2.user && V2.user.commercial && String(V2.user.commercial) === nomC;
    c.sujetCourt = !nomC ? (paEquipe() ? 'Équipe ' + esc(paEquipe()) : 'Réseau') : moi ? 'Votre secteur' : esc(nomC.split(' ')[0]);
    c.ks = c.mes.ks;
    if (PA_VAR) {
      c.plus = uniMesuresPlus(c); c.plus.forEach(function (m) { PA_REG[m.id] = m; });
      c.mes.L.concat(c.plus).forEach(function (m) {
        m.col = PA_ACC; m.txt = 'var(--pa-ink)';
        if (m.grp === 'client' && !m.delta && c.pf.au === c.pf.du && c.pf.prevComplet !== false) { var j = c.ks.indexOf(c.pf.du - 1); if (j >= 0 && m.ser[j] > 0) m.delta = paEcart(m.val, m.ser[j]); }
      });
      if (PA_REG.act && c.fm && c.fm.S && c.fm.M && c.fm.M.nSect != null) PA_REG.act.ecartNote = paEcart(c.fm.S.n, c.fm.M.nSect);
      uniStyles();
    }
    if (!PA_REG[PA_SEL]) PA_SEL = 'ca';
    var pf = c.pf, seg = function (mode, lbl) { return '<button type="button" class="pa-segb' + (PERIOD === mode ? ' on' : '') + '" data-p="' + mode + '" aria-pressed="' + (PERIOD === mode) + '">' + lbl + '</button>'; };
    var menu = '';
    if (!c.opso) {
      var eqM = V2.user && V2.user.equipe ? String(V2.user.equipe) : '';
      if (c.myComm && !c.voitTous && eqM) {
        // 20/11/2026 — responsable d'établissement : son équipe entière, puis chacun de ses commerciaux ; aucun « Mon secteur »
        menu = '<select class="pa-comm" aria-label="Secteur regardé"><option value=""' + (!V2.commFilter ? ' selected' : '') + '>Équipe ' + esc(eqM) + '</option>' +
          c.voitAussi.map(function (x) { return '<option value="' + esc(x) + '"' + (V2.commFilter === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
      } else if (c.myComm && !c.voitTous) {
        if (c.voitAussi.length) menu = '<select class="pa-comm" aria-label="Secteur regardé"><option value="' + esc(c.myComm) + '"' + (V2.commFilter === c.myComm ? ' selected' : '') + '>Mon secteur</option>' +
          c.voitAussi.map(function (x) { return '<option value="' + esc(x) + '"' + (V2.commFilter === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
      } else if (c.comms.length > 1) {
        menu = '<select class="pa-comm" aria-label="Secteur regardé"><option value="">Tous les secteurs</option>' + c.comms.map(function (x) { return '<option value="' + esc(x) + '"' + ((V2.commFilter || '') === x ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('') + '</select>';
      }
    }
    var PMx = window.MARGE_CLIENTS && window.MARGE_CLIENTS.pilotageMoy, note = '';
    var t = (PMx && c.mes.fen && c.mes.fen.length) ? psCouvT(PMx, c.mes.fen) : '';
    if (!t && c.anc && c.anc.ecartes && c.anc.ecartes.length) t = phraseEcart(c.anc);   // 11/11/2026 — Façon 1 : dit une fois, ici (plus dans le détail)
    if (t) note = '<p class="pa-note" role="note">' + esc(t) + '</p>';
    // 21/11/2026 soir (Will, choix cliqué) : le bandeau commun des écrans (.aube-tete, scène de v2-aube.js), titre et phrase à gauche, période et secteur à droite, comme les chiffres du Catalogue produits.
    // .v2-page-title « Pilotage » = marqueur de la CI (.github/scripts/parcours-connecte.mjs) : garder la classe et le texte.
    var tete = '<header class="pa-top aube-tete"><div class="pa-bar"><div><h1 class="pa-title v2-page-title">Pilotage</h1><p class="v2-page-sub">Votre chiffre d\'affaires, votre marge pharmacien et vos familles produits.</p></div><div class="pa-ctl">' + menu +
      '<span class="v2-past-l">Période :</span><div class="pa-seg" role="group" aria-label="Période">' + seg('current', 'Mois') + seg('3m', '3 mois') + seg('year', 'Année') + seg('custom', 'Au choix') + '</div></div></div>' + (c.perPick ? c.perPick.replace('pilo-perpick', 'pilo-perpick pa-perpick') : '') + '</header>';
    var corps;
    var ca = PA_REG.ca, f0 = paFmt(ca, ca.val);
    var hero = '<section class="pa-hero pa-rise" style="--i:1"><div class="pa-hl">' + esc(ca.nom) + ' · ' + esc(pf.label) + '</div><div class="pa-hbig"><span class="pa-n">' + f0.n + '</span><span class="pa-u">' + esc(f0.u) + '</span></div>' +
      '<div class="pa-hr">' + (ca.delta ? paPill(ca.delta, paQue(paAvant(pf))) : '') + (PA_REG.caCl ? moyTxt('<span class="pa-hm">Moyenne Intégral : <b>') + paTxt(PA_REG.caCl, PA_REG.caCl.moy != null ? PA_REG.caCl.moy : PA_REG.caCl.val) + '</b> par client et par mois</span>' : '') + '</div>' +
      (PFM === 'liste' && t ? '<p class="pa-note cl1-note" role="note">' + esc(t) + '</p>' : '') + '</section>';   // 11/11/2026 — Façon 1 : le mois incomplet dit à côté du chiffre qu'il touche
    if (PA_VAR) {
      var lst = uniListe(c, PA_VAR === 'v3' ? PA_SEL : null);
      corps = (t ? '<p class="pa-note" role="note">' + esc(t) + '</p>' : '') +
        (PA_VAR === 'v2' ? '<div class="uni-tab" id="pa-liste">' + lst + '</div>' :
         PA_VAR === 'v3' ? '<div class="uni-duo"><div id="pa-liste">' + lst + '</div><section class="uni-pan pa-uni" id="pa-panneau" aria-live="polite">' + uniFiche(PA_SEL, c) + '</section></div>' :
         '<div id="pa-liste">' + lst + '</div>');
    } else if (PFM === 'resume') {
      var faits = paFaits(c).map(function (x, i) {
        return '<li class="pa-fait pa-rise" style="--i:' + (i + 3) + '"><p>' + x.t + '</p>' + x.bars + '</li>';
      }).join('');
      var cartes = c.mes.L.map(function (m, i) {
        var f = paFmt(m, m.val), e = m.ecart || m.delta;
        return '<button type="button" class="pa-carte pa-rise" style="--i:' + (i + 4) + '" data-m="' + m.id + '"><span class="pa-cl" style="color:' + m.txt + '">' + esc(m.nom) + '</span>' +
          '<span class="pa-cbig"><span class="pa-n">' + f.n + '</span><span class="pa-u">' + esc(f.u) + '</span></span><span class="pa-cp">' + esc(pf.label) + ' · ' + esc(m.sub) + '</span>' +
          '<span class="pa-cs">' + paSpark(m, 150, 36) + '</span>' + (e ? '<span class="pa-ce">' + paPill(e, m.ecart ? moyTxt('Moyenne Intégral') : '') + '</span>' : (m.reseau ? moyTxt('<span class="pa-ce"><span class="pa-pill eq">Moyenne Intégral</span></span>') : '')) + '</button>';
      }).join('');
      corps = '<p class="pa-synth pa-rise" style="--i:1">' + paSynth(c) + '</p>' + note +
        '<h2 class="pa-h2 pa-rise" style="--i:2">Ce qu’il faut retenir</h2><ul class="pa-faits">' + faits + '</ul>' +
        '<h2 class="pa-h2">Toutes les mesures</h2><div class="pa-cartes">' + cartes + '</div>';
    } else if (PFM === 'mesure') {
      var sel = PA_REG[PA_SEL];
      corps = '<p class="pa-synth pa-synth-s pa-rise" style="--i:1">' + paSynth(c) + '</p>' + note +
        '<section class="pa-grand pa-rise" style="--i:2" id="pa-panneau">' + paPanneau(sel, c, true) + '</section>' +
        '<h2 class="pa-h2">Les autres mesures</h2><div id="pa-liste">' + paGroupes(c, false, PA_SEL) + '</div>';
    } else {
      corps = hero + (paSynthCl() ? '<p class="pa-synth pa-synth-s pa-rise" style="--i:2">' + paSynthCl() + '</p>' : '') + '<div id="pa-liste">' + paGroupes(c, true, null) + '</div>';
    }
    var feuille = '<div class="pa-sheet" id="pa-sheet" hidden><div class="pa-scrim" data-close="1"></div><div class="pa-card" role="dialog" aria-modal="true" aria-labelledby="pa-sh-t"><button type="button" class="pa-x" data-close="1" aria-label="Fermer">' + '<svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 3l10 10M13 3L3 13" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button><div id="pa-sh-b"></div></div></div>';
    return {
      html: '<div class="pa-root pa-' + PFM + (PA_VAR ? ' pa-uni pa-uni-' + PA_VAR : '') + '">' + tete + corps + feuille + '</div>',
      lier: function (root) {
        var haut = root.querySelector('.pa-root'); if (!haut) return; // page sans DOM réel (tests) : rien à brancher
        Array.prototype.forEach.call(haut.querySelectorAll('.pa-segb'), function (b) {
          b.onclick = function () { PERIOD = b.dataset.p; if (PERIOD === 'custom' && PER_DU == null && pf) { PER_DU = pf.du; PER_AU = pf.au; } V2.render(); };
        });
        var sm = haut.querySelector('.pa-comm'); if (sm) sm.onchange = function () { V2.commFilter = sm.value || ''; CELL = { t: null }; V2.render(); };
        Array.prototype.forEach.call(haut.querySelectorAll('.pilo-persel'), function (s) {
          s.onchange = function () { if (s.dataset.b === 'du') PER_DU = +s.value; else PER_AU = +s.value; V2.render(); };
        });
        // 02/12/2026 — la feuille vit sous <body>, pas dans la page : #v2-root garde la transformation de son entrée (mo-view-in,
        // animation « both »), et un position:fixed placé dedans se cale sur la PAGE au lieu de l'écran. Mesuré sous WebKit :
        // à 390 px, page descendue de 426 px, la carte s'ouvrait à 750 px du haut d'un écran de 844 (même parade que v2-comptoir.js).
        var vieil = document.getElementById('pa-hote'); if (vieil && vieil.parentNode) vieil.parentNode.removeChild(vieil);
        var hote = document.createElement('div'); hote.id = 'pa-hote'; hote.className = 'pa-root pa-' + PFM + (PA_VAR ? ' pa-uni pa-uni-' + PA_VAR : ''); hote.style.padding = '0'; hote._haut = haut;
        var sheet = haut.querySelector('#pa-sheet'), retour = null;
        hote.appendChild(sheet); document.body.appendChild(hote);
        if (!paHoteVeille) {
          paHoteVeille = true;
          window.addEventListener('hashchange', function () {
            setTimeout(function () {
              var h = document.getElementById('pa-hote');
              if (h && !(h._haut && document.body.contains(h._haut))) { h.parentNode.removeChild(h); document.documentElement.classList.remove('pa-noscroll'); }
            }, 0);
          });
        }
        var dessine = function () { Array.prototype.forEach.call(haut.querySelectorAll('.pa-chart'), function (h) { h._ctx = c; paChart(h); }); Array.prototype.forEach.call(hote.querySelectorAll('.pa-chart'), function (h) { h._ctx = c; paChart(h); }); };
        var ouvre = function (id, depuis) {
          retour = depuis; sheet.hidden = false; sheet.classList.add('on');
          sheet.querySelector('#pa-sh-b').innerHTML = PA_VAR ? uniFiche(id, c) : id === 'mol' ? pmFeuille(c) : paPanneau(PA_REG[id], c, true);
          document.documentElement.classList.add('pa-noscroll'); dessine();
          var x = sheet.querySelector('.pa-x'); if (x) x.focus();
        };
        var ferme = function () { sheet.hidden = true; sheet.classList.remove('on'); document.documentElement.classList.remove('pa-noscroll'); if (retour && retour.focus) retour.focus(); };
        Array.prototype.forEach.call(sheet.querySelectorAll('[data-close]'), function (x) { x.onclick = ferme; });
        sheet.addEventListener('keydown', function (e) { if (e.key === 'Escape') ferme(); });
        var uniVa = function (e) {
          var b = e.target && e.target.closest ? e.target.closest('[data-uni-tout],[data-uni-va]') : null; if (!b) return;
          var cible = b.closest('#pa-sh-b') || b.closest('#pa-panneau'); if (!cible) return;
          var id = b.getAttribute('data-uni-tout');
          if (id) UNI.tout[id] = !UNI.tout[id]; else { id = b.getAttribute('data-uni-va'); if (cible.id === 'pa-panneau') { PA_SEL = id; haut.querySelector('#pa-liste').innerHTML = uniListe(c, PA_SEL); lieUni(); } }
          cible.innerHTML = uniFiche(id, c); dessine(); if (cible.id === 'pa-sh-b') cible.parentNode.scrollTop = 0;
        };
        var lieUni = function () {
          Array.prototype.forEach.call(haut.querySelectorAll('.uni-row[data-m]'), function (r) {
            r.onclick = function () {
              if (PA_VAR === 'v3' && window.matchMedia('(min-width:1100px)').matches) {
                PA_SEL = r.dataset.m; var p = haut.querySelector('#pa-panneau'); p.innerHTML = uniFiche(PA_SEL, c); p.scrollTop = 0;
                Array.prototype.forEach.call(haut.querySelectorAll('.uni-row'), function (x) { x.classList.toggle('on', x === r); });
                dessine(); var top = p.getBoundingClientRect().top; if (top < 0 || top > window.innerHeight * .6) p.scrollIntoView({ block: 'start' });
              } else ouvre(r.dataset.m, r);
            };
          });
        };
        if (PA_VAR) { lieUni(); haut.addEventListener('click', uniVa); hote.addEventListener('click', uniVa); }
        else if (PFM === 'mesure') {
          var maj = function () {
            PA_REG[PA_SEL] && (haut.querySelector('#pa-panneau').innerHTML = paPanneau(PA_REG[PA_SEL], c, true));
            haut.querySelector('#pa-liste').innerHTML = paGroupes(c, false, PA_SEL); lieLignes(); dessine();
          };
          var lieLignes = function () { Array.prototype.forEach.call(haut.querySelectorAll('.pa-row'), function (r) { r.onclick = function () { PA_SEL = r.dataset.m; maj(); var p = haut.querySelector('#pa-panneau'); if (p && p.getBoundingClientRect().top < 0) p.scrollIntoView({ block: 'start' }); }; }); };
          lieLignes();
        } else {
          var lie = function (sel) { Array.prototype.forEach.call(haut.querySelectorAll(sel), function (r) { r.onclick = function () { ouvre(r.dataset.m, r); }; }); };
          lie('.pa-row'); lie('.pa-carte');
        }
        pmLier(haut, c); pmLier(hote, c);
        dessine();
        var rz = null; window.addEventListener('resize', function () { clearTimeout(rz); rz = setTimeout(function () { if (document.body.contains(haut)) dessine(); }, 120); });
      }
    };
  }

  V2.pages.pilotage = {
    render: function (root) {
      // ── Confidentialité inter-commerciaux (Pilotage uniquement) ──
      // Un utilisateur relié à un commercial ne voit que SON périmètre ou le global national,
      // jamais le tableau de bord d'un collègue. Super-admin (commercial vide) = accès total.
      // `voit_tous_commerciaux` (profil Supabase) lève la restriction pour la direction, sans
      // vider son `commercial` — qui reste son repère dans les campagnes et le planning RDV.
      var myComm = (V2.user && V2.user.commercial) ? String(V2.user.commercial) : '';
      var voitTous = !!(V2.user && V2.user.voitTous);
      // 11/09/2026 — collègues explicitement ouverts sur le profil (« Guillaume+Nicolas »)
      var voitAussi = (V2.user && V2.user.voitAussi) || [];
      var mesComms = myComm ? [myComm].concat(voitAussi) : [];
      var equipe = (V2.user && V2.user.equipe) ? String(V2.user.equipe) : '';
      if (myComm && !voitTous && equipe) {
        // 20/11/2026 — responsable d'établissement : atterrit sur l'équipe entière ('' = les commerciaux ouverts,
        // additionnés : V2.commSales), ou l'un d'eux ; jamais un « Mon secteur » vide, jamais le réseau.
        if (V2.commFilter && voitAussi.indexOf(V2.commFilter) < 0) V2.commFilter = '';
      } else if (myComm && !voitTous) {
        if (!V2._piloScopedInit) { V2.commFilter = myComm; V2._piloScopedInit = true; }   // atterrit sur « Moi »
        // 25/09/2026 — plus de « Global » non plus : dans l'espace Escale (4 commerciaux), le total
        // revenait à montrer le CA des collègues (Will, sur le compte de Philippe : « il a accès à des
        // stats de Tiffany »). Un restreint ne voit que « Moi » et les collègues ouverts sur son profil.
        if (mesComms.indexOf(V2.commFilter) < 0) V2.commFilter = myComm;  // jamais un collègue non ouvert, jamais le global
      }
      var sales = V2.commSales ? V2.commSales() : (V2.sales || []);
      var top = V2.topbar({ back: true, backTo: 'home', backLabel: 'Accueil' });
      injectStyles();

      var opso = isOpso();

      // ── Empty state ──
      if (!sales.length) {
        root.innerHTML = top +
          '<div class="v2-wrap pa-wrap">' +   // 21/11/2026 soir : même colonne (1 180 px à 1 280) et même haut que la vraie page
            '<div class="v2-page-title">Pilotage</div>' +
            '<div class="v2-page-sub">' + (opso ? 'Tableau de bord groupement ' + esc(grpNom()) + '.' : 'Votre chiffre d\'affaires, votre marge pharmacien et vos familles produits.') + '</div>' +
            '<div class="v2-card"><div class="v2-empty">' +
              '<div class="v2-empty-ico">' + ICO('pilo', 64, 1.4) + '</div>' +
              '<div class="v2-empty-t">Vos ventes ne sont pas encore disponibles</div>' +
              '<div class="v2-empty-d">Vos données de ventes ne sont pas encore chargées sur votre périmètre. Contactez votre administrateur pour les activer.</div>' +
            '</div></div>' +
          '</div>';
        return;
      }

      var idx = productIndex();
      // Index officines : sert au groupement ET au découpage par département.
      var phById = {}; (V2.pharmacies || []).forEach(function (p) { phById[p.id] = p; });
      var anc = ancreComplete(sales);
      // Période choisie à la main : bornée aux mois du périmètre regardé (un
      // changement de commercial ne doit pas laisser une période hors fichier).
      if (PERIOD === 'custom' && PER_DU != null) {
        var amC = availableMonths(sales);
        if (amC.length) {
          var k0 = mkey(amC[0].year, amC[0].month), k1 = mkey(amC[amC.length - 1].year, amC[amC.length - 1].month);
          PER_DU = Math.min(Math.max(PER_DU, k0), k1); PER_AU = Math.min(Math.max(PER_AU, k0), k1);
        }
      }
      var pf = periodFilter(sales, PERIOD, anc);
      var inP = pf ? pf.inPeriod : function () { return true; };
      var inPrev = pf ? pf.inPrev : function () { return false; };

      var cur = sales.filter(inP);
      var prev = sales.filter(inPrev);

      // ── Le RÉSEAU sur la MÊME période, pour se situer ────────────────
      // « Réseau » = les huit secteurs réunis. C'est la seule base qui partage
      // les tranches de prix et l'abandon de marge Intégral. Le marché FRANCE,
      // lui, a son propre bloc plus bas et vient de Medic'AM : les deux ne se
      // mélangent jamais dans un même chiffre.
      // ── Le repère réseau ────────────────────────────────────────────
      // Rien à comparer quand on regarde déjà le réseau entier.
      //
      // ⚠️ ET LE REPÈRE NE SE PREND PAS SUR LA PÉRIODE AFFICHÉE. Les fichiers
      // de ventes s'arrêtent à des mois différents selon le commercial : sur le
      // dernier mois, deux secteurs seulement ont des lignes. Un « repère
      // réseau » calculé là-dessus, ce serait se comparer à soi-même en
      // l'appelant le réseau.
      // On prend donc TOUS les mois où le réseau est au complet. C'est une répartition,
      // pas un niveau : elle bouge peu d'un mois sur l'autre, et une base de
      // cinq mois est plus solide qu'un mois isolé. L'écran DIT sur quoi elle
      // porte, sinon « le réseau » ne veut rien dire.
      var ancRes = ancreComplete(V2.sales || []);
      var sectTotal = (V2.commercials ? V2.commercials().length : 0);
      var reseauComplet = null, repereLabel = '';
      if (sectTotal > 1 && ancRes) {
        // 11/09/2026 — perf : ce sous-tableau (plusieurs centaines de milliers
        // d'objets) se refaisait à chaque rendu ; mémorisé sur V2.sales (ancRes en dépend).
        var rcm = V2._reseauCompletMemo;
        if (rcm && rcm.ref === V2.sales && rcm.anc === ancRes) reseauComplet = rcm.val;
        else {
          reseauComplet = (V2.sales || []).filter(function (s) { return ancRes.dispo[mkey(s.year, s.month)]; });
          V2._reseauCompletMemo = { ref: V2.sales, anc: ancRes, val: reseauComplet };
        }
        var bornes = Object.keys(ancRes.dispo).map(Number).sort(function (a, b) { return a - b; });
        repereLabel = 'les ' + ancRes.maxSect + ' secteurs réunis, ' +
          (bornes.length > 1 ? 'de ' + nomMois(bornes[0]) + ' à ' + nomMois(bornes[bornes.length - 1])
                             : 'sur ' + nomMois(bornes[0]));
      }
      // 15/09/2026 — le repère réseau SUIT la période choisie, restreint aux mois
      // où le réseau est au complet. Si la période n'en a aucun, il reste sur
      // tous les mois complets, et le libellé le dit.
      var reseauPer = reseauComplet, reseauPerOk = false;
      if (reseauComplet && pf) {
        var perKey = PERIOD + ':' + pf.du + '-' + pf.au, rpm = V2._reseauPerMemo;
        var rp = (rpm && rpm.ref === reseauComplet && rpm.key === perKey) ? rpm.val : reseauComplet.filter(pf.inPeriod);
        V2._reseauPerMemo = { ref: reseauComplet, key: perKey, val: rp };
        if (rp.length) {
          reseauPer = rp; reseauPerOk = true;
          repereLabel = 'les ' + ancRes.maxSect + ' secteurs réunis, sur la même période (' + pf.label + ')';
        }
      }
      var reseauCur = V2.commFilter ? reseauPer : null;
      var compare = !!(reseauCur && reseauCur.length);
      if (!compare) reseauCur = null;

      // ── KPI 1 : CA net HT ──
      var caCur = V2.sumCA(cur), caPrev = V2.sumCA(prev);

      // ── KPI 2 : Marge pharmacien générée (remboursables) ──
      var mdlCur = 0;
      cur.forEach(function (s) { mdlCur += mdlOf(s, idx); });
      var mdlPct = caCur > 0 ? (mdlCur / caCur * 100) : 0;

      // ── KPI 3 : Pharmacies actives (CA > 0) ──
      var caByPh = {};
      cur.forEach(function (s) { caByPh[s.pharmacyId] = (caByPh[s.pharmacyId] || 0) + (s.mntNetHt || 0); });
      var activePh = Object.keys(caByPh).filter(function (id) { return caByPh[id] > 0; });
      var nbActive = activePh.length;

      // ── KPI 4 : Panier moyen ──
      var panier = nbActive ? caCur / nbActive : 0;

      // Séries pour les mini-tendances (12 derniers mois)
      var caSeries = monthlyCaSeries(sales, 12);
      // 12/11/2026 — Façon 1 (lot A) : dans la version liste (Pilotage d'aujourd'hui), « Voir tout le détail » ne redit plus ce que l'écran montre au-dessus :
      // ni second en-tête (titre, période, sélecteurs, phrase des mois écartés), ni « Moyenne Intégral par client », ni grand chiffre / vignettes
      // chiffre d'affaires, actives, panier, ni total de notre marge. Ces redites ne sont plus fabriquées (elles n'étaient que cachées par la feuille de style).
      var sansRedite = !!(PFM && !opso && pf);
      var caTrend = !sansRedite && caSeries.length >= 2 ? sparkline(caSeries, 'var(--ip-blue)', 150, 44) : '';
      var activeRatio = (V2.pharmacies || []).length ? Math.round(nbActive / (V2.pharmacies || []).length * 100) : 0;

      // ── HERO : CA net HT (le KPI qui prime) ──
      var heroKpi =
        '<div class="pilo-hero" data-reveal>' +
          '<div class="pilo-hero-main">' +
            '<div class="pilo-hero-l">CA net HT · ' + (pf ? esc(pf.label) : '') + '</div>' +
            '<div class="pilo-hero-v mono" data-count>' + V2.fmtEur(caCur) + '</div>' +
            '<div class="pilo-hero-delta">' + deltaHtml(caCur, caPrev, pf && pf.prevLabel, !pf || pf.prevComplet !== false) + '</div>' +
          '</div>' +
          (caTrend ? '<div class="pilo-hero-trend"><div class="pilo-hero-trend-t">12 derniers mois</div>' + caTrend + '</div>' : '') +
        '</div>';

      // ── KPIs secondaires (marge / actives / panier) ──
      var kpis = sansRedite ? '' : heroKpi +
        '<div class="v2-kpis pilo-kpis3" data-reveal>' +
          '<div class="v2-kpi k2"><div class="v2-kpi-l">Marge pharmacien générée</div>' +
            '<div class="v2-kpi-v mono">' + V2.fmtEur(mdlCur) + '</div>' +
            '<div class="pilo-kpi-meter"><span class="pilo-kpi-meter-fill" data-w="' + Math.min(100, mdlPct).toFixed(1) + '" style="width:0;background:var(--c-mint)"></span></div>' +
            '<div class="v2-kpi-d" style="color:var(--muted)">' + mdlPct.toFixed(1).replace('.', ',') + ' % du CA net</div></div>' +
          '<div class="v2-kpi k3"><div class="v2-kpi-l">Pharmacies actives</div>' +
            '<div class="v2-kpi-v mono">' + V2.fmtNum(nbActive) + '</div>' +
            '<div class="pilo-kpi-meter"><span class="pilo-kpi-meter-fill" data-w="' + activeRatio + '" style="width:0;background:var(--c-cat)"></span></div>' +
            '<div class="v2-kpi-d" style="color:var(--muted)">' + activeRatio + ' % des ' + V2.fmtNum((V2.pharmacies || []).length) + ' officines</div></div>' +
          '<div class="v2-kpi k4"><div class="v2-kpi-l">Panier moyen</div>' +
            '<div class="v2-kpi-v mono">' + V2.fmtEur(panier) + '</div>' +
            '<div class="v2-kpi-d" style="color:var(--muted);margin-top:auto">par officine active</div></div>' +
        '</div>';

      // ── Marge produits pour l'entreprise ─────────────────────────────
      // Ce que les boîtes vendues rapportent (règle MARGE), sur la période.
      // En vue « Tous » (direction) : le classement des commerciaux. Sur un
      // commercial, ou pour un compte restreint : son chiffre seul — jamais
      // celui d'un collègue (même règle de confidentialité que le reste).
      // Hors OPSO : la règle est celle du canal grossiste Intégral.
      var margeCard = '';
      var comms = V2.commercials ? V2.commercials() : [];
      if (!opso) {
        var mg = cumulMarge(cur, idx);
        // ── 14/10/2026 — SOURCE du chiffre : le fichier « Notre marge » (estimation de la direction, prix
        // d'achat réels) pour les mois qu'il couvre ; la règle forfaitaire ci-dessous pour les autres, et
        // pour tout si le fichier est absent. Périmètre = celui du CA de la carte (commercial affiché).
        var NM = V2.notreMarge;
        var cleMk = function (k) { var mm = k % 12 + 1; return Math.floor(k / 12) + '-' + (mm < 10 ? '0' : '') + mm; };
        var moisPer = Object.keys(mg.mois).map(Number).sort(function (a, b) { return a - b; });
        var moisFic = (NM && NM.dispo()) ? NM.mois() : [];
        var couvert = {}, nbCouv = 0, horsFic = [];
        moisPer.forEach(function (k) { if (moisFic.indexOf(cleMk(k)) >= 0) { couvert[k] = 1; nbCouv++; } else horsFic.push(k); });
        var surFichier = nbCouv > 0;
        var duCle = moisPer.length ? cleMk(moisPer[0]) : '', auCle = moisPer.length ? cleMk(moisPer[moisPer.length - 1]) : '';
        var commsPerim = null;
        if (V2.commFilter) commsPerim = [V2.commFilter];
        else { var setC = {}; cur.forEach(function (s) { if (s.commercial) setC[s.commercial] = 1; }); commsPerim = Object.keys(setC); }
        var margeDe = function (ventes, comms) {
          var f = null, rg;
          if (surFichier) {
            f = NM.somme({ comms: comms, du: duCle, au: auCle });
            rg = horsFic.length ? cumulMarge(ventes.filter(function (s) { return !couvert[mkey(s.year, s.month)]; }), idx) : null;
          } else rg = ventes === cur ? mg : cumulMarge(ventes, idx);
          return { f: f, rg: rg, total: (f ? f.tot : 0) + (rg ? rg.total : 0) };
        };
        var MC = margeDe(cur, commsPerim);
        var totalCarte = MC.total;
        var a27 = cur.some(enReforme);
        var PAL = [
          { l: '0 – 4,33 €',   d: 'petits prix · 0,12 € la boîte' + (a27 ? ' (0,088 € dès 2027)' : ''), color: TIERS[0].color },
          { l: '4,33 – 468 €', d: 'intermédiaires · 3,04 % du prix',   color: TIERS[1].color },
          { l: '> 468 €',      d: 'chers · 13 € la boîte',            color: TIERS[2].color },
        ];
        // Le supplément chaîne du froid s'ajoute aux trois paliers : la 4e ligne
        // n'apparaît que s'il y a eu des boîtes froid sur la période.
        // Les non remboursés sortent des paliers : leur ligne à eux, si la période en a.
        // Liste privée à petit prix et génériques : hors paliers eux aussi, chacun sa ligne.
        // Libellés de la liste privée : lus dans le fichier protégé, jamais écrits ici.
        var regleP = reglePrivee();
        if (mg.pal[3].q || mg.pal[3].ca) PAL.push({ l: '3,17 – 4,33 €', d: 'dès 2027 · 2,772 % du prix', color: TIERS[0].color, bloc: 'p4' });
        if (regleP && mg.pr.q) PAL.push({ l: esc(regleP.libelle || ''), d: esc(regleP.detail || ''), color: TIERS[0].color, bloc: 'pr' });
        if (mg.nr.q || mg.nr.ca) PAL.push({ l: 'Non remboursés', d: 'prix libre · coefficient 1,03', color: 'var(--c-amber)', bloc: 'nr' });
        if (mg.gen.q || mg.gen.ca) PAL.push({ l: 'Génériques', d: 'aucune marge', color: 'var(--muted)', bloc: 'gen' });
        if (mg.froid.q) PAL.push({ l: 'Chaîne du froid', d: 'en plus · 0,63 € la boîte' + (a27 ? ' (0,80 € dès 2027)' : ''), color: 'var(--c-froid)', ico: 'froid', bloc: 'froid' });
        var COUL_FAM = { p: TIERS[0].color, p1: TIERS[0].color, p2: TIERS[0].color, i: TIERS[1].color, c: TIERS[2].color, fr: 'var(--c-froid)', nr: 'var(--c-amber)' };
        var palFichier = function () {
          var lignesF = NM.familles(MC.f).map(function (fz) {
            var pct = totalCarte > 0 ? Math.max(0, fz.v) / totalCarte * 100 : 0;
            return '<div class="pilo-fam">' +
              '<div class="pilo-fam-top">' +
                '<span class="pilo-fam-l"><span class="pilo-fam-ico" style="color:' + COUL_FAM[fz.k] + '">' + ICO(fz.k === 'fr' ? 'froid' : 'pill', 15) + '</span>' +
                  '<span>' + esc(fz.l) + '</span></span>' +
                '<span class="pilo-fam-v"><span class="cl1-num" style="font-weight:700">' + V2.fmtEur(fz.v) + '</span>' +
                  '<span class="cl1-num pilo-fam-pct">' + pct.toFixed(0) + ' % du total</span></span>' +
              '</div>' +
              '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + COUL_FAM[fz.k] + '"></span></div>' +
            '</div>';
          }).join('');
          if (MC.rg) {
            var pr = totalCarte > 0 ? Math.max(0, MC.rg.total) / totalCarte * 100 : 0;
            lignesF += '<div class="pilo-fam"><div class="pilo-fam-top"><span class="pilo-fam-l"><span class="pilo-fam-ico" style="color:var(--muted)">' + ICO('pill', 15) + '</span>' +
              '<span>Mois sans fichier<small class="pilo-marge-d">règle de secours · ' + horsFic.map(nomMois).join(', ') + '</small></span></span>' +
              '<span class="pilo-fam-v"><span class="cl1-num" style="font-weight:700">' + V2.fmtEur(MC.rg.total) + '</span><span class="cl1-num pilo-fam-pct">' + pr.toFixed(0) + ' % du total</span></span></div>' +
              '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pr.toFixed(1) + '" style="width:0;background:var(--muted)"></span></div></div>';
          }
          var ng = NM.noteGen(MC.f);
          return lignesF + (ng ? '<small class="pilo-marge-d">' + esc(ng) + '</small>' : '');
        };
        var palHtml = surFichier ? palFichier() : PAL.map(function (pz, i) {
          var o = pz.bloc === 'p4' ? mg.pal[3] : pz.bloc ? mg[pz.bloc] : mg.pal[i], pct = mg.total > 0 ? Math.max(0, o.m) / mg.total * 100 : 0;
          return '<div class="pilo-fam">' +
            '<div class="pilo-fam-top">' +
              '<span class="pilo-fam-l"><span class="pilo-fam-ico" style="color:' + pz.color + '">' + ICO(pz.ico || 'pill', 15) + '</span>' +
                '<span>' + pz.l + '<small class="pilo-marge-d">' + pz.d + '</small></span></span>' +
              '<span class="pilo-fam-v"><span class="mono" style="font-weight:700">' + V2.fmtEur(o.m) + '</span>' +
                '<span class="mono pilo-fam-pct">' + V2.fmtNum(o.q) + ' boîte' + (Math.abs(o.q) > 1 ? 's' : '') + '</span></span>' +
            '</div>' +
            '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + pz.color + '"></span></div>' +
          '</div>';
        }).join('');
        var margePct = mg.ca > 0 ? totalCarte / mg.ca * 100 : 0;
        // Mentions sous le titre : date du fichier, réserve d'un mois, mois estimés par la règle
        var notesM = [], maj = function (t) { return t.charAt(0).toUpperCase() + t.slice(1); };
        if (surFichier) {
          notesM.push(NM.libelleDate());
          moisPer.forEach(function (k) { var rs = couvert[k] ? NM.reserve(cleMk(k)) : ''; if (rs) notesM.push(maj(nomMois(k)) + ' : ' + rs); });
          if (horsFic.length) notesM.push(maj(horsFic.map(nomMois).join(', ')) + ' : règle de secours (pas encore dans le fichier)');
        }
        var vueTous = !V2.commFilter && (!(myComm && !voitTous) || !!equipe);   // 20/11/2026 : l'équipe d'un responsable = classement de ses commerciaux
        var classement = '';
        if (vueTous && comms.length > 1) {
          // Classement : chaque commercial sur la MÊME période (V2.sales, pas le
          // périmètre filtré). Les fichiers ne s'arrêtent pas tous au même mois :
          // un commercial couvert sur moins de mois que les autres le DIT.
          var parComm = {};
          cur.forEach(function (s) { (parComm[s.commercial] || (parComm[s.commercial] = [])).push(s); });
          var lignes = comms.map(function (cm) {
            var r = cumulMarge(parComm[cm] || [], idx); r.cm = cm;
            if (surFichier) r.total = margeDe(parComm[cm] || [], [cm]).total;   // même source que la carte
            return r;
          }).filter(function (r) { return r.ca !== 0 || r.total !== 0; })
            .sort(function (a, b) { return b.total - a.total; });
          var maxM = lignes.length ? Math.max(0, lignes[0].total) : 0;
          classement = lignes.map(function (r, i) {
            var pct = maxM > 0 ? Math.max(2, Math.max(0, r.total) / maxM * 100) : 0;
            var partiel = mg.nbMois > 1 && r.nbMois < mg.nbMois;
            return '<a class="v2-row pilo-marge-row" data-c="' + esc(r.cm) + '">' +
              '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
              '<div style="flex:1;min-width:0">' +
                '<div class="v2-row-name">' + esc(r.cm) +
                  (partiel ? ' <small class="pilo-marge-partiel">' + r.nbMois + ' mois sur ' + mg.nbMois + '</small>' : '') +
                  (!surFichier && V2.ESCALE_COMMS.indexOf(r.cm) >= 0 ? ' <small class="pilo-marge-partiel">estimée</small>' : '') + '</div>' +
                '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:var(--c-mint)"></span></div>' +
              '</div>' +
              '<div class="pilo-vals">' +
                '<div class="v2-row-val mono">' + V2.fmtEur(r.total) + '</div>' +
                // Sur iPhone, le nombre de boîtes s'efface : sinon il coupait les prénoms (« Kari… »).
                '<div class="v2-row-meta cl1-num"><span class="pilo-marge-boites">' + V2.fmtNum(r.pal[0].q + r.pal[1].q + r.pal[2].q + r.pal[3].q + r.nr.q + r.pr.q + r.gen.q) + ' boîtes · </span>' + (r.ca > 0 ? (r.total / r.ca * 100).toFixed(2).replace('.', ',') + ' % de son chiffre d’affaires' : (r.ca < 0 ? 'chiffre d’affaires négatif (retours)' : 'aucune vente')) + '</div>' +
              '</div>' +
              '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
            '</a>';
          }).join('');
        }
        margeCard =
          '<div class="v2-card pilo-marge" data-reveal>' +
            '<div class="v2-card-head" style="align-items:flex-start">' +
              '<div><div class="v2-card-t">' + ICO('spark', 17) + (surFichier
                ? 'Notre marge — ce que les ventes rapportent à ' + V2.notreMarge.marque()
                : 'Notre marge — règle de secours') + '</div>' +
                '<div class="pilo-marge-sub">' + (pf ? esc(pf.label) : '') + ' · ' +
                  (V2.commFilter ? esc(V2.commFilter) : equipe ? 'l’équipe ' + esc(equipe) : (vueTous ? 'tous les commerciaux' : 'mon périmètre')) +
                  (surFichier ? ' · répartie par famille de produits : chaque pourcentage est une part de notre marge de la période' : '') + '</div>' +
                notesM.map(function (n) { return '<div class="pilo-marge-partiel">' + esc(n) + '</div>'; }).join('') + '</div>' +
              (sansRedite ? '' : '<div class="pilo-marge-total"><span class="mono pilo-marge-v" data-count>' + V2.fmtEur(totalCarte) + '</span>' +
                '<span class="pilo-marge-pct mono">' + margePct.toFixed(2).replace('.', ',') + ' % du CA net</span></div>') +
            '</div>' +
            '<div class="pilo-marge-body">' +
              '<div class="pilo-marge-pal">' + palHtml + '</div>' +
              (classement ? '<div class="pilo-marge-rows"><div class="pilo-marge-rows-t">Par commercial · notre marge et sa part dans son chiffre d’affaires</div>' + classement + '</div>' : '') +
            '</div>' +
          '</div>';
      }

      // ── Chart 13 mois ──
      var chart = build13MonthChart(sales, anc, pf);

      // ── Top pharmacies par CA (période) + marge pharmacien par pharma ──
      // ⚠️ Une SEULE passe. Cette ligne faisait un `cur.filter()` complet POUR
      // CHAQUE officine active : 625 officines × 73 000 lignes = 45 millions de
      // comparaisons, 454 ms des 685 ms de rendu de l'écran — sur un Mac.
      // Le résultat est identique, le coût est divisé par le nombre d'officines.
      var mdlByPh = {};
      cur.forEach(function (s) { mdlByPh[s.pharmacyId] = (mdlByPh[s.pharmacyId] || 0) + mdlOf(s, idx); });
      var phRows = activePh.map(function (id) {
        return { id: id, ca: caByPh[id], mdl: mdlByPh[id] || 0 };
      });

      // Top 10 par CA
      var topCa = phRows.slice().sort(function (a, b) { return b.ca - a.ca; }).slice(0, 10);
      // 14/10/2026 — « Notre marge » par officine, même période et même périmètre que le CA de la ligne :
      // seulement les mois couverts par le fichier (pas de repli sur la règle, trop approximatif par client).
      var nmTop = (!opso && V2.notreMarge && V2.notreMarge.dispo() && cur.length) ? (function () {
        var ks = {}; cur.forEach(function (s) { ks[mkey(s.year, s.month)] = 1; });
        var kk = Object.keys(ks).map(Number).sort(function (a, b) { return a - b; });
        var cl = function (k) { var mm = k % 12 + 1; return Math.floor(k / 12) + '-' + (mm < 10 ? '0' : '') + mm; };
        var cs = {}; cur.forEach(function (s) { if (s.commercial) cs[s.commercial] = 1; });
        var fic = V2.notreMarge.mois();
        if (!kk.some(function (k) { return fic.indexOf(cl(k)) >= 0; })) return null;   // aucun mois couvert : pas de chiffre
        return { du: cl(kk[0]), au: cl(kk[kk.length - 1]), comms: V2.commFilter ? [V2.commFilter] : Object.keys(cs) };
      })() : null;
      var maxCa = topCa.length ? topCa[0].ca : 1;
      var topCaHtml = topCa.map(function (r, i) {
        var pct = maxCa > 0 ? Math.max(2, r.ca / maxCa * 100) : 0;
        var col = pharmaColor(r.id, 'var(--c-fiche)');
        return '<a class="v2-row" onclick="V2.go(\'pharma\',\'' + esc(r.id) + '\')">' +
          '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
          '<span class="v2-row-dot" style="background:' + col + '"></span>' +
          '<div style="flex:1;min-width:0">' +
            '<div class="v2-row-name">' + esc(pharmaName(r.id)) + '</div>' +
            '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + col + '"></span></div>' +
          '</div>' +
          '<div class="pilo-vals">' +
            '<div class="v2-row-val mono">' + V2.fmtEur(r.ca) + '</div>' +
            '<div class="v2-row-meta mono">Marge pharm. ' + V2.fmtEur(r.mdl) + '</div>' +
            (nmTop ? '<div class="v2-row-meta mono" title="' + esc(V2.notreMarge.libelleDate()) + '">Notre marge ' + V2.fmtEur(V2.notreMarge.somme({ pid: String(r.id), comms: nmTop.comms, du: nmTop.du, au: nmTop.au }).tot) + '</div>' : '') +
          '</div>' +
          '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
        '</a>';
      }).join('');
      var topCaCard =
        '<div class="v2-card">' +
          '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pharma', 17) + 'Top 10 pharmacies par CA</div>' +
            '<span class="v2-card-link" onclick="V2.go(\'pharma\')">Toutes</span></div>' +
          (topCaHtml || '<div class="v2-empty"><div class="v2-empty-d">Aucune pharmacie active sur la période.</div></div>') +
        '</div>';

      // ── Répartition par famille (+ repère réseau) ──
      var famTotals = {}; FAM.forEach(function (f) { famTotals[f.key] = 0; });
      cur.forEach(function (s) { famTotals[familyOf(s, idx)] += (s.mntNetHt || 0); });
      var famTotal = FAM.reduce(function (a, f) { return a + famTotals[f.key]; }, 0) || 1;
      var famRes = null, famResTotal = 1;
      if (compare) {
        famRes = {}; FAM.forEach(function (f) { famRes[f.key] = 0; });
        reseauCur.forEach(function (s) { famRes[familyOf(s, idx)] += (s.mntNetHt || 0); });
        famResTotal = FAM.reduce(function (a, f) { return a + famRes[f.key]; }, 0) || 1;
      }
      var famSorted = FAM.slice().sort(function (a, b) { return famTotals[b.key] - famTotals[a.key]; });
      var famHtml = famSorted.map(function (f) {
        var v = famTotals[f.key];
        var pct = v / famTotal * 100;
        var icon = f.key === 'froid' ? 'froid' : 'pill';
        return '<div class="pilo-fam">' +
          '<div class="pilo-fam-top">' +
            '<span class="pilo-fam-l"><span class="pilo-fam-ico" style="color:' + f.color + '">' + ICO(icon, 15) + '</span>' + f.label + '</span>' +
            '<span class="pilo-fam-v"><span class="mono" style="font-weight:700">' + V2.fmtEur(v) + '</span>' +
              '<span class="mono pilo-fam-pct">' + pct.toFixed(1).replace('.', ',') + ' %</span></span>' +
          '</div>' +
          barreComparee(pct, famRes ? famRes[f.key] / famResTotal * 100 : null, f.color) +
          ecartLigne(pct, famRes ? famRes[f.key] / famResTotal * 100 : null, famTotal) +
        '</div>';
      }).join('');
      var famCard =
        '<div class="v2-card" style="padding:18px 20px">' +
          '<div class="v2-card-t" style="margin-bottom:16px">' + ICO('cat', 17) + 'Répartition par famille de produits</div>' +
          famHtml +
        '</div>';

      // ── Répartition par tranche de prix (prix net unitaire) ──
      var tierCA = [0, 0, 0, 0], tierRefs = [{}, {}, {}, {}];
      cur.forEach(function (s) {
        var t = priceTier(s.puNet);
        tierCA[t] += (s.mntNetHt || 0);
        tierRefs[t][normCip(s.artCode)] = 1;
      });
      var tierTotal = tierCA.reduce(function (a, b) { return a + b; }, 0) || 1;
      // Le même découpage sur le réseau entier : c'est le repère.
      var tierRes = null, tierResTotal = 1;
      if (compare) {
        tierRes = [0, 0, 0, 0];
        reseauCur.forEach(function (s) { tierRes[priceTier(s.puNet)] += (s.mntNetHt || 0); });
        tierResTotal = tierRes.reduce(function (a, b) { return a + b; }, 0) || 1;
      }
      var tierHtml = TIERS.map(function (t, i) {
        var v = tierCA[i], pct = v / tierTotal * 100, nref = Object.keys(tierRefs[i]).length;
        var ref = tierRes ? tierRes[i] / tierResTotal * 100 : null;
        return '<div class="pilo-fam">' +
          '<div class="pilo-fam-top">' +
            // La borne de tranche ne se coupe jamais en deux (« 4,33 – / 468 € ») :
            // c'est un seul repère chiffré. Le qualificatif, lui, peut passer à la ligne.
            '<span class="pilo-fam-l"><span class="pilo-tier-dot" style="background:' + t.color + '"></span>' +
              '<span class="pilo-tier-lbl">' + t.label + '</span>' +
              '<span class="pilo-tier-sub">· ' + t.sub + '</span></span>' +
            '<span class="pilo-fam-v"><span class="mono" style="font-weight:700">' + V2.fmtEur(v) + '</span>' +
              '<span class="mono pilo-fam-pct">' + pct.toFixed(1).replace('.', ',') + ' %</span></span>' +
          '</div>' +
          barreComparee(pct, ref, t.color) +
          (ref == null
            ? '<div class="pilo-tier-meta mono">' + nref + ' référence' + (nref > 1 ? 's' : '') + '</div>'
            : ecartLigne(pct, ref, tierTotal, nref + ' référence' + (nref > 1 ? 's' : ''))) +
        '</div>';
      }).join('');
      var tierCard =
        '<div class="v2-card" style="padding:18px 20px">' +
          '<div class="v2-card-t" style="margin-bottom:16px">' + ICO('cat', 17) + 'Répartition par tranche de prix</div>' +
          tierHtml +
        '</div>';

      // ── MOIS PAR MOIS, par famille OU par tranche de prix, en part / € / boîtes
      // (Will, 04/09/2026 : « il faut aussi que dans le pilotage on puisse vraiment
      // voir ces progressions mois par mois », puis « j'aimerais aussi voir par
      // tranches et catégories en terme de valeur et de volume »).
      // Barres = la famille/tranche ce mois-là ; en mode « part », tiret = la même
      // part côté réseau. En € et en boîtes, pas de tiret : le réseau entier et un
      // secteur ne sont pas à la même échelle, le trait serait toujours au plafond.
      // 15/09/2026 — ce bloc SUIT le sélecteur de période : il ne montre que les
      // mois de la période choisie. Sur un seul mois, il n'y a rien à dérouler :
      // les deux cartes « par famille / par tranche » de ce mois prennent sa place.
      // En vue « Tous », on ne garde que les mois où le
      // réseau est AU COMPLET : les fichiers s'arrêtent à des mois différents —
      // un mois à deux secteurs fabriquerait une fausse chute de CA et de mélange.
      var partsMoisCard = '';
      (function () {
        var pmList = availableMonths(sales);
        if (!V2.commFilter && ancRes) pmList = pmList.filter(function (m) { return ancRes.dispo[mkey(m.year, m.month)]; });
        if (pf) pmList = pmList.filter(function (m) { var k = mkey(m.year, m.month); return k >= pf.du && k <= pf.au; });
        if (pmList.length < 2) return;
        // agrégats : CA et boîtes, par mois, par famille ET par tranche (une passe)
        var pmTot = {}, agg = { fam: {}, tier: {} };
        FAM.forEach(function (f) { agg.fam[f.key] = { ca: {}, q: {} }; });
        TIERS.forEach(function (t, i) { agg.tier['t' + i] = { ca: {}, q: {} }; });
        sales.forEach(function (s) {
          if (!s.month || !s.year) return;
          var k = mkey(s.year, s.month), v = s.mntNetHt || 0, q = s.qte || 0;
          pmTot[k] = (pmTot[k] || 0) + v;
          var af = agg.fam[familyOf(s, idx)]; af.ca[k] = (af.ca[k] || 0) + v; af.q[k] = (af.q[k] || 0) + q;
          var at = agg.tier['t' + priceTier(s.puNet)]; at.ca[k] = (at.ca[k] || 0) + v; at.q[k] = (at.q[k] || 0) + q;
        });
        var pmNetTot = null, netAgg = null;
        if (compare) {   // reseauCur = le réseau, mois complets uniquement (pour les tirets du mode « part »)
          pmNetTot = {}; netAgg = { fam: {}, tier: {} };
          FAM.forEach(function (f) { netAgg.fam[f.key] = {}; });
          TIERS.forEach(function (t, i) { netAgg.tier['t' + i] = {}; });
          reseauCur.forEach(function (s) {
            var k = mkey(s.year, s.month), v = s.mntNetHt || 0;
            pmNetTot[k] = (pmNetTot[k] || 0) + v;
            var nf = netAgg.fam[familyOf(s, idx)]; nf[k] = (nf[k] || 0) + v;
            var nt = netAgg.tier['t' + priceTier(s.puNet)]; nt[k] = (nt[k] || 0) + v;
          });
        }
        var MNC = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
        var fmtP = function (v) {
          if (v == null) return '—';
          var r = v < 9.95 ? Math.round(v * 10) / 10 : Math.round(v);
          return String(r).replace('.', ',');
        };
        var unit = PM_UNIT, dim = PM_DIM;
        // les lignes de la dimension choisie, dans l'ordre de leur poids à l'écran du dessus
        var rows = (dim === 'tier')
          ? TIERS.map(function (t, i) { return { key: 't' + i, label: t.label, sub: t.sub, color: t.color, dot: true, bio: false }; })
          : famSorted.map(function (f) { return { key: f.key, label: f.label, sub: '', color: f.color, ico: f.key === 'froid' ? 'froid' : 'pill', bio: f.key === 'biosim' }; });
        var tiles = rows.map(function (r) {
          var A = agg[dim][r.key];
          var vals = pmList.map(function (m) {
            var k = mkey(m.year, m.month);
            if (unit === 'eur') return A.ca[k] || 0;
            if (unit === 'vol') return A.q[k] || 0;
            var t = pmTot[k] || 0;
            return t > 0 ? (A.ca[k] || 0) / t * 100 : null;
          });
          var netVals = pmList.map(function (m) {
            if (unit !== 'part' || !pmNetTot) return null;
            var k = mkey(m.year, m.month);
            if (!pmNetTot[k]) return null;
            return (netAgg[dim][r.key][k] || 0) / pmNetTot[k] * 100;
          });
          var act = vals.filter(function (v) { return v != null; });
          var lastV = act.length ? act[act.length - 1] : null;
          var prevV = act.length >= 2 ? act[act.length - 2] : null;
          var netAct = netVals.filter(function (v) { return v != null; });
          var netLast = netAct.length ? netAct[netAct.length - 1] : null;
          // évolution vs mois précédent : en POINTS pour une part, en % pour € et boîtes
          var deltaHtml2 = '—';
          if (lastV != null && prevV != null) {
            if (unit === 'part') {
              var dr = Math.round((lastV - prevV) * 10) / 10;
              var cls = Math.abs(dr) < 1 ? 'eq' : (dr >= 0 ? 'up' : 'dn');
              deltaHtml2 = '<span class="pilo-ecart ' + cls + '">' + (dr >= 0 ? '+' : '−') + String(Math.abs(dr)).replace('.', ',') + ' pt' + (Math.abs(dr) >= 2 ? 's' : '') + '</span>';
            } else if (prevV > 0) {
              var dp = Math.round((lastV - prevV) / prevV * 100);
              var cls2 = Math.abs(dp) < 2 ? 'eq' : (dp >= 0 ? 'up' : 'dn');
              deltaHtml2 = '<span class="pilo-ecart ' + cls2 + '">' + (dp >= 0 ? '+' : '−') + Math.abs(dp) + ' %</span>';
            } else if (lastV > 0) {
              deltaHtml2 = '<span class="pilo-ecart up">nouveau</span>';
            }
          }
          var fmtVal = function (v) { return unit === 'part' ? fmtP(v) : V2.fmtK(v); };
          var headVal = unit === 'part' ? fmtP(lastV) + '<small> %</small>'
            : unit === 'eur' ? (lastV == null ? '—' : V2.fmtK(lastV) + '<small> €</small>')
            : (lastV == null ? '—' : V2.fmtK(lastV) + '<small> boîtes</small>');
          var unitTxt = unit === 'part' ? 'Part dans le CA' : (unit === 'eur' ? 'CA net' : 'Boîtes');
          var n = pmList.length, w = 300, h = 100, padT = 17, padB = 15, padS = 4;
          var W = w - padS * 2, H = h - padT - padB, base = padT + H;
          var max = unit === 'part' ? 1 : 0;
          vals.forEach(function (v) { if (v != null && v > max) max = v; });
          netVals.forEach(function (v) { if (v != null && v > max) max = v; });
          max = (max || 1) * 1.18;
          var bw = Math.min(24, W / n * 0.56);
          var xc = function (i) { return padS + (i + 0.5) * (W / n); };
          var yv = function (v) { return base - Math.max(0, v) / max * H; };
          var g = '<svg class="pilo-part-ch" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(unitTxt + ' — ' + r.label) + ', mois par mois">' +
            '<line x1="' + padS + '" x2="' + (w - padS) + '" y1="' + base + '" y2="' + base + '" stroke="rgba(16,19,28,.14)"/>';
          var labels = '';
          pmList.forEach(function (m, i) {
            var v = vals[i], nv = netVals[i], x = xc(i);
            if (v == null) {
              labels += '<text x="' + x.toFixed(1) + '" y="' + (base - 4) + '" font-size="10" text-anchor="middle" fill="#B9C0D0">·</text>';
            } else {
              var y = yv(v);
              if (v > 0) g += '<rect x="' + (x - bw / 2).toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + (base - y).toFixed(1) + '" rx="2.5" fill="' + r.color + '" opacity=".9"/>';
              // le chiffre passe AU-DESSUS du tiret quand ils se chevauchent :
              // les bouts de tiret qui dépassent se liraient comme un signe moins
              var ly = y - 4;
              if (nv != null) { var ny0 = yv(nv); if (ny0 < y + 2 && ny0 > y - 16) ly = ny0 - 5; }
              labels += '<text x="' + x.toFixed(1) + '" y="' + ly.toFixed(1) + '" font-size="9.5" font-weight="700" text-anchor="middle" fill="#10131C" font-family="var(--mono)" stroke="#fff" stroke-width="3" paint-order="stroke" style="font-variant-numeric:tabular-nums">' + fmtVal(v) + '</text>';
            }
            if (nv != null) {
              var ny = yv(nv);
              g += '<line x1="' + (x - bw / 2 - 3).toFixed(1) + '" x2="' + (x + bw / 2 + 3).toFixed(1) + '" y1="' + ny.toFixed(1) + '" y2="' + ny.toFixed(1) + '" stroke="#7A8299" stroke-width="1.8" stroke-dasharray="3 2"/>';
            }
            g += '<text x="' + x.toFixed(1) + '" y="' + (h - 3) + '" font-size="9.5" text-anchor="middle" fill="' + (v == null ? '#B9C0D0' : '#737A8C') + '" font-weight="600">' + MNC[m.month - 1] + '</text>';
          });
          g += labels + '</svg>';
          var head = r.dot
            ? '<span class="pilo-part-t"><span class="pilo-tier-dot" style="background:' + r.color + '"></span>' + esc(r.label) + ' <span style="color:var(--muted);font-weight:600">· ' + esc(r.sub) + '</span></span>'
            : '<span class="pilo-part-t"><span class="pilo-fam-ico" style="color:' + r.color + '">' + ICO(r.ico, 14) + '</span>' + esc(r.label) + '</span>';
          return '<div class="pilo-part' + (r.bio ? ' pilo-part-bio' : '') + '">' +
            '<div class="pilo-part-hd">' + head +
              '<span class="pilo-part-v mono">' + headVal + '</span></div>' +
            '<div class="pilo-part-sub mono">' + deltaHtml2 + ' <span style="color:var(--muted);font-weight:600">vs mois préc.' + (netLast != null ? ' · réseau ' + fmtP(netLast) + ' %' : '') + '</span></div>' +
            g +
          '</div>';
        }).join('');
        var quoi = dim === 'tier' ? 'chaque tranche de prix' : 'chaque famille';
        var sousTitre = (unit === 'part'
            ? 'part de ' + quoi + ' dans le CA du mois' + (compare ? ' · <i class="pilo-net-dash"></i> = la même part côté réseau, sur les mois où il est au complet' : '')
            : (unit === 'eur' ? 'CA net de ' + quoi + ', mois par mois' : 'boîtes commandées dans ' + quoi + ', mois par mois')) +
          ' — ' + (pf ? esc(pf.label) : '') +
          (V2.commFilter ? '' : ', uniquement les mois où le réseau est au complet');
        var btn = function (what, val, lbl) {
          var on = (what === 'dim' ? dim : unit) === val;
          return '<button class="pilo-part-btn' + (on ? ' on' : '') + '" onclick="V2.piloPartsSet(\'' + what + '\',\'' + val + '\')">' + lbl + '</button>';
        };
        partsMoisCard =
          '<div class="v2-card" style="padding:18px 20px" data-reveal>' +
            '<div class="pilo-part-head">' +
              '<div class="v2-card-t" style="margin-bottom:0">' + ICO('cat', 17) + 'Mois par mois</div>' +
              '<div class="pilo-part-segs">' +
                '<div class="pilo-part-seg">' + btn('dim', 'fam', 'Familles') + btn('dim', 'tier', 'Tranches de prix') + '</div>' +
                '<div class="pilo-part-seg">' + btn('unit', 'part', 'Part %') + btn('unit', 'eur', 'CA €') + btn('unit', 'vol', 'Boîtes') + '</div>' +
              '</div>' +
            '</div>' +
            '<div class="pilo-part-note">' + sousTitre + '</div>' +
            '<div class="pilo-parts">' + tiles + '</div>' +
          '</div>';
      })();

      // ── CA & marge par groupement ──
      // 25/09/2026 — même libellé que Groupements (groupName, v2-pharma.js) : « — » et
      // « Intégral Pharma (… PAS un groupement) » ne sont pas des groupements.
      function grpKey(ph) { var g = ph && (ph.groupement || '').trim(), c = g ? ((V2.canonGrp ? V2.canonGrp(g) : g) || g) : ''; return (!c || c === '—' || /PAS un groupement/.test(c)) ? '— Sans groupement' : c; }
      var grpAgg = {};
      cur.forEach(function (s) {
        var ph = phById[s.pharmacyId]; if (!ph) return;
        var g = grpKey(ph);
        var o = grpAgg[g] || (grpAgg[g] = { name: g, ca: 0, mdl: 0, prev: 0, ph: {} });
        o.ca += (s.mntNetHt || 0); o.mdl += mdlOf(s, idx); o.ph[s.pharmacyId] = 1;
      });
      prev.forEach(function (s) {
        var ph = phById[s.pharmacyId]; if (!ph) return;
        var o = grpAgg[grpKey(ph)]; if (o) o.prev += (s.mntNetHt || 0);
      });
      var grpList = Object.keys(grpAgg).map(function (k) { return grpAgg[k]; })
        .sort(function (a, b) { return b.ca - a.ca; });
      var grpCard = '';
      if (grpList.length >= 2 && !opso) {
        var topG = grpList.slice(0, 10);
        var maxG = Math.max(topG[0].ca, 1);
        var grpHtml = topG.map(function (g, i) {
          var pct = Math.max(2, g.ca / maxG * 100);
          var nb = Object.keys(g.ph).length;
          return '<div class="v2-row" style="cursor:default">' +
            '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
            '<div style="flex:1;min-width:0">' +
              '<div class="v2-row-name">' + esc(g.name) + '</div>' +
              '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:var(--ip-blue)"></span></div>' +
            '</div>' +
            '<div class="pilo-vals">' +
              '<div class="v2-row-val mono">' + V2.fmtEur(g.ca) + '</div>' +
              '<div class="v2-row-meta mono">' + nb + ' off. · Marge pharm. ' + V2.fmtEur(g.mdl) + '</div>' +
            '</div>' +
          '</div>';
        }).join('');
        grpCard =
          '<div class="v2-card">' +
            '<div class="v2-card-head"><div class="v2-card-t">' + ICO('grid', 17) + 'CA &amp; marge pharmacien par groupement</div>' +
              '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + grpList.length + ' groupements</span></div>' +
            grpHtml +
          '</div>';
      }

      // ── LE GISEMENT : ce que la France achète, et pas tes officines ──
      //
      // ⚠️ CETTE CARTE CLASSAIT PAR NOMBRE DE BOÎTES (24/08/2026, refonte).
      // Le comparatif du dessus a montré que le réseau fait deux fois moins de
      // chiffre que la France sur les produits à 468–2 000 € ; classée au
      // volume, cette carte-là ne pouvait PAS le montrer — les petits prix à
      // gros volume écrasent tout, et le gisement restait invisible là où on
      // serait allé le chercher. Elle classe donc par EUROS de potentiel, et
      // se filtre par catégorie de prix.
      //
      // Trois conditions pour qu'une ligne serve à quelque chose :
      //  · la France en achète (Medic'AM) ;
      //  · Intégral l'a EN STOCK — sinon ce n'est pas une piste, c'est une
      //    frustration ;
      //  · au moins une de mes officines ne le commande pas.
      //
      // ⚠️ ET LE « POTENTIEL » EST UN CALCUL, PAS UNE PRÉVISION.
      // C'est : le nombre de mes officines qui n'en prennent pas × ce qu'une
      // pharmacie française moyenne en achète en un an × le prix net Intégral.
      // Rien ne dit qu'elles achèteront. L'écran le dit en toutes lettres —
      // un chiffre qui a l'air d'une promesse et n'en est pas est le pire
      // service qu'on puisse rendre à un commercial en rendez-vous.
      //
      // 15/09/2026 — « Ne commande pas » se mesure sur la PÉRIODE CHOISIE (Will :
      // tous les chiffres suivent le filtre). Sur « Année », c'est l'ancienne
      // lecture ; sur un seul mois, un produit acheté tous les trimestres peut
      // apparaître — l'écran écrit la période pour qu'on le lise ainsi.
      var ameliCard = '', gisData = null;
      var AV = window.AMELI_AVG, PP = window.PPHT, SK = window.STOCK_IP;
      if (AV && AV.data && PP) {
        var B = window.BENCHMARK || [];
        var prixNet = {};
        B.forEach(function (b) {
          var c = normCip(b.cip13); if (!c) return;
          var bp = V2.bestPrice ? V2.bestPrice(b) : null;
          if (bp && bp.ip > 0) prixNet[c] = bp.ip;
        });

        // Qui commande quoi, sur tout le périmètre, pendant la période choisie.
        var pris = {}, mesOffSet = {};
        cur.forEach(function (v) {
          if (!(v.qte > 0)) return;
          var c = normCip(v.artCode); if (!c) return;
          (pris[c] || (pris[c] = {}))[v.pharmacyId] = 1;
          mesOffSet[v.pharmacyId] = 1;
        });
        var nOffTotal = Object.keys(mesOffSet).length;

        var gis = [], couvert = 0, connus = 0;
        for (var cg in AV.data) {
          if (!Object.prototype.hasOwnProperty.call(AV.data, cg)) continue;
          var boites = AV.data[cg]; if (!(boites > 0)) continue;
          connus++;
          var dejaPris = pris[cg] ? Object.keys(pris[cg]).length : 0;
          if (dejaPris > 0) couvert++;
          if (!(SK && SK.data && SK.data[cg] > 0)) continue;   // pas en stock = pas une piste
          var manquantes = nOffTotal - dejaPris;
          if (manquantes <= 0) continue;
          var pn = prixNet[cg] || PP[cg]; if (!(pn > 0)) continue;
          gis.push({
            c: cg, boites: boites, net: pn, tier: priceTier(PP[cg] || pn),
            manquantes: manquantes, dejaPris: dejaPris,
            potentiel: manquantes * boites * pn
          });
        }

        if (gis.length && nOffTotal > 0) {
          var noms2 = prodNoms();
          // ⚠️ On compte des RÉFÉRENCES par catégorie, pas des euros.
          // Additionner le potentiel de milliers de produits donnait des dizaines
          // de millions pour un seul commercial : le calcul suppose que CHAQUE officine atteint la
          // moyenne France sur CHAQUE produit, ce qui est impossible en somme.
          // Un chiffre absurde discrédite tout le reste de l'écran, y compris
          // ce qui est juste.
          var nParTier = [0, 0, 0, 0];
          gis.forEach(function (g) { nParTier[g.tier]++; });
          var retenues = (GIS_TIER == null) ? gis : gis.filter(function (g) { return g.tier === GIS_TIER; });
          retenues = retenues.sort(function (a, b) { return b.potentiel - a.potentiel; });
          var vues = retenues.slice(0, 12), potVues = 0;
          vues.forEach(function (g) { potVues += g.potentiel; });
          var maxPot = vues.length ? vues[0].potentiel : 1;
          var covBar = Math.round(connus ? couvert / connus * 100 : 0);
          gisData = { cov: covBar, couvert: couvert, connus: connus, nOff: nOffTotal, noms: noms2, L: gis.slice().sort(function (a, b) { return b.potentiel - a.potentiel; }) };

          var chips = '<div class="pilo-gis-chips">' +
            '<button type="button" class="pilo-gis-chip' + (GIS_TIER == null ? ' on' : '') + '" data-gt="">Toutes catégories</button>' +
            TIERS.map(function (t, ti) {
              return '<button type="button" class="pilo-gis-chip' + (GIS_TIER === ti ? ' on' : '') + '" data-gt="' + ti + '">' +
                '<span class="pilo-tier-dot" style="background:' + t.color + '"></span>' + t.label +
                '<span class="pilo-gis-chipv mono">' + V2.fmtNum(nParTier[ti]) + '</span></button>';
            }).join('') +
          '</div>';

          var gapHtml = vues.length ? vues.map(function (g, i) {
            var info = noms2[g.c] || null;
            var nom = (info && info.nom) || '';
            var t = TIERS[g.tier];
            var pct = maxPot > 0 ? Math.max(3, g.potentiel / maxPot * 100) : 0;
            return '<div class="pilo-pr">' +
              '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
              '<div class="pilo-pr-main">' +
                '<div class="pilo-pr-n">' + (nom ? esc(nom) : '<span class="pilo-pr-anon mono">' + esc(g.c) + '</span>') +
                  (nom ? '' : '<small>référence non répertoriée</small>') + '</div>' +
                '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:' + t.color + '"></span></div>' +
                '<div class="pilo-pr-meta mono">' +
                  '<span class="pilo-pr-tag" style="color:' + t.color + '"><span class="pilo-tier-dot" style="background:' + t.color + '"></span>' + t.label + '</span>' +
                  '<span><b>' + g.manquantes + '</b> officine' + (g.manquantes > 1 ? 's' : '') + ' sur ' + nOffTotal + ' ne le prennent pas</span>' +
                  // La traction locale est le vrai signal de confiance : un produit
                  // que personne ne prend est une piste plus fragile qu'un produit
                  // déjà installé chez quelques-unes.
                  (g.dejaPris > 0
                    ? '<span class="pilo-gis-ok">déjà pris par ' + g.dejaPris + '</span>'
                    : '<span class="pilo-gis-neuf">aucune ne le prend encore</span>') +
                  '<span>' + V2.fmtNum(g.boites) + ' boîte' + (g.boites > 1 ? 's' : '') + '/pharmacie/an en France</span>' +
                  '<span>' + V2.fmtEur(g.net) + ' net/boîte</span>' +
                '</div>' +
              '</div>' +
              '<div class="pilo-vals"><div class="v2-row-val mono">' + V2.fmtEur(g.potentiel) + '</div>' +
                '<div class="v2-row-meta mono">par an</div></div>' +
            '</div>';
          }).join('') : '<div class="v2-empty"><div class="v2-empty-d">Aucun produit en stock Intégral ne manque à vos officines dans cette catégorie.</div></div>';

          ameliCard =
            '<div class="v2-card pilo-gis" style="margin-bottom:14px">' +
              '<div class="v2-card-head"><div class="v2-card-t">' + ICO('pilo', 17) + 'Le gisement</div>' +
                '<span class="v2-card-link" style="color:var(--muted);cursor:default">' +
                  V2.fmtNum(nOffTotal) + ' officines · ' + (pf ? esc(pf.label) : '') + '</span></div>' +
              '<div class="pilo-legende">Ce que la France achète et que vos officines n\'ont pas commandé' + (pf ? ' sur ' + esc(pf.label) : '') + ' — ' +
                'uniquement ce qu\'Intégral a en stock' + (V2.stockDateTxt && V2.stockDateTxt() ? ' (' + esc(V2.stockDateTxt()) + ')' : '') + '. Classé par euros, pas par nombre de boîtes : ' +
                'sinon les petits prix à gros volume écrasent tout et le gisement reste invisible.</div>' +
              chips +
              '<div class="opso-gauge-track" style="margin-top:2px"><div class="opso-gauge-fill" data-w="' + covBar + '" style="width:0"></div></div>' +
              '<div class="opso-gauge-labels" style="margin-bottom:16px">' +
                // Pas de couleur d'alerte : 57 officines ne couvriront jamais
                // 7 786 références, il n'y a aucun objectif à tenir ici.
                '<span class="mono" style="font-size:13px;font-weight:700;color:var(--ip-ink)">' + covBar + ' %</span>' +
                '<span style="font-size:12px;color:var(--muted)">' + V2.fmtNum(couvert) + ' / ' + V2.fmtNum(connus) +
                  ' produits du marché remboursable commandés au moins une fois sur la période</span>' +
              '</div>' +
              gapHtml +
              '<div class="pilo-gis-note">' +
                (GIS_TIER == null ? 'Toutes catégories' : 'Catégorie ' + TIERS[GIS_TIER].label) + ' : ' +
                '<b>' + V2.fmtNum(retenues.length) + '</b> référence' + (retenues.length > 1 ? 's' : '') +
                ' en stock manquent à au moins une de vos officines. Les <b>' + vues.length + '</b> lignes ci-dessus ' +
                'pèsent ensemble <b>' + V2.fmtEur(potVues) + '</b>. ' +
                '⚠️ Ce montant est un CALCUL, pas une prévision : le nombre de vos officines qui n\'en prennent pas, ' +
                'multiplié par ce qu\'une pharmacie française moyenne en achète en un an, au prix net Intégral. ' +
                'Rien ne dit qu\'elles achèteront, et ces montants ne s\'additionnent pas sur toute la liste — ' +
                'c\'est un ordre de grandeur pour choisir par où commencer, pas un objectif.' +
              '</div>' +
            '</div>';
        }
      }

      // ── Alerte : Top 10 pharmacies en BAISSE ──
      // 27/10/2026 — UNE SEULE règle de décrochage dans l'app : celle du moteur
      // (v2-decrochage-moteur.js, la même que le radar « Qui inviter » et « À
      // rappeler ») : baisse ≥ 25 % ET ≥ 500 € d'achats sur les 3 mois d'avant,
      // les 3 derniers mois COMPLETS contre les 3 précédents. Cette carte ne suit
      // donc plus la période choisie en haut : une règle qui change avec le
      // bouton ne peut pas être la même qu'ailleurs.
      // ⚠️ La fenêtre se calcule sur le fichier DE CHAQUE COMMERCIAL, jamais sur
      // le réseau (les fichiers ne s'arrêtent pas au même mois : sinon les
      // officines du fichier le plus court ressortent toutes « en chute »). En
      // vue « Tous », on groupe donc les ventes par commercial en UN passage, et
      // une officine est en baisse si elle l'est chez au moins un commercial
      // (montants de ce commercial ; le plus grand écart si plusieurs).
      var mdlCard, DCR = V2.decrochage, decl = [], declOk = false, ancreMax = null;
      if (DCR) {
        var parCom = {}, meilleur = {};
        sales.forEach(function (s) { var c = s.commercial || ''; (parCom[c] || (parCom[c] = [])).push(s); });
        Object.keys(parCom).forEach(function (c) {
          var fen = DCR.fenetre(parCom[c], '');
          if (!fen.comparable) return;
          declOk = true;
          if (ancreMax == null || fen.ancre > ancreMax) ancreMax = fen.ancre;
          var par = DCR.sommes(parCom[c], '', fen.ancre);
          Object.keys(par).forEach(function (id) {
            var a = par[id];
            if (!DCR.enBaisse(a)) return;
            var ecart = a.avant - a.recent;
            if (!meilleur[id] || ecart > meilleur[id].ecart) meilleur[id] = { ecart: ecart, avant: a.avant, recent: a.recent };
          });
        });
        decl = Object.keys(meilleur).map(function (id) {
          var m = meilleur[id], em = m.avant / 3, lm = m.recent / 3;
          return { id: id, em: em, lm: lm, drop: lm - em, pct: (lm - em) / em * 100 };
        }).sort(function (a, b) { return a.drop - b.drop; });
        var declTout = decl; decl = decl.slice(0, 10);
      }
      if (!declOk) {
        mdlCard = '<div class="v2-card">' +
          '<div class="v2-card-head"><div class="v2-card-t">' + ICO('alert', 17) + 'Pharmacies en baisse · à relancer</div></div>' +
          '<div class="v2-empty"><div class="v2-empty-d">Pas de comparaison possible : il faut au moins ' + (DCR ? DCR.REGLAGES.moisMin : 6) +
            ' mois de ventes dans le fichier.</div></div></div>';
      } else {
        // 29/10/2026 : plus de « mois complets » écrit en dur ; les mois incomplets de la fenêtre (6 mois finissant au plus récent des fichiers) sont LUS dans couv (psCouvT, comme le bloc du haut).
        var decCouv = '', PMd = window.MARGE_CLIENTS && window.MARGE_CLIENTS.pilotageMoy;
        if (PMd && PMd.couv && ancreMax != null) {
          var fenD = [];
          for (var q = ancreMax - 5; q <= ancreMax; q++) fenD.push({ k: q, m: Math.floor(q / 12) + '-' + ('0' + (q % 12 + 1)).slice(-2) });
          var tD = psCouvT(PMd, fenD);
          if (tD) { psStyles(); decCouv = '<div class="ps-inc" role="note" style="margin:0 20px 10px">' + esc(tD) + '</div>'; }
        }
        var maxDrop = decl.length ? Math.abs(decl[0].drop) : 1;
        var declHtml = decl.map(function (r, i) {
          var pct = maxDrop > 0 ? Math.max(3, Math.abs(r.drop) / maxDrop * 100) : 0;
          return '<a class="v2-row pilo-bs-row" onclick="V2.go(\'pharma\',\'' + esc(r.id) + '\')">' +
            '<span class="mono pilo-rank">' + (i + 1) + '</span>' +
            '<span class="v2-row-dot" style="background:var(--c-rose)"></span>' +
            '<div style="flex:1;min-width:0">' +
              // Le titre dit déjà « Pharmacies » : sans le préfixe, le nom qui distingue l'officine tient sur 2 lignes au téléphone.
              '<div class="v2-row-name">' + esc(pharmaName(r.id).replace(/^pharmacie\s+(?=\S)/i, '')) + '</div>' +
              '<div class="pilo-bar"><span class="pilo-bar-fill" data-w="' + pct.toFixed(1) + '" style="width:0;background:var(--c-rose)"></span></div>' +
            '</div>' +
            '<div class="pilo-vals">' +
              '<div class="v2-row-val mono" style="color:var(--c-rose)">▼ ' + V2.fmtEur(Math.abs(r.drop)) + '/mois</div>' +
              '<div class="v2-row-meta mono">' + r.pct.toFixed(0).replace('-', '−') + ' %</div>' +
            '</div>' +
            '<span class="v2-row-chev">' + ICO('chev', 16) + '</span>' +
          '</a>';
        }).join('');
        mdlCard =
          '<div class="v2-card">' +
            '<div class="v2-card-head"><div class="v2-card-t">' + ICO('alert', 17) + 'Pharmacies en baisse · à relancer</div>' +
              '<span class="v2-card-link" style="color:var(--muted);cursor:default">' + '3 derniers mois vs les 3 précédents' + '</span></div>' + decCouv +
            (declHtml || '<div class="v2-empty"><div class="v2-empty-d">Aucune pharmacie à relancer sur ces 3 mois.</div></div>') +
          '</div>';
      }

      // ── Section OPSO groupement (conditionnelle) ──
      var opsoSect = opso ? buildOpsoSection(cur, prev, pf) : null;

      // ── Segmented period ──
      function seg(mode, lbl) {
        return '<button class="pilo-segbtn' + (PERIOD === mode ? ' on' : '') + '" data-p="' + mode + '">' + lbl + '</button>';
      }
      // sélecteur commercial (`comms` est calculé plus haut, avec la marge produits)
      var commSeg = '';
      var cb = function (val, lbl) { return '<button class="pilo-segbtn pilo-commbtn' + ((V2.commFilter || '') === val ? ' on' : '') + '" data-c="' + esc(val) + '">' + esc(lbl) + '</button>'; };
      if (opso) {
        // Mode OPSO (Normandie Pharma) : pas de découpage par commercial Intégral
        commSeg = '';
      } else if (myComm && !voitTous && equipe) {
        commSeg = '<div class="pilo-seg" style="margin-right:8px">' + cb('', 'Équipe ' + equipe) + voitAussi.map(function (cm) { return cb(cm, cm); }).join('') + '</div>';
      } else if (myComm && !voitTous) {
        // Restreint : uniquement son périmètre et les collègues ouverts sur son profil (ni collègue nommé, ni global)
        commSeg = voitAussi.length ? '<div class="pilo-seg" style="margin-right:8px">' + cb(myComm, 'Moi') + voitAussi.map(function (cm) { return cb(cm, cm); }).join('') + '</div>' : '';
      } else if (comms.length > 1) {
        // Super-admin : Tous + chaque commercial
        commSeg = '<div class="pilo-seg" style="margin-right:8px">' + cb('', 'Tous') + comms.map(function (cm) { return cb(cm, cm); }).join('') + '</div>';
      }
      // « Choisir » : deux listes de mois, du plus récent au plus ancien.
      var perPick = '';
      if (PERIOD === 'custom' && pf) {
        var moisDispo = availableMonths(sales);
        var optMois = function (sel) {
          return moisDispo.map(function (m) {
            var k = mkey(m.year, m.month);
            return '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + cap(nomMois(k)) +
              (anc && anc.dispo && !anc.dispo[k] ? ' (incomplet)' : '') + '</option>';
          }).reverse().join('');
        };
        perPick = '<div class="pilo-perpick">' +
          '<label>Du <select class="pilo-persel" data-b="du" aria-label="Premier mois">' + optMois(pf.du) + '</select></label>' +
          '<label>au <select class="pilo-persel" data-b="au" aria-label="Dernier mois">' + optMois(pf.au) + '</select></label>' +
        '</div>';
      }
      var header =
        '<div class="pilo-head">' +
          '<div>' +
            '<div class="v2-page-title">Pilotage</div>' +
            '<div class="v2-page-sub" style="margin-bottom:0">' + (pf ? esc(pf.label) : '') + (V2.commFilter ? ' · ' + esc(V2.commFilter) : (opso ? ' · Groupement ' + esc(grpNom()) : equipe ? ' · équipe ' + esc(equipe) : ' · votre tableau de bord commercial')) + '</div>' +
            // Un mois écarté doit se DIRE : sinon l'écran a l'air de couvrir
            // une période qu'il ne couvre pas.
            (PERIOD === 'custom'
              ? (pf && pf.incomplets.length
                ? '<div class="pilo-ecarte">' + ICO('alert', 13) + 'La période contient un mois incomplet (' + esc(pf.incomplets.join(', ')) + ') : ses chiffres sont partiels.</div>'
                : '')
              : (anc && anc.ecartes.length
                ? '<div class="pilo-ecarte">' + ICO('alert', 13) + esc(phraseEcart(anc)) + '</div>'
                : '')) +
          '</div>' +
          '<div style="display:flex;gap:0;flex-wrap:wrap;align-items:center">' + commSeg +
            '<div class="pilo-seg">' + seg('current', 'Dernier mois') + seg('3m', '3 mois') + seg('year', 'Année') + seg('custom', 'Choisir') + '</div>' +
            perPick +
          '</div>' +
        '</div>';

      // ── Mise en page « épurée » : l'essentiel ouvert, le détail replié ──
      // Bloc dépliable (progressive disclosure) : la page s'ouvre calme,
      // Will déplie seulement ce qu'il veut voir. Natif <details> = zéro JS,
      // respecte prefers-reduced-motion, pas de dépendance.
      function disc(title, hint, body, open) {
        if (!body) return '';
        // ⚠️ L'état ouvert/fermé SURVIT au rendu. Sans ça, changer de période —
        // ou toucher une case de la matrice produits — refermait tous les
        // blocs et renvoyait Will en haut de page. « Ça fait revenir en
        // arrière, c'est chiant. »
        if (OUVERTS[title] != null) open = OUVERTS[title];
        return '<details class="pilo-disc" data-disc="' + esc(title) + '"' + (open ? ' open' : '') + '>' +
            '<summary class="pilo-disc-sum">' +
              '<span class="pilo-disc-t">' + esc(title) + '</span>' +
              (hint ? '<span class="pilo-disc-hint">' + esc(hint) + '</span>' : '') +
              '<span class="pilo-disc-chev">' + ICO('chev', 16) + '</span>' +
            '</summary>' +
            '<div class="pilo-disc-body">' + body + '</div>' +
          '</details>';
      }

      // Détail : répartition du CA (mois par mois + génériqueurs)
      // `sales` = V2.commSales() → respecte le périmètre commercial (confidentialité).
      // 04/09/2026, Will : « ça fait doublon [...] mois par mois c'est juste plus
      // précis donc c'est mieux, pas besoin d'avoir de doublons ». Les deux cartes
      // statiques « Répartition par famille / par tranche » ne s'affichent plus que
      // si la carte mois par mois n'a rien à montrer (moins de 2 mois de ventes).
      // 27/10/2026 — génériques et biosimilaires dans deux cartes séparées, comme la fiche officine (choix de Will)
      var gnqCard = V2.generiqueurCard
        ? V2.generiqueurCard(cur, { title: 'Génériques par génériqueur' + (pf ? ' · ' + pf.label : ''), max: 15, type: 'gen' }) +
          V2.generiqueurCard(cur, { title: 'Biosimilaires par laboratoire' + (pf ? ' · ' + pf.label : ''), max: 15, type: 'biosim' })
        : '';
      var repartition = (partsMoisCard
          ? '<div data-reveal>' + partsMoisCard + '</div>'
          : legendeReseau(compare, repereLabel) + '<div class="pilo-grid2" data-reveal>' + famCard + tierCard + '</div>') +
        (gnqCard ? '<div data-reveal style="margin-top:14px">' + gnqCard + '</div>' : '');
      // Détail : classements (top pharmacies + groupements)
      var classements = grpCard ? ('<div class="pilo-grid2" data-reveal>' + topCaCard + grpCard + '</div>') : ('<div data-reveal>' + topCaCard + '</div>');
      // Détail : marché Ameli & pharmacies à relancer
      // Le gisement prend toute la largeur : il porte une liste de produits
      // avec quatre chiffres par ligne, il ne tient pas dans une demi-colonne.
      var marche = (ameliCard || mdlCard)
        ? '<div data-reveal>' + ameliCard + mdlCard + '</div>' : '';

      // Repères pour les intitulés dépliables (aide à la lecture, pas des objectifs)
      var nbGrp = grpList.length;

      // Le marché France (Medic'AM) — hors OPSO, qui a son propre tableau de bord.
      var marcheFr = opso ? '' : buildMarcheFranceCard(cur);

      // ── Mes produits : matrice secteur × catégorie de prix ──────────
      // « Par secteur » (commercial) n'est proposé qu'en vue réseau : un
      // commercial restreint n'a pas à voir le découpage de ses collègues,
      // même agrégé. Le découpage par département, lui, reste toujours
      // disponible — c'est sa propre géographie.
      // Mode OPSO : pas ce bloc.
      // « Mon secteur » = le commercial actuellement regardé. En vue réseau
      // (« Tous »), il n'y a pas de « moi » : le bloc compare alors le réseau
      // entier à la France, sans ligne « les autres ».
      // 15/09/2026 — CE BLOC SUIT LE SÉLECTEUR DE PÉRIODE (Will : « ça n'adapte
      // pas tous les chiffres en dessous »). « Mon secteur » = mes ventes de la
      // période ; « les autres secteurs » = leurs ventes sur les mois de la
      // période où le réseau est AU COMPLET — sur un mois où seuls deux secteurs
      // sont dans le fichier, la ligne comparerait à une poignée de gens. Sans
      // aucun mois complet dans la période, la ligne disparaît et l'écran le dit.
      var monSecteur = V2.commFilter ? String(V2.commFilter) : '';
      var prodInput = monSecteur
        ? cur.concat(reseauPerOk ? reseauPer.filter(function (s) { return s.commercial !== monSecteur; }) : [])
        : cur;
      var produitsCard = opso ? '' : buildProduitsCard(prodInput, monSecteur, pf ? pf.label : '');

      var marcheLink = (V2.pages && V2.pages.marche && !opso)
        ? '<a class="pilo-marche" onclick="V2.go(\'marche\')">' + ICO('spark', 17) +
            '<span><b>Marché &amp; opportunités</b><small>Marché France × vos ventes réseau : où pousser quoi, princeps en stock Intégral.</small></span>' +
            '<span class="pilo-marche-go">Ouvrir ' + ICO('chev', 16) + '</span></a>'
        : '';
      var PS = piloSimple(pf, opso);
      var detailInner =
          marcheLink +
          (opsoSect ? opsoSect.html : '') +
          // ── ESSENTIEL, toujours visible : où j'en suis en un coup d'œil ──
          kpis +
          margeCard +
          chart.html +
          // ── DÉTAIL, replié par défaut : Will déplie au besoin ──
          disc('Répartition de mon chiffre d\'affaires',
               'familles et tranches de prix, mois par mois — en part, en euros ou en boîtes' + (compare ? ', avec le repère du réseau' : ''),
               repartition, false) +
          (produitsCard ? disc('Mes produits',
               'quels produits, dans quel secteur, dans quelle catégorie de prix',
               '<div data-reveal id="pilo-prod-host">' + produitsCard + '</div>', false) : '') +
          (marcheFr ? disc('Le marché France', 'ce que le pays achète de plus, et de moins', '<div data-reveal>' + marcheFr + '</div>', false) : '') +
          disc('Mes pharmacies', (nbActive ? V2.fmtNum(nbActive) + ' officine' + (nbActive > 1 ? 's actives' : ' active') + (pf ? ' ' + (pf.du === pf.au ? 'en ' : 'sur ') + pf.label.charAt(0).toLowerCase() + pf.label.slice(1) : ' sur la période') : '') + (nbGrp >= 2 && !opso ? ' · ' + nbGrp + ' groupements' : ''), classements, false) +   // 11/11/2026 — Façon 1 : « officines actives en <période> »
          // 06/11/2026 — ventes Offilog du mois par commercial, prime, pharmacies à relancer (suit le périmètre choisi ci-dessus)
          (!opso && V2.offVentes ? disc('Offilog', 'chiffre d’affaires du mois, prime, pharmacies à relancer',
               V2.offVentes.bloc({ commFilter: V2.commFilter || '', restreint: !!(myComm && !voitTous), mes: mesComms }), false) : '') +
          (marche ? disc('Le gisement & les pharmacies à relancer',
               'ce que la France achète et pas mes officines, et qui décroche', marche, false) : '');
      var AP = null;
      if (PFM && !opso && pf) {
        try {
          AP = paBuild({ cur: cur, reseauCur: reseauCur, pf: pf, sales: sales, idx: idx, anc: anc, opso: opso, comms: comms, myComm: myComm, voitTous: voitTous, voitAussi: voitAussi, perPick: perPick,
            caCur: caCur, mdlCur: mdlCur, mdlPct: mdlPct, nbActive: nbActive, activeRatio: activeRatio, panier: panier,
            totalCarte: (typeof totalCarte === 'number' ? totalCarte : null), margePct: (typeof margePct === 'number' ? margePct : 0), commsPerim: (typeof commsPerim !== 'undefined' ? commsPerim : null),
            gis: gisData, offCtx: { commFilter: V2.commFilter || '', restreint: !!(myComm && !voitTous), mes: mesComms },
            margeCard: margeCard, decl: decl, declOk: declOk, declMin: DCR ? DCR.REGLAGES.moisMin : 6, declN: (typeof declTout !== 'undefined' && declTout ? declTout.length : 0), declTout: (typeof declTout !== 'undefined' ? declTout : null) });
        } catch (e) { AP = null; if (window.console) console.warn('pilotage-apple', e); }
      }
      if (AP && PA_VAR) {
        // 02/12/2026 soir (Will : « pas 2 mises en forme différentes sur un onglet […] valable pour toute l'app ») : plus de section « Autres outils ».
        // Offilog et le gisement sont devenus des lignes ; retirés de l'écran : le lien « Marché & opportunités » et l'encart « Le marché France » (aucun chiffre à nous).
        root.innerHTML = top + '<div class="v2-wrap pa-wrap">' + AP.html + '</div>';
        AP.lier(root);
      } else if (AP) {
        root.innerHTML = top + '<div class="v2-wrap pa-wrap">' + AP.html +
          '<button type="button" class="ps-det-btn pa-detbtn" aria-expanded="' + (PS_OUVERT ? 'true' : 'false') + '" aria-controls="ps-det"><span><b>Voir tout le détail</b><small>Répartitions, classements, produits, marché France, pharmacies à relancer</small></span>' + ICO('chev', 16) + '</button>' +
          '<div class="ps-det" id="ps-det"' + (PS_OUVERT ? '' : ' hidden') + '>' + (PS.blocVide || '') + detailInner + '</div></div>';   // 12/11/2026 — plus d'en-tête ni de bloc « Moyenne Intégral par client » ici
        AP.lier(root);
      } else {
        root.innerHTML = top +
          '<div class="v2-wrap">' +
            header +
            PS.avant +
            detailInner +
            PS.apres +
          '</div>';
      }

      piloSimpleLier(root);
      if (!opso && V2.offVentes) V2.offVentes.lier(root, { commFilter: V2.commFilter || '', restreint: !!(myComm && !voitTous), mes: mesComms });

      // ── Bind segmented ──
      Array.prototype.forEach.call(root.querySelectorAll('.pilo-segbtn'), function (b) {
        b.onclick = function () {
          if (b.classList.contains('pilo-basebtn')) return;   // géré sans rerendre la page
          if (b.classList.contains('pilo-commbtn')) { V2.commFilter = b.dataset.c || ''; CELL = { t: null }; }
          else {
            PERIOD = b.dataset.p;
            // « Choisir » part de ce qui était affiché, pour qu'on n'ait qu'à ajuster.
            if (PERIOD === 'custom' && PER_DU == null && pf) { PER_DU = pf.du; PER_AU = pf.au; }
          }
          V2.render();
        };
      });
      Array.prototype.forEach.call(root.querySelectorAll('.pilo-persel'), function (s) {
        s.onchange = function () {
          if (s.dataset.b === 'du') PER_DU = +s.value; else PER_AU = +s.value;
          V2.render();
        };
      });

      // ── Classement marge : un commercial cliqué devient le périmètre affiché ──
      Array.prototype.forEach.call(root.querySelectorAll('.pilo-marge-row'), function (a) {
        a.onclick = function () { V2.commFilter = a.dataset.c || ''; CELL = { t: null }; V2.render(); };
      });

      // ── Blocs dépliables : on retient ce que Will laisse ouvert ─────
      Array.prototype.forEach.call(root.querySelectorAll('details.pilo-disc'), function (d) {
        d.addEventListener('toggle', function () { OUVERTS[d.dataset.disc] = d.open; });
      });

      // ── Matrice produits : case, ligne, colonne, remise à zéro ──────
      // ⚠️ ON NE RERENDRE PAS LA PAGE. Un V2.render() complet refermerait les
      // blocs, remonterait en haut, et coûterait un rendu entier pour changer
      // une liste. Seule la carte produits se refait, à sa place.
      // Un deuxième appui sur la même case la relâche : sinon on se retrouve
      // enfermé dans une sélection sans savoir comment en sortir.
      var hote = root.querySelector('#pilo-prod-host');
      function brancherProduits() {
        if (!hote) return;
        Array.prototype.forEach.call(hote.querySelectorAll('button.pilo-cmp-ch'), function (b) {
          b.onclick = function () {
            var nt = +b.dataset.t;
            CELL = { t: (CELL.t === nt ? null : nt) };   // deuxième appui = on relâche
            refaireProduits();
          };
        });
        Array.prototype.forEach.call(hote.querySelectorAll('.pilo-basebtn'), function (b) {
          b.onclick = function () { BASE = b.dataset.base; refaireProduits(); };
        });
        var raz = hote.querySelector('.pilo-prod-raz');
        if (raz) raz.onclick = function () { CELL = { t: null }; refaireProduits(); };
      }
      function refaireProduits() {
        if (!hote) return;
        hote.innerHTML = buildProduitsCard(prodInput, monSecteur, pf ? pf.label : '');
        brancherProduits();
        Array.prototype.forEach.call(hote.querySelectorAll('.pilo-bar-fill'), function (el) {
          el.style.width = (el.dataset.w || 0) + '%';
        });
      }
      brancherProduits();

      // ── Le gisement : filtre par catégorie de prix ──────────────────
      // Il vit dans un dépliable ; grâce à OUVERTS, un V2.render() le laisse
      // ouvert et ne remonte pas la page.
      Array.prototype.forEach.call(root.querySelectorAll('.pilo-gis-chip'), function (b) {
        b.onclick = function () {
          GIS_TIER = b.dataset.gt === '' ? null : +b.dataset.gt;
          V2.render();
        };
      });

      // ── Animate bars at mount ──
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          Array.prototype.forEach.call(root.querySelectorAll('.pilo-bar-fill'), function (el) {
            el.style.width = (el.dataset.w || 0) + '%';
          });
          // jauges (activation OPSO + meters KPI + couverture Ameli)
          Array.prototype.forEach.call(root.querySelectorAll('.opso-gauge-fill,.pilo-kpi-meter-fill'), function (el) {
            el.style.width = (el.dataset.w || 0) + '%';
          });
        });
      });

      // ── Reveal au scroll (respecte prefers-reduced-motion) ──
      var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion:reduce)').matches;
      var revs = root.querySelectorAll('[data-reveal]');
      if (reduce || !('IntersectionObserver' in window)) {
        Array.prototype.forEach.call(revs, function (el) { el.classList.add('in'); });
      } else {
        var io = new IntersectionObserver(function (entries) {
          entries.forEach(function (en) {
            if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
          });
        }, { threshold: 0.12, rootMargin: '0px 0px -40px 0px' });
        Array.prototype.forEach.call(revs, function (el) { io.observe(el); });
      }

      // ── Dépliage : révéler + (re)jouer les barres du contenu à l'ouverture ──
      // Le contenu d'un <details> replié est masqué : l'observer ne le voit pas
      // et les barres ne s'animent pas. On force le rendu propre à la 1ʳᵉ ouverture.
      var _mo = V2.motion;
      Array.prototype.forEach.call(root.querySelectorAll('.pilo-disc'), function (d) {
        d.addEventListener('toggle', function () {
          if (!d.open) return;
          Array.prototype.forEach.call(d.querySelectorAll('[data-reveal]'), function (el) { el.classList.add('in'); });
          // Révélation douce du contenu à l'ouverture (fondu + léger glissé),
          // sans toucher au <details> ni aux barres animées ci-dessous.
          var body = d.querySelector('.pilo-disc-body');
          if (body && _mo && _mo.enter) _mo.enter(body, { y: 6, duration: 260 });
          requestAnimationFrame(function () {
            Array.prototype.forEach.call(d.querySelectorAll('.pilo-bar-fill'), function (el) { el.style.width = (el.dataset.w || 0) + '%'; });
            Array.prototype.forEach.call(d.querySelectorAll('.opso-gauge-fill,.pilo-kpi-meter-fill'), function (el) { el.style.width = (el.dataset.w || 0) + '%'; });
          });
        });
      });

      // ── Count-up des chiffres clés, déclenché à leur arrivée à l'écran ──
      // L'ENTRÉE (fondu + glissé) des blocs est déjà pilotée par l'observer
      // local du pilotage (classe .in, plus haut). On n'ajoute donc AUCUNE 2ᵉ
      // animation d'entrée ici — sinon double mouvement saccadé. Uniquement le
      // count-up (idempotent via data-mo-counted) : grand CA hero + les 3 KPI.
      if (_mo && _mo.inView && _mo.countUp) {
        var heroV = root.querySelector('.pilo-hero-v[data-count]');
        if (heroV) _mo.inView(heroV, function (el) { _mo.countUp(el); });
        var kpis3 = root.querySelector('.pilo-kpis3');
        if (kpis3) _mo.inView(kpis3, function (el) {
          Array.prototype.forEach.call(el.querySelectorAll('.v2-kpi-v.mono'), function (n) { _mo.countUp(n); });
        });
      }

      // ── Graphe 13 mois : les barres POUSSENT depuis la base, en cascade ──
      // Même grammaire que la fiche officine (applyPharmaMotion) : scaleY(0→1)
      // uniquement (transform, jamais height), transform-origin base, une seule
      // passe WAAPI, RM-safe (V2.motion pose l'état final sans animation).
      // On anime les BARRES, pas la carte : son entrée reste gérée par le
      // reveal .in de l'observer local — aucune double animation d'entrée.
      // La pousse des barres est désormais dans chart.bind() → homogène Pilotage ↔ fiche officine.
      if (_mo && _mo.stagger) {
        _mo.stagger(root.querySelectorAll('.pilo-chart .pilo-cbar-v'), { step: 45, y: 4, duration: 260, delay: 220 });
        _mo.stagger(root.querySelectorAll('.pilo-kfs .pilo-kf'), { step: 60, y: 6, duration: 280, delay: 340 });
      }

      // ── Bind chart (sélection de mois + pousse + tooltip) ──
      chart.bind(root);
    }
  };

  // ── Mini bar chart CSS 13 mois ────────────────
  // `anc` (optionnel) = résultat d'ancreComplete() sur le même périmètre. Les
  // mois qu'il a écartés restent DESSINÉS — on ne supprime pas de la donnée —
  // mais en gris, sans variation, et hors de la moyenne, du mois record et du
  // compte des mois actifs. Sinon le graphe affiche « −24 % » juste sous un
  // bandeau qui explique que ce mois-là n'est pas comparable.
  // ⚠️ Sans ce 2ᵉ argument, le comportement est celui d'avant : la fiche
  // officine (v2-pharma.js) appelle cette fonction avec un seul argument.
  // `per` (optionnel, 15/09/2026) = la période choisie ({du, au, label}) : ses
  // mois restent en couleur, les autres s'estompent, et l'encart s'ouvre sur elle.
  function build13MonthChart(sales, anc, per) {
    var dansPer = function (b) { var k = mkey(b.year, b.month); return !!(per && per.du != null && k >= per.du && k <= per.au); };
    injectStyles();   // garantit les styles du chart même hors page Pilotage (ex : fiche officine)
    var months = availableMonths(sales);
    if (!months.length) return { html: '', bind: function () {} };
    var last = months[months.length - 1];
    var lastK = mkey(last.year, last.month);
    var MN = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];   // 11/11/2026 — Façon 1 : plus d'initiale (J = janvier, juin ou juillet ?)
    var cl1V = function (v) { return Math.abs(v) >= 1e6 ? (Math.round(v / 1e5) / 10).toLocaleString('fr-FR') + ' M€' : V2.fmtEur(v); };
    var MNfull = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

    // 13 derniers mois (incl. courant), même sans vente
    var bars = [];
    for (var i = 12; i >= 0; i--) {
      var k = lastK - i;
      var y = Math.floor(k / 12), mo = (k % 12);
      bars.push({ year: y, month: mo + 1, mlabel: MN[mo], full: MNfull[mo], ca: 0 });
    }
    var byK = {};
    bars.forEach(function (b, ix) { byK[mkey(b.year, b.month)] = ix; });
    sales.forEach(function (s) {
      if (!s.month || !s.year) return;
      var ix = byK[mkey(s.year, s.month)];
      if (ix != null) bars[ix].ca += (s.mntNetHt || 0);
    });
    // Retire les mois VIDES en tête (avant le 1er mois avec des ventes) : pas de colonnes fantômes.
    var _f = 0; while (_f < bars.length - 1 && bars[_f].ca <= 0) _f++;
    if (_f > 0) bars = bars.slice(_f);
    // Marque les mois que l'ancre a écartés : présents, mais pas comparables.
    var partiel = 0;
    bars.forEach(function (b) {
      b.partiel = !!(anc && anc.dispo && b.ca > 0 && !anc.dispo[mkey(b.year, b.month)]);
      if (b.partiel) partiel++;
    });
    var maxCa = bars.reduce(function (a, b) { return Math.max(a, b.ca); }, 0) || 1;

    // Repères dérivés des vraies ventes : moyenne (mois actifs), mois record
    var nonEmpty = bars.filter(function (b) { return b.ca > 0 && !b.partiel; });
    var avg = nonEmpty.length ? nonEmpty.reduce(function (a, b) { return a + b.ca; }, 0) / nonEmpty.length : 0;
    var best = null;
    bars.forEach(function (b) { if (b.ca > 0 && !b.partiel && (!best || b.ca > best.ca)) best = b; });

    // Grammaire fiche officine : valeur k€ au-dessus, barre qui pousse depuis
    // la base, mois en dessous. Mois record = seul accent fort ; dernier mois marqué.
    var barsHtml = bars.map(function (b, i) {
      var h = b.ca > 0 ? Math.max(4, b.ca / maxCa * 100) : 0;
      var isLast = (i === bars.length - 1);
      var hot = best && b.year === best.year && b.month === best.month;
      // évolution vs mois précédent (si les deux mois ont des ventes)
      var pc = i > 0 ? bars[i - 1].ca : 0, dchip = '', dtip = '';
      if (b.partiel) {
        dchip = '<span class="pilo-cbar-d part">incomplet</span>';
        dtip = ' · mois incomplet, non comparable';
      } else if (b.ca > 0 && pc > 0 && !bars[i - 1].partiel) {
        var dd = (b.ca - pc) / pc * 100, up = dd >= 0;
        dchip = '<span class="pilo-cbar-d ' + (up ? 'up' : 'dn') + '">' + (up ? '+' : '') + Math.round(dd) + '%</span>';
        dtip = ' · ' + (up ? '▲ +' : '▼ ') + Math.round(dd) + ' % par rapport au mois précédent';
      }
      return '<div class="pilo-cbar' + (hot ? ' pilo-cbar-hot' : '') + (b.partiel ? ' pilo-cbar-part' : '') + (isLast ? ' pilo-cbar-cur' : '') + (dansPer(b) ? ' pilo-cbar-in' : '') + '" data-i="' + i + '" data-tip="' + esc(cap(b.full) + ' ' + b.year + ' · ' + V2.fmtEur(b.ca) + dtip) + '">' +
        '<span class="pilo-cbar-v">' + cl1V(b.ca) + '</span>' + dchip +
        '<div class="pilo-cbar-track">' +
          '<span class="pilo-cbar-fill' + (isLast ? ' cur' : '') + '" style="height:' + h.toFixed(1) + '%"></span>' +
        '</div>' +
        '<span class="pilo-cbar-lbl' + (isLast ? ' on' : '') + '">' + b.mlabel + '</span>' +
      '</div>';
    }).join('');

    // Repères chiffrés sous le graphe (moyenne · meilleur mois · mois actifs),
    // même présentation que le tableau de bord de la fiche officine.
    function kf(l, v) {
      return '<div class="pilo-kf"><span class="pilo-kf-l">' + l + '</span><span class="pilo-kf-v mono">' + v + '</span></div>';
    }
    var kfs =
      '<div class="pilo-kfs">' +
        (avg > 0 ? kf('Moyenne des mois complets', V2.fmtEur(avg) + '<small> par mois</small>') : '') +
        (best ? kf('Meilleur mois', esc(cap(best.full)) + ' · ' + V2.fmtEur(best.ca)) : '') +
        kf('Mois complets', V2.fmtNum(nonEmpty.length) + '<small> sur ' + bars.length + '</small>') +
      '</div>';

    var range = cap(bars[0].full) + ' ' + bars[0].year + ' → ' + cap(bars[bars.length - 1].full) + ' ' + bars[bars.length - 1].year;
    var html =
      '<div class="v2-card pilo-chart-card" data-reveal>' +
        '<div class="pilo-chart-head">' +
          '<div class="v2-card-t">' + ICO('pilo', 17) + 'Évolution du chiffre d’affaires, mois par mois</div>' +
          '<span class="pilo-chart-period">' + esc(range) + ' · ' + bars.length + ' mois' + (partiel ? ', dont ' + partiel + ' incomplet' + (partiel > 1 ? 's' : '') : '') + '</span>' +
        '</div>' +
        '<div class="pilo-readout" id="pilo-readout"></div>' +
        '<div class="pilo-hint">' + (per && per.label ? 'En couleur : ' + esc(per.label) + ' · t' : 'T') + 'ouche un mois pour voir son évolution</div>' +
        '<div class="pilo-chart' + (per && per.du != null ? ' pilo-chart-per' : '') + '" id="pilo-chart">' + barsHtml +
          '<div class="pilo-tip" id="pilo-tip"></div>' +
        '</div>' +
        kfs +
      '</div>';

    function bind(root) {
      // révèle le chart même hors page Pilotage (la fiche n'a pas d'observer data-reveal)
      var card = root.querySelector('.pilo-chart-card'); if (card) card.classList.add('in');
      var tip = root.querySelector('#pilo-tip');
      var chartEl = root.querySelector('#pilo-chart');
      var readout = root.querySelector('#pilo-readout');
      var barEls = root.querySelectorAll('.pilo-cbar');
      if (!chartEl) return;

      // ── Barres qui POUSSENT (homogène Pilotage ↔ fiche officine) ──
      var mo = V2.motion || null;
      if (mo && mo.animate) {
        var fills = root.querySelectorAll('.pilo-chart .pilo-cbar-fill');
        for (var cf = 0; cf < fills.length; cf++) {
          mo.animate(fills[cf], [{ transform: 'scaleY(0)' }, { transform: 'scaleY(1)' }],
            { duration: 460, delay: 120 + Math.min(cf, 12) * 42, easing: mo.ease && mo.ease.out, to: { transform: 'scaleY(1)' } });
        }
      }

      // ── Choisir un mois → encart d'évolution ──
      function selectMonth(i) {
        var b = bars[i]; if (!b) return;
        Array.prototype.forEach.call(barEls, function (el) { el.classList.toggle('sel', (+el.dataset.i) === i); });
        if (!readout) return;
        var prev = i > 0 ? bars[i - 1].ca : 0;
        var evHtml;
        // Un mois incomplet ne se compare à rien : ni au mois d'avant, ni à la
        // moyenne. Afficher « −24 % » sur un mois amputé, c'est inventer une
        // baisse — et l'encart est l'endroit le plus lu du graphe.
        if (b.partiel) {
          evHtml = '<span class="pilo-ro-d mut">mois incomplet · pas de comparaison</span>';
        } else if (b.ca > 0 && prev > 0 && !bars[i - 1].partiel) {
          var up = b.ca >= prev, pct = Math.round(Math.abs((b.ca - prev) / prev * 100));
          evHtml = '<span class="pilo-ro-d ' + (up ? 'up' : 'dn') + '">' + (up ? '▲ +' : '▼ ') + pct + ' % par rapport au mois précédent</span>';
        } else { evHtml = '<span class="pilo-ro-d mut">' + (b.ca > 0 ? 'premier mois' : 'pas de vente') + '</span>'; }
        var avgHtml = (b.ca > 0 && avg > 0 && !b.partiel)
          ? '<span class="pilo-ro-a">' + (b.ca >= avg ? '+' : '−') + Math.round(Math.abs((b.ca - avg) / avg * 100)) + ' % par rapport à la moyenne des mois complets</span>' : '';
        readout.innerHTML = '<span class="pilo-ro-m">' + esc(cap(b.full) + ' ' + b.year) + '</span>' +
          '<span class="pilo-ro-v">' + V2.fmtEur(b.ca) + '</span>' + evHtml + avgHtml;
      }
      Array.prototype.forEach.call(barEls, function (el) {
        el.addEventListener('click', function () { selectMonth(+el.dataset.i); });
      });
      // Défaut = dernier mois COMPLET. À l'ouverture, l'encart doit porter un
      // chiffre comparable ; les mois incomplets restent cliquables.
      var defI = bars.length - 1;
      while (defI > 0 && bars[defI].partiel) defI--;
      if (defI > 0 && bars[defI].ca > 0 && bars[defI - 1].ca > 0 && bars[defI].ca < bars[defI - 1].ca * 0.4) defI = defI - 1;
      // Une période est choisie : l'encart s'ouvre sur son dernier mois.
      for (var pi = bars.length - 1; pi >= 0; pi--) { if (dansPer(bars[pi])) { defI = pi; break; } }
      selectMonth(defI);

      // ── Tooltip au survol (conservé) ──
      if (tip) {
        Array.prototype.forEach.call(barEls, function (el) {
          var show = function () {
            tip.textContent = el.dataset.tip; tip.classList.add('show');
            var cr = chartEl.getBoundingClientRect(), er = el.getBoundingClientRect();
            var x = er.left - cr.left + er.width / 2;
            tip.style.left = Math.min(Math.max(x, 70), cr.width - 70) + 'px';
          };
          el.addEventListener('mouseenter', show);
          el.addEventListener('mouseleave', function () { tip.classList.remove('show'); });
        });
        chartEl.addEventListener('pointerleave', function () { tip.classList.remove('show'); });
      }
    }
    return { html: html, bind: bind };
  }

  // ── Styles spécifiques pilotage (one-time) ────
  function injectStyles() {
    if (document.getElementById('pilo-styles')) return;
    var css =
      // ── Voix data (signature n°1) : tout chiffre mono, tabular, aligné ──
      '.pilo-vals .mono,.pilo-fam-v .mono,.pilo-rank,.pilo-cbar-lbl,.pilo-cbar-v,.pilo-kf-v,.pilo-chart-period,.pilo-tier-meta,.pilo-tip,.opso-chip-n,.opso-perim-nums .mono,.opso-gauge-labels .mono{font-feature-settings:"tnum" 1,"lnum" 1;font-variant-numeric:tabular-nums lining-nums;letter-spacing:-.02em}' +
      '.pilo-vals .v2-row-val,.pilo-vals .v2-row-meta{font-variant-numeric:tabular-nums lining-nums}' +
      '.pilo-head{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap;margin-bottom:22px}' +
      '.pilo-seg{display:inline-flex;flex-wrap:wrap;gap:3px;background:var(--card);border:1px solid var(--line);border-radius:13px;padding:4px;box-shadow:var(--sh-1)}' +'@media(max-width:560px){.pilo-head>div:last-child{width:100%}.pilo-seg{width:100%;justify-content:flex-start}}' +
      '.pilo-segbtn{border:none;background:transparent;border-radius:9px;padding:8px 15px;font-family:var(--font);font-size:13px;font-weight:600;color:var(--muted);cursor:pointer;transition:.18s var(--ease);white-space:nowrap}' +
      '.pilo-segbtn:hover{color:var(--ip-ink)}' +
      '.pilo-segbtn.on{background:var(--ip-blue);color:#fff;box-shadow:0 2px 8px rgba(var(--grp-bleu-0050e6-rgb,0,80,230),.28)}' +
      '.pilo-grid2{display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:14px}' +
      '@media(max-width:820px){.pilo-grid2{grid-template-columns:1fr}}' +
      // ── HERO KPI (CA net = héros) ─────────────────
      '.pilo-hero{position:relative;display:flex;align-items:center;justify-content:space-between;gap:24px;flex-wrap:wrap;' +
        'background:linear-gradient(120deg,color-mix(in srgb,var(--ip-blue) 6%,var(--card)),var(--card) 62%);' +
        'border:1px solid color-mix(in srgb,var(--ip-blue) 20%,var(--line));border-radius:var(--r-card);' +
        'padding:24px 26px;margin-bottom:14px;box-shadow:var(--sh-2);overflow:hidden}' +
      '.pilo-hero::before{content:"";position:absolute;left:0;top:0;bottom:0;width:4px;' +
        'background:linear-gradient(180deg,var(--ip-blue),var(--ip-blue-d))}' +
      '.pilo-hero-main{min-width:0}' +
      '.pilo-hero-l{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:700}' +
      '.pilo-hero-v{font-family:var(--mono);font-size:clamp(34px,6vw,46px);font-weight:700;letter-spacing:-.035em;line-height:1.02;margin-top:8px;color:var(--ip-ink);font-variant-numeric:tabular-nums}' +
      '.pilo-hero-delta{margin-top:8px}.pilo-hero-delta .v2-kpi-d{font-size:13px}' +
      '.pilo-hero-trend{flex-shrink:0;text-align:right}' +
      '.pilo-hero-trend-t{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--muted-2);font-weight:700;margin-bottom:6px}' +
      '@media(max-width:560px){.pilo-hero{padding:20px 20px}.pilo-hero-trend{text-align:left}.pilo-hero .pilo-spark{width:100%}}' +
      // sparklines
      '.pilo-spark{display:block;overflow:visible}' +
      '.pilo-spark-line{stroke-dasharray:520;stroke-dashoffset:520;animation:pilo-draw 1s var(--mo-ease-in) forwards}' +
      '@keyframes pilo-draw{to{stroke-dashoffset:0}}' +
      // KPI secondaires : 3 colonnes + mini-jauge
      '.pilo-kpis3{grid-template-columns:repeat(3,1fr)}' +
      '@media(max-width:720px){.pilo-kpis3{grid-template-columns:1fr}}' +
      '.pilo-kpis3 .v2-kpi{display:flex;flex-direction:column}' +
      '.pilo-kpi-meter{height:5px;border-radius:999px;background:var(--surf-sunken);overflow:hidden;margin-top:10px;box-shadow:inset 0 1px 1px rgba(16,19,28,.05)}' +
      '.pilo-kpi-meter-fill{display:block;height:100%;border-radius:999px;transition:width var(--mo-dur) var(--mo-ease-in)}' +
      // reveal au scroll
      '[data-reveal]{opacity:0;transform:translateY(14px);transition:opacity .5s var(--mo-ease-in),transform .5s var(--mo-ease-in)}' +
      '[data-reveal].in{opacity:1;transform:none}' +
      '@media(prefers-reduced-motion:reduce){[data-reveal]{opacity:1;transform:none;transition:none}.pilo-spark-line{animation:none;stroke-dashoffset:0}}' +
      '.pilo-rank{color:var(--muted-2);font-size:12px;width:18px;flex-shrink:0;text-align:center}' +
      '.pilo-vals{text-align:right;flex-shrink:0}' +
      // progress bars (horizontales) — track creux, signature de profondeur par ton
      '.pilo-bar{margin-top:6px;height:5px;border-radius:999px;background:var(--surf-sunken);overflow:hidden;box-shadow:inset 0 1px 1px rgba(16,19,28,.05)}' +
      '.pilo-bar-fill{display:block;height:100%;border-radius:999px;transition:width var(--mo-dur) var(--mo-ease-in)}' +
      // familles
      '.pilo-fam{margin-bottom:15px}.pilo-fam:last-child{margin-bottom:2px}' +
      '.pilo-fam-top{display:flex;align-items:center;justify-content:space-between;margin-bottom:5px;font-size:13.5px}' +
      '.pilo-fam-l{display:flex;align-items:center;gap:8px;font-weight:600;min-width:0;flex:1}' +
      '.pilo-fam-ico{display:inline-flex;align-items:center}' +
      // `flex:none` + `nowrap` : sans eux, « 4,33 – 468 € · intermédiaires »
      // poussait le « € » de sa valeur à la ligne suivante sur iPhone.
      '.pilo-fam-v{display:flex;align-items:baseline;gap:9px;flex:none;white-space:nowrap}' +
      '.pilo-fam-pct{font-size:12px;color:var(--muted)}' +
      // ── Repère réseau sur la barre + ligne d'écart ─────────────
      '.pilo-legende{font-size:12px;line-height:1.45;color:var(--muted);margin:0 0 14px;max-width:52ch}' +
      '.pilo-legende-vide{color:var(--c-amber-txt,#9A5B12);font-weight:600}' +
      '.pilo-bar{position:relative}' +
      '.pilo-bar.cmp{height:8px}' +
      // Le trait « réseau ». Pas de backdrop-filter, pas de mix-blend : il doit
      // rester visible sur la barre pleine comme sur le fond creux, sous Safari.
      '.pilo-ref{position:absolute;top:0;bottom:0;width:2px;border-radius:2px;background:var(--ip-ink);opacity:.55;transform:translateX(-1px);pointer-events:none}' +
      '.pilo-ecart{font-weight:700;letter-spacing:-.01em}' +
      '.pilo-ecart.up{color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-ecart.dn{color:var(--c-rose-txt,#C7283D)}' +
      // ── Marge produits pour l'entreprise ─────────────────────
      '.pilo-marge{margin-bottom:14px}' +
      '.pilo-marge-sub{font-size:12px;color:var(--muted);margin-top:3px}' +
      '.pilo-marge-total{text-align:right;flex:none}' +
      '.pilo-marge-v{display:block;font-size:clamp(24px,4vw,30px);font-weight:700;letter-spacing:-.03em;line-height:1.05;color:var(--ip-ink)}' +
      '.pilo-marge-pct{display:block;font-size:12px;color:var(--muted);margin-top:4px}' +
      '.pilo-marge-body{display:grid;grid-template-columns:1fr 1fr;gap:22px;padding:4px 20px 18px}' +
      '@media(max-width:820px){.pilo-marge-body{grid-template-columns:1fr;gap:14px}}' +
      '.pilo-marge-d{display:block;font-weight:500;font-size:12px;color:var(--muted);margin-top:1px}' +
      '.pilo-marge-rows-t{font-size:12px;text-transform:uppercase;letter-spacing:.07em;color:var(--muted);font-weight:700;margin-bottom:4px}' +
      '.pilo-marge-rows .v2-row{padding-left:0;padding-right:0}' +
      '.pilo-marge-partiel{font-weight:500;font-size:12px;color:var(--c-amber-txt,#9A5B12)}' +
      '@media(max-width:560px){.pilo-marge-boites{display:none}}' +
      '.pilo-ecart.eq{color:var(--muted)}' +
      // ── Mois écarté (fichier de ventes arrêté en cours de mois) ─
      '.pilo-ecarte{display:flex;align-items:center;gap:6px;margin-top:8px;font-size:12px;font-weight:600;color:var(--c-amber-txt,#9A5B12)}' +
      '.pilo-perpick{display:flex;flex-wrap:wrap;gap:8px 12px;align-items:center;justify-content:flex-end;width:100%;margin-top:8px}' +
      '.pilo-perpick label{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--muted)}' +
      '.pilo-persel{font-family:var(--font);font-size:16px;font-weight:600;color:var(--ip-ink);background:var(--card);border:1px solid var(--line);border-radius:10px;padding:0 32px 0 12px;height:44px;' +
        // Safari ignore la hauteur d'un <select> natif : apparence retirée, flèche redessinée.
        '-webkit-appearance:none;appearance:none;background-image:url("data:image/svg+xml,%3Csvg xmlns=%27http://www.w3.org/2000/svg%27 width=%2712%27 height=%278%27%3E%3Cpath d=%27M1 1l5 5 5-5%27 fill=%27none%27 stroke=%27%23737A8C%27 stroke-width=%271.8%27/%3E%3C/svg%3E");background-repeat:no-repeat;background-position:right 12px center}' +
      '.pilo-ecarte svg{flex-shrink:0}' +
      // ── Le marché France ───────────────────────────────────────
      '.pilo-mf{padding:18px 20px}' +
      '.pilo-mf-expo{display:flex;flex-wrap:wrap;gap:6px 22px;margin:2px 0 18px;font-size:13px;color:var(--ip-ink-2);line-height:1.5}' +
      '.pilo-mf-expo b{font-variant-numeric:tabular-nums lining-nums;font-weight:800}' +
      '.pilo-mf-expo b.up{color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-mf-expo b.dn{color:var(--c-rose-txt,#C7283D)}' +
      '.pilo-mf-src{display:flex;align-items:center;gap:6px;font-size:12px;font-weight:700;color:var(--muted);margin-bottom:12px}' +
      // ⚠️ `min-width:0` sur les colonnes : sans lui, une désignation produit
      // sans espace (« EFFERALGANMED 1000MG C.EFFV T8 ») pousse la colonne
      // au-delà de sa part et la valeur de droite sort de la carte.
      '.pilo-mf-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 26px}' +
      '.pilo-mf-col{min-width:0}' +
      '@media(max-width:900px){.pilo-mf-grid{grid-template-columns:1fr;gap:22px}}' +
      '.pilo-mf-h{display:flex;align-items:flex-end;justify-content:space-between;gap:10px;font-size:13px;font-weight:800;letter-spacing:-.01em;padding-bottom:9px;margin-bottom:4px;border-bottom:2px solid var(--line-strong)}' +
      '.pilo-mf-h-moi{flex:none;font-size:12px;font-weight:700;color:var(--muted);text-align:right;letter-spacing:0}' +
      '.pilo-mf-h-moi small{display:block;font-size:12px;font-weight:500;color:var(--muted-2);margin-top:1px}' +
      '.pilo-mf-h small{display:block;font-size:12px;font-weight:500;color:var(--muted);margin-top:2px;letter-spacing:0}' +
      '.pilo-mf-h.up{border-bottom-color:color-mix(in srgb,#0F7A52 45%,transparent);color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-mf-h.dn{border-bottom-color:color-mix(in srgb,#C7283D 45%,transparent);color:var(--c-rose-txt,#C7283D)}' +
      '.pilo-mf-row{display:flex;align-items:flex-start;gap:11px;padding:10px 0;border-bottom:1px solid var(--line-2)}' +
      '.pilo-mf-row:last-child{border-bottom:none}' +
      '.pilo-mf-pct{flex:none;width:74px;font-size:12.5px;font-weight:800;padding-top:1px;letter-spacing:-.02em}' +
      '.pilo-mf-pct.up{color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-mf-pct.dn{color:var(--c-rose-txt,#C7283D)}' +
      '.pilo-mf-main{flex:1;min-width:0}' +
      '.pilo-mf-nom{display:block;font-size:13px;font-weight:600;color:var(--ip-ink);line-height:1.3;overflow-wrap:anywhere}' +
      '.pilo-mf-meta{display:block;font-size:12px;color:var(--muted-2);margin-top:3px}' +
      '.pilo-mf-stk{display:inline-block;margin-left:7px;padding:1px 6px;border-radius:999px;background:color-mix(in srgb,var(--ip-blue) 9%,transparent);color:var(--ip-blue);font-weight:700;letter-spacing:0}' +
      '.pilo-mf-moi{flex:none;text-align:right;min-width:92px}' +
      '.pilo-mf-moi b{display:block;font-size:13px;font-weight:700;color:var(--ip-ink);letter-spacing:-.02em}' +
      '.pilo-mf-moi b.zero{font-size:12px;font-weight:600;color:var(--c-amber-txt,#9A5B12)}' +
      '.pilo-mf-moi small{display:block;font-size:12px;color:var(--muted-2);margin-top:2px}' +
      '.pilo-mf-more{margin-top:6px}' +
      '.pilo-mf-more>summary{display:flex;align-items:center;min-height:44px;cursor:pointer;list-style:none;font-size:12.5px;font-weight:700;color:var(--ip-blue)}' +
      '.pilo-mf-more>summary::-webkit-details-marker{display:none}' +
      '.pilo-mf-note{margin-top:16px;padding-top:13px;border-top:1px solid var(--line);font-size:12px;line-height:1.55;color:var(--muted-2)}' +
      '@media(max-width:480px){.pilo-mf-pct{width:64px;font-size:12px}.pilo-mf-moi{min-width:76px}}' +
      // ── Comparatif « mon secteur / les autres / la France » ────
      '.pilo-prod{padding:18px 20px}' +
      '.pilo-prod-h{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:10px}' +
      '.pilo-prod-t{display:flex;align-items:center;gap:8px;font-size:15px;font-weight:800;letter-spacing:-.01em;color:var(--ip-ink)}' +
      '.pilo-axeseg{box-shadow:none}' +
      '.pilo-axebtn,.pilo-basebtn{padding:6px 12px;font-size:12.5px}' +
      // Le tableau défile DANS son cadre : la page, elle, ne défile jamais
      // latéralement — c'est la règle iPhone.
      '.pilo-cmp-wrap{overflow-x:auto;-webkit-overflow-scrolling:touch;margin:0 -4px;padding:0 4px}' +
      '.pilo-cmp{min-width:520px}' +
      '.pilo-cmp-r{display:grid;grid-template-columns:150px repeat(var(--cols),1fr);gap:5px;align-items:stretch;margin-bottom:5px}' +
      '.pilo-cmp-head{margin-bottom:7px}' +
      '.pilo-cmp-h{display:flex;flex-direction:column;justify-content:center;gap:1px;padding:6px 9px 6px 0;min-width:0}' +
      '.pilo-cmp-hn{font-size:13px;font-weight:800;color:var(--ip-ink);letter-spacing:-.01em}' +
      '.pilo-cmp-hs{font-size:12px;color:var(--muted-2)}' +
      '.pilo-cmp-hv{font-size:12px;color:var(--muted);font-weight:700;margin-top:2px}' +
      '.pilo-cmp-ch{display:flex;flex-direction:column;align-items:flex-start;gap:2px;padding:6px 8px;border:1px solid transparent;border-radius:9px;background:transparent;font-family:var(--font);cursor:pointer;text-align:left;min-height:44px;justify-content:center;transition:background .15s var(--ease),border-color .15s var(--ease)}' +
      '.pilo-cmp-ch:hover{background:var(--card-2);border-color:var(--line)}' +
      '.pilo-cmp-ch.vise{background:var(--halo);border-color:color-mix(in srgb,var(--ip-blue) 26%,transparent)}' +
      '.pilo-mx-dot{width:8px;height:8px;border-radius:3px;flex-shrink:0}' +
      '.pilo-mx-cl{font-size:12px;font-weight:700;color:var(--ip-ink);white-space:nowrap}' +
      '.pilo-mx-cs{font-size:12px;color:var(--muted-2);white-space:nowrap}' +
      '.pilo-cmp-c{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-height:52px;padding:6px;border:1px solid var(--line);border-radius:10px;transition:opacity .15s var(--ease)}' +
      '.pilo-cmp-c.pale{opacity:.34}' +
      '.pilo-cmp-c.fort{border-color:color-mix(in srgb,var(--ip-blue) 26%,var(--line))}' +
      '.pilo-cmp-p{font-size:14px;font-weight:800;color:var(--ip-ink);letter-spacing:-.02em}' +
      '.pilo-cmp-e{font-size:12px;font-weight:700}' +
      '.pilo-cmp-e.up{color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-cmp-e.dn{color:var(--c-rose-txt,#C7283D)}' +
      // La ligne France est la référence : trait plein au-dessus, jamais un accent de couleur.
      '.pilo-cmp-r.fr{margin-top:9px;padding-top:9px;border-top:1px solid var(--line-strong)}' +
      '.pilo-cmp-r.fr .pilo-cmp-p{color:var(--muted)}' +
      // séparateur + liste produits
      '.pilo-prod-sep{display:flex;align-items:baseline;gap:10px;flex-wrap:wrap;margin:20px 0 4px;padding-top:15px;border-top:1px solid var(--line)}' +
      '.pilo-prod-lt{font-size:13.5px;font-weight:800;color:var(--ip-ink);letter-spacing:-.01em}' +
      '.pilo-prod-lc{font-size:12px;color:var(--muted);flex:1}' +
      '.pilo-prod-raz{border:1px solid var(--line);background:var(--card);border-radius:9px;padding:6px 11px;font-family:var(--font);font-size:12px;font-weight:700;color:var(--ip-blue);cursor:pointer;min-height:32px}' +
      '.pilo-prod-raz:hover{border-color:var(--ip-blue)}' +
      '.pilo-pr{display:flex;align-items:flex-start;gap:11px;padding:11px 0;border-bottom:1px solid var(--line-2)}' +
      '.pilo-pr:last-child{border-bottom:none}' +
      '.pilo-pr-main{flex:1;min-width:0}' +
      '.pilo-pr-n{font-size:13.5px;font-weight:600;color:var(--ip-ink);line-height:1.3;overflow-wrap:anywhere}' +
      '.pilo-pr-n small{display:block;font-size:12px;font-weight:500;color:var(--c-amber-txt,#9A5B12);margin-top:1px}' +
      '.pilo-pr-anon{font-weight:700;color:var(--muted)}' +
      '.pilo-pr-meta{display:flex;flex-wrap:wrap;align-items:center;gap:4px 12px;margin-top:6px;font-size:12px;color:var(--muted-2)}' +
      '.pilo-pr-tag{display:inline-flex;align-items:center;gap:5px;font-weight:700}' +
      '.pilo-pr-fr{font-weight:700;cursor:help}' +
      '.pilo-prod-reste{margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:12px;line-height:1.5;color:var(--muted-2)}' +
      '.pilo-pr-fr.up{color:var(--c-mint-txt,#0F7A52)}' +
      '.pilo-pr-fr.dn{color:var(--c-rose-txt,#C7283D)}' +
      '@media(max-width:560px){.pilo-prod{padding:16px 14px}.pilo-cmp-r{grid-template-columns:118px repeat(var(--cols),1fr)}}' +
      // ── Le gisement ────────────────────────────────────────────
      '.pilo-gis-chips{display:flex;flex-wrap:wrap;gap:7px;margin:0 0 16px}' +
      '.pilo-gis-chip{display:inline-flex;align-items:center;gap:7px;min-height:36px;padding:6px 12px;border:1px solid var(--line);border-radius:999px;background:var(--card);font-family:var(--font);font-size:12px;font-weight:700;color:var(--ip-ink);cursor:pointer;transition:border-color .15s var(--ease),background .15s var(--ease)}' +
      '.pilo-gis-chip:hover{border-color:color-mix(in srgb,var(--ip-blue) 40%,transparent)}' +
      '.pilo-gis-chip.on{background:var(--halo);border-color:color-mix(in srgb,var(--ip-blue) 34%,transparent)}' +
      '.pilo-gis-chipv{font-size:12px;color:var(--muted);font-weight:700}' +
      '.pilo-gis-ok{color:var(--c-mint-txt,#0F7A52);font-weight:700}' +
      '.pilo-gis-neuf{color:var(--c-amber-txt,#9A5B12);font-weight:700}' +
      '.pilo-gis-note{margin-top:16px;padding:13px 20px 16px;border-top:1px solid var(--line);font-size:12px;line-height:1.55;color:var(--muted-2)}' +
      '.pilo-gis-note b{color:var(--muted);font-weight:800}' +
      // Même retrait de 20 px que le titre et la note : rien ne touche le bord de la carte.
      '.pilo-gis .pilo-legende{margin:14px 20px}' +
      '.pilo-gis .pilo-gis-chips,.pilo-gis .opso-gauge-track,.pilo-gis .opso-gauge-labels{margin-left:20px;margin-right:20px}' +
      '.pilo-gis .opso-gauge-labels{gap:12px}' +
      '.pilo-gis .opso-gauge-labels>span:first-child{white-space:nowrap}' +
      '.pilo-gis .pilo-pr{padding-left:20px;padding-right:20px}' +
      // Carte « Pharmacies en baisse » : à écran étroit le nom passe sur 2 lignes au plus (au lieu d'une ligne coupée par « … »).
      '@media(max-width:640px){.pilo-bs-row .v2-row-name{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;white-space:normal;overflow-wrap:break-word}}' +
      // tranches de prix
      // Mois incomplet : dessiné, mais visiblement mis de côté (gris, hachuré).
      '.pilo-cbar-part .pilo-cbar-fill{background:var(--line-strong)!important;background-image:repeating-linear-gradient(45deg,rgba(255,255,255,.55) 0 3px,transparent 3px 6px)}' +
      '.pilo-cbar-part .pilo-cbar-v,.pilo-cbar-part .pilo-cbar-lbl{color:var(--muted-2)}' +
      '.pilo-chart-per .pilo-cbar:not(.pilo-cbar-in) .pilo-cbar-fill{opacity:.3}' +
      '.pilo-cbar-d.part{color:var(--muted-2);background:var(--card-2);font-weight:600}' +
      '.pilo-tier-dot{display:inline-block;width:9px;height:9px;border-radius:3px;flex-shrink:0}' +
      '.pilo-fam-l{flex-wrap:wrap;gap:4px 8px}' +
      '.pilo-tier-lbl{white-space:nowrap}' +
      '.pilo-tier-sub{color:var(--muted);font-weight:500;font-size:12px;white-space:nowrap}' +
      '.pilo-tier-meta{font-size:12px;color:var(--muted-2);margin-top:4px}' +
      '.pilo-ameli-sub{font-size:12px;font-weight:600;color:var(--muted);margin-bottom:10px;letter-spacing:.005em}' +
      // ── Blocs dépliables (progressive disclosure) : le détail reste calme et rangé ──
      '.pilo-marche{display:flex;align-items:center;gap:12px;margin-top:var(--sp-4,16px);padding:14px 16px;border:1px solid var(--line);border-radius:var(--r-card,14px);background:var(--card);box-shadow:var(--sh-1);cursor:pointer;text-decoration:none;color:inherit;transition:border-color .15s,transform .15s}' +
      '.pilo-marche:hover{border-color:var(--ip-blue,#0057FF);transform:translateY(-1px)}' +
      '.pilo-marche>svg:first-child{color:var(--ip-blue,#0057FF);flex-shrink:0}' +
      '.pilo-marche span:nth-child(2){flex:1;min-width:0}' +
      '.pilo-marche b{display:block;font-size:14.5px;font-weight:700}' +
      '.pilo-marche small{display:block;font-size:13px;color:var(--muted);margin-top:2px;line-height:1.4}' +
      '.pilo-marche-go{display:inline-flex;align-items:center;gap:3px;font-size:13px;font-weight:700;color:var(--ip-blue,#0057FF);white-space:nowrap}' +
      '.pilo-disc{margin-top:var(--sp-4);border:1px solid var(--line);border-radius:var(--r-card);background:var(--card);box-shadow:var(--sh-1);overflow:hidden}' +
      '.pilo-disc[open]{box-shadow:var(--sh-2)}' +
      '.pilo-disc-sum{display:flex;align-items:center;gap:12px;padding:17px 20px;cursor:pointer;list-style:none;user-select:none;transition:background .16s var(--ease)}' +
      '.pilo-disc-sum::-webkit-details-marker{display:none}' +
      '.pilo-disc-sum:hover{background:var(--card-2)}' +
      '.pilo-disc-t{font-size:15px;font-weight:700;color:var(--ip-ink);letter-spacing:-.01em}' +
      '.pilo-disc-hint{font-size:12.5px;color:var(--muted);font-weight:500;flex:1;min-width:0}' +
      '.pilo-disc-chev{margin-left:auto;color:var(--muted-2);display:inline-flex;flex-shrink:0;transition:transform .2s var(--mo-ease-soft)}' +
      '.pilo-disc[open] .pilo-disc-chev{transform:rotate(90deg)}' +
      '.pilo-disc-body{padding:2px 20px 20px}' +
      '@media(max-width:560px){.pilo-disc-hint{flex:0 0 100%;order:3}.pilo-disc-sum{flex-wrap:wrap;gap:4px 10px}.pilo-disc-body{padding:2px 14px 16px}}' +
      '@media(prefers-reduced-motion:reduce){.pilo-disc-chev{transition:none}}' +
      // ── Chart 13 mois : la pièce maîtresse (grammaire fiche officine) ──
      '.pilo-chart-card{padding:20px 22px 18px;margin-bottom:14px}' +
      '@media(max-width:640px){.pilo-chart-card{padding:16px 14px}}' +
      '.pilo-chart-head{display:flex;align-items:baseline;justify-content:space-between;gap:12px;flex-wrap:wrap;margin-bottom:18px}' +
      '.pilo-chart-period{font-size:12px;color:var(--muted);font-weight:600;white-space:nowrap}' +
      // ── Encart d\'évolution du mois choisi (sélection sur le graphe) ──
      '.pilo-readout{display:flex;align-items:center;flex-wrap:wrap;gap:8px 13px;margin:14px 0 4px;padding:11px 15px;background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-md)}' +
      '.pilo-ro-m{font-size:13.5px;font-weight:800;color:var(--ip-ink);letter-spacing:-.01em;text-transform:capitalize}' +
      '.pilo-ro-v{font-size:16px;font-weight:800;color:var(--ip-blue);font-variant-numeric:tabular-nums}' +
      '.pilo-ro-d{font-size:12px;font-weight:800;display:inline-flex;align-items:center;gap:4px;padding:3px 10px;border-radius:999px}' +
      '.pilo-ro-d.up{color:var(--c-mint-txt,#0F7A52);background:color-mix(in srgb,#0F7A52 12%,transparent)}' +
      '.pilo-ro-d.dn{color:var(--c-rose-txt,#C7283D);background:color-mix(in srgb,#C7283D 12%,transparent)}' +
      '.pilo-ro-d.mut{color:var(--muted);background:var(--card)}' +
      '.pilo-ro-a{margin-left:auto;font-size:12px;font-weight:700;color:var(--muted);font-variant-numeric:tabular-nums}' +
      '.pilo-hint{font-size:12px;color:var(--muted-2,#9AA1B2);font-weight:600;margin:0 0 8px 2px}' +
      '.pilo-cbar{cursor:pointer;transition:transform .15s var(--ease)}' +
      '.pilo-cbar:hover{transform:translateY(-2px)}' +
      '.pilo-cbar.sel .pilo-cbar-track{box-shadow:0 0 0 2px var(--ip-blue),0 0 0 5px color-mix(in srgb,var(--ip-blue) 16%,transparent)}' +
      '.pilo-cbar.sel .pilo-cbar-lbl{color:var(--ip-blue);font-weight:800}' +
      '.pilo-cbar.sel .pilo-cbar-v{color:var(--ip-blue)}' +
      '.pilo-chart{position:relative;display:flex;align-items:flex-end;gap:8px;height:196px}' +
      '@media(max-width:640px){.pilo-chart{gap:5px;height:168px}}' +
      '.pilo-cbar{flex:1;display:flex;flex-direction:column;align-items:center;gap:6px;height:100%;cursor:default;min-width:0}' +
      '.pilo-cbar-v{font-size:12px;font-weight:700;color:var(--muted);white-space:nowrap}' +
      '.pilo-cbar-d{font-size:12px;font-weight:800;line-height:1;white-space:nowrap;margin-top:1px}' +
      '.pilo-cbar-d.up{color:#0F7A52}.pilo-cbar-d.dn{color:#E0556E}' +
      '@media(max-width:640px){.pilo-cbar-d{display:none}}' +
      '@media(max-width:640px){.pilo-cbar-v{visibility:hidden}.pilo-cbar-hot .pilo-cbar-v,.pilo-cbar-cur .pilo-cbar-v{visibility:visible}}' +
      '.pilo-cbar-track{flex:1;width:100%;max-width:40px;display:flex;align-items:flex-end;background:var(--line-2);border-radius:8px 8px 3px 3px;overflow:hidden}' +
      '.pilo-cbar-fill{display:block;width:100%;border-radius:8px 8px 3px 3px;transform-origin:50% 100%;' +
        'background:linear-gradient(180deg,color-mix(in srgb,var(--ip-blue) 46%,#fff),color-mix(in srgb,var(--ip-blue) 78%,#fff));transition:background .18s var(--ease)}' +
      '.pilo-cbar:hover .pilo-cbar-fill{background:linear-gradient(180deg,color-mix(in srgb,var(--ip-blue) 62%,#fff),var(--ip-blue))}' +
      /* dernier mois : accent soutenu + libellé bleu */
      '.pilo-cbar-fill.cur{background:linear-gradient(180deg,color-mix(in srgb,var(--ip-blue) 80%,#fff),var(--ip-blue))}' +
      /* mois record : SEUL accent fort du graphe (hiérarchie calme) */
      '.pilo-cbar-hot .pilo-cbar-fill,.pilo-cbar-hot:hover .pilo-cbar-fill{background:linear-gradient(180deg,var(--ip-blue),var(--ip-blue-d));box-shadow:0 2px 8px color-mix(in srgb,var(--ip-blue) 32%,transparent)}' +
      '.pilo-cbar-hot .pilo-cbar-v{color:var(--ip-blue);font-weight:800}' +
      '.pilo-cbar-hot .pilo-cbar-lbl{color:var(--ip-ink);font-weight:700}' +
      '@media(prefers-reduced-motion:reduce){.pilo-bar-fill,.opso-gauge-fill,.pilo-kpi-meter-fill{transition:none}}' +
      '.pilo-cbar-lbl{font-size:12px;color:var(--muted);font-weight:600;font-family:var(--mono);font-variant-numeric:tabular-nums}' +
      '.pilo-cbar-lbl.on{color:var(--ip-blue);font-weight:700}' +
      /* repères dérivés sous le graphe (moyenne · meilleur mois · mois actifs) */
      '.pilo-kfs{display:flex;gap:10px;flex-wrap:wrap;margin-top:16px;padding-top:14px;border-top:1px dashed var(--line)}' +
      '.pilo-kf{flex:1;min-width:110px;background:var(--card-2);border:1px solid var(--line);border-radius:var(--r-md);padding:9px 12px}' +
      '.pilo-kf-l{display:block;font-size:12px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);white-space:nowrap}' +
      '.pilo-kf-v{display:block;font-size:14.5px;font-weight:800;letter-spacing:-.01em;margin-top:3px;color:var(--ip-ink)}' +
      '.pilo-kf-v small{font-size:13px;color:var(--muted);font-weight:600}' +
      '.pilo-tip{position:absolute;top:-6px;transform:translateX(-50%);background:var(--ip-ink);color:#fff;font-size:13px;font-weight:600;' +
        'padding:7px 11px;border-radius:9px;white-space:nowrap;pointer-events:none;opacity:0;transition:opacity .15s;box-shadow:var(--sh-pop);z-index:5;font-family:var(--font);font-variant-numeric:tabular-nums}' +
      '.pilo-tip.show{opacity:1}' +
      // ── OPSO section ──────────────────────────────
      '.opso-section{margin-bottom:10px}' +
      '.opso-section-head{display:flex;align-items:center;gap:8px;font-size:12px;text-transform:uppercase;letter-spacing:.07em;' +
        'font-weight:700;color:var(--ip-blue);margin-bottom:14px;padding:0 2px}' +
      '.opso-act-body{display:flex;flex-direction:column;gap:18px}' +
      '.opso-gauge-track{height:10px;border-radius:999px;background:var(--surf-sunken);overflow:hidden;margin-bottom:8px;box-shadow:inset 0 1px 2px rgba(16,19,28,.06)}' +
      '.opso-gauge-fill{height:100%;border-radius:999px;background:linear-gradient(90deg,var(--ip-blue),var(--ip-blue-d));transition:width var(--mo-dur) var(--mo-ease-in)}' +
      '.opso-gauge-labels{display:flex;align-items:center;justify-content:space-between}' +
      '.opso-act-chips{display:flex;gap:12px;flex-wrap:wrap}' +
      '.opso-chip-stat{flex:1;min-width:80px;background:var(--card-2);border:1px solid var(--line);border-radius:14px;padding:14px 16px;text-align:center}' +
      '.opso-chip-stat.active{border-color:color-mix(in srgb,var(--ip-blue) 30%,var(--line));background:color-mix(in srgb,var(--ip-blue) 5%,var(--card))}' +
      '.opso-chip-stat.prospect{border-color:color-mix(in srgb,var(--c-amber) 30%,var(--line));background:color-mix(in srgb,var(--c-amber) 5%,var(--card))}' +
      '.opso-chip-n{font-size:26px;font-weight:700;letter-spacing:-.03em;color:var(--ip-ink)}' +
      '.opso-chip-l{font-size:12px;color:var(--muted);font-weight:600;margin-top:3px}' +
      '.opso-chip-stat.active .opso-chip-n{color:var(--ip-blue)}' +
      '.opso-chip-stat.prospect .opso-chip-n{color:var(--c-amber)}' +
      '.opso-kpi-grp{grid-template-columns:repeat(2,1fr) !important}' +
      '@media(max-width:600px){.opso-kpi-grp{grid-template-columns:1fr !important}}' +
      '.opso-perim-row{margin-bottom:16px}.opso-perim-row:last-child{margin-bottom:4px}' +
      '.opso-perim-top{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px}' +
      '.opso-perim-badge{display:inline-flex;align-items:center;padding:4px 11px;border-radius:10px;font-size:12px;font-weight:700;letter-spacing:.01em}' +
      '.opso-perim-nums{display:flex;align-items:center;flex-wrap:wrap}' +
      '.opso-new-tag{display:inline-block;margin-left:6px;vertical-align:middle;font-size:12px;font-weight:700;letter-spacing:.02em;text-transform:uppercase;color:var(--ok);background:color-mix(in srgb,var(--ok) 14%,transparent);border:1px solid color-mix(in srgb,var(--ok) 30%,transparent);border-radius:999px;padding:1px 7px;font-family:var(--mono);font-variant-numeric:tabular-nums}' +
      // ── Parts par famille, mois par mois ──────────
      '.pilo-part-head{display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;margin-bottom:6px}' +
      '.pilo-part-segs{display:flex;gap:8px;flex-wrap:wrap}' +
      '.pilo-part-seg{display:inline-flex;background:var(--surf-sunken,#F4F6FB);border:1px solid var(--line);border-radius:10px;padding:2px;gap:2px}' +
      '.pilo-part-btn{border:0;background:transparent;border-radius:8px;padding:6px 11px;font:inherit;font-size:12px;font-weight:700;color:var(--muted);cursor:pointer;min-height:32px;white-space:nowrap}' +
      '.pilo-part-btn.on{background:var(--card);color:var(--ip-ink);box-shadow:0 1px 3px rgba(16,19,28,.12)}' +
      '.pilo-part-note{font-size:12px;color:var(--muted);font-weight:600;margin:4px 0 14px;line-height:1.45}' +
      '.pilo-parts{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));gap:12px}' +
      '.pilo-part{border:1px solid var(--line);border-radius:12px;background:var(--card-2);padding:10px 12px 8px;min-width:0}' +
      '.pilo-part-bio{border-color:color-mix(in srgb,var(--c-cat) 45%,var(--line));background:color-mix(in srgb,var(--c-cat) 5%,var(--card-2))}' +
      '.pilo-part-hd{display:flex;justify-content:space-between;align-items:baseline;gap:8px}' +
      '.pilo-part-t{font-size:12.5px;font-weight:800;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:inline-flex;align-items:center;gap:6px}' +
      '.pilo-part-v{font-size:18px;font-weight:800;letter-spacing:-.02em;white-space:nowrap}' +
      '.pilo-part-v small{font-size:12px;color:var(--muted);font-weight:700}' +
      '.pilo-part-sub{font-size:12px;font-weight:700;margin:1px 0 6px}' +
      '.pilo-part-ch{width:100%;height:auto;display:block}' +
      '.pilo-net-dash{display:inline-block;width:16px;height:0;border-top:2px dashed #7A8299;vertical-align:middle}';

    var st = document.createElement('style');
    st.id = 'pilo-styles'; st.textContent = css;
    document.head.appendChild(st);
  }
})();
