// Furniture and textures, all built in code. Static pieces are merged per material for speed.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export function canvasTexture(w, h, draw) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export const box = (w, h, d, r = 0) =>
  r ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.1, h / 2.1, d / 2.1)) : new THREE.BoxGeometry(w, h, d);
export const cyl = (rt, rb, h, seg = 20) => new THREE.CylinderGeometry(rt, rb, h, seg);

export function makeBatch(materials) {
  const buckets = new Map();
  const add = (geometry, material, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry.clone();
    geometry.dispose();
    g.applyMatrix4(new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1)));
    if (!buckets.has(material)) buckets.set(material, []);
    buckets.get(material).push(g);
  };
  const flush = (parent) => {
    for (const [key, list] of buckets) {
      const merged = mergeGeometries(list, false);
      list.forEach((g) => g.dispose());
      const mesh = new THREE.Mesh(merged, materials[key]);
      mesh.castShadow = !materials[key].transparent && key !== "floor";
      mesh.receiveShadow = true;
      parent.add(mesh);
    }
    buckets.clear();
  };
  // Adds pieces relative to a placed and rotated origin.
  const at = (ox, oz, rot = 0) => (geometry, material, x = 0, y = 0, z = 0, ry = 0, rx = 0, rz = 0) => {
    const c = Math.cos(rot), s = Math.sin(rot);
    add(geometry, material, ox + x * c + z * s, y, oz - x * s + z * c, ry + rot, rx, rz);
  };
  return { add, at, flush };
}

export function makeMaterials() {
  const std = (color, roughness = 0.7, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, envMapIntensity: 0.35, ...extra });
  // Power-floated concrete: a flat grey with aggregate speckle and saw-cut joints.
  const planks = canvasTexture(512, 512, (c) => {
    c.fillStyle = "#9ea3a7";
    c.fillRect(0, 0, 512, 512);
    let seed = 7;
    const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
    for (let i = 0; i < 5200; i++) {
      const tone = 130 + Math.floor(next() * 70);
      c.fillStyle = `rgba(${tone},${tone + 3},${tone + 6},${0.25 + next() * 0.4})`;
      const size = next() * (i % 40 ? 2.6 : 11);
      c.fillRect(next() * 512, next() * 512, size, size);
    }
    c.fillStyle = "rgba(40,45,50,.35)";
    c.fillRect(0, 0, 512, 2);
    c.fillRect(0, 0, 2, 512);
  });
  planks.wrapS = planks.wrapT = THREE.RepeatWrapping;
  return {
    floor: std("#ffffff", 0.42, 0, { map: planks }),
    slab: std("#2b2d30", 0.9),
    wall: std("#c9ced2", 0.9),
    trim: std("#30373e", 0.4, 0.65),
    desk: std("#e4e6e8", 0.4),
    wood: std("#86684c", 0.52),
    metal: std("#8f959c", 0.3, 0.85),
    dark: std("#25282d", 0.55, 0.2),
    plastic: std("#d7d9da", 0.5),
    fabric: std("#46535f", 0.95),
    fabric2: std("#c9a31a", 0.9),
    cream: std("#b9bfc5", 0.95),
    line: std("#f2c200", 0.55),
    leaf: std("#3f7048", 0.8),
    leaf2: std("#5d8a54", 0.8),
    pot: std("#3b434b", 0.6, 0.4),
    white: std("#f1f3f4", 0.6),
    glass: std("#bcd8de", 0.05, 0.1, { transparent: true, opacity: 0.16, depthWrite: false }),
    lamp: std("#fff1d4", 0.4, 0, { emissive: "#ffcc7a", emissiveIntensity: 0.4 }),
    sky: new THREE.MeshBasicMaterial({ color: "#bfd6e4" }),
    tower: std("#9fb0bc", 0.9),
    lit: new THREE.MeshBasicMaterial({ color: "#ffd58f" }),
  };
}

export function plant(b, x, z, size = 1) {
  const p = b.at(x, z);
  p(cyl(0.28 * size, 0.2 * size, 0.5 * size), "pot", 0, 0.25 * size, 0);
  const leaf = new THREE.IcosahedronGeometry(0.2 * size, 0);
  leaf.scale(1, 0.45, 0.7);
  for (let i = 0; i < 34; i++) {
    const a = i * 2.4, h = (i / 34) * 0.95;
    const r = (0.14 + Math.sin((i / 34) * Math.PI) * 0.26) * size;
    p(leaf.clone(), i % 3 ? "leaf" : "leaf2", Math.cos(a) * r, (0.6 + h) * size, Math.sin(a) * r, -a, 0, 0.5);
  }
  leaf.dispose();
}

// One office chair as a single geometry, so each desk can move its own copy cheaply.
export function chairGeometry() {
  const parts = [
    [box(0.56, 0.1, 0.54, 0.04), 0, 0.5, 0],
    [box(0.52, 0.62, 0.09, 0.04), 0, 0.93, 0.27],
    [box(0.07, 0.26, 0.05), 0, 0.64, 0.27],
    [cyl(0.035, 0.035, 0.34, 10), 0, 0.28, 0],
  ];
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const leg = box(0.34, 0.045, 0.06);
    leg.rotateY(-a);
    parts.push([leg, Math.cos(a) * 0.17, 0.1, Math.sin(a) * 0.17], [new THREE.SphereGeometry(0.04, 8, 6), Math.cos(a) * 0.33, 0.05, Math.sin(a) * 0.33]);
  }
  const geos = parts.map(([g, x, y, z]) => {
    const n = g.index ? g.toNonIndexed() : g;
    n.translate(x, y, z);
    return n;
  });
  return mergeGeometries(geos, false);
}

export function deskUnit(p) {
  p(box(1.62, 0.07, 0.82, 0.025), "desk", 0, 0.76, 0);
  for (const x of [-0.72, 0.72]) {
    p(box(0.06, 0.72, 0.06), "metal", x, 0.37, -0.3);
    p(box(0.06, 0.72, 0.06), "metal", x, 0.37, 0.3);
    p(box(0.07, 0.04, 0.66), "metal", x, 0.03, 0);
  }
  // Monitor stand and body; the screen itself is separate so it can change.
  p(box(0.24, 0.015, 0.16, 0.005), "dark", 0, 0.803, -0.22);
  p(box(0.05, 0.2, 0.04), "dark", 0, 0.9, -0.26);
  p(box(0.78, 0.46, 0.035, 0.012), "dark", 0, 1.19, -0.25);
  p(box(0.5, 0.022, 0.17, 0.008), "plastic", -0.03, 0.806, 0.14);
  p(box(0.08, 0.025, 0.12, 0.012), "plastic", 0.36, 0.807, 0.14);
  p(cyl(0.045, 0.04, 0.11, 14), "fabric2", 0.62, 0.85, 0.08);
  p(box(0.24, 0.03, 0.3, 0.004), "white", -0.55, 0.81, 0.1, 0.25);
  // Lamp: base, arm and shade.
  p(cyl(0.09, 0.1, 0.025), "trim", -0.64, 0.81, -0.22);
  p(cyl(0.014, 0.014, 0.36, 8), "trim", -0.64, 0.98, -0.22);
  p(cyl(0.012, 0.012, 0.22, 8), "trim", -0.56, 1.17, -0.2, 0, 0, -1.15);
  p(cyl(0.035, 0.09, 0.1, 16), "trim", -0.45, 1.19, -0.19);
}
