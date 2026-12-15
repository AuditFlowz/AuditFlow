// ═══════════════════════════════════════════════════════════
//  graph.js — Couche données Microsoft Graph / SharePoint
// ═══════════════════════════════════════════════════════════

var DB = {
  users:     [],
  auditPlan: [],
  processes: [],
  actions:   [],
  auditData: {},
  history:   [],
};

// ── Token Microsoft Graph via MSAL ───────────────────────────
var _graphToken = null;
var _msalApp = null;
var _graphTokenPromise = null;

async function getMsalApp() {
  if (_msalApp) return _msalApp;
  if (!window.msal) { console.warn('[Graph] MSAL not loaded'); return null; }
  _msalApp = new window.msal.PublicClientApplication({
    auth: {
      clientId: AUDITFLOW_CONFIG.clientId,
      authority: 'https://login.microsoftonline.com/' + AUDITFLOW_CONFIG.tenantId,
      redirectUri: AUDITFLOW_CONFIG.appUrl + '/',
    },
    cache: { cacheLocation: 'sessionStorage', storeAuthStateInCookie: false }
  });
  await _msalApp.initialize();
  // handleRedirectPromise est appelé explicitement dans _doGetGraphToken
  return _msalApp;
}

// Scopes Graph requis par AuditFlow.
// Le grant admin consent a été accordé côté IT Axway pour les 3 scopes additionnels :
//   - Calendars.ReadWrite : recherche de créneaux + création de réunions Outlook
//   - Mail.Send : envoi de mails avec pièces jointes (rapport, MR)
//   - OnlineMeetings.ReadWrite : génération auto du lien Teams
// L'utilisateur doit re-consentir une seule fois (popup OAuth standard) à la première connexion
// après ce changement de scopes.
var GRAPH_SCOPES = [
  'Sites.ReadWrite.All',
  'Files.ReadWrite',
  'User.Read',
  // 'User.ReadBasic.All', // v77.14b.2 : désactivé temporairement (pas encore accordé par admin)
                           //              Le picker M365 fonctionne en mode "saisie email libre" sans cette permission.
                           //              Réactiver dès que l'admin Azure AD accorde le consentement.
  'Calendars.ReadWrite',
  'Mail.Send',
  'OnlineMeetings.ReadWrite'
];
var _redirectCount = 0; // Compteur en mémoire (reset à chaque chargement)

// Stub pour compatibilité avec app.js (l'ancien nom)
async function handleGraphRedirect() {
  // La gestion de redirection est maintenant intégrée dans _doGetGraphToken
  return null;
}

async function getGraphToken() {
  // MSAL gère son propre cache en sessionStorage (cf. getMsalApp).
  // On ne stocke plus le token séparément pour réduire la surface d'attaque XSS :
  // un seul endroit à voler au lieu de deux, et on évite les incohérences quand
  // MSAL renouvelle silencieusement.
  if (_graphToken && _graphToken.exp > Date.now() + 60000) return _graphToken.token;

  // Verrou : si une acquisition est déjà en cours, attendre
  if (_graphTokenPromise) return _graphTokenPromise;

  _graphTokenPromise = _doGetGraphToken().finally(function() { _graphTokenPromise = null; });
  return _graphTokenPromise;
}

async function _doGetGraphToken() {
  try {
    var msalApp = await getMsalApp();
    if (!msalApp) throw new Error('MSAL not available');

    // Capturer token si on revient d'une redirection MSAL (cas rare)
    try {
      var redirectResp = await msalApp.handleRedirectPromise();
      if (redirectResp && redirectResp.accessToken) {
        _graphToken = {
          token: redirectResp.accessToken,
          exp: redirectResp.expiresOn ? redirectResp.expiresOn.getTime() : Date.now() + 3500000,
        };
        console.log('[MSAL] Token via redirection ✓');
        return _graphToken.token;
      }
    } catch(e) {
      console.warn('[MSAL] handleRedirectPromise:', e.message);
    }

    // Récupérer l'email SSO pour loginHint
    var email = null;
    try {
      var res = await fetch('/.auth/me');
      var data = await res.json();
      if (data && data.clientPrincipal) email = data.clientPrincipal.userDetails;
    } catch(e) {}

    var accounts = msalApp.getAllAccounts();
    var account = accounts[0];

    // ÉTAPE 1 : Essai silencieux avec account en cache
    if (account) {
      try {
        var tokenResp = await msalApp.acquireTokenSilent({
          account: account,
          scopes: GRAPH_SCOPES,
        });
        _graphToken = {
          token: tokenResp.accessToken,
          exp: tokenResp.expiresOn ? tokenResp.expiresOn.getTime() : Date.now() + 3500000,
        };
        console.log('[MSAL] Token acquis silencieusement (cache) ✓');
        return _graphToken.token;
      } catch(e) {
        console.warn('[MSAL] acquireTokenSilent a échoué:', e.message);
      }
    }

    // ÉTAPE 2 : ssoSilent avec le loginHint (utilise les cookies Microsoft existants)
    // Cette étape marche en navigation normale quand l'utilisateur est connecté à Office/Teams
    if (email) {
      try {
        console.log('[MSAL] Tentative ssoSilent avec', email);
        var ssoResp = await msalApp.ssoSilent({
          loginHint: email,
          scopes: GRAPH_SCOPES,
        });
        _graphToken = {
          token: ssoResp.accessToken,
          exp: ssoResp.expiresOn ? ssoResp.expiresOn.getTime() : Date.now() + 3500000,
        };
        console.log('[MSAL] Token acquis via ssoSilent ✓');
        return _graphToken.token;
      } catch(e) {
        console.warn('[MSAL] ssoSilent a échoué:', e.message);
      }
    }

    // ÉTAPE 3 : Dernier recours - acquireTokenPopup (pas loginRedirect qui boucle)
    // On n'essaie cette étape qu'une seule fois par chargement de page
    if (_redirectCount >= 1) {
      throw new Error('Impossible d\'obtenir le token. Essayez de rafraîchir la page ou de vous reconnecter.');
    }
    _redirectCount++;

    console.log('[MSAL] Fallback : popup pour obtenir le token');
    var popupResp = await msalApp.acquireTokenPopup({
      loginHint: email || undefined,
      scopes: GRAPH_SCOPES,
    });
    _graphToken = {
      token: popupResp.accessToken,
      exp: popupResp.expiresOn ? popupResp.expiresOn.getTime() : Date.now() + 3500000,
    };
    console.log('[MSAL] Token acquis via popup ✓');
    return _graphToken.token;

  } catch(e) {
    console.error('[Graph] Token error:', e.message);
    return null;
  }
}

// ── Appel Graph API générique ────────────────────────────────
async function graphCall(method, url, body, extraHeaders) {
  var token = await getGraphToken();
  var headers = { 'Content-Type': 'application/json' };
  if (extraHeaders) for (var hk in extraHeaders) headers[hk] = extraHeaders[hk];
  if (token) headers['Authorization'] = 'Bearer ' + token;
  var opts = { method: method, headers: headers };
  if (body) opts.body = JSON.stringify(body);
  var res = await fetch('https://graph.microsoft.com/v1.0' + url, opts);
  if (!res.ok) {
    var err = await res.text();
    console.error('[Graph]', method, url, res.status, err);
    throw new Error('Graph API error ' + res.status + ': ' + err);
  }
  if (res.status === 204) return null;
  return await res.json();
}

// ── Récupérer l'ID du site SharePoint ───────────────────────
async function getSiteId() {
  if (AUDITFLOW_CONFIG.siteId) return AUDITFLOW_CONFIG.siteId;
  var u = new URL(AUDITFLOW_CONFIG.siteUrl);
  var data = await graphCall('GET', '/sites/' + u.hostname + ':/' + u.pathname.replace(/^\//, ''));
  AUDITFLOW_CONFIG.siteId = data.id;
  return data.id;
}

async function getDriveId() {
  if (AUDITFLOW_CONFIG.driveId) return AUDITFLOW_CONFIG.driveId;
  var siteId = await getSiteId();
  var data = await graphCall('GET', '/sites/' + siteId + '/drive');
  AUDITFLOW_CONFIG.driveId = data.id;
  return data.id;
}

// ════════════════════════════════════════════════════════════════
//  SHAREPOINT — Upload de fichiers (Kick-off PPT, Rapport...)
//
//  Structure cible : /Documents/AuditFlow/Audits/{année}/{titre audit}/
//  Permission requise : Files.ReadWrite (déjà accordée)
// ════════════════════════════════════════════════════════════════

/**
 * Slugifie un titre d'audit pour utilisation dans un chemin SharePoint.
 * SharePoint interdit certains caractères dans les noms de dossiers/fichiers.
 * Caractères interdits : * " : < > ? / \ | et certains autres.
 */
function _slugifyForSharePoint(s) {
  return (s || '')
    .replace(/[\*\"\:\<\>\?\/\\\|]/g, '_')  // chars interdits SP → _
    .replace(/\s+/g, ' ')                    // espaces multiples → 1 espace
    .trim()
    .substring(0, 80);                       // limiter longueur (SP a une limite de path)
}

/**
 * Crée (ou récupère) un dossier dans la doc library SharePoint, en créant
 * récursivement les dossiers parents si besoin.
 *
 * @param {Array<string>} pathSegments — segments du chemin (ex: ['AuditFlow', 'Audits', '2025', 'BU Maroc'])
 * @returns {Promise<Object>} le driveItem du dossier final
 */
async function _ensureFolderPath(pathSegments) {
  var driveId = await getDriveId();
  var currentPath = '';
  var lastFolder = null;

  for (var i = 0; i < pathSegments.length; i++) {
    var seg = pathSegments[i];
    if (!seg) continue;
    var newPath = currentPath ? currentPath + '/' + seg : seg;
    // Tenter de récupérer le dossier
    try {
      var endpoint = '/drives/' + driveId + '/root:/' + encodeURIComponent(newPath);
      lastFolder = await graphCall('GET', endpoint);
    } catch (e) {
      // 404 → on crée
      // Le parent : tout sauf le dernier segment
      var parentEndpoint = currentPath
        ? '/drives/' + driveId + '/root:/' + encodeURIComponent(currentPath) + ':/children'
        : '/drives/' + driveId + '/root/children';
      console.log('[SP] Création dossier:', newPath);
      lastFolder = await graphCall('POST', parentEndpoint, {
        name: seg,
        folder: {},
        '@microsoft.graph.conflictBehavior': 'replace'
      });
    }
    currentPath = newPath;
  }
  return lastFolder;
}

/**
 * Récupère (ou crée) le dossier SharePoint dédié à un audit.
 * Structure : /AuditFlow/Audits/{année}/{titre audit slugifié}/
 *
 * @param {Object} audit — l'objet audit ({titre, annee})
 * @returns {Promise<{folder, path}>} le driveItem du dossier + son chemin
 */
async function getOrCreateAuditFolder(audit) {
  var annee = String(audit.annee || new Date().getFullYear());
  var titre = _slugifyForSharePoint(audit.titre || 'Audit_' + audit.id);
  var pathSegments = ['AuditFlow', 'Audits', annee, titre];
  var folder = await _ensureFolderPath(pathSegments);
  return {
    folder: folder,
    path: pathSegments.join('/')
  };
}

/**
 * Upload un fichier (Blob ou ArrayBuffer) vers SharePoint à un chemin donné.
 * Si le fichier existe déjà, il est REMPLACÉ (conflictBehavior: replace).
 *
 * @param {string} folderPath — chemin du dossier (ex: 'AuditFlow/Audits/2025/BU Maroc 2025')
 * @param {string} fileName — nom du fichier (ex: 'KickOff.pptx')
 * @param {Blob|ArrayBuffer} content — contenu du fichier
 * @returns {Promise<Object>} le driveItem créé { id, name, webUrl, ... }
 */
async function uploadFileToSharePoint(folderPath, fileName, content) {
  var driveId = await getDriveId();
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  // Upload simple (< 4 MB) ou sessions pour fichiers plus gros
  // Les PPT générés font typiquement < 1 MB, donc upload simple suffit
  // Si le fichier dépasse 4 MB, il faudra implémenter une upload session
  var blob = content instanceof Blob ? content : new Blob([content]);
  if (blob.size > 4 * 1024 * 1024) {
    return await _uploadLargeFile(driveId, folderPath, fileName, blob, token);
  }

  // Upload simple : PUT direct
  var url = 'https://graph.microsoft.com/v1.0/drives/' + driveId
    + '/root:/' + encodeURIComponent(folderPath + '/' + fileName) + ':/content';
  var resp = await fetch(url, {
    method: 'PUT',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': blob.type || 'application/octet-stream'
    },
    body: blob
  });
  if (!resp.ok) {
    var errText = await resp.text();
    console.error('[SP Upload] error:', resp.status, errText);
    throw new Error('Upload échoué (' + resp.status + ') : ' + errText.slice(0, 200));
  }
  var driveItem = await resp.json();
  console.log('[SP Upload] OK:', driveItem.name, '→', driveItem.webUrl);
  return driveItem;
}

/**
 * Upload pour fichiers > 4 MB (utilise une upload session).
 * Découpé en chunks de 5 MB.
 */
async function _uploadLargeFile(driveId, folderPath, fileName, blob, token) {
  // 1. Créer une upload session
  var sessionUrl = 'https://graph.microsoft.com/v1.0/drives/' + driveId
    + '/root:/' + encodeURIComponent(folderPath + '/' + fileName) + ':/createUploadSession';
  var sessionResp = await fetch(sessionUrl, {
    method: 'POST',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
    body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'replace' } })
  });
  if (!sessionResp.ok) throw new Error('Upload session creation failed: ' + sessionResp.status);
  var session = await sessionResp.json();

  // 2. Uploader par chunks
  var chunkSize = 5 * 1024 * 1024; // 5 MB
  var totalSize = blob.size;
  var offset = 0;
  var lastResp = null;
  while (offset < totalSize) {
    var end = Math.min(offset + chunkSize, totalSize);
    var chunk = blob.slice(offset, end);
    var chunkResp = await fetch(session.uploadUrl, {
      method: 'PUT',
      headers: {
        'Content-Length': String(chunk.size),
        'Content-Range': 'bytes ' + offset + '-' + (end - 1) + '/' + totalSize
      },
      body: chunk
    });
    if (!chunkResp.ok && chunkResp.status !== 202) {
      throw new Error('Chunk upload failed at offset ' + offset + ': ' + chunkResp.status);
    }
    if (chunkResp.status === 200 || chunkResp.status === 201) {
      lastResp = await chunkResp.json();
    }
    offset = end;
  }
  console.log('[SP Upload] Large file OK:', fileName);
  return lastResp;
}

