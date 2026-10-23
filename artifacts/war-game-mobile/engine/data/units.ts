import { labels, tr } from '../i18n';
import type { Inventory, UnitCategory, UnitDef, UnitId } from '../types';

type Spec = Omit<UnitDef, 'id' | 'stealth' | 'air' | 'antiAir' | 'naval' | 'export'> &
  Partial<Pick<UnitDef, 'stealth' | 'air' | 'antiAir' | 'naval' | 'export'>>;

const US = '840';
const CN = '156';
const RU = '643';
const TR = '792';
const UK = '826';
const FR = '250';
const DE = '276';
const IT = '380';
const ES = '724';
const KR = '410';
const JP = '392';
const IN = '356';

const specs: Record<UnitId, Spec> = {
  infantry: {
    name: 'مشاة',
    nameEn: 'Infantry',
    category: 'infantry',
    cost: 0.03,
    ground: 0.15,
    defense: 0.2,
    makers: {},
    source: 'population',
  },
  heavyInfantry: {
    name: 'مشاة بأسلحة ثقيلة',
    nameEn: 'Heavy weapons infantry',
    category: 'heavyInfantry',
    cost: 0.08,
    ground: 0.4,
    defense: 0.45,
    antiAir: 0.0008,
    makers: {},
    source: 'population',
  },
  commando: {
    name: 'كوماندوز',
    nameEn: 'Commandos',
    category: 'special',
    cost: 0.25,
    ground: 1,
    defense: 0.8,
    antiAir: 0.0004,
    makers: {},
    source: 'population',
  },
  mortar: {
    name: 'مدافع هاون',
    nameEn: 'Mortar teams',
    category: 'mortar',
    cost: 0.15,
    ground: 3,
    defense: 2.5,
    makers: {},
    source: 'industry',
  },
  artillery: {
    name: 'مدفعية ميدان',
    nameEn: 'Field artillery',
    category: 'artillery',
    cost: 4,
    ground: 15,
    defense: 12,
    makers: {},
    source: 'industry',
  },
  mbtOld: {
    name: 'دبابات جيل قديم',
    nameEn: 'Legacy tanks (T-72, M60)',
    category: 'armor',
    cost: 2,
    ground: 40,
    defense: 38,
    makers: { [RU]: 200, [CN]: 150, '364': 40, '408': 60, '804': 80, '586': 40, '818': 20 },
  },
  t90: {
    name: 'دبابة T-90',
    nameEn: 'T-90',
    category: 'armor',
    cost: 4.5,
    ground: 62,
    defense: 60,
    makers: { [RU]: 250, '356': 80 },
  },
  type99: {
    name: 'دبابة Type 99',
    nameEn: 'Type 99',
    category: 'armor',
    cost: 5,
    ground: 64,
    defense: 62,
    makers: { [CN]: 200 },
    export: 'never',
  },
  m1a2: {
    name: 'دبابة أبرامز M1A2',
    nameEn: 'M1A2 Abrams',
    category: 'armor',
    cost: 9,
    ground: 72,
    defense: 72,
    makers: { [US]: 120 },
  },
  leopard2: {
    name: 'دبابة ليوبارد 2',
    nameEn: 'Leopard 2',
    category: 'armor',
    cost: 8,
    ground: 72,
    defense: 71,
    makers: { '276': 90 },
  },
  merkava: {
    name: 'دبابة ميركافا 4',
    nameEn: 'Merkava IV',
    category: 'armor',
    cost: 6,
    ground: 68,
    defense: 76,
    makers: { '376': 50 },
    export: 'never',
  },
  k2: {
    name: 'دبابة K2',
    nameEn: 'K2 Black Panther',
    category: 'armor',
    cost: 8.5,
    ground: 74,
    defense: 72,
    makers: { '410': 70 },
  },
  altay: {
    name: 'دبابة ألطاي',
    nameEn: 'Altay',
    category: 'armor',
    cost: 6,
    ground: 70,
    defense: 70,
    makers: {},
  },
  samOld: {
    name: 'دفاع جوي تقليدي',
    nameEn: 'Legacy SAM battery',
    category: 'airDefense',
    cost: 120,
    ground: 0,
    defense: 8,
    antiAir: 160,
    makers: { [RU]: 20, [CN]: 20, '364': 8, '408': 4, '356': 8, [TR]: 6, '376': 8, '410': 6, '250': 6 },
  },
  patriot: {
    name: 'باتريوت',
    nameEn: 'Patriot',
    category: 'airDefense',
    cost: 1000,
    ground: 0,
    defense: 10,
    antiAir: 420,
    makers: { [US]: 12 },
    export: 'allies',
  },
  s400: {
    name: 'إس-400',
    nameEn: 'S-400',
    category: 'airDefense',
    cost: 500,
    ground: 0,
    defense: 10,
    antiAir: 450,
    makers: { [RU]: 10 },
  },
  hq9: {
    name: 'HQ-9',
    nameEn: 'HQ-9',
    category: 'airDefense',
    cost: 400,
    ground: 0,
    defense: 10,
    antiAir: 380,
    makers: { [CN]: 12 },
  },
  tb2: {
    name: 'مسيّرة بيرقدار TB2',
    nameEn: 'Bayraktar TB2',
    category: 'drone',
    cost: 5,
    ground: 35,
    defense: 0,
    makers: { [TR]: 200 },
  },
  akinci: {
    name: 'مسيّرة أكينجي',
    nameEn: 'Akıncı',
    category: 'drone',
    cost: 15,
    ground: 70,
    defense: 0,
    air: 6,
    makers: {},
  },
  mq9: {
    name: 'مسيّرة MQ-9 ريبر',
    nameEn: 'MQ-9 Reaper',
    category: 'drone',
    cost: 32,
    ground: 55,
    defense: 0,
    makers: { [US]: 50 },
    export: 'allies',
  },
  wingLoong: {
    name: 'مسيّرة وينغ لونغ',
    nameEn: 'Wing Loong II',
    category: 'drone',
    cost: 4,
    ground: 40,
    defense: 0,
    makers: { [CN]: 100 },
  },
  shahed: {
    name: 'مسيّرة شاهد',
    nameEn: 'Shahed',
    category: 'drone',
    cost: 1,
    ground: 18,
    defense: 0,
    makers: { '364': 300 },
  },
  droneLocal: {
    name: 'مسيّرة محلية الصنع',
    nameEn: 'Domestic drone',
    category: 'drone',
    cost: 3,
    ground: 30,
    defense: 0,
    makers: { [RU]: 60, '376': 60 },
  },
  jetOld: {
    name: 'مقاتلات جيل قديم',
    nameEn: 'Legacy fighters (F-5, MiG-21)',
    category: 'fighter',
    cost: 10,
    ground: 15,
    defense: 0,
    air: 40,
    makers: {},
    export: 'never',
  },
  mig29: {
    name: 'ميغ-29',
    nameEn: 'MiG-29',
    category: 'fighter',
    cost: 30,
    ground: 35,
    defense: 0,
    air: 90,
    makers: { [RU]: 10 },
  },
  f16: {
    name: 'إف-16',
    nameEn: 'F-16 Viper',
    category: 'fighter',
    cost: 65,
    ground: 60,
    defense: 0,
    air: 120,
    makers: { [US]: 48 },
  },
  j10: {
    name: 'J-10C',
    nameEn: 'J-10C',
    category: 'fighter',
    cost: 40,
    ground: 55,
    defense: 0,
    air: 115,
    makers: { [CN]: 40 },
  },
  fighterLocal: {
    name: 'مقاتلة وطنية',
    nameEn: 'National fighter',
    category: 'fighter',
    cost: 55,
    ground: 55,
    defense: 0,
    air: 110,
    stealth: 0.05,
    makers: { '586': 20, '158': 4 },
  },
  su35: {
    name: 'سوخوي-35',
    nameEn: 'Su-35 / Flanker',
    category: 'fighter',
    cost: 85,
    ground: 70,
    defense: 0,
    air: 150,
    makers: { [RU]: 30, [CN]: 30, '356': 12 },
  },
  f15: {
    name: 'إف-15',
    nameEn: 'F-15 Eagle',
    category: 'fighter',
    cost: 95,
    ground: 90,
    defense: 0,
    air: 160,
    makers: { [US]: 24 },
    export: 'allies',
  },
  rafale: {
    name: 'رافال',
    nameEn: 'Rafale',
    category: 'fighter',
    cost: 115,
    ground: 85,
    defense: 0,
    air: 155,
    stealth: 0.1,
    makers: { '250': 24 },
  },
  typhoon: {
    name: 'يوروفايتر تايفون',
    nameEn: 'Eurofighter Typhoon',
    category: 'fighter',
    cost: 120,
    ground: 75,
    defense: 0,
    air: 160,
    stealth: 0.1,
    makers: { '826': 12, '276': 12, '380': 8, '724': 6 },
  },
  su57: {
    name: 'سوخوي-57',
    nameEn: 'Su-57',
    category: 'fighter',
    cost: 70,
    ground: 95,
    defense: 0,
    air: 200,
    stealth: 0.5,
    makers: { [RU]: 8 },
    export: 'allies',
  },
  j20: {
    name: 'J-20',
    nameEn: 'J-20',
    category: 'fighter',
    cost: 110,
    ground: 85,
    defense: 0,
    air: 210,
    stealth: 0.6,
    makers: { [CN]: 40 },
    export: 'never',
  },
  kaan: {
    name: 'قآن KAAN',
    nameEn: 'TF KAAN',
    category: 'fighter',
    cost: 100,
    ground: 95,
    defense: 0,
    air: 215,
    stealth: 0.6,
    makers: {},
    export: 'allies',
  },
  f35: {
    name: 'إف-35',
    nameEn: 'F-35 Lightning II',
    category: 'fighter',
    cost: 85,
    ground: 120,
    defense: 0,
    air: 230,
    stealth: 0.75,
    makers: { [US]: 140 },
    export: 'allies',
  },
  b52: {
    name: 'قاذفة B-52',
    nameEn: 'B-52 Stratofortress',
    category: 'bomber',
    cost: 100,
    ground: 450,
    defense: 0,
    makers: {},
    export: 'never',
  },
  h6: {
    name: 'قاذفة H-6',
    nameEn: 'Xian H-6',
    category: 'bomber',
    cost: 60,
    ground: 220,
    defense: 0,
    makers: { [CN]: 10 },
    export: 'never',
  },
  tu160: {
    name: 'قاذفة تو-160',
    nameEn: 'Tu-160',
    category: 'bomber',
    cost: 450,
    ground: 480,
    defense: 0,
    stealth: 0.1,
    makers: { [RU]: 2 },
    export: 'never',
  },
  b2: {
    name: 'قاذفة الشبح B-2',
    nameEn: 'B-2 Spirit',
    category: 'bomber',
    cost: 2000,
    ground: 650,
    defense: 0,
    stealth: 0.85,
    makers: {},
    export: 'never',
  },
  // ── البحرية: السفن تقاتل على السيطرة على البحر أولاً، ثم تقصف الساحل. لا تصل إلا لدولة لها بحر. ──
  patrolBoat: {
    name: 'زوارق صاروخية',
    nameEn: 'Missile boats',
    category: 'warship',
    cost: 15,
    ground: 6,
    defense: 12,
    antiAir: 4,
    naval: 18,
    makers: {},
    crew: 30,
    lift: 10,
    source: 'industry',
  },
  milgem: {
    name: 'كورفيت ميلغم (أدا)',
    nameEn: 'MILGEM Ada corvette',
    category: 'warship',
    cost: 260,
    ground: 30,
    defense: 40,
    antiAir: 45,
    naval: 105,
    stealth: 0.15,
    makers: { [TR]: 4 },
    crew: 93,
    lift: 10,
  },
  daegu: {
    name: 'فرقاطة دايغو',
    nameEn: 'Daegu-class frigate',
    category: 'warship',
    cost: 300,
    ground: 35,
    defense: 45,
    antiAir: 80,
    naval: 130,
    stealth: 0.1,
    makers: { [KR]: 3 },
    crew: 140,
    lift: 20,
  },
  type054a: {
    name: 'فرقاطة Type 054A',
    nameEn: 'Type 054A frigate',
    category: 'warship',
    cost: 350,
    ground: 40,
    defense: 50,
    antiAir: 120,
    naval: 145,
    stealth: 0.1,
    makers: { [CN]: 6 },
    crew: 165,
    lift: 20,
  },
  meko: {
    name: 'فرقاطة ميكو A-200',
    nameEn: 'MEKO A-200 frigate',
    category: 'warship',
    cost: 450,
    ground: 45,
    defense: 55,
    antiAir: 130,
    naval: 160,
    stealth: 0.2,
    makers: { [DE]: 3 },
    crew: 120,
    lift: 20,
  },
  gorshkov: {
    name: 'فرقاطة الأدميرال غورشكوف',
    nameEn: 'Admiral Gorshkov frigate',
    category: 'warship',
    cost: 500,
    ground: 75,
    defense: 60,
    antiAir: 150,
    naval: 180,
    stealth: 0.1,
    makers: { [RU]: 2 },
    crew: 210,
    lift: 20,
  },
  fremm: {
    name: 'فرقاطة فريم FREMM',
    nameEn: 'FREMM frigate',
    category: 'warship',
    cost: 800,
    ground: 80,
    defense: 65,
    antiAir: 200,
    naval: 210,
    stealth: 0.2,
    makers: { [FR]: 2, [IT]: 2 },
    crew: 145,
    lift: 30,
  },
  type45: {
    name: 'مدمرة Type 45',
    nameEn: 'Type 45 destroyer',
    category: 'warship',
    cost: 1300,
    ground: 50,
    defense: 70,
    antiAir: 380,
    naval: 230,
    stealth: 0.2,
    makers: { [UK]: 1 },
    crew: 191,
    lift: 60,
    export: 'allies',
  },
  arleighBurke: {
    name: 'مدمرة آرلي بيرك',
    nameEn: 'Arleigh Burke destroyer',
    category: 'warship',
    cost: 2000,
    ground: 140,
    defense: 80,
    antiAir: 420,
    naval: 300,
    stealth: 0.15,
    makers: { [US]: 3 },
    crew: 323,
    lift: 20,
    export: 'allies',
  },
  type055: {
    name: 'مدمرة Type 055',
    nameEn: 'Type 055 destroyer',
    category: 'warship',
    cost: 1000,
    ground: 140,
    defense: 80,
    antiAir: 400,
    naval: 310,
    stealth: 0.25,
    makers: { [CN]: 4 },
    crew: 310,
    lift: 20,
    export: 'never',
  },
  kilo: {
    name: 'غواصة كيلو',
    nameEn: 'Kilo-class submarine',
    category: 'submarine',
    cost: 300,
    ground: 25,
    defense: 10,
    naval: 165,
    stealth: 0.6,
    makers: { [RU]: 2 },
    crew: 52,
    lift: 6,
  },
  type039: {
    name: 'غواصة Type 039',
    nameEn: 'Type 039 submarine',
    category: 'submarine',
    cost: 350,
    ground: 25,
    defense: 10,
    naval: 170,
    stealth: 0.6,
    makers: { [CN]: 3 },
    crew: 58,
    lift: 6,
  },
  type214: {
    name: 'غواصة Type 214',
    nameEn: 'Type 214 submarine',
    category: 'submarine',
    cost: 500,
    ground: 20,
    defense: 10,
    naval: 195,
    stealth: 0.7,
    makers: { [DE]: 2, [KR]: 1 },
    crew: 27,
    lift: 6,
  },
  scorpene: {
    name: 'غواصة سكوربين',
    nameEn: 'Scorpène submarine',
    category: 'submarine',
    cost: 600,
    ground: 30,
    defense: 10,
    naval: 200,
    stealth: 0.7,
    makers: { [FR]: 2 },
    crew: 31,
    lift: 6,
  },
  yasen: {
    name: 'غواصة ياسن النووية',
    nameEn: 'Yasen nuclear submarine',
    category: 'submarine',
    cost: 1600,
    ground: 130,
    defense: 15,
    naval: 340,
    stealth: 0.8,
    makers: { [RU]: 1 },
    crew: 64,
    lift: 8,
    export: 'never',
  },
  virginia: {
    name: 'غواصة فرجينيا النووية',
    nameEn: 'Virginia nuclear submarine',
    category: 'submarine',
    cost: 3200,
    ground: 120,
    defense: 15,
    naval: 380,
    stealth: 0.85,
    makers: { [US]: 2 },
    crew: 135,
    lift: 40,
    export: 'never',
  },
  mistral: {
    name: 'حاملة مروحيات ميسترال',
    nameEn: 'Mistral helicopter carrier',
    category: 'carrier',
    cost: 700,
    ground: 110,
    defense: 50,
    air: 30,
    antiAir: 30,
    naval: 100,
    makers: { [FR]: 1 },
    crew: 177,
    lift: 450,
    vehicles: 13,
    wing: 0,
  },
  juanCarlos: {
    name: 'حاملة خوان كارلوس الأول',
    nameEn: 'Juan Carlos I carrier',
    category: 'carrier',
    cost: 1200,
    ground: 160,
    defense: 60,
    air: 80,
    antiAir: 40,
    naval: 150,
    makers: { [ES]: 1 },
    crew: 247,
    lift: 913,
    vehicles: 46,
    wing: 12,
  },
  wasp: {
    name: 'سفينة إنزال واسب / أمريكا',
    nameEn: 'Wasp / America assault ship',
    category: 'carrier',
    cost: 3400,
    ground: 220,
    defense: 80,
    air: 60,
    antiAir: 50,
    naval: 180,
    makers: { [US]: 1 },
    crew: 1100,
    lift: 1687,
    vehicles: 13,
    wing: 20,
    export: 'never',
  },
  izumo: {
    name: 'حاملة مروحيات إيزومو',
    nameEn: 'Izumo helicopter carrier',
    category: 'carrier',
    cost: 1100,
    ground: 60,
    defense: 60,
    air: 40,
    antiAir: 40,
    naval: 170,
    makers: { [JP]: 1 },
    crew: 470,
    lift: 400,
    wing: 0,
    export: 'never',
  },
  cavour: {
    name: 'حاملة كافور',
    nameEn: 'Cavour carrier',
    category: 'carrier',
    cost: 1500,
    ground: 140,
    defense: 70,
    air: 90,
    antiAir: 60,
    naval: 190,
    makers: { [IT]: 1 },
    crew: 486,
    lift: 325,
    vehicles: 24,
    wing: 10,
    export: 'allies',
  },
  vikramaditya: {
    name: 'حاملة فيكراماديتيا',
    nameEn: 'Vikramaditya carrier',
    category: 'carrier',
    cost: 2350,
    ground: 200,
    defense: 70,
    air: 160,
    antiAir: 60,
    naval: 220,
    makers: { [IN]: 1 },
    crew: 1600,
    wing: 26,
    export: 'never',
  },
  charlesDeGaulle: {
    name: 'حاملة شارل ديغول النووية',
    nameEn: 'Charles de Gaulle carrier',
    category: 'carrier',
    cost: 4000,
    ground: 300,
    defense: 90,
    air: 200,
    antiAir: 70,
    naval: 280,
    makers: {},
    crew: 1950,
    lift: 800,
    wing: 30,
    export: 'never',
  },
  kuznetsov: {
    name: 'حاملة كوزنيتسوف / لياونينغ',
    nameEn: 'Kuznetsov / Liaoning carrier',
    category: 'carrier',
    cost: 3000,
    ground: 260,
    defense: 85,
    air: 180,
    antiAir: 90,
    naval: 260,
    makers: {},
    crew: 1960,
    wing: 26,
    export: 'never',
  },
  queenElizabeth: {
    name: 'حاملة الملكة إليزابيث',
    nameEn: 'Queen Elizabeth carrier',
    category: 'carrier',
    cost: 4000,
    ground: 300,
    defense: 90,
    air: 220,
    antiAir: 60,
    naval: 280,
    stealth: 0.05,
    makers: {},
    crew: 1600,
    lift: 250,
    wing: 36,
    export: 'never',
  },
  fujian: {
    name: 'حاملة فوجيان',
    nameEn: 'Fujian carrier',
    category: 'carrier',
    cost: 7000,
    ground: 420,
    defense: 100,
    air: 300,
    antiAir: 100,
    naval: 350,
    makers: { [CN]: 1 },
    crew: 2000,
    wing: 50,
    export: 'never',
  },
  nimitz: {
    name: 'حاملة الطائرات نيميتز',
    nameEn: 'Nimitz carrier',
    category: 'carrier',
    cost: 8500,
    ground: 520,
    defense: 110,
    air: 340,
    antiAir: 110,
    naval: 400,
    stealth: 0.05,
    makers: {},
    crew: 5000,
    wing: 56,
    export: 'never',
  },
  ford: {
    name: 'حاملة الطائرات جيرالد فورد',
    nameEn: 'Gerald R. Ford carrier',
    category: 'carrier',
    cost: 13000,
    ground: 600,
    defense: 120,
    air: 400,
    antiAir: 120,
    naval: 450,
    stealth: 0.05,
    makers: { [US]: 1 },
    crew: 4539,
    wing: 65,
    export: 'never',
  },
};

