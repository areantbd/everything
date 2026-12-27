// Application dialogs.

import { $data, $t, LANGUAGES, languagePref } from '../i18n/index.js';
import { h, nextId, clear, shortcutLabel, modKey, isComposing } from '../ui/dom.js';
import { icon } from '../ui/icons.js';
import { openDialog, buildForm, confirmDialog } from '../ui/dialog.js';
import { formatLength, parseLength, mm } from '../core/units.js';
import { isCopper } from '../model/layers.js';
import { arcToPoints, bboxOfFlat, polyArea } from '../core/geom.js';
import { planSync, applySync } from '../model/sync.js';
import { planAnnotation } from '../model/annotate.js';
import { listProjects, locationLabel, deleteProject, sameLocation } from './storage.js';
import { cloudAvailable } from './puter.js';
import { sharedWithMe } from './share.js';

const lengthField = (key, label, value, units, extra = {}) => ({
  key, label, type: 'length', value: formatLength(value, units, { suffix: false }), parse: (v) => parseLength(v, units), hint: units, ...extra,
});

// A size has to be above zero and a clearance cannot be negative: a typing
// slip must not reach the routing tools, the checks and the fabrication files.
const sizeField = (key, label, value, units) => lengthField(key, label, value, units, {
  parse: (v) => { const n = parseLength(v, units); return n > 0 ? n : null; }, error: $t('enter a size above zero'),
});
const gapField = (key, label, value, units) => lengthField(key, label, value, units, {
  parse: (v) => { const n = parseLength(v, units); return n !== null && n >= 0 ? n : null; }, error: $t('enter zero or more'),
});

// ---- Design rules ----

