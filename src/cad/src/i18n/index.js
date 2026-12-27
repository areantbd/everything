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
 * Only the interface is translated. What is written into a drawing or compared
 * in code (layer 0, ByLayer, Continuous, Standard, command names, hatch pattern
 * names) stays as it is, so files are the same in every language.
 *
 * The language is settled when this module is first evaluated, before any
 * table of labels is built, and stays for the life of the page: changing it
 * reloads the app (see App.setLanguage).
 */
import es from './es.js';

const CATALOGS = { es };

/** The languages the interface is offered in, each by its own name. */
export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
];

const STORAGE_KEY = 'cad.language';

const known = (id) => LANGUAGES.some((l) => l.id === id);

/** The language chosen in Settings, or 'auto' to follow the browser. */
export function languagePref() {
  try {
    const v = localStorage.getItem(STORAGE_KEY);
    return known(v) ? v : 'auto';
  } catch {
    return 'auto';
  }
}

/** Keeps the choice in this browser; false when it cannot be stored. */
export function saveLanguagePref(id) {
  try {
    if (known(id)) localStorage.setItem(STORAGE_KEY, id);
    else localStorage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

/** The language to show for a choice and the browser's languages, most wanted first. */
export function resolveLanguage(pref, wanted = []) {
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
export function language() {
  return current;
}

const fill = (text, args) => (args.length ? text.replace(/\{(\d+)\}/g, (m, i) => (i < args.length ? String(args[i]) : m)) : text);

/** `text` in the language `lang`, with {0}, {1}... filled in from `args`. */
export function translate(lang, text, ...args) {
  const catalog = CATALOGS[lang];
  const found = catalog && Object.hasOwn(catalog, text) ? catalog[text] : text;
  return typeof found === 'function' ? found(...args) : fill(found, args);
}

/** `text` in the interface language, where `context` asks for another word than elsewhere ("context|text" in the catalog). */
export function $tc(context, text) {
  const key = `${context}|${text}`;
  return Object.hasOwn(CATALOGS[current] ?? {}, key) ? $t(key) : $t(text);
}

/** `text` in the interface language. */
export function $t(text, ...args) {
  return translate(current, text, ...args);
}
