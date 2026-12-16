// \u2550\u2550\u2550 BU Controls : programme commun des audits de BU (r\u00e9f\u00e9rentiel BU \u00d7 BU audit\u00e9es) \u2550\u2550\u2550
// Vision ind\u00e9pendante de la vision Groupe : les audits de type BU n'alimentent ni la matrice des risques
// ni \u00ab Process & contr\u00f4les \u00bb (groupControls ne retient que les audits Process).
// Un contr\u00f4le d'audit BU est rattach\u00e9 au r\u00e9f\u00e9rentiel par son code (Control ID, ex. PR-02).
var BU_UI = { tab: 'matrix', years: [], latest: true, wip: false, final: false, dom: '', keyOnly: false, sel: null };
var BU_RANK = { red: 3, orange: 2, todo: 1, green: 0 };

function buLabel(r) { return r.process + (r.name && r.name !== r.process ? ' \u2013 ' + r.name : ''); }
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
    var bu = (a.bu || a.title || '\u2014').trim();
    d.controls.forEach(function (c) {
      if (!repo[c.code]) { orphans++; return; }
      items.push({ bu: bu, audit: a, control: c, st: controlState(a.id, c), oos: !!c.oos });
    });
  });
  if (BU_UI.latest) {
    var best = {};
    items.forEach(function (x) { var k = x.bu + '|' + x.control.code, v = x.audit.year + (x.audit.period || ''); if (!best[k] || best[k] < v) best[k] = v; });
    items = items.filter(function (x) { return x.audit.year + (x.audit.period || '') === best[x.bu + '|' + x.control.code]; });
  }
  var out = { bus: [], cell: {}, buYear: {}, orphans: orphans };
  items.forEach(function (x) {
    var row = out.cell[x.control.code] = out.cell[x.control.code] || {}, c = row[x.bu] = row[x.bu] || { state: 'green', items: [], na: true }, s = buState(x.st);
    c.items.push(x); if (!x.oos) { c.na = false; if (BU_RANK[s] >= BU_RANK[c.state] && (s !== 'green' || c.items.filter(function (z) { return !z.oos; }).length === 1)) c.state = s; }
    if (out.bus.indexOf(x.bu) < 0) out.bus.push(x.bu);
    out.buYear[x.bu] = Math.max(out.buYear[x.bu] || 0, +x.audit.year);
  });
  out.bus.sort(function (a, b) { return a.localeCompare(b); });
  return out;
}
var BU_CELL = { green: ['\u2713', 'Pass'], orange: ['\u2717', 'Fail'], red: ['\u26a0', 'Non en place'], todo: ['\u2026', '\u00c0 tester'], na: ['N/A', 'Hors p\u00e9rim\u00e8tre'] };
function buPct(a, n) { return n ? Math.round(100 * a / n) + '%' : '\u2014'; }
function buBad(s) { return s === 'red' || s === 'orange'; }

function vBU() {
  var ed = canEdit(), repo = S.buRepo || [];
  var h = pageHead('BU Controls', 'Programme commun des audits de BU : contr\u00f4les cl\u00e9s \u00e0 couvrir et r\u00e9sultats par BU. Vision ind\u00e9pendante : n\'alimente pas la matrice des risques Groupe.',
    (ed ? '<label class="bs file">\u2912 Importer le r\u00e9f\u00e9rentiel BU<input type="file" accept=".xlsx,.xls" data-buimport hidden></label>' : ''));
  h += '<div class="tabs"><button type="button" class="tab' + (BU_UI.tab === 'matrix' ? ' sel' : '') + '" data-act="bu-tab" data-k="matrix">Couverture par BU</button>' +
    '<button type="button" class="tab' + (BU_UI.tab === 'repo' ? ' sel' : '') + '" data-act="bu-tab" data-k="repo">R\u00e9f\u00e9rentiel (' + repo.length + ')</button></div>';
  if (!repo.length) return h + '<div class="card"><p class="empty">Le r\u00e9f\u00e9rentiel BU est vide. Importez le fichier \u00ab Control Repository \u00bb (colonnes : Control ID, Domain, Process, Control Name, Control Objective, Classification Key / Non-key).</p></div>';
  return h + (BU_UI.tab === 'repo' ? vBURepo() : vBUMatrix());
}

