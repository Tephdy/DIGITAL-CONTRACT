const MASTER_SPREADSHEET_ID = '1CoctoMlh3_jjt0PWGN8FcX4z0fGCadgly2ZKmcZ22D0';
const EXTERNAL_RESERVATION_SS_ID = '1tzk28MFiq-zneqAcRAFNb20zXSMajnkp0HI43Bw3xmg';
const DEFAULT_ROOT_FOLDER_ID = '1_Iq4oECdy-HkAGLoImQG07sH2toj9GoI';
const SIGNATURE_FOLDER_ID = '1XY7Y_knHYT2KpOhBkYNLqW0jmJfPFS6y';
const SECRET_SALT = 'EVES_SECURE_PH_2026';
const TENANT_SIGNING_SESSIONS_SHEET = '_TENANT_SIGNING_SESSIONS';
const TENANT_SIGNING_TTL_MS = 60 * 60 * 1000;
const TENANT_SIGNING_RETENTION_MS = 3 * 60 * 60 * 1000;
const TENANT_SIGNING_HEADERS = [
  'SESSION ID',
  'TOKEN',
  'TAB',
  'RECORD JSON',
  'STATUS',
  'CREATED AT',
  'EXPIRES AT',
  'COMPLETED AT',
  'LAST ERROR',
  'SIGNED RECORD JSON'
];

const RESERVATION_TEMPLATE_ID = '1-n-nniopLAnO8bhaFTUb_-ys7vy9eKVwF7EdIwhQtbM';
const RENEWAL_TEMPLATE_ID = '1nECAeHP1nGgjbGGUSPkVyJdnN0Eoi8Mbz2pmyBDS51I';

const OFFICIAL_EMAIL_CC = [
  'eves.acctdepartment@gmail.com',
  'propertyrepresentativeavy@gmail.com',
  'propertyrepresentativemarla@gmail.com',
  'residencesbyeves@gmail.com',
  'eves.brendzzz@gmail.com'
].join(', ');

const PROPERTY_ADDRESSES = {
  'ECO 888': '69 Matahimik Street Riverside 2 Subdivision Brgy. Sto. Domingo Cainta, Rizal.',
  'GREEN': 'Malinis St. Brgy. Sto Domingo Cainta, 1900 Rizal',
  'HOMEY': 'Lot 1 Block. 3 Kanlaon St., DM 5, Cainta, Rizal',
  'ADI 168': 'Lt. 6 Blk. 15 Kayumangi St. Karangalan Village, San Isidro Cainta, Rizal',
  'KALAYAAN': 'Blk 70 Lot 3 Kalayaan St. Karangalan Village San Isidro Cainta, Rizal.',
  'PLEASANT': 'Mt. Pleasant St. Brgy. Sta. Elena Marikina City',
  'DREAM': '80 Monaco St. Cuidad Grande 2, Ortigas Extension Pasig City.',
  'PENTHAUZ': '80 Monaco St. Cuidad Grande 2, Ortigas Extension Pasig City.',
  'PENATHAUZ': '80 Monaco St. Cuidad Grande 2, Ortigas Extension Pasig City.',
  'BED AND BATH': '74 Monaco St, Ciudad Grande 2, Pasig City, 1611 Metro Manila'
};

const TENANT_STATUS_OPTIONS = ['New', 'Renewal'];

// Runtime execution caches (per-request memory)
const _RUNTIME_SS_CACHE = {};
const _RUNTIME_BLOB_CACHE = {};

function getCachedSpreadsheet(ssId) {
  if (!_RUNTIME_SS_CACHE[ssId]) {
    _RUNTIME_SS_CACHE[ssId] = SpreadsheetApp.openById(ssId);
  }
  return _RUNTIME_SS_CACHE[ssId];
}

function normalizePropertyKey(rawProp) {
  const cleaned = String(rawProp || '').trim().toUpperCase();
  if (!cleaned) return '';
  if (cleaned === 'RESERVATION' || cleaned === 'RENEWAL') return cleaned;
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

function resolvePropertyAddress(rawProp, explicitAddress) {
  if (explicitAddress && String(explicitAddress).trim() && String(explicitAddress).trim() !== 'N/A') {
    return String(explicitAddress).trim();
  }
  const canonical = normalizePropertyKey(rawProp);
  return PROPERTY_ADDRESSES[canonical] || PROPERTY_ADDRESSES[String(rawProp || '').trim().toUpperCase()] || '';
}

function toSafeNumber(val) {
  if (typeof val === 'number') return isFinite(val) ? val : 0;
  if (val === null || val === undefined) return 0;
  const cleaned = String(val).replace(/[^\d.-]/g, '').trim();
  if (!cleaned || cleaned === '-' || cleaned === '.') return 0;
  const parsed = parseFloat(cleaned);
  return isFinite(parsed) ? parsed : 0;
}

function firstPositiveNumber() {
  for (let i = 0; i < arguments.length; i++) {
    const num = toSafeNumber(arguments[i]);
    if (num > 0) return num;
  }
  return 0;
}

function normalizeTenantStatus(val) {
  const clean = String(val || '').trim().toLowerCase();
  if (clean === 'renewal' || clean === 'renew') return 'Renewal';
  return 'New';
}

function applyTenantStatusDropdownValidation(sheet, startRow, numRows) {
  if (!sheet || numRows < 1) return;
  const colIndex = SHEET_HEADERS.indexOf('TENANT STATUS') + 1;
  if (colIndex < 1) return;
  const rule = SpreadsheetApp.newDataValidation()
    .requireValueInList(TENANT_STATUS_OPTIONS, true)
    .setAllowInvalid(false)
    .build();
  sheet.getRange(startRow, colIndex, numRows, 1).setDataValidation(rule);
}

// Property + Term Template Routing Map
const CONTRACT_TEMPLATES = {
  'ECO 888': {
    longTerm: '1MTnDTKwzQNBreIC4Kjoaem4dHtDq1Fi47DBlpRaYAvI',
    trial: '1t3jue7g2WANfsrYeYLuEmB_t7jfADVl5LTB5EC1RnNs',
    monthly: '1WFU5LE-0Q1MlBW8wQ5MMfmSsRnyOQ2RT31f6E-mAD5E'
  },
  'ADI 168': {
    longTerm: '15SS_Cc8Eud2NRk7DZewWZNPUqpEMOFBn8I3H7X6N09Y',
    trial: '1Z69OiGt88CO_WKWgVJhiHzREAJ_reI3Rq45CjIqPQ0A',
    monthly: '1Z69OiGt88CO_WKWgVJhiHzREAJ_reI3Rq45CjIqPQ0A'
  },
  'BED AND BATH': {
    longTerm: '1QAvatZ3crHW0_NzWk-Yda_j_hO31o1dhMZaP9nd8gOo',
    trial: '1IvV5lw0Pm3FNJnSxzO7lbXqbMM8uWVtjh-Jcy7RrBjU',
    monthly: '1IvV5lw0Pm3FNJnSxzO7lbXqbMM8uWVtjh-Jcy7RrBjU'
  },
  'DREAM': {
    longTerm: '13YBNETj_QiUs9un8ZJ_8qIsM16DDm1Po-y08h4rUFnc',
    trial: '13YBNETj_QiUs9un8ZJ_8qIsM16DDm1Po-y08h4rUFnc',
    monthly: '13YBNETj_QiUs9un8ZJ_8qIsM16DDm1Po-y08h4rUFnc'
  },
  'PENTHAUZ': {
    longTerm: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8',
    trial: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8',
    monthly: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8'
  },
  'PENATHAUZ': {
    longTerm: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8',
    trial: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8',
    monthly: '1Z5nHqaK41IDDEu75zenaWY2RNAAIXXg0DyJJNQf-oI8'
  },
  'GREEN': {
    longTerm: '1-zqXtz3HmBJukYWTWZMkXMMYiM6HsIIHQSUKyo7Llf8',
    trial: '1-zqXtz3HmBJukYWTWZMkXMMYiM6HsIIHQSUKyo7Llf8',
    monthly: '1-zqXtz3HmBJukYWTWZMkXMMYiM6HsIIHQSUKyo7Llf8'
  },
  'HOMEY': {
    longTerm: '1hO_y1Rkw2XRz3TjkzzbytuQ5zFVT_C-WXkZQHc_9PKA',
    trial: '1hO_y1Rkw2XRz3TjkzzbytuQ5zFVT_C-WXkZQHc_9PKA',
    monthly: '1hO_y1Rkw2XRz3TjkzzbytuQ5zFVT_C-WXkZQHc_9PKA'
  },
  'KALAYAAN': {
    longTerm: '19gmiHQ-Ruc-4ltIUifcCUmoHOLI0ltIlTdaVnEAtPRU',
    trial: '1STnGyMTldOOQSH6zLrNpFNbsVZMgNLoPKlQtP2hMMfU',
    monthly: '1STnGyMTldOOQSH6zLrNpFNbsVZMgNLoPKlQtP2hMMfU'
  },
  'PLEASANT': {
    longTerm: '1njs335q2thMq7pQ0OaRj3TrRSPzvCeuG6XjbrBzjWas',
    trial: '1njs335q2thMq7pQ0OaRj3TrRSPzvCeuG6XjbrBzjWas',
    monthly: '1njs335q2thMq7pQ0OaRj3TrRSPzvCeuG6XjbrBzjWas'
  }
};

const ACTIVE_PROPERTY_TABS = [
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

const SHEET_HEADERS = [
  'CONTROL NUMBER',
  'TIME IN',
  'DATE',
  'FULLNAME',
  'UNIT NO.',
  'DAILY/WEEKLY/MONTHLY',
  'TERMS',
  'RATE',
  'SECURITY DEPOSIT',
  'SUBJECT TO OCCUPANCY SUPPORT?',
  'OCCUPANCY SUPPORT FEE',
  'RENTAL START',
  'RENTAL END',
  'CONTACT NUMBER',
  'MOBILE NUMBER',
  'EMAIL',
  'FB/MESSENGER',
  'PERMANENT ADDRESS',
  'RECENT ADDRESS',
  'LAST NAME',
  'FIRST NAME',
  'MIDDLE NAME',
  'AGE',
  'GENDER',
  'NATIONALITY',
  'RELIGION',
  'CIVIL STATUS',
  'COMPANY',
  'WORK STATUS',
  'POSITION',
  'COMPANY ADDRESS',
  'COMPANY TELEPHONE',
  'COMPANY EMAIL',
  'COMPANY MESSENGER',
  'HOW DID YOU FIND OUT?',
  'EC1 NAME',
  'EC1 PHONE',
  'EC1 EMAIL',
  'EC1 MESSENGER',
  'EC2 NAME',
  'EC2 PHONE',
  'EC2 EMAIL',
  'EC2 MESSENGER',
  'NUMBER OF PERSON',
  'WATER READING',
  'ELECTRIC READING',
  'AVAILMENT FROM',
  'AVAILMENT TO',
  'ITEM/S',
  'TYPE OF ID SUBMITTED',
  'DATE SIGNED',
  'PROPERTY REPRESENTATIVE',
  'STATUS',
  'DATE SENT',
  'PDF LINK',
  'GOOGLE DOC LINK',
  'TENANT FOLDER LINK',
  'TENANT STATUS',
  'TENANT SIGNATURE'
];

const RESERVATION_HEADERS = [
  'CONTROL NUMBER',
  'FULLNAME',
  'AGE',
  'GENDER',
  'COMPANY',
  'POSITION',
  'VALID GOVERNMENT ID PRESENTED',
  'ID FILE LINK',
  'CONTACT NUMBER',
  'EMAIL ADDRESS',
  'MESSENGER ACCOUNT',
  'VEHICLE PLATE NUMBER',
  'DECLARED NUMBER OF OCCUPANTS',
  'DAYS BEFORE MOVE IN',
  'TARGET MOVE-IN DATE',
  'UNIT NUMBER/TYPE',
  'PROPERTY',
  'MONTHLY RENTAL RATE',
  'RESERVATION FEE',
  'RESERVATION NON REFUNDABLE ON',
  'ADMIN FEE',
  'SUBJECT TO OCCUPANCY SUPPORT?',
  'OCCUPANCY SUPPORT FEE',
  '1 MONTH ADVANCE AMOUNT',
  'ADVANCE NON REFUNDABLE ON',
  '1ST SECURITY DEPOSIT AMOUNT',
  '1ST SECURITY NON REFUNDABLE ON',
  '2ND SECURITY DEPOSIT AMOUNT',
  '2ND DEPOSIT NON REFUNDABLE ON',
  'ADD-ONS ITEMS',
  'ADD-ONS TOTAL AMOUNT',
  'TOTAL AMOUNT',
  'TOTAL AMOUNT PAID',
  'BALANCE TO PAY ON MOVE-IN DATE',
  'REMAINING BALANCE PAYMENT DATE',
  '1 MONTH ADVANCE PAYMENT DATE',
  '1ST SECURITY DEPOSIT PAYMENT DATE',
  '2ND SECURITY DEPOSIT PAYMENT DATE',
  'AUTHORIZED REPRESENTATIVE',
  'STATUS',
  'DATE SENT',
  'DOC LINK',
  'PDF LINK',
  'TENANT SIGNATURE'
];

const RENEWAL_HEADERS = [
  'Timestamp',
  'FULLNAME',
  'Unit No.:',
  'Property:',
  'Property Address:',
  'Rental Amount:',
  'Lease Expiration:',
  'Renewal Options:',
  'Start of Extended Contract:',
  'End of Extended Contract:',
  'Representative:',
  'Date Signed:',
  'Email Address:',
  'SUBJECT TO OCCUPANCY SUPPORT?:',
  'OCCUPANCY SUPPORT FEE:',
  'REMARKS',
  'CONTROL NUMBER',
  'STATUS',
  'DATE SENT',
  'DOC LINK',
  'PDF LINK',
  'TENANT FOLDER LINK',
  'TENANT SIGNATURE'
];

function setupRenewalTab() {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const sheet = getOrCreateTabSheet(ss, 'RENEWAL');
  sheet.autoResizeColumns(1, RENEWAL_HEADERS.length);
  SpreadsheetApp.flush();
}

function parseIncomingPayload(e) {
  const params = (e && e.parameter) || {};
  let body = {};

  if (e && e.postData && e.postData.contents) {
    const raw = String(e.postData.contents).trim();
    if (raw) {
      try {
        body = JSON.parse(raw);
      } catch (jsonErr) {
        if (params.payload) {
          body = JSON.parse(params.payload);
        } else {
          throw new Error('Invalid JSON payload: ' + jsonErr.message);
        }
      }
    }
  } else if (params.payload) {
    body = JSON.parse(params.payload);
  }

  return Object.assign({}, params, body);
}

function dispatchAction(payload) {
  const action = String(payload.action || '').trim();
  switch (action) {
    case '':
    case 'getAllContracts':
      return { success: true, contractsByProperty: handleGetAllContracts() };
    case 'saveContract':
      return { success: true, ...handleSaveContract(payload) };
    case 'deleteContract':
      return { success: true, ...handleDeleteContract(payload) };
    case 'updateStatusAndDate':
      return { success: true, ...handleUpdateStatusAndDate(payload) };
    case 'clearPropertyTab':
      return { success: true, ...handleClearPropertyTab(payload) };
    case 'fetchReservationData':
      return { success: true, reservation: fetchReservationFromExternalSheet(payload.fullName, payload.unitNo) };
    case 'generateSingleContract':
      return { success: true, ...handleGenerateSingleContract(payload) };
    case 'generateReservationContract':
      return { success: true, ...handleGenerateReservationContract(payload) };
    case 'generateRenewalContract':
      return { success: true, ...handleGenerateRenewalContract(payload) };
    case 'transferRenewalToLease':
      return { success: true, ...handleTransferRenewalToLease(payload) };
    case 'insertRepSignature':
      return { success: true, ...handleInsertRepSignature(payload) };
    case 'insertTenantSignature':
      return { success: true, ...handleInsertTenantSignature(payload) };
    case 'createTenantSigningSession':
      return { success: true, ...createTenantSigningSession(payload) };
    case 'getTenantSigningSessionStatus':
      return { success: true, ...getTenantSigningSessionStatus(payload.sessionId) };
    case 'emailSignedContract':
      return { success: true, ...handleEmailSignedContract(payload) };
    case 'generatePendingAuditReport':
      return { success: true, ...handleGeneratePendingAuditReport(payload) };
    case 'exportSpreadsheetToDrive':
      return { success: true, ...handleExportSpreadsheetToDrive(payload) };
    case 'uploadReservationId':
      return { success: true, ...handleUploadReservationId(payload) };
    case 'uploadSignedContract':
      return { success: true, ...handleUploadSignedContract(payload) };
    default:
      return { success: false, error: 'Unsupported action: ' + action };
  }
}

function doGet(e) {
  try {
    const params = (e && e.parameter) || {};
    if (params.page === 'tenant-sign') {
      const template = HtmlService.createTemplateFromFile('TenantSign');
      const requestedToken = String(params.token || '');
      template.signingToken = /^[a-f0-9]{64}$/i.test(requestedToken) ? requestedToken : '';
      return template.evaluate()
        .setTitle('Review & Sign Your Contract');
    }
    if (params.hash) {
      return jsonResponse(masterSearch(params.hash));
    }
    if (params.action || params.payload) {
      const payload = parseIncomingPayload(e);
      return jsonResponse(dispatchAction(payload));
    }
    return jsonResponse({ success: true, contractsByProperty: handleGetAllContracts() });
  } catch (err) {
    return jsonResponse({ success: false, error: err.message });
  }
}

function doPost(e) {
  try {
    const payload = parseIncomingPayload(e);
    return jsonResponse(dispatchAction(payload));
  } catch (err) {
    return jsonResponse({ success: false, error: err.message });
  }
}

function jsonResponse(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

function getTenantSigningSessionsSheet_() {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  let sheet = ss.getSheetByName(TENANT_SIGNING_SESSIONS_SHEET);
  if (!sheet) {
    sheet = ss.insertSheet(TENANT_SIGNING_SESSIONS_SHEET);
    sheet.getRange(1, 1, 1, TENANT_SIGNING_HEADERS.length).setValues([TENANT_SIGNING_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.hideSheet();
  }
  return sheet;
}

function cleanupTenantSigningSessions_(sheet, currentTime) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;
  const rows = sheet.getRange(2, 1, lastRow - 1, TENANT_SIGNING_HEADERS.length).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    const expiresAt = Number(rows[i][6]);
    const status = String(rows[i][4] || '').toLowerCase();
    if (
      status !== 'failed' &&
      status !== 'processing' &&
      expiresAt &&
      expiresAt + TENANT_SIGNING_RETENTION_MS <= currentTime
    ) {
      sheet.deleteRow(i + 2);
    }
  }
}

function findTenantSigningSessionRow_(sheet, column, value) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return 0;
  const values = sheet.getRange(2, column, lastRow - 1, 1).getDisplayValues();
  const target = String(value || '');
  for (let i = 0; i < values.length; i++) {
    if (String(values[i][0] || '') === target) return i + 2;
  }
  return 0;
}

function readTenantSigningSession_(sheet, row) {
  if (!row || row < 2 || row > sheet.getLastRow()) return null;
  const values = sheet.getRange(row, 1, 1, TENANT_SIGNING_HEADERS.length).getValues()[0];
  return {
    row: row,
    sessionId: String(values[0] || ''),
    token: String(values[1] || ''),
    tab: String(values[2] || ''),
    record: JSON.parse(String(values[3] || '{}')),
    status: String(values[4] || ''),
    createdAt: Number(values[5] || 0),
    expiresAt: Number(values[6] || 0),
    completedAt: Number(values[7] || 0),
    lastError: String(values[8] || ''),
    signedRecord: values[9] ? JSON.parse(String(values[9])) : null
  };
}

function findConflictingTenantSigningSession_(sheet, currentSession) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const rows = sheet.getRange(2, 1, lastRow - 1, 5).getValues();
  for (let i = 0; i < rows.length; i++) {
    const sessionId = String(rows[i][0] || '');
    const status = String(rows[i][4] || '');
    if (
      sessionId === currentSession.sessionId ||
      ['processing', 'complete', 'failed'].indexOf(status) < 0 ||
      String(rows[i][2] || '') !== currentSession.tab
    ) {
      continue;
    }
    const record = JSON.parse(String(rows[i][3] || '{}'));
    const matchesControlNumber = record.controlNumber &&
      String(record.controlNumber) === String(currentSession.record.controlNumber);
    const matchesRow = record.sheetRow &&
      String(record.sheetRow) === String(currentSession.record.sheetRow);
    if (matchesControlNumber || matchesRow) {
      return { status: status, sessionId: sessionId };
    }
  }
  return null;
}

function findPendingTenantSigningSession_(sheet, record, tab, currentTime) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return null;
  const rows = sheet.getRange(2, 1, lastRow - 1, 7).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (
      String(rows[i][2] || '') !== tab ||
      String(rows[i][4] || '') !== 'pending' ||
      Number(rows[i][6] || 0) <= currentTime
    ) {
      continue;
    }
    const existingRecord = JSON.parse(String(rows[i][3] || '{}'));
    if (
      String(existingRecord.controlNumber || '') === String(record.controlNumber || '') &&
      String(existingRecord.sheetRow || '') === String(record.sheetRow || '')
    ) {
      return {
        sessionId: String(rows[i][0] || ''),
        token: String(rows[i][1] || ''),
        expiresAt: Number(rows[i][6] || 0)
      };
    }
  }
  return null;
}

