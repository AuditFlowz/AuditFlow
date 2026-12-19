// ═══════════════════════════════════════════════════════════════════
//  AuditFlow V2 — Couche données
//  - Mode SharePoint : réutilise graph.js (MSAL, listItems, spUpsert…)
//    listes AF2_* créées et complétées automatiquement (V1 jamais modifiée)
//  - Mode démo : URL ?demo=1 → données locales au navigateur
// ═══════════════════════════════════════════════════════════════════

var AF2 = {
  STEPS: ['Kick Off', 'Interviews', 'Work Program', 'Tests', 'Rapport', "Plans d'action"],
  STEP_STATUS: [{ k: 'todo', l: 'Non démarré' }, { k: 'wip', l: 'En cours' }, { k: 'done', l: 'Fait' }],
  OPINIONS: [
    { k: 'unsatisfactory', l: 'Unsatisfactory', c: 'op-uns' },
    { k: 'major', l: 'Major Improvements', c: 'op-maj' },
    { k: 'some', l: 'Some Improvements', c: 'op-som' },
    { k: 'effective', l: 'Effective', c: 'op-eff' }
  ],
  PROB: ['Rare', 'Unlikely', 'Possible', 'Certain'],
  IMPACT: ['Minor', 'Limited', 'Major', 'Severe'],
  TYPES: ['Process', 'BU', 'Other'],
  PERIODS: ['Q1', 'Q2', 'Q3', 'Q4'],
  CTYPES: ['IT', 'IT Dependent', 'Manual'],
  FREQS: ['Daily', 'Weekly', 'Monthly', 'Quarterly', 'Semi-annual', 'Annual', 'Ad hoc'],
  FTYPES: [{ k: 'design', l: 'Design' }, { k: 'operating', l: 'Operating effectiveness' }],
  LEVELS: [{ k: 'severe', l: 'Severe' }, { k: 'significant', l: 'Significant' }, { k: 'moderate', l: 'Moderate' }, { k: 'low', l: 'Low' }],
  // Maîtrise d'un contrôle : 3 couleurs + « à tester » (non encore évalué)
  CSTATE: { green: 'En place', orange: 'À renforcer', red: 'À mettre en place', todo: 'À tester' }
};

// Référentiel Audit Universe (domaines / process)
var PROCESS_REFERENTIAL = [
  ['Governance', 'Acquisitions'], ['Governance', 'External Factors / Corporate Sustainability'], ['Governance', 'Compliance'],
  ['Edition (Factory)', 'Products & Portfolio'], ['Edition (Factory)', 'Product Development'],
  ['Deployment & Support', 'Product Deployment'], ['Deployment & Support', 'Product Quality and Support'],
  ['Distribution', 'Marketing & Brand'], ['Distribution', 'Sales Enablement'], ['Distribution', 'Go-to-Market'],
  ['Distribution', 'Sales & Services'], ['Distribution', 'Customer Experience'], ['Distribution', 'Subscription & Renewal'],
  ['Support Functions', 'OTC'], ['Support Functions', 'Treasury & Tax'], ['Support Functions', 'Cybersecurity & Data Management'],
  ['Support Functions', 'Systems & Applications'], ['Support Functions', 'Infrastructures'], ['Support Functions', 'Talent Management'],
  ['Support Functions', 'Payroll & Benefits'], ['Support Functions', 'Budget/Forecast'], ['Support Functions', 'Accounting & Reporting'],
  ['Support Functions', 'Purchasing & Third Party']
];
var DOMAIN_ORDER = ['Governance', 'Edition (Factory)', 'Deployment & Support', 'Distribution', 'Support Functions'];

var S = { mode: 'sp', user: null, users: [], risks: [], processes: [], plan: [], actions: [], committees: [], buRepo: [], campaigns: [], onepagers: [], auditData: {} };

// ── Utilitaires ────────────────────────────────────────────────────
function esc(s) {
  if (s === null || s === undefined) return '';
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}
function uid(p) { return (p || 'id') + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
function jparse(s, fb) {
  if (s === null || s === undefined || s === '') return fb;
  if (typeof s === 'object') return s;
  try { return JSON.parse(s); } catch (e) { return fb; }
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function initials(n) { return (n || '?').split(/[\s.]+/).filter(Boolean).map(function (w) { return w[0]; }).join('').toUpperCase().slice(0, 2); }
function qOf(d) { var m = String(d || '').match(/^(\d{4})-(\d{2})/); return m ? m[1] + 'Q' + (Math.floor((+m[2] - 1) / 3) + 1) : ''; }
function today() { return new Date().toISOString().slice(0, 10); }
function slug(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
function isEmail(s) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s || '').trim()); }
function fmtDate(d) { if (!/^\d{4}-\d{2}-\d{2}$/.test(d || '')) return d || ''; var p = d.split('-'); return p[2] + '/' + p[1] + '/' + p[0]; }
// Échéance → date ISO de fin de période (accepte 2027-03-31, 2027-03, 2027-Q1, Q1 2027, 2027)
function dueDate(due) {
  var s = String(due || '').trim(), m;
  if ((m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/))) return s;
  if ((m = s.match(/^(\d{4})-(\d{1,2})$/))) { var d = new Date(Date.UTC(+m[1], +m[2], 0)); return d.toISOString().slice(0, 10); }
  if ((m = s.match(/^(\d{4})\s*-?\s*Q([1-4])$/i)) || (m = s.match(/^Q([1-4])\s*-?\s*(\d{4})$/i))) {
    var y = m[1].length === 4 ? +m[1] : +m[2], q = m[1].length === 4 ? +m[2] : +m[1];
    return new Date(Date.UTC(y, q * 3, 0)).toISOString().slice(0, 10);
  }
  // Format AuditFlow des plans d'action : YYYYQQ (ex. 2026Q3, 2026Q03, 202603)
  if ((m = s.match(/^(\d{4})\s*[-_/ ]?\s*Q?0?([1-4])$/i))) return new Date(Date.UTC(+m[1], +m[2] * 3, 0)).toISOString().slice(0, 10);
  if ((m = s.match(/^(\d{4})$/))) return m[1] + '-12-31';
  return '';
}
// Normalise une échéance trimestrielle en YYYYQQ (ex. 2026Q3) ; une date exacte est conservée
function normDue(due) {
  var s = String(due || '').trim(), m;
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  if ((m = s.match(/^(\d{4})\s*[-_/ ]?\s*Q?0?([1-4])$/i)) || (m = s.match(/^Q([1-4])\s*[-_/ ]?\s*(\d{4})$/i))) {
    var y = m[1].length === 4 ? m[1] : m[2], q = m[1].length === 4 ? m[2] : m[1];
    return y + 'Q' + q;
  }
  return s;
}
// Libellé d'échéance : 2026Q3 → « Q3 2026 », date → JJ/MM/AAAA
function dueLabel(due) {
  var n = normDue(due), m = n.match(/^(\d{4})Q([1-4])$/);
  if (m) return 'Q' + m[2] + ' ' + m[1];
  return fmtDate(n) || n;
}
function quarterEnd(y, q) { return new Date(Date.UTC(+y, +q * 3, 0)).toISOString().slice(0, 10); }
function quarterOf(iso) { if (!iso) return ''; return 'Q' + (Math.floor((+iso.slice(5, 7) - 1) / 3) + 1) + ' ' + iso.slice(0, 4); }

function emptyAuditData() {
  return {
    steps: AF2.STEPS.map(function () { return { status: 'todo', docs: [], review: { comment: '', by: '', date: '', validated: false } }; }),
    controls: [],   // {id, processId, subProcess, riskId, riskDesc, code, existing, desc, owner, ctype, freq}
    tests: [],      // {id, code, desc, controlIds:[], result}
    findings: []    // {id, code, title, desc, type, level, controlIds:[]}
  };
}
function normControl(c) {
  return Object.assign({ id: uid('c'), processId: '', subProcess: '', riskId: '', riskDesc: '', code: '', existing: true, desc: '', owner: '', ctype: '', freq: '', oos: false, oosReason: '', key: true }, c);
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
  if (!Array.isArray(d.tests)) d.tests = [];
  if (!Array.isArray(d.findings)) d.findings = [];
  d.controls = d.controls.map(function (c) {
    if (Array.isArray(c.tests)) {
      c.tests.forEach(function (t) { d.tests.push({ id: t.id || uid('t'), code: t.code || '', desc: t.desc || '', controlIds: [c.id], result: t.result || '' }); });
      delete c.tests;
    }
    return normControl(c);
  });
  d.tests.forEach(function (t) { if (!Array.isArray(t.controlIds)) t.controlIds = []; });
  d.findings.forEach(function (f) {
    if (!Array.isArray(f.controlIds)) f.controlIds = [];
    if (!f.type) f.type = 'operating';
    f.level = normLevel(f.level) || 'moderate';
  });
  return d;
}

// ── Schémas SharePoint V2 ──────────────────────────────────────────
var ML = { allowMultipleLines: true, textType: 'plain', linesForEditing: 6 };
var AF2_SCHEMAS = {
  AF2_Processes: [{ name: 'af_id', text: {} }, { name: 'domain', text: {} }, { name: 'proc_name', text: {} }, { name: 'archived', text: {} }],
  AF2_Risks: [
    { name: 'af_id', text: {} }, { name: 'urd_ref', text: {} }, { name: 'risk_title', text: {} }, { name: 'description', text: ML },
    { name: 'risk_owner', text: {} }, { name: 'gross_prob', number: {} }, { name: 'gross_impact', number: {} },
    { name: 'net_prob', number: {} }, { name: 'net_impact', number: {} }, { name: 'process_ids_json', text: ML }, { name: 'comment', text: ML }
  ],
  AF2_AuditPlan: [
    { name: 'af_id', text: {} }, { name: 'audit_type', text: {} }, { name: 'audit_title', text: {} }, { name: 'audit_year', number: {} },
    { name: 'period', text: {} }, { name: 'auditors_json', text: ML }, { name: 'process_ids_json', text: ML }, { name: 'bu', text: {} },
    { name: 'category', text: {} }, { name: 'opinion', text: {} }, { name: 'manual_status', text: {} }, { name: 'closed_at', text: {} }, { name: 'v1_id', text: {} }
  ],
  AF2_AuditData: [
    { name: 'af_id', text: {} }, { name: 'steps_json', text: ML }, { name: 'controls_json', text: ML },
    { name: 'tests_json', text: ML }, { name: 'findings_json', text: ML }
  ],
  AF2_Actions: [
    { name: 'af_id', text: {} }, { name: 'action_text', text: ML }, { name: 'owner', text: {} }, { name: 'owner_email', text: {} },
    { name: 'due', text: {} }, { name: 'action_status', text: {} }, { name: 'audit_id', text: {} }, { name: 'finding_id', text: {} },
    { name: 'level', text: {} }, { name: 'control_ids_json', text: ML }, { name: 'comment', text: ML }, { name: 'closed_at', text: {} },
    { name: 'reminders_json', text: ML }, { name: 'v1_id', text: {} }
  ],
  AF2_Config: [{ name: 'af_id', text: {} }, { name: 'value_json', text: ML }]
};