function vBURepo() {
  var ed = canEdit(), nk = S.buRepo.filter(function (r) { return r.key; }).length;
  var h = '<div class="card"><div class="ch"><h2>R\u00e9f\u00e9rentiel des contr\u00f4les BU</h2>' + (ed ? '<button type="button" class="bp" data-act="bu-new">+ Ajouter un contr\u00f4le</button>' : '') + '<span class="muted sm">' + S.buRepo.length + ' contr\u00f4les \u00b7 ' + nk + ' cl\u00e9s \u00b7 ' + (S.buRepo.length - nk) + ' non cl\u00e9s</span></div><div class="tbw"><table class="tb"><thead><tr><th style="width:8%">ID</th><th style="width:18%">Domaine</th><th style="width:18%">Process</th><th>Objectif de contr\u00f4le</th><th style="width:12%">Classification</th>' + (ed ? '<th style="width:5%"></th>' : '') + '</tr></thead><tbody>';
  S.buRepo.forEach(function (r) {
    h += '<tr><td><span class="code">' + esc(r.code) + '</span></td><td class="sm">' + esc(r.domain) + '</td><td class="sm">' + esc(buLabel(r)) + '</td><td class="sm">' + esc(r.objective) + '</td><td>' +
      (ed ? '<select data-burk="' + esc(r.id) + '"><option value="1"' + (r.key ? ' selected' : '') + '>Cl\u00e9</option><option value="0"' + (r.key ? '' : ' selected') + '>Non cl\u00e9</option></select>' : (r.key ? '<span class="bu-key">Cl\u00e9</span>' : 'Non cl\u00e9')) + '</td>' + (ed ? '<td><button type="button" class="ic" title="Modifier / supprimer" data-act="bu-edit" data-id="' + esc(r.id) + '">\u270e</button></td>' : '') + '</tr>';
  });
  return h + '</tbody></table></div></div>';
}