function isTenantContractAlreadySigned_(session) {
  const record = session.record;
  const row = Number(record.sheetRow);
  const sheet = getOrCreateTabSheet(getCachedSpreadsheet(MASTER_SPREADSHEET_ID), session.tab);
  if (!row || row < 2 || row > sheet.getLastRow()) {
    throw new Error('The contract row no longer exists. Ask office staff to reload it.');
  }
  const isRes = session.tab === 'RESERVATION';
  const isRen = session.tab === 'RENEWAL';
  const ctrlCol = findColumnIndexByHeader(sheet, 'CONTROL NUMBER', isRen ? 17 : 1);
  const currentControlNumber = ctrlCol > 0
    ? String(sheet.getRange(row, ctrlCol).getDisplayValue() || '').trim()
    : '';
  if (!currentControlNumber || currentControlNumber !== String(record.controlNumber || '')) {
    throw new Error('The contract row has changed. Ask office staff to reload it.');
  }
  const sigCol = findColumnIndexByHeader(
    sheet,
    'TENANT SIGNATURE',
    isRes ? RESERVATION_HEADERS.length : (isRen ? RENEWAL_HEADERS.length : SHEET_HEADERS.length)
  );
  const statusCol = findColumnIndexByHeader(sheet, 'STATUS', isRes ? 40 : (isRen ? 18 : 53));
  const signature = sigCol > 0 ? String(sheet.getRange(row, sigCol).getDisplayValue() || '').trim() : '';
  const status = statusCol > 0
    ? String(sheet.getRange(row, statusCol).getDisplayValue() || '').trim().toLowerCase()
    : '';
  return Boolean(signature) || status === 'signed';
}

function resolveTenantSigningRecord_(payload) {
  const input = (payload && payload.record && typeof payload.record === 'object')
    ? payload.record
    : {};
  const tab = normalizePropertyKey(payload.tab || input.tab || input.property || '');
  if (!tab) throw new Error('A contract tab is required to create a tenant signing link.');
  if (
    String(input.status || '').trim().toLowerCase() === 'signed' ||
    input.tenantSigned ||
    input.tenantSignature ||
    input['TENANT SIGNATURE']
  ) {
    throw new Error('This contract is already signed.');
  }

  const isRes = tab === 'RESERVATION';
  const isRen = tab === 'RENEWAL';
  const sheet = getOrCreateTabSheet(getCachedSpreadsheet(MASTER_SPREADSHEET_ID), tab);
  const row = findTargetSheetRow(sheet, input, isRes, isRen);
  if (row < 2) {
    throw new Error('Save the contract to the Google Sheet before creating a signing link.');
  }

  const sigCol = findColumnIndexByHeader(
    sheet,
    'TENANT SIGNATURE',
    isRes ? RESERVATION_HEADERS.length : (isRen ? RENEWAL_HEADERS.length : SHEET_HEADERS.length)
  );
  const statusCol = findColumnIndexByHeader(sheet, 'STATUS', isRes ? 40 : (isRen ? 18 : 53));
  const existingSignature = sigCol > 0 ? String(sheet.getRange(row, sigCol).getDisplayValue() || '').trim() : '';
  const existingStatus = statusCol > 0
    ? String(sheet.getRange(row, statusCol).getDisplayValue() || '').trim().toLowerCase()
    : '';
  if (existingSignature || existingStatus === 'signed') {
    throw new Error('This contract is already signed.');
  }

  const ctrlCol = findColumnIndexByHeader(sheet, 'CONTROL NUMBER', isRen ? 17 : 1);
  const actualControlNumber = ctrlCol > 0
    ? String(sheet.getRange(row, ctrlCol).getDisplayValue() || '').trim()
    : '';
  const requestedControlNumber = String(input.controlNumber || '').trim();
  if (!requestedControlNumber || !actualControlNumber) {
    throw new Error('Save the contract with its control number before creating a tenant signing link.');
  }
  if (requestedControlNumber !== actualControlNumber) {
    throw new Error('This contract has changed. Reload it from the Google Sheet before creating a signing link.');
  }

  const docCol = findColumnIndexByHeader(
    sheet,
    isRes || isRen ? 'DOC LINK' : 'GOOGLE DOC LINK',
    isRes ? 42 : (isRen ? 20 : 56)
  );
  const pdfCol = findColumnIndexByHeader(sheet, 'PDF LINK', isRes ? 43 : (isRen ? 21 : 55));
  const docUrl = String(docCol > 0 ? sheet.getRange(row, docCol).getDisplayValue() : '').trim();
  const pdfUrl = String(pdfCol > 0 ? sheet.getRange(row, pdfCol).getDisplayValue() : '').trim();
  if (!docUrl) throw new Error('Generate the editable Google Doc before creating a tenant signing link.');
  const docIdMatch = docUrl.match(/[-\w]{25,}/);
  if (!docIdMatch) {
    throw new Error('The linked contract must be an editable Google Doc.');
  }
  const docFile = DriveApp.getFileById(docIdMatch[0]);
  if (docFile.getMimeType() !== MimeType.GOOGLE_DOCS) {
    throw new Error('The linked contract must be an editable Google Doc.');
  }
  let pdfFile = null;
  if (pdfUrl) {
    const pdfIdMatch = pdfUrl.match(/[-\w]{25,}/);
    if (!pdfIdMatch) throw new Error('The linked contract PDF could not be opened from Google Drive.');
    pdfFile = DriveApp.getFileById(pdfIdMatch[0]);
    if (pdfFile.getMimeType() !== MimeType.PDF) {
      throw new Error('The linked contract PDF is not a Google Drive PDF.');
    }
  }
  docFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  if (pdfFile) pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const nameCol = findColumnIndexByHeader(sheet, 'FULLNAME', isRes || isRen ? 2 : 4);
  const unitHeader = isRes ? 'UNIT NUMBER/TYPE' : (isRen ? 'Unit No.:' : 'UNIT NO.');
  const unitCol = findColumnIndexByHeader(sheet, unitHeader, isRes ? 16 : (isRen ? 3 : 5));
  const propertyCol = isRes || isRen
    ? findColumnIndexByHeader(sheet, 'PROPERTY', isRes ? 17 : 4)
    : 0;
  const startCol = findColumnIndexByHeader(
    sheet,
    isRes ? 'TARGET MOVE-IN DATE' : (isRen ? 'Start of Extended Contract:' : 'RENTAL START'),
    isRes ? 15 : (isRen ? 9 : 12)
  );
  const endCol = isRes
    ? 0
    : findColumnIndexByHeader(sheet, isRen ? 'End of Extended Contract:' : 'RENTAL END', isRen ? 10 : 13);
  const rateCol = findColumnIndexByHeader(
    sheet,
    isRes ? 'MONTHLY RENTAL RATE' : (isRen ? 'Rental Amount:' : 'RATE'),
    isRes ? 18 : (isRen ? 6 : 8)
  );
  const folderCol = findColumnIndexByHeader(sheet, 'TENANT FOLDER LINK', 0);
  const cellText = function(column) {
    return column > 0 ? String(sheet.getRange(row, column).getDisplayValue() || '').trim() : '';
  };
  const unitNumber = cellText(unitCol);
  return {
    tab: tab,
    sheetRow: row,
    controlNumber: actualControlNumber,
    fullName: cellText(nameCol),
    property: propertyCol ? cellText(propertyCol) : tab,
    unitNo: unitNumber,
    unitNumberType: unitNumber,
    rentalStart: cellText(startCol),
    rentalEnd: cellText(endCol),
    rate: cellText(rateCol),
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    rootFolderId: DEFAULT_ROOT_FOLDER_ID,
    folderUrl: cellText(folderCol)
  };
}

function createTenantSigningSession(payload) {
  const record = resolveTenantSigningRecord_(payload || {});
  const now = Date.now();
  const sessionId = Utilities.getUuid();
  const token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '');
  const expiresAt = now + TENANT_SIGNING_TTL_MS;
  const webAppUrl = ScriptApp.getService().getUrl();
  if (!webAppUrl) throw new Error('Deploy this Apps Script as a web app before creating tenant signing links.');
  const sessionSheet = getTenantSigningSessionsSheet_();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    cleanupTenantSigningSessions_(sessionSheet, now);
    const pendingSession = findPendingTenantSigningSession_(sessionSheet, record, record.tab, now);
    if (pendingSession) {
      return {
        sessionId: pendingSession.sessionId,
        signingUrl: webAppUrl + '?page=tenant-sign&token=' + encodeURIComponent(pendingSession.token),
        expiresAt: new Date(pendingSession.expiresAt).toISOString()
      };
    }
    const conflictingSession = findConflictingTenantSigningSession_(sessionSheet, {
      sessionId: sessionId,
      tab: record.tab,
      record: record
    });
    if (conflictingSession) {
      const message = conflictingSession.status === 'processing'
        ? 'A tenant signature is already being processed for this contract.'
        : 'A previous tenant signing session needs administrator review before another QR can be created.';
      throw new Error(message);
    }
    sessionSheet.appendRow([
      sessionId,
      token,
      record.tab,
      JSON.stringify(record),
      'pending',
      now,
      expiresAt,
      '',
      '',
      ''
    ]);
  } finally {
    lock.releaseLock();
  }
  return {
    sessionId: sessionId,
    signingUrl: webAppUrl + '?page=tenant-sign&token=' + encodeURIComponent(token),
    expiresAt: new Date(expiresAt).toISOString()
  };
}

function getTenantSigningSession(token) {
  const cleanToken = String(token || '').trim();
  if (!/^[a-f0-9]{64}$/i.test(cleanToken)) {
    return { success: false, error: 'This signing link is not valid.' };
  }
  const sheet = getTenantSigningSessionsSheet_();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let session;
  try {
    const row = findTenantSigningSessionRow_(sheet, 2, cleanToken);
    session = readTenantSigningSession_(sheet, row);
    if (session && session.status === 'pending' && session.expiresAt <= Date.now()) {
      sheet.getRange(row, 5).setValue('expired');
      session.status = 'expired';
    }
  } finally {
    lock.releaseLock();
  }
  if (!session) return { success: false, error: 'This signing link is not valid.' };
  if (session.status === 'expired') {
    return { success: false, status: 'expired', error: 'This signing link has expired. Ask office staff for a new QR code.' };
  }
  if (session.status === 'failed') {
    return { success: false, status: 'failed', error: 'The signing update needs office staff attention. Please contact the office.' };
  }
  if (session.status === 'complete') return { success: true, status: 'complete' };
  if (session.status === 'processing') return { success: true, status: 'processing' };
  if (session.status !== 'pending') {
    return { success: false, error: 'This signing link is no longer active.' };
  }
  return {
    success: true,
    status: 'pending',
    expiresAt: new Date(session.expiresAt).toISOString(),
    contract: session.record
  };
}

function getTenantSigningSessionStatus(sessionId) {
  const cleanId = String(sessionId || '').trim();
  const sheet = getTenantSigningSessionsSheet_();
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  let session;
  try {
    const row = findTenantSigningSessionRow_(sheet, 1, cleanId);
    session = readTenantSigningSession_(sheet, row);
    if (session && session.status === 'pending' && session.expiresAt <= Date.now()) {
      sheet.getRange(row, 5).setValue('expired');
      session.status = 'expired';
    }
  } finally {
    lock.releaseLock();
  }
  if (!session) throw new Error('Tenant signing session not found.');
  return {
    sessionId: session.sessionId,
    status: session.status,
    expiresAt: new Date(session.expiresAt).toISOString(),
    completedAt: session.completedAt ? new Date(session.completedAt).toISOString() : '',
    lastError: session.lastError,
    record: session.status === 'complete' ? session.signedRecord : null
  };
}

function submitTenantSignature(token, input) {
  const cleanToken = String(token || '').trim();
  const signerName = String((input && input.signedName) || '').trim();
  const signatureType = String((input && input.signatureType) || '');
  const signature = String((input && input.signature) || '').trim();
  if (!input || input.accepted !== true || !signerName || signerName.length > 150) {
    throw new Error('Confirm your name and acceptance of the contract before signing.');
  }
  if (signatureType === 'drawn') {
    if (signature.length > 400000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signature)) {
      throw new Error('Draw your signature again before submitting.');
    }
  } else if (signatureType === 'typed') {
    if (!signature || signature.length > 150) throw new Error('Enter your full name as a signature.');
  } else {
    throw new Error('Choose a supported signature method.');
  }
  if (!/^[a-f0-9]{64}$/i.test(cleanToken)) throw new Error('This signing link is not valid.');

  const sheet = getTenantSigningSessionsSheet_();
  const lock = LockService.getScriptLock();
  let session;
  lock.waitLock(10000);
  try {
    const row = findTenantSigningSessionRow_(sheet, 2, cleanToken);
    session = readTenantSigningSession_(sheet, row);
    if (!session) throw new Error('This signing link is not valid.');
    if (session.expiresAt <= Date.now() || session.status === 'expired') {
      sheet.getRange(row, 5).setValue('expired');
      throw new Error('This signing link has expired. Ask office staff for a new QR code.');
    }
    if (session.status !== 'pending') {
      throw new Error('This signing link has already been used or is being processed.');
    }
    const conflictingSession = findConflictingTenantSigningSession_(sheet, session);
    if (conflictingSession) {
      const message = conflictingSession.status === 'processing'
        ? 'Another QR for this contract is already being signed.'
        : 'Another QR for this contract has already been processed. Ask office staff to check the contract.';
      sheet.getRange(row, 5).setValue('failed');
      sheet.getRange(row, 9).setValue(message);
      throw new Error(message);
    }
    let contractAlreadySigned;
    try {
      contractAlreadySigned = isTenantContractAlreadySigned_(session);
    } catch (error) {
      sheet.getRange(row, 5).setValue('failed');
      sheet.getRange(row, 9).setValue(String(error.message || 'Contract row validation failed').slice(0, 500));
      throw error;
    }
    if (contractAlreadySigned) {
      const message = 'This contract has already been signed.';
      sheet.getRange(row, 5).setValue('failed');
      sheet.getRange(row, 9).setValue(message);
      throw new Error(message);
    }
    sheet.getRange(row, 5).setValue('processing');
  } finally {
    lock.releaseLock();
  }

  const signedAt = new Date();
  const dateSigned = Utilities.formatDate(signedAt, 'GMT', 'yyyy-MM-dd');
  const signedRecord = Object.assign({}, session.record, {
    status: 'Signed',
    tenantSigned: true,
    dateSigned: dateSigned,
    signedDate: dateSigned,
    tenantSignature: signature,
    'TENANT SIGNATURE': signature,
    tenantSignatureDataUrl: signatureType === 'drawn' ? signature : '',
    tenantTypedSignature: signatureType === 'typed' ? signature : '',
    tenantSignerName: signerName,
    tenantSignedAt: signedAt.toISOString()
  });

  try {
    const result = handleInsertTenantSignature({
      tab: session.tab,
      rootFolderId: DEFAULT_ROOT_FOLDER_ID,
      record: signedRecord
    });
    if (!result.documentUpdated || !result.signedPdfUploaded || !result.docUrl || !result.pdfUrl) {
      throw new Error('The signed Google Doc or PDF could not be uploaded.');
    }
    const savedRecord = Object.assign({}, signedRecord, result, {
      tenantSignature: result.tenantSignature,
      'TENANT SIGNATURE': result.tenantSignature,
      tenantSignatureDataUrl: '',
      tenantTypedSignature: signatureType === 'typed' ? signature : ''
    });
    lock.waitLock(10000);
    try {
      const row = findTenantSigningSessionRow_(sheet, 1, session.sessionId);
      if (!row) throw new Error('The signing session could not be updated after saving the contract.');
      sheet.getRange(row, 5).setValue('complete');
      sheet.getRange(row, 8).setValue(Date.now());
      sheet.getRange(row, 9).clearContent();
      sheet.getRange(row, 10).setValue(JSON.stringify(savedRecord));
    } finally {
      lock.releaseLock();
    }
    return { success: true, status: 'complete' };
  } catch (error) {
    lock.waitLock(10000);
    try {
      const row = findTenantSigningSessionRow_(sheet, 1, session.sessionId);
      if (row && String(sheet.getRange(row, 5).getValue()) === 'processing') {
        sheet.getRange(row, 5).setValue('failed');
        sheet.getRange(row, 9).setValue(String(error.message || 'Contract update failed').slice(0, 500));
      }
    } finally {
      lock.releaseLock();
    }
    throw new Error(String(error.message || 'Your signature could not be saved.'));
  }
}

// ============================================================
// 0. DYNAMIC SHEET HEADER & ROW RESOLUTION HELPERS
// ============================================================
function findColumnIndexByHeader(sheet, headerName, fallbackCol) {
  if (!sheet) return fallbackCol || 0;
  const lastCol = Math.max(sheet.getLastColumn(), fallbackCol || 1);
  if (lastCol < 1) return fallbackCol || 0;
  const row1 = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const target = String(headerName || '').trim().toUpperCase().replace(/:$/, '').replace(/\s+/g, ' ');
  for (let c = 0; c < row1.length; c++) {
    const h = String(row1[c] || '').trim().toUpperCase().replace(/:$/, '').replace(/\s+/g, ' ');
    if (h === target) return c + 1;
  }
  return fallbackCol || 0;
}

