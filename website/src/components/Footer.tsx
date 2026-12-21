import { Logo } from './Logo';
import { CREDITS, ISSUES, LICENSE, PORTFOLIO, RELEASES_ALL, REPO, VERSION } from '@/lib/site';

const COLS = [
  { title: 'Product', links: [['How it works', '#how-it-works'], ['In use', '#in-use'], ['Compatibility', '#compatibility'], ['Download', '#download'], ['FAQ', '#faq']] },
  { title: 'Project', links: [['GitHub', REPO], ['Releases', RELEASES_ALL], ['Report an issue', ISSUES], ['License', LICENSE]] },
  { title: 'Author', links: [['Marcos Antonio', PORTFOLIO], ['Portfolio', PORTFOLIO], ['Other projects', `${PORTFOLIO}#projects`]] },
];

export function Footer() {
  return (
    <footer className="mt-0 flex w-full justify-center bg-white shadow-[0_-1px_0_rgba(16,24,40,.07)]">
      <div className="flex w-[calc(100%-40px)] max-w-[1120px] flex-col md:w-[calc(100%-64px)]">
        {/* desktop: brand + 3 columns; tablet: brand on its own row; phone: 2 columns, Author on the second row */}
        <div className="grid grid-cols-2 gap-x-5 gap-y-5 pt-10 pb-6 md:grid-cols-3 md:gap-10 md:pt-12 md:pb-10 lg:grid-cols-[minmax(0,1.6fr)_repeat(3,minmax(0,1fr))]">
          <div className="col-span-2 flex flex-col gap-3 md:col-span-3 md:max-w-80 md:gap-4 lg:col-span-1">
            <Logo />
            <span className="text-[.92rem] leading-[1.55] text-subtle">Battery, charging and connection for every gamepad on your PC, without missing a moment of play.</span>
            <span className="self-start rounded-[9px] bg-[#eceef2] px-3 py-[5px] text-[13px] font-bold text-muted">v{VERSION}</span>
          </div>
          {COLS.map((c) => (
            <div key={c.title} className="flex flex-col text-[.95rem] md:gap-3 md:text-[.92rem]">
              <span className="pb-1 font-extrabold md:pb-0">{c.title}</span>
              {c.links.map(([t, h]) => <a key={t} href={h} className="leading-[44px] text-muted transition-colors hover:text-brand md:leading-normal">{t}</a>)}
            </div>
          ))}
        </div>
        <div className="flex flex-col gap-3 border-t border-[#eef0f3] pt-5 pb-10 text-[.8rem] leading-normal text-faint md:flex-row md:flex-wrap md:justify-between md:pt-6 md:pb-12 md:text-[.82rem]">
          {/* TODO: license name once the repository has one. */}
          <span>© 2026 Marcos Antonio · <a href={LICENSE} className="inline-block leading-[44px] font-semibold text-brand hover:underline md:leading-normal">GPL-3.0</a></span>
          <span>3D controller models by their authors · <a href={CREDITS} className="inline-block leading-[44px] font-semibold text-brand hover:underline md:leading-normal">Credits</a></span>
          <span className="md:w-full">PadStatus is an independent project, not affiliated with or endorsed by Sony, Microsoft or Nintendo. DualShock, DualSense and PlayStation are trademarks of Sony Interactive Entertainment Inc. Xbox and Windows are trademarks of Microsoft Corporation. Nintendo Switch and Joy-Con are trademarks of Nintendo. Linux is a registered trademark of Linus Torvalds.</span>
        </div>
      </div>
    </footer>
  );
}
