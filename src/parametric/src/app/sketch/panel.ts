// PropertyManager shown while editing a sketch: definition status, active
// tool options, and the constraints of the selected entities (with buttons
// to add the constraints that apply to the selection, model edges and
// vertices included).

import { $data, $t } from '../../i18n';
import type { SkDimension } from '../../model/types';
import { isDimension } from '../../model/types';
import { ORIGIN_ID } from '../../sketch/geom';
import { RELATION_LABELS, relationsOf } from '../../sketch/ops';
import { unlinkExternal } from '../../sketch/external';
import { isTargetItem } from './editor';
import { h } from '../../ui/dom';
import { icon, relationGlyph } from '../../ui/icons';
import type { App } from '../app';
import type { SolveResult } from '../../sketch/solver';
import { PropertyPanel, checkbox, numberField, section } from '../pm';

const ENTITY_LABELS: Record<string, string> = { point: $t('Point'), line: $t('Line'), circle: $t('Circle'), arc: $t('Arc'), spline: $t('Spline') };

export function sketchDefinitionStatus(st: SolveResult): HTMLElement {
  const cls = st.status === 'over' ? 'error' : st.status === 'full' ? 'info' : '';
  // A redundant relation repeats what others already fix and the sketch still
  // solves; only a conflicting one cannot be met. Saying which keeps a
  // harmless duplicate from reading as a contradiction.
  const conflicts = st.conflicting.size;
  const redundant = [...st.badConstraints].filter((id) => !st.conflicting.has(id)).length;
  const text = st.status === 'over'
    ? conflicts && redundant
      ? $t('Over defined: {0} constraint(s) or dimension(s) conflict and {1} are redundant. Delete them or make dimensions driven (shown in red).', conflicts, redundant)
      : conflicts
        ? $t('Over defined: {0} constraint(s) or dimension(s) conflict. Delete them or make dimensions driven (shown in red).', conflicts)
        : $t('Over defined: {0} constraint(s) or dimension(s) are redundant, already fixed by others. Delete them or make dimensions driven (shown in red).', redundant)
    : st.status === 'full' ? $t('Fully defined.') : $t('Under defined: {0} degree(s) of freedom remain. Add dimensions or constraints (blue geometry can still move).', st.dof);
  return h('div', { class: `pm-msg sketch-definition ${cls}`, role: 'status' }, text);
}

export class SketchPanel extends PropertyPanel {
  title: string;
  confirm = false;

  constructor(private app: App) {
    super();
    const ed = app.sketchEditor!;
    this.title = ed.tool ? ed.tool.label : ed.sketch.name;
    this.icon = ed.tool ? ed.tool.id : 'sketch';
    this.closeLabel = $t('Exit Sketch');
    this.onCloseClick = () => app.exitSketch(true);
  }

  ok() {
    return true;
  }

