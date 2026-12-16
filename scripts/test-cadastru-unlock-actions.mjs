// Isolated UI checks; no servers, network, or database writes.
// pnpm exec node --experimental-vm-modules scripts/test-cadastru-unlock-actions.mjs
import { cadastruValueLabel } from "../src/lib/cadastru-value-labels.js";
import { cadastruPropertyDetails, isCadastruNonResidential } from "../src/lib/cadastru-property-details.js";
import { CONSTRUCTION_CADASTRAL_RE, validateCadastralNumber } from "../src/lib/validation.js";
import { getCadastruFavoritePath } from "../src/lib/cadastru-favorites.js";
import * as apartmentNumber from "../src/lib/cadastru-apartment-number.js";
import { featureCheckoutUrl } from "../src/lib/payment-urls.mjs";
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import vm from "node:vm";
import crypto from "node:crypto";
import { createRequire } from "node:module";

const trackingContext = vm.createContext({ crypto, URL });
const trackingModule = new vm.SourceTextModule(await fs.readFile("src/lib/cadastru-lookup-tracking.js", "utf8"), { context: trackingContext });
await trackingModule.link(() => new vm.SyntheticModule(["getDeviceId"], function () {
  this.setExport("getDeviceId", () => null);
}, { context: trackingContext }));
await trackingModule.evaluate();

const require = createRequire(import.meta.url);
const { transform, loadBindings } = require("next/dist/build/swc");
await loadBindings();
const jsx = (type, props) => ({ type, props });
const noop = () => null;
const CadastruPurchaseDrawer = () => null;
const locales = Object.fromEntries(await Promise.all(["ro", "ru"].map(async (lang) =>
  [lang, JSON.parse(await fs.readFile(`src/locales/${lang}.json`, "utf8"))])));
let lang = "ro";
const t = (key, vars = {}) => Object.entries(vars).reduce((text, [name, value]) =>
  text.replaceAll(`{${name}}`, String(value)), locales[lang][key] || key);
const translation = { useTranslation: () => ({ lang, t }) };

async function loadJsx(file, mocks, globals = {}) {
  const { code } = await transform(await fs.readFile(file, "utf8"), {
    filename: file,
    jsc: { parser: { syntax: "ecmascript", jsx: true }, transform: { react: { runtime: "automatic" } } },
    module: { type: "es6" },
  });
  const context = vm.createContext({ console, crypto, URL, URLSearchParams, ...globals });
  const jsxModule = new vm.SourceTextModule(code, { context });
  await jsxModule.link((name) => {
    const exports = name === "react/jsx-runtime" ? { jsx, jsxs: jsx, Fragment: "Fragment" }
      : mocks[name] || (name.startsWith("@/components/") ? { default: noop } : null);
    assert(exports, `Unexpected import: ${name}`);
    return new vm.SyntheticModule(Object.keys(exports), function () {
      for (const [key, value] of Object.entries(exports)) this.setExport(key, value);
    }, { context });
  });
  await jsxModule.evaluate();
  return jsxModule.namespace.default;
}

function findNodes(node, predicate) {
  if (node == null || typeof node !== "object") return [];
  if (Array.isArray(node)) return node.flatMap((child) => findNodes(child, predicate));
  return [...(predicate(node) ? [node] : []), ...findNodes(node.props?.children, predicate)];
}

const CadastralDataCard = await loadJsx("src/components/CadastralDataCard.js", {
  "@/context/LanguageContext": translation,
  "@/lib/cadastru-value-labels": { cadastruValueLabel },
  "@/lib/cadastru-property-details": { cadastruPropertyDetails },
});
const address = "22, Strada Luceafărul, Stăuceni";
const purchase = { product_key: "cadastru_lookup_single", price_mdl: 25 };
const multiPropertyPreview = {
  status: "success",
  matched_address: address,
  lands: [{ cadastral_number: "|||||||||||", address, area_m2: "||||", object_type: "||||" }],
  buildings: [{ cadastral_number: "||||||||||||||", address, object_type: "||||" }],
  full_access: false,
  locked_sections: { cadastru_details: true },
  access_limit: { reason: "free_monthly_limit_reached", purchase },
};
const singleNumberPreview = {
  cadastral_number: "0100201.999.01.0101",
  apartment: { address, area_m2: "||||", floor: "2" },
  building: { classifier: "bloc", total_floors: "|" },
  full_access: false,
  locked_sections: { cadastru_details: true, cadastral_number: true },
};
const parcelNumber = "0100201.999";
const parcelPreview = {
  ...multiPropertyPreview,
  cadastral_number: parcelNumber,
  checkout_property: "sealed-property-address",
  checkout_benefits: { constructionCount: 0, rows: [["land", "value"], ["pdf"]] },
  matched_address: address,
  lands: [{ cadastral_number: "|||||||||||", area_m2: "||||", estimated_value_lei: "||||||" }],
  buildings: [],
  registry_unavailable: true,
  locked_sections: { cadastru_details: true },
};