export async function rulesDialog(app, ed) {
  const u = app.settings.get('units');
  const r = ed.doc.rules;
  const form = buildForm([
    gapField('clearance', $t('Copper clearance'), r.clearance, u),
    sizeField('trackWidth', $t('Track width (preferred)'), r.trackWidth, u),
    sizeField('minTrackWidth', $t('Track width (minimum)'), r.minTrackWidth, u),
    sizeField('viaDiameter', $t('Via diameter'), r.viaDiameter, u),
    sizeField('viaDrill', $t('Via hole'), r.viaDrill, u),
    sizeField('minDrill', $t('Minimum hole'), r.minDrill, u),
    gapField('minAnnularRing', $t('Minimum annular ring'), r.minAnnularRing, u),
    gapField('edgeClearance', $t('Copper to board edge'), r.edgeClearance, u),
    gapField('pourClearance', $t('Pour clearance (new pours)'), r.pourClearance, u),
    sizeField('spoke', $t('Thermal relief spoke width'), r.thermal.spoke, u),
    gapField('gap', $t('Thermal relief gap'), r.thermal.gap, u),
    lengthField('maskExpansion', $t('Solder mask expansion'), r.maskExpansion, u),
    lengthField('pasteExpansion', $t('Paste expansion'), r.pasteExpansion, u),
    sizeField('silkWidth', $t('Silkscreen line width'), r.silkWidth, u),
  ]);
  // Net classes as an editable table.
  const classes = structuredClone(r.netClasses || {});
  const nets = Object.keys(ed.doc.nets).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  const tableHost = h('div');
  const renderClasses = () => {
    clear(tableHost);
    const rows = Object.entries(classes).map(([name, c]) => {
      const w = h('input', { type: 'text', value: formatLength(c.width, u, { suffix: false }), 'aria-label': $t('{0} track width', name), style: { width: '80px' } });
      const cl = h('input', { type: 'text', value: formatLength(c.clearance, u, { suffix: false }), 'aria-label': $t('{0} clearance', name), style: { width: '80px' } });
      const ns = h('input', { type: 'text', value: (c.nets || []).join(', '), 'aria-label': $t('{0} nets', name), placeholder: 'GND, VCC', list: 'net-names', style: { width: '100%' } });
      w.addEventListener('change', () => { const v = parseLength(w.value, u); if (v > 0) c.width = v; });
      cl.addEventListener('change', () => { const v = parseLength(cl.value, u); if (v >= 0) c.clearance = v; });
      ns.addEventListener('change', () => { c.nets = ns.value.split(/[,\s]+/).map((s) => s.trim()).filter(Boolean); });
      return h('tr', h('td', name), h('td', w), h('td', cl), h('td', { style: { width: '100%' } }, ns),
        h('td', h('button.icon-btn.sm', { type: 'button', 'aria-label': $t('Delete class {0}', name), onClick: () => { delete classes[name]; renderClasses(); } }, icon('trash', 13))));
    });
    tableHost.append(
      h('datalist#net-names', nets.map((n) => h('option', { value: n }))),
      h('div.table-wrap', h('table.grid', h('thead', h('tr', h('th', $t('Class')), h('th', $t('Width ({0})', u)), h('th', $t('Clearance ({0})', u)), h('th', $t('Nets')), h('th', h('span.sr-only', $t('Actions'))))), h('tbody', rows))),
      h('button.btn.sm', { type: 'button', style: { marginTop: '8px' }, onClick: () => {
        let n = 1;
        while (classes[`Class${n}`]) n++;
        classes[`Class${n}`] = { width: r.trackWidth, clearance: r.clearance, nets: [] };
        renderClasses();
      } }, icon('plus', 13), $t('Add net class')),
    );
  };
  renderClasses();
  const tabs = h('div.tabs-row', { role: 'tablist' });
  const pages = { rules: form.el, classes: tableHost };
  const pageHost = h('div');
  const show = (k) => {
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.dataset.k === k));
    if (pageHost.firstChild !== pages[k]) pageHost.replaceChildren(pages[k]);
  };
  for (const [k, l] of [['rules', $t('Clearances and sizes')], ['classes', $t('Net classes')]]) tabs.append(h('button', { type: 'button', role: 'tab', dataset: { k }, onClick: () => show(k) }, l));
  show('rules');
  // The list of rules is longer than the dialog: keep the message in view.
  const err = h('div.small.sev-error.dialog-error', { role: 'alert' });
  const oldWidth = r.trackWidth;
  let newWidth = null;
  await openDialog({
    title: $t('Design rules'), size: 'wide',
    body: [tabs, pageHost, err],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Apply'), primary: true,
      run: () => {
        // Show the rules page before focusing the field at fault: putting the
        // page in place afterwards would take the focus out of the dialog.
        show('rules');
        const msg = form.validate();
        if (msg) { err.textContent = msg; return false; }
        const v = form.values();
        if (v.viaDrill >= v.viaDiameter) {
          const hole = form.inputs.get('viaDrill').input;
          hole.setAttribute('aria-invalid', 'true');
          hole.focus();
          err.textContent = $t('Via hole: must be smaller than the via diameter');
          return false;
        }
        const next = { ...v, thermal: { ...r.thermal, spoke: v.spoke, gap: v.gap }, netClasses: classes };
        delete next.spoke; delete next.gap;
        ed.doc.store.transact($t('Edit design rules'), (s) => s.update('rules', next));
        newWidth = next.trackWidth;
        return true;
      },
    }],
  }).result;
  // Offer to carry a new preferred width over to the tracks routed at the old one.
  if (!newWidth || newWidth === oldWidth) return;
  const ids = [...ed.doc.items()].filter((o) => (o.t === 'track' || o.t === 'arc') && isCopper(o.layer) && o.w === oldWidth).map((o) => o.id);
  if (!ids.length) return;
  const from = formatLength(oldWidth, u), to = formatLength(newWidth, u);
  if (await confirmDialog({ title: $t('Update existing tracks'), message: $t('Change {0} existing track{1} from {2} to {3}? New tracks use {4} either way.', ids.length, ids.length === 1 ? '' : 's', from, to, to), confirm: $t('Update tracks') })) {
    ed.doc.store.transact($t('Change track width'), (s) => { for (const id of ids) s.update(id, { w: newWidth }); });
  }
}

export async function layerStackDialog(app, ed) {
  const b = ed.doc.board;
  const u = app.settings.get('units');
  const form = buildForm([
    { key: 'copper', label: $t('Copper layers'), type: 'select', value: String(b.copper), options: [['2', $t('2 layers')], ['4', $t('4 layers (2 inner)')], ['6', $t('6 layers (4 inner)')]] },
    sizeField('thickness', $t('Board thickness'), b.thickness, u),
  ]);
  const err = h('div.small.sev-error', { role: 'alert', style: { marginTop: '8px' } });
  await openDialog({
    title: $t('Layer stack'),
    body: [h('p.muted', $t('Inner layers are added between the top and bottom copper. Removing inner layers deletes the tracks, fills and pours on them.')), form.el, err],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Apply'), primary: true,
      run: async () => {
        const msg = form.validate();
        err.textContent = msg || '';
        if (msg) return false;
        const v = form.values();
        // Declining to remove inner layers cancels the whole change.
        if ((await app.setCopperLayers(Number(v.copper))) === false) return false;
        ed.doc.store.transact($t('Board thickness'), (s) => s.update('board', { thickness: v.thickness }));
        return true;
      },
    }],
  }).result;
}

