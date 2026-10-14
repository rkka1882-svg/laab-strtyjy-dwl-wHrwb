/** Formats an amount held in millions of USD. */
export function money(millions: number): string {
  const sign = millions < 0 ? '−' : '';
  const value = Math.abs(millions);
  if (value < 0.001) return '0 $';
  if (value >= 1_000_000) return `${sign}${(value / 1_000_000).toFixed(2)} تريليون $`;
  if (value >= 1_000) return `${sign}${(value / 1_000).toFixed(value >= 100_000 ? 0 : 1)} مليار $`;
  if (value >= 1) return `${sign}${Math.round(value)} مليون $`;
  return `${sign}${Math.round(value * 1000)} ألف $`;
}

export function count(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)} مليون`;
  if (value >= 10_000) return `${Math.round(value / 1_000)} ألف`;
  return Math.round(value).toLocaleString('en-US');
}

export function percent(share: number, digits = 1): string {
  return `${(share * 100).toFixed(digits)}٪`;
}

export function power(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `${Math.round(value / 1_000)}K`;
  return Math.round(value).toString();
}

export function relationLabel(value: number): string {
  if (value >= 60) return 'حليف وثيق';
  if (value >= 25) return 'ودية';
  if (value > -25) return 'محايدة';
  if (value > -60) return 'متوترة';
  return 'عدائية';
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
