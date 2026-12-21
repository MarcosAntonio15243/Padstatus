'use client';
import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';

// Light, dark or the system's. The inline script in layout.tsx applies it before the first paint;
// this keeps it in sync after a pick and, on System, while the system changes.
export type Pick = 'light' | 'dark' | 'system';
const KEY = 'theme';

const SUN = 'M12 2.5v2M12 19.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4L6 18M18 6l1.4-1.4M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0z';
const MOON = 'M20.5 14.2A8.5 8.5 0 1 1 9.8 3.5a6.6 6.6 0 0 0 10.7 10.7z';
const SCREEN = 'M3 4h18v12H3zM8 20h8M12 16v4';
const OPTIONS: [Pick, string, string][] = [['light', 'Light', SUN], ['dark', 'Dark', MOON], ['system', 'System', SCREEN]];

const Icon = ({ d, size = 18 }: { d: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d={d} /></svg>
);

export function useTheme() {
  const [pick, setPick] = useState<Pick>('system');
  const [dark, setDark] = useState(false);
  useEffect(() => {
    try { const t = localStorage.getItem(KEY); if (t === 'light' || t === 'dark') setPick(t); } catch {}
  }, []);
  useEffect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const d = pick === 'dark' || (pick === 'system' && mq.matches);
      document.documentElement.classList.toggle('dark', d);
      setDark(d);
    };
    apply();
    if (pick !== 'system') return;
    mq.addEventListener('change', apply);
    return () => mq.removeEventListener('change', apply);
  }, [pick]);
  const choose = (p: Pick) => {
    setPick(p);
    try { if (p === 'system') localStorage.removeItem(KEY); else localStorage.setItem(KEY, p); } catch {}
  };
  return { pick, dark, choose };
}

// Whether the page is dark right now, for pictures that come in a light and a dark version.
export function useIsDark() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const html = document.documentElement;
    const read = () => setDark(html.classList.contains('dark'));
    read();
    const mo = new MutationObserver(read);
    mo.observe(html, { attributes: true, attributeFilter: ['class'] });
    return () => mo.disconnect();
  }, []);
  return dark;
}

// Header button: shows the theme in use and opens a menu with the three choices.
export function ThemeButton({ pick, dark, choose }: ReturnType<typeof useTheme>) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('pointerdown', out);
    addEventListener('keydown', esc);
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div ref={box} className="relative hidden md:block">
      <button className={`flex size-11 cursor-pointer items-center justify-center rounded-[10px] text-muted transition-colors hover:text-ink ${open ? 'sunken' : 'raised'}`}
        aria-label="Theme" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon d={dark ? MOON : SUN} />
      </button>
      <AnimatePresence>
        {open && (
          <motion.div role="menu" className="absolute top-[52px] right-0 flex w-[190px] flex-col gap-0.5 rounded-[14px] bg-surface p-1.5 shadow-[0_24px_48px_-16px_rgba(var(--sh),.35),0_0_0_1px_rgba(var(--ring),.08)]"
            initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.16 }}>
            {OPTIONS.map(([k, label, d]) => (
              <button key={k} role="menuitemradio" aria-checked={pick === k} onClick={() => { choose(k); setOpen(false); }}
                className={`flex h-10 cursor-pointer items-center gap-2.5 rounded-[9px] px-2.5 text-left text-sm font-bold transition-colors ${pick === k ? 'bg-chip text-brand-text' : 'text-muted hover:bg-tint hover:text-ink'}`}>
                <Icon d={d} size={17} /><span className="flex-1">{label}</span>
                {pick === k && <Icon d="M5 12.5l4.5 4.5L19 7.5" size={16} />}
              </button>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// Phone menu row: the three choices as 44 px buttons.
export function ThemeSegment({ pick, choose }: ReturnType<typeof useTheme>) {
  return (
    <div className="mt-1 flex h-[60px] items-center justify-between border-t border-hair px-3.5">
      <span className="font-semibold text-muted">Theme</span>
      <div className="sunken flex gap-1 rounded-xl p-1" role="radiogroup" aria-label="Theme">
        {OPTIONS.map(([k, label, d]) => (
          <button key={k} role="radio" aria-checked={pick === k} aria-label={label} onClick={() => choose(k)}
            className={`flex h-9 w-11 cursor-pointer items-center justify-center rounded-[9px] ${pick === k ? 'raised text-brand-text' : 'text-muted'}`}>
            <Icon d={d} size={17} />
          </button>
        ))}
      </div>
    </div>
  );
}