export async function boardSizeDialog(app, ed) {
  const u = app.settings.get('units');
  const bb = bboxOfFlat(ed.doc.board.outline);
  const form = buildForm([
    lengthField('w', $t('Width'), bb.maxX - bb.minX, u),
    lengthField('h', $t('Height'), bb.maxY - bb.minY, u),
    lengthField('r', $t('Corner radius'), 0, u),
    { key: 'holes', label: $t('Add mounting holes in the corners'), type: 'bool', value: false },
  ]);
  const err = h('div.small.sev-error', { role: 'alert' });
  await openDialog({
    title: $t('Board size'),
    body: [h('p.muted', $t('Makes the board a rectangle starting at its current lower left corner.')), form.el, err],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Apply'), primary: true,
      run: () => {
        const msg = form.validate();
        if (msg) { err.textContent = msg; return false; }
        const { w, h: ht, r, holes } = form.values();
        if (w < mm(1) || ht < mm(1)) { err.textContent = $t('The board must be at least 1 mm on each side.'); return false; }
        const rad = Math.max(0, Math.min(r, w / 2, ht / 2));
        const x0 = bb.minX, y0 = bb.minY;
        let outline;
        if (rad > 0) {
          outline = [];
          for (const [cx, cy, a0] of [[x0 + w - rad, y0 + rad, 270], [x0 + w - rad, y0 + ht - rad, 0], [x0 + rad, y0 + ht - rad, 90], [x0 + rad, y0 + rad, 180]]) {
            const pts = arcToPoints(cx, cy, rad, a0, 90, 2000);
            for (let i = 0; i < pts.length; i += 2) outline.push(Math.round(pts[i]), Math.round(pts[i + 1]));
          }
        } else outline = [x0, y0, x0 + w, y0, x0 + w, y0 + ht, x0, y0 + ht];
        ed.doc.store.transact($t('Set board size'), (s) => {
          s.update('board', { outline });
          if (holes) {
            const off = mm(3.5);
            for (const [x, y] of [[x0 + off, y0 + off], [x0 + w - off, y0 + off], [x0 + w - off, y0 + ht - off], [x0 + off, y0 + ht - off]]) {
              s.add({ t: 'pad', x, y, shape: 'round', w: mm(6), h: mm(6), side: 'thru', drill: mm(3.2), plated: false, num: '' });
            }
          }
        });
        ed.fitBoard();
        return true;
      },
    }],
  }).result;
}

// ---- Schematic to board ----

export async function syncDialog(app, board) {
  const project = app.project;
  const changes = planSync(project, board);
  if (!changes.length) {
    app.toast($t('{0} is up to date with the schematic.', board.name), { kind: 'success' });
    return false;
  }
  const checks = new Map();
  const kindLabel = { add: $t('Add component'), remove: $t('Remove component'), update: $t('Update component'), nets: $t('Assign pad nets'), rename: $t('Rename net'), netlist: $t('Net list') };
  const rows = changes.map((c) => {
    const cb = h('input', { type: 'checkbox', checked: true, 'aria-label': `${c.label}: ${c.detail}` });
    checks.set(c, cb);
    return h('tr', h('td', cb), h('td', kindLabel[c.kind] || c.kind), h('td', c.label), h('td.muted', { style: { whiteSpace: 'normal' } }, c.detail));
  });
  const all = h('input', { type: 'checkbox', checked: true, 'aria-label': $t('Select all changes') });
  all.addEventListener('change', () => { for (const cb of checks.values()) cb.checked = all.checked; });
  let applied = false;
  await openDialog({
    title: $t('Update {0} from the schematic', board.name), size: 'wide',
    body: [
      h('p', $t('{0} change{1} will bring the board in line with the schematic. New components are placed beside the board. The update is one step you can undo.', changes.length, changes.length === 1 ? '' : 's')),
      h('div.table-wrap', h('table.grid', h('thead', h('tr', h('th', all), h('th', $t('Action')), h('th', $t('Object')), h('th', $t('Details')))), h('tbody', rows))),
    ],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Apply changes'), primary: true,
      run: () => {
        const chosen = changes.filter((c) => checks.get(c).checked);
        if (chosen.length) { applySync(board, chosen); applied = true; }
        return true;
      },
    }],
  }).result;
  return applied;
}

