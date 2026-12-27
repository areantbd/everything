// Command definitions. Shortcuts avoid keys the browser reserves (Ctrl+W,
// Ctrl+N, Ctrl+T) and the menu accelerator letters (F E V C P D T U R W H),
// which open menus for two-key chords such as P then W for a wire.

import { $menu, $t } from '../i18n/index.js';
import { applyTheme, currentTheme } from './theme.js';
import { mil, GRID_PRESETS, SCH_GRID_PRESETS, formatLength, parseLength } from '../core/units.js';
import { promptDialog } from '../ui/dialog.js';
import { bboxUnion, bboxEmpty } from '../core/geom.js';
import { schBounds, translateSch } from '../model/sch.js';
import { pcbBounds, translatePcb } from '../model/pcb.js';

export function registerCommands(app) {
  const c = app.commands;
  const ed = () => app.activeEditor;
  const is = (k) => () => ed()?.kind === k;
  const hasProject = () => !!app.project;
  const hasSel = () => (ed()?.selection?.size || 0) > 0;
  const hasEditor = () => !!ed()?.doc;
  // A sheet or board, which can be drawn as SVG; the component editor cannot.
  const hasDrawing = () => ed()?.kind === 'sch' || ed()?.kind === 'pcb';

  c.registerAll([
    // ---- File ----
    { id: 'file.new', label: $t('New project'), menuLabel: $menu('&Project...'), icon: 'new', run: () => app.newProject() },
    { id: 'file.open', label: $t('Open project'), menuLabel: $menu('&Open...'), icon: 'open', shortcut: 'Mod+O', anywhere: true, run: () => app.openProjectDialog() },
    { id: 'file.openExample', label: $t('Open example project'), menuLabel: $menu('Open e&xample'), icon: 'chip', run: () => app.openExample() },
    { id: 'file.save', label: $t('Save'), menuLabel: $menu('&Save'), icon: 'save', shortcut: 'Mod+S', anywhere: true, enabled: hasProject, run: () => (ed()?.kind === 'lib' ? ed().save() : app.save()) },
    { id: 'file.saveAs', label: $t('Save as'), menuLabel: $menu('Save &as...'), shortcut: 'Mod+Shift+S', anywhere: true, enabled: hasProject, run: () => app.saveAs() },
    { id: 'file.download', label: $t('Download project file'), menuLabel: $menu('&Download project file'), icon: 'download', enabled: hasProject, run: () => app.downloadProject() },
    { id: 'file.import', label: $t('Open a project file from this device'), menuLabel: $menu('Open from this &device...'), icon: 'upload', run: () => app.importFromDevice() },
    { id: 'file.importKicad', label: $t('Import KiCad files'), menuLabel: $menu('&KiCad schematic and board files...'), icon: 'upload', run: () => app.importKicad() },
    { id: 'file.share', label: $t('Share project'), menuLabel: $menu('S&hare...'), icon: 'share', enabled: hasProject, run: () => app.share() },
    { id: 'file.history', label: $t('Version history'), menuLabel: $menu('&Version history...'), icon: 'history', enabled: hasProject, run: () => app.history() },
    { id: 'file.print', label: $t('Print'), menuLabel: $menu('&Print...'), icon: 'print', shortcut: 'Mod+P', anywhere: true, enabled: hasDrawing, run: () => app.print() },
    { id: 'file.close', label: $t('Close project'), menuLabel: $menu('&Close project'), enabled: hasProject, run: () => app.closeProject() },

    // ---- Export ----
    { id: 'export.fabrication', label: $t('Export fabrication package'), menuLabel: $menu('&Fabrication package (Gerber, drill, BOM)...'), icon: 'gerber', enabled: () => !!app.project?.boards.length, run: () => app.exportFabrication() },
    { id: 'export.gerber', label: $t('Export Gerber files'), menuLabel: $menu('&Gerber files'), enabled: () => !!app.project?.boards.length, run: () => app.exportGerbers() },
    { id: 'export.drill', label: $t('Export drill files'), menuLabel: $menu('&Drill files'), enabled: () => !!app.project?.boards.length, run: () => app.exportDrill() },
    { id: 'export.bom', label: $t('Bill of materials'), menuLabel: $menu('&Bill of materials (CSV)'), icon: 'bom', enabled: hasProject, run: () => app.exportBom() },
    { id: 'export.pnp', label: $t('Pick and place file'), menuLabel: $menu('&Pick and place (CSV)'), enabled: () => !!app.project?.boards.length, run: () => app.exportPnp() },
    { id: 'export.netlist', label: $t('Netlist'), menuLabel: $menu('&Netlist'), icon: 'network', enabled: hasProject, run: () => app.exportNetlist() },
    { id: 'export.svg', label: $t('Export current document as SVG'), menuLabel: $menu('&SVG image of this document'), icon: 'image', enabled: hasDrawing, run: () => app.exportSvg() },

    // ---- Edit ----
    { id: 'edit.undo', label: $t('Undo'), menuLabel: $menu('&Undo'), icon: 'undo', shortcut: 'Mod+Z', enabled: () => !!ed()?.doc?.store.canUndo, run: () => app.undo() },
    { id: 'edit.redo', label: $t('Redo'), menuLabel: $menu('&Redo'), icon: 'redo', shortcut: ['Mod+Y', 'Mod+Shift+Z'], enabled: () => !!ed()?.doc?.store.canRedo, run: () => app.redo() },
    { id: 'edit.cut', label: $t('Cut'), menuLabel: $menu('Cu&t'), icon: 'cut', shortcut: 'Mod+X', enabled: hasSel, run: () => app.cut() },
    { id: 'edit.copy', label: $t('Copy'), menuLabel: $menu('&Copy'), icon: 'copy', shortcut: 'Mod+C', enabled: hasSel, run: () => app.copy() },
    { id: 'edit.paste', label: $t('Paste'), menuLabel: $menu('&Paste'), icon: 'paste', shortcut: 'Mod+V', enabled: hasEditor, run: () => app.paste() },
    { id: 'edit.duplicate', label: $t('Duplicate'), menuLabel: $menu('Dupl&icate'), shortcut: 'Mod+D', enabled: hasSel, run: () => app.duplicate() },
    { id: 'edit.delete', label: $t('Delete'), menuLabel: $menu('&Delete'), icon: 'trash', shortcut: ['Delete', 'Backspace'], enabled: hasSel, run: () => ed().deleteSelection() },
    { id: 'edit.selectAll', label: $t('Select all'), menuLabel: $menu('Select &all'), shortcut: 'Mod+A', enabled: hasEditor, run: () => ed().selectAll() },
    { id: 'edit.find', label: $t('Find'), menuLabel: $menu('&Find...'), icon: 'search', shortcut: 'Mod+F', anywhere: true, enabled: hasEditor, run: () => app.find() },
    { id: 'edit.properties', label: $t('Properties'), menuLabel: $menu('P&roperties'), icon: 'settings', run: () => app.showPanel('properties', true) },
    { id: 'edit.alignLeft', label: $t('Align left'), menuLabel: $menu('Align &left'), enabled: () => (ed()?.selection?.size || 0) > 1, run: () => align('left') },
    { id: 'edit.alignRight', label: $t('Align right'), menuLabel: $menu('Align &right'), enabled: () => (ed()?.selection?.size || 0) > 1, run: () => align('right') },
    { id: 'edit.alignTop', label: $t('Align top'), menuLabel: $menu('Align &top'), enabled: () => (ed()?.selection?.size || 0) > 1, run: () => align('top') },
    { id: 'edit.alignBottom', label: $t('Align bottom'), menuLabel: $menu('Align &bottom'), enabled: () => (ed()?.selection?.size || 0) > 1, run: () => align('bottom') },
    { id: 'edit.distributeH', label: $t('Distribute horizontally'), menuLabel: $menu('Distribute &horizontally'), enabled: () => (ed()?.selection?.size || 0) > 2, run: () => distribute('x') },
    { id: 'edit.distributeV', label: $t('Distribute vertically'), menuLabel: $menu('Distribute &vertically'), enabled: () => (ed()?.selection?.size || 0) > 2, run: () => distribute('y') },
    { id: 'app.preferences', label: $t('Preferences'), menuLabel: $menu('Pr&eferences...'), icon: 'settings', shortcut: 'Mod+,', anywhere: true, run: () => app.preferences() },

    // ---- View ----
    { id: 'view.fit', label: $t('Fit document'), menuLabel: $menu('Fit &document'), icon: 'fit', shortcut: ['Mod+PageDown', 'Home'], enabled: hasEditor, run: () => ed().fitAll() },
    { id: 'view.fitContent', label: $t('Fit all objects'), menuLabel: $menu('Fit all &objects'), enabled: hasEditor, run: () => ed().fitContent() },
    { id: 'view.fitSelection', label: $t('Fit selection'), menuLabel: $menu('Fit &selection'), shortcut: 'Mod+Shift+PageDown', enabled: hasSel, run: () => ed().fitSelection() },
    { id: 'view.zoomIn', label: $t('Zoom in'), menuLabel: $menu('Zoom &in'), icon: 'zoom-in', shortcut: ['PageUp', 'Mod+='], enabled: hasEditor, run: () => ed().zoomBy(1.4) },
    { id: 'view.zoomOut', label: $t('Zoom out'), menuLabel: $menu('Zoom &out'), icon: 'zoom-out', shortcut: ['PageDown', 'Mod+-'], enabled: hasEditor, run: () => ed().zoomBy(1 / 1.4) },
    { id: 'view.cycleGrid', label: $t('Next grid size'), menuLabel: $menu('&Next grid size'), icon: 'grid', shortcut: 'G', enabled: hasEditor, run: () => cycleGrid(1) },
    { id: 'view.cycleGridBack', label: $t('Previous grid size'), shortcut: 'Shift+G', enabled: hasEditor, run: () => cycleGrid(-1) },
    { id: 'view.setGrid', label: $t('Set grid'), menuLabel: $menu('Set &grid...'), shortcut: 'Mod+G', enabled: hasEditor, run: () => setGrid() },
    { id: 'view.toggleUnits', label: $t('Toggle units (mm / mil)'), menuLabel: $menu('Toggle &units'), shortcut: 'Q', run: () => { app.settings.set('units', app.settings.get('units') === 'mm' ? 'mil' : 'mm'); app.toast($t('Units: {0}', app.settings.get('units')), { timeout: 1500 }); } },
    { id: 'view.hud', label: $t('Heads-up display'), menuLabel: $menu('&Heads-up display'), shortcut: 'Shift+H', checked: () => app.settings.get('showHud'), run: () => { app.settings.set('showHud', !app.settings.get('showHud')); ed()?._updateHud?.(); } },
    { id: 'panel.projects', label: $t('Projects panel'), menuLabel: $menu('&Projects'), checked: () => app.isPanelVisible('projects'), run: () => app.togglePanel('projects') },
    { id: 'panel.navigator', label: $t('Navigator panel'), menuLabel: $menu('&Navigator'), checked: () => app.isPanelVisible('navigator'), run: () => app.togglePanel('navigator') },
    { id: 'panel.properties', label: $t('Properties panel'), menuLabel: $menu('P&roperties'), checked: () => app.isPanelVisible('properties'), run: () => app.togglePanel('properties') },
    { id: 'panel.components', label: $t('Components panel'), menuLabel: $menu('&Components'), checked: () => app.isPanelVisible('components'), run: () => app.togglePanel('components') },
    { id: 'panel.layers', label: $t('Layers panel'), menuLabel: $menu('&Layers'), checked: () => app.isPanelVisible('layers'), run: () => app.togglePanel('layers') },
    { id: 'panel.messages', label: $t('Messages panel'), menuLabel: $menu('&Messages'), checked: () => app.bottomOpen, run: () => app.setBottomDock(!app.bottomOpen) },
    { id: 'theme.system', label: $t('Theme: match system'), menuLabel: $menu('&System'), checked: () => currentTheme() === 'system', run: () => setTheme('system') },
    { id: 'theme.light', label: $t('Theme: light'), menuLabel: $menu('&Light'), checked: () => currentTheme() === 'light', run: () => setTheme('light') },
    { id: 'theme.dark', label: $t('Theme: dark'), menuLabel: $menu('&Dark'), checked: () => currentTheme() === 'dark', run: () => setTheme('dark') },

    // ---- Project ----
    { id: 'project.compile', label: $t('Compile and check the schematic'), menuLabel: $menu('C&ompile (electrical rules check)'), icon: 'erc', enabled: hasProject, run: () => app.compile() },
    { id: 'project.updateBoard', label: $t('Update board from schematic'), menuLabel: $menu('&Update board from schematic...'), icon: 'sync', enabled: hasProject, run: () => app.updateBoard() },
    { id: 'project.addSheet', label: $t('Add schematic sheet'), menuLabel: $menu('&Schematic sheet'), icon: 'symbol', enabled: hasProject, run: () => app.addDoc('sch') },
    { id: 'project.addBoard', label: $t('Add board'), menuLabel: $menu('&Board'), icon: 'board', enabled: hasProject, run: () => app.addDoc('pcb') },
    { id: 'project.rename', label: $t('Rename project'), menuLabel: $menu('&Rename project...'), icon: 'pencil', enabled: hasProject, run: () => app.renameProject() },
    { id: 'lib.manage', label: $t('Project component library'), menuLabel: $menu('Component &library...'), icon: 'library', enabled: hasProject, run: () => app.manageLibrary() },
    { id: 'lib.newComponent', label: $t('New component'), menuLabel: $menu('New &component...'), icon: 'package', enabled: hasProject, run: () => app.newComponent() },
    { id: 'lib.footprintWizard', label: $t('Footprint wizard'), menuLabel: $menu('&Footprint wizard...'), icon: 'wand', enabled: hasProject, run: () => app.newComponent({ start: 'footprint' }) },
    { id: 'lib.blankComponent', label: $t('New blank component in the editor'), menuLabel: $menu('New component in the &editor'), icon: 'pencil', enabled: hasProject, run: () => app.newComponentInEditor() },

    // ---- Component editor ----
    { id: 'libed.place.pin', context: 'lib', label: $t('Place pin'), menuLabel: $menu('&Pin'), icon: 'pin', run: () => ed().startTool('pin') },
    { id: 'libed.place.pad', context: 'lib', label: $t('Place pad'), menuLabel: $menu('Pa&d'), icon: 'pad', run: () => ed().startTool('pad') },
    { id: 'libed.padArray', context: 'lib', label: $t('Pad array'), menuLabel: $menu('Pad arra&y...'), icon: 'layout-grid', run: () => ed().padArrayDialog() },
    { id: 'libed.place.line', context: 'lib', label: $t('Draw line'), menuLabel: $menu('&Line'), icon: 'line-tool', run: () => ed().startTool('line') },
    { id: 'libed.place.rect', context: 'lib', label: $t('Draw rectangle'), menuLabel: $menu('&Rectangle'), icon: 'square', run: () => ed().startTool('rect') },
    { id: 'libed.place.circle', context: 'lib', label: $t('Draw circle'), menuLabel: $menu('&Circle'), icon: 'circle', run: () => ed().startTool('circle') },
    { id: 'libed.place.arc', context: 'lib', label: $t('Draw arc'), menuLabel: $menu('&Arc'), icon: 'arc-tool', run: () => ed().startTool('arc') },
    { id: 'libed.place.poly', context: 'lib', label: $t('Draw polygon'), menuLabel: $menu('P&olygon'), icon: 'region', run: () => ed().startTool('poly') },
    { id: 'libed.place.text', context: 'lib', label: $t('Place text'), menuLabel: $menu('&Text'), icon: 'text', run: () => ed().startTool('text') },
    { id: 'libed.rotate', context: 'lib', label: $t('Rotate selection'), menuLabel: $menu('&Rotate'), icon: 'rotate-ccw', shortcut: 'Space', enabled: hasSel, run: () => ed().rotateSelection(90) },
    { id: 'libed.rotateCw', context: 'lib', label: $t('Rotate selection clockwise'), shortcut: 'Shift+Space', enabled: hasSel, run: () => ed().rotateSelection(270) },
    { id: 'libed.mirrorX', context: 'lib', label: $t('Mirror horizontally'), menuLabel: $menu('Mirror &horizontally'), icon: 'flip-h', shortcut: 'X', enabled: hasSel, run: () => ed().mirrorSelection('x') },
    { id: 'libed.mirrorY', context: 'lib', label: $t('Mirror vertically'), menuLabel: $menu('Mirror &vertically'), icon: 'flip-v', shortcut: 'Y', enabled: hasSel, run: () => ed().mirrorSelection('y') },
    { id: 'libed.mode.symbol', context: 'lib', label: $t('Edit the symbol'), menuLabel: $menu('&Symbol'), icon: 'symbol', checked: () => ed()?.mode === 'symbol', run: () => ed().setMode('symbol') },
    { id: 'libed.mode.footprint', context: 'lib', label: $t('Edit the footprint'), menuLabel: $menu('&Footprint'), icon: 'footprint', checked: () => ed()?.mode === 'footprint', run: () => ed().setMode('footprint') },
    { id: 'libed.pinTable', context: 'lib', label: $t('Pin table'), menuLabel: $menu('Pin &table...'), icon: 'table', run: () => ed().pinTableDialog() },
    { id: 'libed.courtyard', context: 'lib', label: $t('Fit courtyard to pads'), menuLabel: $menu('Fit &courtyard'), icon: 'select-rect', run: () => ed().fitCourtyard() },
    { id: 'libed.save', context: 'lib', label: $t('Save component to the project'), menuLabel: $menu('&Save to project'), icon: 'save', run: () => ed().save() },
    { id: 'libed.validate', context: 'lib', label: $t('Check the component'), menuLabel: $menu('C&heck component'), icon: 'list-checks', run: () => {
      const e = ed();
      const list = e.validate().map((m) => ({ ...m, severity: m.severity === 'info' ? 'warning' : m.severity, docId: e.doc.id }));
      app.panels.messages.set(list, $t('Component check: {0}', e.doc.name));
      app.setBottomDock(true);
      app.updateStatus();
    } },

    // ---- Schematic ----
    { id: 'sch.place.part', context: 'sch', label: $t('Place part'), menuLabel: $menu('&Part...'), icon: 'part', run: () => app.showPanel('components', true, true) },
    { id: 'sch.place.wire', context: 'sch', label: $t('Place wire'), menuLabel: $menu('&Wire'), icon: 'wire', shortcut: 'Shift+W', run: () => ed().startTool('wire') },
    { id: 'sch.place.bus', context: 'sch', label: $t('Place bus'), menuLabel: $menu('&Bus'), icon: 'bus', run: () => ed().startTool('bus') },
    { id: 'sch.place.label', context: 'sch', label: $t('Place net label'), menuLabel: $menu('Net &label'), icon: 'net-label', run: () => ed().startTool('label') },
    { id: 'sch.place.power', context: 'sch', label: $t('Place power port'), menuLabel: $menu('P&ower port'), icon: 'power', run: () => ed().startTool('power') },
    { id: 'sch.place.ground', context: 'sch', label: $t('Place ground'), menuLabel: $menu('&Ground'), icon: 'ground', run: () => ed().startTool('ground') },
    { id: 'sch.place.port', context: 'sch', label: $t('Place port'), menuLabel: $menu('Po&rt'), icon: 'port', run: () => ed().startTool('port') },
    { id: 'sch.place.junction', context: 'sch', label: $t('Place junction'), menuLabel: $menu('&Junction'), icon: 'junction', run: () => ed().startTool('junction') },
    { id: 'sch.place.noerc', context: 'sch', label: $t('Place no ERC marker'), menuLabel: $menu('&No ERC marker'), icon: 'no-erc', run: () => ed().startTool('noerc') },
    { id: 'sch.place.text', context: 'sch', label: $t('Place text'), menuLabel: $menu('&Text'), icon: 'text', run: () => ed().startTool('text') },
    { id: 'sch.place.line', context: 'sch', label: $t('Draw line'), menuLabel: $menu('&Line'), icon: 'line-tool', run: () => ed().startTool('line') },
    { id: 'sch.place.rect', context: 'sch', label: $t('Draw rectangle'), menuLabel: $menu('&Rectangle'), icon: 'square', run: () => ed().startTool('rect') },
    { id: 'sch.place.circle', context: 'sch', label: $t('Draw circle'), menuLabel: $menu('&Circle'), icon: 'circle', run: () => ed().startTool('circle') },
    { id: 'sch.rotate', context: 'sch', label: $t('Rotate selection'), menuLabel: $menu('&Rotate'), icon: 'rotate-ccw', shortcut: 'Space', enabled: hasSel, run: () => ed().rotateSelection(90) },
    { id: 'sch.rotateCw', context: 'sch', label: $t('Rotate selection clockwise'), shortcut: 'Shift+Space', enabled: hasSel, run: () => ed().rotateSelection(270) },
    { id: 'sch.mirrorX', context: 'sch', label: $t('Mirror horizontally'), menuLabel: $menu('Mirror &horizontally'), icon: 'flip-h', shortcut: 'X', enabled: hasSel, run: () => ed().mirrorSelection('x') },
    { id: 'sch.mirrorY', context: 'sch', label: $t('Mirror vertically'), menuLabel: $menu('Mirror &vertically'), icon: 'flip-v', shortcut: 'Y', enabled: hasSel, run: () => ed().mirrorSelection('y') },
    { id: 'sch.annotate', label: $t('Annotate schematics'), menuLabel: $menu('&Annotate schematics...'), icon: 'annotate', enabled: () => !!app.project?.sheets.length, run: () => app.annotate() },
    { id: 'sch.sheetOptions', context: 'sch', label: $t('Sheet options'), menuLabel: $menu('&Sheet options'), icon: 'settings', run: () => { ed().setSelection([]); app.showPanel('properties', true); } },
    { id: 'sch.clearHighlight', context: 'sch', label: $t('Clear net highlight'), menuLabel: $menu('&Clear highlight'), shortcut: 'Shift+C', run: () => ed().clearHighlight() },

    // ---- Board ----
    { id: 'pcb.place.component', context: 'pcb', label: $t('Place component'), menuLabel: $menu('&Component...'), icon: 'component', run: () => app.showPanel('components', true, true) },
    { id: 'pcb.route', context: 'pcb', label: $t('Interactive routing'), menuLabel: $menu('&Interactive routing'), icon: 'route', shortcut: 'Shift+W', run: () => ed().startTool('route') },
    { id: 'pcb.place.via', context: 'pcb', label: $t('Place via'), menuLabel: $menu('&Via'), icon: 'via', run: () => ed().startTool('via') },
    { id: 'pcb.place.pad', context: 'pcb', label: $t('Place pad'), menuLabel: $menu('P&ad'), icon: 'pad', run: () => ed().startTool('pad') },
    { id: 'pcb.place.pour', context: 'pcb', label: $t('Place polygon pour'), menuLabel: $menu('Polygon &pour'), icon: 'pour', run: () => ed().startTool('pour') },
    { id: 'pcb.place.fill', context: 'pcb', label: $t('Place fill'), menuLabel: $menu('&Fill'), icon: 'fill', run: () => ed().startTool('fill') },
    { id: 'pcb.place.region', context: 'pcb', label: $t('Place solid region'), menuLabel: $menu('Solid &region'), icon: 'region', run: () => ed().startTool('region') },
    { id: 'pcb.place.keepout', context: 'pcb', label: $t('Place keep-out region'), menuLabel: $menu('&Keep-out region'), icon: 'keepout', run: () => ed().startTool('keepout') },
    { id: 'pcb.place.line', context: 'pcb', label: $t('Draw line on current layer'), menuLabel: $menu('&Line'), icon: 'line-tool', run: () => ed().startTool('line') },
    { id: 'pcb.place.text', context: 'pcb', label: $t('Place text'), menuLabel: $menu('&Text'), icon: 'text', run: () => ed().startTool('text') },
    { id: 'pcb.place.dimension', context: 'pcb', label: $t('Place dimension'), menuLabel: $menu('&Dimension'), icon: 'dimension', run: () => ed().startTool('dim') },
    { id: 'pcb.measure', context: 'pcb', label: $t('Measure distance'), menuLabel: $menu('&Measure distance'), icon: 'measure', shortcut: 'Mod+M', run: () => ed().startTool('measure') },
    { id: 'pcb.rotate', context: 'pcb', label: $t('Rotate selection'), menuLabel: $menu('&Rotate 90 degrees'), icon: 'rotate-ccw', shortcut: 'Space', enabled: hasSel, run: () => ed().rotateSelection(90) },
    { id: 'pcb.rotateCw', context: 'pcb', label: $t('Rotate selection clockwise'), shortcut: 'Shift+Space', enabled: hasSel, run: () => ed().rotateSelection(270) },
    { id: 'pcb.flip', context: 'pcb', label: $t('Flip to other side'), menuLabel: $menu('&Flip to other side'), icon: 'flip', shortcut: 'L', enabled: () => ed()?.selectedObjects?.().some((o) => o.t === 'comp'), run: () => ed().flipSelection() },
    { id: 'pcb.nextLayer', context: 'pcb', label: $t('Next layer'), menuLabel: $menu('&Next layer'), icon: 'layer-up', shortcut: ['+', 'Num+'], run: () => ed().stepLayer(1) },
    { id: 'pcb.prevLayer', context: 'pcb', label: $t('Previous layer'), menuLabel: $menu('&Previous layer'), shortcut: ['-', 'Num-'], run: () => ed().stepLayer(-1) },
    { id: 'pcb.nextCopper', context: 'pcb', label: $t('Next copper layer'), shortcut: ['*', 'Num*'], run: () => ed().stepLayer(1, true) },
    { id: 'pcb.singleLayer', context: 'pcb', label: $t('Single layer mode'), menuLabel: $menu('Single &layer mode'), icon: 'single-layer', shortcut: 'Shift+S', run: () => ed().cycleSingleLayer() },
    { id: 'pcb.view2d', context: 'pcb', label: $t('2D view'), menuLabel: $menu('&2D view'), icon: 'view-2d', shortcut: '2', run: () => app.set3d(false) },
    { id: 'pcb.toggle3d', context: 'pcb', label: $t('3D view'), menuLabel: $menu('&3D view'), icon: 'cube', shortcut: '3', checked: () => !!app.view3dOpen, run: () => app.set3d(!app.view3dOpen) },
    { id: 'pcb.fitBoard', context: 'pcb', label: $t('Fit board'), menuLabel: $menu('Fit &board'), run: () => ed().fitBoard() },
    { id: 'pcb.clearHighlight', context: 'pcb', label: $t('Clear net highlight'), menuLabel: $menu('&Clear highlight'), shortcut: 'Shift+C', run: () => ed().clearHighlight() },
    { id: 'pcb.drc', context: 'pcb', label: $t('Design rule check'), menuLabel: $menu('&Design rule check'), icon: 'drc', run: () => app.runDrc() },
    { id: 'pcb.repour', context: 'pcb', label: $t('Repour all polygons'), menuLabel: $menu('&Repour polygons'), icon: 'pour', run: () => ed().repour() },
    { id: 'pcb.rules', context: 'pcb', label: $t('Design rules'), menuLabel: $menu('&Rules...'), icon: 'ruler', run: () => app.editRules() },
    { id: 'pcb.layerStack', context: 'pcb', label: $t('Layer stack'), menuLabel: $menu('Layer &stack...'), icon: 'layers', run: () => app.editLayerStack() },
    { id: 'pcb.boardSize', context: 'pcb', label: $t('Set board size'), menuLabel: $menu('Set &rectangular size...'), icon: 'board', run: () => app.boardSize() },
    { id: 'pcb.redefineBoard', context: 'pcb', label: $t('Redraw board shape'), menuLabel: $menu('&Draw board shape'), run: () => ed().startTool('board') },
    { id: 'pcb.addCutout', context: 'pcb', label: $t('Add board cutout'), menuLabel: $menu('Add &cutout'), run: () => ed().startTool('cutout') },
    { id: 'pcb.setOrigin', context: 'pcb', label: $t('Set origin'), menuLabel: $menu('Set &origin at cursor'), run: () => app.setOriginAtCursor() },
    { id: 'pcb.boardOptions', context: 'pcb', label: $t('Board options'), menuLabel: $menu('&Board options'), icon: 'settings', run: () => { ed().setSelection([]); app.showPanel('properties', true); } },
    { id: 'pcb.setCopper', context: 'pcb', label: $t('Set copper layer count'), visible: () => false, run: (n) => app.setCopperLayers(n) },
    { id: 'pcb.autorouteAll', context: 'pcb', label: $t('Autoroute all nets'), menuLabel: $menu('Auto&route all'), icon: 'autoroute', run: () => app.autoroute() },
    { id: 'pcb.autorouteNet', context: 'pcb', label: $t('Autoroute highlighted net'), menuLabel: $menu('Autoroute &net'), enabled: () => !!ed()?.highlight, run: () => app.autoroute([ed().highlight.net]) },
    { id: 'pcb.unrouteAll', context: 'pcb', label: $t('Remove all tracks and vias'), menuLabel: $menu('&Unroute all'), run: () => app.unroute(null) },
    { id: 'pcb.unrouteNet', context: 'pcb', label: $t('Unroute highlighted net'), menuLabel: $menu('Unroute &highlighted net'), enabled: () => !!ed()?.highlight, run: () => app.unroute(ed().highlight.net) },
    { id: 'pcb.routingMode', context: 'pcb', label: $t('Stop routing at obstacles'), menuLabel: $menu('&Stop at obstacles'), shortcut: 'Shift+R', checked: () => app.settings.get('routingMode') === 'stop', run: () => app.settings.set('routingMode', app.settings.get('routingMode') === 'stop' ? 'ignore' : 'stop') },
    { id: 'report.boardInfo', label: $t('Board information'), menuLabel: $menu('Board &information'), icon: 'info', enabled: () => !!app.project?.boards.length, run: () => app.boardInfo() },

    // ---- Window and help ----
    { id: 'window.nextTab', label: $t('Next document'), menuLabel: $menu('&Next document'), shortcut: 'Alt+PageDown', anywhere: true, run: () => app.cycleTab(1) },
    { id: 'window.prevTab', label: $t('Previous document'), shortcut: 'Alt+PageUp', anywhere: true, run: () => app.cycleTab(-1) },
    { id: 'window.closeTab', label: $t('Close document'), menuLabel: $menu('&Close document'), shortcut: 'Alt+W', anywhere: true, enabled: () => !!app.activeDocId, run: () => app.closeTab(app.activeDocId) },
    { id: 'window.closeAll', label: $t('Close all documents'), menuLabel: $menu('Close &all documents'), run: () => app.closeAllTabs() },
    { id: 'window.resetLayout', label: $t('Reset panel layout'), menuLabel: $menu('&Reset layout'), run: () => app.resetLayout() },
    { id: 'help.gettingStarted', label: $t('Getting started'), menuLabel: $menu('&Getting started'), icon: 'help', run: () => app.gettingStarted() },
    { id: 'help.shortcuts', label: $t('Keyboard shortcuts'), menuLabel: $menu('&Keyboard shortcuts'), icon: 'keyboard', shortcut: ['?', 'F1'], anywhere: true, run: () => app.showShortcuts() },
    { id: 'help.commands', label: $t('Search commands'), menuLabel: $menu('&Search commands...'), icon: 'command', shortcut: ['Mod+K', 'Mod+Shift+P'], anywhere: true, run: () => app.commandPalette() },
    { id: 'help.github', label: $t('Source code on GitHub'), menuLabel: $menu('Source code on &GitHub'), icon: 'github', run: () => window.open('https://github.com/heyputer/everything', '_blank', 'noopener,noreferrer') },
    { id: 'help.about', label: $t('About Circuits'), menuLabel: $menu('&About Circuits'), icon: 'info', run: () => app.about() },
  ]);

  function setTheme(t) { app.settings.set('theme', t); applyTheme(t); }

  function cycleGrid(dir) {
    const e = ed();
    if (!e) return;
    if (e.kind === 'sch' || e.mode === 'symbol') {
      const list = SCH_GRID_PRESETS, cur = app.settings.get('schGrid');
      const next = list[(list.indexOf(cur) + dir + list.length) % list.length] || mil(100);
      app.settings.set('schGrid', next);
      app.toast($t('Grid {0}', formatLength(next, 'mil')), { timeout: 1200 });
    } else {
      const u = app.settings.get('units');
      const list = GRID_PRESETS[u];
      const cur = app.settings.get('pcbGrid');
      let i = list.indexOf(cur);
      if (i < 0) i = list.findIndex((g) => g > cur) - 1;
      const next = list[(i + dir + list.length) % list.length];
      app.settings.set('pcbGrid', next);
      app.toast($t('Grid {0}', formatLength(next, u)), { timeout: 1200 });
    }
    e.requestRender(true);
    app.updateStatus();
  }

  async function setGrid() {
    const e = ed();
    const schLike = e.kind === 'sch' || e.mode === 'symbol';
    const u = schLike ? 'mil' : app.settings.get('units');
    const key = schLike ? 'schGrid' : 'pcbGrid';
    const v = await promptDialog({ title: $t('Snap grid'), label: $t('Grid ({0})', u), value: formatLength(app.settings.get(key), u, { suffix: false }), validate: (s) => { const n = parseLength(s, u); return n > 0 ? null : $t('Enter a positive size'); } });
    if (v) { app.settings.set(key, parseLength(v, u)); e.requestRender(true); app.updateStatus(); }
  }

  function boundsOf(o) { return ed().kind === 'sch' ? schBounds(o, ed().lib) : pcbBounds(o, ed().lib); }
  function moveBy(o, dx, dy) { return ed().kind === 'sch' ? translateSch(o, dx, dy) : translatePcb(o, dx, dy); }

  function align(side) {
    const e = ed();
    const objs = e.selectedObjects();
    const boxes = objs.map(boundsOf);
    const all = boxes.reduce(bboxUnion, bboxEmpty());
    e.doc.store.transact($t('Align'), (s) => {
      objs.forEach((o, i) => {
        const b = boxes[i];
        const dx = side === 'left' ? all.minX - b.minX : side === 'right' ? all.maxX - b.maxX : 0;
        const dy = side === 'bottom' ? all.minY - b.minY : side === 'top' ? all.maxY - b.maxY : 0;
        const g = e.grid || 1;
        if (dx || dy) s.update(o.id, moveBy(o, Math.round(dx / g) * g, Math.round(dy / g) * g));
      });
    });
  }

  function distribute(axis) {
    const e = ed();
    const objs = e.selectedObjects().map((o) => ({ o, b: boundsOf(o) }));
    const key = axis === 'x' ? 'minX' : 'minY';
    objs.sort((a, b) => a.b[key] - b.b[key]);
    const first = objs[0].b[key], last = objs[objs.length - 1].b[key];
    const step = (last - first) / (objs.length - 1);
    const g = e.grid || 1;
    e.doc.store.transact($t('Distribute'), (s) => {
      objs.forEach(({ o, b }, i) => {
        const target = Math.round((first + step * i) / g) * g;
        const d = target - b[key];
        if (d) s.update(o.id, moveBy(o, axis === 'x' ? d : 0, axis === 'y' ? d : 0));
      });
    });
  }
}
