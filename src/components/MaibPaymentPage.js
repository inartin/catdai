'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { useAuth } from '@/context/AuthContext';
import { useTranslation } from '@/context/LanguageContext';
import AuthOptions from '@/components/AuthOptions';
import BackButton from '@/components/BackButton';
import CheckoutPackagesCard from '@/components/CheckoutPackagesCard';
import Footer from '@/components/Footer';
import Navbar from '@/components/Navbar';
import PaymentLogos from '@/components/PaymentLogos';
import { AUCTION_PASS_PRODUCT, maibProduct } from '@/lib/maib/products.mjs';
import { MAIB_TERMS_VERSION, receiptEmail, maibProductTitle } from '@/lib/maib/purchase.mjs';
import { MAIB_FINAL_STATUSES, maibResultContext } from '@/lib/maib/result.mjs';
import MaibPaymentResultCard from '@/components/MaibPaymentResultCard';
import { getCheckoutAdAttribution, trackPaymentCheckoutEvent } from '@/lib/tracking';
import { capturePaymentAnalytics, trackPaymentAnalytics } from '@/lib/ga4-payment-client';
import { paymentAppLink } from '@/lib/payment-urls.mjs';
import LockIcon from '@/components/icons/LockIcon';
import FeaturePurchaseBenefits from '@/components/FeaturePurchaseBenefits';
import { FEATURE_PURCHASE_CONTENT } from '@/lib/feature-purchase-content';
import { allowsGuestCheckout, featureResultPath, queueGuestAccountPrompt } from '@/lib/guest-checkout.mjs';

const cadastruRoadTypeLabels = {
  strada: 'cadastru.roadTypeStreet',
  'str-la': 'cadastru.roadTypeLane',
  bulevard: 'cadastru.roadTypeBoulevard',
  sos: 'cadastru.roadTypeHighway',
};

function formatSearchedAddress(address, t) {
  if (!address) return null;
  const roadLabel = Object.hasOwn(cadastruRoadTypeLabels, address.road_type) ? t(cadastruRoadTypeLabels[address.road_type]) : '';
  const street = [roadLabel, address.street, address.house_number].filter(Boolean).join(' ');
  const apartment = address.apartment_number && `${t('cadastru.apartmentNumber')} ${address.apartment_number}`;
  return [address.city, street, apartment].filter(Boolean).join(', ');
}

