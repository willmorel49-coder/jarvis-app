/* Dossier de l'étude · rendu (30/11/2026) : le PDF A4 (document à imprimer) et la version à cliquer (UN fichier HTML autonome), fabriqués dans le navigateur
   à partir de l'étude déjà chargée. Lit les pages calculées par phirst-dossier-pur.js ; n'embarque JAMAIS l'étude JSON (seulement les données des pages).
   Contrat : window.ETUDE_DOSSIER = { pret(etude), ouvrirPdf(etude, marque), telechargerCliquer(etude, marque), fabriquer(etude, marque, opts), htmlPdf, htmlCliquer }.
   marque = { marque, interlocuteur, tel, mail } (rpc phirst_marque_publique) : aucune coordonnée écrite ici. */
(function (racine) {
'use strict';
var SCRIPT = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
var PUR = racine.ETUDE_DOSSIER_PUR || (typeof require !== 'undefined' ? require('./phirst-dossier-pur.js') : null);
var NB = ' ';
/* Logo officiel de Phirst (même chaîne que phirst-etude-m1.js, copiée et non importée), noir ; la couverture le veut blanc. */
var LOGO_NOIR = 'data:image/svg+xml;base64,PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIGlkPSJDYWxxdWVfMSIgZGF0YS1uYW1lPSJDYWxxdWUgMSIgdmlld0JveD0iMCAwIDk1My42IDMyMy4yNSI+PGRlZnM+PHN0eWxlPiAgICAgIC5jbHMtMSB7ICAgICAgICBmaWxsOiAjMWQxZDFiOyAgICAgICAgc3Ryb2tlLXdpZHRoOiAwcHg7ICAgICAgfSAgICA8L3N0eWxlPjwvZGVmcz48Zz48Zz48cGF0aCBjbGFzcz0iY2xzLTEiIGQ9Ik0zMTkuNzksMTc5Ljk0aC00MC45OGMtMy43MywwLTcuODktMy4xOS03Ljg5LTguMjZzNC4xNi04LjA3LDcuODktOC4wN2gzOS4wMWMyNi43NCwwLDM3LjQ3LTguMDcsMzcuNDctMjUuMzR2LTEzLjUxYzAtMTcuMDgtMTAuMy0yNi4yOC0zNy4yNi0yNi4yOGgtNjMuOTljLTIuODUsMC01LjA0LDEuODgtNS4wNCw0LjMydjEyNy42M2MwLDMuMTktMy4yOSw2Ljc2LTkuNDIsNi43NnMtOS42NC0zLjU3LTkuNjQtNi43NlY5NS44NmMwLTcuODgsNS45Mi0xMy43LDE1LjU2LTEzLjdoNzQuMjljNDEuNDIsMCw1NC43OSwxNS41OCw1NC43OSw0MS4yOXYxNi4xNGMwLDI0LjQtMTMuODEsNDAuMzUtNTQuNzksNDAuMzVaIj48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNNTU4LjQ0LDEwNy42OGMtNS43LDAtOS42NC0zLjM4LTkuNjQtNi41N3YtMTIuNTdjMC0zLDMuOTQtNi4zOCw5LjY0LTYuMzhzOS42NCwzLjM4LDkuNjQsNi4zOHYxMi41N2MwLDMuMTktMy43Myw2LjU3LTkuNjQsNi41N1pNNTU4LjQ0LDIzNy4xOWMtNS43LDAtOS42NC0zLjM2LTkuNjQtNi43M3YtMTA0LjY0YzAtMy4xOCwzLjk0LTYuNzMsOS42NC02LjczczkuNjQsMy41NSw5LjY0LDYuNzN2MTA0LjY0YzAsMy4zNi0zLjczLDYuNzMtOS42NCw2LjczWiI+PC9wYXRoPjxwYXRoIGNsYXNzPSJjbHMtMSIgZD0iTTY5Mi4xMiwxMzUuODRoLTI5LjU5Yy0zMC40NiwwLTQzLjM5LDE2Ljg5LTQzLjM5LDI3LjIxdjY3LjM4YzAsMy4zOC0zLjczLDYuNzYtOS44Niw2Ljc2LTUuNywwLTkuMi0zLjM4LTkuMi02Ljc2di0xMDQuNThjMC0zLjE5LDMuNTEtNi43Niw5LjItNi43Niw2LjE0LDAsOS44NiwyLjgyLDkuODYsNi4wMXY4LjNjOS4yLTcuODgsMjMuNDUtMTQuMDgsNDMuMzktMTQuMDhoMjkuNTljMy41MSwwLDcuODksMy4zOCw3Ljg5LDguMDcsMCw1LjA3LTQuMzgsOC40NS03Ljg5LDguNDVaIj48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNNzkyLjkyLDIzNy4xOWgtMjguMjdjLTQzLjYxLDAtNDcuNTYtMTUuNDctNDkuMzEtMzIuNjd2LS4zOGMwLTMuMDYsMi4xOS03LjA3LDkuMi03LjA3LDIzLjY3LDAtNi4zNiwyNS4yMiw0My42MSwyNS4yMmgyMi4zNWMyOC4wNSwwLDM2LjM4LTQuOTcsMzYuMzgtMTYuNjJ2LTIuNDhjMC0xMi45OS01LjA0LTE5LjY4LTQzLjM5LTE5Ljg3LTQ4Ljg3LS4zOC02My45OS04Ljc5LTYzLjk5LTI4LjQ2di01LjkyYzAtMTguMzQsMTUuNTYtMjkuNjEsNTQuNTctMjkuNjFoMzQuMTljMy41MSwwLDcuNDUsMy4wNiw3LjQ1LDcuNjRzLTMuOTQsNy42NC03LjQ1LDcuNjRoLTMyLjY1Yy0yNi4wOCwwLTM1Ljk0LDQuOTctMzUuOTQsMTUuODZ2My44MmMwLDEwLjg5LDguNzcsMTUuNDcsNTEuMjgsMTYuMDUsNDUuOC41Nyw1Ni4zMiwxMC44OSw1Ni4zMiwzMi40OHY0LjAxYzAsMTcuNzctMTIuNzEsMzAuMzctNTQuMzUsMzAuMzdaIj48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNOTQ1LjMyLDEzNi43NWgtNTQuNzl2NjMuMTVjMCwxNC44NCw4LjI4LDIwLjU0LDI3LjM4LDIwLjU0aDI3LjE5YzMuOTEsMCw4LjUxLDMuNjEsOC41MSw4LjU2cy00LjYsOC4xOC04LjUxLDguMThoLTMwLjg3Yy0zMC44MywwLTQzLjk0LTEyLjE3LTQzLjk0LTMzLjg2di0xMTQuMzJjMC0zLjIzLDMuOTEtNi44NSwxMC4xMi02Ljg1czEwLjEyLDMuNjEsMTAuMTIsNi44NXYzMC44Mmg1NC43OWMzLjkxLDAsOC4yOCwzLjQyLDguMjgsOC4zN3MtNC4zNyw4LjU2LTguMjgsOC41NloiPjwvcGF0aD48L2c+PGc+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNNDE3LjMxLDExOS4zMnYxMTEuMTFjMCwzLjM4LTMuNzMsNi43Ni05LjY0LDYuNzZzLTkuNjQtMy4zOC05LjY0LTYuNzZWODguOTJjMC0zLjM4LDMuNzMtNi43Niw5LjY0LTYuNzZzOS42NCwzLjM4LDkuNjQsNi43NnYzMC40Ij48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNNDE3LjMxLDExOS4zMmg0OC42NWMzNS41LDAsNTQuMzUsMTUuNzcsNTQuMzUsNDUuMjN2NjUuODhjMCwzLjE5LTMuOTQsNi43Ni05LjY0LDYuNzZzLTkuNjQtMy41Ny05LjY0LTYuNzZ2LTY0Ljc1YzAtMjAuNDYtMTUuMzktMjkuOTgtMzcuMy0yOS45OGwtOC4wNS0uMDVoLTM4LjM2Ij48L3BhdGg+PC9nPjwvZz48Zz48cGF0aCBjbGFzcz0iY2xzLTEiIGQ9Ik0yMDQuMjUsMzIuMjhMMTQwLjYyLjI5Yy0uNzgtLjM5LTEuNjktLjM5LTIuNDcsMGwtNjMuNTMsMzEuOTljLTIuMDIsMS4wMi0yLjAxLDMuOSwwLDQuOTFsNjMuNTMsMzEuNjljLjc3LjM4LDEuNjguMzgsMi40NSwwbDYzLjY0LTMxLjY5YzIuMDItMS4wMSwyLjAzLTMuODksMC00LjkxWiI+PC9wYXRoPjxwYXRoIGNsYXNzPSJjbHMtMSIgZD0iTTEzNS40LDE0MC4zNWwtNjQuMTctMzIuNDdjLS45Mi0uNDctMS41MS0xLjQxLTEuNTEtMi40NXYtNjMuMzdjMC0yLjA0LDIuMTUtMy4zNywzLjk3LTIuNDZsNjQuMTcsMzJjLjkzLjQ2LDEuNTIsMS40MiwxLjUyLDIuNDZ2NjMuODNjMCwyLjA1LTIuMTYsMy4zNy0zLjk5LDIuNDVaIj48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNMTM0LjU0LDE0Mi42OWwtNjMuNjQtMzEuOTljLS43OC0uMzktMS42OS0uMzktMi40NywwbC02My41MywzMS45OWMtMi4wMiwxLjAyLTIuMDEsMy45LDAsNC45MWw2My41MywzMS42OWMuNzcuMzgsMS42OC4zOCwyLjQ1LDBsNjMuNjQtMzEuNjljMi4wMi0xLjAxLDIuMDMtMy44OSwwLTQuOTFaIj48L3BhdGg+PHBhdGggY2xhc3M9ImNscy0xIiBkPSJNNjUuNjgsMjUwLjc2TDEuNTEsMjE4LjI5Yy0uOTItLjQ3LTEuNTEtMS40MS0xLjUxLTIuNDV2LTYzLjM3YzAtMi4wNCwyLjE1LTMuMzcsMy45Ny0yLjQ2bDY0LjE3LDMyYy45My40NiwxLjUyLDEuNDIsMS41MiwyLjQ2djYzLjgzYzAsMi4wNS0yLjE2LDMuMzctMy45OSwyLjQ1WiI+PC9wYXRoPjxwYXRoIGNsYXNzPSJjbHMtMSIgZD0iTTEzNS4zNCwyMjIuNmwtNjQuMTcsMzIuMzFjLS45My40Ny0xLjUxLDEuNDItMS41MSwyLjQ2djMwLjcxYzAsMSwuNTQsMS45MiwxLjQxLDIuNGw2NC4xNywzMi40NGMxLjgzLDEuMDEsNC4wNy0uMzEsNC4wNy0yLjR2LTk1LjQ2YzAtMi4wNC0yLjE1LTMuMzctMy45OC0yLjQ1WiI+PC9wYXRoPjwvZz48L3N2Zz4=';
var V1 = '#E1EBE7', V2 = '#BCD2C8', V3 = '#7FA898', V4 = '#2F6B58', V5 = '#052E26';
var PT14 = 14 * 25.4 / 72, PT11 = 11 * 25.4 / 72, PT9 = 9 * 25.4 / 72;
var esc = PUR.esc;
function logoBlanc() {
  try { var b = LOGO_NOIR.replace(/^data:image\/svg\+xml;base64,/, ''); var s = (typeof atob === 'function' ? atob(b) : Buffer.from(b, 'base64').toString('binary')).replace(/#1d1d1b/gi, '#ffffff'); return 'data:image/svg+xml;base64,' + (typeof btoa === 'function' ? btoa(s) : Buffer.from(s, 'binary').toString('base64')); } catch (e) { return LOGO_NOIR; }
}

/* ---------------- briques SVG ---------------- */
function svg(w, h, corps, label) { return '<svg class="sv" width="' + w + 'mm" height="' + h + 'mm" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="' + esc(label) + '">' + corps + '</svg>'; }
function T(x, y, s, anchor, fill, w, size) { return '<text x="' + x.toFixed(2) + '" y="' + y.toFixed(2) + '" text-anchor="' + (anchor || 'start') + '" style="font-size:' + (size || PT14).toFixed(3) + 'px;font-weight:' + (w || 400) + ';fill:' + (fill || '#111112') + '">' + esc(s) + '</text>'; }
function n0(x) { return PUR.n0(x); }

/* ---------------- fond de carte : projection Web Mercator, tuiles IGN ---------------- */
var TUILES = 'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&FORMAT=image/png&TILEMATRIXSET=PM';
function monde(lat, lon, z) { var s = 256 * Math.pow(2, z), r = lat * Math.PI / 180; return { x: (lon + 180) / 360 * s, y: (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * s }; }
var CX = 105, CY = 168, PXMM = 4;           // le centre de la carte est à (105 ; 168) mm de la page A4, 4 pixels par mm de fond
var N_NOMMEES = 12;      // carte très dense (Paris : ~180 voisines) : nombre fixé d'étiquettes
function dispositionCarte(b) {
  var pts = b.points.slice().sort(function (a, c) { return a.km - c.km; }), need = Math.min(pts.length, 5), z = 8;
  for (var zz = 16; zz >= 8; zz--) {
    var c = monde(b.centre.lat, b.centre.lon, zz), ok = 0;
    pts.forEach(function (p) { var q = monde(p.lat, p.lon, zz), dx = (q.x - c.x) / PXMM, dy = (q.y - c.y) / PXMM; if (Math.abs(dx) <= 84 && dy >= -92 && dy <= 78) ok++; });
    if (ok >= need) { z = zz; break; }
  }
  var c0 = monde(b.centre.lat, b.centre.lon, z), vus = [], hors = [];
  pts.forEach(function (p) { var q = monde(p.lat, p.lon, z), x = CX + (q.x - c0.x) / PXMM, y = CY + (q.y - c0.y) / PXMM; (x > 12 && x < 198 && y > 62 && y < 248 ? vus : hors).push({ p: p, x: x, y: y }); });
  return { z: z, c0: c0, vus: vus, hors: hors };
}
/* tuiles à lire pour couvrir la page : { z, ox, oy, liste:[{x,y,url}] } ; le canvas fait 840 x 1188 pixels (4 pixels par mm) */
function tuilesCarte(b) {
  var d = dispositionCarte(b), ox = d.c0.x - CX * PXMM, oy = d.c0.y - CY * PXMM, liste = [], n = Math.pow(2, d.z);
  for (var ty = Math.floor(oy / 256); ty <= Math.floor((oy + 1188) / 256); ty++) for (var tx = Math.floor(ox / 256); tx <= Math.floor((ox + 840) / 256); tx++) {
    if (ty < 0 || ty >= n) continue; var txm = ((tx % n) + n) % n;
    liste.push({ x: tx, y: ty, url: TUILES + '&TILEMATRIX=' + d.z + '&TILEROW=' + ty + '&TILECOL=' + txm });
  }
  return { z: d.z, ox: ox, oy: oy, liste: liste };
}
function fondCarte(b) {     // -> Promise<dataURL ou null> ; une lecture qui échoue donne null (la carte sort sans fond, jamais une page cassée)
  if (typeof document === 'undefined') return Promise.resolve(null);
  var t = tuilesCarte(b), cv = document.createElement('canvas'); cv.width = 840; cv.height = 1188;
  var g = cv.getContext('2d'); g.fillStyle = '#EEF2EF'; g.fillRect(0, 0, 840, 1188);
  var lu = 0;
  return Promise.all(t.liste.map(function (u) {
    return new Promise(function (ok) {
      var im = new Image(); im.crossOrigin = 'anonymous';
      var fin = setTimeout(function () { ok(); }, 9000);
      im.onload = function () { clearTimeout(fin); try { g.drawImage(im, Math.round(u.x * 256 - t.ox), Math.round(u.y * 256 - t.oy)); lu++; } catch (e) { } ok(); };
      im.onerror = function () { clearTimeout(fin); ok(); };
      im.src = u.url;
    });
  })).then(function () {
    if (lu < t.liste.length * 0.6) return null;
    g.fillStyle = 'rgba(255,255,255,.5)'; g.fillRect(0, 0, 840, 1188);            // plan pâle : la carte ne doit pas couvrir le texte
    try { return cv.toDataURL('image/jpeg', 0.82); } catch (e) { return null; }   // canvas « sali » par une lecture refusée : pas de fond
  }).catch(function () { return null; });
}

/* ---------------- blocs ---------------- */
function fg(x) { return esc(String(x).replace(/\u202f/g, NB)); }
function lienWeb(s, ctx) {   // « page 34 » devient un lien vers l'écran quand le dossier se lit à l'écran
  var h = esc(s);
  if (!ctx.web) return h;
  return h.replace(/pages? (\d+)/g, function (m, n) { var id = ctx.num2id && ctx.num2id[n]; return id ? '<a href="#' + id + '" data-go="' + id + '">l’écran «' + NB + esc(PUR.TOPICS[id] || id) + NB + '»</a>' : m; });
}
function bloc(b, ctx) {
  var t = (ctx.t = lienWeb);
  switch (b.t) {
    case 'note': return '<p class="note">' + t(b.texte, ctx) + '</p>';
    case 'para': return '<p>' + t(b.texte, ctx) + '</p>';
    case 'reg': return '<p class="reg"><b>' + esc(b.gras) + '</b> ' + t(b.texte, ctx) + '</p>';
    case 'grand': return '<div><div class="fig grand">' + fg(b.fig) + '</div><p class="s">' + esc(b.s) + '</p></div>';
    case 'bande': return '<div class="bande-v"><b>' + esc(b.a) + '</b><span>' + esc(b.b) + '</span></div>';
    case 'cols': return '<div class="cols n' + b.items.length + '">' + b.items.map(function (c) { return '<div class="col"><div class="fig">' + fg(c.fig) + '</div><p class="s">' + esc(c.s) + '</p><p>' + esc(c.p || '') + '</p></div>'; }).join('') + '</div>';
    case 'deux': return '<div class="deux">' + b.items.map(function (c) { return '<div class="col2"><b>' + fg(c.fig) + '</b>' + esc(c.s) + '</div>'; }).join('') + '</div>';
    case 'barre': {
      var K = b.segments.length === 4 ? [V2, V3, V4, V5] : [V2, V5], clair = function (i) { return K[i] === V2 || K[i] === V3; };
      var tot = b.segments.reduce(function (s, x) { return s + Math.max(x.v, 0); }, 0) || 1;
      return '<div><p class="bt"><b>' + esc(b.titre) + '</b></p><div class="barre">' + b.segments.map(function (s, i) { return '<i style="flex:' + (Math.max(s.v, 0.4) / tot * 100).toFixed(2) + ' 0 0;background:' + K[i] + ';color:' + (clair(i) ? '#111112' : '#fff') + ';height:30mm">' + (Math.max(s.v, 0.4) / tot * 100 < 6 ? '' : esc(s.txt)) + '</i>'; }).join('') + '</div>' + (b.segments.some(function (s) { return Math.max(s.v, 0.4) / tot * 100 < 16; })
        ? '<div class="leg" style="flex-wrap:wrap;justify-content:center;gap:1mm 7mm">' + b.segments.map(function (s, i) { return '<span style="display:inline-flex;align-items:center;gap:2mm"><i style="display:inline-block;width:4mm;height:4mm;flex:none;border:.2mm solid rgba(0,0,0,.25);background:' + K[i] + '"></i>' + esc(s.label) + (Math.max(s.v, 0.4) / tot * 100 < 6 ? ' ' + esc(s.txt) : '') + '</span>'; }).join('') + '</div></div>'      // 30/11 (restes n° 8) : un segment sous 6 % ne porte pas d'étiquette interne (écrasée contre le bord) : sa valeur passe dans la légende. Un segment trop étroit pour son étiquette : légende à pastilles, jamais deux étiquettes collées
        : '<div class="leg">' + b.segments.map(function (s) { return '<span style="flex:' + (Math.max(s.v, 0.4) / tot * 100).toFixed(2) + ' 0 0">' + esc(s.label) + '</span>'; }).join('') + '</div></div>');
    }
    case 'courbe': return courbe(b);
    case 'gammes': return '<div class="gammes' + (b.compact ? ' c' : '') + '">' + b.lignes.map(function (g) { return '<div class="gam"><div class="fig">' + fg(g.fig) + (g.unite ? '<span class="un">' + esc(g.unite) + '</span>' : '') + '</div><div><b>' + esc(g.nom) + '</b>' + (g.reste ? '<span>' + esc(g.reste) + '</span>' : '') + '<span class="pl">' + esc(g.pl) + '</span></div></div>'; }).join('') + '</div>';
    case 'grille': return '<div class="grille">' + b.cases.map(function (c) { return '<div class="ray ' + c.etat + '">' + esc(c.nom) + '</div>'; }).join('') + '<div class="lg"><span><i class="sw on"></i>' + esc(b.legende[0]) + '</span><span><i class="sw"></i>' + esc(b.legende[1]) + '</span><span><i class="sw pt"></i>' + esc(b.legende[2]) + '</span></div></div>';
    case 'rayons': {
      var mx = Math.max.apply(null, b.lignes.map(function (x) { return Math.max(x.an, 0.1); }).concat([b.repere ? b.repere.an : 0.1]));
      var rows = b.lignes.map(function (x, i) { return '<div class="eh"><div class="en"><b>' + esc(x.nom) + '</b></div><div class="eb"><div style="width:' + Math.max(Math.max(x.an, 0) / mx * 100, 1.6).toFixed(1) + '%;background:' + (i === 0 ? V5 : V4) + '"></div><span>' + esc(PUR.taux(x.an) === 'stable' ? 'stable' : PUR.taux(x.an)) + ' par an</span></div></div>'; }).join('');
      var rep = b.repere ? '<div class="eh"><div class="en"><b>Repère : médicaments remboursables</b></div><div class="eb"><div style="width:' + Math.max(Math.max(b.repere.an, 0) / mx * 100, 1.6).toFixed(1) + '%;background:#8E928F"></div><span>' + esc(PUR.taux(b.repere.an)) + ' par an</span></div></div>' : '';
      return '<div class="serre"><p class="bt"><b>Hausse annuelle moyenne de la dépense nationale, de 2019 à 2025</b></p>' + rows + rep + '</div>';
    }
    case 'hbarres': {
      var mxx = b.max || 1;
      return '<div><p class="bt"><b>' + esc(b.titre) + '</b></p>' + b.lignes.map(function (l, i) { return '<div class="eh"><div class="en"><b>' + esc(l.nom) + '</b>' + (l.sub ? '<br>' + esc(l.sub) : '') + '</div><div class="eb">' + (b.plein ? '<div style="width:' + Math.max(l.v / mxx * 100, 1.6).toFixed(1) + '%;background:' + (l.fort ? V5 : V4) + '"><b>' + esc(l.txt) + '</b></div>' : '<div style="width:' + Math.max(l.v / mxx * 70, 1.6).toFixed(1) + '%;background:' + (i === 0 ? V5 : V4) + '"></div><span>' + esc(l.txt) + '</span>') + '</div></div>'; }).join('') + '</div>';
    }
    case 'tableau': return '<div><div class="tl th">' + b.tete.map(function (x) { return '<div>' + esc(x) + '</div>'; }).join('') + '</div>' + b.lignes.map(function (r, i) { return '<div class="tl' + (i === 0 ? ' f' : '') + '">' + r.map(function (c) { return '<div><b>' + esc(c.b) + '</b>' + (c.s ? '<span>' + esc(c.s) + '</span>' : '') + '</div>'; }).join('') + '</div>'; }).join('') + '</div>';
    case 'pied': return '<div class="serre"><div class="pl2 th"><div></div>' + b.rayons.map(function (r, i) { return '<div class="' + (r === '300' ? 'on' : '') + '">' + (r === '1000' ? '1' + NB + 'km' : r + NB + 'm') + (b.minutes && b.minutes[i] ? '<small>' + b.minutes[i] + NB + 'min à pied</small>' : '') + '</div>'; }).join('') + '</div>' + b.lignes.map(function (l, i) { return '<div class="pl2' + (i === 0 ? ' f' : '') + '"><div>' + esc(l.nom) + '</div>' + b.rayons.map(function (r) { return '<div class="' + (r === '300' ? 'on' : '') + '">' + (l.d[r] != null ? l.d[r] : '–') + '</div>'; }).join('') + '</div>'; }).join('') + '</div>';
    case 'reperes': return '<div><div class="rp th"><div></div><div class="ax"><span>0</span><span>médiane</span><span>100</span></div><div>Vous</div></div>' + b.lignes.map(function (r, i) {
      return '<div class="rp' + (i === 0 ? ' f' : '') + '"><div><b>' + esc(r.libelle) + '</b><span>' + esc(r.perim) + '</span></div>' + svg(64, 8, '<line x1="1" y1="4" x2="63" y2="4" stroke="' + V2 + '" stroke-width=".8"/><line x1="32" y1="1.2" x2="32" y2="6.8" stroke="#8E928F" stroke-width=".4"/><circle cx="' + (2 + r.centile / 100 * 60).toFixed(2) + '" cy="4" r="2" fill="' + V5 + '"/>', 'Position parmi les pharmacies étudiées') + '<div>' + esc(r.valeur) + '<span>médiane : ' + esc(r.mediane) + '</span></div></div>'; }).join('') + '</div>';
    case 'quorum': return quorum(b);
    case 'regles': return '<div>' + b.lignes.map(function (l) { return '<p class="reg">' + esc(l) + '</p>'; }).join('') + (b.citation ? '<p class="cit">«' + NB + esc(b.citation.texte) + NB + '» <span>' + esc(b.citation.article) + '</span></p>' : '') + '</div>';
    case 'citations': return '<div>' + b.items.map(function (c) { return '<p class="cit">' + esc(c.texte) + (c.source ? ' <span>' + esc(c.source) + '</span>' : '') + '</p>'; }).join('') + '</div>';
    case 'questions': return '<div class="qs"><p class="s">' + esc(b.titre) + '</p>' + b.items.map(function (q) { return '<div class="qq"><i class="case"></i><span>' + esc(q.q) + '</span></div>'; }).join('') + '</div>';
    case 'coches': return b.items.map(function (c) { return '<div class="bande-v"><b>' + esc(c.q) + '</b><span class="coches">' + c.rep.map(function (r) { return '<span class="coche"><i></i>' + esc(r) + '</span>'; }).join('') + '</span></div>'; }).join('');
    case 'pda': return pda(b);
    case 'locaux': return locaux();
    case 'finances': return finances(b);
    case 'plan': return '<div class="plan">' + b.actions.map(function (a) { return '<div class="act"><i class="case"></i><div><div class="at"><b>' + esc(a.texte) + '</b><span class="pp">' + (ctx.web ? '<a href="#' + a.cle + '" data-go="' + a.cle + '">voir</a>' : 'page' + NB + a.page) + '</span></div><div class="ql"><span>Pour quand</span><u></u><span>Qui</span><u></u></div></div></div>'; }).join('') + '</div>';
    case 'sources': return '<div class="srcs">' + b.items.map(function (s) { return '<p class="p9"><b>' + esc(s.nom) + '</b> · ' + esc(s.date) + '</p>'; }).join('') + '</div>';
    case 'nsp': return '<div class="nss">' + b.items.map(function (s) { return '<div class="ns"><b>' + esc(s.t) + '</b><span>' + esc(s.x) + '</span></div>'; }).join('') + '</div>';
    case 'sommaire': return b.chapitres.map(function (c) { return '<div class="chapitre"><div class="cn"><b>' + esc(c.nom) + '</b><span>pages' + NB + c.du + ' à ' + c.au + '</span></div><div class="ci">' + c.items.map(function (i) { return '<div class="som"><span>' + (ctx.web && ctx.num2id && ctx.num2id[i.page] ? '<a href="#' + ctx.num2id[i.page] + '" data-go="' + ctx.num2id[i.page] + '">' + esc(i.texte) + '</a>' : esc(i.texte)) + '</span><span>' + i.page + '</span></div>'; }).join('') + '</div></div>'; }).join('');
    case 'fin': return b.questions.map(function (q) { return '<div class="q"><p class="s">' + esc(q.s) + '</p><p>' + esc(q.p) + '</p></div>'; }).join('') + contact(b.contact);
    case 'carte': return '';   // gérée par la page
    default: return '';
  }
}
function contact(c) {
  if (!c || !(c.interlocuteur || c.tel || c.mail || c.marque)) return '';
  var l = [c.interlocuteur && c.marque ? c.interlocuteur + ', ' + c.marque : (c.interlocuteur || c.marque), c.tel, c.mail].filter(Boolean);
  return '<div class="fincontact"><p><b>' + esc(l[0]) + '</b>' + l.slice(1).map(function (x) { return '<br>' + esc(x); }).join('') + '</p></div>';
}
function courbe(b) {
  var Wd = 174, Hd = 104, x0 = b.h2015 ? 16 : 58, x1 = 122, a0 = b.h2015 ? 2015 : b.depart.annee, a1 = b.proj.annee;
  var X = function (a) { return x0 + (a - a0) / (a1 - a0) * (x1 - x0); };
  var vs = [b.depart.v, b.proj.bas, b.proj.haut, b.proj.centre].concat(b.h2015 ? [b.h2015.v] : []), lo = Math.min.apply(null, vs), hi = Math.max.apply(null, vs);
  var Y = function (v) { return 84 - (v - lo) / ((hi - lo) || 1) * 68; };
  var o = [];
  o.push('<polygon points="' + X(b.depart.annee).toFixed(2) + ',' + Y(b.depart.v).toFixed(2) + ' ' + X(a1).toFixed(2) + ',' + Y(b.proj.haut).toFixed(2) + ' ' + X(a1).toFixed(2) + ',' + Y(b.proj.bas).toFixed(2) + '" fill="' + V2 + '"/>');
  o.push('<polyline fill="none" stroke="' + V5 + '" stroke-width=".7" stroke-dasharray="1 1.6" stroke-linecap="round" points="' + X(b.depart.annee).toFixed(2) + ',' + Y(b.depart.v).toFixed(2) + ' ' + X(a1).toFixed(2) + ',' + Y(b.proj.centre).toFixed(2) + '"/>');
  if (b.h2015) o.push('<polyline fill="none" stroke="' + V5 + '" stroke-width=".9" stroke-linejoin="round" points="' + X(2015).toFixed(2) + ',' + Y(b.h2015.v).toFixed(2) + ' ' + X(b.depart.annee).toFixed(2) + ',' + Y(b.depart.v).toFixed(2) + '"/>');
  [b.h2015 && [2015, b.h2015.v], [b.depart.annee, b.depart.v], [a1, b.proj.centre]].filter(Boolean).forEach(function (p) { o.push('<circle cx="' + X(p[0]).toFixed(2) + '" cy="' + Y(p[1]).toFixed(2) + '" r="1.5" fill="#fff" stroke="' + V5 + '" stroke-width=".7"/>'); });
  if (b.h2015) o.push(T(X(2015), Y(b.h2015.v) + 9, n0(b.h2015.v) + ' en 2015', 'middle', null, 500));
  o.push(T(X(b.depart.annee) - 4, Y(b.depart.v) - 5.5, n0(b.depart.v) + ' en ' + b.depart.annee, 'end', null, 500));
  var yc = Y(b.proj.centre);
  o.push(T(X(a1) + 4.5, yc + 1.7, a1 + ' : ' + n0(b.proj.centre), 'start', null, 500));
  o.push(T(X(a1) + 4.5, yc + 8.9, b.libelles[0], 'start'));
  [b.h2015 ? 2015 : null, b.depart.annee, a1].filter(Boolean).forEach(function (a) { o.push(T(X(a), 100, String(a), 'middle', '#5B5F5D')); });
  return svg(Wd, Hd, o.join(''), 'Habitants de la zone : évolution et projection 2028');
}
/* Étiquettes : jamais deux écrites l'une sur l'autre, jamais coupées par le bord. items = [{x, w}] ; rend [{a: ancrage, r: rangée}] (essais : milieu, fin, début ; rangée 0 puis 1…). */
function largeur(txt, size) { return String(txt).length * size * 0.6; }
function poser(items, nbRangees, largeurMax) {
  var W = largeurMax || 174, pris = [], res = [];
  items.forEach(function (it, k) {
    var ok = null, suiv = items[k + 1], prec = items[k - 1];
    var pref = suiv && suiv.x - it.x < (it.w + suiv.w) / 2 + 3 ? 'end' : prec && it.x - prec.x < (it.w + prec.w) / 2 + 3 ? 'start' : 'middle';      // deux repères voisins : le plus à gauche s'écrit vers la gauche, l'autre vers la droite
    var essais = [pref].concat(['middle', 'end', 'start'].filter(function (a) { return a !== pref; }));
    for (var r = 0; r < nbRangees && !ok; r++) essais.forEach(function (a) {
      if (ok) return;
      var x0 = a === 'middle' ? it.x - it.w / 2 : a === 'end' ? it.x - 1.5 - it.w : it.x + 1.5, x1 = x0 + it.w;
      if (x0 < 0.5 || x1 > W - 0.5) return;
      if (pris.some(function (q) { return q.r === r && x0 < q.x1 + 1 && q.x0 < x1 + 1; })) return;
      ok = { a: a, r: r, x0: x0, x1: x1 };
    });
    if (!ok) { var a2 = it.x < W / 2 ? 'start' : 'end'; ok = { a: a2, r: nbRangees - 1, x0: a2 === 'start' ? it.x : it.x - it.w, x1: a2 === 'start' ? it.x + it.w : it.x }; }
    pris.push(ok); res.push(ok);
  });
  return res;
}
function quorum(b) {
  var maxV = Math.max(b.dessus * 1.1, b.pop * 1.06, (b.borne || 0) * 1.04), G = function (v) { return 2 + v / maxV * 168; }, base = 40, o = [];
  o.push('<rect x="2" y="' + (base - 4.5) + '" width="168" height="9" fill="' + V1 + '"/><rect x="2" y="' + (base - 4.5) + '" width="' + (G(b.pop) - 2).toFixed(2) + '" height="9" fill="' + V5 + '"/>');
  if (b.borne && b.borne > b.pop) o.push('<rect x="' + G(b.pop).toFixed(2) + '" y="' + (base - 4.5) + '" width="' + (G(b.borne) - G(b.pop)).toFixed(2) + '" height="9" fill="' + V3 + '"/>');
  var reperes = [[b.dessous, b.au], [b.dessus, b.au + 1]].filter(function (m) { return m[0] != null; });
  var tx = reperes.map(function (m) { return { txt: n0(m[0]), txt2: m[1] + (m[1] > 1 ? ' pharmacies' : ' pharmacie'), x: G(m[0]) }; });
  var pl2 = poser(tx.map(function (t) { return { x: t.x, w: Math.max(largeur(t.txt, PT9), largeur(t.txt2, PT9)) }; }), 2);
  reperes.forEach(function (m, i) { var t = tx[i], dy = pl2[i].r * 11, dxl = pl2[i].a === 'end' ? -1.5 : pl2[i].a === 'start' ? 1.5 : 0; o.push('<line x1="' + t.x.toFixed(2) + '" y1="' + (base - 7) + '" x2="' + t.x.toFixed(2) + '" y2="' + (base + 7 + dy) + '" stroke="#111112" stroke-width=".6"/>' + T(t.x + dxl, base + 13 + dy, t.txt, pl2[i].a, null, 400, PT9) + T(t.x + dxl, base + 18.5 + dy, t.txt2, pl2[i].a, '#5B5F5D', 400, PT9)); });
  var xp = G(b.pop);
  o.push('<polygon points="' + xp.toFixed(2) + ',' + (base - 5.5) + ' ' + (xp - 1.6).toFixed(2) + ',' + (base - 10) + ' ' + (xp + 1.6).toFixed(2) + ',' + (base - 10) + '" fill="' + V5 + '"/>');
  var tp = 'Population 2023 : ' + n0(b.pop) + ' habitants', wp = largeur(tp, PT11);
  o.push(T(Math.min(Math.max(Math.min(xp, 130), wp + 1), 172), base - 15, tp, 'end', V5, 500, PT11));
  if (b.borne && b.borne > b.pop) { var th = 'Hypothèse « tous les logements autorisés occupés » : ' + n0(b.borne), wh = largeur(th, PT9); o.push(T(Math.min(Math.max(G(b.borne), wh + 1), 172), base - 25, th, 'end', V4, 500, PT9)); }
  return svg(174, pl2.some(function (q) { return q.r > 0; }) ? 74 : 62, o.join(''), 'Population de la commune face aux seuils de la loi');
}
function pda(b) {
  var vals = [b.p5, b.p10, b.p15, b.haut].filter(function (x) { return typeof x === 'number'; }), mx = Math.max.apply(null, vals.concat([1])) * 1.06, G = function (v) { return 2 + v / mx * 168; }, o = ['<rect x="2" y="17" width="168" height="8" fill="' + V1 + '"/>'];
  var gr = [];      // une étiquette par valeur : trois zones égales (0, 0, 0) ne donnent qu'une étiquette « 0 à 5, 10 et 15 min »
  [[b.p5, 5], [b.p10, 10], [b.p15, 15]].forEach(function (m) { if (typeof m[0] !== 'number') return; var e = gr.filter(function (g) { return g.v === m[0]; })[0]; if (e) e.mins.push(m[1]); else gr.push({ v: m[0], mins: [m[1]] }); });
  var lab = gr.map(function (g) { return { v: g.v, x: G(g.v), txt: n0(g.v) + ' à ' + g.mins.join(', ').replace(/, ([^,]*)$/, ' et $1') + NB + 'min' }; });
  var pos = poser(lab.map(function (l) { return { x: l.x, w: largeur(l.txt, PT9) }; }), 2);
  lab.forEach(function (l, i) { var ry = pos[i].r === 0 ? 5 : 11.5; o.push('<line x1="' + l.x.toFixed(2) + '" y1="' + (ry + 2) + '" x2="' + l.x.toFixed(2) + '" y2="29" stroke="' + V5 + '" stroke-width=".9"/>' + T(l.x + (pos[i].a === 'end' ? -1.5 : pos[i].a === 'start' ? 1.5 : 0), ry, l.txt, pos[i].a, null, 400, PT9)); });
  if (typeof b.bas === 'number' && typeof b.haut === 'number') { var tr = 'repères publiés : de ' + n0(b.bas) + ' à environ ' + n0(b.haut), xm = (G(b.bas) + G(b.haut)) / 2, wr = largeur(tr, PT9), xt = Math.min(Math.max(xm, wr / 2 + 1), 173 - wr / 2); o.push('<path d="M' + G(b.bas).toFixed(2) + ' 33 V36 H' + G(b.haut).toFixed(2) + ' V33" fill="none" stroke="' + V4 + '" stroke-width=".6"/>' + T(xt, 42.5, tr, 'middle', V4, 500, PT9)); }
  return svg(174, 47, o.join(''), 'Places d’EHPAD et repères publiés sur la préparation automatisée des doses');
}
function locaux() {
  var boite = function (x, w, t1, t2, plein) { var f = plein ? V5 : '#fff', tc = plein ? '#fff' : '#111112'; return '<rect x="' + x + '" y="4" width="' + w + '" height="28" fill="' + f + '" stroke="' + V5 + '" stroke-width=".6"/>' + (t2 ? T(x + w / 2, 16, t1, 'middle', tc, 500) + T(x + w / 2, 22.6, t2, 'middle', tc, 500) : T(x + w / 2, 20.5, t1, 'middle', tc, 500)); };
  var o = [boite(0, 42, 'Espace client'), boite(62, 52, 'Espace de', 'confidentialité', true), boite(134, 40, 'Médicaments')];
  o.push('<line x1="42" y1="18" x2="58.5" y2="18" stroke="' + V5 + '" stroke-width=".8"/><polygon points="62,18 57.5,15.6 57.5,20.4" fill="' + V5 + '"/><line x1="114" y1="18" x2="134" y2="18" stroke="#8E928F" stroke-width=".8" stroke-dasharray="2 1.6"/><line x1="121.5" y1="14.5" x2="126.5" y2="21.5" stroke="#111112" stroke-width=".9"/><line x1="126.5" y1="14.5" x2="121.5" y2="21.5" stroke="#111112" stroke-width=".9"/>' + T(124, 39, 'aucun accès', 'middle', null, 400, PT9));
  return svg(174, 42, o.join(''), 'Espace client, espace de confidentialité, médicaments sans accès');
}
function finances(b) {
  var ans = [], a; for (a = b.a0; a <= b.a1; a++) ans.push(a);
  var n = ans.length, dx = 168 / n, par = {}; b.annees.forEach(function (x) { par[x.an] = x; });
  var CAP = 300, bw = Math.min(10, dx * .6), ET = '#5B5F5D', GR = '#8E928F';
  var rpos = Math.max.apply(null, b.annees.map(function (x) { return Math.max(x.res, 0); }).concat([0])), rneg = Math.max.apply(null, b.annees.map(function (x) { return Math.max(-x.res, 0); }).concat([0]));
  var Hres = 38, sc = Hres / ((rpos + rneg) || 1), top = 15, y0 = top + rpos * sc;
  var o = [T(2, 6, 'Résultat net (en milliers d’euros)', 'start', null, 500, PT11)];
  ans.forEach(function (an, i) {
    var cx = 2 + dx * i + dx / 2, c = par[an];
    if (c) { var hh = Math.abs(c.res) * sc, neg = c.res < 0; o.push('<rect x="' + (cx - bw / 2).toFixed(2) + '" y="' + (neg ? y0 : y0 - hh).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + Math.max(hh, .4).toFixed(2) + '" fill="' + (neg ? GR : V5) + '"/>' + T(cx, neg ? y0 + hh + 4 : y0 - hh - 1.8, n0(c.res / 1000), 'middle', null, 400, PT9)); }
    else o.push('<rect x="' + (cx - bw / 2).toFixed(2) + '" y="' + (y0 - 6) + '" width="' + bw.toFixed(2) + '" height="6" fill="none" stroke="' + GR + '" stroke-width=".4" stroke-dasharray="1 1"/>' + T(cx, y0 - 8, 'non publié', 'middle', ET, 400, PT9 * .8));
    o.push(T(cx, top + Hres + 9, String(an), 'middle', ET, 400, PT9));       // les années sont écrites sous tout le graphique, jamais dans une barre
  });
  o.push('<line x1="2" y1="' + y0.toFixed(2) + '" x2="170" y2="' + y0.toFixed(2) + '" stroke="' + GR + '" stroke-width=".3"/>');
  var ys = top + Hres + 24, y1 = ys + 52, emax = CAP, hs = 34;
  var coupe = b.annees.some(function (x) { return x.dette != null && x.dette > CAP; });
  o.push(T(2, ys, 'Taux d’endettement publié (en %)', 'start', null, 500, PT11));
  if (coupe) o.push(T(2, ys + 5.2, 'Barres coupées à ' + CAP + ' % : la valeur écrite est la valeur publiée.', 'start', ET, 400, PT9));
  ans.forEach(function (an, i) {
    var cx = 2 + dx * i + dx / 2, c = par[an], d = c ? c.dette : null;
    if (c && d != null && d >= 0) {
      var hh = Math.min(d, emax) / emax * hs, xx = cx - bw / 2;
      o.push('<rect x="' + xx.toFixed(2) + '" y="' + (y1 - hh).toFixed(2) + '" width="' + bw.toFixed(2) + '" height="' + Math.max(hh, .4).toFixed(2) + '" fill="' + V4 + '"/>' + T(cx, y1 - hh - 1.8, n0(d), 'middle', null, 400, PT9));
      if (d > emax) o.push('<line x1="' + (xx - .6).toFixed(2) + '" y1="' + (y1 - hh + 5).toFixed(2) + '" x2="' + (xx + bw + .6).toFixed(2) + '" y2="' + (y1 - hh + 3).toFixed(2) + '" stroke="#fff" stroke-width="1.1"/>');
    } else if (c && d != null) o.push('<rect x="' + (cx - bw / 2).toFixed(2) + '" y="' + (y1 - 6) + '" width="' + bw.toFixed(2) + '" height="6" fill="none" stroke="' + GR + '" stroke-width=".4" stroke-dasharray="1 1"/>' + T(cx, y1 - 8, 'négatif', 'middle', ET, 400, PT9 * .8));
    else o.push('<rect x="' + (cx - bw / 2).toFixed(2) + '" y="' + (y1 - 6) + '" width="' + bw.toFixed(2) + '" height="6" fill="none" stroke="' + GR + '" stroke-width=".4" stroke-dasharray="1 1"/>' + T(cx, y1 - 8, 'non publié', 'middle', ET, 400, PT9 * .8));
    o.push(T(cx, y1 + 5, String(an), 'middle', ET, 400, PT9));
  });
  o.push('<line x1="2" y1="' + y1 + '" x2="170" y2="' + y1 + '" stroke="' + GR + '" stroke-width=".3"/>');
  return svg(174, y1 + 9, o.join(''), 'Résultat net et taux d’endettement par exercice');
}

/* ---------------- carte : points et étiquettes ---------------- */
function carteHtml(b, ctx, fond) {
  var d = dispositionCarte(b), o = [], poses = [[CX - 44, CY - 5, CX + 6, CY + 5]], nommees = 0, web = ctx.web, mm = function (x, y) { return web ? 'left:' + (x / 210 * 100).toFixed(2) + '%;top:' + (y / 297 * 100).toFixed(2) + '%' : 'left:' + x.toFixed(1) + 'mm;top:' + y.toFixed(1) + 'mm'; };
  var kmParMm = 156543.03392 * Math.cos(b.centre.lat * Math.PI / 180) / Math.pow(2, d.z) * PXMM / 1000, ech = null, anneaux = false;
  if (!web) {
    /* Échelle À PIED (Will, 03/12/2026) : cercles de 5, 10 et 15 minutes de marche (PUR.MARCHE_KMH, à vol d'oiseau) ; dessinés seulement s'ils se lisent */
    var rr = [5, 10, 15].map(function (m) { return PUR.MARCHE_KMH * m / 60 / kmParMm; });
    if (rr[0] >= 2.5) {
      anneaux = true;
      o.push('<svg class="rappel anneaux" viewBox="0 0 210 297">' + rr.map(function (r, i) { return '<circle cx="' + CX + '" cy="' + CY + '" r="' + r.toFixed(2) + '"/>' + (r >= 9 ? '<text x="' + CX + '" y="' + (CY - r - 1.2).toFixed(2) + '">' + (5 * (i + 1)) + NB + 'min à pied</text>' : ''); }).join('') + '</svg>');
    }
    var cible = 32 * kmParMm, pas = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50].filter(function (x) { return x <= cible; }).pop() || 0.1;
    ech = { km: pas, mm: pas / kmParMm };
  }
  o.push('<i class="dot ph" style="' + mm(CX, CY) + '"></i>');
  if (!web) o.push('<div class="lab l moi" style="' + mm(CX, CY) + '"><b>Votre pharmacie</b></div>');
  d.vus.forEach(function (v, i) {
    o.push((web ? '<button type="button" class="dot v pt-carte' + (v.p.a_confirmer ? ' conf' : '') + '" data-fiche="' + i + '" aria-label="' + esc(v.p.nom) + '"' : '<i class="dot v' + (v.p.a_confirmer ? ' conf' : '') + '"') + ' style="' + mm(v.x, v.y) + '"' + (web ? '></button>' : '></i>'));
    if (web) return;
    if (i >= N_NOMMEES) return;     // carte dense : seules les plus proches portent une étiquette, les autres sont des points
    var nom = v.p.nom.replace('Grande Pharmacie', 'Grande Ph.'), larg = 1.75 * nom.length + 5, haut = 6, done = false;
    var essais = []; [0, -7, 7, -13, 13, -19, 19].forEach(function (dy) { ['l', 'r'].forEach(function (c) { essais.push([dy, c]); }); });
    for (var k = 0; k < essais.length && !done; k++) {
      var dy = essais[k][0], c = essais[k][1], bx0 = c === 'l' ? v.x - 5 - larg : v.x + 5, by0 = v.y + dy - haut / 2, bx1 = bx0 + larg, by1 = by0 + haut;
      if (bx0 > 4 && bx1 < 206 && !poses.some(function (q) { return bx0 < q[2] && q[0] < bx1 && by0 < q[3] && q[1] < by1; })) {
        poses.push([bx0, by0, bx1, by1]); done = true; nommees++;
        o.push('<div class="lab ' + c + '" style="' + mm(v.x, v.y + dy) + '"><b>' + esc(nom) + '</b></div>');
        if (dy) o.push('<svg class="rappel" viewBox="0 0 210 297"><line x1="' + v.x.toFixed(1) + '" y1="' + v.y.toFixed(1) + '" x2="' + (v.x + (c === 'l' ? -5 : 5)).toFixed(1) + '" y2="' + (v.y + dy).toFixed(1) + '"/></svg>');
      }
    }
  });
  var hors = d.hors.slice(0, 6).map(function (v) { return esc(v.p.nom) + ' (' + PUR.n1(v.p.km) + NB + 'km)'; });
  if (d.hors.length > 6) hors.push('et ' + n0(d.hors.length - 6) + ' autres');
  return { svgs: o.join(''), hors: hors, nbHors: d.hors.length, vus: d.vus, nommees: nommees, fond: fond, ech: ech, anneaux: anneaux };
}

/* ---------------- pages ---------------- */
function piedHtml(p) { return '<div class="pied"><span>' + esc(p.nom) + '</span><span>' + p.num + ' / ' + p.total + '</span></div>'; }
function pageHtml(p, ctx) {
  var id = 'p' + p.num, c = ctx.web ? '' : '';
  if (p.id === 'couverture') {
    var b = p.contenus[0];
    return '<section id="' + id + '" data-id="' + p.id + '" class="page sombre"><div class="lumv"></div><img class="couv-logo" src="' + (ctx.logoBlanc || '') + '" alt="' + esc(b.marque || 'Phirst') + '"><div class="couv"><p>' + esc(b.date) + '</p><h1>' + esc(b.nom) + '</h1><p>' + esc(b.adresse) + '</p></div>' + piedHtml(p) + '</section>';
  }
  if (p.id === 'carte' && p.contenus[0] && p.contenus[0].t === 'carte') {
    var cb = p.contenus[0], cr = carteHtml(cb, ctx, ctx.fonds && ctx.fonds.carte);
    var fd = cr.fond ? 'background-image:url(' + cr.fond + ')' : '';
    if (ctx.web) return '<section id="' + id + '" data-id="' + p.id + '" class="page pleine webcarte"><h1>' + esc(p.titre) + '</h1><div class="corps"><div class="carte-fond" style="' + fd + '">' + cr.svgs + '</div><div id="fiche-carte" class="fiche" aria-live="polite">Touchez un point pour lire la fiche de la pharmacie.</div>' + (cr.hors.length ? '<p class="note">Hors carte, à vol d’oiseau : ' + cr.hors.join(', ') + '.</p>' : '') + '</div></section>';
    return '<section id="' + id + '" data-id="' + p.id + '" class="page pleine"><div class="carte-fond" style="' + fd + '"></div>' + cr.svgs + '<div class="carte-titre"><h1>' + esc(p.titre) + '</h1></div><div class="carte-bas">' + (cr.ech ? '<span class="echelle"><svg viewBox="0 0 ' + cr.ech.mm.toFixed(2) + ' 3" style="width:' + cr.ech.mm.toFixed(2) + 'mm;height:3mm" aria-hidden="true"><path d="M.2 .4V2.6H' + (cr.ech.mm - .2).toFixed(2) + 'V.4"/></svg><b>' + esc(cr.ech.km < 1 ? PUR.n0(cr.ech.km * 1000) + NB + 'm' : PUR.n0(cr.ech.km) + NB + 'km') + '</b> ' + esc(PUR.dureePied(cr.ech.km)) + '</span>' : '') + (cb.points.length === 1 && cr.nommees === 1 ? 'La pharmacie voisine est nommée sur la carte.' : cr.nommees >= cb.points.length ? 'Les ' + esc(n0(cr.nommees)) + ' pharmacies voisines sont nommées sur la carte.' : esc(n0(cb.points.length)) + ' pharmacies voisines : ' + esc(n0(cr.nommees)) + ' nommées sur la carte' + (cr.vus.length - cr.nommees > 0 ? ', ' + esc(n0(cr.vus.length - cr.nommees)) + (cr.vus.length - cr.nommees === 1 ? ' simple point' : ' simples points') : '') + (cr.nbHors > 0 ? ', ' + esc(n0(cr.nbHors)) + ' hors carte' : '') + '.') + ' Distances à vol d’oiseau.' + (cr.anneaux ? ' Cercles : 5, 10 et 15' + NB + 'minutes à pied (' + PUR.MARCHE_KMH + NB + 'km/h).' : cr.ech ? ' À cette échelle, 15' + NB + 'minutes à pied (1' + NB + 'km) ne se dessinent pas.' : '') + (cr.hors.length ? ' Hors carte : ' + cr.hors.join(', ') + '.' : '') + '</div>' + (cr.fond ? '<span class="ign">© IGN</span>' : '') + (p.chapitre ? '<div class="chap">' + esc(p.chapitre) + '</div>' : '') + piedHtml(p) + '</section>';
  }
  var corps = p.contenus.map(function (b) { return bloc(b, ctx); }).join('');
  return '<section id="' + id + '" data-id="' + p.id + '" class="page' + (p.sombre ? ' sombre' : '') + '">' + (p.sombre ? '<div class="lumv"></div>' : '<div class="lum"></div>') + (p.chapitre ? '<div class="chap">' + esc(p.chapitre) + '</div>' : '') + '<h1>' + esc(p.titre) + '</h1><div class="corps' + (p.dense ? ' dense' : '') + '">' + corps + '</div>' + piedHtml(p) + '</section>';
}
function fontFace(res) { return res && res.font ? '@font-face{font-family:\'DM Sans\';src:url(' + res.font + ') format(\'woff2\');font-weight:100 1000;font-style:normal}' : ''; }

/* le document A4 complet : pages(...) calculées avec zone '10' */
function htmlPdf(pages, marque, res) {
  res = res || {};
  var ctx = { web: false, logoBlanc: logoBlanc(), fonds: { carte: res.carte || null } };
  var nom = pages.length ? pages[0].nom : '';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Étude de zone · ' + esc(nom) + '</title><style>' + fontFace(res) + (res.css || '') + '</style></head><body>' + pages.map(function (p) { return pageHtml(p, ctx); }).join('') + '</body></html>';
}

/* ---------------- version à cliquer ---------------- */
var CSS_WEB = [
  'body.web{background:#F4F6F5;color:#111112;font:400 16px/1.5 \'DM Sans\',system-ui,sans-serif;overflow-x:hidden}',
  '.web .haut{position:sticky;top:0;z-index:20;background:#052E26;color:#fff;display:flex;flex-wrap:wrap;align-items:center;gap:10px 18px;padding:10px 18px}',
  '.web .haut b{font-weight:500;font-size:16px}.web .haut .ou{font-size:13px;color:#BCD2C8;flex:1 1 200px}',
  '.web .seg{display:flex;gap:0;border:1px solid #7FA898;border-radius:4px;overflow:hidden}.web .seg button{background:none;color:#fff;border:0;font:inherit;font-size:14px;padding:8px 14px;cursor:pointer;min-height:40px}.web .seg button[aria-pressed="true"]{background:#fff;color:#052E26;font-weight:500}',
  '.web .burger{background:none;color:#fff;border:1px solid #7FA898;border-radius:4px;font:inherit;font-size:14px;padding:8px 12px;cursor:pointer;min-height:40px}',
  '.web .cadre{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:calc(100vh - 60px)}',
  '.web .rail{background:#fff;border-right:1px solid #D9D5D0;padding:14px 12px;position:sticky;top:60px;align-self:start;max-height:calc(100vh - 60px);overflow:auto}',
  '.web .rail h2{font-size:12px;font-weight:500;color:#5B5F5D;margin:14px 0 4px;letter-spacing:.02em}.web .rail a{display:block;padding:6px 8px;color:#111112;text-decoration:none;font-size:14px;border-radius:3px;line-height:1.3}.web .rail a.on{background:#E1EBE7;color:#052E26;font-weight:500}',
  '.web main{min-width:0;padding:26px clamp(14px,4vw,48px) 70px;max-width:980px}',
  '.web .ecran{display:none}.web .ecran.on{display:block}',
  '.web .v>h1{font-size:clamp(26px,4.4vw,42px);line-height:1.1;margin-bottom:22px}',
  '.web .corps{display:flex;flex-direction:column;gap:22px}',
  '.web .cols{grid-template-columns:repeat(auto-fit,minmax(210px,1fr))}.web .cols .fig{font-size:clamp(30px,5vw,40px)}.web .fig.grand{font-size:clamp(52px,12vw,92px)}',
  '.web .note{font-size:13px;color:#5B5F5D}.web .deux{grid-template-columns:repeat(auto-fit,minmax(220px,1fr))}.web .col2{font-size:15px}',
  '.web .chap{display:none}.web .sv{width:100%;height:auto}',
  '.web .gam{grid-template-columns:minmax(120px,200px) 1fr}.web .gam .fig{font-size:clamp(26px,5vw,34px)}.web .gam span,.web .gam .pl{font-size:14px}',
  '.web .grille{grid-template-columns:repeat(auto-fill,minmax(150px,1fr))}.web .lg{grid-column:1 / -1;flex-direction:row;flex-wrap:wrap;gap:14px;font-size:13px}',
  '.web .eh{grid-template-columns:minmax(120px,230px) 1fr}.web .en,.web .eb span,.web .eb div{font-size:14px}',
  '.web .tl{grid-template-columns:minmax(80px,2fr) 56px minmax(60px,1.2fr) minmax(80px,1.5fr);font-size:13px;gap:6px}.web .tl span,.web .tl.th{font-size:12px}',
  '.web .pl2{grid-template-columns:1fr repeat(4,minmax(42px,70px));font-size:15px}.web .pl2 div:first-child{font-size:14px}',
  '.web .rp{grid-template-columns:minmax(120px,1.4fr) minmax(120px,1fr) 90px;font-size:14px}.web .rp span{font-size:12px}',
  '.web .reg,.web .cit,.web .corps p{font-size:15px}.web .cit span,.web .p9,.web .ns b,.web .ns span{font-size:13px}',
  '.web .srcs,.web .nss,.web .ci{grid-template-columns:repeat(auto-fit,minmax(260px,1fr))}.web .chapitre{grid-template-columns:1fr}',
  '.web .som{font-size:14px}.web .som a,.web .pp a,.web .corps a{color:#2F6B58}',
  '.web .barre i{font-size:13px;height:60px!important}.web .leg span{font-size:12px;white-space:normal}',
  '.web .bande-v{border-radius:2px}.web .q{border-top:1px solid #2F5A4D;padding:14px 0}.web .sombre,.web .ecran.sombre{color:#111112}',
  '.web .ecran.sombre>h1{color:#111112}.web .ecran.sombre .corps .q{border-top:1px solid #BCD2C8}.web .ecran.sombre .corps .q p{color:#3d4240}',
  '.web .case{cursor:pointer;width:24px;height:24px}.web .case.ok{background:#052E26;box-shadow:inset 0 0 0 4px #fff}',
  '.web .act{grid-template-columns:30px 1fr}.web .at{font-size:15px;flex-wrap:wrap}.web .ql{font-size:13px}.web .ql u{height:20px}',
  '.web .carte-fond{position:relative;width:100%;max-width:460px;aspect-ratio:210/297;background-size:100% 100%;background-color:#EEF2EF}',
  '.web .dot.ph{width:20px;height:20px;border-width:5px}.web .dot.v{width:22px;height:22px;padding:0;cursor:pointer}.web .dot.v.sel{background:#2F6B58}',
  '.web .fiche{background:#fff;border-top:2px solid #052E26;padding:12px 14px;font-size:14px;line-height:1.45}.web .pleine .corps{display:flex}',
  '.web .nav{display:flex;justify-content:space-between;gap:10px;margin-top:30px}.web .nav button{background:#fff;border:1px solid #052E26;color:#052E26;font:inherit;font-size:14px;padding:10px 14px;cursor:pointer;min-height:44px;border-radius:3px;max-width:48%;text-align:left}.web .nav button:disabled{opacity:.35;cursor:default}',
  '.web .v{display:none}.web[data-z="5"] .v[data-zs~="5"],.web[data-z="10"] .v[data-zs~="10"],.web[data-z="15"] .v[data-zs~="15"]{display:block}',
  '.web .zonebandeau{background:#E1EBE7;color:#052E26;font-size:13px;padding:10px 12px;margin-bottom:14px;border-top:2px solid #052E26}',
  '@media (max-width:820px){.web .cadre{grid-template-columns:minmax(0,1fr)}.web .rail{display:none;position:fixed;inset:60px 0 0 0;max-height:none;z-index:30}.web.navopen .rail{display:block}.web .burger{display:inline-block}}',
  '@media (min-width:821px){.web .burger{display:none}}',
  '@media print{.web .haut,.web .rail,.web .nav{display:none}.web .cadre{display:block}.web .ecran{display:block;break-after:page}.web .v{display:none}.web[data-z="10"] .v[data-zs~="10"]{display:block}}'
].join('\n');
var JS_WEB = '(function(){var D=document,B=D.body,E=[].slice.call(D.querySelectorAll(".ecran")),cur=0,mem={};' +
  'function $(s,r){return (r||D).querySelector(s)}function $$(s,r){return [].slice.call((r||D).querySelectorAll(s))}' +
  'function show(i,h){cur=Math.max(0,Math.min(E.length-1,i));E.forEach(function(e,k){e.classList.toggle("on",k===cur)});$$(".rail a").forEach(function(a){var on=a.getAttribute("data-go")===E[cur].id;a.classList.toggle("on",on);if(on)a.setAttribute("aria-current","page");else a.removeAttribute("aria-current")});' +
  '$("#ou").textContent=(cur+1)+" sur "+E.length+" · "+E[cur].getAttribute("data-titre");$("#prec").disabled=cur===0;$("#suiv").disabled=cur===E.length-1;B.classList.remove("navopen");if(h!==false){try{history.replaceState(null,"","#"+E[cur].id)}catch(x){}}window.scrollTo(0,0)}' +
  'function go(id){for(var i=0;i<E.length;i++)if(E[i].id===id){show(i);return}}' +
  'D.addEventListener("click",function(ev){var t=ev.target,a=t.closest&&t.closest("[data-go]");if(a){ev.preventDefault();go(a.getAttribute("data-go"));return}' +
  'a=t.closest&&t.closest("[data-z]");if(a&&a.closest(".seg")){B.setAttribute("data-z",a.getAttribute("data-z"));$$(".seg button").forEach(function(b){b.setAttribute("aria-pressed",b===a?"true":"false")});return}' +
  'a=t.closest&&t.closest(".case");if(a&&a.closest(".act")){a.classList.toggle("ok");a.setAttribute("aria-checked",a.classList.contains("ok")?"true":"false");return}' +
  'a=t.closest&&t.closest("[data-fiche]");if(a){var v=a.closest(".v")||D,f=$("#fiche-carte",v);var src=$$(".fichedata",v)[+a.getAttribute("data-fiche")];if(f&&src){f.innerHTML=src.innerHTML;$$(".dot.v",v).forEach(function(d){d.classList.toggle("sel",d===a)})}return}});' +
  '$("#prec").addEventListener("click",function(){show(cur-1)});$("#suiv").addEventListener("click",function(){show(cur+1)});$("#burger").addEventListener("click",function(){B.classList.toggle("navopen")});' +
  'D.addEventListener("keydown",function(ev){var n=ev.target&&ev.target.tagName;if(n==="INPUT"||n==="TEXTAREA"||ev.metaKey||ev.ctrlKey||ev.altKey)return;if(ev.key==="ArrowRight")show(cur+1);else if(ev.key==="ArrowLeft")show(cur-1);else if(ev.key==="Escape")B.classList.remove("navopen")});' +
  'window.addEventListener("hashchange",function(){var id=location.hash.slice(1);if(id)go(id)});var h=location.hash.slice(1);if(h)go(h);else show(0,false);' +
  '$$(".case").forEach(function(c){c.setAttribute("role","checkbox");c.setAttribute("tabindex","0");c.setAttribute("aria-checked","false");c.addEventListener("keydown",function(ev){if(ev.key===" "||ev.key==="Enter"){ev.preventDefault();c.click()}})})})();';

function slug(s) { return String(s || 'etude').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50) || 'etude'; }
/* pagesParZone = { '5': pages, '10': pages, '15': pages } (calculées par PUR.pages avec opts.zone) */
function htmlCliquer(pagesParZone, marque, res) {
  res = res || {};
  var P10 = pagesParZone['10'] || pagesParZone[Object.keys(pagesParZone)[0]], zs = Object.keys(pagesParZone);
  var ordre = P10.map(function (p) { return p.id; });
  var ctxBase = { web: true, logoBlanc: logoBlanc() };
  var rail = '', ecrans = '', chapActuel = null, titres = {};
  P10.forEach(function (p) { titres[p.id] = PUR.TOPICS[p.id] || p.titre; });
  P10.forEach(function (p) {
    if (p.id === 'sommaire') return;
    var ch = p.chapitre || (p.id === 'couverture' ? '' : 'Pour commencer');
    if (p.id !== 'couverture' && ch !== chapActuel) { rail += '<h2>' + esc(ch) + '</h2>'; chapActuel = ch; }
    rail += '<a href="#' + p.id + '" data-go="' + p.id + '">' + esc(p.id === 'couverture' ? 'Début' : titres[p.id]) + '</a>';
  });
  P10 = P10.filter(function (p) { return p.id !== 'sommaire'; });
  var ids = P10.map(function (p) { return p.id; });
  P10.forEach(function (p) {
    var variantes = [];                                            // groupes de zones qui donnent exactement les mêmes pages
    zs.forEach(function (z) {
      var q = (pagesParZone[z] || []).filter(function (x) { return x.id === p.id; })[0]; if (!q) return;
      var cle = JSON.stringify(q.contenus) + q.titre, g = variantes.filter(function (v) { return v.cle === cle; })[0];
      if (g) g.zs.push(z); else variantes.push({ cle: cle, zs: [z], p: q, zone: z });
    });
    var manque = zs.filter(function (z) { return !variantes.some(function (v) { return v.zs.indexOf(z) >= 0; }); });
    if (manque.length) variantes.push({ cle: 'vide', zs: manque, zone: manque[0], p: { id: p.id, chapitre: p.chapitre, nom: p.nom, num: p.num, total: p.total, titre: titres[p.id], donnees: [], contenus: [{ t: 'para', texte: 'Ce sujet n’est pas calculé à cette distance : aucun habitant n’y est recensé, ou l’étude n’a pas de donnée à ce niveau. Choisissez une autre distance en haut de l’écran.' }] } });
    var corps = variantes.map(function (v) {
      var n2i = {}; (pagesParZone[v.zone] || []).forEach(function (x) { n2i[x.num] = x.id; });
      var ctx = { web: true, logoBlanc: ctxBase.logoBlanc, num2id: n2i, fonds: { carte: res.carte && res.carte[v.zone] || null } };
      var zonal = variantes.length > 1;
      var h = pageHtml(v.p, ctx);
      h = h.replace(/^<section[^>]*>/, '').replace(/<\/section>$/, '').replace(/<div class="(?:lum|lumv)"><\/div>/, '').replace(/<div class="pied">.*?<\/div>$/, '').replace(/<div class="pied">.*$/, '');
      if (p.id === 'couverture') h = '<h1>' + esc(v.p.contenus[0].nom) + '</h1><div class="corps"><p>' + esc(v.p.contenus[0].date) + '</p><p>' + esc(v.p.contenus[0].adresse) + '</p><p class="note">Choisissez la distance en haut de l’écran : 5, 10 ou 15 minutes de trajet en voiture. Les flèches du clavier changent d’écran.</p></div>';
      if (p.id === 'carte' && v.p.contenus[0].t === 'carte') { var cb = v.p.contenus[0], cr = carteHtml(cb, ctx, ctx.fonds.carte); h = h.replace(/<h1>.*?<\/h1>/, '<h1>' + esc(v.p.titre) + '</h1>'); h += '<div style="display:none">' + cr.vus.map(function (vv) { var q = vv.p; return '<div class="fichedata"><b>' + esc(q.nom) + '</b><br>' + esc(q.commune) + ' · à ' + PUR.n1(q.km) + NB + 'km à vol d’oiseau · ' + q.min + NB + 'minutes en voiture' + (q.a_confirmer ? ' · existence à confirmer' : '') + '</div>'; }).join('') + '</div>'; }
      return '<div class="v" data-zs="' + v.zs.join(' ') + '">' + (zonal && ['evolution', 'marche', 'revenus'].indexOf(p.id) < 0 ? '' : '') + h + '</div>';
    }).join('');
    if (['evolution', 'marche', 'rayons', 'naturelle', 'fermeture', 'quorum'].indexOf(p.id) >= 0) corps = '<p class="zonebandeau">Ce sujet est calculé pour la zone de 10' + NB + 'minutes ou pour la commune : le choix de distance ne le change pas.</p>' + corps;
    ecrans += '<section class="ecran' + (p.sombre && p.id !== 'couverture' ? ' sombre' : '') + '" id="' + p.id + '" data-titre="' + esc(titres[p.id]) + '">' + corps + '</section>';
  });
  var nom = P10.length ? P10[0].nom : '';
  return '<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Étude de zone · ' + esc(nom) + '</title><style>' + fontFace(res) + (res.css || '') + '\n' + CSS_WEB + '</style></head>' +
    '<body class="web" data-z="10"><div class="haut"><button type="button" class="burger" id="burger" aria-label="Ouvrir le sommaire">Sommaire</button><b>' + esc(nom) + '</b><span class="ou" id="ou"></span>' +
    '<div class="seg" role="group" aria-label="Distance en voiture"><button type="button" data-z="5" aria-pressed="false">5 min</button><button type="button" data-z="10" aria-pressed="true">10 min</button><button type="button" data-z="15" aria-pressed="false">15 min</button></div></div>' +
    '<div class="cadre"><nav class="rail" aria-label="Sommaire">' + rail + '</nav><main>' + ecrans + '<div class="nav"><button type="button" id="prec">← Précédent</button><button type="button" id="suiv">Suivant →</button></div></main></div><script>' + JS_WEB + '</script></body></html>';
}

/* ---------------- ressources et gestes ---------------- */
var cache = {};
function dossierScript() { return SCRIPT ? SCRIPT.replace(/[?#].*$/, '').replace(/[^/]*$/, '') : ''; }
function jetonScript() { var m = /\?[^#]*/.exec(SCRIPT); return m ? m[0] : ''; }
function lireTexte(u) { return fetch(u, { cache: 'force-cache' }).then(function (r) { if (!r.ok) throw new Error(u); return r.text(); }); }
function lireDataUrl(u) { return fetch(u).then(function (r) { if (!r.ok) throw new Error(u); return r.blob(); }).then(function (b) { return new Promise(function (ok, ko) { var f = new FileReader(); f.onload = function () { ok(f.result); }; f.onerror = ko; f.readAsDataURL(b); }); }); }
function ressources(base) {
  base = base == null ? dossierScript() : base;
  if (cache[base]) return cache[base];
  cache[base] = Promise.all([lireTexte(base + 'phirst-dossier.css' + jetonScript()).catch(function () { return ''; }), lireDataUrl(base + '../../crm/v2/hab/dmsans.woff2').catch(function () { return null; })]).then(function (r) { return { css: r[0], font: r[1] }; });
  return cache[base];
}
function pret(etude) { return PUR.pret(etude); }
function pagesDe(etude, marque, zone) { return PUR.pages(etude, marque, { zone: zone }); }
/* fabrique les deux documents (utilisé par les deux boutons et par le banc) */
function fabriquer(etude, marque, opts) {
  opts = opts || {};
  return ressources(opts.base).then(function (res) {
    var pdfPages = pagesDe(etude, marque, '10'), fonds = {};
    var cartePdf = pdfPages.filter(function (p) { return p.id === 'carte'; })[0];
    var r = { css: res.css, font: res.font, carte: null };
    var attente = Promise.resolve();
    if (cartePdf && opts.fond !== false) attente = fondCarte(cartePdf.contenus[0]).then(function (u) { r.carte = u; });
    return attente.then(function () {
      var out = { pdf: htmlPdf(pdfPages, marque, r), pagesPdf: pdfPages, fondCarte: !!r.carte };
      if (!opts.pdfSeulement) {
        var par = { '10': pdfPages }; par['5'] = pagesDe(etude, marque, '5'); par['15'] = pagesDe(etude, marque, '15');
        var cartes = { '10': r.carte }, suite = Promise.resolve();
        ['5', '15'].forEach(function (z) { var c = par[z].filter(function (p) { return p.id === 'carte'; })[0]; if (c && opts.fond !== false) suite = suite.then(function () { return fondCarte(c.contenus[0]); }).then(function (u) { cartes[z] = u; }); });
        return suite.then(function () { out.cliquer = htmlCliquer(par, marque, { css: res.css, font: res.font, carte: cartes }); return out; });
      }
      return out;
    });
  });
}
function ouvrirPdf(etude, marque) {
  if (!pret(etude)) return Promise.reject(new Error(PUR.horsHexagone(etude) ? PUR.MSG_HORS : PUR.MSG_ANCIEN));
  var w = window.open('', '_blank');                      // ouvert tout de suite : un navigateur refuse une fenêtre ouverte après une attente
  if (!w) return Promise.reject(new Error('Le navigateur a bloqué l’ouverture du dossier : autorisez les fenêtres pour ce site.'));
  try { w.document.write('<p style="font:16px system-ui;padding:24px">Préparation du dossier…</p>'); } catch (e) { }
  return fabriquer(etude, marque, { pdfSeulement: true }).then(function (o) {
    var html = o.pdf.replace('</body>', '<script>window.addEventListener("load",function(){var go=function(){setTimeout(function(){window.print()},400)};if(document.fonts&&document.fonts.ready)document.fonts.ready.then(go);else go()})<\/script></body>');
    w.document.open(); w.document.write(html); w.document.close(); return true;
  }).catch(function (e) { try { w.close(); } catch (x) { } throw e; });
}
function telechargerCliquer(etude, marque) {
  if (!pret(etude)) return Promise.reject(new Error(PUR.horsHexagone(etude) ? PUR.MSG_HORS : PUR.MSG_ANCIEN));
  return fabriquer(etude, marque, {}).then(function (o) {
    var b = new Blob([o.cliquer], { type: 'text/html;charset=utf-8' }), u = URL.createObjectURL(b), a = document.createElement('a');
    a.href = u; a.download = 'etude-de-zone-' + slug(PUR.nomPharmacie({ m: (etude && etude.meta) || {} })) + '.html'; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000); return true;
  });
}
var API = { pret: pret, ouvrirPdf: ouvrirPdf, telechargerCliquer: telechargerCliquer, fabriquer: fabriquer, htmlPdf: htmlPdf, htmlCliquer: htmlCliquer, ressources: ressources, dispositionCarte: dispositionCarte, tuilesCarte: tuilesCarte, poser: poser, svgQuorum: quorum, svgPda: pda, svgFinances: finances };
if (typeof window !== 'undefined') window.ETUDE_DOSSIER = API;
if (typeof module !== 'undefined' && module.exports) module.exports = API;
})(typeof window !== 'undefined' ? window : globalThis);
