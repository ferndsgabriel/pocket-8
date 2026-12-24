// Mesa (TV/PC): renderização 3D, física, regras e comandos vindos dos celulares.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as P from './physics.js';
import * as G from './rules.js';
import QRCode from 'qrcode';
import { host, newRoom, ROOM_RE } from './net.js';
import * as AI from './ai.js';

const { R, W, H } = P;
const $ = s => document.querySelector(s);
const COLORS = ['#f5f1e6', '#f4c20d', '#1747c0', '#d5281e', '#57268e', '#f07316', '#0f7d46', '#7d1a1f', '#121212'];
const colorOf = id => COLORS[id > 8 ? id - 8 : id];

/* ---------------- cena ---------------- */
const LOW = location.search.includes('leve');                       // ?leve: para PCs/TVs bem fracos
const Mat = LOW ? THREE.MeshStandardMaterial : THREE.MeshPhysicalMaterial;
const TOP = 92;                                                     // altura da barra do placar (a mesa fica abaixo dela)
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(LOW ? 1 : Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = LOW ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.prepend(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x08090b);
scene.fog = new THREE.Fog(0x08090b, 5, 12);
if (!LOW) scene.environment = new THREE.PMREMGenerator(renderer).fromScene(new RoomEnvironment(), 0.04).texture;

const camera = new THREE.PerspectiveCamera(36, 1, 0.05, 40);
function resize() {
  const h = innerHeight - TOP, a = innerWidth / h, k = Math.max(1, 1.62 / a);
  renderer.setSize(innerWidth, h);
  camera.aspect = a;
  camera.position.set(0, 2.82 * k, 1.27 * k);
  camera.lookAt(0, 0, 0.06);
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

scene.add(new THREE.HemisphereLight(0xcfd8ff, 0x20160e, LOW ? 0.9 : 0.25));
for (const x of [-0.8, 0, 0.8]) {
  const s = new THREE.SpotLight(0xffeccc, 6, 5, 0.9, 0.6, 1.5);
  s.position.set(x, 1.45, 0);
  s.target.position.set(x, 0, 0);
  if (x && (!LOW || x < 0)) { s.castShadow = true; s.shadow.mapSize.setScalar(LOW ? 512 : 1024); s.shadow.bias = -0.0003; s.shadow.normalBias = 0.002; }
  scene.add(s, s.target);
}

/* ---------------- texturas procedurais ---------------- */
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
const feltTex = canvasTex(256, 256, (g, w, h) => {
  const d = g.createImageData(w, h);
  for (let i = 0; i < d.data.length; i += 4) d.data[i] = d.data[i + 1] = d.data[i + 2] = 222 + Math.random() * 33, d.data[i + 3] = 255;
  g.putImageData(d, 0, 0);
}, [10, 5]);
const woodTex = canvasTex(1024, 128, (g, w, h) => {
  g.fillStyle = '#4a2412'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 260; i++) {
    const y = Math.random() * h;
    g.strokeStyle = `rgba(${Math.random() < 0.5 ? '20,8,2' : '125,62,26'},${Math.random() * 0.35})`;
    g.lineWidth = Math.random() * 2.5;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= w; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + i) * 3);
    g.stroke();
  }
}, [2, 1]);

const feltMat = new THREE.MeshStandardMaterial({ color: 0x1d7044, roughness: 0.95, map: feltTex });
const cushionMat = new THREE.MeshStandardMaterial({ color: 0x175c38, roughness: 0.9, map: feltTex });
const woodMat = new Mat({ map: woodTex, roughness: 0.45, clearcoat: 0.8, clearcoatRoughness: 0.2 });
const blackMat = new THREE.MeshStandardMaterial({ color: 0x050403, roughness: 0.9, side: THREE.DoubleSide });
const leatherMat = new THREE.MeshStandardMaterial({ color: 0x24160d, roughness: 0.55, side: THREE.DoubleSide });
const pocketMat = new THREE.MeshStandardMaterial({ color: 0x1c120b, roughness: 0.8, side: THREE.DoubleSide });

/* ---------------- mesa ---------------- */
const V = (x, y) => new THREE.Vector2(x, -y);              // física (x,y) -> forma no plano XZ
const rect = (x, y) => new THREE.Shape([V(-x, -y), V(x, -y), V(x, y), V(-x, y)]);
const add = (m, y = 0) => { m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true; scene.add(m); return m; };
const extrude = (shape, depth, mat, y, bevel = 0.003) => {
  const m = add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 24 }), mat), y);
  m.castShadow = true;
  return m;
};

const felt = rect(W / 2 + 0.1, H / 2 + 0.1);
const PR = 0.014;                                           // folga entre a boca da caçapa e a madeira
for (const p of P.POCKETS) felt.holes.push(new THREE.Path().absarc(p.x, -p.y, p.r + PR, 0, Math.PI * 2, true));
add(new THREE.Mesh(new THREE.ShapeGeometry(felt, 32), feltMat));

