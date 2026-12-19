import { NextResponse } from 'next/server';
import { getAuction, getAuctionList } from '@/lib/auctions-api';
import { readAuctionSearch } from '@/lib/auction-search';
import { getAuctionSource } from '@/lib/auction-source';
import { requestUser } from '@/lib/maib/http';
import { environment } from '@/lib/maib/client.mjs';
import { AUCTION_PASS_PRODUCT } from '@/lib/maib/products.mjs';
import { supabaseAdmin } from '@/lib/supabase-admin';

const passDuration = 30 * 24 * 60 * 60 * 1000;
const headers = { 'Cache-Control': 'private, no-store', Vary: 'Authorization' };

export async function GET(request) {
  try {
    const user = await requestUser(request);
    if (!user || user.is_anonymous) return NextResponse.json({ error: 'A registered account is required.' }, { status: 401, headers });

    const now = Date.now();
    const { data: order, error } = await supabaseAdmin.from('maib_payment_orders')
      .select('paid_at')
      .eq('user_id', user.id)
      .eq('product_key', AUCTION_PASS_PRODUCT)
      .eq('environment', environment())
      .in('status', ['paid', 'partially_refunded'])
      .gt('paid_at', new Date(now - passDuration).toISOString())
      .lte('paid_at', new Date(now).toISOString())
      .order('paid_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    if (!order) return NextResponse.json({ error: 'Auction pass required.' }, { status: 403, headers });

    const query = new URL(request.url).searchParams;
    const id = query.get('id');
    const { values, page, issue } = readAuctionSearch(Object.fromEntries(query));
    const result = id ? await getAuction(id, query.get('lang')) : issue ? { state: 'invalid' } : await getAuctionList(values, page);
    const remainingMs = Date.parse(order.paid_at) + passDuration - Date.now();
    if (remainingMs <= 0) return NextResponse.json({ error: 'Auction pass expired.' }, { status: 403, headers });
    return NextResponse.json({ result, remainingMs, source: getAuctionSource(query.get('lang')) }, { headers });
  } catch {
    return NextResponse.json({ error: 'Auction access is unavailable.' }, { status: 503, headers });
  }
}
