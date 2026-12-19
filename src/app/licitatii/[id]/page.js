import { notFound } from 'next/navigation';
import { auctionCopy } from '@/lib/auction-copy';
import { getAuctionPreview } from '@/lib/auctions-api';
import { getPaymentProvider } from '@/lib/payment-provider';
import { getRequestLanguage } from '@/lib/request-language';
import AuctionDetailResult from './AuctionDetailResult';

export async function generateMetadata() {
  const lang = await getRequestLanguage();
  return { title: `${auctionCopy[lang].title} | CatDai`, robots: { index: false, follow: true } };
}

export default async function AuctionDetailPage({ params }) {
  const [lang, { id }] = await Promise.all([getRequestLanguage(), params]);
  const preview = await getAuctionPreview(id, lang);
  if (preview.state === 'not-found') notFound();
  return <AuctionDetailResult id={id} lang={lang} preview={preview} checkoutEnabled={getPaymentProvider() === 'maib'} />;
}
