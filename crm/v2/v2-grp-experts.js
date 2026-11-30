/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Détail d'un groupement : la carte et les experts (30/11/2026)
   Will, 30/11/2026 : « quand on clique sur un groupement on doit pouvoir avoir la carte de France avec nos clients
   et les prospects pour voir quel commerciaux gère le plus tel ou tel groupement, qui est l'expert ou les experts
   de chaque groupement pour prendre conseil ».
   Posé dans le détail d'un groupement (v2-pharma.js, renderGroupementDetail), juste sous l'en-tête :
   • la carte : nos clientes du groupement en bleu, les officines du groupement qui ne sont pas clientes en gris ;
   • « Qui connaît ce groupement » : les commerciaux classés par nombre de clientes du groupement dans leur portefeuille.
     Toucher un commercial allume ses clientes sur la carte.
   Mêmes comptes que l'écran : clientes = la liste « Pharmacies du groupement » (V2.pharmacies), non clientes = la base
   nationale réconciliée (V2.reconcilePharma), comme la colonne « Non clientes ».
   Confidentialité (Pascale, 24/09/2026) : des noms et des comptes, jamais un chiffre d'affaires ; la cliente d'un collègue
   reste un point avec son nom et son commercial, comme sur La carte.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', '\'': '&#39;' }[c]; }); };
  var BLEU = '#0050E6', NUIT = '#0034A0', GRIS = '#8A93A6', GRIS_F = '#C9CFDA';
  var carte = null, etat = { grp: '', comm: '', clientes: [], prospects: [] };

  function sansGroupement(nom) { return !nom || /^—/.test(nom); }
  function actif() { return !(V2.enGroupement && V2.enGroupement()); }   // OPSO, Essentiels : leurs commerciaux ne sont pas ceux d'Intégral

  // Département d'un code postal (« 2A »/« 2B » pour la Corse, 3 chiffres outre-mer).
  function dept(cp) {
    var c = String(cp == null ? '' : cp).replace(/\D/g, '');
    if (c.length === 4) c = '0' + c;
    if (c.length !== 5) return '';
    if (/^9[78]/.test(c)) return c.slice(0, 3);
    if (c.slice(0, 2) === '20') return Number(c) < 20200 ? '2A' : '2B';
    return c.slice(0, 2);
  }

  // members = [{ p: { id, comms, cp } }] (la liste de l'écran) → commerciaux du plus au moins de clientes du groupement.
  // Une cliente suivie par deux commerciaux compte pour chacun. dep = ses départements, du plus fourni au moins fourni.
  function classer(members) {
    var m = {};
    (members || []).forEach(function (x) {
      var p = x && x.p; if (!p) return;
      var vus = {}, d = dept(p.cp);
      (p.comms || []).forEach(function (c) {
        c = String(c == null ? '' : c).trim(); if (!c || vus[c]) return; vus[c] = 1;
        var e = m[c] || (m[c] = { nom: c, n: 0, dep: {} });
        e.n++; if (d) e.dep[d] = (e.dep[d] || 0) + 1;
      });
    });
    return Object.keys(m).map(function (k) {
      var e = m[k];
      return { nom: e.nom, n: e.n, dep: Object.keys(e.dep).sort(function (a, b) { return e.dep[b] - e.dep[a] || (a < b ? -1 : 1); }) };
    }).sort(function (a, b) { return b.n - a.n || a.nom.localeCompare(b.nom, 'fr'); });
  }
  // Les experts : au plus trois, chacun avec au moins deux clientes et au moins la moitié des clientes du premier.
  function experts(cl) {
    if (!cl.length || cl[0].n < 2) return [];
    var seuil = Math.max(2, Math.ceil(cl[0].n / 2));
    return cl.filter(function (e) { return e.n >= seuil; }).slice(0, 3);
  }
  function nb(n, mot) { return (V2.fmtNum ? V2.fmtNum(n) : String(n)) + ' ' + mot + (n > 1 ? 's' : ''); }
  function listeNoms(xs) { return xs.length < 2 ? xs.join('') : xs.slice(0, -1).join(', ') + ' et ' + xs[xs.length - 1]; }

  function phraseExperts(cl, ex) {
    if (!cl.length) return 'Aucune cliente de ce groupement n’a de commercial attitré.';
    if (!ex.length) return 'Aucun commercial ne suit plus d’une cliente de ce groupement : chacun n’en connaît qu’une.';
    var fin = /\.$/.test(ex[ex.length - 1].nom) ? '' : '.';   // « Pauline G. » : pas de second point
    return 'Pour un conseil sur ce groupement, demandez à ' + listeNoms(ex.map(function (e) { return '<b>' + esc(e.nom) + '</b>'; })) + fin;
  }
  function ligneComm(e, max, ex) {
    var estEx = ex.indexOf(e) >= 0, w = max ? Math.max(4, Math.round(e.n / max * 100)) : 0;
    var dep = e.dep.length ? 'surtout dans ' + listeNoms(e.dep.slice(0, 3).map(function (d) { return 'le ' + d; })) : '';
    return '<button type="button" class="gx-c' + (estEx ? ' gx-ex' : '') + '" data-comm="' + esc(e.nom) + '" aria-pressed="false" onclick="V2.grpExperts.choisir(this)">' +
      '<span class="gx-c-nm"><b>' + esc(e.nom) + '</b>' + (estEx ? '<span class="gx-badge">Expert</span>' : '') + (dep ? '<span class="gx-c-dep">' + esc(dep) + '</span>' : '') + '</span>' +
      '<span class="gx-c-n"><b>' + (V2.fmtNum ? V2.fmtNum(e.n) : e.n) + '</b> cliente' + (e.n > 1 ? 's' : '') + '</span>' +
      '<i class="gx-barre" aria-hidden="true"><i style="width:' + w + '%"></i></i>' +
    '</button>';
  }

  // HTML du bloc (appelé dans le rendu du détail). members : la liste « Pharmacies du groupement » déjà calculée.
  function section(grp, members) {
    if (!actif() || sansGroupement(grp)) return '';
    var cl = classer(members), ex = experts(cl), max = cl.length ? cl[0].n : 0;
    var VUS = 5, lignes = cl.slice(0, VUS).map(function (e) { return ligneComm(e, max, ex); }).join(''), nR = Math.max(0, cl.length - VUS);
    // au-delà des cinq premiers : derrière un bouton (la liste ne s'étire pas sous la carte)
    if (nR) lignes += '<div class="gx-reste" id="gx-reste" hidden>' + cl.slice(VUS).map(function (e) { return ligneComm(e, max, ex); }).join('') + '</div>' +
      '<button type="button" class="gx-plus" aria-controls="gx-reste" aria-expanded="false" data-plus="Voir ' + (nR > 1 ? 'les ' + nR + ' autres commerciaux' : 'l’autre commercial') + '" onclick="V2.grpExperts.plus(this)">Voir ' + (nR > 1 ? 'les ' + nR + ' autres commerciaux' : 'l’autre commercial') + '</button>';
    var partage = (members || []).some(function (x) { return x && x.p && (x.p.comms || []).length > 1; });
    return '<section class="gx" id="gr-carte" aria-labelledby="gx-t">' +
      '<div class="v2-card gx-carte-c">' +
        '<div class="v2-card-head"><h2 class="v2-card-t" id="gx-t">Le groupement sur la carte</h2></div>' +
        '<div class="gx-leg" id="gx-leg" aria-live="polite"><span class="gx-l"><i class="gx-pt gx-pt-c" aria-hidden="true"></i>Nos clientes</span><span class="gx-l"><i class="gx-pt gx-pt-p" aria-hidden="true"></i>Prospects</span></div>' +
        '<div class="gx-map" id="gx-map" role="region" aria-label="Carte de France des officines du groupement"><div class="gx-att">Chargement de la carte…</div></div>' +
        '<p class="gr-leg gx-note" id="gx-note">Prospects : les officines du groupement en France qui ne sont pas encore clientes. Toucher une cliente ouvre sa fiche.</p>' +
      '</div>' +
      '<div class="v2-card gx-exp-c">' +
        '<div class="v2-card-head"><h2 class="v2-card-t">Qui connaît ce groupement</h2></div>' +
        '<p class="gx-phrase">' + phraseExperts(cl, ex) + '</p>' +
        (lignes ? '<div class="gx-liste" role="group" aria-label="Commerciaux, du plus au moins de clientes du groupement">' + lignes + '</div>' : '') +
        (lignes ? '<p class="gr-leg gx-note">' + nb(cl.length, 'commercial').replace(/commercials$/, 'commerciaux') + ' ' + (cl.length > 1 ? 'ont' : 'a') + ' des clientes de ce groupement. Nombre de clientes du groupement dans le portefeuille de chacun' + (partage ? ' ; une cliente suivie à deux compte pour les deux' : '') + '. Touchez un nom pour voir ses clientes sur la carte.</p>' : '') +
      '</div>' +
    '</section>';
  }

  // ── La carte ──
  function ensureLeaflet(cb) {
    if (window.L && window.L.map) { cb(); return; }
    var t0 = Date.now(), iv = setInterval(function () {   // Leaflet est dans V2_MODULES : il arrive avec les modules
      if (window.L && window.L.map) { clearInterval(iv); cb(); }
      else if (Date.now() - t0 > 15000) { clearInterval(iv); cb(); }
    }, 150);
  }
  function enMetropole(pt) { return pt[0] > 41 && pt[0] < 51.5 && pt[1] > -5.5 && pt[1] < 10; }

  // Points du groupement : nos clientes (point de l'annuaire, sinon celui du CRM) et les non clientes de la base nationale.
  function points(grp, members) {
    var D = window.PHARMA_FR, cls = [], pros = [], sansPt = 0;
    (members || []).forEach(function (x) {
      var p = x.p, pt = V2.pointAnnuaire ? V2.pointAnnuaire(p.id, p.cp) : null;
      if (!pt && typeof p.lat === 'number' && typeof p.lng === 'number' && (p.lat || p.lng)) pt = [p.lat, p.lng];
      if (pt) cls.push({ p: p, pt: pt }); else sansPt++;
    });
    if (D && D.p && D._wmlRecon) {
      for (var i = 0; i < D.p.length; i++) {
        var r = D.p[i];
        if ((D.seg[r[4]] || '').indexOf('Client') === 0) continue;
        var g = String(D.grp[r[3]] || '').trim(); g = g && V2.canonGrp ? V2.canonGrp(g) : g;
        if (g !== grp) continue;
        if (V2.pfFermee && V2.pfFermee(r, D)) continue;   // fermée d'après l'annuaire : pas un prospect
        if (typeof r[0] !== 'number' || typeof r[1] !== 'number' || (!r[0] && !r[1])) continue;
        pros.push({ r: r, pt: [r[0], r[1]] });
      }
    }
    return { clientes: cls, prospects: pros, sansPt: sansPt, base: !!(D && D.p && D._wmlRecon) };
  }
  function bulleCliente(p) {
    var tit = V2.titulaireDe ? V2.titulaireDe(p.id) : '', sous = V2.officineSous ? V2.officineSous(tit, p.ville, p.cp) : [p.ville, p.cp].join(' ');
    var cs = (p.comms || []).filter(Boolean);
    return '<div class="gx-b"><b>' + esc(p.name || 'Pharmacie') + '</b>' + (sous ? '<span>' + esc(sous) + '</span>' : '') +
      '<span class="gx-b-st">Cliente' + (cs.length ? ' · suivie par ' + esc(listeNoms(cs)) : '') + '</span>' +
      '<a href="#" onclick="V2.go(\'pharma\',\'' + esc(String(p.id)) + '\');return false">Ouvrir la fiche</a></div>';
  }
  function bulleProspect(r) {
    var sous = V2.officineSous ? V2.officineSous(V2.titulaireLisible ? V2.titulaireLisible(r[10] || '') : (r[10] || ''), r[7], r[8]) : [r[7], r[8]].join(' ');
    return '<div class="gx-b"><b>' + esc(r[6] || 'Pharmacie') + '</b>' + (sous ? '<span>' + esc(sous) + '</span>' : '') + '<span class="gx-b-st">Prospect : pas encore cliente</span></div>';
  }
  function styleCliente(p) {
    var a = !etat.comm || (p.comms || []).indexOf(etat.comm) >= 0;
    return a ? { radius: 6.5, color: '#fff', weight: 1.6, fillColor: etat.comm ? NUIT : BLEU, fillOpacity: 1 }
             : { radius: 4.5, color: '#fff', weight: 1, fillColor: '#9DB6E8', fillOpacity: 0.9 };
  }
  function legende(pts) {
    var el = document.getElementById('gx-leg'); if (!el) return;
    var nC = pts.clientes.length, nP = pts.prospects.length, mien = 0;
    if (etat.comm) pts.clientes.forEach(function (x) { if ((x.p.comms || []).indexOf(etat.comm) >= 0) mien++; });
    el.innerHTML = '<span class="gx-l"><i class="gx-pt gx-pt-c" aria-hidden="true"></i>' + nb(nC, 'cliente') + '</span>' +
      '<span class="gx-l"><i class="gx-pt gx-pt-p" aria-hidden="true"></i>' + (pts.base ? nb(nP, 'prospect') : 'Prospects en cours de chargement…') + '</span>' +
      (etat.comm ? '<span class="gx-l gx-l-f"><i class="gx-pt gx-pt-f" aria-hidden="true"></i>' + nb(mien, 'cliente') + ' de ' + esc(etat.comm) +
        ' <button type="button" class="gx-tout" onclick="V2.grpExperts.choisir(null)">Tout montrer</button></span>' : '');
    var note = document.getElementById('gx-note');
    if (note && pts.sansPt) note.textContent = 'Prospects : les officines du groupement en France qui ne sont pas encore clientes. ' + nb(pts.sansPt, 'cliente') + ' sans adresse localisée ne ' + (pts.sansPt > 1 ? 'sont' : 'est') + ' pas sur la carte. Toucher une cliente ouvre sa fiche.';
  }
  function dessiner(grp, members, recadrer) {
    var el = document.getElementById('gx-map'); if (!el || etat.grp !== grp) return;
    if (!window.L || !window.L.map) { el.innerHTML = '<div class="gx-att">Carte indisponible : vérifiez la connexion internet.</div>'; return; }
    var pts = points(grp, members);
    etat.clientes = pts.clientes; etat.prospects = pts.prospects;
    if (carte && carte.getContainer() !== el) { try { carte.remove(); } catch (e) {} carte = null; }
    if (!carte) {
      el.innerHTML = '';
      carte = window.L.map(el, { scrollWheelZoom: false, preferCanvas: true, zoomSnap: 0.5 }).setView([46.6, 2.4], 5.5);
      if (V2.fondCarte) V2.fondCarte(carte);
      carte._gxRendu = window.L.canvas({ tolerance: 7 });
      recadrer = true;
    }
    if (carte._gxCouche) carte.removeLayer(carte._gxCouche);
    var couche = window.L.layerGroup(), R = carte._gxRendu;
    pts.prospects.forEach(function (x) {
      window.L.circleMarker(x.pt, { renderer: R, radius: 3.6, color: GRIS, weight: 1, fillColor: GRIS_F, fillOpacity: 0.95 })
        .bindPopup(bulleProspect(x.r), { maxWidth: 260 }).addTo(couche);
    });
    // clientes au-dessus des prospects ; celles du commercial choisi au-dessus des autres
    pts.clientes.slice().sort(function (a, b) {
      var A = etat.comm && (a.p.comms || []).indexOf(etat.comm) >= 0 ? 1 : 0, B = etat.comm && (b.p.comms || []).indexOf(etat.comm) >= 0 ? 1 : 0;
      return A - B;
    }).forEach(function (x) {
      window.L.circleMarker(x.pt, Object.assign({ renderer: R }, styleCliente(x.p))).bindPopup(bulleCliente(x.p), { maxWidth: 260 }).addTo(couche);
    });
    couche.addTo(carte); carte._gxCouche = couche;
    legende(pts);
    if (recadrer) {
      var vis = (etat.comm ? pts.clientes.filter(function (x) { return (x.p.comms || []).indexOf(etat.comm) >= 0; }) : pts.clientes.concat(pts.prospects)).map(function (x) { return x.pt; });
      var met = vis.filter(enMetropole), cadre = met.length ? met : vis;
      if (cadre.length) { try { carte.fitBounds(cadre, { padding: [28, 28], maxZoom: 10 }); } catch (e) {} }
    }
    setTimeout(function () { try { if (carte) carte.invalidateSize(); } catch (e) {} }, 120);
  }

  // Après le rendu du détail : la carte se monte, la base nationale (prospects) est demandée si elle manque.
  function hydrate(grp, members) {
    if (!actif() || sansGroupement(grp) || !document.getElementById('gx-map')) return;
    if (etat.grp !== grp) etat.comm = '';
    etat.grp = grp; etat.members = members;
    if (carte) { try { carte.remove(); } catch (e) {} carte = null; }   // le rendu a remplacé la page : la carte repart sur le nouveau cadre
    ensureLeaflet(function () {
      dessiner(grp, members, true);
      marquerChoix();
      var D = window.PHARMA_FR;
      if ((!D || !D._wmlRecon) && V2.ensurePharmaFr) V2.ensurePharmaFr(function () { if (etat.grp === grp) dessiner(grp, members, !etat.comm); });
    });
  }
  function marquerChoix() {
    [].slice.call(document.querySelectorAll('.gx-c')).forEach(function (b) {
      var on = !!etat.comm && b.getAttribute('data-comm') === etat.comm;
      b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  // Toucher un commercial : ses clientes s'allument et la carte se cadre sur elles ; le toucher à nouveau (ou « Tout montrer ») rend tout.
  function choisir(btn) {
    var c = btn && btn.getAttribute ? btn.getAttribute('data-comm') : '';
    etat.comm = (c && c !== etat.comm) ? c : '';
    marquerChoix();
    dessiner(etat.grp, etat.members, true);
    var m = document.getElementById('gx-map');
    if (etat.comm && m && m.getBoundingClientRect().bottom < 80) { try { m.scrollIntoView({ behavior: 'smooth', block: 'center' }); } catch (e) {} }
  }

  function plus(btn) {
    var r = document.getElementById('gx-reste'); if (!r || !btn) return;
    var ouvrir = r.hidden; r.hidden = !ouvrir;
    btn.setAttribute('aria-expanded', ouvrir ? 'true' : 'false');
    btn.textContent = ouvrir ? 'Réduire la liste' : btn.getAttribute('data-plus');
  }

  V2.grpExperts = { section: section, hydrate: hydrate, choisir: choisir, plus: plus, classer: classer, experts: experts, dept: dept };
})();
