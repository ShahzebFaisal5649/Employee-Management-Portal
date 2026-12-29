// A split-flap read-out like a station board. Only the digits that change flip.
export default function FlipClock({ value }) {
  return (
    <div className="clock-time" role="timer" aria-label={value}>
      {value.split("").map((c, i) => (c === ":"
        ? <span key={i} className="colon" aria-hidden="true">:</span>
        : <span key={i} className="flap" aria-hidden="true"><b key={c}>{c}</b></span>))}
    </div>
  );
}
