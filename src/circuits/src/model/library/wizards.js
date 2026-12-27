// Metadata-driven wizards. The UI renders a form from `fields` and calls
// `generate(values)`. Length fields hold nanometres (the UI parses and
// formats them in the user's units); other fields hold plain values.

import { $t } from '../../i18n/index.js';
import { mm, toMm } from '../../core/units.js';
import * as F from './footprints.js';
import { icSymbol } from './symbols.js';
import { PIN_TYPES } from '../schema.js';

const len = (key, label, defMm, min = 0.01, max = 100) => ({ key, label, type: 'length', default: mm(defMm), min: mm(min), max: mm(max) });
const int = (key, label, def, min, max, step = 1) => ({ key, label, type: 'int', default: def, min, max, step });
const select = (key, label, options, def) => ({ key, label, type: 'select', options, default: def ?? options[0].value ?? options[0] });
const opts = (values) => values.map((v) => ({ value: v, label: String(v) }));

/** Values with defaults filled in and lengths converted to mm for the generators. */
function resolve(fields, values = {}) {
  const out = {};
  for (const f of fields) {
    let v = values[f.key] ?? f.default;
    if (f.type === 'int') v = Math.round(Number(v));
    if (f.type === 'length') v = toMm(Number(v));
    if (f.type === 'bool') v = !!v;
    out[f.key] = v;
  }
  return out;
}

function wizard(def) {
  return { ...def, generate: (values) => def.build(resolve(def.fields, values)) };
}

