/**
 * Two-language text (Arabic / English) for the whole game.
 *
 * - `tr(ar, en)` picks the string for the current language; use it for anything shown right away.
 * - `bi(() => …)` builds text that is stored in the save (event log, reasons, alliance names):
 *   it renders the builder once per language and keeps both, so switching language later
 *   still translates old entries. Builders must be pure (no RNG, no world mutation).
 * - `say(text)` shows a stored string in the current language; plain strings pass through.
 */
export type Lang = 'en' | 'ar';

/** Joins the Arabic and English renderings of a stored string. */
const SEP = '␟';

/**
 * The chosen language also lives on the global object: when a module is reloaded (hot reload
 * while playing), a fresh `current` would otherwise snap back to English under an Arabic UI.
 */
const store = globalThis as { __warGameLang?: Lang };
let current: Lang = store.__warGameLang ?? 'en';

export function getLang(): Lang {
  return current;
}

export function setLang(lang: Lang): void {
  current = lang;
  store.__warGameLang = lang;
}

export function isArabic(): boolean {
  return current === 'ar';
}

export function tr(ar: string, en: string): string {
  return current === 'ar' ? ar : en;
}

/** Packs a fixed Arabic/English pair into one storable string (see `say`). */
export function pair(ar: string, en: string): string {
  return ar === en ? ar : `${ar}${SEP}${en}`;
}

/** Renders `build` in both languages and packs the results into one storable string. */
export function bi(build: () => string): string {
  const previous = current;
  try {
    current = 'ar';
    const ar = build();
    current = 'en';
    const en = build();
    return ar === en ? ar : `${ar}${SEP}${en}`;
  } finally {
    current = previous;
  }
}

/** The current-language half of a string made by `bi`; anything else is returned unchanged. */
export function say(text: string | null | undefined): string {
  if (!text) return '';
  const cut = text.indexOf(SEP);
  if (cut < 0) return text;
  return current === 'ar' ? text.slice(0, cut) : text.slice(cut + SEP.length);
}

/**
 * A label table whose values follow the current language: `labels({ a: ['عربي', 'English'] })`
 * reads like a plain `Record<K, string>`.
 */
export function labels<K extends string>(table: Record<K, readonly [string, string]>): Record<K, string> {
  const out = {} as Record<K, string>;
  for (const key of Object.keys(table) as K[]) {
    Object.defineProperty(out, key, { enumerable: true, get: () => tr(table[key][0], table[key][1]) });
  }
  return out;
}

/** Number formatting that matches the language (Western digits in both, as the game always used). */
export function plural(n: number, one: string, many: string): string {
  return Math.abs(n) === 1 ? one : many;
}