export const UNITS = Object.fromEntries(
  Object.entries(specs).map(([id, spec]) => [
    id,
    {
      stealth: 0,
      air: 0,
      antiAir: 0,
      naval: 0,
      export: 'open',
      ...spec,
      id,
    },
  ]),
) as Record<UnitId, UnitDef>;

// Unit names follow the chosen language: Arabic name in the table, English in `nameEn`.
for (const def of Object.values(UNITS)) {
  const arabic = def.name;
  Object.defineProperty(def, 'name', { enumerable: true, get: () => tr(arabic, def.nameEn) });
}

export const UNIT_IDS = Object.keys(UNITS) as UnitId[];

export const CATEGORY_LABELS: Record<UnitCategory, string> = labels({
  infantry: ['مشاة', 'Infantry'],
  heavyInfantry: ['مشاة ثقيلة', 'Heavy infantry'],
  special: ['قوات خاصة', 'Special forces'],
  mortar: ['هاون', 'Mortars'],
  artillery: ['مدفعية', 'Artillery'],
  armor: ['مدرعات', 'Armour'],
  airDefense: ['دفاع جوي', 'Air defence'],
  drone: ['مسيّرات', 'Drones'],
  fighter: ['مقاتلات', 'Fighters'],
  bomber: ['قاذفات استراتيجية', 'Strategic bombers'],
  warship: ['سفن حربية', 'Warships'],
  submarine: ['غواصات', 'Submarines'],
  carrier: ['حاملات طائرات', 'Carriers'],
});

