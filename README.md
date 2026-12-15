# Vencord StreamBridge

Userplugin experimental para Discord Desktop. O botão na barra de chat, o menu do canal conectado e a Toolbox abrem uma janela filha do Discord. O vídeo passa pelo Jitsi. O plugin não usa tokens da conta Discord. A entrada pública ficou pendente de anfitrião no teste. Consulte [resultados](TESTES.md).

## Instalação no Windows

Use uma cópia de desenvolvimento do [Vencord](https://docs.vencord.dev/installing/custom-plugins/) com Git, Node e o pnpm indicado no package.json. A distribuição pronta do Vencord não carrega estes arquivos TypeScript diretamente.

```powershell
git clone https://github.com/Vendicated/Vencord.git
git clone https://github.com/GABRIELMSORENSEN/Vencord-StreamBridge-.git
.\Vencord-StreamBridge-\build.ps1 -Vencord .\Vencord
Set-Location .\Vencord
pnpm inject
```

O script copia a pasta inteira e salva uma cópia de uma versão anterior na raiz do checkout. Execute a instalação com o Discord fechado. Se já usa Vencord, guarde suas configurações e use o instalador oficial para desligar a instalação anterior antes de ativar a personalizada. Reabra o Discord, ative StreamBridge em Plugins e reinicie se solicitado. Mantenha o checkout nesse local. Para voltar, feche o Discord, rode `pnpm uninject` no checkout e reinstale a distribuição anterior.

## Uso

1. Entre em um canal de voz de servidor. Abra StreamBridge pelo menu de contexto desse canal ou pelo ícone de monitor na barra de chat.
2. Use o mesmo servidor HTTPS nas configurações de cada participante. O padrão meet.jit.si serve para testes. O servidor fornece o código da External API executado no painel. Use apenas um operador de confiança.
3. Copie o convite gerado e envie em particular. Os convidados colam o código no painel do mesmo canal. O nome da sala é calculado automaticamente. Renovar o convite cria outra sala, sem revogar a anterior.
4. Escolha o limite de FPS solicitado e clique em Assistir / Entrar. Use a pré-entrada do Jitsi. Um moderador autenticado pode ser necessário. Popups externos estão bloqueados, inclusive alguns logins. Use um anfitrião já autorizado ou um servidor com JWT.
5. Depois da entrada, use os controles de câmera, microfone e tela. Negue solicitações de dispositivos que não quiser usar. Para compartilhar, autorize a solicitação de mídia e confirme o monitor no diálogo seguinte. No Windows a opção de áudio aparece se o cliente solicitar áudio na captura. Para mudar essa opção, pare e compartilhe novamente. O sistema pode incluir a voz dos participantes e provocar eco. Evite manter dois microfones ativos no Discord e no Jitsi.
6. Pare o compartilhamento pelo mesmo botão. Sair desmonta a reunião. Fechar a janela, trocar de canal ou desligar o plugin encerra o painel.

## Acesso e infraestrutura

Convite de 128 bits criado localmente. A sala é `sb` seguida de SHA-256 hexadecimal de `sha256Hex(origemHTTPS|guildId|channelId)|convite` em UTF-8. A origem é normalizada sem barra final e o convite usa hexadecimal minúsculo. O cliente não lista sessões de outras pessoas. O convite permite localizar a mesma sala e pode ser repassado. A associação ao Discord não comprova identidade ao Jitsi.

Para acesso restrito, configure um serviço Jitsi com validação obrigatória de JWT, visitantes anônimos desativados e emissor externo que confira a autorização de cada participante. Emita um JWT individual de curta duração para a sala exata e cole em Servidor privado antes de entrar. O emissor deve manter a chave de assinatura fora do cliente. O plugin não emite JWT nem valida a associação ao servidor Discord no backend. O operador controla admissões e custos de tráfego. Não é preciso hospedar vídeo no PC. O HTTP temporário em 127.0.0.1 entrega apenas o painel em uma rota aleatória.

## Qualidade

A [API do Jitsi](https://jitsi.github.io/handbook/docs/dev-guide/dev-guide-iframe-commands/) controla a reunião. Os limites de 30 e 60 FPS são pedidos de configuração. O servidor pode ignorá-los. O painel usa a resolução negociada. Nenhum perfil fixo de 720p a 2160p foi comprovado. A [captura do Electron](https://www.electronjs.org/docs/latest/api/session) usa um monitor inteiro e loopback opcional no Windows. Para controle direto de trilhas e resolução, uma alternativa futura é lib-jitsi-meet com captura própria, sinalização configurada e medição no receptor.

Projeto independente, licença MIT para o conteúdo deste repositório. Vencord e Jitsi possuem licenças próprias.
