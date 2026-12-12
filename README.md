# MUHG — Quest Browser Prototype

MUHG is a small WebXR horror prototype playable in Meta Quest Browser. It builds its environments and characters procedurally and uses Three.js from jsDelivr.

The roster has ten distinct procedural monster looks plus the unlockable Angel Mug. The lobby computer includes shared-code rooms, player color selection, and a 100-item cosmetic shop. Each cosmetic costs 100 Coffee Mugs. Room connections use PeerJS for signaling and peer-to-peer data; both players need an internet connection.

## Play on Meta Quest

Open the GitHub Pages link in Quest Browser, press **Start MUHG**, then use **Enter VR**. Point a controller and squeeze the trigger to interact. Use the left stick to move; hold both triggers while flight is enabled. Press **Y** for the headlight.

The desktop controls are WASD to move, mouse to look, click to interact, **E** near entrances to change areas, **F** to toggle flight, and **Y** for the headlight.

## Prototype notes

- Progress and Coffee Mugs are saved in that browser's local storage.
- Room players exchange basic position and appearance data peer-to-peer; votes, monster transformations, weapons, and the owner panel remain local prototype features. There is no authoritative game server.
- Room codes are not authentication: anyone who knows a code may attempt to join, and the public PeerJS signaling service is an external dependency. Do not use sensitive codes.
- The keypad PIN (`7372`) is visible in the client code and is not secure. Do not treat it as account protection.
- The game loads Three.js from jsDelivr, so the browser needs an internet connection.
- This is an experimental WebXR prototype, not a tested or store-ready Quest app.