export const CATEGORY_ORDER: UnitCategory[] = [
  'special',
  'infantry',
  'heavyInfantry',
  'mortar',
  'artillery',
  'armor',
  'airDefense',
  'drone',
  'fighter',
  'bomber',
  'warship',
  'submarine',
  'carrier',
];

const AIR_CATEGORIES = new Set<UnitCategory>(['drone', 'fighter', 'bomber']);

export function isAirUnit(id: UnitId): boolean {
  return AIR_CATEGORIES.has(UNITS[id].category);
}

/** Units that can take and hold ground. */
export function isOccupyingUnit(id: UnitId): boolean {
  const category = UNITS[id].category;
  return (
    category === 'infantry' ||
    category === 'heavyInfantry' ||
    category === 'special' ||
    category === 'armor'
  );
}

const NAVAL_CATEGORIES = new Set<UnitCategory>(['warship', 'submarine', 'carrier']);

/** Ships and submarines: bought, built and fought only by nations with a sea coast, against coastal land. */
export function isNavalUnit(id: UnitId): boolean {
  return NAVAL_CATEGORIES.has(UNITS[id].category);
}

/**
 * What a ship does at sea. Coastal craft guard home waters, escorts hunt submarines, destroyers
 * shield the fleet from aircraft, submarines strike unseen, carriers sail far out.
 */
