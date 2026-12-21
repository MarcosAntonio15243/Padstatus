export function LogoMark({ size = 34 }: { size?: number }) {
  return (
    <span
      className="flex flex-none items-center justify-center"
      style={{ width: size, height: size, borderRadius: size / 3.1, background: 'linear-gradient(145deg,#3a9df0,#0078d7)', boxShadow: '0 2px 6px rgba(0,120,215,.35), inset 0 1px 0 rgba(255,255,255,.35)' }}
    >
      <svg width={size * 0.59} height={size * 0.59} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M7 5h10a5 5 0 0 1 5 5v3a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-3a5 5 0 0 1 5-5z" />
        <path d="M7 10v3M5.5 11.5h3" />
        <circle cx="16" cy="10.5" r="0.6" />
        <circle cx="17.5" cy="12.5" r="0.6" />
      </svg>
    </span>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="text-[19px] font-extrabold tracking-[-0.01em]">PadStatus</span>
    </span>
  );
}

// Neutral gamepad silhouette (no brand shape), used until the 3D renders arrive and for brands without a model.
export function PadSilhouette({ body, edge, stick, width = 120, dpad = false, className }: { body: string; edge: string; stick: string; width?: number; dpad?: boolean; className?: string }) {
  return (
    <svg className={className} width={width} height={width * 0.66} viewBox="0 0 400 264" fill="none" style={{ filter: 'drop-shadow(0 8px 10px rgba(16,24,40,.16))' }} aria-hidden>
      <path d="M118 40h164c48 0 78 28 90 80l20 86c8 34-22 58-50 40l-40-36H98l-40 36c-28 18-58-6-50-40l20-86c12-52 42-80 90-80z" fill={body} stroke={edge} strokeWidth={dpad ? 2 : 3} />
      <circle cx="150" cy="168" r="27" fill={stick} />
      <circle cx="250" cy="168" r="27" fill={stick} />
      {dpad && <path d="M94 98h14v-14h14v14h14v14h-14v14h-14v-14H94z" fill="#b9bfca" />}
    </svg>
  );
}

export function SectionHead({ tag, title, sub, children }: { tag?: string; title: React.ReactNode; sub?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-[1.1rem] text-center">
      {tag && <span className="tag">{tag}</span>}
      <h2 className="m-0 text-[clamp(2.1rem,5vw,3rem)] leading-[1.05] font-extrabold tracking-[-0.025em]">{title}</h2>
      {sub && <span className="text-faint">{sub}</span>}
      {children}
    </div>
  );
}
