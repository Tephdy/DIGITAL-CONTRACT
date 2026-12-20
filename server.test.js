'use strict';

const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { createSigningServer } = require('./server');
const { createUpstashSessionStore } = require('./session-store');

let service;
let baseUrl;
let adminToken;
let now = Date.now();
const backendCalls = [];
let failBackend = false;
let omitDocumentConfirmation = false;

before(async () => {
  service = createSigningServer({
    backendFetch: async (url, options) => {
      backendCalls.push({ url, options, payload: JSON.parse(options.body) });
      if (failBackend) {
        return new Response(JSON.stringify({ success: false, error: 'Temporary backend error' }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      if (omitDocumentConfirmation) {
        return new Response(JSON.stringify({ success: true, sheetRow: 8 }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' }
        });
      }
      return new Response(JSON.stringify({
        success: true,
        documentUpdated: true,
        signedPdfUploaded: true,
        docUrl: 'https://docs.google.com/document/d/test-id/edit',
        pdfUrl: 'https://drive.google.com/file/d/signed-pdf-id/view',
        sheetRow: 8
      }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' }
      });
    },
    host: '127.0.0.1',
    now: () => now,
    port: 0,
    signingHost: '192.168.1.25'
  });
  await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
  const address = service.server.address();
  baseUrl = `http://127.0.0.1:${address.port}`;
  const configResponse = await fetch(`${baseUrl}/api/admin/config`);
  const config = await configResponse.json();
  adminToken = config.adminToken;
});

after(async () => {
  if (service?.server.listening) {
    await new Promise((resolve, reject) => service.server.close(error => error ? reject(error) : resolve()));
  }
});

async function createSession(record = {}) {
  const response = await fetch(`${baseUrl}/api/signing-sessions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminToken}`,
      'Content-Type': 'application/json',
      Origin: baseUrl
    },
    body: JSON.stringify({
      tab: 'ECO 888',
      record: Object.assign({
        controlNumber: 'EVE-TEST-1',
        fullName: 'Test Tenant',
        sheetRow: 8,
        docUrl: 'https://docs.google.com/document/d/test-id/edit'
      }, record)
    })
  });
  return { response, data: await response.json() };
}

test('serves signing page but does not expose server source', async () => {
  const page = await fetch(`${baseUrl}/tenant-sign.html`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /Review &amp; sign your contract/);
  const source = await fetch(`${baseUrl}/server.js`);
  assert.equal(source.status, 404);
});

test('requires local administrator token to create a QR session', async () => {
  const response = await fetch(`${baseUrl}/api/signing-sessions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({ tab: 'ECO 888', record: { docUrl: 'https://docs.google.com/document/d/id' } })
  });
  assert.equal(response.status, 403);
});

test('creates a single-use signing QR and syncs accepted signature', async () => {
  backendCalls.length = 0;
  const { response, data } = await createSession();
  assert.equal(response.status, 201);
  assert.match(data.qrDataUrl, /^data:image\/png;base64,/);
  assert.match(data.signingUrl, /^http:\/\/192\.168\.1\.25:\d+\/tenant-sign\.html\?token=/);

  const token = new URL(data.signingUrl).searchParams.get('token');
  const contractResponse = await fetch(`${baseUrl}/api/tenant-signing/${token}`);
  const contract = await contractResponse.json();
  assert.equal(contract.status, 'pending');
  assert.equal(contract.contract.fullName, 'Test Tenant');

  const signResponse = await fetch(`${baseUrl}/api/tenant-signing/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      accepted: true,
      signedName: 'Test Tenant',
      signatureType: 'typed',
      signature: 'Test Tenant'
    })
  });
  assert.equal(signResponse.status, 200);
  assert.equal(backendCalls.length, 1);
  assert.equal(backendCalls[0].payload.action, 'insertTenantSignature');
  assert.equal(backendCalls[0].payload.record.tenantSigned, true);
  assert.equal(backendCalls[0].payload.record.status, 'Signed');

  const statusResponse = await fetch(`${baseUrl}/api/signing-sessions/${data.sessionId}`, {
    headers: { Authorization: `Bearer ${adminToken}` }
  });
  const status = await statusResponse.json();
  assert.equal(status.status, 'complete');
  assert.equal(status.record.sheetRow, 8);

  const replayResponse = await fetch(`${baseUrl}/api/tenant-signing/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      accepted: true,
      signedName: 'Test Tenant',
      signatureType: 'typed',
      signature: 'Test Tenant'
    })
  });
  assert.equal(replayResponse.status, 409);
});

test('requires an editable Google Doc before creating the signed PDF QR workflow', async () => {
  const { response, data } = await createSession({
    controlNumber: 'EVE-TEST-PDF-ONLY',
    docUrl: '',
    pdfUrl: 'https://drive.google.com/file/d/pdf-only-id/view'
  });
  assert.equal(response.status, 400);
  assert.match(data.error, /editable Google Doc/);
});

test('expires the public signing link', async () => {
  const { data } = await createSession({ controlNumber: 'EVE-TEST-EXPIRY' });
  const token = new URL(data.signingUrl).searchParams.get('token');
  now += 60 * 60 * 1000 + 1;
  const response = await fetch(`${baseUrl}/api/tenant-signing/${token}`);
  const result = await response.json();
  assert.equal(response.status, 410);
  assert.equal(result.status, 'expired');
});

test('allows retry when the contract backend is unavailable', async () => {
  const { data } = await createSession({ controlNumber: 'EVE-TEST-RETRY' });
  const token = new URL(data.signingUrl).searchParams.get('token');
  const submission = {
    accepted: true,
    signedName: 'Test Tenant',
    signatureType: 'typed',
    signature: 'Test Tenant'
  };
  failBackend = true;
  const failedResponse = await fetch(`${baseUrl}/api/tenant-signing/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify(submission)
  });
  assert.equal(failedResponse.status, 502);
  assert.equal((await (await fetch(`${baseUrl}/api/tenant-signing/${token}`)).json()).status, 'pending');

  failBackend = false;
  const retryResponse = await fetch(`${baseUrl}/api/tenant-signing/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify(submission)
  });
  assert.equal(retryResponse.status, 200);
});

test('does not confirm signing unless the backend confirms both signed files', async () => {
  const { data } = await createSession({ controlNumber: 'EVE-TEST-DOC-CONFIRMATION' });
  const token = new URL(data.signingUrl).searchParams.get('token');
  omitDocumentConfirmation = true;
  const response = await fetch(`${baseUrl}/api/tenant-signing/${token}/sign`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: baseUrl },
    body: JSON.stringify({
      accepted: true,
      signedName: 'Test Tenant',
      signatureType: 'typed',
      signature: 'Test Tenant'
    })
  });
  assert.equal(response.status, 502);
  assert.equal((await (await fetch(`${baseUrl}/api/tenant-signing/${token}`)).json()).status, 'pending');
  omitDocumentConfirmation = false;
});

test('supports internet-origin QR links and sessions shared across service instances', async () => {
  const values = new Map();
  const redis = {
    async set(key, value) {
      values.set(key, String(value));
      return 'OK';
    },
    async get(key) {
      return values.has(key) ? values.get(key) : null;
    },
    async eval(_script, keys, args) {
      const session = JSON.parse(values.get(keys[0]) || 'null');
      if (!session || session.status !== 'pending') return 0;
      if (session.expiresAt <= Number(args[0])) {
        session.status = 'expired';
        values.set(keys[0], JSON.stringify(session));
        return -1;
      }
      session.status = 'processing';
      session.processingAt = Number(args[0]);
      values.set(keys[0], JSON.stringify(session));
      return 1;
    }
  };
  const adminSecret = 'a'.repeat(64);
  const createPublicService = () => createSigningServer({
    adminToken: adminSecret,
    allowedAdminOrigins: ['http://127.0.0.1:4173'],
    backendFetch: async () => new Response(JSON.stringify({
      success: true,
      documentUpdated: true,
      signedPdfUploaded: true,
      docUrl: 'https://docs.google.com/document/d/test-id/edit',
      pdfUrl: 'https://drive.google.com/file/d/signed-pdf-id/view',
      sheetRow: 8
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }),
    host: '127.0.0.1',
    port: 0,
    publicMode: true,
    publicBaseUrl: 'https://contracts.example',
    sessionStore: createUpstashSessionStore(redis)
  });
  const start = async service => {
    await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
    return `http://127.0.0.1:${service.server.address().port}`;
  };
  const close = service => new Promise((resolve, reject) =>
    service.server.close(error => error ? reject(error) : resolve()));

  const firstService = createPublicService();
  let publicBaseUrl;
  try {
    publicBaseUrl = await start(firstService);
    const configResponse = await fetch(`${publicBaseUrl}/api/admin/config`, {
      headers: {
        Origin: 'http://127.0.0.1:4173',
        'X-Forwarded-Host': 'contracts.example'
      }
    });
    const config = await configResponse.json();
    assert.equal(configResponse.headers.get('access-control-allow-origin'), 'http://127.0.0.1:4173');
    assert.equal(config.requiresAdminToken, true);
    assert.equal(config.adminToken, undefined);
    const preflight = await fetch(`${publicBaseUrl}/api/signing-sessions`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'http://127.0.0.1:4173',
        'X-Forwarded-Host': 'contracts.example'
      }
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get('access-control-allow-origin'), 'http://127.0.0.1:4173');
    const rejectedPreflight = await fetch(`${publicBaseUrl}/api/signing-sessions`, {
      method: 'OPTIONS',
      headers: {
        Origin: 'https://untrusted.example',
        'X-Forwarded-Host': 'contracts.example'
      }
    });
    assert.equal(rejectedPreflight.status, 403);
    assert.equal(rejectedPreflight.headers.get('access-control-allow-origin'), null);
    const createResponse = await fetch(`${publicBaseUrl}/api/signing-sessions`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${adminSecret}`,
        'Content-Type': 'application/json',
        Origin: 'http://127.0.0.1:4173',
        'X-Forwarded-Host': 'contracts.example'
      },
      body: JSON.stringify({
        tab: 'ECO 888',
        record: {
          controlNumber: 'EVE-TEST-CLOUD',
          fullName: 'Test Tenant',
          sheetRow: 8,
          docUrl: 'https://docs.google.com/document/d/test-id/edit'
        }
      })
    });
    const created = await createResponse.json();
    assert.equal(createResponse.status, 201);
    assert.match(created.signingUrl, /^https:\/\/contracts\.example\/tenant-sign\.html\?token=/);
    await close(firstService);

    const secondService = createPublicService();
    try {
      const secondBaseUrl = await start(secondService);
      const token = new URL(created.signingUrl).searchParams.get('token');
      const tenantResponse = await fetch(`${secondBaseUrl}/api/tenant-signing/${token}`);
      assert.equal((await tenantResponse.json()).status, 'pending');
      const signResponse = await fetch(`${secondBaseUrl}/api/tenant-signing/${token}/sign`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Origin: 'https://contracts.example',
          'X-Forwarded-Host': 'contracts.example'
        },
        body: JSON.stringify({
          accepted: true,
          signedName: 'Test Tenant',
          signatureType: 'typed',
          signature: 'Test Tenant'
        })
      });
      assert.equal(signResponse.status, 200);
      const statusResponse = await fetch(`${secondBaseUrl}/api/signing-sessions/${created.sessionId}`, {
        headers: { Authorization: `Bearer ${adminSecret}` }
      });
      assert.equal((await statusResponse.json()).status, 'complete');
    } finally {
      await close(secondService);
    }
  } finally {
    if (firstService.server.listening) await close(firstService);
  }
});
