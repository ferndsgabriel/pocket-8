// Servidor local só para testar (em produção o site é estático na Vercel, com as mesmas rotas do vercel.json).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve('public'), PORT = +process.env.PORT || 3000;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };

http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (/^\/[a-z0-9]{6}\/c\/?$/.test(p)) p = '/controller.html';      // /<sala>/c → celular
  else if (/^\/[a-z0-9]{6}\/?$/.test(p) || p === '/') p = '/index.html'; // /<sala>  → mesa
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT)) return res.writeHead(403).end();
  fs.readFile(file, (err, data) => {
    if (err) return res.writeHead(404).end('404');
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(data);
  });
}).listen(PORT, () => console.log(`Mesa: http://localhost:${PORT}`));
