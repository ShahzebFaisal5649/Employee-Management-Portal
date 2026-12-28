import { Link } from "react-router-dom";

export default function NotFound() {
    return (
        <div className="splash">
            <div>
                <h1>Page not found</h1>
                <p className="muted">That address is not part of the portal.</p>
                <p><Link className="btn" to="/">Back to sign in</Link></p>
            </div>
        </div>
    );
}
