import { BrowserWindow, BrowserView, desktopCapturer, dialog, IpcMainInvokeEvent, session } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

import { directPage } from "./direct";
import { page } from "./panel";

let current: { view: BrowserView; owner: number; scope: string; } | undefined;

export function close(event: IpcMainInvokeEvent) {
    if (current?.owner === event.sender.id) current.view.webContents.close();
}

export async function open(event: IpcMainInvokeEvent, server: string, guild: string, channel: string, direct = false) {
    const owner = event.sender;
    const parent = BrowserWindow.fromWebContents(owner);
    if (!parent || event.senderFrame !== owner.mainFrame || !/^https:\/\/(?:(?:canary|ptb)\.)?discord\.com\//.test(owner.getURL()))
        throw Error("Abra pelo Discord Desktop.");
    if (!/^https:\/\/[a-z0-9.-]+(:[0-9]+)?\/?$/i.test(server) || ![guild, channel].every(x => /^\d{1,22}$/.test(x)))
        throw Error("Verifique o servidor HTTPS e o canal.");
    const origin = direct ? "StreamBridge" : new URL(server).origin;
    const scope = [origin, guild, channel].join("|");
    if (current?.scope === scope && current.owner === owner.id) {
        if (direct) return;
        if (!parent.getBrowserViews().includes(current.view)) parent.addBrowserView(current.view);
        parent.setTopBrowserView(current.view);
        current.view.webContents.focus();
        return;
    }
    current?.view.webContents.close();
    const key = randomBytes(24).toString("hex");
    const ses = session.fromPartition("bridge-" + key, { cache: false });
    const view = new BrowserView({
        webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true, backgroundThrottling: false }
    });
    current = { owner: owner.id, view, scope };
    const wc = view.webContents;
    const resize = () => {
        const [w, h] = parent.getContentSize();
        const width = Math.min(w - 24, 980);
        const height = Math.min(h - 76, 680);
        view.setBounds({ x: Math.floor((w - width) / 2), y: 48, width: Math.max(1, width), height: Math.max(1, height) });
    };
    if (!direct) parent.addBrowserView(view);
    parent.on("resize", resize);
    resize();
    wc.on("did-navigate-in-page", (_, url) => {
        if (url.endsWith("#minimize")) {
            parent.removeBrowserView(view);
            void wc.executeJavaScript("history.replaceState(null,'',location.pathname)");
        }
    });
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", e => e.preventDefault());
    wc.on("render-process-gone", () => wc.close());
    ses.on("will-download", e => e.preventDefault());
    let local = "";
    const trusted = (url: string) => direct ? !!local && (url === local || url.startsWith(local + "/")) : url === origin || url.startsWith(origin + "/");
    ses.setPermissionCheckHandler((contents, permission, url) =>
        contents === wc && (permission === "media" || (direct && permission === "clipboard-sanitized-write")) && trusted(url));
    ses.setPermissionRequestHandler(async (contents, permission, done, info) => {
        if (contents !== wc || !trusted(info.requestingUrl) || wc.isDestroyed()) return done(false);
        if (permission === "display-capture" || (direct && permission === "clipboard-sanitized-write")) return done(true);
        if (permission !== "media") return done(false);
        if (direct && "mediaTypes" in info && info.mediaTypes?.length === 0) return done(true);
        const kinds = "mediaTypes" in info ? info.mediaTypes?.join(", ") : "";
        try {
            const answer = await dialog.showMessageBox(parent, {
                message: origin + " solicita acesso a " + (kinds || "dispositivos de mídia"),
                buttons: ["Negar", "Permitir"], defaultId: 0, cancelId: 0
            });
            done(answer.response === 1 && !wc.isDestroyed());
        } catch { done(false); }
    });
    let picking = false;
    ses.setDisplayMediaRequestHandler(async (req, done) => {
        if (picking || !req.videoRequested || !trusted(req.securityOrigin) || !req.frame || (direct ? req.frame !== wc.mainFrame : req.frame.parent !== wc.mainFrame))
            return done({});
        picking = true;
        try {
            const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
            if (!sources.length || wc.isDestroyed()) return done({});
            const audio = process.platform === "win32" && req.audioRequested;
            if (direct) {
                const match = new URL(req.frame.url).hash.match(/^#screen=(\d+)&audio=([01])$/);
                const video = match && sources.find(source => source.id === "screen:" + match[1] + ":0");
                if (!match || !video || !req.userGesture) return done({});
                return done(audio && match[2] === "1" ? { video, audio: "loopback" } : { video });
            }
            const answer = await dialog.showMessageBox(parent, {
                message: "Transmitir um monitor inteiro para " + origin + "?",
                detail: audio ? "O áudio inclui outros aplicativos e a própria chamada." : "Captura sem áudio do sistema.",
                buttons: ["Cancelar", ...sources.map((s, i) => (i + 1) + " · " + s.name)],
                ...(audio ? { checkboxLabel: "Incluir áudio do computador", checkboxChecked: false } : {}),
                defaultId: 0, cancelId: 0
            });
            const video = sources[answer.response - 1];
            if (!video || wc.isDestroyed() || !req.frame || !trusted(req.frame.url)) return done({});
            done(audio && answer.checkboxChecked ? { video, audio: "loopback" } : { video });
        } catch { done({}); }
        finally { picking = false; }
    });

    const displays = direct ? await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } }).catch(() => []) : [];
    if (wc.isDestroyed()) return;
    const http = createServer((request, response) => {
        const addr = http.address();
        if (!addr || typeof addr === "string" || request.headers.host !== "127.0.0.1:" + addr.port || request.url !== "/" + key || request.method !== "GET") {
            response.writeHead(404).end();
            return;
        }
        response.writeHead(200, {
            "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer",
            "Content-Security-Policy": direct
                ? "default-src 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + key + "'; media-src blob:; connect-src https://0.peerjs.com wss://0.peerjs.com"
                : "default-src 'none'; frame-ancestors 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + key + "' " + origin + "; frame-src " + origin + "; connect-src " + origin
        });
        const channelKey = createHash("sha256").update(scope).digest("hex");
        response.end(direct ? directPage(displays.map(s => s.id.split(":")[1]), channelKey, key) : page(origin, channelKey, key));
    });
    const destroy = () => wc.close();
    owner.once("destroyed", destroy);
    owner.once("did-navigate", destroy);
    wc.once("destroyed", () => {
        parent.off("resize", resize);
        if (!parent.isDestroyed() && !direct) parent.removeBrowserView(view);
        owner.off("destroyed", destroy);
        owner.off("did-navigate", destroy);
        http.close();
        http.closeAllConnections();
        ses.setDisplayMediaRequestHandler(null);
        ses.setPermissionRequestHandler(null);
        ses.setPermissionCheckHandler(null);
        if (current?.view === view) current = undefined;
    });
    try {
        await new Promise<void>((resolve, reject) => {
            http.once("error", reject);
            http.listen(0, "127.0.0.1", resolve);
        });
        const addr = http.address();
        if (!addr || typeof addr === "string" || wc.isDestroyed()) throw Error("Painel fechado.");
        local = "http://127.0.0.1:" + addr.port;
        await wc.loadURL(local + "/" + key);
        if (!direct) parent.setTopBrowserView(view);
        resize();
        if (!direct) wc.focus();
        if (!await wc.executeJavaScript("Boolean(document.querySelector('main'))")) throw Error("Falha ao carregar painel.");

    } catch (error) {
        wc.close();
        throw error;
    }
}

