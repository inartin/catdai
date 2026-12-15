'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export default function AuctionAutoRefresh() {
  const router = useRouter();
  useEffect(() => {
    const poll = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 60_000);
    return () => clearInterval(poll);
  }, [router]);
  return null;
}
