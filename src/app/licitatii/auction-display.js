const locales = { ro: 'ro-MD', ru: 'ru-MD', en: 'en-GB' };

export function auctionDate(value, lang) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00Z`);
  if (!Number.isFinite(+date)) return null;
  return new Intl.DateTimeFormat(locales[lang], { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export function numberLabel(value, lang, options) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(locales[lang], { maximumFractionDigits: 6, ...options }).format(value);
}

export function auctionAmount(value, currency, lang, options) {
  const amount = numberLabel(value, lang, options);
  return amount && /^[A-Z]{3}$/.test(currency ?? '') ? `${amount} ${currency}` : amount;
}

export function auctionArea(value, lang) {
  const amount = numberLabel(value, lang);
  return amount ? `${amount} m²` : null;
}

export function auctionTitle(lot, copy) {
  return lot.title?.trim() || copy.properties[lot.property_type] || copy.unknownLot;
}

export function auctionWhen(date, time, lang) {
  const day = auctionDate(date, lang);
  const hour = /^\d{2}:\d{2}$/.test(time ?? '') ? time : null;
  return [day, hour].filter(Boolean).join(' · ');
}

export function gazetteUrl(value) {
  try {
    const url = new URL(value);
    return url.origin === 'https://monitorul.gov.md' && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

export function Status({ value, copy }) {
  if (!value || !Object.hasOwn(copy.statuses, value)) return null;
  const style = value === 'announced'
    ? 'border-primary/25 bg-primary-light text-primary-dark'
    : 'border-control-border bg-surface-muted text-secondary';
  return <span className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-semibold ${style}`}>{copy.statuses[value]}</span>;
}