export async function monitors(event: IpcMainInvokeEvent) {
    if (event.senderFrame !== event.sender.mainFrame) throw Error("Janela inválida");
    return (await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: {width: 0, height: 0} })).map(s => s.name);
}

export async function control(event: IpcMainInvokeEvent, action: string, screen: number, size: number, fps: number, audio: boolean) {
    if (!current || current.owner !== event.sender.id || !current.scope.startsWith("StreamBridge|")) throw Error("Painel fechado");
    const wc = current.view.webContents;
    if (action === "stop") return wc.close();
    if (!Number.isInteger(screen) || ![0,720,1080,1440,2160].includes(size) || ![30,60].includes(fps)) throw Error("Perfil inválido");
    if (action === "start" || action === "watch") {
        const options = JSON.stringify({screen,size,fps,audio:!!audio,create:action==="start"});
        await wc.executeJavaScript(`(async()=>{const o=${options};if(peer)return; $('monitor').selectedIndex=o.screen;$('size').value=o.size;$('fps').value=o.fps;$('audio').checked=o.audio;await start(o.create);})()`,true);
    }
    if(action==="sound") await wc.executeJavaScript(`if(!$('sound').hidden)$('sound').click()`);
    if(action==="muteViewer") await wc.executeJavaScript(`for(const v of $('stage').querySelectorAll('video,audio'))v.muted=!v.muted`);
    return wc.executeJavaScript("({msg:$('msg').textContent,host:peer?.id===host,sound:!$('sound').hidden,muted:peer?.id===host?!media.get('share')?.stream.getAudioTracks()[0]?.enabled:!!$('stage').querySelector('video')?.muted,active:!!peer,count:$('count').textContent})");
}

export async function preview(event: IpcMainInvokeEvent, offer: string) {
    if (!current || current.owner !== event.sender.id || !current.scope.startsWith("StreamBridge|") || typeof offer !== "string" || offer.length > 64000) throw Error("Sessão inválida");
    return current.view.webContents.executeJavaScript(`previewAnswer(${JSON.stringify(offer)})`) as Promise<string>;
}

export async function roster(event: IpcMainInvokeEvent, self: string, ids: string[]) {
    if (!current || current.owner !== event.sender.id || !current.scope.startsWith("StreamBridge|")) return;
    if (!Array.isArray(ids) || !ids.includes(self) || !ids.every(id => /^\d{1,22}$/.test(id))) throw Error("Entre na chamada primeiro.");
    await current.view.webContents.executeJavaScript(`setRoster(${JSON.stringify(self)},${JSON.stringify(ids)})`);
}
