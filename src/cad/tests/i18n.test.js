import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import es from '../src/i18n/es.js';
import { $t, language, resolveLanguage, translate } from '../src/i18n/index.js';
import { matchOption, opts } from '../src/editor/input.js';

const SRC = new URL('../src/', import.meta.url);
const files = readdirSync(SRC, { recursive: true }).map((f) => String(f).replaceAll('\\', '/')).filter((f) => f.endsWith('.js') && !f.startsWith('i18n/'));

/** Every text the code asks for with $t('...'). */
function usedTexts() {
  const out = new Set();
  for (const f of files) {
    for (const m of readFileSync(new URL(f, SRC), 'utf8').matchAll(/\$t\('((?:[^'\\]|\\.)*)'/g)) out.add(m[1].replace(/\\(.)/g, '$1'));
  }
  return [...out];
}

const slots = (s) => new Set(s.match(/\{\d+\}/g));

describe('interface languages', () => {
  it('is English where the browser asks for nothing else', () => {
    expect(language()).toBe('en');
    expect($t('Opened {0} ({1} objects)', 'a.dwg', 3)).toBe('Opened a.dwg (3 objects)');
  });

  it('follows the choice, then the browser, then English', () => {
    expect(resolveLanguage('en', ['es-ES'])).toBe('en');
    expect(resolveLanguage('auto', ['es-MX', 'en'])).toBe('es');
    expect(resolveLanguage('auto', ['fr', 'es'])).toBe('es');
    expect(resolveLanguage('auto', ['fr'])).toBe('en');
  });

  it('has every text in Spanish', () => {
    const used = usedTexts();
    expect(used.length).toBeGreaterThan(800);
    expect(used.filter((s) => !Object.hasOwn(es, s))).toEqual([]);
  });

  it('uses only the values each text has', () => {
    const bad = Object.entries(es).filter(([k, v]) => typeof v === 'string' && [...slots(v)].some((x) => !slots(k).has(x)));
    expect(bad).toEqual([]);
  });

  it('fills in values once, and handles words that change', () => {
    expect(translate('es', 'Undo {0}', '{0}')).toBe('Deshacer {0}');
    expect(translate('es', '{0} object{1} erased', 2, 's')).toBe('2 objetos borrados');
    expect(translate('es', '{0} object{1} erased', 1, '')).toBe('1 objeto borrado');
    expect(translate('es', 'Could not {0} the file.{1}', 'open', '')).toBe('No se ha podido abrir el archivo.');
    expect(translate('es', 'Not in the catalog')).toBe('Not in the catalog');
  });
});

describe('prompt options in another language', () => {
  const options = opts('Close', 'Undo').map((o) => ({ ...o, label: translate('es', o.label) }));

  it('keep their keys and values, and take either name', () => {
    expect(options.map((o) => o.label)).toEqual(['Cerrar', 'Deshacer']);
    expect(['u', 'd', 'deshacer', 'undo'].map((s) => matchOption(s, options))).toEqual(['undo', 'undo', 'undo', 'undo']);
    expect(matchOption('c', options)).toBe('close');
  });

  it('do not need the accents', () => {
    const yesNo = opts('Yes', 'No').map((o) => ({ ...o, label: translate('es', o.label) }));
    expect(['s', 'si', 'Sí', 'y', 'n'].map((s) => matchOption(s, yesNo))).toEqual(['yes', 'yes', 'yes', 'yes', 'no']);
  });
});
