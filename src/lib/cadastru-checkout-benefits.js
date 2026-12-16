import { cadastruPropertyDetails, isCadastruNonResidential } from './cadastru-property-details.js';
import { CONSTRUCTION_CADASTRAL_RE } from './validation.js';

const LEGAL_FIELDS = new Set(['ownership_type', 'transactions_count', 'real_rights', 'notes', 'restrictions']);
const UTILITY_FIELDS = new Set(['water', 'sewage', 'gas', 'electricity', 'heating']);
const VALUE_FIELDS = new Set(['estimated_value_lei', 'last_estimated_at']);

export function cadastruCheckoutBenefits(property, mapAvailable) {
  const { apartmentRows, buildingRows, lands, buildings } = cadastruPropertyDetails(property, { lang: 'ro', t: key => key });
  const hasValue = (value) => Number.isFinite(value) || typeof value === 'string' && /[^\s|—–-]/u.test(value);
  const availableFields = (rows, data) => rows.map(([field]) => field)
    .filter(field => hasValue(data?.[field] ?? data?.utilities?.[field]));
  const apartmentFields = availableFields(apartmentRows, property.apartment);
  const buildingFields = availableFields(buildingRows, property.building);
  const landFields = lands.flatMap(({ rows }, index) => availableFields(rows, property.lands[index]));
  const constructionFields = buildings.flatMap(({ rows }, index) => availableFields(rows, property.buildings[index]));
  const allFields = [...apartmentFields, ...buildingFields, ...landFields, ...constructionFields];
  const hasField = (fields) => allFields.some(field => fields.has(field));
  const hasDetails = (fields) => fields.some(field => field !== 'cadastral_number' && field !== 'address'
    && !LEGAL_FIELDS.has(field) && !UTILITY_FIELDS.has(field) && !VALUE_FIELDS.has(field));
  const constructionNumbers = buildings.map(building => building.cadastral_number);
  if (buildingFields.length) constructionNumbers.push(property.cadastral_number);
  const constructionCount = new Set(constructionNumbers.map(number => String(number || '').trim())
    .filter(number => CONSTRUCTION_CADASTRAL_RE.test(number)).map(number => number.replace(/\./g, ''))).size;
  const hasApartment = hasDetails(apartmentFields);
  const hasLand = hasDetails(landFields);
  const unit = isCadastruNonResidential(property.apartment) ? 'unit' : 'apartment';
  const building = unit === 'apartment' && hasApartment ? 'apartmentBuilding' : 'building';
  const rights = allFields.includes('real_rights');
  const restrictions = allFields.includes('restrictions');
  const registry = rights && restrictions ? 'rightsRestrictions'
    : rights ? 'rights' : restrictions ? 'restrictions' : hasField(LEGAL_FIELDS) && 'legal';

  return {
    constructionCount,
    rows: [
      [hasApartment && hasLand ? 'property' : hasApartment ? unit : hasLand && 'land', allFields.includes('estimated_value_lei') && 'value'],
      [constructionCount ? 'constructions' : hasDetails([...buildingFields, ...constructionFields]) && building, hasField(UTILITY_FIELDS) && 'utilities'],
      [registry],
      [mapAvailable ? 'mapPdf' : 'pdf'],
    ].map(row => row.filter(Boolean)).filter(row => row.length),
  };
}

export function withCadastruCheckoutNearby(benefits, nearby) {
  if (!benefits || !['places', 'transport', 'places_transport'].includes(nearby)) return benefits;
  const rows = [...benefits.rows];
  rows.splice(-1, 0, [nearby]);
  return { ...benefits, rows };
}
