// Testes rápidos da física e das regras: npm test
import * as P from '../public/physics.js';
import * as G from '../public/rules.js';

let fails = 0;
const ok = (cond, name, info = '') => { console.log(`${cond ? '✔' : '✘'} ${name} ${info}`); if (!cond) fails++; };

function sim(balls, spin = { top: 0, side: 0, done: false }) {
  const ev = []; let t = 0;
  while (P.moving(balls) && t < 60) { P.step(balls, 1 / 1000, ev, spin); t += 1 / 1000; }
  return { t, ev, pots: ev.filter(e => e.type === 'pocket') };
}
const solo = (x, y, vx, vy) => { const b = P.rack(); b.forEach(o => (o.on = o.id === 0)); Object.assign(b[0], { x, y, vx, vy }); return b; };

// quebra
let b = P.rack(); Object.assign(b[0], { x: P.HEAD_X, y: 0.01, vx: 6.5 });
let r = sim(b);
const sane = b.every(o => !o.on || (Number.isFinite(o.x) && Math.abs(o.x) < P.W / 2 && Math.abs(o.y) < P.H / 2));
ok(sane && r.t < 60, 'quebra estável', `(${r.t.toFixed(1)}s, ${r.pots.length} encaçapadas, ${new Set(r.ev.filter(e => e.type === 'rail' && e.a).map(e => e.a)).size} bolas na tabela)`);

// caçapas
const ang = (x, y, tx, ty, v = 2) => { const d = Math.hypot(tx - x, ty - y); return solo(x, y, (tx - x) / d * v, (ty - y) / d * v); };
r = sim(ang(0, 0, P.W / 2, P.H / 2)); ok(r.pots[0]?.p === 5, 'diagonal no canto');
r = sim(solo(0.5, P.H / 2 - P.R - 0.001, 2, 0)); ok(r.pots[0]?.p === 5, 'rente à tabela no canto');
r = sim(solo(0, 0, 0, 2)); ok(r.pots[0]?.p === 4, 'reto na caçapa do meio');
r = sim(ang(-0.4, 0, 0, P.H / 2)); ok(r.pots[0]?.p === 4, 'ângulo na caçapa do meio');
r = sim(solo(0, 0.2, 1.2, 0)); ok(!r.pots.length && r.ev.some(e => e.type === 'rail'), 'bate na tabela e volta', `(${r.t.toFixed(1)}s)`);

// mira
b = P.rack(); const pr = P.predict(b, 0);
ok(pr.hit != null && pr.ghost, 'mira acha a bola da frente', `(bola ${pr.hit})`);

// regras
let s = G.newRules(0);
G.evaluate(s, { firstHit: 3, railAfter: true, pocketed: [0], breakRails: 5, onEight: false }, b);
ok(s.turn === 1 && s.ballInHand && s.kitchen, 'branca na saída = falta, bola na mão atrás da linha');
s = Object.assign(G.newRules(0), { breakShot: false, groups: ['solid', 'stripe'] });
G.evaluate(s, { firstHit: 9, railAfter: true, pocketed: [], onEight: false }, b);
ok(s.turn === 1 && s.ballInHand, 'acertar bola do adversário = falta');
s = Object.assign(G.newRules(0), { breakShot: false });
G.evaluate(s, { firstHit: 8, railAfter: true, pocketed: [8], onEight: false }, b);
ok(s.winner === 1, '8 antes da hora = derrota');

console.log(fails ? `\n${fails} falha(s)` : '\nTudo certo');
process.exitCode = fails ? 1 : 0;