function t250(s) { return (s || '').slice(0, 250); }
var MAP = {
  processes: {
    list: 'AF2_Processes',
    to: function (p) { return { Title: t250(p.name), domain: p.domain || '', proc_name: p.name, archived: p.archived ? 'true' : 'false' }; },
    from: function (f) { return { id: f.af_id, domain: f.domain || '', name: f.proc_name || f.Title || '', archived: f.archived === 'true' }; }
  },
  risks: {
    list: 'AF2_Risks',
    to: function (r) {
      return { Title: t250(r.title), urd_ref: r.ref || '', risk_title: r.title, description: r.description || '', risk_owner: r.owner || '',
        gross_prob: r.gross.p || null, gross_impact: r.gross.i || null, net_prob: r.net.p || null, net_impact: r.net.i || null,
        process_ids_json: JSON.stringify(r.processIds || []), comment: r.comment || '' };
    },
    from: function (f) {
      return { id: f.af_id, ref: f.urd_ref || '', title: f.risk_title || f.Title || '', description: f.description || '', owner: f.risk_owner || '',
        gross: { p: +f.gross_prob || 0, i: +f.gross_impact || 0 }, net: { p: +f.net_prob || 0, i: +f.net_impact || 0 },
        processIds: jparse(f.process_ids_json, []), comment: f.comment || '' };
    }
  },
  plan: {
    list: 'AF2_AuditPlan',
    to: function (a) {
      return { Title: t250(a.title), audit_type: a.type, audit_title: a.title, audit_year: a.year, period: a.period || '',
        auditors_json: JSON.stringify(a.auditors || []), process_ids_json: JSON.stringify(a.processIds || []), bu: a.bu || '',
        category: a.category || '', opinion: a.opinion || '', manual_status: a.manualStatus || '', closed_at: a.closedAt || '', v1_id: a.v1Id || '' };
    },
    from: function (f) {
      return { id: f.af_id, type: f.audit_type || 'Process', title: f.audit_title || f.Title || '', year: +f.audit_year || new Date().getFullYear(),
        period: f.period || '', auditors: jparse(f.auditors_json, []), processIds: jparse(f.process_ids_json, []), bu: f.bu || '',
        category: f.category || '', opinion: f.opinion || '', manualStatus: f.manual_status || '', closedAt: f.closed_at || '', v1Id: f.v1_id || '' };
    }
  },
  committees: {
    list: 'AF2_Config',
    to: function (c) { return { Title: 'Comité ' + c.date, value_json: JSON.stringify({ kind: 'committee', date: c.date, label: c.label || '' }) }; },
    from: function (f) { var v = jparse(f.value_json, {}); return (v && v.kind === 'committee' && f.af_id && v.date) ? { id: f.af_id, date: v.date, label: v.label || '' } : null; }
  },
  // One-pager par audit : contenu modifié par l'auditeur (titre, scope, findings, actions, note) — stocké dans AF2_Config
  onepagers: {
    list: 'AF2_Config',
    to: function (o) { return { Title: 'One-pager ' + o.audit, value_json: JSON.stringify({ kind: 'onepager', audit: o.audit, title: o.title || '', scope: o.scope, opinion: o.opinion || '', note: o.note || '', f: o.f || {}, a: o.a || {} }) }; },
    from: function (f) { var v = jparse(f.value_json, {}); return (v && v.kind === 'onepager' && f.af_id && v.audit) ? { id: f.af_id, audit: v.audit, title: v.title || '', scope: Array.isArray(v.scope) ? v.scope : null, opinion: v.opinion || '', note: v.note || '', f: v.f || {}, a: v.a || {} } : null; }
  },
  // Campagnes de suivi des actions (par semestre / trimestre) — stockées dans AF2_Config
  campaigns: {
    list: 'AF2_Config',
    to: function (c) { return { Title: 'Suivi ' + c.name, value_json: JSON.stringify({ kind: 'followup', name: c.name, start: c.start, end: c.end, status: c.status, assign: c.assign || {} }) }; },
    from: function (f) { var v = jparse(f.value_json, {}); return (v && v.kind === 'followup' && f.af_id) ? { id: f.af_id, name: v.name || '', start: v.start || '', end: v.end || '', status: v.status === 'closed' ? 'closed' : 'open', assign: v.assign || {} } : null; }
  },
  // Référentiel de contrôles des audits de BU (programme commun) — stocké dans AF2_Config
  buRepo: {
    list: 'AF2_Config',
    to: function (c) { return { Title: 'BU ' + c.code, value_json: JSON.stringify({ kind: 'burepo', code: c.code, domain: c.domain, process: c.process, name: c.name || '', objective: c.objective, key: c.key ? 1 : 0 }) }; },
    from: function (f) { var v = jparse(f.value_json, {}); return (v && v.kind === 'burepo' && f.af_id && v.code) ? { id: f.af_id, code: v.code, domain: v.domain || '', process: v.process || '', name: v.name || '', objective: v.objective || '', key: !!v.key } : null; }
  },
  actions: {
    list: 'AF2_Actions',
    to: function (a) {
      return { Title: t250(a.title), action_text: a.title || '', owner: a.owner || '', owner_email: a.ownerEmail || '', due: a.due || '',
        action_status: a.status || 'open', audit_id: a.auditId || '', finding_id: a.findingId || '', level: a.level || '',
        control_ids_json: JSON.stringify(a.controlIds || []), comment: a.comment || '', closed_at: a.closedAt || '',
        reminders_json: JSON.stringify({ r: a.reminders || [], di: a.dueInitial || '', h: a.history || [], f: a.followups || [] }), v1_id: a.v1Id || '' };
    },
    from: function (f) {
      var o = { id: f.af_id, title: f.action_text || f.Title || '', owner: f.owner || '', ownerEmail: f.owner_email || '', due: f.due || '',
        status: f.action_status === 'closed' ? 'closed' : 'open', auditId: f.audit_id || '', findingId: f.finding_id || '', level: normLevel(f.level),
        controlIds: jparse(f.control_ids_json, []), comment: f.comment || '', closedAt: f.closed_at || '',
        reminders: [], v1Id: f.v1_id || '' };
      // reminders_json : ancien format = tableau de dates ; nouveau = { r: relances, di: échéance initiale, h: historique des décalages }
      var rj = jparse(f.reminders_json, []);
      if (Array.isArray(rj)) o.reminders = rj; else { o.reminders = rj.r || []; o.dueInitial = rj.di || ''; o.history = rj.h || []; o.followups = rj.f || []; }
      if (!o.dueInitial) o.dueInitial = o.due;
      if (!o.history) o.history = [];
      if (!o.followups) o.followups = [];
      return o;
    }
  }
};

// Ajoute les colonnes manquantes aux listes AF2_* déjà créées (évolutions de schéma)
var AF2_COLWARN = [];
async function ensureAF2Columns() {
  var siteId = await getSiteId();
  for (var name in AF2_SCHEMAS) {
    try {
      var listId = await getListId(name);
      var cols = await graphCall('GET', '/sites/' + siteId + '/lists/' + listId + '/columns?$top=200');
      var have = {}, byName = {};
      (cols.value || []).forEach(function (c) { have[c.name] = 1; have[c.displayName] = 1; byName[c.displayName] = c; byName[c.name] = c; });
      for (var i = 0; i < AF2_SCHEMAS[name].length; i++) {
        var col = AF2_SCHEMAS[name][i];
        if (!have[col.name]) { console.log('[AF2] Ajout colonne', name, col.name); await graphCall('POST', '/sites/' + siteId + '/lists/' + listId + '/columns', col); }
        else if (col.text && col.text.allowMultipleLines && byName[col.name] && byName[col.name].text && !byName[col.name].text.allowMultipleLines) {
          console.warn('[AF2] colonne à passer en texte multiligne', name, col.name);
          AF2_COLWARN.push(name + '.' + col.name);
        }
      }
    } catch (e) { console.warn('[AF2] colonnes', name, e.message); }
  }
}

