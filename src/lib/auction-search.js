export const propertyTypes = [
  'apartment', 'house', 'construction_land', 'agricultural_land', 'land',
  'commercial', 'industrial', 'building', 'other_real_estate',
];
export const transactions = ['sale', 'rent', 'lease'];
export const statuses = ['open', 'all', 'announced', 'postponed', 'cancelled', 'completed', 'unsuccessful', 'unknown'];
export const currencies = ['MDL', 'EUR', 'USD', 'RON', 'RUB', 'UAH', 'GBP', 'CHF'];
export const pageSize = 12;
export const validAuctionId = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);

export function gazetteUrl(value, origin) {
  try {
    const url = new URL(value);
    return url.origin === origin && !url.username && !url.password ? url.href : null;
  } catch {
    return null;
  }
}

const sorts = {
  newest: ['publication_date', 'desc'],
  oldest: ['publication_date', 'asc'],
  soonest: ['auction_date', 'asc'],
  price_low: ['price', 'asc'],
  price_high: ['price', 'desc'],
};
export const sortKeys = Object.keys(sorts);

export const advancedFilters = [
  'district', 'cadastral_number', 'status', 'currency', 'min_price', 'max_price', 'min_area', 'max_area',
  'auction_from', 'auction_to',
];
const fields = ['locality', 'property_type', 'transaction_type', ...advancedFilters];
const textFields = new Set(['locality', 'district', 'cadastral_number']);
const numberFields = ['min_price', 'max_price', 'min_area', 'max_area'];
const dateFields = ['auction_from', 'auction_to'];

function single(value) {
  return typeof value === 'string' ? value.trim().slice(0, 100) : '';
}

function validDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(value);
  return Number.isFinite(+parsed) && parsed.toISOString().slice(0, 10) === value;
}

export function readAuctionSearch(search) {
  const values = Object.fromEntries(fields.map(field => [field, single(search[field])]));
  const sort = single(search.sort);
  values.sort = Object.hasOwn(sorts, sort) ? sort : 'newest';
  const pageValue = single(search.page);
  const page = /^\d{1,6}$/.test(pageValue) ? Math.min(100_000, Math.max(1, Number(pageValue))) : 1;
  let issue = null;
  const enums = { property_type: propertyTypes, transaction_type: transactions, status: statuses, currency: currencies };
  for (const [field, options] of Object.entries(enums)) {
    if (values[field] && !options.includes(values[field])) values[field] = '';
  }
  const defaultStatus = values.cadastral_number ? 'all' : 'open';
  values.status ||= defaultStatus;
  for (const field of textFields) {
    if (values[field] && !/[\p{L}\p{N}]/u.test(values[field])) issue ??= 'invalidFilters';
  }
  if (values.cadastral_number && !/^\d{7}(?:\d{1,4}|\s*\.\s*\d{1,4})(?:\s*\.\s*\d{1,4}){0,2}$/.test(values.cadastral_number)) {
    issue ??= 'invalidCadastral';
  }
  for (const field of numberFields) {
    if (values[field] && (!/^\d{1,16}(?:\.\d{1,6})?$/.test(values[field]) || Number(values[field]) > Number.MAX_SAFE_INTEGER)) {
      issue ??= 'invalidFilters';
    }
  }
  for (const field of dateFields) {
    if (values[field] && !validDate(values[field])) issue ??= 'invalidFilters';
  }
  if ((values.min_price || values.max_price) && !values.currency) issue ??= 'priceCurrency';
  if ((values.min_price && values.max_price && Number(values.min_price) > Number(values.max_price)) ||
      (values.min_area && values.max_area && Number(values.min_area) > Number(values.max_area)) ||
      (values.auction_from && values.auction_to && values.auction_from > values.auction_to)) {
    issue ??= 'invalidRange';
  }
  const filtered = fields.some(field => field === 'status' ? values.status !== defaultStatus : Boolean(values[field]));
  return { values, page, issue, filtered };
}

export function readAuctionPreviewSearch(search) {
  // Cadastral searches require a pass, including when the number is supplied in the URL.
  return readAuctionSearch({ ...search, cadastral_number: '' });
}

export function auctionPageHref(lang, values = {}, page = 1) {
  const query = new URLSearchParams();
  const defaultStatus = values.cadastral_number ? 'all' : 'open';
  for (const field of fields) {
    if (values[field] && (field !== 'status' || values.status !== defaultStatus)) query.set(field, values[field]);
  }
  if (values.sort && values.sort !== 'newest') query.set('sort', values.sort);
  if (page > 1) query.set('page', page);
  return `/${lang}/licitatii${query.size ? `?${query}` : ''}`;
}

export function auctionAccessEndpoint(lang, search = {}, id) {
  const { values, page } = readAuctionSearch(search);
  const query = id ? new URLSearchParams({ id }) : new URLSearchParams(auctionPageHref(lang, values, page).split('?')[1]);
  query.set('lang', lang);
  return `/api/auctions?${query}`;
}

export function auctionListQuery(values, page) {
  const query = {};
  for (const field of fields) {
    if (field === 'cadastral_number' || (field === 'status' && values.status === 'all')) continue;
    if (values[field]) query[field] = values[field];
  }
  const [sort, order] = sorts[values.sort];
  return { ...query, sort, order, page, limit: pageSize };
}

export function auctionListPath(values, page) {
  const path = values.cadastral_number ? `/auctions/cadastral/${encodeURIComponent(values.cadastral_number)}` : '/auctions';
  return `${path}?${new URLSearchParams(auctionListQuery(values, page))}`;
}
