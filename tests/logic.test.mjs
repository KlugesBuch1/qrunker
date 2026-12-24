import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  for (const file of candidates) if (fs.existsSync(file)) return file;
  throw new Error('No Chromium-based browser found. Set BROWSER_PATH.');
}

let chromium;
let browser;
let page;
const pageErrors = [];

before(async () => {
  ({ chromium } = await import('playwright-core'));
  browser = await chromium.launch({
    executablePath: findBrowser(),
    headless: true,
    args: ['--mute-audio', '--disable-blink-features=AutomationControlled']
  });
  page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (error) => pageErrors.push(String(error && error.stack || error)));
  await page.goto(pathToFileURL(path.join(ROOT, 'tests', 'harness.html')).href);
  await page.waitForFunction(() => !!(window.__h && window.__mock));
});

after(async () => {
  assert.deepEqual(pageErrors, [], 'harness raised page errors: ' + pageErrors.join('\n'));
  await browser.close();
});

beforeEach(async () => {
  await page.evaluate(() => {
    const m = window.__mock;
    const h = window.__h;
    h.closeMenu();
    m.stopLoop();
    m.resetScene();
    m.setMe(m.makeMe());
    m.account = m.makeAccount();
    try { localStorage.clear(); } catch (e) {}
    h.resetAll();
    h.state.aimTarget = null;
    h.state.aimAcquiredAt = 0;
    h.state.lastError = '';
    m.resetCanvasCounts();
  });
});

test('settings defaults, clamping and storage encoding', async () => {
  const r = await page.evaluate(() => {
    const h = window.__h;
    const t = h._test;
    const norm = t.normalizeSettings({
      aim: { fov: 99, smoothing: 0, reaction: 999, point: 'nope', enabled: 'yes', visibleOnly: false },
      visuals: { mode: 'weird', opacity: 2, walls: true },
      skins: { hat: 5, body: -2, melee: -1, primary: 'x' },
      unlockNative: 1
    });
    const enc = t.encodePrefs(norm);
    const dec = t.decodePrefs(enc);
    const defaults = t.defaultSettings();
    return {
      norm,
      equal: JSON.stringify(norm) === JSON.stringify(dec),
      encPrefix: enc.slice(0, 3),
      encrypted: enc.indexOf('fov') === -1 && enc.indexOf('reaction') === -1,
      badDecode: t.decodePrefs('v1.!!!!'),
      defaults
    };
  });
  assert.equal(r.norm.aim.fov, 12);
  assert.equal(r.norm.aim.smoothing, 1);
  assert.equal(r.norm.aim.reaction, 300);
  assert.equal(r.norm.aim.point, 'upper');
  assert.equal(r.norm.aim.enabled, true);
  assert.equal(r.norm.aim.visibleOnly, false);
  assert.equal(r.norm.visuals.mode, 'dots');
  assert.equal(r.norm.visuals.opacity, 1);
  assert.equal(r.norm.visuals.walls, true);
  assert.equal(r.norm.skins.hat, 5);
  assert.equal(r.norm.skins.body, null);
  assert.equal(r.norm.skins.melee, -1);
  assert.equal(r.norm.skins.primary, null);
  assert.equal(r.norm.unlockNative, false);
  assert.equal(r.equal, true);
  assert.equal(r.encPrefix, 'v1.');
  assert.equal(r.encrypted, true);
  assert.equal(r.badDecode, null);
  assert.equal(r.defaults.aim.fov, 7);
  assert.equal(r.defaults.aim.point, 'upper');
  assert.equal(r.defaults.aim.enabled, true);
  assert.equal(r.defaults.aim.visibleOnly, true);
  assert.equal(r.defaults.aim.teamCheck, true);
  assert.equal(r.defaults.aim.bots, true);
  assert.equal(r.defaults.aim.humanize, true);
  assert.equal(r.defaults.visuals.mode, 'dots');
  assert.equal(r.defaults.visuals.walls, false);
  assert.equal(r.defaults.visuals.opacity, 0.65);
  assert.equal(r.defaults.unlockNative, false);
  for (const id of ['primary', 'secondary', 'melee', 'hat', 'head', 'body', 'face', 'back', 'waist', 'pet', 'wrist', 'shoe', 'dye', 'card']) {
    assert.equal(r.defaults.skins[id], null, 'default skin slot ' + id);
  }
});

