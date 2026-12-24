/*
 * Settings panel — the client's behaviour options, skinned with the industrial theme.
 *
 *   const panel = mountPreferencesPanel({
 *     getSettings: () => settings,
 *     onChange: (settings, path) => {},
 *     onOpen, onClose, save, getCatalog, getAccount, getRarityColor
 *   });
 *
 * Every row in TABS is one setting on the shared `settings` object (paths are
 * dotted, e.g. "aim.fov", "visuals.mode", "skins.hat"). `settings` stays
 * nested and is the single source of truth; the panel reads values through
 * opts.getSettings() and writes them straight onto that object.
 */
function mountPreferencesPanel(opts) {
  'use strict';
  opts = opts || {};
  const onChange = typeof opts.onChange === 'function' ? opts.onChange : function () {};
  const onOpen = typeof opts.onOpen === 'function' ? opts.onOpen : function () {};
  const onClose = typeof opts.onClose === 'function' ? opts.onClose : function () {};
  const saveHook = typeof opts.save === 'function' ? opts.save : null;
  const getSettings = typeof opts.getSettings === 'function' ? opts.getSettings : function () { return {}; };
  const getCatalog = typeof opts.getCatalog === 'function' ? opts.getCatalog : function () { return null; };
  const getAccount = typeof opts.getAccount === 'function' ? opts.getAccount : function () { return null; };
  const getRarityColor = typeof opts.getRarityColor === 'function' ? opts.getRarityColor : function () { return ''; };

  // ---------------------------------------------------------------------------
  // Row definitions (the cheat's real features)
  // ---------------------------------------------------------------------------

  const SLOT_DEFS = [
    { id: 'primary', label: 'Primary', kind: 'weapon', which: 'primary' },
    { id: 'secondary', label: 'Secondary', kind: 'weapon', which: 'secondary' },
    { id: 'melee', label: 'Melee', type: 3 },
    { id: 'hat', label: 'Hat', type: 1 },
    { id: 'head', label: 'Head', type: 15 },
    { id: 'body', label: 'Body', type: 2 },
    { id: 'face', label: 'Face', type: 7 },
    { id: 'back', label: 'Back', type: 14 },
    { id: 'waist', label: 'Waist', type: 6 },
    { id: 'pet', label: 'Pet', type: 9 },
    { id: 'wrist', label: 'Wrist', type: 11 },
    { id: 'shoe', label: 'Shoes', type: 8 },
    { id: 'dye', label: 'Dye', type: 5 },
    { id: 'card', label: 'Card', type: 16 }
  ];
  const SLOT_MAP = {};
  for (let i = 0; i < SLOT_DEFS.length; i++) SLOT_MAP[SLOT_DEFS[i].id] = SLOT_DEFS[i];

  const range = function (path, label, def, min, max, step, unit, help) {
    return { type: 'range', path: path, label: label, def: def, min: min, max: max, step: step, unit: unit, help: help || '' };
  };
  const choice = function (path, label, def, options, help) {
    return { type: 'choice', path: path, label: label, def: def, options: options, help: help || '' };
  };
  const toggle = function (path, label, def, help) {
    return { type: 'toggle', path: path, label: label, def: def, help: help || '' };
  };

  const TABS = [
    { id: 'aim', label: 'Aim', groups: [
      ['Aim assist', toggle('aim.enabled', 'Enable aim assist', true, 'Gentle tracking while aiming down sights. It never fires for you.')],
      ['Tracking', range('aim.fov', 'Field of view', 7, 1, 12, 0.5, '°', 'How far from the crosshair targets can be picked up.'),
        range('aim.smoothing', 'Smoothness', 6, 1, 15, 1, '', 'Higher values make the pull slower and softer.'),
        range('aim.reaction', 'Reaction', 140, 0, 300, 10, 'ms', 'Pause before tracking a newly spotted target.')],
      ['Aim point', choice('aim.point', 'Aim point', 'upper', ['chest', 'upper', 'head'], 'Where on the target the tracking settles.')],
      ['Behaviour', toggle('aim.visibleOnly', 'Visible targets only', true, 'Skip anyone behind cover.'),
        toggle('aim.teamCheck', 'Respect teams', true, 'Never track teammates.'),
        toggle('aim.bots', 'Include bots', true, 'Also track AI players.'),
        toggle('aim.humanize', 'Organic motion', true, 'Add faint natural drift.'),
        toggle('aim.recoil', 'Recoil compensation', true, 'Counter camera kick while tracking.'),
        toggle('aim.showFov', 'Show FOV guide', false, 'Faint dashed circle at the pickup range.')]
    ] },
    { id: 'visuals', label: 'Visuals', groups: [
      ['Enemy markers', choice('visuals.mode', 'Style', 'dots', ['off', 'dots', 'boxes'], 'Small, low-contrast markers drawn over other players.')],
      ['Marker settings', range('visuals.opacity', 'Marker opacity', 0.65, 0.15, 1, 0.05, '', 'Lower values keep the markers quieter.'),
        toggle('visuals.walls', 'Through walls', false, 'Show markers behind cover too.'),
        toggle('visuals.teamCheck', 'Respect teams', true, 'Hide teammates in team modes.'),
        toggle('visuals.bots', 'Include bots', true, 'Mark AI players as well.'),
        toggle('visuals.distance', 'Show distance', false, 'Small range label under boxes.')]
    ] },
    { id: 'appearance', label: 'Appearance', groups: [
      ['Skin slots', { type: 'slots' }]
    ] },
    { id: 'system', label: 'System', groups: [
      ['Item menus', toggle('unlockNative', 'Unlock item menus', false, 'Shows every catalog item in the game\'s own loadout and inventory screens. Client-side only.')],
      ['Info', { type: 'info' }]
    ] }
  ];

  const ROWS = {};
  for (let ti = 0; ti < TABS.length; ti++) {
    for (let gi = 0; gi < TABS[ti].groups.length; gi++) {
      const group = TABS[ti].groups[gi];
      for (let ri = 1; ri < group.length; ri++) {
        if (group[ri] && group[ri].path) ROWS[group[ri].path] = group[ri];
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Settings access (dotted paths on the nested settings object)
  // ---------------------------------------------------------------------------

  function sGet(path) {
    const settings = getSettings();
    if (settings && Object.prototype.hasOwnProperty.call(settings, path)) return settings[path];
    const parts = path.split('.');
    let cur = settings;
    for (let i = 0; i < parts.length; i++) cur = cur && cur[parts[i]];
    return cur;
  }
  function sSet(path, value) {
    const settings = getSettings();
    if (settings && Object.prototype.hasOwnProperty.call(settings, path)) { settings[path] = value; return; }
    const parts = path.split('.');
    let cur = settings;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
  }

  // ---------------------------------------------------------------------------
  // Styles (industrial theme)
  // ---------------------------------------------------------------------------

  const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
dialog {
  --ink: #17252e; --soft: #465862; --panel: #e3e8e8; --strip: #b4c1c5; --hover: #d3dcde; --line: #a3b1b6; --blue: #1552ad;
  width: min(940px, calc(100vw - 24px)); height: min(620px, calc(100vh - 24px)); max-width: none; max-height: none;
  padding: 0; border: 2px solid var(--ink); background: var(--panel); color: var(--ink); overflow: hidden;
  font: 15px/1.3 Bahnschrift, "DIN Alternate", "Roboto Condensed", "Arial Narrow", sans-serif;
}
dialog[open] { display: grid; grid-template: auto minmax(0, 1fr) auto / minmax(0, 1fr); }
dialog::backdrop { background: rgba(12, 24, 32, .45); }
button, input { font: inherit; color: inherit; }
button { cursor: pointer; border-radius: 0; }
:focus-visible { outline: 2px solid var(--blue); outline-offset: 2px; }
.top { display: flex; align-items: flex-end; background: var(--strip); border-bottom: 2px solid var(--ink); }
h1 { margin: 0; padding: 12px 24px 10px 16px; font-size: 21px; font-weight: 700; line-height: 1; }
.tabs { display: flex; flex: 1; min-width: 0; overflow-x: auto; }
.tabs button { padding: 11px 14px 9px; border: 0; background: none; white-space: nowrap; }
.tabs button:hover { background: #c5cfd2; }
.tabs button[aria-selected=true] { background: var(--ink); color: #fff; }
.tabs button:focus-visible { outline-offset: -4px; }
.tabs button[aria-selected=true]:focus-visible { outline-color: #fff; }
.close { padding: 11px 16px 9px; border: 0; background: none; }
.close:hover { background: var(--ink); color: #fff; }
.body { display: grid; grid-template-columns: minmax(0, 1fr) 372px; min-height: 0; }
.pane { overflow-y: auto; padding: 4px 0 20px; scrollbar-color: var(--line) transparent; }
h2 { margin: 0; padding: 16px 16px 5px; font-size: 17px; font-weight: 700; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 36px; padding: 3px 16px; }
.row:hover, .row:focus-within { background: var(--hover); }
.row > span:first-child { flex: 0 1 auto; }
.ctl { display: flex; align-items: center; gap: 8px; }
.num { display: flex; align-items: center; width: 74px; }
.num input { width: 52px; padding: 3px 5px; border: 1px solid var(--line); border-radius: 0; background: #f6f8f8; text-align: right; font-variant-numeric: tabular-nums; appearance: textfield; -moz-appearance: textfield; }
.num input::-webkit-inner-spin-button { display: none; }
.num i { font-style: normal; padding-left: 4px; color: var(--soft); }
input[type=range] { width: 172px; height: 24px; margin: 0; appearance: none; -webkit-appearance: none; background: linear-gradient(var(--soft), var(--soft)) center / 100% 2px no-repeat; cursor: pointer; }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 9px; height: 20px; background: var(--blue); }
input[type=range]::-moz-range-thumb { width: 9px; height: 20px; border: 0; border-radius: 0; background: var(--blue); }
input[type=checkbox] { width: 19px; height: 19px; margin: 0; accent-color: var(--blue); cursor: pointer; }
.choice { display: flex; flex-wrap: wrap; border: 0; margin: 0; padding: 0; }
.choice label { position: relative; cursor: pointer; }
.choice input { position: absolute; inset: 0; width: 100%; height: 100%; margin: 0; opacity: 0; cursor: pointer; }
.choice span { display: block; padding: 4px 9px; }
.choice label:hover span { background: #bfcbce; }
.choice input:checked + span { background: var(--ink); color: #fff; }
.choice input:focus-visible + span { outline: 2px solid var(--blue); outline-offset: 1px; }
.row.stack { flex-direction: column; align-items: stretch; gap: 2px; padding-bottom: 8px; }
.slot-row { display: flex; flex-wrap: wrap; gap: 4px; padding: 4px 16px 8px; }
.slot { padding: 4px 9px; border: 1px solid var(--line); background: #f6f8f8; font-size: 13px; }
.slot:hover { border-color: var(--ink); }
.slot.active { background: var(--ink); color: #fff; border-color: var(--ink); }
.slot.overridden::after { content: " *"; }
.skin-tools { display: flex; align-items: center; gap: 8px; padding: 4px 16px 8px; }
.skin-tools input[type=search] { flex: 1; min-width: 0; padding: 6px 8px; border: 1px solid var(--line); border-radius: 0; background: #f6f8f8; }
.skin-tools input[type=search]::placeholder { color: var(--soft); opacity: 1; }
.skin-tools .count { color: var(--soft); font-size: 13px; white-space: nowrap; }
.item-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 2px; padding: 0 16px; }
.item { display: flex; align-items: center; gap: 8px; min-width: 0; padding: 4px 6px; border: 1px solid transparent; background: none; text-align: left; font-size: 13px; }
.item:hover { background: var(--hover); border-color: var(--line); }
.item.selected { background: var(--ink); color: #fff; border-color: var(--ink); }
.item .swatch { flex: none; width: 12px; height: 12px; border: 1px solid var(--line); }
.item .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.skin-actions { display: flex; gap: 8px; padding: 8px 16px 4px; }
.skin-actions button { padding: 5px 12px; border: 1px solid var(--line); background: #f6f8f8; }
.skin-actions button:hover { border-color: var(--ink); }
.side { border-left: 2px solid var(--ink); display: flex; flex-direction: column; }
.side canvas { display: block; width: 100%; height: 410px; flex: none; border-bottom: 2px solid var(--ink); }
.help { margin: 0; padding: 14px 16px; min-height: 66px; }
.foot { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 42px; padding: 0 16px; border-top: 2px solid var(--ink); }
.foot p { margin: 0; }
.link { padding: 5px 0; border: 0; background: none; color: var(--blue); text-decoration: underline; text-underline-offset: 3px; }
@media (max-width: 760px) {
  .top { flex-wrap: wrap; } h1 { flex: 1; order: 0; } .close { order: 1; } .tabs { order: 2; flex-basis: 100%; }
  .body { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr); }
  .side { order: -1; border-left: 0; } .side canvas { height: 170px; } .help { display: none; }
  .item-grid { grid-template-columns: 1fr; }
  .row { flex-wrap: wrap; }
}`;

  function h(tag, props) {
    const node = document.createElement(tag);
    if (props) {
      for (const k in props) {
        if (k === 'text' || k === 'textContent') node.textContent = props[k];
        else if (k === 'className') node.className = props[k];
        else node.setAttribute(k, props[k]);
      }
    }
    for (let i = 2; i < arguments.length; i++) {
      const kid = arguments[i];
      if (kid == null) continue;
      node.append(kid);
    }
    return node;
  }

  // ---------------------------------------------------------------------------
  // State
  // ---------------------------------------------------------------------------

  let tab = TABS[0];
  let uiOpen = false;
  let updaters = [];
  let slot = 'primary';
  let query = '';
  let maxShown = 60;
  const pageSize = 60;
  const itemEls = new Map();
  let savedTimer = 0;
  let saveTimer = 0;
  let saveDirty = false;

  const host = h('div');
  const root = host.attachShadow({ mode: 'closed' });
  root.innerHTML = '<style>' + CSS + '</style>' +
    '<dialog aria-labelledby="title">' +
    '<div class="top"><h1 id="title">Settings</h1><div class="tabs" role="tablist" aria-label="Settings sections"></div><button type="button" class="close">Close</button></div>' +
    '<div class="body">' +
    '<div class="pane" id="pane" role="tabpanel"></div>' +
    '<div class="side"><canvas role="img" aria-label="Preview of the current markers, skins and options"></canvas><p class="help"></p></div>' +
    '</div>' +
    '<div class="foot"><p role="status"></p><button type="button" class="link reset"></button></div>' +
    '</dialog>';

  const dialog = root.querySelector('dialog');
  const $pane = root.querySelector('.pane');
  const $tabs = root.querySelector('.tabs');
  const $help = root.querySelector('.help');
  const $status = root.querySelector('[role=status]');
  const $canvas = root.querySelector('.side canvas');
  const $reset = root.querySelector('.reset');
  const $close = root.querySelector('.close');

  function say(text) { $status.textContent = text; }
  function sync() { for (let i = 0; i < updaters.length; i++) updaters[i](); if (uiOpen) drawPreview(); }

  // ---------------------------------------------------------------------------
  // Catalog helpers
  // ---------------------------------------------------------------------------

  function catalog() {
    const live = getCatalog();
    return Array.isArray(live) ? live : [];
  }
  function slotItems(slotId) {
    const def = SLOT_MAP[slotId];
    if (!def) return [];
    const list = catalog();
    const out = [];
    for (let i = 0; i < list.length; i++) {
      const it = list[i];
      if (!it) continue;
      // Weapon slots list every gun skin, not just the one the current class carries.
      if (def.kind === 'weapon') { if (it.type == null || it.type === 0) out.push(it); }
      else if (it.type === def.type) out.push(it);
    }
    return out;
  }
  // Weapon name for a skin's weapon id (1-based in the catalog); used to group labels.
  function weaponName(weaponId) {
    if (typeof opts.getWeaponName !== 'function') return '';
    try { return opts.getWeaponName(weaponId) || ''; } catch (e) { return ''; }
  }
  function itemByIndex(index) {
    const list = catalog();
    if (index == null || index < 0) return null;
    const it = list[index];
    return it && (it.index == null || it.index === index) ? it : null;
  }
  function rarityColor(item) {
    const live = getRarityColor(item);
    if (typeof live === 'string' && live) return live;
    const colors = ['#7f8a9b', '#6fa8dc', '#8f7fd8', '#e7a53d', '#e06c6c'];
    return colors[Math.min(colors.length - 1, Math.max(0, (item && item.rarity) || 0))];
  }

  // ---------------------------------------------------------------------------
  // Save / assign
  // ---------------------------------------------------------------------------

  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    if (!saveDirty) return;
    saveDirty = false;
    if (saveHook) {
      try { saveHook(getSettings()); } catch (e) {}
    }
  }
  function scheduleSave() {
    saveDirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = 0; saveNow(); }, 60);
  }
  function setSavedIndicator() {
    const node = root.querySelector('.saved');
    if (!node) return;
    node.classList.add('show');
    if (savedTimer) clearTimeout(savedTimer);
    savedTimer = setTimeout(function () { savedTimer = 0; if (root.querySelector('.saved')) root.querySelector('.saved').classList.remove('show'); }, 1100);
  }

  function clean(row, v, fallback) {
    switch (row.type) {
      case 'range':
        if (typeof v !== 'number' || !isFinite(v)) return fallback;
        return Number((Math.round(Math.min(row.max, Math.max(row.min, v)) / row.step) * row.step).toFixed(6));
      case 'toggle': return typeof v === 'boolean' ? v : fallback;
      case 'choice': return row.options.indexOf(v) !== -1 ? v : fallback;
      default: return fallback;
    }
  }

  function assign(values, message) {
    const before = {};
    for (const path in values) {
      if (!ROWS[path]) continue;
      before[path] = sGet(path);
      const v = clean(ROWS[path], values[path], sGet(path));
      if (v !== sGet(path)) sSet(path, v);
    }
    let changed = false;
    for (const path in before) if (sGet(path) !== before[path]) changed = true;
    if (changed) {
      saveDirty = true;
      saveNow();
      if (message !== undefined) say(message || '');
      const last = Object.keys(values).filter(function (p) { return sGet(p) !== before[p]; }).pop();
      onChange(getSettings(), last || null);
    }
    sync();
    return before;
  }

  function reset(current) {
    const values = {};
    for (const path in ROWS) if (!current || current.groups.some(function (g) { return g.indexOf(ROWS[path]) !== -1; })) values[path] = ROWS[path].def;
    const before = assign(values, (current ? current.label : 'All settings') + ' reset.');
    let same = true;
    for (const path in values) if (before[path] !== sGet(path)) same = false;
    if (same) { say('Already at defaults.'); return; }
    const undo = h('button', { type: 'button', className: 'link', textContent: 'Undo' });
    undo.onclick = function () { assign(before, 'Reset undone.'); };
    $status.append(' ', undo);
  }

  // ---------------------------------------------------------------------------
  // Controls
  // ---------------------------------------------------------------------------

  const CONTROLS = {
    range: function (row) {
      const attrs = { min: row.min, max: row.max, step: row.step };
      const slider = h('input', Object.assign({ type: 'range', ariaLabel: row.label }, attrs));
      const num = h('input', Object.assign({ type: 'number', ariaLabel: row.label + ' value' }, attrs));
      slider.oninput = function () { assign({ [row.path]: slider.valueAsNumber }, ''); };
      num.onchange = function () { assign({ [row.path]: num.valueAsNumber }, ''); };
      updaters.push(function () { slider.value = num.value = sGet(row.path); });
      return h('span', { className: 'ctl' }, slider, h('span', { className: 'num' }, num, h('i', { textContent: row.unit })));
    },
    toggle: function (row) {
      const box = h('input', { type: 'checkbox' });
      box.onchange = function () { assign({ [row.path]: box.checked }, ''); };
      updaters.push(function () { box.checked = !!sGet(row.path); });
      return box;
    },
    choice: function (row) {
      const set = h('div', { className: 'choice', role: 'radiogroup', ariaLabel: row.label });
      row.options.forEach(function (option) {
        const radio = h('input', { type: 'radio', name: row.path });
        radio.onchange = function () { assign({ [row.path]: option }, ''); };
        updaters.push(function () { radio.checked = sGet(row.path) === option; });
        set.append(h('label', {}, radio, h('span', { textContent: option.charAt(0).toUpperCase() + option.slice(1) })));
      });
      return set;
    }
  };

  // ---------------------------------------------------------------------------
  // Skin browser (Appearance tab)
  // ---------------------------------------------------------------------------

  function skinBrowser() {
    const slotRow = h('div', { className: 'slot-row' });
    SLOT_DEFS.forEach(function (def) {
      const b = h('button', { type: 'button', className: 'slot', textContent: def.label });
      b.setAttribute('data-slot', def.id);
      b.onclick = function () {
        slot = def.id; query = ''; maxShown = pageSize;
        const s = root.querySelector('.skin-tools input[type=search]');
        if (s) s.value = '';
        renderSkinlist();
      };
      slotRow.append(b);
    });

    const search = h('input', { type: 'search', placeholder: 'Search items', ariaLabel: 'Search items' });
    const count = h('span', { className: 'count' });
    const tools = h('div', { className: 'skin-tools' }, search, count);
    search.oninput = function () { query = search.value; maxShown = pageSize; renderSkinlist(); };

    const grid = h('div', { className: 'item-grid' });
    const empty = h('p', { className: 'none', textContent: 'No items are available for this slot.' });
    empty.style.padding = '6px 16px';
    const more = h('button', { type: 'button', className: 'link', textContent: 'Show more' });
    more.style.margin = '4px 16px';
    more.onclick = function () { maxShown = Math.min(maxShown + pageSize, 1200); renderSkinlist(); };

    const actions = h('div', { className: 'skin-actions' });
    const original = h('button', { type: 'button', textContent: 'Original' });
    original.onclick = function () { setSlot(slot, null); };
    const none = h('button', { type: 'button', textContent: 'None' });
    none.onclick = function () { setSlot(slot, -1); };
    const random = h('button', { type: 'button', textContent: 'Surprise me' });
    random.onclick = function () { randomize(); };
    const clear = h('button', { type: 'button', textContent: 'Clear all slots' });
    clear.onclick = function () { clearAll(); };
    actions.append(original, none, random, clear);

    const wrap = h('div', { className: 'skin-wrap' }, slotRow, tools, grid, empty, more, actions);
    updaters.push(renderSkinlist);

    // The panel is synced on every game frame, so the grid must not be rebuilt
    // while it still shows the same items: a rebuild between mousedown and
    // mouseup would swallow the click on a skin.
    let lastSig = '';
    function renderSkinlist() {
      if (!uiOpen) return;
      let items = slotItems(slot);
      const q = query.trim().toLowerCase();
      if (q) items = items.filter(function (it) { return it && typeof it.name === 'string' && it.name.toLowerCase().indexOf(q) !== -1; });
      const cur = sGet('skins.' + slot);
      const limit = Math.min(items.length, maxShown);
      let sig = slot + '|' + q + '|' + cur + '|' + limit + '|' + items.length;
      for (let i = 0; i < limit; i++) sig += ',' + (items[i] && items[i].index);
      if (sig === lastSig) return;
      lastSig = sig;
      itemEls.clear();
      grid.textContent = '';
      count.textContent = items.length + (items.length === 1 ? ' item' : ' items');
      slotRow.querySelectorAll('.slot').forEach(function (b) {
        const id = b.getAttribute('data-slot');
        b.classList.toggle('active', id === slot);
        const v = sGet('skins.' + id);
        b.classList.toggle('overridden', v !== null && typeof v !== 'undefined');
      });
      if (!items.length) {
        empty.hidden = false;
        empty.textContent = q ? 'No items match that search.' : 'No items are available for this slot.';
        more.hidden = true;
        return;
      }
      empty.hidden = true;
      const frag = document.createDocumentFragment();
      for (let i = 0; i < limit; i++) {
        const it = items[i];
        if (!it || it.index == null) continue;
        const btn = h('button', { type: 'button', className: 'item' });
        btn.setAttribute('data-item', String(it.index));
        btn.title = it.name || '';
        const sw = h('span', { className: 'swatch' });
        sw.style.background = rarityColor(it);
        const label = it.name || ('Item ' + it.index);
        const wn = SLOT_MAP[slot] && SLOT_MAP[slot].kind === 'weapon' ? weaponName(it.weapon) : '';
        btn.append(sw, h('span', { className: 'name', textContent: wn ? label + ' · ' + wn : label }));
        if (it.index === cur) btn.classList.add('selected');
        btn.onclick = function () { setSlot(slot, it.index); };
        itemEls.set(it.index, btn);
        frag.appendChild(btn);
      }
      grid.appendChild(frag);
      more.hidden = limit >= items.length;
    }

    return wrap;
  }

  function setSlot(slotId, value) {
    if (!SLOT_MAP[slotId]) return;
    sSet('skins.' + slotId, value);
    saveDirty = true;
    saveNow();
    setSavedIndicator();
    onChange(getSettings(), 'skins.' + slotId);
    sync();
  }
  function randomize() {
    const items = slotItems(slot);
    if (!items.length) return;
    const pick = items[Math.floor(Math.random() * items.length)];
    setSlot(slot, pick.index);
  }
  function clearAll() {
    for (let i = 0; i < SLOT_DEFS.length; i++) sSet('skins.' + SLOT_DEFS[i].id, null);
    saveDirty = true;
    saveNow();
    setSavedIndicator();
    onChange(getSettings(), 'skins');
    sync();
  }

  // ---------------------------------------------------------------------------
  // Rows & tabs
  // ---------------------------------------------------------------------------

  function infoBlock() {
    const el = h('div', { className: 'info-block' });
    el.style.cssText = 'display:grid;grid-template-columns:repeat(3,1fr);gap:8px;padding:4px 16px 8px;';
    el.innerHTML =
      '<div style="border:1px solid var(--line);padding:8px 10px;">' +
      '<div style="font-size:11px;color:var(--soft);text-transform:uppercase;letter-spacing:.08em;">Client</div>' +
      '<strong>' + (opts.version || 'Unknown') + '</strong></div>' +
      '<div style="border:1px solid var(--line);padding:8px 10px;">' +
      '<div style="font-size:11px;color:var(--soft);text-transform:uppercase;letter-spacing:.08em;">Overlay</div>' +
      '<strong>' + (opts.build || 'dev') + '</strong></div>' +
      '<div style="border:1px solid var(--line);padding:8px 10px;">' +
      '<div style="font-size:11px;color:var(--soft);text-transform:uppercase;letter-spacing:.08em;">Storage</div>' +
      '<strong>This browser</strong></div>';
    return [el];
  }

  function rowEl(row) {
    if (row && row.type === 'slots') return [skinBrowser()];
    if (row && row.type === 'info') return infoBlock();
    const label = row.label;
    const el = h('div', { className: 'row' }, h('span', { textContent: label }), CONTROLS[row.type](row));
    if (row.type === 'choice' && row.options.join('').length > 22) el.classList.add('stack');
    if (row.help) el.querySelectorAll('input').forEach(function (input) { input.ariaDescription = row.help; });
    el.onpointerenter = function () { $help.textContent = row.help || ''; };
    el.addEventListener('focusin', el.onpointerenter);
    return [el];
  }

  function setTab(id) {
    tab = TABS.find(function (t) { return t.id === id; }) || TABS[0];
    updaters = [];
    $help.textContent = '';
    say('');
    for (let i = 0; i < $tabs.children.length; i++) {
      const b = $tabs.children[i];
      b.ariaSelected = String(TABS[i] === tab);
      b.tabIndex = TABS[i] === tab ? 0 : -1;
    }
    $pane.setAttribute('aria-labelledby', 'tab-' + tab.id);
    $reset.textContent = 'Reset ' + (tab.id === 'hud' ? 'HUD' : tab.label.toLowerCase());
    const nodes = [];
    tab.groups.forEach(function (g) {
      const group = h('div', { className: 'group' });
      group.append(h('h2', { textContent: g[0] }));
      for (let i = 1; i < g.length; i++) {
        const rows = rowEl(g[i]);
        for (let j = 0; j < rows.length; j++) group.append(rows[j]);
      }
      nodes.push(group);
    });
    $pane.replaceChildren.apply($pane, nodes);
    $pane.scrollTop = 0;
    sync();
  }

  TABS.forEach(function (t) {
    const b = h('button', { type: 'button', role: 'tab', id: 'tab-' + t.id, textContent: t.label });
    b.setAttribute('aria-controls', 'pane');
    b.onclick = function () { setTab(t.id); };
    $tabs.append(b);
  });
  $tabs.onkeydown = function (e) {
    const move = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!move) return;
    const next = TABS[(TABS.indexOf(tab) + move + TABS.length) % TABS.length];
    setTab(next.id);
    $tabs.children[TABS.indexOf(next)].focus();
  };

  // ---------------------------------------------------------------------------
  // Preview (markers scene, reusing the industrial canvas styling)
  // ---------------------------------------------------------------------------

  function previewSnapshot() {
    return {
      mode: sGet('visuals.mode') || 'dots',
      walls: !!sGet('visuals.walls'),
      opacity: Number(sGet('visuals.opacity')) || 0.65,
      bots: !!sGet('visuals.bots'),
      distance: !!sGet('visuals.distance'),
      showFov: !!sGet('aim.showFov'),
      fov: Number(sGet('aim.fov')) || 7,
      enabled: !!sGet('aim.enabled')
    };
  }

  let scene = null;
  function drawPreview() {
    const w = $canvas.clientWidth, hgt = $canvas.clientHeight;
    if (!w) return;
    const dpr = window.devicePixelRatio || 1;
    $canvas.width = w * dpr; $canvas.height = hgt * dpr;
    const ctx = $canvas.getContext('2d');
    const px = previewSnapshot();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const bg = ctx.createLinearGradient(0, 0, 0, hgt);
    bg.addColorStop(0, '#9fcbe4');
    bg.addColorStop(0.5, '#9fcbe4');
    bg.addColorStop(0.5, '#cdb988');
    bg.addColorStop(1, '#cdb988');
    ctx.fillStyle = bg; ctx.fillRect(0, 0, w, hgt);

    // Two figures, like the marker preview.
    const figures = [
      { x: w * 0.32, base: hgt * 0.82, fh: hgt * 0.34, bw: w * 0.06, bot: false },
      { x: w * 0.66, base: hgt * 0.86, fh: hgt * 0.38, bw: w * 0.065, bot: true }
    ];
    const alpha = Math.max(0.15, px.opacity);
    for (let i = 0; i < figures.length; i++) {
      const f = figures[i];
      if (f.bot && !px.bots) continue;
      const bodyTop = f.base - f.fh;
      ctx.fillStyle = '#3b4247';
      ctx.fillRect(f.x - f.bw / 2, bodyTop + f.fh * 0.4, f.bw, f.fh * 0.6);
      ctx.fillStyle = '#252e3a';
      ctx.fillRect(f.x - f.bw * 0.31, bodyTop, f.bw * 0.62, f.bw * 0.62);
      const col = f.bot ? '159,198,216' : '255,196,107';
      if (px.mode === 'dots') {
        ctx.beginPath(); ctx.arc(f.x, bodyTop - 12, 4, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.fill();
      } else if (px.mode === 'boxes') {
        const pad = 8, x0 = f.x - f.bw / 2 - pad, y0 = bodyTop - pad, bw = f.bw + pad * 2, bh = f.base - bodyTop + pad * 2, len = 14;
        ctx.strokeStyle = 'rgba(' + col + ',' + alpha + ')'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0);
        ctx.moveTo(x0 + bw - len, y0); ctx.lineTo(x0 + bw, y0); ctx.lineTo(x0 + bw, y0 + len);
        ctx.moveTo(x0 + bw, y0 + bh - len); ctx.lineTo(x0 + bw, y0 + bh); ctx.lineTo(x0 + bw - len, y0 + bh);
        ctx.moveTo(x0 + len, y0 + bh); ctx.lineTo(x0, y0 + bh); ctx.lineTo(x0, y0 + bh - len);
        ctx.stroke();
        if (px.distance) {
          ctx.fillStyle = 'rgba(16,25,31,0.8)'; ctx.font = '600 11px Bahnschrift, sans-serif';
          ctx.textAlign = 'center'; ctx.fillText(f.bot ? '24m' : '17m', f.x, y0 - 4);
        }
      }
    }
    if (px.mode === 'off') {
      ctx.fillStyle = 'rgba(16,25,31,0.65)'; ctx.font = '600 14px Bahnschrift, sans-serif';
      ctx.textAlign = 'center'; ctx.fillText('Markers off', w / 2, hgt * 0.2);
    }
    if (px.enabled && px.showFov) {
      const r = Math.max(6, (w * 0.5) * Math.tan(Math.min(45, px.fov) * Math.PI / 180) / Math.tan(60 * Math.PI / 360) * 0.5);
      ctx.beginPath(); ctx.arc(w / 2, hgt / 2, r, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(231,165,61,0.5)'; ctx.setLineDash([5, 5]); ctx.lineWidth = 1; ctx.stroke(); ctx.setLineDash([]);
    }
  }

  // ---------------------------------------------------------------------------
  // Input / lifecycle
  // ---------------------------------------------------------------------------

  dialog.addEventListener('keydown', function (e) {
    if (e.code === sGet('keys.settings') && !e.repeat && !e.target.matches('input:not([type=range], [type=checkbox], [type=radio])')) {
      e.preventDefault(); closeMenu();
    }
  }, true);
  dialog.addEventListener('cancel', function (e) { e.preventDefault(); closeMenu(); });
  $close.onclick = function () { closeMenu(); };
  $reset.onclick = function () { reset(tab); };

  ['keydown', 'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'mousemove', 'pointermove', 'click', 'wheel'].forEach(function (type) {
    host.addEventListener(type, function (e) { e.stopPropagation(); });
  });

  function onWindowKey(e) {
    if (uiOpen || e.repeat || e.code !== sGet('keys.settings') || (e.target.closest && e.target.closest('input, textarea, [contenteditable]'))) return;
    e.preventDefault();
    openMenu();
  }
  window.addEventListener('keydown', onWindowKey);
  window.addEventListener('resize', function () { sync(); });

  function openMenu() {
    if (uiOpen) return;
    if (document.pointerLockElement) document.exitPointerLock();
    uiOpen = true;
    onOpen();
    document.documentElement.appendChild(host);
    dialog.showModal();
    setTab(tab.id);
    $tabs.children[TABS.indexOf(tab)].focus();
  }
  function closeMenu() {
    if (!uiOpen) return;
    uiOpen = false;
    dialog.close();
    saveNow();
    if (host.parentNode) host.parentNode.removeChild(host);
    onClose();
  }
  function toggleMenu() { if (uiOpen) closeMenu(); else openMenu(); }

  function setSetting(path, value) {
    const values = {};
    values[path] = value;
    assign(values);
  }

  return {
    isOpen: function () { return uiOpen; },
    openMenu: openMenu,
    closeMenu: closeMenu,
    toggleMenu: toggleMenu,
    setTab: setTab,
    setSetting: setSetting,
    resetAll: function () { reset(null); },
    resetTab: function () { reset(tab); },
    renderItemList: function () { sync(); },
    getUiRoot: function () { return root; },
    getUiInfo: function () { return { activeTab: tab.id, built: true, open: uiOpen }; },
    sync: sync,
    destroy: function () {
      closeMenu();
      window.removeEventListener('keydown', onWindowKey);
    }
  };
}
