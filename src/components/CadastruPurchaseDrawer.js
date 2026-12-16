"use client";

import Link from "next/link";
import { useId, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "@/context/LanguageContext";
import { withCadastruCheckoutNearby } from "@/lib/cadastru-checkout-benefits";
import { localizedPublicPath } from "@/lib/language";
import { MAIB_PRICING_PRODUCTS, maibProduct } from "@/lib/maib/products.mjs";
import FeaturePurchaseBenefits from "@/components/FeaturePurchaseBenefits";
import LockIcon from "@/components/icons/LockIcon";
import MobileActionDock, { MobileActionDockSpacer } from "@/components/MobileActionDock";

const subscribeToPortal = () => () => {};
const showFourReportOffer = maibProduct(MAIB_PRICING_PRODUCTS.four).amount_mdl === 2 * maibProduct(MAIB_PRICING_PRODUCTS.single).amount_mdl;

export default function CadastruPurchaseDrawer({ price, benefits, nearby, onCheckout }) {
  const { t, lang } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const toggle = useRef(null);
  const detailsId = useId();
  const portalTarget = useSyncExternalStore(subscribeToPortal, () => document.body, () => null);
  if (!portalTarget) return null;

  const title = t("cadastru.mobilePurchaseTitle", { price });
  const subtitle = `${t("cadastru.purchaseImmediateAccess")} · ${t("maib.extraBadge")}`;
  return (
    <>
      <MobileActionDockSpacer className="min-h-[calc(7rem+env(safe-area-inset-bottom))]" />
      {createPortal(
        <MobileActionDock label={title} floating onKeyDown={event => {
          if (event.key !== "Escape" || !expanded) return;
          setExpanded(false);
          toggle.current?.focus();
        }}>
          <div className="flex items-center justify-between gap-2">
            <button type="button" ref={toggle} aria-expanded={expanded} aria-controls={detailsId}
              aria-label={`${title}. ${t(expanded ? "pricing.hideDetails" : "pricing.showDetails")}`}
              onClick={() => setExpanded(value => !value)}
              className="min-h-11 min-w-0 cursor-pointer rounded-lg text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
              <span aria-hidden="true" className="absolute inset-x-0 top-0 flex h-5 items-center justify-center">
                <span className="h-1 w-8 rounded-full bg-emerald-700/25" />
              </span>
              <span className="text-sm font-bold leading-tight text-emphasis sm:text-base">
                {title}{" "}
                <svg viewBox="0 0 24 24" className={`inline size-3.5 text-emerald-700 ${expanded ? "rotate-180" : ""}`} fill="none"
                  stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m6 15 6-6 6 6" /></svg>
              </span>
              <span className="mt-0.5 block text-xs leading-tight text-secondary sm:text-sm">{subtitle}</span>
            </button>
            <button type="button" onClick={onCheckout}
              className="inline-flex min-h-[3.125rem] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-700 px-3 text-sm font-semibold text-white hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700 sm:px-4 sm:text-base">
              <LockIcon size={15} strokeWidth={2.2} className="shrink-0" />
              {t("payment.unlock")}
            </button>
          </div>
          <div id={detailsId} hidden={!expanded} className="mt-4 max-h-[55dvh] overflow-y-auto overscroll-contain border-t border-divider pt-4">
            {benefits && <FeaturePurchaseBenefits cadastruBenefits={withCadastruCheckoutNearby(benefits, nearby)} className="border-b border-divider pb-5" />}
            <div className={`text-center text-sm ${benefits ? "pt-4" : ""}`}>
              <p className="font-semibold text-emphasis">{t("payment.checkoutPackagesTitle")}</p>
              <Link href={localizedPublicPath("/pricing", lang)}
                className="mt-1 inline-block rounded text-emerald-700 underline underline-offset-4 hover:text-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-700">
                {t(showFourReportOffer ? "cadastru.purchaseFourReports" : "payment.showAllPackages")}
              </Link>
            </div>
          </div>
        </MobileActionDock>, portalTarget,
      )}
    </>
  );
}
