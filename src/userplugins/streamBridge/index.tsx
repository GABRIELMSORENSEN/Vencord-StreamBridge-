import definePlugin from "@utils/types";
import { definePluginSettings } from "@api/Settings";
import { OptionType } from "@utils/types";

const settings = definePluginSettings({
    roomName: {
        type: OptionType.STRING,
        description: "Test room name. Do not use this for private meetings.",
        default: "streambridge-test-room"
    }
});

export default definePlugin({
    name: "StreamBridge",
    description: "Experimental bridge to an external video meeting. Not yet embedded.",
    authors: [{ name: "StreamBridge Contributors", id: 0n }],
    settings,
    toolboxActions: {
        "Open test room"() {
            const room = settings.store.roomName.trim().replace(/[^a-zA-Z0-9_-]/g, "-").slice(0, 80);
            window.open("https://meet.jit.si/" + encodeURIComponent(room || "streambridge-test-room"), "_blank", "noopener,noreferrer");
        }
    }
});
