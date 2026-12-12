# MUHG — Quest Browser Prototype

MUHG is a small, single-player WebXR horror game playable in Meta Quest Browser. It builds its environments and characters procedurally and uses Three.js from jsDelivr.

## Play on Meta Quest

Open the GitHub Pages link in Quest Browser, press **Start MUHG**, then use **Enter VR**. Point a controller and squeeze the trigger to interact. Use the left stick to move; hold both triggers while flight is enabled. Press **Y** for the headlight.

The desktop controls are WASD to move, mouse to look, click to interact, **E** near entrances to change areas, **F** to toggle flight, and **Y** for the headlight.

## Prototype notes

- Progress and Coffee Mugs are saved in that browser's local storage.
- Votes, monster transformations, weapons, and the owner panel are local prototype features; there is no multiplayer or server-side authorization.
- The keypad PIN (`7372`) is visible in the client code and is not secure. Do not treat it as account protection.
- The game loads Three.js from jsDelivr, so the browser needs an internet connection.
- This is an experimental WebXR prototype, not a tested or store-ready Quest app.
