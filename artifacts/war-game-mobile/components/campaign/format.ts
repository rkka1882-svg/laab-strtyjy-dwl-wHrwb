import { tr } from '@/engine/i18n';
import { nationName } from '@/engine/world';
import type { Proposal, UnitId, World } from '@/engine/types';
import { CATEGORY_LABELS, NAVAL_ROLE_LABELS, UNITS, navalRole } from '@/engine/data/units';

/** Formats an amount held in millions of USD. */
export function money(millions: number): string {
  const sign = millions < 0 ? '−' : '';
  const value = Math.abs(millions);
  if (value < 0.001) return tr('0 $', '$0');
  if (value >= 1_000_000) {
    const n = (value / 1_000_000).toFixed(2);
    return tr(`${sign}${n} تريليون $`, `${sign}$${n}T`);
  }
  if (value >= 1_000) {
    const n = (value / 1_000).toFixed(value >= 100_000 ? 0 : 1);
    return tr(`${sign}${n} مليار $`, `${sign}$${n}B`);
  }
  if (value >= 1) return tr(`${sign}${Math.round(value)} مليون $`, `${sign}$${Math.round(value)}M`);
  return tr(`${sign}${Math.round(value * 1000)} ألف $`, `${sign}$${Math.round(value * 1000)}K`);
}

/** Survivability rating (1–5) as stars, e.g. ★★★★★ for the F-35. */
export function stars(rating: number): string {
  const n = Math.max(1, Math.min(5, Math.round(rating)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

export function count(value: number): string {
  if (value >= 1_000_000) return tr(`${(value / 1_000_000).toFixed(2)} مليون`, `${(value / 1_000_000).toFixed(2)}M`);
  if (value >= 10_000) return tr(`${Math.round(value / 1_000)} ألف`, `${Math.round(value / 1_000)}K`);
  return Math.round(value).toLocaleString('en-US');
}

export function percent(share: number, digits = 1): string {
  return tr(`${(share * 100).toFixed(digits)}٪`, `${(share * 100).toFixed(digits)}%`);
}

export function power(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return Math.round(value).toString();
}

export function relationLabel(value: number): string {
  if (value >= 60) return tr('حليف وثيق', 'Close ally');
  if (value >= 25) return tr('ودية', 'Friendly');
  if (value > -25) return tr('محايدة', 'Neutral');
  if (value > -60) return tr('متوترة', 'Tense');
  return tr('عدائية', 'Hostile');
}

/** Distinct, slightly muted colour per nation, so empires read clearly on the map. */
export function nationColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) >>> 0;
  const hue = (hash * 137.508) % 360;
  return hslToHex(hue, 0.38, 0.5);
}

function hslToHex(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  const channel = (n: number) => {
    const k = (n + h / 30) % 12;
    const value = l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(value * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${channel(0)}${channel(8)}${channel(4)}`;
}

/** One line for an offer waiting on the player: peace from anyone, a truce or alliance from another commander. */
export function proposalTitle(world: World, proposal: Proposal): string {
  const from = nationName(world, proposal.fromId);
  if (proposal.kind === 'alliance') return tr(`${from} تعرض عليك تحالفاً`, `${from} offers you an alliance`);
  if (proposal.kind === 'truce') return tr(`${from} تعرض هدنة`, `${from} offers a truce`);
  return tr(`${from} تعرض السلام`, `${from} offers peace`);
}

/** A unit's kind for lists: ships show their role at sea (coastal, escort…), others their category. */
export function unitKind(unitId: UnitId): string {
  const role = navalRole(unitId);
  return role ? NAVAL_ROLE_LABELS[role] : CATEGORY_LABELS[UNITS[unitId].category];
}

/** What a ship carries, from real figures: aircraft on deck, soldiers and tanks to land, and crew. */
export function shipCapacity(unitId: UnitId): string {
  const unit = UNITS[unitId];
  const parts = [
    unit.wing ? tr(`${unit.wing} طائرة مقاتلة`, `${unit.wing} combat aircraft`) : '',
    unit.lift ? tr(`${count(unit.lift)} جندي للإنزال`, `${count(unit.lift)} troops to land`) : '',
    unit.vehicles ? tr(`${unit.vehicles} دبابة/مدفع`, `${unit.vehicles} tanks/guns`) : '',
    unit.crew ? tr(`طاقم ${count(unit.crew)}`, `crew ${count(unit.crew)}`) : '',
  ].filter(Boolean);
  return parts.join(' · ');
}
