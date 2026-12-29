// Celular = taco. Arraste no feltro para girar o taco; puxe a barra lateral para baixo e solte para tacar.
// Endereço: /<sala>/c (vem do QR da mesa). A conexão é direta com a mesa (WebRTC).
import { Peer } from 'peerjs';
import { ICE, peerId, ROOM_RE } from './net.js';
import { LEVELS } from './ai.js';

const $ = s => document.querySelector(s);
const pid = localStorage.pid || (localStorage.pid = Math.random().toString(36).slice(2));
const room = location.pathname.split('/')[1];
const AIM = ['aim', 'strike'], MOVE_K = 0.002;
let peer = null, link = null, full = false, slot = -1, st = null;
let aimA = 0, aimT = null, lastTouch = 0, drag = null;
let spin = { x: 0, y: 0 }, pull = 0, barY = null, chargeAt = 0, used = false, usedAt = 0, hand = false;
let deadline = 0, countEnd = 0;

const send = m => link?.open && link.send(m);
const status = t => ($('#err').textContent = t);
const buzz = p => navigator.vibrate?.(p);
const show = id => document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === id));
const mine = () => st && slot >= 0 && st.winner == null && (st.turn === slot || (!st.players[st.turn] && st.bot !== st.turn));
const myPhase = () => (mine() && AIM.includes(st.phase) ? st.phase : null);
const nameOf = p => st.names?.[p] || `J${p + 1}`;
const deName = p => (p === st.bot && !st.players[p] ? 'da Máquina' : `de ${nameOf(p)}`);
let quit = false, levelsOpen = false;
// assistentes (cada jogador escolhe os seus): mira liga por padrão, direção não
const pref = k => k === 'aim' ? localStorage.assistAim !== '0' : localStorage.assistDir === '1';
const sendAssist = () => send({ t: 'assist', aim: pref('aim'), dir: pref('dir') });
const usando = a => !a ? '' : a.aim && a.dir ? 'usando assistente de mira e de direção' : a.aim ? 'usando assistente de mira' : a.dir ? 'usando assistente de direção' : 'sem assistentes';
const clock = t => `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`;
const setText = (el, v) => { v = String(v); if (el.textContent !== v) el.textContent = v; };

$('#name').value = localStorage.pname || '';
if (!ROOM_RE.test(room)) { status('Escaneie o QR code que aparece na mesa.'); $('#join').hidden = true; }
$('#join').onsubmit = e => {
  e.preventDefault();
  quit = false; full = false;
  localStorage.pname = $('#name').value.trim();
  $('#join button').disabled = true;
  connect(); wake();
};

/* ---------- conexão ---------- */
function onMsg(m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'welcome') { slot = m.slot; show('s-play'); resize(); sendAssist(); render(); }
  else if (m.t === 'full') { full = true; status('Mesa cheia: já tem 2 jogadores.'); show('s-join'); }
  else if (m.t === 'state') {
    const now = performance.now();
    st = m;
    if (m.timeLeft != null) deadline = now + m.timeLeft * 1000;
    if (m.countLeft != null) countEnd = now + m.countLeft * 1000;
    if (!AIM.includes(m.phase)) { used = false; hand = false; }
    if (!drag && now - lastTouch > 400 && typeof m.aim === 'number') aimA = m.aim;
    render();
  }
}
// Conecta na mesa da sala; se cair (tela apagou, troca de rede), tenta de novo sozinho.
let retryT = null, openT = null, fails = 0;
const DICA = 'Não deu para ligar este celular à mesa. Use o mesmo Wi-Fi da mesa e desligue VPN e Retransmissão Privada do iCloud (Ajustes › seu nome › iCloud).';
function connect() {
  clearTimeout(retryT); clearTimeout(openT); retryT = null;
  if (full || quit) return;
  peer?.destroy();
  status(fails ? `${DICA} Tentando de novo…` : 'Conectando à mesa…');
  const p = peer = new Peer({ debug: 0, config: ICE });
  const falhou = () => { if (p === peer && !link) { fails++; retry(DICA); } };
  openT = setTimeout(falhou, 15000);       // sem isso, conexão bloqueada pela rede fica "Conectando…" para sempre
  p.on('open', () => {
    const c = p.connect(peerId(room), { serialization: 'json', reliable: true });
    c.on('open', () => { clearTimeout(openT); fails = 0; link = c; status(''); c.send({ t: 'hello', id: pid, name: localStorage.pname }); });
    c.on('error', falhou);
    c.on('data', onMsg);
    c.on('close', () => { if (link === c) link = null; retry('Conexão perdida. Reconectando…'); });
  });
  p.on('error', e => p === peer && retry(e.type === 'peer-unavailable' ? 'Mesa não encontrada: confira se ela está aberta. Tentando de novo…' : `Sem conexão (${e.type}). Tentando de novo…`));
}
function retry(msg) {
  if (full || quit || retryT) return;
  clearTimeout(openT);
  status(msg);
  if (slot >= 0) show('s-join');
  retryT = setTimeout(() => { retryT = null; connect(); }, 2500);
}
setInterval(() => send({ t: 'ping' }), 1000);
addEventListener('pagehide', () => send({ t: 'bye' }));   // fechou o controle: a mesa encerra na hora

