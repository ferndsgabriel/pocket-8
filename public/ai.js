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

// err: erro de mira (rad) · pick: sorteia entre as N melhores · wild: chance de tacada sem pensar ·
// pos: escolhe a tacada que deixa a próxima mais fácil e, sem encaçapada, a defesa que mais atrapalha
export const LEVELS = {
  noob: { name: 'Noob', err: 0.05, pick: 6, wild: 0.3, power: 0.35 },
  iniciante: { name: 'Iniciante', err: 0.025, pick: 3, wild: 0.1, power: 0.2 },
  casual: { name: 'Casual', err: 0.013, pick: 2, wild: 0, power: 0.1 },
  experiente: { name: 'Experiente', err: 0.007, pick: 1, wild: 0, power: 0.05 },
  jogador: { name: 'Jogador', err: 0.0035, pick: 1, wild: 0, power: 0.02, pos: true },
  deus: { name: 'Deus', err: 0, pick: 1, wild: 0, power: 0, pos: true },
};
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 2;   // ~N(0,1)

export function simulate(balls, ang, power, maxT = 7) {
  const bs = balls.map(b => ({ ...b })), v = speedOf(power), ev = [], pocketed = [], into = {};
  Object.assign(bs[0], { vx: Math.cos(ang) * v, vy: Math.sin(ang) * v });
  let first = null;
  for (let t = 0; t < maxT && P.moving(bs); t += 0.001) {
    ev.length = 0;
    P.step(bs, 0.001, ev, null);
    for (const e of ev) {
      if (e.type === 'ball' && first == null && (e.a === 0 || e.b === 0)) first = e.a || e.b;
      if (e.type === 'pocket') { pocketed.push(e.a); into[e.a] = e.p; }
    }
  }
  return { first, pocketed, into, balls: bs };
}

// tacada escolhida + o erro do nível (mira e força)
export function plan(balls, s, level = 'casual') {
  const L = LEVELS[level] || LEVELS.casual, p = think(balls, s, L);
  p.ang += gauss() * L.err;
  p.power = Math.max(0.05, Math.min(1, p.power * (1 + gauss() * L.power * 0.5)));
  return p;
}

// → { place?: [x, y], ang, power, pocket? }
function think(balls, s, L) {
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
  // sem falta; a 8 só pode cair na hora certa e na caçapa cantada
  const legal = (r, pocket) => r.first != null && tg.includes(r.first) && !r.pocketed.includes(0) && (!r.pocketed.includes(8) || (eight && r.into[8] === pocket));
  const nextScore = (bs, who) => candidates(bs, { ...s, turn: who }, bs[0])[0]?.score || 0;
  const touch = id => { const b = balls[id]; return { place, ang: Math.atan2(b.y - balls[0].y, b.x - balls[0].x), power: 0.4 + Math.random() * 0.4, pocket: eight ? 0 : undefined }; };
  if (Math.random() < L.wild && tg.length) return touch(tg[Math.random() * tg.length | 0]);   // sem pensar

  const good = [];
  for (const c of candidates(balls, s).slice(0, L.pos ? 8 : 6)) {
    for (const k of [1, 0.8, 1.3]) {
      const power = Math.min(1, c.power * k), r = simulate(balls, c.ang, power);
      if (legal(r, c.pocket) && r.pocketed.includes(c.id)) { good.push({ place, ang: c.ang, power, pocket: c.pocket, next: L.pos ? nextScore(r.balls, s.turn) : 0 }); break; }
    }
    if (good.length >= (L.pos ? 5 : L.pick)) break;
  }
  if (good.length) return L.pos ? good.sort((a, b) => b.next - a.next)[0] : good[Math.random() * good.length | 0];

  // nada fácil: encosta numa bola válida sem falta (os melhores deixam o adversário sem tacada)
  let safe = null;
  for (const id of tg) {
    const b = balls[id], ang = Math.atan2(b.y - balls[0].y, b.x - balls[0].x);
    for (const power of [0.35, 0.5, 0.7]) {
      const r = simulate(balls, ang, power, 6);
      if (!legal(r)) continue;
      const opp = L.pos ? nextScore(r.balls, 1 - s.turn) : 0;
      if (!safe || opp < safe.opp) safe = { place, ang, power, pocket: eight ? 0 : undefined, opp };
      if (!L.pos) break;
    }
    if (safe && !L.pos) break;
  }
  return safe || { place, ang: Math.random() * Math.PI * 2, power: 0.5 };
}
