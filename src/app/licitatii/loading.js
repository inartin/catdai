'use client';

import { useTranslation } from '@/context/LanguageContext';
import { auctionCopy } from '@/lib/auction-copy';

export default function AuctionLoading() {
  const { lang } = useTranslation();
  const copy = auctionCopy[lang];
  return <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6" role="status" aria-busy="true">
    <h1 className="text-4xl font-semibold tracking-tight text-heading">{copy.title}</h1>
    <p className="mt-3 text-sm text-secondary">{copy.loading}</p>
    <div aria-hidden="true" className="mt-6 grid gap-4 md:grid-cols-2 motion-safe:animate-pulse">
      {[0, 1].map(key => <div key={key} className="space-y-4 rounded-2xl border border-divider bg-surface p-5">
        <div className="h-5 w-2/3 rounded bg-surface-muted" />
        <div className="h-4 w-1/2 rounded bg-surface-muted" />
        <div className="h-16 rounded-xl bg-surface-muted" />
      </div>)}
    </div>
  </div>;
}
