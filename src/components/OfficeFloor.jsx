import { useEffect, useRef, useState } from "react";

export const STATUS = {
    in: { label: "Working", color: "#2f7d5b" },
    break: { label: "On break", color: "#c98a1b" },
    done: { label: "Shift finished", color: "#4a6a8a" },
    leave: { label: "On leave", color: "#a3483a" },
    out: { label: "Not in", color: "#a8aca6" },
};

// Builds the office in three.js: one desk per employee, coloured by today's status.
function buildScene(THREE, host, people, onPick) {
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.domElement.setAttribute("aria-hidden", "true");
    host.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#e8e6df");
    const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 200);
    scene.add(new THREE.HemisphereLight("#ffffff", "#8d8a80", 1.6));
    const sun = new THREE.DirectionalLight("#ffffff", 1.6);
    sun.position.set(6, 12, 5);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    Object.assign(sun.shadow.camera, { left: -14, right: 14, top: 14, bottom: -14 });
    scene.add(sun);

    const cols = Math.max(2, Math.min(4, Math.ceil(Math.sqrt(people.length * 1.5))));
    const rows = Math.max(1, Math.ceil(people.length / cols));
    const office = new THREE.Group();
    scene.add(office);

    const materials = {};
    const mat = (color) => (materials[color] ??= new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    const mesh = (geo, color, x, y, z, parent) => {
        const m = new THREE.Mesh(geo, mat(color));
        m.position.set(x, y, z);
        m.castShadow = m.receiveShadow = true;
        parent.add(m);
        return m;
    };
    const box = (w, h, d, color, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), color, x, y, z, parent);

    const width = cols * 2.6 + 1;
    const depth = rows * 2.4 + 1;
    box(width, 0.2, depth, "#cfc8b8", 0, -0.1, 0, office);
    box(width, 0.7, 0.14, "#f4f2ec", 0, 0.35, -depth / 2, office);
    box(0.14, 0.7, depth, "#f4f2ec", -width / 2, 0.35, 0, office);

    const targets = [];
    const walkers = [];
    people.forEach((person, i) => {
        const g = new THREE.Group();
        g.position.set(((i % cols) - (cols - 1) / 2) * 2.6, 0, (Math.floor(i / cols) - (rows - 1) / 2) * 2.4);
        g.userData.id = person.id;
        const color = STATUS[person.status].color;
        box(2.1, 0.04, 1.9, color, 0, 0.02, 0.15, g);
        box(1.5, 0.08, 0.75, "#8a6a4a", 0, 0.78, -0.25, g);
        for (const x of [-0.68, 0.68]) box(0.07, 0.74, 0.65, "#3b403c", x, 0.39, -0.25, g);
        box(0.62, 0.4, 0.05, "#22272a", 0, 1.13, -0.46, g);
        box(0.08, 0.14, 0.08, "#22272a", 0, 0.88, -0.46, g);
        box(0.44, 0.03, 0.16, "#dedbd2", 0, 0.84, -0.1, g);
        box(0.55, 0.08, 0.5, "#3b403c", 0, 0.48, 0.5, g);
        box(0.55, 0.6, 0.08, "#3b403c", 0, 0.82, 0.76, g);
        box(0.08, 0.45, 0.08, "#3b403c", 0, 0.24, 0.5, g);
        if (person.status === "in" || person.status === "break") {
            const figure = new THREE.Group();
            mesh(new THREE.CapsuleGeometry(0.23, 0.36, 6, 14), color, 0, 0.95, 0, figure);
            mesh(new THREE.SphereGeometry(0.18, 24, 18), "#c9a084", 0, 1.52, 0, figure);
            // People on a break stand beside the desk; working people sit at it.
            figure.position.set(person.status === "break" ? 0.82 : 0, person.status === "break" ? 0.02 : 0, 0.45);
            g.add(figure);
            walkers.push({ figure, baseY: figure.position.y, phase: i });
        }
        office.add(g);
        targets.push(g);
    });

    const ring = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.24, 4, 1), new THREE.MeshBasicMaterial({ color: "#17211c", side: THREE.DoubleSide }));
    ring.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    ring.visible = false;
    office.add(ring);

    let yaw = 0.55, frame = 0, visible = true, dragging = null;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const span = Math.max(width, depth * 1.4);
    const place = () => {
        const dist = span * 1.55 * Math.max(1, 1.45 / camera.aspect);
        camera.position.set(Math.sin(yaw) * dist * 0.72, dist * 0.7, Math.cos(yaw) * dist * 0.72);
        camera.lookAt(0, 0, 0.3);
    };
    const draw = (t = 0) => {
        if (!still) walkers.forEach((w) => { w.figure.position.y = w.baseY + Math.sin(t / 600 + w.phase) * 0.025; });
        renderer.render(scene, camera);
    };
    const loop = (t) => { draw(t); frame = requestAnimationFrame(loop); };
    const run = () => {
        cancelAnimationFrame(frame);
        if (visible && !still && !document.hidden) frame = requestAnimationFrame(loop);
        else draw();
    };
    const resize = () => {
        const w = host.clientWidth, h = host.clientHeight;
        if (!w || !h) return;
        renderer.setSize(w, h);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        place();
        draw();
    };

    const select = (id) => {
        const g = targets.find((x) => x.userData.id === id);
        ring.visible = !!g;
        if (g) ring.position.set(g.position.x, 0.06, g.position.z + 0.15);
        draw();
    };

    const ray = new THREE.Raycaster();
    const el = renderer.domElement;
    const down = (e) => { dragging = { x: e.clientX, start: e.clientX, yaw }; };
    const move = (e) => {
        if (!dragging) return;
        yaw = Math.max(-0.9, Math.min(1.2, dragging.yaw - (e.clientX - dragging.start) * 0.006));
        place();
        draw();
    };
    const up = (e) => {
        if (dragging && Math.abs(e.clientX - dragging.x) < 6) {
            const r = el.getBoundingClientRect();
            ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
            let hit = ray.intersectObjects(targets, true)[0]?.object;
            while (hit && hit.userData.id == null) hit = hit.parent;
            if (hit) onPick(hit.userData.id);
        }
        dragging = null;
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", () => { dragging = null; });

    const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; run(); });
    io.observe(host);
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    document.addEventListener("visibilitychange", run);
    resize();
    run();

    return {
        select,
        dispose() {
            cancelAnimationFrame(frame);
            io.disconnect();
            ro.disconnect();
            document.removeEventListener("visibilitychange", run);
            scene.traverse((o) => o.geometry?.dispose());
            Object.values(materials).forEach((m) => m.dispose());
            renderer.dispose();
            renderer.forceContextLoss();
            el.remove();
        },
    };
}

