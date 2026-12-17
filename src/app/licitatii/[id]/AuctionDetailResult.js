'use client';

import Link from 'next/link';
import { auctionCopy } from '@/lib/auction-copy';
import { auctionPageHref } from '@/lib/auction-search';
import { validAuctionId } from '@/lib/auction-search';
import { AuctionOffer, LockedAuctionValue, useAuctionAccess } from '../AuctionPaywall';
import { validateCadastralNumber } from '@/lib/validation';
import { auctionAmount, auctionArea, auctionDate, auctionTitle, auctionWhen, gazetteUrl, numberLabel, Status } from '../auction-display';

function Section({ heading, children }) {
  return (
    <section className="min-w-0 rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight text-heading">{heading}</h2>
      {children}
    </section>
  );
}

function Fields({ entries }) {
  return <dl className="mt-4 divide-y divide-divider">
    {entries.filter(([, value]) => value !== null && value !== undefined && value !== '').map(([label, value]) => (
      <div key={label} className="grid gap-1 py-2.5 text-sm first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-3">
        <dt className="text-secondary">{label}</dt>
        <dd className="break-words font-medium text-heading">{value}</dd>
      </div>
    ))}
  </dl>;
}

const textLink = 'inline-flex min-h-11 items-center font-semibold text-primary-dark hover:underline';

function Sources({ lot, lang, copy, source }) {
  if (!source) return null;
  const origin = new URL(source.url).origin;
  const official = gazetteUrl(lot.source_url, origin);
  const sources = (Array.isArray(lot.publication_sources) ? lot.publication_sources : [])
    .map(item => ({ ...item, url: gazetteUrl(item.source_url, origin) }))
    .filter((item, index, items) => item.url && item.url !== official && items.findIndex(other => other.url === item.url) === index);
  if (!official && !sources.length) return null;
  const published = auctionDate(lot.publication_date, lang);
  return <Section heading={source.name}>
    <p className="mt-2 text-sm text-secondary">
      {[
        lot.edition_number && `${copy.edition} ${lot.edition_number}`,
        lot.source_page_number && `${copy.sourcePage} ${lot.source_page_number}`,
        published && `${copy.published} ${published}`,
      ].filter(Boolean).join(' · ')}
    </p>
    {official && <a href={official} target="_blank" rel="noreferrer" className={textLink}>{copy.officialNotice} <span className="ml-2" aria-hidden="true">↗</span></a>}
    {sources.length > 0 && <ul className="divide-y divide-divider">
      {sources.map(item => <li key={item.url} className="flex flex-wrap items-center gap-x-2">
        <a href={item.url} target="_blank" rel="noreferrer" className={textLink}>
          {copy.officialNotice} · {item.language?.toUpperCase()}
        </a>
        {item.source_page_number && <span className="text-sm text-muted">{copy.sourcePage} {item.source_page_number}</span>}
      </li>)}
    </ul>}
    <p className="mt-2 text-sm leading-relaxed text-secondary">{copy.verify}</p>
  </Section>;
}

function History({ lot, href, lang, copy }) {
  const previous = validAuctionId(lot.previous_auction_id);
  const amends = validAuctionId(lot.amends_id);
  const changes = (Array.isArray(lot.status_history) ? lot.status_history : []).filter(item => validAuctionId(item.id));
  if (!previous && !amends && !changes.length) return null;
  return <Section heading={copy.updates}>
    {previous && <div className="mt-3">
      {lot.previous_starting_price != null && <p className="text-sm text-secondary">
        {copy.prevPrice} · {auctionAmount(lot.previous_starting_price, lot.previous_currency, lang)}
      </p>}
      <Link prefetch={false} href={`${href}/${lot.previous_auction_id}`} className={textLink}>{copy.prevAuction}</Link>
    </div>}
    {amends && <Link prefetch={false} href={`${href}/${lot.amends_id}`} className={textLink}>{copy.prevNotice}</Link>}
    {changes.length > 0 && <ul className="mt-1 divide-y divide-divider">
      {changes.map(item => <li key={item.id}>
        <Link prefetch={false} href={`${href}/${item.id}`} className={textLink}>
          {[copy.statuses[item.status], auctionDate(item.publication_date, lang)].filter(Boolean).join(' · ')}
        </Link>
      </li>)}
    </ul>}
  </Section>;
}

