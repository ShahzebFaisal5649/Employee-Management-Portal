// Hours worked as a city of bars: days run left to right, people front to back.
// The glass sheet sits at the standard day, so anything poking through is overtime.
import * as THREE from "three";
import { createStage } from "./stage.js";
import { box, canvasTexture } from "./parts.js";

// One hue, light to dark, for magnitude.
const RAMP = ["#8d97a1", "#b3a168", "#d3b339", "#f2c200", "#ff9f1a"];

function text(value, { size = 0.42, color }) {
  const probe = document.createElement("canvas").getContext("2d");
  probe.font = "600 40px 'Barlow Semi Condensed', system-ui, sans-serif";
  const w = Math.ceil(probe.measureText(value).width) + 8;
  const map = canvasTexture(w, 56, (c) => {
    c.font = probe.font;
    c.fillStyle = color;
    c.textBaseline = "middle";
    c.fillText(value, 4, 30);
  });
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, toneMapped: false }));
  s.scale.set((size * w) / 56, size, 1);
  return s;
}

export function createSkyline(host, { rows, days, standard, dark, onHover }) {
  let grow = 0;
  const bars = [];
  let tick = () => {};
  const stage = createStage(host, { fov: 28, onFrame: (t, dt) => tick(t, dt) });
  const { scene, camera } = stage;
  scene.background = new THREE.Color(dark ? "#1e2328" : "#ffffff");
  const ink = dark ? "#c9ced4" : "#3d434a";

  const gap = 0.9;
  const W = days.length * gap, D = rows.length * gap;
  const unit = 0.42; // height per hour
  scene.add(new THREE.HemisphereLight("#ffffff", dark ? "#30343a" : "#b9b4aa", dark ? 0.9 : 1.5));
  const sun = new THREE.DirectionalLight("#ffffff", 1.8);
  sun.position.set(W * 0.4, 14, D * 0.8 + 6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = Math.max(W, D) * 0.8 + 3;
  Object.assign(sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, far: 80 });
  scene.add(sun);

  const floor = new THREE.Mesh(box(W + 0.8, 0.15, D + 0.8, 0.05), new THREE.MeshStandardMaterial({ color: dark ? "#3a424a" : "#dfe2e5", roughness: 0.9 }));
  floor.position.y = -0.09;
  floor.receiveShadow = true;
  scene.add(floor);

  const geo = box(0.62, 1, 0.62, 0.06);
  geo.translate(0, 0.5, 0);
  const mats = RAMP.map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.45, metalness: 0.05 }));
  rows.forEach((row, z) => {
    days.forEach((day, x) => {
      const hours = row.hours[x] || 0;
      if (!hours) return;
      const bar = new THREE.Mesh(geo, mats[Math.max(0, Math.min(4, Math.floor((hours - 4) / 1.5)))]);
      bar.position.set((x - (days.length - 1) / 2) * gap, 0, (z - (rows.length - 1) / 2) * gap);
      bar.castShadow = bar.receiveShadow = true;
      bar.userData = { row, day, hours, height: hours * unit, delay: (x + z) * 0.03 };
      bar.scale.y = 0.001;
      scene.add(bar);
      bars.push(bar);
    });
    const name = text(row.name, { color: ink });
    name.center.set(1, 0.5);
    name.material.depthTest = false;
    name.renderOrder = 2;
    name.position.set(-W / 2 - 0.35, 0.15, (z - (rows.length - 1) / 2) * gap);
    scene.add(name);
  });
  days.forEach((day, x) => {
    if (days.length > 12 && x % 2) return;
    const s = text(day.label, { color: ink, size: 0.36 });
    s.position.set((x - (days.length - 1) / 2) * gap, 0.1, D / 2 + 0.55);
    scene.add(s);
  });
  const sheet = new THREE.Mesh(new THREE.BoxGeometry(W + 0.2, 0.02, D + 0.2),
    new THREE.MeshBasicMaterial({ color: (dark ? "#f1f3f4" : "#1d2227"), transparent: true, opacity: 0.14, depthWrite: false }));
  sheet.position.y = standard * unit;
  const edge = new THREE.LineSegments(new THREE.EdgesGeometry(sheet.geometry), new THREE.LineBasicMaterial({ color: (dark ? "#f1f3f4" : "#1d2227") }));
  edge.position.copy(sheet.position);
  scene.add(sheet, edge);
  const tag = text(`${standard} h day`, { color: dark ? "#f1f3f4" : "#1d2227" });
  tag.center.set(0, 0.5);
  tag.position.set(W / 2 + 0.3, standard * unit, -D / 2);
  scene.add(tag);

  let az = -0.45, goal = -0.45, drag = null, hover = null;
  // Frames the whole chart: the corners of its bounding box are projected and the camera
  // backs off and slides until they all sit inside the view.
  const top = Math.max(standard, ...rows.flatMap((r) => r.hours)) * unit;
  const centre = new THREE.Vector3(0, top / 2, 0);
  const corners = [-W / 2 - 3.2, W / 2 + 1.6].flatMap((x) => [0, top].flatMap((y) => [-D / 2, D / 2 + 1].map((z) => new THREE.Vector3(x, y, z))));
  const point = new THREE.Vector3();
  const place = () => {
    let r = 40, mx = 0, my = 0;
    camera.clearViewOffset();
    for (let pass = 0; pass < 3; pass++) {
      camera.position.set(Math.sin(az) * r * 0.82, r * 0.57, Math.cos(az) * r * 0.82).add(centre);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const c of corners) {
        point.copy(c).project(camera);
        x0 = Math.min(x0, point.x); x1 = Math.max(x1, point.x); y0 = Math.min(y0, point.y); y1 = Math.max(y1, point.y);
      }
      mx = (x0 + x1) / 2;
      my = (y0 + y1) / 2;
      if (pass < 2) r *= Math.max(x1 - x0, y1 - y0) / 1.9;
    }
    camera.setViewOffset(1, 1, mx / 2, -my / 2, 1, 1);
  };
  tick = (t, dt) => {
    grow += dt;
    for (const bar of bars) {
      const k = Math.min(1, Math.max(0, (grow - bar.userData.delay) / 0.8));
      bar.scale.y = Math.max(0.001, bar.userData.height * (stage.still ? 1 : 1 - (1 - k) ** 3));
    }
    if (grow < 3) stage.shadows();
    az += (goal - az) * Math.min(1, dt * 6);
    place();
  };

  const el = stage.renderer.domElement;
  const ray = new THREE.Raycaster();
  const move = (e) => {
    if (drag) {
      goal = Math.max(-1.1, Math.min(0.9, drag.az - (e.clientX - drag.x) * 0.005));
      return stage.invalidate();
    }
    const r = el.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
    const hit = ray.intersectObjects(bars, false)[0]?.object || null;
    if (hover && hover !== hit) hover.scale.x = hover.scale.z = 1;
    hover = hit;
    if (hit) hit.scale.x = hit.scale.z = 1.22;
    onHover?.(hit ? { ...hit.userData, x: e.clientX - r.left, y: e.clientY - r.top } : null);
    stage.invalidate();
  };
  const down = (e) => { drag = { x: e.clientX, az: goal }; };
  const end = () => { drag = null; };
  const leave = () => { drag = null; onHover?.(null); };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointerup", end);
  el.addEventListener("pointerleave", leave);
  el.style.touchAction = "pan-y";
  stage.start();
  return { dispose: () => stage.dispose() };
}
