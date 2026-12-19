// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Reporting comité + relances des owners
//  - Controls Environment : maîtrise initiale (Mi, clôture d'audit) → maîtrise à date (Mf)
//  - Statistiques des plans d'action (échéance, niveau High/Medium/Low)
//  - Couverture des risques et process par le plan d'audit
//  - Relance des owners par e-mail (Outlook de l'utilisateur connecté)
// ═══════════════════════════════════════════════════════════════════

var RC = { green: '#00B050', orange: '#ED7D31', red: '#C00000', navy: '#363B6E', open: '#C0392B', grid: '#E5E7EB', txt: '#1F2937', mu: '#6B7280' };
var RT = {
  en: { title: 'Controls Environment', mi: 'Mi', mf: 'Mf', green: 'In place / Remediated', orange: 'To be strengthened', red: 'To be implemented',
    closedDue: 'Actions closed — due by', of: 'of', open: 'open', overdue: 'overdue', openLvl: '-risk open', exec: 'execution rate', byLvl: 'Remediation actions by risk level',
    closed: 'Closed', opn: 'Open', severe: 'Severe', significant: 'Significant', moderate: 'Moderate', low: 'Low', none: 'Not rated', all: 'all due dates', noData: 'No action in scope' },
  fr: { title: 'Environnement de contrôle', mi: 'Mi', mf: 'Mf', green: 'En place / Remédié', orange: 'À renforcer', red: 'À mettre en place',
    closedDue: 'Actions clôturées — échéance au plus tard', of: 'sur', open: 'ouvertes', overdue: 'en retard', openLvl: ' ouvertes', exec: 'taux de réalisation', byLvl: 'Actions de remédiation par niveau de risque',
    closed: 'Clôturées', opn: 'Ouvertes', severe: 'Severe', significant: 'Significant', moderate: 'Moderate', low: 'Low', none: 'Non classé', all: 'toutes échéances', noData: 'Aucune action dans le périmètre' }
};

function rpInit() {
  if (UI.rp) return UI.rp;
  var y = new Date().getFullYear();
  UI.rp = { tab: 'env', lang: 'en', years: [], bu: false, wip: false, riskId: '', processId: '',
    qFrom: (function () { var t = today(), q = Math.floor((+t.slice(5, 7) - 1) / 3), yy = +t.slice(0, 4) - (q < 3 ? 1 : 0), qq = ((q + 1) % 4) + 1; return yy + 'Q' + qq; })(), qTo: qOf(today()), aq: (function () { var t = today(); return t.slice(0, 4) + '-Q' + (Math.floor((+t.slice(5, 7) - 1) / 3) + 1); })(),
    legacy: true, ayears: [] };
  return UI.rp;
}
function rpOpts() { var r = rpInit(); return { years: r.years, types: r.bu ? ['Process', 'BU'] : ['Process'], closedOnly: !r.wip, riskId: r.riskId, processId: r.processId }; }
function pct(n, d) { return d ? Math.round(n / d * 100) : 0; }
function shortDate(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) + '/' + d.slice(2, 4) : ''; }

// ── Graphique Controls Environment (SVG, exportable en PNG) ────────
function envChartSVG(bars, lang) {
  var T = RT[lang], W = 680, H = 420, L = 56, R = 24, TOP = 58, B = 64, ph = H - TOP - B;
  var n = bars.length, slot = (W - L - R) / n, bw = Math.min(78, slot * 0.42);
  var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + T.title + '" font-family="Segoe UI, Arial, sans-serif">';
  s += '<rect width="' + W + '" height="' + H + '" fill="#fff"/>';
  s += '<text x="' + W / 2 + '" y="32" text-anchor="middle" font-size="22" font-weight="700" fill="#404040">' + T.title + '</text>';
  for (var g = 0; g <= 10; g++) {
    var gy = TOP + ph - ph * g / 10;
    s += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + gy + '" y2="' + gy + '" stroke="' + RC.grid + '" stroke-width="1"/>';
    s += '<text x="' + (L - 8) + '" y="' + (gy + 4) + '" text-anchor="end" font-size="12" fill="' + RC.mu + '">' + (g * 10) + '%</text>';
  }
  var geo = bars.map(function (b, i) {
    var x = L + slot * i + (slot - bw) / 2, tot = b.n.total, y = TOP + ph, segs = [];
    ['red', 'orange', 'green'].forEach(function (k) {
      var h = tot ? ph * b.n[k] / tot : 0;
      segs.push({ k: k, v: b.n[k], y: y - h, h: h }); y -= h;
    });
    return { x: x, segs: segs, tot: tot };
  });
  // lignes de liaison entre barres (sommets des segments rouge et orange)
  for (var i = 0; i < geo.length - 1; i++) {
    if (!geo[i].tot || !geo[i + 1].tot) continue;
    [0, 1].forEach(function (k) {
      s += '<line x1="' + (geo[i].x + bw) + '" y1="' + geo[i].segs[k].y + '" x2="' + geo[i + 1].x + '" y2="' + geo[i + 1].segs[k].y + '" stroke="#9CA3AF" stroke-width="1.3"/>';
    });
  }
  geo.forEach(function (gm, i) {
    if (!gm.tot) s += '<rect x="' + gm.x + '" y="' + TOP + '" width="' + bw + '" height="' + ph + '" fill="#F3F4F6"/><text x="' + (gm.x + bw / 2) + '" y="' + (TOP + ph / 2) + '" text-anchor="middle" font-size="12" fill="' + RC.mu + '">n/a</text>';
    gm.segs.forEach(function (sg) {
      if (sg.h <= 0) return;
      s += '<rect x="' + gm.x + '" y="' + sg.y + '" width="' + bw + '" height="' + sg.h + '" fill="' + RC[sg.k] + '"/>';
      if (sg.h >= 16) s += '<text x="' + (gm.x + bw / 2) + '" y="' + (sg.y + sg.h / 2 + 6) + '" text-anchor="middle" font-size="17" font-weight="700" fill="#fff">' + sg.v + '</text>';
    });
    s += '<text x="' + (gm.x + bw / 2) + '" y="' + (TOP + ph + 26) + '" text-anchor="middle" font-size="16" fill="#404040">' + esc(bars[i].label) + '</text>';
    s += '<text x="' + (gm.x + bw / 2) + '" y="' + (TOP + ph + 44) + '" text-anchor="middle" font-size="11" fill="' + RC.mu + '">n = ' + gm.tot + '</text>';
  });
  return s + '</svg>';
}
function envLegend(lang) {
  var T = RT[lang];
  return '<div class="rlegend">' + ['green', 'orange', 'red'].map(function (k) { return '<span><i style="background:' + RC[k] + '"></i>' + T[k] + '</span>'; }).join('') + '</div>';
}
function miniBar(n) {
  if (!n.total) return '<span class="muted sm">—</span>';
  return '<span class="mbar" title="' + n.green + ' en place · ' + n.orange + ' à renforcer · ' + n.red + ' à mettre en place">' +
    ['green', 'orange', 'red'].map(function (k) { return n[k] ? '<i style="width:' + (n[k] / n.total * 100) + '%;background:' + RC[k] + '">' + n[k] + '</i>' : ''; }).join('') + '</span>';
}

