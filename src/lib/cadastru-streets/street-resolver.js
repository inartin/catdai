import streets from "./data/streets.json";
import corrections from "./data/street-corrections.json";
import { resolveSupportedCity } from "./supported-cities.js";

const readData = (name) => name === "streets.json" ? streets : corrections;

function normalizeStreetLabel(value) {
  return String(value || "").normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1").normalize("NFC")
    .toLowerCase().replace(/ё/g, "е").replace(/[^\p{L}\p{N}]+/gu, " ").trim()
    .replace(/^(?:stradela|str la|переулок|strada|str|bul|улица|ул|bulevardul|bulevard|bd|бульвар|бул|проспект|пр|șoseaua|soseaua|sos|шоссе|aleea|al|аллея)\s+/u, "")
    .replace(/\s+/g, " ");
}

export function normalizeStreetName(value) {
  return normalizeStreetLabel(value).replace(/\s+(?:улица|ул|бульвар|бул|проспект|пр|переулок|шоссе)$/u, "");
}

function roadKey(value) {
  const key = String(value || "").toLowerCase().replace(/\.$/, "");
  if (/^(bd|bul|bulevard|bulevardul|бульвар|бул|проспект|пр)$/.test(key)) return "bd";
  if (/^(str|strada|улица|ул)$/.test(key)) return "str";
  if (/^(str-la|stradela|strădela|переулок)$/.test(key)) return "str-la";
  if (/^(sos|șos|şos|șoseaua|şoseaua|soseaua|шоссе)$/.test(key)) return "sos";
  return key;
}

// Optimal string alignment distance: includes an adjacent-letter transposition.
function distance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, () => Array(b.length + 1).fill(0));
  for (let i = 0; i <= a.length; i++) rows[i][0] = i;
  for (let j = 0; j <= b.length; j++) rows[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1,
        rows[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) {
        rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1);
      }
    }
  }
  return rows[a.length][b.length];
}

const shortGivenName = /^\p{L}{1,2}$/u;

function matchesGivenNameAbbreviation(token, word) {
  if (!shortGivenName.test(token) || !/^\p{L}{2,}$/u.test(word)) return false;
  return word.startsWith(token) || (token.length === 2
    && word[0] === token[0] && /^[aeiou]$/.test(word[1]) && word[2] === token[1]);
}

function initialsDistance(input, name, allowUnabbreviated = false) {
  const tokens = input.split(" ");
  const words = name.split(" ");
  // Preserve word order/count and require a full surname rather than its initial.
  if (tokens.length !== words.length || !/^\p{L}{2,}$/u.test(tokens.at(-1))) return Infinity;
  let expanded = false;
  let edits = 0;
  for (const [index, token] of tokens.entries()) {
    const word = words[index];
    if (token === word) {
      if (index < tokens.length - 1 && /^\p{L}$/u.test(token)) expanded = true;
      continue;
    }
    if (index < tokens.length - 1 && matchesGivenNameAbbreviation(token, word)) {
      expanded = true;
      continue;
    }
    // Initials, numeric words and short words are never corrected.
    if (!/^\p{L}{4,}$/u.test(token) || !/^\p{L}{4,}$/u.test(word)
      || Math.abs(token.length - word.length) > 2) return Infinity;
    edits += distance(token, word);
    if (edits > 2) return Infinity;
  }
  return expanded || allowUnabbreviated ? edits : Infinity;
}

function matchesCyrillicShortName(input, alias) {
  const words = alias.split(" ");
  if (words.length !== 3 || !words.every((word) => /^\p{Script=Cyrillic}+$/u.test(word))) return false;
  const [first, last] = words.slice(1);
  const near = (typed, known) => known.length >= 6 && Math.abs(typed.length - known.length) <= 1
    && typed.slice(0, 2) === known.slice(0, 2) && distance(typed, known) <= 1;
  return (near(input[0], first) && near(input[1], last)) || (near(input[0], last) && near(input[1], first));
}