/* ---------- menu de pausa: continuar, assistentes de mira e direção, sair ---------- */
function menu(open) {
  $('#menu').hidden = !open;
  send({ t: 'pause', on: open });
  render();
}
$('#pauseBtn').onclick = () => menu(true);
$('#resume').onclick = () => menu(false);
$('#assistAim').onclick = () => { localStorage.assistAim = pref('aim') ? '0' : '1'; sendAssist(); render(); };
$('#assistDir').onclick = () => { localStorage.assistDir = pref('dir') ? '0' : '1'; sendAssist(); render(); };
$('#quit').onclick = () => {
  send({ t: 'bye' });
  quit = true; clearTimeout(openT); clearTimeout(retryT); $('#menu').hidden = true;
  setTimeout(() => { link?.close(); peer?.destroy(); link = null; }, 300);
  slot = -1; st = null;
  show('s-join'); $('#join button').disabled = false;
  status('Você saiu da partida. Para voltar, toque em "Entrar na mesa".');
};
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && !link && localStorage.pname && slot >= 0 && connect());

/* ---------- mira: arrastar no feltro gira o taco ---------- */
const felt = $('#felt'), ctx = felt.getContext('2d');
function setAim(a) {
  aimA = a; lastTouch = performance.now();
  aimT ||= setTimeout(flushAim, 40);
}
function flushAim() { clearTimeout(aimT); aimT = null; send({ t: 'aimTo', a: +aimA.toFixed(4) }); }
// segurar o taco: ele gira em volta da branca junto com o dedo (como se estivesse na mão)
function polar(e) {
  const r = felt.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
  return { a: Math.atan2(y, x), d: Math.hypot(x, y), s: Math.min(r.width, r.height) };
}
felt.onpointerdown = e => {
  if (!myPhase()) return;
  felt.setPointerCapture(e.pointerId);
  drag = { x: e.clientX, y: e.clientY, a: polar(e).a };
  render();
};
felt.onpointermove = e => {
  if (!drag) return;
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y, p = polar(e);
  let da = p.a - drag.a;
  da -= Math.round(da / (2 * Math.PI)) * 2 * Math.PI;
  Object.assign(drag, { x: e.clientX, y: e.clientY, a: p.a });
  if (hand) return send({ t: 'move', dx: dx * MOVE_K, dy: dy * MOVE_K });
  if (myPhase() === 'aim' && p.d > p.s * 0.12) setAim(aimA + da);   // perto da bola o giro fica impreciso: ignora
};
felt.onpointerup = felt.onpointercancel = () => { drag = null; lastTouch = performance.now(); render(); };

