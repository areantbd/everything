// Command definitions and where they appear: CommandManager tabs, menus,
// context menus and the selection quick-action toolbar.

import { $data, $t } from '../i18n';
import type { Feature, Id, SkDimension } from '../model/types';
import { isDimension } from '../model/types';
import { consumedSketches } from '../model/features';
import { VIEWS, type ViewName } from '../render/camera';
import type { DisplayStyle } from '../render/renderer';
import { UNIT_SYSTEMS } from '../model/units';
import { setThemeChoice, getThemeChoice } from '../platform/theme';
import type { MenuItem } from '../ui/menu';
import { toast } from '../ui/overlay';
import { REPO_URL, type RibbonTab } from './shell';
import type { App, AppHooks } from './app';
import type { Command } from './commands';
import { panelFor, startFeature } from './panels';
import { isSurfaceFeature } from '../model/surfaces';
import { surfaceCommands, surfacePanelFor } from './surface-panels';
import { hideable, surfaceHideItem } from './surface-display';
import { WELDMENTS_TAB, weldmentCommands, weldmentPanelFor } from './weldment-panels';
import { SketchPanel } from './sketch/panel';
import {
  MeasurePanel, OffsetPanel, SectionPanel, aboutDialog, convertEntities, equationsDialog, massPropertiesDialog, materialDialog,
  mirrorSketchEntities, optionsDialog, propertiesDialog, shortcutsDialog,
} from './dialogs';
import type { FileOps } from './fileops';
import { languageMenu } from './language';
import { shareDialog } from './share';
import { PropertyPanel, section } from './pm';
import type { SketchEditor, SkTool } from './sketch/editor';
import {
  centerArcTool, circleTool, dimensionTool, extendTool, lineTool, perimeterCircleTool, pointTool, polygonTool, rectangleTool,
  sketchFilletTool, slotTool, splineTool, tangentArcTool, threePointArcTool, trimTool,
} from './sketch/tools';
import { h } from '../ui/dom';
import type { PlaneRef } from '../model/types';
import { facePlaneRef } from './selection';
import { RELATION_LABELS } from '../sketch/ops';
import { CONSTRAINTS, CONSTRAINT_HINTS, runConstraint } from './sketch/constrain';
import { SHEET_METAL_TAB, sheetMetalCommands } from './sheetmetal-panels';
import { drawingCommands } from './drawing-commands';

const SKETCH_TOOLS: Record<string, { label: string; shortcut?: string; desc: string; make: (ed: SketchEditor) => SkTool }> = {
  line: { label: $t('Line'), shortcut: 'L', desc: $t('Sketch straight lines.'), make: (ed) => lineTool(ed) },
  centerline: { label: $t('Centerline'), desc: $t('Sketch construction lines used as axes and for symmetry.'), make: (ed) => lineTool(ed, true) },
  rectangle: { label: $t('Corner Rectangle'), shortcut: 'R', desc: $t('Sketch a rectangle from two corners.'), make: (ed) => rectangleTool(ed) },
  centerRectangle: { label: $t('Center Rectangle'), desc: $t('Sketch a rectangle from its centre.'), make: (ed) => rectangleTool(ed, true) },
  circle: { label: $t('Circle'), shortcut: 'C', desc: $t('Sketch a circle from its centre and radius.'), make: (ed) => circleTool(ed) },
  perimeterCircle: { label: $t('Perimeter Circle'), desc: $t('Sketch a circle through three points.'), make: (ed) => perimeterCircleTool(ed) },
  centerArc: { label: $t('Centerpoint Arc'), desc: $t('Sketch an arc from its centre, start and end.'), make: (ed) => centerArcTool(ed) },
  tangentArc: { label: $t('Tangent Arc'), shortcut: 'A', desc: $t('Sketch an arc tangent to the end of a line or arc. Press A while drawing lines to carry on from the last point.'), make: (ed) => tangentArcTool(ed, ed.tool?.chainEnd?.()) },
  arc3: { label: $t('3 Point Arc'), desc: $t('Sketch an arc through its ends and a point on it.'), make: (ed) => threePointArcTool(ed) },
  polygon: { label: $t('Polygon'), desc: $t('Sketch a regular polygon.'), make: (ed) => polygonTool(ed) },
  slot: { label: $t('Straight Slot'), desc: $t('Sketch a slot with rounded ends.'), make: (ed) => slotTool(ed) },
  spline: { label: $t('Spline'), desc: $t('Sketch a smooth curve through points.'), make: (ed) => splineTool(ed) },
  point: { label: $t('Point'), desc: $t('Sketch points, for example to place holes.'), make: (ed) => pointTool(ed) },
  smartDimension: { label: $t('Smart Dimension'), shortcut: 'D', desc: $t('Add a dimension; its type depends on what you select and where you place it.'), make: (ed) => dimensionTool(ed) },
  sketchFillet: { label: $t('Sketch Fillet'), desc: $t('Round the corner between two lines or arcs.'), make: (ed) => sketchFilletTool(ed) },
  trim: { label: $t('Trim Entities'), shortcut: 'T', desc: $t('Remove parts of curves up to their intersections.'), make: (ed) => trimTool(ed) },
  extend: { label: $t('Extend Entities'), desc: $t('Extend a line to the next curve.'), make: (ed) => extendTool(ed) },
};