export async function annotateDialog(app) {
  const project = app.project;
  const order = h('select', { id: nextId('ann') }, h('option', { value: 'across' }, $t('Across, then down (rows)')), h('option', { value: 'down' }, $t('Down, then across (columns)')));
  const reset = h('input', { type: 'checkbox' });
  const preview = h('div');
  const plan = () => planAnnotation(project.sheetObjects(), project.library, { order: order.value, reset: reset.checked });
  const render = () => {
    const p = plan();
    clear(preview);
    if (!p.length) { preview.append(h('p.muted', $t('Every part already has a unique designator.'))); return; }
    preview.append(h('div.table-wrap', h('table.grid', h('thead', h('tr', h('th', $t('Sheet')), h('th', $t('Current')), h('th', $t('New')))),
      h('tbody', p.map((x) => h('tr', h('td', project.getDoc(x.sheetId)?.name || ''), h('td', x.from || '(none)'), h('td', x.to)))))));
  };
  order.addEventListener('change', render);
  reset.addEventListener('change', render);
  render();
  await openDialog({
    title: $t('Annotate schematics'), size: 'wide',
    body: [
      h('div.form-grid', h('label', { for: order.id }, $t('Order')), order, h('span'), h('label.check-row', reset, $t('Renumber every part (otherwise only parts without a unique number)'))),
      h('div', { style: { marginTop: '12px' } }, preview),
    ],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Annotate'), primary: true,
      run: () => {
        const p = plan();
        const bySheet = new Map();
        for (const x of p) { if (!bySheet.has(x.sheetId)) bySheet.set(x.sheetId, []); bySheet.get(x.sheetId).push(x); }
        for (const [sheetId, list] of bySheet) {
          const doc = project.getDoc(sheetId);
          doc.store.transact($t('Annotate'), (s) => { for (const x of list) s.update(x.id, { designator: x.to }); });
        }
        if (p.length) app.toast($t('Annotated {0} part{1}.', p.length, p.length === 1 ? '' : 's'), { kind: 'success' });
        return true;
      },
    }],
  }).result;
}

// ---- Autorouter ----

export async function autorouteDialog(app, ed, nets = null) {
  // Pours are refilled around new tracks, so they must not stand in the
  // router's way: the kernel takes every fill for fixed copper, and a plane
  // on the component side would leave it nowhere to go. The fills stay out of
  // its input; the nets a pour already joins are left out of the work instead.
  await ed.currentFills();
  const todo = nets || [...ed.analysis().unrouted.keys()];
  if (!todo.length) { app.toast($t('Nothing to route: every connection is already routed.'), { kind: 'info' }); return; }
  const bar = h('div', { style: { width: '0%' } });
  const status = h('p', { 'aria-live': 'polite' }, $t('Preparing...'));
  let cancelled = false;
  let finished = false;
  const dlg = openDialog({
    title: nets ? $t('Autoroute {0}', nets.join(', ')) : $t('Autoroute all nets'),
    body: [status, h('div.progress', { role: 'progressbar', 'aria-label': $t('Routing progress') }, bar)],
    actions: [{ label: $t('Stop') }],
    // Stop, Escape, the close button and a click outside all stop the router.
    onClose: () => { if (!finished) { cancelled = true; app.kernel.cancel(); } },
  });
  try {
    const t0 = performance.now();
    const res = await app.kernel.autoroute(ed.doc.snapshot(), ed.lib, { nets: todo }, (p) => {
      const pct = p.total ? Math.round((p.done / p.total) * 100) : 0;
      bar.style.width = `${pct}%`;
      bar.parentElement.setAttribute('aria-valuenow', String(pct));
      status.textContent = $t('{0}Routing connection {1} of {2}...', p.pass > 1 ? $t('Trying another order (pass {0}). ', p.pass) : '', p.done, p.total);
    });
    if (cancelled) return;
    finished = true;
    dlg.close();
    if (!res.tracks.length && !res.vias.length) {
      app.toast(res.total ? $t('The autorouter could not route any connection. Try more room, a finer grid or more layers.') : $t('Nothing to route: every connection is already routed.'), { kind: res.total ? 'warning' : 'info' });
      return;
    }
    ed.doc.store.transact($t('Autoroute'), (s) => {
      for (const t of res.tracks) s.add({ t: 'track', ...t });
      for (const v of res.vias) s.add({ t: 'via', ...v });
    });
    const secs = ((performance.now() - t0) / 1000).toFixed(1);
    const failed = res.failed?.length || 0;
    app.toast($t('Routed {0} of {1} connections in {2} s{3}{4}.', res.routed, res.total, secs, failed ? $t('; {0} could not be routed', failed) : '', res.timedOut ? $t(' (time limit reached)') : ''), { kind: failed ? 'warning' : 'success', title: $t('Autoroute'), timeout: 8000 });
  } catch (err) {
    finished = true;
    dlg.close();
    if (!cancelled) app.toast($t('Autorouting failed: {0}', $data(err.message)), { kind: 'error' });
  }
}

// ---- Fabrication export ----

export async function fabricationDialog(app, board) {
  const form = buildForm([
    { key: 'untentVias', label: $t('Open vias in the solder mask (untented)'), type: 'bool', value: false },
    { key: 'repour', label: $t('Repour polygons before export'), type: 'bool', value: true },
    { key: 'drc', label: $t('Run the design rule check first'), type: 'bool', value: true },
  ]);
  let result = null;
  await openDialog({
    title: $t('Fabrication files for {0}', board.name),
    body: [h('p', $t('Creates a zip file with Gerber files for every layer, drill files, a bill of materials and a pick and place file, ready to send to a board maker.')), form.el],
    actions: [{ label: $t('Cancel') }, { label: $t('Create zip'), primary: true, run: () => { result = form.values(); return true; } }],
  }).result;
  return result;
}

