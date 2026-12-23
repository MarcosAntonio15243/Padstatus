'use client';
import { useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { Reveal } from './Reveal';
import { Shapes } from './Shapes';
import { SectionHead } from './Logo';
import { ISSUES, LICENSE_READY } from '@/lib/site';

const QA = [
  // Pending license: "free and open source" only once the repository has one.
  { q: 'Is it free?', a: LICENSE_READY ? 'Yes. PadStatus is free and open source.' : 'Yes. PadStatus is free to download and use.' },
  { q: 'Does it need root?', a: 'No. Even Bluetooth pairing works from the app without root.' },
  { q: 'Does it work on Wayland?', a: 'Yes. The shortcut uses the desktop portal on KDE, GNOME 48+ and Hyprland; elsewhere you can bind a system shortcut.' },
  { q: 'Which controllers?', a: 'DualShock 4, DualSense and Xbox controllers. Other gamepads show up as generic, without a 3D model.' },
  { q: 'Where is my data?', a: 'Settings and battery history stay on your PC.' },
  { q: 'Does it work on Windows?', a: 'Yes. The Windows installer covers Windows 10 and 11 and does not need an administrator. Pairing stays in the Windows Bluetooth settings; PadStatus opens the right page.' },
];
const SHAPES = [
  { k: 'tri', x: 150, y: 180, s: 68, c: 'var(--color-shape)', r: -12 },
  { k: 'circle', x: 1290, y: 190, s: 60, c: 'var(--color-shape)' },
  { k: 'square', x: 124, y: 588, s: 56, c: 'var(--color-shape)', r: 14 },
  { k: 'x', x: 1270, y: 620, s: 40, c: 'var(--color-shape)' },
  { k: 'circle', x: 270, y: 380, s: 24, c: '#0078d7' },
  { k: 'tri', x: 1180, y: 425, s: 44, c: '#0078d7' },
  { k: 'square', x: 1347, y: 447, s: 34, c: '#e8930c', r: -10 },
  { k: 'x', x: 72, y: 312, s: 24, c: '#e8930c' },
  { k: 'circle', x: 220, y: 760, s: 44, c: 'var(--color-shape)' },
  { k: 'tri', x: 1120, y: 785, s: 52, c: 'var(--color-shape)', r: 18 },
  { k: 'dot', x: 1380, y: 80, s: 16, c: '' },
  { k: 'dot', x: 40, y: 840, s: 16, c: '' },
] as const;
// Phones: four small shapes at the edges, almost still.
const SHAPES_PHONE = [
  { k: 'tri', x: 26, y: 52, s: 28, c: 'var(--color-shape)', r: -12 },
  { k: 'circle', x: 350, y: 70, s: 24, c: 'var(--color-shape)' },
  { k: 'x', x: 337, y: 157, s: 14, c: '#e8930c' },
  { k: 'circle', x: 30, y: 170, s: 12, c: '#0078d7' },
] as const;

export function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="relative mt-8 flex w-full justify-center overflow-hidden py-14 md:mt-16 md:py-24">
      {/* Fixed height, pinned to the top: opening an answer grows the section but never moves the shapes. */}
      <Shapes list={[...SHAPES_PHONE]} viewBox="0 0 375 220" className="absolute inset-x-0 top-0 h-[220px] w-full md:hidden" />
      <div className="absolute inset-x-0 top-0 hidden h-[940px] md:block" style={{ maskImage: 'linear-gradient(180deg,transparent 0%,#000 35%,#000 80%,transparent 100%)' }}>
        <Shapes list={[...SHAPES]} viewBox="0 0 1440 900" className="absolute top-0 left-1/2 h-full w-[1440px] -translate-x-1/2" style={{ maskImage: 'radial-gradient(ellipse 46% 62% at 50% 50%, transparent 35%, #000 85%)' }} />
      </div>
      <div className="relative flex w-[calc(100%-40px)] max-w-[1120px] flex-col items-center gap-[1.8rem] md:w-[calc(100%-64px)] md:gap-[2.4rem]">
        <Reveal><SectionHead tag="FAQ" title="Frequently Asked Questions"><p className="m-0 text-[1rem] leading-[1.55] text-muted md:text-[1.1rem]">Quick answers about installing and using PadStatus.</p></SectionHead></Reveal>
        <div className="flex w-full max-w-[900px] flex-col gap-[.6rem] md:gap-[.7rem]">
          {QA.map((f, i) => {
            const on = open === i;
            return (
              <Reveal key={f.q} delay={i * 0.05} y={16}>
                <div className={`rounded-2xl bg-surface transition-shadow duration-300 ${on ? 'shadow-[0_1px_2px_rgba(var(--sh),.05),0_12px_28px_-14px_rgba(var(--sh),.25),0_0_0_1px_rgba(0,120,215,.25)]' : 'shadow-[0_1px_2px_rgba(var(--sh),.05),0_0_0_1px_rgba(var(--ring),.06)] hover:shadow-[0_1px_2px_rgba(var(--sh),.05),0_0_0_1px_rgba(var(--ring),.14)]'}`}>
                  <button className="flex min-h-14 w-full cursor-pointer items-center gap-[.8rem] py-3 pr-3 pl-4 text-left md:gap-4 md:px-[1.3rem] md:py-[1.15rem]" aria-expanded={on} onClick={() => setOpen(on ? -1 : i)}>
                    <span className="flex-1 text-[1rem] font-bold md:text-[1.02rem]">{f.q}</span>
                    <motion.span className="flex size-8 flex-none md:size-[30px] items-center justify-center rounded-[9px]" animate={{ rotate: on ? 45 : 0, backgroundColor: on ? 'var(--color-brand-soft)' : 'var(--color-base)', color: on ? 'var(--color-brand-text)' : 'var(--color-muted)' }} transition={{ duration: 0.25 }}>
                      <svg width="14" height="14" viewBox="0 0 14 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden><path d="M7 1v12M1 7h12" /></svg>
                    </motion.span>
                  </button>
                  <AnimatePresence initial={false}>
                    {on && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                        <p className="m-0 pr-4 pb-4 pl-4 text-[.94rem] md:px-[1.3rem] md:pr-[3.8rem] md:pb-[1.15rem] md:text-[.95rem] leading-[1.55] text-muted">{f.a}</p>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              </Reveal>
            );
          })}
        </div>
        <span className="text-[.92rem] text-subtle">Didn&apos;t find yours? <a href={ISSUES} className="inline-block leading-[44px] font-semibold text-brand hover:underline md:leading-normal">Ask on GitHub</a></span>
      </div>
    </section>
  );
}