export default function AuctionDetailResult({ id, lang, preview, checkoutEnabled }) {
  const access = useAuctionAccess(`/api/auctions?id=${id}&lang=${lang}`);
  const locked = access.status !== 'paid';
  const copy = auctionCopy[lang];
  const href = auctionPageHref(lang);
  const { state, data: lot } = locked ? preview : access.result;

  const back = <Link href={href} prefetch={false} className={textLink}>
    <span className="mr-2" aria-hidden="true">←</span>{copy.previous}
  </Link>;
  if (state !== 'ready') return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {back}
      <p role="alert" className="mt-4 rounded-xl border border-divider bg-surface p-5 text-sm text-secondary">{copy.unavailableDetail}</p>
    </div>
  );

  const title = auctionTitle(lot, copy);
  const price = auctionAmount(lot.starting_price, lot.currency, lang);
  const deposit = [auctionAmount(lot.required_deposit, lot.deposit_currency, lang),
    lot.deposit_percent != null ? `${numberLabel(lot.deposit_percent, lang)}%` : null].filter(Boolean).join(' · ');
  const cadastralNumbers = Array.isArray(lot.cadastral_numbers) ? lot.cadastral_numbers : [];
  const participation = [
    [copy.auctionDate, auctionWhen(lot.auction_date, lot.auction_time, lang)],
    [copy.venue, lot.auction_location],
    [copy.deadline, auctionWhen(lot.application_deadline, lot.application_deadline_time, lang) || lot.application_deadline_terms],
    [copy.fee, lot.participation_fee_terms || auctionAmount(lot.participation_fee, lot.participation_fee_currency, lang)],
    [copy.deposit, lot.deposit_terms || deposit],
    [copy.leaseDuration, lot.lease_duration],
    [copy.format, copy.auctionTypes[lot.auction_type]],
    [copy.round, lot.auction_round != null ? numberLabel(lot.auction_round, lang) : null],
    [copy.organizer, lot.organizer_name],
    [copy.contact, Array.isArray(lot.contacts) ? lot.contacts.join(' · ') : null],
    [copy.conditions, lot.special_conditions],
  ];
  const property = [
    [copy.fields.property_type, copy.properties[lot.property_type]],
    [copy.address, lot.full_address],
    [copy.fields.locality, lot.locality],
    [copy.fields.district, lot.district],
    [copy.area, auctionArea(lot.property_area_m2, lang)],
    [copy.landArea, auctionArea(lot.land_area_m2, lang)],
    [copy.restrictions, lot.encumbrances],
  ];

  return (
    <>
      <section className="border-b border-divider bg-surface-muted">
        <div className="mx-auto max-w-5xl px-4 pt-5 pb-9 sm:px-6 sm:pb-11">
          {back}
          <div className="mt-4 flex flex-wrap justify-between gap-6">
            <div className="min-w-0 flex-1 basis-72">
              <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-secondary">
                {copy.transactions[lot.transaction_type]}<Status value={lot.status} copy={copy} />
              </div>
              <h1 className="mt-3 break-words text-3xl font-semibold leading-tight tracking-tight text-heading sm:text-4xl">{title}</h1>
              {(lot.full_address || lot.locality) && <p className="mt-2 break-words text-base text-secondary">{lot.full_address || lot.locality}</p>}
              {lot.description && lot.description !== title && <p className="mt-4 max-w-2xl break-words text-sm leading-relaxed text-secondary">{lot.description}</p>}
            </div>
            <div className="w-full rounded-xl border border-divider bg-surface px-4 py-3 sm:max-w-60">
              <p className="text-sm text-secondary">{copy.price}</p>
              <p className="mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight text-heading">{locked ? <LockedAuctionValue /> : price ?? copy.noPrice}</p>
              {lot.price_terms && <p className="mt-1 break-words text-sm text-secondary">{lot.price_terms}</p>}
            </div>
          </div>
        </div>
      </section>
      {locked ? <div className="mx-auto max-w-5xl px-4 py-7 sm:px-6">
        <AuctionOffer access={access.status} checkoutEnabled={checkoutEnabled} lang={lang} copy={copy} returnTo={`${href}/${id}`} />
        <div className="grid gap-4 md:grid-cols-2">
          <Section heading={copy.property}>
            <Fields entries={[copy.address, copy.area, copy.fields.cadastral_number].map(label => [label, <LockedAuctionValue key={label} />])} />
          </Section>
          <Section heading={copy.participation}>
            <Fields entries={[copy.auctionDate, copy.deadline, copy.organizer].map(label => [label, <LockedAuctionValue key={label} />])} />
          </Section>
        </div>
      </div> : <div className="mx-auto grid max-w-5xl gap-4 px-4 py-7 sm:px-6 md:grid-cols-2">
        {(property.some(([, value]) => value) || cadastralNumbers.length > 0) && <Section heading={copy.property}>
          <Fields entries={property} />
          {cadastralNumbers.length > 0 && <div className="mt-4 border-t border-divider pt-4">
            <h3 className="text-sm font-semibold text-heading">{copy.cadastralLinks}</h3>
            <ul className="mt-2 divide-y divide-divider">
              {cadastralNumbers.map(number => {
                const cadastral = validateCadastralNumber(number);
                return <li key={number} className="flex flex-wrap items-center gap-x-3 py-1 text-sm">
                  <span className="mr-auto break-all font-mono text-heading">{number}</span>
                  {cadastral.valid && <Link prefetch={false} href={`/${lang}/cadastru/${cadastral.value}`} className={textLink}>{copy.cadastru}</Link>}
                  <Link prefetch={false} href={auctionPageHref(lang, { cadastral_number: number })} className={textLink}>{copy.history}</Link>
                </li>;
              })}
            </ul>
          </div>}
        </Section>}
        {participation.some(([, value]) => value) && <Section heading={copy.participation}><Fields entries={participation} /></Section>}
        <Sources lot={lot} lang={lang} copy={copy} source={access.source} />
        <History lot={lot} href={href} lang={lang} copy={copy} />
      </div>}
    </>
  );
}