// contorno com os pontos que caem dentro de uma caçapa empurrados para a borda dela:
// tabelas e madeira terminam em arco na boca, sem pontas verdes sobre o buraco
function trim(pts, extra) {
  const out = [];
  pts.forEach(([x1, y1], i) => {
    const [x2, y2] = pts[(i + 1) % pts.length], n = Math.max(1, Math.ceil(Math.hypot(x2 - x1, y2 - y1) / 0.004));
    for (let k = 0; k < n; k++) {
      let x = x1 + (x2 - x1) * k / n, y = y1 + (y2 - y1) * k / n;
      for (const p of P.POCKETS) {
        const pr = p.r + extra, dx = x - p.x, dy = y - p.y, d = Math.hypot(dx, dy);
        if (d < pr) { x = p.x + dx / d * pr; y = p.y + dy / d * pr; }
      }
      out.push(V(x, y));
    }
  });
  return out;
}
for (const c of P.CUSHIONS) extrude(new THREE.Shape(trim(c, PR + 0.002)), 0.036, cushionMat, 0, 0.002);

// madeira: retângulo externo menos (área de jogo ∪ caçapas)
const RW = 0.14, X = W / 2 + P.CW, Y = H / 2 + P.CW, rail = rect(X + RW, Y + RW);
rail.holes.push(new THREE.Path(trim([[-X, -Y], [X, -Y], [X, Y], [-X, Y]], PR)));
extrude(rail, 0.24, woodMat, -0.19, 0.006);

// caçapa: tubo escuro + borda de couro só do lado de fora (não cruza a boca por onde a bola entra)
for (const p of P.POCKETS) {
  const liner = new THREE.Mesh(new THREE.CylinderGeometry(p.r + PR, p.r - 0.004, 0.15, 40, 1, true), pocketMat);
  liner.position.set(p.x, -0.075, p.y);                     // do nível do feltro para baixo
  const bottom = add(new THREE.Mesh(new THREE.CircleGeometry(p.r + 0.01, 24), blackMat), -0.15);
  bottom.position.set(p.x, -0.15, p.y);
  const side = Math.abs(p.x) < 0.1, arc = side ? Math.PI : Math.PI * 1.5;
  const out = Math.atan2(side ? Math.sign(p.y) : p.y, side ? 0 : p.x);   // direção para fora da mesa
  const lipGeo = new THREE.TorusGeometry(p.r + PR, 0.007, 10, 40, arc).rotateZ(-arc / 2).rotateX(-Math.PI / 2);
  const lip = new THREE.Mesh(lipGeo, leatherMat);
  lip.position.set(p.x, 0.05, p.y);
  lip.rotation.y = -out;
  lip.castShadow = true;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(p.r + PR - 0.0005, p.r + PR - 0.0005, 0.05, 40, 1, true, Math.PI / 2 - out - arc / 2, arc), leatherMat);
  wall.position.set(p.x, 0.025, p.y);                       // parede de couro entre o feltro e a borda
  scene.add(liner, lip, wall);
}

const diamondGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.003, 4);
const diamondMat = new THREE.MeshStandardMaterial({ color: 0xf3ead2, roughness: 0.3, metalness: 0.3 });
const diamond = (x, z) => { const m = new THREE.Mesh(diamondGeo, diamondMat); m.position.set(x, 0.057, z); scene.add(m); };
for (let k = 1; k < 8; k++) if (k !== 4) for (const s of [-1, 1]) diamond(-W / 2 + k * W / 8, s * (Y + RW / 2));
for (let k = 1; k < 4; k++) for (const s of [-1, 1]) diamond(s * (X + RW / 2), -H / 2 + k * H / 4);

const body = new THREE.Mesh(new THREE.BoxGeometry(W + 0.32, 0.14, H + 0.32), woodMat);
body.position.y = -0.26; scene.add(body);
for (const sx of [-1, 0, 1]) for (const sz of [-1, 1]) {
  const leg = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.55, 0.15), woodMat);
  leg.position.set(sx * (W / 2 + 0.02), -0.6, sz * (H / 2 + 0.02)); leg.castShadow = true; scene.add(leg);
}
add(new THREE.Mesh(new THREE.PlaneGeometry(30, 30), new THREE.MeshStandardMaterial({ color: 0x17120f, roughness: 0.95 })), -0.88);

const markMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.16, depthWrite: false });
add(new THREE.Mesh(new THREE.PlaneGeometry(0.003, H), markMat), 0.001).position.x = P.HEAD_X;
add(new THREE.Mesh(new THREE.CircleGeometry(0.008, 16), markMat), 0.001).position.x = P.FOOT.x;

/* ---------------- bolas ---------------- */
const ballGeo = new THREE.SphereGeometry(R, LOW ? 32 : 48, LOW ? 20 : 32);
const meshes = Array.from({ length: 16 }, (_, id) => {
  // lisas: a bola toda de uma cor · listradas: branca com uma faixa larga da cor · 8: preta com o número
  const map = canvasTex(512, 256, (g, w, h) => {
    g.fillStyle = id > 8 ? COLORS[0] : colorOf(id); g.fillRect(0, 0, w, h);
    if (id > 8) { g.fillStyle = colorOf(id); g.fillRect(0, h * 0.3, w, h * 0.4); }
    if (!id) for (const x of [w / 4, w * 3 / 4]) { g.fillStyle = '#c0262d'; g.beginPath(); g.arc(x, h / 2, 7, 0, 7); g.fill(); }
    if (id === 8) for (const x of [w / 4, w * 3 / 4]) {
      g.fillStyle = COLORS[0]; g.beginPath(); g.arc(x, h / 2, 34, 0, 7); g.fill();
      g.fillStyle = '#111'; g.font = 'bold 44px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('8', x, h / 2 + 2);
    }
  });
  const m = new THREE.Mesh(ballGeo, new Mat(LOW ? { map, roughness: 0.25 } : { map, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03 }));
  m.castShadow = true;
  scene.add(m);
  return m;
});
const eul = new THREE.Euler();
const orient = m => { m.userData.fall = null; m.quaternion.setFromEuler(eul.set(-Math.PI / 2 + (Math.random() - 0.5) * 0.8, Math.random() * 6.28, 0, 'YXZ')); };

