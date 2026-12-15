if(process.env.STREAMBRIDGE_LOCAL_CAPTURE!=="1")throw Error("Set STREAMBRIDGE_LOCAL_CAPTURE=1 to test real monitor and system audio on this PC");
const {app,BrowserWindow,session}=require('electron');
const assert=require('node:assert/strict');
const log=x=>require('fs').appendFileSync('direct.log',JSON.stringify(x)+'\n');
const wait=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
 const ses=session.fromPartition('fake');
 ses.protocol.handle('https',()=>new Response('<html></html>',{headers:{'Content-Type':'text/html'}}));
 const channel=String(Date.now())+String(Math.floor(Math.random()*1000000));
 async function client(){
  const parent=new BrowserWindow({show:false,webPreferences:{session:ses}});
  await parent.loadURL('https://discord.com/channels/1/2');
  const sender=parent.webContents;
  delete require.cache[require.resolve('./native.cjs')];
  const contents=require('electron').webContents;
  const before=new Set(contents.getAllWebContents());
  await require('./native.cjs').open({sender,senderFrame:sender.mainFrame},'https://meet.jit.si','1',channel,true);
  const wc=contents.getAllWebContents().find(w=>!before.has(w)&&w.getURL().startsWith('http://127.0.0.1:'));
  return code=>wc.executeJavaScript(code,true);
 }
 const a=await client(),b=await client();
 await a("$('audio').checked=true;$('size').value='720'; start(true)");
 await wait(2200);
 log(await a("$('msg').textContent"));
 await b("start(false)");
 for(let i=0;i<20&&!await b("links.size");i++)await wait(400);
 await wait(600);
 log(await a("[screens,$('msg').textContent,media.get('share')?.stream.getTracks().map(t=>t.kind)]"));
 assert.equal(await b("incoming.size"),0);
 await a("$('requests').querySelector('button').click()");
 await wait(500);
 for(const c of [a,b])log(await c("[links.size,$('msg').textContent]"));
 assert.equal(await b("links.size"),1);
 await a("window.ac=new AudioContext();window.osc=ac.createOscillator();window.gain=ac.createGain();gain.gain.value=.02;osc.connect(gain);gain.connect(ac.destination);osc.start();ac.resume();true");
  await wait(3500);
 const stats=await b(`(async()=>{const c=[...incoming.values()][0];if(!c)return [];
 const s=await c.peerConnection.getStats();return [...s.values()].filter(x=>x.type==='inbound-rtp').map(x=>[x.kind,x.framesDecoded,x.totalAudioEnergy,x.bytesReceived]);})()`);
 log(stats);
 assert(stats.some(x=>x[1]>2)&&stats.some(x=>x[2]>0));
 await a("osc.stop();stop('share')");
 await wait(600);
 assert.equal(await b("incoming.size"),0);
 await a("end('done')");
 await wait(900);
 assert.equal(await b("links.size"),0);
 log('OK');app.exit(0);
}).catch(e=>{log(String(e));app.exit(1)});
setTimeout(()=>app.exit(2),25000);

