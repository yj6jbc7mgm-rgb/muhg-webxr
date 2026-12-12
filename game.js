import * as THREE from "three";

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x101514);
scene.fog = new THREE.Fog(0x101514, 22, 75);

const camera = new THREE.PerspectiveCamera(72, innerWidth / innerHeight, 0.05, 180);
camera.position.set(0, 1.65, 0);
const rig = new THREE.Group();
rig.add(camera);
scene.add(rig);

const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.xr.enabled = true;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
document.body.appendChild(renderer.domElement);

scene.add(new THREE.HemisphereLight(0xffedc3, 0x182122, 1.25));
const keyLight = new THREE.DirectionalLight(0xffdf9a, 1.2);
keyLight.position.set(-5, 12, 4);
scene.add(keyLight);

const material = (color, roughness = .86, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const mat = {
  wall: material(0x333a36), floor: material(0x262b29), trim: material(0x987245),
  mug: material(0xe4ddca, .4), coffee: material(0x32170d, .3),
  gold: material(0xeebd54, .38, .2), ore: material(0x68888a, .45, .2),
  wood: material(0x533822), locker: material(0x4c5852),
  yellow: material(0xb4a75d), carpet: material(0x5b4d25),
  monster: material(0x211c1a), cat: material(0x777064)
};

const interactables = [];
const solids = [];
const monsters = [];
const ores = [];
const collectibles = [];
const lines = [];
const controllers = [];
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();
const heldKeys = new Set();
const rayLine = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -3)]);
const rayMaterial = new THREE.LineBasicMaterial({ color: 0xffd77e, transparent: true, opacity: .65 });
let currentZone = "lobby";
let coffeeMugs = Number(localStorage.getItem("muhg-wallet") || 0);
let carriedOreValue = 0;
let carriedOres = 0;
let backpackSize = Number(localStorage.getItem("muhg-pack") || 10);
let menuUnlocked = false;
let godMode = false;
let flightEnabled = false;
let noclipEnabled = false;
let penEnabled = false;
let headlightEnabled = false;
let playerScale = 1;
let currentWeapon = "";
let monstersCaught = 0;
let playerColor = Number(localStorage.getItem("muhg-color") || 0xe7dfca);
let playerCosmetic = localStorage.getItem("muhg-cosmetic") || "";
let computerMenuIndex = 0;
let computerItemIndex = 0;
let roomCode = "";
let computerScreen;
let roomPeer;
let roomIsHost = false;
let roomConnections = new Map();
let remotePlayers = new Map();
let localAvatar;
let lastRoomSend = 0;
let ownedCosmetics = new Set(JSON.parse(localStorage.getItem("muhg-cosmetics") || "[]"));
let computerPosition = new THREE.Vector3(-1.7, 0, -2.4);
let hiddenCollected = new Set(JSON.parse(localStorage.getItem("muhg-hidden-mugs") || "[]"));
let currentPlayableMonster = "Mug Stalker";
let audioContext;
let musicOscillator;
let xrSession = null;
let mouseDown = false;
let previousTime = performance.now();

const $ = (id) => document.getElementById(id);
const hud = $("hud");
const message = $("message");
const statusZone = $("zone");
const staticOverlay = $("static");
const clock = new THREE.Clock();

function box(parent, position, size, colorOrMaterial, name = "", solid = false) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(...size), typeof colorOrMaterial === "number" ? material(colorOrMaterial) : colorOrMaterial);
  mesh.position.set(...position);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData.solid = solid;
  parent.add(mesh);
  if (solid) solids.push(mesh);
  return mesh;
}

function textSprite(text, color = "#f4d184", width = 512, height = 128) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  context.clearRect(0, 0, width, height);
  context.fillStyle = "rgba(10,14,12,.76)";
  context.fillRect(6, 6, width - 12, height - 12);
  context.strokeStyle = color;
  context.lineWidth = 5;
  context.strokeRect(8, 8, width - 16, height - 16);
  context.fillStyle = color;
  context.font = "bold 48px system-ui";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(text, width / 2, height / 2, width - 32);
  const texture = new THREE.CanvasTexture(canvas);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false }));
  sprite.scale.set(2.4, .6, 1);
  return sprite;
}

function label(parent, text, position, scale = 1) {
  const sprite = textSprite(text);
  sprite.position.set(...position);
  sprite.scale.multiplyScalar(scale);
  parent.add(sprite);
  return sprite;
}

function addButton(parent, text, position, action, color = 0x374b44, scale = [1.35, .35, .18]) {
  const button = box(parent, position, scale, material(color, .55), text);
  button.userData.action = action;
  interactables.push(button);
  const sign = label(parent, text, [position[0], position[1], position[2] - scale[2] * .62], .42);
  sign.userData.action = action;
  interactables.push(sign);
  return button;
}

function buildRoom(parent, center, size, options = {}) {
  const [x, y, z] = center;
  const [w, h, d] = size;
  box(parent, [x, y - .25, z], [w, .5, d], options.floor ?? mat.floor, "Floor", true);
  box(parent, [x - w / 2, y + h / 2, z], [.5, h, d], options.wall ?? mat.wall, "Wall", true);
  box(parent, [x + w / 2, y + h / 2, z], [.5, h, d], options.wall ?? mat.wall, "Wall", true);
  box(parent, [x, y + h / 2, z + d / 2], [w, h, .5], options.wall ?? mat.wall, "Wall", true);
  if (options.brokenBack) {
    const gap = 4;
    const piece = (w - gap) / 2;
    box(parent, [x - (gap + piece) / 2, y + h / 2, z - d / 2], [piece, h, .5], options.wall ?? mat.wall, "Wall", true);
    box(parent, [x + (gap + piece) / 2, y + h / 2, z - d / 2], [piece, h, .5], options.wall ?? mat.wall, "Wall", true);
    box(parent, [x, y + h - .5, z - d / 2], [gap, 1, .5], options.wall ?? mat.wall, "Wall", true);
    for (let i = 0; i < 13; i++) {
      const rubble = box(parent,
        [x + THREE.MathUtils.randFloat(-2, 2), y + .1 + Math.random() * .28, z - d / 2 + THREE.MathUtils.randFloat(-.4, .5)],
        [THREE.MathUtils.randFloat(.2, .8), .18, .24], mat.trim, "Broken-wall rubble", true);
      rubble.rotation.y = Math.random() * Math.PI;
    }
    label(parent, "BROKEN CONCRETE — NO ENTRY", [x, y + 3.45, z - d / 2 + .7], .55);
  } else {
    box(parent, [x, y + h / 2, z - d / 2], [w, h, .5], options.wall ?? mat.wall, "Wall", true);
  }
}

function makeMug(parent, position, color = 0xe7dfca, monster = false, size = 1) {
  const mug = new THREE.Group();
  mug.position.set(...position);
  mug.scale.setScalar(size);
  const ceramic = material(color, .42);
  mug.userData.ceramic = ceramic;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(.42, .34, .82, 24), ceramic);
  body.position.y = .55;
  mug.add(body);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(.4, .045, 8, 24), ceramic);
  rim.position.y = .98;
  rim.rotation.x = Math.PI / 2;
  mug.add(rim);
  const coffee = new THREE.Mesh(new THREE.CircleGeometry(.35, 24), mat.coffee);
  coffee.rotation.x = -Math.PI / 2;
  coffee.position.y = .97;
  mug.add(coffee);
  const handle = new THREE.Mesh(new THREE.TorusGeometry(.27, .075, 8, 16), ceramic);
  handle.position.set(.49, .57, 0);
  handle.rotation.y = Math.PI / 2;
  mug.add(handle);

  const eyeWhite = material(monster ? 0xff5d3c : 0xffffff, .3);
  const pupilMat = material(0x12100f, .22);
  for (const x of [-.14, .14]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(monster ? .09 : .075, 12, 8), eyeWhite);
    eye.position.set(x, .68, -.37);
    mug.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(.035, 8, 6), pupilMat);
    pupil.position.set(x + .02, .68, -.43);
    mug.add(pupil);
  }
  const mouth = new THREE.Mesh(
    new THREE.TorusGeometry(.09, .025, 6, 12, Math.PI),
    material(monster ? 0x8e2019 : 0x201715)
  );
  mouth.position.set(0, .45, -.4);
  mouth.rotation.z = Math.PI;
  mug.add(mouth);
  parent.add(mug);
  return mug;
}