export const FOOTPRINT_WIZARDS = [
  wizard({
    id: 'chip', name: 'Chip (resistor, capacitor, inductor, LED)',
    fields: [select('size', $t('Size'), opts(F.CHIP_SIZES), '0603'), select('kind', $t('Kind'), [
      { value: 'R', label: $t('Resistor') }, { value: 'C', label: $t('Capacitor') }, { value: 'L', label: $t('Inductor') }, { value: 'D', label: $t('Diode or LED') },
    ], 'R')],
    build: (v) => F.chip(v.size, v.kind),
  }),
  wizard({
    id: 'molded', name: 'Molded diode (SOD, SMA/SMB/SMC)',
    fields: [select('pkg', $t('Package'), opts(F.MOLDED_PACKAGES), 'SOD-123')],
    build: (v) => F.moldedBody(v.pkg),
  }),
  wizard({
    id: 'sot23', name: 'SOT-23',
    fields: [select('pins', $t('Pins'), opts([3, 5, 6]), 3)],
    build: (v) => F.sot23(Number(v.pins)),
  }),
  wizard({
    id: 'soic', name: 'SOIC / SOP / TSSOP',
    fields: [
      int('pins', $t('Pins'), 8, 4, 64, 2), len('pitch', $t('Pitch'), 1.27, 0.3, 2.54), len('span', $t('Pad centre span'), 5.4, 2, 15),
      len('padL', $t('Pad length'), 1.55, 0.2, 4), len('padW', $t('Pad width'), 0.6, 0.1, 2), len('bodyW', $t('Body width'), 3.9, 1, 12),
      len('height', $t('Body height'), 1.75, 0.3, 5), len('epad', $t('Exposed pad (0 = none)'), 0, 0, 10),
    ],
    build: (v) => {
      const p = v.pins - (v.pins % 2);
      return F.sop({ pins: p, pitch: v.pitch, C: v.span, padL: v.padL, padW: v.padW, bodyW: v.bodyW, height: v.height, epad: v.epad, family: v.pitch >= 1.2 ? 'SOIC' : 'SOP' });
    },
  }),
  wizard({
    id: 'qfn', name: 'QFN / DFN quad no-lead',
    fields: [
      int('pins', $t('Pins'), 32, 8, 128, 4), len('size', $t('Body size'), 5, 1, 15), len('pitch', $t('Pitch'), 0.5, 0.3, 1.27),
      len('epad', $t('Exposed pad (0 = none)'), 3.1, 0, 12), len('padL', $t('Pad length'), 0.8, 0.3, 2), len('height', $t('Body height'), 0.9, 0.3, 2),
    ],
    build: (v) => F.qfn({ pins: v.pins - (v.pins % 4), size: v.size, pitch: v.pitch, epad: v.epad, padL: v.padL, height: v.height }),
  }),
  wizard({
    id: 'qfp', name: 'QFP / LQFP / TQFP',
    fields: [
      int('pins', $t('Pins'), 48, 16, 256, 4), len('size', $t('Body size'), 7, 3, 30), len('pitch', $t('Pitch'), 0.5, 0.3, 1.0),
      len('padL', $t('Pad length'), 1.5, 0.5, 3), len('height', $t('Body height'), 1.6, 0.5, 4),
    ],
    build: (v) => F.qfp({ pins: v.pins - (v.pins % 4), size: v.size, pitch: v.pitch, padL: v.padL, height: v.height }),
  }),
  wizard({
    id: 'dip', name: 'DIP (dual in-line)',
    fields: [
      int('pins', $t('Pins'), 8, 4, 64, 2), len('rowSpacing', $t('Row spacing'), 7.62, 5, 30), len('pitch', $t('Pitch'), 2.54, 1.27, 5.08),
      len('drill', $t('Drill'), 0.8, 0.3, 3), len('pad', $t('Pad diameter'), 1.6, 0.6, 4),
    ],
    build: (v) => F.dip({ pins: v.pins - (v.pins % 2), rowSpacing: v.rowSpacing, pitch: v.pitch, drill: v.drill, pad: v.pad }),
  }),
  wizard({
    id: 'header', name: 'Pin header',
    fields: [
      select('rows', $t('Rows'), opts([1, 2]), 1), int('cols', $t('Pins per row'), 4, 1, 50), len('pitch', $t('Pitch'), 2.54, 1.0, 5.08),
      len('drill', $t('Drill'), 1.0, 0.3, 3), len('pad', $t('Pad diameter'), 1.7, 0.6, 4),
    ],
    build: (v) => F.header({ rows: Number(v.rows), cols: v.cols, pitch: v.pitch, drill: v.drill, pad: v.pad }),
  }),
  wizard({
    id: 'radial', name: 'Radial capacitor',
    fields: [
      len('d', $t('Diameter'), 5, 3, 30), len('pitch', $t('Lead spacing'), 2.0, 1.5, 12.5), len('height', $t('Height'), 11, 3, 60),
      len('drill', $t('Drill'), 0.8, 0.4, 2.5), len('pad', $t('Pad diameter'), 1.6, 0.8, 4),
    ],
    build: (v) => F.radialCap(v),
  }),
  wizard({
    id: 'axial', name: 'Axial (resistor, diode)',
    fields: [
      len('pitch', $t('Lead spacing'), 10.16, 5, 30), len('bodyL', $t('Body length'), 6.3, 2, 25), len('bodyD', $t('Body diameter'), 2.5, 1, 10),
      len('drill', $t('Drill'), 0.8, 0.4, 2.5), len('pad', $t('Pad diameter'), 1.6, 0.8, 4),
      select('polarized', $t('Polarized'), [{ value: false, label: $t('No') }, { value: true, label: $t('Yes (pad 1 cathode)') }], false),
    ],
    build: (v) => F.axial({ ...v, polarized: v.polarized === true || v.polarized === 'true' }),
  }),
  wizard({ id: 'to92', name: 'TO-92', fields: [], build: () => F.to92() }),
  wizard({ id: 'to220', name: 'TO-220 vertical', fields: [], build: () => F.to220() }),
  wizard({
    id: 'mountingHole', name: 'Mounting hole',
    fields: [len('drill', $t('Drill'), 3.2, 0.5, 10), len('pad', $t('Copper ring diameter (0 = non-plated)'), 6.0, 0, 20)],
    build: (v) => F.mountingHole(v),
  }),
];

export const findWizard = (id) => FOOTPRINT_WIZARDS.find((w) => w.id === id) || null;

// ---------------------------------------------------------------- symbol wizard

const TYPE_ALIASES = {
  in: 'input', i: 'input', input: 'input',
  out: 'output', o: 'output', output: 'output',
  io: 'bidir', 'i/o': 'bidir', bidir: 'bidir', bidirectional: 'bidir', inout: 'bidir',
  pwr: 'power', power: 'power', supply: 'power', gnd: 'power', ground: 'power',
  pas: 'passive', passive: 'passive', analog: 'passive',
  oc: 'opencollector', od: 'opencollector', opencollector: 'opencollector', 'open collector': 'opencollector', 'open drain': 'opencollector',
  oe: 'openemitter', openemitter: 'openemitter',
  tri: 'tristate', tristate: 'tristate', 'tri-state': 'tristate', '3state': 'tristate',
  nc: 'nc', 'no connect': 'nc', 'not connected': 'nc',
};

