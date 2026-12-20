const {
  WEB_APP_URL,
  SIGNING_API_URL,
  ROOT_FOLDER_ID,
  RESERVATION_TEMPLATE_ID,
  RENEWAL_TEMPLATE_ID,
  RESERVATION_OUTPUT_FOLDER_ID,
  STORAGE_KEY,
  BACKEND_TIMEOUT_MS
} = window.CONTRACT_APP_CONFIG;

const RESERVATION_TAB = 'RESERVATION';
const RENEWAL_TAB = 'RENEWAL';

const PROPERTY_TABS = [
  'ECO 888',
  'ADI 168',
  'BED AND BATH',
  'DREAM',
  'PENTHAUZ',
  'GREEN',
  'HOMEY',
  'KALAYAAN',
  'PLEASANT'
];

const ALL_TABS = [RESERVATION_TAB, RENEWAL_TAB, ...PROPERTY_TABS];

const PROPERTY_ADDRESS_MAP = {
  'ECO 888': '69 Matahimik Street Riverside 2 Subdivision Brgy. Sto. Domingo Cainta, Rizal.',
  'GREEN': 'Malinis St. Brgy. Sto Domingo Cainta, 1900 Rizal',
  'HOMEY': 'Lot 1 Block. 3 Kanlaon St., DM 5, Cainta, Rizal',
  'ADI 168': 'Lt. 6 Blk. 15 Kayumangi St. Karangalan Village, San Isidro Cainta, Rizal',
  'KALAYAAN': 'Blk 70 Lot 3 Kalayaan St. Karangalan Village San Isidro Cainta, Rizal.',
  'PLEASANT': 'Mt. Pleasant St. Brgy. Sta. Elena Marikina City',
  'DREAM': '80 Monaco St. Cuidad Grande 2, Ortigas Extension Pasig City.',
  'PENTHAUZ': '80 Monaco St. Cuidad Grande 2, Ortigas Extension Pasig City.',
  'BED AND BATH': '74 Monaco St, Ciudad Grande 2, Pasig City, 1611 Metro Manila'
};

function normalizePropertyName(rawProp) {
  const cleaned = String(rawProp || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (cleaned.startsWith('KALAYAAN')) return 'KALAYAAN';
  if (cleaned.startsWith('HOMEY')) return 'HOMEY';
  if (cleaned.startsWith('PENTHAUZ') || cleaned.startsWith('PENATHAUZ')) return 'PENTHAUZ';
  if (cleaned.startsWith('DREAM')) return 'DREAM';
  if (cleaned.startsWith('ECO')) return 'ECO 888';
  if (cleaned.startsWith('ADI')) return 'ADI 168';
  if (cleaned.startsWith('BED')) return 'BED AND BATH';
  if (cleaned.startsWith('GREEN')) return 'GREEN';
  if (cleaned.startsWith('PLEASANT')) return 'PLEASANT';
  return cleaned;
}

function resolvePropertyAddress(rawProp, explicitAddress = '') {
  if (explicitAddress && String(explicitAddress).trim() && String(explicitAddress).trim() !== 'N/A') {
    return String(explicitAddress).trim();
  }
  const canonical = normalizePropertyName(rawProp);
  return PROPERTY_ADDRESS_MAP[canonical] || PROPERTY_ADDRESS_MAP[String(rawProp || '').trim().toUpperCase()] || '';
}

function toSafeNumber(val) {
  if (typeof val === 'number') return Number.isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/[^0-9.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0;
  const parsed = parseFloat(cleaned);
  return Number.isFinite(parsed) ? parsed : 0;
}

function firstPositiveNumber(...values) {
  for (const val of values) {
    const num = toSafeNumber(val);
    if (num > 0) return num;
  }
  return 0;
}

function getTenantSignatureValue(rec) {
  if (!rec || typeof rec !== 'object') return '';
  return String(
    rec.tenantSignature ||
    rec['TENANT SIGNATURE'] ||
    rec.tenantSignatureDataUrl ||
    rec.tenantSignatureUrl ||
    rec.tenantTypedSignature ||
    ''
  ).trim();
}

function toEmbeddableDriveImageUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '';
  if (raw.startsWith('data:image/')) return raw;
  const idMatch = raw.match(/\/d\/([a-zA-Z0-9_-]+)/) || raw.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (idMatch && idMatch[1]) {
    return `https://drive.google.com/thumbnail?id=${idMatch[1]}&sz=w600`;
  }
  return raw;
}

function applySignatureFieldsToRecord(rec, rawSignatureVal) {
  const sig = String(rawSignatureVal || '').trim();
  const isImage = sig.startsWith('data:image/') || /^https?:\/\//i.test(sig);
  rec.tenantSignature = sig;
  rec['TENANT SIGNATURE'] = sig;
  rec.tenantSignatureDataUrl = isImage ? sig : '';
  rec.tenantTypedSignature = (!isImage && sig) ? sig : '';
  rec.tenantSigned = Boolean(sig) || String(rec.status || '').trim().toLowerCase() === 'signed';
  return rec;
}

function applyUploadedContractUrls(rec, res, fileName = '') {
  if (!rec || !res) return;
  const uploadedUrl = res.fileUrl || res.signedContractUrl || res.pdfUrl || res.docUrl || '';
  const lowerName = String(res.fileName || fileName || '').toLowerCase();
  const isDocFile = /\.(doc|docx|gdoc)$/i.test(lowerName) || /docs\.google\.com\/document/i.test(uploadedUrl);

  if (uploadedUrl) {
    rec.signedContractUrl = uploadedUrl;
  }

  if (isDocFile) {
    rec.docUrl = res.docUrl || uploadedUrl || rec.docUrl;
    rec.pdfUrl = res.pdfUrl || uploadedUrl || rec.pdfUrl;
  } else {
    rec.pdfUrl = res.pdfUrl || uploadedUrl || rec.pdfUrl;
    rec.docUrl = res.docUrl || uploadedUrl || rec.docUrl;
  }

  if (res.folderUrl) {
    rec.folderUrl = res.folderUrl;
  }
}

function enrichRecordForTemplate(record, fallbackProperty = '') {
  const r = Object.assign({}, record || {});
  const canonicalProp = normalizePropertyName(r.property || fallbackProperty);
  const resolvedAddr = resolvePropertyAddress(canonicalProp, r.propertyAddress || r.propertyLoc);

  const rentalNum = firstPositiveNumber(r.rate, r.rentalAmount, r.RentalAmount, r.monthlyRentalRate);
  const advanceNum = firstPositiveNumber(r.oneMonthAdvanceAmount, r.advanceAmount, rentalNum);
  const secDepNum = firstPositiveNumber(
    r.securityDeposit,
    toSafeNumber(r.firstSecDepositAmount) + toSafeNumber(r.secondSecDepositAmount)
  );
  const addonsNum = toSafeNumber(r.addonsTotalAmount);
  const occFeeNum = String(r.subjectToOccupancy || 'NO').toUpperCase() === 'YES'
    ? firstPositiveNumber(r.occupancySupportFee, r.occupancyFee)
    : 0;
  const computedToSettle = firstPositiveNumber(
    r.totalAmount,
    advanceNum + secDepNum + addonsNum + occFeeNum
  );

  r.property = canonicalProp || r.property || '';
  r.propertyAddress = resolvedAddr;
  r.propertyLoc = resolvedAddr;
  r.PropertyLoc = resolvedAddr;

  r.rate = rentalNum;
  r.rentalAmount = rentalNum;
  r.RentalAmount = rentalNum;
  r.monthlyRentalRate = rentalNum;

  r.oneMonthAdvanceAmount = advanceNum;
  r.advanceAmount = advanceNum;
  r.AdvanceAmount = advanceNum;

  r.securityDeposit = secDepNum;
  r.occupancyFee = occFeeNum;
  r.occupancySupportFee = occFeeNum;

  r.toSettle = computedToSettle;
  r.ToSettle = computedToSettle;
  if (!toSafeNumber(r.totalAmount) && computedToSettle > 0) {
    r.totalAmount = computedToSettle;
  }

  if (r.signedContractUrl) {
    if (!r.pdfUrl) r.pdfUrl = r.signedContractUrl;
    if (!r.docUrl) r.docUrl = r.signedContractUrl;
  }

  applySignatureFieldsToRecord(r, getTenantSignatureValue(r));

  return r;
}

const CHECKLIST_ITEMS = [
  { key: 'Switches', label: 'Switches' },
  { key: 'Sockets', label: 'Sockets' },
  { key: 'Cabinet', label: 'Cabinet' },
  { key: 'Lavatory', label: 'Lavatory' },
  { key: 'LightBulb', label: 'Light Bulb' },
  { key: 'Faucets', label: 'Faucets' },
  { key: 'ShowerHead', label: 'Shower Head' },
  { key: 'ToiletFlush', label: 'Toilet Flush' },
  { key: 'ToiletBowl', label: 'Toilet Bowl' },
  { key: 'KitchenSink', label: 'Kitchen Sink' },
  { key: 'WallPaint', label: 'Wall Paint' },
  { key: 'Optional', label: 'Optional Items' },
  { key: 'Windows', label: 'Windows' }
];

let activeTab = RESERVATION_TAB;
let recordsByTab = {};
let reservationCacheByRecord = {};
let confirmResolver = null;
let isBusy = false;
let activeActionKey = null;
let eventsBound = false;
let pendingSignedUploadTarget = null;

function acquireLock(key) {
  if (isBusy || activeActionKey) return false;
  activeActionKey = key || 'LOCK';
  isBusy = true;
  return true;
}

function releaseLock() {
  activeActionKey = null;
  isBusy = false;
  setLoading(false);
}

function notifyUser(options) {
  setLoading(false);
  const notifyEl = document.getElementById('customNotifyModal');
  if (notifyEl) {
    notifyEl.classList.remove('z-50');
    notifyEl.classList.add('z-[60]');
  }
  if (typeof window.showCustomModal === 'function') {
    return window.showCustomModal(options);
  }
  const msg = typeof options === 'string' ? options : (options?.message || '');
  alert(msg);
  return Promise.resolve(true);
}

function showSignatureLockedPrompt() {
  const modal = document.getElementById('customNotifyModal');
  if (!modal) {
    alert('Signature Locked. Contact the System Administrator.');
    return;
  }

  const title = document.getElementById('customNotifyTitle');
  const message = document.getElementById('customNotifyMessage');
  const header = document.getElementById('customNotifyHeader');
  const icon = document.getElementById('customNotifyIcon');
  const closeButtons = [
    document.getElementById('customNotifyCloseBtn'),
    document.getElementById('customNotifyOkBtn')
  ].filter(Boolean);

  if (title) title.textContent = 'Signature Locked';
  if (message) message.textContent = 'This document has been signed and the signature field is locked. Contact the System Administrator to make any signature changes.';
  if (header) header.className = 'px-5 py-3.5 bg-rose-700 text-white flex items-center justify-between';
  if (icon) icon.textContent = '!';

  if (modal.dataset.lockPromptInitialized !== '1') {
    const close = () => {
      modal.classList.add('hidden');
      modal.classList.remove('flex');
    };
    closeButtons.forEach((button) => button.addEventListener('click', close));
    modal.addEventListener('click', (event) => {
      if (event.target === modal) close();
    });
    modal.dataset.lockPromptInitialized = '1';
  }

  modal.classList.remove('hidden', 'z-50');
  modal.classList.add('flex', 'z-[60]');
}

function createEmptyTabsMap() {
  const map = {};
  ALL_TABS.forEach(t => { map[t] = []; });
  return map;
}

function setLoading(show, message = 'Processing...') {
  const overlay = document.getElementById('loadingOverlay');
  const textEl = document.getElementById('loadingText');
  if (textEl) textEl.textContent = message;
  if (!overlay) return;
  if (show) {
    isBusy = true;
    overlay.classList.remove('hidden');
    overlay.classList.add('flex');
  } else {
    isBusy = false;
    overlay.classList.add('hidden');
    overlay.classList.remove('flex');
  }
}

function setSyncBadge(label, tone = 'ok') {
  const badge = document.getElementById('syncStatusBadge');
  if (!badge) return;
  badge.textContent = label;
  badge.className = 'px-2.5 py-1 rounded-full text-xs border ' + (
    tone === 'warn'
      ? 'bg-amber-900/70 text-amber-100 border-amber-300/40'
      : 'bg-emerald-900/70 text-emerald-100 border-emerald-400/30'
  );
}

function showConfirmModal(title, message, proceedLabel = 'Proceed') {
  setLoading(false);
  return new Promise((resolve) => {
    confirmResolver = resolve;
    document.getElementById('confirmModalTitle').textContent = title;
    document.getElementById('confirmModalMessage').textContent = message;
    document.getElementById('confirmProceedBtn').textContent = proceedLabel;
    const modal = document.getElementById('confirmModal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');
  });
}

function closeConfirmModal(result) {
  const modal = document.getElementById('confirmModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
  if (confirmResolver) {
    const fn = confirmResolver;
    confirmResolver = null;
    fn(result);
  }
}

function saveStorage() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(recordsByTab));
  } catch (e) {
    console.warn('Local storage save warning:', e);
  }
}

function loadStorage() {
  recordsByTab = createEmptyTabsMap();
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      ALL_TABS.forEach(t => {
        if (Array.isArray(parsed[t])) {
          const fallbackProp = PROPERTY_TABS.includes(t) ? t : '';
          recordsByTab[t] = parsed[t].map(rec => enrichRecordForTemplate(rec, fallbackProp));
        }
      });
    }
  } catch (e) {
    console.warn('Local storage read warning:', e);
  }
}

async function callBackend(payload, timeoutMs = BACKEND_TIMEOUT_MS) {
  const controller = new AbortController();
  const timerId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(WEB_APP_URL, {
      method: 'POST',
      redirect: 'follow',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(payload),
      signal: controller.signal
    });

    if (!resp.ok) {
      throw new Error(`HTTP ${resp.status} (${resp.statusText || 'Request failed'})`);
    }

    const text = await resp.text();
    let data;
    try {
      data = JSON.parse(text);
    } catch (_) {
      const snippet = String(text || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140);
      throw new Error(`Invalid server response: ${snippet || 'Empty response'}`);
    }

    if (!data || !data.success) {
      throw new Error((data && data.error) || 'Unknown backend error');
    }
    return data;
  } catch (err) {
    if (err && err.name === 'AbortError') {
      throw new Error('Request timed out after 3 minutes. Please check Apps Script Executions and try again.');
    }
    throw err;
  } finally {
    clearTimeout(timerId);
  }
}

async function syncAllFromSheet(silent = false) {
  if (!silent && !acquireLock('syncAllFromSheet')) return;
  if (!silent) setLoading(true, 'Syncing tabs from Google Sheet...');

  try {
    const data = await callBackend({ action: 'getAllContracts' });
    const incoming = data.contractsByProperty || {};
    const nextMap = createEmptyTabsMap();
    ALL_TABS.forEach(t => {
      const fallbackProp = PROPERTY_TABS.includes(t) ? t : '';
      const rawList = Array.isArray(incoming[t]) ? incoming[t] : [];
      nextMap[t] = rawList.map(rec => enrichRecordForTemplate(rec, fallbackProp));
    });
    recordsByTab = nextMap;
    saveStorage();
    renderTabsBar();
    renderTable();
    setSyncBadge('Synced with Sheet', 'ok');
  } catch (err) {
    console.error(err);
    setSyncBadge('Offline / Local Cache', 'warn');
    if (!silent) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Sync Failed',
        message: 'Could not sync from Sheet: ' + err.message
      });
    }
  } finally {
    if (!silent) releaseLock();
  }
}

function renderChecklistInputs() {
  const container = document.getElementById('checklistGrid');
  if (!container) return;
  container.innerHTML = CHECKLIST_ITEMS.map(item => `
    <div class="p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-1.5">
      <div class="flex items-center justify-between gap-2">
        <span class="text-xs font-semibold text-slate-700">${escapeHtml(item.label)}</span>
        <select id="chk_${item.key}" class="border border-slate-300 rounded px-2 py-0.5 text-xs bg-white">
          <option value="Good">Good</option>
          <option value="Fair">Fair</option>
          <option value="For Repair">For Repair</option>
          <option value="N/A">N/A</option>
        </select>
      </div>
      <input type="text" id="chk_${item.key}Com" placeholder="Remarks / condition note..." class="w-full border border-slate-200 rounded px-2 py-1 text-xs bg-white" />
    </div>
  `).join('');
}

function renderTabsBar() {
  const container = document.getElementById('propertyTabsContainer');
  if (!container) return;

  container.innerHTML = ALL_TABS.map(tab => {
    const count = (recordsByTab[tab] || []).length;
    const isActive = tab === activeTab;
    const isRes = tab === RESERVATION_TAB;
    const isRen = tab === RENEWAL_TAB;
    return `
      <button
        type="button"
        onclick="switchActiveTab('${escapeAttr(tab)}')"
        class="px-3 py-1.5 rounded-md border text-xs font-semibold transition ${
          isRes ? 'tab-pill-reservation' : isRen ? 'tab-pill-renewal' : ''
        } ${
          isActive
            ? 'tab-pill-active shadow-sm'
            : isRes
            ? 'bg-teal-50 text-teal-900 border-teal-300 hover:bg-teal-100'
            : isRen
            ? 'bg-blue-50 text-blue-900 border-blue-300 hover:bg-blue-100'
            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
        }"
      >
        ${escapeHtml(tab)} <span class="ml-1 opacity-75">(${count})</span>
      </button>
    `;
  }).join('');
}

window.switchActiveTab = function(tabName) {
  if (isBusy) return;
  activeTab = tabName;
  renderTabsBar();
  renderTable();
};

function formatPeso(num) {
  const n = Number(num) || 0;
  return '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(str) {
  return String(str ?? '').replace(/'/g, "\\'").replace(/"/g, '&quot;');
}

