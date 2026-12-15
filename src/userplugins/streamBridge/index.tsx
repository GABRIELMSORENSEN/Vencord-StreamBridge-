
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { Modal, openModal, useEffect, useState, ChannelStore, Menu, SelectedChannelStore, createRoot } from "@webpack/common";

const native = VencordNative.pluginHelpers.StreamBridge as PluginNative<typeof import("./native")>;
const settings = definePluginSettings({
    direct: { type: OptionType.BOOLEAN, description: "Usar WebRTC direto por canal em vez de Jitsi", default: true },
    server: {
        type: OptionType.STRING,
        description: "Origem HTTPS do Jitsi de confiança. meet.jit.si é para testes.",
        default: "https://meet.jit.si"
    }
});

function voice() { return SelectedChannelStore.getVoiceChannelId(); }
let active: string | undefined;
function leave() {
    resetPreview();
    active = undefined;
    void native?.close();
}
function changed() {
    if (active && active !== voice()) leave();
}

async function open() {
    try {
        const id = voice();
        const channel = id && ChannelStore.getChannel(id);
        if (!id || !channel || !channel.guild_id) throw Error("Entre em um canal de voz de servidor.");
        if (!native) throw Error("Recompile o Vencord Desktop com o módulo nativo.");
        active = id;
        if (settings.store.direct) {
            const monitors = await native.monitors();
            openModal(props => <Modal {...props} title="StreamBridge" actions={[]}>
                <Setup dismiss={props.onClose} monitors={monitors} guild={channel.guild_id} id={id} />
            </Modal>);
        } else await native.open(settings.store.server.trim(), channel.guild_id, id, false);
        changed();
    } catch (error) {
        openModal(props => <Modal {...props} title="StreamBridge"><div style={{ color: "var(--text-normal)", padding: 18 }}>{String(error)}</div></Modal>);
    }
}

function Setup({ monitors, guild, id, dismiss }: { dismiss: () => void; monitors: string[]; guild: string; id: string; }) {
    const [screen, setScreen] = useState(0);
    const [size, setSize] = useState(1080);
    const [fps, setFps] = useState(30);
    const [audio, setAudio] = useState(false);
    const [status, setStatus] = useState({ msg: "", count: "", request: "", active: false });
    const [busy, setBusy] = useState(false);
    const style = { padding: 12, borderRadius: 8, color: "white", background: "#393c45", cursor: "pointer" };
    async function run(action: string) {
        if (busy || voice() !== id) return;
        setBusy(true);
        try {
            if (action === "start" || action === "watch") await native.open(settings.store.server, guild, id, true);
            if (voice() !== id) return leave();
            const result = await native.control(action, screen, size, fps, audio);
            if (result?.active && (action==="start" || action==="watch")) {
                live = true;
                dismiss();
                void refreshPreview();
            }
            if(action==="stop") resetPreview();
            setStatus(result || { msg: "Encerrado", active: false, request: "", count: "" });
        } catch (e) { setStatus({ msg:String(e), active:false, request:"", count:"" }); }
        finally { setBusy(false); }
    }
    useEffect(() => {
        const timer = setInterval(() => { if(status.active && !busy) void run("status"); }, 1200);
        return () => clearInterval(timer);
    }, [status.active,busy]);
    return <div style={{padding:20, display:"grid", gap:16, color:"var(--text-normal)"}}>
        {!status.active && <>
            <strong>Compartilhar sua tela</strong>
            <select style={style} value={screen} onChange={e=>setScreen(+e.target.value)}>{monitors.map((m,i)=><option key={i} value={i}>{m}</option>)}</select>
            <div style={{display:"flex",gap:12}}>
                <select style={{...style,flex:1}} value={size} onChange={e=>setSize(+e.target.value)}>{[720,1080,1440,2160,0].map(n=><option key={n} value={n}>{n?n+"p":"Nativa"}</option>)}</select>
                <select style={{...style,flex:1}} value={fps} onChange={e=>setFps(+e.target.value)}><option value={30}>30 FPS</option><option value={60}>60 FPS</option></select>
            </div>
            <label><input type="checkbox" checked={audio} onChange={e=>setAudio(e.target.checked)} /> Incluir som do computador</label>
            <button style={{...style,background:"#5865f2"}} disabled={busy||!monitors.length} onClick={()=>run("start")}>Iniciar transmissão</button>
            <button style={style} disabled={busy} onClick={()=>run("watch")}>Assistir</button>
        </>}
        {status.active && <><strong>{status.count}</strong>
            {status.request && <>{status.request}<button style={style} onClick={()=>run("allow")}>Permitir</button><button style={style} onClick={()=>run("deny")}>Recusar</button></>}
            <button style={{...style,background:"#b32c47"}} onClick={()=>run("stop")}>Encerrar</button></>}
        {status.msg}
    </div>;
}

function Icon() {
    return <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" fill="none" strokeWidth="2">
        <rect x="2" y="3" width="20" height="14" rx="3" />
        <path d="M7 21h10m-5 0v-4m0-3V7m-4 4 4-4 4 4" />
    </svg>;
}

export default definePlugin({
    name: "StreamBridge",
    description: "Assista ou compartilhe por WebRTC ou Jitsi no canal de voz atual. Requer Discord Desktop.",
    authors: [{ name: "StreamBridge Contributors", id: 0n }],
    settings,
    enabledByDefault: true,
    start() {
        SelectedChannelStore.addChangeListener(changed);
        timer = setInterval(mount, 550);
        mount();
    },
    stop() {
        clearInterval(timer);
        unmount();
        SelectedChannelStore.removeChangeListener(changed);
        leave();
    },
    toolboxActions: { "StreamBridge • Assistir ou transmitir": open },
    contextMenus: {
        "channel-context": (items, { channel }) => {
            if (channel?.id && channel.id === voice())
                items.push(<Menu.MenuItem id="streambridge-room" label="StreamBridge • Assistir ou transmitir" action={open} />);
        }
    },
});

