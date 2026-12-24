// Computador: joga quando só uma pessoa entrou na partida.
// Procura tacadas diretas (bola fantasma) para cada bola válida × caçapa, simula as melhores
// na física de verdade e escolhe a primeira que encaçapa sem falta. A mesa soma um errinho na mira.
import * as P from './physics.js';
import * as G from './rules.js';

const { R, W, H } = P;
export const speedOf = p => 0.25 + Math.max(0, Math.min(1, +p || 0)) ** 1.6 * 6;   // força da barra → m/s

function blocked(balls, x1, y1, x2, y2, skip) {
  const dx = x2 - x1, dy = y2 - y1, L2 = dx * dx + dy * dy || 1e-9;
  return balls.some(b => {
    if (!b.on || skip.includes(b.id)) return false;
    const t = Math.max(0, Math.min(1, ((b.x - x1) * dx + (b.y - y1) * dy) / L2));
    return Math.hypot(x1 + dx * t - b.x, y1 + dy * t - b.y) < 2 * R - 1e-4;
  });
}

// tacadas diretas possíveis, da mais fácil para a mais difícil
function candidates(balls, s, c = balls[0]) {
  const out = [];
  for (const id of G.targets(s, balls)) {
    const b = balls[id];
    P.POCKETS.forEach((p, pocket) => {
      const dx = p.x - b.x, dy = p.y - b.y, L = Math.hypot(dx, dy), ux = dx / L, uy = dy / L;
      const gx = b.x - ux * 2 * R, gy = b.y - uy * 2 * R, ax = gx - c.x, ay = gy - c.y, D = Math.hypot(ax, ay);
      if (D < 1e-3) return;
      const cos = (ax * ux + ay * uy) / D;
      if (cos < 0.3) return;                                            // corte fino demais
      if (blocked(balls, c.x, c.y, gx, gy, [0, id]) || blocked(balls, b.x, b.y, p.x, p.y, [0, id])) return;
      out.push({ id, pocket, ang: Math.atan2(ay, ax), score: cos * cos / (0.4 + D + 1.6 * L), power: Math.min(0.9, 0.3 + 0.16 * (D + L / cos)) });
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function simulate(balls, ang, power, maxT = 7) {
  const bs = balls.map(b => ({ ...b })), v = speedOf(power), ev = [], pocketed = [];
  Object.assign(bs[0], { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v });
  let first = null;
  for (let t = 0; t < maxT && P.moving(bs); t += 0.001) {
    ev.length = 0;
    P.step(bs, 0.001, ev, null);
    for (const e of ev) {
      if (e.type === 'ball' && first == null && (e.a === 0 || e.b === 0)) first = e.a || e.b;
      if (e.type === 'pocket') pocketed.push(e.a);
    }
  }
  return { first, pocketed };
}

// → { place?: [x, y], ang, power, pocket? }
export function plan(balls, s) {
  if (s.breakShot) {                                                    // quebra: forte no ápice do triângulo
    const apex = balls.filter(b => b.on && b.id).reduce((a, b) => (b.x < a.x ? b : a));
    return { ang: Math.atan2(apex.y - balls[0].y, apex.x - balls[0].x), power: 1 };
  }
  let place = null;
  if (s.ballInHand) {                                                   // bola na mão: lugar com a tacada mais fácil
    let best = -1;
    for (let x = -W / 2 + 0.08; x <= (s.kitchen ? P.HEAD_X : W / 2 - 0.08); x += 0.08)
      for (let y = -H / 2 + 0.08; y <= H / 2 - 0.08; y += 0.08) {
        if (balls.some(b => b.on && b.id && Math.hypot(b.x - x, b.y - y) < 2.2 * R)) continue;
        const c = candidates(balls, s, { x, y })[0];
        if (c && c.score > best) { best = c.score; place = [x, y]; }
      }
    if (place) balls = balls.map(b => (b.id ? b : { ...b, x: place[0], y: place[1] }));
  }
  const tg = G.targets(s, balls), eight = G.onEight(s, balls, s.turn);
  const legal = r => r.first != null && tg.includes(r.first) && !r.pocketed.includes(0) && (eight || !r.pocketed.includes(8));
  for (const c of candidates(balls, s).slice(0, 6))
    for (const k of [1, 0.8, 1.3]) {
      const power = Math.min(1, c.power * k), r = simulate(balls, c.ang, power);
      if (legal(r) && r.pocketed.includes(c.id)) return { place, ang: c.ang, power, pocket: c.pocket };
    }
  // nada fácil: encosta numa bola válida sem cometer falta
  for (const id of tg) {
    const b = balls[id], ang = Math.atan2(b.y - balls[0].y, b.x - balls[0].x);
    for (const power of [0.45, 0.6]) if (legal(simulate(balls, ang, power, 5))) return { place, ang, power, pocket: eight ? 0 : undefined };
  }
  return { place, ang: Math.random() * Math.PI * 2, power: 0.5 };
}
