import { createContext, useCallback, useEffect, useState } from "react";
import { getUser, initDB } from "../services/db";

export const UserContext = createContext(null);
const KEY = "emp_session";

// Only the account id is kept in storage; name and role are always read from the database.
function savedId() {
    try { return JSON.parse(localStorage.getItem(KEY))?.id ?? null; } catch { return null; }
}

export function UserContextProvider({ children }) {
    const [currentUser, setCurrentUser] = useState(null);
    const [status, setStatus] = useState("loading");

    const handleLoginSuccess = useCallback((user) => {
        setCurrentUser(user);
        localStorage.setItem(KEY, JSON.stringify({ id: user.id }));
    }, []);

    const handleLogout = useCallback(() => {
        setCurrentUser(null);
        localStorage.removeItem(KEY);
    }, []);

    const refreshCurrentUser = useCallback(async () => {
        const id = savedId();
        const user = id ? await getUser(id) : null;
        if (user) handleLoginSuccess(user);
        else handleLogout();
    }, [handleLoginSuccess, handleLogout]);

    useEffect(() => {
        initDB()
            .then(refreshCurrentUser)
            .then(() => setStatus("ready"))
            .catch((e) => { console.error(e); setStatus("error"); });
    }, [refreshCurrentUser]);

    return (
        <UserContext.Provider value={{ currentUser, status, handleLoginSuccess, handleLogout, refreshCurrentUser }}>
            {children}
        </UserContext.Provider>
    );
}

export default UserContextProvider;