/**
 * Copie un fichier SharePoint vers un nouveau nom (dans le même dossier ou un autre).
 * Utilisé pour la promotion draft → final (Approche A).
 *
 * Microsoft Graph supporte la copie via /drives/{id}/items/{id}/copy mais c'est ASYNCHRONE
 * (renvoie 202 Accepted + un Location). Pour simplifier, on télécharge le contenu et on
 * le ré-uploade avec le nouveau nom (synchrone, robuste pour des PPT < quelques MB).
 *
 * @param {string} folderPath — dossier (ex: 'AuditFlow/Audits/2026/Maroc')
 * @param {string} sourceName — fichier source (ex: 'KickOff_draft.pptx')
 * @param {string} targetName — fichier cible (ex: 'KickOff_final.pptx')
 * @returns {Promise<Object>} le driveItem du fichier cible créé
 */
async function copyFileInSharePoint(folderPath, sourceName, targetName) {
  var driveId = await getDriveId();
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  // 1. Télécharger le contenu du fichier source
  var srcUrl = 'https://graph.microsoft.com/v1.0/drives/' + driveId
    + '/root:/' + encodeURIComponent(folderPath + '/' + sourceName) + ':/content';
  var srcResp = await fetch(srcUrl, {
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + token }
  });
  if (!srcResp.ok) {
    throw new Error('Source introuvable (' + srcResp.status + ') : ' + sourceName);
  }
  var blob = await srcResp.blob();

  // 2. Uploader avec le nouveau nom (replace si existe)
  return await uploadFileToSharePoint(folderPath, targetName, blob);
}

var _listIds = {};
async function getListId(listName) {
  if (_listIds[listName]) return _listIds[listName];
  var siteId = await getSiteId();
  try {
    var data = await graphCall('GET', '/sites/' + siteId + '/lists/' + encodeURIComponent(listName));
    _listIds[listName] = data.id;
    return data.id;
  } catch(e) {
    console.log('[Graph] Création liste:', listName);
    await createList(siteId, listName);
    var data2 = await graphCall('GET', '/sites/' + siteId + '/lists/' + encodeURIComponent(listName));
    _listIds[listName] = data2.id;
    return data2.id;
  }
}

async function createList(siteId, listName) {
  var columns = LIST_SCHEMAS[listName] || [];
  await graphCall('POST', '/sites/' + siteId + '/lists', {
    displayName: listName, columns: columns, list: { template: 'genericList' }
  });
}

var LIST_SCHEMAS = {
  AF_AuditPlan: [
    {name:'af_id',text:{}},{name:'type',text:{}},{name:'titre',text:{}},
    {name:'annee',number:{}},{name:'statut',text:{}},{name:'auditeurs',text:{}},
    {name:'domaine',text:{}},{name:'process',text:{}},{name:'process_id',text:{}},
    {name:'process_ids_json',text:{}},
    {name:'entite',text:{}},{name:'region',text:{}},{name:'pays',text:{}},
    {name:'date_debut',text:{}},{name:'date_fin',text:{}},{name:'step_num',number:{}},
    {name:'categorie',text:{}},{name:'description',text:{}},
    {name:'product_line_ids_json',text:{}},{name:'pl_scope_enabled',text:{}},
  ],
  AF_Processes: [
    {name:'af_id',text:{}},{name:'univers',text:{}},{name:'dom',text:{}},{name:'proc',text:{}},
    {name:'risk',number:{}},{name:'risk_level',text:{}},{name:'archived',boolean:{}},
    {name:'risks_json',text:{}},{name:'y25_json',text:{}},{name:'y26_json',text:{}},
    {name:'y27_json',text:{}},{name:'y28_json',text:{}},
    {name:'risk_refs_json',text:{}},
  ],
  // BU Work Program — entrées liées aux Process de l'Audit Universe
  // Chaque entrée = { auditProcessId, tests: [...] }
  // Note : la colonne SharePoint s'appelle toujours `sub_processes_json` pour
  // éviter une migration SharePoint, mais elle stocke maintenant les tests
  // directement (structure aplatie : Process > Tests, sans niveau sous-processus).
  BU_Processes: [
    {name:'af_id',text:{}},{name:'audit_process_id',text:{}},
    {name:'sub_processes_json',text:{}},
  ],
  AF_Actions: [
    {name:'af_id',text:{}},{name:'audit',text:{}},
    {name:'resp',text:{}},{name:'dept',text:{}},{name:'ent',text:{}},
    {name:'year',number:{}},{name:'quarter',text:{}},{name:'status',text:{}},
    {name:'pct',number:{}},{name:'from_finding',boolean:{}},{name:'finding_title',text:{}},
    // v77.14a
    {name:'audit_id',text:{}},{name:'audit_year',number:{}},{name:'finding_id',text:{}},
    {name:'owner_name',text:{}},{name:'owner_email',text:{}},
    {name:'deadline_history',text:{}},{name:'status_history',text:{}},
    {name:'follow_up_by',text:{}},{name:'follow_up_date',text:{}},{name:'follow_up_notes',text:{}},
  ],
  AF_AuditData: [
    {name:'af_id',text:{}},{name:'tasks_json',text:{}},{name:'controls_json',text:{}},
    {name:'findings_json',text:{}},{name:'mgt_resp_json',text:{}},
    {name:'docs_json',text:{}},{name:'notes',text:{}},
    {name:'maturity_json',text:{}},{name:'risk_links_json',text:{}},
    {name:'audit_risks_json',text:{}},{name:'step_states_json',text:{}},
    {name:'prep_notes_json',text:{}},{name:'rev_notes_json',text:{}},{name:'wcgw_json',text:{}},
    {name:'kickoff_prep_json',text:{}},{name:'work_program_bu_json',text:{}},
    {name:'issues_json',text:{}},
    {name:'exec_summary_header',text:{}},
    {name:'data_analyses_json',text:{}}, // v77.16a : analyses de données (Data Analysis module)
  ],
  AF_History: [{name:'af_type',text:{}},{name:'msg',text:{}},{name:'user_name',text:{}}],
  AF_Users: [
    {name:'af_id',text:{}},{name:'email',text:{}},{name:'name',text:{}},
    {name:'role',text:{}},{name:'initials',text:{}},{name:'status',text:{}},
    {name:'source',text:{}},
  ],
  AF_Structure: [
    {name:'af_id',text:{}},{name:'region',text:{}},{name:'country',text:{}},
    {name:'companies_json',text:{}},
  ],
  AF_RiskUniverse: [
    {name:'af_id',text:{}},{name:'level',text:{}},{name:'parent_id',text:{}},
    {name:'risk_title',text:{}},{name:'description',text:{}},
    {name:'probability',text:{}},{name:'impact',text:{}},
    {name:'impact_types_json',text:{}},
  ],
  AF_ProductLines: [
    {name:'af_id',text:{}},{name:'pl_name',text:{}},{name:'society',text:{}},
    {name:'countries_json',text:{}},{name:'description',text:{}},
  ],
  AF_ControlsLibrary: [
    {name:'af_id',text:{}},{name:'framework',text:{}},{name:'domain',text:{}},
    {name:'code',text:{}},{name:'lib_name',text:{}},{name:'description',text:{}},
    {name:'wcgw_typical',text:{}},{name:'nature',text:{}},{name:'frequency',text:{}},
    {name:'key',text:{}},{name:'design_default',text:{}},{name:'owner_type',text:{}},
    {name:'test_procedures',text:{}},{name:'applies_to_domains',text:{}},{name:'archived',text:{}},
  ],
  AF_Config: [
    {name:'af_id',text:{}},{name:'value_json',text:{}},
  ],
};