// ---- Help ----

export function shortcutsDialog(app) {
  const groups = new Map();
  for (const c of app.commands.map.values()) {
    if (!c.shortcut) continue;
    const g = c.context === 'sch' ? 'sch' : c.context === 'pcb' ? 'pcb' : 'general';
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g).push(c);
  }
  const extra = {
    general: [[$t('Pan'), $t('Right or middle drag, or scroll')], [$t('Zoom'), $t('{0}+scroll, pinch, PageUp, PageDown', modKey())], [$t('Menu chords'), $t('Press a menu letter, then an item letter (P then W places a wire)')], [$t('Select box'), $t('Drag left to right for inside, right to left for touching')], [$t('Cycle stacked objects'), $t('Click again at the same spot')], [$t('Highlight a net'), $t('{0}+click', modKey())]],
    sch: [[$t('While placing'), $t('Space rotates, X / Y mirror, Tab edits')], [$t('While wiring'), $t('{0} cycles corners, Backspace removes a corner', shortcutLabel('Shift+Space'))]],
    pcb: [[$t('While routing'), $t('* changes layer with a via, 3 cycles widths, {0} cycles corners, Tab sets the width', shortcutLabel('Shift+Space'))], [$t('While moving'), $t('Space rotates, L flips to the other side')]],
  };
  const body = h('div');
  for (const [g, heading] of [['general', $t('General')], ['sch', $t('Schematic')], ['pcb', $t('Board')]]) {
    const rows = (groups.get(g) || []).sort((a, b) => a.label.localeCompare(b.label)).map((c) => h('tr', h('td', c.label), h('td', h('kbd.kbd-chip', c.shortcuts.map(shortcutLabel).join($t(' or '))))));
    const more = (extra[g] || []).map(([a, b]) => h('tr', h('td', a), h('td.muted', b)));
    body.append(h('h3', { style: { margin: '10px 0 6px', fontSize: 'var(--fs-md)' } }, heading), h('table.grid.kbd-table', h('tbody', rows, more)));
  }
  openDialog({ title: $t('Keyboard shortcuts'), size: 'wide', body });
}

/** Searchable list of every command. */
export function commandPalette(app) {
  const input = h('input.palette-input', { type: 'text', placeholder: $t('Type a command'), 'aria-label': $t('Search commands'), role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'palette-list', autocomplete: 'off' });
  const list = h('ul.palette-list#palette-list', { role: 'listbox' });
  let items = [];
  let sel = 0;
  const render = () => {
    const q = input.value.toLowerCase().trim();
    items = app.commands.available().filter((c) => c.id !== 'pcb.setCopper' && (!q || q.split(/\s+/).every((t) => `${c.label} ${c.id}`.toLowerCase().includes(t))))
      .filter((c) => !c.enabled || c.enabled()).slice(0, 60);
    sel = Math.min(sel, Math.max(0, items.length - 1));
    clear(list);
    items.forEach((c, i) => {
      const li = h('li', { role: 'option', id: `pal-${i}`, 'aria-selected': String(i === sel) }, c.icon ? icon(c.icon, 15) : h('span', { style: { width: '15px' } }), h('div.grow', c.label), c.shortcut ? h('kbd.kbd-chip', shortcutLabel(c.shortcut)) : null);
      li.addEventListener('click', () => run(i));
      li.addEventListener('pointermove', () => { if (sel !== i) { sel = i; render(); } });
      list.append(li);
    });
    input.setAttribute('aria-activedescendant', items.length ? `pal-${sel}` : '');
    if (!items.length) list.append(h('li.muted', $t('No matching commands')));
  };
  let dlg;
  const run = (i) => { const c = items[i]; if (!c) return; dlg.close(); setTimeout(() => app.commands.run(c.id), 0); };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (isComposing(e)) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); render(); list.children[sel]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); list.children[sel]?.scrollIntoView({ block: 'nearest' }); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); run(sel); }
  });
  render();
  dlg = openDialog({ title: $t('Commands'), body: [input, list], actions: [], initialFocus: () => input });
  dlg.body.style.padding = '0';
}

