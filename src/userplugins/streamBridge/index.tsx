import { ChatBarButton } from "@api/ChatButtons";
import { definePluginSettings } from "@api/Settings";
import definePlugin, { OptionType, PluginNative } from "@utils/types";
import { ChannelStore, Menu, SelectedChannelStore, showToast, useStateFromStores } from "@webpack/common";

const native = VencordNative.pluginHelpers.StreamBridge as PluginNative<typeof import("./native")>;
const settings = definePluginSettings({
    direct: { type: OptionType.BOOLEAN, description: "Usar WebRTC direto com convite em vez de Jitsi", default: true },
    server: {
        type: OptionType.STRING,
        description: "Origem HTTPS do Jitsi de confiança. meet.jit.si é para testes.",
        default: "https://meet.jit.si"
    }
});

function voice() { return SelectedChannelStore.getVoiceChannelId(); }
let active: string | undefined;
function leave() {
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
        await native.open(settings.store.server.trim(), channel.guild_id, id, settings.store.direct);
        changed();
    } catch (error) {
        showToast({ text: String(error), variant: "critical" });
    }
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
    start() { SelectedChannelStore.addChangeListener(changed); },
    stop() {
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
    chatBarButton: {
        icon: Icon,
        render: ({ isMainChat }) => {
            const id = useStateFromStores([SelectedChannelStore], voice);
            if (!id || !isMainChat) return null;
            return <ChatBarButton tooltip="StreamBridge • Assistir ou compartilhar tela" onClick={open}><Icon /></ChatBarButton>;
        }
    }
});
