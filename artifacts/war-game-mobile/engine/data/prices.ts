import { DEPENDENCIES, NATION_TABLE } from './nations';

/**
 * Points needed to lead a nation, strongest first within each tier.
 * Anything not listed is free.
 */
const TIERS: [number, string[]][] = [
  [150, ['840']],
  [100, ['156']],
  [50, ['643', '356', '826', '250', '276', '392']],
  [25, ['410', '792', '682', '376', '380', '076', '124', '036', '364', '586', '818', '360', '724', '158']],
  [
    10,
    [
      '616', '784', '528', '484', '012', '804', '704', '764', '756', '752', '368', '300', '408', '566',
      '032', '634', '398', '458', '702', '578', '056', '170', '608', '050', '504', '710', '031', '760',
      '414', '512',
    ],
  ],
];

export const COUNTRY_PRICES: Record<string, number> = Object.fromEntries(
  TIERS.flatMap(([price, ids]) => ids.map((id) => [id, price])),
);

/** Priced nations from strongest to weakest. */
export const PRICE_ORDER: string[] = TIERS.flatMap(([, ids]) => ids);

/**
 * Whether a nation is big enough to be fun to lead: every priced power, plus free nations
 * with a real economy (≥ $40B) and army (≥ 20k troops). Micro-states like Brunei are out.
 */
export function isPlayable(id: string): boolean {
  if (COUNTRY_PRICES[id]) return true;
  const row = NATION_TABLE[id];
  if (!row || DEPENDENCIES[id]) return false;
  const [gdpB, , , , personnelK] = row;
  return gdpB >= 40 && (personnelK ?? 0) >= 20;
}

/** Free playable nations, handed out to players who enter at random without points. */
export const FREE_POOL: string[] = Object.keys(NATION_TABLE)
  .filter((id) => !COUNTRY_PRICES[id] && isPlayable(id))
  .sort();

export function countryPrice(id: string): number {
  return COUNTRY_PRICES[id] ?? 0;
}

/**
 * Random entry: with a budget, the strongest unreserved nation the budget covers;
 * otherwise (or if all are taken) a random free nation nobody holds.
 */
export function assignCountry(
  budget: number,
  isAvailable: (id: string) => boolean,
  random: () => number,
): { id: string; price: number } | null {
  if (budget > 0) {
    const id = PRICE_ORDER.find((candidate) => countryPrice(candidate) <= budget && isAvailable(candidate));
    if (id) return { id, price: countryPrice(id) };
  }
  const free = FREE_POOL.filter(isAvailable);
  if (!free.length) return null;
  return { id: free[Math.floor(random() * free.length)], price: 0 };
}
