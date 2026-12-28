import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api, clearCache } from "./api.js";

const Session = createContext(null);
export const useSession = () => useContext(Session);

const readTheme = () => {
  try { return localStorage.getItem("floorline-theme"); } catch { return null; }
};

export function SessionProvider({ children }) {
  const [state, setState] = useState({ status: "loading", user: null, org: null, problem: null });
  const [theme, setTheme] = useState(() => readTheme() || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light"));

  const refresh = useCallback(async () => {
    try {
      const data = await api("GET", "/me");
      setState({ status: "ready", user: data.user, org: data.org || null, problem: null });
    } catch (e) {
      setState((s) => ({ ...s, status: "ready", problem: e }));
    }
  }, []);

  const signIn = useCallback((data) => { clearCache(); setState({ status: "ready", user: data.user, org: data.org, problem: null }); }, []);
  const signOut = useCallback(async () => {
    await api("POST", "/signout").catch(() => {});
    clearCache();
    setState({ status: "ready", user: null, org: null, problem: null });
  }, []);

  useEffect(() => { refresh(); }, [refresh]);
  useEffect(() => {
    const gone = () => { clearCache(); setState((s) => ({ ...s, user: null, org: null })); };
    window.addEventListener("floorline:signed-out", gone);
    return () => window.removeEventListener("floorline:signed-out", gone);
  }, []);

  const toggleTheme = useCallback(() => setTheme((t) => {
    const next = t === "dark" ? "light" : "dark";
    try { localStorage.setItem("floorline-theme", next); } catch { /* private mode */ }
    return next;
  }), []);

  return <Session.Provider value={{ ...state, theme, toggleTheme, refresh, signIn, signOut }}>{children}</Session.Provider>;
}
