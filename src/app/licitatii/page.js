import Image from 'next/image';
import Link from 'next/link';
import { headers } from 'next/headers';
import { auctionCopy } from '@/lib/auction-copy';
import { auctionsConfigured, getAuctionList } from '@/lib/auctions-api';
import { auctionPageHref, pageSize, readAuctionSearch } from '@/lib/auction-search';
import { cadastruLanguageAlternates, OG_LOCALES } from '@/lib/language';
import { getRequestLanguage } from '@/lib/request-language';
import monitorulOficialLogo from '../../../public/brands/monitorul-oficial.svg';
import AuctionAutoRefresh from './AuctionAutoRefresh';
import AuctionFilterDisclosure from './AuctionFilterDisclosure';
import AuctionFilters from './AuctionFilters';
import { auctionAmount, auctionArea, auctionDate, auctionTitle, auctionWhen, numberLabel, Status } from './auction-display';

const officialGazetteUrl = 'https://monitorul.gov.md/';

export async function generateMetadata({ searchParams }) {
  const [lang, requestHeaders, query] = await Promise.all([getRequestLanguage(), headers(), searchParams]);
  const copy = auctionCopy[lang];
  const { filtered, page } = readAuctionSearch(query);
  const canonical = auctionPageHref(lang);
  const localized = ['ro', 'ru', 'en'].includes(requestHeaders.get('x-catdai-lang'));
  const index = localized && auctionsConfigured() && !filtered && page === 1;
  return {
    title: `${copy.title} | CatDai`, description: copy.intro, robots: { index, follow: true },
    alternates: { canonical, languages: cadastruLanguageAlternates('/licitatii') },
    openGraph: { title: copy.title, description: copy.intro, url: canonical, locale: OG_LOCALES[lang], type: 'website' },
  };
}

function AuctionCard({ lot, href, lang, copy }) {
  const location = lot.full_address || [lot.locality, lot.district].filter(Boolean).join(', ');
  const area = auctionArea(lot.property_area_m2 ?? lot.land_area_m2, lang);
  const number = lot.cadastral_number || (lot.cadastral_numbers?.length === 1 ? lot.cadastral_numbers[0] : null);
  const amount = auctionAmount(lot.starting_price, lot.currency, lang);
  const when = auctionWhen(lot.auction_date, lot.auction_time, lang);
  const published = auctionDate(lot.publication_date, lang);
  const title = auctionTitle(lot, copy);
  return (
    <Link
      href={href}
      prefetch={false}
      aria-label={[copy.details, title, location || number].filter(Boolean).join(' · ')}
      className="group flex min-w-0 flex-col rounded-2xl border border-divider bg-surface p-4 shadow-sm hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        {copy.transactions[lot.transaction_type] && <span className="text-sm font-semibold text-secondary">{copy.transactions[lot.transaction_type]}</span>}
        <Status value={lot.status} copy={copy} />
      </div>
      <div className="mt-3 mb-5 flex-1">
        <h3 className="break-words text-xl font-semibold leading-snug tracking-tight text-heading group-hover:text-primary">
          {title}
        </h3>
        {location && <p className="mt-1 break-words text-sm text-secondary">{location}</p>}
        {(area || number) && <p className="mt-3 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted">
          {area && <span>{area}</span>}
          {number && <span className="font-mono tabular-nums">{number}</span>}
        </p>}
      </div>
      <dl className="grid grid-cols-2 gap-3 rounded-xl bg-surface-muted px-3 py-3 sm:px-4">
        <div className="min-w-0">
          <dt className="text-xs text-secondary">{copy.price}</dt>
          <dd className="mt-1 break-words text-sm font-semibold tabular-nums text-heading sm:text-base">{amount ?? copy.noPrice}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-xs text-secondary">{copy.auctionDate}</dt>
          <dd className="mt-1 break-words text-sm font-semibold tabular-nums text-heading sm:text-base">{when || copy.whenMissing}</dd>
        </div>
      </dl>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <p className="text-xs text-muted">
          {lot.edition_number && `${copy.edition} ${lot.edition_number}`}{lot.edition_number && published && ' · '}{published}
        </p>
        <span className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-primary-dark group-hover:underline">
          {copy.details}<span aria-hidden="true">→</span>
        </span>
      </div>
    </Link>
  );
}

