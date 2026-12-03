/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Rythme de visite par officine (V2.rythme) — 03/12/2026
   Idée tirée de l'étude yokani (choix cliqué de Will : « Oui, le coder ») :
   chaque client a un rythme « passer tous les N jours » ; « Vos clients »
   (To do › mois) dit « en retard de N jours » quand la dernière visite
   connue (V2.rdvVuLe) dépasse ce rythme.
   - Rythme PROPOSÉ selon le palier du client (même règle que La carte,
     V2.reconcilePharma : CA ≥ seuils A / B) : A 30 j · B 60 j · C 90 j.
   - Rythme SAISI : profil partagé de l'officine (table `profils`, scope
     'client', champ `rythme_visite`), donc le même sur l'iPhone et
     l'ordinateur, et pour un collègue qui partage le client.
   - Jamais vue : pas de retard calculé (« aucune visite notée » reste dit).
   - Lecture ratée : aucun retard affiché plutôt qu'un faux « à jour ».
   Pur côté calcul (testé sous Node : tests/rythme-visite.test.mjs).
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = (typeof window !== 'undefined') ? (window.V2 = window.V2 || {}) : {};
  var JOURS = { A: 30, B: 60, C: 90 };
  var CHOIX = [15, 30, 45, 60, 90, 120, 180];
  var CLE = 'rythme_visite';
  var SAISI = null, ETAT = 'rien';   // 'rien' | 'cours' | 'ok' | 'ko'

  function dt(s) { return new Date(String(s).slice(0, 10) + 'T12:00:00').getTime(); }
  function nId(x) { return String(x == null ? '' : x).replace(/[^0-9]/g, ''); }

  // Palier A/B/C d'après le CA, ou null si le CA n'est pas connu (pas de proposition alors)
  function palierDe(ca, seuils) {
    if (typeof ca !== 'number' || !(ca > 0) || !seuils) return null;
    return ca >= seuils.a ? 'A' : (ca >= seuils.b ? 'B' : 'C');
  }
  // Retard en jours (> 0) ; 0 si à jour ; null si jamais vue ou rythme inconnu
  function retard(vu, jours, auj) {
    if (!vu || !jours) return null;
    var n = Math.round((dt(auj) - dt(vu)) / 864e5) - jours;
    return n > 0 ? n : 0;
  }

  var _caIdx = null, _caSrc = null;
  function caDe(id) {
    var W = (typeof window !== 'undefined' && window.WML_OFFICINES) || [];
    if (_caSrc !== W) { _caSrc = W; _caIdx = {}; W.forEach(function (o) { if (o && o.id != null) _caIdx[nId(o.id)] = o.ca; }); }
    return _caIdx[nId(id)];
  }
  function seuils() { return V2.seuilsPalier ? V2.seuilsPalier() : null; }

  var R = {
    JOURS: JOURS, CHOIX: CHOIX,
    palierDe: palierDe, retard: retard,
    etat: function () { return ETAT; },
    palier: function (id) { return palierDe(caDe(id), seuils()); },
    propose: function (id) { var p = R.palier(id); return p ? JOURS[p] : null; },
    saisi: function (id) { var v = SAISI && SAISI[String(id)]; return v ? +v : null; },
    // le rythme qui compte : celui posé par l'équipe, sinon celui proposé par le palier
    jours: function (id) { return R.saisi(id) || R.propose(id); },
    // { cip: N } en une lecture ; une seule lecture en cours à la fois
    charger: function (fini) {
      if (ETAT === 'ok' || ETAT === 'cours') return;
      var c = V2.sb && V2.sb();
      ETAT = 'cours';
      function fin(m) { SAISI = m; ETAT = m ? 'ok' : 'ko'; if (fini) fini(); }
      if (!c) {   // repli local du profil (sans connexion) : même clé que v2-profil.js
        var m0 = {};
        try { var L = JSON.parse(localStorage.getItem('jarvis_profils_v1') || '{}') || {};
          Object.keys(L).forEach(function (k) { var d = L[k] && L[k].data; if (k.indexOf('client:') === 0 && d && d[CLE]) m0[k.slice(7)] = +d[CLE]; }); } catch (_) { /* repli local illisible : aucun rythme saisi */ }
        fin(m0); return;
      }
      c.from('profils').select('scope_id,data').eq('scope_type', 'client').not('data->>' + CLE, 'is', null).limit(1000)
        .then(function (r) {
          if (r.error || !r.data) return fin(null);
          var m = {}; r.data.forEach(function (x) { var v = x.data && +x.data[CLE]; if (v > 0) m[String(x.scope_id)] = v; });
          fin(m);
        }, function () { fin(null); });
    },
    relire: function () { if (ETAT !== 'cours') { ETAT = 'rien'; SAISI = null; } },
    // n = nombre de jours, ou '' pour revenir au rythme proposé
    poser: function (id, n) {
      var k = String(id), v = +n > 0 ? String(+n) : '';
      if (!(V2.profil && V2.profil.poser)) return Promise.reject(new Error('profil'));
      return V2.profil.poser('client', k, CLE, v).then(function () {
        SAISI = SAISI || {};
        if (v) SAISI[k] = +v; else delete SAISI[k];
      });
    },
    // pour les tests : injecter les rythmes saisis
    _poserSaisi: function (m) { SAISI = m; ETAT = m ? 'ok' : 'ko'; }
  };
  V2.rythme = R;
  if (typeof module !== 'undefined' && module.exports) module.exports = R;
})();