// ── Correspondance noms affichés / noms internes (listes AF2_* créées par import Excel : field_1, field_2…)
var _colMaps = {};
async function getColMap(listName) {
  if (!/^AF2_/.test(listName)) return null;
  if (_colMaps[listName]) return _colMaps[listName];
  var siteId = await getSiteId();
  var listId = await getListId(listName);
  var cols = await graphCall('GET', '/sites/' + siteId + '/lists/' + listId + '/columns?$top=200');
  var m = { to: {}, from: {} };
  ((cols && cols.value) || []).forEach(function (c) {
    if (c.name !== c.displayName && /^field_\d+$/.test(c.name)) { m.to[c.displayName] = c.name; m.from[c.name] = c.displayName; }
  });
  _colMaps[listName] = m;
  return m;
}
function _mapKeys(obj, dict) {
  var out = {};
  for (var k in obj) out[dict[k] || k] = obj[k];
  return out;
}

async function listItems(listName, filter) {
  var siteId = await getSiteId();
  var listId = await getListId(listName);
  var m = await getColMap(listName);
  var url = '/sites/' + siteId + '/lists/' + listId + '/items?expand=fields&$top=999';
  if (filter) {
    if (m) filter = filter.replace(/fields\/([A-Za-z0-9_]+)/g, function (_, n) { return 'fields/' + (m.to[n] || n); });
    url += '&$filter=' + encodeURIComponent(filter);
  }
  var data = await graphCall('GET', url, null, filter ? { 'Prefer': 'HonorNonIndexedQueriesWarningMayFailRandomly' } : null);
  var items = (data && data.value) || [];
  if (m) items.forEach(function (it) { if (it.fields) it.fields = _mapKeys(it.fields, m.from); });
  return items;
}

async function createItem(listName, fields) {
  var siteId = await getSiteId();
  var listId = await getListId(listName);
  var m = await getColMap(listName);
  return await graphCall('POST', '/sites/' + siteId + '/lists/' + listId + '/items', { fields: m ? _mapKeys(fields, m.to) : fields });
}

async function updateItem(listName, spItemId, fields) {
  var siteId = await getSiteId();
  var listId = await getListId(listName);
  var m = await getColMap(listName);
  await graphCall('PATCH', '/sites/' + siteId + '/lists/' + listId + '/items/' + spItemId + '/fields', m ? _mapKeys(fields, m.to) : fields);
}

async function deleteItem(listName, spItemId) {
  var siteId = await getSiteId();
  var listId = await getListId(listName);
  await graphCall('DELETE', '/sites/' + siteId + '/lists/' + listId + '/items/' + spItemId);
}

var _spIdCache = {};
async function findSpItemId(listName, afId) {
  var cacheKey = listName + '::' + afId;
  if (_spIdCache[cacheKey]) return _spIdCache[cacheKey];
  var items = await listItems(listName, "fields/af_id eq '" + afId + "'");
  if (items.length) { _spIdCache[cacheKey] = items[0].id; return items[0].id; }
  return null;
}

async function spUpsert(listName, afId, fields) {
  // Blocage viewer : interdit toute modification
  if (typeof CU !== 'undefined' && CU && CU.role === 'viewer') {
    console.warn('[SP] Upsert bloqué — utilisateur en lecture seule');
    if (typeof toast === 'function') toast('Accès en lecture seule');
    return;
  }
  try {
    var spId = await findSpItemId(listName, afId);
    if (spId) {
      await updateItem(listName, spId, fields);
    } else {
      var created = await createItem(listName, Object.assign({ af_id: afId }, fields));
      _spIdCache[listName + '::' + afId] = created.id;
    }
    console.log('[SP] Saved', listName, afId);
  } catch(e) {
    console.error('[SP] Upsert error', listName, afId, e.message);
    if (typeof toast === 'function') toast('Erreur sauvegarde: ' + e.message);
  }
}

// v77.14b.1 : variante qui propage l'erreur (utilisée par saveAction pour fallback)
async function _spUpsertOrThrow(listName, afId, fields) {
  // Blocage viewer
  if (typeof CU !== 'undefined' && CU && CU.role === 'viewer') {
    console.warn('[SP] Save bloqué — utilisateur en lecture seule');
    if (typeof toast === 'function') toast('Accès en lecture seule');
    throw new Error('Read-only');
  }
  var spId = await findSpItemId(listName, afId);
  if (spId) {
    await updateItem(listName, spId, fields);
  } else {
    var created = await createItem(listName, Object.assign({ af_id: afId }, fields));
    _spIdCache[listName + '::' + afId] = created.id;
  }
  console.log('[SP] Saved', listName, afId);
}

async function spDelete(listName, afId) {
  // Blocage viewer : interdit toute suppression
  if (typeof CU !== 'undefined' && CU && CU.role === 'viewer') {
    console.warn('[SP] Delete bloqué — utilisateur en lecture seule');
    if (typeof toast === 'function') toast('Accès en lecture seule');
    return;
  }
  try {
    var spId = await findSpItemId(listName, afId);
    if (spId) { await deleteItem(listName, spId); delete _spIdCache[listName + '::' + afId]; }
  } catch(e) { console.error('[SP] Delete error', listName, afId, e.message); }
}

// ════════════════════════════════════════════════════════════
//  v77.14b.2 : Envoi d'emails via Microsoft Graph /sendMail
// ════════════════════════════════════════════════════════════
// Envoie un email depuis la boîte de l'utilisateur connecté.
// Permission requise : Mail.Send (déjà dans GRAPH_SCOPES).
// payload : { toEmail, toName, subject, body }
async function graphSendMail(payload) {
  if (!payload || !payload.toEmail || !payload.subject) {
    throw new Error('Email payload incomplet');
  }
  var token = await getGraphToken();
  if (!token) throw new Error('Pas de token Graph');

  var mailMessage = {
    message: {
      subject: payload.subject,
      body: {
        contentType: 'Text', // texte brut (cohérent avec mailto:)
        content: payload.body || '',
      },
      toRecipients: [
        {
          emailAddress: {
            address: payload.toEmail,
            name: payload.toName || payload.toEmail,
          },
        },
      ],
    },
    saveToSentItems: true, // garde une copie dans "Éléments envoyés" de l'utilisateur
  };

  var res = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
    method: 'POST',
    headers: {
      'Authorization': 'Bearer ' + token,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(mailMessage),
  });

  if (!res.ok) {
    var errTxt = await res.text();
    console.error('[Graph] sendMail failed', res.status, errTxt);
    throw new Error('Envoi échoué ('+res.status+') : ' + errTxt);
  }
  // 202 Accepted = succès
  return true;
}

// ════════════════════════════════════════════════════════════
//  v77.14b : Recherche d'utilisateurs Microsoft 365 (annuaire)
// ════════════════════════════════════════════════════════════
// Cache simple pour éviter de spam Graph API (clé: query, valeur: résultats)
var _graphUserCache = {};

// Recherche d'utilisateurs M365 par nom ou email. Retourne max 10 résultats.
// Format de retour : [{displayName, mail, jobTitle, userPrincipalName}, ...]
// Gère gracieusement les erreurs (permissions manquantes, etc.) → retourne []
// ════════════════════════════════════════════════════════════
//  v77.16b3 : Data Analysis — persistance fichiers sources sur SharePoint
// ════════════════════════════════════════════════════════════

// Upload un fichier d'analyse vers SharePoint dans le dossier "analyses/<analysisId>/" de l'audit.
// Retourne le driveItem créé (contient .id qui sera stocké pour retrouver le fichier).
async function daUploadAnalysisFile(audit, analysisId, fileName, blob) {
  if (!audit || !audit.titre) throw new Error('Audit invalide');
  if (!analysisId) throw new Error('analysisId manquant');
  // Réutilise le helper existant uploadFileToSharePoint avec sous-dossier
  var annee = String(audit.annee || new Date().getFullYear());
  var titre = _slugifyForSharePoint(audit.titre || 'Audit_' + audit.id);
  var pathSegments = ['AuditFlow', 'Audits', annee, titre, 'analyses', _slugifyForSharePoint(analysisId)];
  await _ensureFolderPath(pathSegments);
  var folderPath = pathSegments.join('/');
  var driveItem = await uploadFileToSharePoint(folderPath, fileName, blob);
  console.log('[daUpload] OK:', fileName, '→', driveItem.webUrl);
  return driveItem;
}

