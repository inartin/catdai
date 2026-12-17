import { paymentMetadata } from '@/lib/payment-metadata';
import { environment } from '@/lib/maib/client.mjs';
import { AUCTION_PASS_PRODUCT } from '@/lib/maib/products.mjs';
import { freeFeatureCheckoutRedirect } from '@/lib/payment-urls.mjs';
import { redirect } from 'next/navigation';
export const dynamic = 'force-dynamic';
import MaibPaymentPage from '@/components/MaibPaymentPage';
import { getCadastruCheckoutProperty } from '@/lib/cadastru-checkout';
export const generateMetadata = () => paymentMetadata(false);
export default async function MaibCheckout({ searchParams }) {
  const input = await searchParams;
  const freeResult = freeFeatureCheckoutRedirect(input.product_key, input.return_to, input.lang);
  if (freeResult) return redirect(freeResult);
  const cadastruProperty = getCadastruCheckoutProperty(input);
  const checkoutQuery = (cadastruProperty || input.product_key === AUCTION_PASS_PRODUCT) ? new URLSearchParams(Object.entries(input)
    .filter(([key, value]) => ['product_key', 'quantity', 'lang', 'return_to', 'checkout_source'].includes(key) && typeof value === 'string')).toString() : null;
  return <MaibPaymentPage sandbox={environment() === "sandbox"} cadastruProperty={cadastruProperty} checkoutQuery={checkoutQuery} />;
}
