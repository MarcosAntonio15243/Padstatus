import { Hero } from '@/components/Hero';
import { HowItWorks } from '@/components/HowItWorks';
import { InUse } from '@/components/InUse';
import { Compatibility } from '@/components/Compatibility';
import { Download } from '@/components/Download';
import { Faq } from '@/components/Faq';
import { Footer } from '@/components/Footer';

export default function Page() {
  return (
    <main className="flex flex-col items-center gap-6 overflow-x-clip">
      <Hero />
      <HowItWorks />
      <InUse />
      <Compatibility />
      <Download />
      <Faq />
      <Footer />
    </main>
  );
}