// ═══════════════════════════════════════════════════════════════════
//  STORE
// ═══════════════════════════════════════════════════════════════════
// ── Utilisateurs : fusion des doublons de AF_Users (même e-mail ou même nom, hors casse/accents/ordre)
function normName(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
var ROLE_RANK = { admin: 3, auditeur: 2, viewer: 1 };
function dedupeUsers(list) {
  var parent = list.map(function (_, i) { return i; });
  function find(i) { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; }
  var seen = {};
  list.forEach(function (u, i) {
    var keys = [], n = normName(u.name).split(' ').sort().join(' ');
    if (u.email) keys.push('e:' + u.email);
    if (n) keys.push('n:' + n);
    keys.forEach(function (k) { if (seen[k] === undefined) seen[k] = i; else parent[find(i)] = find(seen[k]); });
  });
  var groups = {}, order = [];
  list.forEach(function (u, i) { var r = find(i); if (!groups[r]) { groups[r] = []; order.push(r); } groups[r].push(u); });
  var out = [], alias = {}, merged = [];
  order.forEach(function (r) {
    var gr = groups[r];
    if (gr.length === 1) { var one = Object.assign({}, gr[0]); one.emails = one.email ? [one.email] : []; out.push(one); return; }
    var best = gr.slice().sort(function (a, b) {
      return (ROLE_RANK[b.role] || 0) - (ROLE_RANK[a.role] || 0) || b.name.split(/\s+/).length - a.name.split(/\s+/).length || (/[A-Z]/.test(b.name) ? 1 : 0) - (/[A-Z]/.test(a.name) ? 1 : 0);
    })[0];
    var k = Object.assign({}, best), emails = [];
    gr.forEach(function (x) { if (x.email && emails.indexOf(x.email) < 0) emails.push(x.email); });
    k.emails = emails; k.email = k.email || emails[0] || '';
    gr.forEach(function (x) { if (x !== best) { alias[x.id] = k.id; if (x.email) alias[x.email] = k.id; } });
    merged.push(gr.map(function (x) { return x.name + (x.email ? ' <' + x.email + '>' : ''); }));
    out.push(k);
  });
  var possible = [];
  out.forEach(function (u) {
    var t = normName(u.name).split(' ');
    if (t.length !== 1) return;
    if (out.some(function (v) { return v !== u && normName(v.name).split(' ').indexOf(t[0]) >= 0; })) possible.push(u.name + (u.email ? ' <' + u.email + '>' : ''));
  });
  return { users: out, alias: alias, merged: merged, possible: possible };
}
function cleanErr(e) {
  var m = String((e && e.message) || e || '');
  if (m === 'Read-only') return 'votre rôle est en lecture seule';
  var j = m.match(/"message"\s*:\s*"([^"]+)"/);
  return (j ? j[1] : m).slice(0, 300);
}
async function af2Upsert(list, id, fields) {
  try { await _spUpsertOrThrow(list, id, fields); if (Store.err) { Store.err = ''; if (typeof render === 'function') render(); } }
  catch (e) { Store.err = 'Enregistrement impossible dans ' + list + ' : ' + cleanErr(e) + '. Vos dernières modifications ne sont pas sauvegardées.'; if (typeof render === 'function') render(); throw e; }
}
async function af2Delete(list, id) {
  try { var sp = await findSpItemId(list, id); if (sp) { await deleteItem(list, sp); delete _spIdCache[list + '::' + id]; } if (Store.err) { Store.err = ''; if (typeof render === 'function') render(); } }
  catch (e) { Store.err = 'Suppression impossible dans ' + list + ' : ' + cleanErr(e); if (typeof render === 'function') render(); throw e; }
}

var Store = {
  err: '',
  init: async function () {
    var demo = /[?&]demo=1/.test(location.search) || typeof AUDITFLOW_CONFIG === 'undefined' || typeof listItems !== 'function';
    S.mode = demo ? 'demo' : 'sp';
    if (S.mode === 'sp') {
      Object.assign(LIST_SCHEMAS, AF2_SCHEMAS);
      await Store._spIdentify();
      await ensureAF2Columns();
      await Store._spLoad();
      if (AF2_COLWARN.length && !Store.err) Store.err = 'Colonnes à repasser en « Plusieurs lignes de texte » dans SharePoint : ' + AF2_COLWARN.join(', ');
    } else Store._demoLoad();
  },
  _spIdentify: async function () {
    var email = '';
    try {
      var res = await fetch('/.auth/me');
      var cp = res.ok ? (await res.json()).clientPrincipal : null;
      if (cp && cp.userDetails) email = cp.userDetails.toLowerCase();
    } catch (e) { /* hors SWA */ }
    if (!email) {
      var me = await graphCall('GET', '/me?$select=displayName,mail,userPrincipalName');
      email = (me.mail || me.userPrincipalName || '').toLowerCase();
    }
    var token = await getGraphToken();
    if (!token) throw new Error('Token Microsoft Graph indisponible. Rechargez la page.');
    var raw = [];
    try { raw = await listItems('AF_Users'); } catch (e) { raw = []; }
    var all = raw.map(function (r) {
      var f = r.fields, name = f.name || f.Title || f.email || '';
      return { id: f.af_id || f.email, name: name, email: (f.email || '').toLowerCase(), role: f.role || 'viewer', initials: f.initials || initials(name), status: f.status || 'actif' };
    }).filter(function (u) { return u.status === 'actif'; });
    var dd = dedupeUsers(all);
    S.users = dd.users; S.userAlias = dd.alias; S.userDups = { merged: dd.merged, possible: dd.possible };
    var u = S.users.find(function (x) { return (x.emails || [x.email]).indexOf(email) >= 0; });
    if (!u) throw new Error('ACCESS_DENIED:' + email);
    S.user = u;
    window.CU = { role: u.role, name: u.name, email: u.email };
  },
  _spLoad: async function () {
    var keys = ['processes', 'risks', 'plan', 'actions'];
    var res = await Promise.all(keys.map(function (k) { return listItems(MAP[k].list).catch(function (e) { console.warn('[AF2] load', k, e.message); Store.err = 'Lecture impossible de ' + MAP[k].list + ' : ' + cleanErr(e); return []; }); }));
    keys.forEach(function (k, i) { S[k] = res[i].map(function (r) { return MAP[k].from(r.fields); }).filter(function (x) { return x.id; }); });
    S.committees = []; S.buRepo = []; S.campaigns = []; S.onepagers = [];
    try { var cf = await listItems('AF2_Config'); S.committees = cf.map(function (r) { return MAP.committees.from(r.fields); }).filter(Boolean); S.buRepo = cf.map(function (r) { return MAP.buRepo.from(r.fields); }).filter(Boolean); S.campaigns = cf.map(function (r) { return MAP.campaigns.from(r.fields); }).filter(Boolean); S.onepagers = cf.map(function (r) { return MAP.onepagers.from(r.fields); }).filter(Boolean); }
    catch (e) { console.warn('[AF2] config', e.message); }
    var al = S.userAlias || {};
    S.plan.forEach(function (a) { var sn = {}; a.auditors = (a.auditors || []).map(function (x) { return al[x] || x; }).filter(function (x) { return sn[x] ? false : (sn[x] = 1); }); });
    var ad = [];
    try { ad = await listItems('AF2_AuditData'); } catch (e) { ad = []; Store.err = 'Lecture impossible de AF2_AuditData : ' + cleanErr(e); }
    S.auditData = {};
    ad.forEach(function (r) {
      var f = r.fields;
      if (!f.af_id) return;
      S.auditData[f.af_id] = normAuditData({ steps: jparse(f.steps_json, null), controls: jparse(f.controls_json, []),
        tests: jparse(f.tests_json, []), findings: jparse(f.findings_json, []) });
    });
  },
  DEMO_KEY: 'AF2_DEMO_V7',
  _demoLoad: function () {
    var raw = jparse(localStorage.getItem(Store.DEMO_KEY), null) || demoSeed();
    Object.assign(S, raw);
    if (!raw.committees) { var cyr = new Date().getFullYear(); S.committees = [{ id: 'cm_d1', date: cyr + '-03-18', label: "Comité d'audit" }, { id: 'cm_d2', date: cyr + '-09-23', label: "Comité d'audit" }]; }
    if (!S.onepagers) S.onepagers = [];
    if (!raw.buRepo || (S.buRepo[0] && S.buRepo[0].name === undefined)) S.buRepo = buRepoSeed();
    S.actions.forEach(function (x) { x.level = normLevel(x.level); if (!x.dueInitial) x.dueInitial = x.due; if (!x.history) x.history = []; });
    demoShifts();
    if (!raw.campaigns) demoCampaigns();
    Object.keys(S.auditData).forEach(function (k) { normAuditData(S.auditData[k]); });
    S.user = S.users[0];
  },
  _demoPersist: function () {
    localStorage.setItem(Store.DEMO_KEY, JSON.stringify({ users: S.users, risks: S.risks, processes: S.processes, plan: S.plan, actions: S.actions, committees: S.committees, buRepo: S.buRepo, campaigns: S.campaigns, onepagers: S.onepagers, auditData: S.auditData }));
  },
  save: async function (kind, obj) {
    var arr = S[kind], i = arr.findIndex(function (x) { return x.id === obj.id; });
    if (i >= 0) arr[i] = obj; else arr.push(obj);
    if (S.mode === 'demo') return Store._demoPersist();
    await af2Upsert(MAP[kind].list, obj.id, MAP[kind].to(obj));
  },
  remove: async function (kind, id) {
    S[kind] = S[kind].filter(function (x) { return x.id !== id; });
    if (S.mode === 'demo') return Store._demoPersist();
    await af2Delete(MAP[kind].list, id);
  },
  getAudit: function (id) { if (!S.auditData[id]) S.auditData[id] = emptyAuditData(); return S.auditData[id]; },
  saveAudit: async function (id) {
    var d = Store.getAudit(id);
    if (S.mode === 'demo') return Store._demoPersist();
    await af2Upsert('AF2_AuditData', id, { Title: id, steps_json: JSON.stringify(d.steps), controls_json: JSON.stringify(d.controls),
      tests_json: JSON.stringify(d.tests), findings_json: JSON.stringify(d.findings) });
  },
  uploadDoc: async function (audit, stepIdx, file) {
    if (S.mode === 'demo') return { id: uid('doc'), name: file.name, url: '', by: S.user.name, date: today() };
    var folder = ['AuditFlow', 'Audits', String(audit.year), _slugifyForSharePoint(audit.title), (stepIdx + 1) + ' - ' + _slugifyForSharePoint(AF2.STEPS[stepIdx])];
    await _ensureFolderPath(folder);
    var item = await uploadFileToSharePoint(folder.join('/'), file.name, file);
    return { id: uid('doc'), name: file.name, url: item.webUrl, itemId: item.id, by: S.user.name, date: today() };
  },
  deleteDoc: async function (doc) {
    if (S.mode === 'demo' || !doc.itemId) return;
    try { var driveId = await getDriveId(); await graphCall('DELETE', '/drives/' + driveId + '/items/' + doc.itemId); }
    catch (e) { console.warn('[AF2] delete doc', e.message); }
  },
  // Envoi d'un e-mail au nom de l'utilisateur connecté (Graph /me/sendMail, permission Mail.Send déjà utilisée par la V1)
  sendMail: async function (to, cc, subject, html) {
    if (S.mode === 'demo') return { demo: true };
    var tok = await getGraphToken();
    if (tok && typeof tok === 'object') tok = tok.accessToken || tok.token;
    var rec = function (arr) { return arr.filter(isEmail).map(function (e) { return { emailAddress: { address: e } }; }); };
    var res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST', headers: { Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json' },
      body: JSON.stringify({ message: { subject: subject, body: { contentType: 'HTML', content: html }, toRecipients: rec(to), ccRecipients: rec(cc || []) }, saveToSentItems: true })
    });
    if (!res.ok) { var t = ''; try { t = (await res.json()).error.message; } catch (e) {} throw new Error('Envoi refusé (' + res.status + ') ' + t); }
    return { sent: true };
  },
  seedProcesses: async function () {
    var have = {};
    S.processes.forEach(function (p) { have[slug(p.name)] = p; });
    var n = 0;
    for (var i = 0; i < PROCESS_REFERENTIAL.length; i++) {
      var d = PROCESS_REFERENTIAL[i][0], name = PROCESS_REFERENTIAL[i][1], ex = have[slug(name)];
      if (ex) { if (ex.domain !== d || ex.archived) { ex = clone(ex); ex.domain = d; ex.archived = false; await Store.save('processes', ex); } continue; }
      await Store.save('processes', { id: 'pr_' + slug(name), domain: d, name: name, archived: false }); n++;
    }
    return n;
  }
};