export function registerCommands(app: App, files: FileOps) {
  const c = app.commands;
  const inSketch = () => !!app.sketchEditor;
  const noModes = () => !app.panel;
  const hasBody = () => !!app.bbox;
  // Commands that act on the 3D view, hidden while the drawing sheet is shown.
  const in3d = () => !app.inDrawing;
  // A feature panel holds a copy of its feature: OK after a Redo would write
  // that copy back over the redone change, so the panel is cancelled first.
  // While the assistant changes the part, its changes become one undo step at the end: a step
  // undone or redone meanwhile would split that, and pull the part from under the reply.
  const historyFree = () => {
    const busy = app.historyBusy();
    if (busy) toast({ kind: 'info', message: busy });
    return !busy;
  };
  const redo = () => { if (!historyFree()) return; if (app.panel?.preview()) void app.closePanel(false); app.store.redo(); };
  const feature = (type: Feature['type'], label: string, iconName: string, desc: string, opts: { cut?: boolean; needsBody?: boolean; shortcut?: string; keywords?: string } = {}): Command => ({
    id: opts.cut ? `${type}Cut` : type,
    label,
    icon: iconName,
    description: desc,
    shortcut: opts.shortcut,
    keywords: opts.keywords,
    enabled: () => !opts.needsBody || hasBody(),
    run: () => {
      if (app.sketchEditor) {
        // Finish the sketch first; it becomes the profile.
        const id = app.sketchEditor.sketchId;
        app.exitSketch(true);
        app.selection.set([{ kind: 'feature', id }]);
      }
      const needsSketch = (type === 'extrude' || type === 'revolve') && !hasUsableSketch(app);
      if (needsSketch) {
        // No profile yet: sketch first, then continue with this command.
        app.pendingAfterSketch = opts.cut ? `${type}Cut` : type;
        void c.run('sketch');
        return;
      }
      const p = startFeature(app, type, { cut: opts.cut });
      if (p) void app.openPanel(p);
    },
  });

  const view = (name: ViewName, label: string, iconName: string, shortcut?: string): Command => ({
    id: `view${name[0].toUpperCase()}${name.slice(1)}`, label, icon: iconName, shortcut, keywords: 'view orientation standard',
    enabled: in3d,
    run: () => app.viewport.setView(name),
  });

  const style = (s: DisplayStyle, label: string, iconName: string): Command => ({
    id: `style:${s}`, label, icon: iconName, keywords: 'display style render',
    checked: () => app.renderer.displayStyle === s,
    enabled: in3d,
    run: () => { app.renderer.displayStyle = s; app.renderer.requestRender(); c.changed(); },
  });

  const toggle = (id: string, label: string, get: () => boolean, set: (v: boolean) => void, desc?: string): Command => ({
    id, label, description: desc, keywords: 'show hide visibility',
    checked: get,
    run: () => { set(!get()); app.saveSettings(); },
  });

  const tool = (id: string): Command => {
    const t = SKETCH_TOOLS[id];
    return {
      id: `tool:${id}`, label: t.label, icon: id === 'smartDimension' ? 'smartDimension' : id, shortcut: t.shortcut, description: t.desc, keywords: 'sketch draw',
      checked: () => app.sketchEditor?.tool?.id === id || (id === 'line' && app.sketchEditor?.tool?.id === 'line'),
      enabled: () => true,
      run: () => {
        if (!app.sketchEditor) {
          // Start a sketch first, then pick the tool.
          pendingTool = id;
          void c.run('sketch');
          return;
        }
        if (app.panel) void app.closePanel(false);
        const ed = app.sketchEditor;
        if (ed.tool?.id === id) { ed.setTool(null); return; }
        ed.setTool(t.make(ed));
      },
    };
  };
  let pendingTool: string | null = null;

  c.register(
    // ---- file ----
    { id: 'new', label: $t('New'), icon: 'new', shortcut: 'Control+N', description: $t('Start a new part.'), run: () => files.newPart() },
    { id: 'open', label: $t('Open...'), icon: 'open', shortcut: 'Ctrl+O', description: $t('Open a saved part.'), run: () => files.open() },
    { id: 'openDevice', label: $t('Open from Device...'), icon: 'upload', description: $t('Open a part file, or a STEP, IGES or SolidWorks file, from this device.'), run: () => files.openFromDevice() },
    { id: 'save', label: $t('Save'), icon: 'save', shortcut: 'Ctrl+S', description: $t('Save the part.'), run: () => { void files.save(); } },
    { id: 'saveAs', label: $t('Save As...'), icon: 'save', shortcut: 'Ctrl+Shift+S', run: () => files.saveAs() },
    { id: 'downloadPart', label: $t('Download Part File'), icon: 'download', description: $t('Download the part file to this device.'), run: () => files.exportAs('part') },
    { id: 'exportStep', label: $t('Export STEP...'), icon: 'export', keywords: 'stp export cad', description: $t('Export the solid as a STEP file.'), enabled: hasBody, run: () => files.exportAs('step') },
    { id: 'exportIges', label: $t('Export IGES...'), icon: 'export', keywords: 'igs iges export cad surfaces', description: $t('Export the solid as an IGES file (trimmed NURBS surfaces).'), enabled: hasBody, run: () => files.exportAs('iges') },
    { id: 'exportStl', label: $t('Export STL...'), icon: 'export', keywords: '3d print mesh', description: $t('Export the solid as an STL mesh for 3D printing.'), enabled: hasBody, run: () => files.exportAs('stl') },
    { id: 'importStep', label: $t('Import...'), icon: 'import', keywords: 'stp step igs iges sldprt solidworks import', description: $t('Insert a STEP or IGES file, or a SolidWorks part, as a solid body.'), run: () => files.importStep() },
    { id: 'rename', label: $t('Rename Part...'), icon: 'edit', run: () => files.rename() },
    {
      id: 'assistant', label: $t('Assistant'), icon: 'assistant', shortcut: 'Ctrl+J', keywords: 'ai chat copilot design help agent claude',
      description: $t('Design and change the part by describing what you want.'),
      checked: () => app.taskPaneOpen() === 'assistant', run: () => app.toggleTaskPane('assistant'),
    },
    { id: 'share', label: $t('Share...'), icon: 'share', keywords: 'collaborate invite team access', description: $t('Let other Puter users view or edit this part.'), run: () => shareDialog(app, files) },
    { id: 'properties', label: $t('Part Properties...'), icon: 'part', keywords: 'units decimals', description: $t('Name, units and precision.'), run: () => propertiesDialog(app, (name) => files.rename(name)) },
    // ---- edit ----
    {
      id: 'undo', label: $t('Undo'), icon: 'undo', shortcut: 'Ctrl+Z', enabled: () => app.canUndo,
      run: () => { if (!historyFree()) return; if (app.panel) void app.closePanel(false); app.store.undo(); },
    },
    { id: 'redo', label: $t('Redo'), icon: 'redo', shortcut: 'Ctrl+Y', enabled: () => app.store.canRedo, run: () => redo() },
    { id: 'redo2', label: $t('Redo'), hidden: true, shortcut: 'Ctrl+Shift+Z', enabled: () => app.store.canRedo, run: () => redo() },
    { id: 'rebuild', label: $t('Rebuild'), icon: 'rebuild', shortcut: 'Ctrl+B', description: $t('Rebuild the model.'), run: () => app.requestRebuild(true) },
    { id: 'forceRebuild', label: $t('Force Rebuild'), icon: 'rebuild', shortcut: 'Control+Q', description: $t('Rebuild every feature from scratch.'), run: () => { app.forceRebuild(); } },
    {
      // A command whose mode is still on (the sketch tool in use, the open
      // sketch, a section view) is in effect already: running it again would
      // turn it off, dropping what a tool was drawing or leaving the sketch.
      id: 'repeat', label: $t('Repeat Last Command'), shortcut: 'Enter', hidden: true,
      enabled: () => !!c.lastRun && !app.panel && !c.isChecked(c.lastRun),
      run: () => { if (c.lastRun) c.run(c.lastRun); },
    },
    {
      id: 'delete', label: $t('Delete'), icon: 'trash', shortcut: 'Delete',
      enabled: () => app.selection.items.some((x) => x.kind === 'feature' || x.kind.startsWith('sk')),
      run: () => { if (!app.sketchEditor?.deleteSelection()) void app.deleteFeatures(app.selection.ofKind('feature').map((x) => x.id)); },
    },
    {
      id: 'editFeature', label: $t('Edit Feature'), icon: 'edit', enabled: () => !!selectedFeature(app),
      run: () => { const f = selectedFeature(app); if (f) app.editFeature(f.id); },
    },
    {
      id: 'suppress', label: $t('Suppress'), icon: 'eyeOff', enabled: () => !!selectedFeature(app),
      run: () => app.toggleSuppress(selectedFeatureIds(app), true),
    },
    {
      id: 'unsuppress', label: $t('Unsuppress'), icon: 'eye', enabled: () => !!selectedFeature(app)?.suppressed,
      run: () => app.toggleSuppress(selectedFeatureIds(app), false),
    },
    { id: 'rollToEnd', label: $t('Roll to End'), icon: 'downToLine', enabled: () => app.store.doc.rollback != null, run: () => app.setRollback(null) },
    { id: 'material', label: $t('Edit Material...'), icon: 'material', keywords: 'density steel aluminum', run: () => materialDialog(app) },
    { id: 'appearance', label: $t('Appearance...'), icon: 'appearance', keywords: 'color colour', run: () => app.openTaskPane('appearance') },
    { id: 'equations', label: $t('Equations...'), icon: 'equations', keywords: 'variables parameters global', description: $t('Global variables and equations that drive dimensions.'), run: () => equationsDialog(app) },
    { id: 'options', label: $t('Options...'), icon: 'settings', keywords: 'settings preferences theme', run: () => optionsDialog(app) },
    // ---- sketch ----
    {
      id: 'sketch', label: $t('Sketch'), icon: 'sketch', description: $t('Create a new sketch on a plane or planar face, or edit the selected sketch.'),
      checked: inSketch,
      run: () => {
        if (app.sketchEditor) { app.exitSketch(true); return; }
        const sel = app.selection.items[0];
        if (sel?.kind === 'feature' && app.store.feature(sel.id)?.type === 'sketch') { app.editSketch(sel.id); return; }
        const ref = app.selectedPlaneRef();
        const after = () => { if (pendingTool && app.sketchEditor) { const t = pendingTool; pendingTool = null; c.run(`tool:${t}`); } };
        if (ref) { app.startSketchOn(ref); after(); return; }
        void app.openPanel(app.hooks.planePickPanel((r) => { app.startSketchOn(r); after(); }));
      },
    },
    { id: 'exitSketch', label: $t('Exit Sketch'), icon: 'sketch', enabled: inSketch, run: () => app.exitSketch(true) },
    ...Object.keys(SKETCH_TOOLS).map(tool),
    { id: 'offset', label: $t('Offset Entities'), icon: 'offset', description: $t('Copy selected sketch curves at a distance.'), enabled: inSketch, run: () => { void app.openPanel(new OffsetPanel(app)); } },
    { id: 'mirrorEntities', label: $t('Mirror Entities'), icon: 'mirrorEntities', description: $t('Mirror selected sketch entities about a line.'), enabled: inSketch, run: () => mirrorSketchEntities(app) },
    {
      id: 'convertEntities', label: $t('Convert Entities'), icon: 'convertEntities', keywords: 'project projection external geometry use reference model edge vertex link',
      description: $t('Project model edges, faces or vertices into the sketch. The projected geometry stays linked to the model and follows it when it changes.'),
      enabled: inSketch, checked: () => app.sketchEditor?.tool?.id === 'convertEntities', run: () => convertEntities(app),
    },
    { id: 'selectAll', label: $t('Select All'), icon: 'select', shortcut: 'Ctrl+A', releaseShortcut: true, description: $t('Select all the geometry of the sketch being edited.'), enabled: inSketch, run: () => app.sketchEditor?.selectAll() },
    { id: 'construction', label: $t('Construction Geometry'), icon: 'construction', shortcut: 'Q', description: $t('Toggle selected sketch entities between normal and construction geometry.'), enabled: inSketch, run: () => app.sketchEditor?.toggleConstruction() },
    {
      id: 'addRelation', label: $t('Add Constraint'), icon: 'relation', keywords: 'relation constrain geometric', description: $t('Add geometric constraints between selected sketch entities.'), enabled: inSketch,
      run: () => { app.sketchEditor?.setTool(null); app.refreshSketchPanel(); app.setStatus($t('Select geometry; the constraints that fit appear in the PropertyManager. Or pick a constraint in the Constrain group of the Sketch tab.')); },
    },
    ...CONSTRAINTS.map((t): Command => ({
      id: `constraint:${t}`, label: $data(RELATION_LABELS[t]), icon: `rel:${t}`, keywords: 'constraint constrain relation sketch geometric', description: CONSTRAINT_HINTS[t],
      enabled: inSketch, checked: () => app.sketchEditor?.tool?.id === `constraint:${t}`,
      run: () => {
        if (!app.sketchEditor) return;
        if (app.panel) void app.closePanel(false);
        runConstraint(app.sketchEditor, t);
      },
    })),
    // ---- features ----
    feature('extrude', $t('Extruded Boss'), 'extrude', $t('Extrude a sketch to add material.'), { shortcut: 'E', keywords: 'extrusion pad boss' }),
    feature('revolve', $t('Revolved Boss'), 'revolve', $t('Revolve a sketch around an axis to add material.'), { keywords: 'revolution lathe' }),
    feature('extrude', $t('Extruded Cut'), 'extrudeCut', $t('Extrude a sketch to remove material.'), { cut: true, needsBody: true, keywords: 'pocket cut' }),
    feature('revolve', $t('Revolved Cut'), 'revolveCut', $t('Revolve a sketch to remove material.'), { cut: true, needsBody: true }),
    feature('sweep', $t('Swept Boss'), 'sweep', $t('Sweep a profile along a path.'), { keywords: 'pipe' }),
    feature('sweep', $t('Swept Cut'), 'sweep', $t('Sweep a profile along a path to remove material.'), { cut: true, needsBody: true }),
    feature('loft', $t('Lofted Boss'), 'loft', $t('Blend between two or more profiles.'), { keywords: 'blend' }),
    feature('loft', $t('Lofted Cut'), 'loft', $t('Blend between profiles to remove material.'), { cut: true, needsBody: true }),
    feature('fillet', $t('Fillet'), 'fillet', $t('Round selected edges.'), { needsBody: true, keywords: 'round radius blend' }),
    feature('chamfer', $t('Chamfer'), 'chamfer', $t('Bevel selected edges.'), { needsBody: true, keywords: 'bevel' }),
    feature('shell', $t('Shell'), 'shell', $t('Hollow out the part, optionally removing faces.'), { needsBody: true, keywords: 'hollow thickness' }),
    feature('hole', $t('Hole'), 'hole', $t('Simple, counterbored or countersunk holes on a face.'), { needsBody: true, keywords: 'drill counterbore countersink' }),
    feature('draft', $t('Draft'), 'draft', $t('Taper faces relative to a neutral plane.'), { needsBody: true, keywords: 'taper mould' }),
    feature('linearPattern', $t('Linear Pattern'), 'linearPattern', $t('Repeat features along one or two directions.'), { needsBody: true, keywords: 'array repeat' }),
    feature('circularPattern', $t('Circular Pattern'), 'circularPattern', $t('Repeat features around an axis.'), { needsBody: true, keywords: 'polar array' }),
    feature('mirror', $t('Mirror'), 'mirror', $t('Mirror features or the body about a plane.'), { needsBody: true, keywords: 'symmetry' }),
    feature('plane', $t('Plane'), 'plane', $t('Create a reference plane offset from a plane or face.'), { keywords: 'reference geometry datum' }),
    // ---- sheet metal ----
    ...sheetMetalCommands(app),
    // ---- evaluate ----
    { id: 'measure', label: $t('Measure'), icon: 'measure', keywords: 'distance length angle area', description: $t('Measure distances, lengths, angles and areas.'), enabled: () => hasBody() && in3d(), run: () => { void app.openPanel(new MeasurePanel(app)); } },
    { id: 'massProperties', label: $t('Mass Properties'), icon: 'massProperties', keywords: 'volume weight inertia center of mass', description: $t('Volume, mass, centre of mass and inertia.'), enabled: hasBody, run: () => massPropertiesDialog(app) },
    {
      id: 'sectionView', label: $t('Section View'), icon: 'sectionView', keywords: 'cut clip', description: $t('Show the part cut by a plane.'),
      checked: () => !!app.renderer.section,
      enabled: in3d,
      run: () => {
        if (app.renderer.section && !(app.panel instanceof SectionPanel)) { app.renderer.section = null; app.renderer.requestRender(); c.changed(); return; }
        void app.openPanel(new SectionPanel(app));
      },
    },
    // ---- view ----
    { id: 'zoomFit', label: $t('Zoom to Fit'), icon: 'zoomFit', shortcut: 'F', run: () => (app.inDrawing ? app.drawing.fit() : app.viewport.zoomToFit()) },
    // ---- drawing ----
    { id: 'openDrawing', label: $t('Make Drawing'), icon: 'makeDrawing', keywords: 'drawing sheet 2d views print pdf drafting engineering drawing orthographic', description: $t('Open the 2D drawing of this part: standard views, sections, details and dimensions, exported to PDF, SVG or DXF.'), enabled: () => hasBody() || !!app.store.doc.drawing, run: () => app.openDrawing() },
    { id: 'backToModel', label: $t('Back to Model'), icon: 'part', enabled: () => app.inDrawing, run: () => app.closeDrawing() },
    { id: 'drawing:arrange', label: $t('Standard Views'), icon: 'viewOrientation', description: $t('Arrange front, top, right and isometric views at a fitting scale.'), enabled: () => app.inDrawing && hasBody(), run: () => void app.drawing.arrange() },
    ...(['front', 'top', 'right', 'left', 'back', 'bottom', 'isometric'] as const).map((k): Command => ({
      id: `drawing:add:${k}`, label: $t(`${k[0].toUpperCase()}${k.slice(1)} View`), icon: k === 'isometric' ? 'viewIso' : `view${k[0].toUpperCase()}${k.slice(1)}`, enabled: () => app.inDrawing && hasBody(), run: () => app.drawing.addView(k),
    })),
    { id: 'drawing:pdf', label: $t('Export PDF'), icon: 'download', keywords: 'print drawing', enabled: () => !!app.store.doc.drawing && app.inDrawing, run: () => app.drawing.exportPdf() },
    { id: 'drawing:svg', label: $t('Export SVG'), icon: 'download', enabled: () => !!app.store.doc.drawing && app.inDrawing, run: () => app.drawing.exportSvg() },
    { id: 'drawing:dxf', label: $t('Export DXF'), icon: 'download', keywords: 'drawing autocad cad 2d', description: $t('Save the drawing sheet as a DXF file for 2D CAD programs.'), enabled: () => !!app.store.doc.drawing && app.inDrawing, run: () => app.drawing.exportDxf() },
    ...([
      ['projected', 'drawingProjected', $t('Projected View'), $t('Add a view projected from a view of the drawing, aligned with it.'), 'orthographic drawing'],
      ['section', 'drawingSection', $t('Section View'), $t('Cut a view of the drawing along a line and show the cut face hatched.'), 'drawing cut hatch cutting plane'],
      ['detail', 'drawingDetail', $t('Detail View'), $t('Show a circle of a view of the drawing magnified.'), 'drawing zoom magnify enlarge'],
      ['auxiliary', 'drawingAuxiliary', $t('Auxiliary View'), $t('Add a view looking square to an inclined edge of a view.'), 'drawing inclined'],
      ['dimension', 'smartDimension', $t('Smart Dimension'), $t('Dimension edges, circles and points of the drawing views: distances, radii, diameters and angles.'), 'drawing dimension measure annotate'],
      ['centerMark', 'drawingCenterMark', $t('Center Mark'), $t('Mark the centre of a circle or arc in a drawing view.'), 'drawing annotate centre'],
      ['centerline', 'centerline', $t('Centerline'), $t('Draw a centerline between two parallel edges in a drawing view.'), 'drawing annotate axis'],
      ['note', 'text', $t('Note'), $t('Add text to the drawing sheet, with an optional leader arrow.'), 'drawing annotate text label leader'],
      ['holeCallout', 'drawingHoleCallout', $t('Hole Callout'), $t('Label a hole with its size, depth and counterbore or countersink.'), 'drawing annotate hole diameter thread'],
    ] as const).map(([k, ic, label, description, keywords]): Command => ({
      id: `drawing:${k}`, label, icon: ic, description, keywords,
      enabled: () => app.inDrawing && hasBody() && !!app.store.doc.drawing?.views.length,
      checked: () => app.inDrawing && app.drawing.tool?.kind === k,
      run: () => app.drawing.startTool(k),
    })),
    ...drawingCommands(app),
    { id: 'zoomIn', label: $t('Zoom In'), icon: 'zoomIn', shortcut: 'Shift+Z', run: () => (app.inDrawing ? app.drawing.zoomBy(1.25) : app.viewport.zoomBy(0.8)) },
    { id: 'zoomOut', label: $t('Zoom Out'), icon: 'zoomOut', shortcut: 'Z', run: () => (app.inDrawing ? app.drawing.zoomBy(0.8) : app.viewport.zoomBy(1.25)) },
    // No shortcut: Ctrl+Shift+Z is Redo.
    { id: 'previousView', label: $t('Previous View'), icon: 'previousView', enabled: in3d, run: () => app.viewport.previousView() },
    view('front', $t('Front'), 'viewFront', 'Ctrl+1'),
    view('back', $t('Back'), 'viewBack', 'Ctrl+2'),
    view('left', $t('Left'), 'viewLeft', 'Ctrl+3'),
    view('right', $t('Right'), 'viewRight', 'Ctrl+4'),
    view('top', $t('Top'), 'viewTop', 'Ctrl+5'),
    view('bottom', $t('Bottom'), 'viewBottom', 'Ctrl+6'),
    view('isometric', $t('Isometric'), 'viewIso', 'Ctrl+7'),
    view('trimetric', $t('Trimetric'), 'viewIso'),
    view('dimetric', $t('Dimetric'), 'viewIso'),
    {
      id: 'normalTo', label: $t('Normal To'), icon: 'normalTo', shortcut: 'Ctrl+8', description: $t('Look straight at the selected plane, face or the sketch plane.'),
      enabled: in3d,
      run: () => {
        const ref = app.selectedPlaneRef();
        const fr = ref ? app.frameOfPlane(ref) : app.sketchEditor?.frame ?? null;
        if (fr) app.viewport.normalTo(fr);
        else app.setStatus($t('Select a plane or planar face first.'), true);
      },
    },
    { id: 'viewOrientation', label: $t('View Orientation'), icon: 'viewOrientation', shortcut: 'Space', enabled: in3d, run: () => app.openViewMenu() },
    { id: 'displayStyle', label: $t('Display Style'), icon: 'shadedEdges', enabled: in3d, run: () => app.cycleDisplayStyle() },
    { id: 'toggleVisibility', label: $t('Hide/Show Items'), icon: 'eye', enabled: in3d, run: () => app.openVisibilityMenu() },
    style('shadedEdges', $t('Shaded With Edges'), 'shadedEdges'),
    style('shaded', $t('Shaded'), 'shaded'),
    style('hiddenRemoved', $t('Hidden Lines Removed'), 'hiddenRemoved'),
    style('hiddenVisible', $t('Hidden Lines Visible'), 'hiddenVisible'),
    style('wireframe', $t('Wireframe'), 'wireframe'),
    {
      id: 'perspective', label: $t('Perspective'), icon: 'perspective', checked: () => !app.renderer.camera.ortho,
      enabled: in3d,
      run: () => { app.viewport.togglePerspective(); c.changed(); },
    },
    toggle('showPlanes', $t('Planes'), () => app.viewport.showPlanes, (v) => app.changeSettings({ showPlanes: v })),
    toggle('showOrigin', $t('Origins'), () => app.viewport.showOrigin, (v) => app.changeSettings({ showOrigin: v })),
    toggle('showSketches', $t('Sketches'), () => app.viewport.showSketches, (v) => app.changeSettings({ showSketches: v })),
    toggle('showRelations', $t('Sketch Constraints'), () => app.settings.showRelations, (v) => app.changeSettings({ showRelations: v })),
    toggle('showDimensions', $t('Sketch Dimensions'), () => app.settings.showDimensions, (v) => app.changeSettings({ showDimensions: v })),
    { id: 'theme:system', label: $t('System Theme'), icon: 'system', checked: () => getThemeChoice() === 'system', run: () => { setThemeChoice('system'); c.changed(); } },
    { id: 'theme:light', label: $t('Light Theme'), icon: 'light', checked: () => getThemeChoice() === 'light', run: () => { setThemeChoice('light'); c.changed(); } },
    { id: 'theme:dark', label: $t('Dark Theme'), icon: 'dark', checked: () => getThemeChoice() === 'dark', run: () => { setThemeChoice('dark'); c.changed(); } },
    { id: 'toggleTree', label: $t('Design Tree'), icon: 'panelLeft', run: () => app.showDesignTree() },
    { id: 'shortcutBar', label: $t('Shortcut Bar'), icon: 'more', shortcut: 'S', description: $t('Show the most used commands at the cursor.'), run: () => app.openShortcutBar() },
    // ---- help ----
    { id: 'shortcuts', label: $t('Keyboard Shortcuts'), icon: 'keyboard', shortcut: 'Shift+?', run: () => shortcutsDialog(app) },
    { id: 'shortcutsF1', label: $t('Keyboard Shortcuts'), hidden: true, shortcut: 'F1', run: () => shortcutsDialog(app) },
    { id: 'github', label: $t('Source Code on GitHub'), icon: 'github', run: () => { window.open(REPO_URL, '_blank', 'noopener'); } },
    { id: 'about', label: $t('About Parametric'), icon: 'info', run: () => aboutDialog() },
    // ---- surfaces ----
    ...surfaceCommands(app),
    // ---- weldments ----
    ...weldmentCommands(app),
  );
  void noModes;
  void VIEWS;
}

