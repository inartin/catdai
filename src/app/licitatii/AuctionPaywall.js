'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import LockIcon from '@/components/icons/LockIcon';
import { useAuth } from '@/context/AuthContext';
import { AUCTION_PASS_PRODUCT, maibProduct } from '@/lib/maib/products.mjs';
import { paymentAppLink } from '@/lib/payment-urls.mjs';
import { auctionAccessEndpoint, validAuctionId } from '@/lib/auction-search';
import { auctionAccessStillValid, cachedAuctionAccess, requestAuctionAccess, setAuctionAccessOwner } from '@/lib/auction-access-client';

export function AuctionAccessWarmup({ lang }) {
  const { session, loading, isGuest } = useAuth();
  const pathname = usePathname();
  const search = useSearchParams();
  const id = pathname.split('/').filter(Boolean).at(-1);
  const endpoint = id === 'licitatii' || validAuctionId(id) ? auctionAccessEndpoint(lang, Object.fromEntries(search), validAuctionId(id) ? id : undefined) : null;
  const token = isGuest ? null : session?.access_token;

  useEffect(() => {
    if (loading) return;
    setAuctionAccessOwner(token || null);
    if (token && endpoint) void requestAuctionAccess(token, endpoint);
  }, [endpoint, loading, token]);
  return null;
}

export function useAuctionAccess(endpoint, preview) {
  const { session, loading, isGuest } = useAuth();
  const token = isGuest ? null : session?.access_token;
  const [access, setAccess] = useState(null);
  const prefetch = useCallback(target => {
    if (token && !loading) void requestAuctionAccess(token, target);
  }, [loading, token]);

  useEffect(() => {
    if (loading || !token) return;
    let active = true;
    let timer;
    let checking = false;
    async function load(force = false) {
      if (checking) return;
      checking = true;
      const next = await requestAuctionAccess(token, endpoint, force);
      checking = false;
      if (!active) return;
      clearTimeout(timer);
      setAccess(next);
      if (next.status === 'paid') {
        const remaining = Math.max(0, next.expiresAt - Date.now());
        timer = setTimeout(() => {
          if (remaining <= 86_400_000) setAccess(null);
          load(true);
        }, Math.min(remaining, 86_400_000));
      }
    }
    load();
    const refresh = () => load(true);
    window.addEventListener('focus', refresh);
    return () => {
      active = false;
      clearTimeout(timer);
      window.removeEventListener('focus', refresh);
    };
  }, [endpoint, loading, token, preview]);

  if (loading) return { status: 'checking', prefetch };
  if (!token) return { status: 'locked', prefetch };
  const current = access?.token === token && access.endpoint === endpoint && auctionAccessStillValid(access) ? access : cachedAuctionAccess(token, endpoint);
  return { ...(current || { status: 'checking' }), prefetch };
}

export function LockedAuctionValue({ pending = false }) {
  if (pending) return <span aria-hidden="true" className="inline-block h-3 w-12 rounded bg-primary/10 motion-safe:animate-pulse" />;
  return <span aria-hidden="true" className="inline-block max-w-full select-none blur-sm">999999</span>;
}

export function AuctionOffer({ access, checkoutEnabled, returnTo, lang, copy }) {
  if (access === 'paid') return null;
  if (access === 'checking') return <p role="status" className="sr-only">{copy.paywall.checking}</p>;
  if (access === 'unavailable' || !checkoutEnabled) {
    return <p role="status" className="mb-4 text-sm text-secondary">{copy.paywall.unavailable}</p>;
  }
  const product = maibProduct(AUCTION_PASS_PRODUCT);
  const price = `${product.amount_mdl} ${product.currency_code}`;
  const query = new URLSearchParams({ product_key: product.key, lang, return_to: returnTo });
  return (
    <section className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-primary/35 bg-surface p-4 shadow-sm sm:p-5">
      <div>
        <h2 className="flex items-center gap-2 font-semibold text-heading"><LockIcon />{copy.paywall.title}</h2>
        <p className="mt-1 text-sm text-secondary">{copy.paywall.period}</p>
      </div>
      <Link href={paymentAppLink(`/payment/checkout?${query}`)} prefetch={false}
        className="inline-flex min-h-11 items-center rounded-lg bg-primary px-4 text-sm font-semibold text-white hover:bg-primary-dark focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        {copy.paywall.action.replace('{price}', price)}
      </Link>
    </section>
  );
}
