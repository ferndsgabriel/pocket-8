// Celular = taco, deitado com o topo apontando para a tela.
// 1) Posicionar: girar o celular mira (30 s) e "OK" trava.  2) Atacar: puxar para trás e empurrar para frente.
const $ = s => document.querySelector(s);
const pid = localStorage.pid || (localStorage.pid = Math.random().toString(36).slice(2));
const SENS = 0.6, D2R = Math.PI / 180;
let ws, post = null, stop = () => {}, slot = -1, st = null, spin = { x: 0, y: 0 }, deadline = null;

const send = m => (post ? post(m) : ws?.readyState === 1 && ws.send(JSON.stringify(m)));
const status = t => ($('#err').textContent = t);
const buzz = p => navigator.vibrate?.(p);
const show = id => document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === id));
const mine = () => st && slot >= 0 && st.winner == null && (st.turn === slot || !st.players[st.turn]);
const stage = () => (mine() ? st.phase : null);   // 'aim' | 'strike' | ...

$('#name').value = localStorage.pname || '';
for (const id of ['inv', 'invShot']) {
  $('#' + id).checked = localStorage[id] === '1';
  $('#' + id).onchange = e => (localStorage[id] = e.target.checked ? '1' : '0');
}

$('#join').onsubmit = async e => {
  e.preventDefault();
  localStorage.pname = $('#name').value.trim();
  // iPhone pede permissão (precisa ser dentro do toque); Android libera sem perguntar.
  await Promise.all([window.DeviceMotionEvent, window.DeviceOrientationEvent]
    .filter(E => typeof E?.requestPermission === 'function')
    .map(E => E.requestPermission().catch(() => 'denied')));
  addEventListener('devicemotion', motion);
  addEventListener('deviceorientation', orient);
  setInterval(sensorStatus, 1000);
  connect();
  wake();
};

/* ---------- conexão ---------- */
function onMsg(m) {
  if (m.t === 'welcome') { slot = m.slot; show('s-play'); }
  else if (m.t === 'state') { st = m; render(); }
  else if (m.t === 'full') { status('Mesa cheia: já tem 2 jogadores.'); stop(); }
}
// Tenta WebSocket; se não abrir em 3 s (iPhone + certificado local), usa o modo compatível.
function connect() {
  status('Conectando à mesa…');
  let opened = false;
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  const timer = setTimeout(() => !opened && ws.close(), 3000);
  stop = () => { ws.stopped = true; ws.close(); };
  ws.onopen = () => { opened = true; clearTimeout(timer); send({ t: 'hello', role: 'player', id: pid, name: localStorage.pname }); };
  ws.onmessage = e => onMsg(JSON.parse(e.data));
  ws.onclose = () => { clearTimeout(timer); if (!ws.stopped) opened ? setTimeout(connect, 1500) : useHttp(); };
}
function useHttp() {
  status('Conectando à mesa (modo compatível)…');
  const es = new EventSource(`/sse?id=${pid}&name=${encodeURIComponent(localStorage.pname || '')}`);
  es.onmessage = e => onMsg(JSON.parse(e.data));
  es.onerror = () => slot < 0 && status('Sem conexão com a mesa. Confira se o celular está na mesma rede.');
  post = m => fetch('/msg', { method: 'POST', body: JSON.stringify({ ...m, id: pid }) }).catch(() => {});
  stop = () => es.close();
}