// ── Statistiques des plans d'action ────────────────────────────────
function actionStats() {
  var r = rpInit(), end = '';
  if (r.aq) { var m = r.aq.match(/^(\d{4})-Q([1-4])$/); if (m) end = quarterEnd(m[1], m[2]); }
  var pop = S.actions.filter(function (x) {
    if (!r.legacy && !x.auditId) return false;
    if (r.ayears.length) { var a = auditById(x.auditId); if (!a || r.ayears.indexOf(String(a.year)) < 0) return false; }
    if (!end) return true;
    var d = actionDue(x); return d && d <= end;
  });
  var lv = {};
  ['severe', 'significant', 'moderate', 'low', ''].forEach(function (k) { lv[k] = { closed: 0, open: 0 }; });
  pop.forEach(function (x) { var k = actionLevel(x); if (!lv[k]) k = ''; lv[k][x.status === 'closed' ? 'closed' : 'open']++; });
  var closed = pop.filter(function (x) { return x.status === 'closed'; }).length;
  return { pop: pop, end: end, label: end ? quarterOf(end) : '', closed: closed, open: pop.length - closed,
    overdue: pop.filter(function (x) { return actionLate(x); }).length, lv: lv,
    noDue: S.actions.filter(function (x) { return !actionDue(x); }).length };
}
function rpDonut(cx, cy, R, closed, open) {
  var tot = closed + open, s = '', r = R - 11, c = 2 * Math.PI * r;
  if (!tot) return '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="#E5E7EB" stroke-width="22"/>';
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + RC.open + '" stroke-width="22"/>';
  s += '<circle cx="' + cx + '" cy="' + cy + '" r="' + r + '" fill="none" stroke="' + RC.navy + '" stroke-width="22" stroke-dasharray="' + (c * closed / tot) + ' ' + c + '" transform="rotate(-90 ' + cx + ' ' + cy + ')"/>';
  return s;
}
function statsSVG(st, lang) {
  var T = RT[lang], W = 880, H = 560, f = 'font-family="Segoe UI, Arial, sans-serif"';
  var s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + T.byLvl + '" ' + f + '>';
  s += '<rect width="' + W + '" height="' + H + '" fill="#fff"/><rect width="' + W + '" height="4" fill="' + RC.navy + '"/>';
  // Carte 1 : % clôturé
  s += '<rect x="16" y="22" width="414" height="270" fill="#ECEEF5" stroke="#E2E5EE"/>';
  s += '<text x="44" y="118" font-size="78" font-weight="700" fill="' + RC.navy + '">' + pct(st.closed, st.pop.length) + '%</text>';
  s += '<text x="44" y="178" font-size="21" font-weight="700" fill="#111">' + esc(T.closedDue) + '</text>';
  s += '<text x="44" y="204" font-size="21" font-weight="700" fill="#111">' + esc(st.label || T.all) + '</text>';
  s += '<text x="44" y="234" font-size="16" fill="#333">' + st.closed + ' ' + T.of + ' ' + st.pop.length + ' · ' + st.open + ' ' + T.open + (st.overdue ? ' (' + st.overdue + ' ' + T.overdue + ')' : '') + '</text>';
  // Carte 2 : ouvertes par niveau
  s += '<rect x="450" y="22" width="414" height="270" fill="#ECEEF5" stroke="#E2E5EE"/>';
  var rows = [['severe', '#8B1A1A'], ['significant', '#D9480F'], ['moderate', '#D99A00'], ['low', '#16A34A']].filter(function (k, i) { return i < 3 || st.lv.low.open; });
  var rsp = rows.length === 4 ? 62 : 80;
  rows.forEach(function (k, i) {
    var l = st.lv[k[0]], y = 70 + i * rsp, tot = l.closed + l.open;
    s += '<text x="482" y="' + (y + 24) + '" font-size="48" font-weight="700" fill="' + k[1] + '">' + l.open + '</text>';
    s += '<text x="566" y="' + (y + 6) + '" font-size="18" font-weight="700" fill="#111">' + T[k[0]] + T.openLvl + '</text>';
    s += '<text x="566" y="' + (y + 28) + '" font-size="15" fill="#333">(' + pct(l.closed, tot) + '% ' + T.exec + ')</text>';
  });
  // Donuts
  s += '<text x="90" y="340" font-size="19" font-weight="700" fill="#0F2A44">' + T.byLvl + '</text>';
  var lv = [['severe', '#8B1A1A'], ['significant', '#D9480F'], ['moderate', '#D99A00'], ['low', '#16A34A']];
  if (st.lv[''].closed + st.lv[''].open) lv.push(['', '#6B7280']);
  var cxs = lv.length === 5 ? [96, 268, 440, 612, 784] : [140, 330, 520, 710];
  lv.forEach(function (k, i) {
    var l = st.lv[k[0]], tot = l.closed + l.open, cx = cxs[i], cy = 430;
    s += rpDonut(cx, cy, 80, l.closed, l.open);
    s += '<text x="' + cx + '" y="' + (cy + 9) + '" text-anchor="middle" font-size="26" font-weight="700" fill="#111" letter-spacing="1">' + (tot ? pct(l.closed, tot) + '%' : '—') + '</text>';
    s += '<text x="' + cx + '" y="' + (cy + 108) + '" text-anchor="middle" font-size="20" font-weight="700" fill="' + k[1] + '" letter-spacing="2">' + (k[0] ? T[k[0]] : T.none) + '</text>';
    s += '<text x="' + cx + '" y="' + (cy + 128) + '" text-anchor="middle" font-size="13" fill="#555">' + l.closed + ' ' + T.closed.toLowerCase() + (l.open ? ' · ' + l.open + ' ' + T.opn.toLowerCase() : '') + '</text>';
  });
  return s + '</svg>';
}

