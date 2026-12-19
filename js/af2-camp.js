// \u2550\u2550\u2550 Campagnes de suivi des actions (semestre / trimestre) \u2550\u2550\u2550
// Une campagne fige le p\u00e9rim\u00e8tre (actions \u00e0 suivre) et l'auditeur en charge de chacune.
// Chaque suivi est conserv\u00e9 sur l'action : x.followups = [{ c: campagne, d: date, by: auditeur, s: closed|shifted|open, due: \u00e9ch\u00e9ance apr\u00e8s suivi, cm: commentaire management }]
var FC_UI = { id: '', aud: '', st: '' };
var FC_ST = { closed: ['Cl\u00f4tur\u00e9e', 'st-fcc'], shifted: ['D\u00e9cal\u00e9e', 'st-fcs'], open: ['En cours (inchang\u00e9e)', 'st-fco'], '': ['\u00c0 suivre', 'st-fcn'] };

function fcCamp(id) { return S.campaigns.find(function (c) { return c.id === id; }); }
function fcDefAuditor(x) { var a = auditById(x.auditId); return (a && a.auditors && a.auditors[0]) || ''; }
function fcAuditor(c, x) { return (c.assign && c.assign[x.id]) || fcDefAuditor(x); }
function fcEntry(x, cid) { return (x.followups || []).find(function (e) { return e.c === cid; }); }
function fcScope(c) { return S.actions.filter(function (x) { return c.assign && c.assign[x.id] !== undefined; }); }
function fcPrevEntry(x, c) { var l = (x.followups || []).filter(function (e) { return e.c !== c.id && (e.d || '') < (c.end || '9999') ; }).sort(function (a, b) { return (b.d || '').localeCompare(a.d || ''); }); return l[0]; }
function fcHistoryHTML(x) {
  var l = (x.followups || []).slice().sort(function (a, b) { return (a.d || '').localeCompare(b.d || ''); });
  if (!l.length) return '';
  return '<div class="fc-hist"><b class="sm">Suivis successifs</b>' + l.map(function (e) {
    var c = fcCamp(e.c);
    return '<div><b>' + esc(c ? c.name : e.c) + '</b> \u00b7 ' + fmtDate(e.d) + ' \u00b7 ' + esc(userName(e.by)) + ' \u2014 ' + (FC_ST[e.s] || FC_ST[''])[0] + ' (\u00e9ch. ' + esc(dueLabel(e.due)) + ')' + (e.cm ? '<br><span class="muted">' + esc(e.cm) + '</span>' : '') + '</div>';
  }).join('') + '</div>';
}
function fcDefaultName() { var t = today(); return 'Suivi S' + (+t.slice(5, 7) <= 6 ? 1 : 2) + ' ' + t.slice(0, 4); }

