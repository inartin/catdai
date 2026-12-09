import CadastruExamplePage from "@/components/CadastruExamplePage";
import { cadastruExampleMetadata } from "@/lib/cadastru-example";

export const metadata = cadastruExampleMetadata("apartment", "ru");

export default function Page() {
  return <CadastruExamplePage type="apartment" lang="ru" />;
}