export type NavalRole = 'coastal' | 'escort' | 'destroyer' | 'submarine' | 'carrier';

const COASTAL_SHIPS = new Set<UnitId>(['patrolBoat', 'milgem']);
const DESTROYERS = new Set<UnitId>(['type45', 'arleighBurke', 'type055']);

export function navalRole(id: UnitId): NavalRole | null {
  const category = UNITS[id].category;
  if (category === 'submarine') return 'submarine';
  if (category === 'carrier') return 'carrier';
  if (category !== 'warship') return null;
  if (COASTAL_SHIPS.has(id)) return 'coastal';
  return DESTROYERS.has(id) ? 'destroyer' : 'escort';
}

export const NAVAL_ROLE_LABELS: Record<NavalRole, string> = labels({
  coastal: ['حماية الساحل · قريبة', 'Coastal · close in'],
  escort: ['مرافقة ومكافحة غواصات', 'Escort · sub hunter'],
  destroyer: ['مظلة دفاع جوي للأسطول', 'Fleet air defence'],
  submarine: ['غواصة · مخفية', 'Submarine · hidden'],
  carrier: ['حاملة · أعالي البحار', 'Carrier · far out'],
});

/** Units that can reach a territory with no land border to the attacker on their own. */
export function canDeployOverseas(id: UnitId): boolean {
  return isAirUnit(id) || isNavalUnit(id) || UNITS[id].category === 'special';
}

