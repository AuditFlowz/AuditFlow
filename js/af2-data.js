// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Couche données
//  - Mode SharePoint : réutilise graph.js (MSAL, listItems, spUpsert…)
//    et crée automatiquement les listes AF2_* (la V1 n'est pas touchée)
//  - Mode démo : si config.js absent ou URL ?demo=1 → localStorage
// ═══════════════════════════════════════════════════════════════════

// ── Référentiels fixes ─────────────────────────────────────────────
var AF2 = {
  STEPS: ['Kick Off', 'Interviews', 'Work Program', 'Tests', 'Rapport', "Plans d'action"],
  STEP_STATUS: [
    { k: 'todo', l: 'Non démarré' },
    { k: 'wip',  l: 'En cours' },
    { k: 'done', l: 'Fait' }
  ],
  OPINIONS: [
    { k: 'unsatisfactory', l: 'Unsatisfactory',     c: 'op-uns' },
    { k: 'major',          l: 'Major Improvements', c: 'op-maj' },
    { k: 'some',           l: 'Some Improvements',  c: 'op-som' },
    { k: 'effective',      l: 'Effective',          c: 'op-eff' }
  ],
  PROB:   ['Rare', 'Unlikely', 'Possible', 'Certain'],      // 1..4
  IMPACT: ['Minor', 'Limited', 'Major', 'Severe'],          // 1..4
  TYPES:  ['Process', 'BU', 'Other']
};

// ── État applicatif ────────────────────────────────────────────────
var S = {
  mode: 'sp',            // 'sp' | 'demo'
  user: null,            // {name, email, role}
  users: [],             // [{id, name, email, role, initials}]
  risks: [],
  processes: [],
  plan: [],
  actions: [],
  auditData: {}          // auditId -> {steps:[6], controls:[]}
};

