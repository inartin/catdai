// Isolated request, writer, browser-auth and schema checks. No live writes.
// pnpm exec node --experimental-vm-modules scripts/test-admin-statistics.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
import crypto from 'node:crypto';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { NextResponse } from 'next/server.js';
import { PGlite } from '@electric-sql/pglite';

const writes = [], authCalls = [];
const users = {
  admin: { id: 'admin-id', app_metadata: { catdai_is_admin: true } },
  member: { id: 'member-id', app_metadata: {}, user_metadata: { catdai_is_admin: true } },
};
const supabaseAdmin = {
  auth: { getUser: async token => {
    authCalls.push(token);
    if (token === 'outage') throw new Error('auth unavailable');
    return { data: { user: users[token] }, error: users[token] ? null : new Error('invalid token') };
  } },
  from(table) {
    let operation;
    const query = new Proxy({}, { get(_, key) {
      if (key === 'then') return resolve => resolve({ data: operation ? [{ id: 1 }] : null, error: null });
      if (key === 'single') return async () => ({ data: operation ? { id: 1 } : null, error: null });
      if (key === 'maybeSingle') return async () => ({ data: null, error: null });
      if (['insert', 'upsert', 'update', 'delete'].includes(key)) return row => {
        operation = key; writes.push({ table, operation, row }); return query;
      };
      return () => query;
    } });
    return query;
  },
  rpc: async (name, args) => {
    writes.push({ rpc: name, args });
    return { data: [{ allowed: true, source: 'paid', remaining_uses: 2, usage_event_id: 'credit-use' }], error: null };
  },
};
const mocks = {
  'node:async_hooks': { AsyncLocalStorage }, 'node:crypto': { default: crypto, ...crypto },
  'next/server': { NextResponse }, '@/lib/supabase-admin': { supabaseAdmin },
  '@/lib/rate-limit': { rateLimit: () => ({ check: () => ({ allowed: true, remaining: 10 }) }) },
  '@/lib/payment-provider': { getPaymentProvider: () => 'maib' },
  '@/lib/news-upvotes': { isValidNewsPostId: () => true },
  '@/lib/news-views': { fetchNewsViewCounts: async () => ({}) },
  '@/lib/seo': { getCanonicalSiteUrl: () => 'https://catdai.test' },
};
const context = vm.createContext({ console: { error() {} }, process: { env: { NODE_ENV: 'production', ADMIN_TOKEN: 'test-secret' } },
  Date, Buffer, URL, URLSearchParams, Headers, Request, Response, setTimeout, clearTimeout });
const modules = new Map();
async function moduleFor(id) {
  if (modules.has(id)) return modules.get(id);
  const mock = mocks[id];
  const mod = mock ? new vm.SyntheticModule(Object.keys(mock), function () {
    for (const [key, value] of Object.entries(mock)) this.setExport(key, value);
  }, { context }) : new vm.SourceTextModule(await fs.readFile(id.startsWith('@/') ? `src/${id.slice(2)}${path.extname(id) ? "" : ".js"}` : id, 'utf8'), { context, identifier: id });
  modules.set(id, mod); return mod;
}
async function load(id) {
  const mod = await moduleFor(id);
  if (mod.status === 'unlinked') await mod.link((id, parent) => moduleFor(id.startsWith(".") ? path.posix.normalize(path.posix.join(path.posix.dirname(parent.identifier), id)) : id));
  await mod.evaluate(); return mod.namespace;
}
const request = (token, body = {}) => new Request('https://catdai.test/api/test', {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body),
});
const { withStatisticsContext, shouldCollectStatistics, getStatisticsVisitor } = await load('@/lib/statistics-context');
const { resolveAccessTier } = await load('@/lib/access-tier');
const decision = withStatisticsContext(async req => {
  const access = await resolveAccessTier(req);
  await Promise.resolve();
  return { collect: shouldCollectStatistics(), userId: access.user_id };
});
assert.equal((await decision(request('admin'))).collect, false);
assert.equal((await decision(request('member'))).collect, true, 'user_metadata cannot set the admin marker');
assert.equal((await decision(request())).collect, true);
assert.equal((await decision(request('invalid'))).collect, false);
assert.equal((await withStatisticsContext(() => shouldCollectStatistics())(request('outage'))), false);
const before = authCalls.length;
await decision(request('admin'));
assert.equal(authCalls.length - before, 1, 'auth lookup is shared within a request');
users.member.app_metadata.catdai_is_admin = true;
assert.equal((await decision(request('member'))).collect, false, 'next request sees a changed flag with the same bearer token');
users.member.app_metadata.catdai_is_admin = false;

