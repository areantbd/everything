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
 * in code (tool names, layer ids, component definitions, net names) stays as it
 * is, so files are the same in every language. $data() shows such stored
 * English text, and the messages of the background worker, in the language.
 *
 * The language is settled when this module is first evaluated, before any
 * table of labels is built, and stays for the life of the page: changing it
 * reloads the app (see App.setLanguage).
 */
import es, { patterns as esPatterns } from './es.js';

const CATALOGS = { es };
const PATTERNS = { es: esPatterns };

/** The languages the interface is offered in, each by its own name. */
export const LANGUAGES = [
  { id: 'en', name: 'English' },
  { id: 'es', name: 'Español' },
];

const STORAGE_KEY = 'circuits.language';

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

/**
 * A menu label with its accelerator ('&Place'). The letter is the same in every
 * language, so chords such as P then W are too: it is marked in the translation
 * where that has it, and otherwise added after it: 'Colocar (&P)'.
 */
export function translateMenu(lang, label) {
  const i = label.indexOf('&');
  if (lang === 'en' || i < 0) return label;
  const letter = label[i + 1];
  const text = translate(lang, label.replace('&', ''));
  const lower = text.toLowerCase(), l = letter.toLowerCase();
  let at = lower.search(new RegExp(`(?<![\\p{L}\\p{N}])${l.replace(/[^a-z0-9]/g, '\\$&')}`, 'u'));
  if (at < 0) at = lower.indexOf(l);
  if (at >= 0) return `${text.slice(0, at)}&${text.slice(at)}`;
  const dots = text.endsWith('...') ? '...' : '';
  return `${text.slice(0, text.length - dots.length)} (&${letter.toUpperCase()})${dots}`;
}

export const $menu = (label) => translateMenu(current, label);

const compiled = {};

/** The {0}, {1}... templates of a language as [regular expression, template]. */
function patternsOf(lang) {
  return (compiled[lang] ??= (PATTERNS[lang] ?? []).map((t) => [
    new RegExp(`^${t.split(/\{\d+\}/).map((x) => x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('(.+?)')}$`),
    t,
  ]));
}

const seen = new Map();

/** Stored or composed English text in the language `lang`: whole, or by the template it was made from. */
export function translateData(lang, text) {
  if (lang === 'en' || typeof text !== 'string' || !text) return text;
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

export const $data = (text) => translateData(current, text);
