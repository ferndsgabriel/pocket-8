# 🎱 Pocket 8: o celular é o taco

Mesa 3D de sinuca no PC/TV para 2 jogadores, cada um usando o próprio celular como taco. Regras da **Bola 8**.

## Como jogar

1. Abra o site na TV/PC e aperte **Iniciar partida**. A mesa cria uma sala com endereço próprio (`/<hash>`) e mostra o QR code.
2. Cada jogador escaneia o QR com o celular (no máximo 2) e digita o nome.
3. Quando os 2 entram, aparece a contagem 1‥5 e a partida começa. Com 1 só, aperte **🤖 Jogar contra o computador** no celular. Se alguém entrar no meio, assume o lugar do computador.

Os celulares conectam direto na mesa (WebRTC). Funciona melhor com todos no mesmo Wi-Fi.

## Controles (celular)

| Ação | Como |
|---|---|
| Troca de vez | Contagem 1‥3 antes de cada jogador |
| Mirar (1:20) | **Segure o taco e gire**: ele acompanha o dedo em volta da branca e brilha enquanto está seguro. Botões ◀ bola / bola ▶ pulam para a próxima bola; ‹ › fazem o ajuste fino. Se o tempo acabar, a mira trava |
| Tacar | **Puxe a barra lateral para baixo**: quanto mais puxa, mais força. **Soltou, tacou.** Depois a barra fica bloqueada até a próxima vez |
| Efeito | Toque na bolinha branca embaixo (em cima = segue, embaixo = volta, lados = efeito na tabela). Dois toques zeram |
| Bola na mão | Aperte **✋ Mover a branca** e arraste no feltro |
| Bola 8 | Escolha a caçapa nas setas (ou ela é cantada pela mira) |
| Alguém saiu | Se um celular não volta em 8 s, a partida é encerrada |

## Mesa

- **Mira:** a linha vai só até onde a branca toca, e um anel marca a bola que vai ser tocada (branco = bola certa, vermelho = falta). Para onde as bolas vão depois, não aparece.
- **Bolas:** lisas são de uma cor só; listradas são brancas com uma faixa da cor. Na vez de cada jogador, as bolas que não são dele ficam escurecidas.
- **Mouse** (teste sem celular): mirar, segurar e soltar. **R** começa nova partida, **Q** esconde o QR e `?leve` no endereço deixa a mesa mais leve para PCs fracos.

## Regras (Bola 8)

Quebra atrás da linha, com pelo menos 4 bolas na tabela ou uma encaçapada (senão, o adversário quebra). A mesa fica aberta até a 1ª bola encaçapada depois da quebra. São faltas: errar todas as bolas, acertar primeiro a bola errada, nenhuma bola tocar a tabela e a branca cair. Em toda falta, o adversário fica com a bola na mão. A 8 encaçapada na quebra volta para a marca. Você perde se a 8 cair antes da hora, com falta ou na caçapa errada.

## Desenvolvimento

```bash
npm install
npm start      # gera public/dist e abre em http://localhost:3000
npm test       # testes da física e das regras
```

Publicado na Vercel como site estático (`vercel.json`: build `npm run build`, saída `public/`, rotas `/<sala>` → mesa e `/<sala>/c` → celular).

- `public/net.js`: salas e conexão mesa ↔ celulares (PeerJS)
- `public/physics.js`: física (colisões, tabelas, caçapas, ponto de contato da mira)
- `public/rules.js`: regras da Bola 8
- `public/game.js` + `index.html`: mesa 3D (Three.js), placar, som
- `public/controller.*`: controle do celular
- `server.js`: servidor local só para testes