// ═══════════════════════════════════════════════════════════════════
//  RÈGLES MÉTIER
// ═══════════════════════════════════════════════════════════════════
function auditStatus(a) {
  if (a.type === 'Other') return a.manualStatus || 'todo';
  var d = S.auditData[a.id];
  if (!d) return 'todo';
  var st = d.steps.map(function (s) { return s.status; });
  if (st.every(function (x) { return x === 'done'; })) return 'done';
  if (st.some(function (x) { return x !== 'todo'; })) return 'wip';
  return 'todo';
}
// Audit « clôturé » au sens de la maîtrise initiale : étape Rapport faite
function auditClosed(a) { var d = S.auditData[a.id]; return !!(d && d.steps[4].status === 'done'); }
function statusLabel(k) { var s = AF2.STEP_STATUS.find(function (x) { return x.k === k; }); return s ? s.l : k; }
function opinionOf(k) { return AF2.OPINIONS.find(function (o) { return o.k === k; }) || null; }
function ftypeLabel(k) { var f = AF2.FTYPES.find(function (x) { return x.k === k; }); return f ? f.l : k; }
// Niveaux de finding : Severe / Significant / Moderate / Low (anciens High -> Significant, Medium -> Moderate)
function normLevel(k) {
  k = String(k || '').toLowerCase();
  var m = { high: 'significant', medium: 'moderate', severe: 'severe', significant: 'significant', moderate: 'moderate', low: 'low' };
  return m[k] || '';
}
function levelLabel(k) { var f = AF2.LEVELS.find(function (x) { return x.k === k; }); return f ? f.l : '—'; }

function findFinding(auditId, fid) { var d = S.auditData[auditId]; return d ? d.findings.find(function (f) { return f.id === fid; }) || null : null; }
// Niveau d'une action : hérité du finding, sinon saisi (actions legacy)
function actionLevel(x) { var f = x.auditId && x.findingId ? findFinding(x.auditId, x.findingId) : null; return (f && f.level) || x.level || ''; }
// Échéance initiale (engagement) et historique des décalages : { d: date de saisie, from, to, c: motif, by }
function actionInitial(x) { return normDue(x.dueInitial || x.due); }
function actionShifts(x) { return (x.history || []); }
function shiftMonths(x) { var a = dueDate(actionInitial(x)), b = dueDate(x.due); return a && b ? Math.round((new Date(b) - new Date(a)) / 86400000 / 30.44) : 0; }
function actionDue(x) { return dueDate(x.due); }
function actionLate(x, ref) { var d = actionDue(x); return x.status === 'open' && d && d < (ref || today()); }
// Action clôturée à une date donnée (clôture sans date connue = considérée clôturée)
function closedAt(x, date) { return x.status === 'closed' && (!date || !x.closedAt || x.closedAt <= date); }

function actionsForControl(auditId, ctrlId) {
  var d = S.auditData[auditId];
  var fids = d ? d.findings.filter(function (f) { return f.controlIds.indexOf(ctrlId) >= 0; }).map(function (f) { return f.id; }) : [];
  return S.actions.filter(function (a) {
    return (a.controlIds || []).indexOf(ctrlId) >= 0 || (a.auditId === auditId && a.findingId && fids.indexOf(a.findingId) >= 0);
  });
}
function testsForControl(d, ctrlId) { return d.tests.filter(function (t) { return t.controlIds.indexOf(ctrlId) >= 0; }); }

// Maîtrise initiale (résultat de l'audit, sans tenir compte des actions)
//   green = En place (Pass) · orange = À renforcer (Fail) · red = À mettre en place (design) · todo = non évalué
function initialState(d, c) {
  if (!c.existing) return 'red';
  var tests = testsForControl(d, c.id);
  if (tests.some(function (t) { return t.result === 'Fail'; })) return 'orange';
  if (tests.length && tests.every(function (t) { return t.result === 'Pass'; })) return 'green';
  return 'todo';
}
// Maîtrise à une date : un contrôle défaillant passe au vert quand 100 % de ses actions sont clôturées à cette date
function controlState(auditId, c, date) {
  var d = S.auditData[auditId] || emptyAuditData();
  var acts = actionsForControl(auditId, c.id);
  var nClosed = acts.filter(function (a) { return closedAt(a, date); }).length;
  var open = acts.length - nClosed;
  var base = initialState(d, c);
  var deficient = base === 'red' || base === 'orange';
  var remediated = deficient && acts.length > 0 && open === 0;
  var inFinding = d.findings.some(function (f) { return f.controlIds.indexOf(c.id) >= 0; });
  return { state: remediated ? 'green' : base, base: base, open: open, total: acts.length, tests: testsForControl(d, c.id),
    deficient: deficient, remediated: remediated, noFinding: deficient && !inFinding, noAction: deficient && !acts.length };
}
function stateLabel(st) { return st.remediated ? 'Remédié' : AF2.CSTATE[st.state]; }

function groupControls(filter, keyFn, latestOnly) {
  var out = [];
  S.plan.forEach(function (a) {
    if (a.type !== 'Process') return;
    var d = S.auditData[a.id];
    if (!d) return;
    d.controls.forEach(function (c) { if (filter(c, a)) out.push({ audit: a, control: c, st: controlState(a.id, c) }); });
  });
  if (latestOnly && keyFn) {
    var best = {};
    out.forEach(function (x) { var k = keyFn(x); if (!best[k] || best[k] < x.audit.year) best[k] = x.audit.year; });
    out = out.filter(function (x) { return x.audit.year === best[keyFn(x)]; });
  }
  return out;
}
function controlsForRisk(risk, latestOnly) {
  return groupControls(function (c) { return c.riskId === risk.id; }, function (x) { return x.control.processId || x.audit.id; }, latestOnly);
}
function controlsForProcess(p, latestOnly) {
  return groupControls(function (c) { return c.processId === p.id; }, function () { return p.id; }, latestOnly);
}
function risksForProcessIds(pids) { return S.risks.filter(function (r) { return (r.processIds || []).some(function (p) { return pids.indexOf(p) >= 0; }); }); }
function risksCoveredByAudit(a) {
  var ids = {};
  risksForProcessIds(a.processIds || []).forEach(function (r) { ids[r.id] = 1; });
  var d = S.auditData[a.id];
  if (d) d.controls.forEach(function (c) { if (c.riskId) ids[c.riskId] = 1; });
  return S.risks.filter(function (r) { return ids[r.id]; }).sort(function (x, y) { return (x.ref || 'zz').localeCompare(y.ref || 'zz'); });
}

function riskScore(x) { return (x && x.p && x.i) ? x.p * x.i : 0; }
function riskLevel(score) {
  if (!score) return { k: 'na', l: '—' };
  if (score >= 12) return { k: 'crit', l: 'Critique' };
  if (score >= 8) return { k: 'high', l: 'Élevé' };
  if (score >= 4) return { k: 'mod', l: 'Modéré' };
  return { k: 'low', l: 'Faible' };
}
function allControls() {
  var out = [];
  S.plan.forEach(function (a) { var d = S.auditData[a.id]; if (d) d.controls.forEach(function (c) { out.push({ audit: a, control: c }); }); });
  return out;
}
function findControl(id) { return allControls().find(function (x) { return x.control.id === id; }) || null; }

// ── Reporting : distribution de maîtrise (Mi / Mf à date) ─────────
// opts : {years:[], types:['Process'], closedOnly:true, riskId:'', processId:''}
function reportPopulation(opts) {
  var out = [];
  S.plan.forEach(function (a) {
    if ((opts.types || ['Process']).indexOf(a.type) < 0) return;
    if (opts.years && opts.years.length && opts.years.indexOf(String(a.year)) < 0) return;
    if (opts.closedOnly && !auditClosed(a)) return;
    var d = S.auditData[a.id];
    if (!d) return;
    d.controls.forEach(function (c) {
      if (opts.riskId && c.riskId !== opts.riskId) return;
      if (opts.processId && c.processId !== opts.processId) return;
      out.push({ audit: a, control: c, d: d });
    });
  });
  return out;
}
// date = null → maîtrise initiale (Mi) ; date = 'YYYY-MM-DD' → maîtrise à date (Mf)
function distribution(pop, date) {
  var n = { green: 0, orange: 0, red: 0, todo: 0 };
  pop.forEach(function (x) {
    if (date === null) n[initialState(x.d, x.control)]++;
    else n[controlState(x.audit.id, x.control, date).state]++;
  });
  n.total = n.green + n.orange + n.red;   // contrôles évalués (hors « à tester »)
  return n;
}

// ═══════════════════════════════════════════════════════════════════
//  REPRISE V1 → V2 (lecture seule sur les listes AF_*)
// ═══════════════════════════════════════════════════════════════════
var V1_TO_V2_STEP = { 0: 0, 2: 0, 3: 1, 4: 1, 1: 2, 5: 3, 6: 4, 7: 4, 9: 4, 8: 5 };
var V2_FROM_V1 = [[0, 2], [3, 4], [1], [5], [6, 7, 9], [8]];
function v1Level(s) {
  s = String(s || '').toLowerCase();
  if (/critical|critique|severe|sév/.test(s)) return 'severe';
  if (/high|élev|eleve|major|haut|signif|3/.test(s)) return 'significant';
  if (/low|faible|minor|bas|1/.test(s)) return 'low';
  return s ? 'moderate' : '';
}

