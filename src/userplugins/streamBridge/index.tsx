
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { Modal, openModal, useEffect, useState, ChannelStore, Menu, SelectedChannelStore, VoiceStateStore, UserStore, createRoot } from "@webpack/common";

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
    const [status, setStatus] = useState({ msg: "", count: "", active: false });
    const [busy, setBusy] = useState(false);
    const style = { padding: 12, borderRadius: 8, color: "white", background: "#393c45", cursor: "pointer" };
    async function run(action: string) {
        if (busy || voice() !== id) return;
        setBusy(true);
        try {
            if (action === "start" || action === "watch") await native.open(settings.store.server, guild, id, true);
            await syncRoster(id);
            if (voice() !== id) return leave();
            const result = await native.control(action, screen, size, fps, audio);
            if (result?.active && (action==="start" || action==="watch")) {
                live = true;
                dismiss();
                void refreshPreview();
            }
            if(action==="stop") resetPreview();
            setStatus(result || { msg: "Encerrado", active: false, count: "" });
        } catch (e) { setStatus({ msg:String(e), active:false, count:"" }); }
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
        VoiceStateStore.addChangeListener(rosterChanged);
        timer = setInterval(mount, 550);
        mount();
    },
    stop() {
        clearInterval(timer);
        unmount();
        SelectedChannelStore.removeChangeListener(changed);
        VoiceStateStore.removeChangeListener(rosterChanged);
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
let hostMode = false;
let hasAudio = false;
let muted = false;
let grid: HTMLElement | undefined;
let previousScale = "";
let legend: HTMLDivElement | undefined;
let previousOrigin = "";
let previousTranslate = "";
function restoreGrid() {
    legend?.remove();
    legend=undefined;
    if (!grid) return;
    grid.style.scale = previousScale;
    grid.style.transformOrigin = previousOrigin;
    grid.style.translate = previousTranslate;
    grid = undefined;
}
async function syncRoster(id: string) {
    const self = UserStore.getCurrentUser().id;
    const ids = Object.values(VoiceStateStore.getVoiceStatesForChannel(id) ?? {}).filter(v=>v.channelId===id).map(v=>v.userId);
    if (!ids.includes(self)) { leave(); throw Error("Entre na chamada primeiro."); }
    await native.roster(self, ids);
}
function rosterChanged() {
    if (active && live) void syncRoster(active).catch(leave);
}

function resetPreview() {
    live = false;
    connection?.close();
    connection = undefined;
    if (video) video.srcObject = null;
    tile?.remove();
    tile = video = undefined;
    note = "";
    restoreGrid();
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
        hostMode=state.host;
        hasAudio=state.sound;
        muted=state.muted;
        note=hostMode ? "Ao vivo · "+state.count : state.msg;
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
    restoreGrid();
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
        const toggleFull = () => {
            if (document.fullscreenElement) void document.exitFullscreen();
            else if (tile) void tile.requestFullscreen().catch(()=>video?.requestFullscreen());
        };
        video.ondblclick=toggleFull;
        tile.onfullscreenchange=()=>{
            if(tile) (strip.children[2] as HTMLElement).textContent=document.fullscreenElement?"Sair da tela cheia":"Tela cheia";
        };
        for(const [action,label] of [["audio","Som"],["full","Tela cheia"],["stop","Encerrar"]]) {
            const button=document.createElement("button");
            button.textContent=label;
            button.style.cssText="padding:8px 14px;color:white;border-radius:7px;cursor:pointer;background:"+(action==="stop"?"#a52a40":"#393c45");
            button.onclick=()=>{ if(action==="stop")leave();else if(action==="full")toggleFull();else void native.control(hostMode?"sound":"muteViewer",0,0,30,false); };
            strip.append(button);
        }
        tile.append(video,strip);
    }
    if (!tile.isConnected) document.body.append(tile);
    const bounds = camera.getBoundingClientRect();
    const rect = bar.getBoundingClientRect();
    const center = rect.width < innerWidth*.7 ? rect.left+rect.width/2 : bounds.left+90;
    if (!document.fullscreenElement) {
        const area = camera.closest<HTMLElement>('[class*="callContainer"],[class*="call_"],[class*="videoGrid"]')?.getBoundingClientRect();
        const left = area && area.width>innerWidth*.45 ? area.left : Math.max(0,2*center-innerWidth);
        const top = Math.max(80,area?.top || 0);
        const available = Math.max(300,2*(center-left)-32);
        const height = Math.max(180,bounds.top-top-18);
        if(!grid?.isConnected){
            restoreGrid();
            const candidates=Array.from(document.querySelectorAll<HTMLElement>('[class*="videoGrid"],[class*="tileGrid"],[class*="participantsWrapper"],[class*="gridContainer"],[class*="videoLayout"],[class*="grid_"]'));
            grid=candidates.find(el=>{
                const r=el.getBoundingClientRect();
                return r.width>available*.42 && r.height>height*.55 && r.left<center && r.right>center && !el.contains(camera);
            });
            if(grid){
                previousScale=grid.style.scale;
                previousOrigin=grid.style.transformOrigin;
                previousTranslate=grid.style.translate;
            }
        }
        const gap=12;
        let width=available*.7;
        let x=left+gap;
        let y=top+(height-Math.min(height,width*9/16+54))/2;
        if(grid){
            if(!legend) {
                legend=document.createElement("div");
                legend.style.cssText="position:fixed;z-index:96;color:white;background:#101114e8;border-radius:6px;padding:6px 10px;font:600 14px system-ui;pointer-events:none;white-space:nowrap;overflow:hidden;text-overflow:ellipsis";
                document.body.append(legend);
            }
            const users=Object.values(VoiceStateStore.getVoiceStatesForChannel(id)??{});
            const names=users.map(v=>UserStore.getUser(v.userId)).filter(Boolean).map(u=>u.globalName||u.username);
            legend.textContent=names.join(" · ");
            legend.title=legend.textContent;
            Object.assign(legend.style,{left:(left+available*.73)+"px",top:(top+height*.69)+"px",maxWidth:Math.max(60,available*.26-20)+"px"});
            grid.style.transformOrigin="center center";
            grid.style.scale="0.28";
            grid.style.translate="0px";
            const g=grid.getBoundingClientRect();
            grid.style.translate=(left+available*.865-(g.left+g.width/2))+"px "+(top+height/2-(g.top+g.height/2))+"px";
        } else {
            width=available*.47;
            x=center-width/2;
            y=top+height*.53;
        }
        const h=Math.min(grid?height:height*.46,width*9/16+48);
        Object.assign(tile.style,{left:x+"px",width:width+"px",height:h+"px",top:y+"px"});
    }
    const strip = tile.lastElementChild!;
    (strip.firstElementChild as HTMLElement).style.cssText="flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;min-width:0";
    strip.firstElementChild!.textContent=note || "Conectando…";
    const sound=strip.children[1] as HTMLElement;
    sound.hidden=hostMode&&!hasAudio;
    sound.textContent=muted?"Ativar som":"Silenciar";
    void refreshPreview();
}