function vCamp() {
  var c = FC_UI.id ? fcCamp(FC_UI.id) : null;
  return c ? vCampDetail(c) : vCampList();
}
function vCampList() {
  var h = pageHead('Campagnes de suivi', 'Suivi des plans d\'action par semestre ou trimestre : un auditeur en charge par action, un historique conserv\u00e9 pour chaque suivi.', canEdit() ? '<button type="button" class="bp" data-act="fc-new">+ Nouvelle campagne</button>' : '');
  var cs = S.campaigns.slice().sort(function (a, b) { return (b.start || '').localeCompare(a.start || ''); });
  if (!cs.length) return h + '<div class="card"><p class="empty">Aucune campagne. Cr\u00e9ez-en une : toutes les actions ouvertes y seront ajout\u00e9es avec l\'auditeur de l\'audit d\'origine.</p></div>';
  h += '<div class="card"><table class="tb"><thead><tr><th>Campagne</th><th>P\u00e9riode</th><th>Statut</th><th class="r">Actions</th><th>Avancement</th><th>Auditeurs</th></tr></thead><tbody>';
  cs.forEach(function (c) {
    var sc = fcScope(c), done = sc.filter(function (x) { return fcEntry(x, c.id); }).length, auds = {};
    sc.forEach(function (x) { auds[fcAuditor(c, x)] = 1; });
    h += '<tr class="fcrow" data-act="fc-open" data-id="' + c.id + '"><td><b>' + esc(c.name) + '</b></td><td class="sm">' + fmtDate(c.start) + ' \u2192 ' + fmtDate(c.end) + '</td><td>' + (c.status === 'closed' ? '<span class="st st-closed">Cl\u00f4tur\u00e9e</span>' : '<span class="st st-wip">Ouverte</span>') + '</td>' +
      '<td class="r">' + sc.length + '</td><td><div class="fc-bar"><i style="width:' + (sc.length ? Math.round(100 * done / sc.length) : 0) + '%"></i></div><small class="muted">' + done + ' / ' + sc.length + ' suivies</small></td><td>' + avatars(Object.keys(auds).filter(Boolean)) + '</td></tr>';
  });
  return h + '</tbody></table></div>';
}
function vCampDetail(c) {
  var ed = canEdit(), sc = fcScope(c), me = S.user ? S.user.id : '';
  var rows = sc.filter(function (x) {
    var au = fcAuditor(c, x), e = fcEntry(x, c.id), st = e ? e.s : '';
    if (FC_UI.aud === '__me') { if (au !== me) return false; } else if (FC_UI.aud && au !== FC_UI.aud) return false;
    if (FC_UI.st !== '' && FC_UI.st !== undefined && (FC_UI.st === 'todo' ? !!e : st !== FC_UI.st)) return false;
    return true;
  }).sort(function (a, b) { return (actionLevel(a) || 'z').localeCompare(actionLevel(b) || 'z') || (actionDue(a) || '').localeCompare(actionDue(b) || ''); });
  var cnt = { closed: 0, shifted: 0, open: 0, todo: 0 };
  sc.forEach(function (x) { var e = fcEntry(x, c.id); cnt[e ? e.s : 'todo']++; });
  var auds = []; sc.forEach(function (x) { var a = fcAuditor(c, x); if (a && auds.indexOf(a) < 0) auds.push(a); });
  var right = '<button type="button" class="bs" data-act="fc-back">\u2190 Campagnes</button>' + '<button type="button" class="bs" data-act="fc-xls">\u2913 Excel (action \u00e0 suivre)</button>' +
    (ed ? '<label class="bs file">\u2912 Importer le suivi<input type="file" accept=".xlsx,.xls" data-fcimport hidden></label><button type="button" class="bs" data-act="fc-addall" title="Ajouter les actions ouvertes qui ne sont pas dans la campagne">+ Actions manquantes</button><button type="button" class="bs" data-act="fc-edit">\u270e</button>' +
      '<button type="button" class="' + (c.status === 'open' ? 'bp' : 'bs') + '" data-act="fc-toggle">' + (c.status === 'open' ? 'Cl\u00f4turer la campagne' : 'Rouvrir') + '</button>' : '');
  var h = pageHead(esc(c.name) + ' ' + (c.status === 'closed' ? '<span class="st st-closed">Cl\u00f4tur\u00e9e</span>' : '<span class="st st-wip">Ouverte</span>'), fmtDate(c.start) + ' \u2192 ' + fmtDate(c.end) + ' \u00b7 ' + sc.length + ' action(s) \u00b7 un suivi peut \u00eatre corrig\u00e9 par l\'auditeur m\u00eame apr\u00e8s cl\u00f4ture', right);
  h += '<div class="kpis">' + kpi(cnt.todo, '\u00c0 suivre', 'orange') + kpi(cnt.closed, 'Cl\u00f4tur\u00e9es', 'done') + kpi(cnt.shifted, 'D\u00e9cal\u00e9es', 'orange') + kpi(cnt.open, 'En cours (inchang\u00e9es)', '') + '</div>';
  h += '<div class="card flt"><label>Auditeur<select data-fc="aud">' + opts([{ v: '__me', l: 'Mes actions' }].concat(auds.map(function (a) { return { v: a, l: userName(a) }; })), FC_UI.aud, 'Tous') + '</select></label>' +
    '<label>Suivi<select data-fc="st">' + opts([{ v: 'todo', l: '\u00c0 suivre' }, { v: 'closed', l: 'Cl\u00f4tur\u00e9es' }, { v: 'shifted', l: 'D\u00e9cal\u00e9es' }, { v: 'open', l: 'En cours' }], FC_UI.st, 'Tous') + '</select></label><span class="muted sm">' + rows.length + ' action(s) affich\u00e9e(s)</span></div>';
  h += '<div class="card"><div class="tbw"><table class="tb"><thead><tr><th style="width:30%">Action</th><th>Niveau</th><th>Owner</th><th>\u00c9ch\u00e9ance</th><th>Auditeur en charge</th><th>Suivi de la campagne</th><th></th></tr></thead><tbody>';
  if (!rows.length) h += '<tr><td colspan="7" class="empty">Aucune action pour ce filtre.</td></tr>';
  rows.forEach(function (x) {
    var e = fcEntry(x, c.id), a = auditById(x.auditId), prev = fcPrevEntry(x, c), au = fcAuditor(c, x), pc = prev ? fcCamp(prev.c) : null;
    h += '<tr><td>' + esc(x.title) + '<div class="muted sm">' + (a ? esc(a.title) : 'Legacy') + '</div>' + (prev ? '<div class="fc-prev"><b>' + esc(pc ? pc.name : '') + ' :</b> ' + esc(prev.cm || (FC_ST[prev.s] || [''])[0]) + '</div>' : '') + '</td>' +
      '<td>' + bLevel(actionLevel(x)) + '</td><td class="sm">' + esc(x.owner) + '</td><td class="nowrap sm">' + dueCell(x) + '</td>' +
      '<td>' + (ed ? '<select class="fc-sel" data-fcaud="' + x.id + '">' + opts(S.users.filter(function (u) { return u.role !== 'viewer'; }).map(function (u) { return { v: u.id, l: u.name }; }), au, '\u2014') + '</select>' : esc(userName(au))) + '</td>' +
      '<td><div class="fc-res"><span class="st ' + (FC_ST[e ? e.s : ''])[1] + '">' + (FC_ST[e ? e.s : ''])[0] + '</span>' + (e ? '<span class="cm">' + fmtDate(e.d) + ' \u00b7 ' + esc(e.cm || '') + '</span>' : '') + '</div></td>' +
      '<td class="r">' + (ed ? '<button type="button" class="ic" title="Saisir le suivi" data-act="fc-entry" data-id="' + x.id + '">\u270e</button>' : '') + '</td></tr>';
  });
  return h + '</tbody></table></div></div>';
}