const SIDE_ALIASES = { l: 'left', left: 'left', r: 'right', right: 'right', t: 'top', top: 'top', b: 'bottom', bottom: 'bottom' };

const GROUNDISH = /^(gnd|vss|agnd|dgnd|pgnd|ground|v-|vee|ep|epad)/i;
const SUPPLYISH = /^(vcc|vdd|v\+|avcc|avdd|dvdd|vbat|vin|vio|3v3|5v|vs\+?)$/i;

export function normalizeType(t) {
  const k = String(t || '').trim().toLowerCase();
  if (!k) return null;
  const v = TYPE_ALIASES[k] || (PIN_TYPES.includes(k) ? k : null);
  return v;
}

/** Picks a side when none is given: supplies on top, grounds at the bottom, outputs right. */
export function defaultSide(pin) {
  if (GROUNDISH.test(pin.name)) return 'bottom';
  if (pin.type === 'power' || SUPPLYISH.test(pin.name)) return 'top';
  if (pin.type === 'output' || pin.type === 'opencollector' || pin.type === 'tristate') return 'right';
  return 'left';
}

/**
 * Parses a pasted pin table. Each line is "num, name, type, side" separated by
 * tabs, commas or semicolons; type and side are optional. A header row is
 * skipped. Returns { pins, errors }.
 */
export function parsePinTable(text) {
  const pins = [];
  const errors = [];
  const seen = new Set();
  const lines = String(text || '').split(/\r?\n/);
  lines.forEach((raw, i) => {
    const line = raw.trim();
    if (!line) return;
    const cols = line.split(/\t|;|,/).map((c) => c.trim());
    if (i === 0 && /^(pin|num|number|#|no\.?)$/i.test(cols[0])) return;
    const [num, name = '', type = '', side = ''] = cols;
    if (!num) { errors.push($t('Line {0}: missing pin number', i + 1)); return; }
    if (seen.has(num)) { errors.push($t('Line {0}: pin {1} is listed twice', i + 1, num)); return; }
    seen.add(num);
    const t = normalizeType(type);
    if (type && !t) errors.push($t('Line {0}: unknown pin type "{1}", using passive', i + 1, type));
    const pin = { num, name: name || num, type: t || (GROUNDISH.test(name) || SUPPLYISH.test(name) ? 'power' : 'passive') };
    const s = SIDE_ALIASES[side.toLowerCase()];
    if (side && !s) errors.push($t('Line {0}: unknown side "{1}"', i + 1, side));
    pin.side = s || defaultSide(pin);
    pins.push(pin);
  });
  return { pins, errors };
}

/** Natural order for pin numbers: 2 before 10, A1 before A2. */
export function comparePinNums(a, b) {
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' });
}

export const SYMBOL_WIZARD = {
  fields: [
    { key: 'name', label: $t('Component name'), type: 'text', default: $t('New component') },
    { key: 'prefix', label: $t('Designator prefix'), type: 'text', default: 'U' },
    { key: 'minWidth', label: $t('Minimum body width (mil)'), type: 'int', default: 600, min: 400, max: 4000, step: 200 },
    { key: 'sort', label: $t('Order pins'), type: 'select', options: [{ value: 'table', label: $t('As listed') }, { value: 'number', label: $t('By number') }], default: 'table' },
  ],
  /**
   * pins: [{num, name, type, side}]. Returns a Symbol with the pins grouped by
   * side (left and right top to bottom, top and bottom left to right).
   */
  generate({ pins = [], minWidth = 600, sort = 'table' } = {}) {
    const list = sort === 'number' ? [...pins].sort((a, b) => comparePinNums(a.num, b.num)) : pins;
    const sides = { left: [], right: [], top: [], bottom: [] };
    for (const p of list) {
      const side = sides[p.side] ? p.side : defaultSide(p);
      sides[side].push({ num: String(p.num), name: p.name || String(p.num), type: normalizeType(p.type) || 'passive' });
    }
    return icSymbol({ ...sides, minWidth: Math.max(400, Number(minWidth) || 600) });
  },
};
