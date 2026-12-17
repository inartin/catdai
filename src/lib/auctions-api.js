import { auctionListPath, auctionListQuery, readAuctionPreviewSearch, validAuctionId } from './auction-search.js';
import { localitySearchName } from './cadastru-streets/locality-catalogue.js';
import { resolveSupportedCity } from './cadastru-streets/supported-cities.js';

export function auctionsConfigured() {
  return Boolean(process.env.AUCTIONS_API_URL || (process.env.NODE_ENV === 'production' &&
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY));
}

function auctionApiUrl() {
  return process.env.AUCTIONS_API_URL ||
    (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8790' : '');
}

function textKey(value) {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function localityKey(value) {
  const city = resolveSupportedCity(value);
  return textKey(city ? localitySearchName(city) : value);
}

function cadastralKey(value) {
  const number = value.replace(/\s*\.\s*/g, '.').replace(/^(\d{7})(\d{1,4})(?=\.|$)/, '$1.$2');
  const [section, parcel, ...parts] = number.split('.');
  return [section, String(Number(parcel)).padStart(3, '0'), ...parts].join('.');
}

async function requestIndexedAuctions(action, payload) {
  try {
    const { supabaseAdmin } = await import('./supabase-admin.js');
    const { data, error } = await supabaseAdmin.rpc('catdai_auction_query', {
      p_action: action, p_payload: payload,
    }).abortSignal(AbortSignal.timeout(5000));
    if (error) return { state: 'unavailable' };
    return data ? { state: 'ready', data } : { state: 'not-found' };
  } catch {
    return { state: 'unavailable' };
  }
}

async function requestAuctionData(base, path) {
  try {
    const endpoint = new URL(base);
    if (!['http:', 'https:'].includes(endpoint.protocol) || endpoint.username || endpoint.password) {
      return { state: 'unavailable' };
    }
    const url = new URL(path.slice(1), `${endpoint.origin}${endpoint.pathname.replace(/\/$/, '')}/`);
    const response = await fetch(url, {
      headers: { Accept: 'application/json' },
      ...(process.env.NODE_ENV === 'development' ? { cache: 'no-store' } : { next: { revalidate: 120 } }),
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    });
    if (response.status === 404) return { state: 'not-found' };
    if (response.status === 400) return { state: 'invalid' };
    if (!response.ok) return { state: 'unavailable' };
    return { state: 'ready', data: await response.json() };
  } catch {
    return { state: 'unavailable' };
  }
}

export async function getAuctionList(values, page) {
  const base = auctionApiUrl();
  const result = base
    ? await requestAuctionData(base, auctionListPath(values, page))
    : await requestIndexedAuctions('list', {
      ...auctionListQuery(values, page),
      locality: values.locality ? localityKey(values.locality) : undefined,
      district: values.district ? textKey(values.district) : undefined,
      cadastral_number: values.cadastral_number ? cadastralKey(values.cadastral_number) : undefined,
    });
  if (result.state !== 'ready') return result;
  const { data } = result;
  if (!Array.isArray(data?.data) || !Number.isSafeInteger(data.total) || data.total < 0 ||
      data.data.some(lot => !validAuctionId(lot?.id))) return { state: 'unavailable' };
  return result;
}

export async function getAuction(id) {
  if (!validAuctionId(id)) return { state: 'not-found' };
  const base = auctionApiUrl();
  const result = base ? await requestAuctionData(base, `/auctions/${id}`) : await requestIndexedAuctions('detail', { id });
  if (result.state === 'ready' && !validAuctionId(result.data?.id)) return { state: 'unavailable' };
  return result;
}

function previewLot({ id, status, property_type, transaction_type, locality }) {
  return { id, status: status ?? 'unknown', property_type, transaction_type, locality };
}

export async function getAuctionListPreview(search) {
  const { values, page, issue } = readAuctionPreviewSearch(search);
  if (issue) return { state: 'invalid' };
  const result = await getAuctionList(values, page);
  if (result.state !== 'ready') return result;
  return { state: 'ready', data: { total: result.data.total, data: result.data.data.map(previewLot) } };
}

export async function getAuctionPreview(id) {
  const result = await getAuction(id);
  return result.state === 'ready' ? { state: 'ready', data: previewLot(result.data) } : result;
}