function makeMonsterVisual(name, color, size = 1) {
  const type = monsterOptions.find(([monsterName]) => name.includes(monsterName))?.[0] || name;
  const visual = new THREE.Group();
  visual.scale.setScalar(size);
  const dark = material(0x211c1a, .55);
  const glow = material(0x54f6dc, .25, .2);
  glow.emissive.setHex(0x1ac7ad);
  const add = (geometry, partMaterial, position, rotation = [0, 0, 0]) => {
    const part = new THREE.Mesh(geometry, partMaterial);
    part.position.set(...position);
    part.rotation.set(...rotation);
    visual.add(part);
    return part;
  };
  const addHorn = (x, y, z, tint = 0x3a2424) => {
    const horn = add(new THREE.ConeGeometry(.12, .48, 7), material(tint, .45), [x, y, z]);
    horn.rotation.z = x < 0 ? .35 : -.35;
  };

  if (type === "Screaming Cat") {
    const fur = material(color || 0x777064, .75);
    visual.userData.primaryMaterial = fur;
    const body = add(new THREE.SphereGeometry(.62, 18, 14), fur, [0, .52, 0]);
    body.scale.set(1.35, .72, 1.5);
    for (const side of [-1, 1]) {
      const ear = add(new THREE.ConeGeometry(.18, .52, 5), fur, [side * .34, 1.12, -.46]);
      ear.rotation.z = side * -.2;
      add(new THREE.SphereGeometry(.1, 10, 8), material(0xff463d, .25), [side * .2, .8, -.53]);
      add(new THREE.SphereGeometry(.035, 8, 6), dark, [side * .2, .8, -.62]);
      const whisker = add(new THREE.CylinderGeometry(.012, .012, .48, 5), material(0xe4ddca), [side * .37, .48, -.6]);
      whisker.rotation.z = side * .25;
    }
    const tailCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, .42, .65), new THREE.Vector3(.2, .75, .9),
      new THREE.Vector3(.45, .95, .7), new THREE.Vector3(.58, .77, .52)
    ]);
    add(new THREE.TubeGeometry(tailCurve, 18, .055, 7, false), fur, [0, 0, 0]);
    const mouth = add(new THREE.SphereGeometry(.12, 12, 8), dark, [0, .48, -.61]);
    mouth.scale.set(.65, 1.4, .35);
  } else {
    const mug = makeMug(visual, [0, 0, 0], color, true, 1);
    visual.userData.primaryMaterial = mug.userData.ceramic;

    if (type === "Rust Mug") {
      const rust = material(0x6a2b18, .9);
      for (const [x, y, z, size] of [[-.28, .82, -.25, .11], [.22, .58, -.35, .08], [.1, .34, .3, .12], [-.3, .48, .18, .07]]) {
        const stain = add(new THREE.SphereGeometry(size, 8, 6), rust, [x, y, z]);
        stain.scale.set(1.4, .65, .35);
      }
      addHorn(-.2, 1.1, 0, 0x68402d);
      addHorn(.2, 1.1, 0, 0x68402d);
    } else if (type === "Neon Mug") {
      const ring = add(new THREE.TorusGeometry(.51, .035, 8, 24), glow, [0, .55, 0]);
      ring.rotation.x = Math.PI / 2;
      add(new THREE.SphereGeometry(.08, 10, 8), glow, [0, 1.12, 0]);
      add(new THREE.CylinderGeometry(.025, .025, .22, 6), glow, [0, 1.02, 0]);
    } else if (type === "Mold Mug") {
      const mold = material(0x57752f, .85);
      for (const [x, y, z] of [[-.3, .82, -.22], [.26, .72, -.3], [.2, .38, .28], [-.24, .5, .28], [0, .9, .12]]) {
        const spot = add(new THREE.SphereGeometry(.12, 8, 6), mold, [x, y, z]);
        spot.scale.set(1.2, .7, .35);
      }
      add(new THREE.SphereGeometry(.19, 10, 8), material(0x8eaa43), [0, 1.05, 0]);
      add(new THREE.CylinderGeometry(.035, .06, .25, 7), mold, [0, .92, 0]);
    } else if (type === "Espresso Demon") {
      addHorn(-.26, 1.13, -.1, 0x4d1118);
      addHorn(.26, 1.13, -.1, 0x4d1118);
      const wingMaterial = material(0x561b25, .65);
      for (const side of [-1, 1]) {
        const wing = add(new THREE.ConeGeometry(.33, .85, 4), wingMaterial, [side * .72, .6, .05]);
        wing.rotation.z = side * Math.PI / 2.8;
      }
      add(new THREE.TorusGeometry(.5, .025, 6, 18), material(0xff5541, .35), [0, .52, .04], [Math.PI / 2, 0, 0]);
    } else if (type === "Jelly Cup") {
      const jelly = new THREE.MeshPhysicalMaterial({ color: color || 0xc653cf, roughness: .18, transmission: .35, transparent: true, opacity: .76 });
      add(new THREE.CylinderGeometry(.42, .37, .88, 20, 1, true), jelly, [0, .56, 0]);
      const wobble = add(new THREE.SphereGeometry(.33, 14, 10), material(0xe98af2, .25), [0, 1.02, 0]);
      wobble.scale.y = .42;
      for (const x of [-.24, 0, .24]) add(new THREE.SphereGeometry(.075, 8, 6), material(0xf7cbff, .2), [x, .88, -.2]);
    } else if (type === "Starry Thermos") {
      const steel = material(0x9caab3, .25, .7);
      add(new THREE.CylinderGeometry(.32, .36, 1.15, 20), steel, [0, .6, 0]);
      add(new THREE.CylinderGeometry(.29, .3, .18, 16), material(0x343d43, .28, .55), [0, 1.27, 0]);
      for (const [x, y, z] of [[-.25, .88, -.31], [.22, .55, -.34], [.08, 1.03, .31], [-.2, .35, .25]]) {
        const star = add(new THREE.OctahedronGeometry(.095, 0), material(0xffdf75, .25, .2), [x, y, z]);
        star.rotation.set(.3, .3, .3);
      }
    } else if (type === "Void Mug") {
      const voidShell = new THREE.Mesh(new THREE.SphereGeometry(.49, 18, 14), new THREE.MeshBasicMaterial({ color: 0x08070d }));
      voidShell.position.set(0, .55, .02);
      voidShell.scale.set(1, .9, .72);
      visual.add(voidShell);
      add(new THREE.TorusGeometry(.63, .035, 8, 24), material(0x6849a7, .2, .25), [0, .58, 0], [Math.PI / 2.5, 0, 0]);
      add(new THREE.SphereGeometry(.15, 12, 8), glow, [0, .68, -.41]);
    } else if (type === "Cappuccino King") {
      const crown = material(0xffcf4d, .3, .3);
      add(new THREE.CylinderGeometry(.26, .36, .2, 8), crown, [0, 1.1, 0]);
      for (let i = 0; i < 5; i++) {
        const spike = add(new THREE.ConeGeometry(.07, .28, 5), crown, [((i - 2) * .14), 1.32, 0]);
        spike.rotation.z = (i - 2) * -.16;
      }
      const cape = add(new THREE.ConeGeometry(.52, .86, 8), material(0x7d2633, .6), [0, .45, .45]);
      cape.rotation.x = Math.PI;
    } else if (type === "Angel Mug") {
      const feather = material(0xfff1c8, .38);
      for (const side of [-1, 1]) {
        for (let i = 0; i < 4; i++) {
          const wing = add(new THREE.ConeGeometry(.11, .65 - i * .06, 5), feather, [side * (.5 + i * .12), .56 - i * .04, .18]);
          wing.rotation.z = side * (-Math.PI / 2.2);
        }
      }
      const halo = add(new THREE.TorusGeometry(.28, .04, 8, 24), material(0xffd75a, .3, .2), [0, 1.34, 0]);
      halo.rotation.x = Math.PI / 2;
    }
  }
  visual.userData.monsterName = type;
  visual.userData.primaryMaterial ??= material(color, .4);
  return visual;
}

function createMugButton(parent, text, position, action) {
  const group = new THREE.Group();
  group.position.set(...position);
  parent.add(group);
  const plate = box(group, [0, 0, 0], [1.65, .42, .16], material(0x473b2b, .6), text);
  plate.userData.action = action;
  interactables.push(plate);
  const sign = label(group, text, [0, 0, -.11], .45);
  sign.userData.action = action;
  interactables.push(sign);
}

const cosmeticColors = [
  ["Cherry", 0xc94450], ["Ocean", 0x397bb5], ["Lime", 0x76a843], ["Grape", 0x8651ac],
  ["Sunshine", 0xf0c243], ["Bubblegum", 0xe875ac], ["Mint", 0x51b99c], ["Midnight", 0x33394c],
  ["Pumpkin", 0xd87931], ["Cloud", 0xe9e5d7]
];
const cosmeticStyles = {
  hats: ["Cone Hat", "Top Hat", "Wizard Hat", "Beanie", "Crown", "Propeller Cap", "Cowboy Hat", "Halo", "Flower Hat", "Tiny Bucket"],
  suits: ["Space Suit", "Raincoat", "Tuxedo", "Puffer Suit", "Striped Suit", "Overalls", "Knight Armor", "Cloud Robe", "Shark Suit", "Plaid Jacket"],
  gloves: ["Boxing Gloves", "Oven Mitts", "Claw Gloves", "Puffy Gloves", "Rubber Gloves", "Star Gloves", "Fuzzy Mitts", "Robot Hands", "Garden Gloves", "Mittens"]
};
const cosmeticCatalog = [
  ...cosmeticStyles.hats.flatMap((style) => cosmeticColors.slice(0, 4).map(([color, hex]) => ({ name: color + " " + style, kind: "hat", style, color: hex, price: 100 }))),
  ...cosmeticStyles.suits.flatMap((style) => cosmeticColors.slice(3, 6).map(([color, hex]) => ({ name: color + " " + style, kind: "suit", style, color: hex, price: 100 }))),
  ...cosmeticStyles.gloves.flatMap((style) => cosmeticColors.slice(6, 9).map(([color, hex]) => ({ name: color + " " + style, kind: "gloves", style, color: hex, price: 100 })))
];