// ── Export PNG d'un SVG affiché ────────────────────────────────────
function svgToPng(id, name) {
  var el = document.querySelector('#' + id + ' svg');
  if (!el) return;
  var vb = el.viewBox.baseVal, w = vb.width, h = vb.height;
  var xml = new XMLSerializer().serializeToString(el);
  var img = new Image();
  img.onload = function () {
    var cv = document.createElement('canvas'); cv.width = w * 2; cv.height = h * 2;
    var ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(img, 0, 0, cv.width, cv.height);
    var a = document.createElement('a'); a.download = name + '_' + today() + '.png'; a.href = cv.toDataURL('image/png'); document.body.appendChild(a); a.click(); a.remove();
  };
  img.onerror = function () { toast('Export impossible dans ce navigateur'); };
  img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
}

// ═══════════════════════════════════════════════════════════════════
//  ÉCRAN REPORTING COMITÉ
// ═══════════════════════════════════════════════════════════════════
function vReport() {
  var r = rpInit();
  var tabs = [['env', 'Environnement de contrôle'], ['actions', 'Plans d\'action'], ['followup', 'Suivi des actions'], ['onepager', 'One-pager audit']];
  var h = pageHead('Reporting comité', 'Visuels prêts pour le comité d\'audit (export PNG pour PowerPoint)',
    '<div class="segs" role="group" aria-label="Langue des visuels"><button type="button" class="seg' + (r.lang === 'en' ? ' sel' : '') + '" data-rplang="en">EN</button><button type="button" class="seg' + (r.lang === 'fr' ? ' sel' : '') + '" data-rplang="fr">FR</button></div>');
  h += '<div class="tabs">' + tabs.map(function (t) { return '<button type="button" class="tab' + (r.tab === t[0] ? ' sel' : '') + '" data-rptab="' + t[0] + '">' + t[1] + '</button>'; }).join('') + '</div>';
  if (r.tab === 'env') h += vReportEnv(r);
  if (r.tab === 'actions') h += vReportActions(r);
  if (r.tab === 'followup') h += vReportFollow(r);
  if (r.tab === 'onepager') h += vReportOnePager(r);
  return h;
}
function yearChecks(key, sel) {
  return years().filter(function (y) { return S.plan.some(function (a) { return String(a.year) === y && a.type !== 'Other'; }); }).sort().map(function (y) {
    return '<label class="chip-ck"><input type="checkbox" data-rpyear="' + key + '" value="' + y + '"' + (sel.indexOf(y) >= 0 ? ' checked' : '') + '>' + y + '</label>';
  }).join('');
}
function rpQuarters() {
  var cy = +today().slice(0, 4), out = [];
  for (var y = cy - 3; y <= cy + 1; y++) for (var q = 1; q <= 4; q++) out.push({ v: y + 'Q' + q, l: 'Q' + q + ' ' + y });
  return out;
}
function quarterRange(a, b) {
  var ys = +a.slice(0, 4), qs = +a.slice(5), ye = +b.slice(0, 4), qe = +b.slice(5), out = [];
  if (ys * 4 + qs > ye * 4 + qe) { var s = a; a = b; b = s; ys = +a.slice(0, 4); qs = +a.slice(5); ye = +b.slice(0, 4); qe = +b.slice(5); }
  for (var y = ys, q = qs; (y * 4 + q) <= (ye * 4 + qe) && out.length < 8; q++) { if (q > 4) { q = 1; y++; } out.push(y + 'Q' + q); }
  return out;
}
function vReportEnv(r) {
  var pop = reportPopulation(rpOpts());
  var qs = quarterRange(r.qFrom, r.qTo), dLast = dueDate(qs[qs.length - 1]) || today();
  var bars = [{ label: RT[r.lang].mi, n: distribution(pop, null) }];
  qs.forEach(function (q) { bars.push({ label: q.slice(4) + ' ' + q.slice(2, 4), n: distribution(pop, dueDate(q) > today() ? today() : dueDate(q)) }); });
  var notEval = bars[0].n.todo, audits = {};
  pop.forEach(function (x) { audits[x.audit.id] = 1; });
  var h = '<div class="card flt rpf">' +
    '<div class="fgrp"><span class="flab">Audits</span><div class="ck-row">' + yearChecks('env', r.years) + '</div><span class="muted sm">' + (r.years.length ? '' : 'toutes années') + '</span></div>' +
    '<label class="inl"><input type="checkbox" data-rpck="bu"' + (r.bu ? ' checked' : '') + '> Inclure les audits BU</label>' +
    '<label class="inl"><input type="checkbox" data-rpck="wip"' + (r.wip ? ' checked' : '') + '> Inclure les audits non clôturés</label>' +
    '<label>Risque URD<select data-rpsel="riskId">' + opts(sortedRisks().map(function (x) { return { v: x.id, l: (x.ref ? x.ref + ' – ' : '') + x.title }; }), r.riskId, 'Tous') + '</select></label>' +
    '<label>Process<select data-rpsel="processId">' + opts(activeProcs().map(function (p) { return { v: p.id, l: p.name }; }), r.processId, 'Tous') + '</select></label>' +
    '<label>Mf du trimestre<select data-rpsel="qFrom">' + opts(rpQuarters(), r.qFrom) + '</select></label><label>au trimestre<select data-rpsel="qTo">' + opts(rpQuarters(), r.qTo) + '</select></label></div>';
  h += '<div class="rgrid"><div class="card"><div class="ch"><h2>Évolution de la maîtrise</h2><button type="button" class="bs sm" data-act="rp-png" data-id="rp-env" data-name="Controls_Environment">⤓ PNG</button></div>' +
    '<div id="rp-env" class="svgbox">' + envChartSVG(bars, r.lang) + '</div>' + envLegend(r.lang) +
    '<p class="muted sm">' + Object.keys(audits).length + ' audit(s) · ' + bars[0].n.total + ' contrôle(s) évalué(s)' + (notEval ? ' · ' + notEval + ' contrôle(s) non encore testé(s), exclus' : '') +
    '. Mi = maîtrise à la clôture de chaque audit. Mf = maîtrise à la fin de chaque trimestre (la date du jour pour le trimestre en cours) : un contrôle à renforcer ou à mettre en place passe au vert lorsque 100 % de ses actions sont clôturées.</p></div>';
  // Lecture : variation Mi → dernière Mf
  var last = bars[bars.length - 1].n, mi = bars[0].n;
  h += '<div class="card rread"><h2>Lecture</h2>' +
    rrow('green', 'En place / remédiés', mi.green, last.green, mi.total) + rrow('orange', 'À renforcer', mi.orange, last.orange, mi.total) + rrow('red', 'À mettre en place', mi.red, last.red, mi.total) +
    '<div class="rsum">Contrôles maîtrisés : <b>' + pct(mi.green, mi.total) + ' %</b> → <b>' + pct(last.green, last.total) + ' %</b></div></div></div>';
  // Brut → net par risque
  h += '<div class="card"><div class="ch"><h2>Risques URD : brut → maîtrise → net</h2><span class="muted sm">Mf fin ' + qs[qs.length - 1] + '</span></div><table class="tb"><thead><tr><th>Réf.</th><th>Risque</th><th>Brut</th><th style="width:20%">Maîtrise initiale (Mi)</th><th style="width:20%">Maîtrise à date (Mf)</th><th class="r">Actions ouvertes</th><th>Net (URD)</th></tr></thead><tbody>';
  var o = rpOpts();
  sortedRisks().forEach(function (rk) {
    var p = reportPopulation(Object.assign({}, o, { riskId: rk.id, processId: '' }));
    var nOpen = 0; p.forEach(function (x) { nOpen += controlState(x.audit.id, x.control).open; });
    h += '<tr><td><span class="ref">' + esc(rk.ref || '—') + '</span></td><td class="tt">' + esc(rk.title) + '</td><td>' + bRisk(rk.gross) + '</td><td>' + (p.length ? miniBar(distribution(p, null)) : '<span class="nc">Non couvert</span>') + '</td>' +
      '<td>' + (p.length ? miniBar(distribution(p, dLast)) : '') + '</td><td class="r">' + (nOpen ? '<span class="cnt-red">' + nOpen + '</span>' : '<span class="muted">0</span>') + '</td><td>' + bRisk(rk.net) + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function rrow(k, l, a, b, tot) {
  var dlt = b - a;
  return '<div class="rr"><i style="background:' + RC[k] + '"></i><span class="grow">' + l + '</span><b>' + a + '</b><span class="muted">→</span><b>' + b + '</b><span class="dl ' + (dlt > 0 ? (k === 'green' ? 'up' : 'dn') : dlt < 0 ? (k === 'green' ? 'dn' : 'up') : '') + '">' + (dlt > 0 ? '+' : '') + dlt + '</span></div>';
}
function quarterOptions() {
  var ys = {}; S.actions.forEach(function (x) { var d = actionDue(x); if (d) ys[d.slice(0, 4)] = 1; }); ys[today().slice(0, 4)] = 1;
  var out = [];
  Object.keys(ys).sort().forEach(function (y) { [1, 2, 3, 4].forEach(function (q) { out.push({ v: y + '-Q' + q, l: 'Q' + q + ' ' + y }); }); });
  return out;
}
function vReportActions(r) {
  var st = actionStats();
  var h = '<div class="card flt rpf"><label>Échéance au plus tard<select data-rpsel="aq">' + opts(quarterOptions(), r.aq, 'Toutes les échéances') + '</select></label>' +
    '<div class="fgrp"><span class="flab">Audits</span><div class="ck-row">' + yearChecks('act', r.ayears) + '</div></div>' +
    '<label class="inl"><input type="checkbox" data-rpck="legacy"' + (r.legacy ? ' checked' : '') + '> Inclure les actions legacy</label></div>';
  h += '<div class="card"><div class="ch"><h2>Mise en place des plans d\'action</h2><button type="button" class="bs sm" data-act="rp-png" data-id="rp-act" data-name="Action_Plans">⤓ PNG</button></div>' +
    '<div id="rp-act" class="svgbox sv2">' + statsSVG(st, r.lang) + '</div>' +
    '<p class="muted sm">Périmètre : actions dont l\'échéance est au plus tard ' + (st.end ? 'au ' + fmtDate(st.end) : '— toutes') + '. Niveau Severe / Significant / Moderate / Low hérité du finding.' + (st.noDue ? ' ' + st.noDue + ' action(s) sans échéance exploitable, exclue(s).' : '') + '</p></div>';
  var late = S.actions.filter(function (x) { return actionLate(x); }).sort(function (a, b) { return actionDue(a).localeCompare(actionDue(b)); });
  h += '<div class="card"><div class="ch"><h2>Actions en retard <span class="muted sm">' + late.length + '</span></h2>' +
    (late.length && canEdit() ? '<button type="button" class="bp" data-act="rm-late">✉ Relancer les owners</button>' : '') + '</div>' + actionMiniTable(late) + '</div>';
  return h;
}
function actionMiniTable(list) {
  if (!list.length) return '<p class="empty">Aucune action.</p>';
  return '<table class="tb"><thead><tr><th>Action</th><th>Audit</th><th>Niveau</th><th>Owner</th><th>Échéance</th><th>Dernière relance</th></tr></thead><tbody>' + list.map(function (x) {
    var a = auditById(x.auditId), lv = actionLevel(x);
    return '<tr><td>' + esc(x.title) + '</td><td class="sm">' + (a ? esc(a.title) : '<span class="ty ty-legacy">Legacy</span>') + '</td><td>' + bLevel(lv) + '</td>' +
      '<td class="sm">' + esc(x.owner) + (x.ownerEmail ? '<div class="muted">' + esc(x.ownerEmail) + '</div>' : '<div class="warn">e-mail manquant</div>') + '</td>' +
      '<td class="sm nowrap">' + esc(dueLabel(x.due)) + '</td><td class="sm">' + (x.reminders && x.reminders.length ? fmtDate(x.reminders[x.reminders.length - 1]) + ' (' + x.reminders.length + ')' : '—') + '</td></tr>';
  }).join('') + '</tbody></table>';
}
var RM_TXT = {
  fr: { subject: 'Audit interne – suivi de vos plans d\'action', hello: 'Bonjour', intro: 'Dans le cadre du suivi des plans d\'action issus de nos audits, pourriez-vous nous indiquer l\'état d\'avancement des actions ci-dessous dont vous êtes responsable ? Pour les actions réalisées, merci de nous transmettre les éléments justificatifs.',
    thanks: 'Merci par avance.', team: 'Audit interne', cols: ['Audit', 'Finding', 'Action', 'Échéance', 'Statut'], late: 'En retard', open: 'En cours', legacy: '—' },
  en: { subject: 'Internal Audit – follow-up of your action plans', hello: 'Hello', intro: 'As part of the follow-up of action plans arising from our audits, could you please let us know the status of the actions below for which you are responsible? For completed actions, please send us the supporting evidence.',
    thanks: 'Many thanks in advance.', team: 'Internal Audit', cols: ['Audit', 'Finding', 'Action', 'Due date', 'Status'], late: 'Overdue', open: 'Open', legacy: '—' }
};
function reminderHtml(owner, acts, lang, intro) {
  var T = RM_TXT[lang], td = 'style="border:1px solid #D9D9D9;padding:6px 8px;font-size:13px;vertical-align:top"', th = 'style="border:1px solid #D9D9D9;padding:6px 8px;font-size:12px;background:#363B6E;color:#fff;text-align:left"';
  var rows = acts.map(function (x) {
    var a = auditById(x.auditId), f = a && x.findingId ? findFinding(a.id, x.findingId) : null;
    return '<tr><td ' + td + '>' + esc(a ? a.title : T.legacy) + '</td><td ' + td + '>' + esc(f ? f.title : '') + '</td><td ' + td + '>' + esc(x.title) + '</td><td ' + td + '>' + esc(dueLabel(x.due)) + '</td>' +
      '<td ' + td + '>' + (actionLate(x) ? '<b style="color:#C0392B">' + T.late + '</b>' : T.open) + '</td></tr>';
  }).join('');
  return '<div style="font-family:Segoe UI,Arial,sans-serif;font-size:14px;color:#1F2937">' +
    '<p>' + T.hello + ' ' + esc(owner || '') + ',</p><p>' + esc(intro).replace(/\n/g, '<br>') + '</p>' +
    '<table style="border-collapse:collapse;margin:12px 0"><tr>' + T.cols.map(function (c) { return '<th ' + th + '>' + c + '</th>'; }).join('') + '</tr>' + rows + '</table>' +
    '<p>' + T.thanks + '</p><p>' + esc(S.user.name) + '<br>' + T.team + '</p></div>';
}
function reminderModal(ids) {
  var acts = S.actions.filter(function (x) { return ids.indexOf(x.id) >= 0 && x.status === 'open'; });
  var groups = {}, noMail = [];
  acts.forEach(function (x) { if (!isEmail(x.ownerEmail)) { noMail.push(x); return; } var k = x.ownerEmail.toLowerCase(); (groups[k] = groups[k] || []).push(x); });
  var emails = Object.keys(groups);
  var st = { lang: 'fr' };
  var body = '<form id="fm" class="fm">' +
    '<div class="full rm-sum"><b>' + emails.length + '</b> e-mail(s) pour <b>' + (acts.length - noMail.length) + '</b> action(s) — un e-mail par owner, envoyé depuis votre Outlook.</div>' +
    (noMail.length ? '<div class="full alert">' + noMail.length + ' action(s) sans e-mail d\'owner, non relancée(s) : ' + noMail.map(function (x) { return esc(x.owner || x.title.slice(0, 30)); }).join(', ') + '. Complétez l\'e-mail dans la fiche action.</div>' : '') +
    '<label>Langue<select name="mlang"><option value="fr">Français</option><option value="en">English</option></select></label>' +
    '<label>Copie (CC)<input name="cc" value="' + esc(S.user.email && isEmail(S.user.email) ? S.user.email : '') + '" placeholder="adresse@74software.com; …"></label>' +
    '<label class="full">Objet<input name="subject" value="' + esc(RM_TXT.fr.subject) + '" required></label>' +
    '<label class="full">Message<textarea name="intro" rows="4">' + esc(RM_TXT.fr.intro) + '</textarea></label>' +
    '<div class="full"><div class="flab">Destinataires</div><div class="rm-list">' + emails.map(function (e) {
      return '<div class="rm-r"><span class="tt">' + esc(groups[e][0].owner || e) + '</span><span class="muted sm">' + esc(e) + '</span><span class="grow"></span><span class="sm">' + groups[e].length + ' action(s)' + (groups[e].some(function (x) { return actionLate(x); }) ? ' · <span class="warn">en retard</span>' : '') + '</span></div>';
    }).join('') + '</div></div>' +
    (emails.length ? '<details class="full"><summary class="sm">Aperçu de l\'e-mail (' + esc(groups[emails[0]][0].owner || emails[0]) + ')</summary><div class="rm-prev" id="rm-prev"></div></details>' : '') +
    (S.mode === 'demo' ? '<div class="full info">Mode démo : aucun e-mail ne sera réellement envoyé.</div>' : '') + '</form>';
  modal('Relancer les owners', body, async function () {
    if (!emails.length) return true;
    var f = $('fm'); if (!f.reportValidity()) return false;
    var lang = f.mlang.value, subject = f.subject.value.trim(), intro = f.intro.value.trim();
    var cc = f.cc.value.split(/[;,\s]+/).filter(isEmail), errs = [], sent = 0;
    for (var i = 0; i < emails.length; i++) {
      var g = groups[emails[i]];
      try {
        await Store.sendMail([emails[i]], cc, subject, reminderHtml(g[0].owner, g, lang, intro));
        sent++;
        for (var j = 0; j < g.length; j++) { var x = clone(g[j]); x.reminders = (x.reminders || []).concat([today()]); await Store.save('actions', x); }
      } catch (e) { errs.push(emails[i] + ' : ' + e.message); }
    }
    UI.sel = {};
    toast((S.mode === 'demo' ? 'Démo : ' : '') + sent + ' e-mail(s) ' + (S.mode === 'demo' ? 'simulé(s)' : 'envoyé(s)') + (errs.length ? ' · ' + errs.length + ' échec(s)' : ''));
    if (errs.length) alert('Échecs d\'envoi :\n' + errs.join('\n'));
    render();
  });
  $('mok').textContent = emails.length ? '✉ Envoyer ' + emails.length + ' e-mail(s)' : 'Fermer';
  var f = $('fm');
  var prev = function () { if ($('rm-prev')) $('rm-prev').innerHTML = reminderHtml(groups[emails[0]][0].owner, groups[emails[0]], f.mlang.value, f.intro.value); };
  f.mlang.addEventListener('change', function () {
    var T = RM_TXT[f.mlang.value], O = RM_TXT[f.mlang.value === 'fr' ? 'en' : 'fr'];
    if (f.subject.value === O.subject) f.subject.value = T.subject;
    if (f.intro.value === O.intro) f.intro.value = T.intro;
    prev();
  });
  f.intro.addEventListener('input', prev);
  if (emails.length) prev();
}


// ── One-pager d'un audit : évaluation › findings clés › management response › échéances
var OP_COL = { unsatisfactory: '#9B1C1C', major: '#C0392B', some: '#ED7D31', effective: '#2E8B57' };
function opAudits() {
  return S.plan.filter(function (a) { return a.type !== 'Other'; }).sort(function (a, b) { return (b.year - a.year) || (b.period || '').localeCompare(a.period || '') || a.title.localeCompare(b.title); });
}
function vReportOnePager(r) {
  var audits = opAudits();
  if (!audits.some(function (a) { return a.id === r.opAudit; })) r.opAudit = audits.length ? audits[0].id : '';
  var a = auditById(r.opAudit);
  var h = '<div class="card flt rpf"><label>Audit<select data-rpsel="opAudit">' + audits.map(function (x) { return '<option value="' + x.id + '"' + (x.id === r.opAudit ? ' selected' : '') + '>' + esc(x.year + ' · ' + x.title) + '</option>'; }).join('') + '</select></label>' +
    '<label class="inl"><input type="checkbox" data-rpck="opHideLow"' + (r.opHideLow ? ' checked' : '') + '> Masquer les findings Low</label>' +
    '<label class="inl"><input type="checkbox" data-rpck="opNoDesc"' + (r.opNoDesc ? ' checked' : '') + '> Sans le détail des findings</label>' +
    '<span class="grow"></span>' + (canEdit() ? '<button type="button" class="bs" data-act="op-edit">✎ Modifier le contenu</button>' : '') + '<button type="button" class="bp" data-act="op-print">🖨 Imprimer / PDF</button></div>';
  if (!a) return h + '<div class="card"><p class="empty">Aucun audit dans le plan.</p></div>';
  return h + onePagerHTML(a, r);
}
function opOv(aid) { return (S.onepagers || []).find(function (x) { return x.audit === aid; }) || { id: 'op_' + aid, audit: aid, title: '', scope: null, opinion: '', note: '', f: {}, a: {} }; }
function opEditForm(a) {
  var d = Store.getAudit(a.id), ov = clone(opOv(a.id)), op = opinionOf(a.opinion);
  var scope0 = a.type === 'Process' ? (a.processIds || []).map(procName) : [scopeOf(a)].filter(Boolean);
  var acts = S.actions.filter(function (x) { return x.auditId === a.id; });
  var body = '<form id="fm" class="fm"><label class="full">Titre<input name="title" value="' + esc(ov.title || a.title) + '"></label>' +
    '<label>Opinion affich\u00e9e<input name="opinion" value="' + esc(ov.opinion || (op ? op.l : '')) + '" placeholder="Opinion pending"></label>' +
    '<label>Scope (un \u00e9l\u00e9ment par ligne)<textarea name="scope" rows="3">' + esc((ov.scope || scope0).join('\n')) + '</textarea></label>' +
    '<fieldset class="full"><legend>Key findings (d\u00e9cocher pour masquer)</legend><div class="opf">' + (d.findings.length ? d.findings.map(function (f) {
      var o = ov.f[f.id] || {};
      return '<div class="opf-r"><label class="inl"><input type="checkbox" name="fi_' + f.id + '"' + (o.inc === false ? '' : ' checked') + '> <b>' + esc(f.code) + '</b></label><input name="ft_' + f.id + '" value="' + esc(o.title || f.title) + '"><textarea name="fd_' + f.id + '" rows="2" placeholder="Description courte">' + esc(o.desc !== undefined ? o.desc : f.desc || '') + '</textarea></div>';
    }).join('') : '<span class="muted">Aucun finding.</span>') + '</div></fieldset>' +
    '<fieldset class="full"><legend>Management response (actions)</legend><div class="opf">' + (acts.length ? acts.map(function (x) {
      var o = ov.a[x.id] || {};
      return '<div class="opf-r opf-a"><label class="inl"><input type="checkbox" name="ai_' + x.id + '"' + (o.inc === false ? '' : ' checked') + '></label><input name="at_' + x.id + '" value="' + esc(o.title || x.title) + '"></div>';
    }).join('') : '<span class="muted">Aucune action.</span>') + '</div></fieldset>' +
    '<label class="full">Note de bas de page (facultatif)<textarea name="note" rows="2">' + esc(ov.note || '') + '</textarea></label>' +
    '<p class="muted sm full">Ces modifications n\'affectent que le one-pager : les findings et actions de l\'audit restent inchang\u00e9s.</p></form>';
  modal('Modifier le one-pager', body, async function () {
    var fd = new FormData($('fm')), g = function (k) { return String(fd.get(k) || '').trim(); };
    ov.title = g('title') === a.title ? '' : g('title'); ov.opinion = g('opinion') === (op ? op.l : '') ? '' : g('opinion'); ov.note = g('note');
    var sc = g('scope').split(/\n/).map(function (x) { return x.trim(); }).filter(Boolean); ov.scope = sc.join('|') === scope0.join('|') ? null : sc;
    ov.f = {}; d.findings.forEach(function (f) { var o = { inc: fd.get('fi_' + f.id) !== null }, ti = g('ft_' + f.id), de = g('fd_' + f.id); if (ti !== f.title) o.title = ti; if (de !== String(f.desc || '').trim()) o.desc = de; if (!o.inc || o.title || o.desc !== undefined) ov.f[f.id] = o; });
    ov.a = {}; acts.forEach(function (x) { var o = { inc: fd.get('ai_' + x.id) !== null }, ti = g('at_' + x.id); if (ti !== x.title) o.title = ti; if (!o.inc || o.title) ov.a[x.id] = o; });
    await Store.save('onepagers', ov); toast('One-pager enregistr\u00e9'); render();
  }, (S.onepagers || []).some(function (x) { return x.audit === a.id; }) ? async function () {
    if (!confirm('Revenir au contenu d\'origine de ce one-pager ?')) return false;
    await Store.remove('onepagers', 'op_' + a.id); render();
  } : null, 'R\u00e9initialiser');
}
function onePagerHTML(a, r) {
  var ov = opOv(a.id);
  var d = Store.getAudit(a.id), cy = +today().slice(0, 4), rank = { severe: 0, significant: 1, moderate: 2, low: 3 };
  var fs = d.findings.slice().sort(function (x, y) { return (rank[x.level] === undefined ? 3 : rank[x.level]) - (rank[y.level] === undefined ? 3 : rank[y.level]) || (x.code || '').localeCompare(y.code || '', undefined, { numeric: true }); });
  var hidden = r.opHideLow ? fs.filter(function (f) { return f.level === 'low'; }).length : 0;
  if (r.opHideLow) fs = fs.filter(function (f) { return f.level !== 'low'; });
  var acts = S.actions.filter(function (x) { return x.auditId === a.id; });
  var op = opinionOf(a.opinion);
  var scope = ov.scope || (a.type === 'Process' ? (a.processIds || []).map(procName) : [scopeOf(a)].filter(Boolean));
  fs = fs.filter(function (f) { return !(ov.f[f.id] && ov.f[f.id].inc === false); });
  acts = acts.filter(function (x) { return !(ov.a[x.id] && ov.a[x.id].inc === false); });
  var pill = function (x) {
    if (x.status === 'closed') return '<span class="op1-pill done">✓ Done</span>';
    var dd = actionDue(x), lab = x.due ? dueLabel(x.due) : 'No date';
    if (!dd) return '<span class="op1-pill nd">' + lab + '</span>';
    return '<span class="op1-pill ' + (actionLate(x) ? 'late' : +dd.slice(0, 4) <= cy ? 'cur' : 'next') + '">' + lab + (actionLate(x) ? ' ⚠' : '') + '</span>';
  };
  var h = '<div class="op1" id="op1"><div class="op1-h"><h2>' + esc(ov.title || a.title) + '</h2><span class="op1-op" style="background:' + (op ? OP_COL[op.k] : '#8E93A8') + '">' + esc(ov.opinion || (op ? op.l : 'Opinion pending')) + '</span></div>';
  if (scope.length) h += '<div class="op1-sc"><b>Scope</b>' + scope.map(function (x) { return '<span class="c">' + esc(x) + '</span>'; }).join('') + '</div>';
  if (!fs.length) h += '<div class="op1-empty">No finding recorded for this audit.</div>';
  else {
    h += '<div class="op1-th"><span>Key findings</span><span>Management response</span><span>Due</span></div>';
    fs.forEach(function (f) {
      var fa = acts.filter(function (x) { return x.findingId === f.id; }), lv = rank[f.level] === undefined ? 'low' : f.level;
      var fo = ov.f[f.id] || {}, desc = (fo.desc !== undefined ? fo.desc : f.desc || '').replace(/\s+/g, ' ').trim(); if (desc.length > 130 && fo.desc === undefined) desc = desc.slice(0, 127).trim() + '…';
      h += '<div class="op1-f fl-' + lv + '"><div class="op1-fl"><span class="op1-ic fl-' + lv + '">' + svgIcon(f.type === 'design' ? 'design' : 'operating') + '</span><div class="op1-ft"><b>' + esc(fo.title || f.title) + '</b>' + (desc && !r.opNoDesc ? '<i>' + esc(desc) + '</i>' : '') + '</div></div>' +
        '<div class="op1-ar">' + (fa.length ? fa.map(function (x) { return '<div class="op1-a"><span>' + esc((ov.a[x.id] || {}).title || x.title) + '</span>' + pill(x) + '</div>'; }).join('') : '<div class="op1-a none">No management action defined yet</div>') + '</div></div>';
    });
  }
  var shown = fs.length ? acts.filter(function (x) { return fs.some(function (f) { return f.id === x.findingId; }); }) : acts;
  var done = shown.filter(function (x) { return x.status === 'closed'; }).length, late = shown.filter(function (x) { return actionLate(x); }).length;
  var maxDue = shown.filter(function (x) { return x.status === 'open' && actionDue(x); }).map(actionDue).sort().pop();
  h += '<div class="op1-ft2"><span><b class="g">' + done + ' of ' + shown.length + '</b> actions implemented</span>' +
    (maxDue ? '<span><b class="n">All</b> due by ' + quarterOf(maxDue) + '</span>' : '') + (late ? '<span style="color:#C0392B"><b>' + late + '</b> overdue</span>' : '') + (hidden ? '<span class="muted sm">' + hidden + ' low finding(s) hidden</span>' : '') +
    (ov.note ? '<span class="op1-note">' + esc(ov.note) + '</span>' : '') +
    '<div class="op1-lg"><span><i style="background:#2E8B57"></i>Done</span><span><i style="background:#C0392B"></i>Overdue</span><span><i style="background:#3A6EA5"></i>' + cy + '</span><span><i style="background:#8E93A8"></i>Later</span></div></div></div>';
  return h;
}
