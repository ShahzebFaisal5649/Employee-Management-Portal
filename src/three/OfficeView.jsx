import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import Icon from "../ui/Icon.jsx";
import { useSession } from "../lib/session.jsx";
import { webglAvailable } from "./support.js";

// Loads three.js only when an office is on screen.
const OfficeView = forwardRef(function OfficeView({ people, night, companyName, selected, onSelect, interactive = true, story, className = "", onReady }, ref) {
  const host = useRef(null);
  const office = useRef(null);
  const latest = useRef({});
  const [status, setStatus] = useState("loading");
  const { theme } = useSession();
  const signature = people.map((p) => `${p.id}:${p.name}:${p.department}`).join("|");

  useEffect(() => { latest.current = { people, night, onSelect, selected, onReady }; });
  useImperativeHandle(ref, () => ({ get current() { return office.current; } }), []);

  useEffect(() => {
    if (!webglAvailable()) return setStatus("none");
    let cancelled = false;
    Promise.all([import("./office.js"), document.fonts?.ready])
      .then(([{ createOffice }]) => {
        if (cancelled) return;
        const l = latest.current;
        office.current = createOffice(host.current, {
          people: l.people, night: l.night, companyName, interactive, story, onSelect: (id) => latest.current.onSelect?.(id),
        });
        if (l.selected) office.current.select(l.selected);
        const built = office.current;
        return built.ready.then(() => {
          if (cancelled) return;
          latest.current.onReady?.(built);
          setStatus("ready");
        });
      })
      .catch((e) => { console.warn("3D view unavailable:", e.message); setStatus("none"); });
    return () => { cancelled = true; office.current?.dispose(); office.current = null; };
  }, [signature, companyName]);

  useEffect(() => { office.current?.setPeople(people); }, [people]);
  useEffect(() => {
    // After the page has switched its colours, so the backdrop can match them.
    const id = requestAnimationFrame(() => office.current?.setNight(night));
    return () => cancelAnimationFrame(id);
  }, [night, theme]);
  useEffect(() => { if (selected !== undefined) office.current?.select(selected); }, [selected]);

  return (
    <div className={`office-view ${className} is-${status}`}>
      <div ref={host} className="office-canvas" />
      {status === "loading" && <div className="office-wait" role="status"><span className="spinner" /> Building the floor</div>}
      {status === "none" && <div className="office-wait"><Icon name="office" size={28} /> 3D is not available in this browser. Everyone's status is listed here instead.</div>}
    </div>
  );
});
export default OfficeView;
