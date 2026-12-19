// Run with pnpm exec node --experimental-vm-modules scripts/test-auction-preview.mjs
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import * as crypto from 'node:crypto';
import { PGlite } from '@electric-sql/pglite';
import * as auctionSearch from '../src/lib/auction-search.js';
import { cachedAuctionAccess, requestAuctionAccess, setAuctionAccessOwner } from '../src/lib/auction-access-client.js';
import { loadAppModule } from './lib/load-app-module.mjs';

const cadastralNumber = '0100313.141.01.074';
const linkedLandNumber = '0100313.142';
const missingNumber = '0100313.143';
const publicDescription = 'teren, suprafața de 0,1311 ha, cu casă de locuit individuală, suprafața de 123,6 m.p., cu 4 construcții accesorii';
const rectangle = (x, y, size) => ({ type: 'Polygon', coordinates: [[[x, y], [x + size, y],
  [x + size, y + size], [x, y + size], [x, y]]] });
const linkedRecords = [
  { cadastral_number: cadastralNumber, apartment: { address: 'str. Registry 123, ap. 74', area_m2: 56.72, floor: 5,
    destination: 'Locativ', estimated_value_lei: '765432', restrictions: 'Registry restriction' },
    map_location: { latitude: 47.012345, longitude: 28.812345 },
    building: { cadastral_number: '0100313.141.01', total_floors: 9, construction_year: 1998, map_geometry: rectangle(28.8123, 47.0123, 0.0001) },
    data_freshness: { property: { fetched_at: '2026-12-12T10:00:00Z' } } },
  { cadastral_number: linkedLandNumber, lands: [{ cadastral_number: linkedLandNumber, area_m2: '497.23', land_use: 'Agricol',
    map_geometry: rectangle(28.823, 47.023, 0.0005) }],
    buildings: ['04', '05', '01'].map((suffix, index) => ({ cadastral_number: `${linkedLandNumber}.${suffix}`, area_m2: 18,
      map_geometry: rectangle(28.82305 + index * 0.0001, 47.02305, 0.00005) })) },
];
const lot = {
  id: 'a'.repeat(64), status: 'announced', property_type: 'apartment', transaction_type: 'rent',
  title: `Apartament ${cadastralNumber}`, locality: 'Chișinău', district: 'Centru',
  full_address: 'str. București 12', property_area_m2: 56.5, land_area_m2: null,
  starting_price: 980000, currency: 'MDL', auction_date: '2027-01-20', auction_time: '10:00',
  price_terms: 'lei/lună', application_deadline: '2027-01-18', application_deadline_time: '17:00',
  application_deadline_terms: 'Până la data de 18.01.2027, la str. București 12',
  lease_duration: '5 ani', auction_type: 'public', auction_location: 'str. Test 21',
  publication_date: '2026-12-17', cadastral_number: cadastralNumber, cadastral_numbers: [cadastralNumber, linkedLandNumber, missingNumber],
  edition_number: '501-504', source_url: 'https://monitorul.gov.md/edition/501-504',
  organizer_name: 'Organizer', contacts: ['office@example.test'],
  description: `${publicDescription} situate pe str. București 12, nr. cadastral ${cadastralNumber}; București 12; Organizer; str. Test 21; 069123456; office@example.test; taxa de participare 500 lei; Deposit of 10,000 lei; Special terms; Monitorul Oficial nr. 501-504; https://monitorul.gov.md/edition/501-504`,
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
  description: 'București 12, 0100313141.01.074, office@example.test',
};
const russianDescription = 'земельный участок, площадью 0,1311 га, с индивидуальным жилым домом, общей площадью 123,6 кв. м., 4 хозяйственные постройки';
const russianLot = { ...otherLot, id: 'd'.repeat(64),
  description: `${russianDescription}, ул. Пушкина 12, кадастровый номер 0100313.141.01.074, задаток 10000 леев` };
