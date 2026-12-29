import { lazy, StrictMode, Suspense, useEffect } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import "@fontsource/barlow/400.css";
import "@fontsource/barlow/500.css";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/barlow-semi-condensed/500.css";
import "@fontsource/barlow-semi-condensed/600.css";
import "@fontsource/barlow-semi-condensed/700.css";
import "@fontsource/barlow-condensed/600.css";
import "@fontsource/barlow-condensed/700.css";
import "./styles/base.css";
import "./styles/public.css";
import "./styles/app.css";
import { SessionProvider, useSession } from "./lib/session.jsx";
import { Toasts } from "./ui/kit.jsx";
import Landing from "./pages/public/Landing.jsx";
import { SignIn, SignUp, Invite, Forgot, NotFound } from "./pages/public/Auth.jsx";

const Shell = lazy(() => import("./pages/app/Shell.jsx"));

function Root() {
  const { status, user, theme } = useSession();
  const { pathname } = useLocation();
  const inApp = pathname.startsWith("/app");
  useEffect(() => {
    document.documentElement.dataset.theme = inApp ? theme : pathname === "/" ? "dark" : theme;
  }, [theme, inApp, pathname]);
  useEffect(() => { window.scrollTo(0, 0); }, [pathname]);

  const splash = <div className="splash" role="status"><span className="spinner" /> Loading</div>;
  if (inApp && status === "loading") return splash;
  return (
    <Suspense fallback={splash}>
      <Routes>
        <Route path="/" element={<Landing />} />
        <Route path="/signin" element={<SignIn />} />
        <Route path="/signup" element={<SignUp />} />
        <Route path="/invite/:token" element={<Invite />} />
        <Route path="/forgot" element={<Forgot />} />
        <Route path="/app/*" element={user ? <Shell /> : <Navigate to="/signin" replace state={{ from: pathname }} />} />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
}

ReactDOM.createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter>
      <SessionProvider>
        <Toasts>
          <Root />
        </Toasts>
      </SessionProvider>
    </BrowserRouter>
  </StrictMode>,
);