/** A short walkthrough of the design flow, from schematic to fabrication files. */
export function gettingStartedDialog(app) {
  const step = (n, title, text, cmd) => h('li', { style: { marginBottom: '10px' } },
    h('strong', `${n}. ${title}`), h('div.muted', { style: { margin: '2px 0 4px' } }, text),
    cmd ? h('button.btn.sm', { type: 'button', onClick: () => run(cmd) }, app.commands.get(cmd)?.label || $t('Open')) : null);
  const run = (cmd) => {
    dlg.close();
    if (!app.project) { app.toast($t('Create a project or open the example first.'), { kind: 'info' }); return; }
    // Steps for the board or the schematic open that document first.
    const c = app.commands.get(cmd);
    if (c?.context && app.commands.context !== c.context) {
      const d = c.context === 'pcb' ? app.project.boards[0] : app.project.sheets[0];
      if (d) app.openDoc(d.id);
    }
    setTimeout(() => app.commands.run(cmd), 0);
  };
  const dlg = openDialog({
    title: $t('Getting started'), size: 'wide',
    body: [
      h('p', $t('A board takes shape in a few steps. Each step is undoable, and the example project shows the result.')),
      h('ol', { style: { paddingLeft: '18px', margin: 0 } },
        step(1, $t('Draw the schematic'), $t('Place parts from the Components panel, then connect pins with wires ({0}, or P then W). Name nets with net labels and power ports. Space rotates and X or Y mirrors while placing.', shortcutLabel('Shift+W')), 'sch.place.part'),
        step(2, $t('Check it'), $t('Compile runs the electrical rules check: unconnected pins, duplicate designators, conflicting outputs. Click a message to jump to the problem. Annotate numbers any parts still marked with a question mark.'), 'project.compile'),
        step(3, $t('Bring the parts to the board'), $t('Update board from schematic lists every change. New parts land beside the board with their nets assigned, connected by ratsnest lines.'), 'project.updateBoard'),
        step(4, $t('Shape the board and place parts'), $t('Set the board size, then drag parts onto it. Space rotates, L flips a part to the bottom side. The ratsnest follows as you move.'), 'pcb.boardSize'),
        step(5, $t('Route'), $t('Interactive routing ({0}) follows the corner style; * changes layer with a via, 3 cycles widths. The autorouter can route the rest.', shortcutLabel('Shift+W')), 'pcb.route'),
        step(6, $t('Pour copper and check'), $t('A ground pour connects pads with thermal reliefs. Rules are checked while you edit; run the full design rule check before export.'), 'pcb.drc'),
        step(7, $t('Export for manufacturing'), $t('The fabrication package holds Gerber files for every layer, drill files, a bill of materials and a pick and place file.'), 'export.fabrication')),
      h('p.muted', $t('Press ? for keyboard shortcuts and {0} to search every command.', shortcutLabel('Mod+K'))),
    ],
    actions: [{ label: $t('Open the example'), left: true, run: () => { app.openExample(); return true; } }, { label: $t('Close'), primary: true }],
  });
}

export function aboutDialog(app) {
  openDialog({
    title: $t('About Circuits'),
    body: [
      h('p', h('strong', 'Circuits'), $t(' is a free, open-source app for schematic capture and printed circuit board layout. It is part of the Everything project and runs on Puter.')),
      h('p', $t('Rendering uses WebGL2. Copper pours, design rule checks and autorouting run in a WebAssembly engine written in Rust, in a background worker so the editor stays responsive.')),
      h('p.muted', $t('This is an early alpha. Check fabrication files carefully before ordering boards.')),
      h('p', h('a', { href: 'https://github.com/heyputer/everything', target: '_blank', rel: 'noopener noreferrer' }, $t('Source code on GitHub')), ' . ', h('a', { href: 'https://developer.puter.com', target: '_blank', rel: 'noopener noreferrer' }, $t('Built on Puter'))),
    ],
  });
}

// ---- Projects ----

