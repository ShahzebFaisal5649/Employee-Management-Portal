import Modal from "./Modal";

export default function LogoutModal({ onConfirm, onCancel }) {
    return (
        <Modal title="Sign out?" onClose={onCancel}>
            <p className="muted">You will be taken back to the sign-in page.</p>
            <div className="actions">
                <button id="logout-cancel-btn" className="btn ghost" onClick={onCancel}>Cancel</button>
                <button id="logout-confirm-btn" className="btn danger" onClick={onConfirm}>Sign out</button>
            </div>
        </Modal>
    );
}
