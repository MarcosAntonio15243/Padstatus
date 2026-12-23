'use client';
import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Reveal } from './Reveal';
import { Shapes } from './Shapes';
import { SectionHead } from './Logo';
import { detectOS, type OS } from '@/lib/useOS';
import { FILES, LICENSE_READY, RELEASES_ALL, VERSION } from '@/lib/site';

type Pick = 'linux' | 'windows';
const SHAPES = [
  { k: 'tri', x: 110, y: 94, s: 56, c: 'var(--color-shape)', r: -14 },
  { k: 'circle', x: 1010, y: 96, s: 48, c: 'var(--color-shape)' },
  { k: 'square', x: 86, y: 362, s: 44, c: 'var(--color-shape)', r: 12 },
  { k: 'x', x: 1016, y: 376, s: 32, c: 'var(--color-shape)' },
  { k: 'circle', x: 220, y: 210, s: 18, c: '#0078d7' },
  { k: 'tri', x: 900, y: 248, s: 36, c: '#0078d7' },
  { k: 'square', x: 1073, y: 243, s: 26, c: '#e8930c', r: -10 },
  { k: 'x', x: 49, y: 209, s: 18, c: '#e8930c' },
] as const;
const APT = `sudo apt install ./padstatus_${VERSION}_amd64.deb`;
const MONITOR = <><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>;

// Copies to the clipboard and says so for a moment.
function useCopy(): [boolean, (text: string) => Promise<void>] {
  const [done, setDone] = useState(false);
  return [done, async (text) => {
    try { await navigator.clipboard.writeText(text); setDone(true); setTimeout(() => setDone(false), 1600); } catch {}
  }];
}

