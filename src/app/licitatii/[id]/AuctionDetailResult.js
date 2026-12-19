'use client';

import Link from 'next/link';
import { useEffect } from 'react';
import LockIcon from '@/components/icons/LockIcon';
import { auctionCopy } from '@/lib/auction-copy';
import { auctionAccessEndpoint, auctionPageHref, gazetteUrl, validAuctionId } from '@/lib/auction-search';
import { AuctionOffer, LockedAuctionValue, useAuctionAccess } from '../AuctionPaywall';
import { fetchWithStatisticsAuth } from '@/lib/statistics-client';
import { auctionAmount, auctionArea, auctionDate, auctionTitle, auctionWhen, numberLabel, Status } from '../auction-display';
import AuctionCadastralCard from './AuctionCadastralCard';
import AuctionMapCard from './AuctionMapCard';

function Section({ id, heading, children }) {
  return (
    <section id={id} className="min-w-0 scroll-mt-20 rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-6">
      <h2 className="text-lg font-semibold tracking-tight text-heading">{heading}</h2>
      {children}
    </section>
  );
}

function Fields({ entries, copy }) {
  return <dl className="mt-4 divide-y divide-divider">
    {entries.map(([label, value, missingLabel = copy.notSpecified]) => {
      const missing = value == null || (typeof value === 'string' && !value.trim());
      return <div key={label} className="grid gap-1 py-2.5 text-sm first:pt-0 last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)] sm:gap-3">
        <dt className="text-secondary">{label}</dt>
        <dd className={`break-words ${missing ? 'text-muted' : 'font-medium text-heading'}`}>{missing ? missingLabel : value}</dd>
      </div>;
    })}
  </dl>;
}

const textLink = 'inline-flex min-h-11 items-center font-semibold text-primary-dark hover:underline';

function scrollToCard(id) {
  document.getElementById(id)?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  });
}

function PaidAccess({ copy, checking }) {
  return <p className="mt-3 flex items-center gap-2 text-sm text-muted">{!checking && <LockIcon />}{checking ? copy.paywall.checking : copy.paidFilter}</p>;
}