function buildLobbyComputer(parent, position) {
  const computer = new THREE.Group();
  computer.position.set(...position);
  parent.add(computer);
  computerPosition.set(...position);
  box(computer, [0, .8, 0], [3.7, .22, 1.8], mat.wood, "Lobby computer desk", true);
  box(computer, [0, 1.85, -.55], [2.8, 1.25, .16], material(0x202c2b), "Lobby computer monitor", true);
  computerScreen = label(computer, "ROOM CODE: (EMPTY)", [0, 1.86, -.66], .55);
  const keyRows = ["QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM", "1234567890"];
  keyRows.forEach((row, rowIndex) => {
    const spacing = .32;
    const startX = -(row.length - 1) * spacing / 2;
    [...row].forEach((letter, column) => {
      const key = box(computer, [startX + column * spacing, 1.06, .12 + rowIndex * .2], [.27, .13, .16], material(0x7d7158), "Keyboard " + letter);
      key.userData.action = () => typeRoomCode(letter);
      interactables.push(key);
    });
  });
  const utilityKeys = [
    ["UP", [-.68, 1.01, 1.02], () => changeComputerMenu(-1)],
    ["DOWN", [-.2, 1.01, 1.02], () => changeComputerMenu(1)],
    ["ENTER", [.38, 1.01, 1.02], computerSelect],
    ["DEL", [.92, 1.01, 1.02], () => { roomCode = roomCode.slice(0, -1); updateComputerScreen(); }],
    ["NEXT", [1.48, 1.01, 1.02], computerNextItem]
  ];
  utilityKeys.forEach(([text, keyPosition, action]) => {
    const key = box(computer, keyPosition, [.46, .14, .2], material(0x9b8150), "Keyboard " + text);
    key.userData.action = action;
    interactables.push(key);
    label(computer, text, [keyPosition[0], keyPosition[1] + .02, keyPosition[2] - .12], .14);
  });
  label(computer, "MUHG COMPUTER — ARROWS CHANGE MENUS", [0, 2.67, -.55], .34);
  updateComputerScreen();
}

function updateComputerScreen() {
  if (!computerScreen) return;
  const page = ["ROOM CODE", "COLOR", "COSMETIC SHOP"][computerMenuIndex];
  const detail = computerMenuIndex === 0
    ? roomCode || "(type a code)"
    : computerMenuIndex === 1
      ? "COLOR " + (colorNames[colorIndex] || "Cream")
      : (cosmeticCatalog[computerItemIndex]?.name || "Cosmetic") + " · 100 MUGS";
  computerScreen.material.map.dispose();
  computerScreen.material.map = textTexture(page + ": " + detail, "#f4d184");
  computerScreen.material.needsUpdate = true;
}

const colorNames = ["Cream", "Cherry", "Ocean", "Lime", "Grape", "Sunshine", "Bubblegum", "Mint", "Midnight", "Pumpkin"];
const playerColors = [0xe7dfca, 0xc94450, 0x397bb5, 0x76a843, 0x8651ac, 0xf0c243, 0xe875ac, 0x51b99c, 0x33394c, 0xd87931];
let colorIndex = Math.max(0, playerColors.indexOf(playerColor));

function changeComputerMenu(direction) {
  computerMenuIndex = (computerMenuIndex + direction + 3) % 3;
  updateComputerScreen();
}

function typeRoomCode(character) {
  if (computerMenuIndex !== 0 || roomCode.length >= 24) return;
  roomCode += character.toLowerCase();
  updateComputerScreen();
}

function computerNextItem() {
  if (computerMenuIndex === 1) {
    colorIndex = (colorIndex + 1) % playerColors.length;
    playerColor = playerColors[colorIndex];
    localStorage.setItem("muhg-color", String(playerColor));
    refreshLocalAvatar();
  } else if (computerMenuIndex === 2) {
    computerItemIndex = (computerItemIndex + 1) % cosmeticCatalog.length;
  }
  updateComputerScreen();
}

function computerSelect() {
  if (computerMenuIndex === 0) {
    joinPrivateRoom(roomCode);
  } else if (computerMenuIndex === 1) {
    playerColor = playerColors[colorIndex];
    localStorage.setItem("muhg-color", String(playerColor));
    refreshLocalAvatar();
    showMessage("Character color: " + colorNames[colorIndex] + ".");
  } else {
    const cosmetic = cosmeticCatalog[computerItemIndex];
    if (!ownedCosmetics.has(cosmetic.name)) {
      if (!spendMugs(cosmetic.price)) return showMessage("You need 100 Coffee Mugs for this cosmetic.");
      ownedCosmetics.add(cosmetic.name);
      localStorage.setItem("muhg-cosmetics", JSON.stringify([...ownedCosmetics]));
    }
    playerCosmetic = cosmetic.name;
    localStorage.setItem("muhg-cosmetic", playerCosmetic);
    refreshLocalAvatar();
    showMessage("Equipped " + cosmetic.name + ".");
  }
  updateComputerScreen();
}

async function joinPrivateRoom(value) {
  const code = value.trim().toLowerCase();
  if (!code) return showMessage("Type a room code on the computer first.");
  if (!window.Peer) return showMessage("Online rooms could not load. Check your internet connection.");
  if (!window.crypto?.subtle) return showMessage("Secure room codes require an HTTPS browser.");
  if (roomPeer) roomPeer.destroy();
  roomConnections.clear();
  for (const avatar of remotePlayers.values()) avatar.removeFromParent();
  remotePlayers.clear();
  roomCode = code;
  updateComputerScreen();
  showMessage("Connecting to private room...");

  try {
    const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code));
    const roomId = "muhg-" + [...new Uint8Array(bytes)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
    const candidate = new window.Peer(roomId);
    let opened = false;
    let fallbackStarted = false;
    candidate.on("open", () => {
      opened = true;
      roomPeer = candidate;
      roomIsHost = true;
      candidate.on("connection", setupRoomConnection);
      showMessage("Room ready. Share the same code with a friend.");
    });
    candidate.on("error", (error) => {
      if (opened) {
        showMessage("Room connection error: " + error.type);
        return;
      }
      if (error.type === "unavailable-id" && !fallbackStarted) {
        fallbackStarted = true;
        candidate.destroy();
        connectToPrivateRoom(roomId);
      } else {
        showMessage("Could not create or join room: " + error.type);
      }
    });
  } catch (error) {
    showMessage("Could not prepare the room: " + error.message);
  }
}

function connectToPrivateRoom(roomId) {
  const peer = new window.Peer();
  roomPeer = peer;
  roomIsHost = false;
  peer.on("open", () => {
    const connection = peer.connect(roomId, { reliable: true });
    setupRoomConnection(connection);
  });
  peer.on("error", (error) => showMessage("Room connection error: " + error.type));
}

function setupRoomConnection(connection) {
  connection.on("open", () => {
    roomConnections.set(connection.peer, connection);
    showMessage("Connected to private room.");
    if (roomIsHost) {
      connection.send(localRoomState());
      for (const avatar of remotePlayers.values())
        if (avatar.userData.roomState) connection.send(avatar.userData.roomState);
    }
    sendRoomState();
  });
  connection.on("data", (data) => {
    if (!data || data.type !== "state" || !Array.isArray(data.position)) return;
    const state = { ...data, peerId: roomIsHost ? connection.peer : data.peerId || connection.peer };
    updateRemotePlayer(state);
    if (roomIsHost) {
      for (const [peerId, other] of roomConnections)
        if (peerId !== connection.peer && other.open) other.send(state);
    }
  });
  connection.on("close", () => {
    roomConnections.delete(connection.peer);
    const avatar = remotePlayers.get(connection.peer);
    avatar?.removeFromParent();
    remotePlayers.delete(connection.peer);
  });
}

function localRoomState() {
  return {
    type: "state",
    peerId: roomPeer?.id || "player",
    position: [rig.position.x, rig.position.y, rig.position.z],
    yaw: rig.rotation.y,
    zone: currentZone,
    color: playerColor,
    cosmetic: playerCosmetic,
    monster: rig.userData.monster || "Mug Stalker"
  };
}

function sendRoomState() {
  if (!roomPeer || roomConnections.size === 0) return;
  if (performance.now() - lastRoomSend < 100) return;
  lastRoomSend = performance.now();
  const state = localRoomState();
  for (const connection of roomConnections.values())
    if (connection.open) connection.send(state);
}