/* ---------------- taco e mira ---------------- */
const cueTex = canvasTex(8, 1024, (g, w, h) => {
  const band = (a, b, c) => { g.fillStyle = c; g.fillRect(0, a * h, w, (b - a) * h); };
  band(0, 0.012, '#2a6fd6'); band(0.012, 0.03, '#f2efe6'); band(0.03, 0.6, '#e2c38f');
  band(0.6, 0.62, '#111'); band(0.62, 0.97, '#3a1608'); band(0.7, 0.715, '#d9c27a'); band(0.97, 1, '#0c0c0c');
});
const cueGeo = new THREE.CylinderGeometry(0.0062, 0.0145, 1.46, 24);
cueGeo.rotateZ(-Math.PI / 2); cueGeo.translate(-0.73, 0, 0);    // ponta em x=0, cabo em x=-1.46
const cueMesh = new THREE.Mesh(cueGeo, new Mat({ map: cueTex, roughness: 0.35 }));
cueMesh.castShadow = true;
const cue = new THREE.Group(), cueTilt = new THREE.Group();
cueTilt.rotation.z = -0.09; cueTilt.add(cueMesh); cue.add(cueTilt); scene.add(cue);

const beamGeo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
const beam = (color, opacity) => {
  const m = new THREE.Mesh(beamGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false }));
  m.renderOrder = 2; scene.add(m); return m;
};
const aimBeam = beam(0xffffff, 0.55);                                   // assistente de mira: até onde a branca toca
const objBeam = beam(0xffd54a, 0.8), afterBeam = beam(0x7fd3ff, 0.55), bankBeam = beam(0xffffff, 0.3);   // assistente de direção
function setBeam(m, a, b, w = 0.005) {
  if (!a || !b) return void (m.visible = false);
  const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy);
  m.visible = L > 1e-3;
  m.position.set((a[0] + b[0]) / 2, 0.002, (a[1] + b[1]) / 2);
  m.scale.set(L, 1, w);
  m.rotation.y = -Math.atan2(dy, dx);
}
const ghost = new THREE.Mesh(ballGeo, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.22, depthWrite: false }));
scene.add(ghost);
const ringGeo = new THREE.RingGeometry(0.045, 0.058, 48).rotateX(-Math.PI / 2);
const ring = color => { const m = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, depthWrite: false })); scene.add(m); return m; };
const hitRing = ring(0xffffff), callRing = ring(0xffd54a);

/* ---------------- estado do jogo ---------------- */
let balls = P.rack(), rules = G.newRules(0), players = [null, null];
// Fases: lobby → count (contagem) → aim (posicionar, 30 s) → strike (barra de força) → shoot → moving → …
let aim = 0, phase = 'lobby', gap = 0.03, charge = 0, mouseCharge = null, anim = null, spin = null, shot = null, acc = 0;
const AIM_TIME = 80000, leaveTimers = [], LOBBY_MSG = 'Escaneie o QR com o celular para entrar';
const BOT_NAME = 'Máquina';
let botSlot = null, bot = null, botLevel = 'casual';  // lugar da máquina quando só 1 pessoa joga
// quem pausou (e quando) · assistentes de cada jogador: mira (onde a branca toca) e direção (para onde as bolas vão)
let paused = null, pauseT = 0, assist = [{ aim: true, dir: false }, { aim: true, dir: false }];
const nowT = () => (paused != null ? pauseT : performance.now());   // relógio do jogo: parado na pausa
function resume() { const d = performance.now() - pauseT; if (aimEnd) aimEnd += d; countEnd += d; paused = null; }
let aimEnd = 0, aimLeft = AIM_TIME, qrHidden = false, countEnd = 0, countTotal = 0, countSub = '', placeT = null;
rules.msg = LOBBY_MSG;
const timerOn = () => players.some(Boolean);          // sem celular (mouse) não tem cronômetro
meshes.forEach(orient);

const free = (x, y, skip) => Math.abs(x) <= W / 2 - R && Math.abs(y) <= H / 2 - R &&
  balls.every(b => b.id === skip || !b.on || Math.hypot(b.x - x, b.y - y) >= 2 * R + 1e-4);
const okCue = (x, y) => free(x, y, 0) && (!rules.kitchen || x <= P.HEAD_X);
function spot(id, x0, y0, ok) {
  for (let r = 0; r < 1.4; r += 0.015) for (let a = 0; a < 6.3; a += 0.25) {
    const x = x0 + r * Math.cos(a), y = y0 + r * Math.sin(a);
    if (ok(x, y)) return Object.assign(balls[id], { x, y, vx: 0, vy: 0, on: true });
  }
}
function moveCue(dx, dy) {
  const c = balls[0];
  const x = Math.max(-W / 2 + R, Math.min(rules.kitchen ? P.HEAD_X : W / 2 - R, c.x + dx)), y = Math.max(-H / 2 + R, Math.min(H / 2 - R, c.y + dy));
  if (okCue(x, y)) Object.assign(c, { x, y });
  else if (okCue(x, c.y)) c.x = x;
  else if (okCue(c.x, y)) c.y = y;
}
// pula a mira para a próxima bola válida (dir +1 = sentido horário na tela)
function snap(dir) {
  const c = balls[0];
  let best = null, bd = Infinity;
  for (const id of G.targets(rules, balls)) {
    const a = Math.atan2(balls[id].y - c.y, balls[id].x - c.x);
    let d = ((a - aim) * dir) % (2 * Math.PI);
    if (d < 0) d += 2 * Math.PI;
    if (d > 0.01 && d < bd) { bd = d; best = a; }
  }
  if (best != null) aim = best;
}

