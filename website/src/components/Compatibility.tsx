'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Reveal } from './Reveal';
import { PadSilhouette, SectionHead } from './Logo';
import type { ShotKey } from './ModelShots';
import { asset } from '@/lib/site';

// The cards show still renders of the app's 3D models (public/shots, made by `npm run shots`).
// Rendering them live froze the page for a while (the DS4 alone is ~18 MB), so the 3D renderer only
// loads with ?render-models, which scripts/render-models.mjs opens to make the images.
const ModelShots = dynamic(() => import('./ModelShots'), { ssr: false });
declare global { interface Window { __shots?: Record<string, string> } }
const keepShot = (k: ShotKey, url: string) => { (window.__shots ??= {})[k] = url; };

type Look = { sub: string; body: string; edge: string; stick: string; shot?: ShotKey };
type Family = { name: string; looks: Look[] };
// Colors are plain descriptions, never official color names. A family with more than one look cycles through them.
const FAMILIES: Family[] = [
  { name: 'DualSense', looks: [
    { sub: 'White', body: '#ffffff', edge: '#c9ced8', stick: '#2b2f37', shot: 'ds5w' },
    { sub: 'Black', body: '#2a2d33', edge: '#1b1d21', stick: '#14161a', shot: 'ds5b' }] },
  { name: 'DualShock 4', looks: [
    { sub: 'Black', body: '#2f333b', edge: '#20232a', stick: '#16181d', shot: 'ds4' },
    { sub: 'White', body: '#f3f5f8', edge: '#c9ced8', stick: '#3a3f48', shot: 'ds4w' }] },
  { name: 'Switch Pro', looks: [{ sub: 'Black', body: '#26282d', edge: '#17181b', stick: '#3a3f48', shot: 'pro' }] },
  { name: 'Xbox', looks: [
    { sub: 'Black', body: '#3a3f48', edge: '#262a31', stick: '#1c1f25', shot: 'xb' },
    { sub: 'White', body: '#ffffff', edge: '#c9ced8', stick: '#3a3f48', shot: 'xw' }] },
  { name: 'Joy-Con', looks: [{ sub: 'Left and right', body: '#e8eef6', edge: '#c3cad6', stick: '#2b2f37', shot: 'jc' }] },
  { name: 'Generic', looks: [{ sub: 'Any gamepad', body: '#d9dde4', edge: '#b8bec9', stick: '#4a4f58', shot: 'gen' }] },
];
// Two sets per half, so one half is still wider than a very wide screen.
const ROW = [...FAMILIES, ...FAMILIES];

function Shot({ l, on }: { l: Look; on: boolean }) {
  const [loaded, setLoaded] = useState(false);
  // An image that finished before hydration never fires onLoad for React: check it on mount.
  const img = useRef<HTMLImageElement>(null);
  useEffect(() => { if (img.current?.complete && img.current.naturalWidth) setLoaded(true); }, []);
  return (
    <picture className="absolute inset-0 flex items-center justify-center">
      <source srcSet={asset(`/shots/${l.shot}.avif`)} type="image/avif" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img ref={img} src={asset(`/shots/${l.shot}.webp`)} alt="" width={600} height={400} loading="lazy" decoding="async" onLoad={() => setLoaded(true)}
        className={`h-[90px] w-[136px] object-contain md:h-[112px] md:w-[168px] lg:h-[134px] lg:w-[200px] transition-[opacity,scale] duration-700 ${loaded && on ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`} />
    </picture>
  );
}

function Card({ f, tick }: { f: Family; tick: number }) {
  const cur = tick % f.looks.length;
  return (
    <div className="raised-lg flex h-[160px] w-[190px] flex-none flex-col items-center justify-center gap-2.5 rounded-[20px] md:h-[196px] md:w-[236px] md:gap-3 md:rounded-[23px] lg:h-[230px] lg:w-[280px] lg:gap-3.5 lg:rounded-[26px]">
      <div className="relative flex h-[90px] w-[136px] items-center justify-center md:h-[112px] md:w-[168px] lg:h-[134px] lg:w-[200px]">
        {f.looks[0].shot ? f.looks.map((l, i) => <Shot key={i} l={l} on={i === cur} />)
          : <PadSilhouette {...f.looks[0]} className="h-auto w-[110px] md:w-[136px] lg:w-[160px]" />}
      </div>
      <div className="flex flex-col items-center"><span className="text-[.9rem] font-extrabold md:text-[.95rem] lg:text-[1rem]">{f.name}</span><span className="text-[.74rem] text-subtle lg:text-[.8rem]">{f.looks.map((l) => l.sub).join(' · ')}</span></div>
    </div>
  );
}

function Track({ tick }: { tick: number }) {
  return (
    <div className="marquee flex w-max gap-4 md:gap-5 lg:gap-6">
      {[...ROW, ...ROW].map((f, i) => <Card key={i} f={f} tick={tick} />)}
    </div>
  );
}

export function Compatibility() {
  const [render, setRender] = useState(false);
  useEffect(() => { if (location.search.includes('render-models')) setRender(true); }, []);

  // The tracks pause while off screen and while a finger holds them (the mouse pauses them on hover, in CSS).
  const wrap = useRef<HTMLDivElement>(null);
  const [held, setHeld] = useState(false);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting));
    if (wrap.current) io.observe(wrap.current);
    return () => io.disconnect();
  }, []);
  // Cards with two colors swap every few seconds, only while the row moves.
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (held || !seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = setInterval(() => setTick((v) => v + 1), 2800);
    return () => clearInterval(t);
  }, [held, seen]);
  const hold = (on: boolean) => (e: React.PointerEvent) => { if (e.pointerType !== 'mouse') setHeld(on); };

  return (
    <section id="compatibility" className="mt-12 flex w-full flex-col items-center gap-[1.8rem] md:mt-20 md:gap-[2.6rem]">
      <Reveal className="px-5"><SectionHead tag="Compatibility" title={<>Works with the controllers<br /><span className="text-faint">you already own.</span></>} /></Reveal>
      <Reveal className="w-full" y={0}>
        <div ref={wrap} className={`marquee-wrap w-full touch-pan-y overflow-hidden pt-2 pb-[18px] select-none [mask-image:linear-gradient(90deg,transparent_0,#000_8%,#000_92%,transparent_100%)] md:[mask-image:linear-gradient(90deg,transparent_0,#000_12%,#000_88%,transparent_100%)] lg:pt-2.5 lg:pb-6 ${held || !seen ? 'paused' : ''}`}
          onPointerDown={hold(true)} onPointerUp={hold(false)} onPointerCancel={hold(false)} onPointerLeave={hold(false)} onContextMenu={(e) => held && e.preventDefault()}>
          <Track tick={tick} />
        </div>
      </Reveal>
      <Reveal className="flex flex-col items-center gap-[.7rem] px-5 text-center">
        <div className="flex gap-2 text-[.95rem] font-bold">
          <span className="raised rounded-[10px] px-4 py-2">USB cable</span>
          <span className="raised rounded-[10px] px-4 py-2">Bluetooth</span>
        </div>
        <span className="text-[.92rem] text-subtle">Other gamepads work too, shown as a generic controller.</span>
      </Reveal>
      {render && <ModelShots onShot={keepShot} />}
    </section>
  );
}
