'use client';

import { useId, useState, useSyncExternalStore } from 'react';
import CadastruParcelMap from '@/components/CadastruParcelMap';
import CadastruResultMapCard from '@/components/CadastruResultMapCard';
import LockIcon from '@/components/icons/LockIcon';
import { useTranslation } from '@/context/LanguageContext';
import AuctionMobileDisclosure from './AuctionMobileDisclosure';

const mapHeight = 'h-[350px] sm:h-[440px] lg:h-[clamp(180px,calc(100dvh-19rem),600px)]';
const desktopQuery = '(min-width: 48rem)';
const getDesktop = () => window.matchMedia(desktopQuery).matches;
const getServerDesktop = () => false;

function subscribeDesktop(onChange) {
  const media = window.matchMedia(desktopQuery);
  media.addEventListener('change', onChange);
  return () => media.removeEventListener('change', onChange);
}

export default function AuctionMapCard({ records = [], locked, checking, copy }) {
  const { t, lang } = useTranslation();
  const detailsId = useId();
  const desktop = useSyncExternalStore(subscribeDesktop, getDesktop, getServerDesktop);
  const [expanded, setExpanded] = useState(false);
  const showMap = desktop || expanded;
  const [selectedNumber, setSelectedNumber] = useState('');
  const mappedRecords = locked ? [] : records.filter(record => record.map?.location);
  const current = mappedRecords.find(record => record.number === selectedNumber) || mappedRecords[0];
  const mapAvailable = locked ? records.some(record => record.map_available) : Boolean(current);

  if (!mapAvailable) return (
    <CadastruResultMapCard className="">
      <p className="p-5 text-sm text-muted">{t('cadastru.mapPreviewUnavailable')}</p>
    </CadastruResultMapCard>
  );

  const { map, number } = current || {};
  const { latitude, longitude } = map?.location || {};
  const fallbackUrl = map ? `https://www.google.com/maps?${new URLSearchParams({
    q: `${latitude},${longitude}`, ll: `${latitude},${longitude}`, t: 'k', z: '17', hl: lang, output: 'embed',
  })}` : null;
  return (
    <CadastruResultMapCard location={showMap ? map?.location : undefined} className="">
      <AuctionMobileDisclosure expanded={expanded} detailsId={detailsId} onToggle={() => setExpanded(value => !value)}
        label={expanded ? copy.hideMap : copy.showMap} />
      <div id={detailsId} className={expanded ? '' : 'hidden md:block'}>
        {current ? showMap && <>
          {mappedRecords.length > 1 && <div className="border-b border-emerald-100 px-4 py-2.5">
            <label className="flex items-center gap-3 text-xs font-medium text-secondary">
              <span>{copy.fields.cadastral_number}</span>
              <select value={number} onChange={event => setSelectedNumber(event.target.value)}
                className="min-w-0 grow rounded-lg border border-control-border bg-surface px-2 py-1.5 font-mono text-sm text-heading">
                {mappedRecords.map(record => <option key={record.number} value={record.number}>{record.number}</option>)}
              </select>
            </label>
          </div>}
          <CadastruParcelMap key={number} location={map.location} mapData={map} fallbackUrl={fallbackUrl} heightClassName={mapHeight} />
        </> : (
          <div className={`${mapHeight} flex flex-col items-center justify-center gap-3 bg-surface-muted p-5 text-center`} aria-busy={checking}>
            {!checking && <span className="flex size-12 items-center justify-center rounded-xl border border-primary/20 bg-primary-light text-primary-dark"><LockIcon size={22} /></span>}
            <p className="max-w-xs text-sm leading-relaxed text-secondary">{checking ? copy.paywall.checking : t('cadastru.mapPreviewLocked')}</p>
          </div>
        )}
      </div>
    </CadastruResultMapCard>
  );
}
