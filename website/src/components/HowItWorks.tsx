'use client';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { Reveal } from './Reveal';
import { SectionHead } from './Logo';
import { useIsDark } from './Theme';
import { asset } from '@/lib/site';

// Side waves from the canvas: per wave, the four controls (C) and ends (E) of one 560-unit period.
const WAVES = [
  { C: [75.2, 103.4, 44.8, 16.6], E: [101.4, 80, 18.6, 40], c: '#0078d7', o: 0.3 },
  { C: [111.2, 117.6, 52.8, 46.4], E: [127.8, 86.5, 36.2, 77.5], c: '#0078d7', o: 0.27 },
  { C: [143.6, 127.4, 64.4, 80.6], E: [148.6, 92.6, 59.4, 115.4], c: '#0078d7', o: 0.25 },
  { C: [171.2, 134.4, 80.8, 117.6], E: [163.9, 100, 88.1, 152], c: '#0078d7', o: 0.22 },
  { C: [193.4, 140.4, 102.6, 155.6], E: [174.7, 110.6, 121.3, 185.4], c: '#e8930c', o: 0.35 },
  { C: [210, 147.3, 130, 192.7], E: [182.3, 125.7, 157.7, 214.3], c: '#0078d7', o: 0.17 },
  { C: [221.8, 157, 162.2, 227], E: [188.3, 146.1, 195.7, 237.9], c: '#0078d7', o: 0.15 },
  { C: [230, 170.9, 198, 257.1], E: [194.8, 172.2, 233.2, 255.8], c: '#0078d7', o: 0.12 },
  { C: [236.2, 190, 235.8, 282], E: [203.6, 203.3, 268.4, 268.7], c: '#0078d7', o: 0.1 },
];
// From y = -600 to 1920, so sliding down one period never shows an end.
function wavePath(C: number[], E: number[], mirror: boolean) {
  const x = (v: number) => (mirror ? 1440 - v : v).toFixed(1);
  let d = `M${x(E[3])} -600`;
  for (let k = -4; k <= 13; k++) { const m = ((k % 4) + 4) % 4; d += ` Q${x(C[m])} ${30 + 140 * k} ${x(E[m])} ${100 + 140 * k}`; }
  return d;
}