function startAim(ms = AIM_TIME) {
  phase = 'aim';
  charge = 0;
  aimEnd = timerOn() ? performance.now() + ms : 0;
}

// Tempo de mira esgotado: trava a mira; só a barra de força continua valendo
function lockAim(auto) {
  if (phase !== 'aim') return;
  const c = balls[0];
  if (rules.ballInHand && !okCue(c.x, c.y)) {
    if (!auto) return banner('Posição inválida para a branca', 'small');
    spot(0, c.x, c.y, okCue);
  }
  if (G.onEight(rules, balls, rules.turn) && rules.called == null) {
    const p = P.predict(balls, aim).pocket;
    if (p >= 0) rules.called = p;
    else if (!auto) return banner('Bola 8: escolha a caçapa no celular', 'small');
  }
  aimLeft = Math.max(5000, aimEnd - performance.now());
  phase = 'strike';
  charge = 0;
  if (auto) banner('Tempo esgotado: mira travada', 'small');
  hud(); sendState();
}

function shoot(power, sx = 0, sy = 0) {
  if ((phase !== 'aim' && phase !== 'strike') || paused != null) return;
  const c = balls[0];
  if (rules.ballInHand && !okCue(c.x, c.y)) return banner('Posição inválida para a branca', 'small');
  const eight = G.onEight(rules, balls, rules.turn);
  if (eight && rules.called == null) {
    const p = P.predict(balls, aim).pocket;
    if (p >= 0) rules.called = p;
  }
  shot = { firstHit: null, railAfter: false, pocketed: [], rails: new Set(), onEight: eight, eightPocket: null };
  spin = { top: +sy || 0, side: +sx || 0, done: false };
  // curva suave: o começo da barra dá tacadas fracas e precisas; o fim, a quebra forte
  anim = { t: 0, from: gap, speed: AI.speedOf(power) };
  phase = 'shoot';
  rules.ballInHand = false;
  sendState();
}

function handleEvents(ev) {
  for (const e of ev) {
    if (e.type === 'ball') {
      if (shot.firstHit == null && (e.a === 0 || e.b === 0)) shot.firstHit = e.a || e.b;
      sfx.ball(e.v);
    } else if (e.type === 'rail') {
      if (shot.firstHit != null) shot.railAfter = true;
      if (e.a) shot.rails.add(e.a);
      sfx.rail(e.v);
    } else {
      shot.pocketed.push(e.a);
      if (e.a === 8) shot.eightPocket = e.p;
      const p = P.POCKETS[e.p];
      meshes[e.a].userData.fall = { t: 0, x: p.x, z: p.y };
      sfx.pocket();
    }
  }
}

function endShot() {
  const shooter = rules.turn;
  G.evaluate(rules, { ...shot, breakRails: shot.rails.size }, balls);
  const foul = rules.ballInHand;
  if (rules.rerack) {
    const { turn, msg } = rules;
    balls = P.rack(); meshes.forEach(orient);
    rules = Object.assign(G.newRules(turn), { msg });
  }
  if (rules.respot8) { spot(8, P.FOOT.x, P.FOOT.y, (x, y) => free(x, y, 8)); rules.respot8 = false; }
  if (!balls[0].on) spot(0, P.HEAD_X - (rules.kitchen ? 0.12 : 0), 0, okCue);
  if (rules.winner != null) { phase = 'over'; banner(`🏆 ${nameOf(rules.winner)} venceu!`, '', 4000); }
  else {
    startAim();                                             // sem contagem entre as jogadas: só avisa de quem é a vez
    if (rules.turn !== shooter) { banner(`Vez ${deName(rules.turn)}`, 'small'); sfx.turn(); }
  }
  hud(); sendState();
}

function startCount(sec, sub) {
  phase = 'count'; countTotal = sec; countSub = sub; charge = 0;
  countEnd = performance.now() + sec * 1000;
}
function resetTable(first, msg) {
  balls = P.rack(); meshes.forEach(orient);
  rules = G.newRules(first);
  if (msg) rules.msg = msg;
  aim = 0;
}
// Nova partida: contagem de 5 s; quem perdeu a anterior quebra. Com 1 pessoa só, a máquina joga contra (no nível escolhido).
function newMatch(level) {
  const n = players.filter(Boolean).length;
  resetTable(rules.winner != null ? 1 - rules.winner : 0);
  botSlot = n === 1 ? players.findIndex(p => !p) : null;
  if (AI.LEVELS[level]) botLevel = level;
  paused = null;
  startCount(5, botSlot != null ? `Você contra a Máquina · ${AI.LEVELS[botLevel].name}` : 'Prepare-se!');
  hud(); sendState();
}
function toLobby(msg) {
  resetTable(0, msg); phase = 'lobby'; botSlot = null; paused = null;
  banner(msg, '', 4000);
  hud(); sendState();
}

