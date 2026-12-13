import { loadCadastruFavorites } from "@/lib/admin-cadastru-favorites";
import { loadCadastruResultCategories } from "@/lib/admin-cadastru-result-categories";
import { loadCadastruSuggestionActivity } from "@/lib/admin-cadastru-suggestion-activity";
import { loadCadastruShareStatistics } from "@/lib/cadastru-share-statistics";
import { loadPaidCadastruSearchIds } from "@/lib/admin-cadastru-search-payments";

export async function loadAdminCadastruSearchRows(searches) {
  const [rows, paidIds] = await Promise.all([
    loadCadastruFavorites(searches)
      .then(loadCadastruShareStatistics)
      .then(loadCadastruSuggestionActivity)
      .then(loadCadastruResultCategories),
    loadPaidCadastruSearchIds(searches).catch((error) => {
      console.error("[admin-cadastru-searches] payment status unavailable:", error.message);
      return null;
    }),
  ]);
  return rows.map((row) => ({ ...row, paid: row.lookup_id ? (paidIds?.has(String(row.id)) ?? null) : false }));
}
