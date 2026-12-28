export default function NotificationBanner({ messages = [], onDismiss }) {
    if (messages.length === 0) return null;
    return (
        <div className="stack-sm banners">
            {messages.map((msg) => (
                <div key={msg.id} className={`note ${msg.type}`}>
                    <span>{msg.text}</span>
                    {onDismiss && (
                        <button onClick={() => onDismiss(msg.id)} className="note-close" aria-label="Dismiss">×</button>
                    )}
                </div>
            ))}
        </div>
    );
}
