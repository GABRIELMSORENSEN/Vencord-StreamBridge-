export function page(origin: string, scope: string, nonce: string) {
    return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><title>StreamBridge</title>
<style>
:root{color-scheme:dark light;font:15px system-ui;background:#191a20;color:#f5f5fa;--box:#282931}
@media(prefers-color-scheme:light){:root{background:#eff0f5;color:#1a1930;--box:white}}
body{margin:0;display:flex;flex-direction:column;height:100vh}header,footer,nav{display:flex;align-items:center;gap:10px;padding:12px 18px;flex-wrap:wrap;background:var(--box)}
strong{font-size:18px;margin-right:auto}small{opacity:.8}main{margin:auto;width:min(460px,90%)}input{width:100%;box-sizing:border-box;margin:8px 0}button,input,select{background:var(--box);color:inherit;font:inherit;border:1px solid #85859470;border-radius:9px;padding:10px}
button{cursor:pointer}button:hover{border-color:#929aff}button:disabled{opacity:.45;cursor:default}
.primary{background:#505add;color:white}#end{background:#b32c47;color:white;margin-left:auto}
#stage{flex:1;min-height:0}iframe{border:0;display:block}p{line-height:1.55}[hidden]{display:none!important}
</style>
<header><strong>◩ StreamBridge</strong><small>${origin}</small><span id="count"></span><button id="hide">Minimizar</button></header>
<main id="setup"><h2>Chamada do canal de voz</h2>
<p>Crie um convite ou cole o código que recebeu. Compartilhe o código em particular com quem está no mesmo canal.</p>
<label>Código do grupo<input id="invite" autocomplete="off" spellcheck="false" maxlength="32"></label>
<button id="generate">Novo convite</button> <button id="copy">Copiar código</button>
<p>O servidor pode exigir login ou aprovação do moderador. Câmera e microfone começam desligados.</p>
<label>Limite solicitado para a tela <select id="fps"><option value="30">Até 30 FPS</option><option value="60">Até 60 FPS</option></select></label>
<details><summary>Servidor privado</summary><input type="password" autocomplete="off" placeholder="JWT da sala (opcional)" id="jwt"></details>
<p><button class="primary" id="join">Assistir / Entrar</button></p></main>
<div id="stage" hidden></div>
<nav hidden id="controls"><button class="primary" id="share">▣ Compartilhar tela</button><button id="camera">Ativar câmera</button><button id="mic">Ativar microfone</button><button id="end">Sair</button></nav>
<footer role="status" id="status">Aguardando convite</footer>
<script nonce="${nonce}">
const el = id => document.getElementById(id);
const statusText = text => el('status').textContent = text;
el('hide').onclick=()=>{location.hash='minimize';};
const scope = ${JSON.stringify(scope)};
let api, timer, loader;
function generate(){
    el('invite').value = Array.from(crypto.getRandomValues(new Uint8Array(16)), n=>n.toString(16).padStart(2,'0')).join('');
}
el('generate').onclick = generate;
el('copy').onclick = async () => {
    try { await navigator.clipboard.writeText(el('invite').value); statusText('Convite copiado'); }
    catch { el('invite').select(); statusText('Use Ctrl+C para copiar'); }
};
function reset(text){
    clearTimeout(timer);
    for(const id of ['mic','camera','share']) el(id).onclick=null;
    const old = api;
    api = undefined;
    try { old?.dispose(); } catch {}
    el('stage').replaceChildren();
    el('stage').hidden = el('controls').hidden = true;
    el('setup').hidden = el('join').disabled = false;
    el('count').textContent = '';
    statusText(text);
}
function load(){
    if(window.JitsiMeetExternalAPI) return Promise.resolve();
    return loader ??= new Promise((resolve,reject)=>{
        const s = document.createElement('script');
        s.src = '${origin}/external_api.js';
        s.onload = resolve;
        s.onerror = ()=>{ loader = null; reject(Error('API do Jitsi indisponível')); };
        document.head.append(s);
    });
}
el('join').onclick = async () => {
    const code = el('invite').value.trim().toLowerCase();
    if(!/^[a-f0-9]{32}$/.test(code)) return statusText('Use o código de 32 caracteres do grupo.');
    el('join').disabled = true;
    statusText('Conectando ao Jitsi…');
    try {
        const bytes = await crypto.subtle.digest('SHA-256',new TextEncoder().encode(scope+'|'+code));
        const roomName = 'sb'+Array.from(new Uint8Array(bytes), n=>n.toString(16).padStart(2,'0')).join('');
        await load();
        el('setup').hidden = true;
        el('stage').hidden = el('controls').hidden = false;
        const controls = ['mic','camera','share'].map(el);
        controls.forEach(b=>b.disabled=true);
        const call = api = new JitsiMeetExternalAPI('${new URL(origin).host}',{
            roomName, jwt:el('jwt').value.trim() || undefined, parentNode:el('stage'), width:'100%',height:'100%',
            configOverwrite:{startWithAudioMuted:true,startWithVideoMuted:true,prejoinConfig:{enabled:true},
                desktopSharingFrameRate:{min:5,max:Number(el('fps').value)}}
        });
        el('jwt').value='';
        statusText('Jitsi aberto. Entre na sala ou aguarde o moderador.');
        const on = (event,fn)=>call.addListener(event,data=>{if(api===call)fn(data);});
        const count = ()=>el('count').textContent = 'Participantes · '+call.getNumberOfParticipants();
        const mic = muted=>el('mic').textContent=muted?'Ativar microfone':'Silenciar microfone';
        const cam = muted=>el('camera').textContent=muted?'Ativar câmera':'Desativar câmera';
        const screen = active=>el('share').textContent=active?'Parar transmissão':'▣ Compartilhar tela';
        mic(true);cam(true);screen(false);
        on('videoConferenceJoined',()=>{
            clearTimeout(timer);
            count();
            controls.forEach(b=>b.disabled=false);
            statusText('Na chamada • qualidade adaptativa');
            Promise.all([call.isAudioMuted(),call.isVideoMuted()]).then(([a,v])=>{if(api===call){mic(a);cam(v);}}).catch(()=>{});
        });
        on('participantJoined',count);on('participantLeft',count);
        on('audioMuteStatusChanged',e=>mic(e.muted));
        on('videoMuteStatusChanged',e=>cam(e.muted));
        on('screenSharingStatusChanged',e=>screen(e.on));
        on('errorOccurred',e=>statusText('Jitsi • '+(e.error?.name||e.name||'confira o moderador e as permiss\u00f5es')));
        for(const event of ['cameraError','micError','screenSharingError'])
            on(event,()=>statusText('Verifique o dispositivo e as permissões • '+event));
        for(const event of ['readyToClose','videoConferenceLeft']) on(event,()=>reset('Chamada encerrada'));
        timer=setTimeout(()=>{if(api===call)statusText('Entrada pendente. Confira a rede, o login e o moderador.');},30000);
        for(const [id,cmd] of Object.entries({mic:'toggleAudio',camera:'toggleVideo',share:'toggleShareScreen'}))
            el(id).onclick=()=>call.executeCommand(cmd);
    } catch(e){ reset('Falha ao entrar • '+e.message); }
};
el('end').onclick=()=>{try{api?.executeCommand('hangup');}finally{reset('Você saiu da chamada');}};
window.addEventListener('offline',()=>reset('Sem conexão. Entre novamente quando a rede voltar.'));
window.addEventListener('pagehide',()=>reset('Encerrado'));
generate();
</script></html>`;
}
