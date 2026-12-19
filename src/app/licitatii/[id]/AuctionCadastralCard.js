'use client';

import { useId, useState } from 'react';
import LockIcon from '@/components/icons/LockIcon';
import { CONSTRUCTION_CADASTRAL_RE } from '@/lib/validation';
import { LockedAuctionValue } from '../AuctionPaywall';
import AuctionMobileDisclosure from './AuctionMobileDisclosure';

function AuctionCadastralRecord({ record, copy, locked, checking }) {
  const detailsId = useId();
  const [expanded, setExpanded] = useState(false);
  const renderValue = (value, unit) => {
    if (!locked) return value;
    const placeholder = <LockedAuctionValue pending={checking} />;
    return unit ? <span className="inline-flex items-baseline gap-1 whitespace-nowrap">{placeholder}<span>{unit}</span></span> : placeholder;
  };

  return (
    <article className="min-w-0 overflow-hidden rounded-xl border border-divider">
      <div className="flex flex-col gap-3 border-b border-divider bg-surface-muted px-4 py-3 sm:flex-row sm:items-start sm:justify-between sm:px-5">
        <div className="min-w-0">
          <p className="text-xs font-medium text-secondary">{copy.fields.cadastral_number}</p>
          <p className="mt-1 break-all font-mono text-lg font-semibold tracking-tight text-heading">{renderValue(record.number)}</p>
          {record.address && <p className="mt-1 break-words text-sm text-secondary">{renderValue(record.address)}</p>}
        </div>
        {record.checked && <div className="text-xs text-secondary sm:text-right">
          <p>{copy.cadastralChecked}</p>
          <p className="mt-1 font-medium text-heading">{renderValue(record.checked)}</p>
        </div>}
      </div>
      {record.groups.length > 0 && <>
        <AuctionMobileDisclosure expanded={expanded} detailsId={detailsId} onToggle={() => setExpanded(value => !value)}
          label={expanded ? copy.cadastralHideDetails : copy.details} />
        <div id={detailsId} className={`${expanded ? 'grid' : 'hidden md:grid'} gap-4 p-3 sm:p-5 ${record.groups.length > 1 ? '@min-[620px]:grid-cols-2' : ''}`}>
          {record.groups.map((group, groupIndex) => {
            const number = group.rows.find(row => row.field === 'cadastral_number')?.value;
            const suffix = !locked && typeof number === 'string' && CONSTRUCTION_CADASTRAL_RE.test(number)
              ? number.slice(-2) : '';
            return <section key={groupIndex} className="min-w-0 rounded-xl border border-primary/20 bg-primary-light/30 p-3 sm:p-4">
              <h3 className="flex items-start justify-between gap-2 border-b border-primary/20 pb-2 text-sm font-semibold uppercase tracking-wider text-primary-dark">
                <span>{group.heading}</span>
                {suffix && <span className="shrink-0 tabular-nums">{suffix}</span>}
              </h3>
              <dl className="divide-y divide-divider">
                {group.rows.map(({ field, label, value, unit }) => <div key={field} className="grid grid-cols-2 gap-3 py-2.5 text-sm last:pb-0 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                  <dt className="min-w-0 break-words text-secondary">{label}</dt>
                  <dd className={`${field === 'cadastral_number' ? 'font-mono' : 'font-medium'} min-w-0 whitespace-pre-line break-words text-right text-heading`}>{renderValue(value, unit)}</dd>
                </div>)}
              </dl>
            </section>;
          })}
        </div>
      </>}
    </article>
  );
}

export default function AuctionCadastralCard({ records = [], partial, copy, locked, checking }) {
  return (
    <section id="auction-cadastral-data" className="@container col-span-full min-w-0 scroll-mt-20 rounded-2xl border border-divider bg-surface p-4 shadow-sm sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight text-heading">{copy.cadastralTitle}</h2>
        {locked && records.length > 0 && <span className="inline-flex items-center gap-1.5 text-sm font-medium text-secondary">
          {!checking && <LockIcon size={14} />}{checking ? copy.paywall.checking : copy.paidFilter}
        </span>}
      </div>
      {records.length === 0 ? <p className="mt-3 text-sm text-muted">{copy.cadastralUnavailable}</p> : (
        <div className="mt-4 space-y-4">
          {records.map((record, index) => <AuctionCadastralRecord key={index} record={record} copy={copy} locked={locked} checking={checking} />)}
          {partial && <p className="text-sm text-muted">{copy.cadastralPartial}</p>}
        </div>
      )}
    </section>
  );
}