test('aim step math converges, never overshoots and respects caps', async () => {
  const r = await page.evaluate(() => {
    const t = window.__h._test;
    const wraps = [t.wrapAngle(0), t.wrapAngle(Math.PI * 3), t.wrapAngle(-Math.PI * 2.5)];
    const first = t.computeAimStep(0, 0, 1, 0.4, 0.016, 4, 4.6);
    let yaw = 0, pitch = 0;
    let maxStep = 0;
    let overshot = false;
    let prevYaw = 0;
    for (let i = 0; i < 180; i++) {
      const s = t.computeAimStep(yaw, pitch, 1, 0.4, 0.016, 4, 4.6);
      const sy = Math.abs(s.yaw - yaw);
      if (sy > maxStep) maxStep = sy;
      if ((s.yaw - 1) * (prevYaw - 1) < 0) overshot = true;
      prevYaw = s.yaw;
      yaw = s.yaw; pitch = s.pitch;
    }
    const cap = t.computeAimStep(0, 0, 3, 0, 0.016, 1, 2);
    const huge = t.computeAimStep(0, 1.55, 0, 5, 0.1, 1, 50);
    return { wraps, first, yaw, pitch, maxStep, overshot, capStep: cap.stepYaw, hugePitch: huge.pitch };
  });
  assert.equal(r.wraps[0], 0);
  assert.ok(Math.abs(Math.abs(r.wraps[1]) - Math.PI) < 1e-12);
  assert.ok(Math.abs(r.wraps[2] + Math.PI / 2) < 1e-12);
  assert.ok(r.first.stepYaw > 0 && r.first.stepYaw < 1);
  assert.ok(r.first.stepPitch > 0 && r.first.stepPitch < 0.4);
  assert.ok(Math.abs(r.yaw - 1) < 1e-3, 'yaw converged: ' + r.yaw);
  assert.ok(Math.abs(r.pitch - 0.4) < 1e-3, 'pitch converged: ' + r.pitch);
  assert.equal(r.overshot, false);
  assert.ok(r.maxStep <= 4.6 * 0.016 + 1e-9);
  assert.ok(Math.abs(r.capStep - 2 * 0.016) < 1e-9);
  assert.ok(r.hugePitch <= Math.PI / 2 + 1e-9);
});

test('aim hook filters targets, respects trigger, and updates view plus packet', async () => {
  const setup = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.resetScene();
    m.setMe(m.makeMe());
    const me = m.me;
    const target = m.addTarget({ x: 3, y: 0, z: -30, team: 2 });
    h.setSetting('aim.enabled', true);
    h.setSetting('aim.fov', 10);
    h.setSetting('aim.smoothing', 2);
    h.setSetting('aim.reaction', 0);
    h.setSetting('aim.point', 'upper');
    h.setSetting('aim.visibleOnly', true);
    h.setSetting('aim.teamCheck', true);
    h.setSetting('aim.bots', true);
    h.setSetting('aim.humanize', false);
    h.setSetting('aim.recoil', false);
    m.renderOnce();
    const pkt = [1, 16, 0, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0, 0];
    const before = { yaw: m.controls.object.rotation.y, pitch: m.controls.pchObjc.rotation.x };
    me.procInputs(pkt, m.game, false, false);
    const after = { yaw: m.controls.object.rotation.y, pitch: m.controls.pchObjc.rotation.x };
    return {
      meIsPlayer: me === m.game.players.list[0],
      before, after,
      packet: { yaw: pkt[3], pitch: pkt[2], scope: pkt[6], shoot: pkt[5] },
      controls: { xDr: m.controls.xDr, yDr: m.controls.yDr },
      nativeString: Function.prototype.toString.call(me.procInputs),
      procCalls: m.state.procInputCalls,
      aimTarget: h.state.aimTarget === target,
      lastError: h.state.lastError
    };
  });
  assert.equal(setup.lastError, '');
  assert.equal(setup.meIsPlayer, true);
  assert.equal(setup.procCalls, 1);
  assert.equal(setup.nativeString, 'function () { [native code] }');
  assert.equal(setup.aimTarget, true);
  assert.ok(Math.abs(setup.after.yaw - setup.before.yaw) > 0.005, 'yaw moved');
  assert.ok(setup.after.pitch < setup.before.pitch, 'pitch moved down toward upper chest');
  assert.equal(setup.packet.shoot, 0, 'never auto fires');
  assert.equal(setup.packet.yaw, Math.round(setup.controls.xDr * 1000));
  assert.equal(setup.packet.pitch, Math.round(setup.after.pitch * 1000));
  assert.ok(Math.abs(setup.controls.xDr - (setup.after.yaw % (Math.PI * 2))) < 1e-9);
});

