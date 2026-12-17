const features = ["sale_estimate", "rent_estimate", "listing_analysis", "cadastru_lookup", "yield_calculator", "pdf_report"];
const allFeatures = (count) => Object.fromEntries(features.map((feature) => [feature, count]));
export const AUCTION_PASS_PRODUCT = 'auctions_30_days';

const products = {
  standard_pack: { amount_mdl: 99, grants: allFeatures(2) },
  pro_pack: { amount_mdl: 199, grants: allFeatures(10) },
  extra_pack: { amount_mdl: 499, grants: allFeatures(50) },
  sale_estimate_single: { amount_mdl: 49, grants: { sale_estimate: 1 } },
  rent_estimate_single: { amount_mdl: 49, grants: { rent_estimate: 1 } },
  listing_analysis_single: { amount_mdl: 49, grants: { listing_analysis: 1 } },
  cadastru_lookup_single: { amount_mdl: 49, grants: { cadastru_lookup: 1 } },
  cadastru_lookup_5: { amount_mdl: 99, grants: { cadastru_lookup: 5 } },
  cadastru_lookup_20: { amount_mdl: 299, grants: { cadastru_lookup: 20 } },
  // One source bucket funds the shared balance for every feature.
  credits_4: { amount_mdl: 98, grants: { cadastru_lookup: 4 } },
  credits_10: { amount_mdl: 245, grants: { cadastru_lookup: 10 } },
  credits_20: { amount_mdl: 290, grants: { cadastru_lookup: 20 } },
  credits_50: { amount_mdl: 490, grants: { cadastru_lookup: 50 } },
  all_features_20: { amount_mdl: 299, grants: allFeatures(20) },
  all_features_5: { amount_mdl: 99, grants: allFeatures(5) },
  property_combo_1: { amount_mdl: 59, grants: { cadastru_lookup: 1, sale_estimate: 1, pdf_report: 1 } },
  yield_calculator_single: { amount_mdl: 49, grants: { yield_calculator: 1 } },
  pdf_report_single: { amount_mdl: 49, grants: { pdf_report: 1 } },
  [AUCTION_PASS_PRODUCT]: { amount_mdl: 149, grants: {} },
};

export const MAX_SINGLE_QUANTITY = 100;
export const MAIB_PRICING_PRODUCTS = {
  single: "cadastru_lookup_single",
  four: "credits_4",
  twenty: "credits_20",
};

export function maibProduct(key, quantity = 1) {
  if (typeof key !== "string" || !Object.hasOwn(products, key)) return null;
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_SINGLE_QUANTITY) return null;
  const single = key.endsWith("_single");
  if (!single && quantity !== 1) return null;
  const { amount_mdl, grants } = products[key];
  const amount_minor = amount_mdl * quantity * 100;
  const base_minor = amount_mdl * quantity * 100;
  const discount_mdl = (base_minor - amount_minor) / 100;
  const discount_percent = Math.round((base_minor - amount_minor) / base_minor * 100);
  return { key, quantity, discount_mdl, discount_percent, amount_minor, amount_mdl: amount_minor / 100, currency_code: "MDL", billingMode: "one_time",
    grants: Object.fromEntries(Object.entries(grants).map(([feature, count]) => [feature, count * quantity])) };
}

function maibCreditSavingsPercent(key) {
  const product = maibProduct(key);
  if (!product) return 0;
  const uses = Object.values(product.grants).reduce((total, count) => total + count, 0);
  const standardAmount = uses * products.cadastru_lookup_single.amount_mdl;
  return (standardAmount - product.amount_mdl) * 100 / standardAmount;
}

function formatSavingsPercent(percent) {
  const rounded = Math.round(percent);
  return `${percent === rounded ? "" : "~"}${rounded}%`;
}

export function maibCreditSavingsLabel(key) {
  return formatSavingsPercent(maibCreditSavingsPercent(key));
}

export const MAIB_MAX_PRICING_SAVINGS_LABEL = formatSavingsPercent(
  Math.max(...Object.values(MAIB_PRICING_PRODUCTS).map(maibCreditSavingsPercent)),
);

export function maibOrderQuantity(order) {
  const product = products[order?.product_key];
  if (!product || !order.product_key.endsWith("_single")) return 1;
  const quantity = order.grants?.[Object.keys(product.grants)[0]];
  return Number.isInteger(quantity) && quantity > 0 ? quantity : 1;
}