  render(): HTMLElement[] {
    const app = this.app;
    const ed = app.sketchEditor!;
    const sk = ed.sketch;
    const out: HTMLElement[] = [];
    const st = ed.solve;
    if (st) out.push(sketchDefinitionStatus(st));
    if (ed.tool?.options) {
      const options = section($t('{0} Options', ed.tool.label), ed.tool.options());
      options.classList.add('sketch-tool-options');
      out.push(options);
    }
    if (ed.tool) out.push(h('div', { class: 'pm-msg' }, ed.tool.hint));

    const ids = ed.selectedIds(['sk']);
    const dims = ed.selectedIds(['skdim']).map((id) => sk.constraints.find((c) => c.id === id)).filter((c): c is SkDimension => !!c && isDimension(c));
    const targets = app.selection.items.filter(isTargetItem);
    if (targets.length) {
      const names = targets.map((it) => {
        if (it.kind === 'edge') return $t('Model edge');
        if (it.kind === 'vertex') return $t('Model vertex');
        if (it.id === ORIGIN_ID) return $t('Origin');
        const e = sk.entities.find((x) => x.id === it.id);
        return `${ENTITY_LABELS[e?.t ?? 'point']} ${it.id}${e?.ext ? ' (projected)' : ''}`;
      });
      out.push(section($t('Selected Entities'), [h('div', { class: 'selbox' }, names.map((n) => h('div', { class: 'item' }, n)))]));
      const rels = ids.length ? relationsOf(sk, ids) : [];
      const existing = h('div', { class: 'relations-list' });
      const linked = sk.entities.filter((e) => e.ext && ids.includes(e.id));
      for (const e of linked) {
        const lost = ed.lostExternal.has(e.id);
        const label = lost ? $t('Projected: model edge not found') : e.ext!.kind === 'vertex' ? $t('Projected from a model vertex') : $t('Projected from a model edge');
        const unlink = h('button', { class: 'btn small', type: 'button', title: $t('Keep this geometry where it is, no longer linked to the model') }, $t('Unlink'));
        unlink.addEventListener('click', () => ed.edit($t('Unlink projected geometry'), (s2, newId) => { unlinkExternal(s2, [e.id], newId); }));
        existing.append(h('div', { class: 'rel-btn', style: { cursor: 'default', color: lost ? 'var(--danger)' : '' } },
          icon('convertEntities', 16), h('span', { class: 'grow' }, label), unlink));
      }
      if (!rels.length && !linked.length) existing.append(h('div', { class: 'field-label' }, ids.length ? $t('No constraints') : $t('Not in the sketch yet: adding a constraint projects it, linked to the model.')));
      for (const r of rels) {
        const label = isDimension(r) ? `${r.name} (${$data(r.type)})${r.driven ? $t(', driven') : ''}` : `${$data(RELATION_LABELS[r.type])}${st?.conflicting.has(r.id) ? $t(' (conflict)') : st?.badConstraints.has(r.id) ? $t(' (redundant)') : ''}`;
        const del = h('button', { class: 'icon-btn', type: 'button', 'aria-label': $t('Delete {0}', label) }, icon('trash', 14));
        del.addEventListener('click', () => ed.edit($t('Delete constraint'), (s2) => { s2.constraints = s2.constraints.filter((c) => c.id !== r.id); }));
        existing.append(h('div', { class: 'rel-btn', style: { cursor: 'default', color: st?.badConstraints.has(r.id) ? 'var(--danger)' : '' } },
          isDimension(r) ? icon('smartDimension', 16) : relationGlyph(r.type, 14), h('span', { class: 'grow' }, label), del));
      }
      out.push(section($t('Existing Constraints'), [existing]));
      const avail = ed.selectionRelations();
      if (avail.length) {
        const list = h('div', { class: 'relations-list' });
        for (const t of avail) {
          const b = h('button', { class: 'rel-btn', type: 'button' }, relationGlyph(t, 14), $data(RELATION_LABELS[t]));
          b.addEventListener('click', () => ed.addRelation(t, targets));
          list.append(b);
        }
        out.push(section($t('Add Constraints'), [list]));
      }
      const curves = ids.map((id) => sk.entities.find((e) => e.id === id)).filter((e) => e && e.t !== 'point');
      if (curves.length) {
        out.push(section($t('Options'), [checkbox($t('For construction'), curves.every((c) => c!.construction), () => ed.toggleConstruction())]));
      }
    } else if (dims.length === 1) {
      const d = dims[0];
      out.push(section($t('Dimension {0}', d.name), [
        d.driven ? h('div', { class: 'field-label' }, $t('Driven (reference) dimension')) : h('div', { class: 'sketch-dimension-field' }, numberField({
          label: $t('Value'), value: d.value, kind: d.type === 'angle' ? 'angle' : 'length', ctx: app.unitContext(),
          // Like the Modify box: lengths must be positive (a negative one over-defines the sketch).
          min: d.type === 'angle' ? 0 : 1e-6,
          // The angle between two lines is 0 to 180 degrees (the label side picks the sector).
          max: d.type === 'angle' ? 180 : undefined,
          onChange: (v) => {
            // Removing a focused field can emit change before detaching it.
            // The field must still own this dimension, not a deleted or replaced one.
            if (!ed.sketch?.constraints.includes(d)) return;
            ed.edit($t('Change dimension'), (s2) => { (s2.constraints.find((c) => c.id === d.id) as SkDimension).value = v; }, { keepNumberField: true });
          },
        })),
        checkbox($t('Driven (reference only)'), !!d.driven, (v) => ed.setDriven(d.id, v)),
      ]));
    } else if (!ed.tool) {
      const counts = new Map<string, number>();
      for (const e of sk.entities) counts.set(e.t, (counts.get(e.t) ?? 0) + 1);
      const summary = [...counts].filter(([t]) => t !== 'point').map(([t, n]) => `${n} ${ENTITY_LABELS[t].toLowerCase()}${n > 1 ? 's' : ''}`).join(', ') || $t('Empty sketch');
      out.push(section($t('Sketch'), [
        h('div', { class: 'field-label' }, summary),
        h('div', { class: 'field-label' }, $t('{0} constraints, {1} dimensions', sk.constraints.filter((c) => !isDimension(c)).length, sk.constraints.filter(isDimension).length)),
        h('p', { class: 'field-label' }, $t('Pick a constraint in the Constrain group of the Sketch tab, then click the geometry it applies to. Or select geometry first (Shift-click to add model edges and vertices) to see the constraints that fit. Drag geometry to see how it is constrained. Double-click a dimension to change it.')),
      ]));
    }
    const model = app.selection.items.filter((it) => it.kind === 'edge' || it.kind === 'face' || it.kind === 'vertex').length;
    if (model) out.push(h('div', { class: 'pm-msg info' }, $t('{0} model item(s) selected. Use Convert Entities to project them into this sketch, linked to the model.', model)));
    const lost = sk.entities.filter((e) => e.ext && ed.lostExternal.has(e.id)).length;
    if (lost) out.push(h('div', { class: 'pm-msg error' }, $t('{0} projected entit{1} (red) lost {2} model edge and stay{3} where {4}. Delete or unlink {5}, or project the edge again.', lost, lost === 1 ? 'y' : 'ies', lost === 1 ? 'its' : 'their', lost === 1 ? 's' : '', lost === 1 ? $t('it was') : $t('they were'), lost === 1 ? 'it' : 'them')));
    return out;
  }
}

