// ═══ BU Controls : programme commun des audits de BU (référentiel BU × BU auditées) ═══
// Vision indépendante de la vision Groupe : les audits de type BU n'alimentent ni la matrice des risques
// ni « Process & contrôles » (groupControls ne retient que les audits Process).
// Un contrôle d'audit BU est rattaché au référentiel par son code (Control ID, ex. PR-02).
var BU_UI = { tab: 'matrix', years: [], latest: true, wip: false, final: false, dom: '', keyOnly: false, sel: null };
var BU_RANK = { red: 3, orange: 2, todo: 1, green: 0 };

function buYears() { var y = {}; S.plan.forEach(function (a) { if (a.type === 'BU') y[a.year] = 1; }); return Object.keys(y).sort(); }
function buState(st) { return BU_UI.final ? st.state : st.base; }
function buDomains() { var seen = [], l = []; (S.buRepo || []).forEach(function (r) { if (seen.indexOf(r.domain) < 0) { seen.push(r.domain); l.push(r.domain); } }); return l; }

// { bus:[nom], cell:{code:{bu:{state,items[]}}}, buYear:{}, orphans:n }
function buCompute() {
  var repo = {}; (S.buRepo || []).forEach(function (r) { repo[r.code] = r; });
  var items = [], orphans = 0;
  S.plan.forEach(function (a) {
    if (a.type !== 'BU') return;
    if (BU_UI.years.length && BU_UI.years.indexOf(String(a.year)) < 0) return;
    if (!BU_UI.wip && !auditClosed(a)) return;
    var d = S.auditData[a.id]; if (!d) return;
    var bu = (a.bu || a.title || '—').trim();
    d.controls.forEach(function (c) {
      if (!repo[c.code]) { orphans++; return; }
      items.push({ bu: bu, audit: a, control: c, st: controlState(a.id, c) });
    });
  });
  if (BU_UI.latest) {
    var best = {};
    items.forEach(function (x) { var k = x.bu + '|' + x.control.code, v = x.audit.year + (x.audit.period || ''); if (!best[k] || best[k] < v) best[k] = v; });
    items = items.filter(function (x) { return x.audit.year + (x.audit.period || '') === best[x.bu + '|' + x.control.code]; });
  }
  var out = { bus: [], cell: {}, buYear: {}, orphans: orphans };
  items.forEach(function (x) {
    var row = out.cell[x.control.code] = out.cell[x.control.code] || {}, c = row[x.bu] = row[x.bu] || { state: 'green', items: [] }, s = buState(x.st);
    c.items.push(x); if (BU_RANK[s] >= BU_RANK[c.state] && (s !== 'green' || c.items.length === 1)) c.state = s;
    if (out.bus.indexOf(x.bu) < 0) out.bus.push(x.bu);
    out.buYear[x.bu] = Math.max(out.buYear[x.bu] || 0, +x.audit.year);
  });
  out.bus.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}
var BU_CELL = { green: ['✓', 'Pass'], orange: ['✗', 'Fail'], red: ['⚠', 'Non en place'], todo: ['…', 'À tester'] };
function buPct(a, n) { return n ? Math.round(100 * a / n) + '%' : '—'; }
function buBad(s) { return s === 'red' || s === 'orange'; }

function vBU() {
  var ed = canEdit(), repo = S.buRepo || [];
  var h = pageHead('BU Controls', 'Programme commun des audits de BU : contrôles clés à couvrir et résultats par BU. Vision indépendante : n\'alimente pas la matrice des risques Groupe.',
    (ed ? '<label class="bs file">⤒ Importer le référentiel BU<input type="file" accept=".xlsx,.xls" data-buimport hidden></label>' : ''));
  h += '<div class="tabs"><button type="button" class="tab' + (BU_UI.tab === 'matrix' ? ' sel' : '') + '" data-act="bu-tab" data-k="matrix">Couverture par BU</button>' +
    '<button type="button" class="tab' + (BU_UI.tab === 'repo' ? ' sel' : '') + '" data-act="bu-tab" data-k="repo">Référentiel (' + repo.length + ')</button></div>';
  if (!repo.length) return h + '<div class="card"><p class="empty">Le référentiel BU est vide. Importez le fichier « Control Repository » (colonnes : Control ID, Domain, Process, Control Name, Control Objective, Classification Key / Non-key).</p></div>';
  return h + (BU_UI.tab === 'repo' ? vBURepo() : vBUMatrix());
}