function vBUMatrix() {
  var D = buCompute(), years = buYears();
  var doms = buDomains();
  var h = '<div class="card flt bu-f"><div class="ms"><span class="flab-t">Ann\u00e9es</span><div class="bu-yrs">' + (years.length ? years.map(function (y) {
      return '<label class="bchip"><input type="checkbox" data-bu="year" value="' + y + '"' + (BU_UI.years.indexOf(y) >= 0 ? ' checked' : '') + '> ' + y + '</label>'; }).join('') : '<span class="muted sm">aucun audit BU</span>') + '</div></div>' +
    '<div class="segs" role="group" aria-label="Niveau de ma\u00eetrise"><button type="button" class="seg' + (!BU_UI.final ? ' sel' : '') + '" data-act="bu-mode" data-k="initial">Ma\u00eetrise initiale</button><button type="button" class="seg' + (BU_UI.final ? ' sel' : '') + '" data-act="bu-mode" data-k="final">Ma\u00eetrise \u00e0 date</button></div>' +
    '<label>Domaine<select data-bu="dom">' + opts(doms, BU_UI.dom, 'Tous') + '</select></label>' +
    '<label class="inl"><input type="checkbox" data-bu="key"' + (BU_UI.keyOnly ? ' checked' : '') + '> Contr\u00f4les cl\u00e9s uniquement</label>' +
    '<label class="inl"><input type="checkbox" data-bu="latest"' + (BU_UI.latest ? ' checked' : '') + '> Dernier audit par BU</label>' +
    '<label class="inl"><input type="checkbox" data-bu="wip"' + (BU_UI.wip ? ' checked' : '') + '> Inclure les audits en cours</label></div>';
  if (!D.bus.length) return h + '<div class="card"><p class="empty">Aucun audit BU pour ce filtre. Cr\u00e9ez un audit de type \u00ab BU \u00bb dans le plan d\'audit, puis ajoutez ses contr\u00f4les depuis le programme commun (\u00e9tape Interviews / Work Program). Les audits en cours ne sont affich\u00e9s que si la case est coch\u00e9e.</p></div>';
  var rows = S.buRepo.filter(function (r) { return (!BU_UI.dom || r.domain === BU_UI.dom) && (!BU_UI.keyOnly || r.key); });
  var keys = S.buRepo.filter(function (r) { return r.key && (!BU_UI.dom || r.domain === BU_UI.dom); });
  var per = {}; D.bus.forEach(function (b) { per[b] = { kc: 0, kb: 0, ac: 0, ab: 0, ac_n: 0, nk: 0 }; });
  var pats = [], body = '', lastDom = null;
  rows.forEach(function (r) {
    var row = D.cell[r.code] || {}, cov = 0, bad = 0, assessed = 0, names = [];
    if (r.domain !== lastDom) { body += '<tr class="dhr"><td colspan="' + (D.bus.length + 2) + '"><div class="dh">' + esc(r.domain) + '</div></td></tr>'; lastDom = r.domain; }
    body += '<tr><td><div class="bu-cn"><span class="code">' + esc(r.code) + '</span><div><span class="tt">' + esc(buLabel(r)) + '</span>' + (r.key ? ' <span class="bu-key">Cl\u00e9</span>' : '') + '<div class="muted sm" title="' + esc(r.objective) + '">' + esc(r.objective) + '</div></div></div></td>';
    D.bus.forEach(function (b) {
      var c = row[b], selc = BU_UI.sel && BU_UI.sel.c === r.code && BU_UI.sel.b === b;
      if (c && c.na) { if (r.key) per[b].nk++; }
      else if (c) { cov++; per[b].ac_n++; if (c.state !== 'todo') assessed++; if (buBad(c.state)) { bad++; names.push(b); per[b].ab++; } if (r.key && c.state !== 'todo') { per[b].kc++; if (buBad(c.state)) per[b].kb++; } }
      var cst = c ? (c.na ? 'na' : c.state) : ''; body += '<td class="bu-c">' + (c ? '<button type="button" class="bu-cell bs-' + cst + (selc ? ' sel' : '') + '" data-act="bu-cell" data-c="' + esc(r.code) + '" data-b="' + esc(b) + '" title="' + BU_CELL[cst][1] + '"><b>' + BU_CELL[cst][0] + '</b><small>' + BU_CELL[cst][1] + '</small></button>'
        : '<span class="bu-gap' + (r.key ? ' key' : '') + '" title="' + (r.key ? 'Contr\u00f4le cl\u00e9 non couvert' : 'Non couvert') + '">' + (r.key ? 'non couvert' : '\u00b7') + '</span>') + '</td>';
    });
    var flag = bad >= 2;
    if (flag) pats.push({ r: r, bad: bad, names: names, cov: cov });
    body += '<td class="bu-t">' + (cov ? '<b>' + bad + '/' + cov + '</b> <small>anomalie(s)</small>' : '<span class="muted">\u2014</span>') + (flag ? ' <span class="bu-pat">\u25c6 Pattern</span>' : '') + '</td></tr>';
  });
  var foot = '<tr class="bu-foot"><td>Contr\u00f4les cl\u00e9s test\u00e9s</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].kc + '/' + (keys.length - per[b].nk) + '</b><small>' + buPct(per[b].kc, keys.length - per[b].nk) + '</small></td>'; }).join('') + '<td></td></tr>' +
    '<tr class="bu-foot"><td>Anomalies sur contr\u00f4les cl\u00e9s</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].kb + '/' + per[b].kc + '</b><small>' + buPct(per[b].kb, per[b].kc) + '</small></td>'; }).join('') + '<td></td></tr>' +
    '<tr class="bu-foot"><td>Anomalies, tous contr\u00f4les</td>' + D.bus.map(function (b) { return '<td class="bu-c"><b>' + per[b].ab + '/' + per[b].ac_n + '</b><small>' + buPct(per[b].ab, per[b].ac_n) + '</small></td>'; }).join('') + '<td></td></tr>';
  var head = '<tr><th>Contr\u00f4le</th>' + D.bus.map(function (b) { return '<th class="bu-c"><div class="bu-bn">' + esc(b) + '</div><small>' + D.buYear[b] + '</small></th>'; }).join('') + '<th class="bu-t">Toutes BU</th></tr>';
  var kcov = 0, kbad = 0, ktot = 0; D.bus.forEach(function (b) { ktot += keys.length - per[b].nk; });
  D.bus.forEach(function (b) { kcov += per[b].kc; kbad += per[b].kb; });
  var inc = buIncomplete();
  if (inc.length) h += '<div class="alert">' + inc.length + ' audit(s) de BU ne contiennent pas tout le programme commun (' + esc(inc.map(function (a) { return a.bu || a.title; }).join(', ')) + '). ' + (canEdit() ? '<button type="button" class="bp sm" data-act="bu-all">Compl\u00e9ter avec le programme complet</button>' : '') + '</div>';
  var orl = buOrphanList();
  if (orl.length) h += '<div class="alert">' + orl.length + ' contr\u00f4le(s) d\'audits de BU ne sont pas rattach\u00e9s au programme commun et n\'apparaissent donc pas ici. ' + (canEdit() ? '<button type="button" class="bp sm" data-act="bu-orph">Rattacher</button>' : '') + '</div>';
  h += '<div class="kpis">' + kpi(D.bus.length, 'BU audit\u00e9es') + kpi(buPct(kcov, ktot), 'Contr\u00f4les cl\u00e9s test\u00e9s', 'done', kcov + ' sur ' + ktot + ' (' + keys.length + ' cl\u00e9s \u00d7 ' + D.bus.length + ' BU)') +
    kpi(kbad, 'Anomalies sur contr\u00f4les cl\u00e9s', 'red', buPct(kbad, kcov) + ' des cl\u00e9s test\u00e9es') + kpi(pats.length, 'Contr\u00f4les en pattern', 'orange', 'anomalie dans \u2265 2 BU') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Contr\u00f4les \u00d7 BU</h2><div class="bu-leg"><span><i class="bs-green"></i>Pass</span><span><i class="bs-orange"></i>Fail</span><span><i class="bs-red"></i>Non en place</span><span><i class="bs-todo"></i>\u00c0 tester</span><span><i class="bs-na"></i>N/A</span><span class="bu-gap key">non couvert = cl\u00e9 manquante</span></div></div>' +
    '<div class="tbw"><table class="tb bu"><thead>' + head + '</thead><tbody>' + (body || '<tr><td colspan="' + (D.bus.length + 2) + '" class="empty">Aucun contr\u00f4le pour ce filtre.</td></tr>') + foot + '</tbody></table></div>' +
    '<p class="muted sm bu-note">' + (BU_UI.final ? 'Ma\u00eetrise \u00e0 date : un contr\u00f4le rem\u00e9di\u00e9 (toutes actions cl\u00f4tur\u00e9es) appara\u00eet en Pass.' : 'Ma\u00eetrise initiale : r\u00e9sultat de l\'audit, sans tenir compte des actions.') + ' Cliquez une cellule pour le d\u00e9tail.' +
    (D.orphans ? ' ' + D.orphans + ' contr\u00f4le(s) d\'audits BU ne figurent pas dans le r\u00e9f\u00e9rentiel (code inconnu) et sont ignor\u00e9s.' : '') + '</p></div>';
  if (pats.length) {
    pats.sort(function (x, y) { return y.bad - x.bad || (y.r.key ? 1 : 0) - (x.r.key ? 1 : 0); });
    h += '<div class="card"><div class="ch"><h2>Patterns identifi\u00e9s</h2><span class="muted sm">Contr\u00f4les en anomalie dans au moins 2 BU</span></div><div class="bu-pats">' +
      pats.map(function (x) { return '<div class="bu-p"><div><span class="code">' + esc(x.r.code) + '</span> <b>' + esc(buLabel(x.r)) + '</b>' + (x.r.key ? ' <span class="bu-key">Cl\u00e9</span>' : '') + '</div><span class="muted sm">' + esc(x.r.domain) + '</span><div class="bu-pb"><span class="bu-pat">' + x.bad + ' / ' + x.cov + ' BU</span> ' +
        x.names.map(function (n) { return '<span class="chip-s">' + esc(n) + '</span>'; }).join('') + '</div></div>'; }).join('') + '</div></div>';
  }
  if (BU_UI.sel && D.cell[BU_UI.sel.c] && D.cell[BU_UI.sel.c][BU_UI.sel.b]) {
    var cell = D.cell[BU_UI.sel.c][BU_UI.sel.b];
    h += '<div class="card"><div class="ch"><h2>' + esc(BU_UI.sel.c) + ' \u2014 ' + esc(BU_UI.sel.b) + '</h2><button type="button" class="lnk" data-act="bu-cell" data-c="" data-b="">Fermer</button></div><div class="tbw"><table class="tb"><thead><tr><th style="width:40%">Contr\u00f4le (objectif local)</th><th>Audit</th><th>Ma\u00eetrise initiale</th><th>Ma\u00eetrise \u00e0 date</th><th class="r">Actions</th></tr></thead><tbody>' +
      cell.items.map(function (x) { var st = x.st;
        return '<tr><td><span class="code">' + esc(x.control.code) + '</span> ' + esc(x.control.desc) + '</td><td class="sm"><button type="button" class="lnk" data-open="' + x.audit.id + '">' + esc(x.audit.title) + '</button></td>' +
          '<td><span class="cs cs-' + st.base + '">' + AF2.CSTATE[st.base] + '</span></td><td><span class="cs cs-' + st.state + '">' + stateLabel(st) + '</span></td>' +
          '<td class="r">' + (st.total ? (st.open ? '<span class="cnt-red">' + st.open + '</span> / ' : '') + st.total : '<span class="muted">0</span>') + '</td></tr>'; }).join('') + '</tbody></table></div></div>';
  }
  return h;
}