/* ---------- barra de força: puxa para baixo, soltou = tacada ---------- */
const bar = $('#bar');
bar.onpointerdown = e => {
  if (!myPhase() || used) return;
  bar.setPointerCapture(e.pointerId);
  barY = e.clientY;
};
bar.onpointermove = e => {
  if (barY == null) return;
  pull = Math.max(0, Math.min(1, (e.clientY - barY) / (bar.clientHeight * 0.8)));
  const now = performance.now();
  if (now - chargeAt > 50) { chargeAt = now; send({ t: 'charge', v: +pull.toFixed(3) }); }
  render();
};
bar.onpointerup = () => {
  if (barY == null) return;
  barY = null;
  if (pull > 0.05 && myPhase()) {
    flushAim();
    send({ t: 'shoot', power: +pull.toFixed(3), sx: +spin.x.toFixed(2), sy: +spin.y.toFixed(2) });
    used = true; usedAt = performance.now(); hand = false;
    buzz(40);
    setTimeout(render, 2600);       // se a mesa recusar (branca em posição inválida), libera de novo
  } else send({ t: 'charge', v: 0 });
  pull = 0; render();
};
bar.onpointercancel = () => { if (barY == null) return; barY = null; pull = 0; send({ t: 'charge', v: 0 }); render(); };

/* ---------- efeito: onde o taco bate na branca ---------- */
const pad = $('#spin');
function setSpin(e) {
  const r = pad.getBoundingClientRect();
  let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = -(((e.clientY - r.top) / r.height) * 2 - 1);
  const l = Math.hypot(x, y);
  if (l > 0.8) { x *= 0.8 / l; y *= 0.8 / l; }
  spin = { x, y }; render();
}
pad.onpointerdown = e => { pad.setPointerCapture(e.pointerId); pad.held = true; setSpin(e); };
pad.onpointermove = e => pad.held && setSpin(e);
pad.onpointerup = pad.onpointercancel = () => (pad.held = false);
pad.ondblclick = () => { spin = { x: 0, y: 0 }; render(); };

/* ---------- botões ---------- */
document.querySelectorAll('[data-snap]').forEach(b => (b.onclick = () => myPhase() === 'aim' && send({ t: 'snap', dir: +b.dataset.snap })));
document.querySelectorAll('[data-fine]').forEach(b => {
  let to, iv;
  const step = () => myPhase() === 'aim' && setAim(aimA + b.dataset.fine * 0.003);
  const end = () => { clearTimeout(to); clearInterval(iv); };
  b.onpointerdown = () => { step(); to = setTimeout(() => (iv = setInterval(step, 60)), 350); };
  b.onpointerup = b.onpointerleave = b.onpointercancel = end;
});
$('#hand').onclick = () => { hand = !hand; render(); };
// sozinho na sala: escolhe o nível da máquina antes de começar
const HINT = { noob: 'erra muito', iniciante: 'aprendendo', casual: 'tranquilo', experiente: 'acerta bastante', jogador: 'joga posição', deus: 'quase impossível' };
Object.entries(LEVELS).forEach(([k, L]) => {
  const b = document.createElement('button');
  b.innerHTML = `${L.name}<small>${HINT[k]}</small>`;
  b.onclick = () => { levelsOpen = false; send({ t: 'start', level: k }); render(); };
  $('#levels').appendChild(b);
});
$('#ovBtn').onclick = () => {
  if (st.players.filter(Boolean).length === 1) { levelsOpen = true; render(); }
  else send({ t: 'start' });
};
['↖', '↑', '↗', '↙', '↓', '↘'].forEach((s, i) => {
  const b = document.createElement('button');
  b.textContent = s;
  b.onclick = () => send({ t: 'call', pocket: i });
  $('#pk').appendChild(b);
});

