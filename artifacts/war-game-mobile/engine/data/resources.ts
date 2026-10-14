export type ResourceKind = 'oil' | 'gas' | 'gold' | 'minerals';

export type ResourceSite = {
  name: string;
  kind: ResourceKind;
  /** Longitude, latitude of the field or mine (onshore point for offshore basins). */
  lon: number;
  lat: number;
  territoryId: string;
  /** Weekly war-chest income at mining level 0 (gold and minerals only), millions of USD. */
  value?: number;
};

/** Major oil and gas fields, gold mines and mineral deposits at their real locations. */
export const RESOURCE_SITES: ResourceSite[] = [
  { name: 'حقل الغوار', kind: 'oil', lon: 49.2, lat: 25.4, territoryId: '682' },
  { name: 'حقل السفانية', kind: 'oil', lon: 48.55, lat: 27.75, territoryId: '682' },
  { name: 'حقل الشيبة', kind: 'oil', lon: 54.0, lat: 22.5, territoryId: '682' },
  { name: 'حقل برقان', kind: 'oil', lon: 47.95, lat: 28.95, territoryId: '414' },
  { name: 'حقل الرميلة', kind: 'oil', lon: 47.35, lat: 30.3, territoryId: '368' },
  { name: 'غرب القرنة', kind: 'oil', lon: 47.3, lat: 31.0, territoryId: '368' },
  { name: 'حقول كركوك', kind: 'oil', lon: 44.4, lat: 35.47, territoryId: '368' },
  { name: 'حقول الأهواز', kind: 'oil', lon: 48.7, lat: 31.3, territoryId: '364' },
  { name: 'حقل كجساران', kind: 'oil', lon: 50.8, lat: 30.35, territoryId: '364' },
  { name: 'بارس الجنوبي', kind: 'gas', lon: 52.6, lat: 27.5, territoryId: '364' },
  { name: 'حقل الشمال', kind: 'gas', lon: 51.5, lat: 25.9, territoryId: '634' },
  { name: 'حقول أبوظبي', kind: 'oil', lon: 53.8, lat: 23.8, territoryId: '784' },
  { name: 'حقل فهود', kind: 'oil', lon: 56.5, lat: 22.35, territoryId: '512' },
  { name: 'حقول مأرب', kind: 'oil', lon: 45.3, lat: 15.45, territoryId: '887' },
  { name: 'حقول دير الزور', kind: 'oil', lon: 40.6, lat: 34.9, territoryId: '760' },
  { name: 'خليج السويس', kind: 'oil', lon: 32.9, lat: 28.4, territoryId: '818' },
  { name: 'حوض سرت', kind: 'oil', lon: 19.5, lat: 28.8, territoryId: '434' },
  { name: 'حقل الشرارة', kind: 'oil', lon: 12.0, lat: 26.6, territoryId: '434' },
  { name: 'حاسي مسعود', kind: 'oil', lon: 6.07, lat: 31.68, territoryId: '012' },
  { name: 'حاسي الرمل', kind: 'gas', lon: 3.27, lat: 32.93, territoryId: '012' },
  { name: 'دلتا النيجر', kind: 'oil', lon: 6.5, lat: 5.2, territoryId: '566' },
  { name: 'كابيندا', kind: 'oil', lon: 12.3, lat: -5.4, territoryId: '024' },
  { name: 'حقل هجليج', kind: 'oil', lon: 29.4, lat: 10.0, territoryId: '729' },
  { name: 'حقول الوحدة', kind: 'oil', lon: 29.8, lat: 9.3, territoryId: '728' },
  { name: 'حوض بيرميان', kind: 'oil', lon: -102.5, lat: 31.9, territoryId: '840' },
  { name: 'خليج برودهو', kind: 'oil', lon: -148.4, lat: 70.2, territoryId: '840' },
  { name: 'حقول باكن', kind: 'oil', lon: -103.2, lat: 47.9, territoryId: '840' },
  { name: 'إيغل فورد', kind: 'oil', lon: -98.5, lat: 28.6, territoryId: '840' },
  { name: 'رمال أثاباسكا النفطية', kind: 'oil', lon: -111.5, lat: 57.0, territoryId: '124' },
  { name: 'كانتاريل', kind: 'oil', lon: -91.8, lat: 18.4, territoryId: '484' },
  { name: 'حزام أورينوكو', kind: 'oil', lon: -64.5, lat: 8.6, territoryId: '862' },
  { name: 'حقول ماراكايبو', kind: 'oil', lon: -72.0, lat: 10.6, territoryId: '862' },
  { name: 'نفط ما قبل الملح', kind: 'oil', lon: -42.2, lat: -22.6, territoryId: '076' },
  { name: 'حوض اللانوس', kind: 'oil', lon: -72.4, lat: 4.7, territoryId: '170' },
  { name: 'حقول الأورينتي', kind: 'oil', lon: -76.6, lat: -0.6, territoryId: '218' },
  { name: 'حقل ساموتلور', kind: 'oil', lon: 76.7, lat: 61.1, territoryId: '643' },
  { name: 'غاز يامال', kind: 'gas', lon: 70.0, lat: 69.5, territoryId: '643' },
  { name: 'حقول الفولغا والأورال', kind: 'oil', lon: 52.5, lat: 54.7, territoryId: '643' },
  { name: 'حقل تنغيز', kind: 'oil', lon: 53.4, lat: 46.15, territoryId: '398' },
  { name: 'حقل كاشاغان', kind: 'oil', lon: 51.9, lat: 47.1, territoryId: '398' },
  { name: 'حقول باكو', kind: 'oil', lon: 49.9, lat: 40.4, territoryId: '031' },
  { name: 'بحر الشمال', kind: 'oil', lon: 5.75, lat: 58.95, territoryId: '578' },
  { name: 'بحر الشمال', kind: 'oil', lon: -2.1, lat: 57.15, territoryId: '826' },
  { name: 'حقل داتشينغ', kind: 'oil', lon: 125.0, lat: 46.6, territoryId: '156' },
  { name: 'حوض تاريم', kind: 'oil', lon: 84.0, lat: 41.0, territoryId: '156' },
  { name: 'حقول رياو', kind: 'oil', lon: 101.4, lat: 0.6, territoryId: '360' },
  { name: 'حقول ساراواك', kind: 'oil', lon: 114.0, lat: 4.3, territoryId: '458' },
  { name: 'حقول آسام', kind: 'oil', lon: 95.2, lat: 27.3, territoryId: '356' },
  { name: 'غاز غالكينيش', kind: 'gas', lon: 61.9, lat: 37.6, territoryId: '795' },

  { name: 'ذهب ويتواترسراند', kind: 'gold', lon: 27.9, lat: -26.2, territoryId: '710', value: 9 },
  { name: 'منجم أوبواسي', kind: 'gold', lon: -1.67, lat: 6.2, territoryId: '288', value: 6 },
  { name: 'ذهب سيادولا', kind: 'gold', lon: -11.7, lat: 13.9, territoryId: '466', value: 5 },
  { name: 'ذهب إيساكان', kind: 'gold', lon: -0.07, lat: 14.38, territoryId: '854', value: 5 },
  { name: 'ذهب أرياب', kind: 'gold', lon: 35.9, lat: 18.8, territoryId: '729', value: 5 },
  { name: 'منجم السكري', kind: 'gold', lon: 34.78, lat: 24.95, territoryId: '818', value: 5 },
  { name: 'مهد الذهب', kind: 'gold', lon: 40.86, lat: 23.5, territoryId: '682', value: 4 },
  { name: 'ذهب نيفادا', kind: 'gold', lon: -116.1, lat: 40.85, territoryId: '840', value: 8 },
  { name: 'ذهب كالغورلي', kind: 'gold', lon: 121.47, lat: -30.75, territoryId: '036', value: 8 },
  { name: 'ذهب كوليما', kind: 'gold', lon: 150.8, lat: 62.0, territoryId: '643', value: 7 },
  { name: 'منجم مورونتاو', kind: 'gold', lon: 64.57, lat: 41.5, territoryId: '860', value: 7 },
  { name: 'ذهب ياناكوتشا', kind: 'gold', lon: -78.5, lat: -6.98, territoryId: '604', value: 6 },
  { name: 'منجم غراسبرغ', kind: 'gold', lon: 137.1, lat: -4.06, territoryId: '360', value: 9 },
  { name: 'ذهب غيتا', kind: 'gold', lon: 32.2, lat: -2.87, territoryId: '834', value: 5 },
  { name: 'ذهب شاندونغ', kind: 'gold', lon: 120.4, lat: 37.36, territoryId: '156', value: 7 },
  { name: 'ذهب بورغيرا', kind: 'gold', lon: 143.1, lat: -5.47, territoryId: '598', value: 5 },
  { name: 'ذهب تيمينز', kind: 'gold', lon: -81.3, lat: 48.5, territoryId: '124', value: 6 },
  { name: 'ذهب بارا', kind: 'gold', lon: -55.5, lat: -6.5, territoryId: '076', value: 5 },

  { name: 'نحاس إسكونديدا', kind: 'minerals', lon: -69.07, lat: -24.27, territoryId: '152', value: 12 },
  { name: 'ليثيوم أتاكاما', kind: 'minerals', lon: -68.2, lat: -23.5, territoryId: '152', value: 10 },
  { name: 'نحاس أنتامينا', kind: 'minerals', lon: -77.05, lat: -9.54, territoryId: '604', value: 8 },
  { name: 'نحاس وكوبالت كاتانغا', kind: 'minerals', lon: 26.5, lat: -10.7, territoryId: '180', value: 12 },
  { name: 'كولتان كيفو', kind: 'minerals', lon: 28.8, lat: -1.7, territoryId: '180', value: 6 },
  { name: 'حزام النحاس', kind: 'minerals', lon: 28.2, lat: -12.8, territoryId: '894', value: 8 },
  { name: 'حديد بيلبارا', kind: 'minerals', lon: 118.5, lat: -22.5, territoryId: '036', value: 14 },
  { name: 'ليثيوم غرينبوشز', kind: 'minerals', lon: 116.06, lat: -33.85, territoryId: '036', value: 8 },
  { name: 'حديد كاراجاس', kind: 'minerals', lon: -50.2, lat: -6.0, territoryId: '076', value: 10 },
  { name: 'عناصر نادرة بايان أوبو', kind: 'minerals', lon: 109.97, lat: 41.78, territoryId: '156', value: 12 },
  { name: 'بوكسيت بوكي', kind: 'minerals', lon: -14.3, lat: 10.9, territoryId: '324', value: 6 },
  { name: 'نيكل نوريلسك', kind: 'minerals', lon: 88.2, lat: 69.35, territoryId: '643', value: 10 },
  { name: 'ألماس ميرني', kind: 'minerals', lon: 113.96, lat: 62.53, territoryId: '643', value: 7 },
  { name: 'نيكل سولاويسي', kind: 'minerals', lon: 121.4, lat: -2.5, territoryId: '360', value: 8 },
  { name: 'يورانيوم كازاخستان', kind: 'minerals', lon: 67.0, lat: 44.0, territoryId: '398', value: 8 },
  { name: 'يورانيوم أرليت', kind: 'minerals', lon: 7.39, lat: 18.74, territoryId: '562', value: 5 },
  { name: 'بوتاس ساسكاتشوان', kind: 'minerals', lon: -106.6, lat: 52.1, territoryId: '124', value: 7 },
  { name: 'فوسفات خريبكة', kind: 'minerals', lon: -6.9, lat: 32.88, territoryId: '504', value: 8 },
  { name: 'فوسفات وعد الشمال', kind: 'minerals', lon: 39.5, lat: 31.4, territoryId: '682', value: 5 },
  { name: 'بوتاس البحر الميت', kind: 'minerals', lon: 35.6, lat: 31.1, territoryId: '400', value: 4 },
  { name: 'حديد كريفي ريه', kind: 'minerals', lon: 33.4, lat: 47.9, territoryId: '804', value: 6 },
  { name: 'نحاس أويو تولغوي', kind: 'minerals', lon: 106.86, lat: 43.0, territoryId: '496', value: 8 },
  { name: 'ليثيوم أويوني', kind: 'minerals', lon: -67.5, lat: -20.2, territoryId: '068', value: 7 },
  { name: 'ليثيوم الشمال الأرجنتيني', kind: 'minerals', lon: -66.9, lat: -25.4, territoryId: '032', value: 6 },
  { name: 'حديد كيرونا', kind: 'minerals', lon: 20.22, lat: 67.85, territoryId: '752', value: 6 },
  { name: 'حديد وفحم جهارخاند', kind: 'minerals', lon: 85.5, lat: 22.8, territoryId: '356', value: 7 },
  { name: 'بلاتين بوشفيلد', kind: 'minerals', lon: 27.5, lat: -25.0, territoryId: '710', value: 9 },
  { name: 'ألماس جوانينغ', kind: 'minerals', lon: 24.7, lat: -24.6, territoryId: '072', value: 8 },
  { name: 'حديد الزويرات', kind: 'minerals', lon: -12.47, lat: 22.73, territoryId: '478', value: 5 },
  { name: 'بورون الأناضول', kind: 'minerals', lon: 29.0, lat: 39.3, territoryId: '792', value: 5 },
];

export const RESOURCE_LABELS: Record<ResourceKind, string> = {
  oil: 'نفط',
  gas: 'غاز',
  gold: 'ذهب',
  minerals: 'معادن',
};

export function sitesIn(territoryId: string): ResourceSite[] {
  return RESOURCE_SITES.filter((site) => site.territoryId === territoryId);
}

/** Base weekly income of a territory's gold and mineral deposits. */
export function miningBase(territoryId: string): number {
  return sitesIn(territoryId).reduce((sum, site) => sum + (site.value ?? 0), 0);
}
