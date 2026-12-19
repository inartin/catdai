import { createHash } from 'node:crypto';
import { auctionListPath, auctionListQuery, gazetteUrl, readAuctionPreviewSearch, validAuctionId } from './auction-search.js';
import { getAuctionSource } from './auction-source.js';
import { getSharedCache, getSharedCacheClient, setSharedCache } from './cache.js';
import { localitySearchName } from './cadastru-streets/locality-catalogue.js';
import { resolveSupportedCity } from './cadastru-streets/supported-cities.js';
import { auctionCadastralDetails, previewAuctionCadastralDetails } from './auction-cadastral-display.js';

const auctionCache = new Map();
const pendingAuctions = new Map();
const pendingRevisions = new Map();
const fallbackDuration = 30_000;
const cacheLimit = 100;
const revisionTtl = 60;
const longCacheTtl = 24 * 60 * 60;
const openCacheTtl = 60;

function auctionCacheHash(value) {
  return createHash('sha256').update(value).digest('hex');
}

async function indexedRevision(namespace) {
  const key = `${namespace}:revision`;
  const cached = await getSharedCache(key);
  if (typeof cached?.value === 'string') return cached.value;
  if (pendingRevisions.has(key)) return pendingRevisions.get(key);
  const pending = (async () => {
    let revision = 'unversioned';
    try {
      const { supabaseAdmin } = await import('./supabase-admin.js');
      const { data, error } = await supabaseAdmin.rpc('catdai_auction_cache_revision').abortSignal(AbortSignal.timeout(3000));
      if (!error && typeof data === 'string' && /^\d+$/.test(data)) revision = data;
    } catch { /* Keep short-lived caching available while the migration or index is unavailable. */ }
    await setSharedCache(key, revision, revisionTtl);
    return revision;
  })().finally(() => pendingRevisions.delete(key));
  pendingRevisions.set(key, pending);
  return pending;
}

async function cachedAuctionData(key, { base, shortLived = false }, load) {
  const cached = auctionCache.get(key);
  if (cached?.expiresAt > Date.now()) return cached.result;
  if (pendingAuctions.has(key)) return pendingAuctions.get(key);

  const pending = (async () => {
    let sharedKey;
    let ttl = openCacheTtl;
    if (await getSharedCacheClient()) {
      const namespace = `catdai:auctions:v1:${auctionCacheHash(JSON.stringify([process.env.NODE_ENV, base || process.env.SUPABASE_URL]))}`;
      const revision = base ? 'external' : await indexedRevision(namespace);
      // Open lists and attached cadastral records can change independently of an import.
      if (!shortLived && !base && revision !== 'unversioned') ttl = longCacheTtl;
      sharedKey = `${namespace}:${revision}:${auctionCacheHash(key)}`;
      const shared = await getSharedCache(sharedKey);
      if (shared?.value?.state === 'ready') return shared.value;
    }
    const result = await load();
    if (result.state === 'ready') {
      const saved = sharedKey && await setSharedCache(sharedKey, result, ttl);
      if (!saved) {
        auctionCache.delete(key);
        auctionCache.set(key, { result, expiresAt: Date.now() + fallbackDuration });
        if (auctionCache.size > cacheLimit) auctionCache.delete(auctionCache.keys().next().value);
      }
    }
    return result;
  })().finally(() => pendingAuctions.delete(key));
  pendingAuctions.set(key, pending);
  return pending;
}

