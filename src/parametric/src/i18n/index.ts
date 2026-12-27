/**
 * The interface's words in the person's language.
 *
 * English is the source language and each English text is its own key:
 *   $t('Open')                         'Abrir' in Spanish
 *   $t('Opened {0} ({1} objects)', name, n)
 * A text without a translation is shown in English. A translation is a string,
 * with the same {0}, {1}... in any order, or a function of the arguments where
 * a word changes with them.
 *
 * Only the interface is translated. The model, the geometry kernel and the other
 * workers, the files written and what the assistant is told stay in English:
 * those modules do not import this one. $data() shows their English texts (the
 * labels of tables, error messages) in the language of the interface.
 *
 * The language is settled when this module is first evaluated, before any
 * table of labels is built, and stays for the life of the page: changing it
 * reloads the app (see app/language.ts).
 */
import es, { patterns as esPatterns } from './es';

export type LanguageId = 'en' | 'es';
export type Entry = string | ((...args: string[]) => string);

const CATALOGS: Partial<Record<LanguageId, Record<string, Entry>>> = { es };
const PATTERNS: Partial<Record<LanguageId, readonly string[]>> = { es: esPatterns };

/** The languages the interface is offered in, each by its own name. */
export const LANGUAGES: readonly { id: LanguageId; name: string }[] = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
];

const STORAGE_KEY = 'parametric:language';

const known = (id: unknown): id is LanguageId => LANGUAGES.some((l) => l.id === id);

/** The language chosen in Settings, or 'auto' to follow the browser. */
export function languagePref(): LanguageId | 'auto' {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return known(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/** Keeps the choice in this browser; false when it cannot be stored. */
export function saveLanguagePref(id: LanguageId | 'auto'): boolean {
  try {
    if (known(id)) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The language to show for a choice and the browser's languages, most wanted first. */
export function resolveLanguage(pref: unknown, wanted: readonly string[] = []): LanguageId {
  if (known(pref)) return pref;
  for (const tag of wanted) {
    const id = String(tag).toLowerCase().split('-')[0];
    if (known(id)) return id;
  }
  return 'en';
}

const browserLanguages = () => (typeof window === 'undefined' ? [] : globalThis.navigator?.languages ?? []);

const current = resolveLanguage(languagePref(), browserLanguages());

if (typeof document !== 'undefined') document.documentElement.lang = current;

/** The language the interface is showing. */
export function language(): LanguageId {
  return current;
}

const fill = (text: string, args: unknown[]) => (args.length ? text.replace(/\{(\d+)\}/g, (m, i: string) => (Number(i) < args.length ? String(args[Number(i)]) : m)) : text);

/** `text` in the language `lang`, with {0}, {1}... filled in from `args`. */
export function translate(lang: LanguageId, text: string, ...args: unknown[]): string {
  const catalog = CATALOGS[lang];
  const found = catalog && Object.hasOwn(catalog, text) ? catalog[text] : text;
  return typeof found === 'function' ? found(...args.map(String)) : fill(found, args);
}

/** `text` in the interface language, where `context` asks for another word than elsewhere ("context|text" in the catalog). */
export function $tc(context: string, text: string): string {
  const key = `${context}|${text}`;
  return Object.hasOwn(CATALOGS[current] ?? {}, key) ? $t(key) : $t(text);
}

/** `text` in the interface language. */
export function $t(text: string, ...args: unknown[]): string {
  return translate(current, text, ...args);
}

const compiled: Partial<Record<LanguageId, [RegExp, string][]>> = {};

/** The {0}, {1}... templates of a language as [regular expression, template]. */
function patternsOf(lang: LanguageId) {
  return (compiled[lang] ??= (PATTERNS[lang] ?? []).map((t): [RegExp, string] => [
    new RegExp(`^${t.split(/\{\d+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`),
    t,
  ]));
}

const seen = new Map<string, string>();

/** Stored or composed English text in the language `lang`: whole, or by the template it was made from. */
export function translateData(lang: LanguageId, text: string): string {
  if (lang === 'en' || !text) return text;
  const key = `${lang}|${text}`;
  const hit = seen.get(key);
  if (hit !== undefined) return hit;
  let out = translate(lang, text);
  if (out === text) {
    for (const [re, template] of patternsOf(lang)) {
      const m = re.exec(text);
      if (!m) continue;
      out = translate(lang, template, ...m.slice(1).map((x) => translateData(lang, x)));
      break;
    }
  }
  if (seen.size > 5000) seen.clear();
  seen.set(key, out);
  return out;
}

export const $data = (text: string): string => translateData(current, text);