function hasUsableSketch(app: App): boolean {
  const sel = app.selection.items[0];
  if (sel?.kind === 'feature' && app.store.feature(sel.id)?.type === 'sketch') return true;
  const doc = app.store.doc;
  const used = new Set(doc.features.flatMap((f) => (f.type === 'extrude' || f.type === 'revolve' || f.type === 'hole' ? [f.sketch] : [])));
  return doc.features.slice(0, app.store.builtCount).some((f) => f.type === 'sketch' && !used.has(f.id) && f.entities.length > 0);
}

function selectedFeature(app: App): Feature | undefined {
  const it = app.selection.items.find((x) => x.kind === 'feature') as { id: Id } | undefined;
  if (it) return app.store.feature(it.id);
  const face = app.selection.items.find((x) => x.kind === 'face') as { index: number } | undefined;
  if (face) return app.store.feature(app.faces[face.index]?.feature ?? '');
  return undefined;
}

/** The features Suppress acts on: the selected features, else those that made the selected faces. */
function selectedFeatureIds(app: App): Id[] {
  const ids = app.selection.ofKind('feature').map((x) => x.id);
  if (ids.length) return ids;
  return [...new Set(app.selection.ofKind('face').map((x) => app.faces[x.index]?.feature).filter((x): x is Id => !!x))];
}

