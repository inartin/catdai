// Run with pnpm exec node --experimental-vm-modules scripts/test-auction-preview.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import * as auctionSearch from '../src/lib/auction-search.js';
import { cachedAuctionAccess, requestAuctionAccess, setAuctionAccessOwner } from '../src/lib/auction-access-client.js';

const cadastralNumber = '0100313.141.01.074';
const lot = {
  id: 'a'.repeat(64), status: 'announced', property_type: 'apartment', transaction_type: 'rent',
  title: `Apartament ${cadastralNumber}`, locality: 'Chișinău', district: 'Centru',
  full_address: 'str. București 12', property_area_m2: 56.5, land_area_m2: null,
  starting_price: 980000, currency: 'MDL', auction_date: '2027-01-20', auction_time: '10:00',
  price_terms: 'lei/lună', application_deadline: '2027-01-18', application_deadline_time: '17:00',
  application_deadline_terms: 'Până la data de 18.01.2027, la str. București 12',
  lease_duration: '5 ani', auction_type: 'public', auction_location: 'str. Test 21',
  publication_date: '2026-12-17', cadastral_number: cadastralNumber, cadastral_numbers: [cadastralNumber],
  edition_number: '501-504', source_url: 'https://monitorul.gov.md/edition/501-504',
  organizer_name: 'Organizer', contacts: ['office@example.test'], description: 'Full lot description',
  participation_fee: 500, required_deposit: 10000, deposit_terms: 'Deposit of 10,000 lei',
  special_conditions: 'Special terms', previous_auction_id: 'c'.repeat(64), previous_starting_price: 850000,
};
const otherLot = {
  ...lot, id: 'b'.repeat(64), title: 'Rectificare M.O. nr. 501-504', cadastral_number: null, cadastral_numbers: [],
  full_address: 'str. București 12, nr. cadastral 0100313141.01.074', starting_price: null,
  application_deadline: null, application_deadline_time: null, application_deadline_terms: 'cu 3 zile înainte de licitație',
  lease_duration: '5 ani, contact office@example.test', previous_auction_id: null, previous_starting_price: null,
  source_url: null, publication_sources: [{ source_url: 'https://example.test/' }], status_history: [],
  organizer_name: null, contacts: [], participation_fee: null, required_deposit: null, deposit_terms: null, special_conditions: null,
};
let requested;
let upstreamRequests = 0;
let indexedRequests = 0;
let revision = '1';
const redis = new Map();
const context = vm.createContext({
  process: { env: { AUCTIONS_API_URL: 'https://auctions.test/' } }, URL, URLSearchParams, AbortSignal,
  fetch: async url => {
    requested = url;
    upstreamRequests += 1;
    return Response.json(url.pathname === '/auctions' ? { total: 2, data: [lot, otherLot] }
      : url.pathname.endsWith(otherLot.id) ? otherLot : lot);
  },
});
const dependencies = {
  'node:crypto': crypto,
  './auction-search.js': auctionSearch,
  './auction-source.js': { getAuctionSource: () => ({ url: 'https://monitorul.gov.md/' }) },
  './cache.js': {
    getSharedCacheClient: async () => ({}),
    getSharedCache: async key => redis.get(key) ?? null,
    setSharedCache: async (key, value, ttl) => { redis.set(key, { value, ttl }); return true; },
  },
  './cadastru-streets/locality-catalogue.js': { localitySearchName: city => city },
  './cadastru-streets/supported-cities.js': { resolveSupportedCity: () => null },
};
const api = new vm.SourceTextModule(await readFile('src/lib/auctions-api.js', 'utf8'), {
  context,
  importModuleDynamically: async specifier => {
    assert.equal(specifier, './supabase-admin.js');
    const dependency = new vm.SyntheticModule(['supabaseAdmin'], function () {
      this.setExport('supabaseAdmin', {
        rpc: (name, { p_action } = {}) => ({
          abortSignal: async () => {
            if (name === 'catdai_auction_cache_revision') return { data: revision };
            indexedRequests += 1;
            return { data: p_action === 'list' ? { total: 2, data: [lot, otherLot] } : lot };
          },
        }),
      });
    }, { context });
    await dependency.link(() => { throw new Error('Unexpected dependency'); });
    await dependency.evaluate();
    return dependency;
  },
});
await api.link(specifier => {
  const exports = dependencies[specifier];
  assert(exports, specifier);
  return new vm.SyntheticModule(Object.keys(exports), function () {
    for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
  }, { context });
});
await api.evaluate();
const { getAuction, getAuctionList, getAuctionListPreview, getAuctionPreview } = api.namespace;