function campForm(c) {
  var isNew = !c, cy = today().slice(0, 4);
  c = c || { id: uid('fc'), name: fcDefaultName(), start: today(), end: '', status: 'open', assign: {} };
  var body = '<form id="fm" class="fm"><label class="full">Nom<input name="name" value="' + esc(c.name) + '" required></label>' +
    '<label>D\u00e9but du suivi<input name="start" type="date" value="' + esc(c.start) + '" required></label><label>Fin pr\u00e9vue<input name="end" type="date" value="' + esc(c.end) + '"></label>' +
    (isNew ? '<label class="full inl"><input type="checkbox" name="closedRecent" checked> Inclure les actions cl\u00f4tur\u00e9es depuis la derni\u00e8re campagne</label><p class="muted sm full">Toutes les actions ouvertes sont ajout\u00e9es, avec l\'auditeur de l\'audit d\'origine (modifiable ensuite).</p>' : '') + '</form>';
  modal(isNew ? 'Nouvelle campagne de suivi' : 'Modifier la campagne', body, async function () {
    var f = $('fm'); if (!f.reportValidity()) return false;
    var fd = new FormData(f); c.name = fd.get('name').trim(); c.start = fd.get('start'); c.end = fd.get('end') || '';
    if (isNew) {
      var last = S.campaigns.map(function (z) { return z.end || z.start; }).sort().pop() || '';
      S.actions.forEach(function (x) {
        if (x.status === 'open' || (fd.get('closedRecent') && x.closedAt && x.closedAt > last)) c.assign[x.id] = fcDefAuditor(x);
      });
      FC_UI.id = c.id; FC_UI.aud = ''; FC_UI.st = '';
    }
    await Store.save('campaigns', c); toast(isNew ? 'Campagne cr\u00e9\u00e9e : ' + Object.keys(c.assign).length + ' action(s)' : 'Campagne enregistr\u00e9e'); render();
  }, isNew ? null : async function () {
    if (!confirm('Supprimer cette campagne ? Les suivis d\u00e9j\u00e0 saisis sur les actions sont conserv\u00e9s.')) return false;
    await Store.remove('campaigns', c.id); FC_UI.id = ''; toast('Campagne supprim\u00e9e'); render();
  });
}
function fcAddMissing() {
  var c = fcCamp(FC_UI.id); if (!c) return;
  var n = 0; S.actions.forEach(function (x) { if (x.status === 'open' && c.assign[x.id] === undefined) { c.assign[x.id] = fcDefAuditor(x); n++; } });
  busy(function () { return Store.save('campaigns', c); }); toast(n + ' action(s) ajout\u00e9e(s)'); render();
}

