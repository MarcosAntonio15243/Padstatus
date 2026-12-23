'use client';
import { Fragment, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';
import { gsap } from 'gsap';
import { Logo, PadSilhouette } from './Logo';
import { ThemeButton, ThemeSegment, useTheme } from './Theme';
import { useOS } from '@/lib/useOS';
import { FILES, RELEASES_ALL, VERSION } from '@/lib/site';

// One ring set per breakpoint (5 / 7 / 9 rings), centred on the app window; a mask clears them behind the text.
const RING_SETS = [
  {
    className: 'md:hidden', w: 520, h: 860, cx: 260, cy: 640,
    rings: Array.from({ length: 5 }, (_, i) => ({ r: 110 + i * 62, c: `rgba(0,120,215,${(0.11 - i * 0.015).toFixed(3)})` })),
    arcs: [{ r: 240, w: 3.5, dash: '620 888', base: -200, c: '#0078d7', o: 0.55 }, { r: 300, w: 3, dash: '280 1605', base: -70, c: '#e8930c', o: 0.4 }],
    mask: 'radial-gradient(ellipse 200px 190px at 50% 250px, transparent 60%, #000 100%), linear-gradient(180deg, #000 75%, transparent 100%)',
  },
  {
    className: 'hidden md:block lg:hidden', w: 768, h: 960, cx: 384, cy: 860,
    rings: Array.from({ length: 7 }, (_, i) => ({ r: 150 + i * 70, c: `rgba(0,120,215,${(0.1 - i * 0.011).toFixed(3)})` })),
    arcs: [{ r: 360, w: 4, dash: '930 2262', base: -200, c: '#0078d7', o: 0.55 }, { r: 500, w: 3.5, dash: '460 2682', base: -60, c: '#e8930c', o: 0.4 }],
    mask: 'radial-gradient(ellipse 330px 200px at 50% 250px, transparent 55%, #000 100%), linear-gradient(180deg, #000 70%, transparent 100%)',
  },
  {
    className: 'hidden lg:block', w: 1440, h: 900, cx: 720, cy: 820,
    rings: Array.from({ length: 9 }, (_, i) => ({ r: 200 + i * 90, c: `rgba(0,120,215,${(0.1 - i * 0.009).toFixed(3)})` })),
    arcs: [{ r: 470, w: 5, dash: '1210 2953', base: -200, c: '#0078d7', o: 0.55 }, { r: 650, w: 4, dash: '600 4084', base: -60, c: '#e8930c', o: 0.4 }],
    mask: 'radial-gradient(ellipse 560px 250px at 50% 290px, transparent 55%, #000 100%), linear-gradient(180deg, #000 62%, transparent 100%)',
  },
];
const CARDS = [
  { name: 'DualSense', pct: 60, body: '#ffffff', edge: '#c9ced8', stick: '#2b2f37' },
  { name: 'Xbox controller', pct: 10, body: '#3a3f48', edge: '#262a31', stick: '#1c1f25' },
];
const LINKS = [['How it works', '#how-it-works'], ['In use', '#in-use'], ['Compatibility', '#compatibility'], ['Download', '#download'], ['FAQ', '#faq']];
const ease = [0.22, 1, 0.36, 1] as const;

// Transparent over the hero; once the page scrolls it stays on top with a white background.
// Phones get the logo and a 44 px menu button; the sheet under the header holds the links and Download.
function Nav() {
  const [stuck, setStuck] = useState(false);
  const [menu, setMenu] = useState(false);
  const theme = useTheme();
  useEffect(() => {
    const on = () => setStuck(scrollY > 24);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  const close = () => setMenu(false);
  return (
    <header className={`fixed inset-x-0 top-0 z-50 transition-[background-color,box-shadow] duration-300 ${stuck || menu ? 'bg-surface/95 shadow-[0_1px_0_rgba(var(--sh),.07),0_8px_24px_-16px_rgba(var(--sh),.25)] backdrop-blur-md' : 'bg-transparent'}`}>
      <nav className="mx-auto flex h-16 max-w-[1440px] items-center justify-between px-5 md:h-[84px] md:px-8 xl:px-[120px]">
        <a href="#top" aria-label="PadStatus, back to top" onClick={close}><Logo /></a>
        <div className="hidden gap-6 text-[15px] font-semibold text-muted md:flex lg:gap-9">
          {LINKS.map(([t, h]) => <a key={t} href={h} className="flex h-11 items-center transition-colors hover:text-brand">{t}</a>)}
        </div>
        <div className="hidden items-center gap-3 md:flex">
          <ThemeButton {...theme} />
          <a href="#download" className="flex h-11 items-center rounded-[10px] bg-brand px-5 text-[15px] font-bold text-white shadow-[0_2px_6px_rgba(0,120,215,.3),inset_0_1px_0_rgba(255,255,255,.25)] transition hover:bg-brand-dark">Download</a>
        </div>
        <button className={`flex size-11 cursor-pointer items-center justify-center rounded-xl md:hidden ${menu ? 'sunken' : 'raised'}`} aria-label="Menu" aria-expanded={menu} aria-controls="menu" onClick={() => setMenu(!menu)}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d={menu ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
        </button>
      </nav>
      <AnimatePresence>
        {menu && (
          <motion.div id="menu" className="absolute inset-x-3 top-16 flex flex-col rounded-[18px] bg-surface p-2 text-[1rem] font-bold shadow-[0_1px_2px_rgba(var(--sh),.06),0_24px_48px_-18px_rgba(var(--sh),.35),0_0_0_1px_rgba(var(--ring),.06)] md:hidden"
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.2 }}>
            {/* Download is the button below, not a link in the list. */}
            {LINKS.filter(([t]) => t !== 'Download').map(([t, h]) => <a key={t} href={h} onClick={close} className="px-3.5 leading-[48px]">{t}</a>)}
            <ThemeSegment {...theme} />
            <a href="#download" onClick={close} className="btn-primary mt-1.5 flex h-12 items-center justify-center rounded-xl">Download</a>
          </motion.div>
        )}
      </AnimatePresence>
    </header>
  );
}

export function Hero() {
  const root = useRef<HTMLElement>(null);
  const reduce = useReducedMotion();
  const os = useOS();

  // Rings: a fast spin when the page opens, easing in ~1.5 s into a slow, constant turn (opposite directions).
  useEffect(() => {
    const mm = gsap.matchMedia();
    mm.add('(prefers-reduced-motion: no-preference)', () => {
      root.current?.querySelectorAll<SVGCircleElement>('[data-arc]').forEach((el) => {
        const { base, dir, origin } = el.dataset;
        const b = Number(base), d = Number(dir), slow = d > 0 ? 70 : 95;
        gsap.fromTo(el, { rotation: b - d * 540, svgOrigin: origin }, {
          rotation: b, svgOrigin: origin, duration: 1.6, ease: 'power3.out',
          onComplete: () => { gsap.to(el, { rotation: `+=${d * 360}`, svgOrigin: origin, duration: slow, ease: 'none', repeat: -1 }); },
        });
      });
    });
    return () => mm.revert();
  }, []);

  // Light parallax of the floating cards with the mouse (not on phones).
  const mx = useMotionValue(0), my = useMotionValue(0);
  const sx = useSpring(mx, { stiffness: 60, damping: 18 }), sy = useSpring(my, { stiffness: 60, damping: 18 });
  const nearX = useTransform(sx, (v) => v * 14), nearY = useTransform(sy, (v) => v * 10);
  const farX = useTransform(sx, (v) => v * -8), farY = useTransform(sy, (v) => v * -6);
  const onMove = (e: React.MouseEvent) => {
    if (reduce || innerWidth < 768) return;
    mx.set(e.clientX / innerWidth - 0.5);
    my.set(e.clientY / innerHeight - 0.5);
  };

  const getIt = 'btn-primary flex h-[50px] items-center justify-center rounded-xl px-6 font-bold transition hover:-translate-y-0.5 md:h-12 lg:h-[52px]';
  return (
    <section ref={root} id="top" onMouseMove={onMove} className="relative flex w-full flex-col items-center overflow-hidden pt-[100px] pb-14 md:pt-[140px] lg:pt-[170px] lg:pb-5" style={{ background: 'linear-gradient(180deg,var(--color-surface) 0%,var(--color-hero-mid) 55%,var(--color-base) 100%)' }}>
      {RING_SETS.map((s) => (
        <svg key={s.w} className={`absolute top-0 left-1/2 max-w-none -translate-x-1/2 ${s.className}`} width={s.w} height={s.h} viewBox={`0 0 ${s.w} ${s.h}`} fill="none" aria-hidden
          style={{ maskImage: s.mask, maskComposite: 'intersect', WebkitMaskComposite: 'source-in' }}>
          {s.rings.map((r) => <circle key={r.r} cx={s.cx} cy={s.cy} r={r.r} stroke={r.c} strokeWidth="1.5" />)}
          {s.arcs.map((a, i) => (
            <circle key={a.r} data-arc data-base={a.base} data-dir={i ? -1 : 1} data-origin={`${s.cx} ${s.cy}`} cx={s.cx} cy={s.cy} r={a.r} stroke={a.c} strokeWidth={a.w} strokeLinecap="round" strokeDasharray={a.dash} transform={`rotate(${a.base} ${s.cx} ${s.cy})`} opacity={a.o} />
          ))}
        </svg>
      ))}

      <Nav />

      <div className="relative flex w-full flex-col items-center gap-3.5 px-5 text-center md:gap-[18px] md:px-8 lg:gap-5">
        <h1 className="m-0 max-w-[600px] text-[36px] leading-[1.05] font-extrabold tracking-[-0.03em] text-balance md:text-[56px] md:leading-[1.02] lg:max-w-none lg:text-[76px]">
          {/* one line each from the tablet up; on phones text-wrap: balance decides */}
          {['Your controllers,', 'always in sight.'].map((l, i) => (
            <Fragment key={l}>
              {i > 0 && ' '}
              <span className="inline-block overflow-hidden pb-1 align-top md:block">
                <motion.span className="inline-block" initial={{ y: '105%' }} animate={{ y: 0 }} transition={{ duration: 0.9, delay: 0.15 + i * 0.12, ease }}>{l}</motion.span>
              </span>
            </Fragment>
          ))}
        </h1>
        <motion.p className="m-0 max-w-[520px] text-[17px] leading-normal text-muted md:text-[19px] lg:max-w-[620px] lg:text-[21px]" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.45, ease }}>
          Battery, charging and connection for every gamepad on your PC, without missing a moment of play.
        </motion.p>
        <motion.div className="mt-1.5 flex w-full flex-col gap-2.5 md:mt-1 md:w-auto md:flex-row md:justify-center" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.8, delay: 0.6, ease }}>
          {/* Phones (by width) and phone visitors get the link to the download section, where they can send it to a PC. */}
          <a href="#download" className={`${getIt} ${os === 'mobile' ? '' : 'md:hidden'}`}>Get it for your PC</a>
          {os !== 'mobile' && (os === 'linux' || os === 'windows' ? (
            <a href={os === 'linux' ? FILES.deb : FILES.windows} className={`${getIt} hidden md:flex`}>{os === 'linux' ? 'Download for Linux' : 'Download for Windows'}</a>
          ) : (
            <span aria-disabled className="hidden h-12 cursor-not-allowed items-center rounded-xl bg-off px-6 font-bold text-subtle md:flex lg:h-[52px]">Not available for your system yet</span>
          ))}
          <a href="#how-it-works" className="raised flex h-[50px] items-center justify-center rounded-xl px-6 font-bold transition hover:-translate-y-0.5 md:h-12 lg:h-[52px]">See how it works</a>
        </motion.div>
        <motion.span className="rounded-full bg-surface/75 px-3 py-1 text-[13px] text-subtle backdrop-blur-sm md:text-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8, delay: 0.75 }}>
          <span className={os === 'mobile' ? '' : 'md:hidden'}>Desktop app for Linux and Windows</span>
          <span className={os === 'mobile' ? 'hidden' : 'hidden md:inline'}>
            {os === 'linux' && <>v{VERSION} · .deb, .rpm and AppImage · also for Windows</>}
            {os === 'windows' && <>v{VERSION} · for Windows 10 and 11 · also for Linux</>}
            {os === 'other' && <>Linux and Windows available now · <a href={RELEASES_ALL} className="font-semibold text-brand">See all downloads</a></>}
          </span>
        </motion.span>
      </div>

      {/* app window, Controllers screen; the notification and the pill hang off its edges, never over the text */}
      <motion.div className="relative mt-11 w-[calc(100%-40px)] md:mt-14 md:w-[640px] lg:w-[760px]"
        initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1, delay: 0.5, ease }}>
        <div className="flex gap-2.5 rounded-[20px] bg-base p-2.5 shadow-[0_0_0_1px_rgba(var(--ring),.08),0_40px_80px_-24px_rgba(var(--sh),.35)] md:h-[360px] md:rounded-[22px] lg:h-[420px]" aria-label="PadStatus, Controllers screen">
          <div className="hidden w-[140px] flex-col gap-[3px] rounded-2xl bg-panel px-2 py-3.5 text-[13px] shadow-[0_1px_2px_rgba(var(--sh),.04),0_0_0_1px_rgba(var(--ring),.07)] md:flex lg:w-[168px]">
            <span className="px-2 pb-2.5 text-sm font-extrabold">PadStatus</span>
            <span className="rounded-[10px] px-2.5 py-2 font-semibold text-muted">Home</span>
            <span className="raised flex justify-between rounded-[10px] px-2.5 py-2 font-bold">Controllers<span className="rounded-md bg-brand-soft px-1.5 text-[11px] font-extrabold text-brand">2</span></span>
            <span className="rounded-[10px] px-2.5 py-2 font-semibold text-muted">Help</span>
            <span className="rounded-[10px] px-2.5 py-2 font-semibold text-muted">Settings</span>
          </div>
          <div className="flex flex-1 flex-col gap-3 px-1.5 pt-2.5 pb-10 md:gap-3.5 md:px-2 md:py-3">
            <div className="flex items-end justify-between">
              <div className="flex flex-col gap-0.5"><span className="text-lg font-extrabold tracking-[-0.02em] md:text-xl lg:text-[21px]">Controllers</span><span className="text-[11px] text-subtle md:text-xs">2 connected</span></div>
              <span className="hidden rounded-[9px] bg-brand px-3.5 py-[7px] text-xs font-bold text-white md:inline">Pair controller</span>
            </div>
            <div className="grid grid-cols-2 gap-2 md:gap-2.5 lg:gap-3">
              {CARDS.map((c, i) => (
                <div key={c.name} className="flex flex-col gap-[7px] rounded-xl bg-surface p-[7px] shadow-[0_1px_2px_rgba(var(--sh),.05),0_4px_12px_rgba(var(--sh),.04),0_0_0_1px_rgba(var(--ring),.06)] md:gap-2.5 md:rounded-[14px] md:p-2.5">
                  <div className="relative flex h-[78px] items-center justify-center rounded-[9px] shadow-[inset_0_1px_3px_rgba(var(--sh),.08)] md:h-[100px] md:rounded-[10px] lg:h-28" style={{ background: 'linear-gradient(180deg,var(--color-tint),var(--color-tint2))' }}>
                    <PadSilhouette {...c} width={150} dpad className="h-auto w-[96px] md:w-[130px] lg:w-[150px]" />
                    <span className="absolute top-2 left-2 hidden items-center gap-1.5 rounded-[7px] bg-ok-bg px-2 py-[3px] text-[11px] font-bold text-ok md:inline-flex"><span className="size-1.5 rounded-full bg-ok" />Connected</span>
                  </div>
                  <div className="flex flex-col px-0.5 md:px-[3px]"><span className="text-xs font-extrabold md:text-sm">{c.name}</span><span className="hidden text-[11px] text-subtle md:block">Bluetooth</span></div>
                  <div className="flex items-center gap-1.5 px-0.5 md:gap-2 md:px-[3px]">
                    <div className="h-1.5 flex-1 rounded bg-well shadow-[inset_0_1px_3px_rgba(var(--sh),.1)] md:h-[7px]">
                      <motion.div className="h-full rounded bg-brand" initial={{ width: 0 }} animate={{ width: `${c.pct}%` }} transition={{ duration: 1.2, delay: 1.1 + i * 0.15, ease }} />
                    </div>
                    <span className="text-[11px] font-bold md:text-xs">{c.pct}%</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* system notification: bottom edge (phone), bottom-left corner (tablet), left of the window (desktop) */}
        <motion.div className="absolute inset-x-3.5 -bottom-[30px] md:right-auto md:-bottom-7 md:-left-9 lg:top-[250px] lg:bottom-auto lg:-left-[120px] xl:-left-[210px]" style={{ x: nearX, y: nearY }}>
          <motion.div className="flex gap-3 rounded-[15px] bg-surface px-[13px] py-[11px] shadow-[0_1px_2px_rgba(var(--sh),.05),0_24px_48px_-18px_rgba(var(--sh),.35),0_0_0_1px_rgba(var(--ring),.06)] md:w-[270px] md:rounded-2xl md:px-3.5 md:py-3 lg:w-[290px] lg:px-4 lg:py-3.5" initial={{ opacity: 0, y: 24, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ duration: 0.8, delay: 1.3, ease }}>
            <span className="flex size-[30px] flex-none items-center justify-center rounded-[10px] md:size-8 lg:size-[34px] lg:rounded-[11px]" style={{ background: 'linear-gradient(145deg,#3a9df0,#0078d7)' }}>
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M7 5h10a5 5 0 0 1 5 5v3a5 5 0 0 1-9 3h-2a5 5 0 0 1-9-3v-3a5 5 0 0 1 5-5z" /></svg>
            </span>
            <div className="flex flex-col gap-0.5 text-xs md:text-[13px]"><span className="hidden text-[11px] font-semibold text-subtle md:inline">PadStatus · now</span><span className="text-[13px] font-extrabold md:text-sm">Xbox controller at 10%</span><span className="text-muted">Charge it before your next match.</span></div>
          </motion.div>
        </motion.div>

        {/* status pills from the Details screen: top corner (phone, tablet), right of the window (desktop) */}
        <motion.div className="absolute -top-4 -right-1.5 flex flex-col items-start gap-2.5 md:-top-[18px] md:-right-7 lg:top-[60px] lg:-right-[110px] xl:-right-[200px]" style={{ x: farX, y: farY }}>
          <motion.span className="inline-flex items-center gap-1.5 rounded-[11px] bg-warn-bg px-3 py-[7px] text-[13px] font-bold text-warn shadow-[0_16px_32px_-14px_rgba(180,83,9,.35),0_0_0_1px_rgba(180,83,9,.08)] md:gap-2 md:rounded-xl md:px-3.5 md:py-2 md:text-sm lg:px-4 lg:py-[9px] lg:text-[15px]" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 1.45, ease }}>
            <svg width="15" height="15" viewBox="0 0 24 24" fill="#e8930c" aria-hidden><path d="M13 2L4 14h7l-1 8 9-12h-7z" /></svg>60% · Charging
          </motion.span>
          <motion.span className="ml-[34px] hidden rounded-xl bg-surface px-4 py-[9px] text-sm font-semibold text-muted shadow-[0_16px_32px_-14px_rgba(var(--sh),.3),0_0_0_1px_rgba(var(--ring),.06)] lg:inline" initial={{ opacity: 0, x: 24 }} animate={{ opacity: 1, x: 0 }} transition={{ duration: 0.8, delay: 1.6, ease }}>
            Bluetooth · 12 min ago
          </motion.span>
        </motion.div>
      </motion.div>
    </section>
  );
}
