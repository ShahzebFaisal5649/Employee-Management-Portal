import { createContext, useCallback, useContext, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Icon from "./Icon.jsx";
import { initials, STATE } from "../lib/format.js";

export const Button = ({ variant = "", icon, children, busy, className = "", ...rest }) => (
  <button type="button" {...rest} disabled={busy || rest.disabled} className={`btn ${variant} ${className}`}>
    {busy ? <span className="spinner" aria-hidden="true" /> : icon && <Icon name={icon} size={16} />}
    {children}
  </button>
);

export const Field = ({ label, hint, children }) => (
  <label className="field">
    <span>{label}</span>
    {children}
    {hint && <small>{hint}</small>}
  </label>
);

const TONES = ["#b4532a", "#2f6f8f", "#4f7233", "#8a5a8f", "#80601a", "#3f6d68", "#a34455", "#4f5d8c"];
export const toneOf = (name) => TONES[[...(name || "")].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];
export const Avatar = ({ name, size = 32, state }) => (
  <span className="avatar" style={{ width: size, height: size, fontSize: size * 0.36, background: toneOf(name) }}>
    {initials(name)}
    {state && <i style={{ background: STATE[state].color }} title={STATE[state].label} />}
  </span>
);

export const Badge = ({ tone = "", children }) => <span className={`badge ${tone}`}>{children}</span>;
export const StateDot = ({ state }) => <span className="state"><i style={{ background: STATE[state].color }} />{STATE[state].label}</span>;

export const PageHead = ({ title, sub, children }) => (
  <header className="page-head">
    <div>
      <h1>{title}</h1>
      {sub && <p>{sub}</p>}
    </div>
    {children && <div className="actions">{children}</div>}
  </header>
);

export const Card = ({ title, action, className = "", children, ...rest }) => (
  <section className={`card ${className}`} {...rest}>
    {(title || action) && <div className="card-head">{title && <h2>{title}</h2>}{action}</div>}
    {children}
  </section>
);

export const Empty = ({ icon = "list", title, children }) => (
  <div className="empty">
    <Icon name={icon} size={26} />
    <strong>{title}</strong>
    {children && <div>{children}</div>}
  </div>
);

// Shows skeletons while loading and an error with retry when the request fails.
export function Load({ state, rows = 4, children }) {
  if (state.data) return children(state.data);
  if (state.error) {
    return <div className="card"><Empty icon="x" title="This did not load"><p>{state.error.message}</p><Button onClick={state.reload}>Try again</Button></Empty></div>;
  }
  return <div className="card skeleton" role="status" aria-label="Loading">{Array.from({ length: rows }, (_, i) => <span key={i} />)}</div>;
}

export const Tabs = ({ value, onChange, items, label }) => (
  <div className="tabs" role="tablist" aria-label={label}>
    {items.map(([key, text, count]) => (
      <button key={key} role="tab" type="button" aria-selected={value === key} onClick={() => onChange(key)}>
        {text}{count > 0 && <b>{count}</b>}
      </button>
    ))}
  </div>
);

export function Modal({ title, onClose, children, wide, side }) {
  const box = useRef(null);
  const id = useId();
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; });
  useEffect(() => {
    const before = document.activeElement;
    const el = box.current;
    (el.querySelector("[autofocus], input, select, textarea") || el).focus();
    const onKey = (e) => {
      if (e.key === "Escape") return close.current();
      if (e.key !== "Tab") return;
      const items = [...el.querySelectorAll("a[href], button:not(:disabled), input, select, textarea")];
      if (!items.length) return;
      const edge = e.shiftKey ? items[0] : items.at(-1);
      if (document.activeElement === edge || document.activeElement === el) {
        e.preventDefault();
        (e.shiftKey ? items.at(-1) : items[0]).focus();
      }
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
      before?.focus?.();
    };
  }, []);
  return createPortal(
    <div className={`overlay ${side ? "side" : ""}`} onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? "wide" : ""}`} role="dialog" aria-modal="true" aria-labelledby={id} tabIndex={-1} ref={box}>
        <div className="modal-head">
          <h2 id={id}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// A form that runs an async submit, shows its error and blocks double clicks.
export function Form({ onSubmit, submit = "Save", children, className = "form", extra, block }) {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const run = async (e) => {
    e.preventDefault();
    setError("");
    setBusy(true);
    try {
      await onSubmit(Object.fromEntries(new FormData(e.target)), e.target);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className={className} onSubmit={run}>
      {children}
      {error && <p className="form-error" role="alert">{error}</p>}
      <div className="form-actions">
        {extra}
        <Button type="submit" variant={`primary ${block ? "block" : ""}`} busy={busy}>{submit}</Button>
      </div>
    </form>
  );
}

const ToastContext = createContext(() => {});
export const useToast = () => useContext(ToastContext);

export function Toasts({ children }) {
  const [list, setList] = useState([]);
  const push = useCallback((text, tone = "ok") => {
    const id = Math.random();
    setList((l) => [...l.slice(-2), { id, text, tone }]);
    setTimeout(() => setList((l) => l.filter((t) => t.id !== id)), tone === "error" ? 6000 : 3500);
  }, []);
  return (
    <ToastContext.Provider value={push}>
      {children}
      <div className="toasts" aria-live="polite">
        {list.map((t) => (
          <div key={t.id} className={`toast ${t.tone}`}><Icon name={t.tone === "error" ? "x" : "check"} size={16} />{t.text}</div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

// Runs an action and reports the outcome as a toast.
export function useAct() {
  const toast = useToast();
  return useCallback(async (fn, done) => {
    try {
      const out = await fn();
      if (done) toast(done);
      return out ?? true;
    } catch (e) {
      toast(e.message, "error");
      return false;
    }
  }, [toast]);
}

export function CountUp({ value, format = (n) => Math.round(n) }) {
  const [shown, setShown] = useState(0);
  const from = useRef(0);
  useEffect(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return setShown(value);
    let frame;
    const start = performance.now(), a = from.current;
    const step = (t) => {
      const k = Math.min(1, (t - start) / 700);
      const next = a + (value - a) * (1 - (1 - k) ** 3);
      from.current = next;
      setShown(next);
      if (k < 1) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [value]);
  return <span className="num">{format(shown)}</span>;
}

export function ConfirmButton({ onConfirm, children, confirm = "Click again to confirm", variant = "", ...rest }) {
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const id = setTimeout(() => setArmed(false), 4000);
    return () => clearTimeout(id);
  }, [armed]);
  return (
    <Button {...rest} variant={`${variant} ${armed ? "danger" : ""}`} onClick={() => { if (armed) { setArmed(false); onConfirm(); } else setArmed(true); }}>
      {armed ? confirm : children}
    </Button>
  );
}