/* ---------- tela ---------- */
function render() {
  const my = mine(), sg = stage(), p = my ? st.turn : slot, g = st.groups[p];
  $('#me').textContent = `${localStorage.pname || 'Jogador'} · J${slot + 1}`;
  $('#info').textContent = st.onEight[p] ? 'Sua bola: a 8!' : g ? `${g === 'solid' ? 'Lisas' : 'Listradas'} · faltam ${st.left[g]}` : 'Mesa aberta';
  $('#turn').textContent = st.winner != null ? (st.winner === slot ? 'VOCÊ VENCEU 🏆' : 'Fim de jogo') : my ? 'SUA VEZ' : 'Aguarde';
  $('#turn').classList.toggle('me', my);
  $('#msg').textContent = st.msg;
  $('#wait').classList.toggle('hide', my || st.winner != null);
  $('#aim').classList.toggle('hide', sg !== 'aim');
  $('#strike').classList.toggle('hide', sg !== 'strike');
  $('#pad').classList.toggle('hide', !(sg === 'aim' && st.ballInHand));
  $('#pockets').classList.toggle('hide', !((sg === 'aim' || sg === 'strike') && st.onEight[st.turn]));
  document.querySelectorAll('#pockets button').forEach(b => b.classList.toggle('sel', +b.dataset.p === st.called));
  $('#again').classList.toggle('hide', st.winner == null);
  deadline = sg === 'aim' && st.timeLeft != null ? Date.now() + st.timeLeft * 1000 : null;
  $('#timer').classList.toggle('hide', !deadline);
  if (sg === 'strike' && !striking) { resetStroke(); buzz(30); }
  striking = sg === 'strike';
}
setInterval(() => {
  if (!deadline) return;
  const s = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
  $('#timer').textContent = s;
  $('#timer').classList.toggle('low', s <= 5);
}, 250);

/* ---------- sensores ---------- */
const g = { x: 0, y: 0, z: 9.8 };
const sensors = { motion: false, gyro: false, acc: false, orient: false };
let last = 0, aimAcc = 0, flick = 0, lastAlpha = null;
let v = 0, back = false, backAt = 0, peak = 0, fired = false, chargeV = 0, sentCharge = 0, striking = false;

function sensorStatus() {
  const el = $('#sensor');
  let text, bad = true;
  if (!isSecureContext) text = '⚠️ Abra pelo link https:// do QR: sem HTTPS o celular bloqueia os sensores.';
  else if (!sensors.motion) text = '⚠️ Sensores sem resposta. No Chrome: ⋮ › Configurações › Configurações do site › Sensores de movimento › Permitir. Depois recarregue a página.';
  else {
    bad = !sensors.acc || (!sensors.gyro && !sensors.orient);
    text = (sensors.gyro ? '✓ Giroscópio' : sensors.orient ? '• Sem giroscópio: mirando pela bússola' : '✗ Sem giroscópio: use ◀ ‹ › ▶')
      + ' · ' + (sensors.acc ? '✓ Acelerômetro' : '✗ Sem acelerômetro: use a tacada manual');
  }
  el.textContent = text;
  el.classList.toggle('bad', bad);
}

function motion(e) {
  const now = performance.now(), dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  const ag = e.accelerationIncludingGravity, la = e.acceleration, rr = e.rotationRate;
  sensors.motion = true;
  if (ag?.x != null) { sensors.acc = true; for (const k of ['x', 'y', 'z']) g[k] += (ag[k] - g[k]) * 0.08; }
  if (la?.y != null) sensors.acc = true;
  if (striking) return stroke(la?.y != null ? la.y : (ag?.y ?? g.y) - g.y, dt, now);
  if (rr?.alpha == null) return;
  sensors.gyro = true;
  // giro em torno do eixo vertical (vale com o celular deitado ou em pé)
  let yaw = (rr.beta * g.x + rr.gamma * g.y + rr.alpha * g.z) / (Math.hypot(g.x, g.y, g.z) || 1);
  if (stage() !== 'aim' || now - flick < 450) return;
  if ($('#inv').checked) yaw = -yaw;
  if (Math.abs(yaw) > 280) { flick = now; send({ t: 'snap', dir: Math.sign(yaw) }); buzz(15); }   // giro rápido: próxima bola
  else if (Math.abs(yaw) > 1.5) aimAcc += yaw * D2R * dt * SENS;                                   // giro lento: mira fina
}