function findTargetSheetRow(sheet, rec, isRes, isRen) {
  const lastRow = sheet.getLastRow();
  const explicitRow = Number(rec.sheetRow);
  if (explicitRow && explicitRow >= 2 && explicitRow <= lastRow) {
    return explicitRow;
  }
  if (lastRow <= 1) return 0;

  const ctrlCol = findColumnIndexByHeader(sheet, 'CONTROL NUMBER', isRes ? 1 : (isRen ? 17 : 1));
  const nameCol = findColumnIndexByHeader(sheet, 'FULLNAME', isRes ? 2 : (isRen ? 2 : 4));
  const unitCol = findColumnIndexByHeader(
    sheet,
    isRes ? 'UNIT NUMBER/TYPE' : (isRen ? 'Unit No.:' : 'UNIT NO.'),
    isRes ? 16 : (isRen ? 3 : 5)
  );

  const maxCol = Math.max(ctrlCol, nameCol, unitCol, 1);
  const data = sheet.getRange(2, 1, lastRow - 1, maxCol).getValues();

  const targetCtrl = String(rec.controlNumber || '').trim().toUpperCase();
  const targetName = String(rec.fullName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const targetUnit = String(rec.unitNo || rec.unitNumberType || '').trim().toLowerCase().replace(/\s+/g, ' ');

  if (targetCtrl && ctrlCol > 0) {
    for (let i = 0; i < data.length; i++) {
      const rowCtrl = String(data[i][ctrlCol - 1] || '').trim().toUpperCase();
      if (rowCtrl === targetCtrl) return i + 2;
    }
  }
  if (targetName && nameCol > 0) {
    for (let i = 0; i < data.length; i++) {
      const rowName = String(data[i][nameCol - 1] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const rowUnit = unitCol > 0 ? String(data[i][unitCol - 1] || '').trim().toLowerCase().replace(/\s+/g, ' ') : '';
      if (rowName === targetName && (!targetUnit || rowUnit === targetUnit)) {
        return i + 2;
      }
    }
  }
  return 0;
}

// ============================================================
// 0B. TENANT SIGNATURE STORAGE & TEMPLATE REPLACEMENT HELPERS
// ============================================================
function getRawTenantSignature(rec) {
  if (!rec || typeof rec !== 'object') return '';
  return String(
    rec['TENANT SIGNATURE'] ||
    rec.tenantSignature ||
    rec.tenantSignatureDataUrl ||
    rec.tenantSignatureUrl ||
    rec.tenantTypedSignature ||
    ''
  ).trim();
}

function resolveTenantFolderForRecord(rec, rootFolderId) {
  if (rec && rec.folderUrl) {
    const folderIdMatch = String(rec.folderUrl).match(/[-\w]{25,}/);
    if (folderIdMatch) {
      try {
        return DriveApp.getFolderById(folderIdMatch[0]);
      } catch (e) {
        Logger.log('Existing folderUrl lookup note: ' + e.message);
      }
    }
  }
  const rootFolder = DriveApp.getFolderById(rootFolderId || DEFAULT_ROOT_FOLDER_ID);
  const propName = normalizePropertyKey((rec && rec.property) || 'ECO 888') || 'ECO 888';
  const propertyFolder = getOrCreateSubfolder(rootFolder, propName);
  const fullName = String((rec && rec.fullName) || 'Client').trim();
  const unitLabel = String((rec && (rec.unitNo || rec.unitNumberType)) || '').trim();
  const tenantFolderName = `${fullName}${unitLabel ? ' - Unit ' + unitLabel : ''}`;
  return getOrCreateSubfolder(propertyFolder, tenantFolderName);
}

function handleUploadSignedContract(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing request payload in handleUploadSignedContract.');
  }
  const rec = Object.assign({}, (payload.record && typeof payload.record === 'object') ? payload.record : payload);
  const signedContract = payload.signedContract || rec.signedContract;
  if (!signedContract || !signedContract.base64) {
    throw new Error('Signed contract file attachment is missing.');
  }

  const tabUpper = String(payload.tab || rec.tab || '').toUpperCase().trim();
  const isRes = tabUpper === 'RESERVATION';
  const isRen = tabUpper === 'RENEWAL';
  const targetTab = isRes
    ? 'RESERVATION'
    : (isRen ? 'RENEWAL' : (normalizePropertyKey(rec.property || payload.property || 'ECO 888') || 'ECO 888'));

  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const sheet = getOrCreateTabSheet(ss, targetTab);
  const existingRowNum = findTargetSheetRow(sheet, rec, isRes, isRen);

  if (!rec.folderUrl && !isRes && existingRowNum >= 2) {
    const folderCol = findColumnIndexByHeader(sheet, 'TENANT FOLDER LINK', isRen ? 22 : 57);
    if (folderCol > 0) {
      rec.folderUrl = String(sheet.getRange(existingRowNum, folderCol).getValue() || '').trim();
    }
  }

  const tenantFolder = resolveTenantFolderForRecord(rec, rec.rootFolderId || payload.rootFolderId);
  const folderUrl = tenantFolder.getUrl();

  const decodedBytes = Utilities.base64Decode(signedContract.base64);
  const mimeType = signedContract.mimeType || 'application/pdf';
  const safeClient = String(rec.fullName || 'Tenant').trim().replace(/[\/\\:*?"<>|]/g, '_');
  const propLabel = normalizePropertyKey(rec.property || targetTab) || targetTab;
  const origName = String(signedContract.fileName || `${safeClient}_${propLabel}_Signed_Contract.pdf`).trim();
  const uploadName = origName.toLowerCase().indexOf('signed') !== -1
    ? origName
    : `${safeClient}_${propLabel}_Signed_${origName}`;

  const blob = Utilities.newBlob(decodedBytes, mimeType, uploadName);
  const uploadedFile = tenantFolder.createFile(blob);
  uploadedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  const uploadedUrl = uploadedFile.getUrl();

  const nextStatus = String(payload.status || 'Signed').trim() || 'Signed';
  const existingSig = getRawTenantSignature(rec) || 'Uploaded Signed Copy';

  let savedRow = existingRowNum;
  if (savedRow >= 2 && savedRow <= sheet.getLastRow()) {
    const pdfCol = findColumnIndexByHeader(sheet, 'PDF LINK', isRes ? 43 : (isRen ? 21 : 55));
    const docCol = findColumnIndexByHeader(sheet, isRes || isRen ? 'DOC LINK' : 'GOOGLE DOC LINK', isRes ? 42 : (isRen ? 20 : 56));
    const statusCol = findColumnIndexByHeader(sheet, 'STATUS', isRes ? 40 : (isRen ? 18 : 53));
    const sigCol = findColumnIndexByHeader(
      sheet,
      'TENANT SIGNATURE',
      isRes ? RESERVATION_HEADERS.length : (isRen ? RENEWAL_HEADERS.length : SHEET_HEADERS.length)
    );

    if (pdfCol > 0) sheet.getRange(savedRow, pdfCol).setValue(uploadedUrl);
    if (docCol > 0) sheet.getRange(savedRow, docCol).setValue(uploadedUrl);
    if (statusCol > 0) sheet.getRange(savedRow, statusCol).setValue(nextStatus);
    if (sigCol > 0 && !String(sheet.getRange(savedRow, sigCol).getValue() || '').trim()) {
      sheet.getRange(savedRow, sigCol).setValue(existingSig);
    }
    if (!isRes) {
      const folderCol = findColumnIndexByHeader(sheet, 'TENANT FOLDER LINK', isRen ? 22 : 57);
      if (folderCol > 0) sheet.getRange(savedRow, folderCol).setValue(folderUrl);
    }
    SpreadsheetApp.flush();
  } else {
    const updatedRec = Object.assign({}, rec, {
      tab: targetTab,
      property: isRes || isRen ? (normalizePropertyKey(rec.property) || rec.property) : targetTab,
      status: nextStatus,
      pdfUrl: uploadedUrl,
      docUrl: uploadedUrl,
      folderUrl: folderUrl,
      tenantSignature: existingSig,
      'TENANT SIGNATURE': existingSig
    });
    const saveRes = handleSaveContract({ tab: targetTab, record: updatedRec, _ss: ss, _sheet: sheet });
    savedRow = saveRes.sheetRow;
  }

  return {
    uploaded: true,
    fileName: uploadedFile.getName(),
    pdfUrl: uploadedUrl,
    docUrl: uploadedUrl,
    folderUrl: folderUrl,
    status: nextStatus,
    tenantSignature: existingSig,
    'TENANT SIGNATURE': existingSig,
    sheetRow: savedRow
  };
}

function resolveTenantSignatureAsset(rec, targetFolder) {
  const raw = getRawTenantSignature(rec);
  if (!raw) {
    return { sheetValue: '', imageBlob: null, textValue: '' };
  }

  if (raw.startsWith('data:image/')) {
    const match = raw.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/);
    if (match) {
      const mimeType = match[1];
      const ext = (mimeType.includes('jpeg') || mimeType.includes('jpg')) ? 'jpg' : 'png';
      const bytes = Utilities.base64Decode(match[2]);
      const safeName = String((rec && rec.fullName) || 'Tenant').trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const ctrlSafe = String((rec && rec.controlNumber) || Date.now()).trim().replace(/[^a-zA-Z0-9_-]/g, '_');
      const fileName = `${safeName}_${ctrlSafe}_TenantSignature.${ext}`;
      const blob = Utilities.newBlob(bytes, mimeType, fileName);

      const folder = targetFolder || resolveTenantFolderForRecord(rec);
      const savedFile = folder.createFile(blob);
      savedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      const fileUrl = savedFile.getUrl();

      return {
        sheetValue: fileUrl,
        imageBlob: blob,
        textValue: ''
      };
    }
  }

  if (/^https?:\/\/(drive|docs)\.google\.com\//i.test(raw)) {
    const idMatch = raw.match(/[-\w]{25,}/);
    if (idMatch) {
      try {
        const fileId = idMatch[0];
        if (!_RUNTIME_BLOB_CACHE[fileId]) {
          _RUNTIME_BLOB_CACHE[fileId] = DriveApp.getFileById(fileId).getBlob();
        }
        return {
          sheetValue: raw,
          imageBlob: _RUNTIME_BLOB_CACHE[fileId],
          textValue: ''
        };
      } catch (e) {
        Logger.log('Tenant signature Drive file fetch note for ID ' + idMatch[0] + ': ' + e.message);
      }
    }
    return {
      sheetValue: raw,
      imageBlob: null,
      textValue: ''
    };
  }

  return {
    sheetValue: raw,
    imageBlob: null,
    textValue: raw
  };
}

function applyTenantSignatureToContainer(container, sigAsset) {
  if (!container || !sigAsset) return false;

  const patterns = [
    '\\{\\{\\s*TenantSignature\\s*\\}\\}',
    '\\{\\{\\s*Tenant_Signature\\s*\\}\\}',
    '\\{\\{\\s*TenantSig\\s*\\}\\}',
    '\\{\\{\\s*ClientSignature\\s*\\}\\}',
    '\\{\\{\\s*Signature\\s*\\}\\}'
  ];

  let anyStamped = false;

  for (let i = 0; i < patterns.length; i++) {
    let sigSearch = container.findText(patterns[i]);
    while (sigSearch) {
      anyStamped = true;
      if (sigAsset.imageBlob) {
        const sigElement = sigSearch.getElement();
        const sigTextNode = sigElement.asText();
        sigTextNode.replaceText(patterns[i], '');
        const parent = sigTextNode.getParent();
        const sigImage = (parent.getType() === DocumentApp.ElementType.PARAGRAPH)
          ? parent.asParagraph().insertInlineImage(0, sigAsset.imageBlob)
          : (typeof container.appendImage === 'function' ? container.appendImage(sigAsset.imageBlob) : null);
        if (sigImage) {
          sigImage.setWidth(200).setHeight(72);
        }
      } else if (sigAsset.textValue) {
        const cleanKey = patterns[i].replace(/\\{\\{\\s*|\\s*\\}\\}/g, '');
        replaceTextAcrossRuns(container, '{{' + cleanKey + '}}', sigAsset.textValue);
      }
      sigSearch = container.findText(patterns[i]);
    }
  }

  return anyStamped;
}

function applyTenantSignatureToDoc(docOrBody, sigAsset) {
  if (!docOrBody || !sigAsset) return false;
  if (typeof docOrBody.getBody === 'function') {
    const b = applyTenantSignatureToContainer(docOrBody.getBody(), sigAsset);
    const h = applyTenantSignatureToContainer(docOrBody.getHeader(), sigAsset);
    const f = applyTenantSignatureToContainer(docOrBody.getFooter(), sigAsset);
    return b || h || f;
  }
  return applyTenantSignatureToContainer(docOrBody, sigAsset);
}

function appendTenantSignatureBlock(body, sigAsset, rec) {
  if (!body || !sigAsset || (!sigAsset.imageBlob && !sigAsset.textValue)) return false;
  if (body.findText('TENANT ELECTRONIC SIGNATURE')) return true;

  const heading = body.appendParagraph('TENANT ELECTRONIC SIGNATURE');
  heading.editAsText().setBold(true).setFontSize(10);
  heading.setSpacingBefore(18).setSpacingAfter(5);

  const signatureParagraph = body.appendParagraph('');
  signatureParagraph.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  if (sigAsset.imageBlob) {
    signatureParagraph.appendInlineImage(sigAsset.imageBlob).setWidth(200).setHeight(72);
  } else {
    signatureParagraph.appendText(sigAsset.textValue)
      .setFontFamily('Georgia')
      .setFontSize(20)
      .setItalic(true);
  }

  const signerName = String((rec && (rec.tenantSignerName || rec.fullName)) || 'Tenant');
  const nameParagraph = body.appendParagraph(signerName);
  nameParagraph.editAsText().setBold(true).setFontSize(11);
  nameParagraph.setAlignment(DocumentApp.HorizontalAlignment.CENTER);

  const rawSignedAt = (rec && (rec.tenantSignedAt || rec.signedDate || rec.dateSigned)) || new Date();
  const signedAt = rawSignedAt instanceof Date ? rawSignedAt : new Date(rawSignedAt);
  const signedDate = Number.isNaN(signedAt.getTime())
    ? String(rawSignedAt)
    : Utilities.formatDate(signedAt, 'GMT+8', 'MMMM d, yyyy');
  const dateParagraph = body.appendParagraph(`Signed electronically on ${signedDate}`);
  dateParagraph.editAsText().setFontSize(9).setForegroundColor('#475569');
  dateParagraph.setAlignment(DocumentApp.HorizontalAlignment.CENTER);
  return true;
}

function stampTenantSignatureOnLinkedDocAndPdf(rec, sigAsset, fallbackFolder) {
  if (!rec || !rec.docUrl || !sigAsset || (!sigAsset.imageBlob && !sigAsset.textValue)) {
    return { stamped: false, signedPdfUploaded: false, pdfUrl: (rec && rec.pdfUrl) || '' };
  }

  const matchId = String(rec.docUrl).match(/[-\w]{25,}/);
  if (!matchId) {
    return { stamped: false, signedPdfUploaded: false, pdfUrl: rec.pdfUrl || '' };
  }

  const docId = matchId[0];
  const docFile = DriveApp.getFileById(docId);
  if (docFile.getMimeType() !== MimeType.GOOGLE_DOCS) {
    throw new Error('The linked contract is not an editable Google Doc, so a signed Doc and PDF cannot be generated.');
  }

  const doc = DocumentApp.openById(docId);
  const stamped = applyTenantSignatureToDoc(doc, sigAsset) ||
    appendTenantSignatureBlock(doc.getBody(), sigAsset, rec);
  if (!stamped) {
    throw new Error('Could not place the tenant signature in the Google Doc.');
  }
  doc.saveAndClose();

  const docParents = docFile.getParents();
  const targetFolder = docParents.hasNext()
    ? docParents.next()
    : (fallbackFolder || resolveTenantFolderForRecord(rec));
  const pdfName = `${docFile.getName()}_Signed.pdf`;
  const newPdfBlob = docFile.getAs('application/pdf').setName(pdfName);
  const createdPdf = targetFolder.createFile(newPdfBlob);
  createdPdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  return {
    stamped: true,
    documentUpdated: true,
    signedPdfUploaded: true,
    docUrl: docFile.getUrl(),
    pdfUrl: createdPdf.getUrl()
  };
}

function handleInsertTenantSignature(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing request payload in handleInsertTenantSignature.');
  }
  const rec = (payload.record && typeof payload.record === 'object') ? payload.record : payload;
  const rawSig = getRawTenantSignature(rec);
  if (!rawSig) {
    throw new Error('Tenant signature is empty.');
  }

  const tabUpper = String(rec.tab || payload.tab || '').toUpperCase().trim();
  const isRes = tabUpper === 'RESERVATION';
  const isRen = tabUpper === 'RENEWAL';
  const targetTab = isRes ? 'RESERVATION' : (isRen ? 'RENEWAL' : normalizePropertyKey(rec.property || payload.property || 'ECO 888'));

  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const sheet = getOrCreateTabSheet(ss, targetTab);
  const defaultSigCol = isRes ? RESERVATION_HEADERS.length : (isRen ? RENEWAL_HEADERS.length : SHEET_HEADERS.length);
  const sigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', defaultSigCol);
  const defaultPdfCol = isRes ? 43 : (isRen ? 21 : 55);
  const pdfCol = findColumnIndexByHeader(sheet, 'PDF LINK', defaultPdfCol);
  const defaultDocCol = isRes ? 42 : (isRen ? 20 : 56);
  const docCol = findColumnIndexByHeader(sheet, 'GOOGLE DOC LINK', defaultDocCol);

  let savedRow = findTargetSheetRow(sheet, rec, isRes, isRen);
  if (!rec.docUrl && savedRow >= 2 && docCol > 0) {
    rec.docUrl = String(sheet.getRange(savedRow, docCol).getValue() || '').trim();
  }
  if (!rec.pdfUrl && savedRow >= 2 && pdfCol > 0) {
    rec.pdfUrl = String(sheet.getRange(savedRow, pdfCol).getValue() || '').trim();
  }
  if (!rec.docUrl) {
    throw new Error('A linked Google Doc is required to create and upload the signed Doc and PDF.');
  }

  const folder = resolveTenantFolderForRecord(rec, rec.rootFolderId || payload.rootFolderId);
  const sigAsset = resolveTenantSignatureAsset(rec, folder);
  const stampRes = stampTenantSignatureOnLinkedDocAndPdf(rec, sigAsset, folder);
  if (!stampRes.documentUpdated || !stampRes.signedPdfUploaded || !stampRes.pdfUrl) {
    throw new Error('The signed Google Doc or PDF could not be uploaded.');
  }
  const pdfUrl = stampRes.pdfUrl;
  const docUrl = stampRes.docUrl || rec.docUrl;

  if (savedRow >= 2) {
    if (sigCol > 0) {
      sheet.getRange(savedRow, sigCol).setValue(sigAsset.sheetValue);
    }
    if (pdfCol > 0) {
      sheet.getRange(savedRow, pdfCol).setValue(pdfUrl);
    }
    if (docCol > 0) sheet.getRange(savedRow, docCol).setValue(docUrl);
    const statusCol = findColumnIndexByHeader(sheet, 'STATUS', isRes ? 40 : (isRen ? 18 : 53));
    if (statusCol > 0) sheet.getRange(savedRow, statusCol).setValue('Signed');
    SpreadsheetApp.flush();
  } else {
    const updatedRec = Object.assign({}, rec, {
      'TENANT SIGNATURE': sigAsset.sheetValue,
      tenantSignature: sigAsset.sheetValue,
      pdfUrl: pdfUrl,
      docUrl: docUrl,
      status: 'Signed'
    });
    const saveRes = handleSaveContract({
      tab: targetTab,
      record: updatedRec,
      _ss: ss,
      _sheet: sheet,
      _skipSignatureStamp: true
    });
    savedRow = saveRes.sheetRow;
    if (savedRow >= 2 && sigCol > 0) {
      sheet.getRange(savedRow, sigCol).setValue(sigAsset.sheetValue);
      SpreadsheetApp.flush();
    }
  }

  return {
    signed: true,
    tenantSignature: sigAsset.sheetValue,
    'TENANT SIGNATURE': sigAsset.sheetValue,
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    sheetRow: savedRow,
    status: 'Signed',
    documentUpdated: true,
    signedPdfUploaded: true
  };
}

// ============================================================
// 1. EXTERNAL + MASTER RESERVATION AUTO-FETCH (CACHED & FAST)
// ============================================================
function fetchReservationFromExternalSheet(tenantName, unitNumber) {
  if (!tenantName || !unitNumber) {
    return { matched: false, message: 'Fullname and Unit No. are required to fetch reservation data.' };
  }

  const cleanHdr = (s) => (s || '').toString().trim().toUpperCase().replace(/:$/, '').replace(/\s+/g, ' ');
  const norm = (v) => v == null ? '' : v.toString().trim().toLowerCase().replace(/\s+/g, ' ');
  const targetName = norm(tenantName);
  const targetUnit = norm(unitNumber);

  // Check ScriptCache first to avoid re-opening external spreadsheets on repeated generations
  const cache = CacheService.getScriptCache();
  const cacheKey = 'RES_LOOKUP_' + Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, targetName + '|' + targetUnit)
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2))
    .join('');
  const cachedJson = cache.get(cacheKey);
  if (cachedJson) {
    try {
      return JSON.parse(cachedJson);
    } catch (e) {
      // ignore invalid cache entry
    }
  }

  const candidateSheetIds = [MASTER_SPREADSHEET_ID, EXTERNAL_RESERVATION_SS_ID];

  for (let sIdx = 0; sIdx < candidateSheetIds.length; sIdx++) {
    let sheet;
    try {
      sheet = getCachedSpreadsheet(candidateSheetIds[sIdx]).getSheetByName('RESERVATION');
    } catch (e) {
      continue;
    }
    if (!sheet || sheet.getLastRow() <= 1) continue;

    const extData = sheet.getDataRange().getValues();
    const extClean = extData[0].map(cleanHdr);
    const extIdxOf = (name) => extClean.indexOf(cleanHdr(name));

    const extNameCol = extIdxOf('FULLNAME');
    const extUnitCol = extIdxOf('UNIT NUMBER/TYPE');
    if (extNameCol === -1 || extUnitCol === -1) continue;

    let matchRow = -1;
    let matchType = '';

    for (let i = 1; i < extData.length; i++) {
      if (norm(extData[i][extNameCol]) === targetName && norm(extData[i][extUnitCol]) === targetUnit) {
        matchRow = i;
        matchType = 'EXACT';
        break;
      }
    }

    if (matchRow === -1) {
      for (let i = 1; i < extData.length; i++) {
        const extName = norm(extData[i][extNameCol]);
        const extUnit = norm(extData[i][extUnitCol]);
        if (extName === targetName && extUnit && targetUnit && (extUnit.startsWith(targetUnit) || targetUnit.startsWith(extUnit))) {
          matchRow = i;
          matchType = 'PREFIX';
          break;
        }
      }
    }

    if (matchRow === -1) {
      const targetLastName = targetName.split(' ').pop();
      for (let i = 1; i < extData.length; i++) {
        const extName = norm(extData[i][extNameCol]);
        const extUnit = norm(extData[i][extUnitCol]);
        const extLastName = extName.split(' ').pop();
        if (extLastName === targetLastName && extUnit && targetUnit && (extUnit.startsWith(targetUnit) || targetUnit.startsWith(extUnit))) {
          matchRow = i;
          matchType = 'LASTNAME+PREFIX';
          break;
        }
      }
    }

    if (matchRow !== -1) {
      const row = extData[matchRow];
      const getExtVal = (colName) => {
        const idx = extIdxOf(colName);
        return idx >= 0 ? (row[idx] || '') : '';
      };

      const reservationFee = toSafeNumber(getExtVal('RESERVATION FEE'));
      const reservNonRefundableOn = formatCellAsIsoDate(getExtVal('RESERVATION NON REFUNDABLE ON'));
      const sec1NonRefundableOn = formatCellAsIsoDate(getExtVal('1ST SECURITY NON REFUNDABLE ON'));
      const targetMoveInDate = formatCellAsIsoDate(getExtVal('TARGET MOVE-IN DATE'));
      const advancePaymentDate = formatCellAsIsoDate(getExtVal('1 MONTH ADVANCE PAYMENT DATE'));
      const addonsItemsSummary = String(getExtVal('ADD-ONS ITEMS') || '');
      const addonsTotalAmount = toSafeNumber(getExtVal('ADD-ONS TOTAL AMOUNT'));

      let daysBeforeMoveIn = '';
      if (targetMoveInDate) {
        const moveObj = parseIsoDate(targetMoveInDate);
        if (moveObj) {
          const now = new Date();
          const todayMid = new Date(now.getFullYear(), now.getMonth(), now.getDate());
          const moveMid = new Date(moveObj.getFullYear(), moveObj.getMonth(), moveObj.getDate());
          daysBeforeMoveIn = Math.round((moveMid.getTime() - todayMid.getTime()) / (1000 * 60 * 60 * 24));
        }
      }

      const resultObj = {
        matched: true,
        matchType,
        reservationFee,
        reservNonRefundableOn,
        sec1NonRefundableOn,
        targetMoveInDate,
        advancePaymentDate,
        daysBeforeMoveIn,
        monthlyRentalRate: toSafeNumber(getExtVal('MONTHLY RENTAL RATE')),
        firstSecDepositAmount: toSafeNumber(getExtVal('1ST SECURITY DEPOSIT AMOUNT')),
        occupancySupportFee: toSafeNumber(getExtVal('OCCUPANCY SUPPORT FEE')),
        subjectToOccupancy: String(getExtVal('SUBJECT TO OCCUPANCY SUPPORT?') || 'NO'),
        addonsItemsSummary,
        addonsTotalAmount,
        contactNumber: String(getExtVal('CONTACT NUMBER') || ''),
        email: String(getExtVal('EMAIL ADDRESS') || ''),
        messengerAccount: String(getExtVal('MESSENGER ACCOUNT') || ''),
        company: String(getExtVal('COMPANY') || ''),
        position: String(getExtVal('POSITION') || ''),
        age: String(getExtVal('AGE') || ''),
        gender: String(getExtVal('GENDER') || '')
      };

      try {
        cache.put(cacheKey, JSON.stringify(resultObj), 300); // Cache 5 mins
      } catch (e) {}

      return resultObj;
    }
  }

  const missObj = { matched: false, message: `No reservation match found for "${tenantName}" (Unit ${unitNumber}).` };
  try {
    cache.put(cacheKey, JSON.stringify(missObj), 120);
  } catch (e) {}
  return missObj;
}

