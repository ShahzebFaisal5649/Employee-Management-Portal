import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

export async function api(method, path, body) {
  let res;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers: { "X-Requested-With": "floorline", ...(body ? { "Content-Type": "application/json" } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("You appear to be offline. Check your connection and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && path !== "/signin") window.dispatchEvent(new Event("floorline:signed-out"));
    throw Object.assign(new Error(data.error || "The request failed. Please try again."), { status: res.status, code: data.code });
  }
  if (method !== "GET") bump();
  return data;
}

// Every successful change bumps a version, so open views refetch.
let version = 0;
const listeners = new Set();
const bump = () => { version++; listeners.forEach((l) => l()); };
const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
export const useVersion = () => useSyncExternalStore(subscribe, () => version);

const cache = new Map();
export const clearCache = () => cache.clear();

export function useApi(path, { poll } = {}) {
  const v = useVersion();
  const [state, setState] = useState(() => ({ path, data: cache.get(path), error: null }));
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!path) return;
    let live = true;
    api("GET", path)
      .then((data) => { cache.set(path, data); if (live) setState({ path, data, error: null }); })
      .catch((error) => { if (live) setState((s) => ({ path, data: s.path === path ? s.data : undefined, error })); });
    return () => { live = false; };
  }, [path, v, tick]);
  useEffect(() => {
    if (!poll) return;
    const id = setInterval(() => !document.hidden && reload(), poll);
    return () => clearInterval(id);
  }, [poll, reload]);
  const same = state.path === path;
  return { data: same ? state.data : cache.get(path), error: same ? state.error : null, reload };
}