/* ---------- tela ---------- */
function render() {
  if (!st || slot < 0) return;
  const ph = myPhase(), n = st.players.filter(Boolean).length, g = st.groups?.[slot];
  if (used && performance.now() - usedAt > 2500) used = false;
  setText($('#me'), `${localStorage.pname || 'Jogador'} · J${slot + 1}`);
  setText($('#info'), g ? `${g === 'solid' ? 'Lisas' : 'Listradas'} · faltam ${st.left[g]}` : '');
  setText($('#turn'), st.winner != null ? (st.winner === slot ? 'VOCÊ VENCEU 🏆' : 'Fim de jogo') : ph ? 'SUA VEZ' : st.phase === 'lobby' ? 'Sala' : 'Aguarde');
  $('#turn').classList.toggle('me', !!ph);
  setText($('#msg'), st.msg || '');

  let big = '', txt = '', btn = '';
  const idle = st.phase === 'lobby' || st.phase === 'over';
  if (!idle) levelsOpen = false;
  if (st.paused != null && st.paused !== slot) { big = '⏸'; txt = `Pausado por ${nameOf(st.paused)}`; }
  else if (st.phase === 'lobby') { big = '🎱'; txt = levelsOpen ? 'Escolha o nível da Máquina' : n === 1 ? 'Esperando o 2º jogador… ou jogue contra a Máquina' : '2/2 jogadores na mesa'; btn = n === 1 ? 'Jogar contra a Máquina' : 'Iniciar partida'; }
  else if (st.phase === 'over') { big = st.winner === slot ? '🏆' : '🎱'; txt = levelsOpen ? 'Escolha o nível da Máquina' : `${nameOf(st.winner)} venceu!`; btn = n === 1 ? 'Jogar de novo' : 'Nova partida'; }
  else if (st.phase === 'count') txt = st.countSub || '';
  else if (!ph) { big = AIM.includes(st.phase) ? '👀' : '⏳'; txt = AIM.includes(st.phase) ? `Vez ${deName(st.turn)}` : 'Bolas rolando…'; if (AIM.includes(st.phase) && st.bot !== st.turn) txt += '\n' + usando(st.assist?.[st.turn]); }
  $('#ov').classList.toggle('on', st.phase === 'count' || !!txt);
  if (st.phase !== 'count' || big) setText($('#ovBig'), levelsOpen ? '' : big);
  setText($('#ovTxt'), txt);
  $('#levels').hidden = !(levelsOpen && idle);
  if (levelsOpen) btn = '';
  for (const [id, k, nome] of [['#assistAim', 'aim', 'mira'], ['#assistDir', 'dir', 'direção']]) {
    setText($(id), `Assistente de ${nome}: ${pref(k) ? 'ligado' : 'desligado'}`);
    $(id).classList.toggle('on', pref(k));
  }
  $('#ovBtn').hidden = !btn;
  setText($('#ovBtn'), btn);

  $('#eight').hidden = !(ph && st.onEight?.[st.turn]);
  [...$('#pk').children].forEach((b, i) => b.classList.toggle('on', st.called === i));
  const canHand = ph === 'aim' && st.ballInHand;
  if (!canHand) hand = false;
  $('#hand').hidden = !canHand;
  $('#hand').classList.toggle('on', hand);
  setText($('#tip'), !ph ? '' : ph === 'strike' ? 'Mira travada: puxe a barra' : hand ? 'Arraste para mover a branca' : drag ? '' : 'Segure o taco e gire');

  const off = !ph || used;
  bar.classList.toggle('off', off);
  $('#fill').style.height = `${pull * 100}%`;
  $('#knob').style.transform = `translateY(${pull * (bar.clientHeight * 0.8)}px)`;
  setText($('#knob'), used ? '✓' : pull > 0 ? `${Math.round(pull * 100)}` : '▼');
  $('#dot').style.left = `${50 + spin.x * 50}%`;
  $('#dot').style.top = `${50 - spin.y * 50}%`;
}

function resize() {
  const d = devicePixelRatio || 1, b = felt.getBoundingClientRect();
  felt.width = Math.max(1, b.width * d) | 0;
  felt.height = Math.max(1, b.height * d) | 0;
}
addEventListener('resize', () => { resize(); render(); });

