import { useEffect, useRef } from "react";

// Native dialog: traps focus, closes on Escape and returns focus to the opener.
export default function Modal({ title, onClose, children }) {
    const ref = useRef(null);
    useEffect(() => { if (!ref.current.open) ref.current.showModal(); }, []);
    return (
        <dialog ref={ref} className="modal" onCancel={(e) => { e.preventDefault(); onClose(); }}
            onClick={(e) => { if (e.target === ref.current) onClose(); }}>
            <div className="modal-body">
                <h2>{title}</h2>
                {children}
            </div>
        </dialog>
    );
}