// Télécharge un fichier d'analyse depuis SP par son driveItemId.
// Retourne un Blob.
async function daDownloadAnalysisFile(driveItemId) {
  if (!driveItemId) throw new Error('driveItemId manquant');
  var driveId = await getDriveId();
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  var url = 'https://graph.microsoft.com/v1.0/drives/' + driveId + '/items/' + driveItemId + '/content';
  var resp = await fetch(url, {
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!resp.ok) {
    var errText = await resp.text();
    console.error('[daDownload] error:', resp.status, errText);
    throw new Error('Téléchargement échoué (' + resp.status + ') : ' + errText.slice(0, 200));
  }
  return await resp.blob();
}

// Liste tous les fichiers présents dans le dossier "analyses/" de l'audit.
// Retourne [{id, name, size, webUrl, analysisId, parentFolder}, ...]
// Utilisé pour le pool de fichiers réutilisables (étape 2 wizard).
async function daListAnalysisFilesForAudit(audit) {
  if (!audit || !audit.titre) return [];
  try {
    var driveId = await getDriveId();
    var token = await getGraphToken();
    if (!token) return [];
    var annee = String(audit.annee || new Date().getFullYear());
    var titre = _slugifyForSharePoint(audit.titre || 'Audit_' + audit.id);
    var basePath = ['AuditFlow', 'Audits', annee, titre, 'analyses'].join('/');

    // 1) Trouver le dossier "analyses" — s'il n'existe pas, retourner []
    var folderUrl = 'https://graph.microsoft.com/v1.0/drives/' + driveId + '/root:/' + encodeURIComponent(basePath) + ':/children';
    var resp = await fetch(folderUrl, {
      method: 'GET',
      headers: { 'Authorization': 'Bearer ' + token },
    });
    if (resp.status === 404) return []; // dossier "analyses" pas encore créé
    if (!resp.ok) {
      console.warn('[daListFiles] folder list failed:', resp.status);
      return [];
    }
    var data = await resp.json();
    // 2) Pour chaque sous-dossier (= 1 analysis), lister son contenu
    var results = [];
    var subFolders = (data.value || []).filter(function(x){ return x.folder; });
    for (var i = 0; i < subFolders.length; i++) {
      var sub = subFolders[i];
      var subUrl = 'https://graph.microsoft.com/v1.0/drives/' + driveId + '/items/' + sub.id + '/children';
      var subResp = await fetch(subUrl, { headers: {'Authorization': 'Bearer ' + token} });
      if (!subResp.ok) continue;
      var subData = await subResp.json();
      (subData.value || []).forEach(function(it){
        if (!it.file) return; // skip dossiers
        results.push({
          id: it.id,
          name: it.name,
          size: it.size,
          webUrl: it.webUrl,
          analysisId: sub.name, // le nom du sous-dossier = id analysis slugifié
          parentFolder: sub.name,
        });
      });
    }
    return results;
  } catch(e) {
    console.warn('[daListFiles] error:', e.message);
    return [];
  }
}


async function graphSearchUsers(query) {
  query = (query || '').trim();
  if (query.length < 2) return [];

  // Cache HIT
  if (_graphUserCache[query]) return _graphUserCache[query];

  try {
    // L'API /users supporte $search avec ConsistencyLevel: eventual
    // Recherche fuzzy sur displayName, mail, userPrincipalName, givenName, surname
    var token = await getGraphToken();
    if (!token) {
      console.warn('[Graph] Pas de token pour search users');
      return [];
    }
    // Échapper les caractères spéciaux dans la query
    var safeQuery = query.replace(/"/g, '');
    var url = 'https://graph.microsoft.com/v1.0/users'
      + '?$search="displayName:' + encodeURIComponent(safeQuery) + '" OR "mail:' + encodeURIComponent(safeQuery) + '"'
      + '&$select=displayName,mail,jobTitle,userPrincipalName'
      + '&$top=10';

    var res = await fetch(url, {
      method: 'GET',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'ConsistencyLevel': 'eventual', // requis pour $search
      },
    });

    if (!res.ok) {
      // 403 = permission manquante (User.Read.All), 401 = token, autres = bug
      var errTxt = await res.text();
      console.warn('[Graph] search users failed', res.status, errTxt);
      _graphUserCache[query] = []; // cache aussi l'échec pour pas re-tenter
      return [];
    }
    var data = await res.json();
    var users = (data.value || []).filter(function(u){ return u.mail; }); // sans mail = inutile
    _graphUserCache[query] = users;
    return users;
  } catch(e) {
    console.warn('[Graph] graphSearchUsers exception', e.message);
    return [];
  }
}

// ════════════════════════════════════════════════════════════
//  CHARGEMENT DES DONNÉES
// ════════════════════════════════════════════════════════════
async function loadAllData() {
  try {
    var [usersRaw, planRaw, procRaw, actRaw, histRaw] = await Promise.all([
      listItems('AF_Users'), listItems('AF_AuditPlan'), listItems('AF_Processes'),
      listItems('AF_Actions'), listItems('AF_History'),
    ]);

    DB.users = usersRaw.map(function(r){ var f=r.fields; return {
      id:f.af_id, name:f.name||f.Title, email:f.email, role:f.role||'auditeur',
      initials:f.initials||'', status:f.status||'actif', source:f.source||'local',
      experience:f.experience||'', academics:f.academics||'', photoFilename:f.photo_filename||'',
    };});

    DB.auditPlan = planRaw.map(function(r){
      var f=r.fields;
      // Support multi-processus : priorité à process_ids_json (nouveau) sinon fallback sur process_id (ancien)
      var processIds = tryParse(f.process_ids_json, null);
      if (!Array.isArray(processIds) || !processIds.length) {
        // Migration auto : utilise process_id (ancien champ mono)
        processIds = f.process_id ? [f.process_id] : [];
      }
      return {
        id:f.af_id, type:f.type, titre:f.titre||f.Title, annee:parseInt(f.annee)||2026,
        statut:f.statut||'Planifié', auditeurs:tryParse(f.auditeurs,[]),
        domaine:f.domaine, process:f.process,
        processId:f.process_id,        // gardé pour compat affichage
        processIds: processIds,        // NOUVEAU — tableau d'IDs de processus
        entite:f.entite, region:f.region, pays:tryParse(f.pays,[]),
        dateDebut:f.date_debut||'', dateFin:f.date_fin||'',
        step:f.step_num!=null&&f.step_num!==undefined?parseInt(f.step_num):undefined,
        categorie:f.categorie||'',     // NOUVEAU — pour les missions "Other"
        description:f.description||'', // NOUVEAU — description libre
        productLineIds: tryParse(f.product_line_ids_json, []),
        plScopeEnabled: f.pl_scope_enabled === 'true' || f.pl_scope_enabled === true,
      };
    });

    DB.processes = procRaw.map(function(r){ var f=r.fields; return {
      id:f.af_id, univers:f.univers||'', dom:f.dom, proc:f.proc||f.Title, risk:parseInt(f.risk)||1,
      riskLevel:f.risk_level||'faible', archived:f.archived||false,
      risks:tryParse(f.risks_json,[]),
      riskRefs: tryParse(f.risk_refs_json, []), // IDs de risques du Risk Universe
      y25:tryParse(f.y25_json,null), y26:tryParse(f.y26_json,null),
      y27:tryParse(f.y27_json,null), y28:tryParse(f.y28_json,null),
    };});
    // DEBUG : afficher le nombre de process qui ont des riskRefs
    var withRefs = DB.processes.filter(function(p){return p.riskRefs && p.riskRefs.length;});
    console.log('[SP] Processes avec riskRefs:', withRefs.length, '/', DB.processes.length);
    if (withRefs.length) {
      withRefs.forEach(function(p){console.log('  •', p.proc, '→', p.riskRefs.length, 'risque(s):', p.riskRefs);});
    }

    DB.actions = actRaw.map(function(r){ var f=r.fields;
      // v77.14a : nouveaux champs (deadlineHistory, statusHistory, ownerEmail, ownerName, auditId, auditYear, findingId)
      // Persistés en JSON dans des champs texte SP pour rester compat avec le schéma existant
      var parseSafe = function(s){ try { return JSON.parse(s||'[]'); } catch(e) { return []; } };
      return {
        id:f.af_id, title:f.title||f.Title, audit:f.audit, resp:f.resp, dept:f.dept, ent:f.ent,
        year:parseInt(f.year)||2026, quarter:f.quarter, status:f.status||'Non démarré',
        pct:parseInt(f.pct)||0, fromFinding:f.from_finding||false, findingTitle:f.finding_title||null,
        // v77.14a nouveaux champs
        auditId: f.audit_id || null,
        auditYear: f.audit_year ? parseInt(f.audit_year) : null,
        findingId: f.finding_id || null,
        ownerName: f.owner_name || null,
        ownerEmail: f.owner_email || null,
        deadlineHistory: parseSafe(f.deadline_history),
        statusHistory: parseSafe(f.status_history),
        followUpBy: f.follow_up_by || null,
        followUpDate: f.follow_up_date || null,
        followUpNotes: f.follow_up_notes || null,
      };
    });

    DB.history = histRaw.map(function(r){ var f=r.fields; return {
      type:f.af_type, msg:f.msg||f.Title, user:f.user_name,
      date:new Date(r.createdDateTime||Date.now()).toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'}),
    };});

    AUDIT_PLAN=DB.auditPlan; PROCESSES=DB.processes; ACTIONS=DB.actions;
    HISTORY_LOG=DB.history; USERS=DB.users;

    // ── Charger les nouvelles listes (Structure / RiskUniverse / ProductLines) ──
    // Si une liste n'existe pas, on ne bloque pas le chargement des autres
    try {
      var structRaw = await listItems('AF_Structure');
      GROUP_STRUCTURE = structRaw.map(function(r){
        var f = r.fields;
        return {
          id: f.af_id, region: f.region || '', country: f.country || '',
          companies: tryParse(f.companies_json, []),
        };
      });
      console.log('[SP] Structure loaded:', GROUP_STRUCTURE.length, 'countries');
    } catch(e){ console.warn('[SP] AF_Structure not found or empty:', e.message); GROUP_STRUCTURE = []; }

    try {
      var riskRaw = await listItems('AF_RiskUniverse');
      RISK_UNIVERSE = riskRaw.map(function(r){
        var f = r.fields;
        return {
          id: f.af_id, level: f.level || 'group',
          parentId: f.parent_id || '',
          title: f.risk_title || f.title || f.Title || '',
          description: f.description || '',
          probability: f.probability || '',
          impact: f.impact || '',
          impactTypes: tryParse(f.impact_types_json, []),
        };
      });
      console.log('[SP] RiskUniverse loaded:', RISK_UNIVERSE.length, 'risks');
    } catch(e){ console.warn('[SP] AF_RiskUniverse not found or empty:', e.message); RISK_UNIVERSE = []; }

    try {
      var plRaw = await listItems('AF_ProductLines');
      PRODUCT_LINES = plRaw.map(function(r){
        var f = r.fields;
        return {
          id: f.af_id, name: f.pl_name || f.name || f.Title || '',
          society: f.society || '',
          countries: tryParse(f.countries_json, []),
          description: f.description || '',
        };
      });
      console.log('[SP] ProductLines loaded:', PRODUCT_LINES.length, 'PLs');
    } catch(e){ console.warn('[SP] AF_ProductLines not found or empty:', e.message); PRODUCT_LINES = []; }

    // Charger la bibliothèque de contrôles (référentiel COSO/COBIT/ITGC...)
    try {
      var libRaw = await listItems('AF_ControlsLibrary');
      CONTROLS_LIBRARY = libRaw.map(function(r){
        var f = r.fields;
        return {
          id: f.af_id,
          framework: f.framework || '',
          domain: f.domain || '',
          code: f.code || '',
          name: f.lib_name || f.Title || '',
          description: f.description || '',
          wcgwTypical: f.wcgw_typical || '',
          nature: f.nature || '',
          frequency: f.frequency || '',
          key: f.key === true || f.key === 'true' || f.key === 1,
          designDefault: f.design_default || 'Existing',
          ownerType: f.owner_type || '',
          testProcedures: f.test_procedures || '',
          appliesToDomains: tryParse(f.applies_to_domains, []),
          archived: f.archived === true || f.archived === 'true' || f.archived === 1,
        };
      }).filter(function(c){return !c.archived;});
      console.log('[SP] ControlsLibrary loaded:', CONTROLS_LIBRARY.length, 'controls');
    } catch(e){ console.warn('[SP] AF_ControlsLibrary not found or empty:', e.message); CONTROLS_LIBRARY = []; }

    // Charger le référentiel BU Work Program
    // Chaque entrée pointe vers un Process de l'Audit Universe via auditProcessId
    // Structure : { id, auditProcessId, tests: [...] } — Process > Tests directement
    try {
      var buRaw = await listItems('BU_Processes');
      BU_PROCESSES = buRaw.map(function(r){ var f=r.fields; return {
        id: f.af_id,
        auditProcessId: f.audit_process_id || '',
        tests: tryParse(f.sub_processes_json, []),
      };}).filter(function(b){return b.id && b.auditProcessId;});
      console.log('[SP] BU_Processes loaded:', BU_PROCESSES.length, 'entry(ies)');
    } catch(e){
      console.warn('[SP] BU_Processes not found or empty:', e.message);
      BU_PROCESSES = [];
    }

    // Charger Risk Assessment (1 seul item dans AF_RiskAssessment)
    try {
      var raRaw = await listItems('AF_RiskAssessment');
      if (raRaw.length && raRaw[0].fields && raRaw[0].fields.payload_json) {
        DB.riskAssessment = tryParse(raRaw[0].fields.payload_json, null);
        console.log('[SP] RiskAssessment loaded');
      } else {
        DB.riskAssessment = null;
      }
    } catch(e){
      console.warn('[SP] AF_RiskAssessment not found or empty:', e.message);
      DB.riskAssessment = null;
    }

    // Synchroniser TM et AVC avec les utilisateurs SharePoint
    syncTeamMembers();

    console.log('[SP] Data loaded — audits:',AUDIT_PLAN.length,'processes:',PROCESSES.length,'actions:',ACTIONS.length);
  } catch(e) { console.warn('[SP] loadAllData error:', e.message); }
}

async function loadAuditData(auditId) {
  if (DB.auditData[auditId]) return DB.auditData[auditId];
  try {
    var items = await listItems('AF_AuditData', "fields/af_id eq '" + auditId + "'");
    if (items.length) {
      var f = items[0].fields;
      var kickoffPrep = tryParse(f.kickoff_prep_json,{}) || {};
      // Migration legacy : si l'ancien workaround __attachments existe encore, le récupérer
      var legacyAttach = kickoffPrep.__attachments;
      if (legacyAttach) {
        delete kickoffPrep.__attachments;
      }
      var attachments = tryParse(f.attachments_json, legacyAttach || {});
      // Extraire les flowcharts depuis attachments (où ils sont stockés)
      var flowcharts = Array.isArray(attachments.flowcharts) ? attachments.flowcharts : [];
      // v71 : extraire les entretiens (bibliothèque audit-level)
      var interviews = Array.isArray(attachments.interviews) ? attachments.interviews : [];
      // v73 : extraire le narratif consolidé
      var consolidatedNarrative = typeof attachments.consolidatedNarrative === 'string' ? attachments.consolidatedNarrative : '';
      DB.auditData[auditId] = {
        tasks:tryParse(f.tasks_json,{}), controls:tryParse(f.controls_json,{}),
        findings:tryParse(f.findings_json,[]), mgtResp:tryParse(f.mgt_resp_json,[]),
        docs:tryParse(f.docs_json,[]), notes:f.notes||'',
        maturity:tryParse(f.maturity_json,null), riskLinks:tryParse(f.risk_links_json,{}),
        auditRisks:tryParse(f.audit_risks_json,[]),
        stepStates:tryParse(f.step_states_json,{}),
        prepNotes:tryParse(f.prep_notes_json,{}),
        revNotes:tryParse(f.rev_notes_json,{}),
        wcgw:tryParse(f.wcgw_json,{}),
        kickoffPrep:kickoffPrep,
        workProgramBU:tryParse(f.work_program_bu_json,{processes:[]}),
        issues:tryParse(f.issues_json,[]),
        execSummaryHeader:f.exec_summary_header||'',
        // v77.16a : Data Analyses module
        dataAnalyses:tryParse(f.data_analyses_json,[]),
        // Priorité : nouvelle colonne attachments_json, fallback ancien workaround
        attachments:attachments,
        // flowcharts : exposé directement à la racine pour les vues, mais persisté via attachments
        flowcharts:flowcharts,
        // v71 : interviews exposés à la racine pour les vues
        interviews:interviews,
        // v73 : narratif consolidé exposé à la racine
        consolidatedNarrative:consolidatedNarrative,
      };
    } else {
      DB.auditData[auditId] = {tasks:{},controls:{},findings:[],mgtResp:[],docs:[],notes:'',maturity:null,riskLinks:{},auditRisks:[],stepStates:{},prepNotes:{},revNotes:{},wcgw:{},kickoffPrep:{},workProgramBU:{processes:[]},issues:[],execSummaryHeader:'',attachments:{},flowcharts:[],interviews:[],consolidatedNarrative:''};
    }
  } catch(e) {
    console.warn('[SP] loadAuditData error:', e.message);
    DB.auditData[auditId] = {tasks:{},controls:{},findings:[],mgtResp:[],docs:[],notes:'',maturity:null,riskLinks:{},auditRisks:[],stepStates:{},prepNotes:{},revNotes:{},wcgw:{},kickoffPrep:{},workProgramBU:{processes:[]},issues:[],execSummaryHeader:'',attachments:{},flowcharts:[],interviews:[],consolidatedNarrative:''};
  }
  AUD_DATA[auditId] = DB.auditData[auditId];
  return DB.auditData[auditId];
}

// v77.16a : Cache du flag "AF_AuditData supporte data_analyses_json"
var _afAuditDataSupportsDataAnalyses = true;

async function saveAuditData(auditId) {
  var d = AUD_DATA[auditId];
  if (!d) return;
  // Injecter d.flowcharts dans d.attachments.flowcharts avant la sérialisation
  if (Array.isArray(d.flowcharts)) {
    if (!d.attachments) d.attachments = {};
    d.attachments.flowcharts = d.flowcharts;
  }
  if (Array.isArray(d.interviews)) {
    if (!d.attachments) d.attachments = {};
    d.attachments.interviews = d.interviews;
  }
  if (typeof d.consolidatedNarrative === 'string') {
    if (!d.attachments) d.attachments = {};
    d.attachments.consolidatedNarrative = d.consolidatedNarrative;
  }
  var attachmentsJson = JSON.stringify(d.attachments||{});
  if (attachmentsJson.length > 50000) {
    console.warn('[saveAuditData] attachments_json size:', Math.round(attachmentsJson.length/1024), 'KB - approaching SharePoint limit');
  }
  if (attachmentsJson.length > 250000) {
    console.error('[saveAuditData] attachments_json TOO LARGE:', Math.round(attachmentsJson.length/1024), 'KB - SharePoint may reject');
  }
  // Payload de base (champs existants - toujours envoyés)
  var basePayload = {
    tasks_json:JSON.stringify(d.tasks), controls_json:JSON.stringify(d.controls),
    findings_json:JSON.stringify(d.findings), mgt_resp_json:JSON.stringify(d.mgtResp),
    docs_json:JSON.stringify(d.docs), notes:d.notes||'',
    maturity_json:JSON.stringify(d.maturity), risk_links_json:JSON.stringify(d.riskLinks||{}),
    audit_risks_json:JSON.stringify(d.auditRisks||[]),
    step_states_json:JSON.stringify(d.stepStates||{}),
    prep_notes_json:JSON.stringify(d.prepNotes||{}),
    rev_notes_json:JSON.stringify(d.revNotes||{}),
    wcgw_json:JSON.stringify(d.wcgw||{}),
    kickoff_prep_json:JSON.stringify(d.kickoffPrep||{}),
    work_program_bu_json:JSON.stringify(d.workProgramBU||{}),
    issues_json:JSON.stringify(d.issues||[]),
    exec_summary_header:d.execSummaryHeader||'',
    attachments_json:attachmentsJson,
    Title:auditId,
  };
  // v77.16a : champ étendu (envoyé seulement si SP le supporte)
  var extendedPayload = {
    data_analyses_json:JSON.stringify(d.dataAnalyses||[]),
  };

  if (_afAuditDataSupportsDataAnalyses) {
    try {
      await _spUpsertOrThrow('AF_AuditData', auditId, Object.assign({}, basePayload, extendedPayload));
      return;
    } catch(e) {
      if (e && e.message && /Field '.+' is not recognized/i.test(e.message)) {
        console.warn('[SP] AF_AuditData ne supporte pas data_analyses_json. Fallback. Ajoute la colonne dans la liste SharePoint AF_Actions pour persister les analyses.');
        _afAuditDataSupportsDataAnalyses = false;
      } else {
        console.error('[SP] saveAuditData error', e.message);
        if (typeof toast === 'function') toast('Erreur sauvegarde: ' + e.message);
        throw e;
      }
    }
  }
  // Fallback : seulement les champs de base (data_analyses ne sera pas persisté)
  try {
    await _spUpsertOrThrow('AF_AuditData', auditId, basePayload);
  } catch(e) {
    console.error('[SP] saveAuditData error (fallback)', e.message);
    if (typeof toast === 'function') toast('Erreur sauvegarde: ' + e.message);
    throw e;
  }
}

// ─── Risk Assessment : sauvegarde dans liste AF_RiskAssessment (1 seul item) ──
async function saveRiskAssessment(payload) {
  if (!payload) return;
  // On utilise toujours l'id 'global' pour ce singleton
  await spUpsert('AF_RiskAssessment', 'global', {
    payload_json: JSON.stringify(payload),
    Title: 'global',
  });
  // Mettre à jour DB en mémoire
  DB.riskAssessment = JSON.parse(JSON.stringify(payload));
  console.log('[SP] RiskAssessment saved');
}

async function saveAuditPlan(ap) {
  // Assurer cohérence : si processIds existe, on en déduit processId (le premier) pour compat
  if (Array.isArray(ap.processIds) && ap.processIds.length) {
    ap.processId = ap.processIds[0];
    // Reconstruire le libellé "process" (liste des noms joints)
    var procNames = ap.processIds.map(function(pid){
      var p = PROCESSES.find(function(x){return x.id===pid;});
      return p ? p.proc : pid;
    });
    ap.process = procNames.join(', ');
  }
  await spUpsert('AF_AuditPlan', ap.id, {
    type:ap.type, titre:ap.titre, annee:ap.annee, statut:ap.statut,
    auditeurs:JSON.stringify(ap.auditeurs), domaine:ap.domaine||'',
    process:ap.process||'', process_id:ap.processId||'',
    process_ids_json: JSON.stringify(ap.processIds||[]),
    entite:ap.entite||'',
    region:ap.region||'', pays:JSON.stringify(ap.pays||[]),
    date_debut:ap.dateDebut||'', date_fin:ap.dateFin||'',
    step_num:ap.step!==undefined?ap.step:null, Title:ap.titre,
    categorie:ap.categorie||'', description:ap.description||'',
    product_line_ids_json: JSON.stringify(ap.productLineIds||[]),
    pl_scope_enabled: ap.plScopeEnabled ? 'true' : 'false',
  });
}

// v77.14b.1 : Cache du flag "les nouveaux champs sont supportés sur AF_Actions"
// Initialement on suppose oui, mais on bascule à false dès qu'un 400 "not recognized" arrive
var _afActionsSupportsExtendedFields = true;

async function saveAction(ac) {
  // v77.13.2 fix : SharePoint refuse le champ 'title' (non reconnu).
  // On utilise uniquement 'Title' qui est le champ natif SP.
  // v77.14a : nouveaux champs (auditId, ownerName, ownerEmail, deadlineHistory, etc.)
  // v77.14b.1 : fallback automatique si les nouveaux champs n'existent pas dans la liste SP

  // Champs de base (toujours envoyés)
  var basePayload = {
    audit:ac.audit, resp:ac.resp, dept:ac.dept, ent:ac.ent,
    year:ac.year, quarter:ac.quarter, status:ac.status, pct:ac.pct,
    from_finding:ac.fromFinding||false, finding_title:ac.findingTitle||'', Title:ac.title,
  };

  // Champs étendus (envoyés seulement si supportés)
  var extendedPayload = {
    audit_id: ac.auditId || '',
    audit_year: ac.auditYear || null,
    finding_id: ac.findingId || '',
    owner_name: ac.ownerName || '',
    owner_email: ac.ownerEmail || '',
    deadline_history: JSON.stringify(ac.deadlineHistory || []),
    status_history: JSON.stringify(ac.statusHistory || []),
    follow_up_by: ac.followUpBy || '',
    follow_up_date: ac.followUpDate || '',
    follow_up_notes: ac.followUpNotes || '',
  };

  if (_afActionsSupportsExtendedFields) {
    try {
      await _spUpsertOrThrow('AF_Actions', ac.id, Object.assign({}, basePayload, extendedPayload));
      return;
    } catch(e) {
      // Si erreur "Field 'xxx' is not recognized" → désactiver les champs étendus pour cette session
      if (e && e.message && /Field '.+' is not recognized/i.test(e.message)) {
        console.warn('[SP] AF_Actions ne supporte pas les nouveaux champs étendus (audit_id, owner_email, etc.). Fallback sur les champs de base. Pour activer les nouveaux champs, ajoute les colonnes dans la liste SharePoint AF_Actions.');
        _afActionsSupportsExtendedFields = false;
        // On continue avec basePayload seulement
      } else {
        // Autre erreur → on log et on remonte avec toast
        console.error('[SP] saveAction error', e.message);
        if (typeof toast === 'function') toast('Erreur sauvegarde: ' + e.message);
        throw e;
      }
    }
  }

  // Fallback : seulement les champs de base
  try {
    await _spUpsertOrThrow('AF_Actions', ac.id, basePayload);
  } catch(e) {
    console.error('[SP] saveAction error (fallback)', e.message);
    if (typeof toast === 'function') toast('Erreur sauvegarde: ' + e.message);
    throw e;
  }
}

async function addHistoryDB(type, msg, userName) {
  try {
    var siteId = await getSiteId();
    var listId = await getListId('AF_History');
    await graphCall('POST', '/sites/'+siteId+'/lists/'+listId+'/items',
      {fields:{af_type:type,msg:msg,user_name:userName,Title:msg.slice(0,100)}});
  } catch(e) { console.warn('[SP] History error:', e.message); }
}

async function saveUser(user) {
  await spUpsert('AF_Users', user.id, {
    email:user.email, name:user.name, role:user.role, initials:user.initials||'',
    status:user.status||'actif', source:user.source||'local', Title:user.name,
    experience:user.experience||'', academics:user.academics||'',
    photo_filename:user.photoFilename||'',
  });
}

// ─── Upload photo de team member ──────────────────────────────────────
// Stratégie : on stocke les photos dans la doc library par défaut, sous /AuditFlow/TeamPhotos/
// Le filename est prévisible : tm_<canonicalKey>.<ext>
// canonicalKey = préfixe email (ex: 'pmassard') pour que les alias 74S/Axway partagent la même photo
async function uploadTeamPhoto(canonicalKey, file) {
  if (typeof CU !== 'undefined' && CU && CU.role === 'viewer') {
    if (typeof toast === 'function') toast('Accès en lecture seule');
    return null;
  }
  // Extraire l'extension
  var ext = (file.name.split('.').pop() || 'png').toLowerCase();
  if (!['png','jpg','jpeg','gif','webp'].includes(ext)) {
    throw new Error('Format de photo non supporté (utiliser PNG, JPG, GIF ou WebP)');
  }
  // Sanitiser la clé pour le nom de fichier
  var safeKey = String(canonicalKey || 'unknown').replace(/[^a-zA-Z0-9_-]/g,'_');
  var fileName = 'tm_' + safeKey + '.' + ext;

  var driveId = await getDriveId();
  var uploadPath = '/drives/' + driveId + '/root:/AuditFlow/TeamPhotos/' + fileName + ':/content';
  var token = await getGraphToken();
  var res = await fetch('https://graph.microsoft.com/v1.0' + uploadPath, {
    method: 'PUT',
    headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
  });
  if (!res.ok) throw new Error('Upload photo failed: ' + res.status);
  var data = await res.json();

  console.log('[SP] Photo uploaded:', fileName);
  return { fileName: fileName, webUrl: data.webUrl, itemId: data.id };
}

// ─── Récupérer une photo team comme data URL (base64) pour usage dans pptx ───
// Cette fonction est utilisée par kickoff-generator pour embarquer la photo dans le pptx
async function getTeamPhotoDataUrl(filename) {
  if (!filename) return null;
  try {
    var driveId = await getDriveId();
    var token = await getGraphToken();
    // Récupérer le contenu binaire
    var fetchPath = '/drives/' + driveId + '/root:/AuditFlow/TeamPhotos/' + filename + ':/content';
    var res = await fetch('https://graph.microsoft.com/v1.0' + fetchPath, {
      method: 'GET',
      headers: { 'Authorization': 'Bearer ' + token },
    });
    if (!res.ok) {
      console.warn('[SP] Photo fetch failed:', filename, res.status);
      return null;
    }
    var blob = await res.blob();
    // Convertir en base64
    return await new Promise(function(resolve, reject){
      var reader = new FileReader();
      reader.onloadend = function(){ resolve(reader.result); };
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
  } catch(e) {
    console.warn('[SP] getTeamPhotoDataUrl error:', e.message);
    return null;
  }
}

async function uploadDoc(auditId, file, stepIndex, userName) {
  // Blocage viewer
  if (typeof CU !== 'undefined' && CU && CU.role === 'viewer') {
    if (typeof toast === 'function') toast('Accès en lecture seule');
    return null;
  }
  var ap = AUDIT_PLAN.find(function(a){ return a.id===auditId; });
  var folderName = ap ? ap.titre.replace(/[^a-zA-Z0-9 _-]/g,'_') : auditId;
  var driveId = await getDriveId();
  var uploadPath = '/drives/'+driveId+'/root:/AuditFlow/'+folderName+'/'+file.name+':/content';
  var token = await getGraphToken();
  var res = await fetch('https://graph.microsoft.com/v1.0'+uploadPath, {
    method:'PUT',
    headers:{'Authorization':'Bearer '+token,'Content-Type':file.type||'application/octet-stream'},
    body:file,
  });
  if (!res.ok) throw new Error('Upload failed: '+res.status);
  var data = await res.json();
  var sizeTxt = file.size<1024*1024 ? Math.round(file.size/1024)+' Ko' : (file.size/1024/1024).toFixed(1)+' Mo';
  // NOTE : on retourne l'objet — c'est au caller de le push dans d.docs et de saveAuditData.
  // L'id local (préfixé 'doc_') est nécessaire pour que les boutons UI (markDocPendingReview,
  // markDocReviewed, removeDoc, downloadDoc) puissent retrouver l'entrée par doc.id.
  return {
    id: 'doc_'+Date.now()+'_'+Math.floor(Math.random()*1000),
    name:file.name, size:sizeTxt, url:data.webUrl, driveId:driveId, itemId:data.id,
    uploadedBy:userName||'Inconnu', uploadedAt:new Date().toISOString(),
    step:stepIndex!==undefined?stepIndex:null,
    reviewStatus:'none',
  };
}

async function deleteDoc(auditId, itemId, name) {
  if (!confirm('Supprimer "'+name+'" ?')) return;
  try {
    var driveId = await getDriveId();
    await graphCall('DELETE', '/drives/'+driveId+'/items/'+itemId);
  } catch(e) { console.warn('[SP] Delete doc error:', e.message); }
  var d = getAudData(auditId);
  d.docs = d.docs.filter(function(f){ return f.itemId!==itemId; });
  await saveAuditData(auditId);
  document.getElementById('det-content').innerHTML = renderDetContent();
  toast(name+' supprimé ✓');
}

async function renameDocInDB(auditId, docIndex, newName) {
  var d = getAudData(auditId);
  if (!d.docs[docIndex]) return;
  d.docs[docIndex].name = newName;
  await saveAuditData(auditId);
}

async function replaceDocInDB(auditId, docIndex, file, stepIndex, userName) {
  var d = getAudData(auditId);
  var oldDoc = d.docs[docIndex];
  if (!oldDoc) return null;
  if (oldDoc.itemId) {
    try { var driveId = await getDriveId(); await graphCall('DELETE','/drives/'+driveId+'/items/'+oldDoc.itemId); } catch(e) {}
  }
  d.docs.splice(docIndex,1);
  var newDoc = await uploadDoc(auditId, file, stepIndex, userName);
  if (newDoc) {
    d.docs.push(newDoc);
    await saveAuditData(auditId);
  }
  return newDoc;
}

function tryParse(str, fallback) {
  if (!str) return fallback;
  if (typeof str==='object') return str;
  try { return JSON.parse(str); } catch(e) { return fallback; }
}

// Helper centralisé pour sauvegarder un Process complet dans SharePoint.
// Évite d'éparpiller la liste des champs dans chaque setter du Process.
// Usage : await saveProcessFull(processObj);
async function saveProcessFull(p) {
  if (!p || !p.id) return;
  try {
    await spUpsert('AF_Processes', p.id, {
      univers: p.univers || '',
      dom: p.dom || '',
      proc: p.proc || '',
      risk: p.risk || 1,
      risk_level: p.riskLevel || 'faible',
      archived: p.archived || false,
      risks_json: JSON.stringify(p.risks || []),
      risk_refs_json: JSON.stringify(p.riskRefs || []),
      Title: p.proc || '',
    });
  } catch (e) {
    console.warn('[saveProcessFull] error for', p.id, ':', e.message);
  }
}

// ──────────────────────────────────────────────────────────────
//  SEED AUDIT UNIVERSE — Crée les 23 Process référentiels
//  Déclenché si PROCESSES est vide au démarrage (admin a vidé la
//  liste SharePoint manuellement pour réinitialiser).
// ──────────────────────────────────────────────────────────────
async function seedAuditUniverse() {
  var SEED = [
    // GOVERNANCE
    {u:'GOVERNANCE',d:'Regulatory compliance',p:'Corp. Control & Compliance'},
    {u:'GOVERNANCE',d:'Ext factors/Corp. sustainability',p:'ESRs'},
    {u:'GOVERNANCE',d:'Integ° of acquisitions',p:'Acquisitions'},
    // EDITION (Factory)
    {u:'EDITION (Factory)',d:'Innovation & Offering',p:'Products & Portfolio'},
    {u:'EDITION (Factory)',d:'Quality of product devt',p:'Product Development'},
    {u:'EDITION (Factory)',d:'Quality of product°/support',p:'Production & Support'},
    // DISTRIBUTION
    {u:'DISTRIBUTION',d:'GTM & Sale of products and services',p:'Marketing & Brand'},
    {u:'DISTRIBUTION',d:'GTM & Sale of products and services',p:'Go-to-Market'},
    {u:'DISTRIBUTION',d:'GTM & Sale of products and services',p:'Sales & Services'},
    {u:'DISTRIBUTION',d:'Cust. Exp. & Renewal',p:'Subscription'},
    {u:'DISTRIBUTION',d:'Cust. Exp. & Renewal',p:'Renewal'},
    {u:'DISTRIBUTION',d:'Cust. Exp. & Renewal',p:'Customer Experience'},
    // SUPPORT FUNCTIONS
    {u:'SUPPORT FUNCTIONS',d:'Financial Information',p:'Order to cash'},
    {u:'SUPPORT FUNCTIONS',d:'Financial Information',p:'Accountg/Consolid°'},
    {u:'SUPPORT FUNCTIONS',d:'Financial Information',p:'Reporting & Forecasting'},
    {u:'SUPPORT FUNCTIONS',d:'Financial Information',p:'Treasury & Tax'},
    {u:'SUPPORT FUNCTIONS',d:'Compliance & Intel. property',p:'Intellectual Property'},
    {u:'SUPPORT FUNCTIONS',d:'Purchasing & third-party Mgt',p:'Purchasing & Contracts'},
    {u:'SUPPORT FUNCTIONS',d:'Key talent Mgt',p:'Talent management'},
    {u:'SUPPORT FUNCTIONS',d:'Key talent Mgt',p:'Enablement'},
    {u:'SUPPORT FUNCTIONS',d:'Cybersecurity & Mgt of systems/data',p:'Systems & Applications'},
    {u:'SUPPORT FUNCTIONS',d:'Cybersecurity & Mgt of systems/data',p:'Infrastructure'},
    {u:'SUPPORT FUNCTIONS',d:'Cybersecurity & Mgt of systems/data',p:'Security'},
  ];
  console.log('[Seed] Creating', SEED.length, 'Audit Universe processes...');
  var created = 0;
  for (var i=0; i<SEED.length; i++) {
    var s = SEED[i];
    var newP = {
      id: 'p'+Date.now()+'_'+i,
      univers: s.u,
      dom: s.d,
      proc: s.p,
      risk: 1,
      riskLevel: 'faible',
      archived: false,
      risks: [],
      riskRefs: [],
    };
    try {
      await saveProcessFull(newP);
      created++;
    } catch(e) {
      console.warn('[Seed] error for', s.p, ':', e.message);
    }
  }
  console.log('[Seed] Created', created, '/', SEED.length, 'processes ✓');
}

// ──────────────────────────────────────────────────────────────
//  BU WORK PROGRAM — référentiel séparé pour les audits BU
//  Liste SharePoint : BU_Processes
//  Structure JSON : { id, auditProcessId, tests: [...] }
//  Note : la colonne SharePoint s'appelle sub_processes_json mais stocke
//  les tests directement (structure aplatie sans sous-processus).
// ──────────────────────────────────────────────────────────────

// Helper de sauvegarde pour une entrée BU Work Program.
async function saveBuProcessFull(entry) {
  if (!entry || !entry.id) return;
  try {
    await spUpsert('BU_Processes', entry.id, {
      audit_process_id: entry.auditProcessId || '',
      sub_processes_json: JSON.stringify(entry.tests || []),
      Title: entry.auditProcessId || entry.id,
    });
  } catch (e) {
    console.warn('[saveBuProcessFull] error for', entry.id, ':', e.message);
  }
}

// Suppression d'un BU Process (soft via archived recommandé, mais hard delete dispo)
async function deleteBuProcess(procId) {
  if (!procId) return;
  try {
    await spDelete('BU_Processes', procId);
  } catch (e) {
    console.warn('[deleteBuProcess] error for', procId, ':', e.message);
  }
}

async function loadAuthorizedUsers() {
  try {
    var items = await listItems('AF_Users');
    return items.map(function(r){ var f=r.fields; return {
      id:f.af_id||f.email, name:f.name||f.Title, email:f.email, role:f.role||'viewer',
      initials:f.initials||'', status:f.status||'actif', source:f.source||'sso',
    };});
  } catch(e) { console.warn('[SP] loadAuthorizedUsers error:', e.message); return USERS; }
}

async function inviteUser(email, name, role) {
  var id = 'usr_'+Date.now();
  var initials = name.split(' ').map(function(w){return w[0];}).join('').toUpperCase().slice(0,2);
  var user = {id,name,email,role,initials,status:'actif',source:'invited'};
  await saveUser(user);
  USERS.push(user);
  return user;
}

async function revokeUser(userId) {
  await spDelete('AF_Users', userId);
  USERS = USERS.filter(function(u){ return u.id!==userId; });
}

// ── Synchroniser TM (Team Members) avec les utilisateurs SharePoint ──
// Permet d'utiliser tous les utilisateurs de AF_Users comme auditeurs,
// et évite les crashs quand un auditeur référencé n'est pas dans TM
function syncTeamMembers() {
  if (!USERS || !USERS.length) return;

  // Palette de couleurs pour les avatars
  var palette = [
    'background:#CECBF6;color:#3C3489', // violet
    'background:#9FE1CB;color:#085041', // vert
    'background:#B5D4F4;color:#0C447C', // bleu
    'background:#F6CECE;color:#893434', // rouge
    'background:#F6E8CE;color:#897734', // jaune
    'background:#E8CEF6;color:#703489', // mauve
    'background:#CEE8F6;color:#347089', // cyan
    'background:#F6D4CE;color:#895034', // orange
  ];

  var newTM = {};
  var newAVC = {};
  var colorIdx = 0;

  USERS.forEach(function(u) {
    if (!u.id || u.status !== 'actif') return;

    // Initiales
    var initials = u.initials;
    if (!initials && u.name) {
      initials = u.name.split(' ').map(function(w){return w[0]||'';}).join('').toUpperCase().slice(0,2);
    }
    if (!initials) initials = (u.email || '??').slice(0,2).toUpperCase();

    // Nom court affiché
    var shortName = u.name || u.email || u.id;
    // Format "Prénom N." pour compact
    var parts = shortName.split(' ');
    if (parts.length >= 2) {
      shortName = parts[0] + ' ' + parts[parts.length-1][0] + '.';
    }

    // Titre (rôle humanisé)
    var title = u.role === 'admin' ? 'Administrateur(trice)' :
                u.role === 'viewer' ? 'Observateur(trice)' :
                'Auditeur(rice)';

    newTM[u.id] = {
      name: shortName,
      short: initials,
      role: u.role || 'auditeur',
      title: title,
      experience: u.experience || '',
      academics: u.academics || '',
      photoFilename: u.photoFilename || '',
    };

    newAVC[u.id] = palette[colorIdx % palette.length];
    colorIdx++;
  });

  // Fusionner : on garde l'ancien TM hardcodé ET on ajoute les nouveaux
  // (pour ne pas casser les audits existants qui référencent encore pm/sh/ne)
  Object.keys(newTM).forEach(function(k) { TM[k] = newTM[k]; });
  Object.keys(newAVC).forEach(function(k) { AVC[k] = newAVC[k]; });

  // Propager photo/experience/academics entre alias d'un même utilisateur
  // (même préfixe email, ex: pmassard@74software.com et pmassard@axway.com)
  // Cela garantit que le pptx affiche la photo quel que soit l'alias assigné à l'audit.
  var groupsByPrefix = {};
  (DB.users || []).forEach(function(u){
    if (!u.email) return;
    var em = u.email.toLowerCase().trim();
    if (em.indexOf('@')<=0) return;
    var prefix = em.split('@')[0];
    if (!groupsByPrefix[prefix]) groupsByPrefix[prefix] = [];
    groupsByPrefix[prefix].push(u.id);
  });
  Object.keys(groupsByPrefix).forEach(function(prefix){
    var ids = groupsByPrefix[prefix];
    if (ids.length < 2) return; // pas d'alias, rien à propager
    // Trouver le premier alias qui a une donnée
    var firstPhoto = '';
    var firstExp = '';
    var firstAcad = '';
    ids.forEach(function(uid){
      if (TM[uid]) {
        if (!firstPhoto && TM[uid].photoFilename) firstPhoto = TM[uid].photoFilename;
        if (!firstExp && TM[uid].experience) firstExp = TM[uid].experience;
        if (!firstAcad && TM[uid].academics) firstAcad = TM[uid].academics;
      }
    });
    // Propager aux alias qui n'ont rien
    ids.forEach(function(uid){
      if (!TM[uid]) return;
      if (firstPhoto && !TM[uid].photoFilename) TM[uid].photoFilename = firstPhoto;
      if (firstExp && !TM[uid].experience) TM[uid].experience = firstExp;
      if (firstAcad && !TM[uid].academics) TM[uid].academics = firstAcad;
    });
  });

  console.log('[SP] TM sync — ' + Object.keys(TM).length + ' membres disponibles');
}

// ════════════════════════════════════════════════════════════════
//  GRAPH — OUTLOOK CALENDAR + MEETINGS
//  Permet de :
//   - Trouver des créneaux libres communs aux participants (findMeetingTimes)
//   - Voir le calendrier détaillé des participants sur une plage (getSchedule)
//   - Créer une réunion Outlook avec invitations + lien Teams (createOutlookEvent)
//
//  Toutes ces fonctions tournent au nom de l'utilisateur connecté
//  (scopes Delegated). Si l'utilisateur n'a pas autorisé les scopes,
//  Graph renvoie 403 — on traite l'erreur en remontant un message clair.
// ════════════════════════════════════════════════════════════════

/**
 * Vérifie si une erreur Graph est due à un manque de permissions
 * (l'utilisateur doit re-consentir).
 */
function _isGraphPermissionError(err) {
  var msg = (err && (err.message || err.toString())) || '';
  return msg.indexOf('403') >= 0 || msg.indexOf('Forbidden') >= 0 ||
         msg.indexOf('AADSTS65001') >= 0 || // user/admin consent required
         msg.indexOf('insufficient privileges') >= 0;
}

/**
 * Construit un message d'erreur user-friendly à afficher dans la UI.
 */
function _graphPermissionErrorMessage(action) {
  return 'AuditFlow n\'a pas les permissions pour ' + action +
         '. Reconnectez-vous (déconnexion + reconnexion) pour accepter les nouvelles permissions Outlook.';
}

/**
 * Trouve des créneaux de réunion suggérés pour un ensemble de participants.
 * @param {Array<string>} attendeeEmails — emails des participants (au moins 1)
 * @param {number} durationMinutes — durée en minutes (défaut 60)
 * @param {Object} opts — { startDate, endDate, isOrganizerOptional }
 * @returns {Promise<Array>} liste de suggestions { start, end, confidence, attendeeAvailability }
 *
 * Doc Microsoft : POST /me/findMeetingTimes
 *   https://learn.microsoft.com/en-us/graph/api/user-findmeetingtimes
 */
async function findMeetingTimes(attendeeEmails, durationMinutes, opts) {
  if (!attendeeEmails || !attendeeEmails.length) {
    throw new Error('Au moins un participant requis');
  }
  durationMinutes = durationMinutes || 60;
  opts = opts || {};

  // Plage par défaut : aujourd'hui + 7 jours
  var now = new Date();
  var startDate = opts.startDate || now;
  var endDate = opts.endDate || new Date(now.getTime() + 7 * 86400000);

  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  // Construire le payload findMeetingTimes
  var body = {
    attendees: attendeeEmails.map(function(email) {
      return {
        emailAddress: { address: email, name: email },
        type: 'required'
      };
    }),
    timeConstraint: {
      activityDomain: 'work',
      timeSlots: [{
        start: { dateTime: startDate.toISOString(), timeZone: 'UTC' },
        end:   { dateTime: endDate.toISOString(),   timeZone: 'UTC' }
      }]
    },
    meetingDuration: 'PT' + durationMinutes + 'M', // ISO 8601 duration
    maxCandidates: 10,
    isOrganizerOptional: !!opts.isOrganizerOptional,
    returnSuggestionReasons: true,
    minimumAttendeePercentage: 100, // tous doivent être dispos
  };

  try {
    var resp = await fetch('https://graph.microsoft.com/v1.0/me/findMeetingTimes', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Prefer': 'outlook.timezone="UTC"'
      },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      var errText = await resp.text();
      throw new Error('Graph findMeetingTimes ' + resp.status + ': ' + errText);
    }
    var data = await resp.json();
    return data.meetingTimeSuggestions || [];
  } catch (e) {
    console.error('[Graph] findMeetingTimes error:', e);
    if (_isGraphPermissionError(e)) {
      throw new Error(_graphPermissionErrorMessage('accéder à votre calendrier'));
    }
    throw e;
  }
}

/**
 * Récupère le calendrier détaillé (free/busy) des participants sur une plage donnée.
 * @param {Array<string>} attendeeEmails
 * @param {Date} startDate
 * @param {Date} endDate
 * @returns {Promise<Array>} liste des schedules par email
 *
 * Doc Microsoft : POST /me/calendar/getSchedule
 */
async function getSchedule(attendeeEmails, startDate, endDate) {
  if (!attendeeEmails || !attendeeEmails.length) {
    throw new Error('Au moins un participant requis');
  }
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  var body = {
    schedules: attendeeEmails,
    startTime: { dateTime: startDate.toISOString(), timeZone: 'UTC' },
    endTime:   { dateTime: endDate.toISOString(),   timeZone: 'UTC' },
    availabilityViewInterval: 60 // créneaux d'1h
  };

  try {
    var resp = await fetch('https://graph.microsoft.com/v1.0/me/calendar/getSchedule', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
        'Prefer': 'outlook.timezone="UTC"'
      },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      var errText = await resp.text();
      throw new Error('Graph getSchedule ' + resp.status + ': ' + errText);
    }
    var data = await resp.json();
    return data.value || [];
  } catch (e) {
    console.error('[Graph] getSchedule error:', e);
    if (_isGraphPermissionError(e)) {
      throw new Error(_graphPermissionErrorMessage('accéder au calendrier des participants'));
    }
    throw e;
  }
}

/**
 * Crée un événement Outlook (réunion) avec invitations automatiques + lien Teams.
 * @param {Object} payload {
 *   subject, bodyHtml,
 *   start (Date), end (Date),
 *   attendees [{email, name, type}], (type = 'required' ou 'optional')
 *   location (optionnel)
 *   addTeamsLink (boolean, défaut true)
 * }
 * @returns {Promise<Object>} l'event créé { id, webLink, onlineMeeting: { joinUrl } }
 *
 * Doc Microsoft : POST /me/events
 */
async function createOutlookEvent(payload) {
  if (!payload || !payload.subject || !payload.start || !payload.end) {
    throw new Error('Payload incomplet (subject, start, end requis)');
  }
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  var addTeamsLink = payload.addTeamsLink !== false; // true par défaut

  // Préparer les pièces jointes (cf. sendMailWithAttachment)
  // Pour les fichiers SharePoint, on utilise "reference attachment" (juste un lien, pas de bytes)
  // Pour les autres (blob/base64), on utilise "file attachment" (bytes inline)
  var graphAttachments = [];
  for (var i = 0; i < (payload.attachments||[]).length; i++) {
    var att = payload.attachments[i];
    if (att.url) {
      // Format minimal recommandé pour referenceAttachment sur events
      // Voir https://learn.microsoft.com/en-us/graph/api/resources/referenceattachment
      graphAttachments.push({
        '@odata.type': '#microsoft.graph.referenceAttachment',
        name: att.name,
        sourceUrl: att.url,
        isFolder: false,
      });
    } else if (att.blobOrBase64) {
      var contentBytes;
      if (typeof att.blobOrBase64 === 'string') {
        contentBytes = att.blobOrBase64;
      } else {
        contentBytes = await _blobToBase64(att.blobOrBase64);
      }
      graphAttachments.push({
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: att.name,
        contentType: att.contentType || 'application/octet-stream',
        contentBytes: contentBytes,
      });
    }
  }

  var body = {
    subject: payload.subject,
    body: {
      contentType: 'HTML',
      content: payload.bodyHtml || ''
    },
    start: {
      dateTime: payload.start.toISOString(),
      timeZone: 'UTC'
    },
    end: {
      dateTime: payload.end.toISOString(),
      timeZone: 'UTC'
    },
    attendees: (payload.attendees || []).map(function(a) {
      return {
        emailAddress: {
          address: a.email,
          name: a.name || a.email
        },
        type: a.type || 'required'
      };
    }),
    isOnlineMeeting: addTeamsLink,
    onlineMeetingProvider: addTeamsLink ? 'teamsForBusiness' : undefined,
    allowNewTimeProposals: true,
    responseRequested: true,
  };
  if (payload.location) {
    body.location = { displayName: payload.location };
  }
  if (graphAttachments.length) {
    body.attachments = graphAttachments;
  }

  try {
    var resp = await fetch('https://graph.microsoft.com/v1.0/me/events', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });
    if (!resp.ok) {
      var errText = await resp.text();
      throw new Error('Graph createEvent ' + resp.status + ': ' + errText);
    }
    var event = await resp.json();
    console.log('[Graph] Outlook event créé:', event.id, 'webLink:', event.webLink);
    return event;
  } catch (e) {
    console.error('[Graph] createOutlookEvent error:', e);
    if (_isGraphPermissionError(e)) {
      throw new Error(_graphPermissionErrorMessage('créer une réunion dans votre calendrier'));
    }
    throw e;
  }
}

