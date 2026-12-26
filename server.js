// Tiny local web server for trying Nexus on your computer: `npm start`, then open http://localhost:5173
// Nexus is a static site; on a real host just upload the files (everything except tests and this file).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT) || 5173;
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.md': 'text/markdown', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png' };
const blocked = /^\/(node_modules|tests|android|ios|www|scripts)(\/|$)|^\/(server\.js|package(-lock)?\.json|capacitor\.config\.json)$|\/\./;

http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    res.writeHead(400).end('Bad request');
    return;
  }
  if (urlPath === '/') urlPath = '/index.html';
  const file = path.join(root, path.normalize(urlPath));
  if (!file.startsWith(root + path.sep) || blocked.test(urlPath)) {
    res.writeHead(404).end('Not found');
    return;
  }
  fs.readFile(file, (err, data) => {
    if (err) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': `${types[path.extname(file)] || 'application/octet-stream'}; charset=utf-8`, 'Cache-Control': 'no-cache' });
    res.end(data);
  });
}).listen(port, () => console.log(`Nexus is running at http://localhost:${port}`));
