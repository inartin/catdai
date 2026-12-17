'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import BlurWall from '@/components/BlurWall';
import LockIcon from '@/components/icons/LockIcon';
import { useAuth } from '@/context/AuthContext';
import { AUCTION_PASS_PRODUCT, maibProduct } from '@/lib/maib/products.mjs';
import { paymentAppLink } from '@/lib/payment-urls.mjs';

export function useAuctionAccess(endpoint) {
  const { session, loading, isGuest } = useAuth();
  const token = isGuest ? null : session?.access_token;
  const [access, setAccess] = useState(null);

  useEffect(() => {
    if (loading || !token) return;
    const controller = new AbortController();
    let timer;
    let checking = false;
    async function load() {
      if (checking) return;
      checking = true;
      try {
        const started = performance.now();
        const response = await fetch(endpoint, {
          headers: { Authorization: `Bearer ${token}` }, cache: 'no-store', signal: controller.signal,
        });
        if (!response.ok) {
          if (!controller.signal.aborted) {
            clearTimeout(timer);
            setAccess({ token, endpoint, status: response.status === 403 ? 'locked' : 'unavailable' });
          }
          return;
        }
        const { result, remainingMs, source } = await response.json();
        if (controller.signal.aborted) return;
        clearTimeout(timer);
        const remaining = remainingMs - (performance.now() - started);
        if (remaining <= 0) {
          setAccess({ token, endpoint, status: 'locked' });
          return;
        }
        setAccess({ token, endpoint, status: 'paid', result, source });
        timer = setTimeout(() => {
          if (remaining <= 86_400_000) setAccess(null);
          load();
        }, Math.min(remaining, 86_400_000));
      } catch {
        if (!controller.signal.aborted) {
          clearTimeout(timer);
          setAccess({ token, endpoint, status: 'unavailable' });
        }
      } finally {
        checking = false;
      }
    }
    load();
    window.addEventListener('focus', load);
    return () => {
      controller.abort();
      clearTimeout(timer);
      window.removeEventListener('focus', load);
    };
  }, [endpoint, loading, token]);

  if (loading) return { status: 'checking' };
  if (!token) return { status: 'locked' };
  return access?.token === token && access.endpoint === endpoint ? access : { status: 'checking' };
}

export function LockedAuctionValue() {
  return <BlurWall className="inline-block max-w-full rounded" overlayClassName="bg-surface/25">
    <span aria-hidden="true" className="select-none">••••••••••</span>
  </BlurWall>;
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