/**
 * Envoie un mail via Graph (depuis le compte de l'utilisateur connecté).
 * Supporte les pièces jointes (en base64) et les destinataires en TO/CC/BCC.
 *
 * @param {Object} payload {
 *   subject, bodyHtml,
 *   to: [{email, name?}],
 *   cc: [{email, name?}],
 *   bcc: [{email, name?}],
 *   attachments: [{name, contentType, blobOrBase64, url?}],
 *     // Si url SharePoint dispo, on l'utilise comme reference attachment (plus léger)
 *     // Sinon on télécharge le contenu et on l'envoie en file attachment base64
 *   saveToSentItems: bool (défaut true)
 * }
 *
 * Doc Microsoft : POST /me/sendMail
 *   https://learn.microsoft.com/en-us/graph/api/user-sendmail
 */
async function sendMailWithAttachment(payload) {
  if (!payload || !payload.subject) {
    throw new Error('Subject obligatoire');
  }
  if (!payload.to || !payload.to.length) {
    throw new Error('Au moins un destinataire (to) requis');
  }
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');

  // Construire la liste des recipients au format Graph
  function _formatRecipients(arr) {
    return (arr||[]).map(function(r){
      return { emailAddress: { address: r.email, name: r.name || r.email } };
    });
  }

  // Préparer les pièces jointes
  // Pour les fichiers SharePoint, on utilise "reference attachment" (juste un lien, pas de bytes)
  // Pour les autres (blob/base64), on utilise "file attachment" (bytes inline)
  var graphAttachments = [];
  for (var i = 0; i < (payload.attachments||[]).length; i++) {
    var att = payload.attachments[i];
    if (att.url) {
      // Reference attachment (lien SharePoint cliquable)
      graphAttachments.push({
        '@odata.type': '#microsoft.graph.referenceAttachment',
        name: att.name,
        sourceUrl: att.url,
        providerType: 'oneDriveBusiness',
        permission: 'view',
        isFolder: false,
      });
    } else if (att.blobOrBase64) {
      // File attachment (contenu inline en base64)
      var contentBytes;
      if (typeof att.blobOrBase64 === 'string') {
        // déjà en base64
        contentBytes = att.blobOrBase64;
      } else {
        // c'est un Blob → convertir en base64
        contentBytes = await _blobToBase64(att.blobOrBase64);
      }
      graphAttachments.push({
        '@odata.type': '#microsoft.graph.fileAttachment',
        name: att.name,
        contentType: att.contentType || 'application/octet-stream',
        contentBytes: contentBytes,
      });
    }
  }

  var message = {
    subject: payload.subject,
    body: {
      contentType: 'HTML',
      content: payload.bodyHtml || '',
    },
    toRecipients: _formatRecipients(payload.to),
    ccRecipients: _formatRecipients(payload.cc),
    bccRecipients: _formatRecipients(payload.bcc),
  };
  if (graphAttachments.length) {
    message.attachments = graphAttachments;
  }

  var body = {
    message: message,
    saveToSentItems: payload.saveToSentItems !== false,
  };

  try {
    var resp = await fetch('https://graph.microsoft.com/v1.0/me/sendMail', {
      method: 'POST',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      var errText = await resp.text();
      throw new Error('Graph sendMail ' + resp.status + ': ' + errText);
    }
    console.log('[Graph] Mail envoyé OK :', payload.subject, '→', payload.to.length, 'TO,', (payload.cc||[]).length, 'CC');
    return { ok: true };
  } catch (e) {
    console.error('[Graph] sendMail error:', e);
    if (_isGraphPermissionError(e)) {
      throw new Error(_graphPermissionErrorMessage('envoyer un mail depuis votre compte'));
    }
    throw e;
  }
}

/**
 * Convertit un Blob en base64 (pour pièces jointes).
 */
function _blobToBase64(blob) {
  return new Promise(function(resolve, reject) {
    var reader = new FileReader();
    reader.onload = function() {
      // result = "data:...;base64,XXXX" — on prend juste la partie après la virgule
      var idx = reader.result.indexOf(',');
      resolve(reader.result.substring(idx + 1));
    };
    reader.onerror = function() { reject(reader.error); };
    reader.readAsDataURL(blob);
  });
}

/**
 * Télécharge le contenu d'un fichier SharePoint et le renvoie en base64.
 * Utile pour joindre un PPT déjà uploadé sur SP (ex: Rapport final) en pièce jointe d'un mail.
 */
async function downloadSharePointFileAsBase64(folderPath, fileName) {
  var driveId = await getDriveId();
  var token = await getGraphToken();
  if (!token) throw new Error('Token Graph non disponible');
  var url = 'https://graph.microsoft.com/v1.0/drives/' + driveId
    + '/root:/' + encodeURIComponent(folderPath + '/' + fileName) + ':/content';
  var resp = await fetch(url, {
    method: 'GET',
    headers: { 'Authorization': 'Bearer ' + token },
  });
  if (!resp.ok) {
    throw new Error('Téléchargement échoué (' + resp.status + ') : ' + folderPath + '/' + fileName);
  }
  var blob = await resp.blob();
  return await _blobToBase64(blob);
}

// ── Initialiser MSAL au chargement ──────────────────────────
document.addEventListener('DOMContentLoaded', async function() {
  try {
    await getMsalApp();
    console.log('[MSAL] App initialisée au chargement ✓');
  } catch(e) { console.warn('[MSAL] Init error:', e.message); }
});
