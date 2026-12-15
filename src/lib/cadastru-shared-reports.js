import crypto from "node:crypto";
import { cleanCadastruPayload } from "@/lib/cadastru-cache";
import { resolveCadastruShareSearch } from "@/lib/cadastru-share-statistics";
import { makePaidFeatureUsageKey } from "@/lib/paid-feature-usage";
import { shouldPersistRuntimeData } from "@/lib/runtime-persistence";
import { shouldCollectStatistics } from "@/lib/statistics-context";
import { supabaseAdmin } from "@/lib/supabase-admin";

export async function getOrCreateCadastruShare({ payload, userId, number, address, searchToken }) {
  const snapshot = cleanCadastruPayload(payload);
  delete snapshot.cadastru_evaluation_token;
  snapshot.locked_sections = {};
  const searchEventId = await resolveCadastruShareSearch(searchToken, userId, number, address, payload);
  const reportHash = makePaidFeatureUsageKey("cadastru_share", searchEventId ? { snapshot, search_event_id: searchEventId } : snapshot);
  const findExisting = async () => {
    const { data, error } = await supabaseAdmin.from("cadastru_shared_reports").select("slug")
      .eq("sharer_user_id", userId).eq("report_hash", reportHash).maybeSingle();
    if (error) throw error;
    return data?.slug;
  };
  const existing = await findExisting();
  if (existing) return existing;
  if (!shouldPersistRuntimeData()) throw new Error("Cadastru share persistence is disabled");

  const report = { sharer_user_id: userId, report_hash: reportHash, payload: snapshot,
    collect_statistics: shouldCollectStatistics(), search_event_id: searchEventId };
  for (let attempt = 0; attempt < 3; attempt++) {
    const slug = crypto.randomBytes(24).toString("hex");
    const { error } = await supabaseAdmin.from("cadastru_shared_reports").insert({ ...report, slug });
    if (!error) return slug;
    if (error.code !== "23505") throw error;
    // Concurrent shares can save the same snapshot while the code is allocated.
    const concurrent = await findExisting();
    if (concurrent) return concurrent;
  }
  throw new Error("Could not allocate a unique report code");
}
