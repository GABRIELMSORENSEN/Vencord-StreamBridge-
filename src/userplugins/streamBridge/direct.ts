import { peerSource } from "./peer";

export function directPage(displays: string[], scope: string, nonce: string) {
    return `<!doctype html><meta charset=utf-8><title>StreamBridge</title>
<style>
:root{color-scheme:dark light;font:15px system-ui;background:light-dark(#f4f5fc,#17181e);color:light-dark(#252633,#eeeef6)}
body{margin:0;display:flex;flex-direction:column;height:100vh}
body{border:1px solid #80829866;box-sizing:border-box} main{padding:24px;box-sizing:border-box} select{margin:0 6px 10px 0} button.primary{font-weight:600} #requests{max-height:120px;overflow:auto} header,footer,nav{display:flex;align-items:center;gap:10px;padding:14px;flex-wrap:wrap;background:#8881}
strong{font-size:20px;margin-right:auto}main{margin:auto;width:min(440px,90%)}
button,input,select{padding:10px;border:1px solid #8888;border-radius:9px;font:inherit}
button{cursor:pointer}button:hover{border-color:#99aaff}
.primary{background:#505add;color:white}#leave{background:#aa3247;color:white;margin-left:auto}
input{width:100%;box-sizing:border-box;margin:10px 0;font-family:monospace}
section{flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));overflow:auto;min-height:0}
video{width:100%;max-height:70vh;background:black;align-self:center}
[hidden]{display:none!important}
</style>
<header><strong>◩ StreamBridge</strong><span id=count>Canal de voz</span><button id=hide>Minimizar</button></header>
<main id=setup><h2>Compartilhar sua tela</h2>
<p>Monitor inteiro</p><select id=monitor></select>
<p>Qualidade e taxa de quadros</p><select id=size><option value="0">Nativa</option></select>
<select id=fps><option value=30>30 FPS</option><option value=60>60 FPS</option></select>
<p><label><input id=audio type=checkbox style="width:auto"> Incluir som do computador</label></p>
<button class=primary id=create>Iniciar transmissão</button> <button id=join>Assistir</button></main>
<div id=requests></div>
<nav hidden id=bar><button id=share class=primary>Compartilhar tela</button><button id=cam>Câmera</button><button id=mic>Microfone</button><button hidden id=sound>Silenciar sistema</button>
<button id=leave>Sair</button></nav><section hidden id=stage></section>
<footer id=msg>Câmera e microfone desligados</footer>
<script nonce="${nonce}">${peerSource}</script>
<script nonce="${nonce}">
const $=id=>document.getElementById(id), say=t=>$('msg').textContent=t;
const bytes=t=>new TextEncoder().encode(t), hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
const screens=${JSON.stringify(displays)};
screens.forEach((id,i)=>$('monitor').add(new Option('Monitor '+(i+1),id)));
$('create').disabled=!screens.length;
if(!screens.length)say('Nenhum monitor disponível. Reabra o painel.');
$('hide').onclick=()=>{location.hash='minimize';};
const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const hash=async t=>hex(await crypto.subtle.digest('SHA-256',bytes(t)));
const links=new Map(), media=new Map(), calls=new Map(), incoming=new Map();
let peer,host,epoch=0;
for(const height of [720,1080,1440,2160]){
 if(navigator.mediaDevices.getSupportedConstraints().height) $('size').add(new Option('Até '+height+'p',height));
}
function display(stream,local){
 const v=document.createElement(stream.getVideoTracks().length?'video':'audio');
 v.autoplay=true;v.playsInline=true;v.muted=local;v.srcObject=stream;
 if(!local)v.controls=true;
 $('stage').append(v);v.play().catch(()=>say('Clique em reproduzir para ouvir.'));
 return v;
}
function update(){
 $('count').textContent=peer?.id===host?'Assistindo · '+links.size:'Canal de voz';
 $('share').hidden=peer?.id!==host;
 $('cam').hidden=$('mic').hidden=peer?.id!==host;
 $('share').textContent=media.has('share')?'Parar tela':'Compartilhar tela';
 $('mic').textContent=media.has('mic')?'Silenciar microfone':'Ativar microfone';
 $('cam').textContent=media.has('cam')?'Desligar câmera':'Ativar câmera';
 const track=media.get('share')?.stream.getAudioTracks()[0];
 $('sound').hidden=!track;
 $('sound').textContent=track?.enabled?'Silenciar sistema':'Ativar som do sistema';
}
function send(id,kind){
 const item=media.get(kind);
 if(!item)return;
 const c=peer.call(id,item.stream,{metadata:{kind}});
 if(c){calls.set(id+':'+kind,c); c.on('error',e=>say(e.message));}
}
function stop(kind){
 const item=media.get(kind);
 if(!item)return;
 media.delete(kind);item.stream.getTracks().forEach(t=>t.stop());item.view?.remove();
 for(const [id,ch] of links){
   ch.send({stop:kind});calls.get(id+':'+kind)?.close();calls.delete(id+':'+kind);
 }
 update();
}
function receive(c){
 const kind=c.metadata?.kind;
 if(c.peer!==host||!links.has(c.peer)||!['mic','cam','share'].includes(kind))return c.close();
 const k=c.peer+':'+kind;
 incoming.get(k)?.close();
 incoming.set(k,c);
 let view;
 c.on('stream',stream=>{if(!view&&incoming.get(k)===c)view=display(stream,false);});
 c.on('close',()=>{view?.remove();if(incoming.get(k)===c)incoming.delete(k);});
 c.answer();
}
let previewConnection;
async function previewAnswer(sdp){
 const video=$('stage').querySelector('video');
 const stream=video?.srcObject;
 if(!stream?.getVideoTracks().length)return '';
 previewConnection?.close();
 const pc=previewConnection=new RTCPeerConnection({iceServers:[]});
 await pc.setRemoteDescription({type:'offer',sdp});
 for(const t of stream.getVideoTracks())pc.addTrack(t,stream);
 await pc.setLocalDescription(await pc.createAnswer());
 if(pc.iceGatheringState!=='complete')await new Promise(resolve=>{
    pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')resolve();};
    setTimeout(resolve,1500);
 });
 return pc.localDescription.sdp;
}
function end(reason){
 previewConnection?.close();
 epoch++;
 const old=peer;peer=null;
 for(const kind of [...media.keys()])stop(kind);
 links.clear();calls.clear();incoming.clear();old?.destroy();
 $('requests').replaceChildren();$('stage').replaceChildren();$('stage').hidden=$('bar').hidden=true;
 $('setup').hidden=false;$('count').textContent='WebRTC direto';say(reason);
}
function connect(ch){
 const generation=epoch;
 const timeout=setTimeout(()=>{if(generation===epoch)end('Sem resposta do transmissor.');},50000);
 ch.on('open',()=>{
   if(generation!==epoch)return;
   say('Aguardando aprovação • '+peer.id.slice(0,6));
 });
 ch.on('data',data=>{
   if(generation!==epoch)return;
   if(data?.accepted){links.set(ch.peer,ch);clearTimeout(timeout);update();say('Conectado');ch.send({ready:true});}
   if(data?.stop)incoming.get(ch.peer+':'+data.stop)?.close();
 });
 ch.on('error',()=>{if(generation===epoch)end('Falha na conexão com o transmissor.');});
 ch.on('close',()=>{
   clearTimeout(timeout);
   if(generation===epoch)end('Pedido recusado ou transmissão encerrada.');
 });
}
async function start(create){


 if($('create').disabled&&create)return;
 const gen=++epoch;
 if(create){
   $('join').disabled=$('create').disabled=true;
   await $('share').onclick();
   $('join').disabled=$('create').disabled=false;
   if(!media.has('share')||gen!==epoch)return;
 }
 const key='${scope}';
 const room=await hash('room|'+key);
 if(gen!==epoch)return;
 host=room;

 $('setup').hidden=true;$('stage').hidden=$('bar').hidden=false;
 say('Conectando…');update();
 const client=peer=new Peer(create?host:random(),{config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}});
 client.on('call',receive);
 client.on('connection',ch=>{
   if(client!==peer||client.id!==host){ch.close();return;}
   const row=document.createElement('div');
   row.style.padding='12px';
   row.textContent='Pedido para assistir • '+ch.peer.slice(0,6)+' ';
   if(!/^[a-f0-9]{32}$/.test(ch.peer)){ch.close();return;}
   const accept=document.createElement('button'),deny=document.createElement('button');
   accept.textContent='Permitir';deny.textContent='Recusar';
   row.append(accept,deny);$('requests').append(row);
   const reject=()=>{row.remove();ch.close();};
   const timeout=setTimeout(reject,45000);
   ch.on('close',()=>{clearTimeout(timeout);row.remove();});
   ch.on('error',()=>row.remove());
   deny.onclick=reject;
   accept.onclick=()=>{
      clearTimeout(timeout);row.remove();
      if(client!==peer||!ch.open)return reject();
      links.set(ch.peer,ch);ch.send({accepted:true});
      ch.on('close',()=>{if(client===peer){links.delete(ch.peer);update();for(const [k,c] of calls)if(k.startsWith(ch.peer+':')){c.close();calls.delete(k);}}});
      update();
      ch.on('data',msg=>{if(msg?.ready && links.get(ch.peer)===ch)for(const kind of media.keys())if(!calls.has(ch.peer+':'+kind))send(ch.peer,kind);});
   };
 });
 client.on('open',()=>{
   update();
   if(create)say('Transmitindo • confirme o código do espectador na call antes de permitir.');
   else if(!create) say('Buscando transmissão…');
   if(!create)connect(client.connect(host,{reliable:true}));

 });
 client.on('error',e=>{
   if(client!==peer)return;
   if(!links.size)end(e.type==='peer-unavailable'?'Nenhuma transmissão neste canal.':e.type==='unavailable-id'?'Já existe uma transmissão. Clique em Assistir.':'Não foi possível conectar • '+e.type);
   else say(e.message);
 });
 client.on('disconnected',()=>{if(client===peer)end('Sinalização desconectada');});
}
$('create').onclick=()=>start(true);
$('join').onclick=()=>start(false);
$('leave').onclick=()=>end('Chamada encerrada');
$('sound').onclick=()=>{const t=media.get('share').stream.getAudioTracks()[0];t.enabled=!t.enabled;update();};
function publish(kind,stream){
 media.set(kind,{stream,view:kind==='mic'?null:display(stream,true)});
 (stream.getVideoTracks()[0]||stream.getTracks()[0]).onended=()=>{if(media.get(kind)?.stream===stream){if(kind==='share')end('Transmissão encerrada');else stop(kind);}};
 update();
 for(const id of links.keys())send(id,kind);
}
for(const kind of ['share','cam','mic'])$(kind).onclick=async()=>{
 if(media.has(kind))return kind==='share'?end('Transmissão encerrada'):stop(kind);
 const gen=epoch;
 $(kind).disabled=true;
 try{
   if(kind==='share')history.replaceState(null,'','#screen='+$('monitor').value+'&audio='+Number($('audio').checked));
   const height=Number($('size').value);
   const stream=kind==='share'?await navigator.mediaDevices.getDisplayMedia({
     video:{frameRate:{max:Number($('fps').value)},...(height?{height:{max:height},width:{max:Math.round(height*16/9)}}:{})},audio:$('audio').checked
   }):await navigator.mediaDevices.getUserMedia({video:kind==='cam',audio:kind==='mic'});
   if(gen!==epoch)return stream.getTracks().forEach(t=>t.stop());
   publish(kind,stream);
   const s=stream.getVideoTracks()[0]?.getSettings();
   say(s?'Captura local · '+s.width+'×'+s.height+' · '+Math.round(s.frameRate||0)+' FPS':'Microfone ligado');
 }catch(e){say('Captura cancelada ou indisponível • '+e.message);}
 finally{$(kind).disabled=false;}
};
window.addEventListener('pagehide',()=>end('Encerrado'));
</script>`;
}
