// The results summary as a CSV file or a printable report (HTML in a new
// window, printed or saved as PDF by the browser).

import { $data, $t } from '../../i18n';
import { feaUnits } from '../../model/fea';
import { formatNumber } from '../../model/units';
import { download } from '../../platform/files';
import type { Vec3 } from '../../fea/static';
import { h } from '../../ui/dom';
import { showDialog, toast } from '../../ui/overlay';
import type { App } from '../app';
import type { FeaResult, FeaWorkspace } from './workspace';

interface Line { section: string; name: string; value: string; unit: string }

/** The summary as rows: section, quantity, value (in the part's units), unit. */
export function summaryRows(app: App, ws: FeaWorkspace, r: FeaResult): Line[] {
  const u = feaUnits(app.store.doc.units);
  const s = r.sol.summary, st = r.mesh.stats;
  const out: Line[] = [];
  const add = (section: string, name: string, value: string | number, unit = '') => out.push({ section, name, value: typeof value === 'number' ? String(Number(value.toPrecision(6))) : value, unit });
  const L = (x: number) => x / u.lengthScale, S = (x: number) => x / u.stressScale, F = (x: number) => x / u.forceScale;
  const at = (p: Vec3) => p.map((x) => formatNumber(L(x), app.store.doc.decimals)).join(' ');
  add($t('Study'), $t('Part'), app.store.doc.name);
  add($t('Study'), $t('Study'), ws.study?.name ?? '');
  add($t('Study'), $t('Type'), $t('Linear static (small displacements, linear elastic isotropic material)'));
  add($t('Study'), $t('Solved'), new Date(r.when).toISOString());
  add($t('Study'), $t('Up to date'), ws.state() === 'ok' ? 'yes' : $t('no (the part or the study changed since)'));
  add($t('Material'), $t('Name'), r.material);
  add($t('Material'), $t('Elastic modulus'), S(r.input.E), u.stress);
  add($t('Material'), $t('Poisson\'s ratio'), r.input.nu);
  add($t('Material'), $t('Yield strength'), S(r.yield), u.stress);
  add($t('Material'), $t('Tensile strength'), S(r.uts), u.stress);
  add($t('Material'), $t('Density'), r.input.density * 1e12, 'kg/m³');
  add($t('Results'), $t('Max von Mises stress'), S(s.maxVonMises.value), u.stress);
  add($t('Results'), $t('Max von Mises stress at'), at(s.maxVonMises.at), u.length);
  add($t('Results'), $t('Min factor of safety (yield / von Mises)'), s.maxVonMises.value > 0 ? r.yield / s.maxVonMises.value : $t('infinite'));
  add($t('Results'), $t('Max displacement'), L(s.maxDisplacement.value), u.length);
  add($t('Results'), $t('Max displacement at'), at(s.maxDisplacement.at), u.length);
  add($t('Results'), $t('Max principal stress'), S(s.maxP1.value), u.stress);
  add($t('Results'), $t('Min principal stress'), S(s.minP3.value), u.stress);
  add($t('Results'), $t('Max equivalent strain'), s.maxStrain.value);
  for (const w of s.warnings ?? []) add($t('Results'), $t('Note'), $data(w));
  add($t('Results'), $t('Yielding'), s.maxVonMises.value > r.yield ? $t('yes: stress above yield, the linear analysis no longer holds there') : $t('no'));
  // One quantity per row, its unit in the unit column.
  r.loadNames.forEach((n, i) => {
    const ld = r.input.loads[i];
    if (ld.kind === 'gravity') { add($t('Loads'), $t('{0} acceleration', n), Math.hypot(...ld.accel) / u.accelScale, u.accel); return; }
    if (ld.kind === 'pressure') add($t('Loads'), $t('{0} pressure', n), S(ld.value), u.stress);
    else add($t('Loads'), $t('{0} force', n), F(ld.total), u.force);
    add($t('Loads'), $t('{0} area', n), s.loadAreas[i] / u.lengthScale ** 2, `${u.length}²`);
  });
  for (const [k, v] of [['X', 0], ['Y', 1], ['Z', 2]] as const) add($t('Forces'), $t('Applied loads (sum) {0}', k), F(s.applied[v]), u.force);
  r.fixtureNames.forEach((n, i) => { for (const [k, v] of [['X', 0], ['Y', 1], ['Z', 2]] as const) add($t('Forces'), $t('Reaction {0} {1}', n, k), F(s.reactions[i][v]), u.force); });
  const total = s.reactions.reduce<Vec3>((a, x) => [a[0] + x[0], a[1] + x[1], a[2] + x[2]], [0, 0, 0]);
  const imbalance = Math.hypot(total[0] + s.applied[0], total[1] + s.applied[1], total[2] + s.applied[2]) / Math.max(Math.hypot(...s.applied), 1e-30);
  add($t('Forces'), $t('Equilibrium error (|reactions + loads| / |loads|)'), imbalance);
  add($t('Mesh'), $t('Element type'), $t('10-node quadratic tetrahedra'));
  add($t('Mesh'), $t('Element size'), L(st.size), u.length);
  add($t('Mesh'), $t('Elements'), st.elements);
  add($t('Mesh'), $t('Nodes'), st.nodes);
  add($t('Mesh'), $t('Unknowns'), s.dofs);
  add($t('Mesh'), $t('Worst element quality (mean ratio)'), st.minQuality);
  add($t('Mesh'), $t('Mean element quality'), st.meanQuality);
  add($t('Mesh'), $t('Volume against the part'), `${((st.volume / st.surfaceVolume - 1) * 100).toFixed(3)}`, '%');
  add($t('Solver'), $t('Method'), $t('Conjugate gradients, {0}', s.solver));
  add($t('Solver'), $t('Iterations'), s.iterations);
  add($t('Solver'), $t('Relative residual'), s.residual);
  add($t('Solver'), $t('Time'), (s.ms.assemble + s.ms.setup + s.ms.solve + s.ms.stress) / 1000, 's');
  return out;
}

