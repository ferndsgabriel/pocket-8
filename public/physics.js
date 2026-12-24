// Física 2D da mesa, em metros. x = comprimento, y = largura (centro da mesa = 0,0).
// Mesa de 9 pés oficial: 2,54 x 1,27 m, bolas de 57,15 mm.
export const R = 0.028575, W = 2.54, H = 1.27, CW = 0.05;
export const HEAD_X = -W / 4, FOOT = { x: W / 4, y: 0 };
const CM = 0.08, SM = 0.064;                       // boca das caçapas de canto / meio
const E_BALL = 0.94, E_RAIL = 0.75;                // restituição
const ROLL = 0.12, DRAG = 0.22, STOP = 0.008;      // atrito do pano

// 0..2 = lado de cima da tela (esq, meio, dir), 3..5 = lado de baixo
export const POCKETS = [
  { x: -W / 2 - 0.012, y: -H / 2 - 0.012, r: 0.068 }, { x: 0, y: -H / 2 - 0.03, r: 0.058 }, { x: W / 2 + 0.012, y: -H / 2 - 0.012, r: 0.068 },
  { x: -W / 2 - 0.012, y: H / 2 + 0.012, r: 0.068 }, { x: 0, y: H / 2 + 0.03, r: 0.058 }, { x: W / 2 + 0.012, y: H / 2 + 0.012, r: 0.068 },
];

// Tabelas: polígono [nariz A, nariz B, fundo B, fundo A]
const LONG = [[-W / 2 + CM, -H / 2], [-SM, -H / 2], [-SM - 0.012, -H / 2 - CW], [-W / 2 + CM - CW, -H / 2 - CW]];
const SHORT = [[-W / 2, H / 2 - CM], [-W / 2, -H / 2 + CM], [-W / 2 - CW, -H / 2 + CM - CW], [-W / 2 - CW, H / 2 - CM + CW]];
export const CUSHIONS = [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([sx, sy]) => LONG.map(([x, y]) => [x * sx, y * sy]))
  .concat([1, -1].map(sx => SHORT.map(([x, y]) => [x * sx, y])));
const SEGS = [].concat(...CUSHIONS.map(([a, b, b2, a2]) => [[...a2, ...a], [...a, ...b], [...b, ...b2]]));

export function rack() {
  const balls = Array.from({ length: 16 }, (_, id) => ({ id, x: 0, y: 0, vx: 0, vy: 0, on: true }));
  const rest = [1, 2, 3, 4, 5, 6, 7, 9, 10, 11, 12, 13, 14, 15].sort(() => Math.random() - 0.5);
  const solid = rest.splice(rest.findIndex(i => i < 8), 1)[0], stripe = rest.splice(rest.findIndex(i => i > 8), 1)[0];
  const [c1, c2] = Math.random() < 0.5 ? [solid, stripe] : [stripe, solid];
  const d = 2 * R + 0.0004;
  let n = 0, k = 0;
  for (let row = 0; row < 5; row++) for (let j = 0; j <= row; j++, n++) {
    const b = balls[n === 4 ? 8 : n === 10 ? c1 : n === 14 ? c2 : rest[k++]];
    b.x = FOOT.x + row * d * Math.sqrt(3) / 2;
    b.y = (j - row / 2) * d + (Math.random() - 0.5) * 0.0002;
  }
  balls[0].x = HEAD_X; balls[0].y = 0;
  return balls;
}

export const moving = balls => balls.some(b => b.on && (b.vx || b.vy));

function rail(b, [x1, y1, x2, y2], ev, spin) {
  const ex = x2 - x1, ey = y2 - y1;
  const t = Math.max(0, Math.min(1, ((b.x - x1) * ex + (b.y - y1) * ey) / (ex * ex + ey * ey)));
  const px = x1 + ex * t, py = y1 + ey * t, dx = b.x - px, dy = b.y - py, d2 = dx * dx + dy * dy;
  if (d2 >= R * R || d2 === 0) return;
  const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
  b.x = px + nx * R; b.y = py + ny * R;
  const vn = b.vx * nx + b.vy * ny;
  if (vn >= 0) return;
  b.vx -= (1 + E_RAIL) * vn * nx; b.vy -= (1 + E_RAIL) * vn * ny;
  if (b.id === 0 && spin?.side) {               // efeito lateral muda o ângulo de saída
    b.vx += -ny * spin.side * 0.3 * -vn; b.vy += nx * spin.side * 0.3 * -vn; spin.side *= 0.5;
  }
  ev.push({ type: 'rail', a: b.id, v: -vn });
}

