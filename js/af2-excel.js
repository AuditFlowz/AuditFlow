// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Import / export Excel des contrôles, tests (avec résultats) et findings
//  Modèle : onglets « Contrôles », « Tests », « Findings », « Listes », « Instructions »
//  L'import met à jour les éléments existants (même Control # / Test #)
//  et ajoute les nouveaux. Rien n'est supprimé.
// ═══════════════════════════════════════════════════════════════════

var XL_CTRL_HEAD = ['Processus', 'Sous-processus', 'Risk #', 'Risk description', 'Control #', 'Existant (Oui/Non)',
  'Control description', 'Owner', 'Type', 'Fréquence'];
var XL_TEST_HEAD = ['Test #', 'Description du test', 'Contrôles couverts (Control # séparés par ;)', 'Résultat (Pass/Fail)'];
var XL_FIND_HEAD = ['Finding #', 'Intitulé', 'Constat', 'Type (Design/Operating)', 'Niveau (High/Medium/Low)', 'Contrôles concernés (Control # séparés par ;)'];
var XL_RESULT = { pass: 'Pass', passed: 'Pass', reussi: 'Pass', ok: 'Pass', conforme: 'Pass', effectif: 'Pass', fail: 'Fail', failed: 'Fail', echec: 'Fail', ko: 'Fail', non_conforme: 'Fail', ineffectif: 'Fail' };
var XL_FTYPE = { design: 'design', conception: 'design', operating: 'operating', operating_effectiveness: 'operating', fonctionnement: 'operating', efficacite: 'operating', effectiveness: 'operating' };
var XL_LEVEL = { high: 'high', haut: 'high', eleve: 'high', elevee: 'high', critique: 'high', medium: 'medium', moyen: 'medium', moyenne: 'medium', low: 'low', faible: 'low', bas: 'low' };

function xlBar() {
  if (!canEdit()) return '';
  return '<div class="xlbar"><span class="xl-ic">X</span><span class="grow sm">Beaucoup de données ? Remplissez le modèle Excel (contrôles, tests avec résultat Pass/Fail, findings) puis importez-le. Ce qui est déjà saisi est inclus dans le modèle.</span>' +
    '<button type="button" class="bs sm" data-act="xl-template">⤓ Télécharger le modèle</button>' +
    '<label class="bs sm file">⤒ Importer le fichier<input type="file" accept=".xlsx,.xls" data-xlimport hidden></label></div>';
}
function xlReady() { if (typeof XLSX === 'undefined') { toast('Bibliothèque Excel non chargée : vérifiez la connexion puis rechargez la page'); return false; } return true; }