const FEATURES = [
  { title: 'Battery at a glance', text: 'Charge level, charging and connection for every controller.', icon: 'M3 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM21 10v4M6 9h7v6H6z' },
  { title: 'Without leaving the game', text: 'Check how your controllers are doing while you keep playing.', icon: 'M3 5h18v12H3zM13 8h5v3h-5zM9 21h6' },
  { title: 'Your own shortcut', text: 'The buttons or keys that feel right to you.', icon: 'M3 7h18v10H3zM7 11h.01M11 11h.01M15 11h.01M8 14h8' },
  { title: 'Warned in time', text: 'Know when one is running low, or done charging.', icon: 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0' },
];
const MORE = ['Battery history', 'Drift test', 'Bluetooth pairing', '3D models', 'Tray icon'];

export function HowItWorks() {
  const shot = useRef<HTMLImageElement>(null);
  // The print of the app follows the page's theme.
  const pic = useIsDark() ? '/shortcuts-dark' : '/shortcuts';
  const [full, setFull] = useState(false);
  useEffect(() => {
    if (!full) return;
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [full]);

  // The app screenshot rises and settles as the panel scrolls in (tablet and up; on phones it sits whole in its panel).
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference) and (min-width: 768px)', () => {
      gsap.fromTo(shot.current, { y: 90, scale: 0.94 }, {
        y: 0, scale: 1, ease: 'none',
        scrollTrigger: { trigger: shot.current, start: 'top bottom', end: 'top 35%', scrub: 0.6 },
      });
    });
    ScrollTrigger.refresh();
    return () => mm.revert();
  }, []);

  return (
    <section id="how-it-works" className="relative flex w-full justify-center">
      <svg
        className="absolute top-0 left-1/2 hidden h-full w-[1440px] max-w-none -translate-x-1/2 md:block" viewBox="0 0 1440 1250" preserveAspectRatio="none" fill="none" aria-hidden
        style={{
          maskImage: 'linear-gradient(90deg,#000 0,transparent 26%,transparent 74%,#000 100%), linear-gradient(180deg,transparent 0,#000 18%,#000 82%,transparent 100%)',
          maskComposite: 'intersect',
          WebkitMaskComposite: 'source-in',
        }}
      >
        {/* 9 waves per side on desktop; 5 fainter ones on tablet; none on phones */}
        <g className="waves md:opacity-55 lg:opacity-100">
          {WAVES.flatMap((w, i) => [false, true].map((m) => (
            <path key={`${i}${m}`} className={i % 2 ? 'hidden lg:inline' : undefined} d={wavePath(w.C, w.E, m)} stroke={w.c} strokeOpacity={w.o} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
          )))}
        </g>
      </svg>

      <div className="relative mt-12 flex w-[calc(100%-40px)] max-w-[1120px] flex-col items-center gap-[1.8rem] md:mt-20 md:w-[calc(100%-64px)] md:gap-[2.6rem]">
        <Reveal><SectionHead tag="How it works" title={<>Set it up once.<br /><span className="text-faint">Check in anytime.</span></>} /></Reveal>

        {/* goals: a list with the icon on the left (phone), 2x2 (tablet), 4 columns (desktop) */}
        <div id="features" className="grid w-full grid-cols-1 md:grid-cols-2 md:gap-y-6 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <motion.div
              key={f.title}
              className="flex gap-3.5 border-t border-line py-4 md:flex-col md:gap-[.9rem] md:border-t-0 md:border-l md:px-[1.6rem] md:pt-[.4rem]"
              initial="off" whileInView="on" viewport={{ once: true, margin: '0px 0px -15% 0px' }}
              variants={{ off: { opacity: 0, y: 24 }, on: { opacity: 1, y: 0, transition: { duration: 0.6, delay: i * 0.18 } } }}
            >
              <motion.span
                className="flex size-10 flex-none items-center justify-center rounded-xl"
                variants={{ off: { backgroundColor: 'var(--color-well)', scale: 0.85 }, on: { backgroundColor: 'var(--color-brand-soft)', scale: 1, transition: { duration: 0.5, delay: 0.25 + i * 0.18 } } }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#0078d7" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={f.icon} /></svg>
              </motion.span>
              <span className="flex flex-col gap-1 md:gap-[.9rem]">
                <span className="text-[1.02rem] font-extrabold md:text-[1.05rem]">{f.title}</span>
                <span className="text-[.95rem] leading-normal text-muted md:text-[.93rem]">{f.text}</span>
              </span>
            </motion.div>
          ))}
        </div>

        {/* the app's Shortcuts tab on a ring panel that fades into the page */}
        {/* phones: the whole screenshot inside the content, plus a button to open it full size */}
        <div className="relative h-[250px] w-full overflow-hidden rounded-[22px] md:h-[clamp(320px,55vw,640px)] md:rounded-b-none md:rounded-t-[32px]" style={{ background: 'linear-gradient(180deg,var(--color-brand-pale) 0%,var(--color-brand-soft) 45%,var(--color-base) 100%)' }}>
          <svg className="absolute top-0 left-1/2 -ml-[700px]" width="1400" height="640" viewBox="0 0 1400 640" fill="none" aria-hidden>
            <circle cx="700" cy="700" r="380" stroke="rgba(0,120,215,.12)" strokeWidth="1.5" />
            <circle cx="700" cy="700" r="500" stroke="rgba(0,120,215,.09)" strokeWidth="1.5" />
            <circle cx="700" cy="700" r="620" stroke="rgba(0,120,215,.07)" strokeWidth="1.5" />
            <g className="spin-slow" style={{ transformOrigin: '700px 700px' }}>
              <circle cx="700" cy="700" r="500" stroke="#0078d7" strokeWidth="4" strokeLinecap="round" strokeDasharray="700 2442" transform="rotate(-140 700 700)" opacity=".35" />
            </g>
          </svg>
          <picture>
            <source srcSet={asset(`${pic}.avif`)} type="image/avif" />
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img ref={shot} src={asset(`${pic}.webp`)} alt="PadStatus, Shortcuts tab of a DualSense" width={1600} height={1040} loading="lazy" decoding="async"
              className="absolute top-5 left-1/2 w-[calc(100%-28px)] -translate-x-1/2 rounded-[10px] md:top-14 md:w-[min(960px,calc(100%-32px))] md:rounded-[18px] shadow-[0_0_0_1px_rgba(var(--ring),.08),0_40px_80px_-30px_rgba(16,40,80,.4)]" />
          </picture>
          <div className="absolute inset-x-0 bottom-0 h-9 md:h-[140px]" style={{ background: 'linear-gradient(180deg,transparent,var(--color-base))' }} />
          <button className="raised absolute right-2.5 bottom-2.5 flex size-11 cursor-pointer items-center justify-center rounded-xl md:hidden" aria-label="View full screenshot" onClick={() => setFull(true)}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>
          </button>
        </div>
        <AnimatePresence>
          {full && (
            <motion.div className="fixed inset-0 z-[60] flex items-center justify-center bg-ink/80 p-3 backdrop-blur-sm" role="dialog" aria-modal aria-label="PadStatus, Shortcuts tab of a DualSense"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setFull(false)}>
              <picture>
                <source srcSet={asset(`${pic}.avif`)} type="image/avif" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={asset(`${pic}.webp`)} alt="PadStatus, Shortcuts tab of a DualSense" width={1600} height={1040} className="max-h-full w-full rounded-[10px] object-contain" />
              </picture>
              <button className="raised absolute top-3 right-3 flex size-11 cursor-pointer items-center justify-center rounded-xl" aria-label="Close" autoFocus onClick={() => setFull(false)}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </motion.div>
          )}
        </AnimatePresence>

        <Reveal className="flex md:-mt-5 flex-col items-center gap-[.7rem]">
          <span className="text-[.9rem] font-semibold text-subtle">And more</span>
          <div className="flex flex-wrap justify-center gap-2 text-[.9rem] font-bold text-muted">
            {MORE.map((m) => <span key={m} className="raised rounded-[9px] px-3 py-1.5">{m}</span>)}
          </div>
        </Reveal>
      </div>
    </section>
  );
}
