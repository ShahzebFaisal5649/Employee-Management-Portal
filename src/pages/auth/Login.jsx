import { useState } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { loginUser, resetDemoData, HR_EMAIL, HR_PASSWORD, DEMO_EMPLOYEE_EMAIL, DEMO_EMPLOYEE_PASSWORD } from "../../services/db";
import useUserContext from "../../hooks/useUserContext";
import OfficeFloor from "../../components/OfficeFloor";

// Illustration only: the live floor inside the HR workspace uses real records.
const PREVIEW = ["in", "in", "break", "in", "leave", "in", "out", "in"].map((status, i) => ({
    id: i + 1, status, name: `Desk ${i + 1}`, department: "Sample floor", detail: "Sign in as HR to see the team.",
}));

const home = (user) => (user.role === "HR" ? "/hr/dashboard" : "/employee/dashboard");

export default function Login() {
    const navigate = useNavigate();
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [errorMsg, setErrorMsg] = useState("");
    const [info, setInfo] = useState("");
    const [selected, setSelected] = useState(null);
    const { currentUser, handleLoginSuccess } = useUserContext();

    if (currentUser) return <Navigate to={home(currentUser)} replace />;

    const signIn = async (mail, pass) => {
        setErrorMsg("");
        try {
            const result = await loginUser(mail, pass);
            if (!result.success) return setErrorMsg(result.message);
            handleLoginSuccess(result.user);
            navigate(home(result.user));
        } catch (error) {
            console.error("Login failed:", error);
            setErrorMsg("Sign in failed. Please try again.");
        }
    };

    return (
        <div className="login">
            <div className="login-form">
                <p className="brand">Team Portal</p>
                <h1>Attendance and leave, in one place.</h1>
                <p className="muted">Staff clock in and request leave. HR sees who is at their desk and decides requests.</p>

                <div className="demo-entry">
                    <button className="btn" onClick={() => signIn(HR_EMAIL, HR_PASSWORD)}>Open HR demo</button>
                    <button className="btn ghost" onClick={() => signIn(DEMO_EMPLOYEE_EMAIL, DEMO_EMPLOYEE_PASSWORD)}>Open employee demo</button>
                </div>

                <form onSubmit={(e) => { e.preventDefault(); signIn(email, password); }} className="stack-sm">
                    <h2>Or sign in</h2>
                    {errorMsg && <p className="note bad" role="alert">{errorMsg}</p>}
                    <label>Email address<input type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" /></label>
                    <label>Password<input type="password" required autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
                    <button type="submit" className="btn">Sign in</button>
                </form>

                <p className="muted fine">
                    Demo mode: invented sample data, saved only in this browser. This is not a secure production login.{" "}
                    <button className="link" onClick={() => resetDemoData().then(() => setInfo("Demo data restored."))}>Reset demo data</button>
                    {info && <span role="status"> {info}</span>}
                </p>
            </div>
            <div className="login-visual">
                <OfficeFloor people={PREVIEW} selected={selected} onSelect={setSelected} />
            </div>
        </div>
    );
}