const numberOnlyLot = { ...otherLot, id: 'e'.repeat(64), cadastral_number: missingNumber };
const multiPropertyLot = { ...otherLot, id: 'f'.repeat(64), cadastral_numbers: [missingNumber, linkedLandNumber] };
const listData = { total: 4, data: [lot, otherLot, numberOnlyLot, multiPropertyLot] };
let requested;
let upstreamRequests = 0;
let indexedRequests = 0;
let cadastralRequests = 0;
let availabilityRequests = 0;
let availabilityError = false;
const availableNumbers = linkedRecords.map(record => record.cadastral_number.replace(/\./g, ''));
let revision = '1';
const redis = new Map();
const context = vm.createContext({
  process: { env: { AUCTIONS_API_URL: 'https://auctions.test/' } }, URL, URLSearchParams, AbortSignal,
  fetch: async url => {
    requested = url;
    upstreamRequests += 1;
    return Response.json(url.pathname === '/auctions' ? listData
      : [lot, otherLot, russianLot].find(item => url.pathname.endsWith(item.id)));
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
  './auction-cadastral-display.js': await loadAppModule('src/lib/auction-cadastral-display.js'),
};
const api = new vm.SourceTextModule(await readFile('src/lib/auctions-api.js', 'utf8'), {
  context,
  importModuleDynamically: async specifier => {
    if (specifier === './cadastru-records.js') {
      const dependency = new vm.SyntheticModule(['getAuctionCadastruRecords'], function () {
        this.setExport('getAuctionCadastruRecords', async numbers => {
          cadastralRequests += 1;
          return linkedRecords.filter(record => numbers.includes(record.cadastral_number.replace(/\./g, '')));
        });
      }, { context });
      await dependency.link(() => { throw new Error('Unexpected dependency'); });
      await dependency.evaluate();
      return dependency;
    }
    assert.equal(specifier, './supabase-admin.js');
    const dependency = new vm.SyntheticModule(['supabaseAdmin'], function () {
      this.setExport('supabaseAdmin', {
        rpc: (name, { p_action, p_numbers } = {}) => ({
          abortSignal: async () => {
            if (name === 'catdai_auction_cache_revision') return { data: revision };
            if (name === 'catdai_auction_cadastral_availability') {
              availabilityRequests += 1;
              assert.equal(p_numbers.length, 3, 'All unique published numbers are checked in one query');
              return availabilityError ? { error: new Error('Unavailable') } : { data: availableNumbers.filter(number => p_numbers.includes(number)) };
            }
            indexedRequests += 1;
            return { data: p_action === 'list' ? listData : lot };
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
assert.equal(preview.data.total, 4);
const [card, otherCard, numberOnlyCard, multiPropertyCard] = preview.data.data;
for (const field of ['locality', 'district', 'full_address', 'property_area_m2', 'land_area_m2', 'starting_price',
  'currency', 'auction_date', 'auction_time', 'publication_date']) {
  assert.equal(card[field], lot[field], field);
}
assert.equal(card.title, 'Apartament …');
assert.equal(card.has_cadastral_number, true);
assert.equal(otherCard.has_cadastral_number, false);
assert.equal(card.has_cadastral_data, true);
assert.equal(otherCard.has_cadastral_data, false);
assert.equal(numberOnlyCard.has_cadastral_number, true);
assert.equal(numberOnlyCard.has_cadastral_data, false, 'A published number alone does not establish cadastral availability');
assert.equal(multiPropertyCard.has_cadastral_data, true, 'A multi-property lot can have verified cadastral data for only some properties');
assert.equal(availabilityRequests, 1);
assert.equal(otherCard.starting_price, null);
assert.equal(otherCard.title, 'Rectificare …');
assert(!otherCard.full_address.includes('0100313141'));
for (const field of ['cadastral_number', 'cadastral_numbers', 'edition_number', 'source_url', 'organizer_name', 'description']) {
  assert(!Object.hasOwn(card, field), `Public card must omit ${field}`);
}
assert(!JSON.stringify(preview).includes(cadastralNumber));
assert(!JSON.stringify(preview).includes(linkedLandNumber));
assert(!JSON.stringify(preview).includes(missingNumber));
assert(!JSON.stringify(preview).includes(lot.edition_number));
assert.equal(requested.pathname, '/auctions');
assert.equal(requested.searchParams.get('sort'), 'price');
assert.equal(requested.searchParams.get('order'), 'asc');
assert.equal(requested.searchParams.get('currency'), 'MDL');
assert.equal(requested.searchParams.get('min_price'), '100000');
const sameQuery = auctionSearch.readAuctionSearch({ sort: 'price_low', currency: 'MDL', min_price: '100000' });
const beforePaidList = upstreamRequests;
const paidList = await getAuctionList(sameQuery.values, sameQuery.page);
assert.equal(paidList.data.data[0].cadastral_number, cadastralNumber);
assert.equal(paidList.data.data[0].has_cadastral_data, true);
assert.equal(paidList.data.data[2].has_cadastral_data, false);
assert.equal(availabilityRequests, 1, 'Public and paid cards reuse the same availability query');
assert.equal(upstreamRequests, beforePaidList, 'Public and paid list reads reuse the same private index data');

const { values, page } = auctionSearch.readAuctionSearch({});
const { has_cadastral_data: verified, ...listFields } = (await getAuctionList(values, page)).data.data[0];
assert.deepEqual(listFields, lot);
assert.equal(verified, true);
const beforeDetail = upstreamRequests;
const [paidDetail, publicDetail] = await Promise.all([getAuction(lot.id), getAuctionPreview(lot.id)]);
const { cadastral_data: paidCadastralData, cadastral_data_partial: partial, ...auctionFields } = paidDetail.data;
assert.deepEqual(auctionFields, lot);
assert.equal(paidCadastralData.length, 2);
assert.equal(partial, true);
assert.equal(paidCadastralData[0].number, cadastralNumber);
assert.equal(paidCadastralData[0].address, linkedRecords[0].apartment.address);
assert(paidCadastralData[0].groups.some(group => group.rows.some(row => row.field === 'estimated_value_lei' && row.value.includes('765432'))));
assert(paidCadastralData[1].groups.some(group => group.rows.some(row => row.field === 'land_use')));
assert.deepEqual(Array.from(paidCadastralData[1].groups, group => group.rows.find(row => row.field === 'cadastral_number')?.value),
  [linkedLandNumber, `${linkedLandNumber}.01`, `${linkedLandNumber}.04`, `${linkedLandNumber}.05`]);
assert.equal(paidCadastralData[0].map.location.latitude, 47.012345);
assert.equal(paidCadastralData[0].map.features.features[0].properties.label, undefined, 'Apartment maps keep the same label convention');
assert.equal(paidCadastralData[0].map.sketch.initialFloor, 5);
assert.equal(paidCadastralData[1].map.features.features.length, 4);
assert.deepEqual(Array.from(paidCadastralData[1].map.features.features.slice(1), feature => feature.properties.label).sort(), ['.01', '.04', '.05']);
assert.equal(paidCadastralData[1].map.sketch, null);
assert(Number.isFinite(paidCadastralData[1].map.location.longitude), 'Saved outlines give a map location even without a pin');
const unmapped = dependencies['./auction-cadastral-display.js'].auctionCadastralDetails({ cadastral_number: missingNumber }, 'ro');
assert.equal(unmapped.map, null);
assert.equal(dependencies['./auction-cadastral-display.js'].previewAuctionCadastralDetails(unmapped).map_available, false);
assert.equal(cadastralRequests, 1, 'Concurrent paid and public details share the linked cadastral read');
assert.equal(upstreamRequests, beforeDetail + 1, 'Concurrent public and paid detail reads share one index request');
const detail = publicDetail.data;
for (const field of ['id', 'status', 'property_type', 'transaction_type', 'locality', 'district', 'property_area_m2',
  'land_area_m2', 'starting_price', 'currency', 'auction_date', 'auction_time', 'application_deadline',
  'application_deadline_time', 'lease_duration', 'auction_type', 'price_terms']) {
  assert.equal(detail[field], lot[field], `Public detail must include ${field}`);
}
assert.equal(detail.description, publicDescription);
for (const field of ['full_address', 'cadastral_number', 'cadastral_numbers', 'title', 'auction_location',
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
assert.equal(detail.cadastral_data.length, 2);
assert.equal(detail.cadastral_data_partial, true);
for (const [index, record] of detail.cadastral_data.entries()) {
  assert.equal(record.number, true);
  assert.equal(record.address, Boolean(paidCadastralData[index].address));
  assert.equal(record.checked, Boolean(paidCadastralData[index].checked));
  assert.equal(record.map_available, true);
  assert(!Object.hasOwn(record, 'map'), 'Public details must omit all map geometry, coordinates, and sketches');
  assert.equal(record.groups.length, paidCadastralData[index].groups.length);
  assert(record.groups.every(group => group.rows.every(row => row.value === true)));
}
const publicSerialized = JSON.stringify(detail);
for (const value of [cadastralNumber, linkedLandNumber, missingNumber, 'Registry 123', '765432', 'Registry restriction', '1998', '497.23', 'Agricol', '47.012345', '28.812345', 'geometry', 'floorNumbers']) {
  assert(!publicSerialized.includes(value), `Public detail must omit cadastral value ${value}`);
}
const englishDetail = (await getAuction(lot.id, 'en')).data;
assert.equal(englishDetail.cadastral_data[0].groups[0].heading, 'Apartment');
assert.equal((await getAuctionPreview(lot.id, 'ru')).data.cadastral_data[0].groups[0].heading, 'Квартира');
assert.equal(cadastralRequests, 1, 'Locales reuse the same stored data');
const otherDetail = (await getAuctionPreview(otherLot.id)).data;
assert.equal(otherDetail.description, null, 'Descriptions containing only protected information stay private');
assert.equal((await getAuctionPreview(russianLot.id, 'ru')).data.description, russianDescription);
assert.equal(otherDetail.cadastral_data.length, 0);
assert.equal(otherDetail.cadastral_data_partial, false);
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
const availabilityKeys = [...redis].filter(([, entry]) => Array.isArray(entry.value?.data) && entry.value.data.every(number => typeof number === 'string'));
assert(availabilityKeys.length > 0);
assert(availabilityKeys.every(([, entry]) => entry.ttl === 60), 'Cadastral availability expires independently of the index');
for (const [key] of availabilityKeys) redis.delete(key);
availabilityError = true;
const failedAvailability = await getAuctionList(historical.values, historical.page);
assert.equal(failedAvailability.state, 'ready', 'An availability outage must not prevent the list from loading');
assert(failedAvailability.data.data.every(card => !card.has_cadastral_data));
availabilityError = false;
availableNumbers.push(missingNumber.replace(/\./g, ''));
assert.equal((await getAuctionList(historical.values, historical.page)).data.data[2].has_cadastral_data, true, 'New cadastral data is visible on cached historical pages');
assert.equal(indexedRequests, 1);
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

  await database.exec(`
    RESET ROLE;
    ALTER TABLE catdai_auctions.lots ADD COLUMN cadastral_numbers text[];
    CREATE TABLE public.cadastru_records (id bigint primary key, cadastral_number_digits text, result_type text, raw_payload jsonb, source text);
    INSERT INTO public.cadastru_records VALUES
      (1, '010031314101074', 'full_data', '{"apartment":{"area_m2":56}}', 'official'),
      (2, '0100313142', 'full_data', '{"location_only":true}', 'official'),
      (3, '0100313143', 'no_data', '{"apartment":{}}', 'official'),
      (4, '0100313144', 'full_data', '{"apartment":{}}', 'geodata_wms_derived'),
      (5, '0100313145', 'full_data', '{"incomplete":true}', 'official'),
      (6, '0100313146', 'full_data', '{"unit_list_entry":true}', 'official'),
      (7, '0100313147', 'full_data', '{}', 'official');
    GRANT SELECT ON public.cadastru_records TO service_role;
  `);
  await database.exec(await readFile('supabase/migrations/20261218175439_auction_cadastral_enrichment.sql', 'utf8'));
  await database.exec(await readFile('supabase/migrations/20261219111840_auction_cadastral_availability.sql', 'utf8'));
  await database.exec('SET ROLE service_role');
  const lookup = async numbers => (await database.query('SELECT public.catdai_auction_cadastral_availability($1) AS numbers', [numbers])).rows[0].numbers;
  assert.deepEqual(await lookup(['010031314101074', '0100313142', '0100313143', '0100313144', '0100313145', '0100313146', '0100313147', '0100313148']), ['010031314101074']);
  assert.deepEqual(await lookup([]), []);
  for (const role of ['anon', 'authenticated']) {
    await database.exec(`RESET ROLE; SET ROLE ${role}`);
    await assert.rejects(lookup(['010031314101074']));
  }
} finally {
  await database.close();
}

console.log('Auction list and detail access checks passed.');