// Concurrent and deferred work retains its own request policy.
const deferred = withStatisticsContext(async req => {
  await new Promise(resolve => setTimeout(resolve, 5));
  return { token: req.headers.get('authorization'), collect: shouldCollectStatistics() };
});
const concurrent = await Promise.all([deferred(request('admin')), deferred(request('member'))]);
assert.equal(concurrent[0].collect, false); assert.equal(concurrent[1].collect, true);
let background;
await withStatisticsContext(() => { background = new Promise(resolve => setTimeout(() => resolve(shouldCollectStatistics()), 5)); })(request('admin'));
assert.equal(await background, false);

// Actual shared writers: both event rows and aggregate counters are suppressed.
const { trackExternalApiUsage } = await load('@/lib/external-api-usage');
const { logCadastruSearchEvent } = await load('@/lib/cadastru-search-events');
const { logCalculatorUsageEvent } = await load('@/lib/calculator-usage-events');
const { logListingLinkAnalysisEvent } = await load('@/lib/listing-link-analysis-events');
const log = withStatisticsContext(async req => {
  await trackExternalApiUsage('cadastru_number', 'success', {});
  await logCadastruSearchEvent(req, 'number', { cadastralNumber: '0100104.003', resultType: 'full_data' });
  await logCalculatorUsageEvent(req, { calculator_usage: { apartment_price: 50000 }, data: { estimate: { market_rate: 500 } } });
  await logListingLinkAnalysisEvent(req, { status: 'success' });
});
writes.length = 0; await log(request('admin')); assert.equal(writes.length, 0);
await log(request('member'));
for (const table of ['external_api_usage_events', 'cadastru_search_events', 'calculator_usage_events', 'listing_link_analysis_events']) {
  assert.ok(writes.some(write => write.table === table), table);
}
assert.ok(writes.some(write => write.rpc === 'increment_external_api_usage'));

// Device snapshots and server-resolved users flow through background worker writes.
const browserId = '11111111-1111-4111-8111-111111111111';
const browserRequest = request('member');
browserRequest.headers.set('x-catdai-device-id', browserId);
browserRequest.headers.set('user-agent', 'Mozilla/5.0 (Linux; Android 10; K) Chrome/143 Mobile Safari/537');
writes.length = 0;
await log(browserRequest);
for (const write of writes.filter((write) => write.row?.visitor)) {
  assert.equal(write.row.visitor.device_id, browserId);
  assert.equal(write.row.visitor.os, 'Android');
}
assert.equal(writes.find((write) => write.table === 'external_api_usage_events').row.user_id, 'member-id');
assert.equal(await withStatisticsContext(() => getStatisticsVisitor())(request('admin')), null);
const [firstVisitor, secondVisitor] = await Promise.all([
  withStatisticsContext(async () => { await new Promise(resolve => setTimeout(resolve, 5)); return getStatisticsVisitor(); })(browserRequest),
  withStatisticsContext(() => getStatisticsVisitor())(request()),
]);
assert.equal(firstVisitor.device_id, browserId);
assert.equal(secondVisitor.device_id, null);


