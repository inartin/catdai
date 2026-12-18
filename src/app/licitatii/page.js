import { headers } from 'next/headers';
import { auctionCopy } from '@/lib/auction-copy';
import { auctionsConfigured, getAuctionListPreview } from '@/lib/auctions-api';
import { auctionPageHref, readAuctionSearch } from '@/lib/auction-search';
import { cadastruLanguageAlternates, OG_LOCALES } from '@/lib/language';
import { getRequestLanguage } from '@/lib/request-language';
import { getPaymentProvider } from '@/lib/payment-provider';
import AuctionAutoRefresh from './AuctionAutoRefresh';
import AuctionListResults from './AuctionListResults';

export async function generateMetadata({ searchParams }) {
  const [lang, requestHeaders, query] = await Promise.all([getRequestLanguage(), headers(), searchParams]);
  const copy = auctionCopy[lang];
  const { filtered, page } = readAuctionSearch(query);
  const canonical = auctionPageHref(lang);
  const localized = ['ro', 'ru', 'en'].includes(requestHeaders.get('x-catdai-lang'));
  const index = localized && auctionsConfigured() && !filtered && page === 1;
  const description = `${copy.sourceClaim}. ${copy.intro}`;
  return {
    title: `${copy.title} | CatDai`, description, robots: { index, follow: true },
    alternates: { canonical, languages: cadastruLanguageAlternates('/licitatii') },
    openGraph: { title: copy.title, description, url: canonical, locale: OG_LOCALES[lang], type: 'website' },
  };
}

export default async function AuctionsPage({ searchParams }) {
  const [lang, query] = await Promise.all([getRequestLanguage(), searchParams]);
  const preview = await getAuctionListPreview(query);
  const checkoutEnabled = getPaymentProvider() === 'maib';

  return (
    <>
      {process.env.NODE_ENV === 'development' && preview.state !== 'invalid' && <AuctionAutoRefresh />}
      <AuctionListResults lang={lang} preview={preview} checkoutEnabled={checkoutEnabled} />
    </>
  );
}
