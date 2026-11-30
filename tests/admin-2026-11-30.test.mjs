// 30/11/2026 — Écran « Admin » (v2-admin.js) et droits lus en base au démarrage (v2-boot.js).
// Ce que ce test garde, sur le vrai code :
//  · le fichier (dépôt public) ne contient aucune adresse ni aucun nom de l'équipe ;
//  · jarvis_acces_admin est demandé AVANT jarvis_admin_etat, et un « non » n'en lit pas plus ;
//  · la ligne « Admin » du menu n'est posée que sur un oui ;
//  · un interrupteur dont l'écriture échoue revient, et le dit ;
//  · v2-boot.js aligne les listes de v2-comptes.js SUR PLACE pour l'adresse du compte, et avant le contrôle d'entrée des groupements.
// Les personnes ci-dessous sont inventées (« Personne Un »…), aucune n'existe.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const lire = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const ADMIN = lire('crm/v2/v2-admin.js'), BOOT = lire('crm/v2/v2-boot.js'), COMPTES = lire('crm/v2/v2-comptes.js');
const sansCommentaires = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'])\/\/.*$/gm, '$1');

test('v2-admin.js : aucune adresse, aucun nom de l\'équipe', () => {
  assert.doesNotMatch(ADMIN, /[\w.+-]+@[\w-]+\.[a-z]{2,}/i, 'aucune adresse complète');
  const noms = new Set();
  for (const m of COMPTES.matchAll(/'([a-z0-9.+-]+)@[^']+'/g)) m[1].split(/[.+-]/).filter((x) => x.length >= 4 && !/^claude|^test/.test(x)).forEach((x) => noms.add(x));
  assert.ok(noms.size > 5, 'les noms de l\'équipe sont bien lus dans v2-comptes.js');
  const bas = ADMIN.toLowerCase();
  for (const n of noms) assert.ok(!new RegExp('\\b' + n + '\\b').test(bas), 'nom trouvé dans v2-admin.js : ' + n);
});

// ── un faux document, juste ce que l'écran touche ──
function monter(reponseAcces, opts = {}) {
  const appels = [], ecouteurs = {}, ajoutes = [];
  const el = (t) => ({ tagName: t, style: { setProperty() {} }, attrs: {}, classList: { add() {}, remove() {}, contains: () => false },
    setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, removeAttribute(k) { delete this.attrs[k]; }, querySelector: () => null, parentNode: null });
  const body = { appendChild(x) { x.parentNode = body; ajoutes.push(x); } };
  const document = {
    head: { appendChild() {} }, body, documentElement: {},
    createElement: el, getElementById: () => null, querySelector: () => null, querySelectorAll: () => [],
    addEventListener(t, f) { ecouteurs[t] = f; }
  };
  const root = {};
  const etat = opts.etat || { lu_a: new Date().toISOString(), personnes: [], erreurs: { n7: 0, par_ecran: [], dernieres: [] }, donnees: {} };
  const ctx = {
    document, setTimeout: () => 0, clearTimeout() {}, Promise, Date, Math, JSON, String, Array, Object, isNaN,
    sessionStorage: { getItem: () => null, setItem() {} }, fetch: () => Promise.reject(new Error('hors ligne')),
    matchMedia: () => ({ matches: true }), addEventListener() {}, scrollTo() {}
  };
  ctx.window = ctx;
  ctx.V2 = {
    user: { id: 'u-1' }, route: { name: 'admin' }, topbar: () => '', esc: (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => '&#' + c.charCodeAt(0) + ';'),
    sb: () => ({ rpc: (n, args) => {
      appels.push(n);
      if (n === 'jarvis_acces_admin') return Promise.resolve({ data: reponseAcces });
      if (n === 'jarvis_admin_etat') return Promise.resolve({ data: etat });
      if (n === 'jarvis_admin_droit') return Promise.resolve(opts.ecriture ? opts.ecriture(args) : { error: { message: 'coupure' } });
      return Promise.resolve({ error: {} });
    } }),
    render: () => ctx.V2.pages.admin.render(root), go() {}
  };
  vm.createContext(ctx); vm.runInContext(ADMIN, ctx);
  return { ctx, root, appels, ecouteurs, ajoutes, etat };
}
const attendre = () => new Promise((r) => setImmediate(r));
async function laisser() { for (let i = 0; i < 6; i++) await attendre(); }

test('accès refusé : jarvis_acces_admin seul, « Écran réservé. », rien d\'autre lu', async () => {
  const m = monter(false);
  m.ctx.V2.pages.admin.render(m.root); await laisser();
  assert.deepEqual(m.appels, ['jarvis_acces_admin']);
  assert.match(m.root.innerHTML, /Écran réservé\./);
  assert.doesNotMatch(m.root.innerHTML, /adm-door/);
});

test('accès accordé : jarvis_acces_admin PUIS jarvis_admin_etat, trois portes et « Venus aujourd’hui »', async () => {
  const maintenant = new Date().toISOString(), vieux = new Date(Date.now() - 40 * 86400000).toISOString();
  const etat = { lu_a: maintenant, erreurs: { n7: 2, par_ecran: [['home', 2]], dernieres: [] }, donnees: { ventes: maintenant, offilog: maintenant },
    personnes: [
      { id: 'a', nom: 'Personne Un', email: 'un@exemple.invalid', role: 'commercial', commercial: 'Un+Deux', voit_tous: false, dernier_passage: maintenant, passages_30j: 4, ecrans_30j: [['home', 3]], droits: ['opso'] },
      { id: 'b', nom: 'Personne Deux', email: 'deux@exemple.invalid', role: 'admin', commercial: '', voit_tous: false, dernier_passage: vieux, passages_30j: 0, ecrans_30j: [], droits: [] },
      { id: 'c', nom: 'Compte Essai', email: 'claude-test@exemple.invalid', role: 'commercial', commercial: 'X', voit_tous: false, dernier_passage: maintenant, passages_30j: 9, ecrans_30j: [], droits: ['opso'] }
    ] };
  const m = monter(true, { etat });
  m.ctx.V2.pages.admin.render(m.root); await laisser();
  assert.deepEqual(m.appels.slice(0, 2), ['jarvis_acces_admin', 'jarvis_admin_etat']);
  const h = m.root.innerHTML;
  assert.match(h, /<header class="aube-tete"><h1 class="v2-page-title">Admin<\/h1>/);
  assert.equal((h.match(/class="adm-card adm-lite adm-in adm-door"/g) || []).length, 3, 'trois portes');
  assert.match(h, /1 personne cette semaine, 1 ne vient plus/, 'le compte d\'essai n\'est pas compté');
  assert.match(h, /Venus aujourd’hui/);
  assert.match(h, /Personne Un/); assert.doesNotMatch(h, /Compte Essai/, 'le compte d\'essai est hors de L\'équipe');
  assert.match(h, /OPSO Santé<\/span><em data-adm-n="opso">1<\/em>/, 'le nombre de personnes par accès, sans le compte d\'essai');
  assert.match(h, /Ventes de tous<\/span><em data-adm-n="voit_tous">1<\/em>/, 'accès complet = « toujours » : compté');
  assert.doesNotMatch(h, /text-transform:uppercase/);
  assert.doesNotMatch(ADMIN, /text-transform:\s*uppercase/, 'pas de capitales espacées');
});

test('menu : la ligne « Admin » n\'est posée que si la base dit oui', async () => {
  for (const oui of [false, true]) {
    const m = monter(oui), ajout = [];
    const menu = { parentNode: {}, querySelector: () => null, insertBefore(b) { ajout.push(b); }, appendChild(b) { ajout.push(b); }, classList: { contains: () => true } };
    m.ctx.V2.admin.menu(menu); await laisser();
    assert.equal(ajout.length, oui ? 1 : 0, oui ? 'posée sur un oui' : 'absente sur un non');
    if (oui) assert.match(ajout[0].innerHTML, /Admin$/);
  }
});

test('interrupteur : écriture refusée → il revient et l\'écran dit « Pas appliqué »', async () => {
  const etat = { lu_a: new Date().toISOString(), erreurs: { n7: 0, par_ecran: [] }, donnees: {},
    personnes: [{ id: 'a', nom: 'Personne Un', email: 'un@exemple.invalid', role: 'commercial', commercial: 'Un', dernier_passage: null, passages_30j: 0, ecrans_30j: [], droits: [] }] };
  const m = monter(true, { etat });
  m.ctx.V2.pages.admin.render(m.root); await laisser();
  const btn = { attrs: { 'data-adm-p': 'a', 'data-adm-sw': 'opso' }, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  m.ecouteurs.click({ target: { closest: (s) => (s.indexOf('.adm-sw') === 0 ? btn : null) } });
  assert.deepEqual(etat.personnes[0].droits, ['opso'], 'posé tout de suite à l\'écran');
  await laisser();
  assert.ok(m.appels.includes('jarvis_admin_droit'));
  assert.deepEqual(etat.personnes[0].droits, [], 'revenu après le refus');
  const t = m.ajoutes.find((x) => /adm-toast/.test(x.className || ''));
  assert.ok(t, 'une confirmation sur <body>');
  assert.match(t.innerHTML, /Pas appliqué : la base n’a pas répondu\. Rien n’a changé pour Personne Un\./);
});

test('interrupteur : écriture acceptée → « OPSO Santé : accordé à … — appliqué » avec Annuler', async () => {
  const etat = { lu_a: new Date().toISOString(), erreurs: { n7: 0, par_ecran: [] }, donnees: {},
    personnes: [{ id: 'a', nom: 'Personne Un', email: 'un@exemple.invalid', role: 'commercial', commercial: 'Un', dernier_passage: null, passages_30j: 0, ecrans_30j: [], droits: [] }] };
  const ecrits = [];
  const m = monter(true, { etat, ecriture: (a) => { ecrits.push(a); return { data: { ok: true } }; } });
  m.ctx.V2.pages.admin.render(m.root); await laisser();
  const btn = { attrs: { 'data-adm-p': 'a', 'data-adm-sw': 'opso' }, getAttribute(k) { return this.attrs[k]; }, setAttribute(k, v) { this.attrs[k] = v; }, removeAttribute(k) { delete this.attrs[k]; } };
  m.ecouteurs.click({ target: { closest: (s) => (s.indexOf('.adm-sw') === 0 ? btn : null) } });
  await laisser();
  assert.deepEqual(JSON.parse(JSON.stringify(ecrits[0])), { p_email: 'un@exemple.invalid', p_droit: 'opso', p_accorde: true });
  const t = m.ajoutes.find((x) => /adm-toast/.test(x.className || ''));
  assert.match(t.innerHTML, /OPSO Santé : accordé à Personne Un — appliqué<\/span><button type="button">Annuler<\/button>/);
});

// ── v2-boot.js : alignement des listes ──
const bloc = (BOOT.match(/\n  var DROITS_LISTES[\s\S]*?\n  V2\.alignerComptes = alignerComptes;\n/) || [])[0];
function aligneur(comptes) {
  const ctx = { window: {}, V2: {}, setTimeout, Promise, Object, Array, String };
  ctx.window.V2_COMPTES = comptes; vm.createContext(ctx); vm.runInContext(bloc, ctx);
  return ctx.V2.alignerComptes;
}

test('v2-boot.js : les listes suivent la base, SUR PLACE, pour l\'adresse du compte seulement', () => {
  assert.ok(bloc, 'bloc d\'alignement introuvable');
  const opso = ['autre@exemple.invalid', 'moi@exemple.invalid'], essentiels = ['autre@exemple.invalid'], tournees = ['moi@exemple.invalid'];
  const C = { opso, planOpso: [], essentiels, tournees, tourneesCpr: [], contactsGroupement: [], escale: ['Prénom'] };
  aligneur(C)('Moi@Exemple.invalid', ['essentiels', 'tournees']);
  assert.equal(C.opso, opso, 'même liste (V2.OPSO_ACCES la garde)');
  assert.deepEqual([...C.opso], ['autre@exemple.invalid'], 'retiré d\'OPSO');
  assert.deepEqual([...C.essentiels], ['autre@exemple.invalid', 'moi@exemple.invalid'], 'ajouté à Essentiels');
  assert.deepEqual([...C.tournees], ['moi@exemple.invalid'], 'gardé une seule fois');
  assert.deepEqual([...C.escale], ['Prénom'], 'les autres listes ne bougent pas');
});

test('v2-boot.js : base muette → les listes du fichier restent telles quelles', () => {
  const C = { opso: ['moi@exemple.invalid'], planOpso: [], essentiels: [], tournees: [], tourneesCpr: [], contactsGroupement: [] };
  aligneur(C)('moi@exemple.invalid', null);
  assert.deepEqual([...C.opso], ['moi@exemple.invalid']);
});

test('v2-boot.js : alignement lu avec le profil, appliqué AVANT le contrôle d\'entrée des groupements', () => {
  const corps = (BOOT.match(/V2\.loadUserProfile = async function \(\) \{[\s\S]*?\n  \};\n/) || [])[0];
  assert.ok(corps, 'loadUserProfile introuvable');
  const s = sansCommentaires(corps);
  const iLire = s.indexOf('lireMesDroits(c)'), iProfil = s.indexOf("from('user_profiles')"), iAligne = s.indexOf('alignerComptes(user.email'), iGrp = s.indexOf('V2.accesGroupement().indexOf');
  assert.ok(iLire > 0 && iLire < iProfil, 'demandé en même temps que le profil');
  assert.ok(iAligne > iProfil && iAligne < iGrp, 'appliqué avant le contrôle d\'entrée');
  assert.match(s, /enLigne && window\.V2_COMPTES \? lireMesDroits\(c\) : null/, 'hors ligne ou sans liste : rien n\'est demandé');
});

test('branchements : module chargé après Sécurité, ligne de menu à côté de celle de Sécurité', () => {
  assert.match(lire('crm/v2/index.html'), /'v2-securite\.js', 'v2-admin\.js'/);
  const app = lire('crm/v2/v2-app.js');
  assert.match(app, /V2\.securite\.menu\(m\);\n[^\n]*\n    if \(m && V2\.admin && V2\.admin\.menu\) V2\.admin\.menu\(m\);/);
  assert.match(app, /V2\.securite\.menu\(e\); \} catch \(x\) \{\} \}\n    if \(e && V2\.admin && V2\.admin\.menu\)/);
});

test('La santé : seuil Offilog calé sur un dépôt par semaine (le lundi), pas sur un dépôt quotidien', () => {
  const m = sansCommentaires(ADMIN).match(/var SEUIL = \{([^}]*)\}/);
  assert.ok(m, 'SEUIL trouvé');
  const s = Object.fromEntries(m[1].split(',').map((x) => x.split(':').map((y) => y.trim())).map(([k, v]) => [k, Number(v)]));
  assert.ok(s.offilog >= 7, 'sous 7 jours, la ligne Offilog sonnerait chaque semaine entre deux lundis (30/11 : seuil 2 j)');
  assert.deepEqual(s, { ventes: 10, offilog: 8, infos: 2, brief: 3, erreurs: 10 }, 'seuils validés par Will le 30/11/2026');
});