async function checkPageAction(isAuthenticated, { numberPreview, fullAccess = false, shareSlug, pdfAllowed = false, secondary = false } = {}) {
  let checkoutUrl = "";
  let pdfChecks = 0;
  let pdfExports = 0;
  const slots = [];
  const frames = [];
  let cursor = 0;
  let effects = [];
  const useState = (initial) => {
    const index = cursor++;
    if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
    return [slots[index], (next) => {
      slots[index] = typeof next === "function" ? next(slots[index]) : next;
    }];
  };
  const request = { city: "Stăuceni", road_type: "strada", street: "Luceafărul", house_number: "22" };
  const result = fullAccess ? { ...multiPropertyPreview, full_access: true, locked_sections: {},
    resolved_address: address, access_limit: undefined, cadastru_evaluation_token: "signed-search" } : multiPropertyPreview;
  const lookupParams = new URLSearchParams(numberPreview
    ? { source: "number", cadastral_number: parcelNumber, lookup_id: crypto.randomUUID() }
    : { source: "address", preview: "1" });
  const storage = new Map([
    ["catdai:cadastru-address-result-preview:v1", JSON.stringify(multiPropertyPreview)],
    ["catdai:cadastru-address-lookup-request:v1", JSON.stringify(request)],
  ]);
  const page = await loadJsx("src/app/cadastru/rezultat/CadastruResultPage.js", {
    "./loading": { default: noop },
    "next/link": { default: noop },
    "@/components/usePaymentProvider": { default: () => "maib" },
    "@/lib/maib/products.mjs": { maibProduct: (key) => ({ key, amount_mdl: 49 }) },
    "@/lib/payment-urls.mjs": { featureCheckoutUrl },
    "@/lib/ga4-payment-client": { trackPaymentAnalytics: noop },
    "@/lib/cadastru-map": { cadastruMapLocation: () => null },
    "@/lib/cadastru-nearby": { nearbyAddressFromCadastru: () => null },
    "@/lib/cadastru-lookup-tracking": { ...trackingModule.namespace },
    "@/lib/visitor-browser": { getDeviceId: () => null },
    "@/lib/cadastru-share-tracking": { recordCadastruShareOpen: () => {} },
    "@/lib/cadastru-supported-cities": { CADASTRU_SUPPORTED_CITIES: ["Chișinău", "Durlești"] },
    "@/lib/cadastru-apartment-number": apartmentNumber,
    react: { Suspense: noop, useState, useRef: (value) => useState(() => ({ current: value }))[0],
      useEffect: (effect) => effects.push(effect) },
    "next/navigation": { useRouter: () => ({ push: noop }),
      useSearchParams: () => lookupParams },
    "@/context/LanguageContext": translation,
    "@/context/AuthContext": { useAuth: () => ({ isAuthenticated, loading: false,
      session: isAuthenticated ? { access_token: "test-token" } : null, clearAuthError: noop }) },
    "@/lib/cadastru-property-details": { isCadastruNonResidential },
    "@/lib/validation": { CONSTRUCTION_CADASTRAL_RE, matchCity: () => null, validateCadastralNumber },
    "@/lib/cadastru-favorites": { getCadastruFavoritePath, getSavedCadastruAddress: () => null },
    "@/lib/cadastru-valuation-handoff": { resolveValuationDistrict: () => null, buildFullAccessAddressResultParams: noop },
    "@/lib/cadastru-municipal-reports": { municipalReportsAvailableForCadastru: () => false,
      validMunicipalReportsResult: () => false },
    "@/components/CadastralDataCard": { default: CadastralDataCard },
    "@/components/CadastruPurchaseDrawer": { default: CadastruPurchaseDrawer },
  }, {
    window: { location: { href: `https://catdai.md/${lang}/cadastru/rezultat?${lookupParams}`, assign: (url) => { checkoutUrl = url; } } },
    AbortController, requestAnimationFrame: callback => { if (secondary) frames.push(callback); },
    navigator: { userAgent: "" }, localStorage: { removeItem: noop },
    sessionStorage: { getItem: (key) => storage.get(key) ?? null },
    fetch: async (url, options) => {
      if (numberPreview) {
        if (url === "/api/cadastral") {
          assert.equal(JSON.parse(options.body).cadastral_number, parcelNumber);
          return { ok: true, json: async () => numberPreview };
        }
        if (secondary && url === "/api/cadastru/nearby") {
          return { ok: true, json: async () => ({ nearby: { categories: { schools: { places: [{ walking_distance_m: 300, walking_duration_min: 4 }] } } } }) };
        }
        if (secondary && url === "/api/cadastru/public-transport") {
          return { ok: true, json: async () => ({ public_transport: { route_groups: [{ routes: [{ ref: "12" }] }] } }) };
        }
        return { ok: false, json: async () => ({}) };
      }
      if (url === "/api/cadastru/pdf") {
        const { check_only, ...body } = JSON.parse(options.body);
        assert.equal(options.headers.Authorization, shareSlug ? undefined : "Bearer test-token");
        if (check_only) {
          pdfChecks++;
          assert.deepEqual(body, shareSlug ? { share_slug: shareSlug } : { cadastral_number: "", address });
          return { ok: pdfAllowed, status: pdfAllowed ? 200 : 402 };
        }
        pdfExports++;
        assert.equal(body.lang, lang);
        assert.equal(body.search_token, shareSlug ? undefined : "signed-search");
        assert.equal(body.use_paid_credit, undefined);
        return { ok: false, status: 503 };
      }
      assert(isAuthenticated, "anonymous result uses its saved preview");
      assert.equal(url, "/api/cadastru/address");
      return { ok: true, json: async () => result };
    },
  });
  const render = () => {
    cursor = 0;
    effects = [];
    const content = page(shareSlug ? { shareSlug, initialSharedReport: { slug: shareSlug, payload: result } } : undefined).props.children;
    return content.type(content.props);
  };
  render();
  effects.forEach((effect) => effect());
  await new Promise((resolve) => setTimeout(resolve, 0));
  if (fullAccess && !shareSlug) {
    const pending = render();
    assert.equal(findNodes(pending, (node) => node.props?.identity).length, 0, "PDF stays hidden while access is checked");
    effects.forEach((effect) => effect());
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  const tree = render();
  const [card] = findNodes(tree, (node) => node.type === CadastralDataCard);
  assert(card, "result renders its cadastral card");
  const [dock] = findNodes(tree, (node) => node.type === CadastruPurchaseDrawer);
  const [pdfAction] = findNodes(tree, (node) => node.props?.identity);
  assert.equal(Boolean(pdfAction), pdfAllowed, "only paid results show the PDF action");
  assert.equal(pdfChecks, fullAccess ? 1 : 0, "locked previews skip the PDF access check");
  assert.equal(pdfExports, 0, "rendering does not start an export");
  if (!isAuthenticated && !shareSlug) {
    assert.equal(findNodes(tree, (node) => node.props?.className?.includes("col-span-3 row-start-2")).length, 0,
      "a signed-out preview leaves no mobile header action row");
  }

  if (fullAccess) {
    if (!pdfAction) return;
    const pdfCursor = cursor;
    const renderPdf = (ready) => {
      cursor = pdfCursor;
      effects = [];
      const pdf = pdfAction.type({ ...pdfAction.props, ready });
      effects.forEach((effect) => effect());
      return pdf;
    };
    const [button] = findNodes(renderPdf(false), (node) => node.props?.["data-cadastru-save-pdf"] === true);
    assert(button);
    button.props.onClick();
    renderPdf(false);
    assert.equal(pdfExports, 0, "the export waits for the report to finish loading");
    renderPdf(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    assert.equal(pdfExports, 1, "the paid button requests the export on click");
    return;
  }

  const assertCheckout = (nearby = null) => {
    const checkout = new URL(checkoutUrl);
    assert.equal(checkout.pathname, "/payment/checkout");
    assert.equal(checkout.searchParams.get("product_key"), purchase.product_key);
    assert.equal(checkout.searchParams.get("lang"), lang);
    if (numberPreview) {
      const returnTo = new URL(checkout.searchParams.get("return_to"), checkout.origin);
      assert.equal(returnTo.pathname, `/${lang}/cadastru/rezultat`);
      for (const [key, value] of lookupParams) assert.equal(returnTo.searchParams.get(key), value);
      assert.equal(returnTo.searchParams.get("checkout_property"), numberPreview.checkout_property);
      assert.equal(returnTo.searchParams.get("checkout_nearby"), nearby);
    }
  };

  if (numberPreview) {
    const cardContent = CadastralDataCard(card.props);
    const [areaField, valueField] = findNodes(cardContent, (node) => node.props?.role === "button");
    assert(findNodes(cardContent, (node) => node.type === "p" && node.props.children === address).length,
      "the exact address displays as plain text");
    if (numberPreview.access_limit.purchase === null) {
      assert(!areaField && !dock, "bare recovery cannot start checkout");
      assert(findNodes(cardContent, (node) => node.type === "button" && node.props.children === t("cadastru.retrySearch")).length,
        "bare recovery offers a retry");
      return;
    }
    assert(dock, "verified number preview offers checkout on mobile");
    assert.equal(dock.props.price, lang === "ro" ? "49 lei" : "49 MDL");
    assert.equal(dock.props.benefits, numberPreview.checkout_benefits);
    dock.props.onCheckout();
    assertCheckout();
    assert(areaField && valueField, "masked property values are interactive");
    areaField.props.onClick();
    assertCheckout();
    checkoutUrl = "";
    let prevented = false;
    valueField.props.onKeyDown({ key: "Enter", preventDefault: () => { prevented = true; } });
    assert(prevented);
    assertCheckout();
    checkoutUrl = "";
    const [desktopUnlock] = findNodes(cardContent, (node) => node.type === "button");
    assert.equal(card.props.desktopRevealHeading, t("cadastru.purchaseUnlockHeading"));
    desktopUnlock.props.onClick();
    assertCheckout();
    if (secondary) {
      effects.forEach(effect => effect());
      for (let frame = 0; frame < 2; frame++) await Promise.all(frames.splice(0).map(callback => callback()));
      const [loadedDock] = findNodes(render(), node => node.type === CadastruPurchaseDrawer);
      assert.equal(loadedDock.props.nearby, "places_transport");
      loadedDock.props.onCheckout();
      assertCheckout("places_transport");
    }
    return;
  }

  assert(dock);
  dock.props.onCheckout();
  assertCheckout();
}

for (lang of ["ro", "ru"]) {
  await checkPageAction(false);
  await checkPageAction(true);
  await checkPageAction(false, { numberPreview: parcelPreview });
  await checkPageAction(true, { numberPreview: parcelPreview });
  await checkPageAction(false, { numberPreview: { ...parcelPreview, access_limit: { purchase: null } } });
  for (const cadastral of [multiPropertyPreview, singleNumberPreview]) {
    const props = { cadastral, onLockedClick: noop, showRevealButton: true };
    assert.equal(findNodes(CadastralDataCard(props), (node) => node.type === "button").length, 1,
      "single-number and multi-property previews have one action each");
    assert.equal(findNodes(CadastralDataCard({ ...props, cadastral: { ...cadastral, full_access: true, locked_sections: {} } }),
      (node) => node.type === "button").length, 0, "full-access results have no unlock action");
    assert.equal(findNodes(CadastralDataCard({ ...props, showRevealButton: false }),
      (node) => node.type === "button").length, 0, "a card without a reveal action does not show a button");
  }
}
lang = "ro";
await checkPageAction(false, { numberPreview: parcelPreview, secondary: true });
const shareSlug = "a".repeat(48);
await checkPageAction(true, { fullAccess: true });
await checkPageAction(true, { fullAccess: true, pdfAllowed: true });
await checkPageAction(false, { fullAccess: true, shareSlug });
await checkPageAction(false, { fullAccess: true, shareSlug, pdfAllowed: true });
console.log("Cadastru unlock actions and paid PDF button visibility checks passed.");

const approximateLocation = "r-nul Ialoveni, sat. Dănceni, extravilan";
const locationCard = CadastralDataCard({
  cadastral: { cadastral_number: "5516110.0453", location_only: true, approximate_location: approximateLocation },
  showRevealButton: true, onLockedClick: () => assert.fail("location-only results cannot be unlocked"), onRegistryRetry: noop,
});
const locationCardContents = JSON.stringify(locationCard);
assert.ok(locationCardContents.includes(approximateLocation));
assert.ok(locationCardContents.includes(t("cadastru.approximateLocationFound")));
assert.ok(locationCardContents.includes(t("cadastru.locationOnlyDescription")));
assert.ok(!locationCardContents.includes(t("result.cadastralDataTitle")));
assert.equal(findNodes(locationCard, (node) => node.type === "button").length, 1, "only retry is offered");

const officialParcelCard = CadastralDataCard({
  cadastral: {
    cadastral_number: "5516110.0453",
    approximate_location: approximateLocation,
    lands: [{ cadastral_number: "5516110.0453", area_m2: 4500 }],
  },
});
const officialParcelContents = JSON.stringify(officialParcelCard);
assert.ok(officialParcelContents.includes(t("result.cadastralDataTitle")));
assert.ok(!officialParcelContents.includes(t("cadastru.approximateLocation")), "official parcel data hides the approximate location label");
assert.equal(findNodes(officialParcelCard, (node) => node.type === "p" && node.props.children === approximateLocation).length, 1,
  "official parcel data still shows the location text on its own line");
