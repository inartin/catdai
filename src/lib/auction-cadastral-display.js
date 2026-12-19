import ro from '../locales/ro.json';
import ru from '../locales/ru.json';
import en from '../locales/en.json';
import { cadastruPropertyDetails, isCadastruNonResidential } from './cadastru-property-details.js';
import { cadastruValueLabel } from './cadastru-value-labels.js';
import { cadastruMapBuildingSketch, cadastruMapFeatures, cadastruMapLocation } from './cadastru-map.js';
import { CONSTRUCTION_CADASTRAL_RE, validateCadastralNumber } from './validation.js';

const translations = { ro, ru, en };
const locales = { ro: 'ro-MD', ru: 'ru-MD', en: 'en-GB' };

function constructionOrder({ cadastral_number: number }) {
  return typeof number === 'string' && CONSTRUCTION_CADASTRAL_RE.test(number)
    ? Number(number.slice(-2)) : 100;
}

export function auctionCadastralDetails(payload, language) {
  const lang = Object.hasOwn(translations, language) ? language : 'ro';
  const t = (key, vars = {}) => {
    let text = translations[lang][key] ?? ro[key] ?? key;
    for (const [name, value] of Object.entries(vars)) text = text.replaceAll(`{${name}}`, String(value));
    return text;
  };
  const { displayAddress, apartmentRows, buildingRows, lands, buildings } = cadastruPropertyDetails(payload, { lang, t });
  const nonResidential = isCadastruNonResidential(payload.apartment);
  // Keep the section heading generic, with the actual use in its own protected row.
  if (nonResidential && payload.apartment.room_usage) {
    apartmentRows.find(([field]) => field === 'room_usage')[2] = payload.apartment.room_usage;
  }

  const group = (heading, rows) => ({
    heading: t(heading),
    rows: rows.filter(([, , value]) => value != null && String(value).trim() !== '')
      .map(([field, label, value]) => ({ field, label, value: String(cadastruValueLabel(value, field, lang)) })),
  });
  const fetchedAt = Date.parse(payload.data_freshness?.property?.fetched_at);
  const mapLocation = cadastruMapLocation(payload);
  const number = String(payload.cadastral_number ?? '').trim();
  const residentialUnit = !nonResidential && (payload.apartment_number || payload.parsed_input?.apartment ||
    (typeof payload.apartment === 'string' && payload.apartment) ||
    (validateCadastralNumber(number).valid && !CONSTRUCTION_CADASTRAL_RE.test(number) && number.split('.').length >= 3));
  return {
    number: payload.cadastral_number,
    address: typeof displayAddress === 'string' && displayAddress.trim() ? displayAddress : null,
    checked: Number.isFinite(fetchedAt) ? new Intl.DateTimeFormat(locales[lang], { dateStyle: 'medium', timeZone: 'Europe/Chisinau' }).format(fetchedAt) : null,
    map: mapLocation ? {
      location: { latitude: mapLocation.latitude, longitude: mapLocation.longitude },
      features: cadastruMapFeatures(payload, { includeConstructionLabels: !residentialUnit }),
      sketch: cadastruMapBuildingSketch(payload),
    } : null,
    groups: [
      group(nonResidential ? 'form.cadastralNonResidentialUnit' : 'form.cadastralApartment', apartmentRows),
      group('form.cadastralBuilding', buildingRows),
      ...lands.map(land => group('form.cadastralLand', land.rows)),
      ...buildings.sort((a, b) => constructionOrder(a) - constructionOrder(b))
        .map(building => group('form.cadastralConstruction', building.rows)),
    ].filter(section => section.rows.length > 0),
  };
}

const measuredFields = new Set(['area', 'area_m2', 'footprint_area_m2', 'interior_area_m2', 'exterior_area_m2',
  'estimated_value_lei', 'completion_percent', 'slope', 'perimeter_m', 'distance_to_locality_edge_m',
  'distance_to_paved_road_m', 'distance_to_water_source_m', 'soil_quality_grade_hectares']);

export function previewAuctionCadastralDetails(record) {
  return {
    number: Boolean(record.number),
    address: Boolean(record.address),
    checked: Boolean(record.checked),
    map_available: Boolean(record.map),
    groups: record.groups.map(group => ({
      heading: group.heading,
      rows: group.rows.map(({ field, label, value }) => {
        const unit = measuredFields.has(field)
          ? value.trim().match(/(?:\s+|(?<=\d))(m²|m2|m\^2|ha|MDL|lei|%|m)$/iu)?.[1] : null;
        return { field, label, value: true, ...(unit ? { unit } : {}) };
      }),
    })),
  };
}