function xlTemplate(a, d) {
  if (!xlReady()) return;
  var ctrlRows = [XL_CTRL_HEAD].concat(d.controls.map(function (c) {
    var r = riskById(c.riskId);
    return [procName(c.processId), c.subProcess, r ? (r.ref || r.title) : '', c.riskDesc, c.code, c.existing ? 'Oui' : 'Non', c.desc, c.owner, c.ctype, c.freq];
  }));
  var codeOf = {}; d.controls.forEach(function (c) { codeOf[c.id] = c.code; });
  var testRows = [XL_TEST_HEAD].concat(d.tests.map(function (t) {
    return [t.code, t.desc, t.controlIds.map(function (id) { return codeOf[id]; }).filter(Boolean).join('; '), t.result || ''];
  }));
  var findRows = [XL_FIND_HEAD].concat(d.findings.map(function (f) {
    return [f.code, f.title, f.desc, ftypeLabel(f.type), levelLabel(f.level), f.controlIds.map(function (id) { return codeOf[id]; }).filter(Boolean).join('; ')];
  }));
  var procs = (a.processIds || []).map(procName);
  activeProcs().forEach(function (p) { if (procs.indexOf(p.name) < 0) procs.push(p.name); });
  var risks = sortedRisks().map(function (r) { return [r.ref || r.title, r.title]; });
  var n = Math.max(procs.length, risks.length, AF2.CTYPES.length, AF2.FREQS.length, 3);
  var lists = [['Processus', '', 'Risk #', 'Risque URD', '', 'Existant', '', 'Type', '', 'Fréquence', '', 'Résultat test', '', 'Type finding', '', 'Niveau finding']];
  for (var i = 0; i < n; i++) {
    lists.push([procs[i] || '', '', risks[i] ? risks[i][0] : '', risks[i] ? risks[i][1] : '', '', ['Oui', 'Non'][i] || '', '', AF2.CTYPES[i] || '', '', AF2.FREQS[i] || '', '', ['Pass', 'Fail'][i] || '', '', ['Design', 'Operating'][i] || '', '', ['High', 'Medium', 'Low'][i] || '']);
  }
  var help = [
    ['AuditFlow — modèle d\'import : contrôles, tests, résultats et findings'], [''],
    ['Mission : ' + a.title + ' (' + periodOf(a) + ')'], [''],
    ['Onglet « Contrôles » : une ligne par contrôle identifié en interview.'],
    ['  • Control # et Control description sont obligatoires.'],
    ['  • Processus, Risk #, Type et Fréquence doivent reprendre les valeurs de l\'onglet « Listes ».'],
    ['  • Existant = Non → contrôle à mettre en place (design) : il n\'est pas testé et remonte en finding.'],
    ['Onglet « Tests » : une ligne par test. Un test peut couvrir plusieurs contrôles (Control # séparés par ;).'],
    ['  • Résultat : Pass ou Fail (vide = pas encore testé ; une cellule vide à l\'import ne remplace pas un résultat déjà saisi).'],
    ['Onglet « Findings » : une ligne par finding.'],
    ['  • Finding # et Intitulé sont obligatoires. Type : Design ou Operating. Niveau : High, Medium ou Low (Medium si vide).'],
    ['  • Contrôles concernés : Control # séparés par ; (ils doivent exister dans l\'onglet « Contrôles » ou dans l\'outil).'],
    [''],
    ['À l\'import : un Control #, Test # ou Finding # déjà présent dans l\'outil est mis à jour, sinon il est ajouté.'],
    ['Rien n\'est supprimé : pour retirer un élément, utilisez la croix dans l\'outil.'],
    ['Les plans d\'action ne font pas partie de ce modèle : ils se saisissent dans l\'onglet Plans d\'action.']
  ];
  var wb = XLSX.utils.book_new();
  var add = function (rows, name, widths) {
    var ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = widths.map(function (w) { return { wch: w }; });
    if (rows[0].length > 1) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(rows.length - 1, 1), c: rows[0].length - 1 } }) };
    XLSX.utils.book_append_sheet(wb, ws, name);
  };
  add(ctrlRows, 'Contrôles', [26, 20, 10, 34, 12, 12, 48, 20, 14, 13]);
  add(testRows, 'Tests', [10, 60, 40, 16]);
  add(findRows, 'Findings', [11, 40, 60, 22, 22, 40]);
  add(lists, 'Listes', [34, 2, 10, 40, 2, 10, 2, 14, 2, 14, 2, 14, 2, 14, 2, 14]);
  add(help, 'Instructions', [110]);
  XLSX.writeFile(wb, 'AuditFlow_Controles_' + slug(a.title) + '.xlsx');
}

async function xlRead(file) {
  var buf = await file.arrayBuffer();
  var wb = XLSX.read(buf, { type: 'array' });
  var find = function (prefixes) {
    var n = wb.SheetNames.find(function (x) { var k = slug(x); return prefixes.some(function (p) { return k.indexOf(p) === 0; }); });
    return n ? XLSX.utils.sheet_to_json(wb.Sheets[n], { defval: '', raw: false }) : null;
  };
  var ctrls = find(['controle', 'control']);
  if (!ctrls && wb.SheetNames.length) ctrls = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { defval: '', raw: false });
  return { ctrls: ctrls || [], tests: find(['test']) || [], finds: find(['finding', 'constat']) || [] };
}

function xlNorm(row) { var o = {}; Object.keys(row).forEach(function (k) { o[slug(k)] = String(row[k] == null ? '' : row[k]).trim(); }); return o; }
function xlGet(o, names, prefix) {
  for (var i = 0; i < names.length; i++) if (o[names[i]] !== undefined) return o[names[i]];
  if (prefix) { var k = Object.keys(o).find(function (x) { return x.indexOf(prefix) === 0; }); if (k) return o[k]; }
  return '';
}
var XL_FREQ = { daily: 'Daily', quotidien: 'Daily', quotidienne: 'Daily', journalier: 'Daily', weekly: 'Weekly', hebdomadaire: 'Weekly',
  monthly: 'Monthly', mensuel: 'Monthly', mensuelle: 'Monthly', quarterly: 'Quarterly', trimestriel: 'Quarterly', trimestrielle: 'Quarterly',
  semi_annual: 'Semi-annual', semiannual: 'Semi-annual', semestriel: 'Semi-annual', semestrielle: 'Semi-annual', annual: 'Annual', yearly: 'Annual',
  annuel: 'Annual', annuelle: 'Annual', ad_hoc: 'Ad hoc', adhoc: 'Ad hoc', ponctuel: 'Ad hoc', ponctuelle: 'Ad hoc', a_l_evenement: 'Ad hoc' };
