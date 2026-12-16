"use client";

import { useTranslation } from "@/context/LanguageContext";
import { FEATURE_PURCHASE_CONTENT } from "@/lib/feature-purchase-content";

export default function FeaturePurchaseBenefits({ productKey, cadastruBenefits, compact = false, className = "" }) {
  const { t } = useTranslation();
  const labels = cadastruBenefits ? cadastruBenefits.rows.map(([category, extra]) => {
    const label = t(`cadastru.checkout.${category}`, { count: cadastruBenefits.constructionCount });
    return extra ? t(`cadastru.checkout.with_${extra}`, { label }) : label;
  }) : FEATURE_PURCHASE_CONTENT[productKey]?.benefits.map(key => t(key));
  if (!labels?.length) return null;
  return (
    <ul className={`${compact ? "space-y-1 sm:space-y-4" : "space-y-4"} ${className}`}>
      {labels.map((label) => (
        <li key={label} className={`flex items-start text-sm sm:text-base ${cadastruBenefits && !compact ? "text-body" : "text-gray-900"} ${compact ? "gap-2 leading-[1.125rem] sm:gap-3 sm:leading-6" : "gap-3 leading-6"}`}>
          <span aria-hidden="true" className="shrink-0 font-semibold text-emerald-700">✓</span>
          <span>{label}</span>
        </li>
      ))}
    </ul>
  );
}