function updateRemotePlayer(state) {
  if (!state.peerId || state.peerId === roomPeer?.id) return;
  if (!Array.isArray(state.position) || state.position.length !== 3 ||
      !state.position.every(Number.isFinite) || !Number.isFinite(state.yaw)) return;
  const monsterName = typeof state.monster === "string" ? state.monster : "Mug Stalker";
  let avatar = remotePlayers.get(state.peerId);
  if (!avatar || avatar.userData.monsterName !== monsterName) {
    avatar?.removeFromParent();
    avatar = makeMonsterVisual(monsterName, Number(state.color) || 0xe7dfca, .85);
    avatar.userData.kind = "remote-player";
    remotePlayers.set(state.peerId, avatar);
    scene.add(avatar);
  }
  avatar.position.fromArray(state.position);
  avatar.rotation.y = state.yaw;
  avatar.visible = !state.zone || state.zone === currentZone;
  const color = Number(state.color);
  if (Number.isFinite(color) && avatar.userData.primaryMaterial?.color.getHex() !== color)
    avatar.userData.primaryMaterial?.color.setHex(color);
  if (avatar.userData.remoteCosmetic !== state.cosmetic) {
    const old = avatar.getObjectByName("Remote cosmetic");
    if (old) avatar.remove(old);
    const cosmetic = cosmeticCatalog.find((item) => item.name === state.cosmetic);
    if (cosmetic) addRemoteCosmetic(avatar, cosmetic);
    avatar.userData.remoteCosmetic = state.cosmetic;
  }
  avatar.userData.roomState = state;
}

function addRemoteCosmetic(avatar, cosmetic) {
  const group = new THREE.Group();
  group.name = "Remote cosmetic";
  const styleIndex = cosmeticStyles[{ hat: "hats", suit: "suits", gloves: "gloves" }[cosmetic.kind]].indexOf(cosmetic.style);
  const accent = material(cosmetic.color, .55);
  if (cosmetic.kind === "hat") {
    const shape = styleIndex % 3;
    const hat = new THREE.Mesh(
      shape === 0 ? new THREE.ConeGeometry(.31, .48, 8)
        : shape === 1 ? new THREE.CylinderGeometry(.2, .24, .38, 12)
          : new THREE.TorusGeometry(.24, .09, 8, 16),
      accent
    );
    hat.position.y = 1.16;
    group.add(hat);
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(.34, .34, .07, 16), accent);
    brim.position.y = 1.02;
    group.add(brim);
  } else if (cosmetic.kind === "suit") {
    const suit = new THREE.Mesh(new THREE.CylinderGeometry(.44, .39, .58, 16), accent);
    suit.position.y = .55;
    group.add(suit);
  } else {
    for (const side of [-1, 1]) {
      const glove = new THREE.Mesh(new THREE.SphereGeometry(.15, 10, 8), accent);
      glove.position.set(side * .52, .55, 0);
      group.add(glove);
    }
  }
  avatar.add(group);
}

function buildLobby() {
  const lobby = new THREE.Group();
  lobby.name = "Lobby";
  scene.add(lobby);
  buildRoom(lobby, [0, 0, 0], [14, 5, 14], { wall: material(0x33403b), floor: material(0x393e37) });
  label(lobby, "MUHG", [0, 3.7, 6.7], 1.15);
  label(lobby, "BREAK ROOM  //  SAFE ZONE", [0, 2.8, -6.7], .5);

  const portal = box(lobby, [-3.5, 1.45, 5.2], [2.4, 2.7, .2], material(0x657d63, .3), "facility portal");
  portal.userData.action = () => enterZone("facility");
  interactables.push(portal);
  label(lobby, "FACILITY", [-3.5, 1.6, 5.03], .55);
  createMugButton(lobby, "ENTER FACILITY", [-3.5, .25, 4.95], () => enterZone("facility"));
  buildLobbyComputer(lobby, [-1.7, 0, -2.4]);

  const modes = box(lobby, [0, 1.25, 5.8], [2, 1.8, .25], material(0x293d39), "Game modes");
  label(lobby, "GAME MODES", [0, 2.3, 5.6], .45);
  createMugButton(lobby, "VOTE: NEXT MODE", [0, .8, 5.5], nextMode);
  createMugButton(lobby, "VOTE: NEXT MAP", [0, .25, 5.5], nextMap);

  buildKeypad(lobby, [3.55, 1.85, 5.5]);
  createMachine(lobby, [5.2, 0, -2.7], "LOBBY EXCHANGE");
  buildMirror(lobby, [5.3, 1.75, 4.8]);
  return lobby;
}

function buildMirror(parent, position) {
  const mirror = new THREE.Mesh(
    new THREE.PlaneGeometry(1.8, 2.3),
    new THREE.MeshBasicMaterial({ color: 0x72817e, side: THREE.DoubleSide, transparent: true, opacity: .65 })
  );
  mirror.position.set(...position);
  mirror.rotation.y = -Math.PI / 2;
  parent.add(mirror);
  label(parent, "MUG MIRROR", [position[0] - .08, position[1] + 1.35, position[2]], .38);
}

function buildKeypad(parent, position) {
  const pad = new THREE.Group();
  pad.position.set(...position);
  pad.rotation.y = -Math.PI / 2;
  parent.add(pad);
  box(pad, [0, 0, 0], [1.65, 2.2, .15], material(0x1b2624), "Secret keypad");
  const display = label(pad, "ENTER CODE", [0, .8, -.1], .45);
  let code = "";
  const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "CLR", "0", "OK"];
  keys.forEach((key, index) => {
    const row = Math.floor(index / 3);
    const col = index % 3;
    const x = (col - 1) * .48;
    const y = .36 - row * .43;
    const button = box(pad, [x, y, -.12], [.4, .32, .12], material(0x52605a, .55), "Key " + key);
    const text = label(pad, key, [x, y, -.2], .32);
    const action = () => {
      if (key === "CLR") code = "";
      else if (key === "OK") {
        if (code === "7372") {
          menuUnlocked = true;
          display.material.map.dispose();
          display.material.map = textTexture("ACCESS GRANTED", "#a9f6b6");
          showMessage("Owner panel unlocked. This local PIN is not account security.");
          buildModMenu();
        } else {
          code = "";
          display.material.map.dispose();
          display.material.map = textTexture("TRY AGAIN", "#ff8f78");
        }
      } else if (code.length < 4) code += key;

      if (key !== "OK" && code !== "7372") {
        display.material.map.dispose();
        display.material.map = textTexture(code.length ? "*".repeat(code.length) : "ENTER CODE", "#f4d184");
      }
      display.material.map.needsUpdate = true;
    };
    button.userData.action = action;
    text.userData.action = action;
    interactables.push(button, text);
  });
  display.material.map.dispose();
  display.material.map = textTexture("ENTER CODE", "#f4d184");
}

function textTexture(value, color) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#101512";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.font = "bold 46px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(value, canvas.width / 2, canvas.height / 2);
  return new THREE.CanvasTexture(canvas);
}

function buildModMenu() {
  if (scene.getObjectByName("Owner Mod Panel")) return;
  const menu = new THREE.Group();
  menu.name = "Owner Mod Panel";
  menu.position.set(2.8, 1.7, 5.7);
  menu.rotation.y = -Math.PI / 2;
  scene.add(menu);
  box(menu, [0, 0, 0], [2.8, 4.2, .2], material(0x131b1a), "Mod menu panel");
  label(menu, "MUHG OWNER TOYS", [0, 1.72, -.14], .6);
  const options = [
    ["FLIGHT ON/OFF", () => { flightEnabled = !flightEnabled; showMessage("Flight " + (flightEnabled ? "enabled — hold both triggers." : "off.")); }],
    ["NOCLIP ON/OFF", () => { noclipEnabled = !noclipEnabled; flightEnabled ||= noclipEnabled; showMessage("Noclip " + (noclipEnabled ? "on" : "off")); }],
    ["DRAWING PEN", () => { penEnabled = !penEnabled; showMessage("Drawing pen " + (penEnabled ? "on — hold right trigger." : "off")); }],
    ["SIZE +", () => { playerScale = Math.min(2, playerScale + .25); rig.scale.setScalar(playerScale); }],
    ["SIZE -", () => { playerScale = Math.max(.5, playerScale - .25); rig.scale.setScalar(playerScale); }],
    ["INVINCIBLE", () => { godMode = !godMode; showMessage("Invincible " + (godMode ? "on" : "off")); }],
    ["NEXT MONSTER", nextMonster],
    ["BECOME MONSTER", becomeMonster],
    ["SPAWN MONSTER", spawnMonster],
    ["VOTE MAP", nextMap],
    ["VOTE MODE", nextMode],
    ["ARCADE WEAPONS", () => { currentWeapon = "rpg"; showMessage("Arcade RPG ready — press right trigger." ); }],
    ["BACK TO LOBBY", () => enterZone("lobby")]
  ];
  options.forEach(([text, action], index) => {
    const row = index % 7;
    const column = Math.floor(index / 7);
    createMugButton(menu, text, [(column - .5) * 1.15, .95 - row * .43, -.15], action);
  });
}

