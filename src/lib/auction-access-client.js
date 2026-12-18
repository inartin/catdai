const recent = new Map();
const pending = new Map();
let owner = null;

export function setAuctionAccessOwner(token) {
  if (owner === token) return;
  owner = token;
  recent.clear();
  pending.clear();
}

export function cachedAuctionAccess(token, endpoint) {
  if (owner !== token) return null;
  const entry = recent.get(endpoint);
  return entry?.freshUntil > Date.now() && (entry.status !== 'paid' || entry.expiresAt > Date.now()) ? entry : null;
}

export function auctionAccessStillValid(access) {
  return access?.status !== 'paid' || access.expiresAt > Date.now();
}

export function requestAuctionAccess(token, endpoint, force = false) {
  setAuctionAccessOwner(token);
  const cached = cachedAuctionAccess(token, endpoint);
  if (!force && cached) return Promise.resolve(cached);
  if (pending.has(endpoint)) return pending.get(endpoint);

  const started = performance.now();
  const request = (async () => {
    const base = { token, endpoint };
    try {
      const response = await fetch(endpoint, {
        headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: AbortSignal.timeout(12_000),
      });
      if (!response.ok) return { ...base, status: response.status === 403 ? 'locked' : 'unavailable' };
      const { result, remainingMs, source } = await response.json();
      const remaining = remainingMs - (performance.now() - started);
      if (!Number.isFinite(remaining) || remaining <= 0) return { ...base, status: 'locked' };
      return { ...base, status: 'paid', result, source, expiresAt: Date.now() + remaining };
    } catch {
      return { ...base, status: 'unavailable' };
    }
  })().then(access => {
    if (owner === token && pending.get(endpoint) === request) {
      recent.delete(endpoint);
      if (access.status !== 'unavailable' && access.result?.state !== 'unavailable') {
        recent.set(endpoint, { ...access, freshUntil: Date.now() + (access.status === 'paid' ? 20_000 : 3000) });
        if (recent.size > 24) recent.delete(recent.keys().next().value);
      }
    }
    return access;
  }).finally(() => {
    if (owner === token && pending.get(endpoint) === request) pending.delete(endpoint);
  });
  pending.set(endpoint, request);
  return request;
}
