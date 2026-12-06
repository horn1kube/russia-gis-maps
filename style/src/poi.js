export const GROUP_COLORS = {
  food: '#e8590c',
  shop: '#1971c2',
  health: '#e03131',
  edu: '#7048e8',
  finance: '#2f9e44',
  transport: '#0c8599',
  metro: '#c92a2a',
  service: '#6c757d',
  culture: '#d6336c',
  leisure: '#5c940d',
};

/** Minimum zoom at which each tier of POI appears (more important POI first, like 2GIS). */
export const TIER_MINZOOM = { 1: 14.5, 2: 16, 3: 17, 4: 18 };

// [group, maki icon, tier, subclass or class keys]
const RULES = [
  ['metro', 'rail-metro', 1, ['subway']],
  ['health', 'hospital', 1, ['hospital', 'clinic']],
  ['edu', 'college', 1, ['college', 'university']],
  ['culture', 'theatre', 1, ['theatre']],
  ['culture', 'museum', 1, ['museum']],
  ['culture', 'cinema', 1, ['cinema']],
  ['shop', 'grocery', 1, ['supermarket']],
  ['transport', 'fuel', 1, ['fuel']],
  ['health', 'pharmacy', 2, ['pharmacy']],
  ['finance', 'bank', 2, ['bank']],
  ['food', 'restaurant', 2, ['restaurant']],
  ['food', 'cafe', 2, ['cafe']],
  ['food', 'fast-food', 2, ['fast_food']],
  ['edu', 'school', 2, ['school']],
  ['service', 'lodging', 2, ['hotel', 'lodging']],
  ['service', 'post', 2, ['post_office']],
  ['culture', 'place-of-worship', 2, ['place_of_worship']],
  ['leisure', 'park', 2, ['park']],
  ['shop', 'grocery', 3, ['grocery', 'greengrocer']],
  ['shop', 'convenience', 3, ['convenience']],
  ['food', 'bakery', 3, ['bakery']],
  ['food', 'bar', 3, ['bar', 'nightclub']],
  ['food', 'beer', 3, ['pub', 'beer']],
  ['health', 'doctor', 3, ['doctors', 'doctor']],
  ['health', 'dentist', 3, ['dentist']],
  ['edu', 'school', 3, ['kindergarten']],
  ['edu', 'library', 3, ['library']],
  ['shop', 'clothing-store', 3, ['clothes', 'clothing_store']],
  ['shop', 'mobile-phone', 3, ['mobile_phone']],
  ['shop', 'optician', 3, ['optician']],
  ['transport', 'bus', 3, ['bus_stop', 'bus']],
  ['transport', 'rail-light', 3, ['tram_stop']],
  ['leisure', 'fitness-centre', 3, ['sports_centre', 'fitness_centre']],
  ['shop', 'alcohol-shop', 4, ['alcohol', 'alcohol_shop']],
  ['shop', 'shoe', 4, ['shoes']],
  ['shop', 'jewelry-store', 4, ['jewelry']],
  ['shop', 'florist', 4, ['florist']],
  ['shop', 'furniture', 4, ['furniture']],
  ['shop', 'hardware', 4, ['hardware']],
  ['shop', 'shop', 4, ['shop', 'beauty', 'cosmetics', 'copyshop', 'stationery', 'tobacco', 'ticket', 'fabric', 'chemist', 'gift']],
  ['finance', 'bank', 4, ['atm']],
  ['transport', 'parking', 4, ['parking']],
  ['transport', 'car-repair', 4, ['car_repair', 'car_parts']],
  ['transport', 'car', 4, ['car']],
  ['service', 'hairdresser', 4, ['hairdresser']],
  ['service', 'laundry', 4, ['laundry', 'dry_cleaning']],
  ['service', 'town-hall', 4, ['courthouse', 'town_hall', 'government']],
  ['leisure', 'playground', 4, ['playground']],
  ['leisure', 'swimming', 4, ['swimming_pool']],
];

export const HIDDEN_POI = [
  'gate', 'lift_gate', 'waste_basket', 'bollard', 'bicycle_parking', 'recycling', 'toilets',
  'shelter', 'pitch', 'office', 'post_box', 'bench', 'vending_machine', 'fountain', 'subway_entrance',
];

export const POI_ICONS = Object.fromEntries(RULES.map(([group, icon]) => [icon, GROUP_COLORS[group]]));

const flat = (key, valueOf, fallback) => {
  const expr = ['match', ['get', key]];
  const seen = new Set();
  for (const rule of RULES) {
    const keys = rule[3].filter((k) => !seen.has(k));
    keys.forEach((k) => seen.add(k));
    if (keys.length) expr.push(keys, valueOf(rule));
  }
  expr.push(fallback);
  return expr;
};

export const poiIconExpression = () =>
  flat('subclass', ([, icon]) => `poi-${icon}`, flat('class', ([, icon]) => `poi-${icon}`, 'poi-default'));

export const poiTierExpression = () =>
  flat('subclass', ([, , tier]) => tier, flat('class', ([, , tier]) => tier, 4));
