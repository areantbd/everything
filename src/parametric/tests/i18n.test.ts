import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { LANGUAGES, languagePref, resolveLanguage, translate, translateData } from '../src/i18n';
import es, { patterns } from '../src/i18n/es';
import { defaultName, localName, nextName } from '../src/app/names';
import { newDocument } from '../src/model/document';
import { newStudy, nextStudyName } from '../src/model/fea';

const values = (s: string) => [...new Set(s.match(/\{\d+\}/g) ?? [])];

describe('language', () => {
  it('follows the choice, then the browser, then English', () => {
    expect(resolveLanguage('es', ['en-US'])).toBe('es');
    expect(resolveLanguage('en', ['es-ES'])).toBe('en');
    expect(resolveLanguage('auto', ['gl-ES', 'es-ES', 'en'])).toBe('es');
    expect(resolveLanguage('auto', ['fr-FR'])).toBe('en');
    expect(resolveLanguage('xx', [])).toBe('en');
    expect(LANGUAGES.map((l) => l.id)).toEqual(['en', 'es']);
  });

  it('is automatic where nothing can be stored', () => {
    expect(languagePref()).toBe('auto');
  });
});

describe('Spanish', () => {
  it('uses only the values each text has', () => {
    const wrong = Object.entries(es).filter(([k, v]) => typeof v === 'string' && values(v).some((x) => !values(k).includes(x)));
    expect(wrong).toEqual([]);
  });

  it('keeps the spaces around fragments', () => {
    const edges = (s: string) => [/^\s/.test(s), /\s$/.test(s)];
    const wrong = Object.entries(es).filter(([k, v]) => typeof v === 'string' && String(edges(k.replace(/^\w+\|/, ''))) !== String(edges(v)));
    expect(wrong).toEqual([]);
  });

  it('fills in values and agrees with counts', () => {
    expect(translate('es', 'Delete "{0}"? {1}', 'A', 'B')).toBe('¿Eliminar «A»? B');
    expect(translate('es', '{0} constraints, {1} dimensions', 1, 3)).toBe('1 restricción, 3 cotas');
    expect(translate('es', 'Edge ({0})', 'circle')).toBe('Arista (circular)');
    expect(translate('es', 'No such text {0}', 5)).toBe('No such text 5');
    expect(translate('en', 'Save')).toBe('Save');
  });

  it('has a translation for every template of the engine messages', () => {
    expect(patterns.filter((p) => !Object.hasOwn(es, p))).toEqual([]);
  });

  it('translates messages the engine composed', () => {
    expect(translateData('es', 'The profile sketch (Sketch1) failed to build')).toBe('No se ha podido construir el croquis del perfil (Sketch1)');
    expect(translateData('es', 'The flange is too short for the bend radius and thickness')).toBe('La brida no llega al mínimo para el radio de pliegue y el grosor');
    expect(translateData('es', 'The part file is damaged (invalid study: load type).')).toBe('El archivo de la pieza está dañado (estudio no válido: tipo de carga).');
    expect(translateData('es', 'Something new')).toBe('Something new');
    expect(translateData('en', 'Division by zero')).toBe('Division by zero');
  });
});

describe('names of new features', () => {
  it('are numbered as the model numbers them', () => {
    const doc = newDocument('Part1');
    expect(defaultName(doc, 'extrude', true)).toBe('Cut-Extrude1');
    expect(nextName(doc, 'Tab')).toBe('Tab1');
    expect(localName('Circular Pattern12')).toBe('Circular Pattern12');
  });
});

describe('names of fixtures and loads', () => {
  it('run words together and keep accented letters', () => {
    const study = newStudy('st1');
    expect(nextStudyName(study, 'Fixed Hinge')).toBe('FixedHinge1');
    expect(nextStudyName(study, 'Bisagra fija')).toBe('BisagraFija1');
    expect(nextStudyName(study, 'Presión')).toBe('Presión1');
  });
});

describe('what stays in English', () => {
  const source = (path: string) => new TextDecoder().decode(readFileSync(new URL(`../src/${path}`, import.meta.url)));

  it('keeps shortcuts as key names', () => {
    for (const f of ['app/actions.ts', 'app/commands.ts', 'app/assembly/index.ts', 'ui/tabs.ts', 'ui/menu.ts']) {
      expect(source(f)).not.toMatch(/shortcut: \$t|e\.key === \$t|\$t\('(Arrow\w+|Ctrl\+[^']*|Space|Escape)'\)/);
    }
  });

  it('does not load the translations in the workers', () => {
    for (const f of ['kernel/worker.ts', 'kernel/build.ts', 'cam/worker.ts', 'fea/worker.ts', 'app/cam/post-worker.ts', 'model/features.ts', 'model/document.ts']) {
      expect(source(f)).not.toMatch(/i18n|app\/names/);
    }
  });
});
