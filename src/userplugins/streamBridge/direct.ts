import { peerSource } from "./peer";

export function directPage(_origin: string, scope: string, nonce: string) {
    return `<!doctype html><meta charset=utf-8><title>StreamBridge</title>
<style>
:root{color-scheme:dark light;font:15px system-ui;background:light-dark(#f4f5fc,#17181e);color:light-dark(#252633,#eeeef6)}
body{margin:0;display:flex;flex-direction:column;height:100vh}
header,footer,nav{display:flex;align-items:center;gap:10px;padding:14px;flex-wrap:wrap;background:#8881}
strong{font-size:20px;margin-right:auto}main{margin:auto;width:min(440px,90%)}
button,input,select{padding:10px;border:1px solid #8888;border-radius:9px;font:inherit}
button{cursor:pointer}button:hover{border-color:#99aaff}
.primary{background:#505add;color:white}#leave{background:#aa3247;color:white;margin-left:auto}
input{width:100%;box-sizing:border-box;margin:10px 0;font-family:monospace}
section{flex:1;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));overflow:auto;min-height:0}
video{width:100%;max-height:70vh;background:black;align-self:center}
[hidden]{display:none!important}
</style>
<header><strong>◩ StreamBridge</strong><span id=count>WebRTC direto</span></header>
<main id=setup><h2>Chamada do canal</h2><p>Crie uma sala e envie o código em particular. Para assistir, cole o convite recebido no mesmo canal de voz.</p>
<button class=primary id=create>Criar sala</button><input id=invite placeholder="Código de 32 caracteres" maxlength=32 autocomplete=off><button id=join>Entrar com convite</button></main>
<nav hidden id=bar><button id=copy>Copiar convite</button><button id=share class=primary>Compartilhar tela</button><button id=cam>Câmera</button><button id=mic>Microfone</button><button hidden id=sound>Silenciar sistema</button>
<select id=size title="Limite de captura"><option value="0">Nativa</option></select><select id=fps title="Limite de FPS"><option>30</option><option>60</option></select>
<button id=leave>Sair</button></nav><section hidden id=stage></section>
<footer id=msg>Câmera e microfone desligados</footer>
<script nonce="${nonce}">${peerSource}</script>
<script nonce="${nonce}">
const $=id=>document.getElementById(id), say=t=>$('msg').textContent=t;
const bytes=t=>new TextEncoder().encode(t), hex=a=>Array.from(new Uint8Array(a),x=>x.toString(16).padStart(2,'0')).join('');
const random=()=>hex(crypto.getRandomValues(new Uint8Array(16)));
const hash=async t=>hex(await crypto.subtle.digest('SHA-256',bytes(t)));
const links=new Map(), media=new Map(), calls=new Map(), incoming=new Map();
let peer,host,secret,epoch=0;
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
 $('count').textContent='Na sala · '+(links.size+1);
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
 if(!links.has(c.peer)||!['mic','cam','share'].includes(kind))return c.close();
 const k=c.peer+':'+kind;
 incoming.get(k)?.close();
 incoming.set(k,c);
 let view;
 c.on('stream',stream=>{if(!view&&incoming.get(k)===c)view=display(stream,false);});
 c.on('close',()=>{view?.remove();if(incoming.get(k)===c)incoming.delete(k);});
 c.answer();
}
function end(reason){
 epoch++;
 const old=peer;peer=null;
 for(const kind of [...media.keys()])stop(kind);
 links.clear();calls.clear();incoming.clear();old?.destroy();
 $('stage').replaceChildren();$('stage').hidden=$('bar').hidden=true;
 $('setup').hidden=false;$('count').textContent='WebRTC direto';say(reason);
}
function connect(ch){
 if(!ch)return;
 const generation=epoch,challenge=random();
 const timeout=setTimeout(()=>{if(generation===epoch&&links.get(ch.peer)!==ch){ch.close();if(ch.peer===host)end('Tempo esgotado. Verifique a rede e o convite.');}},15000);
 const proof=(a,b,n)=>hash(secret+'|'+a+'|'+b+'|'+n);
 ch.on('open',()=>ch.send({challenge}));
 ch.on('data',async data=>{
   if(generation!==epoch||!data)return;
   if(typeof data.challenge==='string'){
      const signature=await proof(peer.id,ch.peer,data.challenge);
      if(ch.open&&generation===epoch)ch.send({signature});
      return;
   }
   if(links.get(ch.peer)!==ch){
      if(!data.signature||data.signature!==await proof(ch.peer,peer.id,challenge)||!ch.open||generation!==epoch||links.has(ch.peer))return ch.close();
      clearTimeout(timeout);
      if(peer.id===host)ch.send({others:[...links.keys()]});
      links.set(ch.peer,ch);update();say('Conectado');
      for(const kind of media.keys())send(ch.peer,kind);
      return;
   }
   if(ch.peer===host&&Array.isArray(data.others))for(const id of data.others){
      if(id!==peer.id&&!links.has(id))connect(peer.connect(id,{reliable:true}));
   }
   if(data.stop)incoming.get(ch.peer+':'+data.stop)?.close();
 });
 ch.on('error',e=>say(e.message));
 ch.on('close',()=>{
   clearTimeout(timeout);
   if(generation!==epoch)return;
   if(ch.peer===host)return end('Anfitrião desconectado');
   if(links.get(ch.peer)!==ch)return;
   links.delete(ch.peer);
   for(const map of [calls,incoming])for(const [k,c] of map)if(k.startsWith(ch.peer+':')){c.close();map.delete(k);}
   update();
 });
}
async function start(create){
 const code=create?random():$('invite').value.trim().toLowerCase();
 if(!/^[0-9a-f]{32}$/.test(code))return say('Convite inválido');
 const gen=++epoch;
 const key=await hash('${scope}|'+code);
 const room=await hash('room|'+key);
 if(gen!==epoch)return;
 host=room;secret=key;
 $('invite').value=code;
 $('setup').hidden=true;$('stage').hidden=$('bar').hidden=false;
 say('Conectando…');update();
 const client=peer=new Peer(create?host:random(),{config:{iceServers:[{urls:'stun:stun.l.google.com:19302'}]}});
 client.on('call',receive);
 client.on('connection',connect);
 client.on('open',()=>{
   if(create)say('Sala pronta. Copie o convite.');
   else connect(client.connect(host,{reliable:true}));
 });
 client.on('error',e=>{
   if(client!==peer)return;
   if(!links.size)end('Não foi possível conectar • '+e.type);
   else say(e.message);
 });
 client.on('disconnected',()=>{if(client===peer)end('Sinalização desconectada');});
}
$('create').onclick=()=>start(true);
$('join').onclick=()=>start(false);
$('leave').onclick=()=>end('Chamada encerrada');
$('copy').onclick=async()=>{
 try{await navigator.clipboard.writeText($('invite').value);say('Código copiado');}
 catch{say('Convite • '+$('invite').value);}
};
$('sound').onclick=()=>{const t=media.get('share').stream.getAudioTracks()[0];t.enabled=!t.enabled;update();};
function publish(kind,stream){
 media.set(kind,{stream,view:kind==='mic'?null:display(stream,true)});
 (stream.getVideoTracks()[0]||stream.getTracks()[0]).onended=()=>{if(media.get(kind)?.stream===stream)stop(kind);};
 update();
 for(const id of links.keys())send(id,kind);
}
for(const kind of ['share','cam','mic'])$(kind).onclick=async()=>{
 if(media.has(kind))return stop(kind);
 const gen=epoch;
 $(kind).disabled=true;
 try{
   const height=Number($('size').value);
   const stream=kind==='share'?await navigator.mediaDevices.getDisplayMedia({
     video:{frameRate:{max:Number($('fps').value)},...(height?{height:{max:height},width:{max:Math.round(height*16/9)}}:{})},audio:true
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
