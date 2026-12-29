// Shared renderer plumbing: sizing, pausing off screen, reduced motion and full disposal.
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { reducedMotion } from "./support.js";

export function createStage(host, { fov = 30, onFrame }) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75));
  renderer.debug.checkShaderErrors = false;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.domElement.setAttribute("aria-hidden", "true");
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const env = pmrem.fromScene(room, 0.04).texture;
  scene.environment = env;
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.5, 400);
  const still = reducedMotion();

  let frame = 0, visible = true, last = 0, live = false, disposed = false, compiling = null;
  const render = (t = performance.now()) => {
    const dt = Math.min(0.05, (t - last) / 1000 || 0.016);
    last = t;
    onFrame?.(t / 1000, still ? 10 : dt);
    renderer.render(scene, camera);
  };
  const loop = (t) => { render(t); frame = requestAnimationFrame(loop); };
  const run = () => {
    cancelAnimationFrame(frame);
    if (!live) return;
    if (visible && !still && !document.hidden) frame = requestAnimationFrame(loop);
    else render();
  };
  const resize = () => {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h || !live) return;
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  };
  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
  io.observe(host);
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  document.addEventListener("visibilitychange", run);

  return {
    renderer, scene, camera, still,
    // Shaders compile off the main thread where the browser allows it, so the page stays responsive.
    async start() {
      camera.aspect = (host.clientWidth || 1) / (host.clientHeight || 1);
      camera.updateProjectionMatrix();
      compiling = renderer.compileAsync(scene, camera).catch(() => {});
      await compiling;
      if (disposed) return;
      live = true;
      resize();
      run();
    },
    // With reduced motion there is no loop, so changes ask for a single frame.
    invalidate() { if (still && live) render(); },
    shadows() { renderer.shadowMap.needsUpdate = true; },
    // Freeing materials while shaders are still compiling makes three.js throw, so the GPU
    // resources wait for that to finish. The canvas leaves the page at once.
    dispose(extra) {
      disposed = true;
      live = false;
      cancelAnimationFrame(frame);
      io.disconnect();
      ro.disconnect();
      document.removeEventListener("visibilitychange", run);
      renderer.domElement.remove();
      Promise.resolve(compiling).then(() => {
        extra?.();
        scene.traverse((o) => {
          o.geometry?.dispose();
          for (const m of [].concat(o.material || [])) { m.map?.dispose(); m.dispose(); }
        });
        env.dispose();
        pmrem.dispose();
        renderer.dispose();
        renderer.forceContextLoss();
      });
    },
  };
}
