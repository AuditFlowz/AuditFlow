// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Vues
// ═══════════════════════════════════════════════════════════════════
var UI = {
  view: 'dashboard', auditId: null, step: 0,
  f: { year: String(new Date().getFullYear()), auditor: '' },
  af: { status: 'open', source: '', audit: '', level: '', due: [], q: '' }, afdOpen: false,
  rm: { latest: true, open: {}, filter: 'all', sel: '', onlyCtrl: true }, mtab: 'table', mm: 'gross', mmSel: '', pc: { sel: [], open: false },
  rtab: 'chain', sel: {},
  migPrep: null
};

function canEdit() { return S.user && S.user.role !== 'viewer'; }
function isAdmin() { return S.user && S.user.role === 'admin'; }
function findUser(id) { var al = S.userAlias || {}; id = al[id] || id; return S.users.find(function (x) { return x.id === id || x.email === id; }); }
function userName(id) { var u = findUser(id); return u ? u.name : id; }
function userInit(id) { var u = findUser(id); return u ? (u.initials || initials(u.name)) : initials(id); }
function procById(id) { return S.processes.find(function (x) { return x.id === id; }); }
function procName(id) { var p = procById(id); return p ? p.name : (String(id).indexOf('bud_') === 0 ? (buDomOf(id) || id) : (id || 'Sans process')); }
function riskById(id) { return S.risks.find(function (x) { return x.id === id; }); }
function auditById(id) { return S.plan.find(function (a) { return a.id === id; }); }
function $(id) { return document.getElementById(id); }
function periodOf(a) { return (a.period ? a.period + ' ' : '') + a.year; }
function scopeOf(a) { return a.type === 'Process' ? (a.processIds || []).map(procName).join(', ') : a.type === 'BU' ? a.bu : a.category; }
function sortedRisks() { return S.risks.slice().sort(function (a, b) { return (a.ref || 'zz').localeCompare(b.ref || 'zz') || a.title.localeCompare(b.title); }); }
function activeProcs() { return S.processes.filter(function (p) { return !p.archived; }); }
function procsByDomain(list) {
  var g = {};
  list.forEach(function (p) { (g[p.domain || 'Autres'] = g[p.domain || 'Autres'] || []).push(p); });
  return Object.keys(g).sort(function (a, b) {
    var ia = DOMAIN_ORDER.indexOf(a), ib = DOMAIN_ORDER.indexOf(b);
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.localeCompare(b);
  }).map(function (k) { return { domain: k, procs: g[k] }; });
}

function toast(msg) { var t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 3000); }
async function busy(fn) {
  try { document.body.classList.add('busy'); await fn(); }
  catch (e) { console.error(e); toast('Erreur : ' + e.message); }
  finally { document.body.classList.remove('busy'); }
}

// ── Badges ─────────────────────────────────────────────────────────
function bStatus(k) { return '<span class="st st-' + k + '">' + statusLabel(k) + '</span>'; }
function bOpinion(k) { var o = opinionOf(k); return o ? '<span class="op ' + o.c + '">' + o.l + '</span>' : '<span class="muted">—</span>'; }
function bRisk(x) {
  var s = riskScore(x), lv = riskLevel(s);
  if (!s) return '<span class="rk rk-na">à saisir</span>';
  return '<span class="rk rk-' + lv.k + '" title="Probabilité ' + AF2.PROB[x.p - 1] + ' × Impact ' + AF2.IMPACT[x.i - 1] + '">' + lv.l + ' · ' + s + '</span>';
}
function bLevel(k) { return k ? '<span class="lv lv-' + k + '">' + levelLabel(k) + '</span>' : '<span class="muted sm">—</span>'; }
function bRiskRef(r) { return '<span class="rref" title="' + esc(r.title) + '">' + esc(r.ref || '—') + '</span>'; }
function dot(state) { return '<span class="dot dot-' + state + '"></span>'; }
function chip(x) {
  return '<span class="chip chip-' + x.st.state + '" title="' + esc(x.control.desc + ' — ' + stateLabel(x.st) + ' — ' + x.audit.title) + '">' + esc(x.control.code || '?') + (x.st.noAction ? ' ⚠' : '') + '</span>';
}
function legend() {
  return '<div class="legend">' + dot('green') + ' En place / Remédié ' + dot('orange') + ' À renforcer ' + dot('red') + ' À mettre en place ' + dot('todo') + ' À tester <span>⚠ Sans action</span></div>';
}
function avatars(ids) { return '<span class="avs">' + (ids || []).map(function (i) { return '<span class="av" title="' + esc(userName(i)) + '">' + esc(userInit(i)) + '</span>'; }).join('') + '</span>'; }
function kpi(v, l, c, sub) { return '<div class="kpi' + (c ? ' k-' + c : '') + '"><span>' + l + '</span><b>' + v + '</b>' + (sub ? '<small>' + sub + '</small>' : '') + '</div>'; }
function pageHead(title, sub, right) { return '<div class="ph"><div><h1>' + title + '</h1>' + (sub ? '<p class="sub">' + sub + '</p>' : '') + '</div>' + (right ? '<div class="ph-r">' + right + '</div>' : '') + '</div>'; }
function opts(arr, val, empty) {
  return (empty !== undefined ? '<option value="">' + empty + '</option>' : '') + arr.map(function (o) {
    var v = typeof o === 'string' ? o : o.v, l = typeof o === 'string' ? o : o.l;
    return '<option value="' + esc(v) + '"' + (String(val) === String(v) ? ' selected' : '') + '>' + esc(l) + '</option>';
  }).join('');
}