// ---------- layout ----------

export const RIBBON: RibbonTab[] = [
  {
    id: 'features', label: $t('Features'),
    groups: [
      [{ cmd: 'extrude' }, { cmd: 'revolve' }, { stack: [{ cmd: 'sweep' }, { cmd: 'loft' }] }],
      [{ cmd: 'extrudeCut' }, { cmd: 'revolveCut' }, { stack: [{ cmd: 'sweepCut' }, { cmd: 'loftCut' }] }],
      [{ cmd: 'hole' }, { cmd: 'fillet', menu: ['fillet', 'chamfer'] }, { cmd: 'linearPattern', menu: ['linearPattern', 'circularPattern', 'mirror'] }],
      [{ stack: [{ cmd: 'chamfer' }, { cmd: 'shell' }, { cmd: 'draft' }] }, { stack: [{ cmd: 'circularPattern' }, { cmd: 'mirror' }] }],
      [{ cmd: 'plane' }, { cmd: 'importStep' }],
    ],
  },
  {
    id: 'sketch', label: $t('Sketch'),
    groups: [
      [{ cmd: 'sketch' }],
      [
        { stack: [{ cmd: 'tool:line' }, { cmd: 'tool:centerline' }, { cmd: 'tool:point' }] },
        { stack: [{ cmd: 'tool:rectangle' }, { cmd: 'tool:centerRectangle' }, { cmd: 'tool:polygon' }] },
        { stack: [{ cmd: 'tool:circle' }, { cmd: 'tool:perimeterCircle' }, { cmd: 'tool:slot' }] },
        { stack: [{ cmd: 'tool:centerArc' }, { cmd: 'tool:tangentArc' }, { cmd: 'tool:arc3' }] },
        { stack: [{ cmd: 'tool:spline' }, { cmd: 'tool:sketchFillet' }] },
      ],
      [{ stack: [{ cmd: 'tool:trim' }, { cmd: 'tool:extend' }, { cmd: 'offset' }] }, { stack: [{ cmd: 'mirrorEntities' }, { cmd: 'convertEntities' }, { cmd: 'construction' }] }],
      [
        { cmd: 'tool:smartDimension' },
        { stack: [{ cmd: 'constraint:coincident' }, { cmd: 'constraint:horizontal' }, { cmd: 'constraint:vertical' }] },
        { stack: [{ cmd: 'constraint:parallel' }, { cmd: 'constraint:perpendicular' }, { cmd: 'constraint:tangent' }] },
        { stack: [{ cmd: 'constraint:equal' }, { cmd: 'constraint:concentric' }, { cmd: 'constraint:midpoint' }] },
        { stack: [{ cmd: 'constraint:collinear' }, { cmd: 'constraint:symmetric' }, { cmd: 'constraint:fix' }] },
      ],
    ],
    labels: [$t('Sketch'), $t('Draw'), $t('Modify'), $t('Constrain')],
  },
  {
    id: 'evaluate', label: $t('Evaluate'),
    groups: [[{ cmd: 'measure' }, { cmd: 'massProperties' }, { cmd: 'sectionView' }], [{ cmd: 'equations' }, { cmd: 'material' }]],
  },
  SHEET_METAL_TAB,
  {
    id: 'surfaces', label: $t('Surfaces'),
    groups: [
      [{ cmd: 'surfaceExtrude' }, { cmd: 'surfaceRevolve' }, { stack: [{ cmd: 'surfaceSweep' }, { cmd: 'surfaceLoft' }, { cmd: 'surfacePlanar' }] }],
      [{ stack: [{ cmd: 'surfaceOffset' }, { cmd: 'surfaceFill' }, { cmd: 'surfaceKnit' }] }, { stack: [{ cmd: 'surfaceTrim' }, { cmd: 'surfaceExtend' }, { cmd: 'deleteFace' }] }],
      [{ cmd: 'thicken' }, { stack: [{ cmd: 'thickenCut' }, { cmd: 'surfaceCut' }] }],
    ],
  },
  WELDMENTS_TAB,
  {
    // Shown in the model too (with Make Drawing first), so the drawing is found from the ribbon.
    id: 'drawing', label: $t('Drafting'),
    groups: [
      [{ cmd: 'openDrawing' }, { cmd: 'drawing:arrange' }],
      [{ stack: [{ cmd: 'drawing:add:front' }, { cmd: 'drawing:add:top' }, { cmd: 'drawing:add:right' }] }, { stack: [{ cmd: 'drawing:add:isometric' }, { cmd: 'drawing:add:left' }, { cmd: 'drawing:add:back' }] }],
      [{ cmd: 'drawing:projected' }, { cmd: 'drawing:section' }, { stack: [{ cmd: 'drawing:detail' }, { cmd: 'drawing:auxiliary' }, { cmd: 'drawing:flat' }] }],
      [{ cmd: 'drawing:pdf' }, { stack: [{ cmd: 'drawing:svg' }, { cmd: 'drawing:dxf' }] }],
      [{ cmd: 'zoomFit' }, { cmd: 'backToModel' }],
    ],
    labels: [$t('Drawing'), $t('Model Views'), $t('Views'), $t('Export'), ''],
  },
  {
    // Only in the drawing.
    id: 'annotation', label: $t('Annotation'),
    groups: [
      [{ cmd: 'drawing:dimension' }],
      [{ stack: [{ cmd: 'drawing:centerMark' }, { cmd: 'drawing:centerline' }] }, { stack: [{ cmd: 'drawing:note' }, { cmd: 'drawing:holeCallout' }] }],
      [{ stack: [{ cmd: 'drawing:balloon' }, { cmd: 'drawing:autoBalloon' }] }, { stack: [{ cmd: 'drawing:bom' }, { cmd: 'drawing:cutList' }] }],
      [{ cmd: 'drawing:pdf' }, { cmd: 'backToModel' }],
    ],
  },
  {
    id: 'view', label: $t('View'),
    groups: [
      [{ cmd: 'zoomFit' }, { cmd: 'normalTo' }],
      [{ stack: [{ cmd: 'viewFront' }, { cmd: 'viewTop' }, { cmd: 'viewRight' }] }, { stack: [{ cmd: 'viewBack' }, { cmd: 'viewBottom' }, { cmd: 'viewLeft' }] }, { cmd: 'viewIsometric' }],
      [{ stack: [{ cmd: 'style:shadedEdges' }, { cmd: 'style:shaded' }, { cmd: 'style:wireframe' }] }, { stack: [{ cmd: 'style:hiddenRemoved' }, { cmd: 'style:hiddenVisible' }, { cmd: 'perspective' }] }],
    ],
  },
];