/**
 * What a seaborne landing puts on the beach: soldiers and mortar teams take a troop berth, tanks
 * and guns a well-deck slot. Commandos parachute or swim in and need neither.
 */
export function landingSlot(id: UnitId): 'troops' | 'vehicles' | null {
  const category = UNITS[id].category;
  if (category === 'infantry' || category === 'heavyInfantry' || category === 'mortar') return 'troops';
  if (category === 'armor' || category === 'artillery') return 'vehicles';
  return null;
}

export type SeaLift = { troops: number; vehicles: number; wing: number };

/** What the ships in a force can carry: soldiers, vehicles and carrier aircraft. */
export function seaLift(force: Inventory): SeaLift {
  const lift: SeaLift = { troops: 0, vehicles: 0, wing: 0 };
  for (const [id, count] of Object.entries(force) as [UnitId, number][]) {
    if (!count || count <= 0 || !isNavalUnit(id)) continue;
    const unit = UNITS[id];
    lift.troops += (unit.lift ?? 0) * count;
    lift.vehicles += (unit.vehicles ?? 0) * count;
    lift.wing += (unit.wing ?? 0) * count;
  }
  return lift;
}

/** Soldiers and vehicles in a force that would have to come ashore from ships. */
export function landingLoad(force: Inventory): { troops: number; vehicles: number } {
  const load = { troops: 0, vehicles: 0 };
  for (const [id, count] of Object.entries(force) as [UnitId, number][]) {
    const slot = count > 0 ? landingSlot(id) : null;
    if (slot) load[slot] += count;
  }
  return load;
}

