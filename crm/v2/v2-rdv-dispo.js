/* ═══════════════════════════════════════════════════════════════════
   CRM V2 · Mes disponibilités (pages.rdvdispo)
   Ce que le commercial règle une fois : ses jours, ses plages, la durée
   d'un RDV, son numéro, et les demi-journées où il n'est pas là.
   C'est la matière que le moteur V2RDV utilise pour proposer des créneaux
   au pharmacien. Sans elle, la page publique tombe sur les valeurs par défaut.
   ═══════════════════════════════════════════════════════════════════ */
(function () {
  'use strict';
  var V2 = window.V2 = window.V2 || {};
  V2.pages = V2.pages || {};
  var esc = function (s) { return V2.esc ? V2.esc(s) : String(s == null ? '' : s); };
  var NOMS = { '1': 'Lundi', '2': 'Mardi', '3': 'Mercredi', '4': 'Jeudi', '5': 'Vendredi' };
  var MOMENTS = { matin: 'matin', apres_midi: 'après-midi', journee: 'toute la journée' };

  // Géocodage gratuit et sans clé — le même service que la carte et la tournée.
  // Ne rejette jamais : sans coordonnées, on enregistre quand même le texte.
  function geocoder(q) {
    return fetch('https://data.geopf.fr/geocodage/search?limit=1&q=' + encodeURIComponent(q))
      .then(function (r) { return r.json(); })
      .then(function (j) {
        var f = j && j.features && j.features[0];
        if (!f || !f.geometry) return {};
        return { lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0] };
      })
      .catch(function () { return {}; });
  }

  function sb() { return (V2.sb && V2.sb()) || null; }
  function uid() { return (V2.user && V2.user.id) || null; }
  function defaut() { return JSON.parse(JSON.stringify(window.V2RDV.DEFAUT_DISPO)); }
  function val(id) { var e = document.getElementById(id); return e ? e.value : ''; }

  function ensureCss() {
    if (document.getElementById('v2-rdvd-css')) return;
    var s = document.createElement('style'); s.id = 'v2-rdvd-css';
    s.textContent = [
      '.v2-rdvd-sec{font-size:13px;font-weight:800;text-transform:uppercase;letter-spacing:.06em;color:var(--muted);margin:26px 0 10px}',
      '.v2-rdvd-jour{display:flex;flex-wrap:wrap;align-items:center;gap:10px;padding:12px 14px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-md);margin-bottom:8px}',
      '.v2-rdvd-jour label{display:flex;align-items:center;gap:9px;min-height:44px;font-weight:700;min-width:120px;cursor:pointer}',
      '.v2-rdvd-jour input[type=checkbox]{width:22px;height:22px;accent-color:var(--ip-blue)}',
      '.v2-rdvd-h{display:flex;flex-wrap:wrap;gap:6px;align-items:center}',
      '.v2-rdvd-h span{color:var(--muted);font-size:12.5px;font-weight:700}',
      '.v2-rdvd-jour input[type=time],.v2-rdvd-num input{font:inherit;font-size:16px;min-height:44px;padding:6px 10px;',
      '  border:1px solid var(--line);border-radius:9px;background:var(--card-2);color:var(--ip-ink)}',
      '.v2-rdvd-num{display:flex;flex-wrap:wrap;gap:16px;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-md)}',
      '.v2-rdvd-num > div{display:flex;flex-direction:column;gap:6px}',
      '.v2-rdvd-num b{font-size:12.5px;font-weight:700}',
      '.v2-rdvd-num small{color:var(--muted);font-size:12px}',
      '.v2-rdvd-bl{display:flex;flex-wrap:wrap;gap:8px;align-items:center;padding:14px;background:var(--card);border:1px solid var(--line);border-radius:var(--r-md)}',
      '.v2-rdvd-bl input[type=date]{font:inherit;font-size:16px;min-height:44px;padding:6px 10px;border:1px solid var(--line);border-radius:9px;background:var(--card-2);color:var(--ip-ink)}',
      '.v2-rdvd-list{list-style:none;padding:0;margin:10px 0 0;display:flex;flex-direction:column;gap:6px}',
      '.v2-rdvd-list li{display:flex;align-items:center;gap:10px;min-height:44px;padding:6px 12px;background:var(--card-2);border:1px solid var(--line);border-radius:9px;font-size:14px}',
      '.v2-rdvd-vide{color:var(--muted);font-size:14px;margin:10px 0 0}',
      '.v2-rdvd-actions{display:flex;flex-wrap:wrap;gap:10px;margin:18px 0 0}',
      '.v2-rdvd-actions .v2-btn{min-height:48px}',
      '@media (max-width:430px){.v2-rdvd-jour label{min-width:100%}}',
      // ── Les journées que j'ouvre ────────────────────────────────
      '.v2-rdvj-tete{display:flex;align-items:flex-start;gap:12px;padding:14px 16px;',
      '  background:var(--card);border:1px solid var(--line);border-radius:var(--r-md);',
      '  margin-bottom:12px}',
      '.v2-rdvj-tete .tx{flex:1;min-width:0}',
      '.v2-rdvj-tete b{display:block;font-size:15px;font-weight:700}',
      '.v2-rdvj-tete small{display:block;font-size:13.5px;color:var(--muted);margin-top:3px;',
      '  line-height:1.5}',
      // L'interrupteur : la case fait 44 px de haut, quoi qu'il arrive.
      '.v2-rdvj-bascule{flex:0 0 auto;display:flex;align-items:center;min-height:44px;',
      '  gap:9px;cursor:pointer;font-size:14px;font-weight:650}',
      '.v2-rdvj-bascule input{width:22px;height:22px;accent-color:var(--ip-blue)}',
      '.v2-rdvj-compte{font-size:14px;color:var(--muted);margin:0 0 12px;line-height:1.5}',
      '.v2-rdvj-compte b{color:var(--text);font-weight:800}',
      '.v2-rdvj-grille{display:grid;grid-template-columns:repeat(5,1fr);gap:8px}',
      '@media(max-width:430px){.v2-rdvj-grille{grid-template-columns:repeat(4,1fr)}}',
      '.v2-rdvj-c{min-height:62px;padding:7px 4px;border-radius:12px;border:1.5px solid var(--line);',
      '  background:var(--card);color:inherit;font:inherit;cursor:pointer;text-align:center;',
      '  display:flex;flex-direction:column;justify-content:center;line-height:1.15;',
      '  box-shadow:0 1px 0 #fff inset,0 5px 14px -11px rgba(16,19,28,.3)}',
      '.v2-rdvj-c .j{font-size:13px;font-weight:800;letter-spacing:.04em;text-transform:uppercase;',
      '  color:var(--muted)}',
      '.v2-rdvj-c .n{font-size:19px;font-weight:800;letter-spacing:-.02em;',
      '  font-variant-numeric:tabular-nums}',
      '.v2-rdvj-c .m{font-size:13px;color:var(--muted)}',
      // Ouverte : la couleur de la marque. Fermée : sourde et barrée — on doit
      // voir d'un coup d'œil ce qu'un pharmacien peut réellement choisir.
      '.v2-rdvj-c.on{border-color:var(--ip-blue);background:#EAF0FE}',
      '.v2-rdvj-c.on .j,.v2-rdvj-c.on .m{color:var(--ip-blue)}',
      '.v2-rdvj-c.on .n{color:var(--ip-blue-d)}',
      '.v2-rdvj-c.off{opacity:.55;border-style:dashed}',
      '.v2-rdvj-c.off .n{text-decoration:line-through}',
      '.v2-sr-only{position:absolute;width:1px;height:1px;overflow:hidden;',
      '  clip:rect(0 0 0 0);clip-path:inset(50%);white-space:nowrap}'
    ].join('');
    document.head.appendChild(s);
  }

  V2.rdvDispo = {
    // Lit les réglages du commercial connecté. Jamais d'erreur bloquante :
    // sans connexion ou sans ligne, on renvoie les valeurs par défaut.
    charger: function () {
      var c = sb(), u = uid();
      if (!c || !u) return Promise.resolve({ dispo: defaut(), blocages: [] });
      return Promise.all([
        c.from('rdv_dispo').select('*').eq('user_id', u).maybeSingle(),
        c.from('rdv_blocage').select('date,moment').eq('user_id', u)
          .gte('date', new Date().toISOString().slice(0, 10)).order('date')
      ]).then(function (r) {
        var d = (r[0] && r[0].data) || null;
        var blocages = (r[1] && r[1].data) || [];
        if (d) return { dispo: d, blocages: blocages };
        // Aucune ligne en base : ce commercial n'a jamais ouvert cet écran.
        // Sans ce filet, la page publique calculait des créneaux sur les valeurs
        // par défaut du NAVIGATEUR, que le serveur refusait ensuite TOUS
        // ("hors_grille") parce que rdv_dispo.jours était vide de son côté :
        // le pharmacien voyait des horaires et se faisait jeter à chaque clic.
        // On écrit donc les valeurs par défaut dès la première lecture — client
        // et serveur regardent enfin la même chose, sans que personne n'ait rien à faire.
        var base = defaut();
        return c.from('rdv_dispo').upsert(
          { user_id: u, jours: base.jours, duree_min: base.duree_min,
            marge_route_min: base.marge_route_min, maj_le: new Date().toISOString() },
          { onConflict: 'user_id' }
        ).then(function () { return { dispo: base, blocages: blocages }; })
         .catch(function () { return { dispo: base, blocages: blocages }; });
      }).catch(function () { return { dispo: defaut(), blocages: [] }; });
    },

    enregistrer: function () {
      var c = sb(), u = uid();
      if (!c || !u) { V2.toast('Connectez-vous pour enregistrer vos disponibilités.'); return; }
      var jours = {}, i, k, m1, m2, a1, a2, plages;
      for (i = 1; i <= 5; i++) {
        k = String(i);
        if (!document.getElementById('rd-j' + k).checked) continue;
        m1 = val('rd-m1-' + k); m2 = val('rd-m2-' + k);
        a1 = val('rd-a1-' + k); a2 = val('rd-a2-' + k);
        plages = [];
        if (m1 && m2 && m1 < m2) plages.push([m1, m2]);
        if (a1 && a2 && a1 < a2) plages.push([a1, a2]);
        if (plages.length) jours[k] = plages;
      }
      if (!Object.keys(jours).length) {
        V2.toast('Gardez au moins un jour travaillé, sinon personne ne pourra réserver.');
        return;
      }
      // Le point de départ est saisi en clair (« Nantes ») : on le convertit en
      // coordonnées avant d'enregistrer, sinon le moteur ne peut rien en faire.
      // Si le géocodage échoue, on garde le texte SANS coordonnées — le moteur
      // se comporte alors comme avant plutôt que d'écarter des journées sur un
      // point faux. Et on le dit au commercial.
      // 30/11/2026 — l'adresse pro (Will : « Oui, l'adresse pro »). Une adresse incomplète
      // serait refusée par la base et ferait échouer TOUT l'enregistrement : on l'arrête ici.
      var mail = (val('rd-mail') || '').trim().toLowerCase();
      if (mail && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(mail)) { V2.toast('Adresse mail incomplète : vérifiez-la avant d’enregistrer.'); return; }
      var depart = (val('rd-depart') || '').trim();
      var avant = depart ? geocoder(depart) : Promise.resolve({ vide: true });

      avant.then(function (g) {
        return c.from('rdv_dispo').upsert({
          user_id: u, jours: jours,
          duree_min: parseInt(val('rd-duree'), 10) || 45,
          marge_route_min: parseInt(val('rd-marge'), 10) || 15,
          tel: val('rd-tel') || null,
          // Sa fonction, telle qu'il l'écrit. Elle apparaît dans la signature
          // de ses mails, sous son nom. Vide = pas de ligne : le moteur de
          // modèles n'invente aucun titre, et un titre faux dans un mail à un
          // pharmacien décrédibilise tout le reste.
          fonction: (val('rd-fonction') || '').trim() || null,
          mail: mail || null,
          depart_label: depart || null,
          depart_lat: (g && g.lat != null) ? g.lat : null,
          depart_lon: (g && g.lon != null) ? g.lon : null,
          maj_le: new Date().toISOString()
        }, { onConflict: 'user_id' }).then(function (r) {
          if (r.error) { V2.toast('Enregistrement impossible.'); return; }
          V2.rdvMail = mail;   // le diaporama ouvert ensuite dans la même séance lit la nouvelle adresse
          if (depart && (!g || g.lat == null)) {
            V2.toast('Enregistré, mais « ' + depart + ' » est introuvable : le temps de route depuis chez vous ne sera pas compté.');
          } else {
            V2.toast('Disponibilités enregistrées.');
          }
        });
      });
    },

    bloquer: function (moment) {
      var c = sb(), u = uid(), date = val('rd-bl');
      if (!c || !u) { V2.toast('Connectez-vous d’abord.'); return; }
      if (!date) { V2.toast('Choisissez une date.'); return; }
      c.from('rdv_blocage').insert({ user_id: u, date: date, moment: moment }).then(function (r) {
        if (r.error) { V2.toast('Enregistrement impossible.'); return; }
        V2.toast('Indisponibilité enregistrée.');
        V2.go('rdvdispo');
      });
    },

    debloquer: function (date, moment) {
      var c = sb(), u = uid();
      if (!c || !u) return;
      c.from('rdv_blocage').delete().eq('user_id', u).eq('date', date).eq('moment', moment)
        .then(function () { V2.toast('Indisponibilité retirée.'); V2.go('rdvdispo'); });
    }
  };

  function ligneJour(k, plages) {
    var actif = !!(plages && plages.length);
    var m = (plages && plages[0]) || ['09:00', '12:30'];
    var a = (plages && plages[1]) || ['14:00', '18:00'];
    function t(id, v) { return '<input type="time" id="rd-' + id + '-' + k + '" value="' + esc(v) + '" />'; }
    return '<div class="v2-rdvd-jour">' +
      '<label><input type="checkbox" id="rd-j' + k + '"' + (actif ? ' checked' : '') + ' /> ' + esc(NOMS[k]) + '</label>' +
      '<div class="v2-rdvd-h"><span>matin</span>' + t('m1', m[0]) + t('m2', m[1]) + '</div>' +
      '<div class="v2-rdvd-h"><span>après-midi</span>' + t('a1', a[0]) + t('a2', a[1]) + '</div>' +
      '</div>';
  }

  // ═══════════════════════════════════════════════════════════════
  //  LES JOURNÉES QUE J'OUVRE À LA RÉSERVATION (25/08/2026)
  // ═══════════════════════════════════════════════════════════════
  // Will : « on doit pouvoir choisir de donner accès à la prise de rdv que
  // aux jours où il y a 0 rdv » → « je veux décider jour par jour ».
  //
  // ⚠️ La règle qui décide vit EN BASE (`rdv_jour_ouvert`, appelée par
  // `rdv_poser`). Cet écran ne fait qu'écrire l'avis du commercial ; le
  // moteur du navigateur ne fait que refléter. Un seul endroit décide.
  //
  // ⚠️ L'interrupteur est à OFF pour tout le monde au départ : la
  // fonctionnalité est livrée à toute l'équipe, mais tant que personne ne
  // l'active, rien ne change — surtout pas se rendre injoignable sans le
  // savoir. C'est la même prudence que le secteur du jour.
  var JOURS_ETAT = { mode: false, avis: {}, travaille: null };

  function isoPlusJours(n) {
    var d = new Date();
    d.setDate(d.getDate() + n);
    return d.toISOString().slice(0, 10);
  }

  V2.rdvJours = {
    charger: function () {
      var c = sb(), u = uid();
      if (!c || !u) return Promise.resolve(JOURS_ETAT);
      return c.from('rdv_secteur_jour').select('date, ouvert').eq('user_id', u)
        .gte('date', isoPlusJours(0)).lte('date', isoPlusJours(56))
        .then(function (r) {
          JOURS_ETAT.avis = {};
          ((r && r.data) || []).forEach(function (x) {
            if (x && x.ouvert != null) JOURS_ETAT.avis[x.date] = x.ouvert;
          });
          return JOURS_ETAT;
        }, function () { return JOURS_ETAT; });
    },

    // Bascule le mode. Affichage optimiste puis retour arrière si l'écriture
    // échoue : une action ne recharge jamais l'écran.
    mode: function (actif) {
      var c = sb(), u = uid();
      if (!c || !u) { V2.toast('Connectez-vous pour régler vos journées.'); return; }
      var avant = JOURS_ETAT.mode;
      JOURS_ETAT.mode = !!actif;
      V2.rdvJours.repeindre();
      c.from('rdv_dispo').upsert({ user_id: u, jours_choisis: !!actif },
                                 { onConflict: 'user_id' })
        .then(function (r) {
          if (r && r.error) throw r.error;
          V2.toast(actif
            ? 'Seules les journées que vous cochez seront proposées.'
            : 'Toutes vos journées redeviennent proposables.');
        })
        .catch(function () {
          JOURS_ETAT.mode = avant;
          V2.rdvJours.repeindre();
          V2.toast('Impossible d’enregistrer ce réglage.');
        });
    },

    // Coche / décoche UNE journée.
    basculer: function (iso) {
      var c = sb(), u = uid();
      if (!c || !u) { V2.toast('Connectez-vous pour régler vos journées.'); return; }
      var avant = JOURS_ETAT.avis[iso];
      // En mode « je choisis », on bascule entre ouvert et rien.
      // En mode normal, on bascule entre fermé et rien.
      var neuf = JOURS_ETAT.mode ? (avant === true ? null : true)
                                 : (avant === false ? null : false);
      if (neuf === null) delete JOURS_ETAT.avis[iso]; else JOURS_ETAT.avis[iso] = neuf;
      V2.rdvJours.repeindre();
      // ⚠️ On écrit `ouvert = null` plutôt que d'effacer la ligne : elle peut
      // porter un secteur du jour, qu'une suppression emporterait avec elle.
      c.from('rdv_secteur_jour').upsert({ user_id: u, date: iso, ouvert: neuf },
                                        { onConflict: 'user_id,date' })
        .then(function (r) { if (r && r.error) throw r.error; })
        .catch(function () {
          if (avant === undefined) delete JOURS_ETAT.avis[iso];
          else JOURS_ETAT.avis[iso] = avant;
          V2.rdvJours.repeindre();
          V2.toast('Impossible d’enregistrer cette journée.');
        });
    },

    repeindre: function () {
      var z = document.getElementById('v2-rdvj-zone');
      if (z) z.innerHTML = V2.rdvJours.corps();
      var i = document.getElementById('v2-rdvj-mode');
      if (i) i.checked = JOURS_ETAT.mode;
    },

    corps: function () {
      var JJ = ['dim', 'lun', 'mar', 'mer', 'jeu', 'ven', 'sam'];
      var MM = ['janv', 'févr', 'mars', 'avr', 'mai', 'juin',
                'juil', 'août', 'sept', 'oct', 'nov', 'déc'];
      // Les journées où ce commercial travaille, d'après SA grille horaire.
      // Sans repli en dur : si la grille est vide, il n'y a rien à ouvrir.
      var trav = JOURS_ETAT.travaille || {};
      function ouvrable(js) { return !!(trav[String(js)] && trav[String(js)].length); }

      var cases = '', n = 0, i, iso, d, js, avis, cls, dit;
      for (i = 0; i < 70 && n < 25; i++) {
        iso = isoPlusJours(i);
        d = new Date(iso + 'T12:00:00');
        js = d.getDay();
        if (!ouvrable(js)) continue;              // pas un jour où il travaille
        n++;
        avis = JOURS_ETAT.avis[iso];
        // Ce que le pharmacien verra vraiment — même règle qu'en base.
        var ouvert = JOURS_ETAT.mode ? (avis === true) : (avis !== false);
        cls = ouvert ? 'v2-rdvj-c on' : 'v2-rdvj-c off';
        dit = ouvert ? 'ouverte à la réservation' : 'fermée';
        cases += '<button type="button" class="' + cls + '" ' +
          'aria-pressed="' + (ouvert ? 'true' : 'false') + '" ' +
          'onclick="V2.rdvJours.basculer(\'' + esc(iso) + '\')">' +
          '<span class="j">' + esc(JJ[js]) + '</span>' +
          '<span class="n">' + esc(d.getDate()) + '</span>' +
          '<span class="m">' + esc(MM[d.getMonth()]) + '</span>' +
          '<span class="v2-sr-only">' + esc(dit) + '</span></button>';
      }
      var ouvertes = 0, total = 0;
      (function () {
        var k, iso2, dd, j2;
        for (k = 0; k < 70 && total < 25; k++) {
          iso2 = isoPlusJours(k); dd = new Date(iso2 + 'T12:00:00'); j2 = dd.getDay();
          if (!ouvrable(j2)) continue;
          total++;
          var a = JOURS_ETAT.avis[iso2];
          if (JOURS_ETAT.mode ? (a === true) : (a !== false)) ouvertes++;
        }
      })();
      if (!total) {
        return '<p class="v2-rdvj-compte">Renseignez d’abord vos journées de travail ' +
          'ci-dessous — c’est parmi elles que vous choisirez.</p>';
      }
      return '<p class="v2-rdvj-compte"><b>' + ouvertes + '</b> journée' +
          (ouvertes > 1 ? 's' : '') + ' ouverte' + (ouvertes > 1 ? 's' : '') +
          ' sur les ' + total + ' prochaines' +
          (ouvertes === 0
            ? ' — <b>aucun pharmacien ne peut réserver</b>. Cochez au moins une journée.'
            : '') + '</p>' +
        '<div class="v2-rdvj-grille">' + cases + '</div>';
    }
  };

  V2.pages.rdvdispo = {
    needs: [],   // audité 11/09/2026 : aucune lecture du catalogue
    render: function (root) {
      ensureCss();
      var top = V2.topbar ? V2.topbar({ back: true, backTo: 'rdv', backLabel: 'Rendez-vous' }) : '';
      root.innerHTML = top + '<div class="v2-wrap narrow"><div class="v2-rdv-cap">' +
        '<h1>Mes disponibilités</h1><p>Chargement…</p></div></div>';

      Promise.all([
        V2.rdvDispo.charger(),
        // L'agenda est un confort : s'il ne répond pas, l'écran s'affiche
        // quand même avec les disponibilités saisies à la main.
        (V2.rdvAgenda ? V2.rdvAgenda.charger() : Promise.resolve(null)),
        (V2.rdvLien ? V2.rdvLien.charger() : Promise.resolve(null)),
        (V2.rdvNotif ? V2.rdvNotif.charger() : Promise.resolve(null)),
        (V2.rdvFlux ? V2.rdvFlux.charger() : Promise.resolve(null)),
        (V2.rdvJours ? V2.rdvJours.charger() : Promise.resolve(null))
      ]).then(function (res) {
        if (V2.route && V2.route.name !== 'rdvdispo') return;   // 11/09/2026 : l'écran a pu changer pendant l'attente
        var st = res[0], ag = res[1], lien = res[2], notif = res[3], flux = res[4];
        // Le mode vit dans rdv_dispo, déjà lu par charger().
        JOURS_ETAT.mode = !!(st.dispo && st.dispo.jours_choisis);
        JOURS_ETAT.travaille = (st.dispo && st.dispo.jours) || {};
        var d = st.dispo, k, jours = '';
        for (k = 1; k <= 5; k++) jours += ligneJour(String(k), d.jours && d.jours[String(k)]);

        var bl = (st.blocages || []).map(function (b) {
          return '<li><b>' + esc(b.date) + '</b> · ' + esc(MOMENTS[b.moment] || b.moment) +
            '<button class="v2-btn v2-btn-ghost" style="min-height:44px;margin-left:auto" ' +
            // Valeur dans un onclick : elle traverse HTML puis JS — on neutralise
            // les quotes à la source, esc() seul ne suffirait pas.
            'onclick="V2.rdvDispo.debloquer(\'' + esc(String(b.date).replace(/[^0-9-]/g, '')) +
            '\',\'' + esc(String(b.moment).replace(/[^a-z_]/g, '')) + '\')">retirer</button></li>';
        }).join('');

        root.innerHTML = top + '<div class="v2-wrap narrow">' +
          '<div class="v2-rdv-cap"><h1>Mes disponibilités</h1>' +
            '<p>Ce que les pharmaciens pourront réserver quand vous leur envoyez un lien. ' +
            'Décochez un jour pour qu’il n’apparaisse jamais.</p></div>' +

          '<div class="v2-rdvd-sec">Mon lien de réservation</div>' +
          (V2.rdvLien ? V2.rdvLien.bloc(lien) : '') +

          '<div class="v2-rdvd-sec">Mon agenda</div>' +
          (V2.rdvAgenda ? V2.rdvAgenda.bloc(ag) : '') +

          '<div class="v2-rdvd-sec">Être prévenu</div>' +
          (V2.rdvNotif ? V2.rdvNotif.bloc(notif) : '') +

          '<div class="v2-rdvd-sec">Mes rendez-vous dans mon agenda</div>' +
          (V2.rdvFlux ? V2.rdvFlux.bloc(flux) : '') +

          '<div class="v2-rdvd-sec">Mes journées</div>' + jours +

          '<div class="v2-rdvd-sec">Réglages</div>' +
          '<div class="v2-rdvd-num">' +
            '<div><b>Durée d’un rendez-vous</b><input type="number" id="rd-duree" min="15" max="180" step="15" value="' +
              esc(d.duree_min || 45) + '" /><small>minutes — ce chiffre est <b>annoncé</b> ' +
              'dans vos mails et bloqué dans votre agenda</small></div>' +
            '<div><b>Marge de route</b><input type="number" id="rd-marge" min="0" max="60" step="5" value="' +
              esc(d.marge_route_min || 15) + '" /><small>minutes entre deux RDV</small></div>' +
            '<div><b>Mon téléphone</b><input type="tel" id="rd-tel" value="' + esc(d.tel || '') +
              '" placeholder="06 12 34 56 78" /><small>donné au pharmacien en cas d’empêchement</small></div>' +
            '<div><b>Ma fonction</b><input type="text" id="rd-fonction" maxlength="80" value="' +
              esc(d.fonction || '') + '" placeholder="Responsable de secteur" /><small>' +
              (d.fonction
                ? 'apparaît sous votre nom dans la signature de vos mails'
                : 'sans elle, votre signature n’affiche que votre nom — rien n’est inventé') +
              '</small></div>' +
            // Réservée au compte qui a le diaporama de RDV (Will) : affichée plus bas si la base le confirme.
            '<div id="rd-mail-bloc" style="display:none"><b>Mon adresse mail</b><input type="email" id="rd-mail" maxlength="120" value="' +
              esc(d.mail || '') + '" placeholder="prenom.nom@integralpharma.fr" autocomplete="email" /><small>' +
              'votre adresse @integralpharma.fr, sur la diapo contact de votre diaporama de RDV</small></div>' +
            '<div><b>Je pars de</b><input type="text" id="rd-depart" value="' + esc(d.depart_label || '') +
              '" placeholder="Nantes" /><small>' +
              (d.depart_lat != null
                ? 'le temps de route depuis chez vous est pris en compte'
                : 'sans ça, on peut vous proposer 9 h à 300 km') +
              '</small></div>' +
          '</div>' +

          '<div class="v2-rdvd-actions">' +
            '<button class="v2-btn v2-btn-primary" onclick="V2.rdvDispo.enregistrer()">Enregistrer</button>' +
          '</div>' +

          '<div class="v2-rdvd-sec">Les journées que j’ouvre</div>' +
          '<div class="v2-rdvj-tete">' +
            '<span class="tx"><b>Je choisis moi-même mes journées</b>' +
            '<small>Décoché, toutes vos journées de travail sont proposées aux ' +
            'pharmaciens, sauf celles que vous fermez. Coché, seules celles que vous ' +
            'cochez le sont.</small></span>' +
            '<label class="v2-rdvj-bascule"><input type="checkbox" id="v2-rdvj-mode" ' +
              (JOURS_ETAT.mode ? 'checked ' : '') +
              'onchange="V2.rdvJours.mode(this.checked)" /> Activer</label>' +
          '</div>' +
          '<div id="v2-rdvj-zone">' + (V2.rdvJours ? V2.rdvJours.corps() : '') + '</div>' +

          '<div class="v2-rdvd-sec">Je ne suis pas disponible</div>' +
          '<div class="v2-rdvd-bl">' +
            '<input type="date" id="rd-bl" />' +
            '<button class="v2-btn" style="min-height:44px" onclick="V2.rdvDispo.bloquer(\'matin\')">Matin</button>' +
            '<button class="v2-btn" style="min-height:44px" onclick="V2.rdvDispo.bloquer(\'apres_midi\')">Après-midi</button>' +
            '<button class="v2-btn" style="min-height:44px" onclick="V2.rdvDispo.bloquer(\'journee\')">Toute la journée</button>' +
          '</div>' +
          (bl ? '<ul class="v2-rdvd-list">' + bl + '</ul>'
              : '<p class="v2-rdvd-vide">Aucune indisponibilité enregistrée.</p>') +
        '</div>';

        // Le mode d'emploi s'affiche d'emblée : sans lui, personne ne trouve
        // l'adresse de son agenda — elle est enterrée dans les réglages.
        // 23/11/2026 : sans argument, l'outil présélectionné (agenda branché, sinon adresse du compte).
        if (V2.rdvAgenda) V2.rdvAgenda.aide();
        if (V2.rdvFlux) V2.rdvFlux.aide('iphone');
        if (V2.diapoRdv && V2.diapoRdv.verifier) V2.diapoRdv.verifier().then(function (ok) {
          var b = document.getElementById('rd-mail-bloc'); if (ok && b) b.style.display = '';
        });
      });
    }
  };
})();