test('aim hook stays idle without ADS, in menu, or for filtered targets', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    const reset = () => {
      m.resetScene();
      m.setMe(m.makeMe());
      m.addTarget({ x: 3, y: 0, z: -30, team: 2 });
      Object.assign(h.settings.aim, {
        enabled: true, fov: 10, smoothing: 2, reaction: 0, point: 'upper', visibleOnly: true,
        teamCheck: true, bots: true, humanize: false, recoil: false
      });
      h.state.aimTarget = null;
      m.renderOnce();
    };
    const call = (scope) => {
      const pkt = [1, 16, 0, 0, -1, 0, scope, 0, 0, 0, 0, 0, 0, 0];
      m.me.procInputs(pkt, m.game, false, false);
      return { yaw: m.controls.object.rotation.y, pitch: m.controls.pchObjc.rotation.x, pkt };
    };
    const out = {};
    reset();
    out.noAds = call(0);
    reset();
    h.openMenu();
    out.menu = call(1);
    h.closeMenu();
    reset();
    m.game.mode.teams = true;
    const t = m.game.players.list[1];
    t.team = m.me.team;
    out.team = call(1);
    h.setSetting('aim.teamCheck', false);
    m.controls.object.rotation.y = 0; m.controls.pchObjc.rotation.x = 0; h.state.aimTarget = null;
    out.teamOff = call(1);

    reset();
    m.game.players.list[1].isBot = true;
    h.setSetting('aim.bots', false);
    out.botOff = call(1);
    h.setSetting('aim.bots', true);
    m.controls.object.rotation.y = 0; m.controls.pchObjc.rotation.x = 0; h.state.aimTarget = null;
    out.botOn = call(1);

    reset();
    m.state.blocked.add({ x: 3, y: 11 * 0.74, z: -30 });
    out.blocked = call(1);
    h.setSetting('aim.visibleOnly', false);
    m.controls.object.rotation.y = 0; m.controls.pchObjc.rotation.x = 0; h.state.aimTarget = null;
    out.unblocked = call(1);

    reset();
    h.setSetting('aim.fov', 1);
    out.narrow = call(1);
    h.setSetting('aim.fov', 10);
    m.controls.object.rotation.y = 0; m.controls.pchObjc.rotation.x = 0; h.state.aimTarget = null;
    out.wide = call(1);

    reset();
    h.setSetting('aim.reaction', 600);
    out.react1 = call(1);
    h.state.aimAcquiredAt = performance.now() - 700;
    out.react2 = call(1);

    reset();
    h.settings.aim.enabled = false;
    out.disabled = call(1);
    return out;
  });
  assert.equal(r.noAds.yaw, 0);
  assert.equal(r.noAds.pitch, 0);
  assert.equal(r.menu.yaw, 0);
  assert.equal(r.team.yaw, 0);
  assert.ok(Math.abs(r.teamOff.yaw) > 0.005, 'team check off should track');
  assert.equal(r.botOff.yaw, 0);
  assert.ok(Math.abs(r.botOn.yaw) > 0.005, 'bots on should track');
  assert.equal(r.blocked.yaw, 0);
  assert.ok(Math.abs(r.unblocked.yaw) > 0.005, 'visible only off should track');
  assert.equal(r.narrow.yaw, 0);
  assert.ok(Math.abs(r.wide.yaw) > 0.005, 'wider fov should track');
  assert.equal(r.react1.yaw, 0);
  assert.ok(Math.abs(r.react2.yaw) > 0.005, 'after reaction window should track');
  assert.equal(r.disabled.yaw, 0);
});