const monsterOptions = [
  ["Mug Stalker", 0, 0x33231d],
  ["Screaming Cat", 150, 0x817264],
  ["Rust Mug", 300, 0xa24e2d],
  ["Neon Mug", 500, 0x22cb8a],
  ["Mold Mug", 700, 0x638d3f],
  ["Espresso Demon", 950, 0x701f2a],
  ["Jelly Cup", 1250, 0xa74ac7],
  ["Starry Thermos", 1600, 0x334fa3],
  ["Void Mug", 2200, 0x171323],
  ["Cappuccino King", 3000, 0xe9ad3e],
  ["Angel Mug", 0, 0xffefb4]
];
let monsterIndex = 0;
let ownedMonsters = new Set(JSON.parse(localStorage.getItem("muhg-monsters") || '["Mug Stalker"]'));
let currentMap = "Facility";
const modeOptions = ["Sandbox", "Infection", "Two Monsters", "Shapeshifter"];
let modeIndex = 0;
let projectiles = [];
let currentStroke;
let catchUntil = 0;
let flashlight;

function enterZone(zone) {
  currentZone = zone;
  const destination = zone === "lobby"
    ? new THREE.Vector3(0, 0, 0)
    : zone === "facility"
      ? new THREE.Vector3(32, 0, 0)
      : new THREE.Vector3(32, 0, -21);
  rig.position.copy(destination);
  if (zone === "lobby") rig.position.z = 0;
  else rig.position.z += zone === "facility" ? -12 : 1;
  scene.fog.color.set(zone === "liminal" ? 0x72653a : zone === "facility" ? 0x171d1c : 0x101514);
  scene.fog.near = zone === "liminal" ? 5 : 20;
  scene.fog.far = zone === "liminal" ? 34 : 75;
  statusZone.textContent = zone.toUpperCase();
  setMusicZone(zone);
  showMessage(zone === "lobby" ? "Safe room. The keypad is on the wall." :
    zone === "facility" ? "Find ore, sell it at the exchange, and watch for movement." :
    "The hallway loops. The EXIT signs are lying.");
}

function showMessage(text) {
  message.textContent = text;
  clearTimeout(showMessage.timer);
  showMessage.timer = setTimeout(() => { message.textContent = ""; }, 4200);
}

function updateHud() {
  $("wallet").textContent = "☕ " + coffeeMugs;
  $("inventory").textContent = "ORE " + carriedOres + "/" + backpackSize;
  if (currentZone === "facility" || currentZone === "liminal")
    $("inventory").textContent += " · HIDDEN " + hiddenCollected.size + "/10";
}

function buildMessageBoard() {
  const board = new THREE.Group();
  board.position.set(-5.4, 2.2, 5.2);
  scene.add(board);
  box(board, [0, 0, 0], [2.4, 1.4, .18], material(0x29302a));
  label(board, "MUHG NOTICE BOARD", [0, .45, -.12], .42);
  label(board, "MINE ORE · SELL IT · BUY COSMETICS", [0, .05, -.13], .27);
  label(board, "10 LITTLE MUGS HIDE IN THE FACILITY", [0, -.32, -.13], .25);
}

function mineOre(ore) {
  if (carriedOres >= backpackSize) {
    showMessage("Backpack full. Sell your ore at a Mug Exchange.");
    return;
  }
  ore.userData.hits++;
  ore.scale.multiplyScalar(.86);
  if (ore.userData.hits >= ore.userData.maxHits) {
    carriedOres++;
    carriedOreValue += ore.userData.value;
    removeInteractive(ore);
    ore.removeFromParent();
    showMessage("Found " + ore.userData.label + " (size value " + ore.userData.value + ").");
  } else {
    showMessage("Crack! Hit " + ore.userData.label + " " + (ore.userData.maxHits - ore.userData.hits) + " more time(s).");
  }
  updateHud();
}

function sellOre() {
  if (!carriedOreValue) {
    showMessage("You have no ore to sell.");
    return;
  }
  coffeeMugs += carriedOreValue;
  localStorage.setItem("muhg-wallet", String(coffeeMugs));
  showMessage("Sold " + carriedOres + " ore for " + carriedOreValue + " Coffee Mugs.");
  carriedOres = 0;
  carriedOreValue = 0;
  updateHud();
}

function buyBackpack(mega) {
  const price = mega ? 1200 : 350;
  const capacity = mega ? 50 : 25;
  if (backpackSize >= capacity) return showMessage("You already have that backpack.");
  if (!spendMugs(price)) return showMessage("Not enough Coffee Mugs.");
  backpackSize = capacity;
  localStorage.setItem("muhg-pack", String(backpackSize));
  updateHud();
  showMessage("Backpack upgraded to " + capacity + " ore.");
}

function buyWeapon(kind) {
  const prices = { pistol: 250, rpg: 900, confetti: 500 };
  if (!spendMugs(prices[kind])) return showMessage("Not enough Coffee Mugs.");
  currentWeapon = kind;
  showMessage(kind.toUpperCase() + " equipped. Point and squeeze the trigger.");
}

function spendMugs(amount) {
  if (coffeeMugs < amount) return false;
  coffeeMugs -= amount;
  localStorage.setItem("muhg-wallet", String(coffeeMugs));
  updateHud();
  return true;
}

function nextMap() {
  const maps = ["Facility", "Boiler Wing", "Drainage Tunnels"];
  currentMap = maps[(maps.indexOf(currentMap) + 1) % maps.length];
  showMessage("Your map vote: " + currentMap + " (local prototype vote)");
}

function nextMode() {
  modeIndex = (modeIndex + 1) % modeOptions.length;
  showMessage("Your game-mode vote: " + modeOptions[modeIndex] + " (local prototype vote)");
}

function nextMonster() {
  const available = monsterOptions.slice(0, hiddenCollected.size >= 10 ? monsterOptions.length : monsterOptions.length - 1);
  monsterIndex = (monsterIndex + 1) % available.length;
  currentPlayableMonster = available[monsterIndex][0];
  showMessage(currentPlayableMonster + " — " + (ownedMonsters.has(currentPlayableMonster)
    ? "unlocked" : "costs " + available[monsterIndex][1] + " Coffee Mugs"));
}

function becomeMonster() {
  const choice = monsterOptions.find((entry) => entry[0] === currentPlayableMonster) || monsterOptions[0];
  if (choice[0] === "Angel Mug" && hiddenCollected.size < 10)
    return showMessage("Find all 10 hidden mugs to unlock the Angel Mug.");
  if (!ownedMonsters.has(choice[0])) {
    if (!spendMugs(choice[1])) return showMessage("Not enough Coffee Mugs for " + choice[0] + ".");
    ownedMonsters.add(choice[0]);
    localStorage.setItem("muhg-monsters", JSON.stringify([...ownedMonsters]));
  }
  rig.userData.monster = choice[0];
  refreshLocalAvatar();
  if (choice[0] === "Angel Mug") {
    flightEnabled = true;
    addAngelWings();
  }
  showMessage("You became " + choice[0] + ". Get close to a player to tag them.");
}

function refreshLocalAvatar() {
  localAvatar?.removeFromParent();
  const viewWings = camera.getObjectByName("Angel Wings");
  if (rig.userData.monster !== "Angel Mug" && viewWings) camera.remove(viewWings);
  localAvatar = makeMonsterVisual(rig.userData.monster || "Mug Stalker", playerColor, .85);
  localAvatar.userData.kind = "local-player";
  const cosmetic = cosmeticCatalog.find((item) => item.name === playerCosmetic);
  if (cosmetic) addRemoteCosmetic(localAvatar, cosmetic);
  scene.add(localAvatar);
}

function addAngelWings() {
  const old = rig.getObjectByName("Angel Wings");
  if (old) rig.remove(old);
  const wings = new THREE.Group();
  wings.name = "Angel Wings";
  camera.add(wings);
  for (const side of [-1, 1]) {
    for (let i = 0; i < 5; i++) {
      const feather = new THREE.Mesh(
        new THREE.ConeGeometry(.12, .72 - i * .06, 5),
        material(i === 0 ? 0xffd76b : 0xfff0c4, .38, .08)
      );
      feather.position.set(side * (.35 + i * .13), -.35 + i * .1, -.75);
      feather.rotation.z = side * (-.55 - i * .08);
      wings.add(feather);
    }
  }
}

function spawnMonster() {
  const choice = monsterOptions.find((entry) => entry[0] === currentPlayableMonster) || monsterOptions[0];
  const point = playerWorldPosition().add(cameraWorldForward().multiplyScalar(5));
  addFacilityMonster(scene, [point.x, 0, point.z], choice[0] + " (spawned)", choice[0] === "Screaming Cat");
  showMessage("Spawned " + choice[0] + ".");
}

function addHiddenMug(id, position) {
  if (hiddenCollected.has(id)) return;
  const mug = makeMug(scene, position, 0xf3c65d, false, .42);
  mug.name = "Hidden golden mug";
  mug.userData.kind = "collectible";
  mug.userData.id = id;
  mug.userData.floatSeed = Math.random() * Math.PI * 2;
  interactables.push(mug);
  collectibles.push(mug);
}