var Migration = {
  prepare: async function () {
    var L = async function (n) { try { return (await listItems(n)).map(function (r) { return r.fields; }); } catch (e) { return []; } };
    var v1 = { proc: await L('AF_Processes'), risks: await L('AF_RiskUniverse'), plan: await L('AF_AuditPlan'), data: await L('AF_AuditData'), actions: await L('AF_Actions') };
    var out = { processes: [], risks: [], plan: [], auditData: {}, actions: [], warnings: [] };
    var unknownAud = {};
    var mapAuditor = function (code) {
      if (S.users.some(function (u) { return u.id === code; })) return code;
      var c = String(code || '').toLowerCase();
      var m = S.users.filter(function (u) { return (u.initials || '').toLowerCase() === c || (u.email || '').split('@')[0] === c; });
      if (m.length) return m[0].id;
      unknownAud[code] = 1; return code;
    };
    var refBySlug = {};
    PROCESS_REFERENTIAL.forEach(function (r) { refBySlug[slug(r[1])] = r; });
    var procMap = {};
    v1.proc.forEach(function (f) {
      if (!f.af_id) return;
      var name = f.proc || f.Title || '', ref = refBySlug[slug(name)];
      var id = ref ? 'pr_' + slug(ref[1]) : f.af_id;
      procMap[f.af_id] = id;
      if (!out.processes.some(function (p) { return p.id === id; }))
        out.processes.push({ id: id, domain: ref ? ref[0] : (f.dom || ''), name: ref ? ref[1] : name, archived: !!f.archived && f.archived !== 'false' });
    });
    PROCESS_REFERENTIAL.forEach(function (r) {
      var id = 'pr_' + slug(r[1]);
      if (!out.processes.some(function (p) { return p.id === id; })) out.processes.push({ id: id, domain: r[0], name: r[1], archived: false });
    });
    var mp = function (id) { return procMap[id] || id; };
    var groupRisks = v1.risks.filter(function (f) { return f.af_id && (f.level || 'group') === 'group'; });
    groupRisks.forEach(function (f) {
      var p = AF2.PROB.indexOf(f.probability) + 1, i = AF2.IMPACT.indexOf(f.impact) + 1;
      var ids = [f.af_id].concat(v1.risks.filter(function (c) { return c.parent_id === f.af_id; }).map(function (c) { return c.af_id; }));
      var procIds = [];
      v1.proc.forEach(function (pf) {
        var refs = jparse(pf.risk_refs_json, []) || [];
        if (refs.some(function (r) { return ids.indexOf(r) >= 0; }) && procIds.indexOf(mp(pf.af_id)) < 0) procIds.push(mp(pf.af_id));
      });
      out.risks.push({ id: f.af_id, ref: '', title: f.risk_title || f.Title || '', description: f.description || '', owner: '',
        gross: { p: 0, i: 0 }, net: { p: p > 0 ? p : 0, i: i > 0 ? i : 0 }, processIds: procIds, comment: '' });
    });

    var dataById = {};
    v1.data.forEach(function (f) { if (f.af_id) dataById[f.af_id] = f; });
    var findingLevel = {};
    v1.plan.forEach(function (f) {
      if (!f.af_id) return;
      var df = dataById[f.af_id] || {}, maturity = jparse(df.maturity_json, null);
      var procIds = jparse(f.process_ids_json, null);
      if (!Array.isArray(procIds) || !procIds.length) procIds = f.process_id ? [f.process_id] : [];
      procIds = procIds.map(mp);
      var bu = [f.entite, (jparse(f.pays, []) || []).join(', ')].filter(Boolean).join(' – ');
      var month = f.date_debut ? new Date(f.date_debut).getMonth() : NaN;
      var a = { id: f.af_id, v1Id: f.af_id, type: AF2.TYPES.indexOf(f.type) >= 0 ? f.type : 'Other', title: f.titre || f.Title || '',
        year: parseInt(f.annee) || new Date().getFullYear(), period: isNaN(month) ? '' : 'Q' + (Math.floor(month / 3) + 1),
        auditors: (jparse(f.auditeurs, []) || []).map(mapAuditor).filter(function (v, i, arr) { return arr.indexOf(v) === i; }),
        processIds: procIds, bu: bu, category: f.categorie || '', opinion: maturity && maturity.level ? maturity.level : '', manualStatus: '', closedAt: '' };
      var statut = f.statut || 'Planifié', base = statut.split('|')[0];
      var cur = statut.indexOf('|') > 0 ? parseInt(statut.split('|')[1]) : (f.step_num != null && f.step_num !== '' ? parseInt(f.step_num) : (base === 'En cours' ? 0 : -1));
      var closed = base === 'Clôturé' || base === 'Fait';
      if (a.type === 'Other') a.manualStatus = closed ? 'done' : (base === 'Planifié' ? 'todo' : 'wip');
      out.plan.push(a);

      var d = emptyAuditData(), stepStates = jparse(df.step_states_json, {}) || {};
      V2_FROM_V1.forEach(function (olds, i) {
        if (closed) d.steps[i].status = 'done';
        else if (cur >= 0) {
          var allBefore = olds.every(function (o) { return o < cur; }), touches = olds.some(function (o) { return o <= cur; });
          d.steps[i].status = allBefore ? 'done' : (touches ? 'wip' : 'todo');
        }
        olds.forEach(function (o) {
          var ss = stepStates[o];
          if (ss && ss.status === 'reviewed') d.steps[i].review = { comment: '', by: ss.reviewedBy || '', date: (ss.reviewedAt || '').slice(0, 10), validated: true };
        });
      });
      (jparse(df.docs_json, []) || []).forEach(function (doc) {
        var s = V1_TO_V2_STEP[doc.step]; if (s === undefined) s = 0;
        d.steps[s].docs.push({ id: doc.id || uid('doc'), name: doc.name, url: doc.url || '', itemId: doc.itemId || '', by: doc.uploadedBy || '', date: (doc.uploadedAt || '').slice(0, 10) });
      });
      ((jparse(df.controls_json, {}) || {})[4] || []).forEach(function (c, k) {
        var owner = typeof c.owner === 'object' && c.owner ? (c.owner.name || c.owner.email || '') : (c.owner || '');
        var cid = c.id || uid('c');
        d.controls.push(normControl({ id: cid, processId: procIds[0] || '', code: c.code || ('C' + (k + 1)),
          desc: [c.name, c.description].filter(function (x) { return x && x !== 'Contrôle à décrire'; }).join(' — '), owner: owner,
          existing: c.design !== 'absent' && c.exists !== false,
          ctype: /auto|it/i.test(c.nature || '') ? (/dependent|dépendant/i.test(c.nature || '') ? 'IT Dependent' : 'IT') : (c.nature ? 'Manual' : ''),
          freq: c.frequency || '' }));
        if (c.testProcedure || c.finalized)
          d.tests.push({ id: uid('t'), code: 'T' + (d.tests.length + 1), desc: c.testProcedure || c.testNature || '', controlIds: [cid],
            result: c.finalized ? (c.result === 'pass' ? 'Pass' : (c.result === 'fail' ? 'Fail' : '')) : '' });
      });
      ((jparse(df.work_program_bu_json, { processes: [] }) || {}).processes || []).forEach(function (wpp) {
        (wpp.tests || []).forEach(function (t, k) {
          var cid = t.id || uid('c');
          d.controls.push(normControl({ id: cid, processId: mp(wpp.auditProcessId || ''), code: t.code || ('BU' + (k + 1)), desc: t.statement || '',
            owner: (wpp.owners || []).map(function (o) { return o.name; }).join(', ') }));
          d.tests.push({ id: uid('t'), code: 'T' + (d.tests.length + 1), desc: t.objective || '', controlIds: [cid], result: '' });
        });
      });
      (jparse(df.findings_json, []) || []).forEach(function (fd, k) {
        var title = fd.title || fd.titre || fd.name || fd.observation || ('Finding ' + (k + 1));
        var type = /design/i.test((fd.type || '') + (fd.issueType || '') + (fd.category || '')) ? 'design' : 'operating';
        var level = v1Level(fd.rating || fd.severity || fd.risk || fd.riskLevel || fd.priority || fd.level) || 'moderate';
        findingLevel[fd.id] = level;
        d.findings.push({ id: fd.id || uid('f'), code: 'F' + (k + 1), title: title, desc: fd.description || fd.fact || '', type: type, level: level, controlIds: fd.controlIds || [] });
      });
      out.auditData[a.id] = d;
      (jparse(df.mgt_resp_json, []) || []).forEach(function (mr) {
        if (mr.pushed) return;
        (mr.actions || []).forEach(function (ac) {
          if (!ac.action) return;
          var em = typeof ac.owner === 'object' && ac.owner ? ac.owner.email : (ac.ownerEmail || ac.email || '');
          out.actions.push({ id: ac.id || uid('ac'), v1Id: ac.id || '', title: ac.action,
            owner: typeof ac.owner === 'object' && ac.owner ? (ac.owner.name || '') : (ac.owner || ''), ownerEmail: isEmail(em) ? em : '',
            due: normDue((ac.year || '') + (ac.quarter ? '-' + ac.quarter : '')), status: 'open', auditId: a.id, findingId: mr.findingId || '', level: '',
            controlIds: [], comment: 'Repris de V1 (réponse management)', closedAt: '', reminders: [] });
        });
      });
    });

    var titleToId = {};
    out.plan.forEach(function (a) { titleToId[(a.title || '').toLowerCase()] = a.id; });
    v1.actions.forEach(function (f) {
      if (!f.af_id || out.actions.some(function (x) { return x.id === f.af_id; })) return;
      var auditId = f.audit_id || titleToId[(f.audit || '').toLowerCase()] || '';
      var closed = /fait|clôtur|clotur|done|implement|termin/.test((f.status || '').toLowerCase());
      var em = f.owner_email || f.email || f.resp_email || '';
      out.actions.push({ id: f.af_id, v1Id: f.af_id, title: f.Title || f.finding_title || '', owner: f.owner_name || f.resp || '', ownerEmail: isEmail(em) ? em : '',
        due: normDue(f.due || f.deadline || ((f.year || '') + (f.quarter ? '-' + f.quarter : ''))), status: closed ? 'closed' : 'open', auditId: auditId,
        findingId: auditId ? (f.finding_id || '') : '', level: auditId && f.finding_id && findingLevel[f.finding_id] ? '' : v1Level(f.priority || f.risk_level || f.level),
        controlIds: [], comment: [f.audit && !auditId ? 'Audit V1 : ' + f.audit : '', f.follow_up_notes || ''].filter(Boolean).join(' · '),
        closedAt: closed ? (f.follow_up_date || '').slice(0, 10) : '', reminders: [] });
    });
    var noMail = out.actions.filter(function (x) { return x.status === 'open' && !x.ownerEmail; }).length;
    if (Object.keys(unknownAud).length) out.warnings.push('Auditeurs V1 non reconnus dans AF_Users : ' + Object.keys(unknownAud).join(', ') + ' — à réaffecter dans les missions.');
    if (!groupRisks.length) out.warnings.push('Aucun risque de niveau Groupe trouvé en V1 : les 14 risques URD seront à créer.');
    if (noMail) out.warnings.push(noMail + ' action(s) ouverte(s) sans e-mail d\'owner : à compléter pour pouvoir les relancer.');
    out.warnings.push('À compléter après reprise : risque brut, Risk # (risque URD) des contrôles, niveau High/Medium/Low des findings, dates de clôture des actions déjà clôturées.');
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
    if (S.mode === 'sp') await af2Upsert('AF2_Config', 'migration', { Title: 'migration', value_json: JSON.stringify({ date: new Date().toISOString(), by: S.user.name }) });
  }
};