// \u2500\u2500 S\u00e9lecteur de contr\u00f4les du programme commun dans un audit BU
function buPicker(a, d, domId) {
  var have = {}; d.controls.forEach(function (c) { have[c.code] = 1; });
  var list = (S.buRepo || []).filter(function (r) { return !have[r.code] && (!domId || buDomId(r.domain) === domId); });
  if (!(S.buRepo || []).length) { toast('R\u00e9f\u00e9rentiel BU vide : importez-le depuis BU Controls'); return; }
  if (!list.length) { toast('Tous les contr\u00f4les du programme sont d\u00e9j\u00e0 dans cet audit'); return; }
  var byDom = {}; list.forEach(function (r) { (byDom[r.domain] = byDom[r.domain] || []).push(r); });
  var body = '<form id="fm" class="fm"><div class="full"><button type="button" class="bs sm" data-act="bu-pick" data-k="key">Cocher les cl\u00e9s</button> <button type="button" class="bs sm" data-act="bu-pick" data-k="all">Tout cocher</button> <button type="button" class="bs sm" data-act="bu-pick" data-k="none">D\u00e9cocher</button></div><div class="full bu-pickl">' +
    Object.keys(byDom).map(function (dm) { return '<div class="dgp"><div class="dgt">' + esc(dm) + '</div>' + byDom[dm].map(function (r) {
      return '<label><input type="checkbox" name="rc" value="' + esc(r.code) + '"' + (r.key ? ' checked' : '') + ' data-key="' + (r.key ? 1 : 0) + '"> <span class="code">' + esc(r.code) + '</span> ' + esc(buLabel(r)) + (r.key ? ' <span class="bu-key">Cl\u00e9</span>' : '') + '</label>'; }).join('') + '</div>'; }).join('') + '</div></form>';
  modal('Ajouter des contr\u00f4les du programme BU', body, function () {
    var sel = Array.prototype.map.call(document.querySelectorAll('#fm input[name=rc]:checked'), function (x) { return x.value; });
    if (!sel.length) { toast('Aucun contr\u00f4le coch\u00e9'); return false; }
    sel.forEach(function (code) {
      var r = S.buRepo.find(function (x) { return x.code === code; });
      d.controls.push(normControl({ processId: buDomId(r.domain), subProcess: r.process, code: r.code, desc: r.objective, existing: true }));
    });
    render(); saveAuditSoon();
  });
}