const preview = await getAuctionListPreview({ cadastral_number: cadastralNumber, sort: 'price_low', currency: 'MDL', min_price: '100000' });
assert.equal(preview.state, 'ready');
assert.equal(preview.data.total, 2);
const [card, otherCard] = preview.data.data;
for (const field of ['locality', 'district', 'full_address', 'property_area_m2', 'land_area_m2', 'starting_price',
  'currency', 'auction_date', 'auction_time', 'publication_date']) {
  assert.equal(card[field], lot[field], field);
}
assert.equal(card.title, 'Apartament …');
assert.equal(card.has_cadastral_number, true);
assert.equal(otherCard.has_cadastral_number, false);
assert.equal(otherCard.starting_price, null);
assert.equal(otherCard.title, 'Rectificare …');
assert(!otherCard.full_address.includes('0100313141'));
for (const field of ['cadastral_number', 'cadastral_numbers', 'edition_number', 'source_url', 'organizer_name', 'description']) {
  assert(!Object.hasOwn(card, field), `Public card must omit ${field}`);
}
assert(!JSON.stringify(preview).includes(cadastralNumber));
assert(!JSON.stringify(preview).includes(lot.edition_number));
assert.equal(requested.pathname, '/auctions');
assert.equal(requested.searchParams.get('sort'), 'price');
assert.equal(requested.searchParams.get('order'), 'asc');
assert.equal(requested.searchParams.get('currency'), 'MDL');
assert.equal(requested.searchParams.get('min_price'), '100000');
const sameQuery = auctionSearch.readAuctionSearch({ sort: 'price_low', currency: 'MDL', min_price: '100000' });
const beforePaidList = upstreamRequests;
assert.equal((await getAuctionList(sameQuery.values, sameQuery.page)).data.data[0].cadastral_number, cadastralNumber);
assert.equal(upstreamRequests, beforePaidList, 'Public and paid list reads reuse the same private index data');

const { values, page } = auctionSearch.readAuctionSearch({});
assert.deepEqual((await getAuctionList(values, page)).data.data[0], lot);
const beforeDetail = upstreamRequests;
const [paidDetail, publicDetail] = await Promise.all([getAuction(lot.id), getAuctionPreview(lot.id)]);
assert.deepEqual(paidDetail.data, lot);
assert.equal(upstreamRequests, beforeDetail + 1, 'Concurrent public and paid detail reads share one index request');
const detail = publicDetail.data;
for (const field of ['id', 'status', 'property_type', 'transaction_type', 'locality', 'district', 'property_area_m2',
  'land_area_m2', 'starting_price', 'currency', 'auction_date', 'auction_time', 'application_deadline',
  'application_deadline_time', 'lease_duration', 'auction_type', 'price_terms']) {
  assert.equal(detail[field], lot[field], `Public detail must include ${field}`);
}
for (const field of ['full_address', 'cadastral_number', 'cadastral_numbers', 'title', 'description', 'auction_location',
  'organizer_name', 'contacts', 'participation_fee', 'required_deposit', 'deposit_terms', 'special_conditions',
  'edition_number', 'source_url', 'previous_auction_id', 'previous_starting_price']) {
  assert(!Object.hasOwn(detail, field), `Public detail must omit ${field}`);
}
assert.equal(detail.application_deadline_terms, null, 'Structured deadlines do not need the original quote');
assert.equal(detail.paid_availability.previous_auction, true);
assert.equal(detail.paid_availability.official_notice, true);
assert.equal(detail.paid_availability.address, true);
assert.equal(detail.paid_availability.cadastral_number, true);
assert.equal(detail.paid_availability.fee, true);
assert.equal(detail.paid_availability.deposit, true);
assert.equal(detail.paid_availability.contact, true);
assert.equal(detail.paid_availability.restrictions, false);
assert(Object.values(detail.paid_availability).every(value => typeof value === 'boolean'));
const otherDetail = (await getAuctionPreview(otherLot.id)).data;
assert.equal(otherDetail.application_deadline_terms, otherLot.application_deadline_terms);
assert.equal(otherDetail.lease_duration, null, 'Mixed timing and contact quotes stay private');
for (const field of ['previous_auction', 'official_notice', 'cadastral_number', 'organizer', 'contact', 'fee', 'deposit', 'conditions', 'updates']) {
  assert.equal(otherDetail.paid_availability[field], false, `Missing ${field} is visible to free viewers`);
}
assert([...redis.values()].every(entry => entry.ttl === 60), 'External preview data expires after one minute');

