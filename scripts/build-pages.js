#!/usr/bin/env node
// Builds docs/index.html for GitHub Pages: the web tool with a demo palette people can overwrite.
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const tmp = path.join(root, '.pages-tmp');
execFileSync(process.execPath, [path.join(__dirname, 'generate.js'),
  '--primary', '#1F3A5F', '--secondary', '#E85D3F', '--tertiary', '#F2C14E',
  '--categories', '8', '--categories-from-brand', '--out', tmp], { stdio: 'ignore' });
fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.copyFileSync(path.join(tmp, 'preview.html'), path.join(root, 'docs', 'index.html'));
fs.rmSync(tmp, { recursive: true, force: true });
console.log('Wrote docs/index.html');
