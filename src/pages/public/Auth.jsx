import { useEffect, useMemo, useState } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { Field, Form, Button } from "../../ui/kit.jsx";
import { Logo } from "../../ui/Icon.jsx";
import RecoveryCode from "../../ui/RecoveryCode.jsx";
import OfficeView from "../../three/OfficeView.jsx";
import { FLOOR } from "./illustration.js";

// A form beside the office, which keeps coming to life behind it.
function AuthShell({ title, lead, children, foot }) {
  const { problem } = useSession();
  const [step, setStep] = useState(0);
  useEffect(() => {
    const id = setInterval(() => !document.hidden && setStep((s) => s + 1), 2600);
    return () => clearInterval(id);
  }, []);
  const people = useMemo(() => FLOOR.map((p, i) => ({ ...p, state: (i * 7 + step * 3) % 13 === 0 ? "break" : (i + step) % 17 === 0 ? "out" : "in" })), [step]);
  const wide = matchMedia("(min-width: 900px)").matches;
  return (
    <div className="auth">
      <main className="auth-form">
        <Link to="/" className="brand"><Logo /> Floorline</Link>
        <div className="auth-box">
          <h1>{title}</h1>
          {lead && <p className="muted">{lead}</p>}
          {problem && <p className="form-error" role="alert">{problem.message}</p>}
          {children}
        </div>
        <p className="auth-foot">{foot}</p>
      </main>
      {wide && <aside className="auth-art" aria-hidden="true"><OfficeView people={people} night interactive={false} companyName="Floorline" /></aside>}
    </div>
  );
}

const Password = ({ label = "Password", name = "password", autoComplete = "current-password", hint }) => {
  const [show, setShow] = useState(false);
  return (
    <Field label={label} hint={hint}>
      <span className="with-button">
        <input name={name} type={show ? "text" : "password"} autoComplete={autoComplete} minLength={8} required />
        <button type="button" onClick={() => setShow(!show)} aria-pressed={show}>{show ? "Hide" : "Show"}</button>
      </span>
    </Field>
  );
};

// Signing in waits until the person has seen their new code, because it is shown only once.
function SaveCode({ data, onDone }) {
  return (
    <AuthShell title="Save your recovery code">
      <RecoveryCode code={data.recoveryCode} />
      <Button variant="primary block" onClick={() => onDone(data)}>I have saved it, continue</Button>
    </AuthShell>
  );
}

function useArrive() {
  const { signIn } = useSession();
  const navigate = useNavigate();
  const location = useLocation();
  return (data) => { signIn(data); navigate(location.state?.from || "/app", { replace: true }); };
}

export function SignIn() {
  const { user } = useSession();
  const arrive = useArrive();
  if (user) return <Navigate to="/app" replace />;
  return (
    <AuthShell title="Welcome back" lead="Sign in to your workspace." foot={<>New here? <Link to="/signup">Create a workspace</Link></>}>
      <Form block submit="Sign in" onSubmit={async (v) => arrive(await api("POST", "/signin", v))}>
        <Field label="Work email"><input name="email" type="email" autoComplete="username" required autoFocus /></Field>
        <Password />
        <Link to="/forgot" className="small-link">Forgot your password?</Link>
      </Form>
    </AuthShell>
  );
}

export function SignUp() {
  const { user } = useSession();
  const arrive = useArrive();
  const [created, setCreated] = useState(null);
  if (user) return <Navigate to="/app" replace />;
  if (created) return <SaveCode data={created} onDone={arrive} />;
  return (
    <AuthShell title="Create your workspace" lead="You will be its owner. Add your team in the next step." foot={<>Already have an account? <Link to="/signin">Sign in</Link></>}>
      <Form block submit="Create workspace" onSubmit={async (v) => setCreated(await api("POST", "/signup", { ...v, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }))}>
        <Field label="Company name"><input name="company" autoComplete="organization" required minLength={2} maxLength={80} autoFocus /></Field>
        <Field label="Your name"><input name="name" autoComplete="name" required minLength={2} maxLength={80} /></Field>
        <Field label="Work email"><input name="email" type="email" autoComplete="username" required /></Field>
        <Password autoComplete="new-password" hint="At least 8 characters." />
      </Form>
    </AuthShell>
  );
}

export function Invite() {
  const { token } = useParams();
  const arrive = useArrive();
  const [invite, setInvite] = useState(null);
  const [error, setError] = useState("");
  const [joined, setJoined] = useState(null);
  useEffect(() => { api("GET", `/invite/${token}`).then(setInvite, (e) => setError(e.message)); }, [token]);
  if (joined) return <SaveCode data={joined} onDone={arrive} />;
  return (
    <AuthShell title={invite ? `Join ${invite.company}` : "Your invite"} lead={invite && `${invite.name}, choose a password for ${invite.email}.`} foot={<Link to="/signin">Go to sign in</Link>}>
      {error && <p className="form-error" role="alert">{error}</p>}
      {invite && (
        <Form block submit="Set password and sign in" onSubmit={async (v) => setJoined(await api("POST", `/invite/${token}`, v))}>
          <Password autoComplete="new-password" hint="At least 8 characters." />
        </Form>
      )}
      {!invite && !error && <p className="muted"><span className="spinner" /> Checking your link</p>}
    </AuthShell>
  );
}

export function Forgot() {
  const arrive = useArrive();
  const [done, setDone] = useState(null);
  if (done) return <SaveCode data={done} onDone={arrive} />;
  return (
    <AuthShell title="Reset your password" lead="Use the recovery code you saved when you set up your account." foot={<Link to="/signin">Back to sign in</Link>}>
      <Form block submit="Set new password and sign in" onSubmit={async (v) => setDone(await api("POST", "/reset", v))}>
        <Field label="Work email"><input name="email" type="email" autoComplete="username" required autoFocus /></Field>
        <Field label="Recovery code"><input name="code" autoComplete="off" spellCheck="false" required maxLength={40} /></Field>
        <Password label="New password" autoComplete="new-password" hint="At least 8 characters." />
      </Form>
      <p className="muted">No code? Ask a workspace admin to open your profile and choose <strong>Create sign-in link</strong>. No email is sent: they pass the link to you themselves.</p>
    </AuthShell>
  );
}

export function NotFound() {
  return (
    <div className="lost">
      <Logo size={40} />
      <h1>This desk is empty.</h1>
      <p>The page you asked for does not exist.</p>
      <Link className="btn primary" to="/">Back to the start</Link>
    </div>
  );
}