// ── Utilitaires ────────────────────────────────────────────────────
function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid(p) { return (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function jparse(s, fb) {
  if (s === null || s === undefined || s === '') return fb;
  if (typeof s === 'object') return s;
  try { return JSON.parse(s); } catch (e) { return fb; }
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function emptyAuditData() {
  return {
    steps: AF2.STEPS.map(function () { return { status: 'todo', docs: [], review: { comment: '', by: '', date: '', validated: false } }; }),
    controls: []
  };
}
function normAuditData(d) {
  var e = emptyAuditData();
  if (!d) return e;
  if (!Array.isArray(d.steps)) d.steps = e.steps;
  for (var i = 0; i < 6; i++) {
    if (!d.steps[i]) d.steps[i] = e.steps[i];
    if (!Array.isArray(d.steps[i].docs)) d.steps[i].docs = [];
    if (!d.steps[i].review) d.steps[i].review = e.steps[i].review;
  }
  if (!Array.isArray(d.controls)) d.controls = [];
  d.controls.forEach(function (c) { if (!Array.isArray(c.tests)) c.tests = []; });
  return d;
}

// ── Schémas SharePoint V2 (JSON en texte multi-lignes) ─────────────
var ML = { allowMultipleLines: true, textType: 'plain', linesForEditing: 6 };
var AF2_SCHEMAS = {
  AF2_Processes: [
    { name: 'af_id', text: {} }, { name: 'domain', text: {} }, { name: 'proc_name', text: {} },
    { name: 'archived', text: {} }
  ],
  AF2_Risks: [
    { name: 'af_id', text: {} }, { name: 'urd_ref', text: {} }, { name: 'risk_title', text: {} },
    { name: 'description', text: ML }, { name: 'risk_owner', text: {} },
    { name: 'gross_prob', number: {} }, { name: 'gross_impact', number: {} },
    { name: 'net_prob', number: {} }, { name: 'net_impact', number: {} },
    { name: 'process_ids_json', text: ML }, { name: 'comment', text: ML }
  ],
  AF2_AuditPlan: [
    { name: 'af_id', text: {} }, { name: 'audit_type', text: {} }, { name: 'audit_title', text: {} },
    { name: 'audit_year', number: {} }, { name: 'auditors_json', text: ML },
    { name: 'process_ids_json', text: ML }, { name: 'bu', text: {} }, { name: 'category', text: {} },
    { name: 'opinion', text: {} }, { name: 'manual_status', text: {} }, { name: 'v1_id', text: {} }
  ],
  AF2_AuditData: [
    { name: 'af_id', text: {} }, { name: 'steps_json', text: ML }, { name: 'controls_json', text: ML }
  ],
  AF2_Actions: [
    { name: 'af_id', text: {} }, { name: 'action_text', text: ML }, { name: 'owner', text: {} }, { name: 'due', text: {} },
    { name: 'action_status', text: {} }, { name: 'audit_id', text: {} },
    { name: 'control_ids_json', text: ML }, { name: 'comment', text: ML },
    { name: 'closed_at', text: {} }, { name: 'v1_id', text: {} }
  ],
  AF2_Config: [{ name: 'af_id', text: {} }, { name: 'value_json', text: ML }]
};

// Mappers objet ⇄ champs SharePoint
var MAP = {
  processes: {
    list: 'AF2_Processes',
    to: function (p) { return { Title: (p.name || '').slice(0, 250), domain: p.domain || '', proc_name: p.name, archived: p.archived ? 'true' : 'false' }; },
    from: function (f) { return { id: f.af_id, domain: f.domain || '', name: f.proc_name || f.Title || '', archived: f.archived === 'true' }; }
  },
  risks: {
    list: 'AF2_Risks',
    to: function (r) {
      return { Title: (r.title || '').slice(0, 250), urd_ref: r.ref || '', risk_title: r.title, description: r.description || '',
        risk_owner: r.owner || '', gross_prob: r.gross.p || null, gross_impact: r.gross.i || null,
        net_prob: r.net.p || null, net_impact: r.net.i || null,
        process_ids_json: JSON.stringify(r.processIds || []), comment: r.comment || '' };
    },
    from: function (f) {
      return { id: f.af_id, ref: f.urd_ref || '', title: f.risk_title || f.Title || '', description: f.description || '',
        owner: f.risk_owner || '', gross: { p: +f.gross_prob || 0, i: +f.gross_impact || 0 },
        net: { p: +f.net_prob || 0, i: +f.net_impact || 0 },
        processIds: jparse(f.process_ids_json, []), comment: f.comment || '' };
    }
  },
  plan: {
    list: 'AF2_AuditPlan',
    to: function (a) {
      return { Title: (a.title || '').slice(0, 250), audit_type: a.type, audit_title: a.title, audit_year: a.year,
        auditors_json: JSON.stringify(a.auditors || []), process_ids_json: JSON.stringify(a.processIds || []),
        bu: a.bu || '', category: a.category || '', opinion: a.opinion || '', manual_status: a.manualStatus || '',
        v1_id: a.v1Id || '' };
    },
    from: function (f) {
      return { id: f.af_id, type: f.audit_type || 'Process', title: f.audit_title || f.Title || '',
        year: +f.audit_year || new Date().getFullYear(), auditors: jparse(f.auditors_json, []),
        processIds: jparse(f.process_ids_json, []), bu: f.bu || '', category: f.category || '',
        opinion: f.opinion || '', manualStatus: f.manual_status || '', v1Id: f.v1_id || '' };
    }
  },
  actions: {
    list: 'AF2_Actions',
    to: function (a) {
      return { Title: (a.title || '').slice(0, 250), action_text: a.title || '', owner: a.owner || '', due: a.due || '', action_status: a.status || 'open',
        audit_id: a.auditId || '', control_ids_json: JSON.stringify(a.controlIds || []),
        comment: a.comment || '', closed_at: a.closedAt || '', v1_id: a.v1Id || '' };
    },
    from: function (f) {
      return { id: f.af_id, title: f.action_text || f.Title || '', owner: f.owner || '', due: f.due || '',
        status: f.action_status === 'closed' ? 'closed' : 'open', auditId: f.audit_id || '',
        controlIds: jparse(f.control_ids_json, []), comment: f.comment || '', closedAt: f.closed_at || '',
        v1Id: f.v1_id || '' };
    }
  }
};

// ═══════════════════════════════════════════════════════════════════
//  STORE — interface unique utilisée par les vues
// ═══════════════════════════════════════════════════════════════════
var Store = {
  init: async function () {
    var demo = /[?&]demo=1/.test(location.search) || typeof AUDITFLOW_CONFIG === 'undefined' || typeof listItems !== 'function';
    S.mode = demo ? 'demo' : 'sp';
    if (S.mode === 'sp') {
      Object.assign(LIST_SCHEMAS, AF2_SCHEMAS);   // getListId() créera les listes AF2_* à la volée
      await Store._spIdentify();
      await Store._spLoad();
    } else {
      Store._demoLoad();
    }
  },

  // ── Identification (Graph /me + AF_Users) ──
  _spIdentify: async function () {
    // Même logique que la V1 (app.js) : session Azure Static Web Apps, puis contrôle dans AF_Users
    var email = '', display = '';
    try {
      var res = await fetch('/.auth/me');
      var cp = res.ok ? (await res.json()).clientPrincipal : null;
      if (cp && cp.userDetails) email = cp.userDetails.toLowerCase();
    } catch (e) { /* hors SWA */ }
    if (!email) {
      var me = await graphCall('GET', '/me?$select=displayName,mail,userPrincipalName');
      email = (me.mail || me.userPrincipalName || '').toLowerCase(); display = me.displayName || '';
    }
    var token = await getGraphToken();
    if (!token) throw new Error('Token Microsoft Graph indisponible. Rechargez la page.');
    var raw = [];
    try { raw = await listItems('AF_Users'); } catch (e) { raw = []; }
    S.users = raw.map(function (r) {
      var f = r.fields;
      var name = f.name || f.Title || f.email || '';
      return { id: f.af_id || f.email, name: name, email: (f.email || '').toLowerCase(), role: f.role || 'viewer',
        initials: f.initials || initials(name), status: f.status || 'actif' };
    }).filter(function (u) { return u.status === 'actif'; });
    var u = S.users.find(function (x) { return x.email === email; });
    if (!u) throw new Error('ACCESS_DENIED:' + email);
    S.user = u;
    window.CU = { role: S.user.role, name: S.user.name, email: S.user.email };   // utilisé par spUpsert (blocage viewer)
  },

  _spLoad: async function () {
    var res = await Promise.all(['processes', 'risks', 'plan', 'actions'].map(function (k) {
      return listItems(MAP[k].list).catch(function (e) { console.warn('[AF2] load', k, e.message); return []; });
    }));
    ['processes', 'risks', 'plan', 'actions'].forEach(function (k, i) {
      S[k] = res[i].map(function (r) { return MAP[k].from(r.fields); }).filter(function (x) { return x.id; });
    });
    // Données d'audit : chargées toutes (nécessaires pour Risk Matrix et tableau de bord)
    var ad = [];
    try { ad = await listItems('AF2_AuditData'); } catch (e) { ad = []; }
    S.auditData = {};
    ad.forEach(function (r) {
      var f = r.fields;
      if (!f.af_id) return;
      S.auditData[f.af_id] = normAuditData({ steps: jparse(f.steps_json, null), controls: jparse(f.controls_json, []) });
    });
  },

  // ── Mode démo ──
  _demoLoad: function () {
    var raw = jparse(localStorage.getItem('AF2_DEMO'), null);
    if (!raw) raw = demoSeed();
    Object.assign(S, raw);
    Object.keys(S.auditData).forEach(function (k) { normAuditData(S.auditData[k]); });
    S.user = S.users[0];
  },
  _demoPersist: function () {
    localStorage.setItem('AF2_DEMO', JSON.stringify({ users: S.users, risks: S.risks, processes: S.processes,
      plan: S.plan, actions: S.actions, auditData: S.auditData }));
  },

  // ── Écritures ──
  save: async function (kind, obj) {
    var arr = S[kind];
    var i = arr.findIndex(function (x) { return x.id === obj.id; });
    if (i >= 0) arr[i] = obj; else arr.push(obj);
    if (S.mode === 'demo') return Store._demoPersist();
    await spUpsert(MAP[kind].list, obj.id, MAP[kind].to(obj));
  },
  remove: async function (kind, id) {
    S[kind] = S[kind].filter(function (x) { return x.id !== id; });
    if (S.mode === 'demo') return Store._demoPersist();
    await spDelete(MAP[kind].list, id);
  },
  getAudit: function (id) {
    if (!S.auditData[id]) S.auditData[id] = emptyAuditData();
    return S.auditData[id];
  },
  saveAudit: async function (id) {
    var d = Store.getAudit(id);
    if (S.mode === 'demo') return Store._demoPersist();
    await spUpsert('AF2_AuditData', id, { Title: id, steps_json: JSON.stringify(d.steps), controls_json: JSON.stringify(d.controls) });
  },
  // Upload document → SharePoint /AuditFlow/Audits/{année}/{audit}/{nn étape}/
  uploadDoc: async function (audit, stepIdx, file) {
    if (S.mode === 'demo') {
      return { id: uid('doc'), name: file.name, url: '', by: S.user.name, date: today() };
    }
    var folder = ['AuditFlow', 'Audits', String(audit.year), _slugifyForSharePoint(audit.title),
      (stepIdx + 1) + ' - ' + _slugifyForSharePoint(AF2.STEPS[stepIdx])];
    await _ensureFolderPath(folder);
    var item = await uploadFileToSharePoint(folder.join('/'), file.name, file);
    return { id: uid('doc'), name: file.name, url: item.webUrl, itemId: item.id, by: S.user.name, date: today() };
  },
  deleteDoc: async function (doc) {
    if (S.mode === 'demo' || !doc.itemId) return;
    try { var driveId = await getDriveId(); await graphCall('DELETE', '/drives/' + driveId + '/items/' + doc.itemId); }
    catch (e) { console.warn('[AF2] delete doc', e.message); }
  }
};

function initials(n) { return (n || '?').split(/[\s.]+/).filter(Boolean).map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2); }
function today() { return new Date().toISOString().slice(0, 10); }

// ═══════════════════════════════════════════════════════════════════
//  RÈGLES MÉTIER (calculées, jamais saisies)
// ═══════════════════════════════════════════════════════════════════

// Statut d'un audit à partir des 6 étapes
function auditStatus(a) {
  if (a.type === 'Other') return a.manualStatus || 'todo';
  var d = S.auditData[a.id];
  if (!d) return 'todo';
  var st = d.steps.map(function (s) { return s.status; });
  if (st.every(function (x) { return x === 'done'; })) return 'done';
  if (st.some(function (x) { return x !== 'todo'; })) return 'wip';
  return 'todo';
}
function statusLabel(k) { var s = AF2.STEP_STATUS.find(function (x) { return x.k === k; }); return s ? s.l : k; }
function opinionOf(k) { return AF2.OPINIONS.find(function (o) { return o.k === k; }) || null; }

function actionsForControl(ctrlId) {
  return S.actions.filter(function (a) { return (a.controlIds || []).indexOf(ctrlId) >= 0; });
}
// Couleur d'un contrôle : red = action ouverte · green = testé sans action ouverte · grey = non testé
function controlState(c) {
  var acts = actionsForControl(c.id);
  var open = acts.filter(function (a) { return a.status === 'open'; }).length;
  var tested = c.tests.length && c.tests.every(function (t) { return t.result === 'Pass' || t.result === 'Fail'; });
  var anyFail = c.tests.some(function (t) { return t.result === 'Fail'; });
  var state = open ? 'red' : (tested || (anyFail && acts.length) ? 'green' : 'grey');
  return { state: state, open: open, total: acts.length, failNoAction: anyFail && !acts.length };
}

// Contrôles d'un risque : uniquement audits de type Process, dont un process est rattaché au risque
// latestOnly = pour chaque process, ne garder que l'audit le plus récent
function controlsForRisk(risk, latestOnly) {
  var procs = risk.processIds || [];
  var audits = S.plan.filter(function (a) {
    return a.type === 'Process' && (a.processIds || []).some(function (p) { return procs.indexOf(p) >= 0; });
  });
  if (latestOnly) {
    var keep = {};
    audits.forEach(function (a) {
      (a.processIds || []).forEach(function (p) {
        if (procs.indexOf(p) < 0) return;
        if (!keep[p] || keep[p].year < a.year) keep[p] = a;
      });
    });
    var ids = {};
    Object.keys(keep).forEach(function (p) { ids[keep[p].id] = true; });
    audits = audits.filter(function (a) { return ids[a.id]; });
  }
  var out = [];
  audits.forEach(function (a) {
    var d = S.auditData[a.id];
    if (!d) return;
    d.controls.forEach(function (c) { out.push({ audit: a, control: c, st: controlState(c) }); });
  });
  return out;
}

function riskScore(x) { return (x && x.p && x.i) ? x.p * x.i : 0; }
function riskLevel(score) {
  if (!score) return { k: 'na', l: '—' };
  if (score >= 12) return { k: 'crit', l: 'Critique' };
  if (score >= 8) return { k: 'high', l: 'Élevé' };
  if (score >= 4) return { k: 'mod', l: 'Modéré' };
  return { k: 'low', l: 'Faible' };
}

// Index global des contrôles (pour rattacher une action legacy)
function allControls() {
  var out = [];
  S.plan.forEach(function (a) {
    var d = S.auditData[a.id];
    if (!d) return;
    d.controls.forEach(function (c) { out.push({ audit: a, control: c }); });
  });
  return out;
}
function findControl(id) { return allControls().find(function (x) { return x.control.id === id; }) || null; }

// ═══════════════════════════════════════════════════════════════════
//  REPRISE V1 → V2 (lecture seule sur les listes AF_*)
// ═══════════════════════════════════════════════════════════════════
// Correspondance des 10 étapes V1 vers les 6 étapes V2
//  V1: 0 Scope · 1 WP · 2 Kick Off · 3 ITW · 4 Flowcharts · 5 Testings · 6 Report · 7 Restitution · 8 Mgt Resp · 9 Exec
var V1_TO_V2_STEP = { 0: 0, 2: 0, 3: 1, 4: 1, 1: 2, 5: 3, 6: 4, 7: 4, 9: 4, 8: 5 };
var V2_FROM_V1 = [[0, 2], [3, 4], [1], [5], [6, 7, 9], [8]];

var Migration = {
  // Lit la V1 et construit le jeu V2 sans rien écrire
  prepare: async function () {
    var L = async function (n) { try { return (await listItems(n)).map(function (r) { return r.fields; }); } catch (e) { return []; } };
    var v1 = {
      proc: await L('AF_Processes'), risks: await L('AF_RiskUniverse'), plan: await L('AF_AuditPlan'),
      data: await L('AF_AuditData'), actions: await L('AF_Actions')
    };
    var out = { processes: [], risks: [], plan: [], auditData: {}, actions: [], warnings: [] };
    var unknownAud = {};
    var mapAuditor = function (code) {
      if (S.users.some(function (u) { return u.id === code; })) return code;
      var c = String(code || '').toLowerCase();
      var m = S.users.filter(function (u) { return (u.initials || '').toLowerCase() === c || (u.email || '').split('@')[0] === c; });
      if (m.length) return m[0].id;
      unknownAud[code] = 1; return code;
    };

    // Process
    v1.proc.forEach(function (f) {
      if (!f.af_id) return;
      out.processes.push({ id: f.af_id, domain: f.dom || '', name: f.proc || f.Title || '', archived: !!f.archived });
    });
    // Risques Groupe (niveau 'group') — la cotation V1 est reprise en NET (URD) ; le brut est à saisir
    var groupRisks = v1.risks.filter(function (f) { return f.af_id && (f.level || 'group') === 'group'; });
    groupRisks.forEach(function (f) {
      var p = AF2.PROB.indexOf(f.probability) + 1, i = AF2.IMPACT.indexOf(f.impact) + 1;
      var procIds = v1.proc.filter(function (pf) { return jparse(pf.risk_refs_json, []).indexOf(f.af_id) >= 0; }).map(function (pf) { return pf.af_id; });
      // Les risques opérationnels enfants rattachés à des process remontent au risque Groupe
      v1.risks.filter(function (c) { return c.parent_id === f.af_id; }).forEach(function (c) {
        v1.proc.forEach(function (pf) {
          if (jparse(pf.risk_refs_json, []).indexOf(c.af_id) >= 0 && procIds.indexOf(pf.af_id) < 0) procIds.push(pf.af_id);
        });
      });
      out.risks.push({ id: f.af_id, ref: '', title: f.risk_title || f.Title || '', description: f.description || '',
        owner: '', gross: { p: 0, i: 0 }, net: { p: p > 0 ? p : 0, i: i > 0 ? i : 0 }, processIds: procIds, comment: '' });
    });

    // Plan + données d'audit
    var dataById = {};
    v1.data.forEach(function (f) { if (f.af_id) dataById[f.af_id] = f; });
    var findingCtrl = {};   // findingId -> [controlIds]
    v1.plan.forEach(function (f) {
      if (!f.af_id) return;
      var df = dataById[f.af_id] || {};
      var maturity = jparse(df.maturity_json, null);
      var procIds = jparse(f.process_ids_json, null);
      if (!Array.isArray(procIds) || !procIds.length) procIds = f.process_id ? [f.process_id] : [];
      var bu = [f.entite, (jparse(f.pays, []) || []).join(', ')].filter(Boolean).join(' – ');
      var a = { id: f.af_id, v1Id: f.af_id, type: AF2.TYPES.indexOf(f.type) >= 0 ? f.type : 'Other',
        title: f.titre || f.Title || '', year: parseInt(f.annee) || new Date().getFullYear(),
        auditors: (jparse(f.auditeurs, []) || []).map(mapAuditor).filter(function (v, i, arr) { return arr.indexOf(v) === i; }), processIds: procIds, bu: bu, category: f.categorie || '',
        opinion: maturity && maturity.level ? maturity.level : '', manualStatus: '' };
      // Statut V1 : "Clôturé" / "En cours|n" / step_num
      var statut = f.statut || 'Planifié', base = statut.split('|')[0];
      var cur = statut.indexOf('|') > 0 ? parseInt(statut.split('|')[1]) : (f.step_num != null ? parseInt(f.step_num) : (base === 'En cours' ? 0 : -1));
      var closed = base === 'Clôturé' || base === 'Fait';
      if (a.type === 'Other') a.manualStatus = closed ? 'done' : (base === 'Planifié' ? 'todo' : 'wip');
      out.plan.push(a);

      var d = emptyAuditData();
      var stepStates = jparse(df.step_states_json, {}) || {};
      V2_FROM_V1.forEach(function (olds, i) {
        if (closed) { d.steps[i].status = 'done'; }
        else if (cur >= 0) {
          var allBefore = olds.every(function (o) { return o < cur; });
          var touches = olds.some(function (o) { return o <= cur; });
          d.steps[i].status = allBefore ? 'done' : (touches ? 'wip' : 'todo');
        }
        olds.forEach(function (o) {
          var ss = stepStates[o];
          if (ss && ss.status === 'reviewed') {
            d.steps[i].review = { comment: (d.steps[i].review.comment || ''), by: ss.reviewedBy || '', date: (ss.reviewedAt || '').slice(0, 10), validated: true };
          }
        });
      });
      // Documents
      (jparse(df.docs_json, []) || []).forEach(function (doc) {
        var s = V1_TO_V2_STEP[doc.step];
        if (s === undefined) s = 0;
        d.steps[s].docs.push({ id: doc.id || uid('doc'), name: doc.name, url: doc.url || '', itemId: doc.itemId || '',
          by: doc.uploadedBy || '', date: (doc.uploadedAt || '').slice(0, 10) });
      });
      // Contrôles (audits Process : controls[4]) avec résultat de test
      var ctrls = (jparse(df.controls_json, {}) || {})[4] || [];
      ctrls.forEach(function (c, k) {
        var owner = typeof c.owner === 'object' && c.owner ? (c.owner.name || c.owner.email || '') : (c.owner || '');
        d.controls.push({ id: c.id || uid('c'), code: c.code || ('C' + (k + 1)), desc: [c.name, c.description].filter(function (x) { return x && x !== 'Contrôle à décrire'; }).join(' — '),
          owner: owner, tests: [{ id: uid('t'), code: 'T' + (k + 1), desc: c.testProcedure || c.testNature || '',
            result: c.finalized ? (c.result === 'pass' ? 'Pass' : (c.result === 'fail' ? 'Fail' : '')) : '' }] });
      });
      // Audits BU : tests du work program BU → contrôles
      var wpb = jparse(df.work_program_bu_json, { processes: [] }) || { processes: [] };
      (wpb.processes || []).forEach(function (wpp) {
        (wpp.tests || []).forEach(function (t, k) {
          d.controls.push({ id: t.id || uid('c'), code: t.code || ('BU' + (k + 1)), desc: t.statement || '',
            owner: (wpp.owners || []).map(function (o) { return o.name; }).join(', '),
            tests: [{ id: uid('t'), code: t.code || ('T' + (k + 1)), desc: t.objective || '', result: '' }] });
        });
      });
      out.auditData[a.id] = d;
      (jparse(df.findings_json, []) || []).forEach(function (fd) { findingCtrl[fd.id] = fd.controlIds || []; });
      // Actions issues des réponses management non encore poussées
      (jparse(df.mgt_resp_json, []) || []).forEach(function (mr) {
        if (mr.pushed) return;
        (mr.actions || []).forEach(function (ac) {
          if (!ac.action) return;
          out.actions.push({ id: ac.id || uid('ac'), v1Id: ac.id || '', title: ac.action, owner: ac.owner || '',
            due: (ac.year || '') + (ac.quarter ? '-' + ac.quarter : ''), status: 'open', auditId: a.id,
            controlIds: findingCtrl[mr.findingId] || [], comment: 'Repris de V1 (réponse management)', closedAt: '' });
        });
      });
    });

    // Actions V1
    var titleToId = {};
    out.plan.forEach(function (a) { titleToId[(a.title || '').toLowerCase()] = a.id; });
    v1.actions.forEach(function (f) {
      if (!f.af_id) return;
      if (out.actions.some(function (x) { return x.id === f.af_id; })) return;
      var auditId = f.audit_id || titleToId[(f.audit || '').toLowerCase()] || '';
      var st = (f.status || '').toLowerCase();
      var closed = /fait|clôtur|clotur|done|implement|termin/.test(st);
      out.actions.push({ id: f.af_id, v1Id: f.af_id, title: f.Title || f.finding_title || '', owner: f.owner_name || f.resp || '',
        due: (f.year || '') + (f.quarter ? '-' + f.quarter : ''), status: closed ? 'closed' : 'open', auditId: auditId,
        controlIds: f.finding_id ? (findingCtrl[f.finding_id] || []) : [],
        comment: [f.audit && !auditId ? 'Audit V1 : ' + f.audit : '', f.follow_up_notes || ''].filter(Boolean).join(' · '),
        closedAt: closed ? (f.follow_up_date || '') : '' });
    });
    if (Object.keys(unknownAud).length) out.warnings.push('Auditeurs V1 non reconnus dans AF_Users : ' + Object.keys(unknownAud).join(', ') + ' — à réaffecter dans les missions.');
    if (!groupRisks.length) out.warnings.push('Aucun risque de niveau Groupe trouvé dans AF_RiskUniverse : les 14 risques URD seront à créer.');
    out.warnings.push('Le risque brut n\'existe pas en V1 : il sera à saisir pour chaque risque.');
    return out;
  },

  run: async function (prep, onProgress) {
    var tasks = [];
    prep.processes.forEach(function (x) { tasks.push(['processes', x]); });
    prep.risks.forEach(function (x) { tasks.push(['risks', x]); });
    prep.plan.forEach(function (x) { tasks.push(['plan', x]); });
    prep.actions.forEach(function (x) { tasks.push(['actions', x]); });
    Object.keys(prep.auditData).forEach(function (k) { tasks.push(['audit', k]); });
    for (var i = 0; i < tasks.length; i++) {
      var t = tasks[i];
      if (t[0] === 'audit') { S.auditData[t[1]] = normAuditData(prep.auditData[t[1]]); await Store.saveAudit(t[1]); }
      else await Store.save(t[0], t[1]);
      if (onProgress) onProgress(i + 1, tasks.length);
    }
    if (S.mode === 'sp') await spUpsert('AF2_Config', 'migration', { Title: 'migration', value_json: JSON.stringify({ date: new Date().toISOString(), by: S.user.name }) });
  }
};

// ═══════════════════════════════════════════════════════════════════
//  JEU DE DÉMONSTRATION (mode démo uniquement)
// ═══════════════════════════════════════════════════════════════════
function demoSeed() {
  var users = [
    { id: 'pm', name: 'Philippe Massard', email: 'demo@local', role: 'admin', initials: 'PM' },
    { id: 'ne', name: 'Nisrine Echah', email: 'ne@local', role: 'auditeur', initials: 'NE' },
    { id: 'am', name: 'Alfred Marie Mane', email: 'am@local', role: 'auditeur', initials: 'AM' }
  ];
  var processes = [
    { id: 'p1', domain: 'Support', name: 'Treasury & Cash' }, { id: 'p2', domain: 'Deployment', name: 'SaaS Deployment' },
    { id: 'p3', domain: 'Support', name: 'Cybersecurity & Data' }, { id: 'p4', domain: 'Governance', name: 'Acquisitions & Integration' },
    { id: 'p5', domain: 'Support', name: 'Finance - Accounting' }, { id: 'p6', domain: 'Distribution', name: 'Customer Success' }
  ];
  var risks = [
    { id: 'r1', ref: 'R01', title: 'Cybersécurité', owner: 'CISO', gross: { p: 4, i: 4 }, net: { p: 3, i: 4 }, processIds: ['p3'] },
    { id: 'r2', ref: 'R02', title: 'Intégration post-acquisition', owner: 'CEO', gross: { p: 4, i: 4 }, net: { p: 3, i: 4 }, processIds: ['p4'] },
    { id: 'r3', ref: 'R03', title: 'Risques financiers et de trésorerie', owner: 'CFO', gross: { p: 3, i: 3 }, net: { p: 2, i: 3 }, processIds: ['p1', 'p5'] },
    { id: 'r4', ref: 'R04', title: 'Transition SaaS', owner: 'COO', gross: { p: 3, i: 4 }, net: { p: 2, i: 4 }, processIds: ['p2'] },
    { id: 'r5', ref: 'R05', title: 'Satisfaction et rétention clients', owner: 'CCO', gross: { p: 3, i: 3 }, net: { p: 2, i: 3 }, processIds: ['p6'] },
    { id: 'r6', ref: 'R06', title: 'Intelligence artificielle', owner: 'CTO', gross: { p: 3, i: 3 }, net: { p: 3, i: 3 }, processIds: [] }
  ].map(function (r) { r.description = ''; r.comment = ''; return r; });
  var plan = [
    { id: 'a1', type: 'Process', title: 'Group Treasury 2026', year: 2026, auditors: ['ne'], processIds: ['p1'], bu: '', opinion: 'some' },
    { id: 'a2', type: 'Process', title: 'SaaS Deployment 2026', year: 2026, auditors: ['am'], processIds: ['p2'], bu: '', opinion: '' },
    { id: 'a3', type: 'BU', title: 'SBS India 2026', year: 2026, auditors: ['ne', 'am'], processIds: [], bu: 'SBS – India', opinion: '' },
    { id: 'a4', type: 'Process', title: 'Cybersecurity 2027', year: 2027, auditors: ['ne'], processIds: ['p3'], bu: '', opinion: '' },
    { id: 'a5', type: 'Other', title: 'URD – Facteurs de risques', year: 2026, auditors: ['pm'], processIds: [], bu: '', category: 'Risk Management', manualStatus: 'done', opinion: '' }
  ].map(function (a) { a.category = a.category || ''; a.manualStatus = a.manualStatus || ''; return a; });
  var d1 = emptyAuditData();
  d1.steps.forEach(function (s, i) { s.status = i < 5 ? 'done' : 'wip'; });
  d1.steps[4].review = { comment: 'Rapport revu, opinion confirmée.', by: 'Philippe Massard', date: '2026-10-15', validated: true };
  d1.controls = [
    { id: 'c1', code: 'TRE-01', desc: 'Rapprochements bancaires mensuels revus et signés', owner: 'Group Treasurer', tests: [{ id: 't1', code: 'T1', desc: 'Revue de 12 rapprochements', result: 'Pass' }] },
    { id: 'c2', code: 'TRE-02', desc: 'Double signature des paiements > 50 k€', owner: 'Group Treasurer', tests: [{ id: 't2', code: 'T2', desc: 'Échantillon de 25 paiements', result: 'Fail' }] },
    { id: 'c3', code: 'TRE-03', desc: 'Suivi et autorisation des garanties bancaires', owner: 'Treasury Manager', tests: [{ id: 't3', code: 'T3', desc: 'Revue du registre des garanties', result: 'Fail' }] }
  ];
  var d2 = emptyAuditData();
  d2.steps[0].status = 'done'; d2.steps[1].status = 'done'; d2.steps[2].status = 'wip';
  d2.controls = [{ id: 'c4', code: 'SAS-01', desc: 'Go-live validé par comité de déploiement', owner: 'Head of Delivery', tests: [{ id: 't4', code: 'T1', desc: 'Revue des PV de go-live', result: '' }] }];
  var actions = [
    { id: 'ac1', title: 'Paramétrer la double validation dans l\'outil de paiement', owner: 'Group Treasurer', due: '2027-Q1', status: 'open', auditId: 'a1', controlIds: ['c2'], comment: '', closedAt: '' },
    { id: 'ac2', title: 'Mettre en place un registre centralisé des garanties', owner: 'Treasury Manager', due: '2026-12', status: 'closed', auditId: 'a1', controlIds: ['c3'], comment: '', closedAt: '2026-11-30' },
    { id: 'ac3', title: 'Formaliser la politique de gestion des accès privilégiés', owner: 'CISO', due: '2026-Q4', status: 'open', auditId: '', controlIds: [], comment: 'Action legacy', closedAt: '' }
  ];
  return { users: users, processes: processes, risks: risks, plan: plan, actions: actions, auditData: { a1: d1, a2: d2 } };
}
