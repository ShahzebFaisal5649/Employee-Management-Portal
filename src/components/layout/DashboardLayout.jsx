import { useState, useEffect } from "react";
import { useNavigate, useLocation, Outlet, Navigate } from "react-router-dom";
import useUserContext from "../../hooks/useUserContext";
import Sidebar from "./Sidebar";
import Header from "./Header";
import LogoutModal from "../LogoutModal";
import NotificationBanner from "../NotificationBanner";
import { getAllLeaveRequests, getEmployeeLeaves } from "../../services/db";
import { localISO } from "../../utils/dates";

export default function DashboardLayout() {
    const { currentUser, handleLogout } = useUserContext();
    const navigate = useNavigate();
    const { pathname } = useLocation();

    const [showLogoutModal, setShowLogoutModal] = useState(false);
    const [notifications, setNotifications] = useState([]);
    
    useEffect(() => {
        if (!currentUser) return;

        async function loadNotifications() {
            const msgs = [];

            if (currentUser.role === "HR") {
                const all = await getAllLeaveRequests();
                const pendingCount = all.filter(r => r.status === "Pending").length;
                if (pendingCount > 0) {
                    msgs.push({
                        id: "pending-leaves",
                        text: `${pendingCount} leave request${pendingCount > 1 ? "s" : ""} pending your approval.`,
                        type: "warning",
                    });
                }
            } else {
                const myLeaves = await getEmployeeLeaves(currentUser.id);
                const today = localISO();
                const recentApproved = myLeaves.filter(l => l.status === "Approved" && l.endDate >= today).length;
                const recentRejected = myLeaves.filter(l => l.status === "Rejected" && l.endDate >= today).length;
                if (recentApproved > 0) {
                    msgs.push({
                        id: "approved-leaves",
                        text: `${recentApproved} of your leave request${recentApproved > 1 ? "s have" : " has"} been approved.`,
                        type: "success",
                    });
                }
                if (recentRejected > 0) {
                    msgs.push({
                        id: "rejected-leaves",
                        text: `${recentRejected} leave request${recentRejected > 1 ? "s were" : " was"} declined by HR.`,
                        type: "info",
                    });
                }
            }

            setNotifications(msgs);
        }

        loadNotifications();
    }, [currentUser, pathname]);

    const handleDismissNotification = (id) => {
        setNotifications(prev => prev.filter(n => n.id !== id));
    };

    const handleConfirmLogout = () => {
        handleLogout();
        navigate("/");
    };

    if (!currentUser) return <Navigate to="/" replace />;

    return (
        <div className="shell">
            <a href="#content" className="skip">Skip to content</a>
            <Sidebar currentUser={currentUser} onSignOut={() => setShowLogoutModal(true)} />
            <div className="shell-main">
                <Header role={currentUser.role} />
                <main id="content" className="page">
                    <NotificationBanner messages={notifications} onDismiss={handleDismissNotification} />
                    <Outlet />
                </main>
            </div>
            {showLogoutModal && (
                <LogoutModal onConfirm={handleConfirmLogout} onCancel={() => setShowLogoutModal(false)} />
            )}
        </div>
    );
}