// ============================================================
// 2. REPRESENTATIVE SIGNATURE RETRIEVAL & INSERTION (CACHED)
// ============================================================
function getRepSignatureBlob(repName) {
  if (!repName) return null;
  const cleanRep = repName.toString().trim().toLowerCase();

  const normalizedKey = (cleanRep.includes('gray') || cleanRep.includes('avy'))
    ? 'gray'
    : cleanRep.includes('marla')
    ? 'marla'
    : cleanRep;

  const signatureFileIds = {
    'gray': '1_-AC9W4lqoHM61cKMQMhXLjH825bMVPM',
    'marla': '1t3xEslxArgEvUkDUwvGLneHxDXJaw1sB'
  };

  const cache = CacheService.getScriptCache();
  let fileId = signatureFileIds[normalizedKey] || cache.get('REP_SIG_ID_' + normalizedKey);

  if (fileId) {
    if (_RUNTIME_BLOB_CACHE[fileId]) return _RUNTIME_BLOB_CACHE[fileId];
    try {
      const blob = DriveApp.getFileById(fileId).getBlob();
      _RUNTIME_BLOB_CACHE[fileId] = blob;
      return blob;
    } catch (e) {
      Logger.log('Direct signature ID fetch failed: ' + e.message);
    }
  }

  try {
    const folder = DriveApp.getFolderById(SIGNATURE_FOLDER_ID);
    const files = folder.getFiles();
    while (files.hasNext()) {
      const file = files.next();
      const fileNameNoExt = file.getName().replace(/\.[^/.]+$/, '').trim().toLowerCase();
      if (cleanRep.includes(fileNameNoExt) || fileNameNoExt.includes(cleanRep)) {
        const matchedId = file.getId();
        try {
          cache.put('REP_SIG_ID_' + normalizedKey, matchedId, 21600);
        } catch (e) {}
        const blob = file.getBlob();
        _RUNTIME_BLOB_CACHE[matchedId] = blob;
        return blob;
      }
    }
  } catch (e) {
    Logger.log('Signature folder fallback error: ' + e.message);
  }
  return null;
}

function applyRepSignatureToBody(body, repName) {
  const sigSearch = body.findText('\\{\\{\\s*RepSignature\\s*\\}\\}');
  if (!sigSearch) return false;

  const sigBlob = getRepSignatureBlob(repName);
  if (!sigBlob) return false;

  const sigElement = sigSearch.getElement();
  const sigTextNode = sigElement.asText();
  sigTextNode.replaceText('\\{\\{\\s*RepSignature\\s*\\}\\}', '');
  const parent = sigTextNode.getParent();
  const sigImage = (parent.getType() === DocumentApp.ElementType.PARAGRAPH)
    ? parent.asParagraph().insertInlineImage(0, sigBlob)
    : body.appendImage(sigBlob);
  sigImage.setWidth(220).setHeight(88);
  return true;
}

function insertBarcodeIntoBody(body, hash) {
  const barcodeMatch = body.findText('\\{\\{\\s*Barcode\\s*\\}\\}');
  if (!barcodeMatch) return;
  try {
    const barcodeUrl = `https://quickchart.io/barcode?type=code128&text=${hash}&width=300&height=60&includeText=true`;
    const resp = UrlFetchApp.fetch(barcodeUrl, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) return;
    const element = barcodeMatch.getElement();
    element.asText().replaceText('\\{\\{\\s*Barcode\\s*\\}\\}', '');
    const parent = element.getParent();
    const img = (parent.getType() === DocumentApp.ElementType.PARAGRAPH)
      ? parent.asParagraph().appendInlineImage(resp.getBlob())
      : body.appendImage(resp.getBlob());
    img.setWidth(150).setHeight(38);
  } catch (e) {
    Logger.log('Barcode insertion warning: ' + e.message);
  }
}

function handleInsertRepSignature(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing request payload in handleInsertRepSignature.');
  }
  const rec = payload.record || payload;
  if (!rec.docUrl) throw new Error('No Google Doc link found for this row. Generate the document first.');
  const repName = rec.propertyRep || rec.authorizedRepresentative || rec.representative;
  if (!repName) throw new Error('Property Representative name is missing.');

  const matchId = String(rec.docUrl).match(/[-\w]{25,}/);
  if (!matchId) throw new Error('Invalid Google Docs URL.');

  const docFile = DriveApp.getFileById(matchId[0]);
  if (docFile.getMimeType() !== MimeType.GOOGLE_DOCS) {
    throw new Error('The linked file is an uploaded file rather than an editable Google Doc.');
  }

  const doc = DocumentApp.openById(matchId[0]);
  const inserted = applyRepSignatureToBody(doc.getBody(), repName);
  doc.saveAndClose();

  if (!inserted) {
    throw new Error('Placeholder {{RepSignature}} was not found in the document or signature file was missing.');
  }

  let pdfUrl = rec.pdfUrl || '';
  if (pdfUrl) {
    const pdfMatch = String(pdfUrl).match(/[-\w]{25,}/);
    if (pdfMatch) {
      const oldPdf = DriveApp.getFileById(pdfMatch[0]);
      const parents = oldPdf.getParents();
      const folder = parents.hasNext() ? parents.next() : DriveApp.getFolderById(DEFAULT_ROOT_FOLDER_ID);
      const newPdfBlob = docFile.getAs('application/pdf').setName(oldPdf.getName());
      oldPdf.setTrashed(true);
      const createdPdf = folder.createFile(newPdfBlob);
      createdPdf.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
      pdfUrl = createdPdf.getUrl();

      const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
      const tabUpper = String(rec.tab || payload.tab || '').toUpperCase().trim();
      const isRes = tabUpper === 'RESERVATION';
      const isRen = tabUpper === 'RENEWAL';
      const sheet = getOrCreateTabSheet(ss, isRes ? 'RESERVATION' : (isRen ? 'RENEWAL' : normalizePropertyKey(rec.property)));
      const targetRow = findTargetSheetRow(sheet, rec, isRes, isRen);
      if (targetRow >= 2) {
        const defaultPdfCol = isRes ? 43 : (isRen ? 21 : 55);
        const pdfCol = findColumnIndexByHeader(sheet, 'PDF LINK', defaultPdfCol);
        if (pdfCol > 0) {
          sheet.getRange(targetRow, pdfCol).setValue(pdfUrl);
          SpreadsheetApp.flush();
        }
      }
    }
  }

  return { signed: true, pdfUrl };
}

// ============================================================
// 3. EMAIL SIGNED CONTRACT / RESERVATION / RENEWAL PDF
// ============================================================
function handleEmailSignedContract(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing request payload in handleEmailSignedContract. Trigger via Web App or pass a payload object.');
  }

  const rec = (payload.record && typeof payload.record === 'object') ? payload.record : payload;
  const recipientEmail = String(rec.email || '').trim();
  if (!recipientEmail) throw new Error('Tenant email address is missing.');
  if (!rec.pdfUrl && !rec.docUrl) throw new Error('No generated PDF or Google Doc found for this client.');

  const tabUpper = String(rec.tab || payload.tab || '').toUpperCase().trim();
  const isRes = tabUpper === 'RESERVATION';
  const isRen = tabUpper === 'RENEWAL';
  const unitLabel = rec.unitNo || rec.unitNumberType || '';
  const docLabel = isRes ? 'Reservation Agreement' : (isRen ? 'Lease Renewal Agreement' : 'Contract');
  const safeClientName = String(rec.fullName || 'Client').trim();
  const safeProperty = normalizePropertyKey(rec.property) || String(rec.property || '').trim();

  let pdfBlob = null;
  if (rec.pdfUrl) {
    const pdfIdMatch = String(rec.pdfUrl).match(/[-\w]{25,}/);
    if (pdfIdMatch) {
      pdfBlob = DriveApp.getFileById(pdfIdMatch[0]).getBlob().setName(`${docLabel}_${safeClientName}.pdf`);
    }
  }
  if (!pdfBlob && rec.docUrl) {
    const docIdMatch = String(rec.docUrl).match(/[-\w]{25,}/);
    if (docIdMatch) {
      const f = DriveApp.getFileById(docIdMatch[0]);
      pdfBlob = (f.getMimeType() === MimeType.GOOGLE_DOCS)
        ? f.getAs('application/pdf').setName(`${docLabel}_${safeClientName}.pdf`)
        : f.getBlob();
    }
  }
  if (!pdfBlob) {
    throw new Error('Unable to resolve valid PDF or Google Doc file attachment.');
  }

  MailApp.sendEmail({
    to: recipientEmail,
    cc: OFFICIAL_EMAIL_CC,
    subject: `Eve's Residences: Your ${docLabel} - ${safeClientName}`,
    htmlBody: `<p>Hi <b>${safeClientName}</b>,</p><p>Attached is your ${docLabel.toLowerCase()} for <b>${safeProperty}${unitLabel ? ' — Unit ' + unitLabel : ''}</b> for your records.</p><p>Thank you,<br/>Eve's Residences Management</p>`,
    attachments: [pdfBlob]
  });

  const todayIso = Utilities.formatDate(new Date(), 'GMT+8', 'yyyy-MM-dd');
  if (rec.sheetRow) {
    handleUpdateStatusAndDate({
      tab: isRes ? 'RESERVATION' : (isRen ? 'RENEWAL' : safeProperty),
      property: safeProperty,
      sheetRow: rec.sheetRow,
      status: 'Sent',
      dateSent: todayIso
    });
  }

  return { emailed: true, dateSent: todayIso };
}

// ============================================================
// 4. PENDING AUDIT REPORT PDF GENERATOR
// ============================================================
function handleGeneratePendingAuditReport(payload) {
  const propertyName = normalizePropertyKey(payload.property || 'ECO 888') || 'ECO 888';
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const sheet = getOrCreateTabSheet(ss, propertyName);
  const data = sheet.getDataRange().getValues();

  const headers = data[0].map(h => String(h || '').trim().toUpperCase().replace(/:$/, ''));
  const fullNameIdx = headers.indexOf('FULLNAME');
  const unitIdx = headers.indexOf('UNIT NO.') !== -1 ? headers.indexOf('UNIT NO.') : headers.indexOf('UNIT NUMBER/TYPE');
  const termsIdx = headers.indexOf('TERMS') !== -1
    ? headers.indexOf('TERMS')
    : (headers.indexOf('RENEWAL OPTIONS') !== -1 ? headers.indexOf('RENEWAL OPTIONS') : headers.indexOf('TARGET MOVE-IN DATE'));
  const statusIdx = headers.indexOf('STATUS');
  const dateSentIdx = headers.indexOf('DATE SENT');

  let totalRecords = 0;
  let countPending = 0;
  let countGenerated = 0;
  let countSent = 0;
  const pendingRows = [];

  for (let i = 1; i < data.length; i++) {
    const row = data[i];
    const name = String(row[fullNameIdx] || '').trim();
    if (!name) continue;
    totalRecords++;

    const status = String(row[statusIdx] || 'Pending').trim();
    const statusUp = status.toUpperCase();
    if (statusUp === 'SENT') countSent++;
    else if (statusUp === 'GENERATED' || statusUp === 'CONFIRMED' || statusUp === 'SIGNED') countGenerated++;
    else countPending++;

    if (statusUp !== 'SENT') {
      pendingRows.push({
        fullName: name,
        unit: unitIdx >= 0 ? String(row[unitIdx] || 'N/A') : 'N/A',
        terms: termsIdx >= 0 ? (formatCellAsIsoDate(row[termsIdx]) || String(row[termsIdx] || 'N/A')) : 'N/A',
        status: status || 'Pending',
        dateSent: dateSentIdx >= 0 ? (formatCellAsIsoDate(row[dateSentIdx]) || 'Not Sent') : 'N/A'
      });
    }
  }

  const currentDate = Utilities.formatDate(new Date(), 'GMT+8', 'MM/dd/yyyy hh:mm a');
  const monthFolderName = Utilities.formatDate(new Date(), 'GMT+8', 'MMMM yyyy');
  const rootFolder = DriveApp.getFolderById(payload.rootFolderId || DEFAULT_ROOT_FOLDER_ID);
  const targetFolder = getOrCreateSubfolder(rootFolder, monthFolderName);

  const doc = DocumentApp.create(`Temp_Audit_Report_${Date.now()}`);
  const docId = doc.getId();
  const body = doc.getBody();
  body.setMarginTop(54).setMarginBottom(54).setMarginLeft(54).setMarginRight(54);

  const title = body.appendParagraph(`Eve's Residences — ${propertyName}`);
  title.editAsText().setBold(true).setFontSize(16).setForegroundColor('#217346');

  const sub = body.appendParagraph('Audit Report: Pending Generation / Pending Dispatch');
  sub.editAsText().setBold(true).setFontSize(11).setForegroundColor('#334155');

  const meta = body.appendParagraph(`Generated: ${currentDate}  |  Total Records: ${totalRecords}  |  Pending Action: ${pendingRows.length}`);
  meta.editAsText().setFontSize(9).setForegroundColor('#64748b');
  body.appendParagraph('');

  const summaryTable = body.appendTable([
    ['Metric', 'Count', 'Metric', 'Count'],
    ['Pending Action:', String(countPending), 'Generated / Signed:', String(countGenerated)],
    ['Sent:', String(countSent), 'Total Unsent:', String(pendingRows.length)]
  ]);
  summaryTable.getRow(0).setBackgroundColor('#217346');
  for (let c = 0; c < 4; c++) {
    summaryTable.getRow(0).getCell(c).getChild(0).asParagraph().editAsText().setForegroundColor('#ffffff').setBold(true).setFontSize(9);
  }

  body.appendParagraph('');

  if (pendingRows.length > 0) {
    const tableRows = [['Client Name', 'Unit', 'Terms / Option', 'Status', 'Date Sent']];
    pendingRows.forEach(r => tableRows.push([r.fullName, r.unit, r.terms, r.status, r.dateSent]));
    const detailTable = body.appendTable(tableRows);
    detailTable.getRow(0).setBackgroundColor('#334155');
    for (let c = 0; c < 5; c++) {
      detailTable.getRow(0).getCell(c).getChild(0).asParagraph().editAsText().setForegroundColor('#ffffff').setBold(true).setFontSize(8.5);
    }
    for (let r = 1; r < detailTable.getNumRows(); r++) {
      for (let c = 0; c < 5; c++) {
        detailTable.getRow(r).getCell(c).getChild(0).asParagraph().editAsText().setFontSize(8.5);
      }
    }
  } else {
    body.appendParagraph('All records in this tab have been processed and sent.');
  }

  doc.saveAndClose();

  const docFile = DriveApp.getFileById(docId);
  const pdfName = `Eves_Residences_${propertyName.replace(/\s+/g, '_')}_Audit_Report_${Utilities.formatDate(new Date(), 'GMT+8', 'yyyyMMdd')}.pdf`;
  const pdfFile = targetFolder.createFile(docFile.getAs('application/pdf').setName(pdfName));
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
  docFile.setTrashed(true);

  return {
    reportUrl: pdfFile.getUrl(),
    folderName: monthFolderName,
    pendingCount: pendingRows.length
  };
}

// ============================================================
// 5. CORE SPREADSHEET CRUD & CONTRACT / RESERVATION / RENEWAL
// ============================================================
function getOrCreateTabSheet(ss, tabName, skipValidationCheck) {
  let cleanTab = normalizePropertyKey(tabName || 'ECO 888') || 'ECO 888';

  let sheet = ss.getSheetByName(cleanTab);
  if (!sheet) sheet = ss.insertSheet(cleanTab);

  const isReservation = cleanTab === 'RESERVATION';
  const isRenewal = cleanTab === 'RENEWAL';
  const headers = isReservation ? RESERVATION_HEADERS : (isRenewal ? RENEWAL_HEADERS : SHEET_HEADERS);
  const headerBg = isReservation ? '#0f766e' : (isRenewal ? '#1d4ed8' : '#217346');

  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, headers.length)
      .setValues([headers])
      .setBackground(headerBg)
      .setFontColor('#ffffff')
      .setFontWeight('bold')
      .setHorizontalAlignment('center');
    sheet.setFrozenRows(1);
    if (!isReservation && !isRenewal) applyTenantStatusDropdownValidation(sheet, 2, Math.max(sheet.getMaxRows() - 1, 50));
  } else if (!skipValidationCheck) {
    if (isReservation && sheet.getLastColumn() >= 41) {
      const col41Hdr = String(sheet.getRange(1, 41).getValue() || '').trim().toUpperCase();
      if (col41Hdr === 'DOC LINK') {
        sheet.insertColumnBefore(41);
        sheet.getRange(1, 41)
          .setValue('DATE SENT')
          .setBackground(headerBg)
          .setFontColor('#ffffff')
          .setFontWeight('bold')
          .setHorizontalAlignment('center');
      }
    }

    const existingRow1 = sheet.getRange(1, 1, 1, Math.max(sheet.getLastColumn(), headers.length)).getValues()[0];
    const hasTenantSigHeader = existingRow1.some(h => String(h || '').trim().toUpperCase().replace(/:$/, '') === 'TENANT SIGNATURE');

    if (!hasTenantSigHeader) {
      const targetCol = Math.max(sheet.getLastColumn() + 1, headers.length);
      sheet.getRange(1, targetCol)
        .setValue('TENANT SIGNATURE')
        .setBackground(headerBg)
        .setFontColor('#ffffff')
        .setFontWeight('bold')
        .setHorizontalAlignment('center');
    }

    if (!isReservation && !isRenewal) {
      applyTenantStatusDropdownValidation(sheet, 2, Math.max(sheet.getLastRow(), sheet.getMaxRows()) - 1);
    }
  }
  return sheet;
}

function getOrCreatePropertySheet(ss, propertyName) {
  return getOrCreateTabSheet(ss, propertyName);
}

function formatCellAsIsoDate(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'GMT+8', 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) {
    return Utilities.formatDate(parsed, 'GMT+8', 'yyyy-MM-dd');
  }
  return s;
}

function formatCellAsTime24(val) {
  if (!val) return '';
  if (val instanceof Date && !isNaN(val.getTime())) {
    return Utilities.formatDate(val, 'GMT+8', 'HH:mm');
  }
  return String(val).trim();
}

