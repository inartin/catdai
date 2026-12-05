import crypto from 'node:crypto';
import { getSavedCadastruAddress } from './cadastru-favorites.js';
import { featureResultPath } from './guest-checkout.mjs';
import { validateCadastralNumber } from './validation.js';

const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function checkoutKey() {
  const secret = process.env.CADASTRU_EXTERNAL_API_SECRET || process.env.ADMIN_TOKEN;
  return secret && crypto.createHash('sha256').update('catdai:cadastru-checkout:v1\n').update(secret).digest();
}

function propertyIdentity(number, address) {
  if (!address) return validateCadastralNumber(number).value;
  return JSON.stringify([address.city, address.road_type, address.street, address.house_number, address.apartment_number || '']
    .map(value => String(value ?? '').trim().replace(/\s+/g, ' ')));
}

// Keep the real address out of the masked result and bind it to its checkout destination.
export function sealCadastruCheckoutAddress(displayAddress, { cadastralNumber, searchedAddress }) {
  if (typeof displayAddress !== 'string' || !displayAddress.trim() || displayAddress.length > 500) return null;
  const identity = propertyIdentity(cadastralNumber, searchedAddress);
  const key = checkoutKey();
  if (!key || !identity) return null;
  const nonce = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, nonce);
  cipher.setAAD(Buffer.from(identity));
  const data = JSON.stringify({ address: displayAddress.trim(), expires: Date.now() + MAX_AGE_MS });
  const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]).toString('base64url');
}

function openCheckoutAddress(token, identity) {
  const key = checkoutKey();
  if (!key || !identity || !token || token.length > 4200 || !/^[\w-]+$/.test(token)) return null;
  try {
    const bytes = Buffer.from(token, 'base64url');
    const cipher = crypto.createDecipheriv('aes-256-gcm', key, bytes.subarray(0, 12));
    cipher.setAuthTag(bytes.subarray(12, 28));
    cipher.setAAD(Buffer.from(identity));
    const { address, expires } = JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)), cipher.final()]).toString('utf8'));
    return expires >= Date.now() ? address : null;
  } catch {
    return null;
  }
}

export function getCadastruCheckoutProperty({ product_key, checkout_source, return_to }) {
  const path = featureResultPath(return_to);
  if (product_key !== 'cadastru_lookup_single' || checkout_source === 'pricing' || !path) return null;
  const url = new URL(path, 'https://catdai.local');
  if (!/^\/(?:ro\/|ru\/|en\/)?cadastru\/rezultat\/?$/.test(url.pathname) || url.searchParams.has('share_slug')) return null;

  const searchedAddress = getSavedCadastruAddress(url.searchParams);
  const number = validateCadastralNumber(url.searchParams.get('cadastral_number') || '');
  const cadastralNumber = !searchedAddress && number.valid ? number.value : null;
  if (!cadastralNumber && !searchedAddress) return null;

  const address = openCheckoutAddress(url.searchParams.get('checkout_property'), propertyIdentity(cadastralNumber, searchedAddress));
  return { address, cadastralNumber, searchedAddress: address ? null : searchedAddress };
}