export function Download() {
  const [os, setOS] = useState<OS>('linux');
  const [pick, setPick] = useState<Pick | null>('linux');
  const [aptDone, copyApt] = useCopy();
  const [linkDone, copyLink] = useCopy();
  useEffect(() => {
    const d = detectOS();
    setOS(d);
    if (d === 'windows') setPick('windows');
    if (d === 'mobile') setPick(null);
  }, []);

  // Phone visitors (by system, not width): nothing pre-selected, and the button sends the link to their PC.
  const phone = os === 'mobile';
  const send = async () => {
    const url = `${location.origin}${location.pathname}#download`;
    if (navigator.share) {
      try { await navigator.share({ title: 'PadStatus', text: 'PadStatus, a desktop app for Linux and Windows', url }); } catch {}
    } else await copyLink(url);
  };

  const tabs: { id: Pick; label: string; icon: React.ReactNode }[] = [
    { id: 'linux', label: 'Linux', icon: <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden><path d="M12 2c-2.2 0-3.5 1.9-3.5 4.4 0 1.4-.5 2.4-1.4 3.6C5.9 11.6 5 13.4 5 15.3c0 1 .3 1.9.8 2.6-.6.4-1.3 1-1.3 1.8 0 1 1.2 1.6 2.6 1.9 1 .2 1.8.4 2.4.4.7 0 1.2-.3 1.6-.6h1.8c.4.3.9.6 1.6.6.6 0 1.4-.2 2.4-.4 1.4-.3 2.6-.9 2.6-1.9 0-.8-.7-1.4-1.3-1.8.5-.7.8-1.6.8-2.6 0-1.9-.9-3.7-2.1-5.3-.9-1.2-1.4-2.2-1.4-3.6C15.5 3.9 14.2 2 12 2z" /></svg> },
    // Neutral monitor icon, no brand logo.
    { id: 'windows', label: 'Windows', icon: <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{MONITOR}</svg> },
  ];
  const linux = pick === 'linux';
  const live = phone || pick !== null;
  const label = phone ? (linkDone ? 'Link copied' : 'Send to my PC') : linux ? 'Download for Linux' : 'Download for Windows';
  const note = 'relative max-w-full rounded-xl bg-surface/80 px-3 py-1.5 text-[.9rem] leading-[1.45] text-subtle backdrop-blur-sm md:text-[.92rem]';

  return (
    <section id="download" className="w-[calc(100%-32px)] max-w-[1120px] md:w-[calc(100%-64px)]">
      <Reveal className="relative mt-12 flex flex-col items-center gap-4 overflow-hidden rounded-3xl bg-surface px-4 py-[2.4rem] text-center shadow-[0_1px_2px_rgba(var(--sh),.05),0_30px_60px_-36px_rgba(var(--sh),.25),0_0_0_1px_rgba(var(--ring),.06)] md:mt-20 md:gap-[1.2rem] md:rounded-[32px] md:px-8 md:py-16">
        <svg className="absolute top-full left-1/2 -mt-[220px] -ml-[260px] size-[520px] max-w-none md:-mt-[420px] md:-ml-[500px] md:size-[1000px]" viewBox="0 0 1000 1000" fill="none" aria-hidden>
          <circle cx="500" cy="500" r="240" stroke="rgba(0,120,215,.08)" strokeWidth="1.5" />
          <circle cx="500" cy="500" r="330" stroke="rgba(0,120,215,.06)" strokeWidth="1.5" />
          <circle cx="500" cy="500" r="420" stroke="rgba(0,120,215,.05)" strokeWidth="1.5" />
          <g className="spin-slow" style={{ transformOrigin: '500px 500px', animationDirection: 'reverse' }}>
            <circle cx="500" cy="500" r="330" stroke="#0078d7" strokeWidth="4" strokeLinecap="round" strokeDasharray="560 1513" transform="rotate(-150 500 500)" opacity=".3" />
          </g>
        </svg>
        <Shapes list={[...SHAPES]} viewBox="0 0 1120 480" className="absolute inset-0 hidden size-full md:block" style={{ maskImage: 'radial-gradient(ellipse 42% 60% at 50% 50%, transparent 45%, #000 90%)' }} />

        {phone && (
          <span className="relative inline-flex items-center gap-[7px] rounded-full bg-brand-soft px-3 py-1.5 text-[13px] font-bold text-brand-ink">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>{MONITOR}</svg>
            A desktop app for Linux and Windows
          </span>
        )}
        <div className="relative"><SectionHead tag={phone ? undefined : 'Make it yours'} title="Get PadStatus" /></div>
        {/* Pending license: only say "free and open source" once the repository has one. */}
        <p className="relative m-0 text-[1rem] text-muted md:text-[1.1rem]">{LICENSE_READY ? 'Free and open source.' : 'Free to download.'}</p>

        {/* Platform tabs joined to the button; below 340 px they stack (tabs with names, then a wide button). */}
        <div className="sunken relative mt-1 flex w-full items-stretch gap-1.5 rounded-[17px] p-1.5 max-[339px]:flex-wrap md:mt-2.5 md:inline-flex md:w-auto md:rounded-[18px]" role="radiogroup" aria-label="Platform">
          {tabs.map((t) => (
            <button key={t.id} role="radio" aria-checked={pick === t.id} title={t.label} aria-label={t.label} onClick={() => setPick(t.id)}
              className={`relative flex size-[50px] flex-none cursor-pointer items-center justify-center gap-2 rounded-xl transition-colors max-[339px]:flex-1 md:size-[58px] md:rounded-[13px] ${pick === t.id ? 'text-brand' : 'text-muted hover:text-ink'}`}>
              {pick === t.id && <motion.span layoutId="platform" className="absolute inset-0 rounded-[inherit] bg-surface shadow-[0_1px_3px_rgba(var(--sh),.14),0_0_0_1px_rgba(var(--ring),.05)]" transition={{ type: 'spring', stiffness: 420, damping: 34 }} />}
              <span className="relative">{t.icon}</span>
              <span className="relative hidden text-sm font-bold max-[339px]:inline">{t.label}</span>
            </button>
          ))}
          {/* Fixed width from the tablet up: switching platforms never resizes the card. */}
          <a href={phone ? undefined : linux ? FILES.deb : FILES.windows} aria-disabled={!live} role={phone ? 'button' : undefined} tabIndex={phone ? 0 : undefined}
            onClick={phone ? send : undefined} onKeyDown={phone ? (e) => e.key === 'Enter' && send() : undefined}
            className={`relative flex min-h-[50px] min-w-0 flex-1 cursor-pointer items-center justify-center gap-2 overflow-hidden rounded-xl text-[15px] font-bold whitespace-nowrap transition-colors max-[339px]:basis-full md:w-[260px] md:flex-none md:rounded-[13px] md:text-[17px] ${live ? 'btn-primary hover:bg-brand-dark' : 'cursor-not-allowed bg-off text-subtle'}`}>
            {phone && <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7M16 6l-4-4-4 4M12 2v13" /></svg>}
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.span key={label} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -10 }} transition={{ duration: 0.22 }}>{label}</motion.span>
            </AnimatePresence>
          </a>
        </div>

        {/* All states share one grid cell, so the card keeps the height of the tallest. */}
        <div className="relative grid w-full grid-cols-[minmax(0,1fr)]">
          <motion.div className="col-start-1 row-start-1 flex w-full flex-col items-center gap-4 md:gap-[1.2rem]" aria-hidden={!linux} inert={!linux}
            initial={false} animate={{ opacity: linux ? 1 : 0, y: linux ? 0 : -8 }} transition={{ duration: 0.25 }}>
            <span className={note}>v{VERSION} · .deb for Ubuntu, Debian and Mint · <a href={FILES.rpm} className="font-semibold text-brand hover:underline">.rpm for Fedora</a> · <a href={FILES.appimage} className="font-semibold text-brand hover:underline">AppImage for the rest</a></span>
            {/* The command scrolls sideways; the copy button stays on the right. */}
            <div className="flex w-full max-w-[460px] items-center gap-1 rounded-xl bg-tint py-[3px] pr-[3px] pl-3 shadow-[inset_0_1px_3px_rgba(var(--sh),.08)]">
              <code className="min-w-0 flex-1 overflow-x-auto py-2 text-left font-mono text-[.85rem] whitespace-nowrap [mask-image:linear-gradient(90deg,#000_85%,transparent_100%)] md:text-[.9rem]">{APT}</code>
              <button className="raised flex size-11 flex-none cursor-pointer items-center justify-center rounded-[9px] text-muted hover:text-brand" aria-label={aptDone ? 'Copied' : 'Copy command'} onClick={() => copyApt(APT)}>
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                  {aptDone ? <path d="M5 12l5 5L20 7" /> : <><rect x="9" y="9" width="11" height="11" rx="2" /><path d="M5 15V5a2 2 0 0 1 2-2h8" /></>}
                </svg>
              </button>
            </div>
          </motion.div>
          <motion.div className="col-start-1 row-start-1 flex w-full flex-col items-center" aria-hidden={pick !== 'windows'} inert={pick !== 'windows'}
            initial={false} animate={{ opacity: pick === 'windows' ? 1 : 0, y: pick === 'windows' ? 0 : 8 }} transition={{ duration: 0.25 }}>
            <span className={note}>v{VERSION} · installer for Windows 10 and 11, no administrator needed. Updates arrive inside the app.</span>
          </motion.div>
          {phone && (
            <motion.div className="col-start-1 row-start-1 flex w-full flex-col items-center" aria-hidden={pick !== null} inert={pick !== null}
              initial={false} animate={{ opacity: pick === null ? 1 : 0 }} transition={{ duration: 0.25 }}>
              <span className={note}>Pick the system on your PC to see what you get, then send the link there.</span>
            </motion.div>
          )}
        </div>
        {os === 'other' && <span className="relative text-[.92rem] font-semibold text-warn">Not available for your system yet.</span>}
        <a href={RELEASES_ALL} className="relative text-[.9rem] leading-[44px] font-semibold text-brand underline-offset-4 hover:underline md:text-[.88rem] md:leading-normal md:text-subtle md:hover:text-brand">{os === 'other' || phone ? 'See all downloads' : 'Other platforms'}</a>
      </Reveal>
    </section>
  );
}
