import { paymentMetadata } from '@/lib/payment-metadata';
import { environment } from '@/lib/maib/client.mjs';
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
  return <MaibPaymentPage sandbox={environment() === "sandbox"} cadastruProperty={getCadastruCheckoutProperty(input)} />;
}
