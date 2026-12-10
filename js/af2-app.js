// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Vues
//  Écrans : Tableau de bord · Plan d'audit · Workflow · Plans d'action
//           Risk Matrix · Environnement de risque · Paramètres
// ═══════════════════════════════════════════════════════════════════

var UI = {
  view: 'dashboard',
  auditId: null, step: 0,
  f: { year: String(new Date().getFullYear()), auditor: '' },          // filtres tableau de bord
  af: { status: 'open', source: '', audit: '', q: '' },                  // filtres plans d'action
  rm: { latest: true, open: {} },                                        // risk matrix
  migPrep: null
};

function canEdit() { return S.user && S.user.role !== 'viewer'; }
function isAdmin() { return S.user && S.user.role === 'admin'; }
function userName(id) { var u = S.users.find(function (x) { return x.id === id || x.email === id; }); return u ? u.name : id; }
function userInit(id) { var u = S.users.find(function (x) { return x.id === id || x.email === id; }); return u ? (u.initials || initials(u.name)) : initials(id); }
function procName(id) { var p = S.processes.find(function (x) { return x.id === id; }); return p ? p.name : id; }
function auditById(id) { return S.plan.find(function (a) { return a.id === id; }); }
function $(id) { return document.getElementById(id); }

function toast(msg) {
  var t = $('toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, 2600);
}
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
  if (!s) return '<span class="rk rk-na" title="À saisir">à saisir</span>';
  return '<span class="rk rk-' + lv.k + '" title="Probabilité ' + AF2.PROB[x.p - 1] + ' × Impact ' + AF2.IMPACT[x.i - 1] + '">' + x.p + '×' + x.i + ' = ' + s + '</span>';
}
function dot(state) { return '<span class="dot dot-' + state + '"></span>'; }
function avatars(ids) { return (ids || []).map(function (i) { return '<span class="av" title="' + esc(userName(i)) + '">' + esc(userInit(i)) + '</span>'; }).join(''); }

// ═══════════════════════════════════════════════════════════════════
//  NAVIGATION
// ═══════════════════════════════════════════════════════════════════
var NAV = [
  { k: 'dashboard', l: 'Tableau de bord', i: '◻' },
  { k: 'plan', l: "Plan d'audit", i: '◆' },
  { k: 'actions', l: "Plans d'action", i: '✦' },
  { sep: 'Risques' },
  { k: 'matrix', l: 'Risk Matrix', i: '▦' },
  { k: 'risks', l: 'Environnement de risque', i: '△' },
  { sep: 'Administration' },
  { k: 'settings', l: 'Paramètres', i: '⚙' }
];
function renderNav() {
  $('nav').innerHTML = NAV.map(function (n) {
    if (n.sep) return '<div class="ns">' + n.sep + '</div>';
    var act = UI.view === n.k || (UI.view === 'audit' && n.k === 'dashboard');
    return '<button type="button" class="nav' + (act ? ' active' : '') + '" data-nav="' + n.k + '"><span class="ni">' + n.i + '</span>' + n.l + '</button>';
  }).join('');
  $('me').innerHTML = '<span class="av av-lg">' + esc(S.user.initials || initials(S.user.name)) + '</span><div><div class="un">' + esc(S.user.name) +
    '</div><div class="ur">' + esc(S.user.role) + (S.mode === 'demo' ? ' · mode démo' : '') + '</div></div>' +
    (S.mode === 'sp' ? '<button type="button" class="ic out" data-act="logout" title="Se déconnecter">↗</button>' : '');
}
function go(view, extra) {
  UI.view = view;
  if (extra) Object.assign(UI, extra);
  render();
  window.scrollTo(0, 0);
}
function render() {
  renderNav();
  var v = {
    dashboard: vDashboard, plan: vPlan, audit: vAudit, actions: vActions,
    matrix: vMatrix, risks: vRisks, settings: vSettings
  }[UI.view] || vDashboard;
  $('vc').innerHTML = v();
}

