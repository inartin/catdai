import CadastruExamplePage from "@/components/CadastruExamplePage";
import { cadastruExampleMetadata } from "@/lib/cadastru-example";

export const metadata = cadastruExampleMetadata("land", "ro");

export default function Page() {
  return <CadastruExamplePage type="land" lang="ro" />;
}