// Event-only endpoints accept excluded users without writing, including old
// evaluation journey tokens, which must not update historical analytics.
for (const route of ['activity/ping', 'ad-source-events', 'pdf-generation-events', 'market-trends-popup-events', 'payment-checkout-events']) {
  const { POST } = await load(`src/app/api/${route}/route.js`);
  writes.length = 0;
  const response = await POST(request('admin'));
  assert.equal(response.status, 200, route);
  assert.equal(writes.length, 0, route);
}
const { recordCadastruEvaluationStep, createCadastruEvaluationToken } = await load('@/lib/cadastru-evaluation-tracking');
const { recordSuggestionRecovery } = await load('@/lib/cadastru-suggestion-recovery');
writes.length = 0;
await withStatisticsContext(async () => {
  assert.equal(await recordCadastruEvaluationStep(createCadastruEvaluationToken(1), 'click'), false);
  await recordSuggestionRecovery({ eventId: 1 }, { address: {}, lookupSource: 'api' });
})(request('admin'));
assert.equal(writes.length, 0);
const news = await load('src/app/api/news/views/route.js');
writes.length = 0;
const newsResponse = await news.POST(request('admin', { post_id: 'news-id' }));
assert.equal(newsResponse.status, 200); assert.equal(writes.length, 0);
assert.equal(newsResponse.cookies.getAll().length, 0, 'admins receive no news visitor cookie');

// Feature data still saves, with a fixed creation-time statistics decision.
for (const [route, table, body] of [
  ['favorites', 'user_favorites', { url_path: '/evaluare?rooms=2' }],
  ['share', 'shared_links', { city: 'Chișinău', district: 'Botanica', rooms: 2 }],
  ['listing-alerts', 'user_listing_alerts', { base_filters: {}, alert_filters: {} }],
]) {
  const { POST } = await load(`src/app/api/${route}/route.js`);
  for (const token of ['admin', 'member']) {
    writes.length = 0;
    const response = await POST(request(token, body));
    assert.ok(response.ok, `${route}: ${await response.clone().text()}`);
    assert.equal(writes.find(write => write.table === table && write.operation === 'insert').row.collect_statistics, token === 'member');
  }
}
// Actual credit accounting is intentionally outside the statistics predicate.
const { consumePaidFeatureCredit } = await load('@/lib/paid-feature-usage');
const { consumeFreeMonthlyFeatureUsage } = await load('@/lib/free-monthly-feature-usage');
writes.length = 0;
await withStatisticsContext(async () => {
  await consumePaidFeatureCredit({ userId: 'admin-id', featureKey: 'sale_estimate', idempotencyKey: 'paid-test' });
  await consumeFreeMonthlyFeatureUsage({ userId: 'admin-id', featureKey: 'sale_estimate', idempotencyKey: 'free-test' });
})(request('admin'));
assert.ok(writes.some(write => write.rpc === 'consume_user_credit'));
assert.ok(writes.some(write => write.rpc === 'consume_free_monthly_credit'));

// Browser requests carry auth before the server decides what to record.
let clientToken = 'admin', sessionError = null;
mocks['@/lib/supabase'] = { supabase: { auth: { getSession: async () => ({
  data: { session: clientToken ? { access_token: clientToken } : null }, error: sessionError,
}) } } };
const browserRequests = [];
context.fetch = async (url, options) => {
  browserRequests.push({ url, options });
  return Response.json({ ok: true });
};
const { fetchWithStatisticsAuth } = await load('@/lib/statistics-client');
await fetchWithStatisticsAuth('/api/test', { headers: { 'Content-Type': 'application/json' } });
assert.equal(browserRequests.at(-1).options.headers.get('Authorization'), 'Bearer admin');
assert.equal(browserRequests.at(-1).options.headers.get('Content-Type'), 'application/json');
clientToken = null;
await fetchWithStatisticsAuth('/api/test');
assert.equal(browserRequests.at(-1).options.headers.has('Authorization'), false);
sessionError = new Error('session unavailable');
const requestCount = browserRequests.length;
await assert.rejects(fetchWithStatisticsAuth('/api/test'), /session unavailable/);
assert.equal(browserRequests.length, requestCount, 'session failures never become anonymous tracking requests');
sessionError = null;

