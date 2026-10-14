const START = Date.UTC(2020, 0, 1);
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const WEEKS_PER_YEAR = 52;
/** One in-game week passes every 15 real minutes. */
export const REAL_MS_PER_TICK = 15 * 60 * 1000;
/** Longest absence the world catches up on when the app reopens (one real day). */
export const MAX_CATCH_UP_TICKS = 96;

const MONTHS = [
  'يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو',
  'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر',
];

export function tickDate(tick: number): Date {
  return new Date(START + tick * WEEK_MS);
}

export function tickYear(tick: number): number {
  return tickDate(tick).getUTCFullYear();
}

export function dateLabel(tick: number): string {
  const date = tickDate(tick);
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}

export function monthLabel(tick: number): string {
  const date = tickDate(tick);
  return `${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
}
