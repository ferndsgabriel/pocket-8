// Celular = taco. Giroscópio mira, acelerômetro mede a tacada.
const $ = s => document.querySelector(s);
const pid = localStorage.pid || (localStorage.pid = Math.random().toString(36).slice(2));
const SENS = 0.6, D2R = Math.PI / 180;
let ws, post = null, stop = () => {}, slot = -1, st = null, armed = false, spin = { x: 0, y: 0 };

const send = m => (post ? post(m) : ws?.readyState === 1 && ws.send(JSON.stringify(m)));
const status = t => ($('#err').textContent = t);
const buzz = p => navigator.vibrate?.(p);
const show = id => document.querySelectorAll('section').forEach(s => s.classList.toggle('on', s.id === id));
const mine = () => st && slot >= 0 && st.winner == null && (st.turn === slot || !st.players[st.turn]);

$('#name').value = localStorage.pname || '';
$('#inv').checked = localStorage.inv === '1';
$('#inv').onchange = e => (localStorage.inv = e.target.checked ? '1' : '0');

$('#join').onsubmit = async e => {
  e.preventDefault();
  localStorage.pname = $('#name').value.trim();
  if (!isSecureContext) $('#err').textContent = 'Abra pelo endereço https:// para liberar o giroscópio.';
  try {   // iOS: a permissão precisa ser pedida dentro do toque
    if (typeof window.DeviceMotionEvent?.requestPermission === 'function' && await DeviceMotionEvent.requestPermission() !== 'granted')
      $('#err').textContent = 'Sem permissão de movimento: use “Sem sensor?” para tacar.';
  } catch {}
  addEventListener('devicemotion', motion);
  connect();
  wake();
};

function onMsg(m) {
  if (m.t === 'welcome') { slot = m.slot; show('s-play'); }
  else if (m.t === 'state') { st = m; render(); }
  else if (m.t === 'full') { status('Mesa cheia: já tem 2 jogadores.'); stop(); }
}

// Tenta WebSocket; se não abrir em 3 s (iPhone + certificado local), cai para o modo compatível.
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
  es.onerror = () => slot < 0 && status('Sem conexão com a mesa. Confira se o celular está no mesmo Wi-Fi e o firewall do PC.');
  post = m => fetch('/msg', { method: 'POST', body: JSON.stringify({ ...m, id: pid }) }).catch(() => {});
  stop = () => es.close();
}

function render() {
  const my = mine(), g = st.groups[my ? st.turn : slot], p = my ? st.turn : slot;
  $('#me').textContent = `${localStorage.pname || 'Jogador'} · J${slot + 1}`;
  $('#info').textContent = st.onEight[p] ? 'Sua bola: a 8!' : g ? `${g === 'solid' ? 'Lisas' : 'Listradas'} · faltam ${st.left[g]}` : 'Mesa aberta';
  $('#turn').textContent = st.winner != null ? (st.winner === slot ? 'VOCÊ VENCEU 🏆' : 'Fim de jogo') : my ? 'SUA VEZ' : 'Aguarde';
  $('#turn').classList.toggle('me', my);
  $('#msg').textContent = st.msg;
  $('#pad').classList.toggle('hide', !(my && st.ballInHand && st.phase === 'aim'));
  $('#pockets').classList.toggle('hide', !(my && st.onEight[st.turn]));
  document.querySelectorAll('#pockets button').forEach(b => b.classList.toggle('sel', +b.dataset.p === st.called));
  $('#again').classList.toggle('hide', st.winner == null);
  for (const id of ['#hit', '#prev', '#next', '#manual']) $(id).disabled = !my || st.phase !== 'aim';
  if (armed && $('#hit').disabled) disarm();
}

/* ---------- sensores ---------- */
const g = { x: 0, y: 0, z: 9.8 };
let last = 0, aimAcc = 0, flick = 0, v = 0, back = 0, peak = 0, chargeV = 0;

function motion(e) {
  const now = performance.now(), dt = Math.min(0.05, (now - (last || now)) / 1000);
  last = now;
  const ag = e.accelerationIncludingGravity, la = e.acceleration, rr = e.rotationRate;
  if (ag?.x != null) for (const k of ['x', 'y', 'z']) g[k] += (ag[k] - g[k]) * 0.08;   // gravidade filtrada
  if (armed) return stroke(la?.y != null ? la.y : (ag?.y ?? 0) - g.y, dt);
  if (!mine() || rr?.alpha == null || now - flick < 450) return;
  // giro em torno do eixo vertical, seja qual for a posição do celular
  let yaw = (rr.beta * g.x + rr.gamma * g.y + rr.alpha * g.z) / (Math.hypot(g.x, g.y, g.z) || 1);
  if ($('#inv').checked) yaw = -yaw;
  if (Math.abs(yaw) > 280) { flick = now; send({ t: 'snap', dir: Math.sign(yaw) }); buzz(15); }   // giro rápido: próxima bola
  else if (Math.abs(yaw) > 1.5) aimAcc += yaw * D2R * dt * SENS;                                   // giro lento: mira fina
}

// Integra a aceleração no eixo do celular: primeiro puxa (define o "para trás"), depois empurra.
function stroke(a, dt) {
  v = v * 0.97 + a * dt;
  if (!back && Math.abs(v) > 0.12) back = Math.sign(v);
  if (!back) return;
  const fwd = -back * v;
  chargeV = Math.max(0, Math.min(1, -fwd / 0.5));
  if (fwd > 0.25) {
    if (fwd >= peak) peak = fwd;
    else if (fwd < peak * 0.85) fire((peak - 0.15) / 1.5);   // passou do pico: solta a tacada
  }
}

function fire(power) {
  send({ t: 'shoot', power: Math.max(0.03, Math.min(1, power)), sx: spin.x, sy: spin.y });
  buzz([30, 30, 60]);
  disarm();
}
function arm() {
  if ($('#hit').disabled) return;
  armed = true; v = back = peak = 0;
  $('#hit').classList.add('armed'); buzz(10);
}
function disarm() {
  armed = false; chargeV = 0;
  send({ t: 'charge', v: 0 });
  $('#hit').classList.remove('armed');
}
$('#hit').addEventListener('pointerdown', arm);
for (const ev of ['pointerup', 'pointercancel']) $('#hit').addEventListener(ev, () => armed && disarm());

setInterval(() => {
  if (aimAcc) { send({ t: 'aim', d: aimAcc }); aimAcc = 0; }
  if (armed) send({ t: 'charge', v: chargeV });
}, 40);

/* ---------- botões ---------- */
$('#prev').onclick = () => send({ t: 'snap', dir: 1 });
$('#next').onclick = () => send({ t: 'snap', dir: -1 });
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
