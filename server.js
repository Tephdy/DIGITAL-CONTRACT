'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const os = require('node:os');
const dgram = require('node:dgram');
const QRCode = require('qrcode');
const { WEB_APP_URL, ROOT_FOLDER_ID } = require('./app-config');
const { createMemorySessionStore } = require('./session-store');

const APP_ROOT = __dirname;
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '0.0.0.0';
const SIGNING_HOST = process.env.SIGNING_HOST || '';
const SESSION_TTL_MS = 60 * 60 * 1000;
const BACKEND_TIMEOUT_MS = Number(process.env.BACKEND_TIMEOUT_MS || (process.env.VERCEL ? 180000 : 120000));
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.ico': 'image/x-icon',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};
const PUBLIC_FILES = new Set([
  '/index.html',
  '/app-config.js',
  '/script.js',
  '/tenant-sign.html',
  '/tenant-sign.css',
  '/tenant-sign.js',
  '/img/1.png',
  '/img/logo.ico'
]);

function isPrivateIPv4(address) {
  const parts = address.split('.').map(Number);
  if (parts.length !== 4 || parts.some(part => !Number.isInteger(part) || part < 0 || part > 255)) return false;
  return parts[0] === 10 ||
    (parts[0] === 192 && parts[1] === 168) ||
    (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31);
}

function findLanIPv4() {
  if (SIGNING_HOST && isPrivateIPv4(SIGNING_HOST)) return Promise.resolve(SIGNING_HOST);
  return new Promise((resolve) => {
    const socket = dgram.createSocket('udp4');
    let settled = false;
    const finish = (address = '') => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try {
        socket.close();
      } catch (_) {
        // The socket may already have closed after a connection error.
      }
      if (address && isPrivateIPv4(address)) {
        resolve(address);
        return;
      }
      const candidates = [];
      for (const [name, addresses] of Object.entries(os.networkInterfaces())) {
        if (/virtual|vmware|hyper-v|vEthernet|virtualbox|bluetooth|loopback|docker|wsl|tunnel/i.test(name)) continue;
        const preference = /wi-?fi|wireless|wlan/i.test(name) ? 2 : 1;
        for (const entry of addresses || []) {
          if (entry.family === 'IPv4' && !entry.internal && isPrivateIPv4(entry.address)) {
            candidates.push({ address: entry.address, preference });
          }
        }
      }
      candidates.sort((a, b) => b.preference - a.preference);
      resolve(candidates.length ? candidates[0].address : '');
    };
    const timer = setTimeout(() => finish(), 1000);
    socket.once('error', () => finish());
    socket.connect(9, '192.0.2.1', () => {
      const localAddress = socket.address().address;
      finish(localAddress);
    });
  });
}

function isLoopbackAddress(address) {
  const normalized = String(address || '').replace(/^::ffff:/, '').replace(/^\[|\]$/g, '');
  return normalized === '::1' || normalized === '127.0.0.1' || normalized === 'localhost';
}

function isOfficeNetworkAddress(address) {
  const normalized = String(address || '').replace(/^::ffff:/, '').replace(/^\[|\]$/g, '');
  return isLoopbackAddress(normalized) || isPrivateIPv4(normalized);
}

function isSameOrigin(req, allowNullOrigin = false, publicMode = false, allowedOrigins = []) {
  const origin = req.headers.origin;
  if (origin === 'null') return allowNullOrigin && isLoopbackAddress(req.socket.remoteAddress);
  if (!origin || !req.headers.host) return false;
  try {
    const requestUrl = new URL(`http://${req.headers.host}`);
    const originUrl = new URL(origin);
    if (originUrl.origin !== origin) return false;
    const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host).split(',')[0].trim();
    if (publicMode) {
      return (originUrl.protocol === 'https:' &&
        originUrl.host.toLowerCase() === forwardedHost.toLowerCase()) ||
        allowedOrigins.includes(originUrl.origin);
    }
    return isOfficeNetworkAddress(requestUrl.hostname) &&
      originUrl.host.toLowerCase() === requestUrl.host.toLowerCase();
  } catch (_) {
    return false;
  }
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value);
  res.writeHead(status, {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  });
  res.end(body);
}