function collectMug(mug) {
  if (hiddenCollected.has(mug.userData.id)) return;
  hiddenCollected.add(mug.userData.id);
  localStorage.setItem("muhg-hidden-mugs", JSON.stringify([...hiddenCollected]));
  coffeeMugs += 100;
  localStorage.setItem("muhg-wallet", String(coffeeMugs));
  mug.removeFromParent();
  removeInteractive(mug);
  if (hiddenCollected.size >= 10) {
    ownedMonsters.add("Angel Mug");
    currentPlayableMonster = "Angel Mug";
    localStorage.setItem("muhg-monsters", JSON.stringify([...ownedMonsters]));
    showMessage("All 10 found! Secret Angel Mug unlocked — check the mod menu.");
  } else {
    showMessage("Hidden mug " + hiddenCollected.size + "/10. +100 Coffee Mugs.");
  }
  updateHud();
}

function removeInteractive(object) {
  const index = interactables.indexOf(object);
  if (index >= 0) interactables.splice(index, 1);
}

function activate(object) {
  if (!object) return;
  if (object.userData.action) {
    object.userData.action();
  } else if (object.userData.kind === "ore") {
    mineOre(object);
  } else if (object.userData.kind === "collectible") {
    collectMug(object);
  } else if (object.userData.kind === "monster") {
    showMessage(object.userData.monsterName + " is hunting.");
  }
}

function playerWorldPosition() {
  const position = new THREE.Vector3();
  camera.getWorldPosition(position);
  return position;
}

function cameraWorldForward() {
  const direction = new THREE.Vector3();
  camera.getWorldDirection(direction);
  return direction.normalize();
}

function moveRig(delta) {
  if (!delta.lengthSq()) return;
  const radius = .28 * playerScale;
  const canOccupy = (position) => {
    if (noclipEnabled) return true;
    const bottom = position.y;
    const top = position.y + camera.position.y * playerScale;
    for (const solid of solids) {
      solid.updateWorldMatrix(true, false);
      const bounds = new THREE.Box3().setFromObject(solid);
      if (bottom >= bounds.max.y || top <= bounds.min.y) continue;
      const closestX = THREE.MathUtils.clamp(position.x, bounds.min.x, bounds.max.x);
      const closestZ = THREE.MathUtils.clamp(position.z, bounds.min.z, bounds.max.z);
      if ((position.x - closestX) ** 2 + (position.z - closestZ) ** 2 < radius ** 2)
        return false;
    }
    return true;
  };
  for (const axis of ["x", "z", "y"]) {
    const step = new THREE.Vector3();
    step[axis] = delta[axis];
    const candidate = rig.position.clone().add(step);
    if (canOccupy(candidate)) rig.position.copy(candidate);
  }
}

function interactFromController(controller) {
  raycaster.setFromXRController(controller);
  const hits = raycaster.intersectObjects(interactables, true);
  if (!hits.length) return;
  let object = hits[0].object;
  while (object && !object.userData.action && !object.userData.kind)
    object = object.parent;
  if (object) activate(object);
}

function interactFromMouse(event) {
  mouse.x = event.clientX / innerWidth * 2 - 1;
  mouse.y = -(event.clientY / innerHeight) * 2 + 1;
  raycaster.setFromCamera(mouse, camera);
  const hits = raycaster.intersectObjects(interactables, true);
  if (!hits.length) return;
  let object = hits[0].object;
  while (object && !object.userData.action && !object.userData.kind)
    object = object.parent;
  if (object) activate(object);
}

function setupControllers() {
  for (let i = 0; i < 2; i++) {
    const controller = renderer.xr.getController(i);
    controller.userData.index = i;
    controller.addEventListener("selectstart", () => interactFromController(controller));
    const ray = new THREE.Line(rayLine.clone(), rayMaterial.clone());
    ray.scale.z = 1;
    controller.add(ray);
    scene.add(controller);
    controllers.push(controller);
  }
}

function createFlashlight() {
  flashlight = new THREE.SpotLight(0xdce9ff, 12, 24, Math.PI / 5, .45, 1.4);
  flashlight.position.set(0, 0, 0);
  flashlight.target.position.set(0, 0, -1);
  camera.add(flashlight);
  camera.add(flashlight.target);
  flashlight.visible = false;
}

function setupAudio() {
  if (audioContext) return;
  audioContext = new (window.AudioContext || window.webkitAudioContext)();
  const gain = audioContext.createGain();
  gain.gain.value = .025;
  gain.connect(audioContext.destination);
  musicOscillator = audioContext.createOscillator();
  musicOscillator.type = "sine";
  musicOscillator.frequency.value = 164.81;
  musicOscillator.connect(gain);
  musicOscillator.start();
  const second = audioContext.createOscillator();
  const secondGain = audioContext.createGain();
  second.type = "triangle";
  second.frequency.value = 220;
  secondGain.gain.value = .012;
  second.connect(secondGain).connect(audioContext.destination);
  second.start();
}

function setMusicZone(zone) {
  if (!musicOscillator || !audioContext) return;
  const notes = zone === "lobby" ? [164.81, 196, 246.94, 293.66] : [46.25, 55, 61.74, 73.42];
  musicOscillator.frequency.setTargetAtTime(notes[Math.floor(Math.random() * notes.length)], audioContext.currentTime, .35);
}

function makeNoise() {
  if (!audioContext) return;
  const length = audioContext.sampleRate * .18;
  const buffer = audioContext.createBuffer(1, length, audioContext.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  const source = audioContext.createBufferSource();
  const gain = audioContext.createGain();
  gain.gain.value = .12;
  source.buffer = buffer;
  source.connect(gain).connect(audioContext.destination);
  source.start();
}

function start() {
  setupAudio();
  $("intro").classList.add("hidden");
  hud.classList.add("visible");
  $("crosshair").style.display = "block";
  updateHud();
  showMessage("Find the facility entrance.");
}

async function toggleVR() {
  const button = $("enterVR");
  const status = $("vrError");
  status.textContent = "";
  if (xrSession) {
    try {
      await xrSession.end();
    } catch (error) {
      status.textContent = "Couldn't exit VR: " + error.message;
    }
    return;
  }
  if (!navigator.xr) {
    status.textContent = "This browser isn't exposing WebXR. Open the link directly in Meta Quest Browser.";
    return;
  }
  try {
    setupAudio();
    const session = await navigator.xr.requestSession("immersive-vr", {
      optionalFeatures: ["local-floor", "bounded-floor"]
    });
    await renderer.xr.setSession(session);
    xrSession = session;
    button.textContent = "Exit VR";
    start();
    session.addEventListener("end", () => {
      xrSession = null;
      button.textContent = "Enter VR";
    }, { once: true });
  } catch (error) {
    status.textContent = "VR couldn't start (" + error.name + "): " + error.message;
  }
}

function useGamepadInput(delta) {
  const session = renderer.xr.getSession();
  if (!session) return;
  const left = [...session.inputSources].find((source) => source.handedness === "left");
  const right = [...session.inputSources].find((source) => source.handedness === "right");
  const leftPad = left?.gamepad;
  const rightPad = right?.gamepad;
  const leftStick = leftPad?.axes ?? [];
  const x = leftStick.length >= 4 ? leftStick[2] : leftStick[0] || 0;
  const y = leftStick.length >= 4 ? leftStick[3] : leftStick[1] || 0;

  const forward = cameraWorldForward();
  forward.y = 0;
  forward.normalize();
  const rightVector = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const move = forward.multiplyScalar(-y).add(rightVector.multiplyScalar(x));
  const leftTrigger = !!leftPad?.buttons?.[0]?.pressed;
  const rightTrigger = !!rightPad?.buttons?.[0]?.pressed;
  if (flightEnabled && leftTrigger && rightTrigger)
    moveRig(cameraWorldForward().multiplyScalar(5 * delta));
  else
    moveRig(move.multiplyScalar(3.2 * delta));

  const leftY = !!leftPad?.buttons?.[5]?.pressed;
  if (leftY && !useGamepadInput.previousY) {
    headlightEnabled = !headlightEnabled;
    flashlight.visible = headlightEnabled;
    showMessage("Headlight " + (headlightEnabled ? "on" : "off"));
  }
  useGamepadInput.previousY = leftY;

  if (penEnabled && rightTrigger && controllers[1]) drawAt(controllers[1].position);
  else currentStroke = null;
  if (rightTrigger && currentWeapon && !useGamepadInput.wasFiring)
    fireWeapon();
  useGamepadInput.wasFiring = rightTrigger && !!currentWeapon;
}

function drawAt(position) {
  if (!currentStroke) {
    const geometry = new THREE.BufferGeometry();
    const material = new THREE.LineBasicMaterial({ color: 0xff9f40, linewidth: 3 });
    currentStroke = new THREE.Line(geometry, material);
    currentStroke.userData.points = [];
    scene.add(currentStroke);
    lines.push(currentStroke);
  }
  currentStroke.userData.points.push(position.clone());
  currentStroke.geometry.setFromPoints(currentStroke.userData.points);
}

function fireWeapon() {
  const direction = cameraWorldForward();
  const projectile = new THREE.Mesh(
    new THREE.SphereGeometry(currentWeapon === "rpg" ? .16 : .07, 10, 8),
    material(currentWeapon === "confetti" ? Math.random() * 0xffffff : 0xff9e36, .3)
  );
  projectile.position.copy(playerWorldPosition()).add(direction.clone().multiplyScalar(.45));
  projectile.userData = { direction, speed: currentWeapon === "rpg" ? 12 : 25, life: 3, damage: currentWeapon === "rpg" ? 3 : 1, explosive: currentWeapon === "rpg" };
  scene.add(projectile);
  projectiles.push(projectile);
}

function updateProjectiles(delta) {
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const shot = projectiles[i];
    shot.position.add(shot.userData.direction.clone().multiplyScalar(shot.userData.speed * delta));
    shot.userData.life -= delta;
    let hit = false;
    for (const monster of [...monsters]) {
      if (shot.position.distanceTo(monster.getWorldPosition(new THREE.Vector3())) < 1.1) {
        monster.userData.health -= shot.userData.damage;
        if (shot.userData.explosive) {
          for (const nearby of monsters) {
            if (nearby.position.distanceTo(monster.position) < 4) nearby.userData.health -= 2;
          }
        }
        hit = true;
        if (monster.userData.health <= 0) {
          showMessage(monster.userData.monsterName + " defeated! Ceramic chips everywhere.");
          monster.removeFromParent();
          monsters.splice(monsters.indexOf(monster), 1);
        } else {
          showMessage("Bonk! " + monster.userData.health + " hit(s) left.");
        }
        break;
      }
    }
    if (hit || shot.userData.life <= 0) {
      shot.removeFromParent();
      projectiles.splice(i, 1);
    }
  }
}