export function createStreetResolver(entries) {
  const scopes = new Map();
  for (const entry of entries) {
    const city = resolveSupportedCity(entry.city);
    if (!city || !entry.street?.trim() || !["str", "bd", "str-la", "sos"].includes(entry.road_type)) {
      throw new Error("Invalid street dictionary entry");
    }
    const scopeKey = `${city}|${entry.road_type}`;
    if (!scopes.has(scopeKey)) scopes.set(scopeKey, new Map());
    const scope = scopes.get(scopeKey);
    const key = normalizeStreetName(entry.street);
    if (!scope.has(key)) scope.set(key, { street: entry.street, names: new Set() });
    for (const name of [entry.street, ...(entry.aliases || [])]) {
      const normalized = normalizeStreetName(name);
      if (normalized) scope.get(key).names.add(normalized);
      // Official addresses can retain a trailing road marker before the house.
      const label = normalizeStreetLabel(name);
      if (label) scope.get(key).names.add(label);
    }
  }

  return ({ city, roadType, street, exactOnly = false, includeAliases = false }) => {
    const locality = resolveSupportedCity(city);
    const scope = scopes.get(`${locality}|${roadKey(roadType)}`);
    const input = normalizeStreetName(street);
    const unchanged = { status: "unresolved", street };
    if (!scope || !input) return unchanged;
    const result = (entry, status) => ({
      status,
      street: entry.street,
      ...(includeAliases ? { aliases: [...entry.names].filter((name) =>
        [...scope.values()].filter((candidate) => candidate.names.has(normalizeStreetName(name))).length === 1
      ) } : {}),
    });
    const exact = [...scope.values()].filter((entry) => entry.names.has(input));
    if (exact.length === 1) return result(exact[0], "exact");
    if (exact.length > 1) return { status: "ambiguous", street, suggestions: exact.map((x) => x.street).sort() };
    if (exactOnly || input.length > 80) return unchanged;
    // Preserve existing road-type recovery for an exact name in another scope.
    if (["str", "bd", "str-la", "sos"].some((type) => {
      const other = scopes.get(`${locality}|${type}`);
      return other && other !== scope && [...other.values()].some((entry) => entry.names.has(input));
    })) return unchanged;
    // "Al." can abbreviate a given name as well as aleea. Keep the latter's
    // normalization for exact matches and try the former only as an abbreviation.
    const abbreviationInput = /^al[.\s]/iu.test(String(street).trim()) ? `al ${input}` : input;
    const initials = [...scope.values()].filter((entry) => [...entry.names]
      .some((name) => initialsDistance(abbreviationInput, name) === 0));
    if (initials.length === 1) return result(initials[0], "abbreviation");
    if (initials.length > 1) return { status: "ambiguous", street, suggestions: initials.map((x) => x.street).sort().slice(0, 3) };
    if (input.length < 6) return unchanged;
    const numbers = input.match(/\d+/g)?.join("|") || "";
    const hasInitials = (value) => value.split(" ").slice(0, -1).some((token) => shortGivenName.test(token));
    const abbreviated = hasInitials(input);
    const ranked = [...scope.values()].map((entry) => ({
      street: entry.street,
      distance: Math.min(...[...entry.names].map((name) => {
        if (name.length < 6 ||
          (name.match(/\d+/g)?.join("|") || "") !== numbers) return Infinity;
        if (abbreviationInput !== input) {
          const edits = initialsDistance(abbreviationInput, name);
          if (edits <= 2) return edits;
        }
        if (abbreviated || hasInitials(name)) return initialsDistance(input, name, true);
        return Math.abs(name.length - input.length) <= 2 ? distance(input, name) : Infinity;
      })),
    })).filter((entry) => entry.distance <= 2).sort((a, b) => a.distance - b.distance || a.street.localeCompare(b.street));
    if (!ranked.length) {
      const words = input.split(" ");
      if (words.length !== 2 || words[0] === words[1] || !words.every((word) => /^\p{Script=Cyrillic}{6,}$/u.test(word))) return unchanged;
      const shortNames = [...scope.values()].filter((entry) => [...entry.names].some((alias) => matchesCyrillicShortName(words, alias)));
      if (shortNames.length === 1) return result(shortNames[0], "abbreviation");
      if (shortNames.length > 1) return { status: "ambiguous", street, suggestions: shortNames.map((entry) => entry.street).sort().slice(0, 3) };
      return unchanged;
    }
    // Two edits or another nearby street require a choice, even with one suggestion.
    if (ranked.length > 1 || ranked[0].distance > 1) {
      return { status: "ambiguous", street, suggestions: ranked.slice(0, 3).map((x) => x.street) };
    }
    return result(scope.get(normalizeStreetName(ranked[0].street)), "typo");
  };
}

