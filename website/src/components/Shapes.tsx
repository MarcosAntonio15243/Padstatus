// Outline shapes (triangle, circle, square, X) in gray with touches of blue and orange, never in console colors.
// Each drifts a few pixels and tilts (see .float in globals.css).
type S = { k: 'tri' | 'circle' | 'square' | 'x' | 'dot'; x: number; y: number; s: number; c: string; r?: number };

function Shape({ k, x, y, s, c, r = 0 }: S) {
  const t = `rotate(${r} ${x} ${y})`;
  if (k === 'tri') return <path d={`M${x} ${y - s * 0.58}l${s / 2} ${s * 0.87}h${-s}z`} style={{ stroke: c }} transform={t} />;
  if (k === 'circle') return <circle cx={x} cy={y} r={s / 2} style={{ stroke: c }} />;
  if (k === 'dot') return <circle cx={x} cy={y} r={s / 2} style={{ fill: 'var(--color-dot)' }} stroke="none" />;
  if (k === 'square') return <rect x={x - s / 2} y={y - s / 2} width={s} height={s} rx={s / 7} style={{ stroke: c }} transform={t} />;
  return <path d={`M${x - s / 2} ${y - s / 2}l${s} ${s}M${x + s / 2} ${y - s / 2}l${-s} ${s}`} style={{ stroke: c }} />;
}

export function Shapes({ list, viewBox, className, style }: { list: S[]; viewBox: string; className?: string; style?: React.CSSProperties }) {
  return (
    <svg className={className} style={style} viewBox={viewBox} preserveAspectRatio="xMidYMid slice" fill="none" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      {list.map((sh, i) => (
        <g key={i} className="float" style={{ '--dur': `${8 + (i % 4) * 1.7}s`, '--delay': `${-i * 1.3}s`, '--dx': `${i % 2 ? -5 : 5}px`, '--dy': `${i % 3 ? -9 : 8}px`, '--rot': `${i % 2 ? -10 : 9}deg` } as React.CSSProperties}>
          <Shape {...sh} />
        </g>
      ))}
    </svg>
  );
}
