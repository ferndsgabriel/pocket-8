// Regras da Bola 8 (lisas 1–7 x listradas 9–15), padrão WPA simplificado.
export const groupOf = id => (id === 8 ? 'eight' : id < 8 ? 'solid' : 'stripe');
export const GROUP_NAME = { solid: 'Lisas', stripe: 'Listradas' };
export const left = (balls, g) => balls.filter(b => b.on && b.id && groupOf(b.id) === g).length;
export const onEight = (s, balls, p) => !!s.groups[p] && left(balls, s.groups[p]) === 0;

export const newRules = (first = 0) => ({
  turn: first, groups: [null, null], breakShot: true, ballInHand: true, kitchen: true,
  called: null, winner: null, msg: 'Saída! Posicione a branca atrás da linha e quebre',
});

// Bolas que o jogador da vez pode acertar primeiro
export function targets(s, balls) {
  const g = s.groups[s.turn], eight = onEight(s, balls, s.turn);
  return balls.filter(b => b.on && b.id && (s.breakShot || (eight ? b.id === 8 : g ? groupOf(b.id) === g : b.id !== 8))).map(b => b.id);
}

// shot = { firstHit, railAfter, pocketed:[ids], breakRails, onEight, eightPocket }
export function evaluate(s, shot, balls) {
  const me = s.turn, opp = 1 - me, g = s.groups[me];
  const pots = shot.pocketed.filter(id => id), scratch = shot.pocketed.includes(0), f = shot.firstHit;
  let foul = null;
  // regra da casa: errar a encaçapada não é falta; só não acertar nada, acertar a bola errada ou a branca cair
  if (f == null) foul = 'Não acertou nenhuma bola';
  else if (!s.breakShot && (shot.onEight ? f !== 8 : g ? groupOf(f) !== g : f === 8)) foul = 'Acertou a bola errada primeiro';
  if (scratch) foul = 'A branca caiu';

  const end = (w, why) => Object.assign(s, { winner: w, msg: why });
  if (pots.includes(8)) {
    if (s.breakShot) s.respot8 = true;                       // 8 na saída volta para a marca
    else if (!shot.onEight) return end(opp, 'A bola 8 caiu antes da hora');
    else if (foul) return end(opp, `A bola 8 caiu, mas: ${foul.toLowerCase()}`);
    else if (s.called != null && shot.eightPocket !== s.called) return end(opp, 'A bola 8 caiu na caçapa errada');
    else return end(me, 'Bola 8 encaçapada!');
  }
  if (s.breakShot && !foul && !pots.length && shot.breakRails < 4)
    return Object.assign(s, { rerack: true, turn: opp, msg: 'Saída inválida (menos de 4 bolas na tabela): o adversário quebra' });

  if (!s.breakShot && !g && !foul) {                          // mesa aberta: 1ª bola encaçapada define o grupo
    const first = pots.find(id => id !== 8);
    if (first) { s.groups[me] = groupOf(first); s.groups[opp] = s.groups[me] === 'solid' ? 'stripe' : 'solid'; }
  }
  const mine = s.groups[me];
  const scored = s.breakShot ? pots.length > 0 : pots.some(id => id !== 8 && (!mine || groupOf(id) === mine));
  s.kitchen = s.breakShot && scratch;
  s.breakShot = false;
  s.called = null;
  if (foul) Object.assign(s, { turn: opp, ballInHand: true, msg: `${foul}: o adversário joga com a bola na mão` });
  else if (scored) s.msg = mine && !g ? `Encaçapou! Você joga com as ${GROUP_NAME[mine]}` : 'Encaçapou! Continua jogando';
  else Object.assign(s, { turn: opp, msg: 'Passou a vez' });
  return s;
}
