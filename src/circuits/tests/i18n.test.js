import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import es, { patterns } from '../src/i18n/es.js';
import { $data, $menu, $t, language, resolveLanguage, translate, translateData, translateMenu } from '../src/i18n/index.js';
import { BUILTIN_COMPONENTS, CATEGORIES, searchComponents } from '../src/model/library/builtin.js';
import { LAYERS } from '../src/model/layers.js';
import { PIN_TYPE_LABELS } from '../src/model/schema.js';

const SRC = path.resolve(import.meta.dirname, '../src');
const DIRS = ['.', 'app', 'editors', 'model', 'model/library', 'ui', 'ui/panels'];

/** Every text the code asks for with $t('...') or $menu('...'). */
function usedTexts() {
  const out = new Set();
  for (const dir of DIRS) {
    for (const f of fs.readdirSync(path.resolve(SRC, dir)).filter((x) => x.endsWith('.js'))) {
      const code = fs.readFileSync(path.resolve(SRC, dir, f), 'utf8');
      for (const m of code.matchAll(/\$(t|menu)\('((?:[^'\\]|\\.)*)'/g)) {
        const text = m[2].replace(/\\(.)/g, '$1');
        out.add(m[1] === 'menu' ? text.replace('&', '') : text);
      }
    }
  }
  return [...out];
}

const slots = (s) => new Set(s.match(/\{\d+\}/g));

describe('interface languages', () => {
  it('is English where the browser asks for nothing else', () => {
    expect(language()).toBe('en');
    expect($t('Opened {0}.', 'a')).toBe('Opened a.');
    expect($menu('&Place')).toBe('&Place');
    expect($data('Resistor 0603')).toBe('Resistor 0603');
  });

  it('follows the choice, then the browser, then English', () => {
    expect(resolveLanguage('en', ['es-ES'])).toBe('en');
    expect(resolveLanguage('auto', ['es-MX', 'en'])).toBe('es');
    expect(resolveLanguage('auto', ['fr'])).toBe('en');
  });

  it('has every text in Spanish', () => {
    const used = usedTexts();
    expect(used.length).toBeGreaterThan(900);
    const names = [...Object.values(LAYERS).map((l) => l.name), ...Object.values(PIN_TYPE_LABELS), ...CATEGORIES, ...patterns];
    expect([...used, ...names].filter((s) => !Object.hasOwn(es, s))).toEqual([]);
  });

  it('never translates a shortcut key', () => {
    const code = fs.readFileSync(path.resolve(SRC, 'app/actions.js'), 'utf8');
    expect(code.match(/shortcut: \[?[^\]}]*?\$t\([^)]*\)/g)?.filter((m) => !/(label|menuLabel|run|enabled):/.test(m)) ?? []).toEqual([]);
  });

  it('uses only the values each text has', () => {
    const bad = Object.entries(es).filter(([k, v]) => typeof v === 'string' && [...slots(v)].some((x) => !slots(k).has(x)));
    expect(bad).toEqual([]);
  });

  it('handles words that change', () => {
    expect(translate('es', '{0} {1}s', 2, 'Etiqueta de red')).toBe('2 etiquetas de red');
    expect(translate('es', '{0} {1}s', 3, 'Marca sin ERC')).toBe('3 marcas sin ERC');
    expect(translate('es', '{0} {1}s', 2, 'Región')).toBe('2 regiones');
    expect(translate('es', 'Net {0} has {1} unrouted connection{2}', 'GND', 2, 's')).toBe('La red GND tiene 2 conexiones sin rutear');
  });
});

describe('menu labels', () => {
  it('keep their accelerator in every language', () => {
    expect(translateMenu('es', '&Edit')).toBe('&Editar');
    expect(translateMenu('es', '&Place')).toBe('Colocar (&P)');
    expect(translateMenu('es', 'Save &as...')).toBe('Gu&ardar como...');
    expect(translateMenu('es', '&Wire')).toBe('Cable (&W)');
    expect(translateMenu('es', '&2D view')).toBe('Vista &2D');
  });
});

describe('text kept in English in the data', () => {
  it('shows the whole built-in library in Spanish', () => {
    const same = BUILTIN_COMPONENTS.filter((d) => translateData('es', d.description) === d.description);
    expect(same.map((d) => d.description)).toEqual([]);
    expect(translateData('es', 'LED Red 0603')).toBe('LED Rojo 0603');
  });

  it('is searched in the interface language too', () => {
    const text = (d) => [d.name, d.description, d.category].map((s) => translateData('es', s)).join(' ');
    expect(searchComponents('bateria', null, BUILTIN_COMPONENTS, text)[0].id).toBe(searchComponents('battery')[0].id);
    expect(searchComponents('resistencia 0603', null, BUILTIN_COMPONENTS, text).some((d) => d.id === 'res-0603')).toBe(true);
  });

  it('translates what the background worker reports', () => {
    expect(translateData('es', 'Track width 0.1 mm is less than 0.15 mm (GND)')).toBe('Pista: la anchura 0.1 mm es menor que 0.15 mm (GND)');
    expect(translateData('es', 'Pad R1-1 is outside the board')).toBe('Pad R1-1 está fuera de la placa');
  });
});