// \u2500\u2500 Import du r\u00e9f\u00e9rentiel BU (feuille \u00ab Control Repository \u00bb)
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
    var cl = g(r, ['Classification', 'Key / Non-key']);
    var o = { id: ex ? ex.id : 'bur_' + code, code: code, domain: g(r, ['Domain', 'Domaine']), process: g(r, ['Process', 'Processus']) || g(r, ['Control Name']), name: g(r, ['Control Name', 'Nom du contr\u00f4le']),
      objective: g(r, ['Control Objective', 'Objectif']), key: cl ? /^key$|^cl[e\u00e9]$/i.test(cl) : true };
    await Store.save('buRepo', o); if (ex) upd++; else n++;
  }
  var ns = await buSyncAll();
  toast('R\u00e9f\u00e9rentiel BU : ' + n + ' ajout\u00e9(s), ' + upd + ' mis \u00e0 jour' + (ns ? ' \u00b7 ' + ns + ' audit(s) de BU resynchronis\u00e9(s)' : '')); render();
}

// -- Propagation du referentiel vers les controles deja presents dans les audits de BU
function buApply(c, r) { var ch = c.code !== r.code || c.subProcess !== r.process || c.desc !== r.objective || c.processId !== buDomId(r.domain); c.code = r.code; c.subProcess = r.process; c.desc = r.objective; c.processId = buDomId(r.domain); return ch; }
async function buSync(oldCode, r) {
  var n = 0;
  for (var i = 0; i < S.plan.length; i++) {
    var a = S.plan[i], d = S.auditData[a.id]; if (a.type !== 'BU' || !d) continue;
    var ch = false; d.controls.forEach(function (c) { if (c.code === oldCode && buApply(c, r)) ch = true; });
    if (ch) { await Store.saveAudit(a.id); n++; }
  }
  return n;
}
async function buSyncAll() { var n = 0; for (var i = 0; i < S.buRepo.length; i++) n += await buSync(S.buRepo[i].code, S.buRepo[i]); return n; }
function buUsedIn(code) { var l = []; S.plan.forEach(function (a) { var d = S.auditData[a.id]; if (a.type === 'BU' && d && d.controls.some(function (c) { return c.code === code; })) l.push((a.bu || a.title) + ' ' + a.year); }); return l; }

