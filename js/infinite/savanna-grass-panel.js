// "Tall grass" panel, savanna island only: the field-grass sandbox's sliders (field-grass.html) for the savanna's tall
// grass (savanna-grass.js), changed live and kept in this browser. Same look as the Grass panel (valley-grass-panel.js).
// Computer: a panel on the right. Phone: a sheet from the bottom, closed at first.

// [key, label, min, max, step] ; colours: [key, label, 'color'] ; choice: [key, label, [options]]
// Short names so every row is ONE line (name, slider, number); the long name (6th item) shows when you hover.
// Sections fold; "Show" hides a grass type so you can see what a slider does (owner 2026-11-22: "make grass editor shorter
// tidier and add Debug to hide grass types to see what I'm doing").
const ROWS = [
  ['Zephyr'],
  ['zephyr', 'Zephyr', ['off', 'on', 'stylized']],   // stylized = three-stylized's wide blades (stylized-grass.js)
  ['zSize', 'Size', 0.8, 4, 0.1, 'Blade size for alternate foreground grass'],
  ['zReach', 'Reach (m)', 8, 32, 1, 'How far the detailed blades extend beyond the first ground in view'],
  ['zSpacing', 'Gap (m)', 0.05, 0.2, 0.005, 'Gap between blades (smaller = thicker and slower)'],
  ['zRound', 'Tip shape', 0, 1, 0.05, 'Stylized blade tips: 0 = long needle point, 1 = short soft leaf point'],
  ['zLevels', 'Levels', 1, 3, 1, 'Detail levels: 1 = full blades everywhere, 2 or 3 = lighter farther out'],
  ['zMid', 'Level 3 at', 8, 40, 1, 'Level 3 (lightest) starts at (metres)'],
  ['zNear', 'Detail (m)', 0, 30, 1, 'Distance at which the first group of fewer, wider blades starts'],
  ['Blades'],
  ['quality', 'Detail', ['low', 'medium', 'high']],
  ['density', 'Density', 0.25, 2, 0.05],
  ['bladeWidth', 'Width', 0.5, 3, 0.05, 'Blade width'],
  ['soft', 'Softness', 0, 1, 0.05, 'Softness (0 = sharp blades, 1 = soft strokes)'],
  ['height', 'Height', 0.4, 2.5, 0.05],
  ['scale', 'Scale', 0.5, 3, 0.05],
  ['cover', 'Cover', 0.1, 1, 0.05, 'Coverage'],
  ['clumps', 'Open gaps', -0.2, 0.8, 0.01, 'Open ground between clumps'],
  ['nearReach', 'Reach (m)', 5, 56, 1, 'Reach of the Original foreground blades'],
  ['bendMax', 'Wind lean', 0, 80, 1, 'Wind lean, most (degrees)'],
  ['bendCurve', 'Bend shape', 1, 2.5, 0.05, 'Bend shape (1 curve, 2 tip)'],
  ['Tufts'],
  ['tuftStart', 'From (m)', 0, 40, 1, 'Tufts start at (metres)'],
  ['tuftReach', 'To (m)', 45, 160, 1, 'Tufts reach to (metres)'],
  ['tuftSize', 'Size', 0.5, 2.5, 0.05, 'Tuft size'],
  ['tuftSpacing', 'Spacing', 0.6, 2, 0.05, 'Tuft spacing'],
  // Far tufts section removed 2026-12-07 (owner: "fewer kinds" of grass, kept "Near blades + tufts"); savanna-grass.js no longer lays that ring
  ['Trees'],
  ['treeSoft', 'Softness', 0, 1, 0.05, 'Tree softness (0 = sharp leaf dabs, 1 = soft crowns)'],
  ['Colour and wind'],
  ['base', 'Bottom', 'color', 0, 0, 'Colour bottom'], ['tip', 'Top', 'color', 0, 0, 'Colour top'],
  ['wind', 'Wind', 0, 2, 0.05],
  ['gust', 'Gusts', 0, 2, 0.05],
  ['shadow', 'Animal shadow', 0, 1, 0.05, 'Animals: shadow on the grass'],
];
// Main block: the sliders that matter most, in plain words (the same settings are also in "More settings" below)
const MAIN = [
  ['zephyr', 'Near grass', ['off', 'on', 'stylized'], 0, 0, 'Choose which grass blades to draw near the camera'],
  ['zSize', 'Blade size', 0.8, 4, 0.1, 'Bigger blades fill the gaps and cost almost nothing'],
  ['zSpacing', 'Gap', 0.05, 0.2, 0.005, 'Space between blades: bigger = fewer blades = faster'],
  ['zRound', 'Tip shape', 0, 1, 0.05, 'Stylized blade tips: 0 = long needle point, 1 = short soft leaf point'],
  ['zReach', 'How far (m)', 8, 32, 1, 'How far the detailed blades extend beyond the first ground in view. A shorter reach is faster.'],
  ['wind', 'Wind', 0, 2, 0.05, '0 = still'],
  ['gust', 'Gusts', 0, 2, 0.05, '0 = steady wind'],
  ['base', 'Colour bottom', 'color', 0, 0, 'Colour at the root'],
  ['tip', 'Colour top', 'color', 0, 0, 'Colour at the tip'],
];
// Speed row: Zephyr gap / reach / levels in one press (Pretty = the owner's own settings of 2026-12-06)
const PRESETS = {
  Fast: { zSpacing: 0.12, zReach: 10, zLevels: 3, zMid: 8, zNear: 4 },
  Balanced: { zSpacing: 0.09, zReach: 14, zLevels: 3, zMid: 10, zNear: 6 },
  Pretty: { zSpacing: 0.07, zReach: 18, zLevels: 2, zMid: 21, zNear: 8 },
};
const PRESET_HINTS = { Fast: 'Widest gap and shortest reach', Balanced: 'Medium gap and reach', Pretty: 'Narrowest gap and longest reach' };
// the three grass types the Show row can hide (ring order in field-grass.js)
import { GRASS_LAYER_COLOURS } from './savanna-grass-overlay.js';

