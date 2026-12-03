export const APARTMENT_NUMBER_MAX_LENGTH = 10;
const LABEL = /^(?:[A-Z]|\d{1,4}(?:[A-Z]|[/-](?:[A-Z]|\d{1,4}[A-Z]?))?)$/;

export function normalizeApartmentNumber(value) {
  const label = String(value ?? '').trim().replace(/\s*([/-])\s*/g,'$1').toUpperCase();
  return LABEL.test(label) ? label.replace(/^0+(?=\d)/,'') : label;
}

export function isApartmentNumber(value) {
  const label = normalizeApartmentNumber(value);
  return LABEL.test(label) && !/^0/.test(label);
}

export function findApartmentNumberInAddress(address) {
  const value = String(address ?? '');
  const markers = /(?:^|[\s,;])(?:apartamentul|apartament|apart|apt|ap|квартира|кв)(?:\.\s*|\s+|(?=\d))(?:nr\.?\s*)?([0-9a-z]+(?:\s*[/-]\s*[0-9a-z]+)?)(?!\s*[/-])(?=$|[\s,;.)])/giu;
  for (const match of value.matchAll(markers)) {
    const number = normalizeApartmentNumber(match[1]);
    const end = match.index + match[0].length;
    if (isApartmentNumber(number) && (!/^[A-Z]$/.test(number) || /^[\s,;.)]*$/.test(value.slice(end)))) {
      return { number, index:match.index, end };
    }
  }
  return null;
}