test('skin catalog slots filter by current class loadout and item type', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.renderOnce();
    const names = (slot) => h.getSlotItems(slot).map((it) => it.name);
    return {
      primary: names('primary'),
      secondary: names('secondary'),
      hat: names('hat'),
      melee: names('melee'),
      dye: names('dye'),
      face: names('face'),
      shoe: names('shoe'),
      pet: names('pet'),
      wrist: names('wrist'),
      back: names('back'),
      head: names('head'),
      card: names('card'),
      body: names('body')
    };
  });
  assert.deepEqual(r.primary, ['Arctic AK', 'Autumn AK', 'Blaze AK', 'Alpha AK', 'Bravo AK', 'Charlie AK']);
  assert.deepEqual(r.secondary, ['Pistol Night', 'Pistol Gold', 'Pistol Red']);
  assert.equal(r.hat.length, 6);
  assert.equal(r.hat[0], 'Top Hat');
  assert.equal(r.melee.length, 3);
  assert.equal(r.dye.length, 2);
  assert.equal(r.face.length, 2);
  assert.equal(r.shoe.length, 1);
  assert.equal(r.pet.length, 1);
  assert.equal(r.wrist.length, 1);
  assert.equal(r.back.length, 2);
  assert.equal(r.head.length, 2);
  assert.equal(r.card.length, 2);
  assert.equal(r.body.length, 3);
});