var XL_TYPE = { it: 'IT', automatique: 'IT', automated: 'IT', automatic: 'IT', applicatif: 'IT', it_dependent: 'IT Dependent', itdependent: 'IT Dependent',
  it_dependant: 'IT Dependent', semi_automatique: 'IT Dependent', manual: 'Manual', manuel: 'Manual', manuelle: 'Manual' };

function xlPrepare(a, d, ctrlRows, testRows, findRows) {
  findRows = findRows || [];
  var res = { ctrls: [], tests: [], finds: [], errors: [], warnings: [], newC: 0, updC: 0, newT: 0, updT: 0, newF: 0, updF: 0, nRes: 0 };
  var procBySlug = {}; activeProcs().forEach(function (p) { procBySlug[slug(p.name)] = p; });
  var riskFind = function (v) {
    if (!v) return null;
    var head = v.split(/\s+[–—-]\s+/)[0].trim().toLowerCase();
    return S.risks.find(function (r) { return r.ref && r.ref.toLowerCase() === head; }) ||
      S.risks.find(function (r) { return slug(r.title) === slug(v) || (r.ref && slug(r.ref) === slug(v)); }) || null;
  };
  var codeToId = {}; d.controls.forEach(function (c) { if (c.code) codeToId[c.code.trim().toLowerCase()] = c.id; });
  var seen = {};
  ctrlRows.forEach(function (raw, i) {
    var o = xlNorm(raw), line = 'Contrôles, ligne ' + (i + 2);
    var v = {
      proc: xlGet(o, ['processus', 'process']), sub: xlGet(o, ['sous_processus', 'sub_process', 'sous_process', 'subprocess']),
      risk: xlGet(o, ['risk', 'risk_ref', 'risque', 'risk_urd', 'risque_urd']), riskDesc: xlGet(o, ['risk_description', 'description_du_risque']),
      code: xlGet(o, ['control', 'control_ref', 'controle', 'control_id']), existing: xlGet(o, ['existant', 'existing', 'existing_control'], 'existant'),
      desc: xlGet(o, ['control_description', 'description_du_controle', 'description']), owner: xlGet(o, ['owner', 'control_owner']),
      type: xlGet(o, ['type', 'control_type']), freq: xlGet(o, ['frequence', 'frequency'])
    };
    if (!Object.keys(v).some(function (k) { return v[k]; })) return;
    var errs = [];
    var p = v.proc ? procBySlug[slug(v.proc)] : null;
    if (!v.proc) { if ((a.processIds || []).length === 1) p = procById(a.processIds[0]); else errs.push('processus manquant'); }
    else if (!p) errs.push('processus inconnu « ' + v.proc + ' »');
    var r = riskFind(v.risk);
    if (v.risk && !r) errs.push('Risk # inconnu « ' + v.risk + ' »');
    if (!v.desc) errs.push('Control description manquante');
    if (!v.code) errs.push('Control # manquant');
    var key = v.code.toLowerCase();
    if (v.code && seen[key]) errs.push('Control # « ' + v.code + ' » en double dans le fichier');
    var ex = v.existing.toLowerCase();
    var existing = !ex || /^(oui|o|yes|y|1|true|vrai|x)$/.test(ex);
    if (ex && !existing && !/^(non|n|no|0|false|faux)$/.test(ex)) errs.push('Existant doit valoir Oui ou Non');
    var ctype = v.type ? (XL_TYPE[slug(v.type)] || '') : '', freq = v.freq ? (XL_FREQ[slug(v.freq)] || '') : '';
    if (errs.length) { res.errors.push(line + ' : ' + errs.join(', ')); return; }
    if (v.type && !ctype) res.warnings.push(line + ' : type « ' + v.type + ' » non reconnu (laissé vide)');
    if (v.freq && !freq) res.warnings.push(line + ' : fréquence « ' + v.freq + ' » non reconnue (laissée vide)');
    seen[key] = 1;
    var id = codeToId[key];
    if (id) res.updC++; else { id = uid('c'); codeToId[key] = id; res.newC++; }
    res.ctrls.push({ id: id, data: { processId: p.id, subProcess: v.sub, riskId: r ? r.id : '', riskDesc: v.riskDesc, code: v.code, existing: existing, desc: v.desc, owner: v.owner, ctype: ctype, freq: freq } });
  });
  var testId = {}; d.tests.forEach(function (t) { if (t.code) testId[t.code.trim().toLowerCase()] = t.id; });
  var seenT = {};
  testRows.forEach(function (raw, i) {
    var o = xlNorm(raw), line = 'Tests, ligne ' + (i + 2);
    var code = xlGet(o, ['test', 'test_ref', 'test_id']), desc = xlGet(o, ['description_du_test', 'test_description', 'description']);
    var ctl = xlGet(o, ['controles_couverts', 'controls', 'controles', 'control'], 'controles_couverts');
    if (!code && !desc && !ctl) return;
    var errs = [];
    if (!code) errs.push('Test # manquant');
    if (!desc) errs.push('description manquante');
    if (code && seenT[code.toLowerCase()]) errs.push('Test # « ' + code + ' » en double dans le fichier');
    var codes = ctl.split(/[;,\n]+/).map(function (x) { return x.trim(); }).filter(Boolean);
    if (!codes.length) errs.push('aucun contrôle couvert');
    var ids = [], unknown = [];
    codes.forEach(function (c) { var id = codeToId[c.toLowerCase()]; if (id) { if (ids.indexOf(id) < 0) ids.push(id); } else unknown.push(c); });
    if (unknown.length) errs.push('Control # inconnu(s) : ' + unknown.join(', '));
    var rv = xlGet(o, ['resultat', 'result', 'resultat_pass_fail'], 'resultat'), result = rv ? (XL_RESULT[slug(rv)] || '') : '';
    if (rv && !result) res.warnings.push(line + ' : résultat « ' + rv + ' » non reconnu (attendu Pass ou Fail, laissé inchangé)');
    if (errs.length) { res.errors.push(line + ' : ' + errs.join(', ')); return; }
    seenT[code.toLowerCase()] = 1;
    var id = testId[code.toLowerCase()];
    if (id) res.updT++; else { id = uid('t'); res.newT++; }
    var td = { code: code, desc: desc, controlIds: ids }; if (result) { td.result = result; res.nRes++; }
    res.tests.push({ id: id, data: td });
  });
  var findId = {}; d.findings.forEach(function (f) { if (f.code) findId[f.code.trim().toLowerCase()] = f.id; });
  var seenF = {};
  findRows.forEach(function (raw, i) {
    var o = xlNorm(raw), line = 'Findings, ligne ' + (i + 2);
    var code = xlGet(o, ['finding', 'finding_ref', 'finding_id'], 'finding'), title = xlGet(o, ['intitule', 'titre', 'title', 'finding_title']);
    var desc = xlGet(o, ['constat', 'description', 'detail']), tv = xlGet(o, ['type'], 'type'), lv = xlGet(o, ['niveau', 'level', 'severity'], 'niveau');
    var ctl = xlGet(o, ['controles_concernes', 'controles', 'controls', 'control'], 'controles');
    if (!code && !title && !desc && !ctl) return;
    var errs = [];
    if (!code) errs.push('Finding # manquant');
    if (!title) errs.push('intitulé manquant');
    if (code && seenF[code.toLowerCase()]) errs.push('Finding # « ' + code + ' » en double dans le fichier');
    if (errs.length) { res.errors.push(line + ' : ' + errs.join(', ')); return; }
    var type = tv ? XL_FTYPE[slug(tv)] : 'operating', level = lv ? XL_LEVEL[slug(lv)] : 'medium';
    if (tv && !type) { res.warnings.push(line + ' : type « ' + tv + ' » non reconnu (Operating par défaut)'); type = 'operating'; }
    if (lv && !level) { res.warnings.push(line + ' : niveau « ' + lv + ' » non reconnu (Medium par défaut)'); level = 'medium'; }
    var ids = [], unknown = [];
    ctl.split(/[;,\n]+/).map(function (x) { return x.trim(); }).filter(Boolean).forEach(function (c) { var id = codeToId[c.toLowerCase()]; if (id) { if (ids.indexOf(id) < 0) ids.push(id); } else unknown.push(c); });
    if (unknown.length) res.warnings.push(line + ' : Control # inconnu(s) ignoré(s) : ' + unknown.join(', '));
    seenF[code.toLowerCase()] = 1;
    var id = findId[code.toLowerCase()];
    if (id) res.updF++; else { id = uid('f'); res.newF++; }
    res.finds.push({ id: id, data: { code: code, title: title, desc: desc, type: type, level: level, controlIds: ids } });
  });
  // Contrôles testés en Fail sans finding
  var finalTests = {};
  d.tests.forEach(function (t) { finalTests[t.id] = { controlIds: t.controlIds, result: t.result }; });
  res.tests.forEach(function (t) { var cur = finalTests[t.id] || {}; finalTests[t.id] = { controlIds: t.data.controlIds, result: t.data.result || cur.result || '' }; });
  var failIds = {};
  Object.keys(finalTests).forEach(function (k) { if (finalTests[k].result === 'Fail') finalTests[k].controlIds.forEach(function (c) { failIds[c] = 1; }); });
  var covered = {};
  d.findings.forEach(function (f) { if (!res.finds.some(function (x) { return x.id === f.id; })) f.controlIds.forEach(function (c) { covered[c] = 1; }); });
  res.finds.forEach(function (f) { f.data.controlIds.forEach(function (c) { covered[c] = 1; }); });
  Object.keys(failIds).forEach(function (cid) {
    if (covered[cid]) return;
    var c = res.ctrls.find(function (x) { return x.id === cid; }); var code = c ? c.data.code : ((d.controls.find(function (k) { return k.id === cid; }) || {}).code || cid);
    res.warnings.push('Contrôle ' + code + ' : test en Fail mais aucun finding associé');
  });
  res.tests.forEach(function (t) {
    t.data.controlIds.forEach(function (cid) {
      var c = res.ctrls.find(function (x) { return x.id === cid; });
      var ex = c ? c.data.existing : (d.controls.find(function (k) { return k.id === cid; }) || {}).existing;
      if (ex === false) res.warnings.push('Test ' + t.data.code + ' : couvre ' + (c ? c.data.code : cid) + ', déclaré non existant (à mettre en place)');
    });
  });
  return res;
}

