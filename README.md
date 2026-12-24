# 🎱 Sinuca — o celular é o taco

Mesa 3D na TV/PC, até 2 jogadores, cada um usando o próprio celular como taco (giroscópio + acelerômetro). Regras da **Bola 8**.

## Rodar

```bash
npm install
npm start
```

1. Abra a **mesa** na TV/PC: `http://localhost:3000`.
2. No **celular** (mesmo Wi-Fi), escaneie o QR da tela ou abra `https://<IP>:3443/controller`.
   Na 1ª vez, aceite o aviso de certificado (em Avançado → Continuar). O giroscópio só funciona em HTTPS.
3. Se o IP estiver errado (VPN, várias placas): `HOST_IP=192.168.0.10 npm start` (no PowerShell: `$env:HOST_IP="192.168.0.10"; npm start`).
4. Na primeira execução, o Windows pede para liberar o Node no firewall: libere para **redes privadas**.

### O celular não abre o controle?

Quase sempre é o firewall do Windows: se o aviso foi fechado, ele cria uma regra que **bloqueia** o Node, e se o Wi-Fi estiver como rede *Pública*, nada entra. Rode uma vez no **PowerShell como administrador** (somente na sua rede de casa):

```powershell
Set-NetConnectionProfile -InterfaceAlias "Wi-Fi" -NetworkCategory Private
New-NetFirewallRule -DisplayName "Sinuca (rede local)" -Direction Inbound -Protocol TCP -LocalPort 3000,3443 -Action Allow -Profile Private
```

Quando um celular abre o controle, o terminal do servidor mostra `📱 controle aberto por ...` e depois `+ Nome entrou`. Se nada aparece, o celular não está chegando ao PC (firewall, Wi-Fi diferente ou rede de visitantes que isola os aparelhos).

## APK para projetor / TV Android

O projetor vira o servidor: o app sobe a mesa e o servidor dos celulares, sem precisar de PC.

1. No navegador do projetor (ou no app **Downloader**), abra
   `https://github.com/ferndsgabriel/pocket-8/releases/latest/download/pocket-8-mesa.apk`
   e instale. Se o Android pedir, permita **instalar apps de fontes desconhecidas**.
2. Abra o **Pocket 8**: a mesa aparece com o QR.
3. Os celulares precisam estar **na mesma rede do projetor** (o mesmo Wi-Fi, ou o hotspot do próprio projetor). Basta escanear o QR.

O APK é gerado sozinho pelo GitHub Actions a cada push na `main` e fica anexado em **Releases**. Para gerar localmente: `npm run build:www` e depois, em `android/`, `gradle assembleDebug` (exige Android SDK).

## Controles (celular)

| Ação | Movimento |
|---|---|
| 1. Posicionar (30 s) | Celular deitado, com o topo apontando para a tela: **gire o celular** para mirar e aperte **OK**. Se o tempo acabar, a mira trava sozinha |
| Trocar de bola | **Giro rápido** para o lado (ou os botões ◀ ▶; ‹ › fazem o ajuste fino) |
| 2. Atacar | **Puxe o celular para trás e empurre para frente**: a força vem da velocidade. Empurrar sem ter puxado antes não taca |
| Sensores | O celular mostra se o giroscópio e o acelerômetro estão ativos. No Android não existe pedido de permissão; se aparecer "sem resposta", libere em Chrome › Configurações do site › Sensores de movimento |
| Alguém saiu | Se um celular não volta em 8 s, a partida é encerrada |
| Efeito | Toque na bolinha branca (em cima = segue, embaixo = volta, lados = efeito na tabela) |
| Bola na mão | Arraste na área amarela |
| Bola 8 | Escolha a caçapa (ou ela é cantada pela mira) |

Se a mira girar ao contrário, marque **Inverter a mira** em Ajustes. Sem sensor, use o modo manual (força + Tacar).
Na mesa também dá para jogar com o mouse: mirar, segurar e soltar. **R** começa nova partida e **Q** esconde o QR.

## Mira

Linha branca: caminho da branca · bolinha fantasma: ponto de contato · linha amarela: para onde vai a bola alvo · linha azul: para onde a branca vai depois do choque · anel **verde**: caçapa onde a bola vai cair · anel **vermelho**: a branca vai cair.

## Regras (Bola 8)

Quebra atrás da linha, com pelo menos 4 bolas na tabela ou uma encaçapada (senão, o adversário quebra). A mesa fica aberta até a 1ª bola encaçapada depois da quebra. São faltas: errar todas as bolas, acertar primeiro a bola errada, nenhuma bola tocar a tabela e a branca cair. Em toda falta, o adversário fica com a bola na mão. A 8 encaçapada na quebra volta para a marca. Você perde se a 8 cair antes da hora, com falta ou na caçapa errada.

## Estrutura

- `server.js`: HTTP (mesa) + HTTPS (celulares) + WebSocket que repassa os comandos
- `public/physics.js`: física da mesa (colisões, tabelas, caçapas, previsão da mira)
- `public/rules.js`: regras da Bola 8
- `public/game.js` + `index.html`: mesa 3D (Three.js), HUD, som
- `public/controller.*`: controle do celular
- `npm test`: testes da física e das regras