const { POST: trackMapBuildingClick } = await load('src/app/api/cadastru/map-building-clicks/route.js');
const beforeMapClicks = writes.length;
for (const token of [undefined, 'member', 'admin', 'invalid', 'outage']) {
  assert.equal((await trackMapBuildingClick(request(token))).status, 204);
}
assert.equal((await trackMapBuildingClick(new Request('https://catdai.test/api/test', {
  method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' },
}))).status, 403);
context.process.env.NODE_ENV = 'development';
assert.equal((await trackMapBuildingClick(request())).status, 204);
context.process.env.NODE_ENV = 'production';
const mapClickWrites = writes.slice(beforeMapClicks);
assert.equal(mapClickWrites.length, 2, 'Signed-out visitors and regular members can count clicks');
for (const { table, operation, row } of mapClickWrites) {
  assert.equal(table, 'cadastru_map_building_clicks');
  assert.equal(operation, 'insert');
  assert.deepEqual(Object.keys(row), ['created_at'], 'Click events carry no visitor or location data');
}

const { POST: trackExampleClick } = await load('src/app/api/cadastru/example-clicks/route.js');
const beforeExampleClicks = writes.length;
const example = { sourcePath: '/cadastru', exampleType: 'apartment' };
for (const token of [undefined, 'member', 'admin', 'invalid', 'outage']) {
  assert.equal((await trackExampleClick(request(token, example))).status, 204);
}
assert.equal((await trackExampleClick(request(null, { ...example, sourcePath: '/cadastru?address=private' }))).status, 400);
assert.equal((await trackExampleClick(request(null, { ...example, exampleType: ['land'] }))).status, 400);
assert.equal((await trackExampleClick(new Request('https://catdai.test/api/test', {
  method: 'POST', headers: { 'Sec-Fetch-Site': 'cross-site' }, body: JSON.stringify(example),
}))).status, 403);
context.process.env.NODE_ENV = 'development';
assert.equal((await trackExampleClick(request(null, example))).status, 204);
context.process.env.NODE_ENV = 'production';
const exampleClickWrites = writes.slice(beforeExampleClicks);
assert.equal(exampleClickWrites.length, 2);
for (const { table, operation, row } of exampleClickWrites) {
  assert.equal(table, 'cadastru_example_clicks');
  assert.equal(operation, 'insert');
  assert.deepEqual({ ...row }, { source_path: '/cadastru', example_type: 'apartment' });
}

const { POST: trackAuctionDetailOpen } = await load('src/app/api/auctions/detail-opens/route.js');
const auction = { auctionId: 'a'.repeat(64) };
const beforeAuctionOpens = writes.length;
for (const token of [undefined, 'member', 'admin', 'invalid', 'outage']) {
  const req = request(token, auction);
  req.headers.set('x-catdai-device-id', browserId);
  assert.equal((await trackAuctionDetailOpen(req)).status, 204);
}
assert.equal((await trackAuctionDetailOpen(request(null, { auctionId: 'invalid' }))).status, 400);
assert.equal((await trackAuctionDetailOpen(request(null, auction))).status, 204, 'Unknown anonymous identity is skipped');
const bot = request(null, auction);
bot.headers.set('user-agent', 'Googlebot');
bot.headers.set('x-catdai-device-id', browserId);
assert.equal((await trackAuctionDetailOpen(bot)).status, 204);
context.process.env.NODE_ENV = 'development';
assert.equal((await trackAuctionDetailOpen(browserRequest.clone())).status, 204);
context.process.env.NODE_ENV = 'production';
const auctionOpenWrites = writes.slice(beforeAuctionOpens);
assert.deepEqual(auctionOpenWrites.map(({ table, row }) => ({ table, ...row })), [
  { table: 'auction_detail_opens', auction_id: auction.auctionId, user_id: null, device_id: browserId },
  { table: 'auction_detail_opens', auction_id: auction.auctionId, user_id: 'member-id', device_id: browserId },
]);

