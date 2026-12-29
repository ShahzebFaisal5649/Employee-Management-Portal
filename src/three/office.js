// The office floor: desks in pods by department, a meeting room, a lounge and reception.
// Presence is shown by name tokens that travel between desk and lounge, screens and lamps.
import * as THREE from "three";
import { createStage } from "./stage.js";
import { box, cyl, canvasTexture, makeBatch, makeMaterials, plant, chairGeometry, deskUnit } from "./parts.js";

export const STATE_HEX = { in: "#2fae74", break: "#ef8a22", done: "#6f8fb0", leave: "#3f8ee6", out: "#8b9095" };
const POD_W = 4.6, POD_D = 4.9;

const initialsOf = (name) => name.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase() || "").join("");

const tokenTexture = (name, state) => canvasTexture(160, 160, (c) => {
  c.fillStyle = STATE_HEX[state];
  c.beginPath(); c.arc(80, 80, 76, 0, 7); c.fill();
  c.fillStyle = "#ffffff";
  c.beginPath(); c.arc(80, 80, 62, 0, 7); c.fill();
  c.fillStyle = "#171a1e";
  c.font = "600 56px 'Barlow Semi Condensed', system-ui, sans-serif";
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillText(initialsOf(name), 80, 84);
});

function labelSprite(text, { size = 0.34, bg = "#171a1e", fg = "#ffffff" } = {}) {
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = "600 44px 'Barlow Semi Condensed', system-ui, sans-serif";
  const w = Math.ceil(probe.measureText(text).width) + 48;
  const tex = canvasTexture(w, 76, (c) => {
    c.fillStyle = bg;
    c.beginPath(); c.roundRect(0, 0, w, 76, 16); c.fill();
    c.fillStyle = fg;
    c.font = probe.font;
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillText(text, w / 2, 40);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, toneMapped: false }));
  s.scale.set((size * w) / 76, size, 1);
  s.renderOrder = 5;
  return s;
}

const screenTexture = (seed) => canvasTexture(256, 144, (c) => {
  c.fillStyle = "#101a22"; c.fillRect(0, 0, 256, 144);
  c.fillStyle = "#1d2c38"; c.fillRect(0, 0, 256, 16);
  const hues = ["#7fd1b9", "#f2b366", "#8ab4f0", "#d9dee3"];
  if (seed % 2) {
    for (let i = 0; i < 9; i++) {
      c.fillStyle = hues[(i + seed) % 4];
      c.fillRect(14 + ((i * seed) % 3) * 14, 26 + i * 12, 40 + ((i * 53 + seed * 31) % 130), 5);
    }
  } else {
    for (let i = 0; i < 10; i++) {
      c.fillStyle = hues[seed % 3];
      const h = 18 + ((i * 37 + seed * 11) % 70);
      c.fillRect(16 + i * 23, 128 - h, 14, h);
    }
    c.fillStyle = "#d9dee3"; c.fillRect(16, 28, 90, 8);
  }
});

