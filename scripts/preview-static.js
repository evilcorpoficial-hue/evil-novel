'use strict';

/**
 * Servidor local mínimo para pré-visualizar dist/ no mesmo caminho do GitHub Pages.
 * Uso: npm run build:static && npm run preview:static
 */

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');

const ROOT = path.join(__dirname, '..', 'dist');
const PORT = Number(process.env.PORT || 4173);
const HOST = process.env.HOST || '127.0.0.1';
const BASE_PATH = (process.env.BASE_PATH || '/evil-novel/').replace(/\/?$/, '/');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function send(res, status, file) {
  const ext = path.extname(file).toLowerCase();
  res.writeHead(status, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'no-cache' });
  fs.createReadStream(file).pipe(res);
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  let pathname;
  try { pathname = decodeURIComponent(url.pathname); } catch { res.writeHead(400); res.end('Bad request'); return; }

  if (pathname === '/' || pathname === BASE_PATH.replace(/\/$/, '')) {
    res.writeHead(302, { Location: BASE_PATH });
    res.end();
    return;
  }
  if (!pathname.startsWith(BASE_PATH)) {
    send(res, 404, path.join(ROOT, '404.html'));
    return;
  }

  const relative = pathname.slice(BASE_PATH.length);
  let target = path.resolve(ROOT, relative);
  if (!target.startsWith(ROOT)) { res.writeHead(403); res.end('Forbidden'); return; }

  if (fs.existsSync(target) && fs.statSync(target).isDirectory()) {
    if (!pathname.endsWith('/')) {
      res.writeHead(301, { Location: pathname + '/' });
      res.end();
      return;
    }
    target = path.join(target, 'index.html');
  }
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    send(res, 404, path.join(ROOT, '404.html'));
    return;
  }
  send(res, 200, target);
});

server.listen(PORT, HOST, () => {
  console.log(`Pré-visualização estática: http://${HOST}:${PORT}${BASE_PATH}`);
  console.log('Pressione Ctrl+C para encerrar.');
});