function readJson(req, maxBytes = 2 * 1024 * 1024) {
  if (req.body !== undefined) {
    try {
      const body = Buffer.isBuffer(req.body)
        ? req.body.toString('utf8')
        : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
      if (Buffer.byteLength(body) > maxBytes) {
        return Promise.reject(Object.assign(new Error('Request is too large.'), { statusCode: 413 }));
      }
      return Promise.resolve(JSON.parse(body));
    } catch (_) {
      return Promise.reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
    }
  }
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(Object.assign(new Error('Request is too large.'), { statusCode: 413 }));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch (_) {
        reject(Object.assign(new Error('Request body must be valid JSON.'), { statusCode: 400 }));
      }
    });
    req.on('error', reject);
  });
}

function isSignedRecord(record) {
  return Boolean(
    record.tenantSigned ||
    String(record.status || '').trim().toLowerCase() === 'signed' ||
    record.tenantSignature ||
    record['TENANT SIGNATURE'] ||
    record.tenantSignatureDataUrl ||
    record.tenantTypedSignature ||
    record.signedContractUrl
  );
}

function publicContract(record) {
  return {
    fullName: String(record.fullName || record.tenantName || ''),
    controlNumber: String(record.controlNumber || ''),
    property: String(record.property || ''),
    unitNo: String(record.unitNo || record.unitNumberType || ''),
    rentalStart: String(record.rentalStart || record.startExtendedContract || record.targetMoveInDate || ''),
    rentalEnd: String(record.rentalEnd || record.endExtendedContract || ''),
    rate: String(record.rate || record.rentalAmount || record.monthlyRentalRate || ''),
    agreementText: String(record.agreementText || ''),
    pdfUrl: String(record.pdfUrl || ''),
    docUrl: String(record.docUrl || ''),
    signedContractUrl: String(record.signedContractUrl || '')
  };
}