const csvCell = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

export function summaryCsv(rows: Line[]): string {
  return [$t('Section,Quantity,Value,Unit'), ...rows.map((r) => [r.section, r.name, r.value, r.unit].map(csvCell).join(','))].join('\n') + '\n';
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function reportHtml(title: string, rows: Line[], image: string | null, caption = ''): string {
  const sections = [...new Set(rows.map((r) => r.section))];
  const body = sections.map((s) => `<h2>${esc(s)}</h2><table>${rows.filter((r) => r.section === s).map((r) => `<tr><th>${esc(r.name)}</th><td>${esc(r.value)}${r.unit ? ` ${esc(r.unit)}` : ''}</td></tr>`).join('')}</table>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
body{font:13px/1.45 system-ui,sans-serif;margin:24px;color:#111}h1{font-size:20px}h2{font-size:15px;margin:18px 0 6px;border-bottom:1px solid #ccc}
table{border-collapse:collapse;width:100%}th{text-align:left;font-weight:500;width:45%;padding:3px 8px 3px 0;color:#333}td{padding:3px 0}
img{max-width:100%;border:1px solid #ddd;margin-top:8px}figure{margin:0}figcaption{color:#333;margin-top:4px}.note{color:#555;font-size:12px;margin-top:18px}
h2{break-after:avoid}tr,figure,.note{break-inside:avoid}
</style></head><body><h1>${esc(title)}</h1>${image ? `<figure><img src="${image}" alt="${esc(caption || $t('Result plot'))}">${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>` : ''}${body}
<p class="note">Linear static analysis: small displacements, linear elastic isotropic material, no contact. Stresses at sharp inner corners and at the edges of fixed faces can grow without bound as the mesh is refined (stress singularities); judge them by the stresses a little away from such spots.</p></body></html>`;
}

export async function reportDialog(app: App, ws: FeaWorkspace, r: FeaResult) {
  const rows = summaryRows(app, ws, r);
  const name = `${app.store.doc.name || $t('Part')} - ${ws.study?.name ?? $t('Static Study')}`;
  const v = await showDialog({
    title: $t('Results Report'), signal: app.documentSignal,
    body: [h('p', {}, $t('Export the study\'s summary: material, loads, reaction forces, the largest stress and displacement, the factor of safety and the mesh.'))],
    buttons: [{ label: $t('Cancel'), value: 'cancel' }, { label: $t('Download CSV'), value: 'csv' }, { label: $t('Printable Report'), value: 'html', primary: true }],
  });
  if (v === 'csv') download(summaryCsv(rows), `${name}.csv`, 'text/csv');
  if (v === 'html') {
    const image = ws.plotting ? app.renderer.capture(1400) : null;
    const html = reportHtml(name, rows, image, image ? ws.plotCaption?.() ?? '' : '');
    const w = window.open('', '_blank');
    if (!w) { download(html, `${name}.html`, 'text/html'); toast({ kind: 'info', message: $t('The report was downloaded (the browser blocked the new window): open it and print it.') }); return; }
    w.document.write(html);
    w.document.close();
    setTimeout(() => { try { w.print(); } catch { /* the user prints it */ } }, 300);
  }
}