function updateMonsters(delta, time) {
  const player = playerWorldPosition();
  let closest = Infinity;
  for (const monster of monsters) {
    const position = monster.getWorldPosition(new THREE.Vector3());
    const distance = position.distanceTo(player);
    closest = Math.min(closest, distance);
    if (currentZone === "facility" || currentZone === "liminal") {
      if (distance < 17 && !godMode && Date.now() > catchUntil) {
        const target = player.clone();
        target.y = position.y;
        const direction = target.sub(position).normalize();
        const localDirection = monster.parent ? monster.parent.worldToLocal(position.clone().add(direction)).sub(monster.position).normalize() : direction;
        monster.position.add(localDirection.multiplyScalar(monster.userData.speed * delta));
        if (distance < 1.35) catchPlayer();
      } else {
        monster.position.x += Math.sin(time * .35 + position.z) * delta * .18;
      }
      if (monster.userData.cat && distance < 18 && time > monster.userData.nextScream) {
        playMeow();
        monster.userData.nextScream = time + 2.5;
      }
    }
  }
  if (currentZone === "facility" || currentZone === "liminal") {
    const danger = Math.max(0, 1 - (closest - 2) / 12);
    staticOverlay.style.display = danger > .02 ? "block" : "none";
    staticOverlay.style.opacity = String(Math.min(.75, danger * .7));
    if (danger > .2 && Math.random() < danger * delta * 1.3) makeNoise();
  } else {
    staticOverlay.style.display = "none";
    staticOverlay.style.opacity = "0";
  }
}

function playMeow() {
  if (!audioContext) return;
  const osc = audioContext.createOscillator();
  const gain = audioContext.createGain();
  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(560, audioContext.currentTime);
  osc.frequency.exponentialRampToValueAtTime(150, audioContext.currentTime + .28);
  gain.gain.setValueAtTime(.0001, audioContext.currentTime);
  gain.gain.exponentialRampToValueAtTime(.05, audioContext.currentTime + .03);
  gain.gain.exponentialRampToValueAtTime(.0001, audioContext.currentTime + .35);
  osc.connect(gain).connect(audioContext.destination);
  osc.start();
  osc.stop(audioContext.currentTime + .36);
}

function catchPlayer() {
  if (godMode || Date.now() < catchUntil) return;
  catchUntil = Date.now() + 3500;
  monstersCaught++;
  rig.position.set(0, 0, 0);
  currentZone = "lobby";
  statusZone.textContent = "LOBBY";
  setMusicZone("lobby");
  showMessage("Caught! You wake up back in the break room.");
}

function updateDesktop(delta) {
  if (renderer.xr.isPresenting) return;
  const forward = cameraWorldForward();
  forward.y = 0;
  forward.normalize();
  const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
  const move = new THREE.Vector3();
  if (heldKeys.has("KeyW")) move.add(forward);
  if (heldKeys.has("KeyS")) move.sub(forward);
  if (heldKeys.has("KeyD")) move.add(right);
  if (heldKeys.has("KeyA")) move.sub(right);
  if (move.lengthSq()) moveRig(move.normalize().multiplyScalar((flightEnabled && heldKeys.has("Space") ? 6 : 3.2) * delta));
  if (flightEnabled && heldKeys.has("Space")) moveRig(new THREE.Vector3(0, 3 * delta, 0));
  if (flightEnabled && heldKeys.has("ShiftLeft")) moveRig(new THREE.Vector3(0, -3 * delta, 0));
  if (penEnabled && mouseDown) drawAt(playerWorldPosition().add(cameraWorldForward().multiplyScalar(.8)));
  if (!mouseDown) currentStroke = null;

  if (heldKeys.has("KeyY") && !updateDesktop.y) {
    headlightEnabled = !headlightEnabled;
    flashlight.visible = headlightEnabled;
  }
  updateDesktop.y = heldKeys.has("KeyY");
  if (heldKeys.has("KeyF") && !updateDesktop.f) {
    flightEnabled = !flightEnabled;
    showMessage("Flight " + (flightEnabled ? "enabled — hold both triggers in VR or Space on desktop." : "off"));
  }
  updateDesktop.f = heldKeys.has("KeyF");
  if (heldKeys.has("KeyE") && !updateDesktop.e) {
    const position = playerWorldPosition();
    if (currentZone === "lobby" && position.distanceTo(new THREE.Vector3(-3.5, 1.65, 5.2)) < 3)
      enterZone("facility");
    else if (currentZone === "facility" && position.distanceTo(new THREE.Vector3(32, 1.65, -20.5)) < 4)
      enterZone("liminal");
    else if (currentZone === "facility" && position.distanceTo(new THREE.Vector3(15, 1.65, -17)) < 4)
      enterZone("lobby");
    else if (currentZone === "liminal" && position.distanceTo(new THREE.Vector3(32, 1.65, -22)) < 5)
      enterZone("facility");
    else
      showMessage("Move close to a doorway or button to use it.");
  }
  updateDesktop.e = heldKeys.has("KeyE");
}

function animate(timeMs) {
  const time = timeMs / 1000;
  const delta = Math.min(.05, Math.max(.001, (timeMs - previousTime) / 1000));
  previousTime = timeMs;

  updateDesktop(delta);
  useGamepadInput(delta);
  sendRoomState();
  updateMonsters(delta, time);
  updateProjectiles(delta);

  if (localAvatar) {
    localAvatar.position.copy(rig.position);
    localAvatar.rotation.y = rig.rotation.y;
    localAvatar.scale.setScalar(.85 * playerScale);
  }
  for (const mug of collectibles)
    mug.position.y = mug.userData.baseY + Math.sin(time * 2 + mug.userData.floatSeed) * .09;
  scene.traverse((object) => {
    if (object.isPointLight && object.userData.flicker !== undefined) {
      object.userData.flicker -= delta;
      if (object.userData.flicker <= 0) {
        object.intensity = Math.random() > .2 ? 1.2 : .08;
        object.userData.flicker = Math.random() * .15 + (object.intensity > .5 ? 1.5 : .08);
      }
    }
  });
  renderer.render(scene, camera);
}

function resize() {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
}

function startWorld() {
  buildLobby();
  buildFacility();
  buildMessageBoard();
  createFlashlight();
  setupControllers();
  enterZone("lobby");
  refreshLocalAvatar();
}

