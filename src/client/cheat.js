function qrunkerInstall(api, opts) {
  'use strict';

  api = api || {};
  opts = opts || {};
  const W = window;
  const D = document;
  const OVERLAY = api.overlay || null;
  const getAccount = typeof api.getAccount === 'function' ? api.getAccount : function () { return null; };
  const accountLookup = getAccount;
  const CLIENT_VERSION = String(api.version || '');
  const BUILD_ID = String(api.build || 'dev');
  const INPUT_METHOD = (typeof api.inputMethod === 'string' && api.inputMethod) ? api.inputMethod : 'procInputs';

  if (!OVERLAY || !OVERLAY.canvas || typeof OVERLAY.render !== 'function') return null;

  const PI = Math.PI;
  const TAU = PI * 2;
  const HALF_PI = PI / 2;
  const DEV = !!opts.dev;

  const clamp = function (v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); };
  const wrapAngle = function (a) {
    a = (a + PI) % TAU;
    if (a < 0) a += TAU;
    return a - PI;
  };

  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Preferences
  // ---------------------------------------------------------------------------


  const STORE_KEY = 'kro_setngss_uiLayout';
  const STORE_SALT = 'qr|4f2a|layout';

  const SLOT_DEFS = [
    { id: 'primary', label: 'Primary', kind: 'weapon', which: 'primary' },
    { id: 'secondary', label: 'Secondary', kind: 'weapon', which: 'secondary' },
    { id: 'melee', label: 'Melee', type: 3, field: 'meleeIndex', meta: 'meleeMetadata' },
    { id: 'hat', label: 'Hat', type: 1, field: 'hatIndex', meta: 'hatMetadata' },
    { id: 'head', label: 'Head', type: 15, field: 'headIndex', meta: 'headMetadata' },
    { id: 'body', label: 'Body', type: 2, field: 'bodyIndex', meta: 'bodyMetadata' },
    { id: 'face', label: 'Face', type: 7, field: 'faceIndex', meta: 'faceMetadata' },
    { id: 'back', label: 'Back', type: 14, field: 'backIndex', meta: 'backMetadata' },
    { id: 'waist', label: 'Waist', type: 6, field: 'waistIndex', meta: 'waistMetadata' },
    { id: 'pet', label: 'Pet', type: 9, field: 'petIndex', meta: 'petMetadata' },
    { id: 'wrist', label: 'Wrist', type: 11, field: 'wristIndex', meta: 'wristMetadata' },
    { id: 'shoe', label: 'Shoes', type: 8, field: 'shoeIndex', meta: 'shoeMetadata' },
    { id: 'dye', label: 'Dye', type: 5, field: 'dyeIndex', meta: null },
    { id: 'card', label: 'Card', type: 16, field: 'playerCardIndex', meta: null }
  ];
  const SLOT_MAP = {};
  const SKIN_FIELDS = [];
  for (let i = 0; i < SLOT_DEFS.length; i++) {
    SLOT_MAP[SLOT_DEFS[i].id] = SLOT_DEFS[i];
    if (SLOT_DEFS[i].field) SKIN_FIELDS.push(SLOT_DEFS[i]);
  }


  function defaultSettings() {
    const skins = {};
    for (let i = 0; i < SLOT_DEFS.length; i++) skins[SLOT_DEFS[i].id] = null;
    return {
      aim: {
        enabled: true,
        fov: 7,
        smoothing: 6,
        reaction: 140,
        point: 'upper',
        visibleOnly: true,
        teamCheck: true,
        bots: true,
        humanize: true,
        recoil: true,
        showFov: false
      },
      visuals: {
        mode: 'dots',
        walls: false,
        teamCheck: true,
        bots: true,
        distance: false,
        opacity: 0.65
      },
      unlockNative: false,
      skins: skins
    };
  }


  function normalizeSettings(raw) {
    const d = defaultSettings();
    if (!raw || typeof raw !== 'object') return d;
    const a = raw.aim && typeof raw.aim === 'object' ? raw.aim : {};
    const v = raw.visuals && typeof raw.visuals === 'object' ? raw.visuals : {};
    const sk = raw.skins && typeof raw.skins === 'object' ? raw.skins : {};
    const b = function (val, def) { return typeof val === 'boolean' ? val : def; };
    const n = function (val, lo, hi, step, def) {
      val = Number(val);
      if (!isFinite(val)) return def;
      val = clamp(val, lo, hi);
      return Number((Math.round(val / step) * step).toFixed(6));
    };
    d.aim.enabled = b(a.enabled, d.aim.enabled);
    d.aim.fov = n(a.fov, 1, 12, 0.5, d.aim.fov);
    d.aim.smoothing = n(a.smoothing, 1, 15, 1, d.aim.smoothing);
    d.aim.reaction = n(a.reaction, 0, 300, 10, d.aim.reaction);
    d.aim.point = a.point === 'head' || a.point === 'upper' || a.point === 'chest' ? a.point : d.aim.point;
    d.aim.visibleOnly = b(a.visibleOnly, d.aim.visibleOnly);
    d.aim.teamCheck = b(a.teamCheck, d.aim.teamCheck);
    d.aim.bots = b(a.bots, d.aim.bots);
    d.aim.humanize = b(a.humanize, d.aim.humanize);
    d.aim.recoil = b(a.recoil, d.aim.recoil);
    d.aim.showFov = b(a.showFov, d.aim.showFov);
    d.visuals.mode = v.mode === 'off' || v.mode === 'dots' || v.mode === 'boxes' ? v.mode : d.visuals.mode;
    d.visuals.walls = b(v.walls, d.visuals.walls);
    d.visuals.teamCheck = b(v.teamCheck, d.visuals.teamCheck);
    d.visuals.bots = b(v.bots, d.visuals.bots);
    d.visuals.distance = b(v.distance, d.visuals.distance);
    d.visuals.opacity = n(v.opacity, 0.15, 1, 0.05, d.visuals.opacity);
    d.unlockNative = b(raw.unlockNative, d.unlockNative);
    for (let i = 0; i < SLOT_DEFS.length; i++) {
      const id = SLOT_DEFS[i].id;
      const val = sk[id];
      d.skins[id] = (val === null || typeof val === 'undefined') ? null : (Number.isInteger(val) && val >= -1 ? val : null);
    }
    return d;
  }


  function encodePrefs(obj) {
    try {
      const bytes = new TextEncoder().encode(JSON.stringify(obj));
      const out = new Uint8Array(bytes.length);
      for (let i = 0; i < bytes.length; i++) {
        out[i] = bytes[i] ^ ((STORE_SALT.charCodeAt(i % STORE_SALT.length) + i * 13) & 255);
      }
      let bin = '';
      for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
      return 'v1.' + btoa(bin);
    } catch (e) {
      return '';
    }
  }

  function decodePrefs(text) {
    try {
      if (!text || text.slice(0, 3) !== 'v1.') return null;
      const bin = atob(text.slice(3));
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) {
        bytes[i] = bin.charCodeAt(i) ^ ((STORE_SALT.charCodeAt(i % STORE_SALT.length) + i * 13) & 255);
      }
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch (e) {
      return null;
    }
  }


  let stored = null;
  try { stored = decodePrefs(W.localStorage.getItem(STORE_KEY)); } catch (e) {}
  const settings = normalizeSettings(stored);


  let saveTimer = 0;
  let saveDirty = false;
  function saveNow() {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = 0; }
    if (!saveDirty) return;
    saveDirty = false;
    try { W.localStorage.setItem(STORE_KEY, encodePrefs(settings)); } catch (e) {}
  }
  function scheduleSave() {
    saveDirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(function () { saveTimer = 0; saveNow(); }, 60);
  }


  function getPath(obj, path) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length; i++) cur = cur[parts[i]];
    return cur;
  }
  function setPath(obj, path, value) {
    const parts = path.split('.');
    let cur = obj;
    for (let i = 0; i < parts.length - 1; i++) cur = cur[parts[i]];
    cur[parts[parts.length - 1]] = value;
  }


  // ---------------------------------------------------------------------------
  // Runtime state
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Runtime state
  // ---------------------------------------------------------------------------

  const state = {
    latest: { scale: 1, game: null, controls: null, renderer: null, me: null, delta: 16 },
    menuOpen: false,
    menuLockedControls: false,
    aimTarget: null,
    aimAcquiredAt: 0,
    wasPointerLocked: false,
    lastError: '',
    tmpVec: null,
    catalogRef: null,
    catalogReady: false,
    lastAimTarget: null
  };

  function safe(fn) {
    try {
      return fn();
    } catch (e) {
      state.lastError = String(e && e.stack || e);
      return undefined;
    }
  }

  // ---------------------------------------------------------------------------
  // Entity and visibility helpers
  // ---------------------------------------------------------------------------

  function collectTargets(game, me, opts) {
    const out = [];
    if (!game || !me) return out;
    const teamsMode = !!(game.mode && game.mode.teams);
    const myTeam = me.team;
    const players = game.players && game.players.list;
    if (Array.isArray(players)) {
      for (let i = 0; i < players.length; i++) {
        const p = players[i];
        if (!p || p === me || p.isYou || !p.active || !(p.health > 0)) continue;
        if (!opts.bots && p.isBot) continue;
        if (opts.teamCheck && teamsMode && myTeam != null && p.team === myTeam) continue;
        const v = p.velocity;
        out.push({
          ref: p,
          isBot: !!p.isBot,
          x: p.x,
          y: p.y,
          z: p.z,
          height: p.height != null ? p.height : 11,
          crouch: p.crouchVal || 0,
          team: p.team,
          vx: v ? (v.x || 0) : 0,
          vz: v ? (v.z || 0) : 0,
          health: p.health,
          maxHealth: p.maxHealth || 100
        });
      }
    }
    const ais = game.AI && game.AI.ais;
    if (opts.bots && Array.isArray(ais)) {
      for (let i = 0; i < ais.length; i++) {
        const b = ais[i];
        if (!b || !b.active || !(b.health > 0)) continue;
        if (opts.teamCheck && teamsMode && myTeam != null && b.team === myTeam) continue;
        const v = b.velocity;
        out.push({
          ref: b,
          isBot: true,
          x: b.x,
          y: b.y,
          z: b.z,
          height: b.height != null ? b.height : (b.scale != null ? b.scale : 11),
          crouch: 0,
          team: b.team,
          vx: v ? (v.x || 0) : 0,
          vz: v ? (v.z || 0) : 0,
          health: b.health,
          maxHealth: b.maxHealth || 100
        });
      }
    }
    return out;
  }

  function pointHeightFraction(point) {
    return point === 'head' ? 0.87 : (point === 'upper' ? 0.74 : 0.6);
  }

  function aimPointFor(t, point, lead) {
    const frac = pointHeightFraction(point);
    const crouch = clamp(t.crouch || 0, 0, 1);
    const h = t.height * (1 - 0.26 * crouch);
    return {
      x: t.x + t.vx * lead,
      y: t.y + h * frac,
      z: t.z + t.vz * lead,
      height: h
    };
  }

  function isVisibleFrom(game, me, x, y, z) {
    if (!game || typeof game.canSee !== 'function') return true;
    try {
      return game.canSee(me, x, y, z) == null;
    } catch (e) {
      return true;
    }
  }

  function computeAimAngles(me, point) {
    const eyeY = me.y + ((me.height != null ? me.height : 11)) - 1.5;
    const dx = point.x - me.x;
    const dz = point.z - me.z;
    const dy = point.y - eyeY;
    const horiz = Math.sqrt(dx * dx + dz * dz);
    const dist = Math.sqrt(horiz * horiz + dy * dy);
    return {
      dist: dist,
      yaw: Math.atan2(-dx, -dz),
      pitch: dist > 0.0001 ? Math.asin(clamp(dy / dist, -1, 1)) : 0
    };
  }

  function computeAimStep(curYaw, curPitch, wantYaw, wantPitch, dtSec, smoothing, maxSpeed) {
    const dYaw = wrapAngle(wantYaw - curYaw);
    const dPitch = wantPitch - curPitch;
    const tau = Math.max(0.008, smoothing * 0.012);
    const blend = 1 - Math.exp(-dtSec / tau);
    const cap = maxSpeed * dtSec;
    let stepYaw = clamp(dYaw * blend, -cap, cap);
    let stepPitch = clamp(dPitch * blend, -cap, cap);
    if (Math.abs(stepYaw) > Math.abs(dYaw)) stepYaw = dYaw;
    if (Math.abs(stepPitch) > Math.abs(dPitch)) stepPitch = dPitch;
    return {
      dYaw: dYaw,
      dPitch: dPitch,
      stepYaw: stepYaw,
      stepPitch: stepPitch,
      yaw: curYaw + stepYaw,
      pitch: clamp(curPitch + stepPitch, -HALF_PI, HALF_PI)
    };
  }

  function pickAimTarget(game, me, controls, aim) {
    const fovRad = aim.fov * PI / 180;
    const curYaw = controls.object.rotation.y;
    const curPitch = controls.pchObjc.rotation.x;
    const targets = collectTargets(game, me, { bots: aim.bots, teamCheck: aim.teamCheck });
    const lead = 0.03;
    let best = null;
    let bestScore = Infinity;
    for (let i = 0; i < targets.length; i++) {
      const t = targets[i];
      const p = aimPointFor(t, aim.point, lead);
      const ang = computeAimAngles(me, p);
      if (!(ang.dist > 0.05)) continue;
      const dYaw = wrapAngle(ang.yaw - curYaw);
      const dPitch = ang.pitch - curPitch;
      const offs = Math.sqrt(dYaw * dYaw * Math.cos(curPitch) * Math.cos(curPitch) + dPitch * dPitch);
      if (offs > fovRad) continue;
      if (aim.visibleOnly && !isVisibleFrom(game, me, p.x, p.y, p.z)) continue;
      let score = offs;
      if (t.ref === state.aimTarget) score -= fovRad * 0.22;
      if (score < bestScore) {
        bestScore = score;
        best = { target: t, point: p, yaw: ang.yaw, pitch: ang.pitch, dist: ang.dist, offset: offs };
      }
    }
    return best;
  }

  function onLocalInput(packet, me, game) {
    const aim = settings.aim;
    if (!packet || !me) return;
    if (!aim.enabled || state.menuOpen || packet[6] !== 1) {
      state.aimTarget = null;
      return;
    }
    if (!me.active || !(me.health > 0)) {
      state.aimTarget = null;
      return;
    }
    const controls = state.latest.controls;
    if (!controls || !controls.object || !controls.pchObjc || !game) return;
    const sel = pickAimTarget(game, me, controls, aim);
    if (!sel) {
      state.aimTarget = null;
      return;
    }
    const now = performance.now();
    const tRef = sel.target.ref;
    if (state.aimTarget !== tRef) {
      state.aimTarget = tRef;
      state.aimAcquiredAt = now;
    }
    if (now - state.aimAcquiredAt < Math.max(0, aim.reaction)) return;

    let wantYaw = sel.yaw;
    let wantPitch = sel.pitch;
    if (aim.recoil) wantPitch -= 0.3 * (me.recoilAnimY || 0);
    if (aim.humanize) {
      const ts = now * 0.001;
      const driftYaw = Math.sin(ts * 5.3 + 0.7) * 0.00034 + Math.sin(ts * 9.1 + 2.1) * 0.00018;
      const driftPitch = Math.cos(ts * 4.7 + 1.4) * 0.00028 + Math.sin(ts * 8.3 + 0.2) * 0.00016;
      wantYaw += driftYaw;
      wantPitch += driftPitch;
    }
    const curYaw = controls.object.rotation.y;
    const curPitch = controls.pchObjc.rotation.x;
    const dtMs = clamp(Number(packet[1]) || 16, 4, 40);
    const step = computeAimStep(curYaw, curPitch, wantYaw, wantPitch, dtMs / 1000, aim.smoothing, 4.6);
    if (Math.abs(step.dYaw) < 0.00012 && Math.abs(step.dPitch) < 0.00012) return;

    const newYaw = curYaw + step.stepYaw;
    const newPitch = clamp(curPitch + step.stepPitch, -HALF_PI, HALF_PI);
    controls.object.rotation.y = newYaw;
    controls.pchObjc.rotation.x = newPitch;
    controls.xDr = newYaw % TAU;
    controls.yDr = newPitch % TAU;
    packet[3] = Math.round(controls.xDr * 1000);
    packet[2] = Math.round(newPitch * 1000);
  }

  // ---------------------------------------------------------------------------
  // Skins: local override + optional inventory unlock
  // ---------------------------------------------------------------------------

  const wrappedPlayers = new WeakSet();
  const playerBaselines = new WeakMap();
  const appliedPlayers = new WeakMap();

  function hasAnySkinOverride() {
    for (let i = 0; i < SLOT_DEFS.length; i++) {
      if (settings.skins[SLOT_DEFS[i].id] !== null) return true;
    }
    return false;
  }

  function skinSignature() {
    let sig = '';
    for (let i = 0; i < SLOT_DEFS.length; i++) {
      const id = SLOT_DEFS[i].id;
      sig += id + '=' + String(settings.skins[id]) + ';';
    }
    return sig;
  }

  function snapshotPlayer(me) {
    const fields = {};
    const meta = {};
    for (let i = 0; i < SKIN_FIELDS.length; i++) {
      const def = SKIN_FIELDS[i];
      fields[def.field] = me[def.field] == null ? -1 : me[def.field];
      if (def.meta) meta[def.field] = me[def.meta] !== undefined ? me[def.meta] : null;
    }
    const skins = Array.isArray(me.skins) ? me.skins.slice(0, 2) : [];
    while (skins.length < 2) skins.push(-1);
    return { fields: fields, meta: meta, skins: skins };
  }

  function desiredFromBase(base) {
    const sel = settings.skins;
    const out = { fields: {}, meta: {}, skins: null };
    out.skins = [
      sel.primary === null ? base.skins[0] : sel.primary,
      sel.secondary === null ? base.skins[1] : sel.secondary
    ];
    for (let i = 0; i < SKIN_FIELDS.length; i++) {
      const def = SKIN_FIELDS[i];
      const chosen = sel[def.id];
      if (chosen === null) {
        out.fields[def.field] = base.fields[def.field];
        if (def.meta) out.meta[def.field] = base.meta[def.field];
      } else {
        out.fields[def.field] = chosen;
        if (def.meta) out.meta[def.field] = null;
      }
    }
    return out;
  }

  function matchesDesired(me, d) {
    if (!me || !Array.isArray(me.skins)) return false;
    if ((me.skins[0] == null ? -1 : me.skins[0]) !== d.skins[0]) return false;
    if ((me.skins[1] == null ? -1 : me.skins[1]) !== d.skins[1]) return false;
    for (let i = 0; i < SKIN_FIELDS.length; i++) {
      const def = SKIN_FIELDS[i];
      if ((me[def.field] == null ? -1 : me[def.field]) !== d.fields[def.field]) return false;
    }
    return true;
  }

  function applyDesired(game, me, d) {
    me.skins = d.skins.slice();
    for (let i = 0; i < SKIN_FIELDS.length; i++) {
      const def = SKIN_FIELDS[i];
      me[def.field] = d.fields[def.field];
      if (def.meta) me[def.meta] = d.meta[def.field];
    }
    if (game && game.players && typeof game.players.regenMeshes === 'function') {
      game.players.regenMeshes(me);
    }
  }

  function applySkins(game, me) {
    if (!me) return;
    let base = playerBaselines.get(me);
    if (!base) {
      base = snapshotPlayer(me);
      playerBaselines.set(me, base);
    }
    if (!hasAnySkinOverride()) {
      if (appliedPlayers.has(me)) {
        appliedPlayers.delete(me);
        const restore = { skins: base.skins, fields: base.fields, meta: base.meta };
        if (me.active && !matchesDesired(me, restore)) {
          applyDesired(game || state.latest.game, me, restore);
        }
      }
      return;
    }
    if (!me.active || !me.objInstances) return;
    const g = game || state.latest.game;
    if (!g || !g.players) return;
    const wanted = desiredFromBase(base);
    const sig = skinSignature();
    const prev = appliedPlayers.get(me);
    if (prev && prev.sig === sig && matchesDesired(me, wanted)) return;
    applyDesired(g, me, wanted);
    appliedPlayers.set(me, { sig: sig });
  }

  const nativeUnlock = {
    account: null,
    applied: false,
    originalSkins: null,
    virtualSkins: null,
    hadOwnHasSkin: false,
    originalOwnHasSkin: null,
    originalHasSkin: null,
    unlockedHasSkin: null
  };

  function restoreNativeUnlock() {
    const st = nativeUnlock;
    if (st.applied && st.account) {
      try { st.account.skins = st.originalSkins; } catch (e) {}
      try {
        if (st.hadOwnHasSkin) st.account.hasSkin = st.originalOwnHasSkin;
        else delete st.account.hasSkin;
      } catch (e) {}
    }
    st.applied = false;
    st.originalSkins = null;
    st.virtualSkins = null;
    st.originalOwnHasSkin = null;
    st.hadOwnHasSkin = false;
  }

  function syncNativeUnlock(game) {
    const account = getAccount();
    if (!account) {
      if (nativeUnlock.account) {
        restoreNativeUnlock();
        nativeUnlock.account = null;
        nativeUnlock.originalHasSkin = null;
        nativeUnlock.unlockedHasSkin = null;
      }
      return;
    }
    if (nativeUnlock.account && nativeUnlock.account !== account) {
      restoreNativeUnlock();
      nativeUnlock.account = null;
      nativeUnlock.originalHasSkin = null;
      nativeUnlock.unlockedHasSkin = null;
    }
    if (!settings.unlockNative) {
      if (nativeUnlock.applied) restoreNativeUnlock();
      return;
    }
    const g = game || state.latest.game;
    const catalog = g && g.store && g.store.skins;
    if (!Array.isArray(catalog) || !catalog.length) return;
    if (nativeUnlock.account !== account) {
      nativeUnlock.account = account;
      nativeUnlock.originalHasSkin = typeof account.hasSkin === 'function' ? account.hasSkin : null;
      nativeUnlock.unlockedHasSkin = function (ind) {
        const key = parseInt(ind, 10);
        const cg = state.latest.game;
        const item = cg && cg.store && cg.store.skins ? cg.store.skins[key] : null;
        if (item) return true;
        if (nativeUnlock.originalHasSkin) return nativeUnlock.originalHasSkin.call(account, ind);
        return false;
      };
    }
    if (nativeUnlock.applied && account.skins === nativeUnlock.virtualSkins && account.hasSkin === nativeUnlock.unlockedHasSkin) return;
    if (account.skins !== nativeUnlock.virtualSkins) {
      if (!nativeUnlock.applied) {
        nativeUnlock.hadOwnHasSkin = Object.prototype.hasOwnProperty.call(account, 'hasSkin');
        nativeUnlock.originalOwnHasSkin = nativeUnlock.hadOwnHasSkin ? account.hasSkin : null;
      }
      nativeUnlock.originalSkins = account.skins;
      const existing = Array.isArray(account.skins) ? account.skins : [];
      const seen = new Set();
      const virt = [];
      for (let i = 0; i < existing.length; i++) {
        const e = existing[i];
        if (!e) continue;
        virt.push(e);
        if (e.ind != null) seen.add(e.ind);
      }
      for (let i = 0; i < catalog.length; i++) {
        const item = catalog[i];
        if (!item || item.index == null || seen.has(item.index)) continue;
        seen.add(item.index);
        virt.push({ ind: item.index, cnt: 1, st: 1 });
      }
      account.skins = virt;
      nativeUnlock.virtualSkins = virt;
    }
    if (nativeUnlock.unlockedHasSkin && account.hasSkin !== nativeUnlock.unlockedHasSkin) {
      account.hasSkin = nativeUnlock.unlockedHasSkin;
    }
    nativeUnlock.applied = true;
  }

  // ---------------------------------------------------------------------------
  // Main loop hook
  // ---------------------------------------------------------------------------

  function ensurePlayerHook(me) {
    if (!me || wrappedPlayers.has(me) || typeof me[INPUT_METHOD] !== 'function') return;
    const original = me[INPUT_METHOD];
    me[INPUT_METHOD] = new Proxy(original, {
      apply: function (target, thisArg, args) {
        if (thisArg === me && args && !args[2] && !state.menuOpen) {
          safe(function () { onLocalInput(args[0], thisArg, args[1] || state.latest.game); });
        }
        return Reflect.apply(target, thisArg, args);
      }
    });
    wrappedPlayers.add(me);
  }

  function onFrame(args) {
    const scale = args[0];
    const game = args[1];
    const controls = args[2];
    const renderer = args[3];
    const me = args[4];
    const delta = args[5];
    state.latest = { scale: scale, game: game, controls: controls, renderer: renderer, me: me, delta: delta };
    if (state.menuOpen && controls && !state.menuLockedControls) {
      try { if (typeof controls.resetKeys === 'function') controls.resetKeys(); } catch (e) {}
      try { controls.enabled = false; } catch (e) {}
      state.menuLockedControls = true;
    }
    if (me) ensurePlayerHook(me);
    safe(function () { applySkins(game, me); });
    safe(function () { syncNativeUnlock(game); });
    safe(function () { drawOverlay(state.latest); });
    if (state.menuOpen) safe(function () { if (panel && panel.sync) panel.sync(); });
  }

  const originalRender = OVERLAY.render;
  OVERLAY.render = new Proxy(originalRender, {
    apply: function (target, thisArg, args) {
      const result = Reflect.apply(target, thisArg, args);
      safe(function () { onFrame(args); });
      return result;
    }
  });


  // ---------------------------------------------------------------------------
  // Overlay drawing
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Overlay drawing
  // ---------------------------------------------------------------------------

  function fovRadiusPx(camera, fovDeg, height) {
    const camFov = camera && camera.fov ? camera.fov * PI / 180 : 60 * PI / 180;
    const r = Math.tan(clamp(fovDeg, 0.1, 45) * PI / 180) / Math.tan(camFov / 2) * (height / 2);
    return clamp(r, 4, height * 0.48);
  }

  function drawOverlay(frame) {
    if (state.menuOpen) return;
    const s = settings;
    const mode = s.visuals.mode;
    const showRing = s.aim.enabled && s.aim.showFov;
    if (mode === 'off' && !showRing) return;
    const game = frame.game;
    const renderer = frame.renderer;
    const me = frame.me;
    if (!game || !renderer || !renderer.camera || !me || !me.active) return;
    const ctx = OVERLAY.ctx || (OVERLAY.canvas && OVERLAY.canvas.getContext('2d'));
    if (!ctx) return;
    const cw = OVERLAY.canvas.width;
    const ch = OVERLAY.canvas.height;
    if (!cw || !ch) return;
    const cam = renderer.camera;
    let vec = state.tmpVec;
    if (!vec) {
      try { vec = state.tmpVec = new (cam.position.constructor)(); } catch (e) { return; }
    }
    const project = function (x, y, z) {
      vec.set(x, y, z).project(cam);
      if (vec.z < -1 || vec.z > 1) return null;
      return { x: (vec.x + 1) * 0.5 * cw, y: (1 - vec.y) * 0.5 * ch };
    };

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';

    if (showRing) {
      const r = fovRadiusPx(cam, s.aim.fov, ch);
      ctx.beginPath();
      ctx.arc(cw / 2, ch / 2, r, 0, TAU);
      ctx.lineWidth = 1.25;
      ctx.strokeStyle = 'rgba(231,165,61,0.32)';
      ctx.setLineDash([4, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    if (mode !== 'off') {
      const targets = collectTargets(game, me, { bots: s.visuals.bots, teamCheck: s.visuals.teamCheck });
      const opacity = clamp(s.visuals.opacity, 0.05, 1);
      const modeBoxes = mode === 'boxes';
      for (let i = 0; i < targets.length; i++) {
        const t = targets[i];
        const h = t.height || 11;
        const midY = t.y + h * (1 - 0.26 * clamp(t.crouch || 0, 0, 1)) * 0.6;
        if (!s.visuals.walls && !isVisibleFrom(game, me, t.x, midY, t.z)) continue;
        const dx = t.x - me.x;
        const dy = midY - (me.y + 5);
        const dz = t.z - me.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        const fade = clamp(1.05 - dist / 900, 0.35, 1);
        const alpha = opacity * fade;
        const color = t.isBot ? '159,198,216' : '255,196,107';
        if (modeBoxes) {
          const top = project(t.x, t.y + h, t.z);
          const bot = project(t.x, t.y, t.z);
          if (!top || !bot) continue;
          const bh = Math.abs(bot.y - top.y);
          if (bh < 3) continue;
          const bw = clamp(bh * 0.44, 7, cw * 0.4);
          const x0 = (top.x + bot.x) / 2 - bw / 2;
          const y0 = Math.min(top.y, bot.y);
          const len = Math.min(10, bw * 0.34, bh * 0.22);
          ctx.strokeStyle = 'rgba(' + color + ',' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 1.25;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(x0, y0 + len); ctx.lineTo(x0, y0); ctx.lineTo(x0 + len, y0);
          ctx.moveTo(x0 + bw - len, y0); ctx.lineTo(x0 + bw, y0); ctx.lineTo(x0 + bw, y0 + len);
          ctx.moveTo(x0 + bw, y0 + bh - len); ctx.lineTo(x0 + bw, y0 + bh); ctx.lineTo(x0 + bw - len, y0 + bh);
          ctx.moveTo(x0 + len, y0 + bh); ctx.lineTo(x0, y0 + bh); ctx.lineTo(x0, y0 + bh - len);
          ctx.stroke();
          if (t.health > 0 && t.maxHealth > 0 && t.health < t.maxHealth) {
            const pct = clamp(t.health / t.maxHealth, 0, 1);
            const barX = x0 - 5;
            ctx.fillStyle = 'rgba(0,0,0,' + (alpha * 0.55).toFixed(3) + ')';
            ctx.fillRect(barX, y0, 2.5, bh);
            ctx.fillStyle = pct > 0.55 ? 'rgba(122,199,154,' + alpha.toFixed(3) + ')' : (pct > 0.25 ? 'rgba(231,165,61,' + alpha.toFixed(3) + ')' : 'rgba(224,108,108,' + alpha.toFixed(3) + ')');
            ctx.fillRect(barX, y0 + bh * (1 - pct), 2.5, bh * pct);
          }
          if (s.visuals.distance) {
            const label = Math.max(1, Math.round(dist / 10)) + 'm';
            ctx.font = '600 11px "Segoe UI", system-ui, sans-serif';
            ctx.textAlign = 'center';
            ctx.textBaseline = 'bottom';
            ctx.fillStyle = 'rgba(0,0,0,' + (alpha * 0.65).toFixed(3) + ')';
            ctx.fillText(label, x0 + bw / 2 + 0.7, y0 - 3.7);
            ctx.fillStyle = 'rgba(242,245,250,' + Math.min(1, alpha * 1.15).toFixed(3) + ')';
            ctx.fillText(label, x0 + bw / 2, y0 - 4);
          }
        } else {
          const p = project(t.x, t.y + h + 0.55, t.z);
          if (!p) continue;
          if (p.x < -8 || p.y < -8 || p.x > cw + 8 || p.y > ch + 8) continue;
          ctx.beginPath();
          ctx.arc(p.x, p.y, 2.3, 0, TAU);
          ctx.fillStyle = 'rgba(' + color + ',' + alpha.toFixed(3) + ')';
          ctx.fill();
          ctx.lineWidth = 1;
          ctx.strokeStyle = 'rgba(8,10,14,' + (alpha * 0.45).toFixed(3) + ')';
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  }


  // ---------------------------------------------------------------------------
  // Shared helpers for UI
  // ---------------------------------------------------------------------------


  function gameCatalog(game) {
    const g = game || state.latest.game;
    const arr = g && g.store && g.store.skins;
    return Array.isArray(arr) ? arr : null;
  }

  function currentClassInfo(game) {
    const g = game || state.latest.game;
    const me = state.latest.me;
    const idx = me && me.classIndex != null ? me.classIndex : 0;
    const cfg = g && g.classConfig && g.classConfig[idx] ? g.classConfig[idx] : null;
    return { me: me, cfg: cfg, idx: idx };
  }

  function weaponIdForSlot(game, which) {
    const cls = currentClassInfo(game);
    if (cls.me) {
      if (which === 'primary') {
        return cls.me.loadout && cls.me.loadout[0] != null ? cls.me.loadout[0] : (cls.me.currentWeaponId != null ? cls.me.currentWeaponId : 0);
      }
      if (cls.me.secIndex != null) return cls.me.secIndex;
      if (cls.me.loadout && cls.me.loadout[1] != null) return cls.me.loadout[1];
    }
    if (cls.cfg) {
      if (which === 'primary' && cls.cfg.loadout && cls.cfg.loadout[0] != null) return cls.cfg.loadout[0];
      if (which === 'secondary') return 2;
    }
    return which === 'primary' ? 1 : 2;
  }


  // ---------------------------------------------------------------------------
  // Preferences panel
  // ---------------------------------------------------------------------------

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

  // ---------------------------------------------------------------------------
  // Preferences panel
  // ---------------------------------------------------------------------------

  // Skin-slot helpers for the dev handle/tests (the appearance browser uses the
  // same catalog view through the panel's own skin browser).
  function itemsForSlot(game, slotId) {
    const g = game || state.latest.game;
    const catalog = g && g.store && g.store.skins;
    if (!Array.isArray(catalog)) return [];
    const def = SLOT_MAP[slotId];
    if (!def) return [];
    const out = [];
    if (def.kind === 'weapon') {
      const wid = weaponIdForSlot(g, def.which);
      for (let i = 0; i < catalog.length; i++) {
        const it = catalog[i];
        if (it && (it.type == null || it.type === 0) && it.weapon === wid + 1) out.push(it);
      }
    } else {
      for (let i = 0; i < catalog.length; i++) {
        const it = catalog[i];
        if (it && it.type === def.type) out.push(it);
      }
    }
    return out;
  }

  function setSlotSelection(slotId, value) {
    if (!SLOT_MAP[slotId] || !settings.skins) return;
    settings.skins[slotId] = value;
    saveDirty = true;
    try { W.localStorage.setItem(STORE_KEY, encodePrefs(settings)); } catch (e) {}
    safe(function () { applySkins(state.latest.game, state.latest.me); });
  }

  function getSlotItems(slotId) {
    return itemsForSlot(state.latest.game, slotId || 'primary');
  }

  const panel = mountPreferencesPanel({
    getSettings: function () { return settings; },
    onChange: function (s, path) {
      if (path && path.indexOf('unlockNative') === 0) safe(function () { syncNativeUnlock(state.latest.game); });
      if (path && path.indexOf('skins') === 0) safe(function () { applySkins(state.latest.game, state.latest.me); });
    },
    onOpen: function () {
      state.menuOpen = true;
      state.menuLockedControls = false;
      state.wasPointerLocked = !!(D.pointerLockElement || D.mozPointerLockElement || D.webkitPointerLockElement);
      const controls = state.latest.controls;
      if (controls) {
        try { if (typeof controls.resetKeys === 'function') controls.resetKeys(); } catch (e) {}
        try { controls.enabled = false; } catch (e) {}
        state.menuLockedControls = true;
      }
      if (state.wasPointerLocked && typeof D.exitPointerLock === 'function') {
        safe(function () { D.exitPointerLock(); });
      }
      state.aimTarget = null;
    },
    onClose: function () {
      state.menuOpen = false;
      state.menuLockedControls = false;
      const controls = state.latest.controls;
      if (controls) {
        try {
          if (controls.UsePointerLock === false && typeof controls.toggle === 'function') controls.toggle(true);
        } catch (e) {}
      }
      if (state.wasPointerLocked) {
        state.wasPointerLocked = false;
        try {
          const r = OVERLAY.canvas.requestPointerLock();
          if (r && typeof r.catch === 'function') r.catch(function () {});
        } catch (e) {}
      }
    },
    save: function (s) {
      try { W.localStorage.setItem(STORE_KEY, encodePrefs(s)); return true; } catch (e) { return false; }
    },
    getCatalog: function () { return gameCatalog(state.latest.game); },
    getWeaponId: function (which) { return weaponIdForSlot(state.latest.game, which); },
    getWeaponName: function (weaponId) {
      const g = state.latest.game;
      const list = g && g.weaponConfig;
      const w = Array.isArray(list) ? list[weaponId - 1] : null;
      return w && w.name ? String(w.name) : '';
    },
    getAccount: function () { return accountLookup(); },
    getRarityColor: function (item) {
      const g = state.latest.game;
      const r = g && g.store && g.store.rarities && item ? g.store.rarities[item.rarity] : null;
      let c = r && (r.color || r.col);
      if (typeof c === 'number') c = '#' + ('000000' + c.toString(16)).slice(-6);
      return typeof c === 'string' ? c : '';
    },
    version: CLIENT_VERSION,
    build: BUILD_ID
  });

  function syncUIFromSettings() { if (panel.sync) panel.sync(); }

  function applyGameSetting(path, value) {
    const parts = path.split('.');
    let cur = settings;
    for (let i = 0; i < parts.length - 1; i++) {
      if (!cur[parts[i]] || typeof cur[parts[i]] !== 'object') cur[parts[i]] = {};
      cur = cur[parts[i]];
    }
    cur[parts[parts.length - 1]] = value;
    const normalized = normalizeSettings(settings);
    for (const k in normalized) settings[k] = normalized[k];
    saveDirty = true;
    try { W.localStorage.setItem(STORE_KEY, encodePrefs(settings)); } catch (e) {}
    if (path.indexOf('unlockNative') === 0) safe(function () { syncNativeUnlock(state.latest.game); });
    if (path.indexOf('skins') === 0) safe(function () { applySkins(state.latest.game, state.latest.me); });
    syncUIFromSettings();
  }

  function openMenu() {
    if (state.menuOpen) return;
    panel.openMenu();
  }

  function closeMenu() {
    if (!state.menuOpen) return;
    panel.closeMenu();
  }

  function toggleMenu() {
    if (state.menuOpen) closeMenu(); else openMenu();
  }

  function onKeyDown(e) {
    if (e.code === 'Insert' || e.key === 'Insert') {
      e.preventDefault();
      e.stopPropagation();
      if (e.repeat) return;
      toggleMenu();
      return;
    }
    if (!state.menuOpen) return;
    if (e.code === 'Escape' || e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      closeMenu();
      return;
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.code !== 'F5' && e.code !== 'F11' && e.code !== 'F12') {
      e.stopPropagation();
    }
  }

  function onKeyUp(e) {
    if (e.code === 'Insert' || e.key === 'Insert' || state.menuOpen) {
      e.stopPropagation();
    }
  }

  W.addEventListener('keydown', onKeyDown, true);
  W.addEventListener('keyup', onKeyUp, true);

  // ---------------------------------------------------------------------------
  // Dev handle / tests
  // ---------------------------------------------------------------------------

  const handle = {
    settings: settings,
    state: state,
    toggleMenu: toggleMenu,
    openMenu: openMenu,
    closeMenu: closeMenu,
    setSetting: function (path, value) { applyGameSetting(path, value); },
    resetAll: function () { panel.resetAll(); },
    setSlotSelection: setSlotSelection,
    getSlotItems: getSlotItems,
    inputMethod: INPUT_METHOD,
    renderItemList: function () { panel.renderItemList(); },
    getNativeUnlockState: function () {
      return { applied: nativeUnlock.applied, account: !!nativeUnlock.account, virtualLength: nativeUnlock.virtualSkins ? nativeUnlock.virtualSkins.length : 0 };
    },
    _test: {
      defaultSettings: defaultSettings,
      normalizeSettings: normalizeSettings,
      encodePrefs: encodePrefs,
      decodePrefs: decodePrefs,
      wrapAngle: wrapAngle,
      computeAimStep: computeAimStep,
      computeAimAngles: computeAimAngles,
      aimPointFor: aimPointFor,
      collectTargets: collectTargets,
      onLocalInput: onLocalInput,
      applySkins: applySkins,
      syncNativeUnlock: syncNativeUnlock,
      desiredFromBase: desiredFromBase,
      snapshotPlayer: snapshotPlayer,
      matchesDesired: matchesDesired,
      applySetting: function (path, value) { applyGameSetting(path, value); },
      setTab: function (tab) { panel.setTab(tab); },
      getUiRoot: function () { return panel.getUiRoot(); },
      getOverlay: function () { return OVERLAY; }
    },
    getUiRoot: function () { return panel.getUiRoot(); },
    getUiInfo: function () { return panel.getUiInfo(); }
  };

  return handle;
}