/** Fighters land-based this far from home fly fewer, shorter sorties than those on a carrier deck. */
export const FAR_FIGHTER_REACH = 0.55;

/** Share of a force's fighters the carriers sailing with it can take aboard (1 with no fighters). */
export function carrierCover(force: Inventory): number {
  let fighters = 0;
  for (const [id, count] of Object.entries(force) as [UnitId, number][]) {
    if (count > 0 && UNITS[id].category === 'fighter') fighters += count;
  }
  return fighters ? Math.min(1, seaLift(force).wing / fighters) : 1;
}

/** How much fire it takes to destroy one unit: armour, airframe or hull size. */
export function durability(id: UnitId): number {
  const unit = UNITS[id];
  if (isNavalUnit(id)) return Math.max(10, Math.sqrt(unit.cost) * 4);
  if (isAirUnit(id)) return Math.max(8, Math.sqrt(unit.cost) * 4);
  if (unit.category === 'armor' || unit.category === 'airDefense') return Math.max(8, Math.sqrt(unit.defense) * 3);
  if (unit.category === 'artillery') return 12;
  if (unit.category === 'mortar') return 4;
  if (unit.category === 'special') return 2;
  return unit.category === 'heavyInfantry' ? 1.5 : 1;
}

/** Share of incoming fire that actually finds the unit: stealth hides aircraft and submarines. */
export function exposureOf(id: UnitId): number {
  const unit = UNITS[id];
  if (unit.category === 'drone') return 1.3 * (1 - unit.stealth);
  if (isNavalUnit(id)) return 1 - unit.stealth * 0.6;
  return 1 - unit.stealth;
}

