import type { Metadata } from 'next';
import localFont from 'next/font/local';
import { Providers } from '@/components/Providers';
import { asset, SITE_URL } from '@/lib/site';
import './globals.css';

// Figtree (OFL) copied from app/ui/fonts by scripts/copy-assets.mjs; no Google Fonts.
const figtree = localFont({
  src: [
    { path: '../fonts/figtree-latin-400-normal.woff2', weight: '400' },
    { path: '../fonts/figtree-latin-600-normal.woff2', weight: '600' },
    { path: '../fonts/figtree-latin-700-normal.woff2', weight: '700' },
    { path: '../fonts/figtree-latin-800-normal.woff2', weight: '800' },
  ],
  variable: '--font-figtree',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'PadStatus · Your controllers, always in sight',
  description: 'Battery, charging and connection for every gamepad on your PC, without missing a moment of play.',
  icons: { icon: asset('/favicon.png') },
  alternates: { canonical: SITE_URL },
};

// Runs before the first paint so a dark visit never flashes white (see Theme.tsx).
const THEME_JS = `try{var t=localStorage.getItem('theme');document.documentElement.classList.toggle('dark',t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches))}catch(e){}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={figtree.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_JS }} />
      </head>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