export function buildMenus(app: App): { label: string; items: () => MenuItem[] }[] {
  const c = app.commands;
  const m = (id: string, extra: Partial<MenuItem> = {}): MenuItem => {
    const cmd = c.get(id)!;
    return { label: cmd.label, icon: cmd.icon, shortcut: cmd.shortcut, disabled: !c.isEnabled(id), checked: cmd.checked ? c.isChecked(id) : undefined, run: () => c.run(id), ...extra };
  };
  const sep: MenuItem = { separator: true };
  return [
    {
      label: $t('File'), items: () => [
        m('new'), ...(c.get('newAssembly') ? [m('newAssembly')] : []), m('open'), m('openDevice'), { label: $t('Recent'), icon: 'files', submenu: () => app.recentMenu() }, sep,
        m('save'), m('saveAs'), m('downloadPart'), sep, m('importStep'), m('exportStep'), m('exportIges'), m('exportStl'), sep, m('openDrawing'), m('drawing:pdf'), m('drawing:dxf'), sep, m('share'), m('rename'), m('properties'),
      ],
    },
    {
      label: $t('Edit'), items: () => [
        { ...m('undo'), label: app.canUndo ? $t('Undo {0}', app.store.undoLabel) : $t('Undo') },
        { ...m('redo'), label: app.store.canRedo ? $t('Redo {0}', app.store.redoLabel) : $t('Redo') }, sep,
        m('rebuild'), m('forceRebuild'), sep, m('editFeature'), m('delete'), m('suppress'), m('unsuppress'), m('rollToEnd'), sep, m('appearance'), m('material'),
      ],
    },
    {
      label: $t('View'), items: () => [
        { label: $t('Display'), icon: 'shadedEdges', submenu: () => ['shadedEdges', 'shaded', 'hiddenRemoved', 'hiddenVisible', 'wireframe'].map((s) => ({ ...m(`style:${s}`), radio: true })) },
        { label: $t('Orientation'), icon: 'viewOrientation', submenu: () => app.viewMenuItems() },
        m('zoomFit'), m('zoomIn'), m('zoomOut'), m('previousView'), m('perspective'), m('sectionView'), sep,
        { label: $t('Hide/Show'), icon: 'eye', submenu: () => ['showPlanes', 'showOrigin', 'showSketches', 'showRelations', 'showDimensions'].map((id) => m(id)) },
        { label: $t('Theme'), icon: 'system', submenu: () => [m('theme:system', { radio: true }), m('theme:light', { radio: true }), m('theme:dark', { radio: true })] },
        { label: $t('Language'), icon: 'text', submenu: () => languageMenu(app) },
        m('toggleTree'),
      ],
    },
    {
      label: $t('Insert'), items: () => [
        m('sketch'), sep,
        { label: $t('Boss/Base'), icon: 'extrude', submenu: () => [m('extrude'), m('revolve'), m('sweep'), m('loft')] },
        { label: $t('Cut'), icon: 'extrudeCut', submenu: () => [m('extrudeCut'), m('revolveCut'), m('sweepCut'), m('loftCut')] },
        { label: $t('Features'), icon: 'fillet', submenu: () => [m('fillet'), m('chamfer'), m('hole'), m('shell'), m('draft')] },
        { label: $t('Pattern/Mirror'), icon: 'linearPattern', submenu: () => [m('linearPattern'), m('circularPattern'), m('mirror')] },
        { label: $t('Reference Geometry'), icon: 'plane', submenu: () => [m('plane')] },
        { label: $t('Surface'), icon: 'surfaceExtrude', submenu: () => ['surfaceExtrude', 'surfaceRevolve', 'surfaceSweep', 'surfaceLoft', 'surfacePlanar', 'surfaceOffset', 'surfaceFill', 'surfaceTrim', 'surfaceExtend', 'surfaceKnit', 'thicken', 'thickenCut', 'surfaceCut', 'deleteFace'].map((id) => m(id)) },
        { label: $t('Weldments'), icon: 'structuralMember', submenu: () => [m('structuralMember'), m('trimExtend'), m('endCap'), m('gusset'), m('weldBead'), m('cutList')] },
        sep, m('importStep'),
        ...(c.get('insertComponent') ? [sep, m('insertComponent'), m('mate')] : []),
      ],
    },
    {
      label: $t('Tools'), items: () => [
        { label: $t('Sketch Entities'), icon: 'line', submenu: () => ['line', 'centerline', 'rectangle', 'centerRectangle', 'circle', 'perimeterCircle', 'centerArc', 'tangentArc', 'arc3', 'polygon', 'slot', 'spline', 'point'].map((t) => m(`tool:${t}`)) },
        { label: $t('Sketch Tools'), icon: 'trim', submenu: () => [m('tool:sketchFillet'), m('tool:trim'), m('tool:extend'), m('offset'), m('mirrorEntities'), m('convertEntities'), m('construction')] },
        { label: $t('Dimensions and Constraints'), icon: 'smartDimension', submenu: () => [m('tool:smartDimension'), sep, ...CONSTRAINTS.map((t) => m(`constraint:${t}`))] },
        { label: $t('Evaluate'), icon: 'measure', submenu: () => [m('measure'), m('massProperties'), m('sectionView')] },
        sep, m('equations'), m('material'), m('options'),
      ],
    },
    {
      label: $t('Help'), items: () => [m('shortcuts'), { label: $t('Getting Started'), icon: 'help', run: () => app.showGettingStarted() }, sep, m('github'), m('about')],
    },
  ];
}

