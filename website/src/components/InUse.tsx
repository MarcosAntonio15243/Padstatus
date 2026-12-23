'use client';
import { motion, type Variants } from 'motion/react';
import { Reveal } from './Reveal';
import { PadSilhouette, SectionHead } from './Logo';
import { IN_USE, IN_USE_NOTE } from '@/lib/site';

const ease = [0.22, 1, 0.36, 1] as const;
// Signal rings at the sides: 5 on tablet and desktop, 3 on phones.
const RINGS = [
  { r: 114, c: '#0078d7', o: 0.26 },
  { r: 180, c: '#0078d7', o: 0.22, wide: true },
  { r: 246, c: '#0078d7', o: 0.18 },
  { r: 313, c: '#e8930c', o: 0.35 },
  { r: 380, c: '#0078d7', o: 0.1, wide: true },
];
const card: Variants = { off: { opacity: 0, y: 32 }, on: (i: number) => ({ opacity: 1, y: 0, transition: { duration: 0.7, delay: i * 0.15, ease } }) };
const slide: Variants = { off: { opacity: 0, x: 40 }, on: { opacity: 1, x: 0, transition: { duration: 0.7, delay: 0.55, ease } } };
const drop: Variants = { off: { opacity: 0, y: -36 }, on: { opacity: 1, y: 0, transition: { type: 'spring', stiffness: 260, damping: 20, delay: 0.8 } } };
const shadow = 'shadow-[0_1px_2px_rgba(var(--sh),.06),0_18px_36px_-18px_rgba(var(--sh),.35),0_0_0_1px_rgba(var(--ring),.06)]';
const Icon = ({ d, className }: { d: string; className?: string }) => (
  <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);
const PAD = 'M7 5h10a5 5 0 0 1 5 5v3a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-3a5 5 0 0 1 5-5z';

function Signal({ side }: { side: 'left' | 'right' }) {
  const cx = side === 'left' ? 0 : 380;
  return (
    <svg className={`absolute w-[220px] md:w-[380px] ${side === 'left' ? 'top-1/2 left-0 -translate-y-1/2' : 'top-[18%] right-0 -translate-y-1/2'}`} viewBox="0 0 380 760" fill="none" aria-hidden
      style={{ maskImage: `linear-gradient(${side === 'left' ? 90 : 270}deg,#000 0,transparent 100%)` }}>
      {RINGS.map((r, i) => (
        <circle key={r.r} className={`ring-out ${r.wide ? 'hidden md:inline' : ''}`} style={{ transformOrigin: `${cx}px 380px`, animationDelay: `${i * 0.7}s` }}
          cx={cx} cy="380" r={r.r} stroke={r.c} strokeOpacity={r.o} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      ))}
    </svg>
  );
}

// 1 · Before you play: pairing card.
function Pairing() {
  return (
    <div className="flex size-full items-center justify-center shadow-[inset_0_-1px_0_rgba(var(--sh),.06)]" style={{ background: 'linear-gradient(180deg,var(--color-tint),var(--color-tint2))' }}>
      <div className={`flex w-4/5 max-w-[290px] flex-col gap-2.5 rounded-[14px] bg-surface p-3 ${shadow}`}>
        <div className="flex items-center justify-between"><span className="text-[13px] font-extrabold">Pair controller</span><Icon d="M7 7l10 10-5 5V2l5 5L7 17" className="text-brand" /></div>
        <div className="flex items-center gap-2.5 rounded-[10px] bg-tint p-2">
          <PadSilhouette body="#ffffff" edge="#c9ced8" stick="#2b2f37" width={44} />
          <div className="flex flex-1 flex-col"><span className="text-xs font-extrabold">DualSense</span><span className="text-[11px] font-semibold text-ok">Ready to pair</span></div>
          <span className="rounded-lg bg-brand px-3 py-1.5 text-xs font-bold text-white">Pair</span>
        </div>
        <div className="flex items-center gap-2 px-2 text-[11px] text-faint"><span className="size-1.5 rounded-full bg-shape" /><span className="size-1.5 rounded-full bg-dim" />Looking for more</div>
      </div>
    </div>
  );
}

// 2 · Mid-game: a drawn road at dusk, the overlay panel and the shortcut pill.
function Overlay() {
  return (
    <div className="relative size-full overflow-hidden" style={{ background: 'linear-gradient(180deg,#22304a 0%,#46507a 50%,#c9775a 85%,#e7a46b 100%)' }}>
      <svg className="absolute bottom-0 left-0 h-[55%] w-full" viewBox="0 0 400 130" preserveAspectRatio="none" fill="none" aria-hidden>
        <path d="M0 40l70-22 60 16 80-28 70 22 120-14v116H0z" fill="#2c2540" opacity=".85" />
        <path d="M150 130L190 40h20l40 90z" fill="#3b3550" />
        <path d="M200 46v12M200 70v18M200 100v26" stroke="#e7d9a8" strokeWidth="3" strokeLinecap="round" />
      </svg>
      <motion.div variants={slide} className="absolute top-3 right-3 flex w-[64%] max-w-[230px] flex-col gap-[7px] rounded-xl bg-surface/90 p-2.5 shadow-[0_18px_36px_-14px_rgba(0,0,0,.5)] backdrop-blur-[10px]">
        {[['DualSense', 60, '#0078d7'], ['Xbox controller', 10, '#c42b1c']].map(([n, p, c]) => (
          <div key={n} className="flex items-center gap-2 text-xs font-bold">
            <span className="flex-1">{n}</span>
            <span className="h-1.5 w-12 rounded-[3px] bg-well"><span className="block h-1.5 rounded-[3px]" style={{ width: `${p}%`, background: c as string }} /></span>
            <span className="w-7 text-right">{p}%</span>
          </div>
        ))}
      </motion.div>
      <span className="absolute bottom-3 left-3 inline-flex items-center gap-[7px] rounded-[10px] bg-surface/90 px-[11px] py-1.5 text-xs font-bold text-ink">
        <Icon d="M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8" className="size-3.5 text-brand" />Your shortcut
      </span>
    </div>
  );
}

