// The equipment lockers. Each item on the register gets a steel locker; choosing one swings its
// door open and shows the item itself, modelled from simple solids.
import * as THREE from "three";
import { createStage } from "./stage.js";
import { box, cyl, canvasTexture } from "./parts.js";

export const LAMP = { assigned: "#f2c200", available: "#43c98b", repair: "#f0635a", retired: "#737c86" };
const W = 1.3, H = 1.7, D = 0.9;

const std = (color, roughness = 0.5, metalness = 0.3, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.5, ...extra });

function plate(tag, kind) {
  const map = canvasTexture(320, 160, (c, w, h) => {
    c.fillStyle = "#f1f3f4";
    c.fillRect(0, 0, w, h);
    c.fillStyle = "#1d2126";
    c.textAlign = "center";
    let size = 76;
    do { c.font = `700 ${size}px 'Barlow Condensed', sans-serif`; size -= 4; } while (c.measureText(tag).width > w - 24);
    c.fillText(tag, w / 2, 82);
    c.font = "600 34px 'Barlow Semi Condensed', sans-serif";
    c.fillText(kind.toUpperCase(), w / 2, 132);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.31), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
}

// Item models. Each sits on the locker shelf with its base at y = 0.
function model(kind) {
  const g = new THREE.Group();
  const dark = std("#22262b", 0.4, 0.6), alu = std("#b9c0c7", 0.3, 0.85), yellow = std("#f2c200", 0.55, 0.1);
  const glass = new THREE.MeshBasicMaterial({
    toneMapped: false,
    map: canvasTexture(256, 160, (c) => {
      c.fillStyle = "#14202b"; c.fillRect(0, 0, 256, 160);
      c.fillStyle = "#f2c200"; c.fillRect(16, 18, 90, 12);
      c.fillStyle = "#8fa9bf";
      for (let i = 0; i < 6; i++) c.fillRect(16, 46 + i * 17, 90 + ((i * 67) % 130), 7);
    }),
  });
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = m.receiveShadow = true;
    g.add(m);
    return m;
  };
  if (kind === "Laptop") {
    add(box(0.8, 0.04, 0.52, 0.015), alu, 0, 0.02, 0.05);
    add(box(0.68, 0.006, 0.26), dark, 0, 0.044, 0.02);
    add(box(0.8, 0.5, 0.025, 0.012), alu, 0, 0.27, -0.25, -0.22);
    add(new THREE.PlaneGeometry(0.74, 0.44), glass, 0, 0.272, -0.232, -0.22);
  } else if (kind === "Monitor") {
    add(box(0.36, 0.025, 0.24, 0.01), dark, 0, 0.013, 0);
    add(box(0.07, 0.24, 0.05), alu, 0, 0.13, -0.04);
    add(box(0.9, 0.54, 0.05, 0.015), dark, 0, 0.5, 0);
    add(new THREE.PlaneGeometry(0.84, 0.48), glass, 0, 0.5, 0.027);
  } else if (kind === "Phone") {
    add(box(0.34, 0.68, 0.05, 0.04), dark, 0, 0.36, 0, -0.14);
    add(new THREE.PlaneGeometry(0.3, 0.6), glass, 0, 0.363, 0.029, -0.14);
    add(box(0.42, 0.06, 0.2, 0.02), alu, 0, 0.03, 0.02);
  } else if (kind === "Headset") {
    add(new THREE.TorusGeometry(0.27, 0.032, 12, 40, Math.PI), dark, 0, 0.36, 0);
    for (const s of [-1, 1]) {
      add(cyl(0.13, 0.13, 0.11, 28), dark, s * 0.27, 0.27, 0, 0, 0, Math.PI / 2);
      add(new THREE.TorusGeometry(0.1, 0.028, 10, 28), yellow, s * 0.21, 0.27, 0, 0, Math.PI / 2);
    }
    add(cyl(0.012, 0.012, 0.3, 8), alu, -0.22, 0.14, 0.1, 0.9, 0, -0.6);
    add(cyl(0.2, 0.23, 0.04, 28), alu, 0, 0.02, 0);
    add(cyl(0.02, 0.02, 0.6, 10), alu, 0, 0.32, -0.05);
  } else if (kind === "Access card") {
    add(box(0.5, 0.76, 0.02, 0.03), std("#f1f3f4", 0.35, 0.05), 0, 0.42, 0, -0.12);
    add(box(0.5, 0.14, 0.006), yellow, 0, 0.71, -0.023, -0.12);
    add(box(0.2, 0.22, 0.006), dark, 0, 0.5, 0.002, -0.12);
    add(box(0.34, 0.035, 0.006), dark, 0, 0.29, 0.026, -0.12);
    add(box(0.56, 0.04, 0.2, 0.01), dark, 0, 0.02, 0);
  } else if (kind === "Key") {
    add(new THREE.TorusGeometry(0.14, 0.04, 14, 36), alu, -0.17, 0.4, 0);
    add(cyl(0.032, 0.032, 0.46, 14), alu, 0.19, 0.4, 0, 0, 0, Math.PI / 2);
    for (const x of [0.28, 0.37]) add(box(0.045, 0.11, 0.04), alu, x, 0.33, 0);
    add(new THREE.TorusGeometry(0.08, 0.012, 8, 28), dark, -0.3, 0.29, 0.02, 0, 0, 0.7);
    add(box(0.17, 0.22, 0.03, 0.02), yellow, -0.34, 0.13, 0.03);
  } else {
    add(box(0.6, 0.36, 0.42, 0.04), std("#8a6c4a", 0.85, 0), 0, 0.18, 0);
    add(box(0.12, 0.362, 0.424), yellow, 0, 0.181, 0);
  }
  return g;
}