function Sources({ lot, lang, copy, source, locked, checking }) {
  if (locked || !source) return <Section heading={copy.officialNotice}>
    {lot.paid_availability?.official_notice ? <PaidAccess copy={copy} checking={checking} />
      : <p className="mt-3 text-sm text-muted">{copy.noticeMissing}</p>}
  </Section>;
  const origin = new URL(source.url).origin;
  const official = gazetteUrl(lot.source_url, origin);
  const sources = (Array.isArray(lot.publication_sources) ? lot.publication_sources : [])
    .map(item => ({ ...item, url: gazetteUrl(item?.source_url, origin) }))
    .filter((item, index, items) => item.url && item.url !== official && items.findIndex(other => other.url === item.url) === index);
  if (!official && !sources.length) return <Section heading={source.name}>
    <p className="mt-3 text-sm text-muted">{copy.noticeMissing}</p>
  </Section>;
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

function History({ lot, href, lang, copy, locked, checking, cadastralNumbers }) {
  const previous = locked ? lot.paid_availability?.previous_auction : validAuctionId(lot.previous_auction_id);
  const amends = !locked && validAuctionId(lot.amends_id);
  const changes = !locked && Array.isArray(lot.status_history) ? lot.status_history.filter(item => validAuctionId(item?.id)) : [];
  const updates = locked ? lot.paid_availability?.updates : amends || changes.length > 0;
  return <Section id="auction-history" heading={copy.history}>
    {!previous ? <p className="mt-3 text-sm text-muted">{copy.noPreviousAuctions}</p> : locked ? <PaidAccess copy={copy} checking={checking} /> : <div className="mt-3">
      {lot.previous_starting_price != null && <p className="text-sm text-secondary">
        {copy.prevPrice} · {auctionAmount(lot.previous_starting_price, lot.previous_currency, lang)}
      </p>}
      <Link prefetch={false} href={`${href}/${lot.previous_auction_id}`} className={textLink}>{copy.prevAuction}</Link>
    </div>}
    {updates && <div className="mt-4 border-t border-divider pt-3">
      <h3 className="text-sm font-semibold text-heading">{copy.updates}</h3>
      {locked ? <PaidAccess copy={copy} checking={checking} /> : <>
        {amends && <Link prefetch={false} href={`${href}/${lot.amends_id}`} className={textLink}>{copy.prevNotice}</Link>}
        {changes.length > 0 && <ul className="mt-1 divide-y divide-divider">
          {changes.map(item => <li key={item.id}>
            <Link prefetch={false} href={`${href}/${item.id}`} className={textLink}>
              {[copy.statuses[item.status], auctionDate(item.publication_date, lang)].filter(Boolean).join(' · ')}
            </Link>
          </li>)}
        </ul>}
      </>}
    </div>}
    {!locked && cadastralNumbers.length > 0 && <ul className="mt-3 divide-y divide-divider border-t border-divider pt-2">
      {cadastralNumbers.map(number => <li key={number}>
        <Link prefetch={false} href={auctionPageHref(lang, { cadastral_number: number })} className={`${textLink} text-sm`}>
          {copy.viewHistory} · {number}
        </Link>
      </li>)}
    </ul>}
  </Section>;
}

export default function AuctionDetailResult({ id, lang, preview, checkoutEnabled }) {
  const access = useAuctionAccess(auctionAccessEndpoint(lang, {}, id), preview);
  const locked = access.status !== 'paid';
  const checking = access.status === 'checking';
  const copy = auctionCopy[lang];
  const href = auctionPageHref(lang);
  const { state, data: lot } = locked ? preview : access.result;

  useEffect(() => {
    if (state !== 'ready' || process.env.NODE_ENV === 'development') return;
    void fetchWithStatisticsAuth('/api/auctions/detail-opens', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ auctionId: id }),
      keepalive: true,
    }).catch(() => {});
  }, [id, state]);

  const back = <Link href={href} prefetch={true} className={textLink}
    onPointerEnter={() => { if (!locked) access.prefetch(auctionAccessEndpoint(lang)); }}>
    <span className="mr-2" aria-hidden="true">←</span>{copy.previous}
  </Link>;
  if (state !== 'ready') return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      {back}
      <p role="alert" className="mt-4 rounded-xl border border-divider bg-surface p-5 text-sm text-secondary">{copy.unavailableDetail}</p>
    </div>
  );

  const title = auctionTitle(lot, copy);
  const mapAvailable = lot.cadastral_data?.some(record => locked ? record.map_available : record.map?.location);
  const pageWidth = mapAvailable ? 'max-w-7xl' : 'max-w-5xl';
  const price = auctionAmount(lot.starting_price, lot.currency, lang);
  const location = (!locked && lot.full_address) || [lot.locality, lot.district].filter(Boolean).join(', ');
  const lockedValue = <span className="inline-flex items-center gap-2 text-muted">
    {!checking && <LockIcon size={14} />}<LockedAuctionValue pending={checking} /><span className="sr-only">{checking ? copy.paywall.checking : copy.paidFilter}</span>
  </span>;
  const paidField = (field, value) => locked ? (lot.paid_availability?.[field] ? lockedValue : null) : value;
  const deposit = [auctionAmount(lot.required_deposit, lot.deposit_currency, lang),
    lot.deposit_percent != null ? `${numberLabel(lot.deposit_percent, lang)}%` : null].filter(Boolean).join(' · ');
  const cadastralNumbers = (Array.isArray(lot.cadastral_numbers) ? lot.cadastral_numbers : []).filter(number => typeof number === 'string' && number.trim());
  if (!cadastralNumbers.length && typeof lot.cadastral_number === 'string' && lot.cadastral_number.trim()) cadastralNumbers.push(lot.cadastral_number);
  const participation = [
    [copy.auctionDate, auctionWhen(lot.auction_date, lot.auction_time, lang), copy.notSpecifiedFeminine],
    [copy.deadline, auctionWhen(lot.application_deadline, lot.application_deadline_time, lang) || lot.application_deadline_terms],
    [copy.leaseDuration, lot.lease_duration || (lot.transaction_type === 'sale' ? copy.notApplicable : null), copy.notSpecifiedFeminine],
    [copy.format, copy.auctionTypes[lot.auction_type]],
    [copy.venue, paidField('venue', lot.auction_location)],
    [copy.fee, paidField('fee', lot.participation_fee_terms || auctionAmount(lot.participation_fee, lot.participation_fee_currency, lang)), copy.notSpecifiedFeminine],
    [copy.deposit, paidField('deposit', lot.deposit_terms || deposit)],
    [copy.round, paidField('round', numberLabel(lot.auction_round, lang)), copy.notSpecifiedFeminine],
    [copy.organizer, paidField('organizer', lot.organizer_name)],
    [copy.contact, paidField('contact', Array.isArray(lot.contacts) ? lot.contacts.filter(Boolean).join(' · ') : null)],
    [copy.conditions, paidField('conditions', lot.special_conditions), copy.notSpecifiedPlural],
  ];
  const property = [
    [copy.fields.property_type, copy.properties[lot.property_type]],
    [copy.fields.locality, lot.locality, copy.notSpecifiedFeminine],
    [copy.fields.district, lot.district],
    [copy.area, auctionArea(lot.property_area_m2, lang), copy.notSpecifiedFeminine],
    [copy.landArea, auctionArea(lot.land_area_m2, lang), copy.notSpecifiedFeminine],
    [copy.address, paidField('address', lot.full_address), copy.notSpecifiedFeminine],
    ...(locked || !cadastralNumbers.length ? [[copy.fields.cadastral_number, paidField('cadastral_number', null)]] : []),
    [copy.restrictions, paidField('restrictions', lot.encumbrances), copy.notSpecifiedPlural],
  ];

  return (
    <>
      <section className="border-b border-divider bg-surface-muted">
        <div className={`mx-auto ${pageWidth} px-4 pt-5 pb-9 sm:px-6 sm:pb-11`}>
          {back}
          <div className="mt-4 flex flex-wrap justify-between gap-6">
            <div className="min-w-0 flex-1 basis-72">
              <div className="flex flex-wrap items-center gap-3 text-sm font-medium text-secondary">
                {copy.transactions[lot.transaction_type]}<Status value={lot.status} copy={copy} />
              </div>
              <h1 className="mt-3 break-words text-3xl font-semibold leading-tight tracking-tight text-heading sm:text-4xl">{title}</h1>
              {location && <p className="mt-2 break-words text-base text-secondary">{location}</p>}
              {lot.description && lot.description !== title && <p className="mt-4 max-w-2xl break-words text-sm leading-relaxed text-secondary">{lot.description}</p>}
            </div>
            <div className="w-full rounded-xl border border-divider bg-surface px-4 py-3 sm:max-w-60">
              <p className="text-sm text-secondary">{copy.price}</p>
              <p className="mt-1 break-words text-2xl font-semibold tabular-nums tracking-tight text-heading">{price ?? copy.noPrice}</p>
              {lot.price_terms && <p className="mt-1 break-words text-sm text-secondary">{lot.price_terms}</p>}
            </div>
          </div>
        </div>
      </section>
      <div className={`mx-auto ${pageWidth} px-4 py-7 sm:px-6`}>
        {locked && <AuctionOffer access={access.status} checkoutEnabled={checkoutEnabled} lang={lang} copy={copy} returnTo={`${href}/${id}`} />}
        <div className={`grid gap-4 ${mapAvailable ? 'lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.68fr)] lg:items-start lg:gap-6' : ''}`}>
          <div className="@container min-w-0">
            <div className="grid gap-4 @min-[680px]:grid-cols-2">
              <Section heading={copy.property}>
                <Fields entries={property} copy={copy} />
                {!locked && cadastralNumbers.length > 0 && <div className="mt-4 border-t border-divider pt-4">
                  <h3 className="text-sm font-semibold text-heading">{copy.cadastralLinks}</h3>
                  <ul className="mt-2 divide-y divide-divider">
                    {cadastralNumbers.map(number => (
                      <li key={number} className="flex flex-wrap items-center gap-x-3 py-1 text-sm">
                        <span className="mr-auto break-all font-mono text-heading">{number}</span>
                        <button type="button" onClick={() => scrollToCard('auction-cadastral-data')} className={`${textLink} cursor-pointer`}>{copy.cadastru}</button>
                        <button type="button" onClick={() => scrollToCard('auction-history')} className={`${textLink} cursor-pointer`}>{copy.history}</button>
                      </li>
                    ))}
                  </ul>
                </div>}
              </Section>
              <Section heading={copy.participation}><Fields entries={participation} copy={copy} /></Section>
              <AuctionCadastralCard key={id} records={lot.cadastral_data} partial={lot.cadastral_data_partial} copy={copy} locked={locked} checking={checking} />
              <Sources lot={lot} lang={lang} copy={copy} source={access.source} locked={locked} checking={checking} />
              <History lot={lot} href={href} lang={lang} copy={copy} locked={locked} checking={checking} cadastralNumbers={cadastralNumbers} />
            </div>
          </div>
          <aside className={`min-w-0 ${mapAvailable ? 'order-first lg:order-none lg:sticky lg:top-20 lg:self-start' : ''}`}>
            <AuctionMapCard key={id} records={lot.cadastral_data} locked={locked} checking={checking} copy={copy} />
          </aside>
        </div>
      </div>
    </>
  );
}