/** Thresholds of durability ÷ exposure per domain, for the 1–5 survivability rating. */
const SURVIVABILITY_STEPS = {
  air: [10, 25, 50, 100],
  naval: [40, 100, 200, 350],
  land: [2, 5, 15, 24],
};

/**
 * درجة صعوبة الإسقاط/التدمير من 1 إلى 5: كم نيراناً يحتاجها العدو لإسقاط وحدة واحدة.
 * إف-35 والقاذفات الشبحية في القمة؛ المسيّرات الرخيصة سهلة الإسقاط.
 */
export function survivability(id: UnitId): number {
  const score = durability(id) / Math.max(0.05, exposureOf(id));
  const steps = isNavalUnit(id) ? SURVIVABILITY_STEPS.naval : isAirUnit(id) ? SURVIVABILITY_STEPS.air : SURVIVABILITY_STEPS.land;
  return 1 + steps.filter((step) => score >= step).length;
}

export function survivabilityLabel(rating: number): string {
  return [
    tr('سهل التدمير', 'Easy kill'),
    tr('متوسط', 'Moderate'),
    tr('صلب', 'Tough'),
    tr('صعب جداً', 'Very hard'),
    tr('شبه مستحيل', 'Near impossible'),
  ][Math.max(0, Math.min(4, rating - 1))];
}