function Pagination({ lang, values, page, totalPages, copy }) {
  if (totalPages <= 1 && page <= 1) return null;
  const linkStyle = 'inline-flex min-h-11 items-center rounded-lg border border-control-border bg-surface px-3 text-sm font-semibold text-heading hover:bg-surface-muted';
  return (
    <nav aria-label={copy.pagination} className="mt-7 flex flex-wrap items-center justify-center gap-3">
      {page > 1 && <Link prefetch={false} href={auctionPageHref(lang, values, Math.min(page - 1, totalPages))} className={linkStyle}>{copy.prevPage}</Link>}
      <span className="text-sm tabular-nums text-secondary">{copy.page} {page} / {Math.max(totalPages, 1)}</span>
      {page < totalPages && <Link prefetch={false} href={auctionPageHref(lang, values, page + 1)} className={linkStyle}>{copy.nextPage}</Link>}
    </nav>
  );
}

function AuctionGuideItem({ title, open, children }) {
  return (
    <details open={open} className="group">
      <summary className="block cursor-pointer list-none px-4 py-3 hover:bg-surface-muted focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary sm:px-5 [&::-webkit-details-marker]:hidden">
        <h3 className="flex items-center justify-between gap-3 font-semibold text-heading">
          {title}
          <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-surface-muted text-secondary group-open:bg-primary-light group-open:text-primary-dark">
            <span className="size-2 -translate-y-0.5 rotate-45 border-r-2 border-b-2 motion-safe:transition-transform group-open:translate-y-0.5 group-open:rotate-[225deg]" />
          </span>
        </h3>
      </summary>
      <div className="space-y-2 px-4 pb-4 text-sm leading-relaxed text-secondary sm:px-5">
        {children}
      </div>
    </details>
  );
}