let timer: ReturnType<typeof setInterval>;
let holder: HTMLDivElement | undefined;
let root: ReturnType<typeof createRoot> | undefined;
let tile: HTMLDivElement | undefined;
let video: HTMLVideoElement | undefined;
let live = false;
let pending = false;
let connection: RTCPeerConnection | undefined;
let note = "";
let request = "";

function resetPreview() {
    live = false;
    connection?.close();
    connection = undefined;
    if (video) video.srcObject = null;
    tile?.remove();
    tile = video = undefined;
    request = note = "";
}

async function refreshPreview() {
    if (!live || pending) return;
    pending = true;
    try {
        const state = await native.control("status", 0, 0, 30, false);
        if (!live) return;
        if (!state?.active) {
            resetPreview();
            return;
        }
        note = state.msg;
        request = state.request;
        if (!video || (connection && !["closed","failed","disconnected"].includes(connection.connectionState))) return;
        connection?.close();
        const pc = connection = new RTCPeerConnection({iceServers:[]});
        pc.addTransceiver("video", {direction:"recvonly"});
        pc.ontrack = e => {
            if (pc === connection && video) {
                video.srcObject = new MediaStream([e.track]);
                void video.play().catch(()=>{});
            }
        };
        await pc.setLocalDescription(await pc.createOffer());
        if (pc.iceGatheringState !== "complete") await new Promise<void>(resolve => {
            pc.onicegatheringstatechange = () => { if(pc.iceGatheringState === "complete") resolve(); };
            setTimeout(resolve,1500);
        });
        if (pc !== connection) return;
        const answer = await native.preview(pc.localDescription!.sdp);
        if (!answer || pc !== connection) return pc.close();
        await pc.setRemoteDescription({ type:"answer", sdp:answer });
    } catch (e) {
        note = String(e);
        connection?.close();
    } finally { pending = false; }
}

function unmount() {
    root?.unmount();
    root = undefined;
    holder?.remove();
    holder = undefined;
    tile?.remove();
}

function mount() {
    const id = voice();
    if (!id || location.pathname.split("/")[3] !== id) {
        if (holder) unmount();
        return;
    }
    const buttons = Array.from(document.querySelectorAll<HTMLElement>("button[aria-label], [role=button][aria-label]"));
    const camera = buttons.find(b => {
        const r=b.getBoundingClientRect();
        return /câmera|camera|vídeo|turn on video|turn off video/i.test(b.ariaLabel || "") && r.x>innerWidth*.3 && r.y>innerHeight*.45 && r.width>20;
    });
    if (!camera) return;
    let anchor = camera;
    while (anchor.parentElement && anchor.parentElement.offsetWidth < 135 && anchor.parentElement.offsetWidth > 0) anchor=anchor.parentElement;
    const bar = anchor.parentElement;
    if (!bar) return;
    if (!holder?.isConnected || holder.parentElement !== bar) {
        unmount();
        holder=document.createElement("div");
        holder.style.cssText="display:flex;align-items:center;flex-shrink:0;margin:0 4px;pointer-events:auto";
        bar.insertBefore(holder,anchor.nextSibling);
        root=createRoot(holder);
    }
    const title = live ? "StreamBridge • Encerrar transmissão" : "StreamBridge • Compartilhar ou assistir";
    root!.render(<button type="button" title={title} aria-label={title}
        style={{cursor:"pointer",background:live?"#da373c":"#5865f2",color:"white",borderRadius:12,width:46,height:46,display:"grid",placeItems:"center"}}
        onClick={() => live ? leave() : void open()}><Icon /></button>);
    if (!live) return;
    if (!tile) {
        tile=document.createElement("div");
        tile.style.cssText="position:fixed;z-index:95;background:#101114;border:1px solid #5865f2;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;box-shadow:0 8px 36px #0006";
        video=document.createElement("video");
        video.autoplay=video.muted=video.playsInline=true;
        video.style.cssText="width:100%;flex:1;min-height:0;object-fit:contain";
        const strip=document.createElement("div");
        strip.style.cssText="display:flex;gap:12px;align-items:center;padding:10px;color:white;background:#202225;font:14px system-ui";
        strip.append(document.createElement("span"));
        for(const [action,label] of [["allow","Permitir"],["deny","Recusar"],["stop","Encerrar"]]) {
            const button=document.createElement("button");
            button.textContent=label;
            button.style.cssText="padding:8px 14px;color:white;border-radius:7px;cursor:pointer;background:"+(action==="allow"?"#5865f2":"#a52a40");
            button.onclick=()=>{ if(action==="stop")leave();else void native.control(action,0,0,30,false); };
            strip.append(button);
        }
        tile.append(video,strip);
    }
    if (!tile.isConnected) document.body.append(tile);
    const bounds = camera.getBoundingClientRect();
    const rect = bar.getBoundingClientRect();
    const center = rect.width < innerWidth*.7 ? rect.left+rect.width/2 : bounds.left+90;
    const width = Math.min(innerWidth*.66,(innerWidth-center)*1.89,(bounds.top-140)*1.78);
    Object.assign(tile.style,{left:(center-width/2)+"px",width:width+"px",height:(width*9/16+54)+"px",top:Math.max(76,bounds.top-width*9/16-78)+"px"});
    const strip = tile.lastElementChild!;
    (strip.firstElementChild as HTMLElement).style.flex="1";
    strip.firstElementChild!.textContent=request || note || "Conectando…";
    for(const button of [strip.children[1],strip.children[2]]) (button as HTMLElement).hidden=!request;
    void refreshPreview();
}
