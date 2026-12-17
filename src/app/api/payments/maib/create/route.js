import { NextResponse } from 'next/server';
import { supabaseAdmin as db } from '@/lib/supabase-admin';
import { rateLimit } from '@/lib/rate-limit';
import { getPaymentProvider } from '@/lib/payment-provider';
import { freeFeatureCheckoutError } from '@/lib/payment-urls.mjs';
import { environment, maibRequest, safeReturnTo, validateCheckoutUrl } from '@/lib/maib/client.mjs';
import { maibProduct, maibOrderQuantity } from '@/lib/maib/products.mjs';
import { MAIB_TERMS_VERSION, receiptEmail, maibProductTitle } from '@/lib/maib/purchase.mjs';
import { checked, publicOrder } from '@/lib/maib/service.mjs';
import { UUID, requestUser, paymentOrigin, paymentError } from '@/lib/maib/http';
import { allowsGuestCheckout } from '@/lib/guest-checkout.mjs';
import { buildMaibCadastruDelivery } from '@/lib/maib/cadastru-delivery';
import { verifiedAnalyticsContext } from '@/lib/ga4-payment.mjs';
import { recordAdCheckout } from '@/lib/ad-checkout';
const limiter = rateLimit({ interval: 60_000, limit: 10 });
export async function POST(request) {
  if (getPaymentProvider() !== 'maib') return NextResponse.json({ error: 'MAIB checkout is inactive.' }, { status: 409 });
  const user = await requestUser(request);
  if (!user) return NextResponse.json({ error: 'Authentication required.' }, { status: 401 });
  if (!limiter.check(user.id).allowed) return NextResponse.json({ error: 'Too many requests.' }, { status: 429 });
  const body = await request.json().catch(() => null);
  const freeFeatureError = freeFeatureCheckoutError(body?.product_key);
  if (freeFeatureError) return NextResponse.json({ error: freeFeatureError }, { status: 410 });
  if (user.is_anonymous && !allowsGuestCheckout(body)) return NextResponse.json({ error: 'Sign in to a registered account to complete this purchase.' }, { status: 401 });
  const product = maibProduct(body?.product_key, body?.quantity);
  if (!product || !UUID.test(body?.request_key || '')) return NextResponse.json({ error: 'Invalid product or request key.' }, { status: 400 });
  if (body.terms_accepted !== true || body.terms_version !== MAIB_TERMS_VERSION) return NextResponse.json({ error: 'Accept the current Terms and Conditions.' }, { status: 400 });
  const email = receiptEmail(body.receipt_email);
  if (!email) return NextResponse.json({ error: 'A valid receipt email is required.' }, { status: 400 });
  try {
    if (!process.env.MAIB_SIGNATURE_KEY) throw new Error('MAIB callback signature key is missing');
    if (user.is_anonymous) await checked(db.from('guest_checkout_accounts').upsert({ guest_user_id: user.id }, { onConflict: 'guest_user_id', ignoreDuplicates: true }));
    const existing = await checked(db.from('maib_payment_orders').select('*').eq('user_id', user.id)
      .eq('environment', environment()).eq('request_key', body.request_key).maybeSingle());
    if (existing) {
      if (existing.product_key !== product.key || maibOrderQuantity(existing) !== product.quantity) return NextResponse.json({ error: 'Request key already used.' }, { status: 409 });
      return NextResponse.json(publicOrder(existing));
    }
    const lang = ['ro', 'ru', 'en'].includes(body.lang) ? body.lang : 'ro';
    const returnTo = safeReturnTo(body.return_to);
    const cadastruDelivery = await buildMaibCadastruDelivery({
      productKey: product.key, returnTo, checkoutSource: body.checkout_source, user,
    });
    const order = await checked(db.from('maib_payment_orders').insert({
      user_id: user.id, environment: environment(), request_key: body.request_key, product_key: product.key,
      amount_minor: product.amount_minor, currency_code: 'MDL', grants: product.grants, language: lang,
      product_title: maibProductTitle(product.key, lang, product.quantity, body.checkout_source), receipt_email: email,
      terms_version: MAIB_TERMS_VERSION, terms_accepted_at: new Date().toISOString(),
      return_to: returnTo, cadastru_delivery: cadastruDelivery,
      ga4_context: verifiedAnalyticsContext(body.ga4_context, {
        user, productKey: product.key, checkoutSource: body.checkout_source,
        measurementId: process.env.NEXT_PUBLIC_GA_ID,
        production: process.env.NODE_ENV === 'production' && environment() === 'production',
      }),
      next_check_at: new Date(Date.now() + 60_000).toISOString(),
    }).select('*').single());
    if (order.environment === 'production') {
      await recordAdCheckout({ request, attribution: body.ad_attribution, user, provider: 'maib', orderId: order.id });
    }
    const origin = paymentOrigin();
    const returnUrl = `${origin}/payment/maib/success?order_id=${order.id}&lang=${lang}`;
    try {
      const result = await maibRequest('/v2/checkouts', { method: 'POST', body: {
        amount: product.amount_mdl, currency: 'MDL', language: lang,
        orderInfo: { id: order.id, description: `CatDai - ${order.product_title}`, date: order.created_at,
          orderAmount: product.amount_mdl, orderCurrency: 'MDL', items: [{ externalId: product.key, title: order.product_title, amount: product.amount_mdl, currency: 'MDL', quantity: 1 }] },
        payerInfo: { email: order.receipt_email },
        callbackUrl: `${origin}/api/maib/callback`, successUrl: returnUrl, failUrl: returnUrl,
      }});
      if (!UUID.test(result.checkoutId || '')) throw new Error('Invalid checkout id');
      const checkoutUrl = validateCheckoutUrl(result.checkoutUrl);
      // A fast callback may already have finalized this order. Never regress its state.
      await checked(db.from('maib_payment_orders').update({ checkout_id: result.checkoutId, checkout_url: checkoutUrl, status: 'registered' }).eq('id', order.id).in('status', ['pending','creation_unknown']));
      const saved = await checked(db.from('maib_payment_orders').select('*').eq('id', order.id).single());
      return NextResponse.json(publicOrder(saved));
    } catch (error) {
      await checked(db.from('maib_payment_orders').update({ status: error.definitive ? 'failed' : 'creation_unknown', last_error: 'Checkout creation could not be confirmed.' }).eq('id', order.id).eq('status', 'pending'));
      return NextResponse.json({ ...publicOrder(order), status: error.definitive ? 'failed' : 'creation_unknown' }, { status: 202 });
    }
  } catch (error) { return paymentError(error); }
}