function buForm(r) {
  var isNew = !r, old = r ? r.code : '';
  r = r ? clone(r) : { id: '', code: '', domain: '', process: '', name: '', objective: '', key: true };
  var doms = buDomains(), dl = '<datalist id="bu-dl">' + doms.map(function (x) { return '<option value="' + esc(x) + '">'; }).join('') + '</datalist>';
  var used = isNew ? [] : buUsedIn(old);
  modal(isNew ? 'Ajouter un contr\u00f4le au programme BU' : 'Modifier le contr\u00f4le ' + old,
    '<form id="fm" class="fm"><label>ID contr\u00f4le<input name="code" value="' + esc(r.code) + '" required></label>' +
    '<label>Domaine<input name="domain" list="bu-dl" value="' + esc(r.domain) + '" required></label>' + dl +
    '<label>Process<input name="process" value="' + esc(r.process) + '" required></label>' +
    '<label>Nom du contr\u00f4le<input name="name" value="' + esc(r.name) + '"></label>' +
    '<label class="full">Objectif de contr\u00f4le<textarea name="objective" rows="3">' + esc(r.objective) + '</textarea></label>' +
    '<label>Classification<select name="key"><option value="1"' + (r.key ? ' selected' : '') + '>Cl\u00e9</option><option value="0"' + (r.key ? '' : ' selected') + '>Non cl\u00e9</option></select></label>' +
    (used.length ? '<p class="muted sm full">Pr\u00e9sent dans ' + used.length + ' audit(s) de BU (' + esc(used.join(', ')) + ') : le code, le process et l\u2019objectif y seront mis \u00e0 jour \u00e0 l\u2019enregistrement.</p>' : '') + '</form>',
    async function () {
      var f = $('fm'); if (!f.reportValidity()) return false;
      var fd = new FormData(f), g = function (k) { return String(fd.get(k) || '').trim(); }, code = g('code');
      if (S.buRepo.some(function (x) { return x.code === code && x.id !== r.id; })) { toast('Cet ID existe d\u00e9j\u00e0 dans le r\u00e9f\u00e9rentiel'); return false; }
      r.code = code; r.domain = g('domain'); r.process = g('process'); r.name = g('name'); r.objective = g('objective'); r.key = g('key') === '1';
      if (isNew) r.id = 'bur_' + code;
      await Store.save('buRepo', r);
      var n = isNew ? 0 : await buSync(old, r);
      toast('Contr\u00f4le enregistr\u00e9' + (n ? ' \u00b7 ' + n + ' audit(s) mis \u00e0 jour' : '')); render();
    }, isNew ? null : async function () {
      if (!confirm('Supprimer ' + old + ' du r\u00e9f\u00e9rentiel ?' + (used.length ? '\n\nIl est utilis\u00e9 dans : ' + used.join(', ') + '.\nCes audits conservent le contr\u00f4le, mais il ne sera plus compt\u00e9 dans BU Controls.' : ''))) return false;
      await Store.remove('buRepo', r.id); toast('Contr\u00f4le supprim\u00e9 du r\u00e9f\u00e9rentiel'); render();
    });
}

