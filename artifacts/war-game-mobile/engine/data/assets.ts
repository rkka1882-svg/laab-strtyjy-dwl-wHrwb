import { tr } from '../i18n';
/**
 * 2020 crude output (million barrels/day) and proven reserves (billion barrels), rounded from EIA/OPEC.
 * Reserves are finite: extraction draws them down every week.
 */
export const OIL: Record<string, [number, number]> = {
  '840': [11.3, 60],
  '682': [9.2, 267],
  '643': [10.5, 107],
  '124': [4.2, 168],
  '368': [4.1, 145],
  '156': [3.9, 26],
  '784': [3.0, 98],
  '076': [3.0, 13],
  '364': [2.7, 158],
  '414': [2.4, 101],
  '578': [1.7, 8],
  '398': [1.6, 30],
  '484': [1.7, 6],
  '566': [1.5, 37],
  '634': [1.3, 25],
  '012': [0.9, 12],
  '024': [1.2, 8],
  '434': [0.4, 48],
  '512': [0.95, 5],
  '862': [0.5, 303],
  '031': [0.7, 7],
  '170': [0.75, 2],
  '818': [0.6, 3],
  '826': [1.0, 2.5],
  '360': [0.7, 2.4],
  '458': [0.6, 2.7],
  '356': [0.7, 4.5],
  '218': [0.5, 8],
  '032': [0.5, 2.5],
  '048': [0.2, 0.1],
  '760': [0.03, 2.5],
  '887': [0.06, 3],
  '729': [0.07, 1.5],
  '728': [0.17, 3.5],
  '795': [0.2, 0.6],
};

/** Strategic waterways and the weekly fee income their owner collects at level 0, in millions of USD. */
export const CHOKEPOINTS: Record<string, { name: string; nameEn?: string; base: number }> = {
  '818': { name: 'قناة السويس', nameEn: 'Suez Canal', base: 115 },
  '591': { name: 'قناة بنما', nameEn: 'Panama Canal', base: 60 },
  '702': { name: 'مضيق ملقا', nameEn: 'Strait of Malacca', base: 40 },
  '458': { name: 'مضيق ملقا', nameEn: 'Strait of Malacca', base: 15 },
  '360': { name: 'مضيق ملقا', nameEn: 'Strait of Malacca', base: 10 },
  '792': { name: 'مضيق البوسفور', nameEn: 'Bosporus', base: 15 },
  '887': { name: 'باب المندب', nameEn: 'Bab el-Mandeb', base: 8 },
  '262': { name: 'باب المندب', nameEn: 'Bab el-Mandeb', base: 6 },
  '512': { name: 'مضيق هرمز', nameEn: 'Strait of Hormuz', base: 10 },
  '364': { name: 'مضيق هرمز', nameEn: 'Strait of Hormuz', base: 10 },
  '208': { name: 'المضائق الدنماركية', nameEn: 'Danish Straits', base: 8 },
  '504': { name: 'مضيق جبل طارق', nameEn: 'Strait of Gibraltar', base: 8 },
  '724': { name: 'مضيق جبل طارق', nameEn: 'Strait of Gibraltar', base: 8 },
};

/** Aviation hub strength: how much landing and transit traffic an airport upgrade attracts. */
export const HUBS: Record<string, number> = {
  '784': 3,
  '634': 2.6,
  '702': 2.4,
  '344': 2.2,
  '792': 2,
  '840': 2,
  '826': 2,
  '156': 1.6,
  '276': 1.6,
  '250': 1.6,
  '528': 1.5,
  '682': 1.5,
  '392': 1.4,
  '410': 1.4,
  '356': 1.3,
  '048': 1.3,
  '818': 1.2,
  '400': 1.1,
  '376': 1.1,
};

/** Countries without a sea coast cannot build ports. */
export const LANDLOCKED = new Set([
  '004', '020', '051', '040', '031', '112', '064', '068', '072', '854', '108', '140', '148', '203',
  '231', '348', '398', 'X130', '417', '418', '426', '438', '454', '466', '498', '496', '524', '562',
  '807', '600', '646', '674', '688', '703', '728', '748', '756', '762', '800', '860', '336', '894',
  '716', '795',
]);

/** Whether the land has a sea coast: ships can be based there and can reach it. */
export function hasCoast(territoryId: string): boolean {
  return !LANDLOCKED.has(territoryId);
}

// Waterway names follow the chosen language.
for (const point of Object.values(CHOKEPOINTS)) {
  const arabic = point.name;
  Object.defineProperty(point, 'name', { enumerable: true, get: () => tr(arabic, point.nameEn ?? arabic) });
}