// Applique un suivi \u00e0 une action (statut, nouvelle \u00e9ch\u00e9ance, commentaire) et l'historise
function fcApply(c, x, s, closeDate, newDue, cm, by) {
  var old = normDue(x.due);
  if (s === 'closed') { x.status = 'closed'; x.closedAt = closeDate || today(); }
  else { if (x.status === 'closed') { x.status = 'open'; x.closedAt = ''; } }
  if (s === 'shifted' && newDue && newDue !== old) {
    if (!x.dueInitial) x.dueInitial = old;
    x.history = (x.history || []).concat([{ d: today(), from: old, to: newDue, c: cm || ('Suivi ' + c.name), by: userName(by) }]);
    x.due = newDue;
  }
  var e = { c: c.id, d: today(), by: by, s: s, due: normDue(x.due), cm: cm || '' };
  x.followups = (x.followups || []).filter(function (z) { return z.c !== c.id; }).concat([e]);
}
function fcEntryForm(c, x) {
  var e = fcEntry(x, c.id) || { s: '', cm: '' }, old = normDue(x.due);
  var body = '<form id="fm" class="fm"><div class="full"><b>' + esc(x.title) + '</b><div class="muted sm">Owner : ' + esc(x.owner) + ' \u00b7 \u00e9ch\u00e9ance actuelle ' + esc(dueLabel(x.due)) + ' \u00b7 auditeur : ' + esc(userName(fcAuditor(c, x))) + '</div></div>' +
    '<label>R\u00e9sultat du suivi<select name="s">' + opts([{ v: 'closed', l: 'Cl\u00f4tur\u00e9e' }, { v: 'shifted', l: 'D\u00e9cal\u00e9e (nouvelle \u00e9ch\u00e9ance)' }, { v: 'open', l: 'En cours, \u00e9ch\u00e9ance inchang\u00e9e' }], e.s, '\u2014 Choisir \u2014') + '</select></label>' +
    '<label id="fc-f1">Trimestre de cl\u00f4ture (YYYYQQ)<input name="cdate" value="' + esc(qOf(x.closedAt || today())) + '" placeholder="ex. 2026Q4"></label>' +
    '<label id="fc-f2">Nouvelle \u00e9ch\u00e9ance (YYYYQQ)<input name="ndue" value="' + (e.s === 'shifted' ? esc(normDue(x.due)) : '') + '" placeholder="ex. 2027Q2"></label>' +
    '<label class="full">Commentaire management<textarea name="cm" rows="3" placeholder="Explication du statut ou du d\u00e9calage">' + esc(e.cm || '') + '</textarea></label>' +
    '<div class="full">' + fcHistoryHTML(x) + '</div></form>';
  modal('Suivi : ' + c.name, body, async function () {
    var f = $('fm'), fd = new FormData(f), s = fd.get('s'), cm = (fd.get('cm') || '').trim();
    if (!s) { toast('Choisissez le r\u00e9sultat du suivi'); return false; }
    var nd = normDue(fd.get('ndue') || '');
    if (s === 'shifted') {
      if (!dueDate(nd)) { toast('Nouvelle \u00e9ch\u00e9ance invalide (format YYYYQQ, ex. 2027Q2)'); return false; }
      if (nd === old && !(fcEntry(x, c.id) || {}).s) { toast('La nouvelle \u00e9ch\u00e9ance doit diff\u00e9rer de l\'actuelle'); return false; }
      if (!cm) { toast('Le commentaire management est obligatoire pour un d\u00e9calage'); return false; }
    }
    var cq = normDue(fd.get('cdate') || ''), cdt = dueDate(cq);
    if (s === 'closed' && (!cdt || /^\d{4}-\d{2}-\d{2}$/.test(cq))) { toast('Trimestre de cl\u00f4ture invalide (format YYYYQQ, ex. 2026Q4)'); return false; }
    fcApply(c, x, s, cdt, nd, cm, fcAuditor(c, x));
    await Store.save('actions', x); toast('Suivi enregistr\u00e9'); render();
  });
  var sync = function () { var s = $('fm').s.value; $('fc-f1').style.display = s === 'closed' ? '' : 'none'; $('fc-f2').style.display = s === 'shifted' ? '' : 'none'; };
  $('fm').s.addEventListener('change', sync); sync();
}