const reviewedStreets = readData("street-corrections.json");
const inputRoadCorrections = reviewedStreets.filter(entry => entry.input_road_types?.length);

export const resolveStreet = createStreetResolver([
  ...readData("streets.json").streets,
  ...reviewedStreets,
]);

export function inspectStreetAddress({ city, roadType, street, houseNumber, correctRoadType = false }) {
  const unchanged = { status: "unchanged", street };
  const leadingMarker = String(street || "").trim().match(/^(?:stradela|strădela|str-la|переулок|strada|str|bulevardul|bulevard|bd|bul|улица|ул|бульвар|бул|проспект|пр|[șşs]oseaua|[șşs]os|шоссе)(?=[.,\s])/iu)?.[0];
  if (leadingMarker && roadKey(leadingMarker) !== roadKey(roadType)) {
    return { status: "road_type_conflict", street };
  }
  if (/(?:^|\s)переулок(?=[.,\s]|$)/iu.test(String(street || "")) && roadKey(roadType) !== "str-la") {
    return { status: "road_type_conflict", street };
  }
  // Check complete names first: dates and numbered streets must retain their digits.
  if (resolveStreet({ city, roadType, street, exactOnly: true }).status !== "unresolved") return unchanged;
  let candidate = String(street || "").trim().replace(/[.,;]+$/, "").trim();
  const house = candidate.match(/(?:^|[\s,;])(?:nr\.?\s*)?(\d{1,4}(?:[a-z]|\s*\/\s*(?:\d{1,4}|[a-z])|\s*-\s*\d{1,4})?)$/i);
  const embeddedHouseNumber = house?.[1].replace(/\s+/g, "").toUpperCase();
  if (house) candidate = candidate.slice(0, house.index).trim();
  const markers = { str: "strada|str|улица|ул", bd: "bulevardul|bulevard|bd|bul|бульвар|бул|проспект|пр",
    "str-la": "stradela|strădela|str-la|переулок", sos: "[șşs]oseaua|[șşs]os|шоссе" }[roadKey(roadType)];
  if (!markers) return unchanged;
  candidate = candidate.replace(new RegExp(`^(?:${markers})(?:[.,]\\s*|\\s+)`, "iu"), "")
    .replace(new RegExp(`[,;\\s]+(?:${markers})\\.?$`, "iu"), "")
    .replace(/^[,;\s]+|[,;\s]+$/g, "");
  let resolved = resolveStreet({ city, roadType, street: candidate, exactOnly: true });
  // A marker for another road type must not disappear through name normalization.
  if (/^(?:stradela|strădela|str-la|переулок|strada|str|bulevardul|bulevard|bd|bul|улица|ул|бульвар|бул|проспект|пр|soseaua|șoseaua|sos|шоссе|aleea|al|аллея)(?:[.,]|\s)/iu.test(candidate)) return unchanged;
  // Only reviewed input labels may change road type. Official matches and
  // streets present under the requested type keep their original scopes.
  let correctedRoad;
  if (correctRoadType && resolved.status === "unresolved") {
    const matches = inputRoadCorrections.filter(entry =>
      entry.city === resolveSupportedCity(city) && entry.input_road_types.includes(roadKey(roadType))
      && [entry.street, ...entry.aliases].some(name => normalizeStreetName(name) === normalizeStreetName(candidate)));
    if (matches.length !== 1) return unchanged;
    correctedRoad = matches[0].road_type;
    resolved = resolveStreet({ city, roadType: correctedRoad, street: candidate, exactOnly: true });
  }
  if (resolved.status !== "exact") return unchanged;
  const requestedHouseNumber = String(houseNumber || "").replace(/\s*([/-])\s*/g, "$1").toUpperCase();
  if (house && embeddedHouseNumber !== requestedHouseNumber) {
    return { status: "conflict", street: resolved.street, embeddedHouseNumber,
      corrections: [embeddedHouseNumber, requestedHouseNumber].map((number) => ({ street: resolved.street, house_number: number })) };
  }
  return { status: "cleaned", street: resolved.street, ...(correctedRoad ? { roadType: correctedRoad } : {}) };
}