// Vez da máquina: pensa um pouco, gira o taco até a mira escolhida, puxa e taca
function botTick(dt) {
  if (phase !== 'aim' || botSlot == null || rules.turn !== botSlot) return void (bot = null);
  bot ||= { t: 0, pull: 0 };
  bot.t += dt;
  if (bot.t < 1.4) return;
  if (!bot.plan) {
    const p = bot.plan = AI.plan(balls, rules, botLevel);   // já vem com o erro do nível
    if (p.place && okCue(...p.place)) Object.assign(balls[0], { x: p.place[0], y: p.place[1] });
    if (p.pocket != null && G.onEight(rules, balls, rules.turn)) rules.called = p.pocket;
    sendState();
    return;
  }
  const d = Math.atan2(Math.sin(bot.plan.ang - aim), Math.cos(bot.plan.ang - aim));
  if (Math.abs(d) > 1e-4) { aim += Math.sign(d) * Math.min(Math.abs(d), dt * (0.3 + Math.abs(d) * 2)); return; }
  bot.pull += dt / 0.9;
  charge = Math.min(1, bot.pull) * bot.plan.power;
  if (bot.pull >= 1.25) { bot = null; shoot(charge || 0.3, 0, 0); }
}

/* ---------------- sala (/<hash>) ---------------- */
let net = null;
const send = m => net?.send(m);
function openRoom(room) {
  if (location.pathname !== '/' + room) history.replaceState(null, '', '/' + room);
  const url = `${location.origin}/${room}/c`;
  $('#url').textContent = url.replace(/^https?:\/\//, '');
  QRCode.toString(url, { type: 'svg', margin: 1 }).then(svg => ($('#qr').innerHTML = svg));
  net = host(room, { onMessage, onPlayers, onStatus: s => ($('#net').textContent = s === 'ok' ? '' : `Conexão: ${s}…`) });
  $('#home')?.remove();
  hud(); sendState();
}

function sendState() {
  send({
    t: 'state', turn: rules.turn, groups: rules.groups, ballInHand: rules.ballInHand, kitchen: rules.kitchen,
    called: rules.called, winner: rules.winner, msg: rules.msg, phase, players: players.map(p => !!p),
    timeLeft: phase === 'aim' && aimEnd ? Math.max(0, (aimEnd - nowT()) / 1000) : null,
    countLeft: phase === 'count' ? Math.max(0, (countEnd - nowT()) / 1000) : null, countTotal, countSub,
    aim, names: [0, 1].map(nameOf), bot: botSlot, level: botLevel, paused, assist,
    balls: phase === 'shoot' || phase === 'moving' ? null : balls.filter(b => b.on).map(b => [b.id, +b.x.toFixed(4), +b.y.toFixed(4)]),
    onEight: [0, 1].map(p => G.onEight(rules, balls, p)), left: { solid: G.left(balls, 'solid'), stripe: G.left(balls, 'stripe') },
  });
}

function onMessage(m) {
  if (m.t === 'players') return onPlayers(m.list);
  if (m.p == null) return;
  if (m.t === 'start' || m.t === 'restart') return (phase === 'lobby' || phase === 'over') && newMatch(m.level);
  // menu de pausa do celular (vale para qualquer um dos dois)
  if (m.t === 'bye') return phase === 'lobby' ? null : toLobby(`${nameOf(m.p)} saiu: partida encerrada`);
  if (m.t === 'assist') { assist[m.p] = { aim: !!m.aim, dir: !!m.dir }; hud(); return sendState(); }
  if (m.t === 'pause') {
    if (m.on && paused == null && phase !== 'lobby' && phase !== 'over') { paused = m.p; pauseT = performance.now(); }
    else if (!m.on && paused === m.p) resume();
    return sendState();
  }
  if (paused != null) return;
  if (m.p !== rules.turn && (players[rules.turn] || rules.turn === botSlot)) return;   // só o jogador da vez
  if (m.t === 'aimTo' && phase === 'aim') aim = +m.a || 0;   // taco girado na tela do celular
  else if (m.t === 'aim' && phase === 'aim') aim -= m.d;
  else if (m.t === 'snap' && phase === 'aim') { snap(-Math.sign(m.dir)); sendState(); }
  else if (m.t === 'move' && phase === 'aim' && rules.ballInHand) {   // branca arrastada no feltro do celular
    moveCue(+m.dx || 0, +m.dy || 0);
    placeT ||= setTimeout(() => { placeT = null; sendState(); }, 150);
  }
  else if (m.t === 'lock') lockAim(false);
  else if (m.t === 'unlock' && phase === 'strike') { startAim(aimLeft); hud(); sendState(); }
  else if (m.t === 'charge' && (phase === 'aim' || phase === 'strike')) charge = Math.max(0, Math.min(1, +m.v || 0));
  else if (m.t === 'shoot') shoot(m.power, m.sx, m.sy);
  else if (m.t === 'call' && G.onEight(rules, balls, rules.turn)) { rules.called = m.pocket; sendState(); }
}

// Celular caiu e não voltou em 3 s (tela apagou, Wi-Fi caiu…): a partida é encerrada. Fechar o controle encerra na hora.
function onPlayers(list) {
  const prev = players;
  players = list;
  [0, 1].forEach(p => {
    if (players[p]) return clearTimeout(leaveTimers[p]);
    if (!prev[p]) return;
    if (paused === p) resume();
    if (phase === 'lobby') return;
    banner(`${prev[p].name} desconectou…`, 'small');
    leaveTimers[p] = setTimeout(() => !players[p] && phase !== 'lobby' && toLobby(`${prev[p].name} saiu: partida encerrada`), 3000);
  });
  if (botSlot != null && players[botSlot]) {          // alguém entrou no meio: assume o lugar da máquina
    banner(`${players[botSlot].name} assumiu o lugar da Máquina`, 'small');
    botSlot = null; bot = null;
  }
  if (phase === 'aim' && timerOn() && !aimEnd) aimEnd = performance.now() + AIM_TIME;
  if (phase === 'lobby' && players.every(Boolean)) return newMatch();   // os 2 entraram: começa a contagem
  rules.msg = phase === 'lobby' ? (players.some(Boolean) ? 'Esperando o 2º jogador… ou jogue contra a Máquina pelo celular' : LOBBY_MSG) : rules.msg;
  hud(); sendState();
}

/* ---------------- HUD ---------------- */
const nameOf = p => players[p]?.name || (p === botSlot ? BOT_NAME : `Jogador ${p + 1}`);
const deName = p => (p === botSlot && !players[p] ? 'da Máquina' : `de ${nameOf(p)}`);
const chip = id => `<i class="${id > 8 ? 'st' : id === 8 ? 'b8' : ''}" style="--c:${colorOf(id)}"></i>`;
function hud() {
  [0, 1].forEach(p => {
    const el = $('#p' + p), g = rules.groups[p];
    el.classList.toggle('on', rules.turn === p && rules.winner == null && phase !== 'lobby');
    el.querySelector('.name').textContent = nameOf(p) + (p === botSlot ? ` · ${AI.LEVELS[botLevel].name}` : '');
    el.querySelector('.status').textContent = !players[p] && p !== botSlot ? 'Aguardando celular…' : G.onEight(rules, balls, p) ? 'Na bola 8!' : g ? G.GROUP_NAME[g] : 'Mesa aberta';
    const A = players[p] && p !== botSlot ? assist[p] : {};
    el.querySelector('.tags').innerHTML = (A.aim ? '<b>Mira</b>' : '') + (A.dir ? '<b class="dir">Direção</b>' : '');
    el.querySelector('.balls').innerHTML = g ? (G.onEight(rules, balls, p) ? [8] : balls.filter(b => b.on && b.id && G.groupOf(b.id) === g).map(b => b.id)).map(chip).join('') : '';
  });
  $('#msg').textContent = rules.msg;
  // QR: grande sem ninguém; pequeno esperando o 2º; some com 2 jogadores ou partida em andamento
  const n = players.filter(Boolean).length;
  $('#join').classList.toggle('big', n === 0);
  $('#join').classList.toggle('hide', qrHidden || n === 2 || (n === 1 && phase !== 'lobby'));
}
let bannerT;
function banner(text, cls = '', ms = 2200) {
  const b = $('#banner');
  b.textContent = text; b.className = 'show ' + cls;
  clearTimeout(bannerT); bannerT = setTimeout(() => (b.className = ''), ms);
}

/* ---------------- som (sintetizado) ---------------- */
// No app o som já começa ligado; no navegador espera o primeiro clique.
let AC = null, lastSound = 0;
try { AC = new AudioContext(); } catch {}
const soundOn = () => AC?.state === 'running';
const soundHint = () => soundOn() && $('#sound')?.remove();
if (AC) AC.onstatechange = soundHint;
soundHint();
addEventListener('keydown', () => AC?.resume());
// tudo passa por um compressor (mais encorpado, sem estourar)
const master = AC && AC.createDynamicsCompressor();
if (master) { master.threshold.value = -18; master.ratio.value = 4; master.connect(AC.destination); }
function tone(f, d, v, type = 'sine', t0 = 0, drop = 0.6) {
  if (!soundOn() || v < 0.005) return;
  const t = AC.currentTime + t0, o = AC.createOscillator(), g = AC.createGain();
  o.type = type; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * drop, t + d);
  g.gain.setValueAtTime(Math.min(v, 0.8), t); g.gain.exponentialRampToValueAtTime(1e-4, t + d);
  o.connect(g).connect(master); o.start(t); o.stop(t + d);
}
// ruído filtrado: estalos de bola, baques de tabela, chocalho da caçapa
let noiseBuf = null;
function noise(d, freq, q, v, type = 'bandpass', t0 = 0) {
  if (!soundOn() || v < 0.005) return;
  if (!noiseBuf) {
    noiseBuf = AC.createBuffer(1, AC.sampleRate, AC.sampleRate);
    const ch = noiseBuf.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }
  const t = AC.currentTime + t0, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noiseBuf; f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.setValueAtTime(Math.min(v, 0.9), t); g.gain.exponentialRampToValueAtTime(1e-4, t + d);
  s.connect(f).connect(g).connect(master); s.start(t, Math.random() * 0.8); s.stop(t + d);
}
const limit = () => { const n = performance.now(); if (n - lastSound < 15) return false; lastSound = n; return true; };
const vol = (v, full) => Math.min(1, v / full) ** 1.3;          // velocidade do choque → volume
const sfx = {
  ball: v => limit() && (noise(0.05, 3400 + Math.random() * 900, 5, vol(v, 3) * 0.9), tone(1900 + Math.random() * 300, 0.03, vol(v, 3) * 0.25, 'sine', 0, 0.9)),
  rail: v => limit() && (noise(0.12, 380, 1.2, vol(v, 2.5) * 0.8, 'lowpass'), tone(110, 0.1, vol(v, 2.5) * 0.35, 'triangle')),
  pocket: () => {
    noise(0.22, 260, 1, 0.8, 'lowpass'); tone(85, 0.25, 0.45, 'sine', 0, 0.7);
    [0.07, 0.14, 0.23, 0.34].forEach((t0, i) => noise(0.06, 900 + Math.random() * 400, 3, 0.35 / (i + 1), 'bandpass', t0));
  },
  cue: v => { noise(0.04, 1700, 2.5, 0.35 + vol(v, 6) * 0.5); tone(620, 0.04, 0.25 + vol(v, 6) * 0.2, 'sine', 0, 0.8); },
  tick: () => tone(880, 0.09, 0.22, 'sine', 0, 0.98),
  turn: () => { tone(660, 0.12, 0.2, 'sine', 0, 1); tone(990, 0.18, 0.18, 'sine', 0.1, 1); },
};