export async function openProjectDialog(app) {
  const listHost = h('div', h('p.muted', $t('Loading projects...')));
  let dlg;
  const render = async () => {
    const [items, shared] = await Promise.all([listProjects(), sharedWithMe()]);
    clear(listHost);
    if (shared.length) {
      const ul = h('ul.recent-list', { style: { marginBottom: '14px' } });
      for (const it of shared) {
        const open = h('button', { type: 'button' }, icon('share', 16),
          h('span.grow', h('div', it.name), h('div.small.muted', $t('Shared by {0} . {1}', it.owner || 'someone', it.mode === 'read' ? $t('view only') : $t('can edit')))));
        open.addEventListener('click', () => { dlg.close(); app.openLocation(it.location); });
        ul.append(h('li', open));
      }
      listHost.append(h('h3', { style: { fontSize: 'var(--fs-md)', margin: '0 0 6px' } }, $t('Shared with me')), ul, h('h3', { style: { fontSize: 'var(--fs-md)', margin: '0 0 6px' } }, $t('My projects')));
    }
    if (!items.length) {
      listHost.append(h('p.muted', cloudAvailable() ? $t('You have no saved projects yet.') : $t('No projects are stored in this browser yet. Sign in to see projects saved in your Puter cloud.')));
      return;
    }
    const ul = h('ul.recent-list');
    for (const it of items) {
      const del = h('button.icon-btn.sm', { type: 'button', 'aria-label': $t('Delete {0}', it.name), 'data-tip': $t('Delete') }, icon('trash', 14));
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        // The open project is closed too, or its next autosave would bring the file back.
        const isOpen = !!app.project && sameLocation(it.location, app.location);
        const open = isOpen ? $t(' It is open now and will be closed.') : '';
        const message = $t('Delete {0} permanently?{1} This cannot be undone.', it.name, open);
        const ok = await confirmDialog({ title: $t('Delete project'), message, confirm: $t('Delete'), danger: true });
        if (ok) {
          try {
            if (isOpen) { await app._saving; await app.closeProject(true); }
            await deleteProject(it.location);
            if (isOpen && !app.project) app.showStart(); // drop it from the recent list
            // The row with the focus goes: move on to the project now in its
            // place, or the focus would be left on the page behind the dialog.
            const at = [...ul.children].indexOf(del.parentElement);
            await render();
            if (!dlg.el.contains(document.activeElement)) {
              const rows = listHost.querySelectorAll('ul:last-of-type > li > button:first-child');
              (rows[Math.min(at, rows.length - 1)] || dlg.el.querySelector('button'))?.focus();
            }
          } catch (err) { app.toast($t('Could not delete: {0}', $data(err.message)), { kind: 'error' }); }
        }
      });
      const open = h('button', { type: 'button' }, icon(it.location.type === 'cloud' ? 'cloud' : 'drive', 16),
        h('span.grow', h('div', it.name), h('div.small.muted', `${locationLabel(it.location)}${it.modified ? ` . ${new Date(it.modified).toLocaleString()}` : ''}`)));
      open.addEventListener('click', () => { dlg.close(); app.openLocation(it.location); });
      ul.append(h('li', { style: { display: 'flex', alignItems: 'center', paddingRight: '8px' } }, open, del));
    }
    listHost.append(ul);
  };
  dlg = openDialog({
    title: $t('Open project'), size: 'wide',
    body: listHost,
    actions: [
      { label: $t('Open from this device...'), left: true, run: () => { app.importFromDevice(); return true; } },
      cloudAvailable() ? { label: $t('Browse Puter files...'), left: true, run: () => { app.openFromCloudPicker(); return true; } } : null,
      { label: $t('Close') },
    ].filter(Boolean),
  });
  render();
  return dlg.result;
}

export async function preferencesDialog(app) {
  const s = app.settings;
  const form = buildForm([
    { key: 'theme', label: $t('Theme'), type: 'select', value: s.get('theme'), options: [['system', $t('Match system')], ['light', $t('Light')], ['dark', $t('Dark')]] },
    { key: 'language', label: $t('Language'), type: 'select', value: languagePref(), options: [['auto', $t('Automatic (browser language)')], ...LANGUAGES.map((l) => [l.id, l.name])], hint: $t('Changing the language reloads the app. The open project is saved first.') },
    { key: 'units', label: $t('Units'), type: 'select', value: s.get('units'), options: [['mm', $t('Millimetres')], ['mil', $t('Mils (thousandths of an inch)')]] },
    { key: 'wheel', label: $t('Mouse wheel'), type: 'select', value: s.get('wheel'), options: [['scroll', $t('Scrolls ({0}+wheel zooms)', modKey())], ['zoom', $t('Zooms')]] },
    { key: 'routingMode', label: $t('Interactive routing'), type: 'select', value: s.get('routingMode'), options: [['stop', $t('Stop at the first obstacle')], ['ignore', $t('Ignore obstacles')]] },
    { key: 'autosaveMinutes', label: $t('Autosave every (minutes, 0 = off)'), type: 'number', value: s.get('autosaveMinutes'), min: 0, max: 60, error: $t('enter a number from 0 to 60') },
    { key: 'onlineDrc', label: $t('Check design rules while editing'), type: 'bool', value: s.get('onlineDrc') },
    { key: 'autoRepour', label: $t('Repour polygons automatically'), type: 'bool', value: s.get('autoRepour') },
    { key: 'padLabels', label: $t('Show net names on pads'), type: 'bool', value: s.get('padLabels') },
    { key: 'showHud', label: $t('Show the heads-up coordinate display'), type: 'bool', value: s.get('showHud') },
    { key: 'pcbCrosshair', label: $t('Full crosshair cursor on boards'), type: 'bool', value: !!s.get('pcbCrosshair') },
    { key: 'schCrosshair', label: $t('Crosshair cursor on schematics'), type: 'bool', value: !!s.get('schCrosshair') },
  ]);
  const err = h('div.small.sev-error', { role: 'alert', style: { marginTop: '8px' } });
  await openDialog({
    title: $t('Preferences'),
    body: [form.el, err],
    actions: [{ label: $t('Cancel') }, {
      label: $t('Save'), primary: true,
      run: () => {
        const msg = form.validate();
        if (msg) { err.textContent = msg; return false; }
        const { language: lang, ...v } = form.values();
        for (const [k, val] of Object.entries(v)) s.set(k, val);
        app.applyPreferences();
        app.setLanguage(lang);
        return true;
      },
    }],
  }).result;
}