// Taco afinando da ponta (azul) ao cabo (escuro)
const CUE = [[0, '#3a7bd5'], [0.015, '#3a7bd5'], [0.016, '#f4f1ea'], [0.04, '#f4f1ea'], [0.041, '#ecd3a0'], [0.62, '#d4a865'], [0.63, '#1b1b1b'], [0.645, '#1b1b1b'], [0.646, '#5a2a12'], [1, '#2a1208']];
function draw() {
  const w = felt.width, h = felt.height, d = w / (felt.clientWidth || 1), cx = w / 2, cy = h / 2, s = Math.min(w, h);
  const bg = ctx.createRadialGradient(cx, cy, s * 0.1, cx, cy, Math.max(w, h) * 0.7);
  bg.addColorStop(0, '#23894f'); bg.addColorStop(1, '#0f4a2b');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, w, h);
  const ph = myPhase(), r = s * 0.065, dx = Math.cos(aimA), dy = Math.sin(aimA), far = Math.hypot(w, h);

  ctx.lineWidth = 2 * d;
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.beginPath(); ctx.arc(cx, cy, s * 0.42, 0, 7); ctx.stroke();
  if (!hand) {                                           // linha de mira
    ctx.setLineDash([10 * d, 8 * d]);
    ctx.strokeStyle = 'rgba(255,255,255,.7)';
    ctx.beginPath(); ctx.moveTo(cx + dx * r * 1.4, cy + dy * r * 1.4); ctx.lineTo(cx + dx * far, cy + dy * far); ctx.stroke();
    ctx.setLineDash([]);
  }
  const ball = ctx.createRadialGradient(cx - r * 0.35, cy - r * 0.35, r * 0.1, cx, cy, r);
  ball.addColorStop(0, '#fff'); ball.addColorStop(1, '#c9c4b8');
  ctx.shadowColor = 'rgba(0,0,0,.45)'; ctx.shadowBlur = 8 * d; ctx.shadowOffsetY = 3 * d;
  ctx.fillStyle = ball; ctx.beginPath(); ctx.arc(cx, cy, r, 0, 7); ctx.fill();
  if (hand) {
    ctx.shadowColor = 'transparent';
    ctx.setLineDash([6 * d, 6 * d]); ctx.strokeStyle = '#ffd54a';
    ctx.beginPath(); ctx.arc(cx, cy, r * 1.8, 0, 7); ctx.stroke(); ctx.setLineDash([]);
    return;
  }
  const start = r + 6 * d + (barY != null ? pull : 0) * s * 0.28, len = Math.max(w, h) * 0.9;
  ctx.save();
  ctx.globalAlpha = ph ? 1 : 0.35;
  if (drag && !hand) { ctx.shadowColor = 'rgba(255,213,74,.9)'; ctx.shadowBlur = 16 * d; ctx.shadowOffsetY = 0; }   // taco seguro: brilha
  ctx.translate(cx, cy); ctx.rotate(aimA + Math.PI);
  const cg = ctx.createLinearGradient(start, 0, start + len, 0);
  CUE.forEach(([o, c]) => cg.addColorStop(o, c));
  ctx.fillStyle = cg;
  ctx.beginPath();
  ctx.moveTo(start, -5 * d); ctx.lineTo(start + len, -13 * d); ctx.lineTo(start + len, 13 * d); ctx.lineTo(start, 5 * d);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.shadowColor = 'transparent';
}

function loop() {
  requestAnimationFrame(loop);
  if (!st || slot < 0) return;
  const now = performance.now(), ph = myPhase();
  if (st.phase === 'count' && st.paused == null) {
    const left = Math.max(0, countEnd - now) / 1000;
    setText($('#ovBig'), Math.min(st.countTotal, Math.floor(st.countTotal - left) + 1));
  }
  setText($('#timer'), ph === 'aim' && st.timeLeft != null ? clock(Math.ceil(Math.max(0, deadline - now) / 1000)) : ph === 'strike' ? 'TACADA!' : '');
  draw();
}
loop();

async function wake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
