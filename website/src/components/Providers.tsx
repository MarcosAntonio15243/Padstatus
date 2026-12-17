'use client';
import { useEffect } from 'react';
import { MotionConfig } from 'motion/react';
import Lenis from 'lenis';
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';

gsap.registerPlugin(ScrollTrigger);

// Smooth scrolling (Lenis) driven by GSAP's ticker so ScrollTrigger stays in sync; off with reduced motion
// and on phones (native scrolling there).
export function Providers({ children }: { children: React.ReactNode }) {
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce), (max-width: 767px)').matches) return;
    const lenis = new Lenis({ anchors: { offset: -72 }, lerp: 0.12 });
    lenis.on('scroll', ScrollTrigger.update);
    const tick = (t: number) => lenis.raf(t * 1000);
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);
    return () => { gsap.ticker.remove(tick); lenis.destroy(); };
  }, []);
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}