// `people`: [{ id, name, status, detail, department }]
export default function OfficeFloor({ people, selected, onSelect }) {
    const host = useRef(null);
    const scene = useRef(null);
    const pick = useRef(onSelect);
    const [failed, setFailed] = useState(false);
    const signature = people.map((p) => `${p.id}:${p.status}`).join();

    useEffect(() => { pick.current = onSelect; });

    useEffect(() => {
        if (!people.length) return;
        let cancelled = false;
        import("three")
            .then((THREE) => {
                if (cancelled) return;
                scene.current = buildScene(THREE, host.current, people, (id) => pick.current(id));
                scene.current.select(selected);
            })
            .catch((e) => { console.warn("3D view unavailable:", e.message); setFailed(true); });
        return () => { cancelled = true; scene.current?.dispose(); scene.current = null; };
    }, [signature]); // rebuild only when someone's status changes

    useEffect(() => { scene.current?.select(selected); }, [selected]);

    const person = people.find((p) => p.id === selected);

    return (
        <section className="floor" aria-label="Office floor today">
            {!failed && <div className="floor-canvas" ref={host} />}
            <div className="floor-info">
                <ul className="legend">
                    {Object.entries(STATUS).map(([key, s]) => (
                        <li key={key}><i style={{ background: s.color }} />{s.label} <b>{people.filter((p) => p.status === key).length}</b></li>
                    ))}
                </ul>
                <div className="floor-person" aria-live="polite">
                    {person
                        ? <><strong>{person.name}</strong><span>{person.department} · {STATUS[person.status].label}</span><span>{person.detail}</span></>
                        : <span className="muted">Select a desk or a name. Drag the floor to turn it.</span>}
                </div>
                <div className="floor-names">
                    {people.map((p) => (
                        <button key={p.id} className="chip" aria-pressed={p.id === selected} onClick={() => onSelect(p.id)}>
                            <i style={{ background: STATUS[p.status].color }} />{p.name}
                        </button>
                    ))}
                </div>
            </div>
        </section>
    );
}