export default async function AuctionsPage({ searchParams }) {
  const [lang, query] = await Promise.all([getRequestLanguage(), searchParams]);
  const copy = auctionCopy[lang];
  const { guide } = copy;
  const { values, page, issue, filtered } = readAuctionSearch(query);
  const href = auctionPageHref(lang);
  const result = issue ? { state: 'invalid' } : await getAuctionList(values, page);
  const ready = result.state === 'ready';
  const total = ready ? result.data.total : 0;
  const lots = ready ? result.data.data : [];
  const showOpen = values.status === 'open';

  return (
    <>
      {process.env.NODE_ENV === 'development' && !issue && <AuctionAutoRefresh />}
      <section className="border-b border-divider bg-surface-muted">
        <div className="mx-auto max-w-6xl px-4 pt-10 pb-3 sm:px-6 sm:pt-14">
          <div className="flex flex-col items-start gap-x-8 gap-y-5 md:flex-row md:items-end">
            <div className="min-w-0 md:flex-1">
              <h1 className="text-4xl font-semibold tracking-tight text-heading sm:text-5xl">{copy.title}</h1>
              <p className="mt-4 text-base leading-relaxed text-secondary sm:text-lg">{copy.intro}</p>
            </div>
            <a href={officialGazetteUrl} target="_blank" rel="noreferrer"
              className="inline-flex min-h-11 shrink-0 items-center gap-2 text-sm font-medium text-secondary underline decoration-control-border underline-offset-4 hover:text-heading">
              {copy.source}<span aria-hidden="true">↗</span>
            </a>
          </div>
        </div>
      </section>
      <section className="mx-auto max-w-6xl px-4 pt-3 pb-11 sm:px-6">
        <div className="mb-4">
          <AuctionFilterDisclosure
            label={copy.filters}
            heading={(
              <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
                <h2 className="min-w-0 break-words text-xl font-semibold tracking-tight text-heading">{values.cadastral_number ? copy.cadastralResults : showOpen ? copy.openAuctions : copy.results}</h2>
                {values.cadastral_number && <span className="min-w-0 break-all font-mono text-sm text-secondary">{values.cadastral_number}</span>}
                {ready && <span className="text-sm tabular-nums text-muted">({numberLabel(total, lang)})</span>}
                {!values.cadastral_number && <Link
                  href={auctionPageHref(lang, { ...values, status: showOpen ? 'all' : 'open' })}
                  prefetch={false} className="text-sm font-medium text-primary-dark underline-offset-4 hover:underline"
                >{showOpen ? copy.allAuctions : copy.openAuctions}</Link>}
              </div>
            )}
          >
            <AuctionFilters href={href} values={values} copy={copy} />
          </AuctionFilterDisclosure>
        </div>

        {!ready && <p role="alert" className="rounded-xl border border-divider bg-surface p-5 text-sm text-secondary">
          {issue ? copy[issue] : result.state === 'invalid' ? copy.invalidFilters : copy.unavailable}
        </p>}
        {ready && lots.length === 0 && <p className="rounded-xl border border-dashed border-control-border bg-surface p-5 text-sm text-secondary">
          {filtered || page > 1 ? copy.noMatches : showOpen ? copy.noOpenAuctions : copy.empty}
        </p>}
        {lots.length > 0 && <div className="grid gap-4 md:grid-cols-2">
          {lots.map(lot => <AuctionCard key={lot.id} lot={lot} href={`${href}/${lot.id}`} lang={lang} copy={copy} />)}
        </div>}
        {ready && <Pagination lang={lang} values={values} page={page} totalPages={Math.ceil(total / pageSize)} copy={copy} />}
      </section>
      <section id="auction-guide" aria-labelledby="auction-guide-title" className="border-t border-divider bg-surface-muted">
        <div className="mx-auto grid max-w-6xl items-start gap-6 px-4 py-8 sm:px-6 sm:py-10 md:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:gap-x-12">
          <div>
            <h2 id="auction-guide-title" className="text-2xl font-semibold tracking-tight text-heading md:text-balance">{guide.title}</h2>
            <p className="mt-2 leading-relaxed text-secondary">{guide.intro}</p>
            <div className="mt-4 rounded-xl border border-primary/20 bg-primary-light/60 px-4 py-3 text-sm">
              <a href={officialGazetteUrl} target="_blank" rel="noreferrer" className="font-semibold text-primary-dark underline underline-offset-4">
                {guide.source}<span aria-hidden="true" className="ml-1.5 inline-block">↗</span>
              </a>
              <p className="mt-1.5 leading-relaxed text-secondary">{guide.sourceDescription}</p>
            </div>
          </div>
          <div className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-surface shadow-sm">
            <AuctionGuideItem title={guide.originTitle} open>
              <p>{guide.lot}</p>
              <p>{guide.origin}</p>
            </AuctionGuideItem>
            <AuctionGuideItem title={guide.searchTitle}>
              <p>{guide.search}</p>
            </AuctionGuideItem>
            <AuctionGuideItem title={guide.detailsTitle}>
              <p>{guide.details}</p>
            </AuctionGuideItem>
          </div>
          <a
            href={officialGazetteUrl}
            target="_blank"
            rel="noreferrer"
            className="flex max-w-full items-center gap-3 justify-self-center rounded-xl border border-divider bg-(--theme-brand-mark-background) px-4 py-2 hover:border-primary/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary md:col-span-2"
          >
            <span className="shrink-0 text-sm font-semibold text-[#475569]">{guide.sourceLabel}</span>
            <Image src={monitorulOficialLogo} alt={guide.source} width={368} height={80} loading="eager"
              className="h-auto w-56 min-w-0 max-w-full sm:w-64" unoptimized />
          </a>
        </div>
      </section>
    </>
  );
}
