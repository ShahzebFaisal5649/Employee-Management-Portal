import { useEffect, useRef, useState } from "react";
import Icon from "../ui/Icon.jsx";
import { useSession } from "../lib/session.jsx";
import { webglAvailable } from "./support.js";

// Builds the lockers only once they are near the screen, then keeps them in step with the list.
export default function Lockers({ items, selected, onSelect }) {
  const host = useRef(null);
  const view = useRef(null);
  const latest = useRef({});
  const { theme } = useSession();
  const [near, setNear] = useState(false);
  const [status, setStatus] = useState("loading");
  const signature = JSON.stringify(items.map((i) => [i.id, i.tag, i.kind, i.status, !!i.fault]));
  useEffect(() => { latest.current = { items, selected, onSelect }; });

  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) setNear(true); }, { rootMargin: "300px" });
    io.observe(host.current);
    return () => io.disconnect();
  }, []);

  useEffect(() => {
    if (!near) return;
    if (!webglAvailable()) return setStatus("none");
    let cancelled = false;
    Promise.all([import("./lockers.js"), document.fonts.ready])
      .then(([{ createLockers }]) => {
        if (cancelled) return;
        view.current = createLockers(host.current, { items: latest.current.items, onSelect: (id) => latest.current.onSelect?.(id) });
        view.current.select(latest.current.selected);
        return view.current.ready.then(() => !cancelled && setStatus("ready"));
      })
      .catch((e) => { console.warn("3D view unavailable:", e.message); setStatus("none"); });
    return () => { cancelled = true; view.current?.dispose(); view.current = null; };
  }, [near, signature, theme]);

  useEffect(() => { view.current?.select(selected); }, [selected]);

  return (
    <div className="lockers" role="img" aria-label={`Equipment lockers, ${items.length} items. The same items are listed below.`}>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      {status !== "ready" && (
        <div className="office-wait">{status === "loading" ? <><span className="spinner" /> Opening the lockers</> : <><Icon name="locker" size={26} /> 3D is not available in this browser. Every item is listed below.</>}</div>
      )}
    </div>
  );
}