function recordToRowArray(r) {
  const resolvedTenantStatus = normalizeTenantStatus(r.tenantStatus || r.contractType || r.statusType);
  const tenantSigVal = getRawTenantSignature(r);
  return [
    r.controlNumber || '',
    r.timeIn || '',
    r.date || '',
    r.fullName || '',
    r.unitNo || '',
    r.stayType || '',
    r.terms || '',
    firstPositiveNumber(r.rate, r.rentalAmount, r.RentalAmount, r.monthlyRentalRate),
    firstPositiveNumber(r.securityDeposit),
    r.subjectToOccupancy || 'NO',
    firstPositiveNumber(r.occupancyFee, r.occupancySupportFee),
    r.rentalStart || '',
    r.rentalEnd || '',
    r.contactNumber || '',
    r.mobileNumber || '',
    r.email || '',
    r.fbMessenger || '',
    r.permanentAddress || '',
    r.recentAddress || '',
    r.lastName || '',
    r.firstName || '',
    r.middleName || '',
    r.age || '',
    r.gender || '',
    r.nationality || '',
    r.religion || '',
    r.civilStatus || '',
    r.company || '',
    r.workStatus || '',
    r.position || '',
    r.companyAddress || '',
    r.companyTel || '',
    r.companyEmail || '',
    r.companyMessenger || '',
    r.marketingSource || '',
    r.ec1Name || '',
    r.ec1Phone || '',
    r.ec1Email || '',
    r.ec1Messenger || '',
    r.ec2Name || '',
    r.ec2Phone || '',
    r.ec2Email || '',
    r.ec2Messenger || '',
    r.numPersons || '',
    r.waterReading || '',
    r.electricReading || '',
    r.availmentFrom || '',
    r.availmentTo || '',
    r.items || '',
    r.idType || '',
    r.dateSigned || '',
    r.propertyRep || '',
    r.status || 'Pending',
    r.dateSent || '',
    r.pdfUrl || '',
    r.docUrl || '',
    r.folderUrl || '',
    resolvedTenantStatus,
    tenantSigVal
  ];
}

function rowArrayToRecord(row, propertyName, sheetRowNumber, sigIdx) {
  const canonicalProp = normalizePropertyKey(propertyName);
  const resolvedTenantStatus = normalizeTenantStatus(row[57]);
  const rateNum = toSafeNumber(row[7]);
  const resolvedSigIdx = (typeof sigIdx === 'number' && sigIdx >= 0) ? sigIdx : 58;
  const tenantSig = String(row[resolvedSigIdx] || '').trim();
  const statusStr = String(row[52] || 'Pending');
  return {
    id: row[0] ? String(row[0]) : ('ROW-' + canonicalProp + '-' + sheetRowNumber),
    sheetRow: sheetRowNumber,
    property: canonicalProp,
    propertyAddress: resolvePropertyAddress(canonicalProp),
    controlNumber: String(row[0] || ''),
    timeIn: formatCellAsTime24(row[1]),
    date: formatCellAsIsoDate(row[2]),
    fullName: String(row[3] || ''),
    unitNo: String(row[4] || ''),
    stayType: String(row[5] || 'Monthly'),
    terms: String(row[6] || '1 Year'),
    rate: rateNum,
    rentalAmount: rateNum,
    securityDeposit: toSafeNumber(row[8]),
    subjectToOccupancy: String(row[9] || 'NO'),
    occupancyFee: toSafeNumber(row[10]),
    rentalStart: formatCellAsIsoDate(row[11]),
    rentalEnd: formatCellAsIsoDate(row[12]),
    contactNumber: String(row[13] || ''),
    mobileNumber: String(row[14] || ''),
    email: String(row[15] || ''),
    fbMessenger: String(row[16] || ''),
    permanentAddress: String(row[17] || ''),
    recentAddress: String(row[18] || ''),
    lastName: String(row[19] || ''),
    firstName: String(row[20] || ''),
    middleName: String(row[21] || ''),
    age: String(row[22] || ''),
    gender: String(row[23] || 'Male'),
    nationality: String(row[24] || 'Filipino'),
    religion: String(row[25] || ''),
    civilStatus: String(row[26] || 'Single'),
    company: String(row[27] || ''),
    workStatus: String(row[28] || 'Employed'),
    position: String(row[29] || ''),
    companyAddress: String(row[30] || ''),
    companyTel: String(row[31] || ''),
    companyEmail: String(row[32] || ''),
    companyMessenger: String(row[33] || ''),
    marketingSource: String(row[34] || ''),
    ec1Name: String(row[35] || ''),
    ec1Phone: String(row[36] || ''),
    ec1Email: String(row[37] || ''),
    ec1Messenger: String(row[38] || ''),
    ec2Name: String(row[39] || ''),
    ec2Phone: String(row[40] || ''),
    ec2Email: String(row[41] || ''),
    ec2Messenger: String(row[42] || ''),
    numPersons: String(row[43] || '1'),
    waterReading: String(row[44] || ''),
    electricReading: String(row[45] || ''),
    availmentFrom: formatCellAsIsoDate(row[46]),
    availmentTo: formatCellAsIsoDate(row[47]),
    items: String(row[48] || ''),
    idType: String(row[49] || 'National ID (PhilSys)'),
    dateSigned: formatCellAsIsoDate(row[50]),
    propertyRep: String(row[51] || ''),
    status: statusStr,
    dateSent: formatCellAsIsoDate(row[53]),
    pdfUrl: String(row[54] || ''),
    docUrl: String(row[55] || ''),
    folderUrl: String(row[56] || ''),
    tenantStatus: resolvedTenantStatus,
    tenantSignature: tenantSig,
    'TENANT SIGNATURE': tenantSig,
    tenantSigned: Boolean(tenantSig) || statusStr.trim().toLowerCase() === 'signed'
  };
}

function reservationRecordToRow(r) {
  const canonicalProp = normalizePropertyKey(r.property);
  const addonsSummary = r.addonsItemsSummary ||
    (Array.isArray(r.addons) ? r.addons.map(a => `${a.item}: ${a.amount}`).join(' | ') : '');
  const computedTotal =
    toSafeNumber(r.oneMonthAdvanceAmount) +
    toSafeNumber(r.firstSecDepositAmount) +
    toSafeNumber(r.secondSecDepositAmount) +
    toSafeNumber(r.addonsTotalAmount) +
    toSafeNumber(r.occupancySupportFee);
  const totalAmt = computedTotal;
  const totalPaid = toSafeNumber(r.totalAmountPaid);
  const moveInBal = Math.max(0, totalAmt - totalPaid);
  const tenantSigVal = getRawTenantSignature(r);

  return [
    r.controlNumber || r.id || '',
    r.fullName || '',
    r.age || '',
    r.gender || '',
    r.company || '',
    r.position || '',
    r.validIdPresented || '',
    r.idFileUrl || '',
    r.contactNumber || '',
    r.email || '',
    r.messengerAccount || '',
    r.vehiclePlateNumber || '',
    r.declaredOccupants || '',
    r.daysBeforeMoveIn ?? '',
    r.targetMoveInDate || '',
    r.unitNumberType || '',
    canonicalProp || r.property || '',
    firstPositiveNumber(r.monthlyRentalRate, r.rentalAmount, r.rate),
    toSafeNumber(r.reservationFee),
    r.reservationNonRefundableOn || '',
    toSafeNumber(r.adminFee),
    r.subjectToOccupancy || 'NO',
    toSafeNumber(r.occupancySupportFee),
    toSafeNumber(r.oneMonthAdvanceAmount),
    r.advanceNonRefundableOn || '',
    toSafeNumber(r.firstSecDepositAmount),
    r.firstSecNonRefundableOn || '',
    toSafeNumber(r.secondSecDepositAmount),
    r.secondDepositNonRefundableOn || '',
    addonsSummary,
    toSafeNumber(r.addonsTotalAmount),
    totalAmt,
    totalPaid,
    moveInBal,
    r.remainingBalancePaymentDate || '',
    r.oneMonthAdvancePaymentDate || '',
    r.firstSecDepositPaymentDate || '',
    r.secondSecDepositPaymentDate || '',
    r.authorizedRepresentative || '',
    r.status || 'Reserved',
    r.dateSent || '',
    r.docUrl || '',
    r.pdfUrl || '',
    tenantSigVal
  ];
}

function reservationRowToRecord(row, sheetRowNumber, sigIdx) {
  const canonicalProp = normalizePropertyKey(row[16] || 'ECO 888') || 'ECO 888';
  const totalAmt = toSafeNumber(row[31]);
  const totalPaid = toSafeNumber(row[32]);
  const moveInBal = row[33] !== '' && row[33] !== undefined
    ? toSafeNumber(row[33])
    : Math.max(0, totalAmt - totalPaid);
  const resolvedSigIdx = (typeof sigIdx === 'number' && sigIdx >= 0) ? sigIdx : 43;
  const tenantSig = String(row[resolvedSigIdx] || '').trim();
  const statusStr = String(row[39] || 'Reserved');

  return {
    id: row[0] ? String(row[0]) : ('RES-ROW-' + sheetRowNumber),
    sheetRow: sheetRowNumber,
    tab: 'RESERVATION',
    controlNumber: String(row[0] || ''),
    fullName: String(row[1] || ''),
    age: String(row[2] || ''),
    gender: String(row[3] || 'MALE'),
    company: String(row[4] || ''),
    position: String(row[5] || ''),
    validIdPresented: String(row[6] || ''),
    idFileUrl: String(row[7] || ''),
    contactNumber: String(row[8] || ''),
    email: String(row[9] || ''),
    messengerAccount: String(row[10] || ''),
    vehiclePlateNumber: String(row[11] || ''),
    declaredOccupants: String(row[12] || '1'),
    daysBeforeMoveIn: row[13] === '' ? '' : Number(row[13]),
    targetMoveInDate: formatCellAsIsoDate(row[14]),
    unitNumberType: String(row[15] || ''),
    property: canonicalProp,
    propertyAddress: resolvePropertyAddress(canonicalProp),
    monthlyRentalRate: toSafeNumber(row[17]),
    reservationFee: toSafeNumber(row[18]),
    reservationNonRefundableOn: formatCellAsIsoDate(row[19]),
    adminFee: toSafeNumber(row[20]),
    subjectToOccupancy: String(row[21] || 'NO'),
    occupancySupportFee: toSafeNumber(row[22]),
    oneMonthAdvanceAmount: toSafeNumber(row[23]),
    advanceNonRefundableOn: formatCellAsIsoDate(row[24]),
    firstSecDepositAmount: toSafeNumber(row[25]),
    firstSecNonRefundableOn: formatCellAsIsoDate(row[26]),
    secondSecDepositAmount: toSafeNumber(row[27]),
    secondDepositNonRefundableOn: formatCellAsIsoDate(row[28]),
    addonsItemsSummary: String(row[29] || ''),
    addonsTotalAmount: toSafeNumber(row[30]),
    totalAmount: totalAmt,
    totalAmountPaid: totalPaid,
    remainingBalanceMoveIn: moveInBal,
    remainingBalancePaymentDate: formatCellAsIsoDate(row[34]),
    oneMonthAdvancePaymentDate: formatCellAsIsoDate(row[35]),
    firstSecDepositPaymentDate: formatCellAsIsoDate(row[36]),
    secondSecDepositPaymentDate: formatCellAsIsoDate(row[37]),
    authorizedRepresentative: String(row[38] || ''),
    status: statusStr,
    dateSent: formatCellAsIsoDate(row[40]),
    docUrl: String(row[41] || ''),
    pdfUrl: String(row[42] || ''),
    tenantSignature: tenantSig,
    'TENANT SIGNATURE': tenantSig,
    tenantSigned: Boolean(tenantSig) || statusStr.trim().toLowerCase() === 'signed'
  };
}

function renewalRecordToRow(r) {
  const prop = normalizePropertyKey(r.property || 'ECO 888') || 'ECO 888';
  const resolvedAddr = resolvePropertyAddress(prop, r.propertyAddress || r.propertyLoc);
  const ts = r.timestamp || Utilities.formatDate(new Date(), 'GMT+8', 'M/d/yyyy HH:mm:ss');
  const tenantSigVal = getRawTenantSignature(r);
  return [
    ts,                                                                     // 0: Timestamp
    r.fullName || '',                                                       // 1: FULLNAME
    r.unitNo || '',                                                         // 2: Unit No.:
    prop,                                                                   // 3: Property:
    resolvedAddr,                                                           // 4: Property Address:
    firstPositiveNumber(r.rentalAmount, r.rate, r.monthlyRentalRate),       // 5: Rental Amount:
    r.leaseExpiration || '',                                                // 6: Lease Expiration:
    r.renewalOptions || '',                                                 // 7: Renewal Options:
    r.startExtendedContract || '',                                          // 8: Start of Extended Contract:
    r.endExtendedContract || '',                                            // 9: End of Extended Contract:
    r.representative || r.propertyRep || '',                                // 10: Representative:
    r.dateSigned || '',                                                     // 11: Date Signed:
    r.email || '',                                                          // 12: Email Address:
    r.subjectToOccupancy || 'NO',                                           // 13: SUBJECT TO OCCUPANCY SUPPORT?:
    firstPositiveNumber(r.occupancySupportFee, r.occupancyFee),             // 14: OCCUPANCY SUPPORT FEE:
    r.remarks || '',                                                        // 15: REMARKS
    r.controlNumber || r.id || '',                                          // 16: CONTROL NUMBER
    r.status || 'Pending',                                                  // 17: STATUS
    r.dateSent || '',                                                       // 18: DATE SENT
    r.docUrl || '',                                                         // 19: DOC LINK
    r.pdfUrl || '',                                                         // 20: PDF LINK
    r.folderUrl || '',                                                      // 21: TENANT FOLDER LINK
    tenantSigVal                                                            // 22: TENANT SIGNATURE
  ];
}

function renewalRowToRecord(row, sheetRowNumber, sigIdx) {
  const prop = normalizePropertyKey(row[3] || 'ECO 888') || 'ECO 888';
  const ctrlNo = String(row[16] || '');
  const resolvedAddr = resolvePropertyAddress(prop, row[4]);
  const resolvedSigIdx = (typeof sigIdx === 'number' && sigIdx >= 0) ? sigIdx : 22;
  const tenantSig = String(row[resolvedSigIdx] || '').trim();
  const statusStr = String(row[17] || 'Pending');
  return {
    id: ctrlNo ? ctrlNo : ('REN-ROW-' + sheetRowNumber),
    sheetRow: sheetRowNumber,
    tab: 'RENEWAL',
    timestamp: row[0] instanceof Date
      ? Utilities.formatDate(row[0], 'GMT+8', 'M/d/yyyy HH:mm:ss')
      : String(row[0] || ''),
    fullName: String(row[1] || ''),
    unitNo: String(row[2] || ''),
    property: prop,
    propertyAddress: resolvedAddr,
    propertyLoc: resolvedAddr,
    rentalAmount: toSafeNumber(row[5]),
    leaseExpiration: formatCellAsIsoDate(row[6]),
    renewalOptions: String(row[7] || ''),
    startExtendedContract: formatCellAsIsoDate(row[8]),
    endExtendedContract: formatCellAsIsoDate(row[9]),
    representative: String(row[10] || ''),
    propertyRep: String(row[10] || ''),
    dateSigned: formatCellAsIsoDate(row[11]),
    email: String(row[12] || ''),
    subjectToOccupancy: String(row[13] || 'NO'),
    occupancySupportFee: toSafeNumber(row[14]),
    remarks: String(row[15] || ''),
    controlNumber: ctrlNo,
    status: statusStr,
    dateSent: formatCellAsIsoDate(row[18]),
    docUrl: String(row[19] || ''),
    pdfUrl: String(row[20] || ''),
    folderUrl: String(row[21] || ''),
    tenantSignature: tenantSig,
    'TENANT SIGNATURE': tenantSig,
    tenantSigned: Boolean(tenantSig) || statusStr.trim().toLowerCase() === 'signed'
  };
}

function handleGetAllContracts() {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const result = {};

  const resSheet = getOrCreateTabSheet(ss, 'RESERVATION', true);
  const resLastRow = resSheet.getLastRow();
  if (resLastRow <= 1) {
    result['RESERVATION'] = [];
  } else {
    const resSigCol = findColumnIndexByHeader(resSheet, 'TENANT SIGNATURE', RESERVATION_HEADERS.length);
    const resReadCols = Math.max(RESERVATION_HEADERS.length, resSigCol);
    const resValues = resSheet.getRange(2, 1, resLastRow - 1, resReadCols).getValues();
    result['RESERVATION'] = resValues
      .map((row, i) => reservationRowToRecord(row, i + 2, resSigCol - 1))
      .filter(rec => rec.fullName.trim() !== '' || rec.unitNumberType.trim() !== '');
  }

  const renSheet = getOrCreateTabSheet(ss, 'RENEWAL', true);
  const renLastRow = renSheet.getLastRow();
  if (renLastRow <= 1) {
    result['RENEWAL'] = [];
  } else {
    const renSigCol = findColumnIndexByHeader(renSheet, 'TENANT SIGNATURE', RENEWAL_HEADERS.length);
    const renReadCols = Math.max(RENEWAL_HEADERS.length, renSigCol);
    const renValues = renSheet.getRange(2, 1, renLastRow - 1, renReadCols).getValues();
    result['RENEWAL'] = renValues
      .map((row, i) => renewalRowToRecord(row, i + 2, renSigCol - 1))
      .filter(rec => rec.fullName.trim() !== '' || rec.unitNo.trim() !== '');
  }

  ACTIVE_PROPERTY_TABS.forEach(prop => {
    const sheet = getOrCreateTabSheet(ss, prop, true);
    const lastRow = sheet.getLastRow();
    if (lastRow <= 1) {
      result[prop] = [];
      return;
    }
    const propSigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', SHEET_HEADERS.length);
    const propReadCols = Math.max(SHEET_HEADERS.length, propSigCol);
    const values = sheet.getRange(2, 1, lastRow - 1, propReadCols).getValues();
    result[prop] = values
      .map((row, i) => rowArrayToRecord(row, prop, i + 2, propSigCol - 1))
      .filter(rec => rec.fullName.trim() !== '' || rec.unitNo.trim() !== '');
  });

  return result;
}