// 3 · Between matches: a generic lobby and the 10% notification.
function Lobby() {
  const seats = [['#5b6a8c', '70%'], ['#6b5b8c', '60%']];
  return (
    <div className="relative size-full overflow-hidden" style={{ background: 'linear-gradient(160deg,#2a3348,#1c2130)' }}>
      <div className="absolute inset-x-3.5 top-3.5 flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <span className="text-[13px] font-extrabold tracking-[.06em] text-[#c9d1e0]">READY UP</span>
          <span className="rounded-lg bg-[rgba(232,147,12,.18)] px-[9px] py-1 text-[11px] font-bold text-[#f0b45a]">Next match in 0:30</span>
        </div>
        <div className="grid grid-cols-4 gap-2">
          {seats.map(([c, w]) => (
            <div key={c} className="flex flex-col items-center gap-1.5 rounded-[10px] bg-[#323c56] px-1.5 py-2">
              <span className="size-[26px] rounded-full" style={{ background: c }} /><span className="h-[5px] rounded-[3px] bg-[#8a93a8]" style={{ width: w }} /><span className="text-[9px] font-bold text-[#5fd08a]">READY</span>
            </div>
          ))}
          <div className="flex flex-col items-center gap-1.5 rounded-[10px] bg-[#323c56] px-1.5 py-2 shadow-[inset_0_0_0_1px_rgba(0,120,215,.6)]">
            <span className="size-[26px] rounded-full bg-[#3a9df0]" /><span className="text-[9px] font-extrabold text-white">YOU</span><span className="text-[9px] font-bold text-[#8a93a8]">…</span>
          </div>
          <div className="flex items-center justify-center rounded-[10px] bg-[rgba(50,60,86,.5)] px-1.5 py-2"><span className="size-[26px] rounded-full shadow-[inset_0_0_0_1.5px_#4a5675]" /></div>
        </div>
      </div>
      <motion.div variants={drop} className="absolute right-3 bottom-3.5 flex w-[74%] max-w-[270px] gap-2.5 rounded-[14px] bg-surface px-[13px] py-[11px] shadow-[0_22px_44px_-16px_rgba(0,0,0,.6),0_0_0_1px_rgba(var(--ring),.06)]">
        <span className="flex size-[30px] flex-none items-center justify-center rounded-[10px] text-white" style={{ background: 'linear-gradient(145deg,#3a9df0,#0078d7)' }}><Icon d={PAD} /></span>
        <div className="flex flex-col gap-px text-xs"><span className="text-[11px] font-semibold text-subtle">PadStatus · now</span><b className="text-[13px]">Xbox controller at 10%</b><span className="text-muted">Charge it before your next match.</span></div>
      </motion.div>
    </div>
  );
}

const PICTURES = [Pairing, Overlay, Lobby];

export function InUse() {
  return (
    <section id="in-use" className="relative mt-12 flex w-full justify-center overflow-hidden py-12 md:mt-20">
      <Signal side="left" />
      <Signal side="right" />
      <div className="relative flex w-[calc(100%-40px)] max-w-[1120px] flex-col items-center gap-[1.8rem] md:w-[calc(100%-64px)] md:gap-[2.2rem]">
        <Reveal><SectionHead tag="In use" title={<>What it looks like<br /><span className="text-faint">while you play.</span></>} /></Reveal>
        {/* desktop: 3 columns, picture on top; tablet: one card per row, picture on the left; phone: stacked */}
        <div className="grid w-full gap-5 lg:grid-cols-3 lg:gap-6">
          {IN_USE.map((m, i) => {
            const Picture = PICTURES[i];
            return (
              <motion.article key={m.step} custom={i} variants={card} initial="off" whileInView="on" viewport={{ once: true, margin: '0px 0px -12% 0px' }}
                className="flex flex-col overflow-hidden rounded-[22px] bg-surface shadow-[0_1px_2px_rgba(var(--sh),.05),0_20px_40px_-28px_rgba(var(--sh),.3),0_0_0_1px_rgba(var(--ring),.06)] md:flex-row lg:flex-col">
                <div className="relative h-[200px] flex-none md:h-auto md:min-h-[230px] md:w-[300px] lg:h-[230px] lg:w-auto" aria-hidden><Picture /></div>
                <div className="flex flex-col gap-1.5 px-[22px] pt-5 pb-6 md:justify-center">
                  <span className="inline-flex items-center gap-2 text-[13px] font-bold text-brand">
                    <span className="flex size-[22px] items-center justify-center rounded-[7px] bg-brand-soft text-xs font-extrabold">{i + 1}</span>{m.step}
                  </span>
                  <h3 className="m-0 text-[1.1rem] font-extrabold">{m.title}</h3>
                  <p className="m-0 text-[.95rem] leading-normal text-muted">{m.text}</p>
                </div>
              </motion.article>
            );
          })}
        </div>
        <Reveal><p className="m-0 mt-1.5 max-w-[34rem] text-center text-[1.05rem] leading-[1.55] text-muted md:text-[1.1rem]">{IN_USE_NOTE}</p></Reveal>
      </div>
    </section>
  );
}
