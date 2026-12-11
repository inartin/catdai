import { fetchExternalCadastralData } from "@/lib/cadastru-external-api";
import { normalizeEserviciiLocation } from "@/lib/cadastru-eservicii-location";
import { persistCadastruRecord } from "@/lib/cadastru-records";
import { scheduleCadastruRefresh, isUsableCadastruRefresh } from "@/lib/cadastru-refresh";

export function scheduleCadastruNumberRefresh(entry) {
  const number = entry.payload.cadastral_number;
  scheduleCadastruRefresh(`number:${number.replace(/\D/g, "")}`, async () => {
    const payload = normalizeEserviciiLocation(await fetchExternalCadastralData(number, { trackUsage: false }));
    if (!await isUsableCadastruRefresh(entry.payload, payload)) return;
    await persistCadastruRecord({ ...payload, district_lookup_checked: true }, {
      cadastralNumber: number, lookupSource: "api", officialFetch: true, countLookup: false,
    });
  });
}