export function createOffice(host, { people, night = false, companyName = "", onSelect, interactive = true, story }) {
  const materials = makeMaterials();
  let cameraUpdate = () => {};
  let tick = () => {};
  const stage = createStage(host, { fov: 30, onFrame: (t, dt) => { tick(t, dt); cameraUpdate(dt); } });
  const { scene, camera } = stage;
  const batch = makeBatch(materials);
  const world = new THREE.Group();
  scene.add(world);

  /* ---------- Layout ---------- */
  const departments = [...new Set(people.map((p) => p.department))];
  const pods = [];
  for (const dept of departments) {
    const members = people.filter((p) => p.department === dept);
    for (let i = 0; i < members.length; i += 4) pods.push({ dept, members: members.slice(i, i + 4) });
  }
  while (pods.length < 4) pods.push({ dept: "", members: [] });
  const cols = Math.max(2, Math.ceil(Math.sqrt(pods.length * 1.5)));
  const rows = Math.max(2, Math.ceil(pods.length / cols));
  const deskW = cols * POD_W;
  const W = deskW + 10.5;
  const D = Math.max(rows * POD_D + 3.4, 15);
  const left = -W / 2, back = -D / 2;
  const sideX = left + deskW + 1.2; // where the shared rooms begin
  const roomW = W / 2 - sideX;
  const roomMid = sideX + roomW / 2;

  /* ---------- Shell ---------- */
  materials.floor.map.repeat.set(W / 5, D / 5);
  batch.add(box(W, 0.02, D), "floor", 0, 0, 0);
  batch.add(box(W + 0.3, 0.5, D + 0.3, 0.06), "slab", 0, -0.27, 0);
  // Painted walkways: the safety-yellow floor lines the product is named after.
  const lane = (w, d, x, z) => batch.add(box(w, 0.006, d), "line", x, 0.0135, z);
  const laneZ = D / 2 - 2.15;
  for (const z of [laneZ, laneZ - 0.95]) lane(deskW + 0.2, 0.07, left + deskW / 2 + 0.8, z);
  for (const x of [sideX - 0.95, sideX - 0.15]) lane(0.07, D - 2.6, x, -0.55);
  for (let x = left + 1.4; x < sideX - 1.4; x += 1.1) lane(0.5, 0.05, x, laneZ - 0.475);
  // Back wall with a run of windows, and a lower left wall.
  batch.add(box(W, 0.85, 0.2), "wall", 0, 0.43, back);
  batch.add(box(W, 0.35, 0.2), "wall", 0, 3.25, back);
  const bays = Math.round(W / 2.6);
  for (let i = 0; i <= bays; i++) batch.add(box(0.1, 2.25, 0.22), "trim", left + (W / bays) * i, 1.98, back);
  batch.add(box(W, 0.06, 0.26), "trim", 0, 0.88, back);
  batch.add(box(W, 2.2, 0.02), "glass", 0, 1.98, back);
  batch.add(box(0.2, 1.1, D), "wall", left, 0.55, 0);
  batch.add(box(0.26, 0.06, D), "wood", left, 1.13, 0);
  // Skyline beyond the windows, hidden when looking straight down.
  const city = new THREE.Group();
  const outside = makeBatch(materials);
  world.add(city);
  for (let i = 0; i < Math.round(W / 1.5); i++) {
    const h = 1.6 + ((i * 53) % 29) / 8;
    const x = left + i * 1.55 + 0.4, z = back - 2.4 - ((i * 31) % 7) * 0.4;
    outside.add(box(1.05, h + 1, 0.8), "tower", x, h / 2 - 0.5, z);
    for (let k = 0; k < 9; k++) if ((i * 7 + k * 11) % 5 < 2) outside.add(box(0.14, 0.18, 0.02), "lit", x - 0.3 + (k % 3) * 0.3, h - 0.3 - Math.floor(k / 3) * 0.45, z + 0.41);
  }

  /* ---------- Desks ---------- */
  const screens = [0, 1, 2, 3].map((i) => new THREE.MeshBasicMaterial({ map: screenTexture(i + 1), toneMapped: false }));
  const screenOff = new THREE.MeshStandardMaterial({ color: "#14171b", roughness: 0.25, metalness: 0.4 });
  const screenBreak = new THREE.MeshBasicMaterial({ color: "#6b4a12" });
  const screenGeo = new THREE.PlaneGeometry(0.73, 0.41);
  const chairGeo = chairGeometry();
  const chairMat = materials.fabric.clone();
  const chairAway = materials.dark.clone();
  const hitGeo = box(1.8, 1.7, 1.9);
  const hitMat = new THREE.MeshBasicMaterial({ visible: false });
  const lampGeo = new THREE.CircleGeometry(0.075, 16);
  const lampOn = new THREE.MeshBasicMaterial({ color: "#ffd795", toneMapped: false });
  const lampOff = new THREE.MeshBasicMaterial({ color: "#44474b" });
  const poolGeo = new THREE.CircleGeometry(0.34, 28);
  const poolMat = new THREE.MeshBasicMaterial({ color: "#ffc978", transparent: true, opacity: night ? 0.22 : 0.1, depthWrite: false });

  const desks = new Map();
  const hits = [];
  pods.forEach((pod, i) => {
    const px = left + 0.9 + (i % cols) * POD_W + POD_W / 2 - 0.2;
    const pz = back + 2.2 + Math.floor(i / cols) * POD_D + POD_D / 2;
    batch.add(box(3.9, 0.015, 4.1, 0.006), i % 2 ? "fabric" : "cream", px, 0.018, pz);
    batch.add(box(3.4, 0.42, 0.05, 0.02), "fabric2", px, 1.0, pz); // screen divider
    if (pod.dept && (i === 0 || pods[i - 1].dept !== pod.dept)) {
      const tag = labelSprite(pod.dept, { size: 0.36, bg: "#f4f2ec", fg: "#171a1e" });
      tag.position.set(px, 2.05, pz);
      world.add(tag);
    }
    for (let seat = 0; seat < 4; seat++) {
      const dx = seat % 2 ? 0.86 : -0.86;
      const facing = seat < 2 ? 1 : -1; // back row faces forward, front row faces back
      const rot = facing === 1 ? 0 : Math.PI;
      const x = px + dx, z = pz + facing * 0.45;
      deskUnit(batch.at(x, z, rot));
      const person = pod.members[seat];

      const screen = new THREE.Mesh(screenGeo, screenOff);
      screen.position.set(x, 1.19, z - facing * 0.23);
      screen.rotation.y = rot;
      const lamp = new THREE.Mesh(lampGeo, lampOff);
      lamp.position.set(x - facing * 0.45, 1.138, z - facing * 0.19);
      lamp.rotation.x = Math.PI / 2;
      const pool = new THREE.Mesh(poolGeo, poolMat);
      pool.position.set(x - facing * 0.45, 0.803, z - facing * 0.12);
      pool.rotation.x = -Math.PI / 2;
      pool.visible = false;
      const chair = new THREE.Mesh(chairGeo, chairMat);
      chair.castShadow = chair.receiveShadow = true;
      chair.position.set(x, 0, z + facing * 0.66);
      chair.rotation.y = rot;
      world.add(screen, lamp, pool, chair);
      if (!person) continue;
      const hit = new THREE.Mesh(hitGeo, hitMat);
      hit.position.set(x, 0.9, z + facing * 0.2);
      hit.userData.id = person.id;
      world.add(hit);
      hits.push(hit);
      desks.set(person.id, {
        person, screen, lamp, pool, chair, facing, x, z, index: desks.size,
        seat: new THREE.Vector3(x, 1.72, z + facing * 0.66), token: null, state: null, from: null, to: null, t: 1,
      });
    }
  });

  /* ---------- Meeting room ---------- */
  const roomD = D * 0.46;
  const mz = back + roomD / 2 + 0.3;
  batch.add(box(roomW - 0.8, 0.015, roomD - 0.8, 0.006), "fabric", roomMid, 0.02, mz);
  for (const [w, d, x, z] of [[0.04, roomD, sideX, mz], [roomW * 0.3, 0.04, sideX + roomW * 0.15, mz + roomD / 2], [roomW * 0.45, 0.04, W / 2 - roomW * 0.225, mz + roomD / 2]]) {
    batch.add(box(w, 2.3, d), "glass", x, 1.15, z);
    batch.add(box(w + 0.05, 0.08, d + 0.05), "trim", x, 2.33, z);
    batch.add(box(w + 0.03, 0.06, d + 0.03), "trim", x, 0.05, z);
  }
  for (const [x, z] of [[sideX, mz - roomD / 2], [sideX, mz], [sideX, mz + roomD / 2], [W / 2 - 0.05, mz + roomD / 2], [sideX + roomW * 0.3, mz + roomD / 2], [W / 2 - roomW * 0.45, mz + roomD / 2]]) batch.add(box(0.08, 2.33, 0.08), "trim", x, 1.17, z);
  const tableL = Math.min(roomD - 2.4, 4.4);
  batch.add(box(1.7, 0.09, tableL, 0.04), "wood", roomMid, 0.77, mz);
  for (const z of [-tableL / 3, tableL / 3]) batch.add(cyl(0.11, 0.18, 0.74), "trim", roomMid, 0.37, mz + z);
  const seats = Math.max(3, Math.floor(tableL / 0.9));
  for (let i = 0; i < seats; i++) {
    const z = mz - tableL / 2 + (i + 0.5) * (tableL / seats);
    for (const side of [-1, 1]) {
      const c = new THREE.Mesh(chairGeo, materials.cream);
      c.position.set(roomMid + side * 1.25, 0, z);
      c.rotation.y = side * Math.PI / 2;
      c.castShadow = true;
      world.add(c);
    }
    batch.add(box(0.34, 0.015, 0.24), "plastic", roomMid - 0.45, 0.825, z);
  }
  // Wall screen with a simple agenda board.
  batch.add(box(2.6, 1.45, 0.08, 0.02), "dark", roomMid, 1.95, back + 0.2);
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.45, 1.3), screens[1]);
  board.position.set(roomMid, 1.95, back + 0.25);
  world.add(board);

  /* ---------- Lounge and kitchen ---------- */
  const lz = back + roomD + (D - roomD) * 0.55;
  batch.add(box(roomW - 1.2, 0.02, 4.4, 0.008), "cream", roomMid, 0.022, lz);
  const sofa = (x, z, rot, len) => {
    const p = batch.at(x, z, rot);
    p(box(len, 0.32, 0.9, 0.1), "fabric2", 0, 0.3, 0);
    p(box(len, 0.62, 0.24, 0.1), "fabric2", 0, 0.66, -0.36);
    for (const e of [-1, 1]) p(box(0.24, 0.5, 0.9, 0.1), "fabric2", e * (len / 2 - 0.12), 0.46, 0);
    for (let i = 0; i < 2; i++) p(box((len - 0.55) / 2, 0.16, 0.66, 0.07), "fabric2", (i - 0.5) * ((len - 0.5) / 2), 0.52, 0.06);
    p(box(0.46, 0.34, 0.14, 0.07), "cream", -len / 2 + 0.55, 0.76, -0.18, 0.15, -0.2);
  };
  sofa(roomMid, lz - 1.55, 0, 2.7);
  sofa(roomMid - 2.05, lz + 0.1, Math.PI / 2, 2.1);
  batch.add(cyl(0.72, 0.72, 0.07, 36), "wood", roomMid, 0.46, lz);
  batch.add(cyl(0.07, 0.3, 0.42), "trim", roomMid, 0.22, lz);
  batch.add(box(0.36, 0.04, 0.26, 0.01), "white", roomMid - 0.15, 0.52, lz + 0.1, 0.4);
  batch.add(cyl(0.06, 0.05, 0.12, 14), "white", roomMid + 0.3, 0.56, lz - 0.15);
  // Kitchen counter with coffee machine along the right edge.
  const kx = W / 2 - 0.5;
  batch.add(box(0.75, 0.9, 3.4, 0.03), "wood", kx, 0.45, lz);
  batch.add(box(0.85, 0.07, 3.5, 0.02), "slab", kx, 0.94, lz);
  batch.add(box(0.5, 0.55, 0.5, 0.06), "dark", kx, 1.25, lz - 0.9);
  batch.add(box(0.06, 0.06, 0.22), "metal", kx - 0.28, 1.28, lz - 0.9);
  for (let i = 0; i < 4; i++) batch.add(cyl(0.055, 0.045, 0.11, 12), i % 2 ? "fabric2" : "white", kx - 0.1, 1.04, lz + 0.1 + i * 0.22);
  batch.add(cyl(0.19, 0.12, 0.16), "cream", kx, 1.06, lz + 1.3);
  for (const [i, x] of [roomMid - 1.3, roomMid + 0.6].entries()) {
    batch.add(cyl(0.008, 0.008, 1.1, 6), "trim", x, 3.1, lz - 0.1 + i * 0.3);
    batch.add(cyl(0.08, 0.34, 0.24, 24), "trim", x, 2.5, lz - 0.1 + i * 0.3);
    batch.add(new THREE.SphereGeometry(0.11, 16, 12), "lamp", x, 2.4, lz - 0.1 + i * 0.3);
  }

  /* ---------- Reception, storage and plants ---------- */
  const rz = D / 2 - 1.15, rx = sideX - 3.2;
  batch.add(box(3.1, 1.02, 0.7, 0.08), "wood", rx, 0.51, rz);
  batch.add(box(3.25, 0.07, 0.85, 0.02), "desk", rx, 1.06, rz);
  if (companyName) {
    const sign = canvasTexture(768, 160, (c, w, h) => {
      c.fillStyle = "#171a1e"; c.fillRect(0, 0, w, h);
      c.fillStyle = "#ffffff";
      let size = 72;
      do { c.font = `600 ${size}px 'Barlow Semi Condensed', system-ui, sans-serif`; size -= 4; } while (c.measureText(companyName).width > w - 60 && size > 28);
      c.textAlign = "center"; c.textBaseline = "middle";
      c.fillText(companyName, w / 2, h / 2 + 4);
    });
    const plate = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 0.5), new THREE.MeshBasicMaterial({ map: sign, toneMapped: false }));
    plate.position.set(rx, 0.55, rz + 0.36);
    world.add(plate);
  }
  for (let k = 0; k < Math.floor(D / 5); k++) {
    const z = back + 3 + k * 4.6;
    const p = batch.at(left + 0.4, z, Math.PI / 2);
    p(box(2, 1.6, 0.4), "wood", 0, 0.8, 0);
    for (let s = 0; s < 3; s++) {
      p(box(1.88, 0.42, 0.04), "dark", 0, 0.34 + s * 0.5, 0.21);
      for (let n = 0; n < 11; n++) p(box(0.09, 0.24 + ((n * 7 + s) % 4) * 0.03, 0.08), ["fabric2", "cream", "fabric", "white"][(n + s + k) % 4], -0.82 + n * 0.16, 0.27 + s * 0.5, 0.25);
    }
  }
  plant(batch, left + 0.6, D / 2 - 0.7, 1.15);
  plant(batch, left + 0.6, back + 0.7, 1.3);
  plant(batch, W / 2 - 0.6, D / 2 - 0.7, 1.2);
  plant(batch, sideX - 0.55, back + 0.75, 1.1);
  plant(batch, sideX + 0.6, D / 2 - 0.8, 0.9);
  plant(batch, rx + 2.2, rz, 0.85);
  for (let i = 1; i < cols; i++) plant(batch, left + 0.7 + i * POD_W, D / 2 - 0.75, 0.8);

  // A punch terminal by reception and a station clock that keeps the real time.
  batch.add(box(0.12, 1.15, 0.12), "trim", rx - 2.1, 0.575, rz);
  batch.add(box(0.46, 0.56, 0.2, 0.04), "line", rx - 2.1, 1.36, rz);
  batch.add(box(0.34, 0.2, 0.02), "dark", rx - 2.1, 1.49, rz + 0.11);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) batch.add(box(0.07, 0.05, 0.02), "dark", rx - 2.2 + c * 0.1, 1.28 - r * 0.07, rz + 0.11);

  batch.flush(world);
  outside.flush(city);

  const clock = new THREE.Group();
  clock.position.set(left + deskW / 2, 3.05, back + 0.3);
  const face = new THREE.Mesh(new THREE.CircleGeometry(0.62, 48), new THREE.MeshStandardMaterial({ color: "#f4f5f6", roughness: 0.5 }));
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.64, 0.055, 12, 64), materials.trim);
  clock.add(face, rim);
  const inkMat = new THREE.MeshBasicMaterial({ color: "#1d2126" });
  for (let i = 0; i < 12; i++) {
    const tick = new THREE.Mesh(box(0.028, i % 3 ? 0.07 : 0.13, 0.012), inkMat);
    const a = (i / 12) * Math.PI * 2;
    tick.position.set(Math.sin(a) * 0.5, Math.cos(a) * 0.5, 0.01);
    tick.rotation.z = -a;
    clock.add(tick);
  }
  const hand = (len, wide, color, z) => {
    const geo = box(wide, len, 0.012);
    geo.translate(0, len / 2 - 0.05, 0);
    const mesh = new THREE.Mesh(geo, color);
    mesh.position.z = z;
    clock.add(mesh);
    return mesh;
  };
  const hour = hand(0.34, 0.055, inkMat, 0.03);
  const minute = hand(0.5, 0.035, inkMat, 0.045);
  const second = hand(0.54, 0.014, new THREE.MeshBasicMaterial({ color: "#d0463a" }), 0.06);
  world.add(clock);
  const setClock = () => {
    const now = new Date();
    const s = now.getSeconds() + now.getMilliseconds() / 1000;
    second.rotation.z = (-s / 60) * Math.PI * 2;
    minute.rotation.z = (-(now.getMinutes() + s / 60) / 60) * Math.PI * 2;
    hour.rotation.z = (-((now.getHours() % 12) + now.getMinutes() / 60) / 12) * Math.PI * 2;
  };
  setClock();
  city.traverse((o) => (o.castShadow = false));

  /* ---------- Light ---------- */
  const hemi = new THREE.HemisphereLight("#ffffff", "#7a6f62", 1);
  const sun = new THREE.DirectionalLight("#ffffff", 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.02;
  sun.shadow.radius = 4;
  const reach = Math.max(W, D) * 0.72;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 1, far: 90 });
  scene.add(hemi, sun);
  const warm = [[roomMid, 2.3, lz], [roomMid, 2.3, mz], [left + deskW * 0.28, 2.6, -D * 0.18], [left + deskW * 0.72, 2.6, D * 0.2]].map(([x, y, z]) => {
    const l = new THREE.PointLight("#ffb765", 0, 11, 1.6);
    l.position.set(x, y, z);
    return l;
  });

  function setNight(value) {
    night = value;
    const surround = getComputedStyle(document.documentElement).getPropertyValue("--sunken").trim() || "#1e2328";
    scene.background = new THREE.Color(night ? "#15181b" : surround);
    hemi.intensity = night ? 0.42 : 1.05;
    hemi.color.set(night ? "#8fa3c4" : "#ffffff");
    sun.intensity = night ? 0.55 : 2.1;
    sun.color.set(night ? "#9fb4ff" : "#fff0da");
    sun.position.set(night ? -9 : 9, 17, 11);
    // Lamps only join the scene at night; unused lights would still slow every shader.
    warm.forEach((l) => { l.intensity = 14; if (night) scene.add(l); else scene.remove(l); });
    materials.lamp.emissiveIntensity = night ? 2.4 : 0.4;
    materials.sky.color.set(night ? "#1a2030" : "#bfd6e4");
    materials.tower.color.set(night ? "#1c2230" : "#4b5763");
    materials.lit.color.set(night ? "#ffd58f" : "#c9d8e4");
    stage.renderer.toneMappingExposure = night ? 1.05 : 0.92;
    scene.environmentIntensity = night ? 0.25 : 0.7;
    poolMat.opacity = night ? 0.25 : 0.1;
    stage.shadows();
    stage.invalidate();
  }

  /* ---------- Presence ---------- */
  let selected = null;
  let hovered = null;
  const loungeSpot = (i) => new THREE.Vector3(roomMid + Math.cos(i * 2.4) * (0.9 + (i % 3) * 0.35), 1.55, lz + Math.sin(i * 2.4) * (0.8 + (i % 2) * 0.4));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.02, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: "#f2c200", toneMapped: false }));
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  world.add(ring);
  const nameTag = { sprite: null, id: null };

  function apply(desk, state, instant) {
    if (desk.state === state) return;
    const hadToken = desk.token?.visible;
    desk.state = state;
    desk.screen.material = state === "in" ? screens[desk.index % 4] : state === "break" ? screenBreak : screenOff;
    desk.lamp.material = state === "in" ? lampOn : lampOff;
    desk.pool.visible = state === "in";
    desk.chair.material = state === "leave" ? chairAway : chairMat;
    desk.chair.position.z = desk.z + desk.facing * (state === "in" ? 0.62 : state === "break" ? 0.98 : 0.5);
    const shown = state === "in" || state === "break" || state === "leave";
    if (!desk.token) {
      desk.token = new THREE.Sprite(new THREE.SpriteMaterial({ depthTest: false, toneMapped: false }));
      desk.token.renderOrder = 3;
      desk.token.position.copy(desk.seat);
      desk.token.userData.id = desk.person.id;
      world.add(desk.token);
    }
    desk.token.material.map?.dispose();
    desk.token.material.map = tokenTexture(desk.person.name, state === "out" || state === "done" ? "out" : state);
    desk.token.material.needsUpdate = true;
    desk.token.scale.setScalar(state === "leave" ? 0.42 : 0.56);
    desk.token.visible = shown;
    const target = state === "break" ? loungeSpot(desk.index) : desk.seat.clone();
    if (instant || stage.still || !shown) {
      desk.token.position.copy(target);
      desk.t = 1;
      desk.to = target;
    } else {
      // Arriving people drop in from above; moving people arc across the floor.
      desk.from = hadToken ? desk.token.position.clone() : target.clone().add(new THREE.Vector3(0, 3.5, 0));
      desk.to = target;
      desk.t = 0;
      desk.token.position.copy(desk.from);
    }
  }

  function setPeople(list, instant) {
    for (const p of list) {
      const desk = desks.get(p.id);
      if (desk) apply(desk, p.state, instant);
    }
    stage.shadows();
    stage.invalidate();
  }

  function showName(id) {
    const want = id ?? selected;
    if (nameTag.id === want) return;
    if (nameTag.sprite) {
      world.remove(nameTag.sprite);
      nameTag.sprite.material.map.dispose();
      nameTag.sprite.material.dispose();
      nameTag.sprite = null;
    }
    nameTag.id = want;
    const desk = desks.get(want);
    if (desk) {
      nameTag.sprite = labelSprite(desk.person.name);
      world.add(nameTag.sprite);
    }
    stage.invalidate();
  }

  /* ---------- Camera ---------- */
  const span = Math.max(W, D * 1.45);
  const fit = () => Math.max(1, 1.5 / camera.aspect);
  const view = { target: new THREE.Vector3(0, 0.3, 0.6), az: 0.42, el: 0.66, dist: span * 1.55, shift: [0, 0] };
  const current = { target: view.target.clone(), az: view.az - 0.5, el: view.el + 0.2, dist: view.dist * 1.35, shift: [0, 0] };
  const VIEWS = {
    overview: () => ({ target: [0, 0.3, 0.6], az: 0.42, el: 0.66, dist: span * 1.55 }),
    plan: () => ({ target: [0, 0, 0.3], az: 0, el: 1.5, dist: span * 1.8 }),
    desks: () => ({ target: [left + deskW / 2, 0.6, 0], az: -0.35, el: 0.55, dist: span * 1.05 }),
    lounge: () => ({ target: [roomMid, 0.8, lz], az: -0.6, el: 0.45, dist: 13 }),
    meeting: () => ({ target: [roomMid, 0.9, mz], az: -0.85, el: 0.62, dist: 13 }),
  };
  const goto = (v) => { view.target.set(...v.target); view.az = v.az; view.el = v.el; view.dist = v.dist; view.shift = v.shift || [0, 0]; stage.invalidate(); };

  const place = () => {
    const d = current.dist * fit();
    camera.position.set(
      current.target.x + Math.sin(current.az) * Math.cos(current.el) * d,
      current.target.y + Math.sin(current.el) * d,
      current.target.z + Math.cos(current.az) * Math.cos(current.el) * d);
    camera.lookAt(current.target);
    // Slides the picture across the frame, so page text can sit beside it.
    camera.setViewOffset(1, 1, -current.shift[0], -current.shift[1], 1, 1);
  };
  cameraUpdate = (dt) => {
    const k = 1 - Math.exp(-dt * (story ? 5 : 4.2));
    current.target.lerp(view.target, k);
    current.az += (view.az - current.az) * k;
    current.el += (view.el - current.el) * k;
    current.dist += (view.dist - current.dist) * k;
    current.shift = current.shift.map((v, i) => v + (view.shift[i] - v) * k);
    place();
    city.visible = current.el < 1.1;
  };

  tick = (t, dt) => {
    setClock();
    for (const desk of desks.values()) {
      if (!desk.token?.visible) continue;
      if (desk.t < 1) {
        desk.t = Math.min(1, desk.t + dt / 1.3);
        const e = desk.t < 0.5 ? 4 * desk.t ** 3 : 1 - (-2 * desk.t + 2) ** 3 / 2;
        desk.token.position.lerpVectors(desk.from, desk.to, e);
        desk.token.position.y += Math.sin(Math.PI * e) * 1.3;
      } else if (!stage.still) {
        desk.token.position.y = desk.to.y + Math.sin(t * 1.6 + desk.index) * 0.04;
      }
    }
    const focus = desks.get(selected);
    ring.visible = !!focus;
    if (focus) {
      ring.position.set(focus.x, 0.07, focus.z + focus.facing * 0.3);
      ring.scale.setScalar(stage.still ? 1 : 1 + Math.sin(t * 3) * 0.035);
    }
    const tagged = desks.get(nameTag.id);
    if (tagged && nameTag.sprite) {
      const at = tagged.token?.visible ? tagged.token.position : tagged.seat;
      nameTag.sprite.position.set(at.x, at.y + 0.52, at.z);
    }
  };

  /* ---------- Pointer ---------- */
  const el = stage.renderer.domElement;
  const ray = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const cleanups = [];
  const pick = (e) => {
    const r = el.getBoundingClientRect();
    pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(pointer, camera);
    return ray.intersectObjects([...hits, ...[...desks.values()].map((d) => d.token).filter((t) => t?.visible)], false)[0]?.object.userData.id ?? null;
  };
  if (interactive) {
    let drag = null;
    const down = (e) => { drag = { x: e.clientX, y: e.clientY, az: view.az, el: view.el, moved: false }; el.setPointerCapture(e.pointerId); };
    const move = (e) => {
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (Math.abs(dx) + Math.abs(dy) > 6) drag.moved = true;
        if (drag.moved) {
          view.az = Math.max(-1.35, Math.min(1.35, drag.az - dx * 0.005));
          view.el = Math.max(0.25, Math.min(1.5, drag.el + dy * 0.004));
          stage.invalidate();
        }
      } else {
        hovered = pick(e);
        el.style.cursor = hovered != null ? "pointer" : "grab";
        showName(hovered);
      }
    };
    const up = (e) => {
      if (drag && !drag.moved) onSelect?.(pick(e));
      drag = null;
    };
    const wheel = (e) => {
      if (!e.ctrlKey && !e.metaKey) return; // leave normal scrolling to the page
      e.preventDefault();
      view.dist = Math.max(8, Math.min(span * 2.2, view.dist * (1 + e.deltaY * 0.0015)));
      stage.invalidate();
    };
    for (const [type, fn] of [["pointerdown", down], ["pointermove", move], ["pointerup", up], ["pointercancel", () => (drag = null)], ["wheel", wheel]]) {
      el.addEventListener(type, fn, { passive: type !== "wheel" });
      cleanups.push(() => el.removeEventListener(type, fn));
    }
    el.style.touchAction = "pan-y";
  }

  setNight(night);
  setPeople(people, true);
  if (stage.still) Object.assign(current, { az: view.az, el: view.el, dist: view.dist });
  const ready = stage.start();

  return {
    ready,
    setPeople,
    setNight,
    select(id) {
      const had = selected;
      selected = id;
      nameTag.id = undefined;
      showName(hovered);
      const desk = desks.get(id);
      if (desk) goto({ target: [desk.x, 0.9, desk.z], az: view.az, el: 0.72, dist: 11 });
      else if (had != null) goto(VIEWS.overview());
    },
    setView(name) { selected = null; showName(null); goto(VIEWS[name]()); },
    zoom(f) { view.dist = Math.max(8, Math.min(span * 2.2, view.dist * f)); stage.invalidate(); },
    goto,
    frame: { W, D, span, left, deskW, roomMid, lz, mz },
    dispose() {
      cleanups.forEach((f) => f());
      stage.dispose(() => {
        for (const m of [...screens, screenOff, screenBreak, chairMat, chairAway, lampOn, lampOff, ...Object.values(materials)]) { m.map?.dispose(); m.dispose(); }
        chairGeo.dispose(); screenGeo.dispose();
      });
    },
  };
}
