import { auctionListPath } from './auction-search';

const idPattern = /^[a-f0-9]{64}$/;
export const validAuctionId = value => typeof value === 'string' && idPattern.test(value);

async function requestAuctionData(path) {
  const base = process.env.AUCTIONS_API_URL ||
    (process.env.NODE_ENV === 'development' ? 'http://127.0.0.1:8790' : '');
  if (!base) return { state: 'unavailable' };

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
  const result = await requestAuctionData(auctionListPath(values, page));
  if (result.state !== 'ready') return result;
  const { data } = result;
  if (!Array.isArray(data?.data) || !Number.isSafeInteger(data.total) || data.total < 0 ||
      data.data.some(lot => !validAuctionId(lot?.id))) return { state: 'unavailable' };
  return result;
}

export async function getAuction(id) {
  if (!validAuctionId(id)) return { state: 'not-found' };
  const result = await requestAuctionData(`/auctions/${id}`);
  if (result.state === 'ready' && !validAuctionId(result.data?.id)) return { state: 'unavailable' };
  return result;
}