const TYPES = ['Blades', 'Tufts', 'Far tufts'];
const ALTERNATE_KEYS = new Set(['zSize', 'zSpacing', 'zReach', 'zLevels', 'zMid', 'zNear']);
const ORIGINAL_KEYS = new Set(['bladeWidth', 'nearReach', 'bendMax', 'bendCurve']);
const TUFT_KEYS = new Set(['tuftStart', 'tuftReach', 'tuftSize', 'tuftSpacing']);
const FAR_KEYS = new Set(['farSpacing', 'farSize', 'farCover']);
// these rebuild the blades: wait until the finger stops
const SLOW = ['zephyr', 'zSize', 'zReach', 'zSpacing', 'zNear', 'zLevels', 'zMid', 'zRound', 'density', 'quality', 'clumps', 'nearReach', 'tuftStart', 'tuftReach', 'tuftSize', 'tuftSpacing', 'farReach', 'farSpacing', 'farSize', 'farCover', 'bladeWidth'];

const CSS = `
#sgBtn{position:fixed;right:12px;bottom:64px;z-index:2000;min-width:88px;min-height:44px;padding:0 16px;border-radius:10px;
  border:1px solid #3a4250;background:#1d232c;color:#e8edf3;font:600 14px system-ui,sans-serif;cursor:pointer;white-space:nowrap}
#sgPanel{position:fixed;z-index:2001;background:#1d232c;color:#e8edf3;border:1px solid #3a4250;font:13px system-ui,sans-serif;
  display:flex;flex-direction:column;right:12px;top:72px;max-height:calc(100vh - 200px);width:330px;border-radius:12px}
#sgPanel[hidden]{display:none}
#sgPanel .sgHead{display:flex;gap:8px;align-items:center;padding:10px 12px;border-bottom:1px solid #3a4250}
#sgPanel .sgHead b{flex:1;font-size:15px;white-space:nowrap}
#sgPanel .sgHead.sgWithLayers{gap:5px}
#sgPanel .sgWithLayers button{padding-inline:8px}
#sgPanel .sgLayers[aria-pressed=true]{background:#e9b43c;color:#1b1b1b;border-color:#e9b43c}
#sgLayerKey{position:fixed;z-index:1999;top:calc(58px + env(safe-area-inset-top));left:12px;padding:6px 10px 9px;
  border:1px solid #3a4250;border-radius:10px;background:#1d232c;color:#e8edf3;font:13px system-ui,sans-serif;pointer-events:none}
#sgLayerKey[hidden]{display:none}
#sgLayerKey .sgKeyHead{display:flex;align-items:center;justify-content:space-between;gap:16px;margin-bottom:5px}
#sgLayerKey button{min-height:32px;padding:0 8px;background:#2a313c;color:inherit;border:1px solid #3a4250;border-radius:6px;font:inherit;pointer-events:auto;cursor:pointer}
#sgLayerKey ul{display:grid;grid-template-columns:auto auto;gap:5px 12px;margin:0;padding:0;list-style:none}
#sgLayerKey li{display:flex;align-items:center;gap:6px;white-space:nowrap}
#sgLayerKey li[hidden]{display:none}
#sgLayerKey li[data-off]{opacity:.65;text-decoration:line-through}
#sgLayerKey .sgLayerSwatch{width:11px;height:11px;border-radius:3px;background:var(--layer-colour,transparent);border:1px solid var(--layer-colour,#b3bfcd);box-sizing:border-box}
#sgPanel button{min-height:36px;padding:0 12px;border-radius:8px;border:1px solid #3a4250;background:#2a313c;color:#e8edf3;cursor:pointer;white-space:nowrap}
#sgPanel .sgBody{overflow-y:auto;padding:4px 12px 12px}
#sgPanel .sgPhase{display:flex;gap:8px;align-items:center;padding:6px 12px;border-bottom:1px solid #3a4250;background:#11161c}
#sgPanel .sgPhase span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#f1d58a;font-weight:600}
#sgPanel h4{margin:8px 0 2px;padding:6px 8px;font-size:12px;color:#c9d6e4;text-transform:uppercase;letter-spacing:.04em;
  background:#2a313c;border-radius:6px;cursor:pointer;user-select:none;white-space:nowrap}
#sgPanel h4::before{content:'+ ';color:#9fb0c3}
#sgPanel h4.open::before{content:'- '}
#sgPanel .sgSec[hidden]{display:none}
#sgPanel .sgShow{display:flex;gap:6px;margin:8px 0 2px}
#sgPanel .sgShow button{flex:1;padding:0 4px}
#sgPanel .sgMore{width:100%;margin:10px 0 2px}
#sgPanel .sgMore+div[hidden]{display:none}
#sgPanel .sgSpeed button[aria-pressed=true]{background:#e9b43c;color:#1b1b1b;border-color:#e9b43c}
#sgPanel .sgShow:not(.sgSpeed) button[aria-pressed=false]{background:#11161c;color:#7f8ea0;text-decoration:line-through}
#sgPanel label{display:grid;grid-template-columns:110px minmax(0,1fr) 58px;gap:0 8px;align-items:center;margin:2px 0}
#sgPanel label span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#sgPanel label.sgDisabled,#sgPanel button:disabled{opacity:.55}
#sgPanel input[type=range]{width:100%;height:26px;margin:0}
#sgPanel input[type=number]{width:58px;background:#11161c;color:#e8edf3;border:1px solid #3a4250;border-radius:6px;padding:3px}
#sgPanel input[type=color]{width:58px;height:26px;border:0;background:none;padding:0}
#sgPanel select{grid-column:2/4;min-width:0;min-height:28px;background:#11161c;color:#e8edf3;border:1px solid #3a4250;border-radius:6px}
#sgPanel .sgPatches{margin:10px 0;border:1px solid #3a4250;border-radius:8px;padding:0 8px 6px}
#sgPanel .sgPatches summary{padding:10px 0;cursor:pointer;font-weight:600}
#sgPanel .sgPatches:not([open]){padding-bottom:0}
#sgPanel .sgPatchActions{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
#sgPanel .sgPatchActions button{padding:0 8px}
#sgPanel .sgPatchNote{margin:6px 0;color:#bfc9d6;font-size:12px}
#sgPanel .sgCopyText{width:100%;min-height:76px;box-sizing:border-box;margin:6px 0;background:#11161c;color:#e8edf3}
@media (max-width:767px){
  #sgPanel{left:0;right:0;top:auto;bottom:0;width:auto;max-height:none;height:55vh;border-radius:14px 14px 0 0}
  #sgBtn{bottom:calc(64px + env(safe-area-inset-bottom))}
  #sgPanel input[type=range]{height:36px}
  #sgLayerKey button{min-height:40px}
}`;

