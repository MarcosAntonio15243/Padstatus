'use client';
import { useEffect, useState } from 'react';

// 'mobile': a phone or tablet; PadStatus is a desktop app, so the download offers to send the link to a PC.
export type OS = 'linux' | 'windows' | 'mobile' | 'other';

// Static HTML ships as Linux (no flash on the main audience); the client corrects it after hydration.
export function detectOS(): OS {
  const nav = navigator as Navigator & { userAgentData?: { platform?: string; mobile?: boolean } };
  const p = (nav.userAgentData?.platform || '').toLowerCase();
  const ua = navigator.userAgent.toLowerCase();
  if (nav.userAgentData?.mobile || /android|iphone|ipad|ipod|mobile/.test(ua) || (ua.includes('macintosh') && navigator.maxTouchPoints > 1)) return 'mobile';
  if (p.includes('windows') || (!p && ua.includes('windows'))) return 'windows';
  if (p.includes('linux') || p.includes('chrome os') || (!p && /linux|x11|cros/.test(ua))) return 'linux';
  return 'other';
}

export function useOS(): OS {
  const [os, setOS] = useState<OS>('linux');
  useEffect(() => setOS(detectOS()), []);
  return os;
}
