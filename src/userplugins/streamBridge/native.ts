import { BrowserWindow, desktopCapturer, dialog, IpcMainInvokeEvent, session } from "electron";
import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";

import { directPage } from "./direct";
import { page } from "./panel";

let current: { win: BrowserWindow; owner: number; scope: string; } | undefined;

export function close(event: IpcMainInvokeEvent) {
    if (current?.owner === event.sender.id) current.win.destroy();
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
        current.win.show();
        current.win.focus();
        return;
    }
    current?.win.destroy();
    const key = randomBytes(24).toString("hex");
    const ses = session.fromPartition("bridge-" + key, { cache: false });
    const win = new BrowserWindow({
        parent, width: 1080, height: 720, minWidth: 520, minHeight: 430,
        title: "StreamBridge", autoHideMenuBar: true,
        webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, webSecurity: true }
    });
    current = { owner: owner.id, win, scope };
    const wc = win.webContents;
    wc.setWindowOpenHandler(() => ({ action: "deny" }));
    wc.on("will-navigate", e => e.preventDefault());
    wc.on("render-process-gone", () => win.destroy());
    ses.on("will-download", e => e.preventDefault());
    let local = "";
    const trusted = (url: string) => direct ? !!local && (url === local || url.startsWith(local + "/")) : url === origin || url.startsWith(origin + "/");
    ses.setPermissionCheckHandler((contents, permission, url) =>
        contents === wc && (permission === "media" || (direct && permission === "clipboard-sanitized-write")) && trusted(url));
    ses.setPermissionRequestHandler(async (contents, permission, done, info) => {
        if (contents !== wc || !trusted(info.requestingUrl) || win.isDestroyed()) return done(false);
        if (permission === "display-capture" || (direct && permission === "clipboard-sanitized-write")) return done(true);
        if (permission !== "media") return done(false);
        const kinds = "mediaTypes" in info ? info.mediaTypes?.join(", ") : "";
        try {
            const answer = await dialog.showMessageBox(win, {
                message: origin + " solicita acesso a " + (kinds || "dispositivos de mídia"),
                buttons: ["Negar", "Permitir"], defaultId: 0, cancelId: 0
            });
            done(answer.response === 1 && !win.isDestroyed());
        } catch { done(false); }
    });
    let picking = false;
    ses.setDisplayMediaRequestHandler(async (req, done) => {
        if (picking || !req.videoRequested || !trusted(req.securityOrigin) || !req.frame || (direct ? req.frame !== wc.mainFrame : req.frame.parent !== wc.mainFrame))
            return done({});
        picking = true;
        try {
            const sources = await desktopCapturer.getSources({ types: ["screen"], thumbnailSize: { width: 0, height: 0 } });
            if (!sources.length || win.isDestroyed()) return done({});
            const audio = process.platform === "win32" && req.audioRequested;
            const answer = await dialog.showMessageBox(win, {
                message: "Transmitir um monitor inteiro para " + origin + "?",
                detail: audio ? "O áudio inclui outros aplicativos e a própria chamada." : "Captura sem áudio do sistema.",
                buttons: ["Cancelar", ...sources.map((s, i) => (i + 1) + " · " + s.name)],
                ...(audio ? { checkboxLabel: "Incluir áudio do computador", checkboxChecked: false } : {}),
                defaultId: 0, cancelId: 0
            });
            const video = sources[answer.response - 1];
            if (!video || win.isDestroyed() || !req.frame || !trusted(req.frame.url)) return done({});
            done(audio && answer.checkboxChecked ? { video, audio: "loopback" } : { video });
        } catch { done({}); }
        finally { picking = false; }
    });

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
        response.end((direct ? directPage : page)(origin, createHash("sha256").update(scope).digest("hex"), key));
    });
    const destroy = () => win.destroy();
    owner.once("destroyed", destroy);
    owner.once("did-navigate", destroy);
    win.once("closed", () => {
        owner.off("destroyed", destroy);
        owner.off("did-navigate", destroy);
        http.close();
        http.closeAllConnections();
        ses.setDisplayMediaRequestHandler(null);
        ses.setPermissionRequestHandler(null);
        ses.setPermissionCheckHandler(null);
        if (current?.win === win) current = undefined;
    });
    try {
        await new Promise<void>((resolve, reject) => {
            http.once("error", reject);
            http.listen(0, "127.0.0.1", resolve);
        });
        const addr = http.address();
        if (!addr || typeof addr === "string" || win.isDestroyed()) throw Error("Painel fechado.");
        local = "http://127.0.0.1:" + addr.port;
        await win.loadURL(local + "/" + key);
    } catch (error) {
        win.destroy();
        throw error;
    }
}
