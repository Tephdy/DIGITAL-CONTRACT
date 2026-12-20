'use strict';

const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const output = path.join(root, 'dist');
const publicFiles = [
  ['vercel-index.html', 'index.html'],
  ['tenant-sign.html', 'tenant-sign.html'],
  ['tenant-sign.css', 'tenant-sign.css'],
  ['tenant-sign.js', 'tenant-sign.js'],
  ['img/logo.ico', 'img/logo.ico'],
  ['img/1.png', 'img/1.png']
];

for (const [source, destination] of publicFiles) {
  const sourcePath = path.join(root, source);
  const destinationPath = path.join(output, destination);
  fs.mkdirSync(path.dirname(destinationPath), { recursive: true });
  fs.copyFileSync(sourcePath, destinationPath);
}