export function boardInfoDialog(app, ed) {
  const u = app.settings.get('units');
  const items = [...ed.doc.items()];
  const count = (t) => items.filter((o) => o.t === t).length;
  const bb = bboxOfFlat(ed.doc.board.outline);
  const a = ed.analysis();
  const unrouted = [...a.unrouted.values()].reduce((x, y) => x + y, 0);
  let trackLen = 0;
  for (const o of items) if (o.t === 'track') trackLen += Math.hypot(o.x2 - o.x1, o.y2 - o.y1);
  const pads = items.filter((o) => o.t === 'comp').reduce((n, o) => n + (ed.lib[o.comp]?.footprint?.pads.length || 0), 0);
  const rows = [
    [$t('Size'), `${formatLength(bb.maxX - bb.minX, u)} x ${formatLength(bb.maxY - bb.minY, u)}`],
    [$t('Area'), `${(Math.abs(polyArea(ed.doc.board.outline)) / 1e12).toFixed(1)} mm2`],
    [$t('Copper layers'), String(ed.copperCount)],
    [$t('Components'), String(count('comp'))],
    [$t('Pads'), String(pads + count('pad'))],
    [$t('Vias'), String(count('via'))],
    [$t('Track segments'), $t('{0} ({1} total)', count('track'), formatLength(trackLen, u))],
    [$t('Polygon pours'), String(count('pour'))],
    [$t('Nets'), String(Object.keys(ed.doc.nets).length)],
    [$t('Unrouted connections'), String(unrouted)],
    [$t('Rule violations'), String(ed.violations.length)],
  ];
  openDialog({ title: $t('Board information: {0}', ed.doc.name), body: h('table.grid', h('tbody', rows.map(([k, v]) => h('tr', h('td', k), h('td', v))))) });
}

/** Find components and nets by designator, value or name. */
export function findDialog(app) {
  const ed = app.activeEditor;
  const input = h('input.palette-input', { type: 'text', placeholder: $t('Designator, value or net name'), 'aria-label': $t('Find'), autocomplete: 'off' });
  const list = h('ul.palette-list', { role: 'listbox', 'aria-label': $t('Results') });
  let results = [];
  let sel = 0;
  const render = () => {
    const q = input.value.trim().toLowerCase();
    results = [];
    if (q) {
      for (const o of ed.doc.items()) {
        if ((o.t === 'part' || o.t === 'comp') && (o.designator?.toLowerCase().includes(q) || (o.value || '').toLowerCase().includes(q))) results.push({ label: `${o.designator} ${o.value || ''}`, kind: $t('Component'), go: () => ed.focusObject(o.id) });
        else if ((o.t === 'label' && o.text.toLowerCase().includes(q)) || (o.t === 'text' && o.text.toLowerCase().includes(q))) results.push({ label: o.text, kind: o.t === 'label' ? $t('Net label') : $t('Text'), go: () => ed.focusObject(o.id) });
      }
      const nets = ed.kind === 'pcb' ? Object.keys(ed.doc.nets) : app.project.netlist().nets.map((n) => n.name);
      for (const n of nets) if (n.toLowerCase().includes(q)) results.push({ label: n, kind: $t('Net'), go: () => ed.highlightNet(n) });
    }
    results = results.slice(0, 80);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    clear(list);
    results.forEach((r, i) => {
      const li = h('li', { role: 'option', 'aria-selected': String(i === sel) }, h('div.grow', r.label), h('span.path', r.kind));
      li.addEventListener('click', () => go(i));
      list.append(li);
    });
    if (q && !results.length) list.append(h('li.muted', $t('Nothing found')));
  };
  let dlg;
  const go = (i) => { const r = results[i]; if (!r) return; dlg.close(); r.go(); };
  input.addEventListener('input', () => { sel = 0; render(); });
  input.addEventListener('keydown', (e) => {
    if (isComposing(e)) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 1); render(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); render(); }
    else if (e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); go(sel); }
  });
  dlg = openDialog({ title: $t('Find in {0}', ed.doc.name), body: [input, list], actions: [], initialFocus: () => input });
  dlg.body.style.padding = '0';
}
