import Footer from '@/components/Footer';
import Navbar from '@/components/Navbar';
import { Suspense } from 'react';
import { LanguageProvider } from '@/context/LanguageContext';
import { getRequestLanguage } from '@/lib/request-language';
import { AuctionAccessWarmup } from './AuctionPaywall';

export default async function AuctionsLayout({ children }) {
  const lang = await getRequestLanguage();
  return (
    <LanguageProvider key={lang} initialLang={lang}>
      <div className="flex min-h-screen flex-col bg-background">
        <Navbar />
        <Suspense fallback={null}><AuctionAccessWarmup lang={lang} /></Suspense>
        <main className="flex-1 [&:has(>#auction-guide)+footer]:mt-0">{children}</main>
        <Footer />
      </div>
    </LanguageProvider>
  );
}
