const {app,BrowserWindow,session}=require('electron');
const assert=require('node:assert/strict');
const log=x=>require('fs').appendFileSync('direct.log',JSON.stringify(x)+'\n');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 const ses=session.fromPartition('fake');
 ses.protocol.handle('https',()=>new Response('<html></html>',{headers:{'Content-Type':'text/html'}}));
 async function client(){
  const parent=new BrowserWindow({show:false,webPreferences:{session:ses}});
  await parent.loadURL('https://discord.com/channels/1/2');
  const sender=parent.webContents;
  delete require.cache[require.resolve('./native.cjs')];
  await require('./native.cjs').open({sender,senderFrame:sender.mainFrame},'https://meet.jit.si','1','2',true);
  const wc=parent.getChildWindows()[0].webContents;
  return code=>wc.executeJavaScript(code,true);
 }
 const a=await client(),b=await client();
 await a("start(true)");
 await wait(2200);
 log(await a("$('msg').textContent"));
 const code=await a("$('invite').value");
 await b("$('invite').value='"+code+"'; start(false)");
 for(let i=0;i<20&&!await b("links.size");i++)await wait(400);
 for(const c of [a,b])log(await c("[links.size,$('msg').textContent]"));
 assert.equal(await b("links.size"),1);
 await a(`(()=>{
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d');
 const ac=new AudioContext(),osc=ac.createOscillator(),out=ac.createMediaStreamDestination();
 osc.connect(out);osc.start();ac.resume();
 setInterval(()=>{ctx.fillStyle=Date.now()%500<250?'red':'blue';ctx.fillRect(0,0,300,150)},40);
 const stream=canvas.captureStream(25);stream.addTrack(out.stream.getAudioTracks()[0]);
 publish('share',stream);
 })()`);
 await wait(3500);
 const stats=await b(`(async()=>{const c=[...incoming.values()][0];if(!c)return [];
 const s=await c.peerConnection.getStats();return [...s.values()].filter(x=>x.type==='inbound-rtp').map(x=>[x.kind,x.framesDecoded,x.totalAudioEnergy,x.bytesReceived]);})()`);
 log(stats);
 assert(stats.some(x=>x[1]>2)&&stats.some(x=>x[2]>0));
 await a("stop('share')");
 await wait(600);
 assert.equal(await b("incoming.size"),0);
 await a("end('done')");
 await wait(900);
 assert.equal(await b("links.size"),0);
 log('OK');app.exit(0);
}).catch(e=>{log(String(e));app.exit(1)});
setTimeout(()=>app.exit(2),25000);

