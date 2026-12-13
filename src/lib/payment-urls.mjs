import { getCanonicalSiteUrl } from './seo.js';
import { featureResultPath } from './guest-checkout.mjs';

const freeProducts = new Map([
  ['rent_estimate_single', {
    result: 'evaluare',
    type: 'rent',
    englishPath: false,
    landing: 'estimeaza?type=rent',
    error: 'The rent estimate is free.',
  }],
  ['yield_calculator_single', {
    result: 'calculator',
    landing: 'calculator',
    error: 'The rental yield calculator is free.',
  }],
  ['listing_analysis_single', {
    result: 'anunt',
    landing: 'verifica-anunt',
    error: 'The 999.md listing analyzer is free.',
  }],
]);

export function freeFeatureCheckoutError(productKey) {
  return typeof productKey === 'string' ? freeProducts.get(productKey.trim())?.error : undefined;
}

export function freeFeatureCheckoutRedirect(productKey, returnTo, lang) {
  const product = typeof productKey === 'string' && freeProducts.get(productKey.trim());
  if (!product) return null;
  const path = featureResultPath(returnTo);
  const url = path && new URL(path, 'https://catdai.local');
  const result = url && url.pathname.replace(/^\/(?:ro\/|ru\/|en\/)?/, '').replace(/\/$/, '');
  if (result === product.result && (!product.type || (url.searchParams.get('type') || url.searchParams.get('mode')) === product.type)) {
    return paymentAppLink(product.englishPath === false ? path.replace(/^\/en\//, '/') : path);
  }
  const prefix = lang === 'ru' || (lang === 'en' && product.englishPath !== false) ? `/${lang}` : '';
  return paymentAppLink(`${prefix}/${product.landing}`);
}

export function paymentSiteOrigin(fallback = process.env.MAIB_PUBLIC_URL || getCanonicalSiteUrl()) {
  return new URL(process.env.NODE_ENV === 'development' ? 'https://dev.catdai.md' : fallback).origin;
}

// Keep same-origin app navigation in production; development always uses the public dev site.
export function paymentAppLink(path) {
  return process.env.NODE_ENV === 'development' ? new URL(path, paymentSiteOrigin()).toString() : path;
}

export function featureCheckoutUrl(productKey, lang, currentUrl) {
  const current = new URL(currentUrl);
  const url = new URL('/payment/checkout', paymentSiteOrigin(current.origin));
  url.searchParams.set('product_key', productKey);
  url.searchParams.set('lang', lang);
  url.searchParams.set('return_to', `${current.pathname}${current.search}`);
  return url.toString();
}