function xlApply(d, res) {
  res.ctrls.forEach(function (x) {
    var c = d.controls.find(function (k) { return k.id === x.id; });
    if (c) Object.assign(c, x.data); else d.controls.push(normControl(Object.assign({ id: x.id }, x.data)));
  });
  res.tests.forEach(function (x) {
    var t = d.tests.find(function (k) { return k.id === x.id; });
    if (t) Object.assign(t, x.data); else d.tests.push(Object.assign({ id: x.id, result: '' }, x.data));
  });
  res.finds.forEach(function (x) {
    var f = d.findings.find(function (k) { return k.id === x.id; });
    if (f) Object.assign(f, x.data); else d.findings.push(Object.assign({ id: x.id }, x.data));
  });
}

function xlPreview(a, d, res, fileName) {
  var ok = res.ctrls.length + res.tests.length + res.finds.length;
  var list = function (arr, cls, title) {
    if (!arr.length) return '';
    return '<div class="xl-' + cls + '"><div class="xl-t">' + title + ' (' + arr.length + ')</div><ul>' + arr.slice(0, 50).map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') +
      (arr.length > 50 ? '<li>… et ' + (arr.length - 50) + ' autre(s)</li>' : '') + '</ul></div>';
  };
  var body = '<p class="sm muted">Fichier : <b>' + esc(fileName) + '</b></p>' +
    '<div class="kpis xl-k">' + kpi(res.newC, 'Contrôles ajoutés', 'done') + kpi(res.updC, 'Contrôles mis à jour', 'wip') + kpi(res.newT, 'Tests ajoutés', 'done') + kpi(res.updT, 'Tests mis à jour', 'wip') + kpi(res.nRes, 'Résultats Pass/Fail', 'done') + kpi(res.newF, 'Findings ajoutés', 'done') + kpi(res.updF, 'Findings mis à jour', 'wip') + '</div>' +
    list(res.errors, 'err', 'Lignes ignorées') + list(res.warnings, 'warn', 'Points d\'attention') +
    (ok ? '<p class="sm">Les lignes valides seront importées. Les contrôles et tests absents du fichier sont conservés.</p>' : '<p class="sm"><b>Aucune ligne valide à importer.</b> Corrigez le fichier puis réimportez-le.</p>');
  modal('Import Excel — vérification', body, async function () {
    if (!ok) return true;
    xlApply(d, res);
    await Store.saveAudit(a.id);
    toast(ok + ' ligne(s) importée(s)');
    render();
  });
  $('mok').textContent = ok ? 'Importer ' + ok + ' ligne(s)' : 'Fermer';
}

async function xlImport(a, d, file) {
  if (!xlReady()) return;
  var rows = await xlRead(file);
  if (!rows.ctrls.length && !rows.tests.length && !rows.finds.length) { toast('Fichier vide ou onglets « Contrôles » / « Tests » / « Findings » introuvables'); return; }
  xlPreview(a, d, xlPrepare(a, d, rows.ctrls, rows.tests, rows.finds), file.name);
}