// ═══════════════════════════════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════════════════════════════
var ICONS = {
  camp: '<path d="M9 11l3 3L22 4M21 12v7a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2h11"/>',
  bu: '<path d="M3 21V8l6-4v17M9 21V11h6v10M15 21V6l6 3v12M3 21h18"/>',
  dashboard: '<path d="M3 3h7v9H3zM14 3h7v5h-7zM14 12h7v9h-7zM3 16h7v5H3z"/>',
  plan: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  risks: '<path d="M12 3l8 3v6c0 4.5-3.2 8-8 9-4.8-1-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>',
  design: '<path d="M4 20l4-1 11-11-3-3L5 16z"/><path d="M14 6l3 3"/>',
  operating: '<circle cx="12" cy="12" r="3"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>',
  matrix: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 9h18M3 15h18M9 3v18M15 3v18"/>',
  procs: '<rect x="9" y="3" width="6" height="5" rx="1"/><rect x="3" y="16" width="6" height="5" rx="1"/><rect x="15" y="16" width="6" height="5" rx="1"/><path d="M12 8v4M6 16v-4h12v4"/>',
  actions: '<path d="M9 6h11M9 12h11M9 18h11"/><path d="M3.5 6l1.2 1.2L7 5M3.5 12l1.2 1.2L7 11M3.5 18l1.2 1.2L7 17"/>',
  report: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>'
};
function svgIcon(k) { return '<svg class="ni" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONS[k] || '') + '</svg>'; }
var NAV = [
  { k: 'dashboard', l: 'Tableau de bord' }, { k: 'plan', l: "Plan d'audit" }, { k: 'matrix', l: 'Matrice des risques' }, { k: 'procs', l: 'Process & contrôles' }, { k: 'bu', l: 'BU Controls' },
  { k: 'actions', l: "Plans d'action" }, { k: 'camp', l: 'Campagnes de suivi' }, { k: 'report', l: 'Reporting comité' }, { k: 'settings', l: 'Paramètres', push: true }
];
function renderNav() {
  $('nav').innerHTML = NAV.map(function (n) {
    var act = UI.view === n.k || (UI.view === 'audit' && n.k === 'dashboard'), badge = '';
    if (n.k === 'actions') { var o = S.actions.filter(function (x) { return actionLate(x); }).length; if (o) badge = '<span class="nb" title="Actions en retard">' + o + '</span>'; }
    return '<button type="button" class="nav' + (act ? ' active' : '') + (n.push ? ' push' : '') + '" data-nav="' + n.k + '" title="' + esc(n.l) + '"' + (act ? ' aria-current="page"' : '') + '>' + svgIcon(n.k) + '<span class="nl">' + n.l + '</span>' + badge + '</button>';
  }).join('');
  $('me').innerHTML = '<span class="uav">' + esc(S.user.initials || initials(S.user.name)) + '</span><div class="me-t"><div class="un">' + esc(S.user.name) +
    '</div><div class="ur">' + esc(S.user.role) + (S.mode === 'demo' ? ' · démo' : '') + '</div></div>' +
    (S.mode === 'sp' ? '<button type="button" class="lb" data-act="logout" title="Se déconnecter">↗</button>' : '');
}
function go(view, extra) {
  if (view === 'risks') view = 'matrix';
  UI.view = view; if (extra) Object.assign(UI, extra); render(); window.scrollTo(0, 0);
}
function render() {
  renderNav();
  var v = { dashboard: vDashboard, plan: vPlan, audit: vAudit, actions: vActions, camp: vCamp, matrix: vMatrixPage, procs: vProcCtrl, bu: vBU, report: vReport, settings: vSettings }[UI.view] || vDashboard;
  $('vc').innerHTML = (S.mode === 'demo' ? '<div class="demo-bar">Mode démonstration — données fictives enregistrées uniquement dans ce navigateur</div>' : '') +
    (Store.err ? '<div class="errbar" role="alert"><b>⚠ Sauvegarde</b><span class="grow">' + esc(Store.err) + '</span><button type="button" class="bs sm" data-act="diag-go">Diagnostiquer</button></div>' : '') + v();
}

// ═══════════════════════════════════════════════════════════════════
//  1. TABLEAU DE BORD
// ═══════════════════════════════════════════════════════════════════
function years() { var ys = {}; S.plan.forEach(function (a) { ys[a.year] = 1; }); ys[new Date().getFullYear()] = 1; return Object.keys(ys).sort().reverse(); }
function filteredAudits() {
  return S.plan.filter(function (a) {
    if (UI.f.year && String(a.year) !== UI.f.year) return false;
    if (UI.f.auditor && (a.auditors || []).indexOf(UI.f.auditor) < 0) return false;
    return true;
  }).sort(function (a, b) {
    if (a.type === 'Other' && b.type !== 'Other') return 1;
    if (b.type === 'Other' && a.type !== 'Other') return -1;
    return (a.period || 'Q9').localeCompare(b.period || 'Q9') || a.title.localeCompare(b.title);
  });
}
function donut(title, segs, unit) {
  var tot = segs.reduce(function (t, x) { return t + x.v; }, 0), C = 2 * Math.PI * 54, off = 0;
  var arcs = tot ? segs.filter(function (x) { return x.v; }).map(function (x) {
    var len = x.v / tot * C, r = '<circle cx="70" cy="70" r="54" fill="none" stroke="' + x.c + '" stroke-width="18" stroke-dasharray="' + len.toFixed(2) + ' ' + (C - len).toFixed(2) +
      '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 70 70)"><title>' + esc(x.l) + ' : ' + x.v + '</title></circle>';
    off += len; return r;
  }).join('') : '';
  var svg = '<svg viewBox="0 0 140 140" class="dn" role="img" aria-label="' + esc(title) + '"><circle cx="70" cy="70" r="54" fill="none" stroke="#EEF0F4" stroke-width="18"/>' + arcs +
    '<text x="70" y="70" text-anchor="middle" class="dn-n">' + tot + '</text><text x="70" y="87" text-anchor="middle" class="dn-l">' + unit + '</text></svg>';
  var leg = '<ul class="dnl">' + segs.map(function (x) {
    return '<li><span class="sw" style="background:' + x.c + '"></span><span>' + esc(x.l) + '</span><b>' + x.v + '</b><span class="pc">' + (tot ? Math.round(x.v / tot * 100) : 0) + ' %</span></li>'; }).join('') + '</ul>';
  return '<div class="card"><div class="ch"><h2>' + esc(title) + '</h2></div><div class="dnb">' + svg + leg + '</div></div>';
}
function vDashboard() {
  var list = filteredAudits(), audits = list.filter(function (a) { return a.type !== 'Other'; });
  var cnt = { todo: 0, wip: 0, done: 0 }; audits.forEach(function (a) { cnt[auditStatus(a)]++; });
  var op = {}; audits.forEach(function (a) { if (a.opinion) op[a.opinion] = (op[a.opinion] || 0) + 1; });
  var openAct = S.actions.filter(function (x) { return x.status === 'open' && list.some(function (a) { return a.id === x.auditId; }); }).length;
  var pc = audits.length ? Math.round(cnt.done / audits.length * 100) : 0;
  var filters = '<label>Année <select data-f="year">' + opts(years(), UI.f.year, 'Toutes') + '</select></label>' +
    '<label>Auditeur <select data-f="auditor">' + opts(S.users.filter(function (u) { return u.role !== 'viewer'; }).map(function (u) { return { v: u.id, l: u.name }; }), UI.f.auditor, 'Tous') + '</select></label>';
  var h = pageHead('Tableau de bord', 'Statut et résultats des missions' + (UI.f.year ? ' ' + UI.f.year : ''), '<div class="flt">' + filters + '</div>');
  var acts = S.actions.filter(function (x) { return list.some(function (a) { return a.id === x.auditId; }); });
  var nCl = acts.filter(function (x) { return x.status !== 'open'; }).length, nLate = acts.filter(function (x) { return actionLate(x); }).length;
  var OPC = { unsatisfactory: '#DC2626', major: '#ED7D31', some: '#F2B705', effective: '#00B050' };
  h += '<div class="donuts">' +
    donut("Opinions d'audit", AF2.OPINIONS.map(function (o) { return { l: o.l, v: op[o.k] || 0, c: OPC[o.k] }; }), 'rapports') +
    donut('Statuts des audits', [{ l: 'Non démarrés', v: cnt.todo, c: '#9CA3AF' }, { l: 'En cours', v: cnt.wip, c: '#2563EB' }, { l: 'Faits', v: cnt.done, c: '#059669' }], 'audits') +
    donut('Statuts des actions', [{ l: 'Ouvertes', v: acts.length - nCl - nLate, c: '#2563EB' }, { l: 'En retard', v: nLate, c: '#DC2626' }, { l: 'Clôturées', v: nCl, c: '#059669' }], 'actions') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Missions</h2><span class="muted sm">Cliquez sur une mission pour ouvrir son workflow</span></div><table class="tb"><thead><tr><th>Mission</th><th>Période</th><th>Type</th><th>Équipe</th><th>Avancement</th><th>Statut</th><th>Opinion</th><th class="r">Actions</th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td colspan="8" class="empty">Aucune mission pour ces filtres.</td></tr>';
  list.forEach(function (a) {
    var st = auditStatus(a), d = S.auditData[a.id];
    var nDone = d ? d.steps.filter(function (s) { return s.status === 'done'; }).length : 0;
    var prog = a.type === 'Other' ? '<span class="muted sm">Hors workflow</span>' : '<div class="progw"><div class="prog">' + AF2.STEPS.map(function (s, i) {
      var k = d ? d.steps[i].status : 'todo'; return '<span class="pg pg-' + k + '" title="' + s + ' : ' + statusLabel(k) + '"></span>'; }).join('') + '</div><span class="muted sm">' + nDone + '/6</span></div>';
    var oa = S.actions.filter(function (x) { return x.auditId === a.id && x.status === 'open'; }).length;
    var rs = a.type === 'Process' ? risksCoveredByAudit(a) : [];
    h += '<tr' + (a.type === 'Other' ? '' : ' class="clk" data-open="' + a.id + '"') + '><td><div class="tt">' + esc(a.title) + '</div><div class="muted sm">' + esc(scopeOf(a)) +
      (rs.length ? ' ' + rs.map(bRiskRef).join('') : '') + '</div></td><td class="nowrap sm">' + esc(periodOf(a)) + '</td>' +
      '<td><span class="ty ty-' + a.type + '">' + a.type + '</span></td><td>' + avatars(a.auditors) + '</td><td>' + prog + '</td><td>' + bStatus(st) + '</td><td>' +
      (a.type === 'Other' ? '' : bOpinion(a.opinion)) + '</td><td class="r">' + (oa ? '<span class="cnt-red">' + oa + '</span>' : '<span class="muted">0</span>') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}

// ═══════════════════════════════════════════════════════════════════
//  2. PLAN D'AUDIT
// ═══════════════════════════════════════════════════════════════════
var MONTHS = ['Jan', 'Fév', 'Mar', 'Avr', 'Mai', 'Juin', 'Juil', 'Août', 'Sep', 'Oct', 'Nov', 'Déc'];
function yearFrac(iso, Y) { var p = iso.split('-'); return (Date.UTC(+p[0], +p[1] - 1, +p[2]) - Date.UTC(Y, 0, 1)) / (Date.UTC(Y + 1, 0, 1) - Date.UTC(Y, 0, 1)); }
function vPlan() {
  var all = S.plan.slice();
  var cy = +today().slice(0, 4), YEARS = [cy - 1, cy, cy + 1];
  if (YEARS.indexOf(UI.planYear) < 0) UI.planYear = cy;
  var Y = UI.planYear, outside = all.filter(function (a) { return YEARS.indexOf(+a.year) < 0; }).length;
  var list = all.filter(function (a) { return +a.year === Y; }).sort(function (a, b) { return (a.period || 'Q0').localeCompare(b.period || 'Q0') || a.title.localeCompare(b.title); });
  var cms = (S.committees || []).filter(function (c) { return c.date && +c.date.slice(0, 4) === Y; }).sort(function (a, b) { return a.date.localeCompare(b.date); });
  var h = pageHead('Plan d\'audit', 'Planning des missions et comités d\'audit', canEdit() ? '<button type="button" class="bs cmb" data-act="cm-new">◆ Fixer un comité</button><button type="button" class="bp" data-act="plan-new">+ Nouvelle mission</button>' : '');
  var nb = list.filter(function (a) { return a.type !== 'Other'; }).length;
  h += '<div class="tlbar"><div class="ytabs" role="tablist">' + YEARS.map(function (y) { return '<button type="button" role="tab" class="yt' + (y === Y ? ' sel' : '') + '" data-act="plan-year" data-y="' + y + '">' + y + '</button>'; }).join('') + '</div>' +
    '<span class="muted sm">' + list.length + ' mission(s) · ' + nb + ' avec workflow' + (outside ? ' · ' + outside + ' hors ' + YEARS[0] + '–' + YEARS[2] : '') + '</span>' +
    (cms.length ? '<span class="cmchips">' + cms.map(function (c) { return '<span class="cmchip">◆ ' + esc(c.label || 'Comité') + ' ' + shortDate(c.date) + '</span>'; }).join('') + '</span>' : '') + '<span class="grow"></span>' +
    '<span class="tlg"><i class="lg-todo"></i>Non démarré</span><span class="tlg"><i class="lg-wip"></i>En cours</span><span class="tlg"><i class="lg-done"></i>Fait</span><span class="tlg"><i class="lg-cm"></i>Comité</span><span class="tlg"><i class="lg-now"></i>Aujourd\'hui</span></div>';
  h += '<div class="card tlc"><div class="tlw"><div class="tl tl-c14">';
  h += '<div class="tl-row hd"><div class="tl-name">Mission</div>' + [1, 2, 3, 4].map(function (q) { return '<div class="tl-q">Q' + q + ' ' + Y + '</div>'; }).join('') + '</div>';
  h += '<div class="tl-row hd"><div class="tl-name"></div>' + MONTHS.map(function (m, i) { return '<div class="tl-m' + (i % 3 === 0 ? ' q' : '') + '">' + m + '</div>'; }).join('') + '</div>';
  h += '<div class="tl-row cmr"><div class="tl-name">Comités d\'audit</div><div class="tl-cmo">' + cms.map(function (c) {
    var f = yearFrac(c.date, Y);
    return '<' + (canEdit() ? 'button type="button" data-act="cm-edit" data-id="' + c.id + '"' : 'span') + ' class="tl-cmk' + (f > 0.86 ? ' rt' : '') + '" style="left:' + (f * 100).toFixed(3) + '%" title="' + esc((c.label || 'Comité') + ' — ' + fmtDate(c.date)) + '"><i></i><b>' + shortDate(c.date).slice(0, 5) + '</b></' + (canEdit() ? 'button' : 'span') + '>';
  }).join('') + '</div></div>';
  if (!list.length) h += '<div class="empty">Aucune mission en ' + Y + '. Créez une mission ou changez d\'année.</div>';
  list.forEach(function (a) {
    var qi = a.period ? Math.max(0, Math.min(3, +a.period.slice(1) - 1)) : 0, span = a.period ? 3 : 12, st = auditStatus(a), d = S.auditData[a.id];
    var nDone = d ? d.steps.filter(function (x) { return x.status === 'done'; }).length : 0;
    var sub = a.type === 'Other' ? 'Hors workflow' : (st === 'done' && a.opinion ? (opinionOf(a.opinion) || {}).l : nDone + '/6');
    h += '<div class="tl-row"><div class="tl-name" title="' + esc(scopeOf(a)) + '"><span class="ty ty-' + a.type + '">' + a.type + '</span><span class="tt">' + esc(a.title) + '</span>' +
      (canEdit() ? '<button type="button" class="ic" title="Modifier" data-act="plan-edit" data-id="' + a.id + '">✎</button>' : '') + '</div>';
    for (var i = 0; i < 12; i++) h += '<div class="tl-c' + (i % 3 === 0 ? ' q' : '') + '"></div>';
    h += '<div class="tl-bar ' + st + '" style="grid-column:' + (2 + qi * 3) + ' / span ' + span + '"' + (a.type !== 'Other' ? ' data-open="' + a.id + '" role="button" tabindex="0"' : '') + ' title="' + esc(a.title + ' — ' + statusLabel(st) + ' — ' + scopeOf(a)) + '"><span class="grow"><b>' + statusLabel(st) + '</b> · ' + esc(sub) + '</span>' + avatars(a.auditors) + '</div></div>';
  });
  var lpos = function (f) { return 'left:calc(var(--lw) + (100% - var(--lw)) * ' + f.toFixed(4) + ')'; };
  cms.forEach(function (c) { h += '<div class="tl-cml" style="' + lpos(yearFrac(c.date, Y)) + '"></div>'; });
  if (Y === +today().slice(0, 4)) h += '<div class="tl-today" style="' + lpos(yearFrac(today(), Y)) + '"></div>';
  return h + '</div></div></div>';
}
function committeeForm(c) {
  var isNew = !c;
  c = c || { id: uid('cm'), date: today(), label: "Comité d'audit" };
  modal(isNew ? 'Fixer un comité d\'audit' : 'Modifier le comité', '<form id="fm" class="fm"><label>Date<input name="date" type="date" value="' + esc(c.date) + '" required></label>' +
    '<label class="full">Intitulé<input name="label" value="' + esc(c.label) + '" placeholder="Comité d\'audit"></label>' +
    '<p class="muted sm full">Le comité apparaît dans le plan d\'audit comme un jalon (quality gate) en rouge.</p></form>', async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f); c.date = fd.get('date'); c.label = (fd.get('label') || '').trim() || "Comité d'audit";
    UI.planYear = +c.date.slice(0, 4);
    await Store.save('committees', c); toast('Comité enregistré'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer ce comité ?')) return false;
    await Store.remove('committees', c.id); toast('Comité supprimé'); render();
  });
}
function planForm(a) {
  var isNew = !a;
  a = a || { id: uid('ap'), type: 'Process', title: '', year: new Date().getFullYear(), period: '', auditors: [], processIds: [], bu: '', category: '', opinion: '', manualStatus: 'todo', closedAt: '' };
  var body = '<form id="fm" class="fm">' +
    '<label>Type<select name="type">' + opts(AF2.TYPES, a.type) + '</select></label>' +
    '<div class="pair"><label>Année<input name="year" type="number" min="2020" max="2040" value="' + a.year + '" required></label><label>Période<select name="period">' + opts(AF2.PERIODS, a.period, '—') + '</select></label></div>' +
    '<label class="full">Intitulé<input name="title" value="' + esc(a.title) + '" required></label>' +
    '<fieldset class="full" data-show="Process"><legend>Process audités</legend><div class="chk chk-dom">' +
    procsByDomain(activeProcs()).map(function (g) {
      return '<div class="dgp"><div class="dgt">' + esc(g.domain) + '</div>' + g.procs.map(function (p) {
        return '<label><input type="checkbox" name="proc" value="' + p.id + '"' + (a.processIds.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + esc(p.name) + '</label>'; }).join('') + '</div>';
    }).join('') + '</div></fieldset>' +
    '<div class="full info" data-show="Process" id="fm-risks"></div>' +
    '<label class="full" data-show="BU">BU / Entité<input name="bu" value="' + esc(a.bu) + '" placeholder="ex. SBS – India"></label>' +
    '<label data-show="Other">Catégorie<input name="category" value="' + esc(a.category) + '" placeholder="ex. Comité d\'audit"></label>' +
    '<label data-show="Other">Statut<select name="manualStatus">' + opts(AF2.STEP_STATUS.map(function (s) { return { v: s.k, l: s.l }; }), a.manualStatus) + '</select></label>' +
    '<fieldset class="full"><legend>Auditeurs</legend><div class="chk chk-row">' +
    S.users.filter(function (u) { return u.role !== 'viewer'; }).map(function (u) { return '<label><input type="checkbox" name="aud" value="' + esc(u.id) + '"' + (a.auditors.indexOf(u.id) >= 0 ? ' checked' : '') + '>' + esc(u.name) + '</label>'; }).join('') +
    '</div></fieldset></form>';
  modal(isNew ? 'Nouvelle mission' : 'Modifier la mission', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    a.type = fd.get('type'); a.year = parseInt(fd.get('year')); a.period = fd.get('period'); a.title = fd.get('title').trim();
    a.processIds = a.type === 'Process' ? fd.getAll('proc') : [];
    a.bu = a.type === 'BU' ? fd.get('bu').trim() : '';
    a.category = a.type === 'Other' ? fd.get('category').trim() : '';
    a.manualStatus = a.type === 'Other' ? fd.get('manualStatus') : '';
    a.auditors = fd.getAll('aud');
    await Store.save('plan', a); toast('Mission enregistrée'); render();
  }, isNew ? null : async function () {
    var n = S.actions.filter(function (x) { return x.auditId === a.id; }).length;
    if (!confirm('Supprimer « ' + a.title + ' » ?' + (n ? '\n' + n + ' action(s) rattachée(s) deviendront legacy.' : ''))) return false;
    for (var i = 0; i < S.actions.length; i++) if (S.actions[i].auditId === a.id) { var x = clone(S.actions[i]); x.level = actionLevel(x); x.auditId = ''; x.findingId = ''; await Store.save('actions', x); }
    await Store.remove('plan', a.id); toast('Mission supprimée'); render();
  });
  var f = $('fm');
  var sync = function () { var t = f.type.value; f.querySelectorAll('[data-show]').forEach(function (el) { el.style.display = el.dataset.show === t ? '' : 'none'; }); };
  var risksInfo = function () {
    var pids = Array.prototype.map.call(f.querySelectorAll('[name=proc]:checked'), function (x) { return x.value; });
    var rs = risksForProcessIds(pids);
    $('fm-risks').innerHTML = '<b>Risques URD couverts :</b> ' + (rs.length ? rs.map(function (r) { return bRiskRef(r) + ' ' + esc(r.title); }).join(' · ') : '<span class="muted">aucun (selon le rattachement risques / process)</span>');
  };
  f.type.addEventListener('change', sync); f.addEventListener('change', function (e) { if (e.target.name === 'proc') risksInfo(); });
  sync(); risksInfo();
}

// ═══════════════════════════════════════════════════════════════════
//  3. WORKFLOW (6 étapes)
// ═══════════════════════════════════════════════════════════════════
var STEP_ICONS = ['🚀', '🎙', '📋', '🧪', '📄', '✅'];
var STEP_HELP = [
  'Préparation et lancement de la mission.',
  'Inventaire des contrôles identifiés lors des interviews, par process. Un contrôle inexistant est à mettre en place (design) : il n\'est pas testé et remonte en finding.',
  'Définition des tests : un test peut couvrir plusieurs contrôles, un contrôle peut être couvert par plusieurs tests.',
  'Résultat de chaque test. Un contrôle est à renforcer dès qu\'un de ses tests est en Fail.',
  'Opinion sur le process et findings (niveau High / Medium / Low). Passer cette étape à « Fait » clôture l\'audit et fige la maîtrise initiale (Mi).',
  'Actions rattachées aux findings, avec owner, e-mail et échéance. Un contrôle passe au vert quand 100 % de ses actions sont clôturées.'
];
function vAudit() {
  var a = auditById(UI.auditId);
  if (!a) return '<p>Mission introuvable.</p>';
  var d = Store.getAudit(a.id), s = UI.step, st = d.steps[s];
  var rs = risksCoveredByAudit(a);
  var h = '<button type="button" class="back" data-nav="dashboard">← Tableau de bord</button>';
  h += '<div class="ahead card"><div class="ah-l"><div class="ah-t"><span class="ty ty-' + a.type + '">' + a.type + '</span><h1>' + esc(a.title) + '</h1></div>' +
    '<p class="sub">' + esc(scopeOf(a)) + ' · ' + esc(periodOf(a)) + (a.closedAt ? ' · clôturé le ' + fmtDate(a.closedAt) : '') + '</p>' +
    '<div class="ah-risks"><span class="lbl">Risques URD couverts</span>' + (rs.length ? rs.map(function (r) { return '<span class="rpill">' + bRiskRef(r) + esc(r.title) + '</span>'; }).join('') : '<span class="muted sm">Aucun — sélectionnez un Risk # à l\'étape Interviews</span>') + '</div></div>' +
    '<div class="ah-r">' + avatars(a.auditors) + bStatus(auditStatus(a)) + bOpinion(a.opinion) + (a.type !== 'Other' ? '<button type="button" class="bs sm" data-act="op-open" data-id="' + a.id + '" title="Synthèse d\'une page pour le comité">📄 One-pager</button>' : '') + '</div></div>';
  h += '<div class="stepper">' + AF2.STEPS.map(function (n, i) {
    var k = d.steps[i].status;
    return '<button type="button" class="stp stp-' + k + (i === s ? ' cur' : '') + '" data-step="' + i + '"><span class="sn">' + (k === 'done' ? '✓' : i + 1) + '</span><span class="sl"><small>Étape ' + (i + 1) + '</small>' + n + '</span>' +
      (d.steps[i].review.validated ? '<span class="rv" title="Revue validée">●</span>' : '') + '</button>';
  }).join('') + '</div>';
  h += '<div class="card"><div class="sh"><div><h2><span class="sic">' + STEP_ICONS[s] + '</span>' + AF2.STEPS[s] + '</h2><p class="sub sm help">' + STEP_HELP[s] + '</p></div><div class="segs" role="group" aria-label="Statut de l\'étape">' +
    AF2.STEP_STATUS.map(function (x) { return '<button type="button" class="seg seg-' + x.k + (st.status === x.k ? ' sel' : '') + '" data-stepstatus="' + x.k + '"' + (canEdit() ? '' : ' disabled') + '>' + x.l + '</button>'; }).join('') + '</div></div>';
  if (s === 1) h += itwTable(a, d);
  if (s === 2) h += wpTable(a, d);
  if (s === 3) h += testTable(a, d);
  if (s === 4) h += reportBlock(a, d);
  if (s === 5) h += actTable(a, d);
  h += '<div class="two">' + docsBlock(st) + reviewBlock(st) + '</div></div>';
  return h;
}

function buCodeSel(i, c, ed) {
  var known = S.buRepo.some(function (r) { return r.code === c.code; });
  return '<select data-e="c" data-c="' + i + '" data-k="code" data-bulink="1" data-rr="1"' + (ed ? '' : ' disabled') + ' aria-label="Control #">' +
    (known ? '' : '<option value="' + esc(c.code || '') + '" selected>' + esc(c.code || '\u2014') + ' (hors programme)</option>') +
    S.buRepo.map(function (r) { return '<option value="' + esc(r.code) + '"' + (r.code === c.code ? ' selected' : '') + '>' + esc(r.code) + ' \u2013 ' + esc(r.process) + '</option>'; }).join('') + '</select>';
}
function itwTable(a, d) {
  var ed = canEdit(), bu = a.type === 'BU';   // audit de BU : pas de risque, owner, type ni fréquence
  var groups = (a.processIds || []).slice();
  d.controls.forEach(function (c) { if (groups.indexOf(c.processId) < 0) groups.push(c.processId); });
  var nDesign = d.controls.filter(function (c) { return !c.existing; }).length;
  var h = '<div class="blk"><div class="ch"><h3>Contrôles identifiés</h3><div class="mini"><span class="m-todo">' + d.controls.length + ' contrôle(s)</span>' +
    (nDesign ? '<span class="m-red">' + nDesign + ' à mettre en place</span>' : '') + '</div>' + (ed ? '<button type="button" class="bp" data-act="c-new">+ Ajouter un contrôle</button>' : '') + '</div>' + xlBar();
  if (!bu && ed && !activeProcs().length) h += '<div class="alert">Aucun process dans le référentiel : allez dans Paramètres et cliquez sur « Charger le référentiel », puis revenez ici.</div>';
  var riskOpts = sortedRisks().map(function (r) { return { v: r.id, l: (r.ref ? r.ref + ' – ' : '') + r.title }; });
  if (!bu && !riskOpts.length) h += '<div class="alert">Aucun risque URD défini : saisissez-les dans Environnement de risque pour pouvoir renseigner le Risk #.</div>';
  if (!groups.length) h += bu ? '<p class="empty">Aucun contrôle. Ajoutez-les depuis le programme commun des BU avec « + Ajouter un contrôle ».</p>' : '<p class="empty">Aucun process sur cette mission. Ajoutez un process ci-dessous.</p>';
  groups.forEach(function (pid) {
    var rows = d.controls.map(function (c, i) { return { c: c, i: i }; }).filter(function (x) { return x.c.processId === pid; });
    h += '<div class="pgrp"><div class="pgh"><span class="pgn">' + esc(procName(pid)) + '</span><span class="muted sm">' + rows.length + ' contrôle(s)</span>' +
      (ed ? '<button type="button" class="bs sm" data-act="c-add" data-p="' + esc(pid) + '">+ Contrôle</button>' : '') + '</div>';
    if (rows.length) {
      h += '<div class="tscroll"><table class="tb ed itw' + (bu ? ' itw-bu' : '') + '"><thead><tr><th>' + (bu ? 'Process' : 'Sous-processus') + '</th>' + (bu ? '' : '<th>Risk #</th><th>Risk description</th>') + '<th>Control #</th><th>Existant</th><th>Control description</th>' + (bu ? '' : '<th>Owner</th><th>Type</th><th>Fréquence</th>') + '<th></th></tr></thead><tbody>';
      rows.forEach(function (x) {
        var c = x.c, i = x.i;
        h += '<tr class="' + (c.existing ? '' : 'design') + '"><td>' + cin(i, 'subProcess', c.subProcess, ed) + '</td>' +
          (bu ? '' : '<td><select data-e="c" data-c="' + i + '" data-k="riskId"' + (ed ? '' : ' disabled') + ' aria-label="Risk #">' + opts(riskOpts, c.riskId, '—') + '</select></td>' +
          '<td>' + cin(i, 'riskDesc', c.riskDesc, ed, true) + '</td>') + '<td>' + (bu ? buCodeSel(i, c, ed) : cin(i, 'code', c.code, ed)) + '</td>' +
          '<td><select data-e="c" data-c="' + i + '" data-k="existing" data-rr="1"' + (ed ? '' : ' disabled') + ' aria-label="Existant">' + opts([{ v: '1', l: 'Oui' }, { v: '0', l: 'Non' }], c.existing ? '1' : '0') + '</select>' +
          (c.existing ? '' : '<div class="di-tag">À mettre en place</div>') + '</td>' +
          '<td>' + cin(i, 'desc', c.desc, ed, true) + '</td>' + (bu ? '' : '<td>' + cin(i, 'owner', c.owner, ed) + '</td>' +
          '<td><select data-e="c" data-c="' + i + '" data-k="ctype"' + (ed ? '' : ' disabled') + ' aria-label="Type">' + opts(AF2.CTYPES, c.ctype, '—') + '</select></td>' +
          '<td><select data-e="c" data-c="' + i + '" data-k="freq"' + (ed ? '' : ' disabled') + ' aria-label="Fréquence">' + opts(AF2.FREQS, c.freq, '—') + '</select></td>') +
          '<td>' + (ed ? '<button type="button" class="ic dg" title="Supprimer le contrôle" data-act="c-del" data-c="' + i + '">✕</button>' : '') + '</td></tr>';
      });
      h += '</tbody></table></div>';
    }
    h += '</div>';
  });
  if (ed && !bu) {
    var avail = activeProcs().filter(function (p) { return groups.indexOf(p.id) < 0; });
    h += '<div class="row"><label class="inl">Ajouter des contrôles pour un autre process <select data-addproc>' +
      '<option value="">Choisir…</option>' + procsByDomain(avail).map(function (g) { return '<optgroup label="' + esc(g.domain) + '">' + g.procs.map(function (p) { return '<option value="' + p.id + '">' + esc(p.name) + '</option>'; }).join('') + '</optgroup>'; }).join('') +
      '</select></label></div>';
  }
  return h + '</div>';
}
function cin(i, field, val, ed, area) {
  var attrs = ' data-e="c" data-c="' + i + '" data-k="' + field + '"' + (ed ? '' : ' readonly') + ' aria-label="' + field + '"';
  return area ? '<textarea rows="2"' + attrs + '>' + esc(val) + '</textarea>' : '<input' + attrs + ' value="' + esc(val) + '">';
}

function ctrlChips(d, ids, auditId) {
  return ids.map(function (id) {
    var c = d.controls.find(function (k) { return k.id === id; });
    if (!c) return '';
    var st = controlState(auditId, c);
    return '<span class="chip chip-' + st.state + '" title="' + esc(c.desc + ' — ' + stateLabel(st)) + '">' + esc(c.code || '?') + '</span>';
  }).join('');
}
function wpTable(a, d) {
  var ed = canEdit();
  var untested = d.controls.filter(function (c) { return c.existing && !testsForControl(d, c.id).length; });
  var h = '<div class="blk"><div class="ch"><h3>Programme de tests</h3>' + (ed ? '<button type="button" class="bp" data-act="t-new">+ Créer un test</button>' : '') + '</div>' + xlBar();
  if (!d.controls.length) h += '<div class="alert">Identifiez d\'abord les contrôles à l\'étape Interviews.</div>';
  else if (untested.length) h += '<div class="alert">' + untested.length + ' contrôle(s) existant(s) sans test : ' + untested.map(function (c) { return '<b>' + esc(c.code || '?') + '</b>'; }).join(', ') + '</div>';
  h += '<table class="tb"><thead><tr><th style="width:9%">Test #</th><th>Description du test</th><th style="width:30%">Contrôles couverts</th><th style="width:7%"></th></tr></thead><tbody>';
  if (!d.tests.length) h += '<tr><td colspan="4" class="empty">Aucun test. Cliquez sur « Créer un test » et sélectionnez les contrôles à couvrir.</td></tr>';
  d.tests.forEach(function (t) {
    h += '<tr><td class="tt">' + esc(t.code) + '</td><td>' + esc(t.desc) + '</td><td><div class="chips">' + (ctrlChips(d, t.controlIds, a.id) || '<span class="muted sm">Aucun</span>') + '</div></td>' +
      '<td class="r nowrap">' + (ed ? '<button type="button" class="ic" title="Modifier" data-act="t-edit" data-id="' + t.id + '">✎</button><button type="button" class="ic dg" title="Supprimer" data-act="t-del" data-id="' + t.id + '">✕</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function ctrlChecklist(d, selected, filterFn, note) {
  var groups = {};
  d.controls.forEach(function (c) { if (!filterFn || filterFn(c)) (groups[c.processId] = groups[c.processId] || []).push(c); });
  var keys = Object.keys(groups);
  if (!keys.length) return '<span class="muted">' + (note || 'Aucun contrôle disponible.') + '</span>';
  return keys.map(function (pid) {
    return '<div class="dgp"><div class="dgt">' + esc(procName(pid)) + '</div>' + groups[pid].map(function (c) {
      var r = riskById(c.riskId);
      return '<label><input type="checkbox" name="ctrl" value="' + c.id + '"' + (selected.indexOf(c.id) >= 0 ? ' checked' : '') + '><span><b>' + esc(c.code || '?') + '</b> ' + esc(c.desc) +
        (r ? ' <span class="muted sm">(' + esc(r.ref || r.title) + ')</span>' : '') + (c.existing ? '' : ' <span class="di-tag">À mettre en place</span>') + '</span></label>';
    }).join('') + '</div>';
  }).join('');
}
function testForm(a, d, t) {
  var isNew = !t;
  t = t || { id: uid('t'), code: 'T' + (d.tests.length + 1), desc: '', controlIds: [], result: '' };
  var body = '<form id="fm" class="fm"><label>Test #<input name="code" value="' + esc(t.code) + '" required></label><span></span>' +
    '<label class="full">Description du test<textarea name="desc" rows="3" required placeholder="Procédure, échantillon, preuves attendues…">' + esc(t.desc) + '</textarea></label>' +
    '<fieldset class="full"><legend>Contrôles couverts (contrôles existants identifiés en Interviews)</legend><div class="chk chk-dom">' +
    ctrlChecklist(d, t.controlIds, function (c) { return c.existing; }, 'Aucun contrôle existant : complétez l\'étape Interviews.') + '</div></fieldset></form>';
  modal(isNew ? 'Créer un test' : 'Modifier le test', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f), ids = fd.getAll('ctrl');
    if (!ids.length) { toast('Sélectionnez au moins un contrôle'); return false; }
    t.code = fd.get('code').trim(); t.desc = fd.get('desc').trim(); t.controlIds = ids;
    var i = d.tests.findIndex(function (x) { return x.id === t.id; });
    if (i >= 0) d.tests[i] = t; else d.tests.push(t);
    await Store.saveAudit(a.id); render();
  });
}
function testTable(a, d) {
  var pass = d.tests.filter(function (t) { return t.result === 'Pass'; }).length, fail = d.tests.filter(function (t) { return t.result === 'Fail'; }).length;
  var ed = canEdit();
  var h = '<div class="blk"><div class="ch"><h3>Résultats des tests</h3><div class="mini"><span class="m-pass">' + pass + ' Pass</span><span class="m-fail">' + fail + ' Fail</span><span class="m-todo">' + (d.tests.length - pass - fail) + ' à tester</span></div>' +
    (ed ? '<button type="button" class="bp" data-act="t-new">+ Créer un test</button>' : '') + '</div>' + xlBar();
  if (!d.tests.length) return h + '<p class="empty">Aucun test. Cliquez sur « Créer un test » (il faut d\'abord des contrôles existants à l\'étape Interviews).</p></div>';
  h += '<table class="tb"><thead><tr><th style="width:9%">Test #</th><th>Test</th><th style="width:26%">Contrôles couverts</th><th style="width:150px">Résultat</th><th style="width:7%"></th></tr></thead><tbody>';
  d.tests.forEach(function (t) {
    h += '<tr><td class="tt">' + esc(t.code) + '</td><td class="sm">' + esc(t.desc) + '</td><td><div class="chips">' + ctrlChips(d, t.controlIds, a.id) + '</div></td><td><div class="pf">' +
      ['Pass', 'Fail'].map(function (v) { return '<button type="button" class="pf-' + v + (t.result === v ? ' sel' : '') + '" data-result="' + v + '" data-id="' + t.id + '"' + (canEdit() ? '' : ' disabled') + '>' + v + '</button>'; }).join('') +
      '</div></td><td class="r nowrap">' + (ed ? '<button type="button" class="ic" title="Modifier" data-act="t-edit" data-id="' + t.id + '">✎</button><button type="button" class="ic dg" title="Supprimer" data-act="t-del" data-id="' + t.id + '">✕</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}

function reportBlock(a, d) {
  var ed = canEdit();
  var h = '<div class="blk"><h3>Opinion sur le process</h3><div class="opsel">' + AF2.OPINIONS.map(function (o) {
    return '<button type="button" class="op ' + o.c + (a.opinion === o.k ? ' sel' : '') + '" data-opinion="' + o.k + '"' + (ed ? '' : ' disabled') + '>' + o.l + '</button>';
  }).join('') + '</div></div>';
  var pending = d.controls.filter(function (c) { return controlState(a.id, c).noFinding; });
  h += '<div class="blk"><div class="ch"><h3>Findings</h3>' + (ed ? '<button type="button" class="bs" data-act="f-new">+ Finding</button>' : '') + '</div>' + xlBar();
  if (pending.length) {
    h += '<div class="sugg"><div class="sugg-t">Contrôles défaillants sans finding</div>' + pending.map(function (c) {
      var st = controlState(a.id, c);
      return '<div class="sugg-r">' + dot(st.base) + '<span class="code">' + esc(c.code || '?') + '</span><span class="grow">' + esc(c.desc) + '</span><span class="muted sm">' + AF2.CSTATE[st.base] + '</span>' +
        (ed ? '<button type="button" class="bs sm" data-act="f-from" data-c="' + c.id + '">Créer le finding</button>' : '') + '</div>';
    }).join('') + '</div>';
  }
  h += '<table class="tb"><thead><tr><th style="width:6%">#</th><th>Finding</th><th style="width:9%">Niveau</th><th style="width:14%">Type</th><th style="width:16%">Contrôles</th><th style="width:9%" class="r">Actions</th><th style="width:5%"></th></tr></thead><tbody>';
  if (!d.findings.length) h += '<tr><td colspan="7" class="empty">Aucun finding.</td></tr>';
  d.findings.forEach(function (f) {
    var acts = S.actions.filter(function (x) { return x.auditId === a.id && x.findingId === f.id; });
    var open = acts.filter(function (x) { return x.status === 'open'; }).length;
    h += '<tr><td class="tt">' + esc(f.code) + '</td><td><div class="tt">' + esc(f.title) + '</div>' + (f.desc ? '<div class="muted sm">' + esc(f.desc) + '</div>' : '') + '</td>' +
      '<td>' + bLevel(f.level) + '</td><td><span class="ft ft-' + f.type + '">' + ftypeLabel(f.type) + '</span></td><td><div class="chips">' + ctrlChips(d, f.controlIds, a.id) + '</div></td>' +
      '<td class="r">' + (acts.length ? (open ? '<span class="cnt-red">' + open + '</span> / ' : '') + acts.length : '<span class="warn">0</span>') + '</td>' +
      '<td>' + (ed ? '<button type="button" class="ic" title="Modifier" data-act="f-edit" data-id="' + f.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function findingForm(a, d, f) {
  var isNew = !f || !d.findings.some(function (x) { return x.id === f.id; });
  f = f || { id: uid('f'), code: 'F' + (d.findings.length + 1), title: '', desc: '', type: 'operating', level: 'moderate', controlIds: [] };
  var body = '<form id="fm" class="fm"><div class="pair"><label>Finding #<input name="code" value="' + esc(f.code) + '" required></label>' +
    '<label>Niveau<select name="level">' + opts(AF2.LEVELS.map(function (x) { return { v: x.k, l: x.l }; }), f.level) + '</select></label></div>' +
    '<label>Type<select name="type">' + opts(AF2.FTYPES.map(function (x) { return { v: x.k, l: x.l }; }), f.type) + '</select></label>' +
    '<label class="full">Intitulé<input name="title" value="' + esc(f.title) + '" required></label>' +
    '<label class="full">Constat<textarea name="desc" rows="3">' + esc(f.desc) + '</textarea></label>' +
    '<fieldset class="full"><legend>Contrôle(s) défaillant(s)</legend><div class="chk chk-dom">' + ctrlChecklist(d, f.controlIds) + '</div></fieldset></form>';
  modal(isNew ? 'Nouveau finding' : 'Modifier le finding', body, async function () {
    var fm = $('fm'); if (!fm.reportValidity()) return false;
    var fd = new FormData(fm);
    f.code = fd.get('code').trim(); f.level = fd.get('level'); f.type = fd.get('type'); f.title = fd.get('title').trim(); f.desc = fd.get('desc').trim(); f.controlIds = fd.getAll('ctrl');
    var i = d.findings.findIndex(function (x) { return x.id === f.id; });
    if (i >= 0) d.findings[i] = f; else d.findings.push(f);
    await Store.saveAudit(a.id); render();
  }, isNew ? null : async function () {
    var n = S.actions.filter(function (x) { return x.findingId === f.id; }).length;
    if (!confirm('Supprimer le finding ' + f.code + ' ?' + (n ? '\n' + n + ' action(s) seront détachées.' : ''))) return false;
    for (var i = 0; i < S.actions.length; i++) if (S.actions[i].findingId === f.id) { var x = clone(S.actions[i]); x.level = f.level; x.findingId = ''; await Store.save('actions', x); }
    d.findings = d.findings.filter(function (x) { return x.id !== f.id; });
    await Store.saveAudit(a.id); render();
  });
}

function actionControlIds(x) {
  var ids = (x.controlIds || []).slice();
  if (x.findingId) { var f = findFinding(x.auditId, x.findingId); if (f) f.controlIds.forEach(function (id) { if (ids.indexOf(id) < 0) ids.push(id); }); }
  return ids;
}
function actTable(a, d) {
  var acts = S.actions.filter(function (x) { return x.auditId === a.id; });
  var noAct = d.controls.filter(function (c) { return controlState(a.id, c).noAction; });
  var noActF = d.findings.filter(function (f) { return !acts.some(function (x) { return x.findingId === f.id; }); });
  var h = '<div class="blk"><div class="ch"><h3>Plans d\'action</h3><div class="row0">' +
    (canEdit() && acts.some(function (x) { return x.status === 'open'; }) ? '<button type="button" class="bs" data-act="rm-audit" data-audit="' + a.id + '">✉ Relancer les owners</button>' : '') +
    (canEdit() ? '<button type="button" class="bp" data-act="ac-new" data-audit="' + a.id + '">+ Action</button>' : '') + '</div></div>' + xlBar();
  if (noActF.length) h += '<div class="alert">⚠ ' + noActF.length + ' finding(s) sans action : ' + noActF.map(function (f) { return '<b>' + esc(f.code) + '</b>'; }).join(', ') + '</div>';
  if (noAct.length) h += '<div class="alert">⚠ ' + noAct.length + ' contrôle(s) défaillant(s) sans action : ' + noAct.map(function (c) { return '<b>' + esc(c.code || '?') + '</b>'; }).join(', ') + '</div>';
  h += '<table class="tb"><thead><tr><th style="width:18%">Finding</th><th style="width:8%">Niveau</th><th style="width:12%">Contrôles</th><th>Action</th><th style="width:15%">Owner</th><th style="width:9%">Échéance</th><th style="width:9%">Statut</th><th style="width:5%"></th></tr></thead><tbody>';
  if (!acts.length) h += '<tr><td colspan="8" class="empty">Aucune action.</td></tr>';
  acts.forEach(function (x) {
    var f = x.findingId ? findFinding(a.id, x.findingId) : null;
    h += '<tr><td class="sm">' + (f ? '<b>' + esc(f.code) + '</b> ' + esc(f.title) : '<span class="muted">—</span>') + '</td><td>' + bLevel(actionLevel(x)) + '</td><td><div class="chips">' + (ctrlChips(d, actionControlIds(x), a.id) || '<span class="muted sm">—</span>') + '</div></td>' +
      '<td>' + esc(x.title) + '</td><td class="sm">' + ownerCell(x) + '</td><td class="nowrap sm">' + dueCell(x) + '</td><td>' + bAct(x) + '</td>' +
      '<td>' + (canEdit() ? '<button type="button" class="ic" title="Modifier" data-act="ac-edit" data-id="' + x.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function ownerCell(x) {
  return esc(x.owner) + (x.ownerEmail ? '<div class="muted">' + esc(x.ownerEmail) + '</div>' : (x.status === 'open' ? '<div class="warn sm">e-mail manquant</div>' : '')) +
    (x.reminders && x.reminders.length ? '<div class="rmd">✉ relancé le ' + fmtDate(x.reminders[x.reminders.length - 1]) + (x.reminders.length > 1 ? ' (' + x.reminders.length + '×)' : '') + '</div>' : '');
}
function dueCell(x) {
  var n = actionShifts(x).length;
  if (!n) return esc(dueLabel(x.due));
  var tip = actionShifts(x).map(function (h) { return fmtDate(h.d) + ' : ' + dueLabel(h.from) + ' \u2192 ' + dueLabel(h.to) + ' \u2014 ' + (h.c || ''); }).join('\n');
  return esc(dueLabel(x.due)) + '<div class="shifted" title="' + esc(tip) + '">D\u00e9cal\u00e9e \u00d7' + n + ' <s>' + esc(dueLabel(actionInitial(x))) + '</s></div>';
}
function bAct(x) {
  if (x.status !== 'open') return '<span class="st st-closed" title="' + (x.closedAt ? 'Clôturée le ' + fmtDate(x.closedAt) : '') + '">Clôturée</span>';
  return actionLate(x) ? '<span class="st st-open">En retard</span>' : '<span class="st st-wip">Ouverte</span>';
}

function docIcon(n) { var e = (n || '').split('.').pop().toLowerCase(); return { pdf: '📕', ppt: '📙', pptx: '📙', xls: '📗', xlsx: '📗', doc: '📘', docx: '📘' }[e] || '📄'; }
function docsBlock(st) {
  var h = '<div class="blk dk"><h3>Documents</h3><ul class="docs">';
  if (!st.docs.length) h += '<li class="none">Aucun document pour cette étape</li>';
  st.docs.forEach(function (doc, i) {
    h += '<li><span class="di">' + docIcon(doc.name) + '</span><div class="dt">' + (doc.url ? '<a href="' + esc(doc.url) + '" target="_blank" rel="noopener">' + esc(doc.name) + '</a>' : esc(doc.name)) +
      '<div class="muted sm">' + esc(doc.by) + (doc.date ? ' · ' + esc(doc.date) : '') + '</div></div>' + (canEdit() ? '<button type="button" class="ic dg" title="Retirer" data-act="doc-del" data-i="' + i + '">✕</button>' : '') + '</li>';
  });
  h += '</ul>';
  if (canEdit()) h += '<div class="row"><label class="bs file">⤒ Déposer des fichiers<input type="file" multiple data-upload hidden></label><button type="button" class="bs" data-act="doc-link">🔗 Ajouter un lien</button></div>';
  return h + '</div>';
}
function reviewBlock(st) {
  var r = st.review;
  var h = '<div class="blk rev"><h3>Revue</h3>' + (r.validated ? '<div class="okb">✓ Revue validée par ' + esc(r.by) + ' le ' + esc(r.date) + '</div>' : '') +
    '<textarea id="rv-c" rows="4" placeholder="Commentaires de revue…"' + (canEdit() ? '' : ' readonly') + '>' + esc(r.comment) + '</textarea><div class="row">';
  if (canEdit()) h += '<button type="button" class="bs" data-act="rv-save">Enregistrer</button>';
  if (isAdmin()) h += r.validated ? '<button type="button" class="bs" data-act="rv-undo">Annuler la validation</button>' : '<button type="button" class="bp" data-act="rv-ok">✓ Valider la revue</button>';
  return h + '</div></div>';
}

// ═══════════════════════════════════════════════════════════════════
//  4. PLANS D'ACTION (+ relances)
// ═══════════════════════════════════════════════════════════════════
function filteredActions() {
  var f = UI.af, q = f.q.toLowerCase();
  return S.actions.filter(function (x) {
    if (f.status === 'late' && !actionLate(x)) return false;
    if (f.status && f.status !== 'late' && x.status !== f.status) return false;
    if (f.source === 'legacy' && x.auditId) return false;
    if (f.source === 'audit' && !x.auditId) return false;
    if (f.audit && x.auditId !== f.audit) return false;
    if (f.level && actionLevel(x) !== f.level) return false;
    if (f.due.length) { var d = actionDue(x); if (f.due.indexOf(d ? dueKey(d) : 'none') < 0) return false; }
    if (q && (x.title + ' ' + x.owner + ' ' + (x.ownerEmail || '')).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }).sort(function (a, b) { return (a.status === 'open' ? 0 : 1) - (b.status === 'open' ? 0 : 1) || (actionDue(a) || '9').localeCompare(actionDue(b) || '9'); });
}
// Filtre échéance : sélection multiple de trimestres « YYYY-Qn » (+ « none » = sans échéance)
function dueKey(iso) { return iso.slice(0, 4) + '-Q' + (Math.floor((+iso.slice(5, 7) - 1) / 3) + 1); }
function dueKeyLabel(k) { return k === 'none' ? 'Sans échéance' : k.replace(/^(\d{4})-(Q\d)$/, '$2 $1'); }
function dueYears() {
  var ys = {}; S.actions.forEach(function (x) { var d = actionDue(x); if (d) ys[d.slice(0, 4)] = 1; }); ys[today().slice(0, 4)] = 1;
  return Object.keys(ys).sort();
}
function dueMulti() {
  var sel = UI.af.due, lab = !sel.length ? 'Toutes' : sel.length <= 2 ? sel.map(dueKeyLabel).join(', ') : sel.length + ' échéances';
  var h = '<div class="ms"><span class="flab-t">Échéance</span><button type="button" class="msb" data-act="due-toggle" aria-expanded="' + UI.afdOpen + '"><span>' + esc(lab) + '</span><i>▾</i></button>';
  if (UI.afdOpen) {
    h += '<div class="msp">' + dueYears().map(function (y) {
      return '<div class="msy"><b>' + y + '</b>' + [1, 2, 3, 4].map(function (q) { var k = y + '-Q' + q;
        return '<label class="mq"><input type="checkbox" data-afdue="' + k + '"' + (sel.indexOf(k) >= 0 ? ' checked' : '') + '> Q' + q + '</label>'; }).join('') + '</div>';
    }).join('') + '<div class="msy"><label class="mq"><input type="checkbox" data-afdue="none"' + (sel.indexOf('none') >= 0 ? ' checked' : '') + '> Sans échéance</label>' +
      '<span class="grow"></span><button type="button" class="lnk" data-act="due-clear">Tout effacer</button></div></div>';
  }
  return h + '</div>';
}
function vActions() {
  var f = UI.af, list = filteredActions();
  var nOpen = S.actions.filter(function (x) { return x.status === 'open'; }).length, nLeg = S.actions.filter(function (x) { return !x.auditId; }).length;
  var nLate = S.actions.filter(function (x) { return actionLate(x); }).length, nNoMail = S.actions.filter(function (x) { return x.status === 'open' && !isEmail(x.ownerEmail); }).length;
  var sel = Object.keys(UI.sel).filter(function (k) { return UI.sel[k]; });
  var h = pageHead('Plans d\'action', 'Actions issues des findings d\'audit et actions legacy', canEdit() ? '<button type="button" class="bp" data-act="ac-new">+ Nouvelle action</button>' : '');
  h += '<div class="kpis">' + kpi(S.actions.length, 'Actions') + kpi(nOpen, 'Ouvertes', 'wip') + kpi(nLate, 'En retard', 'red') + kpi(S.actions.length - nOpen, 'Clôturées', 'done') +
    kpi(nNoMail, 'Sans e-mail owner', 'todo', 'actions ouvertes') + '</div>';
  h += '<div class="flt card"><label>Statut <select data-af="status">' + opts([{ v: 'open', l: 'Ouvertes' }, { v: 'late', l: 'En retard' }, { v: 'closed', l: 'Clôturées' }], f.status, 'Tous') + '</select></label>' +
    dueMulti() +
    '<label>Niveau <select data-af="level">' + opts(AF2.LEVELS.map(function (x) { return { v: x.k, l: x.l }; }), f.level, 'Tous') + '</select></label>' +
    '<label>Origine <select data-af="source">' + opts([{ v: 'audit', l: 'Audits' }, { v: 'legacy', l: 'Legacy' }], f.source, 'Toutes') + '</select></label>' +
    '<label>Audit <select data-af="audit">' + opts(S.plan.filter(function (a) { return a.type !== 'Other'; }).map(function (a) { return { v: a.id, l: a.title }; }), f.audit, 'Tous') + '</select></label>' +
    '<label class="grow">Recherche <input data-af="q" value="' + esc(f.q) + '" placeholder="Action, owner, e-mail…"></label></div>';
  if (canEdit()) h += '<div class="selbar"><span class="sm"><b>' + sel.length + '</b> action(s) sélectionnée(s)</span>' +
    (function () {
      var shown = list.filter(function (x) { return x.status === 'open'; }).length;
      return '<button type="button" class="bs sm" data-act="sel-shown"' + (shown ? '' : ' disabled') + '>Sélectionner les ' + shown + ' action(s) ouverte(s) affichée(s)' +
        (f.due.length ? ' — échéance : ' + f.due.map(dueKeyLabel).join(', ') : '') + '</button>';
    })() +
    '<button type="button" class="bs sm" data-act="sel-late">Sélectionner les actions en retard</button>' +
    (sel.length ? '<button type="button" class="bs sm" data-act="sel-none">Désélectionner</button>' : '') + '<span class="grow"></span>' +
    '<button type="button" class="bp"' + (sel.length ? '' : ' disabled') + ' data-act="rm-sel">✉ Relancer les owners</button></div>';
  h += '<div class="card"><table class="tb"><thead><tr>' + (canEdit() ? '<th style="width:30px"></th>' : '') + '<th>Action</th><th>Audit / Finding</th><th>Niveau</th><th>Contrôles</th><th>Owner</th><th>Échéance</th><th>Statut</th><th></th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td colspan="9" class="empty">Aucune action pour ces filtres.</td></tr>';
  list.forEach(function (x) {
    var a = auditById(x.auditId), fd = a && x.findingId ? findFinding(a.id, x.findingId) : null;
    var cs = actionControlIds(x).map(function (id) { var fc = findControl(id); return fc ? '<span class="code">' + esc(fc.control.code || '?') + '</span>' : ''; }).join('');
    h += '<tr>' + (canEdit() ? '<td>' + (x.status === 'open' ? '<input type="checkbox" data-sel="' + x.id + '"' + (UI.sel[x.id] ? ' checked' : '') + ' aria-label="Sélectionner">' : '') + '</td>' : '') +
      '<td><div class="tt">' + esc(x.title) + '</div>' + (x.comment ? '<div class="muted sm">' + esc(x.comment) + '</div>' : '') + '</td>' +
      '<td class="sm">' + (a ? esc(a.title) + (fd ? '<div class="muted">' + esc(fd.code) + ' – ' + esc(fd.title) + '</div>' : '') : '<span class="ty ty-legacy">Legacy</span>') + '</td>' +
      '<td>' + bLevel(actionLevel(x)) + '</td><td>' + (cs || '<span class="muted">—</span>') + '</td><td class="sm">' + ownerCell(x) + '</td><td class="nowrap sm">' + dueCell(x) + '</td><td>' + bAct(x) + '</td>' +
      '<td class="nowrap r">' + (canEdit() ? (x.status === 'open' && isEmail(x.ownerEmail) ? '<button type="button" class="ic" title="Relancer l\'owner" data-act="rm-one" data-id="' + x.id + '">✉</button>' : '') +
        '<button type="button" class="bs sm" data-act="ac-toggle" data-id="' + x.id + '">' + (x.status === 'open' ? 'Clôturer' : 'Rouvrir') + '</button><button type="button" class="ic" title="Modifier" data-act="ac-edit" data-id="' + x.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function knownEmails() {
  var m = {};
  S.actions.forEach(function (x) { if (isEmail(x.ownerEmail)) m[x.ownerEmail.toLowerCase()] = x.owner; });
  S.users.forEach(function (u) { if (isEmail(u.email)) m[u.email] = u.name; });
  return m;
}
function actionForm(x, presetAudit, presetFinding) {
  var isNew = !x;
  x = x || { id: uid('ac'), title: '', owner: '', ownerEmail: '', due: '', status: 'open', auditId: presetAudit || '', findingId: presetFinding || '', level: '', controlIds: [], comment: '', closedAt: '', reminders: [], dueInitial: '', history: [] };
  var km = knownEmails(), oldDue = isNew ? '' : normDue(x.due);
  var body = '<form id="fm" class="fm"><label class="full">Action<textarea name="title" rows="2" required>' + esc(x.title) + '</textarea></label>' +
    '<label>Owner<input name="owner" value="' + esc(x.owner) + '" required></label>' +
    '<label>E-mail de l\'owner<input name="ownerEmail" type="email" list="dl-mails" value="' + esc(x.ownerEmail) + '" placeholder="prenom.nom@74software.com"></label>' +
    '<datalist id="dl-mails">' + Object.keys(km).map(function (e) { return '<option value="' + esc(e) + '">' + esc(km[e] || '') + '</option>'; }).join('') + '</datalist>' +
    '<label>Échéance (YYYYQQ)<input name="due" value="' + esc(normDue(x.due)) + '" placeholder="ex. 2026Q3" required title="Trimestre au format YYYYQQ, par ex. 2026Q3 (une date AAAA-MM-JJ est aussi acceptée)"></label>' +
    (isNew ? '' : '<div class="full shiftbox" id="fm-shift"><div class="sm muted">Échéance initiale : <b>' + esc(dueLabel(actionInitial(x))) + '</b>' + (actionShifts(x).length ? ' · ' + actionShifts(x).length + ' décalage(s) déjà enregistré(s)' : '') + '</div>' + fcHistoryHTML(x) +
      '<label class="full" id="fm-shiftc">Motif du décalage (obligatoire si l\'échéance change)<textarea name="shiftc" rows="2" placeholder="Pourquoi l\'échéance est-elle décalée ?"></textarea></label></div>') +
    '<label>Statut<select name="status">' + opts([{ v: 'open', l: 'Ouverte' }, { v: 'closed', l: 'Clôturée' }], x.status) + '</select></label>' +
    '<label id="fm-cdate">Date de clôture<input name="closedAt" type="date" value="' + esc(x.closedAt) + '"></label>' +
    '<label>Audit<select name="auditId">' + opts(S.plan.filter(function (a) { return a.type !== 'Other'; }).map(function (a) { return { v: a.id, l: a.title }; }), x.auditId, '— Legacy (sans audit) —') + '</select></label>' +
    '<label class="full" id="fm-find">Finding<select name="findingId"></select></label>' +
    '<label id="fm-lvl">Niveau<select name="level">' + opts(AF2.LEVELS.map(function (l) { return { v: l.k, l: l.l }; }), x.level, '—') + '</select></label>' +
    '<fieldset class="full" id="fm-cbox"><legend>Contrôle(s) rattaché(s) — facultatif</legend><div class="chk chk-dom" id="fm-ctrls"></div></fieldset>' +
    '<label class="full">Commentaire<textarea name="comment" rows="2">' + esc(x.comment) + '</textarea></label></form>';
  modal(isNew ? 'Nouvelle action' : 'Modifier l\'action', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    x.title = fd.get('title').trim(); x.owner = fd.get('owner').trim(); x.ownerEmail = fd.get('ownerEmail').trim().toLowerCase(); x.due = normDue(fd.get('due'));
    if (!dueDate(x.due)) { toast('Échéance invalide : utilisez le format YYYYQQ, par ex. 2026Q3'); return false; }
    if (isNew) { x.dueInitial = x.due; x.history = []; }
    else if (oldDue && x.due !== oldDue) {
      var why = (fd.get('shiftc') || '').trim();
      if (!why) { toast('Indiquez le motif du décalage de l\'échéance'); return false; }
      if (!x.dueInitial) x.dueInitial = oldDue;
      x.history = (x.history || []).concat([{ d: today(), from: oldDue, to: x.due, c: why, by: S.user ? S.user.name : '' }]);
    }
    x.auditId = fd.get('auditId'); x.findingId = x.auditId ? (fd.get('findingId') || '') : ''; x.status = fd.get('status');
    x.level = x.auditId ? '' : fd.get('level');
    x.controlIds = x.auditId ? [] : fd.getAll('ctrl'); x.comment = fd.get('comment').trim();
    if (x.auditId && !x.findingId) { toast('Rattachez l\'action à un finding'); return false; }
    x.closedAt = x.status === 'closed' ? (fd.get('closedAt') || today()) : '';
    await Store.save('actions', x); toast('Action enregistrée'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer cette action ?')) return false;
    await Store.remove('actions', x.id); toast('Action supprimée'); render();
  });
  var fm = $('fm');
  fm.ownerEmail.addEventListener('change', function () { if (!fm.owner.value && km[fm.ownerEmail.value.toLowerCase()]) fm.owner.value = km[fm.ownerEmail.value.toLowerCase()]; });
  if (!isNew) { var syncShift = function () { $('fm-shiftc').style.display = normDue(fm.due.value) !== oldDue ? '' : 'none'; }; fm.due.addEventListener('input', syncShift); syncShift(); }
  var syncStatus = function () { $('fm-cdate').style.display = fm.status.value === 'closed' ? '' : 'none'; if (fm.status.value === 'closed' && !fm.closedAt.value) fm.closedAt.value = today(); };
  fm.status.addEventListener('change', syncStatus); syncStatus();
  var fill = function () {
    var aid = fm.auditId.value;
    $('fm-find').style.display = aid ? '' : 'none';
    $('fm-cbox').style.display = aid ? 'none' : '';
    $('fm-lvl').style.display = aid ? 'none' : '';
    if (aid) {
      var d = Store.getAudit(aid);
      fm.findingId.innerHTML = d.findings.length ? opts(d.findings.map(function (f) { return { v: f.id, l: f.code + ' – ' + f.title + ' (' + levelLabel(f.level) + ')' }; }), x.findingId, '— Choisir un finding —')
        : '<option value="">Aucun finding sur cet audit (à créer à l\'étape Rapport)</option>';
    } else {
      var all = allControls();
      $('fm-ctrls').innerHTML = all.length ? all.map(function (r) {
        return '<label><input type="checkbox" name="ctrl" value="' + r.control.id + '"' + (x.controlIds.indexOf(r.control.id) >= 0 ? ' checked' : '') + '><span><b>' + esc(r.control.code || '?') + '</b> ' + esc(r.control.desc) + ' <span class="muted sm">(' + esc(r.audit.title) + ')</span></span></label>';
      }).join('') : '<span class="muted">Aucun contrôle disponible.</span>';
    }
  };
  fm.auditId.addEventListener('change', fill); fill();
}

// ═══════════════════════════════════════════════════════════════════
//  5. RISK MATRIX
// ═══════════════════════════════════════════════════════════════════
function countStates(cs) { var n = { green: 0, orange: 0, red: 0, todo: 0 }; cs.forEach(function (x) { n[x.st.state]++; }); return n; }
function ctrlDetailTable(cs) {
  var h = '<table class="tb in"><thead><tr><th></th><th>Contrôle</th><th>Process / sous-process</th><th>Owner</th><th>Type · Fréq.</th><th>Audit</th><th>Mi</th><th>À date</th><th>Actions</th></tr></thead><tbody>';
  cs.forEach(function (x) {
    var c = x.control;
    h += '<tr><td>' + dot(x.st.state) + '</td><td><span class="code">' + esc(c.code || '?') + '</span> ' + esc(c.desc) + (c.riskDesc ? '<div class="muted sm">Risque : ' + esc(c.riskDesc) + '</div>' : '') + '</td>' +
      '<td class="sm">' + esc(procName(c.processId)) + (c.subProcess ? '<div class="muted">' + esc(c.subProcess) + '</div>' : '') + '</td><td class="sm">' + esc(c.owner) + '</td>' +
      '<td class="sm">' + esc([c.ctype, c.freq].filter(Boolean).join(' · ') || '—') + '</td>' +
      '<td class="nowrap sm"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button></td>' +
      '<td class="nowrap"><span class="cs cs-' + x.st.base + '">' + AF2.CSTATE[x.st.base] + '</span></td>' +
      '<td class="nowrap"><span class="cs cs-' + x.st.state + '">' + stateLabel(x.st) + '</span></td>' +
      '<td class="nowrap sm">' + (x.st.total ? (x.st.total - x.st.open) + '/' + x.st.total + ' clôturée(s)' : (x.st.noAction ? '<span class="warn">⚠ aucune</span>' : '—')) + '</td></tr>';
  });
  return h + '</tbody></table>';
}
function vMatrix() {
  var risks = sortedRisks(), covered = 0, tot = { green: 0, orange: 0, red: 0, todo: 0 }, ed = canEdit();
  var rows = risks.map(function (r) {
    var cs = controlsForRisk(r, UI.rm.latest); if (cs.length) covered++;
    var n = countStates(cs); Object.keys(n).forEach(function (k) { tot[k] += n[k]; });
    return { r: r, cs: cs };
  });
  var h = '';
  h += '<div class="kpis">' + kpi(covered + '<em>/' + risks.length + '</em>', 'Risques couverts') + kpi(tot.green, 'En place / Remédiés', 'done') + kpi(tot.orange, 'À renforcer', 'orange') + kpi(tot.red, 'À mettre en place', 'red') + kpi(tot.todo, 'À tester', 'todo') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Risques URD</h2>' + legend() + '</div>';
  h += '<table class="tb rm"><thead><tr><th style="width:5%"></th><th style="width:6%">Réf.</th><th>Risque URD</th><th style="width:12%">Brut</th><th style="width:22%">Maîtrise Mi → à date</th><th style="width:9%" class="r">Actions ouvertes</th><th style="width:12%">Net (URD)</th>' + (ed ? '<th style="width:4%"></th>' : '') + '</tr></thead><tbody>';
  if (!rows.length) h += '<tr><td colspan="8" class="empty">Aucun risque. Ajoutez-en avec « + Nouveau risque ».</td></tr>';
  rows.forEach(function (row) {
    var r = row.r, cs = row.cs, open = UI.rm.open[r.id], nOpen = cs.reduce(function (s, x) { return s + x.st.open; }, 0);
    var mi = { green: 0, orange: 0, red: 0 }, mf = { green: 0, orange: 0, red: 0 };
    cs.forEach(function (x) { if (x.st.base !== 'todo') { mi[x.st.base]++; mf[x.st.state]++; } });
    mi.total = mi.green + mi.orange + mi.red; mf.total = mf.green + mf.orange + mf.red;
    h += '<tr class="clk' + (open ? ' opened' : '') + '" data-rmtoggle="' + r.id + '"><td><button type="button" class="tgl" data-rmtoggle="' + r.id + '" aria-expanded="' + !!open + '" title="' + (cs.length ? 'Lister les contrôles' : 'Aucun contrôle') + '">' + (open ? '−' : '+') + (cs.length ? '<small>' + cs.length + '</small>' : '') + '</button></td>' +
      '<td><span class="ref">' + esc(r.ref || '—') + '</span></td><td><div class="tt">' + esc(r.title) + '</div><div class="muted sm">' + esc(r.owner) + (cs.length ? '' : ' · <span class="nc">Non couvert par l\'audit</span>') + '</div></td>' +
      '<td>' + bRisk(r.gross) + '</td>' +
      '<td>' + (mi.total ? '<div class="mimf">' + miniBar(mi) + miniBar(mf) + '</div>' : '') + '</td>' +
      '<td class="r">' + (nOpen ? '<span class="cnt-red">' + nOpen + '</span>' : '<span class="muted">0</span>') + '</td><td>' + bRisk(r.net) + '</td>' +
      (ed ? '<td class="r"><button type="button" class="ic" title="Modifier le risque" data-act="risk-edit" data-id="' + r.id + '">✎</button></td>' : '') + '</tr>';
    if (open) h += '<tr class="det"><td></td><td></td><td colspan="' + (ed ? 6 : 5) + '">' + (r.comment ? '<p class="just"><b>Justification brut → net :</b> ' + esc(r.comment) + '</p>' : '') +
      (cs.length ? ctrlDetailTable(cs) : '<p class="muted sm">Aucun contrôle identifié en audit de process. À considérer pour le plan d\'audit.</p>') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
// ── Cartographie brut / net (Impact × Probabilité, échelles 1 à 4, risques déplaçables)
function vCarto() {
  var mode = UI.mm === 'net' ? 'net' : 'gross', ed = canEdit(), rs = sortedRisks();
  var label = mode === 'gross' ? 'brut' : 'net';
  var bub = function (r) {
    return '<span class="bub' + (ed ? ' dr' : '') + (UI.mmSel === r.id ? ' sel' : '') + '" data-bub="' + r.id + '" title="' + esc((r.ref ? r.ref + ' — ' : '') + r.title) + '">' + esc(r.ref || '?') + '</span>';
  };
  var cells = '';
  for (var i = 4; i >= 1; i--) {
    cells += '<div class="mya"><b>' + i + '</b><small>' + AF2.IMPACT[i - 1] + '</small></div>';
    for (var p = 1; p <= 4; p++) {
      var here = rs.filter(function (r) { return r[mode].p === p && r[mode].i === i; });
      cells += '<div class="mc mc-' + riskLevel(p * i).k + '" data-p="' + p + '" data-i="' + i + '"><span class="mcs">' + (p * i) + '</span><div class="mcb">' + here.map(bub).join('') + '</div></div>';
    }
  }
  cells += '<div></div>' + [1, 2, 3, 4].map(function (p) { return '<div class="mxa"><b>' + p + '</b><small>' + AF2.PROB[p - 1] + '</small></div>'; }).join('');
  var unrated = rs.filter(function (r) { return !riskScore(r[mode]); });
  var h = '<div class="card"><div class="ch"><h2>Cartographie des risques — ' + label + '</h2><div class="segs" role="group" aria-label="Brut ou net">' +
    '<button type="button" class="seg' + (mode === 'gross' ? ' sel' : '') + '" data-act="mmode" data-k="gross">Brut</button><button type="button" class="seg' + (mode === 'net' ? ' sel' : '') + '" data-act="mmode" data-k="net">Net</button></div></div>' +
    '<div class="cmap"><div class="cmy">Impact</div><div class="cgrid">' + cells + '</div><div class="cmx">Probabilité (likelihood)</div></div>' +
    '<div class="cleg"><span><i class="lv-l"></i>Faible (1–3)</span><span><i class="lv-m"></i>Modéré (4–7)</span><span><i class="lv-h"></i>Élevé (8–11)</span><span><i class="lv-c"></i>Critique (12–16)</span>' +
    (ed ? '<span class="grow"></span><span class="muted sm">Glissez un risque dans une case pour modifier son niveau ' + label + '.</span>' : '') + '</div>' +
    (unrated.length ? '<div class="tray"><b>Non évalués (' + label + ')</b>' + unrated.map(bub).join('') + '</div>' : '') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Liste des risques</h2><span class="muted sm">' + rs.length + ' risque(s)</span></div><table class="tb"><thead><tr><th style="width:6%">Réf.</th><th>Risque URD</th><th style="width:11%">Brut</th><th style="width:11%">Net</th>' +
    (ed ? '<th style="width:30%">Niveau ' + label + ' (modifiable)</th>' : '') + '</tr></thead><tbody>';
  rs.forEach(function (r) {
    var worse = riskScore(r.net) && riskScore(r.gross) && riskScore(r.net) > riskScore(r.gross);
    h += '<tr class="' + (UI.mmSel === r.id ? 'sel' : '') + '"><td><span class="ref">' + esc(r.ref || '—') + '</span></td><td><div class="tt">' + esc(r.title) + '</div><div class="muted sm">' + esc(r.owner) + '</div></td>' +
      '<td>' + bRisk(r.gross) + '</td><td>' + bRisk(r.net) + (worse ? ' <span class="warn" title="Le net est supérieur au brut">⚠</span>' : '') + '</td>' +
      (ed ? '<td><div class="pi"><label>Probabilité<select data-cm="p" data-id="' + r.id + '">' + opts(AF2.PROB.map(function (n, k) { return { v: String(k + 1), l: (k + 1) + ' · ' + n }; }), r[mode].p ? String(r[mode].p) : '', '—') +
      '</select></label><label>Impact<select data-cm="i" data-id="' + r.id + '">' + opts(AF2.IMPACT.map(function (n, k) { return { v: String(k + 1), l: (k + 1) + ' · ' + n }; }), r[mode].i ? String(r[mode].i) : '', '—') + '</select></label></div></td>' : '') + '</tr>';
  });
  return h + '</tbody></table></div>';
}
function exportMatrix() {
  if (typeof XLSX === 'undefined') { toast('Bibliothèque Excel non chargée'); return; }
  var rows = [['Réf.', 'Risque URD', 'Owner risque', 'Brut P', 'Brut I', 'Brut score', 'Process', 'Sous-processus', 'Risk description', 'Contrôle #', 'Description', 'Existant', 'Owner contrôle', 'Type', 'Fréquence', 'Audit', 'Année', 'Tests Pass', 'Tests Fail', 'Maîtrise initiale (Mi)', 'Maîtrise à date', 'Actions clôturées', 'Actions total', 'Net P', 'Net I', 'Net score', 'Justification']];
  S.risks.forEach(function (r) {
    var base = [r.ref, r.title, r.owner, r.gross.p || '', r.gross.i || '', riskScore(r.gross) || ''];
    var net = [r.net.p || '', r.net.i || '', riskScore(r.net) || '', r.comment || ''];
    var cs = controlsForRisk(r, UI.rm.latest);
    if (!cs.length) rows.push(base.concat(['', '', '', 'Non couvert par l\'audit', '', '', '', '', '', '', '', '', '', '', '', '', '']).concat(net));
    cs.forEach(function (x) {
      var c = x.control, t = x.st.tests;
      rows.push(base.concat([procName(c.processId), c.subProcess, c.riskDesc, c.code, c.desc, c.existing ? 'Oui' : 'Non', c.owner, c.ctype, c.freq, x.audit.title, x.audit.year,
        t.filter(function (k) { return k.result === 'Pass'; }).length, t.filter(function (k) { return k.result === 'Fail'; }).length, AF2.CSTATE[x.st.base], stateLabel(x.st), x.st.total - x.st.open, x.st.total]).concat(net));
    });
  });
  var ws = XLSX.utils.aoa_to_sheet(rows), wb = XLSX.utils.book_new();
  ws['!cols'] = rows[0].map(function (h, i) { return { wch: [1, 8, 10, 26].indexOf(i) >= 0 ? 42 : 14 }; });
  XLSX.utils.book_append_sheet(wb, ws, 'Risk Matrix');
  XLSX.writeFile(wb, 'Risk_Matrix_' + today() + '.xlsx');
}

// ═══════════════════════════════════════════════════════════════════
//  6. ENVIRONNEMENT DE RISQUE
// ═══════════════════════════════════════════════════════════════════
function ctrlLines(cs, showRisk) {
  if (!cs.length) return '<div class="cl-none">Aucun contrôle identifié en audit de process</div>';
  return '<div class="cl">' + cs.map(function (x) {
    var c = x.control, r = showRisk ? riskById(c.riskId) : null;
    return '<div class="cl-r">' + dot(x.st.state) + '<span class="code">' + esc(c.code || '?') + '</span><span class="cl-d">' + esc(c.desc) + '</span>' +
      '<span class="cl-m">' + (showRisk ? (r ? bRiskRef(r) : '') : esc(procName(c.processId))) + '</span><span class="cl-m">' + esc(x.audit.title) + '</span>' +
      '<span class="cs cs-' + x.st.state + '">' + stateLabel(x.st) + '</span>' + (x.st.open ? '<span class="cnt-red" title="Actions ouvertes">' + x.st.open + '</span>' : '') + '</div>';
  }).join('') + '</div>';
}
function stateCounts(n) { return ['green', 'orange', 'red', 'todo'].map(function (k) { return n[k] ? '<span class="cs cs-' + k + '" title="' + AF2.CSTATE[k] + '">' + n[k] + '</span>' : ''; }).join(''); }
function riskRows() {
  return sortedRisks().map(function (r) {
    var cs = controlsForRisk(r, UI.rm.latest), n = countStates(cs);
    var mi = { green: 0, orange: 0, red: 0 }, mf = { green: 0, orange: 0, red: 0 };
    cs.forEach(function (x) { if (x.st.base !== 'todo') { mi[x.st.base]++; mf[x.st.state]++; } });
    mi.total = mi.green + mi.orange + mi.red; mf.total = mf.green + mf.orange + mf.red;
    return { r: r, cs: cs, n: n, mi: mi, mf: mf, open: cs.reduce(function (s, x) { return s + x.st.open; }, 0) };
  });
}
function chainRows(cs) {
  var groups = [], idx = {};
  cs.forEach(function (x) { if (idx[x.audit.id] === undefined) { idx[x.audit.id] = groups.length; groups.push({ audit: x.audit, items: [] }); } groups[idx[x.audit.id]].items.push(x); });
  var h = '<div class="tbw"><table class="tb chain"><thead><tr><th style="width:27%">Contrôle</th><th style="width:15%">Test<small>maîtrise initiale</small></th><th style="width:19%">Finding</th><th style="width:25%">Action</th><th style="width:14%">Maîtrise finale</th></tr></thead><tbody>';
  groups.forEach(function (g) {
    h += '<tr class="ag"><td colspan="5"><button type="button" class="lnk" data-open="' + g.audit.id + '">' + esc(g.audit.title) + ' →</button> <span class="muted sm">' + esc(periodOf(g.audit)) + '</span></td></tr>';
    g.items.forEach(function (x) {
      var c = x.control, st = x.st, d = S.auditData[x.audit.id] || emptyAuditData();
      var fs = d.findings.filter(function (f) { return f.controlIds.indexOf(c.id) >= 0; });
      var as = actionsForControl(x.audit.id, c.id);
      var p = st.tests.filter(function (t) { return t.result === 'Pass'; }).length, fl = st.tests.filter(function (t) { return t.result === 'Fail'; }).length;
      var testPills = !c.existing ? '<span class="tr tr-na">Contrôle inexistant</span>' :
        (p || fl) ? (p ? '<span class="tr tr-pass">' + p + ' Pass</span>' : '') + (fl ? '<span class="tr tr-fail">' + fl + ' Fail</span>' : '') : '<span class="tr tr-na">Non testé</span>';
      var tc = '<div>' + testPills + '</div><div class="mt4"><span class="cs cs-' + st.base + '">' + AF2.CSTATE[st.base] + '</span></div>';
      var fc = fs.length ? fs.map(function (f) { return '<div class="fi"><b>' + esc(f.code) + '</b> ' + esc(f.title) + ' ' + bLevel(f.level) + '</div>'; }).join('') :
        (st.noFinding ? '<span class="warn sm">⚠ aucun finding</span>' : '<span class="muted">—</span>');
      var ac = as.length ? as.map(function (a) { return '<div class="ai"><div>' + esc(a.title) + '</div><div class="muted sm">' + esc(a.owner) + ' · ' + esc(dueLabel(a.due)) + ' ' + bAct(a) + '</div></div>'; }).join('') :
        (st.noAction ? '<span class="warn sm">⚠ aucune action</span>' : '<span class="muted">—</span>');
      var fin = '<div class="fin"><span class="trans">' + dot(st.base) + '<i>→</i>' + dot(st.state) + '</span><span class="cs cs-' + st.state + '">' + stateLabel(st) + '</span></div>' +
        (st.total ? '<div class="muted sm mt4">' + (st.total - st.open) + '/' + st.total + ' action(s) clôturée(s)</div>' : '');
      h += '<tr><td><span class="code">' + esc(c.code || '?') + '</span> ' + esc(c.desc) + '<div class="muted sm mt4">' + esc([c.owner, c.ctype, c.freq].filter(Boolean).join(' · ')) + '</div></td><td>' + tc + '</td><td>' + fc + '</td><td>' + ac + '</td><td>' + fin + '</td></tr>';
    });
  });
  return h + '</tbody></table></div>';
}
function riskDetail(w) {
  var r = w.r;
  var h = '<div class="rd"><div class="rd-h"><span class="ref lg">' + esc(r.ref || '—') + '</span><div class="grow"><h2>' + esc(r.title) + '</h2><div class="muted sm">' + esc(r.owner) +
    (r.processIds && r.processIds.length ? ' · ' + r.processIds.map(procName).map(esc).join(', ') : '') + '</div></div>' +
    '<div class="rd-k"><div><small>Brut</small>' + bRisk(r.gross) + '</div><span class="arr">→</span><div><small>Net</small>' + bRisk(r.net) + '</div></div>' +
    (canEdit() ? '<button type="button" class="ic" title="Modifier le risque" data-act="risk-edit" data-id="' + r.id + '">✎</button>' : '') + '</div>';
  if (r.comment) h += '<p class="rd-c"><b>Justification brut → net :</b> ' + esc(r.comment) + '</p>';
  if (!w.cs.length) return h + '<div class="rd-e"><b>Ce risque n\'est couvert par aucun audit de process.</b><p class="muted">Aucun contrôle n\'a été identifié : le risque net repose uniquement sur l\'évaluation du risk owner.</p>' +
    '<button type="button" class="bs" data-nav="plan">Voir le plan d\'audit</button></div></div>';
  h += '<div class="rd-s"><div><label>Maîtrise initiale <span>(après tests)</span></label>' + miniBar(w.mi) + '</div><div><label>Maîtrise finale <span>(après actions clôturées)</span></label>' + miniBar(w.mf) + '</div></div>';
  h += '<div class="rd-l">' + legend() + '<span class="muted sm">' + w.cs.length + ' contrôle(s) · ' + w.open + ' action(s) ouverte(s)</span></div>';
  return h + chainRows(w.cs) + '</div>';
}
function vRiskChain() {
  var rows = riskRows(), f = UI.rm.filter || 'all';
  var cnt = { all: rows.length, todo: 0, none: 0 };
  rows.forEach(function (w) { if (w.open || w.n.red || w.n.orange) cnt.todo++; if (!w.cs.length) cnt.none++; });
  var shown = rows.filter(function (w) { return f === 'todo' ? (w.open || w.n.red || w.n.orange) : f === 'none' ? !w.cs.length : true; });
  var sel = shown.find(function (w) { return w.r.id === UI.rm.sel; }) || shown[0];
  var pill = function (k, l) { return '<button type="button" class="pill' + (f === k ? ' sel' : '') + '" data-rfilter="' + k + '">' + l + ' <b>' + cnt[k] + '</b></button>'; };
  var h = '<div class="rsplit"><aside class="rlist"><div class="rfil">' + pill('all', 'Tous') + pill('todo', 'À traiter') + pill('none', 'Non couverts') + '</div><div class="ritems">';
  if (!shown.length) h += '<p class="empty">Aucun risque pour ce filtre.</p>';
  shown.forEach(function (w) {
    var r = w.r;
    h += '<button type="button" class="ri' + (sel && sel.r.id === r.id ? ' sel' : '') + '" data-rsel="' + r.id + '"><div class="ri-1"><span class="ref">' + esc(r.ref || '—') + '</span><span class="ri-t">' + esc(r.title) + '</span>' +
      (w.open ? '<span class="cnt-red" title="Actions ouvertes">' + w.open + '</span>' : '') + '</div><div class="ri-2">' +
      (w.mf.total ? miniBar(w.mf) : '<span class="nc">' + (w.cs.length ? 'À tester' : 'Non couvert') + '</span>') + bRisk(r.net) + '</div></button>';
  });
  h += '</div></aside><section>' + (sel ? riskDetail(sel) : '<div class="rd"><p class="empty">Sélectionnez un risque.</p></div>') + '</section></div>';
  return h;
}
function vProcessTab() {
  var h = '<div class="card"><div class="ch"><h2>Audit Universe</h2><label class="inl"><input type="checkbox" data-rm="onlyctrl"' + (UI.rm.onlyCtrl ? ' checked' : '') + '> Process avec contrôles uniquement</label>' + legend() + '</div><div class="tbw"><table class="tb univ"><thead><tr><th style="width:13%">Domaine</th><th style="width:17%">Process</th><th style="width:27%">Contrôle</th><th style="width:19%">Risque URD</th><th style="width:12%">Audit</th><th style="width:12%">Maîtrise finale</th></tr></thead><tbody>';
  var groups = procsByDomain(activeProcs());
  if (!groups.length) h += '<tr><td colspan="6" class="empty">Aucun process.</td></tr>';
  groups.forEach(function (g) {
    var rows = g.procs.map(function (p) { return { p: p, cs: controlsForProcess(p, UI.rm.latest) }; });
    if (UI.rm.onlyCtrl) rows = rows.filter(function (r) { return r.cs.length; });
    if (!rows.length) return;
    var dspan = rows.reduce(function (t, r) { return t + Math.max(1, r.cs.length); }, 0), firstRow = true;
    rows.forEach(function (r) {
      var n = Math.max(1, r.cs.length), p = r.p;
      var au = S.plan.filter(function (a) { return a.type === 'Process' && a.processIds.indexOf(p.id) >= 0; }).map(function (a) { return periodOf(a); });
      for (var i = 0; i < n; i++) {
        h += '<tr class="' + (i === 0 ? 'ps' : '') + (firstRow ? ' ds' : '') + '">';
        if (firstRow) { h += '<td class="dcell" rowspan="' + dspan + '">' + esc(g.domain) + '</td>'; firstRow = false; }
        if (i === 0) h += '<td class="pcell" rowspan="' + n + '"><div class="row0"><div class="grow tt">' + esc(p.name) + '</div>' +
          (canEdit() ? '<button type="button" class="ic" title="Modifier" data-act="proc-edit" data-id="' + p.id + '">✎</button>' : '') + '</div>' +
          '<div class="muted sm">' + (au.length ? 'Audité : ' + esc(au.join(', ')) : '<span class="nc">Jamais audité</span>') + '</div></td>';
        if (r.cs.length) {
          var x = r.cs[i], c = x.control, rk = c.riskId ? riskById(c.riskId) : null;
          h += '<td><span class="code">' + esc(c.code || '?') + '</span> ' + esc(c.desc) + '</td>' +
            '<td>' + (rk ? '<span class="rref">' + esc(rk.ref || '—') + '</span> ' + esc(rk.title) : '<span class="muted">—</span>') + '</td>' +
            '<td class="sm"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button></td>' +
            '<td><span class="cs cs-' + x.st.state + '">' + stateLabel(x.st) + '</span></td>';
        } else {
          var rs = S.risks.filter(function (k) { return k.processIds.indexOf(p.id) >= 0; });
          h += '<td colspan="2" class="muted sm">' + (rs.length ? 'Risques rattachés : ' + rs.map(bRiskRef).join('') : 'Aucun risque URD rattaché') + '</td><td colspan="2" class="nc">Aucun contrôle identifié</td>';
        }
        h += '</tr>';
      }
    });
  });
  return h + '</tbody></table></div></div>';
}
function vMatrixPage() {
  var tab = UI.mtab === 'carto' ? 'carto' : 'table';
  var right = (tab === 'table' ? '<label class="inl"><input type="checkbox" data-rm="latest"' + (UI.rm.latest ? ' checked' : '') + '> Dernier audit par process</label><button type="button" class="bs" data-act="rm-export">⤓ Export Excel</button>' : '') +
    (canEdit() ? '<button type="button" class="bp" data-act="risk-new">+ Nouveau risque</button>' : '');
  var h = pageHead('Matrice des risques', 'Risques URD : maîtrise par les contrôles et cartographie brut / net', right);
  h += '<div class="tabs"><button type="button" class="tab' + (tab === 'table' ? ' sel' : '') + '" data-act="mtab" data-k="table">Risques &amp; maîtrise</button>' +
    '<button type="button" class="tab' + (tab === 'carto' ? ' sel' : '') + '" data-act="mtab" data-k="carto">Cartographie brut / net</button></div>';
  return h + (tab === 'carto' ? vCarto() : vMatrix());
}
function procMulti() {
  var sel = UI.pc.sel, procs = activeProcs();
  var lab = !sel.length ? 'Tous les process' : sel.length <= 2 ? sel.map(procName).join(', ') : sel.length + ' process';
  var h = '<div class="ms"><span class="flab-t">Process</span><button type="button" class="msb" data-act="pc-toggle" aria-expanded="' + UI.pc.open + '"><span>' + esc(lab) + '</span><i>▾</i></button>';
  if (UI.pc.open) {
    h += '<div class="msp pcp">' + procsByDomain(procs).map(function (g) {
      var all = g.procs.every(function (p) { return sel.indexOf(p.id) >= 0; });
      return '<div class="pcd"><label class="mq pcdh"><input type="checkbox" data-pcdom="' + esc(g.domain) + '"' + (all ? ' checked' : '') + '> <b>' + esc(g.domain) + '</b></label>' +
        g.procs.map(function (p) { return '<label class="mq"><input type="checkbox" data-pcsel="' + p.id + '"' + (sel.indexOf(p.id) >= 0 ? ' checked' : '') + '> ' + esc(p.name) + '</label>'; }).join('') + '</div>';
    }).join('') + '<div class="msy"><span class="grow"></span><button type="button" class="lnk" data-act="pc-clear">Tout effacer</button></div></div>';
  }
  return h + '</div>';
}
function vProcCtrl() {
  var right = '<label class="inl"><input type="checkbox" data-rm="latest"' + (UI.rm.latest ? ' checked' : '') + '> Dernier audit par process</label>' +
    (canEdit() ? '<button type="button" class="bp" data-act="proc-new">+ Nouveau process</button>' : '');
  var h = pageHead('Process & contrôles', 'Pour chaque contrôle : maîtrise initiale, maîtrise finale et actions', right);
  h += '<div class="flt card">' + procMulti() + '<label class="inl"><input type="checkbox" data-rm="onlyctrl"' + (UI.rm.onlyCtrl ? ' checked' : '') + '> Process avec contrôles uniquement</label><span class="grow"></span>' + legend() + '</div>';
  var sel = UI.pc.sel, nProc = 0, nCtl = 0, body = '';
  procsByDomain(activeProcs()).forEach(function (g) {
    var rows = g.procs.filter(function (p) { return !sel.length || sel.indexOf(p.id) >= 0; }).map(function (p) { return { p: p, cs: controlsForProcess(p, UI.rm.latest) }; });
    if (UI.rm.onlyCtrl && !sel.length) rows = rows.filter(function (r) { return r.cs.length; });
    if (!rows.length) return;
    body += '<div class="dh">' + esc(g.domain) + '</div>';
    rows.forEach(function (r) {
      var p = r.p, cs = r.cs, mf = { green: 0, orange: 0, red: 0 };
      cs.forEach(function (x) { if (x.st.base !== 'todo') mf[x.st.state]++; }); mf.total = mf.green + mf.orange + mf.red;
      var au = S.plan.filter(function (a) { return a.type === 'Process' && a.processIds.indexOf(p.id) >= 0; }).map(function (a) { return periodOf(a); });
      nProc++; nCtl += cs.length;
      body += '<div class="card pcard"><div class="pch"><div class="grow"><span class="tt">' + esc(p.name) + '</span><div class="muted sm">' + (au.length ? 'Audité : ' + esc(au.join(', ')) : '<span class="nc">Jamais audité</span>') + (cs.length ? ' · ' + cs.length + ' contrôle(s)' : '') + '</div></div>' + (cs.length ? '' : '<span class="nc">Aucun contrôle identifié</span>') +
        (mf.total ? '<div class="pcb">' + miniBar(mf) + '</div>' : '') + (canEdit() ? '<button type="button" class="ic" title="Modifier le process" data-act="proc-edit" data-id="' + p.id + '">✎</button>' : '') + '</div>';
      if (cs.length) {
        body += '<div class="tbw"><table class="tb pct"><thead><tr><th style="width:38%">Contrôle</th><th style="width:16%">Audit</th><th style="width:14%">Maîtrise initiale</th><th style="width:20%">Maîtrise finale</th><th style="width:12%" class="r">Actions<small>ouvertes / total</small></th></tr></thead><tbody>';
        cs.forEach(function (x) {
          var c = x.control, st = x.st;
          body += '<tr><td><span class="code">' + esc(c.code || '?') + '</span> ' + esc(c.desc) + '</td>' +
            '<td class="sm"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button><div class="muted sm">' + esc(periodOf(x.audit)) + '</div></td>' +
            '<td><span class="cs cs-' + st.base + '">' + AF2.CSTATE[st.base] + '</span></td>' +
            '<td><div class="fin"><span class="trans">' + dot(st.base) + '<i>→</i>' + dot(st.state) + '</span><span class="cs cs-' + st.state + '">' + stateLabel(st) + '</span></div></td>' +
            '<td class="r">' + (st.total ? (st.open ? '<span class="cnt-red" title="Actions ouvertes">' + st.open + '</span> / ' : '') + st.total : (st.noAction ? '<span class="warn" title="Aucune action">0</span>' : '<span class="muted">—</span>')) + '</td></tr>';
        });
        body += '</tbody></table></div>';
      }
      body += '</div>';
    });
  });
  if (!body) body = '<div class="card"><p class="empty">Aucun process pour ce filtre.</p></div>';
  return h + '<p class="muted sm pcs">' + nProc + ' process · ' + nCtl + ' contrôle(s)</p>' + body;
}
function pi(name, val, arr) { return '<select name="' + name + '"><option value="0">—</option>' + arr.map(function (l, i) { return '<option value="' + (i + 1) + '"' + (val === i + 1 ? ' selected' : '') + '>' + (i + 1) + ' – ' + l + '</option>'; }).join('') + '</select>'; }
function riskForm(r) {
  var isNew = !r;
  r = r || { id: uid('rk'), ref: '', title: '', description: '', owner: '', gross: { p: 0, i: 0 }, net: { p: 0, i: 0 }, processIds: [], comment: '' };
  var body = '<form id="fm" class="fm"><label>Réf. URD<input name="ref" value="' + esc(r.ref) + '" placeholder="R01"></label><label>Owner<input name="owner" value="' + esc(r.owner) + '"></label>' +
    '<label class="full">Intitulé<input name="title" value="' + esc(r.title) + '" required></label><label class="full">Description<textarea name="description" rows="2">' + esc(r.description) + '</textarea></label>' +
    '<fieldset><legend>Risque brut</legend><label>Probabilité' + pi('gp', r.gross.p, AF2.PROB) + '</label><label>Impact' + pi('gi', r.gross.i, AF2.IMPACT) + '</label></fieldset>' +
    '<fieldset><legend>Risque net (URD)</legend><label>Probabilité' + pi('np', r.net.p, AF2.PROB) + '</label><label>Impact' + pi('ni', r.net.i, AF2.IMPACT) + '</label></fieldset>' +
    '<label class="full">Justification brut → net<textarea name="comment" rows="2" placeholder="Principaux éléments de maîtrise retenus">' + esc(r.comment) + '</textarea></label>' +
    '<fieldset class="full"><legend>Process rattachés (en attendant le mapping risques URD / domaines)</legend><div class="chk chk-dom">' + procsByDomain(activeProcs()).map(function (g) {
      return '<div class="dgp"><div class="dgt">' + esc(g.domain) + '</div>' + g.procs.map(function (p) { return '<label><input type="checkbox" name="proc" value="' + p.id + '"' + (r.processIds.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + esc(p.name) + '</label>'; }).join('') + '</div>';
    }).join('') + '</div></fieldset></form>';
  modal(isNew ? 'Nouveau risque' : 'Modifier le risque', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    r.ref = fd.get('ref').trim(); r.owner = fd.get('owner').trim(); r.title = fd.get('title').trim(); r.description = fd.get('description').trim(); r.comment = fd.get('comment').trim();
    r.gross = { p: +fd.get('gp'), i: +fd.get('gi') }; r.net = { p: +fd.get('np'), i: +fd.get('ni') }; r.processIds = fd.getAll('proc');
    await Store.save('risks', r); toast('Risque enregistré'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer le risque « ' + r.title + ' » ?')) return false;
    await Store.remove('risks', r.id); render();
  });
}
function procForm(p) {
  var isNew = !p;
  p = p || { id: uid('p'), domain: '', name: '', archived: false };
  var doms = DOMAIN_ORDER.slice(); S.processes.forEach(function (x) { if (x.domain && doms.indexOf(x.domain) < 0) doms.push(x.domain); });
  modal(isNew ? 'Nouveau process' : 'Modifier le process', '<form id="fm" class="fm"><label>Domaine<select name="domain">' + opts(doms, p.domain) + '</select></label><label>Process<input name="pname" value="' + esc(p.name) + '" required></label></form>', async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    p.domain = f.domain.value; p.name = f.pname.value.trim();
    await Store.save('processes', p); render();
  }, isNew ? null : async function () {
    if (!confirm('Archiver ce process ?')) return false;
    p.archived = true; await Store.save('processes', p); render();
  }, 'Archiver');
}

// ═══════════════════════════════════════════════════════════════════
//  7. PARAMÈTRES
// ═══════════════════════════════════════════════════════════════════
function vSettings() {
  var h = pageHead('Paramètres', 'Mode : ' + (S.mode === 'sp' ? 'SharePoint (listes AF2_*)' : 'démonstration (données locales au navigateur)'));
  var missing = PROCESS_REFERENTIAL.filter(function (r) { return !S.processes.some(function (p) { return slug(p.name) === slug(r[1]); }); }).length;
  h += '<div class="card"><div class="ch"><h2>Référentiel des process</h2><span class="muted sm">' + PROCESS_REFERENTIAL.length + ' process · ' + DOMAIN_ORDER.length + ' domaines</span></div>' +
    '<p class="sm">' + (missing ? missing + ' process du référentiel absent(s) de l\'outil.' : 'Tous les process du référentiel sont présents.') + '</p>' +
    (canEdit() && missing ? '<button type="button" class="bp" data-act="seed-proc">Charger le référentiel</button>' : '') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Reprise des données V1</h2></div><p class="sm">Lit les listes de la V1 <b>sans les modifier</b> et alimente la V2. L\'opération peut être relancée : les éléments sont mis à jour, pas dupliqués.</p>';
  if (S.mode !== 'sp') h += '<p class="muted">Disponible uniquement en mode SharePoint.</p>';
  else if (!isAdmin()) h += '<p class="muted">Réservé aux administrateurs.</p>';
  else if (!UI.migPrep) h += '<button type="button" class="bp" data-act="mig-prep">1. Analyser la V1</button>';
  else {
    var p = UI.migPrep, nc = 0, nt = 0, nf = 0, nd = 0;
    Object.keys(p.auditData).forEach(function (k) { var d = p.auditData[k]; nc += d.controls.length; nt += d.tests.length; nf += d.findings.length; d.steps.forEach(function (s) { nd += s.docs.length; }); });
    h += '<div class="kpis">' + kpi(p.processes.length, 'Process') + kpi(p.risks.length, 'Risques Groupe') + kpi(p.plan.length, 'Missions') + kpi(nc, 'Contrôles', '', nt + ' tests') + kpi(nf, 'Findings') + kpi(nd, 'Documents') +
      kpi(p.actions.length, 'Actions', '', p.actions.filter(function (a) { return !a.auditId; }).length + ' legacy') + '</div>' +
      p.warnings.map(function (w) { return '<div class="alert">' + esc(w) + '</div>'; }).join('') +
      '<div class="row"><button type="button" class="bp" data-act="mig-run">2. Importer dans la V2</button><button type="button" class="bs" data-act="mig-cancel">Annuler</button><span id="mig-prog" class="muted sm" aria-live="polite"></span></div>';
  }
  h += '</div>';
  if (S.mode === 'sp' && isAdmin()) {
    h += '<div class="card"><div class="ch"><h2>Diagnostic de sauvegarde</h2></div><p class="sm">Teste la lecture et l\'écriture de chaque liste SharePoint de la V2 (un élément temporaire est créé puis supprimé).</p>' +
      '<button type="button" class="bs" data-act="diag-run">Lancer le test</button>';
    if (UI.diag) h += '<table class="tb in"><thead><tr><th>Liste</th><th>Lecture</th><th>Écriture</th></tr></thead><tbody>' + UI.diag.map(function (l) {
      return '<tr><td class="code">' + esc(l.list) + '</td><td>' + (l.read ? '<span class="cs cs-green">' + esc(l.read) + '</span>' : '<span class="cs cs-red">échec</span>') + '</td><td>' +
        (l.write ? '<span class="cs cs-green">OK</span>' : '<span class="cs cs-red">échec</span>') + (l.err ? '<div class="warn sm">' + esc(l.err) + '</div>' : '') + '</td></tr>'; }).join('') + '</tbody></table>';
    h += '</div>';
  }
  var dupNote = '';
  if (S.userDups && S.userDups.merged.length) dupNote += '<div class="alert">' + S.userDups.merged.length + ' doublon(s) de AF_Users fusionné(s) à l\'affichage : ' + S.userDups.merged.map(function (g) { return esc(g.join(' = ')); }).join(' ; ') + '. Supprimez les lignes en trop dans la liste SharePoint pour nettoyer définitivement.</div>';
  if (S.userDups && S.userDups.possible.length) dupNote += '<div class="alert">Doublon possible à vérifier dans AF_Users (nom incomplet) : ' + S.userDups.possible.map(esc).join(', ') + '.</div>';
  h += '<div class="card"><div class="ch"><h2>Utilisateurs</h2><span class="muted sm">Gérés dans la liste SharePoint AF_Users</span></div>' + dupNote + '<table class="tb"><tbody>' +
    S.users.map(function (u) { return '<tr><td style="width:40px"><span class="avs"><span class="av">' + esc(u.initials) + '</span></span></td><td class="tt">' + esc(u.name) + '</td><td class="sm muted">' + esc(u.email) + '</td><td><span class="ty ty-Other">' + esc(u.role) + '</span></td></tr>'; }).join('') + '</tbody></table></div>';
  if (S.mode === 'demo') h += '<div class="card"><div class="ch"><h2>Démo</h2></div><button type="button" class="bs" data-act="demo-reset">Réinitialiser les données de démo</button></div>';
  return h;
}

// ═══════════════════════════════════════════════════════════════════
//  MODALE
// ═══════════════════════════════════════════════════════════════════
function modal(title, body, onOk, onDel, delLabel) {
  $('mtitle').textContent = title; $('mbody').innerHTML = body; $('mok').textContent = 'Enregistrer';
  var del = $('mdel'); del.style.display = onDel ? '' : 'none'; del.textContent = delLabel || 'Supprimer';
  $('modal').classList.add('open');
  var close = function () { $('modal').classList.remove('open'); };
  $('mok').onclick = function () { busy(async function () { if (await onOk() !== false) close(); }); };
  del.onclick = function () { busy(async function () { if (await onDel() !== false) close(); }); };
  $('mcancel').onclick = close; $('mx').onclick = close;
  var first = $('mbody').querySelector('input:not([type=checkbox]),select,textarea'); if (first) first.focus();
}

// ═══════════════════════════════════════════════════════════════════
//  ÉVÉNEMENTS
// ═══════════════════════════════════════════════════════════════════
var _saveTimer = null;
var _savePending = null;
function saveAuditSoon() { var id = UI.auditId; _savePending = id; clearTimeout(_saveTimer); _saveTimer = setTimeout(function () { _savePending = null; Store.saveAudit(id).catch(function () {}); }, 700); }
function flushAuditSave() { if (!_savePending) return; var id = _savePending; _savePending = null; clearTimeout(_saveTimer); Store.saveAudit(id).catch(function () {}); }
document.addEventListener('visibilitychange', function () { if (document.visibilityState === 'hidden') flushAuditSave(); });
window.addEventListener('pagehide', flushAuditSave);
window.addEventListener('beforeunload', function (e) { if (_savePending) { flushAuditSave(); e.preventDefault(); e.returnValue = ''; } });
function firstOpenStep(id) { var d = Store.getAudit(id); var i = d.steps.findIndex(function (s) { return s.status !== 'done'; }); return i < 0 ? 5 : i; }

document.addEventListener('click', function (e) {
  if ((UI.afdOpen || UI.pc.open) && !e.target.closest('.ms')) { UI.afdOpen = false; UI.pc.open = false; render(); }
  var t = e.target.closest('[data-nav],[data-open],[data-step],[data-act],[data-result],[data-opinion],[data-rmtoggle],[data-rsel],[data-rfilter],[data-stepstatus],[data-rtab],[data-rptab],[data-rplang]');
  if (!t || t.disabled) return;
  if (t.dataset.nav) return go(t.dataset.nav);
  if (t.dataset.open) { e.stopPropagation(); return go('audit', { auditId: t.dataset.open, step: firstOpenStep(t.dataset.open) }); }
  if (t.dataset.step !== undefined) { UI.step = +t.dataset.step; return render(); }
  if (t.dataset.rmtoggle) { UI.rm.open[t.dataset.rmtoggle] = !UI.rm.open[t.dataset.rmtoggle]; return render(); }
  if (t.dataset.rsel || t.dataset.rfilter) {
    var lst = document.querySelector('.ritems'), sc = lst ? lst.scrollTop : 0;
    if (t.dataset.rsel) UI.rm.sel = t.dataset.rsel; else UI.rm.filter = t.dataset.rfilter;
    render(); lst = document.querySelector('.ritems'); if (lst && t.dataset.rsel) lst.scrollTop = sc; return;
  }
  if (t.dataset.rtab) { UI.rtab = t.dataset.rtab; return render(); }
  if (t.dataset.rptab) { rpInit().tab = t.dataset.rptab; return render(); }
  if (t.dataset.rplang) { rpInit().lang = t.dataset.rplang; return render(); }
  var a = auditById(UI.auditId), d = UI.auditId ? Store.getAudit(UI.auditId) : null;
  if (t.dataset.stepstatus) {
    d.steps[UI.step].status = t.dataset.stepstatus;
    var planChanged = false;
    if (UI.step === 4) {
      if (t.dataset.stepstatus === 'done' && !a.closedAt) { a.closedAt = today(); planChanged = true; }
      if (t.dataset.stepstatus !== 'done' && a.closedAt) { a.closedAt = ''; planChanged = true; }
    }
    render(); return busy(async function () { await Store.saveAudit(a.id); if (planChanged) await Store.save('plan', a); });
  }
  if (t.dataset.result) {
    var test = d.tests.find(function (x) { return x.id === t.dataset.id; });
    test.result = test.result === t.dataset.result ? '' : t.dataset.result;
    render(); return busy(function () { return Store.saveAudit(a.id); });
  }
  if (t.dataset.opinion) { a.opinion = a.opinion === t.dataset.opinion ? '' : t.dataset.opinion; render(); return busy(function () { return Store.save('plan', a); }); }
  var act = t.dataset.act, id = t.dataset.id;
  var openIds = function (list) { return list.filter(function (x) { return x.status === 'open'; }).map(function (x) { return x.id; }); };
  var H = {
    'op-print': function () { window.print(); },
    'fu-xls': function () { fuExport(); },
    'fc-new': function () { campForm(); }, 'fc-edit': function () { campForm(S.campaigns.find(function (c) { return c.id === FC_UI.id; })); },
    'fc-open': function () { FC_UI.id = t.dataset.id; FC_UI.aud = ''; FC_UI.st = ''; render(); }, 'fc-back': function () { FC_UI.id = ''; render(); },
    'fc-entry': function () { fcEntryForm(S.campaigns.find(function (c) { return c.id === FC_UI.id; }), S.actions.find(function (x) { return x.id === t.dataset.id; })); },
    'fc-toggle': function () { var c = S.campaigns.find(function (z) { return z.id === FC_UI.id; }); c.status = c.status === 'open' ? 'closed' : 'open'; busy(function () { return Store.save('campaigns', c); }); render(); },
    'fc-addall': function () { fcAddMissing(); }, 'fc-xls': function () { fcExport(); },
    'bu-tab': function () { BU_UI.tab = t.dataset.k; render(); },
    'bu-new': function () { buForm(null); },
    'bu-orph': function () { buOrphForm(); },
    'bu-edit': function () { buForm(S.buRepo.find(function (x) { return x.id === id; })); },
    'bu-pick': function () { document.querySelectorAll('#fm input[name=rc]').forEach(function (x) { x.checked = t.dataset.k === 'all' || (t.dataset.k === 'key' && x.dataset.key === '1'); }); },
    'bu-mode': function () { BU_UI.final = t.dataset.k === 'final'; render(); },
    'bu-tog': function () { BU_UI.open[t.dataset.p] = !BU_UI.open[t.dataset.p]; render(); },
    'bu-cell': function () { var same = BU_UI.sel && BU_UI.sel.c === t.dataset.c && BU_UI.sel.b === t.dataset.b; BU_UI.sel = (t.dataset.c && !same) ? { c: t.dataset.c, b: t.dataset.b } : null; render(); },
    'op-open': function () { var rr = rpInit(); rr.tab = 'onepager'; rr.opAudit = id; go('report'); },
    'mtab': function () { UI.mtab = t.dataset.k; render(); },
    'mmode': function () { UI.mm = t.dataset.k; render(); },
    'cm-new': function () { committeeForm(); },
    'cm-edit': function () { committeeForm(clone(S.committees.find(function (x) { return x.id === id; }))); },
    'plan-year': function () { UI.planYear = +t.dataset.y; render(); },
    'due-toggle': function () { UI.afdOpen = !UI.afdOpen; render(); },
    'due-clear': function () { UI.af.due = []; render(); },
    'pc-toggle': function () { UI.pc.open = !UI.pc.open; render(); },
    'pc-clear': function () { UI.pc.sel = []; render(); },
    'diag-go': function () { go('settings'); },
    'diag-run': function () {
      busy(async function () {
        var out = [];
        for (var name in AF2_SCHEMAS) {
          var line = { list: name };
          try { line.read = (await listItems(name)).length + ' élément(s)'; } catch (e) { line.err = 'Lecture : ' + cleanErr(e); out.push(line); continue; }
          try { await _spUpsertOrThrow(name, '__diag__', { Title: '__diag__' }); var sp = await findSpItemId(name, '__diag__'); if (sp) await deleteItem(name, sp); delete _spIdCache[name + '::__diag__']; line.write = true; }
          catch (e) { line.err = 'Écriture : ' + cleanErr(e); }
          out.push(line);
        }
        UI.diag = out; if (out.every(function (l) { return l.write; })) Store.err = '';
        render();
      });
    },
    'plan-new': function () { planForm(); },
    'plan-edit': function () { planForm(clone(auditById(id))); },
    'c-add': function () {
      if (a.type === 'BU') return buPicker(a, d, t.dataset.p);
      var pid = t.dataset.p, n = d.controls.filter(function (c) { return c.processId === pid; }).length + 1;
      var pre = (procName(pid).replace(/[^A-Za-z]/g, '').slice(0, 3) || 'CTL').toUpperCase();
      d.controls.push(normControl({ processId: pid, code: pre + '-' + String(n).padStart(2, '0') })); render(); saveAuditSoon();
    },
    'c-new': function () {
      if (a.type === 'BU') return buPicker(a, d, '');
      var procs = activeProcs();
      if (!procs.length) { toast('Aucun process : chargez le référentiel dans Paramètres'); return; }
      var def = (a.processIds && a.processIds[0]) || procs[0].id;
      modal('Ajouter un contrôle', '<form id="fm" class="fm"><label class="full">Process<select id="fm-proc">' + procsByDomain(procs).map(function (g) {
        return '<optgroup label="' + esc(g.domain) + '">' + g.procs.map(function (p) { return '<option value="' + p.id + '"' + (p.id === def ? ' selected' : '') + '>' + esc(p.name) + '</option>'; }).join('') + '</optgroup>'; }).join('') + '</select></label></form>',
        async function () {
          var pid = $('fm-proc').value, n = d.controls.filter(function (c) { return c.processId === pid; }).length + 1;
          var pre = (procName(pid).replace(/[^A-Za-z]/g, '').slice(0, 3) || 'CTL').toUpperCase();
          d.controls.push(normControl({ processId: pid, code: pre + '-' + String(n).padStart(2, '0') })); render(); saveAuditSoon();
        });
    },
    'c-del': function () {
      var c = d.controls[+t.dataset.c];
      if (!confirm('Supprimer le contrôle ' + (c.code || '') + ' ?\nIl sera retiré des tests et findings qui le couvrent.')) return;
      d.controls.splice(+t.dataset.c, 1);
      d.tests.forEach(function (x) { x.controlIds = x.controlIds.filter(function (k) { return k !== c.id; }); });
      d.findings.forEach(function (x) { x.controlIds = x.controlIds.filter(function (k) { return k !== c.id; }); });
      render(); saveAuditSoon();
    },
    't-new': function () { testForm(a, d); },
    't-edit': function () { testForm(a, d, clone(d.tests.find(function (x) { return x.id === id; }))); },
    't-del': function () { if (!confirm('Supprimer ce test ?')) return; d.tests = d.tests.filter(function (x) { return x.id !== id; }); render(); busy(function () { return Store.saveAudit(a.id); }); },
    'f-new': function () { findingForm(a, d); },
    'f-edit': function () { findingForm(a, d, clone(d.findings.find(function (x) { return x.id === id; }))); },
    'f-from': function () {
      var c = d.controls.find(function (x) { return x.id === t.dataset.c; });
      findingForm(a, d, { id: uid('f'), code: 'F' + (d.findings.length + 1), title: c.existing ? 'Contrôle non effectif : ' + c.desc : 'Contrôle absent : ' + c.desc,
        desc: '', type: c.existing ? 'operating' : 'design', level: 'moderate', controlIds: [c.id] });
    },
    'ac-new': function () { actionForm(null, t.dataset.audit); },
    'ac-edit': function () { actionForm(clone(S.actions.find(function (x) { return x.id === id; }))); },
    'ac-toggle': function () { var x = clone(S.actions.find(function (k) { return k.id === id; })); x.status = x.status === 'open' ? 'closed' : 'open'; x.closedAt = x.status === 'closed' ? today() : ''; delete UI.sel[x.id]; busy(async function () { await Store.save('actions', x); render(); }); },
    'sel-shown': function () { filteredActions().forEach(function (x) { if (x.status === 'open') UI.sel[x.id] = true; }); render(); },
    'sel-late': function () { S.actions.forEach(function (x) { if (actionLate(x)) UI.sel[x.id] = true; }); render(); },
    'sel-none': function () { UI.sel = {}; render(); },
    'rm-sel': function () { reminderModal(Object.keys(UI.sel).filter(function (k) { return UI.sel[k]; })); },
    'rm-one': function () { reminderModal([id]); },
    'rm-late': function () { reminderModal(S.actions.filter(function (x) { return actionLate(x); }).map(function (x) { return x.id; })); },
    'rm-audit': function () { reminderModal(openIds(S.actions.filter(function (x) { return x.auditId === t.dataset.audit; }))); },
    'rp-png': function () { svgToPng(t.dataset.id, t.dataset.name); },
    'rp-adddate': function () { var r = rpInit(); r.dates.push(today()); render(); },
    'rp-deldate': function () { var r = rpInit(); r.dates.splice(+t.dataset.i, 1); render(); },
    'doc-link': function () {
      var url = prompt('Lien SharePoint du document :'); if (!url) return;
      if (!/^https:\/\//i.test(url)) { toast('Le lien doit commencer par https://'); return; }
      var name = prompt('Nom affiché :', decodeURIComponent(url.split('/').pop().split('?')[0])) || url;
      d.steps[UI.step].docs.push({ id: uid('doc'), name: name, url: url, by: S.user.name, date: today() });
      render(); busy(function () { return Store.saveAudit(a.id); });
    },
    'doc-del': function () {
      var doc = d.steps[UI.step].docs[+t.dataset.i];
      if (!confirm('Retirer « ' + doc.name + ' » ?' + (doc.itemId ? '\nLe fichier sera aussi supprimé de SharePoint.' : ''))) return;
      busy(async function () { await Store.deleteDoc(doc); d.steps[UI.step].docs.splice(+t.dataset.i, 1); await Store.saveAudit(a.id); render(); });
    },
    'rv-save': function () { d.steps[UI.step].review.comment = $('rv-c').value; busy(async function () { await Store.saveAudit(a.id); toast('Commentaire enregistré'); }); },
    'rv-ok': function () { var r = d.steps[UI.step].review; r.comment = $('rv-c').value; r.validated = true; r.by = S.user.name; r.date = today(); busy(async function () { await Store.saveAudit(a.id); render(); }); },
    'rv-undo': function () { var r = d.steps[UI.step].review; r.validated = false; r.by = ''; r.date = ''; busy(async function () { await Store.saveAudit(a.id); render(); }); },
    'risk-new': function () { riskForm(); },
    'risk-edit': function () { riskForm(clone(S.risks.find(function (x) { return x.id === id; }))); },
    'proc-new': function () { procForm(); },
    'proc-edit': function () { procForm(clone(S.processes.find(function (x) { return x.id === id; }))); },
    'rm-export': exportMatrix,
    'xl-template': function () { xlTemplate(a, d); },
    'seed-proc': function () { busy(async function () { var n = await Store.seedProcesses(); toast(n + ' process ajouté(s)'); render(); }); },
    'mig-prep': function () { busy(async function () { UI.migPrep = await Migration.prepare(); render(); }); },
    'mig-cancel': function () { UI.migPrep = null; render(); },
    'mig-run': function () {
      if (!confirm('Importer les données V1 dans la V2 ?')) return;
      busy(async function () {
        await Migration.run(UI.migPrep, function (i, n) { var el = $('mig-prog'); if (el) el.textContent = i + ' / ' + n; });
        UI.migPrep = null; await Store._spLoad(); toast('Reprise terminée'); go('risks');
      });
    },
    'logout': function () { try { sessionStorage.removeItem('af_user'); } catch (e) {} location.href = '/.auth/logout?post_logout_redirect_uri=/'; },
    'demo-reset': function () { if (confirm('Réinitialiser ?')) { localStorage.removeItem(Store.DEMO_KEY); location.reload(); } }
  };
  if (H[act]) H[act]();
});

function setCtrlField(t) {
  var d = Store.getAudit(UI.auditId), c = d.controls[+t.dataset.c];
  if (t.dataset.bulink) { var rr0 = S.buRepo.find(function (x) { return x.code === t.value; }); if (rr0) buLink(c, rr0); saveAuditSoon(); return; }
  c[t.dataset.k] = t.dataset.k === 'existing' ? t.value === '1' : t.value;
  saveAuditSoon();
}
// Cartographie : glisser-déposer des risques dans la grille (souris et tactile)
document.addEventListener('pointerdown', function (e) {
  var b = e.target.closest ? e.target.closest('.bub.dr') : null;
  if (!b || e.button > 0) return;
  e.preventDefault();
  var id = b.dataset.bub, ghost = b.cloneNode(true), moved = false, sx = e.clientX, sy = e.clientY;
  ghost.classList.add('ghost'); document.body.appendChild(ghost);
  var cellAt = function (ev) { var el = document.elementFromPoint(ev.clientX, ev.clientY); return el && el.closest ? el.closest('.mc') : null; };
  var place = function (ev) { ghost.style.left = ev.clientX + 'px'; ghost.style.top = ev.clientY + 'px'; };
  place(e); b.classList.add('lift');
  var mv = function (ev) {
    if (!moved && Math.abs(ev.clientX - sx) + Math.abs(ev.clientY - sy) < 4) return;
    moved = true; place(ev);
    document.querySelectorAll('.mc.over').forEach(function (x) { x.classList.remove('over'); });
    var c = cellAt(ev); if (c) c.classList.add('over');
  };
  var up = function (ev) {
    window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    ghost.remove();
    var c = moved ? cellAt(ev) : null, r = S.risks.find(function (x) { return x.id === id; }), md = UI.mm === 'net' ? 'net' : 'gross';
    UI.mmSel = id;
    if (c && r) {
      var nv = { p: +c.dataset.p, i: +c.dataset.i };
      if (r[md].p !== nv.p || r[md].i !== nv.i) {
        r[md] = nv; render();
        toast((r.ref || 'Risque') + ' : ' + (md === 'gross' ? 'brut' : 'net') + ' = ' + AF2.PROB[nv.p - 1] + ' × ' + AF2.IMPACT[nv.i - 1] + ' (' + (nv.p * nv.i) + ')');
        busy(function () { return Store.save('risks', r); });
        return;
      }
    }
    render();
  };
  window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
});
document.addEventListener('input', function (e) {
  var t = e.target;
  if (t.dataset.e === 'c' && t.tagName !== 'SELECT') setCtrlField(t);
  if (t.dataset.af === 'q') { UI.af.q = t.value; clearTimeout(UI._q); UI._q = setTimeout(function () { render(); var el = document.querySelector('[data-af="q"]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 300); }
});
document.addEventListener('change', function (e) {
  var t = e.target;
  if (t.dataset.e === 'c' && t.tagName === 'SELECT') { setCtrlField(t); if (t.dataset.rr || t.dataset.k === 'riskId') render(); return; }
  if (t.hasAttribute('data-addproc') && t.value) {
    var d = Store.getAudit(UI.auditId), pid = t.value;
    var pre = (procName(pid).replace(/[^A-Za-z]/g, '').slice(0, 3) || 'CTL').toUpperCase();
    d.controls.push(normControl({ processId: pid, code: pre + '-01' })); render(); saveAuditSoon(); return;
  }
  if (t.dataset.cm) {
    var rk = S.risks.find(function (x) { return x.id === t.dataset.id; }), md = UI.mm === 'net' ? 'net' : 'gross';
    if (rk) { var nv = Object.assign({}, rk[md]); nv[t.dataset.cm] = +t.value || 0; rk[md] = nv; UI.mmSel = rk.id; render(); busy(function () { return Store.save('risks', rk); }); }
    return;
  }
  if (t.dataset.sel) { UI.sel[t.dataset.sel] = t.checked; return render(); }
  if (t.dataset.rpyear) {
    var r = rpInit(), arr = t.dataset.rpyear === 'env' ? r.years : r.ayears;
    var i = arr.indexOf(t.value); if (t.checked && i < 0) arr.push(t.value); if (!t.checked && i >= 0) arr.splice(i, 1);
    return render();
  }
  if (t.dataset.rpck) { rpInit()[t.dataset.rpck] = t.checked; return render(); }
  if (t.dataset.rpsel) { rpInit()[t.dataset.rpsel] = t.value; return render(); }
  if (t.dataset.rpdate !== undefined) { if (t.value) { rpInit().dates[+t.dataset.rpdate] = t.value; rpInit().dates.sort(); } return render(); }
  if (t.dataset.f) { UI.f[t.dataset.f] = t.value; return render(); }
  if (t.dataset.pcsel) { var pk = t.dataset.pcsel, pi2 = UI.pc.sel.indexOf(pk); if (t.checked && pi2 < 0) UI.pc.sel.push(pk); if (!t.checked && pi2 >= 0) UI.pc.sel.splice(pi2, 1); return render(); }
  if (t.dataset.pcdom !== undefined) {
    var g = procsByDomain(activeProcs()).find(function (x) { return x.domain === t.dataset.pcdom; });
    if (g) g.procs.forEach(function (pp) { var i3 = UI.pc.sel.indexOf(pp.id); if (t.checked && i3 < 0) UI.pc.sel.push(pp.id); if (!t.checked && i3 >= 0) UI.pc.sel.splice(i3, 1); });
    return render();
  }
  if (t.dataset.afdue) { var dk = t.dataset.afdue, di = UI.af.due.indexOf(dk); if (t.checked && di < 0) UI.af.due.push(dk); if (!t.checked && di >= 0) UI.af.due.splice(di, 1); return render(); }
  if (t.dataset.af && t.dataset.af !== 'q') { UI.af[t.dataset.af] = t.value; return render(); }
  if (t.dataset.fcimport !== undefined && t.files && t.files[0]) { var ff = t.files[0]; t.value = ''; busy(function () { return fcImport(ff); }); return; }
  if (t.dataset.fcaud) { var cc = S.campaigns.find(function (z) { return z.id === FC_UI.id; }); if (cc) { cc.assign[t.dataset.fcaud] = t.value; busy(function () { return Store.save('campaigns', cc); }); render(); } return; }
  if (t.dataset.fc) { FC_UI[t.dataset.fc] = t.value; return render(); }
  if (t.dataset.buimport !== undefined && t.files && t.files[0]) { var bf = t.files[0]; t.value = ''; busy(function () { return buImportRepo(bf); }); return; }
  if (t.dataset.burk) { var rr = S.buRepo.find(function (x) { return x.id === t.dataset.burk; }); if (rr) { rr.key = t.value === '1'; busy(function () { return Store.save('buRepo', rr); }); render(); } return; }
  if (t.dataset.bu) {
    var bk = t.dataset.bu;
    if (bk === 'year') { var yi = BU_UI.years.indexOf(t.value); if (t.checked && yi < 0) BU_UI.years.push(t.value); if (!t.checked && yi >= 0) BU_UI.years.splice(yi, 1); }
    else if (bk === 'dom') BU_UI.dom = t.value;
    else if (bk === 'latest') BU_UI.latest = t.checked;
    else if (bk === 'wip') BU_UI.wip = t.checked;
    else if (bk === 'key') BU_UI.keyOnly = t.checked;
    return render();
  }
  if (t.dataset.rm === 'latest') { UI.rm.latest = t.checked; return render(); }
  if (t.dataset.rm === 'onlyctrl') { UI.rm.onlyCtrl = t.checked; return render(); }
  if (t.hasAttribute('data-xlimport')) {
    var xf = t.files[0], xa = auditById(UI.auditId); t.value = '';
    if (xf) busy(function () { return xlImport(xa, Store.getAudit(xa.id), xf); });
    return;
  }
  if (t.hasAttribute('data-upload')) {
    var files = Array.prototype.slice.call(t.files), a = auditById(UI.auditId), ad = Store.getAudit(a.id), step = UI.step;
    busy(async function () {
      for (var k = 0; k < files.length; k++) ad.steps[step].docs.push(await Store.uploadDoc(a, step, files[k]));
      await Store.saveAudit(a.id); toast(files.length + ' document(s) ajouté(s)'); render();
    });
  }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('modal').classList.remove('open'); });

window.addEventListener('DOMContentLoaded', function () {
  Store.init().then(function () { $('loading').style.display = 'none'; $('app').style.display = ''; render(); }).catch(function (e) {
    console.error(e);
    var msg = /^ACCESS_DENIED/.test(e.message) ? 'Accès non autorisé pour ' + esc(e.message.split(':')[1]) + '. Demandez à un administrateur de vous ajouter dans AF_Users.' : 'Connexion impossible : ' + esc(e.message);
    $('loading').innerHTML = '<p>' + msg + '</p><p><a href="?demo=1">Ouvrir en mode démo</a> · <a href="/.auth/logout?post_logout_redirect_uri=/">Se déconnecter</a></p>';
  });
});