// Sem giroscópio: usa a bússola (alpha) para mirar.
function orient(e) {
  if (e.alpha == null) return;
  sensors.orient = true;
  if (sensors.gyro || stage() !== 'aim') { lastAlpha = null; return; }
  if (lastAlpha != null) {
    let d = e.alpha - lastAlpha;
    if (d > 180) d -= 360;
    if (d < -180) d += 360;
    if (Math.abs(d) > 0.3) aimAcc += ($('#inv').checked ? -d : d) * D2R * SENS;
  }
  lastAlpha = e.alpha;
}

function resetStroke() { v = 0; back = false; peak = 0; fired = false; chargeV = 0; }
// Velocidade no eixo do comprimento (+ = para a frente). Só taca se primeiro foi para trás.
function stroke(a, dt, now) {
  if (fired) return;
  if ($('#invShot').checked) a = -a;
  v = v * 0.985 + a * dt;
  if (v < -0.1) { back = true; backAt = now; }
  else if (v < 0.2 && now - backAt > 2500) back = false;          // ficou parado: recomeça
  chargeV = back ? Math.max(0, Math.min(1, -v / 0.5)) : 0;
  if (!back || v < 0.2) return;
  if (v >= peak) peak = v;
  else if (v < peak * 0.85) fire((peak - 0.15) / 1.2);               // passou do pico: solta a tacada
}
function fire(power) {
  fired = true;
  send({ t: 'shoot', power: Math.max(0.03, Math.min(1, power)), sx: spin.x, sy: spin.y });
  buzz([30, 30, 60]);
}

setInterval(() => {
  if (aimAcc) { send({ t: 'aim', d: aimAcc }); aimAcc = 0; }
  if (striking && !fired && Math.abs(chargeV - sentCharge) > 0.02) { sentCharge = chargeV; send({ t: 'charge', v: chargeV }); }
  $('#meter').style.width = (striking ? chargeV * 100 : 0) + '%';
}, 40);

/* ---------- botões ---------- */
function hold(el, fn) {   // segurar = repetir
  let t;
  el.addEventListener('pointerdown', () => { fn(); t = setInterval(fn, 70); });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, () => clearInterval(t));
}
$('#ok').onclick = () => { send({ t: 'lock' }); buzz(20); };
$('#unlock').onclick = () => send({ t: 'unlock' });
$('#prev').onclick = () => send({ t: 'snap', dir: 1 });
$('#next').onclick = () => send({ t: 'snap', dir: -1 });
hold($('#fineL'), () => send({ t: 'aim', d: 0.004 }));
hold($('#fineR'), () => send({ t: 'aim', d: -0.004 }));
$('#manual').onclick = () => send({ t: 'shoot', power: $('#power').value / 100, sx: spin.x, sy: spin.y });
$('#again').onclick = () => send({ t: 'restart' });
document.querySelectorAll('#pockets button').forEach(b => (b.onclick = () => send({ t: 'call', pocket: +b.dataset.p })));

const sp = $('#spin');
function setSpin(e) {
  const r = sp.getBoundingClientRect();
  let x = (e.clientX - r.left) / r.width * 2 - 1, y = 1 - (e.clientY - r.top) / r.height * 2;
  const l = Math.hypot(x, y);
  if (l > 1) { x /= l; y /= l; }
  spin = { x, y };
  $('#dot').style.left = 50 + x * 40 + '%';
  $('#dot').style.top = 50 - y * 40 + '%';
}
sp.addEventListener('pointerdown', setSpin);
sp.addEventListener('pointermove', e => e.buttons && setSpin(e));

let padAt = null;   // bola na mão: arrastar move a branca
$('#pad').addEventListener('pointerdown', e => (padAt = [e.clientX, e.clientY]));
$('#pad').addEventListener('pointermove', e => {
  if (!padAt) return;
  send({ t: 'move', dx: (e.clientX - padAt[0]) * 0.003, dy: (e.clientY - padAt[1]) * 0.003 });
  padAt = [e.clientX, e.clientY];
});
for (const ev of ['pointerup', 'pointercancel']) $('#pad').addEventListener(ev, () => (padAt = null));

async function wake() { try { await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && wake());
