## Entrada automática e tela cheia

No Discord Desktop, validei captura, disposição lateral, entrada em tela cheia, retorno com Esc e restauração da grade após encerrar. No Electron com duas instâncias locais e lista de voz simulada, o receptor entrou sem código e decodificou 113 quadros com áudio. O teste também removeu o espectador da lista e verificou a desconexão. Ainda falta validação entre contas em dois PCs. Os registros anteriores abaixo descrevem as versões antigas.

## Discord Desktop 1.0.9273

Na chamada real, confirmei o monitor entre câmera e atividades. Abri o formulário, iniciei com limite de 1080p e 30 FPS sem som, vi a prévia do monitor na área de participantes e encerrei. A prévia é sobreposta à chamada. Não é um bloco nativo do Go Live. Não houve espectador externo nessa verificação.

# Painel integrado

TypeScript e build --dev passaram no Windows. Duas WebContentsView em janelas Electron locais de teste, com pais simulados e sinalização real, usaram o mesmo canal aleatório. Foi selecionado o limite de 720p a 30 FPS, monitor inteiro e loopback. O receptor não tinha trilhas antes da aprovação. Depois recebeu áudio com energia positiva e decodificou 96 quadros em uma amostra. Parada e desconexão passaram. Não foi medida a resolução no receptor. Não houve teste de dois PCs em redes distintas, câmera, microfone, 4K ou 60 FPS.

O teste direct.cjs usa tela real e áudio do sistema entre duas instâncias no computador e emite um tom. Execute somente em uma área de trabalho de teste. Após empacotar native.cjs como abaixo, copie direct.cjs para a raiz do checkout e execute no PowerShell.

```powershell
$env:STREAMBRIDGE_LOCAL_CAPTURE='1'
electron direct.cjs
```

Os resultados abaixo são históricos do modo Jitsi. A versão integrada usa uma vista interna no lugar da janela filha.

## Jitsi opcional

### Validação no Windows

Vencord a272554, Node 24.14.0, pnpm 12.15.0, Electron de teste 42.3.3. O atalho pnpm global falhou neste PC. O módulo bin/pnpm.mjs da versão do projeto executou a instalação congelada, test:ts e build --dev com sucesso. O bundle inclui StreamBridge em patcher.js e renderer.js.

## Integração reproduzível

No checkout de desenvolvimento do Vencord com o plugin copiado e as dependências instaladas, copie smoke.cjs para a raiz. Execute em uma sessão gráfica com internet e Electron instalado.

```powershell
pnpm exec esbuild src/userplugins/streamBridge/native.ts --bundle --platform=node --external:electron --outfile=native.cjs
Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue
$env:BRIDGE_GUEST='1'
electron smoke.cjs
Get-Content bridge-result.log -Tail 10
```

O teste usa uma janela pai local simulada, sem autenticação Discord. O painel, módulo nativo e iframe remoto são reais. A opção BRIDGE_GUEST tenta entrar com nome de teste em uma sala aleatória. O teste troca os diálogos por respostas programadas, nega microfone e câmera, aceita a etapa genérica de mídia e cancela a seleção de monitor. O sucesso do script cobre até a pré-entrada e limpeza. A entrada deve ser conferida separadamente no campo joined.

| Etapa | Evidência |
|---|---|
| Origem HTTP e convite vazio | Rejeitados |
| Carregamento | meet.jit.si carregado, documento completo e botão Participar da reunião |
| Captura solicitada no iframe | display-capture permitido pelo iframe, seletor chamado, cancelamento sem trilha |
| Visitante | conference.connectionError.membersOnly, aguardando anfitrião |
| Saída | iframe removido e janela destruída |
| Discord instalado | 1.0.9273 com Vencord em AppData, plugin ativo após reinício |

Pendentes de teste com moderador e segundo cliente autorizado — admissão, contagem de participantes, recepção, troca de dispositivos, webcam e microfone físicos, conteúdo do monitor, som do sistema, resolução e FPS recebidos, reconexão, JWT, saída durante a transmissão e liberação dos dispositivos. O teste de fechamento anterior à admissão não demonstra desconexão de uma chamada ativa.
