# Vencord StreamBridge

Experimental Vencord userplugin for embedding a third-party video meeting inside Discord.

## Status
Prototype scaffold only. No working screen/audio capture integration yet. Jitsi public infrastructure is for testing, not a production backend. This project is not affiliated with Discord, Vencord or Jitsi.

## Development
1. Clone [Vencord](https://github.com/Vendicated/Vencord) and install its development dependencies.
2. Copy `src/userplugins/streamBridge/index.tsx` from this repository into the same path in your Vencord checkout.
3. Run the Vencord development build and enable **StreamBridge** in Plugins.
4. Open the StreamBridge settings and use **Open test room**. This first version opens Jitsi in your browser; embedding and channel-linked room authorization are future milestones.

## Roadmap
- [ ] Test Discord UI embedding with Jitsi External API and media permissions.
- [ ] Implement authenticated, channel-scoped room discovery. Do not treat channel IDs as authorization.
- [ ] Add user-triggered screen share, webcam and system audio controls.
- [ ] Evaluate privacy, consent, Discord terms and service limits.

License: MIT (see LICENSE).