// ═══════════════════════════════════════════════════════════════════
//  JEU DE DÉMONSTRATION
// ═══════════════════════════════════════════════════════════════════
// Référentiel BU : [code, domaine, process, objectif, clé(1/0)]
var BU_REPO_SEED = [["ACC-01", "Accounting & Financial Reporting", "Journal Entries", "Manual journal entries are supported, reviewed and approved", 1, "Journal Entries"], ["ACC-02", "Accounting & Financial Reporting", "Bank Reconciliation", "Bank accounts are reconciled and differences resolved", 1, "Bank Reconciliation"], ["ACC-03", "Accounting & Financial Reporting", "Financial System Access", "Financial system access is authorized and periodically reviewed", 1, "Financial System Access"], ["ACC-04", "Accounting & Financial Reporting", "Fixed Assets", "Fixed assets are inventoried and reconciled with accounting records", 1, "Fixed Assets"], ["TRE-01", "Cash & Treasury", "Bank Account Management", "Bank accounts and authorized signatories are maintained and reviewed", 1, "Bank Account Management"], ["TRE-02", "Cash & Treasury", "Cash Disbursement", "Cash disbursements are authorized with segregation of duties", 1, "Cash Disbursement"], ["CS-01", "Customer Support", "Support Entitlement", "Support access is consistent with customer contractual entitlements", 1, "Support Entitlement"], ["CS-02", "Customer Support", "SLA Management", "Support performance against contractual SLAs is monitored", 1, "SLA Management"], ["CS-03", "Customer Support", "Customer Escalation", "Significant customer issues are escalated, monitored and resolved", 1, "Customer Escalation"], ["FAC-01", "Facilities", "Physical Access Management", "Premises access is authorized, reviewed and revoked", 1, "Physical Access Management"], ["HR-01", "Human Resources & Payroll", "Recruitment", "Recruitment is performed by Talent Aquisition and Management with documented offer approvals", 1, "4 Eyes Principal"], ["HR-02", "Human Resources & Payroll", "Employee Onboarding", "New hires have complete and approved employment documentation", 1, "Employee Onboarding"], ["HR-03", "Human Resources & Payroll", "Employee Offboarding", "Departures trigger timely access revocation and asset recovery", 1, "Employee Offboarding"], ["HR-04", "Human Resources & Payroll", "Payroll Processing", "Payroll is reconciled with employee records and independently reviewed", 1, "Payroll Processing"], ["HR-05", "Human Resources & Payroll", "Variable Compensation", "Bonuses and commissions are approved and correctly processed", 1, "Variable Compensation"], ["HR-06", "Human Resources & Payroll", "Mandatory Training", "Mandatory training completion is monitored and followed up", 1, "Mandatory Training"], ["IT-02", "IT & Information Security", "Endpoint Security", "Devices comply with Group security requirements; exceptions are remediated", 1, "Endpoint Security"], ["IT-03", "IT & Information Security", "IT Asset Management", "IT assets are inventoried and reconciled with assignments and physical assets", 1, "IT Asset Management"], ["IT-04", "IT & Information Security", "Physical IT Security", "Physical access to IT infrastructure is restricted", 1, "Physical IT Security"], ["PR-01", "Procurement & P2P", "Supplier Selection", "Suppliers are selected through a competitive and documented process", 1, "Supplier Selection"], ["PR-02", "Procurement & P2P", "Supplier Master Data", "Supplier creation and bank detail changes are independently verified and approved", 1, "Supplier Master Data"], ["PR-03", "Procurement & P2P", "Purchase Authorization", "Purchases are approved before commitment in line with Delegation of Authority", 1, "Purchase Authorization"], ["PR-04", "Procurement & P2P", "Invoice Processing", "Invoices are matched with approved orders and evidence of receipt or service", 1, "3 way Match"], ["PR-05", "Procurement & P2P", "Payment Processing", "Supplier payments are reviewed and authorized before execution", 1, "Payment Processing"], ["PR-06", "Procurement & P2P", "Supplier Management", "Strategic Suppliers are identified and their performance is reviewed and discussed", 1, "Supplier Management"], ["PR-07", "Procurement & P2P", "Supplier Management", "Suppliers agree with our code of business conduct", 1, "Code Of Conduc"], ["PS-01", "Professional Services", "Project Governance", "Projects have approved contracts and appropriate governance", 1, "Project Governance"], ["PS-02", "Professional Services", "Change Management", "Changes in project scope are approved before execution", 1, "Change Management"], ["PS-03", "Professional Services", "Project Acceptance", "Deliverables and customer acceptance are documented", 1, "Project Acceptance"], ["OTC-01", "Revenue & Order-to-Cash", "Contract Management", "Customer contracts and commercial commitments are approved and documented", 1, "Contract Management"], ["OTC-02", "Revenue & Order-to-Cash", "Revenue Recognition", "Revenue is recognized according to contracts and accounting policies", 1, "Revenue Recognition"], ["OTC-03", "Revenue & Order-to-Cash", "Billing & Collection", "Customer invoices are accurate and collections are monitored", 1, "Billing & Collection"], ["TE-01", "Travel & Expenses", "Expense Approval", "Employee expenses are supported, business-related and approved", 1, "Expense Approval"], ["TE-02", "Travel & Expenses", "Travel Authorization", "Business travel is authorized", 1, "Travel Authorization"], ["TE-03", "Travel & Expenses", "Expense Compliance", "Expenses reimbursed are compliant with the policy (limits, classification and duplicates are checked)", 1, "Expense Compliance"]];
function buRepoSeed() { return BU_REPO_SEED.map(function (r) { return { id: 'bur_' + r[0], code: r[0], domain: r[1], process: r[2], name: r[5] || r[2], objective: r[3], key: !!r[4] }; }); }
// Démo : quelques actions décalées avec motif
function demoShifts() {
  var done = S.actions.some(function (x) { return x.history && x.history.length; });
  if (done) return;
  var motifs = ['Dépendance à la migration ERP, planning décalé par l\'IT', 'Ressource clé absente, reprise après la clôture annuelle', 'Validation du comité de direction reportée', 'Choix de l\'outil en cours, appel d\'offres relancé', 'Priorisation du plan de remédiation après réorganisation'];
  var k = 0;
  S.actions.forEach(function (x, i) {
    if (!x.auditId || i % 3 !== 1) return;
    var cur = normDue(x.due), m = cur.match(/^(\d{4})Q([1-4])$/); if (!m) return;
    var q = +m[2], y = +m[1], nq = q + 1 + (k % 2), ny = y; if (nq > 4) { nq -= 4; ny++; }
    var first = y + 'Q' + q, nxt = ny + 'Q' + nq;
    x.dueInitial = first; x.due = nxt;
    x.history = [{ d: (y) + '-' + ('0' + Math.min(12, q * 3)).slice(-2) + '-10', from: first, to: nxt, c: motifs[k % motifs.length], by: 'Philippe Massard' }];
    if (k % 3 === 2) { var n2 = (ny + (nq === 4 ? 1 : 0)) + 'Q' + (nq === 4 ? 1 : nq + 1); x.history.push({ d: ny + '-' + ('0' + Math.min(12, nq * 3)).slice(-2) + '-05', from: nxt, to: n2, c: 'Second report : ' + motifs[(k + 2) % motifs.length], by: 'Philippe Massard' }); x.due = n2; }
    k++;
  });
  // une action clôturée avec plus de 6 mois de retard sur l'échéance révisée
  var lateOne = S.actions.find(function (x) { return x.auditId && x.status === 'closed' && x.closedAt && !(x.history && x.history.length); });
  if (lateOne) { var cd = new Date(lateOne.closedAt + 'T00:00:00Z'); cd.setUTCMonth(cd.getUTCMonth() - 8); var iso = cd.toISOString().slice(0, 10); lateOne.due = iso.slice(0, 4) + 'Q' + (Math.floor((+iso.slice(5, 7) - 1) / 3) + 1); lateOne.dueInitial = lateOne.due; }
}
// Démo : deux campagnes de suivi successives
function demoCampaigns() {
  var aud = function (x) { var a = auditById(x.auditId); return (a && a.auditors && a.auditors[0]) || (S.users[0] && S.users[0].id) || ''; };
  var cy = new Date().getFullYear(), c1 = { id: 'fc_1', name: 'Suivi S1 ' + cy, start: cy + '-06-15', end: cy + '-07-15', status: 'closed', assign: {} };
  var c2 = { id: 'fc_2', name: 'Suivi S2 ' + cy, start: cy + '-12-01', end: (cy + 1) + '-01-15', status: 'open', assign: {} };
  S.actions.forEach(function (x) {
    x.followups = x.followups || [];
    var inC1 = (x.status === 'open' || (x.closedAt && x.closedAt >= cy + '-01-01' && x.closedAt <= cy + '-07-15'));
    if (inC1 && x.auditId) {
      c1.assign[x.id] = aud(x);
      if (x.history && x.history.length) x.followups.push({ c: 'fc_1', d: cy + '-07-10', by: aud(x), s: 'shifted', due: normDue(x.history[0].to), cm: x.history[0].c });
      else if (x.status === 'closed') x.followups.push({ c: 'fc_1', d: x.closedAt, by: aud(x), s: 'closed', due: normDue(x.due), cm: 'Preuves de mise en oeuvre reçues et vérifiées' });
      else x.followups.push({ c: 'fc_1', d: cy + '-07-09', by: aud(x), s: 'open', due: normDue(x.due), cm: 'Mise en oeuvre en cours, point prévu avec le owner' });
    }
    if (x.status === 'open' && x.auditId) c2.assign[x.id] = aud(x);
  });
  var first = S.actions.find(function (x) { return c2.assign[x.id] && !(x.history && x.history.length); });
  if (first) first.followups.push({ c: 'fc_2', d: cy + '-12-10', by: aud(first), s: 'open', due: normDue(first.due), cm: 'Revue avec le owner : livraison confirmée pour la date prévue' });
  S.campaigns = [c1, c2];
}
function buDomId(domain) { return 'bud_' + String(domain || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, ''); }
function buDomOf(id) { var r = (S.buRepo || []).find(function (x) { return buDomId(x.domain) === id; }); return r ? r.domain : ''; }
function demoSeed() {
  var P = function (n) { return 'pr_' + slug(n); };
  var users = [
    { id: 'pm', name: 'Philippe Massard', email: 'demo@local', role: 'admin', initials: 'PM' },
    { id: 'ne', name: 'Nisrine Echah', email: 'ne@local', role: 'auditeur', initials: 'NE' },
    { id: 'am', name: 'Alfred Marie Mane', email: 'am@local', role: 'auditeur', initials: 'AM' }
  ];
  var processes = PROCESS_REFERENTIAL.map(function (r) { return { id: P(r[1]), domain: r[0], name: r[1], archived: false }; });
  var risks = [
    { id: 'r1', ref: 'R01', title: 'Cybersécurité', owner: 'CISO', gross: { p: 4, i: 4 }, net: { p: 3, i: 4 }, processIds: [P('Cybersecurity & Data Management'), P('Infrastructures')] },
    { id: 'r2', ref: 'R02', title: 'Intégration post-acquisition', owner: 'CEO', gross: { p: 4, i: 4 }, net: { p: 3, i: 4 }, processIds: [P('Acquisitions')] },
    { id: 'r3', ref: 'R03', title: 'Risques financiers et de trésorerie', owner: 'CFO', gross: { p: 3, i: 3 }, net: { p: 2, i: 3 }, processIds: [P('Treasury & Tax'), P('Accounting & Reporting'), P('OTC')] },
    { id: 'r4', ref: 'R04', title: 'Transition SaaS', owner: 'COO', gross: { p: 3, i: 4 }, net: { p: 2, i: 4 }, processIds: [P('Product Deployment')] },
    { id: 'r5', ref: 'R05', title: 'Satisfaction et rétention clients', owner: 'CCO', gross: { p: 3, i: 3 }, net: { p: 2, i: 3 }, processIds: [P('Customer Experience'), P('Subscription & Renewal')] },
    { id: 'r6', ref: 'R06', title: 'Intelligence artificielle', owner: 'CTO', gross: { p: 3, i: 3 }, net: { p: 3, i: 3 }, processIds: [P('Product Development')] }
  ].map(function (r) { r.description = ''; r.comment = ''; return r; });
  var plan = [
    { id: 'a0', type: 'Process', title: 'OTC 2025', year: 2025, period: 'Q2', auditors: ['ne'], processIds: [P('OTC')], opinion: 'major', closedAt: '2025-07-15' },
    { id: 'a6', type: 'Process', title: 'Cybersecurity 2025', year: 2025, period: 'Q4', auditors: ['am', 'ne'], processIds: [P('Cybersecurity & Data Management')], opinion: 'some', closedAt: '2025-12-05' },
    { id: 'a1', type: 'Process', title: 'Group Treasury 2026', year: 2026, period: 'Q3', auditors: ['ne'], processIds: [P('Treasury & Tax')], opinion: 'some', closedAt: '2026-10-15' },
    { id: 'a2', type: 'Process', title: 'SaaS Deployment 2026', year: 2026, period: 'Q4', auditors: ['am'], processIds: [P('Product Deployment')], opinion: '' },
    { id: 'a3', type: 'BU', title: 'BU Maroc 2026', year: 2026, period: 'Q2', auditors: ['ne', 'am'], processIds: [], bu: 'Maroc', opinion: 'some' },
    { id: 'a7', type: 'BU', title: 'BU UK 2025', year: 2025, period: 'Q1', auditors: ['am'], processIds: [], bu: 'UK', opinion: 'major' },
    { id: 'a8', type: 'BU', title: 'BU Roumanie 2025', year: 2025, period: 'Q3', auditors: ['ne'], processIds: [], bu: 'Roumanie', opinion: 'some' },
    { id: 'a9', type: 'BU', title: 'BU Bulgarie 2026', year: 2026, period: 'Q4', auditors: ['am', 'ne'], processIds: [], bu: 'Bulgarie', opinion: '' },
    { id: 'a4', type: 'Process', title: 'Customer Experience 2027', year: 2027, period: 'Q1', auditors: ['ne'], processIds: [P('Customer Experience')], opinion: '' },
    { id: 'a5', type: 'Other', title: 'URD – Facteurs de risques', year: 2026, period: 'Q4', auditors: ['pm'], processIds: [], category: 'Risk Management', manualStatus: 'done', opinion: '' }
  ].map(function (a) { a.bu = a.bu || ''; a.category = a.category || ''; a.manualStatus = a.manualStatus || ''; a.closedAt = a.closedAt || ''; return a; });

  var auditData = {}, actions = [], owners = [['Head of Credit', 'credit.manager@demo.local'], ['Billing Manager', 'billing@demo.local'], ['CISO', 'ciso@demo.local'],
    ['IT Ops Manager', 'itops@demo.local'], ['Group Treasurer', 'treasurer@demo.local'], ['Treasury Manager', 'treasury@demo.local']];
  var full = function (d) { d.steps.forEach(function (s) { s.status = 'done'; }); };
  // Génère un audit clôturé : liste [code, desc, risk, existing, result, sous-processus]
  var build = function (aid, proc, rows, findingsSpec) {
    var d = emptyAuditData(); full(d);
    rows.forEach(function (r, i) {
      var id = aid + '_c' + i;
      d.controls.push(normControl({ id: id, processId: proc, subProcess: r[5] || '', riskId: r[2], riskDesc: '', code: r[0], existing: r[3], desc: r[1], owner: '', ctype: r[6] || 'Manual', freq: r[7] || 'Monthly' }));
      if (r[3]) d.tests.push({ id: aid + '_t' + i, code: 'T' + (i + 1), desc: 'Test de ' + r[1].toLowerCase(), controlIds: [id], result: r[4] });
    });
    findingsSpec.forEach(function (f, k) {
      var fid = aid + '_f' + k;
      d.findings.push({ id: fid, code: 'F' + (k + 1), title: f.t, desc: '', type: f.type, level: f.level, controlIds: f.c.map(function (i) { return aid + '_c' + i; }) });
      f.acts.forEach(function (ac, j) {
        var o = owners[ac[3] || 0];
        actions.push({ id: fid + '_a' + j, title: ac[0], owner: o[0], ownerEmail: o[1], due: ac[1], status: ac[2] ? 'closed' : 'open', closedAt: ac[2] || '',
          auditId: aid, findingId: fid, level: '', controlIds: [], comment: '', reminders: [] });
      });
    });
    auditData[aid] = d;
  };
  var otc = P('OTC'), cyb = P('Cybersecurity & Data Management'), tre = P('Treasury & Tax');
  build('a0', otc, [
    ['OTC-01', 'Validation des conditions contractuelles avant facturation', 'r3', true, 'Pass', 'Contract'],
    ['OTC-02', 'Contrôle de séquence des factures', 'r3', true, 'Pass', 'Billing', 'IT', 'Daily'],
    ['OTC-03', 'Revue des avoirs au-delà du seuil', 'r3', true, 'Fail', 'Billing'],
    ['OTC-04', 'Analyse mensuelle de la balance âgée', 'r3', true, 'Fail', 'Collection'],
    ['OTC-05', 'Politique de limite de crédit client', 'r3', false, '', 'Credit'],
    ['OTC-06', 'Rapprochement CRM / ERP des commandes', 'r5', true, 'Pass', 'Order'],
    ['OTC-07', 'Revue des remises commerciales', 'r5', true, 'Fail', 'Order'],
    ['OTC-08', 'Procédure de relance et de recouvrement', 'r3', false, '', 'Collection'],
    ['OTC-09', 'Séparation des tâches facturation / encaissement', 'r3', true, 'Pass', 'Cash', 'IT Dependent'],
    ['OTC-10', 'Validation des écritures de revenus non standards', 'r3', true, 'Fail', 'Revenue']
  ], [
    { t: 'Avoirs émis sans approbation', type: 'operating', level: 'high', c: [2], acts: [['Mettre en place un workflow d\'approbation des avoirs', '2025-09-30', '2025-10-20', 1]] },
    { t: 'Balance âgée non analysée', type: 'operating', level: 'medium', c: [3], acts: [['Instaurer une revue mensuelle formalisée', '2025-12-31', '2026-01-25', 0]] },
    { t: 'Absence de politique de crédit', type: 'design', level: 'high', c: [4], acts: [['Rédiger et diffuser la politique de crédit', '2026-03-31', '2026-05-12', 0], ['Paramétrer les limites dans l\'ERP', '2026-06-30', '', 0]] },
    { t: 'Remises non autorisées', type: 'operating', level: 'medium', c: [6], acts: [['Définir une matrice de délégation des remises', '2025-12-31', '2025-12-10', 1]] },
    { t: 'Recouvrement non formalisé', type: 'design', level: 'medium', c: [7], acts: [['Formaliser la procédure de recouvrement', '2026-06-30', '2026-06-20', 1]] },
    { t: 'Écritures de revenus non revues', type: 'operating', level: 'high', c: [9], acts: [['Revue trimestrielle par le contrôle de gestion', '2026-09-30', '', 1]] }
  ]);
  build('a6', cyb, [
    ['CYB-01', 'Revue trimestrielle des accès privilégiés', 'r1', true, 'Fail', 'IAM', 'IT Dependent', 'Quarterly'],
    ['CYB-02', 'Authentification multifacteur sur les accès distants', 'r1', true, 'Pass', 'IAM', 'IT', 'Daily'],
    ['CYB-03', 'Gestion des correctifs de sécurité', 'r1', true, 'Fail', 'Vulnerability', 'IT Dependent'],
    ['CYB-04', 'Plan de réponse aux incidents testé', 'r1', false, '', 'Incident', 'Manual', 'Annual'],
    ['CYB-05', 'Sauvegardes et tests de restauration', 'r1', true, 'Pass', 'Resilience', 'IT'],
    ['CYB-06', 'Sensibilisation au phishing', 'r1', true, 'Pass', 'Awareness', 'Manual', 'Semi-annual'],
    ['CYB-07', 'Classification des données sensibles', 'r1', false, '', 'Data', 'Manual', 'Annual'],
    ['CYB-08', 'Supervision SOC des alertes', 'r1', true, 'Fail', 'Monitoring', 'IT', 'Daily']
  ], [
    { t: 'Accès privilégiés non revus', type: 'operating', level: 'high', c: [0], acts: [['Mettre en place la revue trimestrielle des comptes admin', '2026-03-31', '2026-03-28', 2]] },
    { t: 'Correctifs critiques appliqués hors délai', type: 'operating', level: 'high', c: [2], acts: [['Définir des SLA de patching et un reporting', '2026-06-30', '', 3]] },
    { t: 'Plan de réponse aux incidents inexistant', type: 'design', level: 'high', c: [3], acts: [['Rédiger le plan de réponse aux incidents', '2026-06-30', '2026-09-15', 2], ['Réaliser un exercice de crise', '2026-12-31', '', 2]] },
    { t: 'Données non classifiées', type: 'design', level: 'low', c: [6], acts: [['Déployer la politique de classification', '2026-09-30', '2026-09-30', 2]] },
    { t: 'Alertes SOC non traitées', type: 'operating', level: 'medium', c: [7], acts: [['Revoir les règles d\'escalade du SOC', '2026-03-31', '2026-02-27', 3]] }
  ]);
  // Audits de BU : programme commun (référentiel BU), résultats fictifs par BU
  // P = Pass, F = Fail, D = non en place, - = non couvert par l'audit de cette BU
  var repoSeed = buRepoSeed(), codes = repoSeed.map(function (r) { return r.code; });
  var buEx = {
    a3: { F: ['ACC-01', 'PR-02', 'HR-06', 'IT-03', 'HR-04'], D: [], N: [] },
    a7: { F: ['ACC-03', 'PR-05', 'IT-02', 'HR-06'], D: [], N: ['PR-01', 'HR-05', 'PS-01', 'FAC-01'] },
    a8: { F: ['PR-02', 'PR-04', 'IT-03', 'HR-03', 'ACC-02', 'OTC-03', 'FAC-01'], D: [], N: ['HR-06', 'TE-01', 'IT-04', 'TE-03', 'CS-01'] },
    a9: { F: ['PR-02', 'PR-04', 'ACC-01', 'HR-06'], D: ['HR-01'], N: ['TRE-01', 'CS-03', 'HR-02'] }
  };
  var buRes = {};
  Object.keys(buEx).forEach(function (aid) { buRes[aid] = {}; codes.forEach(function (c) { buRes[aid][c] = buEx[aid].N.indexOf(c) >= 0 ? '-' : buEx[aid].D.indexOf(c) >= 0 ? 'D' : buEx[aid].F.indexOf(c) >= 0 ? 'F' : 'P'; }); });
  var buAct = { a3: { 'PR-02': ['Mettre en place la double vérification des RIB fournisseurs', '2026-09-30', '2026-09-12'], 'IT-03': ['Réconcilier l\'inventaire IT avec les affectations', '2026-12-31', ''] }, a7: { 'ACC-03': ['Planifier la revue trimestrielle des accès financiers', '2026-12-31', ''] }, a8: { 'PR-02': ['Contrôle indépendant des changements de coordonnées bancaires', '2026-06-30', ''] } };
  Object.keys(buRes).forEach(function (aid) {
    var d = emptyAuditData(); full(d); var k = 0;
    repoSeed.forEach(function (rp) {
      var r = buRes[aid][rp.code]; if (r === '-') return;
      var id = aid + '_bc' + (k++);
      d.controls.push(normControl({ id: id, processId: buDomId(rp.domain), subProcess: rp.process, code: rp.code, desc: rp.objective, existing: r !== 'D', riskId: '' }));
      if (r !== 'D') d.tests.push({ id: id + 't', code: 'T' + k, desc: 'Test de ' + rp.process.toLowerCase(), controlIds: [id], result: r === 'P' ? 'Pass' : 'Fail' });
      var ac = (buAct[aid] || {})[rp.code];
      if (ac) {
        d.findings.push({ id: id + 'f', code: 'F' + (d.findings.length + 1), title: (rp.name || rp.process) + ' : défaillance', desc: '', type: r === 'D' ? 'design' : 'operating', level: 'moderate', controlIds: [id] });
        actions.push({ id: id + 'a', title: ac[0], owner: owners[0][0], ownerEmail: owners[0][1], due: ac[1], status: ac[2] ? 'closed' : 'open', closedAt: ac[2], auditId: aid, findingId: id + 'f', level: '', controlIds: [], comment: '', reminders: [] });
      }
    });
    auditData[aid] = d;
  });
  var d1 = emptyAuditData();
  d1.steps.forEach(function (s, i) { s.status = i < 5 ? 'done' : 'wip'; });
  d1.steps[4].review = { comment: 'Rapport revu, opinion confirmée.', by: 'Philippe Massard', date: '2026-10-15', validated: true };
  d1.controls = [
    { id: 'c1', processId: tre, subProcess: 'Cash management', riskId: 'r3', riskDesc: 'Écarts de trésorerie non détectés', code: 'TRE-01', existing: true, desc: 'Rapprochements bancaires mensuels revus et signés', owner: 'Group Treasurer', ctype: 'Manual', freq: 'Monthly' },
    { id: 'c2', processId: tre, subProcess: 'Paiements', riskId: 'r3', riskDesc: 'Paiement non autorisé ou frauduleux', code: 'TRE-02', existing: true, desc: 'Double signature des paiements > 50 k€', owner: 'Group Treasurer', ctype: 'IT Dependent', freq: 'Daily' },
    { id: 'c3', processId: tre, subProcess: 'Garanties', riskId: 'r3', riskDesc: 'Engagements hors bilan non suivis', code: 'TRE-03', existing: false, desc: 'Registre centralisé et autorisation des garanties bancaires', owner: 'Treasury Manager', ctype: 'Manual', freq: 'Quarterly' },
    { id: 'c4', processId: tre, subProcess: 'Accès bancaires', riskId: 'r1', riskDesc: 'Accès non autorisé aux portails bancaires', code: 'TRE-04', existing: true, desc: 'Revue semestrielle des habilitations aux portails bancaires', owner: 'Treasury Manager', ctype: 'IT Dependent', freq: 'Semi-annual' }
  ].map(normControl);
  d1.tests = [
    { id: 't1', code: 'T1', desc: 'Revue de 12 rapprochements mensuels', controlIds: ['c1'], result: 'Pass' },
    { id: 't2', code: 'T2', desc: 'Échantillon de 25 paiements : double signature et seuils', controlIds: ['c2'], result: 'Fail' },
    { id: 't3', code: 'T3', desc: 'Revue des habilitations bancaires et de leur validation', controlIds: ['c4', 'c2'], result: 'Pass' }
  ];
  d1.findings = [
    { id: 'f1', code: 'F1', title: 'Paiements sans double signature', desc: '3 paiements sur 25 au-dessus du seuil sans seconde signature.', type: 'operating', level: 'high', controlIds: ['c2'] },
    { id: 'f2', code: 'F2', title: 'Absence de registre des garanties', desc: 'Pas de suivi centralisé des garanties bancaires émises.', type: 'design', level: 'medium', controlIds: ['c3'] }
  ];
  auditData.a1 = d1;
  actions.push(
    { id: 'ac1', title: 'Paramétrer la double validation dans l\'outil de paiement', owner: 'Group Treasurer', ownerEmail: 'treasurer@demo.local', due: '2027-03-31', status: 'open', auditId: 'a1', findingId: 'f1', level: '', controlIds: [], comment: '', closedAt: '', reminders: [] },
    { id: 'ac2', title: 'Mettre en place un registre centralisé des garanties', owner: 'Treasury Manager', ownerEmail: 'treasury@demo.local', due: '2026-12-15', status: 'closed', auditId: 'a1', findingId: 'f2', level: '', controlIds: [], comment: '', closedAt: '2026-11-30', reminders: [] },
    { id: 'ac3', title: 'Formaliser la politique de gestion des accès privilégiés', owner: 'CISO', ownerEmail: 'ciso@demo.local', due: '2026-10-31', status: 'open', auditId: '', findingId: '', level: 'medium', controlIds: [], comment: 'Action legacy', closedAt: '', reminders: ['2026-11-15'] }
  );
  var dep = P('Product Deployment');
  var d2 = emptyAuditData();
  d2.steps[0].status = 'done'; d2.steps[1].status = 'done'; d2.steps[2].status = 'wip';
  d2.controls = [{ id: 'c5', processId: dep, subProcess: 'Go-live', riskId: 'r4', riskDesc: 'Mise en production non maîtrisée', code: 'SAS-01', existing: true, desc: 'Go-live validé par comité de déploiement', owner: 'Head of Delivery', ctype: 'Manual', freq: 'Ad hoc' }].map(normControl);
  d2.tests = [{ id: 't4', code: 'T1', desc: 'Revue des PV de go-live', controlIds: ['c5'], result: '' }];
  auditData.a2 = d2;
  // Échéances de démo au format AuditFlow YYYYQQ
  actions.forEach(function (x) { var m = String(x.due).match(/^(\d{4})-(\d{2})-\d{2}$/); if (m) x.due = m[1] + 'Q' + (Math.floor((+m[2] - 1) / 3) + 1); });
  return { users: users, processes: processes, risks: risks, plan: plan, actions: actions, auditData: auditData };
}
