// Sala da mesa: a mesa é o "servidor" e os celulares conectam direto nela (WebRTC via PeerJS).
// Assim o site é só arquivo estático (Vercel) e cada partida tem seu próprio endereço /<sala>.
import { Peer } from 'peerjs';

// Servidores que ajudam celular e mesa a se acharem. Os TURN padrão do PeerJS saíram do ar.
// Para funcionar entre redes diferentes (4G, Wi-Fi que isola aparelhos), acrescente um TURN aqui:
// { urls: 'turn:servidor:3478', username: '...', credential: '...' }
export const ICE = { iceServers: [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
] };

export const ROOM_RE = /^[a-z0-9]{6}$/;
export const peerId = room => `pocket8-${room}`;
export const newRoom = () => Array.from({ length: 6 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.random() * 31 | 0]).join('');

export function host(room, { onMessage, onPlayers, onStatus = () => {} }) {
  const players = [null, null];
  let peer, last = null;
  const list = () => players.map(p => p && { name: p.name });

  function start() {
    peer = new Peer(peerId(room), { debug: 0, config: ICE });
    peer.on('open', () => onStatus('ok'));
    peer.on('connection', conn => {
      conn.on('data', m => handle(conn, m));
      conn.on('close', () => drop(conn));
      conn.on('error', () => drop(conn));
    });
    peer.on('disconnected', () => { onStatus('reconectando'); setTimeout(() => !peer.destroyed && peer.reconnect(), 1500); });
    peer.on('error', e => {
      onStatus(e.type);
      if (e.type === 'unavailable-id' || e.type === 'network' || e.type === 'server-error') { peer.destroy(); setTimeout(start, 3000); }
    });
  }
  function handle(conn, m) {
    if (!m || typeof m !== 'object') return;
    conn.seen = Date.now();
    if (m.t === 'hello') return join(conn, m);
    if (m.t === 'ping' || players[conn.slot]?.conn !== conn) return;
    onMessage({ ...m, p: conn.slot });
  }
  function join(conn, m) {
    let slot = players.findIndex(p => p && p.id === m.id);     // mesmo celular voltando
    if (slot < 0) slot = players.indexOf(null);
    if (slot < 0) { conn.send({ t: 'full' }); return setTimeout(() => conn.close(), 500); }
    const old = players[slot]?.conn;
    players[slot] = { conn, id: String(m.id), name: String(m.name || `Jogador ${slot + 1}`).slice(0, 16) };
    conn.slot = slot;
    if (old && old !== conn) old.close();
    conn.send({ t: 'welcome', slot });
    if (last) conn.send(last);
    onPlayers(list());
  }
  function drop(conn) {
    if (players[conn.slot]?.conn !== conn) return;
    players[conn.slot] = null;
    onPlayers(list());
  }
  // celular que parou de mandar sinal (tela apagou, saiu do Wi-Fi) é desconectado
  setInterval(() => players.forEach(p => p && Date.now() - p.conn.seen > 4000 && (drop(p.conn), p.conn.close())), 1000);
  start();
  return { send(m) { last = m; players.forEach(p => p?.conn.open && p.conn.send(m)); } };
}