// Migration preserves existing eligibility and filters new excluded records.
const db = new PGlite();
for (const table of ['user_favorites', 'shared_links', 'user_listing_alerts']) {
  await db.exec(`create table ${table} (id int primary key); insert into ${table} values (1);`);
}
const migration = await fs.readFile('supabase/migrations/20261019132539_admin_statistics_exclusion.sql', 'utf8');
await db.exec(migration); await db.exec(migration);
for (const table of ['user_favorites', 'shared_links', 'user_listing_alerts']) {
  await db.exec(`insert into ${table} values (2,false),(3,true);`);
  assert.equal((await db.query(`select count(*)::int n from ${table} where collect_statistics`)).rows[0].n, 2);
  assert.equal((await db.query(`select collect_statistics from ${table} where id=1`)).rows[0].collect_statistics, true);
}
await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
await db.exec(await fs.readFile('supabase/migrations/20261203184032_cadastru_map_building_clicks.sql', 'utf8'));
await db.exec(await fs.readFile('supabase/migrations/20261207175155_cadastru_example_clicks.sql', 'utf8'));
await db.exec(await fs.readFile('supabase/migrations/20261218231338_auction_detail_opens.sql', 'utf8'));
await db.exec('set role service_role');
for (const { row } of mapClickWrites) {
  await db.query('insert into cadastru_map_building_clicks (created_at) values ($1)', [row.created_at]);
}
assert.equal((await db.query('select count(*)::int n from cadastru_map_building_clicks')).rows[0].n, 2);
await db.exec(`insert into cadastru_example_clicks (source_path, example_type, created_at) values
  ('/cadastru','apartment','2026-12-07T00:00:00Z'),
  ('/cadastru','land','2026-12-07T13:00:00Z'),
  ('/','apartment','2026-12-07T14:00:00Z'),
  ('/','land','2026-12-08T00:00:00Z'),
  ('/cadastru','land','2026-12-06T23:59:59Z');`);
const exampleClickStats = await db.query(`select source_path, click_count::int as count
  from admin_cadastru_example_click_stats('2026-12-07T00:00:00Z', '2026-12-08T00:00:00Z')`);
assert.deepEqual(exampleClickStats.rows, [
  { source_path: '/cadastru', count: 2 },
  { source_path: '/', count: 1 },
]);
const otherAuction = 'b'.repeat(64);
const accountId = '22222222-2222-4222-8222-222222222222';
const otherBrowserId = '33333333-3333-4333-8333-333333333333';
for (const [auctionId, userId, deviceId, createdAt] of [
  [auction.auctionId, null, browserId, '2026-12-18T10:00:00Z'],
  [auction.auctionId, null, browserId, '2026-12-18T11:00:00Z'],
  [auction.auctionId, accountId, browserId, '2026-12-18T12:00:00Z'],
  [otherAuction, accountId, null, '2026-12-18T13:00:00Z'],
  [auction.auctionId, null, otherBrowserId, '2026-12-18T14:00:00Z'],
  [otherAuction, null, otherBrowserId, '2026-12-19T00:00:00Z'],
]) {
  await db.query('insert into auction_detail_opens (auction_id, user_id, device_id, created_at) values ($1, $2, $3, $4)',
    [auctionId, userId, deviceId, createdAt]);
}
assert.deepEqual((await db.query(`select unique_opens::int, unique_visitors::int
  from admin_auction_detail_open_stats('2026-12-18T00:00:00Z', '2026-12-19T00:00:00Z')`)).rows,
  [{ unique_opens: 3, unique_visitors: 2 }]);
assert.deepEqual((await db.query('select unique_opens::int, unique_visitors::int from admin_auction_detail_open_stats()')).rows,
  [{ unique_opens: 4, unique_visitors: 2 }]);
for (const role of ['anon', 'authenticated']) {
  await db.exec(`set role ${role}`);
  await assert.rejects(db.query('select * from cadastru_map_building_clicks'), { code: '42501' });
  await assert.rejects(db.query('insert into cadastru_map_building_clicks default values'), { code: '42501' });
  await assert.rejects(db.query('select * from admin_cadastru_example_click_stats()'), { code: '42501' });
  await assert.rejects(db.query("insert into cadastru_example_clicks (source_path, example_type) values ('/cadastru', 'land')"), { code: '42501' });
  await assert.rejects(db.query('select * from auction_detail_opens'), { code: '42501' });
  await assert.rejects(db.query('select * from admin_auction_detail_open_stats()'), { code: '42501' });
}
await db.close();
console.log('Admin statistics checks passed: current auth, isolation/background writes, event suppression, functional data, paid/free credit usage, authenticated browser requests and historical schema eligibility.');