// ═══════════════════════════════════════════════════════════════════
//  1. TABLEAU DE BORD
// ═══════════════════════════════════════════════════════════════════
function years() {
  var ys = {}; S.plan.forEach(function (a) { ys[a.year] = 1; }); ys[new Date().getFullYear()] = 1;
  return Object.keys(ys).sort().reverse();
}
function filteredAudits() {
  return S.plan.filter(function (a) {
    if (UI.f.year && String(a.year) !== UI.f.year) return false;
    if (UI.f.auditor && (a.auditors || []).indexOf(UI.f.auditor) < 0) return false;
    return true;
  }).sort(function (a, b) { return a.type === 'Other' ? 1 : b.type === 'Other' ? -1 : a.title.localeCompare(b.title); });
}
function vDashboard() {
  var list = filteredAudits(), audits = list.filter(function (a) { return a.type !== 'Other'; });
  var cnt = { todo: 0, wip: 0, done: 0 };
  audits.forEach(function (a) { cnt[auditStatus(a)]++; });
  var op = {}; audits.forEach(function (a) { if (a.opinion) op[a.opinion] = (op[a.opinion] || 0) + 1; });
  var openAct = S.actions.filter(function (x) { return x.status === 'open' && list.some(function (a) { return a.id === x.auditId; }); }).length;

  var h = '<div class="ph"><div><h1>Tableau de bord</h1><p class="sub">Statut et résultats des missions</p></div>' +
    '<div class="flt"><label>Année <select data-f="year"><option value="">Toutes</option>' +
    years().map(function (y) { return '<option' + (UI.f.year === y ? ' selected' : '') + '>' + y + '</option>'; }).join('') + '</select></label>' +
    '<label>Auditeur <select data-f="auditor"><option value="">Tous</option>' +
    S.users.filter(function (u) { return u.role !== 'viewer'; }).map(function (u) { return '<option value="' + esc(u.id) + '"' + (UI.f.auditor === u.id ? ' selected' : '') + '>' + esc(u.name) + '</option>'; }).join('') +
    '</select></label></div></div>';

  h += '<div class="kpis">' +
    kpi(audits.length, 'Audits') + kpi(cnt.todo, 'Non démarrés', 'todo') + kpi(cnt.wip, 'En cours', 'wip') + kpi(cnt.done, 'Faits', 'done') + kpi(openAct, 'Actions ouvertes', 'red') +
    '</div>';
  h += '<div class="opbar">' + AF2.OPINIONS.map(function (o) { return '<div class="opc ' + o.c + '"><b>' + (op[o.k] || 0) + '</b><span>' + o.l + '</span></div>'; }).join('') + '</div>';

  h += '<div class="card"><table class="tb"><thead><tr><th>Mission</th><th>Type</th><th>Auditeurs</th><th>Avancement</th><th>Statut</th><th>Opinion</th><th class="r">Actions ouvertes</th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td colspan="7" class="empty">Aucune mission pour ces filtres.</td></tr>';
  list.forEach(function (a) {
    var st = auditStatus(a), d = S.auditData[a.id];
    var prog = a.type === 'Other' ? '<span class="muted">Hors workflow</span>' :
      '<div class="prog">' + AF2.STEPS.map(function (s, i) { var k = d ? d.steps[i].status : 'todo'; return '<span class="pg pg-' + k + '" title="' + s + ' : ' + statusLabel(k) + '"></span>'; }).join('') + '</div>';
    var oa = S.actions.filter(function (x) { return x.auditId === a.id && x.status === 'open'; }).length;
    var click = a.type === 'Other' ? '' : ' class="clk" data-open="' + a.id + '"';
    h += '<tr' + click + '><td><b>' + esc(a.title) + '</b><div class="muted sm">' + esc(a.type === 'Process' ? (a.processIds || []).map(procName).join(', ') : a.type === 'BU' ? a.bu : a.category) + '</div></td>' +
      '<td><span class="ty ty-' + a.type + '">' + a.type + '</span></td><td>' + avatars(a.auditors) + '</td><td>' + prog + '</td><td>' + bStatus(st) + '</td><td>' +
      (a.type === 'Other' ? '' : bOpinion(a.opinion)) + '</td><td class="r">' + (oa ? '<span class="cnt-red">' + oa + '</span>' : '<span class="muted">0</span>') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function kpi(v, l, c) { return '<div class="kpi' + (c ? ' k-' + c : '') + '"><b>' + v + '</b><span>' + l + '</span></div>'; }

// ═══════════════════════════════════════════════════════════════════
//  2. PLAN D'AUDIT
// ═══════════════════════════════════════════════════════════════════
function vPlan() {
  var list = S.plan.slice().sort(function (a, b) { return b.year - a.year || a.title.localeCompare(b.title); });
  var h = '<div class="ph"><div><h1>Plan d\'audit</h1><p class="sub">Missions par process (alimentent la Risk Matrix) ou par BU</p></div>' +
    (canEdit() ? '<button type="button" class="bp" data-act="plan-new">+ Mission</button>' : '') + '</div>';
  h += '<div class="card"><table class="tb"><thead><tr><th>Année</th><th>Mission</th><th>Type</th><th>Périmètre</th><th>Auditeurs</th><th>Statut</th><th></th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td colspan="7" class="empty">Aucune mission. Créez la première mission ou lancez la reprise V1 dans Paramètres.</td></tr>';
  list.forEach(function (a) {
    h += '<tr><td>' + a.year + '</td><td><b>' + esc(a.title) + '</b></td><td><span class="ty ty-' + a.type + '">' + a.type + '</span></td><td>' +
      esc(a.type === 'Process' ? (a.processIds || []).map(procName).join(', ') : a.type === 'BU' ? a.bu : a.category) + '</td><td>' + avatars(a.auditors) + '</td><td>' + bStatus(auditStatus(a)) + '</td>' +
      '<td class="r nowrap">' + (a.type !== 'Other' ? '<button type="button" class="bs sm" data-open="' + a.id + '">Ouvrir</button> ' : '') +
      (canEdit() ? '<button type="button" class="bs sm" data-act="plan-edit" data-id="' + a.id + '">Modifier</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function planForm(a) {
  var isNew = !a;
  a = a || { id: uid('ap'), type: 'Process', title: '', year: new Date().getFullYear(), auditors: [], processIds: [], bu: '', category: '', opinion: '', manualStatus: 'todo' };
  var procs = S.processes.filter(function (p) { return !p.archived; });
  var body = '<form id="fm" class="fm">' +
    '<label>Type<select name="type">' + AF2.TYPES.map(function (t) { return '<option' + (a.type === t ? ' selected' : '') + '>' + t + '</option>'; }).join('') + '</select></label>' +
    '<label>Année<input name="year" type="number" min="2020" max="2040" value="' + a.year + '" required></label>' +
    '<label class="full">Intitulé<input name="title" value="' + esc(a.title) + '" required></label>' +
    '<fieldset class="full" data-show="Process"><legend>Process audités</legend><div class="chk">' +
    (procs.length ? procs.map(function (p) { return '<label><input type="checkbox" name="proc" value="' + p.id + '"' + (a.processIds.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + esc(p.name) + '</label>'; }).join('') : '<span class="muted">Créez d\'abord les process dans Environnement de risque.</span>') +
    '</div></fieldset>' +
    '<label class="full" data-show="BU">BU / Entité<input name="bu" value="' + esc(a.bu) + '" placeholder="ex. SBS – India"></label>' +
    '<label data-show="Other">Catégorie<input name="category" value="' + esc(a.category) + '" placeholder="ex. Comité d\'audit"></label>' +
    '<label data-show="Other">Statut<select name="manualStatus">' + AF2.STEP_STATUS.map(function (s) { return '<option value="' + s.k + '"' + (a.manualStatus === s.k ? ' selected' : '') + '>' + s.l + '</option>'; }).join('') + '</select></label>' +
    '<fieldset class="full"><legend>Auditeurs</legend><div class="chk">' +
    S.users.filter(function (u) { return u.role !== 'viewer'; }).map(function (u) { return '<label><input type="checkbox" name="aud" value="' + esc(u.id) + '"' + (a.auditors.indexOf(u.id) >= 0 ? ' checked' : '') + '>' + esc(u.name) + '</label>'; }).join('') +
    '</div></fieldset></form>';
  modal(isNew ? 'Nouvelle mission' : 'Modifier la mission', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    a.type = fd.get('type'); a.year = parseInt(fd.get('year')); a.title = fd.get('title').trim();
    a.processIds = a.type === 'Process' ? fd.getAll('proc') : [];
    a.bu = a.type === 'BU' ? fd.get('bu').trim() : '';
    a.category = a.type === 'Other' ? fd.get('category').trim() : '';
    a.manualStatus = a.type === 'Other' ? fd.get('manualStatus') : '';
    a.auditors = fd.getAll('aud');
    await Store.save('plan', a); toast('Mission enregistrée'); render();
  }, isNew ? null : async function () {
    var n = S.actions.filter(function (x) { return x.auditId === a.id; }).length;
    if (!confirm('Supprimer « ' + a.title + ' » ?' + (n ? '\n' + n + ' action(s) rattachée(s) deviendront legacy.' : ''))) return false;
    for (var i = 0; i < S.actions.length; i++) if (S.actions[i].auditId === a.id) { var x = clone(S.actions[i]); x.auditId = ''; await Store.save('actions', x); }
    await Store.remove('plan', a.id); toast('Mission supprimée'); render();
  });
  var sync = function () { var t = $('fm').type.value; document.querySelectorAll('#fm [data-show]').forEach(function (el) { el.style.display = el.dataset.show === t ? '' : 'none'; }); };
  $('fm').type.addEventListener('change', sync); sync();
}

// ═══════════════════════════════════════════════════════════════════
//  3. WORKFLOW D'AUDIT (6 étapes)
// ═══════════════════════════════════════════════════════════════════
function vAudit() {
  var a = auditById(UI.auditId);
  if (!a) return '<p>Mission introuvable.</p>';
  var d = Store.getAudit(a.id), s = UI.step, st = d.steps[s];
  var h = '<div class="ph"><div><button type="button" class="lnk" data-nav="dashboard">← Tableau de bord</button><h1>' + esc(a.title) + '</h1>' +
    '<p class="sub"><span class="ty ty-' + a.type + '">' + a.type + '</span> ' + esc(a.type === 'Process' ? (a.processIds || []).map(procName).join(', ') : a.bu) + ' · ' + a.year + ' · ' + avatars(a.auditors) + '</p></div>' +
    '<div class="hd-r">' + bStatus(auditStatus(a)) + ' ' + bOpinion(a.opinion) + '</div></div>';

  h += '<div class="stepper">' + AF2.STEPS.map(function (n, i) {
    var k = d.steps[i].status;
    return '<button type="button" class="stp stp-' + k + (i === s ? ' cur' : '') + '" data-step="' + i + '"><span class="sn">' + (k === 'done' ? '✓' : i + 1) + '</span><span class="sl">' + n + '</span>' +
      (d.steps[i].review.validated ? '<span class="rv" title="Revue validée">●</span>' : '') + '</button>';
  }).join('') + '</div>';

  h += '<div class="card"><div class="sh"><h2>' + (s + 1) + '. ' + AF2.STEPS[s] + '</h2><label class="inl">Statut de l\'étape <select data-stepstatus ' + (canEdit() ? '' : 'disabled') + '>' +
    AF2.STEP_STATUS.map(function (x) { return '<option value="' + x.k + '"' + (st.status === x.k ? ' selected' : '') + '>' + x.l + '</option>'; }).join('') + '</select></label></div>';
  if (s === 2) h += wpTable(a, d);
  if (s === 3) h += testTable(a, d);
  if (s === 4) h += '<div class="blk"><h3>Opinion sur le process</h3><div class="opsel">' + AF2.OPINIONS.map(function (o) {
    return '<button type="button" class="op ' + o.c + (a.opinion === o.k ? ' sel' : '') + '" data-opinion="' + o.k + '"' + (canEdit() ? '' : ' disabled') + '>' + o.l + '</button>';
  }).join('') + '</div><p class="muted sm">L\'opinion est remontée dans le tableau de bord.</p></div>';
  if (s === 5) h += actTable(a, d);
  h += docsBlock(st) + reviewBlock(st) + '</div>';
  return h;
}

// Étape 3 — Work Program : Contrôle # / Description / Owner / Test # / Description du test
function wpTable(a, d) {
  var ed = canEdit();
  var h = '<div class="blk"><h3>Work Program</h3><table class="tb wp"><thead><tr><th style="width:9%">Contrôle #</th><th style="width:30%">Description du contrôle</th><th style="width:14%">Owner</th><th style="width:7%">Test #</th><th>Description du test</th><th style="width:5%"></th></tr></thead><tbody>';
  if (!d.controls.length) h += '<tr><td colspan="6" class="empty">Aucun contrôle.</td></tr>';
  d.controls.forEach(function (c, ci) {
    var n = Math.max(c.tests.length, 1);
    for (var ti = 0; ti < n; ti++) {
      var t = c.tests[ti];
      h += '<tr' + (ti === 0 ? ' class="cfirst"' : '') + '>';
      if (ti === 0) {
        h += '<td rowspan="' + n + '">' + inp('c', ci, null, 'code', c.code, ed) + '</td><td rowspan="' + n + '">' + inp('c', ci, null, 'desc', c.desc, ed, true) + '</td><td rowspan="' + n + '">' + inp('c', ci, null, 'owner', c.owner, ed) + '</td>';
      }
      if (t) h += '<td>' + inp('t', ci, ti, 'code', t.code, ed) + '</td><td>' + inp('t', ci, ti, 'desc', t.desc, ed, true) + '</td>';
      else h += '<td colspan="2" class="muted sm">Aucun test</td>';
      h += '<td class="nowrap">' + (ed ? (t ? '<button type="button" class="ic" title="Supprimer le test" data-act="t-del" data-c="' + ci + '" data-t="' + ti + '">−</button>' : '') +
        (ti === n - 1 ? '<button type="button" class="ic" title="Ajouter un test" data-act="t-add" data-c="' + ci + '">+T</button><button type="button" class="ic dg" title="Supprimer le contrôle" data-act="c-del" data-c="' + ci + '">✕</button>' : '') : '') + '</td></tr>';
    }
  });
  h += '</tbody></table>' + (ed ? '<button type="button" class="bs" data-act="c-add">+ Contrôle</button>' : '') + '</div>';
  return h;
}
function inp(kind, ci, ti, field, val, ed, area) {
  var attrs = ' data-e="' + kind + '" data-c="' + ci + '"' + (ti !== null ? ' data-t="' + ti + '"' : '') + ' data-k="' + field + '"' + (ed ? '' : ' readonly');
  return area ? '<textarea rows="2"' + attrs + '>' + esc(val) + '</textarea>' : '<input' + attrs + ' value="' + esc(val) + '">';
}

// Étape 4 — Tests : Test # / Résultat Pass-Fail
function testTable(a, d) {
  var rows = [];
  d.controls.forEach(function (c, ci) { c.tests.forEach(function (t, ti) { rows.push({ c: c, t: t, ci: ci, ti: ti }); }); });
  var pass = rows.filter(function (r) { return r.t.result === 'Pass'; }).length, fail = rows.filter(function (r) { return r.t.result === 'Fail'; }).length;
  var h = '<div class="blk"><h3>Résultats des tests <span class="muted sm">' + pass + ' Pass · ' + fail + ' Fail · ' + (rows.length - pass - fail) + ' à tester</span></h3>';
  if (!rows.length) return h + '<p class="empty">Définissez d\'abord les contrôles et tests à l\'étape Work Program.</p></div>';
  h += '<table class="tb"><thead><tr><th style="width:12%">Test #</th><th>Contrôle</th><th>Test</th><th style="width:22%">Résultat</th></tr></thead><tbody>';
  rows.forEach(function (r) {
    h += '<tr><td><b>' + esc(r.t.code) + '</b></td><td><span class="muted">' + esc(r.c.code) + '</span> ' + esc(r.c.desc) + '</td><td class="sm">' + esc(r.t.desc) + '</td><td><div class="pf">' +
      ['Pass', 'Fail'].map(function (v) { return '<button type="button" class="pf-' + v + (r.t.result === v ? ' sel' : '') + '" data-result="' + v + '" data-c="' + r.ci + '" data-t="' + r.ti + '"' + (canEdit() ? '' : ' disabled') + '>' + v + '</button>'; }).join('') +
      '</div></td></tr>';
  });
  return h + '</tbody></table></div>';
}

// Étape 6 — Plans d'action : Contrôle / Action
function actTable(a, d) {
  var acts = S.actions.filter(function (x) { return x.auditId === a.id; });
  var failNo = d.controls.filter(function (c) { return controlState(c).failNoAction; });
  var h = '<div class="blk"><h3>Plans d\'action</h3>';
  if (failNo.length) h += '<div class="alert">⚠ ' + failNo.length + ' contrôle(s) en échec sans action : ' + failNo.map(function (c) { return '<b>' + esc(c.code) + '</b>'; }).join(', ') + '</div>';
  h += '<table class="tb"><thead><tr><th style="width:26%">Contrôle</th><th>Action</th><th style="width:14%">Owner</th><th style="width:10%">Échéance</th><th style="width:10%">Statut</th><th style="width:5%"></th></tr></thead><tbody>';
  if (!acts.length) h += '<tr><td colspan="6" class="empty">Aucune action.</td></tr>';
  acts.forEach(function (x) {
    var cs = (x.controlIds || []).map(function (id) { var c = d.controls.find(function (k) { return k.id === id; }); return c ? '<b>' + esc(c.code) + '</b> ' + esc(c.desc) : ''; }).filter(Boolean).join('<br>');
    h += '<tr><td class="sm">' + (cs || '<span class="muted">Non rattachée</span>') + '</td><td>' + esc(x.title) + '</td><td>' + esc(x.owner) + '</td><td>' + esc(x.due) + '</td><td>' + bAct(x) + '</td>' +
      '<td>' + (canEdit() ? '<button type="button" class="ic" data-act="ac-edit" data-id="' + x.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table>' + (canEdit() ? '<button type="button" class="bs" data-act="ac-new" data-audit="' + a.id + '">+ Action</button>' : '') + '</div>';
}
function bAct(x) { return x.status === 'open' ? '<span class="st st-open">Ouverte</span>' : '<span class="st st-closed">Clôturée</span>'; }

// Documents + revue (communs aux 6 étapes)
function docsBlock(st) {
  var h = '<div class="blk"><h3>Documents</h3><ul class="docs">';
  if (!st.docs.length) h += '<li class="muted">Aucun document.</li>';
  st.docs.forEach(function (doc, i) {
    h += '<li>' + (doc.url ? '<a href="' + esc(doc.url) + '" target="_blank" rel="noopener">📄 ' + esc(doc.name) + '</a>' : '📄 ' + esc(doc.name)) +
      ' <span class="muted sm">' + esc(doc.by) + (doc.date ? ' · ' + esc(doc.date) : '') + '</span>' +
      (canEdit() ? ' <button type="button" class="ic dg" data-act="doc-del" data-i="' + i + '">✕</button>' : '') + '</li>';
  });
  h += '</ul>';
  if (canEdit()) h += '<div class="row"><label class="bs file">⤒ Déposer des fichiers<input type="file" multiple data-upload hidden></label> <button type="button" class="bs" data-act="doc-link">🔗 Ajouter un lien</button>' +
    (S.mode === 'sp' ? ' <span class="muted sm">Stockage SharePoint : AuditFlow/Audits/{année}/{mission}/{étape}</span>' : '') + '</div>';
  return h + '</div>';
}
function reviewBlock(st) {
  var r = st.review;
  var h = '<div class="blk rev"><h3>Revue</h3><textarea id="rv-c" rows="3" placeholder="Commentaires de revue…"' + (canEdit() ? '' : ' readonly') + '>' + esc(r.comment) + '</textarea><div class="row">';
  if (r.validated) h += '<span class="ok">✓ Revue validée par ' + esc(r.by) + ' le ' + esc(r.date) + '</span>';
  if (canEdit()) h += ' <button type="button" class="bs" data-act="rv-save">Enregistrer le commentaire</button>';
  if (isAdmin()) h += r.validated ? ' <button type="button" class="bs" data-act="rv-undo">Annuler la validation</button>' : ' <button type="button" class="bp" data-act="rv-ok">Valider la revue</button>';
  return h + '</div></div>';
}

// ═══════════════════════════════════════════════════════════════════
//  4. PLANS D'ACTION (audits + legacy)
// ═══════════════════════════════════════════════════════════════════
function vActions() {
  var f = UI.af, q = f.q.toLowerCase();
  var list = S.actions.filter(function (x) {
    if (f.status && x.status !== f.status) return false;
    if (f.source === 'legacy' && x.auditId) return false;
    if (f.source === 'audit' && !x.auditId) return false;
    if (f.audit && x.auditId !== f.audit) return false;
    if (q && (x.title + ' ' + x.owner).toLowerCase().indexOf(q) < 0) return false;
    return true;
  });
  var nOpen = S.actions.filter(function (x) { return x.status === 'open'; }).length;
  var h = '<div class="ph"><div><h1>Plans d\'action</h1><p class="sub">' + nOpen + ' ouverte(s) sur ' + S.actions.length + ' · une action rattachée à un contrôle le fait passer au rouge tant qu\'elle est ouverte</p></div>' +
    (canEdit() ? '<button type="button" class="bp" data-act="ac-new">+ Action</button>' : '') + '</div>';
  h += '<div class="flt card"><label>Statut <select data-af="status"><option value="">Tous</option><option value="open"' + (f.status === 'open' ? ' selected' : '') + '>Ouvertes</option><option value="closed"' + (f.status === 'closed' ? ' selected' : '') + '>Clôturées</option></select></label>' +
    '<label>Origine <select data-af="source"><option value="">Toutes</option><option value="audit"' + (f.source === 'audit' ? ' selected' : '') + '>Audits</option><option value="legacy"' + (f.source === 'legacy' ? ' selected' : '') + '>Legacy</option></select></label>' +
    '<label>Audit <select data-af="audit"><option value="">Tous</option>' + S.plan.filter(function (a) { return a.type !== 'Other'; }).map(function (a) { return '<option value="' + a.id + '"' + (f.audit === a.id ? ' selected' : '') + '>' + esc(a.title) + '</option>'; }).join('') + '</select></label>' +
    '<label>Recherche <input data-af="q" value="' + esc(f.q) + '" placeholder="Action, owner…"></label></div>';
  h += '<div class="card"><table class="tb"><thead><tr><th>Action</th><th>Audit</th><th>Contrôle</th><th>Owner</th><th>Échéance</th><th>Statut</th><th></th></tr></thead><tbody>';
  if (!list.length) h += '<tr><td colspan="7" class="empty">Aucune action.</td></tr>';
  list.forEach(function (x) {
    var a = auditById(x.auditId);
    var cs = (x.controlIds || []).map(function (id) { var fc = findControl(id); return fc ? esc(fc.control.code) : ''; }).filter(Boolean).join(', ');
    h += '<tr><td>' + esc(x.title) + (x.comment ? '<div class="muted sm">' + esc(x.comment) + '</div>' : '') + '</td><td>' + (a ? esc(a.title) : '<span class="ty ty-legacy">Legacy</span>') + '</td><td>' + (cs || '<span class="muted">—</span>') + '</td><td>' + esc(x.owner) + '</td><td class="nowrap">' + esc(x.due) + '</td><td>' + bAct(x) + '</td>' +
      '<td class="nowrap">' + (canEdit() ? '<button type="button" class="bs sm" data-act="ac-toggle" data-id="' + x.id + '">' + (x.status === 'open' ? 'Clôturer' : 'Rouvrir') + '</button> <button type="button" class="ic" data-act="ac-edit" data-id="' + x.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function actionForm(x, presetAudit) {
  var isNew = !x;
  x = x || { id: uid('ac'), title: '', owner: '', due: '', status: 'open', auditId: presetAudit || '', controlIds: [], comment: '', closedAt: '' };
  var body = '<form id="fm" class="fm"><label class="full">Action<textarea name="title" rows="2" required>' + esc(x.title) + '</textarea></label>' +
    '<label>Owner<input name="owner" value="' + esc(x.owner) + '"></label><label>Échéance<input name="due" value="' + esc(x.due) + '" placeholder="2027-03-31 ou 2027-Q1"></label>' +
    '<label>Audit<select name="auditId"><option value="">— Legacy (sans audit) —</option>' + S.plan.filter(function (a) { return a.type !== 'Other'; }).map(function (a) { return '<option value="' + a.id + '"' + (x.auditId === a.id ? ' selected' : '') + '>' + esc(a.title) + '</option>'; }).join('') + '</select></label>' +
    '<label>Statut<select name="status"><option value="open"' + (x.status === 'open' ? ' selected' : '') + '>Ouverte</option><option value="closed"' + (x.status === 'closed' ? ' selected' : '') + '>Clôturée</option></select></label>' +
    '<fieldset class="full"><legend>Contrôle(s) rattaché(s) <span class="muted sm">— facultatif</span></legend><div class="chk" id="fm-ctrls"></div></fieldset>' +
    '<label class="full">Commentaire<textarea name="comment" rows="2">' + esc(x.comment) + '</textarea></label></form>';
  modal(isNew ? 'Nouvelle action' : 'Modifier l\'action', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    var wasOpen = x.status === 'open';
    x.title = fd.get('title').trim(); x.owner = fd.get('owner').trim(); x.due = fd.get('due').trim();
    x.auditId = fd.get('auditId'); x.status = fd.get('status'); x.controlIds = fd.getAll('ctrl'); x.comment = fd.get('comment').trim();
    if (wasOpen && x.status === 'closed') x.closedAt = today();
    if (x.status === 'open') x.closedAt = '';
    await Store.save('actions', x); toast('Action enregistrée'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer cette action ?')) return false;
    await Store.remove('actions', x.id); toast('Action supprimée'); render();
  });
  var fill = function () {
    var aid = $('fm').auditId.value;
    var src = aid ? (Store.getAudit(aid).controls.map(function (c) { return { audit: auditById(aid), control: c }; })) : allControls();
    $('fm-ctrls').innerHTML = src.length ? src.map(function (r) {
      return '<label><input type="checkbox" name="ctrl" value="' + r.control.id + '"' + (x.controlIds.indexOf(r.control.id) >= 0 ? ' checked' : '') + '><b>' + esc(r.control.code) + '</b>&nbsp;' + esc(r.control.desc) + (aid ? '' : ' <span class="muted sm">(' + esc(r.audit.title) + ')</span>') + '</label>';
    }).join('') : '<span class="muted">Aucun contrôle disponible.</span>';
  };
  $('fm').auditId.addEventListener('change', fill); fill();
}

// ═══════════════════════════════════════════════════════════════════
//  5. RISK MATRIX — Brut → contrôles → Net (14 risques URD)
// ═══════════════════════════════════════════════════════════════════
function vMatrix() {
  var risks = S.risks.slice().sort(function (a, b) { return (a.ref || 'zz').localeCompare(b.ref || 'zz') || a.title.localeCompare(b.title); });
  var covered = 0, red = 0, green = 0, grey = 0;
  var rows = risks.map(function (r) {
    var cs = controlsForRisk(r, UI.rm.latest);
    if (cs.length) covered++;
    cs.forEach(function (x) { if (x.st.state === 'red') red++; else if (x.st.state === 'green') green++; else grey++; });
    return { r: r, cs: cs };
  });
  var h = '<div class="ph"><div><h1>Risk Matrix</h1><p class="sub">Risques URD : du brut au net, justifié par les contrôles testés en audit de process</p></div>' +
    '<div class="flt"><label class="inl"><input type="checkbox" data-rm="latest"' + (UI.rm.latest ? ' checked' : '') + '> Dernier audit par process uniquement</label> <button type="button" class="bs" data-act="rm-export">⤓ Export Excel</button></div></div>';
  h += '<div class="kpis">' + kpi(risks.length, 'Risques') + kpi(covered + '/' + risks.length, 'Couverts par l\'audit') + kpi(green, 'Contrôles maîtrisés', 'done') + kpi(red, 'Avec action ouverte', 'red') + kpi(grey, 'Non testés', 'todo') + '</div>';
  h += '<div class="legend">' + dot('green') + ' Testé, aucune action ouverte ' + dot('red') + ' Action(s) ouverte(s) ' + dot('grey') + ' Non testé · ⚠ échec sans action</div>';
  h += '<div class="card"><table class="tb rm"><thead><tr><th style="width:5%">Réf.</th><th>Risque URD</th><th style="width:11%">Brut</th><th style="width:34%">Contrôles clés</th><th style="width:9%" class="r">Actions ouvertes</th><th style="width:11%">Net (URD)</th></tr></thead><tbody>';
  if (!rows.length) h += '<tr><td colspan="6" class="empty">Aucun risque. Saisissez les 14 risques dans Environnement de risque.</td></tr>';
  rows.forEach(function (row) {
    var r = row.r, cs = row.cs, open = UI.rm.open[r.id];
    var nOpen = cs.reduce(function (s, x) { return s + x.st.open; }, 0);
    var chips = cs.length ? cs.map(function (x) {
      return '<span class="chip chip-' + x.st.state + '" title="' + esc(x.control.desc + ' — ' + x.audit.title) + '">' + esc(x.control.code) + (x.st.failNoAction ? ' ⚠' : '') + '</span>';
    }).join('') : '<span class="nc">Non couvert par l\'audit</span>';
    h += '<tr class="clk" data-rmtoggle="' + r.id + '"><td><b>' + esc(r.ref) + '</b></td><td><b>' + esc(r.title) + '</b><div class="muted sm">' + esc(r.owner) + (r.processIds.length ? ' · ' + r.processIds.map(procName).map(esc).join(', ') : '') + '</div></td>' +
      '<td>' + bRisk(r.gross) + '</td><td><div class="chips">' + chips + '</div></td><td class="r">' + (nOpen ? '<span class="cnt-red">' + nOpen + '</span>' : '<span class="muted">0</span>') + '</td><td>' + bRisk(r.net) + '</td></tr>';
    if (open) {
      h += '<tr class="det"><td></td><td colspan="5">' + (r.comment ? '<p class="sm"><b>Justification :</b> ' + esc(r.comment) + '</p>' : '');
      if (cs.length) {
        h += '<table class="tb in"><thead><tr><th></th><th>Contrôle</th><th>Owner</th><th>Audit</th><th>Tests</th><th>Actions</th></tr></thead><tbody>';
        cs.forEach(function (x) {
          var t = x.control.tests, p = t.filter(function (k) { return k.result === 'Pass'; }).length, fl = t.filter(function (k) { return k.result === 'Fail'; }).length;
          h += '<tr><td>' + dot(x.st.state) + '</td><td><b>' + esc(x.control.code) + '</b> ' + esc(x.control.desc) + '</td><td>' + esc(x.control.owner) + '</td><td class="nowrap"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button></td>' +
            '<td class="nowrap">' + p + ' Pass · ' + fl + ' Fail</td><td class="nowrap">' + x.st.open + ' ouverte(s) / ' + x.st.total + (x.st.failNoAction ? ' <span class="warn">⚠ sans action</span>' : '') + '</td></tr>';
        });
        h += '</tbody></table>';
      } else h += '<p class="muted sm">Aucun audit de process rattaché. À considérer pour le plan d\'audit.</p>';
      h += '</td></tr>';
    }
  });
  return h + '</tbody></table></div>';
}
function exportMatrix() {
  if (typeof XLSX === 'undefined') { toast('Bibliothèque Excel non chargée'); return; }
  var rows = [['Réf.', 'Risque URD', 'Owner', 'Brut P', 'Brut I', 'Brut score', 'Contrôle', 'Description', 'Owner contrôle', 'Audit', 'Année', 'Tests Pass', 'Tests Fail', 'Actions ouvertes', 'Actions total', 'Statut contrôle', 'Net P', 'Net I', 'Net score', 'Justification']];
  var lab = { red: 'Action ouverte', green: 'Maîtrisé', grey: 'Non testé' };
  S.risks.forEach(function (r) {
    var base = [r.ref, r.title, r.owner, r.gross.p || '', r.gross.i || '', riskScore(r.gross) || ''];
    var net = [r.net.p || '', r.net.i || '', riskScore(r.net) || '', r.comment || ''];
    var cs = controlsForRisk(r, UI.rm.latest);
    if (!cs.length) rows.push(base.concat(['Non couvert par l\'audit', '', '', '', '', '', '', '', '', '']).concat(net));
    cs.forEach(function (x) {
      var t = x.control.tests;
      rows.push(base.concat([x.control.code, x.control.desc, x.control.owner, x.audit.title, x.audit.year,
        t.filter(function (k) { return k.result === 'Pass'; }).length, t.filter(function (k) { return k.result === 'Fail'; }).length,
        x.st.open, x.st.total, lab[x.st.state] + (x.st.failNoAction ? ' (échec sans action)' : '')]).concat(net));
    });
  });
  var ws = XLSX.utils.aoa_to_sheet(rows), wb = XLSX.utils.book_new();
  ws['!cols'] = rows[0].map(function (h, i) { return { wch: [1, 7, 19].indexOf(i) >= 0 ? 45 : 14 }; });
  XLSX.utils.book_append_sheet(wb, ws, 'Risk Matrix');
  XLSX.writeFile(wb, 'Risk_Matrix_' + today() + '.xlsx');
}

// ═══════════════════════════════════════════════════════════════════
//  6. ENVIRONNEMENT DE RISQUE (risques URD + process)
// ═══════════════════════════════════════════════════════════════════
function vRisks() {
  var h = '<div class="ph"><div><h1>Environnement de risque</h1><p class="sub">Risques URD (brut et net saisis manuellement) et process rattachés</p></div>' +
    (canEdit() ? '<button type="button" class="bp" data-act="risk-new">+ Risque</button>' : '') + '</div>';
  h += '<div class="card"><table class="tb"><thead><tr><th>Réf.</th><th>Risque</th><th>Owner</th><th>Brut</th><th>Net</th><th>Process rattachés</th><th></th></tr></thead><tbody>';
  if (!S.risks.length) h += '<tr><td colspan="7" class="empty">Aucun risque.</td></tr>';
  S.risks.slice().sort(function (a, b) { return (a.ref || 'zz').localeCompare(b.ref || 'zz'); }).forEach(function (r) {
    h += '<tr><td><b>' + esc(r.ref) + '</b></td><td><b>' + esc(r.title) + '</b>' + (r.description ? '<div class="muted sm">' + esc(r.description) + '</div>' : '') + '</td><td>' + esc(r.owner) + '</td><td>' + bRisk(r.gross) + '</td><td>' + bRisk(r.net) + '</td>' +
      '<td class="sm">' + (r.processIds.length ? r.processIds.map(procName).map(esc).join(', ') : '<span class="muted">—</span>') + '</td><td>' + (canEdit() ? '<button type="button" class="ic" data-act="risk-edit" data-id="' + r.id + '">✎</button>' : '') + '</td></tr>';
  });
  h += '</tbody></table></div>';

  h += '<div class="ph sm2"><h2>Process</h2>' + (canEdit() ? '<button type="button" class="bs" data-act="proc-new">+ Process</button>' : '') + '</div><div class="card"><table class="tb"><thead><tr><th>Domaine</th><th>Process</th><th>Risques URD</th><th>Audits</th><th></th></tr></thead><tbody>';
  S.processes.filter(function (p) { return !p.archived; }).sort(function (a, b) { return (a.domain + a.name).localeCompare(b.domain + b.name); }).forEach(function (p) {
    var rs = S.risks.filter(function (r) { return r.processIds.indexOf(p.id) >= 0; }).map(function (r) { return r.ref || r.title; });
    var au = S.plan.filter(function (a) { return a.type === 'Process' && a.processIds.indexOf(p.id) >= 0; }).map(function (a) { return a.year; });
    h += '<tr><td>' + esc(p.domain) + '</td><td><b>' + esc(p.name) + '</b></td><td class="sm">' + (rs.length ? esc(rs.join(', ')) : '<span class="muted">—</span>') + '</td><td class="sm">' + (au.length ? au.sort().join(', ') : '<span class="muted">Jamais audité</span>') + '</td>' +
      '<td>' + (canEdit() ? '<button type="button" class="ic" data-act="proc-edit" data-id="' + p.id + '">✎</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function pi(name, val, arr) {
  return '<select name="' + name + '"><option value="0">—</option>' + arr.map(function (l, i) { return '<option value="' + (i + 1) + '"' + (val === i + 1 ? ' selected' : '') + '>' + (i + 1) + ' – ' + l + '</option>'; }).join('') + '</select>';
}
function riskForm(r) {
  var isNew = !r;
  r = r || { id: uid('rk'), ref: '', title: '', description: '', owner: '', gross: { p: 0, i: 0 }, net: { p: 0, i: 0 }, processIds: [], comment: '' };
  var body = '<form id="fm" class="fm"><label>Réf. URD<input name="ref" value="' + esc(r.ref) + '" placeholder="R01"></label><label>Owner<input name="owner" value="' + esc(r.owner) + '"></label>' +
    '<label class="full">Intitulé<input name="title" value="' + esc(r.title) + '" required></label><label class="full">Description<textarea name="description" rows="2">' + esc(r.description) + '</textarea></label>' +
    '<fieldset><legend>Risque brut</legend><label>Probabilité' + pi('gp', r.gross.p, AF2.PROB) + '</label><label>Impact' + pi('gi', r.gross.i, AF2.IMPACT) + '</label></fieldset>' +
    '<fieldset><legend>Risque net (URD)</legend><label>Probabilité' + pi('np', r.net.p, AF2.PROB) + '</label><label>Impact' + pi('ni', r.net.i, AF2.IMPACT) + '</label></fieldset>' +
    '<label class="full">Justification brut → net<textarea name="comment" rows="2" placeholder="Principaux éléments de maîtrise retenus">' + esc(r.comment) + '</textarea></label>' +
    '<fieldset class="full"><legend>Process rattachés</legend><div class="chk">' + S.processes.filter(function (p) { return !p.archived; }).map(function (p) {
      return '<label><input type="checkbox" name="proc" value="' + p.id + '"' + (r.processIds.indexOf(p.id) >= 0 ? ' checked' : '') + '>' + esc(p.name) + '</label>'; }).join('') + '</div></fieldset></form>';
  modal(isNew ? 'Nouveau risque' : 'Modifier le risque', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f);
    r.ref = fd.get('ref').trim(); r.owner = fd.get('owner').trim(); r.title = fd.get('title').trim(); r.description = fd.get('description').trim(); r.comment = fd.get('comment').trim();
    r.gross = { p: +fd.get('gp'), i: +fd.get('gi') }; r.net = { p: +fd.get('np'), i: +fd.get('ni') };
    r.processIds = fd.getAll('proc');
    await Store.save('risks', r); toast('Risque enregistré'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer le risque « ' + r.title + ' » ?')) return false;
    await Store.remove('risks', r.id); render();
  });
}
function procForm(p) {
  var isNew = !p;
  p = p || { id: uid('p'), domain: '', name: '', archived: false };
  modal(isNew ? 'Nouveau process' : 'Modifier le process', '<form id="fm" class="fm"><label>Domaine<input name="domain" value="' + esc(p.domain) + '"></label><label>Process<input name="name" value="' + esc(p.name) + '" required></label></form>', async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    p.domain = f.domain.value.trim(); p.name = f.name.value.trim();
    await Store.save('processes', p); render();
  }, isNew ? null : async function () {
    if (!confirm('Archiver ce process ?')) return false;
    p.archived = true; await Store.save('processes', p); render();
  }, 'Archiver');
}

// ═══════════════════════════════════════════════════════════════════
//  7. PARAMÈTRES — reprise V1
// ═══════════════════════════════════════════════════════════════════
function vSettings() {
  var h = '<div class="ph"><div><h1>Paramètres</h1><p class="sub">Mode : ' + (S.mode === 'sp' ? 'SharePoint (listes AF2_*)' : 'démonstration (données locales au navigateur)') + '</p></div></div>';
  h += '<div class="card"><h2>Utilisateurs</h2><p class="muted sm">Gérés dans la liste SharePoint AF_Users (inchangée).</p><table class="tb"><tbody>' +
    S.users.map(function (u) { return '<tr><td>' + esc(u.name) + '</td><td>' + esc(u.email) + '</td><td>' + esc(u.role) + '</td></tr>'; }).join('') + '</tbody></table></div>';
  h += '<div class="card"><h2>Reprise des données V1</h2><p class="sm">Lit les listes AF_* de la V1 <b>sans les modifier</b> et alimente les listes AF2_*. L\'opération peut être relancée : les éléments sont mis à jour, pas dupliqués.</p>';
  if (S.mode !== 'sp') h += '<p class="muted">Disponible uniquement en mode SharePoint.</p>';
  else if (!isAdmin()) h += '<p class="muted">Réservé aux administrateurs.</p>';
  else if (!UI.migPrep) h += '<button type="button" class="bp" data-act="mig-prep">1. Analyser la V1</button>';
  else {
    var p = UI.migPrep, nc = 0, nd = 0;
    Object.keys(p.auditData).forEach(function (k) { nc += p.auditData[k].controls.length; p.auditData[k].steps.forEach(function (s) { nd += s.docs.length; }); });
    h += '<table class="tb"><tbody><tr><td>Process</td><td class="r"><b>' + p.processes.length + '</b></td></tr><tr><td>Risques Groupe (cotation V1 reprise en net)</td><td class="r"><b>' + p.risks.length + '</b></td></tr>' +
      '<tr><td>Missions</td><td class="r"><b>' + p.plan.length + '</b></td></tr><tr><td>Contrôles / tests</td><td class="r"><b>' + nc + '</b></td></tr><tr><td>Documents (liens SharePoint conservés)</td><td class="r"><b>' + nd + '</b></td></tr>' +
      '<tr><td>Actions (dont ' + p.actions.filter(function (a) { return !a.auditId; }).length + ' legacy)</td><td class="r"><b>' + p.actions.length + '</b></td></tr></tbody></table>' +
      p.warnings.map(function (w) { return '<div class="alert">' + esc(w) + '</div>'; }).join('') +
      '<div class="row"><button type="button" class="bp" data-act="mig-run">2. Importer dans la V2</button> <button type="button" class="bs" data-act="mig-cancel">Annuler</button> <span id="mig-prog" class="muted sm" aria-live="polite"></span></div>';
  }
  h += '</div>';
  if (S.mode === 'demo') h += '<div class="card"><h2>Démo</h2><button type="button" class="bs" data-act="demo-reset">Réinitialiser les données de démo</button></div>';
  return h;
}

// ═══════════════════════════════════════════════════════════════════
//  MODALE
// ═══════════════════════════════════════════════════════════════════
function modal(title, body, onOk, onDel, delLabel) {
  $('mtitle').textContent = title; $('mbody').innerHTML = body;
  var del = $('mdel'); del.style.display = onDel ? '' : 'none'; del.textContent = delLabel || 'Supprimer';
  $('modal').classList.add('open');
  var close = function () { $('modal').classList.remove('open'); };
  $('mok').onclick = function () { busy(async function () { if (await onOk() !== false) close(); }); };
  del.onclick = function () { busy(async function () { if (await onDel() !== false) close(); }); };
  $('mcancel').onclick = close; $('mx').onclick = close;
  var first = $('mbody').querySelector('input,select,textarea'); if (first) first.focus();
}

// ═══════════════════════════════════════════════════════════════════
//  ÉVÉNEMENTS (délégation)
// ═══════════════════════════════════════════════════════════════════
var _saveTimer = null;
function saveAuditSoon() { clearTimeout(_saveTimer); _saveTimer = setTimeout(function () { Store.saveAudit(UI.auditId); }, 700); }

document.addEventListener('click', function (e) {
  var t = e.target.closest('[data-nav],[data-open],[data-step],[data-act],[data-result],[data-opinion],[data-rmtoggle]');
  if (!t) return;
  if (t.dataset.nav) return go(t.dataset.nav);
  if (t.dataset.open) { e.stopPropagation(); return go('audit', { auditId: t.dataset.open, step: firstOpenStep(t.dataset.open) }); }
  if (t.dataset.step !== undefined) { UI.step = +t.dataset.step; return render(); }
  if (t.dataset.rmtoggle) { UI.rm.open[t.dataset.rmtoggle] = !UI.rm.open[t.dataset.rmtoggle]; return render(); }
  var a = auditById(UI.auditId), d = UI.auditId ? Store.getAudit(UI.auditId) : null;
  if (t.dataset.result) {
    var test = d.controls[+t.dataset.c].tests[+t.dataset.t];
    test.result = test.result === t.dataset.result ? '' : t.dataset.result;
    render(); return busy(function () { return Store.saveAudit(a.id); });
  }
  if (t.dataset.opinion) {
    a.opinion = a.opinion === t.dataset.opinion ? '' : t.dataset.opinion;
    render(); return busy(function () { return Store.save('plan', a); });
  }
  var act = t.dataset.act, id = t.dataset.id;
  var H = {
    'plan-new': function () { planForm(); },
    'plan-edit': function () { planForm(clone(auditById(id))); },
    'c-add': function () { d.controls.push({ id: uid('c'), code: 'C' + (d.controls.length + 1), desc: '', owner: '', tests: [{ id: uid('t'), code: 'T' + (countTests(d) + 1), desc: '', result: '' }] }); render(); saveAuditSoon(); },
    'c-del': function () { var c = d.controls[+t.dataset.c]; if (!confirm('Supprimer le contrôle ' + c.code + ' et ses tests ?')) return; d.controls.splice(+t.dataset.c, 1); render(); saveAuditSoon(); },
    't-add': function () { d.controls[+t.dataset.c].tests.push({ id: uid('t'), code: 'T' + (countTests(d) + 1), desc: '', result: '' }); render(); saveAuditSoon(); },
    't-del': function () { d.controls[+t.dataset.c].tests.splice(+t.dataset.t, 1); render(); saveAuditSoon(); },
    'ac-new': function () { actionForm(null, t.dataset.audit); },
    'ac-edit': function () { actionForm(clone(S.actions.find(function (x) { return x.id === id; }))); },
    'ac-toggle': function () { var x = clone(S.actions.find(function (k) { return k.id === id; })); x.status = x.status === 'open' ? 'closed' : 'open'; x.closedAt = x.status === 'closed' ? today() : ''; busy(async function () { await Store.save('actions', x); render(); }); },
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
    'mig-prep': function () { busy(async function () { UI.migPrep = await Migration.prepare(); render(); }); },
    'mig-cancel': function () { UI.migPrep = null; render(); },
    'mig-run': function () {
      if (!confirm('Importer les données V1 dans les listes AF2_* ?')) return;
      busy(async function () {
        await Migration.run(UI.migPrep, function (i, n) { var el = $('mig-prog'); if (el) el.textContent = i + ' / ' + n; });
        UI.migPrep = null; await Store._spLoad(); toast('Reprise terminée'); go('risks');
      });
    },
    'logout': function () { sessionStorage.removeItem('af_user'); location.href = '/.auth/logout?post_logout_redirect_uri=/'; },
    'demo-reset': function () { if (confirm('Réinitialiser ?')) { localStorage.removeItem('AF2_DEMO'); location.reload(); } }
  };
  if (H[act]) H[act]();
});

document.addEventListener('input', function (e) {
  var t = e.target;
  if (t.dataset.e) {
    var d = Store.getAudit(UI.auditId), c = d.controls[+t.dataset.c];
    var obj = t.dataset.e === 'c' ? c : c.tests[+t.dataset.t];
    obj[t.dataset.k] = t.value; saveAuditSoon();
  }
  if (t.dataset.af === 'q') { UI.af.q = t.value; clearTimeout(UI._q); UI._q = setTimeout(function () { render(); var el = document.querySelector('[data-af="q"]'); if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); } }, 300); }
});

document.addEventListener('change', function (e) {
  var t = e.target;
  if (t.dataset.f) { UI.f[t.dataset.f] = t.value; return render(); }
  if (t.dataset.af && t.dataset.af !== 'q') { UI.af[t.dataset.af] = t.value; return render(); }
  if (t.dataset.rm === 'latest') { UI.rm.latest = t.checked; return render(); }
  if (t.hasAttribute('data-stepstatus')) {
    Store.getAudit(UI.auditId).steps[UI.step].status = t.value;
    render(); return busy(function () { return Store.saveAudit(UI.auditId); });
  }
  if (t.hasAttribute('data-upload')) {
    var files = Array.prototype.slice.call(t.files), a = auditById(UI.auditId), d = Store.getAudit(a.id), step = UI.step;
    busy(async function () {
      for (var i = 0; i < files.length; i++) d.steps[step].docs.push(await Store.uploadDoc(a, step, files[i]));
      await Store.saveAudit(a.id); toast(files.length + ' document(s) ajouté(s)'); render();
    });
  }
});
document.addEventListener('keydown', function (e) { if (e.key === 'Escape') $('modal').classList.remove('open'); });

function countTests(d) { return d.controls.reduce(function (s, c) { return s + c.tests.length; }, 0); }
function firstOpenStep(id) { var d = Store.getAudit(id); var i = d.steps.findIndex(function (s) { return s.status !== 'done'; }); return i < 0 ? 5 : i; }

// ═══════════════════════════════════════════════════════════════════
//  DÉMARRAGE
// ═══════════════════════════════════════════════════════════════════
window.addEventListener('DOMContentLoaded', function () {
  Store.init().then(function () {
    $('loading').style.display = 'none'; $('app').style.display = '';
    render();
  }).catch(function (e) {
    console.error(e);
    var msg = /^ACCESS_DENIED/.test(e.message) ? 'Accès non autorisé pour ' + esc(e.message.split(':')[1]) + '. Demandez à un administrateur de vous ajouter dans AF_Users.' : 'Connexion impossible : ' + esc(e.message);
    $('loading').innerHTML = '<p>' + msg + '</p><p><a href="?demo=1">Ouvrir en mode démo</a> · <a href="/.auth/logout?post_logout_redirect_uri=/">Se déconnecter</a></p>';
  });
});