/** Context menu items. */
export function contextItems(app: App, target: 'viewport' | 'feature' | 'reference', id?: Id): MenuItem[] {
  const c = app.commands;
  const m = (cid: string, extra: Partial<MenuItem> = {}): MenuItem => {
    const cmd = c.get(cid)!;
    return { label: cmd.label, icon: cmd.icon, shortcut: cmd.shortcut, disabled: !c.isEnabled(cid), run: () => c.run(cid), ...extra };
  };
  const sep: MenuItem = { separator: true };
  const ed = app.sketchEditor;
  if (ed && id) {
    // Dimension or relation in the sketch.
    const con = ed.sketch.constraints.find((x) => x.id === id);
    if (con && isDimension(con)) {
      const d = con as SkDimension;
      return [
        { label: $t('Modify Value...'), icon: 'edit', disabled: !!d.driven, run: () => ed.openModify(id) },
        { label: d.driven ? $t('Make Driving') : $t('Make Driven (reference)'), icon: 'smartDimension', run: () => ed.setDriven(id, !d.driven) },
        sep, { label: $t('Delete Dimension'), icon: 'trash', run: () => ed.edit($t('Delete dimension'), (sk) => { sk.constraints = sk.constraints.filter((k) => k.id !== id); }) },
      ];
    }
    if (con) return [{ label: $t('Delete Constraint'), icon: 'trash', run: () => ed.edit($t('Delete constraint'), (sk) => { sk.constraints = sk.constraints.filter((k) => k.id !== id); }) }];
  }
  if (ed) {
    const items: MenuItem[] = [];
    const ids = ed.selectedIds();
    const fits = ed.selectionRelations();
    if (fits.length) {
      const sel = [...app.selection.items];
      items.push({ label: $t('Add Constraint'), icon: 'relation', submenu: () => fits.map((t) => ({ label: $data(RELATION_LABELS[t]), icon: `rel:${t}`, run: () => ed.addRelation(t, sel) })) });
    }
    if (ids.length) items.push(m('construction'), m('delete'), sep);
    else if (fits.length) items.push(sep);
    items.push(m('tool:smartDimension'), m('tool:line'), m('tool:rectangle'), m('tool:circle'), sep, m('convertEntities'), m('exitSketch'), sep, m('zoomFit'), m('normalTo'));
    return items;
  }
  if (target === 'feature' && id) {
    const f = app.store.feature(id)!;
    const idx = app.store.indexOf(id);
    const ids = app.tree.targets(id);
    // The sketches a feature was built from stay editable from the feature itself.
    const used = sketchesOf(app, f);
    // A sketch a feature absorbed is hidden though it was never hidden by hand: the menu says Show.
    const shown = app.isShown(f);
    const showable = ids.filter((x) => hideable(app.store.feature(x)));
    return [
      f.type === 'sketch' ? { label: $t('Edit Sketch'), icon: 'sketch', run: () => app.editSketch(id) } : { label: $t('Edit Feature'), icon: 'edit', run: () => app.editFeature(id) },
      ...used.map((sk): MenuItem => ({ label: used.length === 1 ? $t('Edit Sketch') : $t('Edit {0}', sk.name), icon: 'sketch', run: () => app.editSketch(sk.id) })),
      { label: $t('Rename'), icon: 'text', shortcut: 'F2', run: () => app.startRename(id) },
      sep,
      ...(hideable(f) ? [surfaceHideItem(app, f) ?? { label: shown ? $t('Hide') : $t('Show'), icon: shown ? 'eyeOff' : 'eye', run: () => app.toggleHidden(showable, shown) } as MenuItem] : []),
      { label: f.suppressed ? $t('Unsuppress') : $t('Suppress'), icon: f.suppressed ? 'eye' : 'eyeOff', run: () => app.toggleSuppress(ids, !f.suppressed) },
      { label: $t('Roll Back to Here'), icon: 'upToLine', run: () => app.setRollback(idx) },
      { label: $t('Roll to End'), icon: 'downToLine', disabled: app.store.doc.rollback == null, run: () => app.setRollback(null) },
      ...(f.type === 'sketch' || f.type === 'plane' ? [{ label: $t('Normal To'), icon: 'normalTo', run: () => { const fr = f.type === 'sketch' ? app.frameOfSketch(f) : app.frameOfPlane({ kind: 'feature', id }); if (fr) app.viewport.normalTo(fr); } } as MenuItem] : []),
      sep,
      { label: $t('Delete'), icon: 'trash', shortcut: 'Delete', run: () => void app.deleteFeatures(ids) },
    ];
  }
  const sel = app.selection.items[0];
  const items: MenuItem[] = [];
  if (sel) {
    const plane = app.selectedPlaneRef();
    if (plane) items.push({ ...m('sketch'), label: $t('Sketch on This') }, m('normalTo'), m('plane', { label: $t('Offset Plane') }), sep);
    if (sel.kind === 'face') {
      const owner = app.store.feature(app.faces[sel.index]?.feature ?? '');
      if (owner) items.push({ label: $t('Edit {0}', owner.name), icon: 'edit', run: () => app.editFeature(owner.id) });
      if (owner) for (const sk of sketchesOf(app, owner)) items.push({ label: $t('Edit {0}', sk.name), icon: 'sketch', run: () => app.editSketch(sk.id) });
      items.push(m('fillet'), m('chamfer'), m('shell'), m('measure'), sep);
    }
    if (sel.kind === 'edge') items.push(m('fillet'), m('chamfer'), m('measure'), sep);
  }
  items.push(m('zoomFit'), { label: $t('View Orientation'), icon: 'viewOrientation', submenu: () => app.viewMenuItems() }, { label: $t('Display Style'), icon: 'shadedEdges', submenu: () => app.displayMenuItems() });
  if (target === 'reference') items.unshift({ label: $t('Show/Hide Planes'), icon: 'plane', run: () => c.run('showPlanes') }, sep);
  return items;
}