$("startAudio").addEventListener("click", start);
$("enterVR").addEventListener("click", toggleVR);
renderer.domElement.addEventListener("click", interactFromMouse);
renderer.domElement.addEventListener("click", () => {
  if (!renderer.xr.isPresenting && document.pointerLockElement !== renderer.domElement)
    renderer.domElement.requestPointerLock();
});
renderer.domElement.addEventListener("mousedown", () => { mouseDown = true; });
window.addEventListener("mouseup", () => { mouseDown = false; });
window.addEventListener("keydown", (event) => {
  heldKeys.add(event.code);
  if (currentZone === "lobby" && playerWorldPosition().distanceTo(computerPosition) < 5) {
    if (event.code === "ArrowUp") {
      changeComputerMenu(-1);
      event.preventDefault();
    } else if (event.code === "ArrowDown") {
      changeComputerMenu(1);
      event.preventDefault();
    } else if (event.code === "Enter") {
      computerSelect();
      event.preventDefault();
    } else if (computerMenuIndex === 0 && /^[a-z0-9]$/i.test(event.key)) {
      typeRoomCode(event.key);
    } else if (computerMenuIndex === 0 && event.code === "Backspace") {
      roomCode = roomCode.slice(0, -1);
      updateComputerScreen();
      event.preventDefault();
    }
  }
  if (event.code === "Digit1") nextMonster();
  if (event.code === "Digit2") becomeMonster();
  if (event.code === "Digit3") sellOre();
});
window.addEventListener("keyup", (event) => heldKeys.delete(event.code));
window.addEventListener("mousemove", (event) => {
  if (document.pointerLockElement !== renderer.domElement || renderer.xr.isPresenting) return;
  rig.rotation.y -= event.movementX * .002;
  camera.rotation.x = THREE.MathUtils.clamp(camera.rotation.x - event.movementY * .002, -1.3, 1.3);
});
window.addEventListener("resize", resize);
window.addEventListener("beforeunload", () => roomPeer?.destroy());
renderer.setAnimationLoop(animate);
startWorld();
updateHud();
function createMachine(parent, position, title) {
  const machine = new THREE.Group();
  machine.position.set(...position);
  parent.add(machine);
  box(machine, [0, 1.1, 0], [2.1, 2.2, .8], material(0x60432d), "Coffee Mug Exchange", true);
  label(machine, title, [0, 2.2, -.43], .38);
  createMugButton(machine, "SELL ORES", [-.52, 1.55, -.46], sellOre);
  createMugButton(machine, "BACKPACK 350", [.52, 1.55, -.46], () => buyBackpack(false));
  createMugButton(machine, "MEGA PACK 1200", [-.52, 1.02, -.46], () => buyBackpack(true));
  createMugButton(machine, "PISTOL 250", [.52, 1.02, -.46], () => buyWeapon("pistol"));
  createMugButton(machine, "RPG 900", [-.52, .49, -.46], () => buyWeapon("rpg"));
  createMugButton(machine, "CONFETTI 500", [.52, .49, -.46], () => buyWeapon("confetti"));
}

function buildFacility() {
  const facility = new THREE.Group();
  facility.position.set(32, 0, 0);
  facility.name = "Facility";
  scene.add(facility);
  buildRoom(facility, [0, 0, 0], [42, 5, 42], { brokenBack: true, wall: material(0x353b39), floor: material(0x252a29) });
  label(facility, "UNDERGROUND FACILITY", [0, 4.25, 19.5], .6);
  createMugButton(facility, "RETURN TO LOBBY", [-17, .3, -17], () => enterZone("lobby"));
  createMugButton(facility, "ENTER LIMINAL WING", [0, 1.2, -20], () => enterZone("liminal"));
  createMachine(facility, [-17, 0, 13], "FACILITY EXCHANGE");
  addOreNodes(facility);
  addHidingSpots(facility);
  addFacilityMonster(facility, [8, 0, 8], "Mug Stalker");
  addFacilityMonster(facility, [-11, 0, 9], "Screaming Cat", true);
  spawnCollectibles(facility);
  buildLiminalWing();
}

const oreTable = [
  ["Coal", 4, 0x252626, 30], ["Copper", 8, 0xb65a30, 24], ["Iron", 14, 0x888d89, 18],
  ["Silver", 26, 0xcbd1d1, 12], ["Gold", 48, 0xe6b83e, 8], ["Emerald", 80, 0x20bb6d, 5],
  ["Ruby", 130, 0xd52f42, 3], ["Sapphire", 180, 0x3769e1, 2], ["Diamond", 300, 0x8de2ef, 1],
  ["Coffee Mug", 1000, 0xf0e3c2, .35]
];

function addOreNodes(parent) {
  for (let i = 0; i < 24; i++) {
    const choice = weightedOre();
    const size = THREE.MathUtils.randFloat(.62, 1.9);
    const ore = new THREE.Mesh(new THREE.DodecahedronGeometry(.42 * size, 1), material(choice[2], .45, .12));
    ore.position.set(THREE.MathUtils.randFloat(-18, 18), .42 * size, THREE.MathUtils.randFloat(-18, 18));
    ore.name = choice[0] + " ore";
    ore.userData = { kind: "ore", label: choice[0], value: Math.round(choice[1] * size), hits: 0, maxHits: 3 };
    parent.add(ore);
    ores.push(ore);
    interactables.push(ore);
  }
}

function weightedOre() {
  const total = oreTable.reduce((sum, ore) => sum + ore[3], 0);
  let roll = Math.random() * total;
  for (const ore of oreTable) {
    roll -= ore[3];
    if (roll <= 0) return ore;
  }
  return oreTable[0];
}

function addHidingSpots(parent) {
  for (let i = 0; i < 6; i++) {
    const locker = box(parent,
      [THREE.MathUtils.randFloat(-16, 16), 1.2, THREE.MathUtils.randFloat(-15, 15)],
      [1.1, 2.4, 1.1], mat.locker, "Hiding locker");
    locker.userData.action = () => {
      rig.position.set(32 + locker.position.x, 0, locker.position.z);
      showMessage("You squeeze into the locker. Stay quiet.");
    };
    interactables.push(locker);
  }
}

function addFacilityMonster(parent, position, name, isCat = false) {
  const root = new THREE.Group();
  root.position.set(...position);
  root.name = name;
  parent.add(root);
  const option = monsterOptions.find(([monsterName]) => name.includes(monsterName));
  const color = option?.[2] ?? (isCat ? 0x777064 : 0x33231d);
  root.add(makeMonsterVisual(name, color, isCat ? 1 : 1.25));
  const cat = isCat || name.includes("Screaming Cat");
  root.userData = { kind: "monster", monsterName: name, cat, health: 3, home: root.position.clone(), speed: cat ? 2.6 : 1.7, nextScream: 0 };
  monsters.push(root);
}

function buildLiminalWing() {
  const wing = new THREE.Group();
  wing.name = "Liminal Wing";
  wing.position.set(32, 0, -21);
  scene.add(wing);
  const yellowWall = material(0xb6a95f);
  const carpet = material(0x67592a);
  const halls = [
    [[0, 0, 8], 8, 32], [[8, 0, 20], 8, 24], [[-8, 0, 20], 8, 24],
    [[0, 0, 32], 24, 8], [[16, 0, 40], 8, 24], [[-16, 0, 40], 8, 24],
    [[0, 0, 52], 24, 8], [[8, 0, 64], 8, 24], [[-8, 0, 64], 8, 24],
    [[0, 0, 76], 24, 8]
  ];
  halls.forEach(([center, width, depth]) => {
    const [x, , z] = center;
    box(wing, [x, -.12, z], [width, .24, depth], carpet, "Carpet", true);
    box(wing, [x, 3.2, z], [width, .2, depth], material(0xc3b886), "Ceiling", true);
    box(wing, [x - width / 2, 1.5, z], [.2, 3, depth], yellowWall, "Wallpaper", true);
    box(wing, [x + width / 2, 1.5, z], [.2, 3, depth], yellowWall, "Wallpaper", true);
    for (let along = -depth / 2 + 5; along < depth / 2; along += 9) {
      if (depth > width && Math.random() > .35) {
        const opening = 2.7;
        const piece = (width - opening) / 2;
        box(wing, [x - (piece + opening) / 2, 1.5, z + along], [piece, 3, .18], yellowWall, "Maze wall", true);
        box(wing, [x + (piece + opening) / 2, 1.5, z + along], [piece, 3, .18], yellowWall, "Maze wall", true);
      }
      const bulb = new THREE.PointLight(0xffdf86, 1.2, 9);
      bulb.position.set(x, 2.95, z + along);
      wing.add(bulb);
      bulb.userData.flicker = Math.random() * 5;
    }
  });

  for (const [pos, rotation] of [
    [[0, 0, 44], 0], [[8, 0, 65], Math.PI / 2], [[-8, 0, 22], Math.PI / 2], [[0, 0, 72], 0]
  ]) {
    const fakeDoor = box(wing, [pos[0], 1.25, pos[2]], [1.7, 2.5, .1], mat.wood, "False EXIT");
    fakeDoor.rotation.y = rotation;
    label(wing, "EXIT", [pos[0], 1.55, pos[2] - .08], .35);
  }
  for (let i = 0; i < 4; i++) {
    const ghost = box(wing, [0, 7 + i * .12, 50 + i * .2], [8, .08, 22], material(0xbdb26c, .9));
    ghost.material.transparent = true;
    ghost.material.opacity = .12;
  }
  addFacilityMonster(wing, [-5, 0, 30], "Liminal Mug Stalker");
  addFacilityMonster(wing, [14, 0, 57], "Liminal Screaming Cat", true);
  createMugButton(wing, "RETURN TO FACILITY", [0, 1.2, 1], () => enterZone("facility"));
}

function spawnCollectibles(parent) {
  const positions = [
    [-16, .6, -14], [-8, .6, -5], [0, .6, 12], [15, .6, 15], [17, .6, -8],
    [-17, .6, 8], [8, .6, -16], [-3, .6, 3], [12, .6, 2], [-12, .6, -2]
  ];
  positions.forEach((position, index) => {
    const id = "facility-" + index;
    if (hiddenCollected.has(id)) return;
    const mug = makeMug(parent, position, 0xf4c357, false, .42);
    mug.name = "Hidden golden mug";
    mug.userData.kind = "collectible";
    mug.userData.id = id;
    mug.userData.baseY = mug.position.y;
    interactables.push(mug);
    collectibles.push(mug);
  });
  updateHud();
}

