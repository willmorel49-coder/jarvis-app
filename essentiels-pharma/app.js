/* ═══════════════════════════════════════════════
   OPSO SANTÉ — Pilotage app.js
   Vanilla JS + SheetJS + Chart.js
   Auth & data: Supabase
═══════════════════════════════════════════════ */

// ── CONSTANTS ────────────────────────────────

// ── FOCUS PRESERVATION ───────────────────────
// Les renders détruisent le DOM via innerHTML, ce qui fait perdre le focus
// des inputs de recherche. Ce handler global réattribue le focus à un input
// équivalent (même classe + même placeholder) juste après le re-render.
(function() {
  if (typeof document === 'undefined') return;
  document.addEventListener('input', (e) => {
    const tgt = e.target;
    if (!tgt || tgt.tagName !== 'INPUT') return;
    if (['checkbox', 'radio', 'file', 'submit', 'button'].includes(tgt.type)) return;
    const sel  = tgt.selectionStart;
    const cls  = tgt.className;
    const ph   = tgt.placeholder;
    const name = tgt.name || '';
    requestAnimationFrame(() => {
      if (tgt.isConnected) return; // pas de re-render, focus toujours OK
      const classSel = (cls || '').split(' ').filter(Boolean)
        .map(c => '.' + (window.CSS && CSS.escape ? CSS.escape(c) : c)).join('');
      const candidates = Array.from(document.querySelectorAll(`input${classSel}`));
      const match = candidates.find(el => el.placeholder === ph && (el.name || '') === name)
                 || candidates[0];
      if (match) {
        match.focus();
        try { match.setSelectionRange(sel, sel); } catch(_) {}
      }
    });
  }, true);
})();

// ── KEYBOARD SHORTCUTS ───────────────────────
// "/" focus la première barre de recherche visible. "Escape" la vide.
// Skip si l'user tape déjà dans un input/textarea ou si une modale est ouverte.
(function() {
  if (typeof document === 'undefined') return;
  const isTypingTarget = el => el && (
    el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' ||
    el.isContentEditable || (el.getAttribute && el.getAttribute('contenteditable') === 'true')
  );
  const findVisibleSearchInput = () => {
    const candidates = document.querySelectorAll('input[type="text"][placeholder*="echerche"], input[type="text"][placeholder*="echercher"], input.offil-search, input.opso-search');
    for (const el of candidates) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.top < window.innerHeight && r.bottom > 0) return el;
    }
    return null;
  };
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !isTypingTarget(e.target) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const input = findVisibleSearchInput();
      if (input) { e.preventDefault(); input.focus(); input.select(); }
      return;
    }
    // Escape sur un input de recherche : vide la valeur et relance la recherche
    if (e.key === 'Escape' && e.target && e.target.tagName === 'INPUT' && e.target.value) {
      const placeholder = (e.target.placeholder || '').toLowerCase();
      if (placeholder.includes('echerche') || placeholder.includes('echercher')) {
        e.target.value = '';
        e.target.dispatchEvent(new Event('input', { bubbles: true }));
      }
    }
  });
})();

// ── SUPABASE ──────────────────────────────────
const sb = supabase.createClient(window.SUPABASE_URL, window.SUPABASE_ANON_KEY);

const isMobile = () => window.innerWidth < 768;

const PHARMA_COLORS = ['#2F7D1A','#059669','#0284C7','#7C3AED','#e8a317','#d04a4a','#0891B2','#6D28D9','#D97706','#DC2626'];

// ── Palette charts OPSO ─────────────────────────────────────
const OPSO_CHART_PALETTE = [
  '#2F7D1A', // opso-green
  '#256614', // opso-green-dark
  '#dddf4b', // opso-accent lime
  '#0284c7', // bleu
  '#7c3aed', // purple
  '#f97316', // orange
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#84cc16', // lime
  '#6366f1', // indigo
];

function getOpsoChartColor(i) {
  return OPSO_CHART_PALETTE[i % OPSO_CHART_PALETTE.length];
}

// Nombre de mois couverts par les achats groupement (WML_MONTHS) — pour les moyennes mensuelles.
function wmlNMonths() {
  return (typeof WML_MONTHS !== 'undefined' && WML_MONTHS.length) ? WML_MONTHS.length : 4;
}
// Période couverte par les achats groupement (WML_MONTHS) — ex. "Jan–Juin 2026".
function wmlPeriod() {
  const ab = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
  const ms = (typeof WML_MONTHS !== 'undefined' && WML_MONTHS.length) ? WML_MONTHS : ['2026-01','2026-04'];
  const f = ms[0].split('-'), l = ms[ms.length-1].split('-');
  // 14/10/2026 — année 2027 : sur deux années, chaque borne porte la sienne (« Jan 2026–Jan 2027 »)
  if (f[0] !== l[0]) return ab[(+f[1])-1] + ' ' + f[0] + '–' + ab[(+l[1])-1] + ' ' + l[0];
  return ab[(+f[1])-1] + '–' + ab[(+l[1])-1] + ' ' + l[0];
}
// Année du dernier mois des achats groupement (WML_MONTHS) — pour les titres et noms de fichiers.
function wmlAnnee() {
  const ms = (typeof WML_MONTHS !== 'undefined' && WML_MONTHS.length) ? WML_MONTHS : ['2026-01'];
  return ms[ms.length-1].split('-')[0];
}

function getOpsoChartColorPale(i) {
  const c = getOpsoChartColor(i);
  return c + '33'; // 20% alpha
}

// ── Notification badges ──────────────────────────────────────
function _computeNavBadges() {
  const badges = {};

  // Visites en retard → badge rouge sur nav "Pharmacies"
  const parsePV = str => {
    if (!str || !str.trim() || str === 'null') return null;
    const parts = str.trim().split('/');
    if (parts.length === 3) {
      const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
      return isNaN(d) ? null : d;
    }
    return null;
  };

  if (typeof CLIENTS !== 'undefined' && state?.pharmacies?.length) {
    const today = new Date(); today.setHours(0,0,0,0);
    const clientsByName = new Map();
    for (const c of CLIENTS) {
      if (c.nom) clientsByName.set((c.nom || '').trim().toUpperCase().replace(/\s+/g,' '), c);
    }
    let nLate = 0;
    for (const ph of state.pharmacies) {
      const ci = clientsByName.get((ph.name || '').trim().toUpperCase().replace(/\s+/g,' '));
      const d = parsePV(ci?.prochaineVisite);
      if (d && d < today) nLate++;
    }
    if (nLate > 0) badges.pharmacies = { count: nLate, type: 'warning' };
  }

  return badges;
}

function _refreshNavBadges() {
  const badges = _computeNavBadges();

  // Sidebar nav-items
  document.querySelectorAll('.nv-tab[data-page]').forEach(el => {
    const page = el.dataset.page;
    el.querySelectorAll('.notif-badge').forEach(b => b.remove());
    if (badges[page]) {
      const b = badges[page];
      const badge = document.createElement('span');
      badge.className = 'notif-badge' + (b.type === 'warning' ? ' warning' : '') + (b.count > 5 ? ' pulse' : '');
      badge.textContent = b.count > 99 ? '99+' : String(b.count);
      badge.setAttribute('aria-label', b.count + ' element' + (b.count > 1 ? 's' : '') + ' a traiter');
      el.appendChild(badge);
    }
  });

  // Mobile nav-items
  document.querySelectorAll('.mobile-nav-item[data-page]').forEach(el => {
    const page = el.dataset.page;
    el.querySelectorAll('.notif-badge').forEach(b => b.remove());
    if (badges[page]) {
      const b = badges[page];
      const badge = document.createElement('span');
      badge.className = 'notif-badge dot' + (b.type === 'warning' ? ' warning' : '');
      badge.setAttribute('aria-label', b.count + ' element' + (b.count > 1 ? 's' : ''));
      el.appendChild(badge);
    }
  });

  _refreshFABState();
}

function _refreshFABState() {
  const fab = document.getElementById('fab-quick');
  if (!fab) return;
  const badges = _computeNavBadges();
  const hasUrgent = (badges.pharmacies?.count || 0) > 0;
  fab.classList.toggle('has-urgent', hasUrgent);
}

// Refresh badges au load et a chaque navigation
document.addEventListener('DOMContentLoaded', () => {
  setTimeout(_refreshNavBadges, 1000);
  // Refresh toutes les 60 secondes (au cas ou les dates changent)
  setInterval(_refreshNavBadges, 60000);
});

// ── STATE ────────────────────────────────────
let state = {
  user: null,
  pharmacies: [],
  imports: [],
  sales: [],
  currentPage: 'dashboard',
  charts: {},
  sim: { pharmacyId: null, name: 'Simulation 1', items: [] },
};


// ── 03/09/2026 — neutralisation anti-XSS à la SOURCE ────────────────────────
// Les noms de pharmacie (modifiables par un collègue) et les libellés produit
// (venus de fichiers Excel de tiers) étaient injectés bruts dans des dizaines
// d'innerHTML : un nom piégé « <img onerror=...> » volait la session de toute
// l'équipe. On retire ici les 3 caractères qui ouvrent une balise ou cassent
// un attribut — AUCUN nom ou libellé légitime n'en contient, donc rien ne
// change à l'affichage. C'est la barrière la plus sûre : une seule passe, en
// amont de tous les rendus.
function _neutXss(v) {
  return (v == null) ? v : String(v).replace(/[<>"]/g, '');
}
function _neutRows(rows, champs) {
  (rows || []).forEach(function (r) {
    champs.forEach(function (c) { if (r && r[c] != null) r[c] = _neutXss(r[c]); });
  });
  return rows;
}

// ── STORAGE ──────────────────────────────────
async function load() {
  let pharmacies = [], imports = [], sales = [];
  try {
    const [r1, r2, r3] = await Promise.all([
      sb.from('pharmacies').select('*').order('name'),
      sb.from('imports').select('*').order('imported_at', { ascending: false }),
      sb.from('sales').select('id,import_id,pharmacy_id,month,year,art_designation,art_code,art_id,art_famille,qte,pu_brut,pu_net,mnt_net_ht').limit(20000),
    ]);
    pharmacies = _neutRows(r1.data || [], ['name', 'ville']);
    imports    = _neutRows(r2.data || [], ['filename']);
    sales      = _neutRows(r3.data || [], ['art_designation', 'art_famille']);
  } catch(e) {
    console.warn('[OPSO] Supabase load failed, continuing with static data:', e);
  }
  const allPharmas = (pharmacies || []).map(p => ({ id: p.id, name: p.name, code: p.code, color: p.color, ville: p.ville, cp: p.cp }));
  // Périmètre Essentiels Pharma = listing officiel des adhérents (OPSO_LISTING_2026, 129 officines).
  // On affiche TOUTES les officines du listing, reliées aux données existantes par CODE CIP.
  // Celles présentes dans la base (= qui commandent déjà) sont marquées inDb=true.
  const listing = (typeof OPSO_LISTING_2026 !== 'undefined' && OPSO_LISTING_2026.length)
    ? OPSO_LISTING_2026
    : (typeof OPSO_ADHERENTS !== 'undefined' ? OPSO_ADHERENTS : []);
  if (listing.length) {
    const norm = c => String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, '');
    const byCip = {}, byName = {};
    allPharmas.forEach(p => {
      const c = norm(p.code); if (c && !byCip[c]) byCip[c] = p;
      const n = (p.name || '').trim().toUpperCase(); if (n && !byName[n]) byName[n] = p;
    });
    state.pharmacies = listing.map(a => {
      const cip = norm(a.cip || a.code);
      const db = byCip[cip] || byName[(a.nom || a.name || '').trim().toUpperCase()];
      return {
        id: db ? db.id : ('LST-' + (cip || (a.nom || a.name || '').trim())),
        name: (db && db.name) || a.nom || a.name || '',
        code: cip || (db && db.code) || '',
        color: (db && db.color) || '#9aa0a3',
        ville: a.ville || (db && db.ville) || '',
        cp: a.cp || (db && db.cp) || '',
        perimetre: a.perimetre || '',
        inDb: !!db,
      };
    });
  } else {
    state.pharmacies = allPharmas;
  }
  const opsoPhIds = new Set(state.pharmacies.map(p => p.id));
  state.imports    = (imports || [])
    .filter(i => opsoPhIds.has(i.pharmacy_id))
    .map(i => ({ id: i.id, pharmacyId: i.pharmacy_id, month: i.month, year: i.year, filename: i.filename, importedAt: i.imported_at, filePath: i.file_path || null }));
  state.sales      = (sales || [])
    .filter(s => opsoPhIds.has(s.pharmacy_id))
    .map(s => ({
    id: s.id, importId: s.import_id, pharmacyId: s.pharmacy_id,
    month: s.month, year: s.year,
    artDesignation: s.art_designation, artCode: s.art_code, artId: s.art_id,
    artFamille: s.art_famille || null,
    qte: parseFloat(s.qte)||0, puBrut: parseFloat(s.pu_brut)||0,
    puNet: parseFloat(s.pu_net)||0, mntNetHt: parseFloat(s.mnt_net_ht)||0,
  }));
  if (typeof _invalidateSalesCache === 'function') _invalidateSalesCache();
}

// ── STORAGE ──────────────────────────────────
const STORAGE_BUCKET = 'excel-imports';

async function uploadImportFile(file, importId) {
  try {
    const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, '_');
    const path = `${state.user.id}/${importId}_${safeName}`;
    const { error } = await sb.storage.from(STORAGE_BUCKET).upload(path, file, { upsert: true });
    if (error) { console.warn('Storage upload failed:', error.message); return null; }
    await sb.from('imports').update({ file_path: path }).eq('id', importId);
    return path;
  } catch(e) { console.warn('Storage error:', e); return null; }
}

async function downloadImportFile(filePath) {
  if (!filePath) { showToast('Fichier non disponible', 'error'); return; }
  try {
    const { data, error } = await sb.storage.from(STORAGE_BUCKET).createSignedUrl(filePath, 3600);
    if (error || !data?.signedUrl) { showToast('Fichier non disponible', 'error'); return; }
    const a = document.createElement('a');
    a.href = data.signedUrl;
    a.download = filePath.split('_').slice(1).join('_');
    document.body.appendChild(a); a.click(); document.body.removeChild(a);
  } catch(e) { showToast('Erreur téléchargement', 'error'); }
}

async function deleteImportFile(filePath) {
  if (!filePath) return;
  try { await sb.storage.from(STORAGE_BUCKET).remove([filePath]); } catch(e) {}
}

// ── Export calendrier .ics ──────────────────────────────────
function _icsEscape(s) {
  return String(s || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
}
function _icsDate(d) {
  // Format YYYYMMDD pour event journee entiere
  return d.getFullYear() + String(d.getMonth()+1).padStart(2,'0') + String(d.getDate()).padStart(2,'0');
}
function _icsDateTime(d) {
  // Format YYYYMMDDTHHmmssZ
  return d.getUTCFullYear() + String(d.getUTCMonth()+1).padStart(2,'0') + String(d.getUTCDate()).padStart(2,'0')
       + 'T' + String(d.getUTCHours()).padStart(2,'0') + String(d.getUTCMinutes()).padStart(2,'0') + '00Z';
}

function exportVisitsToICS() {
  const parsePV = str => {
    if (!str || !str.trim() || str === 'null') return null;
    const parts = str.trim().split('/');
    if (parts.length === 3) {
      const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
      return isNaN(d) ? null : d;
    }
    return null;
  };

  // Collecter toutes les visites planifiees + enregistrees
  const events = [];

  // Planifiees (depuis CLIENTS.prochaineVisite)
  if (typeof CLIENTS !== 'undefined' && state?.pharmacies?.length) {
    const clientsByName = new Map();
    for (const c of CLIENTS) {
      if (c.nom) clientsByName.set((c.nom || '').trim().toUpperCase().replace(/\s+/g,' '), c);
    }
    for (const ph of state.pharmacies) {
      const ci = clientsByName.get((ph.name || '').trim().toUpperCase().replace(/\s+/g,' '));
      const d = parsePV(ci?.prochaineVisite);
      if (!d) continue;
      events.push({
        uid: 'opso-planned-' + ph.id + '-' + _icsDate(d) + '@opsosante.fr',
        date: d,
        type: 'planned',
        ph,
        adr: ci?.adresse,
        cp: ci?.cp,
        ville: ci?.ville,
        tel: ci?.tel,
      });
    }
  }

  // Enregistrees (depuis loadVisitLog)
  if (typeof loadVisitLog === 'function') {
    const log = loadVisitLog();
    for (const phId of Object.keys(log)) {
      const ph = state.pharmacies.find(p => p.id === phId);
      if (!ph) continue;
      for (const v of (log[phId] || [])) {
        const d = new Date(v.date);
        if (isNaN(d)) continue;
        events.push({
          uid: 'opso-done-' + ph.id + '-' + v.id + '@opsosante.fr',
          date: d,
          type: 'done',
          ph,
          note: v.note,
        });
      }
    }
  }

  if (!events.length) {
    if (typeof showToast === 'function') showToast('Aucune visite à exporter', 'info');
    return;
  }

  // Construire iCal
  const now = new Date();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Essentiels Pharma//Pilotage groupement//FR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-CALNAME:Essentiels Pharma — Visites pharmacies',
    'X-WR-TIMEZONE:Europe/Paris',
  ];

  for (const ev of events) {
    const isPlanned = ev.type === 'planned';
    const summary = (isPlanned ? '📅 ' : '✓ ') + 'Visite ' + (ev.ph.name || 'pharmacie');
    const descParts = [];
    if (ev.adr || ev.cp || ev.ville) {
      descParts.push('Adresse : ' + [ev.adr, ev.cp, ev.ville].filter(Boolean).join(' '));
    }
    if (ev.tel) descParts.push('Téléphone : ' + ev.tel);
    if (ev.note) descParts.push('Note : ' + ev.note);
    descParts.push('Source : Essentiels Pharma');

    lines.push('BEGIN:VEVENT');
    lines.push('UID:' + ev.uid);
    lines.push('DTSTAMP:' + _icsDateTime(now));
    lines.push('DTSTART;VALUE=DATE:' + _icsDate(ev.date));
    // event journee entiere — DTEND = lendemain
    const dEnd = new Date(ev.date);
    dEnd.setDate(dEnd.getDate() + 1);
    lines.push('DTEND;VALUE=DATE:' + _icsDate(dEnd));
    lines.push('SUMMARY:' + _icsEscape(summary));
    lines.push('DESCRIPTION:' + _icsEscape(descParts.join('\n')));
    if (ev.adr || ev.ville) {
      lines.push('LOCATION:' + _icsEscape([ev.adr, ev.cp, ev.ville].filter(Boolean).join(' ')));
    }
    lines.push('STATUS:' + (isPlanned ? 'TENTATIVE' : 'CONFIRMED'));
    lines.push('CATEGORIES:Essentiels,Visite,' + (isPlanned ? 'Planifiée' : 'Enregistrée'));
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');

  // Telechargement
  const ics = lines.join('\r\n');
  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'opso-visites-' + new Date().toISOString().slice(0,10) + '.ics';
  a.click();
  URL.revokeObjectURL(url);

  if (typeof showToast === 'function') {
    showToast(events.length + ' visite' + (events.length>1?'s':'') + ' exportée' + (events.length>1?'s':'') + ' (.ics)', 'success');
  }
  if (typeof trackEvent === 'function') trackEvent('ics_exported', { count: events.length });
}

// ── AUTH ─────────────────────────────────────

// ── Tarif Pharmazon (conditions d'un TIERS) — plus jamais dans le dépôt ──
// 03/09/2026 : PHARMAZON_DATA / PHARMAZON_NOM portaient 8 976 prix négociés
// Pharmazon dans un dépôt PUBLIC. Les conditions d'un tiers ne se republient
// jamais (règle §8). Le fichier vit sur Supabase et n'arrive qu'avec une
// session ouverte. Tous les lecteurs sont gardés par `typeof !== 'undefined'` :
// tant qu'il n'est pas là, l'app marche, simplement sans la colonne Pharmazon.
// ── Chargeur générique de fichier protégé, avec rangement local ─────────
// (03/09/2026, généralise le chargeur Pharmazon du matin même.)
// Le TEXTE est rangé sous une clé fixe (nom + version) : téléchargé une fois
// par version, servi depuis l'appareil ensuite — c'est ce qui a manqué le
// 15/08 quand les adresses signées, jamais mises en cache, retéléchargeaient
// tout à chaque ouverture. Exécution par <script> blob : un `const` du
// fichier garde exactement la même portée qu'avec une balise ordinaire.
const PROTEGE_VER = '20261110d';
const _protegeFait = {};
function chargerProtege(fichier, apres) {
  if (_protegeFait[fichier]) { if (apres) apres(true); return Promise.resolve(true); }
  return new Promise((fin) => {
    const ok = (texte) => {
      const u = URL.createObjectURL(new Blob([texte], { type: 'text/javascript' }));
      const s = document.createElement('script');
      s.src = u; s.async = false;
      s.onload = s.onerror = () => {
        URL.revokeObjectURL(u);
        _protegeFait[fichier] = true;
        if (apres) { try { apres(true); } catch (e) {} }
        fin(true);
      };
      document.head.appendChild(s);
    };
    const ko = () => { if (apres) { try { apres(false); } catch (e) {} } fin(false); };
    const telecharger = (c) => {
      sb.storage.from('donnees-protegees').createSignedUrl(fichier, 3600)
        .then(r => {
          const url = r && r.data && r.data.signedUrl;
          if (!url) throw new Error('adresse refusée');
          return fetch(url);
        })
        .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
        .then(t => {
          if (!t || t.length < 10) throw new Error('vide');
          try { if (c) c.put('https://protege.local/' + fichier, new Response(t)); } catch (e) {}
          ok(t);
        })
        .catch(ko);
    };
    try {
      caches.open('protege-' + PROTEGE_VER).then(c => {
        try { caches.keys().then(ks => ks.forEach(k => { if (k.indexOf('protege-') === 0 && k !== 'protege-' + PROTEGE_VER) caches.delete(k); })); } catch (e) {}
        c.match('https://protege.local/' + fichier).then(hit => {
          if (hit) { hit.text().then(ok, () => telecharger(c)); return; }
          telecharger(c);
        }, () => telecharger(c));
      }, () => telecharger(null));
    } catch (e) { telecharger(null); }
  });
}

function chargerTarifPharmazon() {
  if (typeof PHARMAZON_DATA !== 'undefined') return Promise.resolve(true);
  return chargerProtege('pharmazon-b2b-data.js', () => {
    try { if (typeof PHARMAZON_DATA !== 'undefined') window.PHARMAZON_DATA = PHARMAZON_DATA; } catch (e) {}
    try { if (typeof PHARMAZON_NOM !== 'undefined') window.PHARMAZON_NOM = PHARMAZON_NOM; } catch (e) {}
  });
}

// Le benchmark public est ALLÉGÉ (03/09/2026) : prix_ip, remise_pct, offre_ip,
// ip_qty, ip_ca vivent dans bench-conditions.js, recollés ici par INDEX.
// Contrôle strict : si le fichier public a été régénéré sans re-découpage,
// on ne fusionne PAS — des prix décalés d'une ligne seraient pires qu'absents.
let _clientsCondFait = false;
function fusionnerClientsCond() {
  // le potentiel commercial et le CA (fiches clients) reviennent sur CLIENTS,
  // chargé par balise (const lexical). Le reste des fiches est public (annuaire).
  if (_clientsCondFait || typeof CLIENTS === 'undefined' || typeof window.CLIENTS_COND === 'undefined') return;
  const cc = window.CLIENTS_COND;
  for (const c of CLIENTS) { const v = cc[String(c.cip)]; if (v) { c.potentielGx = v[0]; c.ca2023 = v[1]; } }
  _clientsCondFait = true;
}
let _benchFusionne = false;
function fusionnerBenchConditions() {
  if (_benchFusionne || typeof BENCHMARK === 'undefined' || typeof window.BENCH_COND === 'undefined') return;
  const c = window.BENCH_COND;
  if (c.n !== BENCHMARK.length) { console.warn('bench-conditions : ' + c.n + ' vs ' + BENCHMARK.length + ' — fusion refusée'); return; }
  for (let i = 0; i < BENCHMARK.length; i++) {
    const o = BENCHMARK[i], r = c.rows[i];
    o.prix_ip = r[0]; o.remise_pct = r[1]; o.offre_ip = r[2]; o.ip_qty = r[3]; o.ip_ca = r[4];
  }
  _benchFusionne = true;
}

async function loadUserProfile() {
  try {
    const { data: { user }, error: userErr } = await sb.auth.getUser();
    if (userErr || !user) return false;
    const { data: profile } = await sb.from('user_profiles').select('*').eq('id', user.id).single();
    // Les fichiers protégés arrivent AVANT de rendre la main : l'app démarre
    // avec ses données, comme avant — le rangement local rend les ouvertures
    // suivantes instantanées. Un échec n'empêche pas la connexion : les
    // lecteurs sont gardés, les écrans concernés affichent leur état vide.
    await Promise.all([
      chargerTarifPharmazon(),
      chargerProtege('bench-conditions.js', () => fusionnerBenchConditions()),
      chargerProtege('clients-cond.js', () => fusionnerClientsCond()),
      chargerProtege('essentiels-reco-data.js')
    ]).catch(() => {});
    // Fallback si user_profiles vide ou table absente — on continue quand même
    state.user = {
      id:          user.id,
      email:       user.email,
      name:        profile?.name  || user.email.split('@')[0],
      role:        profile?.role  || 'admin',
      pharmacyIds: profile?.pharmacy_ids || null,
    };
    return true;
  } catch {
    return false;
  }
}

async function tryLogin(email, password) {
  const { error } = await sb.auth.signInWithPassword({ email, password });
  if (error) return false;
  return await loadUserProfile();
}

async function restoreSession() {
  const { data: { session } } = await sb.auth.getSession();
  if (!session) return false;
  return await loadUserProfile();
}

async function logout() {
  await sb.auth.signOut();
  // le rangement local des fichiers protégés part avec la session (poste partagé)
  try {
    const ks = await caches.keys();
    await Promise.all(ks.filter(k => k.indexOf('protege-') === 0).map(k => caches.delete(k)));
  } catch (e) {}
  _docsIPAcces = null;
  state.user = null;
  state.pharmacies = [];
  state.imports    = [];
  state.sales      = [];
  _invalidateSalesCache();
  state.currentPage = 'dashboard';
  document.getElementById('app').classList.remove('visible');
  document.getElementById('login-screen').style.display = 'flex';
}

// ── PHARMACY UTILS ────────────────────────────
function pharmaMetaFromFilename(filename) {
  const base = filename.replace(/\.(xlsx|xls|csv)$/i, '').trim();

  // WML multi-pharmacy format: WML_01_2026.xlsx
  const wmlMatch = base.match(/WML_(\d{2})_(\d{4})/i);
  if (wmlMatch) {
    return { name: 'WML', code: 'WML', color: PHARMA_COLORS[0], month: parseInt(wmlMatch[1]), year: parseInt(wmlMatch[2]), isWML: true };
  }

  // Format "ventes [nom pharmacie]" sans date → mois courant
  const ventesMatch = base.match(/^ventes[\s_]+(.+)/i);
  if (ventesMatch) {
    const nomRaw = ventesMatch[1].trim();
    const nom    = nomRaw.replace(/\b\w/g, c => c.toUpperCase());
    const code   = nom.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 5);
    const now    = new Date();
    const color  = PHARMA_COLORS[Math.abs([...nom].reduce((a,c) => a + c.charCodeAt(0), 0)) % PHARMA_COLORS.length];
    return { name: nom, code, color, month: now.getMonth() + 1, year: now.getFullYear() };
  }

  const monthYearMatch = base.match(/(\d{2})\s+(\d{2,4})$/);
  let month = null, year = null, namePart = base;
  if (monthYearMatch) {
    month = parseInt(monthYearMatch[1]);
    year  = parseInt(monthYearMatch[2]);
    if (year < 100) year += 2000;
    namePart = base.slice(0, base.length - monthYearMatch[0].length).trim();
  }
  const name = namePart
    .replace(/^Phie\s+/i, 'Pharmacie ')
    .replace(/^Ph\s+/i,   'Pharmacie ')
    .replace(/\b\w/g, c => c.toUpperCase());
  const code  = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 4);
  const color = PHARMA_COLORS[state.pharmacies.length % PHARMA_COLORS.length];
  return { name, code, color, month, year };
}

// ── EXCEL PARSING ─────────────────────────────
function parseExcel(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = e => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array' });
        const ws = wb.Sheets[wb.SheetNames[0]];
        const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
        resolve(rows);
      } catch(err) { reject(err); }
    };
    reader.onerror = reject;
    reader.readAsArrayBuffer(file);
  });
}

function normalizeRow(row) {
  // Map any column naming variation
  const get = (...keys) => { for (const k of keys) if (row[k] !== undefined && row[k] !== null && row[k] !== '') return row[k]; return ''; };
  return {
    artDesignation: get('PLVDESIGNATION','ARTDESIGNATION','Art Designation','designation'),
    artCode:        String(get('ARTCODE','Art Code','code') || ''),
    artId:          get('ARTID','Art ID','id'),
    qte:            parseFloat(get('PLVQTE','Qte','qte')) || 0,
    puBrut:         parseFloat(get('PLVPUBRUT','PLVPUBRUT_MOY','PU Brut','pu_brut')) || 0,
    puNet:          parseFloat(get('PLVPUNET','PLVPUNET_MOY','PU Net','pu_net')) || 0,
    mntNetHt:       parseFloat(get('PLVMNTNETHT','PLVMNTNETHT_MOY','Mnt Net HT','mnt_net')) || 0,
    // WML-specific (null for old format)
    pharmacyName:   get('TIRSOCIETE') || null,
    pharmacyCode:   get('TIRCODE') || null,
    subfamily:      get('ARTSOUSFAMILLE') || null,
    nature:         get('ARTNATURE') || null,
    afmCode:        get('AFMCODE') || null,
  };
}

async function importMultiPharmaFile(file, month, year) {
  let rows;
  try { rows = await parseExcel(file); }
  catch(e) { return { ok: false, error: 'Erreur lecture fichier' }; }
  if (!rows.length) return { ok: false, error: 'Fichier vide' };

  // Group rows by pharmacy name
  const byPharma = {};
  for (const row of rows) {
    const norm = normalizeRow(row);
    if (!norm.pharmacyName || !norm.artDesignation) continue;
    const key = String(norm.pharmacyName).trim();
    if (!byPharma[key]) byPharma[key] = { name: key, code: String(norm.pharmacyCode || ''), rows: [] };
    byPharma[key].rows.push(norm);
  }

  const pharmacyGroups = Object.values(byPharma);
  if (!pharmacyGroups.length) return { ok: false, error: 'Aucune ligne valide' };

  let totalLines = 0;
  const importedPharmas = [];

  const opsoAllowed = opsoAdherentNoms();
  const opsoCIPs    = opsoListingCIPs();
  const normCip = c => String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, '');

  for (const group of pharmacyGroups) {
    // Vérifier listing OPSO : par code CIP (fiable) OU par nom normalisé
    if (opsoAllowed || opsoCIPs) {
      const nameOk = opsoAllowed && opsoAllowed.has(normPhName(group.name));
      const cipOk  = opsoCIPs && normCip(group.code) && opsoCIPs.has(normCip(group.code));
      if (!nameOk && !cipOk) {
        console.log(`[OPSO] Pharmacie ignorée (hors listing) : ${group.name} [${group.code}]`);
        continue;
      }
      // Si le nom du fichier WML ne correspond pas mais le CIP oui → utiliser le nom canonique OPSO
      if (!nameOk && cipOk) {
        const adh = OPSO_ADHERENTS.find(a => String(a.cip) === String(group.code));
        if (adh) group.name = adh.nom;
      }
    }

    // Find or create pharmacy — recherche par nom normalisé OU par code CIP
    let pharma = state.pharmacies.find(p =>
      normPhName(p.name) === normPhName(group.name) ||
      (group.code && p.code === String(group.code))
    );
    if (!pharma) {
      const code  = String(group.code || '').slice(-6) || group.name.replace(/^pharmacie\s+/i,'').split(/\s+/).map(w=>w[0]||'').join('').toUpperCase().slice(0,4);
      const color = PHARMA_COLORS[state.pharmacies.length % PHARMA_COLORS.length];
      const { data: inserted, error: phErr } = await sb.from('pharmacies').insert({ name: group.name, code, color }).select().single();
      if (phErr) continue;
      pharma = { id: inserted.id, name: inserted.name, code: inserted.code, color: inserted.color };
      state.pharmacies.push(pharma);
    }

    // Delete old import for same period (CASCADE removes its sales)
    if (month && year) {
      const oldImp = state.imports.find(i => i.pharmacyId === pharma.id && i.month === month && i.year === year);
      if (oldImp) {
        await sb.from('imports').delete().eq('id', oldImp.id);
        state.imports = state.imports.filter(i => i.id !== oldImp.id);
        state.sales   = state.sales.filter(s => s.importId !== oldImp.id);
        _invalidateSalesCache();
      }
    }

    // Insert import record
    const { data: imp, error: impErr } = await sb.from('imports')
      .insert({ pharmacy_id: pharma.id, month, year, filename: file.name, imported_by: state.user.id })
      .select().single();
    if (impErr) continue;
    const filePath = await uploadImportFile(file, imp.id);
    state.imports.unshift({ id: imp.id, pharmacyId: imp.pharmacy_id, month: imp.month, year: imp.year, filename: imp.filename, importedAt: imp.imported_at, filePath });

    // Build sales rows — WML stores sales as POSITIVE values (store as-is)
    const salesRows = group.rows.map(r => {
      const famille = classifyFromWMLRow(r.subfamily, r.nature, r.afmCode, r.puNet);
      return {
        _famille: famille,
        import_id: imp.id, pharmacy_id: pharma.id, month, year,
        art_designation: r.artDesignation,
        art_code: r.artCode,
        art_id: r.artId || null,
        art_famille: famille,
        qte:        r.qte,
        pu_brut:    r.puBrut,
        pu_net:     r.puNet,
        mnt_net_ht: r.mntNetHt,
      };
    });

    const BATCH = 500;
    let batchOk = true;
    for (let i = 0; i < salesRows.length; i += BATCH) {
      const { error: sErr } = await sb.from('sales').insert(
        salesRows.slice(i, i + BATCH).map(({ _famille, ...s }) => s)
      );
      if (sErr) { console.error('Sales insert error:', sErr); batchOk = false; break; }
      state.sales.push(...salesRows.slice(i, i + BATCH).map(s => ({
        id: crypto.randomUUID(), importId: s.import_id, pharmacyId: s.pharmacy_id,
        month: s.month, year: s.year,
        artDesignation: s.art_designation, artCode: s.art_code, artId: s.art_id,
        artFamille: s._famille,
        qte: s.qte, puBrut: s.pu_brut, puNet: s.pu_net, mntNetHt: s.mnt_net_ht,
      })));
      _invalidateSalesCache();
    }
    if (batchOk) {
      totalLines += salesRows.length;
      importedPharmas.push(pharma);
    }
  }

  if (importedPharmas.length === 0) {
    return { ok: false, error: `Aucune pharmacie importée — vérifiez la structure du fichier` };
  }
  return { ok: true, isMulti: true, pharmacies: importedPharmas, month, year, totalLines };
}

async function importFile(file) {
  const meta = pharmaMetaFromFilename(file.name);
  if (meta.isWML) return importMultiPharmaFile(file, meta.month, meta.year);
  const { name, code, color, month, year } = meta;
  let rows;
  try { rows = await parseExcel(file); }
  catch(e) { return { ok: false, error: 'Erreur lecture fichier' }; }
  if (!rows.length) return { ok: false, error: 'Fichier vide' };

  // 1. Vérifier que la pharmacie est dans le listing OPSO (par CIP, sinon par nom)
  const opsoAllowedSingle = opsoAdherentNoms();
  const opsoCIPsSingle = opsoListingCIPs();
  const nCip = String(code == null ? '' : code).replace(/\D/g, '').replace(/^0+/, '');
  if (opsoAllowedSingle || opsoCIPsSingle) {
    const okCip = opsoCIPsSingle && nCip && opsoCIPsSingle.has(nCip);
    const okNom = opsoAllowedSingle && opsoAllowedSingle.has(normPhName(name));
    if (!okCip && !okNom) {
      return { ok: false, error: `Pharmacie "${name}" non reconnue dans le listing Essentiels Pharma. Vérifiez le nom du fichier ou contactez votre administrateur.` };
    }
  }

  // 2. Find or create pharmacy in Supabase
  let pharma = state.pharmacies.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (!pharma) {
    const { data: inserted, error: phErr } = await sb.from('pharmacies').insert({ name, code, color }).select().single();
    if (phErr) return { ok: false, error: 'Erreur création pharmacie' };
    pharma = { id: inserted.id, name: inserted.name, code: inserted.code, color: inserted.color };
    state.pharmacies.push(pharma);
  }

  // 2. Delete old import for same pharma/period (CASCADE removes its sales)
  if (month && year) {
    const oldImp = state.imports.find(i => i.pharmacyId === pharma.id && i.month === month && i.year === year);
    if (oldImp) {
      await sb.from('imports').delete().eq('id', oldImp.id);
      state.imports = state.imports.filter(i => i.id !== oldImp.id);
      state.sales   = state.sales.filter(s => s.importId !== oldImp.id);
      _invalidateSalesCache();
    }
  }

  // 3. Insert import record
  const { data: imp, error: impErr } = await sb.from('imports')
    .insert({ pharmacy_id: pharma.id, month, year, filename: file.name, imported_by: state.user.id })
    .select().single();
  if (impErr) return { ok: false, error: 'Erreur création import' };
  const filePath = await uploadImportFile(file, imp.id);
  state.imports.unshift({ id: imp.id, pharmacyId: imp.pharmacy_id, month: imp.month, year: imp.year, filename: imp.filename, importedAt: imp.imported_at, filePath });

  // 4. Bulk insert sales rows in batches of 500
  const salesRows = rows.map(normalizeRow).filter(r => r.artDesignation).map(r => {
    const famille = classifyFromWMLRow(r.subfamily, r.nature, r.afmCode, r.puNet);
    return {
      _famille: famille,
      import_id: imp.id, pharmacy_id: pharma.id, month, year,
      art_designation: r.artDesignation, art_code: r.artCode, art_id: r.artId,
      art_famille: famille,
      qte: r.qte, pu_brut: r.puBrut, pu_net: r.puNet, mnt_net_ht: r.mntNetHt,
    };
  });
  const BATCH = 500;
  for (let i = 0; i < salesRows.length; i += BATCH) {
    const { error: sErr } = await sb.from('sales').insert(
      salesRows.slice(i, i + BATCH).map(({ _famille, ...s }) => s)
    );
    if (sErr) return { ok: false, error: sErr.message || sErr.code || 'Erreur insertion ventes' };
    state.sales.push(...salesRows.slice(i, i + BATCH).map(s => ({
      id: crypto.randomUUID(), importId: s.import_id, pharmacyId: s.pharmacy_id,
      month: s.month, year: s.year,
      artDesignation: s.art_designation, artCode: s.art_code, artId: s.art_id,
      artFamille: s._famille,
      qte: s.qte, puBrut: s.pu_brut, puNet: s.pu_net, mntNetHt: s.mnt_net_ht,
    })));
    _invalidateSalesCache();
  }

  return { ok: true, pharma, month, year, count: salesRows.length };
}

// ── DATA UTILS ────────────────────────────────
// ── Cache memoire getSales ──────────────────────────────────
const _salesCache = new Map();
let _salesCacheVersion = 0;
function _invalidateSalesCache() {
  _salesCache.clear();
  _salesCacheVersion++;
}
function _salesCacheKey(filter) {
  if (!filter) return '__all__';
  // Stringify deterministe : tri des clés
  const keys = Object.keys(filter).sort();
  return keys.map(k => k + ':' + filter[k]).join('|') || '__all__';
}

function getSales(filters = {}) {
  // Le filtre par rôle commercial dépend de state.user → on l'inclut dans la clé
  const roleKey = (state.user?.role === 'commercial' && state.user.pharmacyIds?.length)
    ? '__role:' + state.user.pharmacyIds.join(',')
    : '';
  const key = _salesCacheKey(filters) + roleKey;
  if (_salesCache.has(key)) return _salesCache.get(key);
  const result = _getSalesUncached(filters);
  _salesCache.set(key, result);
  return result;
}

function _getSalesUncached(filters = {}) {
  let data = state.sales;
  if (filters.pharmacyId) data = data.filter(s => s.pharmacyId === filters.pharmacyId);
  if (filters.month)      data = data.filter(s => s.month === filters.month);
  if (filters.year)       data = data.filter(s => s.year  === filters.year);
  // Role filter
  if (state.user?.role === 'commercial' && state.user.pharmacyIds?.length) {
    data = data.filter(s => state.user.pharmacyIds.includes(s.pharmacyId));
  }
  return data;
}

// ── CATEGORIES ────────────────────────────────
const CATS = {
  biosim:    { label: 'Biosimilaires',           color: '#6334C8', icon: '🧬' },
  generique: { label: 'Génériques',              color: '#047857', icon: '💊' },
  nr:        { label: 'Non remboursés',          color: '#7A4E00', icon: '🔴' },
  tch:       { label: 'Très chers (> 3000 €)',   color: '#8a1e3f', icon: '💠' },
  ch:        { label: 'Chers (468 – 3000 €)',    color: '#9D2A66', icon: '💎' },
  mi:        { label: 'Intermédiaire (4,33 – 468 €)', color: '#8A5A00', icon: '📊' },
  pp:        { label: 'Petits prix (≤ 4,33 €)',  color: '#256614', icon: '✓'  },
};
// Carte "Répartition par catégorie produit" (familles Intégral CATS) — finition CRM JARVIS.
// catObj = { fam: [ca, mg, qt] } (champ .cat de WML_DATA, agrégé ou par officine).
function wmlCatCard(catObj, title) {
  if (!catObj) return '';
  const entries = Object.entries(catObj).filter(([, v]) => v[0] > 0).sort((a, b) => b[1][0] - a[1][0]);
  if (!entries.length) return '';
  const fmtE = v => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v || 0);
  const total = entries.reduce((s, [, v]) => s + v[0], 0);
  const rows = entries.map(([k, [ca, mg]]) => {
    const c = CATS[k] || { label: k, color: '#94a3b8', icon: '•' };
    const pct = total > 0 ? (ca / total * 100) : 0;
    const tm = ca > 0 ? (mg / ca * 100) : 0;
    return `<div style="display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
      <div style="width:124px;display:flex;align-items:center;gap:6px;flex-shrink:0"><span>${c.icon}</span><span style="font-size:12px;font-weight:600;color:${c.color}">${c.label}</span></div>
      <div style="flex:1;height:8px;background:var(--bg3);border-radius:4px;overflow:hidden"><div style="width:${pct.toFixed(1)}%;height:100%;background:${c.color};border-radius:4px;transition:width .4s"></div></div>
      <div style="font-size:11px;color:var(--text3);width:30px;text-align:right;flex-shrink:0">${pct.toFixed(0)}%</div>
      <div style="font-size:12px;font-weight:700;width:78px;text-align:right;flex-shrink:0">${fmtE(ca)}</div>
      <div style="font-size:10px;color:var(--green);width:48px;text-align:right;flex-shrink:0" title="remise obtenue">${tm > 0 ? '+' + tm.toFixed(1) + '%' : '—'}</div>
    </div>`;
  }).join('');
  return `<div class="card" style="margin-bottom:16px">
    <div class="card-header" style="padding:14px 20px">
      <div class="section-header-title"><div class="section-header-icon">🏷️</div>
        <div class="section-header-text"><h2>${title || 'Répartition par catégorie produit'}</h2>
          <div class="section-header-sub">${wmlPeriod()} · CA HT par famille Intégral · remise = taux obtenu</div></div></div>
      <div style="font-size:22px;font-weight:900;color:var(--opso-green)">${fmtE(total)}</div>
    </div>
    <div style="padding:0 20px 12px">${rows}</div>
  </div>`;
}

// Carte "Focus GLP-1" (Wegovy · Mounjaro…) — blockbusters non-remboursés, stars du moment.
function wmlGlp1Card() {
  if (typeof WML_GLP1 === 'undefined' || !WML_GLP1 || !WML_GLP1.ca) return '';
  const g = WML_GLP1;
  const fmtE = v => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(v || 0);
  const maxB = Math.max.apply(null, g.brands.map(b => b[1])) || 1;
  const brandRows = g.brands.filter(b => b[1] > 0).map(b => {
    const pct = (b[1] / maxB * 100);
    return `<div style="display:flex;align-items:center;gap:10px;padding:6px 0">
      <div style="width:96px;font-size:12px;font-weight:800;color:var(--opso-green-text,#2E7D14);flex-shrink:0">${b[0]}</div>
      <div style="flex:1;height:9px;background:var(--bg3);border-radius:5px;overflow:hidden"><div style="width:${pct.toFixed(1)}%;height:100%;background:linear-gradient(90deg,var(--opso-green,#2F7D1A),var(--opso-accent,#dddf4b));border-radius:5px"></div></div>
      <div style="font-size:12px;font-weight:800;width:74px;text-align:right;flex-shrink:0">${fmtE(b[1])}</div>
      <div style="font-size:10.5px;color:var(--text3);width:44px;text-align:right;flex-shrink:0">${Math.round(b[2])} u</div>
    </div>`;
  }).join('');
  const maxM = Math.max.apply(null, g.caM) || 1;
  const _MLW = typeof WML_MONTHS !== 'undefined' ? WML_MONTHS : [];
  const _MLdeuxAns = _MLW.length > 0 && _MLW[0].split('-')[0] !== _MLW[_MLW.length-1].split('-')[0];   // 14/10/2026 : 2026 ET 2027 → l'année suit chaque mois
  const ML = _MLW.map(ym => ['', 'Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'][+ym.split('-')[1]] + (_MLdeuxAns ? ' ' + ym.split('-')[0].slice(2) : ''));
  const bars = g.caM.map((v, i) => {
    const h = maxM > 0 ? Math.max(4, v / maxM * 100) : 4;
    return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:3px">
      <div style="width:100%;height:48px;background:var(--bg3);border-radius:4px;position:relative;overflow:hidden"><div style="position:absolute;bottom:0;left:0;right:0;height:${h}%;background:var(--opso-green);border-radius:4px"></div></div>
      <div style="font-size:9.5px;color:var(--text3)">${ML[i] || ''}</div></div>`;
  }).join('');
  const trend = g.caM[g.caM.length - 1] > g.caM[0] ? '▲ forte croissance' : '';
  return `<div class="card" style="margin-bottom:16px;border:1.5px solid var(--opso-accent,#dddf4b);background:linear-gradient(180deg,var(--opso-green-pale2,rgba(87,174,49,0.10)),var(--bg2))">
    <div class="card-header" style="padding:14px 20px">
      <div class="section-header-title"><div class="section-header-icon">💉</div>
        <div class="section-header-text"><h2>Focus GLP-1 · Wegovy · Mounjaro</h2>
          <div class="section-header-sub">Blockbusters non remboursés (chaîne du froid) · ${g.nbPharma}/${g.nbPharma} pharmacies · ${wmlPeriod()}</div></div></div>
      <div style="text-align:right"><div style="font-size:24px;font-weight:900;color:var(--opso-green)">${fmtE(g.ca)}</div><div style="font-size:12px;font-weight:800;color:var(--opso-accent-dark,#8a8c10)">${g.part}% du CA groupement ${trend ? '· ' + trend : ''}</div></div>
    </div>
    <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:18px;padding:4px 20px 16px">
      <div>${brandRows}</div>
      <div><div style="font-size:10px;text-transform:uppercase;letter-spacing:.04em;color:var(--text3);font-weight:800;margin-bottom:6px">Évolution mensuelle</div><div style="display:flex;gap:5px;align-items:flex-end">${bars}</div></div>
    </div>
  </div>`;
}

// froid est un indicateur transversal (❄️), pas une catégorie standalone
function isFroid(sale) {
  if (sale && sale.artFamille === 'froid') return true;
  return /FROID|RÉFRIGÉR|REFRIGER|THERMOSENS/i.test((sale && sale.artDesignation) || '');
}
function isFroidBench(b) {
  return b.categorie === 'froid' || /FROID|RÉFRIGÉR|REFRIGER|THERMOSENS/i.test(b.designation || '');
}
function isGenerique(b) {
  if (b.artnature) return b.artnature === 'generique' || b.artnature === 'generique_partenaire';
  return /\bEG\b|\bZENTIVA\b|\bZYD\b|\bZYDUS\b|\bTEVA\b|\bBIOGARAN\b|\bMYLAN\b|\bSANDOZ\b|\bARROW\b|\bCRISTERS\b|\bVIATRIS\b|\bALMUS\b|\bACCORD\b|\bRATIOPHARM\b/.test(b.designation || '');
}
function isBiosim(b) {
  if (b.artnature) return b.artnature === 'biosimilaire';
  return b.atc2 === 'L04';
}
function isNonRembourse(b) {
  return !b.has_ameli;
}

// Catégorie effective pour un produit BENCHMARK : NR si pas de remboursement SS
function effectiveCatBench(b) {
  const c = b.categorie;
  if (c === 'biosim' || c === 'generique') return c;
  if (!b.has_ameli) return 'nr';
  return c || 'mi';
}

// Set lazily construit : noms normalisés des produits BENCHMARK non remboursés
let _benchNrSet = null;
function getBenchNrSet() {
  if (_benchNrSet) return _benchNrSet;
  _benchNrSet = new Set();
  if (typeof BENCHMARK !== 'undefined') {
    for (const b of BENCHMARK) {
      if (!b.has_ameli && b.categorie !== 'biosim' && b.categorie !== 'generique') {
        _benchNrSet.add((b.designation || '').trim().toUpperCase().replace(/\s+/g, ' '));
      }
    }
  }
  return _benchNrSet;
}

function classifyProduct(sale) {
  // froid n'est plus une catégorie standalone → indicateur ❄️ seulement
  if (sale.artFamille && CATS[sale.artFamille] && sale.artFamille !== 'froid') {
    const af = sale.artFamille;
    // Pour les catégories prix (mi/ch/pp), vérifier si NR via BENCHMARK
    if (af === 'mi' || af === 'ch' || af === 'tch' || af === 'pp') {
      const k = (sale.artDesignation || '').trim().toUpperCase().replace(/\s+/g, ' ');
      if (getBenchNrSet().has(k)) return 'nr';
    }
    return af;
  }
  const name = (sale.artDesignation || '').toUpperCase().trim().replace(/\s+/g, ' ');
  if (/BIOSIM|BIOSIMILAIRE/i.test(name))   return 'biosim';
  if (/\bGNR\b|GÉNÉR|GENERI/i.test(name)) return 'generique';
  if (/\bNR\b/.test(name))                return 'nr';
  if (getBenchNrSet().has(name))           return 'nr';
  const p = sale.puNet || 0;
  return p > 3000 ? 'tch' : p > 468 ? 'ch' : p > 4.33 ? 'mi' : 'pp';
}

function classifyFromWMLRow(sf, nature, afm, puNet, designation) {
  const n = (nature || '').toLowerCase();
  const a = (afm || '').toLowerCase();
  // froid = indicateur transversal → on classe sur la nature thérapeutique ou le prix
  if (n.includes('biosimilaire')) return 'biosim';
  if (n.includes('generique'))    return 'generique';
  if (a === 'para' || a === 'dm' || a === 'dm_20') return 'nr';
  // Cross-ref BENCHMARK pour les produits NR pharmaceutiques (Mounjaro, Wegovy…)
  if (designation) {
    const k = (designation).trim().toUpperCase().replace(/\s+/g, ' ');
    if (getBenchNrSet().has(k)) return 'nr';
  }
  if (puNet > 3000) return 'tch';
  if (puNet > 468) return 'ch';
  if (puNet > 4.33) return 'mi';
  return 'pp';
}

function sumCA(sales)    { return sales.reduce((a, s) => a + (s.mntNetHt || 0), 0); }
function sumQte(sales)   { return sales.reduce((a, s) => a + (s.qte || 0), 0); }
function sumMarge(sales) { return sales.reduce((a, s) => a + Math.max(0, (s.puBrut - s.puNet) * s.qte), 0); }
function sumCaBrut(sales){ return sales.reduce((a, s) => a + (s.puBrut * s.qte), 0); }
function margePct(sales) { const b = sumCaBrut(sales); return b > 0 ? sumMarge(sales) / b * 100 : 0; }

function byCategory(sales) {
  const map = {};
  for (const s of sales) {
    const cat = classifyProduct(s);
    if (!map[cat]) map[cat] = { ca: 0, marge: 0, qte: 0, nb: 0 };
    map[cat].ca    += s.mntNetHt;
    map[cat].marge += Math.max(0, (s.puBrut - s.puNet) * s.qte);
    map[cat].qte   += s.qte;
    map[cat].nb    += 1;
  }
  return map;
}

function fmt(n) {
  if (n >= 1000000) return (n/1000000).toFixed(1) + 'M€';
  if (n >= 1000)    return (n/1000).toFixed(1)    + 'k€';
  return n.toFixed(0) + '€';
}
function fmtNum(n) { return n.toLocaleString('fr-FR'); }

function monthName(m) {
  return ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'][m - 1] || m;
}

function topProducts(sales, n = 10) {
  const map = {};
  for (const s of sales) {
    const k = s.artCode || s.artDesignation;
    if (!map[k]) map[k] = {
      name: s.artDesignation, code: s.artCode,
      cat: classifyProduct(s), froid: isFroid(s),
      qte: 0, ca: 0, marge: 0,
    };
    map[k].qte   += s.qte;
    map[k].ca    += s.mntNetHt;
    map[k].marge += Math.max(0, (s.puBrut - s.puNet) * s.qte);
  }
  return Object.values(map).sort((a,b) => b.ca - a.ca).slice(0, n);
}

function topPharmacies(n = 10, salesData) {
  const sales = salesData || getSales();
  const map = {};
  for (const s of sales) {
    if (!map[s.pharmacyId]) map[s.pharmacyId] = { id: s.pharmacyId, qte: 0, ca: 0 };
    map[s.pharmacyId].qte += s.qte;
    map[s.pharmacyId].ca  += s.mntNetHt;
  }
  return Object.values(map)
    .sort((a,b) => b.ca - a.ca)
    .slice(0, n)
    .map(p => ({ ...p, pharma: state.pharmacies.find(ph => ph.id === p.id) }))
    .filter(p => p.pharma);
}

function caByMonth(salesData) {
  const data = salesData || getSales();
  const map = {};
  for (const s of data) {
    const k = `${s.year}-${String(s.month).padStart(2,'0')}`;
    map[k] = (map[k] || 0) + s.mntNetHt;
  }
  return Object.entries(map).sort((a,b) => a[0].localeCompare(b[0]));
}

// Convertit "PHARMACIE DE KERMARIO" → "Pharmacie de Kermario"
const LOWER_WORDS = new Set(['de','du','des','le','la','les','et','en','sur','sous','au','aux','à','d','l']);
function titleCase(s) {
  if (!s) return s;
  return s.toLowerCase().replace(/\b\w+/g, (w, i) =>
    (i === 0 || !LOWER_WORDS.has(w)) ? w.charAt(0).toUpperCase() + w.slice(1) : w
  );
}

// ── Calendrier visites ──────────────────────────────────────
let _calMonth = null; // {year, month}

function showCalendarModal(monthShift = 0) {
  // Si premier appel, init au mois courant
  if (!_calMonth) {
    const n = new Date();
    _calMonth = { year: n.getFullYear(), month: n.getMonth() };
  } else if (monthShift !== 0) {
    let m = _calMonth.month + monthShift;
    let y = _calMonth.year;
    while (m < 0) { m += 12; y--; }
    while (m > 11) { m -= 12; y++; }
    _calMonth = { year: y, month: m };
  }

  const { year, month } = _calMonth;

  // Helper parsePV (DD/MM/YYYY)
  const parsePV = str => {
    if (!str || !str.trim() || str === 'null') return null;
    const parts = str.trim().split('/');
    if (parts.length === 3) {
      const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
      return isNaN(d) ? null : d;
    }
    return null;
  };

  // Construire le map { 'YYYY-MM-DD': [{type:'planned'|'done', ph, note?}, ...] }
  const dayMap = new Map();
  const dayKey = d => d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');

  // Index CLIENTS par nom (matching coherent avec le reste du code)
  const clientsByName = (typeof CLIENTS !== 'undefined')
    ? new Map(CLIENTS.map(c => [(c.nom||'').toUpperCase().trim(), c]))
    : new Map();

  // Visites planifiees (CLIENTS.prochaineVisite)
  for (const ph of state.pharmacies) {
    const ci = clientsByName.get((ph.name||'').toUpperCase().trim());
    const d = parsePV(ci?.prochaineVisite);
    if (!d) continue;
    if (d.getFullYear() !== year || d.getMonth() !== month) continue;
    const k = dayKey(d);
    if (!dayMap.has(k)) dayMap.set(k, []);
    dayMap.get(k).push({ type: 'planned', ph });
  }

  // Visites enregistrees (visit log)
  if (typeof loadVisitLog === 'function') {
    const log = loadVisitLog();
    for (const phId of Object.keys(log)) {
      const ph = state.pharmacies.find(p => p.id === phId);
      if (!ph) continue;
      for (const v of (log[phId] || [])) {
        const d = new Date(v.date);
        if (isNaN(d) || d.getFullYear() !== year || d.getMonth() !== month) continue;
        const k = dayKey(d);
        if (!dayMap.has(k)) dayMap.set(k, []);
        dayMap.get(k).push({ type: 'done', ph, note: v.note });
      }
    }
  }

  // Stats
  const allItems = [...dayMap.values()].flat();
  const nPlanned = allItems.filter(x => x.type === 'planned').length;
  const nDone = allItems.filter(x => x.type === 'done').length;

  // Construire la grille (semaines lundi-dimanche)
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const startWeekday = (firstDay.getDay() + 6) % 7; // lundi = 0
  const today = new Date(); today.setHours(0,0,0,0);

  const cells = [];
  for (let i = 0; i < startWeekday; i++) cells.push(null);
  for (let d = 1; d <= lastDay.getDate(); d++) cells.push(new Date(year, month, d));
  while (cells.length % 7 !== 0) cells.push(null);

  const monthLabel = new Date(year, month).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const monthLabelCap = monthLabel.charAt(0).toUpperCase() + monthLabel.slice(1);
  const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

  // Build cells HTML
  const cellsHtml = cells.map(d => {
    if (!d) return '<div style="background:transparent;min-height:90px"></div>';
    const k = dayKey(d);
    const items = dayMap.get(k) || [];
    const isToday = d.getTime() === today.getTime();
    const isWeekend = d.getDay() === 0 || d.getDay() === 6;

    return `<div style="background:var(--bg2);min-height:90px;padding:6px 8px;${isToday?'box-shadow:inset 0 0 0 2px var(--opso-green);':''}${isWeekend?'background:var(--bg3);':''}position:relative">
      <div style="font-size:11px;font-weight:${isToday?'800':'700'};color:${isToday?'var(--opso-green-dark)':isWeekend?'var(--text3)':'var(--text2)'};margin-bottom:4px">${d.getDate()}${isToday?" • aujourd'hui":''}</div>
      ${items.slice(0, 3).map(it => {
        const isPlanned = it.type === 'planned';
        return `<div onclick="closeAccessibleModal(document.getElementById('cal-modal'));showPharmaDetail('${it.ph.id}')"
          title="${it.ph.name} — ${isPlanned?'Visite planifiée':'Visite enregistrée'}${it.note?' : '+(it.note||'').replace(/"/g,'&quot;'):''}"
          style="display:flex;align-items:center;gap:4px;padding:2px 5px;margin-bottom:2px;border-radius:5px;font-size:10px;font-weight:600;color:${isPlanned?'var(--opso-warning)':'var(--opso-green-dark)'};background:${isPlanned?'rgba(184,115,12,.10)':'rgba(87,174,49,.10)'};cursor:pointer;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">
          <span style="width:5px;height:5px;border-radius:50%;background:${it.ph.color};flex-shrink:0"></span>
          <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${titleCase(it.ph.name)}</span>
        </div>`;
      }).join('')}
      ${items.length > 3 ? `<div style="font-size:9px;color:var(--text3);padding:1px 5px">+${items.length-3} autres</div>` : ''}
    </div>`;
  }).join('');

  // Si modale existe deja, la fermer
  const existing = document.getElementById('cal-modal');
  if (existing) {
    if (typeof closeAccessibleModal === 'function') closeAccessibleModal(existing);
    else existing.remove();
  }

  const modal = document.createElement('div');
  modal.id = 'cal-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-box modal-lg" style="max-width:880px">
      <div class="modal-header">
        <div>
          <div class="modal-title">📅 Calendrier des visites</div>
          <div class="modal-subtitle">${nPlanned} planifiée${nPlanned>1?'s':''} · ${nDone} enregistrée${nDone>1?'s':''} en ${monthLabelCap}</div>
        </div>
        <button class="modal-close" onclick="closeAccessibleModal(document.getElementById('cal-modal'))" aria-label="Fermer">✕</button>
      </div>

      <div style="padding:14px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;gap:12px">
        <button onclick="showCalendarModal(-1)" class="pill pill-clickable">← Mois précédent</button>
        <div style="font-family:'Comfortaa',sans-serif;font-size:18px;color:var(--opso-text);text-align:center;flex:1">${monthLabelCap}</div>
        <button onclick="showCalendarModal(1)" class="pill pill-clickable">Mois suivant →</button>
      </div>

      <div style="padding:20px;background:var(--border)">
        <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:1px;background:var(--border);border:1px solid var(--border);border-radius:10px;overflow:hidden">
          ${DAYS.map(d => `<div style="background:var(--opso-green-pale2);padding:8px;text-align:center;font-size:10px;font-weight:800;color:var(--opso-green-dark);text-transform:uppercase;letter-spacing:.06em">${d}</div>`).join('')}
          ${cellsHtml}
        </div>
      </div>

      <div style="padding:12px 20px;background:var(--opso-gray-pale);border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;font-size:11px;color:var(--text2)">
        <div style="display:flex;gap:14px">
          <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:8px;height:8px;border-radius:50%;background:var(--opso-warning)"></span>Planifiée</span>
          <span style="display:inline-flex;align-items:center;gap:5px"><span style="width:8px;height:8px;border-radius:50%;background:var(--opso-green-dark)"></span>Enregistrée</span>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <button onclick="exportVisitsToICS()" class="pill pill-clickable" data-tooltip="Télécharger toutes les visites au format iCal (.ics)" style="margin-right:8px">⬇ .ics</button>
          <button onclick="_calMonth=null;showCalendarModal()" class="pill pill-clickable">Aujourd'hui</button>
        </div>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);

  // Click outside ferme
  modal.addEventListener('click', e => {
    if (e.target === modal) closeAccessibleModal(modal);
  });

  if (typeof trackEvent === 'function') trackEvent('calendar_opened', { year, month });
}

// ── Modale "Raccourcis clavier" ──────────────────────────────
function showKeyboardShortcuts() {
  if (document.getElementById('shortcuts-modal')) return;

  const shortcuts = [
    { keys: ['Cmd', 'K'], action: 'Recherche globale' },
    { keys: ['/'],         action: 'Recherche globale (alternatif)' },
    { keys: ['?'],         action: 'Afficher ce panneau' },
    { keys: ['Esc'],       action: 'Fermer une modale' },
    { keys: ['G', 'C'],    action: 'Aller au Cockpit' },
    { keys: ['G', 'P'],    action: 'Aller aux Pharmacies' },
    { keys: ['G', 'W'],    action: 'Aller à CA & Commandes' },
    { keys: ['G', 'I'],    action: 'Aller au Catalogue IP' },
    { keys: ['G', 'O'],    action: 'Aller à Offilog' },
    { keys: ['G', 'R'],    action: 'Aller aux Prioritaires' },
    { keys: ['G', 'A'],    action: 'Aller à Admin' },
    { keys: ['N'],         action: 'Nouvelle note rapide' },
    { keys: ['V'],         action: 'Nouvelle visite rapide' },
    { keys: ['B'],         action: 'Briefing du jour' },
    { keys: ['Tab'],       action: 'Naviguer entre éléments' },
    { keys: ['↵'],        action: 'Activer un élément focus' },
  ];

  const modal = document.createElement('div');
  modal.id = 'shortcuts-modal';
  modal.className = 'modal-overlay';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(20,30,25,0.45);display:flex;align-items:center;justify-content:center;z-index:9000;padding:16px';
  modal.innerHTML = `
    <div class="modal-box" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title" style="background:var(--bg2);border-radius:16px;padding:24px;max-width:480px;width:100%;box-shadow:0 24px 64px rgba(0,0,0,0.2)">
      <div style="display:flex;align-items:flex-start;justify-content:space-between;margin-bottom:16px">
        <div>
          <div id="shortcuts-title" style="font-family:'Comfortaa',sans-serif;font-size:18px;font-weight:600;color:var(--text)">⌨ Raccourcis clavier</div>
          <div style="font-size:12px;color:var(--text3);margin-top:2px">Pour aller plus vite dans Essentiels Pharma</div>
        </div>
        <button onclick="closeAccessibleModal(document.getElementById('shortcuts-modal'))"
          aria-label="Fermer"
          style="background:transparent;border:none;color:var(--text3);cursor:pointer;font-size:20px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:8px">✕</button>
      </div>
      <div>
        ${shortcuts.map(s => `
          <div style="display:flex;align-items:center;gap:14px;padding:10px 0;border-bottom:1px solid var(--border)">
            <div style="display:flex;gap:4px;min-width:120px">
              ${s.keys.map(k => `<kbd style="display:inline-block;padding:3px 8px;background:var(--bg3);border:1px solid var(--border2);border-bottom-width:2px;border-radius:5px;font-size:11px;font-family:ui-monospace,monospace;font-weight:700;color:var(--text2);min-width:24px;text-align:center">${k}</kbd>`).join('<span style="color:var(--text3);font-size:11px;align-self:center;margin:0 2px">+</span>')}
            </div>
            <div style="flex:1;font-size:13px;color:var(--text)">${s.action}</div>
          </div>
        `).join('')}
      </div>
      <div style="margin-top:16px;padding-top:14px;border-top:1px solid var(--border);font-size:11px;color:var(--text3);text-align:center">
        Appuie sur <kbd style="display:inline-block;padding:2px 6px;background:var(--bg3);border:1px solid var(--border2);border-radius:4px;font-size:10px;font-family:ui-monospace,monospace;font-weight:700">Esc</kbd> ou clique en dehors pour fermer.
      </div>
    </div>
  `;

  document.body.appendChild(modal);

  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeAccessibleModal(modal);
  });

  // Equiper d'a11y si helper present
  if (typeof makeAccessibleModal === 'function') {
    makeAccessibleModal(modal);
  }

  if (typeof trackEvent === 'function') trackEvent('shortcuts_viewed', {});
}

// ── Modal accessibility helper ──────────────────────────────
const _modalStack = []; // pile pour gerer modales empilees

function makeAccessibleModal(modalEl) {
  if (!modalEl || modalEl._a11yInstalled) return;
  modalEl._a11yInstalled = true;

  // Sauver l'element focusable precedent
  const previousFocus = document.activeElement;

  // Attributs ARIA
  modalEl.setAttribute('role', modalEl.getAttribute('role') || 'dialog');
  modalEl.setAttribute('aria-modal', 'true');

  // Si pas de aria-label/labelledby, essayer de derive du titre
  if (!modalEl.getAttribute('aria-label') && !modalEl.getAttribute('aria-labelledby')) {
    const title = modalEl.querySelector('h1, h2, h3, .modal-title, .card-title');
    if (title && title.textContent) {
      modalEl.setAttribute('aria-label', title.textContent.trim());
    }
  }

  // Liste des elements focusables
  const focusableSelector = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  const getFocusables = () => Array.from(modalEl.querySelectorAll(focusableSelector))
    .filter(el => el.offsetWidth > 0 || el.offsetHeight > 0);

  // Focus initial : premier element focusable
  setTimeout(() => {
    const focusables = getFocusables();
    if (focusables.length) focusables[0].focus();
    else modalEl.setAttribute('tabindex', '-1'), modalEl.focus();
  }, 50);

  // Trap focus (Tab/Shift+Tab cycle dans la modale)
  const trapHandler = (e) => {
    if (e.key !== 'Tab') return;
    const focusables = getFocusables();
    if (!focusables.length) return;
    const first = focusables[0];
    const last  = focusables[focusables.length - 1];
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault(); first.focus();
    }
  };

  // Escape pour fermer
  const escapeHandler = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault();
      closeAccessibleModal(modalEl);
    }
  };

  modalEl.addEventListener('keydown', trapHandler);
  document.addEventListener('keydown', escapeHandler);

  _modalStack.push({ el: modalEl, previousFocus, trapHandler, escapeHandler });
}

function closeAccessibleModal(modalEl) {
  // Trouve l'entree dans la pile
  const idx = _modalStack.findIndex(e => e.el === modalEl);
  if (idx === -1) {
    // Pas trouve : suppose un appel direct, juste retirer
    if (modalEl && modalEl.parentNode) modalEl.remove();
    return;
  }
  const entry = _modalStack[idx];
  document.removeEventListener('keydown', entry.escapeHandler);
  _modalStack.splice(idx, 1);

  if (modalEl && modalEl.parentNode) modalEl.remove();

  // Restitue le focus
  if (entry.previousFocus && typeof entry.previousFocus.focus === 'function') {
    setTimeout(() => entry.previousFocus.focus(), 50);
  }
}

// ── RENDER ────────────────────────────────────
function renderRank(i) {
  const cls = i === 0 ? 'rank-1' : i === 1 ? 'rank-2' : i === 2 ? 'rank-3' : 'rank-n';
  return `<div class="rank ${cls}">${i < 3 ? '🥇🥈🥉'[i] : i+1}</div>`;
}

function renderProgress(value, max, color) {
  const pct = max ? Math.round(value / max * 100) : 0;
  return `<div class="progress-wrap"><div class="progress-bar" style="width:${pct}%;background:${color}"></div></div>`;
}

// ── DASHBOARD ────────────────────────────────
let pharmaPeriod = 'all'; // 'all' | 'YYYY-MM'

function deltaBadge(current, prev) {
  if (!prev || prev === 0) return '<span class="delta-badge delta-neu">—</span>';
  const pct = ((current - prev) / prev * 100);
  const cls = pct >= 0 ? 'delta-pos' : 'delta-neg';
  const arrow = pct >= 0 ? '▲' : '▼';
  return `<span class="delta-badge ${cls}">${arrow} ${Math.abs(pct).toFixed(1)}%</span>`;
}

function statusChip(pct) {
  if (pct > 20)  return '<span class="status-chip status-up">● Forte croissance</span>';
  if (pct >= -5) return '<span class="status-chip status-flat">● Stable</span>';
  return '<span class="status-chip status-down">● En baisse</span>';
}

function getCurrentPeriod(sales) {
  let maxKey = 0, maxY = null, maxM = null;
  for (const s of sales) {
    const k = s.year * 12 + s.month;
    if (k > maxKey) { maxKey = k; maxY = s.year; maxM = s.month; }
  }
  return { year: maxY, month: maxM };
}

function getPrevPeriod(year, month) {
  if (!year) return { year: null, month: null };
  return month === 1 ? { year: year - 1, month: 12 } : { year, month: month - 1 };
}

// ── DOCUMENTS INTÉGRAL PHARMA (fichiers privés du bucket fermé) ──────────────
// 26/11/2026 — prix, validité : UNE seule constante, lue par la carte.
const DOCS_IP_PRIX = { dossier: 'essentiels/2026-11-26/', date: '26/11/2026', jusqua: '19/01/2027' };
const DOCS_IP = {
  excel:     { fichier: 'prix-nets-integral.xlsx',     type: 'fichier', titre: 'Vos produits et nos prix nets (Excel)' },
  resPdf:    { fichier: 'catalogue-reseau.pdf',        type: 'pdf',     titre: 'Catalogue réseau (PDF)' },
  resHtml:   { fichier: 'catalogue-reseau.html',       type: 'html',    titre: 'Catalogue réseau, version interactive avec filtres' },
  adhPdf:    { fichier: 'catalogue-adherents.pdf',     type: 'pdf',     titre: 'Catalogue adhérents (PDF)' },
  adhHtml:   { fichier: 'catalogue-adherents.html',    type: 'html',    titre: 'Catalogue adhérents, version interactive avec filtres' }
};
function ouvrirDocIP(cle) {
  const d = DOCS_IP[cle];
  if (!d) return;
  const chemin = DOCS_IP_PRIX.dossier + d.fichier;
  const indispo = () => {
    if (typeof showToast === 'function') showToast('Document indisponible pour le moment', 'error');
    else alert('Document indisponible pour le moment');
  };
  // Onglet ouvert AVANT l'appel réseau, sinon Safari bloque la fenêtre.
  const onglet = d.type === 'fichier' ? null : window.open('', '_blank');
  if (onglet && onglet.document && onglet.document.body) {
    onglet.document.title = d.titre;
    const att = onglet.document.createElement('p');
    att.textContent = 'Ouverture du document…';
    att.setAttribute('style', 'margin:0;font:15px system-ui;color:#414E63;text-align:center;padding-top:40vh');
    onglet.document.body.appendChild(att);
  }
  sb.storage.from('donnees-protegees').createSignedUrl(chemin, 3600)
    .then(r => {
      const url = r && r.data && r.data.signedUrl;
      if (!url) throw new Error('adresse refusée');
      if (d.type === 'fichier') {
        const cadre = document.createElement('iframe');
        cadre.setAttribute('style', 'display:none');
        cadre.src = url;
        document.body.appendChild(cadre);
        setTimeout(() => { if (cadre.parentNode) cadre.parentNode.removeChild(cadre); }, 120000);
        return null;
      }
      if (d.type === 'pdf') {
        if (onglet) onglet.location.replace(url); else window.location.href = url;
        return null;
      }
      // Supabase sert un .html en text/plain : on le rend nous-mêmes via un blob.
      return fetch(url);
    })
    .then(rep => {
      if (rep === null) return null;
      if (!rep.ok) throw new Error('HTTP ' + rep.status);
      return rep.text();
    })
    .then(texte => {
      if (texte === null) return;
      const burl = URL.createObjectURL(new Blob([texte], { type: 'text/html;charset=utf-8' }));
      if (onglet) onglet.location.replace(burl); else window.location.href = burl;
      setTimeout(() => URL.revokeObjectURL(burl), 60000);
    })
    .catch(() => {
      if (onglet) onglet.close();
      indispo();
    });
}
// ── OUVERTURES DE COMPTE (page Admin, 02/12/2026) ───────────────────────────
// Un dossier prêt par pharmacie : fiche d'ouverture, contrat OPS rempli, fiches PharmaML
// de SON logiciel (+ Smart Rx en secours). Tout vit dans le seau fermé, sous essentiels/ :
// le serveur ne le donne qu'aux comptes autorisés (jarvis_acces_essentiels). Ce fichier
// public ne contient ni nom de pharmacie, ni SIRET, ni chiffre : il lit le sommaire.
const OUV_DOSSIER = 'essentiels/ouvertures-2026-12/';
let _ouvIndex = null;
function ouvrirDocOuverture(chemin) {
  const onglet = window.open('', '_blank'); // AVANT l'appel réseau, sinon Safari bloque
  if (onglet && onglet.document && onglet.document.body) {
    const att = onglet.document.createElement('p');
    att.textContent = 'Ouverture du document…';
    att.setAttribute('style', 'margin:0;font:15px system-ui;color:#414E63;text-align:center;padding-top:40vh');
    onglet.document.body.appendChild(att);
  }
  sb.storage.from('donnees-protegees').createSignedUrl(OUV_DOSSIER + chemin, 3600)
    .then(r => {
      const url = r && r.data && r.data.signedUrl;
      if (!url) throw new Error('adresse refusée');
      if (onglet) onglet.location.replace(url); else window.location.href = url;
    })
    .catch(() => {
      if (onglet) onglet.close();
      if (typeof showToast === 'function') showToast('Document indisponible pour le moment', 'error');
    });
}
// Le ZIP du mail : téléchargé tel quel (pas d'onglet), sous son vrai nom.
function telechargerZipOuverture(chemin, nom) {
  sb.storage.from('donnees-protegees').createSignedUrl(OUV_DOSSIER + chemin, 3600, { download: nom })
    .then(r => {
      const url = r && r.data && r.data.signedUrl;
      if (!url) throw new Error('adresse refusée');
      window.location.href = url;
    })
    .catch(() => { if (typeof showToast === 'function') showToast('Dossier indisponible pour le moment', 'error'); });
}
function _ouvBtn(d) {
  const e = _neutXss;
  return `<button type="button" class="docs-ip-btn" data-ouv="${e(d.fichier)}"><span class="docs-ip-fmt">PDF</span><span>${e(d.titre)}</span></button>`;
}
function carteOuvertures(idx) {
  const e = _neutXss;
  const ph = (idx.pharmacies || []).map(p => `
    <details class="ouv-ph">
      <summary><span class="ouv-nom">${e(p.enseigne)}</span><span class="ouv-ville">${e(p.ville)}</span>
        <span class="ouv-tag">${e(p.lgo)}</span>${(p.notes || []).length ? '<span class="ouv-tag ouv-alerte">À vérifier</span>' : ''}</summary>
      <div class="ouv-corps">
        <p class="ouv-info">${e(p.raison)} · CIP ${e(p.cip)} · signataire ${e(p.signataire)}<br>${e(p.tournee)}${p.cle ? ' · clé de l\'officine à récupérer' : ''}</p>
        ${(p.notes || []).map(n => `<p class="ouv-note">${e(n)}</p>`).join('')}
        ${p.zip ? `<button type="button" class="docs-ip-btn ouv-zip" data-ouv-zip="${e(p.zip.fichier)}" data-nom="${e(p.zip.nom)}"><span class="docs-ip-fmt">ZIP</span><span>Télécharger le dossier à envoyer par mail · ${e(String(p.zip.n))} fichiers, ${e(String(Math.round(p.zip.ko / 102.4) / 10).replace('.', ','))} Mo</span></button>` : ''}
        <div class="ouv-docs">${(p.docs || []).map(_ouvBtn).join('')}</div>
      </div>
    </details>`).join('');
  return `<section class="docs-ip ouv" id="ouv-carte" aria-labelledby="ouv-titre">
    <h2 id="ouv-titre" class="docs-ip-titre">Ouvertures de compte Intégral Pharma</h2>
    <p class="docs-ip-sub">${(idx.pharmacies || []).length} pharmacies · dossiers prêts à signer · vérifié le ${e(idx.maj)}. ${e(idx.source)}.</p>
    <p class="ouv-reste">À compléter par la pharmacie à la signature : capital, grossistes actuels, génériques, délai.${idx.zip_contenu ? ' Le dossier à envoyer contient : ' + e(idx.zip_contenu) + '.' : ''}</p>
    ${ph}
    <div class="ouv-docs ouv-communs">${(idx.communs || []).map(_ouvBtn).join('')}</div>
  </section>`;
}
function afficherOuvertures() {
  const poser = () => {
    const c = document.getElementById('ouv-admin');
    if (!c || !_ouvIndex) return;
    c.innerHTML = carteOuvertures(_ouvIndex);
    c.querySelectorAll('[data-ouv]').forEach(b => b.addEventListener('click', () => ouvrirDocOuverture(b.getAttribute('data-ouv'))));
    c.querySelectorAll('[data-ouv-zip]').forEach(b => b.addEventListener('click', () => telechargerZipOuverture(b.getAttribute('data-ouv-zip'), b.getAttribute('data-nom'))));
  };
  if (_ouvIndex) { poser(); return; }
  sb.storage.from('donnees-protegees').createSignedUrl(OUV_DOSSIER + 'index.json', 600)
    .then(r => {
      const url = r && r.data && r.data.signedUrl;
      if (!url) throw new Error('refusé');
      return fetch(url, { cache: 'no-store' });
    })
    .then(r => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
    .then(j => { _ouvIndex = j; poser(); })
    .catch(() => {}); // compte non autorisé ou réseau : la carte n'apparaît pas
}

function carteDocsIP() {
  const bt = (cle, fmt) => `<button type="button" class="docs-ip-btn" onclick="ouvrirDocIP('${cle}')"><span class="docs-ip-fmt">${fmt}</span><span>${DOCS_IP[cle].titre}</span></button>`;
  return `<section class="docs-ip" id="docs-ip" aria-labelledby="docs-ip-titre">
    <h2 id="docs-ip-titre" class="docs-ip-titre">Documents Intégral Pharma</h2>
    <p class="docs-ip-sub">Prix au ${DOCS_IP_PRIX.date}, valables jusqu'au ${DOCS_IP_PRIX.jusqua}.</p>
    <div class="docs-ip-grille">
      <div class="docs-ip-groupe">${bt('excel', 'Excel')}</div>
      <div class="docs-ip-groupe">${bt('resPdf', 'PDF')}${bt('resHtml', 'Web')}</div>
      <div class="docs-ip-groupe">${bt('adhPdf', 'PDF')}${bt('adhHtml', 'Web')}</div>
    </div>
  </section>`;
}

// 26/11/2026 — la carte n'est posée que si le SERVEUR dit oui (jarvis_acces_essentiels : deux comptes nommés côté serveur, voir le verrou
// SQL « essentiels_deux_comptes »). Aucune adresse d'équipe dans ce fichier public ; sans réponse ou sans la fonction : carte absente.
let _docsIPAcces = null;
function afficherCarteDocsIP() {
  const poser = () => {
    const c = document.getElementById('dash-content');
    if (c && !document.getElementById('docs-ip')) c.insertAdjacentHTML('afterbegin', carteDocsIP());
  };
  if (_docsIPAcces === true) { poser(); return; }
  if (_docsIPAcces === false) return;
  Promise.resolve(sb.rpc('jarvis_acces_essentiels')).then(r => {
    _docsIPAcces = !!(r && !r.error && r.data === true);
    if (_docsIPAcces) poser();
  }).catch(() => {});
}

function renderDashboard() {
  const container = document.getElementById('dash-content');
  const grp = GROUPEMENTS.find(g => g.id === grpActif) || GROUPEMENTS[0];

  const allSales = getSales();
  const hasSales = allSales.length > 0;

  const importBanner = !hasSales ? `
    <div style="display:flex;align-items:center;gap:12px;padding:12px 20px;border-radius:12px;background:var(--opso-green-pale,#e6f7ec);border:1px solid var(--opso-green-pale2,#f3fbf6);margin-bottom:20px">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="${grp.couleur}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
      <div style="flex:1">
        <div style="font-size:13px;font-weight:700;color:var(--text)">Aucune donnée de ventes importée</div>
        <div style="font-size:11px;color:var(--text3);margin-top:2px">Importez les Excel de ventes pour activer les KPIs marge, catégories et RFA</div>
      </div>
      <span style="font-size:11px;color:var(--text3)">Les données sont importées manuellement.</span>
    </div>` : '';

  container.innerHTML = renderGrpDashboard(grp);
  afficherCarteDocsIP();

  // ── Chart.js : graphique évolution mensuelle ──
  setTimeout(() => {
    const cvs = document.getElementById('chart-evol-mensuelle');
    if (!cvs || !window._wmlEvolData) return;
    if (window._wmlEvolChartInst instanceof Chart) window._wmlEvolChartInst.destroy();
    const { labels, datasets } = window._wmlEvolData;
    window._wmlEvolChartInst = new Chart(cvs, {
      type: 'bar',
      data: {
        labels,
        datasets: datasets.map(d => ({
          label:           d.label,
          data:            d.data,
          backgroundColor: d.color + 'CC',
          borderColor:     d.color,
          borderWidth:     1,
          borderRadius:    4,
          stack:           'grp',
        })),
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'bottom', labels: { color: '#64686a', font: { size: 11 }, boxWidth: 10, padding: 12 } },
          tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${ctx.parsed.y.toLocaleString('fr-FR', {maximumFractionDigits:0})} €` } },
        },
        scales: {
          x: { stacked: true, grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#64686a', font: { size: 11 } } },
          y: { stacked: true, grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#64686a', font: { size: 11 }, callback: v => v >= 1000 ? Math.round(v/1000) + 'k €' : v + ' €' } },
        },
      },
    });
  }, 50);
}

// _renderDashboardLegacy supprimée (dead code, voir audit perf 2026-05-12)


function printRapportMensuel() {
  const allSalesRaw = getSales();
  if (!allSalesRaw.length) { showToast('Aucune donnée à exporter', 'error'); return; }
  const { year: curY, month: curM } = getCurrentPeriod(allSalesRaw);
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = getSales({ year: curY, month: curM });
  const salesPrev = prevY ? getSales({ year: prevY, month: prevM }) : [];
  const caCur  = sumCA(salesCur);
  const caPrev = sumCA(salesPrev);
  const delta  = caPrev > 0 ? ((caCur - caPrev) / caPrev * 100) : null;
  const curLabel  = `${monthName(curM)} ${curY}`;
  const prevLabel = prevY ? `${monthName(prevM)} ${prevY}` : '—';
  const dateStr = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

  // Per pharmacy
  const pharmaRows = state.pharmacies.map(ph => {
    const cur  = sumCA(salesCur.filter(s => s.pharmacyId === ph.id));
    const prev = sumCA(salesPrev.filter(s => s.pharmacyId === ph.id));
    const d    = prev > 0 ? ((cur - prev) / prev * 100) : null;
    return { ph, cur, prev, d };
  }).filter(r => r.cur > 0 || r.prev > 0).sort((a, b) => b.cur - a.cur);

  // Top products
  const prodMap = {};
  for (const s of salesCur) {
    const k = (s.artDesignation || '').trim();
    if (!k) continue;
    if (!prodMap[k]) prodMap[k] = { ca: 0, qte: 0 };
    prodMap[k].ca  += s.mntNetHt;
    prodMap[k].qte += s.qte;
  }
  const topProds = Object.entries(prodMap).sort((a, b) => b[1].ca - a[1].ca).slice(0, 10);

  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8">
  <title>Rapport mensuel — ${curLabel}</title>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',Arial,sans-serif;color:#1a1a2e;background:#fff;padding:40px;font-size:13px}
    h1{font-size:24px;font-weight:900;color:#256614;margin-bottom:4px}
    h2{font-size:14px;font-weight:800;color:#256614;text-transform:uppercase;letter-spacing:.8px;border-bottom:2px solid #e6f7ec;padding-bottom:8px;margin:24px 0 14px}
    .header{display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:28px;padding-bottom:20px;border-bottom:3px solid #2F7D1A}
    .kpis{display:grid;grid-template-columns:repeat(4,1fr);gap:14px;margin-bottom:28px}
    .kpi{background:#f0f4ff;border-radius:12px;padding:14px 16px;text-align:center}
    .kpi-val{font-size:20px;font-weight:900;color:#256614;margin-bottom:4px}
    .kpi-lab{font-size:10px;color:#4B5B70;text-transform:uppercase;letter-spacing:.5px}
    .delta-pos{color:#047857;font-weight:700} .delta-neg{color:#B42323;font-weight:700}
    table{width:100%;border-collapse:collapse;font-size:12px}
    th{background:#f8fafc;text-align:left;padding:8px 10px;border-bottom:2px solid #e2e8f0;font-size:11px;color:#4B5B70;text-transform:uppercase;letter-spacing:.4px}
    td{padding:7px 10px;border-bottom:1px solid #f1f5f9}
    tr:last-child td{border-bottom:none}
    .footer{margin-top:40px;font-size:11px;color:#5B6B7F;text-align:center;border-top:1px solid #e2e8f0;padding-top:16px}
    @media print{body{padding:20px}.no-print{display:none}}
  </style></head><body>
  <div class="no-print" style="margin-bottom:20px">
    <button onclick="window.print()" style="padding:8px 20px;background:#2F7D1A;color:#fff;border:none;border-radius:8px;cursor:pointer;font-size:13px;font-weight:600">🖨 Imprimer / Enregistrer en PDF</button>
  </div>
  <div class="header">
    <div>
      <div style="font-size:11px;color:#5B6B7F;text-transform:uppercase;letter-spacing:1px;margin-bottom:4px">Intégral Pharma · Rapport mensuel</div>
      <h1>${curLabel}</h1>
      <div style="font-size:12px;color:#4B5B70;margin-top:4px">Généré le ${dateStr}</div>
    </div>
    <div style="text-align:right">
      <div style="font-size:28px;font-weight:900;color:#256614">${fmt(caCur)}</div>
      <div style="font-size:12px;color:#4B5B70">CA Total HT</div>
      ${delta !== null ? `<div class="${delta >= 0 ? 'delta-pos' : 'delta-neg'}" style="margin-top:4px">${delta >= 0 ? '+' : ''}${delta.toFixed(1)}% vs ${prevLabel}</div>` : ''}
    </div>
  </div>

  <div class="kpis">
    <div class="kpi"><div class="kpi-val">${fmt(caCur)}</div><div class="kpi-lab">CA ${curLabel}</div></div>
    <div class="kpi"><div class="kpi-val">${fmt(caPrev)}</div><div class="kpi-lab">CA ${prevLabel}</div></div>
    <div class="kpi"><div class="kpi-val">${salesCur.length > 0 ? fmtNum(new Set(salesCur.map(s => s.pharmacyId)).size) : '0'}</div><div class="kpi-lab">Pharmacies actives</div></div>
    <div class="kpi"><div class="kpi-val">${salesCur.length > 0 ? fmtNum(new Set(salesCur.map(s => s.artDesignation)).size) : '0'}</div><div class="kpi-lab">Références vendues</div></div>
  </div>

  <h2>Performance par pharmacie</h2>
  <table>
    <thead><tr>
      <th>Pharmacie</th>
      <th style="text-align:right">${prevLabel}</th>
      <th style="text-align:right">${curLabel}</th>
      <th style="text-align:right">Évolution</th>
    </tr></thead>
    <tbody>
      ${pharmaRows.map(r => `<tr>
        <td style="font-weight:600">${titleCase(r.ph.name)}</td>
        <td style="text-align:right;color:#4B5B70">${r.prev > 0 ? fmt(r.prev) : '—'}</td>
        <td style="text-align:right;font-weight:700">${r.cur > 0 ? fmt(r.cur) : '—'}</td>
        <td style="text-align:right" class="${r.d !== null ? (r.d >= 0 ? 'delta-pos' : 'delta-neg') : ''}">${r.d !== null ? (r.d >= 0 ? '+' : '') + r.d.toFixed(1) + '%' : '—'}</td>
      </tr>`).join('')}
      <tr style="background:#f0f4ff;font-weight:700">
        <td>TOTAL SECTEUR</td>
        <td style="text-align:right">${fmt(caPrev)}</td>
        <td style="text-align:right">${fmt(caCur)}</td>
        <td style="text-align:right" class="${delta !== null ? (delta >= 0 ? 'delta-pos' : 'delta-neg') : ''}">${delta !== null ? (delta >= 0 ? '+' : '') + delta.toFixed(1) + '%' : '—'}</td>
      </tr>
    </tbody>
  </table>

  <h2>Top 10 produits — ${curLabel}</h2>
  <table>
    <thead><tr><th>#</th><th>Désignation</th><th style="text-align:right">Qté</th><th style="text-align:right">CA HT</th><th style="text-align:right">Part</th></tr></thead>
    <tbody>
      ${topProds.map(([name, d], i) => `<tr>
        <td style="color:#5B6B7F;font-weight:700">${i + 1}</td>
        <td>${name}</td>
        <td style="text-align:right">${fmtNum(Math.round(d.qte))}</td>
        <td style="text-align:right;font-weight:700">${fmt(d.ca)}</td>
        <td style="text-align:right;color:#4B5B70">${caCur > 0 ? (d.ca / caCur * 100).toFixed(1) + '%' : '—'}</td>
      </tr>`).join('')}
    </tbody>
  </table>

  ${(() => {
    const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
    if (!wmlVis.length) return '';
    const sortedWml = [...wmlVis].sort((a, b) => b.ca - a.ca);
    const fmtW = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v||0);
    const fmtP = v => (v||0).toFixed(1) + ' %';
    const totCa = sortedWml.reduce((s,d) => s+d.ca, 0);
    const totMg = sortedWml.reduce((s,d) => s+d.mg, 0);
    const txMoy = totCa > 0 ? (totMg/totCa*100) : 0;
    return `<h2 style="page-break-before:always">Achats Intégral Pharma — ${wmlPeriod()}</h2>
    <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-bottom:16px">
      <div class="kpi"><div class="kpi-val">${fmtW(totCa)}</div><div class="kpi-lab">CA total acheté</div></div>
      <div class="kpi"><div class="kpi-val" style="color:#047857">${fmtW(totMg)}</div><div class="kpi-lab">Marge (remise obtenue)</div></div>
      <div class="kpi"><div class="kpi-val">${fmtP(txMoy)}</div><div class="kpi-lab">Taux de remise moyen</div></div>
    </div>
    <table>
      <thead><tr>
        <th>Pharmacie</th>
        <th style="text-align:right">CA HT</th>
        <th style="text-align:right">Marge €</th>
        <th style="text-align:right">Tx remise</th>
        <th style="text-align:right">Mois actifs</th>
      </tr></thead>
      <tbody>
        ${sortedWml.map(d => {
          const tx = d.ca > 0 ? (d.mg/d.ca*100) : 0;
          const actifs = d.ca_m.filter(v=>v>0).length;
          const moisActifs = d.ca_m.map((v,i)=>['J','F','M','A'][i]+(v>0?'✓':'○')).join(' ');
          return `<tr>
            <td style="font-weight:600">${d.nom ? d.nom.split(' ').map(w=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase()).join(' ') : '—'}</td>
            <td style="text-align:right;font-weight:700">${fmtW(d.ca)}</td>
            <td style="text-align:right;color:#047857">${fmtW(d.mg)}</td>
            <td style="text-align:right">${tx > 0 ? fmtP(tx) : '—'}</td>
            <td style="text-align:right;color:#4B5B70;font-size:11px">${moisActifs}</td>
          </tr>`;
        }).join('')}
        <tr style="background:#f0f4ff;font-weight:700">
          <td>TOTAL GROUPEMENT</td>
          <td style="text-align:right">${fmtW(totCa)}</td>
          <td style="text-align:right;color:#047857">${fmtW(totMg)}</td>
          <td style="text-align:right">${fmtP(txMoy)}</td>
          <td></td>
        </tr>
      </tbody>
    </table>`;
  })()}

  <div class="footer">Intégral Pharma · Rapport généré automatiquement par JARVIS CRM · ${dateStr}</div>
  </body></html>`);
  win.document.close();
}

// ── PHARMACIES ────────────────────────────────
let pharmaSearch  = '';
let pharmaFilter  = 'all'; // 'all' | 'up' | 'flat' | 'down' | 'visite_retard' | 'visite_semaine' | 'visite_aucune'


function markVisitDone(pharmacyId) {
  document.getElementById('mark-visit-modal')?.remove();
  const ph = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!ph) return;
  const modal = document.createElement('div');
  modal.id = 'mark-visit-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
  const paliersHtml = [['1 semaine',7],['2 semaines',14],['1 mois',30],['6 semaines',42]].map(([lbl,days]) => {
    const d = new Date(); d.setDate(d.getDate() + days);
    const iso = d.toISOString().slice(0,10);
    return '<button onclick="document.querySelectorAll(\'#mv-paliers button\').forEach(b=>b.style.background=\'var(--bg2)\');this.style.background=\'rgba(87,174,49,.15)\';document.getElementById(\'mv-nv-date\').value=\'' + iso + '\'" style="padding:7px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);color:var(--text2);font-size:12px;font-weight:600;cursor:pointer">' + lbl + '</button>';
  }).join('');
  modal.innerHTML = '<div style="background:var(--bg);border-radius:16px;padding:22px;width:100%;max-width:380px;box-shadow:0 24px 64px rgba(0,0,0,.4)">' +
    '<div style="font-size:14px;font-weight:800;margin-bottom:3px">✅ Visite — ' + ph.name + '</div>' +
    '<div style="font-size:11px;color:var(--text3);margin-bottom:14px">' + new Date().toLocaleDateString('fr-FR',{weekday:'long',day:'2-digit',month:'long'}) + '</div>' +
    '<textarea id="mv-note" placeholder="Note de visite (optionnelle)…" rows="3" style="width:100%;padding:10px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:13px;font-family:inherit;resize:vertical;box-sizing:border-box;margin-bottom:12px;outline:none"></textarea>' +
    '<div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Prochaine visite</div>' +
    '<div id="mv-paliers" style="display:grid;grid-template-columns:1fr 1fr;gap:6px;margin-bottom:14px">' + paliersHtml + '</div>' +
    '<input id="mv-nv-date" type="date" placeholder="Ou date personnalisée" style="width:100%;padding:9px 12px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:13px;font-family:inherit;box-sizing:border-box;margin-bottom:14px;outline:none">' +
    '<div style="display:flex;gap:8px">' +
      '<button onclick="' +
        'const note = document.getElementById(\'mv-note\').value.trim();' +
        'const nv = document.getElementById(\'mv-nv-date\').value;' +
        'if (note) {' +
          'const key = \'visit_notes_' + pharmacyId + '\';' +
          'let notes; try { notes = JSON.parse(localStorage.getItem(key) || \'[]\'); } catch { notes = []; }' +
          'notes.unshift({ id: Date.now(), date: new Date().toLocaleDateString(\'fr-FR\',{day:\'2-digit\',month:\'short\',year:\'numeric\'}), text: note });' +
          'localStorage.setItem(key, JSON.stringify(notes.slice(0,50)));' +
        '}' +
        'if (nv) setNextVisit(\'' + pharmacyId + '\', nv);' +
        'closeAccessibleModal(document.getElementById(\'mark-visit-modal\'));' +
        'renderDashboard();' +
        'showToast(\'Visite enregistrée ✓\', \'success\');' +
      '" style="flex:1;padding:10px;border-radius:10px;border:none;background:var(--opso-green);color:#fff;font-size:13px;font-weight:700;cursor:pointer">Enregistrer</button>' +
      '<button onclick="closeAccessibleModal(document.getElementById(\'mark-visit-modal\'))" style="padding:10px 14px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--text2);font-size:13px;cursor:pointer">✕</button>' +
    '</div>' +
  '</div>';
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

function showNextVisitPicker(pharmacyId) {
  document.getElementById('next-visit-picker-modal')?.remove();
  const ph = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!ph) return;
  const existing = localStorage.getItem('next_visit_' + pharmacyId);
  let isoVal = '';
  if (existing) {
    const m = existing.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
    if (m) isoVal = m[3] + '-' + m[2] + '-' + m[1];
    else if (/^\d{4}-\d{2}-\d{2}$/.test(existing)) isoVal = existing;
  }
  const modal = document.createElement('div');
  modal.id = 'next-visit-picker-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:9999;display:flex;align-items:center;justify-content:center;padding:20px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:16px;padding:24px;width:100%;max-width:340px;box-shadow:0 24px 64px rgba(0,0,0,.4)">
      <div style="font-size:14px;font-weight:700;margin-bottom:4px">📅 Prochaine visite</div>
      <div style="font-size:12px;color:var(--text3);margin-bottom:16px">${ph.name}</div>
      <input id="nv-date-input" type="date" value="${isoVal}"
        style="width:100%;padding:10px 12px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:14px;font-family:inherit;box-sizing:border-box;margin-bottom:14px;outline:none">
      <div style="display:flex;gap:8px">
        <button onclick="const v=document.getElementById('nv-date-input').value;if(v){setNextVisit('${pharmacyId}',v);closeAccessibleModal(document.getElementById('next-visit-picker-modal'));}" style="flex:1;padding:10px;border-radius:10px;border:none;background:var(--opso-green);color:#fff;font-size:13px;font-weight:700;cursor:pointer">Planifier</button>
        <button onclick="setNextVisit('${pharmacyId}','');closeAccessibleModal(document.getElementById('next-visit-picker-modal'));" style="padding:10px 14px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--rose);font-size:13px;font-weight:600;cursor:pointer">Effacer</button>
        <button onclick="closeAccessibleModal(document.getElementById('next-visit-picker-modal'))" style="padding:10px 14px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--text2);font-size:13px;cursor:pointer">✕</button>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

function setNextVisit(pharmacyId, dateStr) {
  if (dateStr) localStorage.setItem(`next_visit_${pharmacyId}`, dateStr);
  else localStorage.removeItem(`next_visit_${pharmacyId}`);
  renderPharmacies();
  showToast(dateStr ? `Visite planifiée : ${dateStr}` : 'Date de visite effacée', 'success');
}

let pharmaSort    = 'ca';  // 'ca' | 'delta' | 'name'
let pharmaDetailOverridePeriod = null; // {year, month} or null → use auto-detected

function renderPharmacies() {
  const allSalesRaw = getSales();
  // Officines qui COMMANDENT DÉJÀ (présentes dans les ventes ou la base) → mises en évidence
  const withSales = new Set(allSalesRaw.map(s => s.pharmacyId));
  const { year: curY, month: curM } = getCurrentPeriod(allSalesRaw);
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);

  const salesCur  = curY  ? getSales({ year: curY,  month: curM  }) : [];
  const salesPrev = prevY ? getSales({ year: prevY, month: prevM }) : [];

  // WML map pour badge rapide
  const wmlVisPharm = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const wmlNnMap = new Map(wmlVisPharm.map(d => [(d.nom||'').trim().toUpperCase().replace(/\s+/g,' '), d]));

  // Construire liste enrichie de toutes les pharmacies avec CA et delta
  const today = new Date(); today.setHours(0,0,0,0);
  let enriched = state.pharmacies.map(ph => {
    const caCur  = sumCA(salesCur.filter(s => s.pharmacyId === ph.id));
    const caPrev = sumCA(salesPrev.filter(s => s.pharmacyId === ph.id));
    const g      = caPrev > 0 ? (caCur - caPrev) / caPrev * 100 : null;
    const status = g === null ? (caCur > 0 ? 'flat' : 'missing') : g >= 5 ? 'up' : g <= -5 ? 'down' : 'flat';
    // Last import date
    const phImports = state.imports.filter(i => i.pharmacyId === ph.id);
    const lastImport = phImports.length
      ? phImports.reduce((a, b) => new Date(a.importedAt) > new Date(b.importedAt) ? a : b)
      : null;
    const lastImportDays = lastImport ? Math.round((today - new Date(lastImport.importedAt)) / 86400000) : null;
    const clientInfo = typeof CLIENTS !== 'undefined'
      ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === ph.name.toUpperCase().trim())
      : null;
    const visitOverride = localStorage.getItem(`next_visit_${ph.id}`);
    const prochaineVisite = visitOverride || clientInfo?.prochaineVisite || null;
    const parsePV = str => {
      if (!str || str === 'null' || !str.trim()) return null;
      const sv = str.trim(); let mv;
      mv = sv.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (mv) return new Date(+mv[3], +mv[2]-1, +mv[1]);
      mv = sv.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (mv) return new Date(+mv[1], +mv[2]-1, +mv[3]);
      return null;
    };
    const prochaineVisiteDate = parsePV(prochaineVisite);
    const wmlEntry = wmlNnMap.get(ph.name.trim().toUpperCase().replace(/\s+/g,' '));
    let lastNoteDays = null, noteCount = 0;
    try {
      const savedNotesOp = JSON.parse(localStorage.getItem(`visit_notes_${ph.id}`) || '[]');
      noteCount = savedNotesOp.length;
      if (noteCount > 0) {
        const maxTsOp = Math.max(...savedNotesOp.map(n => new Date(n.date).getTime()));
        lastNoteDays = Math.round((today - maxTsOp) / 86400000);
      }
    } catch {}
    return { ph, caCur, caPrev, g, status, lastImport, lastImportDays, prochaineVisite, prochaineVisiteDate, wmlEntry, lastNoteDays, noteCount };
  }); // toutes les pharmacies OPSO, même sans données

  // Filtre texte (nom + ville/CP depuis CLIENTS)
  if (pharmaSearch) {
    const q = pharmaSearch.toLowerCase().replace(/\s+/g,' ').trim();
    const clientsMap = typeof CLIENTS !== 'undefined'
      ? new Map(CLIENTS.map(c => [(c.nom||'').toUpperCase().trim(), c]))
      : new Map();
    enriched = enriched.filter(e => {
      if (e.ph.name.toLowerCase().includes(q)) return true;
      const cli = clientsMap.get(e.ph.name.toUpperCase().trim());
      if (!cli) return false;
      return (cli.ville||'').toLowerCase().includes(q) || (cli.cp||'').includes(q);
    });
  }

  // Filtre statut
  if (pharmaFilter !== 'all') {
    const todayF = new Date(); todayF.setHours(0,0,0,0);
    const in7 = new Date(todayF); in7.setDate(in7.getDate() + 7);
    enriched = enriched.filter(e => {
      if (pharmaFilter === 'up')   return e.g !== null && e.g > 20;
      if (pharmaFilter === 'flat') return e.g !== null && e.g >= -5 && e.g <= 20;
      if (pharmaFilter === 'down') return e.g !== null && e.g < -5;
      if (pharmaFilter === 'visite_retard')  return e.prochaineVisiteDate !== null && e.prochaineVisiteDate < todayF;
      if (pharmaFilter === 'visite_semaine') return e.prochaineVisiteDate !== null && e.prochaineVisiteDate >= todayF && e.prochaineVisiteDate <= in7;
      if (pharmaFilter === 'visite_aucune')  return !e.prochaineVisiteDate;
      if (pharmaFilter === 'sans_note') return e.noteCount === 0;
      return true;
    });
  }

  // Filtre statut prospection
  if (window._prospectFilter) {
    enriched = enriched.filter(e => getProspectStage(e.ph.id).id === window._prospectFilter);
  }

  // Tri
  if (pharmaSort === 'name')  enriched.sort((a, b) => a.ph.name.localeCompare(b.ph.name));
  else if (pharmaSort === 'delta') enriched.sort((a, b) => (b.g ?? -Infinity) - (a.g ?? -Infinity));
  else if (pharmaSort === 'note') enriched.sort((a, b) => {
    if (a.noteCount === 0 && b.noteCount === 0) return b.caCur - a.caCur;
    if (a.noteCount === 0) return 1;
    if (b.noteCount === 0) return -1;
    return (b.lastNoteDays ?? 9999) - (a.lastNoteDays ?? 9999);
  });
  else if (pharmaSort === 'wml') enriched.sort((a, b) => {
    const potA = a.wmlEntry ? Math.max(0, a.wmlEntry.ca / wmlNMonths() - a.caCur) : 0;
    const potB = b.wmlEntry ? Math.max(0, b.wmlEntry.ca / wmlNMonths() - b.caCur) : 0;
    return potB - potA;
  });
  else enriched.sort((a, b) => b.caCur - a.caCur);

  const maxCA = Math.max(...enriched.map(e => e.caCur), 1);

  const nRetard  = enriched.filter(e => { const todayFD = new Date(); todayFD.setHours(0,0,0,0); return e.prochaineVisiteDate && e.prochaineVisiteDate < todayFD; }).length;
  const nSemaine = enriched.filter(e => { const todayFD = new Date(); todayFD.setHours(0,0,0,0); const in7FD = new Date(todayFD); in7FD.setDate(in7FD.getDate()+7); return e.prochaineVisiteDate && e.prochaineVisiteDate >= todayFD && e.prochaineVisiteDate <= in7FD; }).length;
  const filterDefs = [
    { key: 'all',             label: 'Toutes' },
    { key: 'up',              label: 'En croissance' },
    { key: 'flat',            label: 'Stable' },
    { key: 'down',            label: 'En baisse' },
    { key: 'visite_retard',   label: nRetard  > 0 ? `⚠ Retard (${nRetard})`   : '⚠ Retard'  },
    { key: 'visite_semaine',  label: nSemaine > 0 ? `📅 Cette semaine (${nSemaine})` : '📅 Cette semaine' },
    { key: 'visite_aucune',   label: 'Sans visite' },
    { key: 'sans_note',       label: '📝 Sans note' },
  ];

  const filterBarHtml = `
    <div class="filter-bar" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
      ${filterDefs.map(f => `
        <button class="filter-chip ${pharmaFilter === f.key ? 'active' : ''}"
          onclick="pharmaFilter='${f.key}';renderPharmacies()">${f.label}</button>`
      ).join('')}
      <select onchange="window._prospectFilter=this.value;renderPharmacies()"
        style="padding:6px 12px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px;cursor:pointer">
        <option value="" ${!window._prospectFilter?'selected':''}>🎯 Tous les statuts</option>
        ${PROSPECT_STAGES.map(s => `<option value="${s.id}" ${window._prospectFilter===s.id?'selected':''}>${s.label}</option>`).join('')}
      </select>
    </div>`;

  const listHtml = enriched.length
    ? enriched.map((e, i) => {
        const { ph, caCur, caPrev, g, lastImportDays, prochaineVisiteDate, wmlEntry } = e;
        const actif = withSales.has(ph.id) || ph.inDb || caCur > 0;
        const clientBadge = actif
          ? '<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:rgba(87,174,49,.16);color:var(--opso-green);font-weight:800;white-space:nowrap">✓ Cliente Intégral</span>'
          : '<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:var(--bg3);color:var(--text3);font-weight:700;white-space:nowrap">Membre Essentiels</span>';
        // Badge prioritaire UNIQUE : visite urgente > import vieux > potentiel WML
        let priorityBadge = '';
        if (prochaineVisiteDate) {
          const today4 = new Date(); today4.setHours(0,0,0,0);
          const daysLeft = Math.round((prochaineVisiteDate - today4) / 86400000);
          if (daysLeft < 0) {
            priorityBadge = `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(255,77,109,.12);color:var(--rose);font-weight:700">⚠ Visite J${daysLeft}</span>`;
          } else if (daysLeft <= 7) {
            priorityBadge = `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(255,176,32,.14);color:var(--amber);font-weight:700">📅 Visite J+${daysLeft}</span>`;
          }
        }
        if (!priorityBadge && lastImportDays !== null && lastImportDays > 45) {
          priorityBadge = `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(255,176,32,.14);color:var(--amber);font-weight:700">📂 Import ${lastImportDays}j</span>`;
        }
        if (!priorityBadge && wmlEntry) {
          const wmlAvg = wmlEntry.ca / wmlNMonths();
          const pot = Math.max(0, wmlAvg - caCur);
          if (pot > 500) {
            priorityBadge = `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(87,174,49,.12);color:var(--opso-green);font-weight:700">💡 Pot. groupement +${Math.round(pot)}€</span>`;
          }
        }
        const prospectStage = getProspectStage(ph.id);
        const prospectBadge = prospectStage.id === 'aucun'
          ? ''
          : `<span style="font-size:10px;padding:2px 8px;border-radius:10px;background:${prospectStage.bg};color:${prospectStage.color};font-weight:700;white-space:nowrap" title="Statut prospection">${prospectStage.label}</span>`;
        const noteIndicator = getPharmaNote(ph.id)
          ? '<span style="font-size:14px;opacity:.7" title="Notes présentes">📝</span>'
          : '';
        const pct = maxCA ? Math.round(caCur / maxCA * 100) : 0;
        return `
          <div class="pharma-item pharma-list-row" onclick="showPharmaDetail('${ph.id}')" style="box-shadow:0 2px 8px rgba(0,0,0,.06);transition:box-shadow .18s,transform .18s;border-left:3px solid ${actif?'var(--opso-green)':'transparent'};opacity:${actif?'1':'.66'}" onmouseenter="this.style.boxShadow='0 6px 24px rgba(0,0,0,.12)';this.style.transform='translateY(-1px)'" onmouseleave="this.style.boxShadow='0 2px 8px rgba(0,0,0,.06)';this.style.transform='translateY(0)'">
            <div class="pharma-dot" style="background:${ph.color}"></div>
            <div class="pharma-info">
              <div class="pharma-name" style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                <span>${titleCase(ph.name)}</span>
                ${clientBadge}
                ${priorityBadge}
                ${prospectBadge}
                ${noteIndicator}
              </div>
              <div style="height:3px;border-radius:2px;background:var(--bg3);margin-top:6px;max-width:200px;overflow:hidden">
                <div style="height:100%;width:${pct}%;background:${ph.color};border-radius:2px"></div>
              </div>
            </div>
            <div class="pharma-stats">
              <div class="pharma-ca">${fmt(caCur)}</div>
              <div class="pharma-qte" style="display:flex;align-items:center;gap:6px;justify-content:flex-end">
                <span>CA net HT</span>
                ${g !== null ? deltaBadge(caCur, caPrev) : ''}
              </div>
            </div>
            <div style="color:var(--text3);font-size:16px;margin-left:8px">›</div>
          </div>`;
      }).join('')
    : `<div class="empty-state">
        <div class="empty-state-icon">${pharmaSearch ? '🔍' : '🏥'}</div>
        <div class="empty-state-title">${pharmaSearch ? 'Aucun résultat' : 'Aucune pharmacie'}</div>
        <div class="empty-state-sub">${pharmaSearch ? 'Essayez un autre terme de recherche, ou retirez les filtres actifs pour voir toutes les pharmacies.' : 'Importez un fichier Excel de ventes pour voir apparaître vos pharmacies ici.'}</div>
      </div>`;

  const planningHtml = (() => {
    if (typeof CLIENTS === 'undefined' || !CLIENTS.length) return '';
    const today = new Date(); today.setHours(0,0,0,0);
    const pharmaNames = new Map(state.pharmacies.map(p => [p.name.toUpperCase().trim(), p]));
    const dateShortFR = d => {
      const months = ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'];
      return `${String(d.getDate()).padStart(2,'0')} ${months[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;
    };
    const parseDate = str => {
      if (!str || str === 'null' || str.trim() === '') return null;
      const s = str.trim();
      let m;
      m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (m) return new Date(+m[3], +m[2]-1, +m[1]);
      m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      if (m) return new Date(+m[1], +m[2]-1, +m[3]);
      return null;
    };
    const statusBadge = d => {
      const diff = Math.round((d - today) / 86400000);
      if (diff < 0) return `<span style="font-size:11px;padding:2px 8px;border-radius:12px;background:rgba(255,77,109,.12);color:var(--rose)">Passé</span>`;
      if (diff === 0) return `<span style="font-size:11px;padding:2px 8px;border-radius:12px;background:rgba(255,176,32,.15);color:var(--amber);font-weight:700">Aujourd'hui</span>`;
      if (diff <= 7) return `<span style="font-size:11px;padding:2px 8px;border-radius:12px;background:rgba(0,229,160,.12);color:var(--green)">Cette semaine</span>`;
      return `<span style="font-size:11px;padding:2px 8px;border-radius:12px;background:var(--bg3);color:var(--text3)">Prochain</span>`;
    };
    const upcoming = CLIENTS
      .map(c => ({ c, date: parseDate(c.prochaineVisite) }))
      .filter(x => x.date !== null)
      .sort((a, b) => a.date - b.date)
      .slice(0, 10);
    if (!upcoming.length) return '';
    const rows = upcoming.map(({ c, date }) => {
      const ph = pharmaNames.get((c.nom || '').toUpperCase().trim());
      const dot = ph ? `<span style="width:8px;height:8px;border-radius:50%;background:${ph.color};flex-shrink:0;display:inline-block"></span>` : '';
      return `
        <div style="display:flex;align-items:center;gap:14px;padding:10px 20px;border-bottom:1px solid var(--border)">
          <div style="min-width:70px;font-size:12px;font-weight:600;color:var(--green)">${dateShortFR(date)}</div>
          <div style="display:flex;align-items:center;gap:6px;flex:1;min-width:0">
            ${dot}
            <div style="min-width:0">
              <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.nom || '—'}</div>
              <div style="font-size:11px;color:var(--text3)">${c.cp || ''} ${c.ville || ''}</div>
            </div>
          </div>
          <div>${statusBadge(date)}</div>
        </div>`;
    }).join('');
    return `
      <div class="card fade-in" style="margin-bottom:20px">
        <div class="card-header">
          <div>
            <div class="card-title">Planning visites</div>
            <div class="card-subtitle">Prochains rendez-vous planifiés</div>
          </div>
          <span class="badge badge-blue">${upcoming.length} visites</span>
        </div>
        ${rows}
      </div>`;
  })();

  // ── Section "Adhérents OPSO non actifs" depuis OPSO_LISTING_2026 ──
  const adherentsHtml = (() => {
    if (typeof OPSO_LISTING_2026 === 'undefined' || !OPSO_LISTING_2026.length) return '';
    const activeCips = new Set(state.pharmacies.map(p => String(p.code||'').trim()).filter(Boolean));
    const activeNames = new Set(state.pharmacies.map(p => (p.name||'').trim().toUpperCase().replace(/\s+/g,' ')));
    const prospects = OPSO_LISTING_2026.filter(adh => {
      const cip = String(adh.cip||'').trim();
      const nomNorm = (adh.nom||'').trim().toUpperCase().replace(/\s+/g,' ');
      return cip && !activeCips.has(cip) && !activeNames.has(nomNorm);
    });
    if (!prospects.length) return '';

    // Filtre texte
    const q = (pharmaSearch || '').toLowerCase().replace(/\s+/g,' ').trim();
    const filtered = q ? prospects.filter(a =>
      (a.nom||'').toLowerCase().includes(q) ||
      (a.ville||'').toLowerCase().includes(q) ||
      (a.cp||'').includes(q) ||
      (a.titulaire||'').toLowerCase().includes(q)
    ) : prospects;

    if (!filtered.length && q) return '';

    // Trier par ville puis nom
    filtered.sort((a, b) => (a.ville||'').localeCompare(b.ville||'') || (a.nom||'').localeCompare(b.nom||''));

    const rows = filtered.map(a => `
      <div class="pharma-list-row" onclick="showProspectInfo('${a.cip}')"
        style="display:flex;align-items:center;gap:12px;padding:10px 18px;border-bottom:1px solid var(--border);cursor:pointer;background:var(--bg2);transition:background .15s"
        onmouseenter="this.style.background='var(--opso-green-pale2)'"
        onmouseleave="this.style.background='var(--bg2)'">
        <div style="width:8px;height:8px;border-radius:50%;background:#9aa0a3;flex-shrink:0"></div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:700;color:var(--text);display:flex;align-items:center;gap:8px;flex-wrap:wrap">
            <span>${titleCase(a.nom)}</span>
            <span class="pill" style="background:var(--bg3);color:var(--text2);font-size:10px;padding:2px 7px">Adhérent ${a.annee||''}</span>
            ${a.perimetre ? `<span class="pill" style="background:rgba(2,132,199,.10);color:#02699A;font-size:10px;padding:2px 7px">${a.perimetre}</span>` : ''}
          </div>
          <div style="font-size:11px;color:var(--text3);margin-top:2px">${a.cp||''} ${a.ville||''} ${a.titulaire?'· '+a.titulaire:''}</div>
        </div>
        <div style="text-align:right">
          <div style="font-size:11px;color:var(--text3)">CIP ${a.cip}</div>
        </div>
        <div style="color:var(--text3);font-size:16px">›</div>
      </div>
    `).join('');

    return `
      <div class="card fade-in" style="margin-top:24px">
        <div class="card-header">
          <div class="section-header-title">
            <div class="section-header-icon" style="background:var(--bg3);color:var(--text2)">🎯</div>
            <div class="section-header-text">
              <h2>Adhérents Essentiels Pharma à activer en direct</h2>
              <div class="section-header-sub">${filtered.length} pharmacie${filtered.length>1?'s':''} adhérente${filtered.length>1?'s':''} Essentiels Pharma qui ne commandent pas (encore) directement chez Intégral Pharma</div>
            </div>
          </div>
        </div>
        <div class="callout" style="margin:14px 18px">
          <div class="callout-icon">💡</div>
          <div class="callout-content">
            <div class="callout-title">Potentiel de conversion direct</div>
            <div>Ces ${filtered.length} pharmacies ont adhéré au groupement Essentiels Pharma mais n'ont pas (encore) de commande directe enregistrée chez Intégral Pharma. Idéal pour cibler vos visites de prospection.</div>
          </div>
        </div>
        ${rows}
      </div>`;
  })();

  document.getElementById('pharma-content').innerHTML = `
    ${planningHtml}
    <div class="card fade-in">
      <div class="card-header">
        <div>
          <div class="card-title">Pharmacies actives (${enriched.length})</div>
          <div class="card-subtitle">${curY ? `Commandent en direct · ${monthName(curM)} ${curY}` : 'Aucune donnée'}</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px">
          <button onclick="exportPharmaciesCSV()" style="padding:5px 10px;border-radius:8px;border:1.5px solid var(--border2);background:transparent;color:var(--text3);cursor:pointer;font-size:11px;font-weight:600">⬇ CSV</button>
          <div class="search-wrap" style="width:220px">
            <span class="search-icon">🔍</span>
            <input type="text" placeholder="Nom, ville ou code postal…" value="${pharmaSearch}"
              oninput="pharmaSearch=this.value;renderPharmacies()" />
          </div>
        </div>
      </div>
      <div style="padding:12px 24px 0;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:8px">
        ${filterBarHtml}
        <div style="display:flex;gap:4px;align-items:center;flex-wrap:wrap">
          <span style="font-size:11px;color:var(--text3);margin-right:4px">Trier par</span>
          ${[['ca','CA'],['delta','Delta'],['wml','Groupement'],['note','Notes'],['name','Nom']].map(([k,l]) =>
            `<button onclick="pharmaSort='${k}';renderPharmacies()" style="padding:4px 10px;border-radius:8px;border:1px solid ${pharmaSort===k?'var(--green)':'var(--border2)'};background:${pharmaSort===k?'rgba(0,87,255,.1)':'transparent'};color:${pharmaSort===k?'var(--green)':'var(--text3)'};cursor:pointer;font-size:11px;font-weight:600" title="${k==='wml'?'Trier par potentiel groupement non capturé':''}">${l}</button>`
          ).join('')}
        </div>
      </div>
      ${listHtml}
    </div>
    ${adherentsHtml}
  `;
}

function showProspectInfo(cip) {
  if (typeof OPSO_LISTING_2026 === 'undefined') return;
  const a = OPSO_LISTING_2026.find(x => String(x.cip) === String(cip));
  if (!a) return;
  if (typeof trackEvent === 'function') trackEvent('prospect_info_opened', { cip });

  const existing = document.getElementById('prospect-info-modal');
  if (existing) { try { closeAccessibleModal(existing); } catch { existing.remove(); } }

  const modal = document.createElement('div');
  modal.id = 'prospect-info-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:540px">
      <div class="modal-header">
        <div>
          <div class="modal-title">${titleCase(a.nom)}</div>
          <div class="modal-subtitle">Adhérent Essentiels Pharma ${a.annee||''} ${a.perimetre?'· '+a.perimetre:''}</div>
        </div>
        <button class="modal-close" onclick="closeAccessibleModal(document.getElementById('prospect-info-modal'))" aria-label="Fermer">✕</button>
      </div>
      <div class="callout" style="margin:14px 20px 0">
        <div class="callout-icon">🎯</div>
        <div class="callout-content">
          <div class="callout-title">Pharmacie à activer en direct</div>
          <div>Cette pharmacie adhère au groupement Essentiels Pharma mais n'a pas (encore) de commande directe enregistrée chez Intégral Pharma.</div>
        </div>
      </div>
      <div style="padding:18px 24px">
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:10px">
          <div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Code CIP</div>
            <div style="font-size:14px;font-weight:700;font-family:ui-monospace,monospace">${a.cip}</div>
          </div>
          ${a.uga ? `<div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">UGA</div>
            <div style="font-size:14px;font-weight:700">${a.uga}</div>
          </div>` : ''}
          ${a.annee ? `<div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Année adhésion</div>
            <div style="font-size:14px;font-weight:700">${a.annee}</div>
          </div>` : ''}
          ${a.perimetre ? `<div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Périmètre</div>
            <div style="font-size:14px;font-weight:700">${a.perimetre}</div>
          </div>` : ''}
        </div>
        ${a.titulaire || a.adresse || a.tel || a.email ? `
        <div style="margin-top:16px;padding:14px 16px;background:var(--bg);border-radius:10px;border:1px solid var(--border)">
          <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:10px">Coordonnées</div>
          ${a.titulaire ? `<div style="font-size:13px;margin-bottom:6px"><strong style="color:var(--text3);font-weight:600">Titulaire :</strong> ${a.titulaire}</div>` : ''}
          ${a.adresse ? `<div style="font-size:13px;margin-bottom:6px"><strong style="color:var(--text3);font-weight:600">Adresse :</strong> ${a.adresse}${a.cp||a.ville?', '+(a.cp||'')+' '+(a.ville||''):''}</div>` : ''}
          ${a.tel ? `<div style="font-size:13px;margin-bottom:6px"><strong style="color:var(--text3);font-weight:600">Tél :</strong> <a href="tel:${a.tel}" style="color:var(--opso-green-dark);text-decoration:none">${a.tel}</a></div>` : ''}
          ${a.email ? `<div style="font-size:13px"><strong style="color:var(--text3);font-weight:600">Email :</strong> <a href="mailto:${a.email}" style="color:var(--opso-green-dark);text-decoration:none">${a.email}</a></div>` : ''}
        </div>` : ''}
      </div>
      <div class="modal-footer">
        ${a.tel ? `<a href="tel:${a.tel}" class="pill pill-clickable">📞 Appeler</a>` : ''}
        ${a.email ? `<a href="mailto:${a.email}" class="pill pill-clickable">✉ Email</a>` : ''}
        <button onclick="closeAccessibleModal(document.getElementById('prospect-info-modal'))" class="btn-opso" style="padding:7px 18px;font-size:12px">Fermer</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
}

function exportPharmaciesCSV() {
  const allSalesRaw = getSales();
  const { year: curY, month: curM } = getCurrentPeriod(allSalesRaw);
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = curY  ? getSales({ year: curY,  month: curM  }) : [];
  const salesPrev = prevY ? getSales({ year: prevY, month: prevM }) : [];
  const rows = state.pharmacies.map(ph => {
    const caCur  = sumCA(salesCur.filter(s => s.pharmacyId === ph.id));
    const caPrev = sumCA(salesPrev.filter(s => s.pharmacyId === ph.id));
    const nRef   = new Set(salesCur.filter(s => s.pharmacyId === ph.id).map(s => s.artCode)).size;
    const g      = caPrev > 0 ? ((caCur - caPrev) / caPrev * 100) : null;
    const client = typeof CLIENTS !== 'undefined' ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === ph.name.toUpperCase().trim()) : null;
    return [
      `"${ph.name.replace(/"/g,'""')}"`,
      client?.cp || '', client?.ville || '',
      client?.tel || '', client?.email || '',
      String(caCur.toFixed(2)).replace('.',','),
      String(caPrev.toFixed(2)).replace('.',','),
      g !== null ? String(g.toFixed(1)).replace('.',',') : '',
      nRef,
    ];
  }).filter(r => parseFloat(r[5].replace(',','.')) > 0 || parseFloat(r[6].replace(',','.')) > 0);
  rows.sort((a, b) => parseFloat(b[5].replace(',','.')) - parseFloat(a[5].replace(',','.')));
  const header = ['Pharmacie','CP','Ville','Tél','Email',`CA ${curY ? monthName(curM)+' '+curY : ''}`,`CA M-1`,`Évolution %`,'Nb Références'];
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `pharmacies_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${rows.length} pharmacies`, 'success');
}

let prospectFilter = 'tous'; // 'tous' | 'pelgraz' | 'ca' | 'gx'

function renderProspects(search = '') {
  if (typeof CLIENTS === 'undefined' || !CLIENTS.length) return '';
  const activeNames = new Set(state.pharmacies.map(p => p.name.toUpperCase().trim()));
  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const opsoNames = typeof OPSO_ADHERENTS !== 'undefined'
    ? new Set(OPSO_ADHERENTS.map(a => nn(a.nom)))
    : new Set();

  // Prospect scoring: potentielGx * 0.5 + ca2023 * 0.3 + pelgraz * 500 + OPSO bonus 200
  const score = c => (c.potentielGx || 0) * 0.5 + (c.ca2023 || 0) * 0.3 + parseInt(c.pelgraz || 0, 10) * 500 + (opsoNames.has(nn(c.nom)) ? 200 : 0);

  let prospects = CLIENTS.filter(c => {
    if (!c.nom) return false;
    if (activeNames.has(c.nom.toUpperCase().trim())) return false;
    if (prospectFilter === 'pelgraz') return c.pelgraz && c.pelgraz !== '0' && parseInt(c.pelgraz, 10) > 0;
    if (prospectFilter === 'ca')      return c.ca2023 > 5000;
    if (prospectFilter === 'gx')      return c.potentielGx > 1000;
    if (prospectFilter === 'opso')    return opsoNames.has(nn(c.nom));
    if (search) {
      const q = search.toLowerCase();
      return c.nom.toLowerCase().includes(q) || (c.ville || '').toLowerCase().includes(q) || (c.cp || '').includes(q);
    }
    return true;
  });

  if (search && prospectFilter === 'tous') {
    const q = search.toLowerCase();
    prospects = prospects.filter(c => c.nom.toLowerCase().includes(q) || (c.ville || '').toLowerCase().includes(q) || (c.cp || '').includes(q));
  }

  prospects = prospects.sort((a, b) => score(b) - score(a));

  if (!prospects.length) return '';

  const maxScore = Math.max(...prospects.slice(0, 50).map(score), 1);

  const filterTabs = [
    { key: 'tous',    label: `Tous (${CLIENTS.filter(c => c.nom && !activeNames.has(c.nom.toUpperCase().trim())).length})`, color: '#64748B' },
    { key: 'opso',    label: `Essentiels Pharma (${CLIENTS.filter(c => c.nom && !activeNames.has(c.nom.toUpperCase().trim()) && opsoNames.has(nn(c.nom))).length})`, color: '#00E5A0' },
    { key: 'pelgraz', label: 'Pelgraz', color: '#9B5CFF' },
    { key: 'gx',      label: 'Gx potentiel', color: '#0057FF' },
    { key: 'ca',      label: 'CA > 5k', color: '#64748B' },
  ].map(t => {
    const active = prospectFilter === t.key;
    return `<button onclick="prospectFilter='${t.key}';renderPharmacies()"
      style="padding:4px 12px;border-radius:16px;font-size:11px;font-weight:600;border:1.5px solid ${active ? t.color : 'var(--border2)'};background:${active ? t.color + '18' : 'transparent'};color:${active ? t.color : 'var(--text2)'};cursor:pointer;transition:all .15s;white-space:nowrap">
      ${t.label}
    </button>`;
  }).join('');

  const rows = prospects.slice(0, 30).map(c => {
    const sc = score(c);
    const scPct = maxScore > 0 ? Math.round(sc / maxScore * 100) : 0;
    const scColor = scPct >= 70 ? '#10B981' : scPct >= 40 ? '#F59E0B' : '#64748B';

    const hasPelgraz  = c.pelgraz && c.pelgraz !== '0' && parseInt(c.pelgraz, 10) > 0;
    const hasPelmeg   = c.pelmeg  && c.pelmeg  !== '0' && parseInt(c.pelmeg, 10) > 0;
    const hasEcodage  = c.ecodage && c.ecodage !== '0' && parseInt(c.ecodage, 10) > 0;
    const isOpso      = opsoNames.has(nn(c.nom));

    const badges = [
      isOpso ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(0,229,160,.15);color:var(--mint);font-weight:700;border:1px solid rgba(0,229,160,.3)">🏥 Essentiels Pharma</span>` : '',
      c.ca2023 > 0 ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(0,229,160,.1);color:var(--green);font-weight:600">CA ${fmt(c.ca2023)}</span>` : '',
      c.potentielGx > 0 ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(0,87,255,.1);color:var(--green);font-weight:600">Gx ${fmt(c.potentielGx)}</span>` : '',
      hasPelgraz ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(155,92,255,.1);color:#6334C8;font-weight:600">Pelgraz ×${c.pelgraz}</span>` : '',
      hasPelmeg  ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(155,92,255,.08);color:#6334C8;font-weight:600">Pelmeg ×${c.pelmeg}</span>` : '',
      hasEcodage ? `<span style="font-size:10px;padding:2px 7px;border-radius:8px;background:rgba(255,176,32,.1);color:var(--amber);font-weight:600">Ecodage ×${c.ecodage}</span>` : '',
    ].filter(Boolean).join('');

    const emailBtn = c.email ? `<a href="mailto:${c.email}" title="${c.email}"
      style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:11px;color:var(--text2);text-decoration:none;cursor:pointer">
      ✉ Mail
    </a>` : '';
    const telBtn = c.tel ? `<a href="tel:${c.tel}" title="${c.tel}"
      style="display:inline-flex;align-items:center;gap:4px;padding:4px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:11px;color:var(--text2);text-decoration:none;cursor:pointer">
      📞 Tel
    </a>` : '';
    const commentHtml = c.commentaire && c.commentaire.length > 2
      ? `<div style="font-size:11px;color:var(--text3);margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;max-width:260px" title="${c.commentaire}">${c.commentaire}</div>`
      : '';

    return `<div style="display:flex;align-items:center;gap:12px;padding:12px 20px;border-bottom:1px solid var(--border)">
      <!-- Score indicator -->
      <div style="width:40px;height:40px;border-radius:12px;background:${scColor}18;display:flex;align-items:center;justify-content:center;flex-shrink:0;position:relative">
        <span style="font-size:12px;font-weight:800;color:${scColor}">${scPct}</span>
        <svg style="position:absolute;inset:0;width:40px;height:40px;transform:rotate(-90deg)" viewBox="0 0 36 36">
          <path d="M18 2 a 16 16 0 0 1 0 32 a 16 16 0 0 1 0 -32" fill="none" stroke="${scColor}33" stroke-width="3"/>
          <path d="M18 2 a 16 16 0 0 1 0 32 a 16 16 0 0 1 0 -32" fill="none" stroke="${scColor}" stroke-width="3" stroke-dasharray="${scPct} 100" stroke-linecap="round"/>
        </svg>
      </div>
      <!-- Info -->
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:700;color:var(--text)">${c.nom}</div>
        <div style="font-size:11px;color:var(--text3)">${[c.cp, c.ville].filter(Boolean).join(' ')}${c.gros1 ? ` · ${c.gros1}` : ''}</div>
        ${commentHtml}
      </div>
      <!-- Badges -->
      <div style="display:flex;gap:5px;flex-wrap:wrap;max-width:280px;justify-content:flex-end">${badges}</div>
      <!-- Actions -->
      <div style="display:flex;gap:5px;flex-shrink:0">
        ${emailBtn}${telBtn}
        <button onclick="addProspectAsPharmacy('${(c.nom||'').replace(/'/g,"&#39;")}')" title="Ajouter comme pharmacie cliente"
          style="padding:5px 10px;border-radius:8px;border:1.5px solid rgba(0,87,255,.3);background:rgba(0,87,255,.06);color:var(--green);font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap">+ Client</button>
      </div>
    </div>`;
  }).join('');

  return `
    <div class="card fade-in" style="margin-top:20px">
      <div class="card-header" style="flex-wrap:wrap;gap:8px">
        <div>
          <div class="card-title">Prospects secteur</div>
          <div class="card-subtitle">Pharmacies sans commande importée · score = potentiel Gx + CA + cibles</div>
        </div>
        <div style="display:flex;gap:6px;flex-wrap:wrap">${filterTabs}</div>
      </div>
      ${rows}
      ${prospects.length > 30 ? `<div style="padding:12px 20px;font-size:12px;color:var(--text3);text-align:center">${prospects.length - 30} autres prospects — affinez avec la recherche ou les filtres</div>` : ''}
    </div>`;
}

// ── Lazy load offilog-live-data.js ──────────────────────────
// Le fichier offilog-live-data.js (~2,65 Mo) n'est utile que :
//   1) dans renderOffilog() (onglet Offilog)
//   2) dans exportOffiLiveCSV()
// → chargé à la demande pour ne pas bloquer le boot du Cockpit.
let _offilogLivePromise = null;

// ⚠️ 03/09/2026 — les PRIX B2B ont quitté offilog-live-data.js, qui part dans
// un dépôt PUBLIC : 6 751 prix de vente aux pharmacies étaient téléchargeables
// sans mot de passe. Ils vivent maintenant dans offilog-live-prix.js, hors
// dépôt, dans l'espace Supabase « donnees-protegees », lisible seulement avec
// une session ouverte. On recolle `p.prix` sur les objets après chargement :
// tout le code qui lit `p.prix` continue de marcher sans être touché.
let _offilogPrixOK = null;   // null = pas encore su, false = indisponible

function _appliquerPrixLive() {
  if (typeof OFFILOG_LIVE === 'undefined') return 0;
  const t = window.OFFILOG_LIVE_PRIX;
  if (!t) return 0;
  let n = 0;
  for (const p of OFFILOG_LIVE) {
    const v = p && p.id != null ? t[String(p.id)] : null;
    if (v == null) continue;
    p.prix = v; n++;
  }
  return n;
}

function _chargerPrixLive() {
  // sans session, pas d'adresse signée — donc pas de prix. On le dit à
  // l'appelant plutôt que de laisser des prix vides passer pour des zéros.
  return sb.storage.from('donnees-protegees')
    .createSignedUrl('offilog-live-prix.js', 3600)
    .then(r => {
      const url = r && r.data && r.data.signedUrl;
      if (!url) throw new Error('adresse signée refusée');
      return new Promise((ok, ko) => {
        const s = document.createElement('script');
        s.src = url;
        s.onload = () => {
          try { if (typeof OFFILOG_LIVE_PRIX !== 'undefined') window.OFFILOG_LIVE_PRIX = OFFILOG_LIVE_PRIX; } catch (e) {}
          ok();
        };
        s.onerror = () => ko(new Error('Echec chargement offilog-live-prix.js'));
        document.head.appendChild(s);
      });
    })
    .then(() => { _offilogPrixOK = true; })
    .catch(() => { _offilogPrixOK = false; });
}

function loadOffilogLive() {
  if (typeof OFFILOG_LIVE !== 'undefined' && _offilogPrixOK !== null) return Promise.resolve();
  if (_offilogLivePromise) return _offilogLivePromise;

  _offilogLivePromise = new Promise((resolve, reject) => {
    const s = document.createElement('script');
    // jeton bumpé : le fichier a changé de forme (prix retirés). Sans ça, un
    // navigateur resservirait l'ancien fichier, prix compris.
    s.src = 'offilog-live-data.js?v=20261019pt';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => {
      _offilogLivePromise = null; // permet retry
      reject(new Error('Echec chargement offilog-live-data.js'));
    };
    document.head.appendChild(s);
  }).then(() => _chargerPrixLive()).then(() => { _appliquerPrixLive(); });
  return _offilogLivePromise;
}

// ── Dictée vocale (Web Speech API) ──────────────────────────
const _SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
let _activeRecognition = null;

function isVoiceSupported() {
  return !!_SpeechRecognition;
}

function startVoiceDictation(targetInputId, onUpdate, onEnd) {
  if (!_SpeechRecognition) {
    if (typeof showToast === 'function') showToast('Dictée vocale non supportée sur ce navigateur', 'error');
    return null;
  }

  // Arreter dictee precedente si existe
  if (_activeRecognition) {
    try { _activeRecognition.stop(); } catch {}
    _activeRecognition = null;
  }

  const recognition = new _SpeechRecognition();
  recognition.lang = 'fr-FR';
  recognition.continuous = true;
  recognition.interimResults = true;

  let finalTranscript = '';

  recognition.onresult = (event) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const transcript = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalTranscript += transcript;
      } else {
        interim += transcript;
      }
    }
    const fullText = finalTranscript + interim;
    if (onUpdate) onUpdate(fullText);
  };

  recognition.onerror = (event) => {
    if (typeof showToast === 'function') {
      const msg = event.error === 'no-speech' ? 'Aucun son detecte'
                : event.error === 'not-allowed' ? 'Microphone refuse — verifie les permissions'
                : 'Erreur dictee : ' + event.error;
      showToast(msg, 'error');
    }
    if (onEnd) onEnd(finalTranscript);
    _activeRecognition = null;
  };

  recognition.onend = () => {
    if (onEnd) onEnd(finalTranscript);
    _activeRecognition = null;
  };

  try {
    recognition.start();
    _activeRecognition = recognition;
    if (typeof trackEvent === 'function') trackEvent('voice_dictation_started', { target: targetInputId });
    return recognition;
  } catch (e) {
    if (typeof showToast === 'function') showToast('Impossible de démarrer la dictée', 'error');
    return null;
  }
}

function stopVoiceDictation() {
  if (_activeRecognition) {
    try { _activeRecognition.stop(); } catch {}
    _activeRecognition = null;
  }
}

function _toggleVoiceForVisit(pharmacyId) {
  const btn = document.getElementById('voice-visit-btn-' + pharmacyId);
  const input = document.getElementById('visit-note-' + pharmacyId);
  if (!btn || !input) return;

  if (_activeRecognition) {
    // Arret
    stopVoiceDictation();
    btn.style.background = 'var(--bg2)';
    btn.style.color = 'var(--text2)';
    btn.style.borderColor = 'var(--border2)';
    btn.innerHTML = '🎙';
    return;
  }

  // Demarrage
  btn.style.background = 'var(--opso-danger)';
  btn.style.color = '#fff';
  btn.style.borderColor = 'var(--opso-danger)';
  btn.innerHTML = '⏺';
  btn.setAttribute('data-tooltip', 'Cliquer pour arrêter la dictée');

  const existingText = input.value;

  startVoiceDictation(
    'visit-note-' + pharmacyId,
    (transcript) => {
      input.value = (existingText ? existingText + ' ' : '') + transcript;
    },
    (finalTranscript) => {
      btn.style.background = 'var(--bg2)';
      btn.style.color = 'var(--text2)';
      btn.style.borderColor = 'var(--border2)';
      btn.innerHTML = '🎙';
      btn.setAttribute('data-tooltip', 'Dictée vocale (français)');
      if (finalTranscript && typeof showToast === 'function') {
        showToast('Dictée terminée', 'success');
      }
    }
  );
}

function _toggleVoiceForNote(pharmacyId) {
  const btn = document.getElementById('voice-note-btn-' + pharmacyId);
  const ta = document.getElementById('pharma-note-' + pharmacyId);
  if (!btn || !ta) return;

  if (_activeRecognition) {
    stopVoiceDictation();
    btn.style.background = 'var(--bg2)';
    btn.style.color = 'var(--text2)';
    btn.style.borderColor = 'var(--border2)';
    btn.innerHTML = '🎙 Dictée';
    return;
  }

  btn.style.background = 'var(--opso-danger)';
  btn.style.color = '#fff';
  btn.style.borderColor = 'var(--opso-danger)';
  btn.innerHTML = '⏺ Stop';

  const existingText = ta.value;

  startVoiceDictation(
    'pharma-note-' + pharmacyId,
    (transcript) => {
      ta.value = (existingText ? existingText + ' ' : '') + transcript;
      // Trigger auto-save aussi
      if (typeof schedulePharmaNoteSave === 'function') schedulePharmaNoteSave(pharmacyId);
    },
    (finalTranscript) => {
      btn.style.background = 'var(--bg2)';
      btn.style.color = 'var(--text2)';
      btn.style.borderColor = 'var(--border2)';
      btn.innerHTML = '🎙 Dictée';
      if (finalTranscript) {
        if (typeof showToast === 'function') showToast('Note dictée enregistrée', 'success');
      }
    }
  );
}

// ── Tracker visites (localStorage) ──────────────────────────
const VISIT_LOG_KEY = 'opso_visit_log';

function loadVisitLog() {
  try { return JSON.parse(localStorage.getItem(VISIT_LOG_KEY) || '{}'); }
  catch { return {}; }
}

function saveVisitLog(log) {
  localStorage.setItem(VISIT_LOG_KEY, JSON.stringify(log));
}

function getVisitsFor(pharmacyId) {
  const log = loadVisitLog();
  return (log[pharmacyId] || []).slice().sort((a,b) => new Date(b.date) - new Date(a.date));
}

function addVisit(pharmacyId, date, note) {
  const log = loadVisitLog();
  if (!log[pharmacyId]) log[pharmacyId] = [];
  log[pharmacyId].push({
    id: Date.now() + '_' + Math.random().toString(36).slice(2,8),
    date: date || new Date().toISOString().slice(0,10),
    note: (note || '').trim(),
    createdAt: new Date().toISOString(),
  });
  saveVisitLog(log);
}

function deleteVisit(pharmacyId, visitId) {
  const log = loadVisitLog();
  if (!log[pharmacyId]) return;
  log[pharmacyId] = log[pharmacyId].filter(v => v.id !== visitId);
  saveVisitLog(log);
}

function submitVisit(pharmacyId) {
  const dateEl = document.getElementById('visit-date-' + pharmacyId);
  const noteEl = document.getElementById('visit-note-' + pharmacyId);
  if (!dateEl) return;
  const date = dateEl.value;
  const note = (noteEl?.value || '').trim();
  if (!date) {
    if (typeof showToast === 'function') showToast('Date requise', 'error');
    return;
  }
  addVisit(pharmacyId, date, note);
  trackEvent('visit_added', { pharmacyId });
  if (typeof showToast === 'function') showToast('Visite enregistrée — bien noté ✓', 'success');
  if (typeof announce === 'function') announce('Visite enregistrée');
  showPharmaDetail(pharmacyId);
}

// ── Notes generales pharmacie (localStorage) ────────────────
const NOTES_KEY = 'opso_pharma_notes';

function loadAllNotes() {
  try { return JSON.parse(localStorage.getItem(NOTES_KEY) || '{}'); }
  catch { return {}; }
}

function getPharmaNote(pharmacyId) {
  return loadAllNotes()[pharmacyId] || '';
}

function setPharmaNote(pharmacyId, text) {
  const all = loadAllNotes();
  const t = (text || '').trim();
  if (t) all[pharmacyId] = t;
  else delete all[pharmacyId];
  localStorage.setItem(NOTES_KEY, JSON.stringify(all));
}

let _noteSaveTimers = {};
function schedulePharmaNoteSave(pharmacyId) {
  const statusEl = document.getElementById('note-save-status-' + pharmacyId);
  if (statusEl) statusEl.textContent = '...';

  if (_noteSaveTimers[pharmacyId]) clearTimeout(_noteSaveTimers[pharmacyId]);
  _noteSaveTimers[pharmacyId] = setTimeout(() => {
    const ta = document.getElementById('pharma-note-' + pharmacyId);
    if (!ta) return;
    setPharmaNote(pharmacyId, ta.value);
    if (statusEl) {
      statusEl.textContent = '✓ Sauvegardé';
      statusEl.style.color = 'var(--opso-green-text)';
      setTimeout(() => {
        if (statusEl) { statusEl.textContent = ''; statusEl.style.color = 'var(--text3)'; }
      }, 1500);
    }
    if (typeof trackEvent === 'function') trackEvent('note_updated', { pharmacyId });
  }, 800);
}

// ── Event logging local ─────────────────────────────────────
const EVENTS_KEY = 'opso_events_log';
const EVENTS_MAX = 500;

function loadEvents() {
  try { return JSON.parse(localStorage.getItem(EVENTS_KEY) || '[]'); }
  catch { return []; }
}

function trackEvent(type, payload) {
  try {
    const events = loadEvents();
    events.push({
      type,
      payload: payload || null,
      ts: Date.now(),
      page: state?.currentPage || null,
    });
    // FIFO : ne garde que les EVENTS_MAX derniers
    while (events.length > EVENTS_MAX) events.shift();
    localStorage.setItem(EVENTS_KEY, JSON.stringify(events));
  } catch (e) {
    // silent : si quota localStorage atteint, on n'affecte pas le user
  }
}

function clearEvents() {
  localStorage.removeItem(EVENTS_KEY);
}

// ── Settings / Préférences ──────────────────────────────────
const PREFS_KEY = 'opso_user_prefs';

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); }
  catch { return {}; }
}
function savePrefs(p) {
  localStorage.setItem(PREFS_KEY, JSON.stringify(p));
}
function getPref(key, defaultValue) {
  const p = loadPrefs();
  return key in p ? p[key] : defaultValue;
}
function setPref(key, value) {
  const p = loadPrefs();
  p[key] = value;
  savePrefs(p);
}

function _getStorageStats() {
  const stats = {};
  let totalSize = 0;
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('opso_') && !key.startsWith('ip_')) continue;
    const v = localStorage.getItem(key) || '';
    const size = (key.length + v.length) * 2; // approx UTF-16
    stats[key] = size;
    totalSize += size;
  }
  return { stats, totalSize };
}
function _formatBytes(b) {
  if (b < 1024) return b + ' o';
  if (b < 1024*1024) return (b/1024).toFixed(1) + ' Ko';
  return (b/(1024*1024)).toFixed(2) + ' Mo';
}

// ── Smart morning summary ──────────────────────────────────
function getMorningSummary() {
  const today = new Date(); today.setHours(0,0,0,0);
  const todayISO = today.toISOString().slice(0,10);

  const parsePV = str => {
    if (!str || !str.trim() || str === 'null') return null;
    const parts = str.trim().split('/');
    if (parts.length === 3) {
      const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
      return isNaN(d) ? null : d;
    }
    return null;
  };

  // Visites du jour
  const todayVisits = [];
  const lateVisits = [];

  if (typeof CLIENTS !== 'undefined' && state?.pharmacies?.length) {
    const clientsByName = new Map();
    for (const c of CLIENTS) {
      if (c.nom) clientsByName.set((c.nom || '').trim().toUpperCase().replace(/\s+/g,' '), c);
    }
    for (const ph of state.pharmacies) {
      const ci = clientsByName.get((ph.name || '').trim().toUpperCase().replace(/\s+/g,' '));
      const d = parsePV(ci?.prochaineVisite);
      if (!d) continue;
      d.setHours(0,0,0,0);
      if (d.getTime() === today.getTime()) todayVisits.push(ph);
      else if (d < today) lateVisits.push({ph, daysLate: Math.round((today - d)/86400000)});
    }
  }

  // Visites enregistrees aujourd'hui (pour eviter de re-rappeler)
  let registeredToday = 0;
  if (typeof loadVisitLog === 'function') {
    const log = loadVisitLog();
    for (const phId of Object.keys(log)) {
      for (const v of (log[phId] || [])) {
        if (v.date === todayISO) registeredToday++;
      }
    }
  }

  return {
    today: todayVisits,
    late: lateVisits,
    registeredToday,
    isWeekend: today.getDay() === 0 || today.getDay() === 6,
  };
}

function showMorningBriefing() {
  const summary = getMorningSummary();

  // Construire le contenu
  let mainTitle, mainSub, mainEmoji, sections = [];

  if (summary.today.length > 0) {
    mainEmoji = '📅';
    mainTitle = summary.today.length + ' visite' + (summary.today.length > 1 ? 's' : '') + " prévue" + (summary.today.length > 1 ? 's' : '') + " aujourd'hui";
    mainSub = "Bonne journée terrain";
    sections.push({
      title: "Aujourd'hui",
      items: summary.today.map(ph => ({
        ph,
        icon: '📍',
        label: titleCase(ph.name),
        sub: 'Visite planifiée',
        action: 'Ouvrir fiche',
        onclick: "showPharmaDetail('" + ph.id + "')"
      }))
    });
  } else if (summary.late.length > 0) {
    mainEmoji = '⚠';
    mainTitle = summary.late.length + ' visite' + (summary.late.length > 1 ? 's' : '') + ' en retard';
    mainSub = 'À replanifier rapidement';
  } else if (summary.isWeekend) {
    mainEmoji = '🌿';
    mainTitle = 'Bon weekend !';
    mainSub = "Pas de visite planifiée — repose-toi.";
  } else {
    mainEmoji = '✓';
    mainTitle = "Tout est en ordre";
    mainSub = summary.registeredToday > 0
      ? summary.registeredToday + " visite" + (summary.registeredToday > 1 ? 's' : '') + " déjà enregistrée" + (summary.registeredToday > 1 ? 's' : '') + " aujourd'hui"
      : "Aucune visite planifiée pour aujourd'hui.";
  }

  if (summary.late.length > 0 && summary.today.length > 0) {
    sections.push({
      title: 'En retard',
      items: summary.late.slice(0, 5).map(({ph, daysLate}) => ({
        ph,
        icon: '⚠',
        label: titleCase(ph.name),
        sub: 'Retard de ' + daysLate + ' jour' + (daysLate > 1 ? 's' : ''),
        action: 'Replanifier',
        onclick: "showPharmaDetail('" + ph.id + "')"
      }))
    });
  }

  // Construire HTML modale
  const sectionsHtml = sections.map(sec => `
    <div style="border-top:1px solid var(--border);padding:14px 20px">
      <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:10px">${sec.title}</div>
      ${sec.items.map(it => `
        <div style="display:flex;align-items:center;gap:12px;padding:8px 0">
          <span style="width:8px;height:8px;border-radius:50%;background:${it.ph.color};flex-shrink:0"></span>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:700;color:var(--text);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${it.label}</div>
            <div style="font-size:11px;color:var(--text3);font-weight:500">${it.sub}</div>
          </div>
          <button onclick="closeAccessibleModal(document.getElementById('briefing-modal'));${it.onclick}"
            class="pill pill-clickable" style="font-size:11px">${it.action} →</button>
        </div>
      `).join('')}
    </div>
  `).join('');

  const modal = document.createElement('div');
  modal.id = 'briefing-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:560px">
      <div class="modal-header" style="padding:20px 24px;border-bottom:1px solid var(--border);background:linear-gradient(135deg,var(--opso-green-pale2),transparent)">
        <div style="display:flex;align-items:flex-start;gap:14px;flex:1">
          <div style="font-size:32px;line-height:1">${mainEmoji}</div>
          <div style="flex:1">
            <div style="font-family:'Comfortaa',sans-serif;font-size:18px;color:var(--opso-text);letter-spacing:-.4px">${mainTitle}</div>
            <div style="font-size:12px;color:var(--text2);margin-top:3px;font-weight:500">${mainSub}</div>
          </div>
        </div>
        <button class="modal-close" onclick="closeAccessibleModal(document.getElementById('briefing-modal'))" aria-label="Fermer">✕</button>
      </div>
      ${sectionsHtml}
      <div style="padding:14px 20px;background:var(--opso-gray-pale);border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
        <span style="font-size:11px;color:var(--text3);font-style:italic">Le réflexe santé · Essentiels Pharma</span>
        <button onclick="closeAccessibleModal(document.getElementById('briefing-modal'))" class="btn-opso" style="padding:7px 18px;font-size:12px">C'est parti</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });

  if (typeof trackEvent === 'function') trackEvent('morning_briefing_shown', {
    today: summary.today.length,
    late: summary.late.length
  });
}

function exportEventsLog() {
  const events = loadEvents();
  if (!events.length) {
    if (typeof showToast === 'function') showToast('Aucune activité à exporter', 'info');
    return;
  }
  const json = JSON.stringify(events, null, 2);
  const blob = new Blob([json], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'opso-activity-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  if (typeof showToast === 'function') showToast('Journal exporté', 'success');
}

// ── Pipeline prospection (localStorage) ─────────────────────
const PROSPECT_KEY = 'opso_prospect_status';

const PROSPECT_STAGES = [
  { id: 'aucun',      label: 'Non contactée',  color: '#9aa0a3', bg: 'rgba(154,160,163,.1)' },
  { id: 'contact',    label: 'Contactée',       color: '#0284c7', bg: 'rgba(2,132,199,.12)' },
  { id: 'rdv',        label: 'RDV pris',        color: '#7c3aed', bg: 'rgba(124,58,237,.12)' },
  { id: 'nego',       label: 'En négociation',  color: '#b8730c', bg: 'rgba(184,115,12,.12)' },
  { id: 'adherent',   label: 'Adhérent Essentiels Pharma',   color: '#2E7D14', bg: 'rgba(87,174,49,.12)' },
  { id: 'refus',      label: 'Refus / Hors cible', color: '#b73838', bg: 'rgba(183,56,56,.1)' },
];

function loadProspectStatus() {
  try { return JSON.parse(localStorage.getItem(PROSPECT_KEY) || '{}'); }
  catch { return {}; }
}

function saveProspectStatus(map) {
  localStorage.setItem(PROSPECT_KEY, JSON.stringify(map));
}

function getProspectStage(pharmacyId) {
  const map = loadProspectStatus();
  const stageId = map[pharmacyId];
  return PROSPECT_STAGES.find(s => s.id === stageId) || PROSPECT_STAGES[0];
}

function setProspectStage(pharmacyId, stageId) {
  const map = loadProspectStatus();
  if (stageId === 'aucun') {
    delete map[pharmacyId];
  } else {
    map[pharmacyId] = stageId;
  }
  saveProspectStatus(map);
}

function setProspectStageFor(pharmacyId, stageId) {
  trackEvent('prospect_stage_changed', { pharmacyId, stageId });
  setProspectStage(pharmacyId, stageId);
  if (typeof showToast === 'function') {
    const stage = PROSPECT_STAGES.find(s => s.id === stageId);
    showToast('Statut : ' + (stage?.label || stageId), 'success');
  }
  if (typeof announce === 'function') announce('Statut prospection mis à jour');
  showPharmaDetail(pharmacyId);
}

function showPharmaDetail(pharmacyId, overridePeriod) {
  trackEvent('pharma_view', { pharmacyId });
  if (overridePeriod !== undefined) pharmaDetailOverridePeriod = overridePeriod;
  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;

  const allPhSales = getSales({ pharmacyId: pharma.id });
  const autoP = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
  const curY = pharmaDetailOverridePeriod?.year  ?? autoP.year;
  const curM = pharmaDetailOverridePeriod?.month ?? autoP.month;
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = curY  ? getSales({ pharmacyId: pharma.id, year: curY, month: curM  }) : [];
  const salesPrev = prevY ? getSales({ pharmacyId: pharma.id, year: prevY, month: prevM }) : [];

  // Available periods for this pharmacy
  const availPeriods = [...new Set(allPhSales.map(s => `${s.year}-${String(s.month).padStart(2,'0')}`))].sort().reverse();

  const caCur    = sumCA(salesCur);
  const caPrev   = sumCA(salesPrev);
  const margeCur = sumMarge(salesCur);
  const mpctCur  = margePct(salesCur);
  const nRefCur  = new Set(salesCur.map(s => s.artCode)).size;
  const sectorCA = sumCA(curY ? getSales({ year: curY, month: curM }) : []);
  const pctOfSector = sectorCA > 0 ? caCur / sectorCA * 100 : 0;

  // ── WML groupement data for this pharmacy ────────
  const wmlVisDet = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const nnWmlDet = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const wmlEntDet = wmlVisDet.find(d => nnWmlDet(d.nom) === nnWmlDet(pharma.name)) || null;

  // ── Infos CLIENTS (potentiel secteur) ─────────
  const clientInfo = typeof CLIENTS !== 'undefined'
    ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === pharma.name.toUpperCase().trim())
    : null;
  const potentielGx = clientInfo?.potentielGx || 0;

  // ── Infos OPSO Adhérent ────────────────────────
  const nnOA = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const opsoAdh = typeof OPSO_ADHERENTS !== 'undefined'
    ? OPSO_ADHERENTS.find(a => nnOA(a.nom) === nnOA(pharma.name))
    : null;

  // ── Palier de progression ─────────────────────
  const PALIERS = [0, 1500, 5000, 10000];
  let palierActuel = 0, palierSuivant = null;
  for (const p of PALIERS) { if (caCur >= p) palierActuel = p; else if (!palierSuivant) palierSuivant = p; }
  const progressPct = palierSuivant
    ? Math.min(100, (caCur - palierActuel) / (palierSuivant - palierActuel) * 100) : 100;

  // ── Moteur de recommandation ──────────────────
  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const baseSales = salesCur.length ? salesCur : allPhSales.slice(0, 300);
  const prodMap = {};
  for (const s of baseSales) {
    const k = nn(s.artDesignation);
    if (!prodMap[k]) prodMap[k] = { designation: s.artDesignation, puNet: s.puNet, qte: 0 };
    prodMap[k].qte += s.qte;
    if (s.puNet > 0) prodMap[k].puNet = s.puNet;
  }

  // SWITCH : produit acheté ailleurs, IP est moins cher
  const switchOpps = [];
  if (typeof BENCHMARK !== 'undefined') {
    for (const [k, prod] of Object.entries(prodMap)) {
      const match = BENCHMARK.find(b => nn(b.designation) === k);
      if (match && match.prix_ip > 0 && prod.puNet > 0 && match.prix_ip < prod.puNet * 0.99) {
        switchOpps.push({
          designation: prod.designation,
          prixActuel: prod.puNet, prixIP: match.prix_ip,
          gainUnit: prod.puNet - match.prix_ip,
          gainMois: (prod.puNet - match.prix_ip) * prod.qte,
          qte: prod.qte, cat: match.categorie,
        });
      }
    }
    switchOpps.sort((a, b) => b.gainMois - a.gainMois);
  }

  // AJOUT : top rotations absentes de leurs commandes IP
  const ourNorms = new Set(Object.keys(prodMap));
  const addOpps = typeof BENCHMARK !== 'undefined'
    ? BENCHMARK
        .filter(b => b.rot_pharma_jan26 > 2 && b.prix_ip > 0 && !ourNorms.has(nn(b.designation)))
        .map(b => ({ ...b, caEstime: b.rot_pharma_jan26 * b.prix_ip }))
        .sort((a, b) => b.caEstime - a.caEstime)
        .slice(0, 8)
    : [];

  const totalGainSwitch = switchOpps.reduce((s, o) => s + o.gainMois, 0);
  const totalGainAjout  = addOpps.reduce((s, o) => s + o.caEstime, 0);
  const totalPotentiel  = totalGainSwitch + totalGainAjout * 0.15;

  const curLabel  = curY  ? `${monthName(curM)} ${curY}`   : '—';
  const prevLabel = prevY ? `${monthName(prevM)} ${prevY}` : '—';
  const objTarget = loadObjectives()[`${pharma.id}_${curY}_${curM}`] || 0;
  const pharmaByMonth = caByMonth(allPhSales);
  const imports = state.imports.filter(i => i.pharmacyId === pharma.id).sort((a,b) => new Date(b.importedAt) - new Date(a.importedAt));

  // ── YTD pharmacie ──────────────────────────────
  const pharmaYTD = curY ? allPhSales.filter(s => s.year === curY && s.month <= curM).reduce((a,s) => a + s.mntNetHt, 0) : 0;
  const pharmaYTDprev = curY ? allPhSales.filter(s => s.year === curY - 1 && s.month <= curM).reduce((a,s) => a + s.mntNetHt, 0) : 0;

  // ── HTML recommandations switch ───────────────
  const switchHtml = switchOpps.slice(0, 6).map(o => {
    const cat = CATS[o.cat] || CATS.mi;
    return `<div style="display:flex;align-items:center;gap:14px;padding:13px 20px;border-bottom:1px solid var(--border)">
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${o.designation}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:3px">
          Grossiste actuel : <span style="color:var(--rose);font-weight:700;text-decoration:line-through">${fmt(o.prixActuel)}/u</span>
          → IP : <span style="color:var(--green);font-weight:700">${fmt(o.prixIP)}/u</span>
          <span style="margin-left:8px;padding:1px 6px;border-radius:4px;background:${cat.color}22;color:${cat.color};font-size:10px">${cat.label}</span>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:18px;font-weight:800;color:var(--green)">+${fmt(o.gainMois)}</div>
        <div style="font-size:10px;color:var(--text3)">économie/mois</div>
      </div>
    </div>`;
  }).join('');

  // ── HTML recommandations ajout ────────────────
  const addHtml = addOpps.map(b => {
    const cat = CATS[effectiveCatBench(b)] || CATS.mi;
    return `<div style="display:flex;align-items:center;gap:14px;padding:13px 20px;border-bottom:1px solid var(--border)">
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${b.designation}${b.is_froid?' ❄️':''}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:3px">
          <span style="color:var(--amber);font-weight:600">${b.rot_pharma_jan26.toFixed(1)} boîtes/pharma/mois</span>
          · Prix IP <span style="font-weight:600">${fmt(b.prix_ip)}</span>
          <span style="margin-left:8px;padding:1px 6px;border-radius:4px;background:${cat.color}22;color:${cat.color};font-size:10px">${cat.label}</span>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0">
        <div style="font-size:18px;font-weight:800;color:var(--green)">+${fmt(b.caEstime)}</div>
        <div style="font-size:10px;color:var(--text3)">CA potentiel/mois</div>
      </div>
    </div>`;
  }).join('');

  document.getElementById('pharma-content').innerHTML = `
    <div class="fade-up">

      <!-- Header -->
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:20px;flex-wrap:wrap">
        <button class="btn btn-ghost" onclick="pharmaDetailOverridePeriod=null;renderPharmacies()">← Retour</button>
        <svg viewBox="0 0 64 64" class="brand-pin" aria-hidden="true">
          <path d="M32 4 C18 4 8 14 8 28 c0 12 8 20 16 24 l4 8 4-8 c2-1 4-2 6-4 c10-4 18-12 18-24 C56 14 46 4 32 4z" fill="${pharma.color || '#2F7D1A'}"/>
          <rect x="20" y="22" width="24" height="8" fill="#fff" rx="1"/>
          <rect x="28" y="14" width="8" height="24" fill="#fff" rx="1"/>
        </svg>
        <span class="section-title" style="margin:0;flex:1">${titleCase(pharma.name)}</span>
        ${clientInfo?.ville ? `<span style="font-size:12px;color:var(--text3)">${clientInfo.cp} ${clientInfo.ville}</span>` : ''}
        ${availPeriods.length > 1 ? `<select onchange="showPharmaDetail('${pharma.id}',this.value==='auto'?null:{year:+this.value.split('-')[0],month:+this.value.split('-')[1]})"
          style="padding:5px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);cursor:pointer">
          ${availPeriods.map(p => {
            const [y, m] = p.split('-');
            const sel = +y === curY && +m === curM;
            return `<option value="${p}" ${sel ? 'selected' : ''}>${monthName(+m)} ${y}</option>`;
          }).join('')}
        </select>` : `<span style="font-size:12px;color:var(--text3)">${monthName(curM)} ${curY}</span>`}
        <button class="btn btn-ghost" onclick="showFicheVisite('${pharma.id}')" style="font-size:12px;font-weight:700" title="Ouvrir la fiche de visite" data-tooltip="Ouvrir la fiche de visite">📋 Fiche visite</button>
        <button class="btn-opso" onclick="proposerCommande('${pharma.id}')" style="font-size:12px;padding:7px 14px" title="Proposer une commande" data-tooltip="Proposer une commande">🛒 Commander</button>
        <button class="btn btn-ghost" onclick="generateEmailModal('${pharma.id}')" style="font-size:12px" title="Générer un email" data-tooltip="Générer un email pour cette pharmacie">✉ Email</button>
        <div style="display:flex;gap:6px;border-left:1px solid var(--border);padding-left:10px;margin-left:6px">
          <button class="btn btn-ghost" onclick="prodPharmaFilter='${pharma.id}';navigate('produits')" style="font-size:12px" title="Voir les produits" data-tooltip="Voir les produits de cette pharmacie">📊 Produits</button>
          <button class="btn btn-ghost" onclick="exportPharmacyCSV('${pharma.id}')" style="font-size:12px" title="Exporter en CSV" data-tooltip="Exporter les ventes en CSV">⬇ CSV</button>
          <button class="btn btn-ghost" onclick="showNextVisitPicker('${pharma.id}')" style="font-size:12px" title="Planifier prochaine visite" data-tooltip="Planifier la prochaine visite">📅</button>
          <button class="btn btn-ghost" style="color:var(--rose);border-color:rgba(255,77,109,.3)" onclick="deletePharmacy('${pharma.id}')" title="Supprimer la pharmacie" data-tooltip="Supprimer la pharmacie">🗑</button>
        </div>
      </div>

      <!-- Sticky anchor nav -->
      <nav aria-label="Sections fiche pharmacie" style="position:sticky;top:var(--topbar-h,64px);z-index:5;background:var(--bg);padding:8px 0;margin-bottom:16px;border-bottom:1px solid var(--border);overflow-x:auto;-webkit-overflow-scrolling:touch">
        <div style="display:flex;gap:6px;flex-wrap:nowrap;min-width:max-content">
          <a href="#sec-kpi"    style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">📊 KPIs</a>
          <a href="#sec-client" style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">📍 Infos</a>
          <a href="#sec-notes" style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">📝 Notes</a>
          <a href="#sec-visits" style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">🗓 Visites</a>
          <a href="#sec-prospect" style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">🎯 Prospect</a>
          <a href="#sec-ytd"    style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">📈 YTD</a>
          <a href="#sec-wml"    style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">📦 Groupement</a>
          <a href="#sec-top"    style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">🏆 Top</a>
          <a href="#sec-switch" style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">🔄 Opps</a>
          <a href="#sec-hist"   style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;color:var(--text2);background:var(--bg2);border:1px solid var(--border2);text-decoration:none;white-space:nowrap">🗂 Historique</a>
        </div>
      </nav>

      <!-- Row 1 : Hero + KPIs -->
      <div id="sec-kpi" class="kpi-grid fade-up" style="grid-template-columns:2fr 1fr 1fr 1fr 1fr;margin-bottom:20px;scroll-margin-top:80px">
        <div class="kpi-card" style="background:linear-gradient(135deg,#234614 0%,#256614 50%,#2F7D1A 100%);box-shadow:0 8px 32px rgba(87,174,49,.35),0 2px 8px rgba(87,174,49,.20);border:none">
          <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:#fff;margin-bottom:6px">CA Intégral Pharma — ${curLabel}</div>
          <div style="font-size:38px;font-weight:900;letter-spacing:-2px;font-family:'Comfortaa',sans-serif;color:#fff">${fmt(caCur)}</div>
          <div style="margin-top:8px;display:flex;align-items:center;gap:8px">
            ${deltaBadge(caCur, caPrev)}
            <span style="font-size:11px;color:var(--text3)">vs ${prevLabel}</span>
          </div>
          ${totalPotentiel > 0 ? `
          <div style="margin-top:12px;padding:10px 12px;background:rgba(255,176,32,.08);border-radius:8px;border:1px solid rgba(255,176,32,.2)">
            <div style="font-size:10px;color:var(--amber);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Gain potentiel identifié</div>
            <div style="font-size:22px;font-weight:900;color:var(--amber)">+${fmt(totalPotentiel)}<span style="font-size:12px;font-weight:400">/mois</span></div>
          </div>` : ''}
        </div>
        <div class="kpi-card kc-b">
          <div class="kpi-icon">💊</div>
          <div class="kpi-value" style="color:var(--green)">${nRefCur}</div>
          <div class="kpi-label">Références</div>
        </div>
        <div class="kpi-card kc-g">
          <div class="kpi-icon">📈</div>
          <div class="kpi-value" style="color:var(--green)">${fmt(margeCur)}</div>
          <div class="kpi-label">Marge brute</div>
          <div style="margin-top:6px;font-size:11px;color:var(--text3)">${mpctCur.toFixed(1)}%</div>
        </div>
        <div class="kpi-card kc-a">
          <div class="kpi-icon">🏆</div>
          <div class="kpi-value" style="color:var(--amber)">${pctOfSector.toFixed(1)}%</div>
          <div class="kpi-label">Part secteur</div>
          ${potentielGx > 0 ? `<div style="margin-top:6px;font-size:11px;color:var(--text3)">Pot. Gx ${fmt(potentielGx)}</div>` : ''}
        </div>
        <div class="kpi-card kc-g" style="cursor:default" id="obj-kpi-card">
          <div class="kpi-icon">🎯</div>
          <div class="kpi-value" id="obj-kpi-val" style="color:${objTarget>0?(caCur>=objTarget?'var(--green)':(Math.round(caCur/objTarget*100)>=60?'var(--amber)':'var(--rose)')):'var(--text3)'}">${objTarget > 0 ? (caCur >= objTarget ? '✓ ' : '') + fmt(objTarget) : '—'}</div>
          <div class="kpi-label">Objectif ${monthName(curM)}</div>
          ${objTarget > 0 ? (() => {
            const pct = Math.round(caCur / objTarget * 100);
            const col = caCur >= objTarget ? 'var(--green)' : (pct >= 60 ? 'var(--amber)' : 'var(--rose)');
            return `<div style="margin-top:6px;font-size:11px;color:${col};font-weight:600">${caCur >= objTarget ? '✓ Atteint' : pct + '% atteint'}</div>`;
          })() : ''}
          <button onclick="inlineObjEdit('${pharma.id}',${curY},${curM})"
            style="margin-top:8px;padding:4px 12px;border-radius:8px;
            border:1px solid ${objTarget > 0 ? 'var(--border2)' : 'var(--green)'};
            background:${objTarget > 0 ? 'transparent' : 'rgba(0,229,160,.08)'};
            color:${objTarget > 0 ? 'var(--text2)' : 'var(--green)'};
            cursor:pointer;font-size:10px;font-weight:700;transition:all .2s">
            ${objTarget > 0 ? '✏ Modifier' : '+ Définir un objectif'}
          </button>
        </div>
      </div>

      <!-- Info client (CLIENTS data) -->
      ${clientInfo ? `
      <div id="sec-client" class="card fade-up" style="margin-bottom:20px;border-left:3px solid ${pharma.color};scroll-margin-top:80px">
        <div class="card-header" style="padding:12px 16px">
          <div class="card-title" style="font-size:13px">Informations client</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:0;border-top:1px solid var(--border)">
          ${clientInfo.adresse ? `<div style="padding:10px 16px;flex:1;min-width:160px;border-right:1px solid var(--border)"><div style="font-size:10px;color:var(--text3);margin-bottom:3px">Adresse</div><div style="font-size:12px;font-weight:600">${clientInfo.adresse}</div><div style="font-size:11px;color:var(--text3)">${clientInfo.cp||''} ${clientInfo.ville||''}</div></div>` : ''}
          ${clientInfo.tel ? `<div style="padding:10px 16px;flex:1;min-width:120px;border-right:1px solid var(--border)"><div style="font-size:10px;color:var(--text3);margin-bottom:3px">Téléphone</div><a href="tel:${clientInfo.tel}" title="Appeler ${titleCase(pharma.name)}" style="font-size:12px;font-weight:600;color:var(--green);text-decoration:none">${clientInfo.tel}</a></div>` : ''}
          ${clientInfo.email ? `<div style="padding:10px 16px;flex:1;min-width:120px;border-right:1px solid var(--border)"><div style="font-size:10px;color:var(--text3);margin-bottom:3px">Email</div><a href="mailto:${clientInfo.email}" title="Envoyer un email à ${titleCase(pharma.name)}" style="font-size:12px;font-weight:600;color:var(--green);text-decoration:none;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;display:block;max-width:180px">${clientInfo.email}</a></div>` : ''}
          ${clientInfo.ca2023 > 0 ? `<div style="padding:10px 16px;flex:1;min-width:120px;border-right:1px solid var(--border)"><div style="font-size:10px;color:var(--text3);margin-bottom:3px">CA 2023 total</div><div style="font-size:12px;font-weight:600">${fmt(clientInfo.ca2023)}</div></div>` : ''}
          ${clientInfo.gros1 ? `<div style="padding:10px 16px;flex:1;min-width:120px"><div style="font-size:10px;color:var(--text3);margin-bottom:3px">Grossiste</div><div style="font-size:12px;font-weight:600">${clientInfo.gros1}${clientInfo.gros2 ? ' · ' + clientInfo.gros2 : ''}</div></div>` : ''}
        </div>
        ${clientInfo.commentaire && clientInfo.commentaire.trim() ? `
        <div style="padding:10px 16px;border-top:1px solid var(--border);background:rgba(255,176,32,.04)">
          <div style="font-size:10px;color:var(--text3);margin-bottom:4px">Commentaire</div>
          <div style="font-size:12px;color:var(--text2);line-height:1.5">${clientInfo.commentaire}</div>
        </div>` : ''}
      </div>` : ''}

      <!-- Notes generales -->
      ${(() => {
        const note = getPharmaNote(pharma.id);
        const hasNote = !!note;
        return `
        <div id="sec-notes" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
          <div class="card-header" style="padding:16px 20px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between">
            <div>
              <div class="card-title">📝 Notes</div>
              <div class="card-subtitle">${hasNote ? note.length + ' caractères' : 'Personne de contact, particularités, préférences...'}</div>
            </div>
            <span id="note-save-status-${pharma.id}" style="font-size:11px;color:var(--text3);min-height:16px"></span>
          </div>
          <div style="padding:14px 20px">
            <div style="display:flex;justify-content:flex-end;margin-bottom:6px">
              <button onclick="_toggleVoiceForNote('${pharma.id}')"
                id="voice-note-btn-${pharma.id}"
                type="button"
                aria-label="Dictée vocale"
                data-tooltip="Dictée vocale (ajoute au texte)"
                style="padding:5px 10px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:12px;display:inline-flex;align-items:center;gap:5px;transition:all .15s">
                🎙 Dictée
              </button>
            </div>
            <textarea id="pharma-note-${pharma.id}"
              placeholder="Personne de contact, particularités commerciales, préférences d'appel, etc."
              oninput="schedulePharmaNoteSave('${pharma.id}')"
              style="width:100%;min-height:90px;max-height:300px;padding:10px 12px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:13px;font-family:inherit;line-height:1.5;resize:vertical;outline:none"
              aria-label="Notes pour ${pharma.name}"
            >${note.replace(/</g,'&lt;')}</textarea>
          </div>
        </div>`;
      })()}

      <!-- Journal des visites -->
      ${(() => {
        const visits = getVisitsFor(pharma.id);
        const todayISO = new Date().toISOString().slice(0,10);
        return `
        <div id="sec-visits" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
          <div class="card-header" style="padding:16px 20px;border-bottom:1px solid var(--border)">
            <div>
              <div class="card-title">🗓 Journal des visites</div>
              <div class="card-subtitle">${visits.length ? visits.length + ' visite' + (visits.length>1?'s':'') + ' enregistrée' + (visits.length>1?'s':'') : 'Aucune visite enregistrée pour cette pharmacie'}</div>
            </div>
          </div>
          <div style="padding:14px 20px;border-bottom:1px solid var(--border);background:var(--bg)">
            <div style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap">
              <div style="flex:0 0 auto">
                <label for="visit-date-${pharma.id}" style="font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:3px">Date</label>
                <input id="visit-date-${pharma.id}" type="date" value="${todayISO}" max="${todayISO}"
                  style="padding:7px 10px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px">
              </div>
              <div style="flex:1;min-width:200px">
                <label for="visit-note-${pharma.id}" style="font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:3px">Compte-rendu</label>
                <div style="display:flex;gap:6px;align-items:stretch">
                  <input id="visit-note-${pharma.id}" type="text" placeholder="Ex: RDV avec Mme Dupont, négo offre Sanofi, prochain RDV en juin..."
                    style="flex:1;min-width:0;padding:7px 12px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px">
                  <button onclick="_toggleVoiceForVisit('${pharma.id}')"
                    id="voice-visit-btn-${pharma.id}"
                    type="button"
                    aria-label="Dictée vocale"
                    data-tooltip="Dictée vocale (français)"
                    style="padding:7px 10px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:14px;flex-shrink:0;transition:all .15s">
                    🎙
                  </button>
                </div>
              </div>
              <button class="btn-opso" onclick="submitVisit('${pharma.id}')"
                style="padding:8px 16px;font-size:12px;white-space:nowrap">
                + Ajouter
              </button>
            </div>
          </div>
          ${visits.length ? `
            <div>
              ${visits.map(v => `
                <div style="display:flex;align-items:flex-start;gap:12px;padding:11px 20px;border-bottom:1px solid var(--border)">
                  <div style="font-size:11px;font-weight:700;color:var(--opso-green-text);min-width:80px;flex-shrink:0">${new Date(v.date).toLocaleDateString('fr-FR', {day:'2-digit', month:'short', year:'2-digit'})}</div>
                  <div style="flex:1;font-size:12px;color:var(--text2);line-height:1.5">${v.note ? v.note.replace(/</g,'&lt;') : '<span style="color:var(--text3);font-style:italic">(pas de note)</span>'}</div>
                  <button onclick="if(confirm('Supprimer cette visite ?')){deleteVisit('${pharma.id}','${v.id}');showPharmaDetail('${pharma.id}')}"
                    style="padding:3px 8px;border-radius:6px;border:1px solid transparent;background:transparent;color:var(--text3);cursor:pointer;font-size:11px;flex-shrink:0"
                    title="Supprimer">🗑</button>
                </div>
              `).join('')}
            </div>` : ''}
        </div>`;
      })()}

      <!-- Statut prospection -->
      ${(() => {
        const currentStage = getProspectStage(pharma.id);
        return `
        <div id="sec-prospect" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
          <div class="card-header" style="padding:16px 20px;border-bottom:1px solid var(--border)">
            <div>
              <div class="card-title">🎯 Statut prospection</div>
              <div class="card-subtitle">Étape actuelle dans le cycle d'adhésion Essentiels Pharma</div>
            </div>
            <div style="display:inline-block;padding:5px 14px;border-radius:14px;background:${currentStage.bg};color:${currentStage.color};font-size:12px;font-weight:800">${currentStage.label}</div>
          </div>
          <div style="padding:16px 20px">
            <div style="display:flex;gap:6px;flex-wrap:wrap">
              ${PROSPECT_STAGES.map(s => `
                <button onclick="setProspectStageFor('${pharma.id}','${s.id}')"
                  style="padding:7px 14px;border-radius:20px;border:1.5px solid ${currentStage.id===s.id?s.color:'var(--border2)'};
                  background:${currentStage.id===s.id?s.bg:'transparent'};
                  color:${currentStage.id===s.id?s.color:'var(--text2)'};
                  font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;transition:all .15s">
                  ${s.label}
                </button>
              `).join('')}
            </div>
          </div>
        </div>`;
      })()}

      <!-- Badge OPSO adhérent -->
      ${opsoAdh ? `
      <div style="display:flex;align-items:center;gap:8px;padding:10px 16px;background:rgba(0,229,160,.06);border-radius:10px;border:1px solid rgba(0,229,160,.2);margin-bottom:16px;flex-wrap:wrap" class="fade-up">
        <span style="font-size:13px">🏥</span>
        <span style="font-size:12px;font-weight:700;color:var(--mint)">Adhérent Essentiels Pharma</span>
        <span style="font-size:11px;color:var(--text3)">·</span>
        <span style="font-size:11px;color:var(--text3)">CIP ${opsoAdh.cip}</span>
        <span style="font-size:11px;color:var(--text3)">·</span>
        <span style="font-size:11px;color:var(--text3)">UGA <strong style="color:var(--text2)">${opsoAdh.uga}</strong></span>
        <span style="font-size:11px;color:var(--text3)">·</span>
        <span style="font-size:11px;padding:2px 8px;border-radius:6px;background:${opsoAdh.peri==='BP'?'rgba(0,87,255,.12)':'rgba(255,176,32,.12)'};color:${opsoAdh.peri==='BP'?'var(--blue)':'var(--amber)'};font-weight:700">${opsoAdh.peri}</span>
        <span style="font-size:11px;color:var(--text3)">·</span>
        <span style="font-size:11px;color:var(--text3)">${opsoAdh.cp} ${opsoAdh.ville}</span>
      </div>` : ''}

      <!-- WML Achats IP (si pharmacie Essentiels Pharma avec données WML) -->
      ${(() => {
        const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
        const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
        const wmlEntry = wmlVis.find(d => nn(d.nom) === nn(pharma.name));
        if (!wmlEntry) return '';
        const tx = wmlEntry.ca > 0 ? (wmlEntry.mg / wmlEntry.ca * 100) : 0;
        const MONTHS = ['Jan', 'Fév', 'Mar', 'Avr'];
        const maxM = Math.max(...wmlEntry.ca_m.map(v => v || 0), 1);
        const moisBars = wmlEntry.ca_m.map((v, i) => {
          const h = v > 0 ? Math.max(6, (v / maxM) * 52) : 4;
          return `<div style="display:flex;flex-direction:column;align-items:center;gap:3px;flex:1">
            <div style="font-size:10px;font-weight:700;color:${v>0?'var(--green)':'var(--text4)'}">${v > 0 ? fmt(v) : '—'}</div>
            <div style="width:100%;background:var(--bg3);border-radius:4px;height:52px;display:flex;align-items:flex-end;overflow:hidden;padding:0 4px">
              <div style="width:100%;background:${v>0?'var(--green)':'var(--bg3)'};height:${h}px;border-radius:3px;transition:height .3s"></div>
            </div>
            <div style="font-size:10px;color:var(--text3)">${MONTHS[i]}</div>
          </div>`;
        }).join('');
        const topProds = (wmlEntry.pr || []).slice(0, 6).map(([nom, ca, mg, qt, ean], i) => {
          const txProd = ca > 0 ? (mg / ca * 100) : 0;
          return `<div style="display:flex;align-items:center;gap:10px;padding:8px 20px;border-bottom:1px solid var(--border)">
            <div style="font-size:11px;font-weight:800;color:var(--text3);width:18px;flex-shrink:0;text-align:right">${i+1}</div>
            <div style="flex:1;min-width:0;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${nom}</div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:700;color:var(--green)">${fmt(ca)}</div>
              <div style="font-size:10px;color:var(--text3)">${txProd.toFixed(1)}% · ${Math.round(qt)} u</div>
            </div>
          </div>`;
        }).join('');
        return `<div id="sec-wml" class="card fade-up" style="margin-bottom:20px;border-left:3px solid var(--green);scroll-margin-top:80px">
          <div class="card-header">
            <div>
              <div class="card-title">📦 Achats via le groupement — ${wmlAnnee()}</div>
              <div class="card-subtitle">${wmlPeriod()} · ${(wmlEntry.pr || []).length} références · TIRCODE ${wmlEntry.tc}</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:22px;font-weight:900;color:var(--green)">${fmt(wmlEntry.ca)}</div>
              <div style="font-size:10px;color:var(--text3)">CA achat HT total</div>
            </div>
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1px solid var(--border)">
            <div style="padding:14px 20px;border-right:1px solid var(--border);text-align:center">
              <div style="font-size:20px;font-weight:900;color:var(--green)">${fmt(wmlEntry.mg)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">Marge brute</div>
            </div>
            <div style="padding:14px 20px;border-right:1px solid var(--border);text-align:center">
              <div style="font-size:20px;font-weight:900;color:var(--amber)">${tx.toFixed(1)}%</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">Taux marge</div>
            </div>
            <div style="padding:14px 20px;text-align:center">
              <div style="font-size:20px;font-weight:900;color:var(--text)">${fmtNum(Math.round(wmlEntry.qt))}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">Unités</div>
            </div>
          </div>
          <div style="padding:16px 20px;border-top:1px solid var(--border)">
            <div style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--text3);margin-bottom:12px">CA mensuel ${wmlPeriod()}</div>
            <div style="display:flex;gap:8px">${moisBars}</div>
          </div>
          ${topProds ? `<div style="border-top:1px solid var(--border)">
            <div style="padding:8px 20px 2px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--text3)">Top produits achetés</div>
            ${topProds}
          </div>` : ''}
        </div>`;
      })()}

      <!-- WML produits non commandés en direct -->
      ${(() => {
        const wmlVis2 = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
        const nnD = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
        const wmlE = wmlVis2.find(d => nnD(d.nom) === nnD(pharma.name));
        if (!wmlE || !allPhSales.length) return '';
        const directNames = new Set(allPhSales.map(s => nnD(s.artDesignation)));
        const missed = (wmlE.pr||[]).filter(([nom]) => nom && !directNames.has(nnD(nom)));
        if (!missed.length) return '';
        const missedHtml = missed.slice(0, 8).map(([nom, ca, mg, qt]) => {
          const txP = ca > 0 ? (mg/ca*100) : 0;
          return `<div style="display:flex;align-items:center;gap:10px;padding:8px 20px;border-bottom:1px solid var(--border)">
            <div style="font-size:14px;color:var(--amber)">→</div>
            <div style="flex:1;min-width:0;font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${nom}</div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:700;color:var(--green)">${fmt(ca)}</div>
              <div style="font-size:10px;color:var(--text3)">${txP.toFixed(1)}% · ${Math.round(qt)} u</div>
            </div>
          </div>`;
        }).join('');
        const totCA = missed.reduce((s,[,ca])=>s+ca,0);
        return `<div class="card fade-up" style="margin-bottom:20px;border-left:3px solid var(--amber)">
          <div class="card-header">
            <div>
              <div class="card-title">📦 Achats groupement à convertir en direct</div>
              <div class="card-subtitle">${missed.length} produit${missed.length>1?'s':''} achetés via le groupement sans commande directe à IP</div>
            </div>
            <div style="text-align:right">
              <div style="font-size:20px;font-weight:900;color:var(--amber)">${fmt(totCA)}</div>
              <div style="font-size:11px;color:var(--text3)">CA potentiel à récupérer</div>
            </div>
          </div>
          ${missedHtml}
          ${missed.length > 8 ? `<div style="padding:10px 20px;font-size:12px;color:var(--text3)">+${missed.length-8} autres produits</div>` : ''}
        </div>`;
      })()}

      <!-- Top produits du mois -->
      ${salesCur.length ? (() => {
        const byProd = {};
        for (const s of salesCur) {
          const k = (s.artDesignation || '').trim().toUpperCase();
          if (!k) continue;
          if (!byProd[k]) byProd[k] = { label: s.artDesignation, ca: 0, qte: 0, cat: classifyProduct(s) };
          byProd[k].ca  += s.mntNetHt;
          byProd[k].qte += s.qte;
        }
        const top = Object.values(byProd).sort((a,b) => b.ca - a.ca).slice(0, 10);
        const maxCa = top[0]?.ca || 1;
        const rows = top.map((p, i) => {
          const cat = CATS[p.cat] || CATS.mi;
          const pct = (p.ca / caCur * 100).toFixed(1);
          const escapedLabel = (p.label||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
          return `<div onclick="showProductBreakdown('${escapedLabel}')" style="display:flex;align-items:center;gap:10px;padding:8px 20px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .1s" onmouseover="this.style.background='var(--bg2)'" onmouseout="this.style.background=''">
            <div style="font-size:11px;font-weight:800;color:var(--text3);width:18px;flex-shrink:0;text-align:right">${i+1}</div>
            <div style="flex:1;min-width:0">
              <div style="font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</div>
              <div style="margin-top:3px;height:3px;border-radius:2px;background:var(--border)">
                <div style="height:100%;border-radius:2px;background:${cat.color};width:${(p.ca/maxCa*100).toFixed(0)}%;transition:width .4s"></div>
              </div>
            </div>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:700;color:var(--text)">${fmt(p.ca)}</div>
              <div style="font-size:10px;color:var(--text3)">${pct}% · ${p.qte.toFixed(0)} u</div>
            </div>
            <span style="font-size:10px;padding:1px 6px;border-radius:6px;background:${cat.color}18;color:${cat.color};font-weight:600;flex-shrink:0">${cat.icon}</span>
          </div>`;
        }).join('');
        return `<div id="sec-top" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
          <div class="card-header">
            <div>
              <div class="card-title">Top produits — ${curLabel}</div>
              <div class="card-subtitle">${Object.keys(byProd).length} références · classées par CA</div>
            </div>
            <span style="font-size:12px;color:var(--text3)">${top.length} / ${Object.keys(byProd).length}</span>
          </div>
          ${rows}
        </div>`;
      })() : ''}

      <!-- Tendance produits M vs M-1 -->
      ${salesCur.length && salesPrev.length ? (() => {
        const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g,' ');
        const mapProd = (sales) => {
          const m = {};
          for (const s of sales) {
            const k = nn(s.artDesignation);
            if (!k) continue;
            if (!m[k]) m[k] = { label: s.artDesignation, ca: 0, cat: classifyProduct(s) };
            m[k].ca += s.mntNetHt;
          }
          return m;
        };
        const mapCur  = mapProd(salesCur);
        const mapPrev = mapProd(salesPrev);
        const diffs = Object.keys({ ...mapCur, ...mapPrev }).map(k => ({
          label: mapCur[k]?.label || mapPrev[k]?.label,
          cat:   mapCur[k]?.cat  || mapPrev[k]?.cat || 'mi',
          cur:   mapCur[k]?.ca  || 0,
          prev:  mapPrev[k]?.ca || 0,
          delta: (mapCur[k]?.ca || 0) - (mapPrev[k]?.ca || 0),
        })).filter(d => d.cur > 0 || d.prev > 0);
        const gainers  = diffs.filter(d => d.delta > 0  && d.prev > 0).sort((a,b) => b.delta - a.delta).slice(0,4);
        const losers   = diffs.filter(d => d.delta < 0  && d.prev > 0).sort((a,b) => a.delta - b.delta).slice(0,4);
        const newProds = diffs.filter(d => d.prev === 0 && d.cur > 0).sort((a,b) => b.cur - a.cur).slice(0,3);
        if (!gainers.length && !losers.length) return '';
        const row = (d, color, arrow) => {
          const cat = CATS[d.cat] || CATS.mi;
          const pct = d.prev > 0 ? ((d.delta / d.prev) * 100).toFixed(0) : '';
          return `<div style="display:flex;align-items:center;gap:10px;padding:7px 20px;border-bottom:1px solid var(--border)">
            <span style="font-size:14px">${arrow}</span>
            <div style="flex:1;min-width:0;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${d.label}</div>
            <span style="font-size:10px;padding:1px 5px;border-radius:4px;background:${cat.color}18;color:${cat.color};font-weight:600;flex-shrink:0">${cat.icon}</span>
            <div style="text-align:right;flex-shrink:0">
              <div style="font-size:12px;font-weight:700;color:${color}">${d.delta > 0 ? '+' : ''}${fmt(d.delta)}</div>
              ${pct ? `<div style="font-size:10px;color:${color}">${d.delta > 0 ? '+' : ''}${pct}%</div>` : ''}
            </div>
          </div>`;
        };
        return `<div class="card fade-up" style="margin-bottom:20px">
          <div class="card-header">
            <div class="card-title">Tendance produits ${prevLabel} → ${curLabel}</div>
          </div>
          ${gainers.length ? `<div style="padding:6px 20px 2px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--green)">En hausse</div>${gainers.map(d => row(d,'var(--green)','↑')).join('')}` : ''}
          ${losers.length  ? `<div style="padding:6px 20px 2px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--rose)">En baisse</div>${losers.map(d => row(d,'var(--rose)','↓')).join('')}` : ''}
          ${newProds.length ? `<div style="padding:6px 20px 2px;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.5px;color:var(--amber)">Nouveaux ce mois</div>${newProds.map(d => row(d,'var(--amber)','★')).join('')}` : ''}
        </div>`;
      })() : ''}

      <!-- Palier progression -->
      <div class="card fade-up" style="margin-bottom:20px">
        <div style="padding:16px 20px">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px">
            <div style="font-size:13px;font-weight:700">Progression CA mensuel</div>
            <div style="font-size:12px;color:${palierSuivant ? 'var(--green)' : 'var(--green)'}">
              ${palierSuivant ? `Il manque <strong>${fmt(palierSuivant - caCur)}</strong> pour le palier suivant` : '🎯 Palier maximum atteint'}
            </div>
          </div>
          <div style="position:relative;height:10px;border-radius:5px;background:var(--bg3);margin-bottom:14px">
            <div style="position:absolute;inset:0;border-radius:5px;background:linear-gradient(90deg,var(--green),var(--green));width:${progressPct}%;transition:width .6s"></div>
          </div>
          <div style="display:flex;justify-content:space-between">
            ${PALIERS.map(p => `<div style="text-align:center">
              <div style="font-size:10px;font-weight:700;color:${caCur >= p ? 'var(--green)' : 'var(--text3)'}">${p === 0 ? 'Départ' : fmt(p)}</div>
              <div style="width:8px;height:8px;border-radius:50%;background:${caCur >= p ? 'var(--green)' : 'var(--border2)'};margin:4px auto 0"></div>
            </div>`).join('')}
          </div>
        </div>
      </div>

      <!-- Switch opportunities -->
      ${switchOpps.length ? `
      <div id="sec-switch" class="card fade-up" style="margin-bottom:20px;border-left:3px solid var(--green);scroll-margin-top:80px">
        <div class="card-header">
          <div>
            <div class="card-title">🔄 Opportunités Switch</div>
            <div class="card-subtitle">Ces produits sont commandés ailleurs — IP est moins cher</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:22px;font-weight:900;color:var(--green)">+${fmt(totalGainSwitch)}</div>
            <div style="font-size:11px;color:var(--text3)">économie immédiate/mois</div>
          </div>
        </div>
        ${switchHtml}
        ${switchOpps.length > 6 ? `<div style="padding:10px 20px;font-size:12px;color:var(--text3)">+${switchOpps.length - 6} autres opportunités switch</div>` : ''}
      </div>` : ''}

      <!-- Ajout opportunities -->
      ${addOpps.length ? `
      <div class="card fade-up" style="margin-bottom:20px;border-left:3px solid var(--green)">
        <div class="card-header">
          <div>
            <div class="card-title">➕ Opportunités Ajout</div>
            <div class="card-subtitle">Top rotations nationales absentes de vos commandes IP</div>
          </div>
          <div style="text-align:right">
            <div style="font-size:22px;font-weight:900;color:var(--green)">+${fmt(totalGainAjout)}</div>
            <div style="font-size:11px;color:var(--text3)">CA potentiel/mois</div>
          </div>
        </div>
        ${addHtml}
      </div>` : ''}

      <!-- WML groupement card -->
      ${wmlEntDet ? (() => {
        const nnWml2 = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
        const directNames2 = new Set(allPhSales.map(s => nnWml2(s.artDesignation)));
        const missedWml = (wmlEntDet.pr||[]).filter(([nom]) => nom && !directNames2.has(nnWml2(nom)));
        const missedCaWml = missedWml.reduce((s,[,ca])=>s+(ca||0),0);
        const wmlAvgMo = wmlEntDet.ca / wmlNMonths();
        const convPct = wmlAvgMo > 0 ? Math.min(999, Math.round(caCur / wmlAvgMo * 100)) : null;
        const months = ['Jan','Fév','Mar','Avr'];
        const caM = wmlEntDet.ca_m || [];
        return `<div class="card fade-up" style="margin-bottom:20px;border-left:3px solid #2F7D1A">
          <div class="card-header">
            <div>
              <div class="card-title">📦 Groupement Essentiels Pharma — ${wmlPeriod()}</div>
              <div class="card-subtitle">Achats totaux via le groupement · taux de conversion en commande directe IP</div>
            </div>
            ${convPct !== null ? `<div style="text-align:right">
              <div style="font-size:22px;font-weight:900;color:${convPct>=80?'var(--opso-green)':convPct>=40?'var(--amber)':'var(--rose)'}">${convPct}%</div>
              <div style="font-size:11px;color:var(--text3)">taux conversion direct</div>
            </div>` : ''}
          </div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;border-top:1px solid var(--border1)">
            <div style="padding:14px 20px;text-align:center;border-right:1px solid var(--border1)">
              <div style="font-size:22px;font-weight:900;color:var(--opso-green)">${fmt(wmlEntDet.ca)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:4px">CA groupement 4 mois</div>
            </div>
            <div style="padding:14px 20px;text-align:center;border-right:1px solid var(--border1)">
              <div style="font-size:22px;font-weight:900;color:var(--text1)">${fmt(wmlAvgMo)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:4px">CA moyen / mois</div>
            </div>
            <div style="padding:14px 20px;text-align:center">
              <div style="font-size:22px;font-weight:900;color:var(--amber)">${fmt(wmlEntDet.mg)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:4px">Marge brute</div>
            </div>
          </div>
          ${caM.length ? `<div style="display:flex;gap:6px;padding:12px 20px;border-top:1px solid var(--border1)">
            ${months.map((mo,i) => {
              const v = caM[i] || 0;
              const maxV = Math.max(...caM, 1);
              const h = Math.round(v / maxV * 40);
              return `<div style="flex:1;text-align:center">
                <div style="font-size:10px;font-weight:700;color:${v>0?'var(--opso-green)':'var(--text3)'};margin-bottom:3px">${v>0?fmt(v):'—'}</div>
                <div style="height:${Math.max(h,2)}px;border-radius:3px;background:${v>0?'var(--opso-green)':'var(--bg3)'};margin:0 4px"></div>
                <div style="font-size:9px;color:var(--text3);margin-top:3px">${mo}</div>
              </div>`;
            }).join('')}
          </div>` : ''}
          ${(wmlEntDet.pr||[]).length > 0 ? `<div style="border-top:1px solid var(--border1)">
            <div style="padding:8px 20px 4px;font-size:10px;font-weight:700;color:var(--opso-green);text-transform:uppercase;letter-spacing:.4px">Top produits groupement</div>
            ${(wmlEntDet.pr||[]).slice(0,3).map(([nom,ca,,qt],i) => `
              <div style="display:flex;align-items:center;gap:10px;padding:7px 20px;border-bottom:1px solid var(--border1)">
                <div style="flex:1;min-width:0;font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i+1}. ${nom}</div>
                <div style="font-size:12px;font-weight:700;color:var(--opso-green);flex-shrink:0">${fmt(ca)}</div>
                <div style="font-size:10px;color:var(--text3);flex-shrink:0">${Math.round(qt||0)} u</div>
              </div>`).join('')}
          </div>` : ''}
          ${missedWml.length > 0 ? `<div style="margin:0 16px 14px;padding:10px 12px;background:rgba(255,176,32,.07);border-radius:8px;border-left:3px solid var(--amber)">
            <div style="font-size:10px;font-weight:800;color:var(--amber);text-transform:uppercase;letter-spacing:.3px;margin-bottom:6px">
              À proposer en direct — ${missedWml.length} produit${missedWml.length>1?'s':''} · ${fmt(missedCaWml)} CA groupement
            </div>
            ${missedWml.slice(0,4).map(([nom,ca,,qt]) => `
              <div style="display:flex;justify-content:space-between;padding:3px 0;border-bottom:1px solid rgba(255,176,32,.2);font-size:11px">
                <span style="font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">→ ${nom}</span>
                <span style="font-weight:700;color:var(--amber);margin-left:8px;white-space:nowrap;flex-shrink:0">${fmt(ca)} · ${Math.round(qt||0)} u</span>
              </div>`).join('')}
            ${missedWml.length > 4 ? `<div style="font-size:10px;color:var(--amber);margin-top:4px">+${missedWml.length-4} autres</div>` : ''}
          </div>` : ''}
        </div>`;
      })() : ''}

      <!-- YTD pharmacie -->
      ${pharmaYTD > 0 ? `
      <div id="sec-ytd" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
        <div class="card-header">
          <div>
            <div class="card-title">Cumul Jan–${monthName(curM)} ${curY}</div>
            <div class="card-subtitle">${pharmaYTDprev > 0 ? `vs même période ${curY-1}` : 'Année en cours'}</div>
          </div>
          ${pharmaYTDprev > 0 ? deltaBadge(pharmaYTD, pharmaYTDprev) : ''}
        </div>
        <div style="display:grid;grid-template-columns:${pharmaYTDprev > 0 ? '1fr 1fr 1fr' : '1fr 1fr'};gap:0;border-top:1px solid var(--border)">
          <div style="padding:16px 20px;text-align:center;${pharmaYTDprev > 0 ? 'border-right:1px solid var(--border);' : ''}">
            <div style="font-family:'Comfortaa',sans-serif;font-size:28px;font-weight:400;color:var(--green);letter-spacing:-1px">${fmt(pharmaYTD)}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:4px">CA Jan–${monthName(curM)} ${curY}</div>
          </div>
          ${pharmaYTDprev > 0 ? `
          <div style="padding:16px 20px;text-align:center;border-right:1px solid var(--border)">
            <div style="font-size:24px;font-weight:900;color:var(--text2);letter-spacing:-1px">${fmt(pharmaYTDprev)}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:4px">CA Jan–${monthName(curM)} ${curY-1}</div>
          </div>
          <div style="padding:16px 20px;text-align:center">
            <div style="font-size:24px;font-weight:900;color:${pharmaYTD>=pharmaYTDprev?'var(--green)':'var(--rose)'};letter-spacing:-1px">
              ${((pharmaYTD-pharmaYTDprev)/pharmaYTDprev*100).toFixed(1)}%
            </div>
            <div style="font-size:11px;color:var(--text3);margin-top:4px">Évolution YoY</div>
          </div>` : `
          <div style="padding:16px 20px;text-align:center">
            <div style="font-size:24px;font-weight:900;color:var(--text2);letter-spacing:-1px">${curM > 1 ? fmt(pharmaYTD / curM) : '—'}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:4px">CA moyen / mois</div>
          </div>`}
        </div>
      </div>` : ''}

      <!-- Alertes prix parapharmacie dans la fiche pharmacie -->
      ${(() => {
        if (typeof OFFILOG === 'undefined' || !salesCur.length) return '';
        const nnk = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
        const byProdOff = {};
        for (const s of salesCur) {
          const k = nnk(s.artDesignation);
          if (k) byProdOff[k] = s.artDesignation;
        }
        const veilleRows = [];
        for (const [k, label] of Object.entries(byProdOff)) {
          const op = OFFILOG.find(p => nnk(p.produit) === k);
          if (!op) continue;
          // Pharmazon lookup par EAN si dispo dans OFFILOG produit
          let phzPrix = null;
          if (op.ean && typeof PHARMAZON_DATA !== 'undefined' && PHARMAZON_DATA[String(op.ean)]) {
            phzPrix = PHARMAZON_DATA[String(op.ean)].prix;
          }
          const concMap = [
            op.prix_drakkars  > 0 ? [op.prix_drakkars,  'Drakkars',  '#6366f1'] : null,
            op.prix_cap3000   > 0 ? [op.prix_cap3000,   'Cap3000',   '#ea580c'] : null,
            op.prix_leclerc   > 0 ? [op.prix_leclerc,   'Leclerc',   '#0072e6'] : null,
            op.prix_pharmacie > 0 ? [op.prix_pharmacie, 'Apothical', '#00E5A0'] : null,
            op.prix_maxi      > 0 ? [op.prix_maxi,      'Maxipara',  '#FFB020'] : null,
            phzPrix           > 0 ? [phzPrix,           'Pharmazon', '#7c3aed'] : null,
          ].filter(Boolean);
          if (!concMap.length) continue;
          const sorted = concMap.slice().sort((a, b) => a[0] - b[0]);
          veilleRows.push({ label, sorted, prixAchat: op.prix_offilog || op.prix_live });
        }
        const top = veilleRows.slice(0, 6);
        if (!top.length) return '';
        const rows = top.map(a => `
          <div style="padding:9px 20px;border-bottom:1px solid var(--border)">
            <div style="font-size:12px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;margin-bottom:4px">${a.label}${a.prixAchat ? `<span style="font-size:10px;color:var(--text3);font-weight:400;margin-left:8px">achat IP ${fmtP(a.prixAchat)}</span>` : ''}</div>
            <div style="display:flex;gap:5px;flex-wrap:wrap">
              ${a.sorted.map(([prix, src, col]) => `<span style="font-size:10px;padding:2px 8px;border-radius:8px;background:${col}18;color:${col};font-weight:600">${src} ${fmtP(prix)}</span>`).join('')}
            </div>
          </div>`).join('');
        return `<div class="card fade-up" style="margin-bottom:20px">
          <div class="card-header">
            <div>
              <div class="card-title">Prix parapharmacie concurrents</div>
              <div class="card-subtitle">Prix de vente constatés — ${veilleRows.length} référence${veilleRows.length > 1 ? 's' : ''} avec données</div>
            </div>
            <button onclick="navigate('catalogue')" style="font-size:11px;padding:5px 12px;border-radius:8px;border:1px solid var(--border2);background:transparent;color:var(--text2);cursor:pointer;font-weight:600">Catalogue →</button>
          </div>
          ${rows}
          ${veilleRows.length > 6 ? `<div style="padding:10px 20px;font-size:11px;color:var(--text3)">+${veilleRows.length - 6} autres — voir l'onglet Offilog</div>` : ''}
        </div>`;
      })()}

      <!-- Évolution mensuelle -->
      ${pharmaByMonth.length > 1 ? `
      <div class="card fade-up" style="margin-bottom:20px">
        <div class="card-header">
          <div class="card-title">Évolution CA mensuelle</div>
          <div class="card-subtitle">${pharmaByMonth.length} période(s) importées</div>
        </div>
        <div class="card-body"><div class="chart-wrap"><canvas id="chart-pharma-month"></canvas></div></div>
      </div>` : ''}

      <!-- Historique complet produits -->
      ${allPhSales.length > 0 ? (() => {
        const histMap = {};
        for (const s of allPhSales) {
          const k = (s.artDesignation || '').trim().toUpperCase();
          if (!k) continue;
          const period = `${s.year}-${String(s.month).padStart(2,'0')}`;
          if (!histMap[k]) histMap[k] = { label: s.artDesignation, ca: 0, qte: 0, cat: classifyProduct(s), periods: new Set() };
          histMap[k].ca  += s.mntNetHt;
          histMap[k].qte += s.qte;
          histMap[k].periods.add(period);
        }
        const histList = Object.values(histMap)
          .map(p => ({ ...p, periodCount: p.periods.size }))
          .sort((a, b) => b.ca - a.ca)
          .slice(0, 200);
        const histRows = histList.map((p, i) => {
          const cat = CATS[p.cat] || CATS.mi;
          return `<tr>
            <td style="font-size:11px;color:var(--text3);text-align:right;padding:7px 8px 7px 16px">${i+1}</td>
            <td style="font-size:12px;font-weight:600;padding:7px 8px">${p.label}</td>
            <td style="padding:7px 4px"><span style="font-size:10px;padding:1px 4px;border-radius:4px;background:${cat.color}18;color:${cat.color};font-weight:700">${cat.icon}</span></td>
            <td style="text-align:right;font-size:12px;font-weight:700;color:var(--green);padding:7px 8px">${fmt(p.ca)}</td>
            <td style="text-align:right;font-size:11px;color:var(--text3);padding:7px 8px">${fmtNum(Math.round(p.qte))} u.</td>
            <td style="text-align:right;font-size:11px;color:var(--text3);padding:7px 16px 7px 8px">${p.periodCount} mois</td>
          </tr>`;
        }).join('');
        return `<div id="sec-hist" class="card fade-up" style="margin-bottom:20px;scroll-margin-top:80px">
          <div class="card-header">
            <div>
              <div class="card-title">Historique produits complet</div>
              <div class="card-subtitle">${histList.length} références · toutes périodes</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <input type="text" placeholder="Rechercher…" id="pharma-hist-search"
                oninput="filterPharmaHistTable(this.value)"
                style="padding:5px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);width:140px">
            </div>
          </div>
          <div style="overflow-x:auto;max-height:320px;overflow-y:auto">
            <table style="width:100%;border-collapse:collapse" id="pharma-hist-table">
              <thead style="position:sticky;top:0;background:var(--bg2);z-index:1">
                <tr style="border-bottom:2px solid var(--border2)">
                  <th style="padding:8px 16px;font-size:10px;color:var(--text3);font-weight:700;text-align:right">#</th>
                  <th style="padding:8px 8px;font-size:10px;color:var(--text3);font-weight:700;text-align:left">Produit</th>
                  <th></th>
                  <th style="padding:8px 8px;font-size:10px;color:var(--text3);font-weight:700;text-align:right">CA Total</th>
                  <th style="padding:8px 8px;font-size:10px;color:var(--text3);font-weight:700;text-align:right">Qtés</th>
                  <th style="padding:8px 16px;font-size:10px;color:var(--text3);font-weight:700;text-align:right">Périodes</th>
                </tr>
              </thead>
              <tbody id="pharma-hist-tbody" style="font-size:12px">
                ${histRows}
              </tbody>
            </table>
          </div>
        </div>`;
      })() : ''}

      <!-- Produits IP suggérés -->
      ${typeof BENCHMARK !== 'undefined' && allPhSales.length ? (() => {
        const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
        const phNorms = new Set(allPhSales.map(s => nn(s.artDesignation)));
        const suggestions = BENCHMARK
          .filter(b => b.rot_pharma_jan26 > 1 && !phNorms.has(nn(b.designation)))
          .sort((a, b) => b.rot_pharma_jan26 - a.rot_pharma_jan26)
          .slice(0, 8);
        if (!suggestions.length) return '';
        return `<div class="card fade-up" style="margin-bottom:20px;border-left:3px solid var(--green)">
          <div class="card-header">
            <div>
              <div class="card-title">Produits IP à proposer</div>
              <div class="card-subtitle">Meilleures rotations nationales non commandées par cette pharmacie</div>
            </div>
            <span style="font-size:10px;padding:3px 10px;border-radius:12px;background:rgba(0,87,255,.1);color:var(--green);font-weight:700">${suggestions.length} opportunités</span>
          </div>
          ${suggestions.map((b, i) => {
            const cat = CATS[effectiveCatBench(b)] || CATS.mi;
            const fd = b.is_froid ? ' ❄️' : '';
            return `<div style="display:flex;align-items:center;gap:12px;padding:10px 20px;border-bottom:1px solid var(--border)">
              <div style="font-size:13px;font-weight:700;color:var(--text3);width:18px;text-align:right;flex-shrink:0">${i+1}</div>
              <span style="font-size:10px;padding:1px 5px;border-radius:4px;background:${cat.color}18;color:${cat.color};font-weight:700;flex-shrink:0">${cat.icon}</span>
              <div style="flex:1;min-width:0">
                <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${b.designation}${fd}</div>
                <div style="font-size:11px;color:var(--text3);margin-top:1px">${b.rot_pharma_jan26.toFixed(1)} rot./pharma/mois · ${fmt(b.prix_ip)} IP HT</div>
              </div>
              ${b.offre_ip ? `<span style="flex-shrink:0;font-size:11px;padding:2px 8px;border-radius:8px;background:rgba(0,229,160,.1);color:var(--green);font-weight:600">${b.offre_ip}</span>` : ''}
            </div>`;
          }).join('')}
        </div>`;
      })() : ''}

      <!-- Notes de visite -->
      ${(() => {
        const notesKey = `visit_notes_${pharma.id}`;
        let notes;
        try { notes = JSON.parse(localStorage.getItem(notesKey) || '[]'); } catch { notes = []; }
        const notesHtml = notes.length
          ? notes.slice(0, 5).map(n => `
              <div style="display:flex;align-items:flex-start;gap:10px;padding:10px 20px;border-bottom:1px solid var(--border)">
                <div style="flex-shrink:0;font-size:11px;color:var(--text3);white-space:nowrap;margin-top:2px">${n.date}</div>
                <div style="flex:1;font-size:13px;color:var(--text);line-height:1.5">${n.text.replace(/</g,'&lt;')}</div>
                <button onclick="deleteVisitNote('${pharma.id}',${n.id})" style="background:none;border:none;cursor:pointer;color:var(--text4);font-size:14px;padding:0;flex-shrink:0">✕</button>
              </div>`).join('')
          : `<div style="padding:16px 20px;font-size:12px;color:var(--text3)">Aucune note de visite enregistrée.</div>`;
        return `<div class="card fade-up" style="margin-bottom:20px">
          <div class="card-header">
            <div class="card-title">Notes de visite</div>
            <span style="font-size:11px;color:var(--text3)">${notes.length} note${notes.length > 1 ? 's' : ''}</span>
          </div>
          ${notesHtml}
          <div style="padding:10px 20px;border-top:1px solid var(--border)">
            <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
              ${['✅ Commande passée','💬 Objection prix','📦 Produit manquant','🔄 Switch proposé','📅 RDV planifié'].map(t =>
                `<button onclick="document.getElementById('visit-note-input-${pharma.id}').value='${t} — ';document.getElementById('visit-note-input-${pharma.id}').focus()"
                  style="padding:3px 9px;border-radius:12px;border:1px solid var(--border2);background:var(--bg2);color:var(--text3);font-size:10px;cursor:pointer;white-space:nowrap">${t}</button>`
              ).join('')}
            </div>
            <div style="display:flex;gap:8px">
              <textarea id="visit-note-input-${pharma.id}" placeholder="Ajouter une note de visite… (Ctrl+Entrée pour valider)"
                style="flex:1;padding:8px 12px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);resize:none;height:60px;font-family:inherit"
                onkeydown="if(event.ctrlKey&&event.key==='Enter')saveVisitNote('${pharma.id}')"></textarea>
              <button onclick="saveVisitNote('${pharma.id}')" class="btn btn-primary" style="font-size:12px;align-self:flex-end;padding:8px 14px">Ajouter</button>
            </div>
          </div>
        </div>`;
      })()}

      <!-- Imports -->
      ${imports.length ? `
      <div class="card fade-up">
        <div class="card-header"><div class="card-title">Historique imports</div></div>
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr><th>Fichier</th><th>Période</th><th>Date</th><th></th></tr></thead>
            <tbody>${imports.map(imp => `<tr>
              <td style="font-size:12px;max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${imp.filename}</td>
              <td class="td-num">${imp.month ? monthName(imp.month)+' '+imp.year : '—'}</td>
              <td style="color:var(--text3);font-size:12px">${new Date(imp.importedAt).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric'})}</td>
              <td style="display:flex;gap:6px;align-items:center">
                ${imp.filePath ? `<button class="btn btn-ghost" style="color:var(--green);border-color:rgba(0,87,255,.3);padding:4px 10px;font-size:12px" onclick="downloadImportFile('${imp.filePath}')" title="Télécharger le fichier Excel original">⬇</button>` : ''}
                <button class="btn btn-ghost" style="color:var(--rose);border-color:rgba(255,77,109,.3);padding:4px 10px;font-size:12px" onclick="deleteImport('${imp.id}','${pharmacyId}')">🗑</button>
              </td>
            </tr>`).join('')}</tbody>
          </table>
        </div>
      </div>` : ''}

    </div>
  `;

  if (pharmaByMonth.length > 1) {
    setTimeout(() => {
      const ctx = document.getElementById('chart-pharma-month');
      if (ctx) {
        if (state.charts['pharma-month']) state.charts['pharma-month'].destroy();
        const lastIdx = pharmaByMonth.length - 1;
        state.charts['pharma-month'] = new Chart(ctx, {
          type: 'bar',
          data: {
            labels: pharmaByMonth.map(([k]) => { const [y,m] = k.split('-'); return `${monthName(+m)} ${y}`; }),
            datasets: [{
              label: 'CA Net HT',
              data: pharmaByMonth.map(([,v]) => +v.toFixed(2)),
              backgroundColor: pharmaByMonth.map((_, i) => i === lastIdx ? '#dddf4b' : pharma.color + '33'),
              borderColor:     pharmaByMonth.map((_, i) => i === lastIdx ? '#c8c93f' : pharma.color),
              borderWidth: 2,
              borderRadius: 8,
            }]
          },
          options: {
            responsive: true, maintainAspectRatio: false,
            plugins: { legend: { display: false } },
            scales: {
              x: { grid: { display: false }, ticks: { color: '#64748B', font: { size: 11 } } },
              y: { grid: { color: 'rgba(0,0,0,.06)' }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => fmt(v) } },
            }
          }
        });
      }
    }, 50);
  }
}

async function deleteImport(importId, pharmacyId) {
  if (!confirm('Supprimer cet import et toutes ses lignes de vente ?')) return;
  const imp = state.imports.find(i => i.id === importId);
  const { error } = await sb.from('imports').delete().eq('id', importId);
  if (error) { showToast('Erreur suppression', 'error'); return; }
  await deleteImportFile(imp?.filePath);
  state.imports = state.imports.filter(i => i.id !== importId);
  state.sales   = state.sales.filter(s => s.importId !== importId);
  _invalidateSalesCache();
  showToast('Import supprimé', 'success');
  updateNavBadge();
  showPharmaDetail(pharmacyId);
}

async function deleteImportFromHistory(importId, pharmacyId) {
  if (!confirm('Supprimer cet import et toutes ses ventes ?')) return;
  const imp = state.imports.find(i => i.id === importId);
  const { error } = await sb.from('imports').delete().eq('id', importId);
  if (error) { showToast('Erreur suppression', 'error'); return; }
  await deleteImportFile(imp?.filePath);
  state.imports = state.imports.filter(i => i.id !== importId);
  state.sales   = state.sales.filter(s => s.importId !== importId);
  _invalidateSalesCache();
  showToast('Import supprimé', 'success');
  updateNavBadge();
  renderImport();
}

async function deletePharmacy(pharmacyId) {
  const pharma = state.pharmacies.find(p => p.id === pharmacyId);
  if (!confirm(`Supprimer "${pharma?.name}" et toutes ses données ?`)) return;
  // Supprimer les fichiers Storage associés aux imports de cette pharmacie
  const pharmaImports = state.imports.filter(i => i.pharmacyId === pharmacyId && i.filePath);
  for (const imp of pharmaImports) {
    await deleteImportFile(imp.filePath);
  }
  const { error } = await sb.from('pharmacies').delete().eq('id', pharmacyId);
  if (error) { showToast('Erreur suppression', 'error'); return; }
  state.pharmacies = state.pharmacies.filter(p => p.id !== pharmacyId);
  state.imports    = state.imports.filter(i => i.pharmacyId !== pharmacyId);
  state.sales      = state.sales.filter(s => s.pharmacyId !== pharmacyId);
  _invalidateSalesCache();
  showToast(`${pharma?.name} supprimée`, 'success');
  updateNavBadge();
  renderPharmacies();
}

function inlineObjEdit(pharmacyId, year, month) {
  const current = loadObjectives()[`${pharmacyId}_${year}_${month}`] || '';
  const val = prompt(`Objectif mensuel ${monthName(month)} ${year} (€ HT) :`, current);
  if (val === null) return;
  const num = parseFloat((val||'').replace(',','.').replace(/\s/g,''));
  const objs = loadObjectives();
  const k = `${pharmacyId}_${year}_${month}`;
  if (num > 0) objs[k] = num; else delete objs[k];
  saveObjectives(objs);
  trackEvent('objective_set', { pharmacyId });
  showPharmaDetail(pharmacyId);
}

function exportPharmacyCSV(pharmacyId) {
  const pharma = state.pharmacies.find(p => p.id === pharmacyId);
  if (!pharma) return;
  const allPhSales = getSales({ pharmacyId: pharma.id });
  const { year: curY, month: curM } = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
  const salesData = getSales({ pharmacyId: pharma.id, year: curY, month: curM });

  const header = ['Produit','Code','Qté','PU Net HT','Mnt Net HT','Mois','Année'];
  const rows = salesData.map(s => [
    `"${(s.artDesignation||'').replace(/"/g,'""')}"`,
    s.artCode||'', s.qte.toFixed(2), s.puNet.toFixed(4),
    s.mntNetHt.toFixed(4), s.month, s.year,
  ]);
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${pharma.name.replace(/\s+/g,'_')}_${monthName(curM)}_${curY}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${salesData.length} lignes`, 'success');
}

function generateEmailModal(pharmacyId) {
  const pharma = state.pharmacies.find(p => p.id === pharmacyId);
  if (!pharma) return;
  const client = typeof CLIENTS !== 'undefined'
    ? CLIENTS.find(c => (c.nom || '').toUpperCase().trim() === pharma.name.toUpperCase().trim())
    : null;

  const allPhSales = getSales({ pharmacyId: pharma.id });
  const { year: curY, month: curM } = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = getSales({ pharmacyId: pharma.id, year: curY, month: curM });
  const salesPrev = prevY ? getSales({ pharmacyId: pharma.id, year: prevY, month: prevM }) : [];
  const caCur  = salesCur.reduce((s, x) => s + x.mntNetHt, 0);
  const caPrev = salesPrev.reduce((s, x) => s + x.mntNetHt, 0);
  const delta  = caPrev > 0 ? ((caCur - caPrev) / caPrev * 100) : null;

  // Top 3 products
  const topProds = Object.entries(salesCur.reduce((m, s) => {
    const k = s.artDesignation || '—';
    m[k] = (m[k] || 0) + s.mntNetHt;
    return m;
  }, {})).sort((a, b) => b[1] - a[1]).slice(0, 3);

  // WML missed products
  const nnEM = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const wmlVisEM = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const wmlEntEM = wmlVisEM.find(d => nnEM(d.nom) === nnEM(pharma.name));
  const directNamesEM = new Set(allPhSales.map(s => nnEM(s.artDesignation)));
  const missedEM = wmlEntEM
    ? (wmlEntEM.pr || []).filter(([nom]) => nom && !directNamesEM.has(nnEM(nom))).slice(0, 5)
    : [];

  const dest = client?.email ? `${client.nom} <${client.email}>` : pharma.name;
  const moisCur = `${monthName(curM)} ${curY}`;
  const moisPrev = prevY ? `${monthName(prevM)} ${prevY}` : '—';
  const deltaStr = delta !== null ? `${delta >= 0 ? '+' : ''}${delta.toFixed(1)}%` : '';

  const missedSection = missedEM.length
    ? `\n💡 Produits que vous achetez via le groupement, disponibles en direct chez IP :\n${missedEM.map(([nom,ca]) => `• ${nom}${ca ? ` — ${fmt(ca)} CA groupement` : ''}`).join('\n')}\n`
    : '';

  // Salutation personnalisee + mention pharmacie
  const greeting = 'Bonjour Madame, Monsieur,';
  const phLabel = pharma.name ? `la ${pharma.name}` : 'votre officine';

  const emailBody = `${greeting}

Je me permets de vous contacter au sujet de l'activité de ${phLabel} avec Intégral Pharma, pour faire un point sur les derniers chiffres et préparer la suite ensemble.

📊 Vos chiffres — ${moisCur} :
• CA IP : ${fmt(caCur)}${deltaStr ? ` (${deltaStr} vs ${moisPrev})` : ''}
• Références commandées : ${salesCur.length}

${topProds.length ? `🏆 Vos top produits ce mois :
${topProds.map(([name, ca], i) => `${i+1}. ${name} — ${fmt(ca)}`).join('\n')}

` : ''}${missedSection}N'hésitez pas à nous contacter pour toute question ou pour planifier une visite à ${pharma.name || 'votre officine'}.

Bien cordialement,

L'équipe Essentiels Pharma
Groupement pharmacies indépendantes
"Le réflexe santé"`;

  const existing = document.getElementById('email-gen-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'email-gen-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:20px;width:100%;max-width:620px;max-height:90vh;overflow-y:auto;box-shadow:0 32px 100px rgba(0,0,0,.4)">
      <div style="padding:20px 24px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
        <div style="font-size:15px;font-weight:700">Email généré — ${pharma.name}</div>
        <button onclick="closeAccessibleModal(document.getElementById('email-gen-modal'))" aria-label="Fermer" style="width:28px;height:28px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:14px;color:var(--text2)">✕</button>
      </div>
      <div style="padding:20px 24px">
        <div style="margin-bottom:12px">
          <label style="font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Destinataire</label>
          <input id="email-dest" value="${dest.replace(/"/g,'&quot;')}" style="width:100%;padding:8px 12px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box">
        </div>
        <div style="margin-bottom:12px">
          <label style="font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Objet</label>
          <input id="email-subject" value="Bilan activité Intégral Pharma — ${moisCur}" style="width:100%;padding:8px 12px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box">
        </div>
        <div style="margin-bottom:16px">
          <label style="font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px;display:block;margin-bottom:4px">Corps du message</label>
          <textarea id="email-body" rows="12" style="width:100%;padding:10px 12px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:12px;color:var(--text);box-sizing:border-box;resize:vertical;font-family:inherit;line-height:1.6">${emailBody.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</textarea>
        </div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          <button onclick="copyEmail()" class="btn btn-ghost" style="flex:1;min-width:120px">📋 Copier</button>
          ${client?.email ? `<button onclick="openEmailClient('${client.email.replace(/'/g,"\\'")}',document.getElementById('email-subject').value,document.getElementById('email-body').value)" class="btn btn-primary" style="flex:1;min-width:120px">📧 Ouvrir dans Mail</button>` : ''}
          <button onclick="closeAccessibleModal(document.getElementById('email-gen-modal'))" class="btn btn-ghost" style="flex:1;min-width:120px">Fermer</button>
        </div>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

function copyEmail() {
  const body = document.getElementById('email-body')?.value || '';
  navigator.clipboard.writeText(body).then(() => showToast('Mail copié — prêt à envoyer ✓', 'success'), () => {
    document.getElementById('email-body')?.select();
    document.execCommand('copy');
    showToast('Mail copié — prêt à envoyer ✓', 'success');
  });
}

function openEmailClient(email, subject, body) {
  const link = `mailto:${email}?subject=${encodeURIComponent(subject || '')}&body=${encodeURIComponent(body || '')}`;
  window.location.href = link;
}

// ── PRODUITS ──────────────────────────────────
let prodSearch  = '';
let prodFamille = 'tous';
let prodSortCol = 'ca';
let prodSortAsc = false;
let prodPharmaFilter = 'tous'; // 'tous' or pharmacyId
let prodTableQuery = '', prodTableSort = 'ca', prodTableSortAsc = false, prodTablePage = 1;
let prodPeriodFilter = 'all'; // 'all' or 'YYYY-MM'
let prodWmlFilter = false;    // filtre: produits présents dans données WML
const PROD_TABLE_PER_PAGE = 50;

function renderProduits() {
  const rawSales = getSales();
  const allPeriods = [...new Set(rawSales.map(s => `${s.year}-${String(s.month).padStart(2,'0')}`))]
    .sort().reverse();
  let filteredByPeriod = rawSales;
  if (prodPeriodFilter !== 'all') {
    const [y, m] = prodPeriodFilter.split('-');
    filteredByPeriod = rawSales.filter(s => s.year === +y && s.month === +m);
  }
  const sales = prodPharmaFilter === 'tous' ? filteredByPeriod : filteredByPeriod.filter(s => s.pharmacyId === prodPharmaFilter);

  // ── KPIs par famille ─────────────────────────
  const familyKpis = Object.keys(CATS).map(k => {
    const fSales = sales.filter(s => classifyProduct(s) === k);
    return {
      key: k, ...CATS[k],
      ca:    sumCA(fSales),
      marge: sumMarge(fSales),
      taux:  margePct(fSales),
      nb:    new Set(fSales.map(s => s.artDesignation)).size,
      qty:   fSales.reduce((a, s) => a + (s.qte || 0), 0),
    };
  }).filter(f => f.ca > 0).sort((a, b) => b.ca - a.ca);

  // ── Top produits pour le graphique ───────────
  let chartProds = topProducts(sales, 500);
  if (prodFamille === 'froid') {
    chartProds = chartProds.filter(p => p.froid);
  } else if (prodFamille !== 'tous') {
    chartProds = chartProds.filter(p => p.cat === prodFamille);
  }
  chartProds = chartProds
    .map(p => ({ ...p, taux: (p.ca + p.marge) > 0 ? p.marge / (p.ca + p.marge) * 100 : 0 }))
    .sort((a, b) => b.ca - a.ca)
    .slice(0, 10);

  const selCat = prodFamille !== 'tous' && prodFamille !== 'froid' ? CATS[prodFamille] : null;
  const chartColor = selCat ? selCat.color : getOpsoChartColor(0);
  const chartTitle = prodFamille === 'tous' ? 'Top 10 produits — Toutes familles'
    : prodFamille === 'froid' ? 'Top 10 produits ❄️ Froid'
    : `Top 10 produits — ${selCat.label}`;

  // ── Opportunités sous-exploitées ─────────────
  const nnP = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
  const ourNorms = new Set(topProducts(sales, 1000).map(p => nnP(p.name)));
  // WML popularity for opportunities
  const wmlOppMap = new Map();
  for (const d of (typeof getWmlVisible === 'function' ? getWmlVisible() : [])) {
    const seen = new Set();
    for (const [nom] of (d.pr||[])) { const k=nnP(nom); if(k&&!seen.has(k)){seen.add(k);wmlOppMap.set(k,(wmlOppMap.get(k)||0)+1);} }
  }
  const opps = sales.length && typeof BENCHMARK !== 'undefined'
    ? BENCHMARK
        .filter(b => b.rot_pharma_jan26 > 3 && !ourNorms.has(nnP(b.designation)))
        .sort((a, b) => {
          // Produits WML mais pas en direct = priorité maximale
          const wa = wmlOppMap.has(nnP(a.designation)) ? 1 : 0;
          const wb = wmlOppMap.has(nnP(b.designation)) ? 1 : 0;
          if (wb !== wa) return wb - wa;
          return b.rot_pharma_jan26 - a.rot_pharma_jan26;
        })
        .slice(0, 10)
    : [];

  // ── Chips famille ─────────────────────────────
  const familles = [
    { key: 'tous',      label: 'Vue globale', color: '#8899BB' },
    { key: 'pp',        label: 'Petits prix', color: CATS.pp.color },
    { key: 'mi',        label: 'Intermédiaire', color: CATS.mi.color },
    { key: 'ch',        label: 'Chers',       color: CATS.ch.color },
    { key: 'tch',       label: 'Très chers',  color: CATS.tch.color },
    { key: 'biosim',    label: 'Biosim',      color: CATS.biosim.color },
    { key: 'generique', label: 'Générique',   color: CATS.generique.color },
    { key: 'nr',        label: 'NR',          color: CATS.nr.color },
    { key: 'froid',     label: '❄️ Froid',    color: '#00C6FF' },
  ];
  const chipsHtml = familles.map(f => {
    const active = prodFamille === f.key;
    return `<button onclick="prodFamille='${f.key}';renderProduits()" style="
      padding:5px 14px;border-radius:20px;border:1px solid ${active ? f.color : 'var(--border2)'};
      background:${active ? f.color + '22' : 'transparent'};color:${active ? f.color : 'var(--text2)'};
      cursor:pointer;font-size:12px;font-weight:${active ? '600' : '400'};white-space:nowrap;transition:all .15s
    ">${f.label}</button>`;
  }).join('');

  // ── Family KPI cards ──────────────────────────
  const familyKpiHtml = familyKpis.map(f => `
    <div class="kpi-card" style="cursor:pointer;border-top:3px solid ${f.color};${prodFamille === f.key ? 'box-shadow:0 0 0 2px '+f.color+'55' : ''}" onclick="prodFamille='${f.key}';renderProduits()">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:8px">
        <span style="font-size:18px">${f.icon}</span>
        <span style="font-size:12px;font-weight:700;color:${f.color};text-transform:uppercase;letter-spacing:.5px">${f.label}</span>
      </div>
      <div style="font-size:20px;font-weight:800;color:var(--text1)">${fmt(f.ca)}</div>
      <div style="font-size:11px;color:var(--text3);margin-top:2px">CA HT</div>
      <div style="display:flex;gap:12px;margin-top:8px;padding-top:8px;border-top:1px solid var(--border2)">
        <div><div style="font-size:13px;font-weight:700;color:var(--green)">${fmt(f.marge)}</div><div style="font-size:10px;color:var(--text3)">Marge</div></div>
        <div><div style="font-size:13px;font-weight:700;color:${f.taux > 15 ? 'var(--green)' : 'var(--amber)'}">${f.taux.toFixed(1)}%</div><div style="font-size:10px;color:var(--text3)">Taux</div></div>
        <div><div style="font-size:13px;font-weight:700;color:var(--text2)">${f.nb}</div><div style="font-size:10px;color:var(--text3)">Réfs</div></div>
      </div>
    </div>`).join('');

  // ── Accélération MoM ─────────────────────────
  const allSalesForAccel = getSales();
  const { year: acY, month: acM } = getCurrentPeriod(allSalesForAccel);
  const { year: acPY, month: acPM } = getPrevPeriod(acY, acM);
  const acCur  = acY  ? getSales({ year: acY,  month: acM  }) : [];
  const acPrev = acPY ? getSales({ year: acPY, month: acPM }) : [];
  const accelRows = (() => {
    if (!acCur.length || !acPrev.length) return [];
    const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const curMap = {}, prevMap = {};
    for (const s of acCur)  { const k = nn(s.artDesignation); if (!curMap[k])  curMap[k]  = { label: s.artDesignation, cat: classifyProduct(s), ca: 0 }; curMap[k].ca  += s.mntNetHt; }
    for (const s of acPrev) { const k = nn(s.artDesignation); if (!prevMap[k]) prevMap[k] = { ca: 0 }; prevMap[k].ca += s.mntNetHt; }
    return Object.entries(curMap)
      .filter(([k, v]) => v.ca > 50 && prevMap[k]?.ca > 50)
      .map(([k, v]) => ({ ...v, prev: prevMap[k].ca, delta: v.ca - prevMap[k].ca, pct: (v.ca - prevMap[k].ca) / prevMap[k].ca * 100 }))
      .filter(r => r.pct > 10)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 8);
  })();

  // ── Déclinants MoM ───────────────────────────
  const declineRows = (() => {
    if (!acCur.length || !acPrev.length) return [];
    const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const curMap = {}, prevMap = {};
    for (const s of acCur)  { const k = nn(s.artDesignation); if (!curMap[k])  curMap[k]  = { label: s.artDesignation, cat: classifyProduct(s), ca: 0 }; curMap[k].ca  += s.mntNetHt; }
    for (const s of acPrev) { const k = nn(s.artDesignation); if (!prevMap[k]) prevMap[k] = { ca: 0 }; prevMap[k].ca += s.mntNetHt; }
    return Object.entries(prevMap)
      .filter(([k, v]) => v.ca > 50 && curMap[k]?.ca > 0)
      .map(([k, v]) => {
        const cur = curMap[k] || { label: k, cat: 'mi', ca: 0 };
        return { label: cur.label, cat: cur.cat, prev: v.ca, ca: cur.ca, delta: cur.ca - v.ca, pct: (cur.ca - v.ca) / v.ca * 100 };
      })
      .filter(r => r.pct < -10)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 8);
  })();

  // ── Momentum CA par produit (M vs M-1) ───────
  const prevMomMap = {};
  const curMomMap  = {};
  for (const s of acPrev) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (k) prevMomMap[k] = (prevMomMap[k] || 0) + s.mntNetHt;
  }
  for (const s of acCur) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (k) curMomMap[k]  = (curMomMap[k]  || 0) + s.mntNetHt;
  }

  // ── Table complète produits ────────────────────
  const prodTableMap = {};
  for (const s of sales) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!prodTableMap[k]) prodTableMap[k] = {
      label: s.artDesignation, ca: 0, qte: 0, marge: 0,
      cat: classifyProduct(s), froid: isFroid(s), pharmas: new Set(),
    };
    prodTableMap[k].ca     += s.mntNetHt;
    prodTableMap[k].qte    += s.qte;
    prodTableMap[k].marge  += (s.mntNetHt - s.puNet * s.qte);
    prodTableMap[k].pharmas.add(s.pharmacyId);
  }
  let prodTableAll = Object.values(prodTableMap).map(p => {
    const nk = p.label.trim().toUpperCase();
    const curCa  = curMomMap[nk]  || 0;
    const prevCa = prevMomMap[nk] || 0;
    const momPct = (prevCa > 0 && curCa > 0) ? (curCa - prevCa) / prevCa * 100 : null;
    return { ...p, pharmaCount: p.pharmas.size, momPct };
  });
  // WML chip: must be after prodTableAll is built
  const wmlProdsAll = prodTableAll.filter(p => wmlOppMap.has(nnP(p.label || '')));
  const wmlNbProdTable = wmlProdsAll.length;
  const wmlChipHtml = wmlNbProdTable > 0
    ? `<button onclick="prodWmlFilter=!prodWmlFilter;prodTablePage=1;renderProduits()" style="
        padding:5px 14px;border-radius:20px;border:1px solid ${prodWmlFilter ? 'var(--mint)' : 'var(--border2)'};
        background:${prodWmlFilter ? 'rgba(0,229,160,.18)' : 'transparent'};color:${prodWmlFilter ? 'var(--mint)' : 'var(--text2)'};
        cursor:pointer;font-size:12px;font-weight:${prodWmlFilter ? '600' : '400'};white-space:nowrap;transition:all .15s
      ">📦 Groupement (${wmlNbProdTable})</button>`
    : '';
  if (prodFamille !== 'tous') {
    if (prodFamille === 'froid') prodTableAll = prodTableAll.filter(p => p.froid);
    else prodTableAll = prodTableAll.filter(p => p.cat === prodFamille);
  }
  if (prodTableQuery) {
    const q2 = prodTableQuery.toLowerCase();
    prodTableAll = prodTableAll.filter(p => p.label.toLowerCase().includes(q2));
  }
  if (prodWmlFilter) {
    prodTableAll = prodTableAll.filter(p => wmlOppMap.has(nnP(p.label || '')));
  }
  prodTableAll.sort((a, b) => {
    const av = a[prodTableSort] ?? 0, bv = b[prodTableSort] ?? 0;
    return prodTableSortAsc ? av - bv : bv - av;
  });
  const prodTableTotalPages = Math.max(1, Math.ceil(prodTableAll.length / PROD_TABLE_PER_PAGE));
  if (prodTablePage > prodTableTotalPages) prodTablePage = prodTableTotalPages;
  const prodTableSlice = prodTableAll.slice((prodTablePage - 1) * PROD_TABLE_PER_PAGE, prodTablePage * PROD_TABLE_PER_PAGE);
  const sortIcon = col => prodTableSort === col ? (prodTableSortAsc ? ' ▲' : ' ▼') : '';

  // ── Tendance mensuelle ────────────────────────
  const allSales = getSales();
  const monthMap = {};
  for (const s of allSales) {
    const k = `${s.year}-${String(s.month).padStart(2,'0')}`;
    if (!monthMap[k]) monthMap[k] = { ca: 0, marge: 0 };
    monthMap[k].ca    += s.mntNetHt;
    monthMap[k].marge += (s.mntNetHt - s.puNet * s.qte);
  }
  const trendMonths = Object.keys(monthMap).sort();
  const showTrend = trendMonths.length >= 2;

  // ── Opportunités HTML ─────────────────────────
  const oppsHtml = opps.map((b, i) => {
    const cat = CATS[effectiveCatBench(b)] || CATS.mi;
    const fd = b.is_froid ? ' <span style="font-size:11px">❄️</span>' : '';
    const wmlPopP = wmlOppMap.get(nnP(b.designation)) || 0;
    const wmlBadge = wmlPopP > 0
      ? `<span style="margin-left:6px;font-size:10px;padding:1px 6px;border-radius:6px;background:rgba(0,229,160,.15);color:var(--mint);font-weight:700;border:1px solid rgba(0,229,160,.25)">📦 ×${wmlPopP} WML</span>`
      : '';
    return `<tr style="${wmlPopP > 0 ? 'background:rgba(0,229,160,.04)' : ''}">
      <td>${renderRank(i)}</td>
      <td class="td-name">${b.designation}${fd}${wmlBadge}</td>
      <td><span style="font-size:11px;padding:2px 7px;border-radius:4px;background:${cat.color}22;color:${cat.color}">${cat.label}</span></td>
      <td class="td-num" style="text-align:right">${b.rot_pharma_jan26.toFixed(1)}</td>
      <td class="td-num" style="text-align:right">${fmt(b.prix_ip)}</td>
      <td class="td-num" style="text-align:right">${b.yoy_jan !== null ? `<span style="color:${b.yoy_jan >= 0 ? 'var(--green)' : 'var(--rose)'}">${b.yoy_jan >= 0 ? '▲' : '▼'} ${Math.abs(b.yoy_jan).toFixed(1)}%</span>` : '—'}</td>
    </tr>`;
  }).join('');

  // ── Hero "Répartition par catégorie & tranche de prix" (design #3) ──
  const _fmtE2 = v => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v || 0);
  const _catOrder = ['pp', 'mi', 'ch', 'tch', 'nr', 'generique', 'biosim'];
  const _fkByKey = {}; familyKpis.forEach(f => { _fkByKey[f.key] = f; });
  const _totCA = familyKpis.reduce((s, f) => s + f.ca, 0) || 1;
  const _totQt = familyKpis.reduce((s, f) => s + f.qty, 0) || 1;
  const _ordered = _catOrder.map(k => _fkByKey[k]).filter(Boolean);
  const _stack = _ordered.map(f => `<div title="${f.label} · ${fmt(f.ca)}" style="width:${(f.ca / _totCA * 100).toFixed(2)}%;background:${f.color}"></div>`).join('');
  const _legend = _ordered.map(f => `<span style="display:inline-flex;align-items:center;gap:5px;font-size:11px;color:var(--text2);font-weight:600"><i style="width:9px;height:9px;border-radius:3px;background:${f.color}"></i>${f.label} ${(f.ca / _totCA * 100).toFixed(0)}%</span>`).join('');
  const _rows = _ordered.map(f => {
    const pu = f.qty > 0 ? f.ca / f.qty : 0;
    return `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:9px 12px;font-size:12.5px;font-weight:700"><span style="display:inline-flex;align-items:center;gap:7px"><i style="width:10px;height:10px;border-radius:3px;background:${f.color}"></i>${f.label}</span></td>
      <td style="padding:9px 12px;text-align:right;font-size:12.5px;font-weight:800;font-variant-numeric:tabular-nums">${fmt(f.ca)}</td>
      <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--text2);font-variant-numeric:tabular-nums">${(f.ca / _totCA * 100).toFixed(1)}%</td>
      <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--text2);font-variant-numeric:tabular-nums">${Math.round(f.qty).toLocaleString('fr')}</td>
      <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--text2);font-variant-numeric:tabular-nums">${_fmtE2(pu)}</td>
      <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--opso-green,#2F7D1A);font-weight:700;font-variant-numeric:tabular-nums">${f.taux.toFixed(1)}%</td>
    </tr>`;
  }).join('');
  const _pp = _fkByKey['pp'];
  const _rich = ['tch', 'ch', 'nr', 'biosim'].map(k => _fkByKey[k]).filter(Boolean);
  const _richCA = _rich.reduce((s, f) => s + f.ca, 0), _richQt = _rich.reduce((s, f) => s + f.qty, 0);
  const _insight = _pp ? `Les <b>petits prix</b> = ${(_pp.qty / _totQt * 100).toFixed(0)}% des unités mais ${(_pp.ca / _totCA * 100).toFixed(0)}% du CA ; à l'inverse <b>très chers + chers + NR + biosim</b> = ${(_richQt / _totQt * 100).toFixed(0)}% des unités mais <b>${(_richCA / _totCA * 100).toFixed(0)}% du CA</b>. Le pilotage remise se joue différemment sur le volume et sur la valeur.` : '';
  const _per = (typeof wmlPeriod === 'function') ? wmlPeriod() : '';
  const tranchesHero = familyKpis.length ? `
    <div class="card fade-up" style="margin-bottom:20px">
      <div class="card-header" style="padding:14px 20px"><div class="section-header-title"><div class="section-header-icon">🏷️</div><div class="section-header-text"><h2>Répartition par catégorie &amp; tranche de prix</h2><div class="section-header-sub">${_per} · CA HT · ${Math.round(_totQt).toLocaleString('fr')} unités</div></div></div><div style="font-size:22px;font-weight:900;color:var(--opso-green,#2F7D1A)">${fmt(_totCA)}</div></div>
      <div style="padding:4px 20px 8px"><div style="display:flex;height:16px;border-radius:8px;overflow:hidden;background:var(--bg3)">${_stack}</div><div style="display:flex;flex-wrap:wrap;gap:12px;margin-top:10px">${_legend}</div></div>
      <div style="overflow-x:auto;padding:6px 8px 4px"><table style="width:100%;border-collapse:collapse;min-width:540px">
        <thead><tr style="background:var(--bg2)"><th style="padding:8px 12px;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:var(--text3)">Catégorie</th><th style="padding:8px 12px;text-align:right;font-size:10px;text-transform:uppercase;letter-spacing:.05em;color:var(--text3)">CA HT</th><th style="padding:8px 12px;text-align:right;font-size:10px;color:var(--text3)">Part</th><th style="padding:8px 12px;text-align:right;font-size:10px;color:var(--text3)">Unités</th><th style="padding:8px 12px;text-align:right;font-size:10px;color:var(--text3)">Prix moyen</th><th style="padding:8px 12px;text-align:right;font-size:10px;color:var(--text3)">Remise</th></tr></thead>
        <tbody>${_rows}</tbody></table></div>
      ${_insight ? `<div style="margin:8px 20px 16px;padding:10px 14px;background:var(--opso-green-pale2,#f3fbf6);border:1px solid var(--opso-green-pale,#e6f7ec);border-radius:10px;font-size:12.5px;color:var(--text2);line-height:1.5">💡 ${_insight}</div>` : ''}
    </div>` : '';
  const _glpRe = /MOUNJARO|WEGOVY|OZEMPIC|TRULICITY|VICTOZA|SAXENDA|RYBELSUS/i;
  const _glpS = sales.filter(s => _glpRe.test(s.artDesignation || ''));
  const _glpCA = sumCA(_glpS), _glpQt = _glpS.reduce((a, s) => a + (s.qte || 0), 0);
  const glpBanner = _glpCA > 0 ? `
    <div class="card fade-up" style="margin-bottom:20px;border:1.5px solid var(--opso-accent,#dddf4b);background:linear-gradient(180deg,var(--opso-green-pale2,rgba(87,174,49,0.10)),var(--bg2))">
      <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap;padding:14px 20px">
        <span style="font-size:26px">💉</span>
        <div style="flex:1;min-width:180px"><div style="font-size:15px;font-weight:800;color:var(--opso-green-text,#2E7D14)">Focus GLP-1 · Wegovy · Mounjaro</div><div style="font-size:12px;color:var(--text3)">Blockbusters non remboursés · chaîne du froid · en forte croissance</div></div>
        <div style="text-align:right"><div style="font-size:22px;font-weight:900;color:var(--opso-green,#2F7D1A)">${fmt(_glpCA)}</div><div style="font-size:12px;font-weight:800;color:var(--opso-accent-dark,#8a8c10)">${(_glpCA / _totCA * 100).toFixed(0)}% du CA · ${Math.round(_glpQt).toLocaleString('fr')} u</div></div>
      </div>
    </div>` : '';

  document.getElementById('prod-content').innerHTML = `
    <div class="section-header">
      <div class="section-header-title">
        <div class="section-header-icon">💊</div>
        <div class="section-header-text">
          <h2>Analyse produits &amp; catégories</h2>
          <div class="section-header-sub">Tranches de prix, familles, accélérations et opportunités</div>
        </div>
      </div>
    </div>
    ${tranchesHero}
    ${glpBanner}
    ${familyKpis.length ? `
    <div class="kpi-grid fade-up" style="grid-template-columns:repeat(auto-fill,minmax(180px,1fr));margin-bottom:24px">
      ${familyKpiHtml}
    </div>` : ''}

    ${!sales.length ? emptyState('📊', 'Aucune donnée', 'Importez des fichiers Excel pour analyser votre portefeuille') : `
    <div class="card fade-up" style="margin-bottom:24px">
      <div class="card-header" style="flex-wrap:wrap;gap:12px">
        <div>
          <div class="card-title">${chartTitle}</div>
          <div class="card-subtitle">CA HT vs Marge · cliquez une famille pour zoomer${prodPharmaFilter !== 'tous' ? ' · ' + (state.pharmacies.find(p=>p.id===prodPharmaFilter)?.name||'') : ''}</div>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;align-items:center">
          <select onchange="prodPeriodFilter=this.value;prodTablePage=1;renderProduits()"
            style="padding:5px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);cursor:pointer">
            <option value="all">Toutes les périodes</option>
            ${allPeriods.map(p => { const [y,m] = p.split('-'); return `<option value="${p}" ${prodPeriodFilter===p?'selected':''}>${monthName(+m)} ${y}</option>`; }).join('')}
          </select>
          <select onchange="prodPharmaFilter=this.value;renderProduits()"
            style="padding:5px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);cursor:pointer">
            <option value="tous">Toutes les pharmacies</option>
            ${state.pharmacies.map(ph => `<option value="${ph.id}" ${prodPharmaFilter===ph.id?'selected':''}>${titleCase(ph.name)}</option>`).join('')}
          </select>
          ${chipsHtml}
          ${wmlChipHtml}
        </div>
      </div>
      <div class="card-body">
        ${chartProds.length
          ? '<div class="chart-wrap" style="height:300px"><canvas id="chart-produits-bar"></canvas></div>'
          : emptyState('💊', 'Aucun produit', 'Aucune donnée pour cette famille')}
      </div>
    </div>`}

    ${showTrend ? `
    <div class="card fade-up" style="margin-bottom:24px">
      <div class="card-header">
        <div>
          <div class="card-title">Évolution mensuelle du CA</div>
          <div class="card-subtitle">${trendMonths.length} période${trendMonths.length > 1 ? 's' : ''} · ${prodPharmaFilter === 'tous' ? 'toutes pharmacies' : (state.pharmacies.find(p=>p.id===prodPharmaFilter)?.name||'')}</div>
        </div>
      </div>
      <div class="card-body">
        <div class="chart-wrap" style="height:240px"><canvas id="chart-trend-line"></canvas></div>
      </div>
    </div>` : ''}

    ${accelRows.length ? `
    <div class="card fade-up" style="margin-bottom:24px">
      <div class="card-header">
        <div>
          <div class="card-title">Produits en accélération</div>
          <div class="card-subtitle">${monthName(acPM)} ${acPY} → ${monthName(acM)} ${acY} · CA ≥ 50 €</div>
        </div>
        <span style="font-size:10px;padding:3px 10px;border-radius:12px;background:rgba(0,229,160,.12);color:var(--green);font-weight:700">${accelRows.length} produit${accelRows.length > 1 ? 's' : ''}</span>
      </div>
      ${accelRows.map((r, i) => {
        const cat = CATS[r.cat] || CATS.mi;
        return `<div style="display:flex;align-items:center;gap:14px;padding:10px 20px;border-bottom:1px solid var(--border)">
          <div style="font-size:12px;font-weight:800;color:var(--text3);width:20px;text-align:right;flex-shrink:0">${i+1}</div>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.label}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">${fmt(r.prev)} → <span style="font-weight:700;color:var(--green)">${fmt(r.ca)}</span></div>
          </div>
          <span style="font-size:10px;padding:2px 8px;border-radius:8px;background:${cat.color}18;color:${cat.color};font-weight:700;flex-shrink:0">${cat.icon} ${cat.label}</span>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:14px;font-weight:800;color:var(--green)">+${fmt(r.delta)}</div>
            <div style="font-size:10px;color:var(--green);font-weight:700">▲ ${r.pct.toFixed(0)}%</div>
          </div>
        </div>`;
      }).join('')}
    </div>` : ''}

    ${declineRows.length ? `
    <div class="card fade-up" style="margin-bottom:24px;border-left:3px solid var(--rose)">
      <div class="card-header">
        <div>
          <div class="card-title">Produits en déclin</div>
          <div class="card-subtitle">${monthName(acPM)} ${acPY} → ${monthName(acM)} ${acY} · CA ≥ 50 € · baisse &gt; 10%</div>
        </div>
        <span style="font-size:10px;padding:3px 10px;border-radius:12px;background:rgba(255,77,109,.12);color:var(--rose);font-weight:700">${declineRows.length} produit${declineRows.length > 1 ? 's' : ''}</span>
      </div>
      ${declineRows.map((r, i) => {
        const cat = CATS[r.cat] || CATS.mi;
        return `<div style="display:flex;align-items:center;gap:14px;padding:10px 20px;border-bottom:1px solid var(--border)">
          <div style="font-size:12px;font-weight:800;color:var(--text3);width:20px;text-align:right;flex-shrink:0">${i+1}</div>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.label}</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px"><span style="font-weight:700;color:var(--rose)">${fmt(r.ca)}</span> vs ${fmt(r.prev)}</div>
          </div>
          <span style="font-size:10px;padding:2px 8px;border-radius:8px;background:${cat.color}18;color:${cat.color};font-weight:700;flex-shrink:0">${cat.icon} ${cat.label}</span>
          <div style="text-align:right;flex-shrink:0">
            <div style="font-size:14px;font-weight:800;color:var(--rose)">${fmt(r.delta)}</div>
            <div style="font-size:10px;color:var(--rose);font-weight:700">▼ ${Math.abs(r.pct).toFixed(0)}%</div>
          </div>
        </div>`;
      }).join('')}
    </div>` : ''}

    ${opps.length ? `
    <div class="card fade-up" style="margin-bottom:24px">
      <div class="card-header">
        <div>
          <div class="card-title">Opportunités sous-exploitées</div>
          <div class="card-subtitle">Produits IP à forte rotation nationale absents de votre portefeuille</div>
        </div>
        <span class="badge badge-blue" style="background:rgba(0,87,255,.12);color:var(--green)">${opps.length} produits</span>
      </div>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead><tr>
            <th>#</th><th>Désignation</th><th>Famille</th>
            <th style="text-align:right">Rot./pharma/mois</th>
            <th style="text-align:right">Prix IP HT</th>
            <th style="text-align:right">YoY Jan</th>
          </tr></thead>
          <tbody>${oppsHtml}</tbody>
        </table>
      </div>
    </div>` : ''}

    <!-- Table complète tous produits -->
    ${prodTableAll.length ? `
    <div class="card fade-up">
      <div class="card-header" style="flex-wrap:wrap;gap:10px">
        <div>
          <div class="card-title">Tous les produits — détail complet</div>
          <div class="card-subtitle">${prodTableAll.length} références · page ${prodTablePage}/${prodTableTotalPages}</div>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <input type="text" placeholder="Rechercher…" value="${prodTableQuery}"
            oninput="prodTableQuery=this.value;prodTablePage=1;renderProduits()"
            style="padding:5px 10px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text);width:160px">
          <button onclick="prodExportCSV()" style="padding:5px 10px;border-radius:8px;border:1.5px solid var(--border2);background:transparent;color:var(--text3);cursor:pointer;font-size:11px;font-weight:600">⬇ CSV</button>
        </div>
      </div>
      <div style="overflow-x:auto">
        <table class="data-table">
          <thead>
            <tr>
              <th style="cursor:pointer" onclick="prodTableSort='label';prodTableSortAsc=prodTableSort==='label'?!prodTableSortAsc:false;prodTablePage=1;renderProduits()">Désignation${sortIcon('label')}</th>
              <th>Famille</th>
              <th style="text-align:right;cursor:pointer" onclick="prodTableSort='ca';prodTableSortAsc=prodTableSort==='ca'?!prodTableSortAsc:false;prodTablePage=1;renderProduits()">CA HT${sortIcon('ca')}</th>
              <th style="text-align:right;cursor:pointer" onclick="prodTableSort='qte';prodTableSortAsc=prodTableSort==='qte'?!prodTableSortAsc:false;prodTablePage=1;renderProduits()">Qtés${sortIcon('qte')}</th>
              <th style="text-align:right;cursor:pointer" onclick="prodTableSort='pharmaCount';prodTableSortAsc=prodTableSort==='pharmaCount'?!prodTableSortAsc:false;prodTablePage=1;renderProduits()">Pharmas${sortIcon('pharmaCount')}</th>
              <th style="text-align:right">PU moyen</th>
              <th style="text-align:right;cursor:pointer;white-space:nowrap" onclick="prodTableSort='momPct';prodTableSortAsc=prodTableSort==='momPct'?!prodTableSortAsc:false;prodTablePage=1;renderProduits()">Tendance${sortIcon('momPct')}</th>
            </tr>
          </thead>
          <tbody>
            ${prodTableSlice.map((p, i) => {
              const cat = CATS[p.cat] || CATS.mi;
              const rank = (prodTablePage - 1) * PROD_TABLE_PER_PAGE + i + 1;
              const puMoyen = p.qte > 0 ? p.ca / p.qte : 0;
              const escapedLabel = (p.label||'').replace(/\\/g,'\\\\').replace(/'/g,"\\'");
              const wmlRowPop = wmlOppMap.get(nnP(p.label || '')) || 0;
              const wmlRowBadge = wmlRowPop > 0 ? `<span style="font-size:9px;padding:1px 5px;border-radius:4px;background:rgba(0,229,160,.12);color:var(--mint);font-weight:700;margin-left:4px;white-space:nowrap">📦×${wmlRowPop}</span>` : '';
              const momBadge = p.momPct !== null
                ? `<span style="font-size:10px;font-weight:700;padding:2px 6px;border-radius:4px;background:${p.momPct >= 0 ? 'rgba(0,229,160,.12)' : 'rgba(255,77,109,.12)'};color:${p.momPct >= 0 ? 'var(--green)' : 'var(--rose)'}">${p.momPct >= 0 ? '▲' : '▼'} ${Math.abs(p.momPct).toFixed(1)}%</span>`
                : `<span style="color:var(--text3);font-size:10px">—</span>`;
              return `<tr onclick="showProductBreakdown('${escapedLabel}')" style="cursor:pointer" onmouseover="this.style.background='var(--bg2)'" onmouseout="this.style.background=''">
                <td style="font-size:12px">
                  <span style="color:var(--text3);font-size:11px;margin-right:6px">${rank}</span>
                  ${p.label}${wmlRowBadge}
                </td>
                <td><span style="font-size:10px;padding:1px 5px;border-radius:4px;background:${cat.color}18;color:${cat.color};font-weight:700">${cat.icon}</span></td>
                <td class="td-num" style="text-align:right;font-weight:700">${fmt(p.ca)}</td>
                <td class="td-num" style="text-align:right">${fmtNum(Math.round(p.qte))}</td>
                <td class="td-num" style="text-align:right">${p.pharmaCount}</td>
                <td class="td-num" style="text-align:right;color:var(--text3)">${fmtP(puMoyen)}</td>
                <td style="text-align:right;white-space:nowrap">${momBadge}</td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>
      ${prodTableTotalPages > 1 ? `
      <div style="display:flex;justify-content:center;align-items:center;gap:8px;padding:14px">
        ${prodTablePage > 1 ? `<button onclick="prodTablePage--;renderProduits()" style="padding:5px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:12px">← Préc</button>` : ''}
        <span style="font-size:12px;color:var(--text3)">Page ${prodTablePage} / ${prodTableTotalPages}</span>
        ${prodTablePage < prodTableTotalPages ? `<button onclick="prodTablePage++;renderProduits()" style="padding:5px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:12px">Suiv →</button>` : ''}
      </div>` : ''}
    </div>` : ''}
  `;

  if (showTrend) {
    setTimeout(() => {
      const tCtx = document.getElementById('chart-trend-line');
      if (!tCtx) return;
      if (state.charts['trend-line']) state.charts['trend-line'].destroy();
      const monthLabels = trendMonths.map(k => {
        const [y, m] = k.split('-');
        return monthName(parseInt(m)) + ' ' + y;
      });
      state.charts['trend-line'] = new Chart(tCtx, {
        type: 'line',
        data: {
          labels: monthLabels,
          datasets: [
            {
              label: 'CA HT',
              data: trendMonths.map(k => +monthMap[k].ca.toFixed(2)),
              borderColor: getOpsoChartColor(0),
              backgroundColor: getOpsoChartColorPale(0),
              borderWidth: 2.5,
              fill: true,
              tension: 0.35,
              pointRadius: 4,
              pointBackgroundColor: getOpsoChartColor(0),
            },
          ]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: c => ' ' + fmt(c.parsed.y) } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: '#64748B', font: { size: 11 } } },
            y: { grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => fmt(v) } },
          }
        }
      });
    }, 50);
  }

  if (chartProds.length && sales.length) {
    setTimeout(() => {
      const ctx = document.getElementById('chart-produits-bar');
      if (!ctx) return;
      if (state.charts['produits-bar']) state.charts['produits-bar'].destroy();
      const sorted = [...chartProds].sort((a, b) => a.ca - b.ca);
      state.charts['produits-bar'] = new Chart(ctx, {
        type: 'bar',
        data: {
          labels: sorted.map(p => p.name.length > 38 ? p.name.slice(0, 38) + '…' : p.name),
          datasets: [
            { label: 'CA HT', data: sorted.map(p => +p.ca.toFixed(2)), backgroundColor: chartColor + 'BB', borderColor: chartColor, borderWidth: 2, borderRadius: 5 },
            { label: 'Marge', data: sorted.map(p => +p.marge.toFixed(2)), backgroundColor: getOpsoChartColor(2) + 'BB', borderColor: getOpsoChartColor(2), borderWidth: 2, borderRadius: 5 },
          ]
        },
        options: {
          indexAxis: 'y',
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { position: 'top', labels: { color: '#64748B', font: { size: 11 }, boxWidth: 12 } },
            tooltip: { callbacks: { label: c => ' ' + fmt(c.parsed.x) } }
          },
          scales: {
            x: { grid: { color: 'rgba(0,0,0,.06)' }, ticks: { color: '#64748B', font: { size: 11 }, callback: v => fmt(v) } },
            y: { grid: { display: false }, ticks: { color: '#0F172A', font: { size: 11 } } },
          },
          onClick(evt, elements) {
            if (!elements.length) return;
            const name = sorted[elements[0].index].name;
            showProductBreakdown(name);
          }
        }
      });
      ctx.style.cursor = 'pointer';
    }, 50);
  }
}

function prodExportCSV() {
  const rawSales = getSales();
  const sales = prodPharmaFilter === 'tous' ? rawSales : rawSales.filter(s => s.pharmacyId === prodPharmaFilter);
  const prodMap = {};
  for (const s of sales) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!prodMap[k]) prodMap[k] = { label: s.artDesignation, ca: 0, qte: 0, cat: classifyProduct(s), pharmas: new Set() };
    prodMap[k].ca  += s.mntNetHt;
    prodMap[k].qte += s.qte;
    prodMap[k].pharmas.add(s.pharmacyId);
  }
  let data = Object.values(prodMap).map(p => ({ ...p, froid: isFroid({ artDesignation: p.label }) }));
  if (prodFamille !== 'tous') {
    if (prodFamille === 'froid') data = data.filter(p => p.froid);
    else data = data.filter(p => p.cat === prodFamille);
  }
  if (prodTableQuery) {
    const q2 = prodTableQuery.toLowerCase();
    data = data.filter(p => p.label.toLowerCase().includes(q2));
  }
  data.sort((a, b) => b.ca - a.ca);
  // Compute momentum for CSV
  const allSalesRawCsv = getSales();
  const { year: csvY, month: csvM } = getCurrentPeriod(allSalesRawCsv);
  const { year: csvPY, month: csvPM } = getPrevPeriod(csvY, csvM);
  const csvCur  = csvY  ? getSales({ year: csvY,  month: csvM  }) : [];
  const csvPrev = csvPY ? getSales({ year: csvPY, month: csvPM }) : [];
  const csvCurMap = {}, csvPrevMap = {};
  for (const s of csvCur)  { const k = (s.artDesignation||'').trim().toUpperCase(); if (k) csvCurMap[k]  = (csvCurMap[k]  || 0) + s.mntNetHt; }
  for (const s of csvPrev) { const k = (s.artDesignation||'').trim().toUpperCase(); if (k) csvPrevMap[k] = (csvPrevMap[k] || 0) + s.mntNetHt; }
  const pharmaLabel = prodPharmaFilter === 'tous' ? 'Toutes' : (state.pharmacies.find(p => p.id === prodPharmaFilter)?.name || '');
  const header = ['Désignation','Famille','CA HT','Qtés','Nb Pharmacies','PU Moyen HT','Tendance M/M-1'];
  const rows = data.map(p => {
    const cat = CATS[p.cat] || CATS.mi;
    const pu = p.qte > 0 ? p.ca / p.qte : 0;
    const nk = p.label.trim().toUpperCase();
    const cCa = csvCurMap[nk] || 0, pCa = csvPrevMap[nk] || 0;
    const mom = (cCa > 0 && pCa > 0) ? ((cCa - pCa) / pCa * 100).toFixed(1) + '%' : '';
    return [
      `"${p.label.replace(/"/g,'""')}"`,
      cat.label,
      String(p.ca.toFixed(2)).replace('.',','),
      String(Math.round(p.qte)),
      p.pharmas.size,
      String(pu.toFixed(4)).replace('.',','),
      mom,
    ];
  });
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `produits_${pharmaLabel.replace(/\s+/g,'_')}_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${data.length} produits`, 'success');
}

// ── PRODUCT BREAKDOWN MODAL ───────────────────
function showProductBreakdown(productName) {
  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const pn = nn(productName);
  const allS = getSales();
  const prodSales = allS.filter(s => nn(s.artDesignation) === pn);
  if (!prodSales.length) return;

  // By pharmacy
  const byPharma = {};
  for (const s of prodSales) {
    const ph = state.pharmacies.find(p => p.id === s.pharmacyId);
    const k = s.pharmacyId;
    if (!byPharma[k]) byPharma[k] = { name: ph?.name || 'Inconnu', color: ph?.color || '#555', ca: 0, qte: 0 };
    byPharma[k].ca  += s.mntNetHt;
    byPharma[k].qte += s.qte;
  }
  const pharmaRows = Object.values(byPharma).sort((a, b) => b.ca - a.ca);
  const totalCa = pharmaRows.reduce((s, r) => s + r.ca, 0);
  const maxCa   = pharmaRows[0]?.ca || 1;

  // By month
  const byMonth = {};
  for (const s of prodSales) {
    const k = `${s.year}-${String(s.month).padStart(2,'0')}`;
    if (!byMonth[k]) byMonth[k] = 0;
    byMonth[k] += s.mntNetHt;
  }
  const monthKeys = Object.keys(byMonth).sort();

  // Benchmark match
  const bench = typeof BENCHMARK !== 'undefined'
    ? BENCHMARK.find(b => nn(b.designation) === pn)
    : null;

  const existing = document.getElementById('prod-breakdown-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'prod-breakdown-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:20px;width:100%;max-width:700px;max-height:88vh;overflow-y:auto;box-shadow:0 32px 100px rgba(0,0,0,.4)">
      <!-- Header -->
      <div style="padding:20px 24px 16px;border-bottom:1px solid var(--border);display:flex;align-items:flex-start;justify-content:space-between;gap:12px">
        <div>
          <div style="font-size:16px;font-weight:800;color:var(--text);line-height:1.3">${productName}</div>
          <div style="font-size:12px;color:var(--text3);margin-top:4px">${pharmaRows.length} pharmacie${pharmaRows.length > 1 ? 's' : ''} · CA total ${fmt(totalCa)}</div>
        </div>
        <button onclick="closeAccessibleModal(document.getElementById('prod-breakdown-modal'))" aria-label="Fermer"
          style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:16px;color:var(--text2);display:flex;align-items:center;justify-content:center;flex-shrink:0">✕</button>
      </div>
      <!-- Body -->
      <div style="padding:20px 24px">
        <!-- CA par pharmacie -->
        <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">CA par pharmacie</div>
        ${pharmaRows.map(r => `
          <div style="margin-bottom:12px">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:4px">
              <div style="display:flex;align-items:center;gap:6px">
                <span style="width:8px;height:8px;border-radius:50%;background:${r.color};flex-shrink:0"></span>
                <span style="font-size:13px;font-weight:600;color:var(--text)">${r.name}</span>
              </div>
              <div style="text-align:right">
                <span style="font-size:13px;font-weight:700;color:var(--text)">${fmt(r.ca)}</span>
                <span style="font-size:11px;color:var(--text3);margin-left:6px">${fmtNum(Math.round(r.qte))} u</span>
              </div>
            </div>
            <div style="height:6px;border-radius:3px;background:var(--border);overflow:hidden">
              <div style="height:100%;width:${(r.ca / maxCa * 100).toFixed(0)}%;background:${r.color};border-radius:3px"></div>
            </div>
          </div>`).join('')}

        <!-- Évolution mensuelle Chart.js -->
        ${monthKeys.length > 1 ? `
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border)">
          <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">Évolution mensuelle (CA)</div>
          <div style="position:relative;height:160px"><canvas id="prod-breakdown-chart"></canvas></div>
        </div>` : ''}

        <!-- Benchmark data -->
        ${bench ? `
        <div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border)">
          <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:10px">Données marché (Ameli / IP)</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:10px;margin-bottom:10px">
            ${bench.ip_qty ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:var(--green)">${fmtNum(bench.ip_qty)}</div><div style="font-size:10px;color:var(--text3)">Qté IP</div></div>` : ''}
            ${bench.ip_ca ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:var(--green)">${fmt(bench.ip_ca)}</div><div style="font-size:10px;color:var(--text3)">CA IP</div></div>` : ''}
            ${bench.rot_pharma_jan26 ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:var(--amber)">${bench.rot_pharma_jan26.toFixed(1)}</div><div style="font-size:10px;color:var(--text3)">Rot./pharma</div></div>` : ''}
            ${bench.prix_ip ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:var(--green)">${fmtP(bench.prix_ip)}</div><div style="font-size:10px;color:var(--text3)">Prix IP</div></div>` : ''}
            ${bench.yoy_jan != null ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:${bench.yoy_jan >= 0 ? 'var(--green)' : 'var(--rose)'}">${bench.yoy_jan >= 0 ? '+' : ''}${bench.yoy_jan.toFixed(1)}%</div><div style="font-size:10px;color:var(--text3)">YoY jan.</div></div>` : ''}
            ${bench.has_ameli && bench.ameli_total ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:15px;font-weight:800;color:var(--text)">${fmtNum(bench.ameli_total)}</div><div style="font-size:10px;color:var(--text3)">Boîtes Ameli total</div></div>` : ''}
          </div>
          ${bench.offre_ip ? `<div style="padding:10px 14px;background:rgba(0,87,255,.08);border:1px solid rgba(0,87,255,.2);border-radius:10px;font-size:12px;font-weight:600;color:var(--green)">🎁 Offre IP : ${bench.offre_ip}</div>` : ''}
        </div>` : ''}
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);

  // Draw Chart.js line chart for monthly evolution
  if (monthKeys.length > 1) {
    setTimeout(() => {
      const cvs = document.getElementById('prod-breakdown-chart');
      if (!cvs) return;
      const labels = monthKeys.map(k => { const [y, m] = k.split('-'); return monthName(+m).slice(0,3) + ' ' + y; });
      const vals   = monthKeys.map(k => +(byMonth[k] || 0).toFixed(2));
      new Chart(cvs, {
        type: 'line',
        data: {
          labels,
          datasets: [{
            data: vals,
            borderColor: getOpsoChartColor(0),
            backgroundColor: getOpsoChartColorPale(0),
            borderWidth: 2,
            pointRadius: 4,
            pointBackgroundColor: getOpsoChartColor(0),
            fill: true,
            tension: 0.35,
          }],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => fmt(ctx.parsed.y) } } },
          scales: {
            x: { ticks: { color: '#888', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,.05)' } },
            y: { ticks: { color: '#888', font: { size: 10 }, callback: v => fmt(v) }, grid: { color: 'rgba(255,255,255,.05)' } },
          },
        },
      });
    }, 50);
  }
}

// ── IMPORT ────────────────────────────────────
let pendingFiles = [];

function renderImport() {
  const recentImports = [...state.imports].sort((a,b) => new Date(b.importedAt) - new Date(a.importedAt)).slice(0, 20);

  const allSalesRaw = getSales();
  const periodRaw = getCurrentPeriod(allSalesRaw);
  const curY = periodRaw.year  || new Date().getFullYear();
  const curM = periodRaw.month || (new Date().getMonth() + 1);

  const totalPharmas = state.pharmacies.length;
  const coveredPharmaIds = new Set(
    state.imports.filter(i => i.year === curY && i.month === curM).map(i => i.pharmacyId)
  );
  const coveredCount = state.pharmacies.filter(p => coveredPharmaIds.has(p.id)).length;
  const coveragePct = totalPharmas > 0 ? Math.round(coveredCount / totalPharmas * 100) : 0;
  const coverageColor = coveragePct >= 80 ? 'var(--green)' : coveragePct >= 50 ? 'var(--amber)' : 'var(--rose)';

  const lastImport = recentImports[0];
  const lastImportDate = lastImport
    ? new Date(lastImport.importedAt).toLocaleDateString('fr-FR', {day:'2-digit', month:'long', year:'numeric'})
    : '—';

  const last6Months = [];
  for (let i = 5; i >= 0; i--) {
    let m = curM - i; let y = curY;
    while (m <= 0) { m += 12; y--; }
    last6Months.push({ year: y, month: m });
  }
  const monthShort = m => ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'][m-1];

  const matrixHtml = totalPharmas > 0 ? `
    <div style="overflow-x:auto">
      <table style="border-collapse:collapse;width:100%">
        <thead>
          <tr>
            <th style="text-align:left;padding:8px 12px;font-size:12px;color:var(--text3);font-weight:500;border-bottom:1px solid var(--border2)">Pharmacie</th>
            ${last6Months.map(p => `<th style="text-align:center;padding:8px 12px;font-size:12px;color:var(--text3);font-weight:500;border-bottom:1px solid var(--border2);white-space:nowrap">${monthShort(p.month)} ${String(p.year).slice(2)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${state.pharmacies.map(ph => `
            <tr>
              <td style="padding:8px 12px;font-size:13px;font-weight:500;color:var(--text);display:flex;align-items:center;gap:8px;border-bottom:1px solid var(--border)">
                <span style="width:8px;height:8px;border-radius:50%;background:${ph.color};flex-shrink:0"></span>${titleCase(ph.name)}
              </td>
              ${last6Months.map(p => {
                const has = state.imports.some(i => i.pharmacyId === ph.id && i.year === p.year && i.month === p.month);
                return `<td style="text-align:center;padding:8px 12px;border-bottom:1px solid var(--border)">
                  ${has
                    ? `<span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:var(--green);box-shadow:0 0 6px var(--green)" title="Importé"></span>`
                    : `<span style="display:inline-block;width:16px;height:16px;border-radius:50%;background:var(--bg3);border:1px solid var(--border2)" title="Manquant"></span>`}
                </td>`;
              }).join('')}
            </tr>`).join('')}
        </tbody>
      </table>
    </div>` : '';

  const missingPharmas = state.pharmacies.filter(p => !coveredPharmaIds.has(p.id));
  const alertesHtml = totalPharmas > 0 ? (
    missingPharmas.length === 0
      ? `<div style="padding:14px 20px;background:rgba(0,229,160,.08);border-radius:var(--rs);border:1px solid rgba(0,229,160,.2);font-size:13px;color:var(--green)">✅ Toutes les pharmacies sont couvertes ce mois</div>`
      : `<div class="alert-feed">${missingPharmas.map(ph => `
          <div class="alert-item">
            <div class="alert-icon" style="background:rgba(255,77,109,.1);color:var(--rose)">⚠</div>
            <div class="alert-body">
              <div class="alert-title">${titleCase(ph.name)}</div>
              <div class="alert-sub">Aucun import pour ${monthName(curM)} ${curY}</div>
            </div>
          </div>`).join('')}
        </div>`
  ) : '';

  document.getElementById('import-content').innerHTML = `
    <div class="fade-up">
      <div class="section-header">
        <div class="section-header-title">
          <div class="section-header-icon">📥</div>
          <div class="section-header-text">
            <h2>Collecte de données</h2>
            <div class="section-header-sub">Suivi de la couverture et import des fichiers Excel</div>
          </div>
        </div>
      </div>

      <div class="kpi-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:24px">
        <div class="kpi-card kc-g">
          <div class="kpi-icon">🏥</div>
          <div class="kpi-value">${coveredCount} / ${totalPharmas}</div>
          <div class="kpi-label">Pharmacies couvertes ce mois</div>
        </div>
        <div class="kpi-card" style="background:var(--glass2)">
          <div class="kpi-icon" style="color:${coverageColor}">📊</div>
          <div class="kpi-value" style="color:${coverageColor}">${coveragePct}%</div>
          <div class="kpi-label">Couverture ${monthName(curM)} ${curY}</div>
          <div style="margin-top:10px;height:6px;border-radius:3px;background:var(--bg3);overflow:hidden">
            <div style="height:100%;width:${coveragePct}%;background:${coverageColor};transition:width .4s"></div>
          </div>
        </div>
        <div class="kpi-card kc-b">
          <div class="kpi-icon">📅</div>
          <div class="kpi-value" style="font-size:16px">${lastImportDate}</div>
          <div class="kpi-label">Dernière collecte</div>
        </div>
      </div>

      ${totalPharmas > 0 ? `
      <div class="card fade-up" style="margin-bottom:24px">
        <div class="card-header">
          <div>
            <div class="card-title">Matrice de couverture</div>
            <div class="card-subtitle">6 derniers mois — rond vert = import reçu, rond gris = manquant</div>
          </div>
        </div>
        ${matrixHtml}
      </div>` : emptyState('🏥','Aucune pharmacie','Importez un premier fichier pour démarrer')}

      ${totalPharmas > 0 ? `
      <div class="card fade-up" style="margin-bottom:24px">
        <div class="card-header">
          <div>
            <div class="card-title">Pharmacies manquantes ce mois</div>
            <div class="card-subtitle">${monthName(curM)} ${curY} — pharmacies sans import reçu</div>
          </div>
          ${missingPharmas.length > 0 ? `<span class="badge badge-rose">${missingPharmas.length} manquant${missingPharmas.length>1?'s':''}</span>` : ''}
        </div>
        <div style="padding:12px 20px">${alertesHtml}</div>
      </div>` : ''}

      <div class="card fade-up" style="margin-bottom:24px">
        <div class="card-header">
          <div class="card-title">Importer des fichiers</div>
          <div class="card-subtitle">Glissez vos fichiers Excel (.xlsx, .xls) — la pharmacie est détectée automatiquement</div>
        </div>
        <div style="padding:20px">
          <div class="import-zone" id="import-zone" onclick="document.getElementById('file-input').click()" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleDrop(event)">
            <input type="file" id="file-input" accept=".xlsx,.xls" multiple onchange="handleFiles(this.files)">
            <div class="import-zone-icon">📂</div>
            <div class="import-zone-title">Glissez vos fichiers ici</div>
            <div class="import-zone-sub">Formats acceptés : <code style="background:var(--bg3);padding:2px 6px;border-radius:4px">WML_MM_YYYY.xlsx</code> (multi-pharmacies) ou <code style="background:var(--bg3);padding:2px 6px;border-radius:4px">Phie de la republique 04 26.xlsx</code> (mono-pharmacie)</div>
          </div>
          <div id="pending-list" class="import-list" style="${pendingFiles.length ? '' : 'display:none'}"></div>
        </div>
      </div>

      ${recentImports.length ? `
      <div class="card fade-up">
        <div class="card-header">
          <div class="card-title">Historique des imports</div>
          <div class="card-subtitle">20 derniers imports</div>
        </div>
        <table class="data-table">
          <thead><tr><th>Fichier</th><th>Pharmacie</th><th>Période</th><th>Date import</th><th></th></tr></thead>
          <tbody>
            ${recentImports.map(imp => {
              const ph = state.pharmacies.find(p => p.id === imp.pharmacyId);
              return `<tr>
                <td class="td-name" style="font-size:12px;max-width:180px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${imp.filename}</td>
                <td><span style="display:flex;align-items:center;gap:6px"><span style="width:8px;height:8px;border-radius:50%;background:${ph?.color||'#555'}"></span>${ph?.name||'?'}</span></td>
                <td class="td-num">${imp.month ? monthName(imp.month)+' '+imp.year : '—'}</td>
                <td style="color:var(--text3);font-size:12px">${new Date(imp.importedAt).toLocaleDateString('fr-FR',{day:'2-digit',month:'short',year:'numeric'})}</td>
                <td style="display:flex;gap:5px;align-items:center">
                  ${imp.filePath ? `<button class="btn btn-ghost" style="color:var(--green);border-color:rgba(0,87,255,.3);padding:3px 8px;font-size:11px" onclick="downloadImportFile('${imp.filePath}')" title="Télécharger Excel original">⬇</button>` : ''}
                  <button class="btn btn-ghost" style="color:var(--rose);border-color:rgba(220,38,38,.2);padding:3px 10px;font-size:11px" onclick="deleteImportFromHistory('${imp.id}','${imp.pharmacyId}')">🗑</button>
                </td>
              </tr>`;
            }).join('')}
          </tbody>
        </table>
      </div>` : ''}
    </div>
  `;
}

function handleDrop(e) {
  e.preventDefault();
  document.getElementById('import-zone').classList.remove('drag-over');
  handleFiles(e.dataTransfer.files);
}

async function handleFiles(files) {
  const list = document.getElementById('pending-list');
  if (!list) return;
  list.style.display = 'flex';

  for (const file of Array.from(files)) {
    if (!file.name.match(/\.(xlsx|xls)$/i)) { showToast('Format non supporté : ' + file.name, 'error'); continue; }
    const itemId = 'imp-' + Math.random().toString(36).slice(2);
    list.insertAdjacentHTML('beforeend', `
      <div class="import-item" id="${itemId}">
        <div class="import-item-icon">📄</div>
        <div class="import-item-info">
          <div class="import-item-name">${file.name}</div>
          <div class="import-item-meta">Traitement en cours...</div>
        </div>
        <div class="import-item-status status-pending">En attente</div>
      </div>
    `);

    const result = await importFile(file);
    const item = document.getElementById(itemId);
    if (!item) continue;

    if (result.ok) {
      if (result.isMulti) {
        // Multi-pharmacy WML result
        const periode = result.month ? monthName(result.month) + ' ' + result.year : 'Période inconnue';
        item.querySelector('.import-item-meta').textContent =
          `${result.pharmacies.length} pharmacies · ${periode} · ${result.totalLines} lignes`;
        item.querySelector('.import-item-status').className = 'import-item-status status-ok';
        item.querySelector('.import-item-status').textContent = '✓ Importé';
        // Add navigation shortcuts after the item
        item.insertAdjacentHTML('afterend', `
          <div style="text-align:center;margin:4px 0">
            <button class="btn btn-primary" onclick="navigate('dashboard')" style="font-size:12px;padding:6px 16px">→ Voir le dashboard</button>
            <button class="btn btn-ghost" onclick="navigate('pharmacies')" style="font-size:12px;padding:6px 16px;margin-left:8px">→ Voir les pharmacies</button>
          </div>
        `);
        showToast(`${result.pharmacies.length} pharmacies · ${result.totalLines} lignes importées`, 'success');
      } else {
        // Calcul CA / Marge / Taux sur les lignes fraîchement importées
        const impSales = state.sales.filter(s =>
          s.pharmacyId === result.pharma.id && s.month === result.month && s.year === result.year);
        const impCA    = sumCA(impSales);
        const impMarge = sumMarge(impSales);
        const impTaux  = margePct(impSales);
        const periode  = result.month ? monthName(result.month) + ' ' + result.year : 'Période inconnue';
        item.querySelector('.import-item-meta').textContent =
          `${result.pharma.name} · ${periode} · ${result.count} lignes · CA: ${fmt(impCA)} · Marge: ${fmt(impMarge)} · Taux: ${impTaux.toFixed(1)}%`;
        item.querySelector('.import-item-status').className = 'import-item-status status-ok';
        item.querySelector('.import-item-status').textContent = '✓ Importé';
        showToast(`${result.pharma.name} importée — ${result.count} lignes`, 'success');
      }
    } else {
      item.querySelector('.import-item-meta').textContent = result.error;
      item.querySelector('.import-item-status').className = 'import-item-status status-err';
      item.querySelector('.import-item-status').textContent = '✗ Erreur';
      showToast(result.error, 'error');
    }
  }
  // Refresh nav badge
  updateNavBadge();
}

// ── OBJECTIFS ─────────────────────────────────
const OBJ_KEY = 'ip_crm_objectives_v2';

function loadObjectives() {
  try { return JSON.parse(localStorage.getItem(OBJ_KEY) || '{}'); } catch { return {}; }
}

function saveObjectives(obj) {
  localStorage.setItem(OBJ_KEY, JSON.stringify(obj));
}

function setObjectiveTarget(pharmacyId, year, month, value) {
  const obj = loadObjectives();
  const k = `${pharmacyId}_${year}_${month}`;
  obj[k] = value > 0 ? value : undefined;
  if (obj[k] === undefined) delete obj[k];
  saveObjectives(obj);
  renderObjectifs();
}

function renderObjectifs() {
  const allSales = getSales();
  let { year: curY, month: curM } = getCurrentPeriod(allSales.length ? allSales : getSales());
  if (!curY) { curY = new Date().getFullYear(); curM = new Date().getMonth() + 1; }
  const objectives = loadObjectives();

  // Build 6-month range
  const months = [];
  for (let i = 5; i >= 0; i--) {
    let m = curM - i; let y = curY;
    while (m <= 0) { m += 12; y--; }
    months.push({ year: y, month: m });
  }

  // Per-pharmacy data
  const pharmaData = state.pharmacies.map(ph => {
    const rows = months.map(({ year, month }) => {
      const k = `${ph.id}_${year}_${month}`;
      const target = objectives[k] || 0;
      const actual = getSales({ pharmacyId: ph.id, year, month }).reduce((s, x) => s + x.mntNetHt, 0);
      return { year, month, target, actual, pct: target > 0 ? Math.min(actual / target * 100, 120) : null };
    });
    return { ph, rows };
  });

  // Global totals per month
  const globalRows = months.map(({ year, month }) => {
    const totalTarget = state.pharmacies.reduce((s, ph) => s + (objectives[`${ph.id}_${year}_${month}`] || 0), 0);
    const totalActual = getSales({ year, month }).reduce((s, x) => s + x.mntNetHt, 0);
    return { year, month, target: totalTarget, actual: totalActual, pct: totalTarget > 0 ? Math.min(totalActual / totalTarget * 100, 120) : null };
  });

  const monthShort = m => ['Jan','Fév','Mar','Avr','Mai','Jun','Jul','Aoû','Sep','Oct','Nov','Déc'][m-1];

  const tableHtml = `
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;min-width:700px">
        <thead>
          <tr style="border-bottom:2px solid var(--border2)">
            <th style="padding:10px 16px;text-align:left;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;white-space:nowrap">Pharmacie</th>
            ${months.map(({ year, month }) => `
              <th style="padding:10px 10px;text-align:center;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;white-space:nowrap">${monthShort(month)} ${String(year).slice(2)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>
          ${pharmaData.map(({ ph, rows }) => `
            <tr style="border-bottom:1px solid var(--border)">
              <td style="padding:12px 16px;min-width:150px">
                <div style="display:flex;align-items:center;gap:8px">
                  <span style="width:8px;height:8px;border-radius:50%;background:${ph.color};flex-shrink:0"></span>
                  <span style="font-size:13px;font-weight:600;color:var(--text)">${titleCase(ph.name)}</span>
                </div>
              </td>
              ${rows.map(r => {
                const isCur = r.year === curY && r.month === curM;
                const objKey = `${ph.id}_${r.year}_${r.month}`;
                const color = r.pct === null ? 'var(--text3)' : r.pct >= 100 ? 'var(--green)' : r.pct >= 70 ? 'var(--amber)' : 'var(--rose)';
                return `<td style="padding:8px 10px;text-align:center;${isCur?'background:rgba(0,87,255,.04);':''}" title="${r.target > 0 ? fmt(r.actual)+' / obj. '+fmt(r.target) : 'Pas d\'objectif'}">
                  <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
                    ${r.actual > 0 ? `<span style="font-size:12px;font-weight:700;color:${color}">${fmt(r.actual)}</span>` : `<span style="font-size:11px;color:var(--text3)">—</span>`}
                    ${r.pct !== null ? `
                      <div style="width:48px;height:4px;border-radius:2px;background:var(--border);overflow:hidden">
                        <div style="height:100%;width:${Math.min(r.pct, 100).toFixed(0)}%;background:${color};border-radius:2px"></div>
                      </div>
                      <span style="font-size:10px;color:${color};font-weight:600">${r.pct.toFixed(0)}%</span>` : ''}
                    <input type="number" min="0" step="500" value="${r.target || ''}" placeholder="Objectif"
                      onblur="setObjectiveTarget('${ph.id}',${r.year},${r.month},+this.value)"
                      onkeydown="if(event.key==='Enter')this.blur()"
                      style="width:64px;padding:3px 4px;border-radius:6px;border:1px solid var(--border2);background:transparent;font-size:10px;color:var(--text3);text-align:center;font-family:inherit">
                  </div>
                </td>`;
              }).join('')}
            </tr>`).join('')}
          <!-- Total row -->
          <tr style="background:var(--glass2);font-weight:700">
            <td style="padding:12px 16px;font-size:13px;font-weight:700;color:var(--text)">Total secteur</td>
            ${globalRows.map(r => {
              const color = r.pct === null ? 'var(--green)' : r.pct >= 100 ? 'var(--green)' : r.pct >= 70 ? 'var(--amber)' : 'var(--rose)';
              return `<td style="padding:12px 10px;text-align:center">
                <div style="display:flex;flex-direction:column;align-items:center;gap:4px">
                  <span style="font-size:13px;font-weight:800;color:${color}">${r.actual > 0 ? fmt(r.actual) : '—'}</span>
                  ${r.target > 0 ? `<span style="font-size:10px;color:var(--text3)">/ ${fmt(r.target)}</span>` : ''}
                  ${r.pct !== null ? `<span style="font-size:10px;color:${color};font-weight:700">${r.pct.toFixed(0)}%</span>` : ''}
                </div>
              </td>`;
            }).join('')}
          </tr>
        </tbody>
      </table>
    </div>`;

  // Progress cards for current month
  const curMonthCards = pharmaData.map(({ ph, rows }) => {
    const r = rows[rows.length - 1];
    if (!r.target && !r.actual) return '';
    const pct = r.pct ?? 0;
    const color = r.pct === null ? 'var(--opso-green)' : pct >= 100 ? 'var(--opso-green)' : pct >= 70 ? 'var(--opso-warning)' : 'var(--opso-danger)';
    const progressClass = r.pct === null ? '' : pct >= 100 ? '' : pct >= 70 ? 'warning' : 'danger';
    let statusPill = '';
    if (r.target > 0) {
      if (pct >= 100) statusPill = `<span class="pill" style="background:rgba(87,174,49,.12);color:var(--opso-green-dark)">✓ Atteint</span>`;
      else if (pct >= 70) statusPill = `<span class="pill" style="background:rgba(184,115,12,.12);color:var(--opso-warning)">En cours</span>`;
      else statusPill = `<span class="pill" style="background:rgba(183,56,56,.10);color:var(--opso-danger)">À risque</span>`;
    }
    return `<div style="background:var(--glass2);border-radius:16px;padding:16px 20px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:12px;justify-content:space-between">
        <div style="display:flex;align-items:center;gap:8px;min-width:0">
          <span style="width:8px;height:8px;border-radius:50%;background:${ph.color};flex-shrink:0"></span>
          <span style="font-size:12px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${titleCase(ph.name)}</span>
        </div>
        ${statusPill}
      </div>
      <div style="font-size:24px;font-weight:900;color:${color};margin-bottom:4px">${fmt(r.actual)}</div>
      ${r.target > 0 ? `
        <div style="font-size:11px;color:var(--text3);margin-bottom:10px">/ objectif ${fmt(r.target)}</div>
        <div class="progress" style="height:6px">
          <div class="progress-bar ${progressClass}" style="width:${Math.min(pct,100).toFixed(0)}%"></div>
        </div>
        <div style="font-size:11px;color:${color};font-weight:700;margin-top:6px">${pct.toFixed(1)}% atteint</div>
        ${r.actual < r.target ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${fmt(r.target - r.actual)} restant</div>` : `<div style="font-size:11px;color:var(--opso-green);margin-top:2px">Objectif dépassé ✓</div>`}
      ` : `<div style="font-size:11px;color:var(--text3)">Pas d'objectif défini</div>`}
    </div>`;
  }).filter(Boolean).join('');

  // Sector KPIs for current month
  const curMonthGlobal = globalRows[globalRows.length - 1];
  const sectorTotalActual = curMonthGlobal ? curMonthGlobal.actual : 0;
  const sectorTotalTarget = curMonthGlobal ? curMonthGlobal.target : 0;
  const sectorPct = sectorTotalTarget > 0 ? (sectorTotalActual / sectorTotalTarget * 100) : null;
  const nbObjectifsDefinis = Object.values(objectives).filter(v => v > 0).length;
  const hasAnyObjective = nbObjectifsDefinis > 0;

  // Empty state if no objectives are defined at all
  const objectivesEmptyHtml = !hasAnyObjective ? `
    <div class="empty-state">
      <div class="empty-state-icon">🎯</div>
      <div class="empty-state-title">Aucun objectif défini</div>
      <div class="empty-state-sub">Définis des objectifs mensuels par pharmacie depuis leur fiche détaillée pour suivre la performance.</div>
      <div class="empty-state-action">
        <button class="pill pill-clickable" onclick="navigate('pharmacies')">Voir les pharmacies →</button>
      </div>
    </div>` : '';

  document.getElementById('objectifs-content').innerHTML = `
    <div class="fade-up">
      <!-- Section header -->
      <div class="section-header">
        <div class="section-header-title">
          <div class="section-header-icon">🎯</div>
          <div class="section-header-text">
            <h2>Objectifs mensuels</h2>
            <div class="section-header-sub">Définis et suis les objectifs CA pour chaque pharmacie</div>
          </div>
        </div>
      </div>

      <!-- Sector KPIs -->
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;margin-bottom:20px">
        <div class="kpi-card-v2 featured">
          <div class="kpi-label-v2">Réalisé secteur — ${monthName(curM)} ${curY}</div>
          <div class="kpi-value-v2">${fmt(sectorTotalActual)}</div>
          <div class="kpi-sub-v2">${sectorTotalTarget > 0 ? 'Objectif ' + fmt(sectorTotalTarget) : 'Pas d&apos;objectif défini'}</div>
        </div>
        <div class="stat-box" style="border-left:3px solid ${sectorPct === null ? 'var(--opso-gray)' : sectorPct >= 100 ? 'var(--opso-green)' : sectorPct >= 70 ? 'var(--opso-warning)' : 'var(--opso-danger)'}">
          <div class="stat-box-label">Atteinte secteur</div>
          <div class="stat-box-value">${sectorPct !== null ? sectorPct.toFixed(1) + '%' : '—'}</div>
          <div class="stat-box-sub">${sectorPct === null ? 'Aucun objectif' : sectorPct >= 100 ? 'Objectif atteint' : sectorPct >= 70 ? 'En bonne voie' : 'Attention'}</div>
        </div>
        <div class="stat-box" style="border-left:3px solid var(--opso-green-dark)">
          <div class="stat-box-label">Pharmacies</div>
          <div class="stat-box-value">${state.pharmacies.length}</div>
          <div class="stat-box-sub">${nbObjectifsDefinis} objectif${nbObjectifsDefinis>1?'s':''} défini${nbObjectifsDefinis>1?'s':''}</div>
        </div>
      </div>

      ${objectivesEmptyHtml}

      <!-- Current month cards -->
      ${curMonthCards ? `
      <div style="margin-bottom:24px">
        <div style="font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.8px;color:var(--text3);margin-bottom:12px">${monthName(curM)} ${curY} — Mois en cours</div>
        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(200px,1fr));gap:12px">${curMonthCards}</div>
      </div>` : ''}

      <!-- Cumul annuel -->
      ${(() => {
        const ytdMonths = [];
        for (let m = 1; m <= curM; m++) ytdMonths.push({ year: curY, month: m });
        const ytdRows = state.pharmacies.map(ph => {
          const actualYTD  = ytdMonths.reduce((s, { year, month }) => s + getSales({ pharmacyId: ph.id, year, month }).reduce((a, x) => a + x.mntNetHt, 0), 0);
          const targetYTD  = ytdMonths.reduce((s, { year, month }) => s + (objectives[`${ph.id}_${year}_${month}`] || 0), 0);
          const pct = targetYTD > 0 ? actualYTD / targetYTD * 100 : null;
          return { ph, actualYTD, targetYTD, pct };
        }).filter(r => r.actualYTD > 0 || r.targetYTD > 0);

        const totalActYTD = ytdRows.reduce((s, r) => s + r.actualYTD, 0);
        const totalObjYTD = ytdRows.reduce((s, r) => s + r.targetYTD, 0);
        const totalPct    = totalObjYTD > 0 ? totalActYTD / totalObjYTD * 100 : null;
        if (!ytdRows.length) return '';

        return `<div class="card fade-up" style="margin-bottom:24px">
          <div class="card-header">
            <div>
              <div class="card-title">Cumul annuel — Jan ${curY} → ${monthName(curM)} ${curY}</div>
              <div class="card-subtitle">CA réalisé vs objectif pour chaque pharmacie</div>
            </div>
            ${totalPct !== null ? `
            <div style="text-align:right">
              <div style="font-size:22px;font-weight:900;color:${totalPct >= 100 ? 'var(--green)' : totalPct >= 70 ? 'var(--amber)' : 'var(--rose)'}">${totalPct.toFixed(1)}%</div>
              <div style="font-size:11px;color:var(--text3)">Secteur YTD</div>
            </div>` : ''}
          </div>
          <div style="overflow-x:auto">
            <table style="width:100%;border-collapse:collapse">
              <thead><tr style="border-bottom:2px solid var(--border2)">
                <th style="padding:8px 16px;font-size:11px;color:var(--text3);font-weight:700;text-align:left">Pharmacie</th>
                <th style="padding:8px 12px;font-size:11px;color:var(--text3);font-weight:700;text-align:right">Réalisé YTD</th>
                <th style="padding:8px 12px;font-size:11px;color:var(--text3);font-weight:700;text-align:right">Objectif YTD</th>
                <th style="padding:8px 12px;font-size:11px;color:var(--text3);font-weight:700;text-align:right">Atteinte</th>
                <th style="padding:8px 16px;font-size:11px;color:var(--text3);font-weight:700;text-align:left">Barre</th>
              </tr></thead>
              <tbody>
                ${ytdRows.map(r => {
                  const color = r.pct === null ? 'var(--text3)' : r.pct >= 100 ? 'var(--green)' : r.pct >= 70 ? 'var(--amber)' : 'var(--rose)';
                  return `<tr style="border-bottom:1px solid var(--border)">
                    <td style="padding:10px 16px">
                      <div style="display:flex;align-items:center;gap:8px">
                        <span style="width:8px;height:8px;border-radius:50%;background:${r.ph.color};flex-shrink:0"></span>
                        <span style="font-size:13px;font-weight:600">${titleCase(r.ph.name)}</span>
                      </div>
                    </td>
                    <td style="padding:10px 12px;text-align:right;font-size:13px;font-weight:700;color:var(--green)">${fmt(r.actualYTD)}</td>
                    <td style="padding:10px 12px;text-align:right;font-size:12px;color:var(--text3)">${r.targetYTD > 0 ? fmt(r.targetYTD) : '—'}</td>
                    <td style="padding:10px 12px;text-align:right;font-size:13px;font-weight:700;color:${color}">${r.pct !== null ? r.pct.toFixed(1) + '%' : '—'}</td>
                    <td style="padding:10px 16px;width:120px">
                      <div class="progress" style="height:6px">
                        <div class="progress-bar ${r.pct === null ? '' : r.pct >= 100 ? '' : r.pct >= 70 ? 'warning' : 'danger'}" style="width:${r.pct !== null ? Math.min(r.pct,100).toFixed(0) : 0}%"></div>
                      </div>
                    </td>
                  </tr>`;
                }).join('')}
                <tr style="background:var(--glass2);font-weight:700;border-top:2px solid var(--border2)">
                  <td style="padding:10px 16px;font-size:13px;font-weight:800">Total secteur</td>
                  <td style="padding:10px 12px;text-align:right;font-size:14px;font-weight:800;color:var(--green)">${fmt(totalActYTD)}</td>
                  <td style="padding:10px 12px;text-align:right;font-size:13px;color:var(--text3)">${totalObjYTD > 0 ? fmt(totalObjYTD) : '—'}</td>
                  <td style="padding:10px 12px;text-align:right;font-size:14px;font-weight:800;color:${totalPct !== null ? (totalPct >= 100 ? 'var(--green)' : totalPct >= 70 ? 'var(--amber)' : 'var(--rose)') : 'var(--text3)'}">${totalPct !== null ? totalPct.toFixed(1)+'%' : '—'}</td>
                  <td></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>`;
      })()}

      <!-- 6-month table -->
      <div class="card fade-up">
        <div class="card-header">
          <div class="card-title">Tableau des 6 derniers mois</div>
          <div class="card-subtitle">Cliquez sur un champ pour définir un objectif</div>
        </div>
        ${tableHtml}
      </div>

      <!-- Legend -->
      <div style="margin-top:16px;display:flex;gap:8px;flex-wrap:wrap">
        <span class="pill" style="background:rgba(87,174,49,.12);color:var(--opso-green-dark)">✓ Atteint (≥ 100%)</span>
        <span class="pill" style="background:rgba(184,115,12,.12);color:var(--opso-warning)">En cours (70–99%)</span>
        <span class="pill" style="background:rgba(183,56,56,.10);color:var(--opso-danger)">À risque (&lt; 70%)</span>
      </div>
    </div>`;
}

// ── ADMIN ─────────────────────────────────────
function renderAdmin() {
  const hasLocalData = !!(localStorage.getItem('ip_crm_pharmacies'));

  // Top produits sur les 6 derniers mois
  const allSalesRaw = getSales();
  const adminTopProds = (() => {
    if (!allSalesRaw.length) return null;
    const { year: curY, month: curM } = getCurrentPeriod(allSalesRaw);
    const periods = [];
    for (let i = 5; i >= 0; i--) {
      let m = curM - i, y = curY;
      if (m <= 0) { m += 12; y--; }
      periods.push({ year: y, month: m });
    }
    const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const totalMap = {};
    for (const { year, month } of periods) {
      const ps = getSales({ year, month });
      for (const s of ps) {
        const k = nn(s.artDesignation);
        if (!k) continue;
        if (!totalMap[k]) totalMap[k] = { label: s.artDesignation, total: 0 };
        totalMap[k].total += s.mntNetHt;
      }
    }
    const top8 = Object.entries(totalMap).sort((a, b) => b[1].total - a[1].total).slice(0, 8).map(([k, v]) => v.label);
    const datasets = top8.map(label => {
      const data = periods.map(({ year, month }) => {
        const ps = getSales({ year, month });
        return +ps.filter(s => nn(s.artDesignation) === nn(label)).reduce((a, s) => a + s.mntNetHt, 0).toFixed(2);
      });
      return { label: label.slice(0, 30), data };
    });
    const labels = periods.map(p => monthName(p.month).slice(0,3) + ' ' + String(p.year).slice(2));
    return { labels, datasets };
  })();

  // Build import history sorted by date desc
  const sortedImports = [...state.imports].sort((a,b) => new Date(b.importedAt) - new Date(a.importedAt));
  const importHistoryHtml = sortedImports.length ? `
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="border-bottom:2px solid var(--border2)">
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px">Pharmacie</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px">Période</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px;max-width:200px">Fichier</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px">Date import</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px">Lignes</th>
            <th style="padding:8px 12px;text-align:center;font-size:11px;color:var(--text3);font-weight:600;text-transform:uppercase;letter-spacing:.5px">Action</th>
          </tr>
        </thead>
        <tbody>
          ${sortedImports.map(imp => {
            const ph = state.pharmacies.find(p => p.id === imp.pharmacyId);
            const lineCount = state.sales.filter(s => s.importId === imp.id).length;
            const d = imp.importedAt ? new Date(imp.importedAt).toLocaleDateString('fr-FR', {day:'2-digit', month:'short', year:'numeric'}) : '—';
            return `<tr style="border-bottom:1px solid var(--border)">
              <td style="padding:10px 12px">
                <div style="display:flex;align-items:center;gap:8px">
                  <span style="width:8px;height:8px;border-radius:50%;background:${ph?.color||'#555'};flex-shrink:0"></span>
                  <span style="font-size:13px;font-weight:600;color:var(--text)">${ph?.name||'—'}</span>
                </div>
              </td>
              <td style="padding:10px 12px;font-size:13px;color:var(--text2)">${monthName(imp.month)} ${imp.year}</td>
              <td style="padding:10px 12px;font-size:11px;color:var(--text3);max-width:200px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${imp.filename||''}">${imp.filename||'—'}</td>
              <td style="padding:10px 12px;font-size:12px;color:var(--text3);white-space:nowrap">${d}</td>
              <td style="padding:10px 12px;text-align:right;font-size:13px;font-weight:600;color:var(--green)">${fmtNum(lineCount)}</td>
              <td style="padding:10px 12px;text-align:center">
                <button onclick="deleteImport('${imp.id}')" style="padding:4px 10px;border-radius:6px;background:rgba(255,77,109,.08);border:1px solid rgba(255,77,109,.2);color:var(--rose);font-size:11px;font-weight:600;cursor:pointer">Supprimer</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>` : `<div style="padding:20px;text-align:center;color:var(--text3);font-size:13px">Aucun import pour l'instant</div>`;

  // Pharmacy list with edit buttons
  const pharmaListHtml = state.pharmacies.length ? state.pharmacies.map(ph => {
    const phImports = state.imports.filter(i => i.pharmacyId === ph.id);
    const phSales   = state.sales.filter(s => s.pharmacyId === ph.id);
    return `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
      <span style="width:10px;height:10px;border-radius:50%;background:${ph.color};flex-shrink:0"></span>
      <div style="flex:1">
        <div style="font-size:13px;font-weight:600;color:var(--text)">${titleCase(ph.name)}</div>
        <div style="font-size:11px;color:var(--text3)">${phImports.length} import${phImports.length!==1?'s':''} · ${fmtNum(phSales.length)} lignes</div>
      </div>
      <button onclick="showEditPharmacyModal('${ph.id}')" style="padding:4px 10px;border-radius:6px;background:var(--bg2);border:1px solid var(--border2);color:var(--text2);font-size:11px;font-weight:600;cursor:pointer">Renommer</button>
      <button onclick="deletePharmacy('${ph.id}')" style="padding:4px 10px;border-radius:6px;background:rgba(255,77,109,.08);border:1px solid rgba(255,77,109,.2);color:var(--rose);font-size:11px;font-weight:600;cursor:pointer">Supprimer</button>
    </div>`;
  }).join('') : `<div style="padding:20px;text-align:center;color:var(--text3);font-size:13px">Aucune pharmacie</div>`;

  document.getElementById('admin-content').innerHTML = `
    <div class="fade-up" style="max-width:860px">
      <div class="section-header">
        <div class="section-header-title">
          <div class="section-header-icon">⚙</div>
          <div class="section-header-text">
            <h2>Administration</h2>
            <div class="section-header-sub">Outils internes · ${state.user?.email || 'admin'}</div>
          </div>
        </div>
      </div>

      <div id="ouv-admin"></div>

      <!-- Stats row -->
      <div style="display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin-bottom:24px">
        <div class="stat-box">
          <div class="stat-box-label">Pharmacies</div>
          <div class="stat-box-value">${state.pharmacies.length}</div>
          <div class="stat-box-sub">Comptes actifs</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">Imports</div>
          <div class="stat-box-value">${state.imports.length}</div>
          <div class="stat-box-sub">Fichiers traités</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-label">Lignes de vente</div>
          <div class="stat-box-value">${fmtNum(state.sales.length)}</div>
          <div class="stat-box-sub">Total cumulé</div>
        </div>
      </div>

      <!-- Export complet -->
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <div>
            <div class="card-title">Exports</div>
            <div class="card-subtitle">Téléchargez vos données</div>
          </div>
        </div>
        <div class="card-body" style="display:flex;gap:10px;flex-wrap:wrap">
          <button class="btn-opso" onclick="exportRapportSecteurCSV()">📊 Rapport secteur CSV</button>
          <button class="btn-opso" onclick="exportAllSalesCSV()">📦 Toutes les ventes CSV</button>
          <button class="btn-opso" onclick="printRapportMensuel()">🖨 Rapport mensuel imprimable</button>
        </div>
      </div>

      <!-- Top produits 6 mois -->
      ${adminTopProds ? `
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <div>
            <div class="card-title">Top produits — 6 derniers mois</div>
            <div class="card-subtitle">CA des 8 meilleures références sur 6 mois glissants</div>
          </div>
        </div>
        <div class="card-body"><div style="height:240px"><canvas id="admin-top-prods-chart"></canvas></div></div>
      </div>` : ''}

      <!-- Pharmacies gestion -->
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <div class="card-title">Pharmacies</div>
        </div>
        <div class="card-body" style="padding-bottom:0">
          ${pharmaListHtml}
          <div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border)">
            <div style="font-size:12px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Ajouter une pharmacie</div>
            <div style="display:flex;gap:10px;align-items:flex-end;flex-wrap:wrap">
              <div style="flex:1;min-width:160px">
                <input id="admin-pharma-name" type="text" placeholder="Nom de la pharmacie"
                  style="width:100%;padding:8px 10px;border:1px solid var(--border2);border-radius:8px;background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box">
              </div>
              <div style="width:90px">
                <input id="admin-pharma-code" type="text" maxlength="5" placeholder="Code"
                  style="width:100%;padding:8px 10px;border:1px solid var(--border2);border-radius:8px;background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box;text-transform:uppercase">
              </div>
              <button class="btn btn-primary" onclick="addPharmacy()" style="white-space:nowrap">+ Créer</button>
            </div>
          </div>
        </div>
      </div>

      <!-- Import history -->
      <div class="card" style="margin-bottom:20px">
        <div class="card-header">
          <div class="card-title">Historique des imports</div>
          <div class="card-subtitle">${sortedImports.length} import${sortedImports.length!==1?'s':''} au total</div>
        </div>
        ${importHistoryHtml}
      </div>

      <!-- Danger zone -->
      <div class="card" style="margin-bottom:20px;border-color:rgba(255,77,109,.2)">
        <div class="card-header"><div class="card-title" style="color:var(--rose)">Zone de danger</div></div>
        <div class="card-body">
          <div class="callout danger" style="margin-bottom:14px">
            <div class="callout-icon">⚠</div>
            <div class="callout-content">
              <div class="callout-title">Zone sensible</div>
              <div>Les actions ci-dessous sont irréversibles. Procède avec précaution.</div>
            </div>
          </div>
          <button class="btn btn-ghost" onclick="resetAllData()" style="color:var(--rose);border-color:rgba(255,77,109,.3)">
            🗑 Vider toutes les données Supabase
          </button>
        </div>
      </div>

      <!-- Supabase users -->
      <div class="card" style="margin-bottom:20px">
        <div class="card-header"><div class="card-title">Utilisateurs Auth</div></div>
        <div class="card-body">
          <p style="color:var(--text2);font-size:14px;margin:0">
            Gérer depuis le
            <a href="https://supabase.com/dashboard/project/iyvavhnlhxksokkerkos/auth/users" target="_blank" style="color:var(--green)">dashboard Supabase → Auth → Users</a>
          </p>
        </div>
      </div>

      ${hasLocalData ? `
      <div class="card" style="border-color:rgba(255,176,32,.2)">
        <div class="card-header">
          <div>
            <div class="card-title">Migration V1 → V2</div>
            <div class="card-subtitle" style="color:var(--amber)">Données localStorage détectées</div>
          </div>
        </div>
        <div class="card-body">
          <p style="color:var(--text2);font-size:14px;margin:0 0 16px">
            Des données CRM V1 sont présentes dans le stockage local du navigateur.
            Cliquez pour les migrer vers Supabase, puis elles seront supprimées.
          </p>
          <button class="btn btn-primary" onclick="migrateFromLocalStorage()">⬆ Migrer vers Supabase</button>
        </div>
      </div>` : ''}

      ${(() => {
        const events = loadEvents();
        if (!events.length) return '<div class="card" style="padding:24px;text-align:center;color:var(--text3);margin-top:24px">Aucune activité enregistrée</div>';

        // Top types
        const byType = {};
        events.forEach(e => { byType[e.type] = (byType[e.type] || 0) + 1; });
        const topTypes = Object.entries(byType).sort((a,b) => b[1] - a[1]).slice(0, 5);

        // Heatmap jour×heure (7 jours × 24 heures)
        const now = new Date();
        const thirtyDaysAgo = now.getTime() - 30 * 86400000;
        const recentEvents = events.filter(e => e.ts >= thirtyDaysAgo);
        const heatmap = Array.from({length: 7}, () => Array(24).fill(0));
        recentEvents.forEach(e => {
          const d = new Date(e.ts);
          heatmap[d.getDay()][d.getHours()]++;
        });
        const maxHeat = Math.max(1, ...heatmap.flat());
        const DAYS = ['Dim','Lun','Mar','Mer','Jeu','Ven','Sam'];

        const heatmapHtml = heatmap.map((row, day) => `
          <div style="display:flex;align-items:center;gap:4px">
            <div style="width:32px;font-size:10px;color:var(--text3);font-weight:700;text-align:right">${DAYS[day]}</div>
            ${row.map((v, h) => {
              const intensity = v / maxHeat;
              const bg = v === 0 ? 'var(--bg3)' : `rgba(87,174,49,${0.15 + intensity * 0.75})`;
              return `<div title="${DAYS[day]} ${h}h : ${v} action${v>1?'s':''}" style="width:14px;height:14px;background:${bg};border-radius:2px;flex-shrink:0"></div>`;
            }).join('')}
          </div>
        `).join('');

        return `
        <div class="card fade-up" style="margin-top:24px">
          <div class="card-header">
            <div>
              <div class="card-title">📊 Mon activité</div>
              <div class="card-subtitle">${events.length} action${events.length>1?'s':''} enregistrée${events.length>1?'s':''} · 30 derniers jours</div>
            </div>
            <div style="display:flex;gap:8px;align-items:center">
              <button onclick="exportEventsLog()"
                style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:transparent;color:var(--text2);cursor:pointer;font-size:11px;font-weight:600">
                ⬇ Exporter JSON
              </button>
              <button onclick="if(confirm('Effacer l\\'historique d\\'activité ?')){clearEvents();renderAdmin();}"
                style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:transparent;color:var(--text2);cursor:pointer;font-size:11px;font-weight:600">
                Effacer l'historique
              </button>
            </div>
          </div>
          <div style="padding:16px 20px">
            <div style="font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Top 5 actions</div>
            <div style="margin-bottom:20px">
              ${topTypes.map(([type, count]) => {
                const pct = (count / events.length * 100).toFixed(0);
                return `<div style="display:flex;align-items:center;gap:10px;padding:5px 0">
                  <div style="width:140px;font-size:12px;font-weight:600;color:var(--text2)">${type}</div>
                  <div style="flex:1;height:6px;background:var(--bg3);border-radius:3px;overflow:hidden">
                    <div style="width:${pct}%;height:100%;background:var(--opso-green);border-radius:3px"></div>
                  </div>
                  <div style="font-size:11px;color:var(--text3);width:60px;text-align:right">${count} (${pct}%)</div>
                </div>`;
              }).join('')}
            </div>
            <div style="font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Heatmap d'activité</div>
            <div style="display:flex;flex-direction:column;gap:4px;margin-bottom:8px">
              <div style="display:flex;align-items:center;gap:4px;padding-left:36px">
                ${Array.from({length:24}, (_, h) => `<div style="width:14px;font-size:9px;color:var(--text3);text-align:center;flex-shrink:0">${h%4===0?h:''}</div>`).join('')}
              </div>
              ${heatmapHtml}
            </div>
            <div style="font-size:10px;color:var(--text3);margin-top:8px">Plus le carré est foncé, plus tu as été actif sur ce créneau.</div>
          </div>
        </div>`;
      })()}

      ${(() => {
        const events = loadEvents();
        if (!events.length) return '';

        // Tri descendant (plus récent en premier)
        const sorted = events.slice().sort((a,b) => b.ts - a.ts);
        // Limiter à 50 dernières
        const recent = sorted.slice(0, 50);

        // Mapping type → icône + label humain
        const typeLabels = {
          'navigate':              { icon: '🧭', label: 'Navigation', color: '#0284c7' },
          'pharma_view':           { icon: '🏥', label: 'Fiche pharmacie',     color: '#7c3aed' },
          'pdf_generated':         { icon: '🖨', label: 'PDF généré',           color: 'var(--opso-green-dark)' },
          'fiche_print':           { icon: '🖨', label: 'Fiche imprimée',       color: 'var(--opso-green-dark)' },
          'visit_added':           { icon: '🗓', label: 'Visite enregistrée',  color: 'var(--opso-green-dark)' },
          'prospect_stage_changed':{ icon: '🎯', label: 'Statut prospect',     color: 'var(--opso-warning)' },
          'objective_set':         { icon: '🎯', label: 'Objectif défini',     color: 'var(--opso-warning)' },
          'note_updated':          { icon: '📝', label: 'Note mise à jour',    color: '#7c3aed' },
          'login':                 { icon: '🔓', label: 'Connexion',           color: 'var(--opso-green-dark)' },
          'shortcuts_viewed':      { icon: '⌨', label: 'Raccourcis affichés', color: 'var(--text3)' },
          'global_search_opened':  { icon: '🔍', label: 'Recherche ouverte',   color: '#0284c7' },
          'calendar_opened':       { icon: '📅', label: 'Calendrier ouvert',   color: '#0284c7' },
        };

        // Helper pour resoudre le contexte d'un payload
        const resolvePh = (payload) => {
          if (!payload?.pharmacyId) return null;
          return state.pharmacies.find(p => p.id === payload.pharmacyId);
        };

        const formatTs = (ts) => {
          const d = new Date(ts);
          const now = new Date();
          const diffMs = now - d;
          const diffMin = Math.floor(diffMs / 60000);
          const diffH = Math.floor(diffMs / 3600000);
          const diffJ = Math.floor(diffMs / 86400000);
          if (diffMin < 1) return "à l'instant";
          if (diffMin < 60) return 'il y a ' + diffMin + ' min';
          if (diffH < 24)  return 'il y a ' + diffH + ' h';
          if (diffJ < 7)   return 'il y a ' + diffJ + ' j';
          return d.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: '2-digit' });
        };

        // Grouper par jour
        const byDay = new Map();
        for (const e of recent) {
          const d = new Date(e.ts);
          const key = d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
          if (!byDay.has(key)) byDay.set(key, []);
          byDay.get(key).push(e);
        }

        return `
        <div class="card fade-up" style="margin-top:24px;padding:0;overflow:hidden">
          <div class="card-header" style="padding:16px 20px;border-bottom:1px solid var(--border)">
            <div class="section-header-title">
              <div class="section-header-icon">📜</div>
              <div class="section-header-text">
                <h2>Journal d'activité</h2>
                <div class="section-header-sub">${recent.length} dernière${recent.length>1?'s':''} action${recent.length>1?'s':''} · ${events.length} au total</div>
              </div>
            </div>
          </div>

          ${[...byDay.entries()].map(([dayLabel, dayEvents]) => `
            <div>
              <div style="padding:10px 20px 6px;font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;background:var(--bg);border-bottom:1px solid var(--border)">
                ${dayLabel.charAt(0).toUpperCase() + dayLabel.slice(1)}
                <span style="float:right;color:var(--text3);font-weight:700">${dayEvents.length} action${dayEvents.length>1?'s':''}</span>
              </div>
              ${dayEvents.map(e => {
                const meta = typeLabels[e.type] || { icon: '•', label: e.type, color: 'var(--text3)' };
                const ph = resolvePh(e.payload);
                let detail = '';
                if (ph) detail = titleCase(ph.name);
                else if (e.payload?.to) detail = '→ ' + e.payload.to;
                else if (e.payload?.stageId) detail = 'stage : ' + e.payload.stageId;
                return `<div style="display:flex;align-items:flex-start;gap:12px;padding:10px 20px;border-bottom:1px solid var(--border);font-size:12px">
                  <div style="width:24px;height:24px;border-radius:7px;background:${meta.color}18;color:${meta.color};display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0">${meta.icon}</div>
                  <div style="flex:1;min-width:0">
                    <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap">
                      <span style="font-weight:700;color:var(--text)">${meta.label}</span>
                      ${detail ? `<span style="font-weight:600;color:var(--text2)">${detail}</span>` : ''}
                    </div>
                    <div style="font-size:10px;color:var(--text3);margin-top:1px">${formatTs(e.ts)}${e.page ? ' · ' + e.page : ''}</div>
                  </div>
                </div>`;
              }).join('')}
            </div>
          `).join('')}

          ${events.length > recent.length ? `
            <div style="padding:10px 20px;font-size:11px;color:var(--text3);text-align:center;border-top:1px solid var(--border);background:var(--bg)">
              +${events.length - recent.length} actions plus anciennes
            </div>
          ` : ''}
        </div>`;
      })()}
    </div>
  `;

  // Draw top products line chart
  if (adminTopProds) {
    setTimeout(() => {
      const cvs = document.getElementById('admin-top-prods-chart');
      if (!cvs) return;
      new Chart(cvs, {
        type: 'line',
        data: {
          labels: adminTopProds.labels,
          datasets: adminTopProds.datasets.map((ds, i) => ({
            label: ds.label,
            data: ds.data,
            borderColor: getOpsoChartColor(i),
            backgroundColor: 'transparent',
            borderWidth: 2,
            pointRadius: 3,
            tension: 0.3,
          })),
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: {
            legend: { position: 'bottom', labels: { color: '#888', font: { size: 10 }, boxWidth: 12, padding: 8 } },
            tooltip: { callbacks: { label: ctx => ` ${ctx.dataset.label}: ${fmt(ctx.parsed.y)}` } },
          },
          scales: {
            x: { ticks: { color: '#888', font: { size: 11 } }, grid: { color: 'rgba(255,255,255,.05)' } },
            y: { ticks: { color: '#888', font: { size: 11 }, callback: v => fmt(v) }, grid: { color: 'rgba(255,255,255,.05)' } },
          },
        },
      });
    }, 50);
  }
  afficherOuvertures();
}

function showEditPharmacyModal(pharmacyId) {
  const ph = state.pharmacies.find(p => p.id === pharmacyId);
  if (!ph) return;
  const existing = document.getElementById('edit-pharma-modal');
  if (existing) existing.remove();
  const modal = document.createElement('div');
  modal.id = 'edit-pharma-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:16px;width:100%;max-width:400px;box-shadow:0 32px 80px rgba(0,0,0,.4)">
      <div style="padding:20px 24px 16px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center">
        <div style="font-size:15px;font-weight:700">Modifier la pharmacie</div>
        <button onclick="closeAccessibleModal(document.getElementById('edit-pharma-modal'))" aria-label="Fermer" style="width:28px;height:28px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:14px;color:var(--text2)">✕</button>
      </div>
      <div style="padding:20px 24px">
        <label style="font-size:12px;color:var(--text3);display:block;margin-bottom:6px">Nom</label>
        <input id="edit-pharma-name" type="text" value="${ph.name.replace(/"/g,'&quot;')}"
          style="width:100%;padding:9px 12px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box;margin-bottom:14px">
        <label style="font-size:12px;color:var(--text3);display:block;margin-bottom:6px">Couleur</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:20px">
          ${['#3B82F6','#10B981','#F59E0B','#EF4444','#8B5CF6','#EC4899','#06B6D4','#84CC16'].map(c =>
            `<button onclick="document.querySelectorAll('.color-pick').forEach(b=>b.style.outline='none');this.style.outline='2px solid white';document.getElementById('edit-pharma-color').value='${c}'"
              class="color-pick"
              style="width:28px;height:28px;border-radius:50%;background:${c};border:none;cursor:pointer;${ph.color===c?'outline:2px solid white;':''}"></button>`
          ).join('')}
          <input type="color" id="edit-pharma-color" value="${ph.color}" style="width:28px;height:28px;border-radius:50%;border:none;cursor:pointer;padding:0">
        </div>
        <div style="display:flex;gap:10px">
          <button onclick="closeAccessibleModal(document.getElementById('edit-pharma-modal'))" class="btn btn-ghost" style="flex:1">Annuler</button>
          <button onclick="saveEditPharmacy('${ph.id}')" class="btn btn-primary" style="flex:1">Enregistrer</button>
        </div>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

async function saveEditPharmacy(pharmacyId) {
  const nameEl  = document.getElementById('edit-pharma-name');
  const colorEl = document.getElementById('edit-pharma-color');
  if (!nameEl) return;
  const name  = nameEl.value.trim();
  const color = colorEl?.value || '#3B82F6';
  if (!name) { showToast('Nom requis', 'error'); return; }
  const { error } = await sb.from('pharmacies').update({ name, color }).eq('id', pharmacyId);
  if (error) { showToast('Erreur : ' + error.message, 'error'); return; }
  const ph = state.pharmacies.find(p => p.id === pharmacyId);
  if (ph) { ph.name = name; ph.color = color; }
  const _epm = document.getElementById('edit-pharma-modal');
  if (_epm) closeAccessibleModal(_epm);
  showToast(`Pharmacie "${name}" — fiche mise à jour ✓`, 'success');
  renderAdmin();
}

function exportAllSalesCSV() {
  const allSales = getSales();
  if (!allSales.length) { showToast('Aucune donnée', 'error'); return; }
  const header = ['Pharmacie','Mois','Annee','Designation','Code Article','ID Article','Famille','Qte','PU Brut HT','PU Net HT','Mnt Net HT'];
  const rows = allSales.map(s => {
    const ph = state.pharmacies.find(p => p.id === s.pharmacyId);
    return [
      `"${(ph?.name||'').replace(/"/g,'""')}"`,
      s.month, s.year,
      `"${(s.artDesignation||'').replace(/"/g,'""')}"`,
      s.artCode||'', s.artId||'', s.artFamille||'',
      String((s.qte||0).toFixed(2)).replace('.',','),
      String((s.puBrut||0).toFixed(4)).replace('.',','),
      String((s.puNet||0).toFixed(4)).replace('.',','),
      String((s.mntNetHt||0).toFixed(4)).replace('.',','),
    ];
  });
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `toutes_ventes_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${allSales.length} lignes de vente`, 'success');
}

function exportRapportSecteurCSV() {
  const allSales = getSales();
  if (!allSales.length) { showToast('Aucune donnée', 'error'); return; }
  const { year: curY, month: curM } = getCurrentPeriod(allSales);
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = getSales({ year: curY, month: curM });
  const salesPrev = prevY ? getSales({ year: prevY, month: prevM }) : [];
  const objectives = loadObjectives ? loadObjectives() : {};

  const lines = [];
  const sep = ';';
  const push = (...cols) => lines.push(cols.map(c => (c === null || c === undefined) ? '' : String(c)).join(sep));

  // Section 1 : Global KPIs
  push('=== KPIs SECTEUR ===');
  push('Indicateur', 'Valeur', 'Mois courant', 'Mois precedent', 'Delta %');
  const caCur  = sumCA(salesCur);
  const caPrev = sumCA(salesPrev);
  const delta  = caPrev > 0 ? ((caCur - caPrev) / caPrev * 100).toFixed(1) : '';
  push('CA Total HT', '', String(caCur.toFixed(2)).replace('.',','), String(caPrev.toFixed(2)).replace('.',','), delta);
  push('Nb Pharmacies actives', '', new Set(salesCur.map(s => s.pharmacyId)).size, new Set(salesPrev.map(s => s.pharmacyId)).size, '');
  push('Nb References', '', new Set(salesCur.map(s => s.artDesignation)).size, '', '');
  push('');

  // Section 2 : Per pharmacy
  push('=== PHARMACIES ===');
  push('Pharmacie', 'CA M Courant', 'CA M-1', 'Delta %', 'Objectif', 'Atteinte %', 'Nb Ref');
  state.pharmacies.forEach(ph => {
    const cur  = sumCA(salesCur.filter(s => s.pharmacyId === ph.id));
    const prev = sumCA(salesPrev.filter(s => s.pharmacyId === ph.id));
    const d    = prev > 0 ? ((cur - prev) / prev * 100).toFixed(1) : '';
    const k    = `${ph.id}_${curY}_${curM}`;
    const obj  = objectives[k] || 0;
    const att  = obj > 0 ? (cur / obj * 100).toFixed(1) : '';
    const nRef = new Set(salesCur.filter(s => s.pharmacyId === ph.id).map(s => s.artDesignation)).size;
    if (cur > 0 || prev > 0) push(ph.name, String(cur.toFixed(2)).replace('.',','), String(prev.toFixed(2)).replace('.',','), d, obj > 0 ? String(obj.toFixed(2)).replace('.',',') : '', att, nRef);
  });
  push('');

  // Section 3 : Top 30 produits
  push('=== TOP 30 PRODUITS ===');
  push('Rang', 'Produit', 'CA HT', 'Qte', 'Nb Pharmacies');
  const byProd = {};
  for (const s of salesCur) {
    const k = (s.artDesignation||'').trim();
    if (!k) continue;
    if (!byProd[k]) byProd[k] = { ca: 0, qte: 0, pharmas: new Set() };
    byProd[k].ca += s.mntNetHt; byProd[k].qte += s.qte; byProd[k].pharmas.add(s.pharmacyId);
  }
  Object.entries(byProd).sort((a,b) => b[1].ca - a[1].ca).slice(0,30).forEach(([name, v], i) =>
    push(i+1, name, String(v.ca.toFixed(2)).replace('.',','), String(Math.round(v.qte)), v.pharmas.size));

  const csv = lines.join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `rapport_secteur_${monthName(curM)}_${curY}_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast('Rapport secteur exporté', 'success');
}

async function addPharmacy() {
  const nameEl = document.getElementById('admin-pharma-name');
  const codeEl = document.getElementById('admin-pharma-code');
  if (!nameEl || !codeEl) return;
  const name = nameEl.value.trim();
  if (!name) { showToast('Nom de pharmacie requis', 'error'); return; }
  const existing = state.pharmacies.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (existing) { showToast('Cette pharmacie existe déjà', 'error'); return; }
  const code  = codeEl.value.trim().toUpperCase().slice(0, 5) ||
                name.split(' ').map(w => w[0] || '').join('').toUpperCase().slice(0, 4);
  const color = PHARMA_COLORS[state.pharmacies.length % PHARMA_COLORS.length];
  const { data, error } = await sb.from('pharmacies').insert({ name, code, color }).select().single();
  if (error) { showToast('Erreur création pharmacie : ' + error.message, 'error'); return; }
  state.pharmacies.push({ id: data.id, name: data.name, code: data.code, color: data.color });
  showToast(`Pharmacie "${data.name}" créée`, 'success');
  updateNavBadge();
  renderAdmin();
}

async function addProspectAsPharmacy(name) {
  if (!name) return;
  const existing = state.pharmacies.find(p => p.name.toLowerCase() === name.toLowerCase());
  if (existing) { showToast(`${name} est déjà une pharmacie cliente`, 'info'); return; }
  if (!confirm(`Ajouter "${name}" comme nouvelle pharmacie cliente ?`)) return;
  const code  = name.split(' ').map(w => w[0] || '').join('').toUpperCase().slice(0, 4);
  const color = PHARMA_COLORS[state.pharmacies.length % PHARMA_COLORS.length];
  const { data, error } = await sb.from('pharmacies').insert({ name, code, color }).select().single();
  if (error) { showToast('Erreur : ' + error.message, 'error'); return; }
  state.pharmacies.push({ id: data.id, name: data.name, code: data.code, color: data.color });
  showToast(`"${name}" ajoutée — importez un Excel pour commencer`, 'success');
  updateNavBadge();
  navigate('import');
}

async function resetAllData() {
  if (!confirm('Supprimer TOUTES les données Supabase ?\nPharmacies, imports et ventes seront effacés définitivement.')) return;
  await sb.from('pharmacies').delete().not('id', 'is', null);
  state.pharmacies = []; state.imports = []; state.sales = [];
  _invalidateSalesCache();
  showToast('Données effacées — on repart à zéro', 'success');
  updateNavBadge();
  renderAdmin();
}

async function migrateFromLocalStorage() {
  const rawPharmas  = JSON.parse(localStorage.getItem('ip_crm_pharmacies') || '[]');
  const rawImports  = JSON.parse(localStorage.getItem('ip_crm_imports')    || '[]');
  const rawSales    = JSON.parse(localStorage.getItem('ip_crm_sales')      || '[]');
  if (!rawPharmas.length) { showToast('Aucune donnée locale à migrer', 'info'); return; }

  showToast('Migration en cours…', 'info');
  const idMap = {};

  // Insert pharmacies
  for (const p of rawPharmas) {
    const existing = state.pharmacies.find(ep => ep.name.toLowerCase() === p.name.toLowerCase());
    if (existing) { idMap[p.id] = existing.id; continue; }
    const color = PHARMA_COLORS[state.pharmacies.length % PHARMA_COLORS.length];
    const { data, error } = await sb.from('pharmacies').insert({ name: p.name, code: p.code || p.name.slice(0,4).toUpperCase(), color: p.color || color }).select().single();
    if (error) { showToast('Erreur migration pharmacies', 'error'); return; }
    idMap[p.id] = data.id;
    state.pharmacies.push({ id: data.id, name: data.name, code: data.code, color: data.color });
  }

  // Insert imports + sales
  for (const imp of rawImports) {
    const newPhId = idMap[imp.pharmacyId];
    if (!newPhId) continue;
    const { data: newImp, error: impErr } = await sb.from('imports')
      .insert({ pharmacy_id: newPhId, month: imp.month, year: imp.year, filename: imp.filename || 'migration-v1', imported_by: state.user.id })
      .select().single();
    if (impErr) continue;
    idMap[imp.id] = newImp.id;
    state.imports.unshift({ id: newImp.id, pharmacyId: newPhId, month: newImp.month, year: newImp.year, filename: newImp.filename, importedAt: newImp.imported_at });

    const impSales = rawSales.filter(s => String(s.importId) === String(imp.id)).map(s => ({
      import_id: newImp.id, pharmacy_id: newPhId, month: imp.month, year: imp.year,
      art_designation: s.artDesignation, art_code: s.artCode, art_id: s.artId,
      qte: s.qte||0, pu_brut: s.puBrut||0, pu_net: s.puNet||0, mnt_net_ht: s.mntNetHt||0,
    }));
    const BATCH = 500;
    for (let i = 0; i < impSales.length; i += BATCH) {
      const { data: batch, error: sErr } = await sb.from('sales').insert(impSales.slice(i, i + BATCH)).select();
      if (!sErr && batch) {
        state.sales.push(...batch.map(s => ({
          id: s.id, importId: s.import_id, pharmacyId: s.pharmacy_id,
          month: s.month, year: s.year,
          artDesignation: s.art_designation, artCode: s.art_code, artId: s.art_id,
          qte: parseFloat(s.qte)||0, puBrut: parseFloat(s.pu_brut)||0,
          puNet: parseFloat(s.pu_net)||0, mntNetHt: parseFloat(s.mnt_net_ht)||0,
        })));
        _invalidateSalesCache();
      }
    }
  }

  localStorage.removeItem('ip_crm_pharmacies');
  localStorage.removeItem('ip_crm_imports');
  localStorage.removeItem('ip_crm_sales');
  showToast(`Migration terminée — ${rawPharmas.length} pharmacie(s), ${rawImports.length} import(s)`, 'success');
  updateNavBadge();
  renderAdmin();
}

// ── BENCHMARK ─────────────────────────────────
let benchCat = 'tous';
let benchSearch = '';
let benchSortCol = 'ip_qty';
let benchCurrentData = [];
let benchSortAsc = false;
let benchCrossFilter = 'tous'; // 'tous' | 'vendus' | 'non_vendus'

function benchExportCSV() {
  if (typeof BENCHMARK === 'undefined') return;
  let data = [...BENCHMARK];
  if (benchCat === 'froid')          data = data.filter(d => isFroidBench(d));
  else if (benchCat === 'generique') data = data.filter(d => isGenerique(d));
  else if (benchCat === 'biosim')    data = data.filter(d => isBiosim(d));
  else if (benchCat === 'nr')        data = data.filter(d => isNonRembourse(d));
  else if (benchCat !== 'tous')      data = data.filter(d => d.categorie === benchCat);
  if (benchSearch) {
    const q = benchSearch.toLowerCase();
    data = data.filter(d => d.designation.toLowerCase().includes(q) || (d.cip13||'').includes(q) || (d.atc2||'').toLowerCase().includes(q));
  }
  data.sort((a, b) => { const av = a[benchSortCol]??0, bv = b[benchSortCol]??0; return benchSortAsc ? av-bv : bv-av; });
  const header = ['Rang Qtés','Produit','CIP13','Catégorie','Qtés IP','CA IP','Prix IP','Rotation Jan26','YoY Jan','Remb. Ameli','Ameli Jan26'];
  const rows = data.map(d => [
    d.ip_rank_qty,
    `"${(d.designation||'').replace(/"/g,'""')}"`,
    d.cip13||'',
    d.categorie||'',
    d.ip_qty,
    String(d.ip_ca.toFixed(2)).replace('.',','),
    d.prix_ip > 0 ? String(d.prix_ip.toFixed(4)).replace('.',',') : '',
    d.has_ameli && d.rot_pharma_jan26 != null ? String(d.rot_pharma_jan26.toFixed(2)).replace('.',',') : '',
    d.yoy_jan != null ? String(d.yoy_jan.toFixed(1)).replace('.',',') : '',
    d.has_ameli ? 'Oui' : 'Non',
    d.has_ameli && d.ameli_jan26 != null ? d.ameli_jan26 : '',
  ]);
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  a.download = `benchmark_ip_${benchCat}_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${data.length} produits`, 'success');
}


function benchSparkline(months, width=60, height=18) {
  if (!months || !months.length) return '';
  const vals = months.slice(-12);
  const mx = Math.max(...vals, 1);
  const bw = Math.floor(width / vals.length) - 1;
  const last4avg = vals.slice(-4).reduce((a,b)=>a+b,0)/4;
  const first4avg = vals.slice(0,4).reduce((a,b)=>a+b,0)/4;
  const growing = last4avg >= first4avg;
  const col = growing ? '#00E5A0' : '#FF4D6D';
  const bars = vals.map((v,i) => {
    const h = Math.max(1, Math.round(v / mx * height));
    const x = i * (bw + 1);
    const y = height - h;
    const opacity = 0.35 + (i / vals.length) * 0.65;
    return '<rect x="'+x+'" y="'+y+'" width="'+bw+'" height="'+h+'" fill="'+col+'" opacity="'+opacity.toFixed(2)+'"/>';
  }).join('');
  return '<svg width="'+width+'" height="'+height+'" viewBox="0 0 '+width+' '+height+'" style="display:block">'+bars+'</svg>';
}

function renderBenchmark() {
  if (typeof BENCHMARK === 'undefined') {
    document.getElementById('bench-content').innerHTML = emptyState('📊', 'Données non chargées', 'benchmark-data.js manquant');
    return;
  }

  // Build cross-reference map: designation (norm) → our CA+Qty
  const nnBench = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const salesAll = getSales();
  const salesMap = {};
  for (const s of salesAll) {
    const k = nnBench(s.artDesignation);
    if (!k) continue;
    if (!salesMap[k]) salesMap[k] = { ca: 0, qte: 0 };
    salesMap[k].ca  += s.mntNetHt;
    salesMap[k].qte += s.qte;
  }

  // WML popularity map: nom normalisé → nb pharmacies OPSO qui achètent via WML
  const wmlBenchMap = new Map();
  for (const d of (typeof getWmlVisible === 'function' ? getWmlVisible() : [])) {
    const seen = new Set();
    for (const [nom] of (d.pr||[])) {
      const k = nnBench(nom);
      if (k && !seen.has(k)) { seen.add(k); wmlBenchMap.set(k, (wmlBenchMap.get(k)||0)+1); }
    }
  }
  const nVendus    = BENCHMARK.filter(d => salesMap[nnBench(d.designation)]?.ca > 0).length;
  const nNonVendus = BENCHMARK.length - nVendus;

  // Per-product pharmacy count map
  const pharmPerProd = new Map();
  for (const s of salesAll) {
    const k = nnBench(s.artDesignation);
    if (!k || !s.pharmacyId) continue;
    if (!pharmPerProd.has(k)) pharmPerProd.set(k, new Set());
    pharmPerProd.get(k).add(s.pharmacyId);
  }
  const nTotalPharma = state.pharmacies.length || 1;

  // Filter
  let data = [...BENCHMARK];
  if (benchCat === 'froid')          data = data.filter(d => isFroidBench(d));
  else if (benchCat === 'generique') data = data.filter(d => isGenerique(d));
  else if (benchCat === 'biosim')    data = data.filter(d => isBiosim(d));
  else if (benchCat === 'nr')        data = data.filter(d => isNonRembourse(d));
  else if (benchCat !== 'tous')      data = data.filter(d => d.categorie === benchCat);
  if (benchSearch) {
    const q = benchSearch.toLowerCase();
    data = data.filter(d => d.designation.toLowerCase().includes(q) || (d.cip13||'').includes(q) || (d.atc2||'').toLowerCase().includes(q));
  }
  if (benchCrossFilter === 'vendus')     data = data.filter(d => salesMap[nnBench(d.designation)]?.ca > 0);
  if (benchCrossFilter === 'non_vendus') data = data.filter(d => !salesMap[nnBench(d.designation)]?.ca);
  if (benchCrossFilter === 'wml')        data = data.filter(d => wmlBenchMap.has(nnBench(d.designation)));

  // Inject our sales data for sorting
  data = data.map(d => {
    const sv = salesMap[nnBench(d.designation)];
    return { ...d, notre_ca: sv?.ca || 0, notre_qte: sv?.qte || 0 };
  });

  // Sort
  data.sort((a, b) => {
    const av = a[benchSortCol] ?? 0, bv = b[benchSortCol] ?? 0;
    return benchSortAsc ? av - bv : bv - av;
  });
  benchCurrentData = data.slice(0, 200);

  // Stats globales
  const totalIPQty = BENCHMARK.reduce((s, d) => s + d.ip_qty, 0);
  const totalIPCa  = BENCHMARK.reduce((s, d) => s + d.ip_ca, 0);
  const withAmeli  = BENCHMARK.filter(d => d.has_ameli).length;
  const cats = [
    { key: 'tous',      label: 'Tous' },
    { key: 'pp',        label: 'PP <4.8€' },
    { key: 'mi',        label: 'Médian' },
    { key: 'ch',        label: '>480€' },
    { key: 'froid',     label: '❄️ Froid' },
    { key: 'nr',        label: 'Med010' },
    { key: 'biosim',    label: 'Biosim' },
    { key: 'generique', label: 'Génériques' },
  ];

  const chipsHtml = cats.map(c => {
    const active = benchCat === c.key;
    return `<button onclick="benchCat='${c.key}';renderBenchmark()"
      onmouseover="if(!${active})this.style.background='var(--bg3)';this.style.borderColor='var(--green)'"
      onmouseout="if(!${active}){this.style.background='transparent';this.style.borderColor='var(--border2)'}"
      style="padding:5px 14px;border-radius:20px;border:1px solid ${active ? 'var(--green)' : 'var(--border2)'};
      background:${active ? 'var(--blue-bg)' : 'transparent'};color:${active ? 'var(--green)' : 'var(--text2)'};
      cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap;transition:all .15s
    ">${c.label}</button>`;
  }).join('');

  function thB(col, label, align='right') {
    const active = benchSortCol === col;
    const arrow = active ? `<span style="color:var(--green);margin-left:3px">${benchSortAsc ? '↑' : '↓'}</span>` : '';
    return `<th style="text-align:${align};cursor:pointer;user-select:none;color:${active?'var(--green)':'var(--text2)'};font-family:'Comfortaa',sans-serif;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:.6px;background:var(--bg);position:sticky;top:0;z-index:1" onclick="benchSortCol='${col}';benchSortAsc=${active?!benchSortAsc:false};renderBenchmark()">${label}${arrow}</th>`;
  }

  const rowsHtml = data.slice(0, 200).map((d, i) => {
    const rotColor = d.rot_pharma_jan26 > 10 ? 'var(--green)' : d.rot_pharma_jan26 > 1 ? 'var(--amber)' : 'var(--text3)';
    const cc = (CATS[d.categorie] || CATS.mi).color;
    const froidTag = isFroidBench(d) ? ' <span title="Thermosensible" style="font-size:11px">❄️</span>' : '';
    const yoy = d.yoy_jan != null
      ? `<span style="font-size:11px;font-weight:600;color:${d.yoy_jan > 5 ? 'var(--green)' : d.yoy_jan < -5 ? 'var(--rose)' : 'var(--text3)'}">${d.yoy_jan > 0 ? '▲' : '▼'} ${Math.abs(d.yoy_jan).toFixed(0)}%</span>`
      : '<span style="color:var(--text4);font-size:11px">—</span>';
    const prixDisplay = d.prix_ip > 0
      ? `<span style="font-size:11px;color:var(--green)">${fmtP(d.prix_ip)}</span>`
      : '<span style="color:var(--text4);font-size:11px">—</span>';
    const sv = salesMap[nnBench(d.designation)];
    const wmlPop = wmlBenchMap.get(nnBench(d.designation)) || 0;
    const partIP = (sv?.ca > 0 && d.ip_ca > 0) ? (sv.ca / d.ip_ca * 100) : null;
    const pharmSetB = pharmPerProd.get(nnBench(d.designation));
    const nPharmaB = pharmSetB ? pharmSetB.size : 0;
    const penetBadge = nPharmaB > 0
      ? `<div style="font-size:10px;color:${nPharmaB === nTotalPharma ? 'var(--green)' : nPharmaB >= 2 ? 'var(--amber)' : 'var(--text3)'};font-weight:600">${nPharmaB}/${nTotalPharma} pharma</div>`
      : '';
    const nosVentesHtml = sv?.ca > 0
      ? `<div style="text-align:right">
          <div style="font-size:11px;font-weight:700;color:var(--green)">${fmt(sv.ca)}</div>
          <div style="font-size:10px;color:var(--text3)">${fmtNum(Math.round(sv.qte))} u.</div>
          ${partIP !== null ? `<div style="font-size:10px;color:var(--green);font-weight:600">${partIP.toFixed(2)}% du CA IP</div>` : ''}
          ${penetBadge}
        </div>`
      : salesAll.length > 0
        ? `<span style="font-size:10px;color:var(--text3);background:rgba(239,68,68,.08);padding:2px 6px;border-radius:6px;font-weight:600">Non vendu</span>`
        : `<span style="color:var(--text4);font-size:11px">—</span>`;
    const wmlCell = wmlPop > 0
      ? `<span style="font-size:10px;padding:2px 7px;border-radius:6px;background:rgba(0,229,160,.12);color:var(--mint);font-weight:700">×${wmlPop}</span>`
      : '<span style="color:var(--text4);font-size:11px">—</span>';
    return `<tr style="transition:background .12s;cursor:pointer" onclick="showBenchDetail(${i})" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background=''">
      <td style="color:var(--text3);font-size:12px">${d.ip_rank_qty}</td>
      <td class="td-name" style="font-size:13px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${d.designation}${froidTag}</td>
      <td><span style="font-size:10px;padding:2px 7px;border-radius:4px;background:${cc}22;color:${cc}">${d.categorie.toUpperCase()}</span></td>
      <td class="td-num" style="text-align:right">${fmtNum(d.ip_qty)}</td>
      <td class="td-num" style="text-align:right">${fmt(d.ip_ca)}</td>
      <td style="text-align:right">${prixDisplay}</td>
      <td class="td-num" style="text-align:right;color:${rotColor}">${d.has_ameli ? d.rot_pharma_jan26.toFixed(1) : '—'}</td>
      <td style="text-align:right">${yoy}</td>
      <td style="text-align:right;font-size:11px;color:var(--text3)">${d.has_ameli ? fmtNum(d.ameli_jan26) : '—'}</td>
      ${wmlBenchMap.size > 0 ? `<td style="text-align:center">${wmlCell}</td>` : ''}
      <td style="padding:6px 10px">${nosVentesHtml}</td>
      <td style="padding:4px 8px">${d.has_ameli && d.ameli_months ? benchSparkline(d.ameli_months) : ''}</td>
    </tr>`;
  }).join('');

  const rotMoy = (() => {
    const withA = BENCHMARK.filter(d => d.has_ameli && d.rot_pharma_jan26 != null);
    return withA.length ? withA.reduce((s, d) => s + d.rot_pharma_jan26, 0) / withA.length : 0;
  })();
  const croissantCount = BENCHMARK.filter(d => d.yoy_jan != null && d.yoy_jan > 0).length;

  const catKeys = ['pp','mi','ch','biosim','generique','nr'];
  const catCardsHtml = catKeys.map(key => {
    const cat = CATS[key] || CATS.mi;
    const prods = key === 'biosim'    ? BENCHMARK.filter(d => isBiosim(d))
      : key === 'generique' ? BENCHMARK.filter(d => isGenerique(d))
      : key === 'nr'        ? BENCHMARK.filter(d => isNonRembourse(d))
      : BENCHMARK.filter(d => d.categorie === key);
    const prodCount = prods.length;
    const caTotal = prods.reduce((s, d) => s + (d.ip_ca || 0), 0);
    const ameliProds = prods.filter(d => d.has_ameli && d.rot_pharma_jan26 != null);
    const rotAvg = ameliProds.length ? ameliProds.reduce((s, d) => s + d.rot_pharma_jan26, 0) / ameliProds.length : null;
    const yoyProds = prods.filter(d => d.yoy_jan != null);
    const yoyAvg = yoyProds.length ? yoyProds.reduce((s, d) => s + d.yoy_jan, 0) / yoyProds.length : null;
    const cc = cat.color;
    return `
      <div style="border-radius:var(--rs);overflow:hidden;background:var(--glass2);border:1px solid var(--border2)">
        <div style="padding:10px 14px;background:${cc}22;border-bottom:1px solid ${cc}44;display:flex;align-items:center;gap:8px">
          <span style="font-size:16px">${cat.icon}</span>
          <span style="font-size:12px;font-weight:700;color:${cc};text-transform:uppercase;letter-spacing:.5px">${cat.label}</span>
        </div>
        <div style="padding:12px 14px;display:flex;flex-direction:column;gap:6px">
          <div style="display:flex;justify-content:space-between;font-size:12px">
            <span style="color:var(--text3)">Produits IP</span>
            <span style="font-weight:600">${fmtNum(prodCount)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px">
            <span style="color:var(--text3)">CA IP</span>
            <span style="font-weight:600">${fmt(caTotal)}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px">
            <span style="color:var(--text3)">Rotation moy.</span>
            <span style="font-weight:600;color:var(--amber)">${rotAvg != null ? rotAvg.toFixed(1)+' boîtes' : '—'}</span>
          </div>
          <div style="display:flex;justify-content:space-between;font-size:12px">
            <span style="color:var(--text3)">YoY moy.</span>
            <span style="font-weight:600;color:${yoyAvg != null ? (yoyAvg > 0 ? 'var(--green)' : 'var(--rose)') : 'var(--text3)'}">${yoyAvg != null ? (yoyAvg > 0 ? '+' : '') + yoyAvg.toFixed(1) + '%' : '—'}</span>
          </div>
        </div>
      </div>`;
  }).join('');

  const ameliOnly = BENCHMARK.filter(d => d.has_ameli && d.rot_pharma_jan26 != null);
  const top3rot = [...ameliOnly].sort((a,b) => b.rot_pharma_jan26 - a.rot_pharma_jan26).slice(0,3);
  const yoyAll = BENCHMARK.filter(d => d.yoy_jan != null);
  const top3yoyUp = [...yoyAll].sort((a,b) => b.yoy_jan - a.yoy_jan).slice(0,3);
  const top3yoyDown = [...yoyAll].sort((a,b) => a.yoy_jan - b.yoy_jan).slice(0,3);

  const insightFeed = [
    ...top3rot.map(d => `<div class="alert-item"><div class="alert-icon" style="background:rgba(0,229,160,.1);color:var(--green)">↑</div><div class="alert-body"><div class="alert-title">Top rotation : ${d.designation}</div><div class="alert-sub">${d.rot_pharma_jan26.toFixed(1)} boîtes/pharma/mois</div></div></div>`),
    ...top3yoyUp.map(d => `<div class="alert-item"><div class="alert-icon" style="background:rgba(0,229,160,.1);color:var(--green)">▲</div><div class="alert-body"><div class="alert-title">Plus forte croissance : ${d.designation}</div><div class="alert-sub">+${d.yoy_jan.toFixed(1)}% YoY</div></div></div>`),
    ...top3yoyDown.map(d => `<div class="alert-item"><div class="alert-icon" style="background:rgba(255,77,109,.1);color:var(--rose)">▼</div><div class="alert-body"><div class="alert-title">Plus forte baisse : ${d.designation}</div><div class="alert-sub">${d.yoy_jan.toFixed(1)}% YoY</div></div></div>`),
  ].join('');

  document.getElementById('bench-content').innerHTML = `
    <div class="fade-up">
      <div class="section-header">
        <div class="section-header-title">
          <div class="section-header-icon">📈</div>
          <div class="section-header-text">
            <h2>Benchmark Ameli</h2>
            <div class="section-header-sub">Référentiel produits IP croisé avec rotation nationale</div>
          </div>
        </div>
      </div>
      <div class="kpi-grid" style="grid-template-columns:repeat(4,1fr);margin-bottom:28px">
        <div class="kpi-card kc-b">
          <div class="kpi-icon">📦</div>
          <div class="kpi-value">${fmtNum(BENCHMARK.length)}</div>
          <div class="kpi-label">Produits référencés IP</div>
        </div>
        <div class="kpi-card kc-g">
          <div class="kpi-icon">💰</div>
          <div class="kpi-value">${fmt(totalIPCa)}</div>
          <div class="kpi-label">CA IP total</div>
        </div>
        <div class="kpi-card kc-p">
          <div class="kpi-icon">🔄</div>
          <div class="kpi-value">${rotMoy.toFixed(1)}</div>
          <div class="kpi-label">Rotation moy./pharma/mois</div>
        </div>
        <div class="kpi-card" style="background:var(--glass2);box-shadow:0 2px 12px rgba(0,0,0,.06)">
          <div class="kpi-icon" style="color:var(--green)">📈</div>
          <div class="kpi-value" style="color:var(--green)">${fmtNum(croissantCount)}</div>
          <div class="kpi-label">Produits marché croissant</div>
        </div>
      </div>

      <div class="card fade-up" style="margin-bottom:24px">
        <div class="card-header">
          <div>
            <div class="card-title">Répartition du portefeuille IP par famille</div>
            <div class="card-subtitle">Analyse par catégorie — CA, rotation Ameli et tendance YoY</div>
          </div>
        </div>
        <div style="padding:20px;display:grid;grid-template-columns:repeat(3,1fr);gap:14px">
          ${catCardsHtml}
        </div>
      </div>

      <div class="card fade-up" style="margin-bottom:24px">
        <div class="card-header">
          <div>
            <div class="card-title">Signaux marché</div>
            <div class="card-subtitle">Top rotations, plus fortes croissances et baisses — Jan 2026</div>
          </div>
        </div>
        <div class="alert-feed" style="padding:8px 20px 16px">${insightFeed}</div>
      </div>

      <div class="card fade-up">
        <div class="card-header" style="flex-wrap:wrap;gap:12px">
          <div>
            <div class="card-title">Référentiel produits IP</div>
            <div class="card-subtitle">${fmtNum(BENCHMARK.length)} produits · rotation nationale Jan 2026 ÷ 19 000 pharmacies</div>
          </div>
          <div class="search-wrap" style="width:260px">
            <span class="search-icon">🔍</span>
            <input type="text" placeholder="Rechercher un produit..." value="${benchSearch}"
              oninput="benchSearch=this.value;renderBenchmark()" />
          </div>
          <button onclick="benchExportCSV()" style="padding:7px 12px;border-radius:10px;border:1.5px solid var(--border2);background:transparent;color:var(--text3);cursor:pointer;font-size:12px;font-weight:600;white-space:nowrap">⬇ CSV</button>
        </div>
        <div style="display:flex;flex-wrap:wrap;gap:8px;padding:12px 20px 4px;align-items:center">
          ${chipsHtml}
          ${salesAll.length > 0 ? `<span style="width:1px;height:20px;background:var(--border2);margin:0 4px"></span>
          ${[
            { key: 'tous', label: `Tous (${fmtNum(BENCHMARK.length)})`, color: '#64748B' },
            { key: 'vendus', label: `Nos ventes (${fmtNum(nVendus)})`, color: '#00E5A0' },
            { key: 'non_vendus', label: `Non vendus (${fmtNum(nNonVendus)})`, color: '#EF4444' },
            ...(wmlBenchMap.size > 0 ? [{ key: 'wml', label: `WML Essentiels (${fmtNum(BENCHMARK.filter(d => wmlBenchMap.has(nnBench(d.designation))).length)})`, color: '#00E5A0' }] : []),
          ].map(t => {
            const active = benchCrossFilter === t.key;
            return `<button onclick="benchCrossFilter='${t.key}';renderBenchmark()"
              style="padding:5px 13px;border-radius:20px;font-size:12px;font-weight:600;border:1.5px solid ${active ? t.color : 'var(--border2)'};background:${active ? t.color + '18' : 'transparent'};color:${active ? t.color : 'var(--text2)'};cursor:pointer;transition:all .15s;white-space:nowrap">${t.label}</button>`;
          }).join('')}` : ''}
        </div>
        <div style="overflow-x:auto">
          <table class="data-table">
            <thead><tr>
              ${thB('ip_rank_qty','Rang','left')}
              <th>Produit</th>
              <th>Cat.</th>
              ${thB('ip_qty','Qté IP')}
              ${thB('ip_ca','CA IP')}
              <th style="text-align:right">Prix IP</th>
              ${thB('rot_pharma_jan26','Rot./pharma/mois')}
              ${thB('yoy_jan','YoY Jan')}
              <th style="text-align:right">France Jan26</th>
              ${wmlBenchMap.size > 0 ? '<th style="text-align:center;color:var(--mint);font-size:11px" title="Nb pharmacies Essentiels Pharma achetant ce produit via le groupement">Groupement</th>' : ''}
              ${salesAll.length > 0 ? thB('notre_ca', 'Nos ventes CA') : ''}
              <th style="text-align:center;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px" title="Tendance Ameli 12 mois">Tendance</th>
            </tr></thead>
            <tbody>${rowsHtml}</tbody>
          </table>
          ${data.length > 200 ? `<div style="padding:12px 20px;font-size:12px;color:var(--text3)">${fmtNum(data.length)} résultats · affichage limité à 200 — affinez la recherche.</div>` : `<div style="padding:8px 20px;font-size:12px;color:var(--text3)">${fmtNum(data.length)} résultat${data.length !== 1 ? 's' : ''}</div>`}
        </div>
      </div>
    </div>
  `;
}

// ── BENCHMARK PRODUCT DETAIL MODAL ────────────
function showBenchDetail(idx) {
  const d = benchCurrentData[idx];
  if (!d) return;

  const nnB = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const { sv, svByPharma } = (() => {
    const allS = getSales();
    const matching = allS.filter(s => nnB(s.artDesignation) === nnB(d.designation));
    const total = matching.reduce((acc, s) => ({ ca: acc.ca + s.mntNetHt, qte: acc.qte + s.qte }), { ca: 0, qte: 0 });
    const byPh = {};
    for (const s of matching) {
      const ph = state.pharmacies.find(p => p.id === s.pharmacyId);
      if (!byPh[s.pharmacyId]) byPh[s.pharmacyId] = { name: ph?.name || '?', color: ph?.color || '#888', ca: 0, qte: 0 };
      byPh[s.pharmacyId].ca  += s.mntNetHt;
      byPh[s.pharmacyId].qte += s.qte;
    }
    return { sv: total, svByPharma: Object.values(byPh).sort((a,b) => b.ca - a.ca) };
  })();

  const cat = CATS[d.categorie] || CATS.mi;
  const cc  = cat.color;

  // Ameli monthly chart labels (13 months ending Jan 2026)
  const ameliLabels = ['Jan25','Fév25','Mar25','Avr25','Mai25','Jun25','Jul25','Aoû25','Sep25','Oct25','Nov25','Déc25','Jan26'];

  const existing = document.getElementById('bench-detail-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'bench-detail-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:20px;width:100%;max-width:720px;max-height:88vh;overflow-y:auto;box-shadow:0 32px 100px rgba(0,0,0,.4)">
      <!-- Header -->
      <div style="padding:20px 24px 16px;border-bottom:1px solid var(--border);display:flex;align-items:flex-start;gap:12px;justify-content:space-between">
        <div>
          <div style="display:flex;align-items:center;gap:8px;margin-bottom:6px">
            <span style="font-size:10px;padding:2px 7px;border-radius:4px;background:${cc}22;color:${cc};font-weight:700">${d.categorie.toUpperCase()}</span>
            ${d.is_froid ? `<span style="font-size:10px;padding:2px 7px;border-radius:4px;background:#dbeafe;color:#1d4ed8">❄️ Froid</span>` : ''}
            ${d.has_ameli ? `<span style="font-size:10px;padding:2px 7px;border-radius:4px;background:rgba(0,229,160,.1);color:var(--green)">SS Remb.</span>` : ''}
            ${d.atc2 ? `<span style="font-size:10px;color:var(--text3)">${d.atc2}</span>` : ''}
          </div>
          <div style="font-size:16px;font-weight:800;line-height:1.3;color:var(--text)">${d.designation}</div>
          ${d.cip13 ? `<div style="font-size:11px;color:var(--text3);margin-top:4px">CIP13 : ${d.cip13} · Rang IP #${d.ip_rank_qty}</div>` : ''}
        </div>
        <button onclick="closeAccessibleModal(document.getElementById('bench-detail-modal'))" aria-label="Fermer" style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:16px;color:var(--text2);flex-shrink:0">✕</button>
      </div>

      <div style="padding:20px 24px;display:grid;grid-template-columns:1fr 1fr;gap:20px">
        <!-- Left: Prix & volumes IP -->
        <div>
          <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">Données Intégral Pharma</div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-bottom:16px">
            <div style="background:var(--bg2);padding:10px 12px;border-radius:10px;text-align:center">
              <div style="font-size:18px;font-weight:800;color:var(--green)">${d.prix_ip > 0 ? fmtP(d.prix_ip) : '—'}</div>
              <div style="font-size:10px;color:var(--text3)">Prix IP</div>
            </div>
            <div style="background:var(--bg2);padding:10px 12px;border-radius:10px;text-align:center">
              <div style="font-size:18px;font-weight:800;color:var(--text)">${d.prix_ht > 0 ? fmtP(d.prix_ht) : '—'}</div>
              <div style="font-size:10px;color:var(--text3)">Prix HT catalogue</div>
            </div>
            ${d.offre_ip > 0 ? `<div style="background:rgba(255,176,32,.08);padding:10px 12px;border-radius:10px;text-align:center;border:1px solid rgba(255,176,32,.2)">
              <div style="font-size:18px;font-weight:800;color:var(--amber)">${fmtP(d.offre_ip)}</div>
              <div style="font-size:10px;color:var(--text3)">Offre promotionnelle</div>
            </div>` : ''}
            ${d.remise_pct > 0 ? `<div style="background:rgba(0,229,160,.06);padding:10px 12px;border-radius:10px;text-align:center">
              <div style="font-size:18px;font-weight:800;color:var(--green)">−${d.remise_pct.toFixed(1)}%</div>
              <div style="font-size:10px;color:var(--text3)">Remise IP</div>
            </div>` : ''}
          </div>
          <div style="background:var(--bg2);padding:14px 16px;border-radius:12px;margin-bottom:16px">
            <div style="display:flex;justify-content:space-between;margin-bottom:8px">
              <span style="font-size:12px;color:var(--text3)">Qté totale IP</span>
              <span style="font-size:13px;font-weight:700">${fmtNum(d.ip_qty)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:8px">
              <span style="font-size:12px;color:var(--text3)">CA total IP</span>
              <span style="font-size:13px;font-weight:700;color:var(--green)">${fmt(d.ip_ca)}</span>
            </div>
            ${d.has_ameli && d.rot_pharma_jan26 ? `<div style="display:flex;justify-content:space-between;margin-bottom:8px">
              <span style="font-size:12px;color:var(--text3)">Rotation/pharma/mois</span>
              <span style="font-size:13px;font-weight:700;color:var(--amber)">${d.rot_pharma_jan26.toFixed(1)}</span>
            </div>` : ''}
            ${d.yoy_jan != null ? `<div style="display:flex;justify-content:space-between">
              <span style="font-size:12px;color:var(--text3)">Tendance YoY</span>
              <span style="font-size:13px;font-weight:700;color:${d.yoy_jan >= 0 ? 'var(--green)' : 'var(--rose)'}">${d.yoy_jan >= 0 ? '+' : ''}${d.yoy_jan.toFixed(1)}%</span>
            </div>` : ''}
          </div>
          <!-- Nos ventes -->
          ${sv.ca > 0 ? `<div style="background:rgba(0,229,160,.06);padding:14px 16px;border-radius:12px;border:1px solid rgba(0,229,160,.15)">
            <div style="font-size:11px;font-weight:700;color:var(--green);text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">Nos ventes</div>
            <div style="display:flex;justify-content:space-between;margin-bottom:6px">
              <span style="font-size:12px;color:var(--text3)">CA total réalisé</span>
              <span style="font-size:14px;font-weight:800;color:var(--green)">${fmt(sv.ca)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;margin-bottom:10px">
              <span style="font-size:12px;color:var(--text3)">Quantité vendue</span>
              <span style="font-size:13px;font-weight:700">${fmtNum(Math.round(sv.qte))} u.</span>
            </div>
            ${d.ip_ca > 0 ? `<div style="display:flex;justify-content:space-between;margin-bottom:10px">
              <span style="font-size:12px;color:var(--text3)">Part du CA IP</span>
              <span style="font-size:13px;font-weight:700;color:var(--green)">${(sv.ca / d.ip_ca * 100).toFixed(2)}%</span>
            </div>` : ''}
            ${svByPharma.length > 1 ? `<div style="border-top:1px solid rgba(0,229,160,.2);padding-top:10px;margin-top:4px">
              <div style="font-size:10px;font-weight:700;color:var(--green);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">Répartition par pharmacie</div>
              ${svByPharma.map(p => `<div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;gap:8px">
                <div style="display:flex;align-items:center;gap:5px;flex:1;min-width:0">
                  <span style="width:7px;height:7px;border-radius:50%;background:${p.color};flex-shrink:0"></span>
                  <span style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.name}</span>
                </div>
                <div style="text-align:right;flex-shrink:0">
                  <span style="font-size:12px;font-weight:700">${fmt(p.ca)}</span>
                  <span style="font-size:10px;color:var(--text3);margin-left:4px">${fmtNum(Math.round(p.qte))}u</span>
                </div>
              </div>`).join('')}
            </div>` : ''}
          </div>` : `<div style="background:var(--bg2);padding:12px 16px;border-radius:12px;text-align:center;color:var(--text3);font-size:12px">Non vendu dans votre secteur</div>`}
        </div>

        <!-- Right: Ameli trend chart -->
        <div>
          ${d.has_ameli && d.ameli_months ? `
          <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.8px;margin-bottom:12px">Données Ameli nationales — 13 mois</div>
          <div style="height:180px;margin-bottom:16px"><canvas id="bench-ameli-chart" style="max-width:100%"></canvas></div>
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
            <div style="background:var(--bg2);padding:10px 12px;border-radius:10px;text-align:center">
              <div style="font-size:15px;font-weight:800;color:var(--green)">${fmtNum(d.ameli_jan26)}</div>
              <div style="font-size:10px;color:var(--text3)">Dispensations Jan26</div>
            </div>
            <div style="background:var(--bg2);padding:10px 12px;border-radius:10px;text-align:center">
              <div style="font-size:15px;font-weight:800;color:var(--text)">${fmtNum(d.ameli_total)}</div>
              <div style="font-size:10px;color:var(--text3)">Total 13 mois</div>
            </div>
          </div>` : `<div style="background:var(--bg2);border-radius:12px;padding:20px;text-align:center;color:var(--text3);font-size:12px;height:200px;display:flex;align-items:center;justify-content:center">Pas de données Ameli pour ce produit</div>`}
        </div>
      </div>

      <!-- Footer actions -->
      <div style="padding:16px 24px;border-top:1px solid var(--border);display:flex;gap:10px;flex-wrap:wrap">
        <button onclick="catAddBenchToSimIdx(${idx})" class="btn btn-primary" style="font-size:12px">+ Ajouter au simulateur</button>
        <button onclick="closeAccessibleModal(document.getElementById('bench-detail-modal'))" class="btn btn-ghost" style="font-size:12px">Fermer</button>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  // Navigation arrow keys (Escape gere par makeAccessibleModal)
  const arrowHandler = (e) => {
    if (e.key === 'ArrowRight') {
      const cur = document.getElementById('bench-detail-modal');
      if (cur) closeAccessibleModal(cur);
      document.removeEventListener('keydown', arrowHandler);
      if (benchCurrentData[idx+1]) setTimeout(() => showBenchDetail(idx+1), 50);
    } else if (e.key === 'ArrowLeft') {
      const cur = document.getElementById('bench-detail-modal');
      if (cur) closeAccessibleModal(cur);
      document.removeEventListener('keydown', arrowHandler);
      if (idx > 0) setTimeout(() => showBenchDetail(idx-1), 50);
    }
  };
  document.addEventListener('keydown', arrowHandler);
  document.body.appendChild(modal);
  makeAccessibleModal(modal);

  // Draw Ameli chart after DOM mount
  if (d.has_ameli && d.ameli_months) {
    setTimeout(() => {
      const ctx = document.getElementById('bench-ameli-chart');
      if (!ctx) return;
      const maxV = Math.max(...d.ameli_months);
      new Chart(ctx, {
        type: 'bar',
        data: {
          labels: ameliLabels,
          datasets: [{
            data: d.ameli_months,
            backgroundColor: d.ameli_months.map((v, i) => i === 12 ? '#dddf4b' : 'rgba(87,174,49,0.4)'),
            borderColor:     d.ameli_months.map((v, i) => i === 12 ? '#c8c93f' : 'rgba(87,174,49,0.7)'),
            borderWidth: 1.5, borderRadius: 4,
          }]
        },
        options: {
          responsive: true, maintainAspectRatio: false,
          plugins: {
            legend: { display: false },
            tooltip: { callbacks: { label: c => ' ' + fmtNum(c.parsed.y) + ' disp.' } },
          },
          scales: {
            x: { grid: { display: false }, ticks: { color: '#64748B', font: { size: 9 } } },
            y: { grid: { color: 'rgba(0,0,0,.05)' }, ticks: { color: '#64748B', font: { size: 9 }, callback: v => fmtNum(v) } },
          }
        }
      });
    }, 60);
  }
}

function catAddBenchToSimIdx(idx) {
  const b = benchCurrentData[idx];
  if (!b) return;
  const already = state.sim.items.find(it => it.designation.toUpperCase() === b.designation.toUpperCase());
  if (already) { already.qty += 1; showToast(`"${b.designation.slice(0,28)}" (qté +1)`, 'info'); return; }
  const puNet = b.prix_ip > 0 ? b.prix_ip : (b.ip_qty > 0 ? b.ip_ca / b.ip_qty : 0);
  state.sim.items.push({
    designation: b.designation, code: b.cip13 || '',
    cat: effectiveCatBench(b), froid: b.is_froid || false,
    puNet, puBrut: puNet * 1.05, qty: 1,
  });
  showToast(`"${b.designation.slice(0,28)}…" ajouté au simulateur ✓`, 'success');
}

// ── PRIORITAIRES ──────────────────────────────
let prioritairesSortBy  = 'ca';   // 'ca' | 'qt' | 'pharma'
let prioritairesCatFilt = 'tous'; // 'tous' | 'pp' | 'mi' | 'ch' | 'biosim' | 'generique' | 'nr'
let prioritairesNbLines = 30;     // 20 | 30 | 50

function renderPrioritaires() {
  const container = document.getElementById('prioritaires-content');
  if (!container) return;

  const fmt  = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v||0);
  const fmtD = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(v||0);
  const fmtN = v => new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(v||0);
  const nn   = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');

  const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  if (!wmlVis.length) {
    container.innerHTML = `<div class="card">
      <div class="empty-state">
        <div class="empty-state-icon" style="opacity:.6">
          <svg width="48" height="48" viewBox="0 0 32 32" fill="none">
            <rect x="12" y="3" width="8" height="26" rx="3" fill="#2F7D1A"/>
            <rect x="3" y="12" width="26" height="8" rx="3" fill="#2F7D1A"/>
          </svg>
        </div>
        <div class="empty-state-title">Aucune donnée groupement disponible</div>
        <div class="empty-state-sub">Les données du groupement n'ont pas été chargées. Importe les ventes pour démarrer.</div>
      </div>
    </div>`;
    return;
  }

  // ── Agréger TOUS les achats de TOUS les adhérents, toutes périodes ─────────
  const BENCH_MAP = new Map();
  if (typeof BENCHMARK !== 'undefined') {
    for (const b of BENCHMARK) BENCH_MAP.set(nn(b.designation), b);
  }
  const CAT_LABELS = { pp:'Petit prix', mi:'Intermédiaire', ch:'Cher', biosim:'Biosimilaire', generique:'Générique', nr:'Non remboursé', froid:'Froid' };
  const CAT_COLORS = { pp:'#22c55e', mi:'#0284c7', ch:'#a855f7', biosim:'#f97316', generique:'#06b6d4', nr:'#ef4444', froid:'#38bdf8' };

  const aggMap = new Map();
  for (const ph of wmlVis) {
    const seen = new Set();
    for (const [nom, ca, mg, qt, ean] of (ph.pr || [])) {
      const k = nn(nom);
      if (!k || ca <= 0) continue;
      if (!aggMap.has(k)) {
        const bench  = BENCH_MAP.get(k);
        const puEst  = qt > 0 ? ca / qt : 0;
        const cat    = bench ? effectiveCatBench(bench) : (puEst > 468 ? 'ch' : puEst > 4.33 ? 'mi' : 'pp');
        const puIP   = bench?.prix_ip > 0 ? bench.prix_ip : (puEst > 0 ? puEst : null);
        aggMap.set(k, { nom, ca:0, mg:0, qt:0, nPharma:0, ean: ean || bench?.cip13 || null, cat, puIP });
      }
      const e = aggMap.get(k);
      e.ca += ca; e.mg += mg; e.qt += qt;
      if (!seen.has(k)) { e.nPharma++; seen.add(k); }
    }
  }

  // ── Filtrer et trier ───────────────────────────────────────────────────────
  let liste = [...aggMap.values()];
  if (prioritairesCatFilt !== 'tous') liste = liste.filter(p => p.cat === prioritairesCatFilt);
  const sortFns = {
    ca:     (a,b) => b.ca - a.ca,
    qt:     (a,b) => b.qt - a.qt,
    pharma: (a,b) => b.nPharma - a.nPharma,
  };
  liste.sort(sortFns[prioritairesSortBy] || sortFns.ca);

  const totalCAAll = liste.reduce((s,p) => s+p.ca, 0);
  const totalQtAll = liste.reduce((s,p) => s+p.qt, 0);
  const nProduits  = liste.length;

  // ── UI ────────────────────────────────────────────────────────────────────
  const tabsDef = [
    {key:'tous',label:'Tous',n:aggMap.size},
    ...['pp','mi','ch','biosim','generique','nr'].map(k=>({key:k,label:CAT_LABELS[k],n:[...aggMap.values()].filter(p=>p.cat===k).length})).filter(t=>t.n>0),
  ];
  const tabsHtml = tabsDef.map(t =>
    `<button onclick="prioritairesCatFilt='${t.key}';renderPrioritaires()"
      style="padding:6px 14px;border-radius:20px;border:1.5px solid ${prioritairesCatFilt===t.key?CAT_COLORS[t.key]||'var(--opso-green)':'var(--border2)'};
      background:${prioritairesCatFilt===t.key?(CAT_COLORS[t.key]||'#2F7D1A')+'18':'transparent'};
      color:${prioritairesCatFilt===t.key?CAT_COLORS[t.key]||'var(--opso-green)':'var(--text3)'};
      font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap">${t.label} <span style="opacity:.6">${t.n}</span></button>`
  ).join('');

  const sortBtns = [
    {key:'ca',    label:'CA HT'},
    {key:'qt',    label:'Volume (unités)'},
    {key:'pharma',label:'Nb pharmacies'},
  ].map(b =>
    `<button onclick="prioritairesSortBy='${b.key}';renderPrioritaires()"
      style="padding:5px 12px;border-radius:8px;border:1.5px solid ${prioritairesSortBy===b.key?'var(--opso-green)':'var(--border2)'};
      background:${prioritairesSortBy===b.key?'rgba(87,174,49,.12)':'transparent'};
      color:${prioritairesSortBy===b.key?'var(--opso-green)':'var(--text3)'};
      font-size:11px;font-weight:700;cursor:pointer">${b.label}</button>`
  ).join('');

  const nbBtns = [20,30,50].map(n =>
    `<button onclick="prioritairesNbLines=${n};renderPrioritaires()"
      style="padding:5px 10px;border-radius:8px;border:1.5px solid ${prioritairesNbLines===n?'var(--opso-green)':'var(--border2)'};
      background:${prioritairesNbLines===n?'rgba(87,174,49,.12)':'transparent'};
      color:${prioritairesNbLines===n?'var(--opso-green)':'var(--text3)'};
      font-size:11px;font-weight:700;cursor:pointer">Top ${n}</button>`
  ).join('');

  const page = liste.slice(0, prioritairesNbLines);
  const maxCA = page[0]?.ca || 1;

  const rowsHtml = page.map((p, i) => {
    const catColor = CAT_COLORS[p.cat] || '#888';
    const catLabel = CAT_LABELS[p.cat] || p.cat;
    const pctCA    = (p.ca / maxCA * 100).toFixed(0);
    const pctTot   = totalCAAll > 0 ? (p.ca / totalCAAll * 100).toFixed(1) : '0';
    return `<tr style="border-bottom:1px solid var(--border);cursor:default">
      <td style="padding:9px 12px;font-size:13px;font-weight:900;color:var(--text3);text-align:center;width:32px">${i+1}</td>
      <td style="padding:9px 14px;max-width:200px">
        <div style="font-size:12px;font-weight:700;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.nom}</div>
        <div style="margin-top:3px;height:3px;border-radius:2px;background:var(--border)">
          <div style="width:${pctCA}%;height:100%;background:${catColor};border-radius:2px;transition:width .4s"></div>
        </div>
      </td>
      <td style="padding:9px 10px;text-align:center">
        <span style="font-size:10px;padding:2px 8px;border-radius:10px;background:${catColor}18;color:${catColor};font-weight:700">${catLabel}</span>
      </td>
      <td style="padding:9px 10px;text-align:center;font-size:11px;color:${p.nPharma>=3?'var(--opso-green)':'var(--text3)'};font-weight:${p.nPharma>=3?'700':'400'}">
        ${p.nPharma} pharm.
      </td>
      <td style="padding:9px 10px;text-align:right;font-size:12px;color:var(--text2)">${fmtN(p.qt)} u</td>
      <td style="padding:9px 10px;text-align:right;font-size:11px;color:var(--text3)">${p.puIP ? fmtD(p.puIP) : '—'}</td>
      <td style="padding:9px 12px;text-align:right">
        <div style="font-size:13px;font-weight:800;color:var(--opso-green)">${fmt(p.ca)}</div>
        <div style="font-size:9px;color:var(--text3)">${pctTot}% du total</div>
      </td>
    </tr>`;
  }).join('');

  container.innerHTML = `
  <div style="padding:0 0 40px">
    <!-- Header controls -->
    <div class="card fade-up" style="margin-bottom:16px;padding:16px 20px">
      <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:12px;margin-bottom:14px">
        <div>
          <div style="font-size:15px;font-weight:800">Sélection produits Essentiels Pharma</div>
          <div style="font-size:11px;color:var(--text3);margin-top:2px">Agrégé sur ${wmlVis.length} pharmacies adhérentes · ${wmlPeriod()} · ${fmtN(nProduits)} références</div>
        </div>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:10px">
        <input id="prio-prospect-name" type="text" placeholder="Nom du prospect (optionnel)"
          style="flex:1;min-width:200px;padding:8px 12px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px">
        <input id="prio-prospect-note" type="text" placeholder="Note libre (optionnel, ex: 'Suite RDV du 15 mai')"
          style="flex:2;min-width:240px;padding:8px 12px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px">
        <button class="btn-opso" onclick="printPrioritairesPDF()"
          style="padding:10px 22px;font-size:13px;white-space:nowrap">
          🖨 Générer PDF prospect
        </button>
      </div>
      <!-- Catégories -->
      <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px">${tabsHtml}</div>
      <!-- Trier par + Nb lignes -->
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <span style="font-size:11px;color:var(--text3);font-weight:600">Trier par :</span>
        ${sortBtns}
        <span style="margin-left:8px;font-size:11px;color:var(--text3);font-weight:600">Afficher :</span>
        ${nbBtns}
      </div>
    </div>

    <!-- Callout : Comment lire ce tableau -->
    <div class="callout fade-up" style="margin-bottom:16px">
      <div class="callout-icon">💡</div>
      <div class="callout-content">
        <div class="callout-title">Comment lire ce tableau</div>
        <div>Les références sont classées par CA HT agrégé sur l'ensemble des adhérents. Filtre par <strong>catégorie</strong> (Petit prix, Intermédiaire, Cher…), tri par <strong>CA</strong>, <strong>volume</strong> ou <strong>nombre de pharmacies</strong>. Une barre couleur indique le poids relatif de chaque produit. Génère un PDF prospect avec le nom et la note pour préparer un RDV ciblé.</div>
      </div>
    </div>

    <!-- KPIs -->
    <div class="cockpit-mini-grid fade-up" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(140px,1fr));gap:12px;margin-bottom:16px">
      <div class="cockpit-mini">
        <div class="cockpit-mini-val">${fmtN(nProduits)}</div>
        <div class="cockpit-mini-label">Références</div>
      </div>
      <div class="cockpit-mini">
        <div class="cockpit-mini-val" style="font-size:18px">${fmt(totalCAAll)}</div>
        <div class="cockpit-mini-label">CA total HT groupement</div>
      </div>
      <div class="cockpit-mini">
        <div class="cockpit-mini-val">${fmtN(totalQtAll)}</div>
        <div class="cockpit-mini-label">Unités achetées</div>
      </div>
      <div class="cockpit-mini">
        <div class="cockpit-mini-val" style="font-size:18px">${fmt(totalCAAll/4)}</div>
        <div class="cockpit-mini-label">Moy. mensuelle</div>
      </div>
    </div>

    <!-- Table -->
    <div class="card fade-up" style="padding:0;overflow:hidden">
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse;min-width:580px">
          <thead>
            <tr style="border-bottom:2px solid var(--border2)">
              <th style="padding:9px 12px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:center">#</th>
              <th style="padding:9px 14px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Produit</th>
              <th style="padding:9px 10px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:center">Catégorie</th>
              <th style="padding:9px 10px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:center">Adhérents</th>
              <th style="padding:9px 10px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:right">Volume</th>
              <th style="padding:9px 10px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:right">PU net IP</th>
              <th style="padding:9px 12px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px;text-align:right">CA HT total</th>
            </tr>
          </thead>
          <tbody>${rowsHtml}</tbody>
        </table>
      </div>
      ${nProduits > prioritairesNbLines ? `<div style="padding:10px 20px;font-size:11px;color:var(--text3);border-top:1px solid var(--border)">${nProduits - prioritairesNbLines} produits supplémentaires — ajustez "Afficher"</div>` : ''}
    </div>
    ${_opsoFooter()}
  </div>`;
}

function printPrioritairesPDF() {
  trackEvent('pdf_generated', {});
  const prospectName = (document.getElementById('prio-prospect-name')?.value || '').trim();
  const prospectNote = (document.getElementById('prio-prospect-note')?.value || '').trim();
  const fmt  = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v||0);
  const fmtD = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(v||0);
  const fmtN = v => new Intl.NumberFormat('fr-FR',{maximumFractionDigits:0}).format(v||0);
  const nn   = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');

  const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const BENCH_MAP = new Map();
  if (typeof BENCHMARK !== 'undefined') {
    for (const b of BENCHMARK) BENCH_MAP.set(nn(b.designation), b);
  }
  const CAT_LABELS = { pp:'Petit prix', mi:'Intermédiaire', ch:'Cher', biosim:'Biosimilaire', generique:'Générique', nr:'Non remboursé', froid:'Froid' };
  const CAT_COLORS = { pp:'#16a34a', mi:'#0284c7', ch:'#9333ea', biosim:'#ea580c', generique:'#0891b2', nr:'#dc2626', froid:'#0369a1' };

  const aggMap = new Map();
  for (const ph of wmlVis) {
    const seen = new Set();
    for (const [nom, ca, mg, qt, ean] of (ph.pr || [])) {
      const k = nn(nom);
      if (!k || ca <= 0) continue;
      if (!aggMap.has(k)) {
        const bench  = BENCH_MAP.get(k);
        const puEst  = qt > 0 ? ca / qt : 0;
        const cat    = bench ? effectiveCatBench(bench) : (puEst > 468 ? 'ch' : puEst > 4.33 ? 'mi' : 'pp');
        const puIP   = bench?.prix_ip > 0 ? bench.prix_ip : (puEst > 0 ? puEst : null);
        aggMap.set(k, { nom, ca:0, qt:0, nPharma:0, cat, puIP });
      }
      const e = aggMap.get(k);
      e.ca += ca; e.qt += qt;
      if (!seen.has(k)) { e.nPharma++; seen.add(k); }
    }
  }

  let liste = [...aggMap.values()];
  if (prioritairesCatFilt !== 'tous') liste = liste.filter(p => p.cat === prioritairesCatFilt);
  const sortFns = { ca:(a,b)=>b.ca-a.ca, qt:(a,b)=>b.qt-a.qt, pharma:(a,b)=>b.nPharma-a.nPharma };
  liste.sort(sortFns[prioritairesSortBy] || sortFns.ca);
  const page = liste.slice(0, prioritairesNbLines);

  const totalCA = page.reduce((s,p) => s+p.ca, 0);
  const totalQt = page.reduce((s,p) => s+p.qt, 0);
  const dateStr = new Date().toLocaleDateString('fr-FR', {day:'2-digit',month:'long',year:'numeric'});
  const catTitre = prioritairesCatFilt === 'tous' ? 'Toutes catégories' : (CAT_LABELS[prioritairesCatFilt] || prioritairesCatFilt);
  const triLabel = {ca:'CA HT décroissant', qt:'Volume décroissant', pharma:'Nb pharmacies décroissant'}[prioritairesSortBy] || 'CA HT';

  const rows = page.map((p, i) => {
    const catColor = CAT_COLORS[p.cat] || '#888';
    const catLabel = CAT_LABELS[p.cat] || p.cat;
    return `<tr class="${i%2===1?'alt':''}">
      <td class="num">${i+1}</td>
      <td class="nom">${p.nom}</td>
      <td class="cat"><span style="color:${catColor};background:${catColor}18;padding:2px 7px;border-radius:8px;font-size:10px;font-weight:700">${catLabel}</span></td>
      <td class="r">${p.nPharma}</td>
      <td class="r">${fmtN(p.qt)}</td>
      <td class="r prix">${p.puIP ? fmtD(p.puIP) : '—'}</td>
      <td class="r ca">${fmt(p.ca)}</td>
    </tr>`;
  }).join('');

  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<title>Essentiels Pharma — Top produits prospect</title>
<style>
  * { box-sizing:border-box; margin:0; padding:0; }
  body { font-family:Arial,sans-serif; color:#1e293b; background:#fff; font-size:12px; }
  .header { background:linear-gradient(135deg,#234614 0%,#256614 60%,#2F7D1A 100%); color:#fff; padding:28px 36px; }
  .header-top { display:flex; align-items:center; justify-content:space-between; margin-bottom:18px; }
  .logo-wrap { display:flex; align-items:center; gap:12px; }
  .logo-box { width:40px; height:40px; background:rgba(255,255,255,.15); border-radius:10px; display:flex; align-items:center; justify-content:center; }
  .brand { font-size:22px; font-weight:900; letter-spacing:-.5px; }
  .brand-sub { font-size:11px; opacity:.75; margin-top:2px; }
  .meta { text-align:right; font-size:11px; opacity:.8; line-height:1.6; }
  .prospect-box { background:rgba(255,255,255,.1); border:1px solid rgba(255,255,255,.2); border-radius:10px; padding:14px 18px; }
  .prospect-label { font-size:10px; opacity:.65; text-transform:uppercase; letter-spacing:.8px; margin-bottom:4px; }
  .prospect-title { font-size:18px; font-weight:900; }
  .prospect-sub { font-size:11px; opacity:.7; margin-top:3px; }
  .kpis { display:flex; border-bottom:2px solid #e2e8f0; }
  .kpi { flex:1; padding:14px 16px; text-align:center; border-right:1px solid #e2e8f0; }
  .kpi:last-child { border-right:none; }
  .kpi-val { font-size:20px; font-weight:900; color:#2F7D1A; }
  .kpi-lab { font-size:9px; color:#4B5B70; text-transform:uppercase; letter-spacing:.5px; margin-top:2px; font-weight:700; }
  .intro { padding:12px 20px; background:#f0fdf4; border-bottom:1px solid #bbf7d0; font-size:11px; color:#166534; line-height:1.5; }
  .intro strong { color:#234614; display:block; margin-bottom:3px; font-size:12px; }
  table { width:100%; border-collapse:collapse; }
  thead tr { background:#f8fafc; border-bottom:2px solid #e2e8f0; }
  th { padding:8px 10px; font-size:9px; color:#4B5B70; font-weight:700; text-transform:uppercase; letter-spacing:.5px; }
  th.r { text-align:right; }
  td { padding:7px 10px; border-bottom:1px solid #f1f5f9; }
  tr.alt td { background:#f9fafb; }
  .num { text-align:center; color:#5B6B7F; font-size:11px; width:28px; }
  .nom { font-weight:600; color:#1e293b; font-size:11.5px; }
  .cat { text-align:center; }
  .r { text-align:right; }
  .prix { color:#475569; }
  .ca { font-size:13px; font-weight:800; color:#2F7D1A; }
  tfoot td { padding:10px; font-weight:900; background:#f0fdf4; border-top:2px solid #2F7D1A; }
  .cta { padding:18px 24px; background:linear-gradient(135deg,#f0fdf4,#dcfce7); border-top:2px solid #2F7D1A; text-align:center; }
  .cta-title { font-size:15px; font-weight:900; color:#234614; margin-bottom:6px; }
  .cta-body { font-size:11px; color:#166534; line-height:1.6; }
  .footer { padding:12px 20px; background:#f8fafc; border-top:1px solid #e2e8f0; display:flex; justify-content:space-between; font-size:10px; color:#4B5B70; }
  @media print {
    body { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    .header,.cta { -webkit-print-color-adjust:exact; print-color-adjust:exact; }
    @page { margin:12mm 10mm; size:A4; }
  }
</style>
</head>
<body>
<div class="header">
  <div class="header-top">
    <div class="logo-wrap">
      <div class="logo-box">
        <svg width="22" height="22" viewBox="0 0 32 32" fill="none"><rect x="12" y="3" width="8" height="26" rx="3" fill="white"/><rect x="3" y="12" width="26" height="8" rx="3" fill="white"/></svg>
      </div>
      <div>
        <div class="brand">Essentiels Pharma</div>
        <div class="brand-sub">Groupement pharmacies indépendantes</div>
      </div>
    </div>
    <div class="meta">Essentiels Pharma<br>Édité le ${dateStr}</div>
  </div>
  <div class="prospect-box">
    <div class="prospect-label">Sélection produits</div>
    <div class="prospect-title">${prospectName ? `Sélection préparée pour : ${prospectName}` : `Top ${page.length} produits achetés par nos adhérents chez Intégral Pharma`}</div>
    <div class="prospect-sub">${catTitre} · Trié par ${triLabel} · Période ${wmlPeriod()} · ${wmlVis.length} pharmacies adhérentes</div>
    ${prospectNote ? `<div class="prospect-sub" style="margin-top:6px;font-style:italic;opacity:.9">${prospectNote}</div>` : ''}
  </div>
</div>

<div class="kpis">
  <div class="kpi"><div class="kpi-val">${wmlVis.length}</div><div class="kpi-lab">Pharmacies adhérentes</div></div>
  <div class="kpi"><div class="kpi-val">${fmt(totalCA)}</div><div class="kpi-lab">CA groupement (sélection)</div></div>
  <div class="kpi"><div class="kpi-val">${fmtN(totalQt)}</div><div class="kpi-lab">Unités achetées</div></div>
  <div class="kpi"><div class="kpi-val">${fmt(totalCA/4)}</div><div class="kpi-lab">Moyenne mensuelle</div></div>
</div>

<div class="intro">
  <strong>📋 Ce que nos adhérents Essentiels Pharma commandent chez Intégral Pharma</strong>
  Liste des ${page.length} produits les plus achetés par les pharmacies du groupement Essentiels Pharma, basée sur les achats réels ${wmlPeriod()}.
  Rejoindre Essentiels Pharma vous donne accès à ces tarifs et à un délégué dédié.
</div>

<table>
  <thead>
    <tr>
      <th>#</th><th>Produit</th><th>Catégorie</th>
      <th class="r">Pharmacies</th><th class="r">Volume (u)</th>
      <th class="r">PU net IP</th><th class="r">CA HT</th>
    </tr>
  </thead>
  <tbody>${rows}</tbody>
  <tfoot>
    <tr>
      <td colspan="3" style="color:#234614;font-size:13px">TOTAL sélection</td>
      <td></td>
      <td class="r" style="color:#234614">${fmtN(totalQt)}</td>
      <td></td>
      <td class="r" style="color:#2F7D1A;font-size:14px">${fmt(totalCA)}</td>
    </tr>
  </tfoot>
</table>

<div class="cta">
  <div class="cta-title">Rejoignez Essentiels Pharma et bénéficiez des mêmes tarifs</div>
  <div class="cta-body">
    En adhérant au groupement Essentiels Pharma, votre pharmacie accède aux tarifs Intégral Pharma négociés
    et à des outils de pilotage exclusifs.<br>
    <strong style="color:#234614">Essentiels Pharma · Groupement pharmacies indépendantes</strong>
  </div>
</div>

<div style="text-align:center;padding:12px 20px;font-size:11px;color:#2F7D1A;font-style:italic;font-family:'Comfortaa',sans-serif;border-top:1px solid #bbf7d0;background:#f0fdf4">
  "Le réflexe santé"
</div>
<div class="footer">
  <span>Essentiels Pharma · Groupement de pharmacies · 2026</span>
  <span style="color:#2F7D1A;font-weight:700">Intégral Pharma × Essentiels Pharma</span>
</div>
<script>window.onload = () => { window.print(); }<\/script>
</body>
</html>`);
  win.document.close();
}

// ── NAV ───────────────────────────────────────
function announce(msg) {
  const el = document.getElementById('aria-announcer');
  if (!el) return;
  el.textContent = '';
  setTimeout(() => { el.textContent = msg; }, 50);
}

function navigate(page) {
  trackEvent('navigate', { to: page });
  // Fermer tout modal ouvert avant de naviguer
  document.querySelectorAll('.modal-overlay, #fiche-visite-modal, #grp-modal').forEach(el => {
    if (el && el.parentNode) closeAccessibleModal(el);
  });
  state.currentPage = page;
  document.querySelectorAll('.nv-tab').forEach(el => el.classList.toggle('on', el.dataset.page === page));
  document.querySelectorAll('.nv-tab, .nv-menu [data-page], .mobile-nav-item').forEach(el => {
    if (el.dataset.page === page) {
      el.setAttribute('aria-current', 'page');
    } else {
      el.removeAttribute('aria-current');
    }
  });
  updateMobileNav(page);
  document.querySelectorAll('.page').forEach(el => el.classList.toggle('active', el.id === `page-${page}`));

  // Re-trigger animation on page change
  const pageEl = document.getElementById('page-' + page);
  if (pageEl) {
    pageEl.style.animation = 'none';
    void pageEl.offsetWidth; // force reflow
    pageEl.style.animation = '';
  }

  const titles = {
    dashboard:  'Cockpit',
    groupement: 'Le Groupement',
    reco:       'Reco produits',
    pharmacies: 'Mes Pharmacies',
    produits:   'Analyse produits',
    import:     'Importer mes ventes',
    admin:      'Administration',
    catalogue:  'Catalogue Intégral Pharma',
    benchmark:  'Benchmark',
    simulateur: 'Simulateur',
    offilog:    'Prix Offilog Live',
    wml:        'CA & Commandes',
    groupements:  'Groupements',
    objectifs:    'Objectifs',
    prioritaires: '⭐ Prioritaires à visiter',
  };
  const pageTitle = titles[page] || page;
  document.getElementById('topbar-title').textContent = pageTitle;
  document.title = pageTitle + ' · Essentiels Pharma';
  announce('Page ' + pageTitle);
  // Indicateur fraîcheur données
  updateDataFreshnessIndicator();

  const renders = {
    dashboard:   renderDashboard,
    groupement:  renderGroupement,
    reco:        renderReco,
    pharmacies:  renderPharmacies,
    produits:    renderProduits,
    import:      renderImport,
    admin:       renderAdmin,
    catalogue:   renderCatalogue,
    benchmark:   renderBenchmark,
    simulateur:  renderSimulator,
    offilog:     renderOffilog,
    wml:         renderWml,
    groupements:  renderGroupements,
    objectifs:    renderObjectifs,
    prioritaires: renderPrioritaires,
  };
  if (renders[page]) renders[page]();
  // Scroll to top on every page navigation
  const _pc = document.getElementById('page-' + page);
  if (_pc) _pc.scrollTop = 0;
  const _pca = document.querySelector('.page.active .page-content, .page-content');
  if (_pca) _pca.scrollTop = 0;
  setTimeout(_refreshNavBadges, 100);
  window.scrollTo(0, 0);
}

function updateDataFreshnessIndicator() {
  const titleEl = document.getElementById('topbar-title');
  if (!titleEl) return;
  const lastImport = state.imports && state.imports.length
    ? [...state.imports].sort((a,b) => new Date(b.importedAt||0) - new Date(a.importedAt||0))[0]
    : null;
  let freshness = '';
  if (lastImport && lastImport.importedAt) {
    const d = new Date(lastImport.importedAt);
    if (!isNaN(d)) {
      const dStr = d.toLocaleDateString('fr-FR', {day:'2-digit', month:'short'});
      freshness = ` <span style="font-size:11px;color:var(--text3);font-weight:500;margin-left:10px">· Données ${dStr}</span>`;
    }
  }
  const baseText = (titleEl.textContent || '').split(' · ')[0];
  if (freshness) {
    titleEl.innerHTML = baseText + freshness;
  }
}

function updateMobileNav(page) {
  document.querySelectorAll('.mobile-nav-item').forEach(el => {
    el.classList.toggle('active', el.dataset.page === page);
  });
}

function updateNavBadge() {
  const badge = document.getElementById('import-badge');
  if (badge) badge.textContent = state.imports.length;
}

// ── SIGNATURE OPSO ────────────────────────────
function _opsoFooter() {
  return `
  <div class="opso-footer-signature" style="margin-top:28px;padding:18px 20px;text-align:center;border-top:1px solid var(--border);color:var(--text3);font-size:11px;line-height:1.6">
    <strong style="color:var(--opso-green-text);font-family:'Comfortaa',sans-serif;font-weight:400;font-size:13px">Essentiels Pharma</strong> <span style="opacity:.5">×</span> <strong style="color:var(--text2)">Intégral Pharma</strong>
    <div style="margin-top:4px;font-style:italic;opacity:.85">« Le réflexe santé »</div>
  </div>`;
}

// ── TOAST queue manager ──────────────────────────────────────
const _MAX_TOASTS = 3;
const _TOAST_DURATION = 3500;

function _ensureToastContainer() {
  let container = document.getElementById('toast-container');
  if (!container) {
    container = document.createElement('div');
    container.id = 'toast-container';
    container.style.cssText = 'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);z-index:10000;display:flex;flex-direction:column-reverse;gap:8px;pointer-events:none;max-width:calc(100vw - 32px)';
    container.setAttribute('role', 'region');
    container.setAttribute('aria-label', 'Notifications');
    document.body.appendChild(container);

    // Sur mobile, decaler vers le haut pour ne pas masquer le mobile-nav
    const mq = window.matchMedia('(max-width: 767px)');
    const updatePos = () => {
      container.style.bottom = mq.matches ? '76px' : '24px';
    };
    if (mq.addEventListener) mq.addEventListener('change', updatePos);
    else if (mq.addListener) mq.addListener(updatePos); // Safari < 14 fallback
    updatePos();
  }
  return container;
}

function showToast(msg, type) {
  type = type || 'info';
  const container = _ensureToastContainer();

  // Limiter le nombre de toasts visibles : on retire le plus ancien
  while (container.children.length >= _MAX_TOASTS) {
    const oldest = container.children[container.children.length - 1]; // dernier dans column-reverse = plus ancien visuel
    if (!oldest) break;
    if (oldest._dismissTimer) clearTimeout(oldest._dismissTimer);
    oldest.style.opacity = '0';
    oldest.style.transform = 'translateY(20px) scale(0.95)';
    container.removeChild(oldest); // retiré du flux pour la boucle, on garde la ref pour cleanup éventuel
  }

  const toast = document.createElement('div');
  toast.id = 'toast-' + Date.now() + '-' + Math.random().toString(36).slice(2,6);
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  toast.className = 'toast-item ' + type;

  const colors = {
    success: { bg: 'linear-gradient(135deg,#256614,#2F7D1A)', stripe: 'rgba(255,255,255,.4)' },
    error:   { bg: 'linear-gradient(135deg,#8c2828,#b73838)', stripe: 'rgba(255,255,255,.4)' },
    warning: { bg: 'linear-gradient(135deg,#8a5208,#b8730c)', stripe: 'rgba(255,255,255,.4)' },
    info:    { bg: 'var(--opso-text)',                       stripe: 'var(--opso-green)' },
  };
  const c = colors[type] || colors.info;

  toast.style.cssText = `
    background: ${c.bg};
    color: #fff;
    padding: 12px 16px 12px 18px;
    border-radius: 12px;
    font-size: 13px;
    font-weight: 600;
    box-shadow: 0 10px 32px rgba(0,0,0,0.20), 0 2px 6px rgba(0,0,0,0.10), inset 0 1px 0 rgba(255,255,255,0.08);
    display: flex;
    align-items: center;
    gap: 10px;
    pointer-events: auto;
    max-width: 420px;
    opacity: 0;
    transform: translateY(20px) scale(0.95);
    transition: opacity 0.25s cubic-bezier(0.16, 1, 0.3, 1), transform 0.32s cubic-bezier(0.16, 1, 0.3, 1);
    cursor: default;
    position: relative;
    overflow: hidden;
  `;

  // Stripe coloré gauche
  const stripe = document.createElement('span');
  stripe.style.cssText = `position:absolute;left:0;top:0;bottom:0;width:4px;background:${c.stripe}`;
  toast.appendChild(stripe);

  // Icone selon type
  const icons = { success: '✓', error: '✕', warning: '⚠', info: 'ℹ' };
  const iconSpan = document.createElement('span');
  iconSpan.style.cssText = 'font-size:16px;font-weight:800;flex-shrink:0;width:20px;text-align:center';
  iconSpan.textContent = icons[type] || icons.info;
  toast.appendChild(iconSpan);

  // Message
  const msgSpan = document.createElement('span');
  msgSpan.style.cssText = 'flex:1;min-width:0;line-height:1.4';
  msgSpan.textContent = msg || '';
  toast.appendChild(msgSpan);

  // Bouton close
  const closeBtn = document.createElement('button');
  closeBtn.setAttribute('aria-label', 'Fermer notification');
  closeBtn.style.cssText = 'background:transparent;border:none;color:#fff;cursor:pointer;font-size:14px;line-height:1;padding:2px 4px;margin-left:4px;flex-shrink:0;border-radius:4px;opacity:0;transition:opacity 0.2s';
  closeBtn.textContent = '✕';
  closeBtn.onclick = () => _dismissToast(toast);
  toast.appendChild(closeBtn);

  // Show close button on hover + pause timer
  toast.addEventListener('mouseenter', () => {
    closeBtn.style.opacity = '1';
    if (toast._dismissTimer) {
      clearTimeout(toast._dismissTimer);
      toast._dismissTimer = null;
    }
  });
  toast.addEventListener('mouseleave', () => {
    closeBtn.style.opacity = '0';
    toast._dismissTimer = setTimeout(() => _dismissToast(toast), 1500);
  });

  // Insert (au début → apparaitra en bas via column-reverse)
  container.insertBefore(toast, container.firstChild);

  // Trigger animation
  requestAnimationFrame(() => {
    toast.style.opacity = '1';
    toast.style.transform = 'translateY(0) scale(1)';
  });

  // Auto-dismiss
  toast._dismissTimer = setTimeout(() => _dismissToast(toast), _TOAST_DURATION);
}

function _dismissToast(toast) {
  if (!toast || !toast.parentNode) return;
  if (toast._dismissTimer) { clearTimeout(toast._dismissTimer); toast._dismissTimer = null; }
  toast.style.opacity = '0';
  toast.style.transform = 'translateY(20px) scale(0.95)';
  setTimeout(() => {
    if (toast && toast.parentNode) toast.remove();
  }, 280);
}

// Helper test (dev) : window._testToasts() dans la console
window._testToasts = function() {
  showToast('Visite enregistrée — bien noté ✓', 'success');
  setTimeout(() => showToast('Mail copié — prêt à envoyer ✓', 'success'), 400);
  setTimeout(() => showToast('Connexion intermittente détectée', 'warning'), 800);
  setTimeout(() => showToast('Erreur lors du chargement', 'error'), 1200);
};

// ── CATALOGUE ────────────────────────────────
let catQuery = '', catCatFilter = 'tous', catPageNum = 1;
let catWmlNames    = new Set(); // populated on renderCatalogue
let catWmlPriceMap = new Map(); // artDesignation normalisé → puNet WML réel
const CAT_PER_PAGE = 30;
let catCurrentData = [];
let _catLeclMap = null;

const normCat = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');

// Remise IP selon tranche de prix HT catalogue
function calcRemiseIP(puBrut) {
  if (!puBrut || puBrut <= 0) return puBrut || 0;
  if (puBrut > 468)  return puBrut - 19.50;
  if (puBrut > 4.33) return puBrut * (1 - 0.039);
  return Math.max(0, puBrut - 0.18);
}

function getCatLeclMap() {
  if (_catLeclMap) return _catLeclMap;
  _catLeclMap = new Map();
  if (typeof OFFILOG !== 'undefined') {
    for (const p of OFFILOG) {
      if (p.ean && p.prix_leclerc > 0) _catLeclMap.set(String(p.ean), p.prix_leclerc);
    }
  }
  return _catLeclMap;
}

function catGetList() {
  if (typeof BENCHMARK === 'undefined') return [];
  const q = catQuery.toLowerCase().trim();
  return BENCHMARK.filter(b => {
    if (q && !b.designation.toLowerCase().includes(q) && !(b.cip13 || '').includes(q)) return false;
    if (catCatFilter === 'froid')     return isFroidBench(b);
    if (catCatFilter === 'generique') return isGenerique(b);
    if (catCatFilter === 'biosim')    return isBiosim(b);
    if (catCatFilter === 'nr')        return effectiveCatBench(b) === 'nr';
    if (catCatFilter !== 'tous')      return effectiveCatBench(b) === catCatFilter;
    return true;
  });
}

function catAddToSim(i) {
  const b = catCurrentData[i];
  if (!b) return;
  const already = state.sim.items.find(it => it.designation === b.designation);
  if (already) { showToast('Déjà dans le simulateur', 'info'); return; }
  const puBrut = b.prix_ht > 0 ? b.prix_ht : (b.prix_ip > 0 ? b.prix_ip / (1 - 0.039) : 0);
  const wmlPuNet = catWmlPriceMap.get(normCat(b.designation));
  const puNet = (wmlPuNet != null && wmlPuNet > 0) ? wmlPuNet : calcRemiseIP(puBrut);
  state.sim.items.push({
    designation: b.designation,
    code:        b.cip13 || '',
    cat:         effectiveCatBench(b),
    froid:       isFroidBench(b),
    puNet,
    puBrut,
    qty:         1,
  });
  showToast(`"${b.designation.slice(0, 28)}…" ajouté au simulateur ✓`, 'success');
  renderCatalogue();
}

function catGoPage(p) { catPageNum = p; renderCatalogue(); }

function catExportCSV() {
  const data = catGetList();
  if (!data.length) { showToast('Aucun produit à exporter', 'error'); return; }
  const header = ['Produit','CIP13','Catégorie','Qtés IP','CA IP','Prix IP','Prix HT','Offre IP','Remb. Ameli','Biosimilaire','Générique','Froid'];
  const rows = data.map(b => [
    `"${(b.designation||'').replace(/"/g,'""')}"`,
    b.cip13||'',
    b.categorie||'',
    b.ip_qty,
    String((b.ip_ca||0).toFixed(2)).replace('.',','),
    b.prix_ip > 0 ? String(b.prix_ip.toFixed(4)).replace('.',',') : '',
    b.prix_ht > 0 ? String(b.prix_ht.toFixed(4)).replace('.',',') : '',
    b.offre_ip > 0 ? String(b.offre_ip.toFixed(4)).replace('.',',') : '',
    b.has_ameli ? 'Oui' : 'Non',
    isBiosim(b) ? 'Oui' : 'Non',
    isGenerique(b) ? 'Oui' : 'Non',
    isFroidBench(b) ? 'Oui' : 'Non',
  ]);
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url;
  const tag = catCatFilter !== 'tous' ? `_${catCatFilter}` : '';
  a.download = `catalogue_ip${tag}_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${data.length} produits`, 'success');
}

function renderCatalogue() {
  const container = document.getElementById('cat-content');
  if (!container) return;

  if (typeof BENCHMARK === 'undefined' || !BENCHMARK.length) {
    container.innerHTML = `<div class="card"><div class="card-body" style="text-align:center;padding:40px;color:var(--text3)">Données benchmark non chargées.</div></div>`;
    return;
  }

  catCurrentData = catGetList();
  const totalPages = Math.max(1, Math.ceil(catCurrentData.length / CAT_PER_PAGE));
  if (catPageNum > totalPages) catPageNum = 1;
  const startIdx = (catPageNum - 1) * CAT_PER_PAGE;
  const page = catCurrentData.slice(startIdx, startIdx + CAT_PER_PAGE);

  // WML cross-ref : combien de pharmacies OPSO achètent chaque produit via WML
  const wmlPopMap = new Map(); // normalisé nom → nb pharmacies
  for (const d of (typeof getWmlVisible === 'function' ? getWmlVisible() : [])) {
    const seen = new Set();
    for (const [nom] of (d.pr||[])) {
      const k = normCat(nom);
      if (k && !seen.has(k)) { seen.add(k); wmlPopMap.set(k, (wmlPopMap.get(k)||0) + 1); }
    }
  }
  catWmlNames = new Set(wmlPopMap.keys()); // mise à jour du filtre module-level

  // WML prix réels : artDesignation normalisé → puNet le plus récent
  if (catWmlPriceMap.size === 0 && typeof WML_STATIC_SALES !== 'undefined') {
    const bestPeriod = new Map();
    for (const s of WML_STATIC_SALES) {
      if (!s.artDesignation || !s.puNet || s.puNet <= 0) continue;
      const k = normCat(s.artDesignation);
      const period = (s.year || 2026) * 100 + (s.month || 1);
      const cur = bestPeriod.get(k);
      if (!cur || period > cur.period) bestPeriod.set(k, { period, puNet: s.puNet });
    }
    for (const [k, v] of bestPeriod) catWmlPriceMap.set(k, v.puNet);
  }
  const wmlPriceMap = catWmlPriceMap;

  // ── KPIs ─────────────────────────────────────
  const nPrix  = BENCHMARK.filter(b => b.prix_ip > 0).length;
  const nAmeli = BENCHMARK.filter(b => b.has_ameli).length;
  const nFroid = BENCHMARK.filter(b => isFroidBench(b)).length;

  // ── Category tabs ────────────────────────────
  const tabDefs = [
    { key: 'tous',      label: 'Tous' },
    { key: 'pp',        label: '✓ Petit prix' },
    { key: 'mi',        label: '📊 Intermédiaire' },
    { key: 'ch',        label: '💎 Cher' },
    { key: 'biosim',    label: '🧬 Biosimilaires' },
    { key: 'generique', label: '💊 Génériques' },
    { key: 'nr',        label: '🔴 Non remboursés' },
    { key: 'froid',     label: '❄️ Froid' },
  ];
  const tabsHtml = tabDefs.map(t => {
    const active = catCatFilter === t.key;
    return `<button onclick="catCatFilter='${t.key}';catPageNum=1;renderCatalogue()"
      class="pill pill-clickable${active ? ' pill-active' : ''}"
      style="font-size:12px;padding:6px 14px;cursor:pointer;white-space:nowrap">${t.label}</button>`;
  }).join('');

  // ── Products ─────────────────────────────────
  const prodsHtml = page.length ? page.map((b, i) => {
    const globalIdx = startIdx + i;
    const cat    = CATS[effectiveCatBench(b)] || CATS.mi;
    const froid  = isFroidBench(b) ? '❄️ ' : '';
    const ameliTag   = b.has_ameli ? `<span style="font-size:10px;padding:1px 5px;background:rgba(0,229,160,.12);color:var(--green);border-radius:4px">🏥 SS</span>` : '';
    const genTag     = isGenerique(b) ? `<span style="font-size:10px;padding:1px 5px;background:rgba(0,229,160,.08);color:#047857;border-radius:4px;border:1px solid rgba(5,150,105,.2)">💊 GEN</span>` : '';
    const biosimTag  = isBiosim(b) ? `<span style="font-size:10px;padding:1px 5px;background:rgba(155,92,255,.1);color:#6334C8;border-radius:4px;border:1px solid rgba(155,92,255,.2)">🧬 BIOSIM</span>` : '';
    const nrTag      = (!b.has_ameli && !isGenerique(b) && !isBiosim(b)) ? `<span style="font-size:10px;padding:1px 5px;background:rgba(255,107,53,.08);color:#A63A0C;border-radius:4px;border:1px solid rgba(255,107,53,.2)">🔴 NR</span>` : '';
    const rotTag     = b.rot_pharma_jan26 > 0 ? `<span style="font-size:10px;color:var(--text3)">↻ ${b.rot_pharma_jan26.toFixed(1)}/mois</span>` : '';
    const cipTag     = b.cip13 ? `<span style="font-size:10px;color:var(--text3)">CIP ${b.cip13}</span>` : '';
    const offreTag   = b.offre_ip > 0 ? `<span style="font-size:10px;padding:1px 5px;background:rgba(255,176,32,.12);color:var(--amber);border-radius:4px">Offre ${fmtP(b.offre_ip)}</span>` : '';
    const wmlPop     = wmlPopMap.get(normCat(b.designation)) || 0;
    const wmlTag     = wmlPop > 0 ? `<span style="font-size:10px;padding:1px 6px;background:rgba(0,229,160,.13);color:var(--mint);border-radius:4px;font-weight:700;border:1px solid rgba(0,229,160,.25)" title="${wmlPop} pharmacie(s) Essentiels Pharma achètent ce produit via le groupement">📦 ×${wmlPop}</span>` : '';
    const prixLecl   = b.cip13 ? (getCatLeclMap().get(String(b.cip13)) || null) : null;
    const leclTag    = prixLecl != null ? `<span style="font-size:10px;padding:1px 5px;background:rgba(0,114,230,.1);color:#0056B3;border-radius:4px;font-weight:700">🛒 ${fmtP(prixLecl)}</span>` : '';
    const wmlPuNet = wmlPriceMap.get(normCat(b.designation));
    const prix = wmlPuNet != null && wmlPuNet > 0
      ? `<div style="text-align:right">
          <div style="font-size:14px;font-weight:700;color:var(--opso-green)">${fmtP(wmlPuNet)}</div>
          <div style="font-size:9px;color:var(--opso-green);font-weight:700;letter-spacing:.03em;text-transform:uppercase">Prix réel IP HT</div>
          ${b.prix_ip > 0 && Math.abs(wmlPuNet - b.prix_ip) > 0.005 ? `<div style="font-size:10px;color:var(--text3);text-decoration:line-through">${fmtP(b.prix_ip)}</div>` : ''}
         </div>`
      : b.prix_ip > 0
        ? `<div style="text-align:right"><div style="font-size:14px;font-weight:700;color:var(--green)">${fmtP(b.prix_ip)}</div>${b.remise_pct > 0 ? `<div style="font-size:10px;color:var(--text3)">−${b.remise_pct.toFixed(1)}%</div>` : ''}</div>`
        : b.prix_ht > 0
          ? `<div style="font-size:14px;color:var(--text2)">${fmtP(b.prix_ht)}</div>`
          : `<div style="font-size:12px;color:var(--text3)">N/D</div>`;
    const inSim = state.sim.items.some(it => it.designation === b.designation);
    const addBtn = inSim
      ? `<button onclick="catAddToSim(${globalIdx})" class="pill" style="background:var(--opso-green-pale);color:var(--opso-green-dark);border:1px solid var(--opso-green);padding:5px 12px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;min-width:72px;justify-content:center">✓ Ajouté</button>`
      : `<button onclick="catAddToSim(${globalIdx})" class="pill pill-clickable" style="background:var(--opso-green);color:#fff;border:1px solid var(--opso-green);padding:5px 12px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;min-width:72px;justify-content:center">+ Sim</button>`;
    return `<div style="display:flex;align-items:center;gap:12px;padding:10px 16px;border-bottom:1px solid var(--border);transition:background .15s;cursor:pointer" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background=''">
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${froid}${b.designation}</div>
        <div style="display:flex;gap:6px;margin-top:3px;align-items:center;flex-wrap:wrap">
          <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${cat.color}22;color:${cat.color}">${cat.label}</span>
          ${genTag}${biosimTag}${nrTag}${ameliTag}${offreTag}
          ${isMobile() ? '' : `${leclTag}${wmlTag}${rotTag}${cipTag}`}
        </div>
      </div>
      <div style="display:flex;align-items:center;gap:10px;flex-shrink:0">${prix}${addBtn}</div>
    </div>`;
  }).join('')
  : `<div class="empty-state">
      <div class="empty-state-icon">🔍</div>
      <div class="empty-state-title">Aucun produit trouvé</div>
      <div class="empty-state-sub">${catQuery ? `Aucun résultat pour « ${catQuery} » dans cette catégorie.` : 'Essaye une autre catégorie ou modifie ta recherche.'}</div>
      <div class="empty-state-action">
        <button class="pill pill-clickable" style="font-size:12px;padding:6px 14px" onclick="catCatFilter='tous';catQuery='';catPageNum=1;renderCatalogue()">Voir tous les produits</button>
      </div>
    </div>`;

  // ── Pagination ───────────────────────────────
  let pagHtml = '';
  if (totalPages > 1) {
    const btns = [];
    const navStyle = 'font-size:12px;padding:6px 12px;cursor:pointer;min-width:34px;justify-content:center';
    if (catPageNum > 1) {
      btns.push(`<button class="pill pill-clickable" style="${navStyle}" onclick="catGoPage(1)">«</button>`);
      btns.push(`<button class="pill pill-clickable" style="${navStyle}" onclick="catGoPage(${catPageNum - 1})">‹</button>`);
    }
    let ps = Math.max(1, catPageNum - 3), pe = Math.min(totalPages, ps + 6);
    if (pe - ps < 6) ps = Math.max(1, pe - 6);
    for (let p = ps; p <= pe; p++) {
      const active = p === catPageNum;
      btns.push(`<button class="pill pill-clickable${active ? ' pill-active' : ''}" style="${navStyle}" onclick="catGoPage(${p})">${p}</button>`);
    }
    if (catPageNum < totalPages) {
      btns.push(`<button class="pill pill-clickable" style="${navStyle}" onclick="catGoPage(${catPageNum + 1})">›</button>`);
      btns.push(`<button class="pill pill-clickable" style="${navStyle}" onclick="catGoPage(${totalPages})">»</button>`);
    }
    pagHtml = `<div style="display:flex;flex-direction:column;align-items:center;gap:10px;padding:18px 16px">
      <div style="font-family:'Comfortaa',sans-serif;font-size:13px;font-weight:700;color:var(--opso-text);letter-spacing:.2px">Page ${catPageNum} <span style="color:var(--text3);font-weight:500">/ ${totalPages}</span></div>
      <div style="display:flex;justify-content:center;gap:6px;flex-wrap:wrap">${btns.join('')}</div>
    </div>`;
  }

  // ── Simulateur shortcut ──────────────────────
  const simCount = state.sim.items.length;
  const simBar = simCount > 0
    ? `<div class="card fade-up" style="margin-bottom:16px;background:linear-gradient(90deg,var(--blue-bg),transparent);border:1px solid rgba(37,99,235,.2);border-left:3px solid var(--green)">
        <div class="card-body" style="display:flex;align-items:center;gap:16px;padding:12px 16px">
          <span style="font-size:20px">🛒</span>
          <div style="flex:1;font-size:13px;font-weight:600">${simCount} produit${simCount > 1 ? 's' : ''} dans le simulateur</div>
          <button class="btn btn-primary" onclick="navigate('simulateur')" style="font-size:12px;padding:6px 16px">Voir le simulateur →</button>
        </div>
      </div>`
    : '';

  // ── Section header premium ───────────────────
  const sectionHeader = `
    <div class="section-header">
      <div class="section-header-title">
        <div class="section-header-icon">💊</div>
        <div class="section-header-text">
          <h2>Catalogue Intégral Pharma</h2>
          <div class="section-header-sub">${fmtNum(BENCHMARK.length)} produits · prix officiels IP</div>
        </div>
      </div>
      <div class="section-header-actions">
        <button onclick="catExportCSV()" class="pill pill-clickable" style="font-size:12px;padding:6px 14px;cursor:pointer">⬇ Export CSV</button>
      </div>
    </div>`;

  // ── Callout intro dismissable ────────────────
  const introCallout = (typeof localStorage !== 'undefined' && localStorage.getItem('opso_catalog_intro_dismissed') === '1') ? '' : `
    <div class="callout" style="margin-bottom:16px;position:relative">
      <div class="callout-icon">💡</div>
      <div class="callout-content">
        <div class="callout-title">Catalogue produits Intégral Pharma</div>
        <div>Filtre par catégorie pour explorer les ${fmtNum(BENCHMARK.length)} produits. Ajoute au simulateur en un clic pour préparer un devis ou une commande.</div>
      </div>
      <button onclick="try{localStorage.setItem('opso_catalog_intro_dismissed','1')}catch(e){};renderCatalogue()" title="Masquer"
        style="position:absolute;top:8px;right:8px;background:transparent;border:none;color:var(--text3);cursor:pointer;font-size:14px;width:24px;height:24px;border-radius:50%;display:flex;align-items:center;justify-content:center">✕</button>
    </div>`;

  container.innerHTML = `
    ${sectionHeader}
    ${introCallout}

    <!-- KPIs -->
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:20px">
      <div class="stat-box">
        <div class="stat-box-label">Produits IP</div>
        <div class="stat-box-value">${fmtNum(BENCHMARK.length)}</div>
        <div class="stat-box-sub">catalogue total</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Avec prix IP</div>
        <div class="stat-box-value" style="color:var(--opso-green-dark)">${fmtNum(nPrix)}</div>
        <div class="stat-box-sub">sur ${fmtNum(BENCHMARK.length)}</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Remboursés SS</div>
        <div class="stat-box-value" style="color:var(--opso-green-dark)">${fmtNum(nAmeli)}</div>
        <div class="stat-box-sub">code Ameli</div>
      </div>
      <div class="stat-box">
        <div class="stat-box-label">Thermosensibles</div>
        <div class="stat-box-value" style="color:var(--opso-warning)">${fmtNum(nFroid)}</div>
        <div class="stat-box-sub">chaîne du froid</div>
      </div>
    </div>

    ${simBar}

    <!-- Search + Filters -->
    <div class="card fade-up" style="margin-bottom:16px">
      <div class="card-body" style="padding:12px 16px">
        <div class="search-wrap" style="margin-bottom:12px">
          <span class="search-icon">🔍</span>
          <input type="text" placeholder="Rechercher par nom ou CIP13…" value="${catQuery}"
            oninput="catQuery=this.value;catPageNum=1;renderCatalogue()"
            style="border:none;background:transparent;outline:none;flex:1;font-size:16px;color:var(--text)" autocomplete="off">
          ${catQuery ? `<button onclick="catQuery='';catPageNum=1;renderCatalogue()" style="background:none;border:none;cursor:pointer;color:var(--text3);font-size:16px">✕</button>` : ''}
        </div>
        <div class="cat-tabs-row" style="display:flex;gap:8px;overflow-x:auto;-webkit-overflow-scrolling:touch;padding-bottom:6px;scrollbar-width:none;flex-wrap:nowrap">${tabsHtml}</div>
      </div>
    </div>

    <!-- Product list -->
    <div class="card fade-up">
      <div class="card-header">
        <div class="card-title">
          ${catCurrentData.length < BENCHMARK.length ? `${fmtNum(catCurrentData.length)} résultats` : `${fmtNum(BENCHMARK.length)} produits`}
        </div>
        <div style="display:flex;align-items:center;gap:10px">
          <span style="font-family:'Comfortaa',sans-serif;font-size:12px;font-weight:700;color:var(--opso-text)">Page ${catPageNum} <span style="color:var(--text3);font-weight:500">/ ${totalPages}</span></span>
        </div>
      </div>
      ${prodsHtml}
      ${pagHtml}
    </div>`;
}

// ── SIMULATEUR ────────────────────────────────
let simSearchQuery = '';

function simProductList() {
  if (typeof BENCHMARK !== 'undefined' && BENCHMARK.length) {
    return BENCHMARK.map(b => ({
      designation: b.designation,
      code:        b.cip13 || '',
      cat:         effectiveCatBench(b),
      froid:       isFroidBench(b),
      puBrut:      b.prix_ht > 0 ? b.prix_ht : (b.prix_ip > 0 ? b.prix_ip / (1 - 0.039) : 0),
      puNet:       b.prix_ip > 0 ? b.prix_ip : (b.ip_qty > 0 ? b.ip_ca / b.ip_qty : 0),
      rot:         b.rot_pharma_jan26 || 0,
      hasAmeli:    b.has_ameli,
    }));
  }
  // Fallback: produits des ventes en mémoire
  const map = {};
  for (const s of state.sales) {
    const k = s.artCode || s.artDesignation;
    if (!map[k]) map[k] = {
      designation: s.artDesignation, code: s.artCode,
      cat: classifyProduct(s), froid: isFroid(s), puNet: s.puNet, rot: 0, hasAmeli: false,
    };
  }
  return Object.values(map);
}

function simCalc() {
  const items = state.sim.items;
  const caTotal    = items.reduce((a, it) => a + it.puNet * it.qty, 0);
  const margeTotal = items.reduce((a, it) => a + Math.max(0, (it.puBrut - it.puNet) * it.qty), 0);
  const bycat = {};
  for (const it of items) {
    const k = it.cat;
    if (!bycat[k]) bycat[k] = { ca: 0, qty: 0 };
    bycat[k].ca  += it.puNet * it.qty;
    bycat[k].qty += it.qty;
  }
  return { caTotal, margeTotal, bycat };
}

function simSuggestions(query) {
  const q = query.toLowerCase().trim();
  if (!q) return [];
  const already = new Set(state.sim.items.map(it => it.designation.toLowerCase()));
  return simProductList()
    .filter(p => p.designation.toLowerCase().includes(q) && !already.has(p.designation.toLowerCase()))
    .sort((a, b) => b.rot - a.rot)
    .slice(0, 8);
}

function simAddProduct(idx) {
  const list = simSuggestions(simSearchQuery);
  const p    = list[idx];
  if (!p) return;
  // Prix réel WML si disponible, sinon calcul par tranche IP
  const wmlPuNet = catWmlPriceMap.get(normCat(p.designation));
  let puBrut = p.puBrut > 0 ? p.puBrut : (p.puNet > 0 ? p.puNet / (1 - 0.039) : 0);
  let puNet  = (wmlPuNet != null && wmlPuNet > 0) ? wmlPuNet : calcRemiseIP(puBrut);
  // Si pharmacie sélectionnée : enrichir avec son puNet historique
  if (state.sim.pharmacyId) {
    const match = state.sales
      .filter(s => s.pharmacyId === state.sim.pharmacyId && (s.artCode === p.code || s.artDesignation === p.designation))
      .sort((a, b) => b.year * 12 + b.month - (a.year * 12 + a.month));
    if (match.length) { puNet = match[0].puNet; puBrut = match[0].puBrut || puBrut; }
  }
  state.sim.items.push({
    designation: p.designation, code: p.code, cat: p.cat, froid: p.froid,
    puNet, puBrut, qty: 1,
  });
  simSearchQuery = '';
  renderSimulator();
}

function simRemove(i) {
  state.sim.items.splice(i, 1);
  renderSimulator();
}

function simUpdateQty(i, v) {
  const qty = Math.max(0, parseFloat(v) || 0);
  state.sim.items[i].qty = qty;
  // Mise à jour partielle des totaux sans full re-render
  const { caTotal, margeTotal } = simCalc();
  const el = document.getElementById('sim-total-ca');
  if (el) el.textContent = fmt(caTotal);
  const el2 = document.getElementById('sim-total-marge');
  if (el2) el2.textContent = fmt(margeTotal);
  const el3 = document.getElementById('sim-line-' + i);
  if (el3) el3.textContent = fmt(state.sim.items[i].puNet * qty);
  updateSimBars();
}

function updateSimBars() {
  const { bycat, caTotal } = simCalc();
  const barsEl = document.getElementById('sim-bars');
  if (!barsEl) return;
  barsEl.innerHTML = Object.entries(bycat)
    .sort((a,b) => b[1].ca - a[1].ca)
    .map(([k, v]) => {
      const cat  = CATS[k] || CATS.mi;
      const pct  = caTotal > 0 ? (v.ca / caTotal * 100).toFixed(0) : 0;
      return `<div style="margin-bottom:10px">
        <div style="display:flex;justify-content:space-between;margin-bottom:4px">
          <span style="font-size:12px;font-weight:600;color:${cat.color}">${cat.icon} ${cat.label}</span>
          <span style="font-size:12px;color:var(--text2)">${fmt(v.ca)} · ${pct}%</span>
        </div>
        <div style="height:6px;background:var(--bg3);border-radius:4px;overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${cat.color};border-radius:4px;transition:width .3s"></div>
        </div>
      </div>`;
    }).join('');
}

function saveSimulation() {
  const sims  = JSON.parse(localStorage.getItem('ip_crm_sims') || '[]');
  const saved = { id: Date.now(), name: state.sim.name, pharmacyId: state.sim.pharmacyId, items: state.sim.items, savedAt: new Date().toISOString() };
  sims.unshift(saved);
  localStorage.setItem('ip_crm_sims', JSON.stringify(sims.slice(0, 20)));
  showToast(`Simulation "${state.sim.name}" sauvegardée`, 'success');
}

function loadSim(id) {
  const sims = JSON.parse(localStorage.getItem('ip_crm_sims') || '[]');
  const sim  = sims.find(s => s.id === id);
  if (!sim) return;
  state.sim = { pharmacyId: sim.pharmacyId, name: sim.name, items: sim.items };
  renderSimulator();
}

function deleteSavedSim(id) {
  const sims = JSON.parse(localStorage.getItem('ip_crm_sims') || '[]').filter(s => s.id !== id);
  localStorage.setItem('ip_crm_sims', JSON.stringify(sims));
  renderSimulator();
}

function printSimulation() {
  const { caTotal, margeTotal } = simCalc();
  const pharmaName = state.sim.pharmacyId
    ? (state.pharmacies.find(p => p.id === state.sim.pharmacyId)?.name || 'Pharmacie')
    : 'Aucune pharmacie';
  const rows = state.sim.items.map(it => {
    const froid = it.froid ? ' ❄️' : '';
    return `<tr><td>${it.designation}${froid}</td><td style="text-align:center">${it.qty}</td><td style="text-align:right">${fmt(it.puNet)}</td><td style="text-align:right;font-weight:600">${fmt(it.puNet * it.qty)}</td></tr>`;
  }).join('');
  const win = window.open('', '_blank');
  win.document.write(`<!DOCTYPE html><html><head><title>Simulation — ${state.sim.name}</title>
  <style>body{font-family:Arial,sans-serif;padding:30px;color:#111}h1{font-size:20px;margin-bottom:4px}p{color:#666;font-size:13px;margin-bottom:20px}table{width:100%;border-collapse:collapse}th{background:#f0f2f8;text-align:left;padding:8px 10px;font-size:12px}td{padding:7px 10px;border-bottom:1px solid #eee;font-size:13px}.total{background:#f7f8fc;font-weight:700}</style>
  </head><body>
  <h1>🎯 ${state.sim.name}</h1>
  <p>Pharmacie : ${pharmaName} · ${new Date().toLocaleDateString('fr-FR')}</p>
  <table><thead><tr><th>Désignation</th><th style="text-align:center">Qté</th><th style="text-align:right">PU net</th><th style="text-align:right">CA HT</th></tr></thead>
  <tbody>${rows}</tbody>
  <tfoot><tr class="total"><td colspan="3">TOTAL CA HT</td><td style="text-align:right">${fmt(caTotal)}</td></tr></tfoot>
  </table></body></html>`);
  win.document.close();
  win.print();
}

function buildSuggestHtml() {
  const suggestions = simSuggestions(simSearchQuery);
  if (!simSearchQuery || !suggestions.length) return '';
  return `<div class="sim-suggestions">
    ${suggestions.map((p, i) => {
      const cat   = CATS[p.cat] || CATS.mi;
      const froid = p.froid ? '❄️ ' : '';
      const rot   = p.hasAmeli && p.rot ? `<span style="font-size:11px;color:var(--green)">↻ ${p.rot.toFixed(1)}/mois</span>` : '';
      return `<div class="sim-suggest-item" onclick="simAddProduct(${i})">
        <div style="flex:1;min-width:0">
          <div class="sim-suggest-name">${froid}${p.designation}</div>
          <div style="display:flex;gap:6px;margin-top:2px;align-items:center">
            <span style="font-size:10px;padding:1px 6px;border-radius:4px;background:${cat.color}22;color:${cat.color}">${cat.label}</span>
            ${rot}
          </div>
        </div>
        <span style="font-size:12px;color:var(--text2);white-space:nowrap">${fmt(p.puNet)} / u</span>
        <span style="font-size:18px;color:var(--green);font-weight:700">+</span>
      </div>`;
    }).join('')}
  </div>`;
}

function simRefreshSuggestions() {
  const wrap = document.getElementById('sim-suggestions-wrap');
  if (wrap) wrap.innerHTML = buildSuggestHtml();
  const clearBtn = document.getElementById('sim-clear-btn');
  if (clearBtn) clearBtn.style.display = simSearchQuery ? '' : 'none';
}

function simAddOffilog(produit, puNet) {
  if (!puNet || puNet <= 0) { showToast('Prix non disponible pour ce produit', 'error'); return; }
  const already = state.sim.items.find(it => it.designation.toLowerCase() === produit.toLowerCase());
  if (already) { already.qty += 1; showToast(`${produit.slice(0,40)} (+1)`, 'info'); return; }
  state.sim.items.push({ designation: produit, code: '', cat: 'nr', froid: false, puNet, puBrut: puNet * 1.05, qty: 1 });
  showToast(`${produit.slice(0,40)} ajouté au simulateur`, 'success');
}

function simReconduire() {
  if (!state.sim.pharmacyId) return;
  const phSales = getSales({ pharmacyId: state.sim.pharmacyId });
  if (!phSales.length) { showToast('Aucune donnée pour cette pharmacie', 'error'); return; }
  const { year, month } = getCurrentPeriod(phSales);
  const lastSales = year ? getSales({ pharmacyId: state.sim.pharmacyId, year, month }) : phSales;

  const aggMap = {};
  for (const s of lastSales) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!aggMap[k]) aggMap[k] = { designation: s.artDesignation, artCode: s.artCode, puNet: s.puNet, qte: 0, cat: classifyProduct(s) };
    aggMap[k].qte += s.qte;
    if (s.puNet > 0) aggMap[k].puNet = s.puNet;
  }

  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const items = Object.values(aggMap)
    .filter(r => r.qte > 0 && r.puNet > 0)
    .map(r => {
      const bench = typeof BENCHMARK !== 'undefined' ? BENCHMARK.find(b => nn(b.designation) === nn(r.designation)) : null;
      return {
        designation: r.designation,
        puNet: r.puNet,
        qty: Math.max(1, Math.round(r.qte)),
        cat: r.cat,
        froid: bench?.is_froid || false,
        hasAmeli: bench?.has_ameli || false,
        rot: bench?.rot_pharma_jan26 || null,
      };
    })
    .sort((a, b) => (b.qty * b.puNet) - (a.qty * a.puNet));

  state.sim.items = items;
  showToast(`${items.length} produits chargés depuis ${monthName(month)} ${year}`, 'success');
  renderSimulator();
}

function simExportCSV() {
  if (!state.sim.items.length) { showToast('Panier vide', 'error'); return; }
  const { caTotal } = simCalc();
  const pharmaName = state.sim.pharmacyId
    ? (state.pharmacies.find(p => p.id === state.sim.pharmacyId)?.name || 'Pharmacie')
    : 'Simulation';
  const header = ['Désignation','Famille','Qté','PU Net HT','Total HT'];
  const rows = state.sim.items.map(it => {
    const cat = CATS[it.cat] || CATS.mi;
    return [
      `"${(it.designation||'').replace(/"/g,'""')}"`,
      cat.label,
      it.qty,
      it.puNet.toFixed(4),
      (it.qty * it.puNet).toFixed(2),
    ].join(';');
  });
  rows.push(`"TOTAL";;;;;${caTotal.toFixed(2)}`);
  const csv = [header.join(';'), ...rows].join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${state.sim.name.replace(/\s+/g,'_')}_${pharmaName.replace(/\s+/g,'_')}.csv`;
  a.click();
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${state.sim.items.length} lignes`, 'success');
}

function renderSimulator() {
  const container = document.getElementById('simul-content');
  if (!container) return;

  const { caTotal, margeTotal } = simCalc();
  const savedSims = JSON.parse(localStorage.getItem('ip_crm_sims') || '[]');

  // Comparaison avec la dernière commande de la pharmacie sélectionnée
  let compHtml = '';
  if (state.sim.pharmacyId) {
    const allPhSales = getSales({ pharmacyId: state.sim.pharmacyId });
    const { year: curY, month: curM } = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
    const lastSales  = curY ? getSales({ pharmacyId: state.sim.pharmacyId, year: curY, month: curM }) : allPhSales;
    const lastCA     = sumCA(lastSales);
    const lastQte    = sumQte(lastSales);
    const lastNbRef  = new Set(lastSales.map(s => s.artCode)).size;
    const pharmaName = state.pharmacies.find(p => p.id === state.sim.pharmacyId)?.name || '';
    const delta      = lastCA > 0 ? deltaBadge(caTotal, lastCA) : '';
    compHtml = `
      <div class="card sim-card" style="margin-top:0">
        <div class="card-header">
          <div class="card-title">Vs dernière commande</div>
          <div class="card-subtitle">${pharmaName}</div>
        </div>
        <div class="card-body" style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px">
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">CA actuel</div>
            <div class="sim-mini-val">${fmt(lastCA)}</div>
          </div>
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">CA simulé</div>
            <div class="sim-mini-val" style="color:var(--green)">${fmt(caTotal)}</div>
          </div>
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">Évolution</div>
            <div class="sim-mini-val">${lastCA > 0 ? delta : '—'}</div>
          </div>
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">Refs actuelles</div>
            <div class="sim-mini-val">${lastNbRef}</div>
          </div>
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">Refs simulées</div>
            <div class="sim-mini-val" style="color:var(--green)">${state.sim.items.length}</div>
          </div>
          <div class="sim-mini-kpi">
            <div class="sim-mini-label">Qté actuelle</div>
            <div class="sim-mini-val">${fmtNum(Math.round(lastQte))}</div>
          </div>
        </div>
      </div>`;
  }

  // Liste items
  const itemsHtml = state.sim.items.length
    ? state.sim.items.map((it, i) => {
        const cat  = CATS[it.cat] || CATS.mi;
        const froid = it.froid ? '<span title="Thermosensible" style="font-size:12px">❄️</span> ' : '';
        return `<div class="sim-item">
          <div class="sim-item-left">
            <div class="sim-item-name">${froid}${it.designation}</div>
            <div style="display:flex;gap:6px;margin-top:4px;align-items:center">
              <span style="font-size:11px;padding:2px 7px;border-radius:4px;background:${cat.color}22;color:${cat.color}">${cat.label}</span>
              <span style="font-size:11px;color:var(--text3)">PU ${fmt(it.puNet)}</span>
            </div>
          </div>
          <div class="sim-item-right">
            <input type="number" min="0" step="1" value="${it.qty}"
              oninput="simUpdateQty(${i},this.value)"
              style="width:64px;text-align:center;border:1px solid var(--border2);border-radius:8px;padding:5px 6px;font-size:13px;font-weight:600;background:var(--bg2)">
            <div class="sim-line-ca" id="sim-line-${i}">${fmt(it.puNet * it.qty)}</div>
            <button onclick="simRemove(${i})" title="Retirer" style="background:none;border:none;cursor:pointer;color:var(--text3);font-size:16px;padding:4px">✕</button>
          </div>
        </div>`;
      }).join('')
    : `<div class="empty-state">
        <div class="empty-state-icon">🛒</div>
        <div class="empty-state-title">Panier vide</div>
        <div class="empty-state-sub">Cherche un produit ci-dessus ou va dans le Catalogue IP pour ajouter des références.</div>
        <div class="empty-state-action">
          <button class="pill pill-clickable" onclick="navigate('catalogue')">Ouvrir le catalogue →</button>
        </div>
      </div>`;

  // Sauvegardes
  const savedHtml = savedSims.length
    ? savedSims.map(s => {
        const ph = s.pharmacyId ? state.pharmacies.find(p => p.id === s.pharmacyId)?.name : null;
        const d  = new Date(s.savedAt).toLocaleDateString('fr-FR', { day:'2-digit', month:'short' });
        return `<div class="sim-saved-item">
          <div style="flex:1;min-width:0">
            <div style="font-weight:600;font-size:13px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${s.name}</div>
            <div style="font-size:11px;color:var(--text3)">${ph ? ph + ' · ' : ''}${s.items.length} réf. · ${d}</div>
          </div>
          <button onclick="loadSim(${s.id})" class="btn btn-ghost" style="padding:3px 10px;font-size:12px">Charger</button>
          <button onclick="deleteSavedSim(${s.id})" style="background:none;border:none;cursor:pointer;color:var(--rose);font-size:14px;padding:4px">✕</button>
        </div>`;
      }).join('')
    : '<div style="font-size:12px;color:var(--text3);padding:12px 0">Aucune simulation sauvegardée</div>';

  const pharmaOptions = state.pharmacies.map(p =>
    `<option value="${p.id}" ${state.sim.pharmacyId === p.id ? 'selected' : ''}>${p.name}</option>`
  ).join('');

  // Suggestions built on-demand via buildSuggestHtml() / simRefreshSuggestions()

  const simIntroDismissed = localStorage.getItem('opso_sim_intro_dismissed') === '1';
  const simIntroHtml = simIntroDismissed ? '' : `
    <div class="callout" style="margin-bottom:14px" id="sim-intro-callout">
      <div class="callout-icon">💡</div>
      <div class="callout-content">
        <div class="callout-title">Comment utiliser le simulateur</div>
        <div>Recherche un produit, ajuste la quantité, puis imprime ou sauvegarde la simulation pour ton client.</div>
      </div>
      <button onclick="localStorage.setItem('opso_sim_intro_dismissed','1');document.getElementById('sim-intro-callout').remove()" style="background:none;border:none;cursor:pointer;color:var(--text3);font-size:16px;padding:4px;align-self:flex-start" title="Masquer">✕</button>
    </div>`;

  const totalUnits = state.sim.items.reduce((s,i)=>s+(+i.qty||0),0);
  const margePct = caTotal > 0 ? (margeTotal / caTotal * 100).toFixed(1) + '%' : '—';

  container.innerHTML = `
    <!-- Section header -->
    <div class="section-header">
      <div class="section-header-title">
        <div class="section-header-icon">🧮</div>
        <div class="section-header-text">
          <h2>Simulateur</h2>
          <div class="section-header-sub">Préparez un devis ou une commande personnalisée</div>
        </div>
      </div>
      <div class="section-header-actions">
        ${state.sim.pharmacyId ? `<button class="pill pill-clickable" onclick="simReconduire()" title="Recharger les produits de la dernière commande de cette pharmacie" style="color:var(--opso-green-dark);border-color:rgba(87,174,49,.3)">♻️ Reconduire</button>` : ''}
        <button class="btn-opso" onclick="saveSimulation()">💾 Sauvegarder</button>
        <button class="pill pill-clickable" onclick="printSimulation()">🖨 Imprimer</button>
        <button class="pill pill-clickable" onclick="simExportCSV()" title="Exporter le panier en CSV">⬇ CSV</button>
        <button class="pill pill-clickable" onclick="if(state.sim.items.length > 0 && confirm('Vider le panier de '+state.sim.items.length+' produits ?')){state.sim.items=[];renderSimulator();}" style="color:var(--opso-danger);border-color:rgba(183,56,56,.25)">🗑 Vider</button>
      </div>
    </div>

    ${simIntroHtml}

    <!-- Hero KPIs -->
    <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin-bottom:20px">
      <div class="stat-box" style="border-left:3px solid var(--opso-green)">
        <div class="stat-box-label">CA HT total</div>
        <div class="stat-box-value">${fmt(caTotal)}</div>
        <div class="stat-box-sub">${state.sim.items.length} produit${state.sim.items.length>1?'s':''}</div>
      </div>
      <div class="stat-box" style="border-left:3px solid var(--opso-warning)">
        <div class="stat-box-label">Marge brute (est.)</div>
        <div class="stat-box-value">${fmt(margeTotal)}</div>
        <div class="stat-box-sub">${margePct}</div>
      </div>
      <div class="stat-box" style="border-left:3px solid var(--opso-green-dark)">
        <div class="stat-box-label">Nb références</div>
        <div class="stat-box-value">${state.sim.items.length}</div>
        <div class="stat-box-sub">${totalUnits} unité${totalUnits>1?'s':''}</div>
      </div>
    </div>

    <!-- Header controls -->
    <div class="card fade-up sim-header-card">
      <div class="card-body" style="display:flex;flex-wrap:wrap;gap:12px;align-items:center">
        <select onchange="state.sim.pharmacyId=this.value||null;renderSimulator()"
          style="flex:1;min-width:160px;padding:7px 10px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:13px;color:var(--text)">
          <option value="">Aucune pharmacie cible</option>
          ${pharmaOptions}
        </select>
        <input type="text" value="${state.sim.name}"
          oninput="state.sim.name=this.value"
          placeholder="Nom de la simulation"
          style="flex:1;min-width:160px;padding:7px 10px;border:1px solid var(--border2);border-radius:10px;background:var(--bg2);font-size:13px">
      </div>
    </div>

    <div class="sim-layout fade-up">

      <!-- Colonne gauche : produits -->
      <div class="sim-col-left">

        <!-- Recherche produit -->
        <div class="card" style="position:relative">
          <div class="card-body" style="padding:12px 16px">
            <div class="search-wrap">
              <span class="search-icon">🔍</span>
              <input id="sim-search-input" type="text" placeholder="Ajouter un produit au panier..." value="${simSearchQuery}"
                oninput="simSearchQuery=this.value;simRefreshSuggestions()"
                onkeydown="if(event.key==='Escape'){simSearchQuery='';simRefreshSuggestions()}"
                style="border:none;background:transparent;outline:none;flex:1;font-size:13px;color:var(--text)"
                autocomplete="off">
              <button id="sim-clear-btn" onclick="simSearchQuery='';simRefreshSuggestions()" style="background:none;border:none;cursor:pointer;color:var(--text3);font-size:16px;display:${simSearchQuery ? '' : 'none'}">✕</button>
            </div>
          </div>
          <div id="sim-suggestions-wrap">${buildSuggestHtml()}</div>
        </div>

        <!-- Liste des produits -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">Panier (${state.sim.items.length} réf.)</div>
            ${state.sim.items.length ? `<span style="font-size:13px;font-weight:600;color:var(--green)">${fmt(caTotal)}</span>` : ''}
          </div>
          <div>${itemsHtml}</div>
        </div>

        <!-- Simulations sauvegardées -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">Simulations sauvegardées</div>
          </div>
          <div class="card-body">
            <div class="sim-saved-list">${savedHtml}</div>
          </div>
        </div>
      </div>

      <!-- Colonne droite : totaux + analyse -->
      <div class="sim-col-right">

        <!-- KPIs totaux -->
        <div class="card kpi-hero" style="margin-bottom:16px">
          <div class="card-body" style="padding:20px">
            <div style="font-size:12px;color:#fff;font-weight:500;margin-bottom:6px">CA HT TOTAL SIMULÉ</div>
            <div id="sim-total-ca" style="font-family:'Comfortaa',sans-serif;font-size:32px;font-weight:400;color:#fff;letter-spacing:-1px">${fmt(caTotal)}</div>
            <div style="display:flex;gap:20px;margin-top:16px">
              <div>
                <div style="font-size:11px;color:#fff">Marge brute (est.)</div>
                <div id="sim-total-marge" style="font-size:16px;font-weight:700;color:#fff">${fmt(margeTotal)}</div>
              </div>
              <div>
                <div style="font-size:11px;color:#fff">Nb références</div>
                <div style="font-size:16px;font-weight:700;color:#fff">${state.sim.items.length}</div>
              </div>
            </div>
          </div>
        </div>

        <!-- Répartition catégories -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">Répartition par famille</div>
          </div>
          <div class="card-body" id="sim-bars">
            ${state.sim.items.length === 0
              ? '<div style="font-size:12px;color:var(--text3);padding:8px 0">Ajoutez des produits pour voir la répartition</div>'
              : '<!-- sera rempli par updateSimBars -->'}
          </div>
        </div>

        ${compHtml}
      </div>
    </div>
  `;

  // Render bars
  if (state.sim.items.length) updateSimBars();
}

// ── OFFILOG ──────────────────────────────────
const OFFILOG_ORANGE = '#FF6B35';
const OFFILOG_PER    = 30;

const UNIVERS_META = {
  'Dermo / Hydratation / Réparation': { color:'#E91E8C', bg:'#fce4f0', icon:'💧' },
  'Bébé &amp; Famille':               { color:'#4CAF50', bg:'#e8f5e9', icon:'🍼' },
  'Solaires':                          { color:'#FF9800', bg:'#fff3e0', icon:'☀️' },
  'Capillaire':                        { color:'#9C27B0', bg:'#f3e5f5', icon:'💆' },
  'Hygiène corporelle':                { color:'#2196F3', bg:'#e3f2fd', icon:'🚿' },
  'Hygiène bucco-dentaire':            { color:'#00BCD4', bg:'#e0f7fa', icon:'🦷' },
  'Huiles essentielles / Aromathérapie':{ color:'#8BC34A', bg:'#f1f8e9', icon:'🌿' },
  'Vitalité / Immunité / Vitamines':   { color:'#FF5722', bg:'#fbe9e7', icon:'⚡' },
  'Premiers secours / Pansements':     { color:'#F44336', bg:'#ffebee', icon:'🩹' },
  'Allergies / Nez / Respiration':     { color:'#03A9F4', bg:'#e1f5fe', icon:'🌸' },
  'Stress / Sommeil':                  { color:'#673AB7', bg:'#ede7f6', icon:'🌙' },
  'Maquillage / Beauté':               { color:'#E91E63', bg:'#fce4ec', icon:'💄' },
  'Digestion / Transit / Microbiote':  { color:'#795548', bg:'#efebe9', icon:'🌱' },
  'Vétérinaire':                       { color:'#607D8B', bg:'#eceff1', icon:'🐾' },
  'Articulations / Mobilité':          { color:'#FF6B35', bg:'#fff0eb', icon:'🦴' },
  'Jambes légères / Circulation':      { color:'#F06292', bg:'#fce4ec', icon:'🦵' },
  'Minceur / Silhouette':              { color:'#AB47BC', bg:'#f3e5f5', icon:'✨' },
  'Anti-moustiques &amp; Voyage':      { color:'#26C6DA', bg:'#e0f7fa', icon:'🌍' },
  'Non classé':                        { color:'#90A4AE', bg:'#f5f7f9', icon:'📦' },
};
function univMeta(u) {
  return UNIVERS_META[u] || { color:'#90A4AE', bg:'#f5f7f9', icon:'📦' };
}
let offiQuery = '', offiRole = 'tous', offiUnivers = 'tous', offiMarque = 'tous', offiSaison = 'tous', offiPageNum = 1, offiView = 'cards';

const OFFI_FAV_KEY = 'ip_crm_offi_favs';
function getOffiFavs() { try { return new Set(JSON.parse(localStorage.getItem(OFFI_FAV_KEY)||'[]')); } catch { return new Set(); } }
function toggleOffiFav(ean) {
  const favs = getOffiFavs();
  if (favs.has(ean)) favs.delete(ean); else favs.add(ean);
  localStorage.setItem(OFFI_FAV_KEY, JSON.stringify([...favs]));
  renderOffilog();
}
let offiCurrentData = [];
let offiDetailProduct = null; // currently shown in detail modal

const ROLE_META = {
  'Héros':           { color: '#FFD700', bg: '#FFD70022', icon: '⭐' },
  'Héros / Soutien': { color: '#FFD700', bg: '#FFD70018', icon: '⭐' },
  'Soutien fort':    { color: '#00E5A0', bg: '#00E5A018', icon: '💪' },
  'Soutien':         { color: '#64748B', bg: '#64748B18', icon: '→' },
  'Image':           { color: '#9B5CFF', bg: '#9B5CFF18', icon: '🎨' },
  'Opportunité':     { color: '#FF6B35', bg: '#FF6B3518', icon: '🎯' },
};

function roleMeta(role) {
  return ROLE_META[role] || { color: '#64748B', bg: '#64748B18', icon: '·' };
}

function fmtP(n) {
  if (n == null || isNaN(n)) return '—';
  return n.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' €';
}

function roleBadge(role) {
  const m = roleMeta(role);
  return `<span style="font-size:11px;padding:3px 10px;border-radius:20px;background:${m.bg};color:${m.color};font-weight:700;letter-spacing:.1px;white-space:nowrap">${m.icon} ${role}</span>`;
}

function offiGetList() {
  if (typeof OFFILOG === 'undefined') return [];
  const q = offiQuery.toLowerCase().trim();
  let list = OFFILOG.filter(p => {
    if (q && !p.produit.toLowerCase().includes(q) &&
        !(p.ean || '').includes(q) &&
        !(p.marque || '').toLowerCase().includes(q)) return false;
    if (offiRole === 'bestsellers') return p.rang_vente != null;
    if (offiRole === 'pharmacie') return p.prix_pharmacie != null && p.prix_pharmacie > 0;
    if (offiRole === 'favoris') return p.ean && getOffiFavs().has(p.ean);
    if (offiRole !== 'tous' && offiRole === 'offilog' && !p.dans_offilog) return false;
    if (offiRole !== 'tous' && offiRole !== 'offilog' && offiRole !== 'pharmacie' && p.role !== offiRole) return false;
    if (offiUnivers !== 'tous' && p.univers !== offiUnivers) return false;
    if (offiMarque !== 'tous' && p.marque !== offiMarque) return false;
    if (offiSaison === 'pe' && p.saison !== 'Printemps/Été') return false;
    if (offiSaison === 'ah' && p.saison !== 'Automne/Hiver') return false;
    if (offiSaison === 'annee' && p.saison !== 'Toute année' && p.saison != null) return false;
    return true;
  });
  // Trier par rang_vente si filtre best-sellers actif
  if (offiRole === 'bestsellers') list.sort((a, b) => (a.rang_vente || 999) - (b.rang_vente || 999));
  return list;
}

function offiGoPage(p) { offiPageNum = p; renderOffilog(); }
function offiSetRole(r) { offiRole = r; offiPageNum = 1; renderOffilog(); }
function offiSetUnivers(u) { offiUnivers = u; offiPageNum = 1; renderOffilog(); }
function offiSetMarque(m) { offiMarque = m; offiPageNum = 1; renderOffilog(); }
function offiSetSaison(s) { offiSaison = s; offiPageNum = 1; renderOffilog(); }
function offiExportCSV() {
  const list = offiGetList();
  const lm = benchMaps().leclEan;
  const header = ['Produit','Marque','EAN','Univers','Role','Dans Offilog','Prix IP','Prix Live','Ma Pharmacie','Drakkars','Cap3000','E.Leclerc','Pharmazon','Prix Public','Marge %','Potentiel','Rang Vente'];
  const rows = list.map(p => {
    const leclerc = (p.ean && lm.has(String(p.ean))) ? lm.get(String(p.ean)) : null;
    const phz = (p.ean && typeof PHARMAZON_DATA !== 'undefined' && PHARMAZON_DATA[String(p.ean)]) ? PHARMAZON_DATA[String(p.ean)].prix : null;
    return [
      `"${(p.produit||'').replace(/"/g,'""')}"`,
      `"${(p.marque||'').replace(/"/g,'""')}"`,
      p.ean||'',
      `"${(p.univers||'').replace(/"/g,'""')}"`,
      `"${(p.role||'').replace(/"/g,'""')}"`,
      p.dans_offilog ? 'Oui' : 'Non',
      p.prix_offilog != null ? String(p.prix_offilog).replace('.',',') : '',
      p.prix_live    != null ? String(p.prix_live).replace('.',',') : '',
      p.prix_pharmacie != null ? String(p.prix_pharmacie).replace('.',',') : '',
      p.prix_drakkars  != null ? String(p.prix_drakkars).replace('.',',') : '',
      p.prix_cap3000   != null ? String(p.prix_cap3000).replace('.',',') : '',
      leclerc          != null ? String(leclerc).replace('.',',') : '',
      phz              != null ? String(phz).replace('.',',') : '',
      p.prix_maxi      != null ? String(p.prix_maxi).replace('.',',') : '',
      p.marge_pct      != null ? String(p.marge_pct.toFixed(1)).replace('.',',') : '',
      `"${(p.potentiel||'').replace(/"/g,'""')}"`,
      p.rang_vente != null ? p.rang_vente : '',
    ];
  });
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `offilog_${offiRole}_${new Date().toISOString().slice(0,10)}.csv`;
  document.body.appendChild(a); a.click(); document.body.removeChild(a);
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${list.length} produits`, 'success');
}

// ── OFFILOG LIVE — benchmark lookup ─────────
let _benchMaps = null;
function benchMaps() {
  if (_benchMaps) return _benchMaps;
  const drakEan = new Map(), drakNom = new Map();
  const cap3Ean = new Map(), cap3Nom = new Map();
  const leclEan = new Map(), leclNom = new Map();
  const phzNom  = new Map();
  const normB = s => (s || '').toLowerCase().normalize('NFD')
    .replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
  // Stocke EAN sous sa forme et sa version paddée à 13 chiffres (UPC-12 → EAN-13)
  const addEan = (map, ean, val) => {
    if (!ean) return;
    const e = String(ean);
    map.set(e, val);
    if (e.length < 13) map.set(e.padStart(13, '0'), val);
  };
  if (typeof DRAKKARS !== 'undefined') {
    for (const d of DRAKKARS) {
      addEan(drakEan, d.ean, d.prix);
      if (d.nom_norm) drakNom.set(d.nom_norm, d.prix);
    }
  }
  if (typeof CAP3000 !== 'undefined') {
    for (const c of CAP3000) {
      addEan(cap3Ean, c.ean, c.prix);
      if (c.nom_norm) cap3Nom.set(c.nom_norm, c.prix);
    }
  }
  if (typeof LECLERC_PRICES !== 'undefined') {
    for (const l of LECLERC_PRICES) {
      addEan(leclEan, l.ean, l.prix);
      if (l.nom) {
        const k = normB(l.nom);
        if (k && !leclNom.has(k)) leclNom.set(k, l.prix);
      }
    }
  }
  // Pharmazon : index par nom normalisé fourni par generate_pharmazon_data.py
  if (typeof PHARMAZON_NOM !== 'undefined') {
    for (const [k, v] of Object.entries(PHARMAZON_NOM)) phzNom.set(k, v);
  }
  // Ma Pharmacie (legacy : utilisé par CSV exports + WML/CRM)
  const pharmEan = new Map();
  if (typeof OFFILOG !== 'undefined') {
    for (const p of OFFILOG) {
      if (p.ean && p.prix_pharmacie != null && p.prix_pharmacie > 0)
        pharmEan.set(String(p.ean), p.prix_pharmacie);
    }
  }
  // prix_ip BENCHMARK — prix net IP réel (après remises/offres), matchés par nom normalisé
  const benchIpNom = new Map();
  if (typeof BENCHMARK !== 'undefined') {
    for (const b of BENCHMARK) {
      if (b.prix_ip > 0) {
        const nk = normB(b.designation);
        if (nk && !benchIpNom.has(nk)) benchIpNom.set(nk, b.prix_ip);
      }
    }
  }
  _benchMaps = { drakEan, drakNom, cap3Ean, cap3Nom, leclEan, leclNom, phzNom, pharmEan, benchIpNom, normB };
  return _benchMaps;
}
function lookupBench(p) {
  const { drakEan, drakNom, cap3Ean, cap3Nom, leclEan, leclNom, phzNom, pharmEan, benchIpNom, normB } = benchMaps();
  const eRaw = p.ean ? String(p.ean) : null;
  const ePad = eRaw && eRaw.length < 13 ? eRaw.padStart(13, '0') : eRaw;
  const nn  = normB(p.nom);
  const ean2 = e => e && (drakEan.get(e) ?? drakEan.get(eRaw));
  let drakkars = null;
  if (eRaw && drakEan.has(eRaw))      drakkars = drakEan.get(eRaw);
  else if (ePad && drakEan.has(ePad)) drakkars = drakEan.get(ePad);
  else if (nn && drakNom.has(nn))     drakkars = drakNom.get(nn);
  let cap3000 = null;
  if (eRaw && cap3Ean.has(eRaw))      cap3000 = cap3Ean.get(eRaw);
  else if (ePad && cap3Ean.has(ePad)) cap3000 = cap3Ean.get(ePad);
  else if (nn && cap3Nom.has(nn))     cap3000 = cap3Nom.get(nn);
  let leclerc = null;
  if (eRaw && leclEan.has(eRaw))      leclerc = leclEan.get(eRaw);
  else if (ePad && leclEan.has(ePad)) leclerc = leclEan.get(ePad);
  else if (nn && leclNom.has(nn))     leclerc = leclNom.get(nn);
  let pharmazon = null;
  if (typeof PHARMAZON_DATA !== 'undefined') {
    if (eRaw && PHARMAZON_DATA[eRaw])      pharmazon = PHARMAZON_DATA[eRaw].prix;
    else if (ePad && PHARMAZON_DATA[ePad]) pharmazon = PHARMAZON_DATA[ePad].prix;
    else if (nn && phzNom.has(nn))         pharmazon = phzNom.get(nn);
  }
  // Ma Pharmacie : conservé pour compat exports CSV / WML / CRM (plus affiché dans Offilog Live)
  let maPharmie = null;
  if (eRaw && pharmEan.has(eRaw))      maPharmie = pharmEan.get(eRaw);
  else if (ePad && pharmEan.has(ePad)) maPharmie = pharmEan.get(ePad);
  // prix IP réel (benchmark)
  const prixIp = (nn && benchIpNom.has(nn)) ? benchIpNom.get(nn) : null;
  return { drakkars, cap3000, leclerc, maPharmie, pharmazon, prixIp };
}

// ── OFFILOG LIVE — état ──────────────────────
let offiLiveSearch = '';
let offiLiveCat    = 'tous';
let offiLiveSort   = 'alpha';
let offiLivePage   = 1;
let offiLiveWml    = false; // filtre: produits achetés par adhérents WML
let offiLivePromo  = false; // filtre: produits en promotion
const OFFIL_PAGE   = 60;

// Caches Offilog Live — invalidés au chargement initial uniquement.
// wmlLiveEanMap : produits achetés par >=1 adhérent (référence pour badges/filtres).
// _offiLiveStats : stats agrégées (loop sur 8 394 produits + lookupBench × 4 sources).
let _offiLiveStats = null, _wmlLiveEanMap = null;
function _buildWmlLiveEanMap() {
  if (_wmlLiveEanMap) return _wmlLiveEanMap;
  const map = new Map();
  for (const d of (typeof getWmlVisible === 'function' ? getWmlVisible() : [])) {
    const seen = new Set();
    for (const [,,,,ean] of (d.pr||[])) {
      const ke = ean ? String(ean) : null;
      if (ke && !seen.has(ke)) { seen.add(ke); map.set(ke, (map.get(ke)||0)+1); }
    }
  }
  _wmlLiveEanMap = map;
  return map;
}
function _offiLiveStatsCache() {
  if (_offiLiveStats) return _offiLiveStats;
  const wm = _buildWmlLiveEanMap();
  let nBench = 0, nLecl = 0, nCap = 0, nDrak = 0, nPhz = 0, nWml = 0, nPromo = 0;
  for (const p of OFFILOG_LIVE) {
    const e = p.ean ? String(p.ean) : '';
    const { drakkars, cap3000, leclerc, pharmazon } = lookupBench(p);
    if (leclerc  != null && leclerc  > 0) nLecl++;
    if (cap3000  != null && cap3000  > 0) nCap++;
    if (drakkars != null && drakkars > 0) nDrak++;
    if (pharmazon != null && pharmazon > 0) nPhz++;
    if (e && wm.has(e)) nWml++;
    if (p.promo && p.prix_b != null) nPromo++;
    if ([leclerc, cap3000, drakkars, pharmazon].some(v => v != null && v > 0)) nBench++;
  }
  _offiLiveStats = { nBench, nLecl, nCap, nDrak, nPhz, nWml, nPromo };
  return _offiLiveStats;
}

function renderOffilog() {
  const container = document.getElementById('offilog-content');
  if (!container) return;

  // ── Lazy load offilog-live-data.js si pas encore chargé ──
  if (typeof OFFILOG_LIVE === 'undefined') {
    container.innerHTML = `
      <div class="card" style="padding:60px;text-align:center">
        <div style="font-size:13px;color:var(--text2);font-weight:600;margin-bottom:12px">
          <span class="opso-spinner" style="width:24px;height:24px;margin-right:8px;vertical-align:middle"></span>
          Chargement des données Offilog Live (2,7 Mo)…
        </div>
        <div style="font-size:11px;color:var(--text3)">Première visite uniquement, mise en cache après chargement.</div>
      </div>
    `;
    loadOffilogLive()
      .then(() => renderOffilog())
      .catch(err => {
        container.innerHTML = `<div class="card" style="padding:40px;text-align:center;color:var(--rose)">
          <div style="font-size:13px;font-weight:600;margin-bottom:8px">⚠ Impossible de charger les données Offilog</div>
          <div style="font-size:11px;color:var(--text3)">${err.message}</div>
          <button onclick="renderOffilog()" style="margin-top:14px;padding:7px 16px;border-radius:8px;border:1.5px solid var(--opso-green);background:transparent;color:var(--opso-green-dark);font-size:12px;font-weight:700;cursor:pointer">Réessayer</button>
        </div>`;
      });
    return;
  }

  if (!OFFILOG_LIVE.length) {
    container.innerHTML = `<div class="card">
      <div class="empty-state">
        <div class="empty-state-icon">🛒</div>
        <div class="empty-state-title">Catalogue Offilog non chargé</div>
        <div class="empty-state-sub">Les données du catalogue Offilog Live n'ont pas pu être chargées. Réessaie de rafraîchir la page, ou contacte l'admin si le problème persiste.</div>
        <div class="empty-state-action"><button onclick="renderOffilog()" style="padding:8px 18px;border-radius:8px;border:1.5px solid var(--opso-green);background:transparent;color:var(--opso-green-dark);font-size:12px;font-weight:700;cursor:pointer">Réessayer</button></div>
      </div>
    </div>`;
    return;
  }

  // ── Filtrage ──
  const wmlLiveEanMap = _buildWmlLiveEanMap();
  const q = offiLiveSearch.trim().toLowerCase();
  let list = OFFILOG_LIVE.filter(p => {
    if (offiLiveCat !== 'tous' && p.cat !== offiLiveCat) return false;
    if (offiLiveWml && !(p.ean && wmlLiveEanMap.has(String(p.ean)))) return false;
    if (offiLivePromo && !(p.promo && p.prix_b != null)) return false;
    if (q) {
      const haystack = (p.nom + ' ' + p.marque + ' ' + p.ean).toLowerCase();
      return q.split(' ').every(w => haystack.includes(w));
    }
    return true;
  });

  // ── Tri ──
  if (offiLiveSort === 'alpha')   list.sort((a,b) => a.nom.localeCompare(b.nom, 'fr'));
  if (offiLiveSort === 'prix_asc')  list.sort((a,b) => (a.prix||0) - (b.prix||0));
  if (offiLiveSort === 'prix_desc') list.sort((a,b) => (b.prix||0) - (a.prix||0));
  if (offiLiveSort === 'marque')  list.sort((a,b) => (a.marque||'').localeCompare(b.marque||'', 'fr'));
  if (offiLiveSort === 'ecart') {
    const maxi = typeof OFFILOG !== 'undefined'
      ? new Map(OFFILOG.filter(p => p.ean && p.prix_maxi > 0).map(p => [String(p.ean), p.prix_maxi]))
      : new Map();
    list.sort((a,b) => {
      const minP = p => {
        const { drakkars, cap3000, leclerc, pharmazon } = lookupBench(p);
        const vs = [drakkars, cap3000, leclerc, pharmazon].filter(v => v != null && v > 0);
        return vs.length ? Math.min(...vs) : null;
      };
      const da = minP(a); const db = minP(b);
      const ra = maxi.get(a.ean ? String(a.ean) : ''); const rb = maxi.get(b.ean ? String(b.ean) : '');
      const ea = (ra && da != null) ? da - ra : Infinity;
      const eb = (rb && db != null) ? db - rb : Infinity;
      return ea - eb;
    });
  }

  // ── Pagination ──
  const totalPages = Math.max(1, Math.ceil(list.length / OFFIL_PAGE));
  if (offiLivePage > totalPages) offiLivePage = 1;
  const page = list.slice((offiLivePage-1)*OFFIL_PAGE, offiLivePage*OFFIL_PAGE);

  // ── Stats benchmark (calculé sur tout OFFILOG_LIVE, pas juste la page) ──
  // Memoize : ces stats dépendent uniquement de OFFILOG_LIVE + benchMaps qui sont
  // immutables après chargement → ~30 ms gagnés par re-render (typing, sort, filter).
  const { nBench, nLecl, nCap, nDrak, nPhz, nWml, nPromo } = _offiLiveStatsCache();

  // ── Catégories ──
  const cats = ['tous', ...Array.from(new Set(OFFILOG_LIVE.map(p => p.cat))).sort()];

  // ── HTML ──
  const catChips = cats.map(c => {
    const n = c === 'tous' ? OFFILOG_LIVE.length : OFFILOG_LIVE.filter(p => p.cat === c).length;
    const active = c === offiLiveCat;
    return `<button onclick="offiLiveCat='${c.replace(/'/g,"\'")}';offiLivePage=1;renderOffilog()" class="pill pill-clickable${active ? ' pill-active' : ''}">${c === 'tous' ? 'Tous' : c} <span style="opacity:.7;font-weight:600;margin-left:3px">${n.toLocaleString('fr-FR')}</span></button>`;
  }).join('');

  const cards = page.map(p => {
    const fmtP = v => v != null ? v.toFixed(2).replace('.', ',') + ' €' : '—';
    const hasPromo = p.promo && p.prix_b != null;
    const { drakkars, cap3000, leclerc, pharmazon, prixIp } = lookupBench(p);
    const wmlCount = p.ean ? (wmlLiveEanMap.get(String(p.ean)) || 0) : 0;
    // Best price indicator — find cheapest competitor and name it
    const compMap = [
      drakkars  != null && drakkars  > 0 ? [drakkars,  'Drakkars']  : null,
      cap3000   != null && cap3000   > 0 ? [cap3000,   'Cap3000']   : null,
      leclerc   != null && leclerc   > 0 ? [leclerc,   'Leclerc']   : null,
      pharmazon != null && pharmazon > 0 ? [pharmazon, 'Pharmazon'] : null,
    ].filter(Boolean);
    const bestComp = compMap.length ? compMap.sort((a, b) => a[0] - b[0])[0] : null;
    const bestBadge = bestComp != null
      ? `<div class="offil-best-price" title="Prix ${bestComp[1]} constaté">${bestComp[1]} ${fmtP(bestComp[0])}</div>` : '';
    const benchRow = (drakkars != null || cap3000 != null || leclerc != null || pharmazon != null) ? `
      <div class="offil-bench-row">
        ${drakkars != null ? `<span class="offil-bench offil-bench-drak" title="Pharmacie des Drakkars">Drakkars ${fmtP(drakkars)}</span>` : ''}
        ${cap3000 != null ? `<span class="offil-bench offil-bench-cap" title="Pharmacie Cap 3000">Cap 3000 ${fmtP(cap3000)}</span>` : ''}
        ${leclerc != null ? `<span class="offil-bench offil-bench-lecl" title="E.Leclerc">Leclerc ${fmtP(leclerc)}</span>` : ''}
        ${pharmazon != null ? `<span class="offil-bench" style="border-color:rgba(124,58,237,.30);color:#5B2DB5;background:rgba(124,58,237,.06)" title="Pharmazon (catalogue grossiste)">Pharmazon ${fmtP(pharmazon)}</span>` : ''}
      </div>${bestBadge}` : '';
    return `
    <a class="offil-card" href="${(typeof OFFILOG_BASE!=='undefined'?OFFILOG_BASE:'')+p.url}" target="_blank" rel="noopener">
      <div class="offil-card-img-wrap">
        ${p.img ? `<img class="offil-card-img" src="${(typeof OFFILOG_BASE!=='undefined'?OFFILOG_BASE:'')+p.img}" alt="" loading="lazy" onerror="this.style.display='none'">` : '<div class="offil-card-img-placeholder"></div>'}
        ${hasPromo ? '<span class="offil-promo-badge">PROMO</span>' : ''}
      </div>
      <div class="offil-card-body">
        <div class="offil-card-marque">${p.marque || ''}</div>
        <div class="offil-card-nom">${p.nom}</div>
        <div class="offil-card-footer">
          <div class="offil-card-prix">
            ${prixIp != null
              ? `<span class="offil-prix-barre" title="Tarif catalogue Offilog">${fmtP(p.prix)}</span>
                 <span class="offil-prix-live" style="color:var(--opso-green-dark)">${fmtP(prixIp)}</span>
                 <span style="font-size:9px;color:var(--opso-green);font-weight:700;letter-spacing:.03em">PRIX IP HT</span>`
              : `${hasPromo ? `<span class="offil-prix-barre">${fmtP(p.prix_b)}</span>` : ''}
                 <span class="offil-prix-live">${fmtP(p.prix)}</span>`
            }
          </div>
          <span class="offil-card-cat">${p.cat}</span>
        </div>
        ${wmlCount > 0 ? `<div style="margin-top:5px"><span style="font-size:10px;padding:2px 7px;border-radius:6px;background:rgba(0,229,160,.12);color:var(--mint);font-weight:700;border:1px solid rgba(0,229,160,.2)">📦 ${wmlCount} pharmacie${wmlCount>1?"s":""} groupement</span></div>` : ""}
        ${benchRow}
      </div>
    </a>`;
  }).join('');

  const _scrollTop = "document.getElementById('offilog-content').scrollIntoView({behavior:'smooth',block:'start'});";
  const pagHtml = totalPages > 1 ? `
  <div style="display:flex;align-items:center;justify-content:center;gap:12px;margin-top:18px">
    ${offiLivePage > 1 ? `<button class="pill pill-clickable" onclick="offiLivePage--;renderOffilog();${_scrollTop}">‹ Préc.</button>` : '<span></span>'}
    <span style="font-family:'Comfortaa',sans-serif;font-weight:700;font-size:13px;color:var(--text2)">Page ${offiLivePage} / ${totalPages} · ${list.length.toLocaleString('fr-FR')} produits</span>
    ${offiLivePage < totalPages ? `<button class="pill pill-clickable" onclick="offiLivePage++;renderOffilog();${_scrollTop}">Suiv. ›</button>` : '<span></span>'}
  </div>` : '';

  // ── Filtre actif ? ──
  const _hasActiveFilter = (offiLiveSearch && offiLiveSearch.length) || offiLiveCat !== 'tous' || offiLiveWml || offiLivePromo;
  const _clearChip = _hasActiveFilter ? `
    <button onclick="offiLiveSearch='';offiLiveCat='tous';offiLiveWml=false;offiLivePromo=false;offiLivePage=1;renderOffilog()"
      class="pill pill-clickable"
      style="background:rgba(183,56,56,.1);color:var(--opso-danger);border:1px solid rgba(183,56,56,.3)">
      ✕ Effacer filtres
    </button>` : '';

  container.innerHTML = `
  <div class="section-header">
    <div class="section-header-title">
      <div class="section-header-icon">🛒</div>
      <div class="section-header-text">
        <h2>Prix Offilog Live</h2>
        <div class="section-header-sub">${OFFILOG_LIVE.length.toLocaleString('fr-FR')} produits parapharmacie · prix scrappés en temps réel</div>
      </div>
    </div>
  </div>

  <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:12px;margin-bottom:16px">
    <div class="stat-box">
      <div class="stat-box-label">Total catalogue</div>
      <div class="stat-box-value">${OFFILOG_LIVE.length.toLocaleString('fr-FR')}</div>
      <div class="stat-box-sub">produits Offilog</div>
    </div>
    <div class="stat-box">
      <div class="stat-box-label">Prix Leclerc</div>
      <div class="stat-box-value">${nLecl.toLocaleString('fr-FR')}</div>
      <div class="stat-box-sub">produits matchés</div>
    </div>
    <div class="stat-box">
      <div class="stat-box-label">Prix Drakkars</div>
      <div class="stat-box-value">${nDrak.toLocaleString('fr-FR')}</div>
      <div class="stat-box-sub">produits matchés</div>
    </div>
    <div class="stat-box">
      <div class="stat-box-label">Prix Cap3000</div>
      <div class="stat-box-value">${nCap.toLocaleString('fr-FR')}</div>
      <div class="stat-box-sub">produits matchés</div>
    </div>
    ${nPhz > 0 ? `<div class="stat-box">
      <div class="stat-box-label" style="color:#5B2DB5">Prix Pharmazon</div>
      <div class="stat-box-value" style="color:#5B2DB5">${nPhz.toLocaleString('fr-FR')}</div>
      <div class="stat-box-sub">produits matchés · grossiste</div>
    </div>` : ''}
  </div>

  <div class="offil-sticky" id="offilog-sticky-header">
    <div class="offil-header">
      <div class="offil-search-wrap">
        <svg width="16" height="16" fill="none" stroke="var(--text3)" stroke-width="2" viewBox="0 0 24 24" style="flex-shrink:0"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input class="offil-search" type="text" placeholder="Rechercher produit, marque, EAN…" value="${offiLiveSearch.replace(/"/g,'&quot;')}" oninput="offiLiveSearch=this.value;offiLivePage=1;renderOffilog()" style="font-size:16px">
        ${offiLiveSearch ? `<button onclick="offiLiveSearch='';renderOffilog()" style="background:none;border:none;cursor:pointer;color:var(--text3);font-size:18px;line-height:1;padding:0 4px" aria-label="Effacer la recherche">×</button>` : ''}
      </div>
      <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
        <select class="offil-sort" onchange="offiLiveSort=this.value;offiLivePage=1;renderOffilog()">
          <option value="alpha" ${offiLiveSort==='alpha'?'selected':''}>A → Z</option>
          <option value="marque" ${offiLiveSort==='marque'?'selected':''}>Marque</option>
          <option value="prix_asc" ${offiLiveSort==='prix_asc'?'selected':''}>Prix ↑</option>
          <option value="prix_desc" ${offiLiveSort==='prix_desc'?'selected':''}>Prix ↓</option>
          <option value="ecart" ${offiLiveSort==='ecart'?'selected':''}>⚠ Conc. moins cher</option>
        </select>
        <button onclick="exportOffiLiveCSV()" class="pill pill-clickable pill-outline">⬇ CSV</button>
        <button onclick="offiLiveWml=!offiLiveWml;offiLivePage=1;renderOffilog()" class="pill pill-clickable ${offiLiveWml ? 'pill-active' : ''}">📦 Groupement</button>
        <button onclick="offiLivePromo=!offiLivePromo;offiLivePage=1;renderOffilog()" class="pill pill-clickable ${offiLivePromo ? 'pill-active' : ''}" ${offiLivePromo ? 'style="background:var(--opso-warning);border-color:var(--opso-warning);color:#fff"' : ''}>🏷 Promos</button>
        ${_clearChip}
      </div>
    </div>

    <div class="offil-cats" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${catChips}</div>

    <div style="font-size:12px;color:var(--text3);margin-bottom:8px;font-weight:600">
      ${list.length.toLocaleString('fr-FR')} produit${list.length > 1 ? 's' : ''} ${_hasActiveFilter ? 'filtré' + (list.length > 1 ? 's' : '') + ' / ' + OFFILOG_LIVE.length.toLocaleString('fr-FR') : 'au total'}
    </div>
  </div>

  ${list.length === 0 ? `
    <div class="empty-state" style="background:var(--bg2);border:1px dashed var(--border2);border-radius:16px;margin:24px 0">
      <div class="empty-state-icon">🔍</div>
      <div class="empty-state-title">Aucun produit trouvé</div>
      <div class="empty-state-sub">${_hasActiveFilter
        ? `Aucun résultat ne correspond ${offiLiveSearch ? `à <strong style="color:var(--text)">"${offiLiveSearch.replace(/</g,'&lt;')}"</strong>` : 'aux filtres actifs'}. Essayez d'élargir votre recherche ou de retirer un filtre.`
        : 'Le catalogue Offilog Live semble vide.'
      }</div>
      ${_hasActiveFilter ? `<div class="empty-state-action"><button class="empty-state-btn" onclick="offiLiveSearch='';offiLiveCat='tous';offiLiveWml=false;offiLivePromo=false;offiLivePage=1;renderOffilog()">Réinitialiser les filtres</button></div>` : ''}
    </div>
  ` : `<div class="offil-grid">${cards}</div>`}

  ${pagHtml}`;
}


function exportOffiLiveCSV() {
  // Garde lazy : si OFFILOG_LIVE pas encore chargé, on déclenche le chargement puis on relance.
  if (typeof OFFILOG_LIVE === 'undefined') {
    if (typeof showToast === 'function') showToast('Chargement Offilog en cours, un instant…', 'info');
    loadOffilogLive().then(() => exportOffiLiveCSV()).catch(err => {
      if (typeof showToast === 'function') showToast('Echec chargement : ' + err.message, 'error');
    });
    return;
  }
  const q = offiLiveSearch.trim().toLowerCase();
  let list = OFFILOG_LIVE.filter(p => {
    if (offiLiveCat !== 'tous' && p.cat !== offiLiveCat) return false;
    if (q) {
      const h = (p.nom + ' ' + p.marque + ' ' + p.ean).toLowerCase();
      return q.split(' ').every(w => h.includes(w));
    }
    return true;
  });
  const fmtV = v => v != null ? String(v).replace('.',',') : '';
  const header = ['Nom','Marque','EAN','Catégorie','Prix Offilog','Prix barré','Promo','Drakkars','Cap3000','Leclerc','Pharmazon','Prix conc. min'];
  const rows = list.map(p => {
    const e = p.ean ? String(p.ean) : '';
    const { drakkars, cap3000, leclerc, pharmazon } = lookupBench(p);
    const concs = [drakkars, cap3000, leclerc, pharmazon].filter(v => v != null && v > 0);
    const minC  = concs.length ? Math.min(...concs) : null;
    return [
      `"${(p.nom||'').replace(/"/g,'""')}"`,
      `"${(p.marque||'').replace(/"/g,'""')}"`,
      e, `"${p.cat||''}"`,
      fmtV(p.prix), fmtV(p.prix_b), p.promo ? 'Oui' : 'Non',
      fmtV(drakkars), fmtV(cap3000), fmtV(leclerc), fmtV(pharmazon),
      fmtV(minC),
    ];
  });
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = `Offilog_Live_${new Date().toISOString().slice(0,10)}.csv`; a.click();
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${list.length} produits`, 'success');
}

// ── CA & COMMANDES (WML) ─────────────────────
let wmlPharma = null; // null = groupement, tircode = pharmacie sélectionnée
let wmlMonth  = 'all'; // 'all' ou index 0-3
let wmlSearch = ''; // filtre recherche sur la liste groupement

function exportWmlCSV(tircode) {
  const WML_VISIBLE = getWmlVisible();
  const fmtC = v => (v||0).toFixed(2).replace('.',',');
  let rows, filename, header;
  if (tircode != null) {
    const ph = WML_VISIBLE.find(d => d.tc === tircode);
    if (!ph) return;
    const bm = benchMaps();
    header = ['Produit','EAN','CA HT','Marge €','Tx marge %','Qté','PU Net HT','Prix pub conc.','Source conc.','Marge brute pot.'];
    rows = ph.pr.map(([nom, ca, mg, qt, ean]) => {
      const puNet = qt > 0 ? ca/qt : null;
      let concPrix = null, concLabel = '';
      if (ean) {
        const e = String(ean);
        const prices = [
          bm.leclEan.has(e)  ? [bm.leclEan.get(e),  'Leclerc']  : null,
          bm.cap3Ean.has(e)  ? [bm.cap3Ean.get(e),  'Cap3000']  : null,
          bm.drakEan.has(e)  ? [bm.drakEan.get(e),  'Drakkars'] : null,
          bm.pharmEan.has(e) ? [bm.pharmEan.get(e), 'Apothical']: null,
        ].filter(Boolean);
        if (prices.length) { const best = prices.sort((a,b)=>a[0]-b[0])[0]; concPrix = best[0]; concLabel = best[1]; }
      }
      const margeBrute = (puNet != null && concPrix != null) ? concPrix - puNet : null;
      return [
        `"${nom.replace(/"/g,'""')}"`, ean||'', fmtC(ca), fmtC(mg),
        ca > 0 ? fmtC(mg/ca*100) : '0', qt,
        puNet != null ? fmtC(puNet) : '',
        concPrix != null ? fmtC(concPrix) : '', concLabel,
        margeBrute != null ? fmtC(margeBrute) : '',
      ];
    });
    filename = `WML_${titleCase(ph.nom).replace(/\s+/g,'_')}_${wmlAnnee()}.csv`;
  } else {
    header = ['Pharmacie','TIRCODE','CA HT','Marge €','Tx marge %','Qté'];
    rows = WML_VISIBLE.sort((a,b)=>b.ca-a.ca).map(d => {
      const tx = d.ca > 0 ? (d.mg/d.ca*100) : 0;
      return [`"${titleCase(d.nom).replace(/"/g,'""')}"`, d.tc, fmtC(d.ca), fmtC(d.mg), fmtC(tx), d.qt];
    });
    filename = `WML_Groupement_${wmlAnnee()}.csv`;
  }
  const csv = [header.join(';'), ...rows.map(r => r.join(';'))].join('\n');
  const blob = new Blob(['﻿'+csv], { type:'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
  showToast(`Export CSV — ${rows.length} lignes`, 'success');
}

function getWmlVisible() {
  if (typeof WML_DATA === 'undefined' || !WML_DATA.length) return [];
  if (typeof OPSO_ADHERENTS === 'undefined' || !OPSO_ADHERENTS.length) return [];
  const opsoSet = new Set(OPSO_ADHERENTS.map(a => String(a.cip)));
  return WML_DATA.filter(d => opsoSet.has(String(d.tc)));
}

function wmlProdFilter(q) {
  const rows = document.querySelectorAll('#wml-prod-table tr[data-nom]');
  const lq = (q||'').toLowerCase();
  rows.forEach(r => { r.style.display = (!lq || r.dataset.nom.includes(lq)) ? '' : 'none'; });
}

function renderWml() {
  const container = document.getElementById('wml-content');
  if (!container) return;

  if (typeof WML_DATA === 'undefined' || !WML_DATA.length) {
    container.innerHTML = `<div class="card" style="text-align:center;padding:60px;color:var(--text3)">Données groupement non chargées.</div>`;
    return;
  }

  const WML_VISIBLE = getWmlVisible();

  if (!WML_VISIBLE.length) {
    container.innerHTML = `<div class="card" style="text-align:center;padding:60px;color:var(--text3)">Aucune pharmacie Essentiels Pharma dans les données du groupement.</div>`;
    return;
  }

  const fmt  = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v||0);
  const fmtD = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',minimumFractionDigits:2,maximumFractionDigits:2}).format(v||0);
  const fmtP = v => (v||0).toFixed(1) + ' %';
  const _MABBR = ['Jan','Fév','Mar','Avr','Mai','Juin','Juil','Août','Sep','Oct','Nov','Déc'];
  const _WMONTHS = (typeof WML_MONTHS !== 'undefined' && WML_MONTHS.length) ? WML_MONTHS : ['2026-01','2026-02','2026-03','2026-04'];
  const N_MONTHS = _WMONTHS.length;
  const MONTH_IDX = _WMONTHS.map((_,i)=>i);
  const MONTH_LABELS = _WMONTHS.map(ym => { const [y,m] = ym.split('-'); return _MABBR[(+m)-1] + ' ' + y; });
  const _first = _WMONTHS[0].split('-'), _last = _WMONTHS[N_MONTHS-1].split('-');
  const PERIOD_SHORT = _first[0] !== _last[0]   // 14/10/2026 : sur deux années, chaque borne porte la sienne
    ? _MABBR[(+_first[1])-1] + ' ' + _first[0] + '–' + _MABBR[(+_last[1])-1] + ' ' + _last[0]
    : _MABBR[(+_first[1])-1] + '–' + _MABBR[(+_last[1])-1] + ' ' + _last[0];
  const AFM_LABELS = { REMBSS:'Remb. SS', MED010:'Médicament OTC', DM_20:'Dispositif médical', PARA:'Parapharmacie', DM:'DM', MED021:'Médicament autre', AUTRE:'Autre' };

  const ph = wmlPharma ? WML_VISIBLE.find(d => d.tc === wmlPharma) : null;

  if (ph) {
    // ── VUE PHARMACIE ──────────────────────
    const ca_tot = ph.ca;
    const mg_tot = ph.mg;
    const tx_mg  = ca_tot > 0 ? (mg_tot / ca_tot * 100) : 0;

    // Direct IP CA comparison
    const allSalesPhWml = getSales();
    const { year: curYPh, month: curMPh } = getCurrentPeriod(allSalesPhWml.length ? allSalesPhWml : []);
    const phFromState = state.pharmacies.find(p => (p.name||'').trim().toUpperCase().replace(/\s+/g,' ') === (ph.nom||'').trim().toUpperCase().replace(/\s+/g,' '));
    const directCaPhWml = phFromState && curYPh
      ? sumCA(getSales({ pharmacyId: phFromState.id, year: curYPh, month: curMPh }))
      : 0;
    const wmlMonthAvg = ca_tot / N_MONTHS;
    const potentielPh = Math.max(0, wmlMonthAvg - directCaPhWml);
    const convRatioPh = wmlMonthAvg > 0 ? Math.round(directCaPhWml / wmlMonthAvg * 100) : null;

    // Barres mensuelles mini
    const maxCA = Math.max(...ph.ca_m);
    const moisBars = ph.ca_m.map((v, i) => {
      const pct = maxCA > 0 ? (v / maxCA * 100) : 0;
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
        <div style="font-size:10px;color:var(--text3)">${fmtD(v)}</div>
        <div style="width:100%;height:56px;background:var(--bg3);border-radius:4px;position:relative;overflow:hidden">
          <div style="position:absolute;bottom:0;left:0;right:0;height:${pct}%;background:var(--green);border-radius:4px;transition:height .4s"></div>
        </div>
        <div style="font-size:10px;font-weight:600;color:var(--text2)">${MONTH_LABELS[i]}</div>
      </div>`;
    }).join('');

    // AFM breakdown
    const afmRows = Object.entries(ph.afm).sort((a,b) => b[1][0]-a[1][0]).map(([code, [ca,mg,qt]]) => {
      const pct = ca_tot > 0 ? (ca/ca_tot*100) : 0;
      const tm  = ca > 0 ? (mg/ca*100) : 0;
      return `<tr>
        <td style="padding:8px 12px;font-size:12px;font-weight:600">${AFM_LABELS[code]||code}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px">${fmtD(ca)}</td>
        <td style="padding:8px 12px">
          <div style="display:flex;align-items:center;gap:6px">
            <div style="flex:1;height:6px;background:var(--bg3);border-radius:3px;min-width:40px">
              <div style="width:${pct.toFixed(1)}%;height:100%;background:var(--green);border-radius:3px"></div>
            </div>
            <span style="font-size:10px;color:var(--text3);min-width:32px">${pct.toFixed(0)}%</span>
          </div>
        </td>
        <td style="padding:8px 12px;text-align:right;font-size:12px;color:${mg>0?'var(--green)':'var(--text3)'}">${fmtD(mg)}</td>
        <td style="padding:8px 12px;text-align:right;font-size:11px;color:var(--text3)">${tm > 0 ? fmtP(tm) : '—'}</td>
      </tr>`;
    }).join('');

    // Tranches
    const TRANCHE_LABELS = { t1:'< 3 %', t2:'3 – 5 %', t3:'5 – 8 %', t4:'≥ 8 %' };
    const trancheRows = Object.entries(ph.tr).map(([t, [n, ca, mg]]) => {
      const pct = ca_tot > 0 ? (ca/ca_tot*100) : 0;
      const tm  = ca > 0 ? (mg/ca*100) : 0;
      return `<tr>
        <td style="padding:8px 12px;font-size:12px;font-weight:600">${TRANCHE_LABELS[t]}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px;color:var(--text2)">${n} lignes</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px">${fmtD(ca)}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px;color:${mg>0?'var(--green)':'var(--text3)'}">${fmtD(mg)}</td>
        <td style="padding:8px 12px;text-align:right;font-size:11px;color:var(--text3)">${tm > 0 ? fmtP(tm) : '—'}</td>
      </tr>`;
    }).join('');

    // Top 25 produits avec benchmark prix concurrents
    const bm = benchMaps();
    const prodRows = ph.pr.slice(0,25).map(([nom, ca, mg, qt, ean], i) => {
      const tm = ca > 0 ? (mg/ca*100) : 0;
      const puNet = qt > 0 ? (ca/qt) : null;
      let concPrix = null, concLabel = '';
      if (ean) {
        const e = String(ean);
        const prices = [
          bm.leclEan.has(e)  ? [bm.leclEan.get(e),  'Leclerc']  : null,
          bm.cap3Ean.has(e)  ? [bm.cap3Ean.get(e),  'Cap3000']  : null,
          bm.drakEan.has(e)  ? [bm.drakEan.get(e),  'Drakkars'] : null,
          bm.pharmEan.has(e) ? [bm.pharmEan.get(e), 'Apothical']: null,
        ].filter(Boolean);
        if (prices.length) {
          const best = prices.sort((a,b)=>a[0]-b[0])[0];
          concPrix = best[0]; concLabel = best[1];
        }
      }
      const margeBrute = (puNet != null && concPrix != null) ? concPrix - puNet : null;
      const margeBruteColor = margeBrute == null ? 'var(--text3)' : margeBrute > 0 ? 'var(--green)' : '#F59E0B';
      const concCell = concPrix
        ? `<span style="font-size:11px;font-weight:700;color:#0056B3">${fmtD(concPrix)}</span><span style="font-size:9px;color:var(--text3);margin-left:3px">${concLabel}</span>`
        : '<span style="font-size:10px;color:var(--text3)">—</span>';
      const margeCell = margeBrute != null
        ? `<span style="font-size:12px;font-weight:700;color:${margeBruteColor}">${margeBrute >= 0 ? '+' : ''}${fmtD(margeBrute)}</span>`
        : '<span style="font-size:10px;color:var(--text3)">—</span>';
      const rankStyle = i===0 ? 'background:#FFD700;color:#5c4500' : i===1 ? 'background:#C0C0C0;color:#3d3d3d' : i===2 ? 'background:#cd7f32;color:#3d2400' : '';
      return `<tr data-nom="${nom.toLowerCase()}" style="border-bottom:1px solid var(--border)">
        <td style="padding:7px 10px;text-align:center"><span class="pill" style="${rankStyle};min-width:24px;justify-content:center;font-weight:700">${i+1}</span></td>
        <td style="padding:7px 12px;font-size:12px;font-weight:500;max-width:180px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${nom}</td>
        <td style="padding:7px 10px;font-size:10px;color:var(--text3)">${ean||'—'}</td>
        <td style="padding:7px 12px;text-align:right;font-size:12px">${fmtD(ca)}</td>
        <td style="padding:7px 12px;text-align:right;font-size:12px;color:${mg>0?'var(--green)':'var(--text3)'}">${fmtD(mg)}</td>
        <td style="padding:7px 12px;text-align:right;font-size:11px;color:var(--text3)">${tm > 0 ? fmtP(tm) : '—'}</td>
        <td style="padding:7px 12px;text-align:right;font-size:11px;color:var(--text3)">${qt}</td>
        <td style="padding:7px 12px;text-align:right;line-height:1.3">${concCell}</td>
        <td style="padding:7px 12px;text-align:right">${margeCell}</td>
      </tr>`;
    }).join('');

    container.innerHTML = `
    <div style="padding:0 0 24px">
      <div style="display:flex;align-items:center;gap:8px;margin-bottom:16px;flex-wrap:wrap">
        <button onclick="wmlPharma=null;renderWml()" style="display:inline-flex;align-items:center;gap:6px;padding:6px 14px;border-radius:8px;border:1.5px solid var(--border2);background:var(--bg2);color:var(--text2);cursor:pointer;font-size:12px;font-weight:600">
          ← Retour groupement
        </button>
        <button onclick="exportWmlCSV(${ph.tc})" style="display:inline-flex;align-items:center;gap:4px;padding:6px 12px;border-radius:8px;border:1.5px solid var(--border2);background:transparent;color:var(--text3);cursor:pointer;font-size:11px;font-weight:600">⬇ CSV produits</button>
      </div>
      <div class="wml-kpi-row">
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">CA net HT</div><div class="wml-kpi-val stat-box-value">${fmt(ca_tot)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Marge (remise obtenue)</div><div class="wml-kpi-val stat-box-value" style="color:var(--green)">${fmtD(mg_tot)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Taux de marge</div><div class="wml-kpi-val stat-box-value">${fmtP(tx_mg)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Mois couverts</div><div class="wml-kpi-val stat-box-value" style="font-size:18px">${ph.ca_m.filter(v=>v>0).length} / ${N_MONTHS}</div></div>
      </div>

      ${(() => {
        const afmEntries = Object.entries(ph.afm || {}).filter(([,v]) => v[1] > 0).sort((a,b) => b[1][1] - a[1][1]);
        if (!afmEntries.length) return '';
        const AFM_COLORS = { REMBSS:'#22c55e', MED010:'#0284c7', PARA:'#f97316', DM_20:'#a855f7', DM:'#6366f1', MED021:'#06b6d4', AUTRE:'#94a3b8' };
        const AFM_LAB = { REMBSS:'Remb. SS', MED010:'OTC', PARA:'Para', DM_20:'DM20', DM:'DM', MED021:'Autre Méd.', AUTRE:'Autre' };
        const totalAfm = afmEntries.reduce((s,[,v])=>s+v[1],0);
        const rows = afmEntries.map(([k,[n,ca,mg]])=>{
          const pct = (ca/totalAfm*100).toFixed(0);
          const col = AFM_COLORS[k] || '#94a3b8';
          return `<div style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid var(--border)">
            <div style="width:72px;font-size:11px;font-weight:600;color:${col};flex-shrink:0">${AFM_LAB[k]||k}</div>
            <div style="flex:1;height:8px;background:var(--bg3);border-radius:4px;overflow:hidden">
              <div style="width:${pct}%;height:100%;background:${col};border-radius:4px;transition:width .4s"></div>
            </div>
            <div style="font-size:11px;color:var(--text3);width:32px;text-align:right;flex-shrink:0">${pct}%</div>
            <div style="font-size:12px;font-weight:700;width:72px;text-align:right;flex-shrink:0">${fmtD(ca)}</div>
          </div>`;
        }).join('');
        return `<div class="card" style="margin-bottom:16px">
          <div class="card-header" style="padding:14px 20px">
            <div class="section-header-title">
              <div class="section-header-icon">🗂</div>
              <div class="section-header-text">
                <h2>Répartition par famille</h2>
                <div class="section-header-sub">${PERIOD_SHORT} · CA HT par catégorie AFM</div>
              </div>
            </div>
            <div style="font-size:22px;font-weight:900;color:var(--opso-green)">${fmtD(totalAfm)}</div>
          </div>
          <div style="padding:0 20px 12px">${rows}</div>
        </div>`;
      })()}

      ${wmlCatCard(ph.cat)}

      ${wmlMonthAvg > 0 && phFromState ? `
      <div class="card" style="margin-bottom:16px;border-left:3px solid ${convRatioPh >= 100 ? 'var(--green)' : convRatioPh >= 60 ? 'var(--amber)' : 'var(--rose)'}">
        <div class="card-header" style="padding-bottom:8px">
          <div>
            <div class="card-title">Direct IP vs Achats groupement</div>
            <div class="card-subtitle">Mois courant vs moyenne mensuelle groupement (${PERIOD_SHORT})</div>
          </div>
          ${convRatioPh !== null ? `<div style="font-size:26px;font-weight:900;color:${convRatioPh>=100?'var(--green)':convRatioPh>=60?'var(--amber)':'var(--rose)'}">${convRatioPh}%</div>` : ''}
        </div>
        <div style="padding:0 20px 16px">
          ${convRatioPh !== null ? `
          <div class="callout ${convRatioPh >= 100 ? '' : convRatioPh >= 60 ? 'warning' : 'danger'}" style="margin-bottom:14px">
            <div class="callout-icon">${convRatioPh >= 100 ? '✓' : '⚠'}</div>
            <div class="callout-content">
              <div class="callout-title">Direct IP : ${convRatioPh}% des achats groupement mensuels moyens</div>
              <div>${convRatioPh >= 100 ? 'Excellent — cette pharmacie commande au-dessus de sa moyenne groupement.' : convRatioPh >= 60 ? 'Marge de progression : on peut encore convertir une partie des achats groupement vers le direct.' : 'Potentiel important — la pharmacie achète peu en direct par rapport au groupement.'}</div>
            </div>
          </div>` : ''}
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:12px">
            <div style="text-align:center;padding:10px;background:var(--bg2);border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:var(--green)">${fmt(directCaPhWml)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">Direct IP ce mois</div>
            </div>
            <div style="text-align:center;padding:10px;background:var(--bg2);border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:var(--text)">${fmt(wmlMonthAvg)}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">Moy. groupement mensuelle</div>
            </div>
            <div style="text-align:center;padding:10px;background:${potentielPh>50?'rgba(255,176,32,.1)':'rgba(0,229,160,.06)'};border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:${potentielPh>50?'var(--amber)':'var(--green)'}">${potentielPh>50?'+'+fmt(potentielPh):'✓'}</div>
              <div style="font-size:10px;color:var(--text3);margin-top:2px">${potentielPh>50?'Potentiel manquant':'Pleinement converti'}</div>
            </div>
          </div>
          <div style="height:8px;background:var(--bg3);border-radius:4px;overflow:hidden">
            <div style="height:100%;width:${Math.min(100,convRatioPh||0)}%;background:${convRatioPh>=100?'var(--green)':convRatioPh>=60?'var(--amber)':'var(--rose)'};border-radius:4px;transition:width .5s"></div>
          </div>
        </div>
      </div>` : ''}

      <div class="card" style="margin-bottom:16px">
        <div class="card-header">
          <div class="section-header-title">
            <div class="section-header-icon">📊</div>
            <div class="section-header-text">
              <h2>CA mensuel ${PERIOD_SHORT}</h2>
              <div class="section-header-sub">Évolution des commandes groupement sur ${N_MONTHS} mois</div>
            </div>
          </div>
        </div>
        <div style="display:flex;gap:8px;align-items:flex-end;padding:0 16px 16px">${moisBars}</div>
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <div class="card">
          <div class="card-header"><div class="card-title">Par segment (AFMCODE)</div></div>
          <div style="overflow-x:auto">
            <table style="width:100%;border-collapse:collapse">
              <thead><tr style="border-bottom:2px solid var(--border2)">
                <th style="padding:6px 12px;text-align:left;font-size:10px;color:var(--text3)">Segment</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">CA HT</th>
                <th style="padding:6px 12px;font-size:10px;color:var(--text3)">Part</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Marge €</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Tx</th>
              </tr></thead>
              <tbody>${afmRows}</tbody>
            </table>
          </div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Marge pondérée par tranche de remise</div></div>
          <div style="overflow-x:auto">
            <table style="width:100%;border-collapse:collapse">
              <thead><tr style="border-bottom:2px solid var(--border2)">
                <th style="padding:6px 12px;text-align:left;font-size:10px;color:var(--text3)">Tranche</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Lignes</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">CA HT</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Marge €</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Tx marge</th>
              </tr></thead>
              <tbody>${trancheRows}</tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <div class="section-header-title">
            <div class="section-header-icon">🏆</div>
            <div class="section-header-text">
              <h2>Top 25 produits (par CA)</h2>
              <div class="section-header-sub">Comparaison avec les prix publics concurrents</div>
            </div>
          </div>
        </div>
        <div style="padding:8px 16px;border-bottom:1px solid var(--border)">
          <input id="wml-prod-search" type="search" placeholder="Filtrer les produits..." oninput="wmlProdFilter(this.value)"
            style="width:100%;padding:7px 12px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);color:var(--text);font-size:12px;outline:none">
        </div>
        <div style="overflow-x:auto">
          <table id="wml-prod-table" style="width:100%;border-collapse:collapse">
            <thead><tr style="background:var(--opso-green-pale2);border-bottom:2px solid var(--border2)">
              <th style="padding:9px 10px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">#</th>
              <th style="padding:9px 12px;text-align:left;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Produit</th>
              <th style="padding:9px 10px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">EAN</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">CA HT</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Marge €</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Tx</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Qté</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:#0056B3;font-weight:700;text-transform:uppercase;letter-spacing:.3px" title="Prix public consommateur chez les concurrents">Prix public conc.</th>
              <th style="padding:9px 12px;text-align:right;font-size:10px;color:var(--green);font-weight:700;text-transform:uppercase;letter-spacing:.3px" title="Marge brute potentielle = Prix public conc. - Prix achat HT">Marge pot./u.</th>
            </tr></thead>
            <tbody>${prodRows}</tbody>
          </table>
        </div>
      </div>
    </div>`;

  } else {
    // ── VUE GROUPEMENT ──────────────────────
    const tot_ca = WML_VISIBLE.reduce((s,d)=>s+d.ca,0);
    const tot_mg = WML_VISIBLE.reduce((s,d)=>s+d.mg,0);
    const tot_qt = WML_VISIBLE.reduce((s,d)=>s+d.qt,0);
    const tx_mg_grp = tot_ca > 0 ? (tot_mg/tot_ca*100) : 0;

    // CA groupement par mois
    const ca_grp_m = MONTH_IDX.map(i => WML_VISIBLE.reduce((s,d)=>s+(d.ca_m[i]||0),0));
    const mg_grp_m = MONTH_IDX.map(i => WML_VISIBLE.reduce((s,d)=>s+(d.mg_m[i]||0),0));
    const maxGrp = Math.max(...ca_grp_m);
    const grpBars = ca_grp_m.map((v, i) => {
      const pct = maxGrp > 0 ? (v/maxGrp*100) : 0;
      const mg = mg_grp_m[i];
      return `<div style="flex:1;display:flex;flex-direction:column;align-items:center;gap:4px">
        <div style="font-size:10px;color:var(--green);font-weight:600">${fmtD(mg)}</div>
        <div style="font-size:11px;color:var(--text2);font-weight:700">${fmt(v)}</div>
        <div style="width:100%;height:64px;background:var(--bg3);border-radius:4px;position:relative;overflow:hidden">
          <div style="position:absolute;bottom:0;left:0;right:0;height:${pct}%;background:var(--green);border-radius:4px;opacity:.85;transition:height .4s"></div>
        </div>
        <div style="font-size:10px;font-weight:600;color:var(--text2)">${MONTH_LABELS[i]}</div>
      </div>`;
    }).join('');

    // Table pharmacies avec filtre recherche
    const wmlQ = wmlSearch.trim().toUpperCase();
    const sorted = [...WML_VISIBLE]
      .filter(d => !wmlQ || (d.nom||'').toUpperCase().includes(wmlQ))
      .sort((a,b) => b.ca - a.ca);
    const maxPhCA = sorted[0]?.ca || 1;

    // Build direct CA map for conversion potential
    const allSalesWml = getSales();
    const { year: curYW, month: curMW } = getCurrentPeriod(allSalesWml.length ? allSalesWml : []);
    const salesCurWml = curYW ? getSales({ year: curYW, month: curMW }) : [];
    const nnWml = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
    const pharmaNameToId = new Map(state.pharmacies.map(ph => [nnWml(ph.name), ph.id]));
    const directCaByNom = new Map();
    for (const [nomNorm, phId] of pharmaNameToId) {
      const directCa = sumCA(salesCurWml.filter(s => s.pharmacyId === phId));
      directCaByNom.set(nomNorm, directCa);
    }

    const pharmaRows = sorted.map((d, i) => {
      const tx = d.ca > 0 ? (d.mg/d.ca*100) : 0;
      const pct = (d.ca/maxPhCA*100).toFixed(1);
      const actifs = d.ca_m.filter(v=>v>0).length;
      const wmlAvgMonth = d.ca / N_MONTHS;
      const directCa = directCaByNom.get(nnWml(d.nom)) || 0;
      const potentiel = Math.max(0, wmlAvgMonth - directCa);
      const convRatio = wmlAvgMonth > 0 ? Math.round(directCa / wmlAvgMonth * 100) : null;
      const moisActifs = d.ca_m.map((v,i)=>({v,i})).filter(x=>x.v>0);
      let trendBadge = '';
      if (moisActifs.length >= 2) {
        const last = moisActifs[moisActifs.length-1].v;
        const prev = moisActifs[moisActifs.length-2].v;
        const pctTrend = (last - prev) / prev * 100;
        if (pctTrend >= 5) trendBadge = `<span style="font-size:10px;font-weight:700;color:#047857;background:#d1fae5;padding:1px 5px;border-radius:6px">▲ ${pctTrend.toFixed(0)}%</span>`;
        else if (pctTrend <= -5) trendBadge = `<span style="font-size:10px;font-weight:700;color:#B42323;background:#fee2e2;padding:1px 5px;border-radius:6px">▼ ${Math.abs(pctTrend).toFixed(0)}%</span>`;
        else trendBadge = `<span style="font-size:10px;font-weight:600;color:#4B5563;background:#F3F4F6;padding:1px 5px;border-radius:6px">≈ stable</span>`;
      }
      const rankBg = i===0 ? 'background:#FFD700;color:#5c4500' : i===1 ? 'background:#C0C0C0;color:#3d3d3d' : i===2 ? 'background:#cd7f32;color:#3d2400' : '';
      return `<tr class="wml-pharma-row" onclick="wmlPharma=${d.tc};renderWml()" style="cursor:pointer;border-bottom:1px solid var(--border);transition:background .15s">
        <td style="padding:11px 12px;text-align:center"><span class="pill" style="${rankBg};min-width:24px;justify-content:center;font-weight:700">${i+1}</span></td>
        <td style="padding:11px 14px;font-size:13px;font-weight:600;white-space:nowrap">${titleCase(d.nom)}</td>
        <td style="padding:11px 16px;min-width:140px">
          <div style="display:flex;align-items:center;gap:8px">
            <div style="flex:1;height:6px;background:var(--bg3);border-radius:3px">
              <div style="width:${pct}%;height:100%;background:var(--green);border-radius:3px"></div>
            </div>
            <span style="font-size:12px;font-weight:700;color:var(--text);min-width:80px;text-align:right">${fmt(d.ca)}</span>
          </div>
        </td>
        <td style="padding:11px 12px;text-align:right;font-size:12px;color:var(--green);font-weight:600">${fmtD(d.mg)}</td>
        <td style="padding:11px 12px;text-align:right;font-size:11px;color:var(--text3)">${tx > 0 ? fmtP(tx) : '—'}</td>
        <td style="padding:11px 12px;text-align:center">
          <div style="display:flex;justify-content:center;gap:2px">
            ${d.ca_m.map((v,j) => `<div style="width:10px;height:16px;border-radius:2px;background:${v>0?'var(--green)':'var(--bg3)'}"></div>`).join('')}
          </div>
        </td>
        <td style="padding:11px 12px;text-align:center;font-size:11px;color:var(--text3)">${actifs}/${N_MONTHS}</td>
        <td style="padding:11px 12px;text-align:center">${trendBadge}</td>
        <td style="padding:11px 12px;text-align:right">
          ${potentiel > 50 ? `<span style="font-size:11px;font-weight:700;color:var(--amber)">${fmt(potentiel)}</span><div style="font-size:9px;color:var(--text3)">${convRatio !== null ? convRatio + '% conv.' : ''}</div>` : convRatio !== null ? `<span style="font-size:10px;color:var(--green);font-weight:700">✓ ${convRatio}%</span>` : '—'}
        </td>
        <td style="padding:11px 12px;text-align:right;color:var(--text3);font-size:18px;font-weight:300">›</td>
      </tr>`;
    }).join('');

    // AFM groupement
    const afmGrp = {};
    WML_VISIBLE.forEach(d => {
      Object.entries(d.afm).forEach(([code,[ca,mg,qt]]) => {
        if (!afmGrp[code]) afmGrp[code] = [0,0,0];
        afmGrp[code][0] += ca; afmGrp[code][1] += mg; afmGrp[code][2] += qt;
      });
    });
    const afmRows = Object.entries(afmGrp).sort((a,b)=>b[1][0]-a[1][0]).map(([code,[ca,mg,qt]]) => {
      const pct = tot_ca > 0 ? (ca/tot_ca*100) : 0;
      const tm  = ca > 0 ? (mg/ca*100) : 0;
      return `<tr>
        <td style="padding:8px 12px;font-size:12px;font-weight:600">${AFM_LABELS[code]||code}</td>
        <td style="padding:8px 12px;text-align:right;font-size:12px">${fmt(ca)}</td>
        <td style="padding:8px 12px">
          <div style="display:flex;align-items:center;gap:6px">
            <div style="flex:1;height:6px;background:var(--bg3);border-radius:3px;min-width:60px">
              <div style="width:${pct.toFixed(1)}%;height:100%;background:var(--green);border-radius:3px"></div>
            </div>
            <span style="font-size:11px;color:var(--text3)">${pct.toFixed(0)}%</span>
          </div>
        </td>
        <td style="padding:8px 12px;text-align:right;font-size:12px;color:var(--green);font-weight:600">${fmtD(mg)}</td>
        <td style="padding:8px 12px;text-align:right;font-size:11px;color:var(--text3)">${tm > 0 ? fmtP(tm) : '—'}</td>
      </tr>`;
    }).join('');

    // Agrégation top produits groupement
    const grpProdMap = {};
    const bm = benchMaps();
    for (const d of WML_VISIBLE) {
      for (const [nom, ca, mg, qt, ean] of (d.pr||[])) {
        const k = (nom||'').trim().toUpperCase().replace(/\s+/g,' ');
        if (!k) continue;
        if (!grpProdMap[k]) grpProdMap[k] = { label: nom, ca:0, mg:0, qt:0, ean, nPharma:0 };
        grpProdMap[k].ca += ca; grpProdMap[k].mg += mg; grpProdMap[k].qt += qt; grpProdMap[k].nPharma++;
      }
    }
    const grpProds = Object.values(grpProdMap).sort((a,b)=>b.ca-a.ca).slice(0,30);
    const grpProdMaxCa = grpProds[0]?.ca || 1;
    const grpProdRows = grpProds.map((p, i) => {
      const tm = p.ca > 0 ? (p.mg/p.ca*100) : 0;
      const eanStr = p.ean ? String(p.ean) : '';
      const concEntries = [
        bm.leclEan.has(eanStr)  ? [bm.leclEan.get(eanStr),  'Lec']  : null,
        bm.cap3Ean.has(eanStr)  ? [bm.cap3Ean.get(eanStr),  'Cap']  : null,
        bm.drakEan.has(eanStr)  ? [bm.drakEan.get(eanStr),  'Drk']  : null,
        bm.pharmEan.has(eanStr) ? [bm.pharmEan.get(eanStr), 'Apo']  : null,
      ].filter(Boolean);
      const puNet = p.qt > 0 ? (p.ca/p.qt) : null;
      const concPrix = concEntries.length ? concEntries.sort((a,b)=>a[0]-b[0])[0] : null;
      const margePot = (puNet != null && concPrix) ? concPrix[0] - puNet : null;
      const pct = (p.ca/grpProdMaxCa*100).toFixed(0);
      const margColor = margePot == null ? 'var(--text3)' : margePot > 0 ? 'var(--green)' : 'var(--amber)';
      const rankStyle = i===0 ? 'background:#FFD700;color:#5c4500' : i===1 ? 'background:#C0C0C0;color:#3d3d3d' : i===2 ? 'background:#cd7f32;color:#3d2400' : '';
      return `<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:7px 10px;text-align:center"><span class="pill" style="${rankStyle};min-width:24px;justify-content:center;font-weight:700">${i+1}</span></td>
        <td style="padding:7px 14px;font-size:12px;font-weight:600;max-width:190px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</td>
        <td style="padding:7px 12px;min-width:120px">
          <div style="display:flex;align-items:center;gap:6px">
            <div style="flex:1;height:4px;background:var(--bg3);border-radius:2px">
              <div style="width:${pct}%;height:100%;background:var(--green);border-radius:2px"></div>
            </div>
            <span style="font-size:11px;font-weight:700;min-width:58px;text-align:right">${fmt(p.ca)}</span>
          </div>
        </td>
        <td style="padding:7px 12px;text-align:right;font-size:11px;color:var(--green);font-weight:600">${fmtD(p.mg)}</td>
        <td style="padding:7px 10px;text-align:center;font-size:11px">
          <span style="background:rgba(0,87,255,.08);color:#2B5FD6;padding:2px 6px;border-radius:6px;font-weight:600">${p.nPharma}</span>
        </td>
        <td style="padding:7px 12px;text-align:right;font-size:11px;color:${margColor};font-weight:700">${margePot != null ? (margePot >= 0 ? '+' : '')+fmtD(margePot) : '—'}</td>
      </tr>`;
    }).join('');

    const grpProdCard = grpProds.length ? `
    <div class="card" style="margin-top:16px">
      <div class="card-header">
        <div class="section-header-title">
          <div class="section-header-icon">🏆</div>
          <div class="section-header-text">
            <h2>Top 30 produits — Groupement Essentiels Pharma</h2>
            <div class="section-header-sub">${Object.keys(grpProdMap).length} références distinctes · ${PERIOD_SHORT}</div>
          </div>
        </div>
      </div>
      <div style="overflow-x:auto">
        <table style="width:100%;border-collapse:collapse">
          <thead><tr style="background:var(--opso-green-pale2);border-bottom:2px solid var(--border2)">
            <th style="padding:10px 10px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">#</th>
            <th style="padding:10px 14px;text-align:left;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Produit</th>
            <th style="padding:10px 12px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">CA HT</th>
            <th style="padding:10px 12px;text-align:right;font-size:10px;color:var(--green);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Marge €</th>
            <th style="padding:10px 10px;text-align:center;font-size:10px;color:#2B5FD6;font-weight:700;text-transform:uppercase;letter-spacing:.3px">Pharmacies</th>
            <th style="padding:10px 12px;text-align:right;font-size:10px;color:var(--green);font-weight:700;text-transform:uppercase;letter-spacing:.3px" title="Marge brute pot. = prix public conc. – prix achat pharmacien">Marge pot./u.</th>
          </tr></thead>
          <tbody>${grpProdRows}</tbody>
        </table>
      </div>
    </div>` : '';

    // Répartition par UGA (si OPSO_ADHERENTS dispo)
    const ugaBreakdownCard = (() => {
      if (typeof OPSO_ADHERENTS === 'undefined' || !OPSO_ADHERENTS.length) return '';
      const nnU = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
      const ugaMap = {};
      for (const a of OPSO_ADHERENTS) { ugaMap[nnU(a.nom)] = a.uga; }
      const ugaCA = {};
      for (const d of WML_VISIBLE) {
        const uga = ugaMap[nnU(d.nom)] || 'AUTRE';
        if (!ugaCA[uga]) ugaCA[uga] = 0;
        ugaCA[uga] += d.ca;
      }
      const ugaList = Object.entries(ugaCA).sort((a,b)=>b[1]-a[1]);
      if (!ugaList.length) return '';
      const ugaMax = ugaList[0][1];
      const ugaRows = ugaList.map(([uga, ca]) => {
        const pct = (ca / ugaMax * 100).toFixed(0);
        return `<div style="display:flex;align-items:center;gap:8px;padding:6px 12px;border-bottom:1px solid var(--border)">
          <span style="font-size:11px;font-weight:700;color:var(--text2);min-width:58px">${uga}</span>
          <div style="flex:1;height:6px;background:var(--bg3);border-radius:3px">
            <div style="width:${pct}%;height:100%;background:var(--green);border-radius:3px"></div>
          </div>
          <span style="font-size:11px;font-weight:700;min-width:72px;text-align:right">${fmt(ca)}</span>
        </div>`;
      }).join('');
      return `<div class="card" style="margin-bottom:16px">
        <div class="card-header"><div class="card-title">CA par UGA (zone géographique)</div><div class="card-subtitle">${ugaList.length} zones actives</div></div>
        ${ugaRows}
      </div>`;
    })();

    // Répartition par catégorie produit (familles Intégral CATS) — finition CRM
    const catGrp = {};
    for (const d of WML_VISIBLE) {
      for (const [k, v] of Object.entries(d.cat || {})) {
        if (!catGrp[k]) catGrp[k] = [0, 0, 0];
        catGrp[k][0] += v[0]; catGrp[k][1] += v[1]; catGrp[k][2] += v[2];
      }
    }

    container.innerHTML = `
    <div style="padding:0 0 24px">
      <div style="display:flex;justify-content:flex-end;margin-bottom:12px">
        <button onclick="exportWmlCSV(null)" style="display:inline-flex;align-items:center;gap:4px;padding:6px 12px;border-radius:8px;border:1.5px solid var(--border2);background:transparent;color:var(--text3);cursor:pointer;font-size:11px;font-weight:600">⬇ CSV groupement</button>
      </div>
      <div class="callout" style="margin-bottom:18px">
        <div class="callout-icon">📦</div>
        <div class="callout-content">
          <div class="callout-title">Achats Intégral Pharma via le groupement Essentiels Pharma</div>
          <div>Vue consolidée des commandes effectuées par les ${WML_VISIBLE.length} pharmacies adhérentes via Essentiels Pharma, période ${wmlPeriod()}. Cliquez sur une pharmacie pour voir le détail produit.</div>
        </div>
      </div>
      <div class="wml-kpi-row">
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">CA net HT groupement</div><div class="wml-kpi-val stat-box-value">${fmt(tot_ca)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Marge totale</div><div class="wml-kpi-val stat-box-value" style="color:var(--green)">${fmtD(tot_mg)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Taux de marge moyen</div><div class="wml-kpi-val stat-box-value">${fmtP(tx_mg_grp)}</div></div>
        <div class="wml-kpi stat-box"><div class="wml-kpi-label stat-box-label">Pharmacies actives</div><div class="wml-kpi-val stat-box-value" style="font-size:22px">${WML_VISIBLE.length}</div></div>
      </div>

      ${wmlCatCard(catGrp, 'Répartition par catégorie produit')}

      ${wmlGlp1Card()}

      <div style="display:grid;grid-template-columns:2fr 1fr;gap:16px;margin-bottom:16px">
        <div class="card">
          <div class="card-header">
            <div class="section-header-title">
              <div class="section-header-icon">📊</div>
              <div class="section-header-text">
                <h2>CA groupement ${PERIOD_SHORT}</h2>
                <div class="section-header-sub">Marge (remise obtenue) en vert</div>
              </div>
            </div>
          </div>
          <div style="display:flex;gap:8px;align-items:flex-end;padding:0 16px 16px">${grpBars}</div>
        </div>
        <div class="card">
          <div class="card-header"><div class="card-title">Par segment</div></div>
          <div style="overflow-x:auto">
            <table style="width:100%;border-collapse:collapse">
              <thead><tr style="border-bottom:2px solid var(--border2)">
                <th style="padding:6px 12px;text-align:left;font-size:10px;color:var(--text3)">Segment</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">CA</th>
                <th style="padding:6px 12px;font-size:10px;color:var(--text3)">Part</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Marge</th>
                <th style="padding:6px 12px;text-align:right;font-size:10px;color:var(--text3)">Tx</th>
              </tr></thead>
              <tbody>${afmRows}</tbody>
            </table>
          </div>
        </div>
      </div>

      ${ugaBreakdownCard}

      <div class="card">
        <div class="card-header" style="flex-wrap:wrap;gap:10px">
          <div class="section-header-title">
            <div class="section-header-icon">🏥</div>
            <div class="section-header-text">
              <h2>Toutes les pharmacies · ${wmlPeriod()}</h2>
              <div class="section-header-sub">${sorted.length} pharmacie${sorted.length>1?'s':''} · cliquer pour voir le détail</div>
            </div>
          </div>
          <input type="text" placeholder="Rechercher une pharmacie…" value="${wmlSearch}"
            oninput="wmlSearch=this.value;renderWml()"
            style="padding:6px 12px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:16px;color:var(--text);width:220px">
        </div>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse">
            <thead><tr style="background:var(--opso-green-pale2);border-bottom:2px solid var(--border2)">
              <th style="padding:10px 12px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">#</th>
              <th style="padding:10px 14px;text-align:left;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Pharmacie</th>
              <th style="padding:10px 16px;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">CA net HT</th>
              <th style="padding:10px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Marge €</th>
              <th style="padding:10px 12px;text-align:right;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Tx marge</th>
              <th style="padding:10px 12px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Activité</th>
              <th style="padding:10px 12px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Mois</th>
              <th style="padding:10px 12px;text-align:center;font-size:10px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.3px">Tendance</th>
              <th style="padding:10px 12px;text-align:right;font-size:10px;color:var(--amber);font-weight:700;text-transform:uppercase;letter-spacing:.3px" title="Potentiel de conversion groupement → Direct">Pot. Direct</th>
              <th></th>
            </tr></thead>
            <tbody>${pharmaRows}</tbody>
          </table>
        </div>
      </div>
      ${grpProdCard}

      ${(() => {
        if (typeof OPSO_ADHERENTS === 'undefined' || !OPSO_ADHERENTS.length) return '';
        const nnA = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
        const wmlNoms = new Set(WML_VISIBLE.map(d => nnA(d.nom)));
        const absents = OPSO_ADHERENTS.filter(a => !wmlNoms.has(nnA(a.nom)));
        if (!absents.length) return `<div style="padding:14px 16px;background:rgba(0,229,160,.06);border-radius:10px;border:1px solid rgba(0,229,160,.2);margin-top:16px;font-size:12px;color:var(--mint);font-weight:700">✓ Tous les ${OPSO_ADHERENTS.length} adhérents sont présents dans les données du groupement</div>`;
        const ugaGroups = {};
        for (const a of absents) { if (!ugaGroups[a.uga]) ugaGroups[a.uga] = []; ugaGroups[a.uga].push(a); }
        const ugaHtml = Object.entries(ugaGroups).sort((a,b)=>a[0].localeCompare(b[0])).map(([uga, list]) =>
          `<div style="padding:8px 14px;border-bottom:1px solid var(--border)">
            <span style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase">${uga}</span>
            <span style="margin-left:8px;font-size:12px;color:var(--text2)">${list.map(a=>a.nom.split(' ').map(w=>w.charAt(0).toUpperCase()+w.slice(1).toLowerCase()).join(' ')).join(' · ')}</span>
          </div>`
        ).join('');
        return `<div class="card" style="margin-top:16px;border-left:3px solid var(--amber)">
          <div class="card-header">
            <div>
              <div class="card-title">Adhérents sans données</div>
              <div class="card-subtitle">${absents.length} pharmacie${absents.length>1?'s':''} Essentiels Pharma absente${absents.length>1?'s':''} des imports ${wmlPeriod()}</div>
            </div>
            <span style="font-size:10px;padding:3px 10px;border-radius:12px;background:rgba(255,176,32,.12);color:var(--amber);font-weight:700">${absents.length} / ${OPSO_ADHERENTS.length}</span>
          </div>
          ${ugaHtml}
        </div>`;
      })()}
    </div>`;
  }
}


// ── OFFILOG DETAIL MODAL ─────────────────────
function showOffiDetail(idx) {
  const p = offiCurrentData[idx];
  if (!p) return;
  offiDetailProduct = p;

  const um = univMeta(p.univers || 'Non classé');
  const rm = roleMeta(p.role);
  const prixIP = p.prix_live || p.prix_offilog;

  // Benchmark match (Ameli data)
  let bm = null;
  if (typeof BENCHMARK !== 'undefined') {
    const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    if (p.ean) bm = BENCHMARK.find(b => b.cip13 === p.ean);
    if (!bm) bm = BENCHMARK.find(b => nn(b.designation) === nn(p.produit));
  }

  // Our sales for this product
  const nn2 = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const prodSales = getSales().filter(s => nn2(s.artDesignation) === nn2(p.produit));
  const salesTotCa  = prodSales.reduce((a, s) => a + s.mntNetHt, 0);
  const salesTotQte = prodSales.reduce((a, s) => a + s.qte, 0);

  // Leclerc: prefer pre-computed field, fallback to live lookup
  let prix_leclerc = p.prix_leclerc ?? null;
  if (prix_leclerc == null && p.ean && typeof LECLERC_PRICES !== 'undefined') {
    prix_leclerc = benchMaps().leclEan.get(String(p.ean)) ?? null;
  }

  // Price comparison
  const pricesRaw = [
    { label: 'Prix Offilog (Excel)', value: p.prix_offilog,   color: OFFILOG_ORANGE },
    { label: 'Prix Live ●',          value: p.prix_live,       color: '#15803d' },
    { label: '🏥 Ma Pharmacie',      value: p.prix_pharmacie,  color: '#00E5A0' },
    { label: 'Drakkars',             value: p.prix_drakkars,   color: 'var(--text2)' },
    { label: 'Cap3000',              value: p.prix_cap3000,    color: 'var(--text2)' },
    { label: 'E.Leclerc',            value: prix_leclerc,      color: '#0072e6' },
    { label: 'Prix public maxi',     value: p.prix_maxi,       color: 'var(--text3)' },
  ].filter(r => r.value != null && r.value > 0);

  const compVals = [p.prix_drakkars, p.prix_cap3000, p.prix_pharmacie, prix_leclerc].filter(v => v != null && v > 0);
  const minComp  = compVals.length ? Math.min(...compVals) : null;
  const deltaComp = (prixIP && minComp) ? minComp - prixIP : null;

  const priceRowsHtml = pricesRaw.map(pr => {
    const dv = (prixIP && pr.value && Math.abs(pr.value - prixIP) > 0.005) ? pr.value - prixIP : null;
    const dvHtml = dv != null
      ? `<span style="font-size:10px;margin-left:8px;color:${dv > 0 ? '#10B981' : '#EF4444'};font-weight:700">${dv > 0 ? '+' : ''}${fmtP(dv)}</span>`
      : '';
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:9px 0;border-bottom:1px solid var(--border)">
      <span style="font-size:12px;color:var(--text3)">${pr.label}</span>
      <div style="text-align:right"><span style="font-size:15px;font-weight:700;color:${pr.color}">${fmtP(pr.value)}</span>${dvHtml}</div>
    </div>`;
  }).join('');

  const imgHtml = p.img
    ? `<img src="${p.img}" alt="" style="max-width:100%;max-height:200px;object-fit:contain" onerror="this.style.display='none';this.nextElementSibling.style.display='flex'">
       <div style="display:none;font-size:56px;align-items:center;justify-content:center;width:100%;height:200px">${um.icon}</div>`
    : `<div style="font-size:56px;text-align:center;line-height:1">${um.icon}</div>`;

  const navPrev = idx > 0
    ? `<button onclick="document.getElementById('offi-dm').remove();showOffiDetail(${idx - 1})" style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:12px;color:var(--text2)">← Préc.</button>`
    : `<button disabled style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text3);opacity:.4">← Préc.</button>`;
  const navNext = idx < offiCurrentData.length - 1
    ? `<button onclick="document.getElementById('offi-dm').remove();showOffiDetail(${idx + 1})" style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:12px;color:var(--text2)">Suiv. →</button>`
    : `<button disabled style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:12px;color:var(--text3);opacity:.4">Suiv. →</button>`;

  const ventesHtml = prodSales.length ? `
    <div style="margin-top:16px;padding:12px;background:rgba(0,229,160,.06);border-radius:12px;border:1px solid rgba(0,229,160,.2)">
      <div style="font-size:11px;font-weight:700;color:var(--green);margin-bottom:8px;text-transform:uppercase;letter-spacing:.5px">Nos ventes</div>
      <div style="display:flex;gap:16px">
        <div><div style="font-size:18px;font-weight:800;color:var(--green)">${fmt(salesTotCa)}</div><div style="font-size:10px;color:var(--text3)">CA HT</div></div>
        <div><div style="font-size:18px;font-weight:800;color:var(--text2)">${fmtNum(Math.round(salesTotQte))}</div><div style="font-size:10px;color:var(--text3)">Unités</div></div>
      </div>
    </div>` : '';

  const ameliHtml = bm ? `
    <div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--border)">
      <div style="font-size:11px;font-weight:700;color:var(--text2);margin-bottom:10px;text-transform:uppercase;letter-spacing:.5px">Benchmark Ameli</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
        ${bm.ip_qty ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:16px;font-weight:800;color:var(--green)">${fmtNum(bm.ip_qty)}</div><div style="font-size:10px;color:var(--text3)">Unités IP</div></div>` : ''}
        ${bm.ip_ca ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:16px;font-weight:800;color:var(--green)">${fmt(bm.ip_ca)}</div><div style="font-size:10px;color:var(--text3)">CA IP</div></div>` : ''}
        ${bm.rot_pharma_jan26 ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:16px;font-weight:800;color:var(--amber)">${bm.rot_pharma_jan26.toFixed(1)}</div><div style="font-size:10px;color:var(--text3)">Rot. janv.</div></div>` : ''}
        ${bm.ip_rank_qty ? `<div style="background:var(--bg2);padding:10px;border-radius:10px;text-align:center"><div style="font-size:16px;font-weight:800;color:var(--text2)">#${bm.ip_rank_qty}</div><div style="font-size:10px;color:var(--text3)">Rang IP</div></div>` : ''}
      </div>
    </div>` : '';

  const existing = document.getElementById('offi-dm');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'offi-dm';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:24px;width:100%;max-width:800px;max-height:90vh;overflow:hidden;box-shadow:0 32px 100px rgba(0,0,0,.4);display:flex;flex-direction:column">
      <!-- Header -->
      <div style="display:flex;align-items:center;justify-content:space-between;padding:18px 24px;border-bottom:1px solid var(--border);flex-shrink:0">
        <div style="display:flex;gap:6px;align-items:center;flex-wrap:wrap">
          <span style="font-size:11px;font-weight:700;color:${um.color};text-transform:uppercase;letter-spacing:1px">${p.univers || '—'}</span>
          ${p.dans_offilog ? `<span style="font-size:10px;padding:2px 7px;border-radius:6px;background:${OFFILOG_ORANGE}22;color:${OFFILOG_ORANGE};font-weight:700;border:1px solid ${OFFILOG_ORANGE}44">IP</span>` : ''}
          ${p.rang_vente != null ? `<span style="font-size:10px;padding:2px 7px;border-radius:6px;background:#fef3c7;color:#92400e;font-weight:800">🏆 #${p.rang_vente}</span>` : ''}
          ${p.saison && p.saison !== 'Toute année' ? `<span style="font-size:10px;padding:2px 7px;border-radius:6px;background:#fef9c3;color:#92400e;font-weight:600">${p.saison === 'Printemps/Été' ? '☀️ P/É' : '❄️ A/H'}</span>` : ''}
        </div>
        <button onclick="closeAccessibleModal(document.getElementById('offi-dm'))" aria-label="Fermer"
          style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:16px;color:var(--text2);display:flex;align-items:center;justify-content:center;flex-shrink:0">✕</button>
      </div>
      <!-- Body -->
      <div style="display:flex;flex:1;overflow:hidden;min-height:0">
        <!-- Left: photo + identity -->
        <div style="flex:0 0 260px;padding:20px;border-right:1px solid var(--border);overflow-y:auto;display:flex;flex-direction:column;gap:0">
          <div style="border-radius:16px;background:${um.bg};min-height:180px;display:flex;align-items:center;justify-content:center;padding:16px;margin-bottom:14px">
            ${imgHtml}
          </div>
          <div style="font-size:10px;font-weight:700;color:${um.color};text-transform:uppercase;letter-spacing:.8px;margin-bottom:3px">${p.marque || '—'}</div>
          <div style="font-size:16px;font-weight:800;color:var(--text);line-height:1.4;margin-bottom:10px">${p.produit}</div>
          ${p.ean ? `<div style="font-size:11px;color:var(--text3);margin-bottom:8px">EAN : <span style="font-family:monospace;color:var(--text2);font-size:12px">${p.ean}</span></div>` : ''}
          <div style="display:flex;gap:5px;flex-wrap:wrap;margin-bottom:8px">
            <span style="font-size:10px;padding:3px 8px;border-radius:8px;background:${rm.bg};color:${rm.color};font-weight:700">${rm.icon} ${p.role || '—'}</span>
          </div>
          ${ventesHtml}
          ${ameliHtml}
          ${prixIP ? `<button onclick="simAddOffilog(offiDetailProduct.produit,${prixIP});this.textContent='✓ Ajouté!';this.style.background='rgba(0,229,160,.12)';this.style.color='var(--green)';this.style.borderColor='rgba(0,229,160,.4)'"
            style="width:100%;padding:9px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:12px;font-weight:700;color:var(--text2);transition:all .15s;margin-bottom:10px">
            🛒 Ajouter au simulateur
          </button>` : ''}
          <div style="display:flex;gap:6px;margin-top:auto;padding-top:0">${navPrev}${navNext}</div>
        </div>
        <!-- Right: prices + benchmark -->
        <div style="flex:1;padding:20px 24px;overflow-y:auto">
          <div style="font-size:12px;font-weight:700;color:var(--text2);margin-bottom:4px;text-transform:uppercase;letter-spacing:.5px">Comparaison des prix</div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:14px">${fmtNum(pricesRaw.length)} source${pricesRaw.length > 1 ? 's' : ''} disponible${pricesRaw.length > 1 ? 's' : ''}</div>
          ${priceRowsHtml || '<div style="color:var(--text3);font-size:13px;padding:20px 0">Aucun prix disponible</div>'}
          ${deltaComp != null ? `<div style="margin-top:14px;padding:12px 16px;border-radius:12px;background:${deltaComp > 0 ? 'rgba(16,185,129,.1)' : 'rgba(239,68,68,.1)'};border:1px solid ${deltaComp > 0 ? 'rgba(16,185,129,.3)' : 'rgba(239,68,68,.3)'}">
            <span style="font-size:12px;font-weight:700;color:${deltaComp > 0 ? '#065f46' : '#991b1b'}">
              ${deltaComp > 0 ? `✅ IP moins cher de ${fmtP(deltaComp)} vs concurrent le moins cher` : `⚠️ IP plus cher de ${fmtP(Math.abs(deltaComp))} vs concurrent le moins cher`}
            </span>
          </div>` : ''}
          ${p.marge_pct != null ? `<div style="margin-top:20px;padding-top:16px;border-top:1px solid var(--border)">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
              <span style="font-size:12px;color:var(--text3)">Marge pharmacie estimée</span>
              <span style="font-size:18px;font-weight:800;color:${p.marge_pct >= 40 ? '#10B981' : p.marge_pct >= 20 ? '#F59E0B' : '#EF4444'}">${p.marge_pct.toFixed(1)}%</span>
            </div>
            <div style="height:8px;border-radius:4px;background:var(--border);overflow:hidden">
              <div style="height:100%;width:${Math.min(100, p.marge_pct)}%;background:${p.marge_pct >= 40 ? '#10B981' : p.marge_pct >= 20 ? '#F59E0B' : '#EF4444'};border-radius:4px"></div>
            </div>
          </div>` : ''}
        </div>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  // Navigation arrow keys (Escape gere par makeAccessibleModal)
  const offiArrowH = (e) => {
    if (e.key === 'ArrowRight' && idx < offiCurrentData.length - 1) {
      closeAccessibleModal(modal);
      document.removeEventListener('keydown', offiArrowH);
      showOffiDetail(idx + 1);
    } else if (e.key === 'ArrowLeft' && idx > 0) {
      closeAccessibleModal(modal);
      document.removeEventListener('keydown', offiArrowH);
      showOffiDetail(idx - 1);
    }
  };
  document.addEventListener('keydown', offiArrowH);
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

// ── EMPTY STATE ───────────────────────────────
function emptyState(icon, title, sub) {
  return `<div class="empty"><div class="empty-icon">${icon}</div><div class="empty-title">${title}</div><div class="empty-sub">${sub}</div></div>`;
}

// ── OPSO SCOPE FILTER ─────────────────────────

// Normalise un nom de pharmacie pour la comparaison (insensible à la casse, accents, ponctuation)
function normPhName(s) {
  return (s || '').toUpperCase()
    .normalize('NFD').replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Z0-9]/g, ' ').replace(/\s+/g, ' ').trim();
}

// Retourne le Set des noms normalisés des adhérents OPSO (depuis opso-adherents.js)
function opsoListing() {
  if (typeof OPSO_LISTING_2026 !== 'undefined' && OPSO_LISTING_2026.length) return OPSO_LISTING_2026;
  if (typeof OPSO_ADHERENTS !== 'undefined' && OPSO_ADHERENTS.length) return OPSO_ADHERENTS;
  return null;
}
function opsoListingCIPs() {
  const l = opsoListing(); if (!l) return null;
  return new Set(l.map(a => String(a.cip || a.code || '').replace(/\D/g, '').replace(/^0+/, '')).filter(Boolean));
}
function opsoAdherentNoms() {
  const l = opsoListing(); if (!l) return null;
  return new Set(l.map(a => normPhName(a.nom || a.name)));
}

function filterToOpsoScope() {
  const cips = opsoListingCIPs(); const allowed = opsoAdherentNoms();
  if (!cips && !allowed) return;
  const norm = c => String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, '');
  state.pharmacies = state.pharmacies.filter(p => {
    const cip = norm(p.code);
    if (cip && cips) return cips.has(cip);
    return allowed ? allowed.has(normPhName(p.name)) : false;
  });
  const ids = new Set(state.pharmacies.map(p => p.id));
  state.imports = state.imports.filter(i => ids.has(i.pharmacyId));
  state.sales   = state.sales.filter(s => ids.has(s.pharmacyId));
  _invalidateSalesCache();
}

// ── SYNC PHARMACIES OPSO ──────────────────────
// Crée en batch dans Supabase les pharmacies du listing OPSO manquantes
async function syncOpsoPharmacies() {
  if (typeof OPSO_ADHERENTS === 'undefined' || !OPSO_ADHERENTS.length) return;

  // Recharge depuis Supabase pour avoir l'état réel (pas filtré)
  const { data: allPharmas } = await sb.from('pharmacies').select('id,name,code,color');
  _neutRows(allPharmas, ['name']);
  // 27/11/2026 : même règle que filterToOpsoScope — une fiche qui a un code se juge par son CIP, une fiche sans code par son nom.
  // Par le nom seul, 5 « Pharmacie du Centre » et 2 « Pharmacie de l'Hôtel de Ville » d'un autre réseau entraient dans le périmètre
  // et faisaient croire que Montoir et Boulogne avaient déjà leur fiche.
  const normCipS = c => String(c == null ? '' : c).replace(/\D/g, '').replace(/^0+/, '');
  const cipsS = opsoListingCIPs(), nomsS = opsoAdherentNoms();
  const dedans = p => { const c = normCipS(p.code); if (c && cipsS) return cipsS.has(c); return nomsS ? nomsS.has(normPhName(p.name)) : false; };
  const presents = (allPharmas || []).filter(dedans);
  const cipsPresents = new Set(presents.map(p => normCipS(p.code)).filter(Boolean));
  const nomsPresents = new Set(presents.map(p => normPhName(p.name)));

  const missing = OPSO_ADHERENTS.filter(a => !cipsPresents.has(normCipS(a.cip)) && !nomsPresents.has(normPhName(a.nom)));
  if (!missing.length) {
    // Toutes présentes — synchronise juste state.pharmacies depuis Supabase
    state.pharmacies = presents
      .map(p => ({ id: p.id, name: p.name, code: p.code, color: p.color }));
    state.pharmacies.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
    return;
  }

  // Batch insert de toutes les pharmacies manquantes en un seul appel
  const toInsert = missing.map((a, i) => ({
    name: a.nom,
    code: a.cip,
    color: PHARMA_COLORS[(state.pharmacies.length + i) % PHARMA_COLORS.length],
  }));

  await sb.from('pharmacies').insert(toInsert);

  // Recharge l'état complet depuis Supabase après insertion
  const { data: refreshed } = await sb.from('pharmacies').select('id,name,code,color');
  _neutRows(refreshed, ['name']);
  state.pharmacies = (refreshed || [])
    .filter(dedans)
    .map(p => ({ id: p.id, name: p.name, code: p.code, color: p.color }));
  state.pharmacies.sort((a, b) => a.name.localeCompare(b.name, 'fr'));
}

// ── INIT ──────────────────────────────────────
async function initApp() {
  if (!state.user) return;
  const loadingEl = document.getElementById('app-loading');
  const hideLoader = () => { if (loadingEl) { loadingEl.style.opacity = '0'; setTimeout(() => { loadingEl.style.display = 'none'; }, 400); } };
  try {
    await load();
    try { await grpSyncFromStorage(); } catch(e) { console.warn('[OPSO] grpSync échoué:', e); }
    filterToOpsoScope();
    try { await syncOpsoPharmacies(); } catch(e) { console.warn('[OPSO] syncOpsoPharmacies échoué (RLS/réseau):', e); }
    mergeWmlStaticSales();

    document.getElementById('sidebar-user-name').textContent = state.user.name;
    document.getElementById('sidebar-user-role').textContent = state.user.role;
    document.getElementById('sidebar-avatar').textContent = state.user.name.charAt(0);
    try { const _sc = document.getElementById('sidebar-pharma-count'); if (_sc && typeof OPSO_ADHERENTS !== 'undefined') _sc.textContent = 'Essentiels Pharma · ' + OPSO_ADHERENTS.length + ' pharmacies actives'; } catch (e) {}
    document.getElementById('nav-admin').style.display = state.user.role === 'admin' ? 'flex' : 'none';

    updateNavBadge();
    navigate('dashboard');
  } catch(e) {
    console.error('[OPSO] initApp échoué:', e);
  } finally {
    hideLoader();
  }
}

// Fusionne WML_STATIC_SALES dans state.sales.
// Garantit que les 6 pharmacies existent dans state.pharmacies (indépendamment de Supabase).
function mergeWmlStaticSales() {
  if (typeof WML_STATIC_SALES === 'undefined' || !WML_STATIC_SALES.length) return;
  if (typeof OPSO_ADHERENTS === 'undefined' || !OPSO_ADHERENTS.length) return;

  // ── 1. Nettoyer les entrées statiques précédentes (re-run propre) ──
  state.pharmacies = state.pharmacies.filter(p => !String(p.id).startsWith('static_'));
  state.sales      = state.sales.filter(s => !String(s.id).startsWith('wml_'));

  // ── 2. Construire la map CIP → id depuis les pharmacies Supabase existantes ──
  const codeToId = {};
  for (const ph of state.pharmacies) {
    if (ph.code) codeToId[String(ph.code)] = ph.id;
  }

  // ── 3. Pour chaque adhérent OPSO, garantir qu'il est dans state.pharmacies avec son CIP ──
  OPSO_ADHERENTS.forEach((a, i) => {
    const cip = String(a.cip);
    if (codeToId[cip]) return; // déjà mappé par code Supabase
    // Chercher par nom normalisé (pharmacy Supabase sans code)
    const byName = state.pharmacies.find(p => normPhName(p.name) === normPhName(a.nom));
    if (byName) {
      byName.code   = cip; // patch le code manquant
      codeToId[cip] = byName.id;
      return;
    }
    // Aucune correspondance → créer entrée statique
    const id = `static_${cip}`;
    state.pharmacies.push({ id, name: a.nom, code: cip, color: PHARMA_COLORS[i % PHARMA_COLORS.length] });
    codeToId[cip] = id;
  });

  // ── 4. Injecter toutes les lignes WML ──
  let added = 0;
  for (const s of WML_STATIC_SALES) {
    const phId = codeToId[String(s.pharmacyCode)];
    if (!phId) continue;
    state.sales.push({
      id: s.id, importId: null, pharmacyId: phId,
      month: s.month, year: s.year,
      artDesignation: s.artDesignation, artCode: s.artCode, artId: s.artId,
      artFamille: s.artFamille, qte: s.qte, puBrut: s.puBrut, puNet: s.puNet, mntNetHt: s.mntNetHt,
    });
    added++;
  }
  _invalidateSalesCache();
  console.log(`[WML] ${added} lignes · ${Object.keys(codeToId).length} pharmacies CIP mappées · state.sales=${state.sales.length}`);
}


// ── GROUPEMENTS ────────────────────────────────────────────────────────────────

const GROUPEMENTS = [
  {
    id: 'opso',
    nom: 'Essentiels Pharma',
    couleur: '#2F7D1A',
    bg: '#E7F4DE',
    icon: '🏥',
    description: 'Groupement de pharmacies indépendantes',
  },
];

let grpActif = 'opso';
let grpOnglet = 'tableau-de-bord';
let grpProspectSearch = '';
let grpProspectAlliance = '';
let grpProspectExpanded = null;
let grpSearchModal = '';

// Membres du groupement : { grpId: [pharmacyId, ...] } — localStorage + sync Supabase Storage
const GRP_CONFIG_PATH = 'grp_config.json';

function grpLoadMembers() {
  try { return JSON.parse(localStorage.getItem('grp_members') || '{}'); } catch { return {}; }
}
function grpSaveMembers(members) {
  localStorage.setItem('grp_members', JSON.stringify(members));
  // Sync silencieux vers Supabase Storage
  const blob = new Blob([JSON.stringify(members)], { type: 'application/json' });
  sb.storage.from(STORAGE_BUCKET).upload(GRP_CONFIG_PATH, blob, { upsert: true }).catch(() => {});
}
function grpGetMembers(grpId) {
  return grpLoadMembers()[grpId] || [];
}
function grpAddMember(grpId, pharmacyId) {
  const all = grpLoadMembers();
  if (!all[grpId]) all[grpId] = [];
  if (!all[grpId].includes(pharmacyId)) all[grpId].push(pharmacyId);
  grpSaveMembers(all);
}
function grpRemoveMember(grpId, pharmacyId) {
  const all = grpLoadMembers();
  if (all[grpId]) all[grpId] = all[grpId].filter(id => id !== pharmacyId);
  grpSaveMembers(all);
  renderGroupements();
}
async function grpSyncFromStorage() {
  try {
    const { data, error } = await sb.storage.from(STORAGE_BUCKET).download(GRP_CONFIG_PATH);
    if (error || !data) return;
    const text = await data.text();
    const remote = JSON.parse(text);
    // Fusionner : remote a priorité sur localStorage
    localStorage.setItem('grp_members', JSON.stringify(remote));
  } catch {}
}
function grpToggleModal(grpId) {
  const el = document.getElementById('grp-modal');
  if (el) { closeAccessibleModal(el); return; }
  grpSearchModal = '';
  grpRenderModal(grpId);
}
function grpRenderModal(grpId) {
  const grp = GROUPEMENTS.find(g => g.id === grpId);
  const members = grpGetMembers(grpId);
  const q = grpSearchModal.toLowerCase();

  const candidates = state.pharmacies.filter(ph => {
    if (members.includes(ph.id)) return false;
    if (!q) return true;
    const clientInfo = typeof CLIENTS !== 'undefined'
      ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === ph.name.toUpperCase().trim())
      : null;
    const ville = clientInfo?.ville || '';
    return ph.name.toLowerCase().includes(q) || ville.toLowerCase().includes(q);
  });

  const existing = document.getElementById('grp-modal');
  if (existing) closeAccessibleModal(existing);

  const modal = document.createElement('div');
  modal.id = 'grp-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9999;display:flex;align-items:center;justify-content:center;padding:16px';
  modal.innerHTML = `
    <div style="background:var(--bg);border-radius:20px;width:100%;max-width:520px;max-height:80vh;display:flex;flex-direction:column;box-shadow:0 24px 80px rgba(0,0,0,.3);overflow:hidden">
      <!-- Header modal -->
      <div style="padding:20px 24px 16px;border-bottom:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;flex-shrink:0">
        <div>
          <div style="font-size:16px;font-weight:800;color:var(--text)">Ajouter une pharmacie</div>
          <div style="font-size:12px;color:var(--text3);margin-top:2px">${grp.nom} — ${members.length} membre(s) actuel(s)</div>
        </div>
        <button onclick="document.getElementById('grp-modal').remove()"
          style="width:32px;height:32px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center;color:var(--text2)">✕</button>
      </div>
      <!-- Search -->
      <div style="padding:12px 24px;border-bottom:1px solid var(--border);flex-shrink:0">
        <div style="display:flex;align-items:center;gap:8px;border:1.5px solid var(--border2);border-radius:10px;padding:8px 12px;background:var(--bg2)">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text3);flex-shrink:0"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
          <input type="text" placeholder="Rechercher par nom ou ville…" value="${grpSearchModal}"
            oninput="grpSearchModal=this.value;grpRenderModal('${grpId}')"
            style="border:none;background:transparent;outline:none;flex:1;font-size:13px;color:var(--text)"
            autofocus>
        </div>
      </div>
      <!-- Liste -->
      <div style="overflow-y:auto;flex:1;padding:8px 12px">
        ${candidates.length === 0
          ? `<div style="padding:32px;text-align:center;color:var(--text3);font-size:13px">${q ? 'Aucun résultat' : 'Toutes les pharmacies sont déjà membres'}</div>`
          : candidates.map(ph => {
              const ci = typeof CLIENTS !== 'undefined'
                ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === ph.name.toUpperCase().trim())
                : null;
              const ville = ci?.ville || '';
              const ca = ci?.ca2023 ? `CA ${fmt(ci.ca2023)}` : '';
              return `<div style="display:flex;align-items:center;gap:12px;padding:10px 12px;border-radius:10px;cursor:pointer;transition:background .12s"
                onmouseover="this.style.background='var(--bg2)'" onmouseout="this.style.background=''"
                onclick="grpAddMember('${grpId}','${ph.id}');grpRenderModal('${grpId}')">
                <div style="width:36px;height:36px;border-radius:10px;background:${ph.color};display:flex;align-items:center;justify-content:center;font-size:14px;font-weight:800;color:#fff;flex-shrink:0">
                  ${ph.name.charAt(0).toUpperCase()}
                </div>
                <div style="flex:1;min-width:0">
                  <div style="font-size:13px;font-weight:700;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${titleCase(ph.name)}</div>
                  <div style="font-size:11px;color:var(--text3)">${[ville, ca].filter(Boolean).join(' · ')}</div>
                </div>
                <div style="width:22px;height:22px;border-radius:6px;border:1.5px solid var(--border2);display:flex;align-items:center;justify-content:center;flex-shrink:0;color:var(--text3);font-size:12px">+</div>
              </div>`;
            }).join('')
        }
      </div>
      <!-- Footer -->
      <div style="padding:14px 24px;border-top:1px solid var(--border);display:flex;justify-content:flex-end;flex-shrink:0">
        <button onclick="document.getElementById('grp-modal').remove();renderGroupements()"
          style="padding:9px 22px;border-radius:10px;background:${grp.couleur};color:#fff;border:none;font-size:13px;font-weight:700;cursor:pointer">
          Terminé
        </button>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) { closeAccessibleModal(modal); renderGroupements(); } });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
  modal.querySelector('input')?.focus();
}

function renderGroupements() {
  const container = document.getElementById('groupements-content');
  if (!container) return;

  const grp = GROUPEMENTS.find(g => g.id === grpActif) || GROUPEMENTS[0];

  const grpTabs = [
    { key: 'tableau-de-bord', label: 'Tableau de bord', icon: '📊' },
    { key: 'pharmacies',      label: 'Pharmacies',       icon: '🏪' },
    { key: 'commandes',       label: 'Commandes',        icon: '📦' },
    { key: 'objectifs',       label: 'Objectifs',        icon: '🎯' },
    { key: 'documents',       label: 'Documents',        icon: '📄' },
    { key: 'prospects',       label: 'Prospects',        icon: '🎯' },
  ];

  const tabsHtml = grpTabs.map(t => {
    const active = grpOnglet === t.key;
    return `<button onclick="grpOnglet='${t.key}';renderGroupements()"
      style="padding:8px 16px;border-radius:10px;font-size:13px;font-weight:600;border:none;
             background:${active ? grp.couleur : 'transparent'};
             color:${active ? '#fff' : 'var(--text2)'};cursor:pointer;transition:all .15s;white-space:nowrap">
      ${t.icon} ${t.label}
    </button>`;
  }).join('');

  const bodyHtml = renderGroupementBody(grp, grpOnglet);

  container.innerHTML = `
  <!-- Header groupement -->
  <div style="background:linear-gradient(135deg,#1e1b4b 0%,#312e81 50%,${grp.couleur} 100%);border-radius:20px;padding:24px 28px;margin-bottom:20px;position:relative;overflow:hidden">
    <div style="position:absolute;top:-30px;right:-20px;width:160px;height:160px;border-radius:50%;background:rgba(255,255,255,.04)"></div>
    <div style="display:flex;align-items:center;gap:16px;position:relative">
      <div style="width:56px;height:56px;border-radius:16px;background:rgba(255,255,255,.15);display:flex;align-items:center;justify-content:center;font-size:28px;flex-shrink:0">${grp.icon}</div>
      <div>
        <div style="font-size:11px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:2px;margin-bottom:3px">Groupement</div>
        <div style="font-size:24px;font-weight:900;color:#fff;letter-spacing:-.3px">${grp.nom}</div>
        <div style="font-size:12px;color:#fff;margin-top:2px">${grp.description}</div>
      </div>
    </div>
  </div>

  <!-- Sélecteur groupements (si plusieurs) -->
  ${GROUPEMENTS.length > 1 ? `<div style="display:flex;gap:8px;margin-bottom:16px;flex-wrap:wrap">
    ${GROUPEMENTS.map(g => `<button onclick="grpActif='${g.id}';grpOnglet='tableau-de-bord';renderGroupements()"
      style="padding:6px 14px;border-radius:10px;font-size:12px;font-weight:600;border:2px solid ${g.id===grpActif ? g.couleur : 'var(--border2)'};background:${g.id===grpActif ? g.couleur+'18' : 'var(--bg2)'};color:${g.id===grpActif ? g.couleur : 'var(--text2)'};cursor:pointer">
      ${g.icon} ${g.nom}
    </button>`).join('')}
  </div>` : ''}

  <!-- Tabs -->
  <div style="display:flex;gap:4px;background:var(--bg2);border-radius:14px;padding:4px;margin-bottom:20px;overflow-x:auto;scrollbar-width:none">
    ${tabsHtml}
  </div>

  <!-- Contenu -->
  ${bodyHtml}
  `;
}

function renderGroupementBody(grp, onglet) {
  if (onglet === 'tableau-de-bord') return renderGrpDashboard(grp);
  if (onglet === 'pharmacies')      return renderGrpPharmacies(grp);
  if (onglet === 'commandes')       return renderGrpCommandes(grp);
  if (onglet === 'objectifs')       return renderGrpObjectifs(grp);
  if (onglet === 'documents')       return renderGrpDocuments(grp);
  if (onglet === 'prospects')       return renderGrpProspects();
  return '';
}

function renderGrpDashboard(grp) {
  // Salutation collective OPSO Sante selon heure
  const _hour = new Date().getHours();
  const _greetingHello = _hour < 6 ? 'Bonne nuit' : _hour < 12 ? 'Bonjour' : _hour < 18 ? 'Bon après-midi' : 'Bonsoir';
  const _today = new Date().toLocaleDateString('fr-FR', {weekday: 'long', day: 'numeric', month: 'long'});
  const _today1 = _today.charAt(0).toUpperCase() + _today.slice(1);
  const _slogan = 'Le réflexe santé';

  const opsoGreeting = `
<div class="opso-greeting fade-up pin-card pin-card--pale" style="display:flex;align-items:center;gap:14px;margin-bottom:18px;padding:14px 18px">
  <div class="opso-greeting-avatar" style="width:44px;height:44px;border-radius:14px;background:linear-gradient(135deg,#256614,#2F7D1A);color:#fff;display:flex;align-items:center;justify-content:center;flex-shrink:0;box-shadow:0 4px 12px rgba(87,174,49,.25)">
    <svg viewBox="0 0 64 64" class="brand-pin brand-pin--sm" aria-hidden="true">
      <path d="M32 4 C18 4 8 14 8 28 c0 12 8 20 16 24 l4 8 4-8 c2-1 4-2 6-4 c10-4 18-12 18-24 C56 14 46 4 32 4z" fill="#ffffff" opacity="0.18"/>
      <rect x="20" y="22" width="24" height="8" fill="#fff" rx="1"/>
      <rect x="28" y="14" width="8" height="24" fill="#fff" rx="1"/>
    </svg>
  </div>
  <div class="opso-greeting-text" style="flex:1;min-width:0">
    <div class="opso-greeting-hello" style="font-size:12px;color:var(--text3);font-weight:600">${_greetingHello},</div>
    <div class="opso-greeting-name" style="font-family:'Comfortaa',sans-serif;font-size:20px;color:var(--text);font-weight:400;letter-spacing:-.3px;line-height:1.15">l'équipe Essentiels Pharma</div>
    <div class="opso-greeting-tag" style="font-size:11px;color:var(--text3);margin-top:2px">${_today1}</div>
  </div>
  <div class="tagline tagline--dark" style="font-size:22px;text-align:right;line-height:1;white-space:nowrap">${_slogan}&nbsp;!</div>
</div>`;

  // Bandeau stats rapides après le greeting
  const quickStats = `
<div class="bg-opso-cross fade-up" style="background:var(--opso-green-pale2);border-radius:14px;padding:14px 20px;margin-bottom:18px;border:1px solid var(--opso-green-pale)">
  <div style="display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:14px">
    <div>
      <div style="font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.08em;margin-bottom:3px">Vue d'ensemble</div>
      <div style="font-family:'Comfortaa',sans-serif;font-size:16px;color:var(--opso-text)">${state.pharmacies.length} pharmacies adhérentes · ${monthName(new Date().getMonth()+1)} ${new Date().getFullYear()}</div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <span class="pill" style="background:var(--opso-white);color:var(--opso-green-dark)"><span class="pill-dot" style="background:var(--opso-green)"></span>${state.pharmacies.length} actives</span>
    </div>
  </div>
</div>`;

  // Toujours utiliser toutes les pharmacies connues — le config groupement localStorage
  // peut être partiel (Supabase UUIDs obsolètes) et masquer des pharmacies actives.
  const memberIds = state.pharmacies.map(p => p.id);
  const members   = [...state.pharmacies];

  if (!members.length) return `
    <div class="card" style="padding:48px;text-align:center;color:var(--text3)">
      <div style="font-size:40px;margin-bottom:12px">🏪</div>
      <div style="font-size:14px;font-weight:600;margin-bottom:6px">Aucune pharmacie</div>
      <div style="font-size:12px">Importez un fichier de ventes pour démarrer.</div>
    </div>`;

  // ── Période ──────────────────────────────────────
  const allSales = getSales();
  let { year: curY, month: curM } = getCurrentPeriod(allSales.length ? allSales : []);
  if (!curY) { curY = new Date().getFullYear(); curM = new Date().getMonth() + 1; }
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const curLabel  = `${monthName(curM)} ${curY}`;
  const prevLabel = prevY ? `${monthName(prevM)} ${prevY}` : '—';

  const memberSalesCur  = allSales.filter(s => memberIds.includes(s.pharmacyId) && s.year === curY  && s.month === curM);
  const memberSalesPrev = allSales.filter(s => memberIds.includes(s.pharmacyId) && s.year === prevY && s.month === prevM);

  // ── KPIs globaux ─────────────────────────────────
  const caCur     = sumCA(memberSalesCur);
  const caPrev    = sumCA(memberSalesPrev);
  const margeCur  = sumMarge(memberSalesCur);
  const caBrutCur = sumCaBrut(memberSalesCur);
  const txMarge   = caBrutCur > 0 ? margeCur / caBrutCur * 100 : 0;
  const evolPct   = caPrev > 0 ? (caCur - caPrev) / caPrev * 100 : null;
  const nRefs     = new Set(memberSalesCur.map(s => (s.artDesignation || '').trim().toUpperCase())).size;
  const phActives = new Set(memberSalesCur.map(s => s.pharmacyId)).size;

  // ── RFA ──────────────────────────────────────────
  const rfaKey   = `grp_rfa_${grp.id}`;
  const rfaTaux  = parseFloat(localStorage.getItem(rfaKey)) || 2.0;
  const rfaEst   = caCur * rfaTaux / 100;
  const rfaPerPh = phActives > 0 ? rfaEst / phActives : 0;

  // ── Agrégation produits ───────────────────────────
  const byProd = {};
  for (const s of memberSalesCur) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!byProd[k]) byProd[k] = { label: s.artDesignation, ca: 0, qte: 0, mg: 0, cat: classifyProduct(s), froid: isFroid(s) };
    byProd[k].ca  += (s.mntNetHt || 0);
    byProd[k].qte += (s.qte || 0);
    byProd[k].mg  += Math.max(0, ((s.puBrut || 0) - (s.puNet || 0)) * (s.qte || 0));
  }
  const allProdsSorted = Object.values(byProd).sort((a, b) => b.ca - a.ca);
  const topValeur = allProdsSorted.slice(0, 10);
  const topVolume = [...Object.values(byProd)].sort((a, b) => b.qte - a.qte).slice(0, 10);

  // ── Répartition par catégorie ─────────────────────
  const catStats = Object.entries(CATS).map(([key, cat]) => {
    const s  = memberSalesCur.filter(x => classifyProduct(x) === key);
    const ca = sumCA(s), mg = sumMarge(s), b = sumCaBrut(s);
    return {
      key, cat, ca, mg,
      tx:    b > 0 ? mg / b * 100 : 0,
      refs:  new Set(s.map(x => (x.artDesignation || '').trim().toUpperCase())).size,
      pctCA: caCur > 0 ? ca / caCur * 100 : 0,
    };
  }).filter(c => c.ca > 0).sort((a, b) => b.ca - a.ca);

  const froidSales = memberSalesCur.filter(s => isFroid(s));
  const froidCA    = sumCA(froidSales);
  const froidMg    = sumMarge(froidSales);
  const froidBrut  = sumCaBrut(froidSales);
  const froidTx    = froidBrut > 0 ? froidMg / froidBrut * 100 : 0;
  const froidRefs  = new Set(froidSales.map(s => (s.artDesignation || '').trim().toUpperCase())).size;

  // ── Section 1 : KPI row ───────────────────────────
  const evolTxt = evolPct !== null
    ? `<span style="color:${evolPct >= 0 ? 'var(--mint)' : 'var(--rose)'};font-weight:700">${evolPct >= 0 ? '+' : ''}${evolPct.toFixed(1)}%</span>`
    : '<span style="color:var(--text3)">—</span>';

  const kpiRow = `
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px;margin-bottom:16px">
    <div class="pin-card pin-card--green" style="padding:16px 20px">
      <div class="pin-card-label">CA Groupement</div>
      <div class="pin-card-value">${caCur > 0 ? fmt(caCur) : '—'}</div>
      <div class="pin-card-sub">${curLabel} · ${evolTxt} vs ${prevLabel}</div>
    </div>
    <div class="pin-card" style="padding:16px 20px">
      <div class="pin-card-label">Marge €</div>
      <div class="pin-card-value" style="color:var(--mint)">${margeCur > 0 ? fmt(margeCur) : '—'}</div>
      <div class="pin-card-sub">Taux marge : <strong style="color:var(--mint)">${txMarge.toFixed(1)}%</strong></div>
    </div>
    <div class="pin-card" style="padding:16px 20px">
      <div class="pin-card-label">Pharmacies actives</div>
      <div class="pin-card-value" style="color:var(--opso-green-dark)">${phActives}<span style="font-size:14px;color:var(--text3)">/${members.length}</span></div>
      <div class="pin-card-sub">${nRefs} références vendues</div>
    </div>
    <div class="pin-card" style="padding:16px 20px;cursor:pointer" onclick="(function(){
      const v=prompt('Taux RFA (%) — actuel : ${rfaTaux}%','${rfaTaux}');
      if(v===null)return;
      const n=parseFloat(v);
      if(!isNaN(n)&&n>=0&&n<=20){localStorage.setItem('${rfaKey}',n);navigate('groupements','dashboard');}
    })()">
      <div class="pin-card-label">RFA estimée <span style="font-size:9px;font-weight:400;opacity:.6">(modifier)</span></div>
      <div class="pin-card-value" style="color:var(--amber)">${rfaEst > 0 ? fmt(rfaEst) : '—'}</div>
      <div class="pin-card-sub">Taux ${rfaTaux}% · ${fmt(rfaPerPh)}/pharma</div>
    </div>
  </div>
  <svg viewBox="0 0 80 24" class="divider-arc" aria-hidden="true">
    <path d="M0 20 Q15 0 30 20 Q45 0 60 20 Q70 24 80 12" stroke="#2F7D1A" stroke-width="3" fill="none" stroke-linecap="round"/>
  </svg>`;

  // ── Section 2 : Répartition par catégorie ─────────
  const catTable = catStats.length ? `
  <div class="card" style="margin-bottom:16px">
    <div class="card-header">
      <div class="section-header-title">
        <div class="section-header-icon">📊</div>
        <div class="section-header-text">
          <h2>Répartition par catégorie</h2>
          <div class="section-header-sub">${curLabel}</div>
        </div>
      </div>
    </div>
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:var(--opso-green-pale);border-bottom:2px solid var(--opso-border)">
          <th style="padding:8px 16px;text-align:left;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Catégorie</th>
          <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">CA Net</th>
          <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Marge €</th>
          <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Tx marge</th>
          <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">% CA</th>
          <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Réfs</th>
        </tr></thead>
        <tbody>
          ${catStats.map(c => `<tr style="border-bottom:1px solid var(--border)">
            <td style="padding:9px 16px">
              <div style="display:flex;align-items:center;gap:8px">
                <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:${c.cat.color};flex-shrink:0"></span>
                <span style="font-size:13px;font-weight:600">${c.cat.icon} ${c.cat.label}</span>
              </div>
            </td>
            <td style="padding:9px 12px;text-align:right;font-size:13px;font-weight:700">${fmt(c.ca)}</td>
            <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--mint)">${fmt(c.mg)}</td>
            <td style="padding:9px 12px;text-align:right;font-size:12px;font-weight:600;color:${c.tx >= 15 ? 'var(--mint)' : c.tx >= 8 ? 'var(--amber)' : 'var(--rose)'}">${c.tx.toFixed(1)}%</td>
            <td style="padding:9px 12px;text-align:right">
              <div style="display:flex;align-items:center;gap:6px;justify-content:flex-end">
                <div style="width:50px;height:4px;border-radius:2px;background:var(--border)">
                  <div style="height:100%;border-radius:2px;background:${c.cat.color};width:${Math.min(100, c.pctCA).toFixed(0)}%"></div>
                </div>
                <span style="font-size:11px;color:var(--text2)">${c.pctCA.toFixed(0)}%</span>
              </div>
            </td>
            <td style="padding:9px 12px;text-align:right;font-size:11px;color:var(--text3)">${c.refs}</td>
          </tr>`).join('')}
          ${froidCA > 0 ? `<tr style="border-top:2px solid var(--border2)">
            <td style="padding:9px 16px">
              <div style="display:flex;align-items:center;gap:8px">
                <span style="display:inline-block;width:10px;height:10px;border-radius:2px;background:#60CFFF;flex-shrink:0"></span>
                <span style="font-size:12px;font-weight:600;color:var(--text2)">❄ Froid (transversal)</span>
              </div>
            </td>
            <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--text2)">${fmt(froidCA)}</td>
            <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--mint)">${fmt(froidMg)}</td>
            <td style="padding:9px 12px;text-align:right;font-size:12px;color:var(--text2)">${froidTx.toFixed(1)}%</td>
            <td style="padding:9px 12px;text-align:right;font-size:11px;color:var(--text3)">${(caCur > 0 ? froidCA / caCur * 100 : 0).toFixed(0)}%</td>
            <td style="padding:9px 12px;text-align:right;font-size:11px;color:var(--text3)">${froidRefs}</td>
          </tr>` : ''}
        </tbody>
      </table>
    </div>
  </div>` : '';

  // ── Section 3 : Top 10 valeur + Top 10 volume ────
  const maxCaVal  = topValeur.length ? topValeur[0].ca   : 1;
  const maxQteVol = topVolume.length ? topVolume[0].qte  : 1;

  const topValeurHtml = topValeur.length ? topValeur.map((p, i) => {
    const cat = CATS[p.cat] || CATS.mi;
    return `<div style="display:flex;align-items:center;gap:10px;padding:7px 16px;border-bottom:1px solid var(--border)">
      <div style="font-size:10px;font-weight:800;color:var(--text3);width:16px;text-align:right;flex-shrink:0">${i + 1}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</div>
        <div style="margin-top:3px;height:3px;border-radius:2px;background:var(--border)">
          <div style="height:100%;border-radius:2px;background:${cat.color};width:${(p.ca / maxCaVal * 100).toFixed(0)}%"></div>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0;min-width:60px">
        <div style="font-size:11px;font-weight:700">${fmt(p.ca)}</div>
        <div style="font-size:9px;color:var(--text3)">${p.qte.toFixed(0)} u</div>
      </div>
    </div>`;
  }).join('') : '<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">Aucune donnée</div>';

  const topVolumeHtml = topVolume.length ? topVolume.map((p, i) => {
    const cat = CATS[p.cat] || CATS.mi;
    return `<div style="display:flex;align-items:center;gap:10px;padding:7px 16px;border-bottom:1px solid var(--border)">
      <div style="font-size:10px;font-weight:800;color:var(--text3);width:16px;text-align:right;flex-shrink:0">${i + 1}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:11px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</div>
        <div style="margin-top:3px;height:3px;border-radius:2px;background:var(--border)">
          <div style="height:100%;border-radius:2px;background:${cat.color};width:${(p.qte / maxQteVol * 100).toFixed(0)}%"></div>
        </div>
      </div>
      <div style="text-align:right;flex-shrink:0;min-width:50px">
        <div style="font-size:11px;font-weight:700">${p.qte.toFixed(0)} u</div>
        <div style="font-size:9px;color:var(--text3)">${fmt(p.ca)}</div>
      </div>
    </div>`;
  }).join('') : '<div style="padding:24px;text-align:center;color:var(--text3);font-size:12px">Aucune donnée</div>';

  const topsRow = `
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:14px;margin-bottom:16px">
    <div class="card">
      <div class="card-header">
        <div class="card-title">Top 10 — Valeur CA</div>
        <div class="card-subtitle">${curLabel}</div>
      </div>
      ${topValeurHtml}
    </div>
    <div class="card">
      <div class="card-header">
        <div class="card-title">Top 10 — Volume</div>
        <div class="card-subtitle">${curLabel}</div>
      </div>
      ${topVolumeHtml}
    </div>
  </div>`;

  // ── Section 4 : Performances membres (enrichi marge) ──
  const membresTable = `
  <div class="card" style="margin-bottom:16px">
    <div class="card-header">
      <div class="section-header-title">
        <div class="section-header-icon">🏆</div>
        <div class="section-header-text">
          <h2>Performances membres</h2>
          <div class="section-header-sub">${prevLabel} → ${curLabel}</div>
        </div>
      </div>
    </div>
    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:var(--opso-green-pale);border-bottom:2px solid var(--opso-border)">
          <th style="padding:9px 16px;text-align:left;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Pharmacie</th>
          <th style="padding:9px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">${prevLabel}</th>
          <th style="padding:9px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">${curLabel}</th>
          <th style="padding:9px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Évol.</th>
          <th style="padding:9px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Marge €</th>
          <th style="padding:9px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Tx marge</th>
        </tr></thead>
        <tbody>
          ${members.map(ph => {
            const sc = memberSalesCur.filter(s => s.pharmacyId === ph.id);
            const sp = memberSalesPrev.filter(s => s.pharmacyId === ph.id);
            const c  = sumCA(sc), p = sumCA(sp);
            const mg = sumMarge(sc), b = sumCaBrut(sc);
            const tx = b > 0 ? mg / b * 100 : 0;
            return `<tr style="border-bottom:1px solid var(--border)">
              <td style="padding:10px 16px">
                <div style="display:flex;align-items:center;gap:8px">
                  <span style="width:8px;height:8px;border-radius:50%;background:${ph.color || grp.couleur};flex-shrink:0"></span>
                  <span style="font-size:13px;font-weight:600">${titleCase(ph.name)}</span>
                </div>
              </td>
              <td style="padding:10px 12px;text-align:right;font-size:12px;color:var(--text2)">${p > 0 ? fmt(p) : '—'}</td>
              <td style="padding:10px 12px;text-align:right;font-size:13px;font-weight:700">${c > 0 ? fmt(c) : '—'}</td>
              <td style="padding:10px 12px;text-align:right">${deltaBadge(c, p)}</td>
              <td style="padding:10px 12px;text-align:right;font-size:12px;color:var(--mint)">${mg > 0 ? fmt(mg) : '—'}</td>
              <td style="padding:10px 12px;text-align:right;font-size:12px;font-weight:600;color:${tx >= 15 ? 'var(--mint)' : tx >= 8 ? 'var(--amber)' : 'var(--rose)'}">${tx > 0 ? tx.toFixed(1) + '%' : '—'}</td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  </div>`;

  // ── Section 5 : Tous les produits ────────────────
  const allProdsTable = allProdsSorted.length ? `
  <div class="card" style="margin-bottom:16px">
    <div class="card-header">
      <div>
        <div class="card-title">Tous les produits groupement</div>
        <div class="card-subtitle">${allProdsSorted.length} références · ${curLabel}</div>
      </div>
    </div>
    <div style="overflow-x:auto;max-height:420px;overflow-y:auto">
      <table style="width:100%;border-collapse:collapse">
        <thead style="position:sticky;top:0;z-index:2;background:var(--opso-green-pale)">
          <tr style="border-bottom:2px solid var(--opso-border)">
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">#</th>
            <th style="padding:8px 16px;text-align:left;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Produit</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">CA Net</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Qté</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Marge €</th>
            <th style="padding:8px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Tx marge</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Cat.</th>
          </tr>
        </thead>
        <tbody>
          ${allProdsSorted.map((p, i) => {
            const cat = CATS[p.cat] || CATS.mi;
            const txP = p.mg > 0 && p.ca > 0 ? p.mg / (p.ca + p.mg) * 100 : 0;
            return `<tr style="border-bottom:1px solid var(--border)">
              <td style="padding:7px 12px;font-size:10px;color:var(--text3);text-align:right">${i + 1}</td>
              <td style="padding:7px 16px;font-size:12px;font-weight:600;max-width:240px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${p.froid ? '❄ ' : ''}${p.label}</td>
              <td style="padding:7px 12px;text-align:right;font-size:12px;font-weight:700">${fmt(p.ca)}</td>
              <td style="padding:7px 12px;text-align:right;font-size:11px;color:var(--text2)">${p.qte.toFixed(0)}</td>
              <td style="padding:7px 12px;text-align:right;font-size:11px;color:var(--mint)">${p.mg > 0 ? fmt(p.mg) : '—'}</td>
              <td style="padding:7px 12px;text-align:right;font-size:11px;font-weight:600;color:${txP >= 15 ? 'var(--mint)' : txP >= 8 ? 'var(--amber)' : 'var(--rose)'}">${txP > 0 ? txP.toFixed(1) + '%' : '—'}</td>
              <td style="padding:7px 12px">
                <span style="font-size:10px;padding:2px 7px;border-radius:8px;background:${cat.color}18;color:${cat.color};font-weight:700">${cat.icon}</span>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>
    </div>
  </div>` : '';

  // ── Section 0 : Évolution mensuelle toutes pharma ──
  const allPhSales = allSales.filter(s => memberIds.includes(s.pharmacyId));
  const monthKeys = [...new Set(allPhSales.map(s => `${s.year}_${String(s.month).padStart(2,'0')}`))]
    .sort()
    .map(k => { const [y,m] = k.split('_'); return { month: parseInt(m), year: parseInt(y) }; });

  const evolByPh = members.map(ph => ({
    ph,
    monthly: monthKeys.map(({month, year}) =>
      sumCA(allPhSales.filter(s => s.pharmacyId === ph.id && s.month === month && s.year === year))
    ),
  }));

  window._wmlEvolData = {
    labels:   monthKeys.map(({month, year}) => monthName(month) + ' ' + year),
    datasets: evolByPh.map(({ph, monthly}) => ({ label: titleCase(ph.name), data: monthly, color: ph.color || grp.couleur })),
  };

  const evolTotals = monthKeys.map((_, i) => evolByPh.reduce((s, {monthly}) => s + (monthly[i]||0), 0));
  const grandTotalEvol = evolTotals.reduce((a,b) => a+b, 0);

  const evolSection = monthKeys.length ? `
  <div class="card" style="margin-bottom:16px">
    <div class="card-header">
      <div class="section-header-title">
        <div class="section-header-icon">📈</div>
        <div class="section-header-text">
          <h2>Évolution mensuelle — CA par pharmacie</h2>
          <div class="section-header-sub">${monthKeys.map(({month,year}) => monthName(month)+' '+year).join(' · ')}</div>
        </div>
      </div>
    </div>
    <div style="position:relative;height:260px;padding:16px 16px 0">
      <canvas id="chart-evol-mensuelle"></canvas>
    </div>
    <div style="overflow-x:auto;padding:8px 16px 16px">
      <table style="width:100%;border-collapse:collapse">
        <thead><tr style="background:var(--opso-green-pale);border-bottom:2px solid var(--opso-border)">
          <th style="padding:7px 16px;text-align:left;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Pharmacie</th>
          ${monthKeys.map(({month}) => `<th style="padding:7px 10px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">${monthName(month)}</th>`).join('')}
          <th style="padding:7px 12px;text-align:right;font-size:11px;color:var(--opso-green-dark);font-weight:700;text-transform:uppercase;letter-spacing:.04em">Total</th>
        </tr></thead>
        <tbody>
          ${evolByPh.map(({ph, monthly}) => {
            const tot = monthly.reduce((a,b)=>a+b,0);
            return `<tr style="border-bottom:1px solid var(--border)">
              <td style="padding:8px 16px">
                <div style="display:flex;align-items:center;gap:7px">
                  <span style="width:8px;height:8px;border-radius:50%;background:${ph.color||grp.couleur};flex-shrink:0"></span>
                  <span style="font-size:12px;font-weight:600">${titleCase(ph.name)}</span>
                </div>
              </td>
              ${monthly.map(v=>`<td style="padding:8px 10px;text-align:right;font-size:12px;color:${v>0?'var(--text)':'var(--text3)'}">${v>0?fmt(v):'—'}</td>`).join('')}
              <td style="padding:8px 12px;text-align:right;font-size:13px;font-weight:700;color:${grp.couleur}">${fmt(tot)}</td>
            </tr>`;
          }).join('')}
          <tr style="border-top:2px solid var(--border2);background:var(--bg2)">
            <td style="padding:8px 16px;font-size:12px;font-weight:700;color:var(--text3)">TOTAL</td>
            ${evolTotals.map(v=>`<td style="padding:8px 10px;text-align:right;font-size:12px;font-weight:700">${fmt(v)}</td>`).join('')}
            <td style="padding:8px 12px;text-align:right;font-size:14px;font-weight:900;color:${grp.couleur}">${fmt(grandTotalEvol)}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>` : '';

  const opsoHeader = `
<div style="background:linear-gradient(135deg,#256614 0%,#2F7D1A 100%);border-radius:16px;padding:24px 28px;margin-bottom:20px;display:flex;align-items:center;justify-content:space-between;gap:16px;position:relative;overflow:hidden">
  <div style="position:absolute;top:-40%;right:-5%;width:300px;height:300px;background:radial-gradient(circle,rgba(255,255,255,.08) 0%,transparent 70%);pointer-events:none"></div>
  <div style="position:relative">
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:6px">
      <svg width="20" height="20" viewBox="0 0 32 32" fill="none"><rect x="12" y="3" width="8" height="26" rx="3" fill="white"/><rect x="3" y="12" width="26" height="8" rx="3" fill="white"/></svg>
      <span style="font-family:'Comfortaa',sans-serif;font-size:18px;color:#fff;letter-spacing:-.3px">Essentiels Pharma · Cockpit Groupement</span>
    </div>
    <div style="font-size:13px;color:#fff;font-weight:400">${phActives} pharmacies adhérentes · Essentiels Pharma</div>
  </div>
  <div style="text-align:right;position:relative;flex-shrink:0">
    <div style="font-family:'Comfortaa',sans-serif;font-size:28px;color:#fff;font-weight:400;letter-spacing:-.5px">${caCur > 0 ? fmt(caCur) : '—'}</div>
    <div style="font-size:11px;color:#fff;margin-top:2px">CA Net HT · ${curLabel}</div>
  </div>
</div>`;

  // ── Widget : Prochaines visites + visites récentes ──
  const visitesWidget = (() => {
    const today = new Date(); today.setHours(0,0,0,0);
    const in7 = new Date(today); in7.setDate(in7.getDate() + 7);

    const parsePV = str => {
      if (!str || !str.trim() || str === 'null') return null;
      const parts = str.trim().split('/');
      if (parts.length === 3) {
        const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
        return isNaN(d) ? null : d;
      }
      return null;
    };

    // Visites a planifier (depuis clientInfo.prochaineVisite)
    const planifiees = state.pharmacies.map(ph => {
      const clientInfo = typeof CLIENTS !== 'undefined'
        ? CLIENTS.find(c => c.cip && String(c.cip) === String(ph.code))
        : null;
      const date = parsePV(clientInfo?.prochaineVisite);
      if (!date) return null;
      const diff = Math.round((date - today) / 86400000);
      return { ph, date, diff };
    }).filter(x => x && x.diff <= 7).sort((a,b) => a.diff - b.diff);

    // Visites enregistrees recemment (max 5, depuis visit log)
    const recentes = [];
    if (typeof loadVisitLog === 'function') {
      const log = loadVisitLog();
      for (const phId of Object.keys(log)) {
        const ph = state.pharmacies.find(p => p.id === phId);
        if (!ph) continue;
        for (const v of (log[phId] || [])) {
          recentes.push({ ph, date: new Date(v.date), note: v.note });
        }
      }
      recentes.sort((a,b) => b.date - a.date);
      recentes.splice(5);
    }

    if (!planifiees.length && !recentes.length) return '';

    const planifieesHtml = planifiees.length ? planifiees.map(v => {
      const isLate = v.diff < 0;
      const isToday = v.diff === 0;
      const label = isLate ? `J${v.diff} (retard ${Math.abs(v.diff)}j)` : isToday ? "Aujourd'hui" : `Dans ${v.diff} j`;
      const color = isLate ? 'var(--opso-danger)' : isToday ? 'var(--opso-warning)' : 'var(--opso-green-text)';
      const bg = isLate ? 'rgba(183,56,56,.08)' : isToday ? 'rgba(184,115,12,.08)' : 'rgba(87,174,49,.06)';
      return `<div class="list-item" onclick="showPharmaDetail('${v.ph.id}')" role="button" tabindex="0" style="background:${bg}">
        <span class="list-item-dot" style="background:${v.ph.color}"></span>
        <div class="list-item-content">
          <div class="list-item-title">${titleCase(v.ph.name)}</div>
        </div>
        <span class="pill" style="background:${bg};color:${color}">${label}</span>
      </div>`;
    }).join('') : '';

    const recentesHtml = recentes.length ? recentes.map(v => {
      const d = v.date.toLocaleDateString('fr-FR', {day:'2-digit', month:'short'});
      const noteShort = v.note && v.note.length > 60 ? v.note.slice(0, 60) + '…' : (v.note || '');
      return `<div class="list-item" onclick="showPharmaDetail('${v.ph.id}')" role="button" tabindex="0">
        <span class="list-item-dot" style="background:${v.ph.color}"></span>
        <div class="list-item-content">
          <div class="list-item-title">${titleCase(v.ph.name)}</div>
          ${noteShort ? `<div class="list-item-sub">${noteShort.replace(/</g,'&lt;')}</div>` : ''}
        </div>
        <span class="pill" style="background:var(--opso-green-pale);color:var(--opso-green-dark)">${d}</span>
      </div>`;
    }).join('') : '';

    // Layout 2 colonnes si les 2 sections sont presentes
    const cols = (planifiees.length && recentes.length) ? '1fr 1fr' : '1fr';

    return `
    <div class="fade-up" style="margin-bottom:20px;display:grid;grid-template-columns:${cols};gap:16px">
      ${planifiees.length ? `
      <div class="card" style="padding:0;overflow:hidden">
        <div class="card-header" style="margin:0;padding:14px 18px;border-bottom:1px solid var(--border)">
          <div>
            <div class="card-title" style="font-size:14px">📅 Visites cette semaine</div>
            <div class="card-subtitle">${planifiees.length} planifiée${planifiees.length>1?'s':''}${planifiees.filter(p=>p.diff<0).length ? ' · '+planifiees.filter(p=>p.diff<0).length+' en retard' : ''}</div>
          </div>
        </div>
        ${planifieesHtml}
      </div>` : ''}
      ${recentes.length ? `
      <div class="card" style="padding:0;overflow:hidden">
        <div class="card-header" style="margin:0;padding:14px 18px;border-bottom:1px solid var(--border)">
          <div>
            <div class="card-title" style="font-size:14px">📋 Dernières visites enregistrées</div>
            <div class="card-subtitle">${recentes.length} récente${recentes.length>1?'s':''}</div>
          </div>
        </div>
        ${recentesHtml}
      </div>` : ''}
    </div>`;
  })();

  // ── Widget : Insights & suggestions intelligentes ──
  const insightsWidget = (() => {
    const insights = [];

    const parsePV = str => {
      if (!str || !str.trim() || str === 'null') return null;
      const parts = str.trim().split('/');
      if (parts.length === 3) {
        const d = new Date(+parts[2], +parts[1]-1, +parts[0]);
        return isNaN(d) ? null : d;
      }
      return null;
    };

    const today = new Date(); today.setHours(0,0,0,0);

    // 1. Visites en retard
    const phasesRetard = state.pharmacies.filter(ph => {
      const ci = typeof CLIENTS !== 'undefined' ? CLIENTS.find(c => c.cip && String(c.cip) === String(ph.code)) : null;
      const d = parsePV(ci?.prochaineVisite);
      return d && d < today;
    });
    if (phasesRetard.length > 0) {
      insights.push({
        icon: '📅',
        type: 'warning',
        title: phasesRetard.length + ' visite' + (phasesRetard.length > 1 ? 's' : '') + ' en retard',
        desc: 'Replanifie tes visites pour rester au contact des adhérents.',
        action: 'Voir pharmacies',
        onclick: "navigate('pharmacies');setTimeout(()=>{window._pharmaFilter='visite_retard';renderPharmacies()},80)"
      });
    }

    // 2. Pharmacies sans note
    if (typeof loadAllNotes === 'function') {
      const notes = loadAllNotes();
      const sansNote = state.pharmacies.filter(ph => !notes[ph.id]).length;
      if (sansNote >= 3) {
        insights.push({
          icon: '📝',
          type: 'info',
          title: sansNote + ' pharmacies sans note',
          desc: 'Renseigne les contacts, horaires et préférences pour gagner en efficacité terrain.',
          action: 'Aller aux pharmacies',
          onclick: "navigate('pharmacies')"
        });
      }
    }

    // 3. Pharmacies sans statut prospection
    if (typeof loadProspectStatus === 'function') {
      const prospectMap = loadProspectStatus();
      const sansStatut = state.pharmacies.filter(ph => !prospectMap[ph.id]).length;
      if (sansStatut >= state.pharmacies.length * 0.5 && state.pharmacies.length > 4) {
        insights.push({
          icon: '🎯',
          type: 'info',
          title: sansStatut + ' pharmacies sans statut prospection',
          desc: 'Classe tes pharmacies par stage (Contactée, RDV, Négo…) pour mieux suivre.',
          action: 'Voir pharmacies',
          onclick: "navigate('pharmacies')"
        });
      }
    }

    // 4. Potentiel WML important non converti
    const wmlVis2 = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
    const nnk = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
    const wmlMap2 = new Map(wmlVis2.map(d => [nnk(d.nom), d]));
    let totalPotentiel = 0;
    for (const ph of state.pharmacies) {
      const w = wmlMap2.get(nnk(ph.name));
      if (!w) continue;
      const wmlAvg = w.ca / wmlNMonths();
      const directCa = sumCA(memberSalesCur.filter(s => s.pharmacyId === ph.id));
      totalPotentiel += Math.max(0, wmlAvg - directCa);
    }
    if (totalPotentiel > 1000) {
      insights.push({
        icon: '💡',
        type: 'success',
        title: '+' + Math.round(totalPotentiel).toLocaleString('fr-FR') + '€/mois de potentiel groupement→Direct',
        desc: 'Ces pharmacies achètent via le groupement — propose-leur de commander en direct chez IP.',
        action: 'Voir Prioritaires',
        onclick: "navigate('prioritaires')"
      });
    }

    // 5. Donnees du mois manquantes
    const importedThisMonth = new Set(memberSalesCur.map(s => s.pharmacyId));
    const missingData = state.pharmacies.filter(ph => !importedThisMonth.has(ph.id));
    if (missingData.length > 0 && missingData.length < state.pharmacies.length) {
      insights.push({
        icon: '📊',
        type: 'warning',
        title: missingData.length + ' pharmacie' + (missingData.length > 1 ? 's' : '') + ' sans données ' + monthName(curM),
        desc: 'Importe les ventes manquantes pour compléter le cockpit du mois.',
        action: null,
        onclick: null
      });
    }

    // 6. Felicitations objectifs atteints
    if (typeof loadObjectives === 'function') {
      const objs = loadObjectives();
      let atteints = 0;
      for (const ph of state.pharmacies) {
        const k = ph.id + '_' + curY + '_' + curM;
        const target = objs[k] || 0;
        if (target > 0) {
          const ca = sumCA(memberSalesCur.filter(s => s.pharmacyId === ph.id));
          if (ca >= target) atteints++;
        }
      }
      if (atteints > 0) {
        insights.push({
          icon: '🎉',
          type: 'success',
          title: atteints + ' objectif' + (atteints > 1 ? 's' : '') + ' atteint' + (atteints > 1 ? 's' : '') + ' ' + monthName(curM),
          desc: 'Bravo à ces pharmacies qui ont dépassé leur cible mensuelle.',
          action: null,
          onclick: null
        });
      }
    }

    if (!insights.length) return '';

    const typeColors = {
      success: { bg: 'rgba(87,174,49,.06)', icon: 'var(--opso-green-dark)' },
      warning: { bg: 'rgba(184,115,12,.06)', icon: 'var(--opso-warning)' },
      info:    { bg: 'rgba(2,132,199,.06)', icon: '#0284c7' },
    };

    return `
    <div class="card fade-up" style="margin-bottom:20px;padding:0;overflow:hidden">
      <div class="card-header" style="margin:0;padding:14px 18px;border-bottom:1px solid var(--border)">
        <div class="section-header-title">
          <div class="section-header-icon">💡</div>
          <div class="section-header-text">
            <h2>Insights & suggestions</h2>
            <div class="section-header-sub">${insights.length} action${insights.length>1?'s':''} à considérer cette semaine</div>
          </div>
        </div>
      </div>
      <div style="display:flex;flex-wrap:wrap;gap:1px;background:var(--border)">
        ${insights.map(ins => {
          const c = typeColors[ins.type] || typeColors.info;
          return `<div style="flex:1 1 280px;background:var(--bg2);padding:14px 18px">
            <div style="display:flex;align-items:flex-start;gap:10px">
              <div style="font-size:20px;color:${c.icon};line-height:1;flex-shrink:0">${ins.icon}</div>
              <div style="flex:1;min-width:0">
                <div style="font-size:13px;font-weight:700;color:var(--text);line-height:1.3">${ins.title}</div>
                <div style="font-size:11px;color:var(--text2);margin-top:4px;line-height:1.5">${ins.desc}</div>
                ${ins.action && ins.onclick ? `
                  <button onclick="${ins.onclick}"
                    class="pill pill-clickable"
                    style="margin-top:8px;font-size:11px;padding:4px 10px">
                    ${ins.action} →
                  </button>
                ` : ''}
              </div>
            </div>
          </div>`;
        }).join('')}
      </div>
    </div>`;
  })();

  return `${opsoGreeting}${quickStats}${opsoHeader}${kpiRow}${visitesWidget}${insightsWidget}${evolSection}${catTable}${topsRow}${membresTable}${allProdsTable}${_opsoFooter()}`;
}

function grpConfirmRemove(grpId, phId) {
  const ph = state.pharmacies.find(p => String(p.id) === String(phId));
  const name = ph ? ph.name : 'ce membre';
  if (confirm('Retirer ' + name + ' du groupement ?')) grpRemoveMember(grpId, phId);
}

function renderGrpPharmacies(grp) {
  const memberIds = grpGetMembers(grp.id);
  const members = memberIds
    .map(id => state.pharmacies.find(p => p.id === id))
    .filter(Boolean);

  const rowsHtml = members.length === 0
    ? emptyState('🏪', 'Aucune pharmacie', 'Cliquez sur + Ajouter pour associer des pharmacies à ce groupement.')
    : `<table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="border-bottom:2px solid var(--border2)">
            <th style="padding:10px 16px;text-align:left;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Pharmacie</th>
            <th style="padding:10px 12px;text-align:left;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Ville</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">CA 2023</th>
            <th style="padding:10px 12px;text-align:right;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Pot. Gx</th>
            <th style="padding:10px 12px;text-align:center;font-size:11px;color:var(--text3);font-weight:700;text-transform:uppercase;letter-spacing:.5px">Action</th>
          </tr>
        </thead>
        <tbody>
          ${members.map(ph => {
            const ci = typeof CLIENTS !== 'undefined'
              ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === ph.name.toUpperCase().trim())
              : null;
            const ville = ci?.ville || '—';
            const ca = ci?.ca2023 ? fmt(ci.ca2023) : '—';
            const gx = ci?.potentielGx > 0 ? fmt(ci.potentielGx) : '—';
            return `<tr style="border-bottom:1px solid var(--border);transition:background .12s"
              onmouseover="this.style.background='var(--bg2)'" onmouseout="this.style.background=''">
              <td style="padding:12px 16px">
                <div style="display:flex;align-items:center;gap:10px">
                  <div style="width:32px;height:32px;border-radius:8px;background:${ph.color};display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800;color:#fff;flex-shrink:0">
                    ${ph.name.charAt(0).toUpperCase()}
                  </div>
                  <div>
                    <div style="font-size:13px;font-weight:700;color:var(--text)">${titleCase(ph.name)}</div>
                    ${ci?.tel ? `<div style="font-size:11px;color:var(--text3)">${ci.tel}</div>` : ''}
                  </div>
                </div>
              </td>
              <td style="padding:12px;font-size:13px;color:var(--text2)">${ville}</td>
              <td style="padding:12px;text-align:right;font-size:13px;font-weight:600;color:var(--text)">${ca}</td>
              <td style="padding:12px;text-align:right;font-size:13px;color:${ci?.potentielGx > 0 ? 'var(--green)' : 'var(--text3)'}">${gx}</td>
              <td style="padding:12px;text-align:center">
                <button onclick="grpConfirmRemove('${grp.id}','${ph.id}')"
                  style="padding:4px 10px;border-radius:6px;border:1px solid var(--rose);background:transparent;color:var(--rose);font-size:11px;font-weight:600;cursor:pointer">
                  Retirer
                </button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;

  return `<div class="card">
    <div class="card-header">
      <div>
        <div class="card-title">Pharmacies membres — ${grp.nom}</div>
        <div class="card-subtitle">${members.length} pharmacie${members.length > 1 ? 's' : ''} dans ce groupement</div>
      </div>
      <button class="btn btn-primary" style="font-size:12px" onclick="grpToggleModal('${grp.id}')">+ Ajouter</button>
    </div>
    <div style="overflow-x:auto">${rowsHtml}</div>
  </div>`;
}

function renderGrpCommandes(grp) {
  const memberIds = grpGetMembers(grp.id);
  const members   = memberIds.map(id => state.pharmacies.find(p => p.id === id)).filter(Boolean);

  // Regrouper les imports par période pour les membres
  const memberImports = state.imports
    .filter(i => memberIds.includes(i.pharmacyId))
    .sort((a, b) => {
      if (b.year !== a.year) return b.year - a.year;
      return b.month - a.month;
    });

  if (!memberImports.length) {
    const subText = !members.length
      ? `Importez des fichiers Excel dans l'onglet Import — ⚠ aucune pharmacie membre, ajoutez-en dans l'onglet Pharmacies.`
      : `Importez des fichiers Excel dans l'onglet Import pour les membres de ce groupement.`;
    return `<div class="card">
      <div class="card-header">
        <div class="card-title">Commandes groupement — ${grp.nom}</div>
      </div>
      ${emptyState('📦', 'Aucune commande importée', subText)}
    </div>`;
  }

  // Grouper par période
  const byPeriod = {};
  for (const imp of memberImports) {
    const k = `${imp.year}-${String(imp.month).padStart(2,'0')}`;
    if (!byPeriod[k]) byPeriod[k] = { year: imp.year, month: imp.month, imports: [] };
    byPeriod[k].imports.push(imp);
  }

  const periodsHtml = Object.entries(byPeriod)
    .sort(([a],[b]) => b.localeCompare(a))
    .map(([key, period]) => {
      const periodSales = getSales({ year: period.year, month: period.month })
        .filter(s => memberIds.includes(s.pharmacyId));
      const ca = sumCA(periodSales);
      const label = `${monthName(period.month)} ${period.year}`;

      const importsRows = period.imports.map(imp => {
        const ph = state.pharmacies.find(p => p.id === imp.pharmacyId);
        const phCA = sumCA(getSales({ pharmacyId: imp.pharmacyId, year: imp.year, month: imp.month }));
        return `<div style="display:flex;align-items:center;gap:12px;padding:8px 20px;border-bottom:1px solid var(--border)">
          <div style="width:8px;height:8px;border-radius:50%;background:${ph?.color || '#ccc'};flex-shrink:0"></div>
          <div style="flex:1;font-size:12px;font-weight:600;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${ph?.name || '—'}</div>
          <div style="font-size:11px;color:var(--text3);white-space:nowrap">${imp.filename}</div>
          <div style="font-size:13px;font-weight:700;text-align:right;white-space:nowrap">${phCA > 0 ? fmt(phCA) : '—'}</div>
          ${imp.filePath ? `<button class="btn btn-ghost" style="padding:3px 8px;font-size:11px;color:var(--green)" onclick="downloadImportFile('${imp.filePath}')">⬇</button>` : '<div style="width:36px"></div>'}
        </div>`;
      }).join('');

      return `<div style="margin-bottom:16px">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:10px 20px;background:var(--bg2);border-radius:10px;margin-bottom:4px">
          <div style="font-size:13px;font-weight:700">${label}</div>
          <div style="font-size:15px;font-weight:900;color:${grp.couleur}">${ca > 0 ? fmt(ca) : '—'}</div>
        </div>
        <div style="border:1px solid var(--border);border-radius:10px;overflow:hidden">${importsRows}</div>
      </div>`;
    }).join('');

  return `<div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:16px">
      <div style="font-size:14px;font-weight:700">${memberImports.length} import${memberImports.length > 1 ? 's' : ''} · ${Object.keys(byPeriod).length} période${Object.keys(byPeriod).length > 1 ? 's' : ''}</div>
    </div>
    ${periodsHtml}
  </div>`;
}

function renderGrpObjectifs(grp) {
  const memberIds = grpGetMembers(grp.id);
  const allSales  = getSales();
  let { year: curY, month: curM } = getCurrentPeriod(allSales);
  if (!curY) { curY = new Date().getFullYear(); curM = new Date().getMonth() + 1; }
  const caCur = sumCA(allSales.filter(s => memberIds.includes(s.pharmacyId) && s.year === curY && s.month === curM));

  // Objectifs stockés en localStorage
  const objKey = `grp_obj_${grp.id}`;
  let obj;
  try { obj = JSON.parse(localStorage.getItem(objKey) || '{}'); } catch { obj = {}; }
  const objCA = parseFloat(obj.ca) || 0;
  const pct = objCA > 0 ? Math.min(100, caCur / objCA * 100) : 0;
  const barColor = pct >= 100 ? '#10B981' : pct >= 75 ? '#F59E0B' : grp.couleur;

  return `<div class="card">
    <div class="card-header">
      <div class="card-title">Objectifs — ${grp.nom}</div>
    </div>
    <div style="padding:20px 24px">
      <div style="margin-bottom:20px">
        <label style="font-size:12px;font-weight:700;color:var(--text2);display:block;margin-bottom:6px">Objectif CA mensuel groupement (€)</label>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="grp-obj-ca-${grp.id}" type="number" placeholder="Ex : 15000" value="${objCA || ''}"
            style="flex:1;padding:10px 14px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);font-size:14px;color:var(--text);font-weight:600"
            oninput="this.dataset.changed='1'">
          <button class="btn btn-primary" style="font-size:12px;white-space:nowrap"
            onclick="(function(){
              const v = parseFloat(document.getElementById('grp-obj-ca-${grp.id}').value)||0;
              const o = (() => { try { return JSON.parse(localStorage.getItem('${objKey}')||'{}'); } catch { return {}; }})();
              o.ca = v;
              localStorage.setItem('${objKey}', JSON.stringify(o));
              renderGroupements();
            })()">
            Enregistrer
          </button>
        </div>
      </div>
      ${objCA > 0 ? `
      <div style="margin-bottom:16px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px">
          <div style="font-size:13px;font-weight:600">Avancement ${monthName(curM)} ${curY}</div>
          <div style="font-size:16px;font-weight:900;color:${barColor}">${pct.toFixed(1)}%</div>
        </div>
        <div style="position:relative;height:12px;border-radius:6px;background:var(--bg3)">
          <div style="position:absolute;inset:0;border-radius:6px;background:${barColor};width:${pct}%;transition:width .6s"></div>
        </div>
        <div style="display:flex;justify-content:space-between;margin-top:6px;font-size:11px;color:var(--text3)">
          <span>Réalisé : <strong style="color:var(--text)">${fmt(caCur)}</strong></span>
          <span>Objectif : <strong style="color:var(--text)">${fmt(objCA)}</strong></span>
          ${caCur < objCA ? `<span style="color:var(--rose)">Reste : ${fmt(objCA - caCur)}</span>` : `<span style="color:#047857">✓ Atteint !</span>`}
        </div>
      </div>` : ''}
    </div>
  </div>`;
}

function renderGrpDocuments(grp) {
  return `<div class="card">
    <div class="card-header">
      <div class="card-title">Documents — ${grp.nom}</div>
      <button class="btn btn-ghost" style="font-size:12px" onclick="alert('Fonctionnalité à venir')">↑ Déposer</button>
    </div>
    ${emptyState('📄', 'Aucun document', 'Conditions tarifaires, accords de référencement, présentations — centralisez tout ici.')}
  </div>`;
}


// ── Onglet Prospects groupements ──────────────────────────────

function renderGrpProspects() {
  const data = typeof GRP_PROSPECTS !== 'undefined' ? GRP_PROSPECTS : [];
  const opso = data.find(g => g.statut === 'accord');
  const prospects = data.filter(g => g.statut !== 'accord');

  // Filtre + search
  const q = grpProspectSearch.toLowerCase();
  const filtered = prospects.filter(g => {
    const matchQ = !q || g.nom.toLowerCase().includes(q)
      || (g.dirs || []).some(d => d.nom.toLowerCase().includes(q))
      || (g.alliance || '').toLowerCase().includes(q);
    const matchA = !grpProspectAlliance || g.alliance === grpProspectAlliance;
    return matchQ && matchA;
  });

  // Alliances uniques pour filtres
  const alliances = [...new Set(prospects.map(g => g.alliance).filter(Boolean))].sort();

  // Helper: chip alliance
  function allianceBadge(alliance) {
    if (!alliance) return '';
    const colors = {
      'EVECIAL GROUP': '#F59E0B', 'APSAGIR': '#10B981', 'HYGIE31': '#8B5CF6',
      'ASTERA': '#EC4899', 'OCP Phoenix': '#EF4444', 'WELCOOP': '#0EA5E9',
      'CPCSC': '#64748B', 'Federgy': '#1D4ED8',
    };
    const c = colors[alliance] || '#6366F1';
    return `<span style="display:inline-block;padding:2px 8px;border-radius:8px;font-size:10px;font-weight:700;background:${c}22;color:${c};white-space:nowrap">${alliance}</span>`;
  }

  // Card Essentiels Pharma focus
  const opsoCard = opso ? (() => {
    const dirs = (opso.dirs || []).slice(0, 4);
    const dirsHtml = dirs.map(d => `
      <div style="display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid rgba(255,255,255,.08)">
        <div style="width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.12);display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">👤</div>
        <div>
          <div style="font-size:13px;font-weight:700;color:#fff">${d.nom}</div>
          <div style="font-size:11px;color:#fff">${d.fn}</div>
        </div>
      </div>`).join('');

    const contactHtml = [
      opso.telDir   ? `<a href="tel:${opso.telDir}"   style="display:flex;align-items:center;gap:6px;color:#fff;font-size:12px;text-decoration:none">📞 ${opso.telDir}</a>` : '',
      opso.emailDir ? `<a href="mailto:${opso.emailDir}" style="display:flex;align-items:center;gap:6px;color:#fff;font-size:12px;text-decoration:none">✉ ${opso.emailDir}</a>` : '',
      opso.site     ? `<a href="${opso.site}" target="_blank" style="display:flex;align-items:center;gap:6px;color:#fff;font-size:12px;text-decoration:none">🌐 Site web</a>` : '',
    ].filter(Boolean).join('');

    return `
    <div style="background:linear-gradient(135deg,#1e1b4b 0%,#2d2a7a 40%,#4338CA 100%);border-radius:20px;padding:24px 28px;margin-bottom:24px;position:relative;overflow:hidden">
      <div style="position:absolute;top:-40px;right:-30px;width:200px;height:200px;border-radius:50%;background:rgba(255,255,255,.04)"></div>
      <div style="position:absolute;bottom:-20px;left:40%;width:120px;height:120px;border-radius:50%;background:rgba(255,255,255,.03)"></div>
      <div style="position:relative">
        <!-- Badge accord signé -->
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:16px">
          <span style="display:inline-flex;align-items:center;gap:5px;padding:4px 12px;border-radius:20px;background:rgba(16,185,129,.25);border:1px solid rgba(16,185,129,.4);font-size:11px;font-weight:700;color:#047857;letter-spacing:.5px">
            ✓ ACCORD SIGNÉ — PREMIER CLIENT
          </span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:24px">
          <!-- Gauche: identité -->
          <div>
            <div style="font-size:11px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:2px;margin-bottom:6px">Groupement</div>
            <div style="font-size:26px;font-weight:900;color:#fff;letter-spacing:-.5px;margin-bottom:4px">Bretagne Pharma</div>
            <div style="font-size:14px;color:#fff;margin-bottom:16px">Groupe Essentiels Pharma</div>
            ${opso.nbAdherents ? `<div style="font-size:13px;color:#fff;margin-bottom:6px">🏪 ${opso.nbAdherents} pharmacies adhérentes</div>` : ''}
            ${opso.alliance ? `<div style="margin-bottom:12px">${allianceBadge(opso.alliance)}</div>` : ''}
            <div style="display:flex;flex-direction:column;gap:8px;margin-top:12px">${contactHtml}</div>
          </div>
          <!-- Droite: décideurs -->
          <div>
            <div style="font-size:11px;font-weight:700;color:#fff;text-transform:uppercase;letter-spacing:2px;margin-bottom:10px">Interlocuteurs clés</div>
            ${dirsHtml || '<div style="color:#fff;font-size:13px">Aucun décideur identifié</div>'}
          </div>
        </div>
      </div>
    </div>`;
  })() : '';

  // Filtres alliance
  const filtersHtml = `
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:14px">
      <button onclick="grpProspectAlliance='';renderGroupements()"
        style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;border:1.5px solid ${!grpProspectAlliance ? 'var(--green)' : 'var(--border2)'};background:${!grpProspectAlliance ? 'rgba(0,87,255,.1)' : 'var(--bg2)'};color:${!grpProspectAlliance ? 'var(--green)' : 'var(--text3)'};cursor:pointer">
        Tous (${prospects.length})
      </button>
      ${alliances.map(a => {
        const colors = {'EVECIAL GROUP':'#F59E0B','APSAGIR':'#10B981','HYGIE31':'#8B5CF6','ASTERA':'#EC4899','OCP Phoenix':'#EF4444','WELCOOP':'#0EA5E9','CPCSC':'#64748B','Federgy':'#1D4ED8'};
        const c = colors[a] || '#6366F1';
        const cnt = prospects.filter(g => g.alliance === a).length;
        const active = grpProspectAlliance === a;
        return `<button onclick="grpProspectAlliance='${a}';renderGroupements()"
          style="padding:5px 12px;border-radius:8px;font-size:11px;font-weight:700;border:1.5px solid ${active ? c : 'var(--border2)'};background:${active ? c + '18' : 'var(--bg2)'};color:${active ? c : 'var(--text3)'};cursor:pointer">
          ${a} (${cnt})
        </button>`;
      }).join('')}
    </div>`;

  // Table prospects
  const rowsHtml = filtered.map(g => {
    const dir1 = (g.dirs || [])[0];
    const dir2 = (g.dirs || [])[1];
    const expanded = grpProspectExpanded === g.nom;
    const extraDirs = (g.dirs || []).slice(2);

    const expandedHtml = expanded ? `
      <tr>
        <td colspan="8" style="padding:0">
          <div style="background:var(--bg);border-top:1px solid var(--border2);padding:16px 20px;display:grid;grid-template-columns:1fr 1fr 1fr;gap:16px">
            ${extraDirs.length ? `<div>
              <div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:8px">Autres décideurs</div>
              ${extraDirs.map(d => `<div style="font-size:12px;color:var(--text);margin-bottom:4px"><span style="font-weight:600">${d.nom}</span> <span style="color:var(--text3);font-size:11px">${d.fn}</span></div>`).join('')}
            </div>` : ''}
            ${g.email ? `<div><div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px">Email groupement</div><a href="mailto:${g.email}" style="font-size:12px;color:var(--green)">${g.email}</a></div>` : ''}
            ${g.cotisation ? `<div><div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px">Cotisation</div><div style="font-size:12px;color:var(--text)">${g.cotisation}</div></div>` : ''}
            ${g.siren ? `<div><div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px">SIREN</div><div style="font-size:12px;color:var(--text)">${g.siren}</div></div>` : ''}
            ${g.site ? `<div><div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px">Site web</div><a href="${g.site}" target="_blank" style="font-size:12px;color:var(--green)">${g.site}</a></div>` : ''}
            ${g.adresse ? `<div><div style="font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;margin-bottom:6px">Adresse</div><div style="font-size:12px;color:var(--text)">${g.adresse}</div></div>` : ''}
          </div>
        </td>
      </tr>` : '';

    return `
      <tr style="border-bottom:1px solid var(--border);cursor:pointer;background:${expanded ? 'var(--bg)' : ''}"
          onclick="grpProspectExpanded=grpProspectExpanded==='${g.nom.replace(/'/g,"\\'")}' ? null : '${g.nom.replace(/'/g,"\\'")}';renderGroupements()">
        <td style="padding:10px 14px">
          <div style="font-size:13px;font-weight:700;color:var(--text)">${g.nom}</div>
          ${g.alliance ? `<div style="margin-top:3px">${allianceBadge(g.alliance)}</div>` : ''}
        </td>
        <td style="padding:10px 12px">
          ${dir1 ? `<div style="font-size:12px;font-weight:600;color:var(--text)">${dir1.nom}</div><div style="font-size:11px;color:var(--text3)">${dir1.fn}</div>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px">
          ${dir2 ? `<div style="font-size:12px;font-weight:600;color:var(--text)">${dir2.nom}</div><div style="font-size:11px;color:var(--text3)">${dir2.fn}</div>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px;white-space:nowrap">
          ${g.telDir ? `<a href="tel:${g.telDir}" onclick="event.stopPropagation()" style="font-size:12px;color:var(--green);text-decoration:none;font-weight:600">${g.telDir}</a>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px">
          ${g.emailDir ? `<a href="mailto:${g.emailDir}" onclick="event.stopPropagation()" style="font-size:12px;color:var(--green);text-decoration:none">${g.emailDir}</a>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px;text-align:center">
          ${g.nbAdherents != null ? `<span style="font-size:13px;font-weight:700;color:var(--text)">${g.nbAdherents}</span>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px;text-align:center">
          ${g.nbLabos != null ? `<span style="font-size:12px;color:var(--text2)">${g.nbLabos}</span>` : '<span style="color:var(--text4);font-size:11px">—</span>'}
        </td>
        <td style="padding:10px 12px;text-align:center">
          <span style="font-size:10px;color:var(--text3)">${expanded ? '▲' : '▼'}</span>
        </td>
      </tr>
      ${expandedHtml}`;
  }).join('');

  return `
  ${opsoCard}

  <div class="card">
    <div class="card-header" style="flex-wrap:wrap;gap:12px">
      <div>
        <div class="card-title">Prospects groupements</div>
        <div class="card-subtitle">${filtered.length} groupement${filtered.length > 1 ? 's' : ''} · ${filtered.filter(g => g.dirs && g.dirs.length > 0).length} avec décideurs identifiés</div>
      </div>
      <input type="text" placeholder="Rechercher groupement, décideur…" value="${grpProspectSearch}"
        oninput="grpProspectSearch=this.value;renderGroupements()"
        style="padding:7px 14px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);font-size:13px;color:var(--text);min-width:220px;outline:none"
        onfocus="this.style.borderColor='var(--green)'" onblur="this.style.borderColor='var(--border2)'">
    </div>

    ${filtersHtml}

    <div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="border-bottom:2px solid var(--border2)">
            <th style="padding:8px 14px;text-align:left;font-size:11px;font-weight:700;color:var(--text3)">Groupement</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;font-weight:700;color:var(--text3)">Décideur 1</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;font-weight:700;color:var(--text3)">Décideur 2</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;font-weight:700;color:var(--green)">Tél direct</th>
            <th style="padding:8px 12px;text-align:left;font-size:11px;font-weight:700;color:var(--green)">Email direct</th>
            <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:700;color:var(--text3)">Adhérents</th>
            <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:700;color:var(--text3)">Labos</th>
            <th style="padding:8px 12px;text-align:center;font-size:11px;font-weight:700;color:var(--text3)"></th>
          </tr>
        </thead>
        <tbody>
          ${rowsHtml || '<tr><td colspan="8" style="padding:32px;text-align:center;color:var(--text3)">Aucun résultat</td></tr>'}
        </tbody>
      </table>
    </div>
  </div>`;
}

function proposerCommande(pharmacyId) {
  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;

  const allPhSales = getSales({ pharmacyId: pharma.id });
  if (!allPhSales.length) { showToast('Aucune donnée pour cette pharmacie', 'error'); return; }

  const { year, month } = getCurrentPeriod(allPhSales);
  const lastSales = getSales({ pharmacyId: pharma.id, year, month });
  if (!lastSales.length) { showToast('Aucune vente pour la période en cours', 'error'); return; }

  const modal = document.createElement('div');
  modal.id = 'proposer-cmd-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.6);display:flex;align-items:center;justify-content:center;z-index:2000;padding:20px';
  modal.innerHTML = `
    <div style="position:relative;background:var(--bg1);border:1px solid var(--border2);border-radius:20px;max-width:480px;width:100%;padding:28px;box-shadow:0 24px 64px rgba(0,0,0,.4)">
      <button onclick="closeAccessibleModal(document.getElementById('proposer-cmd-modal'))" aria-label="Fermer" style="position:absolute;top:12px;right:12px;background:transparent;border:none;color:var(--text3);cursor:pointer;font-size:20px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;border-radius:50%">✕</button>
      <div style="font-size:18px;font-weight:800;color:var(--text);margin-bottom:6px">🛒 Proposer une commande</div>
      <div style="font-size:13px;color:var(--text3);margin-bottom:20px">${pharma.name} · basé sur ${monthName(month)} ${year}</div>
      <div style="margin-bottom:16px">
        <label style="font-size:12px;font-weight:700;color:var(--text2);display:block;margin-bottom:6px">Facteur de croissance</label>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          ${[100,105,110,115,120].map(pct => `
            <button onclick="this.parentElement.querySelectorAll('button').forEach(b=>b.style.background='');this.style.background='var(--green)';this.style.color='#fff';document.getElementById('growth-input').value=${pct}"
              style="padding:6px 14px;border-radius:8px;border:1px solid var(--border2);background:${pct===100?'var(--green)':'transparent'};color:${pct===100?'#fff':'var(--text2)'};cursor:pointer;font-size:12px;font-weight:600">${pct === 100 ? 'Identique' : '+' + (pct-100) + '%'}</button>`).join('')}
        </div>
        <input type="number" id="growth-input" value="100" min="50" max="200" step="1"
          style="margin-top:10px;width:100%;padding:8px 12px;border-radius:8px;border:1px solid var(--border2);background:var(--bg2);font-size:13px;color:var(--text);box-sizing:border-box">
      </div>
      <div style="display:flex;gap:10px;justify-content:flex-end;margin-top:20px">
        <button onclick="closeAccessibleModal(document.getElementById('proposer-cmd-modal'))" style="padding:8px 18px;border-radius:10px;border:1px solid var(--border2);background:transparent;color:var(--text2);cursor:pointer;font-size:13px">Annuler</button>
        <button onclick="confirmerCommande('${pharma.id}',${year},${month})" style="padding:8px 18px;border-radius:10px;border:none;background:var(--green);color:#fff;cursor:pointer;font-size:13px;font-weight:700">Créer la simulation →</button>
      </div>
    </div>`;
  document.body.appendChild(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  makeAccessibleModal(modal);
}

function confirmerCommande(pharmacyId, year, month) {
  const factor = parseFloat(document.getElementById('growth-input')?.value || '100') / 100;
  const _pcm = document.getElementById('proposer-cmd-modal');
  if (_pcm) closeAccessibleModal(_pcm);

  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;

  const sales = getSales({ pharmacyId: pharma.id, year, month });
  const aggMap = {};
  for (const s of sales) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!aggMap[k]) aggMap[k] = { designation: s.artDesignation, artCode: s.artCode, puNet: s.puNet, qte: 0, cat: classifyProduct(s) };
    aggMap[k].qte += s.qte;
    if (s.puNet > 0) aggMap[k].puNet = s.puNet;
  }

  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  state.sim.pharmacyId = pharma.id;
  state.sim.name = `${pharma.name} — ${monthName(month)} ${year}${factor !== 1 ? ' ×'+factor.toFixed(2) : ''}`;
  state.sim.items = Object.values(aggMap)
    .filter(r => r.qte > 0 && r.puNet > 0)
    .map(r => {
      const bench = typeof BENCHMARK !== 'undefined' ? BENCHMARK.find(b => nn(b.designation) === nn(r.designation)) : null;
      const puNet = bench?.prix_ip > 0 ? bench.prix_ip : r.puNet;
      return {
        designation: r.designation,
        code: r.artCode || (bench?.cip13 || ''),
        cat: r.cat,
        froid: bench?.is_froid || false,
        hasAmeli: bench?.has_ameli || false,
        rot: bench?.rot_pharma_jan26 || null,
        puNet,
        puBrut: puNet * 1.05,
        qty: Math.max(1, Math.round(r.qte * factor)),
      };
    })
    .sort((a, b) => (b.qty * b.puNet) - (a.qty * a.puNet));

  showToast(`${state.sim.items.length} produits chargés dans le simulateur`, 'success');
  navigate('simulateur');
}

function simFromWmlMissed(pharmacyId) {
  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;
  const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const nnSim = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
  const wmlE = wmlVis.find(d => nnSim(d.nom) === nnSim(pharma.name));
  if (!wmlE) { showToast('Aucune donnée WML pour cette pharmacie', 'error'); return; }
  const allPhSales = getSales({ pharmacyId: pharma.id });
  const directNames = new Set(allPhSales.map(s => nnSim(s.artDesignation)));
  const missed = (wmlE.pr || []).filter(([nom]) => nom && !directNames.has(nnSim(nom))).slice(0, 10);
  if (!missed.length) { showToast('Aucun produit WML à proposer', 'info'); return; }
  // Reset simulator for this pharmacy
  state.sim = { pharmacyId: pharma.id, name: `WML → ${pharma.name}`, items: [] };
  // Match WML products against OFFILOG catalog
  for (const [nom, ca, , qt] of missed) {
    const nk = nnSim(nom);
    const offiMatch = typeof OFFILOG !== 'undefined'
      ? OFFILOG.find(p => nnSim(p.produit) === nk)
      : null;
    if (offiMatch) {
      state.sim.items.push({
        designation: offiMatch.produit,
        code: offiMatch.cip13 || '',
        cat: offiMatch.role || 'mi',
        froid: false,
        puNet: offiMatch.prix_offilog || offiMatch.prix_live || 0,
        puBrut: offiMatch.prix_offilog || offiMatch.prix_live || 0,
        qty: Math.max(1, Math.round(qt / wmlNMonths()) || 1),
      });
    } else {
      // Add without catalog match — let user fill in price
      state.sim.items.push({
        designation: nom,
        code: '',
        cat: 'mi',
        froid: false,
        puNet: qt > 0 && ca > 0 ? ca / qt : 0,
        puBrut: qt > 0 && ca > 0 ? ca / qt : 0,
        qty: Math.max(1, Math.round(qt / wmlNMonths()) || 1),
      });
    }
  }
  navigate('simulateur');
  setTimeout(() => renderSimulator(), 80);
  showToast(`${missed.length} produits WML ajoutés au simulateur`, 'success');
}

function filterPharmaHistTable(q) {
  const tbody = document.getElementById('pharma-hist-tbody');
  if (!tbody) return;
  const ql = q.toLowerCase().trim();
  tbody.querySelectorAll('tr').forEach(row => {
    const cells = row.querySelectorAll('td');
    if (!cells.length) return;
    const text = cells[1]?.textContent?.toLowerCase() || '';
    row.style.display = (!ql || text.includes(ql)) ? '' : 'none';
  });
}

// ── NOTES DE VISITE ───────────────────────────
function saveVisitNote(pharmacyId) {
  const input = document.getElementById(`visit-note-input-${pharmacyId}`);
  if (!input) return;
  const text = input.value.trim();
  if (!text) return;
  const key = `visit_notes_${pharmacyId}`;
  let notes;
  try { notes = JSON.parse(localStorage.getItem(key) || '[]'); } catch { notes = []; }
  notes.unshift({
    id: Date.now(),
    date: new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' }),
    text,
  });
  localStorage.setItem(key, JSON.stringify(notes.slice(0, 50)));
  showPharmaDetail(pharmacyId);
}
function deleteVisitNote(pharmacyId, noteId) {
  const key = `visit_notes_${pharmacyId}`;
  let notes;
  try { notes = JSON.parse(localStorage.getItem(key) || '[]'); } catch { notes = []; }
  localStorage.setItem(key, JSON.stringify(notes.filter(n => n.id !== noteId)));
  showPharmaDetail(pharmacyId);
}

// ── FICHE VISITE ──────────────────────────────
function showFicheVisite(pharmacyId) {
  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;

  const allPhSales = getSales({ pharmacyId: pharma.id });
  const { year: curY, month: curM } = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = curY  ? getSales({ pharmacyId: pharma.id, year: curY, month: curM  }) : [];
  const salesPrev = prevY ? getSales({ pharmacyId: pharma.id, year: prevY, month: prevM }) : [];
  const caCur  = sumCA(salesCur);
  const caPrev = sumCA(salesPrev);
  const curLabel  = curY  ? `${monthName(curM)} ${curY}` : '—';
  const prevLabel = prevY ? `${monthName(prevM)} ${prevY}` : '—';

  const clientInfo = typeof CLIENTS !== 'undefined'
    ? CLIENTS.find(c => c.nom && c.nom.toUpperCase().trim() === pharma.name.toUpperCase().trim())
    : null;

  // Top 5 produits
  const byProd = {};
  for (const s of salesCur) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!byProd[k]) byProd[k] = { label: s.artDesignation, ca: 0, qte: 0, cat: classifyProduct(s) };
    byProd[k].ca  += s.mntNetHt;
    byProd[k].qte += s.qte;
  }
  const top5 = Object.values(byProd).sort((a,b) => b.ca - a.ca).slice(0, 5);

  // Switch opps (top 3)
  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const switchOpps = [];
  if (typeof BENCHMARK !== 'undefined') {
    for (const [k, prod] of Object.entries(byProd)) {
      const match = BENCHMARK.find(b => nn(b.designation) === k);
      if (match && match.prix_ip > 0 && prod.ca / prod.qte > 0 && match.prix_ip < (prod.ca / prod.qte) * 0.99) {
        switchOpps.push({
          designation: prod.label,
          gainMois: (prod.ca / prod.qte - match.prix_ip) * prod.qte,
        });
      }
    }
    switchOpps.sort((a, b) => b.gainMois - a.gainMois);
  }

  // Add opps (top 3)
  const ourNorms = new Set(Object.keys(byProd));
  const addOpps = typeof BENCHMARK !== 'undefined'
    ? BENCHMARK.filter(b => b.rot_pharma_jan26 > 2 && b.prix_ip > 0 && !ourNorms.has(nn(b.designation)))
        .sort((a, b) => b.rot_pharma_jan26 - a.rot_pharma_jan26).slice(0, 3)
    : [];

  // Alertes prix parapharmacie — produits achetés par cette pharmacie avec concurrent moins cher
  const offiAlertes = (() => {
    if (typeof OFFILOG === 'undefined') return [];
    const nnk = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
    const results = [];
    for (const [k, prod] of Object.entries(byProd)) {
      const op = OFFILOG.find(p => nnk(p.produit) === k);
      if (!op) continue;
      const concMap = [
        op.prix_drakkars  > 0 ? [op.prix_drakkars,  'Drakkars',  '#6366f1'] : null,
        op.prix_cap3000   > 0 ? [op.prix_cap3000,   'Cap3000',   '#ea580c'] : null,
        op.prix_leclerc   > 0 ? [op.prix_leclerc,   'Leclerc',   '#0072e6'] : null,
        op.prix_pharmacie > 0 ? [op.prix_pharmacie, 'Apothical', '#00E5A0'] : null,
        op.prix_maxi      > 0 ? [op.prix_maxi,      'Maxipara',  '#FFB020'] : null,
      ].filter(Boolean);
      if (!concMap.length) continue;
      const sorted = concMap.slice().sort((a, b) => a[0] - b[0]);
      results.push({ label: prod.label, sorted, prixAchat: op.prix_offilog || op.prix_live });
    }
    return results.slice(0, 5);
  })();

  // WML data pour cette pharmacie (si OPSO adherent)
  const wmlVis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
  const wmlEntry = wmlVis.find(d => (d.nom||'').trim().toUpperCase().replace(/\s+/g,' ') === pharma.name.trim().toUpperCase().replace(/\s+/g,' '));
  const MONTHS_SHORT = ['Jan','Fév','Mar','Avr'];

  // Load saved visit notes for this pharmacy
  let savedNotesFiche = [];
  try { savedNotesFiche = JSON.parse(localStorage.getItem(`visit_notes_${pharma.id}`) || '[]'); } catch {}
  savedNotesFiche = savedNotesFiche.slice(0, 5);

  const fmtPv = v => v != null ? v.toFixed(2).replace('.', ',') + ' €' : '—';
  const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });

  const modal = document.createElement('div');
  modal.id = 'fiche-visite-modal';
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.7);display:flex;align-items:center;justify-content:center;z-index:2000;padding:20px';
  modal.innerHTML = `
    <div style="background:#fff;color:#1a1a2e;border-radius:20px;max-width:680px;width:100%;max-height:90vh;overflow-y:auto;box-shadow:0 24px 64px rgba(0,0,0,.3)">
      <!-- Print header -->
      <div style="background:linear-gradient(135deg,#234614,#256614,#2F7D1A);padding:24px 28px;border-radius:20px 20px 0 0;color:#fff">
        <div style="display:flex;align-items:center;justify-content:space-between">
          <div>
            <div style="font-size:11px;font-weight:700;opacity:.6;text-transform:uppercase;letter-spacing:2px;margin-bottom:4px">Fiche de visite</div>
            <div style="font-size:22px;font-weight:900;letter-spacing:-.3px">${pharma.name}</div>
            ${clientInfo?.ville ? `<div style="font-size:12px;opacity:.7;margin-top:2px">${clientInfo.cp} ${clientInfo.ville} ${clientInfo.tel ? '· ' + clientInfo.tel : ''}</div>` : ''}
          </div>
          <div style="text-align:right">
            <div style="font-size:11px;opacity:.6">Intégral Pharma</div>
            <div style="font-size:12px;font-weight:600;margin-top:2px">${today}</div>
          </div>
        </div>
      </div>

      <div style="padding:24px 28px">
        <!-- KPIs -->
        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:12px;margin-bottom:20px">
          <div style="padding:14px 16px;background:#f0f4ff;border-radius:12px;text-align:center">
            <div style="font-size:20px;font-weight:900;color:#256614">${fmt(caCur)}</div>
            <div style="font-size:11px;color:#475569;margin-top:2px">CA ${curLabel}</div>
          </div>
          <div style="padding:14px 16px;background:${caCur >= caPrev ? '#f0fdf4' : '#fff5f5'};border-radius:12px;text-align:center">
            <div style="font-size:20px;font-weight:900;color:${caCur >= caPrev ? '#15803d' : '#dc2626'}">
              ${caPrev > 0 ? `${caCur >= caPrev ? '+' : ''}${((caCur - caPrev)/caPrev*100).toFixed(1)}%` : '—'}
            </div>
            <div style="font-size:11px;color:#475569;margin-top:2px">vs ${prevLabel}</div>
          </div>
          <div style="padding:14px 16px;background:#fefce8;border-radius:12px;text-align:center">
            <div style="font-size:20px;font-weight:900;color:#92400e">${Object.keys(byProd).length}</div>
            <div style="font-size:11px;color:#475569;margin-top:2px">Références</div>
          </div>
        </div>

        <!-- WML Achats IP -->
        ${wmlEntry ? `
        <div style="margin-bottom:20px;padding:14px 16px;background:#f0fdf4;border-radius:12px;border-left:3px solid #2F7D1A">
          <div style="font-size:11px;font-weight:800;color:#256614;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px">📦 Achats Intégral Pharma — ${wmlPeriod()}</div>
          <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:10px">
            <div style="text-align:center;padding:8px;background:#fff;border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:#256614">${fmt(wmlEntry.ca)}</div>
              <div style="font-size:10px;color:#4B5B70">CA total</div>
            </div>
            <div style="text-align:center;padding:8px;background:#fff;border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:#256614">${fmt(wmlEntry.mg)}</div>
              <div style="font-size:10px;color:#4B5B70">Marge brute</div>
            </div>
            <div style="text-align:center;padding:8px;background:#fff;border-radius:8px">
              <div style="font-size:16px;font-weight:900;color:#8A5A00">${wmlEntry.ca > 0 ? (wmlEntry.mg/wmlEntry.ca*100).toFixed(1) : '0'}%</div>
              <div style="font-size:10px;color:#4B5B70">Taux marge</div>
            </div>
          </div>
          <div style="display:flex;gap:6px;margin-bottom:10px">
            ${wmlEntry.ca_m.map((v, i) => `
              <div style="flex:1;text-align:center">
                <div style="font-size:10px;font-weight:700;color:${v>0?'#256614':'#94a3b8'};margin-bottom:3px">${v>0?fmt(v):'—'}</div>
                <div style="height:6px;border-radius:3px;background:${v>0?'#2F7D1A':'#e2e8f0'}"></div>
                <div style="font-size:9px;color:#5B6B7F;margin-top:2px">${MONTHS_SHORT[i]}</div>
              </div>`).join('')}
          </div>
          ${(wmlEntry.pr||[]).length > 0 ? `
          <div style="font-size:10px;font-weight:700;color:#256614;text-transform:uppercase;letter-spacing:.3px;margin-bottom:4px">Top produits achetés</div>
          ${(wmlEntry.pr||[]).slice(0,3).map(([nom,ca,mg,qt],i) => `
            <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #d1fae5">
              <div style="font-size:11px;font-weight:600;color:#1e293b;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${i+1}. ${nom}</div>
              <div style="font-size:11px;font-weight:700;color:#256614;margin-left:8px;flex-shrink:0">${fmt(ca)}</div>
            </div>`).join('')}` : ''}
        </div>` : ''}

        <!-- WML produits non commandés en direct -->
        ${(() => {
          if (!wmlEntry || !allPhSales.length) return '';
          const nnFv = s => (s||'').trim().toUpperCase().replace(/\s+/g,' ');
          const directNames = new Set(allPhSales.map(s => nnFv(s.artDesignation)));
          const missed = (wmlEntry.pr||[]).filter(([nom]) => nom && !directNames.has(nnFv(nom)));
          if (!missed.length) return '';
          const totCA = missed.reduce((s,[,ca])=>s+ca,0);
          return `<div style="margin-bottom:20px;padding:14px 16px;background:#fffbeb;border-radius:12px;border-left:3px solid #d97706">
            <div style="font-size:11px;font-weight:800;color:#92400e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">📦 À proposer — Achats groupement non commandés en direct (${fmt(totCA)})</div>
            ${missed.slice(0,5).map(([nom,ca,,qt]) => `
              <div style="display:flex;justify-content:space-between;align-items:center;padding:4px 0;border-bottom:1px solid #fde68a">
                <div style="font-size:11px;font-weight:600;color:#1e293b;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">→ ${nom}</div>
                <div style="font-size:11px;font-weight:700;color:#8A5A00;margin-left:8px;white-space:nowrap">${fmt(ca)} · ${Math.round(qt)} u</div>
              </div>`).join('')}
            ${missed.length > 5 ? `<div style="font-size:10px;color:#92400e;margin-top:6px">+${missed.length-5} autres produits</div>` : ''}
            <div style="margin-top:10px;text-align:right">
              <button onclick="document.getElementById('fiche-visite-modal').remove();simFromWmlMissed('${pharma.id}')" style="padding:6px 14px;border-radius:8px;border:none;background:#d97706;color:#fff;cursor:pointer;font-size:12px;font-weight:700">🛒 Simuler commande</button>
            </div>
          </div>`;
        })()}

        <!-- Top 5 produits -->
        ${top5.length ? `
        <div style="margin-bottom:20px">
          <div style="font-size:13px;font-weight:800;color:#1a1a2e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;padding-bottom:6px;border-bottom:2px solid #e2e8f0">Top produits — ${curLabel}</div>
          ${top5.map((p, i) => {
            const cat = CATS[p.cat] || CATS.mi;
            const pct = caCur > 0 ? (p.ca / caCur * 100).toFixed(1) : '0';
            return `<div style="display:flex;align-items:center;gap:12px;padding:7px 0;border-bottom:1px solid #f1f5f9">
              <div style="width:20px;font-size:12px;font-weight:800;color:#5B6B7F;text-align:right;flex-shrink:0">${i+1}</div>
              <div style="flex:1;font-size:12px;font-weight:600;color:#1e293b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</div>
              <div style="font-size:11px;color:#4B5B70;flex-shrink:0">${p.qte.toFixed(0)} u</div>
              <div style="font-size:13px;font-weight:700;color:#256614;flex-shrink:0">${fmt(p.ca)}</div>
              <div style="font-size:10px;color:#5B6B7F;flex-shrink:0">${pct}%</div>
              <span style="font-size:10px;padding:1px 6px;border-radius:6px;background:${cat.color}18;color:${cat.color};font-weight:700">${cat.icon}</span>
            </div>`;
          }).join('')}
        </div>` : ''}

        <!-- Opportunités switch -->
        ${switchOpps.length ? `
        <div style="margin-bottom:20px">
          <div style="font-size:13px;font-weight:800;color:#1a1a2e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;padding-bottom:6px;border-bottom:2px solid #e2e8f0">🔄 Switches à proposer</div>
          ${switchOpps.slice(0,3).map(o => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid #f1f5f9">
              <div style="font-size:12px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${o.designation}</div>
              <div style="font-size:12px;font-weight:800;color:#16a34a;white-space:nowrap;margin-left:12px">+${fmt(o.gainMois)}/mois</div>
            </div>`).join('')}
        </div>` : ''}

        <!-- Opportunités ajout -->
        ${addOpps.length ? `
        <div style="margin-bottom:20px">
          <div style="font-size:13px;font-weight:800;color:#1a1a2e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;padding-bottom:6px;border-bottom:2px solid #e2e8f0">➕ Produits à référencer</div>
          ${addOpps.map(b => `
            <div style="display:flex;align-items:center;justify-content:space-between;padding:7px 0;border-bottom:1px solid #f1f5f9">
              <div style="font-size:12px;font-weight:600;flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${b.designation}</div>
              <div style="font-size:11px;color:#4B5B70;white-space:nowrap;margin-left:12px">${b.rot_pharma_jan26.toFixed(1)} boîtes/pharma · ${fmt(b.prix_ip)}</div>
            </div>`).join('')}
        </div>` : ''}

        <!-- Prix parapharmacie concurrents -->
        ${offiAlertes.length ? `
        <div style="margin-bottom:20px">
          <div style="font-size:13px;font-weight:800;color:#1a1a2e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:10px;padding-bottom:6px;border-bottom:2px solid #e2e8f0">Prix parapharmacie concurrents</div>
          <div style="font-size:11px;color:#4B5B70;margin-bottom:8px">Prix de vente constatés — Drakkars · Cap3000 · Leclerc · Apothical · Maxipara</div>
          ${offiAlertes.map(a => `
            <div style="padding:7px 0;border-bottom:1px solid #f1f5f9">
              <div style="font-size:12px;font-weight:600;color:#1e293b;margin-bottom:3px">${a.label}${a.prixAchat ? `<span style="font-size:10px;color:#5B6B7F;font-weight:400;margin-left:6px">achat IP ${fmtPv(a.prixAchat)}</span>` : ''}</div>
              <div style="display:flex;gap:5px;flex-wrap:wrap">
                ${a.sorted.map(([prix, src, col]) => `<span style="font-size:10px;padding:1px 7px;border-radius:6px;background:${col}18;color:${col};font-weight:600">${src} ${fmtPv(prix)}</span>`).join('')}
              </div>
            </div>`).join('')}
        </div>` : ''}

        <!-- Notes -->
        <div style="margin-bottom:8px">
          <div style="font-size:13px;font-weight:800;color:#1a1a2e;text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px;padding-bottom:6px;border-bottom:2px solid #e2e8f0">Notes de visite</div>
          ${savedNotesFiche.length ? `
          <div style="margin-bottom:10px">
            ${savedNotesFiche.map(n => `
              <div style="padding:6px 10px;margin-bottom:4px;background:#f8fafc;border-radius:7px;border-left:3px solid #2F7D1A">
                <div style="font-size:9px;color:#5B6B7F;margin-bottom:2px">${n.date}</div>
                <div style="font-size:11px;color:#1e293b;white-space:pre-wrap">${(n.text||'').replace(/</g,'&lt;')}</div>
              </div>`).join('')}
          </div>` : ''}
          <div style="border:1.5px dashed #cbd5e1;border-radius:8px;min-height:60px;padding:10px;font-size:12px;color:#5B6B7F">Note de cette visite : ___________</div>
        </div>
      </div>

      <!-- Actions -->
      <div style="padding:16px 28px;border-top:1px solid #e2e8f0;display:flex;gap:10px;justify-content:flex-end">
        <button onclick="copyFicheResume('${pharmacyId}')" style="padding:9px 20px;border-radius:10px;border:1.5px solid #059669;background:#ecfdf5;color:#047857;font-size:13px;font-weight:700;cursor:pointer">📋 Copier résumé</button>
        <button onclick="printFicheVisite()" style="padding:9px 20px;border-radius:10px;border:1.5px solid #2F7D1A;background:#e6f7ec;color:#256614;font-size:13px;font-weight:700;cursor:pointer">🖨 Imprimer</button>
        <button onclick="document.getElementById('fiche-visite-modal').remove()" style="padding:9px 20px;border-radius:10px;border:1.5px solid #e2e8f0;background:#f8fafc;color:#475569;font-size:13px;font-weight:700;cursor:pointer">Fermer</button>
      </div>
    </div>`;

  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });
  document.body.appendChild(modal);
  makeAccessibleModal(modal);
}

function printCurrentPage() {
  document.body.classList.add('print-mode');
  if (typeof trackEvent === 'function') trackEvent('page_print', { page: state?.currentPage || 'unknown' });
  setTimeout(() => {
    window.print();
    setTimeout(() => document.body.classList.remove('print-mode'), 500);
  }, 100);
}

function printFicheVisite() {
  trackEvent('fiche_print', {});
  // Injecte des styles print temporaires
  const styleId = 'fiche-visite-print-style';
  let style = document.getElementById(styleId);
  if (!style) {
    style = document.createElement('style');
    style.id = styleId;
    style.textContent = `
      @media print {
        body > *:not(#fiche-visite-modal) { display: none !important; }
        #fiche-visite-modal {
          position: static !important;
          background: white !important;
          padding: 20px !important;
          width: 100% !important;
          max-width: none !important;
          max-height: none !important;
          overflow: visible !important;
          box-shadow: none !important;
        }
        #fiche-visite-modal .modal-close,
        #fiche-visite-modal button { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }
  window.print();
}

function copyFicheResume(pharmacyId) {
  const pharma = state.pharmacies.find(p => String(p.id) === String(pharmacyId));
  if (!pharma) return;
  const allPhSales = getSales({ pharmacyId: pharma.id });
  const { year: curY, month: curM } = getCurrentPeriod(allPhSales.length ? allPhSales : getSales());
  const { year: prevY, month: prevM } = getPrevPeriod(curY, curM);
  const salesCur  = curY  ? getSales({ pharmacyId: pharma.id, year: curY, month: curM  }) : [];
  const salesPrev = prevY ? getSales({ pharmacyId: pharma.id, year: prevY, month: prevM }) : [];
  const caCur  = sumCA(salesCur);
  const caPrev = sumCA(salesPrev);
  const curLabel  = curY  ? monthName(curM) + ' ' + curY  : '—';
  const prevLabel = prevY ? monthName(prevM) + ' ' + prevY : '—';
  const byProd = {};
  for (const s of salesCur) {
    const k = (s.artDesignation || '').trim().toUpperCase();
    if (!k) continue;
    if (!byProd[k]) byProd[k] = { label: s.artDesignation, ca: 0, qte: 0 };
    byProd[k].ca  += s.mntNetHt;
    byProd[k].qte += s.qte;
  }
  const top5 = Object.values(byProd).sort((a, b) => b.ca - a.ca).slice(0, 5);
  const nn = s => (s || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const ourNorms = new Set(Object.keys(byProd));
  const addOpps = typeof BENCHMARK !== 'undefined'
    ? BENCHMARK.filter(b => b.rot_pharma_jan26 > 2 && b.prix_ip > 0 && !ourNorms.has(nn(b.designation)))
        .sort((a, b) => b.rot_pharma_jan26 - a.rot_pharma_jan26).slice(0, 3)
    : [];
  const today = new Date().toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
  const delta = caPrev > 0 ? ((caCur - caPrev) / caPrev * 100).toFixed(0) : null;
  const deltaStr = delta ? (delta >= 0 ? ' (+' + delta + '%)' : ' (' + delta + '%)') : '';
  let lines = [
    '\u{1F4CB} Compte-rendu — ' + pharma.name,
    '\u{1F4C5} ' + today,
    '',
    'CA ' + curLabel + ' : ' + fmt(caCur) + deltaStr,
    caPrev > 0 ? 'CA ' + prevLabel + ' : ' + fmt(caPrev) : null,
  ].filter(l => l !== null);
  if (top5.length) {
    lines.push('');
    lines.push('\u{1F3C6} Top produits :');
    top5.forEach((p, i) => lines.push((i + 1) + '. ' + p.label + ' — ' + fmt(p.ca)));
  }
  if (addOpps.length) {
    lines.push('');
    lines.push('\u{1F4A1} À proposer :');
    addOpps.forEach(b => lines.push('• ' + b.designation + ' (' + b.rot_pharma_jan26.toFixed(1) + ' rot./ph)'));
  }
  const text = lines.join('\n');
  if (navigator.clipboard) {
    navigator.clipboard.writeText(text).then(() => showToast('Résumé copié — prêt à coller', 'success'));
  } else {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
    showToast('Résumé copié', 'success');
  }
}

// ── BOOT ──────────────────────────────────────
// ── GLOBAL SEARCH (Cmd+K) ─ Premium Command Palette ────────────────────
let globalSearchQuery = '';
let _gsSelected = 0;

function _gsClose() {
  const m = document.getElementById('global-search-modal');
  if (!m) return;
  if (typeof closeAccessibleModal === 'function') closeAccessibleModal(m);
  else m.remove();
}

function _gsUpdateSelection() {
  const items = document.querySelectorAll('.gs-item');
  items.forEach((el, i) => {
    if (i === _gsSelected) {
      el.style.background = 'var(--opso-green-pale)';
      el.scrollIntoView({ block: 'nearest' });
    } else {
      el.style.background = '';
    }
  });
}

function showGlobalSearch() {
  const existing = document.getElementById('global-search-modal');
  if (existing) { existing.remove(); return; }

  globalSearchQuery = '';
  _gsSelected = 0;
  const modal = document.createElement('div');
  modal.id = 'global-search-modal';
  modal.className = 'modal-overlay';
  modal.setAttribute('role', 'dialog');
  modal.setAttribute('aria-modal', 'true');
  modal.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:10000;display:flex;align-items:flex-start;justify-content:center;padding:80px 16px 16px';
  modal.innerHTML = `
    <div class="modal-box" style="background:var(--bg);width:100%;max-width:620px;border-radius:16px;box-shadow:0 32px 100px rgba(0,0,0,.5);overflow:hidden;display:flex;flex-direction:column;max-height:80vh">
      <!-- Search input -->
      <div style="display:flex;align-items:center;gap:12px;padding:14px 18px;border-bottom:1px solid var(--border);flex-shrink:0">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" style="color:var(--text3);flex-shrink:0"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/></svg>
        <input id="gs-input" type="text" placeholder="Rechercher pharmacie, produit, action, page…"
          style="flex:1;border:none;background:transparent;outline:none;font-size:16px;color:var(--text);font-family:inherit"
          oninput="gsSearch(this.value)" autocomplete="off" spellcheck="false">
        <kbd style="background:var(--bg3);border:1px solid var(--border2);border-bottom-width:2px;border-radius:5px;padding:2px 6px;font-size:10px;font-weight:700;color:var(--text3);font-family:ui-monospace,monospace">esc</kbd>
      </div>
      <!-- Results -->
      <div id="gs-results" style="overflow-y:auto;flex:1;padding:4px 0 8px"></div>
      <!-- Footer with shortcuts -->
      <div style="padding:8px 16px;background:var(--opso-gray-pale,var(--bg2));border-top:1px solid var(--border);display:flex;align-items:center;justify-content:space-between;font-size:10px;color:var(--text3);flex-shrink:0">
        <span>
          <kbd style="background:var(--bg2);border:1px solid var(--border2);border-radius:4px;padding:1px 5px;margin-right:4px;font-family:ui-monospace,monospace;font-size:10px">↑↓</kbd>naviguer
          <kbd style="background:var(--bg2);border:1px solid var(--border2);border-radius:4px;padding:1px 5px;margin:0 4px 0 8px;font-family:ui-monospace,monospace;font-size:10px">↵</kbd>ouvrir
        </span>
        <span style="font-style:italic;font-weight:600">Essentiels Pharma</span>
      </div>
    </div>`;
  modal.addEventListener('click', e => { if (e.target === modal) _gsClose(); });
  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);

  // Render état initial (récents + suggestions)
  gsSearch('');

  setTimeout(() => {
    const input = document.getElementById('gs-input');
    if (!input) return;
    input.focus();
    // Clavier : ↑↓ Enter
    input.addEventListener('keydown', (e) => {
      const items = document.querySelectorAll('.gs-item');
      if (!items.length) return;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        _gsSelected = Math.min(_gsSelected + 1, items.length - 1);
        _gsUpdateSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        _gsSelected = Math.max(_gsSelected - 1, 0);
        _gsUpdateSelection();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const sel = document.querySelector(`.gs-item[data-idx="${_gsSelected}"]`);
        if (sel) sel.click();
      }
    });
  }, 50);

  if (typeof trackEvent === 'function') trackEvent('global_search_opened', {});
}

// État vide : pages + récents + actions de bienvenue
function _gsRenderEmpty() {
  let html = '';
  let idx = 0;

  // 1. Pages — navigation rapide
  const pages = [
    { id: 'dashboard',    label: 'Cockpit',             icon: '📊', sub: "Vue d'ensemble" },
    { id: 'pharmacies',   label: 'Mes pharmacies',      icon: '🏥', sub: 'Liste et fiches' },
    { id: 'wml',          label: 'CA & Commandes',      icon: '📦', sub: 'Achats groupement' },
    { id: 'produits',     label: 'Analyse produits',    icon: '💊', sub: 'Catégories & tranches de prix' },
    { id: 'offilog',      label: 'Prix Offilog Live',   icon: '🛒', sub: 'Comparatifs concurrents' },
    { id: 'benchmark',    label: 'Benchmark Ameli',     icon: '📈', sub: 'Marché national' },
    { id: 'prioritaires', label: 'Prioritaires',        icon: '⭐', sub: 'Outil prospection' },
  ];
  html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Pages</div>`;
  html += pages.map(p => {
    const i = idx++;
    return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();navigate('${p.id}')"
      style="display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s"
      onmouseover="_gsSelected=${i};_gsUpdateSelection()">
      <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">${p.icon}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.label}</div>
        <div style="font-size:11px;color:var(--text3);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${p.sub}</div>
      </div>
      <span style="font-size:14px;color:var(--text3)">›</span>
    </div>`;
  }).join('');

  // 2. Pharmacies récemment consultées
  if (typeof loadEvents === 'function' && state && state.pharmacies) {
    const events = loadEvents().filter(e => e.type === 'pharma_view').slice(-15).reverse();
    const seen = new Set();
    const recent = [];
    for (const e of events) {
      const phId = e.payload?.pharmacyId;
      if (!phId || seen.has(phId)) continue;
      seen.add(phId);
      const ph = state.pharmacies.find(p => p.id === phId);
      if (ph) recent.push(ph);
      if (recent.length >= 4) break;
    }
    if (recent.length) {
      html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Récemment consultées</div>`;
      html += recent.map(ph => {
        const i = idx++;
        return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();showPharmaDetail('${ph.id}')"
          style="display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s"
          onmouseover="_gsSelected=${i};_gsUpdateSelection()">
          <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;flex-shrink:0">
            <span style="width:10px;height:10px;border-radius:50%;background:${ph.color};display:inline-block"></span>
          </div>
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${titleCase(ph.name)}</div>
            <div style="font-size:11px;color:var(--text3);font-weight:500">Récent</div>
          </div>
          <span style="font-size:14px;color:var(--text3)">›</span>
        </div>`;
      }).join('');
    }
  }

  // 3. Actions rapides (suggestions)
  const quickActions = [
    { label: 'Briefing du jour',          sub: 'Visites planifiées et en retard', icon: '☀', onclick: "showMorningBriefing()" },
    { label: 'Voir prochaines visites',  sub: 'Mes pharmacies à visiter', icon: '📅', onclick: "navigate('pharmacies')" },
    { label: 'Exporter calendrier (.ics)', sub: 'Toutes visites planifiées et enregistrées', icon: '⬇', onclick: "exportVisitsToICS()" },
    { label: 'Préférences',               sub: 'Briefing, données, notifications', icon: '⚙', onclick: "showSettingsModal()" },
    { label: 'Raccourcis clavier',        sub: 'Aide rapide',              icon: '⌨️', onclick: "showKeyboardShortcuts()" },
  ];
  html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Actions rapides</div>`;
  html += quickActions.map(a => {
    const i = idx++;
    return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();${a.onclick}"
      style="display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s"
      onmouseover="_gsSelected=${i};_gsUpdateSelection()">
      <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">${a.icon}</div>
      <div style="flex:1;min-width:0">
        <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${a.label}</div>
        <div style="font-size:11px;color:var(--text3);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${a.sub}</div>
      </div>
      <span style="font-size:14px;color:var(--text3)">›</span>
    </div>`;
  }).join('');

  return html;
}

function gsSearch(q) {
  globalSearchQuery = (q || '').trim();
  const res = document.getElementById('gs-results');
  if (!res) return;

  // État vide : montrer pages + récents + actions
  if (globalSearchQuery.length === 0) {
    res.innerHTML = _gsRenderEmpty();
    _gsSelected = 0;
    _gsUpdateSelection();
    return;
  }

  // Recherche courte (1 char) : on filtre uniquement les pages + actions
  const ql = globalSearchQuery.toLowerCase();
  let _gsIdx = 0;
  const sectionsHtml = [];

  // Section Pages (toujours filtrable)
  const pages = [
    { id: 'dashboard',    label: 'Cockpit',             icon: '📊', sub: "Vue d'ensemble" },
    { id: 'pharmacies',   label: 'Mes pharmacies',      icon: '🏥', sub: 'Liste et fiches' },
    { id: 'wml',          label: 'CA & Commandes',      icon: '📦', sub: 'Achats groupement' },
    { id: 'produits',     label: 'Analyse produits',    icon: '💊', sub: 'Catégories & tranches de prix' },
    { id: 'offilog',      label: 'Prix Offilog Live',   icon: '🛒', sub: 'Comparatifs concurrents' },
    { id: 'benchmark',    label: 'Benchmark Ameli',     icon: '📈', sub: 'Marché national' },
    { id: 'prioritaires', label: 'Prioritaires',        icon: '⭐', sub: 'Outil prospection' },
  ];
  const pagesMatch = pages.filter(p => p.label.toLowerCase().includes(ql) || (p.sub||'').toLowerCase().includes(ql));
  if (pagesMatch.length) {
    let html = `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Pages</div>`;
    html += pagesMatch.map(p => {
      const i = _gsIdx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();navigate('${p.id}')"
        style="display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s"
        onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">${p.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text)">${p.label}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">${p.sub}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
    sectionsHtml.push(html);
  }

  // Section Actions rapides filtrables
  const quickActions = [
    { label: 'Briefing du jour',        sub: 'Visites planifiées et en retard', icon: '☀', onclick: "showMorningBriefing()" },
    { label: 'Générer PDF prospect',    sub: 'Outil de prospection', icon: '🖨️', onclick: "navigate('prioritaires');setTimeout(()=>{const b=document.querySelector('[onclick*=\\\"printPrioritairesPDF\\\"]');if(b)b.scrollIntoView({block:'center'})},150)" },
    { label: 'Voir prochaines visites', sub: 'Mes pharmacies',       icon: '📅', onclick: "navigate('pharmacies')" },
    { label: 'Exporter calendrier (.ics)', sub: 'Toutes visites planifiées et enregistrées', icon: '⬇', onclick: "exportVisitsToICS()" },
    { label: 'Préférences',             sub: 'Briefing, données, notifications', icon: '⚙', onclick: "showSettingsModal()" },
    { label: 'Imprimer la page',        sub: 'Cmd+P équivalent',     icon: '🖨️', onclick: "window.print()" },
    { label: 'Raccourcis clavier',      sub: 'Aide rapide',          icon: '⌨️', onclick: "showKeyboardShortcuts()" },
  ];
  const actionsMatch = quickActions.filter(a => a.label.toLowerCase().includes(ql) || a.sub.toLowerCase().includes(ql));
  if (actionsMatch.length) {
    let html = `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Actions rapides</div>`;
    html += actionsMatch.map(a => {
      const i = _gsIdx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();${a.onclick}"
        style="display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s"
        onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">${a.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text)">${a.label}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">${a.sub}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
    sectionsHtml.push(html);
  }

  // Si query trop courte → on ne fait pas la recherche full (perf)
  if (globalSearchQuery.length < 2) {
    if (sectionsHtml.length) {
      res.innerHTML = sectionsHtml.join('');
    } else {
      res.innerHTML = `<div style="padding:32px;text-align:center;color:var(--text3);font-size:13px">Tapez au moins 2 caractères pour rechercher dans le catalogue…</div>`;
    }
    _gsSelected = 0;
    _gsUpdateSelection();
    return;
  }

  // Préfixer le compteur d'index pour la recherche full
  window._gsStartIdx = _gsIdx;
  // Fallback : on conserve la fonction de recherche full (catalogue, ventes, WML, notes)
  const fullHtml = _gsBuildFullSearch(ql, _gsIdx);
  res.innerHTML = sectionsHtml.join('') + fullHtml;

  _gsSelected = 0;
  _gsUpdateSelection();
}

// Fonction de recherche complète (OFFILOG, BENCHMARK, ventes, WML, etc.)
// Conserve la richesse d'origine, en ré-utilisant la classe .gs-item et le compteur idx
function _gsBuildFullSearch(ql, startIdx) {
  let idx = startIdx;
  globalSearchQuery = ql; // pour highlight()

  // Search OFFILOG
  const offiHits = typeof OFFILOG !== 'undefined'
    ? OFFILOG.filter(p => (p.produit||'').toLowerCase().includes(ql) || (p.marque||'').toLowerCase().includes(ql) || (p.ean||'').includes(ql) || (p.univers||'').toLowerCase().includes(ql)).slice(0, 5)
    : [];

  // Search BENCHMARK
  const benchHits = typeof BENCHMARK !== 'undefined'
    ? BENCHMARK.filter(b => (b.designation||'').toLowerCase().includes(ql) || (b.cip13||'').includes(ql) || (b.categorie||'').toLowerCase().includes(ql)).slice(0, 4)
    : [];

  // Search pharmacies
  const pharmaHits = (state.pharmacies || []).filter(p => p.name.toLowerCase().includes(ql)).slice(0, 4);

  // Search CLIENTS (static data)
  const clientHits = typeof CLIENTS !== 'undefined'
    ? CLIENTS.filter(c => (c.nom||'').toLowerCase().includes(ql) || (c.ville||'').toLowerCase().includes(ql) || (c.cip||'').includes(ql)).slice(0, 3)
    : [];

  // Search sales (current period products)
  const salesHits = (() => {
    const allS = getSales();
    if (!allS.length) return [];
    const { year: curY, month: curM } = getCurrentPeriod(allS);
    const curSales = getSales({ year: curY, month: curM });
    const byProd = {};
    for (const s of curSales) {
      const k = (s.artDesignation||'').trim().toUpperCase();
      if (!k || !k.toLowerCase().includes(ql)) continue;
      if (!byProd[k]) byProd[k] = { label: s.artDesignation, ca: 0, qte: 0, cat: classifyProduct(s) };
      byProd[k].ca  += s.mntNetHt;
      byProd[k].qte += s.qte;
    }
    return Object.values(byProd).sort((a, b) => b.ca - a.ca).slice(0, 3);
  })();

  // Search WML pharmacies and products
  const wmlHits = (() => {
    const vis = typeof getWmlVisible === 'function' ? getWmlVisible() : [];
    const pharmaMatches = vis.filter(d => (d.nom||'').toLowerCase().includes(ql)).slice(0, 3);
    if (pharmaMatches.length) return pharmaMatches;
    // Search in WML products
    const prodMatches = [];
    for (const d of vis) {
      for (const [nom] of (d.pr||[])) {
        if ((nom||'').toLowerCase().includes(ql)) {
          prodMatches.push({ d, prodNom: nom });
          break;
        }
      }
    }
    return prodMatches.slice(0, 3);
  })();

  // Search visit notes
  const noteHits = [];
  for (const ph of (state.pharmacies || [])) {
    const key = `visit_notes_${ph.id}`;
    let notes = [];
    try { notes = JSON.parse(localStorage.getItem(key) || '[]'); } catch {}
    for (const n of notes) {
      if ((n.text||'').toLowerCase().includes(ql)) {
        noteHits.push({ ph, note: n });
        if (noteHits.length >= 3) break;
      }
    }
    if (noteHits.length >= 3) break;
  }

  const total = offiHits.length + benchHits.length + pharmaHits.length + clientHits.length + noteHits.length + salesHits.length + wmlHits.length;
  if (total === 0) {
    // Si pas de résultats catalogue, on retourne juste un message bas
    return `<div style="padding:24px 16px;text-align:center;color:var(--text3);font-size:12px;font-style:italic">Aucun produit ni pharmacie ne correspond à "${globalSearchQuery}"</div>`;
  }

  const highlight = str => {
    const re = new RegExp(`(${globalSearchQuery.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')})`, 'gi');
    return (str||'').replace(re, '<mark style="background:#fef08a;color:#713f12;border-radius:2px;padding:0 1px">$1</mark>');
  };

  // Style commun pour les items issus du catalogue (item premium command palette)
  const itemCss = 'display:flex;align-items:center;gap:12px;padding:10px 16px;cursor:pointer;transition:background-color .1s';

  let html = '';

  if (pharmaHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Pharmacies</div>`;
    html += pharmaHits.map(ph => {
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();showPharmaDetail('${ph.id}')"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;flex-shrink:0">
          <span style="width:10px;height:10px;border-radius:50%;background:${ph.color};display:inline-block"></span>
        </div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(titleCase(ph.name))}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">Pharmacie · données importées</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (salesHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Mes ventes — mois courant</div>`;
    html += salesHits.map(p => {
      const cat = CATS[p.cat] || CATS.mi;
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();prodTableQuery='${(p.label||'').replace(/'/g,"\\'").slice(0,30)}';navigate('produits');setTimeout(()=>renderProduits(),100)"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">${cat.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(p.label)}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">${cat.label} · ${fmt(p.ca)} · ${fmtNum(Math.round(p.qte))} unités</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (offiHits.length) {
    const um = u => univMeta(u || 'Non classé');
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Catalogue Parapharmacie</div>`;
    html += offiHits.map(p => {
      const m = um(p.univers);
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();offiQuery='${p.produit.replace(/'/g,"\\'").replace(/"/g,'&quot;').slice(0,30)}';navigate('offilog');setTimeout(()=>renderOffilog(),100)"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:16px;flex-shrink:0">${m.icon}</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(p.produit)}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(p.marque || '—')} · ${p.univers || '—'}${p.prix_live || p.prix_offilog ? ' · ' + fmtP(p.prix_live || p.prix_offilog) : ''}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (benchHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Benchmark Ameli</div>`;
    html += benchHits.map(b => {
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();benchSearch='${(b.designation||'').replace(/'/g,"\\'").slice(0,30)}';navigate('benchmark');setTimeout(()=>renderBenchmark(),100)"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">💊</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(b.designation)}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">${highlight(b.categorie||'—')}${b.cip13 ? ' · ' + highlight(b.cip13) : ''}${b.ip_ca ? ' · ' + fmt(b.ip_ca) : ''}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (clientHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Clients</div>`;
    html += clientHits.map(c => {
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();navigate('pharmacies')"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">🏪</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(c.nom || '—')}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500">${highlight(c.ville || '—')}${c.cip ? ' · CIP ' + highlight(c.cip) : ''}${c.ca2023 ? ' · ' + fmt(c.ca2023) : ''}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (wmlHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Achats groupement</div>`;
    html += wmlHits.map(item => {
      const d = item.d || item;
      const prodNom = item.prodNom;
      const fmtWmlS = v => new Intl.NumberFormat('fr-FR', {style:'currency',currency:'EUR',maximumFractionDigits:0}).format(v||0);
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();wmlPharma=${d.tc};navigate('wml');setTimeout(()=>renderWml(),80)"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">📦</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(titleCase(d.nom))}</div>
          <div style="font-size:11px;color:var(--text3);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${prodNom ? highlight(prodNom) + ' · ' : ''}${fmtWmlS(d.ca)} CA · TIRCODE ${d.tc}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  if (noteHits.length) {
    html += `<div style="padding:10px 16px 4px;font-size:10px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.08em">Notes de visite</div>`;
    html += noteHits.map(({ ph, note }) => {
      const i = idx++;
      return `<div class="gs-item" data-idx="${i}" onclick="_gsClose();showPharmaDetail('${ph.id}')"
        style="${itemCss}" onmouseover="_gsSelected=${i};_gsUpdateSelection()">
        <div style="width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:15px;flex-shrink:0">📝</div>
        <div style="flex:1;min-width:0">
          <div style="font-size:13px;font-weight:600;color:var(--text);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${titleCase(ph.name)} <span style="font-weight:400;color:var(--text3);font-size:11px">· ${note.date}</span></div>
          <div style="font-size:11px;color:var(--text3);font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${highlight(note.text)}</div>
        </div>
        <span style="font-size:14px;color:var(--text3)">›</span>
      </div>`;
    }).join('');
  }

  return html;
}

function showLoginForm() {
  document.getElementById('login-form').style.display  = '';
  document.getElementById('reset-form').style.display  = 'none';
  document.getElementById('newpass-form').style.display = 'none';
}
function showResetForm() {
  document.getElementById('login-form').style.display  = 'none';
  document.getElementById('reset-form').style.display  = '';
  document.getElementById('newpass-form').style.display = 'none';
  document.getElementById('reset-email').focus();
}
function showNewPassForm() {
  document.getElementById('login-form').style.display  = 'none';
  document.getElementById('reset-form').style.display  = 'none';
  document.getElementById('newpass-form').style.display = '';
  document.getElementById('newpass-input').focus();
}

// Masquer boutons voice si Web Speech API non supportee
document.addEventListener('DOMContentLoaded', () => {
  if (typeof isVoiceSupported === 'function' && !isVoiceSupported()) {
    const style = document.createElement('style');
    style.textContent = '[id^="voice-visit-btn-"], [id^="voice-note-btn-"] { display: none !important; }';
    document.head.appendChild(style);
  }
});

document.addEventListener('DOMContentLoaded', async () => {
  const loginScreen = document.getElementById('login-screen');
  const appEl       = document.getElementById('app');

  // Détection lien recovery Supabase (#type=recovery dans le hash)
  const hashParams = new URLSearchParams(window.location.hash.slice(1));
  if (hashParams.get('type') === 'recovery') {
    const accessToken  = hashParams.get('access_token');
    const refreshToken = hashParams.get('refresh_token');
    if (accessToken) {
      await sb.auth.setSession({ access_token: accessToken, refresh_token: refreshToken || '' });
    }
    showNewPassForm();
    // Nettoyer le hash sans rechargement
    history.replaceState(null, '', window.location.pathname + window.location.search);
  }

  sb.auth.onAuthStateChange((event, session) => {
    if (event === 'SIGNED_OUT') {
      state.user = null;
      appEl.classList.remove('visible');
      loginScreen.style.display = 'flex';
      showLoginForm();
    } else if (event === 'PASSWORD_RECOVERY') {
      loginScreen.style.display = 'flex';
      showNewPassForm();
    }
  });

  // Failsafe : forcer disparition du spinner après 10s quoi qu'il arrive
  setTimeout(() => {
    const loadEl = document.getElementById('app-loading');
    if (loadEl && loadEl.style.display !== 'none') {
      loadEl.style.opacity = '0';
      setTimeout(() => { loadEl.style.display = 'none'; }, 400);
    }
  }, 10000);

  if (await restoreSession()) {
    loginScreen.style.display = 'none';
    appEl.classList.add('visible');
    const loadEl = document.getElementById('app-loading');
    if (loadEl) loadEl.classList.add('hidden');
    await initApp();
  } else {
    // Pas de session : s'assurer que le login est visible
    loginScreen.style.display = 'flex';
  }

  // Global Cmd+K / Ctrl+K search shortcut
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      showGlobalSearch();
    }
  });

  // Raccourci : ? pour afficher l'aide
  document.addEventListener('keydown', (e) => {
    if (e.key !== '?') return;
    // Ne pas declencher si on tape dans un input
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;
    e.preventDefault();
    showKeyboardShortcuts();
  });

  // ── Raccourcis clavier GitHub-style ──────────────────────────
  let _gKeyTimer = null;
  let _gKeyActive = false;

  function _shouldIgnoreKeyboardShortcut(e) {
    // Ne pas declencher dans inputs/textareas
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
    if (e.target?.isContentEditable) return true;
    // Pas de Ctrl/Meta/Alt
    if (e.ctrlKey || e.metaKey || e.altKey) return true;
    // Pas si une modale est ouverte (sauf Esc et celles globales)
    if (document.querySelector('.modal-overlay:not(#shortcuts-modal):not(#briefing-modal)')) return true;
    return false;
  }

  document.addEventListener('keydown', (e) => {
    if (_shouldIgnoreKeyboardShortcut(e)) return;

    // Sequence "g" + lettre
    if (_gKeyActive) {
      e.preventDefault();
      const map = {
        'c': 'dashboard',
        'p': 'pharmacies',
        'w': 'wml',
        'i': 'catalogue',
        'o': 'offilog',
        'r': 'prioritaires',
        'a': 'admin',
      };
      const target = map[e.key.toLowerCase()];
      if (target && typeof navigate === 'function') {
        navigate(target);
        if (typeof showToast === 'function') {
          const labels = { dashboard:'Cockpit', pharmacies:'Pharmacies', wml:'CA & Commandes', catalogue:'Catalogue IP', offilog:'Offilog', prioritaires:'Prioritaires', admin:'Admin' };
          showToast('→ ' + (labels[target] || target), 'info');
        }
      }
      _gKeyActive = false;
      if (_gKeyTimer) { clearTimeout(_gKeyTimer); _gKeyTimer = null; }
      _hideGKeyHint();
      return;
    }

    // Activation "g"
    if (e.key === 'g' && !e.shiftKey) {
      e.preventDefault();
      _gKeyActive = true;
      _showGKeyHint();
      if (_gKeyTimer) clearTimeout(_gKeyTimer);
      _gKeyTimer = setTimeout(() => {
        _gKeyActive = false;
        _hideGKeyHint();
      }, 1500);
      return;
    }

    // Raccourcis simples
    if (e.key === 'n' && !e.shiftKey) {
      e.preventDefault();
      if (typeof _fabAction === 'function') _fabAction('note');
      else if (typeof showToast === 'function') showToast('Action note non disponible', 'error');
    } else if (e.key === 'v' && !e.shiftKey) {
      e.preventDefault();
      if (typeof _fabAction === 'function') _fabAction('visit');
    } else if (e.key === '/' && !e.shiftKey) {
      e.preventDefault();
      if (typeof showGlobalSearch === 'function') showGlobalSearch();
    } else if (e.key === 'b' && !e.shiftKey) {
      e.preventDefault();
      if (typeof showMorningBriefing === 'function') showMorningBriefing();
    }
  });

  function _showGKeyHint() {
    let hint = document.getElementById('g-key-hint');
    if (hint) return;
    hint = document.createElement('div');
    hint.id = 'g-key-hint';
    hint.setAttribute('role', 'status');
    hint.setAttribute('aria-live', 'polite');
    hint.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:var(--opso-text);color:#fff;padding:10px 18px;border-radius:12px;box-shadow:0 8px 24px rgba(0,0,0,0.20);font-size:12px;font-weight:700;z-index:10000;display:flex;align-items:center;gap:10px;animation:fadeUp 0.18s ease both';
    hint.innerHTML = `
      <span style="font-family:ui-monospace,monospace;background:rgba(255,255,255,0.15);padding:2px 8px;border-radius:5px">g + ?</span>
      <span style="display:flex;gap:6px;flex-wrap:wrap;font-size:11px;font-weight:600">
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">c</kbd> Cockpit</span>
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">p</kbd> Pharma</span>
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">w</kbd> CA</span>
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">i</kbd> Cat</span>
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">o</kbd> Offilog</span>
        <span><kbd style="background:rgba(255,255,255,0.15);padding:1px 5px;border-radius:3px;font-family:ui-monospace,monospace">r</kbd> Prio</span>
      </span>
    `;
    document.body.appendChild(hint);
  }

  function _hideGKeyHint() {
    const hint = document.getElementById('g-key-hint');
    if (hint) hint.remove();
  }

  // ── Accessibilité clavier : délégué global ──────────────────
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const target = e.target;
    if (!target || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.tagName === 'BUTTON' || target.tagName === 'A') return;
    if (target.hasAttribute('onclick') || target.dataset.action) {
      e.preventDefault();
      target.click();
    }
  });

  document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email    = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    const err      = document.getElementById('login-error');
    const btn      = e.target.querySelector('button[type=submit]');

    btn.disabled    = true;
    btn.textContent = 'Connexion…';

    // le champ ne garde pas le mot de passe en clair dans la page (lisible
    // sinon toute la session par les outils de développement ou une extension)
    document.getElementById('login-password').value = '';
    if (await tryLogin(email, password)) {
      trackEvent('login', {});
      // Apres login reussi, message du jour une fois par jour
      const lastDayKey = 'opso_last_welcome';
      const today = new Date().toISOString().slice(0,10);
      if (localStorage.getItem(lastDayKey) !== today) {
        setTimeout(() => {
          const summary = getMorningSummary();
          const userPrefs = (typeof loadPrefs === 'function') ? loadPrefs() : {};
          const briefingDisabled = userPrefs.briefingEnabled === false;
          // Si briefing désactivé : juste un toast leger
          // Si actions importantes : afficher la modale briefing
          if (!briefingDisabled && (summary.today.length > 0 || summary.late.length >= 2)) {
            showMorningBriefing();
          } else {
            // Sinon juste un toast léger
            if (typeof showToast === 'function') {
              const msgs = [
                'Bienvenue chez Essentiels Pharma 👋',
                'Bonne journée à l\'équipe 🌿',
                'Tableau de bord prêt 📊',
                'Bon travail à tous 💪',
              ];
              showToast(msgs[Math.floor(Math.random() * msgs.length)], 'success');
            }
          }
          localStorage.setItem(lastDayKey, today);
        }, 800);
      }
      err.classList.remove('show');
      loginScreen.style.display = 'none';
      appEl.classList.add('visible');
      const loadEl = document.getElementById('app-loading');
      if (loadEl) loadEl.classList.add('hidden');
      await initApp();
    } else {
      err.textContent = 'Email ou mot de passe incorrect';
      err.classList.add('show');
      btn.disabled    = false;
      btn.textContent = 'Se connecter →';
    }
  });

  document.getElementById('reset-form').addEventListener('submit', async e => {
    e.preventDefault();
    const email = document.getElementById('reset-email').value.trim();
    const msg   = document.getElementById('reset-msg');
    const btn   = e.target.querySelector('button[type=submit]');

    btn.disabled    = true;
    btn.textContent = 'Envoi…';

    const { error } = await sb.auth.resetPasswordForEmail(email, {
      redirectTo: 'https://willmorel49-coder.github.io/jarvis-app/opso/'
    });

    if (error) {
      msg.textContent  = 'Erreur : ' + error.message;
      msg.style.color  = 'var(--rose)';
    } else {
      msg.textContent  = 'Email envoyé ! Vérifiez votre boîte mail.';
      msg.style.color  = 'var(--green)';
    }
    msg.style.display = 'block';
    btn.disabled      = false;
    btn.textContent   = 'Envoyer le lien →';
  });

  document.getElementById('newpass-form').addEventListener('submit', async e => {
    e.preventDefault();
    const newPassword = document.getElementById('newpass-input').value;
    const errEl       = document.getElementById('newpass-error');
    const btn         = e.target.querySelector('button[type=submit]');

    if (newPassword.length < 6) {
      errEl.textContent  = 'Le mot de passe doit faire au moins 6 caractères.';
      errEl.style.display = 'block';
      return;
    }

    btn.disabled    = true;
    btn.textContent = 'Enregistrement…';

    const { error } = await sb.auth.updateUser({ password: newPassword });

    if (error) {
      errEl.textContent   = 'Erreur : ' + error.message;
      errEl.style.display = 'block';
      btn.disabled        = false;
      btn.textContent     = 'Enregistrer →';
    } else {
      await sb.auth.signOut();
      showLoginForm();
      document.getElementById('login-error').textContent  = 'Mot de passe mis à jour — connectez-vous.';
      document.getElementById('login-error').style.color  = 'var(--green)';
      document.getElementById('login-error').classList.add('show');
    }
  });
});

// ── PWA Install Prompt ──────────────────────────────────────
let _pwaInstallEvent = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _pwaInstallEvent = e;
  // Ajouter un bouton install discret dans la topbar
  const topbarActions = document.querySelector('.topbar-actions');
  if (topbarActions && !document.getElementById('pwa-install-btn')) {
    const btn = document.createElement('button');
    btn.id = 'pwa-install-btn';
    btn.innerHTML = '📲 Installer';
    btn.title = 'Installer Essentiels Pharma sur votre appareil';
    btn.style.cssText = 'padding:6px 12px;border-radius:8px;border:1.5px solid var(--opso-green);background:var(--opso-green-pale);color:var(--opso-green-dark);font-size:12px;font-weight:700;cursor:pointer';
    btn.onclick = async () => {
      if (!_pwaInstallEvent) return;
      _pwaInstallEvent.prompt();
      const { outcome } = await _pwaInstallEvent.userChoice;
      if (outcome === 'accepted') btn.remove();
      _pwaInstallEvent = null;
    };
    topbarActions.appendChild(btn);
  }
});
window.addEventListener('appinstalled', () => {
  const btn = document.getElementById('pwa-install-btn');
  if (btn) btn.remove();
  if (typeof showToast === 'function') showToast('Essentiels Pharma installé !', 'success');
});

// ── PWA : detection online/offline ───────────────────────────
function _ensureOfflineBanner() {
  let banner = document.getElementById('offline-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'offline-banner';
    banner.className = 'offline-banner';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    banner.innerHTML = '<span class="offline-banner-icon">📡</span> Hors ligne — certaines données peuvent être obsolètes';
    document.body.appendChild(banner);
  }
  return banner;
}

window.addEventListener('online', () => {
  const b = document.getElementById('offline-banner');
  if (b) b.classList.remove('visible');
  if (typeof showToast === 'function') showToast('Connexion rétablie', 'success');
});

window.addEventListener('offline', () => {
  _ensureOfflineBanner().classList.add('visible');
});

// Au chargement initial : verifier si offline
if (!navigator.onLine) {
  setTimeout(() => _ensureOfflineBanner().classList.add('visible'), 100);
}

// ── PWA : notification de mise à jour du SW ──────────────────
function showUpdateBanner() {
  if (document.getElementById('update-banner')) return;
  const banner = document.createElement('div');
  banner.id = 'update-banner';
  banner.className = 'update-banner';
  banner.setAttribute('role', 'status');
  banner.innerHTML = `
    <span>✨ Nouvelle version disponible</span>
    <button onclick="applyUpdate()">Recharger</button>
    <button onclick="this.parentNode.classList.remove('visible')" aria-label="Ignorer" style="background:transparent;font-size:18px;padding:4px 8px">✕</button>
  `;
  document.body.appendChild(banner);
  setTimeout(() => banner.classList.add('visible'), 50);
}

async function applyUpdate() {
  if (!('serviceWorker' in navigator)) { location.reload(); return; }
  const reg = await navigator.serviceWorker.getRegistration();
  if (reg && reg.waiting) {
    reg.waiting.postMessage({ type: 'SKIP_WAITING' });
  } else {
    location.reload();
  }
}

// ── Topbar scroll feedback ──────────────────────────────────
(() => {
  const topbar = document.querySelector('.topbar');
  const scrollArea = document.querySelector('.main') || document.body;
  if (!topbar || !scrollArea) return;

  let ticking = false;
  const onScroll = () => {
    if (ticking) return;
    ticking = true;
    requestAnimationFrame(() => {
      const isScrolled = (scrollArea === document.body ? window.scrollY : scrollArea.scrollTop) > 8;
      topbar.classList.toggle('scrolled', isScrolled);
      ticking = false;
    });
  };

  scrollArea.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('scroll', onScroll, { passive: true });
})();

// ── FAB Quick Action ────────────────────────────────────────
function _ensureFAB() {
  if (document.getElementById('fab-quick')) return;

  // Backdrop
  const backdrop = document.createElement('div');
  backdrop.id = 'fab-backdrop';
  backdrop.className = 'fab-backdrop';
  backdrop.onclick = () => _closeFAB();
  document.body.appendChild(backdrop);

  // Menu
  const menu = document.createElement('div');
  menu.id = 'fab-menu';
  menu.className = 'fab-menu';
  menu.setAttribute('role', 'menu');
  menu.setAttribute('aria-hidden', 'true');
  menu.innerHTML = `
    <button class="fab-menu-item" role="menuitem" onclick="_fabAction('visit')">
      <span class="fab-menu-label">Enregistrer une visite</span>
      <span class="fab-menu-item-icon">🗓</span>
    </button>
    <button class="fab-menu-item" role="menuitem" onclick="_fabAction('note')">
      <span class="fab-menu-label">Ajouter une note</span>
      <span class="fab-menu-item-icon">📝</span>
    </button>
    <button class="fab-menu-item" role="menuitem" onclick="_fabAction('search')">
      <span class="fab-menu-label">Recherche rapide</span>
      <span class="fab-menu-item-icon">🔍</span>
    </button>
    <button class="fab-menu-item" role="menuitem" onclick="_fabAction('calendar')">
      <span class="fab-menu-label">Voir le calendrier</span>
      <span class="fab-menu-item-icon">📅</span>
    </button>
  `;
  document.body.appendChild(menu);

  // FAB bouton
  const fab = document.createElement('button');
  fab.id = 'fab-quick';
  fab.className = 'fab-quick';
  fab.setAttribute('aria-label', 'Actions rapides');
  fab.setAttribute('aria-expanded', 'false');
  fab.innerHTML = '+';
  fab.onclick = () => _toggleFAB();
  document.body.appendChild(fab);
}

function _toggleFAB() {
  const fab = document.getElementById('fab-quick');
  const menu = document.getElementById('fab-menu');
  const backdrop = document.getElementById('fab-backdrop');
  if (!fab || !menu || !backdrop) return;
  const isOpen = fab.classList.toggle('open');
  menu.classList.toggle('open', isOpen);
  backdrop.classList.toggle('open', isOpen);
  fab.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  menu.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
}

function _closeFAB() {
  const fab = document.getElementById('fab-quick');
  const menu = document.getElementById('fab-menu');
  const backdrop = document.getElementById('fab-backdrop');
  if (fab) fab.classList.remove('open');
  if (menu) menu.classList.remove('open');
  if (backdrop) backdrop.classList.remove('open');
  if (fab) fab.setAttribute('aria-expanded', 'false');
  if (menu) menu.setAttribute('aria-hidden', 'true');
}

function _fabAction(action) {
  _closeFAB();
  setTimeout(() => {
    if (action === 'search') {
      if (typeof showGlobalSearch === 'function') showGlobalSearch();
    } else if (action === 'calendar') {
      if (typeof showCalendarModal === 'function') showCalendarModal();
    } else if (action === 'visit' || action === 'note') {
      // Ouvrir un picker simple de pharmacie
      _showPharmaPicker(action);
    }
  }, 200);
}

function _showPharmaPicker(action) {
  if (!state?.pharmacies?.length) {
    if (typeof showToast === 'function') showToast('Aucune pharmacie disponible', 'error');
    return;
  }

  const modal = document.createElement('div');
  modal.id = 'fab-picker-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:480px">
      <div class="modal-header">
        <div>
          <div class="modal-title">${action === 'visit' ? '🗓 Enregistrer une visite' : '📝 Ajouter une note'}</div>
          <div class="modal-subtitle">Choisis la pharmacie concernée</div>
        </div>
        <button class="modal-close" onclick="closeAccessibleModal(document.getElementById('fab-picker-modal'))" aria-label="Fermer">✕</button>
      </div>
      <div style="padding:14px 20px;border-bottom:1px solid var(--border)">
        <input id="fab-picker-search" type="text" placeholder="Filtrer..."
          oninput="_fabFilterPharma()"
          autocomplete="off"
          style="width:100%;padding:10px 14px;border-radius:10px;border:1.5px solid var(--border2);background:var(--bg2);font-size:14px;outline:none">
      </div>
      <div id="fab-picker-list" style="max-height:50vh;overflow-y:auto">
        ${state.pharmacies.map(ph => `
          <div data-name="${(ph.name||'').toLowerCase()}"
            onclick="_fabPickPharma('${ph.id}','${action}')"
            class="fab-picker-row"
            style="display:flex;align-items:center;gap:10px;padding:12px 20px;border-bottom:1px solid var(--border);cursor:pointer;transition:background .15s">
            <span style="width:10px;height:10px;border-radius:50%;background:${ph.color};flex-shrink:0"></span>
            <span style="flex:1;font-size:13px;font-weight:600">${titleCase(ph.name)}</span>
            <span style="font-size:14px;color:var(--text3)">›</span>
          </div>
        `).join('')}
      </div>
    </div>
  `;
  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });

  // Hover effect via inline (CSS class .fab-picker-row hover)
  setTimeout(() => {
    document.querySelectorAll('.fab-picker-row').forEach(el => {
      el.addEventListener('mouseenter', () => el.style.background = 'var(--opso-green-pale2)');
      el.addEventListener('mouseleave', () => el.style.background = '');
    });
  }, 50);
}

function _fabFilterPharma() {
  const q = (document.getElementById('fab-picker-search')?.value || '').toLowerCase().trim();
  document.querySelectorAll('.fab-picker-row').forEach(row => {
    const name = row.dataset.name || '';
    row.style.display = (!q || name.includes(q)) ? '' : 'none';
  });
}

function _fabPickPharma(pharmacyId, action) {
  closeAccessibleModal(document.getElementById('fab-picker-modal'));
  setTimeout(() => {
    if (typeof showPharmaDetail === 'function') showPharmaDetail(pharmacyId);
    setTimeout(() => {
      // Focus sur la section concernee
      const targetId = action === 'visit' ? 'sec-visits' : 'sec-notes';
      const target = document.getElementById(targetId);
      if (target) {
        target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        // Focus l'input correspondant
        setTimeout(() => {
          const focusId = action === 'visit' ? ('visit-note-' + pharmacyId) : ('pharma-note-' + pharmacyId);
          const el = document.getElementById(focusId);
          if (el) el.focus();
        }, 400);
      }
    }, 200);
  }, 250);
}

// ── Settings / Préférences (modale) ─────────────────────────
function showSettingsModal() {
  if (document.getElementById('settings-modal')) return;

  const prefs = loadPrefs();
  const briefingEnabled = prefs.briefingEnabled !== false; // default true
  const { stats, totalSize } = _getStorageStats();
  const sortedKeys = Object.keys(stats).sort((a,b) => stats[b] - stats[a]).slice(0, 10);

  // Compter dismissed callouts
  const dismissed = Object.keys(localStorage).filter(k => k.endsWith('_dismissed')).length;

  // Données utilisateur
  const visitLog = (() => { try { return JSON.parse(localStorage.getItem('opso_visit_log') || '{}'); } catch { return {}; } })();
  const nVisits = Object.values(visitLog).reduce((s, arr) => s + (arr?.length || 0), 0);
  const notes = (() => { try { return JSON.parse(localStorage.getItem('opso_pharma_notes') || '{}'); } catch { return {}; } })();
  const nNotes = Object.keys(notes).length;
  const prospects = (() => { try { return JSON.parse(localStorage.getItem('opso_prospect_status') || '{}'); } catch { return {}; } })();
  const nProspects = Object.keys(prospects).length;
  const events = (() => { try { return JSON.parse(localStorage.getItem('opso_events_log') || '[]'); } catch { return []; } })();

  const modal = document.createElement('div');
  modal.id = 'settings-modal';
  modal.className = 'modal-overlay';
  modal.innerHTML = `
    <div class="modal-box" style="max-width:600px">
      <div class="modal-header">
        <div>
          <div class="modal-title">⚙ Préférences</div>
          <div class="modal-subtitle">Personnalisez votre expérience Essentiels Pharma</div>
        </div>
        <button class="modal-close" onclick="closeAccessibleModal(document.getElementById('settings-modal'))" aria-label="Fermer">✕</button>
      </div>

      <!-- Section Comportement -->
      <div style="padding:18px 24px;border-bottom:1px solid var(--border)">
        <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:14px">Comportement</div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0">
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:700;color:var(--text)">Briefing matinal</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">Modale au premier login du jour avec visites planifiées</div>
          </div>
          <label style="display:inline-flex;align-items:center;cursor:pointer">
            <input type="checkbox" id="pref-briefing" ${briefingEnabled ? 'checked' : ''}
              onchange="setPref('briefingEnabled', this.checked);showToast(this.checked ? 'Briefing matinal activé' : 'Briefing matinal désactivé', 'success')"
              style="width:36px;height:20px;cursor:pointer;accent-color:var(--opso-green)">
          </label>
        </div>

        ${dismissed > 0 ? `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0;border-top:1px solid var(--border);margin-top:8px;padding-top:14px">
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:700;color:var(--text)">Bannières d'aide</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">${dismissed} bannière${dismissed>1?'s':''} masquée${dismissed>1?'s':''} (callouts d'introduction)</div>
          </div>
          <button onclick="_resetDismissedBanners()" class="pill pill-clickable" style="font-size:11px">Réafficher</button>
        </div>
        ` : ''}
      </div>

      <!-- Section Données -->
      <div style="padding:18px 24px;border-bottom:1px solid var(--border)">
        <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:14px">Vos données</div>

        <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-bottom:14px">
          <div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Visites</div>
            <div class="stat-box-value" style="font-size:18px">${nVisits}</div>
          </div>
          <div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Notes</div>
            <div class="stat-box-value" style="font-size:18px">${nNotes}</div>
          </div>
          <div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Prospects</div>
            <div class="stat-box-value" style="font-size:18px">${nProspects}</div>
          </div>
          <div class="stat-box" style="padding:10px 12px">
            <div class="stat-box-label" style="font-size:9px">Activité</div>
            <div class="stat-box-value" style="font-size:18px">${events.length}</div>
          </div>
        </div>

        <div style="font-size:11px;color:var(--text3);margin-bottom:8px">
          Espace utilisé : <strong>${_formatBytes(totalSize)}</strong> (localStorage navigateur)
        </div>
      </div>

      <!-- Section Notifications navigateur -->
      <div style="padding:18px 24px;border-bottom:1px solid var(--border)">
        <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:14px">Notifications</div>

        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:8px 0">
          <div style="flex:1;min-width:0">
            <div style="font-size:13px;font-weight:700;color:var(--text)">Notifications navigateur</div>
            <div style="font-size:11px;color:var(--text3);margin-top:2px">État actuel : <strong id="notif-status">${(typeof Notification !== 'undefined' ? Notification.permission : 'non supporté')}</strong></div>
          </div>
          <button onclick="_requestNotifPermission()" class="pill pill-clickable" style="font-size:11px">Autoriser</button>
        </div>
      </div>

      <!-- Section Avancé -->
      <div style="padding:18px 24px;border-bottom:1px solid var(--border)">
        <div style="font-size:10px;font-weight:800;color:var(--text3);text-transform:uppercase;letter-spacing:.08em;margin-bottom:14px">Avancé</div>

        <div style="display:flex;flex-direction:column;gap:8px">
          <button onclick="_exportAllData()" class="pill pill-clickable" style="font-size:12px;justify-content:flex-start;padding:8px 14px">
            ⬇ Exporter toutes mes données (JSON)
          </button>
          <button onclick="_clearLocalDataConfirm()" class="pill pill-clickable" style="font-size:12px;justify-content:flex-start;padding:8px 14px;color:var(--opso-danger);border-color:rgba(183,56,56,.3)">
            🗑 Effacer toutes les données locales
          </button>
        </div>
      </div>

      <!-- Footer -->
      <div style="padding:14px 24px;background:var(--opso-gray-pale);display:flex;justify-content:space-between;align-items:center;font-size:11px;color:var(--text3)">
        <span style="font-style:italic">Essentiels Pharma · ${new Date().getFullYear()}</span>
        <button onclick="closeAccessibleModal(document.getElementById('settings-modal'))" class="btn-opso" style="padding:7px 18px;font-size:12px">Fermer</button>
      </div>
    </div>
  `;

  document.body.appendChild(modal);
  if (typeof makeAccessibleModal === 'function') makeAccessibleModal(modal);
  modal.addEventListener('click', e => { if (e.target === modal) closeAccessibleModal(modal); });

  if (typeof trackEvent === 'function') trackEvent('settings_opened', {});
}

function _resetDismissedBanners() {
  const keys = Object.keys(localStorage).filter(k => k.endsWith('_dismissed'));
  keys.forEach(k => localStorage.removeItem(k));
  if (typeof showToast === 'function') showToast(keys.length + ' bannière(s) réaffichée(s)', 'success');
  // Refresh modale
  closeAccessibleModal(document.getElementById('settings-modal'));
  setTimeout(() => showSettingsModal(), 300);
}

async function _requestNotifPermission() {
  if (typeof Notification === 'undefined') {
    if (typeof showToast === 'function') showToast('Notifications non supportées sur ce navigateur', 'error');
    return;
  }
  try {
    const result = await Notification.requestPermission();
    if (result === 'granted') {
      new Notification('Essentiels Pharma', {
        body: 'Notifications activées ✓',
        icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><rect x="12" y="3" width="8" height="26" rx="3" fill="%2357AE31"/><rect x="3" y="12" width="26" height="8" rx="3" fill="%2357AE31"/></svg>'
      });
      if (typeof showToast === 'function') showToast('Notifications autorisées', 'success');
    } else {
      if (typeof showToast === 'function') showToast('Notifications refusées', 'info');
    }
    const statusEl = document.getElementById('notif-status');
    if (statusEl) statusEl.textContent = result;
  } catch (e) {
    if (typeof showToast === 'function') showToast('Erreur permission notifications', 'error');
  }
}

function _exportAllData() {
  const data = {};
  for (const key of Object.keys(localStorage)) {
    if (!key.startsWith('opso_') && !key.startsWith('ip_')) continue;
    try { data[key] = JSON.parse(localStorage.getItem(key)); }
    catch { data[key] = localStorage.getItem(key); }
  }
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'opso-data-' + new Date().toISOString().slice(0,10) + '.json';
  a.click();
  URL.revokeObjectURL(url);
  if (typeof showToast === 'function') showToast('Données exportées (JSON)', 'success');
}

function _clearLocalDataConfirm() {
  if (!confirm('Effacer toutes les données locales (visites, notes, prospects, activité, préférences) ?\n\nCette action est irréversible. Pense à exporter d\'abord !')) return;
  if (!confirm('Confirmer une seconde fois : tout sera supprimé.')) return;
  const keys = Object.keys(localStorage).filter(k => k.startsWith('opso_'));
  keys.forEach(k => localStorage.removeItem(k));
  if (typeof showToast === 'function') showToast(keys.length + ' clés effacées', 'success');
  setTimeout(() => location.reload(), 1200);
}

// Init au load
document.addEventListener('DOMContentLoaded', () => {
  // Attendre que l'app soit visible
  setTimeout(() => {
    if (document.getElementById('app')?.classList.contains('visible')) {
      _ensureFAB();
    }
    // Reessayer apres login
    const obs = new MutationObserver(() => {
      if (document.getElementById('app')?.classList.contains('visible') && !document.getElementById('fab-quick')) {
        _ensureFAB();
      }
    });
    obs.observe(document.getElementById('app') || document.body, { attributes: true, attributeFilter: ['class'] });
  }, 500);
});

// ══════════ PAGE GROUPEMENT — Fiche Essentiels Pharma + carte (data réelle) ══════════
let _essMap = null;
function renderGroupement() {
  const el = document.getElementById('groupement-content');
  if (!el) return;
  const G = window.ESSENTIELS_GRP || {};
  const O = Array.isArray(window.ESSENTIELS_OFFICINES) ? window.ESSENTIELS_OFFICINES : [];
  const geo = O.filter(o => o.lat && o.lng);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const grn = 'var(--opso-green)', grnT = 'var(--opso-green-text)';

  const stat = (v, l) => `<div class="card" style="padding:16px 18px;text-align:center">
      <div style="font-family:'Comfortaa',sans-serif;font-size:26px;font-weight:600;color:${grnT}">${v}</div>
      <div style="font-size:11px;color:var(--text2);margin-top:2px;text-transform:uppercase;letter-spacing:.04em">${l}</div>
    </div>`;

  const dirs = (G.dirigeants || []).map(d => `<div style="display:flex;align-items:center;gap:12px;padding:10px 0;border-bottom:1px solid var(--border)">
      <div style="width:38px;height:38px;border-radius:50%;background:var(--opso-green-pale);color:${grnT};display:flex;align-items:center;justify-content:center;font-weight:700;font-family:'Comfortaa',sans-serif;flex-shrink:0">${esc((d.nom||'?').split(' ').map(x=>x[0]).slice(0,2).join(''))}</div>
      <div><div style="font-weight:700;color:var(--text)">${esc(d.nom)}</div><div style="font-size:12px;color:var(--text2)">${esc(d.fn)}</div></div>
    </div>`).join('');

  const actes = (G.activites || []).map(a => `<div class="card" style="padding:16px 18px">
      <div style="font-family:'Comfortaa',sans-serif;font-weight:600;color:var(--text);margin-bottom:4px">${esc(a.t)}</div>
      <div style="font-size:13px;color:var(--text2);line-height:1.4">${esc(a.d)}</div>
    </div>`).join('');

  // officines groupées par département
  const byDep = {};
  O.forEach(o => { const d = (o.cp || '00').slice(0,2); (byDep[d] = byDep[d] || []).push(o); });
  const depName = { '19':'Corrèze','27':'Eure','33':'Gironde','44':'Loire-Atlantique','49':'Maine-et-Loire','53':'Mayenne','72':'Sarthe','75':'Paris','79':'Deux-Sèvres','86':'Vienne','92':'Hauts-de-Seine','94':'Val-de-Marne' };
  const offList = Object.keys(byDep).sort().map(dep => `
      <div style="margin-bottom:14px">
        <div style="font-size:11px;font-weight:800;color:${grnT};text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">${esc(depName[dep] || dep)} · ${byDep[dep].length}</div>
        ${byDep[dep].map(o => `<div style="display:flex;justify-content:space-between;gap:10px;padding:8px 0;border-bottom:1px solid var(--border)">
            <div style="min-width:0">
              <div style="font-weight:600;color:var(--text);font-size:14px">${esc(o.nom)}
                ${o.client ? `<span style="font-size:10px;font-weight:700;padding:1px 7px;border-radius:100px;background:var(--opso-green-pale);color:${grnT};margin-left:6px;white-space:nowrap">✓ Client Intégral</span>` : ''}</div>
              <div style="font-size:12px;color:var(--text2)">${esc(o.adresse)} · ${esc(o.cp)} ${esc(o.ville)}</div></div>
            <div style="text-align:right;flex-shrink:0">
              ${o.ca ? `<div style="font-size:14px;color:${grnT};font-weight:800;font-family:'Comfortaa',sans-serif">${(o.ca/1000).toFixed(0)}k€</div><div style="font-size:10px;color:var(--text3)">CA Intégral</div>` : `<div style="font-size:12px;color:var(--text3)">${esc(o.ville)}</div>`}</div>
          </div>`).join('')}
      </div>`).join('');

  el.innerHTML = `
    <div style="max-width:1100px;margin:0 auto">
      <!-- Hero fiche -->
      <div class="card" style="padding:24px 26px;margin-bottom:16px;background:linear-gradient(160deg,var(--opso-green-pale),var(--bg2))">
        <div style="display:flex;align-items:center;gap:14px;flex-wrap:wrap">
          <div style="font-family:'Comfortaa',sans-serif;font-size:26px;font-weight:600;color:var(--text)">Essentiels Pharma</div>
          <span style="font-size:11px;font-weight:700;padding:3px 10px;border-radius:100px;background:var(--opso-green-pale);color:${grnT};text-transform:uppercase;letter-spacing:.05em">Groupement de pharmacies</span>
        </div>
        <div style="margin-top:6px;color:var(--text2)">${esc(G.ancien || '')}</div>
        <div style="margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap">
          <span style="font-size:13px;font-weight:700;padding:5px 14px;border-radius:100px;background:${grn};color:#fff;font-family:'Comfortaa',sans-serif">Le réflexe santé</span>
          <a href="https://${esc(G.site)}" target="_blank" rel="noopener" style="color:${grnT};font-weight:600;font-size:13px">${esc(G.site)} ↗</a>
        </div>
      </div>

      <!-- Stats -->
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px;margin-bottom:16px">
        ${stat((G.reseau&&G.reseau.officines) || O.length, 'Officines réseau')}
        ${stat(O.filter(o=>o.client).length, 'Déjà clientes Intégral')}
        ${stat((G.reseau&&G.reseau.caReseau) || '—', 'CA réseau / an')}
        ${stat((G.reseau&&G.reseau.pharmaciens) || '—', 'Pharmaciens')}
      </div>

      <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;margin-bottom:16px">
        <!-- Dirigeants -->
        <div class="card" style="padding:20px 22px">
          <div style="font-family:'Comfortaa',sans-serif;font-weight:600;color:var(--text);margin-bottom:8px">Dirigeants</div>
          ${dirs || '<div style="color:var(--text2)">—</div>'}
        </div>
        <!-- Contact -->
        <div class="card" style="padding:20px 22px">
          <div style="font-family:'Comfortaa',sans-serif;font-weight:600;color:var(--text);margin-bottom:8px">Contact</div>
          <div style="padding:10px 0;border-bottom:1px solid var(--border)"><div style="font-size:12px;color:var(--text2)">Téléphone</div><div style="color:var(--text);font-weight:600">${esc((G.contact||{}).tel || '—')}</div></div>
          <div style="padding:10px 0;border-bottom:1px solid var(--border)"><div style="font-size:12px;color:var(--text2)">Email</div><div style="color:${grnT};font-weight:600;word-break:break-all">${esc((G.contact||{}).email || '—')}</div></div>
          <div style="padding:10px 0"><div style="font-size:12px;color:var(--text2)">Email groupement</div><div style="color:var(--text)">${esc(G.email || '—')}</div></div>
        </div>
      </div>

      <!-- Activités -->
      <div style="font-family:'Comfortaa',sans-serif;font-size:16px;color:var(--text);margin:4px 0 10px">Les <span style="background:var(--opso-green-pale);color:${grnT};padding:2px 10px;border-radius:100px">4 activités</span></div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:12px;margin-bottom:20px">${actes}</div>

      <!-- Carte -->
      <div style="font-family:'Comfortaa',sans-serif;font-size:16px;color:var(--text);margin:4px 0 10px">Les <span style="background:var(--opso-green-pale);color:${grnT};padding:2px 10px;border-radius:100px">officines</span> du réseau</div>
      <div class="card" style="padding:0;overflow:hidden;margin-bottom:16px">
        <div id="ess-map" style="height:380px;width:100%;background:var(--bg3)"></div>
      </div>

      <!-- Liste officines -->
      <div class="card" style="padding:20px 22px;margin-bottom:20px">
        <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:12px">
          <div style="font-family:'Comfortaa',sans-serif;font-weight:600;color:var(--text)">${O.length} officines du réseau</div>
          <div style="font-size:12px;color:var(--text2)">${O.filter(o=>o.client).length} déjà clientes Intégral · liste officielle Essentiels Pharma</div>
        </div>
        ${offList}
      </div>

      <div class="card" style="padding:16px 20px;margin-bottom:24px;border-left:3px solid ${grn};background:var(--opso-green-pale)">
        <div style="font-weight:700;color:var(--text);margin-bottom:4px">📊 Ventes par officine</div>
        <div style="font-size:13px;color:var(--text2);line-height:1.5">Liste officielle (${O.length} officines, source : liste des adhérents Essentiels Pharma). ${O.filter(o=>o.client).length} sont déjà clientes Intégral — leur CA remonte quand il est disponible dans nos ventes WML. Le détail complet (commandes, marge, top produits) s'affichera dès l'intégration des exports de ventes de ces officines.</div>
      </div>
    </div>`;

  // Carte Leaflet
  setTimeout(() => {
    const mapEl = document.getElementById('ess-map');
    if (!mapEl || typeof L === 'undefined') { if (mapEl) mapEl.innerHTML = '<div style="padding:24px;color:var(--text2);text-align:center">Carte indisponible</div>'; return; }
    try {
      if (_essMap) { _essMap.remove(); _essMap = null; }
      _essMap = L.map(mapEl, { scrollWheelZoom: false, attributionControl: true });
      // Fond sombre Esri (gratuit, sans clé) : CARTO exige une clé d'API et affichait
      // « API KEY REQUIRED » sur chaque tuile (constaté le 27/10/2026). Même source que le CRM v2.
      const esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_';
      L.tileLayer(esri + 'Base/MapServer/tile/{z}/{y}/{x}', {
        attribution: 'Fond : Esri, HERE, Garmin, © OpenStreetMap', maxNativeZoom: 16, maxZoom: 19
      }).addTo(_essMap);
      L.tileLayer(esri + 'Reference/MapServer/tile/{z}/{y}/{x}', { maxNativeZoom: 16, maxZoom: 19 }).addTo(_essMap);
      const pts = [];
      geo.forEach(o => {
        const m = L.circleMarker([o.lat, o.lng], { radius: 8, color: '#fff', weight: 2, fillColor: '#2F7D1A', fillOpacity: 0.95 }).addTo(_essMap);
        m.bindPopup('<b>' + esc(o.nom) + '</b><br>' + esc(o.cp) + ' ' + esc(o.ville));
        pts.push([o.lat, o.lng]);
      });
      if (pts.length) _essMap.fitBounds(pts, { padding: [40, 40], maxZoom: 9 });
      else _essMap.setView([47.47, -0.55], 8);
      setTimeout(() => _essMap && _essMap.invalidateSize(), 120);
    } catch (e) { mapEl.innerHTML = '<div style="padding:24px;color:var(--text2);text-align:center">Carte : ' + esc(e.message) + '</div>'; }
  }, 40);
}

// ══════════ PAGE RECO PRODUITS — meilleure liste produits Essentiels (classée par nb pharmacies) ══════════
let _recoCat = 'offre_privilege';
const _RECO_ORDER = ['offre_privilege','exclu_gen','glp1_offre','penetration','generiques','petits_prix','sanofi_upsa','chers','nr'];
const _RECO_LABEL = {offre_privilege:'⭐ Offre Privilège',exclu_gen:'Exclus. génériques 1€',glp1_offre:'GLP-1 offre',penetration:'Top pénétration',generiques:'Génériques ZEN/EG/TEVA',petits_prix:'Petits prix >4,7%',sanofi_upsa:'Sanofi/UPSA',chers:'> 468 €',nr:'NR rotations'};
function _recoRows(cat){ const R=window.ESSENTIELS_RECO||{}; return (R[cat]&&R[cat].rows)||[]; }
function setRecoCat(c){ _recoCat=c; renderReco(); }
function renderReco(){
  const el=document.getElementById('reco-content'); if(!el) return;
  const R=window.ESSENTIELS_RECO||{};
  const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const grnT='var(--opso-green-text)';
  const cat=R[_recoCat]?_recoCat:'penetration';
  const meta=R[cat]||{titre:'',note:'',rows:[]};
  const rows=meta.rows||[];
  const eur=v=>v==null?'—':Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const tabs=_RECO_ORDER.filter(k=>R[k]).map(k=>`<button onclick="setRecoCat('${k}')" style="padding:7px 14px;border-radius:100px;border:1.5px solid ${k===cat?'var(--opso-green)':'var(--border2)'};background:${k===cat?'var(--opso-green)':'transparent'};color:${k===cat?'#fff':'var(--text2)'};font-size:12px;font-weight:700;cursor:pointer;white-space:nowrap;font-family:'Comfortaa',sans-serif">${esc(_RECO_LABEL[k]||k)} <span style="opacity:.7">${(R[k].rows||[]).length}</span></button>`).join('');
  const showPct = rows.some(r=>r.pct!=null);
  const showGen = rows.some(r=>r.gen);
  const rowHtml=rows.map((r,i)=>`<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:8px 6px;color:var(--text3);font-size:12px;text-align:right">${i+1}</td>
      <td style="padding:8px 10px"><div style="font-weight:600;color:var(--text);font-size:13px">${esc(r.d)}</div><div style="font-size:11px;color:var(--text3)">CIP ${esc(r.cip)}${r.gen?' · '+esc(r.gen):''}${r.offre?' · <span style="color:'+grnT+'">offre privilège</span>':''}</div></td>
      <td style="padding:8px 6px;text-align:center"><span style="display:inline-block;min-width:38px;padding:3px 8px;border-radius:100px;background:var(--opso-green-pale);color:${grnT};font-weight:800;font-size:13px">${r.n!=null?r.n:'—'}</span></td>
      <td style="padding:8px 8px;text-align:right;color:var(--text2);font-size:13px">${r.ppht!=null?eur(r.ppht):'—'}</td>
      <td style="padding:8px 8px;text-align:right;color:var(--text);font-weight:700;font-size:13px">${eur(r.offre!=null?r.offre:r.net)}</td>
      ${showPct?`<td style="padding:8px 8px;text-align:right;color:${grnT};font-weight:700;font-size:12px">${r.pct!=null?r.pct+' %':'—'}</td>`:''}
    </tr>`).join('');
  el.innerHTML=`
    <div style="max-width:1100px;margin:0 auto">
      <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:6px">
        <div>
          <div style="font-family:'Comfortaa',sans-serif;font-size:20px;color:var(--text)">La <span style="background:var(--opso-green-pale);color:${grnT};padding:2px 10px;border-radius:100px">meilleure liste</span> produits</div>
          <div style="font-size:13px;color:var(--text2);margin-top:4px">Classée par <b>nombre de pharmacies Intégral</b> qui commandent déjà chaque produit — la preuve pour Essentiels Pharma.</div>
        </div>
        <button onclick="printReco()" style="padding:9px 18px;border-radius:100px;border:none;background:var(--opso-green);color:#fff;font-weight:700;cursor:pointer;font-family:'Comfortaa',sans-serif;white-space:nowrap">🖨️ Imprimer / PDF</button>
      </div>
      <div style="display:flex;gap:8px;overflow-x:auto;padding:10px 0 14px">${tabs}</div>
      <div class="card" style="padding:18px 20px">
        <div style="font-family:'Comfortaa',sans-serif;font-weight:600;color:var(--text);font-size:15px">${esc(meta.titre)}</div>
        <div style="font-size:12px;color:var(--text2);margin:2px 0 12px">${esc(meta.note)}</div>
        <div style="overflow-x:auto">
          <table style="width:100%;border-collapse:collapse;min-width:560px">
            <thead><tr style="border-bottom:2px solid var(--border2)">
              <th style="padding:6px;text-align:right;font-size:10px;color:var(--text3);text-transform:uppercase">#</th>
              <th style="padding:6px 10px;text-align:left;font-size:10px;color:var(--text3);text-transform:uppercase">Produit</th>
              <th style="padding:6px;text-align:center;font-size:10px;color:var(--text3);text-transform:uppercase" title="Nb pharmacies qui commandent">Pharmas</th>
              <th style="padding:6px 8px;text-align:right;font-size:10px;color:var(--text3);text-transform:uppercase">PPHT</th>
              <th style="padding:6px 8px;text-align:right;font-size:10px;color:var(--text3);text-transform:uppercase">Net IP</th>
              ${showPct?`<th style="padding:6px 8px;text-align:right;font-size:10px;color:var(--text3);text-transform:uppercase">Abandon</th>`:''}
            </tr></thead>
            <tbody>${rowHtml}</tbody>
          </table>
        </div>
      </div>
      <div style="font-size:11px;color:var(--text3);margin:10px 2px 24px">Source : ventes réseau Intégral (PROD_STATS). « Pharmas » = nombre d'officines Intégral commandant déjà le produit. Génériques & NR : prix net seul (prix libre). Princeps : PPHT → net IP + abandon de marge.</div>
    </div>`;
}
function printReco(){
  const R=window.ESSENTIELS_RECO||{}; const meta=R[_recoCat]||{}; const rows=meta.rows||[];
  const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  const eur=v=>v==null?'—':Number(v).toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' €';
  const showPct=rows.some(r=>r.pct!=null);
  const today=new Date().toLocaleDateString('fr-FR',{day:'2-digit',month:'long',year:'numeric'});
  const tr=rows.map((r,i)=>`<tr><td class="r">${i+1}</td><td><b>${esc(r.d)}</b><br><span class="s">CIP ${esc(r.cip)}${r.gen?' · '+esc(r.gen):''}</span></td><td class="c"><b>${r.n!=null?r.n:'—'}</b></td><td class="r">${r.ppht!=null?eur(r.ppht):'—'}</td><td class="r"><b>${eur(r.offre!=null?r.offre:r.net)}</b></td>${showPct?`<td class="r">${r.pct!=null?r.pct+' %':'—'}</td>`:''}</tr>`).join('');
  const w=window.open('','_blank');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Essentiels Pharma — ${esc(meta.titre||'')}</title>
  <style>@page{margin:14mm}body{font-family:Arial,Helvetica,sans-serif;color:#17210F;font-size:11px}
  h1{font-size:18px;margin:0;color:#2E7D14} .head{border-bottom:3px solid #2F7D1A;padding-bottom:10px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:flex-end}
  .sub{color:#5E685A;font-size:12px;margin-top:2px} table{width:100%;border-collapse:collapse} th{background:#EAF5E3;color:#2E7D14;text-align:left;padding:6px;font-size:10px;text-transform:uppercase}
  td{padding:5px 6px;border-bottom:1px solid #e3e8de} .r{text-align:right} .c{text-align:center} .s{color:#4C594D;font-size:9px}
  td.c b{background:#EAF5E3;color:#2E7D14;padding:1px 7px;border-radius:8px} .foot{margin-top:12px;color:#4C594D;font-size:9px}</style></head>
  <body><div class="head"><div><h1>Essentiels Pharma — Reco produits</h1><div class="sub">${esc(meta.titre||'')} · ${rows.length} produits</div></div><div style="text-align:right;font-size:10px;color:#5E685A">Intégral Pharma<br>${today}</div></div>
  <table><thead><tr><th>#</th><th>Produit</th><th>Pharmas</th><th>PPHT</th><th>Net IP</th>${showPct?'<th>Abandon</th>':''}</tr></thead><tbody>${tr}</tbody></table>
  <div class="foot">« Pharmas » = nombre d'officines Intégral commandant déjà le produit (preuve de rotation réseau). Génériques & NR : prix net libre. Le réflexe santé.</div>
  <script>window.onload=function(){window.print()}<\/script></body></html>`);
  w.document.close();
}