function vBURepo() {
  var ed = canEdit(), nk = S.buRepo.filter(function (r) { return r.key; }).length;
  var h = '<div class="card"><div class="ch"><h2>Référentiel des contrôles BU</h2><span class="muted sm">' + S.buRepo.length + ' contrôles · ' + nk + ' clés · ' + (S.buRepo.length - nk) + ' non clés</span></div><div class="tbw"><table class="tb"><thead><tr><th style="width:8%">ID</th><th style="width:18%">Domaine</th><th style="width:18%">Process</th><th>Objectif de contrôle</th><th style="width:12%">Classification</th></tr></thead><tbody>';
  S.buRepo.forEach(function (r) {
    h += '<tr><td><span class="code">' + esc(r.code) + '</span></td><td class="sm">' + esc(r.domain) + '</td><td class="sm">' + esc(r.process) + '</td><td class="sm">' + esc(r.objective) + '</td><td>' +
      (ed ? '<select data-burk="' + esc(r.id) + '"><option value="1"' + (r.key ? ' selected' : '') + '>Clé</option><option value="0"' + (r.key ? '' : ' selected') + '>Non clé</option></select>' : (r.key ? '<span class="bu-key">Clé</span>' : 'Non clé')) + '</td></tr>';
  });
  return h + '</tbody></table></div></div>';
}

