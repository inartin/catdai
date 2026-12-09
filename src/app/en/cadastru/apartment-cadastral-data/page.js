import CadastruExamplePage from "@/components/CadastruExamplePage";
import { cadastruExampleMetadata } from "@/lib/cadastru-example";

export const metadata = cadastruExampleMetadata("apartment", "en");

export default function Page() {
  return <CadastruExamplePage type="apartment" lang="en" />;
}