export default function MaibPaymentPage({ result = false, sandbox = false, cadastruProperty = null, checkoutQuery = null }) {
  const { session, user, loading, isGuest, continueAsGuest, activeProvider } = useAuth();
  const { t, lang, setLang } = useTranslation();
  const [params, setParams] = useState(checkoutQuery ? new URLSearchParams(checkoutQuery) : null);
  const [order, setOrder] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [checking, setChecking] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [emailInput, setEmailInput] = useState(null);
  const [invalidField, setInvalidField] = useState(null);
  const emailField = useRef(null);
  const termsField = useRef(null);
  const tracked = useRef(false);
  const analyticsTracked = useRef(false);
  const returnTracked = useRef(false);
  const inFlight = useRef(false);
  const pricingCheckout = params?.get('checkout_source') === 'pricing';
  const guestAllowed = allowsGuestCheckout({
    checkout_source: params?.get('checkout_source'), product_key: params?.get('product_key'), return_to: params?.get('return_to'),
  });
  const checkoutSession = !isGuest || guestAllowed ? session : null;
  useEffect(() => {
    if (!checkoutQuery) setParams(new URLSearchParams(window.location.search));
  }, [checkoutQuery]);
  useEffect(() => {
    const requested = params?.get('lang');
    if (['ro','ru','en'].includes(requested) && requested !== lang) setLang(requested);
  }, [params, lang, setLang]);
  const quantity = params?.has('quantity') ? Number(params.get('quantity')) : 1;
  const product = maibProduct(result ? order?.product_key : params?.get('product_key'), result ? 1 : quantity);
  const productKey = product?.key;
  const email = emailInput ?? receiptEmail(user?.email) ?? '';
  const grants = order?.grants || product?.grants || {};
  useEffect(() => {
    if (result || loading || !guestAllowed || !product?.key || session?.access_token) return;
    let active = true;
    continueAsGuest().then(outcome => { if (active && outcome.error) setError(t('payment.guestUnavailable')); });
    return () => { active = false; };
  }, [result, loading, guestAllowed, product?.key, session?.access_token, continueAsGuest, t]);
  useEffect(() => {
    if (loading || !params || result || tracked.current) return;
    tracked.current = true;
    trackPaymentCheckoutEvent('checkout_page_opened', { accessToken: session?.access_token, provider: 'maib', product_key: params.get('product_key') });
  }, [loading, params, result, session?.access_token]);
  useEffect(() => {
    if (result || loading || !productKey) return;
    const track = () => {
      if (!analyticsTracked.current) analyticsTracked.current = trackPaymentAnalytics('begin_checkout', productKey, {
        quantity, sandbox, checkout_source: params?.get('checkout_source'), language: lang,
        buyer_type: user && !isGuest ? 'account' : 'guest',
      });
    };
    track();
    window.addEventListener('catdai:analytics-consent', track);
    return () => window.removeEventListener('catdai:analytics-consent', track);
  }, [result, loading, productKey, quantity, params, lang, user, isGuest, sandbox]);
  useEffect(() => {
    if (!result || !params || !session?.access_token) return;
    let stopped = false;
    let timer;
    const controller = new AbortController();
    async function poll() {
      if (stopped) return;
      setChecking(true);
      try {
        const response = await fetch(`/api/payments/maib/status?order_id=${encodeURIComponent(params.get('order_id') || params.get('orderId') || '')}`, { headers: { Authorization: `Bearer ${session.access_token}` }, cache: 'no-store', signal: controller.signal });
        const data = await response.json();
        if (!response.ok) throw new Error('status');
        if (stopped) return;
        if (!returnTracked.current && data.product_key) {
          returnTracked.current = true;
          try {
            const key = `catdai:maib:redirect:${data.order_id}`;
            const redirectedAt = Number(sessionStorage.getItem(key));
            if (redirectedAt > 0 && Date.now() - redirectedAt < 86400_000) {
              trackPaymentAnalytics('returned_from_maib', data.product_key, { quantity: data.quantity, sandbox,
                checkout_source: maibResultContext(data).autoReturnTo ? undefined : 'pricing',
                buyer_type: isGuest ? 'guest' : 'account', language: data.language });
              sessionStorage.removeItem(key);
            }
          } catch { /* Optional analytics never blocks status or navigation. */ }
        }
        setOrder(data); setError(data.verification_pending && !MAIB_FINAL_STATUSES.includes(data.status) ? t('maib.statusError') : '');
        if (MAIB_FINAL_STATUSES.includes(data.status)) {
          try { sessionStorage.removeItem(`catdai:maib:request:${user.id}:${data.product_key}${data.quantity > 1 ? `:${data.quantity}` : ''}`); }
          catch { /* Storage restrictions must not block a verified payment return. */ }
        } else timer = setTimeout(poll, 5000);
        const destination = maibResultContext(data).autoReturnTo;
        if (['paid','partially_refunded'].includes(data.status) && destination) {
          if (isGuest && data.product_key !== AUCTION_PASS_PRODUCT) queueGuestAccountPrompt({ userId: user?.id, provider: 'maib', order: data });
          window.location.replace(paymentAppLink(destination));
        }
      } catch {
        if (!stopped) { setError(t('maib.statusError')); timer = setTimeout(poll, 5000); }
      } finally { if (!stopped) setChecking(false); }
    }
    poll();
    return () => { stopped = true; clearTimeout(timer); controller.abort(); };
  }, [result, params, session?.access_token, user?.id, isGuest, refresh, t, sandbox]);
  async function start(event) {
    event.preventDefault();
    if (inFlight.current || !product || (!checkoutSession?.access_token && !guestAllowed)) return;
    const paymentEmail = receiptEmail(email);
    const firstInvalidField = !paymentEmail || emailField.current?.validity.typeMismatch ? 'email' : !accepted ? 'terms' : null;
    if (firstInvalidField) {
      setInvalidField(firstInvalidField);
      const field = firstInvalidField === 'email' ? emailField.current : termsField.current;
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setInvalidField(null);
    inFlight.current = true; setBusy(true); setError('');
    let guestSessionFailed = false;
    try {
      let paymentSession = checkoutSession;
      if (!paymentSession?.access_token && guestAllowed) {
        const outcome = await continueAsGuest();
        if (outcome.error || !outcome.session?.access_token) { guestSessionFailed = true; throw new Error('Guest session unavailable'); }
        paymentSession = outcome.session;
      }
      const payer = paymentSession.user || user;
      trackPaymentCheckoutEvent('maib_continue_clicked', { accessToken: paymentSession.access_token, provider: 'maib', product_key: product.key });
      trackPaymentAnalytics('maib_pay_button_clicked', product.key, { quantity: product.quantity, sandbox,
        checkout_source: params.get('checkout_source'), buyer_type: payer?.is_anonymous ? 'guest' : 'account', language: lang });
      const ga4Context = await capturePaymentAnalytics(sandbox);
      const key = `catdai:maib:request:${payer.id}:${product.key}${product.quantity > 1 ? `:${product.quantity}` : ''}`;
      const requestKey = sessionStorage.getItem(key) || crypto.randomUUID();
      sessionStorage.setItem(key, requestKey);
      const response = await fetch('/api/payments/maib/create', {
        method: 'POST',
        headers: { Authorization: `Bearer ${paymentSession.access_token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_key: product.key,
          quantity: product.quantity,
          lang,
          checkout_source: params.get('checkout_source'),
          return_to: params.get('return_to'),
          request_key: requestKey,
          terms_accepted: accepted,
          terms_version: MAIB_TERMS_VERSION,
          receipt_email: paymentEmail,
          ga4_context: ga4Context,
          ad_attribution: getCheckoutAdAttribution(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error('checkout');
      trackPaymentCheckoutEvent('checkout_order_created', { accessToken: paymentSession.access_token, provider: 'maib', order_id: data.order_id, product_key: product.key });
      if (data.checkout?.url) {
        trackPaymentAnalytics('sent_to_maib', product.key, { quantity: product.quantity, sandbox,
          checkout_source: params.get('checkout_source'), buyer_type: payer?.is_anonymous ? 'guest' : 'account', language: lang });
        try { sessionStorage.setItem(`catdai:maib:redirect:${data.order_id}`, String(Date.now())); } catch {}
        window.location.assign(data.checkout.url);
      }
      else window.location.assign(paymentAppLink(`/payment/maib/success?order_id=${encodeURIComponent(data.order_id)}&lang=${lang}`));
    } catch {
      trackPaymentAnalytics('checkout_error', product.key, { quantity: product.quantity, sandbox,
        checkout_source: params.get('checkout_source'), buyer_type: isGuest ? 'guest' : 'account', language: lang,
        error_reason: guestSessionFailed ? 'guest_session_unavailable' : 'checkout_request_failed' });
      setError(t(guestSessionFailed ? 'payment.guestUnavailable' : 'maib.checkoutError')); setBusy(false); inFlight.current = false;
    }
  }
  // The result destination comes only from the authenticated server order.
  const amount = `${((order?.amount_minor ?? product?.amount_minor ?? 0) / 100).toLocaleString(lang === 'en' ? 'en-GB' : lang === 'ru' ? 'ru-MD' : 'ro-MD')} ${order?.currency_code || product?.currency_code || 'MDL'}`;
  const useCount = Object.values(grants).reduce((total, count) => total + count, 0);
  const usePlural = new Intl.PluralRules(lang).select(useCount);
  const auctionPass = product?.key === AUCTION_PASS_PRODUCT;
  const hasUseCountTitle = params?.get('checkout_source') === 'pricing' || product?.key.startsWith('all_features_') || product?.key.startsWith('credits_');
  const isFeatureCheckout = !result && params?.get('checkout_source') !== 'pricing' && product?.key.endsWith('_single');
  const featureContent = isFeatureCheckout ? FEATURE_PURCHASE_CONTENT[product.key] : null;
  const isContextualCheckout = auctionPass || Boolean(featureContent);
  const backToResultPath = isContextualCheckout ? featureResultPath(params?.get('return_to')) : null;
  const property = isContextualCheckout && product.key === 'cadastru_lookup_single' ? cadastruProperty : null;
  const propertyAddress = property?.address || formatSearchedAddress(property?.searchedAddress, t);
  return <div className={`flex min-h-screen flex-col text-gray-950 ${result || isContextualCheckout ? 'bg-gray-50' : 'bg-checkout-background'}`}>
    {result ? <header className="border-b border-gray-100 bg-white">
      <div className="mx-auto flex h-16 max-w-3xl items-center px-6">
        <Link href={paymentAppLink('/')} aria-label={t('nav.homeAriaLabel')} className="flex items-center gap-3 whitespace-nowrap">
          <img src="/icon0.svg" alt="" className="h-11 w-auto object-contain" />
          <span className="text-lg font-semibold tracking-tight">Cât Dai?</span>
        </Link>
      </div>
    </header> : <Navbar showControls={false} homeHref={paymentAppLink('/')} compact={Boolean(property)} />}
    <main className={`mx-auto w-full max-w-3xl flex-1 ${property ? 'px-3 pb-10 pt-2 sm:px-6 sm:pt-10' : result ? 'px-6 py-10' : 'px-6 pb-10 pt-4 sm:pt-10'}`}>
      {result ? loading || !params ? <p role="status">{t('payment.statusCheckingTitle')}</p> : !session ? <section className="rounded-2xl border border-gray-200 bg-white p-6">
        <h1 className="mb-5 text-xl font-semibold">{t('payment.statusLoginRequired')}</h1><AuthOptions />
      </section> : <MaibPaymentResultCard order={order} checking={checking} error={error} lang={lang} t={t} onRefresh={() => setRefresh(value => value + 1)} sandbox={sandbox} /> : <>
      <div className="relative grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-x-2 sm:block">
        {backToResultPath && <BackButton href={paymentAppLink(backToResultPath)} className="col-start-1 row-start-1 rounded focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-gray-500 max-sm:h-11 max-sm:w-11 max-sm:justify-center max-sm:gap-0 max-sm:rounded-xl max-sm:text-gray-600 max-sm:hover:bg-gray-100 sm:w-max sm:max-xl:mb-5 xl:absolute xl:top-0 xl:right-full xl:mr-8 xl:h-10">
          <span className="sr-only sm:not-sr-only">{t('payment.checkoutBackToResult')}</span>
        </BackButton>}
        <div className="contents sm:flex sm:items-center sm:gap-3">
          {isContextualCheckout && <span className="col-start-3 row-start-1 inline-flex h-11 w-11 shrink-0 items-center justify-center text-emerald-700 sm:h-10 sm:w-10 sm:rounded-xl sm:border sm:border-emerald-200 sm:bg-emerald-50"><LockIcon size={20} /></span>}
          <h1 className="col-start-2 row-start-1 text-center text-xl font-bold leading-tight sm:text-left sm:text-3xl sm:leading-9">{t('payment.checkoutTitle')}</h1>
        </div>
      </div>
      <section className={`bg-white shadow-sm sm:mt-6 ${property ? 'mt-1 p-3 sm:p-6' : 'mt-4 p-6'} ${isContextualCheckout ? 'rounded-2xl border-2 border-emerald-200' : 'rounded-xl border border-gray-200'}`}>
        {product && <>
          <div className={`flex justify-between ${property ? 'mb-2 gap-2 sm:mb-3 sm:gap-4' : 'mb-4 gap-4'}`}>
            <div className="min-w-0">
              <h2 className={`font-bold ${property ? 'text-base leading-tight sm:text-xl' : 'text-xl'}`}>{featureContent ? t(featureContent.checkoutTitle) : order?.product_title || maibProductTitle(product.key, lang, product.quantity, result ? undefined : params?.get('checkout_source'))}</h2>
              <p className={`text-gray-600 ${property ? 'mt-1 text-xs sm:mt-2 sm:text-sm' : 'mt-2 text-sm'}`}>
                {auctionPass ? t('maib.auctionPassPeriod') : property || hasUseCountTitle ? t('maib.extraBadge') : isContextualCheckout ? t(`payment.checkoutUnlocks.${usePlural}`, { count: useCount }) : t(`maib.checkoutUses.${usePlural}`, { count: useCount })}
              </p>
            </div>
            <strong className={`shrink-0 text-xl ${isContextualCheckout ? 'text-emerald-800' : ''}`}>{amount}</strong>
          </div>
          {property && <dl className="mb-2 space-y-1 rounded-lg bg-gray-50 px-2 py-1.5 text-sm sm:mb-3 sm:space-y-2 sm:px-3 sm:py-2">
            {property.cadastralNumber && <div className="flex items-baseline gap-x-2">
              <dt className="text-gray-600">{t('form.cadastralNumber')}</dt>
              <dd className="break-words font-semibold tabular-nums">{property.cadastralNumber}</dd>
            </div>}
            {propertyAddress && <div>
              <dt className="text-gray-600 max-sm:sr-only">{t('form.cadastralAddress')}</dt>
              <dd className="break-words font-semibold">{propertyAddress}</dd>
            </div>}
          </dl>}
          {property || auctionPass ? (property?.benefits || auctionPass) && <div className="mb-3 border-t border-emerald-100 pt-2 sm:mb-6 sm:pt-4">
            <p className="mb-2 text-xs font-semibold leading-4 text-gray-950 sm:mb-3 sm:text-sm sm:leading-5">{t('cadastru.checkout.availableData')}</p>
            <FeaturePurchaseBenefits productKey={product.key} cadastruBenefits={property?.benefits} compact />
            {auctionPass && <>
              <p className="mt-2 text-xs leading-relaxed text-gray-600">{t('maib.auctionPassAvailability')}</p>
              <div className="mt-3 border-t border-gray-200 pt-3 text-sm text-gray-600">
                <p className="font-semibold text-gray-900">{t('maib.auctionPassPlanned')}</p>
                <ul className="mt-1 list-disc space-y-1 pl-5">
                  <li>{t('maib.auctionPassPlannedCadastral')}</li>
                  <li>{t('maib.auctionPassPlannedMarketPrices')}</li>
                </ul>
              </div>
            </>}
          </div> : featureContent && <>
            <p className="border-t border-emerald-100 pt-4 text-sm font-semibold text-gray-950">{t('payment.featureIncludes')}</p>
            <div className="mb-6 mt-3">
              <FeaturePurchaseBenefits productKey={product.key} />
              {product.key === 'cadastru_lookup_single' && <p className="mt-4 text-xs leading-relaxed text-gray-500"><em>{t('cadastru.purchaseAvailabilityNote')}</em></p>}
            </div>
          </>}
          {!result && !isFeatureCheckout && !auctionPass && <p className="mb-5 text-sm text-gray-600">{t('maib.checkoutCreditNote')}</p>}
        </>}
        {!params || (loading && !guestAllowed) ? <p>{t('payment.checkoutLoading')}</p> : !checkoutSession && !guestAllowed ? <>
          {pricingCheckout || auctionPass ? <>
            <p className="mb-5">{t(auctionPass ? 'maib.auctionPassLoginRequired' : 'payment.loginRequiredForCheckout')}</p><AuthOptions />
          </> : <p>{t('payment.checkoutContextRequired')}</p>}
        </> : product ? <>
          <form noValidate onSubmit={start}>
            <label htmlFor="receipt-email" className="block text-sm font-semibold">{t('maib.receiptEmail')}</label>
            <input ref={emailField} id="receipt-email" type="email" autoComplete="email" placeholder={t('maib.receiptEmailPlaceholder')} required maxLength={254} value={email}
              aria-invalid={invalidField === 'email'} onChange={event => { setEmailInput(event.target.value); if (invalidField === 'email') setInvalidField(null); }}
              disabled={busy} className={`w-full rounded-lg border border-gray-300 px-3 aria-invalid:border-red-400 aria-invalid:outline-2 aria-invalid:outline-red-400 ${property ? 'mb-3 mt-1 min-h-11 py-2 sm:mb-5 sm:mt-2 sm:py-3' : 'mb-5 mt-2 py-3'}`} />
            <label className={`flex items-start gap-3 text-sm ${property ? 'mb-3 sm:mb-4' : 'mb-4'}`}>
              <input ref={termsField} type="checkbox" required checked={accepted} aria-invalid={invalidField === 'terms'}
                onChange={event => { setAccepted(event.target.checked); if (invalidField === 'terms') setInvalidField(null); }}
                disabled={busy} className="mt-1 h-4 w-4 shrink-0 accent-emerald-700 aria-invalid:outline-2 aria-invalid:outline-offset-2 aria-invalid:outline-red-400" />
              <span>{t('maib.acceptTerms')} <Link href={paymentAppLink('/terms')} target="_blank" rel="noopener noreferrer" className="underline">{t('footer.terms')}</Link></span>
            </label>
            <button type="submit" disabled={busy || loading || activeProvider === 'guest'} className={`w-full cursor-pointer rounded-lg px-5 py-3 font-semibold text-white disabled:cursor-wait disabled:opacity-50 ${isContextualCheckout ? 'bg-emerald-700 hover:bg-emerald-800' : 'bg-primary'}`}>{busy ? t('payment.checkoutLoading') : t('maib.pay', { amount })}</button>
            <div className={`flex flex-wrap items-center justify-center gap-x-3 gap-y-2 ${property ? 'mt-2 sm:mt-4' : 'mt-4'}`}>
              {property && <p className="flex w-full items-center justify-center gap-2 text-xs text-gray-500">
                <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m13 3-9 11h7l-1 7 10-12h-7l1-6z" /></svg>
                {t('cadastru.checkout.immediateAccess')}
              </p>}
              <p className="flex items-center gap-2 text-xs text-gray-500"><svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="5" y="10" width="14" height="11" rx="2" /><path d="M8 10V7a4 4 0 0 1 8 0v3M12 14v3" /></svg>{t('payment.secureLabel')}</p>
              <PaymentLogos provider="maib" checkout />
            </div>
          </form>
        </> : <p>{t('maib.invalidProduct')}</p>}
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{error}</p>}
      </section>
      {!auctionPass && <CheckoutPackagesCard showSavings={!property} />}
      </>}
    </main>
    {!result && <Footer checkout />}
  </div>;
}