function createSigningServer(options = {}) {
  const publicMode = options.publicMode === true;
  const rawAllowedOrigins = options.allowedAdminOrigins === undefined
    ? (process.env.SIGNING_ADMIN_ORIGINS || '')
    : options.allowedAdminOrigins;
  const allowedAdminOrigins = (Array.isArray(rawAllowedOrigins) ? rawAllowedOrigins : String(rawAllowedOrigins).split(','))
    .map(value => String(value).trim())
    .filter(Boolean)
    .map(value => {
      const parsed = new URL(value);
      if (parsed.origin !== value || !['http:', 'https:'].includes(parsed.protocol)) {
        throw new Error(`Invalid signing admin origin: ${value}`);
      }
      return parsed.origin;
    });
  const configuredAdminToken = options.adminToken || process.env.SIGNING_ADMIN_TOKEN || '';
  if (publicMode && configuredAdminToken.length < 32) {
    throw new Error('SIGNING_ADMIN_TOKEN must be at least 32 characters for public signing.');
  }
  const adminToken = configuredAdminToken || crypto.randomBytes(32).toString('hex');
  const sessionStore = options.sessionStore || createMemorySessionStore();
  const sessionsById = sessionStore.sessionsById || new Map();
  const sessionsByToken = sessionStore.sessionsByToken || new Map();
  const backendFetch = options.backendFetch || fetch;
  const now = options.now || Date.now;
  const port = options.port === undefined ? PORT : options.port;
  const host = options.host || HOST;

  async function getSigningBaseUrl(req) {
    if (publicMode) {
      const configuredUrl = options.publicBaseUrl || process.env.SIGNING_PUBLIC_URL || '';
      if (configuredUrl) {
        try {
          const parsed = new URL(configuredUrl);
          if (parsed.protocol === 'https:' && parsed.pathname === '/' && !parsed.search && !parsed.hash) {
            return parsed.origin;
          }
        } catch (_) {
          return '';
        }
        return '';
      }
      const requestHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const origin = String(req.headers.origin || '');
      try {
        const originUrl = origin ? new URL(origin) : null;
        if (originUrl && originUrl.protocol === 'https:' && originUrl.host.toLowerCase() === requestHost.toLowerCase()) {
          return originUrl.origin;
        }
      } catch (_) {
        return '';
      }
      const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
      if (requestHost && (forwardedProto === 'https' || process.env.VERCEL)) {
        return `https://${requestHost}`;
      }
      return '';
    }
    const lanAddress = options.signingHost || await findLanIPv4();
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : port;
    return lanAddress ? `http://${lanAddress}:${actualPort}` : '';
  }

  async function getSession(token) {
    const session = await sessionStore.getByToken(token);
    if (!session) return null;
    if (session.expiresAt <= now() && session.status === 'pending') {
      session.status = 'expired';
      await sessionStore.save(session);
    }
    return session;
  }

  function isAdmin(req) {
    const header = String(req.headers.authorization || '');
    const supplied = header.startsWith('Bearer ') ? header.slice(7) : '';
    const a = Buffer.from(supplied);
    const b = Buffer.from(adminToken);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  async function sendSignatureToBackend(session, signature, signatureType, signedName) {
    const signedAt = new Date(now()).toISOString();
    const signedRecord = Object.assign({}, session.record, {
      status: 'Signed',
      tenantSigned: true,
      dateSigned: signedAt.slice(0, 10),
      signedDate: signedAt.slice(0, 10),
      tenantSignature: signature,
      'TENANT SIGNATURE': signature,
      tenantSignatureDataUrl: signatureType === 'drawn' ? signature : '',
      tenantTypedSignature: signatureType === 'typed' ? signature : '',
      tenantSignerName: signedName,
      tenantSignedAt: signedAt
    });
    const action = signedRecord.docUrl ? 'insertTenantSignature' : 'saveContract';
    const payload = {
      action,
      tab: session.tab,
      rootFolderId: ROOT_FOLDER_ID,
      record: signedRecord
    };
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), BACKEND_TIMEOUT_MS);
    try {
      const response = await backendFetch(WEB_APP_URL, {
        method: 'POST',
        redirect: 'follow',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload),
        signal: controller.signal
      });
      const text = await response.text();
      let result;
      try {
        result = JSON.parse(text);
      } catch (_) {
        throw new Error('The contract service returned an unreadable response.');
      }
      if (!response.ok || !result || !result.success) {
        throw new Error((result && result.error) || `Contract service request failed (${response.status}).`);
      }
      if (action === 'insertTenantSignature' &&
          (!result.documentUpdated || !result.signedPdfUploaded || !result.docUrl || !result.pdfUrl)) {
        throw new Error('The contract service did not confirm that both the signed Google Doc and PDF were uploaded.');
      }
      if (result.sheetRow) signedRecord.sheetRow = result.sheetRow;
      if (result.pdfUrl) signedRecord.pdfUrl = result.pdfUrl;
      if (result.docUrl) signedRecord.docUrl = result.docUrl;
      if (result.folderUrl) signedRecord.folderUrl = result.folderUrl;
      return { signedAt, signedRecord, result };
    } finally {
      clearTimeout(timer);
    }
  }

  async function routeApi(req, res, url) {
    const requestOrigin = String(req.headers.origin || '');
    const allowedRequestOrigin = publicMode &&
      isSameOrigin(req, false, true, allowedAdminOrigins);
    if (allowedRequestOrigin) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    if (publicMode && req.method === 'OPTIONS') {
      if (!allowedRequestOrigin) {
        sendJson(res, 403, { success: false, error: 'This origin is not allowed to use the signing API.' });
        return;
      }
      res.writeHead(204, {
        'Access-Control-Allow-Headers': 'Authorization, Content-Type',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Max-Age': '600',
        'Vary': 'Origin',
        'Access-Control-Allow-Origin': requestOrigin
      });
      res.end();
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/server-info') {
      const baseUrl = await getSigningBaseUrl(req);
      if (!baseUrl) {
        sendJson(res, 503, { success: false, error: publicMode
          ? 'Could not determine the secure public signing URL.'
          : 'No office LAN IPv4 address was detected. Set SIGNING_HOST to the office computer IP and restart the server.' });
        return;
      }
      sendJson(res, 200, { success: true, tenantSigningBaseUrl: baseUrl });
      return;
    }

    if (req.method === 'GET' && url.pathname === '/api/admin/config') {
      if (publicMode) {
        sendJson(res, 200, { success: true, requiresAdminToken: true });
        return;
      }
      if (!isLoopbackAddress(req.socket.remoteAddress)) {
        sendJson(res, 403, { success: false, error: 'Administrator configuration is available only on the local computer.' });
        return;
      }
      sendJson(res, 200, { success: true, adminToken });
      return;
    }

    if (req.method === 'POST' && url.pathname === '/api/signing-sessions') {
      if (!isSameOrigin(req, true, publicMode, allowedAdminOrigins) || !isAdmin(req)) {
        sendJson(res, 403, { success: false, error: publicMode
          ? 'A valid signing administrator token is required to create a QR code.'
          : 'A local administrator session is required to create a signing QR code.' });
        return;
      }
      const input = await readJson(req);
      const record = input.record;
      const tab = String(input.tab || '').trim();
      if (!record || typeof record !== 'object' || Array.isArray(record) || !tab) {
        sendJson(res, 400, { success: false, error: 'A contract record and tab are required.' });
        return;
      }
      if (isSignedRecord(record)) {
        sendJson(res, 409, { success: false, error: 'This contract is already signed.' });
        return;
      }
      if (!record.docUrl) {
        sendJson(res, 400, { success: false, error: 'This signing flow needs an editable Google Doc link so the signed Doc and PDF can both be uploaded.' });
        return;
      }
      if (!record.sheetRow && !record.controlNumber) {
        sendJson(res, 400, { success: false, error: 'The contract must have a ledger row or control number before it can be signed.' });
        return;
      }
      const baseUrl = await getSigningBaseUrl(req);
      if (!baseUrl) {
        sendJson(res, 503, { success: false, error: publicMode
          ? 'Could not determine the secure public signing URL.'
          : 'No office LAN IPv4 address was detected. Set SIGNING_HOST to the office computer IP and restart the server.' });
        return;
      }
      const token = crypto.randomBytes(32).toString('base64url');
      const sessionId = crypto.randomUUID();
      const expiresAt = now() + SESSION_TTL_MS;
      const session = {
        id: sessionId,
        token,
        tab,
        record: JSON.parse(JSON.stringify(record)),
        status: 'pending',
        createdAt: now(),
        expiresAt
      };
      await sessionStore.create(session);
      const signingUrl = `${baseUrl}/tenant-sign.html?token=${encodeURIComponent(token)}`;
      const qrDataUrl = await QRCode.toDataURL(signingUrl, {
        errorCorrectionLevel: 'M',
        margin: 2,
        width: 360
      });
      sendJson(res, 201, {
        success: true,
        sessionId,
        signingUrl,
        qrDataUrl,
        expiresAt: new Date(expiresAt).toISOString()
      });
      return;
    }

    const tenantMatch = url.pathname.match(/^\/api\/tenant-signing\/([A-Za-z0-9_-]+)$/);
    if (tenantMatch && req.method === 'GET') {
      const session = await getSession(tenantMatch[1]);
      if (!session) {
        sendJson(res, 404, { success: false, error: 'This signing link is not valid.' });
        return;
      }
      if (session.status === 'expired') {
        sendJson(res, 410, { success: false, status: 'expired', error: 'This signing link has expired. Ask staff for a new QR code.' });
        return;
      }
      if (session.status === 'complete') {
        sendJson(res, 200, { success: true, status: 'complete' });
        return;
      }
      if (session.status === 'processing') {
        sendJson(res, 200, { success: true, status: 'processing' });
        return;
      }
      if (session.status !== 'pending') {
        sendJson(res, 409, { success: false, error: 'This signing request is no longer active.' });
        return;
      }
      sendJson(res, 200, {
        success: true,
        status: session.status,
        expiresAt: new Date(session.expiresAt).toISOString(),
        contract: publicContract(session.record)
      });
      return;
    }

    const signMatch = url.pathname.match(/^\/api\/tenant-signing\/([A-Za-z0-9_-]+)\/sign$/);
    if (signMatch && req.method === 'POST') {
      if (!isSameOrigin(req, false, publicMode, allowedAdminOrigins)) {
        sendJson(res, 403, { success: false, error: publicMode
          ? 'Signing requests must be submitted from this secure signing page.'
          : 'Signing requests must be submitted from this local signing page.' });
        return;
      }
      const session = await getSession(signMatch[1]);
      if (!session) {
        sendJson(res, 404, { success: false, error: 'This signing link is not valid.' });
        return;
      }
      if (session.status === 'expired') {
        sendJson(res, 410, { success: false, error: 'This signing link has expired. Ask staff for a new QR code.' });
        return;
      }
      if (session.status !== 'pending') {
        sendJson(res, 409, { success: false, error: 'This signing link has already been used or is being processed.' });
        return;
      }
      const input = await readJson(req, 500 * 1024);
      const signatureType = input.signatureType;
      const signature = String(input.signature || '').trim();
      const signedName = String(input.signedName || '').trim();
      if (!input.accepted || !signedName || signedName.length > 150) {
        sendJson(res, 400, { success: false, error: 'Confirm your name and acceptance of the contract before signing.' });
        return;
      }
      if (signatureType === 'drawn') {
        if (signature.length > 400000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(signature)) {
          sendJson(res, 400, { success: false, error: 'Draw your signature again before submitting.' });
          return;
        }
      } else if (signatureType === 'typed') {
        if (signature.length > 150 || !signature) {
          sendJson(res, 400, { success: false, error: 'Enter your full name as a signature.' });
          return;
        }
      } else {
        sendJson(res, 400, { success: false, error: 'Choose a supported signature method.' });
        return;
      }

      const acquired = await sessionStore.markProcessingIfPending(session.token, now());
      if (!acquired) {
        const latestSession = await getSession(session.token);
        if (latestSession && latestSession.status === 'expired') {
          sendJson(res, 410, { success: false, error: 'This signing link has expired. Ask staff for a new QR code.' });
          return;
        }
        sendJson(res, 409, { success: false, error: 'This signing link is no longer active.' });
        return;
      }
      try {
        const signed = await sendSignatureToBackend(session, signature, signatureType, signedName);
        session.status = 'complete';
        session.completedAt = signed.signedAt;
        session.signedRecord = signed.signedRecord;
        session.lastError = '';
        await sessionStore.save(session);
        sendJson(res, 200, { success: true, status: 'complete' });
      } catch (error) {
        session.status = 'pending';
        session.lastError = String(error.message || 'Backend update failed').slice(0, 300);
        await sessionStore.save(session);
        sendJson(res, 502, { success: false, error: 'Could not save your signature. Please ask office staff for help.' });
      }
      return;
    }

    const adminStatusMatch = url.pathname.match(/^\/api\/signing-sessions\/([0-9a-f-]+)$/i);
    if (adminStatusMatch && req.method === 'GET') {
      if (!isAdmin(req)) {
        sendJson(res, 403, { success: false, error: 'A local administrator session is required.' });
        return;
      }
      const session = await sessionStore.getById(adminStatusMatch[1]);
      if (!session) {
        sendJson(res, 404, { success: false, error: 'Signing session not found.' });
        return;
      }
      if (session.status === 'pending' && session.expiresAt <= now()) {
        session.status = 'expired';
        await sessionStore.save(session);
      }
      sendJson(res, 200, {
        success: true,
        status: session.status,
        expiresAt: new Date(session.expiresAt).toISOString(),
        completedAt: session.completedAt || '',
        lastError: session.lastError || '',
        tab: session.tab,
        record: session.signedRecord || null
      });
      return;
    }

    sendJson(res, 404, { success: false, error: 'API route not found.' });
  }

  function serveStatic(req, res, url) {
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
    let decodedPath;
    try {
      decodedPath = decodeURIComponent(pathname);
    } catch (_) {
      sendJson(res, 400, { success: false, error: 'Invalid path.' });
      return;
    }
    if (!PUBLIC_FILES.has(decodedPath)) {
      sendJson(res, 404, { success: false, error: 'Page not found.' });
      return;
    }
    const filePath = path.resolve(APP_ROOT, `.${decodedPath}`);
    if (!filePath.startsWith(`${APP_ROOT}${path.sep}`) || !fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
      sendJson(res, 404, { success: false, error: 'Page not found.' });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const content = fs.readFileSync(filePath);
    const headers = {
      'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=300',
      'Content-Length': content.length,
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff'
    };
    if (decodedPath === '/tenant-sign.html') {
      headers['Content-Security-Policy'] = "default-src 'self'; img-src 'self' data:; frame-src https://docs.google.com https://drive.google.com; style-src 'self'; script-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
      headers['Referrer-Policy'] = 'no-referrer';
    }
    res.writeHead(200, headers);
    res.end(content);
  }

  const server = http.createServer((req, res) => {
    if (!publicMode && !isOfficeNetworkAddress(req.socket.remoteAddress)) {
      sendJson(res, 403, { success: false, error: 'This signing service is available only on the office network.' });
      return;
    }
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    Promise.resolve()
      .then(() => url.pathname.startsWith('/api/')
        ? routeApi(req, res, url)
        : serveStatic(req, res, url))
      .catch(error => {
        if (!res.headersSent) {
          sendJson(res, error.statusCode || 500, {
            success: false,
            error: error.statusCode ? error.message : 'The signing service encountered an error.'
          });
        } else {
          res.destroy();
        }
      });
  });

  return { server, sessionsById, sessionsByToken };
}

if (require.main === module) {
  const { server } = createSigningServer();
  server.listen(PORT, HOST, () => {
    const address = server.address();
    const actualPort = address && typeof address === 'object' ? address.port : PORT;
    console.log(`Contract app: http://127.0.0.1:${actualPort}`);
    findLanIPv4().then(lanAddress => {
      console.log(lanAddress
        ? `Tenant signing pages are available on the office LAN at http://${lanAddress}:${actualPort}`
        : 'No office LAN IPv4 was detected. Configure SIGNING_HOST before creating signing QR codes.');
    });
  });
}

module.exports = { createSigningServer };
