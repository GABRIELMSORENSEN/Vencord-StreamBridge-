# Modo direto

No Windows, TypeScript e build --dev passaram. O Discord 1.0.9273 foi reiniciado com o pacote personalizado e o plugin apareceu ativo nas configurações do Vencord.

Em duas sessões Electron no mesmo computador, com janelas pai simuladas e sinalização PeerJS real, direct.cjs criou a sala, conectou por convite e transmitiu uma animação e tom sintéticos. O receptor mediu 71 quadros decodificados e energia de áudio positiva na última execução. Parar e sair removeram a chamada e a conexão. Para reproduzir, use o mesmo bundle native.cjs descrito abaixo e execute electron direct.cjs no checkout com o arquivo copiado para a raiz.

Em teste separado sem pares conectados, a seleção automatizada do primeiro monitor produziu imagem local em movimento a 1920 × 1200 e 30 FPS, trilha de loopback com sinal, silenciamento e encerramento das duas trilhas. Não foram gravados quadros nem áudio. Ainda faltam dois PCs em redes distintas com usuários em voz no Discord, dispositivos físicos de câmera e microfone, 4K e 60 FPS.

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