function handleSaveContract(payload) {
  const ss = payload._ss || getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const rec = Object.assign({}, payload.record || payload);
  const tabUpper = String(payload.tab || rec.tab || '').toUpperCase().trim();
  const isRes = tabUpper === 'RESERVATION';
  const isRen = tabUpper === 'RENEWAL';

  const targetSheetName = isRes
    ? 'RESERVATION'
    : (isRen ? 'RENEWAL' : (normalizePropertyKey(rec.property || payload.property || 'ECO 888') || 'ECO 888'));
  const targetSheet = payload._sheet || getOrCreateTabSheet(ss, targetSheetName, Boolean(payload._skipValidationCheck));
  const existingRowNum = findTargetSheetRow(targetSheet, rec, isRes, isRen);

  if (existingRowNum >= 2 && (!rec.docUrl || !rec.pdfUrl)) {
    const docCol = findColumnIndexByHeader(targetSheet, isRes || isRen ? 'DOC LINK' : 'GOOGLE DOC LINK', isRes ? 42 : (isRen ? 20 : 56));
    const pdfCol = findColumnIndexByHeader(targetSheet, 'PDF LINK', isRes ? 43 : (isRen ? 21 : 55));
    if (!rec.docUrl && docCol > 0) {
      rec.docUrl = String(targetSheet.getRange(existingRowNum, docCol).getValue() || '').trim();
    }
    if (!rec.pdfUrl && pdfCol > 0) {
      rec.pdfUrl = String(targetSheet.getRange(existingRowNum, pdfCol).getValue() || '').trim();
    }
  }

  // Only resolve/stamp signature if not already resolved by a generator call
  if (!payload._skipSignatureStamp) {
    let sigAsset = null;
    const rawSig = getRawTenantSignature(rec);
    if (rawSig) {
      const folder = payload._tenantFolder || resolveTenantFolderForRecord(rec, rec.rootFolderId || payload.rootFolderId);
      sigAsset = resolveTenantSignatureAsset(rec, folder);
      rec['TENANT SIGNATURE'] = sigAsset.sheetValue;
      rec.tenantSignature = sigAsset.sheetValue;

      if ((sigAsset.imageBlob || sigAsset.textValue) && rec.docUrl) {
        try {
          const stampRes = stampTenantSignatureOnLinkedDocAndPdf(rec, sigAsset, folder);
          if (stampRes.pdfUrl) {
            rec.pdfUrl = stampRes.pdfUrl;
          }
        } catch (e) {
          Logger.log('Tenant signature doc/PDF stamp note: ' + e.message);
        }
      }
    }
  }

  if (isRes) {
    const sheet = targetSheet;
    const rowValues = reservationRecordToRow(rec);

    let targetRow = existingRowNum || findTargetSheetRow(sheet, rec, true, false);
    if (targetRow >= 2 && targetRow <= sheet.getLastRow()) {
      sheet.getRange(targetRow, 1, 1, RESERVATION_HEADERS.length).setValues([rowValues]);
    } else {
      targetRow = Math.max(sheet.getLastRow() + 1, 2);
      sheet.getRange(targetRow, 1, 1, RESERVATION_HEADERS.length).setValues([rowValues]);
    }

    const actualSigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', RESERVATION_HEADERS.length);
    if (actualSigCol > 0 && actualSigCol !== RESERVATION_HEADERS.length) {
      sheet.getRange(targetRow, RESERVATION_HEADERS.length).clearContent();
      sheet.getRange(targetRow, actualSigCol).setValue(rec['TENANT SIGNATURE'] || '');
    }

    sheet.getRange(targetRow, 18, 1, 2).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 21, 1, 1).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 23, 1, 2).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 26, 1, 1).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 28, 1, 1).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 31, 1, 4).setNumberFormat('#,##0.00');
    SpreadsheetApp.flush();

    return {
      sheetRow: targetRow,
      tenantSignature: rec.tenantSignature || '',
      'TENANT SIGNATURE': rec['TENANT SIGNATURE'] || '',
      docUrl: rec.docUrl || '',
      pdfUrl: rec.pdfUrl || ''
    };
  }

  if (isRen) {
    const sheet = targetSheet;
    const rowValues = renewalRecordToRow(rec);

    let targetRow = existingRowNum || findTargetSheetRow(sheet, rec, false, true);
    if (targetRow >= 2 && targetRow <= sheet.getLastRow()) {
      sheet.getRange(targetRow, 1, 1, RENEWAL_HEADERS.length).setValues([rowValues]);
    } else {
      targetRow = Math.max(sheet.getLastRow() + 1, 2);
      sheet.getRange(targetRow, 1, 1, RENEWAL_HEADERS.length).setValues([rowValues]);
    }

    const actualSigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', RENEWAL_HEADERS.length);
    if (actualSigCol > 0 && actualSigCol !== RENEWAL_HEADERS.length) {
      sheet.getRange(targetRow, RENEWAL_HEADERS.length).clearContent();
      sheet.getRange(targetRow, actualSigCol).setValue(rec['TENANT SIGNATURE'] || '');
    }

    sheet.getRange(targetRow, 6, 1, 1).setNumberFormat('#,##0.00');
    sheet.getRange(targetRow, 15, 1, 1).setNumberFormat('#,##0.00');
    SpreadsheetApp.flush();

    return {
      sheetRow: targetRow,
      tenantSignature: rec.tenantSignature || '',
      'TENANT SIGNATURE': rec['TENANT SIGNATURE'] || '',
      docUrl: rec.docUrl || '',
      pdfUrl: rec.pdfUrl || ''
    };
  }

  const sheet = targetSheet;
  const rowValues = recordToRowArray(rec);

  let targetRow = existingRowNum || findTargetSheetRow(sheet, rec, false, false);
  if (targetRow >= 2 && targetRow <= sheet.getLastRow()) {
    sheet.getRange(targetRow, 1, 1, SHEET_HEADERS.length).setValues([rowValues]);
  } else {
    targetRow = Math.max(sheet.getLastRow() + 1, 2);
    sheet.getRange(targetRow, 1, 1, SHEET_HEADERS.length).setValues([rowValues]);
  }

  const actualSigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', SHEET_HEADERS.length);
  if (actualSigCol > 0 && actualSigCol !== SHEET_HEADERS.length) {
    sheet.getRange(targetRow, SHEET_HEADERS.length).clearContent();
    sheet.getRange(targetRow, actualSigCol).setValue(rec['TENANT SIGNATURE'] || '');
  }

  sheet.getRange(targetRow, 8, 1, 2).setNumberFormat('#,##0.00');
  sheet.getRange(targetRow, 11, 1, 1).setNumberFormat('#,##0.00');
  applyTenantStatusDropdownValidation(sheet, targetRow, 1);
  SpreadsheetApp.flush();

  return {
    sheetRow: targetRow,
    tenantSignature: rec.tenantSignature || '',
    'TENANT SIGNATURE': rec['TENANT SIGNATURE'] || '',
    docUrl: rec.docUrl || '',
    pdfUrl: rec.pdfUrl || ''
  };
}

function handleTransferRenewalToLease(payload) {
  if (!payload || typeof payload !== 'object') {
    throw new Error('Missing request payload in handleTransferRenewalToLease.');
  }

  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const rec = (payload.record && typeof payload.record === 'object') ? payload.record : payload;

  const targetProp = normalizePropertyKey(rec.property || payload.property || 'ECO 888') || 'ECO 888';
  if (targetProp === 'RESERVATION' || targetProp === 'RENEWAL') {
    throw new Error('Invalid destination property sheet: ' + targetProp);
  }

  const fullName = String(rec.fullName || '').trim();
  const unitNo = String(rec.unitNo || '').trim();
  if (!fullName) {
    throw new Error('Client Fullname is required before transferring to a property sheet.');
  }

  const propSheet = getOrCreateTabSheet(ss, targetProp, true);
  let prevRecord = null;
  const lastRow = propSheet.getLastRow();
  if (lastRow > 1) {
    const propSigCol = findColumnIndexByHeader(propSheet, 'TENANT SIGNATURE', SHEET_HEADERS.length);
    const existingRows = propSheet.getRange(2, 1, lastRow - 1, Math.max(SHEET_HEADERS.length, propSigCol)).getValues();
    const normName = fullName.toLowerCase().replace(/\s+/g, ' ');
    const normUnit = unitNo.toLowerCase().replace(/\s+/g, ' ');
    for (let i = existingRows.length - 1; i >= 0; i--) {
      const rName = String(existingRows[i][3] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      const rUnit = String(existingRows[i][4] || '').trim().toLowerCase().replace(/\s+/g, ' ');
      if (rName === normName && (!normUnit || rUnit === normUnit)) {
        prevRecord = rowArrayToRecord(existingRows[i], targetProp, i + 2, propSigCol - 1);
        break;
      }
    }
  }

  const todayIso = Utilities.formatDate(new Date(), 'GMT+8', 'yyyy-MM-dd');
  const nowTime24 = Utilities.formatDate(new Date(), 'GMT+8', 'HH:mm');
  const rentalAmount = firstPositiveNumber(rec.rentalAmount, rec.rate, prevRecord ? prevRecord.rate : 0);
  const isSubjectOcc = String(rec.subjectToOccupancy || 'NO').toUpperCase() === 'YES';
  const occFee = isSubjectOcc
    ? firstPositiveNumber(rec.occupancySupportFee, rec.occupancyFee, prevRecord ? prevRecord.occupancyFee : 0)
    : 0;
  const inheritedSig = getRawTenantSignature(rec) || (prevRecord ? prevRecord.tenantSignature : '');

  const leaseRecord = Object.assign({}, prevRecord || {}, {
    sheetRow: null,
    controlNumber: '',
    timeIn: nowTime24,
    date: todayIso,
    fullName: fullName,
    unitNo: unitNo,
    stayType: (prevRecord && prevRecord.stayType) ? prevRecord.stayType : 'Monthly',
    terms: String(rec.renewalOptions || (prevRecord && prevRecord.terms) || '1 Year').trim(),
    rate: rentalAmount,
    rentalAmount: rentalAmount,
    securityDeposit: prevRecord ? toSafeNumber(prevRecord.securityDeposit) : 0,
    subjectToOccupancy: isSubjectOcc ? 'YES' : 'NO',
    occupancyFee: occFee,
    rentalStart: formatCellAsIsoDate(rec.startExtendedContract) || todayIso,
    rentalEnd: formatCellAsIsoDate(rec.endExtendedContract) || '',
    email: String(rec.email || (prevRecord && prevRecord.email) || '').trim(),
    dateSigned: formatCellAsIsoDate(rec.dateSigned) || todayIso,
    propertyRep: String(rec.representative || rec.propertyRep || (prevRecord && prevRecord.propertyRep) || '').trim(),
    status: 'Pending',
    dateSent: '',
    pdfUrl: '',
    docUrl: '',
    folderUrl: String(rec.folderUrl || (prevRecord && prevRecord.folderUrl) || '').trim(),
    tenantStatus: 'Renewal',
    tenantSignature: inheritedSig,
    'TENANT SIGNATURE': inheritedSig
  });

  const saveRes = handleSaveContract({
    tab: targetProp,
    property: targetProp,
    record: leaseRecord,
    _ss: ss,
    _sheet: propSheet,
    _skipValidationCheck: true,
    _skipSignatureStamp: true
  });

  if (rec.sheetRow) {
    const renSheet = getOrCreateTabSheet(ss, 'RENEWAL', true);
    const renRowNum = Number(rec.sheetRow);
    if (renRowNum >= 2 && renRowNum <= renSheet.getLastRow()) {
      const currentStatus = String(renSheet.getRange(renRowNum, 18).getValue() || '').trim();
      if (currentStatus.toUpperCase() !== 'SENT') {
        renSheet.getRange(renRowNum, 18).setValue('Transferred to Lease');
        SpreadsheetApp.flush();
      }
    }
  }

  return {
    transferred: true,
    targetProperty: targetProp,
    targetSheetRow: saveRes.sheetRow,
    inheritedProfile: Boolean(prevRecord)
  };
}

function handleDeleteContract(payload) {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const targetTab = normalizePropertyKey(payload.tab || payload.property || 'ECO 888') || 'ECO 888';
  const sheet = getOrCreateTabSheet(ss, targetTab, true);
  const targetRow = Number(payload.sheetRow);

  if (targetRow && targetRow >= 2 && targetRow <= sheet.getLastRow()) {
    sheet.deleteRow(targetRow);
    SpreadsheetApp.flush();
  }
  return { deleted: true };
}

function handleUpdateStatusAndDate(payload) {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const tabUpper = String(payload.tab || payload.property || '').toUpperCase().trim();
  const isRes = tabUpper === 'RESERVATION';
  const isRen = tabUpper === 'RENEWAL';
  const sheet = getOrCreateTabSheet(ss, isRes ? 'RESERVATION' : (isRen ? 'RENEWAL' : normalizePropertyKey(payload.property)), true);
  const targetRow = Number(payload.sheetRow);

  if (targetRow && targetRow >= 2 && targetRow <= sheet.getLastRow()) {
    if (isRes) {
      if (payload.status !== undefined) sheet.getRange(targetRow, 40).setValue(payload.status);
      if (payload.dateSent !== undefined) sheet.getRange(targetRow, 41).setValue(payload.dateSent);
    } else if (isRen) {
      if (payload.status !== undefined) sheet.getRange(targetRow, 18).setValue(payload.status);
      if (payload.dateSent !== undefined) sheet.getRange(targetRow, 19).setValue(payload.dateSent);
    } else {
      if (payload.status !== undefined) sheet.getRange(targetRow, 53).setValue(payload.status);
      if (payload.dateSent !== undefined) sheet.getRange(targetRow, 54).setValue(payload.dateSent);
    }
    SpreadsheetApp.flush();
  }
  return { updated: true };
}

function handleClearPropertyTab(payload) {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const targetTab = normalizePropertyKey(payload.tab || payload.property || 'ECO 888') || 'ECO 888';
  const sheet = getOrCreateTabSheet(ss, targetTab, true);
  const lastRow = sheet.getLastRow();
  if (lastRow > 1) {
    sheet.deleteRows(2, lastRow - 1);
    SpreadsheetApp.flush();
  }
  return { cleared: true };
}

function classifyLeaseTerm(term) {
  const s = String(term || '').toUpperCase().replace(/\s+/g, ' ').trim();
  if (!s) return 'longTerm';
  if (s.includes('TRIAL')) return 'trial';
  if (
    s === 'MONTHLY' ||
    s === 'M-M' ||
    s === 'MM' ||
    s.includes('MONTH TO MONTH') ||
    s.includes('MONTH-TO-MONTH') ||
    s.includes('WEEKLY') ||
    s.includes('DAILY')
  ) {
    return 'monthly';
  }
  const monthMatch = s.match(/\b(\d+)\s*MONTH/);
  if (monthMatch) {
    const months = parseInt(monthMatch[1], 10);
    return months < 4 ? 'monthly' : 'longTerm';
  }
  if (s.includes('YEAR') || s.includes('YR')) {
    return 'longTerm';
  }
  return 'longTerm';
}

function resolveTemplateId(propertyName, terms, subjectToOccupancy) {
  const key = normalizePropertyKey(propertyName);
  const entry = CONTRACT_TEMPLATES[key] || CONTRACT_TEMPLATES[String(propertyName || '').toUpperCase().trim()];
  if (!entry) throw new Error('No template configured for property: ' + propertyName);

  const tier = classifyLeaseTerm(terms);
  return entry[tier] || entry.longTerm;
}

function getOrCreateSubfolder(parentFolder, folderName) {
  const cleanName = String(folderName || 'Unknown').trim().replace(/[\/\\]/g, '-');
  const existing = parentFolder.getFoldersByName(cleanName);
  return existing.hasNext() ? existing.next() : parentFolder.createFolder(cleanName);
}

function extractAddonAmount(addonsArr, summaryStr, includeKeywords, excludeKeywords) {
  let sum = 0;
  const inc = (includeKeywords || []).map(k => k.toLowerCase());
  const exc = (excludeKeywords || []).map(k => k.toLowerCase());

  if (Array.isArray(addonsArr) && addonsArr.length > 0) {
    addonsArr.forEach(a => {
      const label = String(a.item || a.name || '').toLowerCase();
      const amt = toSafeNumber(a.amount);
      const matchesInc = inc.some(k => label.indexOf(k) !== -1);
      const matchesExc = exc.some(k => label.indexOf(k) !== -1);
      if (matchesInc && !matchesExc) sum += amt;
    });
    if (sum > 0) return sum;
  }

  if (summaryStr) {
    summaryStr.split('|').forEach(part => {
      const clean = part.trim();
      if (!clean) return;
      const colonIdx = clean.lastIndexOf(':');
      const label = (colonIdx > -1 ? clean.slice(0, colonIdx) : clean).toLowerCase();
      const amt = colonIdx > -1 ? toSafeNumber(clean.slice(colonIdx + 1)) : 0;
      const matchesInc = inc.some(k => label.indexOf(k) !== -1);
      const matchesExc = exc.some(k => label.indexOf(k) !== -1);
      if (matchesInc && !matchesExc) sum += amt;
    });
  }

  return sum;
}

function escapeRegexForDocFind(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function collectParagraphsRecursive(container) {
  const results = [];
  if (!container || typeof container.getNumChildren !== 'function') return results;

  const num = container.getNumChildren();
  for (let i = 0; i < num; i++) {
    const child = container.getChild(i);
    const type = child.getType();
    if (type === DocumentApp.ElementType.PARAGRAPH) {
      results.push(child.asParagraph());
    } else if (type === DocumentApp.ElementType.LIST_ITEM) {
      results.push(child.asListItem());
    } else if (type === DocumentApp.ElementType.TABLE) {
      const tbl = child.asTable();
      for (let r = 0; r < tbl.getNumRows(); r++) {
        const row = tbl.getRow(r);
        for (let c = 0; c < row.getNumCells(); c++) {
          const cellParas = collectParagraphsRecursive(row.getCell(c));
          for (let p = 0; p < cellParas.length; p++) results.push(cellParas[p]);
        }
      }
    }
  }
  return results;
}

function collectTextElementsRecursive(element, out) {
  if (!element) return;
  if (element.getType() === DocumentApp.ElementType.TEXT) {
    out.push(element.asText());
    return;
  }
  if (typeof element.getNumChildren === 'function') {
    const n = element.getNumChildren();
    for (let i = 0; i < n; i++) {
      collectTextElementsRecursive(element.getChild(i), out);
    }
  }
}

/**
 * High-speed single-pass placeholder replacement across paragraphs & split text runs.
 * Scans the document tree ONCE instead of once per placeholder key.
 */
function replaceAllPlaceholdersInContainer(container, templateData, amountKeys) {
  if (!container) return;

  const amountSet = {};
  for (let a = 0; a < amountKeys.length; a++) {
    amountSet[amountKeys[a].toLowerCase()] = true;
  }

  const lookupMap = {};
  for (const key in templateData) {
    const kLower = key.toLowerCase();
    const isAmountKey = Boolean(amountSet[kLower]);
    const rawVal = templateData[key];
    const hasVal = rawVal !== undefined && rawVal !== null && String(rawVal).trim() !== '';
    lookupMap[kLower] = hasVal ? String(rawVal) : (isAmountKey ? '0' : 'N/A');
  }

  // Fast native regex pass for contiguous placeholders whose keys actually appear in text
  const containerText = container.getText();
  if (!containerText || containerText.indexOf('{{') === -1) return;

  const paragraphs = collectParagraphsRecursive(container);
  const tagRegex = /\{\{\s*([^{}]+?)\s*\}\}/g;

  for (let p = 0; p < paragraphs.length; p++) {
    const para = paragraphs[p];
    const fullText = para.getText();
    if (!fullText || fullText.indexOf('{{') === -1) continue;

    const textElements = [];
    collectTextElementsRecursive(para, textElements);
    if (textElements.length === 0) continue;

    let combined = '';
    const map = [];
    for (let t = 0; t < textElements.length; t++) {
      const str = textElements[t].getText();
      for (let i = 0; i < str.length; i++) {
        map.push({ el: textElements[t], indexInEl: i });
      }
      combined += str;
    }

    // Collect all matches in this paragraph that exist in lookupMap, then replace right-to-left
    const matches = [];
    tagRegex.lastIndex = 0;
    let m;
    while ((m = tagRegex.exec(combined)) !== null) {
      const rawKey = m[1].trim().toLowerCase();
      if (Object.prototype.hasOwnProperty.call(lookupMap, rawKey)) {
        matches.push({
          start: m.index,
          end: m.index + m[0].length,
          replacement: lookupMap[rawKey]
        });
      }
    }

    if (matches.length === 0) continue;

    for (let idx = matches.length - 1; idx >= 0; idx--) {
      const item = matches[idx];
      const repl = item.replacement;
      let replacedFirst = false;

      for (let pos = item.start; pos < item.end; pos++) {
        const slot = map[pos];
        if (!slot) continue;
        const elText = slot.el.getText();
        if (!replacedFirst) {
          slot.el.setText(
            elText.slice(0, slot.indexInEl) +
            repl +
            elText.slice(slot.indexInEl + 1)
          );
          const delta = repl.length - 1;
          for (let k = pos + 1; k < map.length; k++) {
            if (map[k] && map[k].el === slot.el && map[k].indexInEl > slot.indexInEl) {
              map[k].indexInEl += delta;
            }
          }
          replacedFirst = true;
        } else {
          slot.el.setText(
            elText.slice(0, slot.indexInEl) +
            elText.slice(slot.indexInEl + 1)
          );
          for (let k = pos + 1; k < map.length; k++) {
            if (map[k] && map[k].el === slot.el && map[k].indexInEl > slot.indexInEl) {
              map[k].indexInEl -= 1;
            }
          }
        }
      }
    }
  }
}

function replaceTextAcrossRuns(container, rawTag, replacementStr) {
  if (!container || !rawTag) return;
  const innerKey = rawTag.replace(/^\{\{|\}\}$/g, '').trim();
  const dataObj = {};
  dataObj[innerKey] = replacementStr;
  replaceAllPlaceholdersInContainer(container, dataObj, []);
}

function replaceAllPlaceholders(docOrBody, templateData, amountKeys) {
  if (docOrBody && typeof docOrBody.getBody === 'function') {
    replaceAllPlaceholdersInContainer(docOrBody.getBody(), templateData, amountKeys);
    replaceAllPlaceholdersInContainer(docOrBody.getHeader(), templateData, amountKeys);
    replaceAllPlaceholdersInContainer(docOrBody.getFooter(), templateData, amountKeys);
  } else {
    replaceAllPlaceholdersInContainer(docOrBody, templateData, amountKeys);
  }
}

function cleanupRemainingPlaceholders(doc) {
  const repSigToken = '___KEEP_REP_SIGNATURE___';
  const tenantSigToken = '___KEEP_TENANT_SIGNATURE___';
  const containers = [doc.getBody(), doc.getHeader(), doc.getFooter()].filter(Boolean);
  containers.forEach(c => {
    const txt = c.getText();
    if (!txt) return;
    if (txt.indexOf('{{') !== -1) {
      c.replaceText('\\{\\{\\s*RepSignature\\s*\\}\\}', repSigToken);
      c.replaceText('\\{\\{\\s*(TenantSignature|Tenant_Signature|TenantSig|ClientSignature|Signature)\\s*\\}\\}', tenantSigToken);
      c.replaceText('\\{\\{[^{}]+\\}\\}', 'N/A');
      c.replaceText(repSigToken, '{{RepSignature}}');
      c.replaceText(tenantSigToken, '{{TenantSignature}}');
    }
    if (txt.indexOf('.00.00') !== -1) {
      c.replaceText('\\.00\\.00', '.00');
    }
  });
}

function styleReservationTable(table) {
  for (let r = 0; r < table.getNumRows(); r++) {
    const row = table.getRow(r);
    for (let c = 0; c < row.getNumCells(); c++) {
      const cell = row.getCell(c);
      const para = cell.getChild(0).asParagraph();
      const txt = para.editAsText();
      txt.setFontSize(8.5);
      if (r === 0) {
        cell.setBackgroundColor('#0f766e');
        txt.setForegroundColor('#ffffff').setBold(true);
      } else {
        txt.setForegroundColor('#1e293b');
        if (c === 0) txt.setBold(true);
      }
    }
  }
}

// ============================================================
// 6. RESERVATION CONTRACT & PROMISSORY LETTER GENERATOR
// ============================================================
function handleGenerateReservationContract(payload) {
  const data = payload.record || payload;
  const propName = normalizePropertyKey(data.property || 'ECO 888') || 'ECO 888';
  const propertyAddress = resolvePropertyAddress(propName, data.propertyAddress || data.propertyLoc);
  const unitLabel = String(data.unitNumberType || data.unitType || '').trim();

  const tenantFolder = resolveTenantFolderForRecord(data, data.rootFolderId || DEFAULT_ROOT_FOLDER_ID);
  const tenantSigAsset = resolveTenantSignatureAsset(data, tenantFolder);

  let uploadedIdUrl = data.idFileUrl || 'N/A';
  if (data.idAttachment && data.idAttachment.base64) {
    const blob = Utilities.newBlob(
      Utilities.base64Decode(data.idAttachment.base64),
      data.idAttachment.mimeType || 'application/octet-stream',
      `ReservationID_${data.fullName}_${data.idAttachment.fileName}`
    );
    uploadedIdUrl = tenantFolder.createFile(blob).getUrl();
  }

  const controlID = data.controlNumber || data.id || ('RES-' + new Date().getTime());
  const rawSignature = controlID + (data.fullName || 'Unknown') + SECRET_SALT;
  const signatureBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawSignature);
  const hash = signatureBytes
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2))
    .join('')
    .substring(0, 12)
    .toUpperCase();

  const monthlyRate = firstPositiveNumber(data.monthlyRentalRate, data.rentalAmount, data.RentalAmount, data.rate);
  const reservationFee = toSafeNumber(data.reservationFee);
  const adminFee = toSafeNumber(data.adminFee);
  const occSupportFee = toSafeNumber(data.occupancySupportFee);
  const oneMonthAdv = firstPositiveNumber(data.oneMonthAdvanceAmount, data.advanceAmount, monthlyRate);
  const firstSecDep = toSafeNumber(data.firstSecDepositAmount);
  const secondSecDep = toSafeNumber(data.secondSecDepositAmount);
  const totalSecDep = firstSecDep + secondSecDep;
  const addonsTotal = toSafeNumber(data.addonsTotalAmount);

  const addonsList = Array.isArray(data.addons) ? data.addons : [];
  const summaryStr = String(data.addonsItemsSummary || '');
  const acAmt = extractAddonAmount(addonsList, summaryStr, ['ac', 'aircon', 'air con']);
  const bfAmt = extractAddonAmount(addonsList, summaryStr, ['bedframe', 'bed frame']);
  const foamAmt = extractAddonAmount(addonsList, summaryStr, ['foam', 'mattress']);
  const othersAmt = extractAddonAmount(
    addonsList,
    summaryStr,
    ['other', 'pillow', 'parking', 'blanket', 'linen'],
    ['ac', 'aircon', 'air con', 'bedframe', 'bed frame', 'foam', 'mattress']
  );

  const totalPayableValue = oneMonthAdv + totalSecDep + addonsTotal + occSupportFee;
  const totalAmount = totalPayableValue;
  const totalPaid = firstPositiveNumber(data.totalAmountPaid, reservationFee);
  const remainingBalance = Math.max(0, totalAmount - totalPaid);
  const isFullyPaid = (totalPaid >= totalPayableValue && totalPayableValue > 0);

  const baseAdvanceCalc = Math.max(0, oneMonthAdv + occSupportFee - reservationFee);
  const promAdvance = isFullyPaid ? 0 : baseAdvanceCalc;
  const prom1stDeposit = isFullyPaid ? 0 : firstSecDep;
  const prom2ndDeposit = isFullyPaid ? 0 : secondSecDep;

  const sec1DateRaw = data.firstSecDepositPaymentDate || data.sec1Date || '';
  const sec2DateRaw = data.secondSecDepositPaymentDate || data.sec2Date || '';
  const advDateRaw = data.oneMonthAdvancePaymentDate || data.advDate || '';
  const remBalDateRaw = data.remainingBalancePaymentDate || data.remainingBalDate || '';

  const fmtWholePeso = (n) => Math.round(toSafeNumber(n)).toLocaleString('en-PH');
  const fmtPeso = (n) => toSafeNumber(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const docTitle = `${data.fullName}_${propName.replace(/\s+/g, '')}_Reservation_Agreement`;
  let doc;
  let copiedDocFile;

  let usedTemplate = false;
  if (RESERVATION_TEMPLATE_ID) {
    try {
      const templateFile = DriveApp.getFileById(RESERVATION_TEMPLATE_ID);
      copiedDocFile = templateFile.makeCopy(docTitle, tenantFolder);
      doc = DocumentApp.openById(copiedDocFile.getId());
      usedTemplate = true;
    } catch (e) {
      Logger.log('Reservation template open warning: ' + e.message);
    }
  }

  if (usedTemplate) {
    const body = doc.getBody();
    const todayFormatted = Utilities.formatDate(new Date(), 'GMT+8', 'MMMM d, yyyy');

    const templateData = {
      'Date': todayFormatted,
      'CurrentDate': Utilities.formatDate(new Date(), 'GMT+8', 'M/d/yyyy'),
      'CtrlNo': hash,
      'HashCode': hash,

      'Fullname': data.fullName,
      'LegalName': data.fullName,
      'Age': data.age,
      'Gender': data.gender,
      'CompanyName': data.company,
      'Company': data.company,
      'Position': data.position,
      'ValidID': data.validIdPresented,
      'IDType': data.validIdPresented,
      'IDLink': uploadedIdUrl,
      'ContactNo': data.contactNumber,
      'Email': data.email,
      'EmailAddr': data.email,
      'Messenger': data.messengerAccount,
      'FB_Mssgr': data.messengerAccount,
      'PlateNo': data.vehiclePlateNumber,
      'VehiclePlate': data.vehiclePlateNumber,
      'NoPax': data.declaredOccupants,
      'NumPer': data.declaredOccupants,
      'MoveIn': formatShortDate(data.targetMoveInDate),
      'targetMoveIn': formatShortDate(data.targetMoveInDate),
      'DaysToMoveIn': data.daysBeforeMoveIn,

      'UnitNo': unitLabel,
      'UnitType': unitLabel,
      'Property': propName,
      'Building': propName,
      'PropertyAddress': propertyAddress,
      'PropertyLoc': propertyAddress,
      'RentalAmount': fmtWholePeso(monthlyRate),
      'MonthlyRate': fmtWholePeso(monthlyRate),
      'MonthlyRental': fmtWholePeso(monthlyRate),
      'MonthlyRent': fmtWholePeso(monthlyRate),
      'RentAmount': fmtWholePeso(monthlyRate),
      'TotalRental': fmtWholePeso(monthlyRate),
      'Rate': fmtWholePeso(monthlyRate),
      'AdvanceAmount': fmtWholePeso(oneMonthAdv),
      'AdvancePaid': fmtWholePeso(oneMonthAdv),
      '1MonthAdvance': fmtWholePeso(oneMonthAdv),
      'TotalDep': fmtWholePeso(totalSecDep),
      'SecDep': fmtWholePeso(totalSecDep),
      'Deposit': fmtWholePeso(totalSecDep),
      'ReservationFee': fmtWholePeso(reservationFee),
      'AdminFee': fmtWholePeso(adminFee),
      'OccupancyFee': fmtWholePeso(occSupportFee),
      'SubjectOccupancy': data.subjectToOccupancy,

      'AddOns': summaryStr || 'None',
      'AddonsItems': summaryStr || 'None',
      'ACAmount': fmtWholePeso(acAmt),
      'BFAmount': fmtWholePeso(bfAmt),
      'FoamAmount': fmtWholePeso(foamAmt),
      'OthersAmount': fmtWholePeso(othersAmt),
      'AddOnsAmount': fmtWholePeso(addonsTotal),
      'AddonsTotal': fmtWholePeso(addonsTotal),

      'ToSettle': fmtWholePeso(totalAmount),
      'TotalSettle': fmtWholePeso(totalAmount),
      'TotalPayable': fmtWholePeso(totalAmount),
      'TotalAmount': fmtWholePeso(totalAmount),
      'AmountPaid': fmtWholePeso(totalPaid),
      'TotalPaid': fmtWholePeso(totalPaid),
      'AmountInWords': numberToWords(totalPaid),
      'RemainingRental': fmtWholePeso(remainingBalance),
      'balance': fmtWholePeso(remainingBalance),
      'moveInPayable': fmtWholePeso(remainingBalance),

      'overallAdvance': fmtWholePeso(promAdvance),
      'remainingAdvance': fmtWholePeso(promAdvance),
      'Advance': fmtWholePeso(promAdvance),
      '1stDeposit': fmtWholePeso(prom1stDeposit),
      '2ndDeposit': fmtWholePeso(prom2ndDeposit),

      'ReservationNoRefund': formatShortDate(data.reservationNonRefundableOn),
      'AdvanceNoRefund': formatShortDate(data.advanceNonRefundableOn),
      '1stSecNoRefund': formatShortDate(data.firstSecNonRefundableOn),
      '2ndSecNoRefund': formatShortDate(data.secondDepositNonRefundableOn),

      'RemainingBalanceDate': formatShortDate(remBalDateRaw),
      '1MonthAdvanceDate': formatShortDate(advDateRaw),
      '1stSecurityDate': formatShortDate(sec1DateRaw),
      '2ndSecurityDate': formatShortDate(sec2DateRaw),
      '1stDepositDate': formatShortDate(sec1DateRaw),
      '2ndDepositDate': formatShortDate(sec2DateRaw),

      'Representative': data.authorizedRepresentative,
      'Rep': data.authorizedRepresentative
    };

    const amountKeys = [
      'RentalAmount', 'MonthlyRate', 'MonthlyRental', 'MonthlyRent', 'RentAmount',
      'TotalRental', 'Rate', 'AdvanceAmount', 'AdvancePaid', '1MonthAdvance',
      'TotalDep', 'SecDep', 'Deposit', '1stDeposit', '2ndDeposit', 'ReservationFee', 'AdminFee',
      'OccupancyFee', 'ACAmount', 'BFAmount', 'FoamAmount', 'OthersAmount', 'AddOnsAmount',
      'AddonsTotal', 'ToSettle', 'TotalSettle', 'TotalPayable', 'TotalAmount', 'AmountPaid',
      'TotalPaid', 'RemainingRental', 'balance', 'moveInPayable', 'overallAdvance',
      'remainingAdvance', 'Advance'
    ];

    replaceAllPlaceholders(doc, templateData, amountKeys);
    insertBarcodeIntoBody(body, hash);

    if (data.autoInsertSignature !== false && data.authorizedRepresentative) {
      try {
        applyRepSignatureToBody(body, data.authorizedRepresentative);
      } catch (e) {
        Logger.log('Reservation signature warning: ' + e.message);
      }
    }

    if (tenantSigAsset.imageBlob || tenantSigAsset.textValue) {
      try {
        applyTenantSignatureToDoc(doc, tenantSigAsset);
      } catch (e) {
        Logger.log('Reservation tenant signature warning: ' + e.message);
      }
    }

    cleanupRemainingPlaceholders(doc);
    doc.saveAndClose();
  } else {
    doc = DocumentApp.create(docTitle);
    copiedDocFile = DriveApp.getFileById(doc.getId());
    copiedDocFile.moveTo(tenantFolder);

    const body = doc.getBody();
    body.setMarginTop(44).setMarginBottom(44).setMarginLeft(48).setMarginRight(48);

    const hdr = body.appendParagraph("EVE'S RESIDENCES — RESERVATION AGREEMENT & PROMISSORY NOTE");
    hdr.editAsText().setBold(true).setFontSize(13).setForegroundColor('#0f766e');

    const meta = body.appendParagraph(`Control No.: ${hash}   |   Date Issued: ${Utilities.formatDate(new Date(), 'GMT+8', 'MMMM d, yyyy')}`);
    meta.editAsText().setFontSize(9).setForegroundColor('#475569');

    body.appendParagraph('');
    const promTable = body.appendTable([
      ['Promissory Item', 'Balance Due (PHP)', 'Payable Date'],
      ['1 Month Advance Rent', `₱${fmtPeso(promAdvance)}`, formatShortDate(advDateRaw)],
      ['1st Security Deposit', `₱${fmtPeso(prom1stDeposit)}`, formatShortDate(sec1DateRaw)],
      ['2nd Security Deposit', `₱${fmtPeso(prom2ndDeposit)}`, formatShortDate(sec2DateRaw)]
    ]);
    styleReservationTable(promTable);

    doc.saveAndClose();
  }

  const pdfBlob = copiedDocFile.getAs('application/pdf').setName(`${docTitle}.pdf`);
  const pdfFile = tenantFolder.createFile(pdfBlob);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const folderUrl = tenantFolder.getUrl();
  const docUrl = copiedDocFile.getUrl();
  const pdfUrl = pdfFile.getUrl();

  const updatedRecord = Object.assign({}, data, {
    property: propName,
    propertyAddress: propertyAddress,
    controlNumber: hash,
    idFileUrl: uploadedIdUrl === 'N/A' ? (data.idFileUrl || '') : uploadedIdUrl,
    totalAmount: totalAmount,
    remainingBalanceMoveIn: remainingBalance,
    status: data.status === 'Reserved' ? 'Confirmed' : (data.status || 'Confirmed'),
    dateSent: data.dateSent || '',
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    folderUrl: folderUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue
  });

  const saveRes = handleSaveContract({
    tab: 'RESERVATION',
    record: updatedRecord,
    _skipSignatureStamp: true,
    _tenantFolder: tenantFolder
  });

  return {
    controlNumber: hash,
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    folderUrl: folderUrl,
    idUrl: updatedRecord.idFileUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue,
    sheetRow: saveRes.sheetRow
  };
}

