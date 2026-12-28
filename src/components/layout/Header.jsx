import { formatDay, localISO } from "../../utils/dates";

export default function Header({ role }) {
    return (
        <header className="topbar">
            <span>{role === "HR" ? "HR workspace" : "Employee workspace"}</span>
            <span className="muted">{formatDay(localISO())} · Demo data stays in this browser</span>
        </header>
    );
}
