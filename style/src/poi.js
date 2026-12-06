export const GROUP_COLORS = {
  food: '#e8590c',
  shop: '#1971c2',
  health: '#e03131',
  edu: '#7048e8',
  finance: '#2f9e44',
  transport: '#0c8599',
  metro: '#c92a2a',
  service: '#868e96',
  culture: '#d6336c',
  leisure: '#5c940d',
};

// [group, maki icon, subclass or class keys]
const RULES = [
  ['food', 'restaurant', ['restaurant']],
  ['food', 'fast-food', ['fast_food']],
  ['food', 'cafe', ['cafe']],
  ['food', 'bar', ['bar', 'nightclub']],
  ['food', 'beer', ['pub', 'beer']],
  ['food', 'bakery', ['bakery']],
  ['shop', 'grocery', ['supermarket', 'grocery', 'greengrocer']],
  ['shop', 'convenience', ['convenience']],
  ['shop', 'alcohol-shop', ['alcohol', 'alcohol_shop']],
  ['shop', 'clothing-store', ['clothes', 'clothing_store']],
  ['shop', 'shoe', ['shoes']],
  ['shop', 'jewelry-store', ['jewelry']],
  ['shop', 'mobile-phone', ['mobile_phone']],
  ['shop', 'optician', ['optician']],
  ['shop', 'florist', ['florist']],
  ['shop', 'furniture', ['furniture']],
  ['shop', 'hardware', ['hardware']],
  ['shop', 'shop', ['shop', 'beauty', 'cosmetics', 'copyshop', 'stationery', 'tobacco', 'ticket', 'fabric', 'chemist', 'gift']],
  ['health', 'pharmacy', ['pharmacy']],
  ['health', 'hospital', ['hospital', 'clinic']],
  ['health', 'doctor', ['doctors', 'doctor']],
  ['health', 'dentist', ['dentist']],
  ['edu', 'school', ['school', 'kindergarten']],
  ['edu', 'college', ['college', 'university']],
  ['edu', 'library', ['library']],
  ['finance', 'bank', ['bank', 'atm']],
  ['transport', 'bus', ['bus_stop', 'bus']],
  ['transport', 'rail-light', ['tram_stop']],
  ['metro', 'rail-metro', ['subway']],
  ['transport', 'fuel', ['fuel']],
  ['transport', 'parking', ['parking']],
  ['transport', 'car-repair', ['car_repair', 'car_parts']],
  ['transport', 'car', ['car']],
  ['service', 'post', ['post_office', 'post']],
  ['service', 'hairdresser', ['hairdresser']],
  ['service', 'laundry', ['laundry', 'dry_cleaning']],
  ['service', 'town-hall', ['courthouse', 'town_hall', 'government']],
  ['service', 'lodging', ['hotel', 'lodging', 'dormitory']],
  ['culture', 'theatre', ['theatre']],
  ['culture', 'cinema', ['cinema']],
  ['culture', 'museum', ['museum']],
  ['culture', 'place-of-worship', ['place_of_worship']],
  ['leisure', 'park', ['park']],
  ['leisure', 'playground', ['playground']],
  ['leisure', 'swimming', ['swimming_pool']],
  ['leisure', 'fitness-centre', ['sports_centre', 'fitness_centre']],
];

export const HIDDEN_POI = [
  'gate', 'lift_gate', 'waste_basket', 'bollard', 'bicycle_parking', 'recycling', 'toilets',
  'shelter', 'pitch', 'office', 'post_box', 'bench', 'vending_machine', 'fountain',
];

export const POI_ICONS = Object.fromEntries(
  RULES.map(([group, icon]) => [icon, GROUP_COLORS[group]]),
);


const flat = (key, fallback) => {
  const expr = ['match', ['get', key]];
  for (const [, icon, keys] of RULES) expr.push(keys, `poi-${icon}`);
  expr.push(fallback);
  return expr;
};

export const poiIconExpression = () => flat('subclass', flat('class', 'poi-default'));