// ============================================================
// UPLOAD SIGNED CONTRACT RETURNED BY TENANT (TO TENANT FOLDER)
// ============================================================
function readFileObjectAsBase64(file) {
  return new Promise((resolve, reject) => {
    if (!file) return reject(new Error('No file selected.'));
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}

function ensureSignedContractFileInput() {
  let input = document.getElementById('signedContractFileInput');
  if (!input) {
    input = document.createElement('input');
    input.type = 'file';
    input.id = 'signedContractFileInput';
    input.accept = '.pdf,image/*,.doc,.docx';
    input.className = 'hidden';
    document.body.appendChild(input);
  }
  return input;
}

window.promptUploadSignedContract = async function(tabName, idx, onUploadedCallback = null) {
  if (isBusy) return;
  const targetTab = tabName || activeTab;
  const rows = recordsByTab[targetTab] || [];
  if (!rows.length || idx < 0 || idx >= rows.length) {
    await notifyUser({
      type: 'warning',
      title: 'No Record Selected',
      message: `No record available in ${targetTab} to attach a signed contract.`
    });
    return;
  }

  pendingSignedUploadTarget = { tab: targetTab, idx, onUploadedCallback };
  const input = ensureSignedContractFileInput();
  input.value = '';
  input.click();
};

async function processSelectedSignedContractFile(file) {
  if (!file || !pendingSignedUploadTarget) return;
  const { tab, idx, onUploadedCallback } = pendingSignedUploadTarget;
  pendingSignedUploadTarget = null;

  const row = recordsByTab[tab]?.[idx];
  if (!row) return;

  if (!acquireLock(`UPLOAD-SIGNED-${tab}-${idx}`)) return;
  setLoading(true, `Uploading signed contract to ${row.fullName}'s folder...`);

  try {
    const signedContract = await readFileObjectAsBase64(file);
    const resolvedProperty = (tab === RESERVATION_TAB || tab === RENEWAL_TAB)
      ? normalizePropertyName(row.property)
      : tab;

    const enriched = enrichRecordForTemplate(
      Object.assign({}, row, {
        tab,
        property: resolvedProperty || row.property,
        folderUrl: row.folderUrl || '',
        targetFolderUrl: row.folderUrl || ''
      }),
      PROPERTY_TABS.includes(tab) ? tab : row.property
    );

    const res = await callBackend({
      action: 'uploadSignedContract',
      tab,
      property: enriched.property,
      unitNo: enriched.unitNo || enriched.unitNumberType || '',
      rootFolderId: ROOT_FOLDER_ID,
      folderUrl: row.folderUrl || '',
      targetFolderUrl: row.folderUrl || '',
      saveInTenantFolder: true,
      replaceExistingLinks: true,
      record: enriched,
      signedContract,
      status: 'Signed'
    });

    applyUploadedContractUrls(row, res, file.name);
    if (res.sheetRow) row.sheetRow = res.sheetRow;
    row.status = res.status || 'Signed';
    row.tenantSigned = true;

    saveStorage();
    renderTabsBar();
    renderTable();
    setSyncBadge('Signed Contract Uploaded', 'ok');

    if (typeof onUploadedCallback === 'function') {
      onUploadedCallback(row, res);
    }

    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Signed Contract Uploaded',
      controlNumber: row.controlNumber || '',
      docUrl: row.docUrl || '',
      pdfUrl: row.pdfUrl || '',
      message: `Uploaded "${res.fileName || file.name}" into ${row.fullName}'s Drive folder. Clicking PDF or Doc will now open this uploaded file.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Upload Failed',
      message: 'Could not upload signed contract: ' + err.message
    });
  } finally {
    releaseLock();
  }
}

// ============================================================
// IN-APP DOCUMENT VIEWER & TENANT SIGNATURE EDITOR
// ============================================================
function ensureDocViewerModal() {
  if (document.getElementById('docViewerModal')) return;

  const tpl = document.createElement('template');
  tpl.innerHTML = `
    <div id="docViewerModal" class="fixed inset-0 z-50 hidden bg-slate-900/65 items-center justify-center p-4 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby="docViewerTitle">
      <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-6xl max-h-[94vh] flex flex-col overflow-hidden my-auto">
        <div class="px-6 py-4 bg-slate-900 text-white flex flex-wrap items-center justify-between gap-3">
          <div>
            <div class="flex items-center gap-2">
              <h2 id="docViewerTitle" class="text-base font-bold">Document Viewer &amp; Tenant Signature Editor</h2>
              <span id="docViewerControlBadge" class="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-200 border border-emerald-400/30 text-[11px] font-mono"></span>
            </div>
            <p id="docViewerSubtitle" class="text-xs text-slate-300 mt-0.5">Preview &amp; edit contract details in-app, capture tenant signature, or upload a tenant-signed copy.</p>
          </div>
          <button type="button" id="closeDocViewerBtn" class="text-white/80 hover:text-white text-xl font-bold px-2">&times;</button>
        </div>

        <div class="flex-1 overflow-y-auto p-5 bg-slate-100 grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div class="lg:col-span-7 bg-white border border-slate-200 rounded-xl shadow-sm p-6 space-y-4">
            <div class="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-slate-200">
              <div>
                <span class="text-[10px] font-bold uppercase tracking-wider text-emerald-700">Eve's Residences • In-App Document Editor</span>
                <h3 id="previewDocHeading" class="text-sm font-bold text-slate-900">LEASE / RENEWAL / RESERVATION AGREEMENT</h3>
              </div>
              <div class="flex items-center gap-2">
                <button type="button" id="toggleEmbedFrameBtn" class="hidden px-2.5 py-1 rounded border border-blue-200 bg-blue-50 text-xs font-semibold text-blue-700 hover:bg-blue-100">
                  Toggle Embedded File
                </button>
                <button type="button" id="toggleRawEditBtn" class="px-2.5 py-1 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  Edit Clauses
                </button>
              </div>
            </div>

            <div id="embeddedDocFrameWrap" class="hidden border border-slate-300 rounded-lg overflow-hidden bg-slate-50">
              <iframe id="embeddedDocFrame" title="Embedded Document Preview" class="w-full h-80 border-0 bg-white"></iframe>
            </div>

            <div id="docEditableFieldsGrid" class="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label class="field-label" for="viewerTenantName">Tenant Full Name</label>
                <input type="text" id="viewerTenantName" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerControlNo">Control Number</label>
                <input type="text" id="viewerControlNo" class="field-input" readonly />
              </div>
              <div>
                <label class="field-label" for="viewerProperty">Property</label>
                <input type="text" id="viewerProperty" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerUnitNo">Unit No.</label>
                <input type="text" id="viewerUnitNo" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerStartDate">Start Date</label>
                <input type="date" id="viewerStartDate" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerEndDate">End Date</label>
                <input type="date" id="viewerEndDate" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerRate">Rate / Amount (₱)</label>
                <input type="text" id="viewerRate" class="field-input" />
              </div>
              <div>
                <label class="field-label" for="viewerSignedDate">Tenant Signature Date</label>
                <input type="date" id="viewerSignedDate" class="field-input" />
              </div>
            </div>

            <div id="docClauseEditorBox" class="hidden">
              <label class="field-label" for="viewerAgreementText">Agreement Terms / Custom Clauses (Editable)</label>
              <textarea id="viewerAgreementText" rows="5" class="field-input leading-relaxed"></textarea>
            </div>

            <div id="liveDocumentPaper" class="border border-slate-300 rounded-lg p-5 bg-slate-50/70 space-y-4 text-xs text-slate-800">
              <div class="flex items-start justify-between border-b border-slate-300 pb-3">
                <div>
                  <div class="font-bold text-sm text-slate-900">EVE'S RESIDENCES</div>
                  <div class="text-[11px] text-slate-600">Lease &amp; Occupancy Agreement Record</div>
                </div>
                <div class="text-right font-mono text-[11px] text-slate-600">
                  <div>CTRL: <strong id="paperCtrlText">—</strong></div>
                  <div>DATE: <strong id="paperDateText">—</strong></div>
                </div>
              </div>

              <p id="paperSummaryParagraph" class="leading-relaxed text-slate-700"></p>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-6 pt-4 border-t border-dashed border-slate-300">
                <div class="space-y-1.5">
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Tenant Signature</div>
                  <div class="h-20 bg-white border border-slate-300 rounded-md flex items-center justify-center overflow-hidden px-2">
                    <img id="paperTenantSigImg" alt="Tenant Signature" class="max-h-16 max-w-full object-contain hidden" />
                    <span id="paperTenantTypedSig" class="font-serif italic text-lg text-slate-900 hidden"></span>
                    <span id="paperTenantSigPlaceholder" class="text-[11px] text-slate-400">Awaiting tenant signature</span>
                  </div>
                  <div class="border-t border-slate-700 pt-1 text-[11px] font-semibold text-slate-800" id="paperTenantNameCaption">
                    Tenant Name
                  </div>
                </div>

                <div class="space-y-1.5">
                  <div class="text-[10px] font-bold uppercase tracking-wider text-slate-500">Authorized Representative</div>
                  <div class="h-20 bg-white border border-slate-200 rounded-md flex flex-col items-center justify-center px-2 text-center">
                    <span id="paperRepName" class="text-xs font-semibold text-slate-800">Property Representative</span>
                    <span id="paperDocStatusTag" class="mt-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-100 text-emerald-800">Pending</span>
                  </div>
                  <div class="border-t border-slate-400 pt-1 text-[11px] text-slate-600">
                    Eve's Residences Management
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div class="lg:col-span-5 space-y-4">
            <div class="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-4">
              <div class="flex items-center justify-between">
                <h3 class="text-xs font-bold uppercase tracking-wider text-slate-800">Tenant Signature Pad</h3>
                <div class="inline-flex rounded-lg border border-slate-200 p-0.5 bg-slate-50 text-[11px]">
                  <button type="button" id="sigModeDrawBtn" class="px-2.5 py-1 rounded-md bg-slate-900 text-white font-semibold">Draw</button>
                  <button type="button" id="sigModeTypeBtn" class="px-2.5 py-1 rounded-md text-slate-600 font-semibold">Type</button>
                </div>
              </div>
              <p id="signatureLockNotice" class="hidden rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-[11px] font-semibold text-rose-800">
                Signature Locked. Contact the System Administrator.
              </p>

              <div id="sigDrawPanel" class="space-y-2">
                <div class="border-2 border-dashed border-slate-300 rounded-xl bg-slate-50 overflow-hidden">
                  <canvas id="tenantSignatureCanvas" width="440" height="170" class="w-full h-40 touch-none cursor-crosshair block bg-white"></canvas>
                </div>
                <div class="flex items-center justify-between text-[11px] text-slate-500">
                  <span>Sign with mouse, stylus, or finger</span>
                  <button type="button" id="clearSignaturePadBtn" class="text-rose-600 font-semibold hover:underline">
                    Clear Pad
                  </button>
                </div>
              </div>

              <div id="sigTypePanel" class="hidden space-y-2">
                <label class="field-label" for="typedSignatureInput">Type Tenant Signature</label>
                <input type="text" id="typedSignatureInput" class="field-input font-serif italic text-base" placeholder="Type full name as signature..." />
                <p class="text-[11px] text-slate-500">Converts typed name into a clean cursive signature on the document.</p>
              </div>

              <button type="button" id="applySignatureToDocBtn" class="w-full py-2 rounded-lg bg-[#217346] text-white text-xs font-semibold hover:bg-[#195a36] transition">
                Apply Signature to Document
              </button>
            </div>

            <div class="bg-white border border-slate-200 rounded-xl shadow-sm p-5 space-y-3">
              <h3 class="text-xs font-bold uppercase tracking-wider text-slate-800">Save &amp; Export Options</h3>
              <p class="text-[11px] text-slate-500 leading-relaxed">
                Updates the row details and tenant signature in the ledger, uploads a tenant-signed contract file into the tenant's folder, syncs with the Master Sheet &amp; Google Doc, or downloads a copy.
              </p>

              <button type="button" id="saveSignedDocToLedgerBtn" class="w-full py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition">
                Save Edits &amp; Signature to Row
              </button>

              <button type="button" id="uploadSignedContractViewerBtn" class="w-full py-2 rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 transition flex items-center justify-center gap-2">
                <span>Upload Signed Contract (PDF / Image)</span>
              </button>

              <div class="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button type="button" id="syncSignedDocBackendBtn" class="py-2 px-3 rounded-lg bg-indigo-600 text-white text-xs font-semibold hover:bg-indigo-700 transition">
                  Sync Signed Doc
                </button>
                <button type="button" id="downloadSignedHtmlBtn" class="py-2 px-3 rounded-lg border border-slate-300 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 transition">
                  Download Signed Copy
                </button>
              </div>
              <button type="button" id="createTenantSigningQrBtn" class="w-full py-2.5 rounded-lg border border-emerald-300 bg-emerald-50 text-emerald-800 text-xs font-bold hover:bg-emerald-100 transition">
                Show Optional Tenant Signing QR
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
  if (tpl.content.firstElementChild) {
    document.body.appendChild(tpl.content.firstElementChild);
  }
}

function ensureTenantQrModal() {
  if (document.getElementById('tenantSigningQrModal')) return;
  const tpl = document.createElement('template');
  tpl.innerHTML = `
    <div id="tenantSigningQrModal" class="fixed inset-0 z-[70] hidden bg-slate-950/70 items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="tenantSigningQrTitle">
      <div class="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 id="tenantSigningQrTitle" class="text-base font-bold text-slate-900">Tenant signing QR</h2>
            <p class="mt-1 text-xs text-slate-600">Optional tenant signing. Online QR links work from any internet connection.</p>
          </div>
          <button type="button" id="closeTenantSigningQrBtn" class="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Close QR code">&times;</button>
        </div>
        <p id="tenantSigningQrStatus" class="mt-4 text-sm font-semibold text-slate-800" role="status" aria-live="polite"></p>
        <div id="tenantSigningQrImageWrap" class="hidden mt-4 flex justify-center rounded-xl border border-slate-200 bg-white p-3">
          <img id="tenantSigningQrImage" class="h-64 w-64 max-w-full object-contain" alt="QR code for this tenant's contract signing page" />
        </div>
        <label for="tenantSigningQrUrl" class="mt-4 block text-xs font-semibold text-slate-700">Tenant signing link</label>
        <input id="tenantSigningQrUrl" readonly class="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-700" />
        <p id="tenantSigningQrExpiry" class="mt-2 text-[11px] text-slate-500"></p>
        <p class="mt-3 text-[11px] leading-relaxed text-amber-800">Keep the QR code visible only to the tenant signing this contract. The link expires after one hour and can only be used once.</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" id="copyTenantSigningQrUrlBtn" class="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Copy link</button>
          <button type="button" id="closeTenantSigningQrOkBtn" class="rounded-lg bg-[#217346] px-4 py-2 text-xs font-semibold text-white hover:bg-[#195a36]">Done</button>
        </div>
      </div>
    </div>
  `;
  if (tpl.content.firstElementChild) document.body.appendChild(tpl.content.firstElementChild);
}

function initDocViewerController() {
  ensureDocViewerModal();
  ensureTenantQrModal();
  const modal = document.getElementById('docViewerModal');
  if (!modal || modal.dataset.initialized === '1') return;
  modal.dataset.initialized = '1';

  const closeBtn = document.getElementById('closeDocViewerBtn');
  const toggleRawEditBtn = document.getElementById('toggleRawEditBtn');
  const toggleEmbedFrameBtn = document.getElementById('toggleEmbedFrameBtn');
  const embeddedDocFrameWrap = document.getElementById('embeddedDocFrameWrap');
  const embeddedDocFrame = document.getElementById('embeddedDocFrame');
  const clauseEditorBox = document.getElementById('docClauseEditorBox');

  const fTenantName = document.getElementById('viewerTenantName');
  const fControlNo = document.getElementById('viewerControlNo');
  const fProperty = document.getElementById('viewerProperty');
  const fUnitNo = document.getElementById('viewerUnitNo');
  const fStartDate = document.getElementById('viewerStartDate');
  const fEndDate = document.getElementById('viewerEndDate');
  const fRate = document.getElementById('viewerRate');
  const fSignedDate = document.getElementById('viewerSignedDate');
  const fAgreementText = document.getElementById('viewerAgreementText');

  const badgeEl = document.getElementById('docViewerControlBadge');
  const subtitleEl = document.getElementById('docViewerSubtitle');
  const paperCtrlText = document.getElementById('paperCtrlText');
  const paperDateText = document.getElementById('paperDateText');
  const paperSummaryParagraph = document.getElementById('paperSummaryParagraph');
  const paperTenantSigImg = document.getElementById('paperTenantSigImg');
  const paperTenantTypedSig = document.getElementById('paperTenantTypedSig');
  const paperTenantSigPlaceholder = document.getElementById('paperTenantSigPlaceholder');
  const paperTenantNameCaption = document.getElementById('paperTenantNameCaption');
  const paperRepName = document.getElementById('paperRepName');
  const paperDocStatusTag = document.getElementById('paperDocStatusTag');

  const sigModeDrawBtn = document.getElementById('sigModeDrawBtn');
  const sigModeTypeBtn = document.getElementById('sigModeTypeBtn');
  const sigDrawPanel = document.getElementById('sigDrawPanel');
  const sigTypePanel = document.getElementById('sigTypePanel');
  const typedSignatureInput = document.getElementById('typedSignatureInput');
  const clearPadBtn = document.getElementById('clearSignaturePadBtn');
  const applySigBtn = document.getElementById('applySignatureToDocBtn');
  const signatureLockNotice = document.getElementById('signatureLockNotice');

  const canvas = document.getElementById('tenantSignatureCanvas');
  const ctx = canvas ? canvas.getContext('2d') : null;

  const saveToRowBtn = document.getElementById('saveSignedDocToLedgerBtn');
  const uploadSignedViewerBtn = document.getElementById('uploadSignedContractViewerBtn');
  const syncBackendBtn = document.getElementById('syncSignedDocBackendBtn');
  const downloadCopyBtn = document.getElementById('downloadSignedHtmlBtn');
  const createTenantQrBtn = document.getElementById('createTenantSigningQrBtn');
  const tenantQrModal = document.getElementById('tenantSigningQrModal');
  const tenantQrStatus = document.getElementById('tenantSigningQrStatus');
  const tenantQrImage = document.getElementById('tenantSigningQrImage');
  const tenantQrImageWrap = document.getElementById('tenantSigningQrImageWrap');
  const tenantQrUrl = document.getElementById('tenantSigningQrUrl');
  const tenantQrExpiry = document.getElementById('tenantSigningQrExpiry');
  let localSigningAdminToken = '';
  let tenantQrSession = null;
  let tenantQrPollTimer = null;

  let activeMeta = { tab: activeTab, idx: -1, preferredType: 'doc' };
  let activeRecord = null;
  let sigMode = 'draw';
  let isDrawing = false;
  let hasDrawnStroke = false;
  let appliedSignatureImage = '';
  let appliedTypedSignature = '';
  let signatureLocked = false;

  function setSignatureLocked(locked, lockActions = locked) {
    signatureLocked = Boolean(locked);
    [sigModeDrawBtn, sigModeTypeBtn, clearPadBtn, applySigBtn, typedSignatureInput, fSignedDate]
      .filter(Boolean)
      .forEach((control) => {
        control.disabled = signatureLocked;
        control.setAttribute('aria-disabled', String(signatureLocked));
      });
    [saveToRowBtn, syncBackendBtn].filter(Boolean).forEach((control) => {
      control.disabled = Boolean(lockActions);
      control.setAttribute('aria-disabled', String(Boolean(lockActions)));
      control.classList.toggle('opacity-50', Boolean(lockActions));
      control.classList.toggle('cursor-not-allowed', Boolean(lockActions));
    });
    if (createTenantQrBtn) {
      createTenantQrBtn.disabled = signatureLocked || Boolean(tenantQrSession);
      createTenantQrBtn.setAttribute('aria-disabled', String(signatureLocked || Boolean(tenantQrSession)));
      createTenantQrBtn.classList.toggle('opacity-50', signatureLocked || Boolean(tenantQrSession));
      createTenantQrBtn.classList.toggle('cursor-not-allowed', signatureLocked || Boolean(tenantQrSession));
    }
    if (canvas) {
      canvas.style.pointerEvents = signatureLocked ? 'none' : '';
      canvas.classList.toggle('cursor-not-allowed', signatureLocked);
      canvas.classList.toggle('cursor-crosshair', !signatureLocked);
      canvas.setAttribute('aria-disabled', String(signatureLocked));
    }
    signatureLockNotice?.classList.toggle('hidden', !signatureLocked);
  }

  function toEmbeddableUrl(url) {
    if (!url) return '';
    if (/docs\.google\.com\/document\/d\/([a-zA-Z0-9_-]+)/.test(url)) {
      return url.replace(/\/(edit|view).*$/, '/preview');
    }
    if (/drive\.google\.com\/file\/d\/([a-zA-Z0-9_-]+)/.test(url)) {
      return url.replace(/\/(view|edit).*$/, '/preview');
    }
    const openIdMatch = url.match(/drive\.google\.com\/open\?id=([a-zA-Z0-9_-]+)/);
    if (openIdMatch && openIdMatch[1]) {
      return `https://drive.google.com/file/d/${openIdMatch[1]}/preview`;
    }
    return url;
  }

  function configureCanvas() {
    if (!ctx) return;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = '#0f172a';
  }

  function clearCanvas() {
    if (!ctx || !canvas) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    hasDrawnStroke = false;
  }

  function getCanvasPoint(evt) {
    const rect = canvas.getBoundingClientRect();
    const clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
    const clientY = evt.touches ? evt.touches[0].clientY : evt.clientY;
    const scaleX = rect.width ? (canvas.width / rect.width) : 1;
    const scaleY = rect.height ? (canvas.height / rect.height) : 1;
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  function startStroke(evt) {
    if (signatureLocked || !ctx || !canvas) return;
    evt.preventDefault();
    configureCanvas();
    const pt = getCanvasPoint(evt);
    ctx.beginPath();
    ctx.moveTo(pt.x, pt.y);
    isDrawing = true;
  }

  function moveStroke(evt) {
    if (!isDrawing || !ctx || !canvas) return;
    evt.preventDefault();
    const pt = getCanvasPoint(evt);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
    hasDrawnStroke = true;
  }

  function endStroke() {
    if (!isDrawing || !ctx) return;
    isDrawing = false;
    ctx.closePath();
  }

  if (canvas) {
    canvas.addEventListener('mousedown', startStroke);
    canvas.addEventListener('mousemove', moveStroke);
    window.addEventListener('mouseup', endStroke);
    canvas.addEventListener('touchstart', startStroke, { passive: false });
    canvas.addEventListener('touchmove', moveStroke, { passive: false });
    window.addEventListener('touchend', endStroke);
  }

  clearPadBtn?.addEventListener('click', () => {
    if (signatureLocked) {
      showSignatureLockedPrompt();
      return;
    }
    clearCanvas();
    appliedSignatureImage = '';
    renderPaperPreview();
  });

  function setSigMode(mode) {
    if (signatureLocked) {
      showSignatureLockedPrompt();
      return;
    }
    sigMode = mode;
    const isDraw = mode === 'draw';
    if (sigModeDrawBtn) {
      sigModeDrawBtn.className = isDraw
        ? 'px-2.5 py-1 rounded-md bg-slate-900 text-white font-semibold'
        : 'px-2.5 py-1 rounded-md text-slate-600 font-semibold';
    }
    if (sigModeTypeBtn) {
      sigModeTypeBtn.className = !isDraw
        ? 'px-2.5 py-1 rounded-md bg-slate-900 text-white font-semibold'
        : 'px-2.5 py-1 rounded-md text-slate-600 font-semibold';
    }
    sigDrawPanel?.classList.toggle('hidden', !isDraw);
    sigTypePanel?.classList.toggle('hidden', isDraw);
  }

  sigModeDrawBtn?.addEventListener('click', () => setSigMode('draw'));
  sigModeTypeBtn?.addEventListener('click', () => setSigMode('type'));

  toggleRawEditBtn?.addEventListener('click', () => {
    if (!clauseEditorBox || !toggleRawEditBtn) return;
    const willShow = clauseEditorBox.classList.contains('hidden');
    clauseEditorBox.classList.toggle('hidden', !willShow);
    toggleRawEditBtn.textContent = willShow ? 'Hide Clauses' : 'Edit Clauses';
  });

  toggleEmbedFrameBtn?.addEventListener('click', () => {
    embeddedDocFrameWrap?.classList.toggle('hidden');
  });

  function renderPaperPreview() {
    const tenant = (fTenantName?.value || '').trim() || 'Tenant';
    const ctrl = (fControlNo?.value || '').trim() || 'N/A';
    const prop = (fProperty?.value || '').trim() || 'Property';
    const unit = (fUnitNo?.value || '').trim() || 'Unit';
    const start = fStartDate?.value || 'TBD';
    const end = fEndDate?.value || 'TBD';
    const rate = (fRate?.value || '').trim() || '0.00';
    const signedDate = fSignedDate?.value || todayIso();

    if (badgeEl) badgeEl.textContent = ctrl;
    if (paperCtrlText) paperCtrlText.textContent = ctrl;
    if (paperDateText) paperDateText.textContent = signedDate;
    if (paperTenantNameCaption) paperTenantNameCaption.textContent = tenant;
    if (paperRepName) {
      paperRepName.textContent = (activeRecord && (activeRecord.propertyRep || activeRecord.representative || activeRecord.authorizedRepresentative)) || 'Property Representative';
    }
    if (paperDocStatusTag) {
      paperDocStatusTag.textContent = (activeRecord && activeRecord.status) || 'Pending';
    }

    const customClause = (fAgreementText?.value || '').trim();
    if (paperSummaryParagraph) {
      paperSummaryParagraph.textContent = customClause ||
        `This agreement covers unit ${unit} at Eve's Residences (${prop}) for ${tenant}, with term period from ${start} to ${end} at ₱${rate}. By signing below, the tenant confirms review and acceptance of the lease terms and move-in details.`;
    }

    if (appliedSignatureImage && paperTenantSigImg) {
      paperTenantSigImg.src = toEmbeddableDriveImageUrl(appliedSignatureImage);
      paperTenantSigImg.classList.remove('hidden');
      paperTenantTypedSig?.classList.add('hidden');
      paperTenantSigPlaceholder?.classList.add('hidden');
    } else if (appliedTypedSignature && paperTenantTypedSig) {
      paperTenantTypedSig.textContent = appliedTypedSignature;
      paperTenantTypedSig.classList.remove('hidden');
      paperTenantSigImg?.classList.add('hidden');
      paperTenantSigPlaceholder?.classList.add('hidden');
    } else {
      paperTenantSigImg?.classList.add('hidden');
      paperTenantTypedSig?.classList.add('hidden');
      paperTenantSigPlaceholder?.classList.remove('hidden');
    }
  }

  [fTenantName, fProperty, fUnitNo, fStartDate, fEndDate, fRate, fSignedDate, fAgreementText].forEach((el) => {
    if (!el) return;
    el.addEventListener('input', renderPaperPreview);
    el.addEventListener('change', renderPaperPreview);
  });

  applySigBtn?.addEventListener('click', async () => {
    if (signatureLocked) {
      showSignatureLockedPrompt();
      return;
    }
    if (fSignedDate && !fSignedDate.value) {
      fSignedDate.value = todayIso();
    }
    if (sigMode === 'draw') {
      if (!hasDrawnStroke || !canvas) {
        await notifyUser({
          type: 'warning',
          title: 'Signature Required',
          message: 'Please draw the tenant signature on the pad first.'
        });
        return;
      }
      appliedSignatureImage = canvas.toDataURL('image/png');
      appliedTypedSignature = '';
    } else {
      const typed = (typedSignatureInput?.value || '').trim();
      if (!typed) {
        await notifyUser({
          type: 'warning',
          title: 'Signature Required',
          message: 'Please type the tenant signature name first.'
        });
        return;
      }
      appliedTypedSignature = typed;
      appliedSignatureImage = '';
    }
    renderPaperPreview();
    activeRecord = Object.assign({}, activeRecord || {}, getActiveTenantSignaturePayload(), { tenantSigned: true });
    setSignatureLocked(true, false);
    showSignatureLockedPrompt();
  });

  function openViewer(data = {}, meta = {}) {
    activeMeta = {
      tab: meta.tab || activeTab,
      idx: typeof meta.idx === 'number' ? meta.idx : -1,
      preferredType: meta.preferredType || 'doc'
    };
    activeRecord = Object.assign({}, data);
    setSignatureLocked(false, false);

    const existingSig = getTenantSignatureValue(data);
    const isExistingImg = existingSig.startsWith('data:image/') || /^https?:\/\//i.test(existingSig);
    appliedSignatureImage = isExistingImg ? existingSig : '';
    appliedTypedSignature = (!isExistingImg && existingSig) ? existingSig : '';
    clearCanvas();
    if (typedSignatureInput) typedSignatureInput.value = appliedTypedSignature;
    setSigMode(appliedTypedSignature && !appliedSignatureImage ? 'type' : 'draw');

    if (fTenantName) fTenantName.value = data.fullName || data.tenantName || '';
    if (fControlNo) fControlNo.value = data.controlNumber || '';
    if (fProperty) fProperty.value = data.property || '';
    if (fUnitNo) fUnitNo.value = data.unitNo || data.unitNumberType || '';
    if (fStartDate) fStartDate.value = data.rentalStart || data.startExtendedContract || data.targetMoveInDate || data.startDate || '';
    if (fEndDate) fEndDate.value = data.rentalEnd || data.endExtendedContract || data.endDate || '';
    const numericRate = firstPositiveNumber(data.rate, data.rentalAmount, data.monthlyRentalRate, data.totalAmount);
    if (fRate) fRate.value = numericRate ? String(numericRate) : '';
    if (fSignedDate) fSignedDate.value = data.dateSigned || data.signedDate || todayIso();
    if (fAgreementText) fAgreementText.value = data.agreementText || '';

    const signedStatus = String(data.status || '').trim().toLowerCase() === 'signed';
    const isSigned = Boolean(data.tenantSigned || signedStatus || existingSig || data.signedContractUrl);
    setSignatureLocked(isSigned);

    const rawUrl = activeMeta.preferredType === 'pdf'
      ? (data.pdfUrl || data.signedContractUrl || data.docUrl || '')
      : (data.docUrl || data.signedContractUrl || data.pdfUrl || '');

    if (rawUrl && embeddedDocFrame) {
      embeddedDocFrame.src = toEmbeddableUrl(rawUrl);
      toggleEmbedFrameBtn?.classList.remove('hidden');
      embeddedDocFrameWrap?.classList.remove('hidden');
      if (subtitleEl) {
        subtitleEl.textContent = data.signedContractUrl
          ? 'Viewing tenant-uploaded contract stored in the tenant Drive folder.'
          : 'Opened inside in-app document viewer & tenant signature editor.';
      }
    } else {
      embeddedDocFrame?.removeAttribute('src');
      toggleEmbedFrameBtn?.classList.add('hidden');
      embeddedDocFrameWrap?.classList.add('hidden');
      if (subtitleEl) subtitleEl.textContent = 'In-app contract preview & tenant signature editor.';
    }

    renderPaperPreview();
    modal.classList.remove('hidden');
    modal.classList.add('flex');
    if (isSigned) showSignatureLockedPrompt();
  }

  function closeViewer() {
    modal.classList.add('hidden');
    modal.classList.remove('flex');
  }

  closeBtn?.addEventListener('click', closeViewer);
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeViewer();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
      if (tenantQrModal && !tenantQrModal.classList.contains('hidden')) {
        closeTenantQrModal();
      } else {
        closeViewer();
      }
    }
  });

  function getActiveTenantSignaturePayload() {
    if (signatureLocked) {
      const savedSignature = getTenantSignatureValue(activeRecord);
      const isImage = savedSignature.startsWith('data:image/') || /^https?:\/\//i.test(savedSignature);
      return {
        tenantSignature: savedSignature,
        'TENANT SIGNATURE': savedSignature,
        tenantSignatureDataUrl: isImage ? savedSignature : '',
        tenantTypedSignature: (!isImage && savedSignature) ? savedSignature : '',
        tenantSigned: true
      };
    }
    if (appliedSignatureImage) {
      return {
        tenantSignature: appliedSignatureImage,
        'TENANT SIGNATURE': appliedSignatureImage,
        tenantSignatureDataUrl: appliedSignatureImage,
        tenantTypedSignature: '',
        tenantSigned: true
      };
    }
    if (appliedTypedSignature) {
      return {
        tenantSignature: appliedTypedSignature,
        'TENANT SIGNATURE': appliedTypedSignature,
        tenantSignatureDataUrl: '',
        tenantTypedSignature: appliedTypedSignature,
        tenantSigned: true
      };
    }
    return {
      tenantSignature: '',
      'TENANT SIGNATURE': '',
      tenantSignatureDataUrl: '',
      tenantTypedSignature: '',
      tenantSigned: false
    };
  }

  function buildUpdatedViewerRecord() {
    const tenantName = (fTenantName?.value || '').trim();
    const prop = normalizePropertyName((fProperty?.value || '').trim()) || (fProperty?.value || '').trim();
    const unitVal = (fUnitNo?.value || '').trim();
    const startVal = fStartDate?.value || '';
    const endVal = fEndDate?.value || '';
    const rateNum = toSafeNumber(fRate?.value || 0);
    const signedDateVal = fSignedDate?.value || todayIso();
    const sigPayload = getActiveTenantSignaturePayload();

    return Object.assign({}, activeRecord || {}, {
      fullName: tenantName || (activeRecord && activeRecord.fullName) || '',
      tenantName: tenantName,
      controlNumber: (fControlNo?.value || '').trim(),
      property: prop,
      unitNo: unitVal,
      unitNumberType: (activeMeta.tab === RESERVATION_TAB) ? unitVal : ((activeRecord && activeRecord.unitNumberType) || unitVal),
      rentalStart: startVal,
      startExtendedContract: (activeMeta.tab === RENEWAL_TAB) ? startVal : ((activeRecord && activeRecord.startExtendedContract) || ''),
      targetMoveInDate: (activeMeta.tab === RESERVATION_TAB) ? startVal : ((activeRecord && activeRecord.targetMoveInDate) || ''),
      rentalEnd: endVal,
      endExtendedContract: (activeMeta.tab === RENEWAL_TAB) ? endVal : ((activeRecord && activeRecord.endExtendedContract) || ''),
      rate: rateNum,
      rentalAmount: rateNum,
      monthlyRentalRate: (activeMeta.tab === RESERVATION_TAB) ? rateNum : ((activeRecord && activeRecord.monthlyRentalRate) || rateNum),
      dateSigned: signedDateVal,
      signedDate: signedDateVal,
      agreementText: (fAgreementText?.value || '').trim(),
      ...sigPayload
    });
  }

  async function readLocalSigningApiResponse(response) {
    const body = await response.text();
    try {
      return JSON.parse(body);
    } catch (_) {
      if (/^\s*(<!doctype html|<html)/i.test(body)) {
        throw new Error('This staff app is being served by a static preview without its API. Run "npm start" for local use, or set SIGNING_API_URL in app-config.js to the Vercel signing API and allow this page origin in Vercel SIGNING_ADMIN_ORIGINS.');
      }
      throw new Error(`The signing service returned an invalid response (HTTP ${response.status}).`);
    }
  }

  function getSigningApiUrl(path) {
    const baseUrl = String(SIGNING_API_URL || '').trim().replace(/\/+$/, '');
    return `${baseUrl}${path}`;
  }

  async function getLocalSigningAdminToken() {
    if (localSigningAdminToken) return localSigningAdminToken;
    const storedToken = window.sessionStorage.getItem('tenantSigningAdminToken');
    if (storedToken) {
      localSigningAdminToken = storedToken;
      return localSigningAdminToken;
    }
    const response = await fetch(getSigningApiUrl('/api/admin/config'), { cache: 'no-store' });
    const data = await readLocalSigningApiResponse(response);
    if (!response.ok || !data.success) {
      throw new Error(data.error || 'Could not verify access to the signing service.');
    }
    if (data.adminToken) {
      localSigningAdminToken = data.adminToken;
      return localSigningAdminToken;
    }
    if (data.requiresAdminToken) {
      const suppliedToken = window.prompt('Enter the signing administrator token configured for this Vercel deployment.');
      if (!suppliedToken || !suppliedToken.trim()) {
        throw new Error('A signing administrator token is required to create a QR code.');
      }
      localSigningAdminToken = suppliedToken.trim();
      window.sessionStorage.setItem('tenantSigningAdminToken', localSigningAdminToken);
      return localSigningAdminToken;
    }
    throw new Error(data.error || 'The signing service did not provide administrator access.');
  }

  function closeTenantQrModal() {
    tenantQrModal?.classList.add('hidden');
    tenantQrModal?.classList.remove('flex');
  }

  function updateLocalRecordAfterTenantSigning(tab, idx, signedRecord) {
    const rows = recordsByTab[tab] || [];
    let target = rows[idx];
    if (!target || (target.controlNumber && target.controlNumber !== signedRecord.controlNumber)) {
      target = rows.find((row) =>
        (signedRecord.sheetRow && String(row.sheetRow) === String(signedRecord.sheetRow)) ||
        (signedRecord.controlNumber && row.controlNumber === signedRecord.controlNumber)
      );
    }
    if (target) {
      Object.assign(target, signedRecord);
      saveStorage();
      renderTabsBar();
      renderTable();
    }
    if (activeMeta.tab === tab && activeMeta.idx === idx) {
      activeRecord = Object.assign({}, activeRecord || {}, signedRecord);
      const signature = getTenantSignatureValue(signedRecord);
      const isImage = signature.startsWith('data:image/') || /^https?:\/\//i.test(signature);
      appliedSignatureImage = isImage ? signature : '';
      appliedTypedSignature = (!isImage && signature) ? signature : '';
      if (typedSignatureInput) typedSignatureInput.value = appliedTypedSignature;
      setSignatureLocked(true, true);
      renderPaperPreview();
    }
  }

  async function pollTenantSigningSession() {
    if (!tenantQrSession) return;
    try {
      const response = await fetch(getSigningApiUrl(`/api/signing-sessions/${encodeURIComponent(tenantQrSession.id)}`), {
        cache: 'no-store',
        headers: { Authorization: `Bearer ${localSigningAdminToken}` }
      });
      const data = await readLocalSigningApiResponse(response);
      if (response.ok && data.status === 'complete') {
        clearTimeout(tenantQrPollTimer);
        tenantQrPollTimer = null;
        if (data.record) {
          updateLocalRecordAfterTenantSigning(tenantQrSession.tab, tenantQrSession.idx, data.record);
        }
        tenantQrSession = null;
        setSignatureLocked(signatureLocked, signatureLocked);
        if (tenantQrStatus) tenantQrStatus.textContent = 'Tenant signature added to the Google Doc and signed PDF. Both files and the ledger have been updated.';
        if (tenantQrImageWrap) tenantQrImageWrap.classList.add('hidden');
        tenantQrUrl?.classList.add('hidden');
        tenantQrExpiry?.classList.add('hidden');
        return;
      }
      if (data.status === 'expired') {
        clearTimeout(tenantQrPollTimer);
        tenantQrPollTimer = null;
        tenantQrSession = null;
        setSignatureLocked(signatureLocked, signatureLocked);
        if (tenantQrStatus) tenantQrStatus.textContent = 'This QR code has expired. Create a new code if the tenant still needs to sign.';
        return;
      }
      if (tenantQrStatus && data.status === 'processing') {
        tenantQrStatus.textContent = 'Signature received. Updating the contract system…';
      } else if (tenantQrStatus && data.lastError) {
        tenantQrStatus.textContent = `The tenant signature has not synced yet: ${data.lastError}`;
      }
    } catch (_) {
      if (tenantQrStatus) tenantQrStatus.textContent = 'Checking signing status… The app will retry automatically.';
    }
    tenantQrPollTimer = window.setTimeout(pollTenantSigningSession, 2500);
  }

  createTenantQrBtn?.addEventListener('click', async () => {
    if (signatureLocked) {
      showSignatureLockedPrompt();
      return;
    }
    if (activeMeta.idx < 0) {
      await notifyUser({
        type: 'warning',
        title: 'Save Contract First',
        message: 'Save this contract to the ledger and generate its document before creating a tenant signing QR.'
      });
      return;
    }

    createTenantQrBtn.disabled = true;
    createTenantQrBtn.textContent = 'Creating signing QR…';
    try {
      const adminToken = await getLocalSigningAdminToken();
      const record = buildUpdatedViewerRecord();
      const response = await fetch(getSigningApiUrl('/api/signing-sessions'), {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${adminToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ tab: activeMeta.tab, record })
      });
      const data = await readLocalSigningApiResponse(response);
      if (!response.ok || !data.success) {
        throw new Error(data.error || 'Could not create a tenant signing QR.');
      }

      if (tenantQrPollTimer) clearTimeout(tenantQrPollTimer);
      tenantQrSession = { id: data.sessionId, tab: activeMeta.tab, idx: activeMeta.idx };
      if (tenantQrImage) {
        tenantQrImage.src = data.qrDataUrl;
        tenantQrImageWrap?.classList.remove('hidden');
      }
      if (tenantQrUrl) {
        tenantQrUrl.value = data.signingUrl;
        tenantQrUrl.classList.remove('hidden');
      }
      if (tenantQrExpiry) {
        tenantQrExpiry.textContent = `Expires ${new Date(data.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`;
        tenantQrExpiry.classList.remove('hidden');
      }
      createTenantQrBtn.disabled = true;
      createTenantQrBtn.textContent = 'Signing QR Active — Waiting for Tenant';
      if (tenantQrStatus) {
        tenantQrStatus.textContent = (String(SIGNING_API_URL || '').trim() || window.location.protocol === 'https:')
          ? 'The tenant can scan this QR code from any internet connection; office Wi-Fi is not required.'
          : 'Ask the tenant to connect to the office Wi-Fi and scan this QR code.';
      }
      tenantQrModal?.classList.remove('hidden');
      tenantQrModal?.classList.add('flex');
      pollTenantSigningSession();
    } catch (error) {
      const message = error.message === 'Failed to fetch'
        ? 'Cannot reach the signing service. Check SIGNING_API_URL, the Vercel deployment, and its allowed staff origins, or run "npm start" for local use.'
        : error.message;
      await notifyUser({
        type: 'error',
        title: 'Could Not Create QR',
        message
      });
    } finally {
      createTenantQrBtn.disabled = signatureLocked || Boolean(tenantQrSession);
      createTenantQrBtn.textContent = tenantQrSession
        ? 'Signing QR Active — Waiting for Tenant'
        : 'Show Optional Tenant Signing QR';
    }
  });

  document.getElementById('closeTenantSigningQrBtn')?.addEventListener('click', closeTenantQrModal);
  document.getElementById('closeTenantSigningQrOkBtn')?.addEventListener('click', closeTenantQrModal);
  tenantQrModal?.addEventListener('click', (event) => {
    if (event.target === tenantQrModal) closeTenantQrModal();
  });
  document.getElementById('copyTenantSigningQrUrlBtn')?.addEventListener('click', async (event) => {
    if (!tenantQrUrl?.value) return;
    try {
      await navigator.clipboard.writeText(tenantQrUrl.value);
      event.currentTarget.textContent = 'Copied';
    } catch (error) {
      tenantQrUrl.focus();
      tenantQrUrl.select();
      if (document.execCommand('copy')) {
        event.currentTarget.textContent = 'Copied';
      } else if (tenantQrStatus) {
        tenantQrStatus.textContent = 'Select and copy the signing link manually.';
      }
    }
  });

  saveToRowBtn?.addEventListener('click', async () => {
    const updated = buildUpdatedViewerRecord();
    const targetTab = activeMeta.tab || activeTab;
    const targetIdx = activeMeta.idx;

    if (targetIdx >= 0 && Array.isArray(recordsByTab[targetTab]) && recordsByTab[targetTab][targetIdx]) {
      recordsByTab[targetTab][targetIdx] = enrichRecordForTemplate(
        Object.assign({}, recordsByTab[targetTab][targetIdx], updated),
        PROPERTY_TABS.includes(targetTab) ? targetTab : updated.property
      );
      activeRecord = Object.assign({}, recordsByTab[targetTab][targetIdx]);
      saveStorage();
      renderTabsBar();
      renderTable();
    }

    window.dispatchEvent(new CustomEvent('tenantContractSigned', { detail: updated }));

    if (updated.tenantSigned || String(updated.status || '').trim().toLowerCase() === 'signed') {
      setSignatureLocked(true, true);
    }

    await notifyUser({
      type: 'success',
      title: 'Saved to Row',
      controlNumber: updated.controlNumber || '',
      message: 'Contract edits and tenant signature saved to the active ledger row.'
    });
  });

  uploadSignedViewerBtn?.addEventListener('click', () => {
    const targetTab = activeMeta.tab || activeTab;
    const targetIdx = activeMeta.idx;
    window.promptUploadSignedContract(targetTab, targetIdx, (updatedRow, res) => {
      activeRecord = Object.assign({}, updatedRow);
      setSignatureLocked(Boolean(updatedRow.tenantSigned || String(updatedRow.status || '').trim().toLowerCase() === 'signed' || updatedRow.signedContractUrl));
      const nextPreviewUrl = activeMeta.preferredType === 'pdf'
        ? (updatedRow.pdfUrl || updatedRow.signedContractUrl || updatedRow.docUrl)
        : (updatedRow.docUrl || updatedRow.signedContractUrl || updatedRow.pdfUrl);
      if (nextPreviewUrl && embeddedDocFrame) {
        embeddedDocFrame.src = toEmbeddableUrl(nextPreviewUrl);
        toggleEmbedFrameBtn?.classList.remove('hidden');
        embeddedDocFrameWrap?.classList.remove('hidden');
      }
      if (subtitleEl) {
        subtitleEl.textContent = 'Viewing tenant-uploaded contract stored in the tenant Drive folder.';
      }
      renderPaperPreview();
    });
  });

  syncBackendBtn?.addEventListener('click', async () => {
    if (!acquireLock('SYNC-SIGNED-DOC')) return;
    const updated = buildUpdatedViewerRecord();
    const targetTab = activeMeta.tab || activeTab;
    const targetIdx = activeMeta.idx;

    setLoading(true, 'Syncing edited & tenant-signed contract...');
    try {
      const enriched = enrichRecordForTemplate(
        Object.assign({}, updated, {
          tab: targetTab,
          property: (targetTab === RESERVATION_TAB || targetTab === RENEWAL_TAB) ? updated.property : targetTab
        }),
        PROPERTY_TABS.includes(targetTab) ? targetTab : updated.property
      );

      if (targetIdx >= 0 && Array.isArray(recordsByTab[targetTab]) && recordsByTab[targetTab][targetIdx]) {
        recordsByTab[targetTab][targetIdx] = enriched;
        saveStorage();
        renderTabsBar();
        renderTable();
      }

      window.dispatchEvent(new CustomEvent('syncSignedContractRequest', { detail: enriched }));

      const hasTenantSig = Boolean(getTenantSignatureValue(enriched));
      const useInsertEndpoint = hasTenantSig && Boolean(enriched.docUrl);

      const res = await callBackend({
        action: useInsertEndpoint ? 'insertTenantSignature' : 'saveContract',
        tab: targetTab,
        rootFolderId: ROOT_FOLDER_ID,
        record: enriched
      });

      const returnedSig = res.tenantSignature ?? res['TENANT SIGNATURE'] ?? getTenantSignatureValue(enriched);
      const isReturnedImg = returnedSig.startsWith('data:image/') || /^https?:\/\//i.test(returnedSig);
      appliedSignatureImage = isReturnedImg ? returnedSig : '';
      appliedTypedSignature = (!isReturnedImg && returnedSig) ? returnedSig : '';

      if (targetIdx >= 0 && recordsByTab[targetTab]?.[targetIdx]) {
        const targetRec = recordsByTab[targetTab][targetIdx];
        if (res.sheetRow) targetRec.sheetRow = res.sheetRow;
        if (res.pdfUrl) targetRec.pdfUrl = res.pdfUrl;
        if (res.docUrl) targetRec.docUrl = res.docUrl;
        if (res.folderUrl) targetRec.folderUrl = res.folderUrl;
        applySignatureFieldsToRecord(targetRec, returnedSig);
        activeRecord = Object.assign({}, targetRec);
        saveStorage();
        renderTabsBar();
        renderTable();
      }

      const signedAfterSync = Boolean(
        enriched.tenantSigned ||
        String(res.status || enriched.status || '').trim().toLowerCase() === 'signed' ||
        enriched.signedContractUrl
      );
      setSignatureLocked(signedAfterSync, signedAfterSync);

      if (res.pdfUrl && embeddedDocFrame && activeMeta.preferredType === 'pdf') {
        embeddedDocFrame.src = toEmbeddableUrl(res.pdfUrl);
      }

      renderPaperPreview();
      setSyncBadge('Signed Doc Synced', 'ok');
      releaseLock();
      await notifyUser({
        type: 'success',
        title: 'Synced to Sheet & Doc',
        controlNumber: enriched.controlNumber || '',
        pdfUrl: res.pdfUrl || enriched.pdfUrl || '',
        message: 'Edited contract details and tenant signature have been synced to the Master Sheet and document.'
      });
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Sync Failed',
        message: 'Could not sync signed contract: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  downloadCopyBtn?.addEventListener('click', () => {
    renderPaperPreview();
    const paperEl = document.getElementById('liveDocumentPaper');
    const rawCtrl = String(fControlNo?.value || 'contract').trim();
    const safeFilename = `${(rawCtrl || 'contract').replace(/[^a-zA-Z0-9_-]/g, '_')}_signed.html`;
    const htmlParts = [
      '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">',
      `<title>Signed Contract - ${escapeHtml(rawCtrl || 'Document')}</title>`,
      '<style>body{font-family:Arial,sans-serif;padding:32px;color:#0f172a;max-width:800px;margin:auto;}img{max-height:70px;}</style>',
      `</head><body>${paperEl ? paperEl.innerHTML : ''}</body></html>`
    ];
    const blob = new Blob([htmlParts.join('')], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = safeFilename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  });

  window.openContractViewer = openViewer;
}

window.openRecordInViewer = function(tabName, idx, preferredType = 'doc') {
  initDocViewerController();
  const rec = recordsByTab[tabName]?.[idx];
  if (!rec || typeof window.openContractViewer !== 'function') return;
  window.openContractViewer(rec, { tab: tabName, idx, preferredType });
};

function renderTable() {
  const thead = document.getElementById('ledgerTableHead');
  const tbody = document.getElementById('ledgerTableBody');
  const searchVal = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();
  const rows = recordsByTab[activeTab] || [];

  if (activeTab === RESERVATION_TAB) {
    thead.innerHTML = `
      <tr>
        <th>Row</th>
        <th>Control #</th>
        <th>Fullname</th>
        <th>Contact / Email</th>
        <th>Property</th>
        <th>Unit Number/Type</th>
        <th>Target Move-In</th>
        <th>Total Amount</th>
        <th>Paid</th>
        <th>Move-In Bal.</th>
        <th>Authorized Rep</th>
        <th>Status</th>
        <th>Date Sent</th>
        <th>Files</th>
        <th>Actions</th>
      </tr>
    `;

    const filtered = rows
      .map((rec, idx) => ({ rec, idx }))
      .filter(({ rec }) => {
        if (!searchVal) return true;
        return [
          rec.controlNumber,
          rec.fullName,
          rec.contactNumber,
          rec.email,
          rec.property,
          rec.unitNumberType,
          rec.targetMoveInDate,
          rec.authorizedRepresentative,
          rec.status,
          rec.dateSent || rec['Date Sent']
        ].join(' ').toLowerCase().includes(searchVal);
      });

    document.getElementById('recordCountBadge').textContent =
      `${filtered.length} ${filtered.length === 1 ? 'reservation' : 'reservations'}`;

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="15" class="text-center py-8 text-slate-500">
            No records in <strong>RESERVATION</strong>. Click <strong>+ New Reservation Form</strong> to add one.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map(({ rec, idx }) => {
      const effectiveDocUrl = rec.docUrl || rec.signedContractUrl || rec.pdfUrl;
      const effectivePdfUrl = rec.pdfUrl || rec.signedContractUrl || rec.docUrl;
      const links = [];
      if (effectiveDocUrl) {
        links.push(`<a href="${escapeAttr(effectiveDocUrl)}" onclick="openRecordInViewer('${escapeAttr(RESERVATION_TAB)}', ${idx}, 'doc'); return false;" class="text-blue-600 hover:underline font-semibold">Doc</a>`);
      }
      if (effectivePdfUrl) {
        links.push(`<a href="${escapeAttr(effectivePdfUrl)}" onclick="openRecordInViewer('${escapeAttr(RESERVATION_TAB)}', ${idx}, 'pdf'); return false;" class="text-rose-600 hover:underline font-semibold">PDF</a>`);
      }
      if (rec.idFileUrl) {
        links.push(`<a href="${escapeAttr(rec.idFileUrl)}" target="_blank" rel="noopener" class="text-teal-700 hover:underline font-semibold">ID</a>`);
      }
      if (rec.folderUrl) {
        links.push(`<a href="${escapeAttr(rec.folderUrl)}" target="_blank" rel="noopener" class="text-emerald-700 hover:underline font-semibold">Folder</a>`);
      }

      const dateSentVal = rec.dateSent || rec['Date Sent'] || '';
      const isSigned = rec.tenantSigned || String(rec.status || '').toLowerCase() === 'signed';
      const signedBadge = (isSigned && String(rec.status || '').toLowerCase() !== 'signed')
        ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">Signed</span>`
        : '';

      return `
        <tr>
          <td class="text-slate-500 font-mono text-[11px]">${idx + 1}</td>
          <td class="font-mono text-[11px] font-semibold text-slate-700">${escapeHtml(rec.controlNumber || '—')}</td>
          <td class="font-semibold text-slate-900">${escapeHtml(rec.fullName)}</td>
          <td>${escapeHtml(rec.contactNumber || '—')}<br><span class="text-[11px] text-slate-500">${escapeHtml(rec.email || '')}</span></td>
          <td class="font-semibold text-teal-800">${escapeHtml(rec.property || '—')}</td>
          <td>${escapeHtml(rec.unitNumberType || '—')}</td>
          <td>${escapeHtml(rec.targetMoveInDate || '—')}</td>
          <td class="text-right font-medium">${formatPeso(rec.totalAmount)}</td>
          <td class="text-right text-emerald-700 font-semibold">${formatPeso(rec.totalAmountPaid)}</td>
          <td class="text-right font-bold text-rose-700">${formatPeso(rec.remainingBalanceMoveIn)}</td>
          <td>${escapeHtml(rec.authorizedRepresentative || '—')}</td>
          <td>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-teal-100 text-teal-900 border border-teal-200">
              ${escapeHtml(rec.status || 'Reserved')}
            </span>${signedBadge}
          </td>
          <td>${escapeHtml(dateSentVal || '—')}</td>
          <td class="space-x-1.5">${links.length ? links.join(' • ') : '<span class="text-slate-400">—</span>'}</td>
          <td>
            <div class="flex items-center gap-1">
              <button type="button" onclick="generateReservationDoc(${idx})" class="px-2 py-1 rounded bg-teal-700 hover:bg-teal-800 text-white font-bold text-[11px]">
                ${rec.docUrl ? 'Regen' : 'Generate'}
              </button>
              <button type="button" onclick="insertReservationRepSignature(${idx})" class="px-2 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px]">
                Sign
              </button>
              <button type="button" onclick="emailReservationContract(${idx})" class="px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white font-bold text-[11px]">
                Email
              </button>
              <button type="button" onclick="promptUploadSignedContract('${escapeAttr(RESERVATION_TAB)}', ${idx})" class="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px]" title="Upload tenant-signed contract">
                Upload
              </button>
              <button type="button" onclick="convertReservationToContract(${idx})" class="px-2 py-1 rounded bg-[#217346] hover:bg-[#195a36] text-white font-bold text-[11px]">
                To Lease
              </button>
              <button type="button" onclick="openEditReservationModal(${idx})" class="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[11px]">
                Edit
              </button>
              <button type="button" onclick="deleteRowRecord(${idx})" class="px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[11px]">
                Del
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    return;
  }

  if (activeTab === RENEWAL_TAB) {
    thead.innerHTML = `
      <tr>
        <th>Row</th>
        <th>Control #</th>
        <th>Fullname</th>
        <th>Email</th>
        <th>Property / Unit</th>
        <th>Rental Amount</th>
        <th>Occ. Support</th>
        <th>Lease Expiration</th>
        <th>Renewal Option</th>
        <th>Extended Term</th>
        <th>Representative</th>
        <th>Date Signed</th>
        <th>Date Sent</th>
        <th>Status</th>
        <th>Files</th>
        <th>Actions</th>
      </tr>
    `;

    const filtered = rows
      .map((rec, idx) => ({ rec, idx }))
      .filter(({ rec }) => {
        if (!searchVal) return true;
        return [
          rec.controlNumber,
          rec.fullName,
          rec.email,
          rec.property,
          rec.unitNo,
          rec.renewalOptions,
          rec.representative,
          rec.status,
          rec.dateSent || rec['Date Sent']
        ].join(' ').toLowerCase().includes(searchVal);
      });

    document.getElementById('recordCountBadge').textContent =
      `${filtered.length} ${filtered.length === 1 ? 'renewal' : 'renewals'}`;

    if (filtered.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="16" class="text-center py-8 text-slate-500">
            No records in <strong>RENEWAL</strong>. Click <strong>+ New Renewal Form</strong> to add one.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = filtered.map(({ rec, idx }) => {
      const statusLower = String(rec.status || 'Pending').toLowerCase();
      const badgeClass = statusLower === 'sent' || statusLower === 'signed'
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : statusLower.includes('transferred')
        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
        : statusLower === 'generated'
        ? 'bg-blue-100 text-blue-800 border-blue-200'
        : 'bg-amber-100 text-amber-800 border-amber-200';

      const effectivePdfUrl = rec.pdfUrl || rec.signedContractUrl || rec.docUrl;
      const effectiveDocUrl = rec.docUrl || rec.signedContractUrl || rec.pdfUrl;
      const links = [];
      if (effectivePdfUrl) {
        links.push(`<a href="${escapeAttr(effectivePdfUrl)}" onclick="openRecordInViewer('${escapeAttr(RENEWAL_TAB)}', ${idx}, 'pdf'); return false;" class="text-rose-600 hover:underline font-semibold">PDF</a>`);
      }
      if (effectiveDocUrl) {
        links.push(`<a href="${escapeAttr(effectiveDocUrl)}" onclick="openRecordInViewer('${escapeAttr(RENEWAL_TAB)}', ${idx}, 'doc'); return false;" class="text-blue-600 hover:underline font-semibold">Doc</a>`);
      }
      if (rec.folderUrl) {
        links.push(`<a href="${escapeAttr(rec.folderUrl)}" target="_blank" rel="noopener" class="text-emerald-700 hover:underline font-semibold">Folder</a>`);
      }

      const occLabel = String(rec.subjectToOccupancy || 'NO').toUpperCase() === 'YES'
        ? `YES (${formatPeso(rec.occupancySupportFee)})`
        : 'NO';

      const extRange = (rec.startExtendedContract || rec.endExtendedContract)
        ? `${escapeHtml(rec.startExtendedContract || '—')} to ${escapeHtml(rec.endExtendedContract || '—')}`
        : '—';
      const dateSentVal = rec.dateSent || rec['Date Sent'] || '';

      const signedBadge = (rec.tenantSigned && statusLower !== 'signed')
        ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">Signed</span>`
        : '';

      return `
        <tr>
          <td class="text-slate-500 font-mono text-[11px]">${idx + 1}</td>
          <td class="font-mono text-[11px] font-semibold text-slate-700">${escapeHtml(rec.controlNumber || '—')}</td>
          <td class="font-semibold text-slate-900">${escapeHtml(rec.fullName)}</td>
          <td>${escapeHtml(rec.email || '—')}</td>
          <td><span class="font-semibold text-blue-800">${escapeHtml(rec.property || '—')}</span> • Unit ${escapeHtml(rec.unitNo || '—')}</td>
          <td class="text-right font-medium">${formatPeso(rec.rentalAmount)}</td>
          <td>${occLabel}</td>
          <td>${escapeHtml(rec.leaseExpiration || '—')}</td>
          <td class="font-medium">${escapeHtml(rec.renewalOptions || '—')}</td>
          <td>${extRange}</td>
          <td>${escapeHtml(rec.representative || rec.propertyRep || '—')}</td>
          <td>${escapeHtml(rec.dateSigned || '—')}</td>
          <td>${escapeHtml(dateSentVal || '—')}</td>
          <td>
            <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badgeClass}">
              ${escapeHtml(rec.status || 'Pending')}
            </span>${signedBadge}
          </td>
          <td class="space-x-1.5">${links.length ? links.join(' • ') : '<span class="text-slate-400">—</span>'}</td>
          <td>
            <div class="flex items-center gap-1">
              <button type="button" onclick="generateRenewalDoc(${idx})" class="px-2 py-1 rounded bg-blue-700 hover:bg-blue-800 text-white font-bold text-[11px]">
                ${rec.docUrl ? 'Regen' : 'Generate'}
              </button>
              <button type="button" onclick="insertRenewalRepSignature(${idx})" class="px-2 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px]">
                Sign
              </button>
              <button type="button" onclick="emailRenewalContract(${idx})" class="px-2 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px]">
                Email
              </button>
              <button type="button" onclick="promptUploadSignedContract('${escapeAttr(RENEWAL_TAB)}', ${idx})" class="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px]" title="Upload tenant-signed renewal letter">
                Upload
              </button>
              <button type="button" onclick="transferRenewalToLease(${idx})" class="px-2 py-1 rounded bg-[#217346] hover:bg-[#195a36] text-white font-bold text-[11px]" title="Transfer renewal entry to property lease sheet">
                To Lease
              </button>
              <button type="button" onclick="openEditRenewalModal(${idx})" class="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[11px]">
                Edit
              </button>
              <button type="button" onclick="deleteRowRecord(${idx})" class="px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[11px]">
                Del
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    return;
  }

  thead.innerHTML = `
    <tr>
      <th>Row</th>
      <th>Control #</th>
      <th>Fullname</th>
      <th>Unit No.</th>
      <th>Stay / Terms</th>
      <th>Rate</th>
      <th>Sec. Deposit</th>
      <th>Occ. Support</th>
      <th>Rental Start</th>
      <th>Rental End</th>
      <th>Email</th>
      <th>Rep</th>
      <th>Status</th>
      <th>Date Sent</th>
      <th>Files</th>
      <th>Actions</th>
    </tr>
  `;

  const filtered = rows
    .map((rec, idx) => ({ rec, idx }))
    .filter(({ rec }) => {
      if (!searchVal) return true;
      const hay = [
        rec.controlNumber,
        rec.fullName,
        rec.unitNo,
        rec.stayType,
        rec.terms,
        rec.email,
        rec.propertyRep,
        rec.status,
        rec.dateSent
      ].join(' ').toLowerCase().includes(searchVal);
      return hay;
    });

  document.getElementById('recordCountBadge').textContent =
    `${filtered.length} ${filtered.length === 1 ? 'record' : 'records'}`;

  if (filtered.length === 0) {
    tbody.innerHTML = `
      <tr>
        <td colspan="16" class="text-center py-8 text-slate-500">
          No contracts in <strong>${escapeHtml(activeTab)}</strong> matching your filter.
        </td>
      </tr>
    `;
    return;
  }

  tbody.innerHTML = filtered.map(({ rec, idx }) => {
    const statusLower = String(rec.status || 'Pending').toLowerCase();
    const badgeClass = statusLower === 'sent' || statusLower === 'signed'
      ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
      : statusLower === 'generated'
      ? 'bg-blue-100 text-blue-800 border-blue-200'
      : 'bg-amber-100 text-amber-800 border-amber-200';

    const effectivePdfUrl = rec.pdfUrl || rec.signedContractUrl || rec.docUrl;
    const effectiveDocUrl = rec.docUrl || rec.signedContractUrl || rec.pdfUrl;
    const fileLinks = [];
    if (effectivePdfUrl) {
      fileLinks.push(`<a href="${escapeAttr(effectivePdfUrl)}" onclick="openRecordInViewer('${escapeAttr(activeTab)}', ${idx}, 'pdf'); return false;" class="text-rose-600 hover:underline font-semibold">PDF</a>`);
    }
    if (effectiveDocUrl) {
      fileLinks.push(`<a href="${escapeAttr(effectiveDocUrl)}" onclick="openRecordInViewer('${escapeAttr(activeTab)}', ${idx}, 'doc'); return false;" class="text-blue-600 hover:underline font-semibold">Doc</a>`);
    }
    if (rec.folderUrl) {
      fileLinks.push(`<a href="${escapeAttr(rec.folderUrl)}" target="_blank" rel="noopener" class="text-emerald-700 hover:underline font-semibold">Folder</a>`);
    }

    const signedBadge = (rec.tenantSigned && statusLower !== 'signed')
      ? `<span class="ml-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-semibold">Signed</span>`
      : '';

    return `
      <tr>
        <td class="text-slate-500 font-mono text-[11px]">${idx + 1}</td>
        <td class="font-mono text-[11px] font-semibold text-slate-700">${escapeHtml(rec.controlNumber || '—')}</td>
        <td class="font-semibold text-slate-900">${escapeHtml(rec.fullName)}</td>
        <td>${escapeHtml(rec.unitNo)}</td>
        <td>${escapeHtml(rec.stayType)} / ${escapeHtml(rec.terms)}</td>
        <td class="text-right font-medium">${formatPeso(rec.rate)}</td>
        <td class="text-right">${formatPeso(rec.securityDeposit)}</td>
        <td>${escapeHtml(rec.subjectToOccupancy || 'NO')}</td>
        <td>${escapeHtml(rec.rentalStart || '—')}</td>
        <td>${escapeHtml(rec.rentalEnd || '—')}</td>
        <td>${escapeHtml(rec.email || '—')}</td>
        <td>${escapeHtml(rec.propertyRep || '—')}</td>
        <td>
          <span class="px-2 py-0.5 rounded-full text-[11px] font-semibold border ${badgeClass}">
            ${escapeHtml(rec.status || 'Pending')}
          </span>${signedBadge}
        </td>
        <td>${escapeHtml(rec.dateSent || '—')}</td>
        <td class="space-x-2">${fileLinks.length ? fileLinks.join(' • ') : '<span class="text-slate-400">—</span>'}</td>
        <td>
          <div class="flex items-center gap-1">
            <button type="button" onclick="generateRowContract(${idx})" class="px-2 py-1 rounded bg-[#217346] hover:bg-[#195a36] text-white font-bold text-[11px]">
              ${rec.docUrl ? 'Regen' : 'Generate'}
            </button>
            <button type="button" onclick="insertRowRepSignature(${idx})" class="px-2 py-1 rounded bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px]" title="Insert Property Rep signature">
              Sign
            </button>
            <button type="button" onclick="emailRowContract(${idx})" class="px-2 py-1 rounded bg-teal-600 hover:bg-teal-700 text-white font-bold text-[11px]" title="Email contract PDF">
              Email
            </button>
            <button type="button" onclick="promptUploadSignedContract('${escapeAttr(activeTab)}', ${idx})" class="px-2 py-1 rounded bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-[11px]" title="Upload tenant-signed contract">
              Upload
            </button>
            <button type="button" onclick="openEditContractModal(${idx})" class="px-2 py-1 rounded bg-slate-200 hover:bg-slate-300 text-slate-800 font-bold text-[11px]">
              Edit
            </button>
            <button type="button" onclick="deleteRowRecord(${idx})" class="px-2 py-1 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-[11px]">
              Del
            </button>
          </div>
        </td>
      </tr>
    `;
  }).join('');
}

function todayIso() {
  const now = new Date();
  const tzOffset = now.getTimezoneOffset() * 60000;
  return new Date(now.getTime() - tzOffset).toISOString().slice(0, 10);
}

function nowTimeHm() {
  const now = new Date();
  return now.toTimeString().slice(0, 5);
}

// ============================================================
// SUCCEEDING CONTRACT LOOKUP (TRIAL -> EXTENDED TRIAL, ETC.)
// ============================================================
function normalizeMatchKey(val) {
  return String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function findPreviousTenantContract(fullName, property, unitNo) {
  const targetName = normalizeMatchKey(fullName);
  const targetProp = normalizePropertyName(property);
  const targetUnit = normalizeMatchKey(unitNo);

  if (!targetName || (!targetProp && !targetUnit)) return null;

  const searchOrder = [];
  if (targetProp && Array.isArray(recordsByTab[targetProp])) {
    searchOrder.push(targetProp);
  }
  PROPERTY_TABS.forEach(p => {
    if (!searchOrder.includes(p)) searchOrder.push(p);
  });
  searchOrder.push(RENEWAL_TAB, RESERVATION_TAB);

  const candidates = [];
  searchOrder.forEach((tabName, tabPriority) => {
    const list = recordsByTab[tabName] || [];
    list.forEach((rec, idx) => {
      const recName = normalizeMatchKey(rec.fullName);
      if (!recName || recName !== targetName) return;

      const recProp = normalizePropertyName(rec.property || (PROPERTY_TABS.includes(tabName) ? tabName : ''));
      const recUnit = normalizeMatchKey(rec.unitNo || rec.unitNumberType);

      const propMatches = !targetProp || recProp === targetProp;
      const unitMatches = !targetUnit || recUnit === targetUnit;

      if (propMatches && unitMatches) {
        let score = 100 - tabPriority;
        if (targetProp && recProp === targetProp) score += 25;
        if (targetUnit && recUnit === targetUnit) score += 25;
        if (PROPERTY_TABS.includes(tabName)) score += 10;
        candidates.push({ rec, score, order: idx });
      }
    });
  });

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => (b.score - a.score) || (b.order - a.order));
  return candidates[0].rec;
}

function suggestNextContractTerm(currentTerms) {
  const t = String(currentTerms || '').trim().toLowerCase();
  if (!t) return '1st Extended Trial';
  if (t.includes('3rd extended')) return 'Monthly';
  if (t.includes('2nd extended')) return '3rd Extended Trial';
  if (t.includes('1st extended') || t === 'extended trial') return '2nd Extended Trial';
  if (t.includes('trial') || t.includes('starter') || t.includes('initial')) return '1st Extended Trial';
  return currentTerms;
}

function suggestNextRenewalOption(currentTermOrOption) {
  const raw = String(currentTermOrOption || '').trim();
  const t = raw.toLowerCase();
  if (!t) return '1 Year Renewal';
  if (t.includes('3rd extended')) return 'Monthly Renewal';
  if (t.includes('2nd extended')) return '3rd Extended Trial';
  if (t.includes('1st extended') || t === 'extended trial') return '2nd Extended Trial';
  if (t.includes('trial') || t.includes('starter') || t.includes('initial')) return '1st Extended Trial';
  if (t.includes('renewal')) return raw;
  return `${raw} Renewal`;
}

function applyPreviousContractToForm(prev, { overwriteExisting = false } = {}) {
  if (!prev) return false;

  const setField = (id, value) => {
    if (value === undefined || value === null || value === '') return;
    const el = document.getElementById(id);
    if (!el) return;
    if (overwriteExisting || !String(el.value || '').trim()) {
      el.value = value;
    }
  };

  const normalizedProp = normalizePropertyName(prev.property || activeTab);
  if (PROPERTY_TABS.includes(normalizedProp)) {
    setField('property', normalizedProp);
  }
  setField('unitNo', prev.unitNo || prev.unitNumberType || '');
  setField('fullName', prev.fullName || '');

  const carryFields = [
    'firstName', 'lastName', 'middleName', 'email', 'contactNumber',
    'mobileNumber', 'fbMessenger', 'age', 'gender', 'civilStatus',
    'nationality', 'religion', 'permanentAddress', 'recentAddress',
    'marketingSource', 'company', 'workStatus', 'position', 'companyTel',
    'companyAddress', 'companyEmail', 'companyMessenger', 'ec1Name',
    'ec1Phone', 'ec1Email', 'ec1Messenger', 'ec2Name', 'ec2Phone',
    'ec2Email', 'ec2Messenger', 'numPersons', 'idType', 'propertyRep',
    'stayType', 'subjectToOccupancy'
  ];
  carryFields.forEach(field => setField(field, prev[field]));

  const prevRate = firstPositiveNumber(prev.rate, prev.rentalAmount, prev.monthlyRentalRate);
  if (prevRate > 0) setField('rate', prevRate);

  const prevSec = toSafeNumber(prev.securityDeposit);
  if (prevSec > 0) setField('securityDeposit', prevSec);

  const prevOcc = firstPositiveNumber(prev.occupancyFee, prev.occupancySupportFee);
  if (prevOcc > 0) setField('occupancyFee', prevOcc);

  if (prev.rentalEnd) {
    setField('rentalStart', prev.rentalEnd);
  }

  const nextTerm = suggestNextContractTerm(prev.terms || prev.renewalOptions);
  if (nextTerm) {
    setField('terms', nextTerm);
  }

  const tenantStatusEl = document.getElementById('tenantStatus');
  if (tenantStatusEl && tenantStatusEl.value === 'New') {
    const hasExtendedOption = Array.from(tenantStatusEl.options).some(o => o.value === 'Extended Trial');
    if (hasExtendedOption && String(nextTerm || '').toLowerCase().includes('extended')) {
      tenantStatusEl.value = 'Extended Trial';
    }
  }

  document.getElementById('editingRowIndex').value = '';
  document.getElementById('sheetRow').value = '';
  document.getElementById('controlNumber').value = '';
  document.getElementById('docUrl').value = '';
  document.getElementById('pdfUrl').value = '';
  document.getElementById('folderUrl').value = prev.folderUrl || '';
  document.getElementById('dateSent').value = '';
  document.getElementById('status').value = 'Pending';

  const banner = document.getElementById('reservationFetchBanner');
  const bannerText = document.getElementById('reservationFetchText');
  if (banner && bannerText) {
    bannerText.textContent =
      `Fetched previous contract (${prev.controlNumber || 'No Control #'}) for ${prev.fullName} — ${prev.property || activeTab} Unit ${prev.unitNo || '—'} | Prev Term: ${prev.terms || '—'} → Suggested: ${nextTerm}`;
    banner.classList.remove('hidden');
  }

  return true;
}

function applyPreviousContractToRenewalForm(prev, { overwriteExisting = false } = {}) {
  if (!prev) return false;

  const setField = (id, value) => {
    if (value === undefined || value === null || value === '') return;
    const el = document.getElementById(id);
    if (!el) return;
    if (overwriteExisting || !String(el.value || '').trim()) {
      el.value = value;
    }
  };

  setField('renFullname', prev.fullName || '');
  setField('renEmail', prev.email || '');
  setField('renUnitNo', prev.unitNo || prev.unitNumberType || '');

  const normalizedProp = normalizePropertyName(prev.property || activeTab);
  if (PROPERTY_TABS.includes(normalizedProp)) {
    const propEl = document.getElementById('renProperty');
    if (propEl && (overwriteExisting || !String(propEl.value || '').trim())) {
      propEl.value = normalizedProp;
      syncRenewalPropertyAddress();
    }
  }
  if (prev.propertyAddress) {
    setField('renPropertyAddress', prev.propertyAddress);
  }

  const prevRate = firstPositiveNumber(prev.rentalAmount, prev.rate, prev.monthlyRentalRate);
  if (prevRate > 0) setField('renRentalAmount', prevRate);

  const isOccYes = String(prev.subjectToOccupancy || 'NO').toUpperCase() === 'YES';
  if (overwriteExisting || !String(document.getElementById('renSubjectToOccupancy')?.value || '').trim()) {
    document.getElementById('renSubjectToOccupancy').value = isOccYes ? 'YES' : 'NO';
  }
  const prevOcc = firstPositiveNumber(prev.occupancySupportFee, prev.occupancyFee);
  if (prevOcc > 0) setField('renOccupancySupportFee', prevOcc);

  const prevEnd = prev.endExtendedContract || prev.rentalEnd || prev.leaseExpiration || '';
  if (prevEnd) {
    setField('renLeaseExpiration', prevEnd);
    setField('renStartExtended', prevEnd);
  }

  const nextOption = suggestNextRenewalOption(prev.renewalOptions || prev.terms);
  if (nextOption) {
    setField('renRenewalOptions', nextOption);
  }

  const repVal = prev.representative || prev.propertyRep || prev.authorizedRepresentative || '';
  if (repVal) setField('renRepresentative', repVal);

  document.getElementById('renEditingRowIndex').value = '';
  document.getElementById('renSheetRow').value = '';
  document.getElementById('renControlNumber').value = '';
  document.getElementById('renDocUrl').value = '';
  document.getElementById('renPdfUrl').value = '';
  document.getElementById('renFolderUrl').value = prev.folderUrl || '';
  document.getElementById('renDateSent').value = '';
  document.getElementById('renStatus').value = 'Pending';

  const banner = document.getElementById('renFetchBanner');
  const bannerText = document.getElementById('renFetchText');
  if (banner && bannerText) {
    bannerText.textContent =
      `Fetched previous contract (${prev.controlNumber || 'No Control #'}) for ${prev.fullName} — ${normalizedProp || 'Property'} Unit ${prev.unitNo || '—'} | Prev Term: ${prev.renewalOptions || prev.terms || '—'} → Suggested: ${nextOption}`;
    banner.classList.remove('hidden');
  }

  return true;
}

async function fetchPreviousContractForForm(silentIfNotFound = false) {
  const fullName = document.getElementById('fullName')?.value.trim();
  const property = document.getElementById('property')?.value.trim();
  const unitNo = document.getElementById('unitNo')?.value.trim();

  if (!fullName) {
    if (!silentIfNotFound) {
      await notifyUser({
        type: 'warning',
        title: 'Tenant Name Required',
        message: 'Enter the tenant Full Name (along with Property and Unit No.) to fetch their previous contract.'
      });
    }
    return false;
  }

  const match = findPreviousTenantContract(fullName, property, unitNo);
  if (!match) {
    if (!silentIfNotFound) {
      await notifyUser({
        type: 'info',
        title: 'No Previous Contract Found',
        message: `No prior record matched "${fullName}" (${property || 'Any Property'}, Unit ${unitNo || 'Any Unit'}).`
      });
    }
    return false;
  }

  return applyPreviousContractToForm(match, { overwriteExisting: !silentIfNotFound });
}

async function fetchPreviousContractForRenewalForm(silentIfNotFound = false) {
  const fullName = document.getElementById('renFullname')?.value.trim();
  const property = document.getElementById('renProperty')?.value.trim();
  const unitNo = document.getElementById('renUnitNo')?.value.trim();

  if (!fullName) {
    if (!silentIfNotFound) {
      await notifyUser({
        type: 'warning',
        title: 'Tenant Name Required',
        message: 'Enter the tenant FULLNAME (along with Property and Unit No.) to fetch their previous contract.'
      });
    }
    return false;
  }

  const match = findPreviousTenantContract(fullName, property, unitNo);
  if (!match) {
    if (!silentIfNotFound) {
      await notifyUser({
        type: 'info',
        title: 'No Previous Contract Found',
        message: `No prior record matched "${fullName}" (${property || 'Any Property'}, Unit ${unitNo || 'Any Unit'}).`
      });
    }
    return false;
  }

  return applyPreviousContractToRenewalForm(match, { overwriteExisting: !silentIfNotFound });
}

// ============================================================
// RENEWAL FORM HELPERS
// ============================================================
function syncRenewalPropertyAddress() {
  const prop = normalizePropertyName(document.getElementById('renProperty')?.value || 'ECO 888');
  const addrSelect = document.getElementById('renPropertyAddress');
  if (!addrSelect) return;
  for (const opt of addrSelect.options) {
    if (normalizePropertyName(opt.dataset.prop) === prop) {
      opt.selected = true;
      return;
    }
  }
  if (PROPERTY_ADDRESS_MAP[prop]) {
    addrSelect.value = PROPERTY_ADDRESS_MAP[prop];
  }
}

function syncRenewalPropertyFromAddress() {
  const addrSelect = document.getElementById('renPropertyAddress');
  const propSelect = document.getElementById('renProperty');
  if (!addrSelect || !propSelect) return;
  const selectedOpt = addrSelect.options[addrSelect.selectedIndex];
  const mappedProp = normalizePropertyName(selectedOpt?.dataset?.prop);
  if (mappedProp && PROPERTY_TABS.includes(mappedProp)) {
    propSelect.value = mappedProp;
  }
}

function openRenewalModal(prefill = {}, rowIndex = '') {
  const isEditing = rowIndex !== '' && Boolean(prefill.fullName);
  document.getElementById('renModalTitle').textContent = isEditing
    ? `Edit Lease Renewal — ${prefill.fullName}`
    : 'LEASE RENEWAL FORM';
  document.getElementById('renewalForm').reset();
  document.getElementById('renEditingRowIndex').value = rowIndex;
  document.getElementById('renSheetRow').value = prefill.sheetRow || '';
  document.getElementById('renControlNumber').value = prefill.controlNumber || '';
  document.getElementById('renDocUrl').value = prefill.docUrl || '';
  document.getElementById('renPdfUrl').value = prefill.pdfUrl || '';
  document.getElementById('renFolderUrl').value = prefill.folderUrl || '';

  document.getElementById('renFullname').value = prefill.fullName || '';
  document.getElementById('renEmail').value = prefill.email || '';
  document.getElementById('renUnitNo').value = prefill.unitNo || '';

  const normalizedPrefillProp = normalizePropertyName(prefill.property);
  const defaultProp = PROPERTY_TABS.includes(normalizedPrefillProp)
    ? normalizedPrefillProp
    : (PROPERTY_TABS.includes(activeTab) ? activeTab : 'ECO 888');
  document.getElementById('renProperty').value = defaultProp;
  syncRenewalPropertyAddress();
  if (prefill.propertyAddress) {
    document.getElementById('renPropertyAddress').value = prefill.propertyAddress;
  }

  document.getElementById('renRentalAmount').value = firstPositiveNumber(prefill.rentalAmount, prefill.rate);
  document.getElementById('renSubjectToOccupancy').value = prefill.subjectToOccupancy || 'NO';
  document.getElementById('renOccupancySupportFee').value = firstPositiveNumber(prefill.occupancySupportFee, prefill.occupancyFee);
  document.getElementById('renLeaseExpiration').value = prefill.leaseExpiration || prefill.rentalEnd || '';
  document.getElementById('renRenewalOptions').value = prefill.renewalOptions || '1 Year Renewal';
  document.getElementById('renStartExtended').value = prefill.startExtendedContract || prefill.rentalEnd || '';
  document.getElementById('renEndExtended').value = prefill.endExtendedContract || '';
  document.getElementById('renRepresentative').value = prefill.representative || prefill.propertyRep || '';
  document.getElementById('renDateSigned').value = prefill.dateSigned || todayIso();
  document.getElementById('renStatus').value = prefill.status || 'Pending';
  document.getElementById('renDateSent').value = prefill.dateSent || '';

  const banner = document.getElementById('renFetchBanner');
  if (!isEditing && prefill.fullName) {
    const prevMatch = findPreviousTenantContract(prefill.fullName, defaultProp, prefill.unitNo);
    if (prevMatch) {
      applyPreviousContractToRenewalForm(prevMatch, { overwriteExisting: false });
    } else if (banner) {
      banner.classList.add('hidden');
    }
  } else if (banner) {
    banner.classList.add('hidden');
  }

  const modal = document.getElementById('renewalModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

window.openEditRenewalModal = function(idx) {
  const rec = recordsByTab[RENEWAL_TAB]?.[idx];
  if (!rec) return;
  openRenewalModal(rec, String(idx));
};

function closeRenewalModal() {
  const modal = document.getElementById('renewalModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function collectRenewalFormRecord() {
  const editIdxStr = document.getElementById('renEditingRowIndex').value;
  const existingRec = (editIdxStr !== '' && recordsByTab[RENEWAL_TAB]?.[Number(editIdxStr)]) || {};
  const prop = normalizePropertyName(document.getElementById('renProperty').value);
  const existingCtrl = document.getElementById('renControlNumber').value.trim();
  const repVal = document.getElementById('renRepresentative').value.trim();
  const isSubjectOcc = document.getElementById('renSubjectToOccupancy').value === 'YES';
  const resolvedAddress = resolvePropertyAddress(prop, document.getElementById('renPropertyAddress').value);
  const existingSig = getTenantSignatureValue(existingRec);

  return enrichRecordForTemplate({
    ...existingRec,
    id: existingCtrl || ('REN-' + Date.now()),
    controlNumber: existingCtrl,
    sheetRow: document.getElementById('renSheetRow').value || '',
    tab: RENEWAL_TAB,
    fullName: document.getElementById('renFullname').value.trim(),
    email: document.getElementById('renEmail').value.trim(),
    unitNo: document.getElementById('renUnitNo').value.trim(),
    property: prop,
    propertyAddress: resolvedAddress,
    rentalAmount: Number(document.getElementById('renRentalAmount').value) || 0,
    subjectToOccupancy: isSubjectOcc ? 'YES' : 'NO',
    occupancySupportFee: isSubjectOcc ? (Number(document.getElementById('renOccupancySupportFee').value) || 0) : 0,
    leaseExpiration: document.getElementById('renLeaseExpiration').value,
    renewalOptions: document.getElementById('renRenewalOptions').value.trim(),
    startExtendedContract: document.getElementById('renStartExtended').value,
    endExtendedContract: document.getElementById('renEndExtended').value,
    representative: repVal,
    propertyRep: repVal,
    dateSigned: document.getElementById('renDateSigned').value,
    status: document.getElementById('renStatus').value || 'Pending',
    dateSent: document.getElementById('renDateSent').value || '',
    docUrl: document.getElementById('renDocUrl').value.trim(),
    pdfUrl: document.getElementById('renPdfUrl').value.trim(),
    folderUrl: document.getElementById('renFolderUrl').value.trim(),
    tenantSignature: existingSig,
    'TENANT SIGNATURE': existingSig
  }, prop);
}

window.generateRenewalDoc = async function(idx) {
  if (!acquireLock(`REN-${idx}`)) return;
  const row = recordsByTab[RENEWAL_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }

  const enrichedRow = enrichRecordForTemplate(row, row.property);
  Object.assign(row, enrichedRow);

  const autoInsertSignature = document.getElementById('autoInsertSignatureToggle')?.checked ?? true;
  setLoading(true, `Generating Lease Renewal Letter for ${row.fullName}...`);
  try {
    const res = await callBackend({
      action: 'generateRenewalContract',
      rootFolderId: ROOT_FOLDER_ID,
      templateId: RENEWAL_TEMPLATE_ID,
      autoInsertSignature,
      record: enrichedRow
    });

    row.controlNumber = res.controlNumber || row.controlNumber;
    row.id = row.controlNumber || row.id;
    row.docUrl = res.docUrl || row.docUrl;
    row.pdfUrl = res.pdfUrl || row.pdfUrl;
    row.folderUrl = res.folderUrl || row.folderUrl;
    if (res.sheetRow) row.sheetRow = res.sheetRow;
    const returnedSig = res.tenantSignature ?? res['TENANT SIGNATURE'];
    if (returnedSig !== undefined) applySignatureFieldsToRecord(row, returnedSig);
    row.status = 'Generated';

    saveStorage();
    renderTabsBar();
    renderTable();
    setSyncBadge('Renewal Letter Generated', 'ok');
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Lease Renewal Generated',
      message: `Lease Renewal Letter generated for ${row.fullName}.`,
      controlNumber: row.controlNumber,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Renewal Generation Failed',
      message: 'Lease Renewal generation failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.insertRenewalRepSignature = async function(idx) {
  if (!acquireLock(`REN-SIGN-${idx}`)) return;
  const row = recordsByTab[RENEWAL_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.docUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Generate the Lease Renewal Letter first before inserting a signature.'
    });
    return;
  }
  const repName = row.representative || row.propertyRep || prompt('Enter Representative name (e.g. Property Representative Gray or Marla):', '');
  if (!repName || !repName.trim()) {
    releaseLock();
    return;
  }
  row.representative = repName.trim();
  row.propertyRep = repName.trim();

  setLoading(true, `Inserting ${row.representative}'s signature...`);
  try {
    const res = await callBackend({
      action: 'insertRepSignature',
      tab: RENEWAL_TAB,
      record: enrichRecordForTemplate(Object.assign({}, row, { tab: RENEWAL_TAB }), row.property)
    });
    if (res.pdfUrl) row.pdfUrl = res.pdfUrl;
    saveStorage();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Signature Inserted',
      message: `Signature of ${row.representative} inserted into ${row.fullName}'s Lease Renewal Letter!`,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Signature Failed',
      message: 'Signature insertion failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.emailRenewalContract = async function(idx) {
  if (!acquireLock(`REN-EMAIL-${idx}`)) return;
  const row = recordsByTab[RENEWAL_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.email) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Missing Email Address',
      message: 'Tenant email address is missing for this renewal.'
    });
    return;
  }
  if (!row.docUrl && !row.pdfUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Generate the Lease Renewal Letter first before emailing.'
    });
    return;
  }

  setLoading(true, `Sending Lease Renewal PDF to ${row.email}...`);
  try {
    const res = await callBackend({
      action: 'emailSignedContract',
      tab: RENEWAL_TAB,
      record: enrichRecordForTemplate(Object.assign({}, row, { tab: RENEWAL_TAB }), row.property)
    });
    row.status = 'Sent';
    row.dateSent = res.dateSent || todayIso();
    saveStorage();
    renderTabsBar();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Renewal Letter Emailed',
      message: `Lease Renewal Letter emailed to ${row.email} and marked as Sent.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Email Failed',
      message: 'Email failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.transferRenewalToLease = async function(idx) {
  if (isBusy) return;
  const row = recordsByTab[RENEWAL_TAB]?.[idx];
  if (!row) return;

  const targetProp = normalizePropertyName(row.property || 'ECO 888') || 'ECO 888';
  const confirmed = await showConfirmModal(
    'Transfer Renewal to Lease Sheet',
    `Transfer "${row.fullName}" (Unit ${row.unitNo || '—'}) to the "${targetProp}" property tab with Tenant Status set to "Renewal" and carry over existing tenant details?`,
    'To Lease'
  );
  if (!confirmed) return;

  if (!acquireLock(`REN-TO-LEASE-${idx}`)) return;
  const enrichedRow = enrichRecordForTemplate(Object.assign({}, row, { tab: RENEWAL_TAB }), targetProp);
  setLoading(true, `Transferring ${row.fullName} to ${targetProp} tab...`);

  try {
    const res = await callBackend({
      action: 'transferRenewalToLease',
      property: targetProp,
      record: enrichedRow
    });

    if (String(row.status || '').toUpperCase() !== 'SENT') {
      row.status = 'Transferred to Lease';
    }
    saveStorage();

    await syncAllFromSheet(true);
    activeTab = res.targetProperty || targetProp;
    renderTabsBar();
    renderTable();
    setSyncBadge(`Transferred to ${activeTab}`, 'ok');
    releaseLock();

    await notifyUser({
      type: 'success',
      title: 'Transferred to Lease Sheet',
      message: `${row.fullName} has been added to ${activeTab} (Row ${res.targetSheetRow || 'new'}) as a Renewal tenant${res.inheritedProfile ? ' with existing tenant details carried over' : ''}.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Transfer Failed',
      message: 'Could not transfer renewal to lease sheet: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

// ============================================================
// RESERVATION FORM HELPERS
// ============================================================
function updateDaysBeforeMoveIn() {
  const moveInVal = document.getElementById('resTargetMoveIn').value;
  const outEl = document.getElementById('resDaysBeforeMoveIn');
  if (!moveInVal) {
    outEl.value = '';
    return;
  }
  const [y, m, d] = moveInVal.split('-').map(Number);
  const moveMid = new Date(y, m - 1, d);
  const now = new Date();
  const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  outEl.value = String(Math.round((moveMid.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24)));
}

function recalcReservationTotals() {
  const addonRows = Array.from(document.querySelectorAll('#addonsRowsContainer .addon-row'));
  let addonsTotal = 0;
  addonRows.forEach(row => {
    const amt = Number(row.querySelector('.addon-amount-input')?.value) || 0;
    addonsTotal += amt;
  });

  const num = (id) => Number(document.getElementById(id)?.value) || 0;
  const totalAmount =
    num('resOneMonthAdvanceAmount') +
    num('resFirstSecDepositAmount') +
    num('resSecondSecDepositAmount') +
    addonsTotal +
    num('resOccupancySupportFee');

  const totalPaid = num('resTotalAmountPaid');
  const remainingMoveIn = Math.max(0, totalAmount - totalPaid);

  document.getElementById('resAddonsTotalAmount').value = addonsTotal.toFixed(2);
  document.getElementById('resTotalAmount').value = totalAmount.toFixed(2);
  document.getElementById('resRemainingBalanceMoveIn').value = remainingMoveIn.toFixed(2);
}

function addAddonRow(itemName = '', itemAmount = 0) {
  const container = document.getElementById('addonsRowsContainer');
  const idx = container.querySelectorAll('.addon-row').length + 1;
  const div = document.createElement('div');
  div.className = 'grid grid-cols-1 sm:grid-cols-12 gap-2 items-end addon-row';
  div.innerHTML = `
    <div class="sm:col-span-7">
      <label class="field-label">ITEM ${idx}:</label>
      <input type="text" class="field-input addon-item-input" value="${escapeAttr(itemName)}" placeholder="Add-on item description" />
    </div>
    <div class="sm:col-span-4">
      <label class="field-label">ITEM AMOUNT:</label>
      <input type="number" step="0.01" class="field-input addon-amount-input res-calc-trigger" value="${Number(itemAmount) || 0}" />
    </div>
    <div class="sm:col-span-1 flex justify-end">
      <button type="button" onclick="removeAddonRow(this)" class="px-2.5 py-1.5 rounded bg-slate-100 hover:bg-rose-100 text-slate-600 hover:text-rose-700 text-xs font-bold" title="Remove item">
        &times;
      </button>
    </div>
  `;
  div.querySelector('.addon-amount-input').addEventListener('input', recalcReservationTotals);
  container.appendChild(div);
  recalcReservationTotals();
}

window.removeAddonRow = function(btn) {
  const container = document.getElementById('addonsRowsContainer');
  const rows = container.querySelectorAll('.addon-row');
  if (rows.length <= 1) {
    rows[0].querySelector('.addon-item-input').value = '';
    rows[0].querySelector('.addon-amount-input').value = '0';
    recalcReservationTotals();
    return;
  }
  btn.closest('.addon-row')?.remove();
  container.querySelectorAll('.addon-row').forEach((r, i) => {
    const lbl = r.querySelector('label');
    if (lbl) lbl.textContent = `ITEM ${i + 1}:`;
  });
  recalcReservationTotals();
};

function parseAddonsSummary(summaryStr) {
  if (!summaryStr || typeof summaryStr !== 'string') return [];
  return summaryStr
    .split('|')
    .map(part => part.trim())
    .filter(Boolean)
    .map(part => {
      const colonIdx = part.lastIndexOf(':');
      if (colonIdx === -1) return { item: part, amount: 0 };
      const item = part.slice(0, colonIdx).trim();
      const amount = parseFloat(part.slice(colonIdx + 1).replace(/[^\d.-]/g, '')) || 0;
      return { item, amount };
    });
}

function renderAddonRowsFromList(addons = []) {
  const container = document.getElementById('addonsRowsContainer');
  container.innerHTML = '';
  if (!Array.isArray(addons) || addons.length === 0) {
    addAddonRow('', 0);
    return;
  }
  addons.forEach(a => addAddonRow(a.item || a.name || '', a.amount || 0));
}

function collectAddonRows() {
  const rows = Array.from(document.querySelectorAll('#addonsRowsContainer .addon-row'));
  return rows
    .map(r => ({
      item: r.querySelector('.addon-item-input')?.value.trim() || '',
      amount: Number(r.querySelector('.addon-amount-input')?.value) || 0
    }))
    .filter(a => a.item !== '' || a.amount > 0);
}

function openReservationModal(defaultProperty = 'ECO 888') {
  document.getElementById('resModalTitle').textContent = 'RESERVATION FORM';
  document.getElementById('reservationForm').reset();
  document.getElementById('resEditingRowIndex').value = '';
  document.getElementById('resSheetRow').value = '';
  document.getElementById('resControlNumber').value = '';
  document.getElementById('resIdFileUrl').value = '';
  document.getElementById('resDocUrl').value = '';
  document.getElementById('resPdfUrl').value = '';
  document.getElementById('resIdFileName').textContent = 'No file chosen';
  const normalizedDefault = normalizePropertyName(defaultProperty);
  document.getElementById('resProperty').value = PROPERTY_TABS.includes(normalizedDefault) ? normalizedDefault : 'ECO 888';
  document.getElementById('resGender').value = 'MALE';
  document.getElementById('resOccupants').value = '1';
  document.getElementById('resSubjectToOccupancy').value = 'NO';
  document.getElementById('resStatus').value = 'Reserved';
  const resDateSentEl = document.getElementById('resDateSent');
  if (resDateSentEl) resDateSentEl.value = '';
  renderAddonRowsFromList([]);
  updateDaysBeforeMoveIn();
  recalcReservationTotals();

  const modal = document.getElementById('reservationModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

window.openEditReservationModal = function(idx) {
  const rec = recordsByTab[RESERVATION_TAB]?.[idx];
  if (!rec) return;

  document.getElementById('resModalTitle').textContent = `Edit Reservation — ${rec.fullName}`;
  document.getElementById('resEditingRowIndex').value = String(idx);
  document.getElementById('resSheetRow').value = rec.sheetRow || '';
  document.getElementById('resControlNumber').value = rec.controlNumber || '';
  document.getElementById('resIdFileUrl').value = rec.idFileUrl || '';
  document.getElementById('resDocUrl').value = rec.docUrl || '';
  document.getElementById('resPdfUrl').value = rec.pdfUrl || '';
  document.getElementById('resIdFileName').textContent = rec.idFileUrl ? 'Uploaded ID linked' : 'No file chosen';

  document.getElementById('resFullname').value = rec.fullName || '';
  document.getElementById('resAge').value = rec.age || '';
  document.getElementById('resGender').value = rec.gender || 'MALE';
  document.getElementById('resCompany').value = rec.company || '';
  document.getElementById('resPosition').value = rec.position || '';
  document.getElementById('resIdPresented').value = rec.validIdPresented || '';
  document.getElementById('resContactNumber').value = rec.contactNumber || '';
  document.getElementById('resEmail').value = rec.email || '';
  document.getElementById('resMessenger').value = rec.messengerAccount || '';
  document.getElementById('resVehiclePlate').value = rec.vehiclePlateNumber || '';
  document.getElementById('resOccupants').value = rec.declaredOccupants || '1';
  document.getElementById('resTargetMoveIn').value = rec.targetMoveInDate || '';
  document.getElementById('resDaysBeforeMoveIn').value = rec.daysBeforeMoveIn ?? '';

  document.getElementById('resUnitNumberType').value = rec.unitNumberType || '';
  document.getElementById('resProperty').value = normalizePropertyName(rec.property) || 'ECO 888';
  document.getElementById('resMonthlyRate').value = rec.monthlyRentalRate ?? 0;
  document.getElementById('resReservationFee').value = rec.reservationFee ?? 0;
  document.getElementById('resReservationNonRefundableOn').value = rec.reservationNonRefundableOn || '';
  document.getElementById('resAdminFee').value = rec.adminFee ?? 0;
  document.getElementById('resSubjectToOccupancy').value = rec.subjectToOccupancy || 'NO';
  document.getElementById('resOccupancySupportFee').value = rec.occupancySupportFee ?? 0;
  document.getElementById('resOneMonthAdvanceAmount').value = rec.oneMonthAdvanceAmount ?? 0;
  if (document.getElementById('resAdvanceNonRefundableOn')) {
    document.getElementById('resAdvanceNonRefundableOn').value = rec.advanceNonRefundableOn || '';
  }
  document.getElementById('resFirstSecDepositAmount').value = rec.firstSecDepositAmount ?? 0;
  if (document.getElementById('resFirstSecNonRefundableOn')) {
    document.getElementById('resFirstSecNonRefundableOn').value = rec.firstSecNonRefundableOn || '';
  }
  document.getElementById('resSecondSecDepositAmount').value = rec.secondSecDepositAmount ?? 0;
  if (document.getElementById('resSecondDepositNonRefundableOn')) {
    document.getElementById('resSecondDepositNonRefundableOn').value = rec.secondDepositNonRefundableOn || '';
  }

  const restoredAddons = (Array.isArray(rec.addons) && rec.addons.length > 0)
    ? rec.addons
    : parseAddonsSummary(rec.addonsItemsSummary);
  renderAddonRowsFromList(restoredAddons);

  document.getElementById('resTotalAmountPaid').value = rec.totalAmountPaid ?? 0;
  recalcReservationTotals();

  document.getElementById('resRemainingBalancePaymentDate').value = rec.remainingBalancePaymentDate || '';
  document.getElementById('resOneMonthAdvancePaymentDate').value = rec.oneMonthAdvancePaymentDate || '';
  document.getElementById('resFirstSecDepositPaymentDate').value = rec.firstSecDepositPaymentDate || '';
  document.getElementById('resSecondSecDepositPaymentDate').value = rec.secondSecDepositPaymentDate || '';
  document.getElementById('resAuthorizedRepresentative').value = rec.authorizedRepresentative || '';
  document.getElementById('resStatus').value = rec.status || 'Reserved';
  const resDateSentEl = document.getElementById('resDateSent');
  if (resDateSentEl) resDateSentEl.value = rec.dateSent || rec['Date Sent'] || '';

  const modal = document.getElementById('reservationModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
};

function closeReservationModal() {
  const modal = document.getElementById('reservationModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function collectReservationRecord() {
  recalcReservationTotals();
  updateDaysBeforeMoveIn();
  const editIdxStr = document.getElementById('resEditingRowIndex').value;
  const existingRec = (editIdxStr !== '' && recordsByTab[RESERVATION_TAB]?.[Number(editIdxStr)]) || {};
  const existingCtrl = document.getElementById('resControlNumber').value.trim();
  const addons = collectAddonRows();
  const addonsSummary = addons.map(a => `${a.item || 'Item'}: ₱${Number(a.amount || 0).toLocaleString()}`).join(' | ');
  const dateSentVal = document.getElementById('resDateSent')?.value || '';
  const prop = normalizePropertyName(document.getElementById('resProperty').value);
  const existingSig = getTenantSignatureValue(existingRec);

  return enrichRecordForTemplate({
    ...existingRec,
    id: existingCtrl || ('RES-' + Date.now()),
    controlNumber: existingCtrl || ('RES-' + Date.now()),
    sheetRow: document.getElementById('resSheetRow').value || '',
    tab: RESERVATION_TAB,
    fullName: document.getElementById('resFullname').value.trim(),
    age: document.getElementById('resAge').value.trim(),
    gender: document.getElementById('resGender').value,
    company: document.getElementById('resCompany').value.trim(),
    position: document.getElementById('resPosition').value.trim(),
    validIdPresented: document.getElementById('resIdPresented').value.trim(),
    idFileUrl: document.getElementById('resIdFileUrl').value.trim(),
    docUrl: document.getElementById('resDocUrl').value.trim(),
    pdfUrl: document.getElementById('resPdfUrl').value.trim(),
    contactNumber: document.getElementById('resContactNumber').value.trim(),
    email: document.getElementById('resEmail').value.trim(),
    messengerAccount: document.getElementById('resMessenger').value.trim(),
    vehiclePlateNumber: document.getElementById('resVehiclePlate').value.trim(),
    declaredOccupants: document.getElementById('resOccupants').value.trim(),
    daysBeforeMoveIn: document.getElementById('resDaysBeforeMoveIn').value.trim(),
    targetMoveInDate: document.getElementById('resTargetMoveIn').value,
    unitNumberType: document.getElementById('resUnitNumberType').value.trim(),
    property: prop,
    propertyAddress: resolvePropertyAddress(prop),
    monthlyRentalRate: Number(document.getElementById('resMonthlyRate').value) || 0,
    reservationFee: Number(document.getElementById('resReservationFee').value) || 0,
    reservationNonRefundableOn: document.getElementById('resReservationNonRefundableOn').value,
    adminFee: Number(document.getElementById('resAdminFee').value) || 0,
    subjectToOccupancy: document.getElementById('resSubjectToOccupancy').value,
    occupancySupportFee: Number(document.getElementById('resOccupancySupportFee').value) || 0,
    oneMonthAdvanceAmount: Number(document.getElementById('resOneMonthAdvanceAmount').value) || 0,
    advanceNonRefundableOn: document.getElementById('resAdvanceNonRefundableOn')?.value || '',
    firstSecDepositAmount: Number(document.getElementById('resFirstSecDepositAmount').value) || 0,
    firstSecNonRefundableOn: document.getElementById('resFirstSecNonRefundableOn')?.value || '',
    secondSecDepositAmount: Number(document.getElementById('resSecondSecDepositAmount').value) || 0,
    secondDepositNonRefundableOn: document.getElementById('resSecondDepositNonRefundableOn')?.value || '',
    addons,
    addonsItemsSummary: addonsSummary,
    addonsTotalAmount: Number(document.getElementById('resAddonsTotalAmount').value) || 0,
    totalAmount: Number(document.getElementById('resTotalAmount').value) || 0,
    totalAmountPaid: Number(document.getElementById('resTotalAmountPaid').value) || 0,
    remainingBalanceMoveIn: Number(document.getElementById('resRemainingBalanceMoveIn').value) || 0,
    remainingBalancePaymentDate: document.getElementById('resRemainingBalancePaymentDate').value,
    oneMonthAdvancePaymentDate: document.getElementById('resOneMonthAdvancePaymentDate').value,
    firstSecDepositPaymentDate: document.getElementById('resFirstSecDepositPaymentDate').value,
    secondSecDepositPaymentDate: document.getElementById('resSecondSecDepositPaymentDate').value,
    authorizedRepresentative: document.getElementById('resAuthorizedRepresentative').value.trim(),
    status: document.getElementById('resStatus').value || 'Reserved',
    dateSent: dateSentVal,
    'Date Sent': dateSentVal,
    tenantSignature: existingSig,
    'TENANT SIGNATURE': existingSig
  }, prop);
}

window.convertReservationToContract = function(idx) {
  const res = recordsByTab[RESERVATION_TAB]?.[idx];
  if (!res) return;

  const normalizedProp = normalizePropertyName(res.property);
  const targetProp = PROPERTY_TABS.includes(normalizedProp) ? normalizedProp : 'ECO 888';
  activeTab = targetProp;
  renderTabsBar();
  openNewContractModal();

  document.getElementById('property').value = targetProp;
  document.getElementById('unitNo').value = res.unitNumberType || '';
  document.getElementById('fullName').value = res.fullName || '';
  document.getElementById('age').value = res.age || '';
  document.getElementById('email').value = res.email || '';
  document.getElementById('contactNumber').value = res.contactNumber || '';
  document.getElementById('mobileNumber').value = res.contactNumber || '';
  document.getElementById('fbMessenger').value = res.messengerAccount || '';
  document.getElementById('company').value = res.company || '';
  document.getElementById('position').value = res.position || '';
  document.getElementById('idType').value = res.validIdPresented || 'National ID (PhilSys)';
  document.getElementById('numPersons').value = res.declaredOccupants || '1';
  document.getElementById('rentalStart').value = res.targetMoveInDate || '';
  document.getElementById('rate').value = res.monthlyRentalRate || 0;
  document.getElementById('securityDeposit').value =
    (Number(res.firstSecDepositAmount) || 0) + (Number(res.secondSecDepositAmount) || 0);
  document.getElementById('subjectToOccupancy').value = res.subjectToOccupancy || 'NO';
  document.getElementById('occupancyFee').value = res.occupancySupportFee || 0;
  document.getElementById('propertyRep').value = res.authorizedRepresentative || '';
};

window.generateReservationDoc = async function(idx) {
  if (!acquireLock(`RES-${idx}`)) return;
  const row = recordsByTab[RESERVATION_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }

  const enrichedRow = enrichRecordForTemplate(row, row.property);
  Object.assign(row, enrichedRow);

  const autoInsertSignature = document.getElementById('autoInsertSignatureToggle')?.checked ?? true;
  setLoading(true, `Generating Reservation Contract for ${row.fullName}...`);
  try {
    const res = await callBackend({
      action: 'generateReservationContract',
      rootFolderId: ROOT_FOLDER_ID,
      templateId: RESERVATION_TEMPLATE_ID,
      folderId: RESERVATION_OUTPUT_FOLDER_ID,
      autoInsertSignature,
      record: enrichedRow
    });

    row.controlNumber = res.controlNumber || row.controlNumber;
    row.id = row.controlNumber || row.id;
    row.docUrl = res.docUrl || row.docUrl;
    row.pdfUrl = res.pdfUrl || row.pdfUrl;
    if (res.folderUrl) row.folderUrl = res.folderUrl;
    if (res.idUrl) row.idFileUrl = res.idUrl;
    if (res.sheetRow) row.sheetRow = res.sheetRow;
    const returnedSig = res.tenantSignature ?? res['TENANT SIGNATURE'];
    if (returnedSig !== undefined) applySignatureFieldsToRecord(row, returnedSig);
    row.status = row.status === 'Reserved' ? 'Confirmed' : (row.status || 'Confirmed');

    saveStorage();
    renderTabsBar();
    renderTable();
    setSyncBadge('Reservation Doc Generated', 'ok');
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Reservation Contract Generated',
      message: `Reservation Contract generated for ${row.fullName}.`,
      controlNumber: row.controlNumber,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Reservation Generation Failed',
      message: 'Reservation Contract generation failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.insertReservationRepSignature = async function(idx) {
  if (!acquireLock(`RES-SIGN-${idx}`)) return;
  const row = recordsByTab[RESERVATION_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.docUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Generate the Reservation Contract first before inserting a signature.'
    });
    return;
  }
  const repName = row.authorizedRepresentative || prompt('Enter Authorized Representative (e.g. Property Representative Gray or Marla):', '');
  if (!repName || !repName.trim()) {
    releaseLock();
    return;
  }
  row.authorizedRepresentative = repName.trim();

  setLoading(true, `Inserting ${row.authorizedRepresentative}'s signature...`);
  try {
    const res = await callBackend({
      action: 'insertRepSignature',
      tab: RESERVATION_TAB,
      record: enrichRecordForTemplate(Object.assign({}, row, { tab: RESERVATION_TAB }), row.property)
    });
    if (res.pdfUrl) row.pdfUrl = res.pdfUrl;
    saveStorage();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Signature Inserted',
      message: `Signature of ${row.authorizedRepresentative} inserted into ${row.fullName}'s Reservation Contract!`,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Signature Failed',
      message: 'Signature insertion failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.emailReservationContract = async function(idx) {
  if (!acquireLock(`RES-EMAIL-${idx}`)) return;
  const row = recordsByTab[RESERVATION_TAB]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.email) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Missing Email Address',
      message: 'Client email address is missing for this reservation.'
    });
    return;
  }
  if (!row.docUrl && !row.pdfUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Generate the Reservation Contract first before emailing.'
    });
    return;
  }

  setLoading(true, `Sending Reservation Contract PDF to ${row.email}...`);
  try {
    const res = await callBackend({
      action: 'emailSignedContract',
      tab: RESERVATION_TAB,
      record: enrichRecordForTemplate(Object.assign({}, row, { tab: RESERVATION_TAB }), row.property)
    });
    const sentDate = res.dateSent || todayIso();
    row.status = 'Sent';
    row.dateSent = sentDate;
    row['Date Sent'] = sentDate;
    saveStorage();
    renderTabsBar();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Reservation Emailed',
      message: `Reservation Contract emailed to ${row.email} and marked as Sent.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Email Failed',
      message: 'Email failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

// ============================================================
// CONTRACT FORM HELPERS
// ============================================================
function openNewContractModal() {
  document.getElementById('modalTitle').textContent = 'New Contract Entry';
  document.getElementById('contractForm').reset();
  document.getElementById('editingRowIndex').value = '';
  document.getElementById('sheetRow').value = '';
  document.getElementById('controlNumber').value = '';
  document.getElementById('pdfUrl').value = '';
  document.getElementById('docUrl').value = '';
  document.getElementById('folderUrl').value = '';
  document.getElementById('property').value = PROPERTY_TABS.includes(activeTab) ? activeTab : 'ECO 888';
  const tenantStatusEl = document.getElementById('tenantStatus');
  if (tenantStatusEl) tenantStatusEl.value = 'New';
  document.getElementById('date').value = todayIso();
  document.getElementById('timeIn').value = nowTimeHm();
  document.getElementById('nationality').value = 'Filipino';
  document.getElementById('workStatus').value = 'Employed';
  document.getElementById('numPersons').value = '1';
  document.getElementById('status').value = 'Pending';
  document.getElementById('reservationFetchBanner').classList.add('hidden');

  CHECKLIST_ITEMS.forEach(item => {
    const sel = document.getElementById(`chk_${item.key}`);
    const com = document.getElementById(`chk_${item.key}Com`);
    if (sel) sel.value = 'Good';
    if (com) com.value = '';
  });

  const modal = document.getElementById('contractModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
}

window.openEditContractModal = function(idx) {
  const rec = recordsByTab[activeTab]?.[idx];
  if (!rec) return;

  document.getElementById('modalTitle').textContent = `Edit Contract — ${rec.fullName}`;
  document.getElementById('editingRowIndex').value = String(idx);
  document.getElementById('sheetRow').value = rec.sheetRow || '';
  document.getElementById('controlNumber').value = rec.controlNumber || '';
  document.getElementById('pdfUrl').value = rec.pdfUrl || '';
  document.getElementById('docUrl').value = rec.docUrl || '';
  document.getElementById('folderUrl').value = rec.folderUrl || '';

  const fields = [
    'property', 'unitNo', 'tenantStatus', 'stayType', 'terms', 'rentalStart', 'rentalEnd',
    'date', 'timeIn', 'rate', 'securityDeposit', 'subjectToOccupancy', 'occupancyFee',
    'fullName', 'firstName', 'lastName', 'middleName', 'email', 'contactNumber',
    'mobileNumber', 'fbMessenger', 'age', 'gender', 'civilStatus', 'nationality',
    'religion', 'permanentAddress', 'recentAddress', 'marketingSource', 'company',
    'workStatus', 'position', 'companyTel', 'companyAddress', 'companyEmail',
    'companyMessenger', 'ec1Name', 'ec1Phone', 'ec1Email', 'ec1Messenger',
    'ec2Name', 'ec2Phone', 'ec2Email', 'ec2Messenger', 'numPersons',
    'waterReading', 'electricReading', 'idType', 'availmentFrom', 'availmentTo',
    'dateSigned', 'propertyRep', 'items', 'status', 'dateSent'
  ];

  fields.forEach(id => {
    const el = document.getElementById(id);
    if (el && rec[id] !== undefined) {
      el.value = id === 'property' ? (normalizePropertyName(rec[id]) || activeTab) : rec[id];
    }
  });

  const chk = rec.checklist || {};
  CHECKLIST_ITEMS.forEach(item => {
    const sel = document.getElementById(`chk_${item.key}`);
    const com = document.getElementById(`chk_${item.key}Com`);
    if (sel) sel.value = chk[item.key] || 'Good';
    if (com) com.value = chk[item.key + 'Com'] || '';
  });

  const banner = document.getElementById('reservationFetchBanner');
  if (reservationCacheByRecord[rec.id]) {
    const info = reservationCacheByRecord[rec.id];
    document.getElementById('reservationFetchText').textContent =
      `Reservation (${info.matchType}): Fee ₱${Number(info.reservationFee || 0).toLocaleString()} | Move-In: ${info.targetMoveInDate || 'N/A'} | Days Left: ${info.daysBeforeMoveIn ?? 'N/A'}`;
    banner.classList.remove('hidden');
  } else {
    banner.classList.add('hidden');
  }

  const modal = document.getElementById('contractModal');
  modal.classList.remove('hidden');
  modal.classList.add('flex');
};

function closeContractModal() {
  const modal = document.getElementById('contractModal');
  modal.classList.add('hidden');
  modal.classList.remove('flex');
}

function collectFormRecord() {
  const checklist = {};
  CHECKLIST_ITEMS.forEach(item => {
    checklist[item.key] = document.getElementById(`chk_${item.key}`)?.value || 'Good';
    checklist[item.key + 'Com'] = document.getElementById(`chk_${item.key}Com`)?.value || '';
  });

  const editIdxStr = document.getElementById('editingRowIndex').value;
  const existingRec = (editIdxStr !== '' && recordsByTab[activeTab]?.[Number(editIdxStr)]) || {};
  const fullName = document.getElementById('fullName').value.trim();
  const prop = normalizePropertyName(document.getElementById('property').value);
  const existingCtrl = document.getElementById('controlNumber').value.trim();
  const existingSig = getTenantSignatureValue(existingRec);

  return enrichRecordForTemplate({
    ...existingRec,
    id: existingCtrl || ('CTRL-' + Date.now()),
    sheetRow: document.getElementById('sheetRow').value || '',
    controlNumber: existingCtrl,
    tab: prop,
    property: prop,
    propertyAddress: resolvePropertyAddress(prop),
    unitNo: document.getElementById('unitNo').value.trim(),
    tenantStatus: document.getElementById('tenantStatus')?.value || 'New',
    stayType: document.getElementById('stayType').value,
    terms: document.getElementById('terms').value.trim(),
    rentalStart: document.getElementById('rentalStart').value,
    rentalEnd: document.getElementById('rentalEnd').value,
    date: document.getElementById('date').value,
    timeIn: document.getElementById('timeIn').value,
    rate: Number(document.getElementById('rate').value) || 0,
    securityDeposit: Number(document.getElementById('securityDeposit').value) || 0,
    subjectToOccupancy: document.getElementById('subjectToOccupancy').value,
    occupancyFee: Number(document.getElementById('occupancyFee').value) || 0,
    fullName,
    firstName: document.getElementById('firstName').value.trim(),
    lastName: document.getElementById('lastName').value.trim(),
    middleName: document.getElementById('middleName').value.trim(),
    email: document.getElementById('email').value.trim(),
    contactNumber: document.getElementById('contactNumber').value.trim(),
    mobileNumber: document.getElementById('mobileNumber').value.trim(),
    fbMessenger: document.getElementById('fbMessenger').value.trim(),
    age: document.getElementById('age').value.trim(),
    gender: document.getElementById('gender').value,
    civilStatus: document.getElementById('civilStatus').value,
    nationality: document.getElementById('nationality').value.trim(),
    religion: document.getElementById('religion').value.trim(),
    permanentAddress: document.getElementById('permanentAddress').value.trim(),
    recentAddress: document.getElementById('recentAddress').value.trim(),
    marketingSource: document.getElementById('marketingSource').value.trim(),
    company: document.getElementById('company').value.trim(),
    workStatus: document.getElementById('workStatus').value.trim(),
    position: document.getElementById('position').value.trim(),
    companyTel: document.getElementById('companyTel').value.trim(),
    companyAddress: document.getElementById('companyAddress').value.trim(),
    companyEmail: document.getElementById('companyEmail').value.trim(),
    companyMessenger: document.getElementById('companyMessenger').value.trim(),
    ec1Name: document.getElementById('ec1Name').value.trim(),
    ec1Phone: document.getElementById('ec1Phone').value.trim(),
    ec1Email: document.getElementById('ec1Email').value.trim(),
    ec1Messenger: document.getElementById('ec1Messenger').value.trim(),
    ec2Name: document.getElementById('ec2Name').value.trim(),
    ec2Phone: document.getElementById('ec2Phone').value.trim(),
    ec2Email: document.getElementById('ec2Email').value.trim(),
    ec2Messenger: document.getElementById('ec2Messenger').value.trim(),
    numPersons: document.getElementById('numPersons').value.trim(),
    waterReading: document.getElementById('waterReading').value.trim(),
    electricReading: document.getElementById('electricReading').value.trim(),
    idType: document.getElementById('idType').value.trim(),
    availmentFrom: document.getElementById('availmentFrom').value,
    availmentTo: document.getElementById('availmentTo').value,
    dateSigned: document.getElementById('dateSigned').value,
    propertyRep: document.getElementById('propertyRep').value.trim(),
    items: document.getElementById('items').value.trim(),
    status: document.getElementById('status').value || 'Pending',
    dateSent: document.getElementById('dateSent').value || '',
    pdfUrl: document.getElementById('pdfUrl').value || '',
    docUrl: document.getElementById('docUrl').value || '',
    folderUrl: document.getElementById('folderUrl').value || '',
    tenantSignature: existingSig,
    'TENANT SIGNATURE': existingSig,
    checklist
  }, prop);
}

function readFileAttachment(fileInputId) {
  return new Promise((resolve) => {
    const input = document.getElementById(fileInputId);
    const file = input?.files?.[0];
    if (!file) return resolve(null);
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = String(reader.result || '').split(',')[1] || '';
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64
      });
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(file);
  });
}

async function saveRecordToTab(targetTab, record, editIdxStr = '') {
  if (!Array.isArray(recordsByTab[targetTab])) {
    recordsByTab[targetTab] = [];
  }

  const isSpecialTab = targetTab === RESERVATION_TAB || targetTab === RENEWAL_TAB;
  const enriched = enrichRecordForTemplate(record, isSpecialTab ? record.property : targetTab);

  let savedIndex;
  if (editIdxStr !== '' && Number(editIdxStr) >= 0 && Number(editIdxStr) < recordsByTab[targetTab].length) {
    savedIndex = Number(editIdxStr);
    recordsByTab[targetTab][savedIndex] = enriched;
  } else {
    recordsByTab[targetTab].push(enriched);
    savedIndex = recordsByTab[targetTab].length - 1;
  }

  activeTab = targetTab;
  saveStorage();
  renderTabsBar();
  renderTable();

  try {
    const payload = {
      action: 'saveContract',
      tab: targetTab,
      record: Object.assign({}, enriched, {
        property: isSpecialTab ? enriched.property : targetTab
      })
    };
    const res = await callBackend(payload);
    const savedRec = recordsByTab[targetTab][savedIndex];
    if (res.sheetRow) savedRec.sheetRow = res.sheetRow;
    if (res.pdfUrl) savedRec.pdfUrl = res.pdfUrl;
    if (res.docUrl) savedRec.docUrl = res.docUrl;
    if (res.folderUrl) savedRec.folderUrl = res.folderUrl;
    const returnedSig = res.tenantSignature ?? res['TENANT SIGNATURE'];
    if (returnedSig !== undefined) applySignatureFieldsToRecord(savedRec, returnedSig);
    saveStorage();
    renderTable();
    setSyncBadge('Saved to Sheet', 'ok');
  } catch (err) {
    console.warn('Sheet save error:', err);
    setSyncBadge('Saved Locally Only', 'warn');
  }

  return savedIndex;
}

async function generateContractForIndex(idx, idAttachment = null) {
  const tab = activeTab;
  if (tab === RESERVATION_TAB) {
    await generateReservationDoc(idx);
    return;
  }
  if (tab === RENEWAL_TAB) {
    await generateRenewalDoc(idx);
    return;
  }

  if (!acquireLock(`CONTRACT-${tab}-${idx}`)) return;
  const row = recordsByTab[tab]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }

  const enrichedRow = enrichRecordForTemplate(row, tab);
  Object.assign(row, enrichedRow);

  const autoInsertSignature = document.getElementById('autoInsertSignatureToggle')?.checked ?? true;
  const cachedRes = reservationCacheByRecord[row.id] || null;

  setLoading(true, `Generating contract for ${row.fullName}...`);
  try {
    const res = await callBackend({
      action: 'generateSingleContract',
      rootFolderId: ROOT_FOLDER_ID,
      autoInsertSignature,
      reservationInfo: cachedRes,
      idAttachment,
      ...enrichedRow,
      property: enrichedRow.property || tab,
      tab
    });

    row.controlNumber = res.controlNumber || row.controlNumber;
    row.id = row.controlNumber || row.id;
    row.status = 'Generated';
    row.docUrl = res.docUrl || row.docUrl;
    row.pdfUrl = res.pdfUrl || row.pdfUrl;
    row.folderUrl = res.folderUrl || row.folderUrl;
    if (res.sheetRow) row.sheetRow = res.sheetRow;
    const returnedSig = res.tenantSignature ?? res['TENANT SIGNATURE'];
    if (returnedSig !== undefined) applySignatureFieldsToRecord(row, returnedSig);

    saveStorage();
    renderTabsBar();
    renderTable();
    setSyncBadge('Contract Generated', 'ok');
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Contract Generated',
      message: `Contract generated for ${row.fullName}.`,
      controlNumber: row.controlNumber,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Generation Failed',
      message: 'Contract generation failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
}

window.generateRowContract = async function(idx) {
  await generateContractForIndex(idx, null);
};

window.insertRowRepSignature = async function(idx) {
  if (!acquireLock(`SIGN-${activeTab}-${idx}`)) return;
  const row = recordsByTab[activeTab]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.docUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Please generate the contract document first before inserting a signature.'
    });
    return;
  }
  const repName = row.propertyRep || prompt('Enter Property Representative name (e.g. Property Representative Gray or Marla):', '');
  if (!repName || !repName.trim()) {
    releaseLock();
    return;
  }
  row.propertyRep = repName.trim();

  setLoading(true, `Inserting ${row.propertyRep}'s signature...`);
  try {
    const res = await callBackend({
      action: 'insertRepSignature',
      record: enrichRecordForTemplate(row, activeTab)
    });
    if (res.pdfUrl) row.pdfUrl = res.pdfUrl;
    saveStorage();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Signature Inserted',
      message: `Signature of ${row.propertyRep} inserted into ${row.fullName}'s contract!`,
      docUrl: row.docUrl,
      pdfUrl: row.pdfUrl
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Signature Failed',
      message: 'Signature insertion failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.emailRowContract = async function(idx) {
  if (!acquireLock(`EMAIL-${activeTab}-${idx}`)) return;
  const row = recordsByTab[activeTab]?.[idx];
  if (!row) {
    releaseLock();
    return;
  }
  if (!row.email) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Missing Email Address',
      message: 'Tenant email address is missing for this row.'
    });
    return;
  }
  if (!row.pdfUrl && !row.docUrl) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Document Required',
      message: 'Please generate the contract PDF first before emailing.'
    });
    return;
  }

  setLoading(true, `Emailing contract PDF to ${row.email}...`);
  try {
    const res = await callBackend({
      action: 'emailSignedContract',
      record: enrichRecordForTemplate(row, activeTab)
    });
    row.status = 'Sent';
    row.dateSent = res.dateSent || todayIso();
    saveStorage();
    renderTabsBar();
    renderTable();
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Contract Emailed',
      message: `Contract emailed to ${row.email} and marked as Sent.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Email Failed',
      message: 'Email failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
};

window.deleteRowRecord = async function(idx) {
  if (isBusy) return;
  const tab = activeTab;
  const row = recordsByTab[tab]?.[idx];
  if (!row) return;

  const confirmed = await showConfirmModal(
    'Delete Record',
    `Remove "${row.fullName}" from ${tab}?`,
    'Delete'
  );
  if (!confirmed) return;

  recordsByTab[tab].splice(idx, 1);
  saveStorage();
  renderTabsBar();
  renderTable();

  if (row.sheetRow) {
    try {
      await callBackend({ action: 'deleteContract', tab, property: tab, sheetRow: row.sheetRow });
    } catch (err) {
      console.warn('Sheet delete warning:', err);
    }
  }
};

async function fetchReservationForCurrentForm() {
  if (!acquireLock('FETCH-RES')) return;
  const fullName = document.getElementById('fullName').value.trim();
  const unitNo = document.getElementById('unitNo').value.trim();
  const property = document.getElementById('property')?.value.trim();
  if (!fullName || !unitNo) {
    releaseLock();
    await notifyUser({
      type: 'warning',
      title: 'Missing Information',
      message: 'Enter both Full Name and Unit No. first to fetch reservation details.'
    });
    return;
  }

  setLoading(true, `Looking up reservation for ${fullName} (Unit ${unitNo})...`);
  try {
    const data = await callBackend({ action: 'fetchReservationData', fullName, unitNo });
    const info = data.reservation;
    if (!info || !info.matched) {
      releaseLock();
      const prevMatch = findPreviousTenantContract(fullName, property, unitNo);
      if (prevMatch) {
        applyPreviousContractToForm(prevMatch, { overwriteExisting: true });
        return;
      }
      await notifyUser({
        type: 'info',
        title: 'No Reservation Match',
        message: info?.message || 'No matching reservation or previous contract record found.'
      });
      return;
    }

    const recId = document.getElementById('controlNumber').value.trim() || ('TEMP-' + fullName + '-' + unitNo);
    reservationCacheByRecord[recId] = info;

    if (info.targetMoveInDate && !document.getElementById('rentalStart').value) {
      document.getElementById('rentalStart').value = info.targetMoveInDate;
    }

    const banner = document.getElementById('reservationFetchBanner');
    document.getElementById('reservationFetchText').textContent =
      `Matched (${info.matchType}): Fee ₱${Number(info.reservationFee || 0).toLocaleString()} | Res. Non-Refundable: ${info.reservNonRefundableOn || 'N/A'} | Move-In: ${info.targetMoveInDate || 'N/A'} | Days Before Move-In: ${info.daysBeforeMoveIn ?? 'N/A'}`;
    banner.classList.remove('hidden');
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Lookup Failed',
      message: 'Reservation fetch error: ' + err.message
    });
  } finally {
    releaseLock();
  }
}

async function generatePendingAuditReport() {
  if (!acquireLock('AUDIT-REPORT')) return;
  const propTarget = activeTab === RESERVATION_TAB ? 'ECO 888' : activeTab;
  setLoading(true, `Generating Audit Report PDF for ${propTarget}...`);
  try {
    const res = await callBackend({
      action: 'generatePendingAuditReport',
      property: propTarget,
      rootFolderId: ROOT_FOLDER_ID
    });
    if (res.reportUrl) {
      window.open(res.reportUrl, '_blank', 'noopener');
    }
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Audit Report Generated',
      message: `Audit Report PDF saved in "${res.folderName}" (${res.pendingCount} pending record(s)).`,
      pdfUrl: res.reportUrl || ''
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Audit Report Failed',
      message: 'Audit report generation failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
}

function exportCurrentTabCsv() {
  const rows = recordsByTab[activeTab] || [];
  if (!rows.length) {
    notifyUser({
      type: 'warning',
      title: 'Nothing to Export',
      message: `No records in ${activeTab} to export.`
    });
    return;
  }
  const excludedKeys = new Set(['checklist', 'addons', 'Date Sent', 'tenantSignatureDataUrl', 'tenantTypedSignature', 'tenantSigned']);
  const headers = Object.keys(rows[0]).filter(k => !excludedKeys.has(k));
  const csvLines = [
    headers.join(','),
    ...rows.map(r => headers.map(h => `"${String(r[h] ?? '').replace(/"/g, '""')}"`).join(','))
  ];
  const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `${activeTab.replace(/\s+/g, '_')}_Records.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

async function pushCurrentTabToSheet() {
  if (!acquireLock(`PUSH-${activeTab}`)) return;
  const rows = recordsByTab[activeTab] || [];
  setLoading(true, `Pushing ${rows.length} record(s) from ${activeTab} to Master Sheet...`);
  try {
    await callBackend({
      action: 'exportSpreadsheetToDrive',
      contractsByProperty: { [activeTab]: rows }
    });
    await syncAllFromSheet(true);
    releaseLock();
    await notifyUser({
      type: 'success',
      title: 'Sheet Updated',
      message: `Pushed ${activeTab} records to Google Sheet.`
    });
  } catch (err) {
    releaseLock();
    await notifyUser({
      type: 'error',
      title: 'Push Failed',
      message: 'Push to sheet failed: ' + err.message
    });
  } finally {
    releaseLock();
  }
}

async function clearCurrentPropertyTab() {
  if (isBusy) return;
  const confirmed = await showConfirmModal(
    'Clear Tab',
    `Delete all rows in "${activeTab}" locally and in the Master Sheet?`,
    'Clear Tab'
  );
  if (!confirmed) return;

  recordsByTab[activeTab] = [];
  saveStorage();
  renderTabsBar();
  renderTable();

  try {
    await callBackend({ action: 'clearPropertyTab', tab: activeTab, property: activeTab });
  } catch (err) {
    console.warn('Clear tab warning:', err);
  }
}

function bindEvents() {
  if (eventsBound) return;
  eventsBound = true;

  const signedFileInput = ensureSignedContractFileInput();
  signedFileInput.addEventListener('change', async (e) => {
    const file = e.target?.files?.[0];
    if (file) {
      await processSelectedSignedContractFile(file);
    }
    e.target.value = '';
  });

  document.getElementById('uploadSignedContractRibbonBtn')?.addEventListener('click', () => {
    const rows = recordsByTab[activeTab] || [];
    window.promptUploadSignedContract(activeTab, rows.length - 1);
  });

  document.getElementById('ribbonTabHome').addEventListener('click', () => {
    document.getElementById('ribbonTabHome').classList.add('ribbon-btn-active');
    document.getElementById('ribbonTabData').classList.remove('ribbon-btn-active');
    document.getElementById('ribbon-home').classList.remove('hidden');
    document.getElementById('ribbon-home').classList.add('flex');
    document.getElementById('ribbon-data').classList.add('hidden');
    document.getElementById('ribbon-data').classList.remove('flex');
  });

  document.getElementById('ribbonTabData').addEventListener('click', () => {
    document.getElementById('ribbonTabData').classList.add('ribbon-btn-active');
    document.getElementById('ribbonTabHome').classList.remove('ribbon-btn-active');
    document.getElementById('ribbon-data').classList.remove('hidden');
    document.getElementById('ribbon-data').classList.add('flex');
    document.getElementById('ribbon-home').classList.add('hidden');
    document.getElementById('ribbon-home').classList.remove('flex');
  });

  document.getElementById('refreshFromSheetBtn').addEventListener('click', () => syncAllFromSheet(false));
  document.getElementById('openReservationFormBtn').addEventListener('click', () => openReservationModal(activeTab));
  document.getElementById('openNewContractBtn').addEventListener('click', openNewContractModal);
  document.getElementById('openRenewalFormBtn')?.addEventListener('click', () => openRenewalModal());
  document.getElementById('closeModalBtn').addEventListener('click', closeContractModal);
  document.getElementById('cancelModalBtn').addEventListener('click', closeContractModal);
  document.getElementById('closeResModalBtn').addEventListener('click', closeReservationModal);
  document.getElementById('cancelResModalBtn').addEventListener('click', closeReservationModal);
  document.getElementById('closeRenModalBtn')?.addEventListener('click', closeRenewalModal);
  document.getElementById('cancelRenModalBtn')?.addEventListener('click', closeRenewalModal);

  document.getElementById('renProperty')?.addEventListener('change', syncRenewalPropertyAddress);
  document.getElementById('renPropertyAddress')?.addEventListener('change', syncRenewalPropertyFromAddress);

  document.getElementById('renFetchPrevContractBtn')?.addEventListener('click', () => {
    fetchPreviousContractForRenewalForm(false);
  });

  const tryAutoFetchPreviousRenewalContract = () => {
    if (document.getElementById('renEditingRowIndex')?.value !== '') return;
    const fullName = document.getElementById('renFullname')?.value.trim();
    const property = document.getElementById('renProperty')?.value.trim();
    const unitNo = document.getElementById('renUnitNo')?.value.trim();
    if (!fullName || (!property && !unitNo)) return;
    const match = findPreviousTenantContract(fullName, property, unitNo);
    if (match) {
      applyPreviousContractToRenewalForm(match, { overwriteExisting: false });
    }
  };

  document.getElementById('renFullname')?.addEventListener('blur', tryAutoFetchPreviousRenewalContract);
  document.getElementById('renUnitNo')?.addEventListener('blur', tryAutoFetchPreviousRenewalContract);
  document.getElementById('renProperty')?.addEventListener('change', tryAutoFetchPreviousRenewalContract);

  document.getElementById('renewalForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!acquireLock('SAVE-REN')) return;
    const record = collectRenewalFormRecord();
    const editIdxStr = document.getElementById('renEditingRowIndex').value;
    setLoading(true, 'Saving renewal record to RENEWAL tab...');
    try {
      await saveRecordToTab(RENEWAL_TAB, record, editIdxStr);
      closeRenewalModal();
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save Failed',
        message: 'Failed to save renewal record: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  document.getElementById('saveAndGenerateRenewalBtn')?.addEventListener('click', async () => {
    const form = document.getElementById('renewalForm');
    if (!form || !form.reportValidity()) return;
    if (!acquireLock('SAVE-GEN-REN')) return;

    const record = collectRenewalFormRecord();
    const editIdxStr = document.getElementById('renEditingRowIndex').value;
    setLoading(true, 'Saving renewal and generating Lease Renewal Letter...');
    try {
      const savedIdx = await saveRecordToTab(RENEWAL_TAB, record, editIdxStr);
      closeRenewalModal();
      releaseLock();
      await generateRenewalDoc(savedIdx);
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save & Generate Failed',
        message: 'Failed to save & generate renewal letter: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  document.getElementById('tenantStatus')?.addEventListener('change', async (e) => {
    const val = e.target.value;
    if (val === 'Renewal') {
      const prefill = {
        fullName: document.getElementById('fullName').value,
        email: document.getElementById('email').value,
        unitNo: document.getElementById('unitNo').value,
        property: document.getElementById('property').value,
        rate: parseFloat(document.getElementById('rate').value) || 0,
        subjectToOccupancy: document.getElementById('subjectToOccupancy').value,
        occupancyFee: parseFloat(document.getElementById('occupancyFee').value) || 0,
        rentalEnd: document.getElementById('rentalEnd').value,
        propertyRep: document.getElementById('propertyRep').value,
        dateSigned: document.getElementById('dateSigned').value
      };
      closeContractModal();
      e.target.value = 'New';
      openRenewalModal(prefill);
      return;
    }
    if (val && val !== 'New' && document.getElementById('editingRowIndex').value === '') {
      await fetchPreviousContractForForm(true);
    }
  });

  document.getElementById('fetchPrevContractBtn')?.addEventListener('click', () => {
    fetchPreviousContractForForm(false);
  });

  const tryAutoFetchPreviousContract = () => {
    if (document.getElementById('editingRowIndex')?.value !== '') return;
    const fullName = document.getElementById('fullName')?.value.trim();
    const property = document.getElementById('property')?.value.trim();
    const unitNo = document.getElementById('unitNo')?.value.trim();
    if (!fullName || (!property && !unitNo)) return;
    const match = findPreviousTenantContract(fullName, property, unitNo);
    if (match) {
      applyPreviousContractToForm(match, { overwriteExisting: false });
    }
  };

  document.getElementById('fullName')?.addEventListener('blur', tryAutoFetchPreviousContract);
  document.getElementById('unitNo')?.addEventListener('blur', tryAutoFetchPreviousContract);
  document.getElementById('property')?.addEventListener('change', tryAutoFetchPreviousContract);

  document.getElementById('resTargetMoveIn').addEventListener('change', updateDaysBeforeMoveIn);
  document.querySelectorAll('.res-calc-trigger').forEach(el => {
    el.addEventListener('input', recalcReservationTotals);
  });
  document.getElementById('resTotalAmountPaid').addEventListener('input', recalcReservationTotals);
  document.getElementById('addAddonRowBtn').addEventListener('click', () => addAddonRow('', 0));
  document.getElementById('resIdUploadBtn').addEventListener('click', () => document.getElementById('resIdUpload').click());
  document.getElementById('resIdUpload').addEventListener('change', (e) => {
    const f = e.target.files?.[0];
    document.getElementById('resIdFileName').textContent = f ? f.name : 'No file chosen';
  });

  document.getElementById('reservationForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!acquireLock('SAVE-RES')) return;
    const record = collectReservationRecord();
    const editIdxStr = document.getElementById('resEditingRowIndex').value;
    const idAttachment = await readFileAttachment('resIdUpload');

    setLoading(true, 'Saving reservation to RESERVATION tab...');
    try {
      if (idAttachment) {
        const up = await callBackend({
          action: 'uploadReservationId',
          fullName: record.fullName,
          property: record.property,
          unitNo: record.unitNumberType,
          idAttachment
        });
        if (up.idUrl) record.idFileUrl = up.idUrl;
      }
      await saveRecordToTab(RESERVATION_TAB, record, editIdxStr);
      closeReservationModal();
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save Failed',
        message: 'Failed to save reservation: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  document.getElementById('saveAndGenerateReservationBtn').addEventListener('click', async () => {
    const form = document.getElementById('reservationForm');
    if (!form.reportValidity()) return;
    if (!acquireLock('SAVE-GEN-RES')) return;

    const record = collectReservationRecord();
    const editIdxStr = document.getElementById('resEditingRowIndex').value;
    const idAttachment = await readFileAttachment('resIdUpload');

    setLoading(true, 'Saving reservation and generating contract...');
    try {
      if (idAttachment) {
        const up = await callBackend({
          action: 'uploadReservationId',
          fullName: record.fullName,
          property: record.property,
          unitNo: record.unitNumberType,
          idAttachment
        });
        if (up.idUrl) record.idFileUrl = up.idUrl;
      }
      const savedIdx = await saveRecordToTab(RESERVATION_TAB, record, editIdxStr);
      closeReservationModal();
      releaseLock();
      await generateReservationDoc(savedIdx);
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save & Generate Failed',
        message: 'Failed to save & generate reservation contract: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  document.getElementById('searchInput').addEventListener('input', renderTable);

  document.getElementById('quickGenerateSelectedBtn').addEventListener('click', async () => {
    if (isBusy) return;
    const rows = recordsByTab[activeTab] || [];
    if (!rows.length) {
      await notifyUser({
        type: 'warning',
        title: 'No Records Found',
        message: `No records in ${activeTab} to generate.`
      });
      return;
    }
    await generateContractForIndex(rows.length - 1, null);
  });

  document.getElementById('fetchReservationBtn').addEventListener('click', openNewContractModal);
  document.getElementById('formFetchReservationBtn').addEventListener('click', fetchReservationForCurrentForm);

  document.getElementById('auditReportBtn').addEventListener('click', generatePendingAuditReport);
  document.getElementById('exportCsvBtn').addEventListener('click', exportCurrentTabCsv);
  document.getElementById('syncAllToSheetBtn').addEventListener('click', pushCurrentTabToSheet);
  document.getElementById('clearPropertyTabBtn').addEventListener('click', clearCurrentPropertyTab);

  document.getElementById('confirmCancelBtn').addEventListener('click', () => closeConfirmModal(false));
  document.getElementById('confirmProceedBtn').addEventListener('click', () => closeConfirmModal(true));

  document.getElementById('contractForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!acquireLock('SAVE-CONTRACT')) return;
    const record = collectFormRecord();
    const editIdxStr = document.getElementById('editingRowIndex').value;
    setLoading(true, 'Saving contract to ledger...');
    try {
      await saveRecordToTab(record.property, record, editIdxStr);
      closeContractModal();
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save Failed',
        message: 'Failed to save contract: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });

  document.getElementById('saveAndGenerateBtn').addEventListener('click', async () => {
    const form = document.getElementById('contractForm');
    if (!form.reportValidity()) return;
    if (!acquireLock('SAVE-GEN-CONTRACT')) return;

    const record = collectFormRecord();
    const editIdxStr = document.getElementById('editingRowIndex').value;
    const idAttachment = await readFileAttachment('idFileInput');

    setLoading(true, 'Saving record and preparing contract...');
    try {
      const savedIdx = await saveRecordToTab(record.property, record, editIdxStr);
      closeContractModal();
      releaseLock();
      await generateContractForIndex(savedIdx, idAttachment);
    } catch (err) {
      releaseLock();
      await notifyUser({
        type: 'error',
        title: 'Save & Generate Failed',
        message: 'Failed to save & generate contract: ' + err.message
      });
    } finally {
      releaseLock();
    }
  });
}

document.addEventListener('DOMContentLoaded', () => {
  releaseLock();
  initDocViewerController();
  loadStorage();
  renderChecklistInputs();
  renderAddonRowsFromList([]);
  renderTabsBar();
  renderTable();
  bindEvents();
  syncAllFromSheet(true);
});