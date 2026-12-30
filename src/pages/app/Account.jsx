import { useState } from "react";
import { api } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { ROLE } from "../../lib/format.js";
import { Button, Card, Field, Form, PageHead, useToast } from "../../ui/kit.jsx";
import RecoveryCode from "../../ui/RecoveryCode.jsx";

export default function Account() {
  const { user, theme, toggleTheme, refresh } = useSession();
  const toast = useToast();
  const [code, setCode] = useState("");
  return (
    <>
      <PageHead title="Your account" sub={`${user.email}, ${ROLE[user.role]}`} />
      <div className="grid-two">
        <Card title="Profile">
          <Form submit="Save profile" onSubmit={async (v) => { await api("PATCH", "/profile", v); await refresh(); toast("Profile saved"); }}>
            <Field label="Name"><input name="name" defaultValue={user.name} required minLength={2} /></Field>
            <Field label="Phone"><input name="phone" defaultValue={user.phone} maxLength={40} autoComplete="tel" /></Field>
            <Field label="Location"><input name="location" defaultValue={user.location} maxLength={80} /></Field>
          </Form>
        </Card>
        <Card title="Password">
          <Form submit="Change password" onSubmit={async (v, f) => {
            if (v.next !== v.again) throw new Error("The new passwords do not match.");
            await api("POST", "/password", v);
            f.reset();
            toast("Password changed. Other devices were signed out.");
          }}>
            <Field label="Current password"><input type="password" name="current" required autoComplete="current-password" /></Field>
            <Field label="New password"><input type="password" name="next" required minLength={8} autoComplete="new-password" /></Field>
            <Field label="Repeat new password"><input type="password" name="again" required minLength={8} autoComplete="new-password" /></Field>
          </Form>
        </Card>
        <Card title="Recovery code">
          {code ? <RecoveryCode code={code} /> : (
            <p className={user.has_recovery ? "muted" : "notice bad"}>
              {user.has_recovery ? "You have a recovery code. Creating a new one stops the old one working." : "You have no recovery code yet. Create one so you can reset a forgotten password yourself."}
            </p>
          )}
          <Form submit="Create new code" onSubmit={async (v, f) => {
            const { recoveryCode } = await api("POST", "/recovery-code", v);
            setCode(recoveryCode);
            f.reset();
            await refresh();
          }}>
            <Field label="Your password"><input type="password" name="current" required autoComplete="current-password" /></Field>
          </Form>
        </Card>
        <Card title="Appearance">
          <p className="muted">Currently using the {theme} theme on this device.</p>
          <Button icon={theme === "dark" ? "sun" : "moon"} onClick={toggleTheme}>Switch to {theme === "dark" ? "light" : "dark"}</Button>
        </Card>
      </div>
    </>
  );
}