/** The sketches a feature consumes (profile, path, hole centres), in order, without repeats. */
function sketchesOf(app: App, f: Feature): Feature[] {
  const out: Feature[] = [];
  for (const sid of consumedSketches(f)) {
    const sk = app.store.feature(sid);
    if (sk && sk.type === 'sketch' && !out.includes(sk)) out.push(sk);
  }
  return out;
}

export function quickActions(app: App): { cmd: string }[] {
  const it = app.selection.items[0];
  if (!it) return [];
  if (it.kind === 'face') {
    const f = app.faces[it.index];
    return f?.type === 'plane' ? [{ cmd: 'sketch' }, { cmd: 'normalTo' }, { cmd: 'editFeature' }, { cmd: 'extrudeCut' }, { cmd: 'hole' }, { cmd: 'fillet' }, { cmd: 'measure' }] : [{ cmd: 'editFeature' }, { cmd: 'fillet' }, { cmd: 'measure' }];
  }
  if (it.kind === 'edge') return [{ cmd: 'fillet' }, { cmd: 'chamfer' }, { cmd: 'measure' }];
  if (it.kind === 'plane') return [{ cmd: 'sketch' }, { cmd: 'normalTo' }, { cmd: 'plane' }];
  return [];
}

/** PropertyManager asking for a sketch plane. */
export class PlanePickPanel extends PropertyPanel {
  title = $t('Sketch');
  icon = 'sketch';
  confirm = false;
  constructor(private app: App, private done: (ref: PlaneRef) => void) {
    super();
    app.setPlanePicking(true);
  }

