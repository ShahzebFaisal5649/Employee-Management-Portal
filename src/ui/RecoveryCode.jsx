export default function RecoveryCode({ code }) {
  return (
    <div className="recovery">
      <code>{code}</code>
      <p className="muted">If you forget your password, this code and your email set a new one. It works once and will not be shown again, so keep it somewhere safe.</p>
    </div>
  );
}