/* ---------------- mouse/teclado (teste sem celular) ---------------- */
const ray = new THREE.Raycaster(), plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -R), hitPt = new THREE.Vector3();
const tablePoint = e => {
  const r = renderer.domElement.getBoundingClientRect();
  ray.setFromCamera({ x: (e.clientX - r.left) / r.width * 2 - 1, y: -((e.clientY - r.top) / r.height) * 2 + 1 }, camera);
  return ray.ray.intersectPlane(plane, hitPt) && [hitPt.x, hitPt.z];
};
let drag = false;
addEventListener('pointermove', e => {
  const p = tablePoint(e), c = balls[0];
  if (!p || phase !== 'aim' || rules.turn === botSlot) return;
  if (drag) moveCue(p[0] - c.x, p[1] - c.y);
  else if (mouseCharge == null) aim = Math.atan2(p[1] - c.y, p[0] - c.x);
});
renderer.domElement.addEventListener('pointerdown', e => {
  if (AC && !soundOn()) { AC.resume(); return; }
  if (phase === 'lobby' || phase === 'over') return newMatch();      // teste sem celular: clique inicia
  if ((phase !== 'aim' && phase !== 'strike') || rules.turn === botSlot) return;
  const p = tablePoint(e), c = balls[0];
  if (rules.ballInHand && p && Math.hypot(p[0] - c.x, p[1] - c.y) < 3 * R) drag = true;
  else mouseCharge = performance.now();
});
addEventListener('pointerup', () => {
  if (drag) drag = false;
  else if (mouseCharge != null) { const pw = Math.min(1, (performance.now() - mouseCharge) / 1200); mouseCharge = null; shoot(pw, 0, 0, true); }
});
addEventListener('keydown', e => {
  if (!net) return e.key === 'Enter' && $('#start').click();
  if (e.key === 'r' || e.key === 'R' || (e.key === 'Enter' && (phase === 'lobby' || phase === 'over'))) newMatch();
  if (e.key === 'q' || e.key === 'Q') { qrHidden = !qrHidden; hud(); }
  if (e.key === 'ArrowLeft') aim -= 0.003;
  if (e.key === 'ArrowRight') aim += 0.003;
});

