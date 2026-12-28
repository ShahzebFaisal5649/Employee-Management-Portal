import { NavLink } from "react-router-dom";

const LINKS = {
    HR: [["/hr/dashboard", "Floor today"], ["/hr/manage-staff", "Staff"], ["/hr/leaves", "Leave"], ["/hr/attendance-reports", "Reports"]],
    Employee: [["/employee/dashboard", "Attendance"], ["/employee/leaves", "Leave"], ["/employee/profile", "Profile"]],
};

export default function Sidebar({ currentUser, onSignOut }) {
    return (
        <aside className="sidebar">
            <p className="brand">Team Portal</p>
            <nav aria-label="Main">
                {LINKS[currentUser.role === "HR" ? "HR" : "Employee"].map(([to, label]) => (
                    <NavLink key={to} to={to} className="side-link">{label}</NavLink>
                ))}
            </nav>
            <div className="side-foot">
                <div>
                    <p className="side-name">{currentUser.name}</p>
                    {currentUser.role === "Employee" && <p className="side-sub">{Math.max(0, currentUser.leaveQuota ?? 15)} leave days left</p>}
                </div>
                <button id="sidebar-logout-btn" className="side-out" onClick={onSignOut}>Sign out</button>
            </div>
        </aside>
    );
}
