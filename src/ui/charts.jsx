import { useState } from "react";

export const SERIES = ["var(--c1)", "var(--c2)", "var(--c3)", "var(--c4)", "var(--c5)", "var(--c6)", "var(--c7)", "var(--c8)"];

const niceMax = (v) => {
  if (v <= 4) return 4;
  const step = 10 ** Math.floor(Math.log10(v / 4));
  const unit = [1, 2, 2.5, 5, 10].find((m) => m * step * 4 >= v) * step;
  return unit * 4;
};

// Single series columns with a recessive grid and a tooltip per column.
export function Columns({ data, label, format = (v) => v, height = 210, max: fixed }) {
  const [hover, setHover] = useState(null);
  const max = niceMax(Math.max(fixed || 0, ...data.map((d) => d.value), 1));
  const W = 640, H = height, left = 34, bottom = 26, top = 10;
  const slot = (W - left) / Math.max(1, data.length);
  const bar = Math.min(34, slot - 8);
  const y = (v) => top + (H - top - bottom) * (1 - v / max);
  return (
    <figure className="chart" onMouseLeave={() => setHover(null)}>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={label}>
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <line x1={left} x2={W} y1={y((max / 4) * i)} y2={y((max / 4) * i)} className="grid" />
            <text x={left - 6} y={y((max / 4) * i) + 3} textAnchor="end">{Math.round((max / 4) * i)}</text>
          </g>
        ))}
        {data.map((d, i) => {
          const x = left + slot * i + (slot - bar) / 2;
          const h = Math.max(0, y(0) - y(d.value));
          const r = Math.min(4, h);
          return (
            <g key={d.key} onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={0} aria-label={`${d.label}: ${format(d.value)}`}>
              <rect x={left + slot * i} y={top} width={slot} height={H - top - bottom} fill="transparent" />
              <path className="bar" style={{ animationDelay: `${i * 35}ms`, opacity: hover == null || hover === i ? 1 : 0.45 }}
                d={`M${x} ${y(0)}v${-(h - r)}q0 ${-r} ${r} ${-r}h${bar - 2 * r}q${r} 0 ${r} ${r}v${h - r}z`} />
              {(data.length <= 14 || i % 2 === 0) && <text x={x + bar / 2} y={H - 8} textAnchor="middle">{d.short}</text>}
            </g>
          );
        })}
      </svg>
      {hover != null && data[hover] && (
        <div className="tip" style={{ left: `${((left + slot * hover + slot / 2) / W) * 100}%`, top: `${(y(data[hover].value) / H) * 100}%` }}>
          <b>{format(data[hover].value)}</b><span>{data[hover].label}</span>
        </div>
      )}
    </figure>
  );
}

// Horizontal bars with direct value labels.
export function Bars({ data, format = (v) => v }) {
  const max = Math.max(1, ...data.map((d) => d.value));
  return (
    <ul className="hbars">
      {data.map((d, i) => (
        <li key={d.label}>
          <span>{d.label}</span>
          <div><i style={{ width: `${(d.value / max) * 100}%`, animationDelay: `${i * 60}ms` }} /></div>
          <b className="num">{format(d.value)}</b>
        </li>
      ))}
    </ul>
  );
}

export function Donut({ data, unit }) {
  const [hover, setHover] = useState(null);
  const total = data.reduce((t, d) => t + d.value, 0);
  const R = 56, C = 2 * Math.PI * R;
  let offset = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={data.map((d) => `${d.label} ${d.value} ${unit}`).join(", ")}>
        <circle cx="70" cy="70" r={R} className="track" />
        {total > 0 && data.map((d, i) => {
          if (!d.value) return null;
          const len = (d.value / total) * C;
          const el = <circle key={d.label} cx="70" cy="70" r={R} stroke={SERIES[i % 8]} strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-offset}
            transform="rotate(-90 70 70)" className="arc" style={{ opacity: hover == null || hover === i ? 1 : 0.35 }} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} />;
          offset += len;
          return el;
        })}
        <text x="70" y="72" textAnchor="middle" className="total">{hover == null ? total : data[hover].value}</text>
        <text x="70" y="90" textAnchor="middle">{unit}</text>
      </svg>
      <ul className="legend">
        {data.map((d, i) => (
          <li key={d.label} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
            <i style={{ background: SERIES[i % 8] }} />{d.label}<b className="num">{d.value}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}