test('local skin changer applies, keeps absent slots, re-applies and restores', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.resetScene();
    const me = m.makeMe();
    m.setMe(me);
    m.renderOnce();
    const before = { regen: m.state.regenCount };
    h.setSlotSelection('primary', 0);
    h.setSlotSelection('secondary', 8);
    h.setSlotSelection('body', 17);
    h.setSlotSelection('face', 25);
    const applied = {
      skins: me.skins.slice(),
      hatIndex: me.hatIndex,
      headIndex: me.headIndex,
      bodyIndex: me.bodyIndex,
      meleeIndex: me.meleeIndex,
      faceIndex: me.faceIndex,
      backIndex: me.backIndex,
      waistIndex: me.waistIndex,
      petIndex: me.petIndex,
      wristIndex: me.wristIndex,
      shoeIndex: me.shoeIndex,
      dyeIndex: me.dyeIndex,
      playerCardIndex: me.playerCardIndex,
      bodyMetadata: me.bodyMetadata,
      hatMetadata: me.hatMetadata,
      regenAfterApply: m.state.regenCount
    };
    m.renderOnce();
    const regenAfterStableFrame = m.state.regenCount;
    me.skins[0] = 99;
    me.bodyIndex = -1;
    m.renderOnce();
    const reApplied = { skins: me.skins.slice(), bodyIndex: me.bodyIndex, regen: m.state.regenCount };
    for (const id of ['primary', 'secondary', 'melee', 'hat', 'head', 'body', 'face', 'back', 'waist', 'pet', 'wrist', 'shoe', 'dye', 'card']) {
      h.setSlotSelection(id, null);
    }
    const restored = {
      skins: me.skins.slice(),
      hatIndex: me.hatIndex,
      bodyIndex: me.bodyIndex,
      faceIndex: me.faceIndex,
      dyeIndex: me.dyeIndex,
      hatMetadata: me.hatMetadata,
      regen: m.state.regenCount
    };
    h.setSlotSelection('primary', 1);
    h.setSlotSelection('secondary', -1);
    const mixed = { skins: me.skins.slice(), primary: h.settings.skins.primary, secondary: h.settings.skins.secondary };
    return { before, applied, regenAfterStableFrame, reApplied, restored, mixed, lastError: h.state.lastError };
  });
  assert.equal(r.lastError, '');
  assert.deepEqual(r.applied.skins, [0, 8]);
  assert.equal(r.applied.hatIndex, 5, 'unselected hat keeps its baseline');
  assert.equal(r.applied.dyeIndex, 7, 'unselected dye keeps its baseline');
  assert.equal(r.applied.bodyIndex, 17);
  assert.equal(r.applied.faceIndex, 25);
  assert.equal(r.applied.headIndex, -1);
  assert.equal(r.applied.bodyMetadata, null);
  assert.deepEqual(r.applied.hatMetadata, { custom: 1 });
  assert.ok(r.applied.regenAfterApply > r.before.regen);
  assert.equal(r.regenAfterStableFrame, r.applied.regenAfterApply, 'no repeated mesh rebuilds');
  assert.deepEqual(r.reApplied.skins, [0, 8]);
  assert.equal(r.reApplied.bodyIndex, 17);
  assert.ok(r.reApplied.regen > r.regenAfterStableFrame);
  assert.deepEqual(r.restored.skins, [3, -1]);
  assert.equal(r.restored.hatIndex, 5);
  assert.equal(r.restored.bodyIndex, -1);
  assert.equal(r.restored.faceIndex, -1);
  assert.equal(r.restored.dyeIndex, 7);
  assert.deepEqual(r.restored.hatMetadata, { custom: 1 });
  assert.deepEqual(r.mixed.skins, [1, -1]);
  assert.equal(r.mixed.primary, 1);
  assert.equal(r.mixed.secondary, -1);
});

