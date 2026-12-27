# Acesso remoto da Clipy no Android

A Clipy Desktop serve o telemóvel na porta TCP 8878. A administração na porta 8877 escuta em loopback. A app Android abre a interface móvel numa WebView. O emparelhamento troca um código de uso único, válido cinco minutos, por uma chave revogável por dispositivo. A API móvel usa essa chave e as atualizações chegam por WebSocket.

## Túnel gerido por instalação com Access

O fluxo Android usa o QR da Clipy e abre o login por PIN de email dentro da app. A instalação Desktop precisa de um túnel gerido e de um subdomínio HTTPS exclusivo. A conta Cloudflare tem de controlar a zona DNS do domínio e ter uma equipa Zero Trust. O plano Free permite até 50 utilizadores e a adesão pede dados de pagamento. O domínio pode ter custo de registo ou renovação. Um endereço GitHub Pages, a zona da equipa `cloudflareaccess.com` ou um Quick Tunnel temporário não substituem esse hostname. [Configuração do Tunnel](https://developers.cloudflare.com/tunnel/get-started/) · [Adesão ao Zero Trust](https://developers.cloudflare.com/cloudflare-one/setup/) · [Limite do plano Free](https://developers.cloudflare.com/reference-architecture/static/cloudflare-evolving-to-a-sase-architecture.pdf)

1. Escolha um subdomínio exclusivo desta instalação, por exemplo `mobile-pc.example.com`. Crie primeiro uma aplicação Access *Self-hosted* que abranja todo o hostname. Ative **One-time PIN** e permita apenas os emails autorizados. Mantenha a autorização para browser e o cookie Access para todo o hostname. A WebView de login só navega entre esse hostname e o domínio exato da equipa. [Configuração da aplicação Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/self-hosted-public-app/) · [Login por PIN](https://developers.cloudflare.com/cloudflare-one/integrations/identity-providers/one-time-pin/)
2. Crie um túnel gerido exclusivo desta instalação. Adicione uma rota **Published application** para o mesmo hostname e defina o serviço `http://127.0.0.1:8879`. Deixe o cabeçalho HTTP Host com o hostname público. Ative **Protect with Access** no conector com a mesma equipa e o mesmo AUD. Mantenha a porta de administração 8877 e a porta LAN 8878 fora da rota publicada.
3. Guarde o token do conector num ficheiro com permissões apenas para a conta que executa a Clipy. Use `cloudflared` 2025.4.0 ou superior. Passe estas variáveis ao processo Desktop antes de o arrancar. [Parâmetros do conector](https://developers.cloudflare.com/tunnel/reference/run-parameters/)

   | Variável | Valor |
   | --- | --- |
   | `CLIPY_PHONE_TUNNEL_URL` | Origem HTTPS, por exemplo `https://mobile-pc.example.com` |
   | `CLIPY_PHONE_ACCESS_TEAM` | Origem da equipa, por exemplo `https://equipa.cloudflareaccess.com` |
   | `CLIPY_PHONE_ACCESS_AUD` | AUD da aplicação Access |
   | `CLIPY_PHONE_CLOUDFLARED` | Caminho absoluto para o binário oficial |
   | `CLIPY_PHONE_TUNNEL_TOKEN_FILE` | Caminho absoluto para o ficheiro local com o token |
   | `CLIPY_PHONE_TUNNEL_PORT` | Opcional. Porta loopback usada no serviço da rota, por omissão 8879 |

4. Em **Settings → Linked devices**, ligue **Device access** e confirme que o conector aparece *Healthy* no painel Cloudflare. Abra **Pair → Android app → Cloudflare Access** e digitalize o QR na app Android atualizada. Conclua o PIN de email antes de o QR da Clipy expirar. No navegador, pode introduzir o código da Clipy manualmente depois do login.
5. Com o Wi-Fi desligado no Android, confirme o login, o emparelhamento e uma atualização em tempo real. Retire o dispositivo em **Settings → Linked devices → Paired** e confirme a interrupção da ligação. Desligue **Device access** e confirme que o conector desta instalação e os listeners móveis pararam.

O listener publicado recusa pedidos sem um JWT Access válido para essa equipa e aplicação. Depois do QR, a Clipy usa um cookie HttpOnly, Secure e vinculado à identidade Access. A remoção do aparelho corta HTTP e WebSocket. Use **Reconnect** na app se o login Access expirar. A ponte Android só existe nos ecrãs de ligação e de recuperação incluídos na APK. As chamadas usam as capacidades de voz da WebView. A captura de áudio por HTTPS pede aprovação para a origem. Em endereços HTTP onde a WebView bloqueia o microfone, continua disponível a escrita no chat. [Validação das assertions Access](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/http-apps/authorization-cookie/validating-json/)

O dono da conta autentica-se no painel e aprova o hostname e a política Access antes de publicar a rota. O provisionamento e o teste por Cloudflare em dados móveis continuam pendentes.

A regressão Android usa um servidor no próprio emulador. Depois de gerar e instalar as APKs de `assembleDebug` e `assembleDebugAndroidTest` no emulador, execute `adb -s <emulador> shell am instrument -w app.clipy.phone.test/app.clipy.phone.BridgeIsolationTest`. O teste verifica a ponte na página e no iframe antes e depois da recuperação offline, com equipa Access ausente e inválida.

## Avisos na app Android

Com **Settings → Alerts and lock screen** ligado, um serviço da app (`LiveService`) mantém aberto um pedido `GET /p/live` ao computador, com a chave do próprio telemóvel. Por aí chegam o estado da equipa e os avisos, sem Firebase nem outro serviço. Funciona onde a app funciona: rede de casa, Tailscale, rota privada ou túnel. A página pede para ligar os avisos ao navegar para `clipy://alerts`, por isso a ponte nativa continua a não existir na página do computador.

- Sem rede, tenta de novo com intervalos cada vez maiores, até 5 minutos, e logo que a rede volta. O computador guarda os avisos perdidos durante 6 horas, enquanto a Clipy estiver aberta.
- **Allow** no aviso pede para desbloquear o telemóvel (Android 12 ou mais recente). As respostas usam as mesmas chaves de uso único dos avisos do browser.
- Alguns fabricantes fecham serviços para poupar bateria. **Keep them on time** pede ao Android a exceção.
- As imagens da notificação saem de `node scripts/notification-frames.mjs`, com o motor da marca.

## Rota privada Cloudflare One

1. No Zero Trust, crie um túnel gerido pela Cloudflare e execute o conector oficial `cloudflared` no PC. Antes de ativar a rota, configure uma política de rede Gateway que permita apenas o utilizador autorizado no dispositivo inscrito para o IP do PC e TCP 8878. Imediatamente abaixo, bloqueie o restante tráfego para esse IP. Use a identidade da sessão do Cloudflare One Client e mantenha a inspeção TLS desativada para este destino.
2. Adicione apenas o IP privado do PC como rota `/32`. Configure Split Tunnels em modo de inclusão para captar essa rota. Use **Traffic and DNS** para Android ou **Traffic only** para Windows. Mantenha o endereço estável, por exemplo com uma reserva DHCP. A configuração usa apenas a rota privada. O site estático continua em Cloudflare Pages.
3. Instale o Cloudflare One Client no Android e inscreva o telemóvel na equipa Zero Trust. Ligue o cliente antes de abrir a Clipy. A autenticação da rede acontece no Cloudflare One e a Clipy continua a pedir a sua própria chave de emparelhamento.
4. Para mostrar a entrada **Private tunnel** em **Settings → Linked devices → Pair**, arranque o processo Desktop com `CLIPY_PHONE_PRIVATE_ORIGIN=http://192.168.1.20:8878`, usando o endereço real do PC. O QR LAN do mesmo endereço também serve. O QR Android usa `clipy://pair` e o QR do navegador põe o código no fragmento do URL.

Para limitar a ligação do listener móvel a uma interface neste modo, arranque com `CLIPY_PHONE_BIND` igual ao IPv4 do PC usado pela rota. A predefinição continua a servir LAN e Tailscale.

O endereço HTTP/WS usa a rede privada encriptada pelo Cloudflare One e Tunnel. O HTTP continua sem TLS ao nível da aplicação e pode seguir pela LAN se o cliente VPN estiver desligado. Para exigir HTTPS também ao nível da aplicação, use um proxy TLS privado com certificado validado pelo Android, ligado apenas ao servidor móvel, e configure a origem HTTPS acessível pela rota privada. A política deve autorizar a porta desse proxy em vez de 8878. A WebView usa WSS automaticamente com HTTPS.

## Segundo computador Windows

1. Atualize a Clipy Desktop nos dois computadores. Para usar a rota privada fora de casa, instale o [Cloudflare One Client para Windows](https://developers.cloudflare.com/cloudflare-one/team-and-resources/devices/cloudflare-one-client/download/#windows) no segundo computador e inscreva-o na sua equipa Zero Trust.
2. Confirme que o cliente mostra **Connected** e que o perfil encaminha o IPv4 do anfitrião como rota `/32`. Em casa, também pode usar o endereço da rede local.
3. No computador principal, abra **Settings → Linked devices → Create desktop invite**. Escolha a ligação que o segundo PC consegue alcançar e envie-lhe o link. Abra o link no segundo PC, clique em **Open Clipy Desktop** e introduza o código mostrado no primeiro PC. Também pode colar o link em **Connect to another computer** na Clipy Desktop.
4. Abra uma conversa existente nos dois PCs. Envie uma mensagem de cada lado e veja-a chegar à mesma conversa. Feche e abra a Clipy no segundo PC para verificar a sessão guardada. Mantenha a Clipy a correr no computador principal. Fora de casa, confirme que a ligação funciona com o Cloudflare One ligado e que a porta administrativa 8877 continua inacessível.

## Teste em dados móveis

1. Com Wi-Fi desligado e Cloudflare One ligado, digitalize um novo QR na Clipy, ou introduza o endereço e o código. Confirme que aparecem os agentes e uma atualização em tempo real.
2. Confirme que a porta 8877 do IP privado é inacessível e que a origem móvel deixa de responder em dados móveis quando o Cloudflare One é desligado.
3. Ligue novamente o Cloudflare One, remova o dispositivo em **Settings → Linked devices → Paired** e confirme que a Clipy volta ao emparelhamento.

[Rota privada por IP](https://developers.cloudflare.com/cloudflare-one/networks/connectors/cloudflare-tunnel/private-net/cloudflared/connect-cidr/) · [Inscrição manual no Android](https://developers.cloudflare.com/cloudflare-one/team-and-resources/devices/cloudflare-one-client/deployment/manual-deployment/) · [Aplicações privadas e autenticação com Cloudflare One Client](https://developers.cloudflare.com/cloudflare-one/access-controls/applications/non-http/self-hosted-private-app/)
