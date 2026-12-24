// Servidor: entrega a mesa (TV/PC) por HTTP e o controle (celular) por HTTPS,
// e repassa as mensagens entre os celulares e a mesa via WebSocket.
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import selfsigned from 'selfsigned';
import QRCode from 'qrcode';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const SPORT = Number(process.env.HTTPS_PORT) || 3443;

// IP da rede local (ignora adaptadores virtuais). Pode forçar com HOST_IP=...
function lanIPs() {
  const virt = /vEthernet|VirtualBox|VMware|WSL|Hyper-V|Docker|Loopback|Tailscale|ZeroTier/i;
  const list = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces()))
    for (const a of addrs || [])
      if (a.family === 'IPv4' && !a.internal && !a.address.startsWith('169.254')) list.push({ name, ip: a.address });
  const score = ({ name, ip }) => virt.test(name) ? 9 : /wi-?fi|wlan|wireless/i.test(name) ? 0 : ip.startsWith('192.168.') ? 1 : /ethernet|^eth|^en/i.test(name) ? 2 : 3;
  return list.sort((a, b) => score(a) - score(b));
}
const ips = lanIPs();
const IP = process.env.HOST_IP || ips[0]?.ip || '127.0.0.1';
const CTRL = `https://${IP}:${SPORT}/controller`;

// Giroscópio no celular exige HTTPS: gera um certificado local (autoassinado).
function certificate() {
  const file = path.join(ROOT, '.cert.json');
  try { const c = JSON.parse(fs.readFileSync(file, 'utf8')); if (c.ip === IP) return c; } catch {}
  const p = selfsigned.generate([{ name: 'commonName', value: 'Sinuca local' }], {
    days: 825, keySize: 2048, algorithm: 'sha256',
    extensions: [{ name: 'subjectAltName', altNames: [{ type: 2, value: 'localhost' }, { type: 7, ip: '127.0.0.1' }, { type: 7, ip: IP }] }],
  });
  const c = { ip: IP, key: p.private, cert: p.cert };
  fs.writeFileSync(file, JSON.stringify(c));
  return c;
}

const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
const PUBLIC = path.join(ROOT, 'public');
const THREE_DIR = path.join(ROOT, 'node_modules', 'three');
const ALIAS = { '/': 'index.html', '/controller': 'controller.html' };

async function handle(req, res) {
  try {
    const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (url === '/info') return res.writeHead(200, { 'content-type': MIME['.json'] }).end(JSON.stringify({ url: CTRL }));
    if (url === '/qr.svg') return res.writeHead(200, { 'content-type': MIME['.svg'] }).end(await QRCode.toString(CTRL, { type: 'svg', margin: 1 }));
    if (url === '/controller') console.log(`📱 controle aberto por ${req.socket.remoteAddress}`);
    // Modo compatível (iPhone recusa WebSocket com certificado local): SSE para receber, POST para enviar
    if (url === '/sse') {
      const q = new URL(req.url, 'http://x').searchParams, id = q.get('id');
      res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache', connection: 'keep-alive' });
      const conn = { kind: 'http', send: m => res.write(`data: ${JSON.stringify(m)}\n\n`) };
      sse.set(id, conn);
      join(conn, { id, name: q.get('name') });
      const ka = setInterval(() => res.write(':\n\n'), 15000);
      return req.on('close', () => { clearInterval(ka); if (sse.get(id) === conn) sse.delete(id); leave(conn); });
    }
    if (url === '/msg' && req.method === 'POST') {
      let body = '';
      req.on('data', c => (body += c).length > 4096 && req.destroy());
      return req.on('end', () => {
        try { const m = JSON.parse(body), c = sse.get(m.id); if (c) fromPlayer(c, m); } catch {}
        res.writeHead(204).end();
      });
    }
    const [base, rel] = url.startsWith('/three/') ? [THREE_DIR, url.slice(7)] : [PUBLIC, ALIAS[url] || url.slice(1)];
    const file = path.resolve(base, rel);
    if (!file.startsWith(base + path.sep)) return res.writeHead(403).end();
    fs.readFile(file, (err, data) => err
      ? res.writeHead(404).end('404')
      : res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream' }).end(data));
  } catch { res.writeHead(400).end(); }
}

// ---------- salas: 1 mesa + até 2 jogadores ----------
// Cada jogador tem uma conexão { kind, send(m) }: WebSocket ou SSE.
let table = null, lastState = null;
const players = [null, null], sse = new Map();
const send = (ws, m) => ws?.readyState === 1 && ws.send(JSON.stringify(m));
const roster = () => players.map(p => p && { name: p.name });
const notifyTable = () => send(table, { t: 'players', list: roster() });
const isPlayer = conn => conn.slot !== undefined && players[conn.slot]?.conn === conn;

function join(conn, m) {
  let slot = players.findIndex(p => p && p.id === m.id);   // reconexão do mesmo celular
  if (slot < 0) slot = players.indexOf(null);
  if (slot < 0) return conn.send({ t: 'full' });
  players[slot] = { conn, id: m.id, name: String(m.name || `Jogador ${slot + 1}`).slice(0, 16) };
  conn.slot = slot;
  conn.send({ t: 'welcome', slot });
  if (lastState) conn.send(lastState);
  console.log(`+ ${players[slot].name} entrou como J${slot + 1} (${conn.kind})`);
  notifyTable();
}
function leave(conn) {
  if (!isPlayer(conn)) return;
  console.log(`- ${players[conn.slot].name} saiu`);
  players[conn.slot] = null;
  notifyTable();
}
const fromPlayer = (conn, m) => isPlayer(conn) && send(table, { ...m, p: conn.slot });

function onConnection(ws) {
  const conn = { kind: 'ws', send: m => send(ws, m) };
  ws.alive = true;
  ws.on('pong', () => (ws.alive = true));
  ws.on('message', raw => {
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'hello') {
      if (m.role === 'table') { table = ws; ws.role = 'table'; return notifyTable(); }
      return join(conn, m);
    }
    if (ws.role === 'table') {
      if (m.t === 'state') { lastState = m; players.forEach(p => p && p.conn.send(m)); }
      return;
    }
    fromPlayer(conn, m);
  });
  ws.on('close', () => { if (ws === table) table = null; leave(conn); });
}

const servers = [http.createServer(handle).listen(PORT), https.createServer(certificate(), handle).listen(SPORT)];
const wss = servers.map(server => new WebSocketServer({ server }).on('connection', onConnection));

// derruba conexões mortas (celular que saiu do Wi-Fi) para liberar a vaga
setInterval(() => wss.forEach(w => w.clients.forEach(ws => {
  if (!ws.alive) return ws.terminate();
  ws.alive = false; ws.ping();
})), 10000);

console.log(`\n🎱 Sinuca rodando
  Mesa (TV/PC):  http://localhost:${PORT}   ou  http://${IP}:${PORT}
  Celulares:     ${CTRL}   (${ips[0]?.name || 'manual'})
  ${ips.length > 1 ? 'Outros IPs: ' + ips.slice(1).map(i => `${i.ip} (${i.name})`).join(', ') + '  → use HOST_IP=... se precisar' : ''}\n`);