test('native inventory unlock is reversible and follows account changes', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.resetScene();
    m.setMe(m.makeMe());
    const original = [{ ind: 1, cnt: 1, st: 1 }, { ind: 5, cnt: 2, st: 1 }];
    const acc = m.makeAccount(original);
    m.account = acc;
    m.renderOnce();
    h.setSetting('unlockNative', true);
    const enabled = {
      state: h.getNativeUnlockState(),
      length: acc.skins.length,
      has2: acc.hasSkin(2),
      has5: acc.hasSkin(5),
      has999: acc.hasSkin(999),
      ownHasSkin: Object.prototype.hasOwnProperty.call(acc, 'hasSkin'),
      ownCount: acc.skins.filter((s) => s && s.cnt === 1).length
    };
    m.renderOnce();
    const stable = h.getNativeUnlockState();
    // External account refresh (as when the server sends updated player data).
    acc.skins = [{ ind: 2, cnt: 1 }];
    m.renderOnce();
    const refreshed = { length: acc.skins.length, has20: acc.hasSkin(20), has2: acc.hasSkin(2) };
    h.setSetting('unlockNative', false);
    const disabled = {
      state: h.getNativeUnlockState(),
      skins: acc.skins,
      has2: acc.hasSkin(2),
      has20: acc.hasSkin(20),
      ownHasSkin: Object.prototype.hasOwnProperty.call(acc, 'hasSkin')
    };

    // New logged-in account while the toggle is on.
    const acc2 = m.makeAccount([{ ind: 28, cnt: 1 }]);
    m.account = acc2;
    m.renderOnce();
    h.setSetting('unlockNative', true);
    const secondEnabled = { state: h.getNativeUnlockState(), has14: acc2.hasSkin(14), length: acc2.skins.length };
    m.account = m.makeAccount([{ ind: 3, cnt: 1 }]);
    m.renderOnce();
    const oldRestored = { skins: acc2.skins, has14: acc2.hasSkin(14), ownHasSkin: Object.prototype.hasOwnProperty.call(acc2, 'hasSkin') };
    const third = { state: h.getNativeUnlockState(), ownerName: m.account.name, has14: m.account.hasSkin(14) };
    m.account = null;
    m.renderOnce();
    const loggedOut = { state: h.getNativeUnlockState(), thirdHas14: third.has14 };
    return { enabled, stable, refreshed, disabled, secondEnabled, oldRestored, third, loggedOut, lastError: h.state.lastError };
  });
  assert.equal(r.lastError, '');
  assert.equal(r.enabled.state.applied, true);
  assert.equal(r.enabled.state.account, true);
  assert.equal(r.enabled.length, 36);
  assert.equal(r.enabled.has2, true);
  assert.equal(r.enabled.has5, true);
  assert.equal(r.enabled.has999, false);
  assert.equal(r.enabled.ownHasSkin, true);
  assert.equal(r.stable.applied, true);
  assert.equal(r.refreshed.length, 36);
  assert.equal(r.refreshed.has20, true);
  assert.equal(r.refreshed.has2, true);
  assert.equal(r.disabled.state.applied, false);
  assert.deepEqual(r.disabled.skins, [{ ind: 2, cnt: 1 }]);
  assert.equal(r.disabled.has2, true);
  assert.equal(r.disabled.has20, false);
  assert.equal(r.disabled.ownHasSkin, false);
  assert.equal(r.secondEnabled.state.applied, true);
  assert.equal(r.secondEnabled.has14, true);
  assert.equal(r.secondEnabled.length, 36);
  assert.deepEqual(r.oldRestored.skins, [{ ind: 28, cnt: 1 }]);
  assert.equal(r.oldRestored.has14, false);
  assert.equal(r.oldRestored.ownHasSkin, false);
  assert.equal(r.third.state.applied, true);
  assert.equal(r.third.ownerName, 'Tester');
  assert.equal(r.third.has14, true);
  assert.equal(r.loggedOut.state.applied, false);
  assert.equal(r.loggedOut.state.account, false);
});

