'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const APP_ROOT = __dirname;
const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 4173);
const PUBLIC_FILES = new Map([
  ['/index.html', ['index.html', 'text/html; charset=utf-8']],
  ['/app-config.js', ['app-config.js', 'text/javascript; charset=utf-8']],
  ['/script.js', ['script.js', 'text/javascript; charset=utf-8']],
  ['/img/1.png', ['img/1.png', 'image/png']],
  ['/img/logo.ico', ['img/logo.ico', 'image/x-icon']]
]);

function createServer() {
  return http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    let pathname;
    try {
      pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    } catch (_) {
      res.writeHead(400, { 'Cache-Control': 'no-store' });
      res.end('Bad request');
      return;
    }
    if (pathname === '/') pathname = '/index.html';

    const publicFile = PUBLIC_FILES.get(pathname);
    if (!publicFile) {
      res.writeHead(404, { 'Cache-Control': 'no-store' });
      res.end('Not found');
      return;
    }

    const filePath = path.resolve(APP_ROOT, publicFile[0]);
    fs.readFile(filePath, (error, contents) => {
      if (error) {
        res.writeHead(error.code === 'ENOENT' ? 404 : 500, { 'Cache-Control': 'no-store' });
        res.end(error.code === 'ENOENT' ? 'Not found' : 'Unable to read app file');
        return;
      }
      res.writeHead(200, {
        'Cache-Control': 'no-store',
        'Content-Length': contents.length,
        'Content-Type': publicFile[1],
        'X-Content-Type-Options': 'nosniff'
      });
      res.end(req.method === 'HEAD' ? undefined : contents);
    });
  });
}

if (require.main === module) {
  createServer().listen(PORT, HOST, () => {
    console.log(`Staff contract app: http://${HOST}:${PORT}`);
    console.log('Tenant signing is handled by the deployed Google Apps Script web app.');
  });
}

module.exports = { createServer };
