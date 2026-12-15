// Run with Electron from a Vencord checkout after bundling native.ts into native.cjs.
const { app, BrowserWindow, session, dialog } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const bridge = require('./native.cjs');
const wait = ms=>new Promise(r=>setTimeout(r,ms));
const report = data=>fs.appendFileSync('bridge-result.log',JSON.stringify(data)+'\n');
app.whenReady().then(async()=>{
    const isolated=session.fromPartition('test-owner');
    isolated.protocol.handle('https',()=>new Response('<html></html>',{headers:{'Content-Type':'text/html'}}));
    let picker=false;
    dialog.showMessageBox=async(_win,opts)=>{
        if(opts.message.startsWith('Transmitir')) picker=true;
        return {response:opts.message.endsWith('dispositivos de m\u00eddia') ? 1 : 0,checkboxChecked:false};
    };
    const parent=new BrowserWindow({show:false,webPreferences:{session:isolated}});
    await parent.loadURL('https://discord.com/channels/1/2');
    const sender=parent.webContents;
    const event={sender,senderFrame:sender.mainFrame};
    await assert.rejects(bridge.open(event,'http://bad','1','2'));
    await bridge.open(event,'https://meet.jit.si','1','2');
    const win=BrowserWindow.getAllWindows().find(w=>w!==parent);
    const wc=win.webContents;
    const run=code=>wc.executeJavaScript(code);
    const read=()=>run("({state:el('status').textContent, frames:document.querySelectorAll('iframe').length, joined:!el('mic').disabled && !el('controls').hidden})");
    assert.equal(await run("el('invite').value.length"),32);
    await run("el('invite').value='';el('join').click()");
    assert.equal((await read()).frames,0);
    await run("el('generate').click();el('join').click()");
    await wait(8500);
    const result=await read();
    report(result);
    report(wc.mainFrame.frames.map(f=>[new URL(f.url).origin,f.url.includes('sb')]));
    const frame=wc.mainFrame.frames[0];
    if(frame && frame.url.startsWith('https://meet.jit.si/')){
        report(await frame.executeJavaScript("({ready:document.readyState,buttons:document.querySelectorAll('button').length,prejoin:!!document.querySelector('input'),actions:[...document.querySelectorAll('button')].map(b=>b.innerText.slice(0,35))})"));
        report(await run("api.getIFrame().allow"));
        report(await frame.executeJavaScript("document.featurePolicy.allowsFeature('display-capture')"));
        const denied=await frame.executeJavaScript("navigator.mediaDevices.getDisplayMedia({video:true,audio:true}).then(s=>{s.getTracks().forEach(t=>t.stop());return 'unexpected'}).catch(e=>e.message)",true);
        report({picker,denied});
        assert.notEqual(denied,'unexpected');
        if(process.env.BRIDGE_GUEST==='1'){
            await frame.executeJavaScript(`(()=>{
                const input=document.querySelector('input[type=text],input:not([type])');
                if(input){
                    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'StreamBridge QA');
                    input.dispatchEvent(new Event('input',{bubbles:true}));
                }
                return true;
            })()`);
            await wait(400);
            await frame.executeJavaScript(`[...document.querySelectorAll('button')].find(b=>/^(join meeting|join now|participar|entrar)/i.test(b.innerText.trim()))?.click()`);
            await wait(5500);
            report(await read());
            report(await frame.executeJavaScript(`[...document.querySelectorAll('button')].map(b=>b.innerText.slice(0,35))`));
        }
    }
    await run("el('end').click()");
    assert.equal((await read()).frames,0);
    bridge.close(event);
    assert(win.isDestroyed());
    report('cleanup OK');
    assert.equal(result.frames,1);
    assert(frame);
    assert(picker);
    app.exit(0);
}).catch(e=>{report(String(e));app.exit(1);});