delete context.process.env.AUCTIONS_API_URL;
context.process.env.SUPABASE_URL = 'https://index.test';
const historical = auctionSearch.readAuctionSearch({ status: 'all' });
await getAuctionList(historical.values, historical.page);
await getAuctionList(historical.values, historical.page);
assert.equal(indexedRequests, 1, 'Indexed historical results are reused in Redis');
assert([...redis.values()].some(entry => entry.ttl === 86_400), 'Versioned historical data uses a daily TTL');
await getAuctionList(values, page);
assert.equal([...redis.values()].at(-1).ttl, 60, 'Open results refresh before the next daily import');
revision = '2';
for (const key of redis.keys()) if (key.endsWith(':revision')) redis.delete(key);
await getAuctionList(historical.values, historical.page);
assert.equal(indexedRequests, 3, 'An index revision change invalidates the historical result');
revision = null;
for (const key of redis.keys()) if (key.endsWith(':revision')) redis.delete(key);
await getAuctionList(historical.values, historical.page);
assert.equal([...redis.values()].at(-1).ttl, 60, 'An unavailable revision safely falls back to a short TTL');

const endpoint = auctionSearch.auctionAccessEndpoint('ro', {}, lot.id);
assert.equal(endpoint, `/api/auctions?id=${lot.id}&lang=ro`);
let accessRequests = 0;
let accessStatus = 200;
globalThis.fetch = async () => {
  accessRequests += 1;
  return accessStatus === 200 ? Response.json({ result: paidDetail, remainingMs: 60_000 }) : new Response(null, { status: accessStatus });
};
const firstRequest = requestAuctionAccess('token-one', endpoint);
const secondRequest = requestAuctionAccess('token-one', endpoint);
assert.equal(firstRequest, secondRequest, 'Warmup and the page share an in-flight request');
await firstRequest;
assert.equal(cachedAuctionAccess('token-one', endpoint).status, 'paid');
assert.equal((await requestAuctionAccess('token-one', endpoint)).result.data.id, lot.id);
assert.equal(accessRequests, 1, 'Navigation reuses a recent verified result');
assert.equal(cachedAuctionAccess('token-two', endpoint), null, 'Paid results cannot be reused by another token');
accessStatus = 403;
assert.equal((await requestAuctionAccess('token-one', endpoint, true)).status, 'locked');
assert.equal(cachedAuctionAccess('token-one', endpoint).status, 'locked', 'A fresh denial replaces paid data');
setAuctionAccessOwner(null);
assert.equal(cachedAuctionAccess('token-one', endpoint), null);

const database = await PGlite.create();
try {
  await database.exec(`
    CREATE SCHEMA catdai_auctions;
    CREATE TABLE catdai_auctions.lots (id text primary key);
    CREATE TABLE catdai_auctions.documents (id text primary key, active_version text);
    INSERT INTO catdai_auctions.documents VALUES ('doc', 'v1');
    CREATE ROLE service_role BYPASSRLS;
    CREATE ROLE anon;
    CREATE ROLE authenticated;
    GRANT USAGE ON SCHEMA catdai_auctions TO service_role;
    GRANT ALL ON catdai_auctions.lots, catdai_auctions.documents TO service_role;
  `);
  const migration = await readFile('supabase/migrations/20261218141756_auction_cache_revision.sql', 'utf8');
  await database.exec(migration);
  await database.exec(migration);
  await database.exec('SET ROLE service_role');
  const readRevision = async () => (await database.query('SELECT public.catdai_auction_cache_revision() AS revision')).rows[0].revision;
  assert.equal(await readRevision(), '0');
  await database.exec("INSERT INTO catdai_auctions.lots VALUES ('lot')");
  assert.equal(await readRevision(), '1', 'Published lots advance the cache revision');
  await database.exec("UPDATE catdai_auctions.documents SET active_version = 'v2' WHERE id = 'doc'");
  assert.equal(await readRevision(), '2', 'Activating a document revision advances the same counter');
  await database.exec("UPDATE catdai_auctions.lots SET id = 'corrected' WHERE id = 'lot'");
  assert.equal(await readRevision(), '3', 'Direct corrections also invalidate cached results');
  await database.exec('RESET ROLE; SET ROLE anon');
  await assert.rejects(database.query('SELECT public.catdai_auction_cache_revision()'));
} finally {
  await database.close();
}

console.log('Auction list and detail access checks passed.');