// Avança a simulação h segundos. Eventos: ball | rail | pocket
export function step(balls, h, ev, spin) {
  for (const b of balls) {
    if (!b.on || (!b.vx && !b.vy)) continue;
    const v = Math.hypot(b.vx, b.vy), nv = v - (ROLL + DRAG * v) * h;
    if (nv < STOP) { b.vx = b.vy = 0; continue; }
    b.vx *= nv / v; b.vy *= nv / v;
    b.x += b.vx * h; b.y += b.vy * h;
  }
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (!a.on) continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (!b.on) continue;
      const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
      if (d2 >= 4 * R * R || d2 === 0) continue;
      const d = Math.sqrt(d2), nx = dx / d, ny = dy / d, o = (2 * R - d) / 2;
      a.x -= nx * o; a.y -= ny * o; b.x += nx * o; b.y += ny * o;
      const rv = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
      if (rv <= 0) continue;
      const pre = a.id === 0 && spin && !spin.done ? [a.vx, a.vy] : null;
      const k = rv * (1 + E_BALL) / 2;
      a.vx -= k * nx; a.vy -= k * ny; b.vx += k * nx; b.vy += k * ny;
      if (pre) { a.vx += pre[0] * spin.top * 0.55; a.vy += pre[1] * spin.top * 0.55; spin.done = true; } // siga / puxe
      ev.push({ type: 'ball', a: a.id, b: b.id, v: rv });
    }
  }
  for (const b of balls) {
    if (!b.on || (Math.abs(b.x) < W / 2 - R - 0.002 && Math.abs(b.y) < H / 2 - R - 0.002)) continue;
    let p = POCKETS.findIndex(p => Math.hypot(b.x - p.x, b.y - p.y) < p.r);
    if (p < 0 && (Math.abs(b.x) > W / 2 + 0.1 || Math.abs(b.y) > H / 2 + 0.1))   // segurança: escapou da mesa
      p = POCKETS.reduce((m, q, i) => Math.hypot(b.x - q.x, b.y - q.y) < Math.hypot(b.x - POCKETS[m].x, b.y - POCKETS[m].y) ? i : m, 0);
    if (p >= 0) { b.on = false; b.vx = b.vy = 0; ev.push({ type: 'pocket', a: b.id, p }); continue; }
    for (const s of SEGS) rail(b, s, ev, spin);
  }
}

const rayBox = (x, y, dx, dy) => {
  const X = W / 2 - R, Y = H / 2 - R;
  return Math.max(0, Math.min(dx > 0 ? (X - x) / dx : dx < 0 ? (-X - x) / dx : Infinity, dy > 0 ? (Y - y) / dy : dy < 0 ? (-Y - y) / dy : Infinity));
};
function rayPocket(x, y, dx, dy, tmax) {
  let best = -1, bt = Infinity;
  POCKETS.forEach((p, i) => {
    const t = (p.x - x) * dx + (p.y - y) * dy, perp = Math.abs((p.x - x) * dy - (p.y - y) * dx);
    if (t > 0 && t < tmax + 0.12 && perp < p.r * 0.7 && t < bt) { bt = t; best = i; }
  });
  return best;
}

// Linha de mira: bola fantasma, caminho da bola alvo (e caçapa prevista) e da branca depois do choque.
export function predict(balls, ang, top = 0) {
  const c = balls[0], dx = Math.cos(ang), dy = Math.sin(ang), tr = rayBox(c.x, c.y, dx, dy);
  let hit = null, th = Infinity;
  for (const b of balls) {
    if (!b.id || !b.on) continue;
    const fx = c.x - b.x, fy = c.y - b.y, B = fx * dx + fy * dy, disc = B * B - (fx * fx + fy * fy - 4 * R * R);
    if (disc < 0) continue;
    const t = -B - Math.sqrt(disc);
    if (t > -1e-6 && t < th) { th = t; hit = b; }
  }
  if (hit && th <= tr + 1e-6) {
    const gx = c.x + dx * th, gy = c.y + dy * th, nx = (hit.x - gx) / (2 * R), ny = (hit.y - gy) / (2 * R);
    const to = rayBox(hit.x, hit.y, nx, ny), d = dx * nx + dy * ny;
    const ax = dx - d * nx + dx * top * 0.55, ay = dy - d * ny + dy * top * 0.55, am = Math.hypot(ax, ay) || 1, L = 0.4 * Math.hypot(ax, ay);
    return {
      hit: hit.id, ghost: [gx, gy], cue: [[c.x, c.y], [gx, gy]],
      obj: [[hit.x, hit.y], [hit.x + nx * to, hit.y + ny * to]],
      after: [[gx, gy], [gx + ax / am * L, gy + ay / am * L]],
      pocket: rayPocket(hit.x, hit.y, nx, ny, to), scratch: -1,
    };
  }
  const px = c.x + dx * tr, py = c.y + dy * tr, vert = Math.abs(Math.abs(px) - (W / 2 - R)) < 1e-6;
  const rx = vert ? -dx : dx, ry = vert ? dy : -dy, t2 = Math.min(0.6, rayBox(px, py, rx, ry));
  return { hit: null, ghost: null, cue: [[c.x, c.y], [px, py], [px + rx * t2, py + ry * t2]], obj: null, after: null, pocket: -1, scratch: rayPocket(c.x, c.y, dx, dy, tr) };
}
