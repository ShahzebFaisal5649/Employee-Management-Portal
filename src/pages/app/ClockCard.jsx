import { useEffect, useState } from "react";
import { api, useApi } from "../../lib/api.js";
import { useSession } from "../../lib/session.jsx";
import { fmtDay, fmtMinutes, fmtTime } from "../../lib/format.js";
import { workedMinutes, breakTotal } from "../../../shared/rules.js";
import { Button, Card, Form, Field, Load, useAct } from "../../ui/kit.jsx";
import FlipClock from "../../ui/FlipClock.jsx";

const clockFace = (ms) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0")).join(":");
};

export function useNow(active = true) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [active]);
  return now;
}

export default function ClockCard() {
  const { org } = useSession();
  const state = useApi("/clock", { poll: 60000 });
  const act = useAct();
  const [busy, setBusy] = useState("");
  const now = useNow(!!state.data?.open);

  const send = async (action, done) => {
    setBusy(action);
    await act(() => api("POST", "/clock", { action }), done);
    setBusy("");
  };

  return (
    <Load state={state} rows={3}>
      {({ today, open, stale, records }) => {
        const onBreak = open?.breaks.some((b) => !b.end_at);
        const todays = records.filter((r) => r.work_date === today || !r.clock_out);
        const done = todays.filter((r) => r.clock_out).reduce((t, r) => t + workedMinutes(r), 0);
        const worked = done + (open ? workedMinutes(open, now) : 0);
        const live = open ? worked * 60000 + (onBreak ? 0 : (now - Date.parse(open.clock_in)) % 60000) : worked * 60000;
        const pct = Math.min(100, (worked / org.standard_minutes) * 100);
        const taken = todays.reduce((t, r) => t + breakTotal(r, now), 0);
        return (
          <Card className={`clock ${open ? (onBreak ? "is-break" : "is-in") : ""}`}>
            <div className="card-head">
              <h2>{fmtDay(today, { weekday: "long", day: "numeric", month: "long" })}</h2>
              <span className="state"><i />{stale ? "Missed clock out" : open ? (onBreak ? "On a break" : "Working") : todays.length ? "Finished" : "Not clocked in"}</span>
            </div>
            {stale ? (
              <Form submit="Save finish time" onSubmit={async (v) => { await api("POST", "/clock", { action: "out", time: v.time }); }}>
                <p>You clocked in on {fmtDay(open.work_date)} at {fmtTime(open.clock_in, org.timezone)} and never clocked out. When did you finish?</p>
                <Field label="Finish time"><input type="time" name="time" required defaultValue={org.work_end} /></Field>
              </Form>
            ) : (
              <>
                <FlipClock value={clockFace(live)} />
                <div className="meter" role="img" aria-label={`${Math.round(pct)}% of a ${fmtMinutes(org.standard_minutes)} day`}><i style={{ width: `${pct}%` }} /></div>
                <dl className="clock-facts">
                  <div><dt>Clocked in</dt><dd>{todays.length ? fmtTime(todays.at(-1).clock_in, org.timezone) : "--:--"}</dd></div>
                  <div><dt>Breaks</dt><dd className={taken > org.break_limit ? "warn" : ""}>{taken} of {org.break_limit} min</dd></div>
                  <div><dt>Day target</dt><dd>{fmtMinutes(org.standard_minutes)}</dd></div>
                </dl>
                <div className="clock-actions">
                  {!open && <Button variant="primary lg" icon="play" busy={busy === "in"} onClick={() => send("in", "Clocked in. Have a good day.")}>Clock in</Button>}
                  {open && !onBreak && <Button variant="lg" icon="coffee" busy={busy === "break"} onClick={() => send("break", "Break started")}>Start break</Button>}
                  {open && onBreak && <Button variant="primary lg" icon="play" busy={busy === "resume"} onClick={() => send("resume", "Welcome back")}>End break</Button>}
                  {open && <Button variant={onBreak ? "lg" : "primary lg"} icon="stop" busy={busy === "out"} onClick={() => send("out", "Clocked out. See you next time.")}>Clock out</Button>}
                </div>
              </>
            )}
          </Card>
        );
      }}
    </Load>
  );
}
