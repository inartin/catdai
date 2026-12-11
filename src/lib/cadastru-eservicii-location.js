// Keep the address precision check in sync with the cadastral worker.
import { findApartmentNumberInAddress } from "./cadastru-apartment-number.js";

const NUMBERED_STREET = /(?:^|[,;]\s*)(?:str(?:ada)?|str[- ]la|str[ăa]dela|bd|bul|bulevard(?:ul)?|[sșş]os(?:eaua)?|al(?:eea)?|calea|pia[țţt]a|intrarea|ул(?:ица)?|бульвар|бул|проспект|пр|переулок|шоссе)\.?\s+(?<street>[^,;]+?)(?:\s*,\s*|\s+)(?<label>nr\.?\s*)?(?<house>\d{1,4}(?:[a-z]|\s*\/\s*(?:\d{1,4}[a-z]?|[a-z])|\s*-\s*\d{1,4})?)(?=\s*(?:[,;]|$))/iu;

export function hasExactEserviciiAddress(address, cadastralNumber) {
  if (typeof address !== "string") return false;
  const unit = findApartmentNumberInAddress(address);
  if (/\.\d{2}\.\d{3,4}$/.test(cadastralNumber) && !unit) return false;

  const streetAddress = (unit ? address.slice(0, unit.index) : address).trim();
  const match = streetAddress.match(NUMBERED_STREET);
  if (!match) return false;
  const { street, label, house } = match.groups;
  if (label) return true;
  // A date in a street name, such as 31 August 1989, does not supply a house number.
  const looksLikeDate = /^\d{1,2}\s+\p{L}+$/u.test(street.trim()) && /^(?:18|19|20)\d{2}$/.test(house);
  return !looksLikeDate && /\p{L}/u.test(street);
}

function withoutPortalAddress(property, address) {
  if (property?.address !== address) return property;
  const { address: ignored, ...details } = property;
  return details;
}

export function hasEserviciiAddressSource(payload) {
  return payload?.source === "eservicii_gov_md" || payload?.address_source === "eservicii_gov_md";
}

// Earlier worker responses placed the portal's locality text in address fields.
export function normalizeEserviciiLocation(payload) {
  if (!hasEserviciiAddressSource(payload) || payload.approximate_location) return payload;
  const address = payload.matched_address;
  if (!address || hasExactEserviciiAddress(address, payload.cadastral_number)) return payload;

  const normalized = { ...payload, approximate_location: address };
  delete normalized.matched_address;
  for (const key of ["apartment", "building"]) {
    if (normalized[key]?.address === address) normalized[key] = withoutPortalAddress(normalized[key], address);
  }
  for (const key of ["lands", "buildings"]) {
    if (Array.isArray(normalized[key])) {
      normalized[key] = normalized[key].map((property) => withoutPortalAddress(property, address));
    }
  }
  if (!normalized.lands?.length && !normalized.buildings?.length
    && !Object.values(normalized.apartment || {}).some(Boolean)
    && !Object.values(normalized.building || {}).some(Boolean)) {
    normalized.location_only = true;
    normalized.partial = true;
  }
  return normalized;
}