function vBUMatrix() {
  var D = buCompute(), years = buYears();
  var doms = buDomains();
  var h = '<div class="card flt bu-f"><div class="ms"><span class="flab-t">Années</span><div class="bu-yrs">' + (years.length ? years.map(function (y) {
      return '<label class="bchip"><input type="checkbox" data-bu="year" value="' + y + '"' + (BU_UI.years.indexOf(y) >= 0 ? ' checked' : '') + '> ' + y + '</label>'; }).join('') : '<span class="muted sm">aucun audit BU</span>') + '</div></div>' +
    '<div class="segs" role="group" aria-label="Niveau de maîtrise"><button type="button" class="seg' + (!BU_UI.final ? ' sel' : '') + '" data-act="bu-mode" data-k="initial">Maîtrise initiale</button><button type="button" class="seg' + (BU_UI.final ? ' sel' : '') + '" data-act="bu-mode" data-k="final">Maîtrise à date</button></div>' +
    '<label>Domaine<select data-bu="dom">' + opts(doms, BU_UI.dom, 'Tous') + '</select></label>' +
    '<label class="inl"><input type="checkbox" data-bu="key"' + (BU_UI.keyOnly ? ' checked' : '') + '> Contrôles clés uniquement</label>' +
    '<label class="inl"><input type="checkbox" data-bu="latest"' + (BU_UI.latest ? ' checked' : '') + '> Dernier audit par BU</label>' +
    '<label class="inl"><input type="checkbox" data-bu="wip"' + (BU_UI.wip ? ' checked' : '') + '> Inclure les audits en cours</label></div>';
  if (!D.bus.length) return h + '<div class="card"><p class="empty">Aucun audit BU pour ce filtre. Créez un audit de type « BU » dans le plan d\'audit, puis ajoutez ses contrôles depuis le programme commun (étape Interviews / Work Program). Les audits en cours ne sont affichés que si la case est cochée.</p></div>';
  var rows = S.buRepo.filter(function (r) { return (!BU_UI.dom || r.domain === BU_UI.dom) && (!BU_UI.keyOnly || r.key); });
  var keys = S.buRepo.filter(function (r) { return r.key && (!BU_UI.dom || r.domain === BU_UI.dom); });
  var per = {}; D.bus.forEach(function (b) { per[b] = { kc: 0, kb: 0, ac: 0, ab: 0, ac_n: 0 }; });
  var pats = [], body = '', lastDom = null;
  rows.forEach(function (r) {
    var row = D.cell[r.code] || {}, cov = 0, bad = 0, assessed = 0, names = [];
    if (r.domain !== lastDom) { body += '<tr class="dhr"><td colspan="' + (D.bus.length + 2) + '"><div class="dh">' + esc(r.domain) + '</div></td></tr>'; lastDom = r.domain; }
    body += '<tr><td><div class="bu-cn"><span class="code">' + esc(r.code) + '</span><div><span class="tt">' + esc(r.process) + '</span>' + (r.key ? ' <span class="bu-key">Clé</span>' : '') + '<div class="muted sm" title="' + esc(r.objective) + '">' + esc(r.objective) + '</div></div></div></td>';
    D.bus.forEach(function (b) {
      var c = row[b], selc = BU_UI.sel && BU_UI.sel.c === r.code && BU_UI.sel.b === b;
      if (c) { cov++; per[b].ac_n++; if (c.state !== 'todo') assessed++; if (buBad(c.state)) { bad++; names.push(b); per[b].ab++; } if (r.key) { per[b].kc++; if (buBad(c.state)) per[b].kb++; } }
      body += '<td class="bu-c">' + (c ? '<button type="button" class="bu-cell bs-' + c.state + (selc ? ' sel' : '') + '" data-act="bu-cell" data-c="' + esc(r.code) + '" data-b="' + esc(b) + '" title="' + BU_CELL[c.state][1] + '"><b>' + BU_CELL[c.state][0] + '</b><small>' + BU_CELL[c.state][1] + '</small></button>'
        : '<span class="bu-gap' + (r.key ? ' key' : '') + '" title="' + (r.key ? 'Contrôle clé non couvert' : 'Non couvert') + '">' + (r.key ? 'non couvert' : '·') + '</span>') + '</td>';
    });
    var flag = bad >= 2;
    if (flag) pats.push({ r: r, bad: bad, names: names, cov: cov });
    body += '<td class="bu-t">' + (cov ? '<b>' + bad + '/' + cov + '</b> <small>anomalie(s)</small>' : '<span class="muted">—</span>') + (flag ? ' <span class="bu-pat">◆ Pattern</span>' : '') + '</td></tr>';
  });
  var foot = '<tr class="bu-foot"><td>Contrôles clés couverts</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].kc + '/' + keys.length + '</b><small>' + buPct(per[b].kc, keys.length) + '</small></td>'; }).join('') + '<td></td></tr>' +
    '<tr class="bu-foot"><td>Anomalies sur contrôles clés</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].kb + '/' + per[b].kc + '</b><small>' + buPct(per[b].kb, per[b].kc) + '</small></td>'; }).join('') + '<td></td></tr>' +
    '<tr class="bu-foot"><td>Anomalies, tous contrôles</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].ab + '/' + per[b].ac_n + '</b><small>' + buPct(per[b].ab, per[b].ac_n) + '</small></td>'; }).join('') + '<td></td></tr>';
  var head = '<tr><th>Contrôle</th>' + D.bus.map(function (b) { return '<th class="bu-c"><div class="bu-bn">' + esc(b) + '</div><small>' + D.buYear[b] + '</small></th>'; }).join('') + '<th class="bu-t">Toutes BU</th></tr>';
  var kcov = 0, kbad = 0, ktot = keys.length * D.bus.length;
  D.bus.forEach(function (b) { kcov += per[b].kc; kbad += per[b].kb; });
  h += '<div class="kpis">' + kpi(D.bus.length, 'BU auditées') + kpi(buPct(kcov, ktot), 'Couverture des contrôles clés', 'done', kcov + ' sur ' + ktot + ' (' + keys.length + ' clés × ' + D.bus.length + ' BU)') +
    kpi(kbad, 'Anomalies sur contrôles clés', 'red', buPct(kbad, kcov) + ' des clés testées') + kpi(pats.length, 'Contrôles en pattern', 'orange', 'anomalie dans ≥ 2 BU') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Contrôles × BU</h2><div class="bu-leg"><span><i class="bs-green"></i>Pass</span><span><i class="bs-orange"></i>Fail</span><span><i class="bs-red"></i>Non en place</span><span><i class="bs-todo"></i>À tester</span><span class="bu-gap key">non couvert = clé manquante</span></div></div>' +
    '<div class="tbw"><table class="tb bu"><thead>' + head + '</thead><tbody>' + (body || '<tr><td colspan="' + (D.bus.length + 2) + '" class="empty">Aucun contrôle pour ce filtre.</td></tr>') + foot + '</tbody></table></div>' +
    '<p class="muted sm bu-note">' + (BU_UI.final ? 'Maîtrise à date : un contrôle remédié (toutes actions clôturées) apparaît en Pass.' : 'Maîtrise initiale : résultat de l\'audit, sans tenir compte des actions.') + ' Cliquez une cellule pour le détail.' +
    (D.orphans ? ' ' + D.orphans + ' contrôle(s) d\'audits BU ne figurent pas dans le référentiel (code inconnu) et sont ignorés.' : '') + '</p></div>';
  if (pats.length) {
    pats.sort(function (x, y) { return y.bad - x.bad || (y.r.key ? 1 : 0) - (x.r.key ? 1 : 0); });
    h += '<div class="card"><div class="ch"><h2>Patterns identifiés</h2><span class="muted sm">Contrôles en anomalie dans au moins 2 BU</span></div><div class="bu-pats">' +
      pats.map(function (x) { return '<div class="bu-p"><div><span class="code">' + esc(x.r.code) + '</span> <b>' + esc(x.r.process) + '</b>' + (x.r.key ? ' <span class="bu-key">Clé</span>' : '') + '</div><span class="muted sm">' + esc(x.r.domain) + '</span><div class="bu-pb"><span class="bu-pat">' + x.bad + ' / ' + x.cov + ' BU</span> ' +
        x.names.map(function (n) { return '<span class="chip-s">' + esc(n) + '</span>'; }).join('') + '</div></div>'; }).join('') + '</div></div>';
  }
  if (BU_UI.sel && D.cell[BU_UI.sel.c] && D.cell[BU_UI.sel.c][BU_UI.sel.b]) {
    var cell = D.cell[BU_UI.sel.c][BU_UI.sel.b];
    h += '<div class="card"><div class="ch"><h2>' + esc(BU_UI.sel.c) + ' — ' + esc(BU_UI.sel.b) + '</h2><button type="button" class="lnk" data-act="bu-cell" data-c="" data-b="">Fermer</button></div><div class="tbw"><table class="tb"><thead><tr><th style="width:40%">Contrôle (objectif local)</th><th>Audit</th><th>Maîtrise initiale</th><th>Maîtrise à date</th><th class="r">Actions</th></tr></thead><tbody>' +
      cell.items.map(function (x) { var st = x.st;
        return '<tr><td><span class="code">' + esc(x.control.code) + '</span> ' + esc(x.control.desc) + '</td><td class="sm"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button></td>' +
          '<td><span class="cs cs-' + st.base + '">' + AF2.CSTATE[st.base] + '</span></td><td><span class="cs cs-' + st.state + '">' + stateLabel(st) + '</span></td>' +
          '<td class="r">' + (st.total ? (st.open ? '<span class="cnt-red">' + st.open + '</span> / ' : '') + st.total : '<span class="muted">0</span>') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  return h;
}

// ── Sélecteur de contrôles du programme commun dans un audit BU
function buPicker(a, d, domId) {
  var have = {}; d.controls.forEach(function (c) { have[c.code] = 1; });
  var list = (S.buRepo || []).filter(function (r) { return !have[r.code] && (!domId || buDomId(r.domain) === domId); });
  if (!(S.buRepo || []).length) { toast('Référentiel BU vide : importez-le depuis BU Controls'); return; }
  if (!list.length) { toast('Tous les contrôles du programme sont déjà dans cet audit'); return; }
  var byDom = {}; list.forEach(function (r) { (byDom[r.domain] = byDom[r.domain] || []).push(r); });
  var body = '<form id="fm" class="fm"><div class="full"><button type="button" class="bs sm" data-act="bu-pick" data-k="key">Cocher les clés</button> <button type="button" class="bs sm" data-act="bu-pick" data-k="all">Tout cocher</button> <button type="button" class="bs sm" data-act="bu-pick" data-k="none">Décocher</button></div><div class="full bu-pickl">' +
    Object.keys(byDom).map(function (dm) { return '<div class="dgp"><div class="dgt">' + esc(dm) + '</div>' + byDom[dm].map(function (r) {
      return '<label><input type="checkbox" name="rc" value="' + esc(r.code) + '"' + (r.key ? ' checked' : '') + ' data-key="' + (r.key ? 1 : 0) + '"> <span class="code">' + esc(r.code) + '</span> ' + esc(r.process) + (r.key ? ' <span class="bu-key">Clé</span>' : '') + '</label>'; }).join('') + '</div>'; }).join('') + '</div></form>';
  modal('Ajouter des contrôles du programme BU', body, function () {
    var sel = Array.prototype.map.call(document.querySelectorAll('#fm input[name=rc]:checked'), function (x) { return x.value; });
    if (!sel.length) { toast('Aucun contrôle coché'); return false; }
    sel.forEach(function (code) {
      var r = S.buRepo.find(function (x) { return x.code === code; });
      d.controls.push(normControl({ processId: buDomId(r.domain), subProcess: r.process, code: r.code, desc: r.objective, existing: true }));
    });
    render(); saveAuditSoon();
  });
}

// ── Import du référentiel BU (feuille « Control Repository »)
async function buImportRepo(file) {
  if (!xlReady()) return;
  var wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  var ws = wb.Sheets['Control Repository'] || wb.Sheets[wb.SheetNames[0]];
  var rows = XLSX.utils.sheet_to_json(ws, { defval: '' }), n = 0, upd = 0;
  var g = function (r, names) { for (var i = 0; i < names.length; i++) if (r[names[i]] !== undefined && String(r[names[i]]).trim() !== '') return String(r[names[i]]).trim(); return ''; };
  for (var i = 0; i < rows.length; i++) {
    var r = rows[i], code = g(r, ['Control ID', 'ID', 'Code']);
    if (!code) continue;
    var ex = S.buRepo.find(function (x) { return x.code === code; });
    var o = { id: ex ? ex.id : 'bur_' + code, code: code, domain: g(r, ['Domain', 'Domaine']), process: g(r, ['Process', 'Processus']) || g(r, ['Control Name']),
      objective: g(r, ['Control Objective', 'Objectif']), key: /^key$|^cl[eé]$/i.test(g(r, ['Classification', 'Key / Non-key'])) };
    await Store.save('buRepo', o); if (ex) upd++; else n++;
  }
  toast('Référentiel BU : ' + n + ' ajouté(s), ' + upd + ' mis à jour'); render();
}
