// 03/12/2026 — Notes et visites dans la fiche officine d'Essentiels, partagées avec JARVIS dans les deux sens.
// Ce banc verrouille les deux points qui feraient perdre une saisie sans que personne ne le voie :
//   - la clé : une non-cliente porte l'id « LST-<cip> » côté Essentiels, JARVIS range ses notes sous le CIP ;
//   - l'aveu : un refus de la base ne doit jamais s'afficher comme une visite partagée.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const racine = new URL('../', import.meta.url).pathname;
const lire = f => readFileSync(racine + f, 'utf8');

function visites(reponse) {
  const store = {};
  const ctx = { localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } }, Promise };
  ctx.window = ctx; vm.createContext(ctx);
  ctx.V2 = { user: { id: 'u1' }, sb: () => reponse && { from: () => ({ insert: () => reponse() }) } };
  vm.runInContext(lire('crm/v2/v2-visites.js'), ctx);
  return { ctx, store };
}

test('visite : la base accepte → la promesse dit « partagée »', async () => {
  const { ctx } = visites(() => Promise.resolve({ error: null }));
  assert.equal(await ctx.V2.visite.mark('1234567'), true);
});

test('visite : refus de la base → « non partagée », mais gardée sur l’appareil', async () => {
  const { ctx, store } = visites(() => Promise.resolve({ error: { message: 'permission denied' }, status: 403 }));
  assert.equal(await ctx.V2.visite.mark('1234567'), false);
  assert.ok(JSON.parse(store.jarvis_visites_v1)['1234567'], 'la visite reste sur l’appareil, rattrapée au prochain chargement');
});

test('visite : réseau coupé ou pas de base → « non partagée »', async () => {
  assert.equal(await visites(() => Promise.reject(new Error('réseau'))).ctx.V2.visite.mark('1'), false);
  assert.equal(await visites(null).ctx.V2.visite.mark('1'), false);
});

test('visite : l’ancien appel avec rappel marche toujours (JARVIS, rendez-vous)', () => {
  let appele = false;
  visites(() => Promise.resolve({ error: null })).ctx.V2.visite.mark('1', () => { appele = true; });
  assert.ok(appele);
});

test('fiche Essentiels : une non-cliente écrit sous son CIP, une cliente sous son id JARVIS', () => {
  const src = lire('groupements/v2/groupement-pharmacies.js');
  const m = /function cleOfficine\(p\) \{([^}]*)\}/.exec(src);
  assert.ok(m, 'cleOfficine introuvable');
  const cle = new Function('p', m[1]);
  assert.equal(cle({ id: 'LST-1234567', code: '1234567', inDb: false }), '1234567');
  assert.equal(cle({ id: '7654321', code: '7654321', inDb: true }), '7654321');
  assert.match(src, /V2\.notes\.section\('client', cle[,)]/, 'même type de rangement que JARVIS : « client »');
  assert.doesNotMatch(src.slice(src.indexOf('function notesHtml'), src.indexOf('function dateVisite')), /personnelle/, 'notes partagées : jamais « personnelle » côté Essentiels');
});

test('notes et visites chargées par Essentiels seulement (ni OPSO ni Aporega ne lisent les notes d’Intégral)', () => {
  const ess = lire('essentiels/v2/index.html');
  assert.match(ess, /crm\/v2\/v2-notes\.js\?v=/);
  assert.match(ess, /crm\/v2\/v2-visites\.js\?v=/);
  for (const f of ['opso/v2/index.html', 'aporega/v2/index.html']) assert.doesNotMatch(lire(f), /v2-notes\.js|v2-visites\.js/, f);
});