// ============================================================
// 7. LEASE RENEWAL LETTER GENERATOR
// ============================================================
function handleGenerateRenewalContract(payload) {
  const data = payload.record || payload;
  const propName = normalizePropertyKey(data.property || 'ECO 888') || 'ECO 888';
  const unitLabel = String(data.unitNo || '').trim();
  const propertyAddress = resolvePropertyAddress(propName, data.propertyAddress || data.propertyLoc);

  const tenantFolder = resolveTenantFolderForRecord(data, data.rootFolderId || DEFAULT_ROOT_FOLDER_ID);
  const tenantSigAsset = resolveTenantSignatureAsset(data, tenantFolder);

  const controlID = data.controlNumber || data.id || ('REN-' + new Date().getTime());
  const rawSignature = controlID + (data.fullName || 'Unknown') + SECRET_SALT;
  const signatureBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawSignature);
  const hash = signatureBytes
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2))
    .join('')
    .substring(0, 12)
    .toUpperCase();

  const rentalAmount = firstPositiveNumber(data.rentalAmount, data.rate, data.RentalAmount, data.monthlyRentalRate);
  const isSubjectOcc = String(data.subjectToOccupancy || 'NO').toUpperCase() === 'YES';
  const occSupportFee = isSubjectOcc ? firstPositiveNumber(data.occupancySupportFee, data.occupancyFee) : 0;
  const totalRenewalSettle = rentalAmount + occSupportFee;
  const repName = data.representative || data.propertyRep || '';

  const startExtFormatted = formatShortDate(data.startExtendedContract);
  const endExtFormatted = formatShortDate(data.endExtendedContract);
  const optionBase = String(data.renewalOptions || '').trim();
  const renewalOptionText = (startExtFormatted !== 'N/A' || endExtFormatted !== 'N/A')
    ? `${optionBase}${optionBase ? ' — ' : ''}Extended Term: ${startExtFormatted} to ${endExtFormatted}`
    : (optionBase || 'N/A');

  const docTitle = `${data.fullName}_${propName.replace(/\s+/g, '')}_Lease_Renewal`;
  const templateFile = DriveApp.getFileById(RENEWAL_TEMPLATE_ID);
  const copiedDocFile = templateFile.makeCopy(docTitle, tenantFolder);
  const doc = DocumentApp.openById(copiedDocFile.getId());
  const body = doc.getBody();

  const fmtPeso = (n) => toSafeNumber(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  const templateData = {
    'CtrlNo': hash,
    'HashCode': hash,
    'Date': data.dateSigned ? formatShortDate(data.dateSigned) : Utilities.formatDate(new Date(), 'GMT+8', 'MMMM d, yyyy'),
    'DateSigned': formatShortDate(data.dateSigned),
    'LegalName': data.fullName,
    'Fullname': data.fullName,
    'EmailAddr': data.email,
    'Email': data.email,
    'Property': propName,
    'Building': propName,
    'PropertyAddress': propertyAddress,
    'PropertyLoc': propertyAddress,
    'UnitNo': unitLabel,
    'UnitType': unitLabel,
    'RentalAmount': fmtPeso(rentalAmount),
    'MonthlyRate': fmtPeso(rentalAmount),
    'MonthlyRental': fmtPeso(rentalAmount),
    'Rate': fmtPeso(rentalAmount),
    'AdvanceAmount': fmtPeso(rentalAmount),
    'ToSettle': fmtPeso(totalRenewalSettle),
    'TotalSettle': fmtPeso(totalRenewalSettle),
    'SubjectOccupancy': isSubjectOcc ? 'YES' : 'NO',
    'OccupancyFee': fmtPeso(occSupportFee),
    'Expiration': formatShortDate(data.leaseExpiration),
    'LeaseExpiration': formatShortDate(data.leaseExpiration),
    'RenewalOption': renewalOptionText,
    'RenewalOptions': optionBase || 'N/A',
    'StartExtended': startExtFormatted,
    'EndExtended': endExtFormatted,
    'Rep': repName,
    'Representative': repName,
    'Remarks': data.remarks || 'N/A'
  };

  replaceAllPlaceholders(doc, templateData, ['RentalAmount', 'MonthlyRate', 'MonthlyRental', 'Rate', 'AdvanceAmount', 'ToSettle', 'TotalSettle', 'OccupancyFee']);
  insertBarcodeIntoBody(body, hash);

  if (data.autoInsertSignature !== false && repName) {
    try {
      applyRepSignatureToBody(body, repName);
    } catch (e) {
      Logger.log('Renewal signature warning: ' + e.message);
    }
  }

  if (tenantSigAsset.imageBlob || tenantSigAsset.textValue) {
    try {
      applyTenantSignatureToDoc(doc, tenantSigAsset);
    } catch (e) {
      Logger.log('Renewal tenant signature warning: ' + e.message);
    }
  }

  cleanupRemainingPlaceholders(doc);
  doc.saveAndClose();

  const pdfBlob = copiedDocFile.getAs('application/pdf').setName(`${docTitle}.pdf`);
  const pdfFile = tenantFolder.createFile(pdfBlob);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const folderUrl = tenantFolder.getUrl();
  const docUrl = copiedDocFile.getUrl();
  const pdfUrl = pdfFile.getUrl();

  const updatedRecord = Object.assign({}, data, {
    timestamp: data.timestamp || Utilities.formatDate(new Date(), 'GMT+8', 'M/d/yyyy HH:mm:ss'),
    controlNumber: hash,
    property: propName,
    propertyAddress: propertyAddress,
    occupancySupportFee: occSupportFee,
    representative: repName,
    status: 'Generated',
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    folderUrl: folderUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue
  });

  const saveRes = handleSaveContract({
    tab: 'RENEWAL',
    record: updatedRecord,
    _skipSignatureStamp: true,
    _tenantFolder: tenantFolder
  });

  return {
    controlNumber: hash,
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    folderUrl: folderUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue,
    sheetRow: saveRes.sheetRow
  };
}