// \u2500\u2500 Export / import Excel de la campagne
var FC_HEAD = ['ID action', 'Audit', 'Finding', 'Action', 'Niveau', 'Owner', 'E-mail owner', 'Auditeur en charge', '\u00c9ch\u00e9ance initiale', '\u00c9ch\u00e9ance actuelle', 'Suivi pr\u00e9c\u00e9dent', 'Statut du suivi (Cl\u00f4tur\u00e9e / D\u00e9cal\u00e9e / En cours)', 'Trimestre de cl\u00f4ture (YYYYQQ)', 'Nouvelle \u00e9ch\u00e9ance (YYYYQQ)', 'Commentaire management'];
function fcExport() {
  if (!xlReady()) return;
  var c = fcCamp(FC_UI.id); if (!c) return;
  var me = S.user ? S.user.id : '';
  var rows = fcScope(c).filter(function (x) { var au = fcAuditor(c, x); return !FC_UI.aud || (FC_UI.aud === '__me' ? au === me : au === FC_UI.aud); });
  var data = [FC_HEAD].concat(rows.map(function (x) {
    var a = auditById(x.auditId), f = a ? findFinding(x.auditId, x.findingId) : null, e = fcEntry(x, c.id), prev = fcPrevEntry(x, c);
    return [x.id, a ? a.title : 'Legacy', f ? f.code + ' ' + f.title : '', x.title, actionLevel(x) ? levelLabel(actionLevel(x)) : '', x.owner, x.ownerEmail, userName(fcAuditor(c, x)), dueLabel(actionInitial(x)), normDue(x.due),
      prev ? (fcCamp(prev.c) ? fcCamp(prev.c).name : '') + ' : ' + (prev.cm || (FC_ST[prev.s] || [''])[0]) : '', e ? ({ closed: 'Cl\u00f4tur\u00e9e', shifted: 'D\u00e9cal\u00e9e', open: 'En cours' })[e.s] : '', e && e.s === 'closed' ? qOf(x.closedAt) : '', e && e.s === 'shifted' ? normDue(x.due) : '', e ? e.cm : ''];
  }));
  var ws = XLSX.utils.aoa_to_sheet(data); ws['!cols'] = [{ wch: 12 }, { wch: 22 }, { wch: 28 }, { wch: 50 }, { wch: 12 }, { wch: 18 }, { wch: 26 }, { wch: 20 }, { wch: 12 }, { wch: 12 }, { wch: 40 }, { wch: 24 }, { wch: 14 }, { wch: 16 }, { wch: 50 }];
  var help = XLSX.utils.aoa_to_sheet([['Mode d\'emploi'], ['\u2022 Ne pas modifier la colonne \u00ab ID action \u00bb : elle sert \u00e0 retrouver l\'action \u00e0 l\'import.'], ['\u2022 Remplir : Statut du suivi (Cl\u00f4tur\u00e9e, D\u00e9cal\u00e9e ou En cours), Trimestre de cl\u00f4ture au format 2026Q4 (si cl\u00f4tur\u00e9e), Nouvelle \u00e9ch\u00e9ance au format 2027Q2 (obligatoire si d\u00e9cal\u00e9e), Commentaire management (obligatoire si d\u00e9cal\u00e9e).'], ['\u2022 Les lignes dont le statut est vide sont ignor\u00e9es.']]);
  var wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, 'Suivi'); XLSX.utils.book_append_sheet(wb, help, 'Aide');
  XLSX.writeFile(wb, c.name.replace(/[^A-Za-z0-9_-]+/g, '_') + '_' + today() + '.xlsx');
}
async function fcImport(file) {
  if (!xlReady()) return;
  var c = fcCamp(FC_UI.id); if (!c) return;
  var wb = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  var ws = wb.Sheets['Suivi'] || wb.Sheets[wb.SheetNames[0]];
  var rows = XLSX.utils.sheet_to_json(ws, { defval: '', raw: false, dateNF: 'yyyy-mm-dd' }), ok = 0, errs = [], skipped = 0;
  for (var i = 0; i < rows.length; i++) {
    var o = xlNorm(rows[i]), line = 'Ligne ' + (i + 2), id = xlGet(o, ['id_action'], 'id_action');
    var sv = xlGet(o, [], 'statut_du_suivi') || xlGet(o, ['statut']);
    if (!id && !sv) continue;
    var x = S.actions.find(function (z) { return z.id === id; });
    if (!x || c.assign[x.id] === undefined) { errs.push(line + ' : action inconnue ou hors campagne (ID ' + id + ')'); continue; }
    if (!sv) { skipped++; continue; }
    var sk = slug(sv), s = /^(cloturee?|closed|clos|done|fait|realisee?)$/.test(sk) ? 'closed' : /^(decalee?|shifted|reportee?|postponed)$/.test(sk) ? 'shifted' : /^(en_cours|open|ouverte?|inchangee?)$/.test(sk) ? 'open' : '';
    if (!s) { errs.push(line + ' : statut \u00ab ' + sv + ' \u00bb non reconnu'); continue; }
    var cm = xlGet(o, ['commentaire_management'], 'commentaire'), cd = xlGet(o, [], 'trimestre_de_cloture') || xlGet(o, [], 'date_de_cloture'), nd = normDue(xlGet(o, [], 'nouvelle_echeance'));
    var m1 = String(cd).match(/^(\d{4})-(\d{2})-(\d{2})/), m2 = String(cd).match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    var cdate = m1 ? m1[0] : m2 ? m2[3] + '-' + ('0' + m2[2]).slice(-2) + '-' + ('0' + m2[1]).slice(-2) : (/^\d{4}-?Q[1-4]$|^Q[1-4]-?\d{4}$/i.test(String(cd).trim()) ? dueDate(normDue(cd)) : '');
    if (s === 'closed' && !cdate) { errs.push(line + ' : trimestre de cl\u00f4ture manquant ou invalide (format YYYYQQ)'); continue; }
    if (s === 'shifted') {
      if (!dueDate(nd)) { errs.push(line + ' : nouvelle \u00e9ch\u00e9ance manquante ou invalide pour une action d\u00e9cal\u00e9e'); continue; }
      if (!cm) { errs.push(line + ' : commentaire management obligatoire pour un d\u00e9calage'); continue; }
    }
    fcApply(c, x, s, cdate, nd, cm, fcAuditor(c, x));
    await Store.save('actions', x); ok++;
  }
  render();
  modal('Import du suivi : ' + ok + ' mis \u00e0 jour', '<div class="sm">' + ok + ' action(s) mise(s) \u00e0 jour' + (skipped ? ', ' + skipped + ' ligne(s) sans statut ignor\u00e9e(s)' : '') + (errs.length ? ', <b>' + errs.length + ' erreur(s)</b> :' : '.') + '</div>' + (errs.length ? '<ul class="sm">' + errs.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul>' : ''), function () { });
}