export function auctionsConfigured() {
  return Boolean(process.env.AUCTIONS_API_URL || (process.env.NODE_ENV === 'production' &&
    process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_KEY));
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

function auctionCadastralNumbers(lot) {
  const publishedNumbers = Array.isArray(lot.cadastral_numbers) && lot.cadastral_numbers.length
    ? lot.cadastral_numbers : [lot.cadastral_number];
  return [...new Set(publishedNumbers.filter(number => typeof number === 'string')
    .map(number => number.replace(/\./g, '')).filter(number => /^\d+$/.test(number)))].sort();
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
      cache: 'no-store',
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
  const base = process.env.AUCTIONS_API_URL;
  const path = base ? auctionListPath(values, page) : null;
  const payload = base ? null : {
    ...auctionListQuery(values, page),
    locality: values.locality ? localityKey(values.locality) : undefined,
    district: values.district ? textKey(values.district) : undefined,
    cadastral_number: values.cadastral_number ? cadastralKey(values.cadastral_number) : undefined,
  };
  const result = await cachedAuctionData(JSON.stringify([base, 'list', path ?? payload]), { base, shortLived: values.status === 'open' }, async () => {
    const result = base ? await requestAuctionData(base, path) : await requestIndexedAuctions('list', payload);
    if (result.state !== 'ready') return result;
    const { data } = result;
    if (!Array.isArray(data?.data) || !Number.isSafeInteger(data.total) || data.total < 0 ||
        data.data.some(lot => !validAuctionId(lot?.id))) return { state: 'unavailable' };
    return result;
  });
  if (result.state !== 'ready') return result;

  const lots = result.data.data;
  const lotNumbers = lots.map(auctionCadastralNumbers);
  const numbers = [...new Set(lotNumbers.flat())].sort();
  const availability = numbers.length ? await cachedAuctionData(JSON.stringify([base, 'cadastral-availability', numbers]), { base, shortLived: true }, async () => {
    try {
      const { supabaseAdmin } = await import('./supabase-admin.js');
      const { data, error } = await supabaseAdmin.rpc('catdai_auction_cadastral_availability', {
        p_numbers: numbers,
      }).abortSignal(AbortSignal.timeout(5000));
      return !error && Array.isArray(data) ? { state: 'ready', data } : { state: 'unavailable' };
    } catch {
      return { state: 'unavailable' };
    }
  }) : { state: 'ready', data: [] };
  const availableNumbers = new Set(availability.state === 'ready' ? availability.data : []);
  return { state: 'ready', data: { ...result.data, data: lots.map((lot, index) => ({
    ...lot, has_cadastral_data: lotNumbers[index].some(number => availableNumbers.has(number)),
  })) } };
}

export async function getAuction(id, lang = 'ro') {
  if (!validAuctionId(id)) return { state: 'not-found' };
  const base = process.env.AUCTIONS_API_URL;
  const result = await cachedAuctionData(JSON.stringify([base, 'detail', id]), { base }, async () => {
    const result = base ? await requestAuctionData(base, `/auctions/${id}`) : await requestIndexedAuctions('detail', { id });
    if (result.state === 'ready' && !validAuctionId(result.data?.id)) return { state: 'unavailable' };
    return result;
  });
  if (result.state !== 'ready') return result;

  const lot = result.data;
  const numbers = auctionCadastralNumbers(lot);
  const cadastral = numbers.length ? await cachedAuctionData(JSON.stringify([base, 'cadastral', numbers]), { base, shortLived: true }, async () => {
    try {
      const { getAuctionCadastruRecords } = await import('./cadastru-records.js');
      return { state: 'ready', data: await getAuctionCadastruRecords(numbers) };
    } catch {
      return { state: 'unavailable' };
    }
  }) : { state: 'ready', data: [] };
  const records = cadastral.state === 'ready' ? cadastral.data.map(payload => auctionCadastralDetails(payload, lang)) : [];
  return { state: 'ready', data: { ...lot, cadastral_data: records,
    cadastral_data_partial: records.length > 0 && records.length < numbers.length } };
}

function previewLot({ id, status, property_type, transaction_type, locality }) {
  return { id, status: status ?? 'unknown', property_type, transaction_type, locality };
}

function publicListText(value) {
  if (typeof value !== 'string') return null;
  // Published titles and addresses are quotes and may contain protected identifiers.
  return value
    .replace(/(?<!\d)\d{7}(?:\d{1,4}|\s*\.\s*\d{1,4})(?:\s*\.\s*\d{1,4}){0,2}(?!\d|\s*\.\s*\d)/g, '…')
    .replace(/(?:\bMonitorul(?:ui)?\s+Oficial|\bmonitorul\.gov\.md|\bOfficial\s+Gazette|\bM\.?\s*O\.?(?=\s*(?:nr\.?|№))|Официальн\p{L}*\s+монитор\p{L}*|\bedi[țţt]i(?:a|ei)|выпуск(?:а|е)?)[^;]*/giu, '…')
    .trim() || null;
}

function previewListLot(lot) {
  const { property_area_m2, land_area_m2, starting_price, currency, auction_date, auction_time, publication_date } = lot;
  return {
    ...previewLot(lot),
    title: publicListText(lot.title),
    locality: publicListText(lot.locality),
    district: publicListText(lot.district),
    full_address: publicListText(lot.full_address),
    property_area_m2, land_area_m2, starting_price, currency, auction_date, auction_time, publication_date,
    has_cadastral_number: Boolean(lot.cadastral_number || lot.cadastral_numbers?.length === 1),
    has_cadastral_data: lot.has_cadastral_data,
  };
}

function publicDetailTerm(value, lot) {
  const text = publicListText(value);
  if (!text) return null;
  // Timing quotes can also contain the venue, contact details or participation terms.
  const protectedQuotes = [lot.full_address, lot.auction_location, lot.organizer_name, lot.participation_fee_terms,
    lot.deposit_terms, lot.special_conditions, lot.encumbrances, ...(Array.isArray(lot.contacts) ? lot.contacts : [])];
  if (/(?:https?:\/\/|www\.|@|\b(?:str(?:ada)?\.|bd\.|b-dul|telefon(?:ul)?|tel\.|tax[ăa] de participare|acont(?:ul)?)|ул\.|тел\.|задаток)/iu.test(text)) return null;
  return protectedQuotes.some(quote => typeof quote === 'string' && quote.trim() &&
    text.toLowerCase().includes(quote.trim().toLowerCase())) ? null : text;
}

const descriptionProperty = [
  String.raw`(?:lot de )?teren(?:ul|uri)?(?:\s+(?:agricol(?:e)?|pentru construc[țţt]ii))?`,
  String.raw`apartament(?:ul|e)?|cas[ăa](?:\s+de locuit(?:\s+individual[ăa])?)?|garaj(?:ul|e)?`,
  String.raw`cl[ăa]dir[ei](?:\s+(?:reziden[țţt]ial[ăae]|comercial[ăae]))?|construc[țţt]i[ei](?:\s+accesori[ei])?`,
  String.raw`spa[țţt]i[ui](?:\s+(?:comercial(?:e)?|nelocativ(?:e)?))?|[îi]nc[ăa]per[ei](?:\s+nelocativ[ăae])?`,
  'земельный участок|(?:индивидуальный )?жилой дом|(?:индивидуальным )?жилым домом|квартир[аы]',
  'нежилое помещение|гараж|хозяйственные постройки',
].join('|');
const descriptionArea = String.raw`(?:(?:suprafa[țţt][ăa](?:\s+(?:total[ăa]|util[ăa]|locativ[ăa]))?|(?:общей\s+|жилой\s+)?площадью)(?:\s+de)?\s+)?(?:\d{1,3}\s\d{3}|\d{1,6})(?:[,.]\d{1,6})?\s*(?:ha|m²|m2|m\.?\s*p\.?|га|м²|м2|кв\.?\s*м\.?)`;
const descriptionCount = String.raw`\d{1,3}\s+(?:camere|od[ăa]i|construc[țţt]ii(?:\s+accesorii)?|garaje|комнат[аы]?|(?:хозяйственн(?:ые|ых)\s+)?постро(?:йки|ек))`;
const descriptionConnector = String.raw`(?:(?:cu|[șşs]i|inclusiv|с|и)\s+)?`;
const descriptionFact = `(?:${descriptionProperty}|${descriptionArea}|${descriptionCount})`;
const safeDescriptionClause = new RegExp(`^${descriptionConnector}${descriptionFact}(?:\\s+${descriptionConnector}${descriptionFact})*(?![\\p{L}\\p{N}])`, 'iu');

function publicPropertyDescription(value) {
  if (typeof value !== 'string') return null;
  // Notice descriptions are untrusted quotes. Only publish recognized physical property facts.
  return value.split(/(?<!\d),|,(?!\d)|[;\r\n]/u)
    .map(clause => clause.trim().match(safeDescriptionClause)?.[0])
    .filter(Boolean).join(', ') || null;
}

function publicPriceTerms(value) {
  if (typeof value !== 'string') return null;
  return value.match(/(?:(?:MDL|EUR|USD|RON|RUB|UAH|GBP|CHF|lei(?:\s+moldovenești)?|euro|ле(?:ев|я)|евро)\s*)?(?:\/\s*(?:an|lun[ăa]|год|месяц)|pe\s+(?:an|lun[ăa])|(?:в|за)\s+(?:год|месяц)|\banual\b|\blunar\b)(?!\p{L})/iu)?.[0] ?? null;
}

function paidDetailAvailability(lot) {
  const hasText = value => typeof value === 'string' && value.trim() !== '';
  const hasTextIn = values => Array.isArray(values) && values.some(hasText);
  const sourceOrigin = new URL(getAuctionSource('ro').url).origin;
  const publications = Array.isArray(lot.publication_sources) ? lot.publication_sources : [];
  return {
    address: hasText(lot.full_address),
    cadastral_number: hasText(lot.cadastral_number) || hasTextIn(lot.cadastral_numbers),
    restrictions: hasText(lot.encumbrances),
    venue: hasText(lot.auction_location),
    fee: hasText(lot.participation_fee_terms) || Number.isFinite(lot.participation_fee),
    deposit: hasText(lot.deposit_terms) || Number.isFinite(lot.required_deposit) || Number.isFinite(lot.deposit_percent),
    round: Number.isFinite(lot.auction_round),
    organizer: hasText(lot.organizer_name),
    contact: hasTextIn(lot.contacts),
    conditions: hasText(lot.special_conditions),
    official_notice: Boolean(gazetteUrl(lot.source_url, sourceOrigin)) || publications.some(item => gazetteUrl(item?.source_url, sourceOrigin)),
    previous_auction: validAuctionId(lot.previous_auction_id),
    updates: validAuctionId(lot.amends_id) || (Array.isArray(lot.status_history) && lot.status_history.some(item => validAuctionId(item?.id))),
  };
}

function previewDetailLot(lot) {
  const { property_area_m2, land_area_m2, starting_price, currency, auction_date, auction_time,
    application_deadline, application_deadline_time, auction_type } = lot;
  return {
    ...previewLot(lot),
    locality: publicListText(lot.locality),
    district: publicListText(lot.district),
    description: publicPropertyDescription(lot.description),
    property_area_m2, land_area_m2, starting_price, currency, auction_date, auction_time,
    application_deadline, application_deadline_time, auction_type,
    lease_duration: publicDetailTerm(lot.lease_duration, lot),
    application_deadline_terms: application_deadline || application_deadline_time ? null : publicDetailTerm(lot.application_deadline_terms, lot),
    price_terms: publicPriceTerms(lot.price_terms),
    paid_availability: paidDetailAvailability(lot),
    cadastral_data: lot.cadastral_data.map(previewAuctionCadastralDetails),
    cadastral_data_partial: lot.cadastral_data_partial,
  };
}

export async function getAuctionListPreview(search) {
  const { values, page, issue } = readAuctionPreviewSearch(search);
  if (issue) return { state: 'invalid' };
  const result = await getAuctionList(values, page);
  if (result.state !== 'ready') return result;
  return { state: 'ready', data: { total: result.data.total, data: result.data.data.map(previewListLot) } };
}

export async function getAuctionPreview(id, lang) {
  const result = await getAuction(id, lang);
  return result.state === 'ready' ? { state: 'ready', data: previewDetailLot(result.data) } : result;
}
