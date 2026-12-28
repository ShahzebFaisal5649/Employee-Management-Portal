import { Link } from "react-router-dom";
import { api, useApi } from "../../lib/api.js";
import { ago } from "../../lib/format.js";
import { Button, Card, Empty, Load, PageHead } from "../../ui/kit.jsx";
import Icon from "../../ui/Icon.jsx";

export default function Notifications() {
  const state = useApi("/notifications");
  return (
    <>
      <PageHead title="Notifications" sub="The last sixty things that concerned you.">
        <Button icon="check" onClick={() => api("POST", "/notifications/read", {}).catch(() => {})}>Mark all read</Button>
      </PageHead>
      <Load state={state}>
        {({ notifications }) => (
          <Card>
            {!notifications.length && <Empty icon="bell" title="Nothing yet" />}
            <ul className="rows">
              {notifications.map((n) => (
                <li key={n.id} className={n.read_at ? "" : "unread"}>
                  <Icon name="bell" />
                  <div><strong>{n.link ? <Link to={n.link} onClick={() => api("POST", "/notifications/read", { id: n.id }).catch(() => {})}>{n.title}</Link> : n.title}</strong><span>{n.body}</span></div>
                  <time className="muted">{ago(n.created_at)}</time>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </Load>
    </>
  );
}
