'use strict';

let signingServer;

const DEFAULT_ADMIN_ORIGINS = [
  'http://127.0.0.1:4173',
  'http://localhost:4173',
  'http://127.0.0.1:5502',
  'http://localhost:5502'
];

function getAllowedAdminOrigins() {
  const configured = String(process.env.SIGNING_ADMIN_ORIGINS || '').trim();
  return configured
    ? configured.split(',').map(value => value.trim()).filter(Boolean)
    : DEFAULT_ADMIN_ORIGINS;
}

function sendUnavailable(req, res, message) {
  const body = JSON.stringify({ success: false, error: message });
  const headers = {
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff'
  };
  const origin = String(req.headers.origin || '');
  const forwardedHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
  const allowedOrigins = getAllowedAdminOrigins();
  try {
    const parsedOrigin = new URL(origin);
    if (parsedOrigin.origin === origin &&
        ((parsedOrigin.protocol === 'https:' && parsedOrigin.host.toLowerCase() === forwardedHost.toLowerCase()) ||
          allowedOrigins.includes(origin))) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
      if (req.method === 'OPTIONS') {
        headers['Access-Control-Allow-Headers'] = 'Authorization, Content-Type';
        headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      }
    }
  } catch (_) {
    // Missing or malformed Origin means the browser cannot read this cross-origin error.
  }
  res.writeHead(503, headers);
  res.end(body);
}

function getSigningServer() {
  if (signingServer) return signingServer;
  const adminToken = process.env.SIGNING_ADMIN_TOKEN || '';
  const publicUrl = process.env.SIGNING_PUBLIC_URL || '';
  const allowedOrigins = getAllowedAdminOrigins();
  if (adminToken.length < 32) {
    throw new Error('Set SIGNING_ADMIN_TOKEN to a secret value of at least 32 characters in Vercel.');
  }
  if (!process.env.UPSTASH_REDIS_REST_URL || !process.env.UPSTASH_REDIS_REST_TOKEN) {
    throw new Error('Connect an Upstash Redis database and set its REST URL and token in Vercel.');
  }
  let parsedPublicUrl;
  try {
    parsedPublicUrl = new URL(publicUrl);
  } catch (_) {
    throw new Error('Set SIGNING_PUBLIC_URL to the HTTPS URL of the deployed tenant signing site.');
  }
  if (parsedPublicUrl.protocol !== 'https:' || parsedPublicUrl.pathname !== '/' ||
      parsedPublicUrl.search || parsedPublicUrl.hash || !allowedOrigins.length) {
    throw new Error('Set a valid HTTPS SIGNING_PUBLIC_URL and SIGNING_ADMIN_ORIGINS in Vercel.');
  }

  const { Redis } = require('@upstash/redis');
  const { createUpstashSessionStore } = require('../session-store');
  const { createSigningServer } = require('../server');
  const redis = Redis.fromEnv();
  signingServer = createSigningServer({
    adminToken,
    allowedAdminOrigins: allowedOrigins,
    publicBaseUrl: parsedPublicUrl.origin,
    publicMode: true,
    sessionStore: createUpstashSessionStore(redis)
  }).server;
  return signingServer;
}

module.exports = function handler(req, res) {
  try {
    const requestUrl = new URL(req.url, 'http://vercel.local');
    const routedPath = requestUrl.searchParams.get('path');
    if (routedPath) {
      const cleanPath = routedPath.replace(/^\/+/, '');
      req.url = `/api/${cleanPath}`;
    }
    getSigningServer().emit('request', req, res);
  } catch (error) {
    sendUnavailable(req, res, error.message || 'The online signing service is not configured.');
  }
};