// -- Rattachement des controles d'audits BU au referentiel (controles saisis avant le programme commun)
function buLink(c, r) { c.code = r.code; c.subProcess = r.process; c.processId = buDomId(r.domain); if (!String(c.desc || '').trim()) c.desc = r.objective; }
function buOrphanList() {
  var codes = {}; (S.buRepo || []).forEach(function (r) { codes[r.code] = 1; });
  var l = []; S.plan.forEach(function (a) { var d = S.auditData[a.id]; if (a.type !== 'BU' || !d) return; d.controls.forEach(function (c, i) { if (!codes[c.code]) l.push({ a: a, i: i, c: c }); }); });
  return l;
}
function buGuess(code) {
  var k = String(code || '').trim().toUpperCase(); if (!k) return '';
  var cand = [k, k.replace(/^[A-Z]-/, ''), k.replace(/^T-/, '')], hit = '';
  (S.buRepo || []).forEach(function (r) { if (cand.indexOf(r.code.toUpperCase()) >= 0) hit = r.code; });
  return hit;
}
function buOrphForm() {
  var l = buOrphanList();
  if (!l.length) { toast('Tous les contr\u00f4les des audits de BU sont rattach\u00e9s'); return; }
  var ropts = '<option value="">\u2014 ne pas rattacher \u2014</option>' + S.buRepo.map(function (r) { return '<option value="' + esc(r.code) + '">' + esc(r.code) + ' \u2013 ' + esc(buLabel(r)) + '</option>'; }).join('');
  var body = '<form id="fm" class="fm"><p class="muted sm full">Ces contr\u00f4les ont \u00e9t\u00e9 saisis dans des audits de BU sans correspondre au programme commun. Choisissez le contr\u00f4le du programme correspondant : le code et le process sont mis \u00e0 jour, vos descriptions et tests sont conserv\u00e9s.</p><div class="full"><table class="tb"><thead><tr><th>Audit</th><th>Code actuel</th><th>Description</th><th>Contr\u00f4le du programme</th></tr></thead><tbody>' +
    l.map(function (x, n) { var g = buGuess(x.c.code); return '<tr><td class="sm">' + esc((x.a.bu || x.a.title) + ' ' + x.a.year) + '</td><td class="sm"><span class="code">' + esc(x.c.code || '\u2014') + '</span></td><td class="sm">' + esc(String(x.c.desc || x.c.subProcess || '').slice(0, 70)) + '</td><td><select name="o' + n + '">' + ropts.replace('value="' + g + '"', 'value="' + g + '" selected') + '</select></td></tr>'; }).join('') + '</tbody></table></div></form>';
  modal('Rattacher les contr\u00f4les au programme BU (' + l.length + ')', body, async function () {
    var fd = new FormData($('fm')), touched = {}, n = 0;
    l.forEach(function (x, k) { var code = fd.get('o' + k); if (!code) return; var r = S.buRepo.find(function (z) { return z.code === code; }); if (r) { buLink(x.c, r); touched[x.a.id] = 1; n++; } });
    for (var id in touched) await Store.saveAudit(id);
    toast(n + ' contr\u00f4le(s) rattach\u00e9(s)'); render();
  });
}

// -- Programme complet dans chaque audit de BU ; l'auditeur sort du perimetre ce qui ne s'applique pas
function buMissing(d) { var have = {}; d.controls.forEach(function (c) { have[c.code] = 1; }); return (S.buRepo || []).filter(function (r) { return !have[r.code]; }); }
function buLoadProgram(d) {
  var miss = buMissing(d);
  miss.forEach(function (r) { d.controls.push(normControl({ processId: buDomId(r.domain), subProcess: r.process, code: r.code, desc: r.objective, existing: true })); });
  return miss.length;
}
async function buCompleteAll() {
  var n = 0, c = 0;
  for (var i = 0; i < S.plan.length; i++) {
    var a = S.plan[i]; if (a.type !== 'BU') continue;
    var d = Store.getAudit(a.id), k = buLoadProgram(d);
    if (k) { n += k; c++; await Store.saveAudit(a.id); }
  }
  toast(n ? n + ' contr\u00f4le(s) ajout\u00e9(s) dans ' + c + ' audit(s) de BU' : 'Tous les audits de BU contiennent d\u00e9j\u00e0 le programme complet'); render();
}
function buIncomplete() { var l = []; S.plan.forEach(function (a) { var d = S.auditData[a.id]; if (a.type === 'BU' && d && buMissing(d).length) l.push(a); }); return l; }
