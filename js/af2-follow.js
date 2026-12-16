// \u2550\u2550\u2550 Suivi des actions pour le comit\u00e9 : r\u00e9alis\u00e9es (dans les temps / avec retard), d\u00e9cal\u00e9es \u2550\u2550\u2550
// Taux de r\u00e9alisation calcul\u00e9 sur l'\u00e9ch\u00e9ance r\u00e9vis\u00e9e. Retard mesur\u00e9 entre l'\u00e9ch\u00e9ance r\u00e9vis\u00e9e et la cl\u00f4ture.
var FU_CAT = [
  { k: 'ontime', c: '#2E8B57', en: 'Done on time', fr: 'R\u00e9alis\u00e9es dans les temps' },
  { k: 'late6', c: '#E3A008', en: 'Done late (< 6 months)', fr: 'R\u00e9alis\u00e9es avec retard (< 6 mois)' },
  { k: 'late6p', c: '#C2410C', en: 'Done late (> 6 months)', fr: 'R\u00e9alis\u00e9es avec retard (> 6 mois)' },
  { k: 'overdue', c: '#B91C1C', en: 'Overdue', fr: 'En retard' },
  { k: 'wip', c: '#3A6EA5', en: 'In progress', fr: 'En cours' }
];
function fuPeriods() {
  var cy = +today().slice(0, 4), l = [];
  for (var y = cy - 1; y <= cy + 1; y++) {
    l.push({ k: 'S1-' + y, g: 'S', l: 'S1 ' + y, start: y + '-01-01', end: y + '-06-30' }, { k: 'S2-' + y, g: 'S', l: 'S2 ' + y, start: y + '-07-01', end: y + '-12-31' });
    for (var q = 1; q <= 4; q++) l.push({ k: 'Q' + q + '-' + y, g: 'Q', l: 'Q' + q + ' ' + y, start: (q === 1 ? y + '-01-01' : addDay(quarterEnd(y, q - 1))), end: quarterEnd(y, q) });
  }
  return l;
}
function addDay(iso) { var d = new Date(iso + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); }
function fuPeriod(r) {
  var ps = fuPeriods(), k = r.fuP;
  if (!k) { var t = today(); k = 'S' + (+t.slice(5, 7) <= 6 ? 1 : 2) + '-' + t.slice(0, 4); r.fuP = k; }
  return ps.find(function (p) { return p.k === k; }) || ps[0];
}
function fuDays(a, b) { return Math.round((new Date(b) - new Date(a)) / 86400000); }
function fuCompute(r) {
  var P = fuPeriod(r), asOf = today() < P.end ? today() : P.end, pop = [];
  S.actions.forEach(function (x) {
    if (!r.legacy && !x.auditId) return;
    var d = actionDue(x); if (!d || d > P.end) return;
    if (r.fuIn && d < P.start) return;
    var cat;
    if (closedAt(x, asOf)) {
      var delay = x.closedAt && x.closedAt > d ? fuDays(d, x.closedAt) : 0;
      cat = delay === 0 ? 'ontime' : delay <= 183 ? 'late6' : 'late6p';
    } else cat = d < asOf ? 'overdue' : 'wip';
    pop.push({ x: x, cat: cat, lv: actionLevel(x) || '' });
  });
  var lvls = ['severe', 'significant', 'moderate', 'low', ''], by = {}, tot = { n: 0 };
  lvls.concat(['all']).forEach(function (l) { by[l] = { n: 0 }; FU_CAT.forEach(function (c) { by[l][c.k] = 0; }); });
  pop.forEach(function (p) { [p.lv, 'all'].forEach(function (l) { by[l].n++; by[l][p.cat]++; }); });
  // Actions d\u00e9cal\u00e9es : initiale <= fin de p\u00e9riode et \u00e9ch\u00e9ance r\u00e9vis\u00e9e >= d\u00e9but de p\u00e9riode (ou toutes)
  var shifted = S.actions.filter(function (x) {
    if (!actionShifts(x).length) return false;
    if (!r.legacy && !x.auditId) return false;
    if (r.fuAllShift) return true;
    var i = dueDate(actionInitial(x)), d = actionDue(x);
    return i && d && i <= P.end && d >= P.start;
  }).sort(function (a, b) { return shiftMonths(b) - shiftMonths(a); });
  return { P: P, asOf: asOf, pop: pop, by: by, lvls: lvls, shifted: shifted,
    rate: by.all.n ? Math.round(100 * (by.all.ontime + by.all.late6 + by.all.late6p) / by.all.n) : 0 };
}
function fuSVG(D, lang) {
  var fr = lang === 'fr', W = 880, rows = D.lvls.filter(function (l) { return l !== '' || D.by[''].n; }).map(function (l) { return { l: l, b: D.by[l] }; }), RH = 50, H = 120 + (rows.length + 1) * RH + 20;
  var T = RT[lang], f = 'font-family="Segoe UI, Arial, sans-serif"', x0 = 150, wmax = 560, s;
  var max = Math.max.apply(null, rows.map(function (r) { return r.b.n; }).concat([D.by.all.n, 1]));
  s = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + (fr ? 'Suivi des actions' : 'Action plan follow-up') + '" ' + f + '>';
  s += '<rect width="' + W + '" height="' + H + '" fill="#fff"/><rect width="' + W + '" height="4" fill="' + RC.navy + '"/>';
  s += '<text x="24" y="40" font-size="22" font-weight="700" fill="#0F2A44">' + (fr ? 'Suivi des plans d\'action' : 'Action plan follow-up') + ' \u2014 ' + D.P.l + '</text>';
  s += '<text x="24" y="62" font-size="13" fill="#555">' + (fr ? 'Taux de r\u00e9alisation sur \u00e9ch\u00e9ance r\u00e9vis\u00e9e' : 'Completion rate on revised due dates') + ' \u00b7 ' + (fr ? '\u00e9tat au ' : 'status as of ') + shortDate(D.asOf) + '</text>';
  // l\u00e9gende
  var lx = 24; FU_CAT.forEach(function (c) { s += '<rect x="' + lx + '" y="78" width="12" height="12" rx="2" fill="' + c.c + '"/><text x="' + (lx + 17) + '" y="89" font-size="11.5" fill="#333">' + esc(fr ? c.fr : c.en) + '</text>'; lx += 28 + (fr ? c.fr : c.en).length * 5.6; });
  var y = 110;
  rows.concat([{ l: 'all', b: D.by.all }]).forEach(function (r, i) {
    var isT = r.l === 'all', bw = wmax * r.b.n / max, x = x0, name = isT ? (fr ? 'Total' : 'Total') : (r.l ? T[r.l] : T.none);
    if (isT) s += '<line x1="24" y1="' + (y - 4) + '" x2="' + (W - 24) + '" y2="' + (y - 4) + '" stroke="#D1D5DB"/>';
    s += '<text x="24" y="' + (y + 28) + '" font-size="' + (isT ? 17 : 15) + '" font-weight="700" fill="#0F2A44">' + esc(name) + '</text>';
    if (!r.b.n) s += '<text x="' + x0 + '" y="' + (y + 28) + '" font-size="13" fill="#9CA3AF">\u2014</text>';
    FU_CAT.forEach(function (c) {
      var v = r.b[c.k]; if (!v) return;
      var w = bw * v / r.b.n;
      s += '<rect x="' + x + '" y="' + (y + 8) + '" width="' + w + '" height="32" fill="' + c.c + '"/>';
      if (w > 20) s += '<text x="' + (x + w / 2) + '" y="' + (y + 29) + '" text-anchor="middle" font-size="14" font-weight="700" fill="#fff">' + v + '</text>';
      x += w;
    });
    if (r.b.n) {
      var done = r.b.ontime + r.b.late6 + r.b.late6p;
      s += '<text x="' + (x0 + wmax + 20) + '" y="' + (y + 22) + '" font-size="22" font-weight="700" fill="' + RC.navy + '">' + Math.round(100 * done / r.b.n) + '%</text>';
      s += '<text x="' + (x0 + wmax + 20) + '" y="' + (y + 40) + '" font-size="12" fill="#555">' + done + ' / ' + r.b.n + (fr ? ' r\u00e9alis\u00e9es' : ' done') + '</text>';
    }
    y += RH;
  });
  return s + '</svg>';
}
function vReportFollow(r) {
  var D = fuCompute(r), ps = fuPeriods(), fr = r.lang === 'fr';
  var h = '<div class="card flt rpf"><label>P\u00e9riode de suivi<select data-rpsel="fuP"><optgroup label="Semestres">' + ps.filter(function (p) { return p.g === 'S'; }).map(function (p) { return '<option value="' + p.k + '"' + (p.k === D.P.k ? ' selected' : '') + '>' + p.l + '</option>'; }).join('') +
    '</optgroup><optgroup label="Trimestres">' + ps.filter(function (p) { return p.g === 'Q'; }).map(function (p) { return '<option value="' + p.k + '"' + (p.k === D.P.k ? ' selected' : '') + '>' + p.l + '</option>'; }).join('') + '</optgroup></select></label>' +
    '<label class="inl"><input type="checkbox" data-rpck="fuIn"' + (r.fuIn ? ' checked' : '') + '> \u00c9ch\u00e9ances de la p\u00e9riode uniquement (sinon cumul jusqu\'\u00e0 la fin de p\u00e9riode)</label>' +
    '<label class="inl"><input type="checkbox" data-rpck="legacy"' + (r.legacy ? ' checked' : '') + '> Inclure les actions legacy</label>' +
    '<span class="grow"></span><button type="button" class="bs" data-act="fu-xls">\u2913 Excel</button></div>';
  var done = D.by.all.ontime + D.by.all.late6 + D.by.all.late6p;
  h += '<div class="kpis">' + kpi(D.rate + '<em>%</em>', 'Taux de r\u00e9alisation', 'done', done + ' sur ' + D.by.all.n + ' (\u00e9ch\u00e9ance r\u00e9vis\u00e9e)') +
    kpi(D.by.all.ontime, 'R\u00e9alis\u00e9es dans les temps', 'done') + kpi(D.by.all.late6, 'R\u00e9alis\u00e9es avec retard < 6 mois', 'orange') + kpi(D.by.all.late6p, 'R\u00e9alis\u00e9es avec retard > 6 mois', 'red') +
    kpi(D.by.all.overdue, 'En retard (ouvertes)', 'red') + kpi(D.by.all.wip, 'En cours', '') + '</div>';
  h += '<div class="card"><div class="ch"><h2>Actions r\u00e9alis\u00e9es et en retard par niveau</h2><button type="button" class="bs sm" data-act="rp-png" data-id="rp-fu" data-name="Action_follow_up">\u2913 PNG</button></div>' +
    '<div id="rp-fu" class="svgbox sv2">' + fuSVG(D, r.lang) + '</div><p class="muted sm">Une action est \u00ab avec retard \u00bb si sa cl\u00f4ture d\u00e9passe l\'\u00e9ch\u00e9ance r\u00e9vis\u00e9e : moins de 6 mois ou plus de 6 mois. Une action d\u00e9cal\u00e9e est compt\u00e9e selon sa nouvelle \u00e9ch\u00e9ance.</p></div>';
  h += '<div class="card"><div class="ch"><h2>Actions d\u00e9cal\u00e9es dans le temps <span class="muted sm">' + D.shifted.length + '</span></h2>' +
    '<label class="inl"><input type="checkbox" data-rpck="fuAllShift"' + (r.fuAllShift ? ' checked' : '') + '> Toutes p\u00e9riodes</label></div>';
  if (!D.shifted.length) return h + '<p class="empty">Aucune action d\u00e9cal\u00e9e sur cette p\u00e9riode.</p></div>';
  h += '<div class="tbw"><table class="tb"><thead><tr><th style="width:26%">Action</th><th>Audit / finding</th><th>Niveau</th><th>Owner</th><th>Initiale</th><th>R\u00e9vis\u00e9e</th><th class="r">D\u00e9calage</th><th>Statut</th><th style="width:30%">Motifs</th></tr></thead><tbody>' +
    D.shifted.map(function (x) {
      var a = auditById(x.auditId), f = a ? findFinding(x.auditId, x.findingId) : null;
      return '<tr><td>' + esc(x.title) + '</td><td class="sm">' + (a ? esc(a.title) : '<span class="ty ty-legacy">Legacy</span>') + (f ? '<div class="muted">' + esc(f.code) + ' \u2013 ' + esc(f.title) + '</div>' : '') + '</td><td>' + bLevel(actionLevel(x)) + '</td><td class="sm">' + esc(x.owner) + '</td>' +
        '<td class="sm nowrap">' + esc(dueLabel(actionInitial(x))) + '</td><td class="sm nowrap"><b>' + esc(dueLabel(x.due)) + '</b></td><td class="r nowrap"><b>' + shiftMonths(x) + '</b> mois<div class="muted sm">' + actionShifts(x).length + ' report(s)</div></td><td>' + bAct(x) + '</td>' +
        '<td class="sm">' + actionShifts(x).map(function (h2) { return '<div class="fu-m"><span class="muted">' + fmtDate(h2.d) + ' \u00b7 ' + esc(dueLabel(h2.from)) + ' \u2192 ' + esc(dueLabel(h2.to)) + '</span><br>' + esc(h2.c || '') + '</div>'; }).join('') + '</td></tr>';
    }).join('') + '</tbody></table></div></div>';
  return h;
}
function fuExport() {
  if (!xlReady()) return;
  var r = rpInit(), D = fuCompute(r), fr = r.lang === 'fr', wb = XLSX.utils.book_new();
  var lab = function (k) { var c = FU_CAT.find(function (z) { return z.k === k; }); return fr ? c.fr : c.en; };
  var syn = [['Niveau'].concat(FU_CAT.map(function (c) { return fr ? c.fr : c.en; })).concat(['Total', 'Taux de r\u00e9alisation'])];
  D.lvls.concat(['all']).forEach(function (l) { var b = D.by[l]; if (!b.n && l !== 'all') return; syn.push([l === 'all' ? 'Total' : l ? levelLabel(l) : 'Non class\u00e9'].concat(FU_CAT.map(function (c) { return b[c.k]; })).concat([b.n, b.n ? Math.round(100 * (b.ontime + b.late6 + b.late6p) / b.n) + '%' : ''])); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(syn), 'Synthese ' + D.P.l);
  var det = [['Audit', 'Finding', 'Action', 'Owner', 'Niveau', 'Echeance initiale', 'Echeance revisee', 'Statut', 'Date de cloture', 'Categorie']];
  D.pop.forEach(function (p) { var x = p.x, a = auditById(x.auditId), f = a ? findFinding(x.auditId, x.findingId) : null; det.push([a ? a.title : 'Legacy', f ? f.code + ' ' + f.title : '', x.title, x.owner, p.lv ? levelLabel(p.lv) : '', dueLabel(actionInitial(x)), dueLabel(x.due), x.status === 'closed' ? 'Cloturee' : 'Ouverte', x.closedAt || '', lab(p.cat)]); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(det), 'Detail actions');
  var sh = [['Audit', 'Finding', 'Action', 'Owner', 'Niveau', 'Echeance initiale', 'Echeance revisee', 'Decalage (mois)', 'Nb reports', 'Historique des motifs']];
  D.shifted.forEach(function (x) { var a = auditById(x.auditId), f = a ? findFinding(x.auditId, x.findingId) : null; sh.push([a ? a.title : 'Legacy', f ? f.code + ' ' + f.title : '', x.title, x.owner, actionLevel(x) ? levelLabel(actionLevel(x)) : '', dueLabel(actionInitial(x)), dueLabel(x.due), shiftMonths(x), actionShifts(x).length, actionShifts(x).map(function (h) { return h.d + ' ' + h.from + '>' + h.to + ' : ' + h.c; }).join(' | ')]); });
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(sh), 'Actions decalees');
  XLSX.writeFile(wb, 'Suivi_actions_' + D.P.k + '_' + today() + '.xlsx');
}