test('overlay markers draw for dots and boxes and respect filters', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    const setup = (over) => {
      m.resetScene();
      m.setMe(m.makeMe());
      const t = m.addTarget(Object.assign({ x: 0, y: 0, z: -30, height: 11, team: 2, health: 100, maxHealth: 100 }, over || {}));
      Object.assign(h.settings.visuals, { mode: 'dots', walls: false, teamCheck: true, bots: true, distance: false, opacity: 0.8 });
      Object.assign(h.settings.aim, { enabled: true, showFov: false });
      m.renderOnce();
      m.resetCanvasCounts();
      return t;
    };
    const out = {};
    setup();
    m.renderOnce();
    out.dots = { arc: m.counts.arc || 0, moveTo: m.counts.moveTo || 0, fillText: m.counts.fillText || 0, originals: m.state.originalRenderCount };

    setup();
    h.setSetting('visuals.mode', 'boxes');
    h.setSetting('visuals.distance', true);
    m.renderOnce();
    out.boxes = { arc: m.counts.arc || 0, moveTo: m.counts.moveTo || 0, stroke: m.counts.stroke || 0, fillText: m.counts.fillText || 0 };

    const t = setup({ health: 40, maxHealth: 100 });
    h.setSetting('visuals.mode', 'boxes');
    m.renderOnce();
    out.damaged = { fillRect: m.counts.fillRect || 0 };

    setup();
    h.setSetting('visuals.mode', 'boxes');
    m.state.blocked.add({ x: 0, y: 6.6, z: -30 });
    m.resetCanvasCounts();
    m.renderOnce();
    out.blocked = { moveTo: m.counts.moveTo || 0, stroke: m.counts.stroke || 0 };
    h.setSetting('visuals.walls', true);
    m.renderOnce();
    out.throughWalls = { moveTo: m.counts.moveTo || 0, stroke: m.counts.stroke || 0 };

    setup({ team: 1 });
    m.game.mode.teams = true;
    m.renderOnce();
    out.teammate = { arc: m.counts.arc || 0 };
    h.setSetting('visuals.teamCheck', false);
    m.renderOnce();
    out.teammateOff = { arc: m.counts.arc || 0 };

    setup({ isBot: true });
    h.setSetting('visuals.bots', false);
    m.renderOnce();
    out.botOff = { arc: m.counts.arc || 0 };
    h.setSetting('visuals.bots', true);
    m.renderOnce();
    out.botOn = { arc: m.counts.arc || 0 };

    setup();
    h.setSetting('visuals.mode', 'off');
    h.setSetting('aim.showFov', true);
    h.setSetting('aim.enabled', true);
    h.state.menuOpen = false;
    m.renderOnce();
    out.fovRing = { arc: m.counts.arc || 0, setLineDash: m.counts.setLineDash || 0, moveTo: m.counts.moveTo || 0 };
    return out;
  });
  assert.ok(r.dots.arc >= 1, 'dot marker drawn');
  assert.equal(r.dots.moveTo || 0, 0, 'no box strokes for dots');
  assert.equal(r.dots.fillText || 0, 0);
  assert.ok(r.boxes.moveTo >= 4, 'box corners drawn');
  assert.ok(r.boxes.stroke >= 1);
  assert.ok(r.boxes.fillText >= 1, 'distance label drawn');
  assert.ok(r.damaged.fillRect >= 2, 'health bar drawn only for damaged targets');
  assert.equal(r.blocked.moveTo || 0, 0, 'covered target hidden when walls off');
  assert.ok(r.throughWalls.moveTo >= 4, 'covered target shown when walls on');
  assert.equal(r.teammate.arc || 0, 0, 'teammate hidden');
  assert.ok(r.teammateOff.arc >= 1);
  assert.equal(r.botOff.arc || 0, 0);
  assert.ok(r.botOn.arc >= 1);
  assert.ok(r.fovRing.arc >= 1);
  assert.ok(r.fovRing.setLineDash >= 1);
  assert.equal(r.fovRing.moveTo || 0, 0, 'no boxes when markers are off');
});

test('overlay hides while panel is open and wrapper calls original render', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.resetScene();
    m.setMe(m.makeMe());
    m.addTarget({ x: 0, y: 0, z: -30, team: 2 });
    h.setSetting('visuals.mode', 'boxes');
    m.renderOnce();
    m.resetCanvasCounts();
    h.openMenu();
    m.renderOnce();
    const open = { lineTo: m.counts.lineTo || 0, originals: m.state.originalRenderCount, menuOpen: h.state.menuOpen };
    h.closeMenu();
    m.renderOnce();
    const closed = { lineTo: m.counts.lineTo || 0, originals: m.state.originalRenderCount };
    return { open, closed };
  });
  assert.equal(r.open.menuOpen, true);
  assert.equal(r.open.lineTo, 0);
  assert.ok(r.open.originals >= 1);
  assert.ok(r.closed.lineTo >= 8);
  assert.ok(r.closed.originals > r.open.originals);
});

test('no built-in prototype pollution and no page errors', async () => {
  const r = await page.evaluate(() => {
    const m = window.__mock, h = window.__h;
    m.resetScene();
    m.setMe(m.makeMe());
    m.addTarget({ x: 0, y: 0, z: -30, team: 2 });
    m.renderOnce();
    m.me.procInputs([1, 16, 0, 0, -1, 0, 1, 0, 0, 0, 0, 0, 0, 0], m.game, false, false);
    return {
      protoSame: Object.getOwnPropertyNames(Object.prototype).sort().join(',') === window.__protoBefore,
      arrayProtoKeys: Object.getOwnPropertyNames(Array.prototype).filter((k) => !['length', 'name'].includes(k)).length > 0,
      lastError: h.state.lastError
    };
  });
  assert.equal(r.protoSame, true);
  assert.equal(r.lastError, '');
  assert.deepEqual(pageErrors, []);
});