// ============================================================
// 8. NEW LEASE CONTRACT GENERATOR
// ============================================================
function handleGenerateSingleContract(payload) {
  const data = payload.record || payload;
  const rootFolderId = data.rootFolderId || DEFAULT_ROOT_FOLDER_ID;

  const propName = normalizePropertyKey(data.property || data.tab || 'ECO 888') || 'ECO 888';
  const propertyAddress = resolvePropertyAddress(propName, data.propertyAddress || data.propertyLoc);

  let existingRowRate = 0;
  let existingRowSecDep = 0;
  let existingRowOccFee = 0;
  let existingRowTenantSig = '';
  let existingRowFolderUrl = data.folderUrl || '';

  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const sheet = getOrCreateTabSheet(ss, propName, true);
  const resolvedRowNum = findTargetSheetRow(sheet, data, false, false);
  if (resolvedRowNum >= 2 && resolvedRowNum <= sheet.getLastRow()) {
    try {
      const propSigCol = findColumnIndexByHeader(sheet, 'TENANT SIGNATURE', SHEET_HEADERS.length);
      const rowVals = sheet.getRange(resolvedRowNum, 1, 1, Math.max(SHEET_HEADERS.length, propSigCol)).getValues()[0];
      existingRowRate = toSafeNumber(rowVals[7]);
      existingRowSecDep = toSafeNumber(rowVals[8]);
      existingRowOccFee = toSafeNumber(rowVals[10]);
      if (!existingRowFolderUrl) existingRowFolderUrl = String(rowVals[56] || '').trim();
      existingRowTenantSig = String(rowVals[propSigCol - 1] || '').trim();
    } catch (e) {
      Logger.log('Sheet row fallback read warning: ' + e.message);
    }
  }

  let resInfo = data.reservationInfo || null;
  if (!resInfo && !data.skipReservationFetch) {
    try {
      const fetched = fetchReservationFromExternalSheet(data.fullName, data.unitNo);
      if (fetched && fetched.matched) resInfo = fetched;
    } catch (e) {
      Logger.log('Reservation auto-fetch note: ' + e.message);
    }
  }

  const folderSeed = Object.assign({}, data, { folderUrl: existingRowFolderUrl, property: propName });
  const tenantFolder = resolveTenantFolderForRecord(folderSeed, rootFolderId);

  const mergedForSig = Object.assign({}, data, {
    tenantSignature: getRawTenantSignature(data) || existingRowTenantSig
  });
  const tenantSigAsset = resolveTenantSignatureAsset(mergedForSig, tenantFolder);

  let uploadedIdUrl = 'N/A';
  if (data.idAttachment && data.idAttachment.base64) {
    const decodedBytes = Utilities.base64Decode(data.idAttachment.base64);
    const idBlob = Utilities.newBlob(
      decodedBytes,
      data.idAttachment.mimeType || 'application/octet-stream',
      `ID_${data.fullName}_${data.idAttachment.fileName}`
    );
    uploadedIdUrl = tenantFolder.createFile(idBlob).getUrl();
  }

  const controlID = data.id || ('C-' + new Date().getTime());
  const rawSignature = controlID + (data.fullName || 'Unknown') + SECRET_SALT;
  const signatureBytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, rawSignature);
  const hash = signatureBytes
    .map(b => ('0' + (b < 0 ? b + 256 : b).toString(16)).slice(-2))
    .join('')
    .substring(0, 12)
    .toUpperCase();

  const rawRate = firstPositiveNumber(
    data.rate,
    data.rentalAmount,
    data.RentalAmount,
    data.monthlyRentalRate,
    existingRowRate,
    resInfo ? resInfo.monthlyRentalRate : 0
  );
  const rawSecDep = firstPositiveNumber(
    data.securityDeposit,
    existingRowSecDep,
    resInfo ? resInfo.firstSecDepositAmount : 0
  );
  const rawOccupancyFee = firstPositiveNumber(
    data.occupancyFee,
    data.occupancySupportFee,
    existingRowOccFee,
    resInfo ? resInfo.occupancySupportFee : 0
  );
  const reservationFee = resInfo ? toSafeNumber(resInfo.reservationFee) : 0;
  const resolvedTenantStatus = normalizeTenantStatus(data.tenantStatus || data.contractType || data.statusType);

  const addonsArr = Array.isArray(data.addons) ? data.addons : [];
  const addonsItemsRaw = data.addonsItemsSummary ||
    data.addonsItems ||
    (addonsArr.length > 0 ? addonsArr.map(a => `${a.item}: ${a.amount}`).join(' | ') : '') ||
    (resInfo ? (resInfo.addonsItemsSummary || '') : '');
  const addonsAmountRaw = firstPositiveNumber(
    data.addonsTotalAmount,
    data.addonsAmount,
    resInfo ? resInfo.addonsTotalAmount : 0
  );

  const rawTotalAdv = rawRate + rawOccupancyFee;
  const calculatedTotal = rawRate + rawSecDep + rawOccupancyFee + addonsAmountRaw;

  let dueDateDay = 'N/A';
  let day20Formatted = 'N/A';
  if (data.rentalStart) {
    const startObj = parseIsoDate(data.rentalStart);
    if (startObj) {
      const d20 = new Date(startObj);
      d20.setDate(d20.getDate() + 20);
      day20Formatted = Utilities.formatDate(d20, 'GMT+8', 'M/d/yyyy');

      const dayNum = startObj.getDate();
      const suffix = (dayNum % 10 === 1 && dayNum !== 11) ? 'st' :
                     (dayNum % 10 === 2 && dayNum !== 12) ? 'nd' :
                     (dayNum % 10 === 3 && dayNum !== 13) ? 'rd' : 'th';
      dueDateDay = `Every ${dayNum}${suffix} of the month`;
    }
  }

  const templateId = resolveTemplateId(propName, data.terms, data.subjectToOccupancy);
  const templateFile = DriveApp.getFileById(templateId);
  const docTitle = `${data.fullName}_${propName.replace(/\s+/g, '')}_Contract`;
  const copiedDocFile = templateFile.makeCopy(docTitle, tenantFolder);
  const doc = DocumentApp.openById(copiedDocFile.getId());
  const body = doc.getBody();
  const chk = data.checklist || {};

  const fmtWhole = (n) => Math.round(toSafeNumber(n)).toLocaleString('en-PH');

  const templateData = {
    'LegalName': data.fullName,
    'Fullname': data.fullName,
    'Property': propName,
    'Building': propName,
    'PropertyAddress': propertyAddress,
    'PropertyLoc': propertyAddress,
    'UnitNo': data.unitNo,
    'UnitType': data.unitNo,
    'TimeIn': formatTime12Hour(data.timeIn),
    'Date': formatShortDate(data.date),
    'Day20': day20Formatted,
    'StayType': data.stayType,
    'Terms': data.terms,
    'TenantStatus': resolvedTenantStatus,
    'ContractStatus': resolvedTenantStatus,
    'RentalStart': formatShortDate(data.rentalStart),
    'RentalEnd': formatShortDate(data.rentalEnd),
    'DateSigned': formatShortDate(data.dateSigned),
    'CurrentDate': Utilities.formatDate(new Date(), 'GMT+8', 'M/d/yyyy'),
    'Rep': data.propertyRep,
    'HashCode': hash,
    'CtrlNo': hash,

    'LastName': data.lastName,
    'FirstName': data.firstName,
    'MiddleName': data.middleName,
    'ContactNo': data.contactNumber,
    'MobileNum': data.mobileNumber || data.contactNumber,
    'EmailAddr': data.email,
    'FB_Mssgr': data.fbMessenger,
    'Age': data.age,
    'Gender': data.gender,
    'Nationality': data.nationality,
    'Religion': data.religion,
    'CivilStatus': data.civilStatus,
    'PermAddress': data.permanentAddress,
    'RecAddress': data.recentAddress || data.permanentAddress,
    'Company': data.company,
    'Status': data.workStatus,
    'Position': data.position,
    'CompAddr': data.companyAddress,
    'CompTel': data.companyTel,
    'CompEmail': data.companyEmail,
    'CompMssgr': data.companyMessenger,
    'MarketingSrc': data.marketingSource,

    'EC1_Name': data.ec1Name,
    'EC1_Tel': data.ec1Phone,
    'EC1_Email': data.ec1Email,
    'EC1_Mssgr': data.ec1Messenger,
    'EC2_Name': data.ec2Name,
    'EC2_Tel': data.ec2Phone,
    'EC2_Email': data.ec2Email,
    'EC2_Mssgr': data.ec2Messenger,

    'AddOns': addonsItemsRaw || 'None',
    'AddonsItems': addonsItemsRaw || 'None',
    'AddOnsAmount': fmtWhole(addonsAmountRaw),
    'AddonsTotal': fmtWhole(addonsAmountRaw),

    'Rate': fmtWhole(rawRate),
    'RentalAmount': fmtWhole(rawRate),
    'MonthlyRate': fmtWhole(rawRate),
    'MonthlyRental': fmtWhole(rawRate),
    'MonthlyRent': fmtWhole(rawRate),
    'RentAmount': fmtWhole(rawRate),
    'TotalRental': fmtWhole(rawRate),
    'RentalInWords': numberToWords(rawRate),
    'AdvanceAmount': fmtWhole(rawRate),
    'AdvancePayment': fmtWhole(rawTotalAdv),
    'AdvancePaymentInWords': numberToWords(rawTotalAdv),
    'SecDep': fmtWhole(rawSecDep),
    'SecDepInWords': numberToWords(rawSecDep),
    'TotalDep': fmtWhole(rawSecDep),
    'SubjectOccupancy': data.subjectToOccupancy,
    'OccupancyFee': fmtWhole(rawOccupancyFee),
    'ToSettle': fmtWhole(calculatedTotal),
    'TotalSettle': fmtWhole(calculatedTotal),
    'AmountInWords': numberToWords(calculatedTotal),
    'DueDate': dueDateDay,

    'ReservationFee': reservationFee ? fmtWhole(reservationFee) : '0',
    'ReservationNoRefund': resInfo ? formatShortDate(resInfo.reservNonRefundableOn) : 'N/A',
    'ReservNonRefundableOn': resInfo ? formatShortDate(resInfo.reservNonRefundableOn) : 'N/A',
    '1stDeposit': fmtWhole(rawSecDep),
    '1stSecNoRefund': resInfo ? formatShortDate(resInfo.sec1NonRefundableOn) : 'N/A',
    'DepositNonRefundOn': resInfo ? formatShortDate(resInfo.sec1NonRefundableOn) : 'N/A',
    'remainingAdvance': fmtWhole(Math.max(0, rawRate + rawOccupancyFee - reservationFee)),
    '1MonthAdvanceDate': resInfo && resInfo.advancePaymentDate ? formatShortDate(resInfo.advancePaymentDate) : formatShortDate(data.rentalStart),
    'moveInPayable': fmtWhole(calculatedTotal),
    'DaysToMoveIn': resInfo && resInfo.daysBeforeMoveIn !== '' ? String(resInfo.daysBeforeMoveIn) : 'N/A',
    'MoveInDate': resInfo && resInfo.daysBeforeMoveIn !== '' ? String(resInfo.daysBeforeMoveIn) : 'N/A',
    'targetMoveIn': resInfo ? formatShortDate(resInfo.targetMoveInDate) : 'N/A',
    'total': fmtWhole(calculatedTotal),
    'balance': fmtWhole(Math.max(0, calculatedTotal - reservationFee)),

    'Switches': chk.Switches,
    'SwitchesCom': chk.SwitchesCom,
    'Sockets': chk.Sockets,
    'SocketsCom': chk.SocketsCom,
    'Cabinet': chk.Cabinet,
    'CabinetCom': chk.CabinetCom,
    'Lavatory': chk.Lavatory,
    'LavatoryCom': chk.LavatoryCom,
    'LightBulb': chk.LightBulb,
    'LightBulbCom': chk.LightBulbCom,
    'Faucets': chk.Faucets,
    'FaucetsCom': chk.FaucetsCom,
    'ShowerHead': chk.ShowerHead,
    'ShowerHeadCom': chk.ShowerHeadCom,
    'ToiletFlush': chk.ToiletFlush,
    'ToiletFlushCom': chk.ToiletFlushCom,
    'ToiletBowl': chk.ToiletBowl,
    'ToiletBowlCom': chk.ToiletBowlCom,
    'KitchenSink': chk.KitchenSink,
    'KitchenSinkCom': chk.KitchenSinkCom,
    'WallPaint': chk.WallPaint,
    'WallPaintCom': chk.WallPaintCom,
    'Optional': chk.Optional,
    'OptionalCom': chk.OptionalCom,
    'Windows': chk.Windows,
    'WindowsCom': chk.WindowsCom,

    'NumPer': data.numPersons,
    'Water': data.waterReading,
    'Electric': data.electricReading,
    'AvailFrom': formatShortDate(data.availmentFrom),
    'AvailTo': formatShortDate(data.availmentTo),
    'Items': data.items,
    'IDType': data.idType,
    'IDLink': uploadedIdUrl
  };

  const amountKeys = [
    'Rate', 'RentalAmount', 'MonthlyRate', 'MonthlyRental', 'MonthlyRent', 'RentAmount',
    'TotalRental', 'AdvanceAmount', 'AdvancePayment',
    'SecDep', 'TotalDep', 'OccupancyFee', 'ToSettle', 'TotalSettle',
    'AddOnsAmount', 'AddonsTotal', 'ReservationFee', '1stDeposit',
    'remainingAdvance', 'moveInPayable', 'total', 'balance'
  ];

  replaceAllPlaceholders(doc, templateData, amountKeys);
  insertBarcodeIntoBody(body, hash);

  if (data.autoInsertSignature !== false && data.propertyRep) {
    try {
      applyRepSignatureToBody(body, data.propertyRep);
    } catch (e) {
      Logger.log('Signature auto-insert note: ' + e.message);
    }
  }

  if (tenantSigAsset.imageBlob || tenantSigAsset.textValue) {
    try {
      applyTenantSignatureToDoc(doc, tenantSigAsset);
    } catch (e) {
      Logger.log('Tenant signature auto-insert note: ' + e.message);
    }
  }

  cleanupRemainingPlaceholders(doc);
  doc.saveAndClose();

  const pdfBlob = copiedDocFile.getAs('application/pdf').setName(`${docTitle}.pdf`);
  const pdfFile = tenantFolder.createFile(pdfBlob);
  pdfFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);

  const folderUrl = tenantFolder.getUrl();
  const docUrl = copiedDocFile.getUrl();
  const pdfUrl = pdfFile.getUrl();

  const updatedRecord = Object.assign({}, data, {
    sheetRow: resolvedRowNum || data.sheetRow,
    property: propName,
    propertyAddress: propertyAddress,
    rate: rawRate,
    rentalAmount: rawRate,
    securityDeposit: rawSecDep,
    occupancyFee: rawOccupancyFee,
    controlNumber: hash,
    tenantStatus: resolvedTenantStatus,
    status: 'Generated',
    pdfUrl: pdfUrl,
    docUrl: docUrl,
    folderUrl: folderUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue
  });

  const saveRes = handleSaveContract({
    record: updatedRecord,
    _ss: ss,
    _sheet: sheet,
    _skipValidationCheck: true,
    _skipSignatureStamp: true,
    _tenantFolder: tenantFolder
  });

  return {
    controlNumber: hash,
    tenantStatus: resolvedTenantStatus,
    folderUrl: folderUrl,
    docUrl: docUrl,
    pdfUrl: pdfUrl,
    idUrl: uploadedIdUrl,
    tenantSignature: tenantSigAsset.sheetValue,
    'TENANT SIGNATURE': tenantSigAsset.sheetValue,
    sheetRow: saveRes.sheetRow
  };
}

function handleExportSpreadsheetToDrive(payload) {
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const dataByProp = payload.contractsByProperty || {};

  Object.keys(dataByProp).forEach(tabName => {
    const rows = Array.isArray(dataByProp[tabName]) ? dataByProp[tabName] : [];
    const sheet = getOrCreateTabSheet(ss, tabName, true);
    rows.forEach(rec => {
      if (tabName !== 'RESERVATION' && tabName !== 'RENEWAL') rec.property = normalizePropertyKey(tabName);
      handleSaveContract({
        tab: tabName,
        record: rec,
        _ss: ss,
        _sheet: sheet,
        _skipValidationCheck: true
      });
    });
  });

  return {
    fileName: ss.getName(),
    sheetId: ss.getId(),
    sheetUrl: ss.getUrl()
  };
}

function handleUploadReservationId(payload) {
  const att = payload.idAttachment;
  if (!att || !att.base64) return { idUrl: '' };
  const rootFolder = DriveApp.getFolderById(DEFAULT_ROOT_FOLDER_ID);
  const propFolder = getOrCreateSubfolder(rootFolder, normalizePropertyKey(payload.property) || 'RESERVATION');
  const tenantFolder = getOrCreateSubfolder(
    propFolder,
    `${payload.fullName || 'Client'}${payload.unitNo ? ' - ' + payload.unitNo : ''}`
  );
  const blob = Utilities.newBlob(
    Utilities.base64Decode(att.base64),
    att.mimeType || 'application/octet-stream',
    `ReservationID_${payload.fullName || 'Client'}_${att.fileName}`
  );
  const fileUrl = tenantFolder.createFile(blob).getUrl();
  return { idUrl: fileUrl };
}

function masterSearch(hashToFind) {
  if (!hashToFind) return { valid: false, error: 'No code provided' };
  const ss = getCachedSpreadsheet(MASTER_SPREADSHEET_ID);
  const searchHash = hashToFind.toString().trim().toUpperCase();

  const resSheet = ss.getSheetByName('RESERVATION');
  if (resSheet && resSheet.getLastRow() > 1) {
    const resData = resSheet.getDataRange().getValues();
    for (let i = 1; i < resData.length; i++) {
      if (String(resData[i][0] || '').trim().toUpperCase() === searchHash) {
        return {
          valid: true,
          system: 'RESERVATION',
          name: resData[i][1] || 'N/A',
          unit: resData[i][15] || 'N/A',
          property: resData[i][16] || 'RESERVATION'
        };
      }
    }
  }

  const renSheet = ss.getSheetByName('RENEWAL');
  if (renSheet && renSheet.getLastRow() > 1) {
    const renData = renSheet.getDataRange().getValues();
    for (let i = 1; i < renData.length; i++) {
      if (String(renData[i][16] || '').trim().toUpperCase() === searchHash) {
        return {
          valid: true,
          system: 'RENEWAL',
          name: renData[i][1] || 'N/A',
          unit: renData[i][2] || 'N/A',
          property: renData[i][3] || 'RENEWAL'
        };
      }
    }
  }

  for (const prop of ACTIVE_PROPERTY_TABS) {
    const sheet = ss.getSheetByName(prop);
    if (!sheet || sheet.getLastRow() <= 1) continue;
    const data = sheet.getDataRange().getValues();
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][0] || '').trim().toUpperCase() === searchHash) {
        return {
          valid: true,
          system: prop,
          name: data[i][3] || 'N/A',
          unit: data[i][4] || 'N/A',
          property: prop
        };
      }
    }
  }
  return { valid: false, error: 'Code not found.' };
}

function escapeRegexReplacement(str) {
  return String(str).replace(/\$/g, '$$$$');
}

function parseIsoDate(isoStr) {
  if (!isoStr) return null;
  const parts = String(isoStr).split('-');
  if (parts.length !== 3) return null;
  return new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
}

function formatShortDate(isoStr) {
  if (!isoStr) return 'N/A';
  const d = parseIsoDate(isoStr);
  if (!d || isNaN(d.getTime())) return String(isoStr);
  return Utilities.formatDate(d, 'GMT+8', 'M/d/yyyy');
}

function formatTime12Hour(time24) {
  if (!time24 || !String(time24).includes(':')) return time24 || 'N/A';
  const [hStr, mStr] = String(time24).split(':');
  let h = Number(hStr);
  const ampm = h >= 12 ? 'PM' : 'AM';
  h = h % 12 || 12;
  return `${h}:${mStr} ${ampm}`;
}

function numberToWords(num) {
  if (isNaN(num) || num === 0) return 'Zero';
  const a = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const b = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

  const inWords = (n) => {
    if (n < 20) return a[n];
    if (n < 100) return b[Math.floor(n / 10)] + (n % 10 !== 0 ? ' ' + a[n % 10] : '');
    if (n < 1000) return a[Math.floor(n / 100)] + ' Hundred' + (n % 100 !== 0 ? ' ' + inWords(n % 100) : '');
    if (n < 1000000) return inWords(Math.floor(n / 1000)) + ' Thousand' + (n % 1000 !== 0 ? ' ' + inWords(n % 1000) : '');
    if (n < 1000000000) return inWords(Math.floor(n / 1000000)) + ' Million' + (n % 1000000 !== 0 ? ' ' + inWords(n % 1000000) : '');
    return '';
  };

  const peso = Math.floor(num);
  const cents = Math.round((num - peso) * 100);
  let res = inWords(peso) + ' Peso' + (peso !== 1 ? 's' : '');
  if (cents > 0) res += ' and ' + inWords(cents) + ' Centavo' + (cents !== 1 ? 's' : '');
  return res.trim();
}

// ============================================================
// 9. ONE-TIME OAUTH PERMISSION TRIGGER FOR MailApp.sendEmail
// ============================================================
function testMailAuthorization() {
  const remaining = MailApp.getRemainingDailyQuota();
  Logger.log('MailApp authorized. Remaining daily email quota: ' + remaining);
}