/* ---------------- loop ---------------- */
const timerEl = $('#timer'), countEl = $('#count');
const clock = new THREE.Clock(), STEP = 1 / 1000, q = new THREE.Quaternion(), axis = new THREE.Vector3();
function frame() {
  const dt = Math.min(clock.getDelta(), 0.1);               // física em tempo real mesmo a 10 fps
  if (paused != null) {                                     // pausa: congela o jogo (os cronômetros usam nowT)
  } else if (phase === 'shoot') {
    anim.t += dt;
    gap = anim.from * Math.max(0, 1 - anim.t / 0.08);
    if (anim.t >= 0.08) {
      Object.assign(balls[0], { vx: Math.cos(aim) * anim.speed, vy: Math.sin(aim) * anim.speed });
      sfx.cue(anim.speed);
      phase = 'moving'; acc = 0;
    }
  } else if (phase === 'moving') {
    acc += dt;
    const ev = [];
    while (acc >= STEP) { P.step(balls, STEP, ev, spin); acc -= STEP; }
    handleEvents(ev);
    if (!P.moving(balls) && !meshes.some(m => m.userData.fall)) endShot();
  } else if (phase === 'aim' || phase === 'strike') {
    const pull = mouseCharge != null ? Math.min(1, (performance.now() - mouseCharge) / 1200) : charge;
    gap += (0.025 + pull * 0.22 - gap) * Math.min(1, dt * 18);
  }
  // contagem 1‥5 no início da partida (ou aviso de pausa)
  if (phase === 'count' && paused == null && performance.now() >= countEnd) { startAim(); hud(); sendState(); }
  const num = paused != null ? '⏸' : phase === 'count' ? String(Math.min(countTotal, Math.floor(countTotal - (countEnd - nowT()) / 1000) + 1)) : '';
  if (countEl.dataset.n !== num) {
    countEl.dataset.n = num;
    countEl.className = num ? 'show' : '';
    countEl.innerHTML = num ? '<b></b><span></span>' : '';
    if (num) { countEl.firstChild.textContent = num; countEl.lastChild.textContent = paused != null ? `Pausado por ${nameOf(paused)}` : countSub; if (paused == null) sfx.tick(); }
  }
  if (paused == null) botTick(dt);
  // cronômetro da etapa de mirar (o computador não tem)
  const botTurn = botSlot != null && rules.turn === botSlot;
  if (phase === 'aim' && (!timerOn() || botTurn)) aimEnd = 0;
  if (phase === 'aim' && aimEnd && paused == null && performance.now() > aimEnd) lockAim(true);
  const left = phase === 'aim' && aimEnd ? Math.ceil(Math.max(0, aimEnd - nowT()) / 1000) : null;
  const tt = phase === 'strike' ? 'TACADA!' : botTurn && phase === 'aim' ? 'pensando…' : left != null ? `${left / 60 | 0}:${String(left % 60).padStart(2, '0')}` : '';
  if (timerEl.textContent !== tt) { timerEl.textContent = tt; timerEl.classList.toggle('low', left != null && left <= 10); }
  draw(dt);
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// Inclinação mínima do taco para passar por cima da tabela, da madeira e de outras bolas
let lift = 0.09;
function cueLift(c) {
  const dx = -Math.cos(aim), dy = -Math.sin(aim);
  let need = 0.09;
  for (let s = R + gap; s < R + gap + 1.46; s += 0.02) {
    const x = c.x + dx * s, y = c.y + dy * s, ax = Math.abs(x), ay = Math.abs(y);
    if (ax > X + RW || ay > Y + RW) break;                     // já saiu da mesa
    let h = 0;
    if (ax > X || ay > Y) h = 0.058;                           // madeira
    else if (ax > W / 2 || ay > H / 2) h = 0.042;              // tabela
    else if (balls.some(b => b.on && b.id && Math.hypot(b.x - x, b.y - y) < R + 0.02)) h = 2 * R;
    if (h) need = Math.max(need, Math.asin(Math.min(1, (h + 0.0062 + 0.0083 * (s - R - gap) / 1.46 + 0.004 - R) / s)));
  }
  return Math.min(need, 1.2);
}

function draw(dt) {
  balls.forEach((b, i) => {
    const m = meshes[i], f = m.userData.fall;
    if (b.on) {
      m.visible = true;
      m.position.set(b.x, R, b.y);
      const v = Math.hypot(b.vx, b.vy);
      if (v > 0) m.quaternion.premultiply(q.setFromAxisAngle(axis.set(b.vy, 0, -b.vx).normalize(), v * dt / R));
    } else if (f) {
      f.t += dt;
      const k = Math.min(1, dt * 20);
      m.position.x += (f.x - m.position.x) * k; m.position.z += (f.z - m.position.z) * k;
      m.position.y = R - f.t * f.t * 3;
      if (f.t > 0.35) { m.userData.fall = null; m.visible = false; }
    } else m.visible = false;
  });

  const c = balls[0], aiming = phase === 'aim' || phase === 'strike';
  cue.visible = (aiming || phase === 'shoot') && c.on;
  if (cue.visible) {
    lift += (cueLift(c) - lift) * Math.min(1, dt * 12);
    cue.position.set(c.x, R, c.y); cue.rotation.y = -aim; cueTilt.rotation.z = -lift; cueMesh.position.x = -(R + gap);
  }

  // mira: linha até o ponto de contato + anel na bola que vai ser tocada (branco = vale, vermelho = falta)
  // assistentes do jogador da vez (cada um liga/desliga no menu do celular; na vez da máquina, valem os do humano)
  const who = rules.turn === botSlot ? 1 - botSlot : rules.turn, A = players[who] ? assist[who] : { aim: true, dir: false };
  const pr = aiming && c.on && (A.aim || A.dir) ? P.predict(balls, aim) : null, valid = new Set(phase === 'lobby' || phase === 'over' ? [] : G.targets(rules, balls));
  setBeam(aimBeam, A.aim && pr?.cue[0], pr?.cue[1]);
  setBeam(objBeam, A.dir && pr?.obj?.[0], pr?.obj?.[1], 0.007);         // bola tocada → para onde vai
  setBeam(afterBeam, A.dir && pr?.after?.[0], pr?.after?.[1]);          // branca depois do choque
  setBeam(bankBeam, A.dir && pr && pr.hit == null && pr.cue[1], pr?.cue[2]);   // branca depois da tabela
  ghost.visible = A.aim && !!pr?.ghost;
  if (ghost.visible) ghost.position.set(pr.ghost[0], R, pr.ghost[1]);
  hitRing.visible = A.aim && pr?.hit != null;
  if (hitRing.visible) {
    const b = balls[pr.hit];
    hitRing.position.set(b.x, 0.004, b.y);
    hitRing.material.color.setHex(valid.has(pr.hit) ? 0xffffff : 0xff4d4d);
    hitRing.material.opacity = 0.65 + Math.sin(performance.now() / 160) * 0.3;
  }
  callRing.visible = rules.called != null;
  if (callRing.visible) { const p = P.POCKETS[rules.called]; callRing.position.set(p.x, 0.005, p.y); callRing.scale.setScalar(1.25); }

  meshes[0].material.emissive.setHex(phase === 'aim' && rules.ballInHand && !okCue(c.x, c.y) ? 0x880000 : 0);
}

scene.traverse(o => { if (o.material && 'envMapIntensity' in o.material) o.material.envMapIntensity = 0.35; });
hud();
frame();
window.__ok = true;                       // avisa o diagnóstico do index.html que a mesa subiu
$('#boot')?.remove();
// "/" mostra o botão de iniciar (cria a sala); "/<hash>" já abre a sala
const room0 = location.pathname.split('/')[1];
if (ROOM_RE.test(room0)) openRoom(room0);
else $('#start').onclick = () => { AC?.resume(); openRoom(newRoom()); };