export function createLockers(host, { items, onSelect }) {
  let tick = () => {};
  const stage = createStage(host, { fov: 28, onFrame: (t, dt) => tick(t, dt) });
  const { scene, camera } = stage;
  const css = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  scene.background = new THREE.Color(css("--sunken", "#1e2328"));

  const count = Math.max(1, items.length);
  const narrow = host.clientWidth < 600;
  const cols = Math.min(count, narrow ? 3 : Math.min(6, Math.max(3, Math.ceil(count / 2))));
  const rows = Math.ceil(count / cols);
  const spanW = cols * W, spanH = rows * H;

  scene.add(new THREE.HemisphereLight("#ffffff", "#4a5058", 1.1));
  const sun = new THREE.DirectionalLight("#fff3df", 2.2);
  sun.position.set(spanW * 0.5 + 2, spanH + 5, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.02;
  const reach = Math.max(spanW, spanH) + 2;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: 60 });
  scene.add(sun);

  const floor = new THREE.Mesh(new THREE.PlaneGeometry(spanW + 14, 9), std("#6b7278", 0.6, 0.15));
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = 2.5;
  const wall = new THREE.Mesh(new THREE.PlaneGeometry(spanW + 14, spanH + 8), std("#59626b", 0.95, 0));
  wall.position.set(0, spanH / 2, -D / 2 - 0.03);
  const paint = new THREE.Mesh(box(spanW + 1, 0.008, 0.09), std("#f2c200", 0.6, 0));
  paint.position.set(0, 0.006, D / 2 + 0.75);
  floor.receiveShadow = wall.receiveShadow = paint.receiveShadow = true;
  scene.add(floor, wall, paint);

  const carcass = std("#3f4852", 0.45, 0.65), inner = std("#2a3037", 0.7, 0.3), doorMat = std("#6a7681", 0.38, 0.7), steel = std("#c3c9cf", 0.25, 0.9);
  const lockers = items.map((item, i) => {
    const col = i % cols, row = Math.floor(i / cols);
    const g = new THREE.Group();
    g.position.set((col - (cols - 1) / 2) * W, (rows - 1 - row) * H + 0.08, 0);
    const piece = (w, h, d, mat, x, y, z) => {
      const m = new THREE.Mesh(box(w, h, d, 0.012), mat);
      m.position.set(x, y, z);
      m.castShadow = m.receiveShadow = true;
      m.userData.id = item.id;
      g.add(m);
      return m;
    };
    piece(W - 0.04, H - 0.04, 0.04, inner, 0, H / 2, -D / 2 + 0.02);
    for (const s of [-1, 1]) piece(0.04, H - 0.04, D, carcass, s * (W / 2 - 0.04), H / 2, 0);
    for (const y of [0.04, H - 0.04]) piece(W - 0.04, 0.04, D, carcass, 0, y, 0);
    piece(W - 0.12, 0.035, D - 0.1, carcass, 0, 0.5, -0.04);
    const thing = model(item.kind);
    thing.position.set(0, 0.52, 0);
    thing.traverse((o) => (o.userData.id = item.id));
    g.add(thing);

    const door = new THREE.Group();
    door.position.set(-W / 2 + 0.07, 0, D / 2);
    const wide = W - 0.14;
    const leaf = new THREE.Mesh(box(wide, H - 0.12, 0.05, 0.02), doorMat);
    leaf.position.set(wide / 2, H / 2, 0);
    leaf.castShadow = leaf.receiveShadow = true;
    leaf.userData.id = item.id;
    door.add(leaf);
    for (let k = 0; k < 4; k++) {
      const vent = new THREE.Mesh(box(0.42, 0.028, 0.012), inner);
      vent.position.set(wide / 2, H - 0.3 - k * 0.075, 0.028);
      door.add(vent);
    }
    const label = plate(item.tag, item.kind);
    label.position.set(wide / 2, H - 0.8, 0.028);
    const handle = new THREE.Mesh(box(0.05, 0.24, 0.06, 0.015), steel);
    handle.position.set(wide - 0.12, H / 2 - 0.25, 0.05);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.045, 16, 12), new THREE.MeshBasicMaterial({ color: item.fault ? LAMP.repair : LAMP[item.status], toneMapped: false }));
    lamp.position.set(wide / 2, 0.28, 0.035);
    door.add(label, handle, lamp);
    g.add(door);

    const glow = new THREE.PointLight("#ffe6b0", 0, 2.4, 1.5);
    glow.position.set(0, H - 0.2, 0.15);
    g.add(glow);
    scene.add(g);
    return { item, g, door, glow, angle: 0, goal: 0 };
  });

  let selected = null, hover = null;
  const view = { x: 0, y: spanH / 2, dist: 10, az: 0 };
  const cur = { x: 0, y: spanH / 2 + 1, dist: 24, az: -0.35 };
  const frameAll = () => {
    const half = Math.tan((camera.fov * Math.PI) / 360);
    return Math.max((spanH + 0.5) / (2 * half), (spanW + 0.6) / (2 * half * camera.aspect)) + D;
  };
  tick = (t, dt) => {
    const k = 1 - Math.exp(-dt * 5);
    const open = lockers.find((l) => l.item.id === selected);
    view.x = open ? open.g.position.x - 0.15 : 0;
    view.y = open ? open.g.position.y + H / 2 : spanH / 2;
    view.dist = open ? Math.max(5.2, 2.6 / camera.aspect + 2) : frameAll();
    view.az = open ? 0.26 : stage.still ? 0 : Math.sin(t * 0.25) * 0.07;
    for (const key of ["x", "y", "dist", "az"]) cur[key] += (view[key] - cur[key]) * (stage.still ? 1 : k);
    camera.position.set(cur.x + Math.sin(cur.az) * cur.dist, cur.y + 0.35, Math.cos(cur.az) * cur.dist);
    camera.lookAt(cur.x, cur.y, 0);
    let moving = false;
    for (const l of lockers) {
      l.goal = l.item.id === selected ? -1.95 : l.item.id === hover ? -0.22 : 0;
      const next = stage.still ? l.goal : l.angle + (l.goal - l.angle) * k;
      if (Math.abs(next - l.angle) > 0.001) moving = true;
      l.angle = l.door.rotation.y = next;
      l.glow.intensity = Math.min(3, -l.angle * 1.6);
    }
    if (moving) stage.shadows();
  };

  const el = stage.renderer.domElement;
  const ray = new THREE.Raycaster();
  const pick = (e) => {
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    return ray.intersectObjects(lockers.map((l) => l.g), true)[0]?.object.userData.id ?? null;
  };
  const move = (e) => { hover = pick(e); el.style.cursor = hover ? "pointer" : "default"; stage.invalidate(); };
  const click = (e) => { const id = pick(e); onSelect?.(id === selected ? null : id); };
  const leave = () => { hover = null; stage.invalidate(); };
  el.addEventListener("pointermove", move);
  el.addEventListener("click", click);
  el.addEventListener("pointerleave", leave);
  const ready = stage.start();

  return {
    ready,
    select(id) { selected = id ?? null; stage.invalidate(); },
    dispose: () => stage.dispose(),
  };
}