export function createSavannaGrassPanel(grass, getPosition) {
  const S = grass.settings;
  const st = document.createElement('style'); st.textContent = CSS; document.head.appendChild(st);
  const btn = document.createElement('button'); btn.id = 'sgBtn'; btn.textContent = 'Tall grass';
  const panel = document.createElement('div'); panel.id = 'sgPanel'; panel.hidden = true;
  panel.innerHTML = '<div class="sgHead"><b>Tall grass</b><button data-a="copy">Copy</button><button data-a="reset">Reset</button><button data-a="close">Close</button></div><div class="sgPhase"><span></span><button data-a="all" title="Copy these settings to day, sunset and night">Use for all times</button></div><div class="sgBody"></div>';
  const body = panel.querySelector('.sgBody'), inputs = {}, controlRows = [];
  let layersButton, layerKey, layerRows;
  if (grass.patchEditor) {
    const head = panel.querySelector('.sgHead');
    head.classList.add('sgWithLayers');
    layersButton = document.createElement('button');
    layersButton.type = 'button';
    layersButton.className = 'sgLayers';
    layersButton.textContent = 'Layers';
    layersButton.title = 'Show grass layer colours';
    layersButton.setAttribute('aria-pressed', 'false');
    layersButton.setAttribute('aria-controls', 'sgLayerKey');
    head.insertBefore(layersButton, head.querySelector('[data-a="copy"]'));

    layerKey = document.createElement('aside');
    layerKey.id = 'sgLayerKey';
    layerKey.hidden = true;
    layerKey.setAttribute('aria-label', 'Grass layer key');
    layerKey.innerHTML = '<div class="sgKeyHead"><strong>Grass layers</strong><button type="button" aria-label="Hide grass layer colours">Hide</button></div><ul></ul>';
    const list = layerKey.querySelector('ul');
    layerRows = [...GRASS_LAYER_COLOURS, null].map(colour => {
      const row = document.createElement('li');
      const swatch = document.createElement('span');
      swatch.className = 'sgLayerSwatch';
      swatch.setAttribute('aria-hidden', 'true');
      if (colour) swatch.style.setProperty('--layer-colour', colour);
      const name = document.createElement('span');
      if (!colour) name.textContent = 'Ground paint';
      row.append(swatch, name);
      list.append(row);
      return { row, name };
    });
    layersButton.onclick = () => {
      const enabled = layerKey.hidden;
      grass.setLayerOverlay(enabled);
      layerKey.hidden = !enabled;
      layersButton.setAttribute('aria-pressed', String(enabled));
      refreshContext();
    };
    layerKey.querySelector('button').onclick = () => {
      layersButton.click();
      (panel.hidden ? btn : layersButton).focus({ preventScroll: true });
    };
  }
  const copyNote = document.createElement('p');
  copyNote.className = 'sgPatchNote';
  copyNote.setAttribute('role', 'status');
  copyNote.hidden = true;
  const copyText = document.createElement('textarea');
  copyText.className = 'sgCopyText';
  copyText.setAttribute('aria-label', 'Grass settings to copy');
  copyText.readOnly = true;
  copyText.hidden = true;
  body.append(copyNote, copyText);
  let timer = 0;
  const pending = new Map();
  const cancelPending = () => { clearTimeout(timer); pending.clear(); };
  const flushPending = () => {
    clearTimeout(timer);
    for (const [key, v] of pending) grass.set(key, v);
    pending.clear();
    refreshContext();
  };
  // density / detail rebuild the blades and clumps redo the grass map: wait until the finger stops
  const value = (key) => grass.effective ? grass.effective(key) : S[key];
  const change = (key, v) => {
    if (SLOW.includes(key)) {
      pending.set(key, v);
      clearTimeout(timer);
      timer = setTimeout(flushPending, 250);
    } else grass.set(key, v);
    refreshContext();
    // the first change at Sunset or Night gives that time its own set: drop the "(same as Day)" note
    const p = grass.phaseInfo?.(), line = panel.querySelector('.sgPhase span');
    if (p && line && p.phase !== 0) line.textContent = 'Editing: ' + p.name;
  };
  // Speed row (owner 2026-12-06 "I don't feel like spending 1 h with settings"): one press sets Zephyr's gap, reach and
  // detail levels; the sliders below follow, so it can still be fine-tuned
  const speed = document.createElement('div'); speed.className = 'sgShow sgSpeed';
  const modeNote = document.createElement('p');
  modeNote.className = 'sgPatchNote';
  modeNote.hidden = true;
  const editingValue = key => pending.get(key) ?? value(key);
  const alternateChoices = grass.zephyrAvailable === false ? 'Stylized or Cortiz' : 'Zephyr, Stylized or Cortiz';
  const inactiveReason = (key, context) => {
    if (key === 'zephyr' && context.locked) return 'Locked scenes use Original foreground blades';
    if (ALTERNATE_KEYS.has(key) && !context.alternate) return 'Choose ' + alternateChoices + ' to use this control';
    if (key === 'zNear' && editingValue('zLevels') < 2) return 'Requires two or three detail levels';
    if (key === 'zMid' && editingValue('zLevels') < 3) return 'Requires three detail levels';
    if (ORIGINAL_KEYS.has(key) && context.alternate) return 'Applies to the Original foreground blades';
    if ((TUFT_KEYS.has(key) || key === 'farReach' || FAR_KEYS.has(key)) && !context.paintedTufts) return 'Requires Painted tufts in Exploring grass';
    if ((key === 'farReach' || FAR_KEYS.has(key)) && editingValue('quality') === 'low') return 'Requires Medium or High grass detail';
    if (FAR_KEYS.has(key) && !context.farTufts) return 'Increase the far tuft distance to show this layer';
    return '';
  };
  const refreshContext = () => {
    const context = grass.controlContext?.();
    for (const b of speed.children) {
      const preset = PRESETS[b.textContent];
      b.disabled = context ? !context.alternate : false;
      b.title = b.disabled ? 'Choose ' + alternateChoices + ' to use this preset' : PRESET_HINTS[b.textContent];
      b.setAttribute('aria-pressed', String(!b.disabled && Object.keys(preset).every(k => editingValue(k) === preset[k])));
    }
    if (!context) return;
    for (const key of ['nearReach', 'tuftStart', 'tuftReach']) {
      for (const set of inputs[key] ?? []) set(editingValue(key));
    }
    modeNote.hidden = context.alternate;
    modeNote.textContent = context.locked ? 'Locked scenes use Original grass.' : 'For Original grass, open More settings and use Blades.';
    for (const { key, lab, description } of controlRows) {
      const reason = inactiveReason(key, context);
      lab.classList.toggle('sgDisabled', Boolean(reason));
      lab.title = reason || description;
      lab.firstElementChild.title = lab.title;
      for (const input of lab.querySelectorAll('input, select')) input.disabled = Boolean(reason);
    }
    const layers = context.paintedTufts ? TYPES : ['Blades', 'Mid grass', 'Outer grass'];
    for (const [i, b] of [...show.children].entries()) {
      b.textContent = layers[i];
      b.title = 'Toggle ' + layers[i].toLowerCase();
      b.disabled = i === 1 ? !context.middleGrass : i === 2 && !(context.paintedTufts ? context.farTufts : context.outerGrass);
      b.hidden = i === 2 && context.paintedTufts;   // painted tufts: there is no far tuft layer any more
      if (layerRows) {
        const { row, name } = layerRows[i];
        name.textContent = layers[i];
        row.hidden = b.disabled;
        const off = context.layersShown[i] === false;
        row.toggleAttribute('data-off', off);
        row.setAttribute('aria-label', layers[i] + (off ? ', hidden' : ''));
      }
    }
  };
  for (const name in PRESETS) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.title = PRESET_HINTS[name];
    b.onclick = () => { flushPending(); for (const [k, v] of Object.entries(PRESETS[name])) grass.set(k, v); showPhase(); };
    speed.appendChild(b);
  }
  body.append(speed, modeNote);
  // one slider, select or colour row; a key can have two rows (Main and More), kept in step through inputs[key]
  const addRow = ([key, name, a, b, step, hint], parent) => {
    const lab = document.createElement('label'), sets = inputs[key] ??= [];
    const description = key === 'zRound' && grass.patchEditor ? 'Rounds the ends of the blades in all four grass modes. Higher values are rounder.' : hint || name;
    lab.innerHTML = `<span title="${description}">${name}</span>`;
    controlRows.push({ key, lab, description });
    const both = (v) => { for (const s of sets) s(v); };
    if (a === 'color') {
      const c = document.createElement('input'); c.type = 'color'; c.value = S[key];
      c.oninput = () => { change(key, c.value); both(c.value); };
      lab.append(document.createElement('i'), c); sets.push((v) => { c.value = v; });
    } else if (Array.isArray(a)) {
      const s = document.createElement('select');
      const choices = key === 'zephyr' && grass.patchEditor
        ? [...a.filter(mode => mode !== 'on' || grass.zephyrAvailable !== false), 'cortiz'] : a;
      const grassNames = { off: 'Original', on: 'Zephyr', stylized: 'Stylized', cortiz: 'Cortiz' };
      for (const o of choices) s.add(new Option(key === 'zephyr' ? grassNames[o] : o[0].toUpperCase() + o.slice(1), o));
      s.value = S[key]; s.onchange = () => { change(key, s.value); both(s.value); };
      lab.append(s); sets.push((v) => { s.value = v; });
    } else {
      const r = document.createElement('input'); r.type = 'range'; r.min = a; r.max = b; r.step = step; r.value = value(key);
      const n = document.createElement('input'); n.type = 'number'; n.min = a; n.max = b; n.step = step; n.value = value(key);
      r.oninput = () => { change(key, +r.value); both(r.value); };
      n.onchange = () => {
        if (!Number.isFinite(n.valueAsNumber)) { both(pending.get(key) ?? value(key)); return; }
        r.value = n.value;
        change(key, r.valueAsNumber);
        both(r.value);
      };
      lab.append(r, n); sets.push((v) => { r.value = v; n.value = v; });
    }
    parent.appendChild(lab);
  };
  // Main block (owner 2026-12-06 "keep the extra settings, but make it easier to use"): the few sliders that matter, in
  // plain words; everything else is under "More settings" (open or shut is remembered in this browser)
  for (const row of MAIN) addRow(row, body);

  if (grass.patchEditor) {
    const editor = grass.patchEditor;
    const patches = document.createElement('details');
    patches.className = 'sgPatches';
    patches.innerHTML = '<summary>Grass patches</summary><label><span>Area</span><select></select></label><p class="sgPatchNote"></p><div class="sgPatchRows"></div><div class="sgPatchActions"><button type="button" data-patch="add">Add area here</button><button type="button" data-patch="reset">Reset area</button><button type="button" data-patch="inherit" hidden>Use map defaults</button><button type="button" data-patch="remove" hidden>Remove</button></div>';
    const area = patches.querySelector('select'), rows = patches.querySelector('.sgPatchRows');
    const add = patches.querySelector('[data-patch="add"]');
    const reset = patches.querySelector('[data-patch="reset"]');
    const remove = patches.querySelector('[data-patch="remove"]');
    const inherit = patches.querySelector('[data-patch="inherit"]');
    const note = patches.querySelector('.sgPatchNote');
    const showInheritance = id => {
      const local = id !== 'global', overridden = editor.hasOverrides(id);
      inherit.hidden = !local || !overridden;
      note.textContent = local
        ? overridden ? 'Edited settings replace the map defaults here.' : 'This area follows the map defaults.'
        : 'Local edits can override these values.';
    };
    const showArea = (id = 'global') => {
      area.replaceChildren(new Option('Map default', 'global'), ...editor.areas.map(({ name, id }) => new Option(name, id)));
      area.value = id;
      const values = editor.get(id);
      const fields = id === 'global' ? editor.fields : { radius: editor.radius, ...editor.fields };
      rows.replaceChildren();
      for (const [key, { label, min, max, step }] of Object.entries(fields)) {
        const row = document.createElement('label'), name = document.createElement('span');
        name.textContent = label;
        const range = document.createElement('input'), number = document.createElement('input');
        range.type = 'range'; number.type = 'number';
        for (const input of [range, number]) {
          input.min = min; input.max = max; input.step = step; input.value = values[key];
        }
        range.oninput = () => { editor.set(id, key, range.valueAsNumber); number.value = range.value; showInheritance(id); };
        number.onchange = () => { editor.set(id, key, number.valueAsNumber); range.value = number.value = editor.get(id)[key]; showInheritance(id); };
        row.append(name, range, number);
        rows.append(row);
      }
      add.disabled = !editor.canAdd;
      add.title = editor.canAdd ? 'Center a new area where the camera is' : 'Remove a custom area to add another';
      remove.hidden = !editor.isCustom(id);
      showInheritance(id);
    };
    area.onchange = () => showArea(area.value);
    add.onclick = () => {
      const position = getPosition?.();
      if (!position) return;
      const id = editor.add(position.x, position.z);
      if (id) showArea(id);
    };
    reset.onclick = () => { const id = area.value; editor.reset(id); showArea(id); };
    inherit.onclick = () => { const id = area.value; editor.useMapDefaults(id); showArea(id); };
    remove.onclick = () => { editor.remove(area.value); showArea(); };
    showArea();
    body.append(patches);
  }

  const moreBtn = document.createElement('button'); moreBtn.type = 'button'; moreBtn.className = 'sgMore';
  const more = document.createElement('div');
  let moreOpen = false; try { moreOpen = localStorage.getItem('savannaTallGrassMore') === '1'; } catch (e) {}
  const showMore = () => { more.hidden = !moreOpen; moreBtn.textContent = moreOpen ? 'Fewer settings' : 'More settings'; };
  moreBtn.onclick = () => { moreOpen = !moreOpen; showMore(); try { localStorage.setItem('savannaTallGrassMore', moreOpen ? '1' : '0'); } catch (e) {} };
  showMore(); body.append(moreBtn, more);
  // Show row: hide a grass type to see what the others do (not saved: everything shows again after a reload)
  const show = document.createElement('div'); show.className = 'sgShow';
  TYPES.forEach((name, i) => {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = name; b.title = 'Show or hide: ' + name;
    b.setAttribute('aria-pressed', 'true');
    b.onclick = () => { const on = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(on)); grass.setTypeShown?.(i, on); };
    show.appendChild(b);
  });
  more.appendChild(show);
  // sections fold; which ones are open is remembered in this browser
  let open = ['Zephyr', 'Blades'];
  try { open = JSON.parse(localStorage.getItem('savannaTallGrassOpen')) || open; } catch (e) {}
  let section = more;
  for (const row of ROWS) {
    if (row.length === 1) {
      const h = document.createElement('h4'), sec = document.createElement('div'); h.textContent = row[0] === 'Zephyr' && grass.zephyrAvailable === false ? 'Near blades' : row[0]; sec.className = 'sgSec';
      sec.hidden = !open.includes(row[0]); h.classList.toggle('open', !sec.hidden);
      h.onclick = () => {
        sec.hidden = !sec.hidden; h.classList.toggle('open', !sec.hidden);
        open = open.filter((n) => n !== row[0]); if (!sec.hidden) open.push(row[0]);
        try { localStorage.setItem('savannaTallGrassOpen', JSON.stringify(open)); } catch (e) {}
      };
      more.append(h, sec); section = sec; continue;
    }
    if (row[0] !== 'zephyr' || grass.zephyrAvailable !== false) addRow(row, section);
  }
  // Day, Sunset and Night each keep their own settings (owner 2026-11-22): the line under the title says which set the
  // sliders are editing; it follows the time of day showing in the game
  const phaseLine = panel.querySelector('.sgPhase span');
  const showPhase = () => {
    const p = grass.phaseInfo?.(); if (!p) { phaseLine.textContent = ''; return; }
    phaseLine.textContent = 'Editing: ' + p.name + (p.own ? '' : ' (same as Day)');
    for (const k in inputs) for (const set of inputs[k]) set(value(k));
    refreshContext();
  };
  grass.onBeforePhase = flushPending;
  grass.onPhase = showPhase;
  let copyLabelTimer;
  const copySettings = async button => {
    flushPending();
    clearTimeout(copyLabelTimer);
    const text = JSON.stringify(grass.exportSettings?.() ?? S, null, 1);
    let copied = false;
    button.disabled = true;
    copyNote.hidden = true;
    copyText.hidden = true;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        copied = true;
      }
    } catch {}
    if (!copied) {
      copyText.value = text;
      copyText.hidden = false;
      copyText.focus();
      copyText.select();
      try { copied = document.execCommand('copy'); } catch {}
    }
    button.disabled = false;
    copyText.hidden = copied;
    if (!copied) {
      copyNote.hidden = false;
      copyNote.textContent = 'Clipboard access is unavailable. Copy the selected settings.';
    }
    if (copied) button.focus({ preventScroll: true });
    button.textContent = copied ? 'Copied' : 'Copy';
    copyLabelTimer = setTimeout(() => { button.textContent = 'Copy'; }, 1500);
  };
  panel.onclick = (e) => {
    const act = e.target.dataset?.a;
    if (act === 'all') { flushPending(); grass.useForAllTimes?.(); showPhase(); e.target.textContent = 'Done'; setTimeout(() => { e.target.textContent = 'Use for all times'; }, 1500); }
    if (act === 'close') { flushPending(); panel.hidden = true; }
    if (act === 'reset') { cancelPending(); grass.reset(); showPhase(); }
    if (act === 'copy') copySettings(e.target);
  };
  // on opening, re-read values that can change elsewhere (Detail level defaults, the Settings menu's Tuft distance)
  btn.onclick = () => { panel.hidden = !panel.hidden; if (!panel.hidden) showPhase(); };
  document.body.append(btn, panel);
  if (layerKey) document.body.append(layerKey);
  return { btn, panel, refreshContext, setVisible(v) {
    btn.hidden = !v;
    if (!v) {
      panel.hidden = true;
      if (layerKey && !layerKey.hidden) layersButton.click();
    }
  } };
}