  filter() {
    return { plane: true, planarOnly: true, face: true };
  }

  render() {
    return [section($t('Select a Plane'), [
      h('p', { class: 'field-label' }, $t('Select one of the planes shown, or a planar face of the model, to sketch on.')),
    ])];
  }

  onPick(item: import('./selection').SelItem): boolean {
    let ref: PlaneRef | null = null;
    if (item.kind === 'plane') ref = item.ref;
    else if (item.kind === 'face') {
      const f = this.app.faces[item.index];
      if (f?.type === 'plane') ref = facePlaneRef(f);
    }
    if (!ref) return false;
    const r = ref;
    void this.app.closePanel(false).then(() => this.done(r));
    return true;
  }

  ok() { return true; }

  dispose() {
    this.app.setPlanePicking(false);
  }
}

export function makeHooks(app: App): AppHooks {
  return {
    ribbonTabs: RIBBON,
    menus: buildMenus(app),
    sketchPanel: () => new SketchPanel(app),
    editFeaturePanel: (f) => (isSurfaceFeature(f) ? surfacePanelFor(app, f, true) : panelFor(app, f, true) ?? weldmentPanelFor(app, f, true)),
    planePickPanel: (done) => new PlanePickPanel(app, done),
    contextItems: (t, id) => contextItems(app, t, id),
    quickActions: () => quickActions(app),
  };
}

export const unitLabel = (u: keyof typeof UNIT_SYSTEMS) => UNIT_SYSTEMS[u].label;
export { toast };
