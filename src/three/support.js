// Kept apart from three.js so pages can check for WebGL without downloading it.
export const reducedMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

export function webglAvailable() {
  try {
    return !!document.createElement("canvas").getContext("webgl2");
  } catch {
    return false;
  }
}
